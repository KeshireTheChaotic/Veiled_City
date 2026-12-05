# P0-02-M: paid recall and static Armor checkpoint (2026-12-03)

## Reuse and source scope

- M.05: SRD 2.0 p. 8 (domain loadout, vault and Recall Cost); p. 52 (free rest loadout). Shared domain-loadout receipt and existing private equipment selection/confirmation and Stress settlement now support paid recall. A full loadout requires explicit selection of an owned active card to vault. Zero printed cost is legal, and recall does not authorize the card's effect. Ownership, level, current domain, stress and source evidence remain checked.
- The packaged SRD metadata contains 210 unique printed cards, 21 for each of ten domains, with page and source hash. The extraction uses actual printed domain, not filename, because several local source pages straddle domains. The native catalog also reads the current Veiled City domain card catalog. This metadata does not implement all card effects, and does not depend on the local untracked SRD transcription at runtime.
- M.04/M.07: SRD 2.0 p. 73 Warded (Elundrian Chain Armor), Physical (Bladefare Armor), Magic (Monett's Cloak); p. 74 Fortified. Shared static Armor profile qualification, standard attack context, saved incoming terms, owner Armor selection, mitigation/threshold calculation and durable settlement. Warded reduces magic damage by Armor Score even when all slots are marked. Typed restrictions prevent incompatible slot spending; no new defense engine. Baseline Fortified and ordinary defense semantics retained.

## Evidence

- Local recall/rest/catalog/source/equipment/parity suite: 81/81 (including three paid recall cases and one 210-card metadata test). Corrected an existing source-change assertion to accept the earlier fail-closed explicit Spellcast source rejection; no validation gate weakened.
- Local incoming damage, damage store, standard attack candidate, Fear reservation and house-rule regression: 23/23, including three new static Armor calculation/proof cases and a native flat-mitigation settlement/replay case.
- No live Discord execution. The new offer and defense prompt composition is not independently end-to-end qualified on Discord. No live saves modified. Worktree contains overlapping earlier and concurrent changes; no mixed commit or push.

## Remaining

M.01 stays closed; M.02-M.08 remain open. M.05 still requires rest refresh and expiry, interruption adjudication, changing roster, rolled project progress, advancement, full-marked-HP standing eligibility, and source-specific special loadout/recall exceptions (including Attuned/Mnemonic). Further reaction, defense, equipment, economy and feature families and fixed-RNG parity remain. M.06 standard PvP without player resource gains and without bilateral consent remains to implement. P0-02-N shared reaction depiction requires independently established PC-to-PC perception.

Ammunition tracking and ammunition-based reloading remain explicitly excluded; do not restore them. User-deferred Discord testing and alpha migration/rollback are not closure blockers.
