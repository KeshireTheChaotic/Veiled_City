# P0-02-M.02.21 Deflecting checkpoint (2026-12-04)

## Implemented
SRD pp. 67-68,72: both exact equipped secondary weapon profiles reuse the shared pre-attack Armor defense authority (previously Shifting/Timeslowing), not a new feature-specific action, dice family, or resource. The affected owner can mark one Armor Slot before the incoming NPC attack. Eldritch Vambrace adds total Armor Score; Buckler uses available unmarked capacity after the required mark. The timing is an explicit reading of the printed cost-then-benefit sequence, not an additional rule. The Evasion bonus applies only to the current attack. The source is catalog-backed, exact item stats and category/tier/equipped identity; invented feature declarations and stored items are rejected. The shared payment, Fear, entropy claim, candidate revalidation, hit settlement, restart protection and private Discord delivery are reused. No additional die for this modifier. Declining and exhausted slots do not spend Armor.

## Evidence
- .reports/p0-02-m02-deflecting-runtime.txt: 8/8 test nodes (6 scenario leaves plus 2 parents), both profiles hit/miss and restart, last-slot behavior, exhausted slots and decline.
- .reports/p0-02-m02-deflecting-pure.txt: 15/15 combined source, arithmetic and incoming damage regressions.
- .reports/p0-02-m02-deflecting-source-final.txt: 3/3 repeat after tightening exact category and printed profile mapping; not additional distinct tests.

- .reports/p0-02-m02-deflecting-shared-regression.txt: 6/6 existing Shifting/Timeslowing pre-attack workflow, including exhausted slots.

## Remaining
Keep .21 partial and acquisition held. The existing shared peer pre-attack review must be completed before attacker entropy (also M.04.037/.079). Multiple simultaneously payable pre-attack sources and compulsory Painful/Divine Armor-mark riders require the shared voluntary-mark and ordered owner-choice authority, rather than an arbitrary source selection or omitted rider. Unsupported combinations fail closed; not a new rule. Ritual Precision .74 needs actual ritual preparation adjudication and a native non-attack Spellcast identity; no arbitrary flat bonus on ordinary Knowledge or weapon attacks. No actual model or live Discord qualification, no mixed commit due to concurrent work.
