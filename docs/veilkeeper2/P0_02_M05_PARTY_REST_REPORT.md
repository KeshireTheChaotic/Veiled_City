# P0-02-M.05 party rest settlement

The retained downtime commands handle projects, and the retained advancement module calculates level-up choices and sheet changes. The rebuild had canonical HP, Stress, Armor, Hope, and Fear stores with no party-rest settlement. This checkpoint adds the settlement in the existing action store and reuses native resource arithmetic, encounter and owner checks, and the established private confirmation format.

The native operation accepts a current GM frame and a private confirmation from each present owner in a quiet scene. It settles up to two personal downtime moves per owner, including Tend to Wounds, Clear Stress, Repair Armor and solo Prepare. Short rests use 1d4 plus Tier for recovery. Long rests clear the chosen pools. The transaction applies Fear once, handles interruptions, and checks three consecutive short rests for the same roster. Choice and dice claims survive uncertain execution. All affected actors and Fear settle in one transaction. [Daggerheart SRD 2.0, p. 52](https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf#page=52)

Five party-rest cases and eight incoming damage regressions passed. The rest tests exercise short and long recovery, interruptions, private choice validation, cap and history, reopening without replay, invalid dice, and rollback after a fault writing the second owner's state. SQLite persistence is real. Source and Discord confirmation inputs use fixtures. One initial fixture run lacked the campaign identity required by the existing encounter reader and passed after the fixture supplied it.

There is no schema or data migration. Existing resource records retain their format. New rest receipts, choice claims and history require the newer runtime to reconcile and enforce sequencing. Use a verified pre-rest snapshot for rollback. M.05 remains open. Next wire conversational offers and private owner controls using the existing proposal and component delivery paths. Then qualify party history across roster changes, loadout and feature refresh, long projects, and advancement reconciliation. Live Discord and populated rollback still need evidence.

| Source or test | SHA-256 |
| --- | --- |
| `bot/src/v2/rules/party-rest.js` | `c2eba5b57f424d6cb0221871829dbb57bbe3ffece1945843227257d37eb6855a` |
| `bot/src/v2/rules/action-store.js` | `d41e76f4861d8de0a9f74f1a0df3e2e44994c8cdeff206bd38a85cf08097dc81` |
| `bot/src/v2/rules/native-resource-plan.js` | `031649fdd290bb64b6c1f54b4d4d4e29ef553ae3226005e8ce3c605ce52dfd53` |
| `bot/tests/veilkeeper2/p0-02-m05-party-rest.test.mjs` | `0aa669aca7430955d43d7b2bff54e680e9ce5af94ceb4462d8e3bb4aa299c7a8` |

## Assisted recovery and joint Prepare

Tend to Wounds and Repair Armor can also target a confirmed rest participant who separately agrees to assisted recovery. Short-rest recovery uses the assisting character's Tier. A joint Prepare move gives each participating owner two Hope within the current cap. Each participating owner confirms that group and uses one of their rest moves. Both effects use the same party settlement and transaction.

The current rest suite passed 6/6. The new case rejects absent recipient consent and an unmatched joint choice, then verifies both assisted resource changes and each owner's two Hope. The interface change adds optional terms to the owner confirmation. Existing personal rest receipts and their replay are preserved.

| Changed source or test | SHA-256 |
| --- | --- |
| `bot/src/v2/rules/party-rest.js` | `f23793ca76a292d6626774f1b2b40b92be7bc9d84a3fc6b4d9c50e7dda7c6e2c` |
| `bot/tests/veilkeeper2/p0-02-m05-party-rest.test.mjs` | `b8c342544efd477e5ae90c2e564411e22a5615f936b4b6acd9fb1c81898b9e53` |

## Private confirmation source

The existing component source bridge accepts a recorded rest confirmation through the same current owner and Discord audience checks. The derived source binds the rest reference and length, selected moves, and assisted recovery permission. Audience drift or changing the decision after authoring the source cannot produce a valid replacement.

Ten current tests passed across party rest, component sources and gold transfer. The rest source intake is ready for a conversational offer and component delivery issuer. Its fixture exercises the bridge with synthetic interaction evidence. The native runtime does not yet deliver rest controls or automatically start or close a rest. There is no new schema or persistence format at this checkpoint.

| Changed source or test | SHA-256 |
| --- | --- |
| `bot/src/v2/component-choice-sources.js` | `88b90a00e66e4fbe484eb30b9c988e9ccad2c75d76253cc6aa9e45ccb1439d38` |
| `bot/src/v2/rules/party-rest.js` | `5cb26eb940032635ae5e58060cfb88743660e6a735b78b38e493d0c31963bb41` |
| `bot/tests/veilkeeper2/r3-component-choice-sources.test.mjs` | `4665b04cf3614a42424c8424935d93ebab1b43638bce00fe7cb721fa3d779226` |

## Rest offer preflight

`previewPartyRestWindow` uses the same GM frame, quiet scene, owner eligibility, and consecutive-rest validation as settlement. It returns the roster for trusted private routing with no resource balances, dice claims, or effects. The six party rest cases and three component source cases passed. The extended rest case verifies that preflight returns only the eligible roster and leaves resources untouched. The conversational issuer and Discord delivery remain open. The preflight adds no storage or migration requirement.

| Changed source or test | SHA-256 |
| --- | --- |
| `bot/src/v2/rules/party-rest.js` | `21918ca94cfe9129e1cf58d3650011e61fb994350def9b182e0ad2f073695cc4` |
| `bot/tests/veilkeeper2/p0-02-m05-party-rest.test.mjs` | `8b1aa16a4e2fe3e618c306e4ddf950310d170ff3114d7ba47067e440b986f364` |
