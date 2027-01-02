import { describe, expect, it } from "vitest";
import { selectDirectMessageMatches } from "@/lib/automation/direct-message-matches";

const rule = (name: string, keywords: string[], matchAnyWord = false) => ({
  name,
  keywords,
  matchAnyWord,
  wholeWordMatch: true,
});

const rules = [
  rule("ask", ["GUIDA", "GUIDE"]),
  rule("messina", ["=MESSINA", "GUIDA MESSINA", "GUIDA DI MESSINA"]),
  rule("genova", ["=GENOVA", "GUIDA GENOVA", "GUIDA DI GENOVA"]),
  rule("quote", ["PREVENTIVO"]),
];

const answers = (text: string) =>
  selectDirectMessageMatches(text, rules).map((m) => m.automation.name);

describe("selectDirectMessageMatches", () => {
  it("asks for the city when only GUIDA is written", () => {
    expect(answers("Guida")).toEqual(["ask"]);
  });

  it("sends only the city guide when the city is named", () => {
    expect(answers("guida Messina")).toEqual(["messina"]);
    expect(answers("Vorrei la guida di Messina, grazie!")).toEqual(["messina"]);
  });

  it("accepts a bare city name as the whole message", () => {
    expect(answers("Messina!")).toEqual(["messina"]);
  });

  it("ignores a city inside an unrelated message", () => {
    expect(answers("parto da Genova a luglio")).toEqual([]);
  });

  it("keeps unrelated campaigns and match-any-word campaigns", () => {
    expect(answers("guida e preventivo")).toEqual(["ask", "quote"]);
    const any = rule("any", [], true);
    expect(
      selectDirectMessageMatches("ciao", [any]).map((m) => m.automation.name)
    ).toEqual(["any"]);
  });
});
