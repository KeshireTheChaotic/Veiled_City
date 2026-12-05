# P0-02-M continuation — December 3, 2026

**Historical implementation evidence.** The P0-02-M implementation queue is superseded. Follow [NC contracts and lane readiness](NC_CONTRACTS.md) and [the transfer ledger](NC_TRANSFER_LEDGER.json). P0-02 is still partial, with broader source coverage and fixed-RNG parity outstanding. This handoff records the prior rebuild checkpoints.

## Committed evidence

- 2026-12-04: Modern field gear .501–.512 closed for native implementation and deterministic fixture acceptance. See [P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md](P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md). Actual model behavior and populated-save migration remain separate; broader M.04 is not closed. No mixed commit.

| Subphase | Commits and verified scope |
|---|---|
| M.01 | `db3ef6fd` is the previously closed PC weapon attack slice. |
| M.02 | `7627e66f` supplies weapon features, typed damage defenses and private receipts. `14d5285f` preserves attacks on visible targets when another NPC is unseen. Final affected weapon tests passed 9/9, including the hidden-relay case. |
| M.03 | `d286a967`, `cf971aac`, `636f26e2`, `8c8777cb` cover condition checks, atomic multi-observer changes and wider separate spotlight repositioning. Final spotlight 13/13 and directly affected provider tests 14/14. Earlier encounter and targeting check 37/37. |
| M.04 | `b402e656` binds attacks to the exact equipped item. `86ac5f3a` and `ee11e9d8` implement and deliver private owner weapon swaps. The Armor report records calm equipment changes, per-piece marking and canonical defense projection. |
| M.07 | `0629c91c`, `01bc6f7c`, `14d5285f` reuse the standard attack compiler for six more profiles, source-pinned conditional damage and the runtime's existing private world snapshot. The conditional attack checkpoint passed 12/12 spotlight and 6/6 compiler and context checks. The world snapshot checkpoint passed 9/9 weapon, 4/4 movement authority, 5/5 Local Mesh rules and 5/5 world authoring and audience checks. The first world snapshot integration run caught an attack discovery bug that the final run corrected. |
| M.08 | `004e9f4b`, `0a995ae8` compare fixed GM and Duality rolls, Proficiency weapon damage and NPC thresholds against retained legacy code. 13/13 comparisons passed. |

Reports and evidence manifests in this directory record source, test and log SHA-256 hashes and downgrade holds. Local logs are under `.reports` and are intentionally excluded from Git. Synthetic ChatGPT `gpt-6.2-sol` returned the complete multi-observer decision in 2,496 ms and a separate wider move in 1,999 ms. Both used synthetic data through the authorized network testing adapter. The ordinary sandbox returned `ENOTFOUND`. The live model calls verify the provider contract with these supplied scenarios. The Discord transport and gameplay tests used controlled fixtures. Live Discord quality and populated migration or rollback are still unverified.

The additional regression for `r3-native-owner-action-runtime.test.mjs` and `r3-native-owner-action-roll-plans.test.mjs` finished 55/55 on `14d5285f`. Its log is `.reports/p0-02-m-current-owner-compat.txt`. The baseline worktree still resolves to audit commit `1ba6c7e15db1a66ba34b36336f31437beffe44d6`.

## Remaining gates and implementation entry points

| Subphase | Next exact work |
|---|---|
| M.02 | Ricochet, Quick and three Bouncing profiles share native attack settlement. Rebounding uses native roll review. Minion overflow, other weapon rules and populated targeting remain open. See the Bouncing and Rebounding reports. |
| M.03 | PC movement before or after a weapon attack and NPC approaches into standard attack reach are implemented. Check the existing range validator, native owner roll plan, and exact receipt keys before extending them to other action families. Movement and the other effect may require distinct receipts for the same declaration. |
| M.04 | Private equipment and qualified consumables are wired. Midas Flask posts a carried gold credit. The two-owner gold transfer has separate private Discord controls and revalidates both deliveries before payment. Next qualify source-backed loot awards, purchases, time-limited effects and other item timings. |
| M.05 | Add a native party rest window and owner-selected downtime moves, interruption, short-rest history, Fear, feature refresh and effects expiry. Integrate with `pc-resources.js`, `pc-life-state.js` and the existing fictional session and scene authorities. Preserve legacy downtime projects and advancement. Reuse `frameworks/daggerheart/advancement.js` for the source mechanics, but validate packaged card choices and reconcile native life, HP and Stress atomically. The legacy level confirmation updates its own sheet and the native actor reader requires matching level. |
| M.06 | Use standard native rules for PC-to-PC actions, reusing generic attack, defense, action, reaction, damage, condition and death families. No bilateral consent, agreement, consent receipt or target approval gate. Suppress all player resource gains caused by PvP resolution, including Hope, Critical Stress recovery and feature-triggered resource awards. Preserve normal costs, compulsory consequences, owner-authenticated voluntary choices, private defense information and transactional replay. Legacy agreement mechanics are superseded, not parity targets. |
| M.07 | Continue through the shared attack, modifier, condition and group reaction families. The Wraith Pack automatic attack effect still holds. The Green Root Host rule is recorded under HR11, currently `review_only` in the legacy errata manifest. Qualify the native effect against the source before enabling it. Keep distinct adversary actions, wide defensive choices, multi-target reactions and environmental effects on their own actual mechanics timing. |
| M.08 | Extend the 13 checked fixed-input comparisons to whole-action settlement, consequences, replay and the completed M.02–M.07 mechanics. Maintain fresh synthetic scenario data and exact source checks. Arithmetic-only passes cannot close this gate. |

## Resume checks

1. Check account usage, current branch, `git status --short --branch`, `git diff --cached --name-only` and the package register. Keep unrelated README, content, configuration, test harness and consent-ingress changes out of commits. Work in the active rebuild worktree.
2. Check for existing mechanics in active composition, retained rules, and their tests before implementing the next slice. Build through the normal owner and GM runtime paths and keep four generic AI-callable capabilities. Keep NPC portrayal and ordinary fiction with the autonomous GM. Verify owner choices at the native authority boundary.
3. Run fresh tests for changed code and dependencies. Reuse existing evidence for passed unchanged suites. Run the priority accounting script with `--write`, then without it, before checkpoint commits. Commit only owned paths. Check exact stored-data compatibility before changing phase status. Publish completed major phases to `origin/rebuild/veilkeeper2-audience-first`. The worktree is already on that branch, so no self-merge or baseline merge is needed.
4. Use the authorized synthetic ChatGPT backend or isolated Discord test guild where relevant. Never log credentials, publish fixture data to production, start production or retry an ambiguous dice or delivery operation. Observe the standing usage pause threshold of 98% used in either account window.

