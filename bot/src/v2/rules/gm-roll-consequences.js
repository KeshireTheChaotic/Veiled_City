import {createHash} from 'node:crypto';
import {imposedStressOutcome,ordinaryPcLifeReady} from './pc-resources.js';
import {readDeliveredNarrative} from '../publication-memory.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const decode=r=>r?JSON.parse(r.data):null;
const key=q=>'gm-roll-consequence:'+hash(q);
/** Native GM move, not an activation cost or arbitrary resource edit.
 * Stress overflow is a direct HP mark, not an attack. Excludes
 * additional affected owners until their reaction routes are qualified. */
export function createGmRollConsequences({db,tx,rollStore,readAction,readPcLife,actionRolls,featureConditions,recordFinalHpEligibility,readGroupReactionTrigger,readOwnerActionIntrinsic=()=>null}){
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
   const source=request&&sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision),result=settlement?.evidence?.result;
   if(!source||source.campaign!==c||source.scene!==gm.scene||source.principal!==request.ownerUserId||source.recipients.length!==1||source.recipients[0]!==source.principal||!source.actors.includes(request.actorId)||sourceAuthority.inspectControl(source).role!=='owner'||!dice||dice.id!==r.rollRef||settlement?.request.rollRef!==dice.id||settlement.effectsCommitted!==true||intrinsic?.request.rollRef!==dice.id||(intrinsic.kind==="native_owner_action_intrinsic"?intrinsic.effectsCommitted!==true:intrinsic.featureEffectsCommitted!==true)||intrinsic.allActionConsequencesCommitted!==false||intrinsic.sourceRef!==source.id||intrinsic.sourceRevision!==source.revision||intrinsic.actionAfter.status!=='awaiting_consequence'||intrinsic.actionAfter.revision!==r.expectedActionRevision||result?.id!==dice.id||typeof result.success!=='boolean'||!['Hope','Fear'].includes(result.duality)||result.success&&result.duality!=='Fear'||rollStore.readFearHold(c,q)?.status==='held')throw new Error('Committed unresolved action roll requiring a GM move required');
   return {request,dice,settlement,intrinsic,source,result};
  }
  function inspect(){
   const base=ancestry(),a=readAction(c,q),state=readPcLife(c,a?.actorId),actor=readActor(c,a?.actorId),scene=readScene(c,gm.scene),life=state?.life;
   if(hash(a)!==hash(base.intrinsic.actionAfter)||!actor||actor.kind!=='pc'||actor.status!=='active'||actor.ownerUserId!==a.ownerUserId||actor.controllerUserId!==a.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==base.request.controlRevision||actor.sceneId!==gm.scene||!ordinaryPcLifeReady(life)||life.controlRevision!==actor.controlRevision||life.ownerUserId!==actor.ownerUserId||life.revision!==r.expectedLifeRevision||hash(state)!==hash(base.settlement.after)||state.defenses.hp.current>=state.defenses.hp.max||scene?.status!=='active'||!scene.participants.some(p=>p.actorId===a.actorId&&p.userId===a.ownerUserId&&['present','late','guest'].includes(p.presence)))throw new Error('Current affected owner base GM consequence required');
   const plan=move==='mark_stress'?imposedStressOutcome({stress:life.stress,hp:state.defenses.hp}):null;

   return {...base,a,state,actor,scene,plan};
  }
  const candidate=e=>({kind:move,amount:move==='mark_stress'?1:0,request:r,actorId:e.a.actorId,originHash:hash([e.request,e.dice,e.settlement,e.intrinsic]),evidenceHash:hash(e),effectsCommitted:false});
  function delivered(e){
   const ref='gm-stress-selection:'+hash([c,q]),op=options.knowledgeStore.proposal(c,ref),selection=options.knowledgeStore.proposal(c,ref+':decision'),sourceRef='source:'+hash([c,e.dice.interactionId,e.a.actorId]);
   if(op?.kind!=='native_gm_consequence_opportunity'||selection?.kind!=='native_gm_consequence_selection'||selection.move!=='fiction_only'||op.requestRef!==q||selection.requestRef!==q||op.sourceRef!==e.source.id||op.sourceRevision!==e.source.revision||op.gmSourceRef!==gm.id||op.gmSourceRevision!==gm.revision||op.fictionHash!==hash(candidate(e))||selection.candidateHash!==op.fictionHash||selection.executionAuthority!==false)throw new Error('Exact native fiction-only GM selection required');
   const store=options.narrativeStore,row=store.inspectNative(c,sourceRef),proof=readDeliveredNarrative(store,c,sourceRef),origin=sourceAuthority.inspectReference(sourceRef,proof.revision),event=sourceAuthority.eventForReference(sourceRef);
   const channel=options.readChannel(c,proof.delivery.channelId);
   if(!store.isLatestTurn(c,sourceRef,gm.scene)||origin.scene!==gm.scene||origin.principal!==e.a.ownerUserId||origin.recipients.length!==1||origin.recipients[0]!==e.a.ownerUserId||!origin.actors.includes(e.a.actorId)||event.messageId!==e.dice.interactionId||proof.delivery.mode!=='private'||proof.delivery.messageId!==e.dice.interactionId||proof.audience.source_ref!==sourceRef||proof.audience.scene!==gm.scene||proof.audience.recipients.length!==1||proof.audience.recipients[0]!==e.a.ownerUserId||channel?.kind!=='private'||channel.ownerUserId!==e.a.ownerUserId||channel.permissionsVerified!==true||channel.recipientIds.length!==1||channel.recipientIds[0]!==e.a.ownerUserId||!row.data.draft.receiptDependencies.some(d=>d.receiptRef==='gm-fiction:'+q&&d.receiptHash===hash(selection)))throw new Error('Exact delivered private fiction consequence required');
   return {sourceRef,sourceRevision:proof.revision,deliveryHash:proof.receiptHash,selectionHash:hash(selection)};
  }
  let delivery=null;
  const current=()=>{
   const base=ancestry();
   if(committed){
    if(hash(base)!==hash({request:evidence.request,dice:evidence.dice,settlement:evidence.settlement,intrinsic:evidence.intrinsic,source:evidence.source,result:evidence.result})||hash(read(c,q))!==hash(committed)||hash(readAction(c,q))!==hash(committed.actionAfter)||hash(readPcLife(c,committed.actorId))!==hash(committed.after))throw new Error('GM Stress consequence changed during commit');
   }else if(evidence&&hash(inspect())!==hash(evidence))throw new Error('GM Stress consequence evidence changed');
   if(delivery&&hash(delivered(evidence))!==hash(delivery))throw new Error('Fiction consequence delivery changed');
  };
  return tx(current,()=>{
   const previous=read(c,q);
   if(previous){
    const base=ancestry();
    if(hash(previous.request)!==signature||previous.gmSourceRef!==gm.id||previous.gmSourceRevision!==gm.revision||previous.originHash!==hash(base)||previous.kind!==(move==='mark_stress'?'native_gm_roll_stress':'native_gm_roll_fiction')||previous.effectsCommitted!==true||hash(readAction(c,q))!==hash(previous.actionAfter))throw new Error('Immutable GM consequence replay conflict');
    return previous;
   }
   evidence=inspect();const {a,state,plan,actor,...base}=evidence;
   if(preview)return candidate(evidence);
   if(move==='fiction_only')delivery=delivered(evidence);
   const after=plan?{...state,life:plan.stressMarked?{...state.life,stress:plan.stress,revision:state.life.revision+1}:state.life,defenses:plan.hpMarked?{...state.defenses,hp:plan.hp,revision:state.defenses.revision+1}:state.defenses}:state,actionAfter={...a,status:'resolved',revision:a.revision+1,gmConsequenceRef:key(q)};
   const origin={request:evidence.request,dice:evidence.dice,settlement:evidence.settlement,intrinsic:evidence.intrinsic,source:evidence.source,result:evidence.result};
   committed={id:key(q),kind:plan?'native_gm_roll_stress':'native_gm_roll_fiction',campaignId:c,requestRef:q,actorId:a.actorId,ownerUserId:a.ownerUserId,sceneId:a.sceneId,gmSourceRef:gm.id,gmSourceRevision:gm.revision,request:r,originHash:hash(origin),before:state,after,actionBefore:a,actionAfter,stressMarked:plan?.stressMarked??0,...(plan?.stressVulnerable?{stressVulnerable:true}:{}),...(plan?.hpMarked?{hpMarked:1,deathChoiceRequired:plan.deathChoiceRequired}:{}),...(plan?.deathChoiceRequired?{deathRequestRef:"incoming-death:"+key(q)}:{}),...(delivery?{delivery}:{}),effectsCommitted:true,allActionConsequencesCommitted:true,publicationAuthority:false};
   if(plan?.stressMarked)db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.life),c,a.actorId);
   if(plan?.hpMarked){
    db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.defenses),c,a.actorId);
    // Historical death-cause contract: attack carries owner ancestry, not a hit.
    const cause={id:'incoming-damage:'+key(q),kind:'imposed_stress_overflow',requestRef:q,gmConsequenceRef:committed.id,attack:{id:key(q),campaignId:c,sceneId:a.sceneId,actorId:a.actorId,ownerUserId:a.ownerUserId,controlRevision:state.life.controlRevision,sourceRef:evidence.source.id,sourceRevision:evidence.source.revision},before:state.defenses,after:after.defenses,outcome:{hpMarks:1,deathChoiceRequired:plan.deathChoiceRequired,effectsCommitted:true}};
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
