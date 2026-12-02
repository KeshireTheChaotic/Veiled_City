# P0-02-M.02 secondary weapon slot features (2026-12-02)

Daggerheart SRD 2.0 secondary weapons (`content/srd/20-equipment-and-weapons.md`) carry features that improve attacks with the equipped primary weapon. `srd-secondary-weapon-profiles.js` binds each feature to its printed row (name, trait, range, damage die, modifier, damage type), like the existing throw profiles. A feature applies only when exactly one equipped secondary weapon matches its row and the attack uses the equipped primary weapon; throws do not benefit.

- Paired (+2, +3, +4, +5 by tier): added to primary weapon damage against targets within Melee.
- Focused (+1): primary weapon damage within Very Close.
- Double Duty (+1): primary weapon damage within Melee. Its +1 Armor Score belongs to the armor rules and is not applied here.
- Trusty (+1): a native flat modifier on primary weapon attack rolls, alongside Reliable.

The damage receipt records the added amount, feature and secondary item hash; the attack preview discloses it.

Tests: `r3-native-pc-attack.test.mjs` new cases (printed rows, range bands, mismatched profile, unequipped secondary, secondary-weapon attacks get nothing; Trusty turns an exact tie into a hit through native roll terms). Attack, mitigation, owner roll plan and runtime suites 77/77.

Remaining M.02: choice features (Devastating, Quick, Bouncing, Ricochet, Rebounding, Startling, Hooked, Otherworldly), shared multi-target damage, automatic features touching other systems (Invigorating, Venomous, Reloading, Destructive), and Minion overflow.

## Devastating (paid before the roll)

The SRD's Devastating feature lets the owner mark a Stress before the attack roll to use a d20 for damage. The native choice matches the printed Hammer of Wrath and Bec de Corbin profiles, requires an unmarked slot, and discloses the cost on the private roll notice. The engine marks Stress in the same transaction that claims the dice, before drawing any faces. The receipt binds the accepted attack to the exact dice attempt and preserves the planned resource snapshot. The cost is paid on a miss, and a critical can clear the just-marked Stress. [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/)

The earlier implementation reported 83 controlled regression passes and 3/3 synthetic ChatGPT choices. The review added checks for observing the marked slot before the first die, using the last unmarked slot on a hit, paying on a miss, and clearing paid Stress on a critical. Completed receipts from the earlier implementation remain readable. A previously drawn Devastating attack without a matching pre-roll payment needs reconciliation. The schema is unchanged.

The final focused Devastating suite passed 3/3 and the attack, owner action-roll plan and damage mitigation regression run passed 31/31 on the Devastating correction. The model qualification script now uses a printed Bec de Corbin fixture and passed the syntax check. This revision did not repeat the online model run. Source and test SHA-256 hashes follow.

| File | SHA-256 |
|---|---|
| `bot/src/v2/native-no-roll-authority.js` | `fe59335381dfd5dfdcd3a8a33be2dcc3401dd5321d858d3f2201aab1b8328516` |
| `bot/src/v2/rules/owner-action-roll-plans.js` | `cbf8769782942786670bdac14f6755e0228d785ad3ab7225c65768e2376f723e` |
| `bot/src/v2/rules/pc-attack.js` | `0b6e0613f7cce27095998f313f0b5f2e2d2d2ff62ddc3b16be216dd52e9e217f` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `84990da90ac31b6c248a06e9892bbd2f785a8cc9183db2bd77c93b21f10b444c` |

Next choice features: Quick and Bouncing (Stress for extra targets) need shared multi-target damage; Ricochet and Rebounding stay with throws; Startling (push), Hooked (pull) and Otherworldly (damage type) are free or Stress-paid post-hit choices.
