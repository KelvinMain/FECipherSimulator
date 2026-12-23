# B01 Season 1 skill audit

Read-only audit of every skill and support skill on cards `B01-001SR` through `B01-100HN` in `src/data/season1.json`, traced against the current `src/skills/runtime.ts` interpreter and `src/engine/game.ts` combat/deploy/class-change/bond flow.

Coordinator work already in progress (AUTO bond choice, deck search choice) is noted only where a B01 skill still depends on it. Current B01 traces that reached a bond or deck choice did let the player pick the target (`B01-004SR` Persuasion, `B01-022SR` Dual Wielder, `B01-041N` / `B01-043N` Three Pegasus Sisters).

## Count

- B01 cards checked: **100**
- Unit skills checked: **149**
- Support skills checked: **39**
- Total B01 skills checked: **188**

## Implemented incorrectly

- **B01-006HN Princess's Charisma** — Pays Tap This Unit and lets the player tap 1 other ally and choose 1 other ally, but `applySkillEffect` buffs every chosen unit whose skill text matches `that unit gains`. Tapping Cain and choosing Abel gave **both** +10. Printed effect buffs only the chosen ally.
- **B01-011HN Impregnable Shield** — `autoMatches` has no “another ally is being attacked” timing, and `game.ts` never fires one. An enemy attack on allied Cain produced no optional prompt; combat stayed on Cain.
- **B01-013HN Warning Shot** — `allyDeployed` matches `When you deploy`, but `conditionHolds` never checks Deployment Cost 2 or less, and `skillNeeds` is empty. Deploying cost-3 Cain offered the skill. Accepting it on a cost-1 deploy left the Flier enemy in the Back Line.
- **B01-015N Vulnerary** — Same missing “being attacked” timing as Impregnable Shield. An enemy attack on allied Cain produced no prompt; Wrys stayed untapped.
- **B01-016SR Wargod's Blow** — The 100-attack check uses printed attack + `tempAttack` only. Ogma 70 with Gordin support totaling 110 did not trigger. With `tempAttack` 30 the skill did resolve (`resolved Wargod's Blow`), but `orbDamage` stayed 1. `applySkillEffect` never sets orb damage for AUTO/ACT skills.
- **B01-018HN Mercenary Captain** — Printed condition is “2 or more other allies with a Deployment Cost of 2 or less.” `costAllies` only matches `or lower`, so the cost filter is skipped and `otherNamed` only counts bodies. Two other cost-3 allies still gave +20.
- **B01-021HN Formation Skill Bord, Cord, and Barst** — Optional attack trigger, named tap of Bord and Cord, and +50 combat attack all worked. `orbDamage` stayed 1. The “orbs destroyed becomes 2” rider is not applied.
- **B01-023N Fateful Opponent** — `supportFails` looks for case-sensitive `non-`. This card’s text is `Non-"Caeda" or "Ogma"`. Cain supporting Navarre was allowed (`supportFails` false). B01-017N uses lowercase `non-` and correctly rejected Cain.
- **B01-025HN Saintly Blessing** — Triggers on `allyDeployed`, including a cost-3 deploy. Retreat options were every non-Lena card, including cost-3 Cain. Printed trigger is cost 2 or lower; printed retrieval is cost 1.
- **B01-027HN Locktouch** — `skillNeeds` always requires Flip 1 Bond because the word Flip appears in the text. Activating against a cost-1 opponent top still asked for a bond, then drew (`hand` 6→7). The optional flip/draw is supposed to happen only if the revealed card costs 3 or more.
- **B01-030R Iote's Shield** — No interpreter path removes or blocks Anti-Fliers. Gordin attacking Minerva still received Anti-Fliers +30 (`gordinBonus` 30, total 80).
- **B01-032HN Fortify** — `Choose up to 2` is parsed as count 2. With 1 Retreat card, `canActivateSkill` was true and activation threw “That skill has no legal targets.” With 2 Cain cards in Retreat, the second Cain stayed legal; different Unit Names are not enforced.
- **B01-034HN Peerless Archer** — Cost is `Tap 1 ally with a Deployment Cost of 2 or less`, including Jeorge himself. `skillNeeds` asks for `otherAlly` with no cost filter. Cost-3 Cain was a legal tap. After activation, `cannotEvade` was true against both a Flier and a Sword enemy. Printed text only stops Flier enemies from evading.
- **B01-035R Font of Wisdom** — Cost-1 deploy correctly offered the skill and drew 1. Deploying cost-3 Cain also offered it. `Field Cost 2 or lower` is not checked.
- **B01-039N The Three Pegasus Sisters** — `deckSearchNeed` requires `from your Deck`. This card says `in your Deck`, so `skillNeeds` is only Flip 2 Bonds. After activation Catria stayed in the Deck and was not deployed. B01-041N / B01-043N use `from your Deck` and did search/deploy.
- **B01-045HN Imitate** — Flip 2 and choose 1 other ally work, then `applySkillEffect` does nothing with the copy. Xane stayed B01-045HN attack 30 after choosing Cain B01-007R.
- **B01-046SR The Dragon Scion's Smile** — Successful Tiki support went to Retreat after combat. No optional “place that Support card in your Bond Area” choice exists. `resolveCombat` always retreats leftover support cards.
- **B01-048N Aum** — Retreat options included Brand Chrom B01-051SR (cost 5, not Blade of Light). Choosing him deployed him. After the first Aum, `canActivateSkill` was still true; the once-per-game lock is missing.
- **B01-049N Swordswoman's Repayment** — Deploy is legal with 0 Retreat cards; Athena entered the field. `game.ts` deploy never checks the SPEC Retreat count.
- **B01-049N Levin Sword** — Flip 1, −10 attack, and range 1-2 worked. Tome affinity is not granted. Draug’s Armor Expertise still gave +20 while defending against Athena.
- **B01-050SR Gradivus, the Divine Lance** — Destroyed both cost-2-or-lower enemies and granted range 1-2, but `tempAttack` became +10 after 2 kills. Printed bonus is +10 per enemy destroyed.
- **B01-051SR Authority of the Exalt** — Flip 3, discard Chrom, and +30 to allies worked. `skillNeeds` has no “as many enemies as you wish” move, so both enemies stayed in their areas.
- **B01-054SR Defiant of Destiny** — `conditionHolds` treats the later sentence `If this unit is Class Changed` as a gate on the whole skill, so the un-changed card cannot activate. After Class Change it can activate, draws 2, discards Lucina, and never asks to put a card on top of the Deck. The Class Changed draw-3 / put-back-2 mode is unimplemented.
- **B01-055N Exalted Lineage** — Activatable with allied Chrom and a bond to flip, but `tempAttack` stayed 0 on both Lucina and Chrom. `applySkillEffect` does not match `this unit and allied "Chrom" gain +10 attack`.
- **B01-057R Grandmaster's Command** — Class Change of another ally offered the skill and moving the chosen enemy worked. Robin’s own Class Change also offered it, because `autoMatches` accepts `payload.unitId === unit.instanceId`. Printed trigger is `Each time an other ally Class Changes`.
- **B01-059R Cleric In Combat** — Class Changed Lissa destroying an enemy asked for a Retreat card, but cost-5 Chrom and the just-retreated support were legal. Printed filter is non-Lissa cost 3 or lower.
- **B01-061N Battlefield Mentor** — Bond action in `game.ts` has no SPEC check. Frederick was a legal bond and entered the Bond Area.
- **B01-062HN Bowfaire** — After Class Change with another Bow ally, bonus stayed 0. `perBonus` sees `Class Changed` in the reminder text and counts other Class Changed allies instead of Bow allies. With no other Bow ally and one Class Changed Chrom, bonus became +10.
- **B01-068R Rally Pegasi** — Class Changed Sumia did not add support. Allied Sumia supported by Flier Caeda still had `supportBonus` 0 and printed support 30.
- **B01-068R Heavens Flier** — Moved Back→Front, then tapped. `applySkillEffect` taps whenever the skill text contains `untapped`, which this reminder does. Printed skill only moves the unit.
- **B01-073SR Assassination** — Reveal regex looks for `your opponent`, but the text says `the opponent's Deck`, so the top card is never revealed. Activation always asks to Flip 2 Bonds and choose an enemy. Against a cost-1 top, the chosen enemy was still destroyed.
- **B01-073SR Pay me in candy.** — `autoMatches` for destroy only recognizes `this unit's attack destroys`. After Class Changed Assassination destroyed an enemy, hand size stayed 6.
- **B01-074N Locktouch** — Same always-Flip / always-draw bug as Julian. Also `conditionHolds` treats `Deployment Cost of 3 or higher` as a field-ally check, so cost-1 Gaius could not activate until a cost-3 ally was on the field.
- **B01-075SR Galeforce** — After Cordelia destroyed an enemy she stayed tapped and no optional/AUTO prompt appeared. `canPayAutoCost` / `payAutoCost` match `/Tap this unit/` inside `untap this unit`, and the attacker is already tapped.
- **B01-075SR Handcrafted Javalin** — After Class Change and Flip 1, Cordelia gained range 1-2. Other Flier Sumia’s range stayed printed 1. Lance is not granted to any Flier ally.
- **B01-077N Gregor and the Little Dragon** — Enemy attack destroyed Gregor and sent him to Retreat. He was not played in the Bond Area.
- **B01-078R Immature Dragon** — Own turn end correctly asked to add 1 Bond to hand. Opponent’s turn end also opened that choice. `autoMatches` for `turnEnd` returns true for `At the end of your turn` without checking the owner.
- **B01-080SR Ruin** — Opponent discard auto-sends the first hand cards. After Class Change the opponent still discarded 2, not 3. No opponent choice is offered.
- **B01-081N Flux** — Opponent’s first hand card went to Retreat automatically. The opponent is not asked to choose.
- **B01-083R Dance** — Only Flip 2 Bonds is a skill need. `Choose 1 ally that has attacked this turn, and untap them` is not parsed (`ally, and untap` does not match). The attacked ally stayed tapped.
- **B01-086HN Mire** — Another ally’s Class Change did not discard. Hands stayed the same size aside from the Class Change draw. `skillNeeds` and `applySkillEffect` have no hand-discard path for this AUTO.
- **B01-086HN Mortal Hex** — After Class Change, Henry was destroyed, but the opponent’s first 2 hand cards were auto-sent to Retreat. No opponent choice.
- **B01-088N Tactician's Pedigree** — Deploying Morgan with allied Robin (Female), fewer Orbs, and 8 Bonds produced no prompt and Orbs stayed 4. `autoMatches` deploy only recognizes `When this unit is deployed`, not `When you deploy this unit`.
- **B01-090N Skyfaring Twin Wyverns** — With allied Cherche, Cherche gained +10 and Gerome gained +0. The named-aura path buffs Cherche; `this unit … gain +10` is skipped because `Allied "` is treated as a team aura.
- **B01-091SR Mystletainn, the Apocryphal Brand** — Class Changed Owain’s `orbDamage` was 2. Critical Hit was still legal (`critOptions` 1). `game.ts` only blocks crits for Miracle support, not this CONT.
- **B01-093HN Missiletainn, the Apocryphal Brand?** — Flip 1 applied −10 attack. `orbDamage` stayed 1. ACT orb-damage riders are not applied.
- **B01-094HN Axebreaker** — +20 vs an Axe enemy, and also +20 vs a Sword enemy. `in combat with a ([A-Za-z, ]+)` does not match `in combat with an Axe`, so the affinity check never runs.
- **B01-094HN An Unscrupulous Side** — Class Changed Severa supported by Male Stahl still had `supportBonus` 0. Printed +10 support is not applied.
- **B01-095N Contrarian Heart** — Allied Cordelia on the field, bonus stayed 0. `continuousMods` treats `allied "Cordelia"` as a team aura and skips the self +10.
- **B01-096N Hex Learned From Her Mother** — Allied Tharja and more cards in hand than the opponent, bonus stayed 0. Same `Allied "` team-aura skip as Contrarian Heart.
- **B01-098N Inigo the Flirt** — Attacked with no Female ally on the field and still gained +10. `conditionHolds` never checks `Female ally`.
- **B01-099HN Voice of the Divine Dragon** — Flip 2 Bonds resolved, but the hand card stayed in hand and Bond count only reflected the flips. No hand-to-Bond choice exists.
- **B01-100HN One Hundred Annas** — Second Anna deploy threw “You already control a unit with that name.” Anna supporting Anna failed on same-name support. `validateDeck` rejected 5 copies. The three SPEC/CONT exceptions are unimplemented.

