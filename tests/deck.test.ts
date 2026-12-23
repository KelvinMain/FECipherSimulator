import { describe, expect, it } from "vitest";
import { changeCardCount, clearDeck, parseDeckText, pickAiStarter, starterToDeck, validateDeck } from "../src/deck/deck";
import { loadCards, loadCardList, loadStarters } from "../src/data/load";
import type { CardDef } from "../src/engine/types";

function card(id: string, name: string, title: string, cost: number): CardDef {
  return {
    id,
    printId: id,
    name,
    title,
    cardName: `${name}: ${title}`,
    cost,
    classChangeCost: null,
    symbols: ["Blade of Light"],
    affinities: [],
    attack: 40,
    support: 10,
    range: "1",
    className: "Lord",
    classType: "Base",
    skills: [],
    supportSkills: [],
    quote: "",
    prints: [id],
  };
}

const catalog = {
  "B01-003HN": card("B01-003HN", "Marth", "Altean Prince", 1),
  "B01-008N": card("B01-008N", "Cain", "Red Knight", 1),
};

describe("deck import", () => {
  it("parses counts and a Main Character line", () => {
    const deck = parseDeckText("MC B01-003HN\n2 B01-003HN\n4 B01-008N", catalog);
    expect(deck.mainCharacterId).toBe("B01-003HN");
    expect(deck.cards["B01-008N"]).toBe(4);
  });

  it("rejects decks under 50 cards and over 4 copies", () => {
    const issues = validateDeck(
      { name: "Bad", mainCharacterId: "B01-003HN", cards: { "B01-003HN": 5, "B01-008N": 10 } },
      catalog,
    );
    expect(issues.some((issue) => issue.message.includes("50"))).toBe(true);
    expect(issues.some((issue) => issue.message.includes("limit is 4"))).toBe(true);
  });
});

describe("season 1 catalog", () => {
  it("contains B01-B04 and S01-S06 exclusives", () => {
    const cards = loadCardList();
    expect(cards.length).toBeGreaterThanOrEqual(430);
    const ids = new Set(cards.map((card) => card.id));
    expect(ids.has("B01-001SR")).toBe(true);
    expect(ids.has("B04-100HN") || [...ids].some((id) => id.startsWith("B04-100"))).toBe(true);
    expect(ids.has("S01-001ST")).toBe(true);
    expect(ids.has("S06-005ST")).toBe(true);
    expect(cards.every((card) => card.skills.every((skill) => skill.trim()) && card.supportSkills.every((skill) => skill.trim()))).toBe(true);
  });

  it("accepts official starter decks and rejects illegal pasted lists", () => {
    const catalog = loadCards();
    const starters = loadStarters();
    for (const starter of Object.values(starters)) {
      expect(validateDeck(starterToDeck("x", starter), catalog)).toEqual([]);
    }
    const illegal = parseDeckText("MC B01-003HN\n5 B01-003HN\n4 B01-008N", catalog);
    const issues = validateDeck(illegal, catalog);
    expect(issues.length).toBeGreaterThan(0);
  });
});

describe("deck editing", () => {
  it("adds and removes copies, and clearing empties the list", () => {
    const start = starterToDeck("S01", loadStarters().S01);
    const added = changeCardCount(start, "B01-008N", 1);
    expect(added.cards["B01-008N"]).toBe((start.cards["B01-008N"] ?? 0) + 1);
    const removed = changeCardCount(added, "B01-008N", -1);
    expect(removed.cards["B01-008N"]).toBe(start.cards["B01-008N"]);
    expect(clearDeck().cards).toEqual({});
    expect(clearDeck().mainCharacterId).toBe("");
  });

  it("picks a random starter when the AI deck is set to random", () => {
    const starters = loadStarters();
    expect(pickAiStarter("S02", starters, () => 0)).toBe("S02");
    expect(Object.keys(starters)).toContain(pickAiStarter("random", starters, () => 0.99));
    expect(pickAiStarter("random", starters, () => 0)).toBe(Object.keys(starters)[0]);
  });
});
