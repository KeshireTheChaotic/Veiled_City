# NC1 canonical content checkpoint

Status: first catalog slice. Based on the coordinator-approved commit d16f892b8e660b726f04ad37f56c18ada48e1d65. The isolated branch is nc/01-content. Shared runtime adoption and acceptance remain open.

## Catalog coverage

The version 1 equipment section of native-feature-operations.json contains 155 source identities and 166 candidate descriptors. It covers 12 Quick weapons, 17 Versatile profiles, 15 throw profiles with distinct Ricochet and Rebounding triggers, 22 secondary profiles, 71 Armor identities, six recovery potions, and 12 house field-gear entries. Weapon counts can overlap. Armor's two apostrophe spellings resolve to a single source identity. The equipment section of native-feature-holds.json records all 11 Armor rows denied by the current acquisition planner. Existing actor operation, hold and definition records retain their version, keys, hashes and values.

The inventory catalog remains the authority for 326 weapon profiles, 82 Armor identities, 120 SRD items and 120 SRD consumables. The existing lookup supplies 12 house field-gear identities and three printed recipe materials. SRD 2.0 equipment and weapons pp. 55–69 govern the weapon descriptors. Combat wheelchair profiles on pp. 70–71 are missing from production inventory, with four Quick, four Heavy and four Reliable rows. The test fixture uses the light-frame row on p. 70. Armor is from pp. 72–74 and the house Armor table. Recovery potions use pp. 80–81. House field gear uses Modern Equipment, Consumables and field gear. The owner exclusion covers ammunition, Six Shot and Reloading and the ammunition-dependent Gloves of Alacrity effect.

Read-only source inventory matched 157 native adversary and environment feature occurrences including all 23 operation bindings and 74 hold bindings, 210 SRD recall records, 84 house domain-card records, and current native source hashes for Jinx and Static Arc. The current recall hashes were preserved. Of the legacy operation rows, six modifiers produced equivalent native and framework calculator outputs in 21 probes and rejected six changed source occurrences. Receipt qualification and registered settlement remain separate.

## Classifications and scope

- G: existing resource pool and dice primitives, generic capped/threshold/conditional modifiers, Minion overflow in shared attack settlement. This change adds no primitive.
- D: source-qualified extra target, alternate attack, throw profile, secondary modifiers, Armor profile and recovery potion data. Emergency Ward Strip combines D (first hostile supernatural crossing, Vulnerable until the next spotlight) and F (placement and qualification). Red Thread Kit and Veil Chalk combine D (one-roll advantage) and F (task relevance). Mnemonic Gum retains the specialized retention of the next eligible conversation from rest until long rest.
- F: exact field-gear fictional permissions. Cold-Iron Nails grants a limited boundary opportunity. Glass Market Scrip preserves GM-established trade. Black Salt Ampoule and Silver Nitrate Spray also carry consumption. Ghost Battery, Burner Phone, Mourner's Candle and Static Coin retain their printed fictional constraints.
- E: preserve the distinct current controllers for printed exceptions such as Resonant Harness's two-slot replacement and penalty when later qualified, and the currently supported private Armor and Rebounding decisions. No new exceptional executor is included.
- H: 11 source-qualified Armor holds and existing actor holds. Other printed equipment, including the 12 combat wheelchair profiles, needs source and executable coverage decisions. A catalog row or this classification cannot grant execution.
- X: owner-excluded ammunition tracking and reload costs. Preserve ordinary attacks and exact printed source text.

## Descriptor contract and shared patch proposal

The catalog key is a stable equipment ID. Each value includes the category and exact canonical name, SHA-256 of the current legacy inventory row using JSON.stringify, edition, page or house section, SHA-256 of the exact trimmed printed row using JSON.stringify, and a list of closed descriptor variants. The source files remain authoritative. A packaged row's additional values cannot be accepted merely because an imported item provided them. Version 1 applies to the new equipment section only. The pre-existing actor registry schema and receipt hashes remain independent.

NC5 should keep the old inventory lookup projection byte-compatible for acquisition, storage, replay and hash checks. Add a separate verified definition read to the shared lookup, using the closed variant and source checks in the NC1 test as the candidate contract. Preserve stable lookup identity separately from the owned inventory instance. In the attack and inventory coordinator patches, verify the exact instance, source row, current ownership and applicable descriptor before executing an effect. Compare tier, burden, slot, trait, range, damage, type and declarations regardless of item ID prefix. A normalized name is a discovery aid. Keep legacy profile helpers until callers can consume the qualified identity and compatibility has been demonstrated. No change to root dispatch or shared lookup is in this checkpoint.

