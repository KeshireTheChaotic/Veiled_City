# Veilkeeper 2 — Priority work packages

Baseline: 2026-11-25; current gameplay and provider/config checkpoints are recorded in the individual evidence rows and RESUME_HANDOFF.md. This is a finite tracking decomposition of the eight partial parent priorities in [PRIORITY_ITEMS.md](PRIORITY_ITEMS.md), not a new scope mandate, weighted project estimate or claim of full SRD parity. R0–R2 closed; R3–R8 remain open.

**Current scope:** Owner scope ruling 2026-12-06: Migration, legacy and backward compatibility, including all pre-release databases, saves, receipts, schema/manifest adoption and old-runtime parity, are out of scope and superseded because no live game has run. Start new campaigns on the current native schema. P2-04-D is terminal Superseded, not qualified. Preserve current-native persistence, authority, replay, rollback, fresh setup, source-backed mechanics and release qualification. See NC_CONTRACTS.md. Historical M rows remain unchanged; legacy clauses of transferred acceptance are excluded, not native source coverage.

The unfinished P0-02-M implementation queue is terminal **Superseded**. The [NC transfer ledger](NC_TRANSFER_LEDGER.json) preserves the original IDs and outstanding acceptance, including parity. Resume consolidation through [NC0](NC_CONTRACTS.md). Run `node bot/scripts/veilkeeper2/priority-accounting.mjs --runnable` for currently runnable NC package IDs.

Active package IDs use NC<lane>-<two-digit package number>. The four remaining open P-numbered packages were renamed in place on 2026-12-06. Their original IDs are historical aliases only, not additional tasks. Existing acceptance, parent accounting, dependencies, and authorization boundaries remain unchanged.

| Current ID | Historical ID | Owner | Scope |
|---|---|---|---|
| `NC4-01` | `P0-02-N` | NC4 | Shared/public reaction depiction |
| `NC5-01` | `P2-04-E` | NC5 | Native deployment topology and performance |
| `NC7-01` | `P2-04-F` | NC7 | Live native multiplayer qualification |
| `NC7-02` | `P2-04-G` | NC7 | Independent native release acceptance |

## Current accounting

| Parent | Closed scoped packages | In progress | Open | Superseded | Total |
|---|---:|---:|---:|---:|---:|
| P0-02 | 13 | 0 | 0 | 1 | 14 |
| P0-04 | 6 | 0 | 0 | 0 | 6 |
| P0-05 | 8 | 0 | 0 | 0 | 8 |
| P1-02 | 5 | 0 | 0 | 0 | 5 |
| P1-03 | 5 | 0 | 0 | 0 | 5 |
| P1-04 | 5 | 0 | 0 | 0 | 5 |
| P1-05 | 11 | 0 | 0 | 0 | 11 |
| P2-04 | 3 | 0 | 3 | 1 | 7 |
| **Total** | **56** | **0** | **3** | **2** | **61** |

Closed parent priorities without tracked child packages: P0-01, P0-03, P1-01, P2-01, P2-02, P2-03, P2-05. They are excluded from this package denominator. Parent gate count: 11 closed / 4 partial / 0 outstanding. Do not add parent and child totals or present either count as percent complete for the entire rebuild.

Closed = specifically named deliverable, committed evidence, scoped acceptance satisfied. For evidence-only packages, closure means the evaluation/artifact delivery happened, not that the model passed it. Open = acceptance still outstanding; may include partial groundwork. In progress = current selected package with unqualified edits. Superseded = retired from scheduling with outstanding requirements carried by a replacement phase. It never counts as closed. Each package has one primary parent; related work may be mentioned elsewhere as a dependency, not a second independent achievement. Counts describe packages, not effort or test count.

## P0-02 — Native rules and consequences

