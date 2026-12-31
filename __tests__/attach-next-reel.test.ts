import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.fn();
const update = vi.fn();
const getUserMedia = vi.fn();
vi.mock("@/lib/db/client", () => ({ prisma: { automation: { findMany, update } } }));
vi.mock("@/lib/instagram/provider", () => ({
  createInstagramContext: vi.fn(async () => ({})),
  hasInstagramCredentials: () => true,
  getUserMedia,
}));

const { attachPendingNextReels, captionHasHashtag, requiredHashtag } = await import(
  "@/lib/automation/attach-next-reel"
);

const campaign = (id: string, goal: string | null) => ({
  id,
  goal,
  instagramAccountId: "a",
  instagramAccount: { id: "a" },
  createdAt: new Date("2027-01-10T00:00:00Z"),
});
const reel = (id: string, day: string, caption?: string) => ({
  id,
  caption,
  permalink: `https://instagram.com/reel/${id}`,
  media_product_type: "REELS",
  timestamp: `2027-01-${day}T14:00:00Z`,
});

describe("attachPendingNextReels", () => {
  beforeEach(() => vi.clearAllMocks());

  it("binds each guide campaign to the reel with its own hashtag", async () => {
    findMany.mockResolvedValue([
      campaign("bergen", "hashtag:#guidabergen"),
      campaign("geiranger", "hashtag:#guidageiranger"),
    ]);
    getUserMedia.mockResolvedValue([
      reel("other", "11", "Una nave"),
      reel("g", "13", "Da Geiranger a Bergen. Scrivi GUIDA! #GuidaGeiranger #crociere"),
    ]);
    const result = await attachPendingNextReels();
    expect(result.bound).toBe(1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toMatchObject({
      where: { id: "geiranger" },
      data: { postId: "g", pendingNextReel: false },
    });
  });

  it("keeps the original behaviour without a hashtag", async () => {
    findMany.mockResolvedValue([campaign("x", "Lead")]);
    getUserMedia.mockResolvedValue([reel("old", "09"), reel("new", "11"), reel("later", "12")]);
    await attachPendingNextReels();
    expect(update.mock.calls[0][0].data.postId).toBe("new");
  });

  it("never takes an unrelated reel when the hashtag is not valid", async () => {
    findMany.mockResolvedValue([campaign("x", "hashtag: ")]);
    getUserMedia.mockResolvedValue([reel("new", "11", "#crociere")]);
    expect((await attachPendingNextReels()).bound).toBe(0);
  });

  it("matches whole hashtags only", () => {
    expect(requiredHashtag("hashtag:#GuidaOlbia")).toBe("guidaolbia");
    expect(requiredHashtag(null)).toBeNull();
    expect(captionHasHashtag("#guidaolbiamare", "guidaolbia")).toBe(false);
    expect(captionHasHashtag(undefined, "guidaolbia")).toBe(false);
  });
});
