# NC5 recovery catalog and owned-source confirmation candidate

The candidate is `4c7742b7de7e1c3628c752e3383adcbbe93fca71` on `nc/05-recovery-source`, based on coordinator `51a62fa5f7251e6e70757148c1e9cc2e73c52382`. It supersedes recovery candidate `5a466729`, which NC6 held after the owned-source discovery probe admitted an explicitly contradictory page and an inactive item.

## Changes

- Six Health and Stamina Potion entries use source-pinned SRD 2.0 recovery descriptors from pp. 80–81. The existing recovery planner still clears the same marked slots with the same dice. The six historical values are retained to check compatibility.
- The registered owned-consumable workflow rejects inactive recovery items and explicit page or house metadata that contradicts the pinned catalog row. Prior inventory that omits these optional fields stays eligible.
- New recovery confirmation terms bind the canonical definition ID, exact catalog row hash and a revision hash of the source and descriptor. The existing terms hash is rechecked before the dice claim and transaction. The committed receipt retains the pinned source metadata. Existing committed replay still returns the original receipt before new activation checks. Pending unversioned offers use the existing stale-offer path and require a fresh preview. Existing in-flight dice holds remain subject to their recorded reconciliation rules.
- The Quick test counts Quick definitions specifically. The registered consumable test checks both eligible historical and canonical instances and denies inactive and wrong-page instances. Existing replay, resource, ownership and cost assertions remain.

## Verification

`node --test --test-timeout=180000 --test-concurrency=2` ran `nc05-quick-descriptor.test.mjs`, `p0-02-m04-consumables.test.mjs` and `p0-02-m04-conditional-consumables.test.mjs`. All 18 passed, with zero failures, skips or cancellations in 123.9 seconds. Node used a process-local fallback for installed package resolution from the original checkout with the same package lock. The fallback did not load runtime source from the original checkout. `git diff --check` passed and read-only priority accounting returned zero drift.

NC6 was asked to qualify this exact source commit, including its original owned-source probe, old committed receipt replay and denial of equal-effect source revision drift before entropy. Independent qualification, renamed fixture admission and populated-state rollback remain open. The coordinator branch did not adopt the candidate and the transfer ledger has no new closures.

## Rollback

The isolated candidate can be left unadopted. If adopted later, revert its two scoped runtime commits in reverse order. Retain the candidate reader or rehearse downgrade against verified paired stores before operating on populated state. The change uses the existing storage schema and adds receipt metadata. Retain prior tests and compatibility data pending independent acceptance.
## Adoption

NC6 commit 7dd8a94b independently accepted exact runtime 4c7742b7. The unchanged discovery probe and affected suites passed 19 of 19. A separate registered fault probe passed for old committed receipt replay and denial of equal-effect source revision drift before a dice claim. The NC5 coordinator fast-forwarded from 51a62fa5 to 0fe98008 and verified that source, tests, content and package files match the independently tested candidate exactly. No other phase or transfer obligation changed status.
