# P0-02-M.04 ? Sharp, trait gems, dynamic Armor and rest supplements (2026-12-04)

## Implemented and qualified
- SRD pp. 50,73 Sharp (Spiked Plate Armor): existing damage-roll conditional bonus dice and attack claim, one d4 for a successful attack against a target in Melee, critical maximum added. Single-target hit, critical, Close and miss qualified. Mixed-range group attacks, misses on qualifying targets, critical bonus and exact persisted damage claim/restart are now qualified.
- SRD p.77: all six trait gems use the existing equipment attachment transaction and owner-selected native attack trait. Source descriptors preserve printed weapon features/stats. Feature-granting stones still require featureless equipment; gems do not. Pure six-gem/coexistence/forgery tests, private attachment owner/replay/restart, and selected-trait native roll qualified. The full conversational attack-trait selection route has not been separately exercised.
- SRD pp. 53-54,72-73,76-77,80 Magnificent: current Presence determines Granminster's Finery Armor Score. One existing Armor Slots pool, updated atomically on equip, weapon bonuses, relic acquisition/sale, potion consumption/rest expiry and advancement. Exact effective trait and source are used; stale imported capacity requires reconciliation. Capacity is floored at zero and capped at 12; when bonus capacity is removed, marks are clamped to remaining slots, following the existing p.72 Protective convention. No separate resource or guessed migration.
- SRD pp. 52-53,81-82 Sweet Moss and Pipeweed: rest inventory settlement accepts separately confirmed supplemental consumption, not additional downtime moves. Sweet Moss uses the selected HP/Stress d10; Pipeweed requires a selected short-rest Clear Stress move per dose, adds one clear to each PC who chose that move per consumed dose, with the normal recovery cap. No benefits or consumption on an interrupted short rest; long-rest Sweet Moss applies normally. Stacking follows SRD p.53. Recipe costs still preflight conservatively against guaranteed recovery; no speculative partial settlement.
- Private confirmations disclose dynamic Armor capacity and supplemental rest item use; results report the actual capacity/recovery. No separate controller or human GM gate.

## Evidence
- .reports/p0-02-m04-sharp.txt: 1/1 (four scenarios).
- .reports/p0-02-m04-sharp-group-v2.txt: 1/1 (three mixed group scenarios; initial test fixture accessor corrected).
- .reports/p0-02-m04-gem-native-final.txt: 1/1.
- .reports/p0-02-m04-gems-dynamic-regression.txt: 37/37 (canonical readers, attachments, party advancement).
- .reports/p0-02-m04-magnificent-relic.txt: 1/1.
- .reports/p0-02-m04-rest-consumables.txt: 1/1 (qualification, interruption, d10, group recovery, persistence).
- Previous Armor/relic regression 74/74 and crafting/rest regression 32/32 were verified.
- .reports/p0-02-m04-rest-consumables-regression.txt: 33/33 full party-rest regression. No live deployment or campaign-state changes.

## Remaining
M.04 remains Open: other printed conditional Armor, loot and consumable effects (including contextual triggers), additional attachments (Airblade Charm), Modern Equipment field gear, finite world reward/stock provenance, and complete native/legacy parity. SRD p.91 delegates pricing/availability to the GM; no invented universal stock or replenishment rules. Shared dirty worktree includes concurrent M.02/M.03 changes; do not create a mixed commit.
