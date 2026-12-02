# P0-02-M.01 — Player attacks on NPCs (2026-12-01)

## Rules (SRD `content/srd/12-combat-stress-attacking.md`)

An attack roll is an action roll with the weapon's trait against the target's Difficulty. On a success, damage is the weapon die rolled Proficiency times plus the modifier; a critical success adds the dice maximum. The target marks 1, 2 or 3 HP against its Major/Severe thresholds (`npcHpMarks`); a Minion (no thresholds) is defeated by any damage (`32-adversaries-and-environments-rules.md`).

## Behavior

- While a visible independent encounter NPC is within reach of a weapon on the sheet (inventory lines such as `Compact Pistol — Finesse, Close, 1d8 physical, ...`), the action-intent check offers `attack.npc` per target and weapon. An attack always rolls; the model writes only the stakes. Trait and Difficulty are set natively from the weapon and the stat block, never from the model.
- The plan reuses the owner Action Roll family (owner Roll button, Hope/Fear, GM move after the roll). On a success, a damage claim is committed first; the damage is then drawn, the NPC's HP row updated and an immutable `native_pc_attack` receipt saved in the same transaction as the roll's intrinsic result. An existing claim without a saved attack is held for reconciliation and never redrawn. A miss draws no damage.
- The owner's private result lists `Hit: N type damage, target marks M HP [and is defeated]`. Post-roll narration receives the exact committed effect and may cite it (`npc_hp_marked` or `npc_defeated`).

## Evidence

- Deterministic: `r3-native-pc-attack.test.mjs` 3/3 (SRD arithmetic; hit through the native root with model-chosen trait and Difficulty overridden, one damage die, minion defeated, cited narration published; miss draws nothing). Regression suites for owner-action runtime, roll plans, no-roll authority, intent adjudication, owner roll controller, Fear interruption, access reacquisition, NPC spotlight and Blaze: see commit.
- ChatGPT (`native-pc-attack-quality.mjs`, Tyrell Williams's real sheet): explicit shot rolled Finesse vs Difficulty 10, hit for 5 and defeated the minion, narration published without repair; an armed threat and a range question offered the attack but did not take it. 3/3.

## Limits

Equipped status is not on the sheet, so every listed weapon is usable; weapon features (Paired, Reliable, thrown), unarmed attacks, resistances, multi-target attacks and Minion overflow to other minions are not applied yet; Spellcast attacks remain with the feature-roll family.