## Latest checkpoint

Work resumed after the December 2 usage pause. The branch review confirmed the baseline origin head is still `15a8f446`, covered by `UPSTREAM_15A8F_SOURCE_AUDIT.json`. The rebuild origin head is `f1256443`. Keep unrelated README, configuration, content, model harness and Hope consent files out of scoped commits.

| M.04 work | Commit and verification |
|---|---|
| Owner equipment and Armor | `86ac5f3a`, `ee11e9d8`, `1568fb4d`, `ed24cfe3` cover weapons and supported calm Armor changes. Armor marked slots survive an equipment round trip. |
| Immediate and rolled consumables | `f560ae0b` covers Varik Leaves, Snap Powder and Armor Stitcher. `8993f3ce` covers six Health and Stamina Potions and durable failed-draw holds. |
| Next-roll effects | `0c1cb31f` implements six trait potions. `b9ca70a4` implements four weapon coatings. The reports record fixed-dice verification, one pending effect per applicable trait or weapon, and source limits. |
| Gold | `7e12ead9` credits Midas Flask transmutation and exports canonical carried gold. `65b59846` adds native atomic transfers between two different present owners. Rollback on final authority change and exact replay after restart passed in controlled tests. |

## Checkpoint 2026-12-02

`be552891` composed private two-owner gold gifts. The follow-up review verified both private controls again before settlement and added a controlled recovery test after a changed control was restored. `e1d6fcf5` added printed secondary weapon bonuses and `4f46626b` added Devastating. The follow-up moved the Devastating cost to the entropy claim, where it belongs, and qualified the two printed profiles. The related implementation reports record test and deployment limits.

## Next implementation checkpoint

1. For M.02, reuse target qualification and shared damage settlement for Minion overflow. The SRD requires eligible additional Minions within weapon range and success against each Difficulty. The only packaged Minion is the Pale Court Thrall. Its profile gives no Minion (X) value, and the retained legacy encounter rules count or compose Minions without handling overflow. Use an explicit published value in a source-pinned fixture, and preserve the Thrall's one-hit defeat. Test the bounded opportunity list in populated encounters. [Daggerheart SRD 2.0, Darkweave Crawler](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf#page=99)
2. For M.04, continue with source-backed awards, sales and item transfers. The wallet projects Midas Flask credits and verified native transfers. Other settlement types need typed source receipts with scope-specific validators. Imported balances must be verified. Optional coins, off-character storage, time-limited consumables, and equipment outside the tested rules families remain open.

The open register still has one closed subphase and seven open subphases. No live Discord or populated campaign migration and rollback result was established by these checkpoints. Existing action tables were reused. An older runtime cannot project the latest wallet or equipment effects without their receipt logic. Retain the rebuild runtime or restore a verified complete pre-feature snapshot when downgrading.

## December 2 follow-up

`c50a77e9` adds five fixed-RNG comparisons between saved native action outcomes and the retained SQLite settlement path. The complete action-roll settlement suite passed 27/27. `4f76e852` adds Feast of Xuria to the existing owner-confirmed consumable transaction, with 6/6 relevant tests passing. `6d5beeba` adds Versatile weapon modes through the existing attack operation, exact equipped-item evidence, and shared damage settlement. The full attack suite passed 36/36, the arithmetic and damage mitigation suites passed 15/15, and the synthetic ChatGPT mode selection passed in 3,674 ms. The remote baseline still resolves to `15a8f446`, covered by the existing source audit.

| Subphase | Verified reuse and next gate |
| --- | --- |
| M.02 weapon effects | `pc-attack.js` and the printed profile tables cover alternate modes, thrown disposition, paid attacks, and damage. The roll controller supports Rebounding after a recorded miss. Ricochet Axes uses shared multi-target settlement and pays for every chosen target. Source-valued Minion overflow, other weapon effects, and populated targeting are open. |
| M.03 bundled movement | Existing movement validation and owner roll settlement support movement before or after a PC weapon attack on a hit or miss. The NPC spotlight can combine moving into or repositioning within standard attack range with one Fear reservation and owner defense review. The full current spotlight suite passed 16/16. Extend these paths to remaining action families and NPC timings where the source rules permit them. |
| M.04 equipment and economy | `gold-wallet.js` already verifies carried balances and native transfer/transmutation receipts. `native-weapon-swap-offers.js` already owns private item confirmation. Next qualify awards, purchases and loot provenance, then item effects that need other lifecycle events. |
| M.05 downtime and advancement | Native rest settlement handles personal and assisted recovery, solo and joint Prepare, Fear, interruptions and consecutive rests for the same roster. Six rest cases passed. Next use the verified per-owner delivery and confirmation patterns in `native-gold-transfer-offers.js` and `component-choice-sources.js` for conversational rest offers. Also qualify refresh and roster changes, then reuse retained downtime projects and `frameworks/daggerheart/advancement.js` with atomic native pool reconciliation. |
| M.06 PvP | Legacy agreements and damage-backed PvP already exist in `pvp-agreement-rules.js`, `pvp-attack-terms.js`, and `pvp-damage-defense.js`. The rebuild needs exact dual owner authorization and continued validity before dice and effects. The private two-owner exchange provides a tested delivery and replay pattern. |
| M.07 reactions and defenses | The standard attack compiler and group reaction policy/store are registered through the native composition. Extend their source rules for the outstanding triggers, owners, effects and timings. Wraith Pack and Green Root Host source dispositions remain as recorded above. |
| M.08 parity | Five cases compare stored Hope, Fear, Stress, spotlight and replay. Four more compare saved incoming damage, Armor, resistance, immunity and final-HP choices. Next compare saved outcomes for reactions and other newly completed families through existing fixed-RNG and authority fixtures. |

P0-02-M remains open. No major phase was published. Preserve unrelated workspace edits and keep live Discord and populated migration qualification separate from the local evidence.

### Current checkpoint

`4c72c31b` covers PC weapon attacks followed by owner-declared movement. `4040d324` covers the NPC approach into standard attack range. Both are on `rebuild/veilkeeper2-audience-first`. The bundled movement report records the source hashes, scoped test results and downgrade limits.

