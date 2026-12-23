# NC5 source-admission checkpoint

Base: 2ea9833b608d8a782de6640916180dc486df37e3. Coordinator-owned source only. Common lane baseline d16f892b remains unchanged. Applies the narrow contradiction guard reviewed in NC05_INTEGRATION_REPORT.md; not general source admission completion.

## Change

In sheetWeapons (pc-attack.js), after attachment validation and damage-type normalization, look up the existing canonical printed entry. Reject an explicitly contradictory stat, category, tier, burden, slot, or feature declaration. Preserve the stricter acquired-ID guard, attachment checks, existing projected fields and item hashes, and historical omission compatibility. Discovery and exact-weapon qualification both consume sheetWeapons; no per-content handler, source map, new operation, new rules, schema or receipt format. SRD 2.0 pp.55-69,76-77; Modern Equipment House Rules. Printed alternate damage types still use existing normalization.

The guard only handles known structured weapons with explicit contradictory fields. It does not establish canonical authority for unknown identities, legacy text, or incomplete historical records, nor resolve duplicate item IDs, attachment ownership, test-only admission, or all migration/replay cases. No unverified imported record gains new authority from this change. No transfer row closed.

## Actual coordinator verification

Node v26, matching dependency junction; no inference, live Discord, or production.
- node --test bot/tests/veilkeeper2/nc06-source-parity.test.mjs: 5 passed, 0 failed, 8610.2026 ms. Exact NC6 9f150763 test and helper bytes copied locally for verification; no override and no modifications to NC6-owned files or branch. The formerly failing malformed Katana discovery now offers zero Quick options. Positive source, renamed unadmitted copy, secondary Entangling, and registered Health Potion owner/replay controls pass. Independent NC6 sign-off on the committed candidate remains due.
- node --test --test-concurrency=2 bot/tests/veilkeeper2/p0-02-m02-source-damage.test.mjs bot/tests/veilkeeper2/p0-02-m08-fixed-rng.test.mjs bot/tests/veilkeeper2/p0-02-m02-parry.test.mjs: 42 passed, 0 failed, 149.0912 ms.
- node --test --test-name-pattern='Invigorating uses the claimed' bot/tests/veilkeeper2/r3-native-owner-action-roll-plans.test.mjs: 1 passed, 0 failed, 55616.7527 ms. Historical partial-record regression.
- Catalog-wide in-memory projection probe: all 326 pinned weapon rows project; 3260 mutations (one each of category, tier, hands, slot, trait, range, damage die, modifier, damage type, and forged features) rejected. Alternate physical/magic rows tested with invalid type rather than rejecting supported alternate representation. This is helper-level coverage, not 3260 registered actions.

## Handoff

NC6: rerun the unchanged registered test on this commit, extend explicit mismatch and valid legacy provenance checks through preparation and settlement, and qualify full source admission plus test-only fixture seam. NC1: current bb451b55 catalog expands weapons from 326 to 338, including 12 printed wheelchair rows. Do not merge that expansion until historical M.02 denominators and newly imported profile deltas are accounted for without inherited qualification. NC2 4b6714aa adds rest composition candidate; NC3 c9023101 exposes staged travel ordering defect; NC4 b1073cd7 preserves semantic controls. These are separate integration slices. No new source or test retirement, no closure of parity or release. The ignored NC6 files in the coordinator are exact verification copies, not staged; original NC6 branch owns them.

Rollback: revert this scoped source/report commit, no state schema migration. Historical receipt readback across populated-save migration remains a separate acceptance gate.
