# P0-02-M ? Native rest, project and ammunition checkpoint (2026-12-03)

> **Superseded ammunition scope:** Owner subsequently requested removal of ammunition tracking. The Six Shot implementation and reload workflow described below are historical only and have been removed. The downtime implementation remains current. See the resume handoff and Modern Equipment campaign override.

## Delivered

| Scope | Printed authority | Reuse and implementation |
| --- | --- | --- |
| M.02 / M.04: Six Shot | SRD 2.0 p. 197; content/PLAYER/MODERN_EQUIPMENT.md, Service Pistol | One reusable, source-qualified ammunition ledger for the Service Pistol and the four Revolver damage profiles. Native owner action draw transaction spends one token before entropy on hit or miss. Native equipment preview/confirmation commits the printed one-Stress reload, not a second pressured equipment cost. Durable receipts and per-item state survive restart; empty weapons cannot attack; character export projects actual remaining Ammo. |
| M.05: domain loadout | SRD 2.0 pp. 8, 52 | Existing party rest choices and settlement now accept the exact owner-selected owned-card names (maximum five). Changes apply for free at rest start, including interrupted rests. Canonical projection reads the receipt-backed card flags; no new cards granted. |
| M.05: automatic Work on a Project | SRD 2.0 pp. 52, 91; content/ENGINE/DAGGERHEART_MULTIPLAYER_CORE.md, Downtime and projects | Reuse the rest move budget, nativeResourcePlan, existing private owner confirmation and rest transaction. GM-assigned starting countdown and automatic progress are bound to the choice; one automatic tick per selected move. No progress on interrupted long/short rest. Persistent private project records stop at zero. Completion is not an invented world fact or automatic material award. |

Reuse audit: searched the existing native feature, weapon, resource, rest, countdown, domain and advancement implementations. The existing trait/weapon cost and equipment confirmation pathways already provided payment and authority. No ammunition state or generic personal project countdown existed in the rebuild. Existing retained environment countdown authority is tied to environment effects, and must not be repurposed as authority over a personal downtime project. Reused its underlying resource arithmetic, not its specialized mutation. Existing native domain feature usage is per target/scene and does not support all per-rest usages. Retained advancement calculator exists but still needs source-bound catalog and native party settlement.

Implementation decisions: per-item Ammo accounts are tied to owned item identity and printed profile; new item begins with six tokens unless a valid imported token count exists. Rest loadout permits up to five cards based on SRD p. 8's explicit free-rest-swap maximum. Automatic project progress is implemented only where the GM adjudicates automatic advancement. Rolled project progress remains open. Six Shot throwing is held rather than treating a thrown firearm as firing it. Owner-private reload control requires the equipped item and the existing equipment opportunity; no extra resource cost. Private offer delivery rechecks audience before claiming/sending. Project and loadout outcomes are included only in the owning player's rest result.

## Local validation
- `.reports/p0-02-m-loadout-project-ammunition-regression.txt`: 67/67 passed, including 17 rest cases, canonical and equipment cases, source qualification, Horde and fixed-RNG checks.
- Focused Six Shot integration: 3/3 passed (miss, last Ammo hit, exact reload). The two attack cases exercise mocked in-process native owner dice/interaction fixtures; the reload is also covered in the 67-case regression. Do not add overlapping suite counts. No actual Discord execution testing or deployment.
- Added direct ledger checks for all four printed Revolver tiers, separate items, owner mismatch, empty pool, exact pre-draw receipt, transaction rollback and duplicate claims.
- Existing source and owner confirmations fail closed. No new unrestricted model mutation or named executor.

## Status
M.01 remains closed; M.02-M.08 remain open on actual implementation/parity gaps, not deferred alpha migration/rollback or Discord execution gates.

- M.02: Six Shot qualified; Scattershot, Otherworldly, Hooked, Consecrated and other outstanding printed weapon features remain.
- M.03: other movement/action combinations and forced movement remain.
- M.04: reload qualified; remaining dynamic equipment, item effects, awards, loot and purchases.
- M.05: automatic project countdown and free rest loadout qualified. Rolled project progress, paid recall outside rest, effect expiry and rest refresh, later interruptions, changing roster history, advancement and standing full-marked HP eligibility remain.
- M.06: preserve current revised standard PvP policy from docs/AGENCY_PRESERVING_SPEC.md and PRIORITY_WORK_PACKAGES.md: no bilateral agreement, no player resource gain from hostile PC-to-PC resolution, normal owner decisions/costs/defenses/damage/death. Native execution remains open; do not resurrect superseded legacy bilateral consent.
- M.07: remaining source-qualified adversary/environment, defense, reaction, and domain effect execution.
- M.08: broad native-vs-retained mechanical parity remains; existing fixed-RNG regression passed, not a claim of complete parity.

Changes remain local in rebuild/veilkeeper2-audience-first. Existing overlapping source audit, content reconciliation and revised PvP edits preserved. No mixed commit, push, production or live save mutation.
