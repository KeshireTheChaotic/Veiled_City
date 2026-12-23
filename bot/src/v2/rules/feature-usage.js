// Rule reference (native audit):
// SRD 2.0 p. 8: domain loadout, vault, usage
// p. 48: Spellcast Rolls
// pp. 52-53: condition, duration and spending. Veiled City content/CARDS/DOMAINS/HEX.md: Jinx
// CARDS/DOMAIN_ACCESS.md. Only source-pinned implemented effects are supported.
import {createHash} from 'node:crypto';
import {pendingSuccessfulAttackRider,successfulAttackRiderStakes,pendingCriticalConversion,criticalConversionStakes} from './equipment-attack-trigger.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {domainFeatureRule,domainFeatureStakes,featureUseKey} from './domain-feature-rules.js';
import {movementAfterForcedEffect} from './owner-rolled-effect.js';
import {RANGE_BANDS} from './encounter-state.js';
import {armorActionTravelBands,armorPaidSpellcastOdds} from './srd-armor-profiles.js';
import {voluntaryRollCostPlan} from './native-resource-plan.js';
import {readTargetDefenseDifficulty} from './intrinsic-defense-difficulty.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const decode=row=>row?JSON.parse(row.data):null;
const armKey=(c,q)=>hash([c,q]);
const bindingKey=q=>'feature-use-binding:'+hash(q);
// SRD pp. 48, 53: no invented per-scene limit for an unlimited card.
 // An unbounded feature claims entropy once per actual declaration, not
 // once per target per scene; renewal does not create a new declaration.
 const useKey=featureUseKey;
// SRD pp. 48, 51: a legal Close move accompanies a Spellcast Action Roll,
// not a separate success check. Native feature costs and effects are unchanged.
// SRD pp. 48,53,73: publish exact paid modifier before owner consent.
export const paidSpellcastStakes=paid=>paid?'\nBefore rolling, mark '+paid.cost+' Stress ('+paid.feature+') for advantage on this Spellcast roll.':'';
export const featureMovementStakes=movement=>movement?'\nMove '+movement.request.distance+' '+movement.timing+' the Spellcast attempt. This movement occurs on either roll result.':'';
/** Source-limited use bookkeeping only. Binding and claiming usage do not
 * authorize a feature's dice/effects, replace full readiness, or waive costs.
 * The shared roll store claims this use in its entropy transaction. */
