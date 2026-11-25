import {createHash} from 'node:crypto';
import {domainFeatureRule,domainFeatureStakes} from './domain-feature-rules.js';
import {RANGE_BANDS} from './encounter-state.js';
import {readTargetDefenseDifficulty} from './intrinsic-defense-difficulty.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
/** Native source-owned proposal compiler. It prepares exact terms and usage
 * prerequisites; it grants no activation, effects, dice or complete readiness. */
export function createFeaturePreparation({actionStore,modifiers,...options}){
 const {sourceAuthority,catalog,readActorSnapshot,adjudications,preparation}=options;
 if(['revalidate','inspectControl'].some(k=>typeof sourceAuthority?.[k]!=='function')||['prepareFeatureOwnerRollAction','inspectTarget','inspectEncounterNpc','inspectEncounterRange','inspectFeatureUseBinding','readFeatureUseBinding','read'].some(k=>typeof actionStore?.[k]!=='function')||typeof modifiers?.previewMandatoryRefs!=='function'||typeof readActorSnapshot!=='function'||typeof adjudications?.save!=='function'||typeof preparation?.previewRequest!=='function')throw new TypeError('Native feature proposal sources required');
 function owner(source,actorId){
  if(!source||sourceAuthority.revalidate(source)!==true||!id(actorId)||!source.actors.includes(actorId)||source.recipients.length!==1||source.recipients[0]!==source.principal)throw new Error('Current owner-private feature source required');
  const control=sourceAuthority.inspectControl(source);
  if(control.role!=='owner'||control.kind!=='pc'||control.actorId!==actorId)throw new Error('Native PC owner required');
  return control;
 }
 function compile(source,actorId,parameters,renewal=null){
  owner(source,actorId);
  if(!exact(parameters,'feature,slot,source_hash,target_ref')||!Object.values(parameters).every(id))throw new Error('Closed native feature and target references required');
  const locator={feature:parameters.feature,slot:parameters.slot,source_hash:parameters.source_hash},actor=readActorSnapshot(source.campaign,actorId),definition=domainFeatureRule(catalog,{id:actorId,data:actor.data},locator);
  const target=actionStore.inspectTarget(source,parameters.target_ref,options),npc=actionStore.inspectEncounterNpc(source.campaign,source.scene,target.targetActorId,options),range=actionStore.inspectEncounterRange(source.campaign,source.scene,actorId,npc.actorId,options);
  if(definition.rule.kind!=='domain_spellcast'||definition.rule.printedActivationCosts.length||definition.rule.limit.scope!=='actor_target_scene'||npc.hp.current<=0||RANGE_BANDS.indexOf(range.band)>RANGE_BANDS.indexOf(definition.rule.target.maximumRange))throw new Error('Implemented native feature prerequisites required');
  const defense=readTargetDefenseDifficulty(npc,{...options,encounter:actionStore});
  const a={id:'feature-proposal:'+hash([source.id,source.revision,actorId,locator.feature,locator.slot,locator.source_hash,parameters.target_ref,...(renewal?[renewal]:[]),...(defense.evidence?[defense.evidence]:[]),...(defense.auraEvidence?[defense.auraEvidence]:[])]),revision:'1',campaignId:source.campaign,sceneId:source.scene,actorId,sourceRef:source.id,sourceRevision:source.revision,status:'accepted',difficulty:defense.difficulty,stakes:target.label+'\n'+domainFeatureStakes(catalog,{id:actorId,data:actor.data},locator),trait:definition.identity.trait,modifierRefs:[]};
  a.modifierRefs=modifiers.previewMandatoryRefs(source,a,locator,{targetRef:parameters.target_ref});
  if(!Array.isArray(a.modifierRefs)||a.modifierRefs.length>64||a.modifierRefs.some(r=>!id(r))||new Set(a.modifierRefs).size!==a.modifierRefs.length)throw new Error('Complete native compulsory modifier references required');
  owner(source,actorId);
  return {adjudication:a,locator,targetRef:parameters.target_ref,label:target.label,ruleHash:definition.ruleHash,intrinsicDefense:defense.evidence,...(defense.auraEvidence?{localMeshDefense:defense.auraEvidence}:{})};
 }
 function current(source,actorId,parameters,renewal=null){
  const run=()=>{const first=compile(source,actorId,parameters,renewal);if(hash(compile(source,actorId,parameters,renewal))!==hash(first))throw new Error('Feature proposal evidence changed');return first;};
  return typeof catalog?.withDomainSnapshot==='function'?catalog.withDomainSnapshot(run):run();
 }
 function preview(source,actorId,parameters){const p=current(source,actorId,parameters);return Object.freeze({...p,status:'preview',activationAuthorized:false,effectsCommitted:false});}
 function prepare(source,actorId,parameters,renewal=null,authorize=()=>{}){
  const p=current(source,actorId,parameters,renewal),signature=hash(p),check=()=>{authorize();if(hash(current(source,actorId,parameters,renewal))!==signature)throw new Error('Current feature proposal changed');};
  // The dedicated adjudication store is immutable proposal evidence, not an
  // executable action. A later failure may retain it for exact retry/audit.
  adjudications.save(source,p.adjudication,{check,spellcast:p.locator,targetRef:p.targetRef});
  check();const request=preparation.previewRequest(source,actorId,{adjudication_ref:p.adjudication.id});
  const input={campaignId:source.campaign,requestRef:request.id,locator:p.locator,targetRef:p.targetRef};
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
