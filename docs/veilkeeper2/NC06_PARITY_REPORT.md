# NC6 independent source/parity qualification — checkpoint 1

Status: **Open, baseline source-authority regression reproduced; integrated candidate not qualified.**
Source baseline d16f892b8e660b726f04ad37f56c18ada48e1d65. Coordinator contracts and detailed ledger at 2febb82fb0e3ffecff8cdfafcb5eff6e091f09ad. Worktree nc/06-qualification; only three exclusively assigned files changed. No production code, shared helpers, release or queue changes. Node v26.13.0; existing pinned dependency tree accessed via local ignored node_modules junction, no dependency installation or edits.

## Scope and evidence policy

NC0 transferred 223 obligations and retained 252 rows. All transferred rows remain outstanding until source-backed integrated qualification; no historical pass, descriptor, helper probe or simulated transport alone establishes full parity. Keep M.01 closed and retain historical acceptance for unchanged scope. Reuse exact scoped cases on their verified inputs; rerun when affected code changes. NC0's pinned baseline records three M.01 passes and 13 arithmetic, five stored action and four saved incoming-damage comparative cases. These are not new NC6 executions. The historical reports contain the larger 27-case action-roll and 13-case incoming-damage suites; earlier native hashes changed. NC0 baseline verification covers the specified comparisons, not all transitive dependencies or full registered actions.

The detailed coordinator transfer ledger is the source of truth for each ID, source references, prior evidence, exclusions, gap and acceptance. The crosswalk below maps the entire transferred set to qualification families and candidate suites; it is not a second requirements register. Keep exact M.05–M.08 parent gaps, and every nested gap in the pinned ledger. The historical RULE_PARITY_MATRIX remains inventory only; never use obsolete bilateral PvP or ammunition behavior as a reference oracle.

## Independent fixture inputs

SRD 2.0 (2026-08-25): Katana p. 56 (two-handed, Quick: one optional Stress for one additional creature in weapon range); Health Potion p. 80 (clear 1d4+1 marked HP); Razor Wire p. 67 (Entangling: on successful primary attack against a target within Very Close, optional one Hope for temporary Vulnerable). The fixture helper pins exact local printed row and canonical legacy projection SHA-256 for each. The synthetic IDs and names are test-only expectation records; no production source registration or homebrew. Descriptors are independent test expectations, not yet an approved executable schema. The production catalog must never admit them by default. NC1's additional wheelchair example is separate and not the NC6 Quick fixture contract.

## Fresh deterministic results

`node --test bot/tests/veilkeeper2/nc06-source-parity.test.mjs` — final full run 5 tests, 4 pass, 1 fail, no skip/todo, 8826.7613 ms. First run 2 pass/1 fail; then two newly added tests passed; final full run required because the shared fixture helper gained fixed baseline hash assertions. No actual inference or live Discord used; existing synthetic native fixture invokes actual registered authority and root transport with controlled provider and SQLite state.

| Case | Result | Scope |
| --- | --- | --- |
| Exact printed row and compatibility projection hashes, no default production fixture identity | Pass | Source pins, no runtime admission |
| Printed Quick discovery vs renamed unadmitted copy | Pass | Native authority, positive printed and negative unadmitted option, no preview writes/roll plan, private canaries |
| Imported one-handed Katana cannot grant Quick | **FAIL: 4 options, expected 0** | Actual native discovery using synthetic canonical actor reader, same name/trait/range/damage, wrong burden and imported ID; no action committed |
| Printed Entangling vs renamed unadmitted copy | Pass | Actual native discovery, positive/negative secondary source, no preview writes or private canary leak; no settlement |
| Printed Health Potion registered recovery | Pass | Exact private owner prompt, no pre-confirmation draw/change, wrong owner rejected, fixed d4=4 (recovery 5 capped at 2 marked HP), one item consumed, Stress/Hope unchanged, unadmitted renamed copy untouched, identical full read projections and inventory after SQLite restart/replayed interaction, one total d4 draw |

The failing assertion is intentionally retained in the independent suite, not todo/skip or an expected-failure pass. It confirms NC1/NC5 helper-level findings at the registered native authority discovery boundary, not an observed committed exploit or a live import transaction. `sheetWeapons` exact printed gate is conditional on the acquired: ID prefix; Quick matches name and selected stats without burden. This is a real authority acceptance blocker, not a request to disable all historical imports.

## Coordinator patch request and next acceptance

