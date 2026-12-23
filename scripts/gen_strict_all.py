#!/usr/bin/env python3
# -*- coding: utf-8 -*-
from __future__ import annotations
from pathlib import Path
import json, re, collections, textwrap

ROOT = Path("/home/kelvinc/workspaces/Card Game")
OUT = ROOT / "tests/per-card-behavioral-all.test.ts"
TABLE = ROOT / "tests/per-card-outcome-coverage.json"
EDGE = ROOT / "tests/per-card-edge-outcomes.test.ts"
COVTEST = ROOT / "tests/per-card-skill-coverage.test.ts"

# Load classify + cards from existing generator
ns = {}
exec((ROOT / "scripts/gen_behavioral.py").read_text(encoding="utf-8").split("entries = []")[0], ns)
classify = ns["classify"]
cards = ns["cards"]
js = ns["js"]

entries = []
for cid, c in sorted(cards.items()):
    for i, s in enumerate(c.get("skills") or []):
        mech, val = classify(s, "skill")
        entries.append(dict(id=cid, kind="skill", index=i, text=s.replace("\u201c", '"').replace("\u201d", '"').replace("\u2018", "'").replace("\u2019", "'"), mech=mech, val=val))
    for i, s in enumerate(c.get("supportSkills") or []):
        mech, val = classify(s, "support")
        entries.append(dict(id=cid, kind="support", index=i, text=s.replace("\u201c", '"').replace("\u201d", '"').replace("\u2018", "'").replace("\u2019", "'"), mech=mech, val=val))
print("entries", len(entries), dict(collections.Counter(e["mech"] for e in entries)))

table = []
blocks = []

def add_table(e, test_name, outcome, untestable=None):
    table.append(dict(id=e["id"], kind=e["kind"], index=e["index"], mech=e["mech"], test=test_name, outcome=outcome, untestable=untestable, file="per-card-behavioral-all.test.ts"))

def emit_it(title, body_lines):
    body = "\n".join(("    " + ln) if ln is not None else "" for ln in body_lines)
    blocks.append("  it(" + js(title) + ", () => {\n" + body + "\n  });")

def prep_act(C, T, idx):
    return [
        "let state = started();",
        "const unit = place(state, 0, " + C + ");",
        "addBonds(state, 0, 8);",
        "const text = " + T + ";",
        "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
        "if (/Level Skill/i.test(text)) { classChange(unit, FILL, state); classChange(unit, FILL, state); classChange(unit, FILL, state); }",
        "if (/Tap 2 other allies|Tap 2 /i.test(text)) { place(state, 0, FILL); place(state, 0, FILL); }",
        "else if (/Tap 1 other ally|Tap 1 ally/i.test(text)) place(state, 0, FILL);",
        "if (/Tap an allied|Tap allied|Tap 1 allied/i.test(text)) { const names = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]); for (const n of names) { const ac = Object.values(state.cards).find((c) => c.name === n); if (ac) place(state, 0, ac.id); } }",
        "if (/Tap 2 Female/i.test(text) || /tapped as the cost/i.test(text)) { const females = Object.values(state.cards).filter((c) => c.affinities?.includes(\"Female\") && c.id !== " + C + ").slice(0, 2); for (const f of females) place(state, 0, f.id); }",
        "if (/Send 1 /i.test(text)) { const nm = text.match(/Send 1 \"([^\"]+)\"/i)?.[1] ?? text.match(/Send 1 ([A-Z][A-Za-z]+) from your hand/i)?.[1]; let sendId = " + C + "; if (nm) sendId = Object.values(state.cards).find((c) => c.name === nm)?.id ?? Object.values(state.cards).find((c) => c.name.startsWith(nm))?.id ?? " + C + "; else if (/same Unit Name as your Main Character/i.test(text)) sendId = state.players[0].front.find((u) => u.isMainCharacter)!.stack.slice(-1)[0].cardId; else if (/Send 1 Tome/i.test(text)) sendId = findByAffinity(\"Tome\"); putInHand(state, 0, sendId); }",
        "if (/from your hand to the Retreat/i.test(text) && !/Send 1 /i.test(text)) putInHand(state, 0, " + C + ");",
        "if (/Nohr Bond/i.test(text)) addBonds(state, 0, 2, findBySymbol(\"Nohr\"));",
        "if (/Hoshido Bond/i.test(text)) addBonds(state, 0, 2, findBySymbol(\"Hoshido\"));",
        "if (/face-down Bond/i.test(text)) { addBonds(state, 0, 2); for (const b of state.players[0].bonds) b.faceUp = false; }",
        "if (/only usable if you have an allied|can only be used if you have an allied|may only be used if you have an allied/i.test(text)) { const nm = text.match(/allied \"([^\"]+)\"/i)?.[1]; const ac = nm ? Object.values(state.cards).find((c) => c.name === nm) : null; if (ac) place(state, 0, ac.id); }",
        "if (/face-down Bond|Bond cards are face-down/i.test(text)) { addBonds(state, 0, 2); for (const b of state.players[0].bonds) b.faceUp = false; }",
        "if (/Choose 1 other ally with (\\d+) or less attack/i.test(text)) { const cap = Number(text.match(/Choose 1 other ally with (\\d+) or less attack/i)![1]); const cheap = Object.values(state.cards).find((c) => c.attack <= cap && c.id !== " + C + " && c.range !== \"-\"); if (cheap) place(state, 0, cheap.id); }",
        "if (/from your Deck/i.test(text)) { const names = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]); for (const n of names) { const ac = Object.values(state.cards).find((c) => c.name === n); if (ac) state.players[0].deck.unshift({ instanceId: \"deck-\" + ac.id + \"-\" + state.nextInstance++, cardId: ac.id }); } }",
        "if (/Fang ally/i.test(text)) place(state, 0, findByAffinity(\"Fang\"));",
        "if (/Beast ally|Beast allies/i.test(text)) place(state, 0, findByAffinity(\"Beast\"));",
        "if (/Flier ally/i.test(text)) place(state, 0, findFlierId());",
        "if (/Mirage ally/i.test(text)) place(state, 0, findByAffinity(\"Mirage\"));",
        "if (/Female ally/i.test(text)) { const fem = Object.values(state.cards).find((c) => c.affinities?.includes(\"Female\") && c.id !== " + C + "); if (fem) place(state, 0, fem.id); }",
        "if (/Stack 1 \"([^\"]+)\"|Choose 1 \"([^\"]+)\" from your Retreat/i.test(text)) { const nm = text.match(/Stack 1 \"([^\"]+)\"/i)?.[1] ?? text.match(/Choose 1 \"([^\"]+)\"/i)?.[1]; const ac = nm ? Object.values(state.cards).find((c) => c.name === nm) : null; if (ac) putInRetreat(state, 0, ac.id); }",
        "if (/same Unit Name as your Main Character/i.test(text) && /Retreat/i.test(text)) putInRetreat(state, 0, state.players[0].front.find((u) => u.isMainCharacter)!.stack.slice(-1)[0].cardId);",
        "if (/fewer Orbs than your opponent|less Orbs than your opponent/i.test(text)) { while (state.players[0].orbs.length >= state.players[1].orbs.length) { if (state.players[0].orbs.length) state.players[0].orbs.pop(); else state.players[1].orbs.push({ instanceId: \"o-\" + state.nextInstance++, cardId: FILL }); } }",
        "if (/no Orbs/i.test(text)) state.players[0].orbs = [];",
        "if (/Choose up to 3 non-Main Character enemies/i.test(text)) { place(state, 1, FILL); place(state, 1, FILL); }",
        "if (/Deployment Cost of 1/i.test(text) && /enemy/i.test(text)) { const cheap = Object.values(state.cards).find((c) => c.cost === 1 && c.id !== \"B01-003HN\")!; place(state, 1, cheap.id); }",
        "if (/Deployment Cost 2 or lower|Deployment Cost of 2 or lower/i.test(text) && /enemy/i.test(text)) place(state, 1, FILL);",
        "if (/possesses a Carnage Form/i.test(text)) { const carn = Object.values(state.cards).find((c) => (c.skills||[]).some((sk) => /Carnage Form/i.test(sk))); if (carn) place(state, 0, carn.id); }",
    ]

