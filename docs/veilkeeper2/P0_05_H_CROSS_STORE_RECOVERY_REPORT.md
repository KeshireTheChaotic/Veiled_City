# P0-05-H — Cross-store recovery, special-mechanics progression and historical perception (2026-12-01)

## Crash matrix (this package's scope)

| Crash point | Before | Now | Evidence |
|---|---|---|---|
| Narration sent, final publication commit lost | Exact readback recovered publication and conversation memory, but NPC speech in the delivered text was never recorded (NPCs did not remember saying it) | Recovery records the delivered NPC speech, marked `recovered`, with no inferred listeners: perception at delivery time was not recorded, so nobody is credited with hearing it. Replay records nothing new | `r2-npc-speech-lineage.test.mjs` new case (database trigger fails the publication commit, as in r4 publication recovery) |
| Blaze of Glory sequence interrupted at any commit | (new in P0-02-L) resuming after a saved Critical was refused, leaving the character stuck awaiting the final action | Resume skips saved stages; every interruption point ends in exactly one approval, one Critical and one death | `r3-native-blaze-final-action.test.mjs` stage-by-stage crash loop |
| Death prompts (review, choice, allocation) | Resumed from saved prompts and choices, never redrawn | Unchanged; existing coverage confirmed | `r3-discord-death-decisions.test.mjs` (resume saved owner choice, uncertain send, competing presentation) |
| Publication memory after recovered publication | Captured idempotently | Unchanged | `r4-autonomous-publication.test.mjs` readback repair |

Principles kept: no receipt is erased, no blind resend, no inference or dice replay, and no perception or hearing is inferred after the fact.

## Limits

- A crash in the narrow window after a publication commits but before its speech is recorded (normal, non-recovered path) still leaves that speech unrecorded; the same no-listener capture could cover it but needs a guard against an earlier partial capture.
- Encounter adjudication and NPC spotlight are deliberately not re-run for recovered publications (they are time-sensitive GM decisions).
