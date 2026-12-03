# P0-02-M.02 Minion overflow

The existing weapon attack uses its recorded roll and damage to resolve Minion overflow. The attack requires an explicit Minion passive with a numeric value in the verified profile. Each damage multiple allows one additional defeat if that Minion is observed, in weapon range, and the same attack total meets its Difficulty. The closest eligible Minions resolve first. Only direct attack targets contribute damage to the count. A defeated extra target receives its own resource update in the same transaction and appears in the affected owner's result. The packaged Pale Court Thrall still has one-hit defeat and provides no overflow value. No adversary-specific handler or AI capability was added. [Daggerheart SRD 2.0, Darkweave Crawler](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf#page=99)

The native owner plan suite passed 7/7. The new case uses a temporary catalog with the published Darkweave Crawler value. A fixed attack rolls into one defeat beyond its direct target, leaves the higher-Difficulty, out-of-range, unobserved and excess Minions untouched, and replays after restart without drawing again. The run uses real SQLite and fixture Discord delivery. The broader current weapon run is tracked in the continuation handoff.

The attack uses the existing event tables. Prior attack receipts load as before. New overflow receipts require the updated runtime for full result projection. Preserve completed receipts and use a verified pre-feature snapshot if rolling the runtime back. Live Discord and a populated restore remain unverified. M.02 stays open for remaining printed features and populated candidate discovery.

| Source or test | SHA-256 |
| --- | --- |
| `bot/src/v2/discord-roll-commands.js` | `24f73c009e9cb99eb225a8cffc223fdd1f2bf2bb7b5d9f7c7f584228cc1d5816` |
| `bot/src/v2/native-no-roll-authority.js` | `2ce272a1a0850efe2933a5be5d45d0f0b9c10ec75df3b323a9cffd9098885151` |
| `bot/src/v2/native-roll-narration.js` | `1971c05ebd26399d6006b7f5029ca4785c743569b099603d3514a7ce13c21f62` |
| `bot/src/v2/rules/action-store.js` | `1374833ed312a2ae03639d68f05a3e7ca84c23c51efcf8ac843a5f999a4cb563` |
| `bot/src/v2/rules/pc-attack.js` | `0616a3cd31502c1ba7efe1e928b8e3468ed88efa5fe729fcbc519f31c142ca1f` |
| `bot/tests/veilkeeper2/helpers/native-feature-use-fixture.mjs` | `69510a6fe43fbe6aff5089cf6b5dbbaee53430ad00f99feff1c356e90c4f9fa9` |
| `bot/tests/veilkeeper2/r3-native-owner-action-roll-plans.test.mjs` | `8274f5fafabbb88a55a6ed6e71fa3a602477a7c54a369835b0f67a8648f81d97` |
