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
