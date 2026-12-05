# P0-02-M.03 forced and post-action movement checkpoint (2026-12-04)

Status: Open. Existing owner movement, native range heads, source-qualified attack settlement, NPC spotlight, temporary-condition clearance and defense completion were inspected before extending them. No independent movement engine or new game rule was introduced.

## Implemented and qualified

- Hooked: SRD 2.0 pp. 66-69 (Grappler tiers); Veiled City Modern Equipment, Spirit Chain. Source-qualified successful-hit forced relocation updates every tracked pair involving the NPC, preserving other pairs. The owner's explicit selection and GM-adjudicated destination bands are checked against current range hashes. No extra roll, spotlight or Fear. Predatory Grace (Veiled City Adversary Compendium, Pale Court Knight) prevents the first forced movement per scene; the prevention is recorded in the successful attack receipt.
- SRD p. 51: NPC Close movement after a standard attack uses the existing incoming defense/attack completion transaction. A staged exact movement plan commits only after a miss or resolved damage/Armor decisions; changed authority or death outcome requires fresh adjudication. One paid Fear, no additional spotlight. Receiver-safe movement notice and restart/replay proof.
- SRD pp. 51-52: an NPC clears a source-qualified temporary condition and then moves within Close using the existing clearance transaction and spotlight; preflight rolls back both operations. The actual Restrained condition from Rime Scepter is tested, not a fabricated condition. No extra Fear or dice.
- SRD p. 51: owner-declared Close movement after a peer attack reuses the owner roll plan and movement receipt, preserves the independent defender's choices and invalidates stale sight. Movement before a peer attack still requires new sight evidence.

## Evidence

- Forced movement focused tests: 3/3 (hit, miss, first Predatory Grace prevention; initial fixture target and source punctuation corrected). Complete tracked pairs, unchanged unrelated pair, dice count, receipts, and restart checked.
- Intent/schema tests: 18/18 after forced movement.
- NPC post-attack focused tests: 4/4. Full spotlight/intent/schema suite: 39/39, before the later clearance and peer-after extensions.
- Real NPC temporary clearance: 2/2 (standalone and clear-then-move).
- Peer after-attack owner-roll integration: 1/1, containing both hit and miss cases, restart, defender choice preservation, and rejection of preattack movement without fresh sight.
- These are deterministic/controlled runtime tests, not live Discord or actual-model requalification.

## Remaining acceptance

- Forced movement against PCs, forced movement from other source action/feature families, immunity/context rules (Traffic Saint Right of Way, Greenheart Maul Rooted), voluntary and forced movement within the same action, and repeat prevention/other scene tests.
- Actual PC Restrained recovery through source-qualified incoming effects; Null Foam and Root Snare are not interchangeable with a generic temporary condition; Pin to the Deal has a printed Finesse or Strength Roll (12).
- Peer movement before attacking with newly adjudicated sight and other supported action families with bundled movement. Actual model/transport qualification and final full regression after concurrent changes remain.
- Concurrent M.02 changes in the shared weapon files add paid forced-movement descriptors; their qualification is not counted here. No mixed commit or live deployment.
