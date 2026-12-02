# P0-02-M.04 native weapon swap settlement

The native action store can now preview and settle a swap between an owned active weapon and an owned inventory weapon. It uses the existing PC life table for voluntary Stress and stores the equipment receipt and inventory revision in the same transaction. The rules check structured weapon terms, unique item identity, active slots, hands, tier, available Stress and current private ownership. The commit requires the exact component decision and matching offered terms. Calm costs no Stress. Pressure costs one Stress. The trusted opportunity reader supplies the current pressure state.

Canonical weapon reads and character exports project the settled inventory, preserving the imported sheet and marked Armor. Restart replay returns the existing receipt. Stale terms, excess burden and revoked authorization hold the swap. The revocation regression checks that inventory and Stress roll back together and that an exact retry can settle.

The canonical actor suite passed 13/13, the generic runtime composition suite passed 5/5 and the attack and mitigation compatibility run passed 11/11. These are deterministic fixtures using the real native action and scene stores with controlled opportunity and choice readers. The previous owner-action compatibility run finished 55/55 on `14d5285f`, before this inventory change. See `P0_02_M04_WEAPON_SWAP_EVIDENCE.json` and the [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/).

No schema migration is needed to open older stores. Existing imported sheets without a native equipment receipt project unchanged. Native swaps require structured weapons with stable item IDs, weapon slots, hands and tiers. If the imported inventory changes after a swap, the projection holds for reconciliation. The older runtime does not understand the inventory overlay. Retain the new reader or restore a verified snapshot before the first native swap if downgrading. Populated rollback has not been rehearsed.

## Contextual owner control

The default native Discord turn now discovers eligible swaps through `context_read`. The GM uses `action_propose` to offer a swap from the current owner declaration and judge whether it is calm or pressured. The published turn must contain the exact offer receipt before the runtime can deliver the private confirmation. The interaction rechecks the original source, current scene, exact live button and audience before it uses the existing component-source and interaction receipt stores. The action store owns the swap and any Stress cost.

The end-to-end fixture and five composition regressions passed. The fixture exercises discovery, confirmation, no effect before the click, wrong owner, altered button, exact replay after restart and a second click with a different interaction ID. Discord and model responses are controlled fixtures. An uncertain send is held without resending. A failed processing receipt remains available for investigation. There is no equipment-specific recovery command.

M.04 remains open for weapon disposition and retrieval, Armor swaps, consumables, loot and currency exchange. Structured weapon terms are still required for swap offers. See `P0_02_M04_PRIVATE_WEAPON_SWAP_EVIDENCE.json` for runtime source and test hashes.
