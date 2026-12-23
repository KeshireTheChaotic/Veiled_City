# P0-02-M.04.074 Burning checkpoint (2026-12-04)

## Closed at the current native adversary attack boundary
- Emberwoven Armor, SRD 2.0 pp. 50, 74, 93: when an adversary attacks the wearer at actual Melee range, impose one Stress regardless of hit or miss. No requirement for an available Armor Slot. PC attackers are not routed through the adversary trigger.
- Reused equipped Armor qualification, standard attack candidate, private affected-owner defense, Fear reservation, mandatory Stress arithmetic, NPC resource ledger and existing entropy transaction. No duplicate per-item controller or new rule. The source carries exact NPC resource revision; receipt verification rejects missing, changed or repeated settlement.
- Timing decision: settle the compulsory trigger in the same committed attack transaction after attack dice and before damage mitigation. Do not retroactively erase a completed attack when the trigger defeats the attacker. A subsequent interrupted Jinx against that defeated target requires the existing fresh adjudication; no roll is released against a dead target.
- Current native NPC attacks use the same standard-attack transaction, including standalone spotlight and pre-roll Fear interruptions. Future unqualified special attack operations must reuse this trigger; reaction-only features are not attacks.

## Verification
- .reports/p0-02-m04-burning-v3.txt: 5/5; actual Melee hit/miss, Close exclusion, zero-Stress Minion defeat, restart/replay. Earlier v1/v2 failures came from using the zero-Stress Minion as a regular Stress target and then an incorrect fixed Difficulty for the Fixer; both fixture issues corrected.
- .reports/p0-02-m04-burning-regression.txt: 53/53; includes pure NPC ledger/receipt qualification and Fear/damage baseline.
- .reports/p0-02-m04-burning-rollback.txt: 1/1; failed result write rolls back Stress and Fear, holds entropy without retry.
- .reports/p0-02-m04-burning-acquisition.txt: 1/1; ordinary catalog acquisition, stowed/equipped source, tier, duplicate source, depleted slots and actual range.
- No live deployment or actual-model behavior qualification. Concurrent shared tree: no mixed commit.

## Remaining
Accursed (.077) differs: actual wearer HP marks from an attack trigger a d4 and only a four imposes equal Stress on the attacker. Reuse the same mandatory Stress arithmetic and the existing post-mitigation Armor entropy claim; peer attackers need their own resource/death authority. Do not conflate the attack and actual-HP-mark timing. Other outstanding Armor entries remain unchanged.
