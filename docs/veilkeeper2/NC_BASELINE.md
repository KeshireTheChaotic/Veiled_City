# Native mechanics consolidation — baseline

**Later owner scope ruling (2026-12-06):** P2-04-D is terminal Superseded; the original runnable list below is historical. See NC_CONTRACTS.md. Native qualification remains.

## Review snapshot

- Active rebuild branch `rebuild/veilkeeper2-audience-first` from `90cf54c26ee62a8eca4be957360235caac0cca2d`. Owner approved NC0 queue supersession, confirmed the legacy writers stopped, and assigned NC0 sole integration ownership.
- The [before-transition inventory](NC0_COORDINATION_INVENTORY_20261204.json) pins 469 changed paths, 24 source and document hashes, 475 acceptance rows, and the registered legacy worktrees. The original index held no staged content changes. The old branch and eight M.02 worktrees were preserved.
- The [review overlay](<C:/Users/Keshi/.codex/visualizations/2026/12/05/01a243d7-124a-7742-8eff-fdacf6fff01a/NC_BASELINE_REVIEW_OVERLAY.zip>) captures 472 exact file versions against the base commit. SHA-256 `f05b8c304ea00caceb91bf5e4d22ba5f8afb88d212fa907c9a4afdf1ed58485a`. Its manifest records each file’s SHA-256, size, the base commit and legacy branch heads. Every archived file was checked against the manifest. The archive excludes an unrelated runtime example configuration and transient regression log. It preserves mixed existing work for review and predates the reconciliation of the multiplayer core’s ammunition wording.
- Rules source is local Daggerheart SRD 2.0 and approved Veiled City house text. The 326-profile weapon catalog, equipment sources and holds, native feature definitions/operations, printed-condition and resource rules, and their existing test fixtures are represented in the archive or base commit. The source rows and acceptance dependencies are carried by the [transfer ledger](NC_TRANSFER_LEDGER.json).

## Common lane commit

The isolated source and queue baseline is `d16f892b8e660b726f04ad37f56c18ada48e1d65` on `nc/00-integration` (tree `7b5b0c04e6dcea2d616d79f79a64d3bd3bbf4738`). It contains 435 reviewed paths, with the intended existing native source and checkpoint evidence, queue transition, ledger, and draft contracts. Its parent is the original rebuild HEAD. The candidate separates P0-02-N witnessed narration from the shared registration and publication paths and leaves that package open. The active rebuild still carries its pre-existing P0-02-N work and in-progress status. Earlier M.02 branches and their uncommitted evidence remain preserved for comparison. No legacy branch was merged.

| Pinned source | Git blob |
| --- | --- |
| SRD inventory catalog | `e432aa3625503916afa0ece2f1e13c7caac0118a` |
| Native feature definitions | `f1b06cf0e64208b161c906004a6b86edc63f351b` |
| Native feature operations | `117cf80218875af5ce3b7ce11f36118b939e7027` |
| Native feature holds | `14ebaa962ede2009f0f4f448d69e91b80dbf21ec` |
| Modern Equipment House Rules | `8b596ec2742c71d107aaf12553540718aee11934` |
| Local SRD 2.0 source index | `a60d919d922ec7582c34d30fe8b638b8161db585` |
| Transfer ledger at the source baseline | `9a5b1d048df182dbdfa6934ed52c5c32d8e7f0e5` |
| Published transfer ledger with detailed entry gaps | `f7c94d88543f795c3cbacafb82143b9288f2abd2` |

NC0 approves this commit as the common start for the isolated lanes named in [NC_CONTRACTS](NC_CONTRACTS.md). P0-02-N, P0-05, R3, R8, populated migration and release keep their independent acceptance. The coordination documentation commit adds the approved pin and claims without changing the source baseline.

## Queue verification

`node bot/scripts/veilkeeper2/priority-accounting.mjs --runnable` selected P0-02-N and P2-04-D through P2-04-G from both checkouts. Priority accounting has zero drift. Both tests in `bot/tests/veilkeeper2/nc00-priority-transition.test.mjs` passed on the pinned commit, exercising 475 original rows, 223 superseded rows, coverage counts, cold-process selection, a reopened descendant, and missing parity transfer.

## Native checks

- Native root import passed in the isolated candidate.
- The three retained M.01 cases passed on the pinned commit. They cover printed damage and thresholds, a registered hit with one damage claim and Minion defeat, and a registered miss without damage.
- The broader local regression reported passing results for the 13 fixed-RNG arithmetic comparisons, five saved action comparisons, and four incoming damage comparisons. The full combined result is tracked separately. Those cases leave broader source and comparative acceptance open in NC6. No actual model, live Discord, populated migration, or production checks were run for NC0.
