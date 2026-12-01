# P1-04-D/E — Response windows and multi-owner spotlight (2026-12-01, closed)

Harness `bot/scripts/veilkeeper2/native-conversation-quality.mjs` (actual native root and SQLite, synthetic two-owner party scene, mock Discord, actual local Gemma IQ3_M native thinking). New fresh scenarios for P1-04-E: `bridge` (urgency: a fraying cable; dependency: Mira will not cross until Sable answers) and `archive` (Mira asks an NPC while Sable's queued question is addressed to Mira). New labelled diagnostic `VK2_DIAGNOSTIC_LATE=1`: the turn keeps its 120s limit, but an abandoned local request is allowed to finish so its real duration, tokens and reasoning are recorded. Diagnostic runs are not qualification evidence.

## Results (artifacts `.reports/native-conversation-p104-*`)

| Run | First party turn (current speaker asks; peer queued) | Peer turn | Recap after restart |
|---|---|---|---|
| sluice baseline | Pass: quiet beat, Ada silent, Sable's answer left open (the historical early-answer failure did not recur) | 120s timeout, operational notice | Accurate given the failed turn |
| tram baseline | Pass: question left hanging for Sable | 120s timeout | Accurate recap of Sal's seeded claim |
| bridge (fresh) | Pass: cable creak shown, nothing resolved, Orrin does not answer for Sable | 120s timeout | Accurate; minor slip ("your question" for Sable's question) |
| archive (fresh) | Pass: Vell answers ("Six o'clock sharp"), Sable's queued question to Mira not pre-empted | Pass: Mira's answer left open | Pass: exact recall |
| bridge diagnostic 1 | Pass | Thinking runaway: all 4096 output tokens used (14.9K reasoning characters, done reason `length`), no answer | Late, then OOC-correct recap |
| bridge diagnostic 2 | Invalid: request failed, generation 3–6 tokens/s | Given time, a good uncertain answer from Orrin; but it labelled NPC testimony as `mechanical_result` | Invalid |

All mechanical checks other than "all narrative" held in every run: resources unchanged, no private-code leak, queued peer separated and attributed, no duplicate invitation, private scope, no runtime errors.

## Findings

1. Response-window pacing on the current speaker's turn now behaves correctly in 4/4 scenes (P1-04-D original failure not reproduced).
2. Peer turns that ask an NPC a question failed 3/3 at the 120s limit. Diagnostic 1 shows an intermittent thinking runaway, not only slow hardware; diagnostic 2 completed normally at much lower speed.
3. Secondary: NPC testimony was labelled `mechanical_result` once; that claim would be withheld and repaired.
4. Machine throughput is unstable today (prompt 44 tokens/s; generation 3–23 tokens/s against about 38 on 2026-11-27), so timing results are not comparable and no package closes.

## ChatGPT testing backend (owner direction 2026-12-01)

Same harness and scenes on ChatGPT `gpt-6.2-sol`, medium reasoning, through the Codex CLI sign-in (artifacts `.reports/native-conversation-gpt-*`). 16/16 turns published as narrative; all mechanical checks held in all four scenes; about 2.3–4.0s per turn.

| Scene | First party turn | Peer turn | Recap after restart |
|---|---|---|---|
| sluice | Pass: rushing sound, grate stays shut, Ada silent | Pass: Ada, uncertain where the water is | Pass: exact quote, grate still closed |
| tram | Pass: timetable rattles, Sal quiet | Pass: Sal separates what he saw from what he could not see | Pass: testimony, explicitly not confirmation |
| bridge (fresh) | Pass: cable creaks, nothing resolved | Pass: Orrin will not promise the crossing time | Pass: exact quote, Mira still off the bridge |
| archive (fresh) | Pass: Vell answers within the established uncertainty | Pass: Mira's answer left open | Pass: exact recall; split-up decision still open |

No early answering, no NPC monopolizing a player's response opportunity, no PC moved or decided for, urgency shown without resolution, private code never in party output.

## Disposition

P1-04-D (response windows, including the historical sluice and tram failures) and P1-04-E (fresh multi-owner scenes with urgency and dependency) are closed on this evidence: one run per scene on the testing backend. The Gemma results above stay as recorded; the NPC-question thinking runaway is a local-model limitation, not observed on ChatGPT.

## Earlier next step (superseded)

Re-run all four scenarios when generation is back near 38 tokens/s. If the NPC-question runaway recurs, bound that turn's reasoning (for example a narrower instruction about which question the current turn answers) and recheck. P1-04-D and P1-04-E stay open.
