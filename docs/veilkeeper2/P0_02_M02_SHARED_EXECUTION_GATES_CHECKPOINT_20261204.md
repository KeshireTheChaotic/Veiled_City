# P0-02-M.02 shared execution gates checkpoint — 2026-12-04

Scope: .96–.100. No new weapon-specific executor; no invented rule or changed House Rule.

## Implemented and verified

- .96: `compileWeaponThrow` uses exact printed catalog features together with serialized declarations. Omitting feature text cannot change native throw qualification. SRD pp. 55–69; Veiled City `MODERN_EQUIPMENT.md` (Reloading excluded; Concealable is a search effect, not a throw restriction). Three deterministic cases include comparison across all 326 profiles. Existing ordinary/special/Ricochet throw cases passed in the earlier six-case focused run.
- .97: Destructive and Disturbing (SRD pp. 63–65) and Eruptive (p. 60) share `qualifyNpcAreaCohort` and the existing positional and declared-ally proof readers. Include peer candidates before filtering; if an in-range PC is not a verified ally, hold before dice until affected-owner authority exists. Bind ally evidence to the qualification hash. Do not treat attendance as hostility or ally declarations as consent; no mechanical changes to other owners. Deterministic test covers both gate errors, allied and out-of-range peers, missing proof and changed evidence.

## Acceptance remaining

- .96: complete attachment/acquisition/equipped execution reconciliation. Catalog equip qualification alone is not feature closure.
- .97: native mixed and peer multi-target settlement with per-owner defenses/death and no PvP gains. The new cohort gate prevents omission; it does not settle collateral on PCs.
- .98: independent optional post-hit election using existing private review/paid success machinery; preauthorization is not equivalent.
- .99: existing pre-roll interruption and owner death routes do not authorize deferred GM post-roll continuation after lethal Fear; need fresh world scope and binding to the terminal death outcome and original action receipt. Preserve stale-state rejection and do not auto-resolve.
- .100: comparative end-to-end and actual-model qualification remain; live Discord deferred by owner. No live deployment.

Validation: focused final four tests passed (326-profile parity, missing feature gate, Reloading exclusion, shared area cohort); earlier throw-focused 6/6 passed before the area change. Broader test processes did not finish and were terminated; no broad pass claimed. Syntax/diff checks passed for touched source/test. Shared status remains 4/9 closed, five partial. No mixed commit; preserve concurrent changes.
