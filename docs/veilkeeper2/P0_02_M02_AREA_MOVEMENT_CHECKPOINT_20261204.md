# P0-02-M.02 Startling / area movement checkpoint (2026-12-04)

## Scope
SRD pp. 50-51, 66-69, 92: all four Whip profiles, standalone voluntary mark 1 Stress, force adversaries at Melee back to Close, no attack or roll. Reconciled older m02/startling branch against current source catalog, owner no-roll authorization, shared positional/ally discovery, forced-movement preview and range-head writer, resource planner and immutable action journal. No new resource, roll family, or table.

Area settlement is atomic, binds complete tracked pairs, keeps one destination per pair, validates current scope and source, and respects pending owner actions. Proven allies excluded; hostile peers included without changing their resources or requiring PvP consent. Existing Predatory Grace and Rooted prevention used; contextual per-mover GM findings reuse existing ground/route semantics. Context and exact pair hashes are bound before payment. Owner-facing receipt includes only observed movement captured before settlement; never exposes private cohort or hidden actor identifiers.

## Evidence
- .reports/p0-02-m02-area-movement-stable-publication.txt: 6/6 final focused tests, four exact sources, paid no-roll multi-NPC atomicity, incomplete geometry rejection, insufficient Stress, conversational publication, restart, Predatory Grace and mixed NPC/peer/ally/Rooted scenarios.
- .reports/p0-02-m02-area-movement-regression.txt: 4/4 existing forced-movement, shared area cohort and all-catalog acquisition/throw parity.
- Earlier root fixture failed because the test legacy identity schema omitted name. Existing complete worldScopeReader fixture fixed it; production validation was not relaxed.
- Earlier mixed fixture used a PC-to-PC pair in initial NPC-relative initialization; corrected using existing encounter extension, not a changed rule.

## Remaining
.83 partial: hidden non-anchor pair geometry needs a private GM adjudication path instead of owner-entitled contact labels. Currently fails closed before Stress. Mixed peer range mutation qualified at native boundary; private affected-owner outcome delivery not yet qualified. Keep newly acquired Startling profiles held pending these integration gates. Actual-model/live Discord not run. New test intent-to-add; no mixed commit. Existing .97 group and .100 actual-model gates still partial.
