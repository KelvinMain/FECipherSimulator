import { describe, expect, it } from "vitest";
import { loadCards } from "../src/data/load";
import { applyAction, createGame, getLegalActions } from "../src/engine/game";
import { allUnits } from "../src/engine/helpers";
import {
  applySupportSkill,
  canActivateSkill,
  canUnitAttack,
  continuousMods,
  unitAttackValue,
  unitHasAffinity,
} from "../src/skills/runtime";
import type { CardDef, CombatMods, GameState, Unit } from "../src/engine/types";

const catalog = loadCards();
const MC = "B01-003HN";
const FILL = "B01-008N";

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
  const def = catalog[id];
  if (!def) throw new Error("Missing card " + id);
  return def;
}

function toAction(state: GameState): GameState {
  state = applyAction(state, { type: "skipBond" });
  return applyAction(state, { type: "endDeployment" });
}

function addBonds(state: GameState, player: 0 | 1, n: number, cardId = FILL) {
  for (let i = 0; i < n; i++) {
    state.players[player].bonds.push({
      instanceId: `bond-${player}-${state.nextInstance++}`,
      cardId,
      faceUp: true,
    });
  }
}

function resolveChoices(state: GameState): GameState {
  let guard = 0;
  while (state.pendingChoice?.type === "skill" && guard++ < 24) {
    const choice = getLegalActions(state).find((a) => a.type === "chooseSkill");
    if (!choice || choice.type !== "chooseSkill") break;
    state = applyAction(state, choice);
  }
  return state;
}

function findByAffinity(aff: string): string {
  const hit = Object.values(catalog).find((c) => c.affinities.includes(aff));
  if (!hit) throw new Error("No card with " + aff);
  return hit.id;
}

function findByName(name: string): string {
  const hit = Object.values(catalog).find((c) => c.name === name);
  if (!hit) throw new Error("No card named " + name);
  return hit.id;
}

function emptyMods(): CombatMods {
  return {
    attackBonus: 0,
    supportBonus: 0,
    orbDamage: 1,
    cannotEvade: false,
    ignoreRange: false,
    rangeOverride: null,
  };
}

