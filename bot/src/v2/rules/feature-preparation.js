// Rule reference (native audit):
// SRD 2.0 p. 8: domain loadout, vault, usage
// p. 48: Spellcast Rolls
// pp. 52-53: condition, duration and spending. Veiled City content/CARDS/DOMAINS/HEX.md: Jinx
// CARDS/DOMAIN_ACCESS.md. Only source-pinned implemented effects are supported.
import {createHash} from 'node:crypto';
import {domainFeatureRule,domainFeatureStakes} from './domain-feature-rules.js';
import {RANGE_BANDS} from './encounter-state.js';
import {featureMovementStakes,paidSpellcastStakes} from './feature-usage.js';
import {armorPaidSpellcastOdds} from './srd-armor-profiles.js';
import {voluntaryRollCostPlan} from './native-resource-plan.js';
import {successfulAttackRiderStakes,criticalConversionStakes} from './equipment-attack-trigger.js';
import {readTargetDefenseDifficulty} from './intrinsic-defense-difficulty.js';
import {ordinaryRollRequestId} from './ordinary-roll-preparation.js';
import {experienceCostKey} from './owner-experience-payment.js';
import {paidOwnerModifierRefs} from './owner-rolled-effect.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
/** Native source-owned proposal compiler. It prepares exact terms and usage
 * prerequisites; it grants no activation, effects, dice or complete readiness. */
