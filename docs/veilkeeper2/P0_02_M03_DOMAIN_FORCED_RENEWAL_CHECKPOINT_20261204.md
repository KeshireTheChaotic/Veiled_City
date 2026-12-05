# P0-02-M.03 - Domain forced movement and renewed movement checkpoint (2026-12-04)

Status: OPEN. This is a partial checkpoint, not closure certification.

## Implemented and qualified
- Existing Spellcast renewal retains the immutable movement declaration, validates exact retired predecessors and atomically replaces the original request. Only the final owner-confirmed roll can move the actor. SRD pp. 48, 51. Two consecutive changed-odds renewals, restart and existing replacement regression: 4/4.
- Static Arc (Veiled City CARDS/DOMAINS/SIGNAL.md): source-pinned damaging Spellcast, d8+3 using Proficiency, one additional d6 for the existing source-qualified Signal taxonomy, mandatory Very Close relocation on success. No activation cost or per-scene limit is invented. Native feature-use entropy is scoped to the owner declaration; Jinx's original usage limit remains unchanged. SRD pp. 48, 50-51, 53, 93-94.
- Shared domain damage receipt uses the existing dice, mitigation, HP and encounter range authority. Separate immutable entropy claim precedes damage draw; exact receipt and range heads replay without another draw. Generic discovery reads the pinned forced movement descriptor rather than checking a spell name.
- Extracted the existing attack Minion candidate and selection helpers for reuse by damaging Spellcasts (SRD p. 94). Qualified additional Close Minion defeat, exclusion of a Far Minion and restart; the same successful roll and damage apply.
- Previous feature preparation, conditions and usage regression: 30/30. After shared overflow extraction: domain damage and source rule regression 8/8; additional Minion case 1/1; typed damage regression 2/2. Earlier individual Static Arc hit/miss and bonus/critical tests superseded by the combined rerun.

## Remaining acceptance (not silently transferred to another package)
- River Hound Drag Down: existing native context only; needs source-qualified successful incoming attack trigger, announced additional Fear, actual owner Strength Reaction Roll (12), water-directed GM geometry and Vulnerable until footing is regained. Reuse existing group reaction / range receipts. Do not invent a destination relative to the attacker.
- Pale Court Executioner Break the Line: existing review-only source; requires actual Stress-funded attack and successful forced movement, plus independent affected ally Stress-or-push choice. Do not replace its printed Stress cost with ordinary Fear attack costs or infer ally consent.
- Source-specific reaction movement including No Appeal remains unqualified. Static Arc's voluntary movement combined with forced geometry remains unsupported (standalone forced cast and ordinary bundled Spellcast qualified separately).
- Full default-runtime/actual-model qualification, wider regression, and live deployment not completed. No mixed-scope commit.

Architecture follows SRD pp. 48-52, 94-95 (reaction rolls, spotlight, movement/conditions, Ahuizotl Drag and Bag) and printed Veiled City adversary entries. Source-owned trigger, costs and effects must be proved before native execution; do not create parallel range or dice systems.
