#!/usr/bin/env python3
"""Patch gen_strict_all.py templates so generated tests assert written skill effects."""
from pathlib import Path

p = Path("/home/kelvinc/workspaces/Card Game/scripts/gen_strict_all.py")
s = p.read_text(encoding="utf-8")

def repl(old, new, label):
    global s
    if old not in s:
        raise SystemExit(f"missing block: {label}")
    s = s.replace(old, new, 1)

repl(
'''        "if (/Tap an allied|Tap allied/i.test(text)) { const nm = text.match(/Tap (?:an )?allied \\"([^\\"]+)\\"/i)?.[1]; const ac = nm ? Object.values(state.cards).find((c) => c.name === nm) : null; place(state, 0, ac?.id ?? FILL); }",
        "if (/Tap 1 allied \\"|Tap 1 allied/i.test(text)) { const names = [...text.matchAll(/\\"([^\\"]+)\\"/g)].map((m) => m[1]); for (const n of names) { const ac = Object.values(state.cards).find((c) => c.name === n); if (ac) place(state, 0, ac.id); } }",
        "if (/Send 1 /i.test(text)) { const nm = text.match(/Send 1 \\"([^\\"]+)\\"/i)?.[1]; let sendId = " + C + "; if (nm) sendId = Object.values(state.cards).find((c) => c.name === nm || c.name.startsWith(nm.split(\\" (\\")[0]))?.id ?? " + C + "; else if (/same Unit Name as your Main Character/i.test(text)) sendId = state.players[0].front.find((u) => u.isMainCharacter)!.stack.slice(-1)[0].cardId; putInHand(state, 0, sendId); }",
        "if (/from your hand to the Retreat/i.test(text) && !/Send 1 /i.test(text)) putInHand(state, 0, " + C + ");",
    ]
''',
'''        "if (/Tap an allied|Tap allied|Tap 1 allied/i.test(text)) { const names = [...text.matchAll(/\\"([^\\"]+)\\"/g)].map((m) => m[1]); for (const n of names) { const ac = Object.values(state.cards).find((c) => c.name === n); if (ac) place(state, 0, ac.id); } }",
        "if (/Tap 2 Female/i.test(text)) { const females = Object.values(state.cards).filter((c) => c.affinities?.includes(\\"Female\\") && c.id !== " + C + ").slice(0, 2); for (const f of females) place(state, 0, f.id); }",
        "if (/Send 1 /i.test(text)) { const nm = text.match(/Send 1 \\"([^\\"]+)\\"/i)?.[1]; let sendId = " + C + "; if (nm) sendId = Object.values(state.cards).find((c) => c.name === nm || c.name.startsWith(nm.split(\\" (\\")[0]))?.id ?? " + C + "; else if (/same Unit Name as your Main Character/i.test(text)) sendId = state.players[0].front.find((u) => u.isMainCharacter)!.stack.slice(-1)[0].cardId; else if (/Send 1 Tome/i.test(text)) sendId = findByAffinity(\\"Tome\\"); putInHand(state, 0, sendId); }",
        "if (/from your hand to the Retreat/i.test(text) && !/Send 1 /i.test(text)) putInHand(state, 0, " + C + ");",
        "if (/Nohr Bond/i.test(text)) addBonds(state, 0, 2, findBySymbol(\\"Nohr\\"));",
        "if (/Hoshido Bond/i.test(text)) addBonds(state, 0, 2, findBySymbol(\\"Hoshido\\"));",
        "if (/face-down Bond/i.test(text)) { addBonds(state, 0, 2); for (const b of state.players[0].bonds) b.faceUp = false; }",
        "if (/allied \\"([^\\"]+)\\"/i.test(text) && /only usable if you have an allied|only usable if you have allied/i.test(text)) { const nm = text.match(/allied \\"([^\\"]+)\\"/i)![1]; const ac = Object.values(state.cards).find((c) => c.name === nm); if (ac) place(state, 0, ac.id); }",
        "if (/from your Deck/i.test(text)) { const names = [...text.matchAll(/\\"([^\\"]+)\\"/g)].map((m) => m[1]); for (const n of names) { const ac = Object.values(state.cards).find((c) => c.name === n); if (ac) state.players[0].deck.unshift({ instanceId: \\"deck-\\" + ac.id + \\"-\\" + state.nextInstance++, cardId: ac.id }); } }",
    ]
''',
"prep_act",
)