describe("per-card B04 + S01-S06 inventory", () => {
  describe("B04-001SR", () => {
    it("B04-001SR card data present", () => {
      const def = card("B04-001SR");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(40);
    });
  });
  describe("B04-002N", () => {
    it("B04-002N card data present", () => {
      const def = card("B04-002N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-003HN", () => {
    it("B04-003HN card data present", () => {
      const def = card("B04-003HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-003HN Flying Emblem +20 for Flier [0]", () => {
      const state = started(MC, FILL);
      const flierId = findByAffinity("Flier");
      const attacker = place(state, 0, flierId);
      const defender = state.players[1].front[0];
      const v = unitAttackValue(state, attacker, "attacking", defender, card("B04-003HN"), false, false);
      expect(v.mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-004N", () => {
    it("B04-004N card data present", () => {
      const def = card("B04-004N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(0);
    });
    it('B04-004N Carnage Form text names "Tsubasa Oribe" [0]', () => {
      expect(card("B04-004N").skills[0]).toMatch(/Carnage Form/i);
      expect(card("B04-004N").skills[0]).toContain("Tsubasa Oribe");
      // Partner card exists in catalog
    });
    it("B04-004N Mirage Emblem text [0]", () => {
      expect(card("B04-004N").supportSkills[0]).toMatch(/Mirage Emblem/i);
      expect(card("B04-004N").supportSkills[0]).toMatch(/same area as "/i);
    });
  });
  describe("B04-005SR", () => {
    it("B04-005SR card data present", () => {
      const def = card("B04-005SR");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
    it("B04-005SR CONT vs Dragon [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-005SR");
      const dragon = place(state, 1, findByAffinity("Dragon"));
      expect(continuousMods(state, unit, "attacking", dragon, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-006N", () => {
    it("B04-006N card data present", () => {
      const def = card("B04-006N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-007HN", () => {
    it("B04-007HN card data present", () => {
      const def = card("B04-007HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-007HN support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-007HN"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-008N", () => {
    it("B04-008N card data present", () => {
      const def = card("B04-008N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(0);
    });
    it('B04-008N Carnage Form text names "Touma Akagi" [0]', () => {
      expect(card("B04-008N").skills[0]).toMatch(/Carnage Form/i);
      expect(card("B04-008N").skills[0]).toContain("Touma Akagi");
      // Partner card exists in catalog
    });
    it("B04-008N Mirage Emblem text [0]", () => {
      expect(card("B04-008N").supportSkills[0]).toMatch(/Mirage Emblem/i);
      expect(card("B04-008N").supportSkills[0]).toMatch(/same area as "/i);
    });
  });
  describe("B04-009R", () => {
    it("B04-009R card data present", () => {
      const def = card("B04-009R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-010N", () => {
    it("B04-010N card data present", () => {
      const def = card("B04-010N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
    it("B04-010N ACT self attack buff [0]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "B04-010N");
      addBonds(state, 0, 4);
      place(state, 0, findByName("Draug"));
      state = toAction(state);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempAttack ?? 0).toBeGreaterThanOrEqual(40);
    });
    it("B04-010N CONT defending non-Tome [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-010N");
      
      const foe = place(state, 1, FILL);
      expect(continuousMods(state, unit, "defending", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-011HN", () => {
    it("B04-011HN card data present", () => {
      const def = card("B04-011HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B04-011HN CONT attacking non-Tome [0]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-011HN");
      const foe = place(state, 1, FILL);
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
    it("B04-011HN CONT defending non-Tome [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-011HN");
      place(state, 0, findByName("Draug"));
      const foe = place(state, 1, FILL);
      expect(continuousMods(state, unit, "defending", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
    it("B04-011HN support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        defender,
        "defending",
        attacker,
        card("B04-011HN"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-012N", () => {
    it("B04-012N card data present", () => {
      const def = card("B04-012N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(0);
    });
    it('B04-012N Carnage Form text names "Mamori Minamoto" [0]', () => {
      expect(card("B04-012N").skills[0]).toMatch(/Carnage Form/i);
      expect(card("B04-012N").skills[0]).toContain("Mamori Minamoto");
      // Partner card exists in catalog
    });
    it("B04-012N Mirage Emblem text [0]", () => {
      expect(card("B04-012N").supportSkills[0]).toMatch(/Mirage Emblem/i);
      expect(card("B04-012N").supportSkills[0]).toMatch(/same area as "/i);
    });
  });
  describe("B04-013R", () => {
    it("B04-013R card data present", () => {
      const def = card("B04-013R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("B04-014N", () => {
    it("B04-014N card data present", () => {
      const def = card("B04-014N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-015HN", () => {
    it("B04-015HN card data present", () => {
      const def = card("B04-015HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-015HN support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-015HN"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-016N", () => {
    it("B04-016N card data present", () => {
      const def = card("B04-016N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(0);
    });
    it('B04-016N Carnage Form text names "Yashiro Tsurugi" [0]', () => {
      expect(card("B04-016N").skills[0]).toMatch(/Carnage Form/i);
      expect(card("B04-016N").skills[0]).toContain("Yashiro Tsurugi");
      // Partner card exists in catalog
    });
    it("B04-016N Mirage Emblem text [0]", () => {
      expect(card("B04-016N").supportSkills[0]).toMatch(/Mirage Emblem/i);
      expect(card("B04-016N").supportSkills[0]).toMatch(/same area as "/i);
    });
  });
  describe("B04-017HN", () => {
    it("B04-017HN card data present", () => {
      const def = card("B04-017HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B04-017HN support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        defender,
        "defending",
        attacker,
        card("B04-017HN"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-017HNX", () => {
    it("B04-017HNX card data present", () => {
      const def = card("B04-017HNX");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B04-017HNX support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        defender,
        "defending",
        attacker,
        card("B04-017HNX"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-018SR", () => {
    it("B04-018SR card data present", () => {
      const def = card("B04-018SR");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
    it("B04-018SR CONT vs Dragon [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-018SR");
      const dragon = place(state, 1, findByAffinity("Dragon"));
      expect(continuousMods(state, unit, "attacking", dragon, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-019N", () => {
    it("B04-019N card data present", () => {
      const def = card("B04-019N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
  });
  describe("B04-020N", () => {
    it("B04-020N card data present", () => {
      const def = card("B04-020N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
    it("B04-020N CONT vs Dragon [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-020N");
      const dragon = place(state, 1, findByAffinity("Dragon"));
      expect(continuousMods(state, unit, "attacking", dragon, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-021HN", () => {
    it("B04-021HN card data present", () => {
      const def = card("B04-021HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-022N", () => {
    it("B04-022N card data present", () => {
      const def = card("B04-022N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(20);
    });
    it("B04-022N ACT Heal [0]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "B04-022N");
      addBonds(state, 0, 4);
      state.players[0].retreat.push({ instanceId: "ret-heal", cardId: FILL });
      state = toAction(state);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(state.players[0].hand.some((h) => h.instanceId === "ret-heal")).toBe(true);
    });
    it("B04-022N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        defender,
        "defending",
        attacker,
        card("B04-022N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-023HN", () => {
    it("B04-023HN card data present", () => {
      const def = card("B04-023HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-024N", () => {
    it("B04-024N card data present", () => {
      const def = card("B04-024N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B04-024N Magic Emblem draw+discard [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const before = state.players[0].hand.length;
      const mods = emptyMods();
      const deckBefore = state.players[0].deck.length;
      applySupportSkill(state, card("B04-024N"), true, mods, attacker);
      expect(state.players[0].hand.length).toBe(before + 1);
      expect(state.players[0].deck.length).toBe(deckBefore - 1);
    });
  });
  describe("B04-025N", () => {
    it("B04-025N card data present", () => {
      const def = card("B04-025N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(20);
    });
    it("B04-025N ACT Heal [0]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "B04-025N");
      addBonds(state, 0, 4);
      state.players[0].retreat.push({ instanceId: "ret-heal", cardId: FILL });
      state = toAction(state);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(state.players[0].hand.some((h) => h.instanceId === "ret-heal")).toBe(true);
    });
    it("B04-025N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        defender,
        "defending",
        attacker,
        card("B04-025N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-026N", () => {
    it("B04-026N card data present", () => {
      const def = card("B04-026N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(40);
    });
  });
  describe("B04-027N", () => {
    it("B04-027N card data present", () => {
      const def = card("B04-027N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(40);
    });
  });
  describe("B04-028N", () => {
    it("B04-028N card data present", () => {
      const def = card("B04-028N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(40);
    });
  });
  describe("B04-029R", () => {
    it("B04-029R card data present", () => {
      const def = card("B04-029R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-030N", () => {
    it("B04-030N card data present", () => {
      const def = card("B04-030N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
  });
  describe("B04-031R", () => {
    it("B04-031R card data present", () => {
      const def = card("B04-031R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("B04-032N", () => {
    it("B04-032N card data present", () => {
      const def = card("B04-032N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-032N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-032N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-033HN", () => {
    it("B04-033HN card data present", () => {
      const def = card("B04-033HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("B04-034N", () => {
    it("B04-034N card data present", () => {
      const def = card("B04-034N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-034N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-034N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-035R", () => {
    it("B04-035R card data present", () => {
      const def = card("B04-035R");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(20);
    });
  });
  describe("B04-036SR", () => {
    it("B04-036SR card data present", () => {
      const def = card("B04-036SR");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-037N", () => {
    it("B04-037N card data present", () => {
      const def = card("B04-037N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-037N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-037N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-038R", () => {
    it("B04-038R card data present", () => {
      const def = card("B04-038R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-039N", () => {
    it("B04-039N card data present", () => {
      const def = card("B04-039N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B04-039N Magic Emblem draw+discard [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const before = state.players[0].hand.length;
      const mods = emptyMods();
      const deckBefore = state.players[0].deck.length;
      applySupportSkill(state, card("B04-039N"), true, mods, attacker);
      expect(state.players[0].hand.length).toBe(before + 1);
      expect(state.players[0].deck.length).toBe(deckBefore - 1);
    });
  });
  describe("B04-040N", () => {
    it("B04-040N card data present", () => {
      const def = card("B04-040N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-040N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-040N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-041N", () => {
    it("B04-041N card data present", () => {
      const def = card("B04-041N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-042N", () => {
    it("B04-042N card data present", () => {
      const def = card("B04-042N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-043N", () => {
    it("B04-043N card data present", () => {
      const def = card("B04-043N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-043N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-043N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-044SR", () => {
    it("B04-044SR card data present", () => {
      const def = card("B04-044SR");
      expect(def.skills.length).toBe(3);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("B04-045R", () => {
    it("B04-045R card data present", () => {
      const def = card("B04-045R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("B04-046HN", () => {
    it("B04-046HN card data present", () => {
      const def = card("B04-046HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-046HN support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-046HN"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-047R", () => {
    it("B04-047R card data present", () => {
      const def = card("B04-047R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-048SR", () => {
    it("B04-048SR card data present", () => {
      const def = card("B04-048SR");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(20);
    });
  });
  describe("B04-049HN", () => {
    it("B04-049HN card data present", () => {
      const def = card("B04-049HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-050HN", () => {
    it("B04-050HN card data present", () => {
      const def = card("B04-050HN");
      expect(def.skills.length).toBe(3);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
    it("B04-050HN CONT vs Flier [2]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-050HN");
      const flier = place(state, 1, findByAffinity("Flier"));
      const non = place(state, 1, FILL, "back");
      expect(continuousMods(state, unit, "attacking", flier, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
    });
  });
  describe("B04-051SR", () => {
    it("B04-051SR card data present", () => {
      const def = card("B04-051SR");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("B04-052N", () => {
    it("B04-052N card data present", () => {
      const def = card("B04-052N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-053HN", () => {
    it("B04-053HN card data present", () => {
      const def = card("B04-053HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-053HN Hero Emblem orbDamage 2 [0]", () => {
      const state = started("B04-053HN", FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(state, attacker, "attacking", defender, card("B04-053HN"), false, false);
      expect(v.mods.orbDamage).toBe(2);
    });
  });
  describe("B04-054N", () => {
    it("B04-054N card data present", () => {
      const def = card("B04-054N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(0);
    });
    it('B04-054N Carnage Form text names "Itsuki Aoi" [0]', () => {
      expect(card("B04-054N").skills[0]).toMatch(/Carnage Form/i);
      expect(card("B04-054N").skills[0]).toContain("Itsuki Aoi");
      // Partner card exists in catalog
    });
    it("B04-054N Mirage Emblem text [0]", () => {
      expect(card("B04-054N").supportSkills[0]).toMatch(/Mirage Emblem/i);
      expect(card("B04-054N").supportSkills[0]).toMatch(/same area as "/i);
    });
  });
  describe("B04-055R", () => {
    it("B04-055R card data present", () => {
      const def = card("B04-055R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-056N", () => {
    it("B04-056N card data present", () => {
      const def = card("B04-056N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-057HN", () => {
    it("B04-057HN card data present", () => {
      const def = card("B04-057HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
  });
  describe("B04-058N", () => {
    it("B04-058N card data present", () => {
      const def = card("B04-058N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(0);
    });
    it('B04-058N Carnage Form text names "Kiria Kurono" [0]', () => {
      expect(card("B04-058N").skills[0]).toMatch(/Carnage Form/i);
      expect(card("B04-058N").skills[0]).toContain("Kiria Kurono");
      // Partner card exists in catalog
    });
    it("B04-058N Mirage Emblem text [0]", () => {
      expect(card("B04-058N").supportSkills[0]).toMatch(/Mirage Emblem/i);
      expect(card("B04-058N").supportSkills[0]).toMatch(/same area as "/i);
    });
  });
  describe("B04-059R", () => {
    it("B04-059R card data present", () => {
      const def = card("B04-059R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
    it("B04-059R CONT vs Flier [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-059R");
      const flier = place(state, 1, findByAffinity("Flier"));
      const non = place(state, 1, FILL, "back");
      expect(continuousMods(state, unit, "attacking", flier, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
    });
  });
  describe("B04-060N", () => {
    it("B04-060N card data present", () => {
      const def = card("B04-060N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
    it("B04-060N CONT vs Flier [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-060N");
      const flier = place(state, 1, findByAffinity("Flier"));
      const non = place(state, 1, FILL, "back");
      expect(continuousMods(state, unit, "attacking", flier, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
    });
  });
  describe("B04-061HN", () => {
    it("B04-061HN card data present", () => {
      const def = card("B04-061HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B04-061HN CONT vs Flier [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-061HN");
      const flier = place(state, 1, findByAffinity("Flier"));
      const non = place(state, 1, FILL, "back");
      expect(continuousMods(state, unit, "attacking", flier, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
    });
    it("B04-061HN support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-061HN"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-062N", () => {
    it("B04-062N card data present", () => {
      const def = card("B04-062N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it('B04-062N Carnage Form text names "Eleonora Yumizuru" [0]', () => {
      expect(card("B04-062N").skills[0]).toMatch(/Carnage Form/i);
      expect(card("B04-062N").skills[0]).toContain("Eleonora Yumizuru");
      // Partner card exists in catalog
    });
    it("B04-062N Mirage Emblem text [0]", () => {
      expect(card("B04-062N").supportSkills[0]).toMatch(/Mirage Emblem/i);
      expect(card("B04-062N").supportSkills[0]).toMatch(/same area as "/i);
    });
  });
  describe("B04-063SR", () => {
    it("B04-063SR card data present", () => {
      const def = card("B04-063SR");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("B04-064HN", () => {
    it("B04-064HN card data present", () => {
      const def = card("B04-064HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
  });
  describe("B04-065SR", () => {
    it("B04-065SR card data present", () => {
      const def = card("B04-065SR");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("B04-066HN", () => {
    it("B04-066HN card data present", () => {
      const def = card("B04-066HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
  });
  describe("B04-067SR", () => {
    it("B04-067SR card data present", () => {
      const def = card("B04-067SR");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("B04-068HN", () => {
    it("B04-068HN card data present", () => {
      const def = card("B04-068HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-068HN support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-068HN"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-069N", () => {
    it("B04-069N card data present", () => {
      const def = card("B04-069N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-070R", () => {
    it("B04-070R card data present", () => {
      const def = card("B04-070R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-071N", () => {
    it("B04-071N card data present", () => {
      const def = card("B04-071N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
  });
  describe("B04-072SR", () => {
    it("B04-072SR card data present", () => {
      const def = card("B04-072SR");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-073HN", () => {
    it("B04-073HN card data present", () => {
      const def = card("B04-073HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B04-073HN Flying Emblem is move support [0]", () => {
      const text = card("B04-073HN").supportSkills.join(" ");
      expect(text).toMatch(/Flying Emblem/i);
      // Printed effect moves an ally; applySupportSkill currently ignores move supports.
      expect(text).toMatch(/move/i);
    });
  });
  describe("B04-074N", () => {
    it("B04-074N card data present", () => {
      const def = card("B04-074N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
    it("B04-074N CONT vs Flier [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-074N");
      const flier = place(state, 1, findByAffinity("Flier"));
      const non = place(state, 1, FILL, "back");
      expect(continuousMods(state, unit, "attacking", flier, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
    });
  });
  describe("B04-075N", () => {
    it("B04-075N card data present", () => {
      const def = card("B04-075N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-076R", () => {
    it("B04-076R card data present", () => {
      const def = card("B04-076R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-077N", () => {
    it("B04-077N card data present", () => {
      const def = card("B04-077N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-077N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-077N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-078N", () => {
    it("B04-078N card data present", () => {
      const def = card("B04-078N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
    it("B04-078N ACT range 1-2 [1]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "B04-078N", "front");
      addBonds(state, 0, 4);
      // Level Skill 3 needs stack size
      if (/Level Skill 3/i.test(card("B04-078N").skills[1])) {
        unit.stack.push(
          { instanceId: "lv2", cardId: "B04-078N" },
          { instanceId: "lv3", cardId: "B04-078N" },
        );
      }
      state = toAction(state);
      expect(canActivateSkill(state, unit, 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempRange).toBe("1-2");
    });
  });
  describe("B04-079N", () => {
    it("B04-079N card data present", () => {
      const def = card("B04-079N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-080HN", () => {
    it("B04-080HN card data present", () => {
      const def = card("B04-080HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-081N", () => {
    it("B04-081N card data present", () => {
      const def = card("B04-081N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-082N", () => {
    it("B04-082N card data present", () => {
      const def = card("B04-082N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
  });
  describe("B04-083R", () => {
    it("B04-083R card data present", () => {
      const def = card("B04-083R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("B04-084N", () => {
    it("B04-084N card data present", () => {
      const def = card("B04-084N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
  });
  describe("B04-085R", () => {
    it("B04-085R card data present", () => {
      const def = card("B04-085R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-086N", () => {
    it("B04-086N card data present", () => {
      const def = card("B04-086N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-086N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-086N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-087R", () => {
    it("B04-087R card data present", () => {
      const def = card("B04-087R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
    it("B04-087R ACT range 1-2 [1]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "B04-087R", "front");
      addBonds(state, 0, 4);
      // Level Skill 3 needs stack size
      if (/Level Skill 3/i.test(card("B04-087R").skills[1])) {
        unit.stack.push(
          { instanceId: "lv2", cardId: "B04-087R" },
          { instanceId: "lv3", cardId: "B04-087R" },
        );
      }
      state = toAction(state);
      expect(canActivateSkill(state, unit, 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempRange).toBe("1-2");
    });
  });
  describe("B04-088N", () => {
    it("B04-088N card data present", () => {
      const def = card("B04-088N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-088N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-088N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-089HN", () => {
    it("B04-089HN card data present", () => {
      const def = card("B04-089HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-090N", () => {
    it("B04-090N card data present", () => {
      const def = card("B04-090N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B04-090N ACT Heal [0]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "B04-090N");
      addBonds(state, 0, 4);
      state.players[0].retreat.push({ instanceId: "ret-heal", cardId: FILL });
      state = toAction(state);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(state.players[0].hand.some((h) => h.instanceId === "ret-heal")).toBe(true);
    });
    it("B04-090N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        defender,
        "defending",
        attacker,
        card("B04-090N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-091N", () => {
    it("B04-091N card data present", () => {
      const def = card("B04-091N");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(40);
    });
    it("B04-091N CONT defending non-Tome [0]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "B04-091N");
      
      const foe = place(state, 1, FILL);
      expect(continuousMods(state, unit, "defending", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-092R", () => {
    it("B04-092R card data present", () => {
      const def = card("B04-092R");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-093N", () => {
    it("B04-093N card data present", () => {
      const def = card("B04-093N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B04-093N Flying Emblem is move support [0]", () => {
      const text = card("B04-093N").supportSkills.join(" ");
      expect(text).toMatch(/Flying Emblem/i);
      // Printed effect moves an ally; applySupportSkill currently ignores move supports.
      expect(text).toMatch(/move/i);
    });
  });
  describe("B04-094SR", () => {
    it("B04-094SR card data present", () => {
      const def = card("B04-094SR");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("B04-095N", () => {
    it("B04-095N card data present", () => {
      const def = card("B04-095N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-095N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-095N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-096N", () => {
    it("B04-096N card data present", () => {
      const def = card("B04-096N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B04-096N support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("B04-096N"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("B04-097N", () => {
    it("B04-097N card data present", () => {
      const def = card("B04-097N");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B04-097N Magic Emblem draw+discard [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const before = state.players[0].hand.length;
      const mods = emptyMods();
      const deckBefore = state.players[0].deck.length;
      applySupportSkill(state, card("B04-097N"), true, mods, attacker);
      expect(state.players[0].hand.length).toBe(before + 1);
      expect(state.players[0].deck.length).toBe(deckBefore - 1);
    });
  });
  describe("B04-098HN", () => {
    it("B04-098HN card data present", () => {
      const def = card("B04-098HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(30);
    });
  });
  describe("B04-099HN", () => {
    it("B04-099HN card data present", () => {
      const def = card("B04-099HN");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("B04-100HN", () => {
    it("B04-100HN card data present", () => {
      const def = card("B04-100HN");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
    it("B04-100HN ACT move this unit [1]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "B04-100HN", "front");
      addBonds(state, 0, 2);
      state = toAction(state);
      expect(canActivateSkill(state, unit, 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.area).toBe("back");
    });
  });
  describe("S01-001ST", () => {
    it("S01-001ST card data present", () => {
      const def = card("S01-001ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
    it("S01-001ST CONT vs Dragon [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "S01-001ST");
      const dragon = place(state, 1, findByAffinity("Dragon"));
      expect(continuousMods(state, unit, "attacking", dragon, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
  });
  describe("S01-002ST", () => {
    it("S01-002ST card data present", () => {
      const def = card("S01-002ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
    it("S01-002ST ACT range 1-2 [1]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "S01-002ST", "front");
      addBonds(state, 0, 4);
      // Level Skill 3 needs stack size
      if (/Level Skill 3/i.test(card("S01-002ST").skills[1])) {
        unit.stack.push(
          { instanceId: "lv2", cardId: "S01-002ST" },
          { instanceId: "lv3", cardId: "S01-002ST" },
        );
      }
      state = toAction(state);
      expect(canActivateSkill(state, unit, 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempRange).toBe("1-2");
    });
  });
  describe("S01-003ST", () => {
    it("S01-003ST card data present", () => {
      const def = card("S01-003ST");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
    it("S01-003ST SPEC Bond Area ban [0]", () => {
      let state = started(MC, FILL);
      state.players[0].hand.unshift({ instanceId: "spec-card", cardId: "S01-003ST" });
      let placed = false;
      try {
        state = applyAction(state, { type: "bond", instanceId: "spec-card" });
        placed = state.players[0].bonds.some((b) => b.instanceId === "spec-card");
      } catch {
        placed = false;
      }
      expect(placed).toBe(false);
    });
  });
  describe("S01-004ST", () => {
    it("S01-004ST card data present", () => {
      const def = card("S01-004ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("S01-005ST", () => {
    it("S01-005ST card data present", () => {
      const def = card("S01-005ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("S02-001ST", () => {
    it("S02-001ST card data present", () => {
      const def = card("S02-001ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
    it("S02-001ST CONT vs Dragon [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "S02-001ST");
      const dragon = place(state, 1, findByAffinity("Dragon"));
      expect(continuousMods(state, unit, "attacking", dragon, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
  });
  describe("S02-002ST", () => {
    it("S02-002ST card data present", () => {
      const def = card("S02-002ST");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("S02-002ST CONT defending non-Tome [0]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "S02-002ST");
      
      const foe = place(state, 1, FILL);
      expect(continuousMods(state, unit, "defending", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
    it("S02-002ST support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        defender,
        "defending",
        attacker,
        card("S02-002ST"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("S02-003ST", () => {
    it("S02-003ST card data present", () => {
      const def = card("S02-003ST");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("S02-003ST CONT during your turn [0]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "S02-003ST");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(20);
      state.activePlayer = 1;
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
    it("S02-003ST support emblem +20 [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const defender = state.players[1].front[0];
      const v = unitAttackValue(
        state,
        attacker,
        "attacking",
        defender,
        card("S02-003ST"),
        false,
        false,
      );
      expect(v.mods.attackBonus + v.parts.support).toBeGreaterThanOrEqual(20);
    });
  });
  describe("S02-004ST", () => {
    it("S02-004ST card data present", () => {
      const def = card("S02-004ST");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("S02-004ST Magic Emblem draw+discard [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const before = state.players[0].hand.length;
      const mods = emptyMods();
      const deckBefore = state.players[0].deck.length;
      applySupportSkill(state, card("S02-004ST"), true, mods, attacker);
      expect(state.players[0].hand.length).toBe(before + 1);
      expect(state.players[0].deck.length).toBe(deckBefore - 1);
    });
  });
  describe("S02-005ST", () => {
    it("S02-005ST card data present", () => {
      const def = card("S02-005ST");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("S02-005ST Magic Emblem draw+discard [0]", () => {
      const state = started(MC, FILL);
      const attacker = state.players[0].front[0];
      const before = state.players[0].hand.length;
      const mods = emptyMods();
      const deckBefore = state.players[0].deck.length;
      applySupportSkill(state, card("S02-005ST"), true, mods, attacker);
      expect(state.players[0].hand.length).toBe(before + 1);
      expect(state.players[0].deck.length).toBe(deckBefore - 1);
    });
  });
  describe("S03-001ST", () => {
    it("S03-001ST card data present", () => {
      const def = card("S03-001ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("S03-002ST", () => {
    it("S03-002ST card data present", () => {
      const def = card("S03-002ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
    it("S03-002ST ACT range 1-2 [0]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "S03-002ST", "front");
      addBonds(state, 0, 4);
      // Level Skill 3 needs stack size
      if (/Level Skill 3/i.test(card("S03-002ST").skills[0])) {
        unit.stack.push(
          { instanceId: "lv2", cardId: "S03-002ST" },
          { instanceId: "lv3", cardId: "S03-002ST" },
        );
      }
      state = toAction(state);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempRange).toBe("1-2");
    });
    it("S03-002ST ACT self attack buff [0]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "S03-002ST");
      addBonds(state, 0, 4);
      
      state = toAction(state);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempAttack ?? 0).toBeGreaterThanOrEqual(10);
    });
  });
  describe("S03-003ST", () => {
    it("S03-003ST card data present", () => {
      const def = card("S03-003ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
    it("S03-003ST ACT range 1-2 [0]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "S03-003ST", "front");
      addBonds(state, 0, 4);
      // Level Skill 3 needs stack size
      if (/Level Skill 3/i.test(card("S03-003ST").skills[0])) {
        unit.stack.push(
          { instanceId: "lv2", cardId: "S03-003ST" },
          { instanceId: "lv3", cardId: "S03-003ST" },
        );
      }
      state = toAction(state);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempRange).toBe("1-2");
    });
  });
  describe("S03-004ST", () => {
    it("S03-004ST card data present", () => {
      const def = card("S03-004ST");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("S03-005ST", () => {
    it("S03-005ST card data present", () => {
      const def = card("S03-005ST");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("S04-001ST", () => {
    it("S04-001ST card data present", () => {
      const def = card("S04-001ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("S04-002ST", () => {
    it("S04-002ST card data present", () => {
      const def = card("S04-002ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
    it("S04-002ST ACT range 1-2 [0]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "S04-002ST", "front");
      addBonds(state, 0, 4);
      // Level Skill 3 needs stack size
      if (/Level Skill 3/i.test(card("S04-002ST").skills[0])) {
        unit.stack.push(
          { instanceId: "lv2", cardId: "S04-002ST" },
          { instanceId: "lv3", cardId: "S04-002ST" },
        );
      }
      state = toAction(state);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempRange).toBe("1-2");
    });
    it("S04-002ST ACT self attack buff [0]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "S04-002ST");
      addBonds(state, 0, 4);
      
      state = toAction(state);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempAttack ?? 0).toBeGreaterThanOrEqual(10);
    });
  });
  describe("S04-003ST", () => {
    it("S04-003ST card data present", () => {
      const def = card("S04-003ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("S04-004ST", () => {
    it("S04-004ST card data present", () => {
      const def = card("S04-004ST");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
  });
  describe("S04-005ST", () => {
    it("S04-005ST card data present", () => {
      const def = card("S04-005ST");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("S05-001ST", () => {
    it("S05-001ST card data present", () => {
      const def = card("S05-001ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
    it("S05-001ST ACT range 1-2 [1]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "S05-001ST", "front");
      addBonds(state, 0, 4);
      // Level Skill 3 needs stack size
      if (/Level Skill 3/i.test(card("S05-001ST").skills[1])) {
        unit.stack.push(
          { instanceId: "lv2", cardId: "S05-001ST" },
          { instanceId: "lv3", cardId: "S05-001ST" },
        );
      }
      state = toAction(state);
      expect(canActivateSkill(state, unit, 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempRange).toBe("1-2");
    });
  });
  describe("S05-002ST", () => {
    it("S05-002ST card data present", () => {
      const def = card("S05-002ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("S05-003ST", () => {
    it("S05-003ST card data present", () => {
      const def = card("S05-003ST");
      expect(def.skills.length).toBe(1);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
    it("S05-003ST SPEC Bond Area ban [0]", () => {
      let state = started(MC, FILL);
      state.players[0].hand.unshift({ instanceId: "spec-card", cardId: "S05-003ST" });
      let placed = false;
      try {
        state = applyAction(state, { type: "bond", instanceId: "spec-card" });
        placed = state.players[0].bonds.some((b) => b.instanceId === "spec-card");
      } catch {
        placed = false;
      }
      expect(placed).toBe(false);
    });
  });
  describe("S05-004ST", () => {
    it("S05-004ST card data present", () => {
      const def = card("S05-004ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
    it("S05-004ST ACT self attack buff [0]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "S05-004ST");
      addBonds(state, 0, 4);
      
      state = toAction(state);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempAttack ?? 0).toBeGreaterThanOrEqual(10);
    });
  });
  describe("S05-005ST", () => {
    it("S05-005ST card data present", () => {
      const def = card("S05-005ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
    it("S05-005ST CONT vs Flier [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "S05-005ST");
      const flier = place(state, 1, findByAffinity("Flier"));
      const non = place(state, 1, FILL, "back");
      expect(continuousMods(state, unit, "attacking", flier, null).attackBonus).toBeGreaterThanOrEqual(20);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
    });
  });
  describe("S06-001ST", () => {
    it("S06-001ST card data present", () => {
      const def = card("S06-001ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
  });
  describe("S06-002ST", () => {
    it("S06-002ST card data present", () => {
      const def = card("S06-002ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(70);
    });
    it("S06-002ST ACT move this unit [1]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "S06-002ST", "front");
      addBonds(state, 0, 2);
      state = toAction(state);
      expect(canActivateSkill(state, unit, 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.area).toBe("back");
    });
  });
  describe("S06-003ST", () => {
    it("S06-003ST card data present", () => {
      const def = card("S06-003ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(60);
    });
    it("S06-003ST ACT self attack buff [1]", () => {
      let state = started(MC, FILL);
      const unit = place(state, 0, "S06-003ST");
      addBonds(state, 0, 4);
      
      state = toAction(state);
      expect(canActivateSkill(state, unit, 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
      expect(live.tempAttack ?? 0).toBeGreaterThanOrEqual(10);
    });
  });
  describe("S06-004ST", () => {
    it("S06-004ST card data present", () => {
      const def = card("S06-004ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
  });
  describe("S06-005ST", () => {
    it("S06-005ST card data present", () => {
      const def = card("S06-005ST");
      expect(def.skills.length).toBe(2);
      expect(def.supportSkills.length).toBe(0);
      expect(def.attack).toBe(50);
    });
    it("S06-005ST CONT vs Flier [1]", () => {
      const state = started(MC, FILL);
      const unit = place(state, 0, "S06-005ST");
      const flier = place(state, 1, findByAffinity("Flier"));
      const non = place(state, 1, FILL, "back");
      expect(continuousMods(state, unit, "attacking", flier, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
    });
  });
});


describe("deep skill behavior B04 + starters", () => {
  it("S01-001ST Falchion +20 vs Dragon", () => {
    const state = started(MC, FILL);
    const marth = place(state, 0, "S01-001ST");
    const dragon = place(state, 1, findByAffinity("Dragon"));
    expect(continuousMods(state, marth, "attacking", dragon, null).attackBonus).toBeGreaterThanOrEqual(20);
  });

  it("S01-001ST Prince of Light triggers on allyDeployed", () => {
    let state = started(MC, FILL);
    const marth = place(state, 0, "S01-001ST");
    place(state, 1, FILL, "back");
    addBonds(state, 0, 5);
    state = applyAction(state, { type: "skipBond" });
    state.players[0].hand.unshift({ instanceId: "cheap", cardId: "B01-008N" });
    state = applyAction(state, { type: "deploy", instanceId: "cheap", area: "front" });
    const pending = state.pendingChoice?.type === "optionalSkill" || state.pendingChoice?.type === "skill";
    const queued = (state.autoQueue ?? []).some((q) => q.unitId === marth.instanceId);
    expect(pending || queued).toBe(true);
  });

  it("S01-002ST Javelin grants range 1-2", () => {
    let state = started(MC, FILL);
    const caeda = place(state, 0, "S01-002ST");
    addBonds(state, 0, 2);
    state = toAction(state);
    const idx = card("S01-002ST").skills.findIndex((s) => /Javelin/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: caeda.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    expect(allUnits(state.players[0]).find((u) => u.instanceId === caeda.instanceId)!.tempRange).toBe("1-2");
  });

  it("S01-002ST Wyvern Whip triggers on ally deploy", () => {
    let state = started(MC, FILL);
    const caeda = place(state, 0, "S01-002ST");
    addBonds(state, 0, 5);
    state = applyAction(state, { type: "skipBond" });
    state.players[0].hand.unshift({ instanceId: "cheap2", cardId: "B01-008N" });
    state = applyAction(state, { type: "deploy", instanceId: "cheap2", area: "front" });
    const pending = state.pendingChoice?.type === "optionalSkill" || state.pendingChoice?.type === "skill";
    const queued = (state.autoQueue ?? []).some((q) => q.unitId === caeda.instanceId);
    expect(pending || queued).toBe(true);
  });

  it("S01-003ST Battlefield Mentor cannot bond", () => {
    let state = started(MC, FILL);
    state.players[0].hand.unshift({ instanceId: "jagen", cardId: "S01-003ST" });
    let placed = false;
    try {
      state = applyAction(state, { type: "bond", instanceId: "jagen" });
      placed = state.players[0].bonds.some((b) => b.instanceId === "jagen");
    } catch {
      placed = false;
    }
    expect(placed).toBe(false);
  });

  it("S01-004ST Levin Sword should grant Tome affinity", () => {
    let state = started(MC, FILL);
    const ogma = place(state, 0, "S01-004ST");
    addBonds(state, 0, 2);
    state = toAction(state);
    const idx = card("S01-004ST").skills.findIndex((s) => /Levin Sword/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: ogma.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    const live = allUnits(state.players[0]).find((u) => u.instanceId === ogma.instanceId)!;
    expect(live.tempRange).toBe("1-2");
    const kellam = place(state, 1, "S02-002ST");
    const mods = continuousMods(state, kellam, "defending", live, null);
    const treatedAsTome =
      (live.grantedSkills ?? []).some((g) => /Tome/i.test(g)) ||
      /Tome/i.test(JSON.stringify(live));
    // Expected: Armor Expertise does not apply (+0). Bug: no Tome grant => +20.
    expect(treatedAsTome || mods.attackBonus === 0).toBe(true);
  });

  it("S01-005ST Killing Edge sets cannotEvade", () => {
    let state = started(MC, FILL);
    const unit = place(state, 0, "S01-005ST");
    addBonds(state, 0, 3);
    state = toAction(state);
    const idx = card("S01-005ST").skills.findIndex((s) => /Killing Edge/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    expect(allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!.cannotEvade).toBe(true);
  });

  it("S02-001ST Sealed Falchion +20 vs Dragon", () => {
    const state = started(MC, FILL);
    const chrom = place(state, 0, "S02-001ST");
    const dragon = place(state, 1, findByAffinity("Dragon"));
    expect(continuousMods(state, chrom, "attacking", dragon, null).attackBonus).toBeGreaterThanOrEqual(20);
  });

  it("S02-002ST Armor Expertise +20 vs non-Tome", () => {
    const state = started(MC, FILL);
    const kellam = place(state, 0, "S02-002ST");
    const foe = place(state, 1, FILL);
    expect(continuousMods(state, kellam, "defending", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
  });

  it("S02-003ST Teach's Tenure +20 on your turn only", () => {
    const state = started(MC, FILL);
    const vaike = place(state, 0, "S02-003ST");
    expect(continuousMods(state, vaike, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(20);
    state.activePlayer = 1;
    expect(continuousMods(state, vaike, "idle", null, null).attackBonus).toBe(0);
  });

  it("S02-004ST Magical Research activatable", () => {
    let state = started(MC, FILL);
    const miriel = place(state, 0, "S02-004ST");
    state.players[0].hand.push({ instanceId: "disc", cardId: FILL });
    state = toAction(state);
    const idx = card("S02-004ST").skills.findIndex((s) => /Magical Research/i.test(s));
    expect(canActivateSkill(state, miriel, idx)).toBe(true);
    state = applyAction(state, { type: "activateSkill", unitId: miriel.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    expect(allUnits(state.players[0]).find((u) => u.instanceId === miriel.instanceId)!.tapped).toBe(true);
  });

  it("S02-004ST Magic Emblem support draws and discards", () => {
    const state = started(MC, FILL);
    const attacker = state.players[0].front[0];
    const before = state.players[0].hand.length;
    applySupportSkill(state, card("S02-004ST"), true, emptyMods(), attacker);
    expect(state.players[0].hand.length !== before || state.pendingChoice != null).toBe(true);
  });

  it("S02-005ST Elwind grants Anti-Fliers", () => {
    let state = started(MC, FILL);
    const ricken = place(state, 0, "S02-005ST");
    addBonds(state, 0, 2);
    state = toAction(state);
    const idx = card("S02-005ST").skills.findIndex((s) => /Elwind/i.test(s));
    expect(canActivateSkill(state, ricken, idx)).toBe(true);
    state = applyAction(state, { type: "activateSkill", unitId: ricken.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    const live = allUnits(state.players[0]).find((u) => u.instanceId === ricken.instanceId)!;
    const flier = place(state, 1, findByAffinity("Flier"));
    const bonus = continuousMods(state, live, "attacking", flier, null).attackBonus;
    const granted = (live.grantedSkills ?? []).some((g) => /Anti-Fliers/i.test(g));
    expect(granted || bonus >= 30).toBe(true);
  });

  it("S03-002ST Raijinto grants +10 and range 1-2", () => {
    let state = started(MC, FILL);
    const ryoma = place(state, 0, "S03-002ST");
    addBonds(state, 0, 2);
    state = toAction(state);
    const idx = card("S03-002ST").skills.findIndex((s) => /Raijinto/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: ryoma.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    const live = allUnits(state.players[0]).find((u) => u.instanceId === ryoma.instanceId)!;
    expect(live.tempRange).toBe("1-2");
    expect(live.tempAttack ?? 0).toBeGreaterThanOrEqual(10);
  });

  it("S03-002ST I will not yield orbDamage respects non-Hoshido bonds", () => {
    const state = started(MC, FILL);
    const ryoma = place(state, 0, "S03-002ST");
    state.players[0].orbs = [];
    state.players[0].bonds.push({ instanceId: "non-h", cardId: "B01-008N", faceUp: true });
    const mods = continuousMods(state, ryoma, "attacking", state.players[1].front[0], null);
    expect(mods.orbDamage).toBe(1);
  });

  it("S03-004ST Spy's Yumi Back Line only from Back Line", () => {
    let state = started(MC, FILL);
    const unit = place(state, 0, "S03-004ST", "back");
    addBonds(state, 0, 2);
    state = toAction(state);
    const idx = card("S03-004ST").skills.findIndex((s) => /Spy's Yumi/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    const live = allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!;
    const frontEnemy = state.players[1].front[0];
    const backEnemy = place(state, 1, FILL, "back");
    expect(canUnitAttack(state, live, backEnemy)).toBe(true);
    expect(canUnitAttack(state, live, frontEnemy)).toBe(true);
    const unmet = started(MC, FILL);
    const idle = place(unmet, 0, "S03-004ST", "back");
    const idleBack = place(unmet, 1, FILL, "back");
    expect(canUnitAttack(unmet, idle, idleBack)).toBe(false);
  });

  it("S04-002ST Siegfried grants +10 and range 1-2", () => {
    let state = started(MC, FILL);
    const xander = place(state, 0, "S04-002ST");
    addBonds(state, 0, 2);
    state = toAction(state);
    const idx = card("S04-002ST").skills.findIndex((s) => /Siegfried/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: xander.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    const live = allUnits(state.players[0]).find((u) => u.instanceId === xander.instanceId)!;
    expect(live.tempRange).toBe("1-2");
    expect(live.tempAttack ?? 0).toBeGreaterThanOrEqual(10);
  });

  it("S04-002ST Nohrian Chivalry respects non-Nohr bonds", () => {
    const state = started(MC, FILL);
    const xander = place(state, 0, "S04-002ST");
    state.players[1].orbs = [
      { instanceId: "o1", cardId: FILL },
      { instanceId: "o2", cardId: FILL },
      { instanceId: "o3", cardId: FILL },
      { instanceId: "o4", cardId: FILL },
    ];
    state.players[0].bonds.push({ instanceId: "non-n", cardId: "B01-008N", faceUp: true });
    const mods = continuousMods(state, xander, "attacking", state.players[1].front[0], null);
    expect(mods.orbDamage).toBe(1);
  });

  it("S05-001ST Ragnell requires Level 3 and Front Line", () => {
    let state = started(MC, FILL);
    place(state, 0, "S05-001ST");
    addBonds(state, 0, 2);
    state = toAction(state);
    let ike = allUnits(state.players[0]).find((u) => u.stack.some((c) => c.cardId === "S05-001ST"))!;
    const idx = card("S05-001ST").skills.findIndex((s) => /Ragnell/i.test(s));
    expect(canActivateSkill(state, ike, idx)).toBe(false);
    ike.stack.push({ instanceId: "l2", cardId: "S05-001ST" }, { instanceId: "l3", cardId: "S05-001ST" });
    expect(canActivateSkill(state, ike, idx)).toBe(true);
    state = applyAction(state, { type: "activateSkill", unitId: ike.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    ike = allUnits(state.players[0]).find((u) => u.instanceId === ike.instanceId)!;
    expect(ike.tempRange).toBe("1-2");
  });

  it("S05-001ST Brave General Advance triggers on ally level-up", () => {
    let state = started(MC, FILL);
    const ike = place(state, 0, "S05-001ST");
    const ally = place(state, 0, "B01-008N");
    addBonds(state, 0, 5);
    state = applyAction(state, { type: "skipBond" });
    state.players[0].hand.unshift({ instanceId: "lvl", cardId: "B01-008N" });
    state = applyAction(state, { type: "levelUp", instanceId: "lvl", unitId: ally.instanceId });
    const liveIke = allUnits(state.players[0]).find((u) => u.instanceId === ike.instanceId)!;
    const mods = continuousMods(state, liveIke, "attacking", state.players[1].front[0], null);
    expect(mods.orbDamage).toBe(2);
  });

  it("S05-003ST Greil cannot bond", () => {
    let state = started(MC, FILL);
    state.players[0].hand.unshift({ instanceId: "greil", cardId: "S05-003ST" });
    let placed = false;
    try {
      state = applyAction(state, { type: "bond", instanceId: "greil" });
      placed = state.players[0].bonds.some((b) => b.instanceId === "greil");
    } catch {
      placed = false;
    }
    expect(placed).toBe(false);
  });

  it("S05-005ST Master of the Wind +20 vs Flier", () => {
    const state = started(MC, FILL);
    const soren = place(state, 0, "S05-005ST");
    const flier = place(state, 1, findByAffinity("Flier"));
    expect(continuousMods(state, soren, "attacking", flier, null).attackBonus).toBeGreaterThanOrEqual(20);
  });

  it("S06-002ST First on the Scene moves this unit", () => {
    let state = started(MC, FILL);
    const tsubasa = place(state, 0, "S06-002ST", "front");
    state = toAction(state);
    const idx = card("S06-002ST").skills.findIndex((s) => /First on the Scene/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: tsubasa.instanceId, skillIndex: idx });
    const live = allUnits(state.players[0]).find((u) => u.instanceId === tsubasa.instanceId)!;
    expect(live.area).toBe("back");
  });

  it("S06-002ST Tsubasa's Kiss buffs same-area allies after move", () => {
    let state = started(MC, FILL);
    const tsubasa = place(state, 0, "S06-002ST", "front");
    const ally = place(state, 0, FILL, "back");
    state = toAction(state);
    const idx = card("S06-002ST").skills.findIndex((s) => /First on the Scene/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: tsubasa.instanceId, skillIndex: idx });
    const liveT = allUnits(state.players[0]).find((u) => u.instanceId === tsubasa.instanceId)!;
    const liveA = allUnits(state.players[0]).find((u) => u.instanceId === ally.instanceId)!;
    expect(liveT.area).toBe(liveA.area);
    expect(continuousMods(state, liveA, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    expect(continuousMods(state, liveT, "idle", null, null).attackBonus).toBe(0);
  });

  it("S06-003ST Burning Lancer +10", () => {
    let state = started(MC, FILL);
    const touma = place(state, 0, "S06-003ST");
    addBonds(state, 0, 2);
    state = toAction(state);
    const idx = card("S06-003ST").skills.findIndex((s) => /Burning Lancer/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: touma.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    expect(allUnits(state.players[0]).find((u) => u.instanceId === touma.instanceId)!.tempAttack ?? 0).toBeGreaterThanOrEqual(10);
  });

  it("S06-005ST Anti-Fliers +30", () => {
    const state = started(MC, FILL);
    const ele = place(state, 0, "S06-005ST");
    const flier = place(state, 1, findByAffinity("Flier"));
    expect(continuousMods(state, ele, "attacking", flier, null).attackBonus).toBeGreaterThanOrEqual(30);
  });

  it("S06-005ST Horror Hunter should not grant unrestricted ignoreRange", () => {
    let state = started(MC, FILL);
    const ele = place(state, 0, "S06-005ST", "back");
    addBonds(state, 0, 2);
    state = toAction(state);
    const idx = card("S06-005ST").skills.findIndex((s) => /Horror Hunter/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: ele.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    const live = allUnits(state.players[0]).find((u) => u.instanceId === ele.instanceId)!;
    const flierBack = place(state, 1, findByAffinity("Flier"), "back");
    const nonFlierBack = place(state, 1, FILL, "back");
    expect(canUnitAttack(state, live, flierBack)).toBe(true);
    expect(canUnitAttack(state, live, nonFlierBack)).toBe(false);
  });

  it("B04-004N Carnage Form protects beside Tsubasa", () => {
    let state = toAction(started(MC, FILL));
    const caeda = place(state, 0, "B04-004N");
    place(state, 0, "B04-003HN");
    state = applyAction(state, { type: "endAction" });
    state = applyAction(state, { type: "skipBond" });
    state = applyAction(state, { type: "endDeployment" });
    const atk = state.players[1].front[0];
    atk.tempAttack = 200;
    state = applyAction(state, { type: "attack", attackerId: atk.instanceId, defenderId: caeda.instanceId });
    let guard = 0;
    while (state.combat && guard++ < 40) {
      const acts = getLegalActions(state);
      const next =
        acts.find((a) =>
          [
            "confirmSupport",
            "skipSupport",
            "noSupport",
            "declineCritical",
            "declineEvade",
            "confirmResult",
            "acceptOptionalSkill",
            "declineOptionalSkill",
          ].includes(a.type),
        ) ?? acts.find((a) => a.type !== "attack" && a.type !== "endAction");
      if (!next) break;
      state = applyAction(state, next);
    }
    expect(allUnits(state.players[0]).some((u) => u.instanceId === caeda.instanceId)).toBe(true);
  });

  it("B04-035R Dance untaps an ally", () => {
    let state = started(MC, FILL);
    const phina = place(state, 0, "B04-035R");
    const ally = place(state, 0, FILL);
    ally.tapped = true;
    state = toAction(state);
    const idx = card("B04-035R").skills.findIndex((s) => /Dance/i.test(s));
    expect(canActivateSkill(state, phina, idx)).toBe(true);
    state = applyAction(state, { type: "activateSkill", unitId: phina.instanceId, skillIndex: idx });
    // Prefer choosing the tapped ally
    let guard = 0;
    while (state.pendingChoice?.type === "skill" && guard++ < 12) {
      const choices = getLegalActions(state).filter((a) => a.type === "chooseSkill") as { type: "chooseSkill"; targetId: string }[];
      const pick = choices.find((c) => c.targetId === ally.instanceId) ?? choices[0];
      if (!pick) break;
      state = applyAction(state, pick);
    }
    expect(allUnits(state.players[0]).find((u) => u.instanceId === ally.instanceId)!.tapped).toBe(false);
  });

  it("B04-018SR Falchion +20 vs Dragon", () => {
    const state = started(MC, FILL);
    const marth = place(state, 0, "B04-018SR");
    const dragon = place(state, 1, findByAffinity("Dragon"));
    expect(continuousMods(state, marth, "attacking", dragon, null).attackBonus).toBeGreaterThanOrEqual(20);
  });

  it("B04-011HN Microwavin Heart needs allied Draug", () => {
    const state = started(MC, FILL);
    const mamori = place(state, 0, "B04-011HN");
    const foe = place(state, 1, FILL);
    expect(continuousMods(state, mamori, "defending", foe, null).attackBonus).toBe(0);
    place(state, 0, "B04-012N");
    expect(continuousMods(state, mamori, "defending", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
  });

  it("B04-001SR Grand Finale untaps all other allies", () => {
    let state = started(MC, FILL);
    const unit = place(state, 0, "B04-001SR");
    const ally = place(state, 0, FILL);
    ally.tapped = true;
    const mc = state.players[0].front.find((u) => u.isMainCharacter)!;
    mc.tapped = true;
    addBonds(state, 0, 3);
    state.players[0].hand.push({ instanceId: "hand-tsubasa", cardId: "B04-001SR" });
    state = toAction(state);
    const idx = card("B04-001SR").skills.findIndex((s) => /Grand Finale/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    expect(allUnits(state.players[0]).find((u) => u.instanceId === ally.instanceId)!.tapped).toBe(false);
    expect(allUnits(state.players[0]).find((u) => u.instanceId === mc.instanceId)!.tapped).toBe(false);
  });

  it("B04-055R Maze sends 2 opponent hand cards to Retreat", () => {
    let state = started(MC, FILL);
    const unit = place(state, 0, "B04-055R");
    addBonds(state, 0, 3);
    state.players[0].hand.push({ instanceId: "hand-kiria", cardId: "B04-055R" });
    while (state.players[1].hand.length < 5) state.players[1].hand.push({ instanceId: "opp-" + state.nextInstance++, cardId: FILL });
    const oppBefore = state.players[1].hand.length;
    const retBefore = state.players[1].retreat.length;
    state = toAction(state);
    const idx = card("B04-055R").skills.findIndex((s) => /Maze/i.test(s));
    state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: idx });
    state = resolveChoices(state);
    expect(state.players[1].hand.length).toBe(oppBefore - 2);
    expect(state.players[1].retreat.length).toBe(retBefore + 2);
  });

  it("B04-064HN Name of the Hero King class-changes Marth onto Lucina", () => {
    let state = started(MC, FILL);
    const unit = place(state, 0, "B04-064HN");
    state.players[0].hand.unshift({ instanceId: "hand-marth-adv", cardId: "B01-001SR" });
    addBonds(state, 0, 6);
    state = applyAction(state, { type: "skipBond" });
    const cc = getLegalActions(state).find((a) => a.type === "classChange" && (a as { instanceId?: string; unitId?: string }).instanceId === "hand-marth-adv" && (a as { unitId?: string }).unitId === unit.instanceId);
    expect(cc).toBeTruthy();
    state = applyAction(state, cc!);
    expect(allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!.stack.some((s) => s.cardId === "B01-001SR")).toBe(true);
  });

  it("B04-084N Every Possibility grants Lance Axe Bow Tome Staff Dragonstone and Fang", () => {
    const state = started(MC, FILL);
    const unit = place(state, 0, "B04-084N");
    for (const aff of ["Lance", "Axe", "Bow", "Tome", "Staff", "Dragonstone", "Fang"]) {
      expect(unitHasAffinity(state, unit, aff)).toBe(true);
    }
    const sword = place(state, 0, FILL);
    expect(unitHasAffinity(state, sword, "Lance")).toBe(false);
  });
});
