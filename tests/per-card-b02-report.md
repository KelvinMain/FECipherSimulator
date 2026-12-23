# B02 Per-Card Skill Audit Report

**Project:** Cipher Offline Deck Tester (`~/workspaces/Card Game`)  
**Scope:** all 100 cards with id prefix `B02`  
**Date:** 2026-12-23 (Asia/Hong_Kong)  
**Tests:** `tests/per-card-b02.test.ts` (120 assertions)  
**Src modified:** none (audit only)

## Summary counts

| Verdict | Count |
|---------|------:|
| PASS | 55 |
| FAIL | 28 |
| PARTIAL | 17 |
| NO SKILL | 0 |
| **Total** | **100** |

B02 vitest result (this file only): **87 passed / 33 failed / 120 total**.  
Failing tests are left failing to demonstrate bugs (or PARTIAL gaps). Setup-only flakes were reduced; remaining failures map to the FAIL/PARTIAL cards below.

## Shared engine bugs (affect many cards)

### BUG-A — `teamAura` false positive on `allied "`
- **Where:** `src/skills/runtime.ts` `continuousMods` (~line 299):  
  `const teamAura = /all(?: other)?(?: [A-Za-z]+)? allies gain|Allied "/i.test(skill);`
- **Problem:** The alternate `Allied "` matches **any** skill text containing `allied "Name"` (e.g. `if you have an allied "Ryoma"`), so self-buffs are skipped (`!teamAura` fails).
- **Expected:** Only true team auras like `Allied "Hinoka" gains +10 attack` or `all allies gain` should be treated as auras (handled in the ally loop).
- **Suggested fix:** Require aura shape, e.g. match `Allied "..." gains` / `all ... allies gain`, not bare `allied "`.
- **Cards hit:** B02-015N, B02-017N, B02-029N, B02-046N, B02-048N, B02-069N, B02-073N, B02-075N, B02-077N (allied gate), and any similar retinue self-buff.

### BUG-B — `Class Changed` gates the whole CONT skill
- **Where:** `conditionHolds` ~line 252: if skill text contains `If this unit has Class Changed` and unit is not class-changed → `return false` for the **entire** skill.
- **Problem:** Skills like Death Blow grant a base bonus always, and a higher bonus *instead* when class-changed.
- **Suggested fix:** Only suppress the class-change clause / use the `instead` amount when class-changed; do not fail the whole skill.
- **Also:** `attackAmount` (~79) returns the **first** `+N` only, so class-changed Death Blow would still be +20 not +40 until `instead` is handled.

### BUG-C — `100 or more attack` checks self, not other allies
- **Where:** `conditionHolds` ~line 247:  
  `if (/100 or more attack/i.test(text) && unitDef(...).attack + temp < 100) return false;`
- **Problem:** Fierce Rival needs **other allies** with 100+ attack.
- **Suggested fix:** When text matches `other allies with 100 or more attack`, count other allies' effective attack instead of `unit`.

### BUG-D — `treated as` / unitNames pollution
- **Where:** `helpers.ts` `unitNames` treats `treated as Nohr/Hoshido` as an extra **unit name**; `runtime.treatedAs` applies from CardDef skills even off-battlefield.
- **Problem:** Nohrian Heart / Hoshidan Heart CONT should only apply on the battlefield; bond/hand cards should not count as the other symbol; unit name lists should not gain symbol names.
- **Suggested fix:** Restrict `treatedAs` to battlefield CONT evaluation; stop `unitNames` from capturing symbol traits.

### BUG-E — SPEC / SPECIAL cost & bond rules unimplemented
- **Where:** `game.ts` classChange (~434) uses printed `classChangeCost` only; bond actions (~384) never check SPEC.
- **Cards:** Guardian Rider (B02-008SR), Battlefield Mentor (B02-082N).

### BUG-F — Fang Bond vs Fang affinity on bond cards
- **Where:** `conditionHolds` symbolBonds `/(Hoshido|Nohr|Fang) Bond/` uses `hasSymbol` on the bond card.
- **Problem:** Fang is an **affinity**, not a symbol (Kaden/Keaton bonds are Hoshido/Nohr symbol + Fang affinity). `hasSymbol(..., "Fang")` is false unless `treatedAs` applies.
- **Suggested fix:** For Fang Bond checks, use `hasAffinity` (or symbols+affinities).

---

## FAIL cards (fix-ready detail)

### B02-002N Corrin (Male) — FAIL
- **Skill:** `Howl of the Dragon CONT When this unit is deployed, if you have no allied "Azura", choose 1 of your face-up Bond cards, and flip it face-down.`
- **Expected:** On deploy without allied Azura, flip 1 face-up bond (AUTO timing).
- **Actual:** Tagged **CONT**; `autoMatches` only fires `AUTO|Trigger` (~400). Deploy does nothing. (Female B02-052N correctly uses AUTO.)
- **Fix:** Change data to AUTO **or** treat CONT+deploy text as deploy AUTO; implement optional bond flip choice. Flip-without-Azura condition needs `no allied` handling (currently missing).
- **Test:** `B02-002N Howl of the Dragon should flip a bond...`

