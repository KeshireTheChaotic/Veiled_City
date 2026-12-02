# P0-02-M continuation — December 2, 2026

The active objective is to implement and close all eight P0-02-M subphases. M.01 is closed. M.02 through M.08 remain open. The current implementation is on `rebuild/veilkeeper2-audience-first` in `D:\Library\Development\Veiled_City_2\rebuild`. The baseline checkout and production were untouched. None of the major phase gates closed during this run, so the checkpoint commits were not pushed.

## Committed evidence

| Subphase | Commits and verified scope |
|---|---|
| M.01 | `db3ef6fd` is the previously closed PC weapon attack slice. |
| M.02 | `7627e66f` supplies weapon features, typed damage defenses and private receipts. `14d5285f` preserves attacks on visible targets when another NPC is unseen. Final affected weapon tests passed 9/9, including the hidden-relay case. |
| M.03 | `d286a967`, `cf971aac`, `636f26e2`, `8c8777cb` cover condition checks, atomic multi-observer changes and wider separate spotlight repositioning. Final spotlight 13/13 and directly affected provider tests 14/14. Earlier encounter and targeting check 37/37. |
| M.04 | `b402e656` binds attacks to the exact equipped item. `86ac5f3a` and `ee11e9d8` implement and deliver private owner weapon swaps. The Armor report records calm equipment changes, per-piece marking and canonical defense projection. |
| M.07 | `0629c91c`, `01bc6f7c`, `14d5285f` reuse the standard attack compiler for six more profiles, source-pinned conditional damage and the runtime's existing private world snapshot. The conditional attack checkpoint passed 12/12 spotlight and 6/6 compiler and context checks. The world snapshot checkpoint passed 9/9 weapon, 4/4 movement authority, 5/5 Local Mesh rules and 5/5 world authoring and audience checks. The first world snapshot integration run caught an attack discovery bug that the final run corrected. |
| M.08 | `004e9f4b`, `0a995ae8` compare fixed GM and Duality rolls, Proficiency weapon damage and NPC thresholds against retained legacy code. 13/13 comparisons passed. |

Reports and evidence manifests in this directory record source, test and log SHA-256 hashes and downgrade holds. Local logs are under `.reports` and are intentionally excluded from Git. Synthetic ChatGPT `gpt-6.2-sol` returned the complete multi-observer decision in 2,496 ms and a separate wider move in 1,999 ms. Both used synthetic data through the authorized network testing adapter. The ordinary sandbox returned `ENOTFOUND`. The live model calls verify the provider contract with these supplied scenarios. The Discord transport and gameplay tests used controlled fixtures. Live Discord quality and populated migration or rollback are still unverified.

The additional regression for `r3-native-owner-action-runtime.test.mjs` and `r3-native-owner-action-roll-plans.test.mjs` finished 55/55 on `14d5285f`. Its log is `.reports/p0-02-m-current-owner-compat.txt`. The baseline worktree still resolves to audit commit `1ba6c7e15db1a66ba34b36336f31437beffe44d6`.

## Remaining gates and implementation entry points

| Subphase | Next exact work |
|---|---|
| M.02 | Ordinary structured throws settle disposition on a hit or miss, and contextual same-scene recovery and re-equipping are wired. Exact Returning and Stockpiled profiles retain equipment using native throw rules. See `P0_02_M02_ORDINARY_THROW_REPORT.md` and `P0_02_M02_SPECIAL_THROW_REPORT.md`. Next qualify Ricochet, Rebounding, resource-paid, equipped-slot and conditional weapon features, shared damage across multiple targets, and overflow using a printed Minion rule and eligible targets. The bounded opportunity list also needs populated-encounter coverage. |
| M.03 | Bundle movement with an action. Under the SRD 2.0 movement rules, ordinary allowed movement as part of the action is separate from whether the roll succeeds. Use `encounter-state.js` for range and condition qualification and `owner-action-roll-plans.js` for the existing owner roll path. `owner-rolled-effect.js` currently authenticates only successful intrinsic effects, so do not reuse its success guard unchanged. Qualify no writes on preview, actual owner authorization, atomic range and consequence settlement, stale stakes, failure-side movement, crash recovery and exact receipts. Include NPC move plus action with one spotlight and the applicable Fear cost. |
| M.04 | Private equipment and qualified consumables are wired. Midas Flask posts a carried gold credit. The native two-owner gold transfer is implemented and tested with component sources. Wire its two separate private Discord controls next. Then qualify source-backed loot awards, purchases, time-limited effects and other item timings. |
| M.05 | Add a native party rest window and owner-selected downtime moves, interruption, short-rest history, Fear, feature refresh and effects expiry. Integrate with `pc-resources.js`, `pc-life-state.js` and the existing fictional session and scene authorities. Preserve legacy downtime projects and advancement. Reuse `frameworks/daggerheart/advancement.js` for the source mechanics, but validate packaged card choices and reconcile native life, HP and Stress atomically. The legacy level confirmation updates its own sheet and the native actor reader requires matching level. |
| M.06 | Reuse delivered multi-owner choice patterns and the legacy `pvp-attack-terms.js`, `pvp-agreement-rules.js` and `pvp-damage-defense.js` rule inventory. Require both authenticated owners to consent to the exact terms and recheck scope and revocation before dice, damage and any optional costs. Avoid exposing private participant or defense data in another player's packet. |
| M.07 | Continue through the shared attack, modifier, condition and group reaction families. The Wraith Pack automatic attack effect still holds. The Green Root Host rule is recorded under HR11, currently `review_only` in the legacy errata manifest. Qualify the native effect against the source before enabling it. Keep distinct adversary actions, wide defensive choices, multi-target reactions and environmental effects on their own actual mechanics timing. |
| M.08 | Extend the 13 checked fixed-input comparisons to whole-action settlement, consequences, replay and the completed M.02–M.07 mechanics. Maintain fresh synthetic scenario data and exact source checks. Arithmetic-only passes cannot close this gate. |

