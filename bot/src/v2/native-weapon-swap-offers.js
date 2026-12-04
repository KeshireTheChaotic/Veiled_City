import {createHash} from 'node:crypto';
import {escapeMarkdown,MessageFlags} from 'discord.js';
import {createComponentChoiceSources} from './component-choice-sources.js';
import {deathPromptPayload} from './death-prompts.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageReader,matchesDeliveredBotMessage} from './discord-message-reader.js';
import {readDeliveredNarrative} from './publication-memory.js';
import {consumableChoices,consumableDamageCoating,transmutationConsumable} from './rules/srd-consumable-effects.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const operation='equipment.offer_swap';
const recoveryOperation='equipment.offer_recovery';
const equipOperation='equipment.offer_equip';
const armorOperation='equipment.offer_armor';
const consumableOperation='equipment.offer_consume';
const armorChange=row=>Object.hasOwn(row.input,'armorItemId');
const consumableUse=row=>Object.hasOwn(row.input,'consumeItemId');
export const weaponSwapReceiptPrefix='weapon-swap-offer:';
export const weaponSwapControlPrefix='vk2swap:';
const offerKey=source=>weaponSwapReceiptPrefix+hash([source.id,source.revision]);
const choiceKey=id=>'weapon-swap-choice:'+hash(id);
const safeName=name=>escapeMarkdown(name.replace(/\s+/g,' ').slice(0,100));

function consumableSummary(effects,draw,bonus,coating,gold,restBonus){
 if(draw?.gain==='hope')return `Clear all ${draw.clearAll.map(resource=>resource==='hp'?'HP':'Stress').join(' and ')}. Roll ${draw.expression} to gain Hope.`;
 if(draw)return `Roll ${draw.expression} to clear ${draw.clear==='hp'?'HP':'Stress'}.`;
 if(bonus)return `Gain +${bonus.amount} to your next ${bonus.trait[0].toUpperCase()+bonus.trait.slice(1)} roll.`;
 // SRD 2.0 pp. 80, 84: these change the named attribute until rest.
 if(restBonus)return `Gain +${restBonus.amount} ${restBonus.attribute[0].toUpperCase()+restBonus.attribute.slice(1)} until your next rest.`;
 if(coating)return `Add 1d${coating.sides} to the next damage roll with ${safeName(coating.name)}.`;
 if(gold)return `Transmute one ${safeName(gold.targetName)} into 1 handful of gold.`;
 const phrases=[];
 if(effects.hope)phrases.push(effects.hope.delta<0?`Spend ${-effects.hope.delta} Hope.`:`Gain ${effects.hope.delta} Hope.`);
 if(effects.stress)phrases.push(effects.stress.delta>0?`Mark ${effects.stress.delta} Stress.`:`Clear ${-effects.stress.delta} Stress.`);
 if(effects.hp)phrases.push(`Clear ${-effects.hp.delta} HP.`);
 if(effects.armor)phrases.push(`Clear ${-effects.armor.delta} Armor.`);
 return phrases.join(' ');
}

/** A GM adjudication creates an offer. Only the delivered owner control can
 * settle it. The existing kernel remains the AI tool surface. */
