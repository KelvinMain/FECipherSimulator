# B03 per-card skill audit report

Generated: 2026-12-23 ~13:58 HKT (Asia/Hong_Kong)
Tests: tests/per-card-b03.test.ts
Src unchanged: runtime.ts game.ts types.ts mtime 2026-12-23 13:45 HKT

## Summary counts

- **PASS**: 69
- **FAIL**: 21
- **PARTIAL**: 10
- **NO SKILL**: 0
- **Total B03 cards**: 100
- **Vitest per-card-b03**: 24 failed | 287 passed (311)

## FAIL bug details (fix-ready)

### B03-004SR Elincia — Restoration-Praying Wings [FAIL]
- **Skill**: Give them a sound thrashing!
- **Expected**: AUTO Flip1 on attack: all ally units +10
- **Actual**: No +10 tempAttack after optional path
- **Where**: runtime.ts autoMatches/resolveOptionalSkill/applySkillEffect
- **Suggested fix**: Fix optional AUTO+Flip and all ally units gain buff
- **Failing tests**: B03-004SR skill[0] AUTO on-attack team +10

### B03-005N Elincia — Surviving Princess [FAIL]
- **Skill**: Princess's Encouragement
- **Expected**: ACT Growth: tap+flip, stack retreat under ally
- **Actual**: canActivateSkill false with legal setup
- **Where**: canActivateSkill/skillNeeds Growth choices missing
- **Suggested fix**: Add Growth skillNeeds + stack-under-ally effect
- **Failing tests**: B03-005N skill[0] ACT Growth activatable with ally+retreat+bond

### B03-011N Soren — Black-Garbed Staff Officer [FAIL]
- **Skill**: Magic Emblem
- **Expected**: Draw1 then discard1 on attack support
- **Actual**: No draw/discard in applySupportSkill
- **Where**: applySupportSkill + game.ts combat support
- **Suggested fix**: Implement Magic Emblem draw/discard
- **Failing tests**: B03-011N support[0] Magic Emblem unimplemented

### B03-012HN Oscar — Eldest of the Three Mercenary Brothers [FAIL]
- **Skill**: Triangle Attack
- **Expected**: Tap Boyd+Rolf on attack for +40
- **Actual**: tempAttack < 40
- **Where**: tapNamedNeed/autoMatches/applySkillEffect
- **Suggested fix**: Parse dual named tap cost and apply +40
- **Failing tests**: B03-012HN skill[0] AUTO Triangle Attack

### B03-014HN Boyd — Middle of the Three Mercenary Brothers [FAIL]
- **Skill**: Triangle Attack
- **Expected**: Tap Rolf+Oscar for +50 and orb 2
- **Actual**: tempAttack < 50
- **Where**: same Triangle Attack path
- **Suggested fix**: Same fix; set orbDamage 2
- **Failing tests**: B03-014HN skill[0] AUTO Triangle Attack

### B03-016HN Rolf — Youngest of the Three Mercenary Brothers [FAIL]
- **Skill**: Triangle Attack
- **Expected**: Tap Oscar+Boyd for +30 cannot evade
- **Actual**: tempAttack < 30
- **Where**: same Triangle Attack path
- **Suggested fix**: Same fix; set cannotEvade
- **Failing tests**: B03-016HN skill[0] AUTO Triangle Attack

### B03-019N Shinon — Scathing Sniper [FAIL]
- **Skill**: Deadeye
- **Expected**: ACT Flip2; cannot evade if attacking Flier
- **Actual**: canActivateSkill false while idle because conditionHolds gates on this unit is attacking
- **Where**: conditionHolds ~line 152; canActivateSkill calls it with role idle
- **Suggested fix**: Do not gate ACT activation on combat-only attacking clauses
- **Failing tests**: B03-019N skill[0] ACT Deadeye activatable while idle; B03-019N skill[0] ACT Deadeye cannot evade vs Flier

