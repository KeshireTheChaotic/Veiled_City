# P0-02-M.04 narrative consumable permissions (2026-12-04)

## Reuse and rule boundary
Existing narrative-equipment-use and equipment.offer_use already implement private owner confirmation, independently authenticated GM framing, exact carried quantity/cap, atomic inventory settlement, replay and owner-scoped use history. Reused that controller and source-checked inventory catalog; no separate item handlers, schema or public action kinds. Printed SRD pp. 80-84 profiles are explicitly source-marked. SRD p. 52 effective-rest receipt expires rest permissions for actual participants only; scene-limited effects bind scene authority revision (not attendance changes, reopened IDs or wall time). SRD pp. 49,53,80 Morphing Clay uses the existing nativeResourcePlan and Hope table for a one-Hope payment atomically with inventory consumption, after owner confirmation. No discovery, target, damage, condition, automatic move, or consent follows from a use receipt.

## Acceptance
Closed .311, .315, .345, .365, .366, .377, .406, .408: source-specific self-permissions, owner confirmation, rest/scene duration and owner-private inference context. Remaining 21 listed profiles have qualified consumption/use history only; actual fictional outcome, target, effect publication and any clock/long-rest duration remain open. Replication Parchment remains partial: it must become mundane paper and preserve legitimate copied content; no destructive substitute was added. Current scene read must be authorized; owner context is not permission to reveal protected information. Ordinary narrative applications remain autonomous GM adjudication. Live-model/Discord testing is not claimed.

## Validation
Combined consumables, modern field gear and narrative consumables tests: 15/15 passed. New coverage includes all 29 source profiles, quantity caps, wrong owner scope, interrupted/other-owner rests, scene epoch expiration, same-scene and cross-scene visibility, representative conversational private confirmation, atomic Hope payment and restart/replay. Existing resource settlement/field gear tests passed unchanged. Separate zero-Hope negative test recorded below after completion.

## Files and status
narrative-equipment-use.js, weapon-inventory.js, native-weapon-swap-offers.js, conversation-instructions.js, p0-02-m04-narrative-consumables.test.mjs and priority register. M.04 remains open; no mixed commit (shared dirty worktree). Next: conditional effects tied to actual action/attack/defense/recovery receipts and damage/death settlement; fictional clock and durable world target binding for the partially qualified effects.
Zero-Hope negative test: 1/1 passed (exit 0), no offer or dose consumption at zero Hope. Total 16 unique tests passed.
