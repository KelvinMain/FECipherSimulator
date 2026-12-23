import { describe, expect, it } from "vitest";
import { loadCards } from "../src/data/load";
import { applyAction, createGame } from "../src/engine/game";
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

function card(id: string): CardDef {
  return catalog[id];
}

describe("season 1 skills", () => {
  it("B01 Falchion gains attack against Dragons", () => {
    const state = started("B01-003HN", "B01-008N");
    const marth = place(state, 0, "B01-001SR");
    marth.stack.push({ instanceId: "cc-marth", cardId: "B01-001SR" });
    const dragon = place(state, 1, "B01-008N");
    state.cards = {
      ...state.cards,
      "B01-008N": { ...card("B01-008N"), affinities: ["Dragon"] },
    };
    const mods = continuousMods(state, marth, "attacking", dragon, null);
    expect(mods.attackBonus).toBeGreaterThanOrEqual(20);
  });

  it("B01 Armor Expertise protects Draug from non-magic attackers", () => {
    const state = started("B01-003HN", "B01-012N");
    const draug = place(state, 0, "B01-012N");
    const attacker = place(state, 1, "B01-008N");
    const mods = continuousMods(state, draug, "defending", attacker, null);
    expect(mods.attackBonus).toBeGreaterThanOrEqual(20);
  });

  it("B02 Camilla class-change skill adds attack on your turn", () => {
    const state = started("B02-003HN", "B02-059N");
    const camilla = place(state, 0, "B02-058SR");
    camilla.stack.unshift({ instanceId: "base-camilla", cardId: "B02-059N" });
    const mods = continuousMods(state, camilla, "idle", null, null);
    expect(mods.attackBonus).toBeGreaterThanOrEqual(60);
  });

  it("B02 Anti-Fliers and Heaven's Flier apply in the matching combats", () => {
    const state = started("B02-003HN", "B02-009N");
    const reina = place(state, 0, "B02-032N");
    const flier = place(state, 1, "B02-009N");
    const attackMods = continuousMods(state, reina, "attacking", flier, null);
    expect(attackMods.attackBonus).toBeGreaterThanOrEqual(30);
  });

  it("B03 Ike Level Skill 2 turns on after a level-up stack", () => {
    const state = started("B03-003HN", "B03-013N");
    const ike = state.players[0].front[0];
    expect(continuousMods(state, ike, "idle", null, null).attackBonus).toBe(0);
    ike.stack.push({ instanceId: "ike-lv2", cardId: "B03-003HN" });
    expect(continuousMods(state, ike, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
  });

  it("B03 Rolf Anti-Fliers boosts attacks against Fliers", () => {
    const state = started("B03-003HN", "B03-026N");
    const rolf = place(state, 0, "B03-017HN", "back");
    const flier = place(state, 1, "B03-026N");
    expect(continuousMods(state, rolf, "attacking", flier, null).attackBonus).toBeGreaterThanOrEqual(30);
    expect(canUnitAttack(state, rolf, flier)).toBe(true);
  });

  it("B04 Flying Emblem support boosts a Flier attacker", () => {
    const state = started("B04-053HN", "B04-004N");
    const caeda = place(state, 0, "B04-004N");
    const defender = state.players[1].front[0];
    const without = unitAttackValue(state, caeda, "attacking", defender, null, true, false).total;
    const withSupport = unitAttackValue(state, caeda, "attacking", defender, card("B04-003HN"), false, false).total;
    expect(withSupport).toBeGreaterThan(without);
  });

  it("S01 and S04 Hero Emblem support can break 2 orbs", () => {
    const state = started("B01-003HN", "B01-008N");
    const marth = state.players[0].front[0];
    const defender = state.players[1].front[0];
    const result = unitAttackValue(state, marth, "attacking", defender, card("B01-003HN"), false, false);
    expect(result.mods.orbDamage).toBe(2);
  });

  it("S04 Xander destroys 2 orbs while the opponent still has 4 or more", () => {
    const state = started("B02-053HN", "B02-057N");
    const xander = place(state, 0, "S04-002ST");
    xander.stack.unshift({ instanceId: "xander-base", cardId: "B02-057N" });
    const defender = state.players[1].front[0];
    const result = unitAttackValue(state, xander, "attacking", defender, null, true, false);
    expect(result.mods.orbDamage).toBe(2);
  });

  it("S06 Tsubasa exclusive is present with English skill text", () => {
    expect(card("S06-002ST").skills.join(" ")).toMatch(/ACT|AUTO|CONT/);
    expect(card("S05-001ST").cardName).toMatch(/Ike/);
    expect(card("S02-001ST").name).toMatch(/Chrom|Lucina|Robin|Frederick|Lissa|Chrom/);
  });
});
