# NC5 fixture preservation checkpoint — 2026-12-04

Coordinator base: 2febb82fb0e3ffecff8cdfafcb5eff6e091f09ad. NC0 integration owner only. This restores existing acceptance evidence before replacement integration; no runtime source, rules, ledger status, lane branch or production changes. Common lane baseline d16f892b remains immutable.

## Restored exact files

The root .gitignore excludes /bot/tests/; the missing fixtures existed locally in the original checkout but were not tracked at the baseline. Force-add only these twelve reviewed files, not the directory or unrelated evidence. Each copied file matches the original SHA-256 and NC5 prior audit hash.

| Path | SHA-256 |
| --- | --- |
| bot/tests/veilkeeper2/p0-02-m-house-reconciliation.test.mjs | 83F79FFC0AF9283E5BBD4F5F55F3D0BD85633FBA874F31070E7AF0BE6066112B |
| bot/tests/veilkeeper2/p0-02-m02-narrative-weapons.test.mjs | 74F3A28984175B5D4627BEDCF77442EE306C70DD87628C843A16DFAE42CA22AF |
| bot/tests/veilkeeper2/p0-02-m02-parry.test.mjs | 972B9994337C2352A75AC7B02DF84CB28F7A2527E9A9253E6E582B3C05B5B1A1 |
| bot/tests/veilkeeper2/p0-02-m02-source-damage.test.mjs | AEA2F60F55F63EA82582CC86FD5D7280CEE1325020B526B924D5A8D6B0632626 |
| bot/tests/veilkeeper2/p0-02-m04-contextual-field-rolls.test.mjs | 292EB9CCF8A16B20EBC256DBA9797333A57C69E87D6A10FD008CD3D59305DB4F |
| bot/tests/veilkeeper2/p0-02-m04-environmental-equipment.test.mjs | EF72F9B78B1AB7C3E57F1E9C32B5119016A9887F7677EA6FB5AB9193F38379CF |
| bot/tests/veilkeeper2/p0-02-m04-equipment-attachments.test.mjs | 07DFCACF9403725200852C42D8DA06546B8C7DFD9CF10655910BDD45D5AC6212 |
| bot/tests/veilkeeper2/p0-02-m04-exchange-provenance.test.mjs | 4A2E11416E41E68D1F8FE77B315035790AA96A54B4DD9B09138BDE1500DA03D9 |
| bot/tests/veilkeeper2/p0-02-m04-legacy-storage-location.test.mjs | 810C7EF3C11D60F9CE0A2EAAB8229477103738A9C681A9BD21FBBE198E9A4424 |
| bot/tests/veilkeeper2/p0-02-m04-modern-field-gear.test.mjs | C0CAD2A8F16110AB9C9E0495C25A5815444EBAF706CE931539BAC443E6157FE4 |
| bot/tests/veilkeeper2/p0-02-m04-storage-ancestry.test.mjs | 478FE15E3060E330A5EA42CA75C13302916D1A56DF5A315214C553137D7397DC |
| bot/tests/veilkeeper2/p0-02-m07-horde-source.test.mjs | A1BCBDC71DCEB37033BB6E7332607AB5F71690C4093A987466B4B76B5BAB8EF5 |

## Actual verification

From the coordinator checkout, Node v26.13.0, matching package-lock and existing dependency junction: node --test --test-concurrency=2 followed by the twelve exact paths above. 62 tests passed, 0 failed, 0 cancelled, 0 skipped, exit 0, duration 84163.2088 ms. Fixture transport and deterministic mechanics only; no actual inference or live Discord. The tests preserve source, attack, Parry, narrative items, contextual rolls, environment, attachment, exchange, storage and Horde acceptance. No claim that these are 62 new coverage obligations or that any transferred ID is closed.

## Remaining seven paths

| Path | Disposition |
| --- | --- |
| p0-02-m04-character-import-roundtrip.test.mjs | Reconcile differing scene-store dependency; preserve original test. |
| p0-02-m04-equipment-snapshot-restoration.test.mjs | Reconcile snapshot/source/scene dependency differences; coordinate populated-save gate. |
| p0-02-m04-field-barter.test.mjs | Reconcile inventory-exchange difference; retain separate actual-model artifact and usage hold. |
| r3-native-interrupted-action-ancestry.test.mjs | Separate R3/recovery gate; preserve and refer to coordinator, no mechanical transfer closure. |
| r3-qualification-provider.test.mjs | Separate provider qualification gate; preserve. |
| r3-native-witnessed-narration.test.mjs | Separate P0-02-N feature, omitted runtime dependency; preserve outside NC5. |
| r1-turn-store.test.mjs | Original two-byte empty file; no test evidence; retain original and investigate provenance in R1 if needed. |

## Handoff

Next: source-admission adapter with exact canonical printed identity and current owned instance authority; preserve valid historical receipt hashes and reject explicit mismatch. NC6 imported Katana red case remains unresolved. No shared executor or fixture admission changes made here. Review three dependency-sensitive mechanics fixtures before final integrated parity. Rollback: revert this scoped test/evidence commit only; no state migration. The untracked NC05_INTEGRATION_REPORT.md remains untouched for audit ownership.