export function createFeatureUsage({db,tx,encounter,targeting,readPcLife,standingFullHpReady=()=>false,readAction,previewMovement,previewDamage}){
 const armed=new Map(),read=(c,key)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));
 const binding=(c,q)=>read(c,bindingKey(q));
 function capture(input,options){
  if(!(exact(input,'campaignId,locator,requestRef,targetRef')||exact(input,'campaignId,locator,movement,requestRef,targetRef')||exact(input,'campaignId,forced,locator,requestRef,targetRef')||exact(input,'campaignId,forced,locator,movement,requestRef,targetRef'))||![input.campaignId,input.requestRef,input.targetRef].every(id)||!exact(input.locator,'feature,slot,source_hash'))throw new Error('Native limited-feature locators required');
  if(typeof options?.sourceAuthority?.inspectReference!=='function'||typeof options.sourceAuthority.inspectControl!=='function'||typeof options.preparation?.inspectRequest!=='function'||typeof options.readActorSnapshot!=='function'||typeof options.adjudications?.read!=='function'||typeof options.adjudications?.readRollIdentity!=='function')throw new TypeError('Current source, canonical actor, preparation and Spellcast identity readers required');
  const raw=decode(db.prepare('SELECT data FROM vk3_requests WHERE campaign=? AND id=?').get(input.campaignId,input.requestRef));
  if(!raw)throw new Error('Existing native feature roll request required');
  const source=options.sourceAuthority.inspectReference(raw.sourceRef,raw.sourceRevision),control=options.sourceAuthority.inspectControl(source),request=options.preparation.inspectRequest(source,input.requestRef),action=readAction(input.campaignId,input.requestRef),actor=options.readActorSnapshot(input.campaignId,raw.actorId),life=readPcLife(input.campaignId,raw.actorId);
  if(source.campaign!==input.campaignId||control.role!=='owner'||control.kind!=='pc'||control.actorId!==raw.actorId||source.principal!==raw.ownerUserId||actor.actorId!==raw.actorId||actor.ownerUserId!==source.principal||actor.status!=='active'||actor.controlRevision!==raw.controlRevision||action?.kind!=='ordinary_roll'||action.campaignId!==input.campaignId||action.sceneId!==source.scene||action.actorId!==raw.actorId||action.ownerUserId!==source.principal||action.sourceRef!==source.id||action.sourceRevision!==source.revision||!life||!ordinaryPcLifeReady(life.life)||![life.defenses.hp.current,life.defenses.hp.max].every(Number.isSafeInteger)||life.defenses.hp.current<0||(life.defenses.hp.current>life.defenses.hp.max||life.defenses.hp.current===life.defenses.hp.max&&!standingFullHpReady(input.campaignId,raw.actorId))||hash({...request,status:'awaiting_notice'})!==hash(raw))throw new Error('Current active owner feature request required');
  const definition=domainFeatureRule(options.catalog,{id:actor.actorId,data:actor.data},input.locator),limit=definition.rule.limit;
  if(definition.rule.kind!=='domain_spellcast'||limit!==null&&(limit.scope!=='actor_target_scene'||limit.uses!==1||limit.perTarget!==true||limit.perScene!==true)||definition.rule.printedActivationCosts.length)throw new Error('Source-owned once-per-target feature policy required');
  const targetIdentity=options.adjudications.readTargetIdentity?.(input.campaignId,raw.adjudicationRef);
  if(!targetIdentity||targetIdentity.targetRef!==input.targetRef||targetIdentity.campaignId!==input.campaignId||targetIdentity.sceneId!==source.scene||targetIdentity.observerActorId!==actor.actorId)throw new Error('Exact adjudicated native feature target required; old unbound terms need repreparation');
  const contact=targeting.inspectTarget(source,input.targetRef,options),npc=encounter.inspectEncounterNpc(input.campaignId,source.scene,contact.targetActorId,options),range=encounter.inspectEncounterRange(input.campaignId,source.scene,actor.actorId,npc.actorId,options);
  if(targetIdentity.targetActorId!==npc.actorId||targetIdentity.revision!==contact.revision||targetIdentity.receiptRef!==contact.receiptRef||targetIdentity.openingRevision!==contact.openingRevision)throw new Error('Current adjudicated native target identity required');
  // SRD pp. 48, 51: revalidate the exact native move with this roll excluded
  // from the busy guard. Preview never changes the authoritative range heads.
  const movement=input.movement;
  let movementPreview=null;
  if(movement){
   if(!(exact(movement,'declaration,request,timing')||exact(movement,'declaration,hitBands,request,timing')&&movement.timing==='after'&&!!input.forced&&Array.isArray(movement.hitBands)&&movement.hitBands.length===movement.request.updates.length&&movement.hitBands.every(v=>RANGE_BANDS.includes(v)))||!['before','after'].includes(movement.timing)||typeof movement.declaration!=='string'||!movement.declaration.trim()||
     source.text.indexOf(movement.declaration)<0||source.text.indexOf(movement.declaration)!==source.text.lastIndexOf(movement.declaration)||
     !armorActionTravelBands(actor.data).includes(movement.request?.distance)||movement.request.resolution!=='requires_roll'||
     movement.request.campaignId!==input.campaignId||movement.request.sceneId!==source.scene||movement.request.actorId!==actor.actorId||movement.request.sourceRef!==source.id||movement.request.sourceRevision!==source.revision)throw Error('Exact bound feature movement required');
   movementPreview=previewMovement(movement.request,options,raw.id);
  }
  const effective=movement?.timing==='before'?movementPreview.after.find(v=>[v.first,v.second].includes(npc.actorId)):range;
  if(!effective||npc.hp.current<=0||RANGE_BANDS.indexOf(effective.band)>RANGE_BANDS.indexOf(definition.rule.target.maximumRange))throw new Error('Living adversary within the native feature range required');
  const a=options.adjudications.read(input.campaignId,raw.adjudicationRef),identity=options.adjudications.readRollIdentity(input.campaignId,raw.adjudicationRef);
  const refs=a?.modifierRefs?.filter(ref=>ref.startsWith('spellcast-paid-odds:'))??[],paid=refs.length?armorPaidSpellcastOdds(actor.data):null;
  if(refs.length&&(refs.length!==1||paid?.ref!==refs[0]||!raw.termProof?.modifiers.some(m=>m.id===paid.ref&&m.kind===paid.kind&&m.amount===paid.amount)))throw Error('Exact paid Spellcast modifier required');
  const stakes=contact.label+'\n'+domainFeatureStakes(options.catalog,{id:actor.actorId,data:actor.data},input.locator)+featureMovementStakes(movement)+successfulAttackRiderStakes(definition.rule.success.damage?pendingSuccessfulAttackRider(db,source.campaign,actor.actorId,actor.ownerUserId,raw.id):null)+criticalConversionStakes(definition.rule.success.damage?pendingCriticalConversion(db,source.campaign,actor.actorId,actor.ownerUserId,raw.id):null)+paidSpellcastStakes(paid);
  const defense=readTargetDefenseDifficulty(npc,{...options,encounter});
  if(!a||a.difficulty!==defense.difficulty||a.trait.toLowerCase()!==definition.identity.trait.toLowerCase()||a.stakes!==stakes||raw.stakes!==stakes||raw.difficulty!==defense.difficulty||a.revision!==raw.adjudicationRevision||hash(a)!==raw.termProof?.adjudication?.hash||!identity||identity.adjudicationHash!==hash(a)||identity.feature!==input.locator.feature||identity.slot!==input.locator.slot||identity.source_hash!==input.locator.source_hash)throw new Error('Exact source-owned feature identity, target Difficulty and delivered stakes required');
  let damageFrame=definition.rule.success.damage?previewDamage({source,actor,npc,definition,forced:input.forced,requestRef:raw.id,projectedRanges:movement?.timing==='before'?movementPreview.after:[]},options):null;
  // SRD pp. 48,50,84: the same committed Fear roll may expire a
  // temporary Proficiency bonus before its damage consequence. Only that
  // exact delta may differ from the delivered pre-roll damage binding.
  const prior=binding(raw.campaignId,raw.id),oldFrame=prior?.damageFrame;
  if(oldFrame?.fearExpiryProficiency&&damageFrame){
   const settlement=read(raw.campaignId,'action-roll:'+raw.id);
   if(settlement?.effectsCommitted===true&&settlement.evidence?.result?.duality==='Fear'){
    const use=read(raw.campaignId,useKey(prior));
    const {fearExpiryProficiency,...expected}=oldFrame;
    expected.proficiency-=fearExpiryProficiency;
    if(settlement.request?.requestRef!==raw.id||settlement.actionAfter?.actorId!==actor.actorId||settlement.actionAfter?.ownerUserId!==actor.ownerUserId||
     use?.bindingHash!==hash(prior)||hash(damageFrame)!==hash(expected))throw Error('Exact same-roll Proficiency expiry required');
    damageFrame=oldFrame;
   }
  }
  if(Boolean(input.forced)!==Boolean(damageFrame))throw Error('Exact source-owned forced feature terms required');
  // SRD pp. 48, 51: validate both destinations before the owner rolls.
  if(damageFrame&&movement?.timing==='after'){
   if(!movement.hitBands)throw Error('Both post-forced destinations required');
   if(!damageFrame.forcedMovement.prevented)previewMovement(movementAfterForcedEffect({kind:'domain_spellcast',movement:movement.request,movementAfter:true,movementHitBands:movement.hitBands,request:damageFrame.request},damageFrame.forcedMovement),options,raw.id,damageFrame.forcedMovement.after);
  }
  const normalized={campaignId:input.campaignId,requestRef:input.requestRef,locator:{feature:input.locator.feature,slot:input.locator.slot,source_hash:input.locator.source_hash},targetRef:input.targetRef,...(movement?{movement:structuredClone(movement)}:{}),...(input.forced?{forced:structuredClone(input.forced)}:{})};
  return {id:bindingKey(raw.id),kind:'native_feature_use_binding',version:1,input:normalized,campaignId:input.campaignId,requestRef:raw.id,requestHash:hash(raw),actorId:actor.actorId,ownerUserId:source.principal,controlRevision:actor.controlRevision,sceneId:source.scene,targetActorId:npc.actorId,feature:definition.rule.feature,ruleHash:definition.ruleHash,identityHash:definition.identity.identity_hash,targetProfileHash:npc.profileHash,...(paid?{paidRollModifier:paid}:{}),...(damageFrame?{damageFrame}:{}),...(movementPreview?{movementPreviewHash:hash(movementPreview)}:{}),...(defense.evidence?{intrinsicDefense:defense.evidence}:{}),...(defense.auraEvidence?{localMeshDefense:defense.auraEvidence}:{}),sourceRef:source.id,sourceRevision:source.revision,limit:limit===null?{scope:'declaration'}:{scope:'actor_target_scene',uses:1},activationAuthorized:false,effectsCommitted:false};
 }
 function current(input,options){const inspect=()=>{const first=capture(input,options);if(hash(capture(input,options))!==hash(first))throw new Error('Native limited-feature evidence changed');return first;};return typeof options.catalog?.withDomainSnapshot==='function'?options.catalog.withDomainSnapshot(inspect):inspect();}
 function checkUse(b){
  const c=b.campaignId,q=b.requestRef,use=read(c,useKey(b)),paid=b.paidRollModifier;
  if(use&&(use.kind!=='native_feature_use_claim'||use.requestRef!==q||use.bindingHash!==hash(b)||use.actorId!==b.actorId||use.targetActorId!==b.targetActorId||use.sceneId!==b.sceneId||use.feature!==b.feature))throw new Error('Native feature use already claimed for this target and scene');
  if(!paid){if(use?.payment)throw Error('Unexpected native feature payment');return use;}
  if(!use){voluntaryRollCostPlan(readPcLife(c,b.actorId),paid.resource,paid.cost);return null;}
  const p=use.payment,attempt=decode(db.prepare("SELECT data FROM vk3_roll_events WHERE campaign=? AND request=? AND kind='native_draw'").get(c,q)),settlement=read(c,'action-roll:'+q);
  if(!p||hash(p.rule)!==hash(paid)||p.before?.life?.ownerUserId!==b.ownerUserId||p.before.life.controlRevision!==b.controlRevision||p.afterHash!==hash(voluntaryRollCostPlan(p.before,paid.resource,paid.cost))||attempt?.id!==use.attemptRef||attempt.interactionId!==p.interactionId||attempt.interactionBindingHash!==p.choiceHash||attempt.requestHash!==b.requestHash||hash(settlement?.before??readPcLife(c,b.actorId))!==p.afterHash)throw Error('Exact paid feature roll entropy and resource ancestry required');
  return use;
 }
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
 function claimForNativeDraw(c,q,request,attemptRef,choiceBinding){
  const b=binding(c,q);if(!b){if(request.termProof?.modifiers.some(m=>m.id.startsWith('spellcast-paid-odds:')))throw Error('Paid Spellcast requires bound native feature');return;}
  assertFeatureCurrent(c,q);
  if(hash(request)!==b.requestHash||readAction(c,q)?.status!=='awaiting_player_roll'||!id(attemptRef))throw new Error('Delivered current feature request before native dice required');
  if(read(c,useKey(b)))throw new Error('Existing native feature-use claim requires reconciliation; no second draw');
  // SRD pp. 48,50,53,73: reviewed voluntary payment and entropy share
  // the existing claim transaction. No payment on preview or withdrawal.
  let payment=null;
  if(b.paidRollModifier){
   const o=armed.get(armKey(c,q)),choice=o?.readOwnerRollChoice?.(choiceBinding?.interactionId),paid=b.paidRollModifier,noticeRow=db.prepare("SELECT data,sequence FROM vk3_roll_events WHERE campaign=? AND request=? AND kind='notice'").get(c,q),notice=noticeRow?{...decode(noticeRow),sequence:noticeRow.sequence}:null;
   if(!choice||choice.purpose!=='owner_roll_choice_evidence'||choice.decision!=='roll'||choice.executionAuthority!==false||choice.interactionId!==choiceBinding.interactionId||choice.bindingHash!==choiceBinding.bindingHash||choice.campaignId!==c||choice.requestRef!==q||choice.actorId!==b.actorId||choice.ownerUserId!==b.ownerUserId||choice.ownerUserId!==choiceBinding.ownerUserId||choice.sceneId!==b.sceneId||choice.sourceRef!==b.sourceRef||choice.sourceRevision!==b.sourceRevision||choice.termHash!==request.termProof.hash||choice.requestHash!==b.requestHash||choice.noticeRef!==notice?.id||choice.noticeMessageId!==notice.messageId||choice.publicationRef!==notice.publicationRef||choice.channelId!==notice.channelId||choice.deliveryHash!==hash(notice)||notice.recipientIds?.length!==1||notice.recipientIds[0]!==b.ownerUserId)throw Error('Exact observed owner choice for paid Spellcast required');
   const before=readPcLife(c,b.actorId),after=voluntaryRollCostPlan(before,paid.resource,paid.cost);
   payment={rule:paid,before,afterHash:hash(after),interactionId:choice.interactionId,choiceHash:choice.bindingHash};
   if(paid.resource==='stress')db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.life),c,b.actorId);
   else db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.hope),c,b.actorId);
  }
  const receipt={id:useKey(b),kind:'native_feature_use_claim',version:1,campaignId:c,requestRef:q,bindingRef:b.id,bindingHash:hash(b),actorId:b.actorId,targetActorId:b.targetActorId,sceneId:b.sceneId,feature:b.feature,attemptRef,...(payment?{payment}:{}),status:'claimed_with_entropy',activationAuthorized:false,consequencesCommitted:false,effectsCommitted:true};
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));
 }
 function refuseManualRoll(c,q){const r=decode(db.prepare('SELECT data FROM vk3_requests WHERE campaign=? AND id=?').get(c,q));if(binding(c,q)||r?.termProof?.modifiers.some(m=>m.id.startsWith('spellcast-paid-odds:')))throw new Error('Source-limited features require native claimed entropy, never supplied faces');}
 return Object.freeze({api:Object.freeze({bindFeatureUse:(input,options)=>execute(input,options),previewFeatureUseBinding:(input,options)=>execute(input,options,true),inspectFeatureUseBinding,readFeatureUseBinding:binding,readFeatureUseClaim(c,q){const b=binding(c,q);return b?read(c,useKey(b)):null;}}),hooks:Object.freeze({checkNativeFeature:assertFeatureCurrent,beforeNativeDraw:claimForNativeDraw,beforeManualRoll:refuseManualRoll})});
}
