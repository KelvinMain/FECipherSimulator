import {
  allUnits,
  canAttackTarget,
  drawCards,
  findUnit,
  log,
  moveUnit,
  sharesUnitName,
  topCard,
  unitDef,
  unitNames,
} from "../engine/helpers";
import type { CardDef, GameState, PendingChoice, PlayerId, PlayerState, SkillNeed, SupportJob, Unit } from "../engine/types";

export interface CombatMods {
  attackBonus: number;
  supportBonus: number;
  orbDamage: number;
  cannotEvade: boolean;
  ignoreRange: boolean;
  rangeOverride: string | null;
}

type SkillUnit = Unit;

function normalize(text: string): string {
  return text.replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
}

function treatedAs(def: CardDef, trait: string): boolean {
  const needle = trait.toLowerCase();
  return def.skills.some((skill) => {
    const text = normalize(skill);
    const match = text.match(/treated as(?: a)? ([^.()]+)/i);
    if (!match) return false;
    return match[1]
      .split(/\s*,\s*|\s+and\s+/i)
      .map((part) => part.replace(/^(?:and|a|an)\s+/i, "").trim().toLowerCase())
      .some((part) => part === needle);
  });
}

function hasAffinity(def: CardDef, affinity: string): boolean {
  return def.affinities.some((item) => item.toLowerCase() === affinity.toLowerCase()) || treatedAs(def, affinity);
}

function hasSymbol(def: CardDef, symbol: string): boolean {
  return def.symbols.some((item) => item.toLowerCase() === symbol.toLowerCase()) || treatedAs(def, symbol);
}

function unitHasSymbol(state: GameState, unit: Unit, symbol: string): boolean {
  const def = unitDef(state, unit);
  if (hasSymbol(def, symbol)) return true;
  if (symbol.toLowerCase() !== "hoshido" || !hasSymbol(def, "Nohr")) return false;
  const owner = ownerOf(state, unit);
  return allUnits(owner).some((ally) => unitSkills(state, ally).some((skill) => /Treat all Nohr allies[\s\S]*Hoshido/i.test(skill)));
}

function skillName(skill: string): string {
  return normalize(skill).split(/\s+(?:ACT|AUTO|CONT|SUPP|SPEC|Trigger|SPECIAL)\b/i)[0]?.trim() ?? skill;
}

function skillClauses(skill: string): string[] {
  const text = skill.trim();
  const parts = text.split(/(?=\b(?:CONT|ACT|AUTO|SPEC|Trigger)\b)/i).map((part) => part.trim()).filter(Boolean);
  if (parts.length <= 1) return [text];
  const named = !/^(?:CONT|ACT|AUTO|SPEC|Trigger)\b/i.test(parts[0]);
  const name = named ? parts.shift()! : "";
  return parts.map((part) => (name ? `${name} ${part}` : part));
}

function effectText(skill: string): string {
  return normalize(skill)
    .replace(/^[\s\S]*?\b(?:When|At the start|At start|At the end|Each time)\b[\s\S]*?,\s*/i, "")
    .replace(/\[[^\]]*\]/g, "");
}

function isClassChanged(state: GameState, unit: Unit): boolean {
  return unit.stack.length >= 2;
}

function skillActive(state: GameState, skill: string, unit: Unit): boolean {
  const text = normalize(skill);
  // Reminder text like "possess a Class Change Skill" is not a CCS header.
  if (/Class Change Skill/i.test(text) && !/possess a Class Change Skill|have a Class Change Skill/i.test(text) && !isClassChanged(state, unit)) return false;
  const level = text.match(/Level Skill (\d+)/i);
  if (level && unit.stack.length < Number(level[1])) return false;
  return true;
}

function ownerOf(state: GameState, unit: Unit): PlayerState {
  const stacked = new Set(unit.stack.map((card) => card.instanceId));
  for (const player of state.players) {
    if (allUnits(player).some((ally) => ally.instanceId === unit.instanceId)) return player;
    if (player.retreat.some((card) => stacked.has(card.instanceId))) return player;
  }
  throw new Error("Unit owner not found.");
}

function foeOwner(state: GameState, owner: PlayerState): PlayerState {
  return state.players[owner.id === 0 ? 1 : 0];
}

function namedAllies(state: GameState, player: PlayerState, name: string): Unit[] {
  return allUnits(player).filter((unit) => unitNames(state, unit).includes(name));
}

function unitSkills(state: GameState, unit: Unit): string[] {
  return [...unitDef(state, unit).skills, ...(unit.grantedSkills ?? [])];
}

function attackAmount(skill: string, classChanged = false): number | null {
  const text = normalize(skill);
  const matches = [...text.matchAll(/(?:gains?|gets|gain) \+(\d+) attack|\+(\d+) attack/gi)];
  if (!matches.length) return null;
  if (/instead/i.test(text)) {
    const instead = text.match(/(?:gains?|gets|gain) \+(\d+) attack instead|\+(\d+) attack instead/i);
    if (classChanged && instead) return Number(instead[1] ?? instead[2]);
    for (const match of matches) {
      const amount = Number(match[1] ?? match[2]);
      const at = match.index ?? 0;
      const window = text.slice(at, at + match[0].length + 16);
      if (/instead/i.test(window)) continue;
      return amount;
    }
  }
  return Number(matches[0][1] ?? matches[0][2]);
}

function untilOf(skill: string): "turn" | "opponent" | "combat" {
  if (/until the end of this combat|until the end of that combat|until the end of this battle/i.test(skill)) return "combat";
  if (/opponent'?s next turn|opponent'?s turn/i.test(skill)) return "opponent";
  return "turn";
}

function addAttack(unit: SkillUnit, amount: number, until: "turn" | "opponent" | "combat" = "turn"): void {
  unit.tempAttack = (unit.tempAttack ?? 0) + amount;
  unit.tempAttackUntil = until;
}

function markSkillUsed(unit: SkillUnit, skill: string, skillIndex?: number): void {
  if (skillIndex != null) unit.usedSkills = [...(unit.usedSkills ?? []), skillIndex];
  unit.usedSkillNames = [...(unit.usedSkillNames ?? []), skillName(skill)];
}

function affinityList(skill: string): string[] {
  return ["Sword", "Lance", "Axe", "Bow", "Knife", "Tome", "Magic", "Staff", "Dragonstone", "Fang", "Flier", "Beast", "Armored", "Dragon", "Female", "Male"].filter((name) =>
    new RegExp(`\\b${name}\\b`, "i").test(skill),
  );
}

function supportMatches(skill: string, supportCard: CardDef | null): boolean {
  if (!supportCard) return false;
  const text = normalize(skill);
  // Affinity gates like "is a Female" / "is Flier" beat quoted CCS skill titles.
  if (/supporting this unit is (?:a |an )?/i.test(text) || /support(?:ing)?(?: card)? is (?:a |an )?/i.test(text) || /supporting this unit a /i.test(text) || /card supporting this unit is /i.test(text)) {
    const clause = text.match(/(?:supporting this unit|support(?:ing)?(?: card)?) (?:is )?(?:a |an )?([^.]+)/i)?.[1] ?? text;
    if (!/\bnot\b/i.test(clause)) {
      const affinities = affinityList(clause);
      const symbols = ["Blade of Light", "Brand", "Hoshido", "Nohr", "Medallion", "Mirage"].filter((symbol) => clause.includes(symbol));
      if (affinities.length > 0 || symbols.length > 0) {
        return affinities.some((affinity) => hasAffinity(supportCard, affinity) || hasSymbol(supportCard, affinity))
          || symbols.some((symbol) => hasSymbol(supportCard, symbol) || hasAffinity(supportCard, symbol));
      }
    }
  }
  // Ignore Class Change Skill "title" quotes and leading skill-name titles so
  // "Foo!" CONT If supported by a card with 10 Support... does not require supporter named Foo.
  const withoutTitles = text
    .replace(/Class Change Skill\s*"[^"]+"/gi, "Class Change Skill")
    .replace(/^\s*"[^"]+"\s*(?=\b(?:CONT|ACT|AUTO|SPEC|Trigger|SUPP)\b)/i, "");
  // Only treat quoted names that appear as support requirements, not arbitrary quotes in effects.
  // Keep the full list: "Hinoka", "Takumi", or "Sakura" must not stop at the first comma.
  const supportClause = withoutTitles.match(/supported by[\s\S]*?(?:\.|this unit gains|until the end|$)/i)?.[0] ?? withoutTitles;
  const names = [...supportClause.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  if (names.length > 0) return names.includes(supportCard.name) || names.includes(supportCard.cardName);
  const byTrait = text.match(/supported by an? ([A-Za-z][A-Za-z ]*?)(?: card| unit)?(?:\.| ,|,|$)/i) || text.match(/supported by a card with (\d+) Support/i);
  if (byTrait) {
    if (byTrait[1] && /^\d+$/.test(byTrait[1])) {
      return supportCard.support === Number(byTrait[1]);
    }
    const trait = byTrait[1].trim();
    if (/^\d+$/.test(trait)) return supportCard.support === Number(trait);
    return trait.split(/\s+or\s+/i).some((part) => hasSymbol(supportCard, part.trim()) || hasAffinity(supportCard, part.trim()) || treatedAs(supportCard, part.trim()));
  }
  if (/supported by a Sword/i.test(text)) return hasAffinity(supportCard, "Sword");
  if (/card with (\d+) Support/i.test(text)) {
    const amt = Number(text.match(/card with (\d+) Support/i)![1]);
    return supportCard.support === amt;
  }
  const notSymbol = text.match(/\bis not (Hoshido|Nohr|Brand|Medallion|Mirage|Blade of Light)\b/i);
  if (notSymbol) {
    const symbol = notSymbol[1];
    return !(hasSymbol(supportCard, symbol) || hasAffinity(supportCard, symbol) || treatedAs(supportCard, symbol));
  }
  const affinities = affinityList(text);
  if (affinities.length > 0) return affinities.some((affinity) => hasAffinity(supportCard, affinity) || hasSymbol(supportCard, affinity));
  const symbols = ["Blade of Light", "Brand", "Hoshido", "Nohr", "Medallion", "Mirage"].filter((symbol) => text.includes(symbol));
  if (symbols.length > 0) return symbols.some((symbol) => hasSymbol(supportCard, symbol) || hasAffinity(supportCard, symbol));
  return true;
}

export function supportFails(state: GameState, unit: Unit, support: CardDef | null): boolean {
  if (!support) return false;
  if ((unit.grantedSkills ?? []).some((skill) => /Support cards fail to support this unit/i.test(skill))) return true;
  for (const skill of unitSkills(state, unit)) {
    if (!skillActive(state, skill, unit) || !/fail to support/i.test(skill)) continue;
    const text = normalize(skill);
    const allowed = [...text.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    if (/non-/i.test(text) && allowed.length > 0) {
      if (!allowed.includes(support.name) && !allowed.includes(support.cardName)) return true;
    }
    if (/Female cards fail/i.test(text) && hasAffinity(support, "Female")) return true;
    if (/Non-Fang cards fail/i.test(text) && !hasAffinity(support, "Fang")) return true;
  }
  return false;
}

function conditionHolds(
  state: GameState,
  skill: string,
  unit: Unit,
  role: "attacking" | "defending" | "idle",
  foe: Unit | null,
  supportCard: CardDef | null,
): boolean {
  const text = normalize(skill);
  const owner = ownerOf(state, unit);
  const enemy = foeOwner(state, owner);
  const foeDef = foe ? unitDef(state, foe) : null;
  const foeHasAffinity = (affinity: string) =>
    Boolean(foeDef && (hasAffinity(foeDef, affinity) || (foe?.tempAffinities ?? []).some((a) => a.toLowerCase() === affinity.toLowerCase())));
  const yourTurn = state.activePlayer === owner.id;
  const allies = allUnits(owner);
  const enemies = allUnits(enemy);
  // Only ACT activation checks (idle + ACT) skip combat-role gates. CONT still needs them.
  const skipCombatGates = role === "idle" && /\bACT\b/i.test(text);

  if (/During your turn/i.test(text) && !yourTurn) return false;
  // Effect text During opponent next turn must not gate activation/CONT.
  if (/During your opponent/i.test(text) && !/opponent'?s next turn/i.test(text) && yourTurn) return false;
  // Combat-role gates do not block ACT activation checks (role === "idle").
  if (!skipCombatGates) {
    if (/this unit is attacking/i.test(text) && role !== "attacking") return false;
    if (/When this unit attacks\b/i.test(text) && !/When this unit's attack/i.test(text) && role !== "attacking") return false;
    if (/this unit is being attacked|When this unit is attacked/i.test(text) && !/attacked instead/i.test(text) && role !== "defending") return false;
  }

  const attackingAffinity = skipCombatGates ? null : text.match(/attacking (?:a |an )?([A-Za-z]+)/i);
  if (attackingAffinity && !/attacking a non-|attacking an enemy|attacking Nohr|attacking Hoshido|attacking (?:a )?Dragonstone or Fang|attacking a Fang or Beast|attacking a Beast or Armored/i.test(text)) {
    const affinity = attackingAffinity[1];
    if (!["enemy", "Dragonstone"].includes(affinity) && !(role === "attacking" && foeDef && (foeHasAffinity( affinity) || hasSymbol(foeDef, affinity)))) {
      if (!["Flier", "Dragon", "Fang", "Beast", "Armored", "Female", "Male", "Tome"].includes(affinity) || !(role === "attacking" && foeDef && foeHasAffinity( affinity))) {
        if (["Flier", "Dragon", "Fang", "Beast", "Armored", "Female", "Male"].includes(affinity)) return false;
      }
    }
  }
  if (!skipCombatGates) {
    if (/attacking a Dragon\b|attacking Dragon\b/i.test(text) && !(role === "attacking" && foeDef && foeHasAffinity("Dragon"))) return false;
    if (/attacking a Flier|attacking Flier/i.test(text) && !(role === "attacking" && foeDef && foeHasAffinity( "Flier"))) return false;
    if (/attacking a Beast or Armored/i.test(text) && !(role === "attacking" && foeDef && (foeHasAffinity( "Beast") || foeHasAffinity( "Armored")))) return false;
    if (/attacking a Fang or Beast/i.test(text) && !(role === "attacking" && foeDef && (foeHasAffinity( "Fang") || foeHasAffinity( "Beast")))) return false;
    if (/attacking a Dragonstone or Fang/i.test(text) && !(role === "attacking" && foeDef && (foeHasAffinity( "Dragonstone") || foeHasAffinity( "Fang")))) return false;
    if (/attacking a Fang\b/i.test(text) && !/attacking a Fang or Beast/i.test(text) && !(role === "attacking" && foeDef && foeHasAffinity("Fang"))) return false;
    if (/being attacked by a non-Main Character/i.test(text) && !(role === "defending" && foe && !foe.isMainCharacter)) return false;
    if (/attacking an Armored|attacking a non-Tome|attacking a non-Main Character/i.test(text)) {
      if (/Armored/i.test(text) && !(role === "attacking" && foeDef && foeHasAffinity( "Armored"))) return false;
      if (/non-Tome/i.test(text) && !(role === "attacking" && foeDef && !foeHasAffinity( "Tome") && !foeHasAffinity( "Magic"))) return false;
      if (/non-Main Character/i.test(text) && !(role === "attacking" && foe && !foe.isMainCharacter)) return false;
    }
    if (/being attacked by a non-Tome/i.test(text) && !(role === "defending" && foeDef && !foeHasAffinity( "Tome") && !foeHasAffinity( "Magic"))) return false;
    if (/being attacked by a non-Flier/i.test(text) && !(role === "defending" && foeDef && !foeHasAffinity( "Flier"))) return false;
    if (/being attacked by a Tome/i.test(text) && !(role === "defending" && foeDef && foeHasAffinity( "Tome"))) return false;
    if (/in combat with a ([A-Za-z, ]+)/i.test(text)) {
      if (!(role === "attacking" || role === "defending") || !foeDef) return false;
      const needed = affinityList(text.match(/in combat with a ([A-Za-z, ]+)/i)![1]);
      if (needed.length && !needed.some((affinity) => foeHasAffinity( affinity))) return false;
    }
  }

  if (!skipCombatGates) {
    const defCostAtk = text.match(/attacking an enemy with a Deployment Cost of (\d+) or (?:higher|more)/i);
    if (defCostAtk && !(role === "attacking" && foeDef && foeDef.cost >= Number(defCostAtk[1]))) return false;
    const defCostDef = text.match(/being attacked by an enemy with a Deployment Cost of (\d+) or (?:higher|more)/i);
    if (defCostDef && !(role === "defending" && foeDef && foeDef.cost >= Number(defCostDef[1]))) return false;
  }
  if (/supported by|supporting this unit|card supporting this unit/i.test(text) && !supportMatches(text, supportCard)) return false;
  if (/support is successful/i.test(text) && !supportCard) return false;

  const otherSymbol = text.match(/(\d+) or more other ([A-Za-z ]+) allies/i);
  if (otherSymbol) {
    const count = allies.filter((ally) => ally.instanceId !== unit.instanceId && (unitHasSymbol(state, ally, otherSymbol[2].trim()) || hasAffinity(unitDef(state, ally), otherSymbol[2].trim()))).length;
    if (count < Number(otherSymbol[1])) return false;
  }
  const otherNamed = text.match(/(\d+) or more other allies/i);
  if (otherNamed && allies.filter((ally) => ally.instanceId !== unit.instanceId).length < Number(otherNamed[1])) return false;
  if (/more allies than enemies/i.test(text) && !(allies.length > enemies.length)) return false;
  const alliesNeed = text.match(/(\d+) or more allies/i);
  if (alliesNeed && !/other/.test(alliesNeed[0]) && allies.length < Number(alliesNeed[1])) return false;
  const costAllies = text.match(/(\d+) or more(?: other)? allies with a Deployment Cost of (\d+) or lower/i);
  if (costAllies && allies.filter((ally) => unitDef(state, ally).cost <= Number(costAllies[2])).length < Number(costAllies[1])) return false;
  if (/(?:ally|allies) with a Deployment Cost of 3 or higher/i.test(text) && !allies.some((ally) => unitDef(state, ally).cost >= 3)) return false;
  if (/no allies other than this unit and your Main Character/i.test(text) && allies.some((ally) => ally.instanceId !== unit.instanceId && !ally.isMainCharacter)) return false;
  if (/only 1 other ally/i.test(text) && allies.filter((ally) => ally.instanceId !== unit.instanceId).length !== 1) return false;
  if (/attacking a Female/i.test(text) && !(role === "attacking" && foeDef && foeHasAffinity("Female"))) return false;
  if (/2 or more allies in the Back Line/i.test(text) && allies.filter((ally) => ally.area === "back").length < 2) return false;

  const bondsNeed = text.match(/(\d+) or more (?:face-up )?Bond/i);
  if (bondsNeed && owner.bonds.length < Number(bondsNeed[1])) return false;
  const faceDownBonds = text.match(/(\d+) or more face-down Bond/i) || text.match(/(\d+) or more of your Bond cards are face-down/i);
  if (faceDownBonds && owner.bonds.filter((bond) => !bond.faceUp).length < Number(faceDownBonds[1])) return false;
  const typedAllies = text.match(/(\d+) or more (Fang|Flier|Nohr|Hoshido|Female|Armored|Sword|Lance|Mirage) allies/i);
  if (typedAllies) {
    const trait = typedAllies[2];
    const count = allies.filter((ally) => hasAffinity(unitDef(state, ally), trait) || unitHasSymbol(state, ally, trait)).length;
    if (count < Number(typedAllies[1])) return false;
  }
  if (/odd number of Bond/i.test(text) && owner.bonds.length % 2 === 0) return false;
  if (/even number of Bond/i.test(text) && owner.bonds.length % 2 === 1) return false;
  const symbolBonds = text.match(/(\d+) or more (Hoshido|Nohr|Fang) Bond/i);
  if (symbolBonds) {
    const trait = symbolBonds[2];
    const bondCount = owner.bonds.filter((bond) => {
      const def = state.cards[bond.cardId];
      return hasSymbol(def, trait) || hasAffinity(def, trait);
    }).length;
    if (bondCount < Number(symbolBonds[1])) return false;
  }
  if (/1 or more each of Hoshido and Nohr Bond/i.test(text)) {
    if (!owner.bonds.some((bond) => hasSymbol(state.cards[bond.cardId], "Hoshido")) || !owner.bonds.some((bond) => hasSymbol(state.cards[bond.cardId], "Nohr"))) return false;
  }
  if (/1 or more Nohr Bond/i.test(text) && !owner.bonds.some((bond) => hasSymbol(state.cards[bond.cardId], "Nohr"))) return false;
  if (/1 or more Hoshido Bond/i.test(text) && !owner.bonds.some((bond) => hasSymbol(state.cards[bond.cardId], "Hoshido"))) return false;
  if (/unable to come into effect if you have any non-Hoshido Bond/i.test(text) && owner.bonds.some((bond) => !hasSymbol(state.cards[bond.cardId], "Hoshido") && !hasAffinity(state.cards[bond.cardId], "Hoshido"))) return false;
  if (/unable to come into effect if you have any non-Nohr Bond/i.test(text) && owner.bonds.some((bond) => !hasSymbol(state.cards[bond.cardId], "Nohr") && !hasAffinity(state.cards[bond.cardId], "Nohr"))) return false;

  if (/4 or more cards in your hand/i.test(text) && owner.hand.length < 4) return false;
  if (/more cards in your hand than your opponent/i.test(text) && !(owner.hand.length > enemy.hand.length)) return false;
  if (/3 or less cards in your hand|3 or fewer cards in your hand/i.test(text) && owner.hand.length > 3) return false;
  if (/6 or more cards in your hand/i.test(text) && owner.hand.length < 6) return false;
  if (/no cards in your hand/i.test(text) && owner.hand.length > 0) return false;
  if (/4 or fewer cards in their hand|4 or less cards in their hand/i.test(text) && enemy.hand.length > 4) return false;
  if (/(\d+) or less cards in their hand/i.test(text)) {
    const n = Number(text.match(/(\d+) or less cards in their hand/i)![1]);
    if (enemy.hand.length > n) return false;
  }
  if (/opponent has no cards in their hand/i.test(text) && enemy.hand.length > 0) return false;
  if (/exactly 4 cards in their hand/i.test(text) && enemy.hand.length !== 4) return false;
  if (/less Orbs than your opponent|fewer Orbs than your opponent/i.test(text) && !(owner.orbs.length < enemy.orbs.length)) return false;
  if (/1 or fewer Orbs/i.test(text) && owner.orbs.length > 1) return false;
  if (/no Orbs/i.test(text) && owner.orbs.length > 0) return false;
  if (/4 or more Orbs/i.test(text) && enemy.orbs.length < 4) return false;

  const allied = [...text.matchAll(/allied "([^"]+)"/gi)].map((match) => match[1]);
  if (allied.length && /if you have no allied/i.test(text)) {
    if (allied.some((name) => namedAllies(state, owner, name).length > 0)) return false;
  } else if (allied.length && /if you have (?:an |1 or more )?allied|This skill (?:is only active|only comes into effect|only triggers) if you have/i.test(text)) {
    if (!allied.some((name) => namedAllies(state, owner, name).length > 0)) return false;
  } else if (allied.length === 1 && /if you have an allied/i.test(text) && namedAllies(state, owner, allied[0]).length === 0) {
    return false;
  }
  if (/allies "([^"]+)" and "([^"]+)"/i.test(text)) {
    const pair = text.match(/allies "([^"]+)" and "([^"]+)"/i)!;
    if (namedAllies(state, owner, pair[1]).length === 0 || namedAllies(state, owner, pair[2]).length === 0) return false;
  }

  if (/total number of allies and enemies is (\d+) or more/i.test(text)) {
    const needTotal = Number(text.match(/total number of allies and enemies is (\d+) or more/i)![1]);
    if (allies.length + enemies.length < needTotal) return false;
  }
  if (/this unit is in the Front Line/i.test(text) && unit.area !== "front") return false;
  if (/this unit is in the Back Line/i.test(text) && unit.area !== "back") return false;
  if (/other allies with 100 or more attack/i.test(text)) {
    const strong = allies.filter((ally) => ally.instanceId !== unit.instanceId && unitDef(state, ally).attack + (ally.tempAttack ?? 0) >= 100).length;
    const need = Number(text.match(/(\d+) or more other allies with 100 or more attack/i)?.[1] ?? 1);
    if (strong < need) return false;
  } else if (/100 or more attack/i.test(text) && unitDef(state, unit).attack + (unit.tempAttack ?? 0) < 100) {
    return false;
  }
  if (/used "([^"]+)" in this turn|has used ([A-Za-z' ]+) in this turn/i.test(text)) {
    const used = text.match(/used "([^"]+)"/i)?.[1] ?? text.match(/has used ([A-Za-z' ]+) in this turn/i)?.[1];
    if (used && !(unit.usedSkillNames ?? []).includes(used)) return false;
  }
  {
    const withoutCcsReminder = text.replace(/\(Class Change Skill is only usable if this unit has Class Changed\.\)/gi, "");
    if (/If this unit (?:has|is) Class Changed/i.test(withoutCcsReminder) && !isClassChanged(state, unit) && !/\binstead\b/i.test(withoutCcsReminder) && !/loses Once Per Turn|this skill loses/i.test(withoutCcsReminder)) {
      return false;
    }
  }
  return true;
}

function perBonus(state: GameState, skill: string, unit: Unit): number {
  const text = normalize(skill);
  const owner = ownerOf(state, unit);
  const match = text.match(/gains \+(\d+) attack per (?:other )?(?:allied )?"?([^".]+)"?/i);
  if (!match) return 0;
  const amount = Number(match[1]);
  const label = match[2].replace(/ ally| allies| card stacked beneath this card/i, "").trim();
  if (/card stacked beneath/i.test(text)) return amount * Math.max(0, unit.stack.length - 1);
  if (/Female enemy/i.test(text)) {
    return amount * allUnits(foeOwner(state, owner)).filter((enemy) => hasAffinity(unitDef(state, enemy), "Female")).length;
  }
  const others = allUnits(owner).filter((ally) => ally.instanceId !== unit.instanceId);
  if (/per (?:other )?(?:allied )?Class Changed/i.test(text) || /per Class Changed/i.test(text) || /per other ally who has Class Changed/i.test(text) || /ally who has Class Changed/i.test(text)) {
    return amount * others.filter((ally) => ally.stack.length >= 2 && unitDef(state, ally).classChangeCost != null).length;
  }
  if (/Anna/i.test(label)) return amount * others.filter((ally) => unitDef(state, ally).name === "Anna").length;
  return amount * others.filter((ally) => hasAffinity(unitDef(state, ally), label) || hasSymbol(unitDef(state, ally), label) || unitDef(state, ally).name === label).length;
}


