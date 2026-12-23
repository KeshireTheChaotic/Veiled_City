// Rule reference (native audit):
// SRD 2.0 pp. 47-49: action/reaction roll procedure, Duality, modifiers, Hope/Fear
// pp. 86-90: GM rolls and Difficulty. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7: owner control and dice integrity.
import {createHash} from 'node:crypto';
import {domainFeatureCompletionPlan} from './domain-feature-rules.js';
import {inspectOwnerReceiptSource} from './owner-receipt-source.js';
import {ownerAudience} from './shared-owner-audience.js';
import {imposedStressOutcome,ordinaryPcLifeReady} from './pc-resources.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

/** Native application controller for the existing source-owned condition family.
 * The host supplies current pre-roll arbitration, not the model or owner.
 * No command registration or default runtime readiness grant is implied. */
export function createOwnerRollController({actionStore,sourceAuthority,preparation,lifecycle,ownerInspector,notices,choices,featureOptions,readContinuation,readCommittedInteraction=null,beforePlannedDraw=null,rng}){
 const rolls=actionStore?.rolls;
 if(!rolls||['read','readPcLife','inspectFeatureUseBinding','commitActionRoll','readActionRollSettlement','resolveFeatureAction','commitFeatureCondition','readFeatureConditionConsequence','inspectGmRollPass'].some(k=>typeof actionStore[k]!=='function')||
 ['inspectReference','revalidate'].some(k=>typeof sourceAuthority?.[k]!=='function')||typeof preparation?.inspectRequest!=='function'||['noticeDelivered','ownerRolled'].some(k=>typeof lifecycle?.[k]!=='function')||typeof ownerInspector?.inspect!=='function'||['publish','reconcile'].some(k=>typeof notices?.[k]!=='function')||['accept','readNative','readRecorded'].some(k=>typeof choices?.[k]!=='function')||typeof featureOptions?.check!=='function'||typeof rng!=='function')throw new TypeError('Complete native owner-roll controller dependencies required');
 const planned=(c,q)=>actionStore.readNativeOwnerActionRollBinding?.(c,q)??null;
 const intrinsic=(c,q)=>actionStore.readFeatureConditionConsequence(c,q)??actionStore.readNativeOwnerActionIntrinsic?.(c,q)??null;
 const planOptions=()=>({...featureOptions,readOwnerRollChoice:choices.readRecorded,rng,readContinuation});
 function inspect(c,q){
  const r=rolls.readRequest(c,q),a=actionStore.read(c,q);
  if(!r||a?.kind!=='ordinary_roll'||a.actorId!==r.actorId||a.ownerUserId!==r.ownerUserId||a.sceneId!==r.sceneId||a.sourceRef!==r.sourceRef||a.sourceRevision!==r.sourceRevision)throw new Error('Current native feature roll lifecycle required');
  const source=sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision);
  if(source.campaign!==c||source.scene!==r.sceneId||source.principal!==r.ownerUserId||!ownerAudience(source.recipients,source.principal,actionStore.readNativeOwnerActionRollPlan?.(c,source.id),q,actionStore.readNativeOwnerActionPredecessor?.(c,q))||!source.actors.includes(r.actorId))throw new Error('Private native roll owner required');
  const plan=planned(c,q),request=plan?actionStore.nativeOwnerActionRollPorts(c,q,planOptions()).preparation.inspectRequest(source,q):preparation.inspectRequest(source,q),binding=plan?actionStore.inspectNativeOwnerActionRollBinding(c,q,planOptions()).b:actionStore.inspectFeatureUseBinding(c,q,planOptions());
  return {source,request,binding,action:a};
 }
 async function publish(c,q,{signal}={}){
  signal?.throwIfAborted();const {source,action}=inspect(c,q);
  if(!['awaiting_notice','awaiting_player_roll'].includes(action.status)||rolls.readResultForRequest(c,q))throw new Error('Current unrolled feature required');
  const delivery=rolls.readNoticePublication(c,q)?await notices.reconcile(source,q,{signal}):await notices.publish(source,q,{signal});
  signal?.throwIfAborted();inspect(c,q);lifecycle.noticeDelivered(source,q);return delivery;
 }
 async function resolve(event,{signal}={}){
  signal?.throwIfAborted();const choice=await choices.accept(event,{signal,canReadCommitted:r=>!!r&&!!intrinsic(r.campaignId,r.requestRef)});
  return settleChoice(choice,{signal});
 }
 // The original interaction receipt describes the intrinsic result. A
 // later verified group terminal must not rewrite its hash or claim new dice.
 function terminalGroup(c,q,consequence){
  const group=actionStore.readGroupReactionCompletion?.(c,q);
  if(group&&(group.kind!=='native_group_reaction_terminal'||group.requestRef!==q||group.campaignId!==c||group.effectsCommitted!==true||group.allActionConsequencesCommitted!==true||hash(group.actionBefore)!==hash(consequence.actionAfter)))throw new Error('Exact group terminal continuation required');
  return group??null;
 }
 // A saved choice may be settled after a crash only if its dice already exist.
 // No recovery call may enter the entropy branch.
 async function settleChoice(choice,{signal,allowDraw=true,recoveryOnly=false}={}){
  const c=choice.campaignId,q=choice.requestRef;
  if(choice.purpose!=='owner_roll_choice_evidence'||choice.decision!=='roll'||choice.executionAuthority!==false)throw new Error('Observed native owner choice required');
  if(planned(c,q)){
   signal?.throwIfAborted();
   const plan=actionStore.readNativeOwnerActionPlanForRequest(c,q);
   const live=(plan?.recoveredPeerEvidence||plan?.aggregateDefensePaymentHash)&&!intrinsic(c,q)?await beforePlannedDraw?.(c,q,{signal}):null;
   const o={...planOptions(),recoveredVerification:plan?.recoveredPeerEvidence?live:null,aggregateVerification:plan?.aggregateDefensePaymentHash?live:null,recoveryOnly,check:()=>{signal?.throwIfAborted();featureOptions.check();}};
   let dice=rolls.readResultForRequest(c,q);
   if(!dice){if(!allowDraw)throw Error('No recorded native dice; recovery cannot roll');dice=actionStore.drawNativeOwnerActionRoll(c,q,choice,o);}
   if(!intrinsic(c,q)&&actionStore.inspectNativeOwnerRollReview){
    let review=actionStore.inspectNativeOwnerRollReview(c,q,o);
    if(review?.pendingTrigger){if(!allowDraw)throw Error('No recorded recovery trigger; recovery cannot roll');actionStore.prepareNativeOwnerRollReviewTrigger(c,q,choice,o);review=actionStore.inspectNativeOwnerRollReview(c,q,o);}
    const verdict=review&&rolls.readReviewChoice(c,q,review.kind??null);
    if(review&&!verdict){
     const notice=await notices.review(review.source,q,review.roll,{signal,check:o.check,kind:review.kind,trigger:review.trigger,cost:review.cost});
     return {status:'awaiting_owner_roll_review',requestRef:q,receiptRef:notice.id,...(review.kind?{reviewKind:review.kind}:{})};
    }
    if(review&&verdict.status!=='recorded')throw Error('Claimed owner reroll needs reconciliation');
   }
   const consequence=actionStore.settleNativeOwnerActionRoll(c,q,choice,o),settlement=actionStore.readActionRollSettlement(c,q);
   return projection(q,dice,settlement,consequence,settlement.evidence.result);
  }
  const savedConsequence=actionStore.readFeatureConditionConsequence(c,q);
  const savedDice=rolls.readResultForRequest(c,q);
  if(savedConsequence){
   const source=sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision),settlement=actionStore.readActionRollSettlement(c,q),action=actionStore.read(c,q);
   const check=()=>{signal?.throwIfAborted();featureOptions.check();if(hash(choices.readRecorded(choice.interactionId))!==hash(choice)||!sourceAuthority.revalidate(source))throw new Error('Native owner choice changed');};
   check();const group=terminalGroup(c,q,savedConsequence);
   if(!savedDice||savedDice.interactionId!==choice.interactionId||savedDice.interactionBindingHash!==choice.bindingHash||settlement?.request.rollRef!==savedDice.id||settlement.evidence.result.id!==savedDice.id||savedConsequence.request.rollRef!==savedDice.id||hash(action)!==hash(group?.actionAfter??savedConsequence.actionAfter))throw new Error('Native committed action replay requires reconciliation');
   if(group){check();return projection(q,savedDice,settlement,savedConsequence,settlement.evidence.result);}
   const options={...featureOptions,check},receipt=savedConsequence.allActionConsequencesCommitted===true?actionStore.resolveFeatureAction(source,savedConsequence.request,options):actionStore.commitFeatureCondition(source,savedConsequence.request,options);
   return projection(q,savedDice,settlement,receipt,settlement.evidence.result);
  }
  let initial=inspect(c,q),decision=null;
  const current=()=>{signal?.throwIfAborted();featureOptions.check();if(hash(choices.readRecorded(choice.interactionId))!==hash(choice)||!sourceAuthority.revalidate(initial.source))throw new Error('Native owner choice changed');};
  current();
  let dice=rolls.readResultForRequest(c,q);
  if(!dice){if(!allowDraw)throw new Error('No recorded native dice; recovery cannot roll');
   if(initial.action.status!=='awaiting_player_roll')throw new Error('Delivered owner roll lifecycle required');
   const check=()=>{
    current();const {request,binding}=inspect(c,q),hold=rolls.readFearHold(c,q);
    if(hold?.status==='held')throw new Error('Native Fear interruption holds this owner roll');
    const next=actionStore.inspectGmRollPass(c,q,featureOptions);
    if(next?.campaignId!==c||next.requestRef!==q||next.sourceRef!==request.sourceRef||next.sourceRevision!==request.sourceRevision||next.termHash!==request.termProof.hash||next.bindingHash!==hash(binding)||next.status!=='ready'||typeof next.id!=='string'||!next.id||hold?.status==='completed'&&typeof readContinuation!=='function')throw new Error('Current source-bound native GM roll arbitration required');
    if(decision&&hash(decision)!==hash(next))throw new Error('Native pre-roll arbitration changed');
    decision=structuredClone(next);
   };
   check();
   dice=rolls.generateOwnerRoll(c,q,{interactionId:choice.interactionId,ownerUserId:choice.ownerUserId,bindingHash:choice.bindingHash},{check,rng,readContinuation});
  }
  current();initial=inspect(c,q);
  if(dice.interactionId!==choice.interactionId||dice.interactionBindingHash!==choice.bindingHash)throw new Error('Another owner choice already generated these dice');
  const {source,binding}=initial,result=ownerInspector.inspect(source,{requestRef:q,rollRef:dice.id});
  if(initial.action.status==='awaiting_player_roll')lifecycle.ownerRolled(source,q,dice.id);
  current();
  const action=actionStore.read(c,q),life=actionStore.readPcLife(c,action.actorId);
  const existing=actionStore.readActionRollSettlement(c,q);
  const settlement=actionStore.commitActionRoll(existing?.request??{campaignId:c,requestRef:q,rollRef:dice.id,expectedActionRevision:action.revision,expectedHopeRevision:life.hope.revision,expectedLifeRevision:life.life.revision},{sourceAuthority,ownerInspector,rollStore:rolls,readEncounter:(campaign,scene)=>actionStore.readEncounter(campaign,scene,featureOptions),check:current});
  if(settlement.request.rollRef!==dice.id||hash(settlement.evidence.result)!==hash(result))throw new Error('Native settlement requires reconciliation');
  let consequence=actionStore.readFeatureConditionConsequence(c,q);
  const input=consequence?.request??{campaignId:c,requestRef:q,rollRef:dice.id,expectedActionRevision:actionStore.read(c,q).revision};
  let complete=false;
  try{domainFeatureCompletionPlan(binding.feature,binding.input.locator.source_hash,result);complete=true;}catch{}
  const options={...featureOptions,check:current,rng};
  consequence=consequence?.allActionConsequencesCommitted===true||complete&&!consequence?actionStore.resolveFeatureAction(source,input,options):actionStore.commitFeatureCondition(source,input,options);
  current();
  return projection(q,dice,settlement,consequence,result);
 }
 async function resolveReview(event,binding,{signal,check,decision}={}){
  if(typeof check!=='function'||!['keep','reroll','physical','magic','hp','stress','activate','decline','condition','relocate','hope_only','stress_only','both'].includes(decision))throw Error('Observed private roll review required');
  const c=binding.campaignId,q=binding.requestRef;
  const current=()=>{signal?.throwIfAborted();featureOptions.check();check();};
  const o={...planOptions(),check:current},review=actionStore.inspectNativeOwnerRollReview(c,q,o);
  if(!review||!(review.decisions??['keep','reroll']).includes(decision)||review.source.principal!==binding.principal||review.original.channelId!==binding.channelId)throw Error('Current owner roll review required');
  const notice=await notices.review(review.source,q,review.roll,{signal,event,check:current,kind:review.kind,trigger:review.trigger,cost:review.cost});
  actionStore.chooseNativeOwnerRollReview(c,q,{decision,messageId:notice.messageId,interactionId:binding.id,bindingHash:hash(binding),
   createdTimestamp:event.createdTimestamp},o);
  return settleChoice(review.original,{signal,allowDraw:false});
 }
 function projection(q,dice,settlement,consequence,result){
  // SRD p.73: report the already-paid pre-roll cost separately from
  // Duality gains/clears and post-hit costs; never apply it again.
  const paid=actionStore.readFeatureUseClaim?.(settlement.request.campaignId,q)?.payment?.rule;
  return Object.freeze({status:consequence.allActionConsequencesCommitted?'resolved':'awaiting_consequence',requestRef:q,rollRef:dice.id,roll:{hope:result.hope,fear:result.fear,total:result.total,duality:result.duality,difficulty:result.difficulty,success:result.success,...(result.criticalConversion?{naturalDuality:result.naturalDuality,criticalSource:'equipment'}:{})},resources:paid?{...settlement.effects,...(paid.resource==='stress'?{preRollStressSpent:paid.cost}:{preRollHopeSpent:paid.cost})}:settlement.effects,consequenceRef:consequence.id,...(consequence.deathRequestRef?{deathRequestRef:consequence.deathRequestRef}:{}),publicationAuthority:false});
 }
 // Historical read of a fully committed intrinsic outcome. Never enters
 // resolve(), which can claim entropy, and never re-evaluates historical odds.
 function recoverCommitted(b,{recoveryDeathRef=null,peerDeathRef=null}={}){
  const c=b.campaignId,q=b.requestRef,choice=choices.readRecorded(b.id),dice=rolls.readResultForRequest(c,q),settlement=actionStore.readActionRollSettlement(c,q),consequence=intrinsic(c,q),request=rolls.readRequest(c,q),action=actionStore.read(c,q);
  if(!choice||!dice||!settlement||!consequence||!request)return null;
  // A recovered death invalidates the old live conversation epoch. This
  // native read is historical only and does not reauthorize the old action.
  const recovery=recoveryDeathRef&&actionStore.readIncomingDeathOutcome(c,recoveryDeathRef);
  if(recoveryDeathRef&&(!recovery||recovery.status!=='resolved'||recovery.after?.life.deathState?.status!=='recovered'||consequence.successStressRef!==recoveryDeathRef||consequence.deathRequestRef!=='incoming-death:'+recoveryDeathRef||recovery.causeRef!=='incoming-damage:'+recoveryDeathRef||hash(recovery.before)!==hash(consequence.resourceAfter)||actionStore.readPeerHit?.(c,q)))throw Error('Exact self-caused recovered owner receipt required');
  // SRD p.53 / Agency-Preserving section 4: an ended life revokes
  // live action authority, not the already committed mixed attack.
  // Only this exact historical read is admitted. No new action or
  // publication authority is returned, and the ordinary live path stays intact.
  // SRD pp. 50,53: a recovered PC may receive independent imposed Stress.
  // Accept only its exact committed nonlethal transition, not arbitrary drift.
  function currentPeerResources(death){
   const state=actionStore.readPcLife(c,b.actorId),gm=actionStore.readGmRollConsequence?.(c,q);
   if(gm?.kind!=='native_gm_roll_stress')return hash(state)===hash(death.after);
   if(death.after.life.deathState.status!=='recovered'||!ordinaryPcLifeReady(death.after.life)||gm.deathRecoveryRef!==death.id||gm.deathRecoveryHash!==hash(death)||gm.id!=='gm-roll-consequence:'+hash(q)||gm.requestRef!==q||gm.campaignId!==c||gm.actorId!==b.actorId||gm.ownerUserId!==b.principal||gm.sceneId!==b.sceneId||gm.request?.rollRef!==dice.id||gm.request.expectedLifeRevision!==death.after.life.revision||gm.request.expectedActionRevision!==consequence.actionAfter.revision||gm.effectsCommitted!==true||gm.allActionConsequencesCommitted!==true||gm.publicationAuthority!==false||hash(gm.before)!==hash(death.after)||hash(gm.actionBefore)!==hash(consequence.actionAfter)||hash(gm.actionAfter)!==hash(actionStore.read(c,q)))return false;
   const plan=imposedStressOutcome({stress:death.after.life.stress,hp:death.after.defenses.hp});
   if(plan.deathChoiceRequired||gm.stressMarked!==plan.stressMarked||(gm.hpMarked??0)!==plan.hpMarked||gm.deathRequestRef)return false;
   const after={...death.after,life:plan.stressMarked?{...death.after.life,stress:plan.stress,revision:death.after.life.revision+1}:death.after.life,defenses:plan.hpMarked?{...death.after.defenses,hp:plan.hp,revision:death.after.defenses.revision+1}:death.after.defenses};
   if(plan.hpMarked){const cause=actionStore.readIncomingDamage(c,gm.id);if(cause?.kind!=='imposed_stress_overflow'||cause.gmConsequenceRef!==gm.id||cause.requestRef!==q||hash(cause.before)!==hash(death.after.defenses)||hash(cause.after)!==hash(after.defenses)||cause.outcome?.hpMarks!==1||cause.outcome.deathChoiceRequired!==false||cause.outcome.effectsCommitted!==true)return false;}
   return hash(gm.after)===hash(after)&&hash(state)===hash(after);
  }
  function peerHistory(){
   if(!peerDeathRef)return null;
   if(recoveryDeathRef||typeof readCommittedInteraction!=='function')throw Error('Exact historical mixed peer death required');
   const hit=actionStore.readPcAttack?.(c,q),completion=actionStore.readPeerHitCompletion?.(c,q),death=actionStore.readIncomingDeathOutcome(c,peerDeathRef),transport=readCommittedInteraction(b.id);
   // SRD pp. 47-50,53: a successful Hope/Critical mixed attack becomes
   // terminal on the last exact defense/death receipt, not a GM move.
   const terminalHope=consequence.result?.success===true&&['Hope','Critical'].includes(consequence.result.duality);
   if(terminalHope&&(completion?.actionAfter?.status!=='resolved'||hash(actionStore.read(c,q))!==hash(completion.actionAfter)||actionStore.readGmRollConsequence(c,q)||actionStore.readActiveGroupReactionTrigger?.(c,q)))throw Error('Exact terminal historical mixed success required');
   if(!hit?.hostileCohort||!completion||completion.deathPending||completion.attackerDeathRef!==peerDeathRef||
     (!terminalHope&&consequence.result?.duality!=='Fear')||consequence.allActionConsequencesCommitted!==false||
     death?.status!=='resolved'||!['dead','unconscious','recovered'].includes(death.after?.life?.deathState?.status)||
     death.effectsCommitted!==true||death.actorBefore?.actorId!==b.actorId||death.actorBefore.ownerUserId!==b.principal||death.actorBefore.controlRevision!==request.controlRevision||
     death.causeRef!=='incoming-damage:'+peerDeathRef||hash(completion.attackerAfter)!==hash(death.after)||!currentPeerResources(death)||
     transport?.processing!=='committed'||transport.ack!=='deferred'||transport.bindingHash!==hash(b)||hash(transport.binding)!==hash(b)||
     transport.receipt?.id!==consequence.id)throw Error('Exact historical mixed peer death required');
   return {deathRef:peerDeathRef,deathHash:hash(death),completionHash:hash(completion),transportHash:hash(transport),receiptHash:transport.receipt.hash};
  }
  const peer=peerHistory();
  const historical=()=>inspectOwnerReceiptSource(sourceAuthority,choice,{campaignId:c,sceneId:b.sceneId,actorId:b.actorId,ownerUserId:b.principal},{privateAudience:true});
  const metadata=recovery||peer?historical():null;
  const source=recovery||peer?null:sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision),gm=actionStore.readGmRollConsequence?.(c,q),group=terminalGroup(c,q,consequence);
  const originRef=metadata?.sourceRef??source.id,originRevision=metadata?.sourceRevision??source.revision;
  if(choice.campaignId!==c||choice.requestRef!==q||choice.interactionId!==b.id||choice.actorId!==b.actorId||choice.ownerUserId!==b.principal||choice.sceneId!==b.sceneId||choice.channelId!==b.channelId||request.sourceRef!==originRef||request.sourceRevision!==originRevision||(!metadata&&(source.campaign!==c||source.scene!==b.sceneId||source.principal!==b.principal||!ownerAudience(source.recipients,b.principal,actionStore.readNativeOwnerActionRollPlan?.(c,source.id),q,actionStore.readNativeOwnerActionPredecessor?.(c,q))||!source.actors.includes(b.actorId)))||dice.interactionId!==b.id||dice.interactionBindingHash!==choice.bindingHash||settlement.request.rollRef!==dice.id||settlement.evidence.result.id!==dice.id||consequence.request.rollRef!==dice.id||(consequence.kind==="native_owner_action_intrinsic"?consequence.effectsCommitted!==true:consequence.featureEffectsCommitted!==true)||settlement.effectsCommitted!==true||gm&&group||hash(action)!==hash(group?.actionAfter??gm?.actionAfter??actionStore.readPeerHitCompletion?.(c,q)?.actionAfter??consequence.actionAfter)||gm&&hash(gm.actionBefore)!==hash(consequence.actionAfter))throw new Error('Exact committed native owner roll recovery required');
  featureOptions.check();
  const result=projection(q,dice,settlement,consequence,settlement.evidence.result);
  if(peer?(hash(peerHistory())!==hash(peer)||hash(historical())!==hash(metadata)||peer.receiptHash!==hash(result)):recovery?hash(historical())!==hash(metadata)||hash(actionStore.readIncomingDeathOutcome(c,recoveryDeathRef))!==hash(recovery):!sourceAuthority.revalidate(source))throw new Error('Native recovery source changed');
  const proof={kind:'native_roll_interaction_receipt',bindingHash:hash(b),campaignId:c,sceneId:b.sceneId,actorId:b.actorId,ownerUserId:b.principal,sourceRef:originRef,sourceRevision:originRevision,receipt:{id:result.consequenceRef,hash:hash(result)},result};
  if(peer&&gm?.kind==='native_gm_roll_stress'){
   const scope={campaignId:c,sceneId:b.sceneId,actorId:b.actorId,ownerUserId:b.principal},origin={...inspectOwnerReceiptSource(sourceAuthority,request,scope,{privateAudience:true}),peerDeathRef,peerDeathHash:peer.deathHash,peerCompletionHash:peer.completionHash,receiptHash:hash(proof),channelId:b.channelId};
   if(gm.originHash!==hash({request,dice,settlement,intrinsic:consequence,source:origin,result:settlement.evidence.result}))throw Error('Exact historical mixed GM transition required');
  }
  return proof;
 }
 async function resumeRecorded(b,{signal}={}){
  signal?.throwIfAborted();
  const c=b.campaignId,q=b.requestRef,dice=rolls.readResultForRequest(c,q),choice=choices.readNative(b.id),settlement=actionStore.readActionRollSettlement(c,q);
  if(!dice||!choice||dice.interactionId!==b.id||dice.interactionBindingHash!==choice.bindingHash||choice.campaignId!==c||choice.requestRef!==q||choice.actorId!==b.actorId||choice.sceneId!==b.sceneId||choice.ownerUserId!==b.principal||choice.channelId!==b.channelId||intrinsic(c,q))throw new Error('Exact recorded unfinished owner roll required');
  if(settlement&&hash(actionStore.readPcLife(c,b.actorId))!==hash(settlement.after))throw new Error('Recorded owner settlement resources changed');
  return settleChoice(choice,{signal,allowDraw:false,recoveryOnly:true});
 }
 return Object.freeze({publish,resolve,resolveReview,recoverCommitted,resumeRecorded});
}
