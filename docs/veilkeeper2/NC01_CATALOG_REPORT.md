# NC1 canonical content checkpoint

Status: first catalog slice. Based on the coordinator-approved commit d16f892b8e660b726f04ad37f56c18ada48e1d65. The isolated branch is nc/01-content. Shared runtime adoption and acceptance remain open.

## Catalog coverage

The version 1 equipment section of native-feature-operations.json contains 155 source identities and 166 candidate descriptors. It covers 12 Quick weapons, 17 Versatile profiles, 15 throw profiles with distinct Ricochet and Rebounding triggers, 22 secondary profiles, 71 Armor identities, six recovery potions, and 12 house field-gear entries. Weapon counts can overlap. Armor's two apostrophe spellings resolve to a single source identity. The equipment section of native-feature-holds.json records all 11 Armor rows denied by the current acquisition planner. Existing actor operation, hold and definition records retain their version, keys, hashes and values.

The inventory catalog remains the authority for 326 weapon profiles, 82 Armor identities, 120 SRD items and 120 SRD consumables. The existing lookup supplies 12 house field-gear identities and three printed recipe materials. SRD 2.0 equipment and weapons pp. 55–69 govern the weapon descriptors. Combat wheelchair profiles on pp. 70–71 are missing from production inventory, with four Quick, four Heavy and four Reliable rows. The test fixture uses the light-frame row on p. 70. Armor is from pp. 72–74 and the house Armor table. Recovery potions use pp. 80–81. House field gear uses Modern Equipment, Consumables and field gear. The owner exclusion covers ammunition, Six Shot and Reloading and the ammunition-dependent Gloves of Alacrity effect.

Read-only source inventory matched 157 native adversary and environment feature occurrences including all 23 operation bindings and 74 hold bindings, 210 SRD recall records, 84 house domain-card records, and current native source hashes for Jinx and Static Arc. The current recall hashes were preserved. Of the legacy operation rows, six modifiers produced equivalent native and framework calculator outputs in 21 probes and rejected six changed source occurrences. Receipt qualification and registered settlement remain separate.

## Classifications and scope

- G: existing resource pool and dice primitives, generic capped/threshold/conditional modifiers, Minion overflow in shared attack settlement. This change adds no primitive.
- D: source-qualified extra target, alternate attack, throw profile, secondary modifiers, Armor profile and recovery potion data. Emergency Ward Strip combines D (first hostile supernatural crossing, Vulnerable until the next spotlight) and F (placement and qualification). Red Thread Kit and Veil Chalk combine D (one-roll advantage) and F (task relevance). Mnemonic Gum retains the specialized retention of the next eligible conversation from rest until long rest.
- F: exact field-gear fictional permissions. Cold-Iron Nails grants a limited boundary opportunity. Glass Market Scrip preserves GM-established trade. Black Salt Ampoule and Silver Nitrate Spray also carry consumption. Ghost Battery, Burner Phone, Mourner's Candle and Static Coin retain their printed fictional constraints.
- E: preserve the distinct current controllers for printed exceptions such as Resonant Harness's two-slot replacement and penalty when later qualified, and the currently supported private Armor and Rebounding decisions. No new exceptional executor is included.
- H: 11 source-qualified Armor holds and existing actor holds. Other printed equipment, including the 12 combat wheelchair profiles, needs source and executable coverage decisions. A catalog row or this classification cannot grant execution.
- X: owner-excluded ammunition tracking and reload costs. Preserve ordinary attacks and exact printed source text.

## Descriptor contract and shared patch proposal

The catalog key is a stable equipment ID. Each value includes the category and exact canonical name, SHA-256 of the current legacy inventory row using JSON.stringify, edition, page or house section, SHA-256 of the exact trimmed printed row using JSON.stringify, and a list of closed descriptor variants. The source files remain authoritative. A packaged row's additional values cannot be accepted merely because an imported item provided them. Version 1 applies to the new equipment section only. The pre-existing actor registry schema and receipt hashes remain independent.

NC5 should keep the old inventory lookup projection byte-compatible for acquisition, storage, replay and hash checks. Add a separate verified definition read to the shared lookup, using the closed variant and source checks in the NC1 test as the candidate contract. Preserve stable lookup identity separately from the owned inventory instance. In the attack and inventory coordinator patches, verify the exact instance, source row, current ownership and applicable descriptor before executing an effect. Compare tier, burden, slot, trait, range, damage, type and declarations regardless of item ID prefix. A normalized name is a discovery aid. Keep legacy profile helpers until callers can consume the qualified identity and compatibility has been demonstrated. No change to root dispatch or shared lookup is in this checkpoint.

NC6 should exercise the registered production path with reviewed imports, a one-handed Katana mismatch, valid prior receipts, acquisition and replay, and test-only source injection with no production exposure. The NC1 test-only light-frame fixture exercises a candidate validator and lookup against a printed row. It does not activate a native attack. Pair the Quick fixture with fixed input settlement, scoped owner choice, source mutation and saved-state replay. Recovery potion tests should cover invocations through private confirmation and one-item consumption with replay.

Remaining NC1 work includes cataloging the rest of the consumable effects, validating remaining duplicate source families and all exact source classifications, making the closed validator available on the approved runtime path, and establishing equivalence across the integrated adapters and valid prior receipts. Propose shared path edits through the coordinator. Keep the imported Katana case open until the registered runtime rejects it while preserving valid imports.

## Verification

Priority accounting reported zero drift.

- node --test bot/tests/veilkeeper2/nc01-catalog.test.mjs — 4 passed. Covers bounded descriptor shapes, source and base row hashes, existing actor operation and hold bindings, unchanged current Quick/alternate/throw/Armor/recovery adapters, eleven armor holds, and the candidate test-only Quick fixture with mismatched and forged imports.
- Separate read-only evidence includes 42 recovery previews, 168 fixed-face planner cases, and 82 Armor acquisition planner cases with 71 accepted and 11 held. The import hazard was reproduced in memory through repository import and canonical projection, with reviewed approval represented by lifecycle initialization. Discord and attack settlement were outside that probe.

Rollback of this isolated checkpoint removes the candidate equipment sections, tests and report. No persisted format or adapter runtime changed. Next gate: coordinator acceptance of the descriptor and compatibility proposal, then NC1 and NC6 verification of the shared integration candidate.