NC6 should exercise the registered production path with reviewed imports, a one-handed Katana mismatch, valid prior receipts, acquisition and replay, and test-only source injection with no production exposure. The NC1 test-only light-frame fixture exercises a candidate validator and lookup against a printed row. It does not activate a native attack. Pair the Quick fixture with fixed input settlement, scoped owner choice, source mutation and saved-state replay. Recovery potion tests should cover invocations through private confirmation and one-item consumption with replay.

Remaining NC1 work includes cataloging the rest of the consumable effects, validating remaining duplicate source families and all exact source classifications, making the closed validator available on the approved runtime path, and establishing equivalence across the integrated adapters and valid prior receipts. Propose shared path edits through the coordinator. Keep the imported Katana case open until the registered runtime rejects it while preserving valid imports.

## Verification

Priority accounting reported zero drift.

- node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs — 4 passed. Covers bounded descriptor shapes, source and base row hashes, existing actor operation and hold bindings, unchanged current Quick/alternate/throw/Armor/recovery adapters, eleven armor holds, and the candidate test-only Quick fixture with mismatched and forged imports.
- Separate read-only evidence includes 42 recovery previews, 168 fixed-face planner cases, and 82 Armor acquisition planner cases with 71 accepted and 11 held. The import hazard was reproduced in memory through repository import and canonical projection, with reviewed approval represented by lifecycle initialization. Discord and attack settlement were outside that probe.

Rollback of this isolated checkpoint removes the candidate equipment sections, tests and report. No persisted format or adapter runtime changed. Next gate: coordinator acceptance of the descriptor and compatibility proposal, then NC1 and NC6 verification of the shared integration candidate.

## Second checkpoint: immediate consumable profiles

The remaining 28 source identities in the existing srd-consumable-effects.js planner are represented by 30 additional bounded descriptors. Total candidate coverage is now 183 equipment identities and 196 descriptors, including all 34 consumables represented by this planner. Source pins use exact existing catalog rows and trimmed printed SRD 2.0 rows (pp. 80-84). No executable operation or new mechanic is registered by this data.

- D/G: Varik Leaves (p. 80), Snap Powder (p. 80), Armor Stitcher (p. 80), Potion of Stability (p. 80), Self-Sewing Thread (p. 82), Feast of Xuria (p. 81), Sun Tree Sap (p. 81), Godling's Pomelo (p. 83), Snakeskin Spirit (p. 83). Preserve resource semantics, alternative owner choices, one shared outcome die, clear-all versus gain, and scar capacity versus Hope balance.
- D/G: six ordinary trait potions and six Major variants (p. 80), Featherstep Potion (p. 84). The next trait roll differs from a rest-scoped attribute bonus; downtime moves are not an actual rest; tier values derive from native level.
- D/G: Grindletooth and Improved Grindletooth Venom (p. 80), Redthorn Saliva and Mythic Dust (p. 81), Chimeric Saliva (p. 82), Midas Flask (p. 83). Preserve the exact qualifying damage type, next damage roll (not merely the next successful attack), and separate rest-scoped damage-type substitution. Transmutation remains an authorized owned mundane-item exchange, not an unrestricted gold grant.

The descriptors are candidate data projected from current source-backed planner behavior, not an additional rules engine. NC5 must review the variant contract and use the existing consumable controller, resource plans, weapon coating and expiry families; NC3/NC6 must verify timing, owner choices, fixed-die outcomes and inventory transactions on the registered integrated path. No changes to legacy lookup/receipt formats, catalog identity, private authority, or core runtime are included.

Verification: node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs initially reported four passing tests and one failing printed-source assertion (the Markdown line break between "heal" and "a scar"). The corrected source-text normalization passed the focused equipment descriptor test; the other four unchanged passing tests were not rerun. The added test checks both owner-choice recovery branches, invalid choices, four Feast of Xuria faces, all six Sun Tree Sap faces with one draw each, scar-capacity behavior, seven representative level/tier cases, all twelve trait potion projections, five coating projections and transmutation. This is planner equivalence and catalog validation, not a registered runtime or receipt replay test. Priority accounting drift is zero; git diff --check passes.

Remaining NC1 work: classify the separate narrative/conditional consumable profiles and all unresolved printed consumable/loot entries, complete weapon feature and actor/domain source disposition coverage, and send approved validator/adapter changes to NC5. The 52 previously superseded unfinished consumable acceptance rows and other transferred obligations remain unqualified. No queue/status change or runtime activation is claimed.

