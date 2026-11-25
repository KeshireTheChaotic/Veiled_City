# Veilkeeper 2 — Resume here

Updated 2026-11-25. Read [PRIORITY_ITEMS.md](PRIORITY_ITEMS.md) for the current backlog, [PHASE_STATUS.md](PHASE_STATUS.md) for phase gates, [DEFAULT_RUNTIME.md](DEFAULT_RUNTIME.md) for startup, and [archive/README.md](archive/README.md) for historical evidence. These supersede the stale November 14 opt-in and current-root descriptions.

## Exact checkpoint

- Active worktree D:/Library/Development/Veiled_City_2/rebuild, branch rebuild/veilkeeper2-audience-first. Root is not Git; baseline is read-only. No self-merge or merge into codex/clean-ai-gm-2026-10.
- Latest gameplay commit d9cbe1c9 : scoped simultaneous party declaration lookahead; 13/13 final scenarios. Recovery commit 33174fe6 : committed roll / missing transport receipt / saved GM selection recovery; 3/3 fault tests, 2/2 affected rechecks, 21/21 regressions. Scope: P0_04_QUEUED_INTENTIONS_REPORT.md and P0_05_COMMITTED_ROLL_RECOVERY_REPORT.md. Concurrent session carryover commit fd284148 retained.
- Before editing check git status/log and staged files. Preserve unrelated README.md, bot/src/v2/rules/hope-consent-ingress.js (may be line-ending-only), untracked docs/veilkeeper2/R3_USAGE_PAUSE_20261115.json, and concurrent work. Do not reset, clean or stage unrelated files.
- Next: P0-05 explicit private owner recovery command, recorded dice before intrinsic settlement, mechanical prompt progression and uncertain delivery. P0-04 multi-owner mechanical arbitration and P0-02 broader rules/post-death continuation remain open. No P0 item has been falsely closed. Close scoped slices only; R3 remains open.
- Read AGENTS.md, four core specs and docs/AI_GM_AUTONOMY_SPEC.md before architecture changes. Owner direction: native runtime and implemented capabilities enabled by default, explicit opt-outs. No human GM narrative approval or fake mechanics.
- Actual local model performance/live deployment remain unqualified. Tests use actual SQLite and packaged rules, mocked Discord/model. Do not rerun unchanged passing tests just for new evidence. Archive completed reports while retaining immutable referenced paths. Never retire legacy tests/handlers before qualified migration/replacement.

## Operating and recovery constraints

Use the authorized desktop terminal connector, not computer use or subagents. Preserve native DB/WAL/journal and source/owner/scope/choice/publication histories. No erase-to-retry, blind resend, held entropy replay, automatic partial-store adoption or downgrade. Snapshot/restore separate verified directories; manifest/schema adoption explicitly reviewed. Native resume defaults on for valid directories; restored login requires exact VK2_RESTORED_SNAPSHOT_HASH and applicable resume settings. See DEFAULT_RUNTIME.md.

Only authorized isolated test guild and copies are eligible for live qualification; see LIVE_QUALIFICATION_RUNBOOK.md and historical handoff for exact constraints. No current login or cutover authorized by this documentation task. Never print/read out/copy token contents, assume historical processes exist, or resend guarded historical Discord message. Original November 14 operational constraints, pin, model evidence and receipt references preserved verbatim in [archived handoff](archive/checkpoints/2026-11-25-pre-consolidation/RESUME_HANDOFF.md). If usage reaches historical 98% threshold, preserve a handoff and pause until explicit resume; never redeem credits.

## Resuming with limited context

1. Read PRIORITY_ITEMS.md, then check actual git status/log and newest relevant report.
2. Inspect target source and native authority contracts, not only summaries.
3. Implement smallest coherent change; validate affected tests; commit exact owned paths; update priority register and phase status; retain evidence. Do not close R3–R8 prematurely.
