# P1-03-D/E continuation: perception and mundane identity persistence

## Native overlap and source rules

- Directional sight and attack access already have separate native ledgers. The encounter director now reconsiders explicit delivered sight-loss and reacquisition evidence via existing recordTargeting, rather than inventing an additional targeting mechanic. SRD 2.0 pp. 51-52 (range, line of sight and Hidden); Veiled City MULTIPLAYER_GM_RULES sections 2, 6-7.
- Existing native recall causes, weights and decay, plus the established mundane identity-only threshold in frameworks/world/identity-persistence.js, provide the reusable persistence basis. Veiled City WEIGHTED_LORE_FRAMEWORK sections 4-5, 7-8. This is narrative retention, not an SRD mechanical effect.
- Faction pressure audit: SRD 2.0 p. 190; Veiled City GM_PRIVATE/FACTIONS/FACTION_DOSSIERS.md, AI_GM_CONSTITUTION.md and DAGGERHEART_MULTIPLAYER_CORE.md. Legacy world seed-drafts and gm-event-persistence use the generic clock store. No verified v2 campaign clock progression authority was established in this slice; do not duplicate the legacy clock system or substitute wall time, scene changes or conversation counts for authenticated fictional progression.

## Implementation

- Only fresh, exact, unique delivered observation excerpts can nominate a current contact for independent GM review. Withdrawal records unavailable via the existing directional targeting authority. Reacquisition requires a new affirmative sight excerpt and yields a new opaque target reference. Old references remain unusable. No automatic reciprocal attack access, no roll or resource changes. Ordinary turns without a qualifying cue do not re-open unchanged contacts.
- GM-private promotion of independently authored, registered ordinary NPC identities uses existing authenticated in-character owner mention causes (weight 3), each paired with an explicitly authored, delivered NPC reply for that same source and audience. OOC, recovered/undelivered speech, non-owner sources, proxy actors and unrelated identities do not qualify. Distinct source and exact message hashes are required for the score, grouped by owner/actor/recipient scope. Existing fictional-tick decay and threshold 20 apply; seven distinct full-weight mentions can reach 21.
- The promotion receipt is immutable and independently validates source, actor/identity ancestry and recorded recall evidence. It marks the identity durable in the private world index and inspection, without editing identity content, canon, owner control, knowledge entitlements or resources. No new provider calls for promotion.

## Evidence

37/37 passed on the combined regression: r3-native-world-registration, r3-world-authoring-root, r3-world-record-history, r3-world-context-cursor, r2-recall, r2-receipt-recall and r3-native-encounter-director. New cases include explicit withdrawal, quiet turn, reacquisition after restart, rejected unquoted cue, six mentions below threshold, duplicate exact text not inflating promotion, OOC exclusion, seventh distinct mention crossing threshold, and durable private projection after restart. Early fixture-only failures were corrected; overlapping focused runs are not added to the total. After restricting the response grammar to withdrawable currently available contacts, final encounter/world-registration rerun passed 18/18 (overlap, not added).

Actual ChatGPT/Codex sign-in backend synthetic one-word re-probe on 2026-12-04 returned chatgpt_http_429 / provider_request_failed. Prior 0/9 actual reviewer output remains unqualified. No credentials logged, no model substitution, no live deployment or successful latency claim.

## Remaining closure boundaries

P1-03-D: directional sight slice is qualified; dynamic encounter roster/range and broader cross-scene actor lifecycle remain open.
P1-03-E: mundane NPC promotion is qualified for the above native source path; location promotion, broader causal sources and unstructured identity/collision coverage remain open.
P1-02-E: verified faction progression authority, multi-scene introductions and autonomous response opportunities remain open.
P1-05-F/G/H: actual model behavior and successful live-turn latency remain unqualified; backend 429 is an external blocker.

Working tree only. Concurrent P0-02-M/N changes overlap shared root and schema files; no mixed commit or destructive operation. No new game or house rule added.