function enemiesLoseAntiFliers(state: GameState, ownerPlayer: 0 | 1): boolean {
  const opp = state.players[ownerPlayer === 0 ? 1 : 0];
  for (const u of [...opp.front, ...opp.back]) {
    const def = unitDef(state, u);
    for (const skill of [...(def.skills ?? []), ...(u.grantedSkills ?? [])]) {
      if (/lose Anti-Fliers|loses Anti-Fliers|cannot gain a new instance of it/i.test(skill)) return true;
    }
  }
  return false;
}

export function continuousMods(
  state: GameState,
  unit: Unit,
  role: "attacking" | "defending" | "idle",
  foe: Unit | null,
  supportCard: CardDef | null,
): CombatMods {
  const def = unitDef(state, unit);
  const owner = ownerOf(state, unit);
  const mods: CombatMods = {
    attackBonus: 0,
    supportBonus: 0,
    orbDamage: 1,
    cannotEvade: Boolean(unit.cannotEvade),
    ignoreRange: Boolean(unit.ignoreRange),
    rangeOverride: unit.tempRange ?? null,
  };

  for (const skill of unitSkills(state, unit)) {
    if (!skillActive(state, skill, unit)) continue;
    if (/Infinite Potential/i.test(skill) && state.activePlayer === owner.id) {
      for (const ally of allUnits(owner)) {
        if (ally.instanceId === unit.instanceId || unitDef(state, ally).name === "Morgan (Female)") continue;
        const allyRange = unitDef(state, ally).range;
        if (allyRange.includes("2") || allyRange.includes("-")) mods.rangeOverride = allyRange;
      }
    }
    const printed = skill.replace(/"[^"]*"/g, "");
    if (/\bACT\b/i.test(printed) && !/\bCONT\b/i.test(printed)) continue;
    if (!/\bCONT\b/i.test(printed) && !/Level Skill/i.test(printed) && !/Class Change Skill/i.test(printed) && !/Anti-Fliers/i.test(printed)) continue;
    for (const clause of skillClauses(skill)) {
      if (/Anti-Fliers/i.test(clause) && /attacking a Flier/i.test(clause) && enemiesLoseAntiFliers(state, owner.id)) continue;
      if (!conditionHolds(state, clause, unit, role, foe, supportCard)) continue;
      if (/per /i.test(clause) && /attack/i.test(clause)) {
        mods.attackBonus += perBonus(state, clause, unit);
      } else {
        const plus = attackAmount(clause, isClassChanged(state, unit));
        const teamAura = /all(?: other)?(?: [A-Za-z]+)? allies(?: in the (?:Front|Back) Line)? gain|Allied "[^"]+" gains?|all other allies in the same area/i.test(clause);
        if (plus && !teamAura && /(?:this unit gains?|this card gains|this unit gets|this unit gain|this unit and that ally gain) \+/i.test(clause) && !/as this unit gains?/i.test(clause)) {
          mods.attackBonus += plus;
        }
      }
      if (/cannot be evaded/i.test(clause) && (role === "attacking" || /attacks cannot be evaded/i.test(clause))) mods.cannotEvade = true;
      if (/Flier enemies regardless of range|attack Flier enemies regardless of range/i.test(clause)) {
        /* flier-only range ignore handled in canUnitAttack via unit flag / skill text */
      } else if (/regardless of range/i.test(clause)) mods.ignoreRange = true;
      const range = clause.match(/acquires range ([0-9-]+)/i) || clause.match(/range 1-2/i);
      if (range && !/allies in the Back Line acquire range/i.test(clause)) mods.rangeOverride = range[1] ?? "1-2";
      if (/destroy becomes 2|would destroy becomes 2|attacks will destroy becomes 2|attack will destroy becomes 2|attacks would destroy becomes 2/i.test(clause)) mods.orbDamage = 2;
    }
  }

  for (const ally of allUnits(owner)) {
    for (const skill of unitSkills(state, ally)) {
      if (!skillActive(state, skill, ally) || !/\bCONT\b/i.test(skill)) continue;
      for (const clause of skillClauses(skill)) {
      const skill = clause;
      if (!conditionHolds(state, skill, ally, "idle", null, null) && /If |During /i.test(skill)) {
        if (!conditionHolds(state, skill, ally, role, foe, supportCard)) continue;
      }
      const team = normalize(skill).match(/all(?: other)?(?: [A-Za-z]+)? allies(?: in the (?:Front|Back) Line)? gain \+(\d+) attack/i);
      if (team) {
        if (/Main Character/i.test(skill) && !ally.isMainCharacter) continue;
        if (/other/i.test(skill) && ally.instanceId === unit.instanceId) continue;
        if (/Flier allies/i.test(skill) && !unitHasAffinity(state, unit, "Flier") && !hasAffinity(def, "Flier")) continue;
        if (/Lance allies/i.test(skill) && !unitHasAffinity(state, unit, "Lance") && !hasAffinity(def, "Lance")) continue;
        if (/Nohr allies/i.test(skill) && !hasSymbol(def, "Nohr")) continue;
        if (/Fang allies/i.test(skill) && !hasAffinity(def, "Fang")) continue;
        if (/in the Front Line/i.test(skill) && /all Lance allies in the Front Line/i.test(skill) && unit.area !== "front") continue;
        if (/Class Changed allies/i.test(skill) && !isClassChanged(state, unit)) continue;
        if (/Flier and Dragon/i.test(skill) && !(hasAffinity(def, "Flier") && hasAffinity(def, "Dragon"))) continue;
        mods.attackBonus += Number(team[1]);
      }
      const flierDragon = normalize(skill).match(/other allies who have both Flier and Dragon gain \+(\d+) attack/i);
      if (flierDragon && ally.instanceId !== unit.instanceId && hasAffinity(def, "Flier") && hasAffinity(def, "Dragon") && (!/Front Line/i.test(skill) || ally.area === "front")) {
        mods.attackBonus += Number(flierDragon[1]);
      }
      const classChangedAura = normalize(skill).match(/other Class Changed allies gain \+(\d+) attack/i);
      if (classChangedAura && ally.instanceId !== unit.instanceId && isClassChanged(state, unit) && (!/Front Line/i.test(skill) || ally.area === "front")) {
        mods.attackBonus += Number(classChangedAura[1]);
      }
      const backRange = /all Lance allies in the Back Line acquire range 1-2/i.test(skill);
      if (backRange && ally.area === "back" && unit.area === "back" && (unitHasAffinity(state, unit, "Lance") || hasAffinity(def, "Lance"))) {
        mods.rangeOverride = "1-2";
      }
      const carnageAura = normalize(skill).match(/All allies with Carnage Form gain \+(\d+) attack/i);
      if (carnageAura && unitSkills(state, unit).some((s) => /Carnage Form/i.test(s))) {
        mods.attackBonus += Number(carnageAura[1]);
      }
      const named = normalize(skill).match(/Allied "([^"]+)"(?: and "([^"]+)")? gains? \+(\d+) attack/i);
      if (named) {
        const names = [named[1], named[2]].filter(Boolean);
        if (names.some((name) => unitNames(state, unit).includes(name))) mods.attackBonus += Number(named[3]);
      }
      if ((/gains? \+(\d+) support/i.test(skill) || /Support Value gains \+(\d+) attack/i.test(skill)) && supportCard) {
        const amount = Number(normalize(skill).match(/gains? \+(\d+) support/i)?.[1] ?? normalize(skill).match(/Support Value gains \+(\d+) attack/i)?.[1] ?? 0);
        const okKnife = !/is a Knife/i.test(skill) || hasAffinity(supportCard, "Knife");
        const okFlier = !/is a Flier|Support card is Flier/i.test(skill) || hasAffinity(supportCard, "Flier");
        const okMale = !/is a Male|a Male/i.test(skill) || hasAffinity(supportCard, "Male");
        if (okKnife && okFlier && /supporting (?:another|an other|other) ally|other ally's Support|other allies' Support|card supporting another ally|card supporting an other ally/i.test(skill) && ally.instanceId !== unit.instanceId) {
          mods.supportBonus += amount;
        } else if (okMale && /supporting this unit/i.test(skill) && ally.instanceId === unit.instanceId) {
          mods.supportBonus += amount;
        } else if (okFlier && /other ally's Support is a Flier|other allies' Support card is Flier/i.test(skill) && ally.instanceId !== unit.instanceId) {
          mods.supportBonus += amount;
        } else if (okKnife && /supporting another ally is a Knife|card supporting another ally is a Knife/i.test(skill) && ally.instanceId !== unit.instanceId) {
          mods.supportBonus += amount;
        }
      }
            if (/all other allies in the same area as this unit gain \+(\d+) attack/i.test(skill) && ally.movedThisTurn) {
        const amt = Number(normalize(skill).match(/all other allies in the same area as this unit gain \+(\d+) attack/i)![1]);
        if (unit.instanceId !== ally.instanceId && unit.area === ally.area) mods.attackBonus += amt;
      }
if (/both "([^"]+)" and this unit gain \+(\d+) attack/i.test(skill)) {
        const both = normalize(skill).match(/both "([^"]+)" and this unit gain \+(\d+) attack/i)!;
        if (unit.instanceId === ally.instanceId || unitNames(state, unit).includes(both[1])) mods.attackBonus += Number(both[2]);
      }
      }
    }
  }

  return mods;
}

