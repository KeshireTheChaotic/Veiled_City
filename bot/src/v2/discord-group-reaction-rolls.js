import {createHash} from 'node:crypto';
import {ButtonStyle,ComponentType} from 'discord.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {groupReactionRollContent} from './rules/group-reaction-rolls.js';
import {createComponentChoiceSources} from './component-choice-sources.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const prefix='vk2react:';
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const control=r=>({type:ComponentType.Button,style:ButtonStyle.Primary,custom_id:prefix+r.id,label:'Roll '+r.termProof.trait.name,disabled:false});
const components=r=>[{type:ComponentType.ActionRow,components:[control(r)]}];
function matches(message,r){
 const rows=message?.components??[],button=rows[0]?.components?.[0],data=button?.toJSON?.()??button?.data??button,expected=control(r);
 return rows.length===1&&rows[0].components.length===1&&data?.type===expected.type&&data.style===expected.style&&data.custom_id===expected.custom_id&&data.label===expected.label&&data.disabled!==true;
}
// Explicit native transport only. It is not registered in the live command
// router until individual effects and terminal group settlement are composed.
export function createDiscordGroupReactionRolls({client,sceneStore,actionStore,readGmRoleId=()=>null,clock=()=>Date.now(),wasObserved}){
 if(typeof wasObserved!=='function')throw new TypeError('Native reaction interaction observation required');
 const audiences=createDiscordAudienceReader({client});let closed=false;


 function state(c,ref,o){
  o.check();if(closed)throw new Error('Reaction transport closed');
  const r=actionStore.inspectGroupReactionRollRequest(c,ref,o),channel=sceneStore.ownerPrivateChannel(c,r.sceneId,r.ownerUserId);
  if(channel?.id!==r.channelId)throw new Error('Exact current private reaction route required');
  return {r,channel,content:groupReactionRollContent(r),route:{guildId:c,channelId:channel.id,sceneId:r.sceneId,mode:'private',ownerUserId:r.ownerUserId,gmRoleId:readGmRoleId(c)}};
 }
 async function live(s,signal){
  const a=await audiences.read(s.route,{signal});
  if(hash(a.channelRecord.recipientIds)!==hash([s.r.ownerUserId]))throw new Error('Reaction audience changed');return a;
 }
 async function target(s){
  const guild=await client.guilds.fetch({guild:s.route.guildId,force:true}),channel=await guild.channels.fetch(s.route.channelId,{force:true});
  if(guild.id!==s.route.guildId||channel?.id!==s.route.channelId||channel.guildId!==guild.id||typeof channel.messages?.fetch!=='function')throw new Error('Native reaction channel unavailable');return channel;
 }
 function verify(message,s,p){
  if(message?.id!==p.response?.messageId||message.guildId!==s.r.campaignId||message.channelId!==s.r.channelId||message.author?.id!==client.user?.id||message.author.bot!==true||message.webhookId||message.system||message.content!==s.content||!matches(message,s.r))throw new Error('Exact delivered reaction roll control required');
 }
 async function deliver(c,ref,o,{signal,recover=false}={}){
  signal?.throwIfAborted();const s=state(c,ref,o),fingerprint=hash({...s,r:{...s.r,status:'awaiting_notice'}});
  const check=()=>{signal?.throwIfAborted();const now=state(c,ref,o);if(hash({...now,r:{...now.r,status:'awaiting_notice'}})!==fingerprint)throw new Error('Reaction notice authority changed');};
  const opts={...o,check},before=await live(s,signal);check();
  let p=actionStore.readGroupReactionRollPublication(c,ref);
  if(recover){if(!p?.response)throw new Error('Saved reaction send response required; no resend');}
  else{if(p)throw new Error('Reaction notice already attempted; no resend');p=actionStore.claimGroupReactionRollNotice(c,ref,{channelId:s.r.channelId,recipientIds:[s.r.ownerUserId],payloadHash:hash(s.content),audienceFingerprint:before.fingerprint},opts);}
  if(p.audienceFingerprint!==before.fingerprint||p.payloadHash!==hash(s.content))throw new Error('Exact reaction notice audience required');
  const channel=await target(s),fresh=await live(s,signal);check();if(fresh.fingerprint!==before.fingerprint)throw new Error('Reaction audience changed');
  if(!recover){
   const sent=await channel.send({content:s.content,components:components(s.r),allowedMentions:{parse:[]},nonce:hash(p.id).slice(0,24),enforceNonce:true});
   if(!id(sent?.id))throw new Error('Reaction send ID unavailable; no resend');
   p=actionStore.recordGroupReactionRollResponse(c,ref,p.id,{attemptId:p.id,campaignId:c,requestRef:ref,channelId:s.r.channelId,messageId:sent.id},opts);
  }
  const message=await channel.messages.fetch({message:p.response.messageId,force:true}),after=await live(s,signal);check();verify(message,s,p);
  if(after.fingerprint!==before.fingerprint)throw new Error('Reaction audience changed after send');
  const proof={campaignId:c,requestRef:ref,channelId:s.r.channelId,messageId:message.id,content:message.content,audienceFingerprint:after.fingerprint};
  return actionStore.acknowledgeGroupReactionRollNotice(c,ref,{...opts,readNotice:()=>proof});
 }
 // Read the exact original published control, not merely its persisted ID.
 async function readExperienceNotice(c,ref,o,{signal}={}){
  const s=state(c,ref,o),p=actionStore.readGroupReactionRollPublication(c,ref),notice=actionStore.readGroupReactionRollDelivery(c,s.r.noticeRef);
  if(p?.status!=='delivered'||notice?.messageId!==p.response?.messageId)throw Error('Exact delivered reaction Experience notice required');
  const before=await live(s,signal),channel=await target(s),message=await channel.messages.fetch({message:notice.messageId,force:true}),after=await live(s,signal);
  verify(message,s,p);
  if(before.fingerprint!==p.audienceFingerprint||after.fingerprint!==p.audienceFingerprint||hash(state(c,ref,o))!==hash(s))throw Error('Reaction Experience notice authority changed');
  const revision=message.editedTimestamp??message.createdTimestamp;
  if(!Number.isSafeInteger(message.createdTimestamp)||!Number.isSafeInteger(revision)||revision<message.createdTimestamp)throw Error('Exact reaction notice revision required');
  return {messageId:message.id,createdTimestamp:message.createdTimestamp,revision,audienceFingerprint:after.fingerprint,requestHash:hash(s.r),noticeHash:hash(notice),publicationHash:hash(p)};
 }
 async function resolve(e,o,{signal}={}){
  signal?.throwIfAborted();if(closed||!wasObserved(e)||e.client!==client||e.user?.bot!==false||e.isButton?.()!==true||!e.customId?.startsWith(prefix)||![e.id,e.guildId,e.channelId,e.user.id,e.message?.id].every(id)||!Number.isSafeInteger(e.createdTimestamp)||clock()-e.createdTimestamp>300000||e.createdTimestamp>clock()+5000)throw new Error('Recent observed human reaction choice required');
  const ref=e.customId.slice(prefix.length),c=e.guildId,s=state(c,ref,o),r=s.r,p=actionStore.readGroupReactionRollPublication(c,ref),notice=actionStore.readGroupReactionRollDelivery(c,r.noticeRef);
  if(r.ownerUserId!==e.user.id||r.channelId!==e.channelId||notice?.messageId!==e.message.id||p?.status!=='delivered'||p.response?.messageId!==notice.messageId)throw new Error('Exact owner reaction choice required');
  const before=await live(s,signal),channel=await target(s),message=await channel.messages.fetch({message:notice.messageId,force:true}),after=await live(s,signal);verify(message,s,p);
  if(before.fingerprint!==p.audienceFingerprint||after.fingerprint!==p.audienceFingerprint)throw new Error('Reaction choice audience changed');
  const revision=message.editedTimestamp??message.createdTimestamp;
  if(!Number.isSafeInteger(message.createdTimestamp)||!Number.isSafeInteger(revision)||revision<message.createdTimestamp||e.createdTimestamp<revision)throw new Error('Owner reaction choice must follow delivered terms');
  const choice={interactionId:e.id,campaignId:c,requestRef:ref,actorId:r.actorId,ownerUserId:e.user.id,channelId:e.channelId,noticeMessageId:e.message.id};
  const readChoice=interactionId=>{
   if(interactionId!==choice.interactionId||e.id!==choice.interactionId||e.guildId!==c||e.channelId!==choice.channelId||e.user.id!==choice.ownerUserId||e.message.id!==choice.noticeMessageId||e.customId!==prefix+ref)throw new Error('Reaction interaction changed');
   return choice;
  };
  const readNative=interactionId=>{
   const current=readChoice(interactionId);
   if(!wasObserved(e)||e.user.bot!==false||e.client!==client||hash(state(c,ref,o))!==hash(s))throw new Error('Reaction choice authority changed');
   return {...current,principal:current.ownerUserId,sceneId:r.sceneId,purpose:'reaction_roll',decision:'roll',audienceFingerprint:after.fingerprint,audienceGmRoleId:s.route.gmRoleId};
  };
  const bridge=createComponentChoiceSources({decisionReader:{readNative},sceneStore,sourceAuthority:o.sourceAuthority,audienceReader:audiences}),source=await bridge.ingest(e.id,{signal});
  return actionStore.generateGroupReactionRoll({campaignId:c,requestRef:ref,interactionId:e.id},{...o,readChoice,readChoiceSource:()=>source,check(){signal?.throwIfAborted();o.check();}});
 }
 return Object.freeze({publish:(c,q,o,opts)=>deliver(c,q,o,opts),reconcile:(c,q,o,opts)=>deliver(c,q,o,{...opts,recover:true}),resolve,readExperienceNotice,close(){closed=true;}});
}
