# Veilkeeper 2 — Priority work packages

Baseline: 2026-11-25; current gameplay and provider/config checkpoints are recorded in the individual evidence rows and RESUME_HANDOFF.md. This is a finite tracking decomposition of the eight partial parent priorities in [PRIORITY_ITEMS.md](PRIORITY_ITEMS.md), not a new scope mandate, weighted project estimate or claim of full SRD parity. R0–R2 closed; R3–R8 remain open.

## Current accounting

| Parent | Closed scoped packages | In progress | Open | Total |
|---|---:|---:|---:|---:|
| P0-02 | 12 | 0 | 2 | 14 |
| P0-04 | 6 | 0 | 0 | 6 |
| P0-05 | 8 | 0 | 0 | 8 |
| P1-02 | 5 | 0 | 0 | 5 |
| P1-03 | 5 | 0 | 0 | 5 |
| P1-04 | 5 | 0 | 0 | 5 |
| P1-05 | 11 | 0 | 0 | 11 |
| P2-04 | 3 | 0 | 4 | 7 |
| **Total** | **55** | **0** | **6** | **61** |

Closed parent priorities without tracked child packages: P0-01, P0-03, P1-01, P2-01, P2-02, P2-03, P2-05. They are excluded from this package denominator. Parent gate count: 11 closed / 4 partial / 0 outstanding. Do not add parent and child totals or present either count as percent complete for the entire rebuild.

Closed = specifically named deliverable, committed evidence, scoped acceptance satisfied. For evidence-only packages, closure means the evaluation/artifact delivery happened, not that the model passed it. Open = acceptance still outstanding; may include partial groundwork. In progress = current selected package with unqualified edits. Each package has one primary parent; related work may be mentioned elsewhere as a dependency, not a second independent achievement. Counts describe packages, not effort or test count.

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
| P0-02-N | Open | Shared/public reaction depiction from independently established PC-to-PC perception | Needs a native record that one PC perceives another before any shared depiction; split from P0-02-K |
| P0-02-L | Closed | Blaze final-action execution and broader interrupted-action/death paths | P0_02_L_BLAZE_FINAL_ACTION_REPORT.md; Blaze lifecycle wired to the intent path (autonomous AI-GM approval, automatic Critical, death); 3/3 plus related suites; ChatGPT intent 4/4; group-reaction Blaze and NPC damage left to P0-02-M |
| P0-02-M | Open | Remaining SRD/house mechanics: movement, equipment/economy, downtime/advancement, PvP/consent and fixed-RNG parity; plus wider reaction/attack/defense/feature coverage moved from P0-02-K | RULE_PARITY_MATRIX.md; R3_IMPLEMENTATION_AUDIT.json (historical inventory); qualify missing families individually |

### P0-02-M acceptance subitems (not additional work packages)

A decomposition of the existing P0-02-M scope (remaining SRD/house rule families, including the wider reaction/attack/defense/feature coverage moved from P0-02-K). Close a subitem only on its scoped committed evidence.