### B03-024N Ilyana — Fleeting Mage Girl [FAIL]
- **Skill**: Magic Emblem
- **Expected**: Draw1 discard1
- **Actual**: Unimplemented
- **Where**: applySupportSkill
- **Suggested fix**: Implement Magic Emblem
- **Failing tests**: B03-024N support[0] Magic Emblem unimplemented

### B03-029N Volke — Man of Mysteries [FAIL]
- **Skill**: Pricey Report
- **Expected**: ACT Flip1 reveal foe deck; if cost>=3 may tap to draw
- **Actual**: canActivateSkill false: Deployment Cost of 3 or higher treated as field ally requirement
- **Where**: conditionHolds Deployment Cost of 3 or higher
- **Suggested fix**: Only apply that check for CONT field conditions, not revealed-card ACT text
- **Failing tests**: B03-029N skill[0] ACT Pricey Report activatable

### B03-037N Jill — Patriotic Knight [FAIL]
- **Skill**: Laguz Lance
- **Expected**: CONT +20 vs Dragonstone or Fang
- **Actual**: attackBonus 0 vs Fang Ranulf
- **Where**: conditionHolds Dragonstone or Fang / continuousMods
- **Suggested fix**: Fix Fang/Dragonstone attacking condition + apply +20
- **Failing tests**: B03-037N skill[0] CONT +20 vs Fang

### B03-038N Astrid — Little Lady Knight [FAIL]
- **Skill**: Laguz Bow
- **Expected**: CONT +20 vs Dragonstone or Fang
- **Actual**: attackBonus 0 vs Fang
- **Where**: same as Jill
- **Suggested fix**: Same fix as Laguz Lance
- **Failing tests**: B03-038N skill[0] CONT +20 vs Fang

### B03-057N Elise — Budding Ninja [FAIL]
- **Skill**: Ninjutsu Emblem
- **Expected**: Discard hand; deploy tapped at end of combat instead of retreat
- **Actual**: applySupportSkill ignores Ninjutsu
- **Where**: applySupportSkill + game.ts end combat
- **Suggested fix**: Implement Ninjutsu Emblem delayed deploy
- **Failing tests**: B03-057N support[0] Ninjutsu Emblem unimplemented

### B03-058SR Kaze — Volunteer Wind Ninja [FAIL]
- **Skill**: support aura CCS
- **Expected**: Flier support cards gain +10 support for other allies
- **Actual**: supportBonus never incremented
- **Where**: continuousMods CombatMods.supportBonus
- **Suggested fix**: Apply support-value auras into supportBonus
- **Failing tests**: B03-058SR skill[0] CONT +10 support aura

### B03-059N Kaze — Easygoing Ninja [FAIL]
- **Skill**: Magic Emblem
- **Expected**: Draw1 discard1
- **Actual**: Unimplemented
- **Where**: applySupportSkill
- **Suggested fix**: Implement Magic Emblem
- **Failing tests**: B03-059N support[0] Magic Emblem unimplemented

### B03-063R Shigure — Beautiful-Voiced Falcon [FAIL]
- **Skill**: Rally Pegasi CCS
- **Expected**: +10 support when Flier supports other ally
- **Actual**: supportBonus stays 0
- **Where**: continuousMods supportBonus
- **Suggested fix**: Same as B03-058SR
- **Failing tests**: B03-063R skill[0] CONT +10 support aura

### B03-066N Shiro — Raw Talent [FAIL]
- **Skill**: Country-Spanning Friendship
- **Expected**: +30 when supported by Seigbert
- **Actual**: Curly quotes break supportMatches name extract
- **Where**: supportMatches / normalize quotes
- **Suggested fix**: Normalize curly quotes in normalize()
- **Failing tests**: B03-066N skill[0] CONT +30 supported by Seigbert

### B03-072R Selkie — Golden-Furred Kitsune Girl [FAIL]
- **Skill**: Who's That
- **Expected**: AUTO +10 each other unit deployed
- **Actual**: Deploy does not buff tempAttack
- **Where**: autoMatches + game.ts deploy resolveAutoSkills timing
- **Suggested fix**: Fire unitDeployed/allyDeployed on deploy
- **Failing tests**: B03-072R skill[0] AUTO other-deploy trigger

