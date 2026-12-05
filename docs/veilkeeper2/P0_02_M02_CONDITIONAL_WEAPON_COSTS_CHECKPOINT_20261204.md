# P0-02-M.02 - Conditional weapon costs and forced movement (2026-12-04)

Status: OPEN. Existing native families reused; no new item-specific executor.

## Verified implementation
- SRD pp. 51, 62-64: Concussive (Rocket Maul, Impact Gauntlet) and Grappling (Swinging Ropeblade) extend the already-present Hooked range-head settlement. Owner explicitly authorizes the conditional Hope payment in the confirmed roll terms; only a successful attack spends it. Far knockback and Melee pull use exact existing encounter ranges, including the existing Predatory Grace prevention. No added spotlight.
- SRD pp. 52, 64, 67: Grappling Restrained alternative and Razor Wire Entangling reuse the temporary NPC condition family and its existing clear/expiry workflow. Entangling requires equipped Razor Wire, exact primary weapon and target within Very Close. The immutable damage claim and conditional cost receipt bind the feature source.
- SRD pp. 50-51, 66-69: Follow-Up (four Hatchet tiers) and Charged (Powered Gauntlet) reuse exact primary/secondary qualification, voluntary resource planning and weapon damage dice. +1 Proficiency adds one die, not another flat modifier; critical uses the expanded dice maximum. For Charged, the p. 51 Tusks example supports the owner's conditional damage-time election; no voluntary cost overflows to HP. The current UI supports an explicit conditional declaration before the confirmed roll; an independent post-hit offer without prior declaration is not yet implemented.
- SRD pp. 64, 94 and the printed Crawler/Rat/Lackey Minion examples: the actual attack total and selected weapon reach qualify additional defeats. Extending includes every closer band, not just the exact extended band. Omnipresent's selected disadvantaged extended attack covers Very Far; the ordinary Melee attack does not silently extend. Each directly damaged Minion supplies its own overflow, never missed targets or overflow casualties. Deterministic nearest tie-break is a GM selection policy, not an SRD mandate.
- SRD pp. 55-69, Veiled City MODERN_EQUIPMENT.md: reuse the existing 326-weapon acquisition catalog to guard 11 unresolved mandatory feature families against ordinary-attack fallback, even when imported feature text is omitted. Exact source-qualified newly acquired weapons with implemented features now pass equipment qualification. Guarding is not implementation of the held feature.

## Evidence
- .reports/p0-02-m02-paid-forced-movement.txt: 9/9, including Hooked and Predatory Grace regressions, Concussive and Grappling on Hope/Fear hits and misses.
- .reports/p0-02-m02-paid-conditions.txt: 4/4 (Grappling Restrained/Entangling hit and miss, cold restart).
- .reports/p0-02-m02-paid-proficiency.txt: 10/10 final combined condition and Proficiency suite (Follow-Up/Charged hit/critical/miss).
- .reports/p0-02-m02-minion-reach.txt: named Minion overflow integration passed; second file contained no matching grouped Bouncing test. No claim of additional Bouncing coverage.
- .reports/p0-02-m02-conditional-cost-regression.txt: 70/70 shared source-damage, roll settlement, resource, intent/schema and roll-store regression; includes 20/20 source tests. Initial catalog test fixture used an incorrectly encoded umlaut; corrected and retested.
- git diff --check and derived priority accounting verified.

## Remaining acceptance
- Area attack/reaction and mixed PC/NPC cohort settlement (Eruptive, Scattershot, Long, Volleyed, Incendiary, Magnetic, Startling).
- Consecrated/Bolstering/Lifestealing/Draining, Catalytic, Greedy, Locked On, Targeted, Doubled Up, Accelerator, Ethereal, Timebending, Persuasive.
- Modern contextual material/taxonomy/defensive effects Silvered, Cold Iron, Disruptive, Null, Predictive, Authorized Load, Formal, Rooted, Ritual Precision, Breaching, Concealable; ammunition remains narrative.
- Static weapon Evasion/trait/threshold/Armor Score projection (including Destructive's penalty, Protective, Double Duty, Barrier, Padded, Brave, Massive, Heavy and Cumbersome) and reactive features (Parry, Braced, Deflecting, Sheltering) require shared equipment/defense integration.
- Otherworldly/paid riders against peer targets, mixed-target resolution, optional post-hit controls without preauthorization, and lethal Fear continuation.
- Broader comparative parity and real Discord execution not established. No production edits or unrelated commits. Existing concurrent work preserved.
