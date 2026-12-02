import {createHash} from 'node:crypto';
import {escapeMarkdown,MessageFlags} from 'discord.js';
import {createComponentChoiceSources} from './component-choice-sources.js';
import {deathPromptPayload} from './death-prompts.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageReader} from './discord-message-reader.js';
import {readDeliveredNarrative} from './publication-memory.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const operation='economy.offer_gold_transfer';
export const goldTransferReceiptPrefix='gold-transfer-offer:';
export const goldTransferControlPrefix='vk2gold:';
const offerKey=source=>goldTransferReceiptPrefix+hash([source.id,source.revision]);
const choiceKey=id=>'gold-transfer-choice:'+hash(id);
const safeName=name=>escapeMarkdown(String(name??'another character').replace(/\s+/g,' ').slice(0,100));
const plural=n=>n+' handful'+(n===1?'':'s')+' of gold';

/** P0-02-M.04: a gift of gold between two present PCs. The payer's own private
 * declaration creates the offer; each owner confirms in their own private
 * channel; the native transfer settles only with both observed acceptances. */
export function createNativeGoldTransferOffers({client,sceneStore,actionStore,sourceAuthority,turnStore,knowledgeStore,authorities,repository,readGmRoleId}){
 const audiences=createDiscordAudienceReader({client});
 const intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
 const read=(c,ref)=>knowledgeStore.proposal(c,ref);
 const record=(row,check,claim=false)=>knowledgeStore.propose(row,{check,claim});
 const options=check=>({...authorities,check,readCharacter:id=>repository.getCharacter(id)});
 function owner(source){
  if(source.recipients.length!==1||source.recipients[0]!==source.principal)return null;
  const control=sourceAuthority.inspectControl(source);
  if(control.kind!=='pc'||control.role!=='owner')return null;
  if(sceneStore.readers.readMessage(source.campaign,sourceAuthority.eventForReference(source.id).messageId)?.origin==='discord_component')return null;
  return control.actorId;
 }
 // Present PCs of other owners who have a verified private channel in this scene.
 function recipients(source){
  const scene=sceneStore.readers.readScene(source.campaign,source.scene);
  return (scene?.participants??[]).flatMap(p=>{
   const actor=authorities.readActor(source.campaign,p.actorId),channel=actor&&sceneStore.ownerPrivateChannel(source.campaign,source.scene,actor.ownerUserId);
   if(actor?.kind!=='pc'||actor.ownerUserId===source.principal||!channel?.permissionsVerified)return [];
   return [{actorId:actor.id,ownerUserId:actor.ownerUserId,name:repository.getCharacter(actor.id)?.name??null}];
  });
 }
 function project(row){
  return {receipt_ref:row.id,receipt_hash:hash(row),operation:'gold_transfer_offer',status:'awaiting_both_owners',handfuls:row.input.handfuls,recipient:row.toName,effects_committed:false};
 }
 function inspect(source,ref){
  const row=read(source.campaign,ref);
  if(ref!==offerKey(source)||row?.kind!=='native_gold_transfer_offer'||row.input.fromActorId!==owner(source))throw Error('Exact private gold transfer offer required');
  return project(row);
 }
 function context(source){
  const from=owner(source),operations=[];
  if(!from)return {status:'available',effects_committed:false,operations};
  for(const to of recipients(source)){
   try{actionStore.previewGoldTransfer({campaignId:source.campaign,sceneId:source.scene,fromActorId:from,toActorId:to.actorId,handfuls:1},options(authorities.check));}catch{continue;}
   operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:from,action:{kind:operation,parameters:{recipient:to.actorId,handfuls:null,declaration:null}},
    reason:`Only for an explicit current gift of gold from this character to ${to.name??to.actorId}. Set handfuls to the stated whole number of handfuls (a bag is 10 handfuls) and declaration to an exact quote of the gift. Both players must confirm.`});
  }
  return {status:'available',effects_committed:false,operations};
 }
 function propose(source,input){
  const from=owner(source),p=input.action?.parameters,to=recipients(source).find(v=>v.actorId===p?.recipient);
  if(!from||from!==input.actor_ref||input.expected_revision!==source.revision||Object.keys(p??{}).sort().join(',')!=='declaration,handfuls,recipient'||!to||
   !Number.isSafeInteger(p.handfuls)||p.handfuls<1||p.handfuls>199||typeof p.declaration!=='string'||!p.declaration.trim()||
   source.text.indexOf(p.declaration)<0||source.text.indexOf(p.declaration)!==source.text.lastIndexOf(p.declaration))throw Error('Current declared owner gold gift required');
  const terms={campaignId:source.campaign,sceneId:source.scene,fromActorId:from,toActorId:to.actorId,handfuls:p.handfuls};
  const plan=actionStore.previewGoldTransfer(terms,options(authorities.check));
  const row={id:offerKey(source),campaignId:source.campaign,kind:'native_gold_transfer_offer',input:terms,termsHash:plan.termsHash,sourceRef:source.id,sourceRevision:source.revision,
   owners:{from:source.principal,to:to.ownerUserId},fromName:repository.getCharacter(from)?.name??null,toName:to.name};
  record(row,()=>{if(actionStore.previewGoldTransfer(terms,options(authorities.check)).termsHash!==row.termsHash)throw Error('Gold transfer offer changed');});
  return project(row);
 }
 function route(c,scene,userId){
  const channel=sceneStore.ownerPrivateChannel(c,scene,userId);
  if(!channel?.permissionsVerified)throw Error('Current private gold transfer channel required');
  return {guildId:c,channelId:channel.id,sceneId:scene,ownerUserId:userId,gmRoleId:readGmRoleId(c),mode:'private'};
 }
 async function channelFor(d){
  const guild=await client.guilds.fetch({guild:d.guildId,force:true}),channel=await guild.channels.fetch(d.channelId,{force:true});
  if(guild.id!==d.guildId||channel?.id!==d.channelId||channel.guildId!==d.guildId)throw Error('Exact gold transfer channel required');
  return channel;
 }
 // Terms must still preview identically: balances, capacity, presence and owners unchanged.
 function currentTerms(row,check){
  const o=options(check);let plan;
  try{plan=actionStore.previewGoldTransfer(row.input,o);}catch(cause){throw Error('Gold transfer terms are stale',{cause});}
  if(plan.termsHash!==row.termsHash)throw Error('Gold transfer terms are stale');
  return o;
 }
 async function verify(d,delivery,channel,signal){
  const message=await channel.messages.fetch({message:delivery.messageId,force:true}),visible=await audiences.read(d,{signal});
  if(visible.fingerprint!==delivery.audienceFingerprint||message?.id!==delivery.messageId||message.channelId!==d.channelId||message.author?.id!==client.user?.id||
   message.author?.bot!==true||message.webhookId||message.system||hash(deathPromptPayload(message))!==delivery.payloadHash)throw Error('Exact delivered gold transfer control required');
 }
 const payloadFor=(row,side)=>({content:side==='from'
  ?`Give ${plural(row.input.handfuls)} to ${safeName(row.toName)}? Their player must also accept.`
  :`${safeName(row.fromName)} offers you ${plural(row.input.handfuls)}. Accept?`,
  components:[{type:1,components:[{type:2,style:1,label:side==='from'?'Confirm gift':'Accept gold',custom_id:goldTransferControlPrefix+row.id.slice(goldTransferReceiptPrefix.length)+':'+side}]}]});
 // One private control per owner; a claimed send without a response is never resent.
 async function publish(source,dependency,{signal}={}){
  if(inspect(source,dependency.receiptRef).receipt_hash!==dependency.receiptHash)throw Error('Published gold transfer offer changed');
  const row=read(source.campaign,dependency.receiptRef),proof=readDeliveredNarrative(turnStore,source.campaign,source.id);
  if(proof.delivery.mode!=='private'||hash(proof.audience.recipients)!==hash([source.principal]))throw Error('Gold transfer narrative audience changed');
  const check=()=>{signal?.throwIfAborted();authorities.check();if(!turnStore.isLatestTurn(source.campaign,source.id,source.scene)||!sourceAuthority.revalidate(source))throw Error('Gold transfer scene has moved on');currentTerms(row,authorities.check);};
  const out=[];
  for(const side of ['from','to']){
   const d=route(source.campaign,source.scene,row.owners[side]),channel=await channelFor(d),ref=row.id+':delivery:'+side,prior=read(source.campaign,ref+':response');
   if(prior){await verify(d,prior,channel,signal);out.push(prior);continue;}
   const payload=payloadFor(row,side),audience=await audiences.read(d,{signal});
   const claim={id:ref,campaignId:source.campaign,offerHash:hash(row),side,audienceFingerprint:audience.fingerprint,channelId:d.channelId,payloadHash:hash(deathPromptPayload(payload))};
   if(!record(claim,check,true).created)continue;
   const sent=await channel.send({...payload,allowedMentions:{parse:[]},nonce:hash(ref).slice(0,24),enforceNonce:true});
   if(typeof sent?.id!=='string'||!sent.id)throw Error('Gold transfer message acknowledgement unavailable');
   const delivery={...claim,id:ref+':response',messageId:sent.id};record(delivery,authorities.check);await verify(d,delivery,channel,signal);out.push(delivery);
  }
  return out;
 }
 function bind({wasObserved,interactionReceipts,sceneQueue}){
  async function handle(event,{signal}={}){
   const m=/^vk2gold:([a-f0-9]{64}):(from|to)$/.exec(event.customId??''),c=event.guildId,side=m?.[2];
   const ref=m&&goldTransferReceiptPrefix+m[1],row=ref&&read(c,ref),delivery=row&&read(c,ref+':delivery:'+side+':response');
   if(!wasObserved(event)||event.client!==client||event.isButton?.()!==true||event.user?.bot!==false||!row||!delivery||delivery.offerHash!==hash(row)||
    event.message?.id!==delivery.messageId||event.channelId!==delivery.channelId||event.user.id!==row.owners[side]||
    hash(deathPromptPayload(event.message))!==delivery.payloadHash)throw Error('Observed exact owner gold transfer control required');
   const source=sourceAuthority.inspectReference(row.sourceRef,row.sourceRevision),d=route(c,row.input.sceneId,row.owners[side]);
   const actorId=side==='from'?row.input.fromActorId:row.input.toActorId;
   const binding={id:event.id,campaignId:c,sceneId:row.input.sceneId,actorId,principal:event.user.id,channelId:event.channelId,messageId:delivery.messageId,promptRef:row.id,tokenHash:hash(event.customId)};
   const check=()=>{signal?.throwIfAborted();if(event.id!==binding.id||event.user?.id!==binding.principal||event.message?.id!==binding.messageId||hash(deathPromptPayload(event.message))!==delivery.payloadHash)throw Error('Gold transfer event changed');};
   if(!interactionReceipts.claim(binding,{check}).created)return;
   let stage='defer';
   try{
    await event.deferReply({flags:MessageFlags.Ephemeral});
    interactionReceipts.acknowledge(binding.id,'deferred',{check});
    stage='effects';
    await sceneQueue.enqueue(JSON.stringify([c,row.input.sceneId]),async()=>{
     const origin=sourceAuthority.eventForReference(source.id);
     await intake.ingest({...route(c,row.input.sceneId,row.owners.from),messageId:origin.messageId,userId:row.owners.from,actorId:row.input.fromActorId},{signal});
     const channel=await channelFor(d);await verify(d,delivery,channel,signal);
     const o=currentTerms(row,authorities.check),transactionCheck=()=>{o.check();check();};
     record({id:choiceKey(binding.id),campaignId:c,sceneId:row.input.sceneId,actorId,principal:binding.principal,channelId:d.channelId,purpose:'gold_transfer',decision:'accept',
      termsHash:row.termsHash,audienceFingerprint:delivery.audienceFingerprint,audienceGmRoleId:d.gmRoleId},transactionCheck);
     const choices=createComponentChoiceSources({sceneStore,sourceAuthority,audienceReader:audiences,decisionReader:{readNative:id=>read(c,choiceKey(id))}});
     const confirmed=await choices.ingest(binding.id,{signal});
     // The first acceptance per side is final; a second press on that side is the same choice.
     const acceptanceRef=row.id+':accepted:'+side;
     if(!read(c,acceptanceRef))record({id:acceptanceRef,campaignId:c,interactionId:binding.id,sourceRef:confirmed.id,sourceRevision:confirmed.revision},transactionCheck,true);
     const mine=read(c,row.id+':accepted:'+side),other=read(c,row.id+':accepted:'+(side==='from'?'to':'from'));
     let content;
     // Until both sides accept, this press's committed result is its own acceptance.
     if(!other){
      interactionReceipts.complete(binding.id,{id:mine.id,hash:hash(mine)},{check:authorities.check});
      content=side==='from'?`Confirmed. Waiting for ${safeName(row.toName)}'s player to accept.`:`Accepted. Waiting for ${safeName(row.fromName)}'s player to confirm.`;
     }
     else{
      const ids={from:side==='from'?mine:other,to:side==='to'?mine:other};
      // A previous acceptance may outlive an edit or an audience change.
      // Verify both live controls before spending either saved acceptance.
      await Promise.all(Object.entries(ids).map(async ([acceptedSide,accepted])=>{
       const destination=route(c,row.input.sceneId,row.owners[acceptedSide]);
       const saved=read(c,row.id+':delivery:'+acceptedSide+':response');
       if(saved?.offerHash!==hash(row)||saved.channelId!==destination.channelId)throw Error('Current gold transfer delivery required');
       await verify(destination,saved,await channelFor(destination),signal);
       const current=await choices.ingest(accepted.interactionId,{signal});
       if(current.id!==accepted.sourceRef||current.revision!==accepted.sourceRevision)throw Error('Gold transfer acceptance source changed');
      }));
      const receipt=actionStore.commitGoldTransfer(row.input,{fromInteractionId:ids.from.interactionId,toInteractionId:ids.to.interactionId},{...o,check:transactionCheck,readGoldTransferChoice:id=>{
       const accepted=[ids.from,ids.to].find(v=>v.interactionId===id),decision=read(c,choiceKey(id));
       return accepted&&decision?{decision:decision.decision,sourceRef:accepted.sourceRef,sourceRevision:accepted.sourceRevision,termsHash:decision.termsHash}:null;
      }});
      interactionReceipts.complete(binding.id,{id:receipt.id,hash:hash(receipt)},{check:authorities.check});
      content=side==='from'?`Gave ${plural(row.input.handfuls)} to ${safeName(row.toName)}.`:`Received ${plural(row.input.handfuls)} from ${safeName(row.fromName)}.`;
     }
     stage='receipt';
     interactionReceipts.claimReply(binding.id,{check});
     try{await event.editReply({content,allowedMentions:{parse:[]}});interactionReceipts.finishReply(binding.id,'delivered',{check:authorities.check});}
     catch(error){interactionReceipts.finishReply(binding.id,'uncertain',{check:authorities.check});throw error;}
    });
   }catch(error){
    const saved=interactionReceipts.read(binding.id);
    if(saved?.ack==='claimed')interactionReceipts.acknowledge(binding.id,'uncertain',{check:()=>{}});
    if(saved?.processing!=='committed')interactionReceipts.hold(binding.id,stage,{check:()=>{}});
    throw error;
   }
  }
  return {handle};
 }
 return {authority:{describe:()=>[{kind:operation,version:'1'}],supports:kind=>kind===operation,context,propose,inspect},publish,bind};
}
