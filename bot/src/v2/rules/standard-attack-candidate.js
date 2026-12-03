import {createHash} from 'node:crypto';
import {diceSpec} from './dice.js';
import {RANGE_BANDS} from './encounter-state.js';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const standard = /^.+?\s*[—–]\s*(Melee|Very Close|Close|Far|Very Far)\s*[—–]\s*(\d+d\d+(?:[+-]\d+)?)\s+(physical|magic)$/u;
export const standardAttackRange=description=>standard.exec(description??'')?.[1]??null;

/** Compiles the existing Fear coordinator's candidate from native readers.
 * Target access and all contextual modifiers require a complete native rules
 * reader. Its inputs and output stay inside the GM rules runtime. */
export function createStandardAttackCandidateReader({opportunityReader, encounter, encounterOptions, readActorSnapshot, readAttackContext}) {
  const catalog = encounterOptions?.catalog;
  if (typeof opportunityReader?.read !== 'function' || typeof encounter?.inspectEncounterNpc !== 'function' ||
      typeof encounter?.inspectEncounterRange !== 'function' || typeof catalog?.findAdversary !== 'function' ||
      typeof readActorSnapshot !== 'function' || typeof readAttackContext !== 'function') {
    throw new TypeError('Native standard attack source readers required');
  }

  function capture(campaignId, requestRef) {
    const {sceneId, owner, npc, request, decision} = opportunityReader.read(campaignId, requestRef);
    if (request?.campaignId !== campaignId || request.id !== requestRef || request.sceneId !== sceneId ||
        !['awaiting_player_roll', 'npc_spotlight'].includes(request.status) || request.rollRef !== null || owner?.kind !== 'pc' ||
        owner.campaignId !== campaignId || owner.sceneId !== sceneId || owner.status !== 'active' ||
        owner.id !== request.actorId || owner.controlRole !== 'owner' || owner.ownerUserId !== request.ownerUserId ||
        owner.controllerUserId !== owner.ownerUserId || owner.controlRevision !== request.controlRevision ||
        typeof owner.revision !== 'string' || !owner.revision || npc?.kind !== 'npc' ||
        decision?.status !== 'gm_action_ready' || decision.issuer !== 'native_gm_decision' ||
        decision.campaignId !== campaignId || decision.sceneId !== sceneId || decision.requestRef !== requestRef ||
        decision.npcId !== npc.id || decision.targetActorId !== owner.id || decision.feature !== 'standard_attack' ||
        decision.operation !== 'commit_adversary_attack' || decision.printedFearCost !== 0 ||
        decision.experienceRef !== null || decision.advantage !== false || decision.disadvantage !== false) {
      throw new Error('Current native standard attack decision and pending owner request required');
    }
    const attacker = encounter.inspectEncounterNpc(campaignId, sceneId, npc.id, encounterOptions);
    const range = encounter.inspectEncounterRange(campaignId, sceneId, npc.id, owner.id, encounterOptions);
    const profile = catalog.findAdversary(attacker.profileRef);
    const attack = standard.exec(profile?.template?.standard ?? '');
    const printedBonus = profile?.template?.attack;
    if (!attack || !/^[+-]?\d+$/.test(String(printedBonus)) ||
        profile.sourceHash !== attacker.profileHash || hash(profile.template) !== attacker.profileHash ||
        attacker.actorId !== npc.id || attacker.hp.current <= 0 || range.encounterId !== attacker.encounterId ||
        !RANGE_BANDS.includes(range.band) || RANGE_BANDS.indexOf(range.band) > RANGE_BANDS.indexOf(attack[1])) {
      throw new Error('Living native adversary, exact attack profile and legal range required');
    }

    const target = readActorSnapshot(campaignId, owner.id);
    const {evasion, thresholds, resources, death_state: deathState} = target?.data ?? {};
    const {major, severe} = thresholds ?? {};
    const hp = resources?.hp;
    if (target?.actorId !== owner.id || target.ownerUserId !== owner.ownerUserId || target.status !== 'active' ||
        target.controlRevision !== owner.controlRevision || (deathState != null && deathState.status !== 'recovered') ||
        ![evasion, major, severe, hp?.current, hp?.max].every(Number.isSafeInteger) ||
        evasion < 1 || major < 1 || severe < major || hp.current < 0 || hp.current >= hp.max) {
      throw new Error('Current attackable PC with native Evasion and thresholds required');
    }

    const context = readAttackContext(structuredClone({campaignId, sceneId, requestRef, attacker, target, range, decision, damageType: attack[3]}));
    const defenses = context?.defenses;
    const attackBonus = Number(printedBonus) + context?.bonus;
    if (context?.complete !== true || context.targetAccessible !== true || !digest(context.evidenceHash) ||
        !Number.isSafeInteger(context.bonus) || !Number.isSafeInteger(attackBonus) ||
        typeof context.advantage !== 'boolean' || typeof context.disadvantage !== 'boolean' ||
        context.advantage && context.disadvantage || !defenses ||
        Object.keys(defenses).sort().join(',') !== 'armorAllowed,armorReduction,resistance,sourceRef' ||
        !['none', 'half', 'immune'].includes(defenses.resistance) || ![1, 2].includes(defenses.armorReduction) ||
        typeof defenses.armorAllowed !== 'boolean' || typeof defenses.sourceRef !== 'string' || !defenses.sourceRef) {
      throw new Error('Complete native attack access, modifiers and defense context required');
    }
    const {count,sides,mod}=diceSpec(attack[2]);
    const damageBonus=context.damageBonus??0,damageModifier=mod+damageBonus;
    if(!Number.isSafeInteger(damageBonus)||!Number.isSafeInteger(damageModifier))throw new Error('Verified native damage modifier required');
    const damageExpression=damageBonus===0?attack[2]:`${count}d${sides}${damageModifier>=0?'+':''}${damageModifier}`;
    return {
      id: 'standard-attack:' + hash([campaignId, requestRef, decision.id]), campaignId, sceneId, requestRef,
      decisionRef: decision.id, actorId: owner.id, ownerUserId: owner.ownerUserId, controlRevision: owner.controlRevision,
      npcId: npc.id, sourceRef: request.sourceRef, sourceRevision: request.sourceRevision, targetRevision: owner.revision,
      encounterRevision: attacker.encounterId, statblockRevision: profile.sourceHash,
      ruleFingerprint: hash([attacker, target, range, decision, context]),
      damageExpression, damageType: attack[3], attackBonus, evasion, major, severe,
      advantage: context.advantage, disadvantage: context.disadvantage, defenses: structuredClone(defenses)
    };
  }

  return function readCandidate(campaignId, requestRef) {
    const candidate = capture(campaignId, requestRef);
    if (hash(capture(campaignId, requestRef)) !== hash(candidate)) throw new Error('Native standard attack evidence changed');
    return candidate;
  };
}