## Third checkpoint: contextual and conditional consumables

Added 43 source-pinned contextual consumable profiles from narrative-equipment-use.js (SRD 2.0 pp. 80-84). Candidate totals: 226 equipment identities, 239 descriptors; 77 of the 120 printed SRD consumable identities now have descriptors in this registry. The 43 added rows use one closed consumable_contextual_use variant with existing profile fields and exact legacy effect projection. This variant is data only, not an activation operation. All existing definition keys and hashes remain unchanged.

Classification: 30 profiles have only effect text and optional existing timing; they are F/D candidates with one-unit consumption, not proof that every printed effect is purely fictional or fully implemented. In particular, poison and heat immunity, barriers, transformations, knowledge access, recording and temporary entities require GM adjudication and the appropriate native authority where a mechanical effect applies. Do not reinterpret a use receipt as proof that a target, discovery, movement, damage, or world mutation occurred.

The other 13 profiles have explicit mechanical fields: Morphing Clay (p. 80), Homet's Secret Potion, Shrinking and Growing Potion (p. 81), Yakamel Milk (p. 82), Mnemonic Potion, Berserker's Brew, Demiurge's Draught, Cockerel Claw Tea, Potion of Vigilance and Steelskin Salve (p. 83), Drakemantle and Lionheart Tonic (p. 84). These are D/G with F where applicable; retain source-specific costs, successful-attack qualification, one additional actual HP clear, Experience waiver, owner dismissal, tier or captured trait scaling, feature-only refresh, HP-mark and Fear expiry. Existing native timing semantics remain authoritative. No additional executor is justified or added here.

NC5 integration: preserve the legacy exact fieldUse effect string and property values; do not grant an effect solely because a descriptor or owner-supplied item name exists. Source validation must preserve the exact two-row transcription for Glowmoss Mushroom (p. 82; hash the two trimmed lines joined by LF), without changing prior single-row hashes. The existing source verifier in the lane test now resolves that continuation. NC3/NC4 should consume the actual expiry/fiction contract rather than introduce a new scheduler or scripted narrative. No shared adapter, receipt schema, source text, or production code changed.

Verification: node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs initially reported five passing and one failing test; the failed printed-text comparison used ASCII minus instead of the printed Unicode minus for Shrinking Potion. After normalizing the minus for comparison only, the focused equipment descriptor test passed. All six cases passed in their respective runs; source hashes remain computed from original printed text. The new test covers 43 exact adapter projections, quantity two and last-unit use, six invalid item patches per row, duplicate and wrong instance IDs, irrelevant declaration, four malformed descriptor variants per row, forged source hashes, signed and scaled attribute outputs. This is a pure planner/candidate validator check, not a registered execution or persistence test.

### Remaining consumable catalog coverage

The following 43 printed consumable identities have no candidate descriptor in the registry. This is a coverage gap, not an assertion that their existing mechanics are absent. Forty have unfinished source obligations in the published NC0 ledger; three have no unfinished transfer entry and must retain their separate acceptance and native paths. Do not convert these rows to blanket holds or new per-item executors without inspecting their source and existing consumers.

