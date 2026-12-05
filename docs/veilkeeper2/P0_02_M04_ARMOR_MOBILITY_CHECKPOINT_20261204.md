# P0-02-M.04 Armor mobility checkpoint (2026-12-04)

## Implemented
- .052 Sharp (SRD p.73): reused conditional attack damage dice, mixed groups, qualifying misses, critical and persisted claim. Closed; see Sharp checkpoint.
- .032 Wall-Crawling (SRD pp.51,72): source-qualified equipped passive permits wall walking as readily as ground; existing movement adjudication determines path, roll necessity and range. Existing equipment projection applies +1 Evasion, with equip/stow and baseline tests. No new roll or movement action. Closed.
- .039 Quick-Striding (SRD pp.51-52,73): current equipped proof extends bundled Action Roll movement to Far, including Spellcast, and prevents new Restrained conditions. Existing movement authority and receipts used; no extra spotlight or roll. Independent movement limits remain. Historical condition provenance is preserved; immune conditions cannot restrict movement while equipped. Source proof and ordinary range limits verified. Peer Grappling still deals damage and cannot apply Restrained. Full Spellcast settlement regression passed; Closed.

## Evidence
- .reports/p0-02-m04-sharp-group-v2.txt: 1/1 (three group scenarios).
- .reports/p0-02-m04-armor-mobility-v2.txt: 25/25 (mobility, intent and schema).
- .reports/p0-02-m04-quick-striding-peer.txt: 1/1 (peer attack and immunity).
- .reports/p0-02-m04-quick-striding-settlement.txt: 1/1 (success/failure, one roll, restart, replay).
- .reports/p0-02-m04-wall-regression.txt: 33/34; initial private armor offer test did not deliver notice. Instrumented identical fixture rerun .reports/p0-02-m04-armor-debug.txt: 1/1, private offer/equip/stow/recall passed. Exact root cause not isolated in concurrent working tree; retain original failure. No actual-model qualification or live deployment.
- .reports/p0-02-m04-quick-striding-spellcast.txt: 1/1 (eight Close/Far before/after success/failure scenarios; restart and replay).

## Files and remaining work
Source profile, existing native no-roll/intent/schema/feature-roll compilation, owner plan, encounter, peer and group reaction condition paths; focused mobility and existing owner/peer/feature test suites. New test intent-to-add only (ignored by legacy ignore rule). No mixed commit in concurrent shared worktree. Current Armor acceptance 63/82 closed, 2 in progress, 17 open; accounting zero drift. M.04 parent remains open. Remaining exact Armor IDs: .004/.011 environmental/Agility reaction controls; .031/.059 contextual traversal/immunity/advantage; .037/.079 incoming pre-roll defense; .040/.042/.062/.075 resource substitution and mark/spend triggers; .053 paid Spellcast advantage; .055 roll review conversion; .056/.080 lethal prevention/death roll; .073 paid movement; .074/.077 attack and damage retaliation; .076 truth-signal authority; .081 damage negation and repair persistence. Next: .037/.079 shared incoming pre-roll defense, including the affected peer owner review before entropy. Reuse source-qualified existing authority and native resource/limited-use/event machinery; do not treat unsupported source routes as complete.