The fetched branch references on origin still resolve to baseline `15a8f44671f227c6bec69bf30744e03c5692809b` and rebuild `f1256443a43a51d497d385134944c7fccd7869b4`. The source audit already covers that baseline. Publish verified work only to the rebuild branch after a major phase closes. Keep the deprecated checkout and production out of the working path. The unrelated README, configuration, legacy scripts, campaign content and local experiments are outside this checkpoint.

`11c25357` is the Ricochet Axes checkpoint. Its four focused attack cases and 13 intent/schema cases passed. The recovery runs below supplied the subsequent weapon regression evidence.

Both older weapon logs report 47/47 and overlap, including the Ricochet Axes cases. The pre-grouping, pre-Extending result is `.reports/p0-02-m02-weapon-current.txt`. Five current Extending and weapon cases passed in `.reports/p0-02-m02-extending.txt` and all seven owner plans passed in `.reports/p0-02-m02-extending-owner-plans.txt`.

The Minion overflow report records the owner-plan suite's 7/7 pass. Pale Court Thrall still supplies no overflow value. Populated attack discovery passed with 17 visible targets, including ordinary and Bouncing preparation. Continue M.02 with remaining printed weapon mechanics and wider distinct-mode coverage. M.03 still needs other action families and NPC timings. M.04 now handles Godling’s Pomelo in the existing immediate owner-confirmed consumable flow. Continue M.04 with remaining item timings and source-backed loot, awards and purchases. Check existing functionality before implementing later subphases.

## Next checkpoint, native rest delivery

`9f3766b3` and `3c4458ff` implement party settlement. The latest change adds the owner confirmation source to `component-choice-sources.js`; six rest, three component-source and one gold transfer check passed together. No pending regression remains for this slice. The rest report has exact hashes and rollback limits.

Use the existing `downtime` family slot in `r3-family-contracts.js`. Compose a read-only offer through the generic proposal dispatcher from a current owner declaration. Reuse the gold transfer's private route readback, durable claims, source checks and interaction ordering to collect at most two moves per participating PC. Connect the saved rest confirmations to the existing source bridge and one native settlement. Gate completion on a source-backed GM rest adjudication and re-read each exact audience before processing or publishing. Cover rejection, edited or revoked declarations, interrupted rests, stale choices, late arrivals, uncertain sends and crash replay. Then complete refresh, domain loadout, project and advancement work. Live Discord and populated migration and rollback remain unverified.

`4cb9ac5a` adds `actionStore.previewPartyRestWindow`. Use its read-only roster for private routing and keep that roster internal. Recheck the preview after the declaration and before delivery, then let settlement revalidate choices and the current scene. The current six rest and three confirmation-source cases passed. No test session is pending from this checkpoint. P0-02-M.01 remains closed and M.02–M.08 remain open. No phase was published.

On resumption, verify the branch and Codex usage first. The worktree is already on the rebuild branch, and the rest settlement, choice source and preflight are committed. Start the next change in the conversational offer and Discord component composition, with a fixture that exercises a full rest from declaration through each owner's private choice to one settlement. Keep the roster, other owners' choices and resource state out of player-facing inference. Track the tracked workspace edits and local evidence separately from the rest delivery change.

## P0-02-M.02 source damage checkpoint

M.02 remains open. Source-qualified Burning, Bonded, Recursive, Nonlethal, Poisonous and Modern Equipment Paired now use existing damage, resource and slot paths. The latest deterministic combined run passed 36/36, including 11 new fixtures. See `P0_02_M02_SOURCE_DAMAGE_REPORT.md` for reuse audit, source references, remaining rule families and rollback limits. The worktree also contains overlapping source-audit edits from outside this mechanics slice; verify current status and isolate changes before committing. No major phase was published. Continue with exact printed eligibility/modifier rules, then remaining timed, paid and reaction effects through existing generic authorities; do not infer new rules.

## Source-qualified reuse checkpoint

See `P0_02_M_REUSE_CHECKPOINT_20261203.md` for local implementation evidence and exact source references. M.02, M.04, M.05 and the shared condition-odds path advanced; M.01 remains Closed, M.02?M.08 remain Open. Focused regression 39/39 and four individually qualified attack integration cases. The full latest integration and legacy parity gates remain. Uncommitted edits overlap the preexisting source audit and prior weapon checkpoint; preserve and reconcile them before a scoped commit. No push or production changes.

## Native source and rest workflow checkpoint

See `P0_02_M_SOURCE_AND_REST_CHECKPOINT_20261203.md`. Current deterministic source/rest/parity run 44/44 passed (13 rest cases). Native downtime offers are composed through the existing generic proposal, private delivery, component source and settlement paths. Confirmed choices can be corrected until settlement. Avoid Death rest recovery is source-bound. Current source reconciliation updates existing Horde, Pack Pressure, Stack Formation and Paired operations. Wraith Pack Many Deaths remains separate.

Owner clarification: the project is alpha; migration/rollback is not a blocker and Discord execution testing is deferred until all phases are complete. Do not use these deferred checks as reasons to leave an otherwise complete subitem open. M.02-M.08 remain open on actual implementation/parity gaps. Continue remaining source-defined mechanics using existing generic families; prioritize rest refresh, projects and advancement, then native standard PvP resolution with no player resource gain. Preserve concurrent/unrelated dirty workspace changes. No mixed commit, push or deployment.

## House-rule native checkpoint

Native house-rule reconciliation checkpoint: see HOUSE_RULE_NATIVE_RECONCILIATION_2026-12-03.md for source bindings, revised Aimed, Powerful, Nonlethal, Fortified, Minion/Horde qualification, evidence, and outstanding changed mechanics. M.02-M.08 remain open; no live deployment.

## Native downtime and ammunition checkpoint

See P0_02_M_DOWNTIME_AMMUNITION_CHECKPOINT_20261203.md. Free rest loadout, automatic Work on a Project, and Six Shot ammunition spend/reload are implemented through existing shared native settlement and owner-confirmation paths. 67/67 local combined regression passed, plus two focused mocked attack cases (the reload also passes in the combined suite). M.02-M.08 remain open on actual mechanics and parity gaps. Preserve the revised M.06 standard PvP policy (no bilateral agreement or player resource gain); see current agency specification. No live Discord execution, deployment, mixed commit, or migration/rollback qualification. Continue remaining work using source-qualified reusable families.

## Owner ammunition abstraction override

