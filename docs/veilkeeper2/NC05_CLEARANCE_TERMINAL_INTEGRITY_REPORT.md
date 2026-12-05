# NC5 clearance continuation terminal integrity repair

Base 65fa8d89bcf532893f4cde8d2b1bfacbdacde975. Reviewed independent NC6 232a33c2 checkpoint 10: original No Appeal red case passes (1/1), 29 additional existing controls pass on exact committed source; scoped ordinary ordering accepted, new replay integrity diagnostic 0/1 fails. NC6 changed only saved terminal.band from Very Close to Far in a disposable SQLite fixture; current reader accepted it despite unchanged actual movement and receipt hash. Not an observed live exploit or actual relocation. Do not count ordinary passing cases as acceptance of replay integrity.

## Repair

Use one canonical clearTravelTerminalReceipt projection in action-store.js for terminal creation and replay. Reconstruct every terminal field from exact plan, clearance, recorded resolution and committed movement (or absent movement). Check ordered journal positions, exact reaction proof and plan/clear ancestry, actual movement request and completion, expected terminal identity, effectsCommitted, destination, reason, refs and hashes. A saved terminal cannot independently authorize or describe different travel. No schema or receipt format change, no new rules or executor, no changed legacy combined clearance path. Reject malformed terminal rather than repair it silently. Scope terminal replay, not broader no-eligible authority/selection, concurrent GM changes, multiple possible reactions or PC rolled clearance.

## Verification

On actual coordinator source, original NC5 continuation fixture extended in place (ignored local test retained, prior bytes preserved in detached fb7d96aa and NC6 candidate). No changes to existing assertions. New SHA256 90992B58DB216A2D093A9B382CFA7FC4FB7FC6C8304330DF0F4B77DA9AFF2C52. Original NC6 diagnostic fixture remains untouched in its own detached worktree. Folded its exact band mutation into the existing parameterized pass mode, plus accept/no movement mode and seven other field mutations (reason, effectsCommitted, id, movementRef, movementHash, resolutionHash, decisionHash). Six registered modes including accept, pass, out of range, unavailable, malformed, lost acknowledgement. Actual cold replay and exact restored receipt checked after each of 16 mutations; saved resource and movement state unchanged. No new duplicate permanent test.

node --test --test-timeout=120000 --test-concurrency=2 bot/tests/veilkeeper2/nc05-clearance-continuation-verification.test.mjs bot/tests/veilkeeper2/nc05-clearance-notice-verification.test.mjs

6 pass / 0 fail / 0 skip / 0 cancel, 70234.9455 ms, exit 0. Six test cases include 16 negative mutation assertions and restored replay. Previous independent 30 normal controls retained as predecessor evidence; not re-counted as new passing cases. No actual inference/live Discord. Accounting zero drift.

## Gate

Request NC6 independent review of exact committed repair, original diagnostic and affected replay/lost-ack tests. Still no full M.03.18 acceptance, transfer closure or retirement. Drag Down candidate prepared separately from 65fa8d89; must remain isolated until predecessor acceptance, then apply reviewed source patch on repaired coordinator and requalify shared dependencies. No ordinary Fear interruption/death/PC rolled clearance changes. No deployment or populated migration. Existing lane branches, original checkout, reserved NC5 audit report untouched. Scoped revert of validation only would re-open the observed integrity gap; do not downgrade/retire receipts.
