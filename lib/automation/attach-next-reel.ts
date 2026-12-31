import { prisma } from "@/lib/db/client";
import {
  createInstagramContext,
  hasInstagramCredentials,
  getUserMedia,
  type InstagramMedia,
} from "@/lib/instagram/provider";

function isReel(media: InstagramMedia): boolean {
  return media.media_product_type === "REELS";
}

/**
 * Top Crociere: a pending campaign whose goal is "hashtag:#guidageiranger" waits for the reel
 * that carries that exact hashtag instead of taking whatever reel comes next, so the many
 * "GUIDA" campaigns each find their own city. The goal field is reused to avoid a migration.
 * Returns the hashtag without "#", "" when the goal asks for one that is not valid (such a
 * campaign must never fall back to an unrelated reel), null for ordinary campaigns.
 */
export function requiredHashtag(goal: string | null | undefined): string | null {
  const match = /^\s*hashtag:(.*)$/i.exec(goal ?? "");
  if (!match) return null;
  const tag = match[1].trim().replace(/^#/, "").toLowerCase();
  return /^[a-z0-9_]+$/.test(tag) ? tag : "";
}

export function captionHasHashtag(
  caption: string | null | undefined,
  tag: string
): boolean {
  if (!tag) return false;
  const found = (caption ?? "").match(/#[\p{L}\p{N}_]+/gu) ?? [];
  return found.some((hashtag) => hashtag.slice(1).toLowerCase() === tag);
}

export type AttachNextReelResult = {
  checked: number;
  bound: number;
  failedAccounts: number;
};

/**
 * Bind each pending "next reel" campaign to the earliest reel published after
 * it was created. Kept outside the HTTP route so the long-running worker can
 * run the same check on every comment-poll interval.
 */
export async function attachPendingNextReels(): Promise<AttachNextReelResult> {
  const pending = await prisma.automation.findMany({
    where: { pendingNextReel: true },
    include: { instagramAccount: true },
  });

  // Group by connected account so we fetch each account's media only once.
  const byAccount = new Map<
    string,
    {
      account: (typeof pending)[number]["instagramAccount"];
      automations: typeof pending;
    }
  >();
  for (const automation of pending) {
    const key = automation.instagramAccountId;
    const entry = byAccount.get(key);
    if (entry) entry.automations.push(automation);
    else
      byAccount.set(key, {
        account: automation.instagramAccount,
        automations: [automation],
      });
  }

  let checked = 0;
  let bound = 0;
  const failures: string[] = [];

  for (const { account, automations } of byAccount.values()) {
    checked += automations.length;
    if (!account || !hasInstagramCredentials(account)) continue;

    let reels: InstagramMedia[];
    try {
      const context = await createInstagramContext(account);
      const media = await getUserMedia({ context, limit: 25 });
      reels = media
        .filter(isReel)
        .sort(
          (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );
    } catch (error) {
      failures.push(account.id);
      console.error("[attach-next-reel] media fetch failed", account.id, error);
      continue;
    }

    for (const automation of automations) {
      // The "next" reel = the earliest one posted after the campaign was created.
      // With a hashtag it is the reel that carries it, whenever it was posted.
      const tag = requiredHashtag(automation.goal);
      const nextReel = reels.find((reel) =>
        tag === null
          ? new Date(reel.timestamp) > automation.createdAt
          : captionHasHashtag(reel.caption, tag)
      );
      if (!nextReel) continue;

      await prisma.automation.update({
        where: { id: automation.id },
        data: {
          postId: nextReel.id,
          postUrl: nextReel.permalink ?? null,
          pendingNextReel: false,
        },
      });
      bound += 1;
    }
  }

  return { checked, bound, failedAccounts: failures.length };
}
