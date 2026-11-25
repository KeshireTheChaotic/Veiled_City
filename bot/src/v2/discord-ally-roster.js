import {createHash} from 'node:crypto';
import {MessageFlags} from 'discord.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const normalized=v=>JSON.stringify(Object.fromEntries(Object.entries(v).sort().map(([k,x])=>[k,Array.isArray(x)?[...x].sort():x])));
export function createDiscordAllyRoster({client,allyContext,readOwnerSession,interactionReceipts,wasObserved,sceneQueue,onError=()=>{}}){
 const audiences=createDiscordAudienceReader({client}),abort=new AbortController();let closed=false;
 const claimsRoute=e=>{try{return e.isChatInputCommand?.()===true&&(e.commandName==='vc-player'||e.commandName==='vc'&&e.options.getSubcommandGroup(false)==='player')&&e.options.getSubcommand()==='allies';}catch{return false;}};
 function scope(e){
  if(closed||!wasObserved(e)||e.client!==client||e.user?.bot!==false||!claimsRoute(e)||typeof e.id!=='string'||!Number.isSafeInteger(e.createdTimestamp)||Date.now()-e.createdTimestamp>300000||e.createdTimestamp>Date.now()+5000)throw new Error('Current observed owner ally declaration required');
  const raw=e.options.getString('actors',true),character=e.options.getString('character')??'';
  if(typeof raw!=='string'||!raw.trim()||raw.length>4000||typeof character!=='string'||character.length>256)throw new Error('Explicit complete ally list or none required');
  const actorRefs=raw.trim().toLowerCase()==='none'?[]:raw.split(',').map(v=>v.trim()).sort();
  const owner=readOwnerSession(e.guildId,e.user.id,character);
  if(!owner)throw new Error('Current registered owner required');
  const input={campaignId:e.guildId,sceneId:owner.sceneId,actorId:owner.actorId,ownerUserId:e.user.id,channelId:e.channelId,interactionId:e.id,actorRefs};
  return {input,owner,proof:allyContext.capture(input.campaignId,input.sceneId,input.actorId,input.ownerUserId,input.channelId,actorRefs)};
 }
 async function handle(e){
  if(!claimsRoute(e))return false;
  const before=scope(e),signature=hash(before),b=allyContext.binding(before.input);
  const current=()=>{abort.signal.throwIfAborted();if(hash(scope(e))!==signature)throw new Error('Owner ally declaration changed');};
  const claim=interactionReceipts.claim(b,{check:current});if(!claim.created)return {handled:true,status:'already_claimed'};
  let stage='defer';
  async function reply(content){
   interactionReceipts.claimReply(e.id,{check:()=>{}});
   try{await e.editReply({content,allowedMentions:{parse:[]}});interactionReceipts.finishReply(e.id,'delivered',{check:()=>{}});}
   catch(error){interactionReceipts.finishReply(e.id,'uncertain',{check:()=>{}});try{onError(error,{stage:'native_ally_reply',interactionId:e.id});}catch{}}
  }
  try{
   if(e.deferred||e.replied||typeof e.deferReply!=='function'||typeof e.editReply!=='function')throw new Error('Unclaimed private owner interaction required');
   await e.deferReply({flags:MessageFlags.Ephemeral});interactionReceipts.acknowledge(e.id,'deferred',{check:()=>{}});
   return await sceneQueue.enqueue(JSON.stringify([b.campaignId,b.sceneId]),async()=>{
    stage='source';current();
    const live=await audiences.read({guildId:b.campaignId,channelId:b.channelId,sceneId:b.sceneId,mode:'private',ownerUserId:b.principal,gmRoleId:before.owner.gmRoleId},{signal:abort.signal});
    const {revision,...channel}=before.proof.channel;
    if(normalized(live.channelRecord)!==normalized(channel))throw new Error('Live private ally audience changed');
    current();stage='effects';const receipt=allyContext.record(before.input,{check:current});
    stage='receipt';interactionReceipts.complete(e.id,{id:receipt.sourceRef,hash:hash(receipt)},{check:()=>{}});
    await reply('Your complete scene ally declaration is recorded ('+before.input.actorRefs.length+' allies). It is directional and grants no control or consent over another character. Update it if the scene roster or your allegiance changes.');
    return {handled:true,status:'committed'};
   });
  }catch(error){
   try{onError(error,{stage:'native_ally_'+stage,interactionId:e.id});}catch{}
   try{const row=interactionReceipts.read(e.id);if(row.ack==='claimed')interactionReceipts.acknowledge(e.id,'uncertain',{check:()=>{}});const held=interactionReceipts.hold(e.id,stage,{check:()=>{}});if(!closed&&held.ack==='deferred'&&held.reply==='not_started')await reply('Your ally declaration could not be confirmed here. A saved declaration remains authoritative; a fresh explicit declaration can replace it. No dice or resources were changed.');}catch{}
   return {handled:true,status:'held'};
  }
 }
 return Object.freeze({claimsRoute,handle,close(){closed=true;abort.abort();}});
}
