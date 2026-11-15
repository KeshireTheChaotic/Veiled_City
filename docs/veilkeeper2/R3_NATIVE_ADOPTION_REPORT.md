# R3 native action-store adoption

Status: complete for the dedicated native store schema transition; R3 remains open. Production unchanged.

Delivered: one shared schema definition used by native store creation and offline migration; read-only inspection/dry run; native7/native9 to native12 adoption; consistent SQLite backup; fsynced immutable recovery receipt before schema commit; compare-and-swap source fingerprint; exclusive write transaction; guarded logical rollback; native administrative CLI. No feature-specific handler, state patch or AI-facing capability was added.

Existing actions, owner consent, costs, Hope/PC state, Fear and all native event payloads retain their logical content. New tables start empty. Missing campaign Fear is never guessed or initialized. Dry runs and rejected operations preserve database bytes. Rollback restores the original logical schema/data, not the original physical SQLite page layout. It refuses any newer state/schema change, including entropy/event records, and never overwrites a live database with its backup. Backup and receipt artifacts are retained for recovery/audit, including failed attempts.

Verification: **612/612 tests passed across81 affected v2 files**,462359.1591ms; frozen inputs unchanged. Eight new cases cover populated7/9 layouts, pending actions, actual delivered owner consent/spent-Hope cold replay, native Fear preservation, stale/unknown schemas, post-write revocation, backup tampering, rollback after new gameplay and simultaneous adoption attempts. One earlier fixture failure referenced a source authority not exposed by the root; corrected using the actual native registry/canonical authority. The failure log is retained. No legacy suite or live Discord/model test ran.

Modified implementation: `rules/action-schema.js`, `rules/action-store.js`, `rules/rules-store-adoption.js`, `tooling/veilkeeper2/adopt-rules-store.mjs`; replacement coverage: `r3-rules-store-adoption.test.mjs`. Exact source/test/data/log hashes: `R3_NATIVE_ADOPTION_EVIDENCE.json`.

Usage from the repository root: invoke `node bot/tooling/veilkeeper2/adopt-rules-store.mjs --db PATH` for a read-only preview. Applying requires `--apply --offline --backup NEW_PATH --receipt NEW_PATH --expected PREVIEW_FINGERPRINT`; rollback requires `--rollback --offline --receipt RECEIPT_PATH`. Stop the application first. These are native administration, never model tool parameters. Keep backup/receipt files admin-private. This task ran these operations only against isolated test stores.

This does not qualify conversion of the deprecated campaign database, cross-store adoption, all reaction/roll controllers or full Daggerheart parity. No deployment, default runtime enablement or old code removal occurred. Next R3 work: finish condition failure-window qualification and the native consequence/finalization controller, then remaining shared mechanics and cross-store acceptance.
