// Rule reference (native audit):
// SRD 2.0 pp. 47-49, 86-90: action outcomes and GM consequences
// p. 50: imposed Stress
// pp. 93-94: adversary features. Veiled City content/ENGINE/DAGGERHEART_MULTIPLAYER_CORE.md: Investigation and Hope and Fear
// ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7.
import {createHash} from 'node:crypto';
import {imposedStressOutcome,ordinaryPcLifeReady} from './pc-resources.js';
import {readDeliveredNarrative} from '../publication-memory.js';
import {inspectOwnerReceiptSource} from './owner-receipt-source.js';
import {ownerAudience} from './shared-owner-audience.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const decode=r=>r?JSON.parse(r.data):null;
const key=q=>'gm-roll-consequence:'+hash(q);
/** Native GM move, not an activation cost or arbitrary resource edit.
 * Stress overflow is a direct HP mark, not an attack. Excludes
 * additional affected owners until their reaction routes are qualified. */
export function createGmRollConsequences({db,tx,rollStore,readAction,readPcLife,actionRolls,featureConditions,recordFinalHpEligibility,readGroupReactionTrigger,readOwnerActionIntrinsic=()=>null,readPeerHitCompletion=()=>null,readDeathOutcome=()=>null,readOwnerActionPlan=()=>null,readOwnerActionPredecessor=()=>null}){
 const read=(c,q)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key(q)));
 function execute(gm,input,options,preview=false,move='mark_stress'){
  if(!input||Object.keys(input).sort().join(',')!=='campaignId,expectedActionRevision,expectedLifeRevision,requestRef,rollRef'||![input.campaignId,input.requestRef,input.rollRef].every(id)||![input.expectedActionRevision,input.expectedLifeRevision].every(v=>Number.isSafeInteger(v)&&v>=1)||typeof options?.check!=='function')throw new Error('Closed GM Stress consequence request required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,q=r.requestRef;
  const {gmSourceAuthority,sourceAuthority,readActor,readScene}=options;
  let evidence,committed;
  function ancestry(){
   options.check();
   if(readGroupReactionTrigger(c,q))throw new Error('Native group reaction already owns this GM consequence opportunity');
   if(hash(input)!==signature||!gmSourceAuthority.revalidate(gm)||gm.campaign!==c||gmSourceAuthority.inspectControl(gm).kind!=='world')throw new Error('Current independent GM world authority required');
   const request=rollStore.readRequest(c,q),dice=rollStore.readResultForRequest(c,q),settlement=actionRolls.readActionRollSettlement(c,q),intrinsic=featureConditions.readFeatureConditionConsequence(c,q)??readOwnerActionIntrinsic(c,q);
   const result=settlement?.evidence?.result;
   // SRD 2.0 pp. 50, 72, 92: finish the affected owner's damage window before the GM consequence.
   const effect=intrinsic?.effectRef&&decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,intrinsic.effectRef));
   if(effect?.peerTarget||effect?.peerChildRefs?.length){
    // SRD pp. 50,53,72,92: a damage receipt alone is not terminal when
    // final HP requires the affected owner's death move. Use the same
    // verified completion reader as the private defense transport.
    const peer=readPeerHitCompletion(c,q);
    if(!peer||peer.hitRef!==effect.id||peer.deathPending)throw Error('Pending peer damage or death move must be resolved before GM continuation');
   }
   // Native-only recovered self-death path: historical receipt ancestry is
   // not a live declaration or a bypass for ordinary roll execution.
   const recoveryRef=options.recoveryDeathRef,scope=request&&{campaignId:c,sceneId:request.sceneId,actorId:request.actorId,ownerUserId:request.ownerUserId};
   let source;
   if(recoveryRef){
    const cause=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'incoming-damage:'+recoveryRef)),death=request&&intrinsic&&recoveredDeath({request,intrinsic,settlement}),transport=dice&&options.readIncomingInteraction?.(dice.interactionId),projection=options.recoveryRollResult;
    const ref='gm-stress-selection:'+hash([c,q]),op=options.knowledgeStore?.proposal(c,ref),choice=options.knowledgeStore?.proposal(c,ref+':decision');
    if(move!=='mark_stress'||effect?.peerTarget||effect?.peerChildRefs?.length||!death||intrinsic.successStressRef!==recoveryRef||intrinsic.deathRequestRef!=='incoming-death:'+recoveryRef||cause?.successStressRef!==recoveryRef||cause.requestRef!==q||death.causeRef!==cause.id||cause.outcome?.deathChoiceRequired!==true||cause.outcome.effectsCommitted!==true||
     op?.kind!=='native_gm_consequence_opportunity'||op.requestRef!==q||op.sourceRef!==request.sourceRef||op.sourceRevision!==request.sourceRevision||choice?.kind!=='native_gm_consequence_selection'||choice.requestRef!==q||choice.move!=='defer'||choice.explicitDeathDefer!==true||choice.executionAuthority!==false||
     transport?.processing!=='committed'||transport.bindingHash!==hash(transport.binding)||transport.binding.requestRef!==q||transport.binding.actorId!==scope.actorId||transport.binding.principal!==scope.ownerUserId||transport.binding.sceneId!==scope.sceneId||transport.binding.campaignId!==c||transport.receipt?.id!==intrinsic.id||transport.receipt.hash!==hash(projection)||projection?.rollRef!==dice.id||projection.consequenceRef!==intrinsic.id||projection.deathRequestRef!==intrinsic.deathRequestRef||projection.status!=='awaiting_consequence')throw Error('Exact deferred recovered self-death authority required');
    source=inspectOwnerReceiptSource(sourceAuthority,request,scope,{privateAudience:true});
    if(!preview){
     const recoveryBinding={deathRef:death.id,deathHash:hash(death),originalOpportunityHash:hash(op),originalSelectionHash:hash(choice)},key='gm-recovery-selection:'+hash([c,q,death.id,hash(death)]),saved=options.knowledgeStore.proposal(c,key),selected=options.knowledgeStore.proposal(c,key+':decision');
     if(saved?.kind!=='native_gm_consequence_opportunity'||selected?.kind!=='native_gm_consequence_selection'||saved.requestRef!==q||selected.requestRef!==q||saved.gmSourceRef!==gm.id||saved.gmSourceRevision!==gm.revision||saved.sourceRef!==request.sourceRef||saved.sourceRevision!==request.sourceRevision||selected.move!=='mark_stress'||selected.executionAuthority!==false||hash(saved.recoveryBinding)!==hash(recoveryBinding)||hash(selected.recoveryBinding)!==hash(recoveryBinding)||selected.candidateHash!==saved.candidateHash)throw Error('Exact recovered GM decision required');
    }
   }else if(options.peerDeathRef){
    // SRD pp. 53, 86-87: resolved death does not grant another owner action.
    // Independent fiction, or nonlethal imposed Stress after recovery,
    // verified against committed transport and aggregate death ancestry.
    const peer=readPeerHitCompletion(c,q),death=readDeathOutcome(c,options.peerDeathRef),proof=options.readHistoricalPeerRoll?.(),transport=dice&&options.readIncomingInteraction?.(dice.interactionId);
    if(move!=='fiction_only'&&(move!=='mark_stress'||death?.after?.life?.deathState?.status!=='recovered'||!ordinaryPcLifeReady(death.after.life))||!effect?.hostileCohort||!peer||peer.deathPending||peer.attackerDeathRef!==options.peerDeathRef||
     death?.status!=='resolved'||!['dead','unconscious','recovered'].includes(death.after?.life.deathState?.status)||death.effectsCommitted!==true||hash(peer.attackerAfter)!==hash(death.after)||death.actorBefore?.actorId!==scope.actorId||death.actorBefore.ownerUserId!==scope.ownerUserId||death.actorBefore.controlRevision!==request.controlRevision||
     result?.duality!=='Fear'||proof?.kind!=='native_roll_interaction_receipt'||proof.campaignId!==c||proof.sceneId!==scope.sceneId||proof.actorId!==scope.actorId||proof.ownerUserId!==scope.ownerUserId||proof.sourceRef!==request.sourceRef||proof.sourceRevision!==request.sourceRevision||
     transport?.processing!=='committed'||transport.ack!=='deferred'||transport.bindingHash!==hash(transport.binding)||proof.bindingHash!==transport.bindingHash||transport.binding.requestRef!==q||transport.binding.id!==dice.interactionId||transport.receipt?.id!==intrinsic.id||hash(proof.receipt)!==hash(transport.receipt)||hash(proof.result)!==transport.receipt.hash||proof.result?.rollRef!==dice.id||proof.result.consequenceRef!==intrinsic.id||proof.result.publicationAuthority!==false)throw Error('Exact historical mixed fiction authority required');
    const terminal=death.move==='blaze_of_glory';
    if(terminal){if(move!=='fiction_only'||typeof options.terminalPredecessor?.validate!=='function'||!options.terminalPredecessor.dependency)throw Error('Exact terminal GM predecessor required');options.terminalPredecessor.validate();}
    source={...inspectOwnerReceiptSource(sourceAuthority,request,scope,{privateAudience:true}),...(terminal?{terminalBinding:options.terminalPredecessor.dependency}:{}),peerDeathRef:options.peerDeathRef,peerDeathHash:hash(death),peerCompletionHash:hash(peer),receiptHash:hash(proof),channelId:transport.binding.channelId};
   }else source=request&&sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision);
   if(!source||(!recoveryRef&&!options.peerDeathRef&&(source.campaign!==c||source.scene!==gm.scene||source.principal!==request.ownerUserId||!ownerAudience(source.recipients,source.principal,readOwnerActionPlan(c,request.sourceRef),q,readOwnerActionPredecessor(c,q))||!source.actors.includes(request.actorId)||sourceAuthority.inspectControl(source).role!=='owner'))||scope.sceneId!==gm.scene||!dice||dice.id!==r.rollRef||settlement?.request.rollRef!==dice.id||settlement.effectsCommitted!==true||intrinsic?.request.rollRef!==dice.id||(intrinsic.kind==="native_owner_action_intrinsic"?intrinsic.effectsCommitted!==true:intrinsic.featureEffectsCommitted!==true)||intrinsic.allActionConsequencesCommitted!==false||intrinsic.sourceRef!==(recoveryRef||options.peerDeathRef?source.sourceRef:source.id)||intrinsic.sourceRevision!==(recoveryRef||options.peerDeathRef?source.sourceRevision:source.revision)||intrinsic.actionAfter.status!=='awaiting_consequence'||intrinsic.actionAfter.revision!==r.expectedActionRevision||result?.id!==dice.id||typeof result.success!=='boolean'||!['Hope','Fear'].includes(result.duality)||result.success&&result.duality!=='Fear'||rollStore.readFearHold(c,q)?.status==='held')throw new Error('Committed unresolved action roll requiring a GM move required');
   return {request,dice,settlement,intrinsic,source,result};
  }
  // SRD pp. 50,53,86-87: a resolved Risk It All recovery may restore the
  // actor before the independent Fear consequence is chosen. The exact
  // death cause, owner, original resource frame and terminal receipt must
  // agree; do not accept an arbitrary later resource revision as recovery.
  function recoveredDeath(base){
   const peer=readPeerHitCompletion(c,q),ref=peer?.attackerDeathRef?'incoming-death:'+peer.attackerDeathRef:base.intrinsic.deathRequestRef;
   if(!ref)return null;
   if(!ref.startsWith('incoming-death:'))throw Error('Exact native death request required');
   const causeRef=ref.slice('incoming-death:'.length),death=readDeathOutcome(c,causeRef);
   if(!death||death.status!=='resolved'||death.after?.life.deathState?.status!=='recovered')return null;
   const original=peer?.attackerRetaliation?.after??base.intrinsic.resourceAfter??base.settlement.after;
   if(death.id!=='incoming-death-outcome:'+causeRef||death.requestRef!==ref||death.causeRef!=='incoming-damage:'+causeRef||death.effectsCommitted!==true||death.actorBefore?.actorId!==base.request.actorId||death.actorBefore?.ownerUserId!==base.request.ownerUserId||death.actorBefore?.controlRevision!==base.request.controlRevision||hash(death.before)!==hash(original)||!ordinaryPcLifeReady(death.after.life)||death.after.life.deathState.request!==ref||death.after.defenses.hp.current>=death.after.defenses.hp.max)throw Error('Exact recovered native death ancestry required');
   return death;
  }
  function inspect(){
   const base=ancestry(),a=readAction(c,q),state=readPcLife(c,a?.actorId),actor=readActor(c,a?.actorId),scene=readScene(c,gm.scene),life=state?.life;
   // SRD pp. 50, 86-87: a successful Fear attack can mark its owner's final HP
   // through a compulsory feature. A fictional GM move may still be resolved
   // without moving the fallen PC or deciding their death move.
   const recovery=recoveredDeath(base),peer=readPeerHitCompletion(c,q),pendingFinalHp=!!base.intrinsic.deathRequestRef&&state?.defenses.hp.current===state?.defenses.hp.max;
   const historicalFiction=!!options.peerDeathRef&&move==='fiction_only'&&['dead','unconscious','recovered'].includes(life?.deathState?.status);
   if(hash(a)!==hash(base.intrinsic.actionAfter)||!actor||actor.kind!=='pc'||(!historicalFiction?actor.status!=='active':!['active','dead'].includes(actor.status))||actor.ownerUserId!==a.ownerUserId||actor.controllerUserId!==a.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==base.request.controlRevision||actor.sceneId!==gm.scene||!historicalFiction&&!ordinaryPcLifeReady(life)||life.controlRevision!==actor.controlRevision||life.ownerUserId!==actor.ownerUserId||life.revision!==r.expectedLifeRevision||hash(state)!==hash(peer?.attackerAfter??recovery?.after??base.intrinsic.resourceAfter??base.settlement.after)||state.defenses.hp.current>=state.defenses.hp.max&&!(move==='fiction_only'&&(pendingFinalHp||historicalFiction))||scene?.status!=='active'||!scene.participants.some(p=>p.actorId===a.actorId&&p.userId===a.ownerUserId&&['present','late','guest'].includes(p.presence)))throw new Error('Current affected owner base GM consequence required');
   const plan=move==='mark_stress'?imposedStressOutcome({stress:life.stress,hp:state.defenses.hp}):null;
   if((options.recoveryDeathRef||options.peerDeathRef)&&plan?.deathChoiceRequired)throw Error('Further final HP requires separately qualified continuation');

   return {...base,a,state,actor,scene,plan,...(recovery?{recovery}: {})};
  }
  const candidate=e=>({kind:move,amount:move==='mark_stress'?1:0,request:r,actorId:e.a.actorId,originHash:hash([e.request,e.dice,e.settlement,e.intrinsic]),evidenceHash:hash(e),effectsCommitted:false});
  function delivered(e){
   const ref='gm-stress-selection:'+hash([c,q]),op=options.knowledgeStore.proposal(c,ref),selection=options.knowledgeStore.proposal(c,ref+':decision'),sourceRef='source:'+hash([c,e.dice.interactionId,e.a.actorId]);
   if(op?.kind!=='native_gm_consequence_opportunity'||selection?.kind!=='native_gm_consequence_selection'||selection.move!=='fiction_only'||op.requestRef!==q||selection.requestRef!==q||op.sourceRef!==(e.source.sourceRef??e.source.id)||op.sourceRevision!==(e.source.sourceRevision??e.source.revision)||op.gmSourceRef!==gm.id||op.gmSourceRevision!==gm.revision||op.fictionHash!==hash(candidate(e))||selection.candidateHash!==op.fictionHash||selection.executionAuthority!==false)throw new Error('Exact native fiction-only GM selection required');
   const store=options.narrativeStore,row=store.inspectNative(c,sourceRef),proof=readDeliveredNarrative(store,c,sourceRef),origin=sourceAuthority.inspectReference(sourceRef,proof.revision),event=sourceAuthority.eventForReference(sourceRef);
   if(e.source.terminalBinding&&(hash(op.terminalBinding)!==hash(e.source.terminalBinding)||hash(selection.terminalBinding)!==hash(e.source.terminalBinding)||!row.data.draft.receiptDependencies.some(d=>hash(d)===hash(e.source.terminalBinding))))throw Error('Exact terminal GM delivery dependency required');
   // Exact source audience either way: the owner alone, or, for an ordinary Action Roll, every reader of the
   // shared party channel (owner ruling 2026-12-10); a party channel keeps its mode.
   const channel=options.readChannel(c,proof.delivery.channelId);
   if(options.peerDeathRef&&(op.executionAuthority!==false||proof.delivery.channelId!==e.source.channelId)||!store.isLatestTurn(c,sourceRef,gm.scene)||origin.scene!==gm.scene||origin.principal!==e.a.ownerUserId||!ownerAudience(origin.recipients,e.a.ownerUserId,readOwnerActionPlan(c,e.request.sourceRef),q,readOwnerActionPredecessor(c,q))||origin.recipients.length!==1&&proof.delivery.mode!=='party'||!origin.actors.includes(e.a.actorId)||event.messageId!==e.dice.interactionId||!['private','party'].includes(proof.delivery.mode)||proof.delivery.messageId!==e.dice.interactionId||proof.audience.source_ref!==sourceRef||proof.audience.scene!==gm.scene||hash([...proof.audience.recipients].sort())!==hash([...origin.recipients].sort())||channel?.kind!==proof.delivery.mode||channel.kind==='private'&&channel.ownerUserId!==e.a.ownerUserId||channel.permissionsVerified!==true||hash([...channel.recipientIds].sort())!==hash([...origin.recipients].sort())||!row.data.draft.receiptDependencies.some(d=>d.receiptRef==='gm-fiction:'+q&&d.receiptHash===hash(selection)))throw new Error('Exact delivered private fiction consequence required');
   return {sourceRef,sourceRevision:proof.revision,deliveryHash:proof.receiptHash,selectionHash:hash(selection)};
  }
  let delivery=null;
  const current=()=>{
   const base=ancestry();
   if(committed){
    if(hash(base)!==hash({request:evidence.request,dice:evidence.dice,settlement:evidence.settlement,intrinsic:evidence.intrinsic,source:evidence.source,result:evidence.result})||committed.deathRecoveryHash&&hash(recoveredDeath(base))!==committed.deathRecoveryHash||hash(read(c,q))!==hash(committed)||hash(readAction(c,q))!==hash(committed.actionAfter)||hash(readPcLife(c,committed.actorId))!==hash(committed.after))throw new Error('GM Stress consequence changed during commit');
   }else if(evidence&&hash(inspect())!==hash(evidence))throw new Error('GM Stress consequence evidence changed');
   if(delivery&&hash(delivered(evidence))!==hash(delivery))throw new Error('Fiction consequence delivery changed');
  };
  return tx(current,()=>{
   const previous=read(c,q);
   if(previous){
    const base=ancestry();
    if(hash(previous.request)!==signature||previous.gmSourceRef!==gm.id||previous.gmSourceRevision!==gm.revision||previous.originHash!==hash(base)||previous.deathRecoveryHash&&hash(recoveredDeath(base))!==previous.deathRecoveryHash||previous.kind!==(move==='mark_stress'?'native_gm_roll_stress':'native_gm_roll_fiction')||previous.effectsCommitted!==true||hash(readAction(c,q))!==hash(previous.actionAfter))throw new Error('Immutable GM consequence replay conflict');
    return previous;
   }
   evidence=inspect();const {a,state,plan,actor,...base}=evidence;
   if(preview)return candidate(evidence);
   if(options.recoveryDeathRef){const ref='gm-recovery-selection:'+hash([c,q,evidence.recovery.id,hash(evidence.recovery)]),saved=options.knowledgeStore.proposal(c,ref);if(saved.candidateHash!==hash(candidate(evidence)))throw Error('Exact recovered GM candidate changed');}
   if(options.peerDeathRef&&move==='mark_stress'){
    const ref='gm-stress-selection:'+hash([c,q]),op=options.knowledgeStore?.proposal(c,ref),selection=options.knowledgeStore?.proposal(c,ref+':decision');
    if(!evidence.recovery||op?.kind!=='native_gm_consequence_opportunity'||selection?.kind!=='native_gm_consequence_selection'||op.requestRef!==q||selection.requestRef!==q||op.sourceRef!==evidence.source.sourceRef||op.sourceRevision!==evidence.source.sourceRevision||op.gmSourceRef!==gm.id||op.gmSourceRevision!==gm.revision||op.executionAuthority!==false||selection.executionAuthority!==false||selection.move!=='mark_stress'||selection.candidateHash!==op.candidateHash||op.candidateHash!==hash(candidate(evidence)))throw Error('Exact selected historical GM Stress candidate required');
   }
   if(move==='fiction_only')delivery=delivered(evidence);
   const after=plan?{...state,life:plan.stressMarked?{...state.life,stress:plan.stress,revision:state.life.revision+1}:state.life,defenses:plan.hpMarked?{...state.defenses,hp:plan.hp,revision:state.defenses.revision+1}:state.defenses}:state,actionAfter={...a,status:'resolved',revision:a.revision+1,gmConsequenceRef:key(q)};
   const origin={request:evidence.request,dice:evidence.dice,settlement:evidence.settlement,intrinsic:evidence.intrinsic,source:evidence.source,result:evidence.result};
   committed={id:key(q),kind:plan?'native_gm_roll_stress':'native_gm_roll_fiction',campaignId:c,requestRef:q,actorId:a.actorId,ownerUserId:a.ownerUserId,sceneId:a.sceneId,gmSourceRef:gm.id,gmSourceRevision:gm.revision,request:r,originHash:hash(origin),...(evidence.recovery?{deathRecoveryHash:hash(evidence.recovery),deathRecoveryRef:evidence.recovery.id}:{}),before:state,after,actionBefore:a,actionAfter,stressMarked:plan?.stressMarked??0,...(plan?.stressVulnerable?{stressVulnerable:true}:{}),...(plan?.hpMarked?{hpMarked:1,deathChoiceRequired:plan.deathChoiceRequired}:{}),...(plan?.deathChoiceRequired?{deathRequestRef:"incoming-death:"+key(q)}:{}),...(delivery?{delivery}:{}),effectsCommitted:true,allActionConsequencesCommitted:true,publicationAuthority:false};
   if(plan?.stressMarked)db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.life),c,a.actorId);
   if(plan?.hpMarked){
    db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.defenses),c,a.actorId);
    // Historical death-cause contract: attack carries owner ancestry, not a hit.
    const cause={id:'incoming-damage:'+key(q),kind:'imposed_stress_overflow',requestRef:q,gmConsequenceRef:committed.id,attack:{id:key(q),campaignId:c,sceneId:a.sceneId,actorId:a.actorId,ownerUserId:a.ownerUserId,controlRevision:state.life.controlRevision,sourceRef:evidence.source.sourceRef??evidence.source.id,sourceRevision:evidence.source.sourceRevision??evidence.source.revision},before:state.defenses,after:after.defenses,outcome:{hpMarks:1,deathChoiceRequired:plan.deathChoiceRequired,effectsCommitted:true}};
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,cause.id,JSON.stringify(cause));
    if(plan.deathChoiceRequired)recordFinalHpEligibility(c,key(q),cause);
   }
   db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(actionAfter),c,q);
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,committed.id,JSON.stringify(committed));
   return committed;
  });
 }
 return Object.freeze({readGmRollConsequence:read,previewGmStressConsequence:(gm,input,options)=>execute(gm,input,options,true),commitGmStressConsequence:(gm,input,options)=>execute(gm,input,options),previewGmFictionConsequence:(gm,input,options)=>execute(gm,input,options,true,'fiction_only'),commitGmFictionConsequence:(gm,input,options)=>execute(gm,input,options,false,'fiction_only')});
}
