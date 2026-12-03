# P0-02-M.02 Quick weapon attacks

Quick uses the existing paid two-target attack path. The twelve printed variants are qualified by name, trait, range, damage and type. The owner confirms a single Stress cost and both visible targets. The second target must be within the acting weapon's attack reach. For a throw, the native Finesse and Very Close throw terms supply the reach. [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/)

The same roll is compared with each target's Difficulty. On at least one hit the engine rolls damage once, then applies each successful target's defenses independently. The typed cost and attack receipts use the existing transaction. A legal Quick throw also leaves a normal recoverable disposition.

The qualifying change adds a printed profile table and reuses the existing proposal, entropy claim, settlement and private result. There was no schema change. Persisted Ricochet and Devastating plans retain their original shapes. Keep the Quick-aware runtime or restore a verified pre-feature snapshot when downgrading. A populated rollback rehearsal and live Discord remain open.

The final Quick and compatibility run passed 6/6. It checked all twelve printed profiles, normal and thrown Quick, exclusion at full Stress and outside the attack's range, and compatibility with Ricochet's different reach rule. Typed mitigation passed 2/2. The evidence manifest records the source and test hashes.

Next qualify Bouncing's variable target selection and cost. Rebounding's owner-authorized reroll, Minion overflow and populated encounter discovery remain open.

## Shared target rules

Quick and Ricochet use the same attack proposal, owner confirmation, Stress payment, dice and settlement. The printed profiles hold their reach difference. Quick uses the attack's reach from the owner. Ricochet supplies a distance measured from the first target. Discovery and validation read that rule data. All twelve Quick profiles are table rows.

The consolidation passed nine attack and throw checks and both mitigation checks. The existing phase and migration gates remain open.

| Reviewed file | SHA-256 |
|---|---|
| `bot/src/v2/native-no-roll-authority.js` | `a6f9083eedf95711fe182dfe4b88636eb916f59bb0ce65a43453949e2d3ec136` |
| `bot/src/v2/rules/pc-attack.js` | `a88c88d5b317b010bd9512474bec4996d515a919763181eb6488f9e299d02ef7` |
| `bot/src/v2/rules/srd-throw-profiles.js` | `46377bb9ea31012fd00119f80bdce63b0e35c5dc28ddf491532fb300022d0e9c` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `37ec11587307f108ec778e02eb6ebac2a5964e3161327c31622e2d9dfd5187f1` |
