# Scene-scoped narrative execution — transport ordering

Completed initial multiplayer concurrency slice. The native Discord message observer reuses KeyedSerialQueue, keyed by campaign and scene, to serialize fresh intake, inference and the complete publication callback. Private and party channels in the same scene share the key; independent scenes remain concurrent. Queued scope changes are rejected instead of silently transferring a player's action to a different actor or scene. Failure releases the queue; shutdown aborts queued work.

Validation: r1-discord-message-observer.test.mjs and r6-native-root.test.mjs, 11/11 passing, no failures or skips, 0.801 s on Node v26.13.0. Mocked Discord, native local stores. No live inference or production changes.

This is a transport serialization foundation, not full spotlight arbitration, player-intention batching, or coordination with all mechanical and NPC-director events. Those remain open under R3/R5/R6.
