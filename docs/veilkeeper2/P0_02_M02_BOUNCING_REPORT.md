# P0-02-M.02 Bouncing weapon attacks

The Arc Wand and Storm God’s Greataxe use the existing owner-confirmed weapon attack. The missing rule in the Quick and Ricochet path was variable target selection and payment. The owner confirms one Stress for each additional target. Native code rechecks the equipped weapon, current visible targets, range, and available Stress. One attack roll is compared against each selected target's Difficulty. On a hit, the engine rolls shared damage once and applies each successful target's defenses. [Daggerheart SRD 2.0, pp. 50, 62, 65](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf)

The existing `attack.npc` operation accepts a bounded selection from an eligible target list, without enumerating every possible combination. The model's selection prepares the existing private Roll control, including exact targets and cost. The transaction charges Stress before the first draw. The rule store rejects duplicate, out-of-range, stale, or unaffordable choices. The two printed weapon profiles are data, with no separate handler.

Fixture coverage checks the printed profiles, different Difficulties within one attack, an unselected target, capacity and duplicate rejection, and receipt persistence after restart. Native decision validation also rejects fabricated, duplicate, empty, and off-option selections. A synthetic ChatGPT `gpt-6.2-sol` decision selected the two stated targets and excluded the third in 3,520 ms. Its input, output and timing are in `.reports/p0-02-m02-bouncing-chatgpt.json`. The adjudication used a synthetic scene and the Discord tests used fixtures.

The focused run covered 32 distinct passing cases across Bouncing, Quick, Ricochet, Devastating, intent and response schemas, damage mitigation, and owner roll plans. The both-miss Ricochet test initially detected a changed duplicate-target error message. Restoring the existing message passed that case and both Bouncing cases on recheck.

No schema migration is required. Prior Quick, Ricochet, and Devastating request shapes are still accepted. Both pending plans and committed Bouncing receipts require a compatible runtime. An older runtime needs a verified complete pre-feature snapshot. Populated campaign migration and rollback remain unverified.

## Ricochet Axes

The same owner-confirmed paid attack handles Ricochet Axes. That weapon costs one Stress for each chosen target, including the first. Arc Wand and Storm God’s Greataxe still charge for the additional targets. Ricochet Axes accepts one target and uses Far reach. One attack and damage roll settle against each chosen target's Difficulty and thresholds. The shared multi-target procedure supplies the roll semantics for the printed Bouncing text. [Daggerheart SRD 2.0, pp. 51 and 64](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf#page=64)

Four focused weapon cases passed. They cover exact printed profiles, the Arc Wand cost and damage regression, two Ricochet Axes targets at different Difficulties, and a paid single-target miss. Both new cases verify the cost before dice. The two-target case verifies the Far target, the unaffected unchosen target, and receipts across restart. The intent and response schema suites passed 13/13 using fixtures. The remaining weapon regression is tracked separately in the handoff.

Existing paid attacks retain their saved request shape and pricing. The new single-target receipt includes its explicit primary target reference. Retain the newer runtime or a verified pre-feature snapshot for rollback of pending Ricochet Axes choices. A populated data rollback and live Discord acceptance remain open.

| Changed source or test | SHA-256 |
| --- | --- |
| `bot/src/v2/native-intent-adjudication.js` | `f1accdc09e2774f003d57f1292e5d61c6a961986f8201307018723ebeb2172e5` |
| `bot/src/v2/native-no-roll-authority.js` | `a6984142cec48f1612fae4d92c9474cb8c0574c3c960c7b0dd4e64d1e0421037` |
| `bot/src/v2/native-response-schema.js` | `3313c0d02dd90b57a0e18338bc9bcbf72a5d43b33f36451391344139d394d6bc` |
| `bot/src/v2/rules/pc-attack.js` | `6fc74d208ff4ac6067735c4c1fa52d2ff2a79bab3507e877a76c501ef5f3f92c` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `8496f6d96407300047b32606e2eab0e05052db0dab8950a8fccaf2e3dcb3a856` |

M.02 remains open for source-valued Minion overflow, other weapon rules and populated-encounter discovery. Rebounding uses the separately tested owner roll review.

| Evidence file | SHA-256 |
| --- | --- |
| `bot/src/v2/native-intent-adjudication.js` | `46284d67b740e4b21448ba1e95aabb30e677e62c615f72534d489bf2032c31df` |
| `bot/src/v2/native-no-roll-authority.js` | `921df87889b71a8ad96fb5c02ff0e770982e27dda8790c39ff7e92d1ad41bbb3` |
| `bot/src/v2/native-response-schema.js` | `aa510788dab14b5231116be8ba924d435fe527bf463835421e5365654c9948a8` |
| `bot/src/v2/rules/pc-attack.js` | `8c83f5abc629f68bda5d56c57e4609e60e9bfa01c557e203a634da22c04074b0` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `a9389a5f37b8e55555c2c1bbb72ed4fb203a6799d58a252fd3ea46af9cf1fc69` |
| `bot/tests/veilkeeper2/r3-native-response-schema.test.mjs` | `5844d51a828bbd0190af63b34329578fa428b52af639fc96f18d69d452a04040` |
| `.reports/p0-02-m02-bouncing-chatgpt.json` | `05343569185f23875e86e70a9d2978f11127fca32cedca3af1f85462478fcd68` |