function cardHasTrait(def: CardDef, trait: string): boolean {
  if (hasSymbol(def, trait) || hasAffinity(def, trait)) return true;
  return def.skills.some((skill) => new RegExp(`treated as(?: a)? ${trait}\\b`, "i").test(normalize(skill)));
}

function supportSymbolOk(skill: string, def: CardDef): boolean {
  const text = normalize(skill);
  const symbols = ["Blade of Light", "Brand", "Hoshido", "Nohr", "Medallion", "Mirage"];
  const required = symbols.filter((symbol) => text.includes(symbol));
  if (required.length === 0) return true;
  return required.some((symbol) => cardHasTrait(def, symbol));
}

export function supportPreventsCritical(state: GameState): boolean {
  const combat = state.combat;
  if (!combat || combat.defenderSupport.failed || !combat.defenderSupport.card) return false;
  return state.cards[combat.defenderSupport.card.cardId].supportSkills.some((skill) => /cannot perform a Critical Hit/i.test(skill));
}

function applySupportMods(
  state: GameState,
  supporter: CardDef,
  attackerSide: boolean,
  mods: CombatMods,
  supportTarget: Unit,
): void {
  const def = unitDef(state, supportTarget);
  for (const skill of supporter.supportSkills) {
    const text = normalize(skill);
    if (/Attack Support|Attack Emblem|Flying Emblem|Hero Emblem|Magic Emblem|Dragonkin|Tactical|Thief|Darkness|Performance|Ninjutsu|Mirage Emblem|Fate Emblem/i.test(text) && !attackerSide && !/Defense/i.test(text)) continue;
    if (/Defense Support|Defense Emblem|Miracle Emblem|Resistance Emblem/i.test(text) && attackerSide) continue;
    if (/Flying Emblem/i.test(text) && /Flier/i.test(text) && !hasAffinity(def, "Flier")) continue;
    if (!supportSymbolOk(text, def) && /If your attacking unit is/i.test(text)) continue;
    const plus = attackAmount(text);
    if (plus) mods.attackBonus += plus;
    if (/destroy becomes 2|would destroy becomes 2/i.test(text) && supportSymbolOk(text, def)) mods.orbDamage = 2;
  }
}

export function applySupportSkill(
  state: GameState,
  supporter: CardDef,
  attackerSide: boolean,
  mods: CombatMods,
  supportTarget: Unit,
): void {
  applySupportMods(state, supporter, attackerSide, mods, supportTarget);
  if (!attackerSide) return;
  const owner = ownerOf(state, supportTarget);
  for (const skill of supporter.supportSkills) {
    if (/Magic Emblem/i.test(skill)) drawCards(state, owner, 1);
  }
}

export function unitHasAffinity(state: GameState, unit: Unit, affinity: string): boolean {
  if (hasAffinity(unitDef(state, unit), affinity) || (unit.tempAffinities ?? []).some((item) => item.toLowerCase() === affinity.toLowerCase())) return true;
  for (const skill of unitSkills(state, unit)) {
    if (!skillActive(state, skill, unit)) continue;
    if (!/\bCONT\b/i.test(skill) && !/Level Skill/i.test(skill) && !/Class Change Skill/i.test(skill)) continue;
    if (!conditionHolds(state, skill, unit, "idle", null, null)) continue;
    if (new RegExp(`acquires ${affinity}\\b`, "i").test(skill)) return true;
  }
  if (!unitDef(state, unit).skills.some((skill) => /Infinite Potential/i.test(skill))) return false;
  const owner = ownerOf(state, unit);
  if (state.activePlayer !== owner.id) return false;
  return allUnits(owner).some((ally) => ally.instanceId !== unit.instanceId && unitDef(state, ally).name !== "Morgan (Female)" && hasAffinity(unitDef(state, ally), affinity));
}

function cleverTactics(state: GameState, owner: PlayerState, sent: { cardId: string }): void {
  const def = state.cards[sent.cardId];
  if (!def?.skills.some((skill) => /Clever Tactics/i.test(skill))) return;
  const foe = state.players[owner.id === 0 ? 1 : 0];
  if (owner.orbs.length >= foe.orbs.length) return;
  if (owner.deck[0]) owner.orbs.push(owner.deck.shift()!);
}

function armoredProtected(state: GameState, owner: PlayerState, unit: Unit): boolean {
  return Boolean(owner.armoredSkillProtect) && unitHasAffinity(state, unit, "Armored");
}

function destroyUnit(state: GameState, owner: PlayerState, unit: Unit): void {
  if (armoredProtected(state, owner, unit)) {
    log(state, `${unitDef(state, unit).cardName} cannot be destroyed by a skill.`);
    return;
  }
  owner.front = owner.front.filter((item) => item.instanceId !== unit.instanceId);
  owner.back = owner.back.filter((item) => item.instanceId !== unit.instanceId);
  owner.retreat.push(...unit.stack);
  log(state, `${unitDef(state, unit).cardName} was destroyed.`);
}

function alliesCannotBeMovedBySkills(state: GameState, owner: PlayerState): boolean {
  if (state.activePlayer === owner.id) return false;
  return allUnits(owner).some((ally) => !ally.tapped && unitSkills(state, ally).some((skill) => /allies cannot be moved by the effects of skills/i.test(skill)));
}

function skillMoveUnit(state: GameState, owner: PlayerState, unit: Unit): void {
  if (armoredProtected(state, owner, unit) || alliesCannotBeMovedBySkills(state, owner)) {
    log(state, `${unitDef(state, unit).cardName} cannot be moved by a skill.`);
    return;
  }
  moveUnit(owner, unit);
  unit.movedThisTurn = true;
}

function sacrificeApplies(state: GameState, unit: Unit, skill: string): boolean {
  return /Darksphere|Bloodstained Gradivus/i.test(skill)
    && unitSkills(state, unit).some((item) => /destroy an other ally instead of paying the cost/i.test(item));
}

function skillNeedsFor(state: GameState, unit: Unit, skill: string): SkillNeed[] {
  const needs = skillNeeds(skill);
  if (!sacrificeApplies(state, unit, skill)) return needs;
  const player = ownerOf(state, unit);
  const flipNeed = needs.find((need) => need.kind === "bond");
  if (!flipNeed) return needs;
  if (player.bonds.filter((bond) => bond.faceUp).length >= flipNeed.count) return needs;
  return [
    { kind: "otherAllyMove", count: 1, prompt: "Destroy 1 other ally instead of paying the cost." },
    ...needs.filter((need) => need.kind !== "bond"),
  ];
}

function mill(player: PlayerState, count: number): void {
  for (let i = 0; i < count; i += 1) {
    const card = player.deck.shift();
    if (card) player.retreat.push(card);
  }
}

function optionalSkill(skill: string): boolean {
  return /you may|You may|you can|You can|if you pay the cost|if your pay/i.test(skill);
}

function autoMatches(skill: string, timing: string, unit: Unit, payload: Record<string, unknown>, state: GameState): boolean {
  const text = normalize(skill);
  if (!/\bAUTO\b/i.test(text) && !/\bTrigger\b/i.test(text)) return false;
  if (timing === "attackStart" && /When this unit is attacking|When this unit attacks|When this unit's attack/i.test(text) && !/destroys|ends/i.test(text)) {
    return payload.unitId === unit.instanceId;
  }
  if (timing === "attackStart" && /When your allied "[^"]+" attacks|When an allied "[^"]+" attacks|When an ally "[^"]+" attacks/i.test(text)) {
    const named = text.match(/When (?:your |an )?all(?:y|ied) "([^"]+)" attacks/i)?.[1];
    const attacker = typeof payload.unitId === "string" ? findUnit(state, payload.unitId)?.unit : null;
    if (named && attacker) return unitNames(state, attacker).includes(named);
    return payload.unitId !== unit.instanceId;
  }
  if (timing === "attackEnd" && /When this unit's attack ends|At the end of this unit's attack|When a Knife ally's attack ends|At the end of this unit's attack/i.test(text)) {
    return payload.unitId === unit.instanceId || /Knife ally/i.test(text);
  }
  if (timing === "destroyed" && /When this unit's attack destroys|When this unit's attack destroys an enemy|When a Flier ally's attack destroys|destroys an enemy|When this unit's "[^"]+" destroys|When a Nohr ally's attack destroys/i.test(text)) {
    return payload.unitId === unit.instanceId || /Flier ally's attack destroys|ally's attack destroys|Nohr ally's attack destroys/i.test(text);
  }
  if (timing === "destroyed" && /Each time a unit is destroyed/i.test(text)) return true;
  if (timing === "destroyedSelf" && /When this unit is destroyed|When an enemy's attack destroys this unit|When this unit is destroyed by an attack|When an enemy's attack destroys this unit/i.test(text)) {
    return payload.unitId === unit.instanceId;
  }
  if (timing === "destroyedSelf" && /When an enemy's attack destroys an other|When an enemy's attack destroys another|When a non-[^"]+ ally is destroyed/i.test(text)) {
    return payload.unitId !== unit.instanceId;
  }
  if (timing === "destroyedSelf" && /When an enemy's attack destroys an other|When an enemy's attack destroys another|When a non-[^ ]+ ally is destroyed by an enemy/i.test(text)) {
    return payload.unitId !== unit.instanceId;
  }
  if (timing === "destroyedSelf" && /Each time a unit is destroyed|When an? (?:non-[^ ]+ )?ally is destroyed|When a non-[^ ]+ ally is destroyed/i.test(text)) {
    return true;
  }
  if (timing === "deploy" && /When this unit is deployed|When you deploy this unit/i.test(text)) {
    if (/Ninjutsu Emblem/i.test(text) && !payload.ninjutsu && !(unit as Unit & { deployedViaNinjutsu?: boolean }).deployedViaNinjutsu) return false;
    if (/That was close/i.test(text) && !payload.thatWasClose && !(unit as Unit & { deployedByThatWasClose?: boolean }).deployedByThatWasClose) return false;
    return payload.unitId === unit.instanceId;
  }
  if (timing === "allyDeployed" && /When you deploy|Each time an ally|Each time an other unit is deployed|When an ally with|When another ally is deployed|Each time a Hoshido ally is deployed|When an other unit is deployed|When an other .+ ally is deployed|When a Flier enemy is deployed|When another Fang ally is deployed|Each time an ally with a Deployment Cost|When an ally with a Deployment Cost|When this unit or another Knife ally is deployed|When an ally is deployed by/i.test(text)) {
    return payload.unitId !== unit.instanceId || /When this unit or another/i.test(text);
  }
  if (timing === "turnStart" && /At the start of your turn|At start of your turn/i.test(text)) {
    return ownerOf(state, unit).id === state.activePlayer;
  }
  if (timing === "deployPhase" && /At the start of your Deployment Phase/i.test(text)) {
    return ownerOf(state, unit).id === state.activePlayer;
  }
  if (timing === "turnEnd" && /At the end of your turn|At the end of either player's turn/i.test(text)) return ownerOf(state, unit).id === state.activePlayer;
  if (timing === "untapped" && /When this unit is untapped/i.test(text)) return payload.unitId === unit.instanceId;
  if (timing === "attacked" && /When this untapped unit is attacked|When this unit is attacked/i.test(text)) {
    if (/untapped unit is attacked/i.test(text) && unit.tapped) return false;
    return payload.unitId === unit.instanceId;
  }
  if (timing === "handFromRetreat" && /When a card is added to your hand from the Retreat Area/i.test(text)) return true;
  if (timing === "opponentDiscard" && /When your opponent sends a card from their hand to the Retreat Area/i.test(text)) return true;
  if (timing === "revealed" && /When your opponent reveals a card|Each time your opponent reveals a card/i.test(text)) return true;
  if (timing === "handFromRetreat" && /When a Tome or Staff card is added to your hand/i.test(text)) return true;
  if (timing === "retreatBySkill" && /When cards are sent to the Retreat Area by this unit/i.test(text)) return payload.unitId === unit.instanceId;
  if (timing === "moved" && /When this unit is moved/i.test(text)) return payload.unitId === unit.instanceId;
  if (timing === "moved" && /When an ally is moved by a skill|When one of your allies is moved|When an ally is moved/i.test(text)) return payload.unitId !== unit.instanceId || /one of your allies is moved|an ally is moved by a skill/i.test(text);
  if (timing === "classChanged" && /Class Changes|Class Changed into|When you Class Change into this unit|Main Character Class Changes|When this unit is Class Changed|When you Class Change into this unit/i.test(text)) {
    if (/Main Character Class Changes/i.test(text)) {
      const owner = ownerOf(state, unit);
      const mc = allUnits(owner).find((item) => item.isMainCharacter);
      return Boolean(payload.mainCharacter) || payload.unitId === mc?.instanceId;
    }
    if (/other ally Class Changes|another ally Class Changes/i.test(text)) return payload.unitId !== unit.instanceId;
    return payload.unitId === unit.instanceId;
  }
  if (timing === "leveledUp" && /When this unit Level Ups|When you Level Up this unit|Level Ups into this unit/i.test(text)) {
    return payload.unitId === unit.instanceId;
  }
  if (timing === "allyLeveledUp" && /When an (?:other )?ally Levels? Up|Each time an ally Levels? Up|When another ally Levels? Up/i.test(text)) {
    return payload.unitId !== unit.instanceId;
  }
  if (timing === "evade" && /When this unit evades/i.test(text)) return payload.unitId === unit.instanceId;
  if (timing === "critical" && /Critical Hit|Critical Hits/i.test(text)) return payload.unitId === unit.instanceId || /another ally inflicts a Critical Hit/i.test(text);
  if (timing === "allyAttacked" && /When (?:another|an other|other) ally is being attacked|When an ally is being attacked|When another ally is attacked|When an other ally is attacked|When a non-"[^"]+" ally is attacked/i.test(text)) {
    if (payload.unitId === unit.instanceId) return false;
    const banned = text.match(/non-"([^"]+)" ally is attacked/i)?.[1];
    if (banned) {
      const attacked = typeof payload.unitId === "string" ? findUnit(state, payload.unitId)?.unit : null;
      if (attacked && unitNames(state, attacked).includes(banned)) return false;
    }
    return true;
  }
  if (timing === "moved" && /When this unit is moved to the Front Line/i.test(text)) {
    return payload.unitId === unit.instanceId && (unit.area === "front" || payload.toArea === "front");
  }
  if (timing === "support" && /Magic Emblem|Fate Emblem|Thief Emblem|Flying Emblem|Dragonkin Emblem|Tactical Emblem|Darkness Emblem|Performance Emblem/i.test(text)) return false;
  return false;
}

