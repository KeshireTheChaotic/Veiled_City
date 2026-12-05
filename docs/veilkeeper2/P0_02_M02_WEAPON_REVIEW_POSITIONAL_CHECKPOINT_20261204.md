# P0-02-M.02 ? Weapon review and positional riders checkpoint (2026-12-04)

Status: OPEN. Source-qualified incremental implementation; not full weapon coverage.

## Implemented via existing native mechanisms
- SRD pp. 55, 69: Inverted binds the equipped Void Needle to the owner attack plan, grants capped Hope on Fear even on failure (including a primary weapon attack while the Needle is equipped), preserves GM Fear, and suppresses player gains in PvP under Veiled City policy. No additional dice.
- SRD pp. 57, 59, 62, 65, 67: Returning uses the printed weapon range for the thrown attack. Ordinary throws and qualified Ricochet/Rebounding retain their own range terms. Exact named profiles are checked. SRD pp. 64, 94: Minion overflow uses effective reach; conservatively excludes targets requiring different extension/odds terms rather than silently granting a better roll.
- SRD pp. 56, 59, 62, 64 and Veiled City MODERN_EQUIPMENT.md: Otherworldly (Shadowblade tiers and Warded Carbine) reuses persistent owner roll review, with a physical/magic choice after success. No new attack dice. Bind both mitigation possibilities, commit selected type, verify claim/receipt ancestry. Dual-type coatings and peer-target Otherworldly remain unqualified.
- SRD p. 61: Dueling (Meridian Cutlass) uses a generic positional creature reader and existing advantage terms; exclude attacker, target and defeated creatures, require authoritative range rather than infer absence.
- SRD pp. 63?65, 50, 93: Destructive and Disturbing use the shared positional reader and imposed-Stress planner. Successful hit/defeat triggers apply to qualifying nearby living NPC adversaries; full Stress marks HP instead. Area effects are attacker-relative; Disturbing counts directly defeated creatures including Minion overflow, not recursively triggered Stress casualties. Known allies excluded except the direct target. Hidden cohort identities are not disclosed in player narration. Static Destructive Agility penalty remains an equipment projection dependency. Mixed PC/NPC area resolution not qualified.

## Verified
- .reports/p0-02-m02-inverted-returning.txt: 4/4.
- .reports/p0-02-m02-damage-choice.txt: 8/8 (Otherworldly and Rebounding).
- .reports/p0-02-m02-isolation-and-review.txt: expanded six-case Inverted test passed; overall 6/7 due to incomplete Dueling world-scope fixture, corrected and requalified.
- .reports/p0-02-m02-area-runtime.txt: 4/4 final integration requalification (Rebounding keep, Otherworldly physical, Dueling, Destructive).
- node --test bot/tests/veilkeeper2/p0-02-m02-source-damage.test.mjs: 18/18 after final changes, including typed mitigation, positional isolation and area Stress/overflow.
- git diff --check passed.

## Remaining acceptance blockers
- Source-qualified optional post-hit costs, forced movement, group reactions and automatic follow-up attacks (including Grappling/Hooked, Concussive, Eruptive, Volleyed, Long, Incendiary, Bolstering, Lifestealing, Catalytic, Follow-Up, Greedy, Targeted, Locked On, Doubled Up, Charged, Accelerator, Magnetic, Timebending, Startling, Entangling, Draining and Ethereal).
- Modern Scattershot directional cohort, Spirit Chain Hooked, Consecrated, Silvered, Cold Iron, Disruptive, Null, Predictive and Authorized Load material selection (no ammunition tracking).
- Equipment-stat and contextual defense dependencies M.04/M.07; mixed NPC/PC area and Otherworldly peer damage qualification M.06; lethal Fear continuation after final-HP weapon effects. Candidate-specific Minion odds and range penalties require further qualification.
- Unsupported mandatory features are not comprehensively guarded against ordinary-attack fallback yet. Full source-profile audit remains necessary before closure.

No production changes, live Discord runs, or new ammunition tracking. No commit of unrelated dirty changes.
