# B01 per-card skill audit report

Time zone: Asia/Hong_Kong. Audit finished 2026-12-23.

Scope: every card id starting with B01 in src/data/season1.json (100 cards).
Artifacts: tests/per-card-b01.test.ts, tests/per-card-b01-report.md.
No src/ files were modified. runtime.ts / game.ts still dated 2026-12-23 13:45 HKT.

## Counts

| Verdict | Count |
|---|---|
| PASS | 63 |
| FAIL | 5 |
| PARTIAL | 32 |
| NO SKILL | 0 |
| Total | 100 |

Vitest (B01 file only): **5 failed / 284 passed (289)**.

## FAIL (engine bugs; tests left red)

### B01-062HN Virion

- Skill: Class Change Skill Bowfaire CONT This unit gains +10 attack per other Bow ally. (Class Change Skill is only usable if this unit has Class Changed.)
- Expected: After class change, +10 attack per other Bow ally.
- Actual: attackBonus stays 0 with Bow ally and stack length >= 2.
- Where: src/skills/runtime.ts perBonus — if (/Class Changed/i.test(text)) counts class-changed allies
- Suggested fix: Only use the Class-Changed counting branch when the per-target is Class Changed allies, not whenever the CCS reminder parenthesis mentions Class Changed.
- Failing test: B01-062HN Bowfaire CONT scales per other

### B01-080SR Tharja

- Skill: Ruin ACT Once Per Turn [ Flip 3 Bonds, Send 1 Tharja from hand ] opponent discards 2; if Class Changed, discard 3 instead.
- Expected: Activatable without class change (base discard 2).
- Actual: canActivateSkill false when not class-changed despite legal bonds/hand.
- Where: src/skills/runtime.ts conditionHolds — If this unit has Class Changed gate at end of function
- Suggested fix: Do not treat effect-scaling 'If this unit has Class Changed, [stronger effect]' as an activation requirement.
- Failing test: B01-080SR Ruin ACT forces opponent discard

### B01-095N Severa

- Skill: Contrarian Heart CONT If you have an allied "Cordelia", this unit gains +10 attack.
- Expected: +10 when Cordelia is allied.
- Actual: attackBonus 0 with Cordelia present.
- Where: src/skills/runtime.ts continuousMods — teamAura regex /Allied "/i
- Suggested fix: Narrow teamAura so 'if you have an allied X, this unit gains' is not treated as an aura that skips the self bonus.
- Failing test: B01-095N Contrarian Heart CONT +10 with allied Cordelia

### B01-096N Noire

- Skill: Hex Learned From Her Mother CONT During your turn, if you have more cards in hand than opponent, this unit gains +20. Only active with allied "Tharja".
- Expected: +20 under those conditions.
- Actual: attackBonus 0.
- Where: same continuousMods teamAura over-match as B01-095N
- Suggested fix: Same teamAura narrowing.
- Failing test: B01-096N Hex Learned From Her Mother CONT +20 more hand

### B01-099HN Tiki

- Skill: Voice of the Divine Dragon ACT Once Per Turn [ Flip 2 Bonds ] Choose 1 card from your hand, and place it in your Bond Area.
- Expected: After flipping 2 bonds, move chosen hand card into Bond Area.
- Actual: Bonds flip but hand card never placed into bonds.
- Where: src/skills/runtime.ts skillNeeds + finishSkill — no hand-to-bond need/handler
- Suggested fix: Add handToBond SkillNeed and finishSkill handler that splices hand card into player.bonds face-up.
- Failing test: B01-099HN Voice of the Divine Dragon ACT hand to Bond Area

## Shared root causes for later fixes

1. continuousMods teamAura /Allied "/i too broad (Severa, Noire).
2. perBonus treats any 'Class Changed' mention as per-CCS-ally (Bowfaire).
3. conditionHolds treats effect-scaling Class Changed clauses as activation reqs (Ruin).
4. Missing hand -> Bond Area ACT plumbing (Voice of the Divine Dragon).

## PARTIAL cards

