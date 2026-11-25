# R3 — Base GM-imposed Stress consequence (complete for the qualified slice)

Validated 2026-11-25. The default feature-roll runtime now preflights a one-Stress GM move for an unresolved committed action roll, privately asks the AI GM to select it or defer, refreshes original source and audience authority, and commits the resource delta, final action state and immutable receipt in one existing native SQLite transaction. Reuses pcEffectResource rather than introducing a state patch or voluntary activation cost. A successful intrinsic effect remains committed. Narration receives the committed consequence; the original owner-roll receipt is immutable.

Scope: one acting PC in a solo scene, no final Stress slot or overflow, no unqualified additional actors or resource changes. No option if preflight fails. Model output cannot supply dice, amount or actor. Unsupported selection defers. No new activation flag or schema. Known gaps: recovery of a selection interrupted before commit, legitimate fiction-only completion, final-slot Vulnerable/overflow HP handling, special abilities/reactions, broader actor and feature coverage. Eligible unresolved rolls add a bounded private GM inference before the existing narration call; live latency unqualified. This is not full R3 closure.

Evidence: initial targeted end-to-end 1/1 (30.59 s); final combined run 40/40, zero failures/skips (296.18 s), including 10 narration/GM-selection/recovery scenarios, 22 action-roll settlement tests, 8 feature-condition tests. Actual native SQLite and packaged rules; mocked Discord and provider. Exact command from bot:
node --test tests/veilkeeper2/r3-native-roll-narration.test.mjs tests/veilkeeper2/r3-action-roll-settlement.test.mjs tests/veilkeeper2/r3-feature-conditions.test.mjs

Production unchanged. No live model, deployment, migration or legacy baseline changes.
