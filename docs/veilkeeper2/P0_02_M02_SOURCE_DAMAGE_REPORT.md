# P0-02-M.02 source-qualified weapon damage checkpoint

Status: **Open / partial**. Local rebuild working tree; no deployment or phase closure.

## Reuse audit and implementation

| Source mechanic | Reference | Generic execution path |
| --- | --- | --- |
| Burning | SRD 2.0 p. 60, Fury Gem | Actual maximum damage die triggers imposed Stress |
| Bonded | SRD 2.0 p. 66, Fusion Gloves | Verified level bonus in existing damage calculation |
| Nonlethal | SRD 2.0 p. 67, Collapsible Baton | Severity marks become mandatory Stress; shared overflow |
| Recursive | SRD 2.0 p. 69, Mobius Orb | Repeat maximum damage dice through existing claimed entropy path |
| Poisonous | SRD 2.0 p. 69, Blackblood Tendril | Recorded Fear result and actual HP marked determine mandatory Stress |
| Scary | SRD 2.0 p. 58 | Existing Stress trigger now honors overflow |
| Imposed Stress | SRD 2.0 pp. 50, 93 | Shared nativeResourcePlan and imposedStressPlan; existing PC single-Stress consequence delegates to same arithmetic |
| Paired | Veiled City content/PLAYER/MODERN_EQUIPMENT.md, Tier 1 secondary weapons | Existing secondary slot/range modifier for Backup Pistol and Folding Knife |
| Ordinary throws | SRD 2.0 p. 55 | Existing structured throw compiler and disposition; supported exact damage profiles remain eligible |

Searches of the native and retained rule trees did not identify an existing executor for the five new named damage features. Existing PC attack preview, damage claim, native roll settlement, resource arithmetic, secondary slot modifier and private outcome publication are reused. No additional AI tool, per-weapon execution handler, dice family, schema or table is introduced. Exact printed weapon stats, not merely feature labels, determine these newly supported source profiles. Source pages and House Rule path are cited alongside their code. Damage and Stress changes share the existing atomic receipt and replay without a new draw. The committed Duality result is supplied by native owner settlement.

The mandatory multi-Stress rule is interpreted as one HP instead of an unaffordable Stress batch (SRD p. 50). Minion defeat remains the separate any-damage passive (p. 94); Nonlethal does not suppress that passive. Recursive has an operational reconciliation hold at 1,000 additional draws, not a gameplay maximum or silently truncated damage. Private notices include actual Stress and overflow marks.

## Local test evidence

New fixture: `bot/tests/veilkeeper2/p0-02-m02-source-damage.test.mjs` (11/11). Latest combined run: 36/36, including new damage fixtures, native mitigation, fixed RNG and group feature policy. The larger owner/weapon regression initiated before the last changes is not final evidence. Live Discord and populated rollback remain unverified.

## Remaining gates

- Audit and extend existing generic eligibility, modifiers and equipment projection for Pompous, Omnipresent, Aimed (SRD and House Rule differ), Dueling, Heavy/Cumbersome/Protective/Brave and related features.
- Qualify reload and attack lifecycle, recovery, conditional damage type, paid Hope/Stress/gold options, multi-target geometry, condition/movement effects, reactions and secondary weapon interactions against exact source rows. Reuse the existing equipment, movement, condition, resource, review and reaction authorities; no duplicate model-facing operations.
- Finish Veiled City Modern Equipment combat profiles including Ready, Control, Binding, Silvered, Doorbuster, Inscribed, Cold Iron, Disruptive, Null and other printed timings. Treat narrative-only terms as narrative; do not create mechanical bonuses absent from the source.
- Qualify more distinct weapon modes than the current 16-operation bound; maintain audience and owner gates. Complete end-to-end native roll and publication tests.
- Resolve overlapping source audit edits before a scoped commit. Other worktree changes were not reverted or staged. Pending attack previews may need reconciliation after switching runtimes; no populated migration/rollback test.

## Working-tree evidence hashes (observed at report creation; not a commit manifest)

- `bot/src/v2/rules/pc-attack.js`: `e454cb77f7d5643f7dbd39b1ce8c6c6b12c149ad8fc78aa7f066d3aca7c32936`
- `bot/src/v2/rules/native-resource-plan.js`: `6323709c53dee2c35ee5675ab8cc35571525283e47899db1a3c74cf2e8baa9a9`
- `bot/src/v2/rules/pc-resources.js`: `3c84eabe11a281e02f006f03508bee83db3e4a1f3bf1b692590d88e107414c96`
- `bot/src/v2/rules/srd-secondary-weapon-profiles.js`: `078374d5b494d3971d57d7d75ea373be937a4d735ac197bd67b224f3ca315424`
- `bot/src/v2/rules/owner-action-roll-plans.js`: `41f6fdb1ec223830e7ba99116f2903b5a282c7704e281980bb423e44b6d01a1c`
- `bot/src/v2/native-roll-narration.js`: `e56a9f687d5c1385e4fb643dcb123dafdf74df2e908e2c4e15ff39bbb9d71bcf`
- `bot/src/v2/discord-roll-commands.js`: `832759ba91d7ef8ebf6d0ba9d80d45c53c438d68c331ff79a69a102e266ab042`
- `bot/tests/veilkeeper2/p0-02-m02-source-damage.test.mjs`: `97b225b1f2c769b2b6f7f729e9d2238ed72e18fd3dd3d728f6f5ce2ccc529245`
- `content/SRD/20-equipment-and-weapons.md`: `068943675f458ea3241618eef02216df33ea82e64f4dceb7f31ed77c46077dd2`
- `content/SRD/12-combat-stress-attacking.md`: `344dddf90ad6904c3918d308914d6a4c53547d4666f3655d4868dd3aa9f03403`
- `content/SRD/32-adversaries-and-environments-rules.md`: `a0e0d70ef2c1e414e8ad200081455eedee7faee7f71a21fbb34383ba39738cfd`
- `content/PLAYER/MODERN_EQUIPMENT.md`: `e08f4e4cb0e54985f19c943e8a7d8b17aab78362f6b827e3607d5621dce00748`
