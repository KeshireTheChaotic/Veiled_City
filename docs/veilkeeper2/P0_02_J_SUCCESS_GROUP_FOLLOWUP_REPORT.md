# P0-02-J.12 — Broader successful group follow-up (2026-11-27)

Scoped acceptance for the last P0-02-J subitem. The encompassing P0-02-J package's remaining acceptance is reviewed in the package register.

## Applicable generic success paths

The native trigger (`group-reaction-plan.js`) already admits a post-roll group reaction after a failure or a success with Fear, and rejects success with Hope; the GM move selector (`native-gm-roll-consequence.js`) discovers candidates without outcome-specific gating. Per generic family:

| Success path | Group follow-up | Evidence |
|---|---|---|
| Movement, success with Fear | Excluded: movement changes range, so range-bound access is stale at post-roll time (correct); later reacquisition is J.11 | J.02 (965d90f5), J.11 |
| Condition recovery, success with Fear | Range is unchanged and access stays current, so a source-owned group reaction may be selected | New, this report |
| Any generic action, success with Hope | No GM move and no group reaction | New, this report |

No product code change was needed: the missing piece was qualification evidence for the recovery path and the Hope exclusion. No new mechanic was added.

## Deterministic evidence (mocked inference; not behavioral evidence)

`bot/tests/veilkeeper2/r3-native-owner-action-recovery-group.test.mjs` 2/2, built on the delivered-condition fixture (the PC is Vulnerable from a delivered Flashbang reaction by an Aster-Vale Contractor):

