# NC0 coordination handoff — 2026-12-04

**Current status:** The owner approved superseding the unfinished P0-02-M queue, designated NC0 sole integration owner, and confirmed the legacy writers stopped. The queue retirement and [transfer ledger](NC_TRANSFER_LEDGER.json) are in place locally. Gate A is released from `d16f892b8e660b726f04ad37f56c18ada48e1d65`. See [NC_BASELINE](NC_BASELINE.md) for the pinned evidence and [NC_CONTRACTS](NC_CONTRACTS.md) for exact claims, integration ownership, and readiness.

The sections through “Coordinator recheck” record the pre-approval inventory and its observations. The ownership and queue status there are historical.

## Captured state
- Rebuild: rebuild/veilkeeper2-audience-first at 90cf54c26ee62a8eca4be957360235caac0cca2d.
- 469 pre-report affected paths; 224 modified, 17 intent-to-add, 228 untracked. No staged content changes.
- 11 registered worktrees: baseline, detached historical checkout, rebuild and 8 M.02 worktrees.
- Exact statuses, SHA-256 hashes, branch heads, divergence, path overlaps, 24 source/document hashes and all 475 original register rows: NC0_COORDINATION_INVENTORY_20261204.json (SHA-256 8807ba8df904435dc9d48b95975c98fbb8840c90635eeb5ace838cd17dd7ae98).
- 215 unfinished nested rows; 248 recorded closed and 3 excluded; parent and subphase rows retained separately. M.05?M.08 broader parity/source obligations need separate review. No transfer yet.
- Inventory revalidation: exact rebuild status and bytes, all 24 source hashes and all 475 register lines matched before writing this report. Not a lock or a reviewed commit.

## Existing implementors: reconciliation requests (acknowledgment outstanding)
| Branch | HEAD | Local changes | Disposition |
|---|---|---:|---|
| m02/bouncing | 9470c21f035e | 0 | Preserve; owner acknowledgment pending |
| m02/hooked | ce9dd63d56b4 | 0 | Preserve; owner acknowledgment pending |
| m02/integration | 9470c21f035e | 0 | Preserve; owner acknowledgment pending |
| m02/otherworldly | 04b9e5252c5a | 0 | Preserve; owner acknowledgment pending |
| m02/quick | 298ac6ef10be | 6 | Preserve; owner acknowledgment pending |
| m02/rebounding | b85918b23c80 | 0 | Preserve; owner acknowledgment pending |
| m02/ricochet | 9470c21f035e | 1 | Preserve; owner acknowledgment pending |
| m02/startling | 7b73c40c1688 | 0 | Preserve; owner acknowledgment pending |

The current rebuild register records Hooked, Otherworldly, Rebounding and Startling closed on later scoped evidence; Quick, Ricochet and Bouncing remain in progress. The older M.02 branches are not automatically equivalent or integration candidates. Rebounding branch report explicitly leaves failed-attack reroll open, while the rebuild register records later private keep/reroll and peer cases. Do not cherry-pick older executors blindly. The Ricochet uncommitted pc-attack.js delta is retained for comparison; Quick has six untracked evidence/debug files. No branch is deleted or merged.

The m02/integration branch changes 23 paths since its merge base, 12 overlapping dirty rebuild paths:
- `bot/src/v2/discord-roll-commands.js`
- `bot/src/v2/native-intent-adjudication.js`
- `bot/src/v2/native-no-roll-authority.js`
- `bot/src/v2/native-roll-narration.js`
- `bot/src/v2/rules/action-store.js`
- `bot/src/v2/rules/encounter-state.js`
- `bot/src/v2/rules/owner-action-roll-plans.js`
- `bot/src/v2/rules/pc-attack.js`
- `bot/src/v2/rules/srd-throw-profiles.js`
- `bot/tests/veilkeeper2/helpers/native-feature-use-fixture.mjs`
- `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs`
- `bot/tests/veilkeeper2/r3-pc-attack-damage-mitigation.test.mjs`

## Ownership acknowledgments needed
Each existing implementor must confirm stop of old M.02?M.08 implementation, exact base and checkpoint SHA or explicitly uncommitted paths, tests/evidence, unresolved obligations, and release of shared-file write claims. Do not stage unrelated work. M.03/M.04/M.05/M.06/M.07 and shared P0/P1 owners are not inferred from branch names. Local session visibility does not prove a chat/agent has stopped.

For NC0/NC5 use one coordinator. NC1?NC4 and NC6?NC7 may inventory/design only until reviewed baseline and exact claims are approved. NC5 may inspect only. Existing queue/register/accounting/resume files remain unchanged. Explicitly hold new old-queue scheduling at coordination level pending owner transition authorization and implementor acknowledgments; this advisory is not a scheduler-enforced freeze.

## Handoff acceptance
1. Obtain owner authorization for terminal supersession and actual handoff acknowledgments; distinguish inactive worktree from relinquished ownership.
2. Reconcile each differing source and checkpoint in an isolated integration candidate; preserve current closed scope, owner exclusions, actual source semantics and receipt compatibility.
3. Review and pin intended commit; validate source and affected tests, then publish NC_BASELINE, NC_CONTRACTS and requirement-level NC_TRANSFER_LEDGER.
4. Only then change accounting/status/selection and resume pointers; assert zero runnable superseded work, no false completion, no orphan obligations. Preserve independent gates.