function canPayAutoCost(state: GameState, unit: Unit, skill: string): boolean {
  const player = ownerOf(state, unit);
  const text = normalize(skill);
  const costText = text.match(/\[[^\]]*\]/)?.[0] ?? "";
  const flip = costText.match(/Flip (\d+) (?:of your )?Bonds?/i) ?? (!/you may Flip/i.test(text) ? text.match(/Flip (\d+) (?:of your )?Bonds?/i) : null);
  if (flip && player.bonds.filter((bond) => bond.faceUp).length < Number(flip[1])) return false;
  if (/\bTap This Unit|\bTap this unit/i.test(text) && unit.tapped) return false;
  const tapNamed = tapNamedNeed(skill);
  if (tapNamed) {
    const names = tapNamed.names ?? [tapNamed.named ?? ""];
    if (!allUnits(player).some((ally) => names.some((name) => unitNames(state, ally).includes(name)) && !ally.tapped)) return false;
  }
  const destroyAllied = text.match(/Destroy allied "([^"]+)"/i);
  if (destroyAllied && !allUnits(player).some((ally) => unitNames(state, ally).includes(destroyAllied[1]))) return false;
  if (/Destroy this unit/i.test(text) && unit.isMainCharacter) return false;
  if (/Destroy 1 of your Orbs/i.test(text) && player.orbs.length === 0) return false;
  const discardNamed = namedDiscardNeed(skill);
  if (discardNamed && !player.hand.some((card) => (discardNamed.names ?? [discardNamed.named ?? ""]).includes(state.cards[card.cardId].name))) return false;
  const deckNeed = deckSearchNeed(skill);
  if (deckNeed && skillChoiceOptions(state, unit, deckNeed, []).length < deckNeed.count) return false;
  return true;
}

function payAutoCost(state: GameState, unit: Unit, skill: string): void {
  const text = normalize(skill);
  if (/\bTap This Unit|\bTap this unit/i.test(text)) unit.tapped = true;
}

function shuffleDeck(state: GameState, player: PlayerState): void {
  player.deck = player.deck
    .map((card, index) => ({ card, key: (index + 1) * (state.turn + 5) * (player.id + 7) * (state.nextInstance + 3) }))
    .sort((a, b) => a.key - b.key)
    .map((entry) => entry.card);
}

function deckSearchNeed(skill: string): SkillNeed | null {
  const text = normalize(skill);
  if (!/(?:from|in) your Deck/i.test(text) || !/Choose/i.test(text)) return null;
  const clause = text.match(/Choose[\s\S]*?(?:from|in) your Deck/i)?.[0] ?? text;
  const excludeName = clause.match(/non-"([^"]+)"/i)?.[1];
  const names = [...clause.matchAll(/"([^"]+)"/g)].map((match) => match[1]).filter((name) => name !== excludeName);
  const maxCost = clause.match(/Deployment Cost(?: of)? (\d+) or (?:lower|less)/i);
  const minCost = clause.match(/Deployment Cost(?: of)? (\d+) or (?:more|higher)/i);
  const symbol = ["Blade of Light", "Brand", "Hoshido", "Nohr", "Medallion", "Mirage"].find((item) => clause.includes(item));
  const affinity = affinityList(clause).find((item) => item !== "Female" && item !== "Male");
  const countMatch = clause.match(/Choose (?:up to )?(\d+)/i);
  return {
    kind: "deck",
    count: countMatch ? Number(countMatch[1]) : 1,
    prompt: "Choose a card from your Deck.",
    names: names.length ? names : undefined,
    excludeName,
    symbol,
    affinity,
    maxCost: maxCost ? Number(maxCost[1]) : undefined,
    minCost: minCost ? Number(minCost[1]) : undefined,
  };
}

function deckCardMatches(state: GameState, cardId: string, need: SkillNeed): boolean {
  const card = state.cards[cardId];
  if (!card) return false;
  if (need.excludeName && card.name === need.excludeName) return false;
  if (need.names?.length && !need.names.includes(card.name) && !need.names.includes(card.cardName)) return false;
  if (need.symbol && !hasSymbol(card, need.symbol)) return false;
  if (need.affinity && !hasAffinity(card, need.affinity)) return false;
  if (need.maxCost != null && card.cost > need.maxCost) return false;
  if (need.minCost != null && card.cost < need.minCost) return false;
  return true;
}

function tapNamedNeed(skill: string): SkillNeed | null {
  const text = normalize(skill);
  const match = text.match(/Tap(?: 1)?(?: an)? allied ([^.\]]+)/i);
  if (!match) return null;
  const names = [...match[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]);
  if (!names.length) return null;
  const both = /" and "/i.test(match[1]) && !/ or /i.test(match[1]);
  return {
    kind: "namedAlly",
    count: both ? names.length : 1,
    named: names[0],
    names,
    prompt: both ? `Choose allied ${names.join(" and ")} to tap.` : `Choose allied ${names.join(" or ")} to tap.`,
  };
}

