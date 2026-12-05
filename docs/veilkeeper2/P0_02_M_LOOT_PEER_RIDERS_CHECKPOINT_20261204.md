# P0-02-M passive loot, mixed encounter and shared damage riders (2026-12-04)

## Source and reuse audit
- SRD pp. 52-53, 75-76: Premium Bedroll uses existing completed party-rest recovery; Phoenix Feather uses existing Avoid Death scar outcome, exactly +1 for carrying one or more, not per Feather. Owned-item source descriptors require canonical item identity and quantity. Scar natural and modified results are separately saved. No new dice or loot-use workflow.
- SRD pp. 51-52, 92: existing encounter extension adds missing PC pair ranges to mixed encounters under the GM world frame; no replacement, movement, reciprocal perception, or implicit membership. Existing source/attendance/revision/roster constraints retained. Fresh sight requires a corresponding explicit range before any commit.
- SRD pp. 50, 56, 58-63, 67, 69, 72 and Veiled City Modern Equipment (Tactical Baton): one severity/threshold helper and compulsory weapon Stress batch compiler for NPC and PC targets. Existing private incoming damage settlement and owner Armor choices apply Piercing, Deadly, Scary, Burning, Nonlethal, Poisonous. Source attack receipt must establish riders; a supplied rider object is not sufficient. PvP continues to suppress player gains and does not require bilateral consent.
- SRD pp. 50, 72-74: all four Banded Armor Bulky profiles use existing static equipment projection (-1 Evasion), qualified incoming defense and compulsory Stress overflow. Severe triggers after Armor mitigation; no additional dice. Native standard incoming attack and peer damage authority carry the verified source. Other damage families still need qualification.
- Fixed a literal escaped-template syntax error in concurrent rest-history.js work, preserving intended completed-cycle query. No campaign mutations, ammo tracking, legacy fallback, live Discord execution, or mixed commit.

## Evidence
- Previous peer transport regression completed 43/43 (.reports/p0-02-m-peer-transport-regression.txt).
- Rest/death/owned loot 62/62 (.reports/p0-02-m-owned-loot.txt).
- Director, intent, schema and mixed encounter 25/25 (.reports/p0-02-m-mixed-peer-ranges.txt).
- Fixed-face peer rider settlement: one test with seven cases; 1/1 (.reports/p0-02-m-peer-riders.txt). Exact source guard and mixed-range retest 2/2 (.reports/p0-02-m-rider-range-authority.txt).
- Damage, source damage, incoming store, and existing fixed-RNG comparison regression 50/50, including four Bulky tiers, Severe versus Armor-reduced Major, compulsory overflow/final HP, restart, and rejected unsourced rider (.reports/p0-02-m-riders-bulky.txt).
- Counts overlap; do not sum into unique coverage. Native/mocked tests, not live Discord qualification. New fixed-face cases are not full comparative parity. Bulky source and store paths tested; new end-to-end private Discord controls and scar modifier UI remain to be specifically qualified.

## Outstanding acceptance
M.01 remains closed. M.02-M.08 remain open: remaining printed weapons and multi-target/conditional effects; forced/conditional movement and additional timings; remaining dynamic equipment, loot, awards/purchases; rolled projects, interruption and refresh/expiry, party advancement and standing full-marked HP eligibility; opposed non-attack PvP, remaining target conditions/rerolls/multi-target/bundled movement, simultaneous NPC and peer range admission and broader continuation; wider adversary/environment/reaction/defense coverage; full comparative fixed-RNG parity. No blanket phase closure.
