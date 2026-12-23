# P0-02-M source-qualified reuse checkpoint ? December 3, 2026

This is a local implementation checkpoint, not acceptance or major-phase closure. The worktree contains earlier uncommitted source-reference audit edits and the previous weapon-damage checkpoint; those changes remain intact.

## Implemented and qualified

- M.02: Pompous (Ego Blade) requires verified Presence <= 0; Omnipresent (Displacement Razor) extends weapon range to Very Far with disadvantage, using the ordinary Melee attack without that extension, and does not change thrown reach. Both use exact printed name/trait/range/damage profiles and the existing eligibility and range/roll terms. SRD 2.0 p. 59, `content/SRD/20-equipment-and-weapons.md`. The ordinary vs extended range distinction is an interpretation of the printed base range and feature.
- M.02/M.07: The existing ancestry-qualified Spellcast target-condition reader now shares its Vulnerable-source extraction with native weapon attacks. Weapon plans additionally inspect verified NPC Stress and recognize a full positive-capacity track; a zero-capacity track is not automatically Vulnerable. The same attack roll gains one mandatory advantage source if any direct target is Vulnerable, not one die per target or duplicate condition. SRD pp. 50, 52, 93; Jinx source in `content/CARDS/DOMAINS/HEX.md`. Condition source identities remain native evidence; only mechanical odds are projected. Spellcast retains its existing condition behavior; its full-Stress source integration remains open.
- M.04: Extend the existing canonical Armor projection with 18 static printed profiles: all four tiers of Scale Mail and Full Plate, Bellamoi Fine Armor, Skywarden's Lamellar, Savior Chainmail; Reinforced Streetwear, Concealable Vest, Tactical Vest, Professional Body Armor, Riot Armor, Court Aegis Suit, Consensus Harness. SRD pp. 72?74 and Veiled City `content/PLAYER/MODERN_EQUIPMENT.md` Armor table. Trait modifiers are baseline-relative and bound to the private swap receipt; repeated swaps and restart cannot stack them. Dynamic features remain unqualified rather than being treated as static.
- M.05: Replace duplicate tier arithmetic with the retained `tierForLevel` helper, already used by equipment and advancement. SRD pp. 52, 54. No new rest behavior is asserted by this refactor.
- M.08: Extend fixed-RNG fixtures for source-backed eligibility, range/odds, condition sources and Armor projection. Repair the older Bouncing test provider's selection of a grouped attack option (the earlier broad regression was 132/133; the failing fixture did not select the grouped representation).

No new model-callable capability, handler per item, or schema is added. Source comments are adjacent to each new implementation.

## Validation

- `.reports/p0-02-m-current-focused.txt`: 39/39 passed across source damage, mitigation, Armor, rest, Spellcast modifiers and feature conditions.
- Existing targeted Extending, Omnipresent and Bouncing integration cases passed in `.reports/p0-02-m02-current-integration.txt` (3/4 in that run). The new Jinx-to-weapon test initially left Jinx at awaiting_consequence. Changing the fixture to use the existing complete action resolution rather than the partial condition commit produced a separate 1/1 pass, including actual owner Roll delivery, dice, and damage settlement.
- All six party-rest cases passed after the shared tier refactor. Three Armor cases passed, including actual private swap, trait projection and cold restart. These are included in the 39 above.
- Full post-change integration, live Discord, populated migration/rollback and legacy parity remain unverified. No claim of complete M.02 or M.04, nor M.03?M.08, is made.

## Remaining acceptance gates

| Gate | Next implementation |
|---|---|
| M.02 | Other printed weapon features, contextual allies for Aimed, extended range/Minion overflow interactions, remaining option-count qualification and full integration. |
| M.03 | Movement bundling beyond the qualified weapon/NPC-standard-attack families. |
| M.04 | Dynamic Armor effects, source-backed loot, sales/purchases, awards and remaining consumable timings. |
| M.05 | Wire rest offers and private selections through existing delivery and component-source paths; refresh, roster history, projects and advancement reconciliation. |
| M.06 | Adapt retained PvP agreement/attack/defense rules through existing owner-consent receipts and private multi-owner controls. |
| M.07 | Source-backed wider defenses, reactions and adversary/environmental feature timings. |
| M.08 | Full stored-result and fixed-RNG parity across the completed families, not arithmetic-only assertions. |

No unrelated changes reverted or staged. No deployment, push or major phase closure. Current code/test hashes describe the working tree (not a committed revision).

| Source/test | SHA-256 |
|---|---|
| `bot/src/v2/rules/pc-attack.js` | `57d40f55f8e0799d8966f90c28b7e3a87d5f37ada716a565b5cb9c2f5a7bc48e` |
| `bot/src/v2/rules/owner-action-roll-plans.js` | `4d9fbfe3bdbf635587c41226fd9faeab4bc04a1c27ca31eb14539f451752b42b` |
| `bot/src/v2/native-no-roll-authority.js` | `83da62b2bb5e293b347627588d78a04670abd2bbaf22855d12d8817e50aea1e6` |
| `bot/src/v2/rules/action-store.js` | `35731505a89b3243ae6d1f0832bdee753b506f8800839776d322d9c283f8f3f2` |
| `bot/src/v2/rules/condition-history.js` | `7fbdf5fdcfc4d10dc3817715fe47aba1843f3d2a11f9a1878a85f4cdd323d61b` |
| `bot/src/v2/rules/spellcast-condition-modifiers.js` | `17276a0c9b310743ecdbdf2dc052c7fac9796cf3e673e519622d9d055827e5dd` |
| `bot/src/v2/rules/srd-armor-profiles.js` | `f25dc8b97505e297003ae74321bdf4d19ca311efaa4464a1aacbee9e5b7e452f` |
| `bot/src/v2/rules/weapon-inventory.js` | `561f24ac56179e015810c94ae75558ddef1d8d53dde406b1ee8406f6aabe5725` |
| `bot/src/v2/rules/party-rest.js` | `d37e8beaad1f1e02b27ef4ab678b594fffa6dad6f80c5d9fa9a01aa9161211b3` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `54ca664f4ee58682ef75b452d38c36e14213ff9404794b642148e57142a1a9bb` |
| `bot/tests/veilkeeper2/p0-02-m02-source-damage.test.mjs` | `e39affd19730fa6d66c7902c53e62294805b6e598d89e232c2dac75cc1ff5c44` |
| `bot/tests/veilkeeper2/p0-02-m04-armor-equipment.test.mjs` | `44710eae7be736dac661e9e937582618a9caea426ddcca2a42ea9a5af6b300f9` |
