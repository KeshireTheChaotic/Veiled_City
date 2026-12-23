# P0-02-M.03 - recovery-dependent movement checkpoint (2026-12-04)

## Rule basis and reuse audit

SRD 2.0 pp. 51-52 (local `content/SRD/13-maps-range-movement-conditions.md`): a PC under pressure may move within Close as part of an action roll; Restrained prevents movement but not acting from the current position; a temporary condition can be cleared by its qualified recovery action. This adds ordering and dependency to the existing movement and recovery, not a new action, condition, cost or roll. Veiled City owner control and dice integrity: `content/ENGINE/MULTIPLAYER_GM_RULES.md`.

Existing native standalone movement, owner attack movement before/after, ordinary bundled recovery, NPC standalone/approach/reposition and explicit peer ranges already cover those mechanics. The isolated Hooked experiment at `ce9dd63d` is not merged into the rebuild and only updates one pair; do not treat that as multi-actor forced-movement coverage.

## Implemented

- The existing owner action plan accepts a declared recovery-dependent Close movement after successful recovery. The ordinary legal bundled-movement branch is unchanged and still applies on a failed recovery.
- Preview uses the exact current recovery receipt to project clearance of only that condition. It does not modify state, grant publication authority, bypass any other condition, or accept arbitrary movement overrides. Actual settlement checks the real condition window, range ancestry and owner authority after the clear.
- The existing closed intent grammar restricts success-dependent timing to recovery and complete current range updates. The existing immutable roll plan, owner choice, settlement and replay receipts govern both effects. No new storage, tool or dice family.
- The private roll result reports both the cleared condition and movement in committed order.

## Qualification

- Owner action plan fixed-dice suite filtered to bundled and success-dependent movement: 4/4 passed. Includes normal recovery movement on failure, success-dependent movement on success, and no movement on failure; SQLite restart and replay are checked.
- Intent and response-schema suites: 17/17 passed, including conditional timing accepted only for a recovery, illegal distance and incomplete bands rejected.

- Default-root mocked Discord runtime: ordinary bundled recovery and success-dependent recovery passed on the initial run (2/3); failed recovery preserved position, but the fixture rejected the additional qualified GM group-reaction options and caused a deferred consequence. Corrected the fixture to permit those options in a bundled encounter while retaining exact ordinary options and checking actual settlement. The failed-recovery rerun passed 1/1, including GM consequence, restart/replay, no movement, and retained condition. All three selected scenarios qualified across the two runs.
- Priority accounting write/check: zero drift. Scoped git diff --check: no whitespace errors.

## Remaining gates (M.03 stays open)

- Source-qualified forced movement (including Hooked, SRD pp. 66-69 and Veiled City Modern Equipment / Spirit Chain) must use complete affected pair ranges and a verified effect/choice; no arbitrary displacement from incomplete geometry.
- NPC movement after another action; movement bundled with other supported action/feature families, including peer attack movement with renewed sight.
- The current delivered recovery fixture is Vulnerable. A real Restrained clearance path still needs source qualification and end-to-end evidence; Null Foam has its own until-freed duration and is not implicitly changed into an ordinary temporary condition.
- Live Discord, actual-model requalification and populated rollback not performed. No mixed commit because the rebuild contains extensive concurrent edits.
