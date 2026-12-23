import { describe, expect, it } from "vitest";
import { applyAction } from "../src/engine/game";
import { allUnits } from "../src/engine/helpers";
import { canActivateSkill, continuousMods } from "../src/skills/runtime";
import { FILL, UNRELATED_SUPPORT, addBonds, card, findByAffinity, findFlierId, live, place, resolveSkillPicking, started, toAction } from "./helpers/harness";

describe("remaining edge outcome assertions", () => {
  it("B01-066HN skill[1] Sully support +30 and unrelated 0", () => {
    const state = started();
    const unit = place(state, 0, "B01-066HN");
    const sully = Object.values(state.cards).find((c) => c.name === "Sully")!;
    expect(continuousMods(state, unit, "attacking", state.players[1].front[0], sully).attackBonus).toBeGreaterThanOrEqual(30);
    expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card(UNRELATED_SUPPORT)).attackBonus).toBe(0);
  });
  it("B01-067N skill[0] Sully support +30 and unrelated 0", () => {
    const state = started();
    const unit = place(state, 0, "B01-067N");
    const sully = Object.values(state.cards).find((c) => c.name === "Sully")!;
    expect(continuousMods(state, unit, "attacking", state.players[1].front[0], sully).attackBonus).toBeGreaterThanOrEqual(30);
    expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card(UNRELATED_SUPPORT)).attackBonus).toBe(0);
  });
  it("B02-016HN skill[1] +20 vs Armored relative", () => {
    const state = started();
    const unit = place(state, 0, "B02-016HN");
    const armored = place(state, 1, findByAffinity("Armored"));
    const non = place(state, 1, FILL);
    const vsA = continuousMods(state, unit, "attacking", armored, null).attackBonus;
    const vsN = continuousMods(state, unit, "attacking", non, null).attackBonus;
    expect(vsA).toBeGreaterThanOrEqual(20);
    expect(vsA - vsN).toBeGreaterThanOrEqual(20);
  });
  it("B03-066N skill[0] Siegbert support +30 and unrelated 0", () => {
    const state = started();
    const unit = place(state, 0, "B03-066N");
    const sieg = Object.values(state.cards).find((c) => c.name === "Siegbert")!;
    expect(continuousMods(state, unit, "attacking", state.players[1].front[0], sieg).attackBonus).toBeGreaterThanOrEqual(30);
    expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card(UNRELATED_SUPPORT)).attackBonus).toBe(0);
  });
  it("B04-094SR skill[1] supported by 10 Support +20 and unrelated 0", () => {
    const state = started();
    const unit = place(state, 0, "B04-094SR");
    const ten = Object.values(state.cards).find((c) => c.support === 10)!;
    expect(continuousMods(state, unit, "attacking", state.players[1].front[0], ten).attackBonus).toBeGreaterThanOrEqual(20);
    expect(continuousMods(state, unit, "attacking", state.players[1].front[0], card(UNRELATED_SUPPORT)).attackBonus).toBe(0);
  });
  it("B04-023HN skill[0] Fighting Siblings with Yuliya +10", () => {
    let state = started();
    const unit = place(state, 0, "B04-023HN");
    const yuliya = Object.values(state.cards).find((c) => c.name === "Yuliya")!;
    place(state, 0, yuliya.id);
    addBonds(state, 0, 4);
    state = toAction(state);
    expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
    state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
    state = resolveSkillPicking(state, allUnits(state.players[0]).map((u) => u.instanceId));
    expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual(10);
  });
  it("B04-026N skill[0] Palla encouragement Flier ally +20", () => {
    let state = started();
    const unit = place(state, 0, "B04-026N");
    const catria = Object.values(state.cards).find((c) => c.name === "Catria")!;
    const catriaUnit = place(state, 0, catria.id);
    const flier = place(state, 0, findFlierId());
    addBonds(state, 0, 4);
    state = toAction(state);
    expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
    state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
    state = resolveSkillPicking(state, [catriaUnit.instanceId, flier.instanceId, ...allUnits(state.players[0]).map((u) => u.instanceId)]);
    expect((live(state, flier).tempAttack ?? 0)).toBeGreaterThanOrEqual(20);
    expect((live(state, unit).tempAttack ?? 0)).toBe(0);
  });
  it("B04-044SR skill[1] Gradivus destroy then +10 and range 1-2", () => {
    let state = started();
    const unit = place(state, 0, "B04-044SR");
    const low = Object.values(state.cards).find((c) => c.cost <= 2)!;
    const foe = place(state, 1, low.id);
    addBonds(state, 0, 4);
    state = toAction(state);
    expect(canActivateSkill(state, live(state, unit), 1)).toBe(true);
    state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 1 });
    state = resolveSkillPicking(state, [foe.instanceId]);
    expect(allUnits(state.players[1]).some((u) => u.instanceId === foe.instanceId)).toBe(false);
    expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual(10);
    expect(live(state, unit).tempRange).toBe("1-2");
  });
});