| Printed entry | SRD page | Original unfinished obligation |
| --- | --- | --- |
| Unstable Arcane Shard | 80 | P0-02-M.04.312 |
| Vial of Darksmoke | 80 | P0-02-M.04.316 |
| Jumping Root | 80 | P0-02-M.04.317 |
| Replication Parchment | 80 | P0-02-M.04.323 |
| Improved Arcane Shard | 80 | P0-02-M.04.324 |
| Blood of the Yorgi | 81 | P0-02-M.04.331 |
| Channelstone | 81 | P0-02-M.04.334 |
| Hopehold Flare | 81 | P0-02-M.04.337 |
| Major Arcane Shard | 81 | P0-02-M.04.338 |
| Circle of the Void | 81 | P0-02-M.04.340 |
| Dripfang Poison | 81 | P0-02-M.04.342 |
| Jar of Lost Voices | 81 | P0-02-M.04.347 |
| Dragonbloom Tea | 81 | P0-02-M.04.348 |
| Sleeping Sap | 81 | P0-02-M.04.350 |
| Knowledge Stone | 81 | P0-02-M.04.355 |
| Sweet Moss | 81 | Retained / other path; verify |
| Blinding Orb | 81 | P0-02-M.04.357 |
| Death Tea | 81 | P0-02-M.04.358 |
| Mirror of Marigold | 81 | P0-02-M.04.359 |
| Stardrop | 81 | P0-02-M.04.360 |
| Iridian Dust | 82 | P0-02-M.04.362 |
| Vial of Featherfall | 82 | P0-02-M.04.367 |
| Pipeweed | 82 | Retained / other path; verify |
| Red Ooze Oil | 82 | P0-02-M.04.375 |
| Ciscan Fog Bottle | 82 | P0-02-M.04.378 |
| Snapthorn Seed | 82 | P0-02-M.04.379 |
| Sprite Bottle | 82 | P0-02-M.04.380 |
| Gravity Bomb | 82 | P0-02-M.04.381 |
| Displacement Token | 82 | P0-02-M.04.383 |
| Night Hag's Dust | 82 | P0-02-M.04.384 |
| Green Ooze Oil | 83 | P0-02-M.04.389 |
| Staff of Reversal | 83 | P0-02-M.04.393 |
| Emberite Shard | 83 | P0-02-M.04.395 |
| Arcticite Shard | 83 | P0-02-M.04.396 |
| Fulgurite Shard | 83 | P0-02-M.04.397 |
| Cacophonous Concoction | 83 | P0-02-M.04.401 |
| Nightmare Mead | 83 | P0-02-M.04.402 |
| Stake of Abjuration | 83 | P0-02-M.04.403 |
| Invisibility Potion | 83 | P0-02-M.04.407 |
| Magic-User's Malison | 84 | P0-02-M.04.412 |
| Mask of the Echoed Self | 84 | Retained / other path; verify |
| Gambler's Fallacy | 84 | P0-02-M.04.417 |
| Tears of the Undying Hero | 84 | P0-02-M.04.419 |

Next: map Sweet Moss, Pipeweed and Mask of the Echoed Self to their existing rest/advancement paths; inspect the forty transferred entries and classify exact source-backed unsupported portions, then continue weapon/loot and actor/domain coverage. NC6 still owns independent execution, replay and privacy qualification. No acceptance row or queue disposition changed.

## Fourth checkpoint: complete SRD consumable source disposition

Added four source-pinned definitions using existing rest/advancement adapters: Sweet Moss (SRD p. 81; owner chooses HP or Stress, d10, no additional downtime move), Pipeweed (p. 82; short-rest Clear Stress choice and one additional clear per dose for qualifying PCs), Sleeping Sap (p. 81; existing full-night long-rest supplement, no downtime move, clear Stress on waking), and Mask of the Echoed Self (p. 84; optional level-up trait-value permutation and permanent face). Candidate totals: 230 equipment identities, 243 descriptors; 81 of 120 printed SRD consumables now have descriptors. Preserve actual rest attendance, choice, consumption, permanent trait marks and level-up authority; no new executor or receipt format.

The remaining 40 transferred consumable obligations from the previous checkpoint now have exact item/source hashes, original IDs, provisional G/D/F/E classifications and specific missing source requirements under native-feature-holds.json equipment.pendingQualification. This is a qualification-only section, not a blanket runtime hold or execution grant. Thirty-nine identities have no candidate descriptor yet; Sleeping Sap is the one overlap (the existing long-rest path does not resolve independent sleep/waking). All 120 printed consumables are now accounted for, with no closure claim for unqualified mechanics. E flags on Death Tea and Tears of the Undying Hero mean exceptional death-ordering review, not approval for new primitives; first reuse the existing death and owner action families. NC2/NC3/NC4/NC5 should review the gaps by generic family and NC6 owns integrated qualification. Preserve existing actor and armor holds unchanged. The coordinator retains the transfer ledger and all status decisions.

Verification: node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs, 8 passed, 0 failed. The two new tests cover exact rest/level-up admission, item consumption plan, invalid item references/duplicate IDs, short-rest prerequisite, no move charge, interruption filtering, exact source hashes and original transfer IDs for all 40 gaps, and exhaustive 120-entry coverage with the single intentional overlap. These are candidate catalog/planner checks, not new settlement, model, Discord, or restart acceptance. Existing recorded rest and advancement tests remain intact and were not rerun.

Next NC1 slice: inventory remaining weapon feature descriptors (including static and contextual modifiers and attachment-specific provenance), then loot/recipe sources and domain/ancestry/adversary/environment disposition coverage. Shared runtime validator and adapter integration remains NC5-owned.

## Fifth checkpoint: weapon modifiers and attachment provenance

Candidate totals: 324 equipment identities and 343 descriptors, including 150 of 326 inventory weapon identities (86 inventory weapons have no printed feature). Added 90 weapon descriptors across 84 newly represented weapon identities and existing definitions, plus ten attachment-item identities and descriptors. No runtime dispatch, inventory identity format, or receipt schema changed.

