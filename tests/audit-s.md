# S01–S06 starter-exclusive skill audit

Read-only audit of every skill and support skill on cards `S01-001ST` through `S06-005ST` in `src/data/season1.json`, traced against the current `src/skills/runtime.ts` interpreter and `src/engine/game.ts` combat/deploy/class-change/level-up flow.

Also checked starter support skills those exclusives actually use: Hero Emblem on the S01–S06 Main Characters, Magic Emblem on S02-004ST / S02-005ST, and Mirage Emblem on the S06 starter Mirage cards.

Coordinator work already in progress (AUTO bond choice, deck search choice) is noted only where an exclusive skill still depends on it.

## Count

- Exclusive cards checked: **30**
- Exclusive unit skills checked: **50**
- Exclusive support skills checked: **4** (all on S02)
- Total exclusive skills checked: **54**
- Additional starter support skills traced: Hero Emblem ×6 Main Characters, Mirage Emblem on S06 starter Mirages

## Implemented incorrectly

- **S01-001ST Prince of Light** — `game.ts` deploy only fires timing `"deploy"` (`When this unit is deployed`). Prince of Light matches `"allyDeployed"` (`When you deploy an ally...`), which is never enqueued. Deploying a cost-2 ally produced no optional prompt. `skillNeeds` also does not restrict the enemy choice to the Back Line.
- **S01-002ST Wyvern Whip** — Same missing `"allyDeployed"` trigger. Even if it fired, `skillNeeds` has no “as many allies as you wish” choice, so nobody would move.
- **S01-003ST Battlefield Mentor** — Bond action in `game.ts` has no SPEC check. Jagen was successfully placed in the Bond Area.
- **S01-004ST Captain of the Royal Talysian Army** — Never triggers on ally deploy (`"allyDeployed"` is never fired). The effect text is “this unit and that ally **gain** +10 attack”; `applySkillEffect` only buffs on `gains`, so the +10 would not apply even if the trigger existed.
- **S01-004ST Levin Sword** — Pays the bond, applies −10 attack and range 1-2, but never grants Tome affinity. After activation, S02-002ST Kellam’s Armor Expertise still gave +20 against Ogma.
- **S02-001ST Chrom’s Shepherds** — Class Change of another ally does enqueue the skill, but `applySkillEffect` never buffs “that ally” (no chosen target / payload unit) and never grants “orbs destroyed becomes 2”. After Lucina class-changed, her `tempAttack` stayed 0 and `orbDamage` stayed 1. `autoMatches` also returns true when Chrom himself class-changes (`payload.unitId === unit.instanceId`), so the skill fires for Chrom’s own Class Change.
- **S02-004ST / S02-005ST Magic Emblem** — Successful support (Ricken supporting Vaike) did not draw, did not ask for a hand discard, and hand size stayed 7. `applySupportSkill` only applies attack/orb modifiers. `game.ts` never resolves Magic Emblem’s draw/discard.
- **S02-005ST Elwind** — `canActivateSkill` is false with face-up bonds available. `conditionHolds` sees the reminder text “If this unit is attacking a Flier” and, during Action Phase (`role: "idle"`), rejects the skill. Activation throws “That skill cannot be activated.”
- **S03-001ST Sword Consecrated to Hoshido** — `autoMatches` fires on any attack by this unit. `conditionHolds` explicitly skips “attacking Nohr”, and no later check requires a Nohr defender. The skill was offered when Corrin attacked Hoshido Takumi, and accepting it still gave +10 combat attack.
- **S03-002ST "I will not yield!"** — With 0 orbs, `orbDamage` became 2 even after a non-Hoshido bond was added. The “unable to come into effect if you have any non-Hoshido Bond cards” clause is not implemented.
- **S03-003ST Holy Elysian Rider** — Deploying a Hoshido ally did not trigger the skill (`"allyDeployed"` never fired). No “as many allies as you wish” move choice exists.
- **S03-004ST Spy's Yumi** — Sets `ignoreRange`, which `canUnitAttack` treats as “any enemy is legal.” The printed skill only allows attacking Back Line enemies regardless of range.
- **S03-005ST Quiet Strength** — Trigger text is “When an enemy's attack destroys an other Hoshido ally.” `autoMatches` only recognizes `destroyedSelf` for “this unit is destroyed” and `destroyed` for “this unit's attack destroys.” After Xander destroyed allied Ryoma, Sakura had no pending skill.
- **S04-001ST Black Surge** — Trigger works, but the enemy choice lists every enemy, including Front Line units. After a Back Line enemy was chosen in an earlier trace the unit vanished: `finishSkill` destroys any chosen enemy if the skill text merely contains `destroy`, and Black Surge’s trigger clause is “When this unit's attack **destroys** an enemy.” `applySkillEffect` has the same `destroys an enemy` + `Choose 1` destroy path.
- **S04-001ST Sword Consecrated to Nohr** — Same missing faction check as Male Corrin. Offered when Female Corrin attacked a Nohr enemy. Also offered vs Hoshido when only Camilla (not Xander) was present, which is correct for the tap list, but the Hoshido defender check is still missing.
- **S04-002ST Nohrian Chivalry** — With opponent at 4+ orbs, `orbDamage` became 2 even after a non-Nohr bond was added. The non-Nohr Bond restriction is not implemented.
- **S04-003ST Fimbulvetr** — Applies −10 attack and range 1-2, but does not grant Tome affinity.
- **S04-003ST Black Palpitation** — “Each time an other Nohr ally's attack destroys an enemy” never matches `destroyed` (`this unit's attack destroys`). After Xander destroyed an enemy, Camilla’s `tempAttack` stayed 0.
- **S04-004ST Powerful Tome** — Trigger and Flip 2 Bonds work, then `applySkillEffect` sends `enemy.hand[0]` to Retreat. The opponent is not asked to choose. Trace: hand `[hA, hB, drawn]` became `[hB, drawn]`; `hA` went to Retreat.
- **S04-005ST Lily's Poise** — “When a Nohr ally's attack destroys an enemy” never matches. After Xander destroyed Sakura, Elise had no pending skill. Retreat choice parsing also only excludes the name Elise and does not require a Nohr card.
- **S05-001ST The Brave General's Advance** — `levelUp` in `game.ts` logs the level-up and does not call `resolveAutoSkills`. After another ally leveled up, Ike’s `orbDamage` stayed 1. AUTO resolution also has no path that sets orb damage.
- **S05-002ST Repatriation of the Princess** — Same missing level-up trigger. No +10 ally buff occurred.
- **S05-003ST Battlefield Mentor** — Greil was successfully bonded, same missing Bond Area prohibition as Jagen.
- **S05-004ST Runesword** — Applies +10 attack and range 1-2, but does not grant Tome affinity.
- **S05-005ST A Use for Strength** — Level-up never triggers it. `skillNeeds` also does not parse “Choose 1 card from your hand and send it to the Retreat Area,” so the discard half would not happen even if it triggered.
- **S06-001ST Raging Blast** — Class Change of another ally does enqueue the skill and logs that it resolved, but `skillNeeds` does not parse “choose up to 2 enemies who are in the Back Line.” The Back Line enemy stayed in the Back Line. Also fires when Itsuki himself class-changes.
- **S06-001ST A Head for Kamioroshi** — `skillNeeds` returns `[]` for “Choose 1 ally who possesses a Carnage Form.” Activation succeeds, marks the skill used, and the Carnage Form ally’s attack does not increase.
- **S06-002ST Tsubasa's Kiss** — `conditionHolds` never checks `movedThisTurn`. The team-aura regex does not match “all other allies in the same area as this unit gain +10 attack,” so a same-area ally got +0 after Tsubasa moved. Because the aura regex fails, `continuousMods` then treats the substring “this unit gain +10” as a self-buff: Tsubasa herself had +10 even while unmoved.
- **S06-003ST Explosive Raging Bull** — Optional wording is “you **can** pay the cost”; `optionalSkill` only looks for “you may,” so the skill is forced. Enemy options are every enemy, not cost ≤2 Back Line. Choosing a cost-4 Front Line Itsuki destroyed that unit. `finishSkill` also destroys Touma, which is the printed cost, but only after the illegal target is accepted.
- **S06-004ST Reincarnation** — `canActivateSkill` was true with no Mirage card in hand. The hand choice lists every card, and discarding non-Mirage Yuliya still granted +20 attack.
- **S06-004ST "Give Me!!"** — Never triggers. Mirage Emblem never deploys a supporter, deploy does not fire `"allyDeployed"`, and `autoMatches` for `"allyDeployed"` does not include “When an ally is deployed by the effect of Mirage Emblem.”
- **S06-005ST Horror Hunter** — Sets `ignoreRange`. Eleonora in the Back Line could then attack both a Back Line Flier and a Back Line non-Flier. Printed text only allows attacking Flier enemies regardless of range.
- **Mirage Emblem (S06 starter supports, e.g. B04-054N)** — Successful support on Itsuki. After combat the support card was in Retreat and was not deployed beside Itsuki. `resolveCombat` always retreats support cards; `applySupportSkill` ignores the deploy rider.
- **S06 starter Carnage Form protection (interacts with A Head for Kamioroshi / S06 field)** — `resolveCombat` finds the guardian with `/allied "([^"]+)"/`. B04-054N’s text is `same area as "Itsuki Aoi"` with no “allied”, so Chrom’s Carnage Form cannot protect. This is starter-card behavior, not an exclusive skill, but S06 exclusives depend on those Mirages.