### B03-073N Selkie — Playful Fox Spirit [FAIL]
- **Skill**: Let's Play Together
- **Expected**: CONT +10 if total units >= 5
- **Actual**: No total-units condition; bonus always on
- **Where**: conditionHolds missing total allies and enemies
- **Suggested fix**: Add total field-size gate
- **Failing tests**: B03-073N skill[0] CONT +10 only when total units >= 5

### B03-092N Nina — Eye Spy [FAIL]
- **Skill**: Thief Emblem
- **Expected**: Reveal foe top; may mill
- **Actual**: Unimplemented in applySupportSkill
- **Where**: applySupportSkill
- **Suggested fix**: Implement Thief Emblem reveal/mill
- **Failing tests**: B03-092N support[0] Thief Emblem unimplemented

### B03-097HN Sophie — Paladin Astride a Stubborn Steed [FAIL]
- **Skill**: Rider and Steed As One
- **Expected**: CCS ACT move self +10 if untapped
- **Actual**: canActivateSkill false after class-change stack
- **Where**: canActivateSkill/skillActive/isClassChanged/conditionHolds
- **Suggested fix**: Debug CCS Move ACT activation after stack>=2
- **Failing tests**: B03-097HN skill[0] ACT CCS activatable after class change; B03-097HN skill[0] ACT +10 temp attack after move; B03-097HN skill[0] ACT moves self

### B03-100HN Yuzu — Flightflash Bravecrane [FAIL]
- **Skill**: Forbidden Sword Art
- **Expected**: ACT cannot evade; acquire destroy-at-end-of-attack
- **Actual**: finishSkill destroys unit immediately due to Destroy this unit match in quoted acquired skill
- **Where**: finishSkill lines 1019-1021
- **Suggested fix**: Ignore destroy text inside acquired-skill quotes; put AUTO in grantedSkills
- **Failing tests**: B03-100HN skill[0] ACT grants cannot-be-evaded without destroying self

## PARTIAL cards

- **B03-001SR Ike**: Level4 destroy-enemy AUTO not deeply exercised
- **B03-006SR Mist**: Healing Wind CC heal; data typo ifyoud
- **B03-008HN Titania**: Growth-on-support CONT not engine-tested
- **B03-010SR Soren**: Enemy support-fail effect not fully asserted
- **B03-025R Marcia**: Rally Pegasi likely same supportBonus bug
- **B03-042N Ena**: Leveled choose-up-to-2 move partial
- **B03-044R Naesala**: Fang-deploy draw likely missing deploy trigger
- **B03-046R Leanne**: Blessing on-untap not deep-tested
- **B03-076SR Corrin (Male)**: Destroy ACT path partially covered
- **B03-099N Anna**: SPEC deckbuilder exceptions not validated

## Per-card verdict table

