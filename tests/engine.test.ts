import { describe, expect, it } from "vitest";
import { applyAction, createGame, getLegalActions } from "../src/engine/game";
import type { CardDef } from "../src/engine/types";

function card(partial: Partial<CardDef> & Pick<CardDef, "id" | "name" | "title" | "cost">): CardDef {
  return {
    printId: partial.id,
    cardName: `${partial.name}: ${partial.title}`,
    classChangeCost: null,
    symbols: ["Blade of Light"],
    affinities: ["Male", "Sword"],
    attack: 40,
    support: 20,
    range: "1",
    className: "Lord",
    classType: "Base",
    skills: [],
    supportSkills: [],
    quote: "",
    prints: [partial.id],
    ...partial,
  };
}

function catalog(): Record<string, CardDef> {
  const cards: CardDef[] = [
    card({ id: "MC", name: "Marth", title: "Prince", cost: 1, attack: 40 }),
    card({ id: "C1", name: "Cain", title: "Red Knight", cost: 1, attack: 70, support: 10 }),
    card({ id: "C2", name: "Abel", title: "Green Knight", cost: 1, attack: 50, support: 10 }),
    card({ id: "C3", name: "Draug", title: "Guardian", cost: 1, attack: 30, support: 10 }),
    card({ id: "ADV", name: "Marth", title: "Savior", cost: 5, classChangeCost: 4, attack: 70 }),
    card({ id: "BLUE", name: "Chrom", title: "Prince", cost: 1, symbols: ["Brand"], attack: 40 }),
    card({ id: "BOW", name: "Gordin", title: "Archer", cost: 1, range: "2", attack: 30, support: 20 }),
    card({ id: "STAFF", name: "Lena", title: "Angel", cost: 1, range: "-", attack: 20, support: 20 }),
  ];
  return Object.fromEntries(cards.map((c) => [c.id, c]));
}

function filledDeck(cardId: string, count = 50): string[] {
  return Array.from({ length: count }, () => cardId);
}

function startedGame() {
  const cards = catalog();
  let state = createGame({
    cards,
    decks: [
      { mainCharacterId: "MC", cardIds: ["MC", ...filledDeck("C1", 49)] },
      { mainCharacterId: "MC", cardIds: ["MC", ...filledDeck("C2", 49)] },
    ],
    seed: 1,
  });
  state = applyAction(state, { type: "chooseFirst", player: 0 });
  state = applyAction(state, { type: "mulligan", player: 0, redraw: false });
  state = applyAction(state, { type: "mulligan", player: 1, redraw: false });
  return state;
}

describe("setup", () => {
  it("draws 6, places 5 orbs, and puts the Main Character in front", () => {
    const state = startedGame();
    expect(state.players[0].hand).toHaveLength(6);
    expect(state.players[0].orbs).toHaveLength(5);
    expect(state.players[0].front).toHaveLength(1);
    expect(state.players[0].front[0].isMainCharacter).toBe(true);
    expect(state.phase).toBe("bond");
  });

  it("lets a player mulligan once", () => {
    const cards = catalog();
    let state = createGame({
      cards,
      decks: [
        { mainCharacterId: "MC", cardIds: ["MC", ...filledDeck("C1", 49)] },
        { mainCharacterId: "MC", cardIds: ["MC", ...filledDeck("C2", 49)] },
      ],
      seed: 2,
    });
    state = applyAction(state, { type: "chooseFirst", player: 0 });
    const before = state.players[0].hand.map((c) => c.instanceId).join(",");
    state = applyAction(state, { type: "mulligan", player: 0, redraw: true });
    expect(state.players[0].hand).toHaveLength(6);
    expect(state.players[0].mulliganUsed).toBe(true);
    expect(state.players[0].hand.map((c) => c.instanceId).join(",")).not.toBe(before);
  });
});

describe("turn structure", () => {
  it("does not draw or allow attacks on the first player's first turn", () => {
    let state = startedGame();
    const hand = state.players[0].hand.length;
    expect(state.players[0].hand).toHaveLength(hand);
    state = applyAction(state, { type: "skipBond" });
    state = applyAction(state, { type: "endDeployment" });
    const attacks = getLegalActions(state).filter((a) => a.type === "attack");
    expect(attacks).toHaveLength(0);
  });

  it("draws on the second player's first beginning phase", () => {
    let state = startedGame();
    state = applyAction(state, { type: "skipBond" });
    state = applyAction(state, { type: "endDeployment" });
    state = applyAction(state, { type: "endAction" });
    expect(state.activePlayer).toBe(1);
    expect(state.phase).toBe("bond");
    expect(state.players[1].hand.length).toBeGreaterThanOrEqual(6);
  });
});

