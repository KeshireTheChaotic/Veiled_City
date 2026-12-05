# P0-02-M.04 reviewed storage and reusable activation ancestry — 2026-12-04

## Implementation and source decisions

- .611 Closed at the deterministic generic storage boundary. SRD 2.0 pp. 55, 75–84, 91: stored property keeps its exact ownership, location and item identities; wallet and inventory exchange receipts conserve amounts, enforce carried capacities, and survive restart. Reuse existing native world location identity resolution, wallet, inventory, owner confirmation and atomic action events. A unique old label can migrate through a verified alias; two conflicting heads or ambiguous locations are held, never guessed or merged.
- .609 advanced, not closed. SRD pp. 55, 76, 84: populated legacy storage can now be adopted in the existing exact snapshot-reviewed bootstrap, either initially or without touching already initialized native resources. Reviewed storage baseline and source hash are immutable; repeated review cannot grant withdrawn property again. Exact source profile and location checks reject duplicate carried/stored IDs, fabricated metadata, changed sources and stale approvals. Existing owner exports show exact remaining storage; zero balances do not fall back to the historical baseline. Large GM migration previews are delivered as a private attachment, bound to the existing snapshot hash. This is administrative migration only, not human approval of gameplay.
- SRD pp. 52–53, 75–76: reuse the existing owned-item profiles and limited-equipment ledger for stack ancestry. Spent uses stay with retained units first, then move excess with split units; total use capacity and spent claims are conserved. Qualified passive, mundane and consumable stacks can also split. No new rest, activation, resource or effect is invented. Imported limited-use stacks lacking historical claims cannot activate or split until a completed applicable rest establishes a verified refresh; interrupted rests do not suffice. Whole-item movement preserves identity.
- Unqualified stateful item splits, ambiguous legacy locations or conflicting receipts remain explicitly held; individual unsupported effect/attachment and historical activation parity belong to .607–.609/.612. No automatic repair, speculative reset, or general transfer of unsupported effects.
- Source page comments added to storage baseline, bootstrap, inventory, wallet and activation ancestry implementation. No new per-item native action family or approval command.

## Verification

- Final combined inventory exchange, gold transfer, gold transmutation, reviewed PC bootstrap, reusable storage ancestry, legacy storage location, limited equipment, GM command and character export regression: 54/54 passed, exit 0 (77.28 s).
- After private migration-preview attachment refinement, GM command suite: 18/18 passed, exit 0, including large manifest exact content and no channel publication.
- Earlier integration run 19/20: one malformed import error-message mismatch; corrected and final combined regression passed. Earlier focused suites overlap and are not additive.
- Scoped git diff --check reported no whitespace errors (line-ending warnings only).
- Deterministic fixtures only; no live campaign mutation, Discord deployment or actual-model qualification.

## Remaining shared acceptance

- .607 full composition/stacking of printed effects, optional attack riders and Armor-mark/Hope costs.
- .608 all printed owner controls and exact effect ancestry.
- .609 remaining historical import/export effect/attachment/activation reconciliation beyond supported storage migration.
- .612 full source coverage and legacy mechanical parity; .613 actual-model conversational qualification.
- Parent M.04 remains Open. Concurrent worktree changes preserved; no mixed commit.
