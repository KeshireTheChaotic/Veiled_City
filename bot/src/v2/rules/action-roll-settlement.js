import {createHash} from 'node:crypto';
import {ordinaryPcLifeReady} from './pc-resources.js';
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
export function createActionRollSettlement({db,tx,readPcLife,rollStore:nativeRollStore}){
 const receipt=(c,q)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'action-roll:'+q));
 function execute(input,{sourceAuthority,ownerInspector,rollStore,readEncounter,check},preview=false){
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
   if(encounter!==null&&(!id(encounter.id)||encounter.campaignId!==c||encounter.sceneId!==action.sceneId||encounter.status!=='active'||!Array.isArray(encounter.actorIds)||!encounter.actorIds.includes(action.actorId)))throw new Error('Current native encounter scope required');
   return {action,source,r,dice,result,encounter};
  }
  const current=()=>{const actual=inspect();if(evidence&&hash(withoutAction(actual))!==hash(withoutAction(evidence)))throw new Error('Native roll evidence changed during settlement');};
  return tx(current,()=>{
   evidence=inspect();const prior=receipt(c,q);if(prior){if(hash(prior.request)!==signature||hash(prior.evidence)!==hash(withoutAction(evidence)))throw new Error('Immutable action-roll settlement conflict');return preview?{status:'already_committed',receiptRef:prior.id,effectsCommitted:false}:prior;}
   const {action,r,result,encounter}=evidence,before=readPcLife(c,action.actorId),pool=db.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get(c);
   if(action.status!=='ready_to_resolve'||action.revision!==request.expectedActionRevision||!before||!ordinaryPcLifeReady(before.life)||![before.defenses.hp?.current,before.defenses.hp?.max].every(Number.isSafeInteger)||before.defenses.hp.current<0||before.defenses.hp.current>=before.defenses.hp.max||before.life.controlRevision!==r.controlRevision||before.defenses.controlRevision!==r.controlRevision||before.life.ownerUserId!==action.ownerUserId||before.hope.ownerUserId!==action.ownerUserId||before.hope.revision!==request.expectedHopeRevision||before.life.revision!==request.expectedLifeRevision||!Number.isSafeInteger(pool?.amount)||pool.amount<0||pool.amount>12||!Number.isSafeInteger(before.hope.hope)||!Number.isSafeInteger(before.hope.cap)||before.hope.cap<1||before.hope.cap>6||before.hope.hope<0||before.hope.hope>before.hope.cap||!Number.isSafeInteger(before.life.stress?.current)||!Number.isSafeInteger(before.life.stress?.max)||before.life.stress.current<0||before.life.stress.current>before.life.stress.max)throw new Error('Current native roll resource and lifecycle revisions required');
   const hopeGain=result.duality==='Fear'?0:Math.min(1,before.hope.cap-before.hope.hope),stressCleared=result.duality==='Critical'?Math.min(1,before.life.stress.current):0,fearGain=result.duality==='Fear'?Math.min(1,12-pool.amount):0;
   const after={...before,hope:{...before.hope,hope:before.hope.hope+hopeGain,revision:before.hope.revision+Number(hopeGain>0)},life:{...before.life,stress:{...before.life.stress,current:before.life.stress.current-stressCleared},revision:before.life.revision+Number(stressCleared>0)}};
   // Inspect authoritative inputs once more before writes, then tx checks scope
   // and immutable evidence again immediately before commit.
   current();
   if(preview)return Object.freeze({status:'preview',requestRef:q,rollRef:request.rollRef,effects:Object.freeze({hopeGain,stressCleared,fearGain}),result:Object.freeze({...result}),effectsCommitted:false,consequencesCommitted:false});
   db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.hope),c,action.actorId);
   db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.life),c,action.actorId);
   db.prepare('UPDATE vk3_fear_pool SET amount=? WHERE campaign=?').run(pool.amount+fearGain,c);
   let spotlight=null;
   if(encounter)spotlight=advanceNativeSpotlight(db,c,action.sceneId,encounter.id,action.actorId);
   const actionAfter={...action,status:'awaiting_consequence',revision:action.revision+1,effectsCommitted:true};db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(actionAfter),c,q);
   const resultReceipt={id:'action-roll:'+q,kind:'action_roll_metacurrency',ruleVersion:'daggerheart-srd2-vc1',request,evidence:withoutAction(evidence),before,after,fear:{before:pool.amount,after:pool.amount+fearGain},effects:{hopeGain,stressCleared,fearGain},spotlight,actionAfter,effectsCommitted:true,consequencesCommitted:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,resultReceipt.id,JSON.stringify(resultReceipt));return resultReceipt;
  });
 }
 return Object.freeze({commitActionRoll:(input,options)=>execute(input,options),previewActionRoll:(input,options)=>execute(input,options,true),readActionRollSettlement:receipt,readSpotlightCount:(c,encounterId,actorId)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'spotlight:'+hash([encounterId,actorId])))});
}
