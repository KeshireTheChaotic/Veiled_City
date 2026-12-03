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
| M.02 | Ordinary throws support same-scene recovery. Returning and Stockpiled keep the equipment ready. Ricochet, Quick, and two Bouncing profiles share native attack settlement. Next qualify Rebounding, Ricochet Axes, and Minion overflow. Other equipped and conditional features and populated-encounter opportunity coverage remain open. See `P0_02_M02_BOUNCING_REPORT.md`. |
| M.03 | Bundle movement with an action. Under the SRD 2.0 movement rules, ordinary allowed movement as part of the action is separate from whether the roll succeeds. Use `encounter-state.js` for range and condition qualification and `owner-action-roll-plans.js` for the existing owner roll path. `owner-rolled-effect.js` currently authenticates only successful intrinsic effects, so do not reuse its success guard unchanged. Qualify no writes on preview, actual owner authorization, atomic range and consequence settlement, stale stakes, failure-side movement, crash recovery and exact receipts. Include NPC move plus action with one spotlight and the applicable Fear cost. |
| M.04 | Private equipment and qualified consumables are wired. Midas Flask posts a carried gold credit. The two-owner gold transfer has separate private Discord controls and revalidates both deliveries before payment. Next qualify source-backed loot awards, purchases, time-limited effects and other item timings. |
| M.05 | Add a native party rest window and owner-selected downtime moves, interruption, short-rest history, Fear, feature refresh and effects expiry. Integrate with `pc-resources.js`, `pc-life-state.js` and the existing fictional session and scene authorities. Preserve legacy downtime projects and advancement. Reuse `frameworks/daggerheart/advancement.js` for the source mechanics, but validate packaged card choices and reconcile native life, HP and Stress atomically. The legacy level confirmation updates its own sheet and the native actor reader requires matching level. |
| M.06 | Reuse delivered multi-owner choice patterns and the legacy `pvp-attack-terms.js`, `pvp-agreement-rules.js` and `pvp-damage-defense.js` rule inventory. Require both authenticated owners to consent to the exact terms and recheck scope and revocation before dice, damage and any optional costs. Avoid exposing private participant or defense data in another player's packet. |
| M.07 | Continue through the shared attack, modifier, condition and group reaction families. The Wraith Pack automatic attack effect still holds. The Green Root Host rule is recorded under HR11, currently `review_only` in the legacy errata manifest. Qualify the native effect against the source before enabling it. Keep distinct adversary actions, wide defensive choices, multi-target reactions and environmental effects on their own actual mechanics timing. |
| M.08 | Extend the 13 checked fixed-input comparisons to whole-action settlement, consequences, replay and the completed M.02–M.07 mechanics. Maintain fresh synthetic scenario data and exact source checks. Arithmetic-only passes cannot close this gate. |

## Resume checks

1. Check account usage, current branch, `git status --short --branch`, `git diff --cached --name-only` and the package register. Keep unrelated README, content, configuration, test harness and consent-ingress changes out of commits. Work in the active rebuild worktree.
2. Check for existing mechanics in active composition, retained rules, and their tests before implementing the next slice. Build through the normal owner and GM runtime paths and keep four generic AI-callable capabilities. Keep NPC portrayal and ordinary fiction with the autonomous GM. Verify owner choices at the native authority boundary.
3. Run fresh tests for changed code and dependencies. Reuse existing evidence for passed unchanged suites. Run the priority accounting script with `--write`, then without it, before checkpoint commits. Commit only owned paths. Check exact stored-data compatibility before changing phase status. Publish completed major phases to `origin/rebuild/veilkeeper2-audience-first`. The worktree is already on that branch, so no self-merge or baseline merge is needed.
4. Use the authorized synthetic ChatGPT backend or isolated Discord test guild where relevant. Never log credentials, publish fixture data to production, start production or retry an ambiguous dice or delivery operation. Observe the standing usage pause threshold of 98% used in either account window.

## Latest checkpoint

Work resumed after the December 2 usage pause. The branch review confirmed the baseline origin head is still `15a8f446`, covered by `UPSTREAM_15A8F_SOURCE_AUDIT.json`. The rebuild origin head is `f1256443`. Keep unrelated README, configuration, content, model harness and Hope consent files out of scoped commits.

| M.04 work | Commit and verification |
|---|---|
| Owner equipment and Armor | `86ac5f3a`, `ee11e9d8`, `1568fb4d`, `ed24cfe3` cover weapons and supported calm Armor changes. Armor marked slots survive an equipment round trip. |
| Immediate and rolled consumables | `f560ae0b` covers Varik Leaves, Snap Powder and Armor Stitcher. `8993f3ce` covers six Health and Stamina Potions and durable failed-draw holds. |
| Next-roll effects | `0c1cb31f` implements six trait potions. `b9ca70a4` implements four weapon coatings. The reports record fixed-dice verification, one pending effect per applicable trait or weapon, and source limits. |
| Gold | `7e12ead9` credits Midas Flask transmutation and exports canonical carried gold. `65b59846` adds native atomic transfers between two different present owners. Rollback on final authority change and exact replay after restart passed in controlled tests. |

## Checkpoint 2026-12-02

`be552891` composed private two-owner gold gifts. The follow-up review verified both private controls again before settlement and added a controlled recovery test after a changed control was restored. `e1d6fcf5` added printed secondary weapon bonuses and `4f46626b` added Devastating. The follow-up moved the Devastating cost to the entropy claim, where it belongs, and qualified the two printed profiles. The related implementation reports record test and deployment limits.

