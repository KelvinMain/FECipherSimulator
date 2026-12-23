import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { loadCards } from "../src/data/load";

const root = path.join(__dirname);
const catalog = loadCards();

type Entry = { id: string; kind: "skill" | "support"; index: number };

function allEntries(): Entry[] {
  const out: Entry[] = [];
  for (const c of Object.values(catalog)) {
    (c.skills || []).forEach((_, index) => out.push({ id: c.id, kind: "skill", index }));
    (c.supportSkills || []).forEach((_, index) => out.push({ id: c.id, kind: "support", index }));
  }
  return out;
}

function testFiles(): string[] {
  return fs
    .readdirSync(root)
    .filter((f) => f.startsWith("per-card") && f.endsWith(".test.ts"))
    .map((f) => path.join(root, f));
}

/** Concrete effect fields that must appear somewhere in the body. */
const EFFECT_FIELDS: RegExp[] = [
  /tempAttack/,
  /attackBonus/,
  /supportBonus/,
  /orbDamage/,
  /cannotEvade/,
  /ignoreRange/,
  /tempRange/,
  /attackMultiplier/,
  /hand\.length/,
  /deck\.length/,
  /retreat\.length/,
  /bonds\.length/,
  /orbs\.length/,
  /movedThisTurn/,
  /\.area\b/,
  /supportFails/,
  /legalBondIds/,
  /classChangeCost/,
  /allUnits\(/,
  /tempAffinities/,
  /stack\.length/,
  /cannotCritical/,
  /grantedSkills/,
  /extraSymbols/,
  /treatedAs/,
  /blocked\.length/,
  /getLegalActions/,
  /unitHasAffinity/,
  /sharesUnitName/,
  /canUnitAttack/,
  /\.tapped/,
  /revealed/,
  /supportPreventsCritical/,
];

const FORBIDDEN: RegExp[] = [
  /expect\(\s*changed\s*\)/,
  /const\s+changed\s*=/,
  /const\s+effect\s*=/,
  /expect\(\s*effect\s*\)/,
  /state\.log\.some/,
  /skill\.length/,
  /expect\(true\)\.toBe\(true\)/,
  /\.not\.toThrow\(/,
  /skill\.match\(\/treated as/,
  /\/treated as\/i\.test\(skill\)/,
  /\/range\/i\.test\(text\)/,
  // Big OR across unrelated combat modifiers (generic CONT fallback)
  /ignoreRange[\s\S]{0,80}cannotEvade[\s\S]{0,80}orbDamage/,
  /attackBonus !== atk\.attackBonus[\s\S]{0,120}supportFails/,
];

function isStrictBody(body: string): boolean {
  if (FORBIDDEN.some((r) => r.test(body))) return false;
  if (!EFFECT_FIELDS.some((r) => r.test(body))) return false;
  // Must have a real assertion
  if (!/expect\(/.test(body)) return false;
  if (!/toBe(?:GreaterThan|LessThan|Truthy|Falsy)?(?:OrEqual)?\(/i.test(body) && !/toEqual\(|toContain\(/.test(body)) return false;
  // Weak proxies alone do not count: strip them and require an effect field remains with expect
  const expects = body.match(/expect\([\s\S]*?;/g) ?? [];
  const asserted = expects.join("\n");
  if (!EFFECT_FIELDS.some((r) => r.test(asserted)) && !/\.tapped/.test(asserted) && !/unitHasAffinity/.test(asserted) && !/sharesUnitName/.test(asserted) && !/canUnitAttack/.test(asserted)) return false;
  return true;
}

describe("per-card skill coverage body inspection", () => {
  it("maps each of 822 entries to a specific-effect game-state assertion", () => {
    const entries = allEntries();
    expect(entries.length).toBe(822);
    const bodies = new Map<string, string[]>();
    for (const file of testFiles()) {
      const text = fs.readFileSync(file, "utf8");
      const re = /it\(("|')([^"']+)\1\s*,\s*\(\)\s*=>\s*\{([\s\S]*?)\n  \}\);/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        const title = m[2];
        const body = m[3];
        const em = title.match(/\b([A-Z0-9]+-\d+[A-Z0-9]*)\s+(skill|support)\[(\d+)\]/);
        if (!em) continue;
        const key = em[1] + "|" + em[2] + "|" + em[3];
        const list = bodies.get(key) || [];
        list.push(body);
        bodies.set(key, list);
      }
    }

    const missing: string[] = [];
    const weak: string[] = [];
    for (const e of entries) {
      const key = e.id + "|" + e.kind + "|" + e.index;
      const list = bodies.get(key) || [];
      if (!list.length) {
        missing.push(key);
        continue;
      }
      if (!list.some(isStrictBody)) weak.push(key);
    }
    expect({
      missingCount: missing.length,
      missing: missing.slice(0, 40),
      weakCount: weak.length,
      weak: weak.slice(0, 60),
    }).toEqual({ missingCount: 0, missing: [], weakCount: 0, weak: [] });
  });
});