The previously added Six Shot runtime ledger, pre-roll expenditure, reload controls, and export projection were removed at owner request. Ammunition tracking and ammunition-based reloading are out of scope, not remaining P0-02-M work. `PLAYER/MODERN_EQUIPMENT.md` and its player compendium mirror now explicitly override ammunition-based printed features for Veiled City; original SRD reference text remains unchanged. The rest loadout and automatic project implementation remains intact. Do not reintroduce ammunition tracking in subsequent phases.

## Paid recall and static Armor checkpoint

See P0_02_M_RECALL_STATIC_ARMOR_CHECKPOINT_20261203.md. Native paid/zero-cost recall uses shared loadout projection and private equipment confirmation; 210 source-pinned SRD card metadata entries. Warded, Physical and Magic reuse static Armor qualification and incoming damage settlement. Local regression 81/81 and focused incoming-defense regression 23/23. M.02-M.08 and P0-02-N remain open on actual mechanics/parity gaps. Continue source-qualified remaining families. Ammunition excluded. No live Discord execution, live save mutation, mixed commit or push.

## Party rest history and passive Armor checkpoint

P0-02-M.04/.05. Existing native rest receipts now enforce the three-short-rest limit across attendance changes (SRD p. 52). The current campaign supplies the party scope. Rest settlement and exact equipped Armor projection now handle Trollhide Cuirass Self-Healing (p. 73). Channeling Armor and Sigil-Lined Vest use the existing compulsory Spellcast modifier reader and saved Spellcast identity (SRD p. 74 and Modern Equipment, Armor).

Local evidence on December 4: 19/19 native rest cases, 3/3 Armor equipment cases, and 13/13 Spellcast term and saved request cases. The isolated rest and Armor commit `ac55f1ce` also passed its 21-case check. M.02–M.08 remain open. Continue M.05 with source-backed rest refresh/expiry and rolled project progress, then M.06 standard PC-to-PC resolution. Discord execution remains deferred.

P0-02-M.04/.05. The equipped Mnemonic waiver (SRD p. 72) uses existing recall, private equipment confirmation and committed loadout receipts. Ordinary recall remains available. The waiver cannot be used twice in a scene or applied to a zero-cost recall. Canonical actor and equipment settlement tests passed 18/18. The 3/3 Armor suite includes mocked conversational discovery, private confirmation and canonical receipt projection. This change depends on earlier uncommitted baseline recall.

P0-02-M.07. The existing standard attack and Horde damage controllers now cover Wraith Pack attacks outside a resolved PC roll. Veiled City HR01 confines Many Deaths to an actual related PC roll with Fear. The mocked spotlight case spent one Fear, resolved the hit through owner defense review, and left Stress unchanged. The full spotlight regression passed 16/16 and the compiler/context regression passed 6/6. This change depends on earlier uncommitted Horde work. The causal hit rider still needs the shared post-roll attack ingress and imposed-Stress settlement.

P0-02-M.03. Condition recovery uses the existing bundled movement preflight, owner Action Roll and result receipts for SRD p. 51 Close movement. The movement must already be legal. Success saves both effects as separate receipts. On failure the legal movement still settles, and the condition remains active. All nine owner Action Roll plan cases and the mocked conversation-to-narration case passed. Movement made possible only by a successfully removed restriction still needs conditional sequencing.

P0-02-M.04/.07. Tyris Soft Armor and Veilweave Coat use the shared owner Action Roll modifier reader for Quiet (SRD p. 73 and Modern Equipment, Armor). The bonus is applied at preparation and readback of a roll to move silently. Both profile previews, the intent classification check, and the mocked fixed-dice conversation-to-settlement case passed. Other contextual equipment and reaction effects remain open.

Final checks for this checkpoint: 16/16 intent and response-schema tests, 4/4 focused movement and Quiet cases after the shared plan validator change, clean diff check, and zero priority-accounting drift. The recovery movement and Quiet changes overlap earlier uncommitted work in the rebuild checkout.

### Rest-timed consumable bonuses

P0-02-M.04/.05. Six Major trait potions (SRD p. 80) and Featherstep (p. 84) use the existing private consumable offer and item-use receipt. The canonical actor reader applies these attribute bonuses over equipment adjustments. Completed rest receipts end the bonuses for participating characters (p. 52), and multiple doses stack (p. 53). A failed short rest leaves the bonuses active. An interrupted long rest with short-rest benefits ends them.

Commit `9a3bc704`. The local rest, one-roll potion and canonical actor regression passed 40/40. The mocked Featherstep owner confirmation and notice passed, and an isolated seven-case check passed before staging.

Commit `bc2ff00a` allows an Avoid Death survivor who wakes with all HP marked to use the native healing-potion workflow (SRD pp. 53, 80). The real SQLite recovery and item-use case passed, and the canonical actor and potion bonus regression passed 22/22. Ordinary combat eligibility and any new final-HP cause while all slots are already marked still require separate native lifecycle qualification. M.05 also remains open on general use refresh, rolled projects, later interruption adjudication and advancement.

Commit `e33d5197` verifies that a completed rest expires only the participating character's bonus. The focused potion bonus suite passed 3/3. The full private consumable suite passed 5/5 after the recovery change.


## Attuned, Spiritguard and successful attack recovery checkpoint

See P0_02_M_ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT_20261204.md. Attuned uses atomic equipment/loadout projection with explicit owner card choice. Spiritguard reuses source-qualified reaction modifiers. Invigorating uses exact native attack entropy and ordinary settlement, with owner-private die reporting. Local regressions 46/46, 43/43, 2/2 and 33/33 (overlapping suites). Painful is held rather than dropping mandatory Stress. M.02?M.08 remain open on actual outstanding mechanics and parity. No live Discord testing, ammo tracking, migration work, campaign save modification, or mixed commit.

## 2026-12-04 compulsory success Stress and advancement checkpoint

See [P0_02_M_SUCCESS_STRESS_ADVANCEMENT_CHECKPOINT_20261204.md](P0_02_M_SUCCESS_STRESS_ADVANCEMENT_CHECKPOINT_20261204.md). Native Painful reuses the existing weapon source descriptor, mandatory Stress math, damage transaction and final HP/death ingress. Seven fixed-face scenarios plus Invigorating passed 2/2; combined regression 82/82. Retained advancement calculator 12/12, party-level settlement still open. Deferred lethal Fear GM consequence continuation after death remains open. M.01 closed, M.02-M.08 open. No new PvP execution; exact target/defender ingress is required under the revised no-bilateral-consent/no-player-gains rule. No mixed commit or live Discord testing.