function namedDiscardNeed(skill: string): SkillNeed | null {
  const text = normalize(skill);
  const match = text.match(/Send 1 ((?:"[^"]+"(?:, | or )?)+)(?: card)? from your hand/i);
  const bare = !match ? text.match(/Send 1 ([A-Z][A-Za-z0-9'’\-]+) from your hand/) : null;
  if (!match && !bare) return null;
  const names = match
    ? [...match[1].matchAll(/"([^"]+)"/g)].map((item) => item[1])
    : [bare![1].trim()];
  if (!names.length || /^(Tome|Mirage|card)$/i.test(names[0])) return null;
  return {
    kind: "namedHand",
    count: 1,
    named: names[0],
    names,
    prompt: names.length === 1 ? `Send 1 "${names[0]}" from your hand to Retreat.` : `Send 1 ${names.map((name) => `"${name}"`).join(" or ")} from your hand to Retreat.`,
  };
}

function applySkillEffect(state: GameState, unit: Unit, skill: string, chosen: string[][] = []): void {
  const player = ownerOf(state, unit);
  const enemy = foeOwner(state, player);
  const text = normalize(skill);
  const until = untilOf(text);
  const plus = attackAmount(text);

  if (plus && /all(?: other)?(?: [A-Za-z]+)? allies gain|all ally units gain/i.test(text)) {
    for (const ally of allUnits(player)) {
      if (/Flier allies/i.test(text) && !hasAffinity(unitDef(state, ally), "Flier")) continue;
      if (/Nohr allies/i.test(text) && !hasSymbol(unitDef(state, ally), "Nohr")) continue;
      if (/Fang allies/i.test(text) && !hasAffinity(unitDef(state, ally), "Fang")) continue;
      addAttack(ally, plus, until);
    }
  } else if (plus && /that (?:unit|ally|defending unit) gains|chosen enemies|allied "[^"]+" gains/i.test(text)) {
    for (const group of chosen) {
      for (const id of group) {
        const found = findUnit(state, id);
        if (found) addAttack(found.unit, plus, until);
      }
    }
    const focusId = typeof state.autoPayload?.unitId === "string" ? state.autoPayload.unitId : null;
    if (focusId && chosen.flat().length === 0 && /that defending unit|that unit gains|that ally gains/i.test(text)) {
      const found = findUnit(state, focusId);
      if (found) addAttack(found.unit, plus, until);
    }
    const namedGain = text.match(/allied "([^"]+)" gains \+(\d+) attack/i);
    if (namedGain) {
      for (const ally of namedAllies(state, player, namedGain[1])) addAttack(ally, Number(namedGain[2]), until);
    }
  } else if (plus && /this unit gains|this unit gets|this unit gain|Until the end of the turn, this unit gains|this unit and allied|this unit and your Main Character|this unit and that ally/i.test(text)) {
    addAttack(unit, plus, until);
    const named = [...new Set([...text.matchAll(/allied "([^"]+)" gains?/gi)].map((m) => m[1]))];
    for (const name of named) for (const ally of namedAllies(state, player, name)) {
      if (ally.instanceId === unit.instanceId) continue;
      addAttack(ally, plus, until);
    }
    if (/this unit and your Main Character/i.test(text)) {
      const mc = allUnits(player).find((ally) => ally.isMainCharacter);
      if (mc && mc.instanceId !== unit.instanceId) addAttack(mc, plus, until);
    }
    if (/this unit and that ally/i.test(text)) {
      for (const ally of allUnits(player)) {
        if (ally.instanceId !== unit.instanceId) addAttack(ally, plus, until);
      }
    }
  } else if (plus && /that ally gains|this unit and that ally gain/i.test(text)) {
    for (const group of chosen) {
      for (const id of group) {
        const found = findUnit(state, id);
        if (found) addAttack(found.unit, plus, until);
      }
    }
    const focusId = typeof state.autoPayload?.unitId === "string" ? state.autoPayload.unitId : null;
    if (focusId && chosen.flat().length === 0) {
      const found = findUnit(state, focusId);
      if (found && found.unit.instanceId !== unit.instanceId) addAttack(found.unit, plus, until);
    }
  }

  if (/attack is doubled/i.test(text)) unit.attackMultiplier = 2;
  if (/loses -(\d+) attack/i.test(text)) {
    const loss = Number(text.match(/loses -(\d+) attack/i)![1]);
    if (/that (?:unit|ally|enemy) loses|chosen enemies|that enemy loses/i.test(text)) {
      for (const group of chosen) {
        for (const id of group) {
          const found = findUnit(state, id);
          if (found) addAttack(found.unit, -loss, until);
        }
      }
    } else {
      addAttack(unit, -loss, until);
    }
  }
  if (/cannot be evaded|unable to evade/i.test(text)) {
    const named = text.match(/allied "([^"]+)" attacks/i)?.[1] ?? text.match(/Yashiro Tsurugi's attacks cannot be evaded/i)?.[0];
    if (/Yashiro Tsurugi/i.test(text)) {
      for (const ally of namedAllies(state, player, "Yashiro Tsurugi")) {
        ally.cannotEvade = true;
        ally.cannotEvadeUntil = until;
      }
    } else {
      unit.cannotEvade = true;
      unit.cannotEvadeUntil = until;
    }
    void named;
  }
  const range = text.match(/acquires range ([0-9-]+)|range 1-2/i);
  if (range) {
    const value = range[1] ?? "1-2";
    if (/that ally acquires range|Choose 1 Flier ally.{0,80}range/i.test(text)) {
      for (const group of chosen) {
        for (const id of group) {
          const found = findUnit(state, id);
          if (found) {
            found.unit.tempRange = value;
            found.unit.tempRangeUntil = until;
          }
        }
      }
    } else if (/all Flier allies acquire/i.test(text)) {
      for (const ally of allUnits(player)) {
        if (!unitHasAffinity(state, ally, "Flier")) continue;
        ally.tempRange = value;
        ally.tempRangeUntil = until;
        ally.tempAffinities = [...new Set([...(ally.tempAffinities ?? []), "Lance"])];
      }
    } else {
      unit.tempRange = value;
      unit.tempRangeUntil = until;
    }
  }
  if (/acquires Tome/i.test(text)) {
    unit.tempAffinities = [...new Set([...(unit.tempAffinities ?? []), "Tome"])];
  }
  if (/Flier enemies regardless of range|attack Flier enemies regardless of range/i.test(text)) unit.ignoreRangeFlier = true;
  else if (/Back Line regardless of range/i.test(text)) unit.ignoreRangeBackLine = true;
  else if (/regardless of range/i.test(text)) unit.ignoreRange = true;
  if (/acquires Anti-Fliers|acquires the skill Anti-Fliers/i.test(text)) {
    unit.grantedSkills = [...(unit.grantedSkills ?? []), "Anti-Fliers CONT If this unit is attacking a Flier, this unit gains +30 attack."];
  }
  if (/Armored allies cannot be destroyed or moved by the effects of skills/i.test(text)) {
    player.armoredSkillProtect = true;
  }
  if (/destroy becomes 2|would destroy becomes 2|attacks will destroy becomes 2|attack will destroy becomes 2|destroy is increased to 2|will destroy is increased to 2/i.test(text)) {
    const grant = "CONT The number of Orbs this unit's attack will destroy becomes 2.";
    if (/that ally gains|its attack will destroy/i.test(text)) {
      const focusId = typeof state.autoPayload?.unitId === "string" ? state.autoPayload.unitId : chosen.flat()[0];
      const found = focusId ? findUnit(state, focusId) : null;
      if (found) found.unit.grantedSkills = [...(found.unit.grantedSkills ?? []), grant];
      else unit.grantedSkills = [...(unit.grantedSkills ?? []), grant];
    } else {
      unit.grantedSkills = [...(unit.grantedSkills ?? []), grant];
    }
  }
  if (/acquires the following skill/i.test(text)) {
    const granted = text.match(/acquires the following skill:\s*"([^"]+)"/i)?.[1];
    if (granted) unit.grantedSkills = [...(unit.grantedSkills ?? []), granted];
  }
  if (/draw (\d+)/i.test(text) && !/draw \d+ cards?[.,]? then choose/i.test(text)) drawCards(state, player, Number(text.match(/draw (\d+)/i)![1]));
  if (/then choose 1 card in your hand, and send it to the Retreat Area/i.test(text)) {
    const pick = chosen.flat().find((id) => player.hand.some((card) => card.instanceId === id));
    const idx = pick ? player.hand.findIndex((card) => card.instanceId === pick) : 0;
    if (idx >= 0 && player.hand[idx]) player.retreat.push(player.hand.splice(idx, 1)[0]);
  }
  if (/Look at the top 3 cards of your Deck/i.test(text)) {
    const top = player.deck.slice(0, 3);
    log(state, `Looked at ${top.map((card) => state.cards[card.cardId].cardName).join(", ")}.`);
  }
  if (/you may destroy 1 of your Orbs. If you do, choose 1 card from your hand and add it to your Orbs/i.test(text)) {
    const handId = chosen.flat().find((id) => player.hand.some((card) => card.instanceId === id));
    if (handId) {
      const idx = player.hand.findIndex((card) => card.instanceId === handId);
      if (idx >= 0) player.orbs.push(player.hand.splice(idx, 1)[0]);
    }
  }
  if (/look at the top 2 cards of your deck/i.test(text) && player.deck.length >= 2) {
    const first = player.deck.shift()!;
    const second = player.deck.shift()!;
    player.retreat.push(second);
    player.deck.unshift(first);
  }
  if (/Reveal the topmost card of your opponent's Deck/i.test(text) && /lower Deployment Cost/i.test(text) && enemy.deck[0]) {
    const revealed = enemy.deck[0];
    log(state, `Revealed ${state.cards[revealed.cardId].cardName}.`);
    const cost = state.cards[revealed.cardId].cost;
    const excluded = text.match(/non-"([^"]+)"/i)?.[1];
    const idx = player.retreat.findIndex((card) => state.cards[card.cardId].cost < cost && (!excluded || state.cards[card.cardId].name !== excluded));
    if (idx >= 0) player.hand.push(player.retreat.splice(idx, 1)[0]);
  }
  if (/Add the topmost card of your Deck to your Bond Area/i.test(text) && player.deck[0]) {
    const card = player.deck.shift()!;
    player.bonds.push({ ...card, faceUp: true });
  }
  if (/(?:less|fewer) Orbs than your opponent/i.test(text) && /add the topmost card of your Deck to your Orbs/i.test(text) && player.orbs.length < enemy.orbs.length && player.deck[0]) {
    player.orbs.push(player.deck.shift()!);
  }
  if (/Destroy all non-Main Character enemies with a Deployment Cost of 2 or lower/i.test(text)) {
    for (const victim of [...allUnits(enemy)]) {
      if (!victim.isMainCharacter && unitDef(state, victim).cost <= 2) destroyUnit(state, enemy, victim);
    }
  }
  if (/tap that enemy/i.test(text)) {
    const focusId = typeof state.autoPayload?.unitId === "string" ? state.autoPayload.unitId : null;
    const found = focusId ? findUnit(state, focusId) : null;
    if (found && found.player.id !== player.id) found.unit.tapped = true;
  }
  if (/unable to inflict a critical hit/i.test(text)) {
    const focusId = typeof state.autoPayload?.unitId === "string" ? state.autoPayload.unitId : null;
    const found = focusId ? findUnit(state, focusId)?.unit : allUnits(enemy)[0];
    if (found) (found as Unit & { cannotCritical?: boolean }).cannotCritical = true;
  }
  if (/untap this unit/i.test(text)) unit.tapped = false;
  if (/attacked instead/i.test(text)) {
    const named = text.match(/"([^"]+)" is attacked instead/i)?.[1];
    const redirect = named ? namedAllies(state, player, named)[0] : unit;
    if (redirect) {
      state.redirectAttackTo = redirect.instanceId;
      if (state.combat) state.combat.defenderId = redirect.instanceId;
    }
  }
  if (/untap them|untap that ally|and untap/i.test(text)) {
    for (const group of chosen) {
      for (const id of group) {
        const found = findUnit(state, id);
        if (found && found.player.id === player.id) found.unit.tapped = false;
      }
    }
  }
  if (/untap your Main Character/i.test(text)) {
    const mc = allUnits(player).find((ally) => ally.isMainCharacter);
    if (mc && (!/if they have attacked/i.test(text) || mc.attackedThisTurn)) mc.tapped = false;
  }
  if (/untap all/i.test(text)) {
    for (const ally of allUnits(player)) {
      if (ally.instanceId !== unit.instanceId) ally.tapped = false;
    }
  }
  if (/move this unit/i.test(text) && !/you may move this unit/i.test(text)) {
    skillMoveUnit(state, player, unit);
    if (/untapped/i.test(text)) unit.tapped = true;
  }
  if (/you may move this unit/i.test(text) && unit.area === "front") {
    skillMoveUnit(state, player, unit);
  }
  if (/you may move that unit/i.test(text)) {
    const focusId = typeof state.autoPayload?.unitId === "string" ? state.autoPayload.unitId : null;
    const found = focusId ? findUnit(state, focusId) : null;
    if (found && found.player.id === player.id) skillMoveUnit(state, player, found.unit);
  }
  if (/Move your Main Character/i.test(text)) {
    const mc = allUnits(player).find((ally) => ally.isMainCharacter);
    if (mc) skillMoveUnit(state, player, mc);
  }
  if (/your opponent adds their Retreat Area to the(?:ir| their) Deck|adds their Retreat Area to the their Deck/i.test(text)) {
    enemy.deck.push(...enemy.retreat);
    enemy.retreat = [];
    shuffleDeck(state, enemy);
  }
  if (/\btap this unit\b/i.test(text) && /When this unit is deployed/i.test(text)) unit.tapped = true;
  if (/Reveal the topmost card of your opponent/i.test(text) && enemy.deck[0]) {
    log(state, `Revealed ${state.cards[enemy.deck[0].cardId].cardName}.`);
    if (/may send that card to (?:their|the) Retreat/i.test(text)) enemy.retreat.push(enemy.deck.shift()!);
  }
  if (/Send the topmost card of your opponent/i.test(text) && enemy.deck[0]) enemy.retreat.push(enemy.deck.shift()!);
  if (/place the top (\d+) cards of your Deck in your Retreat/i.test(text)) mill(player, Number(text.match(/place the top (\d+)/i)![1]));
  if (/send the topmost of your Deck to the Retreat|send the topmost card of your Deck to the Retreat/i.test(text)) mill(player, 1);
  if (/deploy the card sent to the Retreat Area by this skill/i.test(text)) {
    const flipped = chosen.flat().some((id) => player.bonds.some((bond) => bond.instanceId === id));
    const card = player.retreat[player.retreat.length - 1];
    if (flipped && card) {
      player.retreat.pop();
      player.front.push({
        instanceId: `u${state.nextInstance++}`,
        stack: [card],
        area: "front",
        tapped: false,
        isMainCharacter: false,
      });
    }
  }
  if (/add the topmost card of your Deck to your Orbs/i.test(text) && !/fewer Orbs than your opponent|less Orbs than your opponent/i.test(text) && player.deck[0]) player.orbs.push(player.deck.shift()!);
  if (/and destroy them|and destroy it|Choose 1 .{0,50}enemy.{0,30}destroy/i.test(text) && /Choose 1/i.test(text) && !/move them/i.test(text)) {
    for (const group of chosen) {
      for (const id of group) {
        const found = findUnit(state, id);
        if (found && found.player.id !== player.id && !found.unit.isMainCharacter) destroyUnit(state, found.player, found.unit);
      }
    }
  }
  if (/Destroy all enemies of Deployment Cost of 2 or lower|Destroy all non-Main Character/i.test(text)) {
    let destroyedCount = 0;
    for (const victim of [...allUnits(enemy)]) {
      if (victim.isMainCharacter) continue;
      if (/Deployment Cost of 2 or lower/i.test(text) && unitDef(state, victim).cost > 2) continue;
      if (/Flier enemies/i.test(text) && !hasAffinity(unitDef(state, victim), "Flier")) continue;
      if (/Dragonstone enemies/i.test(text) && !hasAffinity(unitDef(state, victim), "Dragonstone")) continue;
      destroyUnit(state, enemy, victim);
      destroyedCount += 1;
    }
    state.autoPayload = { ...(state.autoPayload ?? {}), destroyedCount };
  }
  if (/you and your opponent each choose 1 card from your own hands, and send them to the Retreat Area/i.test(text)) {
    if (player.hand[0]) player.retreat.push(player.hand.shift()!);
    if (enemy.hand[0]) enemy.retreat.push(enemy.hand.shift()!);
  }
  if (/choose 5 cards to stay in your hand, and send the remaining to the Retreat Area/i.test(text)) {
    while (player.hand.length > 5) player.retreat.push(player.hand.pop()!);
  }
  if (/your opponent chooses 1 card in their hand, and reveals it/i.test(text) && enemy.hand[0]) {
    enemy.hand[0].revealed = true;
    log(state, `Opponent revealed ${state.cards[enemy.hand[0].cardId].cardName}.`);
    resolveAutoSkills(state, "revealed");
  } else if (/your opponent chooses 1 card from their hand|your opponent chooses 1 card in their hand/i.test(text) && enemy.hand[0]) {
    const perDestroyed = /per enemy destroyed/i.test(text);
    const destroyed = typeof state.autoPayload?.destroyedCount === "number" ? Number(state.autoPayload.destroyedCount) : (perDestroyed ? 0 : 1);
    const times = perDestroyed ? destroyed : 1;
    for (let i = 0; i < times && enemy.hand[0]; i += 1) {
      const sent = enemy.hand.shift()!;
      enemy.retreat.push(sent);
      cleverTactics(state, enemy, sent);
    }
  }
  if (/your opponent chooses 2 cards|Choose 2 cards from your opponent's hand/i.test(text)) {
    for (let i = 0; i < 2 && enemy.hand.length; i += 1) {
      const sent = enemy.hand.shift()!;
      enemy.retreat.push(sent);
      cleverTactics(state, enemy, sent);
    }
  }
  if (/no allied/i.test(text)) {
    const banned = [...text.matchAll(/allied "([^"]+)"/gi)].map((m) => m[1]);
    if (banned.some((name) => namedAllies(state, player, name).length > 0)) {
      /* condition failed — skip bond flip / related deploy effects already gated elsewhere */
    }
  }
  if (/flip (?:1 |one )?of your (?:face-up )?Bond cards? face-down|choose 1 of your face-up Bond cards, and flip/i.test(text)) {
    const banned = [...text.matchAll(/allied "([^"]+)"/gi)].map((m) => m[1]);
    const blocked = /no allied/i.test(text) && banned.some((name) => namedAllies(state, player, name).length > 0);
    const alreadyFlipped = chosen.flat().some((id) => player.bonds.some((bond) => bond.instanceId === id && !bond.faceUp));
    if (!blocked && !alreadyFlipped) {
      const bond = player.bonds.find((item) => item.faceUp);
      if (bond) bond.faceUp = false;
    }
  }
  if (/Flip all of your Bond cards face-down/i.test(text)) {
    for (const bond of player.bonds) bond.faceUp = false;
  }
  if (/acquires Tome affinity/i.test(text)) {
    unit.tempAffinities = [...new Set([...(unit.tempAffinities ?? []), "Tome"])];
    unit.grantedSkills = [...(unit.grantedSkills ?? []), "CONT This unit is treated as having Tome affinity."];
  }
  if (/becomes a copy of that ally/i.test(text)) {
    const copyId = chosen.flat().find((id) => findUnit(state, id));
    const copied = copyId ? findUnit(state, copyId) : null;
    if (copied) {
      const src = unitDef(state, copied.unit);
      unit.tempAffinities = [...new Set([...(unit.tempAffinities ?? []), ...src.affinities])];
      unit.tempRange = src.range;
      unit.grantedSkills = [...(unit.grantedSkills ?? []), ...src.skills.filter((skill) => !/Unit Name/i.test(skill))];
    }
  }
  if (/supports fail/i.test(text)) {
    for (const group of chosen) {
      for (const id of group) {
        const found = findUnit(state, id);
        if (found) found.unit.grantedSkills = [...(found.unit.grantedSkills ?? []), "CONT Support cards fail to support this unit."];
      }
    }
  }
  if (/attack enemies in the Back Line regardless of range/i.test(text)) {
    unit.ignoreRangeBackLine = true;
  }


}

function enqueueAutos(state: GameState, timing: string, payload: Record<string, unknown>): void {
  const queue = state.autoQueue ?? [];
  for (const player of state.players) {
    for (const unit of allUnits(player)) {
      unitSkills(state, unit).forEach((skill, skillIndex) => {
        if (!skillActive(state, skill, unit)) return;
        if (!autoMatches(skill, timing, unit, payload, state)) return;
        const supportId = typeof payload.supportCardId === "string" ? payload.supportCardId : state.combat?.attackerSupport.card?.cardId ?? state.combat?.defenderSupport.card?.cardId ?? null;
        const supportCard = supportId ? state.cards[supportId] ?? null : null;
        if (!conditionHolds(state, skill, unit, timing === "attackStart" ? "attacking" : "idle", null, supportCard) && /If |if you have|supporting this unit|supported by/i.test(skill)) {
          if (!conditionHolds(state, skill, unit, "idle", null, supportCard)) return;
        }
        if (/Once Per Turn/i.test(skill) && (unit.usedSkills ?? []).includes(skillIndex)) return;
        queue.push({ unitId: unit.instanceId, skillIndex, timing, payload });
      });
    }
  }
  state.autoQueue = queue;
}

function beginSkillChoices(state: GameState, unit: Unit, skillIndex: number, skillText?: string): boolean {
  const skill = skillText ?? unitSkills(state, unit)[skillIndex];
  const needs = skillNeedsFor(state, unit, skill);
  if (needs.length === 0) return false;
  const player = ownerOf(state, unit);
  for (const need of needs) {
    const options = skillChoiceOptions(state, unit, need, []);
    if (need.count >= 99) need.count = options.length;
    if (options.length < need.count && need.kind !== "bondToHand") {
      log(state, `${unitDef(state, unit).cardName} could not finish ${skillName(skill)}.`);
      return false;
    }
  }
  state.pendingChoice = {
    type: "skill",
    player: player.id,
    unitId: unit.instanceId,
    skillIndex,
    prompt: needs[0].prompt,
    needs,
    step: 0,
    chosen: needs.map(() => []),
  };
  return true;
}

function processAutoQueue(state: GameState): void {
  while (state.autoQueue && state.autoQueue.length > 0 && !state.pendingChoice) {
    const next = state.autoQueue.shift()!;
    const found = findUnit(state, next.unitId);
    if (!found) continue;
    const skill = unitSkills(state, found.unit)[next.skillIndex];
    if (!skill) continue;
    if (optionalSkill(skill)) {
      if (!canPayAutoCost(state, found.unit, skill)) continue;
      state.pendingChoice = {
        type: "optionalSkill",
        player: found.player.id,
        unitId: found.unit.instanceId,
        skillIndex: next.skillIndex,
        timing: next.timing,
        payload: next.payload,
        prompt: `${unitDef(state, found.unit).cardName} can use ${skillName(skill)}.`,
      };
      return;
    }
    if (!canPayAutoCost(state, found.unit, skill) && /\[/.test(skill)) continue;
    payAutoCost(state, found.unit, skill);
    state.autoPayload = next.payload;
    if (/draw (\d+) cards?[.,]? then choose/i.test(skill)) drawCards(state, found.player, Number(skill.match(/draw (\d+)/i)![1]));
    if (beginSkillChoices(state, found.unit, next.skillIndex, skill)) return;
    if (skillNeeds(skill).length === 0) {
      finishSkill(state, found.unit, next.skillIndex, [], []);
      log(state, `${unitDef(state, found.unit).cardName} resolved ${skillName(skill)}.`);
    }
  }
}

export function resolveAutoSkills(state: GameState, timing: string, payload: Record<string, unknown> = {}): void {
  enqueueAutos(state, timing, payload);
  processAutoQueue(state);
}

export function resolveOptionalSkill(state: GameState, accept: boolean): void {
  const pending = state.pendingChoice;
  if (!pending || pending.type !== "optionalSkill") throw new Error("No optional skill is pending.");
  const found = findUnit(state, pending.unitId);
  state.pendingChoice = null;
  if (accept && found) {
    const skill = unitSkills(state, found.unit)[pending.skillIndex];
    payAutoCost(state, found.unit, skill);
    state.autoPayload = pending.payload;
    if (/draw (\d+) cards?[.,]? then choose/i.test(skill)) drawCards(state, found.player, Number(skill.match(/draw (\d+)/i)![1]));
    if (!beginSkillChoices(state, found.unit, pending.skillIndex, skill) && skillNeeds(skill).length === 0) {
      finishSkill(state, found.unit, pending.skillIndex, [], []);
    }
  }
  processAutoQueue(state);
}

export function skillNeeds(skill: string): SkillNeed[] {
  const text = normalize(skill);
  const needs: SkillNeed[] = [];
  const costText = text.match(/\[[^\]]*\]/)?.[0] ?? "";
  const flip = costText.match(/Flip (\d+) (?:of your )?Bonds?/i);
  if (flip) {
    const count = Number(flip[1]);
    needs.push({ kind: "bond", count, prompt: count === 1 ? "Choose 1 bond to flip." : `Choose ${count} bonds to flip.` });
  }
  const destroyAllied = text.match(/Destroy allied "([^"]+)"/i);
  if (destroyAllied) {
    needs.push({ kind: "namedAlly", count: 1, named: destroyAllied[1], names: [destroyAllied[1]], prompt: `Destroy allied "${destroyAllied[1]}".` });
  }
  if (/\bTap 1 other Fang ally/i.test(text)) needs.push({ kind: "otherAlly", count: 1, prompt: "Choose 1 other Fang ally to tap.", affinity: "Fang" });
  else if (/\bTap 1 other ally|\bTap 1 ally/i.test(text)) needs.push({ kind: "otherAlly", count: 1, prompt: "Choose 1 other ally to tap." });
  if (/\bTap 2 other allies/i.test(text)) needs.push({ kind: "otherAlly", count: 2, prompt: "Choose 2 other allies to tap." });
  if (/\bTap your Main Character/i.test(text)) needs.push({ kind: "namedAlly", count: 1, prompt: "Tap your Main Character.", named: "__MC__" });
  if (/Tap (\d+) Female allies/i.test(text)) {
    const n = Number(text.match(/Tap (\d+) Female allies/i)![1]);
    needs.push({ kind: "otherAlly", count: n, prompt: "Choose " + n + " Female allies to tap.", affinity: "Female" });
  }
  const tapNamed = tapNamedNeed(text);
  if (tapNamed) needs.push(tapNamed);
  const discardNamed = namedDiscardNeed(text);
  if (discardNamed) needs.push(discardNamed);
  else if (/Send 1 Tome from your hand/i.test(text)) {
    needs.push({ kind: "hand", count: 1, prompt: "Send 1 Tome from your hand to Retreat.", affinity: "Tome" });
  } else if (/Send 1 Mirage card from your hand/i.test(text)) {
    needs.push({ kind: "hand", count: 1, prompt: "Send 1 Mirage card from your hand to Retreat.", affinity: "Mirage" });
  } else if (/Send 1 card in your hand|Send 1 non-[^ ]+ card from your hand/i.test(text)) {
    needs.push({ kind: "hand", count: 1, prompt: "Send 1 card from your hand to Retreat." });
  }
  if (/Choose up to \d+ non-Main Character enemies, and destroy|Choose as many enemies as you wish, and move|Choose as many enemies with \d+ or more attack/i.test(text)) {
    const upTo = text.match(/Choose up to (\d+)/i);
    const minAtk = text.match(/(\d+) or more attack/i);
    needs.push({
      kind: "enemy",
      count: upTo ? 1 : 99,
      prompt: "Choose enemies.",
      excludeName: /non-Main Character/i.test(text) ? "Main Character" : undefined,
      minAttack: minAtk ? Number(minAtk[1]) : undefined,
    });
  } else if (/Choose 1 enemy.*destroy|Choose 1 non-Main Character enemy,? and destroy|Choose 1 non-Main Character enemy with a Deployment Cost|choose 1 non-Main Character enemy with a Deployment Cost|choose 1 enemy\. Until the end of the turn, that enemy loses|choose 1 enemy with the same Unit Name/i.test(text)) {
    const maxCost = text.match(/Deployment Cost(?: of)? (\d+) or lower/i) || text.match(/Deployment Cost(?: of)? (\d+)(?! or)/i);
    needs.push({
      kind: "enemy",
      count: 1,
      prompt: "Choose 1 enemy.",
      excludeName: /non-Main Character/i.test(text) ? "Main Character" : undefined,
      maxCost: maxCost ? Number(maxCost[1]) : undefined,
    });
  } else if (/Choose 1 enemy, and move them|choose 1 enemy.*move|Choose 1 enemy in the Back Line, and move|choose 1 enemy in the Back Line|Choose up to 2 enemies who are in the Back Line|choose 1 Flier enemy, and move|Choose 1 enemy/i.test(text) && /move/i.test(text)) {
    needs.push({ kind: "enemy", count: 1, prompt: "Choose 1 enemy to move.", area: /Back Line/i.test(text) ? "back" : undefined });
  }
  if (/Choose as many (?:Flier )?allies as you (?:wish|like) and move|Choose as many (?:Flier )?allies as you wish, and move|Choose as many allies in the Front Line as you wish, and move|Choose any number of allied units as you wish and move|choose any number of allies as you wish, and move|Choose any number of your other untapped Beast allies/i.test(text)) {
    needs.push({ kind: "ally", count: 99, prompt: "Choose allies to move.", affinity: /Flier allies/i.test(text) ? "Flier" : /Beast/i.test(text) ? "Beast" : undefined, untapped: /untapped/i.test(text), area: /Front Line/i.test(text) ? "front" : undefined });
  } else if (/Choose 1 other ally, and move them|Choose 1 other ally and move|Choose 1 other ally, and move|Choose 1 other Beast ally, and move|choose 1 Beast ally, and move|Choose 1 Beast ally, and move|choose 1 other ally in the Front Line, and move|Choose 1 other ally in the Front Line, and move/i.test(text)) {
    needs.push({ kind: "otherAllyMove", count: 1, prompt: "Choose 1 other ally to move.", affinity: /Beast ally/i.test(text) ? "Beast" : undefined, area: /Front Line/i.test(text) ? "front" : undefined });
  } else if (/Growth them|stack it under that ally to Growth/i.test(text) && /Choose 1 other ally/i.test(text)) {
    needs.push({ kind: "otherAllyMove", count: 1, prompt: "Choose 1 other ally to Growth." });
    needs.push({ kind: "retreat", count: 1, prompt: "Choose 1 card with the same Unit Name from Retreat." });
  }
  else if (/Choose 1 ally, and move them|Choose 1 ally in a different area|choose 1 ally in an area different|Choose 1 ally in the Front Line|Choose 1 Female ally in the Front Line|choose 1 ally\. You may move that ally/i.test(text)) {
    needs.push({ kind: "ally", count: 1, prompt: "Choose 1 ally to move.", area: /Front Line/i.test(text) ? "front" : undefined, affinity: /Female ally/i.test(text) ? "Female" : undefined });
  }
  if (/Choose 1 ally who possesses a Carnage Form/i.test(text)) {
    needs.push({ kind: "ally", count: 1, prompt: "Choose 1 ally who possesses a Carnage Form." });
  }
  if (/Choose 1 other ally with (\d+) or less attack/i.test(text)) {
    const maxAtk = Number(text.match(/Choose 1 other ally with (\d+) or less attack/i)![1]);
    needs.push({ kind: "otherAllyMove", count: 1, prompt: "Choose 1 other ally with " + maxAtk + " or less attack.", maxAttack: maxAtk });
  } else if (!/untap/i.test(text) && !/and move/i.test(text) && /Choose 1 other ally\. Until the end of the turn|Choose 1 other ally who|Choose 1 ally who has attacked|Choose 1 other ally with|Choose 1 other (?:Flier|Fang|Beast|Sword|Lance|Mirage|Male|Female) ally|Choose 1 (?:Hoshido|Nohr) ally who has attacked|Choose 1 ally that has attacked|Choose 1 other Flier ally|Choose 1 Flier ally|Choose 1 other Mirage ally|Choose 1 Male ally|Choose 1 Female ally|choose 1 ally\./i.test(text)) {
    const affinity = text.match(/Choose 1 (?:other )?(Flier|Fang|Beast|Sword|Lance|Mirage|Male|Female) ally/i)?.[1];
    needs.push({ kind: /other/i.test(text) ? "otherAllyMove" : "ally", count: 1, prompt: "Choose 1 ally.", affinity, attacked: /has attacked (?:in )?this turn/i.test(text) });
  }
  const songUntap = text.match(/Choose 1 (Hoshido|Nohr) ally who has attacked in this turn, and untap/i);
  if (songUntap) {
    needs.push({
      kind: "otherAllyMove",
      count: 1,
      prompt: "Choose 1 ally to untap.",
      attacked: true,
      symbol: songUntap[1],
    });
  } else if (/Choose 1 (?:other )?ally, and untap|Choose 1 other ally, and untap that ally|Choose 1 ally that has attacked this turn, and untap|Choose 1 ally who has attacked this turn, and untap/i.test(text)) {
    needs.push({
      kind: "otherAllyMove",
      count: 1,
      prompt: "Choose 1 ally to untap.",
      attacked: /has attacked (?:in )?this turn/i.test(text),
    });
  }
  if (/ally who was tapped as the cost/i.test(text)) {
    needs.push({ kind: "ally", count: 1, prompt: "Choose 1 ally tapped as the tea cost." });
  }
  const retreatCount = text.match(/Choose (?:up to )?(\d+|1) non-/i) || text.match(/Choose 1 non-/i) || text.match(/Choose 1 card from your Retreat/i) || text.match(/Choose 1 Blade of Light card with a Deployment Cost/i);
  if (/Choose[\s\S]*?(?:from|in) your Retreat Area/i.test(text) && /add it to your hand|add them to your hand|add the chosen card to your hand|and deploy|deploy it|stack it/i.test(text) && !needs.some((need) => need.kind === "retreat")) {
    const count = text.match(/Choose up to (\d+)|Choose (\d+)/i);
    const excluded = text.match(/non-"([^"]+)"/i)?.[1];
    const named = [...text.matchAll(/Choose 1 "([^"]+)"/gi)].map((m) => m[1]);
    const maxCostMatch = text.match(/Deployment Cost of (\d+) or (?:less|lower)/i) || text.match(/Deployment Cost of (\d+)(?! or)/i);
    const retreatClause = text.match(/Choose[\s\S]*?Retreat Area/i)?.[0] ?? "";
    needs.push({
      kind: "retreat",
      count: /Choose up to/i.test(text) ? 1 : count ? Number(count[1] ?? count[2] ?? 1) : 1,
      excludeName: excluded,
      names: named.length ? named : undefined,
      prompt: /same Unit Name/i.test(text) ? "Choose 1 card with the same Unit Name from Retreat." : "Choose a card from Retreat.",
      distinctNames: /different Unit Names/i.test(text),
      maxCost: maxCostMatch ? Number(maxCostMatch[1]) : undefined,
      symbol: ["Blade of Light", "Brand", "Hoshido", "Nohr", "Medallion", "Mirage"].find((item) => retreatClause.includes(item)),
      affinity: /Mirage card/i.test(text) ? "Mirage" : undefined,
      sameAsMainCharacter: /same Unit Name as your Main Character/i.test(text),
    });
  }
  if (/Choose 1 "([^"]+)" from your hand or Retreat Area/i.test(text) && !needs.some((need) => need.kind === "retreat")) {
    const named = text.match(/Choose 1 "([^"]+)" from your hand or Retreat Area/i)![1];
    needs.push({ kind: "retreat", count: 1, prompt: "Choose 1 card with the same Unit Name from Retreat.", names: [named] });
  }
  if (/Stack 1 "([^"]+)" card from your Retreat Area/i.test(text)) {
    const named = text.match(/Stack 1 "([^"]+)" card from your Retreat Area/i)![1];
    needs.push({ kind: "retreat", count: 1, prompt: "Choose 1 card with the same Unit Name from Retreat.", names: [named] });
  }
  if (/Choose 1 of your Orbs, and look at/i.test(text)) needs.push({ kind: "orbLook", count: 1, prompt: "Choose 1 orb to look at." });
  if (/Look at the top 3 cards of your Deck/i.test(text)) needs.push({ kind: "deck", count: 1, prompt: "Choose 1 of the top 3 cards to send to Retreat." });
  if (/reveal the 4 topmost cards of your Deck/i.test(text)) {
    const named = [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    needs.push({ kind: "deck", count: 1, prompt: "Choose 1 revealed card.", names: named.length ? named : undefined });
  }
  if (/Destroy 1 of your Orbs/i.test(text)) needs.push({ kind: "orbBreak", count: 1, prompt: "Choose 1 orb to destroy." });
  if (/choose 1 of your Bond cards, and add it to your hand/i.test(text)) needs.push({ kind: "bondToHand", count: 1, prompt: "Choose 1 bond to add to your hand." });
  if (/Choose 1 (?:Flier with a Deployment Cost of 2 or less|card with a Deployment Cost of 2 or lower) from your hand, and deploy/i.test(text)) {
    needs.push({ kind: "deployHand", count: 1, prompt: "Choose 1 cost 2 or lower card from your hand to deploy." });
  }
  const deckNeed = deckSearchNeed(text);
  if (deckNeed) needs.push(deckNeed);
  if (/Choose 1 card from your hand, and place it in your Bond Area|place it in your Bond Area/i.test(text)) {
    needs.push({ kind: "handToBond", count: 1, prompt: "Choose 1 card from your hand to place in the Bond Area." });
  }
  if (/choose 1 card from your hand, and place it at the top of your Deck|choose 1 card from your hand and add it to your Orbs|choose 1 card in your hand, and send it to the Retreat Area/i.test(text)) {
    needs.push({ kind: /place it at the top of your Deck/i.test(text) ? "handToDeckTop" : "hand", count: 1, prompt: "Choose 1 card from your hand." });
  }
  void retreatCount;
  return needs;
}

