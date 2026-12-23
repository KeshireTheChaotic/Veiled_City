# P0-02-M source-qualified equipment and recovery checkpoint ? 2026-12-04

## Reuse audit and implemented rules

- **Attuned** (SRD 2.0 pp. 8, 52, 74; Rune-Forged Exosuit): use the existing canonical equipped Armor profile, private equipment confirmation and domain-loadout projection. A change reducing capacity from five to four requires the owner's explicit card-to-vault choice when needed. Inventory and loadout receipts settle atomically. Tier-based damage thresholds are part of the Armor projection. Both rest loadout and paid recall respect current equipped capacity. Invalid imported Attuned loadouts fail closed; no automatic selection.
- **Spiritguard** (Veiled City, content/PLAYER/MODERN_EQUIPMENT.md, Warding Talisman): exact equipped secondary weapon profile qualifies +1 to reaction rolls against supernatural influence. Uses the existing group reaction modifier and source proof list, not an attack modifier or extra action. Current qualified contexts include All Lanes Stop and Command the Blood (content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md); mundane Flashbang is excluded. Context qualification does not independently authorize a held adversary feature.
- **Invigorating** (SRD 2.0 p. 60; Enchanted Lute and Scepter of Elias): exact printed weapon profile; the existing action-roll settlement includes a d4 after successful attack, clearing one marked Stress on a 4, capped by actual marked Stress after Critical recovery. The native attack damage entropy claim guards the extra die; the exact planned attack and committed recovery receipt are required before applying damage. Preview and failed attacks draw nothing for this feature. Historical replays do not redraw. The saved die is included in the existing owner-private committed effect projection.
- **Painful** (SRD 2.0 p. 65; Bloodstaff): explicitly held pending mandatory Stress and final-HP/death settlement; no ordinary attack that silently omits the printed feature. No new rule is asserted.

## Local validation

- Attuned canonical actor, rest and incoming damage regression: 46/46.
- Attuned, Spiritguard, group reaction plan, and house-rule/canonical regression: 43/43. Overlaps the first run.
- Invigorating (two successful fixed-dice cases, a failed attack, cold replay) and existing Minion overflow: 2/2 test cases.
- Ordinary action settlement, resource arithmetic and attack mitigation: 33/33.
- Existing local mocked transport fixtures exercise native receipt paths; no live Discord testing.

## Remaining acceptance

M.01 remains closed; M.02?M.08 remain open. The changes do not complete directional scattershot, otherworldly type selection, Hooked movement, Consecrated, Painful and other unsupported weapon riders, remaining action/movement combinations, dynamic equipment and economy, general rest refresh/expiry and rolled projects, advancement, ordinary standing full-marked HP eligibility, revised standard PvP without bilateral consent or player resource gains, remaining adversary/environment and reaction features, or complete fixed-RNG parity. Ammunition and ammunition-based reload remain excluded. P0-02-N is separate. No live save changes or deployment. Existing overlapping changes were preserved; no mixed commit or push.
