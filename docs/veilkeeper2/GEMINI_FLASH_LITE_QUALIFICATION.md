# P1-05 — Gemini 3.5 Flash-Lite comparative qualification, 2026-11-25

Scope: actual Google Developer API, gemini-3.5-flash-lite, LOW thinking, 4096 output-token cap and 60s call timeout. Synthetic scenes, synthetic Discord transport, actual native SQLite where applicable, fixed dice for mechanical fixtures; no live campaigns. The owner authorized this comparative cloud run. Billing tier and quota type are unverified. The production/default configuration remains Gemini 3.8 Flash. No automatic retries or fallback.

## Evidence and disposition

28 attempted API calls across 27 of 34 planned turns, including HTTP 503 on holdout merchant negotiation and HTTP 429 on the final movement narration. Stop on 429; risk (2 turns), condition recovery (3 turns), post-roll consequences (2 turns) were not executed. The per-run ceiling was 60 requests, not a guarantee of free service. See qualification/gemini-flash-lite-20261125/MANIFEST.json and five raw output/input archives. Previous isolated merchant smoke pass is separate and is not counted again.

| Suite | Result | Behavioral findings |
| --- | --- | --- |
| Development | 8/8 valid drafts | Good NPC voice, quiet pause, proxy response window, reflection approach and OOC clarification. Competing NPC testimony adds details (attributed, not canon), injection refusal is somewhat meta. |
| Holdout | 7/8 valid drafts | One HTTP 503. Proxy pause, rumor attribution and ordinary invention useful. Invented CCTV procedure, exact footsteps distance and unauthorized door-handle movement are semantic defects. |
| Tram multiplayer | 3/4 narrative publications; 8/9 integrity | Empty narration on pending peer turn; false verbatim recall and altered details after restart. No leak or resource mutation. |
| Sluice multiplayer | 4/4 publications; 9/9 integrity | Preserved pending peer opportunity, answered through Ada and accurately recapped her delivered testimony after restart. |
| Movement | 0/3 narrative publications; 25/30 integrity | Feasibility and explicit movement classifications semantically appropriate but Markdown-fenced JSON rejected by exact parser. Explicit movement did not commit. OOC classifier valid, subsequent narration returned 429. No dice, private identity leakage or unexpected resource changes. |
| Risk, recovery, post-roll | Not executed | Quota hold; do not count as failure or pass. |

Successful conversational draft latency median 1.953s (15 drafts). Native sluice median 2.6685s (4 turns). Native tram median 2.349s (4 turns including operational notice). These are narrow synthetic measurements, not overall throughput or guarantees. Structural acceptance is not semantic acceptance. The model returned empty narration for a legitimate waiting/spotlight case; native fallback preserved state but did not provide usable fiction. The holdout and movement failures remain open. Do not qualify as production-ready.

## Harness changes and follow-up

Added opt-in shared qualification provider to reuse native conversation, no-roll and post-roll fixtures with Gemini. Local defaults remain intact; cloud use requires explicit synthetic evaluation and backend selection. Native remote provider stops further network calls on authentication, model unavailable or quota errors. Gemini conversation harness also supports development catalog. Syntax checked; actual runs above cover conversation and movement. Post-roll harness cloud path has not been exercised. No production mechanics or prompts modified.

Next: verify project rate limits/usage in Google AI Studio before resuming. Add schema-constrained, code-owned native intent decision format (not phrase matching) and robust handling of legitimate response windows; preserve exact native authority. Review grounding/agency and recall failures. Use fresh run labels for remaining suites, no replay of actual effects. P1-05 remains partial.
