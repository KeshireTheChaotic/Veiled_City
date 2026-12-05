# P0-02-M.02.98 independent post-hit payment checkpoint — 2026-12-04

Existing native candidates: private owner roll reviews (Rebounding, Otherworldly, Lifestealing), conditional success payment, weapon damage claim, ordinary native attack and incoming defense. Missing mechanic: a conditional payment was automatically executed after a preselected attack hit without a separate owner election.

Implemented one source-qualified optional success-cost review, persisted in the immutable plan. SRD pp. 50, 53, 62–69 (Concussive, Grappling, Entangling, Follow-Up, Charged, Draining, Greedy), p. 84 (gold); Veiled City AGENTS.md 2026-12-03 PvP override. The existing private review store and controls allow activate or decline only after successful recorded Duality dice, before claiming damage or settling the payment. On decline, remove only the qualified optional rider from the effective request. Both live and historical validation derive the same request from the plan and exact recorded choice. The ordinary attack and no-player-gain policy are preserved. Previously committed plans without the new election policy remain historical; pending older plans may require re-adjudication. No new named weapon handler.

Ordinary natural-language attack adjudication discovers one eligible optional success payment by previewing the existing source-qualified variants, requiring unchanged attack terms. It does not select among multiple variants or invent forced movement geometry. The private prompt shows the feature, resource cost and effect. Explicit paid relocation with no bundled movement is also supported.

Final focused evidence (13 distinct passing integration tests; earlier overlapping 3/3 run not counted):
- 6/6: Grappling, Follow-Up, Greedy accept and decline; wrong-owner rejection, no settlement before election, duplicate/restart replay and late opposite choice.
- 3/3: ordinary Greedy attack without explicit feature preauthorization; Draining actual Stress mark; Greedy miss.
- 2/2: Concussive acceptance and decline, including original range preservation.
- 2/2: peer Follow-Up accept and decline, preserving affected-owner defense and PvP no player gains.

Remaining: M.02.98 multiple simultaneously available options, compound review ordering (e.g. success payment plus damage-type/recovery choice, bundled movement), no-cost optional post-hit effects and affordability that becomes available only after the Duality outcome. Qualified historical/preselected compound paths were not generalized. Other peer paid variants' revised fixtures are not individually requalified in this checkpoint. M.02.97 mixed PC/NPC and multiple-PC settlement remains partial; M.02.99 deferred self-death Discord publication/terminal/collateral remain partial; M.02.100 broader comparative and actual-model qualification remains. No mixed commit or live deployment due to concurrent repository changes.
