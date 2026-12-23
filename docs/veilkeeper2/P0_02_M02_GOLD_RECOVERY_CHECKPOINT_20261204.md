# P0-02-M.02 - Gold and conditional recovery (2026-12-04)

Status: OPEN. No item-specific execution tool or parallel resource ledger.

## Implementation and source decisions

- Greedy (Midas Scythe), SRD pp. 50-51, 65, 84: the existing successful-hit Proficiency modifier uses the existing gold wallet instead of a separate gold counter. The owner confirms a conditional expenditure; hit/critical damage gains one die, miss spends nothing. The flat modifier is unchanged. The wallet head advances from the exact damage receipt in the same transaction, with decimal denomination rollover and replay checks.
- Lifestealing (Siphoning Gauntlets), SRD pp. 50, 65: extend successful attack recovery and private owner review. Record the successful attack's claimed d6 before presenting a choice. On six, the owner chooses one HP or Stress clear; otherwise neither choice nor clear. Ordinary critical recovery resolves first, then the additional capped clear. Review reuses the original attack roll and saved recovery face. An unrecorded trigger claim is held, never redrawn by recovery.
- Draining (Soul Chain), SRD pp. 50, 68: extend the existing conditional Hope cost and mandatory target Stress settlement. The selected effect triggers on attack success, before direct damage; actual Stress marking permits the capped attacker Stress clear. Full target Stress instead invokes the existing HP-overflow rule, without granting attacker recovery. Source, payment, target resource outcome and attacker recovery are bound to the same attack receipt.
- Veiled City PvP override: no PC resource gains from hostile PC/PC resolution; the newly qualified target-dependent recovery paths are NPC-only. No bilateral consent rule introduced.
- Catalog uses the exact existing printed source qualification. Siphoning Gauntlets no longer held as unimplemented. Greedy and Draining remain owner-authorized conditional options before rolling, not independently selectable after seeing a hit.
- Source comments added at rule, authority and settlement boundaries; no new tabletop rules. Private owner projection reports the actual gold expenditure and recovery, not GM-private target data.

## Evidence

- .reports/p0-02-m02-greedy.txt: 3/3 hit, critical, miss, denomination rollover and cold restart.
- .reports/p0-02-m02-recovery-review.txt: 6/6 Lifestealing, Invigorating and Otherworldly review/recovery regressions.
- .reports/p0-02-m02-resource-transfer.txt: 11/11 combined Greedy, Lifestealing, Draining and Painful integration. Draining includes actual mark, full target Stress/HP overflow, miss and cold restart.
- .reports/p0-02-m02-recovery-gold-regression.txt: 77/78 broader regression. The one failure is an earlier peer movement assertion that prohibits all attack candidates despite the newly supported approach-then-attack path. Updated that test to require approach-only attack options while outside reach; focused requalification: .reports/p0-02-m02-peer-approach-regression.txt, 8/8 passed.

## Remaining acceptance

- Area attack/reaction and mixed PC/NPC cohort settlement: Eruptive, Scattershot, Long, Volleyed, Incendiary, Magnetic, Startling.
- Consecrated/Bolstering ally recovery; Catalytic, Locked On, Targeted, Doubled Up, Accelerator, Ethereal, Timebending, Persuasive.
- Modern contextual material/taxonomy/defensive effects Silvered, Cold Iron, Disruptive, Null, Predictive, Authorized Load, Formal, Rooted, Ritual Precision, Breaching, Concealable; no fabricated silver/cold iron vulnerability or inferred spirit taxonomy. Ammunition remains narrative.
- Static weapon Evasion/trait/threshold/Armor Score projection (including Destructive's penalty, Protective, Double Duty, Barrier, Padded, Brave, Massive, Heavy and Cumbersome) and reactive features (Parry, Braced, Deflecting, Sheltering) require shared equipment/defense integration.
- Otherworldly/paid riders against peer targets, mixed-target resolution, optional post-hit controls without preauthorization, and lethal Fear continuation.
- Wider comparative parity and real Discord execution not established. No production edits or mixed commit. Concurrent work preserved.