## Skills that traced as working

These were executed or evaluated through `runtime.ts` / `game.ts`:

- **B01-001SR Hero's Paean** — Choose 3 bonds, discard Marth, all allies +30 until the opponent’s next turn.
- **B01-001SR Falchion** — +20 vs a Dragon, +0 vs a Sword.
- **B01-002N Hero's Disposition** — +0 with only the Main Character as the other Blade of Light ally; +10 with 2 other Blade of Light allies.
- **B01-003HN Young Hero** — Front Line only; tap 1 other ally; chosen enemy moved.
- **B01-003HN / B01-053HN / B01-056HN Hero Emblem** — Matching Blade of Light or Brand attacker set `orbDamage` to 2; the other symbol stayed at 1. B01-056HN Lucina was probed directly.
- **B01-004SR Persuasion** — Optional destroy trigger, player chooses the bond and a non-Caeda Blade of Light card from the Deck (`tests/skills-choices.test.ts`).
- **B01-005N Wing Spear** — +20 vs Beast, +0 vs Bow.
- **B01-006HN / B01-031N / B01-039N / B01-085N Flying Emblem** — +20 if the attacker is a Flier, +0 otherwise.
- **B01-007R / B01-009R Paladin's Protection** — Back Line range-2 attacker could not attack Cain or a cost-2-or-lower ally.
- **B01-007R Red-Green Twin Strike** / **B01-009R Green-Red Twin Strike** — Optional attack trigger, tap the named partner, +40 combat attack.
- **B01-008N Red and Green Bond** / **B01-010N Green and Red Bond** — +30 when supported by the named partner.
- **B01-008N and other Attack Emblem supports** — +20 attack on the attacking side.
- **B01-012N Armor Expertise** — +20 while defending vs Sword, +0 vs Tome.
- **B01-012N Defense Emblem** — +20 on defense.
- **B01-013HN / B01-014N / B01-034HN / B01-063N / B01-096N Anti-Fliers** — +30 vs a Flier, +0 vs a non-Flier. B01-062HN Anti-Fliers also gave +30 vs a Flier.
- **B01-014N / B01-063N Steel Bow** — Flip 1 Bond, +10 attack. Both printings were activated.
- **B01-014N Attack Emblem Support** — +20 on attack.
- **B01-015N / B01-033N / B01-060N Miracle Emblem** — +20 on defense.
- **B01-016SR Battlefield Breath** — Tap 1 other ally, +10 attack.
- **B01-017N Fateful Opponent** — Caeda and Navarre may support; Cain fails.
- **B01-019N / B01-020N / B01-021HN Fighter's Expertise** — +20 on your turn, +0 on the opponent’s turn.
- **B01-022SR Deathheralding Brandish** — Discard Navarre, attacks cannot be evaded.
- **B01-022SR Dual Wielder** — Optional destroy trigger, Flip 1 Bond, enemy options excluded Main Characters and cost-3 Cain; chosen cost-1 Draug was destroyed.
- **B01-024HN Sword of the Cutthroats** — +20 with only this unit and the Main Character; +0 after another ally was added.
- **B01-026N / B01-033N Heal** — Flip 2, Retreat options excluded the healer’s own name, chosen card entered hand.
- **B01-026N Bond with Julian** — Allied Julian +10.
- **B01-026N / B01-072N Miracle Emblem Support** — Successful defense support removed Critical Hit options.
- **B01-027HN Theft of Treasure** — Flip 1 Bond, opponent top card went to Retreat.
- **B01-028R / B01-029N Excalibur** — Flip 1, granted Anti-Fliers, +30 vs a Flier.
- **B01-028R The Supreme Wind Magic** — After Excalibur, destroying an enemy drew 1.
- **B01-029N / B01-036N Magic Emblem** — Successful support drew 1 and asked which hand card to Retreat.
- **B01-030R Wyvern Whip** — +0 with only Flier bonds; +10 per other Flier ally on the field; Minerva herself is not counted.
- **B01-031N Winds of Macedon** — +0 with 1 other Flier, +10 with 2 other Fliers.
- **B01-033N Maria's Wish** — Allied Minerva +10.
- **B01-035R Aura** — Flip 1, +20 attack.
- **B01-036N Thunder** — Flip 1, +10 attack.
- **B01-037N Twin Blades of Love** / **B01-044N Twin Blades of Love** — Tap the named partner, +40 combat attack.
- **B01-037N Dragonpike** / **B01-044N Wyrmslayer** — +20 vs a Dragon.
- **B01-038R / B01-040R / B01-042R Triangle Attack** — Tap the two named sisters, +50 attack, attacks cannot be evaded.
- **B01-038R / B01-040R / B01-042R Bonds of the Three Sisters** — +10 when supported by a named sister. Catria supported by Palla got +30 because Palla’s Flying Emblem also added +20; Est supported by Catria got +10.
- **B01-041N / B01-043N The Three Pegasus Sisters** — Flip 2, choose the named cost-2-or-lower sister from the Deck, deploy her.
- **B01-041N / B01-043N / B01-069N / B01-076N Flying Emblem Support** — Optional move of 1 ally other than the attacker; chosen ally changed areas.
- **B01-046SR Longevous Dragon Tribe** — +30 with 8 Bonds.
- **B01-046SR Divine Dragonstone** — +20 vs Dragon. With 8 Bonds the Dragon attack bonus stacked to +50.
- **B01-047N / B01-079N Longevous Dragon Tribe** — +30 at the printed Bond thresholds. B01-047N was +30 with 4 Bonds.
- **B01-047N Dragonkin Emblem** — Blade of Light attacker could place a hand card in the Bond Area.
- **B01-048N Elice's Wish** — Allied Marth and Merric +10.
- **B01-051SR Exalted Falchion** — Class Changed Chrom +40 vs a Dragon.
- **B01-052N Gallant Prince** — Flip 2 Bonds, chosen enemy moved.
- **B01-053HN Brilliance of the Brand** — +10 per other Class Changed ally.
- **B01-054SR / B01-056HN Parallel Falchion** — +20 vs a Dragon.
- **B01-056HN The Name of the Hero-King** — `unitNames` includes Marth.
- **B01-057R This is all part of the plan.** — Class Changed Robin with fewer Orbs flipped 3 Bonds and added the top Deck card to Orbs.
- **B01-058N A Gift for Tactics** — +10 with fewer Orbs, +0 with equal Orbs.
- **B01-058N Tactical Emblem** — Brand attacker could move 1 enemy other than the defender; non-Brand attacker got no move.
- **B01-060N / B01-072N Heal** — Flip 2, Retreat options excluded the healer’s own name, chosen card entered hand.
- **B01-064HN / B01-066HN Aegis** — After Class Change, a Back Line Bow enemy could not attack. Before Class Change the attack was legal.
- **B01-064HN / B01-065N Crimson and Viridian Bond** / **B01-066HN / B01-067N Viridian Bond** — +30 when supported by the named partner. The N printings also received Attack Emblem +20 from those partners.
- **B01-069N / B01-076N Winged Deliverer** — Tap this unit, choose the printed ally, that ally moved.
- **B01-070R Swordfaire** — Class Changed Lon'qu +10 per other Sword ally.
- **B01-070R Killing Edge** — Flip 3 Bonds, attacks cannot be evaded.
- **B01-071N "Away, woman!"** — Female support fails; Male support does not.
- **B01-072N Noblewoman's Etiquette** — Allied Lissa +20 on your turn, +0 on the opponent’s turn.
- **B01-074N Thief Emblem** — Revealed the opponent’s top card and offered the optional mill.
- **B01-079N Odd Biorhythm** — +10 with 3 Bonds.
- **B01-079N Dragonkin Emblem** — Brand attacker could place a hand card in the Bond Area.
- **B01-080SR Forbidden Hex** — +20 when the opponent has no cards in hand.
- **B01-082HN Hex** — +20 when you have more cards in hand, +0 otherwise.
- **B01-082HN / B01-087N Darkness Emblem** — B01-082HN made no choice when the opponent had 4 cards. B01-087N with 6 opponent cards asked the opponent to Retreat 1 card.
- **B01-084R Rally Wyverns** — Class Changed Cherche gave other Flier +10 and herself +0.
- **B01-085N Winged Deliverer CONT** — +10 while attacking, +0 while idle.
- **B01-087N Anathema** — +10 with 4 opponent cards, +0 with more.
- **B01-089HN Swordbreaker** — +20 vs Sword, +0 vs Axe.
- **B01-089HN Short Axe** — Class Changed Gerome flipped 1 Bond, +10 attack, range 1-2.
- **B01-091SR Radiant Dawn** — Discard Owain, attack doubled.
- **B01-092N Sacred Stones** — Flip 1, +10 attack.
- **B01-092N Inherited Brand** — `orbDamage` 2 when supported by Lissa, 1 otherwise.
- **B01-097R Sol** — Destroy trigger, +20 until the opponent’s next turn.
- **B01-097R Fated Rendezvous** — Class Changed Inigo +10 when supported by Female.
- **B01-099HN Longevous Dragon Tribe** — +0 with 4 Bonds, +30 with 5 Bonds.
- **B01-100HN The Anna Sisters** — +10 per other allied Anna.

## Notes

- Minerva Wyvern Whip currently matches the printed count: other Flier allies on the field only.
- Caeda Persuasion currently matches optional timing, bond choice, and non-Caeda Blade of Light Deck search.
- Several Retreat/Deck filters that look like “choice” bugs are missing printed restrictions, not the coordinator’s generic search-choice work.
