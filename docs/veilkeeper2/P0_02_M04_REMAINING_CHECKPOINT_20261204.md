# P0-02-M.04 - owned death-die modifiers and selectable consumable recovery (2026-12-04)

Status: Open (incremental implementation; not full package acceptance).

## Existing native family audit and implementation

- The existing owned-item descriptor registry already supports source-qualified carried loot, including Premium Bedroll and Phoenix Feather. The missing capability was a modifier to the Hope die during Risk It All, not another loot or death workflow. Reliquary of the Sightless Saint (SRD 2.0 pp. 53, 78) now contributes through that registry, the native death draw, saved outcome, and owner-private recovery allocation. The printed die bonus is applied to the comparison and recovery budget, including modified equality; raw natural faces remain in the receipt. Effects stack under p. 53 unless explicitly excluded. No extra dice, item-use command, or model-authored modifier. Stored/inactive items and invalid identity/quantity cannot grant an effect. Unsupported non-inventory death-feature references remain held.
- The existing source-qualified consumable offer, resource plan, inventory settlement and owner confirmation already implement recovery. The missing capability was choosing between fixed recovery alternatives, not another consumable workflow. Self-Sewing Thread (SRD 2.0 p. 82) uses a reusable selectable-recovery descriptor: clear one HP or two Armor Slots, limited to actual marks. The existing numeric amount field is a fixed selection identifier (1 or 2), not a Hope cost; private offer text identifies the selected recovery. No new tool schema, command, dice, or item-specific execution handler.
- Both additions include adjacent SRD page comments in the source. Existing owner authority and replay restrictions remain in place.

## Modified code and tests

- bot/src/v2/rules/owned-item-effects.js, pc-death-outcomes.js, pc-death-eligibility.js, pc-life-state.js, death-choice-evidence.js, death-decision-ingress.js; bot/src/v2/death-prompts.js.
- bot/src/v2/rules/srd-consumable-effects.js; bot/src/v2/native-weapon-swap-offers.js.
- bot/tests/veilkeeper2/r3-death-outcome-store.test.mjs, r3-death-outcomes.test.mjs, r3-discord-death-decisions.test.mjs, p0-02-m04-consumables.test.mjs.

## Evidence

- Initial broad death regression: 138/138 (.reports/p0-02-m04-reliquary.txt).
- Final targeted death/owner private-control regression: 103/103 (.reports/p0-02-m04-reliquary-final.txt). Includes modified die comparison and matching results, stacked bonus, unchanged natural faces, recovery above the natural d12 maximum, edited evidence rejection, canonical source checks, mocked Discord confirmation/allocation and reopen without redraw.
- Consumable regression: 8/8 (.reports/p0-02-m04-selectable-recovery.txt). Includes fixed recovery choice, caps, invalid selector, both private owner choices with zero Hope, no RNG, single-unit inventory settlement and restart replay.
- Suites overlap; these counts are not cumulative acceptance. Deterministic and mocked runtime evidence only; no live Discord, deployment, campaign save changes or mixed commit.

## Outstanding scope / next work

Continue P0-02-M.04. Remaining dynamic Armor/equipment effects require qualification at all relevant resource and action triggers (for example, Painful Armor must mark Stress whenever an Armor Slot is marked, not merely on a subset of incoming attacks). Passive trait relics require canonical baseline reconciliation so imported sheet bonuses are not counted twice. Additional loot, awards, purchases and conditional consumables remain open. Reuse canonical inventory, native resource plans, existing gold wallet and owner-private receipt families; do not invent prices, durations or eligibility. Ammunition tracking remains excluded under Modern Equipment. Full comparative qualification remains open. No changes to other package closure states.
