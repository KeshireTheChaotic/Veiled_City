# Phrase matching remediation (PM-A–PM-G)

Scope: native Veilkeeper 2 runtime, not the frozen baseline or all historical code.
Acceptance: removal of deterministic natural-language interpretation from the audited paths, preservation of native authority, and focused regression evidence. This is not certification that an LLM always interprets fiction correctly.

| Phase | Implementation | Disposition |
| --- | --- | --- |
| PM-A | Structured semantic findings accompany the narration; removed regex agency/inner-state screening. | Implemented; focused tests pass, integration qualification tracked below. |
| PM-B | Mechanical claims carry typed receipt references and effect/resource/amount; exact native scope and receipt verification replace prose templates. | Implemented; focused tests pass, integration qualification tracked below. |
| PM-C | Authored NPC speech binds speaker, quote, and exact rendered passage to native delivered receipt, with perception/hearing scope. | Closed (scoped). |
| PM-D | 34 source-hash-pinned Spellcast card identities and clause offsets replace runtime matching. Unknown/unreviewed content does not grant authority. | Closed (scoped). |
| PM-E | NPC decision contains a structured portrayal enum; unstructured plans remain private and cannot schedule portrayal. | Closed (scoped). |
| PM-F | Canon association uses character/source/proposal references instead of name substrings. | Closed (scoped). |
| PM-G | Paraphrase-invariant native findings, strict schema rejection and targeted architecture guards. | Focused checks pass; broader regression qualification tracked below. |

Ordinary conversation uses one final response with private semantic metadata, rather than a second semantic-model call. Existing bounded repair calls remain available; unstructured final output is held with an operational notice. A model finding is not proof of its own semantic correctness or completeness. Native actions, costs, dice, ownership, disclosure, and persistence still require their independent authoritative checks. This change grants no new mechanics. Exact identifiers, hashes, byte spans, explicit command syntax and explicit player/account tags are not natural-language phrase interpretation and remain in use.

Historical delivery is preserved. Pre-protocol unsent drafts lacking structured evidence are held; unexecuted historical text-cue plans cannot authorize a new portrayal. No destructive migration or automatic replay. Existing historical speech evidence is verified from saved hashes and text spans, not reparsed by attribution grammar.

## Validation

- Core: 70 distinct tests exercised successfully across initial run (63/70) and corrected fixture rerun (15/15; overlapping cases). Seven initial failures were fixture/expectation migration issues, not claimed as passes.
- Focused speech/canon/card suite: 33/33; includes all 34 previously recognized printed Spellcast identities and unknown-card refusal, new speech attribution variants, and false name associations.
- NPC decision and semantic architecture/gateway suite: 9/9.
- Real local Qwen3.5 9B thinking: two holdout cases returned structured narration in one call each, 12.191s and 7.709s; no private body reads or leakage, no Discord. Artifact `.reports/conversation-pm-semantic-holdout-20261126/result.json`. This was before a minor prompt clarification. Spotlight interjection remains a separate observed narrative-quality defect. These examples do not qualify broad semantic accuracy.
- Autonomous publication and NPC portrayal integration: 28/28. Additional broad native and combined integration runs were stopped without a final result after prolonged roll-suite execution; the six completed R1 acceptance / R2 publication-memory cases in the combined run passed. Full post-roll and broader runtime regression acceptance remains open.

The synthetic provider wrapper is test-only and intentionally supplies explicit semantic findings for fixtures. It is bypassed by actual-model quality harnesses. Architecture guards cover the audited modules, not an exhaustive lexical ban. No production login or deployment.
## Actual local inference requalification — 2026-11-25

- Configured Qwen3.5 27B Q4_K_M, thinking, local Ollama 0.40.16: 2/2 structured drafts, one call each, zero tool calls, no private body reads or packet leakage. Emotion correction 87.939s; unauthorized key acquisition 80.914s. Both respect agency/mechanical boundaries, but the key response is overly procedural and asks a generic next-action question. Latency is close to the configured 90s provider deadline.
- Local Qwen3.5 9B thinking, actual native root/SQLite, synthetic transport: 4/4 narrative publications, 4 inference calls, 9/9 runtime checks; 12.751s, 9.385s, 9.851s, 8.021s (median 9.618s). No party secret exposure, resource mutation, or runtime errors. Queued declaration boundaries and restart recall technically pass. Narrative defect: Ada answers the queued player's question prematurely, then repeats her dialogue; the recap repeats the action as current fiction and narrows an unknown sound origin. No fabricated PC movement was observed. P1-04/P1-05 remain open.
- Artifacts: `.reports/conversation-pm-local-default-20261125/result.json` and `.reports/native-conversation-pm-local-native-20261125/result.json`. No cloud fallback, actual Discord sends, model configuration change, or live campaign changes. These tests do not replace deterministic native rules/post-roll regression qualification; PM-A/B/G remain open at that gate.
