# P0-02-M.04.077 Accursed checkpoint (2026-12-04)

## Qualified native boundary
- SRD 2.0 pp. 50, 74, 92-93: Circle-Forged Dreadplate triggers one d4 only on actual attack HP marks; a four imposes the same number of Stress as a mandatory batch on the attacker. Zero HP marks/misses draw nothing. Use existing Stress overflow, not additional attack damage or mitigation.
- Reused equipped profile qualification, NPC attack resource ledger, peer hit ancestry, private defender choice, existing post-mitigation Armor dice claim, canonical PC life/defense resources, and final-HP eligibility. No item-specific action handler, new house rule, or PvP player gains. Claim binds exact attacker frame and both affected resource writes are atomic with the damage receipt. Uncertain entropy remains held.
- Peer retaliation preserves defender privacy: their reply contains the die and trigger, not attacker HP/Stress balances. The attacker receives their own consequence through existing private narration/death workflow. Fear consequence waits for both death moves and accepts exact recovered attacker ancestry.

## Verification
- .reports/p0-02-m04-accursed-final.txt: 9/9 (NPC hit, miss, mitigation, trigger/nontrigger, restart; peer Stress and final HP, recovered Risk It All and Fear continuation).
- .reports/p0-02-m04-accursed-regression-final.txt: 69/69 incoming damage, action store and Fear coordinator, including multiple actual HP marks, batch overflow, rejected invalid die/source revision.
- .reports/p0-02-m04-accursed-rollback.txt: 1/1 injected damage receipt failure; both ledgers unchanged, no redraw on restart/reconcile.
- .reports/p0-02-m04-accursed-acquisition.txt: 1/1 catalog and exact equipped source.

## Remaining qualification (In progress)
- Existing shared composition boundary: attacker already has final HP marked from a compulsory success effect before peer damage settlement; the ordinary living-PC Stress calculator rejects full HP. Preserve the existing final-HP cause and resolve the compound timing using SRD pp. 50, 53 without another death request. Independent world consequence after terminal/unconscious attacker death also remains unqualified; do not pretend that recovered Risk It All covers these branches.
- Group/special attack routes must reuse the same actual-HP-mark trigger when qualified. Actual-model conversational qualification and live deployment not performed. Concurrent shared tree; no mixed commit.
