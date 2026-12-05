# P0-02-M.03 clearance reaction ordering checkpoint

2026-12-04. Scope: M.03.18, existing source-triggered condition-clearance movement.

## Reuse and decisions
- Reused source-pinned movementReactionRule, NPC temporary clearance, owner condition-clearance and Action Roll receipts, featureCostPlan, existing NPC movement/range writer, native spotlight GM selection, private notice and replay handling.
- SRD 2.0 pp. 48, 51-52, 94 and Veiled City ADVERSARY_COMPENDIUM.md / No Appeal: actual qualifying clearance, independent NPC Stress cost, movement into Very Close, no extra Fear or spotlight. Tier 2 reaction examples distinguish printed costs from expressly granted spotlights.
- NPC target branch binds the actual paid clearance to the previous delivered spotlight notice and verifies its condition ancestry; no inferred clearance or owner decision. Observer notices avoid exposing private identity/range of another target.
- Rolled PC clearance now considers the reaction from the exact intrinsic effect and committed owner interaction before a discretionary GM consequence. Hope and Fear both qualify, including a subsequent group reaction. Pending unrelated actions remain blocked; only the exact settled intrinsic parent is excluded from the internal busy check. Public busy-reader signature remains unchanged.
- No new house rules, separate NPC movement engine, or simulated parent PC action.

## Evidence
- Recovery/group-reaction integration suite: 7/7, including new Fear-success ordering and existing Hope/no-roll paths.
- NPC clearance and ordinary NPC bundled clearance: 3/3, including actual NPC-target No Appeal, one Stress, no extra spotlight/Fear and restart/replay.
- Ordinary NPC spotlight regression: 4/4, including complete/incomplete observer range windows and pass.
- Negative cases: failed recovery, out-of-range clearance and optional GM pass, 3/3.
- Total 17 distinct deterministic cases in these runs; not actual-model qualification.

## Remaining
- M.03.18 stays in progress: immediate reaction between successful clearance and explicitly subsequent bundled travel needs an ordered conditional geometry/settlement path. Current code intentionally holds that branch rather than treating movement after the trigger as prior geometry. Scope is presently delivered, source-qualified visible encounter participants; broader hidden/other condition origins remain unqualified.
- M.03.16 Drag Down stays open. Existing group reaction activation/roll/delivery family currently binds to an unresolved PC roll and spends a spotlight; a successful incoming hit needs its own native causal parent and printed Fear payment, terrain evidence, complete forced movement and footing recovery. Reuse group roll/delivery and range writer; no fabricated PC roll.
- M.03.17 Break the Line stays open. HR16 v1 specifies ally of primary target, range from that target and independent affected controller Stress-or-push choice; do not infer ally or failure from silence. Standard attack and group owner choice families exist but need source-triggered composition with Stress payment and movement.
- M.03.19 final cross-family regression and actual-model qualification remains open.
- 15/19 closed (78.9%), 1 in progress, 3 open. No mixed commit or live deployment.
