# P0-02-M.05 party advancement checkpoint ? 2026-12-04

## Source and reuse
- Daggerheart SRD 2.0 pp. 8, 50, 53?54, 72?74; Veiled City CARDS/DOMAIN_ACCESS.md and ENGINE/MULTIPLAYER_GM_RULES.md.
- Reused the existing generic advancement calculator, source-pinned domain catalog, loadout projection, SQLite resource transaction, canonical character readers, private audience delivery, component evidence and native proposal dispatcher.
- New party advancement receipt applies ordinary advancement selections atomically after all current owners confirm. Tier achievements, slots, trait and Experience changes, HP/Stress maxima, Evasion, Proficiency, threshold recalculation, card acquisition and exchange are source-qualified. No arbitrary patches, free recall of previously vaulted cards, or extra RNG.
- Default conversational milestone and selection offers use the same settlement. Invitation is per owner and does not expose the initiating owner's private milestone explanation. Every selection and invitation must have delivery evidence, revalidated before final settlement.
- Permanent sheet overlay precedes equipment and transient effects; imported rows remain read-only. Campaign party lookup selects active/guest records; settlement excludes verified native dead characters.
- No new subclass/multiclass grant is executed without qualification of the complete printed feature grants.

## Evidence
- Focused party advancement runtime and store: 4/4 (p0-02-m-party-advancement-runtime.txt).
- Combined advancement/rest/equipment/consumable/canonical/repository regression: 60/61 initially, with outdated Banded Armor exclusion in existing Armor test. Banded Armor already supported by prior Bulky implementation; corrected expectation, not rule behavior.
- Requalification: 9/9 (p0-02-m-party-advancement-requalification.txt), including corrected Armor test, milestone privacy, and campaign party query.
- git diff --check clean (ignoring line-ending conversion warnings).
- No live campaign save modification, live Discord execution, deployment, or mixed commit.

## Remaining M.05
- Subclass specialization/mastery and multiclass grants need complete source-qualified feature acquisition semantics.
- Full party advancement currently requires all active/guest living owners available in the same quiet scene at the same level. Absent/split-party advancement needs qualification.
- Rolled project progress (automatic progress is already implemented), later rest interruption adjudication, remaining refresh/effect expiry/recall exceptions, and standing full-marked HP eligibility remain open.
- M.01 closed; M.02?M.08 remain open. Ammunition excluded per owner instruction; no bilateral PvP consent or player gains. Live Discord validation deferred by owner, not itself an implementation blocker.