| Subitem | Status | Defined scope | Evidence / remaining acceptance |
|---|---|---|---|
| P0-02-M.01 | Closed | Player weapon attacks on independent encounter NPCs: SRD attack roll, Proficiency damage, critical damage, thresholds and Minion defeat | P0_02_M01_PC_ATTACK_REPORT.md; 3/3 plus 90/90 regressions; ChatGPT 3/3 |
| P0-02-M.02 | Open | Weapon features, unarmed and thrown attacks, resistance/immunity, multi-target and Minion overflow | Shared settlement supports printed Minion overflow, Versatile, Extending, qualified throws, Ricochet, Quick, Bouncing, and Devastating. Rebounding uses owner review. Grouped discovery qualified 17 visible contacts with ordinary and paid attacks. Other weapon features and wider option-count coverage remain. See the M.02 reports. |
| P0-02-M.03 | Open | Remaining movement cases | A PC can declare movement before or after a weapon attack. An NPC can move into or reposition within standard attack range before attacking in the same spotlight for one Fear. Other action families and timings remain open. See P0_02_M03_NPC_MOVEMENT_REPORT.md and P0_02_M03_BUNDLED_MOVEMENT_REPORT.md. |
| P0-02-M.04 | Open | Equipment, armor and economy (gold, consumables, loot) | Canonical inventory and resources support equipment, Armor, gold gifts and qualified consumables. Feast of Xuria and Godling’s Pomelo reuse combined recovery. Other item effects, loot, awards and purchases remain. See the M.04 reports. |
| P0-02-M.05 | Open | Downtime, rests and advancement | Native party rest settles personal and assisted recovery, solo and joint Prepare, Fear and interruptions with durable choices. Conversational delivery, refresh, roster changes, projects and advancement remain. See P0_02_M05_PARTY_REST_REPORT.md. |
| P0-02-M.06 | Open | PvP with consent | Explicit consent receipts before any PC-to-PC effect |
| P0-02-M.07 | Open | Wider reaction, defense and adversary/environment feature coverage | Native attack preflight, six additional standard attack profiles, conditional damage and Local Mesh through the runtime's private world reader. See P0_02_M07_STANDARD_ATTACK_REPORT.md and P0_02_M07_WORLD_DEFENSE_REPORT.md. Wider defenses, reactions and environmental mechanics remain. |
| P0-02-M.08 | Open | Fixed-RNG parity with the legacy rules | 13 arithmetic, five stored action and four saved incoming damage comparisons cover dice, thresholds, Hope, Fear, Stress, spotlight, Armor, resistance, immunity and final HP. Wider defenses, reactions and later mechanics still need comparison. See P0_02_M08_FIXED_RNG_REPORT.md. |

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
| P2-04-D | Open | Populated legacy mapping and reviewed schema/manifest adoption with full gameplay snapshot/restore | STATE_MIGRATION_MAP.md; qualify actual populated data and rollback |
| P2-04-E | Open | Global guild ownership, production isolation, Docker local-provider topology and performance | Local lease does not fence legacy launchers or other hosts; DEFAULT_RUNTIME.md |
| P2-04-F | Open | Live command/setup/private multiplayer/late arrival/voice compatibility | COMMAND_COMPATIBILITY.md; LIVE_QUALIFICATION_RUNBOOK.md; independently qualify remaining paths |
| P2-04-G | Open | Independent release acceptance, legacy retirement and authorized cutover | R8 remains open; no production permission inferred |

## Maintenance and closure discipline

- Select a finite package ID before implementation. Keep the scope and its acceptance test explicit; close only when committed evidence supports the named scope.
- Update this table, its derived counts, parent summary and handoff at every checkpoint. Run `node bot/scripts/veilkeeper2/priority-accounting.mjs --write`, then run it without `--write` for a zero-drift check. Nested subitem IDs document progress inside a work package and are excluded from parent/package totals. Report packages closed since the last checkpoint and remaining package IDs, not only parent totals.
- If new requirements are discovered, add a new stable ID with rationale and update the denominator explicitly. Never silently widen a closed package to absorb unrelated work or mark an unevidenced package closed to improve the count.
- Keep individual regression and actual-inference results in immutable reports. Do not aggregate overlapping tests or turn a failed/partial evaluation into behavioral acceptance. Preserve deterministic / actual model / live qualification distinctions.
- A parent closes only when its packages and original parent acceptance are satisfied; R-phase closure and release remain separate. Uncommitted changes and pending tests do not close packages.
- Current next: inference testing switched to ChatGPT via Codex CLI sign-in (owner direction 2026-12-01). P1-04-D/E closed on ChatGPT evidence. P1-02-D closed at 0967a363 (NPC spotlight movement and standard attack outside a PC roll). Next P1-04-D/E. Still pending: confirm 80062109 (post-roll narration cites committed receipt; repairs without thinking) with the J.11 actual harness once long-context GPU throughput is normal (2026-12-01 runs invalid at 5-7 tok/s); then P1-02-D (independently initiated NPC mechanics), P1-04-D/E. P0-02-J closed at ea49be22; P0-02-J.01–.12 closed in scoped deterministic acceptance; the encompassing P0-02-J remains in progress; P1-05-F (actual structured decision/agency/recovery; historical Qwen first-call timeout and partial isolated reviewer result; actual Gemma testing now the temporary default) remains in progress; P0-02-I closed at ae666a9b; P0-05-G closed at d84389f0; then P1-02-D (independently initiated NPC mechanics), P1-04-D/E (response windows), P1-03-D/E (invention and promotion), and remaining packages. Dependency-driven sequencing may change without changing scope.

## Audit provenance

The former register began at 8b95bcf0 with 7 closed / 6 partial / 2 outstanding; subsequent work moved P1-04/P1-05 to partial and appended many completed scopes to the same eight broad rows. At caf765ea the register remained 7 closed / 8 partial. The old register is preserved in Git and all source reports remain intact. This baseline makes previously completed work visible; it is not 35 newly completed packages in this documentation-only commit. Phase tracker and provider statements are synchronized to the committed evidence above. No tests rerun for the original documentation-only reconciliation. Subsequent ae666a9b closes P0-02-I on committed deterministic evidence; three package closures since the baseline (P0-02-I, P0-05-G, newly added owner-approved P1-05-I; denominator expanded 57 to 58); P1-05-F remains unqualified.
