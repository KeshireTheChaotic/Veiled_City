# P0-02-M.03 NPC movement conditions

NPC spotlight movement now reads current native and ancestry-qualified historical conditions in the same transaction as its range update and Fear spend. The shared movement rules hold Restrained NPCs, including when a condition changes before commit. The GM sees only moves that pass native preview. A relative range change does not establish actual travel distance, so an active distance cap requires further adjudication before this path offers movement.

The NPC spotlight suite passed 7/7 and the targeting and historical condition suites passed 19/19. The new regression supplies a controlled historical window and verifies that a condition appearing after writes rolls back the range change, Fear spend and receipt. The existing movement and attack transport tests use controlled Discord fixtures. Source and log hashes are in `P0_02_M03_NPC_MOVEMENT_EVIDENCE.json`.

The implementation shares the existing encounter, condition and spotlight stores. It adds no schema or event fields. Existing committed moves remain replayable. Reverting the code requires no stored-data conversion. Remaining movement work includes movement bundled with an action, wider NPC repositioning, and updating all affected distances in a scene with multiple observers. P0-02-M.03 remains open.
