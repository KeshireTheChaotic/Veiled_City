# P0-02-M.04 equipped sheet weapons

The native PC attack compiler now understands the structured equipped inventory format used by `bot/src/frameworks/daggerheart/pvp-attack-terms.js`. It reads trait, range, damage type, die and modifier from the canonical owned sheet. The existing attack roll and damage settlement validate the exact current item. Unequipped or inactive records, ambiguous equipped copies and invalid numeric terms cannot authorize an attack. A structured record takes precedence over an older text description of the same weapon. Older text-only sheets and the existing unarmed forms still work.

The attack and mitigation suites passed 10/10. The integration case uses the normal owner-private declaration, delivered roll choice, native dice, saved damage and narration projection. The item fingerprint is absent from the narration packet. Discord and inference use controlled fixtures in these tests. See `P0_02_M04_EQUIPPED_WEAPON_EVIDENCE.json` for the exact inputs and log hashes.

The attack request and receipt can contain an optional item fingerprint. This adds no schema or inventory mutation and requires no conversion for existing sheets. Preserve the new reader or restore a pre-change snapshot when downgrading with a pending structured-item attack. Populated legacy adoption and downgrade were outside this slice.

M.04 remains open for an owner-bound equip and inventory transition, consumable settlement, active Armor and features, acquisitions and exchange. The owned item transition is also the next dependency for thrown weapons in M.02.
