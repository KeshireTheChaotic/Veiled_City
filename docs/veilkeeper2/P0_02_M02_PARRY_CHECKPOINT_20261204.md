# P0-02-M.02 Parry checkpoint (2026-12-04)

## M.02.58 Closed
SRD 2.0 pp. 50, 58, 67, 92; Bladed Fan and Parrying Dagger. Reused native incoming defense, existing Fear claim and incoming damage settlement, component observation and action event journal. No new resource cost, database table, attack roll or model operation. Standard NPC incoming hits use the already-confirmed defense dice claim; peer hits preserve the original attack and bind a distinct affected-owner private defense dice receipt before Armor. Matching natural contributing damage faces are discarded (including actual bonus dice); retained damage uses printed Serrated conversion and excludes a previously discarded lowest die. Flat modifiers and critical maxima remain. Saved entropy is verified, uncertain claims hold without redraw, and peer completion validates the resulting damage receipt. No PvP player resource gain.

## Evidence
- .reports/p0-02-m02-peer-parry-final.txt: 3/3 (both profiles and existing ordinary peer attack).
- .reports/p0-02-m02-parry-final-unit.txt: 9/9 (source, contribution arithmetic, acquisition and dice regressions).
- .reports/p0-02-m02-parry-closure.txt: 6/6 (both profiles NPC and peer, restart, wrong-owner rejection, full imported profile parity).
- Catalog: 294/326 equip-qualified, 32 held. Two additional profiles qualified. Existing shared .97 mixed-group and .100 actual-model/comparative gates remain; no live deployment.
- Tests added to existing Discord fixture plus focused local test ignored by repository legacy test ignore rule. No mixed commit due to concurrent changes.

## Next
Deflecting overlaps Armor .037/.079 pre-roll defense integration: reuse that shared authority (Armor Score vs available Armor Score, source-specific, voluntary slot marking). Braced overlaps post-damage retaliation; Sheltering needs shared same-damage cohort. Do not add competing handlers while Armor work is changing the same pipeline.
