# P0-02-M.02 Versatile weapon modes

The existing native attack used only the equipped primary profile. Seventeen printed Versatile rows now supply alternate trait, reach, and damage data through the same attack, private Roll control, and damage settlement. The stored request retains the exact equipped item and records the selected mode. No separate model tool or item-specific handler is registered. [Daggerheart SRD 2.0, equipment tables](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf)

The alternate profile must match the printed base name, range, trait, and damage. The runtime checks current range before preparing or settling a roll. The Casting Sword fixture confirms the Knowledge, Far, and d6+3 magic profile against a target beyond the primary Melee reach. Inventory remains unchanged, and the result survives reopening. Profile tests cover altered base stats and exceptions such as the Advanced Scepter's printed damage bonus and the Hand Sling's Close alternate reach.

The full weapon attack suite passed 36/36, including both Versatile cases. Another 15 checks passed for fixed-RNG arithmetic and damage mitigation. A synthetic ChatGPT decision selected the alternate Casting Sword mode from a Far-range declaration in 3,674 ms. The local artifact records the input, response, and timing. The inference check used synthetic inputs, and the native attack cases used Discord fixtures.

No schema migration is required. Older builds need a compatible snapshot before a downgrade involving pending alternate attacks or their stored evidence. Live Discord, populated rollback, Rebounding, Ricochet Axes, Minion overflow with a sourced passive value, and populated targeting remain open.

| Evidence file | SHA-256 |
| --- | --- |
| `bot/src/v2/rules/srd-alternate-weapon-profiles.js` | `f4f908767616287509fef485db708feaa404322fa9d000be991df7bca4460fb4` |
| `bot/src/v2/rules/pc-attack.js` | `1b7770081b46f3d32ee40df18cd4fede6be56cbf684f8e571ec6fe8e04554253` |
| `bot/src/v2/native-no-roll-authority.js` | `2fdf35adcdbb41a640efc5387500978c8229c09fcc7805fe94d82f726e28efc4` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `81fbfc78614fcd838e7765ebc4c2769ec981741a30d155287f13f75e9c4ba3bb` |
| `.reports/p0-02-m02-versatile-chatgpt.json` | `5d0f9f24c6529f99094748c29f3e4f7354d9695ad81460e511941212499acf47` |
