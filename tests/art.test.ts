import { describe, expect, it } from "vitest";
import { cardImageCandidates, cardNumberId, loadCards } from "../src/data/load";

describe("card image filenames", () => {
  it("strips rarity so B01-001SR can load B01-001.png", () => {
    expect(cardNumberId("B01-001SR")).toBe("B01-001");
    expect(cardNumberId("B01-001SR+")).toBe("B01-001");
    expect(cardNumberId("S01-001ST")).toBe("S01-001");
  });

  it("looks for both printed ids and imported number-only files", () => {
    const card = loadCards()["B01-001SR"];
    const names = cardImageCandidates(card);
    expect(names[0]).toBe("B01-001.png");
    expect(names).toContain("B01-001SR.png");
    expect(names).toContain("B01-001.png");
  });

  it("looks for starter exclusives by number-only names", () => {
    const card = loadCards()["S01-001ST"];
    const names = cardImageCandidates(card);
    expect(names[0]).toBe("S01-001.png");
    expect(names).toContain("S01-001ST.png");
  });
});
