# P0-02-M.02 ? Peer weapon riders and typed defense (2026-12-04)

Status: OPEN. Source-qualified extension of existing native owner attack, private damage-type review, wallet, incoming damage, and condition-window families; no separate peer weapon executor.

## Implemented and qualified

- SRD pp. 50, 56?65, 72, 92; Veiled City MODERN_EQUIPMENT.md Otherworldly: bind both typed defense profiles before the attack, use the existing private post-hit type choice, then settle only the selected damage type. Preserve the original peer terms hash, defender privacy and original dice. Dual-type weapon coatings remain held.
- SRD pp. 50, 65?69, 84, 92: extend existing conditional Proficiency and wallet payment (Follow-Up, Charged, Greedy) to eligible single peer targets. No new currency, duplicate draw, or attack controller. Charged shares the tested Follow-Up path; no separate Charged peer integration case.
- SRD pp. 50, 68, 92; Veiled City PvP override: Draining pays Hope and imposes target Stress in the existing incoming-damage batch. Attacker recovery is suppressed; no bilateral consent. Ordinary peer damage and Stress overflow use the existing incoming-damage ordering; lethal simultaneous combinations need explicit cross-target parity coverage.
- SRD pp. 52, 64, 67, 92: Grappling and Entangling use the exact paid source, recorded successful hit, and existing defender temporary-condition window. A successful hit with zero final HP loss still qualifies for a hit-triggered condition.
- SRD p. 65 and Veiled City PvP override: Lifestealing weapon attacks remain legal, but no recovery d6, recovery review or awarded HP/Stress clear occurs on peer attacks.
- Preserve existing preauthorized optional hit-triggered costs. Independent post-hit election remains open; no player resource gains in PvP.

## Evidence

- .reports/p0-02-m02-peer-otherworldly.txt: 3/3, ordinary peer regression and both selected types, restart between hit and choice, private defender completion. These cases use ordinary Armor; differentiated typed Armor integration still needed.
- .reports/p0-02-m02-peer-paid-riders.txt: 6/6, Follow-Up, Greedy, Draining, Entangling, Grappling and Lifestealing. Real mocked Discord intake, private defense and cold replay.
- .reports/p0-02-m02-peer-damage-regression.txt: 45/46 initially; stale NPC fixture lacked the controlRevision already required by native encounter state, so its undefined value vanished in persisted JSON. Corrected fixture without weakening native validation.
- .reports/p0-02-m02-peer-damage-regression-final.txt: 46/46 source damage, incoming damage and storage, typed mitigation and replay.

## Concurrent progress and remaining acceptance

The existing equipped-attribute/Volleyed checkpoint (P0_02_M02_EQUIPPED_ATTRIBUTES_VOLLEYED_CHECKPOINT_20261204.md) separately records nine static weapon features, score-bearing throws and NPC-only Volleyed. Do not duplicate those mechanics.

- Eruptive, Scattershot, Long, Incendiary, Magnetic, Startling; mixed PC/NPC cohorts including Volleyed. Directional area membership requires established geometry, not merely a range band.
- Consecrated/Bolstering, Catalytic, Locked On, Targeted, Doubled Up, Accelerator, Ethereal, Timebending, Persuasive.
- Silvered, Cold Iron, Disruptive, Null, Predictive, Authorized Load, Formal, Rooted, Ritual Precision, Breaching, Concealable. Do not invent established vulnerabilities, taxonomy or contextual facts.
- Parry, Braced, Deflecting, Sheltering; complex equipment transitions, conditional bonuses and actual typed Armor coverage.
- Independent post-hit elections, remaining peer attack features, lethal Fear continuation, wider comparative parity. Real Discord execution remains deferred by owner direction.

No live deployment, mixed commit, ammunition bookkeeping or claim of full M.02 closure.