- 2026-12-04: P0_02_M_TEMPORARY_CONDITIONS_REINFORCED_CHECKPOINT_20261204.md ? shared temporary weapon conditions, independent NPC paid spotlight clearance and canonical Reinforced Armor threshold projection qualified. M.01 closed; M.02?M.08 open. Existing post-roll GM spotlight clearance, broader PvP, party advancement and other outstanding gates not closed. No mixed commit.

- 2026-12-04: P0_02_M_PEER_COMBAT_CHECKPOINT_20261204.md - native peer targeting/attack/defender damage core reuses existing mechanics; 75/75 initial regressions, 1/1 four-case guarded peer integration, 15/15 source damage requalification. Default GM and defender transport, opposed non-attack reactions and wider peer feature qualification remain. No M closure or mixed commit.

- 2026-12-04: P0_02_M_ARMOR_DEFENSE_CHECKPOINT_20261204.md ? source-qualified last-slot Armor waiver and optional Minor-damage Stress negation reuse shared native incoming defense. 25/25 combined regression, 3/3 last-slot focused, 2/2 Lined focused, mocked both d6 branches and peer-core regression. M.01 Closed; M.02?M.08 Open. No live Discord execution, mixed commit, or deployment.

- 2026-12-04: P0_02_M_PEER_TRANSPORT_CHECKPOINT_20261204.md - existing movement discovery now covers entitled peer pairs; default PC-only director, conversational single-target attack, owner-private mitigation/death ingress and deferred attacker narration reuse existing stores and controls. 5/5 movement, 2/2 peer core/transport, 23/23 director/intent/schema, 1/1 full fixed-dice mocked runtime. Mixed range admission, opposed reactions, broader features and continuation parity remain. M.01 closed; M.02-M.08 open. No live Discord or mixed commit.

- 2026-12-04: P0_02_M_LOOT_PEER_RIDERS_CHECKPOINT_20261204.md - owned passive loot (Premium Bedroll, Phoenix Feather), mixed encounter missing peer ranges, six shared peer weapon riders and four Bulky Armor tiers. Rest/death 62/62, director/intent 25/25, peer fixed-face seven cases, guarded retest 2/2, shared damage/source/store 50/50. Previous peer transport 43/43 completed. M.01 closed; M.02-M.08 open on remaining mechanics and comparative parity. No mixed commit/live execution.

- 2026-12-04: P0_02_M_PARTY_ADVANCEMENT_CHECKPOINT_20261204.md ? native atomic party advancement and private milestone/selection controls reuse retained advancement calculator, domain/loadout sources, resource transaction and private component evidence. Focused 4/4; broad regression 60/61 with stale prior Bulky test expectation corrected; requalification 9/9. M.05 ordinary advancement qualified; subclass/multiclass grants, absent/split-party progression, rolled projects, later interruption, refresh/expiry and full-marked HP eligibility remain. M.01 closed, M.02?M.08 open. No mixed commit or deployment.

- 2026-12-04: P0_02_M_REST_INTERRUPTION_PROJECT_ROLL_CHECKPOINT_20261204.md ? later GM rest interruption and all five complex project roll outcomes qualified; 29/29 combined plus 1/1 entitlement test. M.05 remains open on remaining source-qualified features and lifecycle gates.

- 2026-12-04: P0_02_M03_CONDITIONAL_MOVEMENT_CHECKPOINT_20261204.md - recovery-dependent Close movement uses exact projected clearance and the existing owner roll/receipt transaction; 4/4 fixed-dice, 17/17 intent/schema and three default-runtime cases qualified across initial run and fixture retest. M.03 stays open on forced movement, source-qualified Restrained clearance, additional action families and NPC post-action timing. No mixed commit or live deployment.

- 2026-12-04: P0_02_M04_REMAINING_CHECKPOINT_20261204.md - Reliquary Hope-die modifier and Self-Sewing Thread selectable recovery qualified through existing native receipt families. Death 138/138 initial, 103/103 final targeted; consumables 8/8. M.04 remains open on remaining dynamic equipment, conditional consumables and economic settlement. No mixed commit/live Discord.

- 2026-12-04: M.02 remains OPEN; Inverted, Returning range, Otherworldly, Dueling and NPC area Stress riders implemented and qualified. See P0_02_M02_WEAPON_REVIEW_POSITIONAL_CHECKPOINT_20261204.md for evidence, interpretations and remaining blockers.

- 2026-12-04: P0_02_M04_ECONOMY_RELIC_ARMOR_CHECKPOINT_20261204.md ? native inventory exchange and six trait relics 37/37 regression; Painful Armor 2/2 focused; newly acquired weapon qualification smoke check 4/4. M.04 stays Open for dynamic effects, remaining provenance and parity.

- 2026-12-04: P0_02_M04_DOWNTIME_ATTACHMENTS_CHECKPOINT_20261204.md - additional downtime entitlements and source-qualified Resilient/Brutal/Powerful attachments reuse existing rest, inventory and combat settlement; 10/10 focused and 78/78 final combined regression, prior broad Armor 63/63. M.04 stays Open on unqualified printed effects and remaining provenance/parity.

- 2026-12-04: M.02 remains OPEN; conditional Hope/Stress payment, Concussive/Grappling/Entangling, Follow-Up/Charged, Minion reach and mandatory source guards qualified. See P0_02_M02_CONDITIONAL_WEAPON_COSTS_CHECKPOINT_20261204.md for exact remaining acceptance and source decisions.

- 2026-12-04: P0_02_M03_FORCED_AND_POST_ACTION_MOVEMENT_CHECKPOINT_20261204.md - Hooked complete pair movement and Predatory Grace, NPC post-attack hit/miss movement, real NPC Restrained clearance plus movement, and peer post-attack movement implemented and deterministically qualified. M.03 remains open on the exact remaining acceptance listed in the report. No mixed commit or live deployment.

- 2026-12-04: M.02 remains OPEN; Greedy gold-funded damage Proficiency, Lifestealing saved d6/private HP-or-Stress choice, Draining paid target Stress and capped attacker recovery qualified. See P0_02_M02_GOLD_RECOVERY_CHECKPOINT_20261204.md for exact evidence and remaining acceptance.

