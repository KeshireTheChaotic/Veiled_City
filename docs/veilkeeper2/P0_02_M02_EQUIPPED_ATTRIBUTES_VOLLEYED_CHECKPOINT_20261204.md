# P0-02-M.02 ? Equipped weapon attributes and group damage (2026-12-04)

Status: OPEN. Reuse the canonical equipped Armor/trait projection, existing secondary weapon modifier, weapon disposition, and owner Action Roll multi-target and cost families.

## Source and implementation

- SRD pp. 55-64, 66-69, 72; Veiled City MODERN_EQUIPMENT.md Riot Shield: equipped Massive, Heavy, Cumbersome, Brave, Destructive, Protective, Double Duty, Barrier, and Padded profiles apply the printed Evasion, trait, threshold and Armor Score terms. Exact structured source rows and tier/slot qualification; imported final sheet totals remain the baseline, so equipment changes apply a delta instead of double-counting. The existing Massive damage-die and Double Duty primary damage families are reused. Source-qualified Massive is included even if its feature text was omitted.
- SRD p. 72: use the actual equipped Armor base score (zero when unarmored) plus current weapon bonuses, capped at 12. A reduction removes slots beyond the new capacity; preserve the marked count up to remaining capacity. This is a capacity interpretation of the temporary Armor Slot example, not a separate shield durability or recovery rule. Weapon swaps and thrown dispositions commit changed slots in the original native transaction. The throw receipt supplies exact post-disposition resource state to the GM continuation.
- SRD pp. 50,53,60: Volleyed (Splintershaft Bow) extends the existing selected multi-target attack family. Pay one Hope before drawing even on a miss, compare the same roll to each selected Difficulty, apply half damage rounded up on a hit; existing typed mitigation still applies. Normal single-target attack remains available. Multi-target mode currently supports NPC targets only; no resource gains from PvP have been introduced. The existing operational cohort bound is retained; it is not an SRD limit.
- Shared payment descriptor distinguishes Hope from Stress and retains the existing native pre-roll cost receipt. Owner-private narration projects the pre-roll Hope expenditure separately from post-roll resource changes.

## Evidence

- .reports/p0-02-m02-static-weapon.txt: 2/2 focused, including all four tiers, source tamper, exact weapon equip qualification, Massive critical dice, cap and cold swap replay.
- .reports/p0-02-m02-static-regression.txt: 51/51 equipment, source damage, inventory exchange regression at the initial attribute checkpoint.
- .reports/p0-02-m02-static-throw.txt: Destructive integration passed; two new throw scenarios failed because the generic projection required an Evasion baseline despite a score-only change. Fixed to require only the affected attribute baselines.
- .reports/p0-02-m02-static-throw-final.txt: 2/2 hit and miss; slot removal, no extra dice, restart persistence.
- .reports/p0-02-m02-volleyed.txt: 3/3 hit, critical, miss; one pre-roll Hope charge, no Stress expenditure, shared half damage and cold replay.
- Final payment descriptor rename, explicit Hope receipt validation and private output added after those named tests. Final requalification recorded separately.

## Remaining acceptance

- Eruptive, Scattershot, Long, Incendiary, Magnetic, Startling; mixed PC/NPC cohorts including Volleyed.
- Consecrated/Bolstering; Catalytic, Locked On, Targeted, Doubled Up, Accelerator, Ethereal, Timebending, Persuasive.
- Silvered, Cold Iron, Disruptive, Null, Predictive, Authorized Load, Formal, Rooted, Ritual Precision, Breaching, Concealable; established world facts needed for contextual effects, no invented taxonomy or weaknesses.
- Parry, Braced, Deflecting, Sheltering; additional complex equipment transitions involving temporary score and stowed Armor marks require validation.
- Remaining peer effects, independent post-hit resource choices, lethal Fear continuation, comparative parity and real Discord execution.
- No production deployment, mixed commit, or ammunition tracking.