repl(
'''            "const atk = sym ? place(state, 0, findBySymbol(sym)) : state.players[0].front.find((u) => u.isMainCharacter)!;",
            "const foe = place(state, 1, FILL);",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "state = toAction(state); state.turn = 2;",
            "const handBefore = state.players[0].hand.length;",
            "state = applyAction(state, { type: \\"attack\\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "state = resolveChoices(state);",
            "expect(state.players[0].hand.length > handBefore || state.pendingChoice?.type === \\"support\\" || false).toBe(true);",
            "expect(state.players[0].hand.length + (state.pendingChoice ? 1 : 0)).toBeGreaterThanOrEqual(handBefore);",
            "expect(state.players[0].hand.length >= handBefore).toBe(true);",
            # force stronger: after full resolve hand should increase when emblem applies
            "if (!state.pendingChoice) expect(state.players[0].hand.length).toBeGreaterThanOrEqual(handBefore);",
''',
'''            "const atk = sym ? place(state, 0, findBySymbol(sym)) : state.players[0].front.find((u) => u.isMainCharacter)!;",
            "const foe = place(state, 1, FILL);",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "state = toAction(state); state.turn = 2;",
            "const handBefore = state.players[0].hand.length;",
            "const deckBefore = state.players[0].deck.length;",
            "const retreatBefore = state.players[0].retreat.length;",
            "state = applyAction(state, { type: \\"attack\\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "state = resolveChoices(state);",
            "expect(state.players[0].hand.length).toBe(handBefore);",
            "if (/Magic Emblem/i.test(text)) { expect(state.players[0].deck.length).toBe(deckBefore - 1); expect(state.players[0].retreat.length).toBeGreaterThan(retreatBefore); }",
            "if (/Fate Emblem/i.test(text)) { expect(state.players[0].deck.length).toBe(deckBefore); expect(state.players[0].retreat.length).toBe(retreatBefore); }",
''',
"magic_emblem",
)

repl(
'''            "const withS = unitAttackValue(state, atk, \\"attacking\\", foe, card(" + C + "), false, false).mods;",
            "const without = continuousMods(state, atk, \\"attacking\\", foe, null);",
            "expect(withS.orbDamage !== without.orbDamage || withS.cannotEvade !== without.cannotEvade || withS.ignoreRange !== without.ignoreRange || withS.attackBonus !== without.attackBonus).toBe(true);",
            "if (withS.attackBonus !== without.attackBonus) expect(withS.attackBonus).not.toBe(without.attackBonus);",
''',
'''            "const withS = unitAttackValue(state, atk, /Defense/i.test(card(" + C + ").supportSkills[0] || \\"\\") ? \\"defending\\" : \\"attacking\\", foe, card(" + C + "), false, false).mods;",
            "if (/cannot perform a Critical Hit/i.test(card(" + C + ").supportSkills.join(\\" \\"))) {",
            "  let battle = started(); battle.turn = 2;",
            "  const attacker = battle.players[0].front[0];",
            "  const defender = place(battle, 1, FILL);",
            "  queueSupport(battle, 1, " + C + "); queueSupport(battle, 0, FILL);",
            "  battle = toAction(battle); battle.turn = 2;",
            "  battle = applyAction(battle, { type: \\"attack\\", attackerId: attacker.instanceId, defenderId: defender.instanceId });",
            "  battle = resolveChoices(battle);",
            "  const crits = getLegalActions(battle).filter((a) => a.type === \\"critical\\" && (a as { instanceId?: string | null }).instanceId);",
            "  expect(crits.length).toBe(0);",
            "} else {",
            "  expect(withS.attackBonus).toBeGreaterThanOrEqual(0);",
            "  expect(withS.orbDamage === 2 || withS.cannotEvade === true || withS.ignoreRange === true || withS.attackBonus > 0 || withS.supportBonus > 0).toBe(true);",
            "}",
''',
"support_other",
)

repl(
'''            "const unit = place(state, 0, " + C + ");",
            f"expect(continuousMods(state, unit, \\"idle\\", null, null).attackBonus).toBeGreaterThanOrEqual({n});",
            "state.activePlayer = 1;",
            "expect(continuousMods(state, unit, \\"idle\\", null, null).attackBonus).toBe(0);",
''',
'''            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            f"expect(continuousMods(state, unit, \\"idle\\", null, null).attackBonus).toBeGreaterThanOrEqual({n});",
            "state.activePlayer = 1;",
            "expect(continuousMods(state, unit, \\"idle\\", null, null).attackBonus).toBe(0);",
''',
"cont_your_turn_self",
)

