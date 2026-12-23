# M.04 consumables: committed-event expiry (2026-12-04)

Closed .400 Potion of Vigilance and .418 Lionheart Tonic. .364 Cupbearer's Bezoar in progress. Reused the existing owner-confirmed equipment receipt, canonical attribute projection, native rest history and committed action/damage events. No new item-specific action commands, dice or gameplay counters.

- SRD pp. 49-50, 83: Vigilance +1 Evasion expires only on an actual committed HP mark. Incoming damage uses its nested committed outcome; GM Stress overflow, success riders and group reaction effects use committed before/after HP. Armor-only marks, rest and healing do not expire it; healing after the mark cannot reactivate it. Export omits temporary Evasion.
- SRD pp. 48-50, 84: Lionheart +1 Proficiency expires on the committed Fear outcome, before damage. Hope and Critical retain it. The domain damage frame preserves its exact delivered pre-roll binding and removes only the source-derived Fear-expiring contribution for that same committed roll; the matching use claim and all other frame fields remain required. Damage replay derives the same dice count. Domain damage uses the existing dice capacity (50), not a new gameplay limit. No false complete resolution of a Fear roll's outstanding GM consequence.
- SRD pp. 52, 82: Bezoar's printed poison-immunity permission expires only at completed long rest. Interrupted long and short rests do not expire it. This is not generic damage immunity; native typed poison hazard prevention is unqualified.
- Event/rest effects survive scene boundaries; scene-specific effects retain the existing scene epoch. Existing temporary attribute export rules remain.

Evidence: final canonical actor/narrative/scene-attribute regression 37/37; integrated Lionheart weapon tests 3/3 (Hope, Fear, Critical); targeted damaging Spellcast test 1/1 (both Fear and Hope, exact binding, damage/restart). Initial Spellcast test correctly rejected complete resolution with a pending GM Fear consequence; corrected fixture uses existing partial-consequence settlement. Earlier regression 36/36 superseded. No actual model/live Discord qualification.

Files: equipment-expiry-events.js (shared receipt reader), rest-history.js, narrative-equipment-use.js, weapon-inventory.js, canonical-actor-readers.js, domain-damage.js, feature-usage.js and the affected deterministic test suites. Concurrent unrelated worktree changes preserved; no mixed commit.

Remaining: next-success attack and HP-clear triggers, weapon conversion and mixed-damage coatings, area and reaction effects, typed hazards, movement/time and object effects, vault and death substitution. Parent M.04 remains open.