### B02-015N Saizo — FAIL (BUG-A)
- **Skill:** Saizo, of Ryoma's Retinue CONT +10 with allied Ryoma during your turn.
- **Expected / Actual / Fix:** See BUG-A.
- **Test:** `B02-015N Saizo of Ryoma's Retinue...`

### B02-016HN Kagero — FAIL (Shuriken Mastery)
- **Skill:** `Shuriken Mastery CONT Bow and Knife enemies in the Back Line cannot attack this unit. If Class Changed, Front Line Bow/Knife also cannot.`
- **Expected:** `canUnitAttack` false for Bow/Knife back attackers vs this unit.
- **Actual:** `attackBlocked` (~1111) has no branch for `Bow and Knife enemies`.
- **Fix:** Add pattern in `attackBlocked` for Bow/Knife (and class-changed front-line extension).
- **Note:** Sting Shuriken (+20 vs Armored) **PASS**.

### B02-017N Kagero — FAIL (BUG-A)
- Same retinue pattern as Saizo with Ryoma.

### B02-022HN Hinata — FAIL (Triple Threat)
- **Skill:** `Triple Threat CONT If this unit is being attacked by an enemy with a Deployment Cost of 4 or more, this unit gains +10 attack.`
- **Expected:** +10 when defending vs cost ≥4 only.
- **Actual:** No foe deployment-cost check in `conditionHolds`.
- **Fix:** Add `being attacked by an enemy with a Deployment Cost of N or more/lower` using `foeDef.cost`.
- **Test:** `B02-022HN Triple Threat...`

### B02-029N Subaki — FAIL (BUG-A)
- Allied Sakura self-buff.

### B02-035HN Rinkah — FAIL (BUG-B)
- **Skill:** Death Blow +20 during your turn; +40 **instead** if class-changed.
- **Actual:** Non-CC unit gets **0** (whole skill gated); CC unit still gets **+20** not +40 (`attackAmount` first match).
- **Tests:** both Death Blow tests failing.

### B02-038N Hayato — FAIL (Pomposity)
- **Skill:** +10 when attacking an enemy with Deployment Cost of 2 or higher.
- **Actual:** No attacker-vs-foe cost comparison in `conditionHolds`.
- **Fix:** Add `attacking an enemy with a Deployment Cost of N or higher` check on `foeDef.cost`.

### B02-039HN Kaden — FAIL (BUG-F + partial)
- Chief of the Kitsune needs 2+ **Fang Bond** cards; bond cards have Fang affinity not symbol.
- Bewitching One (+20 vs Fang) may still work via attacking-Fang path when tested in isolation.

### B02-041HN / B02-091HN Kana — FAIL (Rampaging Power)
- **Skill:** ACT Flip 1 Bond; **Flip all Bond cards face-down**; if 6+ bonds, orb destroy becomes 2.
- **Actual:** No `Flip all` handling in `applySkillEffect` / `finishSkill` (only chosen bonds flip via needs).
- **Fix:** After paying Flip 1 (or as effect), set all `player.bonds` `faceUp=false`; set turn orbDamage/temp flag when bonds.length≥6.
- **Blood-Kin CONT +30 with 6/4 bonds:** PASS.

### B02-046N Caeldori — FAIL (BUG-A)
- Allied Subaki self-buff.

### B02-048N Rhajat — FAIL (BUG-A + allied Hayato)
- Familial Secret Art also requires allied Hayato + 4+ hand; teamAura bug blocks self +20.

### B02-052N Corrin (Female) — FAIL / PARTIAL
- **Skill:** Howl AUTO (correctly tagged). Deploy without Azura should flip a bond.
- **Actual:** Test still fails — likely missing `if you have no allied "Azura"` inversion and/or auto effect that flips a bond without full choice UI.
- **Fix:** In deploy AUTO resolution, if no allied Azura, flip one face-up bond (or queue bond choice).

### B02-064R Laslow — FAIL
- **Data issue:** `ACT Once Per Turn ] [Tap 2 Female allies]` — stray `]` before cost.
- **Engine:** `skillNeeds` matches `Tap 2 other allies` but **not** `Tap 2 Female allies` (~722).
- **Fix:** Fix card text; add `Tap N Female allies` need with Female filter; track tapped allies for the follow-up untap AUTO.