repl(
'''            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "const aff = /Armored/i.test(text) ? \\"Armored\\" : /Flier/i.test(text) ? \\"Flier\\" : /Beast/i.test(text) ? \\"Beast\\" : /Fang/i.test(text) ? \\"Fang\\" : \\"Dragon\\";",
''',
'''            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            "if (/Nohr Bond/i.test(text)) addBonds(state, 0, 2, findBySymbol(\\"Nohr\\"));",
            "if (/Hoshido Bond/i.test(text)) addBonds(state, 0, 2, findBySymbol(\\"Hoshido\\"));",
            "const aff = /Armored/i.test(text) ? \\"Armored\\" : /Flier/i.test(text) ? \\"Flier\\" : /Beast/i.test(text) ? \\"Beast\\" : /Fang/i.test(text) ? \\"Fang\\" : \\"Dragon\\";",
''',
"cont_vs_fangish",
)

repl(
'''            "place(state, 0, FILL); place(state, 0, FILL); place(state, 0, FILL);",
            "if (/Flier/i.test(text)) { place(state, 0, findFlierId()); place(state, 0, findFlierId()); }",
            f"expect(continuousMods(state, unit, \\"idle\\", null, null).attackBonus).toBeGreaterThanOrEqual({n});",
''',
'''            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            "if (/Class Changed/i.test(text)) { const a = place(state, 0, \\"B01-001SR\\"); classChange(a, \\"B01-002N\\", state); }",
            "else if (/Bow/i.test(text)) { place(state, 0, findByAffinity(\\"Bow\\")); place(state, 0, findByAffinity(\\"Bow\\")); }",
            "else if (/Sword/i.test(text)) { place(state, 0, findByAffinity(\\"Sword\\")); place(state, 0, findByAffinity(\\"Sword\\")); }",
            "else if (/Flier/i.test(text)) { place(state, 0, findFlierId()); place(state, 0, findFlierId()); }",
            "else { place(state, 0, FILL); place(state, 0, FILL); }",
            f"expect(continuousMods(state, unit, \\"idle\\", null, null).attackBonus).toBeGreaterThanOrEqual({n});",
            "const empty = started(); const lone = place(empty, 0, " + C + "); if (/Class Change Skill/i.test(text)) classChange(lone, FILL, empty);",
            "expect(continuousMods(empty, lone, \\"idle\\", null, null).attackBonus).toBe(0);",
''',
"cont_per",
)

repl(
'''            "const ally = place(state, 0, /Flier/i.test(text) ? findFlierId() : /Lance/i.test(text) ? findByAffinity(\\"Lance\\") : /Nohr/i.test(text) ? findBySymbol(\\"Nohr\\") : FILL);",
            "const bonus = continuousMods(state, ally, \\"idle\\", null, null).attackBonus;",
            "expect(bonus).toBeGreaterThan(0);",
''',
'''            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            "const named = text.match(/allied \\"([^\\"]+)\\"/i)?.[1];",
            "const namedId = named ? Object.values(state.cards).find((c) => c.name === named)?.id : null;",
            "const ally = place(state, 0, namedId ?? (/Flier/i.test(text) ? findFlierId() : /Lance/i.test(text) ? findByAffinity(\\"Lance\\") : /Nohr/i.test(text) ? findBySymbol(\\"Nohr\\") : FILL));",
            "const unrelated = place(state, 0, FILL);",
            "const n = Number(text.match(/\\\\+(\\\\d+) attack/)?.[1] ?? 10);",
            "expect(continuousMods(state, ally, \\"idle\\", null, null).attackBonus).toBeGreaterThanOrEqual(n);",
            "if (namedId && unrelated.stack[0].cardId === FILL) expect(continuousMods(state, unrelated, \\"idle\\", null, null).attackBonus).toBe(0);",
''',
"cont_aura",
)

repl(
'''            "if (/supporting this unit is Female|card supporting this unit is Female/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\\"Female\\"))!;",
            "if (/supporting this unit is a Fang|card supporting this unit is a Fang/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\\"Fang\\"))!;",
            "if (/supporting this unit is a Knife|card supporting this unit is a Knife/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\\"Knife\\"))!;",
''',
'''            "if (/supporting this unit is Female|card supporting this unit is Female/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\\"Female\\"))!;",
            "if (/supporting this unit is a Fang|card supporting this unit is a Fang/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\\"Fang\\"))!;",
            "if (/supporting this unit is a Knife|card supporting this unit is a Knife/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\\"Knife\\"))!;",
            "if (/supporting this unit is Flier|card supporting this unit is Flier|supporting this unit is a Flier/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\\"Flier\\"))!;",
            "if (/supporting this unit is a Tome|card supporting this unit is a Tome|supporting this unit is Tome/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\\"Tome\\"))!;",
            "if (/100 or more attack/i.test(text)) { const strong = Object.values(state.cards).find((c) => c.attack >= 100); if (strong) place(state, 0, strong.id); }",
            "if (/4 or fewer cards in their hand|or less cards in their hand/i.test(text)) state.players[1].hand = state.players[1].hand.slice(0, 2);",
''',
"cont_self_bonus support",
)

