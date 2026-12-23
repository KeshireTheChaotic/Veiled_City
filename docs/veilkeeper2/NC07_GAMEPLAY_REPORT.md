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

## Checkpoint cc-08 — live run 08 diagnosis (2026-12-09, NC7, complete)
Run nc07-cc-live-08b on coordinator a38aadb0 (VK2_MAX_TURNS=25). The live bot was not rerun for this diagnosis.
- Roll buttons in the party channel (blocking). The notice is published to the audience of the owner's original declaration (`discord-roll-notices.js:43`, R3 f44b8a7c "Original authored roll audience"). The owner-roll lifecycle, however, requires the owner to be the sole reader at every step: option discovery (`native-no-roll-authority.js:46`), GM roll pass (`rules/gm-attack-decision.js` capturePass), recovery, renewal and narration. Before the fix, `discord-roll-commands.js` scope(), recovery, renewal and narration also required channel kind `private`. The restricted qualification may only use #gm-log (NC_CONTRACTS owner authorization 2026-12-06), which is bound as kind `party` with the owner as its only reader. So the notice and buttons appeared there, but every click was refused.
  - Fix: a party channel whose only reader is the owner counts as the owner's roll audience. This applies only in the exact channel the notice was published to, and the channel keeps its `party` mode (no private/party substitution). Every owner, actor-control, scene, permission, single-recipient and exact-message check is kept. Files: `discord-roll-commands.js`, `native-feature-rolls.js` (recovery and renewal routes), `native-roll-narration.js` (consequence route and audience).
  - Multi-player party channel: no owner roll is offered at all (`native-no-roll-authority.js:46`), so no notice and no buttons are published. The fix therefore does not create dead buttons for real play. Offering owner rolls in multi-player party channels is pending an owner ruling and is not implemented.
- Guard stop after the second denial (intended fail-closed, not changed). The router's `deny()` sends a content reply (type 4). The guard verifies a fresh audience (guild, channel, members and roles GETs) before any content acknowledgement; only a type-5 deferral uses the entry check. On the second click the roles GET took 2226 ms, and the callback started 2933 ms after the gateway delivered the interaction. Discord answered 404 (expired interaction). The guard stops on any failed acknowledgement write (`rest_ack_response`), so it stopped. The trigger was the routing refusal combined with a slow Discord read. Optional hardening, not proposed: `deny()` could defer first.
- Fear roster error (relevant, setup omission). The session was started without the `campaign-roster` option, so no campaign roster or Fear pool exists (`vk3_fear_pool` is empty in native-a). After the notice was published, GM roll arbitration `ensureCampaignFear` failed (`rules/action-store.js:476`), so no GM roll pass was recorded. Even with the routing fix, Roll and Use Archivist would then be refused (`rules/owner-roll-controller.js:90`, `pending-experience-offers.js:45`). Next live run: pass `campaign-roster` with the reviewed PC ID at `/vc-session start`.
- Tests: nc07-ordinary-action-roll adds three router-driven cases: a sole-owner party channel (Use Archivist, then Roll; another member is refused), a failed roll in the party channel, and a two-player party channel (no roll offered, no buttons).
- Results:
  - nc07-ordinary-action-roll: 10/10.
  - r3-native-roll-narration: 34/34, about 62 min; it needs `--test-timeout=0` because a 25-minute limit kills it, and baseline a38aadb0 behaves the same way.
  - r3-discord-roll-notices: 10/10.
  - r3-owner-roll-controller: 7/7.
  - nc07-unhandled-command-ack: 1/1.
  - r3-native-owner-action-runtime: 52/57. The 5 failures are the contextual Advantage/Disadvantage and revoked-evidence cases, which fail identically at baseline a38aadb0 (0/5) in this environment.
  - No model calls.
- Next: live run 9 on this proposal, with `campaign-roster` set at session start.