## Next implementation checkpoint

1. For M.02, Bouncing's additional-target rule now uses the shared paid attack. For Rebounding, reuse the throw compiler and roll store. The missing piece is a new owner-confirmed attempt with disadvantage following a verified failed throw. Existing interrupted-action replacements apply before a draw, and dice replay returns a saved result. Verify how the prior result's Hope, Fear, and GM consequences interact with the new attempt before enabling it. For Minion overflow, reuse current target qualification and shared damage settlement. The SRD requires eligible additional Minions within attack range and a successful roll against each. The packaged Pale Court Thrall has the Minion type but its printed profile has no Minion (X) value. Qualify against profiles with a sourced value and keep the Thrall's one-hit defeat without inventing a threshold. Test the bounded opportunity list in populated encounters.
2. For M.04, continue with source-backed awards, sales and item transfers. The wallet projects Midas Flask credits and verified native transfers. Other settlement types need typed source receipts with scope-specific validators. Imported balances must be verified. Optional coins, off-character storage, time-limited consumables, and equipment outside the tested rules families remain open.

The open register still has one closed subphase and seven open subphases. No live Discord or populated campaign migration and rollback result was established by these checkpoints. Existing action tables were reused. An older runtime cannot project the latest wallet or equipment effects without their receipt logic. Retain the rebuild runtime or restore a verified complete pre-feature snapshot when downgrading.

## December 2 follow-up

`c50a77e9` adds five fixed-RNG comparisons between saved native action outcomes and the retained SQLite settlement path. The complete action-roll settlement suite passed 27/27. `4f76e852` adds Feast of Xuria to the existing owner-confirmed consumable transaction, with 6/6 relevant tests passing. `6d5beeba` adds Versatile weapon modes through the existing attack operation, exact equipped-item evidence, and shared damage settlement. The full attack suite passed 36/36, the arithmetic and damage mitigation suites passed 15/15, and the synthetic ChatGPT mode selection passed in 3,674 ms. The remote baseline still resolves to `15a8f446`, covered by the existing source audit.

| Subphase | Verified reuse and next gate |
| --- | --- |
| M.02 weapon effects | `pc-attack.js` and the printed profile tables cover the validated alternate modes, thrown disposition, paid attacks, and damage. Rebounding still needs an owner-controlled continuation after a recorded miss. Ricochet Axes, source-valued Minion overflow, other weapon effects, and populated targeting are open. |
| M.03 bundled movement | `encounter-state.js` already qualifies and writes owner movement and multi-observer NPC ranges. `owner-action-roll-plans.js` currently applies successful movement as the rolled effect. Bundled movement needs to follow its own declared timing and commit together with the related action. Keep one spotlight and the correct Fear charge. |
| M.04 equipment and economy | `gold-wallet.js` already verifies carried balances and native transfer/transmutation receipts. `native-weapon-swap-offers.js` already owns private item confirmation. Next qualify awards, purchases and loot provenance, then item effects that need other lifecycle events. |
| M.05 downtime and advancement | Legacy `commands.js` and `database.js` contain downtime project cycles. `frameworks/daggerheart/advancement.js` contains character advancement rules. The rebuild needs an owner-facing rest window, qualified moves and refresh timing, and atomic reconciliation between advancement and native pools. |
| M.06 PvP | Legacy agreements and damage-backed PvP already exist in `pvp-agreement-rules.js`, `pvp-attack-terms.js`, and `pvp-damage-defense.js`. The rebuild needs exact dual owner authorization and continued validity before dice and effects. The private two-owner exchange provides a tested delivery and replay pattern. |
| M.07 reactions and defenses | The standard attack compiler and group reaction policy/store are registered through the native composition. Extend their source rules for the outstanding triggers, owners, effects and timings. Wraith Pack and Green Root Host source dispositions remain as recorded above. |
| M.08 parity | The five new cases compare stored Hope, Fear, Stress, spotlight and native replay. Next use the existing fixed-RNG and native authority fixtures to compare damage, defenses, reactions and newly completed families. |

P0-02-M remains open. No major phase was published. Preserve unrelated workspace edits and keep live Discord and populated migration qualification separate from the local evidence.

### Rebounding entry points

The active throw compiler deliberately holds the printed Bladed Star profile. No existing rebuild handler supplies the post-miss decision. `owner-roll-controller.js` currently draws and immediately calls settlement for a planned attack. The decision must occur between those steps, before Hope, Fear, damage, or GM consequences can commit. The saved first draw and exact equipped-item terms must remain readable through restart.

Reuse the current private choice observation, source readback, and durable dice claim. The existing request replacement path covers pre-draw changes. The roll store returns a saved result on replay, so an accepted reroll needs its own verifiable entropy identity. An owner decline must settle the original result. An owner acceptance must read back the exact current control and record one disadvantage reroll before final settlement. Never make the general recovery path redraw dice.

Required checks include a first-roll hit with no reroll offered, failed-throw acceptance and decline, changed audience or equipment, unauthorized and repeated clicks, competing acceptance and decline, interruption before and after entropy is claimed, cold recovery, exact one-time metacurrency and spotlight settlement, and returned weapon disposition. Use the existing native PC attack and owner choice fixtures. Keep the profile held until the end-to-end choice and settlement path passes.