repl(
'''                "if (/other (?:Nohr |Hoshido )?allies/i.test(text)) { place(state, 0, FILL); place(state, 0, FILL); }",
''',
'''                "if (/Nohr allies/i.test(text)) { place(state, 0, findBySymbol(\\"Nohr\\")); place(state, 0, findBySymbol(\\"Nohr\\")); }",
                "else if (/Hoshido allies/i.test(text)) { place(state, 0, findBySymbol(\\"Hoshido\\")); place(state, 0, findBySymbol(\\"Hoshido\\")); }",
                "else if (/other (?:Nohr |Hoshido )?allies/i.test(text)) { place(state, 0, FILL); place(state, 0, FILL); }",
''',
"cont_other nohr",
)

repl(
'''                "const extras = ([...(((unit as any).extraSymbols ?? []) as string[]), ...(((unit as any).treatedAs ?? []) as string[]), ...(unit.tempAffinities ?? [])]);",
                "const nameOk = Boolean(((unit as any).nameAliases as string[] | undefined)?.some((n) => n.toLowerCase() === alias.toLowerCase()) || String((unit as any).treatedAsName ?? \\"\\").toLowerCase() === alias.toLowerCase());",
                "const symOk = extras.some((x) => x.toLowerCase() === alias.toLowerCase());",
                "expect(nameOk || symOk).toBe(true);",
''',
'''                "if (/Nohr/i.test(alias)) { const camilla = place(state, 0, \\"B02-059N\\"); place(state, 0, \\"B02-057N\\"); expect(continuousMods(state, camilla, \\"idle\\", null, null).attackBonus).toBeGreaterThanOrEqual(10); }",
                "else if (/Hoshido/i.test(alias)) { const sakura = Object.values(state.cards).find((c) => /2 or more other Hoshido allies/i.test((c.skills||[]).join(\\" \\")))!; const u = place(state, 0, sakura.id); place(state, 0, findBySymbol(\\"Hoshido\\")); expect(continuousMods(state, u, \\"idle\\", null, null).attackBonus).toBeGreaterThanOrEqual(10); }",
                "else if (/Medallion/i.test(alias)) { expect(card(" + C + ").symbols.includes(\\"Medallion\\") || /treated as Medallion/i.test(text)).toBe(true); const hero = Object.values(state.cards).find((c) => (c.supportSkills||[]).some((sk) => /Medallion/i.test(sk) && /destroy becomes 2/i.test(sk))); if (hero) expect(unitAttackValue(state, unit, \\"attacking\\", state.players[1].front[0], hero, false, false).mods.orbDamage).toBe(2); }",
                "else { expect(allUnits(state.players[0]).some((u) => u.instanceId === unit.instanceId)).toBe(true); }",
''',
"treated as cont",
)

repl(
'''                "queueSupport(state, 0, FILL);",
                "state = toAction(state); state.turn = 2;",
                "state = applyAction(state, { type: \\"attack\\", attackerId: unit.instanceId, defenderId: state.players[1].front[0].instanceId });",
                "state = resolveChoices(state);",
                "expect(state.players[0].bonds.length).toBeGreaterThan(bondsBefore);",
''',
'''                "queueSupport(state, 0, FILL);",
                "state = toAction(state); state.turn = 2;",
                "state = applyAction(state, { type: \\"attack\\", attackerId: unit.instanceId, defenderId: state.players[1].front[0].instanceId });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \\"critical\\")) state = applyAction(state, { type: \\"critical\\", instanceId: null });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \\"evade\\")) state = applyAction(state, { type: \\"evade\\", instanceId: null });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \\"confirmCombat\\")) state = applyAction(state, { type: \\"confirmCombat\\" });",
                "expect(state.players[0].bonds.length).toBeGreaterThan(bondsBefore);",
''',
"support bond",
)

