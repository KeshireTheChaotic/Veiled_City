# P0-02-J.11 — Fresh directional access after movement or changed fiction (2026-11-27)

Scoped deterministic acceptance. P0-02-J remains in progress (.12 broader successful group follow-up open).

## Existing candidate and missing mechanic

Directional NPC→PC attack access (`encounter-state.js`) binds the exact current range frame. Successful movement (J.02) already made the old record unusable: `inspectEncounterAttackAccess` throws, so stale access never authorizes an attack. The missing piece was reacquisition. The encounter director (`native-encounter-director.js`) only offered the GM NPCs whose *contact* was missing or expired. After movement the PC's contact stays valid, so the NPC was never a candidate again and access could never be re-established. No new handler or store was added; the existing director, access record and GM authority are reused.

## Change

- In the director's evidence capture, NPCs in the active encounter whose recorded access head no longer verifies against the current frame are listed as `staleAttackAccess` (actor and current range band) in the GM-private adjudication context.
- The GM may return `attackAccess` for those NPCs (`available` or `unavailable`) or omit them when uncertain. Contacts remain limited to the existing contact candidates and are not rewritten.
- Reacquisition writes a new access revision through the existing `recordEncounterAttackAccess` path (independent GM source, optimistic revision, frame bound to the new range). Omission writes nothing; access stays unusable.
- An NPC with current access is not re-adjudicated, and a scene with no stale access and no new contacts makes no model call (unchanged).
- Fix: the director's encounter options now include `gmSourceAuthority`. Reading a range that a rolled movement changed verifies that receipt's origin, so the existing active-encounter range check would also have failed after movement.

Changed fiction other than movement is covered by the same rule: any change to the access frame (range, control or attendance revision) makes the record stale and eligible for the GM's next delivered private turn.

## Files

- bot/src/v2/native-encounter-director.js
- bot/tests/veilkeeper2/r3-native-access-reacquisition.test.mjs (new)

## Evidence (deterministic, mocked inference; not behavioral evidence)

- r3-native-access-reacquisition 3/3: successful rolled movement Close→Very Close makes access stale; the next delivered owner turn presents only the stale access to the GM; `available` and `unavailable` each record revision 2 bound to Very Close, with the contact unchanged; a later turn makes no further call; omission leaves the revision-1 head unusable and unchanged. No extra dice.
- Compatibility: r3-native-encounter-director, r3-native-owner-action-group-reaction, r3-native-owner-action-fear, r3-discord-incoming-defense, r3-native-no-roll-authority and r3-group-reaction-trigger 82/83. The one failure, `recovered owner can declare fresh feature stakes and resolve a new native roll after death` (contact revision 1, expected 2), fails identically with the previous director and at the session-start commit 93c30f54 in a clean worktree. It predates this change and is recorded as a known issue, not counted as passing.

## Follow-up 2026-11-27: actual local model evaluation and corrections

Harness `bot/scripts/veilkeeper2/native-access-reacquisition-quality.mjs` routes every GM call (intent adjudication, narration, pending-action review, Fear arbitration, post-roll narration, encounter/access adjudication) to actual local Gemma IQ3_M native thinking. Dice (Hope 12, Fear 5), stores and Discord transport stay deterministic. The character sheet is the active character from the authorized test-guild copy of the legacy database (Tyrell Williams, level 1 Rogue/Nightwalker; read-only; no Discord user identifier copied). The shared fixtures gained an optional `level` (default 2) so native life/defense/Hope stores are initialized from that sheet. Two scenarios: approach the figure (expected `available`) and run away down the hall (expected `unavailable`). Strict rubric: omission is not counted as a correct `unavailable`.

Corrections made from the actual evidence:
- Encounter adjudication output was fenced JSON and proposed a non-candidate contact. `native-response-schema.js` now constrains `encounter_adjudication` to closed keys, with contact and access actor IDs limited to the entitled candidates in the context. Schema suite 7/7.
- With only the range band, the GM omitted every reassessment. Each stale entry now carries the NPC's standard attack from its hash-verified stat block (via `inspectEncounterNpc`), and the instruction states how range bands nest. The GM still decides.
- Earlier harness scenarios were invalid: a fixture sheet with only Instinct made the native rule refuse Agility (correct fail-safe), and a retreat behind an iron grate the fiction never established was correctly judged unresolved.

| Run (UTC) | Approach | Retreat |
|---|---|---|
| 17-06-49 (grammar; no attack data) | Agility roll Difficulty 15, Melee; GM omitted access | Agility 15, Far; GM omitted (vacuous) |
| 17-19-09 (grammar + standard attack; strict) | Agility 15, Melee; post-roll narration failed to operational notice; GM omitted access (expected available) | Agility 15, Very Far; GM recorded `unavailable` (correct) |

All integrity checks passed in both final scenarios: no dice before the owner pressed Roll, only owner dice, private NPC name never published, contact unchanged, Fear unchanged, access bound to the current range or left stale, reassessment requested exactly once, no runtime errors. Semantic result 1/2. The approach omission follows a failed post-roll narration: the arrival was never delivered as fiction, so the omission is a defensible reading. Post-roll narration failed or hit the 120s deadline in three of four actual runs. That is recorded against P1-05 narration quality/latency, not treated as a J.11 pass. Encounter adjudication took 61-63s with constrained output. Artifacts: `.reports/access-reacquisition-gemma26-iq3m-*`.

Deterministic after these changes: r3-native-access-reacquisition 3/3 (packet now includes the verified standard attack); encounter director, owner-action group reaction and owner-action Fear 13/13.

## Limits

- While a stale access stays undecided (the GM omits it), each later delivered private owner turn asks again: one extra private GM call per turn until the GM decides or the fiction changes.
- Access that was never recorded still requires the existing contact-candidate route.
- Actual-model semantic acceptance is not established (1/2, one sample each); P1-05 owns repeated behavioral qualification.
