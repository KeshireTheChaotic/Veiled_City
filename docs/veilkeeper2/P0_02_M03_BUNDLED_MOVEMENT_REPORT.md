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

The NPC checkpoint below covers the corresponding approach into weapon range. Other PC action families, live Discord, and populated rollback remain open.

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

## NPC approach with a standard attack

The autonomous GM can choose a Close-or-shorter approach when an NPC starts outside its standard attack range and already has directional access to the affected PC. The existing validator requires complete positions for all tracked actors and current NPC condition evidence. The same attack compiler qualifies the resulting range and defenses. The native preview runs inside a rollback-only transaction. The accepted choice commits movement, updates directional access, records the attack and reserves one Fear in a single transaction. The private owner notice includes only that owner's resulting range. Existing owner defense and Armor controls, dice, damage and death rules continue from there. The deployment adds an internal spotlight decision option and uses the existing generic AI interface.

The full spotlight suite passed 15/15. The combined route checks two tracked PCs, one spotlight, one reserved Fear converted to one spend at the dice draw, private notice, owner-controlled defense and Armor, and replay across restart. Rejected travel and unavailable access leave the original ranges, access revision and Fear intact. The schema and Fear announcement regression suites passed 15/15 together. These runs use fixed dice and Discord transport fixtures.

No schema or data backfill is needed for existing standalone movement receipts. Before downgrade after combined approaches, preserve the current data and use a verified pre-feature snapshot or run the newer runtime to reconcile outstanding notices. Older versions expect the previous notice wording. Populated rollback and live Discord were not exercised. Remaining coverage includes other owner actions and NPC movement with other action types or timings.

| Source or test | SHA-256 |
| --- | --- |
| `bot/src/v2/discord-fear-announcements.js` | `d60c78689b08f2ea3ee767e1baac430a70003ccfff690110780811340d444660` |
| `bot/src/v2/discord-incoming-defense.js` | `a4b9fee953732de6da7c0b1322a05c43d4d000f779c3698918b67526df570370` |
| `bot/src/v2/native-feature-rolls.js` | `249f0cf4fbfebe64bb1fbd2f1df9cf1d830dabe44d9d265d4d1290e45f169eca` |
| `bot/src/v2/native-npc-spotlight.js` | `73fa344b523759f8b58639eff09101298adc33aee56123a0e8ac1b68630eff70` |
| `bot/src/v2/native-response-schema.js` | `fdb7b0cc87751d742fcfaa4784187685c5229ceef89775ef7fab145a955a0516` |
| `bot/src/v2/rules/action-store.js` | `604e184a5c58a890fb068a6c1f0e1112e807e6f82e5d3768f929664f11f999e0` |
| `bot/src/v2/rules/encounter-state.js` | `18344228821e6182c4768316dc1e084ea507c9584822e7f4d358070435042adc` |
| `bot/src/v2/rules/native-fear-interruption.js` | `5f50e9cce9741903a70afe5d7c839a5b099de4e0ddb62f0c3a599cf1ea0fa42f` |
| `bot/src/v2/rules/standard-attack-candidate.js` | `8b9e94f631e289ca509014aaf4c4918afe39dd0dccc3649dec948b123bb919db` |
| `bot/tests/veilkeeper2/r3-native-npc-spotlight.test.mjs` | `bcd2c3c7db8d5d002a6d315ae5a56861e8b1ba8a6fecfb800d1caa8cfa72ce28` |
| `bot/tests/veilkeeper2/r3-native-response-schema.test.mjs` | `5844d51a828bbd0190af63b34329578fa428b52af639fc96f18d69d452a04040` |
| `bot/tests/veilkeeper2/r3-discord-fear-announcements.test.mjs` | `5ebcb326dbdba6af47004dd8d617c87538615ad959685f83de22a32d2d81613d` |

## NPC repositioning inside weapon reach

The same moving attack qualifies adjacent resulting bands inside the weapon's current reach. The GM can choose an approach or a withdrawal before attacking. Native preview checks the resulting range and the existing directional attack access. The owner keeps control of defense and Armor. The existing private notice gives the resulting range, and the same one-Fear reservation and replay behavior apply.

The full spotlight suite passed 16/16. The added case steps back from Very Close to Close, verifies one spotlight and one Fear across movement and attack, re-reads the range and notice after restart, and completes owner defense and damage. The same fixtures exercise standing and approach attacks. The implementation reuses the existing movement receipt and needs no new data migration. The downgrade instructions above still apply. M.03 remains open for other action families and NPC movement after an action.

| Changed source or test | SHA-256 |
| --- | --- |
| `bot/src/v2/native-npc-spotlight.js` | `769dfea41e76756464e39d14f26b3e5e6c28afe3cf6555eb21b551a936bad806` |
| `bot/tests/veilkeeper2/r3-native-npc-spotlight.test.mjs` | `18fb5b4e0a5d1c32e6a0615949e38bad263b8d39bf7c3c2c383240b3c703de91` |
