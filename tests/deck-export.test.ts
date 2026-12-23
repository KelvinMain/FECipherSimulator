import { describe, expect, it } from "vitest";
import { formatDeckText, parseDeckText } from "../src/deck/deck";
import { loadCards, loadStarters } from "../src/data/load";
import { starterToDeck } from "../src/deck/deck";

describe("deck export", () => {
  it("exports a list that can be imported back", () => {
    const catalog = loadCards();
    const deck = starterToDeck("S01", loadStarters().S01);
    const text = formatDeckText(deck);
    expect(text).toMatch(/^MC /m);
    const imported = parseDeckText(text, catalog);
    expect(imported.mainCharacterId).toBe(deck.mainCharacterId);
    expect(imported.cards).toEqual(deck.cards);
  });
});
