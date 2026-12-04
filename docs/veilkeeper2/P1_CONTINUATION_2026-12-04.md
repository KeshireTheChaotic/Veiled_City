# P1 continuation — 2026-12-04

## Scope and native overlap audit

Existing generic knowledge_propose, independent private world-authoring authority, versioned knowledge store, native identity registration/recovery, scene director, directional targeting, NPC speech lineage, and R2 recall weights were inspected before implementation. No additional mechanical rules or per-card handlers were introduced. Reuse the existing native systems; the legacy identity-persistence threshold and its verified salience sources are reference implementations, not a license to convert recall score into canon.

## Implemented working-tree slices

- P1-03-D: fresh delivered narration can nominate ordinary identity, observation, goal or relationship candidates through existing knowledge_propose. A separate authenticated GM-only world frame reconsiders the candidates using the existing generic private planner and world authority. Exact delivered receipt, source revision, recipient scope, scene opening, current source, and candidate set are checked. A candidate is not a fact; the GM may reject all candidates. Source edits revoke the pass, durable claims block repeat inference, and recovery can project already accepted identities without authoring them again. Candidate-free turns do not trigger this pass.
- P1-03-D/E: an exact registered independent NPC projection no longer blocks a versioned description correction of its own identity. The existing name, kind, parent and actor control are preserved. An active actor cannot be retracted as an identity; a separately closed independent actor can have its identity retracted without reopening or rewriting its actor history. Protected names, proxies and unrelated identities remain excluded.
- P1-05-F: the existing nine-case pending-action reviewer harness now accepts the explicitly selected ChatGPT testing backend and skips Ollama-only metadata discovery for it.

References in implementation comments: Veiled City Creative-First sections 1–3, Weighted Lore sections 4, 7–8, Audience-First sections 1, 3, and Agency-Preserving sections 1–2. No new Daggerheart rule is asserted by the above narrative/knowledge infrastructure.

## Verification

Final command from bot: node --test tests/veilkeeper2/r3-world-record-history.test.mjs tests/veilkeeper2/r3-world-knowledge.test.mjs tests/veilkeeper2/r3-world-knowledge-boundary.test.mjs tests/veilkeeper2/r3-world-knowledge-audience.test.mjs tests/veilkeeper2/r3-world-agency-conflict.test.mjs tests/veilkeeper2/r3-world-context-cursor.test.mjs tests/veilkeeper2/r3-native-world-registration.test.mjs tests/veilkeeper2/r3-world-authoring-root.test.mjs

35/35 passed (includes all four new focused cases; do not add the earlier overlapping 8/8 run). Native provider reviewer: 0/9 successful outputs, every request returned provider_request_failed, median failed request 368 ms. A separate synthetic one-word provider probe identified chatgpt_http_429. Neither result qualifies narrative semantics or successful live latency. No fallback, credential logging, production state or deployment. Detailed fixture artifact: .reports/pending-action-review-p1-05-f-chatgpt-20261204/result.json.

## Remaining closure

- P1-02-E: independent faction/world pressure, multi-scene introduction/perception and response opportunity qualification. Reuse scene-opening director, authored NPC goals, speech/hearing lineage and native spotlight; do not implement duplicate NPC mechanics.
- P1-03-D: broaden dynamic identity/actor lifecycle, explicit perception withdrawal/reacquisition and encounter range/access using the existing target/access/range stores. In-turn ordinary authoring and registered correction now qualified deterministically. Shared encounter director and schema are concurrently modified; do not overwrite the other work.
- P1-03-E: autonomous weighted promotion, evidence issuers and unstructured identity reservation coverage. Existing R2 recall planner only ranks retrieval; existing legacy identity persistence requires independently verified scope-bound evidence and threshold 20. Port proven evidence flow before enabling native promotion; do not use repetition or raw model claims as authority.
- P1-05-F/G/H: HTTP 429 prevents actual reviewer, unseen end-to-end quality and successful live latency acceptance. Re-run the existing authorized testing harness once backend is available. No actual-model pass claimed.

Working-tree changes only. Concurrent P0-02-M/N and other changes overlap shared root/encounter files; no mixed checkpoint commit or destructive reset performed. Parent and package closure criteria remain unchanged.