NC5: P0-02-M.02.66, .02.97, .04.609, .04.612 and M.08. Bind exact source identity and all printed fields (tier, burden, slot, trait, range, dice, damage type, declared features) to the actual owned instance independently of ID prefix; preserve valid reviewed legacy imports and receipt ancestry. Reject wrong source, category, stale revision, unknown/malformed descriptors, copied display names and mismatched owned instances before effect-capable discovery/preparation; recheck before settlement. Supply an explicitly test-only fixture admission seam in the real validator/registered runtime for the three synthetic definitions. Do not add production aliases, generic unrestricted state patches, or edit executor solely to satisfy tests. NC6 will compare the printed and admitted synthetic full fixed-RNG settlements (including identical draw sequence, owner costs, target state, condition/expiry, inventory, and restart/replay), plus adversarial source and owner checks; no mock success qualifies that gate.

NC2 proposed compulsory Stress batch composition: exercise actual integrated pc-attack/incoming-damage substitution, including mixed PC/NPC cohorts, full Stress/HP overflow, final HP/death, separate compulsory batches, paid effects, ordering, rollback, replay and privacy. NC3 lifecycle: verify next roll vs next hit, actual committed scene/spotlight/rest, per-participant eligibility, consumption, cancellation, interrupted reaction/choice and reload of receipts. NC4: retain private audience and agency gates; actual inference is NC7.

Preserve explicit owner exclusions: ammunition/reload mechanics including Six Shot, Reloading and Gloves of Alacrity; no bilateral PvP consent/agreement/receipt and no player resource gain caused by PvP (normal costs, compulsory effects, individual owner choices, private defense/death retained). Live Discord downtime/advancement deferred; native owner-choice and fixture transport still required. Populated migration/rollback, other independent P0/R3/R8 and release gates are not closed by NC6. No superseded row is treated as passed.

## Coverage crosswalk (candidate test families, not verified per-row acceptance)

The source references, specific gaps and previously reported evidence remain in the coordinator's detailed ledger at 2febb82f. The following index assigns every transferred original ID to a qualification family; candidates need case-level source verification, actual integrated execution and affected dependency rerun before any disposition changes. Retained closed rows are regression targets only.

| Family / candidate existing suites (under bot/tests/veilkeeper2 unless noted) | Required residual acceptance |
| --- | --- |
| Weapon source, damage, target, and paid effects — r3-native-pc-attack, r3-pc-attack-damage-mitigation, p0-02-m02-* | Exact identities, mixed cohorts, Minion overflow, post-hit choices, lethal Fear continuation, all source-specific pending variants and comparative gate |
| Movement and reactions — r3-targeting-state, r3-native-npc-spotlight, r3-group-reaction-trigger, r3-domain-damage, r3-native-owner-action-group-reaction | Drag Down interrupted/bundled and footing, Break the Line independent affected owner, No Appeal immediate bundled ordering, final movement qualification |
| Armor — p0-02-m04-armor-equipment, p0-02-m04-armor-mobility, r3-incoming-damage-store, r3-discord-incoming-defense | All 15 transferred Armor source obligations, owner options, typed mitigation, expiry, replacement/stacking, exact receipt ancestry |
| Loot/equipment — p0-02-m04-inventory-exchange, p0-02-m04-equipment-attachments, p0-02-m04-limited-equipment-use, p0-02-m04-narrative-consumables, p0-02-m04-srd-field-applications, p0-02-m04-exchange-provenance, p0-02-m04-storage-ancestry | All 105 transferred loot rows; classify fictional permission vs required native effect, ownership/source, bounded effects, economy, crafting, exchange, attachments, trigger/expiry and provenance; do not assume a named item is supported because its family exists |
| Consumables — p0-02-m04-consumables, p0-02-m04-conditional-consumables, p0-02-m04-scene-attribute-consumables, p0-02-m04-experience-waiver, p0-02-m04-paid-roll-modifier, p0-02-m04-weapon-coatings, p0-02-m04-trait-consumable-bonuses | All 52 transferred consumable rows; exact one-use scope, conditional/damage/reaction effects, multiple costs, expiry, storage/replay; Mnemonic Potion dedicated Spellcast/reaction controller waiver remains |
| Equipment shared gates — p0-02-m04-character-import-roundtrip, p0-02-m04-equipment-snapshot-restoration, p0-02-m04-gold-transfer-offers, nc06-source-parity | Composition/stacking, private controls/ancestry, import/export, full mechanical parity, actual-model conversational qualification separately NC7 |
| Rest/advancement — p0-02-m05-party-rest, p0-02-m05-party-advancement, r3-feature-usage, r3-condition-expiry | Short vs long rest, interruption/roster, refresh/expiry, special recall/loadout, subclass/multiclass grants, split or absent party, standing full-marked HP, synchronous project roll interleaving |
| PvP — r3-native-pc-attack, r3-incoming-damage-store, r3-death-outcome-store, r3-group-reaction-trigger | Opposed non-attack reactions, mixed NPC/peer cohorts, remaining riders/defenses, continuation, no resource gains or bilateral gate |
| Adversary/environment — p0-02-m07-horde-source, r3-standard-attack-candidate, r3-native-attack-context, r3-group-reaction-trigger, r3-npc-reaction-proof | Many Deaths causal Fear, broader reaction/defense/environment paths, source and audience, no P0-02-N scope takeover |
| Parity — p0-02-m08-fixed-rng, r3-action-roll-settlement, ../ai-gm-2026-10/rf03-f01-c12, p0-02-m07-horde-source | Prescribed dice and complete stored settlements for all residual source-defined mechanics, replay/restart, owner decisions, rollback and privacy; approved current source takes precedence over legacy |
| Parent integration — all above plus NC7 | No orphan obligations; no independent migration, release or model gate closed |

