# NC5-01 Fresh native startup candidate — 2026-12-06

Candidate e54824b1138cbcf3454a77fc5fd002909191fe4d (tree 1db02dac90186b775399309c0c51918dd63d539c), parent 553d85ae; isolated worktree nc5-fresh-runtime-553d85ae/rebuild. Not adopted or release-qualified.

## Delivered scope
- Actual default native launcher opens a dedicated campaign.sqlite in the native directory, checks saved campaign/GM policy and permanent sheets, and composes the existing root. No external campaign database. Explicit GM configuration and guild lease required. Fresh Veil Exposure and authored faction pressure baselines are zero; no automatic character admission or resource setup.
- Current manifest/snapshot v2 includes all manifested native data stores, with eight mandatory core stores. Enforce distinct file identity, schema including SQLite user/application versions, exact guild, closed snapshot file set, hashes and non-overwrite restore. Restore into a new bundle and require reviewed snapshot hash at startup. Incomplete restoration cannot log in.
- Current condition-source connection requires real complete native windows and binds their hashes; supplemental contribution is absent by construction. Existing native conditions and modifiers remain authoritative. Faction identity reservations and pressure stages derive from packaged GM-private source with source hash; current private-hook protection remains.
- NC6 owner-revocation defect: forced final owner read after GM refresh, owner membership fingerprint bound into source revision, invalidate in-flight admission on observed owner/GM membership events; guard transaction and receipt. Exact independent owner-revocation and interruption fixtures retained in candidate.

## Qualification
Final focused command from repository root: node --test --test-timeout=60000 --test-concurrency=3 bot/tests/veilkeeper2/nc06-import-owner-revocation.test.mjs bot/tests/veilkeeper2/nc06-import-receipt-interruption.test.mjs bot/tests/veilkeeper2/nc05-registered-character-import.test.mjs bot/tests/veilkeeper2/nc05-native-campaign-repository.test.mjs bot/tests/veilkeeper2/nc05-fresh-native-runtime.test.mjs bot/tests/veilkeeper2/nc05-fresh-native-condition-source.test.mjs

19/19 pass, 22.395s; exit 0; no skipped tests. Four startup/persistence cases plus membership event case, one real committed Jinx condition/expiry/restart case, six repository and five registered import cases, two exact NC6 regressions. Default root with simulated Discord and provider stub opens thirteen stores, registered setup and private hook, snapshot/restore exact sheets, life, pending actions and private hook; cold replay holds. Jinx test uses existing controlled mechanical fixture and current-native condition reader, not full registered fresh gameplay. NC6 original owner-departure fixture raises its own missing-member assertion on final fetch and admits zero sheets; independent missing-result/event tests deny without that assertion. Cross-store interrupted import remains a safe held receipt, not successful recovery.

## Candidate operator contract
Required VK2_NATIVE_DIR, DISCORD_TOKEN, VK2_ALLOWED_GUILD_ID and explicit VK2_GM_ROLE_ID, VK2_GM_USER_IDS and/or VK2_GM_ALLOW_ADMINISTRATORS=1. Set shared VK2_GUILD_LEASE_DIR for packaged/custom layouts. Existing current manifests resume by default; VK2_RESUME=0 requires a fresh directory. From bot, with all writers stopped:
~~~text
node tooling/veilkeeper2/runtime-snapshot.mjs create --directory <native-dir> --guild <guild-id> --leases <lease-dir> --destination <new-snapshot-dir>
node tooling/veilkeeper2/runtime-snapshot.mjs inspect --snapshot <snapshot-dir>
node tooling/veilkeeper2/runtime-snapshot.mjs restore --snapshot <snapshot-dir> --hash <reviewed-sha256> --leases <lease-dir> --destination <new-bundle-dir>
~~~
Use returned native directory and VK2_RESTORED_SNAPSHOT_HASH for restored startup. Keep snapshots private.

## Remaining work
NC6 independently qualify exact e54824b1, including actual current-native consumer scopes and source/owner/receipt boundaries; no claim of instantaneous live Discord membership propagation. Owner and GM exports, additional world identity and audience consumers, area-specific condition rules, source-backed test-character explicit choices and missing starting grants, successful cross-store admission recovery, topology and latency remain open. NC7 actual fresh gameplay and restart qualification after integrated candidate and independent acceptance. No production sheets imported, live Discord login, production data change, or deployment. No package disposition changes.
