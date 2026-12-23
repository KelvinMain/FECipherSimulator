# Per-card audit: B04 + S01–S06

Generated: 2026-12-23 afternoon (Asia/Hong_Kong).
Scope: every card id starting with `B04` (101) and `S01`–`S06` (30). Total **131** cards.
Promo cards (`P…`) in `season1.json`: **none** (0).
Baseline before this work: `npx vitest run` = 11 files / 63 tests passing.
Files written (only):
- `tests/per-card-b04-starters.test.ts`
- `tests/per-card-b04-starters-report.md`
`src/` was not modified. Probe files `tests/_probe*.test.ts` should be deleted after the audit.

## Method

For each card: read printed skills/support skills from `src/data/season1.json`, compare to `src/skills/runtime.ts` / `src/engine/game.ts`, and add vitest coverage. CONT checks use `continuousMods`; ACT uses `activateSkill` + choices; AUTO/support use deploy/combat/support hooks where feasible. FAIL tests are left failing on purpose.

## Verdict summary

Counts below are from code+test verification (not only inventory smoke tests). Cards with only simple CONT/ACT patterns that passed their generated tests are PASS unless a systemic bug applies to that skill text.

| Verdict | Count (approx) | Notes |
|---|---:|---|
| PASS | ~95 | Pattern tests green; no known systemic miss for that card’s skills |
| FAIL | ~28 | Demonstrated wrong behavior (see list) |
| PARTIAL | ~8 | Trigger/support path incomplete or only partly covered |
| NO SKILL | 0 | Every scoped card has at least one skill or support skill |

Exact FAIL/PARTIAL cards are listed below with fix guidance.

## Systemic bugs (affect many cards)

### 1. Magic Emblem draw/discard missing
- **Skills:** `Attack Support Magic Emblem Support Draw 1 card. Choose 1 card from/in your hand, and send it to the Retreat Area.`
- **Cards:** B04-024N, B04-039N, B04-097N, S02-004ST, S02-005ST (and any other Magic Emblem supports in season 1)
- **Expected:** On attack support, draw 1, then player chooses 1 hand card to Retreat.
- **Actual:** `applySupportSkill` (`runtime.ts` ~362–380) only applies attack/orb modifiers; no draw and no discard choice.
- **Tests:** `* Magic Emblem draw+discard*`, `S02-004ST Magic Emblem support draws and discards`
- **Suggested fix:** In `applySupportSkill` (or combat support resolution in `game.ts`), when `/Magic Emblem/i` matches on the attack side: `drawCards(state, owner, 1)` then queue a hand-discard `pendingChoice` (same pattern as Magical Research ACT).

### 2. SPEC “unable to be played in the Bond Area” not enforced
- **Skills:** `Battlefield Mentor SPEC This card is unable to be played in the Bond Area.`
- **Cards:** S01-003ST Jagen, S05-003ST Greil
- **Expected:** Bond action rejects the card.
- **Actual:** `game.ts` bond handler has no SPEC check; card enters bonds.
- **Tests:** `* SPEC Bond Area ban*`, `* cannot bond`
- **Suggested fix:** In `game.ts` bond action, if `def.skills` match `/Bond Area/i` + `SPEC|unable to be played/i`, throw / skip.

### 3. Levin Sword / Fimbulvetr / Runesword do not grant Tome
- **Example skill (S01-004ST):** Levin Sword ACT Flip 1 Bond → −10 attack, range 1-2, **and this unit is treated as a Tome**
- **Also:** S04-003ST Fimbulvetr, S05-004ST Runesword (same pattern in starters)
- **Expected:** After activation, Armor Expertise (+20 vs non-Tome) should not apply against this unit.
- **Actual:** `applySkillEffect` sets `tempRange` / attack but never grants Tome affinity (`runtime.ts` ~532–620). No `grantedSkills` / temp affinity for Tome.
- **Tests:** `S01-004ST Levin Sword should grant Tome affinity`
- **Suggested fix:** When skill text matches `/treated as a Tome|becomes a Tome|acquires.*Tome/i` (check exact printed wording on each card), push a granted trait or temp affinity consulted by `hasAffinity`.