## Skills that traced as working

These were executed or evaluated through `runtime.ts` / `game.ts`, not just read:

- **S01-001ST Falchion** / **S02-001ST Sealed Falchion** — +20 attack vs a Dragon, +0 vs a non-Dragon.
- **S01-002ST Javelin** — Bond choice, then `tempRange` 1-2.
- **S01-005ST Killing Edge** — Choose 3 bonds, then `cannotEvade` true.
- **S01-005ST Aloof Swordsman** — +10 with only this unit and the Main Character; +0 after another ally was added.
- **S02-002ST Armor Expertise** — +20 while defending vs a non-Tome; +0 vs a Tome.
- **S02-002ST Defense Support** / **S02-003ST Attack Support** — Support skill +20 applied on the matching combat side (observed +30 total with the printed support value).
- **S02-003ST Teach's Tenure** — +20 on your turn, +0 on the opponent’s turn.
- **S02-004ST Magical Research** — Taps this unit, asks which hand card to retreat, draws 1; hand size unchanged after discard+draw.
- **S03-001ST Intertwined Feelings** — Other allies got +10 while Corrin was Front Line with 3+ allies; bonus disappeared after Corrin moved to the Back Line.
- **S03-002ST Raijinto** — +10 attack and range 1-2 after flipping 2 bonds.
- **S03-003ST Throwing Naginata** — Range 1-2 after flipping 1 bond.
- **S04-002ST Siegfried** — +10 attack and range 1-2.
- **S05-001ST Ragnell, the Sacred Blade** — Activatable only at Level 3 and only in the Front Line; grants range 1-2.
- **S05-002ST The Will to Fight** — Flip 2 bonds, choose 1 enemy, that enemy moved.
- **S05-004ST The Valkyrie's Invitation** — After Runesword was marked used and Mist destroyed an enemy, Retreat choice excluded Mist and added the chosen card to hand.
- **S05-005ST Master of the Wind** — +20 vs a Flier, +0 vs a non-Flier.
- **S06-002ST First on the Scene** — Untapped Tsubasa moved Front → Back and tapped.
- **S06-003ST Burning Lancer** — +10 attack after flipping 1 bond.
- **S06-005ST Anti-Fliers** — +30 vs a Flier (`B04-004N`).
- **Hero Emblem on S01–S06 Main Characters** — Matching attacker trait (Blade of Light / Brand / Hoshido / Nohr / Medallion / Mirage affinity) set `orbDamage` to 2; S01 Hero Emblem stayed at 1 for a Brand attacker. Current `cardHasTrait` accepts Mirage as an affinity, so S06-001ST also received 2.

## Notes

- Deploy, other-ally-destroy, and level-up triggers failing is systemic: `game.ts` never emits `"allyDeployed"` or a level-up timing, and `destroyed` only matches “this unit’s attack destroys.”
- AUTO Flip costs now open a bond choice instead of auto-flipping the first bonds. Exclusive ACT skills that flip bonds (Javelin, Killing Edge, Raijinto, and others) did ask the player to choose.
- `finishSkill` treating any skill text containing `destroy` as “destroy the chosen enemy” is especially dangerous for Black Surge, whose trigger clause mentions destruction.
