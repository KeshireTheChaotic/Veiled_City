# P0-02-M.02 Rebounding weapon attacks

The attack path now supports the Bladed Star’s printed Rebounding profile. A successful attack settles normally. After a miss, the private owner can keep the recorded result or choose one reroll with disadvantage. A throw uses the existing native throw terms and returns the weapon. [Daggerheart SRD 2.0, p. 61](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf#page=61)

The rebuild already had delivered owner roll controls, an immutable first draw, and shared attack settlement. The missing step was a choice after the draw and before settlement. The implementation uses the existing Discord roll routing, audience reader, interaction receipts, and SQLite roll event store for that choice. The engine records the original dice and the separate reroll claim. Only the chosen final outcome can settle Hope, Fear, damage, spotlight, and throw disposition. An uncertain reroll claim holds the action for reconciliation. No feature or item was added to the model’s tool list.

Four focused Discord fixture cases passed. They cover the successful throw, keeping a miss, rerolling after restart, and holding a failed entropy attempt across restart. The reroll case covers duplicate clicks, a foreign owner, a changed notice, an unequipped weapon, and a direct unobserved attempt. The keep case races a second choice. One native settlement and one spotlight count were recorded. The fixture used fixed dice and controlled Discord events.

The affected roll store, notice, controller, and settlement suites passed 47/47. Eight neighboring attack cases passed, covering paid Ricochet, ordinary throws, Bouncing, Versatile, and source-owned Difficulty. Five default-runtime movement and condition-recovery checks also passed.

The existing schema stores the selection and optional second draw as separate roll event kinds. Preexisting plans keep their saved terms. Downgrading with a pending review or a completed reroll requires a verified pre-feature snapshot or compatible runtime. Live Discord and populated rollback remain unverified.

Remaining M.02 work includes the distinct Ricochet Axes wording, source-valued Minion overflow, other weapon features, and populated targeting.

| Source or test | SHA-256 |
| --- | --- |
| `bot/src/v2/discord-interaction-router.js` | `7bca2bde54a7d7f26c30350f7794cc4d1f24d56427aedf1f8f311df09b8a1122` |
| `bot/src/v2/discord-roll-commands.js` | `10221651c210c62eb6fba38450df023a1ac97c4e42a4cf391730f9a4d63727fd` |
| `bot/src/v2/discord-roll-control.js` | `516a14e718ef651bf15c356e102ac37600d8013a074a8c6f852ec469db43b586` |
| `bot/src/v2/discord-roll-notices.js` | `71de5332f490431f9650596b4f7773f9db0b8848cdf9383dea66222f9c523038` |
| `bot/src/v2/native-feature-rolls.js` | `d9ea56c8136d6be74e1351b2298dc89c8771e3a0881afe679488fb3cd8878ea2` |
| `bot/src/v2/native-no-roll-authority.js` | `044d0267d3b0fe6836c05582aafbfd614107cdf4c7a8a42baa1b7d8d07916d58` |
| `bot/src/v2/rules/action-roll-settlement.js` | `5b19b0529cfbbba440a64c7c7a3205b61cc43be40005761c5cb89881cfae21b5` |
| `bot/src/v2/rules/action-store.js` | `afebadce1426641d54e03061a3afbb9f72768fe97928b1eacce9550e6cfc8ec7` |
| `bot/src/v2/rules/owner-action-roll-plans.js` | `89b6a04df178d4d4f62bc6bcb77f1ad91fe2167312261aa541b4ccf09720d501` |
| `bot/src/v2/rules/owner-roll-controller.js` | `e071f99ac48aaf955a08a19de2c4fb007ed0189c20873cdd4c8816e813d97125` |
| `bot/src/v2/rules/owner-roll-evidence.js` | `d052201d7283e20c357e06e9b33bb02a7eaafc2fbb927f702a8376fdabb1da5a` |
| `bot/src/v2/rules/owner-rolled-effect.js` | `63b3e89fe1be47f2bd25e2848c850abfe09d9c8256a04e8e82750858fdf9a051` |
| `bot/src/v2/rules/pc-attack.js` | `20c1c04a4e702d3d674e174c4033428c3684439d97fec5e6350aa258a5e344e9` |
| `bot/src/v2/rules/roll-store.js` | `0d1d83bb07bb1e21f946d383b2132b94a2c33833c93e7efedc10634f0d9fd177` |
| `bot/src/v2/rules/srd-throw-profiles.js` | `676a8d0dbb1ccfb0a75b92870982316ca22f63732343288d70cae84405c34fac` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `80188135503b32e944d5040156214c51bf91f2c97a03fa7b8edb083f32cd5cc6` |
