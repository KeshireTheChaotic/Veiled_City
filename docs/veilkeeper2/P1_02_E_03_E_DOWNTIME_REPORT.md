# P1-02-E / P1-03-E downtime continuation - 2026-12-04

## Native family audit and delivered behavior

Existing party-rest settlement and rest-history already own authoritative completed downtime, interrupted rest result and receipts; existing recall-store advance already owns fictional recall progression; existing world-pressure and world-authoring already own authored stages and GM private adjudication. The missing connection was the native completed-downtime source issuer. No separate rest, clock, faction or per-content mechanic.

- rules/rest-history.js, rules/party-rest.js: read completed native rest receipts in commit order. SRD 2.0 p. 52: interrupted short rests give no benefit; interrupted long rest resolves as short. Use actual committed outcome, not the requested rest.
- recall-store.js, fictional-recall-time.js: immutable source hash and one fictional recall cycle per completed downtime; restore exact prior cycle, reject reordered/missing/tampered source, no replay increment. Legacy frameworks/world/simulation.js Director cycle and WEIGHTED_LORE_FRAMEWORK sections 4, 5, 7. This is a salience tick, never a conversion to elapsed hours, weeks or gameplay benefit.
- native-root.js, native-feature-rolls.js, native-party-rest-offers.js: use existing authoritative rest commit and subsequent context/scene reads to reconcile time. No new user command, owner choice or automatic effects.
- world-pressure.js, world-authoring.js: a fresh source-qualified completed downtime provides a once-per-cycle independent GM consideration opportunity using the existing private authoring authority and stage-advance path. No nominated narrative candidate is required, but stage advance needs an explicit GM choice, current authored track revision and receipt ancestry. Decline or forged source cannot advance. No automatic consequence, Fear spend, player action, or private stage publication. Veiled City FACTION_DOSSIERS.md and AI_DM_COMPENDIUM.md source rule on pressure justified by fiction/elapsed time/player action/Fear consequences; SRD 2.0 p. 190 objectives distinct, no invented weekly cadence.
- Tests: bot/tests/veilkeeper2/p0-02-m05-party-rest.test.mjs and r3-native-world-pressure.test.mjs.

## Evidence

- Rest + durable recall + recall + receipt recall: 35/35 tests, including committed rest, interruption/downgrade, restart, exact-once, foreign campaign, tampered or missing source.
- World-pressure: 5/5, including completed downtime without nominated candidate, interruption, replay, explicit decline and forged reference; no resource/Fear/public disclosure side effects.
- Actual qualification P1-05-F/G/H separately committed at 7ec612eb. See P1_05_FGH_ACTUAL_CHATGPT_QUALIFICATION_REPORT.md.
- Previous broad attack/narration regression: 87/89; two outdated death-control wording expectations corrected; focused rerun 2/2 passed (single-owner and multiplayer lethal Stress overflow, 92.717s total). Do not count the earlier suite as 89/89 or as evidence of all current concurrent runtime modifications.

## Remaining and boundaries

P1-02-E: other offscreen/Fear-only causes, consequences and broader audience-safe response opportunities; objective countdowns only where actual game time/source terms support them. The latest unclaimed completed downtime is an opportunity, not automatic scheduling or a guarantee of a retroactive progression for every skipped cycle.
P1-03-D: broader encounter-bound withdrawal/re-entry, preserving native movement, owner dependencies and directional target/range receipts.
P1-03-E: other qualifying cycle sources, resolved social/search interactions beyond existing scoped native causes, broader semantic identity reconciliation. No fabricated semantic merge, time or rule.
Concurrent P0 changes share runtime files; no mixed commit for this runtime slice. Keep these three packages in progress, separate from the committed actual-model qualification. No production deployment.
