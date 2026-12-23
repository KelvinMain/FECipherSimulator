import { describe, expect, it } from "vitest";
import { chooseAction, playAiUntilHuman } from "../src/ai/heuristic";
import { loadCards, loadStarters } from "../src/data/load";
import { starterToDeck, expandDeck, validateDeck } from "../src/deck/deck";
import { applyAction, createGame } from "../src/engine/game";

describe("heuristic AI", () => {
  it("plays a full starter match to completion or a long legal game", () => {
    const cards = loadCards();
    const starters = loadStarters();
    const playerDeck = starterToDeck("S01", starters.S01);
    const aiDeck = starterToDeck("S02", starters.S02);
    expect(validateDeck(playerDeck, cards)).toEqual([]);
    expect(validateDeck(aiDeck, cards)).toEqual([]);

    let state = createGame({
      cards,
      decks: [
        { mainCharacterId: playerDeck.mainCharacterId, cardIds: expandDeck(playerDeck) },
        { mainCharacterId: aiDeck.mainCharacterId, cardIds: expandDeck(aiDeck) },
      ],
      seed: 11,
    });

    let turns = 0;
    while (state.phase !== "gameover" && turns < 400) {
      const action = chooseAction(state);
      state = applyAction(state, action);
      turns += 1;
    }
    expect(turns).toBeGreaterThan(10);
    expect(state.log.length).toBeGreaterThan(5);
  });

  it("hands control back to the human after AI choices", () => {
    const cards = loadCards();
    const starters = loadStarters();
    const deck = starterToDeck("S01", starters.S01);
    let state = createGame({
      cards,
      decks: [
        { mainCharacterId: deck.mainCharacterId, cardIds: expandDeck(deck) },
        { mainCharacterId: deck.mainCharacterId, cardIds: expandDeck(deck) },
      ],
      seed: 3,
    });
    state = applyAction(state, { type: "chooseFirst", player: 0 });
    state = playAiUntilHuman(state, 0, applyAction);
    expect(state.phase === "mulligan" || state.phase === "bond" || state.phase === "gameover").toBe(true);
  });
});