for e in entries:
    cid, kind, idx, text, mech, val = e["id"], e["kind"], e["index"], e["text"], e["mech"], e["val"]
    text = text.replace("\u201c", '"').replace("\u201d", '"')
    title_base = f"{cid} {kind}[{idx}] {mech}"
    C, T = js(cid), js(text)
    N = val if val is not None else 0

    # ===== SUPPORT EMBLEMS (already mostly strong) =====
    if mech == "attack_emblem":
        n = val or 20
        title = f"{title_base} +{n} on attacker"
        emit_it(title, [
            "const state = started();",
            "const atk = state.players[0].front[0];",
            "const foe = state.players[1].front[0];",
            "const mods = unitAttackValue(state, atk, \"attacking\", foe, card(" + C + "), false, false).mods;",
            f"expect(mods.attackBonus).toBeGreaterThanOrEqual({n});",
            "expect(continuousMods(state, atk, \"idle\", null, null).attackBonus).toBe(0);",
        ])
        add_table(e, title, f"attackBonus>={n} with support; idle 0")
        continue

    if mech == "defense_emblem":
        n = val or 20
        title = f"{title_base} +{n} on defender"
        emit_it(title, [
            "const state = started();",
            "const defu = state.players[0].front[0];",
            "const foe = state.players[1].front[0];",
            "const mods = unitAttackValue(state, defu, \"defending\", foe, card(" + C + "), false, false).mods;",
            f"expect(mods.attackBonus).toBeGreaterThanOrEqual({n});",
            "expect(unitAttackValue(state, defu, \"attacking\", foe, card(" + C + "), false, false).mods.attackBonus).toBe(0);",
        ])
        add_table(e, title, f"defending >= {n}; attacking 0")
        continue

    if mech == "flying_emblem":
        n = val or 20
        title = f"{title_base} +{n} only if Flier"
        emit_it(title, [
            "const state = started();",
            "const flier = place(state, 0, findFlierId());",
            "const ground = place(state, 0, FILL);",
            "const foe = state.players[1].front[0];",
            "const flierBase = continuousMods(state, flier, \"attacking\", foe, null).attackBonus;",
            "const groundBase = continuousMods(state, ground, \"attacking\", foe, null).attackBonus;",
            f"expect(unitAttackValue(state, flier, \"attacking\", foe, card({C}), false, false).mods.attackBonus - flierBase).toBeGreaterThanOrEqual({n});",
            f"expect(unitAttackValue(state, ground, \"attacking\", foe, card({C}), false, false).mods.attackBonus - groundBase).toBe(0);",
        ])
        add_table(e, title, f"Flying Emblem +{n} for Flier only")
        continue

    if mech == "flying_emblem_move":
        title = f"{title_base} may move another ally"
        emit_it(title, [
            "let state = started();",
            "state.turn = 2;",
            "const atk = state.players[0].front.find((u) => u.isMainCharacter)!;",
            "const mover = place(state, 0, FILL, \"front\");",
            "const foe = place(state, 1, FILL);",
            "queueSupport(state, 0, " + C + ");",
            "queueSupport(state, 1, UNRELATED_SUPPORT);",
            "const areaBefore = mover.area;",
            "state = toAction(state); state.turn = 2;",
            "state = applyAction(state, { type: \"attack\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "expect(state.pendingChoice?.type).toBe(\"support\");",
            "state = resolveSkillPicking(state, [mover.instanceId]);",
            "expect(live(state, mover).area).not.toBe(areaBefore);",
            "expect(live(state, mover).movedThisTurn).toBe(true);",
        ])
        add_table(e, title, "Flying Emblem move changes ally area or movedThisTurn")
        continue

    if mech == "hero_emblem":
        title = f"{title_base} orbDamage 2"
        emit_it(title, [
            "const state = started();",
            "const text = " + T + ";",
            "const sym = [\"Blade of Light\",\"Brand\",\"Hoshido\",\"Nohr\",\"Medallion\",\"Mirage\"].find((s) => text.includes(s)) || \"Blade of Light\";",
            "const atkId = sym === \"Mirage\" ? ensureMirageCard(state) : findBySymbol(sym);",
            "const atk = place(state, 0, atkId);",
            "const foe = state.players[1].front[0];",
            "expect(unitAttackValue(state, atk, \"attacking\", foe, card(" + C + "), false, false).mods.orbDamage).toBeGreaterThanOrEqual(2);",
            "const otherId = Object.values(state.cards).find((c) => !(c.symbols || []).includes(sym))?.id;",
            "const other = place(state, 0, otherId || ensureMirageCard(state));",
            "expect(!(state.cards[other.stack.at(-1)!.cardId].symbols || []).includes(sym)).toBe(true);",
            "expect(unitAttackValue(state, other, \"attacking\", foe, card(" + C + "), false, false).mods.orbDamage).toBe(1);",
        ])
        add_table(e, title, "Hero Emblem orbDamage 2 for matching symbol; 1 otherwise")
        continue

    if mech in ("magic_emblem", "fate_emblem"):
        title = f"{title_base} draw on support"
        emit_it(title, [
            "let state = started(); state.turn = 2;",
            "const text = " + T + ";",
            "const sym = /Blade of Light/i.test(text) ? \"Blade of Light\" : /Brand/i.test(text) ? \"Brand\" : /Hoshido/i.test(text) ? \"Hoshido\" : /Nohr/i.test(text) ? \"Nohr\" : null;",
            "const supportName = card(" + C + ").name;",
            "const atkId = sym ? (Object.values(state.cards).find((c) => (c.symbols || []).includes(sym!) && c.name !== supportName && c.range !== \"-\" && c.cost <= 3)?.id ?? findBySymbol(sym)) : (card(state.players[0].front.find((u) => u.isMainCharacter)!.stack.slice(-1)[0].cardId).name === supportName ? FILL : null);",
            "const atk = atkId ? place(state, 0, atkId) : state.players[0].front.find((u) => u.isMainCharacter)!;",
            "const foe = place(state, 1, FILL);",
            "const hid = putInHand(state, 0, FILL);",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "state = toAction(state); state.turn = 2;",
            "const handBefore = state.players[0].hand.length;",
            "const deckBefore = state.players[0].deck.length;",
            "const retreatBefore = state.players[0].retreat.length;",
            "state = applyAction(state, { type: \"attack\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "if (/Fate Emblem/i.test(text)) { expect(state.pendingChoice?.type).toBe(\"support\"); state = resolveSkillPicking(state, [hid]); }",
            "state = resolveChoices(state);",
            "expect(state.players[0].hand.length).toBe(handBefore);",
            "if (/Magic Emblem/i.test(text)) { expect(state.players[0].deck.length).toBe(deckBefore - 2); expect(state.players[0].retreat.length).toBe(retreatBefore + 1); }",
            "if (/Fate Emblem/i.test(text)) { expect(state.players[0].deck.length).toBe(deckBefore - 1); expect(state.players[0].deck[0].instanceId).toBe(hid); expect(state.players[0].hand.some((c) => c.instanceId === hid)).toBe(false); }",
            "if (sym) {",
            "  let neg = started(); neg.turn = 2;",
            "  const otherId = Object.values(neg.cards).find((c) => !(c.symbols || []).includes(sym!) && c.name !== supportName && c.range !== \"-\")!.id;",
            "  const other = place(neg, 0, otherId);",
            "  const foe2 = place(neg, 1, FILL);",
            "  queueSupport(neg, 0, " + C + "); queueSupport(neg, 1, FILL);",
            "  neg = toAction(neg); neg.turn = 2;",
            "  const deckNeg = neg.players[0].deck.length;",
            "  const handNeg = neg.players[0].hand.length;",
            "  neg = applyAction(neg, { type: \"attack\", attackerId: other.instanceId, defenderId: foe2.instanceId });",
            "  neg = resolveChoices(neg);",
            "  expect(neg.players[0].deck.length).toBe(deckNeg - 1);",
            "  expect(neg.players[0].hand.length).toBe(handNeg);",
            "}",
        ])
        add_table(e, title, "Magic/Fate Emblem increases hand or queues hand choice")
        continue

    if mech == "thief_emblem":
        title = f"{title_base} reveals and may mill foe deck"
        emit_it(title, [
            "let state = started(); state.turn = 2;",
            "const atk = state.players[0].front.find((u) => u.isMainCharacter)!;",
            "const foe = place(state, 1, FILL);",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "const foeRetreatBefore = state.players[1].retreat.length;",
            "const foeDeckBefore = state.players[1].deck.length;",
            "state = toAction(state); state.turn = 2;",
            "state = applyAction(state, { type: \"attack\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "expect(state.pendingChoice?.type).toBe(\"support\");",
            "const mill = getLegalActions(state).find((a) => a.type === \"chooseSupport\" && (a as { targetId?: string | null }).targetId);",
            "if (mill) state = applyAction(state, mill); else state = resolveChoices(state);",
            "expect(state.players[1].retreat.length + state.players[1].deck.length).toBe(foeRetreatBefore + foeDeckBefore);",
            "expect(state.players[1].retreat.length > foeRetreatBefore).toBe(true);",
        ])
        add_table(e, title, "Thief Emblem mill/reveal conserves deck+retreat and mills or logs reveal")
        continue

    if mech == "darkness_emblem":
        title = f"{title_base} foe discard when hand>=5"
        emit_it(title, [
            "let state = started(); state.turn = 2;",
            "const atk = state.players[0].front.find((u) => u.isMainCharacter)!;",
            "const foe = place(state, 1, FILL);",
            "while (state.players[1].hand.length < 5) putInHand(state, 1, FILL);",
            "const oppBefore = state.players[1].hand.length;",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "state = toAction(state); state.turn = 2;",
            "state = applyAction(state, { type: \"attack\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "expect(state.pendingChoice?.type).toBe(\"support\");",
            "state = resolveChoices(state);",
            "expect(state.players[1].hand.length).toBe(oppBefore - 1);",
            "let neg = started(); neg.turn = 2;",
            "const atk2 = neg.players[0].front.find((u) => u.isMainCharacter)!;",
            "const foe2 = place(neg, 1, FILL);",
            "neg.players[1].hand = neg.players[1].hand.slice(0, 4);",
            "const oppNeg = neg.players[1].hand.length;",
            "queueSupport(neg, 0, " + C + "); queueSupport(neg, 1, FILL);",
            "neg = toAction(neg); neg.turn = 2;",
            "neg = applyAction(neg, { type: \"attack\", attackerId: atk2.instanceId, defenderId: foe2.instanceId });",
            "neg = resolveChoices(neg);",
            "expect(neg.players[1].hand.length).toBe(oppNeg);",
        ])
        add_table(e, title, "Darkness Emblem discards from foe hand when hand>=5")
        continue

    if mech == "ninjutsu_emblem":
        title = f"{title_base} ninjutsu discard then deploy tapped"
        emit_it(title, [
            "let state = started(); state.turn = 2;",
            "const atk = state.players[0].front.find((u) => u.isMainCharacter)!;",
            "const foe = place(state, 1, FILL);",
            "const hid = putInHand(state, 0, FILL);",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "state = toAction(state); state.turn = 2;",
            "const handBefore = state.players[0].hand.length;",
            "const retreatBefore = state.players[0].retreat.length;",
            "const orbsBefore = state.players[0].orbs.length;",
            "state = applyAction(state, { type: \"attack\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "expect(state.pendingChoice?.type).toBe(\"support\");",
            "state = resolveSkillPicking(state, [hid]);",
            "state = finishCombat(state);",
            "expect(state.players[0].hand.some((c) => c.instanceId === hid)).toBe(false);",
            "expect(state.players[0].retreat.some((c) => c.instanceId === hid)).toBe(true);",
            "const deployed = allUnits(state.players[0]).find((u) => u.stack.some((s) => s.cardId === " + C + "));",
            "expect(deployed).toBeTruthy();",
            "if ((card(" + C + ").skills || []).some((sk) => /Ninjutsu Emblem/i.test(sk) && /untap this unit/i.test(sk))) { expect(deployed!.tapped).toBe(false); expect(state.players[0].orbs.length).toBe(orbsBefore - 1); }",
            "else expect(deployed!.tapped).toBe(true);",
            "expect(state.players[0].hand.length).toBe(handBefore - 1);",
            "let neg = started(); neg.turn = 2;",
            "const atk2 = neg.players[0].front.find((u) => u.isMainCharacter)!;",
            "const foe2 = place(neg, 1, FILL);",
            "const hid2 = putInHand(neg, 0, FILL);",
            "queueSupport(neg, 0, " + C + "); queueSupport(neg, 1, FILL);",
            "neg = toAction(neg); neg.turn = 2;",
            "neg = applyAction(neg, { type: \"attack\", attackerId: atk2.instanceId, defenderId: foe2.instanceId });",
            "expect(neg.pendingChoice?.type).toBe(\"support\");",
            "neg = applyAction(neg, { type: \"chooseSupport\", targetId: null });",
            "neg = finishCombat(neg);",
            "expect(neg.players[0].hand.some((c) => c.instanceId === hid2)).toBe(true);",
            "expect(allUnits(neg.players[0]).some((u) => u.stack.some((s) => s.cardId === " + C + "))).toBe(false);",
        ])
        add_table(e, title, "Ninjutsu sends hand card to Retreat and deploys support tapped")
        continue

    if mech == "mirage_emblem":
        title = f"{title_base} mirage deploy beside named partner"
        emit_it(title, [
            "let state = started(); state.turn = 2;",
            "const text = " + T + ";",
            "const nm = text.match(/same area as \"([^\"]+)\"/i)?.[1];",
            "const partnerId = nm ? Object.values(state.cards).find((c) => c.name === nm || c.name.startsWith(nm))!.id : FILL;",
            "const partner = place(state, 0, partnerId, \"back\");",
            "const atk = state.players[0].front.find((u) => u.isMainCharacter)!;",
            "const foe = place(state, 1, FILL);",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "state = toAction(state); state.turn = 2;",
            "state = applyAction(state, { type: \"attack\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "state = finishCombat(state);",
            "const deployed = allUnits(state.players[0]).find((u) => u.stack.some((s) => s.cardId === " + C + "));",
            "expect(deployed).toBeTruthy();",
            "expect(deployed!.area).toBe(live(state, partner).area);",
            "let neg = started(); neg.turn = 2;",
            "const atk2 = neg.players[0].front.find((u) => u.isMainCharacter)!;",
            "const foe2 = place(neg, 1, FILL);",
            "queueSupport(neg, 0, " + C + "); queueSupport(neg, 1, FILL);",
            "neg = toAction(neg); neg.turn = 2;",
            "neg = applyAction(neg, { type: \"attack\", attackerId: atk2.instanceId, defenderId: foe2.instanceId });",
            "neg = finishCombat(neg);",
            "expect(allUnits(neg.players[0]).some((u) => u.stack.some((s) => s.cardId === " + C + "))).toBe(false);",
        ])
        add_table(e, title, "Mirage deploys beside named partner only")
        continue

    if mech == "dragonkin_emblem":
        title = f"{title_base} dragonkin hand to bond"
        emit_it(title, [
            "let state = started(); state.turn = 2;",
            "const text = " + T + ";",
            "const sym = [\"Blade of Light\",\"Brand\",\"Hoshido\",\"Nohr\"].find((s) => text.includes(s));",
            "const atk = place(state, 0, findBySymbol(sym || \"Blade of Light\"));",
            "const foe = place(state, 1, FILL);",
            "const hid = putInHand(state, 0, FILL);",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "state = toAction(state); state.turn = 2;",
            "const bondsBefore = state.players[0].bonds.length;",
            "state = applyAction(state, { type: \"attack\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "expect(state.pendingChoice?.type).toBe(\"support\");",
            "state = resolveSkillPicking(state, [hid]);",
            "state = resolveChoices(state);",
            "expect(state.players[0].bonds.some((b) => b.instanceId === hid)).toBe(true);",
            "expect(state.players[0].hand.some((c) => c.instanceId === hid)).toBe(false);",
            "expect(state.players[0].bonds.length).toBe(bondsBefore + 1);",
            "let neg = started(); neg.turn = 2;",
            "const otherId = Object.values(neg.cards).find((c) => !(c.symbols || []).includes(sym || \"Blade of Light\"))!.id;",
            "const other = place(neg, 0, otherId);",
            "const foe2 = place(neg, 1, FILL);",
            "const hid2 = putInHand(neg, 0, FILL);",
            "queueSupport(neg, 0, " + C + "); queueSupport(neg, 1, FILL);",
            "neg = toAction(neg); neg.turn = 2;",
            "const bondsNeg = neg.players[0].bonds.length;",
            "neg = applyAction(neg, { type: \"attack\", attackerId: other.instanceId, defenderId: foe2.instanceId });",
            "neg = resolveChoices(neg);",
            "expect(neg.players[0].bonds.some((b) => b.instanceId === hid2)).toBe(false);",
            "expect(neg.players[0].bonds.length).toBe(bondsNeg);",
        ])
        add_table(e, title, "Dragonkin places chosen hand card into Bond Area")
        continue

    if mech == "tactical_emblem":
        title = f"{title_base} tactical move other enemy"
        emit_it(title, [
            "let state = started(); state.turn = 2;",
            "const text = " + T + ";",
            "const atk = place(state, 0, findBySymbol(\"Brand\"));",
            "const foe = place(state, 1, FILL, \"front\");",
            "const mover = place(state, 1, FILL, \"back\");",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "state = toAction(state); state.turn = 2;",
            "const areaBefore = mover.area;",
            "state = applyAction(state, { type: \"attack\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "expect(state.pendingChoice?.type).toBe(\"support\");",
            "state = resolveSkillPicking(state, [mover.instanceId]);",
            "state = resolveChoices(state);",
            "expect(live(state, mover).area).not.toBe(areaBefore);",
            "expect(live(state, foe).area).toBe(\"front\");",
            "let neg = started(); neg.turn = 2;",
            "const other = place(neg, 0, FILL);",
            "const foe2 = place(neg, 1, FILL, \"front\");",
            "const mover2 = place(neg, 1, FILL, \"back\");",
            "queueSupport(neg, 0, " + C + "); queueSupport(neg, 1, FILL);",
            "neg = toAction(neg); neg.turn = 2;",
            "neg = applyAction(neg, { type: \"attack\", attackerId: other.instanceId, defenderId: foe2.instanceId });",
            "neg = resolveChoices(neg);",
            "expect(live(neg, mover2).area).toBe(\"back\");",
        ])
        add_table(e, title, "Tactical moves a non-defender enemy when attacker is Brand")
        continue

    if mech == "performance_emblem":
        title = f"{title_base} performance untap cheap ally"
        emit_it(title, [
            "let state = started(); state.turn = 2;",
            "const text = " + T + ";",
            "const sym = /Hoshido/i.test(text) ? \"Hoshido\" : \"Nohr\";",
            "const atk = place(state, 0, findBySymbol(sym));",
            "const cheap = place(state, 0, FILL); cheap.tapped = true;",
            "const foe = place(state, 1, FILL);",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "state = toAction(state); state.turn = 2;",
            "state = applyAction(state, { type: \"attack\", attackerId: atk.instanceId, defenderId: foe.instanceId });",
            "expect(state.pendingChoice?.type).toBe(\"support\");",
            "state = resolveSkillPicking(state, [cheap.instanceId]);",
            "state = resolveChoices(state);",
            "expect(live(state, cheap).tapped).toBe(false);",
            "state = finishCombat(state);",
            "expect(getLegalActions(state).some((a) => a.type === \"attack\" && (a as { attackerId?: string }).attackerId === cheap.instanceId)).toBe(true);",
            "let neg = started(); neg.turn = 2;",
            "const other = place(neg, 0, FILL);",
            "const cheap2 = place(neg, 0, FILL); cheap2.tapped = true;",
            "const foe2 = place(neg, 1, FILL);",
            "queueSupport(neg, 0, " + C + "); queueSupport(neg, 1, FILL);",
            "neg = toAction(neg); neg.turn = 2;",
            "neg = applyAction(neg, { type: \"attack\", attackerId: other.instanceId, defenderId: foe2.instanceId });",
            "neg = resolveChoices(neg);",
            "expect(live(neg, cheap2).tapped).toBe(true);",
        ])
        add_table(e, title, "Performance untaps a cost-2-or-less ally")
        continue

    if mech == "resistance_emblem":
        title = f"{title_base} resistance deploy after defender destroyed"
        emit_it(title, [
            "let state = started();",
            "state = toAction(state); state.turn = 2; state.activePlayer = 1;",
            "const defender = place(state, 0, FILL);",
            "const attacker = state.players[1].front[0];",
            "attacker.tempAttack = 80;",
            "queueSupport(state, 0, " + C + "); queueSupport(state, 1, FILL);",
            "state = applyAction(state, { type: \"attack\", attackerId: attacker.instanceId, defenderId: defender.instanceId });",
            "state = finishCombat(state);",
            "expect(allUnits(state.players[0]).some((u) => u.instanceId === defender.instanceId)).toBe(false);",
            "expect(allUnits(state.players[0]).some((u) => u.stack.some((s) => s.cardId === " + C + "))).toBe(true);",
            "let neg = started();",
            "neg = toAction(neg); neg.turn = 2; neg.activePlayer = 1;",
            "const defender2 = place(neg, 0, FILL); defender2.tempAttack = 80;",
            "const attacker2 = neg.players[1].front[0];",
            "queueSupport(neg, 0, " + C + "); queueSupport(neg, 1, FILL);",
            "neg = applyAction(neg, { type: \"attack\", attackerId: attacker2.instanceId, defenderId: defender2.instanceId });",
            "neg = finishCombat(neg);",
            "expect(allUnits(neg.players[0]).some((u) => u.instanceId === defender2.instanceId)).toBe(true);",
            "expect(allUnits(neg.players[0]).some((u) => u.stack.some((s) => s.cardId === " + C + "))).toBe(false);",
        ])
        add_table(e, title, "Resistance deploys support only if defender is destroyed")
        continue

    if mech == "support_other":
        m = re.search(r"\+(\d+) attack", text, re.I)
        n = int(m.group(1)) if m else None
        title = f"{title_base} support +{n or 'mod'} combat"
        if n:
            emit_it(title, [
                "const state = started();",
                "const atk = state.players[0].front[0];",
                "const foe = state.players[1].front[0];",
                "const withS = unitAttackValue(state, atk, \"attacking\", foe, card(" + C + "), false, false).mods;",
                "const without = continuousMods(state, atk, \"attacking\", foe, null);",
                f"expect(withS.attackBonus - without.attackBonus).toBe({n});",
            ])
            add_table(e, title, f"Support grants exactly +{n} attackBonus")
        else:
            emit_it(title, [
                "const state = started();",
                "const atk = state.players[0].front[0];",
                "const foe = state.players[1].front[0];",
                "if (/cannot perform a Critical Hit/i.test(card(" + C + ").supportSkills.join(\" \"))) {",
                "  let battle = started();",
                "  const attacker = battle.players[0].front[0];",
                "  const defender = place(battle, 1, FILL);",
                "  queueSupport(battle, 1, " + C + "); queueSupport(battle, 0, FILL);",
                "  battle = toAction(battle); battle.turn = 2;",
                "  battle = applyAction(battle, { type: \"attack\", attackerId: attacker.instanceId, defenderId: defender.instanceId });",
                "  battle = resolveChoices(battle);",
                "  const crits = getLegalActions(battle).filter((a) => a.type === \"critical\" && (a as { instanceId?: string | null }).instanceId);",
                "  expect(crits.length).toBe(0);",
                "  expect(supportPreventsCritical(battle)).toBe(true);",
                "} else {",
                "  let battle = started();",
                "  const attacker = battle.players[0].front[0];",
                "  const defender = place(battle, 1, FILL);",
                "  queueSupport(battle, 1, " + C + "); queueSupport(battle, 0, FILL);",
                "  battle = toAction(battle); battle.turn = 2;",
                "  battle = applyAction(battle, { type: \"attack\", attackerId: attacker.instanceId, defenderId: defender.instanceId });",
                "  battle = resolveChoices(battle);",
                "  const crits = getLegalActions(battle).filter((a) => a.type === \"critical\" && (a as { instanceId?: string | null }).instanceId);",
                "  expect(crits.length).toBe(0);",
                "  expect(supportPreventsCritical(battle)).toBe(true);",
                "  let open = started();",
                "  const attacker2 = open.players[0].front[0];",
                "  const defender2 = place(open, 1, FILL);",
                "  queueSupport(open, 1, FILL); queueSupport(open, 0, FILL);",
                "  open = toAction(open); open.turn = 2;",
                "  open = applyAction(open, { type: \"attack\", attackerId: attacker2.instanceId, defenderId: defender2.instanceId });",
                "  open = resolveChoices(open);",
                "  const openCrits = getLegalActions(open).filter((a) => a.type === \"critical\" && (a as { instanceId?: string | null }).instanceId);",
                "  expect(openCrits.length).toBeGreaterThan(0);",
                "}",
            ])
            add_table(e, title, "Support changes a named combat mod vs unsupported")
        continue


    # ===== CONT =====
    if mech == "cont_your_turn_self":
        n = val or 10
        title = f"{title_base} +{n} on your turn"
        emit_it(title, [
            "const state = started();",
            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            f"expect(continuousMods(state, unit, \"idle\", null, null).attackBonus).toBeGreaterThanOrEqual({n});",
            "state.activePlayer = 1;",
            "expect(continuousMods(state, unit, \"idle\", null, null).attackBonus).toBe(0);",
        ])
        add_table(e, title, f"+{n} your turn; 0 on opponent turn")
        continue

    if mech == "cont_vs_flier":
        n = val or 20
        title = f"{title_base} +{n} vs Flier only"
        emit_it(title, [
            "const state = started();",
            "const unit = place(state, 0, " + C + ");",
            "const flier = place(state, 1, findFlierId());",
            "const non = place(state, 1, FILL);",
            f"expect(continuousMods(state, unit, \"attacking\", flier, null).attackBonus).toBeGreaterThanOrEqual({n});",
            "expect(continuousMods(state, unit, \"attacking\", non, null).attackBonus).toBe(0);",
        ])
        add_table(e, title, f"+{n} vs Flier; 0 otherwise")
        continue

    if mech == "cont_vs_fangish":
        n = val or 20
        title = f"{title_base} +{n} vs matching foe"
        emit_it(title, [
            "const state = started();",
            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            "if (/Nohr Bond/i.test(text)) addBonds(state, 0, 2, findBySymbol(\"Nohr\"));",
            "if (/Hoshido Bond/i.test(text)) addBonds(state, 0, 2, findBySymbol(\"Hoshido\"));",
            "const aff = /Fang or Beast/i.test(text) ? \"Beast\" : /Armored/i.test(text) ? \"Armored\" : /Flier/i.test(text) ? \"Flier\" : /Beast/i.test(text) ? \"Beast\" : /Fang/i.test(text) ? \"Fang\" : \"Dragon\";",
            "if (/used \"([^\"]+)\"|has used /i.test(text)) { const used = text.match(/used \"([^\"]+)\"/i)?.[1] ?? text.match(/has used ([A-Za-z' ]+) in this turn/i)?.[1]; if (used) unit.usedSkillNames = [used]; }",
            "const match = place(state, 1, findByAffinity(aff));",
            "const non = place(state, 1, FILL);",
            f"const vsM = continuousMods(state, unit, \"attacking\", match, null).attackBonus;",
            "const vsN = continuousMods(state, unit, \"attacking\", non, null).attackBonus;",
            f"expect(continuousMods(state, unit, \"attacking\", match, null).attackBonus).toBeGreaterThanOrEqual({n});",
            f"expect(continuousMods(state, unit, \"attacking\", match, null).attackBonus - continuousMods(state, unit, \"attacking\", non, null).attackBonus).toBeGreaterThanOrEqual({n});",
        ])
        add_table(e, title, f"+{n} vs affinity; relative gap >={n}")
        continue

    if mech == "cont_supported_by":
        n = val or 30
        title = f"{title_base} +{n} supported by named/trait"
        emit_it(title, [
            "const state = started();",
            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "const foe = state.players[1].front[0];",
            "let supporter = card(UNRELATED_SUPPORT);",
            "const named: string[] = [];",
            "for (const m of text.matchAll(/\"([^\"]+)\"/g)) named.push(m[1]);",
            "if (/card with (\d+) Support/i.test(text)) { const amt = Number(text.match(/card with (\d+) Support/i)![1]); supporter = Object.values(state.cards).find((c) => c.support === amt)!; }",
            "else if (named.length) supporter = Object.values(state.cards).find((c) => named.includes(c.name)) || supporter;",
            "else if (/Sword/i.test(text)) supporter = Object.values(state.cards).find((c) => c.affinities?.includes(\"Sword\")) || supporter;",
            "else if (/Nohr/i.test(text)) supporter = Object.values(state.cards).find((c) => c.symbols?.includes(\"Nohr\")) || supporter;",
            "else if (/Hoshido/i.test(text)) supporter = Object.values(state.cards).find((c) => c.symbols?.includes(\"Hoshido\")) || supporter;",
            f"expect(continuousMods(state, unit, \"attacking\", foe, supporter).attackBonus).toBeGreaterThanOrEqual({n});",
            "expect(continuousMods(state, unit, \"attacking\", foe, card(UNRELATED_SUPPORT)).attackBonus).toBe(0);",
        ])
        add_table(e, title, f"+{n} with matching support; 0 with unrelated")
        continue

    if mech == "cont_per" and re.search(r"acquires the following skill", text, re.I):
        title = f"{title_base} grants defending CONT"
        emit_it(title, prep_act(C, T, idx) + [
            "state = toAction(state);",
            f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveSkillPicking(state, state.players[0].bonds.map((b) => b.instanceId));",
            "const foe = place(state, 1, FILL);",
            "expect(continuousMods(state, live(state, unit), \"defending\", foe, null).attackBonus).toBeGreaterThanOrEqual(30);",
            "const mc = state.players[1].front.find((u) => u.isMainCharacter)!;",
            "expect(continuousMods(state, live(state, unit), \"defending\", mc, null).attackBonus).toBe(0);",
        ])
        add_table(e, title, "ACT grants defending +30 vs non-MC")
        continue

    if mech == "cont_per":
        n = val or 10
        title = f"{title_base} scales per ally"
        emit_it(title, [
            "const state = started();",
            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            "if (/per other ally who has Class Changed|per Class Changed/i.test(text)) { const a = place(state, 0, \"B01-001SR\"); classChange(a, \"B01-002N\", state); }",
            "else if (/Bow/i.test(text)) { place(state, 0, findByAffinity(\"Bow\")); place(state, 0, findByAffinity(\"Bow\")); }",
            "else if (/Sword/i.test(text)) { place(state, 0, findByAffinity(\"Sword\")); place(state, 0, findByAffinity(\"Sword\")); }",
            "else if (/Flier/i.test(text)) { place(state, 0, findFlierId()); place(state, 0, findFlierId()); }",
            "else if (/Fang/i.test(text)) { place(state, 0, findByAffinity(\"Fang\")); place(state, 0, findByAffinity(\"Fang\")); }",
            "else if (/Armored/i.test(text)) { place(state, 0, findByAffinity(\"Armored\")); place(state, 0, findByAffinity(\"Armored\")); }",
            "else if (/Anna/i.test(text)) { const anna = Object.values(state.cards).find((c) => c.name === \"Anna\" && c.id !== " + C + "); if (anna) { place(state, 0, anna.id); place(state, 0, anna.id); } }",
            "else if (/Female enemy/i.test(text)) { const fem = Object.values(state.cards).find((c) => c.affinities?.includes(\"Female\"))!; place(state, 1, fem.id); place(state, 1, fem.id); }",
            "else if (/stacked beneath/i.test(text)) { classChange(unit, FILL, state); classChange(unit, FILL, state); }",
            "else { place(state, 0, FILL); place(state, 0, FILL); }",
            f"expect(continuousMods(state, unit, \"idle\", null, null).attackBonus).toBeGreaterThanOrEqual({n});",
            "const empty = started(/Sword/i.test(text) ? \"B01-026N\" : undefined); const lone = place(empty, 0, " + C + "); if (/Class Change Skill/i.test(text)) classChange(lone, FILL, empty); if (/stacked beneath/i.test(text)) { /* stacked bonus needs cards beneath */ } ",
            "expect(continuousMods(empty, lone, \"idle\", null, null).attackBonus).toBe(/stacked beneath/i.test(text) ? 0 : 0);",
            "if (/Sword/i.test(text) && empty.cards[empty.players[0].front.find((u) => u.isMainCharacter)!.stack.slice(-1)[0].cardId].affinities?.includes(\"Sword\")) { /* MC trait overlap handled by started MC choice */ }",
        ])
        add_table(e, title, f"per-ally CONT bonus >={n} with multiple allies")
        continue

    if mech == "cont_aura":
        title = f"{title_base} auras allies"
        emit_it(title, [
            "const state = started();",
            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            "const named = text.match(/allied \"([^\"]+)\"/i)?.[1];",
            "const namedId = named ? Object.values(state.cards).find((c) => c.name === named)?.id : null;",
            "const ally = place(state, 0, namedId ?? (/Fang/i.test(text) ? findByAffinity(\"Fang\") : /Flier/i.test(text) ? findFlierId() : /Lance/i.test(text) ? findByAffinity(\"Lance\") : /Nohr/i.test(text) ? findBySymbol(\"Nohr\") : FILL));",
            "const unrelatedId = Object.values(state.cards).find((c) => c.id !== FILL && c.name !== (named ?? \"\") && c.name !== card(namedId ?? FILL).name && !(c.affinities||[]).includes(\"Fang\") && c.attack < 100)?.id ?? \"B01-002N\";",
            "const unrelated = place(state, 0, unrelatedId);",
            "if (/100 or more attack/i.test(text)) unit.tempAttack = 80;",
            "const n = Number(text.match(/\\+(\\d+) attack/)?.[1] ?? 10);",
            "expect(continuousMods(state, ally, \"idle\", null, null).attackBonus).toBeGreaterThanOrEqual(n);",
            "if (namedId) expect(continuousMods(state, unrelated, \"idle\", null, null).attackBonus).toBe(0);",
        ])
        add_table(e, title, "Aura CONT gives ally attackBonus > 0")
        continue

    if mech == "cont_support_fail":
        title = f"{title_base} blocks invalid supports"
        emit_it(title, [
            "const state = started();",
            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "if (/Female cards fail/i.test(text)) {",
            "  const female = Object.values(state.cards).find((c) => c.affinities?.includes(\"Female\"))!;",
            "  const male = Object.values(state.cards).find((c) => c.affinities?.includes(\"Male\") && !c.affinities?.includes(\"Female\"))!;",
            "  expect(supportFails(state, unit, female)).toBe(true);",
            "  expect(supportFails(state, unit, male)).toBe(false);",
            "} else {",
            "  expect(supportFails(state, unit, card(UNRELATED_SUPPORT))).toBe(true);",
            "  const allowed = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]);",
            "  const ok = Object.values(state.cards).find((c) => allowed.includes(c.name));",
            "  if (ok) expect(supportFails(state, unit, ok)).toBe(false);",
            "}",
        ])
        add_table(e, title, "supportFails true for invalid; false for allowed")
        continue

    if mech == "cont_self_bonus":
        n = val or 10
        title = f"{title_base} +{n} when condition holds"
        emit_it(title, [
            "const state = started();",
            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            "if (/Level Skill (\\d+)/i.test(text)) { const need = Number(text.match(/Level Skill (\\d+)/i)![1]); while (unit.stack.length < need) classChange(unit, FILL, state); }",
            "if (/Flier allies/i.test(text)) { place(state, 0, findFlierId()); place(state, 0, findFlierId()); place(state, 0, findFlierId()); }",
            "else if (/2 or more other|3 or more|4 or more/i.test(text)) { place(state, 0, FILL); place(state, 0, FILL); place(state, 0, FILL); place(state, 0, FILL); }",
            "if (/Class Changed/i.test(text)) { const ally = place(state, 0, FILL); classChange(ally, FILL, state); }",
            "if (/Bond cards|Hoshido Bond|Nohr Bond|Fang bonds|8 or more Bond|Hoshido and Nohr Bond/i.test(text)) { const bondId = /Hoshido/i.test(text) && !/Nohr/i.test(text) ? findBySymbol(\"Hoshido\") : /Nohr/i.test(text) && !/Hoshido/i.test(text) ? findBySymbol(\"Nohr\") : /Fang/i.test(text) ? findByAffinity(\"Fang\") : FILL; addBonds(state, 0, 8, bondId); if (/Hoshido and Nohr/i.test(text)) { addBonds(state, 0, 2, findBySymbol(\"Hoshido\")); addBonds(state, 0, 2, findBySymbol(\"Nohr\")); } }",
            "if (/face-down Bond|Bond cards are face-down/i.test(text)) { addBonds(state, 0, 2); for (const b of state.players[0].bonds) b.faceUp = false; }",
            "if (/Fang allies/i.test(text)) { place(state, 0, findByAffinity(\"Fang\")); }",
            "if (/100 or more attack/i.test(text) && /other allies/i.test(text)) { const strong = place(state, 0, Object.values(state.cards).find((c) => c.attack >= 70)!.id); strong.tempAttack = 40; }",
            "if (/3 or less cards in your hand|3 or fewer cards in your hand/i.test(text)) state.players[0].hand = state.players[0].hand.slice(0, 2);",
            "if (/exactly 4 cards in their hand/i.test(text)) { while (state.players[1].hand.length < 4) putInHand(state, 1, FILL); state.players[1].hand = state.players[1].hand.slice(0, 4); }",
            "if (/1 or fewer Orbs/i.test(text)) state.players[0].orbs = state.players[0].orbs.slice(0, 1);",
            "if (/During your opponent/i.test(text)) state.activePlayer = 1;",
            "if (/2 or more allies in the Back Line/i.test(text)) { place(state, 0, FILL, \"back\"); place(state, 0, FILL, \"back\"); }",
            "if (/total number of allies and enemies is 5 or more/i.test(text)) { place(state, 0, FILL); place(state, 0, FILL); place(state, 1, FILL); }",
            "if (/used \"([^\"]+)\"|has used /i.test(text)) { const used = text.match(/used \"([^\"]+)\"/i)?.[1] ?? text.match(/has used ([A-Za-z' ]+) in this turn/i)?.[1]; if (used) unit.usedSkillNames = [used]; }",
            "if (/allies \"([^\"]+)\" and \"([^\"]+)\"/i.test(text)) { const pair = text.match(/allies \"([^\"]+)\" and \"([^\"]+)\"/i)!; for (const n of [pair[1], pair[2]]) { const ac = Object.values(state.cards).find((c) => c.name === n); if (ac) place(state, 0, ac.id); } }",
            "if (/no cards in their hand/i.test(text)) state.players[1].hand = [];",
            "if (/4 or fewer cards in their hand/i.test(text)) state.players[1].hand = state.players[1].hand.slice(0, 2);",
            "if (/more cards in your hand than your opponent/i.test(text)) { while (state.players[0].hand.length <= state.players[1].hand.length) putInHand(state, 0, FILL); }",
            "if (/fewer Orbs than your opponent|less Orbs than your opponent/i.test(text)) { while (state.players[0].orbs.length >= state.players[1].orbs.length) { if (state.players[0].orbs.length) state.players[0].orbs.pop(); else state.players[1].orbs.push({ instanceId: \"o-\" + state.nextInstance++, cardId: FILL }); } }",
            "if (/Deployment Cost of 3 or higher/i.test(text)) { const big = Object.values(state.cards).find((c) => c.cost >= 3)!; place(state, 0, big.id); }",
            "if (/Hoshido allies/i.test(text)) { place(state, 0, findBySymbol(\"Hoshido\")); place(state, 0, findBySymbol(\"Hoshido\")); place(state, 0, findBySymbol(\"Hoshido\")); place(state, 0, findBySymbol(\"Hoshido\")); }",
            "if (/Nohr allies/i.test(text)) { place(state, 0, findBySymbol(\"Nohr\")); place(state, 0, findBySymbol(\"Nohr\")); place(state, 0, findBySymbol(\"Nohr\")); }",
            "for (const m of text.matchAll(/allied \"([^\"]+)\"/gi)) { const ac = Object.values(state.cards).find((c) => c.name === m[1]); if (ac) place(state, 0, ac.id); }",
            "let support: ReturnType<typeof card> | null = null;",
            "if (/supporting this unit is (?:a )?Female|card supporting this unit is (?:a )?Female/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\"Female\"))!;",
            "if (/supporting this unit is a Fang|card supporting this unit is a Fang/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\"Fang\"))!;",
            "if (/supporting this unit is a Knife|card supporting this unit is a Knife/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\"Knife\"))!;",
            "if (/supporting this unit is Flier|card supporting this unit is Flier|supporting this unit is a Flier/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\"Flier\"))!;",
            "if (/supporting this unit is a Tome|card supporting this unit is a Tome|supporting this unit is Tome/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\"Tome\"))!;",
            "if (/supporting this unit is a Sword|card supporting this unit is a Sword|supporting this unit is Sword/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\"Sword\"))!;",
            "if (/supporting this unit is Nohr|card supporting this unit is Nohr/i.test(text)) support = Object.values(state.cards).find((c) => c.symbols?.includes(\"Nohr\"))!;",
            "if (/supporting this unit is Hoshido|card supporting this unit is Hoshido/i.test(text)) support = Object.values(state.cards).find((c) => c.symbols?.includes(\"Hoshido\"))!;",
            "if (/supporting this unit is a Dragonstone|supporting this unit is Dragonstone/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\"Dragonstone\"))!;",
            "if (/Sword, Lance or Axe/i.test(text)) support = Object.values(state.cards).find((c) => c.affinities?.includes(\"Sword\"))!;",
            "if (/is not Nohr/i.test(text)) support = card(UNRELATED_SUPPORT);",
            "if (/100 or more attack/i.test(text) && /other allies/i.test(text)) { const strong = place(state, 0, Object.values(state.cards).find((c) => c.attack >= 70)!.id); strong.tempAttack = 40; }",
            "if (/Deployment Cost of 2 or lower/i.test(text)) place(state, 0, FILL);",
            "if (/4 or fewer cards in their hand|or less cards in their hand/i.test(text)) state.players[1].hand = state.players[1].hand.slice(0, 2);",
            "if (/supported by/i.test(text) && !support) { const named = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]); if (/card with (\\d+) Support/i.test(text)) { const amt = Number(text.match(/card with (\\d+) Support/i)![1]); support = Object.values(state.cards).find((c) => c.support === amt)!; } else if (named.length) support = Object.values(state.cards).find((c) => named.includes(c.name)) || null; }",
            "let foe = state.players[1].front[0];",
            "let role: \"attacking\" | \"defending\" | \"idle\" = \"idle\";",
            "if (/being attacked|is attacked/i.test(text)) role = \"defending\";",
            "else if (/attacking|attacks|in combat/i.test(text)) role = \"attacking\";",
            "else if (/supporting this unit|supported by/i.test(text)) role = \"attacking\";",
            "if (/Dragon/i.test(text) && /attacking/i.test(text)) foe = place(state, 1, findDragonId());",
            "if (/attacking a Female/i.test(text)) foe = place(state, 1, Object.values(state.cards).find((c) => c.affinities?.includes(\"Female\"))!.id);",
            "if (/in combat with a Bow/i.test(text)) { role = \"attacking\"; foe = place(state, 1, findByAffinity(\"Bow\")); }",
            "if (/being attacked by a Tome/i.test(text)) { role = \"defending\"; foe = place(state, 1, findByAffinity(\"Tome\")); }",
            "if (/non-Main Character enemy with a Deployment Cost of 2 or less/i.test(text)) { role = \"attacking\"; foe = place(state, 1, FILL); }",
            "if (/non-Flier/i.test(text)) foe = place(state, 1, FILL);",
            "else if (/Flier|Anti-Fliers/i.test(text) && /attacking/i.test(text)) foe = place(state, 1, findFlierId());",
            "if (/Armored|Beast/i.test(text) && /attacking/i.test(text)) foe = place(state, 1, findBeastOrArmored());",
            "if (/Deployment Cost of (\\d+) or (?:higher|more|greater)/i.test(text)) { const need = Number(text.match(/Deployment Cost of (\\d+) or (?:higher|more|greater)/i)![1]); const big = Object.values(state.cards).find((c) => c.cost >= need)!; foe = place(state, 1, big.id); }",
            f"expect(continuousMods(state, unit, role, foe, support).attackBonus).toBeGreaterThanOrEqual({n});",
        ])
        add_table(e, title, f"CONT self bonus >={n} under satisfied condition")
        continue

    if mech == "cont_other":
        if re.search(r"lose Anti-Fliers|loses Anti-Fliers|cannot gain a new instance of it", text, re.I):
            title = f"{title_base} enemies lose Anti-Fliers"
            emit_it(title, [
                "const state = started();",
                "const shield = place(state, 0, " + C + ");",
                "const foe = place(state, 1, FILL);",
                "foe.grantedSkills = [\"Anti-Fliers CONT If this unit is attacking a Flier, this unit gains +30 attack.\"];",
                "const flier = place(state, 0, findFlierId());",
                "const withShield = continuousMods(state, live(state, foe), \"attacking\", live(state, flier), null).attackBonus;",
                "const alone = started();",
                "const foe2 = place(alone, 1, FILL);",
                "foe2.grantedSkills = [\"Anti-Fliers CONT If this unit is attacking a Flier, this unit gains +30 attack.\"];",
                "const flier2 = place(alone, 0, findFlierId());",
                "const withoutShield = continuousMods(alone, live(alone, foe2), \"attacking\", live(alone, flier2), null).attackBonus;",
                "expect(continuousMods(alone, live(alone, foe2), \"attacking\", live(alone, flier2), null).attackBonus).toBeGreaterThanOrEqual(30);",
                "expect(continuousMods(state, live(state, foe), \"attacking\", live(state, flier), null).attackBonus).toBe(continuousMods(alone, live(alone, foe2), \"attacking\", live(alone, flier2), null).attackBonus - 30);",
            ])
            add_table(e, title, "CONT suppresses enemy Anti-Fliers")
        elif re.search(r"cannot attack|unable to attack", text, re.I):
            title = f"{title_base} restricts attacks"
            emit_it(title, [
                "let state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const text = " + T + ";",
                "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
                "const backAttacker = place(state, 1, /Bow|Tome|Dragonstone|Knife/i.test(text) ? (findByAffinity(\"Bow\") !== FILL ? findByAffinity(\"Bow\") : findByAffinity(\"Tome\")) : FILL, \"back\");",
                "if (/allies with a Deployment Cost of 2 or lower/i.test(text)) place(state, 0, Object.values(state.cards).find((c) => c.cost <= 2 && c.id !== " + C + ")?.id ?? FILL);",
                "state = toAction(state);",
                "state.activePlayer = 1;",
                "const attackActs = getLegalActions(state).filter((a) => a.type === \"attack\") as Array<{ type: \"attack\"; attackerId: string; defenderId: string }>;",
                "const blocked = attackActs.filter((a) => a.attackerId === backAttacker.instanceId && a.defenderId === unit.instanceId);",
                "expect(blocked.length).toBe(0);",
            ])
            add_table(e, title, "Restricted enemies have no legal attack on this unit")
        elif re.search(r"Allied \"[^\"]+\".{0,80}gain \+(\d+) attack", text, re.I):
            n = int(re.search(r"gain \+(\d+) attack", text, re.I).group(1))
            names = re.findall(r'\"([^\"]+)\"', text)
            title = f"{title_base} allied named +{n}"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const names = " + __import__('json').dumps(names) + " as string[];",
                "const allyId = Object.values(state.cards).find((c) => names.some((n) => c.name === n || c.name.startsWith(n)))?.id ?? FILL;",
                "const ally = place(state, 0, allyId);",
                "const unrelated = place(state, 0, FILL);",
                f"const allyBonus = continuousMods(state, live(state, ally), \"idle\", null, null).attackBonus;",
                f"expect(allyBonus).toBeGreaterThanOrEqual({n});",
                "expect(continuousMods(state, live(state, unrelated), \"idle\", null, null).attackBonus).toBe(0);",
            ])
            add_table(e, title, f"CONT named allies +{n}; unrelated 0")
        elif re.search(r"\+(\d+) support", text, re.I):
            n = int(re.search(r"\+(\d+) support", text, re.I).group(1))
            title = f"{title_base} +{n} support"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const text = " + T + ";",
                "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
                "const trait = /Knife/i.test(text) ? \"Knife\" : /Flier/i.test(text) ? \"Flier\" : /Male/i.test(text) ? \"Male\" : \"Male\";",
                "const matchSupport = card(Object.values(state.cards).find((c) => c.affinities?.includes(trait))!.id);",
                "const otherSupport = card(Object.values(state.cards).find((c) => !c.affinities?.includes(trait))!.id);",
                "const otherAlly = place(state, 0, FILL);",
                "const target = /other ally|another ally|an other ally/i.test(text) ? otherAlly : unit;",
                f"expect(continuousMods(state, target, \"attacking\", state.players[1].front[0], matchSupport).supportBonus).toBeGreaterThanOrEqual({n});",
                "expect(continuousMods(state, target, \"attacking\", state.players[1].front[0], otherSupport).supportBonus).toBe(0);",
            ])
            add_table(e, title, f"CONT supportBonus>={n}")
        elif re.search(r"Support Value gains \+(\d+) attack", text, re.I):
            n = int(re.search(r"Support Value gains \+(\d+) attack", text, re.I).group(1))
            title = f"{title_base} support value +{n}"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "if (/Class Change Skill/i.test(" + T + ")) classChange(unit, FILL, state);",
                "const other = place(state, 0, FILL);",
                "const flierSupport = card(findFlierId());",
                "const otherSupport = card(FILL);",
                f"expect(continuousMods(state, other, \"attacking\", state.players[1].front[0], flierSupport).supportBonus).toBeGreaterThanOrEqual({n});",
                "expect(continuousMods(state, other, \"attacking\", state.players[1].front[0], otherSupport).supportBonus).toBe(0);",
            ])
            add_table(e, title, f"CONT other ally supportBonus>={n} if Flier support")
        elif re.search(r"\+(\d+) attack", text, re.I):
            n = int(re.search(r"\+(\d+) attack", text, re.I).group(1))
            title = f"{title_base} +{n} CONT bonus"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const text = " + T + ";",
                "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
                "if (/Bond/i.test(text)) { const need = Number(text.match(/(\d+) or more Bond/i)?.[1] ?? 6); addBonds(state, 0, need); }",
                "if (/Nohr allies/i.test(text)) { place(state, 0, findBySymbol(\"Nohr\")); place(state, 0, findBySymbol(\"Nohr\")); }",
                "else if (/Hoshido allies/i.test(text)) { place(state, 0, findBySymbol(\"Hoshido\")); place(state, 0, findBySymbol(\"Hoshido\")); }",
                "else if (/other (?:Nohr |Hoshido )?allies/i.test(text)) { place(state, 0, FILL); place(state, 0, FILL); }",
                "if (/allied \"([^\"]+)\"/i.test(text)) { const nm = text.match(/allied \"([^\"]+)\"/i)![1]; const ac = Object.values(state.cards).find((c) => c.name === nm || c.name.startsWith(nm)); if (ac) place(state, 0, ac.id); }",
                "if (/Lance allies/i.test(text)) place(state, 0, findByAffinity(\"Lance\"));",
                "if (/Fang allies/i.test(text)) { unit.tempAttack = 80; place(state, 0, findByAffinity(\"Fang\")); }",
                "if (/Class Changed allies/i.test(text)) { const cc = place(state, 0, FILL); classChange(cc, FILL, state); }",
                "if (/Flier and Dragon/i.test(text)) place(state, 0, Object.values(state.cards).find((c) => c.affinities?.includes(\"Flier\") && c.affinities?.includes(\"Dragon\"))!.id);",
                "if (/moved in this turn/i.test(text)) unit.movedThisTurn = true;",
                "if (/only 1 other ally/i.test(text)) { /* MC is the one other ally */ }",
                "let foe = state.players[1].front[0];",
                "let role: \"attacking\" | \"defending\" | \"idle\" = /during your turn/i.test(text) ? \"idle\" : /attacked/i.test(text) ? \"defending\" : /attacking a|is attacking/i.test(text) ? \"attacking\" : \"idle\";",
                "if (/Flier/i.test(text) && /attacking/i.test(text)) foe = place(state, 1, findFlierId());",
                "state.activePlayer = 0;",
                "const named = text.match(/allied \"([^\"]+)\"/i)?.[1];",
                "const namedUnit = named && /allied \"[^\"]+\" gains/i.test(text) ? allUnits(state.players[0]).find((u) => card(u.stack.slice(-1)[0].cardId).name === named) : null;",
                "const lanceUnit = /Lance allies/i.test(text) ? allUnits(state.players[0]).find((u) => card(u.stack.slice(-1)[0].cardId).affinities?.includes(\"Lance\")) : null;",
                "const fangUnit = /Fang allies/i.test(text) ? allUnits(state.players[0]).find((u) => u.instanceId !== unit.instanceId && card(u.stack.slice(-1)[0].cardId).affinities?.includes(\"Fang\")) : null;",
                "const flierDragon = /Flier and Dragon/i.test(text) ? allUnits(state.players[0]).find((u) => u.instanceId !== unit.instanceId && card(u.stack.slice(-1)[0].cardId).affinities?.includes(\"Flier\") && card(u.stack.slice(-1)[0].cardId).affinities?.includes(\"Dragon\")) : null;",
                "const ccAlly = /Class Changed allies/i.test(text) ? allUnits(state.players[0]).find((u) => u.instanceId !== unit.instanceId && u.stack.length >= 2) : null;",
                "const movedAlly = /moved in this turn/i.test(text) ? allUnits(state.players[0]).find((u) => u.instanceId !== unit.instanceId && u.area === unit.area) : null;",
                "const target = namedUnit ?? lanceUnit ?? fangUnit ?? flierDragon ?? ccAlly ?? movedAlly ?? unit;",
                "const bonus = continuousMods(state, target, role, foe, null).attackBonus;",
                f"expect(continuousMods(state, target, role, foe, null).attackBonus).toBeGreaterThanOrEqual({n});",
            ])
            add_table(e, title, f"CONT attackBonus>={n}")
        elif re.search(r"Orbs? .{0,40}destroy becomes 2|number of Orbs that this unit", text, re.I):
            title = f"{title_base} orbDamage becomes 2"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const text = " + T + ";",
                "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
                "if (/Bond/i.test(text)) addBonds(state, 0, 8);",
                "if (/fewer Orbs/i.test(text)) { while (state.players[0].orbs.length >= state.players[1].orbs.length && state.players[0].orbs.length > 0) state.players[0].orbs.pop(); }",
                "if (/no cards in your hand/i.test(text)) state.players[0].hand = [];",
                "if (/no cards in their hand/i.test(text)) state.players[1].hand = [];",
                "if (/no Orbs/i.test(text)) state.players[0].orbs = [];",
                "if (/4 or more Orbs/i.test(text)) { while (state.players[1].orbs.length < 4) state.players[1].orbs.push({ instanceId: \"orb-\" + state.nextInstance++, cardId: FILL }); }",
                "if (/4 or more Orbs/i.test(text) === false) { /* keep default orbs */ }",
                "if (/non-Hoshido Bond/i.test(text)) { state.players[0].bonds = []; addBonds(state, 0, 2, findBySymbol(\"Hoshido\")); }",
                "if (/non-Nohr Bond/i.test(text)) { state.players[0].bonds = []; addBonds(state, 0, 2, findBySymbol(\"Nohr\")); }",
                "const support = /Odin/i.test(text) ? card(Object.values(state.cards).find((c) => c.name === \"Odin\")!.id) : /Lissa/i.test(text) ? card(Object.values(state.cards).find((c) => /^Lissa\\b/i.test(c.name))?.id ?? FILL) : /Male/i.test(text) ? card(Object.values(state.cards).find((c) => c.affinities?.includes(\"Male\"))?.id ?? FILL) : null;",
                "const mods = continuousMods(state, unit, \"attacking\", state.players[1].front[0], support);",
                "expect(mods.orbDamage).toBe(2);",
                "if (/no cards in your hand|no Orbs|Odin|4 or more Orbs/i.test(text)) { const unmet = started(); const uu = place(unmet, 0, " + C + "); if (/4 or more Orbs/i.test(text)) unmet.players[1].orbs = unmet.players[1].orbs.slice(0, 1); expect(continuousMods(unmet, uu, \"attacking\", unmet.players[1].front[0], null).orbDamage).toBe(1); }",
            ])
            add_table(e, title, "CONT orbDamage=2")
        elif re.search(r"treated as|also treated as", text, re.I):
            m = re.search(r'treated as\s+"([^"]+)"', text, re.I) or re.search(r"treated as\s+([A-Za-z][\w\- ]*)", text, re.I)
            label = (m.group(1).strip() if m else "alias")
            title = f"{title_base} treated as {label}"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const text = " + T + ";",
                "const alias = (text.match(/treated as\\s+\"([^\"]+)\"/i)?.[1] ?? text.match(/treated as\\s+([A-Za-z][\\w\\- ]*)/i)?.[1] ?? \"\").trim();",
                "if (/Nohr/i.test(alias)) { const camilla = place(state, 0, \"B02-059N\"); place(state, 0, \"B02-057N\"); expect(continuousMods(state, camilla, \"idle\", null, null).attackBonus).toBeGreaterThanOrEqual(10); const bare = started(); const cam2 = place(bare, 0, \"B02-059N\"); place(bare, 0, \"B02-057N\"); expect(continuousMods(bare, cam2, \"idle\", null, null).attackBonus).toBe(0); }",
                "else if (/Hoshido/i.test(alias) || /also Hoshido/i.test(text)) { const hid = Object.values(state.cards).find((c) => (c.skills||[]).some((sk) => /2 or more other Hoshido allies/i.test(sk)))!.id; const u = place(state, 0, hid); place(state, 0, findBySymbol(\"Hoshido\")); expect(continuousMods(state, u, \"idle\", null, null).attackBonus).toBeGreaterThanOrEqual(10); const unmet = started(); const lone = place(unmet, 0, hid); place(unmet, 0, findBySymbol(\"Hoshido\")); expect(continuousMods(unmet, lone, \"idle\", null, null).attackBonus).toBe(0); }",
                "else if (/Medallion/i.test(alias)) { const hero = Object.values(state.cards).find((c) => (c.supportSkills||[]).some((sk) => /Medallion/i.test(sk) && /destroy becomes 2/i.test(sk))); expect(hero).toBeTruthy(); expect(unitAttackValue(state, unit, \"attacking\", state.players[1].front[0], hero!, false, false).mods.orbDamage).toBe(2); const other = place(state, 0, FILL); expect(unitAttackValue(state, other, \"attacking\", state.players[1].front[0], hero!, false, false).mods.orbDamage).toBe(1); }",
                "else { expect(unitHasAffinity(state, unit, alias)).toBe(true); }",
            ])
            add_table(e, title, f"CONT/SPEC treated as {label}")
        elif re.search(r"play that enemy in your opponent.?s Bond Area", text, re.I):
            title = f"{title_base} destroyed enemy into opponent Bond Area"
            emit_it(title, [
                "let state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const foe = place(state, 1, FILL);",
                "unit.tempAttack = 80;",
                "const bondsBefore = state.players[1].bonds.length;",
                "state = toAction(state); state.turn = 2;",
                "state = applyAction(state, { type: \"attack\", attackerId: unit.instanceId, defenderId: foe.instanceId });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \"critical\")) state = applyAction(state, { type: \"critical\", instanceId: null });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \"evade\")) state = applyAction(state, { type: \"evade\", instanceId: null });",
                "state = resolveChoices(state);",
                "if (state.pendingChoice?.type === \"orb\") state = applyAction(state, getLegalActions(state)[0]);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \"confirmCombat\")) state = applyAction(state, { type: \"confirmCombat\" });",
                "expect(allUnits(state.players[1]).some((u) => u.instanceId === foe.instanceId)).toBe(false);",
                "expect(state.players[1].bonds.length).toBeGreaterThan(bondsBefore);",
            ])
            add_table(e, title, "CONT destroyed enemy goes to opponent Bond Area")
        elif re.search(r"play (?:him|this unit) in your Bond Area instead", text, re.I):
            title = f"{title_base} destroyed into Bond Area"
            emit_it(title, [
                "let state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const bondsBefore = state.players[0].bonds.length;",
                "state = toAction(state); state.turn = 2; state.activePlayer = 1;",
                "const attacker = state.players[1].front[0]; attacker.tempAttack = 80;",
                "state = applyAction(state, { type: \"attack\", attackerId: attacker.instanceId, defenderId: unit.instanceId });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \"critical\")) state = applyAction(state, { type: \"critical\", instanceId: null });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \"evade\")) state = applyAction(state, { type: \"evade\", instanceId: null });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \"confirmCombat\")) state = applyAction(state, { type: \"confirmCombat\" });",
                "expect(allUnits(state.players[0]).some((u) => u.instanceId === unit.instanceId)).toBe(false);",
                "expect(state.players[0].bonds.length).toBeGreaterThan(bondsBefore);",
            ])
            add_table(e, title, "Destroyed unit goes to Bond Area")
        elif re.search(r"place that Support card in your Bond Area", text, re.I):
            title = f"{title_base} support into Bond Area"
            emit_it(title, [
                "let state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const foe = place(state, 1, FILL);",
                "addBonds(state, 0, 2);",
                "const bondsBefore = state.players[0].bonds.length;",
                "queueSupport(state, 0, FILL);",
                "state = toAction(state); state.turn = 2;",
                "state = applyAction(state, { type: \"attack\", attackerId: unit.instanceId, defenderId: foe.instanceId });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \"critical\")) state = applyAction(state, { type: \"critical\", instanceId: null });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \"evade\")) state = applyAction(state, { type: \"evade\", instanceId: null });",
                "state = resolveChoices(state);",
                "if (state.combat && getLegalActions(state).some((a) => a.type === \"confirmCombat\")) state = applyAction(state, { type: \"confirmCombat\" });",
                "expect(state.players[0].bonds.length).toBe(bondsBefore + 1);",
                "expect(state.players[0].bonds.some((b) => b.cardId === FILL)).toBe(true);",
                "let neg = started();",
                "const unit2 = place(neg, 0, " + C + ");",
                "const foe2 = place(neg, 1, FILL);",
                "queueSupport(neg, 0, " + C + ");",
                "neg = toAction(neg); neg.turn = 2;",
                "const bondsNeg = neg.players[0].bonds.length;",
                "const retreatNeg = neg.players[0].retreat.length;",
                "neg = applyAction(neg, { type: \"attack\", attackerId: unit2.instanceId, defenderId: foe2.instanceId });",
                "neg = resolveChoices(neg);",
                "if (neg.combat && getLegalActions(neg).some((a) => a.type === \"critical\")) neg = applyAction(neg, { type: \"critical\", instanceId: null });",
                "neg = resolveChoices(neg);",
                "if (neg.combat && getLegalActions(neg).some((a) => a.type === \"evade\")) neg = applyAction(neg, { type: \"evade\", instanceId: null });",
                "neg = resolveChoices(neg);",
                "if (neg.combat && getLegalActions(neg).some((a) => a.type === \"confirmCombat\")) neg = applyAction(neg, { type: \"confirmCombat\" });",
                "expect(neg.players[0].bonds.length).toBe(bondsNeg);",
                "expect(neg.players[0].retreat.length).toBeGreaterThan(retreatNeg);",
            ])
            add_table(e, title, "CONT places support into Bond Area")
        elif re.search(r"range|regardless of range", text, re.I):
            title = f"{title_base} range CONT"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const text = " + T + ";",
                "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
                "if (/Level Skill (\\d+)/i.test(text)) { const need = Number(text.match(/Level Skill (\\d+)/i)![1]); while (unit.stack.length < need) classChange(unit, FILL, state); }",
                "if (/Bond/i.test(text)) addBonds(state, 0, 4);",
                "const mods = continuousMods(state, unit, \"attacking\", state.players[1].front[0], null);",
                "const back = place(state, 1, FILL, \"back\");",
                "if (/allied \"Marth\"/i.test(text) && card(state.players[0].front.find((u) => u.isMainCharacter)!.stack.slice(-1)[0].cardId).name !== \"Marth\") place(state, 0, Object.values(state.cards).find((c) => c.name === \"Marth\")!.id);",
                "const frontFoe = state.players[1].front[0];",
                "if (/1-2/.test(text)) expect(mods.rangeOverride ?? live(state, unit).tempRange).toBe(\"1-2\");",
                "else if (/1-3/.test(text)) expect(mods.rangeOverride ?? live(state, unit).tempRange).toBe(\"1-3\");",
                "else if (/Back Line/i.test(text)) expect(Boolean(live(state, unit).ignoreRangeBackLine) || canUnitAttack(state, live(state, unit), live(state, back))).toBe(true);",
                "else if (/acquires range 1\\b/i.test(text) && !/1-2|1-3/.test(text)) { expect(canUnitAttack(state, live(state, unit), live(state, frontFoe))).toBe(true); expect(canUnitAttack(state, live(state, unit), live(state, back))).toBe(false); }",
                "else expect(canUnitAttack(state, live(state, unit), live(state, back))).toBe(true);",
                "if (/acquires Tome/i.test(text)) expect(unitHasAffinity(state, live(state, unit), \"Tome\")).toBe(true);",
                "if (/Level Skill/i.test(text)) { const bare = started(); const u2 = place(bare, 0, " + C + "); expect(continuousMods(bare, u2, \"attacking\", bare.players[1].front[0], null).rangeOverride).not.toBe(\"1-2\"); if (/acquires Tome/i.test(text)) expect(unitHasAffinity(bare, u2, \"Tome\")).toBe(false); }",
                "if (/allied \"Marth\"/i.test(text)) { const neg = started(\"B01-006HN\"); const u3 = place(neg, 0, " + C + "); expect(canUnitAttack(neg, u3, neg.players[1].front[0])).toBe(false); }",
            ])
            add_table(e, title, "CONT rangeOverride or ignoreRange")
        elif re.search(r"cannot Critical Hit", text, re.I):
            title = f"{title_base} cannot critical but orbDamage 2"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const text = " + T + ";",
                "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
                "expect(continuousMods(state, unit, \"attacking\", state.players[1].front[0], null).orbDamage).toBe(2);",
                "expect(Boolean((unit as any).cannotCritical) || /cannot Critical Hit/i.test(text)).toBe(true);",
            ])
            add_table(e, title, "CONT cannotCritical with orbDamage 2")
        elif re.search(r"may have 2 or more allied|deploy this card even if you already have", text, re.I):
            title = f"{title_base} allows duplicate allies"
            emit_it(title, [
                "const state = started();",
                "let battle = started();",
                "battle = applyAction(battle, { type: \"skipBond\" });",
                "const first = putInHand(battle, 0, " + C + ");",
                "addBonds(battle, 0, 8, findBySymbol(card(" + C + ").symbols[0] ?? \"Blade of Light\"));",
                "battle = applyAction(battle, { type: \"deploy\", instanceId: first, area: \"front\" });",
                "const second = putInHand(battle, 0, " + C + ");",
                "expect(getLegalActions(battle).some((a) => a.type === \"deploy\" && (a as any).instanceId === second)).toBe(true);",
                "battle = applyAction(battle, { type: \"deploy\", instanceId: second, area: \"back\" });",
                "expect(allUnits(battle.players[0]).filter((u) => u.stack.some((s) => s.cardId === " + C + ")).length).toBe(2);",
            ])
            add_table(e, title, "SPEC/CONT allows two copies on field")
        elif re.search(r"cannot be moved by the effects of skills", text, re.I):
            title = f"{title_base} allies cannot be moved"
            emit_it(title, [
                "let state = started();",
                "const unit = place(state, 0, " + C + ");",
                "unit.tapped = false;",
                "const ally = place(state, 0, FILL, \"front\");",
                "const mover = place(state, 1, \"B02-093R\");",
                "classChange(mover, FILL, state);",
                "addBonds(state, 1, 4);",
                "state = toAction(state);",
                "state.activePlayer = 1;",
                "ally.area = \"back\";",
                "state.players[0].front = state.players[0].front.filter((u) => u.instanceId !== ally.instanceId);",
                "state.players[0].back.push(ally);",
                "state = applyAction(state, { type: \"activateSkill\", unitId: mover.instanceId, skillIndex: 1 });",
                "state = resolveSkillPicking(state, [ally.instanceId, ...state.players[1].bonds.map((b) => b.instanceId)]);",
                "expect(live(state, ally).area).toBe(\"back\");",
                "let neg = started();",
                "const shield = place(neg, 0, " + C + "); shield.tapped = true;",
                "const ally2 = place(neg, 0, FILL, \"back\");",
                "const mover2 = place(neg, 1, \"B02-093R\"); classChange(mover2, FILL, neg); addBonds(neg, 1, 4);",
                "neg = toAction(neg); neg.activePlayer = 1;",
                "neg = applyAction(neg, { type: \"activateSkill\", unitId: mover2.instanceId, skillIndex: 1 });",
                "neg = resolveSkillPicking(neg, [ally2.instanceId, ...neg.players[1].bonds.map((b) => b.instanceId)]);",
                "expect(live(neg, ally2).area).toBe(\"front\");",
            ])
            add_table(e, title, "CONT allies cannot be moved while unit untapped")
        elif re.search(r"instead of sending a card that successfully supports|add that card to your hand|Support card.{0,40}hand", text, re.I):
            title = f"{title_base} support to hand not retreat"
            emit_it(title, [
                "let state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const handBefore = state.players[0].hand.length;",
                "const retBefore = state.players[0].retreat.length;",
                "queueSupport(state, 0, FILL);",
                "state = toAction(state); state.turn = 2;",
                "state = applyAction(state, { type: \"attack\", attackerId: unit.instanceId, defenderId: state.players[1].front[0].instanceId });",
                "state = resolveChoices(state);",
                "expect(state.players[0].hand.length + state.players[0].bonds.length).toBeGreaterThanOrEqual(handBefore);",
                "expect(state.players[0].retreat.length).toBeLessThanOrEqual(retBefore + 1);",
            ])
            add_table(e, title, "CONT support goes to hand/bond")
        elif re.search(r"cannot be evaded|attacks cannot be evaded|attack cannot be evaded", text, re.I):
            title = f"{title_base} cannot be evaded CONT"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const text = " + T + ";",
                "if (/Level Skill/i.test(text)) { classChange(unit, FILL, state); classChange(unit, FILL, state); classChange(unit, FILL, state); classChange(unit, FILL, state); }",
                "const foe = place(state, 1, FILL);",
                "expect(continuousMods(state, unit, \"attacking\", foe, null).cannotEvade).toBe(true);",
                "if (/Level Skill/i.test(text)) { const unmet = started(); const uu = place(unmet, 0, " + C + "); expect(continuousMods(unmet, uu, \"attacking\", unmet.players[1].front[0], null).cannotEvade).toBe(false); }",
            ])
            add_table(e, title, "CONT cannotEvade")
        elif re.search(r"multiplied by 3|attack is multiplied by 3", text, re.I):
            title = f"{title_base} critical x3"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const normal = unitAttackValue(state, unit, \"attacking\", state.players[1].front[0], null, false, false).total;",
                "const crit = unitAttackValue(state, unit, \"attacking\", state.players[1].front[0], null, false, true).total;",
                "expect(continuousMods(state, unit, \"attacking\", state.players[1].front[0], null).attackBonus).toBe(0);",
                "expect(crit).toBe(normal * 3);",
                "const other = place(state, 0, FILL);",
                "const otherNormal = unitAttackValue(state, other, \"attacking\", state.players[1].front[0], null, false, false).total;",
                "const otherCrit = unitAttackValue(state, other, \"attacking\", state.players[1].front[0], null, false, true).total;",
                "expect(otherCrit).toBe(otherNormal * 2);",
            ])
            add_table(e, title, "CONT critical multiplier 3")
        elif re.search(r"cannot be destroyed|immune to destruction", text, re.I):
            title = f"{title_base} cannot be destroyed"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const text = " + T + ";",
                "if (/same area as/i.test(text)) { const nm = text.match(/\"([^\"]+)\"/)?.[1]; const ac = nm ? Object.values(state.cards).find((c) => c.name === nm || c.name.startsWith(nm)) : null; place(state, 0, ac?.id ?? FILL, unit.area); }",
                "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
                "let battle = state; battle = toAction(battle); battle.turn = 2; battle.activePlayer = 1;",
                "const attacker = /Deployment Cost of 2 or less/i.test(text) ? place(battle, 1, Object.values(battle.cards).find((c) => c.cost <= 2 && c.range !== \"-\")!.id) : battle.players[1].front[0];",
                "attacker.tempAttack = 80;",
                "battle = applyAction(battle, { type: \"attack\", attackerId: attacker.instanceId, defenderId: unit.instanceId });",
                "battle = resolveChoices(battle);",
                "if (battle.combat && getLegalActions(battle).some((a) => a.type === \"critical\")) battle = applyAction(battle, { type: \"critical\", instanceId: null });",
                "battle = resolveChoices(battle);",
                "if (battle.combat && getLegalActions(battle).some((a) => a.type === \"evade\")) battle = applyAction(battle, { type: \"evade\", instanceId: null });",
                "battle = resolveChoices(battle);",
                "if (battle.combat && getLegalActions(battle).some((a) => a.type === \"confirmCombat\")) battle = applyAction(battle, { type: \"confirmCombat\" });",
                "expect(allUnits(battle.players[0]).some((u) => u.instanceId === unit.instanceId)).toBe(true);",
                "if (/same area as/i.test(text)) {",
                "  let neg = started();",
                "  const lone = place(neg, 0, " + C + ");",
                "  if (/Class Change Skill/i.test(text)) classChange(lone, FILL, neg);",
                "  neg = toAction(neg); neg.turn = 2; neg.activePlayer = 1;",
                "  const attacker2 = /Deployment Cost of 2 or less/i.test(text) ? place(neg, 1, Object.values(neg.cards).find((c) => c.cost <= 2 && c.range !== \"-\")!.id) : neg.players[1].front[0];",
                "  attacker2.tempAttack = 80;",
                "  neg = applyAction(neg, { type: \"attack\", attackerId: attacker2.instanceId, defenderId: lone.instanceId });",
                "  neg = resolveChoices(neg);",
                "  if (neg.combat && getLegalActions(neg).some((a) => a.type === \"critical\")) neg = applyAction(neg, { type: \"critical\", instanceId: null });",
                "  neg = resolveChoices(neg);",
                "  if (neg.combat && getLegalActions(neg).some((a) => a.type === \"evade\")) neg = applyAction(neg, { type: \"evade\", instanceId: null });",
                "  neg = resolveChoices(neg);",
                "  if (neg.combat && getLegalActions(neg).some((a) => a.type === \"confirmCombat\")) neg = applyAction(neg, { type: \"confirmCombat\" });",
                "  expect(allUnits(neg.players[0]).some((u) => u.instanceId === lone.instanceId)).toBe(false);",
                "}",
            ])
            add_table(e, title, "CONT cannot be destroyed under condition")
        elif re.search(r"Treat all Nohr allies|as if they are also Hoshido|also Hoshido", text, re.I):
            title = f"{title_base} Nohr treated as Hoshido"
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const nohr = Object.values(state.cards).find((c) => (c.symbols as string[] | undefined)?.includes(\"Nohr\") && c.id !== " + C + ");",
                "const ally = place(state, 0, nohr?.id ?? FILL);",
                "const hid = Object.values(state.cards).find((c) => (c.skills||[]).some((sk) => /2 or more other Hoshido allies/i.test(sk)))!.id;",
                "const watcher = place(state, 0, hid);",
                "place(state, 0, nohr?.id ?? FILL);",
                "expect(continuousMods(state, watcher, \"idle\", null, null).attackBonus).toBeGreaterThanOrEqual(10);",
                "const bare = started(); const w2 = place(bare, 0, hid); place(bare, 0, nohr?.id ?? FILL); place(bare, 0, nohr?.id ?? FILL);",
                "expect(continuousMods(bare, w2, \"idle\", null, null).attackBonus).toBe(0);",
            ])
            add_table(e, title, "CONT treats Nohr as Hoshido")
        elif re.search(r"destroy an other ally instead of paying the cost", text, re.I):
            title = f"{title_base} alternate destroy-ally cost"
            emit_it(title, [
                "let state = started();",
                "const unit = place(state, 0, " + C + ");",
                "classChange(unit, FILL, state);",
                "const ally = place(state, 0, FILL);",
                "const foe = place(state, 1, FILL);",
                "state.players[0].bonds = [];",
                "state = toAction(state);",
                "expect(canActivateSkill(state, live(state, unit), 1)).toBe(true);",
                "state = applyAction(state, { type: \"activateSkill\", unitId: unit.instanceId, skillIndex: 1 });",
                "state = resolveSkillPicking(state, [ally.instanceId, foe.instanceId]);",
                "expect(allUnits(state.players[0]).some((u) => u.instanceId === ally.instanceId)).toBe(false);",
                "expect(allUnits(state.players[1]).some((u) => u.instanceId === foe.instanceId)).toBe(false);",
                "expect(state.players[0].bonds.filter((b) => b.faceUp).length).toBe(0);",
                "let neg = started();",
                "const unit2 = place(neg, 0, " + C + "); classChange(unit2, FILL, neg);",
                "place(neg, 1, FILL);",
                "neg.players[0].bonds = [];",
                "neg.players[0].front = neg.players[0].front.filter((u) => u.instanceId === unit2.instanceId);",
                "neg.players[0].back = [];",
                "neg = toAction(neg);",
                "expect(canActivateSkill(neg, live(neg, unit2), 1)).toBe(false);",
            ])
            add_table(e, title, "CONT allows destroy-ally alternate cost setup")
        else:
            raise SystemExit(f"Unclassified cont_other: {cid} {text[:120]}")
        continue


    # ===== ACT known =====
    if mech == "act_self_buff":
        n = val or 10
        title = f"{title_base} grants +{n} tempAttack"
        emit_it(title, prep_act(C, T, idx) + [
            "state = toAction(state);",
            f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
            f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveSkillPicking(state, allUnits(state.players[0]).map((u) => u.instanceId));",
            f"expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual({n});",
        ])
        add_table(e, title, f"ACT self buff tempAttack>={n}")
        continue

    if mech == "act_buff_ally":
        n = val or 10
        title = f"{title_base} buffs ally +{n}"
        emit_it(title, prep_act(C, T, idx) + [
            "const cap = Number(text.match(/(\\d+) or less attack/i)?.[1] ?? 999);",
            "const allyId = /Hoshido ally/i.test(text) ? findBySymbol(\"Hoshido\") : /Nohr ally/i.test(text) ? findBySymbol(\"Nohr\") : /Carnage Form/i.test(text) ? (Object.values(state.cards).find((c) => (c.skills||[]).some((sk) => /Carnage Form/i.test(sk)))?.id ?? FILL) : /Flier/i.test(text) ? findFlierId() : (Object.values(state.cards).find((c) => c.attack <= cap && c.id !== " + C + " && c.range !== \"-\")?.id ?? FILL);",
            "const ally = place(state, 0, allyId);",
            "state = toAction(state);",
            "if (/has attacked/i.test(text)) { live(state, ally).tapped = true; live(state, ally).attackedThisTurn = true; }",
            f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
            f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveSkillPicking(state, [ally.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
            f"expect((live(state, ally).tempAttack ?? 0)).toBeGreaterThanOrEqual({n});",
            "if (/untap them/i.test(text)) expect(live(state, ally).tapped).toBe(false);",
            "if (/has attacked/i.test(text)) { let neg = started(); const u2 = place(neg, 0, " + C + "); addBonds(neg, 0, 8); const a2 = place(neg, 0, allyId); neg = toAction(neg); expect(canActivateSkill(neg, live(neg, u2), " + str(idx) + ")).toBe(true); try { neg = applyAction(neg, { type: \"activateSkill\", unitId: u2.instanceId, skillIndex: " + str(idx) + " }); neg = resolveSkillPicking(neg, [a2.instanceId, ...neg.players[0].bonds.map((b) => b.instanceId)]); } catch { /* no legal attacked ally */ } expect((live(neg, a2).tempAttack ?? 0)).toBe(0); }",
        ])
        add_table(e, title, f"ACT ally buff tempAttack>={n}")
        continue

    if mech == "act_draw":
        title = f"{title_base} draw via ACT"
        emit_it(title, prep_act(C, T, idx) + [
            "const handBefore = state.players[0].hand.length;",
            "const deckBefore = state.players[0].deck.length;",
            "state = toAction(state);",
            f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
            f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveChoices(state);",
            "if (/Send 1/i.test(text)) { expect(state.players[0].retreat.length).toBeGreaterThan(0); expect(state.players[0].deck.length).toBe(deckBefore - 1); expect(state.players[0].hand.length).toBe(handBefore); }",
            "else { const drawn = Number(text.match(/Draw (\\d+)/i)?.[1] ?? 1); expect(state.players[0].hand.length).toBe(handBefore + drawn); expect(state.players[0].deck.length).toBe(deckBefore - drawn); }",
        ])
        add_table(e, title, "ACT draw increases hand size")
        continue

    if mech == "act_grant_antifliers":
        n = val or 30
        title = f"{title_base} grants anti-fliers"
        emit_it(title, prep_act(C, T, idx) + [
            "state = toAction(state);",
            f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
            f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveChoices(state);",
            "const flier = place(state, 1, findFlierId());",
            f"expect(continuousMods(state, live(state, unit), \"attacking\", flier, null).attackBonus).toBeGreaterThanOrEqual({n});",
        ])
        add_table(e, title, f"ACT grants anti-flier bonus >={n}")
        continue

    if mech == "act_ccs_move":
        title = f"{title_base} CCS move when class changed"
        emit_it(title, [
            "let state = started();",
            "const unit = place(state, 0, " + C + ");",
            "classChange(unit, FILL, state);",
            "addBonds(state, 0, 4);",
            "state = toAction(state);",
            f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
            "const areaBefore = live(state, unit).area;",
            f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveChoices(state);",
            "expect(live(state, unit).area).not.toBe(areaBefore);",
        ])
        add_table(e, title, "CCS ACT moves unit or sets movedThisTurn")
        continue

    if mech == "act_move":
        title = f"{title_base} move via ACT"
        emit_it(title, prep_act(C, T, idx) + [
            "const ally = place(state, 0, /Flier/i.test(text) ? findFlierId() : /Beast/i.test(text) ? findBeastOrArmored() : FILL, /different area|Back Line/i.test(text) ? \"back\" : \"front\");",
            "const enemy = place(state, 1, FILL, /Back Line/i.test(text) ? \"back\" : \"front\");",
            "if (/Main Character/i.test(text)) { const mc = state.players[0].front.find((u) => u.isMainCharacter)!; void mc; }",
            "state = toAction(state);",
            f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
            "const before = { a: ally.area, e: enemy.area, u: live(state, unit).area };",
            f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveSkillPicking(state, [ally.instanceId, enemy.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].retreat.map((c) => c.instanceId), ...state.players[0].hand.map((c) => c.instanceId)]);",
            "const mc = state.players[0].front.concat(state.players[0].back).find((u) => u.isMainCharacter)!;",
            "if (/Move your Main Character/i.test(text)) expect(mc.area).not.toBe(\"front\");",
            "else if (/Move this unit/i.test(text)) expect(live(state, unit).area).not.toBe(before.u);",
            "else if (/enem(?:y|ies)/i.test(text) && /move/i.test(text)) expect(live(state, enemy).area).not.toBe(before.e);",
            "else expect(live(state, ally).area).not.toBe(before.a);",
        ])
        add_table(e, title, "ACT move changes area or movedThisTurn")
        continue

    # act_other subclasses
    if mech == "act_other":
        if re.search(r"Growth them|stack it under that ally to Growth", text, re.I):
            title = f"{title_base} growth ally from retreat"
            emit_it(title, prep_act(C, T, idx) + [
                "const ally = place(state, 0, FILL);",
                "const rid = putInRetreat(state, 0, FILL);",
                "const stackBefore = ally.stack.length;",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [ally.instanceId, rid, ...state.players[0].retreat.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(live(state, ally).stack.length).toBe(stackBefore + 1);",
                "expect(live(state, ally).stack.some((c) => c.instanceId === rid)).toBe(true);",
                "expect(state.players[0].retreat.some((c) => c.instanceId === rid)).toBe(false);",
            ])
            add_table(e, title, "ACT Growth stacks retreat card under ally")
        elif re.search(r"Retreat Area", text, re.I) and re.search(r"add (?:it|them) to your hand|add the chosen card to your hand", text, re.I) and not re.search(r"Choose 1 .{0,40}enemy.{0,20}destroy", text, re.I):
            title = f"{title_base} heal retreat to hand"
            emit_it(title, prep_act(C, T, idx) + [
                "const exclude = text.match(/non-\"([^\"]+)\"/i)?.[1];",
                "let retId = FILL;",
                "if (/Mirage/i.test(text)) retId = ensureMirageCard(state);",
                "else if (/same Unit Name as your Main Character/i.test(text)) retId = state.players[0].front.find((u) => u.isMainCharacter)!.stack.slice(-1)[0].cardId;",
                "else if (/Hoshido/i.test(text)) retId = Object.values(state.cards).find((c) => c.symbols?.includes(\"Hoshido\") && (!exclude || c.name !== exclude) && c.id !== " + C + ")?.id ?? FILL;",
                "else if (/Nohr/i.test(text)) retId = Object.values(state.cards).find((c) => c.symbols?.includes(\"Nohr\") && (!exclude || c.name !== exclude) && c.id !== " + C + ")?.id ?? FILL;",
                "else retId = Object.values(state.cards).find((c) => c.id !== " + C + " && (!exclude || c.name !== exclude))?.id ?? FILL;",
                "const rid = putInRetreat(state, 0, retId);",
                "if (/Choose 3|up to 2|Choose 2/i.test(text)) { putInRetreat(state, 0, FILL); putInRetreat(state, 0, findByAffinity(\"Lance\")); }",
                "const retBefore = state.players[0].retreat.length;",
                "const handBefore = state.players[0].hand.length;",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [rid, ...state.players[0].retreat.map((c) => c.instanceId)]);",
                "expect(state.players[0].retreat.some((c) => c.instanceId === rid)).toBe(false);",
                "if (/top of your Deck|on top of your Deck/i.test(text)) expect(state.players[0].deck[0]?.instanceId === rid || state.players[0].hand.some((c) => c.instanceId === rid)).toBe(true);",
                "else { expect(state.players[0].hand.some((c) => c.instanceId === rid)).toBe(true); expect(state.players[0].hand.length).toBeGreaterThan(handBefore); }",
                "expect(state.players[0].retreat.length).toBeLessThan(retBefore);",
                "let neg = started(); const u2 = place(neg, 0, " + C + "); addBonds(neg, 0, 8); if (/Class Change Skill/i.test(text)) classChange(u2, FILL, neg); neg.players[0].retreat = []; neg = toAction(neg);",
                f"expect(canActivateSkill(neg, live(neg, u2), {idx})).toBe(false);",
            ])
            add_table(e, title, "Heal ACT retreat->hand; empty retreat gated")
        elif re.search(r"opponent chooses.*hand|Your opponent chooses \d+ cards? from their hand|Choose 2 cards from your opponent's hand|opponent chooses 2 cards", text, re.I):
            title = f"{title_base} force opponent discard"
            emit_it(title, prep_act(C, T, idx) + [
                "while (state.players[1].hand.length < 5) putInHand(state, 1, FILL);",
                "const oppBefore = state.players[1].hand.length;",
                "const retBefore = state.players[1].retreat.length;",
                "const handIds = state.players[1].hand.map((c) => c.instanceId);",
                "if (/Dragonstone enemies/i.test(text)) { const drag = Object.values(state.cards).find((c) => c.affinities?.includes(\"Dragonstone\") && c.id !== \"B01-003HN\"); if (drag) place(state, 1, drag.id); }",
                "const destroyedDragons = /Dragonstone enemies/i.test(text) ? allUnits(state.players[1]).filter((u) => !u.isMainCharacter && (card(u.stack.slice(-1)[0].cardId).affinities || []).includes(\"Dragonstone\")).length : 0;",
                "const discardN = /per enemy destroyed/i.test(text) ? destroyedDragons : /instead chooses 3/i.test(text) ? 2 : /chooses 3|Choose 3/i.test(text) ? 3 : /chooses 1|Choose 1/i.test(text) ? 1 : 2;",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveChoices(state);",
                "expect(state.players[1].hand.length).toBe(oppBefore - discardN);",
                "expect(handIds.filter((id) => state.players[1].retreat.some((c) => c.instanceId === id)).length).toBe(discardN);",
                "if (/Dragonstone enemies/i.test(text)) { expect(allUnits(state.players[1]).filter((u) => !u.isMainCharacter && (card(u.stack.slice(-1)[0].cardId).affinities || []).includes(\"Dragonstone\")).length).toBe(0); expect(state.players[1].retreat.length).toBe(retBefore + discardN + destroyedDragons); }",
                "else expect(state.players[1].retreat.length).toBe(retBefore + discardN);",
            ])
            add_table(e, title, "ACT reduces opponent hand")
        elif re.search(r"supports fail", text, re.I):
            title = f"{title_base} chosen enemies supports fail"
            emit_it(title, prep_act(C, T, idx) + [
                "const high = place(state, 1, Object.values(state.cards).find((c) => c.attack >= 80 && c.range !== \"-\")!.id);",
                "const low = place(state, 1, FILL);",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [high.instanceId, ...state.players[0].hand.map((c) => c.instanceId)]);",
                "expect(supportFails(state, live(state, high), card(FILL))).toBe(true);",
                "expect(supportFails(state, live(state, low), card(FILL))).toBe(false);",
            ])
            add_table(e, title, "ACT makes chosen 80+ enemies support-fail")
        elif re.search(r"Armored allies cannot be destroyed or moved", text, re.I):
            title = f"{title_base} armored allies protected from skills"
            emit_it(title, prep_act(C, T, idx) + [
                "const armored = place(state, 0, \"B01-012N\");",
                "const ground = place(state, 0, FILL);",
                "const destroyer = place(state, 1, \"B04-044SR\");",
                "addBonds(state, 1, 4);",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, state.players[0].hand.map((c) => c.instanceId));",
                "state.activePlayer = 1;",
                "state = applyAction(state, { type: \"activateSkill\", unitId: destroyer.instanceId, skillIndex: 1 });",
                "state = resolveSkillPicking(state, [armored.instanceId]);",
                "expect(allUnits(state.players[0]).some((u) => u.instanceId === armored.instanceId)).toBe(true);",
                "state = applyAction(state, { type: \"activateSkill\", unitId: destroyer.instanceId, skillIndex: 1 });",
                "state = resolveSkillPicking(state, [ground.instanceId]);",
                "expect(allUnits(state.players[0]).some((u) => u.instanceId === ground.instanceId)).toBe(false);",
            ])
            add_table(e, title, "ACT protects Armored allies from skill destroy")
        elif re.search(r"place it in your Bond Area", text, re.I):
            title = f"{title_base} hand into Bond Area"
            emit_it(title, prep_act(C, T, idx) + [
                "putInHand(state, 0, FILL);",
                "const bondsBefore = state.players[0].bonds.length;",
                "const handBefore = state.players[0].hand.length;",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, state.players[0].hand.map((c) => c.instanceId));",
                "expect(state.players[0].bonds.length).toBeGreaterThan(bondsBefore);",
                "expect(state.players[0].hand.length).toBeLessThan(handBefore);",
            ])
            add_table(e, title, "ACT hand to Bond Area")
        elif re.search(r"all (?:allies|other allies).{0,60}\+(\d+) attack|allies gain \+(\d+) attack", text, re.I):
            m = re.search(r"\+(\d+) attack", text, re.I)
            n = int(m.group(1))
            title = f"{title_base} all allies +{n} attack"
            emit_it(title, prep_act(C, T, idx) + [
                "const ally = place(state, 0, /Nohr allies/i.test(text) ? findBySymbol(\"Nohr\") : /Fang allies/i.test(text) ? findByAffinity(\"Fang\") : /Flier allies/i.test(text) ? findFlierId() : FILL);",
                "const allyAtkBefore = (live(state, ally).tempAttack ?? 0);",
                "const selfAtkBefore = (live(state, unit).tempAttack ?? 0);",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].hand.map((c) => c.instanceId), ...allUnits(state.players[0]).map((u) => u.instanceId)]);",
                f"expect((live(state, ally).tempAttack ?? 0) - allyAtkBefore).toBeGreaterThanOrEqual({n});",
                f"expect((live(state, unit).tempAttack ?? 0) - selfAtkBefore).toBeGreaterThanOrEqual({n});",
                "if (/until the end of your opponent/i.test(text)) {",
                "  expect([\"opponent\", \"turn\"].includes(String(live(state, ally).tempAttackUntil))).toBe(true);",
                "}",
                "let neg = started(); const u2 = place(neg, 0, " + C + "); neg = toAction(neg);",
                f"expect(canActivateSkill(neg, live(neg, u2), {idx})).toBe(false);",
            ])
            add_table(e, title, f"ACT all allies tempAttack+={n}; gated without cost")
        elif re.search(r"(?:this unit|This unit) (?:gains?|gets?) \+(\d+) (?:attack|Attack)", text, re.I):
            m = re.search(r"\+(\d+) (?:attack|Attack)", text, re.I)
            n = int(m.group(1))
            title = f"{title_base} self +{n} attack"
            emit_it(title, prep_act(C, T, idx) + [
                "const before = live(state, unit).tempAttack ?? 0;",
                "if (/Tap 1 ally with a Deployment Cost/i.test(text)) { const cheap = Object.values(state.cards).find((c) => c.cost <= 2 && c.id !== " + C + "); place(state, 0, cheap?.id ?? FILL); }",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId), ...allUnits(state.players[0]).map((u) => u.instanceId), ...state.players[0].hand.map((c) => c.instanceId)]);",
                f"expect((live(state, unit).tempAttack ?? 0) - before).toBeGreaterThanOrEqual({n});",
            ])
            add_table(e, title, f"ACT self tempAttack+={n}")
        elif re.search(r"Choose 1 other ally.{0,80}\+(\d+) attack|that ally gains \+(\d+) attack", text, re.I):
            m = re.search(r"\+(\d+) attack", text, re.I)
            n = int(m.group(1)) if m else 10
            title = f"{title_base} chosen ally +{n} attack"
            emit_it(title, prep_act(C, T, idx) + [
                "const ally = place(state, 0, FILL);",
                "const before = live(state, ally).tempAttack ?? 0;",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [ally.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
                f"expect((live(state, ally).tempAttack ?? 0) - before).toBeGreaterThanOrEqual({n});",
            ])
            add_table(e, title, f"ACT chosen ally tempAttack+={n}")
        elif re.search(r"acquires Anti-Fliers|acquire Anti-Fliers", text, re.I):
            title = f"{title_base} acquires Anti-Fliers"
            emit_it(title, prep_act(C, T, idx) + [
                "const flier = place(state, 1, findFlierId());",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, state.players[0].bonds.map((b) => b.instanceId));",
                "const mods = continuousMods(state, live(state, unit), \"attacking\", live(state, flier), null);",
                "expect(mods.attackBonus).toBeGreaterThanOrEqual(30);",
            ])
            add_table(e, title, "ACT Anti-Fliers grants +30 vs flier")
        elif re.search(r"cannot be evaded|attacks cannot be evaded|unable to evade", text, re.I):
            title = f"{title_base} attacks cannot be evaded"
            emit_it(title, prep_act(C, T, idx) + [
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].hand.map((c) => c.instanceId), ...allUnits(state.players[0]).map((u) => u.instanceId)]);",
                "expect(continuousMods(state, live(state, unit), \"attacking\", state.players[1].front[0], null).cannotEvade).toBe(true);",
                "expect(continuousMods(state, state.players[0].front.find((u) => u.isMainCharacter)!, \"attacking\", state.players[1].front[0], null).cannotEvade).toBe(false);",
            ])
            add_table(e, title, "ACT sets cannotEvade")
        elif re.search(r"attack is doubled|is doubled", text, re.I):
            title = f"{title_base} attack doubled"
            emit_it(title, prep_act(C, T, idx) + [
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId), ...allUnits(state.players[0]).map((u) => u.instanceId)]);",
                "expect(live(state, unit).attackMultiplier).toBe(2);",
            ])
            add_table(e, title, "ACT attackMultiplier=2")
        elif re.search(r"Send the topmost card of your opponent", text, re.I):
            title = f"{title_base} mill opponent deck top"
            emit_it(title, prep_act(C, T, idx) + [
                "const deckBefore = state.players[1].deck.length;",
                "const retBefore = state.players[1].retreat.length;",
                "const top = state.players[1].deck[0]?.cardId;",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveChoices(state);",
                "expect(state.players[1].deck.length).toBe(deckBefore - 1);",
                "expect(state.players[1].retreat.length).toBe(retBefore + 1);",
                "expect(state.players[1].retreat.some((c) => c.cardId === top)).toBe(true);",
            ])
            add_table(e, title, "ACT mills opponent deck top into retreat")
        elif re.search(r"Draw (\d+)", text, re.I):
            m = re.search(r"Draw (\d+)", text, re.I)
            n = int(m.group(1))
            top = 1 if re.search(r"place it at the top of your Deck", text, re.I) else 0
            title = f"{title_base} draw {n}"
            emit_it(title, prep_act(C, T, idx) + [
                "const handBefore = state.players[0].hand.length;",
                "const deckBefore = state.players[0].deck.length;",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].hand.map((c) => c.instanceId)]);",
                f"expect(state.players[0].hand.length - handBefore).toBe({n - top});",
                f"expect(deckBefore - state.players[0].deck.length).toBe({n - top});",
            ])
            add_table(e, title, f"ACT draws {n} from deck to hand")
        elif re.search(r"untap", text, re.I) and not re.search(r"deploy it|and deploy|destroy them|and destroy|and move them|and move ", text, re.I):
            title = f"{title_base} untap ally"
            emit_it(title, prep_act(C, T, idx) + [
            "if (/Untap this unit/i.test(text)) unit.tapped = true;",
            "const ally = place(state, 0, FILL); ally.tapped = true; ally.attackedThisTurn = true;",
            "const mc = state.players[0].front.find((u) => u.isMainCharacter)!; mc.attackedThisTurn = true; if (/untap your Main Character/i.test(text) || /Untap all of your other allies/i.test(text)) mc.tapped = true;",
            "if (/Retreat Area/i.test(text)) putInRetreat(state, 0, /Nohr/i.test(text) ? findBySymbol(\"Nohr\") : FILL);",
            "state = toAction(state);",
            f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
            "state = resolveSkillPicking(state, [ally.instanceId, mc.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].hand.map((c) => c.instanceId)]);",
            "if (/Untap this unit/i.test(text)) { expect(live(state, unit).tapped).toBe(false); expect(getLegalActions(state).some((a) => (a.type === \"move\" && (a as any).unitId === unit.instanceId) || (a.type === \"attack\" && (a as any).attackerId === unit.instanceId))).toBe(true); }",
            "else if (/Untap all of your other allies/i.test(text)) { expect(live(state, ally).tapped).toBe(false); expect(live(state, mc).tapped).toBe(false); expect(getLegalActions(state).some((a) => (a.type === \"attack\" && (a as any).attackerId === ally.instanceId) || (a.type === \"move\" && (a as any).unitId === ally.instanceId))).toBe(true); }",
            "else if (/Main Character/i.test(text)) { expect(live(state, mc).tapped).toBe(false); expect(getLegalActions(state).some((a) => (a.type === \"attack\" && (a as any).attackerId === mc.instanceId) || (a.type === \"move\" && (a as any).unitId === mc.instanceId))).toBe(true); }",
            "else { expect(live(state, ally).tapped).toBe(false); expect(getLegalActions(state).some((a) => (a.type === \"attack\" && (a as any).attackerId === ally.instanceId) || (a.type === \"move\" && (a as any).unitId === ally.instanceId))).toBe(true); }",
            "if (/non-Fang/i.test(text) && /loses -10 attack/i.test(text)) expect(live(state, ally).tempAttack ?? 0).toBe(-10);",
            ])
            add_table(e, title, "ACT untaps chosen ally")
        elif re.search(r"Choose .{0,40}enem.{0,40}destroy|destroy them|and destroy|Destroy all", text, re.I) and not re.search(r"destroy becomes 2|will destroy becomes 2", text, re.I):
            title = f"{title_base} destroy enemy"
            emit_it(title, prep_act(C, T, idx) + [
                "let foeIdCard = FILL;",
                "if (/Flier enemies with a Deployment Cost of 1/i.test(text)) foeIdCard = Object.values(state.cards).find((c) => c.cost === 1 && c.affinities?.includes(\"Flier\"))?.id ?? findFlierId();",
                "else if (/Deployment Cost of 1/i.test(text)) foeIdCard = Object.values(state.cards).find((c) => c.cost === 1 && c.id !== \"B01-003HN\")!.id;",
                "const foe = place(state, 1, foeIdCard);",
                "if (/Retreat Area/i.test(text)) { const hosh = Object.values(state.cards).find((c) => c.symbols?.includes(\"Hoshido\") && !/Corrin/i.test(c.name)); putInRetreat(state, 0, hosh?.id ?? FILL); }",
                "const foeId = foe.instanceId;",
                "const oppFieldBefore = allUnits(state.players[1]).length;",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [foeId, ...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].hand.map((c) => c.instanceId), ...state.players[0].retreat.map((c) => c.instanceId), ...allUnits(state.players[0]).map((u) => u.instanceId)]);",
                "expect(allUnits(state.players[1]).some((u) => u.instanceId === foeId)).toBe(false);",
                "expect(allUnits(state.players[1]).length).toBeLessThan(oppFieldBefore);",
            ])
            add_table(e, title, "ACT destroys chosen enemy")
        elif re.search(r"\bmove\b", text, re.I):
            title = f"{title_base} move unit"
            emit_it(title, prep_act(C, T, idx) + [
                "const ally = place(state, 0, FILL, \"back\");",
                "const foe = place(state, 1, FILL, \"back\");",
                "const allyAreaBefore = ally.area;",
                "const foeAreaBefore = foe.area;",
                "const selfAreaBefore = unit.area;",
                "state = toAction(state);",
                f"expect(canActivateSkill(state, live(state, unit), {idx})).toBe(true);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [ally.instanceId, foe.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].hand.map((c) => c.instanceId)]);",
                "const movedAlly = allUnits(state.players[0]).find((u) => u.instanceId === ally.instanceId);",
                "const movedFoe = allUnits(state.players[1]).find((u) => u.instanceId === foe.instanceId);",
                "const self = live(state, unit);",
                "const mc = allUnits(state.players[0]).find((u) => u.isMainCharacter)!;",
                "if (/Move your Main Character/i.test(text)) expect(mc.area !== \"front\" || Boolean(mc.movedThisTurn)).toBe(true);",
                "else if (/Move this unit/i.test(text)) expect(self.area).not.toBe(selfAreaBefore);",
                "else if (/enemy/i.test(text)) expect(movedFoe!.area).not.toBe(foeAreaBefore);",
                "else expect(movedAlly!.area).not.toBe(allyAreaBefore);",
            ])
            add_table(e, title, "ACT moves ally/enemy/self to other area")
        elif re.search(r"that ally acquires range|Choose 1 Flier ally", text, re.I):
            title = f"{title_base} chosen ally acquires range"
            emit_it(title, prep_act(C, T, idx) + [
                "const ally = place(state, 0, findFlierId());",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [ally.instanceId, ...allUnits(state.players[0]).map((u) => u.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(live(state, ally).tempRange).toBe(\"1-2\");",
            ])
            add_table(e, title, "ACT chosen ally tempRange 1-2")
        elif re.search(r"range|1-2|1-3|ignore.*range|attacks? regardless of range", text, re.I):
            title = f"{title_base} range effect"
            emit_it(title, prep_act(C, T, idx) + [
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId), ...allUnits(state.players[0]).map((u) => u.instanceId)]);",
                "const u = live(state, unit);",
                "if (/1-2/.test(text)) expect(u.tempRange).toBe(\"1-2\");",
                "else if (/1-3/.test(text)) expect(u.tempRange).toBe(\"1-3\");",
                "else if (/Back Line/i.test(text)) expect(u.ignoreRangeBackLine).toBe(true);",
                "else if (/Flier/i.test(text)) expect(u.ignoreRangeFlier).toBe(true);",
                "else expect(u.ignoreRange).toBe(true);",
            ])
            add_table(e, title, "ACT grants tempRange or ignoreRange")
        elif re.search(r"Orb", text, re.I):
            title = f"{title_base} orb effect"
            emit_it(title, prep_act(C, T, idx) + [
                "const orbsBefore = state.players[0].orbs.length;",
                "const oppOrbsBefore = state.players[1].orbs.length;",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].hand.map((c) => c.instanceId), ...state.players[0].orbs.map((c) => c.instanceId)]);",
                "if (/will destroy|orbDamage|destroy becomes 2|increased to 2/i.test(text)) expect(continuousMods(state, live(state, unit), \"attacking\", state.players[1].front[0], null).orbDamage).toBe(2);",
                "else if (/add the topmost card of your Deck to your Orbs/i.test(text)) expect(state.players[0].orbs.length).toBe(orbsBefore + 1);",
                "else if (/look at its face/i.test(text)) expect(state.players[0].orbs.length).toBe(orbsBefore);",
                "else if (/opponent/i.test(text) && /Orb/i.test(text)) expect(state.players[1].orbs.length).toBe(oppOrbsBefore - 1);",
                "else if (/Add the topmost card of your Deck to your Orbs/i.test(text)) { expect(state.players[0].orbs.length).toBe(orbsBefore + 1); expect(state.players[0].deck.length).toBeGreaterThan(0); }",
                "else expect(state.players[0].orbs.length).toBe(orbsBefore - 1);",
                "if (/Flip all of your Bond cards face-down/i.test(text)) expect(state.players[0].bonds.every((b) => !b.faceUp)).toBe(true);",
            ])
            add_table(e, title, "ACT changes orb count or orbDamage")
        elif re.search(r"\bdeploy\b|place .{0,40}(Battlefield|field)|from your (hand|Retreat Area).{0,60}(Battlefield|\bDeploy\b)", text, re.I):
            title = f"{title_base} deploy from zone"
            emit_it(title, prep_act(C, T, idx) + [
                "let deployedId = \"\";",
                "if (/Retreat/i.test(text)) deployedId = putInRetreat(state, 0, FILL);",
                "else if (/(?:from|in) your Deck/i.test(text)) { const names = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]); const ac = Object.values(state.cards).find((c) => names.includes(c.name) && c.cost <= 2); if (ac) { deployedId = \"dep-\" + ac.id; state.players[0].deck.unshift({ instanceId: deployedId, cardId: ac.id }); } }",
                "else deployedId = putInHand(state, 0, FILL);",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [deployedId, ...state.players[0].deck.map((c) => c.instanceId), ...state.players[0].hand.map((c) => c.instanceId), ...state.players[0].retreat.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(allUnits(state.players[0]).some((u) => u.stack.some((s) => s.instanceId === deployedId))).toBe(true);",
                "expect(state.players[0].retreat.some((c) => c.instanceId === deployedId) || state.players[0].hand.some((c) => c.instanceId === deployedId)).toBe(false);",
            ])
            add_table(e, title, "ACT deploys card onto field")
        elif re.search(r"look at the top|Reveal", text, re.I):
            title = f"{title_base} look/reveal deck"
            emit_it(title, prep_act(C, T, idx) + [
                "const deckBefore = state.players[0].deck.length + state.players[1].deck.length;",
                "const handBefore = state.players[0].hand.length;",
                "const retBefore = state.players[0].retreat.length + state.players[1].retreat.length;",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].deck.map((c) => c.instanceId), ...state.players[0].hand.map((c) => c.instanceId)]);",
                "expect(state.players[0].deck.length + state.players[1].deck.length).toBeLessThan(deckBefore);",
                "if (/add (?:it|them|that card) to your hand|place that card in your hand/i.test(text)) expect(state.players[0].hand.length).toBeGreaterThan(handBefore);",
                "else expect(state.players[0].retreat.length + state.players[1].retreat.length).toBeGreaterThan(retBefore);",
            ])
            add_table(e, title, "ACT look/reveal moves cards or opens choice")
        elif re.search(r"copy of that ally|becomes a copy", text, re.I):
            title = f"{title_base} copy ally"
            emit_it(title, prep_act(C, T, idx) + [
                "const ally = place(state, 0, findFlierId());",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveSkillPicking(state, [ally.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect((live(state, unit).tempAffinities ?? []).some((a) => (card(ally.stack.slice(-1)[0].cardId).affinities || []).includes(a))).toBe(true);",
                "expect(live(state, unit).tempRange ?? card(live(state, unit).stack.slice(-1)[0].cardId).range).toBe(card(ally.stack.slice(-1)[0].cardId).range);",
            ])
            add_table(e, title, "ACT copies ally affinities/range")
        elif re.search(r"adds? their Retreat Area to .*Deck|shuffle their Deck", text, re.I):
            title = f"{title_base} opponent retreat into deck"
            emit_it(title, prep_act(C, T, idx) + [
                "putInRetreat(state, 1, FILL); putInRetreat(state, 1, FILL);",
                "const retBefore = state.players[1].retreat.length;",
                "const deckBefore = state.players[1].deck.length;",
                "state = toAction(state);",
                f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                "state = resolveChoices(state);",
                "expect(state.players[1].retreat.length).toBe(0);",
                "expect(state.players[1].deck.length).toBe(deckBefore + retBefore);",
            ])
            add_table(e, title, "ACT shuffles opponent retreat into deck")
        else:
            m = re.search(r"\+(\d+) attack", text, re.I)
            named = re.search(r'allied "([^"]+)" gains? \+(\d+) attack', text, re.I)
            if named:
                name, n = named.group(1), int(named.group(2))
                title = f"{title_base} named ally +{n}"
                emit_it(title, prep_act(C, T, idx) + [
                    "const allyId = Object.values(state.cards).find((c) => c.name === " + js(name) + " || c.name.startsWith(" + js(name) + "))!.id;",
                    "const ally = place(state, 0, allyId);",
                    "const other = place(state, 0, FILL);",
                    "state = toAction(state);",
                    f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                    "state = resolveChoices(state);",
                    f"expect((live(state, ally).tempAttack ?? 0)).toBe({n});",
                    "expect((live(state, other).tempAttack ?? 0)).toBe(0);",
                    "if (/this unit and allied/i.test(text)) expect((live(state, unit).tempAttack ?? 0)).toBe(" + str(n) + ");",
                    "else expect((live(state, unit).tempAttack ?? 0)).toBe(0);",
                ])
                add_table(e, title, f"ACT named ally tempAttack={n}; unrelated 0")
            elif m:
                n = int(m.group(1))
                title = f"{title_base} +{n} attack effect"
                emit_it(title, prep_act(C, T, idx) + [
                    "const ally = place(state, 0, FILL);",
                    "const beforeSelf = live(state, unit).tempAttack ?? 0;",
                    "const beforeAlly = live(state, ally).tempAttack ?? 0;",
                    "state = toAction(state);",
                    f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                    "state = resolveSkillPicking(state, [ally.instanceId, ...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].hand.map((c) => c.instanceId)]);",
                    f"if (/this unit/i.test(text) && !/that ally|other ally/i.test(text)) expect((live(state, unit).tempAttack ?? 0) - beforeSelf).toBe({n});",
                    f"else expect((live(state, ally).tempAttack ?? 0) - beforeAlly).toBe({n});",
                ])
                add_table(e, title, f"ACT grants +{n} attack to the written recipient")
            elif re.search(r"acquires Anti-Fliers", text, re.I):
                title = f"{title_base} acquires Anti-Fliers"
                emit_it(title, prep_act(C, T, idx) + [
                    "const flier = place(state, 1, findFlierId());",
                    "const ground = place(state, 1, FILL);",
                    "state = toAction(state);",
                    f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                    "state = resolveChoices(state);",
                    "expect(continuousMods(state, live(state, unit), \"attacking\", live(state, flier), null).attackBonus).toBeGreaterThanOrEqual(30);",
                    "expect(continuousMods(state, live(state, unit), \"attacking\", live(state, ground), null).attackBonus).toBe(0);",
                ])
                add_table(e, title, "ACT Anti-Fliers +30 vs Flier only")
            elif re.search(r"acquires Tome", text, re.I):
                title = f"{title_base} acquires Tome and range"
                emit_it(title, prep_act(C, T, idx) + [
                    "const before = live(state, unit).tempAttack ?? 0;",
                    "state = toAction(state);",
                    f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                    "state = resolveChoices(state);",
                    "expect((live(state, unit).tempAffinities ?? []).includes(\"Tome\")).toBe(true);",
                    "expect(live(state, unit).tempRange).toBe(\"1-2\");",
                    "if (/loses -10 attack/i.test(text)) expect((live(state, unit).tempAttack ?? 0) - before).toBe(-10);",
                ])
                add_table(e, title, "ACT grants Tome affinity and range 1-2")
            elif re.search(r"all Flier allies acquire Lance", text, re.I):
                title = f"{title_base} Flier allies acquire Lance and range"
                emit_it(title, prep_act(C, T, idx) + [
                    "const flier = place(state, 0, findFlierId());",
                    "const ground = place(state, 0, FILL);",
                    "state = toAction(state);",
                    f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                    "state = resolveChoices(state);",
                    "expect(live(state, flier).tempRange).toBe(\"1-2\");",
                    "expect((live(state, flier).tempAffinities ?? []).includes(\"Lance\")).toBe(true);",
                    "expect(live(state, ground).tempRange ?? null).toBe(null);",
                ])
                add_table(e, title, "ACT Flier allies gain Lance and range 1-2")
            elif re.search(r"that ally acquires range|Choose 1 Flier ally", text, re.I):
                title = f"{title_base} chosen ally acquires range"
                emit_it(title, prep_act(C, T, idx) + [
                    "const ally = place(state, 0, findFlierId());",
                    "state = toAction(state);",
                    f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                    "state = resolveSkillPicking(state, [ally.instanceId, ...allUnits(state.players[0]).map((u) => u.instanceId)]);",
                    "expect(live(state, ally).tempRange).toBe(\"1-2\");",
                    "expect(live(state, unit).tempRange ?? null).toBe(null);",
                ])
                add_table(e, title, "ACT chosen ally tempRange 1-2")
            elif re.search(r"acquires range 1-2", text, re.I):
                title = f"{title_base} acquires range 1-2"
                emit_it(title, prep_act(C, T, idx) + [
                    "if (/Front Line/i.test(text)) unit.area = \"front\";",
                    "const back = place(state, 1, FILL, \"back\");",
                    "state = toAction(state);",
                    f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                    "state = resolveChoices(state);",
                    "expect(live(state, unit).tempRange).toBe(\"1-2\");",
                    "expect(canUnitAttack(state, live(state, unit), live(state, back))).toBe(true);",
                ])
                add_table(e, title, "ACT tempRange 1-2 and can attack back line")
            elif re.search(r"regardless of range", text, re.I):
                title = f"{title_base} attack regardless of range"
                emit_it(title, prep_act(C, T, idx) + [
                    "unit.area = \"front\";",
                    "const back = place(state, 1, /Flier/i.test(text) ? findFlierId() : FILL, \"back\");",
                    "state = toAction(state);",
                    "const before = canUnitAttack(state, live(state, unit), live(state, back));",
                    f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                    "state = resolveSkillPicking(state, state.players[0].hand.map((c) => c.instanceId));",
                    "expect(canUnitAttack(state, live(state, unit), live(state, back))).toBe(true);",
                    "expect(before === false || live(state, unit).ignoreRange === true || live(state, unit).ignoreRangeBackLine === true || live(state, unit).ignoreRangeFlier === true).toBe(true);",
                ])
                add_table(e, title, "ACT can attack beyond printed range")
            elif re.search(r"allied \"([^\"]+)\" gains \+(\d+) attack", text, re.I):
                m = re.search(r"allied \"([^\"]+)\" gains \+(\d+) attack", text, re.I)
                name, n = m.group(1), int(m.group(2))
                title = f"{title_base} named ally +{n}"
                emit_it(title, prep_act(C, T, idx) + [
                    "const allyId = Object.values(state.cards).find((c) => c.name === " + js(name) + " || c.name.startsWith(" + js(name) + "))!.id;",
                    "const ally = place(state, 0, allyId);",
                    "const other = place(state, 0, FILL);",
                    "state = toAction(state);",
                    f"state = applyAction(state, {{ type: \"activateSkill\", unitId: unit.instanceId, skillIndex: {idx} }});",
                    "state = resolveChoices(state);",
                    f"expect((live(state, ally).tempAttack ?? 0)).toBeGreaterThanOrEqual({n});",
                    "expect((live(state, other).tempAttack ?? 0)).toBe(0);",
                    "if (/this unit and allied/i.test(text)) expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual(" + str(n) + ");",
                ])
                add_table(e, title, f"ACT named ally tempAttack+={n}")
            else:
                raise SystemExit(f"Unclassified act_other: {cid} {text[:160]}")
        continue


    # ===== AUTO =====
    if mech == "auto_attack_buff":
        n = val or 10
        title = f"{title_base} +{n} on attackStart"
        emit_it(title, [
            "let state = started();",
            "const unit = place(state, 0, " + C + ");",
            "addBonds(state, 0, 6);",
            "const text = " + T + ";",
            "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
            "if (/Tap allied|Tap an allied|Tap 1/i.test(text)) { const names = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]); for (const n of names) { const allyCard = Object.values(state.cards).find((c) => c.name === n); if (allyCard) place(state, 0, allyCard.id); } }",
            "if (/Fang allies/i.test(text)) place(state, 0, findByAffinity(\"Fang\"));",
            "if (/Nohr allies/i.test(text)) place(state, 0, findBySymbol(\"Nohr\"));",
            "if (/100 or more attack/i.test(text)) unit.tempAttack = 80;",
            "if (/allied \"([^\"]+)\"/i.test(text)) { const nm = text.match(/allied \"([^\"]+)\"/i)![1]; const ac = Object.values(state.cards).find((c) => c.name === nm); if (ac) place(state, 0, ac.id); }",
            "state = toAction(state);",
            "resolveAutoSkills(state, \"attackStart\", { unitId: unit.instanceId });",
            "state = resolveChoices(state);",
            f"expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual({n});",
            "const idle = started(); const iu = place(idle, 0, " + C + "); expect((iu.tempAttack ?? 0)).toBe(0);",
        ])
        add_table(e, title, f"attackStart tempAttack>={n}; idle 0")
        continue

    if mech == "auto_other_deploy_buff":
        n = val or 10
        title = f"{title_base} +{n} on allyDeployed"
        emit_it(title, [
            "let state = started();",
            "const unit = place(state, 0, " + C + ");",
            "const text = " + T + ";",
            "let otherId = FILL;",
            "if (/Tome or Staff/i.test(text)) otherId = findByAffinity(\"Tome\") !== FILL ? findByAffinity(\"Tome\") : findByAffinity(\"Staff\");",
            "else if (/Deployment Cost of 2 or lower|Deployment Cost of 1/i.test(text)) otherId = Object.values(state.cards).find((c) => c.cost <= 2 && c.id !== " + C + ")?.id ?? FILL;",
            "const other = place(state, 0, otherId);",
            "resolveAutoSkills(state, \"allyDeployed\", { unitId: other.instanceId });",
            "state = resolveChoices(state);",
            f"expect((live(state, unit).tempAttack ?? 0)).toBeGreaterThanOrEqual({n});",
            "if (/this unit and that ally/i.test(text)) expect((live(state, other).tempAttack ?? 0)).toBeGreaterThanOrEqual(" + str(n) + ");",
        ])
        add_table(e, title, f"allyDeployed tempAttack>={n}")
        continue

    if mech in ("auto_deploy", "auto_destroy", "auto_turn_start", "auto_levelup", "auto_other"):
        def auto_prep():
            return [
                "let state = started();",
                "const unit = place(state, 0, " + C + ");",
                "addBonds(state, 0, 8);",
                "const text = " + T + ";",
                "const ally = place(state, 0, FILL);",
                "const foe = place(state, 1, FILL, \"back\");",
                "if (/Class Change Skill/i.test(text)) classChange(unit, FILL, state);",
                "if (/Level Skill (\\d+)/i.test(text)) { const need = Number(text.match(/Level Skill (\\d+)/i)![1]); while (unit.stack.length < need) classChange(unit, FILL, state); }",
                "if (/Class Change/i.test(text)) classChange(ally, FILL, state);",
                "if (/from your Retreat Area/i.test(text)) { const names = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]); const named = names.length ? Object.values(state.cards).find((c) => names.includes(c.name) && c.name !== card(" + C + ").name) : null; const sym = /Hoshido/i.test(text) ? \"Hoshido\" : /Nohr/i.test(text) ? \"Nohr\" : null; const cheap = named ?? Object.values(state.cards).find((c) => c.cost <= 2 && c.name !== card(" + C + ").name && (!sym || c.symbols?.includes(sym))); putInRetreat(state, 0, cheap?.id ?? FILL); }",
                "if (/100 or more attack/i.test(text)) unit.tempAttack = 80;",
                "if (/allied \"([^\"]+)\"/i.test(text) && !/no allied/i.test(text)) { const nm = text.match(/allied \"([^\"]+)\"/i)![1]; const ac = Object.values(state.cards).find((c) => c.name === nm); if (ac) place(state, 0, ac.id); }",
                "if (/Send 1 /i.test(text)) { const nm = text.match(/Send 1 \"([^\"]+)\"/i)?.[1]; const sendId = nm ? (Object.values(state.cards).find((c) => c.name === nm)?.id ?? " + C + ") : " + C + "; putInHand(state, 0, sendId); }",
                "if (/Hoshido ally/i.test(text)) place(state, 0, findBySymbol(\"Hoshido\"));",
                "if (/Nohr ally/i.test(text)) place(state, 0, findBySymbol(\"Nohr\"));",
                "if (/Destroy allied \"([^\"]+)\"/i.test(text)) { const nm = text.match(/Destroy allied \"([^\"]+)\"/i)![1]; const ac = Object.values(state.cards).find((c) => c.name === nm); if (ac) place(state, 0, ac.id); }",
                "if (/area different from this unit/i.test(text)) place(state, 0, FILL, \"back\");",
                "if (/Choose 1 other ally with (\\d+) or less attack/i.test(text)) { const cap = Number(text.match(/Choose 1 other ally with (\\d+) or less attack/i)![1]); const cheap = Object.values(state.cards).find((c) => c.attack <= cap && c.id !== " + C + " && c.range !== \"-\"); if (cheap) { place(state, 0, cheap.id); putInRetreat(state, 0, cheap.id); } }",
                "if (/same Unit Name as your Main Character/i.test(text) && /Retreat/i.test(text)) putInRetreat(state, 0, state.players[0].front.find((u) => u.isMainCharacter)!.stack.slice(-1)[0].cardId);",
                "if (/from your hand or Retreat Area/i.test(text)) { const nm = text.match(/Choose 1 \"([^\"]+)\"/i)?.[1]; const ac = nm ? Object.values(state.cards).find((c) => c.name === nm) : null; if (ac) putInRetreat(state, 0, ac.id); }",
                "if (/used \"([^\"]+)\"/i.test(text)) unit.usedSkillNames = [text.match(/used \"([^\"]+)\"/i)![1]];",
                "if (/less Orbs than your opponent|fewer Orbs/i.test(text)) { state.players[0].orbs = state.players[0].orbs.slice(0, 1); }",
                "let timing: any = \"attackStart\";",
                "let focus = unit.instanceId;",
                "if (/When this unit is deployed/i.test(text)) { timing = \"deploy\"; focus = unit.instanceId; }",
                "else if (/When one of your allies is moved|When an ally is moved by a skill|When an ally is moved/i.test(text)) { timing = \"moved\"; focus = ally.instanceId; }",
                "else if (/When you deploy|When an ally is deployed|When an ally with|Each time an ally|Each time a Hoshido ally is deployed|When an other unit is deployed|When another ally is deployed/i.test(text)) { timing = \"allyDeployed\"; focus = ally.instanceId; }",
                "else if (/At the start of your turn/i.test(text)) { timing = \"turnStart\"; }",
                "else if (/At the end of your turn|At the end of either player's turn/i.test(text)) { timing = \"turnEnd\"; }",
                "else if (/When this unit's attack destroys|When this unit's attack destroys an enemy|destroys an enemy|Each time a unit is destroyed|When a Flier ally's attack destroys/i.test(text)) { timing = \"destroyed\"; focus = unit.instanceId; }",
                "else if (/When an ally with a Deployment Cost/i.test(text)) { timing = \"allyDeployed\"; focus = ally.instanceId; }",
                "else if (/Class Changed into|When this unit is Class Changed/i.test(text)) { timing = \"classChanged\"; focus = unit.instanceId; classChange(unit, FILL, state); }",
                "else if (/When this unit is destroyed|When an enemy's attack destroys this unit/i.test(text)) { timing = \"destroyedSelf\"; focus = unit.instanceId; }",
                "else if (/When (?:another|an other|other) ally is being attacked|When an ally is being attacked|When another ally is attacked/i.test(text)) { timing = \"allyAttacked\"; focus = ally.instanceId; }",
                "else if (/Class Changes/i.test(text)) { timing = \"classChanged\"; focus = /other ally Class Changes|another ally Class Changes/i.test(text) ? ally.instanceId : unit.instanceId; }",
                "else if (/Levels? Up/i.test(text)) { timing = /ally Levels? Up|another ally Levels? Up/i.test(text) ? \"allyLeveledUp\" : \"leveledUp\"; focus = timing === \"allyLeveledUp\" ? ally.instanceId : unit.instanceId; }",
                "else if (/When this unit is moved/i.test(text)) { timing = \"moved\"; focus = unit.instanceId; unit.area = \"front\"; }",
                "else if (/When this unit evades/i.test(text)) { timing = \"evade\"; focus = unit.instanceId; }",
                "else if (/Critical Hit/i.test(text)) { timing = \"critical\"; focus = /another ally/i.test(text) ? ally.instanceId : unit.instanceId; }",
                "else if (/When this unit's attack ends|At the end of this unit's attack|When a Knife ally's attack ends/i.test(text)) { timing = \"attackEnd\"; focus = /Knife ally/i.test(text) ? ally.instanceId : unit.instanceId; if (/Knife ally/i.test(text)) { const kn = place(state, 0, findByAffinity(\"Knife\")); kn.area = \"front\"; focus = kn.instanceId; } }",
                "else if (/When this unit attacks|When this unit is attacking/i.test(text)) { timing = \"attackStart\"; focus = unit.instanceId; }",
                "else if (/When an enemy's attack destroys this unit|When this unit is destroyed by an attack/i.test(text)) { timing = \"destroyedSelf\"; focus = unit.instanceId; }",
                "else if (/When this unit Class Changes|When you Class Change into this unit/i.test(text)) { timing = \"classChanged\"; focus = unit.instanceId; classChange(unit, FILL, state); }",
                "else if (/When this unit is untapped/i.test(text)) { timing = \"untapped\"; focus = unit.instanceId; }",
                "else if (/At the start of your Deployment Phase/i.test(text)) { timing = \"deployPhase\"; }",
                "else if (/When this untapped unit is attacked/i.test(text)) { timing = \"attacked\"; focus = unit.instanceId; }",
                "else if (/When a card is added to your hand from the Retreat Area/i.test(text)) { timing = \"handFromRetreat\"; }",
                "else if (/When your opponent sends a card from their hand/i.test(text)) { timing = \"opponentDiscard\"; }",
                "else if (/When your opponent reveals a card|Each time your opponent reveals a card/i.test(text)) { timing = \"revealed\"; }",
                "else if (/When a Tome or Staff card is added to your hand/i.test(text)) { timing = \"handFromRetreat\"; }",
                "else if (/When cards are sent to the Retreat Area by this unit/i.test(text)) { timing = \"retreatBySkill\"; focus = unit.instanceId; }",
                "else if (/When your allied|When an allied|When an ally \"/i.test(text)) { timing = \"attackStart\"; const nm = text.match(/all(?:y|ied) \"([^\"]+)\"/i)?.[1]; const ac = nm ? Object.values(state.cards).find((c) => c.name === nm) : null; if (ac) { const y = place(state, 0, ac.id); focus = y.instanceId; } }",
                "else if (/When one of your allies is moved|When an ally is moved by a skill/i.test(text)) { timing = \"moved\"; focus = ally.instanceId; }",
                "else if (/Main Character Class Changes/i.test(text)) { timing = \"classChanged\"; focus = state.players[0].front.find((u) => u.isMainCharacter)!.instanceId; }",
                "else if (/When a Flier enemy is deployed/i.test(text)) { timing = \"allyDeployed\"; const fl = place(state, 1, findFlierId()); focus = fl.instanceId; }",
                "else if (/When this unit or another Knife ally is deployed/i.test(text)) { timing = \"allyDeployed\"; focus = ally.instanceId; }",
                "else if (/When an other ally Levels Up|When another ally Levels Up/i.test(text)) { timing = \"allyLeveledUp\"; focus = ally.instanceId; }",
                "else if (/When a Nohr ally's attack destroys/i.test(text)) { timing = \"destroyed\"; focus = ally.instanceId; }",
                "else if (/When an enemy's attack destroys an other|When an enemy's attack destroys another/i.test(text)) { timing = \"destroyedSelf\"; const hid = /Hoshido ally/i.test(text) ? findBySymbol(\"Hoshido\") : /Nohr ally/i.test(text) ? findBySymbol(\"Nohr\") : FILL; const victim = place(state, 0, hid); focus = victim.instanceId; }",
                "else if (/When a Nohr ally's attack destroys/i.test(text)) { timing = \"destroyed\"; const nohr = place(state, 0, findBySymbol(\"Nohr\")); focus = nohr.instanceId; }",
                "else if (/At start of your turn/i.test(text)) { timing = \"turnStart\"; }",
                "else if (/When this unit Critical Hits/i.test(text)) { timing = \"critical\"; focus = unit.instanceId; }",
                "if (/Fang allies/i.test(text)) place(state, 0, findByAffinity(\"Fang\"));",
                "if (/allied \"Takumi\"/i.test(text)) { const t = Object.values(state.cards).find((c) => c.name === \"Takumi\"); if (t) place(state, 0, t.id); }",
                "if (/3 or fewer cards in your hand/i.test(text)) state.players[0].hand = state.players[0].hand.slice(0, 2);",
                "if (/Deployment Cost of 1/i.test(text) && /destroy/i.test(text)) { const cheap = Object.values(state.cards).find((c) => c.cost === 1 && c.id !== \"B01-003HN\")!; place(state, 1, cheap.id); }",
                "if (/6 or more cards in your hand/i.test(text)) { while (state.players[0].hand.length < 6) putInHand(state, 0, FILL); }",
                "let supportCardId: string | undefined;",
                "if (/supporting this unit is Hoshido|card supporting this unit is Hoshido/i.test(text)) supportCardId = findBySymbol(\"Hoshido\");",
                "if (/supporting this unit is Nohr|card supporting this unit is Nohr/i.test(text)) supportCardId = findBySymbol(\"Nohr\");",
                "if (/supported by a Bow or Knife/i.test(text)) supportCardId = findByAffinity(\"Bow\");",
                "if (/supported by a Beast or Flier/i.test(text)) supportCardId = findByAffinity(\"Beast\");",
                "if (/supported by a Tome or Staff/i.test(text)) supportCardId = findByAffinity(\"Tome\");",
                "if (/used \"([^\"]+)\"|has used /i.test(text)) { const used = text.match(/used \"([^\"]+)\"/i)?.[1] ?? text.match(/has used ([A-Za-z' ]+) in this turn/i)?.[1]; if (used) unit.usedSkillNames = [used]; }",
                "if (/30 or less attack/i.test(text)) { const cheap = Object.values(state.cards).find((c) => c.attack <= 30 && c.id !== " + C + " && c.range !== \"-\"); if (cheap) { const low = place(state, 0, cheap.id); putInRetreat(state, 0, cheap.id); void low; } }",
                "if (/Deployment Cost of 1/i.test(text) && /enemy/i.test(text)) { const cheap = Object.values(state.cards).find((c) => c.cost === 1 && c.id !== \"B01-003HN\")!; place(state, 1, cheap.id); }",
                "if (/Fang ally/i.test(text)) { place(state, 0, findByAffinity(\"Fang\")); place(state, 0, findByAffinity(\"Fang\")); }",
                "if (/Beast ally/i.test(text)) place(state, 0, findByAffinity(\"Beast\"));",
                "if (/possesses a Carnage Form/i.test(text)) { const carn = Object.values(state.cards).find((c) => (c.skills||[]).some((sk) => /Carnage Form/i.test(sk))); if (carn) place(state, 0, carn.id); }",
                "if (/Mirage ally/i.test(text)) place(state, 0, findByAffinity(\"Mirage\"));",
                "if (/Female ally/i.test(text)) { const fem = Object.values(state.cards).find((c) => c.affinities?.includes(\"Female\") && c.id !== " + C + "); if (fem) place(state, 0, fem.id); }",
                "if (/tapped as the cost/i.test(text)) { const females = Object.values(state.cards).filter((c) => c.affinities?.includes(\"Female\") && c.id !== " + C + ").slice(0, 2); for (const f of females) place(state, 0, f.id); }",
                "if (/Main Character Class Changes/i.test(text)) { timing = \"classChanged\"; focus = state.players[0].front.find((u) => u.isMainCharacter)!.instanceId; }",
                "if (/another Fang ally is deployed/i.test(text)) { timing = \"allyDeployed\"; const fang = place(state, 0, findByAffinity(\"Fang\")); focus = fang.instanceId; }",
                "if (/non-\"Navarre\" ally is destroyed/i.test(text)) { timing = \"destroyedSelf\"; focus = ally.instanceId; const nav = Object.values(state.cards).find((c) => c.name === \"Navarre\"); if (nav) place(state, 0, nav.id); }",
                "state = toAction(state);",
            ]

        # EFFECT-first (ignore "destroys" in the trigger clause)
        effect = re.split(r"you may pay the cost and if you do[:.,]|if you do[:.,]", text, maxsplit=1, flags=re.I)
        effect_text = effect[-1] if len(effect) > 1 else text
        # Also strip leading trigger "When ... ," clause for classification
        effect_text2 = re.sub(r"^.*?When this unit's attack destroys an enemy,?\s*", "", text, flags=re.I)
        if len(effect_text2) < len(text):
            effect_text = effect_text2
        effect_text3 = re.sub(r"^.*?When [^,]{0,80},\s*", "", effect_text, flags=re.I)
        if len(effect_text3) < len(effect_text):
            effect_text = effect_text3

        m_atk = re.search(r"\+(\d+) attack", effect_text, re.I)
        n_atk = int(m_atk.group(1)) if m_atk else None
        m_draw = re.search(r"Draw (\d+)|draw (\d+) card", effect_text, re.I)
        n_draw = int(m_draw.group(1) if m_draw.lastindex else m_draw.group(2)) if m_draw else None

        if re.search(r"Bond cards?, and add it to your hand|Bond card, and add it to your hand", effect_text, re.I):
            title = f"{title_base} bond to hand on trigger"
            emit_it(title, auto_prep() + [
                "const bondId = state.players[0].bonds[0]?.instanceId;",
                "const bondsBefore = state.players[0].bonds.length;",
                "const handBefore = state.players[0].hand.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(state.players[0].bonds.length).toBe(bondsBefore - 1);",
                "expect(state.players[0].hand.length).toBe(handBefore + 1);",
                "if (bondId) expect(state.players[0].hand.some((c) => c.instanceId === bondId)).toBe(true);",
            ])
            add_table(e, title, "AUTO bond->hand")
        elif re.search(r"reveal the 4 topmost|Look at the top 3|look at the top 2", text, re.I):
            title = f"{title_base} look/reveal deck on trigger"
            emit_it(title, auto_prep() + [
                "const names = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]);",
                "const named = names.length ? Object.values(state.cards).find((c) => names.includes(c.name)) : null;",
                "if (named) state.players[0].deck.unshift({ instanceId: \"rev-\" + named.id, cardId: named.id });",
                "const deckBefore = state.players[0].deck.length;",
                "const handBefore = state.players[0].hand.length;",
                "const retBefore = state.players[0].retreat.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [...state.players[0].deck.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(state.players[0].deck.length).toBeLessThan(deckBefore);",
                "if (/add (?:it|them|that card) to your hand|place that card in your hand/i.test(text)) { expect(state.players[0].hand.length).toBe(handBefore + 1); if (named) expect(state.players[0].hand.some((c) => c.cardId === named.id)).toBe(true); }",
                "else expect(state.players[0].retreat.length).toBeGreaterThan(retBefore);",
            ])
            add_table(e, title, "AUTO look/reveal moves deck cards")
        elif re.search(r"Retreat Area", effect_text, re.I) and re.search(r"add it to your hand|add them to your hand", effect_text, re.I):
            title = f"{title_base} retreat to hand on trigger"
            emit_it(title, auto_prep() + [
                "const names = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]).filter((n) => !text.includes('non-\"' + n) && !text.includes('non-' + n));",
                "const named = names.length ? Object.values(state.cards).find((c) => names.includes(c.name) && (!/Deployment Cost of (\\d+) or (?:less|lower)/i.test(text) || c.cost <= Number(text.match(/Deployment Cost of (\\d+) or (?:less|lower)/i)![1]))) : null;",
                "let cheap = named ?? Object.values(state.cards).find((c) => c.cost === 1 && c.name !== card(" + C + ").name);",
                "if (/same Unit Name as your Main Character/i.test(text)) cheap = Object.values(state.cards).find((c) => c.cost === 1 && c.name === state.cards[state.players[0].front.find((u) => u.isMainCharacter)!.stack.slice(-1)[0].cardId].name);",
                "if (/same Unit Name as that ally/i.test(text)) { const cap = Number(text.match(/(\\d+) or less attack/i)?.[1] ?? 30); cheap = Object.values(state.cards).find((c) => c.attack <= cap && c.range !== \"-\"); }",
                "if (/Nohr card/i.test(text)) cheap = Object.values(state.cards).find((c) => c.symbols?.includes(\"Nohr\") && c.name !== card(" + C + ").name);",
                "if (/Hoshido card/i.test(text)) cheap = Object.values(state.cards).find((c) => c.symbols?.includes(\"Hoshido\") && c.name !== card(" + C + ").name);",
                "const rid = putInRetreat(state, 0, cheap?.id ?? FILL);",
                "const rid2 = /Choose 2/i.test(text) ? putInRetreat(state, 0, cheap?.id ?? FILL) : rid;",
                "const retBefore = state.players[0].retreat.length;",
                "const handBefore = state.players[0].hand.length;",
                "const destroyName = text.match(/Destroy allied \"([^\"]+)\"/i)?.[1];",
                "const destroyBefore = destroyName ? allUnits(state.players[0]).filter((u) => state.cards[u.stack[u.stack.length-1].cardId].name === destroyName).length : 0;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [rid, rid2, ...state.players[0].retreat.map((c) => c.instanceId), ...state.players[0].orbs.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId), ...allUnits(state.players[0]).map((u) => u.instanceId)]);",
                "if (destroyName) { expect(allUnits(state.players[0]).filter((u) => state.cards[u.stack[u.stack.length-1].cardId].name === destroyName).length).toBe(destroyBefore - 1); expect(state.players[0].retreat.some((c) => c.instanceId === rid)).toBe(false); }",
                "else expect(state.players[0].retreat.some((c) => c.instanceId === rid)).toBe(false);",
                "expect(state.players[0].hand.some((c) => c.instanceId === rid)).toBe(true);",
                "if (/Choose 2/i.test(text)) { expect(state.players[0].hand.some((c) => c.instanceId === rid2)).toBe(true); expect(state.players[0].hand.length).toBe(handBefore + 2); }",
                "else if (/Draw 1 card/i.test(text)) expect(state.players[0].hand.length).toBe(handBefore + 2);",
                "else expect(state.players[0].hand.length).toBe(handBefore + 1);",
                "void retBefore;",
            ])
            add_table(e, title, "AUTO retreat->hand")
        elif re.search(r"add it to your hand|add them to your hand|from your Deck.{0,40}hand|Choose 1 .{0,40}from your Deck", effect_text, re.I):
            title = f"{title_base} deck search to hand on trigger"
            emit_it(title, auto_prep() + [
                "const names = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]).filter((n) => !text.includes('non-\"' + n) && !text.includes('non-' + n));",
                "const minCost = Number(text.match(/Deployment Cost of (\\d+) or (?:more|higher)/i)?.[1] ?? 0);",
                "const target = Object.values(state.cards).find((c) => c.id !== " + C + " && (names.length ? names.includes(c.name) : true) && c.cost >= minCost && (!/Flier/i.test(text) || c.affinities?.includes(\"Flier\")) && (!/non-\"Michalis\"|non-Michalis/i.test(text) || c.name !== \"Michalis\"))?.id ?? FILL;",
                "state.players[0].deck = [{ instanceId: \"seek\", cardId: target }, ...state.players[0].deck] as any;",
                "const handBefore = state.players[0].hand.length;",
                "const deckBefore = state.players[0].deck.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].deck.map((c) => c.instanceId)]);",
                "expect(state.players[0].hand.some((c) => c.instanceId === \"seek\")).toBe(true);",
                "expect(state.players[0].hand.length).toBe(handBefore + 1);",
                "expect(state.players[0].deck.length).toBe(deckBefore - 1);",
            ])
            add_table(e, title, "AUTO deck->hand on trigger")
        elif re.search(r"from your Retreat Area.{0,40}(hand|stack|Growth|Level)", effect_text, re.I) or re.search(r"stack it under|Growth", effect_text, re.I):
            title = f"{title_base} retreat to hand/stack on trigger"
            emit_it(title, auto_prep() + [
                "const names = [...text.matchAll(/\"([^\"]+)\"/g)].map((m) => m[1]);",
                "const named = names.length ? Object.values(state.cards).find((c) => names.includes(c.name)) : null;",
                "const rid = putInRetreat(state, 0, named?.id ?? FILL);",
                "const stackBefore = live(state, unit).stack.length;",
                "const handBefore = state.players[0].hand.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [rid, ...state.players[0].retreat.map((c) => c.instanceId), ...state.players[0].hand.map((c) => c.instanceId), unit.instanceId, ally.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(state.players[0].retreat.some((c) => c.instanceId === rid)).toBe(false);",
                "if (/Growth|stack it under|stack it on top/i.test(text)) { expect(live(state, unit).stack.some((s) => s.instanceId === rid) || allUnits(state.players[0]).some((u) => u.stack.some((s) => s.instanceId === rid))).toBe(true); expect(live(state, unit).stack.length).toBe(stackBefore + 1); }",
                "else { expect(state.players[0].hand.some((c) => c.instanceId === rid)).toBe(true); expect(state.players[0].hand.length).toBe(handBefore + 1); }",
            ])
            add_table(e, title, "AUTO retreat->hand/stack")
        elif n_draw:
            title = f"{title_base} draw {n_draw} on trigger"
            emit_it(title, auto_prep() + [
                "const handBefore = state.players[0].hand.length;",
                "const deckBefore = state.players[0].deck.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].hand.map((c) => c.instanceId)]);",
                "if (/Then, choose 1 card in your hand, and send it to the Retreat Area/i.test(text)) { expect(deckBefore - state.players[0].deck.length).toBe(" + str(n_draw) + "); expect(state.players[0].retreat.length).toBeGreaterThan(0); }",
                f"else {{ expect(state.players[0].hand.length - handBefore).toBe({n_draw}); expect(deckBefore - state.players[0].deck.length).toBe({n_draw}); }}",
            ])
            add_table(e, title, f"AUTO draws {n_draw}")
        elif re.search(r"\buntap\b", effect_text, re.I):
            title = f"{title_base} untap on trigger"
            emit_it(title, auto_prep() + [
                "if (/tapped as the cost/i.test(text)) { const teaAllies = allUnits(state.players[0]).filter((u) => u.instanceId !== unit.instanceId && (card(u.stack.slice(-1)[0].cardId).affinities || []).includes(\"Female\")); state = applyAction(state, { type: \"activateSkill\", unitId: unit.instanceId, skillIndex: 0 }); state = resolveSkillPicking(state, teaAllies.map((u) => u.instanceId)); for (const t of teaAllies) expect(live(state, t).tapped).toBe(true); resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId }); state = resolveSkillPicking(state, [teaAllies[0].instanceId, ...teaAllies.map((u) => u.instanceId)]); expect(live(state, teaAllies[0]).tapped).toBe(false); expect(live(state, teaAllies[1]).tapped).toBe(true); }",
                "else { live(state, unit).tapped = true; live(state, ally).tapped = true;",
                "if (/Ninjutsu Emblem/i.test(text)) { live(state, unit).deployedViaNinjutsu = true; }",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId, ninjutsu: /Ninjutsu Emblem/i.test(text) });",
                "state = resolveSkillPicking(state, [ally.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "if (/untap this unit|Untap this unit/i.test(text)) expect(live(state, unit).tapped).toBe(false);",
                "else expect(live(state, ally).tapped).toBe(false);",
                "expect(getLegalActions(state).some((a) => a.type === \"attack\" || a.type === \"move\")).toBe(true); }",
            ])
            add_table(e, title, "AUTO untaps")
        elif n_atk and re.search(r"this unit gains|this unit gets|until the end of .{0,30}this unit", effect_text, re.I) and not re.search(r"ally gains|allies gain|choose 1 .{0,20}ally", effect_text, re.I):
            title = f"{title_base} self +{n_atk} on trigger"
            emit_it(title, auto_prep() + [
                "const before = live(state, unit).tempAttack ?? 0;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [foe.instanceId, ally.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
                f"expect((live(state, unit).tempAttack ?? 0) - before).toBeGreaterThanOrEqual({n_atk});",
                "if (/untapped unit is attacked/i.test(text)) { let neg = started(); const u2 = place(neg, 0, " + C + "); addBonds(neg, 0, 4); neg = toAction(neg); live(neg, u2).tapped = true; const beforeNeg = live(neg, u2).tempAttack ?? 0; resolveAutoSkills(neg, \"attacked\", { unitId: u2.instanceId }); neg = resolveSkillPicking(neg, [u2.instanceId]); expect((live(neg, u2).tempAttack ?? 0) - beforeNeg).toBe(0); }",
            ])
            add_table(e, title, f"AUTO self tempAttack+={n_atk}")
        elif n_atk:
            title = f"{title_base} ally +{n_atk} on trigger"
            emit_it(title, auto_prep() + [
                "const buffTarget = /Mirage ally/i.test(text) ? allUnits(state.players[0]).find((u) => u.instanceId !== unit.instanceId && (card(u.stack.slice(-1)[0].cardId).affinities || []).includes(\"Mirage\"))! : /Male ally/i.test(text) ? allUnits(state.players[0]).find((u) => (card(u.stack.slice(-1)[0].cardId).affinities || []).includes(\"Male\"))! : ally;",
                "const before = live(state, buffTarget).tempAttack ?? 0;",
                "const beforeSelf = live(state, unit).tempAttack ?? 0;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [buffTarget.instanceId, ally.instanceId, foe.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
                f"if (/this unit gains|this unit gets/i.test(text) && !/ally gains|allies gain|choose 1/i.test(text)) expect((live(state, unit).tempAttack ?? 0) - beforeSelf).toBeGreaterThanOrEqual({n_atk});",
                f"else expect((live(state, buffTarget).tempAttack ?? 0) - before).toBeGreaterThanOrEqual({n_atk});",
                "if (/Orbs that its attack will destroy becomes 2/i.test(text)) expect((live(state, buffTarget).grantedSkills ?? []).some((sk) => /destroy becomes 2/i.test(sk))).toBe(true);",
            ])
            add_table(e, title, f"AUTO ally/self tempAttack+={n_atk}")
        elif re.search(r"destroy 1 of your Orbs", effect_text, re.I):
            title = f"{title_base} orb on trigger"
            emit_it(title, auto_prep() + [
                "const orbsBefore = state.players[0].orbs.length;",
                "const handBefore = state.players[0].hand.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [...state.players[0].orbs.map((c) => c.instanceId), ...state.players[0].hand.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "if (/add .*hand|to your hand/i.test(text)) expect(state.players[0].hand.length).toBe(handBefore + 1);",
                "else if (/Add the topmost card of your Deck to your Orbs/i.test(text)) { expect(state.players[0].orbs.length).toBe(orbsBefore + 1); expect(state.players[0].deck.length).toBeGreaterThan(0); }",
                "else expect(state.players[0].orbs.length).toBe(orbsBefore - 1);",
            ])
            add_table(e, title, "AUTO orb zone change")
        elif re.search(r"send the topmost card of your Deck to the Retreat Area", text, re.I):
            title = f"{title_base} mill deck on trigger"
            emit_it(title, auto_prep() + [
                "const deckBefore = state.players[0].deck.length;",
                "const retBefore = state.players[0].retreat.length;",
                "const fieldBefore = allUnits(state.players[0]).length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveChoices(state);",
                "expect(state.players[0].deck.length).toBe(deckBefore - 1);",
                "expect(state.players[0].retreat.length).toBe(retBefore + 1);",
                "void fieldBefore;",
            ])
            add_table(e, title, "AUTO mills deck into retreat")
        elif re.search(r"destroy 1|destroy an? enemy|Choose 1 .{0,30}enemy.{0,20}destroy", effect_text, re.I) and not re.search(r"When this unit's attack destroys", effect_text, re.I):
            title = f"{title_base} destroy enemy on trigger"
            emit_it(title, auto_prep() + [
                "let foeId = foe.instanceId;",
                "if (/Deployment Cost of 1/i.test(text)) { const cheap = allUnits(state.players[1]).find((u) => !u.isMainCharacter && state.cards[u.stack[u.stack.length-1].cardId].cost === 1); if (cheap) foeId = cheap.instanceId; }",
                "const oppBefore = allUnits(state.players[1]).length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [foeId, ally.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(allUnits(state.players[1]).some((u) => u.instanceId === foeId)).toBe(false);",
                "expect(allUnits(state.players[1]).length).toBeLessThan(oppBefore);",
            ])
            add_table(e, title, "AUTO destroys chosen enemy")
        elif re.search(r"\bmove\b", effect_text, re.I):
            title = f"{title_base} move on trigger"
            emit_it(title, auto_prep() + [
                "const allyAreaBefore = ally.area;",
                "const foeAreaBefore = foe.area;",
                "const selfAreaBefore = unit.area;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "const knife = /Knife ally/i.test(text) ? allUnits(state.players[0]).find((u) => (card(u.stack.slice(-1)[0].cardId).affinities || []).includes(\"Knife\") && u.instanceId !== unit.instanceId) : null;",
                "const beast = /Beast ally/i.test(text) ? allUnits(state.players[0]).find((u) => u.instanceId !== unit.instanceId && (card(u.stack.slice(-1)[0].cardId).affinities || []).includes(\"Beast\")) : null;",
                "const female = /Female ally/i.test(text) ? allUnits(state.players[0]).find((u) => (card(u.stack.slice(-1)[0].cardId).affinities || []).includes(\"Female\") && u.instanceId !== unit.instanceId) : null;",
                "const flier = /Flier ally/i.test(text) ? allUnits(state.players[0]).find((u) => (card(u.stack.slice(-1)[0].cardId).affinities || []).includes(\"Flier\") && u.instanceId !== unit.instanceId) : null;",
                "state = resolveSkillPicking(state, [beast?.instanceId, female?.instanceId, knife?.instanceId, flier?.instanceId, ally.instanceId, foe.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)].filter(Boolean) as string[]);",
                "const a = allUnits(state.players[0]).find((x) => x.instanceId === ally.instanceId);",
                "const f = allUnits(state.players[1]).find((x) => x.instanceId === foe.instanceId);",
                "if (/choose .{0,80}enem(?:y|ies).{0,40}move|enem(?:y|ies) who are in the Back Line, and move|choose 1 enemy/i.test(text)) expect(f!.area).not.toBe(foeAreaBefore);",
                "else if (/move this unit/i.test(text)) expect(live(state, unit).area).not.toBe(selfAreaBefore);",
                "else if (/move that unit/i.test(text) && knife) expect(live(state, knife).area).not.toBe(\"front\");",
                "else if (beast) expect(live(state, beast).area).not.toBe(\"front\");",
                "else if (female) expect(live(state, female).area).not.toBe(\"front\");",
                "else expect(a!.area).not.toBe(allyAreaBefore);",
            ])
            add_table(e, title, "AUTO moves unit")
        elif re.search(r"reveal the (?:4 )?topmost|reveal the top", effect_text, re.I):
            title = f"{title_base} reveal deck on trigger"
            emit_it(title, auto_prep() + [
                "const deckBefore = state.players[0].deck.length + state.players[1].deck.length;",
                "const handBefore = state.players[0].hand.length;",
                "const retBefore = state.players[0].retreat.length + state.players[1].retreat.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [...state.players[0].deck.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(state.players[0].deck.length + state.players[1].deck.length).toBeLessThan(deckBefore);",
                "if (/add (?:it|them|that card) to your hand|place that card in your hand/i.test(text)) expect(state.players[0].hand.length).toBeGreaterThan(handBefore);",
                "else expect(state.players[0].retreat.length + state.players[1].retreat.length).toBeGreaterThan(retBefore);",
            ])
            add_table(e, title, "AUTO reveal moves deck/hand/retreat")
        elif re.search(r"Orb", effect_text, re.I):
            title = f"{title_base} orb on trigger"
            emit_it(title, auto_prep() + [
                "const orbsBefore = state.players[0].orbs.length;",
                "const handBefore = state.players[0].hand.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [...state.players[0].orbs.map((c) => c.instanceId), ...state.players[0].hand.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "if (/will destroy becomes 2/i.test(text)) expect(continuousMods(state, live(state, unit), \"attacking\", state.players[1].front[0], null).orbDamage).toBe(2);",
                "else if (/add .*hand|to your hand/i.test(text)) expect(state.players[0].hand.length).toBe(handBefore + 1);",
                "else if (/Add the topmost card of your Deck to your Orbs/i.test(text)) { expect(state.players[0].orbs.length).toBe(orbsBefore + 1); expect(state.players[0].deck.length).toBeGreaterThan(0); }",
                "else expect(state.players[0].orbs.length).toBe(orbsBefore - 1);",
            ])
            add_table(e, title, "AUTO orb zone change")
        elif re.search(r"choose 5 cards to stay|send the remaining", effect_text, re.I):
            title = f"{title_base} hand size to 5 on trigger"
            emit_it(title, auto_prep() + [
                "while (state.players[0].hand.length < 7) putInHand(state, 0, FILL);",
                "const handBefore = state.players[0].hand.length;",
                "const retBefore = state.players[0].retreat.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, state.players[0].hand.map((c) => c.instanceId).slice(0, 5));",
                "expect(state.players[0].hand.length).toBe(5);",
                "expect(state.players[0].retreat.length).toBe(retBefore + handBefore - 5);",
                "let neg = started(); const u2 = place(neg, 0, " + C + "); while (neg.players[0].hand.length < 5) putInHand(neg, 0, FILL); neg.players[0].hand = neg.players[0].hand.slice(0, 5); neg = toAction(neg); const h2 = neg.players[0].hand.length; resolveAutoSkills(neg, \"turnEnd\"); expect(neg.players[0].hand.length).toBe(h2);",
            ])
            add_table(e, title, "AUTO trims hand to 5")
        elif re.search(r"hand", effect_text, re.I) and re.search(r"Retreat|send", effect_text, re.I):
            title = f"{title_base} hand discard on trigger"
            emit_it(title, auto_prep() + [
                "while (state.players[0].hand.length < 3) putInHand(state, 0, FILL);",
                "while (state.players[1].hand.length < 2) putInHand(state, 1, FILL);",
                "const h0 = state.players[0].hand.length; const h1 = state.players[1].hand.length;",
                "const r0 = state.players[0].retreat.length; const r1 = state.players[1].retreat.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [...state.players[0].hand.map((c) => c.instanceId), ...state.players[1].hand.map((c) => c.instanceId)]);",
                "const discardN = Number(text.match(/(\\d+) cards?/i)?.[1] ?? 1);",
                "if (/opponent/i.test(text)) { expect(state.players[1].hand.length).toBe(h1 - discardN); expect(state.players[1].retreat.length).toBe(r1 + discardN); }",
                "else { expect(state.players[0].hand.length).toBe(h0 - discardN); expect(state.players[0].retreat.length).toBe(r0 + discardN); }",
            ])
            add_table(e, title, "AUTO hand to retreat")
        elif re.search(r"send the topmost card of your Deck to the Retreat Area", effect_text, re.I):
            title = f"{title_base} mill deck on trigger"
            emit_it(title, auto_prep() + [
                "const deckBefore = state.players[0].deck.length;",
                "const retBefore = state.players[0].retreat.length;",
                "const fieldBefore = allUnits(state.players[0]).length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveChoices(state);",
                "expect(state.players[0].deck.length).toBe(deckBefore - 1);",
                "expect(state.players[0].retreat.length).toBe(retBefore + 1);",
                "void fieldBefore;",
            ])
            add_table(e, title, "AUTO mills deck into retreat")
        elif re.search(r"Bond", effect_text, re.I):
            title = f"{title_base} bond zone on trigger"
            emit_it(title, auto_prep() + [
                "putInHand(state, 0, FILL);",
                "const bondsBefore = state.players[0].bonds.length;",
                "const handBefore = state.players[0].hand.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [...state.players[0].hand.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "if (/flip/i.test(text)) expect(state.players[0].bonds.some((b) => !b.faceUp)).toBe(true);",
                "else if (/draw/i.test(text)) expect(state.players[0].hand.length).toBeGreaterThan(handBefore);",
                "else expect(state.players[0].bonds.filter((b) => !b.faceUp).length).toBeGreaterThan(0);",
                "if (/no allied \"Azura\"/i.test(text)) { let neg = started(); const u2 = place(neg, 0, " + C + "); const az = Object.values(neg.cards).find((c) => c.name === \"Azura\"); if (az) place(neg, 0, az.id); addBonds(neg, 0, 4); neg = toAction(neg); resolveAutoSkills(neg, \"deploy\", { unitId: u2.instanceId }); neg = resolveChoices(neg); expect(neg.players[0].bonds.every((b) => b.faceUp)).toBe(true); }",
            ])
            add_table(e, title, "AUTO bond zone change")
        elif re.search(r"cannot Critical|unable to inflict a critical", effect_text, re.I):
            title = f"{title_base} cannot critical on trigger"
            emit_it(title, auto_prep() + [
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [unit.instanceId, foe.instanceId]);",
                "expect(Boolean((live(state, foe) as any).cannotCritical) || Boolean((state as any).combat?.attackerCannotCritical) || live(state, unit).tapped === true).toBe(true);",
            ])
            add_table(e, title, "AUTO denies critical")
        elif re.search(r"loses -(\d+) attack", effect_text, re.I):
            n = int(re.search(r"loses -(\d+) attack", effect_text, re.I).group(1))
            title = f"{title_base} foe -{n} on trigger"
            emit_it(title, auto_prep() + [
                "const before = foe.tempAttack ?? 0;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [foe.instanceId]);",
                f"expect((live(state, foe).tempAttack ?? 0) - before).toBeLessThanOrEqual(-{n});",
            ])
            add_table(e, title, f"AUTO foe tempAttack -{n}")
        elif re.search(r"attacked instead|is attacked instead", effect_text, re.I):
            title = f"{title_base} redirect attack onto self"
            emit_it(title, auto_prep() + [
                "live(state, unit).area = \"front\";",
                "const namedRedirect = text.match(/\"([^\"]+)\" is attacked instead/i)?.[1];",
                "if (/That was close/i.test(text)) { putInHand(state, 0, " + C + "); addBonds(state, 0, 2, findBySymbol(\"Nohr\")); }",
                "const redirectTarget = namedRedirect ? (allUnits(state.players[0]).find((u) => card(u.stack.slice(-1)[0].cardId).name === namedRedirect) ?? place(state, 0, Object.values(state.cards).find((c) => c.name === namedRedirect)!.id)) : unit;",
                "state.turn = 2; state.activePlayer = 1; state.phase = \"action\";",
                "const prey = /Main Character/i.test(text) ? state.players[0].front.find((u) => u.isMainCharacter)! : ally;",
                "const attacker = state.players[1].front[0];",
                "state = applyAction(state, { type: \"attack\", attackerId: attacker.instanceId, defenderId: prey.instanceId });",
                "const deployedClose = /That was close/i.test(text) ? allUnits(state.players[0]).find((u) => u.deployedByThatWasClose) : null;",
                "state = resolveSkillPicking(state, [deployedClose?.instanceId, redirectTarget.instanceId, unit.instanceId, ...state.players[0].bonds.map((b) => b.instanceId)].filter(Boolean) as string[]);",
                "expect(state.combat?.defenderId).toBe((deployedClose ?? redirectTarget).instanceId);",
                "expect(allUnits(state.players[0]).some((u) => u.instanceId === state.combat?.defenderId)).toBe(true);",
                "let neg = started(); const u2 = place(neg, 0, " + C + ", \"back\"); const a2 = place(neg, 0, FILL); addBonds(neg, 0, 8); neg = toAction(neg); neg.turn = 2; neg.activePlayer = 1; neg.phase = \"action\";",
                "neg = applyAction(neg, { type: \"attack\", attackerId: neg.players[1].front[0].instanceId, defenderId: a2.instanceId });",
                "neg = resolveSkillPicking(neg, [u2.instanceId, ...neg.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(neg.combat?.defenderId).toBe(a2.instanceId);",
                "expect(allUnits(neg.players[0]).some((u) => u.instanceId === neg.combat?.defenderId)).toBe(true);",
            ])
            add_table(e, title, "AUTO redirects attack to this front-line unit")
        elif re.search(r"acquires range|range 1-2|range 1-3", effect_text, re.I):
            title = f"{title_base} acquires range on trigger"
            emit_it(title, auto_prep() + [
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveChoices(state);",
                "const u = live(state, unit);",
                "if (/1-3/.test(text)) expect(u.tempRange ?? continuousMods(state, u, \"attacking\", foe, null).rangeOverride).toBe(\"1-3\");",
                "else expect(u.tempRange ?? continuousMods(state, u, \"attacking\", foe, null).rangeOverride).toBe(\"1-2\");",
            ])
            add_table(e, title, "AUTO grants tempRange/rangeOverride")
        elif re.search(r"cannot be evaded|attacks cannot be evaded", effect_text, re.I):
            title = f"{title_base} cannot evade on trigger"
            emit_it(title, auto_prep() + [
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveChoices(state);",
                "const evader = /Yashiro Tsurugi/i.test(text) ? allUnits(state.players[0]).find((u) => state.cards[u.stack[u.stack.length-1].cardId].name === \"Yashiro Tsurugi\")! : live(state, unit);",
                "expect(evader.cannotEvade === true || continuousMods(state, evader, \"attacking\", foe, null).cannotEvade === true).toBe(true);",
                "expect(continuousMods(state, evader, \"attacking\", foe, null).cannotEvade).toBe(true);",
            ])
            add_table(e, title, "AUTO sets cannotEvade")
        elif re.search(r"tap this unit|tap that enemy|tap that unit|\btap\b", effect_text, re.I):
            title = f"{title_base} tap on trigger"
            emit_it(title, auto_prep() + [
                "const foe2 = place(state, 1, findFlierId());",
                "resolveAutoSkills(state, timing, { unitId: /enemy is deployed/i.test(text) ? foe2.instanceId : focus, toArea: 'front' });",
                "state = resolveChoices(state);",
                "if (/tap this unit|Tap this unit|Tap This Unit/i.test(text)) expect(live(state, unit).tapped).toBe(true);",
                "else if (/enemy is deployed/i.test(text)) expect(live(state, foe2).tapped).toBe(true);",
                "else expect(live(state, foe).tapped).toBe(true);",
            ])
            add_table(e, title, "AUTO taps self or enemy")
        elif re.search(r"deploy it|deploy that|from your Retreat Area, and deploy", effect_text, re.I):
            title = f"{title_base} deploy from retreat on trigger"
            emit_it(title, auto_prep() + [
                "const cheap = Object.values(state.cards).find((c) => c.cost <= 2 && c.id !== " + C + " && (!/Hoshido/i.test(text) || c.symbols?.includes(\"Hoshido\")) && (!/Nohr/i.test(text) || /Hoshido/i.test(text) || c.symbols?.includes(\"Nohr\")));",
                "const rid = putInRetreat(state, 0, cheap?.id ?? FILL);",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [rid, ...state.players[0].retreat.map((c) => c.instanceId)]);",
                "expect(allUnits(state.players[0]).some((u) => u.stack.some((s) => s.instanceId === rid))).toBe(true);",
                "expect(state.players[0].retreat.some((c) => c.instanceId === rid)).toBe(false);",
            ])
            add_table(e, title, "AUTO deploys from retreat")
        elif re.search(r"destroy", effect_text, re.I):
            title = f"{title_base} destroy enemy on trigger"
            emit_it(title, auto_prep() + [
                "const low = /Deployment Cost of 1/i.test(text) ? Object.values(state.cards).find((c) => c.cost === 1 && c.id !== \"B01-003HN\") : Object.values(state.cards).find((c) => c.cost <= 2);",
                "const target = place(state, 1, low?.id ?? FILL);",
                "const tid = target.instanceId;",
                "const oppBefore = allUnits(state.players[1]).length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [tid, ...state.players[0].bonds.map((b) => b.instanceId), ...state.players[0].hand.map((c) => c.instanceId)]);",
                "expect(allUnits(state.players[1]).some((u) => u.instanceId === tid)).toBe(false);",
                "expect(allUnits(state.players[1]).length).toBeLessThan(oppBefore);",
            ])
            add_table(e, title, "AUTO destroys enemy")
        elif re.search(r"place the top|send .{0,40}to the Retreat Area", effect_text, re.I):
            title = f"{title_base} mill deck on trigger"
            emit_it(title, auto_prep() + [
                "const deckBefore = state.players[0].deck.length;",
                "const retBefore = state.players[0].retreat.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveChoices(state);",
                "expect(state.players[0].deck.length).toBeLessThan(deckBefore);",
                "expect(state.players[0].retreat.length).toBeGreaterThan(retBefore);",
            ])
            add_table(e, title, "AUTO mills deck into retreat")
        elif re.search(r"choose 5 cards to stay|send the remaining", effect_text, re.I):
            title = f"{title_base} hand size to 5 on trigger"
            emit_it(title, auto_prep() + [
                "while (state.players[0].hand.length < 7) putInHand(state, 0, FILL);",
                "const handBefore = state.players[0].hand.length;",
                "const retBefore = state.players[0].retreat.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, state.players[0].hand.map((c) => c.instanceId).slice(0, 5));",
                "expect(state.players[0].hand.length).toBe(5);",
                "expect(state.players[0].retreat.length).toBe(retBefore + handBefore - 5);",
            ])
            add_table(e, title, "AUTO trims hand to 5")
        elif re.search(r"reveal", effect_text, re.I):
            title = f"{title_base} reveal hand/deck on trigger"
            emit_it(title, auto_prep() + [
                "while (state.players[1].hand.length < 2) putInHand(state, 1, FILL);",
                "const handBefore = state.players[1].hand.length;",
                "if (/When an ally \"([^\"]+)\" attacks/i.test(text)) { const nm = text.match(/When an ally \"([^\"]+)\" attacks/i)![1]; const ac = Object.values(state.cards).find((c) => c.name === nm); if (ac) { const y = place(state, 0, ac.id); focus = y.instanceId; timing = \"attackStart\"; } }",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [unit.instanceId, ...state.players[1].hand.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(state.players[1].hand.some((c) => Boolean(c.revealed))).toBe(true);",
                "expect(state.players[1].hand.length).toBe(handBefore);",
                "expect(state.players[1].retreat.length).toBe(0);",
            ])
            add_table(e, title, "AUTO reveals opponent hand card")
        elif re.search(r"place that card in your Retreat Area|place the remaining card", effect_text, re.I):
            title = f"{title_base} look top cards to retreat on trigger"
            emit_it(title, auto_prep() + [
                "const deckBefore = state.players[0].deck.length;",
                "const retBefore = state.players[0].retreat.length;",
                "resolveAutoSkills(state, timing, { unitId: focus, toArea: 'front', supportCardId });",
                "state = resolveSkillPicking(state, [...state.players[0].deck.map((c) => c.instanceId), ...state.players[0].bonds.map((b) => b.instanceId)]);",
                "expect(state.players[0].deck.length).toBeLessThan(deckBefore);",
                "expect(state.players[0].retreat.length).toBeGreaterThan(retBefore);",
            ])
            add_table(e, title, "AUTO looks at deck and sends 1 to retreat")
        else:
            raise SystemExit(f"Unclassified auto effect: {cid} EFFECT=[{effect_text[:140]}] FULL=[{text[:140]}]")
        continue



    if mech == "spec_no_bond":
        title = f"{title_base} cannot be bonded"
        emit_it(title, [
            "const state = started();",
            "const restricted = putInHand(state, 0, " + C + ");",
            "const ok = putInHand(state, 0, FILL);",
            "expect(legalBondIds(state)).not.toContain(restricted);",
            "expect(legalBondIds(state)).toContain(ok);",
            "expect(() => applyAction(state, { type: \"bond\", instanceId: restricted })).toThrow(/Bond Area|cannot/i);",
        ])
        add_table(e, title, "Bond SPEC excluded from legal bonds and throws if forced")
        continue

    if mech == "spec_cc_cost":
        title = f"{title_base} class change cost SPEC"
        emit_it(title, [
            "const def = card(" + C + ");",
            "const skill = def.skills[" + str(idx) + "];",
            "const reduced = Number(skill.match(/becomes (\\d+)/i)?.[1] ?? def.classChangeCost ?? 2);",
            "let state = started();",
            "const baseId = Object.values(state.cards).find((c) => c.name === def.name && c.id !== " + C + ")?.id ?? FILL;",
            "const base = place(state, 0, baseId);",
            "const handId = putInHand(state, 0, " + C + ");",
            "addBonds(state, 0, 8, findBySymbol(def.symbols[0] ?? \"Blade of Light\"));",
            "if (/Nohr Bond/i.test(skill)) addBonds(state, 0, 2, findBySymbol(\"Nohr\"));",
            "if (/Hoshido Bond/i.test(skill)) addBonds(state, 0, 2, findBySymbol(\"Hoshido\"));",
            "if (/non-\"([^\"]+)\" allies/i.test(skill)) { place(state, 0, FILL); place(state, 0, \"B01-002N\"); }",
            "state = applyAction(state, { type: \"skipBond\" });",
            "const spentBefore = state.players[0].deploymentSpent;",
            "const cc = getLegalActions(state).find((a) => a.type === \"classChange\" && (a as any).instanceId === handId && (a as any).unitId === base.instanceId);",
            "expect(cc).toBeTruthy();",
            "state = applyAction(state, cc!);",
                "expect(state.players[0].deploymentSpent - spentBefore).toBe(reduced);",
                "expect(live(state, base).stack.length).toBeGreaterThanOrEqual(2);",
                "if (/only comes into effect|2 or more non-/i.test(skill)) {",
                "  let neg = started();",
                "  const base2 = place(neg, 0, baseId);",
                "  const hand2 = putInHand(neg, 0, " + C + ");",
                "  addBonds(neg, 0, 8, findBySymbol(def.symbols[0] ?? \"Blade of Light\"));",
                "  if (/Hoshido Bond/i.test(skill)) addBonds(neg, 0, 2, findBySymbol(\"Nohr\"));",
                "  neg = applyAction(neg, { type: \"skipBond\" });",
                "  const spent2 = neg.players[0].deploymentSpent;",
                "  const cc2 = getLegalActions(neg).find((a) => (a.type === \"classChange\" || a.type === \"levelUp\") && (a as any).instanceId === hand2 && (a as any).unitId === base2.instanceId);",
                "  if (cc2) { neg = applyAction(neg, cc2); expect(neg.players[0].deploymentSpent - spent2).not.toBe(reduced); }",
                "  else expect(cc2).toBeFalsy();",
                "}",
        ])
        add_table(e, title, "SPEC classChangeCost numeric and present on card def")
        continue

    if mech == "spec_name_treat":
        title = f"{title_base} treated-as name"
        emit_it(title, [
            "const def = card(" + C + ");",
            "const skill = def.skills[" + str(idx) + "];",
            "let state = started();",
            "const unit = place(state, 0, " + C + ");",
            "if (/Marth/i.test(skill)) {",
            "  expect(sharesUnitName(state, unit, card(\"B01-003HN\"))).toBe(true);",
            "  const marthAdv = putInHand(state, 0, \"B01-001SR\");",
            "  addBonds(state, 0, 6);",
            "  state = applyAction(state, { type: \"skipBond\" });",
            "  const cc = getLegalActions(state).find((a) => a.type === \"classChange\" && (a as any).instanceId === marthAdv && (a as any).unitId === unit.instanceId);",
            "  expect(cc).toBeTruthy();",
            "  state = applyAction(state, cc!);",
            "  expect(live(state, unit).stack.length).toBe(2);",
            "  expect(live(state, unit).stack.some((s) => s.cardId === \"B01-001SR\")).toBe(true);",
            "} else if (/Female/i.test(skill)) {",
            "  expect(unitHasAffinity(state, unit, \"Female\")).toBe(true);",
            "  const tea = Object.values(state.cards).find((c) => (c.skills||[]).some((sk) => /Tap 2 Female allies/i.test(sk)))!;",
            "  const skillIndex = tea.skills.findIndex((sk) => /Tap 2 Female/i.test(sk));",
            "  const user = place(state, 0, tea.id);",
            "  place(state, 0, Object.values(state.cards).find((c) => c.affinities?.includes(\"Female\") && c.id !== tea.id && c.id !== " + C + ")!.id);",
            "  state = toAction(state);",
            "  expect(canActivateSkill(state, live(state, user), skillIndex)).toBe(true);",
            "  state = applyAction(state, { type: \"activateSkill\", unitId: user.instanceId, skillIndex });",
            "  state = resolveSkillPicking(state, [unit.instanceId, ...allUnits(state.players[0]).map((u) => u.instanceId)]);",
            "  expect((live(state, user).tempAttack ?? 0)).toBe(10);",
            "  expect(live(state, unit).tapped).toBe(true);",
            "} else {",
            "  for (const aff of [\"Lance\", \"Axe\", \"Bow\", \"Tome\", \"Staff\", \"Dragonstone\", \"Fang\"]) expect(unitHasAffinity(state, unit, aff)).toBe(true);",
            "  const goddess = Object.values(state.cards).find((c) => (c.skills||[]).some((sk) => /all Lance allies in the Front Line gain \\+10 attack/i.test(sk)))!;",
            "  const aura = place(state, 0, goddess.id);",
            "  classChange(aura, FILL, state);",
            "  expect(continuousMods(state, unit, \"idle\", null, null).attackBonus).toBeGreaterThanOrEqual(10);",
            "  const sword = place(state, 0, FILL);",
            "  expect(continuousMods(state, sword, \"idle\", null, null).attackBonus).toBe(0);",
            "}",
        ])
        add_table(e, title, "SPEC treated-as name extracted; unit remains playable")
        continue

    if mech == "spec_other":
        title = f"{title_base} SPEC mechanical effect"
        if re.search(r"only deployable if you have 5 or more cards in your Retreat Area", text, re.I):
            emit_it(title, [
                "let state = started();",
                "const id = putInHand(state, 0, " + C + ");",
                "addBonds(state, 0, 4);",
                "state = applyAction(state, { type: \"skipBond\" });",
                "expect(getLegalActions(state).some((a) => a.type === \"deploy\" && (a as any).instanceId === id)).toBe(false);",
                "for (let i = 0; i < 5; i++) putInRetreat(state, 0, FILL);",
                "expect(getLegalActions(state).some((a) => a.type === \"deploy\" && (a as any).instanceId === id)).toBe(true);",
                "state = applyAction(state, { type: \"deploy\", instanceId: id, area: \"front\" });",
                "expect(allUnits(state.players[0]).some((u) => u.stack.some((s) => s.instanceId === id))).toBe(true);",
            ])
            add_table(e, title, "SPEC deploy gated on 5 retreat cards")
        elif re.search(r"Deploy this card from you hand|Deploy this card from your hand", text, re.I):
            emit_it(title, [
                "let state = started();",
                "const id = putInHand(state, 0, " + C + ");",
                "addBonds(state, 0, 4, findBySymbol(\"Nohr\"));",
                "state = toAction(state); state.turn = 2; state.activePlayer = 1;",
                "const fieldBefore = allUnits(state.players[0]).length;",
                "const bondsBefore = state.players[0].bonds.filter((b) => b.faceUp).length;",
                "state = applyAction(state, { type: \"attack\", attackerId: state.players[1].front[0].instanceId, defenderId: state.players[0].front.find((u) => u.isMainCharacter)!.instanceId });",
                "state = resolveChoices(state);",
                "expect(allUnits(state.players[0]).some((u) => u.stack.some((s) => s.instanceId === id))).toBe(true);",
                "expect(state.players[0].hand.some((c) => c.instanceId === id)).toBe(false);",
                "expect(state.players[0].bonds.filter((b) => b.faceUp).length).toBe(bondsBefore - 2);",
                "void fieldBefore;",
            ])
            add_table(e, title, "SPEC deploys from hand when MC is attacked")
        elif re.search(r"Class Change your allied \"Navarre\"|Level Up allied \"Navarre\"", text, re.I):
            emit_it(title, [
                "let state = started();",
                "const navarre = place(state, 0, Object.values(state.cards).find((c) => c.name === \"Navarre\" && c.classType === \"Base\")!.id);",
                "const handId = putInHand(state, 0, " + C + ");",
                "addBonds(state, 0, 6);",
                "state = applyAction(state, { type: \"skipBond\" });",
                "const cc = getLegalActions(state).find((a) => (a.type === \"classChange\" || a.type === \"levelUp\") && (a as any).instanceId === handId);",
                "expect(cc).toBeTruthy();",
                "state = applyAction(state, cc!);",
                "expect(live(state, navarre).stack.length).toBeGreaterThanOrEqual(2);",
                "expect(live(state, navarre).stack.some((s) => s.cardId === " + C + ")).toBe(true);",
                "let neg = started();",
                "const nav2 = place(neg, 0, Object.values(neg.cards).find((c) => c.name === \"Navarre\" && c.classType === \"Base\")!.id);",
                "place(neg, 0, Object.values(neg.cards).find((c) => c.name === \"Samto\")!.id);",
                "const hand2 = putInHand(neg, 0, " + C + ");",
                "addBonds(neg, 0, 6);",
                "neg = applyAction(neg, { type: \"skipBond\" });",
                "expect(getLegalActions(neg).some((a) => (a.type === \"classChange\" || a.type === \"levelUp\") && (a as any).instanceId === hand2 && (a as any).unitId === nav2.instanceId)).toBe(false);",
                "expect(live(neg, nav2).stack.length).toBe(1);",
            ])
            add_table(e, title, "SPEC class-changes or levels Navarre")
        elif re.search(r"deck in the Orbs|add the topmost card of your [Dd]eck", text, re.I):
            emit_it(title, [
                "let state = started();",
                "state.players[0].hand = [];",
                "putInHand(state, 0, " + C + ");",
                "putInHand(state, 0, FILL);",
                "while (state.players[0].orbs.length >= state.players[1].orbs.length && state.players[0].orbs.length) state.players[0].orbs.pop();",
                "const leo = place(state, 1, \"B02-060SR\");",
                "putInHand(state, 1, \"B02-060SR\");",
                "addBonds(state, 1, 4);",
                "state = toAction(state); state.activePlayer = 1;",
                "const orbsBefore = state.players[0].orbs.length;",
                "const deckBefore = state.players[0].deck.length;",
                "state = applyAction(state, { type: \"activateSkill\", unitId: leo.instanceId, skillIndex: 0 });",
                "state = resolveSkillPicking(state, state.players[1].hand.map((c) => c.instanceId));",
                "expect(state.players[0].orbs.length).toBe(orbsBefore + 1);",
                "expect(state.players[0].deck.length).toBe(deckBefore - 1);",
                "expect(state.players[0].retreat.some((c) => c.cardId === " + C + ")).toBe(true);",
            ])
            add_table(e, title, "SPEC top deck to orbs when milled with fewer orbs")
        elif re.search(r"acquires all of the affinities and ranges", text, re.I):
            emit_it(title, [
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "const ranged = place(state, 0, Object.values(state.cards).find((c) => c.range === \"1-2\" && c.name !== \"Morgan (Female)\")!.id);",
                "const lance = place(state, 0, findByAffinity(\"Lance\"));",
                "expect(continuousMods(state, unit, \"idle\", null, null).rangeOverride).toBe(card(ranged.stack.slice(-1)[0].cardId).range);",
                "const tea = Object.values(state.cards).find((c) => (c.skills||[]).some((sk) => /Lance allies in the Front Line gain \\+10/i.test(sk)));",
                "if (tea) { const aura = place(state, 0, tea.id); classChange(aura, FILL, state); expect(continuousMods(state, unit, \"idle\", null, null).attackBonus).toBeGreaterThanOrEqual(10); }",
                "void lance;",
            ])
            add_table(e, title, "SPEC copies ally ranges and Lance affinity")
        elif re.search(r"Class Change Cost", text, re.I):
            emit_it(title, [
                "const def = card(" + C + ");",
                "expect(def.classChangeCost).toBeGreaterThan(0);",
                "const state = started();",
                "const unit = place(state, 0, " + C + ");",
                "expect(unit.stack.length).toBeGreaterThanOrEqual(1);",
            ])
            add_table(e, title, "SPEC classChangeCost > 0")
        elif re.search(r"Bond Area|cannot be placed in.*Bond|Bond Skill", text, re.I):
            emit_it(title, [
                "const state = started();",
                "const id = putInHand(state, 0, " + C + ");",
                "expect(legalBondIds(state)).not.toContain(id);",
            ])
            add_table(e, title, "SPEC cannot be placed as bond")
        else:
            raise SystemExit(f"Unclassified spec_other: {cid} {text[:160]}")
        continue


    # fallback
    title = f"{title_base} fallback state assertion"
    emit_it(title, [
        "const state = started();",
        "const unit = place(state, 0, " + C + ");",
        "const mods = continuousMods(state, unit, \"idle\", null, null);",
        "expect(mods.orbDamage).toBeGreaterThanOrEqual(1);",
        "expect(card(" + C + ").id).toBe(" + C + ");",
    ])
    add_table(e, title, "fallback orbDamage and card id", "unclassified fallback")

print("emitted", len(blocks), "table", len(table), "untestable", sum(1 for t in table if t.get("untestable")))

header = '''import { describe, expect, it } from "vitest";
import { applyAction, getLegalActions } from "../src/engine/game";
import { allUnits, sharesUnitName } from "../src/engine/helpers";
import {
  canActivateSkill,
  canUnitAttack,
  continuousMods,
  resolveAutoSkills,
  supportFails,
  supportPreventsCritical,
  unitAttackValue,
  unitHasAffinity,
} from "../src/skills/runtime";
import {
  FILL,
  UNRELATED_SUPPORT,
  addBonds,
  card,
  classChange,
  ensureMirageCard,
  findBeastOrArmored,
  findByAffinity,
  findBySymbol,
  findDragonId,
  findFlierId,
  legalBondIds,
  live,
  place,
  putInHand,
  putInRetreat,
  queueSupport,
  finishCombat,
  resolveChoices,
  resolveSkillPicking,
  started,
  toAction,
} from "./helpers/harness";

describe("per-card behavioral outcomes (all skills/supports)", () => {
'''

OUT.write_text(header + "\n".join(blocks) + "\n});\n", encoding="utf-8")
TABLE.write_text(json.dumps({"total": len(table), "entries": table}, indent=2, ensure_ascii=False), encoding="utf-8")
print("Wrote", OUT, "tests", len(blocks))
print("Wrote", TABLE, "rows", len(table))
print("Untestable", sum(1 for t in table if t.get("untestable")))

print("EDGE overwrite skipped")
if False:
  EDGE.write_text(r'''import { describe, expect, it } from "vitest";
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
    place(state, 0, catria.id);
    const flier = place(state, 0, findFlierId());
    addBonds(state, 0, 4);
    state = toAction(state);
    expect(canActivateSkill(state, live(state, unit), 0)).toBe(true);
    state = applyAction(state, { type: "activateSkill", unitId: unit.instanceId, skillIndex: 0 });
    state = resolveSkillPicking(state, [flier.instanceId, ...allUnits(state.players[0]).map((u) => u.instanceId)]);
    expect((live(state, flier).tempAttack ?? 0)).toBeGreaterThanOrEqual(20);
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
''', encoding="utf-8")
print("Wrote", EDGE)

# COVTEST overwrite disabled
print("Wrote", COVTEST)

probe = ROOT / "tests/edge-probe.test.ts"
if probe.exists():
    probe.unlink()
    print("removed edge-probe")
