# P0-02-M.04 immediate consumables

The GM can offer a declared use of Varik Leaves, Snap Powder or Armor Stitcher through the existing generic context and proposal capabilities. Varik Leaves grant up to two Hope within the character's current cap. Snap Powder marks one Stress and clears up to one marked HP. Armor Stitcher spends the owner's selected Hope and clears the same number of marked Armor Slots. The GM offers these effects when the scene permits use without a roll. [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/)

The exact private owner control displays the costs and effects. The engine verifies the owned item ID, the structured carried quantity, the five-per-consumable limit, the chosen amount and current resource values. It consumes one unit and updates the existing Hope, HP, Stress or Armor pools in one SQLite transaction. A recorded receipt supplies the result and remaining quantity. Discovery and proposal leave inventory and resources untouched.

The focused checks passed 2/2. They covered capped Hope, unavailable costs, over-limit stacks, unsupported items, another player's interaction, exact replay after a restart and a second interaction against the same offer. They also covered final inventory and resource state after each of the three supported items. Equipment and canonical actor regressions passed 15/15. The evidence manifest records source and test hashes.

There was no schema change. The controlled restart preserved the committed result. A downgrade to a runtime without consumable receipts requires a verified pre-feature snapshot of the paired stores. Populated rollback and live Discord use remain unverified.

M.04 remains open. Continue with native dice for healing and stamina potions. Other consumable timing families, loot, currency and owner-authorized exchanges remain open.

## Godling’s Pomelo

The source-backed consumable table now uses the same complete HP and Stress recovery as Feast of Xuria. Godling’s Pomelo uses immediate owner-confirmed recovery with no dice. The equipment flow authenticates the declaration and private choice, consumes one carried item, and updates both native pools in one transaction. Both apostrophe spellings on imported sheets resolve to the same printed item. [Daggerheart SRD 2.0, p. 83](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf#page=83)

Three unchanged consumable cases passed. The first Pomelo assertion expected the two notice phrases in reverse order. The corrected focused case passed, verifying both clearances, unchanged Hope, zero dice, one item consumed, and exact replay across restart. These tests use real SQLite and fixture Discord delivery.

Existing consumable receipt format and resource stores are reused. There is no data or schema migration. A downgrade needs the verified pre-feature snapshot or a runtime that recognizes the new item rules for unresolved offers. Live Discord and populated rollback remain open. Continue with other consumable timings and source-backed loot, awards and purchases.

| Changed file | SHA-256 |
| --- | --- |
| `bot/src/v2/rules/srd-consumable-effects.js` | `7599a66d5c4ffc7b39ff7a65ea6dc1f1275cfed7cff4d8f4a6603cd21f80d529` |
| `bot/tests/veilkeeper2/p0-02-m04-consumables.test.mjs` | `93f225c81fcc50e34aa7d94aaed2d30ff45857d959fc70c9edbb91ac7ef2b4a5` |