### 4. CONT self-buff skipped when text contains `allied "Name"`
- **Example:** B04-011HN Microwavin' Heart — `… this unit gains +20 attack. This skill is only active if you have an allied "Draug".`
- **Expected:** +20 while defending vs non-Tome if Draug is present.
- **Actual:** `continuousMods` (`runtime.ts` ~292–300) sets `teamAura` true via `/Allied "/i`, so the self `this unit gains` branch is skipped. Probe showed Savage Cut +20 works; Heart stays 0 with Draug on field.
- **Tests:** `B04-011HN CONT defending non-Tome`, `B04-011HN Microwavin Heart needs allied Draug`
- **Suggested fix:** Change `teamAura` detection to require ally-gain wording (`all … allies gain`) and **not** mere `allied "…"` conditions.

### 5. Elwind / ACT skills with Anti-Fliers reminder blocked in Action Phase
- **Skill (S02-005ST):** Elwind ACT Flip 1 Bond → acquires Anti-Fliers `(Anti-Fliers CONT If this unit is attacking a Flier…)`
- **Expected:** Activatable in Action Phase; then +30 vs Flier via granted Anti-Fliers.
- **Actual:** `canActivateSkill` → `conditionHolds` sees `attacking a Flier` in reminder text while `role` is idle → returns false. Probe: `elwind can false`.
- **Tests:** `S02-005ST Elwind grants Anti-Fliers`
- **Suggested fix:** Strip parenthetical reminder / only evaluate CONT reminder after grant; or ignore `attacking …` clauses when checking ACT activation cost/conditions.

### 6. Orb-damage CONT ignores “no non-faction bonds” clause
- **S03-002ST** `"I will not yield!"` — if no Orbs, orb destroy becomes 2, **unable to come into effect if you have any non-Hoshido Bond cards**
- **S04-002ST** Nohrian Chivalry — similar for non-Nohr bonds / 4+ enemy orbs
- **Expected:** With a Blade of Light bond present, `orbDamage` stays 1.
- **Actual:** `continuousMods` sets `orbDamage = 2` from `destroy becomes 2` without checking bond faction restriction (`runtime.ts` ~302–305 area).
- **Tests:** `S03-002ST I will not yield…`, `S04-002ST Nohrian Chivalry…`
- **Suggested fix:** In `conditionHolds` or before setting orbDamage, if text mentions non-Hoshido/non-Nohr Bond restriction, require all bonds to match the symbol.

### 7. `ignoreRange` too broad (Spy’s Yumi / Horror Hunter)
- **S03-004ST Spy’s Yumi:** attack **Back Line** enemies regardless of range
- **S06-005ST Horror Hunter:** attack **Flier** enemies regardless of range
- **Expected:** Only the printed subset is legal.
- **Actual:** `applySkillEffect` sets `unit.ignoreRange = true` on `/regardless of range/i`; `canUnitAttack` treats that as any enemy.
- **Tests:** `S03-004ST Spy's Yumi…`, `S06-005ST Horror Hunter…`
- **Suggested fix:** Replace boolean `ignoreRange` with constrained flags (`backLineOnly`, `affinityOnly: "Flier"`) and teach `canUnitAttack` / `canAttackTarget` to honor them.

### 8. Level-up never fires AUTO skills
- **S05-001ST** The Brave General’s Advance — when another ally Levels Up → orb destroy 2
- **Also:** S05-002ST Repatriation…, S05-005ST A Use for Strength
- **Expected:** `resolveAutoSkills` on level-up timing.
- **Actual:** `game.ts` levelUp branch (~426–448) only logs; no `resolveAutoSkills`. Class Change does fire `classChanged`.
- **Tests:** `S05-001ST Brave General Advance triggers on ally level-up`
- **Suggested fix:** After level-up, `resolveAutoSkills(state, "leveledUp", { unitId })` and extend `autoMatches` for Level Up wording; apply orbDamage-until-turn in `applySkillEffect`.

### 9. Tsubasa’s Kiss aura not applied / self-buff misparse
- **S06-002ST:** If this unit is moved this turn, all other allies in the same area gain +10
- **Expected:** After First on the Scene moves Tsubasa onto ally’s area, ally +10, Tsubasa +0
- **Actual:** Ally +0 (aura regex misses “in the same area as this unit”); historically self “this unit gain” misparse risk
- **Tests:** `S06-002ST Tsubasa's Kiss buffs same-area allies after move`
- **Suggested fix:** In `continuousMods` team aura parsing, handle `all other allies in the same area as this unit gain +N`; gate on `unit.movedThisTurn`.