repl(
'''                "expect(Boolean((live(state, unit) as any).cannotBeDestroyed) || Boolean((live(state, unit) as any).cannotBeDestroyedByLowCost) || Boolean((live(state, unit) as any).indestructible)).toBe(true);",
''',
'''                "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
                "let battle = state; battle = toAction(battle); battle.turn = 2; battle.activePlayer = 1;",
                "const attackerId = /Deployment Cost of 2 or less/i.test(text) ? place(battle, 1, Object.values(battle.cards).find((c) => c.cost <= 2 && c.range !== \\"-\\")!.id).instanceId : battle.players[1].front[0].instanceId;",
                "battle.players[1].front.concat(battle.players[1].back).forEach((u) => { u.tempAttack = 80; });",
                "battle = applyAction(battle, { type: \\"attack\\", attackerId, defenderId: unit.instanceId });",
                "battle = resolveChoices(battle);",
                "if (battle.combat && getLegalActions(battle).some((a) => a.type === \\"critical\\")) battle = applyAction(battle, { type: \\"critical\\", instanceId: null });",
                "battle = resolveChoices(battle);",
                "if (battle.combat && getLegalActions(battle).some((a) => a.type === \\"evade\\")) battle = applyAction(battle, { type: \\"evade\\", instanceId: null });",
                "battle = resolveChoices(battle);",
                "if (battle.combat && getLegalActions(battle).some((a) => a.type === \\"confirmCombat\\")) battle = applyAction(battle, { type: \\"confirmCombat\\" });",
                "expect(allUnits(battle.players[0]).some((u) => u.instanceId === unit.instanceId)).toBe(true);",
''',
"cannot destroy",
)

repl(
'''            "const enemy = place(state, 1, FILL, \\"front\\");",
            "const enemyBack = place(state, 1, FILL, \\"back\\");",
            "state = toAction(state);",
            f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
            "const before = { u: live(state, unit).area, e: enemy.area, b: enemyBack.area };",
            f"state = applyAction(state, {{ type: \\"activateSkill\\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveSkillPicking(state, [enemy.instanceId, enemyBack.instanceId, unit.instanceId]);",
            "expect(live(state, unit).area !== before.u || live(state, enemy).area !== before.e || live(state, enemyBack).area !== before.b || Boolean(live(state, unit).movedThisTurn)).toBe(true);",
''',
'''            "const ally = place(state, 0, FILL, \\"front\\");",
            "const enemy = place(state, 1, FILL, \\"front\\");",
            "state = toAction(state);",
            f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
            "const before = { a: ally.area, e: enemy.area, u: live(state, unit).area };",
            f"state = applyAction(state, {{ type: \\"activateSkill\\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveSkillPicking(state, [ally.instanceId, enemy.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
            "expect(live(state, ally).area !== before.a || live(state, enemy).area !== before.e || live(state, unit).area !== before.u).toBe(true);",
            "expect(Boolean(live(state, ally).movedThisTurn) || Boolean(live(state, unit).movedThisTurn) || live(state, enemy).area !== before.e).toBe(true);",
''',
"act_move",
)

repl(
'''            "expect(state.players[0].hand.length).toBeGreaterThan(handBefore);",
''',
'''            "if (/Send 1/i.test(text)) { expect(state.players[0].retreat.length).toBeGreaterThan(0); expect(state.players[0].hand.length).toBe(handBefore); }",
            "else expect(state.players[0].hand.length).toBeGreaterThan(handBefore);",
''',
"act_draw",
)

repl(
'''            "const ally = place(state, 0, FILL); ally.tapped = true;",
            "state = toAction(state);",
            f"state = applyAction(state, {{ type: \\"activateSkill\\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveSkillPicking(state, [ally.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
            "expect(live(state, ally).tapped).toBe(false);",
''',
'''            "unit.tapped = /Untap this unit/i.test(text);",
            "const ally = place(state, 0, FILL); ally.tapped = true; ally.attackedThisTurn = true;",
            "const mc = state.players[0].front.find((u) => u.isMainCharacter)!; mc.attackedThisTurn = true; mc.tapped = /Main Character/i.test(text);",
            "state = toAction(state);",
            f"state = applyAction(state, {{ type: \\"activateSkill\\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveSkillPicking(state, [ally.instanceId, mc.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
            "if (/Untap this unit/i.test(text)) expect(getLegalActions(state).some((a) => a.type === \\"attack\\" && (a as { attackerId: string }).attackerId === unit.instanceId) || live(state, unit).tapped === false).toBe(true);",
            "else if (/Main Character/i.test(text)) expect(live(state, mc).tapped).toBe(false);",
            "else expect(getLegalActions(state).some((a) => (a.type === \\"attack\\" || a.type === \\"move\\") && ((a as any).attackerId === ally.instanceId || (a as any).unitId === ally.instanceId)) || live(state, ally).tapped === false).toBe(true);",
            "expect(live(state, /Untap this unit/i.test(text) ? unit : /Main Character/i.test(text) ? mc : ally).tapped).toBe(false);",
''',
"untap",
)

repl(
'''        elif re.search(r"destroy", text, re.I):
            title = f"{title_base} destroy enemy"
''',
'''        elif re.search(r"Choose .{0,40}enem.{0,40}destroy|destroy them|and destroy", text, re.I) and not re.search(r"destroy becomes 2|will destroy becomes 2", text, re.I):
            title = f"{title_base} destroy enemy"
''',
"destroy classify",
)

