// Rule reference (native audit):
// SRD 2.0 pp. 47-51: attacks, damage, criticals and range
// p. 53: rerolls, stacking, costs
// pp. 55-69: weapon features
// pp. 93-94: adversaries/Minions. Veiled City content/PLAYER/MODERN_EQUIPMENT.md: printed weapon profiles.
import {createHash} from 'node:crypto';
import {incomingDefenseTermsValid} from './incoming-damage.js';
import {diceSpec} from './dice.js';
import {damageDiceDefenseSources} from './weapon-damage-dice-defense.js';
import {armorAttackDefense,armorAttackStress,armorHpMarkStress} from './srd-armor-profiles.js';
import {readFileSync} from 'node:fs';
import {hordeDamageExpression} from '../../frameworks/daggerheart/standard-damage-passives.js';
import {RANGE_BANDS} from './encounter-state.js';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const standard = /^.+?\s*[—–]\s*(Melee|Very Close|Close|Far|Very Far)\s*[—–]\s*(\d+d\d+(?:[+-]\d+)?)\s+(physical|magic)$/u;
export const standardAttackRange=description=>standard.exec(description??'')?.[1]??null;

/** SRD 2.0 pp. 93-94; Veiled City ADVERSARY_COMPENDIUM.md: Horde (X).
 * Reuse the retained marked-HP damage calculator and the packaged operation
 * descriptors. Never infer a reduced expression from the creature's role. */
export function nativeHordeDamage(profile,attacker,normal){
 if(profile?.template?.type!=='Horde')return normal;
 const {template,sourceHash,profileRef}=profile;
 if(hash(template)!==sourceHash||attacker.profileHash!==sourceHash||attacker.hp?.max!==template.hp)
  throw Error('Current Horde profile and HP required');
 const data=JSON.parse(readFileSync(new URL('../../frameworks/daggerheart/native-feature-operations.json',import.meta.url),'utf8'));
 if(data.version!==1||data.authority!=='native_source_pinned_operations')throw Error('Current Horde operation inventory required');
 const rows=data.entries.filter(e=>e.native_handler==='horde_marked_half_damage'&&e.feature.startsWith(profileRef+':'));
 if(!rows.length){
  if(template.features.some(f=>/^\*?\*?Horde \(/.test(f)))throw Error('Printed Horde damage requires source qualification');
  return normal;
 }
 const [row]=rows;
 if(rows.length!==1||row.template_hash!==sourceHash||template.features.filter(f=>hash(f)===row.source_hash).length!==1||
  row.operation?.kind!=='damage_expression'||Object.keys(row.operation).sort().join(',')!=='kind,marked_half_expression')
  throw Error('Exact printed Horde operation required');
 return hordeDamageExpression({hp_current:attacker.hp.current,hp_max:attacker.hp.max},normal,row.operation.marked_half_expression);
}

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

    // Veiled City ADVERSARY_COMPENDIUM.md, Wraith Pack / Many Deaths (HR01):
    // distinguish these verified unrolled opportunities from a completed PC Fear roll.
    const context = readAttackContext(structuredClone({campaignId, sceneId, requestRef, attacker, target, range, decision, damageType: attack[3],opportunityStatus:request.status}));
    const defenses = context?.defenses;
    const attackBonus = Number(printedBonus) + context?.bonus;
    if (context?.complete !== true || context.targetAccessible !== true || !digest(context.evidenceHash) ||
        !Number.isSafeInteger(context.bonus) || !Number.isSafeInteger(attackBonus) ||
        typeof context.advantage !== 'boolean' || typeof context.disadvantage !== 'boolean' ||
        context.advantage && context.disadvantage || !incomingDefenseTermsValid(defenses)) {
      throw new Error('Complete native attack access, modifiers and defense context required');
    }
    const damageDiceDefense=damageDiceDefenseSources(target.data),preAttackDefense=armorAttackDefense(target.data),attackStress=armorAttackStress(target.data,range.band),hpMarkStress=armorHpMarkStress(target.data);
    const printedDamage=nativeHordeDamage(profile,attacker,attack[2]);
    const {count,sides,mod}=diceSpec(printedDamage);
    const damageBonus=context.damageBonus??0,damageModifier=mod+damageBonus;
    if(!Number.isSafeInteger(damageBonus)||!Number.isSafeInteger(damageModifier))throw new Error('Verified native damage modifier required');
    const damageExpression=damageBonus===0?printedDamage:`${count}d${sides}${damageModifier>=0?'+':''}${damageModifier}`;
    return {
      id: 'standard-attack:' + hash([campaignId, requestRef, decision.id]), campaignId, sceneId, requestRef,
      decisionRef: decision.id, actorId: owner.id, ownerUserId: owner.ownerUserId, controlRevision: owner.controlRevision,
      npcId: npc.id, sourceRef: request.sourceRef, sourceRevision: request.sourceRevision, targetRevision: owner.revision,
      encounterRevision: attacker.encounterId, statblockRevision: profile.sourceHash,
      ruleFingerprint: hash([attacker, target, range, decision, context]),
      damageExpression, damageType: attack[3], attackBonus, evasion, major, severe,
      advantage: context.advantage, disadvantage: context.disadvantage, defenses: structuredClone(defenses),
      ...(damageDiceDefense.length?{damageDiceDefense}:{}),...(preAttackDefense?{preAttackDefense}:{}),...(attackStress?{attackStress:{...attackStress,resourceRevision:attacker.resourceRevision}}:{}),...(hpMarkStress?{hpMarkStress:{itemId:hpMarkStress.itemId,itemHash:hpMarkStress.itemHash,resourceRevision:attacker.resourceRevision}}:{})
    };
  }

  return function readCandidate(campaignId, requestRef) {
    const candidate = capture(campaignId, requestRef);
    if (hash(capture(campaignId, requestRef)) !== hash(candidate)) throw new Error('Native standard attack evidence changed');
    return candidate;
  };
}
