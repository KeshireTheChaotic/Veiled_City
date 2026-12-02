# P0-02-M.08 fixed-RNG dice parity

Nine fresh cases compare native dice directly with the retained legacy implementation. The test checks output and the exact number and sides of the dice requested. It covers Hope, Fear, Critical, cancellation of advantage and disadvantage, Help with advantage, disadvantage, a missed GM attack, a tie, natural 20 attack damage and GM reactions. Receipt identities are generated independently. Help with net disadvantage is outside this comparison because it requires adjudication. No legacy test or fixture is used.

All nine cases passed. Run `node --test bot/tests/veilkeeper2/p0-02-m08-fixed-rng.test.mjs` from the rebuild root. The source, test and result hashes are recorded in `P0_02_M08_FIXED_RNG_EVIDENCE.json`.

This adds comparison coverage with no runtime, storage or production changes. Rollback removes only the test and its evidence. P0-02-M.08 remains open for comparison of whole-action settlement and replay, and for mechanics still being implemented in P0-02-M.02 through M.07.
