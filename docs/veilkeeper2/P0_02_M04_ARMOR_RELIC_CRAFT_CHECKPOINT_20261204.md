# P0-02-M.04 ? Armor triggers, relic reconciliation, and crafting (2026-12-04)

## Implemented and focused qualification

- SRD p.74 Divine: exact Godbound Laminar marks Hope only on actual Armor expenditure, capped; no PvP resource gain (AGENTS.md owner direction). Reuses incoming damage settlement, no new die.
- SRD p.73 Bloodthirsty: Bloodstone Plate Armor clears one marked HP for a critical weapon attack within Melee range; exact attack plan/receipt, native critical settlement; no PvP gain.
- SRD pp.48,54,72?74 Enchanted: all four Mage Robes tiers derive thresholds from current verified Spellcast trait. Primary foundation governs passive value; a multiclass foundation supplies it if the primary does not cast. SRD p.54 permits selecting between different Spellcast traits when making a Spellcast Roll, not as an arbitrary passive modifier. No caster yields zero; unknown source is held. Recompute after temporary trait effects.
- SRD pp.4?7,76?77: canonical imported character sheet values are treated as recorded current permanent totals, following the existing Armor baseline convention. Trait relic projection subtracts imported carried effect and adds current carried effect, allowing removal/sale and avoiding duplicate bonuses. Older files that recorded raw traits instead of current totals need data correction; no migration guesses.
- SRD p.77 Honing Relic: one owner-selected owned Experience, +1 while carried; private selection reuses inventory transaction and canonical Experience readers. No invented reselection.
- SRD pp.52,75?77,80: all four printed recipe moves (Minor Stamina Potion, Minor Health Potion, Vial of Darksmoke, Mythic Dust) use native rest and inventory receipts. Exact carried recipes and materials; one move each, printed ingredient or Stress cost, five-of-each cap. Interrupted short rest crafts nothing; interrupted long uses short rest effects. Materials are mundane inventory entries from the printed recipes, not automatic gold conversion. Preflight Stress cost affordability uses guaranteed minimum recovery before dice; unusual sequences that depend on a high random recovery are held rather than drawing and partially settling. Output item use remains independently qualified.

## Focused validation

- Armor resources: 2/2 tests (seven scenarios), .reports/p0-02-m04-armor-resource-focused.txt.
- Enchanted: 2/2, .reports/p0-02-m04-enchanted-focused.txt.
- Relic selection/removal: 3/3, .reports/p0-02-m04-relic-selection-focused.txt.
- Crafting: 1/1, .reports/p0-02-m04-crafting-focused.txt.
- Wider regressions separately recorded in .reports/p0-02-m04-armor-relic-regression.txt and .reports/p0-02-m04-crafting-rest-regression.txt. Consult final test totals before claiming qualification.

## Remaining

Dynamic Armor capacity/other defense and damage effects, remaining conditional loot/consumables and attachments, exact world-economy stock and unique reward ancestry, modern field gear, and complete native/legacy parity are still open. SRD p.91 delegates actual prices and availability to the GM; do not invent a merchant inventory or default replenishment schedule. This does not itself solve unique reward provenance. Do not mark M.04 closed until remaining rule paths are qualified.