### Exact transferred ID index

**Parent integration (1)**: `P0-02-M`.

**Weapon (35)**: `P0-02-M.02`, `P0-02-M.02.01`, `P0-02-M.02.05`, `P0-02-M.02.07`, `P0-02-M.02.08`, `P0-02-M.02.13`, `P0-02-M.02.15`, `P0-02-M.02.18`, `P0-02-M.02.21`, `P0-02-M.02.22`, `P0-02-M.02.24`, `P0-02-M.02.25`, `P0-02-M.02.27`, `P0-02-M.02.31`, `P0-02-M.02.36`, `P0-02-M.02.43`, `P0-02-M.02.47`, `P0-02-M.02.48`, `P0-02-M.02.49`, `P0-02-M.02.52`, `P0-02-M.02.59`, `P0-02-M.02.64`, `P0-02-M.02.66`, `P0-02-M.02.73`, `P0-02-M.02.74`, `P0-02-M.02.77`, `P0-02-M.02.80`, `P0-02-M.02.81`, `P0-02-M.02.85`, `P0-02-M.02.86`, `P0-02-M.02.90`, `P0-02-M.02.97`, `P0-02-M.02.98`, `P0-02-M.02.99`, `P0-02-M.02.100`.

**Movement (5)**: `P0-02-M.03`, `P0-02-M.03.16`, `P0-02-M.03.17`, `P0-02-M.03.18`, `P0-02-M.03.19`.

**Equipment parent (1)**: `P0-02-M.04`.

**Rest/advancement (1)**: `P0-02-M.05`.

**PvP (1)**: `P0-02-M.06`.

**Adversary/environment (1)**: `P0-02-M.07`.

**Parity (1)**: `P0-02-M.08`.

**Armor (15)**: `P0-02-M.04.004`, `P0-02-M.04.011`, `P0-02-M.04.031`, `P0-02-M.04.037`, `P0-02-M.04.040`, `P0-02-M.04.042`, `P0-02-M.04.055`, `P0-02-M.04.056`, `P0-02-M.04.059`, `P0-02-M.04.062`, `P0-02-M.04.073`, `P0-02-M.04.076`, `P0-02-M.04.077`, `P0-02-M.04.079`, `P0-02-M.04.081`.