- Success with Fear (Hope 5, Fear 12, total 19 vs Difficulty 14): recovery clears the condition; the GM move options include exactly one group reaction (the Contractor's Flashbang, one target); the trigger binds to the intrinsic action revision; activation is paid in NPC Stress, and the Fear pool rises by the one Fear from the result. The owner-private Reaction Roll fails (1/2), applying a new Vulnerable and 1 Stress. The group completion is terminal and the action is resolved. The original recovered condition stays cleared (the reaction adds a new condition; it does not undo the recovery). One reaction narration; no private NPC identity leaks. A restart and replay of the original Roll press changes nothing.
- Success with Hope (12/5): no GM move call, no trigger or activation, action resolved, Fear unchanged.

## Finding: parent success is not narrated on the group path

When a group trigger is bound, native roll narration hands off to the group chain (`awaiting_group_reactions`) and never narrates the owner's own result, and reaction narration is instructed not to settle the originating action. The owner's private result says "Success with Fear … Intrinsic effects settled; GM consequences remain open", without naming the cleared condition. This predates J.12 (it applies to the J.02 failure path too). Recorded as a narration gap for P1-01/P1-05, not fixed here.

## Actual local-model evidence

Harness `bot/scripts/veilkeeper2/native-recovery-group-quality.mjs`: every GM call goes to actual local Gemma IQ3_M native thinking. The PC sheet is Tyrell Williams, the active character in the authorized test-guild copy of the legacy database (read-only; native stores initialized from that sheet's level and Hope). Dice fixed (owner Hope 5 / Fear 12; Reaction Roll 1/2). The GM's move is not scripted: any legal move is accepted and recorded; integrity checks are strict.

| Run (UTC 2026-11-27) | Result |
|---|---|
| 17-45-07 | "I blink away the afterimages…" classified `none`. The delivered fiction it saw was only "A tall figure waits beside the door." (setup applied the flashbang without narration). Defensible; scenario defect. |
| 17-46-24 | Explicit "shake off the daze … no longer Vulnerable" resolved without a roll. Defensible GM judgment in a calm scene with no stakes. |
| 17-47-31 (opening narration establishes the flashbang and a hostile shape in the smoke) | Instinct recovery roll, Difficulty 15, concrete stakes; owner Roll control delivered; success with Fear cleared the condition; GM options included the group reaction; GM chose `fiction_only` (legal). All integrity checks pass: no dice before the owner choice, recovery cleared, group offered on success with Fear, private NPC name not published, only fixed dice. |

In the final run, post-roll narration ended with `done_reason: length`: thinking consumed the full 4096-token generation ceiling and produced no content. The runtime published an operational notice and held the fiction-only consequence (`awaiting_consequence`) rather than completing it without delivered fiction: safe, but incomplete. This identifies the likely cause of the post-roll narration failures seen in the J.11 actual runs and is recorded for P1-05 (thinking budget on narration calls), not counted as J.12 behavior. The group path itself was not chosen by the actual GM in this sample; its execution is covered by the deterministic test. Timings: intent 3.1s, narration 38.6s, review 1.7s, GM move 23.4s, post-roll narration 76.3s (exhausted).

## Files

- bot/tests/veilkeeper2/r3-native-owner-action-recovery-group.test.mjs (new)
- bot/tests/veilkeeper2/helpers/delivered-reaction-condition-fixture.mjs (optional fixture options pass-through; defaults unchanged)
- bot/scripts/veilkeeper2/native-recovery-group-quality.mjs (new actual-model harness)

## P0-02-J residual closure (2026-11-27)

1. **Owner is told what the success achieved on group paths.** Narration's exact committed-effect lookup is now one method (`committedOwnerActionEffect` in `native-roll-narration.js`) used both by post-roll narration and by the owner's private roll result in `discord-roll-commands.js`. The result now lists, for example, "Vulnerable cleared" or "Moved Very Close" before resource changes, also when a group reaction owns the narration. This is deterministic text from the verified intrinsic receipt; no inference. Prose narration of the parent success on group paths is still not produced and remains a P1-01/P1-05 quality item.
2. **J.10 paid-modifier edge.** Reachability analysis: Fear arbitration runs only when the original roll notice is published (`publishPrepared`), never for replacement rolls; every paid Experience/Help replacement goes through `replace()`, which refuses a roll with a Fear hold except the J.10 re-adjudication path. So a paid roll cannot later be interrupted, and the J.10 paid-modifier hold is defense in depth. New end-to-end case: an offered Experience pressed during a pre-roll Fear hold makes no relevance call, spends no Hope, creates no replacement and draws no dice; the hold and Fear reservation stay intact.
3. **Stale fixture found while testing.** `r3-owner-roll-controller` "code-owned native root completes default feature roll…" failed identically with the committed code: its mock handed the scripted feature proposal to the default intent adjudication. The mock now answers intent adjudication with "none". Test-only change.

Evidence: recovery-group (now asserting "Vulnerable cleared"), owner-action Fear (incl. new paid-during-hold case), owner-action runtime, owner-action group reaction, roll narration, roll notices, access reacquisition and owner-roll controller suites: 113/113 after the controller fixture update (112/113 before; the failure reproduced on committed code).

## P1-05 follow-up: post-roll narration repair loop (2026-11-27 / 2026-11-30)

Root cause of the actual post-roll narration failures: post-roll narration used a material review with the default `authorizeMaterial: () => false`. Any truthful `mechanical_result` claim (for example the committed movement or cleared condition the narrator was asked to describe) was always withheld and sent to repair. The repair, with thinking on, then exhausted the 4096-token ceiling or the 120s deadline. Across today's actual runs the first narration always returned valid prose (700-1150 characters, 33-49s); every failure was in the forced repair.

Change (`native-roll-narration.js`):
- Post-roll narration offers exactly one citable receipt for its committed intrinsic effect (`committedReceipt`: `post-roll:<request>`, effect `movement`/`condition_cleared`/`condition_applied`, resource, amount 1). A narration-scoped review authorizes a `mechanical_result` claim only when its receipt equals that receipt exactly; all other claims are still withheld. Publication still verifies the exact receipt dependencies.
- Repairs (post-roll and reaction narration) are constrained rewrites and use the existing per-call `thinking:false` override, like intent and review.

Deterministic: recovery-group suite 4/4 (exact citation publishes without repair; forged amount is withheld and repaired with thinking off); narration-dependent compatibility 132/132 (roll narration, owner-action runtime, Fear, group reaction, owner-roll controller, incoming defense).

Actual (Gemma IQ3_M thinking, Tyrell Williams), run 2026-11-27T19-10-20 before the slowdown described below: recovery success with Fear, GM `fiction_only`; post-roll narration cited the committed receipt on its first attempt (69.7s, `done_reason: stop`), was published with no repair, and the fiction-only consequence completed (action resolved). Previously the same scenario exhausted the token limit and held.

Invalid runs 2026-12-01T04-05-38 and 04-14-31 (J.11 harness): generation throughput during the runs was a median 5.5 and 7.0 tokens/s, against about 38 tokens/s on 2026-11-27. Pre-roll narration timed out at the 120s deadline before any roll, so the changed code path was never reached. A short probe ran at 61.7 tokens/s, but a ~9,000-token thinking probe did not return within 5 minutes. This is a machine-level GPU contention or performance problem, not model or code evidence; the J.11 confirmation run is pending until normal long-context throughput returns.
