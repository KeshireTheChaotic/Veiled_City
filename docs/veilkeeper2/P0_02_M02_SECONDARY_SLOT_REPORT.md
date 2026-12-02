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

SRD: "Before you make an attack roll, you can mark a Stress to use a d20 as your damage die." The owner's choice is part of the attack declaration, like a throw: while the attacking weapon has Devastating and the PC has an unmarked Stress slot, the intent check also offers a Devastating attack option, to be selected only when the player explicitly marks a Stress for it. The plan's stakes disclose "Rolling marks 1 Stress (Devastating)" on the roll notice, so pressing Roll is the owner's consent. The Stress is marked in the roll's settlement transaction, hit or miss, with its own cost receipt; settlement already requires the life state unchanged since planning, so the slot is still free. On a hit the damage die is a d20 (Proficiency count, printed modifier, critical bonus from the d20).

Tests: hit with one Stress marked and `1d20` damage; miss still pays; no Devastating option without an unmarked slot. Attack, mitigation, owner roll plans/runtime and no-roll authority 83/83. ChatGPT (`native-devastating-quality.mjs`): "I mark a Stress and bring my warhammer down…" and an explicitly named Devastating chose the paid option; a plain swing chose the ordinary attack. 3/3.

Next choice features: Quick and Bouncing (Stress for extra targets) need shared multi-target damage; Ricochet and Rebounding stay with throws; Startling (push), Hooked (pull) and Otherworldly (damage type) are free or Stress-paid post-hit choices.
