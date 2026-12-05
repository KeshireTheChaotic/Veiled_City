# P0-02-M peer movement and conversational transport checkpoint (2026-12-04)

## Source and reuse audit
- SRD 2.0 pp. 51-52, 92: reuse native encounter range/targeting stores and independent GM encounter adjudication. Explicit PC-only conflict positioning and directional delivered sight are verified; no inference of reciprocal contact from attendance. Existing NPC behavior remains intact.
- SRD pp. 51, 92: existing movement resolver handles explicit peer pair ranges; conversational discovery now includes entitled peer ranges. Moving never moves the target, invalidates stale sight, and preserves exact prior receipt replay.
- SRD pp. 47-50, 92 and Veiled City AGENTS.md (2026-12-03 PvP override): existing owner Action Roll and weapon plan is used for supported single-target peer attacks, no bilateral consent, no player resource gains. Unarmed Strength/Finesse d4 Proficiency already existed; no new weapon/dice family. Unsupported peer riders, reroll policy and bundled movement are held, not simplified into new rules.
- SRD pp. 50, 53, 72, 92: existing private incoming-defense prompt, readback, component journal and damage/death ingress now accept the exact committed peer hit. No GM d20 or Fear debit is invented. Defender selects mitigation privately, attacker cannot select it. Verified completion supports original roll recovery without rewriting its receipt. Consequences wait for defense and required death resolution; no attacker-visible defender sheet or resource totals.
- All newly extended rule paths have source references in adjacent comments. No ammo mechanics.

## Evidence
- Movement regression: 5/5 (.reports/p0-02-m-peer-movement-recheck.txt).
- Peer core and private defense integration: 2/2, including lethal and nonlethal private button settlement, foreign owner rejection and restart (.reports/p0-02-m-peer-defense-transport.txt).
- Director, intent and response schema: 23/23, including default PC-only conflict initialization from delivered narration and directional contact (.reports/p0-02-m-peer-director.txt).
- Default conversational declaration -> owner roll -> private affected-owner mitigation -> consequence narration: 1/1, exactly three fixed dice, no narration before mitigation, exactly one after, restart replay (.reports/p0-02-m-peer-runtime.txt).
- Suites overlap; counts are not additive unique coverage. These are local/mock Discord tests, not live execution.

## Remaining boundaries
M.03: forced movement, conditional movement and other action timings. M.06: adding new peer ranges to mixed active encounters, opposed non-attack reaction ingress, dynamic defense/rider/multi-target coverage, wider cross-action arbitration and parity. Peer continuation after resolved death and Fear needs additional end-to-end qualification. No blanket phase closure. M.01 closed; M.02-M.08 remain open. No live campaign state or unrelated worktree changes overwritten. No mixed commit or deployment.
