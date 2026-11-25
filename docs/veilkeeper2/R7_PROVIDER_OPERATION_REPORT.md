# R7 — Sustained local inference and turn deadline

Completed provider operation slice. The local Ollama factory accepts explicit VK2_CONTINUOUS_LOCAL=1 instead of a lifetime qualification call ceiling. It cannot be combined with VK2_MAX_TURNS and cannot enable uncapped remote inference. Default qualification remains ten calls (1–100 configurable). The approved model, thinking and output settings are unchanged. Existing per-conversation tool/repair limits remain in force.

Native startup passes VK2_TURN_INFERENCE_DEADLINE_MS (default 120000; accepted 1000–600000) to the turn runner. A single abort deadline spans all provider rounds and repairs. Expired rounds do not start another call; late results are not accepted. A cooperative provider timeout follows the existing scoped operational-notice path. Discord authorization/transport is still independently checked; this is not a guaranteed wall-clock deadline for all I/O, nor a live performance qualification.

Validation: 35/35 passing across r1-ollama-provider, r1-provider-budget, r6-native-start and r4-autonomous-publication (7.40 s, Node v26.13.0). Synthetic local transport sustained 101 calls; remote and contradictory configuration blocked. Deadline tested across tool rounds with abort-aware provider and native SQLite publication. No real inference, Discord login, deployment, or baseline modifications.
