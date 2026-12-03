# P0-02-M.02 populated attack discovery

The existing weapon attack planner and structured roll decision now group crowded lists by weapon mode. A single choice carries the primary contacts and the eligible secondary targets for each primary. The model selects a current contact. Native validation checks the exact pairing, restores the existing request terms, and prepares the same owner roll control. Visible-target discovery continues above 16 contacts. Full movement still requires a separate complete range frame.

One encounter with 17 observed targets and one unobserved adversary passed. The test verifies normal and Bouncing preparation, validates the provider schema, rejects an unlisted target and an invalid repeated primary, and verifies that preparation does not create a roll or mark Stress. The intent and response schema suites passed 13/13, with one additional paired-target case passing separately. The prior 47-case weapon complement finished green on the earlier snapshot. The newer broad weapon run is tracked in the handoff. The populated test uses SQLite and fixture Discord transport.

The grouped options exist only during discovery. The selected roll uses the existing saved request shape. No schema migration is needed. Remaining M.02 work includes other printed weapon features and any encounter whose number of distinct weapon modes and other operations exceeds the native decision budget. Live Discord and populated campaign rollback remain unverified.

| Changed file or local result | SHA-256 |
| --- | --- |
| `bot/src/v2/native-intent-adjudication.js` | `4260d70a30e8b4358aa6d5e5b7c89f245a292b259c66593c9d47b9e9dffee8cb` |
| `bot/src/v2/native-no-roll-authority.js` | `66ae82d589a004dc43b8ceea9d4d5829ea72d3afdbaefe84006dd9338037eea7` |
| `bot/src/v2/native-response-schema.js` | `57cfc55ea3e77391c6acdfa4b85a16b2ebdd1a5b97c725490b88789233dfea85` |
| `bot/tests/veilkeeper2/r3-native-intent-adjudication.test.mjs` | `ff2ff8f4cbbcec0c3767ac173d4673c9f6c7fb97e4d6b45f691829960e5b28a4` |
| `bot/tests/veilkeeper2/r3-native-pc-attack.test.mjs` | `d74659d2f16b678555dccbdbb99f5226c449cdc946bd010ca9f109494772dd63` |
| `.reports/p0-02-m02-populated-paid-attack.txt` | `49da6381841ca5e0d9093e66dfd263a89997d4f010d6814306a0eeef3f7201d5` |
| `.reports/p0-02-m02-weapon-complement-171e4aa2.txt` | `755c4eaa7827b441b1733dbb883e432ef83a80b6c894ef46d64ebef85b4ba5cc` |
