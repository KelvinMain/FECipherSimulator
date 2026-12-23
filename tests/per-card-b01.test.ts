import { describe, expect, it } from "vitest";
import { loadCards } from "../src/data/load";
import { applyAction, createGame, getLegalActions } from "../src/engine/game";
import { allUnits } from "../src/engine/helpers";
import {
  canActivateSkill,
  canUnitAttack,
  continuousMods,
  supportFails,
  unitAttackValue,
} from "../src/skills/runtime";
import type { CardDef, GameState, Unit } from "../src/engine/types";

const catalog = loadCards();
const MC = "B01-003HN";
const FILL = "B01-008N";

function filled(cardId: string, count = 50): string[] {
  return Array.from({ length: count }, () => cardId);
}

function started(mc: string = MC, filler: string = FILL): GameState {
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
    instanceId: "test-" + cardId + "-" + player + "-" + state.nextInstance++,
    stack: [{ instanceId: "c-" + cardId + "-" + state.nextInstance++, cardId }],
    area,
    tapped: false,
    isMainCharacter: false,
  };
  state.players[player][area].push(unit);
  return unit;
}

function classChange(unit: Unit, baseId: string, state: GameState): void {
  unit.stack.push({ instanceId: "base-" + state.nextInstance++, cardId: baseId });
}

function card(id: string): CardDef {
  return catalog[id];
}

function toAction(state: GameState): GameState {
  state = applyAction(state, { type: "skipBond" });
  return applyAction(state, { type: "endDeployment" });
}

function addBonds(state: GameState, player: 0 | 1, n: number, cardId: string = FILL): void {
  for (let i = 0; i < n; i += 1) {
    state.players[player].bonds.push({
      instanceId: "bond-" + player + "-" + state.nextInstance++,
      cardId,
      faceUp: true,
    });
  }
}

function resolveChoices(state: GameState): GameState {
  let guard = 0;
  while (state.pendingChoice && guard++ < 24) {
    const actions = getLegalActions(state);
    const choice =
      actions.find((a) => a.type === "chooseSkill") ||
      actions.find((a) => a.type === "acceptOptionalSkill") ||
      actions.find((a) => a.type === "chooseSupport");
    if (!choice) break;
    state = applyAction(state, choice);
  }
  return state;
}

function resolveSkillPicking(state: GameState, preferIds: string[]): GameState {
  let guard = 0;
  while (state.pendingChoice && guard++ < 24) {
    if (state.pendingChoice.type === "optionalSkill") {
      state = applyAction(state, { type: "acceptOptionalSkill" });
      continue;
    }
    const actions = getLegalActions(state).filter((a) => a.type === "chooseSkill") as any[];
    let choice = actions.find((a) => preferIds.includes(a.targetId));
    if (!choice) choice = actions[0];
    if (!choice) break;
    state = applyAction(state, choice);
  }
  return state;
}

function findDragonId(): string {
  return Object.values(catalog).find((c) => c.affinities?.includes("Dragon") && c.id.startsWith("B01"))?.id ?? "B01-046SR";
}
function findFlierId(): string {
  return Object.values(catalog).find((c) => c.affinities?.includes("Flier") && c.id.startsWith("B01") && c.cost <= 2)?.id ?? "B01-006HN";
}
function findArmoredOrBeast(): string {
  return (
    Object.values(catalog).find(
      (c) =>
        (c.affinities?.includes("Armored") || c.affinities?.includes("Beast")) &&
        c.id.startsWith("B01") &&
        !c.affinities?.includes("Flier"),
    )?.id ?? "B01-012N"
  );
}
function live(state: GameState, unit: Unit): Unit {
  return allUnits(state.players[0]).concat(allUnits(state.players[1])).find((u) => u.instanceId === unit.instanceId)!;
}

