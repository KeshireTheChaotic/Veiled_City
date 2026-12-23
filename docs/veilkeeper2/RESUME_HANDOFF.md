# Veilkeeper 2 — Resume here

Updated 2026-12-23. [PRIORITY_ITEMS.md](PRIORITY_ITEMS.md) holds the parent backlog, [PRIORITY_WORK_PACKAGES.md](PRIORITY_WORK_PACKAGES.md) the work packages, [NC_CONTRACTS.md](NC_CONTRACTS.md) the current rules of the native runtime, and [DEFAULT_RUNTIME.md](DEFAULT_RUNTIME.md) startup. Earlier progress entries are archived unchanged in the [December 22 handoff](archive/checkpoints/2026-12-22-native-consolidation/RESUME_HANDOFF.md); links inside that copy are relative to this folder.

## Current NC consolidation handoff

Branch consolidation is complete. Continue on `rebuild/veilkeeper2-audience-first`. ChatGPT sign-in is the provider, with 25 calls per session by default.

**Playable now, in simulated multi-player sessions with real ChatGPT and the production character sheets:**

- The Opening Director brings unrelated characters together by coincidence.
- The GM decides when a roll is needed, including for improvised actions, a character who is alone, and attacks on someone already down.
- Fights start when the story turns hostile. In a shared channel everyone sees the dice and results, and only the acting player can click.
- After a failed roll or a roll with Fear, an enemy can answer with one attack at no Fear cost. If that enemy falls or loses its reach first, the attack ends and the player is freed.

The rules and known limits are in [pop-up combat](NC_CONTRACTS.md#pop-up-combat-owner-rulings-2026-12-18).

**Verification:** 390 of the 485 test files were run, including all 388 that load code changed after `e4b250b9`. 2,549 tests passed. 69 failed, each the same way on `e4b250b9`; 21 of those were outdated resume and backup tests, since repaired or replaced, which leaves 48. Two others failed only because of the test run: a database lock in `r3-feature-usage` under heavy load, and a case in `r7-guild-runtime-lease` that depended on the starting folder, since fixed. Both pass when run on their own. In live fights 24 and 25, with real ChatGPT and three production characters, enemies attacked, players defended and every turn resolved.

**Restart and backup:** a normal restart, a bot killed mid-game and a restored backup all keep the campaign, and a paid Hope cost is not charged again. Tests: `r7-runtime-resume`, `nc05-fresh-native-runtime` (including the backup command in [DEFAULT_RUNTIME.md](DEFAULT_RUNTIME.md)), `r2-snapshot-acceptance` and `p0-02-m04-equipment-snapshot-restoration`.

**Known issues, all present before this work:**

- 20 paid damage-rider cases for attacks between players fail in `r3-native-no-roll-authority`.
- Smaller groups fail in `r3-native-encounter-director` (4), `r3-native-owner-action-roll-plans` (4), `r3-autonomous-fear` (6), `r3-native-world-registration` (4), `r3-group-reaction-trigger` (2), `r3-discord-incoming-defense` (1) and `r3-native-pc-attack` (1).
- One case each fails in `nc02-aggregate-preattack-capture`, `nc02-recovered-paid-gm-adjudication`, `nc02-recovered-paid-plan`, `nc05-recovered-plan-source-replay`, `r2-statement-capture` and `r5-scene-opening-director`. The causes have not been traced.
- Blighting Strike and Pick and Pull have no card rules. The production content folder differs from the repository copy.

**Next:** a live fight in the Discord test channel, then add late arrivals to a running encounter and replace the engine wording players see after a roll.

NC7-01 (live play) and NC7-02 (independent acceptance and deployment authority) stay open. No production deployment is authorized.

## Accounting

- Priority accounting: 11 parent gates closed, 4 partial, 0 outstanding; 61 tracked child packages (56 closed, 0 in progress, 3 open, 2 superseded); unchanged by the December combat work.

## Operating constraints

- Keep saved game data, journals and receipts. Never erase to retry, resend blindly or redraw recorded dice. See [DEFAULT_RUNTIME.md](DEFAULT_RUNTIME.md).
- Live Discord testing is limited to the test guild and `#gm-log`. See the [live runbook](LIVE_QUALIFICATION_RUNBOOK.md).
- Never print, read out or copy tokens.
- Run only the tests that cover the code you changed (owner instruction, 2026-12-23).
- Read AGENTS.md and the four core specs before architecture changes. No merge into `codex/clean-ai-gm-2026-10`.
- Check `git status` and `git log` before editing, and leave other sessions' uncommitted files alone.
