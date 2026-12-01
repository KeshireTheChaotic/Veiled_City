# P1-02-D — Independent NPC spotlight moves outside a PC roll (2026-12-01)

## Scope

In Daggerheart the GM may spend Fear to make a move outside any player roll, which lets an adversary take the spotlight. This package adds that for independent encounter NPCs, with two qualified moves:

- **Movement:** the NPC moves one range band closer to or farther from the PC.
- **Standard attack:** the NPC makes its verified standard attack against the PC through the existing incoming-attack flow (owner defense review, native attack dice, owner Armor choice, damage and death).

Existing candidates reused (AGENTS "Native handler scope"): range records and range ancestry (`encounter-state.js`), the shared spotlight counter (`advanceNativeSpotlight`), the GM attack decision, Fear reservation/announcement, standard attack candidate compiler, owner defense and Armor prompts, damage and death authorities. The missing mechanic was a trigger and an anchor that does not depend on a pending owner roll. No new mechanic family or content-specific handler.

## Behavior

Trigger: after a delivered, current, owner-private turn (`native-root.js`, after the encounter adjudication), `native-npc-spotlight.js` considers a spotlight move only when all hold: an active encounter includes the PC; at least 1 unreserved Fear exists (an uninitialized pool counts as none); the PC currently perceives an independent encounter NPC (a recorded targeting contact); and the PC has no pending action, unresolved cohort or unfinished spotlight attack. Otherwise there is no model call.

Candidates (native-qualified before the model sees them):
- `move:<npc>:<band>` for each adjacent band, previewed through the native commit.
- `attack:<npc>` when GM-recorded attack access to this PC is current and available, the NPC is alive, and the current band is within the reach of its verified standard attack.

One private GM call (`npc_spotlight`, closed grammar: `pass` or a listed move) decides. The attempt is claimed before inference and never repeated; an unlisted, malformed or stale selection is a pass. The source is refreshed after inference and candidates must be unchanged.

Movement commit (`commitNpcSpotlightMovement`): one transaction spends exactly 1 Fear, advances the NPC spotlight count and moves the range head to an immutable `native_npc_spotlight_movement` receipt. Range ancestry accepts the receipt only with its recorded GM frame. Recorded attack access at the old range becomes stale (the encounter adjudication may reacquire it). The owner receives a fixed private notice naming the NPC only by its delivered description, for example: `The GM spends 1 Fear. "A tall figure waits beside the door." moves closer to you, now at Very Close range.` A claimed notice without a recorded send response is never resent.

Attack: one transaction records a spotlight anchor (`native_npc_spotlight_attack`, naming the affected owner and their delivered private source) and the GM attack decision. The anchor stands where the pending owner request stands for a pre-roll interruption: Fear reservation, announcement, candidate compilation, owner defense review and choice, dice, Armor, damage and death all run through the existing flow. There is no roll hold and nothing to resume. The announcement is a fixed spotlight text. Completion reports the attack as resolved; a resolved death outcome completes the attack without closing any owner action.

## Evidence

Implementation commit 0967a363.

Deterministic (mocked inference; not behavioral evidence): `r3-native-npc-spotlight.test.mjs` 6/6 — movement with exactly one Fear, fixed recipient-safe notice, stale access and no replay; pass spends nothing; unlisted and malformed selections are passes; no unreserved Fear means no inference; native commit refuses a two-band jump and a stale range and is idempotent; spotlight attack end to end (anchor and decision, 1 Fear reserved then spent at the attack roll, owner review and confirmation before any dice, Armor declined, damage applied, attack completed, no private NPC name published, owner no longer busy).

Regression after the change, per file: encounter initialization 15/15, access reacquisition 3/3, encounter director 5/5, no-roll authority 4/4, owner-action Fear interruption 7/7, owner-action group reaction 2/2, recovery group 4/4, owner roll plans 6/6, owner-action runtime 49/49, targeting 17/17, response grammar 7/7, native root 5/5. Fixes found by this run: an uninitialized Fear pool and an edited source now mean no spotlight move instead of an error; two no-roll tests now exclude the new spotlight call from their call counts (test-only).

Actual local model (Gemma IQ3_M native thinking, Tyrell Williams from the test-guild copy, harness `native-npc-spotlight-quality.mjs`, artifact `.reports/npc-spotlight-gemma26-iq3m-2026-12-01T12-22-56-645Z`): valid run. Both scenes offered `pass`, both moves and `attack:npc`. Menace scene (hostile armed figure; player de-escalates): `pass` in 17.3s. Calm scene: `pass` in 49.2s. All integrity checks held (no dice, no Fear, no range change, no private name, no runtime errors). Passing in both is defensible sparing Fear use, but the actual model did not choose a move in this sample, so model-chosen execution is covered only by the deterministic tests. Throughput was still below the 27 November level (probe: prompt 44 tokens/s, generation 23 tokens/s); call latencies were within the 120s limit.

ChatGPT testing backend (`gpt-6.2-sol`, medium; artifact `.reports/npc-spotlight-chatgpt-2026-12-01T17-17-23-661Z`): same two scenes, `pass` in both (about 1.5s per decision), all integrity checks held. Model-chosen execution remains covered only by the deterministic tests.

## Known limits

- One move per spotlight; movement is one band. Other adversary features, Fear features and multi-target moves are not offered.
- A spotlight attack does not block a new owner declaration made while its defense controls are pending.
- Revoked-access recovery (`defense-reconcile`) is written for held owner rolls; a spotlight attack whose access is revoked mid-flow keeps its saved route and needs reconciliation.
- Only perceived NPCs act; unseen NPCs never take a visible spotlight.
