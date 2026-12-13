# NC6 ordinary inspection timing-candidate review, December 13, 2026

Recommend `e2522593c9cf0fd1a54cce43798167b942f4480d` for the next controlled gameplay qualification. The pin `refs/nc0-candidates/ordinary-inspection-dbdbee45` has tree `1fbf38edbfcae7d82c69ee56727b712c9a3ae721` and runtime tree `7e9aa7ef37549f2b82ba41cd8871cfeba3ba9499`. Its parent `dbdbee45` and the profiling baseline `e55c95c1` have identical executable source, content, SQL and package inputs.

Only `bot/src/v2/rules/owner-action-roll-plans.js` changes. Ordinary plan validation now uses the existing canonical actor read scope inside one synchronous inspection. The existing multi-target attack predicate is equivalent. The scope clones results, rechecks raw ownership/control/sheet/life inputs on repeated reads, invalidates on drift, and reprojects every touched actor uncached before return. It closes in a finally path. The enclosing transaction, dice and asynchronous delivery stay outside that scope. Source/attendance, audience, delivery and exact plan checks continue to run. NC0's saved seven-test summary reports seven passes, zero failures, cancellations or skips, including sheet-owner and audience drift after delivery, private Experience and withdrawal, attack selection and shared continuation. NC0 summary SHA-256 `d4d04171903e8b46eb55238987c9af65faf6780ef71c8d70a860a0c59474112a`. NC6 reused these results and did not rerun the green suite.

Independent Node inspection exited 0. It verified 1,524 Git blobs in each archived arm, evaluator and scope hashes, the common lock hash, pinned dependency versions and read-only SQLite outcomes for all four runs under `nc5-e2522593-profile-mw96wman`. Both arms used the same controlled inputs and finished with ten accepted attempts, seven delivered committed interactions, four published turns, zero unresolved turns and archived process exit 0. The two-reader owner chose once, the other reader was refused, the owner's reply stayed private, the fixed dice settled Success with Fear and raised campaign Fear once, and replay consumed no extra dice. No actual model or Discord calls were present.

| Archived run | Child CPU, ms | Attempt to owner notice, ms | Owner choice to first consequence narrative, ms | Summary SHA-256 |
| --- | ---: | ---: | ---: | --- |
| Baseline 1 | 24312 | 16315 | 9525 | `91249e45f8becea28b3a46408651e21ac32ca552471b4c31e60d7f897427b141` |
| Preview 2 | 16609 | 12379 | 7977 | `9c512c37d8680e7af7cb6b4ce543e675306c56335cf0ff41ed307e4283f07796` |
| Preview 3 | 16610 | 11539 | 7648 | `83740a8dfb577bbf4361c703857ee8511adfe8569c7ba37c9d898d06e9d85b48` |
| Baseline 4 | 24328 | 16471 | 9616 | `f6e0bdc35420948ea9493162073ee7b3623d4896c4a6638b409a53fae88a2d3c` |

The two-per-arm middle averages show about 32% lower child CPU and 27% faster notice delivery in the profiled fixture. This measures a small controlled workflow on one host. Actual Discord/model latency, long-tail timing, broader mechanics and a future combined recovery/runtime pin need their own measurements. No live action, credentials, deployment or release was used.
