import {createHash} from 'node:crypto';
import {pcEffectResource} from './pc-resources.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const decode=r=>r?JSON.parse(r.data):null;
const key=q=>'gm-roll-consequence:'+hash(q);
/** Native GM move, not an activation cost or arbitrary resource edit.
 * The base Stress family deliberately excludes last-slot/overflow and
 * additional affected owners until their reaction routes are qualified. */
export function createGmRollConsequences({db,tx,rollStore,readAction,readPcLife,actionRolls,featureConditions}){
 const read=(c,q)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key(q)));
 function execute(gm,input,options,preview=false){
  if(!input||Object.keys(input).sort().join(',')!=='campaignId,expectedActionRevision,expectedLifeRevision,requestRef,rollRef'||![input.campaignId,input.requestRef,input.rollRef].every(id)||![input.expectedActionRevision,input.expectedLifeRevision].every(v=>Number.isSafeInteger(v)&&v>=1)||typeof options?.check!=='function')throw new Error('Closed GM Stress consequence request required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,q=r.requestRef;
  const {gmSourceAuthority,sourceAuthority,readActor,readScene}=options;
  let evidence,committed;
  function ancestry(){
   options.check();
   if(hash(input)!==signature||!gmSourceAuthority.revalidate(gm)||gm.campaign!==c||gmSourceAuthority.inspectControl(gm).kind!=='world')throw new Error('Current independent GM world authority required');
   const request=rollStore.readRequest(c,q),dice=rollStore.readResultForRequest(c,q),settlement=actionRolls.readActionRollSettlement(c,q),intrinsic=featureConditions.readFeatureConditionConsequence(c,q);
   const source=request&&sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision),result=settlement?.evidence?.result;
   if(!source||source.campaign!==c||source.scene!==gm.scene||source.principal!==request.ownerUserId||source.recipients.length!==1||source.recipients[0]!==source.principal||!source.actors.includes(request.actorId)||sourceAuthority.inspectControl(source).role!=='owner'||!dice||dice.id!==r.rollRef||settlement?.request.rollRef!==dice.id||settlement.effectsCommitted!==true||intrinsic?.request.rollRef!==dice.id||intrinsic.featureEffectsCommitted!==true||intrinsic.allActionConsequencesCommitted!==false||intrinsic.sourceRef!==source.id||intrinsic.sourceRevision!==source.revision||intrinsic.actionAfter.status!=='awaiting_consequence'||intrinsic.actionAfter.revision!==r.expectedActionRevision||result?.id!==dice.id||typeof result.success!=='boolean'||!['Hope','Fear'].includes(result.duality)||result.success&&result.duality!=='Fear'||rollStore.readFearHold(c,q)?.status==='held')throw new Error('Committed unresolved action roll requiring a GM move required');
   return {request,dice,settlement,intrinsic,source,result};
  }
  function inspect(){
   const base=ancestry(),a=readAction(c,q),state=readPcLife(c,a?.actorId),actor=readActor(c,a?.actorId),scene=readScene(c,gm.scene),life=state?.life;
   if(hash(a)!==hash(base.intrinsic.actionAfter)||!actor||actor.kind!=='pc'||actor.status!=='active'||actor.ownerUserId!==a.ownerUserId||actor.controllerUserId!==a.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==base.request.controlRevision||actor.sceneId!==gm.scene||life?.status!=='active'||life.deathState!==null||life.controlRevision!==actor.controlRevision||life.ownerUserId!==actor.ownerUserId||life.revision!==r.expectedLifeRevision||hash(state)!==hash(base.settlement.after)||state.defenses.hp.current>=state.defenses.hp.max||scene?.status!=='active'||scene.participants.filter(p=>['present','late','guest'].includes(p.presence)).length!==1||!scene.participants.some(p=>p.actorId===a.actorId&&p.userId===a.ownerUserId&&['present','late','guest'].includes(p.presence)))throw new Error('Current solo owner base Stress consequence required');
   const plan=pcEffectResource({resources:{stress:life.stress}},'stress',1);
   if(plan.after>=plan.max)throw new Error('Last Stress slot requires additional native condition handling');
   return {...base,a,state,actor,scene,plan};
  }
  const current=()=>{
   const base=ancestry();
   if(committed){
    if(hash(base)!==hash({request:evidence.request,dice:evidence.dice,settlement:evidence.settlement,intrinsic:evidence.intrinsic,source:evidence.source,result:evidence.result})||hash(read(c,q))!==hash(committed)||hash(readAction(c,q))!==hash(committed.actionAfter)||hash(readPcLife(c,committed.actorId))!==hash(committed.after))throw new Error('GM Stress consequence changed during commit');
   }else if(evidence&&hash(inspect())!==hash(evidence))throw new Error('GM Stress consequence evidence changed');
  };
  return tx(current,()=>{
   const previous=read(c,q);
   if(previous){
    const base=ancestry();
    if(hash(previous.request)!==signature||previous.gmSourceRef!==gm.id||previous.gmSourceRevision!==gm.revision||previous.originHash!==hash(base)||previous.kind!=='native_gm_roll_stress'||previous.effectsCommitted!==true||hash(readAction(c,q))!==hash(previous.actionAfter))throw new Error('Immutable GM consequence replay conflict');
    return previous;
   }
   evidence=inspect();const {a,state,plan,actor,...base}=evidence;
   if(preview)return {kind:'mark_stress',amount:1,request:r,actorId:a.actorId,originHash:hash([base.request,base.dice,base.settlement,base.intrinsic]),evidenceHash:hash(evidence),effectsCommitted:false};
   const after={...state,life:{...state.life,stress:{...state.life.stress,current:plan.after},revision:state.life.revision+1}},actionAfter={...a,status:'resolved',revision:a.revision+1,gmConsequenceRef:key(q)};
   const origin={request:evidence.request,dice:evidence.dice,settlement:evidence.settlement,intrinsic:evidence.intrinsic,source:evidence.source,result:evidence.result};
   committed={id:key(q),kind:'native_gm_roll_stress',campaignId:c,requestRef:q,actorId:a.actorId,ownerUserId:a.ownerUserId,sceneId:a.sceneId,gmSourceRef:gm.id,gmSourceRevision:gm.revision,request:r,originHash:hash(origin),before:state,after,actionBefore:a,actionAfter,stressMarked:1,effectsCommitted:true,allActionConsequencesCommitted:true,publicationAuthority:false};
   db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.life),c,a.actorId);
   db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(actionAfter),c,q);
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,committed.id,JSON.stringify(committed));
   return committed;
  });
 }
 return Object.freeze({readGmRollConsequence:read,previewGmStressConsequence:(gm,input,options)=>execute(gm,input,options,true),commitGmStressConsequence:(gm,input,options)=>execute(gm,input,options)});
}