- D/G: 42 static weapon modifier occurrences using existing weaponStaticProfile/weaponStaticAttributes (SRD pp. 56-69, Modern Equipment Tier 1 secondary weapons). Preserve equipped-only Armor Score, Evasion, traits and thresholds, and exact printed tier, burden and weapon statistics. Massive, Destructive, Incendiary and Double Duty have independent attack terms; static coverage is not full feature qualification.
- D/G: 42 automatic attack/damage modifier occurrences: Reliable (9), Powerful/Massive (14), Piercing (6), Brutal/Recursive (4), Deadly (2), Scary (3), Sharpwing/Bonded (2), Serrated (2). Preserve existing arithmetic, maximum-face handling, Severe-only HP rider and bounded Major threshold, using pcWeaponDamage, weaponTargetRiders and damage-severity families. Brutal's non-recursive interpretation here is a projection of the current approved-baseline implementation; NC6 retains source parity and fixed-RNG settlement responsibility. Reliable's source and descriptor are checked, not the registered action-roll modifier in this test.
- F/D: four narrative weapon occurrences (Retractable, Hot, Ethereal) and two contextual advantage occurrences (Concealable, Breaching). Ethereal retains Stress payment and scene expiration. Contextual advantage does not become attack advantage. Fictional use evidence does not automatically establish success.
- D/G: Valorstone (p. 75), Bloodstone, Greatstone and Airblade Charm (p. 76), six trait gems (p. 77). Preserve the exact separate source item ID, attachment receipt fields, featureless-target requirement for the three stones, Melee base range and three-per-rest limit for Airblade, and optional attack trait rather than replacement of printed weapon identity for gems.

All new rows pin the exact printed source and current inventory row; existing source hashes, receipt structures and qualification records remain intact. NC5 must adopt only reviewed bounded descriptors through the existing lookup and validated settlement families. Do not infer feature authority from an attached feature label or a name. NC6 must cover acquisition, forged attachments, replay, private owner choice, mixed-target and peer consequences, timing and saved receipt compatibility.

Verification: node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs, 10 passed, 0 failed in the final full run. Added parameterized static projection/invalid profile/equipped checks, fixed-input damage arithmetic, threshold and rider cases, and ten attachment planner/receipt/eligibility checks. An initial attachment source-text assertion failed on transcription formatting; comparison normalization was corrected without altering source hashes. These are pure planner and source tests, not registered runtime acceptance.

Remaining: 90 feature-bearing weapon identities have no descriptor yet; represented weapons can also have incomplete feature terms. Audit remaining paid and conditional attack riders, special targeting, defense interrupts, timing, and explicit ammunition exclusions at feature-occurrence granularity. Then complete loot/recipe and actor/domain source dispositions. All transferred qualifications stay open.

## Sixth checkpoint: paid and conditional weapon riders

Candidate totals: 358 equipment identities and 380 descriptors, including 184 of 240 feature-bearing inventory weapons. Added 37 descriptors across 34 newly represented weapons and three already represented weapons. All new rows retain exact source edition, page/house section, printed row hash and existing inventory hash.

- D/G: 23 existing sourceWeaponDamageRule occurrences not already represented by the basic arithmetic descriptors. Covers Otherworldly (5), Eruptive, Burning, Invigorating (2), Freezing, Destructive (2), Incendiary, Venomous, Disturbing, Lifestealing, Painful, Nonlethal (2), Draining, Inverted, Poisonous and Disruptive. The closed conditional variant preserves the current adapter's exact terms, not an arbitrary effect language. Distinguish owner damage-type choice, actual marked HP and final severity, area scope (including Incendiary's all creatures at target), ordered Stress batches, conditional recovery, Fear outcome and defeat triggers. PvP player gains remain suppressed; compulsory target effects and ordinary costs remain. No area or mixed-target acceptance is implied.
- D/G: four group-attack profiles, Bouncing (3) and Volleyed (1), using the existing extraTargetWeaponRule and attackPreRollPayment. Ricochet Axes pays for the primary as well as additional targets; other Bouncing weapons pay for extra targets. Volleyed pays one Hope and halves damage to successful targets. Keep one attack resolution and source-qualified target membership.
- D/G: two Devastating profiles, optional one Stress before attack roll for d20 damage die.
- D/G: eight paid modifier occurrences: Greedy, four Follow-Up profiles, Charged, Entangling, Persuasive. Retain currency versus Stress versus Hope, primary/secondary slot and free-hand checks, Presence-roll scope, owner decisions, and exact range/trigger. Charged preserves printed primary-attack scope and the existing damage-resolution election rather than asserting a newly invented pre-roll cost.

