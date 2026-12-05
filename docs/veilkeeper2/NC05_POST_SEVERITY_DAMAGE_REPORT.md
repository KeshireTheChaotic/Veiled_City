# NC5 post-severity damage checkpoint

Base 5cd7e6f613ec4d8112ebc931bc853c5494a56b34; reviewed NC2 f79e22e4. Immutable common baseline unchanged. Adopt exact postSeverityDamagePlan and the PC incoming damage and ordinary NPC hit substitutions from the reviewed checkpoint 9 patch. Leave the separate cohort hit and payment helpers for their own checkpoint.

## Implementation

SRD 2.0 pp.50,58-60,67,69,72,93-94. The helper consumes already-qualified post-mitigation damage marks and remaining HP, including full Nonlethal substitution and Poisonous based on actual HP marks. It composes existing weaponStressBatches and returns an immutable result; existing imposedStressBatchPlan applies the ordered compulsory instructions. Keep pre-damage Draining separate, preserve request/main weapon source distinctions, Minion direct defeat/overflow bypass, Disruptive severity evidence, actual Armor mark and Bulky/Painful ordering, existing death predicate, source/owner checks, transaction and receipt shapes. No entropy or write authority in helper. No new rule or content-specific executor.

## Actual verification

- node --test --test-concurrency=2 bot/tests/veilkeeper2/nc05-post-severity-verification.test.mjs bot/tests/veilkeeper2/r3-incoming-damage.test.mjs bot/tests/veilkeeper2/r3-pc-attack-damage-mitigation.test.mjs bot/tests/veilkeeper2/r3-incoming-damage-store.test.mjs bot/tests/veilkeeper2/p0-02-m02-source-damage.test.mjs bot/tests/veilkeeper2/p0-02-m08-fixed-rng.test.mjs: 74 pass, 0 fail, 1626.0487 ms. Includes three exact reused NC2 test bodies (1040 + 1584 + 1296 = 3920 bounded comparisons) in ignored local verification file, not a duplicate permanent test suite. Remaining NC2 helpers not yet adopted.
- node --test --test-name-pattern='a hit draws Proficiency damage|Draining exact target resource and capped self recovery: (mark|overflow)' bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs: 3 pass, 0 fail, 114994.0274 ms. Registered Minion defeat and Draining actual mark/overflow, exact costs, draw counts and receipt restart equality where asserted.
- 77 distinct passing cases across two commands, actual source without module override. NC2 prior extracted-body 25200 comparisons, 1512 incoming module comparisons and 1326 cohort comparisons are separate lane evidence, not additional coordinator tests. Accounting zero drift. Independent NC6 qualification still required. No live Discord, actual model, populated migration or transfer closure.

## Handoff

Next integrate bounded additionalTargetPaymentPlan and attackCohortHitPlan against existing admitted NPC cohorts, preserving historical request/receipt shapes and Quick owned-instance authority, single claim/draw, ordered target defenses and separate Ricochet range. Do not automatically enable mixed PC/NPC cohorts or change all-miss pre-claim controller, peer gains or target owner policy. NC3 bfd42849 additionally reproduces dedicated Spellcast Experience waiver rejection; retain as lifecycle gate alongside No Appeal, Drag Down and self-lethal Fear continuation. Rest-specific recovery and source admission remain separate. No retirement, deployment or queue reactivation. Rollback by reverting scoped checkpoint; no saved schema migration. Reserved NC5 audit report and lane branches untouched.
