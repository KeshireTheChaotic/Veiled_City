# Native mechanics consolidation — baseline

## Review snapshot

- Active rebuild branch `rebuild/veilkeeper2-audience-first` from `90cf54c26ee62a8eca4be957360235caac0cca2d`. Owner approved NC0 queue supersession, confirmed the legacy writers stopped, and assigned NC0 sole integration ownership.
- The [before-transition inventory](NC0_COORDINATION_INVENTORY_20261204.json) pins 469 changed paths, 24 source and document hashes, 475 acceptance rows, and the registered legacy worktrees. The original index held no staged content changes. The old branch and eight M.02 worktrees were preserved.
- The [review overlay](<C:/Users/Keshi/.codex/visualizations/2026/12/05/01a243d7-124a-7742-8eff-fdacf6fff01a/NC_BASELINE_REVIEW_OVERLAY.zip>) captures 472 exact file versions against the base commit. SHA-256 `f05b8c304ea00caceb91bf5e4d22ba5f8afb88d212fa907c9a4afdf1ed58485a`. Its manifest records each file’s SHA-256, size, the base commit and legacy branch heads. Every archived file was checked against the manifest. The archive excludes an unrelated runtime example configuration and transient regression log. It preserves mixed existing work for review and predates the reconciliation of the multiplayer core’s ammunition wording.
- Rules source is local Daggerheart SRD 2.0 and approved Veiled City house text. The 326-profile weapon catalog, equipment sources and holds, native feature definitions/operations, printed-condition and resource rules, and their existing test fixtures are represented in the archive or base commit. The source rows and acceptance dependencies are carried by the [transfer ledger](NC_TRANSFER_LEDGER.json).

## Common lane commit

The review overlay fixes the bytes for comparison and recovery. **The common integration commit is pending.** A detached candidate worktree was created from the original HEAD. Reconcile the selected source and receipts there before staging. Shared runtime files carry independent P0-02-N witnessed-narration and P1 changes. Review those hunks separately and keep unrelated work and all unselected legacy branch deltas in their existing checkouts. Avoid importing older branches solely because they contain commits absent from the rebuild.

The queue, ledger, and [lane contracts](NC_CONTRACTS.md) are available locally. Lanes can continue read-only preparation. NC0/NC5 release writes after the common commit is pinned and its scoped regression has passed. P0-02-N, P0-05, R3, R8, populated migration and release keep their independent acceptance.

## Queue verification

`node bot/scripts/veilkeeper2/priority-accounting.mjs --runnable` selected P0-02-N and P2-04-D through P2-04-G. Both tests in `bot/tests/veilkeeper2/nc00-priority-transition.test.mjs` passed, exercising original row and evidence retention, terminal supersession versus coverage counts, cold-process selection, an accidentally reopened descendant, and a missing parity transfer. Fixed-RNG and focused native regression results are separate from the queue checks.
