# NC5 integration candidate (cc) — 2026-12-08 — complete

Branch `nc/05-candidate-cc`, base coordinator `5b08ccb5`. Coordinator has since advanced to `82bad8ea` (ledger/priority files only, no overlap with this series).

## Merged (independently qualified by NC6 on the exact SHA)
- `c5eedffe` (NC5 recovered GM defer test evidence), qualified by NC6 `766ce35d`. Merged as `5ab06d74` with `--no-ff`. The diff against base is two files: `bot/tests/veilkeeper2/nc02-aggregate-bouncing-recovered-gm.test.mjs` (+defer mode, 3 lines) and `docs/veilkeeper2/NC05_RECOVERED_DEFER_AUTHORITY_20261207.md`. Both test files are byte-identical to `c5eedffe`. The peer-preattack boundary change was already adopted as `3f6bf671`. No runtime change.
- Test on the merged result: `node --test --test-timeout=400000 bot/tests/veilkeeper2/nc02-aggregate-bouncing-recovered-gm.test.mjs` gave 3/3 pass (retain 201.1s, drift 200.5s, defer 199.8s), 0 fail/skip/cancel, exit 0. The unchanged peer-preattack file was not rerun.

## Already adopted (no action)
- `db6dd1e0` (combined standing+clearance) and `78b3f53b` (combined Help) are both already ancestors of `5b08ccb5`.

## Skipped (no NC6 independent qualification on the exact SHA)
- NC2 `d004f227` (prospective plan) and `461ba1cb` (activation, paid attack, mixed settlement), plus NC5 `4123fc76`. NC_CONTRACTS still lists "NC6 independent plan/fault/authority and changed activation/settlement" as pending, and no NC6 commit cites these SHAs. Note: both NC2 commits have merge-base `d16f892b`, so they need a rebase or merge review against current coordinator before adoption.
- NC7 `36ab2015` and the other NC7 commits are evaluation evidence, not product candidates.

## NC5-01 legacy runtime dependencies (fresh native start)
A static import-graph walk from `bot/src/v2/native-start.js` (310 modules) and from `register-commands.js` found:
- No path to the legacy engine (`src/index.js`), the legacy DB (`src/db.js`), or `legacy-readonly-repository.js`. No legacy DB environment variable is read. A fresh native start (`e54824b1`, adopted) opens only native stores.
- Remaining legacy couplings, none of which blocks a fresh start:
  1. Dual-path historical readers taken when the repository is not the current native repository: `rules/condition-history.js:26`, `native-root.js:161`, `native-feature-rolls.js:424`, `rules/action-store.js:481`, `native-session-setup.js`. Consumers: 25 current test files and fixtures that build roots on `openLegacyReadOnlyRepository` (for example `nc02-typed-defense-fixture.mjs`, `nc06-mixed-lethal-fixture.mjs`). Removing these first requires migrating those fixtures to `native-campaign-repository`.
  2. `v2/command-definitions.js` deep-copies and filters the legacy schema builder `frameworks/discord/command-definitions.js` for registration only.
  3. The `start:legacy` / `register:legacy` package scripts, the legacy `src/index.js` tree, and the `VK2_NATIVE=0` hint text. There is no native consumer, but `r6-native-start.test.mjs` asserts the hint and `package.json` is shared.
- Removed: nothing. No item has proof of zero current-native consumers together with replacement coverage, so removal is deferred.

## Next
NC6 should independently qualify `d004f227`/`461ba1cb` after they are rebased onto the coordinator. After that, migrate the legacy-repository fixtures (item 1) family by family, then retire the historical reader branches.