## Resume checks

1. Check account usage, current branch, `git status --short --branch`, `git diff --cached --name-only` and the package register. Keep unrelated README, content, configuration, test harness and consent-ingress changes out of commits. Work in the active rebuild worktree.
2. Continue with the two-owner private gold transfer offer and buttons detailed in `P0_02_M04_GOLD_TRANSFER_REPORT.md`, or with voluntary Ricochet, Rebounding and paid weapon terms in M.02. Build through the normal owner and GM runtime paths and keep four generic AI-callable capabilities. Keep NPC portrayal and ordinary fiction with the autonomous GM. Verify owner choices at the native authority boundary.
3. Run fresh tests for changed code and dependencies. Reuse existing evidence for passed unchanged suites. Run the priority accounting script with `--write`, then without it, before checkpoint commits. Commit only owned paths. Check exact stored-data compatibility before changing phase status. Publish completed major phases to `origin/rebuild/veilkeeper2-audience-first`. The worktree is already on that branch, so no self-merge or baseline merge is needed.
4. Use the authorized synthetic ChatGPT backend or isolated Discord test guild where relevant. Never log credentials, publish fixture data to production, start production or retry an ambiguous dice or delivery operation. Observe the standing usage pause threshold of 98% used in either account window.

## Latest checkpoint

Work paused at the owner's requested usage threshold. The five-hour window showed 98% used and the weekly window showed 31% used. No Discord transfer workflow edits were started after the native checkpoint. Resume at the private transfer offer and controls below.

The rebuild branch has the native gold transfer checkpoint `65b59846`. It passed the controlled gold transfer and transmutation suite 3/3 and package accounting reported zero drift. The Git index was clear after commit. No subphase closed in this checkpoint, so its commits are local. The working tree still contains unrelated README, configuration, content, model harness and Hope consent changes. Preserve those files during the next scoped commit.

| M.04 work | Commit and verification |
|---|---|
| Owner equipment and Armor | `86ac5f3a`, `ee11e9d8`, `1568fb4d`, `ed24cfe3` cover weapons and supported calm Armor changes. Armor marked slots survive an equipment round trip. |
| Immediate and rolled consumables | `f560ae0b` covers Varik Leaves, Snap Powder and Armor Stitcher. `8993f3ce` covers six Health and Stamina Potions and durable failed-draw holds. |
| Next-roll effects | `0c1cb31f` implements six trait potions. `b9ca70a4` implements four weapon coatings. The reports record fixed-dice verification, one pending effect per applicable trait or weapon, and source limits. |
| Gold | `7e12ead9` credits Midas Flask transmutation and exports canonical carried gold. `65b59846` adds native atomic transfers between two different present owners. Rollback on final authority change and exact replay after restart passed in controlled tests. |

## Checkpoint 2026-12-02

`be552891` composes private two-owner gold gifts: spoken offer through the generic action capability (`economy` family), one private control per owner, settlement on the second observed acceptance in the scene queue. Composition test 1/1; transfer and weapon swap 2/2; native root and scaffold 10/10. Steps 1-3 below are done; continue at step 4 (source-backed awards, sales and item transfers) or with M.02 voluntary weapon terms.

## Next implementation checkpoint

1. Register a generic action proposal for an explicit owner's gift of gold. Derive the payer from the authenticated owner source, and resolve the recipient from a current same-scene identity the payer can address. Keep model-supplied data limited to the recipient reference, amount and exact declaration. The native preview owns capacity and balance checks. Current entry points are `previewGoldTransfer` and `commitGoldTransfer` in `bot/src/v2/rules/gold-transfer.js`.
2. Reuse the durable private publication and interaction patterns from `bot/src/v2/native-weapon-swap-offers.js`. Render recipient-specific prompt payloads with the amount and counterpart. Keep both balances and exact terms hashes in native storage. Use the supported `gold_transfer` purpose in `bot/src/v2/component-choice-sources.js` to bind each observed interaction to its current private owner source. Authenticate both messages and audiences before the final commit. Route through the existing scene queue so concurrent spending and the second confirmation cannot race.
3. Add a composition test that creates the offer from natural speech, confirms independently in both private channels, and demonstrates zero writes with one choice, wrong owners, changed amounts, stale balances and audience revocation. Verify the same transfer through process restart and replay. Retain evidence for the native suite and rerun suites whose code actually changes under the fresh-test protocol.
4. Continue with source-backed awards, sales and item transfers once private gold transfer is composed. The wallet currently projects only Midas Flask credits and verified native transfers. Other settlement types need typed source receipts with scope-specific validators. Imported balances must be verified. Optional coins, off-character storage, time-limited consumables, and equipment outside the tested rules families remain open.

The open register still has one closed subphase and seven open subphases. No live Discord or populated campaign migration and rollback result was established by these checkpoints. Existing action tables were reused. An older runtime cannot project the latest wallet or equipment effects without their receipt logic. Retain the rebuild runtime or restore a verified complete pre-feature snapshot when downgrading.
