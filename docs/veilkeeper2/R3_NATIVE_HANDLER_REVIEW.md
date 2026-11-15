# R3 native handler reuse review

Status: review complete; native component checks passed. R3 remains open. Production unchanged. The full rebuild remains paused; this review was separately requested.

## Delivered

Inventoried all 51 JavaScript modules under `bot/src/v2/rules` (2,862 lines), recording imports, exports and source hashes. Examined feature preparation/use/consequences, condition ancestry/expiry/odds, defensive modifiers, group outcomes/costs and native resource arithmetic. Inventory: `R3_NATIVE_HANDLER_INVENTORY.json`. The inventory is a static scope record, not proof of complete Daggerheart parity.

- `domain-feature-rules.js` owns immutable, source-hash-bound condition branches. Current compilation and historical validation share those exact branches. Unknown feature identities or changed sources hold. Jinx is currently the one implemented domain condition rule; generic execution does not imply every card is implemented.
- `feature-conditions.js` no longer embeds Jinx's identity/hash or Vulnerable effect. It validates conditions against their registered native rule, applies standard nonstacking by condition name, and captures/clears only the applicable duration family. Existing native owner/target/use/dice/metacurrency, transaction, replay and historical ancestry checks remain mandatory.
- `intrinsic-defense-difficulty.js` uses the existing closed modifier arithmetic, migrated into `native-modifier-plan.js`, and the existing source-bound `native-feature-operations.json` descriptors for HP/Exposure passives and capped aura bonuses. The parallel interval helper was removed. The shared defensive aura calculation takes native criteria for source profile, eligible profiles, reciprocal relationship, range, nonstacking bonus and source evidence. Local Mesh is rule data, not a separate NPC alliance workflow.
- Existing group-feature outcome/cost engines already use native policy descriptors and shared resource arithmetic. Retained them. Historical readers validate different persisted record families and were retained for compatibility, rather than collapsed into a permissive reader.
- Corrected two stale-target regression expectations. A card/trait-only historical read remains available; target-dependent preview/use requires current native target identity. Failed preparation leaves no action, roll request or feature-use claim.

Only four AI capabilities remain: `context_read`, `action_propose`, `state_inspect`, `knowledge_propose`. No per-feature AI tools, arbitrary state patches, inferred alliances or narrative approval workflow were added. New features using these mechanics should add source-verified definitions and tests; genuinely different mechanics need a small reusable rule family and its own native authority checks.

The reuse-first requirement is recorded in `AGENTS.md`. `R3_NATIVE_FAMILY_REUSE_MAP.md` maps remaining coverage to existing mechanic families and explicitly excludes per-content handlers and ordinary narrative wrappers.

## Verification

Final affected run: **603/603 passed**, 80 files, 437,529.3426 ms; 256 frozen inputs unchanged. The existing shared calculator/source-descriptor checks passed **3/3** in 66.5598 ms. The preceding broader run passed **732/732** across 99 files; its 19 unaffected files retain identical source dependencies (50 hashes checked), so they were not rerun. Earlier focused and intermediate results and the prior two stale-target expectation failures are preserved separately. Source, test, rule-data and log hashes are recorded in `R3_NATIVE_HANDLER_REVIEW_EVIDENCE.json`. Controlled SDK/native SQLite/dice tests do not establish live Discord or conversational model quality.

## Migration, rollback and remaining gates

No tables/columns changed and no production state was migrated. Native conditions use existing action-event storage; incoming claims persist condition context. Fresh-state restart/replay, historical active/cleared windows and preexisting claim ordering are tested. No old runtime or historical readers/tests were removed. The earlier feature-condition expiry tag existed only in uncommitted isolated tests; no production compatibility migration is claimed.

Feature-condition receipts deliberately report `allActionConsequencesCommitted: false`; actions remain `awaiting_consequence`. Full action controllers, production relationship-source reconciliation, populated adoption/rollback, remaining mechanics and live GM quality remain open. Do not deploy this component or treat it as R3 closure. Before production adoption, qualify populated databases and older-runtime behavior for the new event kinds; rollback must preserve proof/claimed entropy rather than strip events or reroll.

Next exact R3 work, after explicit full-goal resume: qualify condition post-write revocation/rollback and non-ally/contradictory contexts, then complete action consequence/controller readiness and populated migration/rollback. R4–R8 remain incomplete.
