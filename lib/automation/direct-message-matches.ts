import {
  foldDiacritics,
  matchKeywords,
  normalizeArabicScript,
  stripSpecialCharacters,
} from "@/lib/utils/keyword-matcher";

interface DirectMessageCampaign {
  keywords: string[];
  matchAnyWord: boolean;
  wholeWordMatch: boolean;
}

export interface DirectMessageMatch<T> {
  automation: T;
  matchedKeyword: string | null;
}

function normalize(text: string): string {
  return foldDiacritics(
    stripSpecialCharacters(normalizeArabicScript(text))
  ).toLowerCase();
}

/**
 * Keywords written as "=MESSINA" match only when that is the whole message.
 * A bare city name answers "which city?", while the same word inside a longer
 * message ("parto da Genova") is a customer talking about something else.
 */
function matchCampaign(
  text: string,
  campaign: DirectMessageCampaign
): string | null {
  const exact = campaign.keywords.filter((k) => k.startsWith("="));
  const message = normalize(text);
  const exactHit = exact.find((k) => {
    const wanted = normalize(k.slice(1));
    return wanted !== "" && wanted === message;
  });
  if (exactHit) return exactHit;

  return matchKeywords(
    text,
    campaign.keywords.filter((k) => !k.startsWith("=")),
    campaign.wholeWordMatch
  ).matchedKeyword;
}

/**
 * Campaigns that answer an inbound DM. When one campaign's matched keyword is
 * contained in another's longer one ("GUIDA" and "GUIDA MESSINA"), only the
 * more specific campaign answers, so the sender gets a single message.
 */
export function selectDirectMessageMatches<T extends DirectMessageCampaign>(
  text: string,
  automations: T[]
): DirectMessageMatch<T>[] {
  const matches: DirectMessageMatch<T>[] = [];
  for (const automation of automations) {
    if (automation.matchAnyWord) {
      matches.push({ automation, matchedKeyword: null });
      continue;
    }
    const matchedKeyword = matchCampaign(text, automation);
    if (matchedKeyword) matches.push({ automation, matchedKeyword });
  }

  return matches.filter(({ matchedKeyword }) => {
    if (!matchedKeyword) return true;
    const own = ` ${normalize(matchedKeyword)} `;
    return !matches.some((other) => {
      if (!other.matchedKeyword) return false;
      const longer = ` ${normalize(other.matchedKeyword)} `;
      return longer.length > own.length && longer.includes(own);
    });
  });
}
