# P0-02-M.02 Returning and Stockpiled weapons

Returning Blade variants and Returning Axe return immediately after a legal throw, including a miss. This implementation applies the ordinary Very Close throwing limit to Returning. The printed feature explicitly governs when the weapon returns. Javelins use their explicit Far-range Agility throw. Throwing Knives and their listed tier variants use their explicit Close-range Finesse throw. Both Stockpiled profiles leave another weapon ready. The compiler matches the named owned item to its printed attack trait, range, damage die, modifier and damage type before applying the feature. A mismatched or unsupported profile cannot opt into a special throw by its feature name alone. [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/)

All profiles use the existing attack compiler, owner roll, settlement and private result. Settlement records the special outcome and its original roll proof. A returning or stockpiled weapon keeps its equipped state and does not advance the inventory revision. Ordinary throws continue to create a recoverable disposition. No database schema changes were required.

The controlled throw runtime and profile suite passed 6/6, including Returning Axe on a miss and Javelins at Far range. The final profile checks passed 2/2 after strengthening the unsupported-profile guard. Fixed-RNG and damage mitigation compatibility passed 15/15. See `P0_02_M02_SPECIAL_THROW_EVIDENCE.json` for sources and log hashes.

The four printed Enchanted Chakram profiles return after a throw, including a miss. The shared throw compiler checks the exact profile and uses the existing Finesse and Very Close rules. It records Ricochet and the returned disposition in the native receipt. The paid second target now uses shared damage as described in `P0_02_M02_RICOCHET_REPORT.md`. Rebounding still needs a post-failure reroll choice. Other paid and equipment-dependent weapon features and Minion overflow remain open. [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/)

The Ricochet checks passed 2/2. The profile test covered all four tiers and rejected mismatched damage. The controlled Discord test verified no damage draw on a miss, return in the private result, and the exact inventory and receipt after restart. The first test run expected different result wording and the final run checked the existing wording.

| File | SHA-256 |
|---|---|
| `bot/src/v2/rules/srd-throw-profiles.js` | `0e237a14b328a968920e08740a0c24bea690e704af4201fba74730f996f8982d` |
| `bot/src/v2/native-no-roll-authority.js` | `61d65ee943174b5cebdfe561e8b6db2e4eb636b190d5d68b21f9e1e20d28ed04` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `5582e982c0197e2fada48a983a8c79dde7f999f868d4ca8b74601863f1936411` |

Older runtimes cannot be used to prepare or resume a new special throw. Retain the runtime or restore a verified pre-feature snapshot when downgrading. A populated restoration rehearsal and live Discord qualification remain open.
