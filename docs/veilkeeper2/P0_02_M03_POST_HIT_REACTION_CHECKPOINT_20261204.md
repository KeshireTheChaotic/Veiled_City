# M.03.16 post-hit movement checkpoint (2026-12-04)

## Implemented
- Reused native standard attack context, incoming defense and damage receipts, featureCostPlan, group reaction plan/activation/owner-roll/effect/completion lifecycle, PC condition recovery and encounter range writer. River Hound standard attack is source-qualified; no duplicate rules engine.
- SRD 2.0 pp. 48-49, 51-52, 90, 94; Veiled City ADVERSARY_COMPENDIUM.md / River Hound / Drag Down. The printed additional Fear follows an actual successful attack, not a new spotlight. Ahuizotl Drag and Bag is a source-defined forced destination example; Drag Down instead directs Very Close travel toward nearest significant water. Exact terrain excerpt and GM-adjudicated tracked pair geometry required; no terrain fabrication, no assumption of attacker-relative destination.
- The completed incoming hit is the immutable causal parent. Recomputed recorded attack/damage faces and checked actual mitigation, current profile, source, owner, trait and range. No artificial PC Action Roll. Shared private announcements and owner entropy claim; one Fear; no extra spotlight.
- Failed Strength Reaction Roll (12) commits movement and Vulnerable until footing is regained. Success and critical success do neither. Existing condition recovery exposes the printed recovery requirement; the automatic-dispatch integration then verifies player-declared, GM-adjudicated footing recovery and persistence. Historical effect/range/completion receipts survive restart.
- Default independent NPC spotlight attack dispatch now offers the optional feature to the GM following the actual owner's committed damage receipt, with exact delivered terrain evidence, bounded private selection, source revalidation and idempotent trigger. No selection on a miss or insufficient Fear. Recovery uses recorded selection and existing reaction continuation. The scripted provider is not actual-model qualification.
- Initial failed-reaction integration uncovered a range reader assumption that all receipts have array-shaped after; fixed and rechecked.

## Focused validation
- Six distinct deterministic cases passed: hit/miss preflight, failure/success/critical settlement, default dispatch with footing recovery. The initial range-reader defect was fixed and the failed case rerun successfully. Full shared regression separately tracked.

## Remaining
- M.03.16 remains in progress: pre-roll Fear interruption parent ordering, interaction with subsequent bundled NPC movement, rolled and rejected footing recovery variants, additional prevention/negative/transport recovery tests. The current adapter deliberately declines unsupported orderings. Exact terrain evidence checks provenance; significance, nearest water and theater-of-the-mind geometry are GM adjudications, not a spatial simulation.
- M.03.17 remains open: Break the Line, printed Stress attack/push and independently affected ally choice under HR16 v1.
- M.03.18 remains in progress: immediate No Appeal ordering before bundled voluntary travel and broader condition-origin/hidden participant qualification.
- M.03.19 remains open: final cross-family and actual-model qualification.
- No live deployment or mixed commit. Other concurrent changes retained.