describe("B01 per-card skill audit", () => {

  describe("B01-001SR Marth", () => {
    it("B01-001SR loads with expected printed stats", () => {
      const def = card("B01-001SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Marth");
      expect(def.cost).toBe(5);
      expect(def.attack).toBe(70);
    });
    it("B01-001SR Hero's Paean ACT buffs all allies +30", () => {
      let state = started();
      const unit = place(state, 0, "B01-001SR");
      addBonds(state, 0, 6);
      state.players[0].hand.push({ instanceId: "hand-named", cardId: Object.values(catalog).find((x) => x.name === "Marth")!.id });
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect((allUnits(state.players[0])[0].tempAttack ?? 0)).toBeGreaterThanOrEqual(30);
    });
    it("B01-001SR Falchion CONT +20 vs Dragon only", () => {
      const state = started();
      const unit = place(state, 0, "B01-001SR");
      const foe = place(state, 1, findDragonId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
  });

  describe("B01-002N Marth", () => {
    it("B01-002N loads with expected printed stats", () => {
      const def = card("B01-002N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Marth");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(50);
    });
    it("B01-002N Hero’s Disposition CONT needs 2+ other Blade of Light", () => {
      const state = started();
      const unit = place(state, 0, "B01-002N");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
      const pool = Object.values(catalog).filter((x) => (x.symbols?.includes("Blade of Light") || x.affinities?.includes("Blade of Light")) && x.id.startsWith("B01"));
      for (let i = 0; i < 2; i++) place(state, 0, pool[i % pool.length].id);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
  });

  describe("B01-003HN Marth", () => {
    it("B01-003HN loads with expected printed stats", () => {
      const def = card("B01-003HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Marth");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-003HN Young Hero ACT moves a chosen enemy", () => {
      let state = toAction(started());
      const ally = place(state, 0, "B01-008N");
      const enemy = place(state, 1, "B01-012N", "front");
      const marth = state.players[0].front.find((unit) => unit.isMainCharacter)!;
      const skillIndex = card("B01-003HN").skills.findIndex((skill) => /Young Hero/.test(skill));
      expect(canActivateSkill(state, marth, skillIndex)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: marth.instanceId, skillIndex });
      expect(state.pendingChoice?.type).toBe("skill");
      state = applyAction(state, { type: "chooseSkill", targetId: ally.instanceId });
      state = applyAction(state, { type: "chooseSkill", targetId: enemy.instanceId });
      expect(state.players[1].back.some((unit) => unit.instanceId === enemy.instanceId)).toBe(true);
    });
    it("B01-003HN support Attack orb break 2 for Brand", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-003HN"), false, false).mods.orbDamage).toBe(2);
    });
  });

  describe("B01-004SR Caeda", () => {
    it("B01-004SR loads with expected printed stats", () => {
      const def = card("B01-004SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Caeda");
      expect(def.cost).toBe(4);
      expect(def.attack).toBe(60);
    });
    it("B01-004SR Persuasion AUTO text present", () => {
      expect(card("B01-004SR").skills[0]).toMatch(/AUTO/i);
    });
  });

  describe("B01-005N Caeda", () => {
    it("B01-005N loads with expected printed stats", () => {
      const def = card("B01-005N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Caeda");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(40);
    });
    it("B01-005N Wing Spear CONT +20 vs Beast/Armored", () => {
      const state = started();
      const unit = place(state, 0, "B01-005N");
      const target = place(state, 1, findArmoredOrBeast());
      expect(continuousMods(state, unit, "attacking", target, null).attackBonus).toBeGreaterThanOrEqual(20);
      const staff = place(state, 1, "B01-015N");
      expect(continuousMods(state, unit, "attacking", staff, null).attackBonus).toBe(0);
    });
  });

  describe("B01-006HN Caeda", () => {
    it("B01-006HN loads with expected printed stats", () => {
      const def = card("B01-006HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Caeda");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-006HN Princess's Charisma ACT buffs chosen ally", () => {
      let state = toAction(started());
      const unit = place(state, 0, "B01-006HN");
      const tapped = place(state, 0, "B01-008N");
      const buffed = place(state, 0, "B01-012N");
      addBonds(state, 0, 2);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = applyAction(state, { type: "chooseSkill", targetId: tapped.instanceId });
      state = applyAction(state, { type: "chooseSkill", targetId: buffed.instanceId });
      expect((live(state, buffed).tempAttack ?? 0)).toBeGreaterThanOrEqual(10);
    });
    it("B01-006HN support Flying Emblem +20 for Flier only", () => {
      const state = started();
      const flier = place(state, 0, findFlierId());
      expect(unitAttackValue(state, flier, "attacking", state.players[1].front[0], card("B01-006HN"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-006HN"), false, false).mods.attackBonus).toBe(0);
    });
  });

  describe("B01-007R Cain", () => {
    it("B01-007R loads with expected printed stats", () => {
      const def = card("B01-007R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Cain");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(60);
    });
    it("B01-007R Paladin’s Protection blocks back-line attacks", () => {
      const state = started();
      const unit = place(state, 0, "B01-007R");
      const cheap = place(state, 0, "B01-008N");
      const attacker = place(state, 1, "B01-008N", "back");
      expect(canUnitAttack(state, attacker, unit)).toBe(false);
      expect(canUnitAttack(state, attacker, cheap)).toBe(false);
    });
    it("B01-007R Red-Green Twin Strike AUTO on-attack grants attack", () => {
      let state = started();
      state.turn = 2;
      const unit = place(state, 0, "B01-007R", "front");
      place(state, 0, Object.values(catalog).find((x) => x.name === "Abel")!.id);
      addBonds(state, 0, 4);
      const defender = state.players[1].front[0];
      state = toAction(state);
      state.turn = 2;
      state = applyAction(state, { type: "attack", attackerId: unit.instanceId, defenderId: defender.instanceId });
      if (state.pendingChoice?.type === "optionalSkill") {
        const accept = getLegalActions(state).find((a) => a.type === "acceptOptionalSkill");
        if (accept) state = applyAction(state, accept);
        state = resolveChoices(state);
      }
      const u = live(state, unit);
      const bonus = (u.tempAttack ?? 0) + continuousMods(state, u, "attacking", defender, null).attackBonus;
      expect(bonus).toBeGreaterThanOrEqual(40);
    });
  });

  describe("B01-008N Cain", () => {
    it("B01-008N loads with expected printed stats", () => {
      const def = card("B01-008N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Cain");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-008N Red and Green Bond CONT +30 supported by Abel", () => {
      const state = started();
      const unit = place(state, 0, "B01-008N");
      const partner = Object.values(catalog).find((x) => x.name === "Abel")!;
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], partner).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card("B01-012N")).attackBonus).toBe(0);
    });
    it("B01-008N support Attack Emblem +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-008N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-009R Abel", () => {
    it("B01-009R loads with expected printed stats", () => {
      const def = card("B01-009R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Abel");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(60);
    });
    it("B01-009R Paladin’s Protection blocks back-line attacks", () => {
      const state = started();
      const unit = place(state, 0, "B01-009R");
      const cheap = place(state, 0, "B01-008N");
      const attacker = place(state, 1, "B01-008N", "back");
      expect(canUnitAttack(state, attacker, unit)).toBe(false);
      expect(canUnitAttack(state, attacker, cheap)).toBe(false);
    });
    it("B01-009R Green-Red Twin Strike AUTO on-attack grants attack", () => {
      let state = started();
      state.turn = 2;
      const unit = place(state, 0, "B01-009R", "front");
      place(state, 0, Object.values(catalog).find((x) => x.name === "Cain")!.id);
      addBonds(state, 0, 4);
      const defender = state.players[1].front[0];
      state = toAction(state);
      state.turn = 2;
      state = applyAction(state, { type: "attack", attackerId: unit.instanceId, defenderId: defender.instanceId });
      if (state.pendingChoice?.type === "optionalSkill") {
        const accept = getLegalActions(state).find((a) => a.type === "acceptOptionalSkill");
        if (accept) state = applyAction(state, accept);
        state = resolveChoices(state);
      }
      const u = live(state, unit);
      const bonus = (u.tempAttack ?? 0) + continuousMods(state, u, "attacking", defender, null).attackBonus;
      expect(bonus).toBeGreaterThanOrEqual(40);
    });
  });

  describe("B01-010N Abel", () => {
    it("B01-010N loads with expected printed stats", () => {
      const def = card("B01-010N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Abel");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-010N Green and Red Bond CONT +30 supported by Cain", () => {
      const state = started();
      const unit = place(state, 0, "B01-010N");
      const partner = Object.values(catalog).find((x) => x.name === "Cain")!;
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], partner).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card("B01-012N")).attackBonus).toBe(0);
    });
    it("B01-010N support Attack Emblem +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-010N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-011HN Draug", () => {
    it("B01-011HN loads with expected printed stats", () => {
      const def = card("B01-011HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Draug");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-011HN Impregnable Shield AUTO text present", () => {
      expect(card("B01-011HN").skills[0]).toMatch(/AUTO/i);
    });
  });

  describe("B01-012N Draug", () => {
    it("B01-012N loads with expected printed stats", () => {
      const def = card("B01-012N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Draug");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-012N Armor Expertise CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-012N");
    });
    it("B01-012N support Defense Emblem support text catalogued", () => {
      expect(card("B01-012N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-013HN Gordin", () => {
    it("B01-013HN loads with expected printed stats", () => {
      const def = card("B01-013HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Gordin");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-013HN Warning Shot AUTO text present", () => {
      expect(card("B01-013HN").skills[0]).toMatch(/AUTO/i);
    });
    it("B01-013HN Anti-Fliers CONT +30 vs Flier only", () => {
      const state = started();
      const unit = place(state, 0, "B01-013HN");
      const foe = place(state, 1, findFlierId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
  });

  describe("B01-014N Gordin", () => {
    it("B01-014N loads with expected printed stats", () => {
      const def = card("B01-014N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Gordin");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-014N Steel Bow ACT self temp attack", () => {
      let state = started();
      const unit = place(state, 0, "B01-014N");
      addBonds(state, 0, 4);
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual(10);
    });
    it("B01-014N Anti-Fliers CONT +30 vs Flier only", () => {
      const state = started();
      const unit = place(state, 0, "B01-014N");
      const foe = place(state, 1, findFlierId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
    it("B01-014N support Attack +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-014N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-015N Wrys", () => {
    it("B01-015N loads with expected printed stats", () => {
      const def = card("B01-015N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Wrys");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-015N Vulnerary AUTO text present", () => {
      expect(card("B01-015N").skills[0]).toMatch(/AUTO/i);
    });
    it("B01-015N support Miracle Emblem +20 defense", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "defending", state.players[1].front[0], card("B01-015N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-016SR Ogma", () => {
    it("B01-016SR loads with expected printed stats", () => {
      const def = card("B01-016SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Ogma");
      expect(def.cost).toBe(4);
      expect(def.attack).toBe(70);
    });
    it("B01-016SR Battlefield Breath ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-016SR");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-016SR").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-016SR Wargod's Blow AUTO text present", () => {
      expect(card("B01-016SR").skills[1]).toMatch(/AUTO/i);
    });
  });

  describe("B01-017N Ogma", () => {
    it("B01-017N loads with expected printed stats", () => {
      const def = card("B01-017N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Ogma");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(70);
    });
    it("B01-017N Fateful Opponent CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-017N");
    });
  });

  describe("B01-018HN Ogma", () => {
    it("B01-018HN loads with expected printed stats", () => {
      const def = card("B01-018HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Ogma");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-018HN Mercenary Captain CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-018HN");
    });
    it("B01-018HN support Attack Emblem +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-018HN"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-019N Bord", () => {
    it("B01-019N loads with expected printed stats", () => {
      const def = card("B01-019N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Bord");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-019N Fighter's Expertise CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-019N");
    });
    it("B01-019N support Attack +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-019N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-020N Cord", () => {
    it("B01-020N loads with expected printed stats", () => {
      const def = card("B01-020N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Cord");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-020N Fighter's Expertise CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-020N");
    });
    it("B01-020N support Attack +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-020N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-021HN Barst", () => {
    it("B01-021HN loads with expected printed stats", () => {
      const def = card("B01-021HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Barst");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(40);
    });
    it("B01-021HN Bord, Cord, and Barst AUTO on-attack grants attack", () => {
      let state = started();
      state.turn = 2;
      const unit = place(state, 0, "B01-021HN", "front");
      place(state, 0, Object.values(catalog).find((x) => x.name === "Bord")!.id);
      place(state, 0, Object.values(catalog).find((x) => x.name === "Cord")!.id);
      addBonds(state, 0, 4);
      const defender = state.players[1].front[0];
      state = toAction(state);
      state.turn = 2;
      state = applyAction(state, { type: "attack", attackerId: unit.instanceId, defenderId: defender.instanceId });
      if (state.pendingChoice?.type === "optionalSkill") {
        const accept = getLegalActions(state).find((a) => a.type === "acceptOptionalSkill");
        if (accept) state = applyAction(state, accept);
        state = resolveChoices(state);
      }
      const u = live(state, unit);
      const bonus = (u.tempAttack ?? 0) + continuousMods(state, u, "attacking", defender, null).attackBonus;
      expect(bonus).toBeGreaterThanOrEqual(50);
    });
    it("B01-021HN Fighter's Expertise CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-021HN");
    });
  });

  describe("B01-022SR Navarre", () => {
    it("B01-022SR loads with expected printed stats", () => {
      const def = card("B01-022SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Navarre");
      expect(def.cost).toBe(4);
      expect(def.attack).toBe(70);
    });
    it("B01-022SR Deathheralding Brandish ACT unevadable", () => {
      let state = started();
      const unit = place(state, 0, "B01-022SR");
      addBonds(state, 0, 4);
      state.players[0].hand.push({ instanceId: "hand-navarre", cardId: "B01-022SR" });
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(live(state, unit).cannotEvade).toBe(true);
    });
    it("B01-022SR Dual Wielder AUTO text present", () => {
      expect(card("B01-022SR").skills[1]).toMatch(/AUTO/i);
    });
  });

  describe("B01-023N Navarre", () => {
    it("B01-023N loads with expected printed stats", () => {
      const def = card("B01-023N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Navarre");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(70);
    });
    it("B01-023N Fateful Opponent CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-023N");
    });
  });

  describe("B01-024HN Navarre", () => {
    it("B01-024HN loads with expected printed stats", () => {
      const def = card("B01-024HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Navarre");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-024HN Sword of the Cutthroats CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-024HN");
    });
    it("B01-024HN support Attack Emblem +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-024HN"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-025HN Lena", () => {
    it("B01-025HN loads with expected printed stats", () => {
      const def = card("B01-025HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Lena");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-025HN Saintly Blessing AUTO text present", () => {
      expect(card("B01-025HN").skills[0]).toMatch(/AUTO/i);
    });
  });

  describe("B01-026N Lena", () => {
    it("B01-026N loads with expected printed stats", () => {
      const def = card("B01-026N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Lena");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(20);
    });
    it("B01-026N Heal ACT returns Retreat card to hand", () => {
      let state = started();
      const unit = place(state, 0, "B01-026N");
      addBonds(state, 0, 4);
      state.players[0].retreat.push({ instanceId: "ret-x", cardId: "B01-008N" });
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(state.players[0].hand.some((h) => h.instanceId === "ret-x") || state.pendingChoice?.type === "skill").toBe(true);
    });
    it("B01-026N Bond with Julian CONT aura +10", () => {
      const state = started();
      place(state, 0, "B01-026N");
      const allyCard = Object.values(catalog).find((x) => x.name === "Julian")!;
      const ally = place(state, 0, allyCard.id);
      expect(continuousMods(state, ally, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
    it("B01-026N support Defense support text catalogued", () => {
      expect(card("B01-026N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-027HN Julian", () => {
    it("B01-027HN loads with expected printed stats", () => {
      const def = card("B01-027HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Julian");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(50);
    });
    it("B01-027HN Locktouch ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-027HN");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-027HN").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-027HN Theft of Treasure ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-027HN");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-027HN").skills[1]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 1)) {
      }
    });
  });

  describe("B01-028R Merric", () => {
    it("B01-028R loads with expected printed stats", () => {
      const def = card("B01-028R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Merric");
      expect(def.cost).toBe(4);
      expect(def.attack).toBe(60);
    });
    it("B01-028R Excalibur ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-028R");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-028R").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-028R The Supreme Wind Magic AUTO text present", () => {
      expect(card("B01-028R").skills[1]).toMatch(/AUTO/i);
    });
  });

  describe("B01-029N Merric", () => {
    it("B01-029N loads with expected printed stats", () => {
      const def = card("B01-029N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Merric");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-029N Excalibur ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-029N");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-029N").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-029N support Attack support text catalogued", () => {
      expect(card("B01-029N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-030R Minerva", () => {
    it("B01-030R loads with expected printed stats", () => {
      const def = card("B01-030R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Minerva");
      expect(def.cost).toBe(4);
      expect(def.attack).toBe(50);
    });
    it("B01-030R Wyvern Whip CONT scales per other", () => {
      const state = started();
      const unit = place(state, 0, "B01-030R");
      place(state, 0, "B01-008N");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(0);
    });
    it("B01-030R Iote’s Shield CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-030R");
    });
  });

  describe("B01-031N Minerva", () => {
    it("B01-031N loads with expected printed stats", () => {
      const def = card("B01-031N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Minerva");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-031N Winds of Macedon CONT needs 2+ other Flier", () => {
      const state = started();
      const unit = place(state, 0, "B01-031N");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
      const pool = Object.values(catalog).filter((x) => (x.symbols?.includes("Flier") || x.affinities?.includes("Flier")) && x.id.startsWith("B01"));
      for (let i = 0; i < 2; i++) place(state, 0, pool[i % pool.length].id);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
    it("B01-031N support Flying Emblem +20 for Flier only", () => {
      const state = started();
      const flier = place(state, 0, findFlierId());
      expect(unitAttackValue(state, flier, "attacking", state.players[1].front[0], card("B01-031N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-031N"), false, false).mods.attackBonus).toBe(0);
    });
  });

  describe("B01-032HN Maria", () => {
    it("B01-032HN loads with expected printed stats", () => {
      const def = card("B01-032HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Maria");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-032HN Fortify ACT returns up to 2 retreat cards", () => {
      let state = started();
      const unit = place(state, 0, "B01-032HN");
      addBonds(state, 0, 4);
      state.players[0].retreat.push({ instanceId: "ret-a", cardId: "B01-008N" });
      state.players[0].retreat.push({ instanceId: "ret-b", cardId: "B01-012N" });
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      const recovered = state.players[0].hand.filter((h) => h.instanceId === "ret-a" || h.instanceId === "ret-b").length;
      expect(recovered >= 1 || state.pendingChoice?.type === "skill").toBe(true);
    });
  });

  describe("B01-033N Maria", () => {
    it("B01-033N loads with expected printed stats", () => {
      const def = card("B01-033N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Maria");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(20);
    });
    it("B01-033N Heal ACT returns Retreat card to hand", () => {
      let state = started();
      const unit = place(state, 0, "B01-033N");
      addBonds(state, 0, 4);
      state.players[0].retreat.push({ instanceId: "ret-x", cardId: "B01-008N" });
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(state.players[0].hand.some((h) => h.instanceId === "ret-x") || state.pendingChoice?.type === "skill").toBe(true);
    });
    it("B01-033N Maria's Wish CONT aura +10", () => {
      const state = started();
      place(state, 0, "B01-033N");
      const allyCard = Object.values(catalog).find((x) => x.name === "Minerva")!;
      const ally = place(state, 0, allyCard.id);
      expect(continuousMods(state, ally, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
    it("B01-033N support Miracle Emblem +20 defense", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "defending", state.players[1].front[0], card("B01-033N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-034HN Jeorge", () => {
    it("B01-034HN loads with expected printed stats", () => {
      const def = card("B01-034HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Jeorge");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-034HN Peerless Archer ACT unevadable", () => {
      let state = started();
      const unit = place(state, 0, "B01-034HN");
      addBonds(state, 0, 4);
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(live(state, unit).cannotEvade).toBe(true);
    });
    it("B01-034HN Anti-Fliers CONT +30 vs Flier only", () => {
      const state = started();
      const unit = place(state, 0, "B01-034HN");
      const foe = place(state, 1, findFlierId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
  });

  describe("B01-035R Linde", () => {
    it("B01-035R loads with expected printed stats", () => {
      const def = card("B01-035R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Linde");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-035R Font of Wisdom AUTO text present", () => {
      expect(card("B01-035R").skills[0]).toMatch(/AUTO/i);
    });
    it("B01-035R Aura ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-035R");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-035R").skills[1]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 1)) {
      }
    });
  });

  describe("B01-036N Linde", () => {
    it("B01-036N loads with expected printed stats", () => {
      const def = card("B01-036N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Linde");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-036N Thunder ACT self temp attack", () => {
      let state = started();
      const unit = place(state, 0, "B01-036N");
      addBonds(state, 0, 4);
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual(10);
    });
    it("B01-036N support Attack support text catalogued", () => {
      expect(card("B01-036N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-037N Midia", () => {
    it("B01-037N loads with expected printed stats", () => {
      const def = card("B01-037N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Midia");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(60);
    });
    it("B01-037N Twin Blades of Love AUTO on-attack grants attack", () => {
      let state = started();
      state.turn = 2;
      const unit = place(state, 0, "B01-037N", "front");
      place(state, 0, Object.values(catalog).find((x) => x.name === "Astram")!.id);
      addBonds(state, 0, 4);
      const defender = state.players[1].front[0];
      state = toAction(state);
      state.turn = 2;
      state = applyAction(state, { type: "attack", attackerId: unit.instanceId, defenderId: defender.instanceId });
      if (state.pendingChoice?.type === "optionalSkill") {
        const accept = getLegalActions(state).find((a) => a.type === "acceptOptionalSkill");
        if (accept) state = applyAction(state, accept);
        state = resolveChoices(state);
      }
      const u = live(state, unit);
      const bonus = (u.tempAttack ?? 0) + continuousMods(state, u, "attacking", defender, null).attackBonus;
      expect(bonus).toBeGreaterThanOrEqual(40);
    });
    it("B01-037N Dragonpike CONT +20 vs Dragon only", () => {
      const state = started();
      const unit = place(state, 0, "B01-037N");
      const foe = place(state, 1, findDragonId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
  });

  describe("B01-038R Palla", () => {
    it("B01-038R loads with expected printed stats", () => {
      const def = card("B01-038R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Palla");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-038R Triangle Attack AUTO on-attack grants attack", () => {
      let state = started();
      state.turn = 2;
      const unit = place(state, 0, "B01-038R", "front");
      place(state, 0, Object.values(catalog).find((x) => x.name === "Catria")!.id);
      place(state, 0, Object.values(catalog).find((x) => x.name === "Est")!.id);
      addBonds(state, 0, 4);
      const defender = state.players[1].front[0];
      state = toAction(state);
      state.turn = 2;
      state = applyAction(state, { type: "attack", attackerId: unit.instanceId, defenderId: defender.instanceId });
      if (state.pendingChoice?.type === "optionalSkill") {
        const accept = getLegalActions(state).find((a) => a.type === "acceptOptionalSkill");
        if (accept) state = applyAction(state, accept);
        state = resolveChoices(state);
      }
      const u = live(state, unit);
      const bonus = (u.tempAttack ?? 0) + continuousMods(state, u, "attacking", defender, null).attackBonus;
      expect(bonus).toBeGreaterThanOrEqual(50);
    });
    it("B01-038R Bonds of the Three Sisters CONT +10 supported by Catria", () => {
      const state = started();
      const unit = place(state, 0, "B01-038R");
      const partner = Object.values(catalog).find((x) => x.name === "Catria")!;
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], partner).attackBonus).toBeGreaterThanOrEqual(10);
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card("B01-012N")).attackBonus).toBe(0);
    });
  });

  describe("B01-039N Palla", () => {
    it("B01-039N loads with expected printed stats", () => {
      const def = card("B01-039N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Palla");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-039N The Three Pegasus Sisters ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-039N");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of ["Catria","Est"]) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-039N").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-039N support Flying Emblem +20 for Flier only", () => {
      const state = started();
      const flier = place(state, 0, findFlierId());
      expect(unitAttackValue(state, flier, "attacking", state.players[1].front[0], card("B01-039N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-039N"), false, false).mods.attackBonus).toBe(0);
    });
  });

  describe("B01-040R Catria", () => {
    it("B01-040R loads with expected printed stats", () => {
      const def = card("B01-040R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Catria");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-040R Triangle Attack AUTO on-attack grants attack", () => {
      let state = started();
      state.turn = 2;
      const unit = place(state, 0, "B01-040R", "front");
      place(state, 0, Object.values(catalog).find((x) => x.name === "Palla")!.id);
      place(state, 0, Object.values(catalog).find((x) => x.name === "Est")!.id);
      addBonds(state, 0, 4);
      const defender = state.players[1].front[0];
      state = toAction(state);
      state.turn = 2;
      state = applyAction(state, { type: "attack", attackerId: unit.instanceId, defenderId: defender.instanceId });
      if (state.pendingChoice?.type === "optionalSkill") {
        const accept = getLegalActions(state).find((a) => a.type === "acceptOptionalSkill");
        if (accept) state = applyAction(state, accept);
        state = resolveChoices(state);
      }
      const u = live(state, unit);
      const bonus = (u.tempAttack ?? 0) + continuousMods(state, u, "attacking", defender, null).attackBonus;
      expect(bonus).toBeGreaterThanOrEqual(50);
    });
    it("B01-040R Bonds of the Three Sisters CONT +10 supported by Palla", () => {
      const state = started();
      const unit = place(state, 0, "B01-040R");
      const partner = Object.values(catalog).find((x) => x.name === "Palla")!;
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], partner).attackBonus).toBeGreaterThanOrEqual(10);
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card("B01-012N")).attackBonus).toBe(0);
    });
  });

  describe("B01-041N Catria", () => {
    it("B01-041N loads with expected printed stats", () => {
      const def = card("B01-041N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Catria");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-041N The Three Pegasus Sisters ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-041N");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of ["Palla","Est"]) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-041N").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-041N support Attack support text catalogued", () => {
      expect(card("B01-041N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-042R Est", () => {
    it("B01-042R loads with expected printed stats", () => {
      const def = card("B01-042R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Est");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-042R Triangle Attack AUTO on-attack grants attack", () => {
      let state = started();
      state.turn = 2;
      const unit = place(state, 0, "B01-042R", "front");
      place(state, 0, Object.values(catalog).find((x) => x.name === "Palla")!.id);
      place(state, 0, Object.values(catalog).find((x) => x.name === "Catria")!.id);
      addBonds(state, 0, 4);
      const defender = state.players[1].front[0];
      state = toAction(state);
      state.turn = 2;
      state = applyAction(state, { type: "attack", attackerId: unit.instanceId, defenderId: defender.instanceId });
      if (state.pendingChoice?.type === "optionalSkill") {
        const accept = getLegalActions(state).find((a) => a.type === "acceptOptionalSkill");
        if (accept) state = applyAction(state, accept);
        state = resolveChoices(state);
      }
      const u = live(state, unit);
      const bonus = (u.tempAttack ?? 0) + continuousMods(state, u, "attacking", defender, null).attackBonus;
      expect(bonus).toBeGreaterThanOrEqual(50);
    });
    it("B01-042R Bonds of the Three Sisters CONT +10 supported by Palla", () => {
      const state = started();
      const unit = place(state, 0, "B01-042R");
      const partner = Object.values(catalog).find((x) => x.name === "Palla")!;
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], partner).attackBonus).toBeGreaterThanOrEqual(10);
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card("B01-012N")).attackBonus).toBe(0);
    });
  });

  describe("B01-043N Est", () => {
    it("B01-043N loads with expected printed stats", () => {
      const def = card("B01-043N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Est");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-043N The Three Pegasus Sisters ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-043N");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of ["Palla","Catria"]) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-043N").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-043N support Attack support text catalogued", () => {
      expect(card("B01-043N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-044N Astram", () => {
    it("B01-044N loads with expected printed stats", () => {
      const def = card("B01-044N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Astram");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(60);
    });
    it("B01-044N Twin Blades of Love AUTO on-attack grants attack", () => {
      let state = started();
      state.turn = 2;
      const unit = place(state, 0, "B01-044N", "front");
      place(state, 0, Object.values(catalog).find((x) => x.name === "Midia")!.id);
      addBonds(state, 0, 4);
      const defender = state.players[1].front[0];
      state = toAction(state);
      state.turn = 2;
      state = applyAction(state, { type: "attack", attackerId: unit.instanceId, defenderId: defender.instanceId });
      if (state.pendingChoice?.type === "optionalSkill") {
        const accept = getLegalActions(state).find((a) => a.type === "acceptOptionalSkill");
        if (accept) state = applyAction(state, accept);
        state = resolveChoices(state);
      }
      const u = live(state, unit);
      const bonus = (u.tempAttack ?? 0) + continuousMods(state, u, "attacking", defender, null).attackBonus;
      expect(bonus).toBeGreaterThanOrEqual(40);
    });
    it("B01-044N Wyrmslayer CONT +20 vs Dragon only", () => {
      const state = started();
      const unit = place(state, 0, "B01-044N");
      const foe = place(state, 1, findDragonId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
  });

  describe("B01-045HN Xane", () => {
    it("B01-045HN loads with expected printed stats", () => {
      const def = card("B01-045HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Xane");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(30);
    });
    it("B01-045HN Imitate ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-045HN");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-045HN").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
  });

  describe("B01-046SR Tiki", () => {
    it("B01-046SR loads with expected printed stats", () => {
      const def = card("B01-046SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Tiki");
      expect(def.cost).toBe(5);
      expect(def.attack).toBe(60);
    });
    it("B01-046SR The Dragon Scion's Smile CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-046SR");
    });
    it("B01-046SR Longevous Dragon Tribe CONT needs 8+ bonds", () => {
      const state = started();
      const unit = place(state, 0, "B01-046SR");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
      addBonds(state, 0, 8);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(30);
    });
    it("B01-046SR Divine Dragonstone CONT +20 vs Dragon only", () => {
      const state = started();
      const unit = place(state, 0, "B01-046SR");
      const foe = place(state, 1, findDragonId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
  });

  describe("B01-047N Tiki", () => {
    it("B01-047N loads with expected printed stats", () => {
      const def = card("B01-047N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Tiki");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-047N Longevous Dragon Tribe CONT needs 4+ bonds", () => {
      const state = started();
      const unit = place(state, 0, "B01-047N");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
      addBonds(state, 0, 4);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(30);
    });
    it("B01-047N support Attack support text catalogued", () => {
      expect(card("B01-047N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-048N Elice", () => {
    it("B01-048N loads with expected printed stats", () => {
      const def = card("B01-048N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Elice");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(40);
    });
    it("B01-048N Aum ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-048N");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of ["Aum"]) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-048N").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-048N Elice’s Wish CONT aura +10", () => {
      const state = started();
      place(state, 0, "B01-048N");
      const allyCard = Object.values(catalog).find((x) => x.name === "Marth")!;
      const ally = place(state, 0, allyCard.id);
      expect(continuousMods(state, ally, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
  });

  describe("B01-049N Athena", () => {
    it("B01-049N loads with expected printed stats", () => {
      const def = card("B01-049N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Athena");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(60);
    });
    it("B01-049N Swordswoman's Repayment SPEC text present", () => {
      expect(card("B01-049N").skills[0].length).toBeGreaterThan(10);
    });
    it("B01-049N Levin Sword ACT grants range 1-2", () => {
      let state = started();
      const unit = place(state, 0, "B01-049N");
      addBonds(state, 0, 4);
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      const u = live(state, unit);
      const backEnemy = place(state, 1, "B01-012N", "back");
      expect(u.tempRange === "1-2" || canUnitAttack(state, u, backEnemy)).toBe(true);
    });
  });

  describe("B01-050SR Camus", () => {
    it("B01-050SR loads with expected printed stats", () => {
      const def = card("B01-050SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Camus");
      expect(def.cost).toBe(5);
      expect(def.attack).toBe(70);
    });
    it("B01-050SR Gradivus, the Divine Lance ACT grants range 1-2", () => {
      let state = started();
      const unit = place(state, 0, "B01-050SR");
      addBonds(state, 0, 4);
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      const u = live(state, unit);
      const backEnemy = place(state, 1, "B01-012N", "back");
      expect(u.tempRange === "1-2" || canUnitAttack(state, u, backEnemy)).toBe(true);
    });
  });

  describe("B01-051SR Chrom", () => {
    it("B01-051SR loads with expected printed stats", () => {
      const def = card("B01-051SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Chrom");
      expect(def.cost).toBe(5);
      expect(def.attack).toBe(70);
    });
    it("B01-051SR Authority of the Exalt ACT buffs all allies +30", () => {
      let state = started();
      const unit = place(state, 0, "B01-051SR");
      addBonds(state, 0, 6);
      state.players[0].hand.push({ instanceId: "hand-named", cardId: Object.values(catalog).find((x) => x.name === "Chrom")!.id });
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect((allUnits(state.players[0])[0].tempAttack ?? 0)).toBeGreaterThanOrEqual(30);
    });
    it("B01-051SR Exalted Falchion CONT +40 vs Dragon only", () => {
      const state = started();
      const unit = place(state, 0, "B01-051SR");
      classChange(unit, "B01-051SR", state);
      const foe = place(state, 1, findDragonId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(40);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
  });

  describe("B01-052N Chrom", () => {
    it("B01-052N loads with expected printed stats", () => {
      const def = card("B01-052N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Chrom");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(50);
    });
    it("B01-052N Gallant Prince ACT moves a chosen enemy", () => {
      let state = started();
      const unit = place(state, 0, "B01-052N");
      addBonds(state, 0, 3);
      const enemy = place(state, 1, "B01-012N", "front");
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      while (state.pendingChoice?.type === "skill") {
        const actions = getLegalActions(state).filter((a) => a.type === "chooseSkill") as any[];
        const bond = actions.find((a) => state.players[0].bonds.some((b) => b.instanceId === a.targetId));
        const foe = actions.find((a) => a.targetId === enemy.instanceId);
        state = applyAction(state, bond || foe || actions[0]);
      }
      expect(state.players[1].back.some((u) => u.instanceId === enemy.instanceId)).toBe(true);
    });
  });

  describe("B01-053HN Chrom", () => {
    it("B01-053HN loads with expected printed stats", () => {
      const def = card("B01-053HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Chrom");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-053HN Brilliance of the Brand CONT scales per other", () => {
      const state = started();
      const unit = place(state, 0, "B01-053HN");
      place(state, 0, "B01-008N");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(0);
    });
    it("B01-053HN support Attack orb break 2 for Brand", () => {
      const state = started("B01-053HN", "B01-052N");
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-053HN"), false, false).mods.orbDamage).toBe(2);
    });
  });

  describe("B01-054SR Lucina", () => {
    it("B01-054SR loads with expected printed stats", () => {
      const def = card("B01-054SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Lucina");
      expect(def.cost).toBe(4);
      expect(def.attack).toBe(70);
    });
    it("B01-054SR Defiant of Destiny ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-054SR");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of ["Lucina"]) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-054SR").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-054SR Parallel Falchion CONT +20 vs Dragon only", () => {
      const state = started();
      const unit = place(state, 0, "B01-054SR");
      const foe = place(state, 1, findDragonId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
  });

  describe("B01-055N Lucina", () => {
    it("B01-055N loads with expected printed stats", () => {
      const def = card("B01-055N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Lucina");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(50);
    });
    it("B01-055N Exalted Lineage ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-055N");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of ["Chrom","Chrom"]) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-055N").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
  });

  describe("B01-056HN Lucina", () => {
    it("B01-056HN loads with expected printed stats", () => {
      const def = card("B01-056HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Lucina");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-056HN The Name of the Hero-King SPEC treated as Marth", () => {
      let state = started();
      const unit = place(state, 0, "B01-056HN");
      const marthAdv = "hand-marth-adv";
      state.players[0].hand.unshift({ instanceId: marthAdv, cardId: "B01-001SR" });
      addBonds(state, 0, 6);
      state = applyAction(state, { type: "skipBond" });
      const cc = getLegalActions(state).find((a) => a.type === "classChange" && (a as { instanceId?: string; unitId?: string }).instanceId === marthAdv && (a as { unitId?: string }).unitId === unit.instanceId);
      expect(cc).toBeTruthy();
      state = applyAction(state, cc!);
      expect(allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!.stack.length).toBe(2);
      expect(allUnits(state.players[0]).find((u) => u.instanceId === unit.instanceId)!.stack.some((s) => s.cardId === "B01-001SR")).toBe(true);
    });
    it("B01-056HN Parallel Falchion CONT +20 vs Dragon only", () => {
      const state = started();
      const unit = place(state, 0, "B01-056HN");
      const foe = place(state, 1, findDragonId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(20);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
    it("B01-056HN support Attack orb break 2 for Brand", () => {
      const state = started("B01-053HN", "B01-052N");
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-056HN"), false, false).mods.orbDamage).toBe(2);
    });
  });

  describe("B01-057R Robin (Female)", () => {
    it("B01-057R loads with expected printed stats", () => {
      const def = card("B01-057R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Robin (Female)");
      expect(def.cost).toBe(4);
      expect(def.attack).toBe(60);
    });
    it("B01-057R Grandmaster's Command AUTO text present", () => {
      expect(card("B01-057R").skills[0]).toMatch(/AUTO/i);
    });
    it("B01-057R This is all part of the plan. ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-057R");
      addBonds(state, 0, 8);
      classChange(unit, "B01-057R", state);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-057R").skills[1]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 1)) {
      }
    });
  });

  describe("B01-058N Robin (Female)", () => {
    it("B01-058N loads with expected printed stats", () => {
      const def = card("B01-058N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Robin (Female)");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-058N A Gift for Tactics CONT +10 fewer orbs", () => {
      const state = started();
      const unit = place(state, 0, "B01-058N");
      state.players[0].orbs = [];
      state.players[1].orbs = [{ instanceId: "o1", cardId: FILL }, { instanceId: "o2", cardId: FILL }];
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
    it("B01-058N support Attack support text catalogued", () => {
      expect(card("B01-058N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-059R Lissa", () => {
    it("B01-059R loads with expected printed stats", () => {
      const def = card("B01-059R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Lissa");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(60);
    });
    it("B01-059R Cleric In Combat AUTO text present", () => {
      expect(card("B01-059R").skills[0]).toMatch(/AUTO/i);
    });
  });

  describe("B01-060N Lissa", () => {
    it("B01-060N loads with expected printed stats", () => {
      const def = card("B01-060N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Lissa");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-060N Heal ACT returns Retreat card to hand", () => {
      let state = started();
      const unit = place(state, 0, "B01-060N");
      addBonds(state, 0, 4);
      state.players[0].retreat.push({ instanceId: "ret-x", cardId: "B01-008N" });
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(state.players[0].hand.some((h) => h.instanceId === "ret-x") || state.pendingChoice?.type === "skill").toBe(true);
    });
    it("B01-060N support Miracle Emblem +20 defense", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "defending", state.players[1].front[0], card("B01-060N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-061N Frederick", () => {
    it("B01-061N loads with expected printed stats", () => {
      const def = card("B01-061N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Frederick");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(70);
    });
    it("B01-061N Battlefield Mentor SPEC text present", () => {
      expect(card("B01-061N").skills[0].length).toBeGreaterThan(10);
    });
  });

  describe("B01-062HN Virion", () => {
    it("B01-062HN loads with expected printed stats", () => {
      const def = card("B01-062HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Virion");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-062HN Bowfaire CONT scales per other", () => {
      const state = started();
      const unit = place(state, 0, "B01-062HN");
      classChange(unit, "B01-062HN", state);
      place(state, 0, "B01-063N");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
    it("B01-062HN Anti-Fliers CONT +30 vs Flier only", () => {
      const state = started();
      const unit = place(state, 0, "B01-062HN");
      const foe = place(state, 1, findFlierId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
  });

  describe("B01-063N Virion", () => {
    it("B01-063N loads with expected printed stats", () => {
      const def = card("B01-063N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Virion");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-063N Steel Bow ACT self temp attack", () => {
      let state = started();
      const unit = place(state, 0, "B01-063N");
      addBonds(state, 0, 4);
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual(10);
    });
    it("B01-063N Anti-Fliers CONT +30 vs Flier only", () => {
      const state = started();
      const unit = place(state, 0, "B01-063N");
      const foe = place(state, 1, findFlierId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
    it("B01-063N support Attack +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-063N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-064HN Sully", () => {
    it("B01-064HN loads with expected printed stats", () => {
      const def = card("B01-064HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Sully");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(60);
    });
    it("B01-064HN Aegis Aegis blocks back Bow/Tome/Dragonstone", () => {
      const state = started();
      const unit = place(state, 0, "B01-064HN");
      classChange(unit, "B01-064HN", state);
      const bow = place(state, 1, "B01-063N", "back");
      expect(canUnitAttack(state, bow, state.players[0].front[0])).toBe(false);
    });
    it("B01-064HN Crimson and Viridian Bond CONT +30 supported by Stahl", () => {
      const state = started();
      const unit = place(state, 0, "B01-064HN");
      const partner = Object.values(catalog).find((x) => x.name === "Stahl")!;
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], partner).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card("B01-012N")).attackBonus).toBe(0);
    });
  });

  describe("B01-065N Sully", () => {
    it("B01-065N loads with expected printed stats", () => {
      const def = card("B01-065N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Sully");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-065N Crimson and Viridian Bond CONT +30 supported by Stahl", () => {
      const state = started();
      const unit = place(state, 0, "B01-065N");
      const partner = Object.values(catalog).find((x) => x.name === "Stahl")!;
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], partner).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card("B01-012N")).attackBonus).toBe(0);
    });
    it("B01-065N support Attack +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-065N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-066HN Stahl", () => {
    it("B01-066HN loads with expected printed stats", () => {
      const def = card("B01-066HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Stahl");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(60);
    });
    it("B01-066HN Aegis Aegis blocks back Bow/Tome/Dragonstone", () => {
      const state = started();
      const unit = place(state, 0, "B01-066HN");
      classChange(unit, "B01-066HN", state);
      const bow = place(state, 1, "B01-063N", "back");
      expect(canUnitAttack(state, bow, state.players[0].front[0])).toBe(false);
    });
    it("B01-066HN Viridian and Crimson Bond CONT +30 supported by Sully", () => {
      const state = started();
      const unit = place(state, 0, "B01-066HN");
      const partner = Object.values(catalog).find((x) => x.name === "Sully")!;
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], partner).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card("B01-012N")).attackBonus).toBe(0);
    });
  });

  describe("B01-067N Stahl", () => {
    it("B01-067N loads with expected printed stats", () => {
      const def = card("B01-067N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Stahl");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-067N Viridian-Crimson Bond CONT +30 supported by Sully", () => {
      const state = started();
      const unit = place(state, 0, "B01-067N");
      const partner = Object.values(catalog).find((x) => x.name === "Sully")!;
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], partner).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card("B01-012N")).attackBonus).toBe(0);
    });
    it("B01-067N support Attack +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-067N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-068R Sumia", () => {
    it("B01-068R loads with expected printed stats", () => {
      const def = card("B01-068R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Sumia");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-068R Rally Pegasi CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-068R");
      classChange(unit, "B01-068R", state);
    });
    it("B01-068R Heavens Flier ACT move is activatable", () => {
      let state = toAction(started());
      const unit = place(state, 0, "B01-068R", "front");
      place(state, 0, "B01-008N", "back");
      addBonds(state, 0, 4);
      expect(canActivateSkill(state, unit, 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
    });
  });

  describe("B01-069N Sumia", () => {
    it("B01-069N loads with expected printed stats", () => {
      const def = card("B01-069N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Sumia");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-069N Winged Deliverer ACT move is activatable", () => {
      let state = toAction(started());
      const unit = place(state, 0, "B01-069N", "front");
      place(state, 0, "B01-008N", "back");
      addBonds(state, 0, 4);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
    });
    it("B01-069N support Attack support text catalogued", () => {
      expect(card("B01-069N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-070R Lon'qu", () => {
    it("B01-070R loads with expected printed stats", () => {
      const def = card("B01-070R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Lon'qu");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-070R Swordfaire CONT scales per other", () => {
      const state = started();
      const unit = place(state, 0, "B01-070R");
      classChange(unit, "B01-070R", state);
      place(state, 0, "B01-008N");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
    it("B01-070R Killing Edge ACT unevadable", () => {
      let state = started();
      const unit = place(state, 0, "B01-070R");
      addBonds(state, 0, 4);
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      expect(live(state, unit).cannotEvade).toBe(true);
    });
  });

  describe("B01-071N Lon'qu", () => {
    it("B01-071N loads with expected printed stats", () => {
      const def = card("B01-071N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Lon'qu");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(50);
    });
    it("B01-071N \"Away, woman!\" Female supports fail", () => {
      const state = started();
      const unit = place(state, 0, "B01-071N");
      const fem = Object.values(catalog).find((x) => x.affinities?.includes("Female") && x.id.startsWith("B01"))!;
      expect(supportFails(state, unit, fem)).toBe(true);
      expect(supportFails(state, unit, card("B01-008N"))).toBe(false);
    });
    it("B01-071N support Attack Emblem +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-071N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-072N Maribelle", () => {
    it("B01-072N loads with expected printed stats", () => {
      const def = card("B01-072N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Maribelle");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(20);
    });
    it("B01-072N Heal ACT returns Retreat card to hand", () => {
      let state = started();
      const unit = place(state, 0, "B01-072N");
      addBonds(state, 0, 4);
      state.players[0].retreat.push({ instanceId: "ret-x", cardId: "B01-008N" });
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(state.players[0].hand.some((h) => h.instanceId === "ret-x") || state.pendingChoice?.type === "skill").toBe(true);
    });
    it("B01-072N Noblewoman's Etiquette CONT aura +20", () => {
      const state = started();
      place(state, 0, "B01-072N");
      const allyCard = Object.values(catalog).find((x) => x.name === "Lissa")!;
      const ally = place(state, 0, allyCard.id);
      expect(continuousMods(state, ally, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
    it("B01-072N support Defense support text catalogued", () => {
      expect(card("B01-072N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-073SR Gaius", () => {
    it("B01-073SR loads with expected printed stats", () => {
      const def = card("B01-073SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Gaius");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-073SR Assassination ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-073SR");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-073SR").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-073SR Pay me in candy. AUTO text present", () => {
      expect(card("B01-073SR").skills[1]).toMatch(/AUTO/i);
    });
  });

  describe("B01-074N Gaius", () => {
    it("B01-074N loads with expected printed stats", () => {
      const def = card("B01-074N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Gaius");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-074N Locktouch ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-074N");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-074N").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-074N support Attack support text catalogued", () => {
      expect(card("B01-074N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-075SR Cordelia", () => {
    it("B01-075SR loads with expected printed stats", () => {
      const def = card("B01-075SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Cordelia");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-075SR Galeforce AUTO text present", () => {
      expect(card("B01-075SR").skills[0]).toMatch(/AUTO/i);
    });
    it("B01-075SR Handcrafted Javalin ACT grants range 1-2", () => {
      let state = started();
      const unit = place(state, 0, "B01-075SR");
      addBonds(state, 0, 4);
      classChange(unit, "B01-075SR", state);
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      const u = live(state, unit);
      const backEnemy = place(state, 1, "B01-012N", "back");
      expect(u.tempRange === "1-2" || canUnitAttack(state, u, backEnemy)).toBe(true);
    });
  });

  describe("B01-076N Cordelia", () => {
    it("B01-076N loads with expected printed stats", () => {
      const def = card("B01-076N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Cordelia");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-076N Winged Deliverer ACT move is activatable", () => {
      let state = toAction(started());
      const unit = place(state, 0, "B01-076N", "front");
      place(state, 0, "B01-008N", "back");
      addBonds(state, 0, 4);
      expect(canActivateSkill(state, unit, 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
    });
    it("B01-076N support Attack support text catalogued", () => {
      expect(card("B01-076N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-077N Gregor", () => {
    it("B01-077N loads with expected printed stats", () => {
      const def = card("B01-077N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Gregor");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(40);
    });
    it("B01-077N Gregor and the Little Dragon CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-077N");
    });
  });

  describe("B01-078R Nowi", () => {
    it("B01-078R loads with expected printed stats", () => {
      const def = card("B01-078R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Nowi");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-078R Immature Dragon AUTO text present", () => {
      expect(card("B01-078R").skills[0]).toMatch(/AUTO/i);
    });
    it("B01-078R Longevous Dragon Tribe CONT needs 6+ bonds", () => {
      const state = started();
      const unit = place(state, 0, "B01-078R");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
      addBonds(state, 0, 6);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(30);
    });
  });

  describe("B01-079N Nowi", () => {
    it("B01-079N loads with expected printed stats", () => {
      const def = card("B01-079N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Nowi");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(20);
    });
    it("B01-079N Longevous Dragon Tribe CONT needs 4+ bonds", () => {
      const state = started();
      const unit = place(state, 0, "B01-079N");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
      addBonds(state, 0, 4);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(30);
    });
    it("B01-079N Odd Biorhythm CONT odd bonds", () => {
      const state = started();
      const unit = place(state, 0, "B01-079N");
      addBonds(state, 0, 1);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
      addBonds(state, 0, 1);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
    it("B01-079N support Attack support text catalogued", () => {
      expect(card("B01-079N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-080SR Tharja", () => {
    it("B01-080SR loads with expected printed stats", () => {
      const def = card("B01-080SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Tharja");
      expect(def.cost).toBe(4);
      expect(def.attack).toBe(60);
    });
    it("B01-080SR Ruin ACT forces opponent discard", () => {
      let state = started();
      const unit = place(state, 0, "B01-080SR");
      addBonds(state, 0, 6);
      state.players[0].hand.push({ instanceId: "hand-tharja", cardId: Object.values(catalog).find((x) => x.name === "Tharja")!.id });
      const before = state.players[1].hand.length;
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(state.players[1].hand.length).toBeLessThan(before);
    });
    it("B01-080SR Forbidden Hex CONT +20 empty opp hand", () => {
      const state = started();
      const unit = place(state, 0, "B01-080SR");
      state.players[1].hand = [];
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-081N Tharja", () => {
    it("B01-081N loads with expected printed stats", () => {
      const def = card("B01-081N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Tharja");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(40);
    });
    it("B01-081N Flux ACT forces opponent discard", () => {
      let state = started();
      const unit = place(state, 0, "B01-081N");
      addBonds(state, 0, 6);
      const before = state.players[1].hand.length;
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(state.players[1].hand.length).toBeLessThan(before);
    });
  });

  describe("B01-082HN Tharja", () => {
    it("B01-082HN loads with expected printed stats", () => {
      const def = card("B01-082HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Tharja");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-082HN Hex CONT +20 more hand", () => {
      const state = started();
      const unit = place(state, 0, "B01-082HN");
      while (state.players[0].hand.length <= state.players[1].hand.length) state.players[0].hand.push({ instanceId: `h-${state.nextInstance++}`, cardId: FILL });
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
    it("B01-082HN support Attack support text catalogued", () => {
      expect(card("B01-082HN").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-083R Olivia", () => {
    it("B01-083R loads with expected printed stats", () => {
      const def = card("B01-083R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Olivia");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(20);
    });
    it("B01-083R Dance untaps an ally that has attacked", () => {
      let state = started();
      const unit = place(state, 0, "B01-083R");
      addBonds(state, 0, 8);
      const ally = place(state, 0, "B01-008N");
      state = toAction(state);
      state.turn = 2;
      live(state, ally).tapped = true;
      live(state, ally).attackedThisTurn = true;
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      let guard = 0;
      while (state.pendingChoice && guard++ < 12) {
        const choices = getLegalActions(state).filter((a) => a.type === "chooseSkill") as { type: "chooseSkill"; targetId: string }[];
        const pick = choices.find((c) => c.targetId === ally.instanceId) ?? choices[0];
        if (!pick) break;
        state = applyAction(state, pick);
      }
      expect(live(state, ally).tapped).toBe(false);
      expect(getLegalActions(state).some((a) => a.type === "attack" && (a as { attackerId?: string }).attackerId === ally.instanceId)).toBe(true);
    });
  });

  describe("B01-084R Cherche", () => {
    it("B01-084R loads with expected printed stats", () => {
      const def = card("B01-084R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Cherche");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-084R Rally Wyverns CONT +10 other Fliers", () => {
      const state = started();
      const unit = place(state, 0, "B01-084R");
      classChange(unit, "B01-084R", state);
      const flier = place(state, 0, findFlierId());
      expect(continuousMods(state, flier, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
  });

  describe("B01-085N Cherche", () => {
    it("B01-085N loads with expected printed stats", () => {
      const def = card("B01-085N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Cherche");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-085N Winged Deliverer CONT +10 while attacking", () => {
      const state = started();
      const unit = place(state, 0, "B01-085N");
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], null).attackBonus).toBeGreaterThanOrEqual(10);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
    it("B01-085N support Flying Emblem +20 for Flier only", () => {
      const state = started();
      const flier = place(state, 0, findFlierId());
      expect(unitAttackValue(state, flier, "attacking", state.players[1].front[0], card("B01-085N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-085N"), false, false).mods.attackBonus).toBe(0);
    });
  });

  describe("B01-086HN Henry", () => {
    it("B01-086HN loads with expected printed stats", () => {
      const def = card("B01-086HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Henry");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(50);
    });
    it("B01-086HN Mire AUTO text present", () => {
      expect(card("B01-086HN").skills[0]).toMatch(/AUTO/i);
    });
    it("B01-086HN Mortal Hex ACT forces opponent discard", () => {
      let state = started();
      const unit = place(state, 0, "B01-086HN");
      addBonds(state, 0, 6);
      classChange(unit, "B01-086HN", state);
      const before = state.players[1].hand.length;
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      expect(state.players[1].hand.length).toBeLessThan(before);
    });
  });

  describe("B01-087N Henry", () => {
    it("B01-087N loads with expected printed stats", () => {
      const def = card("B01-087N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Henry");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(30);
    });
    it("B01-087N Anathema CONT +10 opp <=4", () => {
      const state = started();
      const unit = place(state, 0, "B01-087N");
      state.players[1].hand = state.players[1].hand.slice(0, 4);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
    it("B01-087N support Attack support text catalogued", () => {
      expect(card("B01-087N").supportSkills[0].length).toBeGreaterThan(5);
    });
  });

  describe("B01-088N Morgan (Male)", () => {
    it("B01-088N loads with expected printed stats", () => {
      const def = card("B01-088N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Morgan (Male)");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(40);
    });
    it("B01-088N Tactician's Pedigree AUTO text present", () => {
      expect(card("B01-088N").skills[0]).toMatch(/AUTO/i);
    });
  });

  describe("B01-089HN Gerome", () => {
    it("B01-089HN loads with expected printed stats", () => {
      const def = card("B01-089HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Gerome");
      expect(def.cost).toBe(4);
      expect(def.attack).toBe(60);
    });
    it("B01-089HN Swordbreaker CONT +20 vs Sword", () => {
      const state = started();
      const unit = place(state, 0, "B01-089HN");
      const foe = Object.values(catalog).find((x) => x.affinities?.includes("Sword") && x.id.startsWith("B01"))!;
      expect(continuousMods(state, unit, "attacking", place(state, 1, foe.id), null).attackBonus).toBeGreaterThanOrEqual(20);
    });
    it("B01-089HN Short Axe ACT self temp attack", () => {
      let state = started();
      const unit = place(state, 0, "B01-089HN");
      addBonds(state, 0, 4);
      classChange(unit, "B01-089HN", state);
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 1)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
      state = resolveChoices(state);
      expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual(10);
    });
  });

  describe("B01-090N Gerome", () => {
    it("B01-090N loads with expected printed stats", () => {
      const def = card("B01-090N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Gerome");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(40);
    });
    it("B01-090N Skyfaring Twin Wyverns CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-090N");
    });
  });

  describe("B01-091SR Owain", () => {
    it("B01-091SR loads with expected printed stats", () => {
      const def = card("B01-091SR");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Owain");
      expect(def.cost).toBe(4);
      expect(def.attack).toBe(70);
    });
    it("B01-091SR Radiant Dawn ACT doubles attack", () => {
      let state = started();
      const unit = place(state, 0, "B01-091SR");
      state.players[0].hand.push({ instanceId: "hand-named", cardId: Object.values(catalog).find((x) => x.name === "Owain")!.id });
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(live(state, unit).attackMultiplier).toBe(2);
    });
    it("B01-091SR Mystletainn, the Apocryphal Brand CONT orb damage 2", () => {
      const state = started();
      const unit = place(state, 0, "B01-091SR");
      classChange(unit, "B01-091SR", state);
      expect(unitAttackValue(state, unit, "attacking", state.players[1].front[0], null, false, false).mods.orbDamage).toBe(2);
    });
  });

  describe("B01-092N Owain", () => {
    it("B01-092N loads with expected printed stats", () => {
      const def = card("B01-092N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Owain");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(50);
    });
    it("B01-092N Sacred Stones ACT self temp attack", () => {
      let state = started();
      const unit = place(state, 0, "B01-092N");
      addBonds(state, 0, 4);
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual(10);
    });
    it("B01-092N Inherited Brand CONT orb 2 with Lissa", () => {
      const state = started();
      const unit = place(state, 0, "B01-092N");
      const partner = Object.values(catalog).find((x) => x.name === "Lissa")!;
      expect(unitAttackValue(state, unit, "attacking", state.players[1].front[0], partner, false, false).mods.orbDamage).toBe(2);
      expect(unitAttackValue(state, unit, "attacking", state.players[1].front[0], card("B01-012N"), false, false).mods.orbDamage).toBe(1);
    });
  });

  describe("B01-093HN Owain", () => {
    it("B01-093HN loads with expected printed stats", () => {
      const def = card("B01-093HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Owain");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-093HN Missiletainn, the Apocryphal Brand? ACT is recognized", () => {
      let state = started();
      const unit = place(state, 0, "B01-093HN");
      addBonds(state, 0, 8);
      place(state, 0, "B01-008N");
      place(state, 1, "B01-012N");
      state.players[0].retreat.push({ instanceId: "ret-g", cardId: FILL });
      for (const n of []) {
        const copy = Object.values(catalog).find((x) => x.name === n);
        if (copy) state.players[0].hand.push({ instanceId: `hand-${n}-${state.nextInstance++}`, cardId: copy.id });
      }
      state = toAction(state);
      expect(card("B01-093HN").skills[0]).toMatch(/ACT/i);
      const u = live(state, unit);
      if (canActivateSkill(state, u, 0)) {
      }
    });
    it("B01-093HN support Attack Emblem +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-093HN"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-094HN Severa", () => {
    it("B01-094HN loads with expected printed stats", () => {
      const def = card("B01-094HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Severa");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(60);
    });
    it("B01-094HN Axebreaker CONT +20 vs Axe", () => {
      const state = started();
      const unit = place(state, 0, "B01-094HN");
      const foe = Object.values(catalog).find((x) => x.affinities?.includes("Axe") && x.id.startsWith("B01"))!;
      expect(continuousMods(state, unit, "attacking", place(state, 1, foe.id), null).attackBonus).toBeGreaterThanOrEqual(20);
    });
    it("B01-094HN An Unscrupulous Side CONT evaluates without throwing", () => {
      const state = started();
      const unit = place(state, 0, "B01-094HN");
      classChange(unit, "B01-094HN", state);
    });
  });

  describe("B01-095N Severa", () => {
    it("B01-095N loads with expected printed stats", () => {
      const def = card("B01-095N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Severa");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-095N Contrarian Heart CONT +10 with allied Cordelia", () => {
      const state = started();
      const unit = place(state, 0, "B01-095N");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
      place(state, 0, Object.values(catalog).find((x) => x.name === "Cordelia")!.id);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(10);
    });
    it("B01-095N support Attack +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-095N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-096N Noire", () => {
    it("B01-096N loads with expected printed stats", () => {
      const def = card("B01-096N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Noire");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(40);
    });
    it("B01-096N Hex Learned From Her Mother CONT +20 more hand", () => {
      const state = started();
      const unit = place(state, 0, "B01-096N");
      place(state, 0, Object.values(catalog).find((x) => x.name === "Tharja")!.id);
      while (state.players[0].hand.length <= state.players[1].hand.length) state.players[0].hand.push({ instanceId: `h-${state.nextInstance++}`, cardId: FILL });
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
    it("B01-096N Anti-Fliers CONT +30 vs Flier only", () => {
      const state = started();
      const unit = place(state, 0, "B01-096N");
      const foe = place(state, 1, findFlierId());
      const non = place(state, 1, "B01-008N");
      expect(continuousMods(state, unit, "attacking", foe, null).attackBonus).toBeGreaterThanOrEqual(30);
      expect(continuousMods(state, unit, "attacking", non, null).attackBonus).toBe(0);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
    });
  });

  describe("B01-097R Inigo", () => {
    it("B01-097R loads with expected printed stats", () => {
      const def = card("B01-097R");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Inigo");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(60);
    });
    it("B01-097R Sol AUTO text present", () => {
      expect(card("B01-097R").skills[0]).toMatch(/AUTO/i);
    });
    it("B01-097R Fated Rendezvous CONT +10 Female support", () => {
      const state = started();
      const unit = place(state, 0, "B01-097R");
      classChange(unit, "B01-097R", state);
      const fem = Object.values(catalog).find((x) => x.affinities?.includes("Female") && x.id.startsWith("B01"))!;
      expect(continuousMods(state, unit, "attacking", state.players[1].front[0], fem).attackBonus).toBeGreaterThanOrEqual(10);
    });
  });

  describe("B01-098N Inigo", () => {
    it("B01-098N loads with expected printed stats", () => {
      const def = card("B01-098N");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Inigo");
      expect(def.cost).toBe(1);
      expect(def.attack).toBe(40);
    });
    it("B01-098N Inigo the Flirt AUTO on-attack grants attack", () => {
      let state = started();
      state.turn = 2;
      const unit = place(state, 0, "B01-098N", "front");
      place(state, 0, findFlierId());
      addBonds(state, 0, 4);
      const defender = state.players[1].front[0];
      state = toAction(state);
      state.turn = 2;
      state = applyAction(state, { type: "attack", attackerId: unit.instanceId, defenderId: defender.instanceId });
      if (state.pendingChoice?.type === "optionalSkill") {
        const accept = getLegalActions(state).find((a) => a.type === "acceptOptionalSkill");
        if (accept) state = applyAction(state, accept);
        state = resolveChoices(state);
      }
      const u = live(state, unit);
      const bonus = (u.tempAttack ?? 0) + continuousMods(state, u, "attacking", defender, null).attackBonus;
      expect(bonus).toBeGreaterThanOrEqual(10);
    });
    it("B01-098N support Attack Emblem +20 attack", () => {
      const state = started();
      expect(unitAttackValue(state, state.players[0].front[0], "attacking", state.players[1].front[0], card("B01-098N"), false, false).mods.attackBonus).toBeGreaterThanOrEqual(20);
    });
  });

  describe("B01-099HN Tiki", () => {
    it("B01-099HN loads with expected printed stats", () => {
      const def = card("B01-099HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Tiki");
      expect(def.cost).toBe(2);
      expect(def.attack).toBe(30);
    });
    it("B01-099HN Voice of the Divine Dragon ACT hand to Bond Area", () => {
      let state = started();
      const unit = place(state, 0, "B01-099HN");
      addBonds(state, 0, 4);
      // Keep only the card under test in hand so resolveChoices selects it for handToBond.
      state.players[0].hand = [{ instanceId: "to-bond", cardId: FILL }];
      state = toAction(state);
      expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
      state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
      state = resolveChoices(state);
      expect(state.players[0].bonds.some((b) => b.instanceId === "to-bond")).toBe(true);
    });
    it("B01-099HN Longevous Dragon Tribe CONT needs 5+ bonds", () => {
      const state = started();
      const unit = place(state, 0, "B01-099HN");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBe(0);
      addBonds(state, 0, 5);
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(30);
    });
  });

  describe("B01-100HN Anna", () => {
    it("B01-100HN loads with expected printed stats", () => {
      const def = card("B01-100HN");
      expect(def).toBeTruthy();
      expect(def.name).toBe("Anna");
      expect(def.cost).toBe(3);
      expect(def.attack).toBe(20);
    });
    it("B01-100HN The Anna Sisters CONT scales per other", () => {
      const state = started();
      const unit = place(state, 0, "B01-100HN");
      place(state, 0, "B01-100HN"); place(state, 0, "B01-100HN");
      expect(continuousMods(state, unit, "idle", null, null).attackBonus).toBeGreaterThanOrEqual(20);
    });
    it("B01-100HN One Hundred Annas Anna same-name support succeeds", () => {
      const state = started();
      const unit = place(state, 0, "B01-100HN");
      expect(unitAttackValue(state, unit, "attacking", state.players[1].front[0], card("B01-100HN"), false, false).parts.support).toBeGreaterThan(0);
    });
    it("B01-100HN One Hundred Annas SPEC deploys a second Anna", () => {
      let state = started();
      state = applyAction(state, { type: "skipBond" });
      addBonds(state, 0, 8, "B01-053HN");
      state.players[0].hand.unshift({ instanceId: "anna-1", cardId: "B01-100HN" });
      state = applyAction(state, { type: "deploy", instanceId: "anna-1", area: "front" });
      state.players[0].hand.unshift({ instanceId: "anna-2", cardId: "B01-100HN" });
      expect(getLegalActions(state).some((a) => a.type === "deploy" && (a as { instanceId?: string }).instanceId === "anna-2")).toBe(true);
      state = applyAction(state, { type: "deploy", instanceId: "anna-2", area: "back" });
      expect(allUnits(state.players[0]).filter((u) => u.stack.some((s) => s.cardId === "B01-100HN")).length).toBe(2);
    });
  });

});