export function skillChoiceOptions(state: GameState, unit: Unit, need: SkillNeed, chosen: string[]): string[] {
  const player = ownerOf(state, unit);
  const taken = new Set(chosen);
  if (need.kind === "bond" || need.kind === "bondToHand") {
    return player.bonds.filter((bond) => (need.kind === "bond" ? bond.faceUp : true) && !taken.has(bond.instanceId)).map((bond) => bond.instanceId);
  }
  if (need.kind === "otherAlly") {
    return allUnits(player)
      .filter((ally) => ally.instanceId !== unit.instanceId && !ally.tapped && !taken.has(ally.instanceId))
      .filter((ally) => !need.affinity || hasAffinity(unitDef(state, ally), need.affinity) || unitHasAffinity(state, ally, need.affinity))
      .map((ally) => ally.instanceId);
  }
  if (need.kind === "namedAlly") {
    if (need.named === "__MC__") {
      return allUnits(player).filter((ally) => ally.isMainCharacter && !ally.tapped && !taken.has(ally.instanceId)).map((ally) => ally.instanceId);
    }
    const names = need.names?.length ? need.names : [need.named ?? ""];
    return allUnits(player)
      .filter((ally) => names.some((name) => unitNames(state, ally).includes(name)) && !ally.tapped && !taken.has(ally.instanceId))
      .map((ally) => ally.instanceId);
  }
  if (need.kind === "otherAllyMove") {
    return allUnits(player)
      .filter((ally) => ally.instanceId !== unit.instanceId && !taken.has(ally.instanceId))
      .filter((ally) => need.maxAttack == null || unitDef(state, ally).attack + (ally.tempAttack ?? 0) <= need.maxAttack)
      .filter((ally) => !need.affinity || hasAffinity(unitDef(state, ally), need.affinity) || unitHasAffinity(state, ally, need.affinity))
      .filter((ally) => !need.symbol || hasSymbol(unitDef(state, ally), need.symbol) || unitHasSymbol(state, ally, need.symbol))
      .filter((ally) => !need.attacked || ally.attackedThisTurn)
      .filter((ally) => !need.area || ally.area === need.area)
      .filter((ally) => !/Carnage Form/i.test(need.prompt) || (unitDef(state, ally).skills ?? []).some((skill) => /Carnage Form/i.test(skill)))
      .map((ally) => ally.instanceId);
  }
  if (need.kind === "ally") {
    return allUnits(player)
      .filter((ally) => !taken.has(ally.instanceId))
      .filter((ally) => !need.attacked || ally.attackedThisTurn)
      .filter((ally) => !need.untapped || !ally.tapped)
      .filter((ally) => !need.area || ally.area === need.area)
      .filter((ally) => !/different/i.test(need.prompt) || ally.area !== unit.area)
      .filter((ally) => !need.affinity || hasAffinity(unitDef(state, ally), need.affinity) || unitHasAffinity(state, ally, need.affinity))
      .filter((ally) => !need.symbol || hasSymbol(unitDef(state, ally), need.symbol) || unitHasSymbol(state, ally, need.symbol))
      .filter((ally) => !/other/i.test(need.prompt) || ally.instanceId !== unit.instanceId)
      .filter((ally) => !/tea cost/i.test(need.prompt) || (unit.teaCostAllyIds ?? []).includes(ally.instanceId))
      .filter((ally) => !/Carnage Form/i.test(need.prompt) || (unitDef(state, ally).skills ?? []).some((skill) => /Carnage Form/i.test(skill)))
      .map((ally) => ally.instanceId);
  }
  if (need.kind === "enemy") {
    return allUnits(foeOwner(state, player))
      .filter((enemy) => !taken.has(enemy.instanceId))
      .filter((enemy) => {
        if (need.excludeName === "Main Character" && enemy.isMainCharacter) return false;
        if (need.maxCost != null && unitDef(state, enemy).cost > need.maxCost) return false;
        if (need.minCost != null && unitDef(state, enemy).cost < need.minCost) return false;
        if (need.area && enemy.area !== need.area) return false;
        if (need.affinity && !hasAffinity(unitDef(state, enemy), need.affinity)) return false;
        if (need.minAttack != null && unitDef(state, enemy).attack + (enemy.tempAttack ?? 0) < need.minAttack) return false;
        return true;
      })
      .map((enemy) => enemy.instanceId);
  }
  if (need.kind === "hand" || need.kind === "handToBond" || need.kind === "handToDeckTop" || need.kind === "deployHand") {
    return player.hand
      .filter((card) => !taken.has(card.instanceId) && (need.kind !== "deployHand" || state.cards[card.cardId].cost <= 2))
      .filter((card) => !need.affinity || hasAffinity(state.cards[card.cardId], need.affinity) || hasSymbol(state.cards[card.cardId], need.affinity))
      .map((card) => card.instanceId);
  }
  if (need.kind === "namedHand") {
    const names = need.names?.length ? need.names : [need.named ?? ""];
    return player.hand.filter((card) => names.includes(state.cards[card.cardId].name) && !taken.has(card.instanceId)).map((card) => card.instanceId);
  }
  if (need.kind === "retreat") {
    const chosenNames = new Set(chosen.map((id) => {
      const card = player.retreat.find((c) => c.instanceId === id) ?? player.hand.find((c) => c.instanceId === id);
      return card ? state.cards[card.cardId].name : "";
    }).filter(Boolean));
    return player.retreat
      .filter((card) => !need.excludeName || state.cards[card.cardId].name !== need.excludeName)
      .filter((card) => !taken.has(card.instanceId))
      .filter((card) => need.maxCost == null || state.cards[card.cardId].cost <= need.maxCost)
      .filter((card) => !need.names?.length || need.names.includes(state.cards[card.cardId].name))
      .filter((card) => !need.symbol || hasSymbol(state.cards[card.cardId], need.symbol))
      .filter((card) => !need.affinity || hasAffinity(state.cards[card.cardId], need.affinity) || hasSymbol(state.cards[card.cardId], need.affinity))
      .filter((card) => !need.distinctNames || !chosenNames.has(state.cards[card.cardId].name))
      .filter((card) => {
        if (need.sameAsMainCharacter) {
          const mc = allUnits(player).find((ally) => ally.isMainCharacter);
          return Boolean(mc && unitNames(state, mc).includes(state.cards[card.cardId].name));
        }
        if (!/same Unit Name/i.test(need.prompt)) return true;
        const allyId = chosen.find((id) => {
          const found = findUnit(state, id);
          return Boolean(found && found.player.id === player.id);
        });
        const ally = allyId ? findUnit(state, allyId)?.unit : null;
        return !ally || unitNames(state, ally).includes(state.cards[card.cardId].name);
      })
      .map((card) => card.instanceId);
  }
  if (need.kind === "deck") {
    const pool = /top 3/i.test(need.prompt) ? player.deck.slice(0, 3) : /revealed/i.test(need.prompt) ? player.deck.slice(0, 4) : player.deck;
    return pool.filter((card) => !taken.has(card.instanceId) && deckCardMatches(state, card.cardId, need)).map((card) => card.instanceId);
  }
  if (need.kind === "orbLook" || need.kind === "orbBreak") {
    return player.orbs.filter((orb) => !taken.has(orb.instanceId)).map((orb) => orb.instanceId);
  }
  return [];
}