## Checkpoint cc-09 — live run 09 diagnosis (2026-12-10, NC7, complete)
Run nc07-cc-live-09 on coordinator 11c21aeb (VK2_MAX_TURNS=25, session started with `campaign-roster`). Diagnosed from the stored state in native-a; the live bot was not rerun.
- Worked: turn 1, the full ordinary-roll loop in the sole-owner party channel (catch-all → Use Archivist for 1 Hope → Roll Instinct 22 vs 10, Success with Fear, Fear pool 2).
- Defect: turns 3 and 4 got no roll offer.
  - (a) `action.roll_ordinary` was not in the option list, and intent adjudication did not run. `native-no-roll-authority.js` `context()` returns no options while the owner has a pending ordinary roll (`pendingRollMetadata`), and `native-intent-adjudication.js` then makes no call.
  - (b) No arbitrator decision exists; this is not the model's choice.
  - (c) The turn-1 request stayed `awaiting_consequence`. `native-gm-roll-consequence.js` settle() returned null before the GM move inference, because it required the turn's narration delivery to be in mode `private`. No `gm-stress-selection` opportunity or decision exists in knowledge.sqlite. The fiction-only commit in `rules/gm-roll-consequences.js` delivered() had the same private-only check. So the open GM consequence blocked every later owner roll offer. Fear itself does not gate offers; the one-pending-roll rule is intended.
- Fix: GM consequence settlement accepts the sole-owner party channel, keeping its mode. All single-recipient, channel and exact-delivery checks are kept. This was the remaining gap after cc-08.
- The stress-consequence (`mark_stress`) path in the party channel has not been exercised live.
- REST tally (timing.jsonl): 361 requests, all 2xx.
  - Reads: guild 85, channel 84, roles 73, members_list 65, channel_messages_GET 20, member_get 10, other_GET 1.
  - Writes (23): channel_messages_POST 7, interaction_callback 8 (204), webhook_original_PATCH 8.
  - 8 interactions, 4 owner messages, 4 published turns.
- Model calls: not persisted. Estimated 6–8: world authoring, turn-1 intent and narration, post-roll narration, and turns 2–4 narration only. No GM move call ran, and no turn 2–4 intent call ran.
- Tests:
  - nc07-ordinary-action-roll: 11/11. The new case is a second risky attempt after a settled Success with Fear in the party channel; it fails before the fix and passes after. The intent mock now echoes the current utterance as the declaration.
  - nc06-party-sole-owner-roll: 4/4.
  - r3-native-roll-narration: 34/34, 3840 s.
  - The same second-attempt test in a private channel already passed before the fix.
- Next: live run 10 on this proposal, with turn 3/4-style follow-up attempts after a Fear result.

## Checkpoint cc-10 — live runs 10 and 10b diagnosis (2026-12-10, NC7, complete)
Runs on coordinator 69ba6387. Diagnosed from the stored state; the live bot was not rerun.

### Run 10b: no follow-up roll offer
- Not ordering, and not the GM consequence.
  - The roll's GM consequence ran synchronously inside the Roll interaction (discord-roll-commands.js:166). It recorded a `native_gm_consequence_opportunity` and a `native_gm_consequence_selection` with move fiction_only, plus a `native_gm_roll_fiction` event.
  - The action went to `resolved` (revision 7) before the consequence narration was posted at about 233 s. Turn 2 arrived at 268.6 s.
  - `vk3_requests.status: awaiting_notice` is the immutable request snapshot. It does not gate anything; pending rolls are read from `vk3_actions`.
- Offline replay: the stored native-a was copied and a native root opened on it with a stub Discord client and a recording provider. A new owner message got an intent call listing `action.roll_ordinary`.
- So the pending request did not cause turn 2 to skip intent adjudication. The intent call most likely ran (turn 2 took 23.6 s against 16 s for turn 1), and the arbitrator chose none or unresolved.
  - That decision is not persisted, so there are no fields to quote.
  - The instruction listed `unresolved` without defining it, and its internal reason is `uncertain_or_risky`.
  - Run 9 turn 3 also opened with quoted speech, and the instruction says to use none for speech.
- Proposal 9c133455:
  - The intent instruction now reserves `unresolved` for an ambiguous attempt or target, never for an uncertain, opposed or risky outcome. A message that includes speech still counts as an attempt.
  - Turn metrics now carry the intent `{status, reason}` (no text), and the `native-turn` console line prints `intent=` and `calls=`. The next run can then tell a skipped call from the model's choice.
  - Tests: nc07-ordinary-action-roll 12/12, r3-native-intent-adjudication 13/13, r1-discord-chain 6/6, nc07-generation-failure-report 2/2.

