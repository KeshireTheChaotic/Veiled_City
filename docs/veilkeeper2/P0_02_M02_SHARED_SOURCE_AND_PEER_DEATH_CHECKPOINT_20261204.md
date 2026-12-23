# P0-02-M.02 shared source and peer death checkpoint - 2026-12-04

## .96 closed (scoped source reconciliation)

SRD pp. 55-69, 76-77; Veiled City MODERN_EQUIPMENT.md. Reused the existing inventory catalog, canonical equipment ledger, attachment planner, ordinary attack, damage and limited activation authorities. `printedWeaponFeatureDeclarationsMatch` checks serialized base feature declarations against the exact printed catalog: omission does not change qualification, unsupported additions fail, and qualified attachments stay separate. Acquired equipped records also recheck base stats, tier, hands and slot. Exact printed features remain authoritative; no new gameplay feature handler.

All 326 catalog profiles compare identically with omitted declarations or an empty feature array; forged additions and changed damage are rejected. 292 equip-qualified; 34 held by other feature gates. The scoped source reconciliation gate is closed; executing each remaining weapon feature and full comparative behavior are separately tracked, not counted here. Native transaction test acquired a Longsword, attached Greatstone, Gem of Might and Airblade Charm, equipped it and verified each receipt on reopening. A separate native owner attack exercised an acquired Longsword with Greatstone, Gem of Precision and Airblade Charm simultaneously: exact selected trait, one use consumed, Powerful damage, no extra attack roll, replay unchanged.

## .97/.99 peer death continuation

SRD pp. 50, 53, 72, 92; AGENTS.md 2026-12-03 PvP override. Reused `readPeerHitCompletion` in the native GM consequence store rather than treating mere damage receipt existence as completion. Both Stress and fiction-only GM consequence previews now wait for the defender's pending death move. Regression covers ordinary peer attacks, no player gains, nonlethal Fear, lethal Fear, private death review/choice, Avoid Death resolution and cold replay. This qualifies single-peer death ordering, not mixed-target settlement or the acting PC's own deferred lethal Fear continuation.

## Evidence

- 9/9 focused native weapon/source tests (326 profiles).
- 4/4 canonical equipment tests, including real acquisition/attachment/equip transactions and restart.
- 1/1 peer attack native regression (five fixed-face cases; lethal Fear death gate).
- 1/1 native acquired attached-weapon attack regression.
- Syntax and diff checks; no actual-model or live Discord qualification.

## Remaining

.97 mixed PC/NPC and multi-owner attack settlement; .98 independent post-hit elections; .99 deferred acting-PC lethal Fear continuation and collateral; .100 final comparative/actual-model integration. Preserve existing owner controls, authoritative outcome receipts and SRD costs. No mixed commit due to extensive concurrent edits.