| ID | Name | Skill summary | Verdict | Notes |
|----|------|---------------|---------|-------|
| B03-001SR | Ike | Level Skill 3 Ragnell, the Sacred Blade ACT [ Flip; Level Skill 4 Brave General of Salvati | PARTIAL | see PARTIAL |
| B03-002N | Ike | The General Enters the Fray AUTO When this unit Cl | PASS |  |
| B03-003HN | Ike | Level Skill 2Young Leader CONT This unit gains +10; SUPP:Attack Support Hero Emblem Suppor | PASS |  |
| B03-004SR | Elincia | "Give them a sound thrashing!" AUTO [ Flip 1 Bond ; Wings of Crimea AUTO When this unit Cl | FAIL | Give them a sound thrashing! |
| B03-005N | Elincia | Princess's Encouragement ACT [ Tap This Unit,Flip ; SUPP:Miracle Emblem SUPP Until the end | FAIL | Princess's Encouragement |
| B03-006SR | Mist | Level Skill 3Sonic Sword CONT This unit acquires T; Healing Wind AUTO [ Flip 1 Bond ] When | PARTIAL | see PARTIAL |
| B03-007N | Mist | Heal ACT [ Tap This Unit, Flip 2 Bonds ] Choose 1 ; SUPP:Miracle Emblem SUPP Until the end | PASS |  |
| B03-008HN | Titania | Mentoring the Next Generation CONT During your tur; Duty of the Deputy Commander CONT If y | PARTIAL | see PARTIAL |
| B03-009N | Titania | Close Feelings CONT If this unit is being supporte; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-010SR | Soren | Fighting with a Small Force AUTO At the start of y; Darkness-Garbed Staff Officer ACT [Sen | PARTIAL | see PARTIAL |
| B03-011N | Soren | Master of the Wind CONT If this unit is attacking ; SUPP:Attack Support Magic Emblem Suppo | FAIL | Magic Emblem |
| B03-012HN | Oscar | Formation Skill Triangle Attack AUTO [Tap allied "; Reliable Eldest Brother CONT If you ha | FAIL | Triangle Attack |
| B03-013N | Oscar | Serene Eldest Brother CONT If this unit is support; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-014HN | Boyd | Formation Skill Triangle Attack AUTO [Tap allied "; Fighter's Expertise CONT During your t | FAIL | Triangle Attack |
| B03-015N | Boyd | Fighter's Expertise CONT During your turn, this un; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-016HN | Rolf | Formation Skill Triangle Attack AUTO [Tap allied "; SUPP:Attack Emblem SUPP Until the end  | FAIL | Triangle Attack |
| B03-017HN | Rolf | Rolf's Bow ACT Once Per Turn [ Flip 1 Bond ] Until; Anti-Fliers CONT If this unit is attac | PASS |  |
| B03-018N | Rhys | Heal ACT [ Tap This Unit, Flip 2 Bonds ] Choose 1 ; Fated Archrival CONT Allied “Mia” gain | PASS |  |
| B03-019N | Shinon | Deadeye ACT [ Flip 2 Bond ] Until the end of the t | FAIL | Deadeye |
| B03-020N | Gatrie | Armor Expertise CONT If this unit is being attacke; SUPP:Defense Emblem SUPP Until the end | PASS |  |
| B03-021SR | Mia | "Want to spar?" ACT Once Per Turn [ Flip 1 Bond, S; Level Skill 4 "I’m in top sword form!" | PASS |  |
| B03-022N | Mia | Sword Training CONT If the card supporting this un; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-023HN | Ilyana | Gratitude for a Meal ACT Once Per Turn [Send 1 non; Dragonslaying Lightning CONT If this u | PASS |  |
| B03-024N | Ilyana | Master of Thunder CONT If this unit is attacking a; SUPP:Attack Support Magic Emblem Suppo | FAIL | Magic Emblem |
| B03-025R | Marcia | Class Change Skill Rally Pegasi CONT If your other; Protection of the Pegasus CONT If this | PARTIAL | see PARTIAL |
| B03-026N | Marcia | Winged Deliverer ACT [ Tap This Unit ] Choose 1 ot; SUPP:Flying Emblem SUPP If your attack | PASS |  |
| B03-027HN | Lethe | Level Skill 2 Shift CONT If this unit is in the Fr; Hatred of Beorc CONT Non-Fang cards fa | PASS |  |
| B03-028N | Lethe | Rage Against the Empire CONT If this unit is in th; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-029N | Volke | Pricey Report ACT Once Per Turn [ Flip 1 Bond ] Re | FAIL | Pricey Report |
| B03-030HN | Kieran | Gamble AUTO When you Class Change into this unit, ; My eternal rival? CONT If this unit is | PASS |  |
| B03-031N | Kieran | My eternal rival? CONT If this unit is being suppo; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-032R | Nephenee | Wrathful Lance Maiden CONT During your turn, this ; Concealed Fury AUTO When this unit Cri | PASS |  |
| B03-033N | Nephenee | Wrathful Blow CONT When this unit Critical Hits, t; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-034HN | Zihark | Killing Edge ACT [ Flip 3 Bonds ] Until the end of; Laguz-Guarding Swordsman CONT If you h | PASS |  |
| B03-035N | Zihark | Defender of Laguz AUTO When this unit attacks, if ; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-036R | Jill | Rescue ACT [ Tap This Unit ] Choose as many allies; Sympathy with the Laguz CONT If the ca | PASS |  |
| B03-037N | Jill | Laguz Lance CONT If this unit is attacking a Drago; SUPP:Flying Emblem SUPP If your attack | FAIL | Laguz Lance |
| B03-038N | Astrid | Laguz Bow CONT If this unit is attacking a Dragons | FAIL | Laguz Bow |
| B03-039N | Tanith | The Demon Deputy CONT If you have 2 or more other ; Reinforce ACT [ Tap This Unit ] Choose | PASS |  |
| B03-040R | Ranulf | Level Skill 2 Shift CONT If this unit is in the Fr; Bonds of the Beasts CONT If the card s | PASS |  |
| B03-041N | Ranulf | Eye of the Beast CONT If this unit is in combat wi; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-042N | Ena | Dragon Tactician ACT [ Tap this Unit, Tap 1 other  | PARTIAL | see PARTIAL |
| B03-043R | Tibarn | Ruler of the Sky CONT This unit gains +10 attack p; Roar of Shifting CONT If this unit has | PASS |  |
| B03-044R | Naesala | Vortex ACT Once Per Turn [ Flip 1 Bond ] Until the; Recompense for Labor AUTO Once Per Tur | PARTIAL | see PARTIAL |
| B03-045R | Reyson | Galdrar ACT [ Tap This Unit, Flip 2 Bonds ] Choose | PASS |  |
| B03-046R | Leanne | Blessing AUTO Once Per Turn [ Flip 1 Bond ] When t; The Slumbering Princess AUTO When this | PARTIAL | see PARTIAL |
| B03-047SR | Black Knight | Alondite, the Sacred Blade ACT [ Flip 2 Bonds ] Un; Mantle CONT This unit cannot be destro | PASS |  |
| B03-048HN | Shade | A Private Lesson CONT If this unit has only 1 othe | PASS |  |
| B03-049HN | Emma | "Beginner's Luck!" CONT If the number of allies an | PASS |  |
| B03-050HN | Priam | Peerless Fighting Skill CONT If this unit is in co; Heir of Radiance CONT This unit is als | PASS |  |
| B03-051SR | Corrin (Female) | Flaming Blade of Dawn and Dusk ACT Once Per Turn [; Union Skill Hoshidan Omega Yato CONT I | PASS |  |
| B03-052N | Corrin (Female) | Alpha Yato CONT During your turn, if you have 1 or; SUPP:Attack Support Hero Emblem Suppor | PASS |  |
| B03-053SR | Azura | Soothsaying Song ACT Once Per Turn [ Flip 1 Bond ]; Foreign Princess CONT This unit gains  | PASS |  |
| B03-054HN | Xander | Intersecting Darkness CONT During your turn, if th; Onmyo Talisman AUTO When this unit's a | PASS |  |
| B03-055HN | Camilla | Intersecting Darkness CONT During your turn, if th; Tiger Spirit ACT [ Flip 1 Bond ] Until | PASS |  |
| B03-056N | Leo | "You thought you could win?" CONT During your turn; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-057N | Elise | "I'm all in!" AUTO When this unit is deployed via ; SUPP:Attack Support Ninjutsu Emblem Su | FAIL | Ninjutsu Emblem |
| B03-058SR | Kaze | Class Change Skill Serving in the Shadows CONT If ; Gale Formation AUTO When this unit or  | FAIL | support aura CCS |
| B03-059N | Kaze | Final Task AUTO Once Per Turn When this unit is de; SUPP:Attack Support Ninjutsu Emblem Su | FAIL | Magic Emblem |
| B03-060HN | Mozu | Underdog AUTO When this unit attacks an enemy with | PASS |  |
| B03-061N | Mozu | Aptitude AUTO [ Flip 2 Bonds ] When this unit's at; SUPP:Defense Support Resistance Emblem | PASS |  |
| B03-062R | Kana (Male) | Excessive Power CONT If this unit's attack destroy; Blood-Kin of the Divine Dragon CONT If | PASS |  |
| B03-063R | Shigure | Class Change Skill Rally Pegasi CONT If a card sup; Heart-Echoing Song AUTO Once Per Turn  | FAIL | Rally Pegasi CCS |
| B03-064N | Shigure | Winged Deliverer CONT If this unit is attacking, t; SUPP:Flying Emblem SUPP If your attack | PASS |  |
| B03-065HN | Shiro | Spear Expert CONT If this unit is in combat with a; Bonds of the Next Generation CONT If y | PASS |  |
| B03-066N | Shiro | Country-Spanning Friendship CONT If this unit is b; SUPP:Attack Emblem SUPP Until the end  | FAIL | Country-Spanning Friendship |
| B03-067HN | Kiragi | Gale Prince AUTO Once Per Turn When this unit is m | PASS |  |
| B03-068N | Kiragi | Prince in the Wild CONT If this unit is attacking ; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-069R | Mitama | Hexing Rod ACT [ Tap This Unit, Flip 1 Bond ] Your | PASS |  |
| B03-070N | Mitama | Bloom Festal ACT [ Tap This Unit, Flip 2 Bonds ] C; SUPP:Miracle Emblem SUPP Until the end | PASS |  |
| B03-071N | Hisame | Vigilance CONT If this unit is destroyed by an ene | PASS |  |
| B03-072R | Selkie | "Who’s That, Who’s That?" AUTO Each time an other ; Masquerade AUTO At the start of your t | FAIL | Who's That |
| B03-073N | Selkie | "Let’s Play Together!" CONT If the total number of; SUPP:Attack Emblem SUPP Until the end  | FAIL | Let's Play Together |
| B03-074HN | Midori | Mystery Medicine AUTO [Destroy allied "Kaze"] When | PASS |  |
| B03-075N | Yuzu | Guest Nohrian Commander AUTO When this unit attack; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-076SR | Corrin (Male) | Flaming Blade of Dusk and Dawn ACT Once Per Turn [; Union Skill Nohrian Omega Yato CONT If | PARTIAL | see PARTIAL |
| B03-077N | Corrin (Male) | Alpha Yato CONT During your turn,if you have 1 or ; SUPP:Attack Support Hero Emblem Suppor | PASS |  |
| B03-078SR | Azura | Prophetic Verse of Destruction ACT [ Flip 1 Bond ]; Foreign Princess CONT This unit gains  | PASS |  |
| B03-079HN | Ryoma | Intersecting Light CONT During your turn, if the c; Thunderclap in Darkest Night AUTO When | PASS |  |
| B03-080HN | Hinoka | Intersecting Light CONT During your turn, if the c; Service of the Warrior Princess AUTO [ | PASS |  |
| B03-081N | Takumi | "You're obviously quite inexperienced." CONT If th; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-082N | Sakura | Armored Shrine Maiden CONT If this unit is being a; Too Heavy AUTO At the start of your De | PASS |  |
| B03-083R | Silas | Unwavering Friendship CONT Treat all Nohr allies a; Oath of Friendship CONT If this unit i | PASS |  |
| B03-084N | Silas | A Knight's Oath CONT During your turn, if there is; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-085SR | Flora | "That was close!" SPEC [ Flip 2 Bonds ] When your ; "Was I... helpful?" AUTO When this uni | PASS |  |
| B03-086R | Kana (Female) | Excessive Power CONT When this unit's attack destr; Blood-Kin of the First Dragons CONT If | PASS |  |
| B03-087HN | Siegbert | Heir of Conquest ACT [ Flip 2 Bonds ] Until the en; Bonds of the Next Generation CONT If y | PASS |  |
| B03-088N | Siegbert | Country-Spanning Friendship CONT If this unit is b; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-089HN | Dwyer | "Must I do everything?" AUTO When you Main Charact | PASS |  |
| B03-090N | Dwyer | Heal ACT [ Tap this unit, Flip 2 Bonds ] Choose 1 ; SUPP:Miracle Emblem SUPP Until the end | PASS |  |
| B03-091R | Nina | A Twinkle in Her Eye AUTO Once Per Turn When a Fli | PASS |  |
| B03-092N | Nina | Forbidden Lockpick ACT [ Tap This Unit ] Reveal th; SUPP:Attack Support Thief Emblem Suppo | FAIL | Thief Emblem |
| B03-093N | Percy | Fortunate Son AUTO [ Tap This Unit ] When another  | PASS |  |
| B03-094N | Ignatius | The Strength to Protect Anyone CONT During your op | PASS |  |
| B03-095R | Velouria | "I'll take out the garbage." CONT If this unit is ; "Oh, that was delicious!" AUTO Once Pe | PASS |  |
| B03-096N | Velouria | "My dear, daring, dashing Daddy!" AUTO When this u; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-097HN | Sophie | Class Change Skill Rider and Steed As One ACT Once | FAIL | Rider and Steed As One |
| B03-098N | Sophie | "You're going the wrong—WAAAAAAY!" AUTO At the sta; SUPP:Attack Emblem SUPP Until the end  | PASS |  |
| B03-099N | Anna | One Hundred Annas SPEC You may deploy this card ev | PARTIAL | see PARTIAL |
| B03-100HN | Yuzu | Forbidden Sword Art ACT Once Per Turn [ Flip 2 Bon; Indomitable Will CONT If you have 1 or | FAIL | Forbidden Sword Art |

## Card data quality

- B03-006SR Healing Wind typo: ifyoud
- B03-003HN missing space: Level Skill 2Young Leader
- B03-006SR missing space: Level Skill 3Sonic Sword
- B03-066N curly quotes around Seigbert
- B03-099N typo: Card Came (Card Name)

## Failing tests (intentionally left failing)

- B03-004SR — B03-004SR skill[0] AUTO on-attack team +10
- B03-005N — B03-005N skill[0] ACT Growth activatable with ally+retreat+bond
- B03-011N — B03-011N support[0] Magic Emblem unimplemented
- B03-012HN — B03-012HN skill[0] AUTO Triangle Attack
- B03-014HN — B03-014HN skill[0] AUTO Triangle Attack
- B03-016HN — B03-016HN skill[0] AUTO Triangle Attack
- B03-019N — B03-019N skill[0] ACT Deadeye activatable while idle
- B03-019N — B03-019N skill[0] ACT Deadeye cannot evade vs Flier
- B03-024N — B03-024N support[0] Magic Emblem unimplemented
- B03-029N — B03-029N skill[0] ACT Pricey Report activatable
- B03-037N — B03-037N skill[0] CONT +20 vs Fang
- B03-038N — B03-038N skill[0] CONT +20 vs Fang
- B03-057N — B03-057N support[0] Ninjutsu Emblem unimplemented
- B03-058SR — B03-058SR skill[0] CONT +10 support aura
- B03-059N — B03-059N support[0] Magic Emblem unimplemented
- B03-063R — B03-063R skill[0] CONT +10 support aura
- B03-066N — B03-066N skill[0] CONT +30 supported by Seigbert
- B03-072R — B03-072R skill[0] AUTO other-deploy trigger
- B03-073N — B03-073N skill[0] CONT +10 only when total units >= 5
- B03-092N — B03-092N support[0] Thief Emblem unimplemented
- B03-097HN — B03-097HN skill[0] ACT CCS activatable after class change
- B03-097HN — B03-097HN skill[0] ACT +10 temp attack after move
- B03-097HN — B03-097HN skill[0] ACT moves self
- B03-100HN — B03-100HN skill[0] ACT grants cannot-be-evaded without destroying self
