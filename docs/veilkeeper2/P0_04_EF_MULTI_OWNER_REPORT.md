# P0-04-E/F — Competing and dependent attempts; audience-specific shared outcomes (2026-12-01)

## P0-04-E: competing and dependent player attempts

Fresh party scenes on the ChatGPT testing backend (`native-conversation-quality.mjs`, artifacts `.reports/native-conversation-gpt-p004e-*`), actual native root and SQLite, both scenes 4/4 turns with every mechanical check held (resources unchanged, private code never in party output, queued peer separated and attributed, no duplicate invitation, no errors):

- `ladder` (competing): two players go for the one free place on a rope ladder. The GM keeps the race open ("It's still an open race for that rung"), lets the NPC warn that only one more fits, and the recap after restart names no winner and moves no PC.
- `climb` (dependent): one player will climb only once the other holds the rope. Nobody is made to hold the rope or climb; the NPC answers the anchor question with limited, uncertain testimony; the recap confirms nobody holds the rope.

Together with the closed P0-04-A–D mechanics (queued declarations, single-owner effects, independent reaction cohorts, owner action guards) and the P1-04-D/E scenes (sluice, tram, bridge, archive: 16/16), no tested case settled another owner's attempt early.

## P0-04-F: audience-specific shared mechanical outcomes

Shared mechanical outcomes are produced per owner by construction: each affected owner's terms, dice, choices, effects, narration and death controls are built only from that owner's records and published only to that owner's private channel. Deterministic evidence (integrity properties, not model behavior): `r3-group-reaction-trigger.test.mjs` 33/33, including the two-owner trigger, independent owner-private reaction terms and dice, independent settlement with the exact cohort resolving the parent, private choice and outcome controls, lethal reaction narration (P0-02-K) and privacy assertions that no peer, parent or private NPC identity reaches model context; `r3-native-roll-narration.test.mjs` multiplayer lethal Stress overflow routes death only to the affected owner. Actual model: across six ChatGPT party scenes the private code of one owner never appeared in party output.

## Limits

Shared public depiction of one owner's reaction to the other players needs a native record that one PC perceives another (P0-02-N).
