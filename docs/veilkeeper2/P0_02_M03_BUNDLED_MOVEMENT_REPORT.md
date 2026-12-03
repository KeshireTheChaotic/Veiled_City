# P0-02-M.03 movement before a weapon attack

The rebuild already had owner-authorized range changes and a separate attack plan. An owner can now declare ordinary movement and a weapon attack in a single message. The existing attack operation uses the movement preview to qualify the weapon’s reach at the destination. The same private Roll control confirms both. The GM supplies the travel and all current tracked ranges from the established scene. Close is the maximum travel for this case. [Daggerheart SRD 2.0, p. 51](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf#page=51)

The existing range and condition checks run during preparation and settlement. Movement and the attack outcome share one transaction and one spotlight count. The movement settles even on a miss. The attack uses the updated range, and the private result and GM evidence carry the committed movement. An uncertain attack or damage draw retains its existing claim and recovery behavior. No new AI tool or schema was added.

Two synthetic ChatGPT cases passed. An owner declaration to approach and stab produced a Close move ending in Melee in 2,977 ms. An explicit stationary shot remained stationary in 2,479 ms. These checks verify option selection under the supplied synthetic conditions.

Thirty-one local cases passed. The three bundled cases cover a hit, a miss, and an injected damage failure after the range write. The latter rolls back the movement and metacurrency while retaining the dice evidence across restart. Nineteen intent, schema, and owner-plan cases cover invalid or incomplete movement terms and the existing standalone behavior. Nine neighboring weapon cases cover Rebounding, Bouncing, Quick, throws, and native target Difficulty.

This work covers eligible movement before a PC weapon attack, including moving a currently out-of-reach weapon into reach when the path is established. Movement after an attack, movement bundled with other actions, and NPC movement bundled with an action remain open. Older builds require a compatible runtime or verified pre-feature snapshot for bundled movement receipts. Live Discord and populated rollback remain unverified.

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
