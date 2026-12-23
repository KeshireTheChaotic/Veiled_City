# P0-02-M peer combat checkpoint (2026-12-04)

## Source and reuse audit

- SRD 2.0 pp. 51-52, 92: explicit range and directional contact adjudication reuse native encounter and targeting stores. A world frame can initialize an explicitly positioned PC-only encounter; PC contacts are distinct from existing NPC-only target discovery. Attendance, ownership, source and range revisions are checked. Co-presence does not grant sight, nor does sight imply reciprocal sight.
- SRD pp. 47-50, 55-69, 92: PC weapon attacks reuse the existing equipped-weapon compiler, Action Roll plan, exact owner dice claim, Proficiency and critical damage, source-qualified weapon riders, and attack receipts. Difficulty is the target's canonical Evasion. Full Stress and qualified Vulnerable conditions use the existing advantage rule.
- Veiled City AGENTS.md (2026-12-03 PvP override), docs/AGENCY_PRESERVING_SPEC.md: no bilateral consent requirement. The native plan identifies a peer attack and suppresses Hope, critical Stress clearance, and successful attack recovery. The GM still earns Fear and compulsory costs apply. No new game rule or alternate damage engine.
- SRD pp. 50, 53, 72, 92: the exact saved peer hit feeds existing incoming damage arithmetic, owner Armor choice and final-HP eligibility. No GM d20 or Fear spend is invented. The affected owner's component source, exact damage result, actor life/sheet revision and owner identity bind settlement. Pending defense blocks new owner roll and movement; the attacking PC's GM consequence cannot bypass unresolved damage. Historical replay does not spend Armor or mark HP twice.
- Native narration identifies pending defender settlement without claiming another PC's HP or choices.

## Qualification

- Initial encounter/targeting/action settlement/source damage regression: 75/75 (`.reports/p0-02-m-peer-foundation-regression.txt`).
- Peer hit integrated fixed-dice test: 1/1, four cases covering Hope, Fear, Critical and miss, no Hope/Stress recovery, defender Armor, lethal eligibility, restart/replay, wrong-owner choice refusal, pending movement/GM continuation guards (`.reports/p0-02-m-peer-hit-guards.txt`). This is an authenticated native test fixture, not live Discord delivery.
- Source damage suite requalified 15/15 (`.reports/p0-02-m-source-regression-only.txt`) after concurrent NPC target-binding change: synthetic NPC now provides controlRevision, avoiding undefined serialized fields. No damage arithmetic or validation relaxed.
- Scoped diff check clean. Full worktree has unrelated concurrent edits; no mixed commit.

## Remaining boundaries

The peer settlement core is **not** exposed as a completed default conversational route. The native encounter director still requires NPCs; PC-only encounter adjudication and mixed encounter PC pair-range additions need the existing GM director composed with this authority. Existing incoming defense transport is explicitly Fear/NPC-bound; reuse its private prompt/readback and decision journal with the peer hit rather than fabricate Fear or NPC rolls. Opposed non-attack actions require target reaction ingress under SRD p. 92, also with no player gains. Remaining unsupported target riders, dynamic defenses, combined movement and multi-target peer attacks are held, not approximated. Cross-action arbitration, audience and comparative parity need broader qualification. No campaign state changed, no live Discord test, no ammunition mechanics.

M.01 closed; M.02-M.08 remain open.