Verification: node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs, 11 passed, 0 failed. The new parameterized test checks all 37 descriptors, exact source adapter terms and mismatched damage profiles, Burning maximum-face Stress, Nonlethal and Poisonous, paid Draining pre-damage Stress, actual Freezing/Venomous thresholds and defeated targets, group-attack payment, Devastating die and payment, paid trait and proficiency projection and Entangling eligibility. Recovery, area, damage-type choice, and Fear-triggered profiles are checked at descriptor/adapter level only; full settlement, private choices, dice claims, peer suppression, restart, and parity are NC6 obligations. No acceptance row closed.

Next: 56 feature-bearing weapon identities still lack a descriptor; represented identities can have incomplete terms. Audit special targeting, movement, defensive interrupts, use eligibility, contextual house mechanics and explicit reload exclusions against the source and NC0 ledger. Then loot/recipe and actor/domain disposition. NC5 retains shared runtime adoption; no new executor or shared runtime changes in this checkpoint.

## Seventh checkpoint: movement, defense and weapon source disposition

Candidate totals: 385 equipment identities, 407 descriptors. Added 27 distinct weapon profiles: forced movement (8 Hooked/Concussive/Grappling), standalone Startling (4), positional odds (5 Aimed, 1 Dueling), range modifiers (Extending, Omnipresent), Pompous eligibility, Parry (2), Deflecting (2), Rooted, and Authorized Load. Source references pin actual printed SRD rows or Modern Equipment house sections. No shared runtime change.

Preserve optional successful-hit relocation versus mandatory cohort relocation on a separately authorized Startling action; Grappling retains the alternative Restrained choice. Pompous tests effective Presence eligibility, Aimed uses qualified target/ally geometry, and Dueling uses actual isolated-target evidence. Parry rolls Proficiency dice and removes matching contributing natural faces, not flat damage or critical bonus. Deflecting distinguishes total Armor Score (Eldritch Vambrace) from available Armor Score (Buckler), with one Armor Slot cost. Rooted applies on natural ground only and permits voluntary movement. Authorized Load is a completed-long-rest narrative material selection, not ammunition accounting or a damage-type conversion.

The equipment.weaponDispositions section in native-feature-holds.json now accounts for 58 exact weapon occurrences: 49 pending qualification records tied to original NC0 M.02 source obligation IDs (including 29 represented identities with remaining qualification), and nine Reloading exclusions tied to the exact Modern Equipment override hash. Of the 240 feature-bearing canonical inventory weapons, 211 have candidate descriptors, 20 have qualification-only records, nine are excluded, and 86 of the total 326 weapons have no printed feature. These records are audit dispositions, not newly enforced runtime holds or acceptance closure. The 12 printed wheelchair profiles missing from the inventory remain a separate source-import gap; this checkpoint does not claim all printed SRD weapon identities are imported. The retained Six Shot exclusion and non-weapon ammunition-dependent effects remain unchanged.

Verification: node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs, 13 passed, 0 failed. New tests validate all 27 descriptors, range and trait limits, Aimed proximity, Startling source admission, Parry matching-face discard and zero Proficiency, total versus available Deflecting basis and depleted Armor, equipped Rooted, four Authorized Load elections and short-rest rejection, plus exhaustive canonical weapon feature disposition and exact source/override hash verification. These are source and planner checks; full geometry, compound defense elections, peer/mixed-cohort effects, ownership, settlement and replay remain NC6 obligations. Dueling is checked at source/descriptor level, not complete encounter geometry. No transfer status changed.

Next: address canonical source-import omissions and consolidate loot/recipe profiles, then actor/domain/ancestry source classification. NC5 remains sole runtime integration owner.

## Eighth checkpoint: printed combat wheelchair source imports

Imported all twelve exact combat wheelchair rows from SRD 2.0 pp. 70-71 into the canonical inventory catalog, retaining the source name, tier, primary slot, attack burden, printed trait, range, damage, feature text and source page. No existing inventory row or prior descriptor was changed. Candidate totals: 660 canonical inventory rows (338 weapons, 82 armor, 120 items, 120 consumables), 397 equipment identities, 419 descriptors. All 252 feature-bearing canonical weapon identities have a descriptor or an explicit source disposition: 223 descriptor-present, 20 qualification-only, nine excluded; 86 featureless weapons remain unchanged.

