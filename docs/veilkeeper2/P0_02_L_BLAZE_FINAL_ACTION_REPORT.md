# P0-02-L — Blaze of Glory final action (2026-12-01)

## Scope

Daggerheart SRD Blaze of Glory: the character takes one final action, which automatically critically succeeds, and then dies. The native Blaze lifecycle (`rules/blaze-of-glory.js`: autonomous AI-GM adjudication, approval, saved Critical, terminal completion) already existed but had no runtime caller. This package connects it to ordinary play. No human GM approval (owner clarification 2026-11-14).

## Behavior

- After the owner chooses Blaze, the death workflow reply now says: describe your final action; it automatically critically succeeds, then the character crosses through the veil.
- While the character's death state is `blaze_pending`, the owner's next private declaration offers exactly one native intent option, `blaze.final_action`. The AI-GM intent adjudication selects `resolve` only for one concrete final action; questions, OOC and speech are `none`; several actions or an outcome that is not this character's action are `unresolved`. A `roll` decision is rejected: Blaze never rolls.
- On `resolve`, `native-blaze-final-action.js` runs the existing lifecycle with readers derived only from the owner's own declaration source: an ordinary final action record, a final-action plan, the autonomous AI-GM approval, the saved automatic Critical (`srd_blaze_of_glory`), the resolved action and terminal completion. The PC's life becomes `dead`. Replay returns the saved completion; no second Critical or death.
- The narration receives a `blaze_final_action` receipt (critical success, then death) that it may cite as a mechanical result. A dead owner can read back only their own completed Blaze receipt from that exact source.
- The final action is fiction-only: no native PC-to-NPC damage family exists, so no NPC effect is claimed. PvP final actions are not offered (consent remains with P0-02-M).

## Evidence

- Deterministic (real scene, source and action stores): `r3-native-blaze-final-action.test.mjs` 3/3 — lifecycle to death with AI-GM approval and Critical, replay; no final action without a pending Blaze; the no-roll path offers only the Blaze option, commits once and returns a citable receipt. Related suites (no-roll authority, death decisions, death outcome store, intent adjudication, concurrent intentions, owner roll plans) pass.
- Actual model (ChatGPT `gpt-6.2-sol`, `blaze-intent-quality.mjs`): 4/4 after one prompt fix — concrete final action committed once; question and OOC `none`; several actions `unresolved`. Before the fix the concrete action was `none`, because the intent prompt named only movement and condition recovery.

## Limits

- Blaze deaths reached through group reactions (not `incoming-death:` requests) are not wired.
- The final action applies no NPC damage; that needs a PC attack family (P0-02-M).
