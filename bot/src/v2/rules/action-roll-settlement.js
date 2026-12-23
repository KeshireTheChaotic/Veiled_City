// Rule reference (native audit):
// SRD 2.0 pp. 47-49: spotlight, outcomes, metacurrency
// p. 50: Stress
// pp. 86-87: GM moves. Veiled City content/ENGINE/DAGGERHEART_MULTIPLAYER_CORE.md: Spotlight and action economy.
import {createHash} from 'node:crypto';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {conditionalRecoveryPlan,nativeResourcePlan,actionRollPlayerGains} from './native-resource-plan.js';
import {parseDice} from './dice.js';
import {projectAttackResult} from './equipment-attack-trigger.js';
import {planHpClearRider,recordHpClearRider} from './equipment-recovery-trigger.js';
const ownerDiceKeys='actorId,advDice,authenticated,campaignId,deliveryHash,fear,hope,id,interactionBindingHash,interactionId,origin,ownerUserId,requestHash,requestRef,sceneId,sequence,sourceRef,sourceRevision,termHash';
const rerollDiceKeys=ownerDiceKeys.split(',').concat('originalRollId','reviewInteractionId').sort().join(',');
const exactDice=dice=>!!dice&&(dice.id==='owner-roll:'+dice.interactionId&&Object.keys(dice).sort().join(',')===ownerDiceKeys||
 dice.id==='owner-reroll:'+dice.reviewInteractionId&&Object.keys(dice).sort().join(',')===rerollDiceKeys);
const actionRequestKeys='actorId,adjudicationRef,adjudicationRevision,advantage,campaignId,controlRevision,difficulty,disadvantage,experience,id,modifier,noticeRef,ownerUserId,sceneId,sourceRef,sourceRevision,stakes,status,termProof';
const withoutAction=({action,...rest})=>rest;
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),id=v=>typeof v==='string'&&v.length>0&&v.length<=256,decode=v=>v?JSON.parse(v.data):null;
/** Shared native spotlight bookkeeping; callers own timing and the transaction. */
export function advanceNativeSpotlight(db,c,sceneId,encounterId,actorId){
 if(![c,sceneId,encounterId,actorId].every(id))throw new Error('Exact native spotlight identity required');
 const key='spotlight:'+hash([encounterId,actorId]),old=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));if(old&&(old.kind!=='spotlight_count'||old.campaignId!==c||old.sceneId!==sceneId||old.encounterId!==encounterId||old.actorId!==actorId||!Number.isSafeInteger(old.count)||old.count<0||old.count>=Number.MAX_SAFE_INTEGER))throw new Error('Native spotlight history needs reconciliation');const spotlight={kind:'spotlight_count',campaignId:c,sceneId:sceneId,encounterId:encounterId,actorId:actorId,count:(old?.count??0)+1};db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,key,JSON.stringify(spotlight));return spotlight;
}
/** Fixed action-roll settlement in the SAME transaction as Hope, Stress and Fear.
 * This commits metacurrency and fairness bookkeeping, never arbitrary fiction,
 * attack effects, a PC choice, or the still-pending feature consequence. */