**Loot (105)**: `P0-02-M.04.102`, `P0-02-M.04.103`, `P0-02-M.04.104`, `P0-02-M.04.105`, `P0-02-M.04.106`, `P0-02-M.04.107`, `P0-02-M.04.108`, `P0-02-M.04.109`, `P0-02-M.04.110`, `P0-02-M.04.111`, `P0-02-M.04.112`, `P0-02-M.04.113`, `P0-02-M.04.114`, `P0-02-M.04.116`, `P0-02-M.04.117`, `P0-02-M.04.118`, `P0-02-M.04.119`, `P0-02-M.04.120`, `P0-02-M.04.121`, `P0-02-M.04.122`, `P0-02-M.04.123`, `P0-02-M.04.124`, `P0-02-M.04.127`, `P0-02-M.04.128`, `P0-02-M.04.129`, `P0-02-M.04.130`, `P0-02-M.04.131`, `P0-02-M.04.132`, `P0-02-M.04.134`, `P0-02-M.04.135`, `P0-02-M.04.136`, `P0-02-M.04.137`, `P0-02-M.04.138`, `P0-02-M.04.139`, `P0-02-M.04.140`, `P0-02-M.04.147`, `P0-02-M.04.149`, `P0-02-M.04.150`, `P0-02-M.04.151`, `P0-02-M.04.152`, `P0-02-M.04.153`, `P0-02-M.04.154`, `P0-02-M.04.155`, `P0-02-M.04.156`, `P0-02-M.04.157`, `P0-02-M.04.158`, `P0-02-M.04.159`, `P0-02-M.04.160`, `P0-02-M.04.161`, `P0-02-M.04.162`, `P0-02-M.04.163`, `P0-02-M.04.164`, `P0-02-M.04.165`, `P0-02-M.04.166`, `P0-02-M.04.167`, `P0-02-M.04.168`, `P0-02-M.04.169`, `P0-02-M.04.170`, `P0-02-M.04.171`, `P0-02-M.04.172`, `P0-02-M.04.173`, `P0-02-M.04.174`, `P0-02-M.04.175`, `P0-02-M.04.176`, `P0-02-M.04.177`, `P0-02-M.04.178`, `P0-02-M.04.179`, `P0-02-M.04.180`, `P0-02-M.04.181`, `P0-02-M.04.182`, `P0-02-M.04.183`, `P0-02-M.04.184`, `P0-02-M.04.185`, `P0-02-M.04.186`, `P0-02-M.04.187`, `P0-02-M.04.188`, `P0-02-M.04.189`, `P0-02-M.04.191`, `P0-02-M.04.192`, `P0-02-M.04.193`, `P0-02-M.04.194`, `P0-02-M.04.195`, `P0-02-M.04.196`, `P0-02-M.04.198`, `P0-02-M.04.199`, `P0-02-M.04.200`, `P0-02-M.04.201`, `P0-02-M.04.202`, `P0-02-M.04.203`, `P0-02-M.04.204`, `P0-02-M.04.205`, `P0-02-M.04.206`, `P0-02-M.04.208`, `P0-02-M.04.209`, `P0-02-M.04.210`, `P0-02-M.04.211`, `P0-02-M.04.212`, `P0-02-M.04.213`, `P0-02-M.04.214`, `P0-02-M.04.215`, `P0-02-M.04.216`, `P0-02-M.04.217`, `P0-02-M.04.218`, `P0-02-M.04.219`, `P0-02-M.04.220`.

**Consumable (52)**: `P0-02-M.04.312`, `P0-02-M.04.316`, `P0-02-M.04.317`, `P0-02-M.04.323`, `P0-02-M.04.324`, `P0-02-M.04.331`, `P0-02-M.04.334`, `P0-02-M.04.337`, `P0-02-M.04.338`, `P0-02-M.04.340`, `P0-02-M.04.342`, `P0-02-M.04.347`, `P0-02-M.04.348`, `P0-02-M.04.350`, `P0-02-M.04.353`, `P0-02-M.04.355`, `P0-02-M.04.357`, `P0-02-M.04.358`, `P0-02-M.04.359`, `P0-02-M.04.360`, `P0-02-M.04.361`, `P0-02-M.04.362`, `P0-02-M.04.364`, `P0-02-M.04.367`, `P0-02-M.04.368`, `P0-02-M.04.371`, `P0-02-M.04.372`, `P0-02-M.04.375`, `P0-02-M.04.378`, `P0-02-M.04.379`, `P0-02-M.04.380`, `P0-02-M.04.381`, `P0-02-M.04.382`, `P0-02-M.04.383`, `P0-02-M.04.384`, `P0-02-M.04.387`, `P0-02-M.04.388`, `P0-02-M.04.389`, `P0-02-M.04.393`, `P0-02-M.04.395`, `P0-02-M.04.396`, `P0-02-M.04.397`, `P0-02-M.04.401`, `P0-02-M.04.402`, `P0-02-M.04.403`, `P0-02-M.04.404`, `P0-02-M.04.407`, `P0-02-M.04.412`, `P0-02-M.04.413`, `P0-02-M.04.415`, `P0-02-M.04.417`, `P0-02-M.04.419`.

**Shared gate (5)**: `P0-02-M.04.607`, `P0-02-M.04.608`, `P0-02-M.04.609`, `P0-02-M.04.612`, `P0-02-M.04.613`.

