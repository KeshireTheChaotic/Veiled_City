# NC5 isolated rest recovery candidate

Coordinator base fa3ff82ab05eebf92b40e181e4e2856e931fddae (cohort implementation 8b211e43, registered evidence fa3ff82a). Reviewed NC6 d62e4235, NC2 ba38fbdb rest proposal and NC5 reserved audit checkpoint 16. NC6 has not yet independently accepted the cohort candidate. Do not merge or advance dependent shared integration before acceptance. Prepared a separate detached worktree at C:/Users/Keshi/.codex/worktrees/nc5-rest-candidate-fa3ff82a/rebuild, commit 2e50b117ea6dc49bc84fffdb13f06cfbd0a17b6a, party-rest.js blob 533922d80f666dbc8e1286f48b5f9218aa1bdfad. Only one production file changed in that isolated commit. No coordinator runtime change, no competing lane writes.

## Scope

SRD 2.0 pp.52-53,73,75,81-82: reuse existing markedSlotRecoveryPlan for ordinary short/long rest clears, Sweet Moss, Pipeweed, automatic Self-Healing Armor/owned loot and Sleeping Sap on completed long rest. Keep Hope Prepare and exact paid craft Stress separate; preserve first-positive HP-clear rider, exact combined clear, attendance, ally/joint owner choice, interruption, move entitlements, rest receipt and recall ancestry, wakeAfterAvoidDeath, current Fear and project timing. No new mechanics, entropy, receipt fields, source admission, rest refresh/expiry or general recovered-PC eligibility changes. Use zero-normalized cleared values in newly composed paths and retain no-op guards on automatic recovery. Exact HP rider combined debit remains the existing nativeResourcePlan.

## Actual verification

Node 26.13.0, existing dependency junction, unchanged package-lock SHA256 0FC4F873DCD5A0CBCC7879D7D9F9737FB98F13729D469A8762230904C6DB1D61. Actual edited source in isolated worktree, no ESM override.

node --test --test-name-pattern='short rest applies|interruption grants|fourth consecutive|party rest history|Self-Healing Armor|public confirmation|failure updating|assisted recovery|rest offer stages|revoked offer|offer settlement|correct a pending|unconscious Avoid Death|completed long rest wakes|private rest loadout|automatic long-rest project|project progress|automatic owned loot|owned loot ambiguity|completed rest receipts|later GM interruption|rolled project entitlements|crafting consumes|rest consumables supplement|Mnemonic Gum: confirmed' bot/tests/veilkeeper2/p0-02-m05-party-rest.test.mjs

25 passed, 0 failed/skipped/cancelled, 4142.0528 ms, exit 0. No test additions or edits. Native database and confirmation, attendance/interruption, resource caps, rollback and receipt replay controls. Earlier process-local audit 25/25 not counted as additional cases. Asynchronous conversational/Discord fixture tests, full migration, actual inference and independent NC6 rest qualification not run. Existing NC6 cohort predecessor evidence does not accept 8b211e43; coordinator's 45 distinct candidate cases remain scoped. Accounting zero drift.

## Handoff

After NC6 accepts cohort candidate, verify current coordinator parent and exact candidate blob/dependencies before adopting only the isolated rest source commit (cherry-pick 2e50b117ea6dc49bc84fffdb13f06cfbd0a17b6a or reviewed equivalent). Reuse unchanged exact-source evidence if dependencies remain identical; rerun only affected changes and any additional required registered coverage. Then independent NC6 rest acceptance; separate lifecycle expiry and reaction ordering, broader rest/advancement and recovered-full-HP eligibility, source admission, narrative and mixed-target gates remain open. No transfer closure, handler retirement, production launch or release. Detached worktree retained for reproducibility; rollback by not adopting this candidate or reverting its one-file commit after adoption. Reserved NC5 audit report untouched.