export function createFeaturePreparation({actionStore,modifiers,movementAuthority=null,...options}){
 const {sourceAuthority,catalog,readActorSnapshot,adjudications,preparation}=options;
 if(['revalidate','inspectControl'].some(k=>typeof sourceAuthority?.[k]!=='function')||['prepareFeatureOwnerRollAction','inspectTarget','inspectEncounterNpc','inspectEncounterRange','inspectFeatureUseBinding','readFeatureUseBinding','read'].some(k=>typeof actionStore?.[k]!=='function')||typeof modifiers?.previewMandatoryRefs!=='function'||typeof readActorSnapshot!=='function'||typeof adjudications?.save!=='function'||typeof preparation?.previewRequest!=='function')throw new TypeError('Native feature proposal sources required');
 function owner(source,actorId){
  if(!source||sourceAuthority.revalidate(source)!==true||!id(actorId)||!source.actors.includes(actorId)||source.recipients.length!==1||source.recipients[0]!==source.principal)throw new Error('Current owner-private feature source required');
  const control=sourceAuthority.inspectControl(source);
  if(control.role!=='owner'||control.kind!=='pc'||control.actorId!==actorId)throw new Error('Native PC owner required');
  return control;
 }
 function compile(source,actorId,parameters,renewal=null,gm=null){
  owner(source,actorId);
  const {paid_odds:paidRef,...base}=parameters??{};
  if(!(exact(base,'feature,slot,source_hash,target_ref')||exact(base,'feature,movement,slot,source_hash,target_ref')||exact(base,'feature,forced,slot,source_hash,target_ref')||exact(base,'feature,forced,movement,slot,source_hash,target_ref'))||!['feature','slot','source_hash','target_ref'].every(k=>id(parameters[k])))throw new Error('Closed native feature and target references required');
  const locator={feature:parameters.feature,slot:parameters.slot,source_hash:parameters.source_hash},actor=readActorSnapshot(source.campaign,actorId),definition=domainFeatureRule(catalog,{id:actorId,data:actor.data},locator);
  const inheritedPaid=renewal&&actionStore.readFeatureUseBinding(source.campaign,renewal.oldRequestRef)?.paidRollModifier;
  if(renewal&&Object.hasOwn(parameters,'paid_odds'))throw Error('Replacement cannot change elected paid Spellcast modifier');
  const selected=renewal?inheritedPaid?.ref:paidRef,paid=selected?armorPaidSpellcastOdds(actor.data):null;
  if((Object.hasOwn(parameters,'paid_odds')||inheritedPaid)&&(!id(selected)||paid?.ref!==selected||inheritedPaid&&hash(paid)!==hash(inheritedPaid)))throw Error('Exact equipped elected paid Spellcast modifier required');
  if(paid)voluntaryRollCostPlan(actionStore.readPcLife(source.campaign,actorId),paid.resource,paid.cost);
  const target=actionStore.inspectTarget(source,parameters.target_ref,options),npc=actionStore.inspectEncounterNpc(source.campaign,source.scene,target.targetActorId,options),range=actionStore.inspectEncounterRange(source.campaign,source.scene,actorId,npc.actorId,options);
  // SRD pp. 48, 51: changing printed odds does not change declared travel.
  // Retain the exact bound movement and requalify its geometry at binding.
  const inherited=renewal&&actionStore.readFeatureUseBinding(source.campaign,renewal.oldRequestRef)?.input?.movement;
  if(renewal&&Object.hasOwn(parameters,'movement'))throw Error('Replacement cannot change declared feature movement');
  const movement=inherited??(Object.hasOwn(parameters,'movement')?(movementAuthority?.compileFeatureMovement(source,parameters.movement,gm)??null):null);
  if(Object.hasOwn(parameters,'movement')&&!movement)throw Error('Native feature movement authority unavailable');
  const forcedRule=definition.rule.success.forcedMovement;
  const oldForced=renewal&&actionStore.readFeatureUseBinding(source.campaign,renewal.oldRequestRef)?.input?.forced;
  if(renewal&&Object.hasOwn(parameters,'forced'))throw Error('Replacement cannot change declared feature forced geometry');
  const forced=forcedRule?(oldForced??movementAuthority?.compileFeatureForcedMovement(source,npc.actorId,forcedRule,parameters.forced)):null;
  if(forcedRule&&!forced||!forcedRule&&Object.hasOwn(parameters,'forced')||movement?.hitBands&&!forced||forced&&movement?.timing==='after'&&!movement.hitBands)throw Error('Exact combined forced feature geometry required');
  const targetBand=movement?.timing==='before'?movement.request.updates.find(u=>u.npcId===npc.actorId)?.band:range.band;
  if(!RANGE_BANDS.includes(targetBand))throw Error('Exact prospective feature range required');
  if(definition.rule.kind!=='domain_spellcast'||definition.rule.printedActivationCosts.length||definition.rule.limit!==null&&definition.rule.limit.scope!=='actor_target_scene'||npc.hp.current<=0||RANGE_BANDS.indexOf(targetBand)>RANGE_BANDS.indexOf(definition.rule.target.maximumRange))throw new Error('Implemented native feature prerequisites required');
  const defense=readTargetDefenseDifficulty(npc,{...options,encounter:actionStore});
  const a={id:'feature-proposal:'+hash([source.id,source.revision,actorId,locator.feature,locator.slot,locator.source_hash,parameters.target_ref,...(movement?[movement]:[]),...(forced?[forced]:[]),...(renewal?[renewal]:[]),...(paid?[paid]:[]),...(defense.evidence?[defense.evidence]:[]),...(defense.auraEvidence?[defense.auraEvidence]:[])]),revision:'1',campaignId:source.campaign,sceneId:source.scene,actorId,sourceRef:source.id,sourceRevision:source.revision,status:'accepted',difficulty:defense.difficulty,stakes:target.label+'\n'+domainFeatureStakes(catalog,{id:actorId,data:actor.data},locator)+featureMovementStakes(movement)+successfulAttackRiderStakes(definition.rule.success.damage?actionStore.readPendingSuccessfulAttackRider?.(source.campaign,actorId,actor.ownerUserId):null)+criticalConversionStakes(definition.rule.success.damage?actionStore.readPendingCriticalConversion?.(source.campaign,actorId,actor.ownerUserId):null)+paidSpellcastStakes(paid),trait:definition.identity.trait,modifierRefs:paid?[paid.ref]:[]};
  a.modifierRefs=modifiers.previewMandatoryRefs(source,a,locator,{targetRef:parameters.target_ref});
  if(renewal?.experience){
   const old=actionStore.rolls.readRequest(source.campaign,renewal.oldRequestRef);
   if(!old)throw Error('Exact prior Spellcast Experience terms required');
   a.modifierRefs.push(...paidOwnerModifierRefs(old,'experience').map(v=>v.id),experienceCostKey(a.id));
  }
  if(paid&&!a.modifierRefs.includes(paid.ref))throw Error('Exact paid Spellcast modifier preflight required');
  if(!Array.isArray(a.modifierRefs)||a.modifierRefs.length>64||a.modifierRefs.some(r=>!id(r))||new Set(a.modifierRefs).size!==a.modifierRefs.length)throw new Error('Complete native compulsory modifier references required');
  owner(source,actorId);
  return {adjudication:a,locator,targetRef:parameters.target_ref,...(movement?{movement}:{}),...(forced?{forced}:{}),label:target.label,ruleHash:definition.ruleHash,intrinsicDefense:defense.evidence,...(defense.auraEvidence?{localMeshDefense:defense.auraEvidence}:{})};
 }
 function current(source,actorId,parameters,renewal=null,gm=null){
  const run=()=>{const first=compile(source,actorId,parameters,renewal,gm);if(hash(compile(source,actorId,parameters,renewal,gm))!==hash(first))throw new Error('Feature proposal evidence changed');return first;};
  return typeof catalog?.withDomainSnapshot==='function'?catalog.withDomainSnapshot(run):run();
 }
 function gmFor(source,parameters){return parameters.movement?options.gmSourceAuthority.authenticate(options.gmSourceAuthority.issueWorldFrame({campaignId:source.campaign,sceneId:source.scene})):null;}
 function preview(source,actorId,parameters){owner(source,actorId);const p=current(source,actorId,parameters,null,gmFor(source,parameters));if(p.movement)actionStore.previewNativePcMovement(p.movement.request,options);return Object.freeze({...p,status:'preview',activationAuthorized:false,effectsCommitted:false});}
 function prepare(source,actorId,parameters,renewal=null,authorize=()=>{}){
  owner(source,actorId);const gm=gmFor(source,parameters),p=current(source,actorId,parameters,renewal,gm),signature=hash(p),check=()=>{authorize();if(hash(current(source,actorId,parameters,renewal,gm))!==signature)throw new Error('Current feature proposal changed');};
  // The dedicated adjudication store is immutable proposal evidence, not an
  // executable action. A later failure may retain it for exact retry/audit.
  adjudications.save(source,p.adjudication,{check,spellcast:p.locator,targetRef:p.targetRef});
  check();
  // Only the immutable request identity is available before the paid
  // replacement. Real terms are compiled inside its native transaction.
  const request=renewal?.experience?{id:ordinaryRollRequestId(source,p.adjudication),campaignId:source.campaign,sceneId:source.scene,actorId,ownerUserId:source.principal,controlRevision:readActorSnapshot(source.campaign,actorId).controlRevision,sourceRef:source.id,sourceRevision:source.revision,adjudicationRef:p.adjudication.id}:preparation.previewRequest(source,actorId,{adjudication_ref:p.adjudication.id});
  const input={campaignId:source.campaign,requestRef:request.id,locator:p.locator,targetRef:p.targetRef,...(p.movement?{movement:p.movement}:{}),...(p.forced?{forced:p.forced}:{})};
  const result=renewal?actionStore.replaceFeatureOwnerRollAction(renewal,request,input,{...options,check}):actionStore.prepareFeatureOwnerRollAction(request,input,{...options,check});
  return inspect(source,actorId,result.request.id);
 }
 function inspect(source,actorId,requestRef){
  owner(source,actorId);if(!id(requestRef))throw new Error('Native feature request reference required');
  const action=actionStore.read(source.campaign,requestRef);
  if(action?.actorId!==actorId||action.ownerUserId!==source.principal||action.sceneId!==source.scene||action.sourceRef!==source.id||action.sourceRevision!==source.revision||action.kind!=='ordinary_roll')throw new Error('Exact owned feature preparation required');
  const b=actionStore.inspectFeatureUseBinding(source.campaign,requestRef,{...options,check:()=>owner(source,actorId)}),request=preparation.inspectRequest(source,requestRef),target=actionStore.inspectTarget(source,b.input.targetRef,options);
  owner(source,actorId);return Object.freeze({requestRef,actorId,sourceRef:source.id,sourceRevision:source.revision,feature:b.feature,targetRef:b.input.targetRef,label:target.label,status:action.status,activationAuthorized:false,effectsCommitted:false,noticeRef:request.noticeRef});
 }
 return Object.freeze({preview,prepare,inspect});
}
