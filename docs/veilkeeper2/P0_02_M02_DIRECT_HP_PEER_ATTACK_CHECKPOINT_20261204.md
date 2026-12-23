# P0-02-M.02 - Direct HP, peer attack parity and typed Armor (2026-12-04)

Status: OPEN. The source audit and implementation extend existing native families; no separate weapon executor, invented game rule, or live deployment.

## Changes and source decisions

- SRD pp. 50-51, 64: Black Powder Serpentine / Incendiary qualifies by exact printed source profile. Its equipped -1 Agility uses the static weapon attribute family. Its hit-triggered HP mark uses the existing complete positional cohort and native resource arithmetic. The target is included because the feature says all creatures within Very Close of the target, not other adversaries. This direct mark is not rolled damage: it has no severity, resistance, Armor reduction, or Minion overflow. Skip already defeated NPCs and cap marked slots. The cohort is bound before the attack and revalidated against the damage claim.
- SRD pp. 50-51, 53, 64: when the shooter is within the blast, apply the self HP mark through the existing intrinsic success-resource and final-HP eligibility receipt, with direct_hp_mark cause. Do not choose a death move for the player. The legacy success-Stress receipt family now also supports this direct mark. No extra dice. The preflight holds another owner's collateral target and peer-primary Incendiary until independently authorized cross-owner direct-HP settlement can be delivered and reviewed; no omitted collateral effects.
- SRD pp. 50, 57-69, 92 and Veiled City MODERN_EQUIPMENT.md / AGENTS.md PvP override: peer single-target Aimed waiver and Devastating reuse the existing pre-roll payment/owner confirmation; ordinary and Returning throws reuse native throw disposition and the existing private defender choice. Rebounding can reach the existing miss review; its peer reroll branch still needs a dedicated integration case. Otherworldly now has differentiated Warded and Physical Armor integration, including inappropriate Armor slot denial and magic flat reduction.
- SRD pp. 50, 68, 73, 92: paid Draining precedes damage as in the existing NPC resolver. The shared PC incoming calculator now distinguishes preDamageStress from post-damage Stress batches. Full Stress marks direct HP and later damage is capped against remaining slots; Poisonous-style post-damage arithmetic uses the actual damage HP marks rather than counting earlier overflow. The Lined option must remain affordable after the compulsory mark. PvP recovery remains suppressed. This ordering is the implementation interpretation of the hit-trigger timing, consistent with the NPC path.
- Rooted is already implemented by the current forced-movement source family. Preserve concurrent Armor conditional dice and other weapon inventory changes rather than duplicate them.

## Evidence

- .reports/p0-02-m02-peer-preroll-throw.txt: 2/4 initially; Aimed and Devastating passed, both throws reached committed attack but assertion used nonexistent readWeaponThrow accessor. Corrected to readThrow.
- .reports/p0-02-m02-peer-typed-throw-final.txt: 6/6; four differentiated typed Armor cases and both corrected throw cases.
- .reports/p0-02-m02-direct-hp-source-final.txt: 29/29; exact Incendiary cohort, immunity/direct marks, out-of-range exclusion, mixed owner preflight hold and replay. Initial 28/29 was a stale test expecting Incendiary to be wholly held.
- .reports/p0-02-m02-incendiary-self.txt: 1/1 test with two ordinary/self-final-HP scenarios; final-HP terms and replay qualified without additional entropy.
- .reports/p0-02-m02-pre-damage-stress.txt: 46/46 focused source/incoming/storage regression, including full Stress lethal ordering, Lined capacity and capped direct marks.
- .reports/p0-02-m02-peer-draining-order.txt: 1/1 mocked Discord peer Draining integration, no attacker resource recovery.

## Remaining acceptance

- Eruptive, Scattershot, Long, Magnetic, Startling; mixed PC/NPC cohorts including Incendiary collateral and Volleyed. Directional membership needs established geometry, not mere range. Mixed direct HP death ancestry must preserve attack origin separately from affected owner review.
- Consecrated/Bolstering, Catalytic, Locked On, Targeted, Doubled Up, Accelerator, Ethereal, Timebending, Persuasive.
- Silvered, Cold Iron, Disruptive, Null, Predictive, Authorized Load, Formal, Ritual Precision, Breaching, Concealable: verify existing contextual and duration families and qualify only source-backed effects. Rooted is covered by M.03 source-qualified movement.
- Parry, Braced, Deflecting, Sheltering; remaining equipment transitions and conditional bonuses.
- Independent post-hit elections, Rebounding peer-specific integration, lethal Fear continuation, wider cross-target parity. Real Discord play remains deferred. Alpha receipt shape changes are not a migration/rollback blocker.

Do not mark M.02 closed until these gates are satisfied. No mixed commit; preserve unrelated dirty changes.