export function createNativeWeaponSwapOffers({client,sceneStore,actionStore,sourceAuthority,turnStore,knowledgeStore,authorities,repository,readGmRoleId,rng}){
 const audiences=createDiscordAudienceReader({client});
 const intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
 const read=(campaign,ref)=>knowledgeStore.proposal(campaign,ref);
 const record=(row,check,claim=false)=>knowledgeStore.propose(row,{check,claim});
 function owner(source){
  if(source.recipients.length!==1||source.recipients[0]!==source.principal)return null;
  const control=sourceAuthority.inspectControl(source);
  if(control.kind!=='pc'||control.role!=='owner')return null;
  const event=sourceAuthority.eventForReference(source.id);
  if(sceneStore.readers.readMessage(source.campaign,event.messageId)?.origin==='discord_component')return null;
  return control.actorId;
 }
 function options(pressure,check){
  return {...authorities,check,readCharacter:id=>repository.getCharacter(id),inspectEquipmentOpportunity(source){
   const scene=sceneStore.readers.readScene(source.campaign,source.scene);
   if(scene?.status!=='active'||!sourceAuthority.revalidate(source))throw Error('Current equipment scene required');
   return {pressure,revision:hash([scene,source.id,source.revision])};
  }};
 }
 function terms(source,actorId,change){
  return {campaignId:source.campaign,sceneId:source.scene,actorId,sourceRef:source.id,sourceRevision:source.revision,...change};
 }
 function project(row){
  return {receipt_ref:row.id,receipt_hash:hash(row),operation:consumableUse(row)?'consumable_use_offer':armorChange(row)?'armor_change_offer':row.recovery?'weapon_recovery_offer':row.input.equipItemId?'weapon_equip_offer':'weapon_swap_offer',status:'awaiting_owner',effects_committed:false,
   incoming:row.incoming,outgoing:row.outgoing,stress_cost:row.stressCost,...(row.consumableEffects?{resource_effects:row.consumableEffects}:{}),
   ...(row.consumableDraw?{effect_roll:row.consumableDraw}:{}),...(row.traitBonus?{next_trait_bonus:row.traitBonus}:{}),
   ...(row.restBonus?{rest_timed_bonus:row.restBonus}:{}),
   ...(row.weaponCoating?{next_weapon_damage:row.weaponCoating}:{}),...(row.gold?{gold_transmutation:{item:row.gold.targetName,handfuls:1}}:{})};
 }
 function inspect(source,ref){
  const row=read(source.campaign,ref);
  if(ref!==offerKey(source)||row?.kind!=='native_weapon_swap_offer'||row.input.actorId!==owner(source))throw Error('Exact private weapon swap offer required');
  return project(row);
 }
 function context(source){
  const actorId=owner(source),operations=[];
  if(!actorId)return {status:'available',effects_committed:false,operations};
  const data=authorities.readActorSnapshot(source.campaign,actorId)?.data,inventory=data?.inventory;
  if(!Array.isArray(inventory))return {status:'available',effects_committed:false,operations};
  const weapons=inventory.filter(item=>item?.weapon_slot==='primary'||item?.weapon_slot==='secondary');
  for(const incoming of weapons.filter(item=>item.equipped===false))for(const outgoing of weapons.filter(item=>item.equipped===true)){
   let plan;
   try{plan=actionStore.previewWeaponSwap(terms(source,actorId,{incomingItemId:incoming.id,outgoingItemId:outgoing.id}),options('calm',authorities.check));}catch{continue;}
   operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,
    action:{kind:operation,parameters:{incoming_item:incoming.id,outgoing_item:outgoing.id,pressure:null,declaration:null}},
    reason:`Only offer for an explicit current attempt to equip ${plan.terms.incoming.name} in place of ${plan.terms.outgoing.name}. Set pressure to calm or pressured from the established scene, and declaration to an exact quote of the owner's attempt. The owner must confirm.`});
  }
  for(const item of weapons.filter(item=>item.disposition?.kind==='thrown'))for(const equip of [false,true]){
   try{actionStore.previewWeaponSwap(terms(source,actorId,{itemId:item.id,equip}),options('calm',authorities.check));}catch{continue;}
   operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,
    action:{kind:recoveryOperation,parameters:{item:item.id,equip,pressure:null,declaration:null}},
    reason:`Only offer if the owner explicitly retrieves ${item.name}${equip?' and readies it':''} and current fiction puts it within reach with no roll required. Set pressure from the scene and declaration to an exact quote. The owner must confirm.`});
  }
  for(const item of weapons.filter(item=>item.equipped===false&&!item.disposition)){
   try{actionStore.previewWeaponSwap(terms(source,actorId,{equipItemId:item.id}),options('calm',authorities.check));}catch{continue;}
   operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,
    action:{kind:equipOperation,parameters:{item:item.id,pressure:null,declaration:null}},
    reason:`Only offer for an explicit current attempt to equip ${item.name} in an available active slot. Set pressure from the scene and declaration to an exact quote. The owner must confirm.`});
  }
  const armor=inventory.filter(item=>item?.category==='armor'&&item.equipped===false&&item.storage==='stowed');
  for(const item of [null,...armor]){
   let plan;
   try{plan=actionStore.previewWeaponSwap(terms(source,actorId,{armorItemId:item?.id??null}),options('calm',authorities.check));}catch{continue;}
   const change=item?`equip ${plan.terms.incoming.name} from accessible storage`:`unequip and stow ${plan.terms.outgoing.name}`;
   operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,
    action:{kind:armorOperation,parameters:{item:item?.id??null,pressure:null,declaration:null}},
    reason:`Only offer for an explicit current attempt to ${change}. Verify a moment of calm and established access to storage. Set pressure to calm and declaration to an exact quote. The owner must confirm.`});
  }
  const maxSpend=Math.min(data.resources?.hope??0,data.resources?.armor?.current??0);
  for(const item of inventory.filter(item=>item?.category==='consumable')){
   const coating=consumableDamageCoating(item.name);
   const transmute=transmutationConsumable(item.name);
   const targets=coating?inventory.filter(weapon=>weapon?.equipped===true&&weapon.damage_type===coating.damageType):
    transmute?inventory.filter(entry=>entry?.category==='mundane'):[null];
   for(const amount of consumableChoices(item.name,maxSpend))for(const target of targets){
    const selection=coating?{weaponItemId:target.id}:transmute?{targetItemId:target.id}:{};
    let plan;
    try{plan=actionStore.previewWeaponSwap(terms(source,actorId,{consumeItemId:item.id,amount,...selection}),options('calm',authorities.check));}catch{continue;}
    const parameters={item:item.id,amount,pressure:null,declaration:null};
    if(coating)parameters.weapon_item=target.id;
    if(transmute)parameters.target_item=target.id;
    operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,
     action:{kind:consumableOperation,parameters},
     reason:`Offer only if the owner explicitly uses ${item.name}${target?` on ${target.name}`:''}${amount===null?'':` and chooses to spend ${amount} Hope`}, and the fiction needs no action roll. ${consumableSummary(plan.terms.consumableEffects,plan.terms.consumableDraw,plan.terms.traitBonus,plan.terms.weaponCoating,plan.terms.gold,plan.terms.restBonus)} Quote their declaration, set pressure from the scene, and await confirmation.`});
   }
  }
  return {status:'available',effects_committed:false,operations};
 }
 function propose(source,input){
  const actorId=owner(source),p=input.action.parameters,recovery=input.action.kind===recoveryOperation,directEquip=input.action.kind===equipOperation,armor=input.action.kind===armorOperation,consume=input.action.kind===consumableOperation;
  const coat=consume&&p&&Object.hasOwn(p,'weapon_item');
  const transmute=consume&&p&&Object.hasOwn(p,'target_item');
  if(!actorId||actorId!==input.actor_ref||input.expected_revision!==source.revision||
   Object.keys(p??{}).sort().join(',')!==(coat?'amount,declaration,item,pressure,weapon_item':transmute?'amount,declaration,item,pressure,target_item':consume?'amount,declaration,item,pressure':recovery?'declaration,equip,item,pressure':directEquip||armor?'declaration,item,pressure':'declaration,incoming_item,outgoing_item,pressure')||
   recovery&&typeof p.equip!=='boolean'||
   !['calm','pressured'].includes(p.pressure)||typeof p.declaration!=='string'||!p.declaration.trim()||
   !source.text.includes(p.declaration)||source.text.indexOf(p.declaration)!==source.text.lastIndexOf(p.declaration))
   throw Error('Current declared owner weapon swap required');
  const change=consume?{consumeItemId:p.item,amount:p.amount,...(coat?{weaponItemId:p.weapon_item}:{}),...(transmute?{targetItemId:p.target_item}:{})}:armor?{armorItemId:p.item}:recovery?{itemId:p.item,equip:p.equip}:directEquip?{equipItemId:p.item}:{incomingItemId:p.incoming_item,outgoingItemId:p.outgoing_item};
  const request=terms(source,actorId,change);
  const o=options(p.pressure,authorities.check);
  const plan=actionStore.previewWeaponSwap(request,o);
  const row={id:offerKey(source),campaignId:source.campaign,kind:'native_weapon_swap_offer',input:request,pressure:p.pressure,
   termsHash:plan.termsHash,incoming:plan.terms.incoming?.name??null,outgoing:plan.terms.outgoing?.name??null,stressCost:plan.terms.stressCost,
   ...(recovery?{recovery:true}:{}),...(consume?{consumableEffects:plan.terms.consumableEffects}:{}),
   ...(plan.terms.consumableDraw?{consumableDraw:plan.terms.consumableDraw}:{}),...(plan.terms.traitBonus?{traitBonus:plan.terms.traitBonus}:{}),
   ...(plan.terms.restBonus?{restBonus:plan.terms.restBonus}:{}),
   ...(plan.terms.weaponCoating?{weaponCoating:plan.terms.weaponCoating}:{}),...(plan.terms.gold?{gold:plan.terms.gold}:{})};
  record(row,()=>{if(actionStore.previewWeaponSwap(request,o).termsHash!==row.termsHash)throw Error('Weapon swap offer changed');});
  return project(row);
 }
 function route(source){
  const channel=sceneStore.ownerPrivateChannel(source.campaign,source.scene,source.principal);
  if(!channel?.permissionsVerified)throw Error('Current private owner weapon swap channel required');
  return {guildId:source.campaign,channelId:channel.id,sceneId:source.scene,ownerUserId:source.principal,gmRoleId:readGmRoleId(source.campaign),mode:'private'};
 }
 async function channelFor(destination){
  const guild=await client.guilds.fetch({guild:destination.guildId,force:true});
  const channel=await guild.channels.fetch(destination.channelId,{force:true});
  if(guild.id!==destination.guildId||channel?.id!==destination.channelId||channel.guildId!==destination.guildId)throw Error('Exact weapon swap channel required');
  return channel;
 }
 function currentTerms(source,row){
  const check=()=>{authorities.check();if(!turnStore.isLatestTurn(source.campaign,source.id,source.scene)||!sourceAuthority.revalidate(source))throw Error('Weapon swap scene has moved on');};
  const o=options(row.pressure,check);
  let current;
  try{current=actionStore.previewWeaponSwap(row.input,o);}catch(cause){throw Error('Weapon swap terms are stale',{cause});}
  if(current.termsHash!==row.termsHash)throw Error('Weapon swap terms are stale');
  return o;
 }
 async function verify(destination,delivery,channel,signal){
  const message=await channel.messages.fetch({message:delivery.messageId,force:true});
  const visible=await audiences.read(destination,{signal});
  if(visible.fingerprint!==delivery.audienceFingerprint||!matchesDeliveredBotMessage(message,destination,delivery.messageId,client.user?.id)||
   hash(deathPromptPayload(message))!==delivery.payloadHash)throw Error('Exact delivered weapon swap control required');
 }
 async function publish(source,dependency,{signal}={}){
  const projection=inspect(source,dependency.receiptRef);
  if(projection.receipt_hash!==dependency.receiptHash)throw Error('Published weapon swap offer changed');
  const row=read(source.campaign,dependency.receiptRef),ref=row.id+':delivery';
  const proof=readDeliveredNarrative(turnStore,source.campaign,source.id);
  const destination=route(source),channel=await channelFor(destination);
  if(proof.delivery.mode!=='private'||proof.delivery.channelId!==destination.channelId||
   hash(proof.audience.recipients)!==hash([source.principal]))throw Error('Weapon swap narrative audience changed');
  const prior=read(source.campaign,ref+':response');
  if(prior){await verify(destination,prior,channel,signal);return prior;}
  const description=consumableUse(row)?`Use one ${safeName(row.incoming)}`:armorChange(row)
   ?row.incoming?`Equip ${safeName(row.incoming)}${row.outgoing?` and stow ${safeName(row.outgoing)}`:''}`:`Unequip and stow ${safeName(row.outgoing)}`
   :row.recovery?`Retrieve ${safeName(row.incoming)}${row.input.equip?' and equip it':''}`:row.input.equipItemId?`Equip ${safeName(row.incoming)}`:`Swap ${safeName(row.outgoing)} for ${safeName(row.incoming)}`;
  const payload={content:`${description}? ${row.consumableEffects?consumableSummary(row.consumableEffects,row.consumableDraw,row.traitBonus,row.weaponCoating,row.gold,row.restBonus):row.stressCost?'Mark 1 Stress.':'No Stress cost.'}`,
   components:[{type:1,components:[{type:2,style:1,label:consumableUse(row)?'Confirm use':armorChange(row)?'Confirm Armor change':row.recovery?'Confirm recovery':row.input.equipItemId?'Confirm equip':'Confirm swap',custom_id:weaponSwapControlPrefix+row.id.slice(weaponSwapReceiptPrefix.length)}]}]};
  const check=()=>{signal?.throwIfAborted();currentTerms(source,row);};
  const audience=await audiences.read(destination,{signal});
  const claim={id:ref,campaignId:source.campaign,offerHash:hash(row),audienceFingerprint:audience.fingerprint,
   channelId:destination.channelId,payloadHash:hash(deathPromptPayload(payload))};
  if((await audiences.read(destination,{signal})).fingerprint!==audience.fingerprint)throw Error('Weapon swap audience changed before send');
  if(!record(claim,check,true).created)return null;
  const sent=await channel.send({...payload,allowedMentions:{parse:[]},nonce:hash(ref).slice(0,24),enforceNonce:true});
  if(typeof sent?.id!=='string'||!sent.id)throw Error('Weapon swap message acknowledgement unavailable');
  const delivery={...claim,id:ref+':response',messageId:sent.id};
  record(delivery,authorities.check);
  await verify(destination,delivery,channel,signal);
  return delivery;
 }
 function bind({wasObserved,interactionReceipts,sceneQueue}){
  async function handle(event,{signal}={}){
   const suffix=/^vk2swap:([a-f0-9]{64})$/.exec(event.customId)?.[1];
   const c=event.guildId,ref=weaponSwapReceiptPrefix+suffix,row=suffix&&read(c,ref),delivery=row&&read(c,ref+':delivery:response');
   if(!wasObserved(event)||event.client!==client||event.isButton?.()!==true||event.user?.bot!==false||!row||!delivery||
    delivery.offerHash!==hash(row)||event.message?.id!==delivery.messageId||event.channelId!==delivery.channelId)throw Error('Observed weapon swap control required');
   const source=sourceAuthority.inspectReference(row.input.sourceRef,row.input.sourceRevision),destination=route(source);
   if(event.user.id!==source.principal||destination.channelId!==delivery.channelId||
    hash(deathPromptPayload(event.message))!==delivery.payloadHash)throw Error('Exact owner weapon swap required');
   const binding={id:event.id,campaignId:c,sceneId:source.scene,actorId:row.input.actorId,principal:source.principal,
    channelId:event.channelId,messageId:delivery.messageId,promptRef:row.id,tokenHash:hash(event.customId)};
   const check=()=>{signal?.throwIfAborted();if(!sourceAuthority.revalidate(source)||event.id!==binding.id||event.guildId!==binding.campaignId||
    event.channelId!==binding.channelId||event.user?.id!==binding.principal||event.message?.id!==binding.messageId||
    hash(event.customId)!==binding.tokenHash||hash(deathPromptPayload(event.message))!==delivery.payloadHash)throw Error('Weapon swap source or event changed');};
   if(!interactionReceipts.claim(binding,{check}).created)return;
   let stage='defer';
   try{
    await event.deferReply({flags:MessageFlags.Ephemeral});
    interactionReceipts.acknowledge(binding.id,'deferred',{check});
    stage='effects';
    await sceneQueue.enqueue(JSON.stringify([c,source.scene]),async()=>{
    const origin=sourceAuthority.eventForReference(source.id);
    await intake.ingest({...destination,messageId:origin.messageId,userId:source.principal,actorId:row.input.actorId},{signal});
    const channel=await channelFor(destination);
    await verify(destination,delivery,channel,signal);
    const o=currentTerms(source,row);
    const transactionCheck=()=>{o.check();check();};
    const decision={id:choiceKey(binding.id),campaignId:c,sceneId:source.scene,actorId:row.input.actorId,principal:source.principal,
     channelId:destination.channelId,purpose:'weapon_swap',decision:'accept',termsHash:row.termsHash,audienceFingerprint:delivery.audienceFingerprint,
     audienceGmRoleId:destination.gmRoleId};
    record(decision,transactionCheck);
    const choices=createComponentChoiceSources({sceneStore,sourceAuthority,audienceReader:audiences,
     decisionReader:{readNative:id=>id===binding.id?read(c,choiceKey(id)):null}});
    const confirmed=await choices.ingest(binding.id,{signal});
    await verify(destination,delivery,channel,signal);
    const receipt=actionStore.commitWeaponSwap(row.input,binding.id,{...o,rng,check:transactionCheck,readEquipmentChoice:id=>{
     if(id!==binding.id)return null;
     const evidence=choices.readDecision(confirmed.id);
     return {decision:evidence.decision,sourceRef:evidence.sourceRef,sourceRevision:evidence.sourceRevision,termsHash:evidence.termsHash};
    }});
    interactionReceipts.complete(binding.id,{id:receipt.id,hash:hash(receipt)},{check:authorities.check});
    stage='receipt';
    interactionReceipts.claimReply(binding.id,{check});
    try{
     const result=row.incoming?(row.recovery&&!row.input.equip?'Recovered':'Equipped'):'Stowed';
     const roll=receipt.consumable?.roll;
     const rollText=roll?` Rolled ${roll.total} (${roll.expression}, die ${roll.dice[0]}).`:'';
     const content=receipt.consumable?.gold
      ?`Used one ${safeName(row.incoming)}. Transmuted one ${safeName(receipt.consumable.gold.targetName)} and gained 1 handful of gold.`
      :receipt.consumable
      ?`Used one ${safeName(row.incoming)}.${rollText} ${consumableSummary(receipt.consumable.effects,undefined,receipt.consumable.traitBonus,receipt.consumable.coating,undefined,receipt.consumable.restBonus)} ${receipt.consumable.remaining} left in this stack.`
      :`${result} ${safeName(row.incoming??row.outgoing)}.${receipt.stressCost?' Marked 1 Stress.':''}`;
     await event.editReply({content,allowedMentions:{parse:[]}});
     interactionReceipts.finishReply(binding.id,'delivered',{check:authorities.check});
    }catch(error){interactionReceipts.finishReply(binding.id,'uncertain',{check:authorities.check});throw error;}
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
 const kinds=[operation,recoveryOperation,equipOperation,armorOperation,consumableOperation];
 return {authority:{describe:()=>kinds.map(kind=>({kind,version:'1'})),supports:kind=>kinds.includes(kind),context,propose,inspect},publish,bind};
}
