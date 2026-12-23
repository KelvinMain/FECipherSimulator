import { describe, expect, it } from "vitest";
import { loadCards } from "../src/data/load";
import { applyAction, combatPreview, createGame, getLegalActions } from "../src/engine/game";
import { dropFailureReason } from "../src/ui/drag";
import { actionLabel } from "../src/ui/labels";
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
    seed: 7,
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

function toAction(state: GameState): GameState {
  state = applyAction(state, { type: "skipBond" });
  return applyAction(state, { type: "endDeployment" });
}

function finishCombat(state: GameState): GameState {
  if (state.combat?.step === "critical") state = applyAction(state, { type: "critical", instanceId: null });
  if (state.combat?.step === "evade") state = applyAction(state, { type: "evade", instanceId: null });
  if (state.combat?.step === "result") state = applyAction(state, { type: "confirmCombat" });
  if (state.pendingChoice?.type === "orb") {
    state = applyAction(state, { type: "chooseOrb", instanceId: state.players[state.pendingChoice.player].orbs[0].instanceId });
  }
  return state;
}

describe("combat readout", () => {
  it("pauses on a result step with attacker, defender, and totals", () => {
    let state = started("B01-003HN", "B01-008N");
    state = toAction(state);
    state = applyAction(state, { type: "endAction" });
    state = toAction(state);
    state = applyAction(state, { type: "endAction" });
    state = toAction(state);
    const attacker = state.players[0].front[0];
    const defender = state.players[1].front[0];
    state = applyAction(state, { type: "attack", attackerId: attacker.instanceId, defenderId: defender.instanceId });
    if (state.combat?.step === "critical") state = applyAction(state, { type: "critical", instanceId: null });
    if (state.combat?.step === "evade") state = applyAction(state, { type: "evade", instanceId: null });
    expect(state.combat?.step).toBe("result");
    expect(state.combat?.result?.attackerName).toMatch(/Marth/);
    expect(state.combat?.result?.defenderName).toMatch(/Marth/);
    expect(state.combat?.result?.attackTotal).toBeGreaterThan(0);
    expect(state.combat?.result?.defenseTotal).toBeGreaterThan(0);
    expect(state.combat?.result?.outcome).toBeTruthy();
    expect(getLegalActions(state)).toEqual([{ type: "confirmCombat" }]);
  });

  it("shows live attack totals during the critical step", () => {
    let state = started("B01-003HN", "B01-008N");
    state = toAction(state);
    state = applyAction(state, { type: "endAction" });
    state = toAction(state);
    state = applyAction(state, { type: "endAction" });
    state = toAction(state);
    const attacker = state.players[0].front[0];
    const defender = state.players[1].front[0];
    state = applyAction(state, { type: "attack", attackerId: attacker.instanceId, defenderId: defender.instanceId });
    expect(state.combat?.step).toBe("critical");
    const preview = combatPreview(state);
    expect(preview?.attackTotal).toBeGreaterThan(0);
    expect(preview?.defenseTotal).toBeGreaterThan(0);
    expect(preview?.attackerName).toMatch(/Marth/);
    expect(preview?.defenderName).toMatch(/Marth/);
    expect(preview?.attackParts?.base).toBeGreaterThan(0);
    expect(preview?.defenseParts?.base).toBeGreaterThan(0);
  });
});

describe("orb choice", () => {
  it("lets the damaged player choose which orb to take", () => {
    let state = started("B01-003HN", "B01-008N");
    state = toAction(state);
    state = applyAction(state, { type: "endAction" });
    const attacker = place(state, 1, "B01-008N");
    attacker.tempAttack = 80;
    state = toAction(state);
    const liveAttacker = state.players[1].front.find((unit) => unit.instanceId === attacker.instanceId)!;
    liveAttacker.tempAttack = 80;
    const defender = state.players[0].front[0];
    state = applyAction(state, { type: "attack", attackerId: attacker.instanceId, defenderId: defender.instanceId });
    if (state.combat?.step === "critical") state = applyAction(state, { type: "critical", instanceId: null });
    if (state.combat?.step === "evade") state = applyAction(state, { type: "evade", instanceId: null });
    if (state.combat?.step === "result") state = applyAction(state, { type: "confirmCombat" });
    expect(state.pendingChoice?.type).toBe("orb");
    const chosen = state.players[0].orbs[2];
    const remaining = state.players[0].orbs.filter((orb) => orb.instanceId !== chosen.instanceId).map((orb) => orb.instanceId);
    state = applyAction(state, { type: "chooseOrb", instanceId: chosen.instanceId });
    expect(state.players[0].hand.some((card) => card.instanceId === chosen.instanceId)).toBe(true);
    expect(state.players[0].orbs.map((orb) => orb.instanceId)).toEqual(remaining);
    expect(state.pendingChoice).toBeNull();
  });

  it("lets Mystical Jewel look at a chosen orb", () => {
    let state = started("B04-019N", "B01-008N");
    state = toAction(state);
    const marth = state.players[0].front[0];
    state = applyAction(state, { type: "activateSkill", unitId: marth.instanceId, skillIndex: 0 });
    expect(state.pendingChoice?.type).toBe("skill");
    const orb = state.players[0].orbs[1];
    const name = state.cards[orb.cardId].cardName;
    state = applyAction(state, { type: "chooseSkill", targetId: orb.instanceId });
    expect(state.players[0].orbs.some((card) => card.instanceId === orb.instanceId)).toBe(true);
    expect(state.log.some((line) => line.includes(name))).toBe(true);
    expect(state.pendingChoice).toBeNull();
  });
});