| ID | Name | Why partial |
|---|---|---|
| B01-004SR | Caeda | Persuasion AUTO text present |
| B01-011HN | Draug | Impregnable Shield AUTO text present |
| B01-012N | Draug | Armor Expertise CONT evaluates without throwing; support Defense Emblem support text catalogued |
| B01-016SR | Ogma | Battlefield Breath ACT is recognized; Wargod's Blow AUTO text present |
| B01-017N | Ogma | Fateful Opponent CONT evaluates without throwing |
| B01-022SR | Navarre | Dual Wielder AUTO text present |
| B01-023N | Navarre | Fateful Opponent CONT evaluates without throwing |
| B01-025HN | Lena | Saintly Blessing AUTO text present |
| B01-027HN | Julian | Locktouch ACT is recognized; Theft of Treasure ACT is recognized |
| B01-028R | Merric | Excalibur ACT is recognized; The Supreme Wind Magic AUTO text present |
| B01-029N | Merric | Excalibur ACT is recognized; support Attack support text catalogued |
| B01-035R | Linde | Font of Wisdom AUTO text present; Aura ACT is recognized |
| B01-041N | Catria | The Three Pegasus Sisters ACT is recognized; support Attack support text catalogued |
| B01-043N | Est | The Three Pegasus Sisters ACT is recognized; support Attack support text catalogued |
| B01-045HN | Xane | Imitate ACT is recognized |
| B01-046SR | Tiki | The Dragon Scion's Smile CONT evaluates without throwing |
| B01-049N | Athena | Swordswoman's Repayment SPEC text present |
| B01-055N | Lucina | Exalted Lineage ACT is recognized |
| B01-056HN | Lucina | The Name of the Hero-King SPEC text present |
| B01-057R | Robin (Female) | Grandmaster's Command AUTO text present; This is all part of the plan. ACT is recognized |
| B01-059R | Lissa | Cleric In Combat AUTO text present |
| B01-061N | Frederick | Battlefield Mentor SPEC text present |
| B01-068R | Sumia | Rally Pegasi CONT evaluates without throwing |
| B01-073SR | Gaius | Assassination ACT is recognized; Pay me in candy. AUTO text present |
| B01-074N | Gaius | Locktouch ACT is recognized; support Attack support text catalogued |
| B01-075SR | Cordelia | Galeforce AUTO text present |
| B01-077N | Gregor | Gregor and the Little Dragon CONT evaluates without throwing |
| B01-083R | Olivia | Dance ACT is recognized |
| B01-088N | Morgan (Male) | Tactician's Pedigree AUTO text present |
| B01-090N | Gerome | Skyfaring Twin Wyverns CONT evaluates without throwing |
| B01-097R | Inigo | Sol AUTO text present |
| B01-100HN | Anna | One Hundred Annas SPEC text present |

## PASS cards

| ID | Name |
|---|---|
| B01-001SR | Marth |
| B01-002N | Marth |
| B01-003HN | Marth |
| B01-005N | Caeda |
| B01-006HN | Caeda |
| B01-007R | Cain |
| B01-008N | Cain |
| B01-009R | Abel |
| B01-010N | Abel |
| B01-013HN | Gordin |
| B01-014N | Gordin |
| B01-015N | Wrys |
| B01-018HN | Ogma |
| B01-019N | Bord |
| B01-020N | Cord |
| B01-021HN | Barst |
| B01-024HN | Navarre |
| B01-026N | Lena |
| B01-030R | Minerva |
| B01-031N | Minerva |
| B01-032HN | Maria |
| B01-033N | Maria |
| B01-034HN | Jeorge |
| B01-036N | Linde |
| B01-037N | Midia |
| B01-038R | Palla |
| B01-039N | Palla |
| B01-040R | Catria |
| B01-042R | Est |
| B01-044N | Astram |
| B01-047N | Tiki |
| B01-048N | Elice |
| B01-050SR | Camus |
| B01-051SR | Chrom |
| B01-052N | Chrom |
| B01-053HN | Chrom |
| B01-054SR | Lucina |
| B01-058N | Robin (Female) |
| B01-060N | Lissa |
| B01-063N | Virion |
| B01-064HN | Sully |
| B01-065N | Sully |
| B01-066HN | Stahl |
| B01-067N | Stahl |
| B01-069N | Sumia |
| B01-070R | Lon'qu |
| B01-071N | Lon'qu |
| B01-072N | Maribelle |
| B01-076N | Cordelia |
| B01-078R | Nowi |
| B01-079N | Nowi |
| B01-081N | Tharja |
| B01-082HN | Tharja |
| B01-084R | Cherche |
| B01-085N | Cherche |
| B01-086HN | Henry |
| B01-087N | Henry |
| B01-089HN | Gerome |
| B01-091SR | Owain |
| B01-092N | Owain |
| B01-093HN | Owain |
| B01-094HN | Severa |
| B01-098N | Inigo |

## Data notes

- B01-066HN / B01-067N / B01-080SR use Unicode curly quotes around names in skill text; runtime normalize() converts them, but raw JSON matching must normalize too.
- B01-100HN One Hundred Annas text says typo 'Card Came' instead of 'Card Name'.
- B01-053HN / B01-056HN Brand Hero Emblem wording is unusual but works when attacker is Brand.

## Failing tests to keep red

- B01-062HN Bowfaire CONT scales per other
- B01-080SR Ruin ACT forces opponent discard
- B01-095N Contrarian Heart CONT +10 with allied Cordelia
- B01-096N Hex Learned From Her Mother CONT +20 more hand
- B01-099HN Voice of the Divine Dragon ACT hand to Bond Area
