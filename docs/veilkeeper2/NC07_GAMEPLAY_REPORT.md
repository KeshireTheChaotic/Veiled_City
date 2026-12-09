# NC7 gameplay report (cc branch checkpoint)

Lane history lives on `nc/07-gameplay` (36ab2015). This file holds only the cc-branch checkpoint.

## NC7-01 live acknowledgement attempt, 2026-12-08 — partial (human side blocked)

Base 5b08ccb5. Scope: test guild 1467249344947159291, #gm-log, synthetic archivist packet (sha256 75ee3d2e…), fresh isolated native dir under the worktree's `.reports/nc07-cc-live-01/` (ignored), shared guild lease, ChatGPT OAuth selected (gpt-6.2-sol medium, cap 10). Codex usage before start: primary 0%, secondary 75%.

What ran (real Discord, no model calls):
- Native bot started from this worktree with the restricted qualification guard (timing-only wrapper, committed as `bot/scripts/veilkeeper2/nc07-cc-live-timing.mjs`; no source change). Login plus first guard audience read: guild GET 206 ms, then parallel channel/members/roles about 200 ms, so one full read took 419 ms. Guard `active`, no interactions, closed cleanly after 417 s. Model calls 0; messages sent 0.
- Read-only REST copy of one full audience read (forced guild GET, then parallel channel, member list, roles), run twice back to back 10 times: single read min/median/max 277/349/616 ms; two reads 568/726/1103 ms; all 200.
- Member-list rate limit: 10 requests per 10 s (bucket header). Each full audience read uses one request. Exhausting it gives the guard stage `rest_rate_limit`, not `rest_ack_response`, so a rate limit does not explain the Review-09 stage.

Not achieved: no interaction was sent, so no live intake-to-deferReply timing and no direct check of the acknowledgement.
- Chrome is signed in as a guild member who cannot see #gm-log (view denied for @everyone). The authorized reader is the guild owner account. The guard requires #gm-log and that exact reader list, so the Chrome account cannot be used.
- Computer-use access to the Discord desktop app got no response: the approval card timed out with the owner away.
- The built-in browser is not signed in. No channel permissions were changed.

Finding: real two-refresh cost (median 0.73 s, max 1.1 s) leaves about 1.9 s of the 3 s interaction deadline. Two refreshes on their own are not supported as the cause. Expiry would need a further stall of about 2 s (SDK queue, synchronous SQLite work, or gateway lag). Another live possibility: a second gateway session using the same token (the legacy bot shares the `.env` token) acknowledges first, giving 400/40060. The retained `4xx` class cannot tell these apart.

Proposal e234af27 (`NC7 proposal:`): on the first acknowledgement failure, keep the exact 4xx status and an allowlisted Discord error code (10062, 40060, 50035, 50001, 50013). No body, URL, token or IDs are kept. No retry, authority or timeout change. Keep the second refresh. Tests: `node --test --test-timeout=120000 --test-concurrency=1 tests/veilkeeper2/nc05-restricted-discord-qualification.test.mjs` passed 35/35 (3 new cases). The 10 other guard-dependent nc05/nc06 restricted suites passed 29/29.

Next: with the owner at the desktop app (or the owner account signed in to a browser), from `bot`, run `NC7_OUT=<ignored .reports dir> NC7_RUN=<fresh> node scripts/veilkeeper2/nc07-cc-live-timing.mjs`, run `/vc-gm qualification-import snapshot:75ee3d2e…` in #gm-log, and read `timing.jsonl` plus the retained status/code. Before launch, confirm no other process uses the bot token.

## Checkpoint cc-02 — live owner-driven run (2026-12-08, coordinator-driven)
Owner instruction: use the keshire account (512114528889339919) and automate via the Discord desktop app. Launcher `nc07-cc-live-timing.mjs` at fa6c247c (readers = keshire only; keshirechaotic overwrite added then removed same day), fresh native dir `.reports/nc07-cc-live-02/native-a`, no other bot process, 0 model calls.
- `/vc-gm qualification-import` (reviewed snapshot 75ee3d2e…): acknowledged at 1,756 ms (callback 204), private reply at 5,396 ms; sheet admitted.
- `/vc-session start` (no options): acknowledged at 1,388 ms (204), reply at 5,372 ms; session and restricted party channel saved. First live pass of the step that held in review-08.
- `/vc-gm register-character`: first audience read `GET guild` took 2,213 ms; guard passed at 2,559 ms; second full audience refresh before the callback; callback sent at 3,057 ms → 404 (expired interaction), guard stopped fail-closed (`defer`, `after_response`). Discord showed "The application did not respond". No retry.
- Cause demonstrated: two serial full audience reads before the acknowledgement leave ~1.3–2 s of slack; one slow Discord read exceeds the 3 s deadline. Normal reads are 110–430 ms.
- Remedy to propose (NC5-owned file): acknowledge (ephemeral defer) as soon as the first complete audience check passes, and keep the second full refresh before any effect, reply or state write. Authority is unchanged; only the order of the invisible defer moves. Needs NC6 independent check, then a fresh live run.