Four Light-Frame models use the existing Quick descriptor and four Heavy-Frame models use the existing Heavy Evasion modifier. Four Arcane-Frame models use the existing Reliable modifier, retaining Spellcast as their printed trait. Do not substitute an arbitrary ordinary trait or invent a new attack subsystem. The printed Spellcast trait is resolved from the verified subclass, not a player/model-provided override. Source-derived distinction: attack burden does not impose general movement restrictions; only Heavy Frame penalizes Evasion. The SRD also directs the GM to avoid breaking/removing a character's chair as a consequence without table approval, particularly the player's. NC4/NC5 should retain that consequence boundary; it does not create a new consent gate for hostile attacks.

Four Light-Frame entries extend the existing Quick qualification records (P0-02-M.02.66) because the legacy Quick name allowlist excludes these models. Four Arcane-Frame entries have separate sourceImportQualification records because the shared weapon projection excludes Spellcast from its six ordinary attack traits; Reliable's existing retained evidence does not establish this new source's activation. Existing acquiredWeaponEquipQualified rejects both groups; Heavy Frame passes that admission probe. These results do not establish the complete imported-sheet, acquisition, attack, swap, or receipt settlement paths. NC5 should integrate the generic source-bound Quick lookup and subclass-derived attack trait resolution, without changing printed identity or rewriting prior receipts. Preserve exact source and owner proof. NC6 must qualify the actual registered path, including malformed/mismatched imports, burden, effective trait, missing subclass, one owner cost, mixed targets, rest/restart/replay and audience privacy. The independent candidate Quick test now uses the actual canonical row in an isolated lookup rather than pretending it is missing from the catalog; the separate authorized synthetic runtime fixture remains an NC6 obligation.

Verification: node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs, 14 passed, 0 failed. The new test compares all twelve complete canonical rows to printed cells and source hashes, verifies feature forgery rejection, checks the four Heavy admission/static projections and eight blocked legacy admissions, and checks candidate Quick identity/cost authority. Existing 648 inventory rows, 385 prior equipment definitions and 58 weapon disposition records, prior consumable records and armor holds were compared and preserved. No shared runtime code, queue status, deployed configuration or acceptance disposition changed.

Next: consolidate existing loot/recipe planner profiles and classify remaining loot source obligations, using exact source rows and retained evidence. Actor/domain/ancestry source disposition remains open.

Accounting integration blocker: priority-accounting.mjs stops at "M.02 profile count drift: Heavy" because the historical superseded register pins the previous canonical occurrence counts. This is expected source coverage expansion, not a changed old acceptance status. The catalog tests and preservation check pass, but the accounting gate does not. NC0 owns both priority-accounting.mjs and PRIORITY_WORK_PACKAGES.md; no direct edits were made. Proposal: preserve the original register/transfer acceptance denominator and pinned baseline occurrence counts (Heavy 4, Quick 12, Reliable 9), validate the new source-import delta separately (each +4), and expose current catalog counts (8, 16, 13) without inheriting historical Closed evidence for added occurrences. Alternatively record an explicitly authorized register count amendment with original counts retained and independent NC qualification for all additions. Integration remains blocked until the coordinator reconciles and reruns accounting. The isolated checkpoint is suitable for review, not promotion.

## Ninth checkpoint: loot and recipe source disposition

