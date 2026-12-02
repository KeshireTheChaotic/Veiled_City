# P0-02-M.04 native gold transfer

The action store now settles a gold transfer between two independently controlled PCs in the same active scene. Both owners must accept the same current terms through verified private component sources. The receipt binds both acceptances and marks them used. Settlement checks the payer's funds and the recipient's carrying limit, then updates both wallet heads in one SQLite transaction.

The controlled test exercised the native component source adapter and the real action database. A single acceptance, altered amount and swapped owners were rejected. Revocation during settlement rolled back both balances and allowed the exact choices to be retried. Replay after restart retained both balances. The transfer and transmutation checks passed 3/3. The native transfer methods currently have no player-facing offer or button workflow.

There was no schema change. The earlier runtime cannot project a balance whose wallet head points to a transfer receipt. Keep the transfer-aware runtime or restore a verified pre-feature snapshot of the paired stores when downgrading. Populated rollback and live Discord remain unverified.

Next wire a source-bound offer through the existing generic action capability. Deliver only the amount and counterpart required by each owner in their own verified private channel. Publish exact terms privately, collect both observed choices with durable delivery and replay guards, and recheck both permissions and the current scene before invoking the native transfer. Add a composed Discord test covering receipt recovery, another owner's interaction and changed publication evidence. Gold awards, purchases, loot and remaining item effects still need qualification.