No new mechanics, no production changes, no source edits, no commit, no process termination. Only unique local inventory/report files created.

## Coordinator recheck

Gate A remains blocked. The kickoff authorizes inventory and conditions queue retirement on owner approval. The prior design and coordination chats contain no affirmative approval to retire the queue. The eight M.02 worktree checkpoints still match the inventory, including the six Quick files and the Ricochet `pc-attack.js` delta. Existing weapon, armor, and consumable implementation chats reported scoped checkpoints. A checkpoint or idle chat does not release file ownership. Obtain checkpoint and shared-file ownership acknowledgments before selecting an integration candidate. NC1–NC4 and NC6–NC7 may continue read-only preparation. NC5 remains read-only under the NC0 coordinator.

The rebuild has zero staged content changes, 224 modified files, 17 intent-to-add entries, and 230 untracked files including the two coordination artifacts. All 469 pre-report path statuses and hashes, 24 source hashes, and 475 register rows matched the snapshot. Git lists 11 worktrees. The detached historical checkout's live status could not be read because access was denied. `node bot/scripts/veilkeeper2/priority-accounting.mjs` exited 0 with zero drift. This check validates the existing register. Selection after supersession and restart remains untested because the queue transition is pending.

| Original scope | Recorded state | Requirements to reconcile before transfer |
| --- | --- | --- |
| P0-02-M.01 | Closed | Retain verified attack evidence and exercise the integrated attack path in NC6. |
| P0-02-M.02 | In progress | 34 unfinished nested entries. Keep two ammunition exclusions. Review mixed-target weapon coverage and the shared attack, throw, defense, and Minion gates. |
| P0-02-M.03 | Open | Four unfinished nested entries. Review bundled and forced movement, reaction order, and exact positional evidence. |
| P0-02-M.04 | Open | 177 unfinished nested entries. Keep the Gloves of Alacrity ammunition exclusion. Review armor, loot, consumables, field gear, economy, and shared gates by source. |
| P0-02-M.05 | Open | Review refresh and expiry, special recall/loadout, subclass and multiclass grants, split or absent party progression, standing full-marked HP eligibility, and project rolls during rest. Preserve deferred live Discord execution. |
| P0-02-M.06 | Open | Review opposed non-attack reactions, mixed NPC/peer coverage, remaining riders and defenses, continuation, and parity. Preserve normal costs and compulsory effects, owner-controlled voluntary decisions, private defense and death. Standard PvP uses no bilateral consent gate and grants no player resources. |
| P0-02-M.07 | Open | Review causal Fear for Many Deaths and broader defense, reaction, adversary, and environment coverage, including overlaps with the separate shared-reaction package. |
| P0-02-M.08 | Open | Retain the scoped fixed-RNG comparisons. Resolve wider source-backed parity through registered settlement, including defenses, reactions, and mechanics added since the earlier comparisons. Exclude obsolete bilateral PvP and ammunition mechanics from parity. |

The register still makes P0-02-M available to the old queue. The inventory preserves the original rows and evidence for review. It does not establish requirement-level transfer, full coverage, file claims, or an immutable baseline. Keep P0-02-N, P0-05, R3, R8, and release and migration decisions under their existing gates. Resume at NC0 Gate A after owner approval and write-claim reconciliation.

All seven consolidation lane chats are visible locally. NC2 and NC3 are checking for published ownership and baseline evidence, NC5 is tracing retirement dependencies, NC6 is inventorying coverage, and NC7 is mapping existing qualification evidence. These activities can proceed read-only. NC1 and NC4 are present, with no new write claim confirmed in the material reviewed. The separate NC5 chat is an audit lane until Gate A clears. NC0 and NC5 retain one integration owner for write access. Lane activity does not release any of the legacy worktree claims.

### NC3 read-only proposal

NC3 proposes ownership of pure timing, eligibility, and window helpers and dedicated tests. The coordinator would retain shared event history and receipt schemas, action-store, attack and rest settlement, and Discord delivery. Preserve owner, item, and source ancestry, private refusal and per-participant reaction authority, claim-before-draw, and rollback and replay. Use ordered committed events to distinguish the next eligible damage roll from the next successful attack. Scene epoch, affected-actor spotlight, and participant-specific rest history each govern their own expiry or refresh. Keep feature-only refresh distinct from rest benefits.

Verified candidate IDs in the existing register are P0-02-M.03.16 for interrupted and bundled post-hit movement, P0-02-M.03.18 for bundled condition clearance and travel ordering, and P0-02-M.04.387 for the Mnemonic Potion waiver in dedicated Spellcast and reaction controllers. Mixed-cohort attacks also have sequencing dependencies to review when the ledger is assembled. The three register entries remain In progress. Exact file claims and the approved baseline remain pending under Gate A.
