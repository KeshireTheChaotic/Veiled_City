# P0-02-M.04 downtime entitlements and equipment attachments checkpoint - 2026-12-04

Status: Open. This checkpoint qualifies five more printed item effects through the existing native families, not complete catalog parity.

## Source review and implementation

- SRD 2.0 pp. 52, 53, 79, 80: Timekeeper's Pendant and Potion of Stability grant additional downtime moves. The existing carried-item descriptor, consumed-item receipt and rest-history readers supply the source-qualified entitlement. Existing private rest choices, roster validation and atomic settlement enforce the per-owner move limit. No additional action family or resource pool was introduced.
- The potion is treated as a consumed entitlement for the next effective rest; stacked consumed doses and carried bonuses follow p. 53. An interrupted short rest preserves the entitlement, whereas an interrupted long rest that grants short-rest benefits expires it. An owner can forgo moves; a changed entitlement after an offer requires a fresh offer/choice. These are implementation interpretations of the printed additional-move effect and rest lifecycle, not additional printed restrictions.
- SRD pp. 75-76: Valorstone, Bloodstone and Greatstone use one source-qualified permanent equipment-attachment planner. Only an exact owned stone and printed featureless equipment qualify. The source quantity is moved to the attached target record through the existing private inventory transaction; no new combat rules or detachment rules are introduced.
- Armor reads use the existing Resilient last-slot waiver. Weapon reads add the existing Brutal or Powerful feature and reuse ordinary damage dice processing. The catalog lookup is shared with acquisition. Modern Equipment featureless Armor follows the same qualification.
- The previous unsupported-consumable rejection test now uses Vial of Moondrip instead of the newly supported Potion of Stability. The original rejection behavior remains tested.

## Qualification

- Prior broad Armor regression finished 63/63, `.reports/p0-02-m04-painful-armor.txt`.
- Downtime entitlement direct and mocked private runtime tests each passed 1/1, including stacked sources, effective-rest expiry, interruption, restart and exact owner confirmation.
- Attachment tests passed 2/2, including fixed-face damage, last-slot waiver branches, invalid targets, private confirmation, quantity and restart/replay.
- Final targeted attachments and consumables regression passed 10/10, `.reports/p0-02-m04-attachments-consumables-final.txt`.

- Final combined canonical actor, consumable, attachment, inventory exchange, party rest, component choice and incoming damage regression: 78/78, `.reports/p0-02-m04-downtime-attachments-final.txt`. Priority accounting drift 0; git diff --check clean.

## Open gates

Remaining printed dynamic Armor effects, item/consumable activation and timing, additional attachments/crafting, selected Experience and conditional relics, imported trait relic reconciliation, merchant stock/distinct reward provenance, Modern field gear classification and native/legacy parity remain. No invented rules, live Discord test, mixed commit, or deployment. M.04 remains Open.
