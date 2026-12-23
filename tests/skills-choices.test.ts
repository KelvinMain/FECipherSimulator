import { describe, expect, it } from "vitest";
import { loadCards } from "../src/data/load";
import { applyAction, createGame, getLegalActions } from "../src/engine/game";
import { allUnits } from "../src/engine/helpers";
import { continuousMods, supportPreventsCritical, unitAttackValue } from "../src/skills/runtime";
import type { GameState, Unit } from "../src/engine/types";

const catalog = loadCards();

function filled(cardId: string, count = 50): string[] {
  return Array.from({ length: count }, () => cardId);
}

function started(mc: string, filler: string): GameState {
  let state = createGame({
    cards: catalog,
    decks: [
      { mainCharacterId: mc, cardIds: [mc, ...filled(filler, 49)] },
      { mainCharacterId: mc, cardIds: [mc, ...filled(filler, 49)] },
    ],
    seed: 19,
  });
  state = applyAction(state, { type: "chooseFirst", player: 0 });
  state = applyAction(state, { type: "mulligan", player: 0, redraw: false });
  state = applyAction(state, { type: "mulligan", player: 1, redraw: false });
  return state;
}

function place(state: GameState, player: 0 | 1, cardId: string, area: "front" | "back" = "front"): Unit {
  const unit: Unit = {
    instanceId: `test-${cardId}-${player}-${state.nextInstance++}`,
    stack: [{ instanceId: `c-${cardId}-${state.nextInstance++}`, cardId }],
    area,
    tapped: false,
    isMainCharacter: false,
  };
  state.players[player][area].push(unit);
  return unit;
}

