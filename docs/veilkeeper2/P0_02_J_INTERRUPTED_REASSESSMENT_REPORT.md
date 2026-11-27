# P0-02-J.10 — Changed fictional stakes after a completed interruption (2026-11-27)

Scoped deterministic acceptance. P0-02-J remains in progress (.11 fresh directional access and .12 broader successful group follow-up open).

## Scope

A generic owner Action Roll (untargeted movement or condition recovery) is interrupted by an announced pre-roll Fear attack. After a miss the original terms resume unchanged (J.01). After a completed, nonlethal hit, the original Difficulty and stakes may be stale. Previously the only path was explicit withdrawal. Now, when the owner presses the original contextual Roll button again:

1. The runtime verifies the exact completed interruption: delivered owner-private Fear notice, completed incoming attack with a hit, original action not blocked, no death outcome, held roll, no dice drawn, and the current post-damage life state (`inspectNativeOwnerActionInterruptedRenewal`).
2. The autonomous GM receives a GM-private context (original declaration, narration, trait, Difficulty, stakes, intended effect, attacker, damage, HP/Armor before and after, current Stress and active conditions) and returns one closed decision: `continue` with a new Difficulty (integer 5–30) and stakes, `fresh_declaration`, or `unresolved`.
3. `continue` atomically withdraws the held request, terminates the hold and prepares a replacement with only Difficulty and stakes changed — same declaration, trait and effect, same modifiers. The replacement receipt carries a `reAdjudication` record (interruption reference/hash, decision hash, old/new input hashes); `verifyInterruptedActionReAdjudication` checks it in the bounded replacement chain and in historical rolled-effect verification.
4. A new contextual Roll notice is delivered. No dice are rolled until the owner presses that new button.

`fresh_declaration`/`unresolved` keep the hold and ask the owner to withdraw and declare again. Invalid or unavailable model output keeps the hold, rolls nothing, and allows a later Roll press to retry. Committed Fear, damage and Hope are never reversed or repeated.

Explicit edge case: if the held roll already carries paid Experience or Help, the runtime does not move those paid contributions to new stakes; it asks for withdrawal and a fresh declaration without any model call or mutation. This branch is guarded in both the handler and the rules layer (`replace` rejects renewal with paid modifiers) but has no dedicated end-to-end test yet.

## Files

- bot/src/v2/rules/owner-action-roll-plans.js — interruption snapshot, renewal replacement, chain verification.
- bot/src/v2/rules/owner-rolled-effect.js — `verifyInterruptedActionReAdjudication`.
- bot/src/v2/native-feature-rolls.js — Roll-press routing, GM reassessment call, closed decision validation, owner notices.
- bot/tests/veilkeeper2/r3-native-owner-action-fear.test.mjs — three new cases.

## Evidence (deterministic, mocked inference; not behavioral evidence)

- r3-native-owner-action-fear: 5/5 (three existing J.01 cases unchanged, continue re-adjudication with renewed owner roll and intrinsic settlement, fresh-declaration hold); added invalid Difficulty 50 reassessment hold then retry success 1/1.
- Compatibility (same worktree, before the P1-05-F split commit b3820f29): r3-native-contextual-help, r3-native-help-disadvantage, r3-native-interrupted-action-ancestry, r3-native-owner-help, r3-native-owner-action-group-reaction, r3-discord-roll-notices and r1-discord-turn-runner 63/63; replacement-chain dependent r3-native-owner-action-roll-plans and r3-native-owner-action-runtime within the 89/89 P1-05-F batch. Overlapping suites are not counted as additional acceptance.

## Constrained reassessment grammar and actual local call

`native-response-schema.js` now constrains `native_interrupted_action_adjudication` to `{decision:"continue",difficulty:5-30,stakes}` or `{decision:"fresh_declaration"|"unresolved"}`. The grammar restricts syntax only; the handler still validates exact keys and range. Schema suite 6/6 (one new case).

Actual local Gemma IQ3_M native thinking (digest f5a54fe0…, owner-approved testing profile), harness `bot/scripts/veilkeeper2/native-interrupted-action-quality.mjs`, one real call per run with deterministic surrounding fixture:

| Run (UTC 2026-11-27) | Result |
|---|---|
| Three 2026-11-26 attempts | Zero model calls; harness located the Roll notice by message order and did not clear the expected pre-defense error. Harness corrected (lookup by button; same error handling as the deterministic test). Not model evidence. |
| 15-56-58 (no grammar) | 26.784s; substantively `continue`, Difficulty 16, concrete stakes, but wrapped in a Markdown fence; production parser rejected it, so the safe-hold path applied. Structural failure. |
| 15-58-03 (grammar) | 47.628s, 2655 eval tokens; `continue`, Difficulty 18, stakes "Success completes the crossing; failure means falling or being stranded on the walkway."; replacement prepared and new owner Roll published; no dice drawn, Hope unchanged. Structural pass. |

Behavioral observation, not acceptance: both samples raised Difficulty above the original 14 because of the injury. The SRD prefers advantage/disadvantage for situational edges rather than inflating Difficulty; whether an injury changes the obstacle itself is a judgment call. One sample per condition; latency within the 120s deadline. Artifacts retained under `.reports/interrupted-action-gemma26-iq3m-*`.

## Not covered

Repeated/actual behavioral acceptance of reassessment quality (P1-05); paid-modifier end-to-end case; lethal or action-blocking interruptions (already closed by existing death/withdrawal routes); feature (non-generic) rolls.
