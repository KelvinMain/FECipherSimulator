import { describe, expect, it } from "vitest";
import { parseSkill } from "../src/ui/skillText";

describe("inspect skill text", () => {
  it("splits an ACT skill into name, timing, cost, and effect", () => {
    expect(parseSkill('Young Hero ACT [ Tap This Unit, Tap 1 other ally] Choose 1 enemy, and move them.')).toEqual({
      name: "Young Hero",
      timing: "ACT",
      cost: "Tap This Unit, Tap 1 other ally",
      effect: "Choose 1 enemy, and move them.",
      raw: 'Young Hero ACT [ Tap This Unit, Tap 1 other ally] Choose 1 enemy, and move them.',
    });
  });

  it("splits CONT and support skills without a cost", () => {
    expect(parseSkill("Falchion CONT If this unit is attacking a Dragon, this unit gains +20 attack.")).toMatchObject({
      name: "Falchion",
      timing: "CONT",
      cost: null,
      effect: "If this unit is attacking a Dragon, this unit gains +20 attack.",
    });
    expect(parseSkill("Attack Support Hero Emblem Support If your attacking unit is Blade of Light, then until the end of this combat, the number of Orbs that unit's attack will destroy becomes 2.")).toMatchObject({
      name: "Attack Support Hero Emblem",
      timing: "Support",
      effect: "If your attacking unit is Blade of Light, then until the end of this combat, the number of Orbs that unit's attack will destroy becomes 2.",
    });
  });

  it("keeps SPEC and trigger skills readable", () => {
    expect(parseSkill('The Name of the Hero-King SPEC This card\'s Unit Name is also treated as "Marth".')).toMatchObject({
      name: "The Name of the Hero-King",
      timing: "SPEC",
      effect: 'This card\'s Unit Name is also treated as "Marth".',
    });
    expect(parseSkill("Repatriation of the Princess Trigger Once Per Turn When an other ally Levels Up, until the end of the turn, all allies gain +10 attack.")).toMatchObject({
      name: "Repatriation of the Princess",
      timing: "Trigger",
    });
  });
});