describe("skill cancel", () => {
  it("restores the board if Young Hero is cancelled", () => {
    let state = started("B01-003HN", "B01-008N");
    place(state, 0, "B01-008N");
    place(state, 1, "B01-008N", "back");
    state = toAction(state);
    const marth = state.players[0].front.find((unit) => unit.isMainCharacter)!;
    state = applyAction(state, { type: "activateSkill", unitId: marth.instanceId, skillIndex: 0 });
    expect(state.pendingChoice?.type).toBe("skill");
    expect(state.players[0].front.find((unit) => unit.instanceId === marth.instanceId)?.tapped).toBe(true);
    state = applyAction(state, { type: "cancelSkill" });
    expect(state.pendingChoice).toBeNull();
    expect(state.players[0].front.find((unit) => unit.instanceId === marth.instanceId)?.tapped).toBe(false);
  });
});

describe("skill choices", () => {
  it("asks Young Hero which enemy to move", () => {
    let state = started("B01-003HN", "B01-008N");
    const ally = place(state, 0, "B01-008N");
    const enemy = place(state, 1, "B01-008N", "back");
    state = toAction(state);
    const marth = state.players[0].front.find((unit) => unit.isMainCharacter)!;
    state = applyAction(state, { type: "activateSkill", unitId: marth.instanceId, skillIndex: 0 });
    expect(state.pendingChoice?.type).toBe("skill");
    expect(ally.tapped || state.players[0].back.concat(state.players[0].front).find((unit) => unit.instanceId === ally.instanceId)?.tapped).toBeFalsy();
    const tap = getLegalActions(state).find((action) => action.type === "chooseSkill" && action.targetId === ally.instanceId);
    expect(tap).toBeTruthy();
    state = applyAction(state, { type: "chooseSkill", targetId: ally.instanceId });
    expect(state.pendingChoice?.type).toBe("skill");
    state = applyAction(state, { type: "chooseSkill", targetId: enemy.instanceId });
    expect(state.pendingChoice).toBeNull();
    expect(state.players[1].front.some((unit) => unit.instanceId === enemy.instanceId)).toBe(true);
    expect(state.players[0].front.find((unit) => unit.instanceId === marth.instanceId)?.tapped).toBe(true);
    expect(state.log.some((line) => /tapped|chose|moved/i.test(line) && /Cain|Marth/i.test(line))).toBe(true);
  });

  it("asks Steel Bow which bond to flip", () => {
    let state = started("B01-003HN", "B01-008N");
    const gordin = place(state, 0, "B01-014N", "back");
    state.players[0].bonds.push({ instanceId: "bond-a", cardId: "B01-008N", faceUp: true });
    state.players[0].bonds.push({ instanceId: "bond-b", cardId: "B01-003HN", faceUp: true });
    state = toAction(state);
    state = applyAction(state, { type: "activateSkill", unitId: gordin.instanceId, skillIndex: 0 });
    expect(state.pendingChoice?.type).toBe("skill");
    expect(state.players[0].bonds.every((bond) => bond.faceUp)).toBe(true);
    state = applyAction(state, { type: "chooseSkill", targetId: "bond-b" });
    expect(state.players[0].bonds.find((bond) => bond.instanceId === "bond-b")?.faceUp).toBe(false);
    expect(state.players[0].bonds.find((bond) => bond.instanceId === "bond-a")?.faceUp).toBe(true);
    expect(state.pendingChoice).toBeNull();
  });

  it("asks Magical Research which hand card to retreat", () => {
    let state = started("B01-053HN", "S02-004ST");
    const miriel = place(state, 0, "S02-004ST");
    state = toAction(state);
    const discard = state.players[0].hand[0];
    state = applyAction(state, { type: "activateSkill", unitId: miriel.instanceId, skillIndex: 0 });
    expect(state.pendingChoice?.type).toBe("skill");
    const handBefore = state.players[0].hand.length;
    state = applyAction(state, { type: "chooseSkill", targetId: discard.instanceId });
    expect(state.players[0].retreat.some((card) => card.instanceId === discard.instanceId)).toBe(true);
    expect(state.players[0].hand.length).toBe(handBefore); // discarded 1, drew 1
    expect(state.pendingChoice).toBeNull();
  });
});

describe("drop explanations", () => {
  it("explains why a second same-name unit cannot be deployed", () => {
    let state = started("B01-003HN", "B01-008N");
    const bondId = state.players[0].hand[0].instanceId;
    state = applyAction(state, { type: "bond", instanceId: bondId });
    const first = state.players[0].hand.find((card) => card.cardId === "B01-008N")!.instanceId;
    state = applyAction(state, { type: "deploy", instanceId: first, area: "front" });
    const second = state.players[0].hand.find((card) => card.cardId === "B01-008N");
    expect(second).toBeTruthy();
    const reason = dropFailureReason(
      state,
      getLegalActions(state),
      { kind: "hand", instanceId: second!.instanceId },
      { type: "front" },
    );
    expect(reason).toMatch(/same name|level up|already/i);
  });
});

describe("action labels", () => {
  it("distinguishes duplicate hand copies in the action tray", () => {
    let state = started("B01-003HN", "B01-008N");
    const copies = state.players[0].hand.filter((card) => card.cardId === "B01-008N");
    expect(copies.length).toBeGreaterThan(1);
    const first = actionLabel(state, { type: "bond", instanceId: copies[0].instanceId });
    const second = actionLabel(state, { type: "bond", instanceId: copies[1].instanceId });
    expect(first).not.toBe(second);
    expect(first).toMatch(/Cain|copy|1|2/i);
  });
});
