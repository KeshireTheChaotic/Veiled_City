import {createHash} from 'node:crypto';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {domainFeatureRule,domainFeatureStakes} from './domain-feature-rules.js';
import {RANGE_BANDS} from './encounter-state.js';
import {readTargetDefenseDifficulty} from './intrinsic-defense-difficulty.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const decode=row=>row?JSON.parse(row.data):null;
const armKey=(c,q)=>hash([c,q]);
const bindingKey=q=>'feature-use-binding:'+hash(q);
const useKey=b=>'feature-use:'+hash([b.sceneId,b.actorId,b.targetActorId,b.feature]);
/** Source-limited use bookkeeping only. Binding and claiming usage do not
 * authorize a feature's dice/effects, replace full readiness, or waive costs.
 * The shared roll store claims this use in its entropy transaction. */
export function createFeatureUsage({db,tx,encounter,targeting,readPcLife,readAction}){
 const armed=new Map(),read=(c,key)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));
 const binding=(c,q)=>read(c,bindingKey(q));
 function capture(input,options){
  if(!exact(input,'campaignId,locator,requestRef,targetRef')||![input.campaignId,input.requestRef,input.targetRef].every(id)||!exact(input.locator,'feature,slot,source_hash'))throw new Error('Native limited-feature locators required');
  if(typeof options?.sourceAuthority?.inspectReference!=='function'||typeof options.sourceAuthority.inspectControl!=='function'||typeof options.preparation?.inspectRequest!=='function'||typeof options.readActorSnapshot!=='function'||typeof options.adjudications?.read!=='function'||typeof options.adjudications?.readRollIdentity!=='function')throw new TypeError('Current source, canonical actor, preparation and Spellcast identity readers required');
  const raw=decode(db.prepare('SELECT data FROM vk3_requests WHERE campaign=? AND id=?').get(input.campaignId,input.requestRef));
  if(!raw)throw new Error('Existing native feature roll request required');
  const source=options.sourceAuthority.inspectReference(raw.sourceRef,raw.sourceRevision),control=options.sourceAuthority.inspectControl(source),request=options.preparation.inspectRequest(source,input.requestRef),action=readAction(input.campaignId,input.requestRef),actor=options.readActorSnapshot(input.campaignId,raw.actorId),life=readPcLife(input.campaignId,raw.actorId);
  if(source.campaign!==input.campaignId||control.role!=='owner'||control.kind!=='pc'||control.actorId!==raw.actorId||source.principal!==raw.ownerUserId||actor.actorId!==raw.actorId||actor.ownerUserId!==source.principal||actor.status!=='active'||actor.controlRevision!==raw.controlRevision||action?.kind!=='ordinary_roll'||action.campaignId!==input.campaignId||action.sceneId!==source.scene||action.actorId!==raw.actorId||action.ownerUserId!==source.principal||action.sourceRef!==source.id||action.sourceRevision!==source.revision||!life||!ordinaryPcLifeReady(life.life)||![life.defenses.hp.current,life.defenses.hp.max].every(Number.isSafeInteger)||life.defenses.hp.current<0||life.defenses.hp.current>=life.defenses.hp.max||hash({...request,status:'awaiting_notice'})!==hash(raw))throw new Error('Current active owner feature request required');
  const definition=domainFeatureRule(options.catalog,{id:actor.actorId,data:actor.data},input.locator),limit=definition.rule.limit;
  if(definition.rule.kind!=='domain_spellcast'||limit.scope!=='actor_target_scene'||limit.uses!==1||limit.perTarget!==true||limit.perScene!==true||definition.rule.printedActivationCosts.length)throw new Error('Source-owned once-per-target feature policy required');
  const targetIdentity=options.adjudications.readTargetIdentity?.(input.campaignId,raw.adjudicationRef);
  if(!targetIdentity||targetIdentity.targetRef!==input.targetRef||targetIdentity.campaignId!==input.campaignId||targetIdentity.sceneId!==source.scene||targetIdentity.observerActorId!==actor.actorId)throw new Error('Exact adjudicated native feature target required; old unbound terms need repreparation');
  const contact=targeting.inspectTarget(source,input.targetRef,options),npc=encounter.inspectEncounterNpc(input.campaignId,source.scene,contact.targetActorId,options),range=encounter.inspectEncounterRange(input.campaignId,source.scene,actor.actorId,npc.actorId,options);
  if(targetIdentity.targetActorId!==npc.actorId||targetIdentity.revision!==contact.revision||targetIdentity.receiptRef!==contact.receiptRef||targetIdentity.openingRevision!==contact.openingRevision)throw new Error('Current adjudicated native target identity required');
  if(npc.hp.current<=0||RANGE_BANDS.indexOf(range.band)>RANGE_BANDS.indexOf(definition.rule.target.maximumRange))throw new Error('Living adversary within the native feature range required');
  const a=options.adjudications.read(input.campaignId,raw.adjudicationRef),identity=options.adjudications.readRollIdentity(input.campaignId,raw.adjudicationRef),stakes=contact.label+'\n'+domainFeatureStakes(options.catalog,{id:actor.actorId,data:actor.data},input.locator);
  const defense=readTargetDefenseDifficulty(npc,{...options,encounter});
  if(!a||a.difficulty!==defense.difficulty||a.trait.toLowerCase()!==definition.identity.trait.toLowerCase()||a.stakes!==stakes||raw.stakes!==stakes||raw.difficulty!==defense.difficulty||a.revision!==raw.adjudicationRevision||hash(a)!==raw.termProof?.adjudication?.hash||!identity||identity.adjudicationHash!==hash(a)||identity.feature!==input.locator.feature||identity.slot!==input.locator.slot||identity.source_hash!==input.locator.source_hash)throw new Error('Exact source-owned feature identity, target Difficulty and delivered stakes required');
  const normalized={campaignId:input.campaignId,requestRef:input.requestRef,locator:{feature:input.locator.feature,slot:input.locator.slot,source_hash:input.locator.source_hash},targetRef:input.targetRef};
  return {id:bindingKey(raw.id),kind:'native_feature_use_binding',version:1,input:normalized,campaignId:input.campaignId,requestRef:raw.id,requestHash:hash(raw),actorId:actor.actorId,ownerUserId:source.principal,controlRevision:actor.controlRevision,sceneId:source.scene,targetActorId:npc.actorId,feature:definition.rule.feature,ruleHash:definition.ruleHash,identityHash:definition.identity.identity_hash,targetProfileHash:npc.profileHash,...(defense.evidence?{intrinsicDefense:defense.evidence}:{}),...(defense.auraEvidence?{localMeshDefense:defense.auraEvidence}:{}),sourceRef:source.id,sourceRevision:source.revision,limit:{scope:'actor_target_scene',uses:1},activationAuthorized:false,effectsCommitted:false};
 }
 function current(input,options){const inspect=()=>{const first=capture(input,options);if(hash(capture(input,options))!==hash(first))throw new Error('Native limited-feature evidence changed');return first;};return typeof options.catalog?.withDomainSnapshot==='function'?options.catalog.withDomainSnapshot(inspect):inspect();}
 function checkUse(b){const use=read(b.campaignId,useKey(b));if(use&&(use.kind!=='native_feature_use_claim'||use.requestRef!==b.requestRef||use.bindingHash!==hash(b)||use.actorId!==b.actorId||use.targetActorId!==b.targetActorId||use.sceneId!==b.sceneId||use.feature!==b.feature))throw new Error('Native feature use already claimed for this target and scene');return use;}
 function execute(input,options,preview=false){
  if(typeof options?.check!=='function')throw new Error('Current native feature authority check required');
  const b=current(input,options),signature=hash(b),check=()=>{options.check();if(hash(current(input,options))!==signature)throw new Error('Feature use binding changed');checkUse(b);};
  const result=tx(check,()=>{
   const prior=binding(b.campaignId,b.requestRef);if(prior){if(hash(prior)!==signature)throw new Error('Immutable feature use binding conflict');return preview?{status:'already_bound',bindingRef:prior.id,effectsCommitted:false}:prior;}
   if(readAction(b.campaignId,b.requestRef)?.status!=='awaiting_notice'||db.prepare('SELECT 1 FROM vk3_roll_events WHERE campaign=? AND request=? LIMIT 1').get(b.campaignId,b.requestRef))throw new Error('Feature binding must precede stakes publication and dice');
   if(preview)return {...b,status:'preview'};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(b.campaignId,b.id,JSON.stringify(b));return b;
  });
  if(!preview)armed.set(armKey(b.campaignId,b.requestRef),Object.freeze({...options}));return result;
 }
 function inspectFeatureUseBinding(c,q,options){
  if(typeof options?.check!=='function')throw new Error('Current native feature authority check required');options.check();
  const b=binding(c,q);if(!b||b.kind!=='native_feature_use_binding'||b.version!==1||b.id!==bindingKey(q)||hash(current(b.input,options))!==hash(b))throw new Error('Current native feature-use binding required');
  checkUse(b);armed.set(armKey(c,q),Object.freeze({...options}));return structuredClone(b);
 }
 function assertFeatureCurrent(c,q){
  const b=binding(c,q);if(!b)return;
  const options=armed.get(armKey(c,q));if(!options)throw new Error('Native feature execution needs current authority rebinding after restart');
  inspectFeatureUseBinding(c,q,options);
  if(!['awaiting_notice','awaiting_player_roll','ready_to_resolve','awaiting_consequence','resolved'].includes(readAction(c,q)?.status))throw new Error('Current uncancelled feature roll lifecycle required');
 }
 function claimForNativeDraw(c,q,request,attemptRef){
  const b=binding(c,q);if(!b)return;
  assertFeatureCurrent(c,q);
  if(hash(request)!==b.requestHash||readAction(c,q)?.status!=='awaiting_player_roll'||!id(attemptRef))throw new Error('Delivered current feature request before native dice required');
  if(read(c,useKey(b)))throw new Error('Existing native feature-use claim requires reconciliation; no second draw');
  const receipt={id:useKey(b),kind:'native_feature_use_claim',version:1,campaignId:c,requestRef:q,bindingRef:b.id,bindingHash:hash(b),actorId:b.actorId,targetActorId:b.targetActorId,sceneId:b.sceneId,feature:b.feature,attemptRef,status:'claimed_with_entropy',activationAuthorized:false,consequencesCommitted:false,effectsCommitted:true};
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));
 }
 function refuseManualRoll(c,q){if(binding(c,q))throw new Error('Source-limited features require native claimed entropy, never supplied faces');}
 return Object.freeze({api:Object.freeze({bindFeatureUse:(input,options)=>execute(input,options),previewFeatureUseBinding:(input,options)=>execute(input,options,true),inspectFeatureUseBinding,readFeatureUseBinding:binding,readFeatureUseClaim(c,q){const b=binding(c,q);return b?read(c,useKey(b)):null;}}),hooks:Object.freeze({checkNativeFeature:assertFeatureCurrent,beforeNativeDraw:claimForNativeDraw,beforeManualRoll:refuseManualRoll})});
}