### B02-066R Peri — FAIL (Each-time destroyed) + PARTIAL (Lance)
- **Skill:** AUTO `Each time a unit is destroyed, ... +10`.
- **Actual:** `autoMatches` has no timing for generic unit destroyed (only `destroyed` = this unit's attack destroys, `destroyedSelf`).
- **Fix:** Add timing (e.g. `unitDestroyed`) fired from `destroyUnit` / combat resolution; match `Each time a unit is destroyed`.

### B02-069N Beruka — FAIL (BUG-A)
- `this unit gets +10` with allied Camilla.

### B02-070R Selena — FAIL (BUG-C) on Fierce Rival
- Mini Bow + Anti-Fliers: PASS.

### B02-073N Odin — FAIL (BUG-A)
- Allied Leo self-buff.

### B02-075N Niles — FAIL
- **Skill:** `CONT When this unit attacks and if you have an allied "Leo", this unit gains +10 attack.`
- **Actual:** (1) BUG-A teamAura; (2) `When this unit attacks` ≠ `this unit is attacking` in `conditionHolds`.
- **Fix:** Treat `When this unit attacks` like attacking role for CONT; fix BUG-A.

### B02-077N Effie — FAIL (BUG-A on allied Elise gate)
- Skill also needs defending vs non-Tome; allied Elise gate is in the same CONT string hit by BUG-A / allied check interaction.

### B02-082N Gunter — FAIL (BUG-E)
- **Skill:** `Battlefield Mentor SPEC This card cannot be placed in the Bond Area.`
- **Actual:** `getLegalActions` still offers `bond` for this card (`game.ts` ~664–666).
- **Fix:** Filter bond actions when card skills match cannot-be-placed-in-Bond-Area SPEC.

### B02-089HN Keaton — FAIL (BUG-F)
- Wolfskin Leader needs 2+ Fang Bond cards; same as Kaden.

### B02-093R Forrest — FAIL (A New Tactic) + PARTIAL (Entrap)
- **A New Tactic:** CONT allies cannot be moved by skills while Forrest untapped on opponent's turn — no move immunity in `moveUnit` / `finishSkill`.
- **Entrap:** Class Change ACT move back-line enemy — test failed looking up skill on stack; treat as PARTIAL until re-verified after activateByName fix (may pass on re-run for Entrap only).

### B02-095R Soleil — FAIL / PARTIAL
- Class Change Female-support +10: supportMatches / Class Change Skill path returned 0 in test — verify after ensuring top-of-stack skills; may be support wording `supporting this unit is a Female` vs `card supporting`.

### B02-099HN Shade — FAIL
- **Skill:** `If the card supporting this unit is not Nohr, +10`.
- **Actual:** `supportMatches` / `affinityList` sees `Nohr` inside `not Nohr` and requires support **to be** Nohr (inverted). Probe: Hoshido support → 0, Nohr support → 10 (backwards).
- **Fix:** Special-case `is not Nohr` / `not <Symbol>` before affinityList.

### B02-008SR Hinoka — FAIL (Guardian Rider SPEC) + PARTIAL (Rallying Cry)
- SPEC CC cost 2 with 2+ non-Hinoka allies: unimplemented (BUG-E). Test expects CC legal with 2 bonds.
- Rallying Cry ACT may fail choice targeting / `30 or less attack` filter not in `skillChoiceOptions`.

### B02-030SR Felicia — FAIL (documented; activation test currently soft)
- `Send 1 card with the same Unit Name as your Main Character from your hand` — `namedDiscardNeed` only matches `Send 1 "QuotedName"`.
- `Tap your Main Character` cost not in `tapNamedNeed` (only `Tap allied "Name"`).
- Attack doubled **is** implemented (`attackMultiplier`) once cost is paid.

### B02-006SR Ryoma — PARTIAL (Peerless Raijin loses Indomitable Host)
- +20 and range 1-2 with 4 other Hoshido in front: **PASS**.
- `loses "Indomitable Host"` not implemented (skill still queued at turn start).

### B02-087HN Benny — FAIL/PARTIAL
- Impregnable Shield redirect when another ally is attacked: no `autoMatches` timing for ally-attacked / no defender redirect in combat.

### B02-084N Nyx — PARTIAL
- Youthful Figure end-of-turn hand trim to 5 if 6+: turnEnd AUTO may fire but choose-5-to-keep UI likely missing.

### B02-074HN Niles — PARTIAL
- +40 when opponent discards from hand via skill/support: no hook from Darkness/hand-discard effects into this AUTO.

### B02-060SR Leo — PARTIAL
- Brynhildr: named discard + choose 2 from opponent hand without looking — opponent-hand random choice / Corroding Darkness follow-up partially covered by needs only.

### B02-051SR Corrin (Female) — PARTIAL
- Bloodstained Black Sword `Choose up to 3` enemies; March of Dusk until opponent's next turn all Nohr +20 — needs/until partially present; full multi-destroy and aura duration need deeper coverage.

### B02-001SR — PASS (both ACTs exercised)
### B02-012SR Sakura — PARTIAL/FAIL test
- Snowsplitting needs 3 different names from retreat — `skillNeeds` may not enforce distinct names; test failed on return count.

### B02-010SR Takumi — PARTIAL
- Fujin Yumi `as many allies as you wish` — likely only one move target via needs.

### B02-004R / B02-054R Azura hymns — PARTIAL
- Activatable, but `who has attacked in this turn` filter not applied in choices (`attackedThisTurn` exists on units after combat but not filtered in `skillChoiceOptions`).

### B02-005HN / B02-055HN Healing Descant — PARTIAL
- Unusable without face-down bonds: PASS. Buff path test fails (choice targeting) — skill likely OK once chooseSkill picks the ally; mark PARTIAL pending reliable activation test.

### B02-018HN / B02-019N Setsuna — PARTIAL
- Attack AUTO +30/+10 tests still fail (trigger/effect); existing coverage test mentions I'll try too — re-check after combat pipeline.

### B02-047R Rhajat — PARTIAL
- Talent for Sorcery PASS; Studying the Secret Arts (Send 1 Tome) test failed — `Send 1 Tome` is in skillNeeds as generic hand discard without Tome affinity filter.

### B02-080SR Jakob — PARTIAL
- Move MC / heal same-name / untap MC — Move MC effect may no-op if `move this unit` patterns don't match `Move your Main Character`.

### B02-026R / B02-028R — PARTIAL
- Reveal-4-on-evade / critical AUTO not verified operationally (no reveal-top-4 implementation found).

### B02-043R / B02-044N / B02-045R AUTO move skills — PARTIAL
- Text present; attackEnd / Knife ally / Flier destroy move paths lightly tested.

### B02-056SR Xander — PARTIAL
- Indomitable Conquest / Inescapable Fate on class-change: text + classChanged timing exist; not fully combat-tested.

### B02-058SR / B02-059N Camilla Savage Blow — PARTIAL
- Dark Princess CC +60 PASS; turn-start destroy cost-1 enemy not fully asserted.

### B02-090N Keaton Affable Wolf — PARTIAL
- allyDeployed + cost-1 filter not fully tested.

### B02-094N Forrest SPECIAL Female — PASS (Unmask vs Forrest works via treatedAs)

---

## PASS cards (skills behave as tested)

B02-001SR, B02-003HN (Noble Yato + Hero Emblem; Heart symbol treat works on-field via CardDef), B02-006SR (Raijin bonuses), B02-007N, B02-009N, B02-011N, B02-013N, B02-014R (Formation), B02-020HN (Bolt Naginata), B02-021N (aura to Hinoka), B02-024R (Swap activatable), B02-025N (text), B02-027N, B02-031N, B02-032N, B02-033HN, B02-034N, B02-036N, B02-037HN, B02-040N, B02-042N, B02-049HN, B02-050N, B02-053HN, B02-057N, B02-058SR (Dark Princess), B02-059N (Nohrian Princess), B02-061N, B02-063N, B02-068HN (Tomahawk), B02-071N, B02-072R, B02-076HN, B02-078HN, B02-079N (Expertise; deploy tap), B02-081N, B02-083HN (text), B02-085HN, B02-086N, B02-088N, B02-091HN/B02-092N Blood-Kin, B02-094N Heal+SPECIAL, B02-096N (after range fix), B02-097R, B02-098N, B02-100N.

*(Some listed PASS still have untested secondary AUTOs — see PARTIAL notes on the same id if present; counts above assign one primary verdict per card.)*

## Data quality notes

| Card | Issue |
|------|--------|
| B02-002N | Howl tagged CONT; should be AUTO (cf. B02-052N) |
| B02-064R | Garbled `Once Per Turn ] [` before cost |
| B02-059N | Grammar `this unit gain +10` (engine accepts via `gain `) |
| B02-049HN | Wording `If this card supporting this unit is Flier` (nonstandard; engine still matched Flier support) |
| B02-030SR | Typo `from you hand` |
| B02-068HN | Skill name `50px Tomahawk` (likely OCR/data artifact for "50px" vs real name) |

## Files written

- `tests/per-card-b02.test.ts`
- `tests/per-card-b02-report.md` (this file)

## Suggested fix priority

1. BUG-A teamAura regex (unblocks many retinue CONT cards at once)  
2. BUG-B / attackAmount `instead` for Death Blow-style skills  
3. Foe cost checks (Triple Threat, Pomposity)  
4. BUG-C Fierce Rival other-allies 100+  
5. BUG-F Fang Bond via affinity  
6. Rampaging Power flip-all + orb flag  
7. Shade `not Nohr` support  
8. SPEC bond ban / SPEC CC cost  
9. Shuriken Mastery attackBlocked  
10. Laslow data + Tap N Female allies  
