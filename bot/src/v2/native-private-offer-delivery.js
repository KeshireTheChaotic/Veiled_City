// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 6, 7.
// Shared native audience delivery, not a game rule. The original gold transfer
// route/readback/claim logic is reused by other owner-confirmed families.
import {createHash} from 'node:crypto';
import {deathPromptPayload} from './death-prompts.js';
import {matchesDeliveredBotMessage} from './discord-message-reader.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function createNativeAudienceDelivery({client,sceneStore,audiences,readGmRoleId,read,record,label='owner offer'}){
 function route(c,scene,userId){
  const channel=sceneStore.ownerPrivateChannel(c,scene,userId);
  if(!channel?.permissionsVerified)throw Error('Current private '+label+' channel required');
  return {guildId:c,channelId:channel.id,sceneId:scene,ownerUserId:userId,gmRoleId:readGmRoleId(c),mode:'private'};
 }
 async function channelFor(d){
  const guild=await client.guilds.fetch({guild:d.guildId,force:true}),channel=await guild.channels.fetch(d.channelId,{force:true});
  if(guild.id!==d.guildId||channel?.id!==d.channelId||channel.guildId!==d.guildId)throw Error('Exact '+label+' channel required');
  return channel;
 }
 async function verify(d,delivery,channel,signal){
  const message=await channel.messages.fetch({message:delivery.messageId,force:true}),visible=await audiences.read(d,{signal});
  if(delivery.channelId!==d.channelId||visible.fingerprint!==delivery.audienceFingerprint||
    !matchesDeliveredBotMessage(message,d,delivery.messageId,client.user?.id)||hash(deathPromptPayload(message))!==delivery.payloadHash)
   throw Error('Exact delivered '+label+' control required');
 }
 async function send(d,ref,payload,fields,{check,responseCheck=check,signal,expectedRecipientIds=null}){
  check();const channel=await channelFor(d),prior=read(d.guildId,ref+':response'),payloadHash=hash(deathPromptPayload(payload));
  if(prior){
   if(prior.payloadHash!==payloadHash||Object.entries(fields).some(([k,v])=>hash(prior[k])!==hash(v)))throw Error('Saved '+label+' delivery changed');
   await verify(d,prior,channel,signal);return prior;
  }
  const audience=await audiences.read(d,{signal});
  if(expectedRecipientIds!==null&&hash([...audience.channelRecord.recipientIds].sort())!==hash([...expectedRecipientIds].sort()))throw Error('Native delivery recipient scope changed');
  const claim={...fields,id:ref,campaignId:d.guildId,audienceFingerprint:audience.fingerprint,channelId:d.channelId,payloadHash};
  if((await audiences.read(d,{signal})).fingerprint!==audience.fingerprint)throw Error('Native delivery audience changed before send');
  check();if(!record(claim,check,true).created)return null; // uncertain send is held, not repeated
  const sent=await channel.send({...payload,allowedMentions:{parse:[]},nonce:hash(ref).slice(0,24),enforceNonce:true});
  if(typeof sent?.id!=='string'||!sent.id)throw Error(label+' message acknowledgement unavailable');
  const delivery={...claim,id:ref+':response',messageId:sent.id};record(delivery,responseCheck);
  await verify(d,delivery,channel,signal);return delivery;
 }
 return Object.freeze({route,channelFor,verify,send});
}

// Existing private offer callers share the same transport implementation.
export const createPrivateOfferDelivery=createNativeAudienceDelivery;