## Checkpoint cc-03 — live rerun with early deferred acknowledgement 40788d08 (2026-12-08)
Fresh dir `.reports/nc07-cc-live-03/native-a`, keshire via Discord desktop app, 0 model calls.
- Acknowledged (ms after gateway): qualification-import 1,179; session start 1,243; register-character 825 (previous run: expired at 3,057). Bootstrap-preview, bootstrap-review (snapshot 1a3ec1a0…) and session present also succeeded. All callbacks 204, no guard errors through attendance.
- Player message in #gm-log: guard passed at 1,289 ms. Intake then made 12 channel-history reads, each wrapped in full audience refreshes (134 REST reads in 32 s: guild 40, channel 40, members 27, roles 27). Four reads took 1.6–2.6 s, consistent with member-list rate pressure (10 per 10 s). At 32.5 s, `native_error` stage `message_intake` with an empty message; guard stopped; no provider call, no reply. Bot closed cleanly.
- Next: diagnose why message intake loops over channel history and what failed at 32.5 s. Hypotheses: the history read loop does not terminate, or each read re-runs the full audience check so a rate-limited read exceeds an intake budget. No retry was made.

## Checkpoint cc-06 — first live GM reply (2026-12-08, NC0, complete)
Coordinator 7b44de35: NC7 686bc13a and b05f1760, plus NC6's epoch fix (NC6 checks 0a0d928d and cb5fa1aa). Fresh dir `.reports/nc07-cc-live-06/native-a`. Owner account keshire, sending through Claude in Chrome on the local Windows Chrome; replies read as page text. 1 model call (ChatGPT OAuth).
- All six setup commands acknowledged (callbacks 204) and replied: import, session start, register-character, bootstrap-preview (snapshot 2690dbcd…), bootstrap-review, present.
- Player message (synthetic archive line): the GM reply was posted 7.6 s after gateway arrival, a grounded attendant scene with no mechanics invented. Discord REST for the turn: 1 message GET, 1 POST, 5 guild, 5 channel, 4 member lists, 4 roles. No non-2xx, no rate-limit events, no native errors. Closed cleanly via STOP.
- Prior runs: cc-04 hit the member-list rate limit; cc-05 hit the message-GET limit after the model call.
- Next: multi-turn play including a roll and an owned-item use, within ≤30 model calls.

## Checkpoint cc-07 — live run 07 diagnosis (2026-12-09, NC7, complete)
Coordinator 2e0d8182, evidence `.reports/nc07-cc-live-07` (timing.jsonl, console-a.txt, native-a). The bot was not run for this diagnosis.
- Turns 1–4 published, turn 5 published_notice. Discord transport stayed healthy (no rate limits, no guard stops).
- B, `/vc-roll pending` not acknowledged: runtime defect, router scope. `pending` is a baseline schema subcommand that no native handler claims. `discord-interaction-router.js:76` handed it to `handleOtherCommand`, which native-start (`native-start.js:130`) sets to `async()=>false`, so nothing replied. The timing log shows no request after the guard passed. NC7 proposal 8afd37e3 sends the router's existing private denial when the fallback returns falsy. Test nc07-unhandled-command-ack fails before the fix and passes after. 201/201 regression tests pass. Follow-up for the coordinator: drop the unhandled baseline `vc-roll` subcommands (pending, menu, result, request, duality, damage) from `command-definitions.js`.
- A, no native roll offer: runtime gap (coordinator-owned authority), plus a prompt gap (NC4).
  - In `native-no-roll-authority.js:475` `context()`, the only owner-roll options are movement, attack, condition recovery, field-gear, project and Blaze. Movement and attack need an encounter, and `ranges()` returns [] without one (line 64).
  - The archive scene had no encounter and the PC had no field gear, so the option list was empty. `native-intent-adjudication.js:18` then returned null without making an intent call, and no ordinary roll could be prepared.
  - The narration model then improvised a dice request in prose. `conversation-instructions.js:10` forbids fabricated dice but not asking the player to roll and report a total.
  - Change needed: add a generic ordinary action-roll option (trait, Difficulty, stakes, Experience offer) for an explicit uncertain owner action outside encounters, routed through the existing adjudication → `ordinary_roll.prepare`. NC4 adds an instruction: never ask for player-reported dice; without a native roll, leave the attempt open.
- C, potion use gives the notice: test-harness scope. The likely cause is the inference call budget, not paraphrase.
  - The launcher defaults to `VK2_MAX_TURNS=10` (`nc07-cc-live-timing.mjs:31`).
  - World authoring used 2 calls (recorded in knowledge.sqlite metrics). Turns 1–4 then used the remaining 8.
  - On turn 5, `provider-budget.js:8` threw. `discord-turn-runner.js:197` turned the error into the operational notice without reporting it. The turn took 4.2 s with no provider latency (other turns took 6–24 s).
  - Also, HP is 0 marked, so a Minor Health Potion has nothing to clear.
  - Changes needed: raise `VK2_MAX_TURNS` for multi-turn runs (still ≤30), and let the runner report the swallowed generation error (stage `native_generation`) via `onRelatedError`. Rerun the potion use with HP marked.
- Model calls in run 07: 10 (at the budget). The databases record only the 2 world-authoring calls; the 8 turn calls are inferred because the turn runner does not persist `metrics.modelCalls`.
- Next: rerun on a coordinator build with 8afd37e3, VK2_MAX_TURNS 20–30, a marked HP box, and an encounter or a registered ordinary-roll path.
