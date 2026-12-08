# Instructions for repository agents

## High-priority project direction

These four specifications are the core values of the project and override any other documentation when there are conflicts.
[Audience-First Specification](docs/AUDIENCE_FIRST_SPEC.md).
[Creative-First Specification](docs/CREATIVE_FIRST_SPEC.md).
[Agency-Preserving Specification](docs/AGENCY_PRESERVING_SPEC.md).
[Weighted-Lore Specification](docs/WEIGHTED_LORE_FRAMEWORK.md).

Owner clarification2026-11-14: narrative is autonomous and has no Human-GM review/approval options. Unknown or conflicting Daggerheart mechanics receive a temporary AI-GM ruling and post-session reconciliation. See [AI-GM Autonomy](docs/AI_GM_AUTONOMY_SPEC.md); preserve native consequences, player ownership and audience privacy.



## Runtime defaults

Owner clarification 2026-11-25: native runtimes and new gameplay features are enabled by default. Provide explicit opt-outs for isolation or troubleshooting, not opt-in activation gates for implemented functionality. Unsupported mechanical operations still require actual native authority and must not fabricate readiness. Credentials, player ownership, consent, audience scope, source validation and safe persistence adoption remain mandatory. Legacy is an explicit alternative, never an automatic fallback.

Owner clarification 2026-12-06: Docker and container-specific qualification are out of scope. Native host execution is the sole supported deployment topology. Retain runtime/dependency pinning, protected ChatGPT OAuth credentials, explicit data/lease isolation, SQLite recovery and actual model/transport performance. Do not reintroduce container files or daemon gates. See docs/veilkeeper2/NC_CONTRACTS.md and DEFAULT_RUNTIME.md.

## Conversational gameplay controls

Owner clarification 2026-11-26: players must not have to use slash commands for ordinary play. Players declare attempts, requests for rolls or optional modifiers, and dialogue in natural language. The autonomous AI-GM adjudicates relevance, uncertainty and stakes and offers contextual Discord buttons for the approved choices (rolls, Experiences, assistance, resource costs, defenses, and other player decisions). A button is an explicit owner choice, not permission for the AI-GM to spend resources or act on the player's behalf. Only current, delivered, owner-qualified controls may execute native mechanics. Slash commands are optional administration, setup, diagnostics or exceptional recovery/compatibility, not prerequisites or the advertised primary gameplay path. A missing contextual control is an implementation gap, not a reason to instruct players to type command syntax. Reuse the native authority and transport families; no separate command-only gameplay rules.

## Native handler scope

Before adding native execution code, check existing generic handlers and pure calculators in the rebuild and the source-linked migration inventory. Reuse or extend the smallest suitable mechanic family first. Feature, environment and adversary identities belong in source-verified content definitions, not separate handlers. A genuinely missing mechanic may justify a reusable family with native authority, consent, dice and consequence checks; it does not justify a handler for one named content entry. Record the existing candidate and the actual missing mechanic before implementation.

Ordinary NPC portrayal and environmental fiction belong to the autonomous conversational GM. Use native operations for meaningful consequences and authority boundaries, preserving player control and audience privacy. Never replace legitimate mechanics with unrestricted state patches. Coverage rows for individual content entries are parity evidence, not instructions to build individual handlers.

## Coding rules
* Do not over-engineer or over-complicate the solution. Keep YAGNI in mind at all times. I am not impressed by complex code that does simple tasks, I am impressed by simple, secure, code that does the tasks I need"

1. In user-facing conversation, use terminology a domain-knowledgeable reader can understand without the session history. Prefer established terms over project- or session-local shorthand; repeated use alone does not justify abbreviation. When an exact label, code identifier, or mathematical symbol is needed for reference, make its meaning clear in the current explanation; do not use it as a substitute for the concept's name in ordinary discussion.
2. Treat uncertainty, failure, and underperformance as evidence, not automatic rejection. Before closing a path, distinguish demonstrated harm or impossibility from limits of the method, implementation, conditions, representation, or evidence; ask what could make it work or make the next attempt informative. 
3. A possible failure requires a plausible trigger and material impact grounded in a supported workflow, actor, scale, or deployment before disposition, but evidence alone does not expand the boundary.
4. Separate unrelated changes and justify them independently.

## Behavioral qualification

Owner clarification 2026-12-01: inference testing now uses ChatGPT through the Codex CLI sign-in (`bot/src/v2/chatgpt-oauth-client.js`; `CHATGPT_TESTING` in `bot/scripts/veilkeeper2/qualification-provider.mjs`: default `gpt-6.2-sol`, medium reasoning, 4096 output tokens, 120s timeout). The access token is read from the Codex auth file per request and must never be printed, logged or stored in artifacts; refresh it with `codex login`. Owner clarification 2026-12-06: ChatGPT OAuth is now the native runtime default as well as the qualification backend; Ollama is optional and not a qualification requirement. No deployment authorization. The local Gemma profile below is historical and remains available for explicit comparison.

Owner clarification 2026-11-26: use actual local Gemma 4 26B-A4B IQ3_M with native renderer/parser (veilkeeper-gemma26:iq3m-native, thinking=true) as the temporary default for testing; its higher latency is acceptable. Use the measured 16K context, 4096 generation ceiling, batch 512 and 120s request timeout. Owner shortlist disposition 2026-11-26: focus subsequent comparison on Gemma IQ3_M native thinking, Gemma IQ3_M native plain and Qwen9 Q8_0 native plain (`veilkeeper-qwen9:q8-native`). Other comparison models retired; the installed qwen3.5:4b remains solely for legacy explicit diagnostics. No automatic fallback. This testing default is not authorization for production deployment. Deterministic rules, dice, authority, persistence and state-integrity tests remain deterministic. Mocked responses may exercise transport, contracts and mechanical integration, but are not evidence of GM behavior or narrative quality. Preserve actual model inputs, outputs, timings and rubric failures using synthetic scenes; no cloud fallback. Do not infer live deployment or behavioral acceptance from this qualification standard.
## Test and documentation hygiene
* After a test suite has passed, mark it complete and do not rerun it unless the tested code changes.
* Remove legacy test suites only after their covered code has been migrated and the replacement coverage has passed.
* Replace verbose Markdown progress history with a short description marked complete when the work is done.
* Track finite work packages in docs/veilkeeper2/PRIORITY_WORK_PACKAGES.md. Derive and synchronize counts with `node bot/scripts/veilkeeper2/priority-accounting.mjs --write`, then run without `--write` to verify zero drift before each checkpoint commit. Nested subitems record scoped progress within a package; do not include them in the package denominator. Before work select a package ID; after committed evidence update its status, derived counts, parent register and resume handoff. Report package closures and next IDs separately from parent and phase gates. Never present either count as overall project percentage, count overlapping tests as additional acceptance, or mark failed model evaluations as behavioral passes. Preserve original scope; add new package IDs explicitly when requirements expand.
* Load only the project context needed for the current task; do not carry the full project history into each task.

## Deliverable report per phase

Summarize: phase ID, delivered features, modified files, tests with real outcomes, known issues, deferred items, and next exact phase. Commit using a phase-specific message when git is available.
