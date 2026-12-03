# P0-02-M.03 movement before a weapon attack

The rebuild already had owner-authorized range changes and a separate attack plan. An owner can now declare ordinary movement and a weapon attack in a single message. The existing attack operation uses the movement preview to qualify the weapon’s reach at the destination. The same private Roll control confirms both. The GM supplies the travel and all current tracked ranges from the established scene. Close is the maximum travel for this case. [Daggerheart SRD 2.0, p. 51](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf#page=51)

The existing range and condition checks run during preparation and settlement. Movement and the attack outcome share one transaction and one spotlight count. The movement settles even on a miss. The attack uses the updated range, and the private result and GM evidence carry the committed movement. An uncertain attack or damage draw retains its existing claim and recovery behavior. No new AI tool or schema was added.

Two synthetic ChatGPT cases passed. An owner declaration to approach and stab produced a Close move ending in Melee in 2,977 ms. An explicit stationary shot remained stationary in 2,479 ms. These checks verify option selection under the supplied synthetic conditions.

Thirty-one local cases passed. The three bundled cases cover a hit, a miss, and an injected damage failure after the range write. The latter rolls back the movement and metacurrency while retaining the dice evidence across restart. Nineteen intent, schema, and owner-plan cases cover invalid or incomplete movement terms and the existing standalone behavior. Nine neighboring weapon cases cover Rebounding, Bouncing, Quick, throws, and native target Difficulty.

The initial checkpoint covered movement before a PC weapon attack, including moving a currently out-of-reach weapon into reach when the path is established. Older builds require a compatible runtime or verified pre-feature snapshot for bundled movement receipts. Live Discord and populated rollback remain unverified.

| Source, test, or local artifact | SHA-256 |
| --- | --- |
| `bot/src/v2/discord-roll-commands.js` | `446ab748c3476e35d56dd44fd21da240773487308ebd0fc83f45524353e5e105` |
| `bot/src/v2/native-intent-adjudication.js` | `8d79f70102df6838f54a88be8203d31d89dbb33ef16c4702de4cb447a0d3d876` |
| `bot/src/v2/native-no-roll-authority.js` | `f100570ae621f2d0f130302f7359f360e17adb05eb538d0ef43a9350580c45ea` |
| `bot/src/v2/native-roll-narration.js` | `da79b1b7aa81078be99f09d21ae7cb679a1c5b3f54567f55d460dae6792fd423` |
| `bot/src/v2/rules/owner-action-roll-plans.js` | `4a9b648462570871ffb89bfd83c2d95402b9f204432bb7ad15f6cdd1fc384931` |
| `bot/src/v2/rules/owner-rolled-effect.js` | `3162797bf5ffe51600738257e69d652dc8312229fcdb7cef0e047e655105f466` |
| `bot/src/v2/rules/pc-attack.js` | `2445b588c81467a4e3bccdaa43e4ba305bf9d17a35e983bc00018ab8ab54aeff` |
| `bot/tests/veilkeeper2/r3-native-intent-adjudication.test.mjs` | `f21096a2de37b89d05c863eba46f77b510ec725b3680204527fdfcd34e1eb51d` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `4946b0354fc7c1d217836c5ff3d24a812085a1ea60b94450ca507cc7a4d4e35b` |
| `.reports/p0-02-m03-bundled-movement-chatgpt.json` | `cd7b2f2221c199ff5096593814260e79ac361188e79e75e9a398b168b2f5db9c` |

## Movement after the attack

The same action now accepts an owner's declared withdrawal after a weapon attack. The attack must already be in reach from the starting position. Movement after the attack uses the same condition and range checks and settles in the same transaction, on either a hit or a miss. The private result puts the withdrawal after the attack. The decision schema admits this timing only with an in-range attack option and a current movement option.

The five bundled-movement cases and 19 intent, schema, and owner-plan cases passed. The checks used fixed dice and Discord fixtures. The earlier synthetic model evidence covers approach and stationary attack selection.

The next NPC slice needs the existing multi-observer range validator and the incoming attack reservation. Standalone NPC movement spends its own Fear and increments spotlight. The bundled NPC path must preserve a single reservation and spotlight across both steps. Other PC action families, live Discord, and populated rollback remain open.

| Source or test | SHA-256 |
| --- | --- |
| `bot/src/v2/discord-roll-commands.js` | `bf554b6d871de96c7f1841960fd6e925930e0d529254b3dc6716b39e2ec87f03` |
| `bot/src/v2/native-intent-adjudication.js` | `d8c3c768d381e91ddb26bacf9d878b4ad9e5ed223a7a7d83e2aacec0db1f0a11` |
| `bot/src/v2/native-no-roll-authority.js` | `3d88785bff6e92498be5881e526c21fe09026923797252ece4fbdc424cbac6e7` |
| `bot/src/v2/native-response-schema.js` | `af0183caefe893423759a5e73d5457509a8b95cc290b2bbdb8fff9f7e3644249` |
| `bot/src/v2/native-roll-narration.js` | `0075a0e8c4b35b486b76b440fe8d55b8e0b3b6d9743cd3344eb0abec0ecb24f9` |
| `bot/src/v2/rules/owner-action-roll-plans.js` | `b05b1e837e472b7938f93a7d82ddd18a3391d4a9b79a0fba60226f069a59c96e` |
| `bot/tests/veilkeeper2/r3-native-intent-adjudication.test.mjs` | `df7f2f95825d6981f8700a960b7ecbf02462f5c01db8ff8c4e2eaf5522c8c7e0` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `0036447e7f76a77ce5ada0afee3c5e9fe4672c314c3a4c60a08faa2b2f1aad23` |
