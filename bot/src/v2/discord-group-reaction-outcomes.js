import {createHash} from 'node:crypto';
import {ButtonStyle,ComponentType} from 'discord.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createComponentChoiceSources} from './component-choice-sources.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const codes=Object.freeze({vulnerable:'v',stress:'s'}),labels=Object.freeze({vulnerable:'Become Vulnerable',stress:'Mark 1 Stress'});
const buttons=s=>s.options.map(choice=>({type:ComponentType.Button,style:ButtonStyle.Primary,custom_id:'vk2rc:'+codes[choice]+':'+s.requestRef,label:labels[choice],disabled:false}));
const components=s=>s.options.length?[{type:ComponentType.ActionRow,components:buttons(s)}]:[];
function matches(message,s){
 const rows=message?.components??[],expected=buttons(s);
 if(!expected.length)return rows.length===0;
 return rows.length===1&&rows[0].components.length===expected.length&&expected.every((b,i)=>{const item=rows[0].components[i],data=item?.toJSON?.()??item?.data??item;return data?.type===b.type&&data.style===b.style&&data.custom_id===b.custom_id&&data.label===b.label&&data.disabled!==true;});
}
// Native transport only. Shared scene router will own observation and orchestration.
export function createDiscordGroupReactionOutcomes({client,sceneStore,actionStore,readGmRoleId=()=>null,clock=()=>Date.now(),wasObserved}){
 if(typeof wasObserved!=='function')throw new TypeError('Native reaction consequence observation required');
 const audiences=createDiscordAudienceReader({client});let closed=false;
 function state(c,ref,stage,o){
  if(closed)throw new Error('Reaction outcome transport closed');
  const {s,row}=actionStore.inspectGroupReactionOwnerPublication(c,ref,stage,o),channel=sceneStore.ownerPrivateChannel(c,s.sceneId,s.ownerUserId);
  if(channel?.id!==s.channelId||hash(channel)!==s.channelHash)throw new Error('Exact reaction outcome route required');
  return {s,row,route:{guildId:c,sceneId:s.sceneId,channelId:s.channelId,mode:'private',ownerUserId:s.ownerUserId,gmRoleId:readGmRoleId(c)}};
 }
 async function live(frame,signal){
  const a=await audiences.read(frame.route,{signal});if(hash(a.channelRecord.recipientIds)!==hash([frame.s.ownerUserId]))throw new Error('Reaction outcome audience changed');return a;
 }
 async function target(frame){
  const guild=await client.guilds.fetch({guild:frame.route.guildId,force:true}),channel=await guild.channels.fetch(frame.s.channelId,{force:true});
  if(guild.id!==frame.s.campaignId||channel?.id!==frame.s.channelId||channel.guildId!==guild.id||typeof channel.messages?.fetch!=='function')throw new Error('Reaction outcome channel unavailable');return channel;
 }
 function verify(message,s,row){
  if(message?.id!==row.response?.messageId||message.guildId!==s.campaignId||message.channelId!==s.channelId||message.author?.id!==client.user?.id||message.author.bot!==true||message.webhookId||message.system||message.content!==s.content||!matches(message,s))throw new Error('Exact delivered reaction outcome required');
 }
 async function deliver(c,ref,stage,o,{signal,recover=false}={}){
  signal?.throwIfAborted();const frame=state(c,ref,stage,o),{s}=frame,signature=hash(s),before=await live(frame,signal);
  const check=()=>{signal?.throwIfAborted();if(hash(state(c,ref,stage,o).s)!==signature)throw new Error('Reaction outcome authority changed');};check();
  const opts={...o,check};let row=frame.row;
  if(recover){if(!row?.response)throw new Error('Saved reaction outcome response required; no resend');}
  else {if(row)throw new Error('Reaction outcome already attempted; no resend');row=actionStore.claimGroupReactionOwnerPublication({campaignId:c,requestRef:ref,stage,audienceFingerprint:before.fingerprint},opts);}
  if(row.audienceFingerprint!==before.fingerprint)throw new Error('Reaction outcome audience changed');
  const channel=await target(frame),fresh=await live(frame,signal);check();
  if(fresh.fingerprint!==before.fingerprint)throw new Error('Reaction outcome audience changed');
  if(!recover){
   const sent=await channel.send({content:s.content,components:components(s),allowedMentions:{parse:[]},nonce:hash(row.attemptId).slice(0,24),enforceNonce:true});
   if(!id(sent?.id))throw new Error('Reaction outcome send ID unavailable; no resend');
   row=actionStore.recordGroupReactionOwnerPublicationResponse({campaignId:c,requestRef:ref,stage,attemptId:row.attemptId,messageId:sent.id},o);
  }
  const message=await channel.messages.fetch({message:row.response.messageId,force:true}),after=await live(frame,signal);check();verify(message,s,row);
  if(after.fingerprint!==before.fingerprint)throw new Error('Reaction outcome audience changed after send');
  const proof={campaignId:c,requestRef:ref,stage,channelId:s.channelId,messageId:message.id,content:message.content,options:s.options,audienceFingerprint:after.fingerprint};
  return actionStore.acknowledgeGroupReactionOwnerPublication(c,ref,stage,{...opts,readNotice:()=>proof});
 }
 async function resolve(e,o,{signal}={}){
  signal?.throwIfAborted();const match=/^vk2rc:([vs]):(group-reaction-roll:[a-f0-9]{64})$/.exec(e.customId??'');
  if(closed||!wasObserved(e)||e.client!==client||e.user?.bot!==false||e.isButton?.()!==true||!match||![e.id,e.guildId,e.channelId,e.user.id,e.message?.id].every(id)||!Number.isSafeInteger(e.createdTimestamp)||clock()-e.createdTimestamp>300000||e.createdTimestamp>clock()+5000)throw new Error('Recent observed human reaction consequence choice required');
  const c=e.guildId,ref=match[2],decision=Object.keys(codes).find(k=>codes[k]===match[1]),frame=state(c,ref,'choice',o),{s,row}=frame;
  if(s.ownerUserId!==e.user.id||s.channelId!==e.channelId||!s.options.includes(decision)||row?.status!=='delivered'||row.response?.messageId!==e.message.id)throw new Error('Exact private reaction consequence choice required');
  const before=await live(frame,signal),channel=await target(frame),message=await channel.messages.fetch({message:row.response.messageId,force:true}),after=await live(frame,signal);verify(message,s,row);
  const revision=message.editedTimestamp??message.createdTimestamp;
  if(before.fingerprint!==row.audienceFingerprint||after.fingerprint!==row.audienceFingerprint||!Number.isSafeInteger(message.createdTimestamp)||!Number.isSafeInteger(revision)||revision<message.createdTimestamp||e.createdTimestamp<revision)throw new Error('Current delivered reaction consequence choices required');
  const fingerprint=hash(frame),interactionId=e.id,customId=e.customId,messageId=e.message.id;
  const readNative=key=>{
   if(key!==interactionId||!wasObserved(e)||e.client!==client||e.user.bot!==false||e.id!==interactionId||e.guildId!==c||e.channelId!==s.channelId||e.user.id!==s.ownerUserId||e.customId!==customId||e.message.id!==messageId||hash(state(c,ref,'choice',o))!==fingerprint)throw new Error('Reaction consequence choice changed');
   return {interactionId,campaignId:c,requestRef:ref,resultRef:s.resultRef,actorId:s.actorId,principal:s.ownerUserId,sceneId:s.sceneId,channelId:s.channelId,purpose:'reaction_consequence',decision,audienceFingerprint:after.fingerprint,audienceGmRoleId:frame.route.gmRoleId};
  };
  const previous=actionStore.readGroupReactionEffect(c,ref);
  if(previous){
   // A different click after settlement is not a new authored declaration.
   const old=previous.choice&&o.sourceAuthority.eventForReference(previous.choice.sourceRef);
   if(previous.choice?.choice!==decision||old?.messageId!==interactionId||old.userId!==s.ownerUserId||old.actorId!==s.actorId)throw new Error('Reaction consequence already chosen');
  }
  const bridge=createComponentChoiceSources({decisionReader:{readNative},sceneStore,sourceAuthority:o.sourceAuthority,audienceReader:audiences}),source=await bridge.ingest(interactionId,{signal});
  readNative(interactionId);
  if(previous&&(previous.choice.sourceRef!==source.id||previous.choice.sourceRevision!==source.revision))throw new Error('Reaction consequence already chosen');
  return actionStore.settleGroupReactionEffect({campaignId:c,requestRef:ref,choiceSourceRef:source.id,choiceSourceRevision:source.revision},{...o,check(){signal?.throwIfAborted();o.check();}});
 }
 // Resume a recorded reaction only. No RNG, inferred consent, peer access or
 // group completion here; a failed publication never rolls effects back.
 async function advance(c,ref,o,{signal}={}){
  signal?.throwIfAborted();o.check();if(closed)throw new Error('Reaction outcome transport closed');
  const result=actionStore.readGroupReactionRollResult(c,ref);
  if(!result)throw new Error('Recorded reaction result required; no draw');
  const input={campaignId:c,requestRef:ref,choiceSourceRef:null,choiceSourceRevision:null};
  const effect=actionStore.readGroupReactionEffect(c,ref)??actionStore.settleGroupReactionEffect(input,{...o,check(){signal?.throwIfAborted();o.check();}});
  const stage=effect.status==='awaiting_owner_choice'?'choice':'outcome';
  const {row}=state(c,ref,stage,o);
  return deliver(c,ref,stage,o,{signal,recover:!!row});
 }
 return Object.freeze({publish:(c,ref,stage,o,opts)=>deliver(c,ref,stage,o,opts),reconcile:(c,ref,stage,o,opts)=>deliver(c,ref,stage,o,{...opts,recover:true}),advance,resolve,close(){closed=true;}});
}
