// Rule reference (native audit):
// SRD 2.0 p. 48: reaction rolls
// pp. 50-52: Stress, range, conditions
// p. 94: adversary features. Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: All Lanes Stop, Flashbang, Command the Blood, Null Foam
// errata (native-house-errata.json) HR06 v1, HR07 v1, HR17 v2 (interpretation, not blanket support).
// Source-bound feature reservation and announcement lifecycle. The existing
// Fear pool accounts for these holds alongside ordinary attack reservations.
import {createHash,randomUUID} from 'node:crypto';
import {advanceNativeSpotlight} from './action-roll-settlement.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const decode=r=>r?JSON.parse(r.data):null;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const exact=(v,keys)=>v&&Object.keys(v).sort().join(',')===keys;
const key=q=>'group-reaction-activation:'+hash(q);
const npcKey=a=>'npc-resources:'+hash(a);
export function groupReactionReservedFear(db,c){
 const rows=db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_group_reaction_activation'").all(c).map(decode);
 return rows.reduce((n,r)=>{
  if(r.campaignId!==c||!id(r.requestRef)||r.id!==key(r.requestRef)||!['reserved','committed','cancelled'].includes(r.status)||!Number.isSafeInteger(r.cost?.fear)||r.cost.fear<0||r.cost.fear>12)throw new Error('Native group reaction Fear history requires reconciliation');
  return n+(r.status==='reserved'?r.cost.fear:0);
 },0);
}
export function createGroupReactionActivation({db,tx,readPlan,readActiveTrigger,inspectPlan,readAction,inspectPostHitParent,readFearPool,encounter,rollStore,actionRolls,featureConditions,readOwnerActionIntrinsic=()=>null}){
 const read=(c,q)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key(q)));
 const put=(c,row)=>db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
 function current(c,q,o,credit=0,paidNpc=null){
  o.check();
  const trigger=readActiveTrigger(c,q),plan=trigger&&readPlan(c,trigger.request.planRef);
  if(!trigger||!plan||trigger.planHash!==hash(plan)||hash(readAction(c,q))!==hash(trigger.postHit?trigger.parentBefore:trigger.actionBefore))throw new Error('Current exclusive native reaction trigger required');
  // SRD pp. 48-49, 94: a printed post-hit cost is additional to
  // the already committed attack, not another spotlight or PC roll.
  if(trigger.postHit){
   const origin=inspectPostHitParent(c,q,plan,o);
   if(origin.originHash!==trigger.originHash||hash(origin.parent)!==hash(trigger.parentBefore)||hash(inspectPlan(plan.request,o,{credit,paidNpc}))!==hash(plan.frame))throw Error('Current post-hit reaction parent or cohort changed');
   return {trigger,plan};
  }
  const request=rollStore.readRequest(c,q),dice=rollStore.readResultForRequest(c,q),settlement=actionRolls.readActionRollSettlement(c,q),intrinsic=featureConditions.readFeatureConditionConsequence(c,q)??readOwnerActionIntrinsic(c,q),hold=rollStore.readFearHold(c,q);
  const source=request&&o.sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision);
  if(!source||!o.sourceAuthority.revalidate(source)||hash([plan,request,dice,settlement,intrinsic,source,hold])!==trigger.originHash||hash(inspectPlan(plan.request,o,{credit,paidNpc}))!==hash(plan.frame))throw new Error('Current reaction trigger or cohort changed');
  return {trigger,plan};
 }
 function reserve(input,o){
  if(!exact(input,'campaignId,requestRef,triggerRef')||!Object.values(input).every(id)||typeof o?.check!=='function')throw new Error('Closed native group reaction activation required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,q=r.requestRef;
  let saved;
  const check=()=>{
   if(hash(input)!==signature)throw new Error('Reaction reservation changed');
   const old=read(c,q),e=current(c,q,o,old?.status==='reserved'?old.cost.fear:0);
   if(e.trigger.id!==r.triggerRef||old&&old.status!=='reserved'||saved&&hash(old)!==hash(saved))throw new Error('Current native reaction reservation required');
  };
  return tx(check,()=>{
   const prior=read(c,q),{trigger,plan}=current(c,q,o,prior?.cost.fear??0);
   if(prior){if(prior.triggerHash!==hash(trigger)||prior.planHash!==hash(plan)||hash(prior.request)!==signature)throw new Error('Immutable group reaction activation conflict');saved=prior;return prior;}
   const cost=plan.frame.cost;
   if(db.prepare("SELECT 1 FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_group_reaction_activation' AND json_extract(data,'$.status')='reserved' AND json_extract(data,'$.npcId')=? LIMIT 1").get(c,trigger.npcId))throw new Error('NPC already has a pending feature cost');
   saved={id:key(q),kind:'native_group_reaction_activation',campaignId:c,sceneId:trigger.sceneId,requestRef:q,npcId:trigger.npcId,request:r,triggerHash:hash(trigger),planHash:hash(plan),cost,status:'reserved',notices:plan.frame.targets.map(t=>({actorId:t.actorId,ownerUserId:t.ownerUserId,status:'not_started'})),effectsCommitted:false,publicationAuthority:false};
   put(c,saved);return saved;
  });
 }
 const textFor=cost=>cost.fear?'The GM reserves '+cost.fear+' Fear for a feature reaction. Your reaction is pending; wait for the roll terms.':'The GM prepares a feature reaction. Your reaction is pending; wait for the roll terms.';
 function scope(c,q,actor,o){
  const row=read(c,q);
  if(row?.status!=='reserved')throw new Error('Pending native group reaction activation required');
  const {trigger,plan}=current(c,q,o,row.cost.fear);
  if(row.triggerHash!==hash(trigger)||row.planHash!==hash(plan)||hash(row.cost)!==hash(plan.frame.cost)||hash(row.notices.map(n=>[n.actorId,n.ownerUserId]))!==hash(plan.frame.targets.map(t=>[t.actorId,t.ownerUserId])))throw new Error('Exact reaction activation ancestry required');
  const notice=row.notices.find(n=>n.actorId===actor);
  if(!notice)throw new Error('Exact affected owner announcement required');
  return {row,notice};
 }
 function route(row,notice,channelId,o){
  const channel=o.readChannel(row.campaignId,channelId);
  if(channel?.id!==channelId||channel.campaignId!==row.campaignId||channel.sceneId!==row.sceneId||channel.kind!=='private'||channel.ownerUserId!==notice.ownerUserId||channel.permissionsVerified!==true||hash(channel.recipientIds)!==hash([notice.ownerUserId]))throw new Error('Current exact private reaction announcement channel required');
  return hash(channel);
 }
 function updateNotice(c,q,actor,o,fn){
  let after,channel;
  const check=()=>{
   const {row,notice}=scope(c,q,actor,o);
   if(after&&hash(row)!==hash(after))throw new Error('Reaction announcement changed');
   if(channel&&route(row,notice,channel.id,o)!==channel.fingerprint)throw new Error('Reaction announcement channel changed');
  };
  return tx(check,()=>{
   const {row,notice}=scope(c,q,actor,o),next=fn(row,notice);
   channel={id:next.channelId,fingerprint:route(row,notice,next.channelId,o)};
   if(next.channelHash!==channel.fingerprint)throw new Error('Reaction announcement channel changed');
   after={...row,notices:row.notices.map(n=>n.actorId===actor?next:n)};put(c,after);return next;
  });
 }
 function claim(input,o){
  if(!exact(input,'actorId,audienceFingerprint,campaignId,channelId,requestRef')||!['actorId','campaignId','channelId','requestRef'].every(k=>id(input[k]))||!hex(input.audienceFingerprint))throw new Error('Closed reaction announcement claim required');
  const r=structuredClone(input);
  return updateNotice(r.campaignId,r.requestRef,r.actorId,o,(row,n)=>{
   if(n.status!=='not_started')throw new Error('Reaction announcement already attempted; no resend');
   return {...n,status:'delivering',attemptId:randomUUID(),channelId:r.channelId,channelHash:route(row,n,r.channelId,o),audienceFingerprint:r.audienceFingerprint,content:textFor(row.cost),response:null};
  });
 }
 function recordResponse(input,o){
  if(!exact(input,'actorId,attemptId,campaignId,messageId,requestRef')||!Object.values(input).every(id))throw new Error('Closed reaction send response required');
  const r=structuredClone(input);
  return updateNotice(r.campaignId,r.requestRef,r.actorId,o,(_row,n)=>{
   if(!['delivering','delivered'].includes(n.status)||n.attemptId!==r.attemptId||n.response&&n.response.messageId!==r.messageId)throw new Error('Exact durable reaction send attempt required');
   return {...n,response:{messageId:r.messageId}};
  });
 }
 function acknowledge(input,o){
  if(!exact(input,'actorId,attemptId,campaignId,requestRef')||!Object.values(input).every(id)||typeof o.readNotice!=='function')throw new Error('Closed reaction announcement readback required');
  const r=structuredClone(input);
  return updateNotice(r.campaignId,r.requestRef,r.actorId,o,(row,n)=>{
   const proof=o.readNotice(r.campaignId,r.requestRef,r.actorId);
   if(!['delivering','delivered'].includes(n.status)||n.attemptId!==r.attemptId||!n.response||!exact(proof,'actorId,attemptId,audienceFingerprint,campaignId,channelId,content,messageId,ownerUserId,requestRef')||proof.campaignId!==r.campaignId||proof.requestRef!==r.requestRef||proof.actorId!==r.actorId||proof.ownerUserId!==n.ownerUserId||proof.attemptId!==n.attemptId||proof.channelId!==n.channelId||proof.messageId!==n.response.messageId||proof.audienceFingerprint!==n.audienceFingerprint||proof.content!==textFor(row.cost)||hash(o.readNotice(r.campaignId,r.requestRef,r.actorId))!==hash(proof))throw new Error('Exact verified reaction announcement readback required');
   return {...n,status:'delivered',noticeHash:hash(proof)};
  });
 }
 function commit(input,o){
  if(!exact(input,'activationRef,campaignId,requestRef')||!Object.values(input).every(id)||typeof o?.check!=='function')throw new Error('Closed native reaction cost commitment required');
  const r=structuredClone(input),c=r.campaignId,q=r.requestRef;let before,after,npcBefore,npcAfter,poolAfter;
  const check=()=>{
   o.check();
   if(after){if(hash(read(c,q))!==hash(after)||hash(readFearPool(c))!==hash(poolAfter)||hash(encounter.inspectEncounterNpc(c,after.sceneId,after.npcId,o))!==hash(npcAfter))throw new Error('Reaction cost commitment changed');current(c,q,o,after.cost.fear,npcBefore);if((after.spotlight&&hash(actionRolls.readSpotlightCount(c,after.spotlight.encounterId,after.npcId))!==hash(after.spotlight))||after.notices.some(n=>route(after,n,n.channelId,o)!==n.channelHash))throw new Error('Reaction activation authority changed');}
   else if(before){if(hash(read(c,q))!==hash(before))throw new Error('Reaction reservation changed');if(before.status!=='committed')current(c,q,o,before.cost.fear);}
  };
  return tx(check,()=>{
   before=read(c,q);
   if(!before||before.id!==r.activationRef)throw new Error('Exact native reaction activation required');
   if(before.status==='committed'){const trigger=readActiveTrigger(c,q),plan=trigger&&readPlan(c,trigger.request.planRef),receipt=before.costReceipt;if(!trigger||!plan||before.triggerHash!==hash(trigger)||before.planHash!==hash(plan)||hash(before.cost)!==hash(plan.frame.cost)||before.effectsCommitted!==true||receipt?.fearBefore-receipt?.fearAfter!==before.cost.fear||receipt?.stressAfter?.current-receipt?.stressBefore?.current!==before.cost.npc_stress||(trigger.postHit?before.spotlight!==null:before.spotlight?.actorId!==before.npcId||before.spotlight?.encounterId!==trigger.encounterId))throw new Error('Native reaction cost history requires reconciliation');return before;}
   const {trigger,plan}=current(c,q,o,before.cost.fear);
   if(before.status!=='reserved'||before.triggerHash!==hash(trigger)||before.planHash!==hash(plan)||hash(before.cost)!==hash(plan.frame.cost)||before.notices.length!==plan.frame.targets.length||before.notices.some((n,i)=>n.actorId!==plan.frame.targets[i].actorId||n.ownerUserId!==plan.frame.targets[i].ownerUserId||n.status!=='delivered'||!n.response||!hex(n.noticeHash)||route(before,n,n.channelId,o)!==n.channelHash))throw new Error('All exact owner reaction announcements must be delivered before cost commitment');
   const pool=readFearPool(c),cost=before.cost;
   if(pool.reserved<cost.fear||pool.amount<cost.fear)throw new Error('Exact reserved reaction Fear required');
   npcBefore=encounter.inspectEncounterNpc(c,before.sceneId,before.npcId,o);
   const native=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,npcKey(before.npcId)));
   if(!native||native.revision!==npcBefore.resourceRevision||hash(native.stress)!==hash(npcBefore.stress)||native.stress.current+cost.npc_stress>native.stress.max||native.revision>=Number.MAX_SAFE_INTEGER)throw new Error('Exact native NPC feature Stress required');
   const stress={...native.stress,current:native.stress.current+cost.npc_stress},revision=native.revision+Number(cost.npc_stress>0);
   if(cost.npc_stress)db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...native,stress,revision}),c,npcKey(before.npcId));
   npcAfter={...npcBefore,stress,resourceRevision:revision};
   if(cost.fear)db.prepare('UPDATE vk3_fear_pool SET amount=? WHERE campaign=?').run(pool.amount-cost.fear,c);
   const spotlight=trigger.postHit?null:advanceNativeSpotlight(db,c,before.sceneId,trigger.encounterId,before.npcId);
   after={...before,status:'committed',effectsCommitted:true,spotlight,costReceipt:{fearBefore:pool.amount,fearAfter:pool.amount-cost.fear,stressBefore:native.stress,stressAfter:stress,npcRevisionBefore:native.revision,npcRevisionAfter:revision},publicationAuthority:false,reactionsCommitted:false};
   put(c,after);poolAfter={amount:pool.amount-cost.fear,reserved:pool.reserved-cost.fear,available:pool.available};return after;
  });
 }
 // Called only inside the trigger retirement transaction, before any send claim.
 function cancelUnannounced(c,q){
  const row=read(c,q);
  if(!row||row.status==='cancelled')return;
  if(row.status!=='reserved'||row.notices.some(n=>n.status!=='not_started'))throw new Error('Attempted or committed group reaction activation requires reviewed recovery');
  put(c,{...row,status:'cancelled'});
 }
 return Object.freeze({reserveGroupReactionActivation:reserve,readGroupReactionActivation:read,claimGroupReactionAnnouncement:claim,recordGroupReactionAnnouncementResponse:recordResponse,acknowledgeGroupReactionAnnouncement:acknowledge,commitGroupReactionActivation:commit,cancelUnannounced});
}