| Package | Status | Defined scope | Evidence or closure requirement |
|---|---|---|---|
| P0-02-A | Closed | Fiction-only completion and scoped GM Stress/overflow/death eligibility | db208d63 / b04a6909; R3_FICTION_CONSEQUENCE_REPORT.md; R3_IMPOSED_STRESS_REPORT.md |
| P0-02-B | Closed | Standard incoming defense, Armor, resolved-death closure and recovered-owner readiness | 91fd5396 / 3865b7a1; P0_02_05_DEATH_DEFENSE_PROGRESSION_REPORT.md; P0_02_RECOVERED_ACTION_READINESS_REPORT.md |
| P0-02-C | Closed | Standard attack condition expiry and owner-qualified ally proof | c4c03996 / 926f4477; P0_02_05_ATTACK_EXPIRY_REPORT.md; P0_02_04_PC_ALLY_CONTEXT_REPORT.md |
| P0-02-D | Closed | Supported post-roll group-reaction rule chain: cohort, paid trigger, owner dice, choice, effects, terminal/death ancestry | 8680d33c through 4537e1b8; P0_02_04_GROUP_REACTION_PLAN_REPORT.md; P0_02_04_05_GROUP_REACTION_DEATH_REPORT.md |
| P0-02-E | Closed | Owner-private group result/choice publication and nonlethal narration | 2babdaba / 63a5a872; P0_02_04_05_REACTION_DELIVERY_REPORT.md; P0_02_04_05_P1_05_REACTION_NARRATION_REPORT.md |
| P0-02-F | Closed | Owner-private no-roll movement and delivered until-cleared recovery, default adjudication | adbec96e / 782275ff / 85873698; P0_02_04_05_MOVEMENT_RECOVERY_REPORT.md; P0_02_04_05_P1_05_INTENT_ADJUDICATION_REPORT.md |
| P0-02-G | Closed | Current delivered owner condition status and expiry projection | 7e6cb2c5; P0_02_P1_05_CONDITION_STATE_REPORT.md; 12/12 deterministic |
| P0-02-H | Closed | Untargeted base-trait rolled movement/recovery plans, observed owner dice, intrinsic effect, shared controller, Stress closure | 14d88276; P0_02_04_05_OWNER_ACTION_ROLL_EXECUTION_REPORT.md; 29/29 affected; 6/6 controller; 3/3 existing feature-controller |
| P0-02-I | Closed | Default autonomous rolled intent selection, reviewed preparation, owner notice/command and post-roll GM/narration dispatch | ae666a9b; P0_02_I_OWNER_ACTION_RUNTIME_REPORT.md; 13/13 final, 6/6 feature compatibility; actual behavioral acceptance remains P1-05-F |
| P0-02-J | Closed | Rolled-action optional/contextual modifiers, Fear interruption, changed-stakes and group follow-up for generic actions | 965d90f5; P0_02_J_GENERIC_FEAR_GROUP_REPORT.md: generic Fear miss/hit/stale withdrawal/revocation and failure group reaction qualified, movement invalidates stale access; 19/19 final combined and 3 new Fear cases. 69a1fe72; P0_02_J_CONTEXTUAL_ODDS_REPORT.md: single no-cost situational Advantage/Disadvantage, entitled delivered GM evidence and stale odds rejection qualified (18/18 final). d8c0054c; P0_02_J_GENERIC_REPLACEMENT_REPORT.md: unchanged-fiction changed printed sheet odds atomically replaced through bounded immutable chain; 5/5 new and 7/7 compatibility. 9156cfa6; P0_02_J_PAID_EXPERIENCE_REPORT.md: one explicitly owner-selected, GM-approved sheet Experience and atomic one-Hope replacement qualified (9/9 combined, 3/3 final negative/paid). 1e6c9a2b; P0_02_J_CONTEXTUAL_CONTROLS_REPORT.md: owner clarification command-free ordinary play; initial GM-approved contextual Experience button including natural-language requests in original declaration qualified (7/7 final, 21/21 compatibility). 33ae9cb3; P0_02_J_CONVERSATIONAL_FOLLOWUP_REPORT.md: later natural-language single Experience request against existing delivered unpaid uninterrupted generic roll without prior offer; separate contextual button and exact delivery recovery qualified (9/9 final, 6/6 runtime and 14/14 notice/schema). 7a665610; P0_02_J_NATIVE_HELP_FOUNDATION_REPORT.md: native single-helper independent owner cost/d6 and immutable replacement qualified (13/13 final, 59/59 compatibility); foundation only. 67ca91cc; P0_02_J_CONTEXTUAL_HELP_REPORT.md: default helper-first exact-name conversational invitation, separate share/cost and recipient acceptance controls, private GM relevance, paid replacement, helper cost/die notice and exact recovery qualified (14 contextual + 13 rules + 7 intent/schema in 34/34 final, 25/25 compatibility). 95fe66f3; P0_02_J_ALTERNATIVE_EXPERIENCE_REPORT.md: one alternative to an initial Experience offer, either owner selection order, stale other control rejection and exact once-only payment qualified (2/2 final); paid Experience with situational Advantage and Disadvantage (2/2); contextual control/recovery compatibility 18/18 (overlaps focused evidence). 8a12f0d3; P0_02_J_EXPERIENCE_STACKING_REPORT.md: distinct individually paid Experiences accumulate with verified inherited receipts and fresh owner controls (9/9 affected, 51/51 compatibility). 4f664e63; P0_02_J_COMBINED_HELP_EXPERIENCE_REPORT.md: both modifier orders, preserved receipt ancestry, actual helper die, fresh controls, fault recovery and historical effect proof qualified (6/6 combined, 19/19 native Help/plans, 5/5 focused Experience). 52c55638/2bc50e98; P0_02_J_INTERRUPTED_REASSESSMENT_REPORT.md: changed fictional stakes after completed nonlethal Fear hit re-adjudicated with new owner Roll control (.10 closed). 7a1c9c36; P0_02_J_ACCESS_REACQUISITION_REPORT.md: GM reacquisition of stale directional access (.11 closed). b76960e2; P0_02_J_SUCCESS_GROUP_FOLLOWUP_REPORT.md: successful recovery group follow-up and Hope exclusion (.12 closed). ea49be22: owner result names the committed effect (also on group paths); paid modifier during pre-roll Fear hold proven refused end to end, so J.10 never meets paid modifiers. Package closed in scoped deterministic acceptance (all twelve subitems); actual-model behavior and parent-success prose on group paths remain P1-05/P1-01 quality items |
| P0-02-K | Closed | Lethal reaction narration (split 2026-12-01: shared depiction to P0-02-N; wider coverage to P0-02-M) | P0_02_K_LETHAL_REACTION_NARRATION_REPORT.md; brink narration before death controls, owner keeps the death move; citable committed effects; group reaction 33/33, roll narration 33/33 |
| NC4-01 | Closed | Shared/public reaction depiction from independently established PC-to-PC perception | Former P0-02-N. Native event sight, independently selected witnesses, exact audience delivery and recall. NC6 5ef01aaa, current 00a23cc3. See [scoped acceptance](NC_CONTRACTS.md#shared-reaction-acceptance). |
| P0-02-L | Closed | Blaze final-action execution and broader interrupted-action/death paths | P0_02_L_BLAZE_FINAL_ACTION_REPORT.md; Blaze lifecycle wired to the intent path (autonomous AI-GM approval, automatic Critical, death); 3/3 plus related suites; ChatGPT intent 4/4; group-reaction Blaze and NPC damage left to P0-02-M |
| P0-02-M | Superseded | Remaining SRD/house mechanics: movement, equipment/economy, downtime/advancement, PvP resolution and fixed-RNG parity; plus wider reaction/attack/defense/feature coverage moved from P0-02-K | RULE_PARITY_MATRIX.md; R3_IMPLEMENTATION_AUDIT.json (historical inventory); qualify missing families individually |

### P0-02-M acceptance subitems (not additional work packages)

A decomposition of the existing P0-02-M scope (remaining SRD/house rule families, including the wider reaction/attack/defense/feature coverage moved from P0-02-K). Close a subitem only on its scoped committed evidence.

| Subitem | Status | Defined scope | Evidence / remaining acceptance |
|---|---|---|---|
| P0-02-M.01 | Closed | Player weapon attacks on independent encounter NPCs: SRD attack roll, Proficiency damage, critical damage, thresholds and Minion defeat | P0_02_M01_PC_ATTACK_REPORT.md; 3/3 plus 90/90 regressions; ChatGPT 3/3 |
| P0-02-M.02 | Superseded | Weapon features, unarmed and thrown attacks, resistance/immunity, multi-target and Minion overflow | Shared settlement supports printed Minion overflow, Versatile, Extending, qualified throws, Ricochet, Quick, Bouncing, and Devastating. Rebounding uses owner review. Grouped discovery qualified 17 visible contacts with ordinary and paid attacks. Source-qualified Burning, Bonded, Recursive, Nonlethal and Poisonous now reuse shared damage/Stress settlement; Modern Equipment Paired bonuses reuse the secondary modifier. Focused combined tests 36/36. Pompous, Omnipresent and source-qualified Vulnerable attack odds reuse the same roll planner; grouped Bouncing regression repaired. Current content prints Pale Court Thrall Minion (5); requalified Backup Pistol Melee-only Paired. Other weapon features, wider option-count and final integration coverage remain. See P0_02_M_SOURCE_AND_REST_CHECKPOINT_20261203.md. See P0_02_M_REUSE_CHECKPOINT_20261203.md and P0_02_M02_SOURCE_DAMAGE_REPORT.md and earlier M.02 reports.  See HOUSE_RULE_NATIVE_RECONCILIATION_2026-12-03.md for revised-rule evidence and remaining work. Ammunition tracking (including Six Shot and Reloading) is excluded by owner direction; ordinary weapon attack resolution applies. See P0_02_M_DOWNTIME_AMMUNITION_CHECKPOINT_20261203.md. | Invigorating uses source-qualified successful attack recovery in shared action settlement; Painful uses shared compulsory success Stress, HP overflow and final-HP eligibility; deferred lethal Fear continuation remains. See P0_02_M_ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT_20261204.md. See P0_02_M_SUCCESS_STRESS_ADVANCEMENT_CHECKPOINT_20261204.md. Shared NPC/PC severity and Stress batch settlement now qualifies six additional peer weapon riders (seven fixed-face cases). See P0_02_M_LOOT_PEER_RIDERS_CHECKPOINT_20261204.md.  Inverted, Returning range, Otherworldly owner review, Dueling, and NPC-only Destructive/Disturbing attack riders qualified; 18/18 source tests and 4/4 final runtime requalification. Remaining group/choice/forced-movement features, equipment dependencies and mixed-target coverage: P0_02_M02_WEAPON_REVIEW_POSITIONAL_CHECKPOINT_20261204.md  Conditional Hope forced movement (Concussive/Grappling), temporary conditions (Grappling/Entangling), conditional Stress damage Proficiency (Follow-Up/Charged), corrected Minion reach and source-catalog guards qualified. 9/9 forced movement, 10/10 combined conditions/Proficiency, 70/70 regression. Remaining acceptance: P0_02_M02_CONDITIONAL_WEAPON_COSTS_CHECKPOINT_20261204.md  Greedy, Lifestealing and Draining qualified through existing wallet, private review and Stress settlement. 11/11 combined integration; remaining acceptance: P0_02_M02_GOLD_RECOVERY_CHECKPOINT_20261204.md  Equipped weapon attributes (nine features) and score-bearing weapon throws, Volleyed paid group damage qualified. 51/51 initial regression, 2/2 final throws, 3/3 Volleyed; remaining acceptance: P0_02_M02_EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT_20261204.md  Otherworldly peer type review, paid Proficiency/gold, Draining, paid temporary conditions and Lifestealing PvP suppression qualified. 3/3 typed peer, 6/6 paid peer, 46/46 damage regression. See P0_02_M02_PEER_WEAPON_RIDERS_CHECKPOINT_20261204.md  Incendiary NPC/self direct HP and equipped penalty, single peer paid attack modes and throws, typed Armor and Draining order qualified; mixed collateral and remaining feature gates open. See P0_02_M02_DIRECT_HP_PEER_ATTACK_CHECKPOINT_20261204.md  Granular acceptance and printed import, Versatile peer, NPC Eruptive qualification: P0_02_M02_PRINTED_IMPORT_CHECKPOINT_20261204.md.  Rebounding peer review and Rooted acquisition qualified; Persuasive source-bound paid trait Action Roll path implemented. See P0_02_M02_PAID_TRAIT_REVIEW_CHECKPOINT_20261204.md. Hot and Retractable reuse the existing narrative equipment receipt; 292/326 exact profiles equip-qualified. See P0_02_M02_NARRATIVE_WEAPONS_CHECKPOINT_20261204.md. Parry shares native incoming damage dice defense, both profiles NPC and single-peer qualified; 294/326 equip-qualified. See P0_02_M02_PARRY_CHECKPOINT_20261204.md. Breaching and Concealable share existing contextual field-roll authority; 296/326 equip-qualified. See P0_02_M02_CONTEXTUAL_WEAPONS_CHECKPOINT_20261204.md. Startling uses shared area relocation, independent GM-private geometry and affected-owner outcome delivery; 300/326 equip-qualified. See P0_02_M02_AREA_MOVEMENT_CLOSURE_CHECKPOINT_20261204.md. |
| P0-02-M.03 | Superseded | Remaining movement cases | Existing PC/NPC pre/post-action and recovery-dependent movement retained. Peer Hooked (including approach), peer pre/post-attack, actual PC Restrained recovery after Rime Scepter mitigation, Rooted, and Right of Way preflight qualified. Ordinary incidental Close travel and ordinary movement regression 3/3. Intent/schema 20/20. Post-forced voluntary hit/miss/prevention geometry, Right of Way full settlement/restart and existing Spellcast before/after travel across both outcomes qualified; intent/schema 21/21. Bundled Spellcast renewal, source-pinned Static Arc damage/forced movement and shared Minion overflow qualified (4/4 replacement, 8/8 domain, 1/1 overflow, 2/2 damage regression). Combined forced/voluntary Spellcast geometry qualified (5/5); No Appeal PC clearance reaction qualified (2/2) with remaining trigger-order cases. Granular acceptance tracked separately. No Appeal NPC clearance and Fear/group ordering qualified; Drag Down standalone post-hit lifecycle and dispatch qualified; remaining: interruption/bundled ordering and remaining footing recovery variants, Break the Line, immediate bundled No Appeal ordering and final qualification. See P0_02_M03_POST_HIT_REACTION_CHECKPOINT_20261204.md. See P0_02_M03_CLEARANCE_REACTION_ORDERING_CHECKPOINT_20261204.md. See P0_02_M03_ACCEPTANCE_REACTION_MOVEMENT_CHECKPOINT_20261204.md. See P0_02_M03_DOMAIN_FORCED_RENEWAL_CHECKPOINT_20261204.md. See P0_02_M03_POST_FORCED_SPELLCAST_CHECKPOINT_20261204.md. See P0_02_M03_PEER_AND_CONTEXT_MOVEMENT_CHECKPOINT_20261204.md, P0_02_M03_FORCED_AND_POST_ACTION_MOVEMENT_CHECKPOINT_20261204.md and P0_02_M03_CONDITIONAL_MOVEMENT_CHECKPOINT_20261204.md. |
| P0-02-M.04 | Superseded | Equipment, armor and economy (gold, consumables, loot) | Canonical inventory and resources support equipment, Armor, gold gifts and qualified consumables. Feast of Xuria and Godling’s Pomelo reuse combined recovery. 18 static SRD/Modern Equipment Armor profiles now reuse canonical trait/Evasion projection; private swap and restart qualified. Dynamic item effects and complete economy provenance remain. See P0_02_M_REUSE_CHECKPOINT_20261203.md and the M.04 reports.  See HOUSE_RULE_NATIVE_RECONCILIATION_2026-12-03.md for revised-rule evidence and remaining work. Ammunition tracking and reload costs are excluded by owner direction. See P0_02_M_DOWNTIME_AMMUNITION_CHECKPOINT_20261203.md. Warded and typed Armor now reuse static defense profiles. Self-Healing reuses rest settlement. Channeling reuses verified Spellcast terms, and Quiet reuses qualified movement roll terms. Major trait potions and Featherstep use canonical rest-timed attribute bonuses. See P0_02_M_RECALL_STATIC_ARMOR_CHECKPOINT_20261203.md. | Attuned uses existing Armor and owner-confirmed domain loadout receipts; Spiritguard uses exact equipped secondary reaction modifiers. See P0_02_M_ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT_20261204.md. Resilient/Last-Light and Lined reuse the existing incoming damage and owner defense controls; source-qualified, fixed-face, cost and restart tests passed. See P0_02_M_ARMOR_DEFENSE_CHECKPOINT_20261204.md. Premium Bedroll, Phoenix Feather, and all four Bulky Armor profiles now use existing rest, death and incoming damage settlement. See P0_02_M_LOOT_PEER_RIDERS_CHECKPOINT_20261204.md. Reliquary and Self-Sewing Thread reuse native death and consumable settlement; see P0_02_M04_REMAINING_CHECKPOINT_20261204.md.  Native purchase, sale, loot, gold award, paid service, six acquired trait relics and Painful Armor qualified; see P0_02_M04_ECONOMY_RELIC_ARMOR_CHECKPOINT_20261204.md.  Timekeeper, Stability and three feature-granting stones reuse native rest and inventory/combat families; see P0_02_M04_DOWNTIME_ATTACHMENTS_CHECKPOINT_20261204.md. Divine, Bloodthirsty, Enchanted, imported trait relic removal, Honing and printed crafting use native settlement; see P0_02_M04_ARMOR_RELIC_CRAFT_CHECKPOINT_20261204.md.  Sharp, all six trait gems, Magnificent capacity and Sweet Moss/Pipeweed reuse native settlement; see P0_02_M04_SHARP_GEMS_DYNAMIC_ARMOR_CHECKPOINT_20261204.md.  Airblade, Corrector Sprite and Absorbing qualified; all twelve modern field gear names support acquisition, not all activations. See P0_02_M04_LIMITED_EQUIPMENT_CHECKPOINT_20261204.md.  Detailed source register and stacked trait/coating effects plus Flickerfly reach: P0_02_M04_GRANULAR_STACKING_CHECKPOINT_20261204.md. Modern field gear .501–.512 closed in scoped native/fixture acceptance; see P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md. |
| P0-02-M.05 | Superseded | Downtime, rests and advancement | Native settlement and conversational private rest offers, confirmations, correction/refusal and owner-specific recovery now composed. SRD p. 53 Avoid Death wake on actual ally HP clearance or completed long rest. 17/17 rest tests; source/rest/equipment/parity regression 67/67. Free rest loadout and automatic long-rest project progress now use the same confirmed settlement. The short-rest limit now survives attendance changes in the campaign party. Mnemonic uses owner-confirmed recall and its existing receipts. Remaining: other refresh and effect expiry, other special recall/loadout exceptions, subclass/multiclass feature grants, absent/split-party advancement and standing full-marked HP eligibility. Discord execution deferred by user. See P0_02_M_SOURCE_AND_REST_CHECKPOINT_20261203.md. See P0_02_M_DOWNTIME_AMMUNITION_CHECKPOINT_20261203.md. Baseline paid and zero-cost domain recall now reuse the owned-card loadout receipt and owner equipment confirmation; 210 SRD metadata entries; current regression 81/81. See P0_02_M_RECALL_STATIC_ARMOR_CHECKPOINT_20261203.md. | Attuned capacity is enforced by rest and recall; equipment and required vault choice settle together. See P0_02_M_ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT_20261204.md. Shared advancement calculator now validates tier achievements, distinct selections and slot exclusions; ordinary native party settlement and private conversational milestone/selection controls now qualified (4/4 focused; 9/9 requalification). See P0_02_M_PARTY_ADVANCEMENT_CHECKPOINT_20261204.md. Premium Bedroll recovers Stress in completed downtime; interrupted-short and restart behavior qualified. See P0_02_M_LOOT_PEER_RIDERS_CHECKPOINT_20261204.md. Later GM interruption and rolled project progress reuse the existing rest and owner-roll settlement controllers; 29/29 combined and one additional ownership/interrupted-rest test passed. Quiet-scene delayed project roll resolution; synchronous rest interleaving remains unqualified. See P0_02_M_REST_INTERRUPTION_PROJECT_ROLL_CHECKPOINT_20261204.md. |
| P0-02-M.06 | Superseded | Native PvP resolution | Standard rules for PC-to-PC actions without bilateral consent, agreements or consent receipts; no player resource gain from PvP resolution. Reuse native attack, defense, action, reaction, damage, condition and death mechanics; verify owner choices, resource costs, audience scope, fixed-RNG and replay. Supersedes legacy bilateral PvP parity. Shared explicit PC-only range/contact authority, peer Evasion Action Roll, suppressed player gains and affected-owner damage settlement qualified with fixed dice, Armor, final HP and restart. Default PC-only conversational director, single-target intent, and private defender transport now reuse those paths; 23/23 director/intent/schema and 1/1 full runtime qualification. Opposed non-attack reactions, unsupported riders/defenses and broader continuation/parity remain. See P0_02_M_PEER_TRANSPORT_CHECKPOINT_20261204.md. See P0_02_M_PEER_COMBAT_CHECKPOINT_20261204.md. Mixed encounter missing peer pairs now reuse explicit GM range extension; six peer weapon riders share incoming settlement. Opposed non-attack reactions, simultaneous NPC/peer extension, remaining weapon/defense features and wider continuation remain. See P0_02_M_LOOT_PEER_RIDERS_CHECKPOINT_20261204.md. |
| P0-02-M.07 | Superseded | Wider reaction, defense and adversary/environment feature coverage | Native attack preflight, six additional standard attack profiles, conditional damage and Local Mesh through the runtime's private world reader. See P0_02_M07_STANDARD_ATTACK_REPORT.md and P0_02_M07_WORLD_DEFENSE_REPORT.md. Weapon target Vulnerable odds now reuse the condition evidence; requalified Pack Pressure and Stack Formation, shared source-pinned Horde damage for four profiles. Wraith Pack uses shared standard and Horde damage outside a resolved PC roll. Many Deaths on a causal Fear outcome and broader defenses, reactions and environmental mechanics remain. See P0_02_M_SOURCE_AND_REST_CHECKPOINT_20261203.md. See P0_02_M_REUSE_CHECKPOINT_20261203.md.  See HOUSE_RULE_NATIVE_RECONCILIATION_2026-12-03.md for revised-rule evidence and remaining work. SRD Warded, Physical and Magic use shared typed/flat incoming defenses; focused regression 23/23. See P0_02_M_RECALL_STATIC_ARMOR_CHECKPOINT_20261203.md. | Spiritguard qualifies supernatural influence reaction modifiers in existing source-qualified reaction contexts. See P0_02_M_ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT_20261204.md. Resilient/Last-Light and Lined reuse the existing incoming damage and owner defense controls; source-qualified, fixed-face, cost and restart tests passed. See P0_02_M_ARMOR_DEFENSE_CHECKPOINT_20261204.md. Bulky Severe-damage Stress and Phoenix Feather scar bonus reuse the existing resource/death transactions. Wider damage families and other effects remain. See P0_02_M_LOOT_PEER_RIDERS_CHECKPOINT_20261204.md. |
| P0-02-M.08 | Superseded | Fixed-RNG parity with the legacy rules | 13 arithmetic, five stored action and four saved incoming damage comparisons cover dice, thresholds, Hope, Fear, Stress, spotlight, Armor, resistance, immunity and final HP. Shared Horde half-marked HP arithmetic compared across all four source profiles. Wider defenses, reactions and later mechanics still need comparison. See P0_02_M08_FIXED_RNG_REPORT.md. | Invigorating fixed-dice success/miss and restart evidence added; full parity remains open. See P0_02_M_ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT_20261204.md. Seven fixed-face Painful scenarios and death ingress/replay checked; full comparative parity open. See P0_02_M_SUCCESS_STRESS_ADVANCEMENT_CHECKPOINT_20261204.md. Last-slot fixed-face and Lined cost/replay evidence added; full comparative parity remains open. See P0_02_M_ARMOR_DEFENSE_CHECKPOINT_20261204.md. Shared damage and source/store regression 50/50; additional seven fixed-face peer scenarios passed, but full comparative parity remains open. See P0_02_M_LOOT_PEER_RIDERS_CHECKPOINT_20261204.md. |

### P0-02-J acceptance subitems (not additional work packages)

These are a decomposition of the existing P0-02-J scope, not new requirements or additional package closures. The accounting utility reports them separately. Close a subitem only on its scoped committed evidence; the full P0-02-J package remains in progress until all applicable acceptance is satisfied.

| Subitem | Status | Defined scope | Evidence / remaining acceptance |
|---|---|---|---|
| P0-02-J.01 | Closed | Generic pre-roll Fear interruption: miss continuation, hit stale hold/withdrawal and revoked unspent reservation | 965d90f5; P0_02_J_GENERIC_FEAR_GROUP_REPORT.md |
| P0-02-J.02 | Closed | Generic failed-roll range-based group reaction selection/activation and successful intrinsic movement preservation | 965d90f5; P0_02_J_GENERIC_FEAR_GROUP_REPORT.md |
| P0-02-J.03 | Closed | Source-bound situational Advantage/Disadvantage and real d6 | 69a1fe72; P0_02_J_CONTEXTUAL_ODDS_REPORT.md |
| P0-02-J.04 | Closed | Changed printed odds without changed fiction; immutable replacement and owner re-choice | d8c0054c; P0_02_J_GENERIC_REPLACEMENT_REPORT.md |
| P0-02-J.05 | Closed | Single paid Experience, initial/later contextual choices and one alternative, including situational odds composition | 9156cfa6, 1e6c9a2b, 33ae9cb3, 95fe66f3; respective reports |
| P0-02-J.06 | Closed | Multiple distinct paid Experiences on the same roll, individually approved and paid, durable ancestry | 8a12f0d3; P0_02_J_EXPERIENCE_STACKING_REPORT.md; 9/9 affected and 51/51 compatibility; actual Gemma IQ3_M thinking relevance 4/4 synthetic classifier cases, not full GM acceptance |
| P0-02-J.07 | Closed | Single helper Help, independent two-owner consent, actual helper d6/cost, contextual transport/recovery | 7a665610, 67ca91cc; native foundation and contextual Help reports |
| P0-02-J.08 | Closed | Combine paid Experience(s) and allied Help on one roll | 4f664e63; P0_02_J_COMBINED_HELP_EXPERIENCE_REPORT.md; 6/6 combined, 19/19 native Help/plans, 5/5 focused Experience; scoped deterministic acceptance |
| P0-02-J.09 | Closed | Broader Help scope and applicable odds composition | cf4d56f1 multiple helpers (55/55); 448e0ab5 exact journaled provisional residual Disadvantage policy, pre-cost notice, owner choice, actual highest helper die minus actor Disadvantage and historical authority (37/37 distinct). P0_02_J_MULTIPLE_HELP_REPORT.md; P0_02_J_HELP_DISADVANTAGE_REPORT.md. Scoped deterministic acceptance |
| P0-02-J.10 | Closed | Changed fictional stakes following interruption | 52c55638, 2bc50e98; P0_02_J_INTERRUPTED_REASSESSMENT_REPORT.md: after a completed nonlethal Fear hit, Roll press triggers GM-private closed reassessment (continue with Difficulty 5-30/stakes, fresh_declaration, unresolved); atomic retirement and replacement changing only Difficulty/stakes with verified ancestry; new owner Roll control; invalid output holds; paid Experience/Help requires fresh declaration (guarded, no dedicated end-to-end test). 6/6 focused, 63/63 + 89/89 compatibility, schema 6/6; actual Gemma IQ3_M thinking structural pass (one call, 47.6s, Difficulty 14->18 observed), not behavioral acceptance |
| P0-02-J.11 | Closed | Fresh directional access following successful movement or changed fiction | 7a1c9c36; P0_02_J_ACCESS_REACQUISITION_REPORT.md: stale range-bound access heads offered to the GM's next private encounter adjudication with current band; available/unavailable recorded through existing access path, omission writes nothing; contacts untouched; director encounter options carry gmSourceAuthority for moved ranges. 3/3 new; compatibility 82/83 (pre-existing death-recovery fixture failure since fixed at 65fff1b9, 34/34). b9052ab8: closed encounter grammar, verified standard attack in GM context; actual Gemma IQ3_M with test-guild character: integrity checks pass, semantic 1/2 (retreat unavailable correct; approach omitted after failed post-roll narration), not behavioral acceptance |
| P0-02-J.12 | Closed | Broader successful group follow-up | b76960e2; P0_02_J_SUCCESS_GROUP_FOLLOWUP_REPORT.md: no product change needed; condition recovery success with Fear keeps access current and completes one source-owned group reaction through owner Reaction Roll, effect, terminal completion and replay without undoing the recovery; success with Hope has no GM move; movement success excluded by stale access (J.02/J.11). 2/2 deterministic; actual Gemma IQ3_M with test-guild character: integrity checks pass, GM chose fiction_only over offered group; post-roll narration exhausted 4096-token ceiling (P1-05) |


## P0-04 — Concurrent intentions

| Package | Status | Defined scope | Evidence or closure requirement |
|---|---|---|---|
| P0-04-A | Closed | Audience-scoped queued declarations and pending mechanical metadata, separated from delivered testimony | d9cbe1c9 / 2b8ebbee; P0_04_QUEUED_INTENTIONS_REPORT.md; P0_04_P1_04_05_PENDING_DECLARATION_REPORT.md |
| P0-04-B | Closed | Scoped multiplayer single-owner effects and shared-target stale odds protection | e39c29c3 / 926f4477; P0_02_04_MULTIPLAYER_CONSEQUENCES_REPORT.md; P0_02_04_PC_ALLY_CONTEXT_REPORT.md |
| P0-04-C | Closed | Independent owner-private reaction dependencies and terminal cohort settlement | 9598426e / 9187941a; P0_02_04_05_P1_04_05_REACTION_CONTEXT_REPORT.md; P0_02_04_05_P1_02_GROUP_RUNTIME_REPORT.md |
| P0-04-D | Closed | Native owner action guards, exact current intent, conflicting-action denial, scoped rolled binding and observed choice | 85873698 / 14d88276; P0_02_04_05_P1_05_INTENT_ADJUDICATION_REPORT.md; P0_02_04_05_OWNER_ACTION_ROLL_EXECUTION_REPORT.md |
| P0-04-E | Closed | Broader simultaneous action dependencies, optional reaction terms and unresolved opportunity arbitration | P0_04_EF_MULTI_OWNER_REPORT.md; fresh ChatGPT ladder (competing) and climb (dependent) scenes 8/8 turns, all checks; nothing settled early |
| P0-04-F | Closed | Audience-specific shared mechanical outcomes and response opportunities | P0_04_EF_MULTI_OWNER_REPORT.md; per-owner construction of shared outcomes; group reaction 33/33 and multiplayer lethal routing; no cross-owner leak in six ChatGPT party scenes; public depiction is P0-02-N |

## P0-05 — Durable failure recovery

| Package | Status | Defined scope | Evidence or closure requirement |
|---|---|---|---|
| P0-05-A | Closed | Private reconciliation, recorded dice/committed selection/unclaimed narration, known-response readback and diagnostics | 33174fe6 / a67ad389; P0_05_COMMITTED_ROLL_RECOVERY_REPORT.md; P0_05_OWNER_RECOVERY_READBACK_REPORT.md |
| P0-05-B | Closed | Supported incoming defense/Fear/Armor/death, explicit unrolled withdrawal, independent scene recovery | 91fd5396 / 5c83e5dd; P0_02_05_DEATH_DEFENSE_PROGRESSION_REPORT.md; P0_02_04_05_WITHDRAWAL_SCENE_RECOVERY_REPORT.md |
| P0-05-C | Closed | Revoked or changed announced attack and supported feature replacement, death ancestry | 30fd6151 / 298b924f / 4d1dd412; P0_02_04_05_STALE_ATTACK_RECOVERY_REPORT.md; P0_02_04_05_FEATURE_ROLL_REPLACEMENT_REPORT.md; P0_02_05_DEATH_LIFECYCLE_ANCESTRY_REPORT.md |
| P0-05-D | Closed | Accepted world registration and recorded NPC portrayal recovery | 18598f3d / 25416f3d; P0_05_P1_03_WORLD_REGISTRATION_RECOVERY_REPORT.md; P0_05_P1_02_PORTRAYAL_RECOVERY_REPORT.md |
| P0-05-E | Closed | Group reaction activation/dice/effect/terminal, private result/choice and parent/death continuation recovery | 40ecbe2c / 9598426e / 9187941a; P0_02_04_05_GROUP_REACTION_ACTIVATION_REPORT.md; P0_02_04_05_P1_02_GROUP_RUNTIME_REPORT.md |
| P0-05-F | Closed | Native no-roll rollback/replay, failed adjudication notice and scoped rolled recorded-dice/receipt replay | 85873698 / 14d88276; P0_02_04_05_P1_05_INTENT_ADJUDICATION_REPORT.md; P0_02_04_05_OWNER_ACTION_ROLL_EXECUTION_REPORT.md |
| P0-05-G | Closed | Ambiguous entropy/inference claims and missing delivery IDs; safe reconciliation, no blind retry | d84389f0; P0_05_G_AMBIGUOUS_RECOVERY_REPORT.md; atomic result/audit, exact known-response recovery and safe holds qualified with process exit, fault injection and restart regressions |
| P0-05-H | Closed | Remaining cross-store publication/memory repair, special death/mechanical prompt progression and historical perception | P0_05_H_CROSS_STORE_RECOVERY_REPORT.md; recovered publication records NPC speech without inferred listeners; Blaze resumes from any interrupted stage; speech/publication/portrayal 50/50, Blaze 4/4 |

## P1-02 — Autonomous NPC planning/execution

| Package | Status | Defined scope | Evidence or closure requirement |
|---|---|---|---|
| P1-02-A | Closed | NPC-owned motivations, private cognition and ordered opening Director | 9d08e190; P1_02_03_NPC_MOTIVATION_REPORT.md; 69/69 |
| P1-02-B | Closed | Audience-safe independent speech initiative with historical receipt recovery | 12c8f22e / 25416f3d; P1_02_NPC_PORTRAYAL_REPORT.md; P0_05_P1_02_PORTRAYAL_RECOVERY_REPORT.md |
| P1-02-C | Closed | Supported independent NPC post-roll group reaction selection and execution | 9187941a; P0_02_04_05_P1_02_GROUP_RUNTIME_REPORT.md; 104/104 broader suite |
| P1-02-D | Closed | Independent mechanical NPC plans outside a triggering PC roll | 0967a363; P1_02_D_NPC_SPOTLIGHT_REPORT.md; Fear-spent one-band movement and standard attack via spotlight anchor; 6/6 plus per-file regressions; actual Gemma valid run chose pass in both scenes |
| P1-02-E | Closed | Autonomous faction/world pressure, introductions, broader perception and response opportunities | P1_02_E_WORLD_PRESSURE_PERCEPTION_REPORT.md; P1_02_E_03_E_DOWNTIME_REPORT.md; P1_02_E_03_DE_NATIVE_CONTINUATION_REPORT.md. Authored pressure via delivered evidence, completed downtime and committed Fear; later independent introductions, owned goals and witnessed-event Director response. Isolated pressure 8/8 within 71/71; no invented objective/week records. |

## P1-03 — Invention and weighted persistence

| Package | Status | Defined scope | Evidence or closure requirement |
|---|---|---|---|
| P1-03-A | Closed | R2 weighted recall, protected canon and source-bound history substrate | R2_PHASE_REPORT.md; 577 distinct checks at R2 closure; not autonomous promotion |
| P1-03-B | Closed | Scene-opening provisional identities and protected identity registration, including recovery | 633be267 / 18598f3d; R3_WORLD_NPC_REGISTRATION_REPORT.md; P0_05_P1_03_WORLD_REGISTRATION_RECOVERY_REPORT.md |
| P1-03-C | Closed | NPC-owned motivations and stale available contact refresh | 9d08e190 / 3865b7a1; P1_02_03_NPC_MOTIVATION_REPORT.md; P0_02_RECOVERED_ACTION_READINESS_REPORT.md |
| P1-03-D | Closed | In-turn invention, dynamic identity/actor lifecycle, range/access and withdrawal/reacquisition | P1_03_DYNAMIC_LIFECYCLE_REPORT.md; P1_02_E_03_DE_NATIVE_CONTINUATION_REPORT.md. Exact delivered ordinary/combat withdrawal and fresh re-entry, range generations, directional targeting; isolated broad and focused runtime acceptance. |
| P1-03-E | Closed | Autonomous weighted promotion of provisional fiction, correction/retraction and unstructured identity coverage | P1_03_E_CAUSAL_PERSISTENCE_REPORT.md; P1_02_E_03_E_DOWNTIME_REPORT.md; P1_02_E_03_DE_NATIVE_CONTINUATION_REPORT.md. All five existing weights, receipt-backed fictional clock, direct encounter/ordinary examination/attributed inquiry, historical alias revisions, private prose reservations, identity-only promotion. Isolated broad and focused runtime acceptance; no fuzzy automatic merge. |

## P1-04 — Spotlight and response windows

| Package | Status | Defined scope | Evidence or closure requirement |
|---|---|---|---|
| P1-04-A | Closed | Durable scoped addressed-turn history and private pending-action context | 8c9a77ef; P0_04_P1_04_SPOTLIGHT_CONTEXT_REPORT.md |
| P1-04-B | Closed | Queued attribution, advisory duplicate-invitation avoidance, current speaker context and pending declaration separation | 64aa205b / 83f7f132 / 2b8ebbee; P0_04_P1_04_QUEUED_RESPONSE_REPORT.md; P1_04_05_SPEAKER_AGENCY_REPORT.md; P0_04_P1_04_05_PENDING_DECLARATION_REPORT.md |
| P1-04-C | Closed | Owner-private reaction dependency status and audience-entitled chronological recall evidence | 9598426e; P0_02_04_05_P1_04_05_REACTION_CONTEXT_REPORT.md; deterministic only |
| P1-04-D | Closed | Fiction-first response-window and unresolved-opportunity selection, including interjections | P1_04_DE_RESPONSE_WINDOW_REPORT.md; ChatGPT testing backend sluice and tram 8/8 turns, no early answering; Gemma pacing 4/4 with NPC-question timeouts recorded |
| P1-04-E | Closed | Independent multi-owner spotlight behavioral qualification across fairness, urgency and dependencies | P1_04_DE_RESPONSE_WINDOW_REPORT.md; fresh bridge (urgency, dependency) and archive (NPC question with queued PC question) 8/8 turns on ChatGPT testing backend |

## P1-05 — Narrative quality and inference

| Package | Status | Defined scope | Evidence or closure requirement |
|---|---|---|---|
| P1-05-A | Closed | Actual local baseline and targeted development evaluation, with archived artifacts and limitations | 0b5cdcd8; P1_04_05_LOCAL_MODEL_QUALIFICATION_REPORT.md; 28 cases; completion of evaluation, not blanket acceptance |
| P1-05-B | Closed | Structured material boundary and phrase-matching removal | 86f243c3 / 40c9096d; PHRASE_MATCHING_REPORT.md; deterministic boundary only; model omissions remain |
| P1-05-C | Closed | Scoped actual local no-roll movement scenario | 85873698 / 6f5bdf88; P0_02_04_05_P1_05_INTENT_ADJUDICATION_REPORT.md; 3/3 turns, 24/24 integrity, six calls; repeated scenario only |
| P1-05-D | Closed | Explicit capped Gemini comparative adapter and local primary restoration | 7ca63bb8 / e6210830; GEMINI_PROVIDER_REPORT.md; final 13/13 provider regressions; not production acceptance |
| P1-05-E | Closed | Comparative Flash-Lite executed development/holdout/tram/sluice/movement evidence retained | 2d9a8f59; GEMINI_FLASH_LITE_QUALIFICATION.md; 28 attempts/27 of 34 planned turns; completed evidence capture only |
| P1-05-F | Closed | Reliable structured decisions/material claims, agency/speaker attribution and grounded recovery/expiry | 7ec612eb; P1_05_FGH_ACTUAL_CHATGPT_QUALIFICATION_REPORT.md; actual reviewer 9/9, Difficulty 10 Agility jump and native Critical 15/15 runtime checks, 3/3 calibration; actual Fear outcome pair 10/10 each. Prior deterministic qualification retained. Scoped synthetic acceptance on owner-selected backend. |
| P1-05-G | Closed | Fresh unseen multi-turn NPC, post-roll, multiplayer, recall, privacy and creative-quality acceptance | 7ec612eb; P1_05_FGH_ACTUAL_CHATGPT_QUALIFICATION_REPORT.md; ladder, climb, market 12/12 narrative turns, 9/9 checks per scenario; manual semantic review, NPC motivation, agency and continuity; actual post-roll Fear pair. Scoped synthetic acceptance. |
| P1-05-H | Closed | Live-turn latency/deadline and responsiveness acceptance | 7ec612eb; P1_05_FGH_ACTUAL_CHATGPT_QUALIFICATION_REPORT.md; actual ChatGPT native serialized two-owner market fixture, full event-to-drain upper bound 1.953-5.194s, all four within 120s; synthetic Discord transport, not network/deployment acceptance. |
| P1-05-I | Closed | Owner-approved default Qwen 128K configuration and routine qualification alignment | QWEN_DEFAULT_PROFILE_REPORT.md; 18 distinct provider/schema checks, real 128K smoke; not behavioral acceptance |
| P1-05-J | Closed | Owner-authorized seven-candidate GGUF shortlist acquisition, transport and actual synthetic GM comparison | SHORTLIST_QUALIFICATION_REPORT.md; 7/7 initial and repair evaluations, 10/10 native multiplayer fixtures, 40 turns/41 calls, 87/90 structural checks, owner-approved finalist disposition and 76.18 GiB cleanup; not behavioral acceptance |
| P1-05-K | Closed | Owner-approved temporary Gemma IQ3_M native thinking testing default and qualification alignment | GEMMA_DEFAULT_TEST_PROFILE_REPORT.md; three focused runtime checks and qualification-settings assertion; existing actual Gemma benchmark retained, not full behavioral acceptance |

## P2-04 — Deployment and migration

| Package | Status | Defined scope | Evidence or closure requirement |
|---|---|---|---|
| P2-04-A | Closed | Verified manifest-bound local resume, per-directory and shared local guild lease | R7_RUNTIME_RESUME_REPORT.md; R7_GUILD_RUNTIME_LEASE_REPORT.md; scoped local only |
| P2-04-B | Closed | Verified offline snapshot/restore and populated synthetic native replay | R7_RUNTIME_SNAPSHOTS_REPORT.md; R2_PHASE_REPORT.md; not full legacy gameplay migration |
| P2-04-C | Closed | Bounded authorized test-guild REST audience/command-schema verification | R7_REST_AUDIENCE_LIVE_REPORT.md; R2_PHASE_REPORT.md; not live gameplay |
| P2-04-D | Superseded | Legacy database/save migration, schema/manifest adoption and backward compatibility | Owner scope ruling 2026-12-06 (NC_CONTRACTS.md); no live campaign exists; no conversion or backward-compatible adoption required; historical evidence only, not qualified |
| NC5-01 | Open | Global native guild ownership, native host isolation, configured provider reachability and performance | [Native host](DEFAULT_RUNTIME.md) only. Astra Web 02 demonstrated reachability, publication timing and clean shutdown. Three focused offline cases passed for duplicate launch, failed preflight and resume after exit before gameplay. A separate ordinary draw interruption test passed with no redraw on reopen. Retain credential and data protection, guild exclusion, restart, interrupted recovery, rollback and sustained performance checks. Docker remains out of scope. Formerly P2-04-E |
| NC7-01 | Open | Live native command/setup/private multiplayer/late arrival/voice qualification | [Shared roll evidence and live hold](LIVE_QUALIFICATION_RUNBOOK.md#current-release-hold). Keshire completed synthetic setup and the owner roll in #gm-log. Both existing guild command additions remain journaled pending guarded restoration. Preserve individual command and permission checks. Any new live operation requires fresh authority and a named release. Offline late attendance preserved an ordinary roll and private follow-up. Owner re-entry left the original notice unusable. Live multiplayer, late arrival and voice remain open. Current native behavior only. Formerly P2-04-F |
| NC7-02 | Open | Independent fresh-native release acceptance and separately authorized deployment | R8 remains open; no legacy cutover, migration or backward compatibility gate; no production permission inferred; formerly P2-04-G |

## Maintenance and closure discipline

- Select a finite package ID before implementation. Keep the scope and its acceptance test explicit; close only when committed evidence supports the named scope.
- Update this table, its derived counts, parent summary and handoff at every checkpoint. Run `node bot/scripts/veilkeeper2/priority-accounting.mjs --write`, then run it without `--write` for a zero-drift check. Nested subitem IDs document progress inside a work package and are excluded from parent/package totals. Report packages closed since the last checkpoint and remaining package IDs, not only parent totals.
- If new requirements are discovered, add a new stable ID with rationale and update the denominator explicitly. Never silently widen a closed package to absorb unrelated work or mark an unevidenced package closed to improve the count.
- Keep individual regression and actual-inference results in immutable reports. Do not aggregate overlapping tests or turn a failed/partial evaluation into behavioral acceptance. Preserve deterministic / actual model / live qualification distinctions.
- A parent closes only when its packages and original parent acceptance are satisfied; R-phase closure and release remain separate. Uncommitted changes and pending tests do not close packages.
- Current next: inference testing switched to ChatGPT via Codex CLI sign-in (owner direction 2026-12-01). P1-04-D/E closed on ChatGPT evidence. P1-02-D closed at 0967a363 (NPC spotlight movement and standard attack outside a PC roll). Next P1-04-D/E. Still pending: confirm 80062109 (post-roll narration cites committed receipt; repairs without thinking) with the J.11 actual harness once long-context GPU throughput is normal (2026-12-01 runs invalid at 5-7 tok/s); then P1-02-D (independently initiated NPC mechanics), P1-04-D/E. P0-02-J closed at ea49be22; P0-02-J.01–.12 closed in scoped deterministic acceptance; the encompassing P0-02-J remains in progress; P1-05-F (actual structured decision/agency/recovery; historical Qwen first-call timeout and partial isolated reviewer result; actual Gemma testing now the temporary default) remains in progress; P0-02-I closed at ae666a9b; P0-05-G closed at d84389f0; then P1-02-D (independently initiated NPC mechanics), P1-04-D/E (response windows), P1-03-D/E (invention and promotion), and remaining packages. Dependency-driven sequencing may change without changing scope.

## Audit provenance

The former register began at 8b95bcf0 with 7 closed / 6 partial / 2 outstanding; subsequent work moved P1-04/P1-05 to partial and appended many completed scopes to the same eight broad rows. At caf765ea the register remained 7 closed / 8 partial. The old register is preserved in Git and all source reports remain intact. This baseline makes previously completed work visible; it is not 35 newly completed packages in this documentation-only commit. Phase tracker and provider statements are synchronized to the committed evidence above. No tests rerun for the original documentation-only reconciliation. Subsequent ae666a9b closes P0-02-I on committed deterministic evidence; three package closures since the baseline (P0-02-I, P0-05-G, newly added owner-approved P1-05-I; denominator expanded 57 to 58); P1-05-F remains unqualified.


### P0-02-M.03 movement acceptance items

Each row is a distinct acceptance capability, not a test count. Closed means previously qualified at the recorded deterministic level; the final cross-family regression/model gate remains separate. The nested denominator is not added to the package totals.

| Item | Status | Acceptance capability | Evidence / remaining gate |
|---|---|---|---|
| P0-02-M.03.01 | Closed | Standalone PC movement and range validation | NPC_MOVEMENT_REPORT; MOVEMENT_SCHEMA_EVIDENCE |
| P0-02-M.03.02 | Closed | Standalone NPC movement and multiple tracked observers | NPC_MOVEMENT_REPORT; MULTI_OBSERVER_EVIDENCE; WIDE_MOVEMENT_EVIDENCE |
| P0-02-M.03.03 | Closed | PC Close movement before/after weapon attacks | BUNDLED_MOVEMENT_REPORT |
| P0-02-M.03.04 | Closed | NPC Close approach/reposition with standard attack | BUNDLED_MOVEMENT_REPORT |
| P0-02-M.03.05 | Closed | PC recovery-dependent and incidental Close movement | CONDITIONAL_MOVEMENT_CHECKPOINT; PEER_AND_CONTEXT_MOVEMENT_CHECKPOINT |
| P0-02-M.03.06 | Closed | NPC movement after attack, including miss/defense | FORCED_AND_POST_ACTION_MOVEMENT_CHECKPOINT |
| P0-02-M.03.07 | Closed | NPC temporary Restrained clearance and movement | FORCED_AND_POST_ACTION_MOVEMENT_CHECKPOINT |
| P0-02-M.03.08 | Closed | PC forced weapon movement, complete pairs and Predatory Grace | FORCED_AND_POST_ACTION_MOVEMENT_CHECKPOINT |
| P0-02-M.03.09 | Closed | Peer attack approach/after movement and forced weapon relocation | PEER_AND_CONTEXT_MOVEMENT_CHECKPOINT |
| P0-02-M.03.10 | Closed | Actual PC Restrained clearance after damage mitigation | PEER_AND_CONTEXT_MOVEMENT_CHECKPOINT |
| P0-02-M.03.11 | Closed | Rooted and Right of Way contextual immunity | PEER_AND_CONTEXT_MOVEMENT_CHECKPOINT; POST_FORCED_SPELLCAST_CHECKPOINT |
| P0-02-M.03.12 | Closed | Voluntary weapon movement after forced hit/miss/prevention | POST_FORCED_SPELLCAST_CHECKPOINT |
| P0-02-M.03.13 | Closed | Ordinary Spellcast bundled movement and exact roll renewal | POST_FORCED_SPELLCAST_CHECKPOINT; DOMAIN_FORCED_RENEWAL_CHECKPOINT |
| P0-02-M.03.14 | Closed | Source-owned domain forced movement, damage and Minion overflow | DOMAIN_FORCED_RENEWAL_CHECKPOINT |
| P0-02-M.03.15 | Closed | Combined voluntary and forced Spellcast geometry | 5/5 deterministic branch/restart cases; final cross-family runtime gate M.03.19 remains |
| P0-02-M.03.16 | Superseded | Post-hit reaction forced movement (Drag Down) | Native standalone incoming hit, additional Fear, owner reaction, failure/success/critical movement/condition and automatic dispatch plus no-roll footing recovery qualified; interruption/bundled ordering, remaining recovery variants and wider qualification remain |
| P0-02-M.03.17 | Superseded | Stress-funded forced attack and ally choice (Break the Line) | Printed attack, push and independent affected-owner choice |
| P0-02-M.03.18 | Superseded | Condition-clearance-triggered movement (No Appeal) | PC no-roll/Hope/Fear and NPC clearance, Fear/group ordering, negative cases and restart qualified; immediate bundled clearance/travel ordering remains; see P0_02_M03_CLEARANCE_REACTION_ORDERING_CHECKPOINT_20261204.md |
| P0-02-M.03.19 | Superseded | Final movement regression and actual-model runtime qualification | Current shared code, synthetic actual-model qualification; no live deployment implied |

**Movement acceptance: 15/19 closed (78.9%); 0 in progress; 0 open; 4 superseded.**


## P0-02-M.02 granular acceptance

Each distinct printed weapon feature is tracked once, not once per tier or item. Closed means the named feature mechanic has scoped implementation and qualifying evidence; cross-feature/cross-target acceptance is separately tracked below. In progress means a known implemented subset but a named gap. Open means no qualified mechanic. Excluded items are owner-directed campaign overrides, not completed work. Shared gates do not inflate the parent or package denominator. Source inventory: 326 weapon profiles, 90 distinct catalog features; Six Shot explicitly excluded by house rule. IDs are permanent after initial assignment. Future features append new IDs.

| Item | Status | Feature or acceptance gate | Source | Catalog profiles | Evidence / remaining gate |
|---|---|---|---|---:|---|
| P0-02-M.02.01 | Superseded | Accelerator | SRD 61 | 1 | Reuse native movement and duration/owner resource paths |
| P0-02-M.02.02 | Closed | Aimed | SRD 57, 59, 62, 65; Modern Equipment house rules | 5 | CONDITIONAL_WEAPON_COSTS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.03 | Closed | Authorized Load | Modern Equipment house rules; SRD 52 | 1 | AUTHORIZED_LOAD_CHECKPOINT: exact owner long-rest material election, atomic rest inventory, NPC/peer attack receipt and narration, reviewed storage, acquisition, actual-model intent and rest proposal qualified; no ammunition ledger |
| P0-02-M.02.04 | Closed | Barrier | SRD 66, 67, 68, 69 | 4 | EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT |
| P0-02-M.02.05 | Superseded | Bolstering | SRD 61 | 1 | Reuse critical or success resource settlement, range and affected-owner delivery |
| P0-02-M.02.06 | Closed | Bonded | SRD 66 | 1 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.07 | Superseded | Bouncing | SRD 62, 64, 65 | 3 | BOUNCING_REPORT; QUICK_REPORT; RICOCHET_REPORT; EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT; mixed cohorts gate remains |
| P0-02-M.02.08 | Superseded | Braced | SRD 61 | 1 | Reuse incoming damage/reaction/Armor choice with actual source timing |
| P0-02-M.02.09 | Closed | Brave | SRD 61 | 1 | EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT |
| P0-02-M.02.10 | Closed | Breaching | Modern Equipment house rules; SRD 49 | 1 | CONTEXTUAL_WEAPONS_CHECKPOINT: exact carried Fire Axe, GM-qualified mundane barrier, native owner-confirmed Advantage, no attack modifier or cost |
| P0-02-M.02.11 | Closed | Brutal | SRD 58, 60, 61 | 3 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.12 | Closed | Burning | SRD 60 | 1 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.13 | Superseded | Catalytic | SRD 63 | 1 | Reuse critical or success resource settlement, range and affected-owner delivery |
| P0-02-M.02.14 | Closed | Charged | SRD 68 | 1 | CONDITIONAL_WEAPON_COSTS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.15 | Superseded | Cold Iron | Modern Equipment house rules | 1 | Reuse world-backed contextual findings, conditional dice and compulsory Stress |
| P0-02-M.02.16 | Closed | Concealable | Modern Equipment house rules; SRD 49 | 1 | CONTEXTUAL_WEAPONS_CHECKPOINT: exact carried Compact Pistol, GM-qualified routine search, native owner-confirmed Advantage, no attack modifier or cost |
| P0-02-M.02.17 | Closed | Concussive | SRD 62, 63 | 2 | CONDITIONAL_WEAPON_COSTS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.18 | Superseded | Consecrated | Modern Equipment house rules | 1 | Reuse critical or success resource settlement, range and affected-owner delivery |
| P0-02-M.02.19 | Closed | Cumbersome | SRD 56, 58, 61, 63 | 9 | EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT |
| P0-02-M.02.20 | Closed | Deadly | SRD 58 | 2 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.21 | Superseded | Deflecting | SRD 67, 68, 72 | 2 | DEFLECTING_CHECKPOINT: shared source-qualified pre-attack Armor cost and total/available score Evasion modifier; both NPC profiles qualified; peer pre-entropy choice, compound source choices and voluntary Armor-mark riders remain |
| P0-02-M.02.22 | Superseded | Destructive | SRD 63, 64 | 2 | WEAPON_REVIEW_POSITIONAL_CHECKPOINT; NPC area only; mixed hostile cohort qualification remains |
| P0-02-M.02.23 | Closed | Devastating | SRD 61, 64 | 2 | CONDITIONAL_WEAPON_COSTS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.24 | Superseded | Disruptive | Modern Equipment house rules; SRD 50, 93 | 1 | DISRUPTIVE_CHECKPOINT: exact packaged Signal/spirit taxonomy, actual Severe damage, compulsory Stress/overflow, source and acquisition qualified, actual-model intent/narration; peer negative integration and world-established classifications outside pinned profiles remain |
| P0-02-M.02.25 | Superseded | Disturbing | SRD 65 | 1 | WEAPON_REVIEW_POSITIONAL_CHECKPOINT; NPC area only; mixed hostile cohort qualification remains |
| P0-02-M.02.26 | Closed | Double Duty | SRD 67 | 2 | EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT |
| P0-02-M.02.27 | Superseded | Doubled Up | SRD 69 | 2 | Reuse primary damage and secondary target selection; preserve distinct source timing |
| P0-02-M.02.28 | Closed | Draining | SRD 68 | 1 | ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT; SUCCESS_STRESS_ADVANCEMENT_CHECKPOINT; GOLD_RECOVERY_CHECKPOINT; PEER_WEAPON_RIDERS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.29 | Closed | Dueling | SRD 61 | 1 | WEAPON_REVIEW_POSITIONAL_CHECKPOINT |
| P0-02-M.02.30 | Closed | Entangling | SRD 67 | 1 | CONDITIONAL_WEAPON_COSTS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.31 | Superseded | Eruptive | SRD 60 | 1 | PRINTED_IMPORT_CHECKPOINT; NPC-only reaction damage and owner-roll replay qualified; peer/mixed reactions and optional GM Experience remain |
| P0-02-M.02.32 | Closed | Ethereal | SRD 50, 65 | 1 | ETHEREAL_CHECKPOINT: existing voluntary equipment Stress payment, exact scene-epoch manifestation, NPC and peer attacks, import/export guard and actual-model positive/negative; ordinary weapon throw disposition remains separately held |
| P0-02-M.02.33 | Closed | Extending | SRD 64 | 1 | WEAPON_REVIEW_POSITIONAL_CHECKPOINT |
| P0-02-M.02.34 | Closed | Focused | SRD 66, 67, 68, 69 | 4 | SECONDARY_SLOT_REPORT; ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT |
| P0-02-M.02.35 | Closed | Follow-Up | SRD 66, 67, 68, 69 | 4 | CONDITIONAL_WEAPON_COSTS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.36 | Superseded | Formal | Modern Equipment house rules | 1 | Exact accepted duel context, target-specific Evasion; no PvP consent gate |
| P0-02-M.02.37 | Closed | Freezing | SRD 62 | 1 | CONDITIONAL_WEAPON_COSTS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.38 | Closed | Grappling | SRD 64 | 1 | CONDITIONAL_WEAPON_COSTS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.39 | Closed | Greedy | SRD 65 | 1 | ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT; SUCCESS_STRESS_ADVANCEMENT_CHECKPOINT; GOLD_RECOVERY_CHECKPOINT; PEER_WEAPON_RIDERS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.40 | Closed | Heavy | SRD 56, 57, 60, 63 | 4 | EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT |
| P0-02-M.02.41 | Closed | Hooked | SRD 66, 67, 68, 69; Modern Equipment house rules | 5 | CONDITIONAL_WEAPON_COSTS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.42 | Closed | Hot | SRD 65 | 1 | NARRATIVE_WEAPONS_CHECKPOINT; ordinary attack and source-bound narrative use |
| P0-02-M.02.43 | Superseded | Incendiary | SRD 64 | 1 | DIRECT_HP_PEER_ATTACK_CHECKPOINT; NPC and self marks qualified; other-owner collateral remains |
| P0-02-M.02.44 | Closed | Inverted | SRD 69 | 1 | WEAPON_REVIEW_POSITIONAL_CHECKPOINT |
| P0-02-M.02.45 | Closed | Invigorating | SRD 60 | 2 | ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT; SUCCESS_STRESS_ADVANCEMENT_CHECKPOINT; GOLD_RECOVERY_CHECKPOINT; PEER_WEAPON_RIDERS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.46 | Closed | Lifestealing | SRD 65 | 1 | ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT; SUCCESS_STRESS_ADVANCEMENT_CHECKPOINT; GOLD_RECOVERY_CHECKPOINT; PEER_WEAPON_RIDERS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.47 | Superseded | Locked On | SRD 69 | 1 | Reuse native next-action feature duration, target binding and automatic-success settlement |
| P0-02-M.02.48 | Superseded | Long | SRD 64 | 1 | Requires exact directional cohort; reuse shared target group roll and complete geometry |
| P0-02-M.02.49 | Superseded | Magnetic | SRD 66 | 1 | Requires source-triggered area reaction/forced movement or standalone cost and complete pairs |
| P0-02-M.02.50 | Closed | Massive | SRD 56, 57, 60, 63 | 4 | EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT |
| P0-02-M.02.51 | Closed | Nonlethal | SRD 67; Modern Equipment house rules | 2 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.52 | Superseded | Null | Modern Equipment house rules | 1 | Reuse revealed feature suppression, duration, owner cost and current intent authority |
| P0-02-M.02.53 | Closed | Omnipresent | SRD 59 | 1 | WEAPON_REVIEW_POSITIONAL_CHECKPOINT |
| P0-02-M.02.54 | Closed | Otherworldly | SRD 56, 59, 62, 64; Modern Equipment house rules | 5 | ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT; SUCCESS_STRESS_ADVANCEMENT_CHECKPOINT; GOLD_RECOVERY_CHECKPOINT; PEER_WEAPON_RIDERS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.55 | Closed | Padded | SRD 66, 67, 68, 69 | 4 | EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT |
| P0-02-M.02.56 | Closed | Painful | SRD 65 | 1 | ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT; SUCCESS_STRESS_ADVANCEMENT_CHECKPOINT; GOLD_RECOVERY_CHECKPOINT; PEER_WEAPON_RIDERS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.57 | Closed | Paired | SRD 66, 67, 68, 69; Modern Equipment house rules | 14 | SECONDARY_SLOT_REPORT; ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT |
| P0-02-M.02.58 | Closed | Parry | SRD 50, 58, 67, 92 | 2 | PARRY_CHECKPOINT: NPC and single-peer damage dice, private affected-owner review, Armor ordering, durable entropy, replay and exact acquisition qualified; mixed cohort gate .97 remains |
| P0-02-M.02.59 | Superseded | Persuasive | SRD 60 | 1 | PAID_TRAIT_REVIEW_CHECKPOINT: exact equipped source, pre-roll Stress, +2 Presence; NPC/peer attacks and ordinary owner Action Rolls; separate Spellcast/Reaction Roll and combined-mode support outstanding |
| P0-02-M.02.60 | Closed | Piercing | SRD 56, 58, 61, 62, 63 | 6 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.61 | Closed | Poisonous | SRD 69 | 1 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.62 | Closed | Pompous | SRD 59 | 1 | WEAPON_REVIEW_POSITIONAL_CHECKPOINT |
| P0-02-M.02.63 | Closed | Powerful | SRD 57, 58, 59, 60, 61, 62, 65; Modern Equipment house rules | 10 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.64 | Superseded | Predictive | Modern Equipment house rules | 1 | Reuse revealed feature suppression, duration, owner cost and current intent authority |
| P0-02-M.02.65 | Closed | Protective | SRD 59, 61, 66, 67, 68, 69; Modern Equipment house rules | 11 | EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT |
| P0-02-M.02.66 | Superseded | Quick | SRD 56, 57, 58, 60, 61, 63, 64 | 12 | BOUNCING_REPORT; QUICK_REPORT; RICOCHET_REPORT; EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT; mixed cohorts gate remains |
| P0-02-M.02.67 | Closed | Rebounding | SRD 61 | 1 | REBOUNDING_REPORT; PAID_TRAIT_REVIEW_CHECKPOINT: NPC and peer private keep/reroll, returned weapon, no PvP gains, restart and no duplicate dice |
| P0-02-M.02.68 | Closed | Recursive | SRD 69 | 1 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.69 | Closed | Reliable | SRD 56, 57, 58, 60, 63, 64, 65 | 9 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.70 | Excluded | Reloading | SRD 57, 58, 59, 61, 62, 64, 65, 66 | 9 | Veiled City MODERN_EQUIPMENT.md ammunition override |
| P0-02-M.02.71 | Closed | Retractable | SRD 58, 61 | 2 | NARRATIVE_WEAPONS_CHECKPOINT; both profiles, exact owner confirmation |
| P0-02-M.02.72 | Closed | Returning | SRD 57, 59, 62, 65, 67 | 5 | SPECIAL_THROW_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.73 | Superseded | Ricochet | SRD 57, 59, 62, 65 | 4 | BOUNCING_REPORT; QUICK_REPORT; RICOCHET_REPORT; EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT; mixed cohorts gate remains |
| P0-02-M.02.74 | Superseded | Ritual Precision | Modern Equipment house rules | 1 | Source-qualified contextual rolls: ritual setup, mundane barrier, routine search |
| P0-02-M.02.75 | Closed | Rooted | Modern Equipment house rules | 1 | M.03.11 Rooted context immunity; PEER_AND_CONTEXT_MOVEMENT_CHECKPOINT |
| P0-02-M.02.76 | Closed | Scary | SRD 58, 59 | 3 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.77 | Superseded | Scattershot | Modern Equipment house rules | 1 | Requires exact directional cohort; reuse shared target group roll and complete geometry |
| P0-02-M.02.78 | Closed | Serrated | SRD 64, 65 | 2 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.79 | Closed | Sharpwing | SRD 61 | 1 | WEAPON_REPORT; SOURCE_DAMAGE_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.80 | Superseded | Sheltering | SRD 69 | 1 | Reuse incoming damage/reaction/Armor choice with actual source timing |
| P0-02-M.02.81 | Superseded | Silvered | Modern Equipment house rules | 1 | Reuse world-backed contextual findings, conditional dice and compulsory Stress |
| P0-02-M.02.82 | Closed | Spiritguard | Modern Equipment house rules | 1 | SECONDARY_SLOT_REPORT; ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT |
| P0-02-M.02.83 | Closed | Startling | SRD 50, 51, 66-69, 92 | 4 | AREA_MOVEMENT_CLOSURE_CHECKPOINT: source-qualified standalone cost, complete atomic pair settlement, private GM geometry, mixed cohorts, prevention, affected-owner delivery and all four acquisition profiles qualified |
| P0-02-M.02.84 | Closed | Stockpiled | SRD 58, 66, 67, 68, 69 | 5 | SPECIAL_THROW_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.85 | Superseded | Targeted | SRD 68 | 1 | Reuse native next-action feature duration, target binding and automatic-success settlement |
| P0-02-M.02.86 | Superseded | Timebending | SRD 66 | 1 | Reuse owner post-roll review with prequalified target set |
| P0-02-M.02.87 | Closed | Trusty | SRD 68 | 1 | SECONDARY_SLOT_REPORT; ATTUNED_SPIRITGUARD_RECOVERY_CHECKPOINT |
| P0-02-M.02.88 | Closed | Venomous | SRD 65 | 1 | CONDITIONAL_WEAPON_COSTS_CHECKPOINT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.89 | Closed | Versatile | SRD 56, 57, 58, 59, 61, 62, 63, 65, 68 | 17 | VERSATILE_REPORT; PRINTED_IMPORT_CHECKPOINT; all 17 source profiles, corrected Gunblade damage types, NPC and single-peer alternate modes qualified |
| P0-02-M.02.90 | Superseded | Volleyed | SRD 60 | 1 | BOUNCING_REPORT; QUICK_REPORT; RICOCHET_REPORT; EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT; mixed cohorts gate remains |
| P0-02-M.02.91 | Excluded | Six Shot | Modern Equipment house rules | 0 | Veiled City MODERN_EQUIPMENT.md ammunition override |
| P0-02-M.02.92 | Closed | Base weapon/unarmed attack and typed mitigation | Shared acceptance | - | WEAPON_REPORT; source damage and incoming regression |
| P0-02-M.02.93 | Closed | Ordinary throw disposition and same-scene recovery | Shared acceptance | - | ORDINARY_THROW_REPORT; DIRECT_HP_PEER_ATTACK_CHECKPOINT |
| P0-02-M.02.94 | Closed | Minion overflow on sourced passive | Shared acceptance | - | MINION_OVERFLOW_REPORT; SOURCE_DAMAGE_REPORT |
| P0-02-M.02.95 | Closed | Populated attack discovery | Shared acceptance | - | POPULATED_ATTACK_REPORT (17 visible targets) |
| P0-02-M.02.96 | Closed | Printed attack source/attachment/equipped profile reconciliation | Shared acceptance | - | PRINTED_IMPORT_CHECKPOINT; SHARED_EXECUTION_GATES_CHECKPOINT; SHARED_SOURCE_AND_PEER_DEATH_CHECKPOINT: all 326 source profiles, 303 equip-qualified, 23 held under separate feature gates; native acquisition/attachment/equip and combined attached attack/replay |
| P0-02-M.02.97 | Superseded | Mixed PC/NPC and PC-to-PC group attacks | Shared acceptance | - | DIRECT_HP_PEER_ATTACK_CHECKPOINT; preserve no gains, separate affected-owner defenses and death; SHARED_EXECUTION_GATES_CHECKPOINT: compulsory area cohort cannot omit non-allied PCs; SHARED_SOURCE_AND_PEER_DEATH_CHECKPOINT: single-peer lethal Fear completion verified |
| P0-02-M.02.98 | Superseded | Independent optional post-hit elections | Shared acceptance | - | INDEPENDENT_POST_HIT_COST_CHECKPOINT; ORDERED_POST_HIT_REVIEWS_CHECKPOINT: no-cost optional relocation with bundled travel; independent damage type + one cost through ordered private review slots; 10 focused integration regressions. POST_HIT_AFFORDABILITY_ALTERNATIVES_CHECKPOINT: actual outcome affordability and exclusive Grappling branches (NPC/peer); 12 distinct focused tests. INDEPENDENT_PAYMENT_COMPOSITION_CHECKPOINT: independently elect Hope/Stress hit costs (Impact Gauntlet + Hatchet), 7 NPC + 4 peer + 1 burden tests. SHARED_RESOURCE_AND_RECOVERY_CHECKPOINT: aggregate independent Hope costs and fixed recovery before optional election; focused NPC/peer regressions. BUNDLED_HIT_ELECTION_INFERENCE_CHECKPOINT: non-relocation optional hit costs qualify at actual attack position with bundled approach/retreat; 12/12 deterministic and actual-model 7/7 synthetic intent. Compound pre-roll costs, free relocation, forced relocation/travel and broader geometry remain |
| P0-02-M.02.99 | Superseded | Lethal Fear continuation and terminal lifecycle | Shared acceptance | - | Native death workflow; SHARED_SOURCE_AND_PEER_DEATH_CHECKPOINT: native GM consequence waits for peer death resolution; RECOVERED_DEATH_CONTINUATION_CHECKPOINT: native GM settlement after exact critical/allocated Risk It All recovery qualified; deferred Discord dispatch, terminal/unconscious and collateral remain |
| P0-02-M.02.100 | Superseded | Final weapon comparative, actual-model and integration qualification | Shared acceptance | - | Focused deterministic and actual-model evidence: AUTHORIZED_LOAD_CHECKPOINT and weapon-features-chatgpt-2026-12-05T00-40-01-665Z (4/4 native intent; 1/1 actual rest selection). ETHEREAL_CHECKPOINT: 2/2 actual-model conjuration and unmanifested attack; BUNDLED_HIT_ELECTION_INFERENCE_CHECKPOINT: GPT-6.2-sol actual intent 7/7, 50/50 checks (stationary compound costs, inquiry, recovery, exclusive Grappling, approach/retreat). DISRUPTIVE_CHECKPOINT: actual native intent and post-roll narration passed after correcting the general unknown-identity instruction; one earlier inference hold recorded. Broader comparative/actual-model qualification remains; live Discord deferred by owner |

**Weapon feature acceptance: 59/89 closed (66.3%); 0 in progress; 0 open; 30 superseded; 2 excluded.**

**Weapon shared gates: 5/9 closed (55.6%); 0 in progress; 0 open; 4 superseded.**

**M.02 detailed acceptance: 64/98 closed (65.3%); 0 in progress; 0 open; 34 superseded; 2 excluded.**

## P0-02-M.04 granular acceptance

Each printed profile or item is one source-coverage gate, not an instruction to create a separate handler. Closed = individual printed effect qualified; In progress = specific reusable mechanism or partial qualification, not full closure; Open = missing or unqualified effect; Excluded = owner-directed House Rule supersedes the mechanic. Shared gates are counted separately. Repeated tier profiles count as profiles, not distinct algorithms. No credit for catalog acquisition alone. Ordinary fiction is not a new mechanic: qualify the existing GM narrative/knowledge authority and ownership where needed. No overlapping test counts as acceptance. IDs use fixed category ranges; preserve IDs if source changes.

**Equipment source coverage: 161/333 closed (48.3%); 0 in progress; 0 open; 172 superseded; 1 excluded.**

**Equipment shared gates: 8/13 closed (61.5%); 0 in progress; 0 open; 5 superseded.**

**M.04 detailed acceptance: 169/346 closed (48.8%); 0 in progress; 0 open; 177 superseded; 1 excluded.**

| Acceptance ID | Status | Category | Printed profile or gate | Source | Evidence or remaining work |
|---|---|---|---|---|---|
| P0-02-M.04.001 | Closed | Armor | Reinforced Streetwear | Modern Equipment House Rules | Static Armor equipment/attribute qualification; M.04 Armor report and reuse checkpoint |
| P0-02-M.04.002 | Closed | Armor | Concealable Vest | Modern Equipment House Rules | Static Armor equipment/attribute qualification; M.04 Armor report and reuse checkpoint |
| P0-02-M.04.003 | Closed | Armor | Tactical Vest | Modern Equipment House Rules | Static Armor equipment/attribute qualification; M.04 Armor report and reuse checkpoint |
| P0-02-M.04.004 | Superseded | Armor | Warded Coat | Modern Equipment House Rules | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.005 | Closed | Armor | Professional Body Armor | Modern Equipment House Rules | Static Armor equipment/attribute qualification; M.04 Armor report and reuse checkpoint |
| P0-02-M.04.006 | Closed | Armor | Riot Armor | Modern Equipment House Rules | Static Armor equipment/attribute qualification; M.04 Armor report and reuse checkpoint |
| P0-02-M.04.007 | Closed | Armor | Veilweave Coat | Modern Equipment House Rules | Recall/static Armor checkpoint |
| P0-02-M.04.008 | Closed | Armor | Sigil-Lined Vest | Modern Equipment House Rules | Recall/static Armor checkpoint |
| P0-02-M.04.009 | Closed | Armor | Lantern Response Armor | Modern Equipment House Rules | Resilient/Last-Light: Armor defense checkpoint |
| P0-02-M.04.010 | Closed | Armor | Court Aegis Suit | Modern Equipment House Rules | Static Armor equipment/attribute qualification; M.04 Armor report and reuse checkpoint |
| P0-02-M.04.011 | Superseded | Armor | Ghostglass Coat | Modern Equipment House Rules | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.012 | Closed | Armor | Consensus Harness | Modern Equipment House Rules | Static Armor equipment/attribute qualification; M.04 Armor report and reuse checkpoint |
| P0-02-M.04.013 | Closed | Armor | Covenant Mantle | Modern Equipment House Rules | Typed/Warded/Fortified native defense tests |
| P0-02-M.04.014 | Closed | Armor | Mage Robes | SRD p. 72 | Enchanted: Armor/relic/craft checkpoint |
| P0-02-M.04.015 | Closed | Armor | Gambeson Armor | SRD p. 72 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.016 | Closed | Armor | Brigandine Armor | SRD p. 72 | Lined: Armor defense checkpoint |
| P0-02-M.04.017 | Closed | Armor | Leather Armor | SRD p. 72 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.018 | Closed | Armor | Scale Mail Armor | SRD p. 72 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.019 | Closed | Armor | Chainmail Armor | SRD p. 72 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.020 | Closed | Armor | Banded Armor | SRD p. 72 | Bulky: loot/peer riders checkpoint |
| P0-02-M.04.021 | Closed | Armor | Full Plate Armor | SRD p. 72 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.022 | Closed | Armor | Improved Mage Robes | SRD p. 72 | Enchanted: Armor/relic/craft checkpoint |
| P0-02-M.04.023 | Closed | Armor | Improved Gambeson Armor | SRD p. 72 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.024 | Closed | Armor | Improved Brigandine Armor | SRD p. 72 | Lined: Armor defense checkpoint |
| P0-02-M.04.025 | Closed | Armor | Improved Leather Armor | SRD p. 72 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.026 | Closed | Armor | Improved Scale Mail Armor | SRD p. 72 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.027 | Closed | Armor | Improved Chainmail Armor | SRD p. 72 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.028 | Closed | Armor | Improved Banded Armor | SRD p. 72 | Bulky: loot/peer riders checkpoint |
| P0-02-M.04.029 | Closed | Armor | Improved Full Plate Armor | SRD p. 72 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.030 | Closed | Armor | Enchanter's Robes | SRD p. 72 | Mnemonic: recall/static Armor checkpoint |
| P0-02-M.04.031 | Superseded | Armor | Hawkguard's Mantle | SRD p. 72 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.032 | Closed | Armor | Spidersilk Tunic | SRD p. 72 | Existing movement authority and equipped +1 Evasion; source, stow, owner move and restart qualification |
| P0-02-M.04.033 | Closed | Armor | Stormthread Habit | SRD p. 73 | Armor/relic/craft, dynamic Armor, limited equipment checkpoints |
| P0-02-M.04.034 | Closed | Armor | Elundrian Chain Armor | SRD p. 73 | Typed/Warded/Fortified native defense tests |
| P0-02-M.04.035 | Closed | Armor | Harrowbone Armor | SRD p. 73 | Resilient/Last-Light: Armor defense checkpoint |
| P0-02-M.04.036 | Closed | Armor | Irontree Breastplate Armor | SRD p. 73 | Reinforced: Armor profile/threshold tests |
| P0-02-M.04.037 | Superseded | Armor | Runetan Floating Armor | SRD p. 73 | Shifting private NPC pre-roll defense qualified; peer pre-entropy defense and special attack paths pending |
| P0-02-M.04.038 | Closed | Armor | Tyris Soft Armor | SRD p. 73 | Recall/static Armor checkpoint |
| P0-02-M.04.039 | Closed | Armor | Wyrdwood Splint Armor | SRD p. 73 | Shared Far action and Spellcast travel, Restrained immunity, peer damage, owner settlement and restart qualified |
| P0-02-M.04.040 | Superseded | Armor | Rosewild Armor | SRD p. 73 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.041 | Closed | Armor | Trollhide Cuirass | SRD p. 73 | Self-Healing: rest settlement tests |
| P0-02-M.04.042 | Superseded | Armor | Gilded Sunplate | SRD p. 73 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.043 | Closed | Armor | Advanced Mage Robes | SRD p. 73 | Enchanted: Armor/relic/craft checkpoint |
| P0-02-M.04.044 | Closed | Armor | Advanced Gambeson Armor | SRD p. 73 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.045 | Closed | Armor | Advanced Brigandine Armor | SRD p. 73 | Lined: Armor defense checkpoint |
| P0-02-M.04.046 | Closed | Armor | Advanced Leather Armor | SRD p. 73 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.047 | Closed | Armor | Advanced Scale Mail Armor | SRD p. 73 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.048 | Closed | Armor | Advanced Chainmail Armor | SRD p. 73 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.049 | Closed | Armor | Advanced Banded Armor | SRD p. 73 | Bulky: loot/peer riders checkpoint |
| P0-02-M.04.050 | Closed | Armor | Advanced Full Plate Armor | SRD p. 73 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.051 | Closed | Armor | Granminster's Finery | SRD p. 73 | Armor/relic/craft, dynamic Armor, limited equipment checkpoints |
| P0-02-M.04.052 | Closed | Armor | Spiked Plate Armor | SRD p. 73 | Sharp single-target and mixed group damage/critical/restart regressions; Sharp checkpoint |
| P0-02-M.04.053 | Closed | Armor | Astral Raiment | SRD p. 73 | Stellar qualified at current native Spellcast boundary; shared voluntary pre-roll costs, exact owner notice/choice and entropy, success/miss/critical/replay and acquisition; see P0_02_M04_PAID_SPELLCAST_CHECKPOINT_20261204.md |
| P0-02-M.04.054 | Closed | Armor | Bellamoi Fine Armor | SRD p. 73 | Static Armor equipment/attribute qualification; M.04 Armor report and reuse checkpoint |
| P0-02-M.04.055 | Superseded | Armor | Cloverweave Cloak | SRD p. 73 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.056 | Superseded | Armor | Dragonscale Armor | SRD p. 73 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.057 | Closed | Armor | Skywarden's Lamellar | SRD p. 73 | Static Armor equipment/attribute qualification; M.04 Armor report and reuse checkpoint |
| P0-02-M.04.058 | Closed | Armor | Bloodstone Plate Armor | SRD p. 73 | Armor/relic/craft, dynamic Armor, limited equipment checkpoints |
| P0-02-M.04.059 | Superseded | Armor | Deep-Forged Coral Armor | SRD p. 73 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.060 | Closed | Armor | Bladefare Armor | SRD p. 73 | Typed/Warded/Fortified native defense tests |
| P0-02-M.04.061 | Closed | Armor | Monett's Cloak | SRD p. 73 | Typed/Warded/Fortified native defense tests |
| P0-02-M.04.062 | Superseded | Armor | Runes of Fortification | SRD p. 73 | Incoming and nonlethal voluntary pre-attack marks qualified, including Stress overflow and Vulnerable; final-HP payment death interruption and peer pre-entropy defense remain; see P0_02_M04_VOLUNTARY_ARMOR_MARK_CHECKPOINT_20261204.md |
| P0-02-M.04.063 | Closed | Armor | Legendary Mage Robes | SRD p. 74 | Enchanted: Armor/relic/craft checkpoint |
| P0-02-M.04.064 | Closed | Armor | Legendary Gambeson Armor | SRD p. 74 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.065 | Closed | Armor | Legendary Brigandine Armor | SRD p. 74 | Lined: Armor defense checkpoint |
| P0-02-M.04.066 | Closed | Armor | Legendary Leather Armor | SRD p. 74 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.067 | Closed | Armor | Legendary Scale Mail Armor | SRD p. 74 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.068 | Closed | Armor | Legendary Chainmail Armor | SRD p. 74 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.069 | Closed | Armor | Legendary Banded Armor | SRD p. 74 | Bulky: loot/peer riders checkpoint |
| P0-02-M.04.070 | Closed | Armor | Legendary Full Plate Armor | SRD p. 74 | Armor equipment report; canonical equipped attribute projection |
| P0-02-M.04.071 | Closed | Armor | Full Fortified Armor | SRD p. 74 | Typed/Warded/Fortified native defense tests |
| P0-02-M.04.072 | Closed | Armor | Channeling Armor | SRD p. 74 | Recall/static Armor checkpoint |
| P0-02-M.04.073 | Superseded | Armor | Darkweave Shroud | SRD p. 74 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.074 | Closed | Armor | Emberwoven Armor | SRD p. 74 | Source-qualified Melee adversary attack Stress trigger, hit/miss/overflow/replay, atomic rollback and catalog qualification; Burning checkpoint |
| P0-02-M.04.075 | Closed | Armor | Godbound Laminar | SRD p. 74 | Divine qualified across current incoming and voluntary Armor marks, cap, and PvP gain suppression; see P0_02_M04_VOLUNTARY_ARMOR_MARK_CHECKPOINT_20261204.md |
| P0-02-M.04.076 | Superseded | Armor | Veritas Opal Armor | SRD p. 74 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.077 | Superseded | Armor | Circle-Forged Dreadplate | SRD p. 74 | Accursed NPC/peer retaliation, recovery/Fear continuation, rollback, acquisition, independent Deflecting payment and compound already-final-HP qualified; terminal/unconscious world continuation and additional attack routes remain; see P0_02_M04_COMPOUND_FINAL_HP_CHECKPOINT_20261204.md |
| P0-02-M.04.078 | Closed | Armor | Rune-Forged Exosuit | SRD p. 74 | Attuned: loadout and Armor checkpoint |
| P0-02-M.04.079 | Superseded | Armor | Dunamis Silkchain | SRD p. 74 | Timeslowing private NPC pre-roll defense qualified; peer pre-entropy defense and special attack paths pending |
| P0-02-M.04.080 | Closed | Armor | Hallowed Heroplate | SRD p. 74 | Blessed: existing private death choice, paid Hope Die bonus, long-rest activation ledger, recovery/replay; 138/138 regression |
| P0-02-M.04.081 | Superseded | Armor | Resonant Harness | SRD p. 74 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.082 | Closed | Armor | Savior Chainmail | SRD p. 74 | Static Armor equipment/attribute qualification; M.04 Armor report and reuse checkpoint |
| P0-02-M.04.101 | Closed | Loot | Premium Bedroll | SRD p. 75 | Loot/peer riders checkpoint; native rest/death evidence |
| P0-02-M.04.102 | Superseded | Loot | Piper Whistle | SRD p. 75 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.103 | Superseded | Loot | Charging Quiver | SRD p. 75 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.104 | Superseded | Loot | Alistair's Torch | SRD p. 75 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.105 | Superseded | Loot | Speaking Orbs | SRD p. 75 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.106 | Superseded | Loot | Manacles | SRD p. 75 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.107 | Superseded | Loot | Arcane Cloak | SRD p. 75 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.108 | Superseded | Loot | Woven Net | SRD p. 75 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.109 | Superseded | Loot | Fire Jar | SRD p. 75 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.110 | Superseded | Loot | Suspended Rod | SRD p. 75 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.111 | Superseded | Loot | Glamour Stone | SRD p. 75 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.112 | Superseded | Loot | Empty Chest | SRD p. 75 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.113 | Superseded | Loot | Companion Case | SRD p. 75 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.114 | Superseded | Loot | Piercing Arrows | SRD p. 75 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.115 | Closed | Loot | Valorstone | SRD p. 75 | Downtime/attachments checkpoint; actual damage and private attachment tests |
| P0-02-M.04.116 | Superseded | Loot | Skeleton Key | SRD p. 75 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.117 | Superseded | Loot | Arcane Prism | SRD p. 75 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.118 | Superseded | Loot | Minor Stamina Potion Recipe | SRD p. 75 | Crafting/rest checkpoint: recipes qualify; remaining guaranteed-recovery preflight and conversational qualification |
| P0-02-M.04.119 | Superseded | Loot | Minor Health Potion Recipe | SRD p. 76 | Crafting/rest checkpoint: recipes qualify; remaining guaranteed-recovery preflight and conversational qualification |
| P0-02-M.04.120 | Superseded | Loot | Homing Compasses | SRD p. 76 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.121 | Superseded | Loot | Corrector Sprite | SRD p. 76 | Limited equipment checkpoint: native roll and discovery qualify; private conversational combination qualification remains |
| P0-02-M.04.122 | Superseded | Loot | Gecko Gloves | SRD p. 76 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.123 | Superseded | Loot | Lorekeeper | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.124 | Superseded | Loot | Vial of Darksmoke Recipe | SRD p. 76 | Crafting/rest checkpoint: recipes qualify; remaining guaranteed-recovery preflight and conversational qualification |
| P0-02-M.04.125 | Closed | Loot | Bloodstone | SRD p. 76 | Downtime/attachments checkpoint; actual damage and private attachment tests |
| P0-02-M.04.126 | Closed | Loot | Greatstone | SRD p. 76 | Downtime/attachments checkpoint; actual damage and private attachment tests |
| P0-02-M.04.127 | Superseded | Loot | Glider | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.128 | Superseded | Loot | Ring of Silence | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.129 | Superseded | Loot | Calming Pendant | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.130 | Superseded | Loot | Dual Flask | SRD p. 76 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.131 | Superseded | Loot | Bag of Ficklesand | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.132 | Superseded | Loot | Ring of Resistance | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.133 | Closed | Loot | Phoenix Feather | SRD p. 76 | Loot/peer riders checkpoint; native rest/death evidence |
| P0-02-M.04.134 | Superseded | Loot | Box of Many Goods | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.135 | Superseded | Loot | Airblade Charm | SRD p. 76 | Limited equipment checkpoint: native roll and discovery qualify; private conversational combination qualification remains |
| P0-02-M.04.136 | Superseded | Loot | Portal Seed | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.137 | Superseded | Loot | Paragon's Chain | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.138 | Superseded | Loot | Elusive Amulet | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.139 | Superseded | Loot | Hopekeeper Locket | SRD p. 76 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.140 | Superseded | Loot | Infinite Bag | SRD p. 76 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.141 | Closed | Loot | Stride Relic | SRD p. 76 | Economy/relic and Armor/relic checkpoints; imported/current projection |
| P0-02-M.04.142 | Closed | Loot | Bolster Relic | SRD p. 76 | Economy/relic and Armor/relic checkpoints; imported/current projection |
| P0-02-M.04.143 | Closed | Loot | Control Relic | SRD p. 76 | Economy/relic and Armor/relic checkpoints; imported/current projection |
| P0-02-M.04.144 | Closed | Loot | Attune Relic | SRD p. 76 | Economy/relic and Armor/relic checkpoints; imported/current projection |
| P0-02-M.04.145 | Closed | Loot | Charm Relic | SRD p. 77 | Economy/relic and Armor/relic checkpoints; imported/current projection |
| P0-02-M.04.146 | Closed | Loot | Enlighten Relic | SRD p. 77 | Economy/relic and Armor/relic checkpoints; imported/current projection |
| P0-02-M.04.147 | Superseded | Loot | Honing Relic | SRD p. 77 | Owner selection and sale qualified; advancement-created Experience source needs qualification |
| P0-02-M.04.148 | Closed | Loot | Flickerfly Pendant | SRD p. 77 | Existing carried source and reach calculator; passive-reach private attack and Minion reach tests |
| P0-02-M.04.149 | Superseded | Loot | Lakestrider Boots | SRD p. 77 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.150 | Superseded | Loot | Clay Companion | SRD p. 77 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.151 | Superseded | Loot | Mythic Dust Recipe | SRD p. 77 | Crafting/rest checkpoint: recipes qualify; remaining guaranteed-recovery preflight and conversational qualification |
| P0-02-M.04.152 | Superseded | Loot | Shard of Memory | SRD p. 77 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.153 | Superseded | Loot | Gem of Alacrity | SRD p. 77 | Sharp/gems checkpoint: attachment/selected trait qualify; conversational integration pending |
| P0-02-M.04.154 | Superseded | Loot | Gem of Might | SRD p. 77 | Sharp/gems checkpoint: attachment/selected trait qualify; conversational integration pending |
| P0-02-M.04.155 | Superseded | Loot | Gem of Precision | SRD p. 77 | Sharp/gems checkpoint: attachment/selected trait qualify; conversational integration pending |
| P0-02-M.04.156 | Superseded | Loot | Gem of Insight | SRD p. 77 | Sharp/gems checkpoint: attachment/selected trait qualify; conversational integration pending |
| P0-02-M.04.157 | Superseded | Loot | Gem of Audacity | SRD p. 77 | Sharp/gems checkpoint: attachment/selected trait qualify; conversational integration pending |
| P0-02-M.04.158 | Superseded | Loot | Gem of Sagacity | SRD p. 77 | Sharp/gems checkpoint: attachment/selected trait qualify; conversational integration pending |
| P0-02-M.04.159 | Superseded | Loot | Ring of Unbreakable Resolve | SRD p. 77 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.160 | Superseded | Loot | Belt of Unity | SRD p. 77 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.161 | Superseded | Loot | Caltrops | SRD p. 77 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.162 | Superseded | Loot | Grapnel | SRD p. 77 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.163 | Superseded | Loot | Ball Bearings | SRD p. 77 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.164 | Superseded | Loot | Box of Dragon Dust | SRD p. 77 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.165 | Superseded | Loot | Nighthawker's Ring | SRD p. 77 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.166 | Superseded | Loot | Elven Spyglass | SRD p. 77 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.167 | Superseded | Loot | Gourmet Granules | SRD p. 77 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.168 | Superseded | Loot | Collapsible Pole | SRD p. 77 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.169 | Superseded | Loot | Blackwing Quill | SRD p. 77 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.170 | Superseded | Loot | Silee's Folding Knife | SRD p. 77 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.171 | Superseded | Loot | Windup Toy | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.172 | Superseded | Loot | Loaded Dice | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.173 | Superseded | Loot | Hollowbark Horn | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.174 | Superseded | Loot | Self-Tying Rope | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.175 | Superseded | Loot | Thief's Compass | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.176 | Superseded | Loot | Traveler's Bell | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.177 | Superseded | Loot | Mandragorian Torch | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.178 | Superseded | Loot | Boots of Supple Mystique | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.179 | Superseded | Loot | Zephyr's Jar | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.180 | Superseded | Loot | Returning Ring | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.181 | Superseded | Loot | Kingfisher's Net | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.182 | Superseded | Loot | Titan's Girdle | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.183 | Superseded | Loot | Iron Veil | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.184 | Superseded | Loot | Furball Bag | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.185 | Superseded | Loot | Whisperstep Anklet | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.186 | Superseded | Loot | Enchanter's Loupe | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.187 | Superseded | Loot | Escher's Mirrorball | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.188 | Superseded | Loot | Cheater's Coin | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.189 | Superseded | Loot | Gravewarden's Bell | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.190 | Closed | Loot | Reliquary of the Sightless Saint | SRD p. 78 | Remaining and downtime/attachments checkpoints |
| P0-02-M.04.191 | Superseded | Loot | Map of Revelation | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.192 | Superseded | Loot | Dagginae's Obsidian Slate | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.193 | Superseded | Loot | Gadiman's Backpack | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.194 | Superseded | Loot | Eclipse Coin | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.195 | Superseded | Loot | Sorcerer's Hat | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.196 | Superseded | Loot | Ghoulskin Gloves | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.197 | Excluded | Loot | Gloves of Alacrity | SRD p. 78 | Modern Equipment ammunition/reload override and AGENTS.md: no reload Stress mechanic to waive |
| P0-02-M.04.198 | Superseded | Loot | Insomniac's Periapt | SRD p. 78 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.199 | Superseded | Loot | Wildrider's Saddle | SRD p. 78 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.200 | Superseded | Loot | Soul-Twin Circlets | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.201 | Superseded | Loot | Namer's Oracle | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.202 | Superseded | Loot | Crucible Frames | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.203 | Superseded | Loot | Two-Faced Aegis Brooch | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.204 | Superseded | Loot | Knockback Bracelets | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.205 | Superseded | Loot | Force Disc | SRD p. 79 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.206 | Superseded | Loot | Molepaw Mittens | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.207 | Closed | Loot | Timekeeper's Pendant | SRD p. 79 | Remaining and downtime/attachments checkpoints |
| P0-02-M.04.208 | Superseded | Loot | Iron Dagger Pendant | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.209 | Superseded | Loot | Collar of Ascendancy | SRD p. 79 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.210 | Superseded | Loot | Temporal Sanctuary | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.211 | Superseded | Loot | Hero's Helm | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.212 | Superseded | Loot | Rings of Friendship | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.213 | Superseded | Loot | Rings of Camaraderie | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.214 | Superseded | Loot | Rings of Alliance | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.215 | Superseded | Loot | Phobophage's Circlet | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.216 | Superseded | Loot | Quillshawl | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.217 | Superseded | Loot | Warp Pendant | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.218 | Superseded | Loot | Portal Frames | SRD p. 79 | Ordinary GM fiction/knowledge/placement candidate; source entitlement and persistence not separately qualified (no per-item engine presumed) |
| P0-02-M.04.219 | Superseded | Loot | Communion Relic | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.220 | Superseded | Loot | Augur's Relic | SRD p. 79 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.301 | Closed | Consumable | Stride Potion | SRD p. 80 | Trait potions report; SRD p.53 stacked doses qualified by trait-stack and private attack tests |
| P0-02-M.04.302 | Closed | Consumable | Bolster Potion | SRD p. 80 | Trait potions report; SRD p.53 stacked doses qualified by trait-stack and private attack tests |
| P0-02-M.04.303 | Closed | Consumable | Control Potion | SRD p. 80 | Trait potions report; SRD p.53 stacked doses qualified by trait-stack and private attack tests |
| P0-02-M.04.304 | Closed | Consumable | Attune Potion | SRD p. 80 | Trait potions report; SRD p.53 stacked doses qualified by trait-stack and private attack tests |
| P0-02-M.04.305 | Closed | Consumable | Charm Potion | SRD p. 80 | Trait potions report; SRD p.53 stacked doses qualified by trait-stack and private attack tests |
| P0-02-M.04.306 | Closed | Consumable | Enlighten Potion | SRD p. 80 | Trait potions report; SRD p.53 stacked doses qualified by trait-stack and private attack tests |
| P0-02-M.04.307 | Closed | Consumable | Minor Health Potion | SRD p. 80 | Potion rolls report; owner-confirmed dice and recovery |
| P0-02-M.04.308 | Closed | Consumable | Minor Stamina Potion | SRD p. 80 | Potion rolls report; owner-confirmed dice and recovery |
| P0-02-M.04.309 | Closed | Consumable | Grindletooth Venom | SRD p. 80 | Weapon coatings report; SRD pp.50,53 stacked damage dice qualified by coating-stack and private attack tests |
| P0-02-M.04.310 | Closed | Consumable | Varik Leaves | SRD p. 80 | Immediate consumables report; private resource settlement |
| P0-02-M.04.311 | Closed | Consumable | Vial of Moondrip | SRD p. 80 | Owner-confirmed source-bound self-permission with native rest/scene expiry; narrative consumables checkpoint 20261204 |
| P0-02-M.04.312 | Superseded | Consumable | Unstable Arcane Shard | SRD p. 80 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.313 | Closed | Consumable | Potion of Stability | SRD p. 80 | Reuse/remaining/downtime/recall/gold reports |
| P0-02-M.04.314 | Closed | Consumable | Improved Grindletooth Venom | SRD p. 80 | Weapon coatings report; SRD pp.50,53 stacked damage dice qualified by coating-stack and private attack tests |
| P0-02-M.04.315 | Closed | Consumable | Morphing Clay | SRD p. 80 | Owner-confirmed one-Hope payment and next-rest disguise permission; narrative consumables checkpoint 20261204 |
| P0-02-M.04.316 | Superseded | Consumable | Vial of Darksmoke | SRD p. 80 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.317 | Superseded | Consumable | Jumping Root | SRD p. 80 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.318 | Closed | Consumable | Snap Powder | SRD p. 80 | Immediate consumables report; private resource settlement |
| P0-02-M.04.319 | Closed | Consumable | Health Potion | SRD p. 80 | Potion rolls report; owner-confirmed dice and recovery |
| P0-02-M.04.320 | Closed | Consumable | Stamina Potion | SRD p. 80 | Potion rolls report; owner-confirmed dice and recovery |
| P0-02-M.04.321 | Closed | Consumable | Armor Stitcher | SRD p. 80 | Immediate consumables report; private resource settlement |
| P0-02-M.04.322 | Closed | Consumable | Gill Salve | SRD p. 80 | Owner-confirmed neck application, printed underwater breathing permission and activation-level fictional duration; delivered owner-specific outcome, expiry evidence and mocked Discord qualified. See SRD application/advancement checkpoint. |
| P0-02-M.04.323 | Superseded | Consumable | Replication Parchment | SRD p. 80 | Existing narrative/knowledge/movement primitives; exact consumable ownership, duration and effect publication unqualified |
| P0-02-M.04.324 | Superseded | Consumable | Improved Arcane Shard | SRD p. 80 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.325 | Closed | Consumable | Major Stride Potion | SRD p. 80 | Rest-timed trait bonus and dynamic Armor tests |
| P0-02-M.04.326 | Closed | Consumable | Major Bolster Potion | SRD p. 80 | Rest-timed trait bonus and dynamic Armor tests |
| P0-02-M.04.327 | Closed | Consumable | Major Control Potion | SRD p. 80 | Rest-timed trait bonus and dynamic Armor tests |
| P0-02-M.04.328 | Closed | Consumable | Major Attune Potion | SRD p. 80 | Rest-timed trait bonus and dynamic Armor tests |
| P0-02-M.04.329 | Closed | Consumable | Major Charm Potion | SRD p. 80 | Rest-timed trait bonus and dynamic Armor tests |
| P0-02-M.04.330 | Closed | Consumable | Major Enlighten Potion | SRD p. 80 | Rest-timed trait bonus and dynamic Armor tests |
| P0-02-M.04.331 | Superseded | Consumable | Blood of the Yorgi | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.332 | Closed | Consumable | Homet's Secret Potion | SRD p. 81 | Owner-confirmed successful-attack critical conversion; original dice, natural success, miss retention, weapon/Spellcast settlement, restart and historical evidence qualified. See attack outcome/type checkpoint. |
| P0-02-M.04.333 | Closed | Consumable | Redthorn Saliva | SRD p. 81 | Weapon coatings report; SRD pp.50,53 stacked damage dice qualified by coating-stack and private attack tests |
| P0-02-M.04.334 | Superseded | Consumable | Channelstone | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.335 | Closed | Consumable | Mythic Dust | SRD p. 81 | Weapon coatings report; SRD pp.50,53 stacked damage dice qualified by coating-stack and private attack tests |
| P0-02-M.04.336 | Closed | Consumable | Acidpaste | SRD p. 81 | Owner-confirmed actual surface erosion in delivered GM fiction, exact subject and durable historical application qualified; no invented structural damage. See SRD application/advancement checkpoint. |
| P0-02-M.04.337 | Superseded | Consumable | Hopehold Flare | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.338 | Superseded | Consumable | Major Arcane Shard | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.339 | Closed | Consumable | Featherbone | SRD p. 81 | Owner-confirmed falling-speed permission with captured activation-level fictional minutes and delivered subject/ending evidence qualified; normal fall adjudication remains GM-owned. See SRD application/advancement checkpoint. |
| P0-02-M.04.340 | Superseded | Consumable | Circle of the Void | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.341 | Closed | Consumable | Sun Tree Sap | SRD p. 81 | SRD pp. 53,81: shared conditional draw and Hope-capacity settlement; all six faces, final-slot journey end, private owner confirmation and replay verified. |
| P0-02-M.04.342 | Superseded | Consumable | Dripfang Poison | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.343 | Closed | Consumable | Major Health Potion | SRD p. 81 | Potion rolls report; owner-confirmed dice and recovery |
| P0-02-M.04.344 | Closed | Consumable | Major Stamina Potion | SRD p. 81 | Potion rolls report; owner-confirmed dice and recovery |
| P0-02-M.04.345 | Closed | Consumable | Ogre Musk | SRD p. 81 | Owner-confirmed source-bound self-permission with native rest/scene expiry; narrative consumables checkpoint 20261204 |
| P0-02-M.04.346 | Closed | Consumable | Wingsprout | SRD p. 81 | Owner-confirmed magic-wing flight permission with captured activation-level fictional minutes and delivered subject/ending evidence qualified; ordinary movement authority retained. See SRD application/advancement checkpoint. |
| P0-02-M.04.347 | Superseded | Consumable | Jar of Lost Voices | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.348 | Superseded | Consumable | Dragonbloom Tea | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.349 | Closed | Consumable | Bridge Seed | SRD p. 81 | Exact GM-established climbable vines to chosen point within Far, owner use and delivery evidence; expires on actual completed owner short rest. See SRD application/advancement checkpoint. |
| P0-02-M.04.350 | Superseded | Consumable | Sleeping Sap | SRD p. 81 | SRD pp. 52,81: owner-confirmed full-night supplement clears all Stress on waking in completed long rest; interrupted rest does not commit dose or recovery; independent sleep/waking outside party rest remains open. |
| P0-02-M.04.351 | Closed | Consumable | Feast of Xuria | SRD p. 81 | Reuse/remaining/downtime/recall/gold reports |
| P0-02-M.04.352 | Closed | Consumable | Bonding Honey | SRD p. 81 | Exact two-object permanent bond and owner-confirmed delivered result retained as historical evidence. See SRD application/advancement checkpoint. |
| P0-02-M.04.353 | Superseded | Consumable | Shrinking Potion | SRD p. 81 | SRD pp. 50,53,81: source-qualified half-size permission, +2 Agility and -1 Proficiency, owner-dismissible receipt and completed-rest expiry. Zero base dice preserve flat damage; negative dice procedure not specified, held for reconciliation before entropy. |
| P0-02-M.04.354 | Closed | Consumable | Growing Potion | SRD p. 81 | SRD pp. 50,53,81: source-qualified double-size permission, +2 Strength and +1 Proficiency, exact owner dismissal through existing private equipment control or next effective rest; canonical export, replay and restart verified. |
| P0-02-M.04.355 | Superseded | Consumable | Knowledge Stone | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.356 | Closed | Consumable | Sweet Moss | SRD p. 81 | Rest supplements checkpoint, 33/33 party-rest regression |
| P0-02-M.04.357 | Superseded | Consumable | Blinding Orb | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.358 | Superseded | Consumable | Death Tea | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.359 | Superseded | Consumable | Mirror of Marigold | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.360 | Superseded | Consumable | Stardrop | SRD p. 81 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.361 | Superseded | Consumable | Warding Candle | SRD p. 82 | Actual candle and Close halo, printed one-hour duration and owner-specific delivered application/ending evidence qualified; authoritative ill-intent entry prevention remains open. See SRD application/advancement checkpoint. |
| P0-02-M.04.362 | Superseded | Consumable | Iridian Dust | SRD p. 82 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.363 | Closed | Consumable | Verglasian Seed | SRD p. 82 | Exact GM-established water area within Close and instant freezing result; owner-confirmed delivery retained. See SRD application/advancement checkpoint. |
| P0-02-M.04.364 | Superseded | Consumable | Cupbearer's Bezoar | SRD p. 82 | Owner-confirmed poison-immunity permission and completed-long-rest expiry verified; native poison hazard classification and prevention remain open; event expiry checkpoint 20261204 |
| P0-02-M.04.365 | Closed | Consumable | Mossmantle Potion | SRD p. 82 | Owner-confirmed source-bound self-permission with native rest/scene expiry; narrative consumables checkpoint 20261204 |
| P0-02-M.04.366 | Closed | Consumable | Lyrebird Lozenge | SRD p. 82 | Owner-confirmed source-bound self-permission with native rest/scene expiry; narrative consumables checkpoint 20261204 |
| P0-02-M.04.367 | Superseded | Consumable | Vial of Featherfall | SRD p. 82 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.368 | Superseded | Consumable | Chimeric Saliva | SRD p. 82 | Exact physical weapon conversion and effective rest expiry qualified, including prior venom and Mythic Dust eligibility. Alternate/dual-type and active transfer held for reconciliation. See attack outcome/type checkpoint. |
| P0-02-M.04.369 | Closed | Consumable | Packet of Space Dust | SRD p. 82 | Exact covered objects and picnic-basket quantity scope, one fictional hour captured, owner-specific delivered application/ending qualified. See SRD application/advancement checkpoint. |
| P0-02-M.04.370 | Closed | Consumable | Pipeweed | SRD p. 82 | Rest supplements checkpoint, 33/33 party-rest regression |
| P0-02-M.04.371 | Superseded | Consumable | Deathseer's Powder | SRD p. 82 | Exact recently deceased corpse and delivered reprise evidence qualified; independent final-minute testimony/world-source retrieval remains open. See SRD application/advancement checkpoint. |
| P0-02-M.04.372 | Superseded | Consumable | Slayer's Salt | SRD p. 82 | Exact threshold salt line and delivered application/break evidence qualified; authoritative undead crossing prevention remains open. See SRD application/advancement checkpoint. |
| P0-02-M.04.373 | Closed | Consumable | Yakamel Milk | SRD p. 82 | Shared source-verified next-positive-HP-clear trigger, capped stacking across consumable, rest, attack and Risk It All recovery; deterministic runtime/restart qualified; recovery/attack trigger checkpoint 20261204 |
| P0-02-M.04.374 | Closed | Consumable | Glowmoss Mushroom | SRD p. 82 | Exact broken bright-blue pieces and owner-confirmed delivery; actual completed owner long rest expires application. See SRD application/advancement checkpoint. |
| P0-02-M.04.375 | Superseded | Consumable | Red Ooze Oil | SRD p. 82 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.376 | Closed | Consumable | Instant Camp | SRD p. 82 | Exact unfolded six-person tent and owner-confirmed delivery; actual completed owner long rest collapses application. See SRD application/advancement checkpoint. |
| P0-02-M.04.377 | Closed | Consumable | Bundle of Spiderlegs | SRD p. 82 | Owner-confirmed source-bound self-permission with native rest/scene expiry; narrative consumables checkpoint 20261204 |
| P0-02-M.04.378 | Superseded | Consumable | Ciscan Fog Bottle | SRD p. 82 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.379 | Superseded | Consumable | Snapthorn Seed | SRD p. 82 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.380 | Superseded | Consumable | Sprite Bottle | SRD p. 82 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.381 | Superseded | Consumable | Gravity Bomb | SRD p. 82 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.382 | Superseded | Consumable | Gossip Flower | SRD p. 82 | Exact planted flower and delivered application/ending evidence qualified; authoritative audible speech capture, one-week recording limit and playback remain open. See SRD application/advancement checkpoint. |
| P0-02-M.04.383 | Superseded | Consumable | Displacement Token | SRD p. 82 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.384 | Superseded | Consumable | Night Hag's Dust | SRD p. 82 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.385 | Closed | Consumable | Self-Sewing Thread | SRD p. 82 | Reuse/remaining/downtime/recall/gold reports |
| P0-02-M.04.386 | Closed | Consumable | Stonemason's Fortune | SRD p. 82 | Exact GM-established stone wall and printed dimensions in delivered owner-specific result; historical continuity retained. See SRD application/advancement checkpoint. |
| P0-02-M.04.387 | Superseded | Consumable | Mnemonic Potion | SRD p. 83 | Owner-confirmed one-use Experience Hope waiver, zero-Hope contextual Action Roll, independent doses, replay and transaction rollback qualified. Dedicated feature Spellcast and reaction Experience controllers still lack equivalent payment qualification. See Experience waiver checkpoint. |
| P0-02-M.04.388 | Superseded | Consumable | Salamander Salve | SRD p. 83 | SRD p. 83: exact heat-immunity permission through next rest; native heat-hazard qualification remains open. |
| P0-02-M.04.389 | Superseded | Consumable | Green Ooze Oil | SRD p. 83 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.390 | Closed | Consumable | Sunlight Orb | SRD p. 83 | Exact area appearance within Very Far, 24 fictional hours captured, owner-specific delivery and ending evidence qualified; no actual solar/time change. See SRD application/advancement checkpoint. |
| P0-02-M.04.391 | Closed | Consumable | Moonlight Orb | SRD p. 83 | Exact area appearance within Very Far, 24 fictional hours captured, owner-specific delivery and ending evidence qualified; no actual lunar/time change. See SRD application/advancement checkpoint. |
| P0-02-M.04.392 | Closed | Consumable | Midas Flask | SRD p. 83 | Reuse/remaining/downtime/recall/gold reports |
| P0-02-M.04.393 | Superseded | Consumable | Staff of Reversal | SRD p. 83 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.394 | Closed | Consumable | Berserker's Brew | SRD p. 83 | SRD pp. 52-53,83: owner-confirmed signed trait effect uses effective Instinct (minimum 1), stacks through the generic attribute projection and expires on a completed rest or a committed death move; all three death moves, restart and canonical snapshot verified. |
| P0-02-M.04.395 | Superseded | Consumable | Emberite Shard | SRD p. 83 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.396 | Superseded | Consumable | Arcticite Shard | SRD p. 83 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.397 | Superseded | Consumable | Fulgurite Shard | SRD p. 83 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.398 | Closed | Consumable | Demiurge's Draught | SRD p. 83 | Shared successful-attack trigger, weapon and damaging Spellcast Proficiency/critical damage, exact claim and interrupted entropy hold; deterministic runtime/restart qualified; recovery/attack trigger checkpoint 20261204 |
| P0-02-M.04.399 | Closed | Consumable | Cockerel Claw Tea | SRD p. 83 | SRD pp. 52,83: owner-confirmed feature-only refresh resets existing rest-limited activations without actual rest, recovery, Fear, effect expiry or downtime cycle; restart and owner scope verified. |
| P0-02-M.04.400 | Closed | Consumable | Potion of Vigilance | SRD p. 83 | Owner-confirmed Evasion bonus ends on committed HP mark, not Armor mark or rest; healing cannot resurrect it; restart and export verified; event expiry checkpoint 20261204 |
| P0-02-M.04.401 | Superseded | Consumable | Cacophonous Concoction | SRD p. 83 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.402 | Superseded | Consumable | Nightmare Mead | SRD p. 83 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.403 | Superseded | Consumable | Stake of Abjuration | SRD p. 83 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.404 | Superseded | Consumable | Psychopomp's Shroud | SRD p. 83 | Exact corpse and delivered shroud/spirit application and sunrise ending evidence qualified; persistent independent spirit identity and testimony remain open. See SRD application/advancement checkpoint. |
| P0-02-M.04.405 | Closed | Consumable | Phial of Deep Ink | SRD p. 83 | Exact owner cephalopod permission and printed one-hour duration captured; delivered owner-specific result and ending qualified. See SRD application/advancement checkpoint. |
| P0-02-M.04.406 | Closed | Consumable | Mesmer's Tonic | SRD p. 83 | Owner-confirmed source-bound self-permission with native rest/scene expiry; narrative consumables checkpoint 20261204 |
| P0-02-M.04.407 | Superseded | Consumable | Invisibility Potion | SRD p. 83 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.408 | Closed | Consumable | Formoid Serum | SRD p. 83 | Owner-confirmed source-bound self-permission with native rest/scene expiry; narrative consumables checkpoint 20261204 |
| P0-02-M.04.409 | Closed | Consumable | Steelskin Salve | SRD p. 83 | SRD p. 83: canonical scene-duration tier threshold modifier; stacks with Armor, expires at scene end, preserves export baseline. |
| P0-02-M.04.410 | Closed | Consumable | Godling's Pomelo | SRD p. 83 | Reuse/remaining/downtime/recall/gold reports |
| P0-02-M.04.411 | Closed | Consumable | Snakeskin Spirit | SRD p. 83 | Existing owner-confirmed consumable settlement restores one crossed-out Hope slot; scar recovery checkpoint 20261204 (SRD pp. 49, 53, 83) |
| P0-02-M.04.412 | Superseded | Consumable | Magic-User's Malison | SRD p. 84 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.413 | Superseded | Consumable | Quintessential Severant | SRD p. 84 | Exact delivered bond severing and blade shatter evidence qualified; native mechanical and protected-canon bond termination remains open. See SRD application/advancement checkpoint. |
| P0-02-M.04.414 | Closed | Consumable | Mask of the Echoed Self | SRD p. 84 | SRD pp. 53-54,84: optional exact carried mask in owner-confirmed party advancement, permanent trait-value permutation and face, one dose atomic with milestone, export, restart and Discord confirmation qualified. See SRD application/advancement checkpoint. |
| P0-02-M.04.415 | Superseded | Consumable | Necroprancer's Bell | SRD p. 84 | Exact delivered skeletal steed and sunrise ending evidence qualified; persistent entity identity, service and movement qualification remain open. See SRD application/advancement checkpoint. |
| P0-02-M.04.416 | Closed | Consumable | Drakemantle | SRD p. 84 | SRD p. 84: canonical scene-duration threshold and Proficiency modifiers plus flight permission; stacking, expiry and replay verified. |
| P0-02-M.04.417 | Superseded | Consumable | Gambler's Fallacy | SRD p. 84 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.418 | Closed | Consumable | Lionheart Tonic | SRD p. 84 | Owner-confirmed Proficiency bonus until committed Fear roll; weapon and damaging Spellcast Hope/Fear outcomes, critical weapon outcome and restart verified; event expiry checkpoint 20261204 |
| P0-02-M.04.419 | Superseded | Consumable | Tears of the Undying Hero | SRD p. 84 | Printed effect not yet qualified; check existing generic controllers before extending |
| P0-02-M.04.420 | Closed | Consumable | Featherstep Potion | SRD p. 84 | Reuse/remaining/downtime/recall/gold reports |
| P0-02-M.04.501 | Closed | Field gear | Black Salt Ampoule | Modern Equipment House Rules | Exact owner use, observed footprint/crossing evidence and restart persistence qualified; printed fictional minutes remain GM adjudicated; P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.502 | Closed | Field gear | Silver Nitrate Spray | Modern Equipment House Rules | Exact treated object, owner use, scene epoch expiry and restart persistence qualified; P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.503 | Closed | Field gear | Cold-Iron Nails | Modern Equipment House Rules | Actual prepared boundary and observed anti-fae consequence, scoped historical evidence and restart qualified; P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.504 | Closed | Field gear | Emergency Ward Strip | Modern Equipment House Rules | Native deployment, exact cross-scene placement, first crossing, removal, PC/NPC Vulnerable, spotlight expiry, owner projection and Discord fixture qualified; P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.505 | Closed | Field gear | Ghost Battery | Modern Equipment House Rules | Exact powered device, owner use, scene epoch expiry and restart persistence qualified; P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.506 | Closed | Field gear | Burner Phone | Modern Equipment House Rules | Exact handset usage and established connection observation, owner scope and restart qualified; P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.507 | Closed | Field gear | Red Thread Kit | Modern Equipment House Rules | Exact contextual ordinary advantage and private owner confirmation, no added cost, replay tested; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.508 | Closed | Field gear | Mourner's Candle | Modern Equipment House Rules | Observed candle state and ghost choice, scoped historical evidence and restart qualified; P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.509 | Closed | Field gear | Veil Chalk | Modern Equipment House Rules | Exact contextual ordinary advantage and private owner confirmation, no added cost, replay tested; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.510 | Closed | Field gear | Glass Market Scrip | Modern Equipment House Rules | Exact GM vendor barter, owner confirmation, atomic inventory, finite offer and replay tested; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.511 | Closed | Field gear | Mnemonic Gum | Modern Equipment House Rules | Confirmed rest dose, exact player/GM speech, explicit party hearing, private/deaf exclusion, restart and long-rest expiry qualified; P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.512 | Closed | Field gear | Static Coin | Modern Equipment House Rules | Exact flip and active transmitter detection observation, owner scope and restart qualified; P0_02_M04_MODERN_FIELD_GEAR_CHECKPOINT_20261204.md; scoped actual inference: P0_02_M04_FIELD_GEAR_INFERENCE_REPORT_20261204.md |
| P0-02-M.04.601 | Closed | Shared gate | Canonical equipment identity and weapon equip/swap/stress | Shared acceptance | Weapon swap and equipped weapon reports |
| P0-02-M.04.602 | Closed | Shared gate | Qualified Armor equip/stow and marked-slot persistence | Shared acceptance | Armor equipment report |
| P0-02-M.04.603 | Closed | Shared gate | Carried gold denominations/cap and owner transfer | Shared acceptance | Gold transfer/transmutation reports |
| P0-02-M.04.604 | Closed | Shared gate | Catalog-backed purchase, sale, loot, award and paid service | Shared acceptance | Economy/relic checkpoint and inventory exchange tests |
| P0-02-M.04.605 | Closed | Shared gate | Carried relic and consumable capacity | Shared acceptance | Inventory exchange and owned-item qualification |
| P0-02-M.04.606 | Closed | Shared gate | Rest inventory crafting and supplements transaction | Shared acceptance | Crafting and rest supplements checkpoints |
| P0-02-M.04.607 | Superseded | Shared gate | Equipment effect composition and stacking | Shared acceptance | Independent pre-roll paid trait and optional hit payment plus earlier reach/odds and bundled travel qualified; compound relocation/geometry, group/Armor triggers remain; P0_02_M04_PAID_TRAIT_HIT_CHECKPOINT_20261204.md |
| P0-02-M.04.608 | Superseded | Shared gate | Private natural-language owner controls and exact effect ancestry | Shared acceptance | Private paid trait and optional hit control with original/effective request and actual capacity ancestry qualified NPC/peer; other printed contexts remain; P0_02_M04_PAID_TRAIT_HIT_CHECKPOINT_20261204.md |
| P0-02-M.04.609 | Superseded | Shared gate | Canonical import/export and legacy reconciliation | Shared acceptance | Exact SQLite import and identity-preserving sealed recovery retained; held successful attack bonus guarded on export; unknown historical/in-flight conversational reconciliation remain; P0_02_M04_PAID_TRAIT_HIT_CHECKPOINT_20261204.md |
| P0-02-M.04.610 | Closed | Shared gate | Finite GM-authorized reward and merchant availability provenance | Shared acceptance | Finite independent GM lot ancestry, shared depletion, stale/retracted refusal and owner-private settlement qualified; SRD pp.75,80,91; see P0_02_M04_PROVENANCE_EXPORT_CHECKPOINT_20261204.md |
| P0-02-M.04.611 | Closed | Shared gate | Off-character storage and gold storage | Shared acceptance | Stable identity/alias migration, reviewed storage adoption, conserved qualified reusable-stack activation ancestry, owner-private transfers/restart/export/capacities; SRD pp.52,55,75-84,91; see P0_02_M04_REVIEWED_STORAGE_ANCESTRY_CHECKPOINT_20261204.md; unsupported effect ancestry remains .607-.609/.612 |
| P0-02-M.04.612 | Superseded | Shared gate | All-source coverage and full native/legacy mechanical parity | Shared acceptance | Final regression and source reconciliation |
| P0-02-M.04.613 | Superseded | Shared gate | Actual-model conversational qualification | Shared acceptance | Actual GPT-6.2-sol paid trait and optional hit activate/exhausted-capacity decline 32/32 checks; prior hit/miss and inquiry/decline retained; additional source contexts and changed-code requalification remain; P0_02_M04_PAID_TRAIT_HIT_CHECKPOINT_20261204.md |