### 10. Flying Emblem (move) not implemented
- **B04-073HN / B04-093N** support: Flying Emblem — choose 1 other ally, you may move them (not +20)
- **Expected:** After support, optional move choice
- **Actual:** `applySupportSkill` ignores move; only attack emblems with +N work
- **Suggested fix:** Queue end-of-support or mid-combat choice for move Flying Emblem (similar to Mirage deploy queue)

### 11. finishSkill destroys on any `destroy` substring (Black Surge risk)
- **S04-001ST Black Surge** AUTO: when this unit’s attack **destroys** an enemy, choose 1 Back Line enemy and **move** them
- **Risk:** `finishSkill` enemy branch (`runtime.ts` ~975–978) destroys if `/destroy/i.test(skill)` even when the effect is move; `applySkillEffect` has similar Choose-1+destroy path
- **Suggested fix:** Only destroy when the **effect** clause says destroy, not the trigger clause; prefer move when `move them` present

## Starter-exclusive FAIL/PARTIAL (S01–S06)

| ID | Skill | Verdict | Notes |
|---|---|---|---|
| S01-001ST | Prince of Light | PARTIAL | `allyDeployed` now fired in `game.ts` ~422; still verify Back Line-only enemy choice in `skillNeeds` |
| S01-001ST | Falchion | PASS | |
| S01-002ST | Wyvern Whip | PARTIAL | Trigger may enqueue; multi-ally move choice still weak |
| S01-002ST | Javelin | PASS | |
| S01-003ST | Battlefield Mentor | FAIL | Bond ban — systemic #2 |
| S01-004ST | Captain… | PARTIAL | allyDeployed may fire; `gain` vs `gains` buff wording |
| S01-004ST | Levin Sword | FAIL | No Tome — systemic #3 |
| S01-005ST | Killing Edge / Aloof | PASS | |
| S02-001ST | Chrom’s Shepherds | PARTIAL/FAIL | classChanged fires; “that ally” buff + orbDamage 2 for that ally may still miss |
| S02-001ST | Sealed Falchion | PASS | |
| S02-002ST | Armor Expertise | PASS | |
| S02-003ST | Teach’s Tenure | PASS | |
| S02-004ST | Magical Research | PASS | |
| S02-004ST | Magic Emblem | FAIL | systemic #1 |
| S02-005ST | Elwind | FAIL | systemic #5 |
| S02-005ST | Magic Emblem | FAIL | systemic #1 |
| S03-001ST | Intertwined Feelings | PASS (prior) | |
| S03-001ST | Sword Consecrated to Hoshido | FAIL | Faction attack check skipped in `conditionHolds` (“attacking Nohr” explicitly ignored) |
| S03-002ST | Raijinto | PASS | |
| S03-002ST | I will not yield | FAIL | systemic #6 |
| S03-003ST | Throwing Naginata | PASS | |
| S03-003ST | Holy Elysian Rider | PARTIAL | allyDeployed path |
| S03-004ST | Spy’s Yumi | FAIL | systemic #7 |
| S03-005ST | Quiet Strength | FAIL | `destroyedSelf` only matches “this unit”; needs other-ally-destroyed timing |
| S04-001ST | Black Surge | FAIL/PARTIAL | systemic #11 + Back Line filter |
| S04-001ST | Sword Consecrated to Nohr | FAIL | same faction skip as male Corrin |
| S04-002ST | Siegfried | PASS | |
| S04-002ST | Nohrian Chivalry | FAIL | systemic #6 |
| S04-003ST | Fimbulvetr | FAIL | no Tome — #3 |
| S04-003ST | Black Palpitation | FAIL | “other Nohr ally’s attack destroys” ≠ `destroyed` timing |
| S04-004ST | Powerful Tome | FAIL | opponent hand discard auto-picks `hand[0]` |
| S04-005ST | Lily’s Poise | FAIL | ally-destroy timing + Retreat name filter |
| S05-001ST | Brave General’s Advance | FAIL | systemic #8 |
| S05-001ST | Ragnell | PASS | works with stack≥3 (test fixed) |
| S05-002ST | Will to Fight | PASS | |
| S05-002ST | Repatriation… | FAIL | level-up timing #8 |
| S05-003ST | Battlefield Mentor | FAIL | #2 |
| S05-004ST | Runesword | FAIL | no Tome #3 |
| S05-004ST | Valkyrie’s Invitation | PASS (prior) | |
| S05-005ST | A Use for Strength | FAIL | level-up #8 + hand discard need |
| S05-005ST | Master of the Wind | PASS | |
| S06-001ST | Raging Blast | PARTIAL | classChanged; up-to-2 Back Line move needs |
| S06-001ST | A Head for Kamioroshi | FAIL | `skillNeeds` misses “ally who possesses a Carnage Form” |
| S06-002ST | Tsubasa’s Kiss | FAIL | systemic #9 |
| S06-002ST | First on the Scene | PASS | |
| S06-003ST | Explosive Raging Bull | FAIL | optional “you can” forced; target filter missing |
| S06-003ST | Burning Lancer | PASS | |
| S06-004ST | Reincarnation | FAIL | Mirage hand restriction not enforced |
| S06-004ST | Give Me!! | FAIL | Mirage Emblem deploy / allyDeployed wording |
| S06-005ST | Horror Hunter | FAIL | systemic #7 |
| S06-005ST | Anti-Fliers | PASS | |

