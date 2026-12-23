# P0-02-M temporary weapon conditions and Reinforced Armor ? 2026-12-04

## Source and reuse audit

- SRD 2.0 pp. 52, 62, 65: Freezing (Rime Scepter) imposes temporary Restrained when the attack causes at least two HP marks; Venomous (Adder's Fang) imposes temporary Vulnerable on Major or greater damage. Added source descriptors to the existing weapon damage-rule table, not separate weapon executors. Shared trigger arithmetic reads the actual damage outcome, including mitigation; only surviving targets receive persistent conditions. The existing NPC condition window now validates exact attack/settlement ancestry alongside existing domain-feature ancestry. Already-active conditions do not stack or refresh. Existing Vulnerable odds and Restrained movement checks consume the same native condition window.
- SRD 2.0 pp. 48?49, 52, 86?87: an adversary can remove a temporary condition as its spotlight action without a roll. The independent out-of-roll GM spotlight option spends one Fear and uses the existing native spotlight count, private option adjudication and notice journal. The exact condition-clear receipt binds source, actor, condition and Fear debit, with cold replay. No separate named recovery feature or player control is introduced. Free removal on an already-authorized GM spotlight after a Fear/failure roll is not yet composed; PC temporary condition delivery is not included.
- SRD 2.0 p. 73: Reinforced (Irontree Breastplate Armor) adds +2 to both damage thresholds when the final Armor Slot is marked, until at least one slot is cleared. The source-qualified Armor profile uses the current canonical slots and base threshold projection; existing equip, damage, rest repair and export pathways work without new timed-effect storage. The triggering hit uses pre-hit thresholds. Imported sheets with pre-applied or additional unqualified threshold modifiers are not covered by the fixture.
- M.06 audit: existing target adjudication and target discovery are restricted to independent NPCs. PC targets require a qualified private observation and defender ingress. The existing incoming NPC route must not be substituted for PC attack dice or charged GM Fear. No PvP runtime was added.

## Validation

- Source damage suite: 15/15, including generic temporary condition trigger tests.
- `.reports/p0-02-m-temp-condition-regression.txt`: 38/38 condition, NPC spotlight, expiry, non-stacking, condition window and response-schema regressions.
- `.reports/p0-02-m-temporary-condition-final.txt`: 1/1 integration case exercising both weapon profiles, non-stacking, attack modifiers, movement restrictions, stale/unauthorized rejection, one Fear and cold replay.
- `.reports/p0-02-m-condition-spotlight-runtime.txt`: 1/1 default root controlled-provider case, with private notice, no dice or movement and no duplicate expense or notice on restart. Initial fixture used a nonpackaged adversary unavailable to the default root catalog; corrected to a packaged adversary.
- `.reports/p0-02-m-reinforced-armor.txt`: 22/22 canonical actor/equipment suite, including marking last slot, threshold projection, restart export and short-rest repair. Corrected initial expected repair arithmetic to d4 + tier.
- Deterministic and mocked transport qualification only. No new actual-model or live Discord test, deployment, production save mutation or ammunition tracking.

## Scope

M.01 remains closed; M.02?M.08 remain open. Next work includes other weapon riders, forced movement, dynamic equipment/economy, rolled projects and atomic advancement, ordinary PC-to-PC targeting/defense/settlement, wider reactions/adversary features, and comparative fixed-RNG parity. Preserve the previous checkpoint's deferred lethal Fear continuation. No mixed commit: overlapping concurrent worktree edits remain intact.