describe("reported skill bugs", () => {
  it("Minerva Wyvern Whip counts only other Flier allies on the field", () => {
    const state = started("B01-003HN", "B01-008N");
    const minerva = place(state, 0, "B01-030R");
    expect(continuousMods(state, minerva, "idle", null, null).attackBonus).toBe(0);
    expect(unitAttackValue(state, minerva, "attacking", null, null, true, false).total).toBe(50);

    state.players[0].bonds.push(
      { instanceId: "bond-caeda", cardId: "B01-005N", faceUp: true },
      { instanceId: "bond-minerva", cardId: "B01-030R", faceUp: true },
    );
    expect(continuousMods(state, minerva, "idle", null, null).attackBonus).toBe(0);
    expect(unitAttackValue(state, minerva, "attacking", null, null, true, false).total).toBe(50);

    place(state, 0, "B01-005N");
    expect(continuousMods(state, minerva, "idle", null, null).attackBonus).toBe(10);

    place(state, 0, "B01-004SR");
    expect(continuousMods(state, minerva, "idle", null, null).attackBonus).toBe(20);
  });

  it("Caeda Persuasion lets the player choose the bond and the searched card", () => {
    let state = started("B01-003HN", "B01-008N");
    state.turn = 2;
    const caeda = place(state, 0, "B01-004SR");
    const victim = place(state, 1, "B01-008N");
    state.players[0].bonds.push(
      { instanceId: "bond-a", cardId: "B01-008N", faceUp: true },
      { instanceId: "bond-b", cardId: "B01-003HN", faceUp: true },
    );
    state.players[0].deck = [
      { instanceId: "deck-cain", cardId: "B01-008N" },
      { instanceId: "deck-caeda", cardId: "B01-005N" },
      { instanceId: "deck-marth", cardId: "B01-003HN" },
      ...state.players[0].deck,
    ];
    state = applyAction(state, { type: "skipBond" });
    state = applyAction(state, { type: "endDeployment" });
    state.turn = 2;
    state = applyAction(state, { type: "attack", attackerId: caeda.instanceId, defenderId: victim.instanceId });
    state = applyAction(state, { type: "critical", instanceId: null });
    if (state.combat?.step === "evade") state = applyAction(state, { type: "evade", instanceId: null });
    state = applyAction(state, { type: "confirmCombat" });

    expect(state.pendingChoice?.type).toBe("optionalSkill");
    state = applyAction(state, { type: "acceptOptionalSkill" });
    expect(state.pendingChoice?.type).toBe("skill");
    expect(state.pendingChoice && state.pendingChoice.type === "skill" ? state.pendingChoice.needs[0].kind : "").toBe("bond");
    expect(getLegalActions(state).some((action) => action.type === "chooseSkill" && action.targetId === "bond-b")).toBe(true);
    state = applyAction(state, { type: "chooseSkill", targetId: "bond-b" });
    expect(state.players[0].bonds.find((bond) => bond.instanceId === "bond-b")?.faceUp).toBe(false);
    expect(state.players[0].bonds.find((bond) => bond.instanceId === "bond-a")?.faceUp).toBe(true);

    expect(state.pendingChoice?.type).toBe("skill");
    expect(state.pendingChoice && state.pendingChoice.type === "skill" ? state.pendingChoice.needs[state.pendingChoice.step].kind : "").toBe("deck");
    const deckChoices = getLegalActions(state).filter((action) => action.type === "chooseSkill");
    expect(deckChoices.some((action) => action.type === "chooseSkill" && action.targetId === "deck-marth")).toBe(true);
    expect(deckChoices.some((action) => action.type === "chooseSkill" && action.targetId === "deck-caeda")).toBe(false);
    state = applyAction(state, { type: "chooseSkill", targetId: "deck-marth" });
    expect(state.players[0].hand.some((card) => card.instanceId === "deck-marth")).toBe(true);
    expect(allUnits(state.players[1]).some((unit) => unit.instanceId === victim.instanceId)).toBe(false);
  });

  it("Mirage Hero Emblem and Miracle Emblem apply their printed combat effects", () => {
    const state = started("B04-053HN", "B04-053HN");
    const itsuki = place(state, 0, "B04-053HN");
    const miracle = continuousMods(state, itsuki, "attacking", null, catalog["B04-053HN"]);
    expect(unitAttackValue(state, itsuki, "attacking", null, catalog["B04-053HN"], false, false).mods.orbDamage).toBe(2);

    const lenaState = started("B01-003HN", "B01-008N");
    const attacker = place(lenaState, 0, "B01-008N");
    const defender = place(lenaState, 1, "B01-003HN");
    lenaState.combat = {
      attackerId: attacker.instanceId,
      defenderId: defender.instanceId,
      attackerSupport: { card: null, failed: true },
      defenderSupport: { card: { instanceId: "lena-support", cardId: "B01-026N" }, failed: false },
      critical: false,
      evaded: false,
      step: "critical",
    };
    expect(supportPreventsCritical(lenaState)).toBe(true);
    expect(miracle.orbDamage).toBe(1);
  });

  it("Magic Emblem draws 1 and asks which card to retreat", () => {
    let state = started("B02-003HN", "B02-038N");
    state.turn = 2;
    const attacker = state.players[0].front.find((unit) => unit.isMainCharacter)!;
    const defender = place(state, 1, "B02-009N");
    state.players[0].deck.unshift({ instanceId: "magic-support", cardId: "B02-038N" });
    state = applyAction(state, { type: "skipBond" });
    state = applyAction(state, { type: "endDeployment" });
    state.turn = 2;
    const handBefore = state.players[0].hand.length;
    state = applyAction(state, { type: "attack", attackerId: attacker.instanceId, defenderId: defender.instanceId });
    expect(state.players[0].hand.length).toBe(handBefore + 1);
    expect(state.pendingChoice?.type).toBe("support");
    const discard = getLegalActions(state).find((action) => action.type === "chooseSupport" && action.targetId);
    expect(discard?.type).toBe("chooseSupport");
    if (discard?.type === "chooseSupport" && discard.targetId) {
      state = applyAction(state, { type: "chooseSupport", targetId: discard.targetId });
    }
    expect(state.pendingChoice?.type === "support").toBe(false);
    expect(state.combat?.step).toBe("critical");
  });
});