Added 17 source-pinned loot definitions using existing owned-item and rest-recipe planners: eleven passive profiles (Premium Bedroll, Phoenix Feather, Reliquary of the Sightless Saint, Flickerfly Pendant, Timekeeper's Pendant, six trait relics), Corrector Sprite, Honing Relic, and the four printed recipes (Minor Stamina Potion, Minor Health Potion, Vial of Darksmoke, Mythic Dust). Candidate totals: 414 equipment identities, 436 descriptors; 27 of 120 printed loot identities now have descriptors, including the ten existing attachments. No inventory row or prior descriptor was changed.

The passive descriptors preserve nonstacking Phoenix Feather and Flickerfly Pendant effects, the one-carried-relic rule, the rest move entitlement, and the actual Risk It All versus scar-roll distinction. Corrector Sprite retains one use per short rest per source, including existing quantity semantics; Honing Relic retains exact owner-selected Experience. Recipes retain one downtime move, exact mundane ingredient aliases or one Stress cost, reusable recipe identity, output quantity one, and existing carried consumable capacity. The descriptor is not a new execution or ownership grant. Legacy item readers have varying category and import checks; full exact ownership/source enforcement, stacking and receipt compatibility are NC5/NC6 obligations.

Added equipment.lootDispositions: 105 original transferred loot requirements with exact item/source hashes, normalized printed requirement text, original IDs and preserved NC0 gaps; one owner-excluded Gloves of Alacrity record with exact house override hash and retained exclusion ID. Thirteen of the 105 transfer records overlap candidate descriptors (seven attachments, four recipes, Corrector Sprite and Honing Relic); 92 are qualification-only. Fourteen descriptor identities retain prior closed evidence. The remaining F/H classifications identify potentially fictional permissions requiring source qualification, not automatically successful world changes; H denotes outstanding unsupported or unqualified execution, not a claim that no generic primitive exists. Charging Quiver and Piercing Arrows remain open: the ammo exclusion alone does not authorize deleting their printed damage riders. Review source semantics and existing attack evidence before any implementation, without introducing ammunition tracking. No new runtime holds or acceptance closure.

Verification: node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs, 16 passed, 0 failed. New parameterized tests verify all 17 planner profiles, exact passive identities, nonstacking, relic add/remove and capacity, limited advantage options, selected Experience admission, exact recipe output and ingredient consumption, deterministic craft identity, Stress affordability, capacity and wrong recipe rejection. Exhaustive source disposition test verifies all 120 loot rows, 105 original transfer IDs and the retained exclusion. No production settlement or narrative qualification is implied. The historical weapon-count accounting blocker remains on NC1 and the reviewed NC0/NC5 HEAD 2ea9833b still contains the old equality check; no coordinator-owned edits were made.

Next: reconcile the remaining actor, domain and ancestry source inventory with the native-feature registry and NC transfer ledger, focusing first on exact retained actor operation/hold coverage and then the unrepresented PC feature families. Do not translate source text directly into arbitrary execution.

## Tenth checkpoint: adversary and environment source coverage

Reconciled every registered actor feature occurrence against its exact private JSON source, original definition hash, template hash, existing operation or hold, and current capability projection. Added a non-executing actorCoverage audit index to native-feature-holds.json; it references the existing canonical definitions rather than copying printed rules or redefining their operations. The index partitions all 157 occurrences across 57 templates (41 adversaries, 16 environments): 23 existing declarative operations (D/G), ten bounded specialized proofs (D/G candidates pending reuse review; no new E classification), 49 context-only features (F, no inferred mechanical settlement), 69 mechanical holds (H), five fiction-only holds (F/H), and one shared-attack Minion rule (D/G). The existing supported status count is 82, but only 33 of those report bounded native mechanics. Do not count context-only support as full execution. The existing executableNativeFeatures API returns all 82 supported descriptors; NC5/NC4 should retain explicit capability gating and check any consumer that interprets this result as full mechanical availability.

The 23 existing operation entries comprise six modifiers, two resource recoveries, four damage expressions, one damage-mark operation, four scene events, two ordinary arrivals, one countdown, two roll modifiers and one admission. Ten non-declarative bounded proofs remain for consumer/receipt review, not automatic retirement. Pale Court Thrall Minion (5), SRD p.94, is review-only for standalone dispatch but has shared attack overflow in pc-attack.js; the audit records that separate consumer without changing native_handler or implying registered parity.

Preserved all 16 actor-linked house-ruling source/version references, including historical HR03 and HR17 versions. Review versions do not confer execution. Four explicitly named actor transfer links retain M.03.16 Drag Down, M.03.17 Break the Line, M.03.18 No Appeal and M.07 Many Deaths with coordinator gaps. Many Deaths remains bounded to its existing HR01 v1 proof; full current causal Fear coverage is outstanding. The broad M.07 and M.08 requirements remain open; do not claim complete reaction, defense, or fixed-RNG coverage or absorb P0-02-N public depiction. The two non-actor Signal card ruling links remain for the PC/domain audit.

Verification: node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs, 17 passed, 0 failed. Added one parameterized exhaustive registry test validating all 157 source and template identities, partition membership, prior operation/hold hashes, private context authority, per-occurrence altered-source rejection, explicit Minion classification, ruling version/source hashes and transferred IDs. This tests exact source and capability boundaries, not all mechanical settlement or multi-owner audience delivery. No actor descriptor, handler, source template, ruling, existing hold or equipment definition changed. No acceptance closure. Existing historical weapon-count accounting blocker persists; NC0/NC5 HEAD 82c2b5b3 retains the previous equality check.

Next: audit PC domain, class/subclass, ancestry and community feature sources and current rule/receipt consumers, including Signal-Touched and Blackout ruling references. Preserve canonical source versions and distinguish card recall metadata from actual feature authority. NC5/NC6 retain runtime adoption and qualification.