export function createActionRollSettlement({db,tx,readPcLife,standingFullHpReady=()=>false,rollStore:nativeRollStore,readSuccessRecovery=()=>null,readCriticalHpRecovery=()=>null,readFearHope=()=>null,readSuccessHopeCost=()=>null,readSuccessStressCost=()=>null,readSuppressPlayerGains=()=>false,plannedAuthority=null}){
 const receipt=(c,q)=>{
  const row=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'action-roll:'+q));
  // SRD pp. 48-50,81: verify the committed conversion against the same
  // historical source boundary; subsequent doses cannot rewrite the result.
  if(row?.evidence?.result?.criticalConversion&&hash(projectAttackResult(db,row.evidence.r,row.evidence.result))!==hash(row.evidence.result))throw Error('Exact historical attack outcome conversion required');
  return row;
 };
 function execute(input,{sourceAuthority,ownerInspector,rollStore,readEncounter,check,rng,authority},preview=false){
  if(!input||Object.keys(input).sort().join(',')!=='campaignId,expectedActionRevision,expectedHopeRevision,expectedLifeRevision,requestRef,rollRef'||![input.campaignId,input.requestRef,input.rollRef].every(id)||![input.expectedActionRevision,input.expectedHopeRevision,input.expectedLifeRevision].every(v=>Number.isSafeInteger(v)&&v>=1)||typeof sourceAuthority?.inspectReference!=='function'||typeof sourceAuthority?.revalidate!=='function'||typeof ownerInspector?.inspect!=='function'||typeof rollStore?.readRequest!=='function'||typeof rollStore?.readRoll!=='function'||typeof rollStore?.readDelivery!=='function'||typeof readEncounter!=='function'||typeof check!=='function')throw new Error('Closed native action-roll settlement required');
  if(rollStore!==nativeRollStore)throw new Error('Owner action-roll evidence must share the native rules transaction');
  const request=structuredClone(input),signature=hash(request),c=request.campaignId,q=request.requestRef;
  let evidence;
  function inspect(){
   check();if(hash(input)!==signature)throw new Error('Native roll settlement request changed');
   const action=decode(db.prepare('SELECT data FROM vk3_actions WHERE campaign=? AND id=?').get(c,q)),source=action&&sourceAuthority.inspectReference(action.sourceRef,action.sourceRevision),r=rollStore.readRequest(c,q),dice=rollStore.readRoll(c,request.rollRef);
   if(action?.kind!=='ordinary_roll'||!source||source.id!==action.sourceRef||source.revision!==action.sourceRevision||source.campaign!==c||source.scene!==action.sceneId||source.principal!==action.ownerUserId||!source.actors.includes(action.actorId)||sourceAuthority.revalidate(source)!==true||!r||Object.keys(r).sort().join(',')!==actionRequestKeys||r.id!==q||r.actorId!==action.actorId||r.ownerUserId!==action.ownerUserId||r.sourceRef!==source.id||r.sourceRevision!==source.revision||!exactDice(dice)||dice.requestRef!==q||dice.id!==rollStore.readResultForRequest(c,q)?.id||dice.sourceRef!==r.sourceRef||dice.sourceRevision!==r.sourceRevision||dice.requestHash!==hash({...r,status:'awaiting_notice'})||dice.deliveryHash!==hash(rollStore.readDelivery(c,r.noticeRef)))throw new Error('Current native owner action-roll evidence required');
   const result=ownerInspector.inspect(source,{requestRef:q,rollRef:request.rollRef}),encounter=readEncounter(c,action.sceneId);
   if(result.id!==request.rollRef||result.requestRef!==q||result.effectsCommitted!==false||!['Hope','Fear','Critical'].includes(result.duality)||!Number.isSafeInteger(result.total)||typeof result.success!=='boolean')throw new Error('Verified native Duality result required');
   if(hash(projectAttackResult(db,r,result))!==hash(result))throw Error('Exact source-qualified attack outcome projection required');
   if(encounter!==null&&(!id(encounter.id)||encounter.campaignId!==c||encounter.sceneId!==action.sceneId||encounter.status!=='active'||!Array.isArray(encounter.actorIds)||!encounter.actorIds.includes(action.actorId)))throw new Error('Current native encounter scope required');
   return {action,source,r,dice,result,encounter};
  }
  const current=()=>{const actual=inspect();if(evidence&&hash(withoutAction(actual))!==hash(withoutAction(evidence)))throw new Error('Native roll evidence changed during settlement');};
  return tx(current,()=>{
   evidence=inspect();const prior=receipt(c,q);if(prior){if(hash(prior.request)!==signature||hash(prior.evidence)!==hash(withoutAction(evidence)))throw new Error('Immutable action-roll settlement conflict');return preview?{status:'already_committed',receiptRef:prior.id,effectsCommitted:false}:prior;}
   const {action,r,result,encounter}=evidence,before=readPcLife(c,action.actorId),pool=db.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get(c);
   if(action.status!=='ready_to_resolve'||action.revision!==request.expectedActionRevision||!before||!ordinaryPcLifeReady(before.life)||![before.defenses.hp?.current,before.defenses.hp?.max].every(Number.isSafeInteger)||before.defenses.hp.current<0||before.defenses.hp.max<1||before.defenses.hp.current>before.defenses.hp.max||before.defenses.hp.current===before.defenses.hp.max&&standingFullHpReady(c,action.actorId)!==true||before.life.controlRevision!==r.controlRevision||before.defenses.controlRevision!==r.controlRevision||before.life.ownerUserId!==action.ownerUserId||before.hope.ownerUserId!==action.ownerUserId||before.hope.revision!==request.expectedHopeRevision||before.life.revision!==request.expectedLifeRevision||!Number.isSafeInteger(pool?.amount)||pool.amount<0||pool.amount>12||!Number.isSafeInteger(before.hope.hope)||!Number.isSafeInteger(before.hope.cap)||before.hope.cap<1||before.hope.cap>6||before.hope.hope<0||before.hope.hope>before.hope.cap||!Number.isSafeInteger(before.life.stress?.current)||!Number.isSafeInteger(before.life.stress?.max)||before.life.stress.current<0||before.life.stress.current>before.life.stress.max)throw new Error('Current native roll resource and lifecycle revisions required');
   // Veiled City AGENTS.md, 2026-12-03 PvP override: no player resource
   // gains from hostile PC resolution; GM Fear and compulsory costs remain.
   const suppress=readSuppressPlayerGains(c,q)===true;
   if(suppress&&(plannedAuthority===null||authority!==plannedAuthority))throw Error('Exact native conflict settlement authority required');
   // SRD 2.0 p. 69 (Inverted): a Fear attack still grants the printed Hope.
   // It does not cancel GM Fear or the GM move, and the PvP override takes precedence.
   const fearHope=result.duality==='Fear'&&!suppress?readFearHope(c,q):null;
   if(fearHope&&(plannedAuthority===null||authority!==plannedAuthority||fearHope.amount!==1))throw Error('Exact native Fear-triggered Hope authority required');
   const {hopeGain,criticalClear}=actionRollPlayerGains(before,result.duality,{suppress,fearHope:fearHope?.amount??0}),fearGain=result.duality==='Fear'?Math.min(1,12-pool.amount):0;
   // SRD 2.0 p. 60: Invigorating. Resolve the conditional recovery in the same
   // outer native action transaction, after Critical recovery (both capped clears).
   // Never draw on preview, on a miss, or through the generic action adapter.
   const recovery=result.success&&!suppress?readSuccessRecovery(c,q):null;
   // SRD pp. 49, 73: automatic critical HP recovery is a capped clear,
   // independent of ordinary critical Stress recovery; no additional die.
   const hpRecovery=result.success&&result.duality==='Critical'&&!suppress?readCriticalHpRecovery(c,q):null;
   if(hpRecovery&&(plannedAuthority===null||authority!==plannedAuthority||!Number.isSafeInteger(hpRecovery.rule.amount)||hpRecovery.rule.amount<1||!preview&&!hpRecovery.claimed))throw Error('Exact source-qualified critical HP recovery required');
   let hpCleared=hpRecovery?Math.min(hpRecovery.rule.amount,before.defenses.hp.current):0;
   let hpClearRider=hpCleared?planHpClearRider(db,c,before.defenses,hpCleared):null;
   hpCleared+=hpClearRider?.extraCleared??0;
   const riderApplied=!!hpClearRider;
   const cost=result.success?readSuccessHopeCost(c,q):null;
   const hopeSpent=cost?.rule.amount??0;
   if(cost&&(plannedAuthority===null||authority!==plannedAuthority||!Number.isSafeInteger(hopeSpent)||hopeSpent<1||before.hope.hope+hopeGain<hopeSpent||!preview&&!cost.claimed))throw Error('Exact affordable successful action Hope cost required');
   if(preview)return Object.freeze({status:'preview',requestRef:q,rollRef:request.rollRef,effects:Object.freeze({hopeGain,stressCleared:criticalClear,fearGain,...(hpRecovery?{hpCleared}:{})}),...(recovery?{pendingSuccessRecovery:recovery.rule}:{}),result:Object.freeze({...result}),effectsCommitted:false,consequencesCommitted:false});
   current();
   let successRecovery=null;
   if(recovery){
    if(plannedAuthority===null||authority!==plannedAuthority||!recovery.claimed||typeof rng!=='function')throw Error('Claimed native successful attack recovery authority required');
    // SRD pp. 50,60,65: a triggered owner choice uses its already saved die;
    // fixed recovery still draws once under the damage claim. Clear marked slots only.
    const face=recovery.trigger?.face??parseDice('1d'+recovery.rule.sides,rng).dice[0],resource=recovery.rule.resource;
    const balance=resource==='hp'?{...before.defenses.hp,current:before.defenses.hp.current-hpCleared}:{...before.life.stress,current:before.life.stress.current-criticalClear};
    const cleared=resource===null&&recovery.trigger&&face!==recovery.rule.face?0:Math.max(0,-conditionalRecoveryPlan(balance,recovery.rule,face).delta);
    successRecovery={rule:recovery.rule,claimRef:recovery.claimRef,face,cleared,...(recovery.trigger?{trigger:recovery.trigger}:{}),...(recovery.review?{review:recovery.review}:{})};
    if(resource==='hp'){
     if(cleared&&!hpClearRider)hpClearRider=planHpClearRider(db,c,before.defenses,cleared);
     hpCleared+=cleared+(riderApplied?0:hpClearRider?.extraCleared??0);
    }
   }
   const stressCleared=criticalClear+(successRecovery?.rule.resource==='stress'?successRecovery.cleared:0);
   // SRD pp. 50,66-69: voluntary Stress cannot overflow to HP. Apply after
   // ordinary critical recovery and before the damage dice in the same transaction.
   const stressCost=result.success?readSuccessStressCost(c,q):null,stressSpent=stressCost?.rule.amount??0;
   if(stressCost&&(plannedAuthority===null||authority!==plannedAuthority||!stressCost.claimed||!Number.isSafeInteger(stressSpent)||stressSpent<1))throw Error('Exact successful action Stress cost required');
   const stressAfter=nativeResourcePlan({...before.life.stress,current:before.life.stress.current-stressCleared},stressSpent).after;
   const after={...before,...(hpCleared?{defenses:{...before.defenses,hp:{...before.defenses.hp,current:nativeResourcePlan(before.defenses.hp,-hpCleared).after},revision:before.defenses.revision+1}}:{}),hope:{...before.hope,hope:before.hope.hope+hopeGain-hopeSpent,revision:before.hope.revision+Number(hopeGain>0||hopeSpent>0)},life:{...before.life,stress:{...before.life.stress,current:stressAfter},revision:before.life.revision+Number(stressCleared>0||stressSpent>0)}};
   // Inspect authoritative inputs once more before writes, then tx checks scope
   // and immutable evidence again immediately before commit.
   current();
   db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.hope),c,action.actorId);
   db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.life),c,action.actorId);
   if(hpCleared)db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.defenses),c,action.actorId);
   db.prepare('UPDATE vk3_fear_pool SET amount=? WHERE campaign=?').run(pool.amount+fearGain,c);
   let spotlight=null;
   if(encounter)spotlight=advanceNativeSpotlight(db,c,action.sceneId,encounter.id,action.actorId);
   const actionAfter={...action,status:'awaiting_consequence',revision:action.revision+1,effectsCommitted:true};db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(actionAfter),c,q);
   const resultReceipt={id:'action-roll:'+q,kind:'action_roll_metacurrency',ruleVersion:'daggerheart-srd2-vc1',request,evidence:withoutAction(evidence),before,after,fear:{before:pool.amount,after:pool.amount+fearGain},effects:{hopeGain,stressCleared,fearGain,...(hpRecovery||successRecovery?.rule.resource==='hp'?{hpCleared}:{}),...(hopeSpent?{hopeSpent}:{}),...(stressSpent?{stressSpent}:{})},...(stressCost?{successStressCost:{rule:stressCost.rule,claimRef:stressCost.claimRef}}:{}),...(cost?{successHopeCost:{rule:cost.rule,claimRef:cost.claimRef}}:{}),...(suppress?{playerGainsSuppressed:true}:{}),...(fearHope?{fearHope}:{}),...(successRecovery?{successRecovery}:{}),...(hpClearRider?{hpClearRider}:{}),...(hpRecovery?{criticalHpRecovery:{rule:hpRecovery.rule,claimRef:hpRecovery.claimRef,cleared:Math.min(hpRecovery.rule.amount,before.defenses.hp.current)}}:{}),spotlight,actionAfter,effectsCommitted:true,consequencesCommitted:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,resultReceipt.id,JSON.stringify(resultReceipt));recordHpClearRider(db,c,before.defenses,resultReceipt,hpClearRider);return resultReceipt;
  });
 }
 return Object.freeze({commitActionRoll:(input,options)=>execute(input,options),previewActionRoll:(input,options)=>execute(input,options,true),readActionRollSettlement:receipt,readSpotlightCount:(c,encounterId,actorId)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'spotlight:'+hash([encounterId,actorId])))});
}
