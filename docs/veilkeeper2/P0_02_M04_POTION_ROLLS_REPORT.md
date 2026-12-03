# P0-02-M.04 healing and stamina potion rolls

The minor, standard and major Health and Stamina Potions use the existing equipment confirmation. The native effect rolls 1d4, 1d4+1 or 1d4+2 and clears at most the character's marked HP or Stress. The owner sees the expression before confirming and receives the die face, total, actual cleared marks and remaining stack afterward. The GM still decides whether the scene calls for a separate action roll to use the item. [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/)

A native claim binds the specific potion stack and accepted terms before drawing. The inventory decrement, cleared marks and complete die result commit together in the action store. If the draw or settlement fails, the persisted claim holds the same stack across restart and across a new conversational declaration. A successful commit clears the hold and leaves the immutable result. A held stack requires reconciliation before another use.

The consumable, equipment and canonical projection suites passed 17/17. They covered all six printed expressions, health and stamina settlement with fixed dice, zero draws before confirmation, replay after restart, and a failed draw that committed no inventory or resource change and could not be retried through new dialogue. The evidence manifest records source and test hashes.

The previous runtime can read existing inventory settlement receipts, and the schema remains the same. Keep the potion-aware runtime for any campaign containing potion dice claims. A downgrade to earlier code requires a verified pre-feature snapshot of the paired stores. The populated downgrade rehearsal and live Discord remain outstanding.

M.04 remains open. Next qualify consumables whose effects attach to a subsequent roll, then resolve the remaining timing, loot, currency and owner-authorized exchange rules.

## Combined recovery

Feast of Xuria uses the existing private consumable confirmation and item-bound dice claim. Its printed profile clears marked HP and Stress and rolls 1d4 for Hope, capped at the character's current maximum. The accepted control commits both clears, Hope, inventory, and the receipt together. [Daggerheart SRD 2.0, p. 81](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf)

Six affected local cases passed across consumables, coatings, and weapon swaps. The Feast case verifies no draw before the owner confirms, all three resource changes, inventory decrement, and replay after reopening. Discord was exercised through fixtures. The existing storage schema was reused. Older builds cannot finish a pending Feast offer. Populated rollback and live Discord were not exercised.

| Evidence file | SHA-256 |
| --- | --- |
| `bot/src/v2/native-weapon-swap-offers.js` | `b6c7e0fc24f19e9b0316ee376fabcef6a9cfa775d4f89733d371e3b7c870c751` |
| `bot/src/v2/rules/srd-consumable-effects.js` | `9e57bc6d7527a167db91d2c23d352c17af3198f59da1bce3cebab9690b51bc1a` |
| `bot/tests/veilkeeper2/p0-02-m04-consumables.test.mjs` | `bab1699a943b5898ca3c7cff0258b6e8e4d12517cd15ebb873ea3625109d60f8` |
