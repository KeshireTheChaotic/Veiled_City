# P0-02-M.04 shared integration checkpoint — 2026-12-04

## Scope and architecture

- .607/.608: the existing native paid trait and limited-use activation paths now compose. Persuasive and Corrector Sprite demonstrate independent flat and advantage sources (SRD pp. 53, 60, 76). Retain the single-paid-pre-roll guard; the existing transaction binds and spends both independent receipts before entropy. Exact NPC/peer option discovery exposes the composition only where qualified. No new named-feature handler.
- .609: the real legacy SQLite import path preserves supplied HP, Stress, Hope, Hope capacity, Armor, gold, stored property and death-state evidence. Imported missing fields no longer receive character-creation defaults. New-character creation behavior remains distinct. Existing gold, storage, bootstrap and canonical projection validators remain authoritative.
- .609: existing verified trait, rest-duration, weapon coating/conversion and equipment permission readers now provide owner-safe active-effect evidence to canonical exports, separate from durable stats. Pending/expired/consumed effects follow their authoritative ledgers (SRD pp. 53, 80–84). An outstanding coating damage claim fails closed. Export is read-only; no use, draw, payment, expiry or fabricated source is created. Manifest references/hashes, duration and terms are evidence, not execution authority. Real imported evidence persists through the repository but bootstrap holds it pending identity and receipt reconciliation. Ordinary import creates a new actor UUID: copying active receipts to that identity would duplicate authority without a source-defined transfer rule. Do not treat this as full active-effect restoration or a portable encounter snapshot.
- .613: actual GPT-6.2-sol decline scenario qualified. Corrector Sprite used for a Dagger attack; optional Follow-Up remains private, undecided until hit; decline preserves Stress and base damage, with exact dice and original activation ancestry through restart.

## Verification

- Paid trait + independent limited odds: NPC hit/miss 2/2 and peer 1/1. First NPC run failed only on the test's attempt to read the modifier from the result instead of the bound request; corrected and both passed.
- Real SQLite import/export round trip and reviewed bootstrap: 15/15 (before manifest extension).
- Canonical actor reader, owner export, trait and real import roundtrip regression: 59/59.
- Focused active-effect evidence, pending/claimed/expired dose/coating, duration and manifest import guards: 6/6. Suites overlap; counts are not a cumulative distinct-test total.
- Actual model decline: 1/1, 11/11 checks, no runtime errors; 4 provider calls totaling 12.954 s, test 54.261 s. Artifact: .reports/equipment-decline-chatgpt-2026-12-05T00-38-24-662Z/result.json. Synthetic dice fixture is deterministic; model is not mocked.
- Scoped git diff --check passed, CRLF warnings only.

## Open boundaries

.607/.608 remain In progress: broader source combinations, compound ordering, affordability, group/Armor triggers and delivery contexts. .609 remains In progress: actual identity-bound restoration/reconciliation of imported active evidence, other historical contexts and incomplete in-flight action state. .612 remains Open: source coverage is not complete. .613 remains In progress: additional failure and source-context actual-model qualification. Preserve concurrent weapon/Armor work; no mixed commit or deployment.

## Relevant files

bot/src/v2/rules/pc-attack.js; bot/src/v2/native-no-roll-authority.js; bot/src/frameworks/persistence/database.js; bot/src/v2/pc-bootstrap-source.js; bot/src/v2/rules/trait-consumable-bonuses.js; bot/src/v2/rules/weapon-consumable-damage.js; bot/src/v2/rules/action-store.js; bot/src/v2/canonical-actor-readers.js; bot/src/v2/character-export-formats.js; focused tests and bot/scripts/veilkeeper2/native-equipment-decline-quality.mjs.
