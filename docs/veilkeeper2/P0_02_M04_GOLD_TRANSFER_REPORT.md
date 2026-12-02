# P0-02-M.04 native gold transfer

The action store now settles a gold transfer between two independently controlled PCs in the same active scene. Both owners must accept the same current terms through verified private component sources. The receipt binds both acceptances and marks them used. Settlement checks the payer's funds and the recipient's carrying limit, then updates both wallet heads in one SQLite transaction.

The controlled native test exercised the component source adapter and the real action database. A single acceptance, altered amount and swapped owners were rejected. Revocation during settlement rolled back both balances and allowed the exact choices to be retried. Replay after restart retained both balances. The transfer and transmutation checks passed 3/3.

There was no schema change. The earlier runtime cannot project a balance whose wallet head points to a transfer receipt. Keep the transfer-aware runtime or restore a verified pre-feature snapshot of the paired stores when downgrading. Populated rollback and live Discord remain unverified.

## Private offer and controls (2026-12-02)

`native-gold-transfer-offers.js` composes the native transfer into ordinary play under the `economy` family. A payer's explicit private declaration ("I hand Ivo two handfuls of gold") is offered through the generic action capability, one option per present PC of another owner with a verified private channel; the model supplies only the recipient, the whole number of handfuls and the exact quote. The offer publishes one private control to each owner (payer: confirm gift; recipient: accept gold). Each press is recorded as that owner's observed `gold_transfer` component decision; the first acceptance per side is final. The second acceptance commits `commitGoldTransfer` inside the scene queue, after the offer terms preview identically (balances, capacity, presence, owners).

Composition test `p0-02-m04-gold-transfer-offers.test.mjs` 1/1: offer from natural speech; controls in both private channels; wrong owner, an altered control and a single acceptance move nothing; a changed payer balance makes the offer stale; the second acceptance settles 9→7 and 9→1 bag 1 handful; restart and repeated presses do not pay twice. Existing transfer and weapon swap suites 2/2; native root and scaffold 10/10. Live Discord remains unverified.
## Delivery revalidation

Before settling both saved choices, the Discord workflow refetches each private control and revalidates its audience and exact acceptance. If an earlier control was changed after its owner accepted, the transfer stays unsettled. Once the original controls are again verifiable, a fresh press can resume the same saved choices. The controlled composition check passed with an edited first control, no balance changes, restoration and retry after restart, and no duplicate debit.

Reviewed source SHA-256 `7623063872b25eca266f6a9255d0639230079992c12d7f855a54032ee6e571d3`. Composition test SHA-256 `ccf4f949f3cfffb9cd56f737933c965c136c2f055da1f66227c6cb9776450c6c`. Gold awards, purchases, loot and remaining item effects still need qualification.
