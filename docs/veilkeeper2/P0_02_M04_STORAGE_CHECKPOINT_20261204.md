# P0-02-M.04.611 — Off-character storage checkpoint (2026-12-04)

## Delivered
- SRD pp. 55, 76 (Infinite Bag example), 80, 84, 91: extend existing owner-private GM-authorized inventory exchange and native wallet. Deposit and withdraw gold at a named established accessible location; no new denomination, merchant replenishment, universal storage capacity or automatic access. Stored and carried gold settle atomically, exact balance and receipt ancestry enforced. The 199-handful carried cap is unchanged.
- Generic inventory storage moves exact items out of carried inventory and back, retaining whole-item identity, marked Armor slots and carried limits. Ordinary consumables can split; reusable stacks with potentially outstanding item-scoped use history are held for reconciliation, not prohibited by a new game rule. No new item-specific handler. Existing relic projection, private confirmation and wallet/inventory action-event transaction remain authoritative.
- Private action context supplies current stored item IDs, locations, quantities and stored gold. The location label is normalized case-insensitively; actual accessibility is GM-adjudicated. A stable canonical location entity reference and export/import reconciliation remain to be implemented/qualified.

## Validation
- Combined inventory exchange, gold transfer and transmutation: 11/11 passing, process exit 0 (55.76 seconds). Includes owner confirmation, restart, replay, exact item transfer, consumable split, carried-capacity rejection, marked Armor and gold conservation. Earlier 10/10 run covered gold before item integration; overlapping evidence, not additional acceptance.
- Exact storage input schema tightened afterward; focused storage planners 2/2 passing. Full combined suite not rerun after this narrow schema validation change.
- Priority accounting --write and read-only verification: zero drift. M.04.611 is In progress, not closed. At checkpoint: 114/346 applicable M.04 gates closed, 97 partial, 135 open, 1 excluded; shared gates 6 closed / 4 partial / 3 open. Concurrent work accounts for other changes to these counts.

## Remaining
- Canonical location identity/availability, shared world inventory and finite reward/merchant provenance (.610); reusable-stack split and import/export reconciliation (.609/.611); shared composition and actual-model qualification remain. No universal prices/stock or invented rule. Parent M.04 remains Open. Mixed concurrent worktree: no mixed commit or deployment.
