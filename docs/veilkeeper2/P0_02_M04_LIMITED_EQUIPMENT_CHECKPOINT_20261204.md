# P0-02-M.04 ? Limited equipment, Absorbing and field gear (2026-12-04)

## Implemented
- SRD pp. 52-53, 76 Airblade Charm and Corrector Sprite reuse the owner action plan, printed equipment attachment, ordinary attack range/advantage and durable pre-draw transaction. New shared limited-equipment-use ledger is needed because feature-usage.js is domain-card/scene scoped, not a carried or attached per-rest use counter. One activation is claimed before entropy even on a miss, replay does not spend again, completed short/long rest refreshes, interrupted short rest does not. No additional weapon damage/range stat mutation. Current options discover a qualified exact target. Airblade can coexist with other attachments; no featureless restriction in its printed text. Corrector uses the normal advantage die. Stack quantity defines available use count without deleting previous uses when quantity changes.
- SRD pp. 50, 72-73 Stormthread Habit (Absorbing) reuses typed native Armor qualification, private incoming-defense choices, native damage calculator and atomic action event. After ordinary mitigation, if damage remains, the affected owner may clear a marked slot (including the slot just marked). Once per scene is actor scoped; replacing armor does not reset it. Zero post-mitigation severity does not trigger damage recovery. Veiled City AGENTS.md PvP gain suppression: no peer recovery. No dice or GM/player agency shortcut. Existing scene-limit precedent: Mnemonic.
- Veiled City content/PLAYER/MODERN_EQUIPMENT.md, Consumables and field gear: all twelve exact names now support existing catalog-backed purchase/loot. Explicitly breakable, one-use and ingested gear is consumable; other entries retain ordinary item identity. No implied price, charge count or automatic effect. This is acquisition coverage only.

## Validation
- .reports/p0-02-m04-limited-activations.txt: 3/3
- .reports/p0-02-m04-absorbing.txt: 27/27
- .reports/p0-02-m04-absorbing-discord.txt: 1/1
- .reports/p0-02-m04-limited-gear-regression.txt: 7/7 (overlapping focused tests)
- .reports/p0-02-m04-activation-discovery.txt: 1/1

## Remaining acceptance
M.04 remains Open. Attack activation currently supports one explicitly selected equipment activation on a single-target attack (not all combinations with other optional weapon riders or multiple equipment activations); no new rules prohibition is asserted. The fully conversational activation-to-roll path and private Airblade attachment need additional integrated qualification. Remaining conditional armor includes preattack armor cost/odds, Hope substitution and recovery, paid Spellcast advantage, death substitution/recovery and situational movement/environment/reaction effects. Remaining conditional loot/consumables and actual Modern Equipment field gear activations are not all qualified. Persistent finite GM world reward/merchant stock provenance and final native/legacy parity remain open. SRD p. 91 leaves availability and prices to the GM; do not create a universal merchant or refresh mechanic. Mixed concurrent worktree: no mixed commit, live deployment or production campaign state changes.