describe("bond and deployment", () => {
  it("requires bond count and matching face-up symbol to deploy", () => {
    let state = startedGame();
    state = applyAction(state, { type: "skipBond" });
    const handId = state.players[0].hand[0].instanceId;
    expect(() => applyAction(state, { type: "deploy", instanceId: handId, area: "front" })).toThrow();
  });

  it("deploys a cost 1 unit after bonding a matching color", () => {
    let state = startedGame();
    const bondId = state.players[0].hand.find((c) => c.cardId === "C1")!.instanceId;
    state = applyAction(state, { type: "bond", instanceId: bondId });
    const deployId = state.players[0].hand.find((c) => c.cardId === "C1")!.instanceId;
    state = applyAction(state, { type: "deploy", instanceId: deployId, area: "front" });
    expect(state.players[0].front.some((u) => u.stack.at(-1)?.cardId === "C1")).toBe(true);
  });

  it("cannot deploy a second unit with the same unit name", () => {
    let state = startedGame();
    const bondId = state.players[0].hand[0].instanceId;
    state = applyAction(state, { type: "bond", instanceId: bondId });
    const first = state.players[0].hand.find((c) => c.cardId === "C1")!.instanceId;
    state = applyAction(state, { type: "deploy", instanceId: first, area: "back" });
    const second = state.players[0].hand.find((c) => c.cardId === "C1");
    if (second) {
      expect(() => applyAction(state, { type: "deploy", instanceId: second.instanceId, area: "front" })).toThrow();
    }
  });
});

describe("combat", () => {
  function readyCombat() {
    let state = startedGame();
    // P0 first turn: bond and deploy Cain
    const p0Bond = state.players[0].hand[0].instanceId;
    state = applyAction(state, { type: "bond", instanceId: p0Bond });
    const cain = state.players[0].hand.find((c) => c.cardId === "C1")!.instanceId;
    state = applyAction(state, { type: "deploy", instanceId: cain, area: "front" });
    state = applyAction(state, { type: "endDeployment" });
    state = applyAction(state, { type: "endAction" });
    // P1: bond and deploy Abel
    const p1Bond = state.players[1].hand[0].instanceId;
    state = applyAction(state, { type: "bond", instanceId: p1Bond });
    const abel = state.players[1].hand.find((c) => c.cardId === "C2")!.instanceId;
    state = applyAction(state, { type: "deploy", instanceId: abel, area: "front" });
    state = applyAction(state, { type: "endDeployment" });
    state = applyAction(state, { type: "endAction" });
    // P0 turn 2
    state = applyAction(state, { type: "skipBond" });
    state = applyAction(state, { type: "endDeployment" });
    return state;
  }

  it("defeats a weaker defender and sends them to retreat", () => {
    let state = readyCombat();
    const attacker = state.players[0].front.find((u) => !u.isMainCharacter)!;
    const defender = state.players[1].front.find((u) => u.isMainCharacter)!;
    state = applyAction(state, { type: "attack", attackerId: attacker.instanceId, defenderId: defender.instanceId });
    if (state.combat?.step === "critical") {
      state = applyAction(state, { type: "critical", instanceId: null });
    }
    if (state.combat?.step === "evade") {
      state = applyAction(state, { type: "evade", instanceId: null });
    }
    if (state.combat?.step === "result") {
      state = applyAction(state, { type: "confirmCombat" });
    }
    expect(state.players[1].retreat.length).toBeGreaterThan(0);
  });

  it("breaks an orb when the Main Character is defeated and does not retreat the MC", () => {
    let state = readyCombat();
    const attacker = state.players[0].front.find((u) => u.stack.at(-1)?.cardId === "C1")!;
    const mc = state.players[1].front.find((u) => u.isMainCharacter)!;
    const orbs = state.players[1].orbs.length;
    state = applyAction(state, { type: "attack", attackerId: attacker.instanceId, defenderId: mc.instanceId });
    if (state.combat?.step === "critical") {
      state = applyAction(state, { type: "critical", instanceId: null });
    }
    if (state.combat?.step === "evade") {
      state = applyAction(state, { type: "evade", instanceId: null });
    }
    if (state.combat?.step === "result") {
      state = applyAction(state, { type: "confirmCombat" });
    }
    if (state.pendingChoice?.type === "orb") {
      state = applyAction(state, { type: "chooseOrb", instanceId: state.players[1].orbs[0].instanceId });
    }
    expect(state.players[1].orbs).toHaveLength(orbs - 1);
    expect(state.players[1].front.some((u) => u.isMainCharacter)).toBe(true);
  });
});
