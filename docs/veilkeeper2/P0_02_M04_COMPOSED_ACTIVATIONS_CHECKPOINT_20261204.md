# P0-02-M.04.607/.608/.613 — composed equipment activations (2026-12-04)

## Source and architecture

Existing generic candidates: source-qualified equipment activation descriptors, limited-equipment-use receipt and refresh history, ordinary attack/roll term compiler, native private owner roll and post-hit cost review. Missing mechanics were (1) odds-only activation rejected independent successful-hit effects and (2) one limited-use receipt could contain only one activation.

- SRD pp. 53, 64–69, 76: independent ordinary advantage and successful-hit payment can compose. The owner explicitly activates the source before dice; the existing separate success-cost review accepts/declines only the hit rider after a successful roll. The original activation receipt binds the original request, not the effective request with a declined rider removed. Misses spend the selected activation but not a hit cost. Veiled City AGENTS.md 2026-12-03 PvP override remains enforced.
- SRD pp. 53, 76: Airblade Charm (limited reach) and Corrector Sprite (limited advantage) illustrate independent effect dimensions. The existing limited-use receipt accepts distinct sources together, preserving each actual refresh epoch and spent count. The legacy singleton receipt remains readable; exact grouped claims are atomic, cannot duplicate sources, and do not produce multiple advantage dice. Existing range proof and owner roll notice bind the combined attack, with one use of each on a miss as well as on a hit.
- Native intent discovery includes the combined option only for eligible actual reach/odds sources. Existing options, action plan, transport and roll settlement are reused; no named equipment-specific handler or extra game rule. Code comments cite the printed sources.

## Deterministic evidence

- Four peer-owner natural-language integration cases passed: Corrector Sprite with Follow-Up accept/decline, Greedy and Draining. 4/4, 142.86 s; tested the initial independent-hit implementation before grouped receipt extension.
- Initial NPC regression: 1/3 passed; two assertions expected the legacy fixture Dagger's +2 rather than the actual catalog Dagger's +1. Corrected assertions to use the printed modifier.
- Final focused regression: 6/6, 111.18 s: NPC hit cost accept, decline and miss; combined range and odds hit/miss with restart/replay; grouped ledger duplicate/stale refusal and independent use counts.
- Existing limited equipment and storage ancestry: 5/5 passed after grouped receipt change, before final ledger counter validation. No claim of complete suite parity.

## Actual model evidence

- .613 advanced from Open to In progress: actual GPT-6.2-sol, medium reasoning, Codex CLI OAuth, synthetic Discord transport and fixed dice. `.reports/equipment-composition-chatgpt-2026-12-04T23-36-15-089Z/result.json`; 1/1 test, 8/8 integrity checks, 5 real calls (3.002, 1.141, 1.853, 1.264, 4.643 s; total 11.903 s inference, 48.93 s test process). Source hashes, inputs, outputs, timings and usage preserved; no credentials recorded.
- Model chose the exact combined mode from the declared attack, did not draw before owner choice, delivered private notice, spent each source once, rolled one advantage die and committed the printed damage. No runtime errors/private identity leakage; post-roll defeat narration linked the committed NPC defeat receipt. Scope is one positive combined-activation case, not complete conversational qualification.

## Remaining

.607/.608 remain partial: broader compound post-roll review ordering, multiple simultaneous paid riders, affordability enabled by the roll itself, mixed/group attacks and unqualified resource/Armor triggers. Grouped attack activations currently qualify one range and one odds source on a single target; other combinations remain held until their exact independent authority and geometry are qualified. .609 historical attachment/effect import reconciliation unchanged. .612 full source parity remains open; .613 needs coverage of remaining content and non-action/decline/failure contexts. No live deployment or campaign mutations, and no mixed commit in concurrent worktree.
