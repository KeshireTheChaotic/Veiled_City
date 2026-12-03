# P0-02-M.08 fixed-RNG dice parity

Nine fresh cases compare native dice directly with the retained legacy implementation. The test checks output and the exact number and sides of the dice requested. It covers Hope, Fear, Critical, cancellation of advantage and disadvantage, Help with advantage, disadvantage, a missed GM attack, a tie, natural 20 attack damage and GM reactions. Receipt identities are generated independently. Help with net disadvantage is outside this comparison because it requires adjudication. No legacy test or fixture is used.

The matrix now also compares equipped damage terms with negative, zero and positive modifiers, and adversary HP marks at and around thresholds. For equipment, the legacy comparison reads the weapon portion of its PvP terms calculator. It does not compare PvP targeting or consent. All 13 cases passed. Run `node --test bot/tests/veilkeeper2/p0-02-m08-fixed-rng.test.mjs` from the rebuild root. The source, test and result hashes are recorded in `P0_02_M08_FIXED_RNG_EVIDENCE.json`.

This adds comparison coverage with no runtime, storage or production changes. Rollback removes only the test and its evidence. P0-02-M.08 remains open for comparison of whole-action settlement and replay, and for mechanics still being implemented in P0-02-M.02 through M.07.

## Stored roll settlement

Five more comparisons use the retained legacy `applyRollOutcome` path with its SQLite schema and the rebuild's action store. The same prescribed faces cover a Hope failure, Fear success, Critical Stress clearing, a Critical at the Hope cap with no Stress, and Fear at the campaign cap. The cases compare saved metacurrency, Stress, total, Duality, and spotlight count. Cold replay on the rebuild returns the same receipt and leaves resources and spotlight count unchanged. The legacy comparison runs its original outcome once.

All 27 action-roll settlement cases passed, including the five comparisons. The original 13 arithmetic cases also passed in the weapon regression checkpoint. This adds test coverage only. Comparisons of complete damage, defenses, reactions, later mechanics, and populated campaign migration remain open.

| Evidence file | SHA-256 |
| --- | --- |
| `bot/tests/veilkeeper2/r3-action-roll-settlement.test.mjs` | `6b08d4b85dbc4146287a1343b0ffac604c6093d027f4bf71e6f83a86cc2ade4f` |
| `bot/src/roll-collaboration.js` | `9375a0dca88671b9427ce28b287bbbad98ba47ef745a9eb0cecf8217c4f0a4f9` |
| `bot/src/frameworks/daggerheart/roll-collaboration-rules.js` | `cecf0c0dd710f57c3d884c41d2bc96fc3cf881aa3c434b610fdcf12e1a30d094` |
| `bot/src/v2/rules/action-roll-settlement.js` | `7fc4252bd1e253856ce79ac77b9672a4be8563df05aac517c10693b35cf092b3` |

## Saved incoming damage and Armor

The existing legacy incoming-attack fixture now runs four comparisons against the rebuild's real action store. Both roll with the same prescribed die faces. The legacy path prepares the attack, records owner defense decisions and saves the effect. The rebuild rolls native dice and commits damage with an exact owner Armor input through the native damage store. Comparisons cover Critical damage reduced with Armor, half damage rounded before thresholds and then reduced with Armor, immunity, and final HP opening a pending owner death move. They match HP marks, HP, Armor Slots, resisted damage and death eligibility. The rebuild replays each saved result across SQLite reopen.

The suite passed 13/13, including four new comparisons and nine legacy regressions. These checks qualify dice and saved damage outcomes. The rebuild inputs are supplied by fixture readers, so this comparison leaves live Discord, end-to-end incoming defense source production, and wider reactions outside its evidence. The checkpoint adds test coverage and requires no data changes or migration. M.08 stays open for remaining reaction, defense and later mechanic comparisons.

| Evidence file | SHA-256 |
| --- | --- |
| `bot/tests/ai-gm-2026-10/rf03-f01-c12.test.mjs` | `f5860193abea63a2ed38805c221e211224f1af5327362034ce2f4bdf20b8983d` |
| `bot/src/frameworks/daggerheart/incoming-attack-rules.js` | `b234b51bd2a12fc0c4091bf0ec2677dff4e73a30f4e2b7bdc202313720a951ea` |
| `bot/src/v2/rules/incoming-damage.js` | `e1a92bef55fe4bc47f1cee16b6fed4017d37a44bbbf74c8dff11f8e259909f7c` |
| `bot/src/v2/rules/action-store.js` | `1374833ed312a2ae03639d68f05a3e7ca84c23c51efcf8ac843a5f999a4cb563` |