- M.04 partial checkpoint: P0_02_M04_ARMOR_RELIC_CRAFT_CHECKPOINT_20261204.md; review remaining gates and wider regression totals before closure.

- 2026-12-04: M.03 peer/context movement checkpoint: P0_02_M03_PEER_AND_CONTEXT_MOVEMENT_CHECKPOINT_20261204.md; peer forced movement, approach, actual PC Restrained recovery and contextual immunity qualified at stated levels. Remaining gates preserved; no mixed commit.

- 2026-12-04: M.02 remains OPEN; shared equipped weapon attributes and score-bearing throw disposition, Volleyed group Hope payment/half damage qualified. See P0_02_M02_EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT_20261204.md for implementation decisions and remaining acceptance.

- 2026-12-04: M.02 remains OPEN; typed peer review and paid peer riders reuse existing native attack, defense, wallet and condition families. See P0_02_M02_PEER_WEAPON_RIDERS_CHECKPOINT_20261204.md for qualification and remaining gates.

- M.03 post-forced movement, Right of Way settlement/restart and Spellcast travel checkpoint: P0_02_M03_POST_FORCED_SPELLCAST_CHECKPOINT_20261204.md; still open on non-weapon forced effects, bundled renewal and final qualification.

- 2026-12-04: M.02 direct HP/peer attack checkpoint: P0_02_M02_DIRECT_HP_PEER_ATTACK_CHECKPOINT_20261204.md; OPEN on mixed collateral, remaining weapon feature families and final qualification.

- 2026-12-04: M.04 Sharp, trait gems, dynamic Armor and rest supplements checkpoint: P0_02_M04_SHARP_GEMS_DYNAMIC_ARMOR_CHECKPOINT_20261204.md; remaining gates preserved.

- M.03 domain forced movement and renewed travel checkpoint: P0_02_M03_DOMAIN_FORCED_RENEWAL_CHECKPOINT_20261204.md; OPEN on adversary hit/reaction/choice forced movement, combined forced/voluntary domain geometry and final qualification. No mixed commit.

- 2026-12-04 M.02 granular register and source/alternate/reaction checkpoint: P0_02_M02_PRINTED_IMPORT_CHECKPOINT_20261204.md; 54/98 scoped gates closed, 16 in progress, 28 open, 2 excluded. Reuse existing native reaction proof; mixed PC cohorts and optional GM Experience remain.

- 2026-12-04 M.03 granular acceptance checkpoint: P0_02_M03_ACCEPTANCE_REACTION_MOVEMENT_CHECKPOINT_20261204.md; 15/19 closed (78.9%), 1 in progress, 3 open. Combined Spellcast movement closed; No Appeal partial. Remaining source-triggered movement and actual-model gate retained. No mixed commit.

- 2026-12-04: M.04 limited equipment/Absorbing/field gear checkpoint: P0_02_M04_LIMITED_EQUIPMENT_CHECKPOINT_20261204.md; 7/7 combined, 27/27 damage, 1/1 activation discovery. OPEN on stated remaining acceptance.

- 2026-12-04 M.02 paid trait/review checkpoint: P0_02_M02_PAID_TRAIT_REVIEW_CHECKPOINT_20261204.md; Rebounding closed, Persuasive partial, exact Rooted acquisition fixed; 55/98 closed (56.1%), 16 partial, 27 open, two excluded. Native Action Rolls use shared pre-entropy payment; separate Spellcast/Reaction Roll routes remain. Catalog equip qualification 289/326, not overall feature acceptance.

- 2026-12-04 M.03.18 checkpoint: P0_02_M03_CLEARANCE_REACTION_ORDERING_CHECKPOINT_20261204.md; NPC clearance and Fear/group order qualified; 15/19 closed, 1 in progress, 3 open. Immediate bundled ordering and incoming-hit/ally choice still open. No mixed commit.

- 2026-12-04: M.04 granular acceptance and stacking checkpoint: P0_02_M04_GRANULAR_STACKING_CHECKPOINT_20261204.md. 113/346 applicable gates closed (32.7%), 96 in progress, 137 open, 1 excluded. 11 newly closed; 15 deterministic tests passed across five suites. Parent remains Open; use exact detailed IDs.

- 2026-12-04: M.02 narrative weapons checkpoint: P0_02_M02_NARRATIVE_WEAPONS_CHECKPOINT_20261204.md; Hot and Retractable reuse existing owner narrative equipment authority; 28/28 regression and 5/5 final runtime, M.02 remains open.

- 2026-12-04: M.02 shared execution checkpoint: P0_02_M02_SHARED_EXECUTION_GATES_CHECKPOINT_20261204.md; 326-profile throw parity and shared mandatory area cohort qualification. Four focused final tests passed; shared 4/9 closed, five partial. No mixed commit.

- 2026-12-04 M.03.16 checkpoint: P0_02_M03_POST_HIT_REACTION_CHECKPOINT_20261204.md; standalone hit/owner reaction/forced movement and dispatch qualified. Remaining interruption/bundled ordering, footing recovery, Break the Line and No Appeal ordering; final actual-model gate open. No mixed commit.

- 2026-12-04: M.02.96 closed scoped source reconciliation; P0_02_M02_SHARED_SOURCE_AND_PEER_DEATH_CHECKPOINT_20261204.md. All 326 profile parity; 292 equip-qualified; actual acquisition/attachments/equip and combined native attack receipts; 15/15 focused tests across four runs. Peer lethal Fear continuation waits for defender death choice. .97-.100 remain partial; no mixed commit.

- 2026-12-04: M.02.99 recovered death continuation: P0_02_M02_RECOVERED_DEATH_CONTINUATION_CHECKPOINT_20261204.md; exact terminal Risk It All recovery ancestry allows native GM continuation; 1/1 regression (critical and allocated branches). Deferred self-death Discord publication, terminal/unconscious and collateral remain. Shared gates 5/9 closed; no mixed commit.

- 2026-12-04: M.04.610 deterministic finite exchange provenance Closed; M.04.609/.611 advanced with stable location refs, alias retrieval, owner exports and safe populated-import hold. See P0_02_M04_PROVENANCE_EXPORT_CHECKPOINT_20261204.md. Parent remains Open; no mixed commit.

- 2026-12-04: Armor mobility checkpoint P0_02_M04_ARMOR_MOBILITY_CHECKPOINT_20261204.md. .032/.039/.052 closed; Armor 63/82 closed, 2 partial, 17 open. Full Spellcast Close/Far before/after pass; prior equipment notice failure passed on diagnostic rerun. Next .037/.079 shared incoming attack defense, resource mark/spend hooks. No mixed commit.