### Run 10: the guard stopped on a local rate limit
- register-character started world authoring alongside the guard's audience reads.
- members_list hit the SDK's own pre-request bucket (limit 10, 157 ms). `rejectOnRateLimit` threw unconditionally, so world authoring failed (`private_planning_failed`), the defer failed (`rest_rate_limit`) and the guard stopped.
- Fail-closed adds no safety here: nothing is sent during the wait, and the guard still checks the request when it is actually dispatched.
- Proposal 24271305:
  - Only a wait that the SDK announced with its `rateLimited` event before sending (non-global, ≤1 s) proceeds.
  - Any 429 response, global limit or longer wait still stops the guard.
  - Tests: nc05-restricted-discord-qualification 46/46.

### REST tallies (all 2xx)
- Run 10b: 289 requests.
  - Reads: guild 69, channel 68, roles 61, members_list 53, member_get 10, channel_messages_GET 9, other_GET 1.
  - Writes (18): channel_messages_POST 4, interaction_callback 7, webhook_original_PATCH 7.
- Run 10: 91 requests before the stop.

### Next
Live run 11 on these proposals. Check the console `intent=` value on each follow-up attempt.

## Checkpoint cc-11 — live run 11 diagnosis (2026-12-10, NC7, complete)
Run nc07-cc-live-11 on coordinator dfcea9b5. Diagnosed from the stored state; the live bot was not rerun.
- Turns 1 and 2 work live, including the cc-10 instruction fix: intent=awaiting_roll on both, Success with Hope, then Failure with Hope.
- Turn 3 ended `unresolved/native_resolution_blocked`.
  - This reason means the arbitrator chose a listed option, but the native preparation threw. `rehearsal.js` swallows that error and returns `blocked`, so no error is logged.
  - It was not a pending consequence. Both roll requests are `resolved`, and the turn-2 GM consequence settled with move fiction_only (`native_gm_roll_fiction`).
- Cause: a contextual odds term.
  - Offline replay of a copy of native-a: a plain ordinary roll decision prepares fine, Experience offers prepare fine, but any odds citing a delivered GM statement throws "Current entitled delivered GM statement required for contextual odds".
  - `native-feature-rolls.js` options lost `publicationMemory` in NC0 d16f892b, so `owner-contextual-odds.js` could never accept a term.
  - The same gap explains the 5 contextual Advantage/Disadvantage failures in r3-native-owner-action-runtime, which failed at every baseline.
- Fix 06017aee: restore `publicationMemory` in the options (no check changes).
  - Tests: nc07-ordinary-action-roll 13/13 (the new case fails before the fix), r3-native-owner-action-runtime 57/57, nc06-intent-status-metrics 2/2.
- Blocked-turn notice: proposed, not implemented. The smallest useful change is for `rehearsal.js` to report the swallowed preparation error through the existing related-error report. A blocked turn would then log its cause. The narration could then state plainly that the action could not be set up rather than stall.
- Not done: renaming the `uncertain_or_risky` reason. It does not reach narration, and the rename would require editing NC6's nc06-intent-status-metrics reason set.
- REST tally: 375 requests, all 2xx, no SDK rate-limit events.
  - Reads: guild 90, channel 89, roles 76, members_list 68, channel_messages_GET 18, member_get 10, other_GET 1.
  - Writes (23): channel_messages_POST 7, interaction_callback 8, webhook_original_PATCH 8.
- Model calls: 9 for the three turns (calls=3 each), plus world authoring and the GM move call.

## Checkpoint cc-12 — live runs 12 to 16, first live fight (2026-12-23, NC7, complete)

One player (keshire, the synthetic archivist) in `#gm-log`, real ChatGPT, 25 calls per run.

- **Run 12:** three attacks played. The enemy was named by a whole sentence, a swing at an adjacent enemy announced "Move Melee", the stat block was tier 3 against a level 1 character, and the last narration failed without a logged reason (the 25 calls were used up).
- **Run 13:** naming fixed. The GM answered a failure with an enemy attack, but nothing happened: the Pale Court Knight was not among the 10 adversaries allowed to make a standard attack, and the refusal was silent.
- **Runs 14 and 15:** stopped by the guard. Test suites running on the same machine pushed one reply to 3.6 s and another to 3.1 s, past Discord's 3 s limit. Play on an otherwise idle machine.
- **Run 16:** a complete exchange. A tier 1 enemy was chosen, a missed attack was answered by the enemy at no Fear cost, and the player reviewed it, confirmed defenses and took the damage (20 vs Evasion 10, 6 damage, 1 HP marked, Fear unchanged). All 11 replies took 0.9 to 1.9 s. The run ended when the 25 calls were used up.

Not seen live yet: group reactions, retreats and recovery in a shared channel, or the end of a fight.
