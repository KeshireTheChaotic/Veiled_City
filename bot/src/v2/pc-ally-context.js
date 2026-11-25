import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const rosterId=(s,a)=>'ally-roster:'+hash([s,a]);
const sourceId=(c,i)=>'ally-declaration:'+hash([c,i]);
const fail=()=>{throw new Error('Current complete owner-declared caster ally context required');};
// Directional mechanical context only. No reciprocal loyalties, PC consent,
// resources, action delegation, relationship scores or narrative disclosure.
export function createPcAllyContext({sceneStore,readActor,interactionReceipts}){
 const {readScene,readSession,readChannel,readAllyRoster}=sceneStore.readers;
 function frame(c,s,a){
  const scene=readScene(c,s),session=scene&&readSession(c,scene.sessionId);
  if(scene?.status!=='active'||session?.status!=='active')fail();
  const members=[];
  for(const p of scene.participants.filter(p=>['present','late','guest'].includes(p.presence))){
   const actor=readActor(c,p.actorId);
   if(!actor||actor.sceneId!==s||actor.campaignId!==c)fail();
   if(actor.kind!=='pc')continue;
   if(actor.status!=='active')continue;
   if(actor.ownerUserId!==p.userId||actor.controllerUserId!==p.userId||actor.controlRole!=='owner')fail();
   members.push({actorId:p.actorId,ownerUserId:p.userId,controlRevision:actor.controlRevision,attendanceRevision:scene.participantRevisions?.[p.actorId]??scene.revision,lifecycle:actor.conversationRevision??null});
  }
  members.sort((x,y)=>x.actorId.localeCompare(y.actorId));
  if(!members.some(m=>m.actorId===a)||members.length>256)fail();
  return {campaignId:c,sceneId:s,sceneRevision:scene.authorityRevision??scene.revision,sessionId:session.id,sessionRevision:session.revision,members};
 }
 function capture(c,s,a,principal,channelId,actorRefs){
  const f=frame(c,s,a),member=f.members.find(m=>m.actorId===a),channel=readChannel(c,channelId);
  if(member.ownerUserId!==principal||channel?.kind!=='private'||channel.sceneId!==s||channel.ownerUserId!==principal||channel.permissionsVerified!==true||JSON.stringify(channel.recipientIds)!==JSON.stringify([principal])||!channel.writerIds.includes(principal)||!Array.isArray(actorRefs)||actorRefs.length>255||actorRefs.some(ref=>!id(ref)||ref===a||!f.members.some(m=>m.actorId===ref))||new Set(actorRefs).size!==actorRefs.length)fail();
  return {frame:f,channel};
 }
 function binding({campaignId:c,sceneId:s,actorId:a,ownerUserId:u,channelId,interactionId,actorRefs}){
  return {id:interactionId,kind:'discord_command',campaignId:c,sceneId:s,actorId:a,principal:u,channelId,requestRef:'ally-roster',commandHash:hash([c,s,a,u,channelId,interactionId,actorRefs])};
 }
 function record(input,{check}){
  if(typeof check!=='function')fail();
  const {campaignId:c,sceneId:s,actorId:a,ownerUserId:u,channelId,interactionId,actorRefs}=input;
  const proof=capture(c,s,a,u,channelId,actorRefs),b=binding(input),ref=sourceId(c,interactionId),old=readAllyRoster(c,rosterId(s,a));
  function current(){
   check();const transport=interactionReceipts.read(interactionId);
   if(transport?.bindingHash!==hash(b)||hash(transport.binding)!==hash(b)||transport.ack!=='deferred'||transport.processing!=='pending'||hash(capture(c,s,a,u,channelId,actorRefs))!==hash(proof))fail();
  }
  const data={id:rosterId(s,a),campaignId:c,sceneId:s,actorId:a,ownerUserId:u,interactionId,channelId,frameHash:hash(proof.frame),actorRefs:[...actorRefs]};
  return sceneStore.commitSnapshot({campaignId:c,principal:u,sourceRef:ref,records:[{kind:'allyRoster',expectedRevision:old?Number(old.revision):null,data}]},{check:current});
 }
 function readAlliedActors(c,s,a){
  const current=frame(c,s,a),row=readAllyRoster(c,rosterId(s,a));
  if(!row||row.campaignId!==c||row.sceneId!==s||row.actorId!==a||row.frameHash!==hash(current)||row.ownerUserId!==current.members.find(m=>m.actorId===a).ownerUserId||!Array.isArray(row.actorRefs)||row.actorRefs.some(ref=>ref===a||!current.members.some(m=>m.actorId===ref)))fail();
  // A private command's original channel need not remain live to preserve
  // the declaration. Current control/attendance and the committed receipt do.
  const {revision,...data}=row,ref=sourceId(c,row.interactionId),receipt=sceneStore.readReceipt(c,ref),b=binding(row),transport=interactionReceipts.read(row.interactionId);
  const snapshot={campaignId:c,principal:row.ownerUserId,sourceRef:ref,records:[{kind:'allyRoster',expectedRevision:Number(revision)===1?null:Number(revision)-1,data}]};
  if(receipt?.status!=='recorded'||receipt.sourceRef!==ref||receipt.campaignId!==c||receipt.principal!==row.ownerUserId||receipt.fingerprint!==hash(snapshot)||hash(receipt.records)!==hash([{kind:'allyRoster',id:row.id,revision:Number(revision)}])||transport?.bindingHash!==hash(b)||hash(transport.binding)!==hash(b)||transport.ack!=='deferred'||!['pending','held','committed'].includes(transport.processing)||transport.processing==='committed'&&(transport.receipt?.id!==ref||transport.receipt.hash!==hash(receipt)))fail();
  if(hash(frame(c,s,a))!==hash(current)||hash(readAllyRoster(c,row.id))!==hash(row))fail();
  return {campaignId:c,sceneId:s,actorId:a,complete:true,revision:hash([row,current,receipt]),sourceRef:ref,sourceRevision:revision,actorRefs:[...row.actorRefs],evidenceRefs:[ref]};
 }
 return Object.freeze({capture,binding,record,readAlliedActors});
}
