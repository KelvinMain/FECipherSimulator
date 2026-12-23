import { describe, expect, it } from "vitest";
import { loadCards } from "../src/data/load";
import { applyAction, createGame, getLegalActions } from "../src/engine/game";
import { allUnits } from "../src/engine/helpers";
import { canUnitAttack, continuousMods, unitAttackValue } from "../src/skills/runtime";
import type { CardDef, GameState, Unit } from "../src/engine/types";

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
    seed: 11,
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

function card(id: string): CardDef {
  return catalog[id];
}

function toAction(state: GameState): GameState {
  state = applyAction(state, { type: "skipBond" });
  return applyAction(state, { type: "endDeployment" });
}

describe("season 1 skill coverage", () => {
  it("Hero's Disposition only applies with 2 or more other Blade of Light allies", () => {
    const state = started("B01-003HN", "B01-002N");
    const marth = place(state, 0, "B01-002N");
    expect(continuousMods(state, marth, "idle", null, null).attackBonus).toBe(0);
    place(state, 0, "B01-008N");
    place(state, 0, "B01-012N");
    expect(continuousMods(state, marth, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
  });

  it("Longevous Dragon Tribe needs the printed Bond count", () => {
    const state = started("B01-003HN", "B01-008N");
    const dragon = place(state, 0, "B01-046SR");
    expect(card("B01-046SR").skills.join(" ")).toMatch(/Bond/i);
    expect(continuousMods(state, dragon, "idle", null, null).attackBonus).toBe(0);
    for (let i = 0; i < 8; i += 1) {
      state.players[0].bonds.push({ instanceId: `bond-${i}`, cardId: "B01-008N", faceUp: true });
    }
    expect(continuousMods(state, dragon, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(30);
  });

  it("Red and Green Bond only applies when supported by the named partner", () => {
    const state = started("B01-003HN", "B01-008N");
    const cain = place(state, 0, "B01-008N");
    expect(continuousMods(state, cain, "attacking", state.players[1].front[0], card("B01-010N")).attackBonus).toBeGreaterThanOrEqual(30);
    expect(continuousMods(state, cain, "attacking", state.players[1].front[0], card("B01-012N")).attackBonus).toBe(0);
  });

  it("Class Change Skills stay off after a mere level-up", () => {
    const state = started("B02-003HN", "B02-059N");
    const camilla = place(state, 0, "B02-058SR");
    expect(continuousMods(state, camilla, "idle", null, null).attackBonus).toBe(0);
    camilla.stack.unshift({ instanceId: "base-camilla", cardId: "B02-059N" });
    expect(continuousMods(state, camilla, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(60);
  });

  it("Hero Emblem only breaks 2 orbs for a Blade of Light attacker", () => {
    const state = started("B01-003HN", "B01-008N");
    const marth = state.players[0].front[0];
    const defender = state.players[1].front[0];
    const matching = unitAttackValue(state, marth, "attacking", defender, card("B01-003HN"), false, false);
    expect(matching.mods.orbDamage).toBe(2);

    const brand = place(state, 0, "B02-003HN");
    const wrong = unitAttackValue(state, brand, "attacking", defender, card("B01-003HN"), false, false);
    expect(wrong.mods.orbDamage).toBe(1);
  });

  it("Young Hero moves a chosen enemy after paying its tap costs", () => {
    let state = toAction(started("B01-003HN", "B01-008N"));
    const ally = place(state, 0, "B01-008N");
    const enemy = place(state, 1, "B01-012N", "front");
    const marth = state.players[0].front.find((unit) => unit.isMainCharacter)!;
    const skillIndex = card("B01-003HN").skills.findIndex((skill) => /Young Hero/.test(skill));
    expect(getLegalActions(state).some((action) => action.type === "activateSkill" && action.unitId === marth.instanceId && action.skillIndex === skillIndex)).toBe(true);
    state = applyAction(state, { type: "activateSkill", unitId: marth.instanceId, skillIndex });
    expect(state.pendingChoice?.type).toBe("skill");
    state = applyAction(state, { type: "chooseSkill", targetId: ally.instanceId });
    state = applyAction(state, { type: "chooseSkill", targetId: enemy.instanceId });
    expect(state.players[1].back.some((unit) => unit.instanceId === enemy.instanceId)).toBe(true);
    expect(marth.tapped || state.players[0].front.find((unit) => unit.instanceId === marth.instanceId)?.tapped).toBe(true);
  });

  it("Steel Bow gives +10 attack until the end of the turn", () => {
    let state = started("B01-003HN", "B01-014N");
    state.players[0].bonds.push({ instanceId: "bond-gordin", cardId: "B01-014N", faceUp: true });
    const gordin = place(state, 0, "B01-014N", "back");
    state = toAction(state);
    const skillIndex = card("B01-014N").skills.findIndex((skill) => /Steel Bow/.test(skill));
    state = applyAction(state, { type: "activateSkill", unitId: gordin.instanceId, skillIndex });
    if (state.pendingChoice?.type === "skill") {
      const bond = state.players[0].bonds.find((item) => item.faceUp)!;
      state = applyAction(state, { type: "chooseSkill", targetId: bond.instanceId });
    }
    const live = allUnits(state.players[0]).find((unit) => unit.instanceId === gordin.instanceId)!;
    expect(live.tempAttack ?? 0).toBeGreaterThanOrEqual(10);
    state = applyAction(state, { type: "endAction" });
    const after = allUnits(state.players[0]).find((unit) => unit.instanceId === gordin.instanceId)!;
    expect(after.tempAttack ?? 0).toBe(0);
  });

  it("Heal returns a chosen Retreat card to hand", () => {
    let state = started("B01-003HN", "B01-008N");
    const lena = place(state, 0, "B01-026N");
    state.players[0].bonds.push(
      { instanceId: "heal-1", cardId: "B01-008N", faceUp: true },
      { instanceId: "heal-2", cardId: "B01-012N", faceUp: true },
    );
    state.players[0].retreat.push({ instanceId: "retreat-cain", cardId: "B01-008N" });
    state = toAction(state);
    const skillIndex = card("B01-026N").skills.findIndex((skill) => /\bHeal\b/.test(skill) && /\bACT\b/.test(skill));
    state = applyAction(state, { type: "activateSkill", unitId: lena.instanceId, skillIndex });
    while (state.pendingChoice?.type === "skill") {
      const choice = getLegalActions(state).find((action) => action.type === "chooseSkill");
      if (!choice || choice.type !== "chooseSkill") break;
      state = applyAction(state, choice);
    }
    expect(state.players[0].hand.some((item) => item.instanceId === "retreat-cain")).toBe(true);
  });

  it("Killing Edge makes the unit's attacks unevadable", () => {
    let state = started("B01-003HN", "B01-070R");
    const lonqu = place(state, 0, "B01-070R");
    for (let i = 0; i < 3; i += 1) {
      state.players[0].bonds.push({ instanceId: `ke-${i}`, cardId: "B01-070R", faceUp: true });
    }
    state = toAction(state);
    const skillIndex = card("B01-070R").skills.findIndex((skill) => /Killing Edge/.test(skill));
    state = applyAction(state, { type: "activateSkill", unitId: lonqu.instanceId, skillIndex });
    while (state.pendingChoice?.type === "skill") {
      const choice = getLegalActions(state).find((action) => action.type === "chooseSkill");
      if (!choice || choice.type !== "chooseSkill") break;
      state = applyAction(state, choice);
    }
    const live = allUnits(state.players[0]).find((unit) => unit.instanceId === lonqu.instanceId)!;
    expect(live.cannotEvade).toBe(true);
  });

  it("Levin Sword grants range 1-2", () => {
    let state = started("B01-003HN", "B01-008N");
    const mage = Object.values(catalog).find((item) => item.skills.some((skill) => /Levin Sword/.test(skill)));
    expect(mage).toBeTruthy();
    const unit = place(state, 0, mage!.id);
    state.players[0].bonds.push({ instanceId: "levin", cardId: mage!.id, faceUp: true });
    state = toAction(state);
    const skillIndex = mage!.skills.findIndex((skill) => /Levin Sword/.test(skill));
    state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex });
    while (state.pendingChoice?.type === "skill") {
      const choice = getLegalActions(state).find((action) => action.type === "chooseSkill");
      if (!choice || choice.type !== "chooseSkill") break;
      state = applyAction(state, choice);
    }
    const live = allUnits(state.players[0]).find((item) => item.instanceId === unit.instanceId)!;
    const backEnemy = place(state, 1, "B01-012N", "back");
    expect(live.tempRange === "1-2" || canUnitAttack(state, live, backEnemy)).toBe(true);
  });

  it("deploy AUTO taps The Slumbering Princess", () => {
    let state = started("B03-003HN", "B03-013N");
    const tiki = Object.values(catalog).find((item) => item.skills.some((skill) => /Slumbering Princess/.test(skill)));
    expect(tiki).toBeTruthy();
    state = applyAction(state, { type: "skipBond" });
    state.players[0].hand.unshift({ instanceId: "hand-tiki", cardId: tiki!.id });
    state.players[0].bonds.push({ instanceId: "tiki-bond", cardId: tiki!.id, faceUp: true });
    if (tiki!.cost > 1) {
      for (let i = 0; i < tiki!.cost; i += 1) {
        state.players[0].bonds.push({ instanceId: `tiki-extra-${i}`, cardId: tiki!.id, faceUp: true });
      }
    }
    state = applyAction(state, { type: "deploy", instanceId: "hand-tiki", area: "front" });
    const deployed = allUnits(state.players[0]).find((unit) => unit.stack.some((card) => card.instanceId === "hand-tiki"));
    expect(deployed?.tapped).toBe(true);
  });

  it("attack AUTO can raise attack when the unit attacks", () => {
    let state = started("B02-053HN", "B02-057N");
    state.turn = 2;
    const hinata = Object.values(catalog).find((item) => item.skills.some((skill) => /I'll try, too/.test(skill)));
    expect(hinata).toBeTruthy();
    const unit = place(state, 0, hinata!.id, "back");
    const defender = state.players[1].front[0];
    state = toAction(state);
    state.turn = 2;
    state = applyAction(state, { type: "attack", attackerId: unit.instanceId, defenderId: defender.instanceId });
    const live = allUnits(state.players[0]).find((item) => item.instanceId === unit.instanceId)!;
    expect((live.tempAttack ?? 0) + continuousMods(state, live, "attacking", defender, null).attackBonus).toBeGreaterThanOrEqual(30);
  });

  it("Wyvern Whip scales with other Flier allies", () => {
    const state = started("B01-003HN", "B01-008N");
    const minerva = Object.values(catalog).find((item) => item.skills.some((skill) => /Wyvern Whip CONT This unit gains \+10 attack per other Flier ally/.test(skill)));
    expect(minerva).toBeTruthy();
    const unit = place(state, 0, minerva!.id);
    expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    const flier = Object.values(catalog).find((item) => item.affinities.includes("Flier") && item.id !== minerva!.id)!;
    place(state, 0, flier.id);
    place(state, 0, flier.id === "B01-004SR" ? "B01-005N" : "B01-004SR");
    expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
  });

  it("Fateful Opponent makes unmatched support fail", () => {
    const state = started("B01-003HN", "B01-008N");
    const navarre = Object.values(catalog).find((item) => item.skills.some((skill) => /Fateful Opponent/.test(skill) && /Caeda/.test(skill)));
    expect(navarre).toBeTruthy();
    const unit = place(state, 0, navarre!.id);
    const defender = state.players[1].front[0];
    const failed = unitAttackValue(state, unit, "attacking", defender, card("B01-008N"), false, false);
    const allowed = unitAttackValue(state, unit, "attacking", defender, card("B01-005N"), false, false);
    expect(failed.parts.support).toBe(0);
    expect(allowed.parts.support).toBeGreaterThan(0);
  });
});
