# P0-02-M.04 ? Granular acceptance, stacking and passive reach (2026-12-04)

## Source audit and accounting
P0-02-M.04 now has stable three-digit acceptance IDs: 82 Armor profiles, 120 reusable loot entries, 120 consumables, 12 Modern Equipment field-gear entries and 13 shared gates. Gloves of Alacrity is excluded because the owner's Modern Equipment ammunition/reload override removes reload Stress. Charging Quiver and Piercing Arrows remain open rather than being excluded: the printed damage modifiers are not themselves ammunition tracking.
Initial audit: 102 closed / 106 partial / 138 open, 346 applicable, 1 excluded (29.5%). Source entries are coverage evidence, not distinct handlers or equal units of engineering effort. Catalog acquisition alone is not effect closure; existing narrative/knowledge/placement is a candidate for fiction-only effects, not a reason to invent item-specific operations. The accounting script checks catalog completeness and duplicates, exact page/House Rule source, and the exclusion, and derives category/source/shared/overall statistics. The parent package denominator is unchanged.

## Implemented and qualified
- M.04.301?306: SRD pp.53,80 next-roll trait potion stacking. Reuse trait-consumable-bonuses, ordinary roll term proof, private inventory use and pre-entropy claim. One source-bound aggregate modifier per trait, all pending doses consumed by the next matching claim. Preserve original single-dose receipt format. Different traits unaffected; old claims cannot be rewritten by later doses. No new resource.
- M.04.309, .314, .333, .335: SRD pp.50,53,80?81 next-damage coating stacking. Reuse weapon-consumable-damage, weapon-inventory and the existing damage claim/bonus dice. Every exact owned dose adds its own die and critical maximum; all remain pending on a miss. A held/uncertain damage claim still blocks additional application. Sale of coated weapons remains held pending a separate transfer provenance mapping. Preserve single-dose receipts.
- M.04.148: SRD p.77 Flickerfly Pendant. Reuse the carried-item source reader and existing attack reach/Minion eligibility calculators. Fixed Very Close reach for physical Melee weapons only, no automatic movement, extra die, charge or changes to printed weapon range. Multiple pendants do not increase the fixed permission; no effect on unarmed, magical or thrown attack range. Owner notice describes qualified reach.

## Tests
- .reports/p0-02-m04-trait-stack.txt: 4/4.
- .reports/p0-02-m04-trait-stack-discord.txt: 2/2.
- .reports/p0-02-m04-coating-stack.txt: 3/3.
- .reports/p0-02-m04-coating-stack-discord.txt: 4/4.
- .reports/p0-02-m04-passive-reach.txt: 2/2.
- Deterministic private Discord fixtures, not live/model behavior qualification.

## Status and remaining acceptance
11 individual acceptance gates closed in this pass. Current overall: 113/346 closed (32.7%), 96 in progress, 137 open, 1 excluded. Parent M.04 remains Open. Next high-leverage families: contextual owned-equipment odds and source-bound environmental effects; duration and triggered recovery/cost effects; final-HP substitution; conditional defense costs and scene-limited Hope effects; GM reward/merchant availability provenance. Do not invent a universal merchant stock/replenishment rule; SRD p.91 delegates actual terms to the GM. Shared composition and actual-model qualification remain separate gates. No mixed commit (concurrent M.02/M.03 changes), live deployment or campaign state changes.
