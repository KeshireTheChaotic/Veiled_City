# NC5 marked-slot recovery checkpoint

Base 0f29af25314aeb4fd634c85b7e2b50b17adabcc7; NC2 reviewed c85055496e3096d36515e155c59738fa87d795d9. Immutable common baseline unchanged. This integrates the exact NC2 markedSlotRecoveryPlan and conditionalRecoveryPlan substitution and the two reviewed resource/consumable adapters. No rest, post-severity, cohort, schema or other lane changes.

## Implementation

SRD 2.0 pp. 50,52-53,60,80-84: clear only actually marked HP, Stress or Armor. The helper delegates to nativeResourcePlan and does not authorize source, ownership, dice, choice or writes. Conditional recovery retains original validation and claimed die face. PC resource adapter retains existing eligibility and authority error codes and full Hope affordability, while negative non-Hope deltas use capped recovery. Consumable selectable, full, rolled, conditional and fixed recovery use the shared helper; paid Armor Stitcher equal Hope/Armor exchange, Snap Powder Stress cost, Hope cap and scars remain separate. Preview, entropy, inventory consumption, source checks, owner confirmations, state revisions and receipt shapes unchanged. Full-HP recovered Avoid Death eligibility preserved, not extended to other action paths.

## Actual verification

- Exact NC2 four recovery tests extracted from c8505549 nc02-execution.test.mjs into ignored local verification file nc05-recovery-verification.test.mjs (not a duplicate permanent suite), plus r3-resource-combat.test.mjs: 8 pass, 0 fail, 66.8178 ms. Covers bounded recovery, conditional face, consumable plans and exact PC resource semantics/error codes.
- node --test --test-concurrency=2 bot/tests/veilkeeper2/p0-02-m04-consumables.test.mjs bot/tests/veilkeeper2/p0-02-m04-conditional-consumables.test.mjs: 15 pass, 0 fail, 54710.329 ms, exit 0. Actual registered private confirmation, combined pool clearing, exact paid choices, quantity, single claimed dice, scar capacity and restart.
- node --test --test-name-pattern='Invigorating uses the claimed' bot/tests/veilkeeper2/r3-native-owner-action-roll-plans.test.mjs: 1 pass, 0 fail, 60689.8265 ms, exit 0. Registered conditional recovery with attack damage, including existing historical records.
- 24 distinct tests passed across these commands. NC2's earlier 2709 PC resource and 5802 consumable preview/fixed-face comparisons are lane-reported prototype evidence, not repeated coordinator results. Accounting verified zero drift. Controlled transport/provider, no actual inference or live Discord. No transfer closure or independent NC6 sign-off claimed.

## Handoff

Next integrate NC2 postSeverityDamagePlan in existing PC incoming damage and ordinary NPC hit paths, preserving pre-damage Draining, separate Minion treatment, actual HP marks for Poisonous and independent Stress batches; run affected tests and verify committed receipt parity. Rest recovery remains separate: preserve actual attendance, ordered moves, base/extra clear and event ancestry, refresh and expiration. Full source admission, generic fixture seam, mixed PC/NPC cohort, lifecycle ordering, narrative integration, broader populated-save qualification and release remain open. NC6 must independently qualify current committed candidates. Rollback by reverting this scoped checkpoint; no saved-state migration. Existing audit report left untouched.
