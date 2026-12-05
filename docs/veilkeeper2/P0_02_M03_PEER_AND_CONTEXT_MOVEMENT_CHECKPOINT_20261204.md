# P0-02-M.03 peer, conditional and contextual movement checkpoint

2026-12-04. Reuse audit: encounter pair-range heads, owner Action Roll plan, targeting, peer-hit/incoming damage, PC reaction-condition window, owner-private interaction receipts, and existing source-pinned weapon descriptors are the authoritative paths. No parallel movement engine or invented dice, cost, condition or terrain rule.

## Implemented

- SRD 2.0 pp. 51, 66-69, 92; Veiled City AGENTS.md PvP: Hooked against a PC uses the same complete tracked pairs as NPC forced movement; only a hit relocates, no bilateral consent, no defender resource decision, no PvP player gains. Owner approach and pull are sequenced on one roll using projected exact range hashes.
- SRD p. 51: peer movement before attack bridges the original contact with the exact committed approach receipt for this attack only. Subsequent sight remains stale and requires independent GM adjudication. Owner movement after an ordinary peer attack remains supported.
- SRD pp. 50-52, 62, 65, 72: a printed automatic weapon condition imposed on a PC derives from actual post-mitigation damage, not raw attack damage. Freezing (Rime Scepter) requires two HP marked; existing temporary condition recovery and dependent movement reuse the same PC condition window. Private delivered condition evidence comes from the exact existing defender interaction reply.
- Veiled City Modern Equipment / Greenheart Maul (Rooted): exact equipped item and GM ground adjudication; forced relocation is prevented on natural ground. Voluntary movement remains an owner choice.
- Veiled City Adversary Compendium / Traffic Saint (Right of Way): exact source, living active Saint, current range within Close, established world alliance and GM-adjudicated marked-route travel. Unknown relevant context fails closed. Context is adjudicated like relative ranges (SRD p. 51); it is not a player-created world fact or a new terrain simulation. Predatory Grace applies to its first forced-movement instance in the scene, including overlapping preventions.
- SRD p. 51: explicit legal Close movement incidental to another ordinary non-feature Action Roll uses the existing movement receipt and roll plan; movement is independent of that roll's result. Printed feature and attack mechanics cannot be substituted by this classification.

## Evidence

- Peer Hooked: one focused integration test, four hit/miss and stationary/approach cases, including restart.
- Peer pre/post attack movement: two focused integration tests, each with hit/miss branches.
- Actual PC Restrained: two focused tests passed, including Armor prevention and successful/failed recovery, restart. Initial run reached Windows fixture cleanup but open SQLite connection prevented removal; corrected fixture connection lifecycle and reran successfully.
- Rooted: one focused integration test, natural and other ground, unknown context rejected, restart.
- Right of Way: one focused preflight test, marked route, non-marked route, non-ally, unknown context; no full action settlement qualification claimed.
- Incidental Close movement and ordinary movement success/failure regression: 3/3, including deterministic roll and restart/replay.
- Intent/schema: 20/20 after the intentional incidental-movement grammar extension and updated expected variant assertion.
- All code references the checked-in SRD 2.0 and Veiled City source text. Deterministic fixture qualification, not live Discord or actual model.

## Remaining acceptance

M.03 remains open, not reclassified as complete. Other forced-movement effects (e.g. source-specific adversary and domain features) must enter the same range authority from their actual source-specific action/condition settlement. The current forced effect proof is still scoped to native PC attacks. Voluntary movement after a forced rider needs separately adjudicated hit/miss geometry. Existing source-pinned domain Spellcast preparation is a separate lifecycle; ordinary incidental travel must not bypass it. Right of Way full settlement/restart and general feature bundling/actual-model coverage remain to qualify. Special source-specific restrictions such as Null Foam and Root Snare are not silently converted into a generic temporary recovery rule.

No mixed commit, live deployment, or populated rollback; concurrent M.02/M.04 and other work remains intact.