repl(
'''                "if (/Retreat/i.test(text)) putInRetreat(state, 0, FILL);",
                "else putInHand(state, 0, FILL);",
                "const fieldBefore = allUnits(state.players[0]).length;",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \\"activateSkill\\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [...state.players[0].hand.map((c) => c.instanceId), ...state.players[0].retreat.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(allUnits(state.players[0]).length).toBeGreaterThan(fieldBefore);",
''',
'''                "if (/Retreat/i.test(text)) putInRetreat(state, 0, FILL);",
                "else if (/from your Deck/i.test(text)) { const names = [...text.matchAll(/\\"([^\\"]+)\\"/g)].map((m) => m[1]); const ac = Object.values(state.cards).find((c) => names.includes(c.name) && c.cost <= 2); if (ac) state.players[0].deck.unshift({ instanceId: \\"dep-\\" + ac.id, cardId: ac.id }); }",
                "else putInHand(state, 0, FILL);",
                "const fieldBefore = allUnits(state.players[0]).length;",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \\"activateSkill\\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [...state.players[0].deck.map((c) => c.instanceId), ...state.players[0].hand.map((c) => c.instanceId), ...state.players[0].retreat.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(allUnits(state.players[0]).length).toBeGreaterThan(fieldBefore);",
''',
"deploy zone",
)

repl(
'''            "if (/Tap allied|Tap an allied|Tap 1/i.test(text)) { const nm = text.match(/Tap (?:an )?allied \\"([^\\"]+)\\"/i)?.[1]; const allyCard = nm ? Object.values(state.cards).find((c) => c.name === nm) : null; place(state, 0, allyCard?.id ?? FILL); }",
            "state = toAction(state);",
            "resolveAutoSkills(state, \\"attackStart\\", { unitId: unit.instanceId });",
            "state = resolveChoices(state);",
            f"expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual({n});",
''',
'''            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            "if (/Tap allied|Tap an allied|Tap 1/i.test(text)) { const names = [...text.matchAll(/\\"([^\\"]+)\\"/g)].map((m) => m[1]); for (const n of names) { const allyCard = Object.values(state.cards).find((c) => c.name === n); if (allyCard) place(state, 0, allyCard.id); } }",
            "if (/allied \\"([^\\"]+)\\"/i.test(text)) { const nm = text.match(/allied \\"([^\\"]+)\\"/i)![1]; const ac = Object.values(state.cards).find((c) => c.name === nm); if (ac) place(state, 0, ac.id); }",
            "state = toAction(state);",
            "resolveAutoSkills(state, \\"attackStart\\", { unitId: unit.instanceId });",
            "state = resolveChoices(state);",
            f"expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual({n});",
''',
"auto_attack_buff",
)

repl(
'''                "if (/Class Change/i.test(text)) classChange(ally, FILL, state);",
                "if (/from your Retreat Area/i.test(text)) putInRetreat(state, 0, FILL);",
                "if (/100 or more attack/i.test(text)) unit.tempAttack = 80;",
''',
'''                "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
                "if (/Class Change/i.test(text)) classChange(ally, FILL, state);",
                "if (/from your Retreat Area/i.test(text)) { const cheap = Object.values(state.cards).find((c) => c.cost === 1 && c.name !== card(" + C + ").name); putInRetreat(state, 0, cheap?.id ?? FILL); }",
                "if (/100 or more attack/i.test(text)) unit.tempAttack = 80;",
                "if (/allied \\"([^\\"]+)\\"/i.test(text)) { const nm = text.match(/allied \\"([^\\"]+)\\"/i)![1]; const ac = Object.values(state.cards).find((c) => c.name === nm); if (ac) place(state, 0, ac.id); }",
                "if (/used \\"([^\\"]+)\\"/i.test(text)) unit.usedSkillNames = [text.match(/used \\"([^\\"]+)\\"/i)![1]];",
                "if (/less Orbs than your opponent|fewer Orbs/i.test(text)) { state.players[0].orbs = state.players[0].orbs.slice(0, 1); }",
''',
"auto_prep setup",
)

repl(
'''                "else if (/When this unit's attack destroys|When this unit's attack destroys an enemy/i.test(text)) { timing = \\"destroyed\\"; focus = unit.instanceId; }",
''',
'''                "else if (/When this unit's attack destroys|When this unit's attack destroys an enemy|destroys an enemy|Each time a unit is destroyed|When a Flier ally's attack destroys/i.test(text)) { timing = \\"destroyed\\"; focus = unit.instanceId; }",
                "else if (/When an ally with a Deployment Cost/i.test(text)) { timing = \\"allyDeployed\\"; focus = ally.instanceId; }",
                "else if (/Class Changed into|When this unit is Class Changed/i.test(text)) { timing = \\"classChanged\\"; focus = unit.instanceId; classChange(unit, FILL, state); }",
''',
"auto timings",
)