function payImmediateSkillCost(unit: Unit, skill: string): void {
  if (/\bTap This Unit|\bTap this unit/i.test(skill)) {
    if (unit.tapped) throw new Error("Unit is already tapped.");
    unit.tapped = true;
  }
}

function skillChoiceName(state: GameState, unit: Unit, need: SkillNeed, targetId: string): string {
  const player = ownerOf(state, unit);
  if (need.kind === "bond" || need.kind === "bondToHand") {
    const bond = player.bonds.find((item) => item.instanceId === targetId);
    return bond ? state.cards[bond.cardId].cardName : targetId;
  }
  if (need.kind === "hand" || need.kind === "handToBond" || need.kind === "handToDeckTop" || need.kind === "namedHand" || need.kind === "deployHand") {
    const card = player.hand.find((item) => item.instanceId === targetId);
    return card ? state.cards[card.cardId].cardName : targetId;
  }
  if (need.kind === "retreat") {
    const card = player.retreat.find((item) => item.instanceId === targetId);
    return card ? state.cards[card.cardId].cardName : targetId;
  }
  if (need.kind === "deck") {
    const card = player.deck.find((item) => item.instanceId === targetId);
    return card ? state.cards[card.cardId].cardName : targetId;
  }
  if (need.kind === "orbLook" || need.kind === "orbBreak") {
    const card = player.orbs.find((item) => item.instanceId === targetId);
    return card ? state.cards[card.cardId].cardName : targetId;
  }
  const found = findUnit(state, targetId);
  return found ? unitDef(state, found.unit).cardName : targetId;
}

function logSkillChoice(state: GameState, unit: Unit, need: SkillNeed, targetId: string): void {
  const actor = unitDef(state, unit).cardName;
  const target = skillChoiceName(state, unit, need, targetId);
  if (need.kind === "bond") log(state, `${actor} flipped ${target}.`);
  else if (need.kind === "otherAlly" || need.kind === "namedAlly") log(state, `${actor} tapped ${target}.`);
  else if (need.kind === "enemy") log(state, `${actor} chose ${target}.`);
  else if (need.kind === "ally" || need.kind === "otherAllyMove") log(state, `${actor} chose ${target}.`);
  else if (need.kind === "hand" || need.kind === "namedHand") log(state, `${actor} sent ${target} to Retreat.`);
  else if (need.kind === "retreat") log(state, `${actor} chose ${target} from Retreat.`);
  else if (need.kind === "deck") log(state, `${actor} revealed ${target} from the Deck.`);
  else if (need.kind === "orbLook") log(state, `${actor} looked at ${target}.`);
  else if (need.kind === "orbBreak") log(state, `${actor} destroyed an orb: ${target}.`);
}

export function applySkillChoice(state: GameState, targetId: string): void {
  const pending = state.pendingChoice;
  if (!pending || pending.type !== "skill") throw new Error("No skill choice is pending.");
  const found = findUnit(state, pending.unitId);
  if (!found) throw new Error("Unit not found.");
  const need = pending.needs[pending.step];
  const options = skillChoiceOptions(state, found.unit, need, pending.chosen.flat());
  if (!options.includes(targetId)) throw new Error("That target is not legal.");
  logSkillChoice(state, found.unit, need, targetId);
  if (need.kind === "bond") {
    const bond = found.player.bonds.find((item) => item.instanceId === targetId);
    if (bond) bond.faceUp = false;
  }
  pending.chosen[pending.step] = [...pending.chosen[pending.step], targetId];
  if (pending.chosen[pending.step].length < need.count) {
    pending.prompt = need.prompt;
    return;
  }
  if (pending.step + 1 < pending.needs.length) {
    pending.step += 1;
    pending.prompt = pending.needs[pending.step].prompt;
    return;
  }
  finishSkill(state, found.unit, pending.skillIndex, pending.needs, pending.chosen);
  state.pendingChoice = null;
  processAutoQueue(state);
}

export function canActivateSkill(state: GameState, unit: Unit, skillIndex: number): boolean {
  const skill = unitSkills(state, unit)[skillIndex];
  if (!skill || !/\bACT\b/i.test(skill)) return false;
  if (!skillActive(state, skill, unit)) return false;
  if (/Front Line/i.test(skill) && /only usable if this unit is in the Front Line|unless this unit is in the Front Line/i.test(skill) && unit.area !== "front") return false;
  if (/\bTap This Unit|\bTap this unit/i.test(skill) && unit.tapped) return false;
  if (/only usable if this unit is untapped|can only be used if this unit is untapped/i.test(skill) && unit.tapped) return false;
  if (/Once Per Turn/i.test(skill) && (unit.usedSkills?.includes(skillIndex) || (unit.usedSkillNames ?? []).includes(skillName(skill)))) return false;
  if (!conditionHolds(state, skill, unit, "idle", null, null)) return false;
  const player = ownerOf(state, unit);
  const costText = skill.match(/\[[^\]]*\]/)?.[0] ?? "";
  const flip = costText.match(/Flip (\d+) (?:of your )?Bonds?/i) ?? (!/you may Flip/i.test(skill) ? skill.match(/Flip (\d+) (?:of your )?Bonds?/i) : null);
  if (flip && player.bonds.filter((bond) => bond.faceUp).length < Number(flip[1])) {
    if (!(sacrificeApplies(state, unit, skill) && allUnits(player).some((ally) => ally.instanceId !== unit.instanceId))) return false;
  }
  const discardNamed = namedDiscardNeed(skill);
  if (discardNamed && !player.hand.some((card) => (discardNamed.names ?? [discardNamed.named ?? ""]).includes(state.cards[card.cardId].name))) return false;
  if (/Send 1 card in your hand/i.test(skill) && player.hand.length < 1) return false;
  if (/\bTap 1 other ally/i.test(skill) && !allUnits(player).some((ally) => ally.instanceId !== unit.instanceId && !ally.tapped)) return false;
  if (/\bTap 1 other Fang ally/i.test(skill) && !allUnits(player).some((ally) => ally.instanceId !== unit.instanceId && !ally.tapped && hasAffinity(unitDef(state, ally), "Fang"))) return false;
  if (/\bTap 2 other allies/i.test(skill) && allUnits(player).filter((ally) => ally.instanceId !== unit.instanceId && !ally.tapped).length < 2) return false;
  if (/\bTap your Main Character/i.test(skill) && !allUnits(player).some((ally) => ally.isMainCharacter && !ally.tapped)) return false;
  if (/Tap 2 Female allies/i.test(skill) && allUnits(player).filter((ally) => hasAffinity(unitDef(state, ally), "Female") && !ally.tapped && ally.instanceId !== unit.instanceId).length < 2) return false;
  const tapNamed = tapNamedNeed(skill);
  if (tapNamed) {
    const names = tapNamed.names ?? [tapNamed.named ?? ""];
    const available = allUnits(player).filter((ally) => names.some((name) => unitNames(state, ally).includes(name)) && !ally.tapped);
    if (available.length < tapNamed.count) return false;
  }
  if (/Choose 1 enemy/i.test(skill) && allUnits(foeOwner(state, player)).length === 0) return false;
  if (/(?:from|in) your Retreat Area/i.test(skill) && /add (?:it|them|the chosen card) to your hand|deploy it/i.test(skill)) {
    const excluded = skill.match(/non-"([^"]+)"/i)?.[1];
    if (!player.retreat.some((card) => !excluded || state.cards[card.cardId].name !== excluded)) return false;
  }
  const deckNeed = deckSearchNeed(skill);
  if (deckNeed && skillChoiceOptions(state, unit, deckNeed, []).length < deckNeed.count) return false;
  if (/Choose 1 of your Orbs|Destroy 1 of your Orbs/i.test(skill) && player.orbs.length === 0) return false;
  if (/only usable if you have 2 or more face-down Bond/i.test(skill) && player.bonds.filter((b) => !b.faceUp).length < 2) return false;
  return true;
}

function finishSkill(state: GameState, unit: Unit, skillIndex: number, needs: SkillNeed[], chosen: string[][]): void {
  const player = ownerOf(state, unit);
  const skill = unitSkills(state, unit)[skillIndex];

  needs.forEach((need, index) => {
    for (const targetId of chosen[index] ?? []) {
      if (need.kind === "bond") {
        const bond = player.bonds.find((item) => item.instanceId === targetId);
        if (bond) bond.faceUp = false;
      }
      if (need.kind === "bondToHand") {
        const bondIndex = player.bonds.findIndex((item) => item.instanceId === targetId);
        if (bondIndex >= 0) {
          const [bond] = player.bonds.splice(bondIndex, 1);
          player.hand.push({ instanceId: bond.instanceId, cardId: bond.cardId });
        }
      }
      if (need.kind === "otherAlly" || need.kind === "namedAlly") {
        const ally = allUnits(player).find((item) => item.instanceId === targetId);
        if (ally && /Destroy allied/i.test(skill) && /Destroy allied/i.test(need.prompt)) destroyUnit(state, player, ally);
        else if (ally) {
          ally.tapped = true;
          if (/Perhaps you would join me for tea/i.test(skill)) {
            unit.teaCostAllyIds = [...(unit.teaCostAllyIds ?? []), ally.instanceId];
          }
        }
      }
      if (need.kind === "hand" || need.kind === "namedHand") {
        const handIndex = player.hand.findIndex((card) => card.instanceId === targetId);
        if (handIndex >= 0) player.retreat.push(player.hand.splice(handIndex, 1)[0]);
      }
      if (need.kind === "handToDeckTop") {
        const handIndex = player.hand.findIndex((card) => card.instanceId === targetId);
        if (handIndex >= 0) player.deck.unshift(player.hand.splice(handIndex, 1)[0]);
      }
      if (need.kind === "handToBond") {
        const handIndex = player.hand.findIndex((card) => card.instanceId === targetId);
        if (handIndex >= 0) {
          const card = player.hand.splice(handIndex, 1)[0];
          player.bonds.push({ ...card, faceUp: true });
        }
      }
      if (need.kind === "deployHand") {
        const handIndex = player.hand.findIndex((card) => card.instanceId === targetId);
        if (handIndex >= 0) {
          const card = player.hand.splice(handIndex, 1)[0];
          player.front.push({
            instanceId: `u${state.nextInstance++}`,
            stack: [card],
            area: "front",
            tapped: false,
            isMainCharacter: false,
          });
        }
      }
      if (need.kind === "enemy") {
        const enemyOwner = foeOwner(state, player);
        const enemy = allUnits(enemyOwner).find((item) => item.instanceId === targetId);
        if (enemy && /move/i.test(skill)) skillMoveUnit(state, enemyOwner, enemy);
        if (enemy && /destroy/i.test(skill) && !/move them/i.test(skill) && !enemy.isMainCharacter) destroyUnit(state, enemyOwner, enemy);
      }
      if (need.kind === "ally" || need.kind === "otherAllyMove") {
        const ally = allUnits(player).find((item) => item.instanceId === targetId);
        if (ally && /Destroy 1 other ally instead of paying the cost/i.test(need.prompt)) destroyUnit(state, player, ally);
        if (ally && /move them|move that ally|move that unit|move both this unit and that ally/i.test(skill)) {
          skillMoveUnit(state, player, ally);
        }
        if (ally && /move both this unit and that ally/i.test(skill)) {
          skillMoveUnit(state, player, unit);
        }
        if (ally && /untap/i.test(skill)) ally.tapped = false;
      }
      if (need.kind === "retreat") {
        const retreatIndex = player.retreat.findIndex((card) => card.instanceId === targetId);
        if (retreatIndex >= 0) {
          const card = player.retreat.splice(retreatIndex, 1)[0];
          if (/add it to your hand|add them to your hand|add the chosen card to your hand/i.test(skill)) {
            player.hand.push(card);
          } else if (/deploy/i.test(effectText(skill) || skill)) {
            const deployed: Unit = {
              instanceId: `u${state.nextInstance++}`,
              stack: [card],
              area: "front",
              tapped: false,
              isMainCharacter: false,
            };
            player.front.push(deployed);
            if (/If the unit deployed by this skill is Nohr, untap this unit/i.test(skill) && hasSymbol(state.cards[card.cardId], "Nohr")) {
              unit.tapped = false;
            }
          } else if (/stack it on top of this unit to Level Up/i.test(skill)) {
            unit.stack.push(card);
          } else if (/Growth them|stack it under that ally to Growth|stack it under this unit to Growth|under this unit to Growth/i.test(skill)) {
            const allyId = (chosen.find((group, gi) => needs[gi]?.kind === "otherAllyMove" || needs[gi]?.kind === "ally") ?? [])[0];
            const ally = allyId ? allUnits(player).find((item) => item.instanceId === allyId) : unit;
            if (ally) ally.stack.unshift(card);
          } else {
            player.hand.push(card);
          }
        }
      }
      if (need.kind === "deck") {
        const deckIndex = player.deck.findIndex((card) => card.instanceId === targetId);
        if (deckIndex >= 0) {
          const card = player.deck.splice(deckIndex, 1)[0];
          if (/Look at the top 3 cards of your Deck/i.test(skill)) {
            player.retreat.push(card);
          } else if (/reveal the 4 topmost/i.test(skill)) {
            player.hand.push(card);
            const rest = player.deck.splice(0, Math.min(3, player.deck.length));
            player.retreat.push(...rest);
          } else if (/add it to your hand|add them to your hand|reveal it, and add it to your hand/i.test(skill)) {
            player.hand.push(card);
          } else if (/deploy/i.test(effectText(skill) || skill)) {
            player.front.push({
              instanceId: `u${state.nextInstance++}`,
              stack: [card],
              area: "front",
              tapped: false,
              isMainCharacter: false,
            });
          } else {
            player.hand.push(card);
          }
        }
      }
      if (need.kind === "orbBreak") {
        const orbIndex = player.orbs.findIndex((card) => card.instanceId === targetId);
        if (orbIndex >= 0) player.retreat.push(player.orbs.splice(orbIndex, 1)[0]);
      }
      if (need.kind === "orbLook") {
        const orb = player.orbs.find((card) => card.instanceId === targetId);
        if (orb) log(state, `You looked at ${state.cards[orb.cardId].cardName}.`);
      }
    }
  });

  applySkillEffect(state, unit, skill, chosen);
  if (/shuffle your Deck/i.test(skill)) shuffleDeck(state, player);
  const effectSansQuotes = skill.replace(/"[^"]*"/g, "");
  if (/Destroy this unit/i.test(effectSansQuotes) && allUnits(player).some((ally) => ally.instanceId === unit.instanceId)) {
    destroyUnit(state, player, unit);
  }
  markSkillUsed(unit, skill, skillIndex);
  log(state, `${unitDef(state, unit).cardName} activated ${skillName(skill)}.`);
}

export function activateSkill(state: GameState, unitId: string, skillIndex: number): void {
  const found = findUnit(state, unitId);
  if (!found) throw new Error("Unit not found.");
  const { player, unit } = found;
  if (player.id !== state.activePlayer) throw new Error("Not your unit.");
  if (state.phase !== "action") throw new Error("Skills can be activated in the Action Phase.");
  if (state.pendingChoice) throw new Error("Finish the current choice first.");
  const skill = unitSkills(state, unit)[skillIndex];
  if (!canActivateSkill(state, unit, skillIndex)) throw new Error("That skill cannot be activated.");
  payImmediateSkillCost(unit, skill);
  if (/Draw (\d+) cards?, then choose/i.test(skill)) drawCards(state, player, Number(skill.match(/Draw (\d+)/i)![1]));
  if (beginSkillChoices(state, unit, skillIndex)) return;
  if (skillNeeds(skill).length > 0) throw new Error("That skill has no legal targets.");
  finishSkill(state, unit, skillIndex, [], []);
}

export function clearCombatBuffs(state: GameState): void {
  for (const player of state.players) {
    for (const unit of allUnits(player)) {
      if (unit.tempAttackUntil === "combat") unit.tempAttack = 0;
      if (unit.tempRangeUntil === "combat") unit.tempRange = null;
      if (unit.cannotEvadeUntil === "combat") unit.cannotEvade = false;
      unit.attackMultiplier = 1;
    }
  }
}

export function clearTurnBuffs(state: GameState, endingPlayer: 0 | 1): void {
  for (const player of state.players) {
    for (const unit of allUnits(player)) {
      if (player.id === endingPlayer && unit.tempAttackUntil !== "opponent") {
        unit.tempAttack = 0;
        unit.tempRange = null;
        unit.cannotEvade = false;
        unit.ignoreRange = false;
        unit.grantedSkills = [];
      }
      if (player.id !== endingPlayer && unit.tempAttackUntil === "opponent") {
        unit.tempAttack = 0;
        unit.tempRange = null;
        unit.cannotEvade = false;
      }
      unit.attackedThisTurn = false;
      unit.movedThisTurn = false;
      unit.teaCostAllyIds = [];
      unit.usedSkillNames = [];
      unit.ignoreRangeFlier = false;
      unit.ignoreRangeBackLine = false;
    }
    if (endingPlayer !== player.id) player.armoredSkillProtect = false;
  }
}

