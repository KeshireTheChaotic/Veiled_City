# NC5-01 native campaign and character source candidate (2026-12-06)

Current-native scope only. Isolated worktree nc5-native-source-fc673667, baseline fc673667, candidate d8a6a6ba2936e22a89b2a244fc4a4657770fda97. Not adopted into runtime; exact NC6 independent qualification required.

## Delivered
- Dedicated SQLite campaign and immutable permanent character sheet repository, schema version 1, single guild scope, exact configuration and sheet admission receipts, synchronous source review at both transaction edges, current owner lookup and bounded read windows. No scene control, attendance, live resources, or knowledge are created by admission.
- Scoped reviewed level-one player-safe baseline validator. Existing creation rules, domain catalog, printed weapon/armor profiles, gold and native resource plans reused. Reject missing/forged fields, conflicting source receipts, unsupported runtime effects/private data, invalid starting traits/cards and equipment inconsistencies. Not a full character builder; class/ancestry starting grants and all inventory constraints still need exact source validation. Trusted reviewed setup only, not an unrestricted player upload endpoint.
- Existing GM session, registration and bootstrap services exercise this repository under observed simulated Discord commands. Registration creates neither attendance nor resources. Separate exact snapshot review initializes resources; duplicate interaction preserves receipt.

## Validation
node --test --test-timeout=60000 bot/tests/veilkeeper2/nc05-native-campaign-repository.test.mjs: 6/6 passed (905.0925 ms). First 4/5 run exposed a test fixture retaining the pre-reopen repository; fixed by composing the source reader against the reopened handle. Final suite includes persisted read/replay, source conflicts and rollback, scoped sheet rejection, native bootstrap/restart, foreign/corrupt source rejection, observed setup commands and revoked authority. No external DB, live Discord or model inference. Syntax and staged diff checks passed. Candidate worktree clean; no tracked changes to existing runtime consumers.

## Authorized character input audit
Read-only, metadata only. 13 player and 14 GM-private files, including six JSON packages on each side. All 6 player JSONs are level one; 6 unique exact-name pair candidates, not authenticated identity matches. All six lack owner binding, explicit Hope cap, structured gold and card activation, and use string inventory. One has a non-two-card loadout. All 27 file hashes unchanged across the audit. No originals copied into Git or test DB, no GM-private content emitted. The missing/ambiguous fields remain held, pending source-backed preparation and explicit test owner mapping. No inferred mechanics or ownership.

## Remaining NC5-01 work
1. Complete source-backed current character preparation and explicit owner-reviewed import/setup admission (including class/ancestry grants and gear); preserve player/GM separation. Do not treat direct repository fixture admission as registered character import qualification.
2. Bind dedicated repository to native startup, current world/condition/export consumers, same-version snapshot/restore and lease topology. No placeholder adapters returning invented empty knowledge/condition states. No removal of startup external-source guard until affected replacements are qualified.
3. Exercise fresh empty-directory startup with exact isolated native sources, then actual observed import/setup and gameplay; independent NC6 before adoption and NC7 integrated validation. Existing candidate integration dependencies remain active.

Rollback: isolated candidate only, no production runtime/data touched. Coordinator documentation can be reverted independently. No phase closed.