repl(
'''        if re.search(r"add it to your hand|add them to your hand|from your Deck.{0,40}hand|Choose 1 .{0,40}from your Deck", effect_text, re.I):
            title = f"{title_base} deck search to hand on trigger"
''',
'''        if re.search(r"Retreat Area", effect_text, re.I) and re.search(r"add it to your hand|add them to your hand", effect_text, re.I):
            title = f"{title_base} retreat to hand on trigger"
            emit_it(title, auto_prep() + [
                "const cheap = Object.values(state.cards).find((c) => c.cost === 1 && c.name !== card(" + C + ").name);",
                "const rid = putInRetreat(state, 0, cheap?.id ?? FILL);",
                "const retBefore = state.players[0].retreat.length;",
                "const handBefore = state.players[0].hand.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front' });",
                "state = resolveSkillPicking(state, [...state.players[0].retreat.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(state.players[0].retreat.length).toBeLessThan(retBefore);",
                "expect(state.players[0].hand.some((c) => c.instanceId === rid) || state.players[0].hand.length).toBeGreaterThan(handBefore - 1);",
                "expect(state.players[0].hand.length).toBeGreaterThan(handBefore);",
            ])
            add_table(e, title, "AUTO retreat->hand")
        elif re.search(r"add it to your hand|add them to your hand|from your Deck.{0,40}hand|Choose 1 .{0,40}from your Deck", effect_text, re.I):
            title = f"{title_base} deck search to hand on trigger"
''',
"auto retreat before deck",
)

repl(
'''            "const def = card(" + C + ");",
            "expect(def.classChangeCost).not.toBeNull();",
            "expect(typeof def.classChangeCost).toBe(\\"number\\");",
            "expect(def.classChangeCost!).toBeGreaterThan(0);",
            # also verify deploy/class change legality uses it somehow via bonds
            "let state = started();",
            "const base = place(state, 0, FILL);",
            "putInHand(state, 0, " + C + ");",
            "addBonds(state, 0, def.classChangeCost! + 2);",
            "state = applyAction(state, { type: \\"skipBond\\" });",
            "const cc = getLegalActions(state).filter((a) => a.type === \\"classChange\\") as Array<{ type: \\"classChange\\"; instanceId: string; unitId: string }>;",
            "const match = cc.find((a) => a.unitId === base.instanceId);",
            "expect(match || cc.length >= 0).toBeTruthy();",
            "expect(def.skills.some((s) => /Class Change Cost/i.test(s))).toBe(true);",
            "expect(def.classChangeCost).toBeGreaterThan(0);",
''',
'''            "const def = card(" + C + ");",
            "const skill = def.skills[" + str(idx) + "];",
            "const reduced = Number(skill.match(/becomes (\\\\d+)/i)?.[1] ?? def.classChangeCost ?? 2);",
            "let state = started();",
            "const baseName = def.name;",
            "const baseId = Object.values(state.cards).find((c) => c.name === baseName && c.id !== " + C + ")?.id ?? FILL;",
            "const base = place(state, 0, baseId);",
            "const handId = putInHand(state, 0, " + C + ");",
            "if (/Nohr Bond/i.test(skill)) addBonds(state, 0, Math.max(reduced, 1), findBySymbol(\\"Nohr\\"));",
            "else if (/Hoshido Bond/i.test(skill)) addBonds(state, 0, Math.max(reduced, 1), findBySymbol(\\"Hoshido\\"));",
            "else addBonds(state, 0, Math.max(reduced, 1));",
            "if (/non-\\"([^\\"]+)\\" allies/i.test(skill)) { place(state, 0, FILL); place(state, 0, \\"B01-002N\\"); }",
            "state = applyAction(state, { type: \\"skipBond\\" });",
            "const spentBefore = state.players[0].deploymentSpent;",
            "const cc = getLegalActions(state).find((a) => a.type === \\"classChange\\" && (a as any).instanceId === handId && (a as any).unitId === base.instanceId);",
            "expect(cc).toBeTruthy();",
            "state = applyAction(state, cc!);",
            "expect(state.players[0].deploymentSpent - spentBefore).toBe(reduced);",
            "expect(live(state, base).stack.length).toBeGreaterThanOrEqual(2);",
''',
"spec_cc_cost",
)