## Checkpoint disposition

No NC5 integrated candidate was available at this checkpoint. The failing authority test and missing admission seam block integrated extensibility. No transferred ID newly closed. Rollback of this isolated test checkpoint removes only the three owned files; no persisted game-state migration or production rollback required. Next: coordinator admission/identity patch, NC6 rerun the failed case and affected integrated settlement suites, then widen to mixed cohorts and lifecycle.

## Checkpoint 2 — independent NC5 source-contradiction qualification

Tested exact coordinator commit 82c2b5b30a58b82afbc9ab5f200da241037506fb in detached worktree nc6-candidate-82c2b5b3/rebuild; common baseline and NC6 branch ancestry unchanged. Coordinator source-admission report limits correction to known structured printed weapon contradictions, while preserving historical omitted metadata and legacy receipt projection. The preceding 2ea9833b restores 12 deterministic fixtures omitted by .gitignore; coordinator reports 62/62, and reports 42/42 affected arithmetic/Parry/source damage and 1/1 historical partial-record test on 82c2b5b3. Those results are coordinator evidence, not new NC6 runs; unchanged suites not duplicated. Seven further fixture paths in preservation report remain separately dispositioned.

Independent commands (candidate worktree, Node v26.13.0, same ignored dependency junction, copied NC6-owned test/helper bytes; no shared source edits):
- node --test bot/tests/veilkeeper2/nc06-source-parity.test.mjs — original five cases 5 pass / 0 fail, 8852.3842 ms, exit 0. Former imported one-handed Katana failure now passes.
- node --test --test-name-pattern='known-source contradictions' bot/tests/veilkeeper2/nc06-source-parity.test.mjs — 1 pass / 0 fail, 17750.336 ms, exit 0. Parameterized 11 explicit contradictions (category, tier, hands, slot, trait, range, die, modifier, type, feature list, feature text) under each of imported and acquired IDs, total 22. Actual native discovery and direct preparation deny them; unchanged resources and no prepared roll. Valid omitted metadata retains printed Quick. Invalid actor, unknown target and duplicate primary/secondary rejected. A prepared valid plan creates no roll request; later burden contradiction is rejected by actual preview against the prepared request. This is not a post-delivery settlement-revocation test.
- node --test --test-name-pattern='historical Quick import' bot/tests/veilkeeper2/nc06-source-parity.test.mjs — 1 pass / 0 fail, 42230.9212 ms, exit 0. Registered native root with controlled transport and provider, historical import omitting metadata. Owner private roll, 1 Stress before entropy, prescribed draws d12=12, d12=5, d10=4, shared damage 7 to each of two NPCs. Complete read attack/cost/action settlement, life and both HP projections equal across SQLite restart and replay; no repeat dice or spend.

Seven distinct NC6 cases passed in three runs on the same candidate; only added tests run after prior results, no blanket suite rerun. No live inference or Discord. The original red gate is resolved on this candidate; recommend accept the narrow contradiction guard, not full source admission or M.02.66. The new tests reside on the NC6 branch (baseline ancestry, intentionally not a standalone all-green production candidate) and are meant to be run with the coordinator patch. Report/qualification only; no ledger or production modification.

Remaining coordinator requirements: trusted canonical source admission independent of display name and prefix, unknown/legacy text/duplicate instance/attachment and exact revision authority, malformed and unsupported descriptors, test-only positive admission seam for Quick, Health Potion and Entangling. Add full synthetic-vs-printed fixed-input settlement comparisons, source revocation after delivery, owner refusal and rollback once the real seam is available. Existing fixture tests are not proof of positive extensibility.

NC2 compulsory Stress and rest composition, NC3 No Appeal and Drag Down ordering defects, and NC4 contextual travel remain separate from this source patch; review their registered cases when NC5 integrates replacements. No duplication of NC3's two active red gates. M.02.97 mixed NPC/PC group attacks, M.02.98 independent post-hit elections, M.02.99 lethal Fear continuation, broader M.05–M.08 and populated migration still require integrated qualification. NC7 has no full candidate acceptance from this checkpoint. Owner exclusions and downtime/advancement live-Discord deferral remain unchanged. No transferred ID closed.

Rollback: remove/revert only NC6 test and report additions; detached candidate preserves the exact coordinator commit for reproduction. No state-schema or production changes. Next: NC5 canonical admission seam, integrated positive fixture comparisons and affected lifecycle/mixed-cohort qualification.
