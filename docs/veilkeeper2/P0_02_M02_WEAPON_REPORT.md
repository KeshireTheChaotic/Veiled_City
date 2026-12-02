# P0-02-M.02 weapon attacks and damage mitigation

Weapon attacks use the existing owner action roll and damage settlement. Reliable supplies a native flat modifier and the attack reads the same source-qualified defensive Difficulty as Spellcast. The weapon parser also supplies Strength and Finesse unarmed forms. The damage receipt preserves the original fields for ordinary weapons and records the raw faces when a weapon feature changes how dice are counted.

The damage calculator shares resistance rounding with incoming PC attacks and applies an NPC's verified typed resistance or immunity before HP thresholds. The settled receipt keeps the rolled total and, when it differs, the applied total. A hit that marks neither HP nor Stress preserves the NPC resource revision. Private narration receives the applied damage and can cite an HP effect only if HP was marked. Resistance and immunity were exercised with typed fixture profiles. Current packaged profiles still need source-backed defense data wherever the source calls for it.

The weapon and mitigation suites passed 8/8, incoming damage arithmetic passed 3/3 and one focused private-narration regression passed. The broader narration suite was not qualified. These checks use native rules and stores with controlled providers or transports where needed. They supply no live Discord or GM quality result. See `P0_02_M02_WEAPON_EVIDENCE.json` for hashes.

No schema change is required. Ordinary legacy weapon proposals without a feature list can still settle if the current source weapon has no supported feature. Existing saved damage receipts are returned on replay. The optional receipt fields must be retained if rolling back on a database with new affected receipts. A populated legacy-state adoption or rollback rehearsal was outside this slice.

P0-02-M.02 remains open. Qualify equipment and owner-paid weapon features, equip and consume a thrown weapon through the equipment authority, and settle multi-target damage and source-qualified Minion overflow atomically. Check the bounded attack opportunity list with a populated encounter and validate world-dependent defenses through the live composition.
