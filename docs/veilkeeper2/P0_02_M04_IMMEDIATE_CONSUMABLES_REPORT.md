# P0-02-M.04 immediate consumables

The GM can offer a declared use of Varik Leaves, Snap Powder or Armor Stitcher through the existing generic context and proposal capabilities. Varik Leaves grant up to two Hope within the character's current cap. Snap Powder marks one Stress and clears up to one marked HP. Armor Stitcher spends the owner's selected Hope and clears the same number of marked Armor Slots. The GM offers these effects when the scene permits use without a roll. [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/)

The exact private owner control displays the costs and effects. The engine verifies the owned item ID, the structured carried quantity, the five-per-consumable limit, the chosen amount and current resource values. It consumes one unit and updates the existing Hope, HP, Stress or Armor pools in one SQLite transaction. A recorded receipt supplies the result and remaining quantity. Discovery and proposal leave inventory and resources untouched.

The focused checks passed 2/2. They covered capped Hope, unavailable costs, over-limit stacks, unsupported items, another player's interaction, exact replay after a restart and a second interaction against the same offer. They also covered final inventory and resource state after each of the three supported items. Equipment and canonical actor regressions passed 15/15. The evidence manifest records source and test hashes.

There was no schema change. The controlled restart preserved the committed result. A downgrade to a runtime without consumable receipts requires a verified pre-feature snapshot of the paired stores. Populated rollback and live Discord use remain unverified.

M.04 remains open. Continue with native dice for healing and stamina potions. Other consumable timing families, loot, currency and owner-authorized exchanges remain open.
