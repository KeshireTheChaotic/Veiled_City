# Daggerheart Multiplayer Operating Rules
**Visibility: ENGINE — player-readable.**

Use normal Daggerheart Duality Dice, Hope/Fear outcomes, Stress, HP, armor, Experiences, domains, class/subclass features, rest structure, advancement, spotlight play, adversaries, environments, and death rules unless a Veiled City house rule explicitly modifies them.

## Multiplayer assumptions
The Discord session roster is authoritative for who is actively participating. Do not assume absent PCs are present. Do not scale an encounter from campaign membership; use only the active PCs who are actually in the scene.

## Encounter construction
Use `ENGINE/MULTIPLAYER_ENCOUNTER_GUIDE.md` and the bot's Battle Point encounter state. Veiled City no longer contains a separate one-PC encounter mode.

## Investigation
Investigation-critical information cannot be permanently locked behind a single failed roll. Failure may change cost, danger, timing, interpretation, exposure, or route while preserving a path forward.

## Hope and Fear
Hope and Fear remain mechanical and narrative currencies. Fear does not always mean immediate physical damage; in investigative play it can advance exposure, attention, deadlines, suspicion, enemy position, collateral risk, or bargains.

## The Veil
Veil Exposure is tracked from 0–6. Conspicuous supernatural events can increase it; clever containment or credible cleanup may reduce it when fiction supports this.

## Technology and firearms
Magic does not automatically disable modern technology. Firearms use Daggerheart's normal weapon abstraction. Ammunition scarcity can matter in the fiction. Veiled City does not track ammunition or charge ammunition-based reloads, including for printed features such as Six Shot and Reloading. See Modern Equipment.

## Death
Use normal Daggerheart death resolution. The multiplayer lifecycle system handles replacement characters after a death or retirement.

## SRD baseline and authoritative automation
Veilkeeper v3.2 targets **Daggerheart SRD 2.0 (August 25, 2026)**. The rules desk labels answers as RAW, Veiled City House Rule, Homebrew Content, GM Ruling, or Provisional Ruling. Saved human-GM rulings override lower-priority campaign interpretation until replaced.

### Action-roll adjudication

Call for a Daggerheart action roll only when the outcome is uncertain and both success and failure would meaningfully change the story. A trivial action, or one where failure would be boring, succeeds without a roll. Establish the stakes and communicate unavoidable consequences before the player rolls.

Use these Difficulty benchmarks as anchors, not as a substitute for judging the actual obstacle: 5 very easy; 10 easy; 15 average; 20 hard; 25 very hard; 30 nearly impossible. The SRD's Agility leap examples progress from roughly half a character's height at 5, to one height at 10, double at 15, triple at 20, five times at 25, and ten times at 30. Set Difficulty from the established fiction; do not invent missing obstacle dimensions or inflate Difficulty for dramatic emphasis. Use advantage or disadvantage to express relevant situational edges rather than arbitrarily adjusting Difficulty. Against an adversary, use its Difficulty score for attacks and its Difficulty plus a relevant Experience modifier for other action rolls when applicable.

Source: Daggerheart SRD 2.0, pp. 87-89 (local copy: `SRD/31-core-gm-mechanics.md`).
## Spotlight and action economy
Daggerheart does **not** use a mandatory initiative or action-token tracker. The bot records how often each active PC makes an action roll during an encounter only as a **spotlight fairness aid**. It never converts those counts into turns, initiative, or an action limit.

`/vc-roll duality` is treated as an action roll unless `reaction:true` is selected. A reaction roll does not generate Hope/Fear and does not increment spotlight tracking.

Veilkeeper deterministically records the action-roll outcomes, Hope and Fear, and critical recovery defined in Daggerheart SRD 2.0, pp. 47-49 (SRD/11-turn-order-and-action-rolls.md). Apply the actual saved dice outcome and the adjudicated Difficulty; preserve feature-specific exceptions.

## Advancement
Level advancement is validated by `/vc-level level-up`, `/vc-level level-choose`, and `/vc-level level-confirm`.

Apply the advancement rules in Daggerheart SRD 2.0, pp. 53-54 (SRD/15-leveling-up-and-multiclassing.md), including tier achievements, advancement slots, thresholds, domain card acquisition and exchanges, and multiclass restrictions.

Veilkeeper validates choices and creates a pre-level snapshot before committing them. The human table still decides **when** a narrative milestone grants a level.

## Downtime and projects
Between sessions, the GM can open a formal downtime cycle. Players submit recovery, investigation, crafting, ritual, relationship, income/upkeep, surveillance, research, or long-term projects.

Daggerheart rest/recovery effects must follow the SRD rather than arbitrary AI healing. Veiled City project resolution can also advance faction/world clocks, create consequences, and establish new facts, but it may not silently contradict the canon ledger. Private project results remain private; party-visible results can be published to the journal.