- 2026-12-04: M.02.58 Parry Closed; P0_02_M02_PARRY_CHECKPOINT_20261204.md. Both printed profiles, NPC and single-peer private defense, replay and acquisition; 294/326 equip-qualified. 3/3 peer baseline, 9/9 focused, 6/6 final qualification. Shared mixed cohort and actual-model gates remain. Deflecting shares Armor pre-roll defense work; no mixed commit.

- 2026-12-04: Armor .080 Blessed Closed; P0_02_M04_BLESSED_CHECKPOINT_20261204.md. 138/138 death regression, 2/2 limited-equipment regression. Armor 64/82 Closed, 2 partial, 16 Open. Next .037/.079 shared incoming pre-roll defense (also Deflecting), then shared voluntary Armor mark/spend triggers. No mixed commit.

- 2026-12-04: M.02.10/.16 Closed; P0_02_M02_CONTEXTUAL_WEAPONS_CHECKPOINT_20261204.md. Reused contextual equipment roll for Fire Axe and Compact Pistol; 6/6 runtime, 4/4 source, 296/326 equip-qualified. Ritual Precision needs non-attack Spellcast context; Deflecting overlaps Armor; Startling older implementation requires reconciliation. No mixed commit.

- 2026-12-04: M.02.98 independent post-hit payment checkpoint P0_02_M02_INDEPENDENT_POST_HIT_COST_CHECKPOINT_20261204.md. 13/13 distinct integration regressions across NPC and single-peer accept/decline, ordinary discovery, miss, paid movement and replay. Remains partial for multiple/compound reviews, no-cost elections and post-roll affordability. No mixed commit.

- 2026-12-04: M.04.373/.398 Closed; P0_02_M04_RECOVERY_ATTACK_TRIGGER_CHECKPOINT_20261204.md. Shared native positive HP-clear and successful-attack triggers; 127/127 recovery baseline, 4/4 final recovery recheck, 4/4 attack/Spellcast, 1/1 interrupted damage claim. Consumables 49/120 closed, 24 partial, 47 open. Homet effective critical conversion next; no mixed commit.

- 2026-12-04: M.04.611 Closed at deterministic generic storage boundary; .609 advanced with exact reviewed legacy storage adoption and qualified reusable activation ancestry. P0_02_M04_REVIEWED_STORAGE_ANCESTRY_CHECKPOINT_20261204.md; 54/54 combined, 18/18 final GM preview regression. Shared gates 8/13 closed; .607-.609 partial, .612-.613 open. Unsupported historical effects and conflicting legacy heads held; no mixed commit.

- 2026-12-04: M.02.98 ORDERED_POST_HIT_REVIEWS_CHECKPOINT (P0_02_M02_ORDERED_POST_HIT_REVIEWS_CHECKPOINT_20261204.md). No-cost relocation and actual bundled travel branch; separate damage type and one optional cost review with immutable kind-specific receipts. 10/10 distinct focused regressions; multiple cost alternatives, post-roll affordability and other compound families remain. No mixed commit.

- 2026-12-04: Armor pre-attack checkpoint P0_02_M04_PRE_ATTACK_ARMOR_CHECKPOINT_20261204.md. .037/.079 NPC private pre-roll defense qualified; peer pre-entropy choice remains pending and affordable options fail closed in peer capture. .062/.075 shared mark arithmetic integrated into incoming damage; voluntary cost integration pending. 6/6 focused NPC, 11/11 pure, 18/18 store regressions. No mixed commit.

- 2026-12-04: M.02.83 advanced to In progress; P0_02_M02_AREA_MOVEMENT_CHECKPOINT_20261204.md. Reused shared area scope/forced movement/owner no-roll resource authority, four printed Whips, 6/6 final and 4/4 regression. Mixed PC/NPC range mutation, Predatory Grace, Rooted qualified. Hidden non-anchor GM geometry, affected-peer delivery and acquisition remain held. No mixed commit.

- 2026-12-04: M.04.607/.608 advanced; .613 In progress. P0_02_M04_COMPOSED_ACTIVATIONS_CHECKPOINT_20261204.md. Existing generic activation ledger now atomically composes independent reach/odds sources; independent odds plus optional hit costs preserve original receipt ancestry. Final focused 6/6, earlier peer 4/4, storage/limited-use 5/5, actual GPT-6.2-sol 1/1 (8/8 checks). Shared gates 8/13 closed, .607-.609/.613 partial, .612 open. No mixed commit.

- 2026-12-04: M.02.83 Closed; P0_02_M02_AREA_MOVEMENT_CLOSURE_CHECKPOINT_20261204.md. Private GM geometry, affected-owner private delivery, acquisition of all four Whips qualified; 8/8 focused, 1/1 root peer, 4/4 regression. 300/326 equip-qualified. Next .74 Ritual Precision or shared Armor pre-attack .21. No mixed commit.

- 2026-12-04: Armor .074 Burning Closed at current native adversary attack boundary; P0_02_M04_BURNING_CHECKPOINT_20261204.md. 5/5 workflow, 53/53 Fear/damage regression, 1/1 rollback, 1/1 acquisition. Accursed requires actual HP-mark trigger, shared entropy and peer death authority. No mixed commit.

- 2026-12-04: M.02.98 POST_HIT_AFFORDABILITY_ALTERNATIVES_CHECKPOINT (P0_02_M02_POST_HIT_AFFORDABILITY_ALTERNATIVES_CHECKPOINT_20261204.md). Shared actual Duality resource availability, no unaffordable activation, exclusive Grappling branches for NPC/peer; 12 distinct focused tests, 14 successful executions. Independent multiple payments and other compound cases remain. No mixed commit.

- 2026-12-04: M.04.609/.613 advanced; P0_02_M04_PORTABLE_EQUIPMENT_CHECKPOINT_20261204.md. Durable exports exclude temporary overlays; reviewed carried/stored attachment, Armor and split activation ancestry qualified. Initial fixture/expectation failures corrected, focused reruns passed; negative actual-model inquiry 1/1 (8/8). Remaining active-effect portability and broader qualification; shared gates remain 8/13 closed. No mixed commit.