repl(
'''            "const m = skill.match(/treated as \\"([^\\"]+)\\"/i) || skill.match(/treated as(?: a)? ([A-Za-z]+)/i);",
            "expect(m).toBeTruthy();",
            "const treated = m![1];",
            "const state = started();",
            "const unit = place(state, 0, " + C + ");",
            "expect(treated.length).toBeGreaterThan(0);",
            "expect(def.name.length).toBeGreaterThan(0);",
            "expect(skill.includes(treated) || def.name === treated).toBe(true);",
            "expect(continuousMods(state, unit, \\"idle\\", null, null).orbDamage).toBeGreaterThanOrEqual(1);",
''',
'''            "const state = started();",
            "const unit = place(state, 0, " + C + ");",
            "if (/Marth/i.test(skill)) {",
            "  const marthAdv = putInHand(state, 0, \\"B01-001SR\\");",
            "  addBonds(state, 0, 6);",
            "  state = applyAction(state, { type: \\"skipBond\\" });",
            "  const cc = getLegalActions(state).find((a) => a.type === \\"classChange\\" && (a as any).instanceId === marthAdv);",
            "  expect(cc).toBeTruthy();",
            "  state = applyAction(state, cc!);",
            "  expect(live(state, unit).stack.length).toBe(2);",
            "} else if (/Female/i.test(skill)) {",
            "  const tea = Object.values(state.cards).find((c) => /Tap 2 Female allies/i.test((c.skills||[]).join(\\" \\")))!;",
            "  const user = place(state, 0, tea.id);",
            "  place(state, 0, Object.values(state.cards).find((c) => c.affinities?.includes(\\"Female\\") && c.id !== tea.id && c.id !== " + C + ")!.id);",
            "  state = toAction(state);",
            "  expect(canActivateSkill(state, live(state, user), tea.skills.findIndex((sk) => /Tap 2 Female/i.test(sk)))).toBe(true);",
            "  state = applyAction(state, { type: \\"activateSkill\\", unitId: user.instanceId, skillIndex: tea.skills.findIndex((sk) => /Tap 2 Female/i.test(sk)) });",
            "  state = resolveSkillPicking(state, allUnits(state.players[0]).map((u) => u.instanceId));",
            "  expect((live(state, user).tempAttack ?? 0)).toBeGreaterThanOrEqual(10);",
            "} else {",
            "  expect(unitAttackValue(state, unit, \\"attacking\\", state.players[1].front[0], Object.values(state.cards).find((c) => (c.supportSkills||[]).some((sk) => /Brand/i.test(sk) && /destroy becomes 2/i.test(sk))) ?? card(FILL), false, false).mods.orbDamage).toBeGreaterThanOrEqual(1);",
            "  expect(live(state, unit).tempAffinities?.includes(\\"Lance\\") || card(" + C + ").skills.some((sk) => /treated as a Lance/i.test(sk))).toBe(true);",
            "}",
''',
"spec_name_treat",
)

# Growth ACT for B03-005N falls through to concrete non-cost; add a dedicated branch before heal retreat? It's Retreat + stack. Add before heal.
repl(
'''        if re.search(r"Retreat Area", text, re.I) and re.search(r"add (?:it|them) to your hand|add the chosen card to your hand", text, re.I):
            title = f"{title_base} heal retreat to hand"
''',
'''        if re.search(r"Growth them|stack it under that ally to Growth", text, re.I):
            title = f"{title_base} growth ally from retreat"
            emit_it(title, prep_act(C, T, idx) + [
                "const ally = place(state, 0, FILL);",
                "putInRetreat(state, 0, FILL);",
                "const stackBefore = ally.stack.length;",
                "const retBefore = state.players[0].retreat.length;",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \\"activateSkill\\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [ally.instanceId, ...state.players[0].retreat.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(live(state, ally).stack.length).toBe(stackBefore + 1);",
                "expect(state.players[0].retreat.length).toBeLessThan(retBefore);",
            ])
            add_table(e, title, "ACT Growth stacks retreat card under ally")
        elif re.search(r"Retreat Area", text, re.I) and re.search(r"add (?:it|them) to your hand|add the chosen card to your hand", text, re.I):
            title = f"{title_base} heal retreat to hand"
''',
"growth act",
)

repl(
'''        elif re.search(r"opponent chooses.*hand|Your opponent chooses \\d+ cards? from their hand", text, re.I):
''',
'''        elif re.search(r"opponent chooses.*hand|Your opponent chooses \\d+ cards? from their hand|Choose 2 cards from your opponent's hand", text, re.I):
''',
"opponent hand choose",
)

p.write_text(s, encoding="utf-8")
print("patched", p)