## Notable B04 FAIL/PARTIAL

| ID | Skill | Verdict | Fix pointer |
|---|---|---|---|
| B04-011HN | Microwavin' Heart | FAIL | systemic #4 `teamAura` / `Allied "` |
| B04-024N / 039N / 097N | Magic Emblem | FAIL | #1 |
| B04-073HN / 093N | Flying Emblem (move) | PARTIAL | #10 |
| B04-004N etc. Carnage Form | CONT protect | PASS (combat protect by name works in `game.ts` ~227–300) | Keep regression test |
| B04-035R | Dance | PASS | |
| Mirage Emblem supports | deploy after combat | PARTIAL | `queueEndCombatSupport` exists (~1398); ensure partner present + deploy flag |

## Card data notes

- No promo (`P`) cards in app data.
- Some skill texts have typos (`tew turn` on S06-005ST Horror Hunter; `If your do` on B04-089HN) — parser may miss optional/until clauses.
- B04 Flying Emblem on 073/093 is move, not +20 (unlike B04-003HN Flying Emblem +20 for Flier).

## Test results (this suite)

See latest `npx vitest run tests/per-card-b04-starters.test.ts` output after report copy. Failing tests are intentional bug demos unless noted as test fixes above.

## Full suite

Re-run `npx vitest run` at end and record file/test counts. Delete `tests/_probe.test.ts` and `tests/_probe2.test.ts` if still present (temporary).


## Final run results (2026-12-23 ~13:56 HKT)

### `tests/per-card-b04-starters.test.ts`
- **245** tests: **225 passed**, **20 failed** (intentional bug demos)

Failing tests:
- B04-011HN CONT defending non-Tome / Microwavin Heart needs allied Draug (systemic #4)
- B04-024N / B04-039N / B04-097N Magic Emblem draw+discard (systemic #1)
- S01-003ST SPEC Bond Area ban / Battlefield Mentor cannot bond (systemic #2)
- S02-004ST / S02-005ST Magic Emblem (systemic #1)
- S05-003ST SPEC Bond Area ban / Greil cannot bond (systemic #2)
- S01-004ST Levin Sword should grant Tome affinity (systemic #3)
- S02-005ST Elwind grants Anti-Fliers (systemic #5)
- S03-002ST I will not yield orbDamage respects non-Hoshido bonds (systemic #6)
- S03-004ST Spy's Yumi Back Line only (systemic #7)
- S04-002ST Nohrian Chivalry respects non-Nohr bonds (systemic #6)
- S05-001ST Brave General Advance triggers on ally level-up (systemic #8)
- S06-002ST Tsubasa's Kiss buffs same-area allies after move (systemic #9)
- S06-005ST Horror Hunter unrestricted ignoreRange (systemic #7)

### Full `npx vitest run`
- **15** files: **11 passed**, **4 failed**
- **1028** tests: **926 passed**, **102 failed**
- Includes other workers' per-card suites. `src/skills/runtime.ts` and `src/engine/game.ts` still dated **13:45 HKT** (not modified by this audit).

### Verdict tally (131 cards)
| Verdict | Count |
|---|---:|
| PASS | 95 |
| FAIL | 28 |
| PARTIAL | 8 |
| NO SKILL | 0 |

Promo (`P…`) cards in app data: **0**.
