import {createHash} from 'node:crypto';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Native-only delivery for the fixed cost notice, not a reaction roll request.
// A claimed send with no response remains held. Readback never resends.
export function createDiscordGroupReactionAnnouncements({client,sceneStore,actionStore,readGmRoleId}){
 const audiences=createDiscordAudienceReader({client});
 async function operate(c,q,actor,o,{signal,recover=false}={}){
  signal?.throwIfAborted();o.check();
  const row=actionStore.readGroupReactionActivation(c,q),notice=row?.notices.find(n=>n.actorId===actor);
  if(row?.status!=='reserved'||!notice||recover&&!notice.response||!recover&&notice.status!=='not_started')throw new Error('Current unattempted or recorded reaction announcement required; no resend');
  const channel=sceneStore.ownerPrivateChannel(c,row.sceneId,notice.ownerUserId);
  if(!channel||recover&&notice.channelId!==channel.id)throw new Error('Exact reaction owner private channel required');
  const request={guildId:c,sceneId:row.sceneId,channelId:channel.id,mode:'private',ownerUserId:notice.ownerUserId,gmRoleId:readGmRoleId?.(c)??null};
  const before=await audiences.read(request,{signal});
  const check=()=>{signal?.throwIfAborted();o.check();if(hash(sceneStore.ownerPrivateChannel(c,row.sceneId,notice.ownerUserId))!==hash(channel))throw new Error('Reaction announcement private route changed');};
  check();
  const opts={...o,check},base={campaignId:c,requestRef:q,actorId:actor},attempt=recover?notice:actionStore.claimGroupReactionAnnouncement({...base,channelId:channel.id,audienceFingerprint:before.fingerprint},opts);
  if(before.fingerprint!==attempt.audienceFingerprint)throw new Error('Reaction announcement audience changed');
  const guild=await client.guilds.fetch({guild:c,force:true}),target=await guild.channels.fetch(channel.id,{force:true});
  if(guild.id!==c||target?.id!==channel.id||target.guildId!==c||typeof target.messages?.fetch!=='function')throw new Error('Native reaction announcement channel unavailable');
  const fresh=await audiences.read(request,{signal});check();
  if(fresh.fingerprint!==before.fingerprint)throw new Error('Reaction announcement audience changed');
  let messageId=attempt.response?.messageId;
  if(!recover){
   if(typeof target.send!=='function')throw new Error('Reaction announcement send unavailable');
   const sent=await target.send({content:attempt.content,allowedMentions:{parse:[]},nonce:hash(attempt.attemptId).slice(0,24),enforceNonce:true});
   if(typeof sent?.id!=='string'||!sent.id)throw new Error('Reaction announcement delivery ID unavailable; no resend');
   messageId=sent.id;
   actionStore.recordGroupReactionAnnouncementResponse({...base,attemptId:attempt.attemptId,messageId},opts);
  }
  const message=await target.messages.fetch({message:messageId,force:true}),after=await audiences.read(request,{signal});check();
  if(after.fingerprint!==before.fingerprint||message?.id!==messageId||message.guildId!==c||message.channelId!==channel.id||message.author?.id!==client.user?.id||message.author.bot!==true||message.webhookId||message.system||message.content!==attempt.content)throw new Error('Exact native reaction announcement delivery unavailable');
  const proof={...base,attemptId:attempt.attemptId,channelId:channel.id,ownerUserId:notice.ownerUserId,messageId,content:message.content,audienceFingerprint:after.fingerprint};
  return actionStore.acknowledgeGroupReactionAnnouncement({...base,attemptId:attempt.attemptId},{...opts,readNotice:()=>proof});
 }
 // Explicit native continuation only. No inference or blind recovery. A known
 // response can be read back; an attempted send without a response stays held.
 async function activate(input,o,{signal}={}){
  signal?.throwIfAborted();o.check();
  const {campaignId:c,requestRef:q}=input;
  const previous=actionStore.readGroupReactionActivation(c,q);
  if(previous&&hash(previous.request)!==hash(input))throw new Error('Immutable native reaction activation conflict');
  const row=previous??actionStore.reserveGroupReactionActivation(input,o);
  const commit={campaignId:c,requestRef:q,activationRef:row.id};
  if(row.status==='committed')return actionStore.commitGroupReactionActivation(commit,o);
  if(row.status!=='reserved')throw new Error('Current reserved native reaction activation required');
  // Before any new send: an unsent notice with no verified owner channel would leave earlier
  // notices attempted, the Fear reserved and the trigger unretirable. Fail while it can still retire.
  if(row.notices.some(n=>n.status==='not_started'&&!sceneStore.ownerPrivateChannel(c,row.sceneId,n.ownerUserId)))throw new Error('Every affected owner needs a verified private channel before reaction notices are sent');
  for(const notice of row.notices){
   if(notice.status==='not_started')await operate(c,q,notice.actorId,o,{signal});
   else if(notice.response)await operate(c,q,notice.actorId,o,{signal,recover:true});
   else throw new Error('Unknown reaction announcement delivery; no resend');
  }
  signal?.throwIfAborted();return actionStore.commitGroupReactionActivation(commit,{...o,check(){signal?.throwIfAborted();o.check();}});
 }
 return Object.freeze({activate,publish:(c,q,a,o,opts)=>operate(c,q,a,o,opts),reconcile:(c,q,a,o,opts)=>operate(c,q,a,o,{...opts,recover:true})});
}
