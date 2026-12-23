# Native Armor defense checkpoint ? 2026-12-04

## Qualified reusable mechanics

- SRD 2.0 p. 73: Harrowbone Armor (Resilient); Veiled City `content/PLAYER/MODERN_EQUIPMENT.md`, Lantern Response Armor (Last-Light). Both use the same source-qualified last-slot Armor waiver. An owner-selected Armor mark reduces severity; only when marking the last slot would be necessary does the native engine draw one d6. On 6, retain the slot. Preview exposes both branches without drawing. A separately committed entropy claim binds the exact damage, owner decision and defense revision; an interrupted claim requires reconciliation, never a redraw.
- SRD 2.0 pp. 72?74: Lined, all four Brigandine Armor profiles. When receiving Minor damage, the affected owner may mark one available Stress to negate it instead of marking Armor. No compulsory Stress overflow or automatic selection. The native resource planner and incoming damage transaction settle the cost and result atomically.
- Reuse audit: existing equipped Armor profiles, native static defense qualification, incomingDamageOutcome, action-store incoming damage transaction, nativeResourcePlan, private defense prompt/choice evidence, and durable receipt/replay paths extended. No item-specific runtime controller, new command, ammunition ledger, or invented rule. NPC attack ingress is qualified; internal peer damage ingress uses the same settlement (default peer transport still outstanding).
- Private feedback reports actual Armor and Stress marks and the committed last-slot die rather than assuming the chosen button spent a slot.

## Verification (overlapping suites, not additive)

- Last-slot baseline: 23/23, `.reports/p0-02-m-last-slot-baseline.txt`.
- Last-slot focused: 3/3, `.reports/p0-02-m-last-slot-focused.txt`; both source profiles, exact baseline, branch preview, normal/last-slot branches, interrupted claim and cold replay.
- Last-slot mocked Discord: 1/1 covering both d6 outcomes, actual reply and restart, `.reports/p0-02-m-last-slot-discord.txt`.
- Peer damage regression after last-slot refactor: 1/1 covering four scenarios, `.reports/p0-02-m-last-slot-peer-regression.txt`.
- Lined focused: 2/2 including mocked private control, exhausted Armor, full Stress refusal, no double expenditure, restart, `.reports/p0-02-m-lined-focused.txt`.
- Combined Armor, incoming damage, standard attack and Fear regression: 25/25, `.reports/p0-02-m-armor-regression.txt`.

## Remaining

M.04 and M.07 advanced; M.08 has additional fixed-dice evidence, not full comparative legacy parity. M.01 remains Closed; M.02?M.08 remain Open on actual mechanics/integration gaps. Peer default conversational/defender transport, other feature families, and party advancement still outstanding. Live Discord deferred by owner. No deployment, live save mutation, or mixed commit.