export function effectiveRange(state: GameState, unit: Unit): string {
  const mods = continuousMods(state, unit, "idle", null, null);
  return mods.rangeOverride ?? unitDef(state, unit).range;
}

export function unitAttackValue(
  state: GameState,
  unit: Unit,
  role: "attacking" | "defending",
  foe: Unit | null,
  support: CardDef | null,
  supportFailed: boolean,
  critical: boolean,
): { total: number; mods: CombatMods; parts: { base: number; support: number; bonus: number; temp: number; critical: boolean } } {
  const def = unitDef(state, unit);
  const failed = supportFailed || Boolean(support && supportFails(state, unit, support));
  const mods = continuousMods(state, unit, role, foe, failed ? null : support);
  if (!failed && support) applySupportMods(state, support, role === "attacking", mods, unit);
  const temp = unit.tempAttack ?? 0;
  const supportValue = !failed && support ? support.support + mods.supportBonus : 0;
  let total = def.attack + mods.attackBonus + temp + supportValue;
  if (unit.attackMultiplier && unit.attackMultiplier > 1) total *= unit.attackMultiplier;
  const usedCritical = Boolean(critical && role === "attacking");
  if (usedCritical) {
    const triple = unitSkills(state, unit).some((skill) => /multiplied by 3 instead of 2/i.test(skill) && skillActive(state, skill, unit));
    total *= triple ? 3 : 2;
  }
  return {
    total,
    mods,
    parts: {
      base: def.attack,
      support: supportValue,
      bonus: mods.attackBonus,
      temp,
      critical: usedCritical,
    },
  };
}

function attackBlocked(state: GameState, attacker: Unit, defender: Unit): boolean {
  const defenderOwner = ownerOf(state, defender);
  for (const ally of allUnits(defenderOwner)) {
    for (const skill of unitSkills(state, ally)) {
      if (!skillActive(state, skill, ally) || !/\bCONT\b/i.test(skill)) continue;
      if (/Enemies in the Back Line cannot attack this unit/i.test(skill) && attacker.area === "back" && ally.instanceId === defender.instanceId) return true;
      if (/Enemies in the Back Line cannot attack this unit or allies with a Deployment Cost of 2 or lower/i.test(skill) && attacker.area === "back") {
        if (defender.instanceId === ally.instanceId || unitDef(state, defender).cost <= 2) return true;
      }
      if (/Bow, Tome, or Dragonstone enemies in the Back Line are unable to attack/i.test(skill) && attacker.area === "back") {
        const aff = unitDef(state, attacker);
        if (hasAffinity(aff, "Bow") || hasAffinity(aff, "Tome") || hasAffinity(aff, "Dragonstone")) return true;
      }
      if (/Bow and Knife enemies/i.test(skill) && ally.instanceId === defender.instanceId) {
        const aff = unitDef(state, attacker);
        const isBowKnife = hasAffinity(aff, "Bow") || hasAffinity(aff, "Knife");
        if (!isBowKnife) { /* not blocked */ }
        else if (attacker.area === "back") return true;
        else if (/If Class Changed/i.test(skill) && isClassChanged(state, ally) && attacker.area === "front") return true;
      }
    }
  }
  return false;
}

export function canUnitAttack(state: GameState, attacker: Unit, defender: Unit): boolean {
  if (attackBlocked(state, attacker, defender)) return false;
  const mods = continuousMods(state, attacker, "attacking", defender, null);
  const defDef = unitDef(state, defender);
  if (attacker.ignoreRangeFlier && unitHasAffinity(state, defender, "Flier")) {
    return true;
  }
  if (attacker.ignoreRangeBackLine && defender.area === "back") {
    return true;
  }
  if (mods.ignoreRange || attacker.ignoreRange) return true;
  const range = mods.rangeOverride ?? unitDef(state, attacker).range;
  if (range !== unitDef(state, attacker).range) {
    const def = unitDef(state, attacker);
    return canAttackTarget(
      { ...state, cards: { ...state.cards, [def.id]: { ...def, range } } },
      attacker,
      defender,
    );
  }
  return canAttackTarget(state, attacker, defender);
}

export function namesOf(state: GameState, unit: Unit): string[] {
  return unitNames(state, unit);
}

export function sameName(state: GameState, unit: Unit, card: CardDef): boolean {
  return sharesUnitName(state, unit, card);
}

export function supportCardDef(state: GameState, player: PlayerState): CardDef | null {
  return player.support ? state.cards[player.support.cardId] : null;
}

export function topDef(state: GameState, unit: Unit): CardDef {
  return state.cards[topCard(unit).cardId];
}

function supportJobsFor(state: GameState): SupportJob[] {
  const combat = state.combat;
  if (!combat) return [];
  const jobs: SupportJob[] = [];
  const attacker = findUnit(state, combat.attackerId);
  const defender = findUnit(state, combat.defenderId);
  if (attacker && !combat.attackerSupport.failed && combat.attackerSupport.card) {
    for (const skill of state.cards[combat.attackerSupport.card.cardId].supportSkills) {
      jobs.push({ player: attacker.player.id, skill, side: "attack" });
    }
  }
  if (defender && !combat.defenderSupport.failed && combat.defenderSupport.card) {
    for (const skill of state.cards[combat.defenderSupport.card.cardId].supportSkills) {
      jobs.push({ player: defender.player.id, skill, side: "defense" });
    }
  }
  return jobs;
}

export function supportChoiceOptions(state: GameState, pending: Extract<PendingChoice, { type: "support" }>): string[] {
  const player = state.players[pending.player];
  const combat = state.combat;
  if (pending.effect === "handRetreat" || pending.effect === "handTop" || pending.effect === "handBond") {
    return player.hand.map((card) => card.instanceId);
  }
  if (pending.effect === "allyMove" || pending.effect === "allyUntap") {
    return allUnits(player)
      .filter((ally) => !(pending.excludeIds ?? []).includes(ally.instanceId))
      .filter((ally) => pending.maxCost == null || unitDef(state, ally).cost <= pending.maxCost)
      .filter((ally) => pending.effect !== "allyUntap" || ally.tapped)
      .map((ally) => ally.instanceId);
  }
  if (pending.effect === "enemyMove") {
    const foe = state.players[pending.player === 0 ? 1 : 0];
    return allUnits(foe)
      .filter((enemy) => !(pending.excludeIds ?? []).includes(enemy.instanceId))
      .map((enemy) => enemy.instanceId);
  }
  if (pending.effect === "millTop") {
    const foe = state.players[pending.player === 0 ? 1 : 0];
    return foe.deck[0] ? [foe.deck[0].instanceId] : [];
  }
  if (pending.effect === "deploySupport" && combat) {
    const card = pending.side === "defense" ? combat.defenderSupport.card : combat.attackerSupport.card;
    return card ? [card.instanceId] : [];
  }
  return [];
}

function queueSupportChoice(
  state: GameState,
  player: PlayerId,
  effect: Extract<PendingChoice, { type: "support" }>["effect"],
  prompt: string,
  optional: boolean,
  extra: Partial<Extract<PendingChoice, { type: "support" }>> = {},
): boolean {
  const pending: Extract<PendingChoice, { type: "support" }> = {
    type: "support",
    player,
    prompt,
    effect,
    optional,
    ...extra,
  };
  if (supportChoiceOptions(state, pending).length === 0) return false;
  state.pendingChoice = pending;
  return true;
}

function startSupportJob(state: GameState, job: SupportJob): boolean {
  const combat = state.combat;
  if (!combat) return false;
  const text = normalize(job.skill);
  const attacker = findUnit(state, combat.attackerId);
  const defender = findUnit(state, combat.defenderId);
  const attackDef = attacker ? unitDef(state, attacker.unit) : null;
  const player = state.players[job.player];
  const foe = state.players[job.player === 0 ? 1 : 0];

  if (/Magic Emblem/i.test(text) && job.side === "attack") {
    drawCards(state, player, 1);
    return queueSupportChoice(state, job.player, "handRetreat", "Choose 1 card from your hand to send to Retreat.", false);
  }
  if (/Fate Emblem/i.test(text) && job.side === "attack" && attackDef && supportSymbolOk(text, attackDef)) {
    drawCards(state, player, 1);
    return queueSupportChoice(state, job.player, "handTop", "Choose 1 card from your hand to place on top of your Deck.", false);
  }
  if (/Thief Emblem/i.test(text) && job.side === "attack" && foe.deck[0]) {
    log(state, `Revealed ${state.cards[foe.deck[0].cardId].cardName}.`);
    return queueSupportChoice(state, job.player, "millTop", "You may send the revealed card to Retreat.", true);
  }
  if (/Darkness Emblem/i.test(text) && job.side === "attack" && foe.hand.length >= 5) {
    return queueSupportChoice(state, foe.id, "handRetreat", "Choose 1 card from your hand to send to Retreat.", false);
  }
  if (/Flying Emblem Support Choose 1 ally/i.test(text) && job.side === "attack" && attacker) {
    return queueSupportChoice(state, job.player, "allyMove", "You may move 1 ally other than the attacking unit.", true, {
      excludeIds: [attacker.unit.instanceId],
    });
  }
  if (/Tactical Emblem/i.test(text) && job.side === "attack" && attackDef && supportSymbolOk(text, attackDef) && defender) {
    return queueSupportChoice(state, job.player, "enemyMove", "You may move 1 enemy other than the defending unit.", true, {
      excludeIds: [defender.unit.instanceId],
    });
  }
  if (/Dragonkin Emblem/i.test(text) && job.side === "attack" && attackDef && supportSymbolOk(text, attackDef)) {
    return queueSupportChoice(state, job.player, "handBond", "You may place 1 card from your hand in the Bond Area.", true);
  }
  if (/Performance Emblem/i.test(text) && job.side === "attack" && attackDef && supportSymbolOk(text, attackDef)) {
    return queueSupportChoice(state, job.player, "allyUntap", "Choose 1 tapped ally with a Deployment Cost of 2 or less to untap.", false, {
      maxCost: 2,
    });
  }
  if (/Ninjutsu Emblem/i.test(text) && job.side === "attack") {
    return queueSupportChoice(state, job.player, "handRetreat", "You may send 1 card from your hand to Retreat to deploy this support later.", true);
  }
  return false;
}

export function beginSupportResolution(state: GameState): void {
  state.supportQueue = supportJobsFor(state);
  processSupportQueue(state);
}

export function processSupportQueue(state: GameState): void {
  while (state.supportQueue && state.supportQueue.length > 0 && !state.pendingChoice) {
    const job = state.supportQueue.shift()!;
    startSupportJob(state, job);
  }
}

export function applySupportChoice(state: GameState, targetId: string | null): void {
  const pending = state.pendingChoice;
  if (!pending || pending.type !== "support") throw new Error("No support choice is pending.");
  if (targetId == null) {
    if (!pending.optional) throw new Error("This support choice is required.");
    if (pending.effect === "deploySupport" && state.combat) {
      if (pending.side === "defense") state.combat.resistanceResolved = true;
      if (/Ninjutsu/i.test(state.cards[state.combat.attackerSupport.card?.cardId ?? ""]?.supportSkills.join(" ") ?? "")) {
        state.combat.ninjutsuResolved = true;
      }
      if (pending.side === "attack") state.combat.mirageAttackResolved = true;
      if (pending.side === "defense") state.combat.mirageDefenseResolved = true;
    }
    state.pendingChoice = null;
    processSupportQueue(state);
    return;
  }
  const options = supportChoiceOptions(state, pending);
  if (!options.includes(targetId)) throw new Error("That target is not legal.");
  const player = state.players[pending.player];
  const combat = state.combat;
  if (pending.effect === "handRetreat") {
    const index = player.hand.findIndex((card) => card.instanceId === targetId);
    if (index >= 0) player.retreat.push(player.hand.splice(index, 1)[0]);
    const supportCard = combat?.attackerSupport.card;
    if (supportCard && state.cards[supportCard.cardId].supportSkills.some((skill) => /Ninjutsu Emblem/i.test(skill))) {
      combat!.ninjutsuPaid = true;
    }
  }
  if (pending.effect === "handTop") {
    const index = player.hand.findIndex((card) => card.instanceId === targetId);
    if (index >= 0) player.deck.unshift(player.hand.splice(index, 1)[0]);
  }
  if (pending.effect === "handBond") {
    const index = player.hand.findIndex((card) => card.instanceId === targetId);
    if (index >= 0) {
      const card = player.hand.splice(index, 1)[0];
      player.bonds.push({ ...card, faceUp: true });
    }
  }
  if (pending.effect === "allyMove" || pending.effect === "enemyMove") {
    const found = findUnit(state, targetId);
    if (found) skillMoveUnit(state, found.player, found.unit);
  }
  if (pending.effect === "allyUntap") {
    const found = findUnit(state, targetId);
    if (found) found.unit.tapped = false;
  }
  if (pending.effect === "millTop") {
    const foe = state.players[pending.player === 0 ? 1 : 0];
    if (foe.deck[0]?.instanceId === targetId) foe.retreat.push(foe.deck.shift()!);
  }
  if (pending.effect === "deploySupport" && combat) {
    const side = pending.side ?? "attack";
    const owner = state.players[pending.player];
    const support = side === "defense" ? combat.defenderSupport.card : combat.attackerSupport.card;
    if (support && support.instanceId === targetId) {
      const partnerName = state.cards[support.cardId].supportSkills.join(" ").match(/same area as "([^"]+)"/i)?.[1];
      const partner = partnerName ? allUnits(owner).find((ally) => unitNames(state, ally).includes(partnerName) || unitDef(state, ally).name === partnerName) : null;
      const area = partner?.area ?? "front";
      const deployed = {
        instanceId: `u${state.nextInstance++}`,
        stack: [support],
        area,
        tapped: /Ninjutsu/i.test(state.cards[support.cardId].supportSkills.join(" ")),
        isMainCharacter: false,
        deployedViaNinjutsu: /Ninjutsu/i.test(state.cards[support.cardId].supportSkills.join(" ")),
      };
      owner[area].push(deployed);
      resolveAutoSkills(state, "deploy", { unitId: deployed.instanceId, ninjutsu: deployed.deployedViaNinjutsu });
      if (side === "defense") {
        combat.defenderSupport.card = null;
        combat.defenderSupportDeployed = true;
        combat.resistanceResolved = true;
        combat.mirageDefenseResolved = true;
      } else {
        combat.attackerSupport.card = null;
        combat.attackerSupportDeployed = true;
        combat.ninjutsuResolved = true;
        combat.mirageAttackResolved = true;
      }
      owner.support = null;
    }
  }
  state.pendingChoice = null;
  processSupportQueue(state);
}

export function queueEndCombatSupport(state: GameState): boolean {
  const combat = state.combat;
  if (!combat) return false;
  const attacker = findUnit(state, combat.attackerId);
  const defenderGone = !findUnit(state, combat.defenderId);
  if (combat.ninjutsuPaid && !combat.ninjutsuResolved && combat.attackerSupport.card && attacker) {
    return queueSupportChoice(state, attacker.player.id, "deploySupport", "Deploy the Ninjutsu support tapped?", true, { side: "attack" });
  }
  if (defenderGone && !combat.resistanceResolved && combat.defenderSupport.card) {
    const skills = state.cards[combat.defenderSupport.card.cardId].supportSkills.join(" ");
    if (/Resistance Emblem/i.test(skills)) {
      const ownerId = state.players[0].support?.instanceId === combat.defenderSupport.card.instanceId ? 0 : 1;
      return queueSupportChoice(state, ownerId, "deploySupport", "Deploy the Resistance support?", true, { side: "defense" });
    }
  }
  for (const side of ["attack", "defense"] as const) {
    if (side === "attack" && combat.mirageAttackResolved) continue;
    if (side === "defense" && combat.mirageDefenseResolved) continue;
    const support = side === "attack" ? combat.attackerSupport.card : combat.defenderSupport.card;
    if (!support) continue;
    const skills = state.cards[support.cardId].supportSkills.join(" ");
    if (!/Mirage Emblem/i.test(skills)) continue;
    const ownerId = side === "attack" ? attacker?.player.id : findUnit(state, combat.defenderId)?.player.id;
    if (ownerId == null) continue;
    const partnerName = skills.match(/same area as "([^"]+)"/i)?.[1];
    if (partnerName && allUnits(state.players[ownerId]).some((ally) => unitDef(state, ally).name === partnerName || unitNames(state, ally).includes(partnerName))) {
      return queueSupportChoice(state, ownerId, "deploySupport", `Deploy this Mirage support beside ${partnerName}?`, true, { side });
    }
  }
  return false;
}
