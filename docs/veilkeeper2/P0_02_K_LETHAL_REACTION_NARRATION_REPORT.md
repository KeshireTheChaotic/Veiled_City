# P0-02-K — Lethal reaction narration (2026-12-01)

## Scope and split

P0-02-K covered three things. This report closes the first; the other two move with rationale:

1. **Lethal reaction narration** — done here.
2. **Shared/public reaction depiction with independently established perception** — moved to new package P0-02-N. There is no native record that one PC perceives another (targeting is PC-to-NPC only), so a shared depiction would assume perception. It needs that record first.
3. **Wider reaction/attack/defense/feature coverage** — folded into P0-02-M (remaining rule families), which already holds the open-ended rule inventory.

## Behavior

- A group reaction that marks the character's last Hit Point is now narrated once, privately to that owner, when it lands and before the death controls. The narration shows the character brought to the brink and is told never to decide whether they die, survive or fall unconscious: the death move stays the owner's choice.
- Death-move outcomes are not narrated immediately. The source registry deliberately refuses to re-issue a decision source after the character's state changes, so no pre-resolution source can start a later turn; the conversational GM describes the aftermath on the owner's next turn from the recorded death state.
- Reaction narration can now cite exactly its committed effects (condition applied, HP marked) as mechanical results, the same fix as post-roll narration in 80062109. Citable references are opaque hashes; internal reaction IDs never enter model context (caught by an existing privacy test).

## Evidence

Deterministic (mocked inference; not behavioral evidence): new `r3-group-reaction-trigger.test.mjs` case — narration happens once before the death review, carries `deathChoicePending`, cites the HP-mark receipt and publishes without repair; no second narration after Risk It All and allocation. The group reaction trigger suite passes (33/33), including the existing privacy, recovery and death-control cases; one older case was updated to answer the NPC spotlight call added by P1-02-D.

## Limits

No immediate death-outcome prose (see above). Shared depiction is P0-02-N.