- 2026-12-04: M.02.21 In progress; P0_02_M02_DEFLECTING_CHECKPOINT_20261204.md. Both source-qualified Deflecting weapon profiles reuse shared pre-attack Armor defense, total/available score Evasion, 8/8 NPC workflow, 15/15 combined source and pure regressions, 3/3 final source guard. Shared peer pre-entropy choice, compound defense choices and Armor-mark riders remain; acquisition held. No mixed commit.

- 2026-12-04: Armor .077 Accursed In progress; P0_02_M04_ACCURSED_CHECKPOINT_20261204.md. Shared actual HP-mark retaliation with NPC and peer sources, exact dice/attacker ancestry, atomic ledger rollback, private attacker death and recovered Fear continuation. Final 9/9 focused, 69/69 regression, 1/1 rollback, 1/1 acquisition. Existing compound already-final-HP and terminal-death world continuation remain. No mixed commit.

- 2026-12-04: M.02.98 INDEPENDENT_PAYMENT_COMPOSITION_CHECKPOINT (P0_02_M02_INDEPENDENT_PAYMENT_COMPOSITION_CHECKPOINT_20261204.md). Distinct Hope/Stress paid hit subsets, exact resource/claim ancestry, printed burden guard; 7 NPC + 4 peer + 1 pure tests passed. Same-resource independent payments and compound recovery/activation/travel remain. No mixed commit.

- 2026-12-04: Armor .075 Divine closed at current native mark boundary; .062/.077 advanced; P0_02_M04_VOLUNTARY_ARMOR_MARK_CHECKPOINT_20261204.md. 15/15 workflow, 72/72 regression, 2/2 composition/rollback, 1/1 acquisition, 3/3 peer. Remaining final-HP payment interruption, peer pre-entropy, already-final-HP/terminal death composition. No mixed commit.

- 2026-12-04: M.04.607/.608/.609/.613 advanced; P0_02_M04_PAID_ACTIVATION_IMPORT_EVIDENCE_CHECKPOINT_20261204.md. Generic paid trait + limited-use odds qualified NPC hit/miss and peer 3/3; exact real SQLite import + bootstrap 15/15; canonical/export/trait/import regression 59/59; active evidence guards 6/6; actual GPT-6.2-sol decline 1/1, 11/11 checks. Active evidence is not transferable authority; identity/receipt restoration and broader compound/source qualification remain. Shared gates 8/13 closed; no mixed commit.

- 2026-12-04: M.02.03 Closed; P0_02_M02_AUTHORIZED_LOAD_CHECKPOINT_20261204.md. 47/47 deterministic tests, actual model 4/4 native weapon intent and 1/1 owner rest selection. 301/326 equipped profiles qualified. Shared .100 remains partial. Next Braced, Ritual Precision, Sheltering and shared pre-attack Armor. No mixed commit.

- 2026-12-04: M.02.98 SHARED_RESOURCE_AND_RECOVERY_CHECKPOINT (P0_02_M02_SHARED_RESOURCE_AND_RECOVERY_CHECKPOINT_20261204.md). Aggregate independent Hope costs with separate ancestry, fixed recovery trigger before optional payment; NPC/peer tests passed. Compound activation/travel/free relocation and broader geometry remain; no mixed commit.

- 2026-12-04: Armor .077 compound already-final-HP resolved; P0_02_M04_COMPOUND_FINAL_HP_CHECKPOINT_20261204.md. Corrected fixture 3/3, regression 72/72, prior focused 5 passed. Original death cause, peer damage before death choice, restart and recovery/Fear continuation qualified. Terminal/unconscious world continuation and broader attacks remain. No mixed commit.

- 2026-12-04: M.04.607/.608/.609/.613 advanced; P0_02_M04_REACH_RIDER_RESTORE_CHECKPOINT_20261204.md. Extended reach/odds + Greedy NPC 3/3 peer 2/2, actual range guards 3/3, original-identity sealed restoration 1/1; actual GPT-6.2-sol 2/2, 27/27 checks. Concurrent pc-attack.js hash changed, requalify affected code. Broader compound/source and historical/in-flight boundaries remain. No mixed commit.

- 2026-12-04: M.02.32 Closed; P0_02_M02_ETHEREAL_CHECKPOINT_20261204.md. Paid scene manifestation reuses equipment transaction, exact NPC/peer attack ancestry, export and scene epoch. 53/53 deterministic, 2/2 actual model (conjure/unmanifested attack). 302/326 equip-qualified; ordinary throw disposition held separately; .100 remains partial. No mixed commit.

- 2026-12-04: M.02.98/.100 BUNDLED_HIT_ELECTION_INFERENCE_CHECKPOINT (P0_02_M02_BUNDLED_HIT_ELECTION_INFERENCE_CHECKPOINT_20261204.md): bundled non-relocation optional payments at actual attack range; 7/7 actual GPT-6.2-sol intent scenarios, 50/50 checks. Remaining broader comparative and compound geometry/pre-roll qualification. No mixed commit.

- BUNDLED_HIT_ELECTION_INFERENCE_CHECKPOINT final validation: 12/12 deterministic (8 NPC, 4 peer), 7/7 actual-model, 50/50 checks.

- 2026-12-04: M.04.607/.608/.609/.613 advanced; P0_02_M04_PAID_TRAIT_HIT_CHECKPOINT_20261204.md. Independent pre-roll trait + optional hit payment NPC 4/4, peer 3/3, canonical/export/import/recovery 47/47, held successful-attack claim export 1/1; actual GPT-6.2-sol 2/2 and 32/32 checks. Concurrent pc-attack.js changed; affected revision requires requalification. Remaining relocation/geometry, group/Armor, historical and full source qualification. No mixed commit.

- 2026-12-04: Armor .053 Stellar Closed at current native Spellcast boundary; P0_02_M04_PAID_SPELLCAST_CHECKPOINT_20261204.md. Shared voluntary cost arithmetic, exact private notice/choice and entropy, final 3/3 success/miss/critical with restart, 1/1 full Stress and 1/1 acquisition. Fixture cleanup failures corrected; broader regression not yet counted. No mixed commit.

- 2026-12-04: M.02.24 In progress; P0_02_M02_DISRUPTIVE_CHECKPOINT_20261204.md. Generic pinned taxonomy and Severe damage Stress/overflow, 41 deterministic test nodes, actual intent/narration passed after one unresolved repeat and shared prompt correction. 303/326 equip-qualified. World-established classifications and dedicated peer negative qualification remain. No mixed commit.
