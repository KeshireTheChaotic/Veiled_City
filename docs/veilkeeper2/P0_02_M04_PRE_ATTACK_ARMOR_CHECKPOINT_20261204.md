# P0-02-M.04 shared pre-attack Armor defense checkpoint (2026-12-04)

## Implementation
- .037 Shifting (SRD p. 73) and .079 Timeslowing (SRD p. 74): printed equipped profiles, private affected-owner decision, actual one-slot cost before incoming attack dice, immutable source/choice/entropy receipt. Use the existing NPC standard-attack and Fear interruption workflow. Ordinary defense remains available; exhausted Armor cannot offer the paid choice.
- Shifting applies disadvantage with ordinary advantage cancellation (SRD p. 53); Timeslowing rolls a d4 and adds it to Evasion for the incoming attack only. No persistent Evasion alteration or damage reduction from the pre-attack mark. Hit/miss both commit the cost; replay does not spend again.
- Shared armorSlotMarkPlan reuses nativeResourcePlan, counts actual marks, and emits individual Painful Stress batches or Divine Hope awards (SRD pp. 49-50, 72-74). Incoming damage settlement uses it; capped Hope, PvP gain suppression, mandatory Stress overflow, and atomicity remain in existing controllers.
- Source comments are present. No separate item-specific execution handler or new house rules.

## Qualification
- .reports/p0-02-m04-pre-attack-defense.txt: 6/6 private NPC incoming workflow cases (both effects, hit/miss, replay, exhausted slots).
- .reports/p0-02-m04-armor-mark-pure.txt: 11/11 pure tests (including multi-mark, zero mark, overpayment, advantage cancellation, qualified d4).
- .reports/p0-02-m04-armor-mark-regression.txt: 18/18 incoming damage store regression, including Painful and Divine, replay and resource atomicity.
- Peer capture fails closed if an affordable pre-attack Armor defense is present. This is an implementation guard, not a Daggerheart rule or PvP consent requirement. Need a private peer defense choice before attacker entropy and revised attacker terms/notice and receipt revalidation; special attack paths also require qualification. .037/.079 remain In progress.
- .062/.075 remain In progress pending integration of voluntary Armor expenditures with source-qualified per-mark effects across all applicable native controllers.
- No live deployment, actual-model qualification, or mixed commit. No unsupported acceptance rows closed.

## Remaining
Prioritize shared peer pre-attack defense (also M.02 Deflecting), generic voluntary Armor costs and Hope-spend triggers, then the remaining printed Armor effects. See current acceptance register rather than treating this checkpoint as closure.
