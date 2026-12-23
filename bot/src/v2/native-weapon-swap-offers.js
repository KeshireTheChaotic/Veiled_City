// Rule reference (native audit):
// SRD 2.0 pp. 55-69: equipment and weapons
// pp. 72-74: Armor
// pp. 80-84: consumables/gold
// p. 53: spending. Veiled City content/PLAYER/MODERN_EQUIPMENT.md.
import {createHash} from 'node:crypto';
import {escapeMarkdown,MessageFlags} from 'discord.js';
import {createComponentChoiceSources} from './component-choice-sources.js';
import {deathPromptPayload} from './death-prompts.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageReader,matchesDeliveredBotMessage} from './discord-message-reader.js';
import {readDeliveredNarrative} from './publication-memory.js';
import {inspectOwnerReceiptSource} from './rules/owner-receipt-source.js';
import {selectableOwnedItem} from './rules/owned-item-effects.js';
import {attachmentProfile} from './rules/equipment-attachment.js';
import {narrativeEquipmentProfile,mentionsEquipment} from './rules/narrative-equipment-use.js';
import {consumableChoices,consumableChoiceDescription,consumableDamageCoating,transmutationConsumable} from './rules/srd-consumable-effects.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const operation='equipment.offer_swap';
const recoveryOperation='equipment.offer_recovery';
const equipOperation='equipment.offer_equip';
const armorOperation='equipment.offer_armor';
const consumableOperation='equipment.offer_consume';
// Veiled City Modern Equipment: narrative item use shares the exact inventory offer and private owner confirmation.
const fieldUseOperation='equipment.offer_use';
const fieldUse=row=>Object.hasOwn(row.input,'useItemId');
// SRD pp. 80,82-83: disclose a printed Hope cost and self-permission
// before confirmation; historical use is not an automatic world result.
const fieldUseSummary=row=>row.fieldUse.endEffect?'End the exact active form and its modifiers; no additional dose is consumed.':(row.fieldUse.hopeCost?'Spend '+row.fieldUse.hopeCost+' Hope. ':'')+(row.fieldUse.stressCost?'Mark '+row.fieldUse.stressCost+' Stress. ':'')+row.fieldUse.effect+(row.fieldUse.fictionalDuration?' Printed duration: '+row.fieldUse.fictionalDuration.minutes+' fictional minutes.':'')+(row.fieldUse.scaledTrait?' '+row.fieldUse.attributeBonuses.map(v=>v.attribute+' '+(v.amount>0?'+':'')+v.amount).join(', ')+'.':'')+(row.fieldUse.featureRefresh?' Confirmation refreshes native rest-limited features without rest benefits.':row.fieldUse.until?' Confirmation records use and the printed self-permission; the GM adjudicates its application.':' The GM adjudicates the actual fictional result; confirmation only records use.');
// SRD pp. 75-84, 91: GM-established loot, purchase, sale, awards and services.
const exchangeOperation='equipment.offer_exchange';
// SRD pp. 75-76: private owner confirmation for exact item attachments.
const attachOperation='equipment.offer_attach';
// SRD p. 77: one exact owner selection for a carried item's printed effect.
const selectOperation='equipment.offer_item_selection';
const selectionUse=row=>Object.hasOwn(row.input,'selectItemId');
const selectionDescription=row=>'Choose '+safeName(row.itemSelection.choice.name)+' for '+safeName(row.itemSelection.item.name)+' (+1 Experience)';
const attachUse=row=>Object.hasOwn(row.input,'attachItemId');
const attachDescription=row=>'Attach '+safeName(row.attachment.name)+' to '+safeName(row.attachment.target.name)+' to grant '+row.attachment.feature;
const exchangeUse=row=>Object.hasOwn(row.input,'exchange');
const exchangeDescription=row=>{const {kind,quantity,handfuls,subject}=row.input.exchange,name=row.exchange.description;const amount=handfuls+' handful'+(handfuls===1?'':'s')+' of gold';
 // SRD p. 84: storage transfers are not purchases or rewards.
 // Veiled City Modern Equipment: exact accepted favor-token, no gold conversion.
 if(kind==='barter')return 'Exchange '+row.input.exchange.payment_quantity+' '+safeName(row.input.exchange.payment_name)+' for '+(name?quantity+' '+safeName(name):safeName(subject))+(name?' from '+safeName(subject):'');
 return kind==='store_item'?'Store '+quantity+' '+safeName(name)+' at '+safeName(subject):kind==='retrieve_item'?'Retrieve '+quantity+' '+safeName(name)+' from '+safeName(subject):kind==='deposit_gold'?'Store '+amount+' at '+safeName(subject):kind==='withdraw_gold'?'Retrieve '+amount+' from '+safeName(subject):kind==='purchase'?'Buy '+quantity+' '+safeName(name)+' for '+amount+' from '+safeName(subject):kind==='sale'?'Sell '+quantity+' '+safeName(name)+' for '+amount+' to '+safeName(subject):kind==='loot'?'Acquire '+quantity+' '+safeName(name)+' as loot from '+safeName(subject):kind==='award'?'Receive '+amount+' for '+safeName(subject):'Pay '+amount+' for '+safeName(subject);};
// SRD 2.0 p. 8: use the existing private owner choice for paid domain-card recall.
const recallOperation='equipment.offer_recall';
const recallUse=row=>Object.hasOwn(row.input,'recallCard');
// SRD 2.0 p. 72: the owner must choose whether to use the equipped waiver.
const waivedRecall=row=>row.input.recallWaiver==='armor';
const armorChange=row=>Object.hasOwn(row.input,'armorItemId');
const consumableUse=row=>Object.hasOwn(row.input,'consumeItemId');
export const weaponSwapReceiptPrefix='weapon-swap-offer:';
export const weaponSwapControlPrefix='vk2swap:';
const offerKey=source=>weaponSwapReceiptPrefix+hash([source.id,source.revision]);
const choiceKey=id=>'weapon-swap-choice:'+hash(id);
const safeName=name=>escapeMarkdown(name.replace(/\s+/g,' ').slice(0,100));

function consumableSummary(effects,draw,bonus,coating,gold,restBonus){
 // SRD p. 81: disclose every printed branch before the owner accepts.
 if(draw?.outcomes)return 'Roll '+draw.expression+': '+draw.outcomes.map(v=>v.faces.join('/')+' = '+(v.scar?'gain '+v.scar+' scar (losing the last Hope slot ends your journey)':'clear '+v.amount+' '+(v.clear==='hp'?'HP':'Stress'))).join('; ')+'.';
 if(draw?.gain==='hope')return `Clear all ${draw.clearAll.map(resource=>resource==='hp'?'HP':'Stress').join(' and ')}. Roll ${draw.expression} to gain Hope.`;
 if(draw)return `Roll ${draw.expression} to clear ${draw.clear==='hp'?'HP':'Stress'}.`;
 if(bonus)return `Gain +${bonus.amount} to your next ${bonus.trait[0].toUpperCase()+bonus.trait.slice(1)} roll.`;
 // SRD 2.0 pp. 80, 84: these change the named attribute until rest.
 // SRD p. 80: the potion grants a move, not a persistent sheet statistic.
 if(restBonus?.attribute==='downtime_moves')return 'Choose one additional downtime move at your next effective rest.';
 if(restBonus)return `Gain +${restBonus.amount} ${restBonus.attribute[0].toUpperCase()+restBonus.attribute.slice(1)} until your next rest.`;
 if(coating?.replacementDamageType)return 'Change '+safeName(coating.name)+' damage to '+coating.replacementDamageType+' until your next rest.';
 if(coating)return `Add 1d${coating.sides} to the next damage roll with ${safeName(coating.name)}.`;
 if(gold)return `Transmute one ${safeName(gold.targetName)} into 1 handful of gold.`;
 const phrases=[];
 // SRD pp. 53, 83: scar healing restores capacity, not current Hope.
 if(effects.hopeCap?.delta<0)phrases.push('Gain '+(-effects.hopeCap.delta)+' scar (Hope capacity '+effects.hopeCap.before+' to '+effects.hopeCap.after+').'+(effects.hopeCap.after===0?' Your journey ends.':''));
 else if(effects.hopeCap)phrases.push(effects.hopeCap.delta===0?'No crossed-out Hope slots to restore.':`Restore ${effects.hopeCap.delta} crossed-out Hope slot (capacity ${effects.hopeCap.before} to ${effects.hopeCap.after}).`);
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
  return {...authorities,check,readCharacter:authorities.readCharacter,readEquipmentScene:(c,s)=>sceneStore.readers.readScene(c,s),inspectEquipmentOpportunity(source){
   const scene=sceneStore.readers.readScene(source.campaign,source.scene);
   if(scene?.status!=='active'||!sourceAuthority.revalidate(source))throw Error('Current equipment scene required');
   return {pressure,revision:hash([scene,source.id,source.revision])};
  }};
 }
 function terms(source,actorId,change){
  return {campaignId:source.campaign,sceneId:source.scene,actorId,sourceRef:source.id,sourceRevision:source.revision,...change};
 }
 function project(row){
  return {receipt_ref:row.id,receipt_hash:hash(row),operation:fieldUse(row)?'equipment_use_offer':selectionUse(row)?'equipment_item_selection_offer':attachUse(row)?'equipment_attachment_offer':exchangeUse(row)?'inventory_exchange_offer':recallUse(row)?'domain_recall_offer':consumableUse(row)?'consumable_use_offer':armorChange(row)?'armor_change_offer':row.recovery?'weapon_recovery_offer':row.input.equipItemId?'weapon_equip_offer':'weapon_swap_offer',status:'awaiting_owner',effects_committed:false,
   incoming:row.incoming,outgoing:row.outgoing,stress_cost:row.stressCost,...(waivedRecall(row)?{uses_scene_recall_waiver:true}:{}),...(row.consumableEffects?{resource_effects:row.consumableEffects}:{}),...(fieldUse(row)?{field_use:row.fieldUse}:{}),...(selectionUse(row)?{item_selection:row.itemSelection}:{}),...(attachUse(row)?{attachment:row.attachment}:{}),...(exchangeUse(row)?{exchange:{...row.input.exchange,description:row.exchange.description,source:row.exchange.source}}:{}),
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
  // Offer only on explicit card recall. Limit to the owner-mentioned card(s)
  // rather than listing every possible pair on a large acquired-card roster.
  const cards=Array.isArray(data?.domain_cards)?data.domain_cards:[],active=cards.filter(c=>c?.active===true),text=source.text.toLowerCase();
  const named=c=>typeof c?.name==='string'&&c.name.trim()&&text.includes(c.name.toLowerCase());
  for(const card of cards.filter(c=>c?.active===false&&named(c))){
   const outgoing=[...(active.length<5?[null]:[]),...active.filter(named)];
   for(const vault of outgoing)for(const recallWaiver of [undefined,'armor']){
    let plan;
    const change={recallCard:card.name,vaultCard:vault?.name??null,...(recallWaiver?{recallWaiver}:{})};
    try{plan=actionStore.previewWeaponSwap(terms(source,actorId,change),options('calm',authorities.check));}catch{continue;}
    const cost=recallWaiver?'Use the equipped once-per-scene Recall Cost waiver only if the owner explicitly chooses it.':'The printed Recall Cost is '+plan.terms.stressCost+' Stress.';
    operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,action:{kind:recallOperation,parameters:{incoming_card:card.name,outgoing_card:vault?.name??null,pressure:null,declaration:null,...(recallWaiver?{recall_waiver:recallWaiver}:{})}},reason:'Only for an explicit owner decision to recall '+card.name+(vault?' and vault '+vault.name:'')+' outside a rest. '+cost+' Quote the owner declaration and await confirmation. Recalling a card does not activate its effect.'});
   }
  }
  if(!Array.isArray(inventory))return {status:'available',effects_committed:false,operations};
  // SRD p. 91: actual availability and price are GM adjudication, not player assertions.
  // Only the established GM exchange terms may be proposed, and the owner confirms them.
  // SRD pp. 75,80,91: actual acquisitions bind an existing independent finite lot.
  // The GM may establish a new quote in fiction first; never redeem a player assertion.
  let availableLots=[];
  if(authorities.readWorldSnapshot){let world;try{world=authorities.readWorldSnapshot(source.campaign,source.scene);}catch{/* An unavailable world source cannot authorize an acquisition; unrelated controls remain usable. */}if(world?.complete&&Array.isArray(world.records))availableLots=world.records.flatMap(r=>{
    const lot=r.attributes?.exchange_lot;if(r.status!=='active'||!lot||lot.actor_ref!==null&&lot.actor_ref!==actorId)return [];
    try{const detail=actionStore.previewExchangeLot({campaignId:source.campaign,sceneId:source.scene,actorId,worldLotRef:r.id,exchange:{kind:lot.kind,item:lot.item,quantity:lot.quantity,handfuls:lot.handfuls,subject:lot.subject,...(lot.kind==='barter'?{payment_name:lot.payment_name,payment_quantity:lot.payment_quantity}:{})}},()=>world);return [{ref:r.id,kind:lot.kind,item:lot.item,quantity:lot.quantity,handfuls:lot.handfuls,subject:lot.subject,...(lot.kind==='barter'?{payment_name:lot.payment_name,payment_quantity:lot.payment_quantity}:{}),remaining:lot.claims-detail.used}];}catch{return [];}
   });}
  if(authorities.gmSourceAuthority)operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,action:{kind:exchangeOperation,parameters:{kind:null,item:null,quantity:null,handfuls:null,subject:null,lot_ref:null,pressure:null,declaration:null}},reason:'Only for an actual, independently established fictional transaction or earned reward and explicit owner attempt to accept it. Never treat a player claim as world truth. Set kind to purchase, sale, loot, award, service, barter, deposit_gold, withdraw_gold, store_item, or retrieve_item. Purchase, loot, award and barter require lot_ref from the current independently authored finite offers and exact matching terms; use null for other exchanges. The GM must adjudicate actual access and owner intent, never disclose hidden stock merely because it appears in private adjudication context. If no matching lot exists, establish the actual quote or earned reward in narration first and propose an ordinary observation candidate for independent world authoring; do not settle it yet. For item storage use the exact owned or stored item ID, quantity, handfuls:0, and an established accessible location in subject. Gold storage (SRD p.84) requires a GM-established accessible location; use the same exact location name in subject, item:null, quantity:0, and a positive handfuls amount. Never invent a stored balance. Use the exact printed SRD/Veiled City item name for purchase or loot; use the exact owned item ID for sale. For award, service, or gold storage set item:null and quantity:0. Barter uses handfuls:0 and the exact agreed payment_name, payment_quantity and owned payment_item ID (copy the inventory entry id verbatim, never its display name); item:null and quantity:0 only for a service. Do not invent a gold conversion for Glass Market Scrip. Loot, barter and item storage have handfuls:0; purchase, sale, award, paid service and gold storage use the actual agreed positive whole number of handfuls of gold; do not invent a fixed price or reward. Specify the actual seller, reward, or service in subject. Set pressure explicitly to calm or pressured according to the established situation (calm for an ordinary unhurried transaction); null is not executable. Armor must have established accessible storage; never equip acquired gear automatically. Quote the owner declaration exactly, and await private confirmation. Do not award the same fictional reward again. Current private GM availability (do not disclose unless entitled): '+JSON.stringify(availableLots)+'. Current private carried payment candidates (SRD p.91, Veiled City Modern Equipment barter): '+JSON.stringify(inventory.filter(v=>v?.id&&v.active!==false&&v.equipped!==true&&!v.storage&&!v.disposition&&availableLots.some(l=>l.kind==='barter'&&l.payment_name===v.name&&l.payment_quantity<=(v.quantity??1))).map(v=>({id:v.id,name:v.name,quantity:v.quantity??1})))+'. For an explicit accepted matching barter, use these exact IDs and terms directly in action_propose without another inventory lookup; native settlement still validates the payment. Current private stored items: '+JSON.stringify((actionStore.projectStoredItems?.(source.campaign,actorId,source.principal)??[]).map(v=>({location:v.location,id:v.item.id,name:v.item.name,quantity:v.item.quantity??1})))+'. Current private stored gold: '+JSON.stringify(actionStore.projectStoredGold?.(source.campaign,actorId,source.principal)??[])+'.'});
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
  for(const item of [null,...armor])for(const vaultCard of [undefined,...active.filter(named).map(c=>c.name)]){
   let plan;
   try{plan=actionStore.previewWeaponSwap(terms(source,actorId,{armorItemId:item?.id??null,...(vaultCard?{vaultCard}:{})}),options('calm',authorities.check));}catch{continue;}
   const change=item?`equip ${plan.terms.incoming.name} from accessible storage`:`unequip and stow ${plan.terms.outgoing.name}`;
   operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,
    action:{kind:armorOperation,parameters:{item:item?.id??null,pressure:null,declaration:null,...(vaultCard?{vault_card:vaultCard}:{})}},
    reason:`Only offer for an explicit current attempt to ${change}${vaultCard?' and vault '+vaultCard:''}. Verify a moment of calm and established access to storage. Set pressure to calm and declaration to an exact quote. The owner must confirm.`});
  }
  // SRD pp. 75-76: only source-qualified owned attachment/target pairs.
  for(const item of inventory.filter(v=>v?.category==='item'&&attachmentProfile(v.name)&&named(v)))for(const target of inventory.filter(v=>v?.weapon_slot||v?.category==='armor')){
   let plan;try{plan=actionStore.previewWeaponSwap(terms(source,actorId,{attachItemId:item.id,targetItemId:target.id}),options('calm',authorities.check));}catch{continue;}
   operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,action:{kind:attachOperation,parameters:{item:item.id,target_item:target.id,pressure:null,declaration:null}},reason:'Only if the owner explicitly attaches '+item.name+' to '+target.name+' and the fiction permits access and attachment without a roll. Grants '+plan.terms.attachment.feature+'. Quote the owner declaration and await confirmation.'});
  }
  // SRD p. 77: the owner, not the GM, selects the relevant owned Experience.
  for(const item of inventory.filter(v=>v?.category==='item'&&selectableOwnedItem(v.name)&&named(v)))for(const experience of data.experiences??[]){
   let plan;try{plan=actionStore.previewWeaponSwap(terms(source,actorId,{selectItemId:item.id,selection:experience.name}),options('calm',authorities.check));}catch{continue;}
   operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,action:{kind:selectOperation,parameters:{item:item.id,selection:experience.name,pressure:null,declaration:null}},reason:'Only if the owner explicitly chooses '+experience.name+' for '+item.name+'. The printed effect adds +1 to that Experience; quote the exact declaration and await confirmation.'});
  }
  // Only source-named gear; ordinary narrative effects remain GM-adjudicated.
  if(authorities.gmSourceAuthority)for(const item of inventory.filter(v=>narrativeEquipmentProfile(v?.name)&&mentionsEquipment(source.text,v.name))){
   const ga=authorities.gmSourceAuthority,gm=ga.authenticate(ga.issueWorldFrame({campaignId:source.campaign,sceneId:source.scene}));
   let plan;try{plan=actionStore.previewWeaponSwap(terms(source,actorId,{useItemId:item.id,declaration:source.text,gmSourceRef:gm.id,gmSourceRevision:gm.revision}),options('calm',authorities.check));}catch{continue;}
   operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,action:{kind:fieldUseOperation,parameters:{item:item.id,pressure:null,declaration:null}},reason:'Only for an explicit owner attempt to use '+item.name+' when the established fiction needs no roll. '+fieldUseSummary(plan.terms)+' Verify applicable fictional prerequisites; do not assume a target, hidden fact, effect or successful discovery. Quote the owner declaration and await confirmation.'});
  }
  const maxSpend=Math.min(data.resources?.hope??0,data.resources?.armor?.current??0);
  for(const item of inventory.filter(item=>item?.category==='consumable')){
   const coating=consumableDamageCoating(item.name);
   const transmute=transmutationConsumable(item.name);
   const targets=coating?inventory.filter(weapon=>weapon?.equipped===true&&weapon.damage_type):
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
     reason:`Offer only if the owner explicitly uses ${item.name}${target?` on ${target.name}`:''}${consumableChoiceDescription(item.name,amount)}, and the fiction needs no action roll. ${consumableSummary(plan.terms.consumableEffects,plan.terms.consumableDraw,plan.terms.traitBonus,plan.terms.weaponCoating,plan.terms.gold,plan.terms.restBonus)} Quote their declaration, set pressure from the scene, and await confirmation.`});
   }
  }
  const scene=sceneStore.readers.readScene(source.campaign,source.scene);
  const equipmentUses=actionStore.readEquipmentUseHistory?.(source.campaign,actorId,source.scene,source.principal,scene?.status==='active'?scene.authorityRevision??scene.revision:null)??[];
  // SRD p. 81: the same owner confirmation surface supports ending
  // an active form, including a form whose consumed item no longer exists.
  if(authorities.gmSourceAuthority)for(const use of equipmentUses.filter(v=>v.status==='active_fictional_permission'&&narrativeEquipmentProfile(v.name)?.ownerDismissible)){
   operations.push({source_ref:source.id,expected_revision:source.revision,actor_ref:actorId,action:{kind:fieldUseOperation,parameters:{item:use.receipt_ref,pressure:null,declaration:null}},reason:'Only for an explicit owner choice to drop the active form from '+use.name+'. Select the exact active receipt; do not consume another item or end it on the GM\'s behalf. Quote the declaration and await confirmation.'});
  }
  // Veiled City Modern Equipment: rest-time memory belongs only to its owner.
  const applications=actionStore.readFieldApplications?.(source.campaign,actorId,source.principal,source.scene,scene?.authorityRevision??scene?.revision,turnStore)??[];
  applications.push(...(actionStore.readOwnerEnvironmentalPlacements?.(source.campaign,actorId,source.principal,turnStore)??[]));
  for(const application of applications){const use=equipmentUses.find(v=>v.receipt_ref===application.receipt_ref);if(use)use.application=application;else if(equipmentUses.length<16)equipmentUses.push(application);}
  // SRD p. 84: a level-up mask is a durable fictional appearance,
  // not an inventory item or a temporary permission. Keep it visible
  // in the owner's existing equipment context even after later rests.
  if(data.permanent_face?.name==='Mask of the Echoed Self'&&data.permanent_face.page===84){
   if(equipmentUses.length>=16){const historical=equipmentUses.findLastIndex(v=>['use_recorded_not_current_effect','historical_application','application_ended'].includes(v.status));if(historical>=0)equipmentUses.splice(historical,1);else throw Error('Owner equipment context requires curation');}
   equipmentUses.push({name:data.permanent_face.name,status:'permanent_fictional_effect',effect:'The mask is your permanent face. The selected trait values are already committed to your sheet.'});
  }
  const retained=actionStore.readRetainedConversations?.(source.campaign,actorId,source.principal,turnStore)??[];
  if(retained.length+equipmentUses.length>16)throw Error('Owner equipment context requires curation');
  equipmentUses.push(...retained.map(v=>({name:v.name,status:v.status==='retained'?'retained_conversation':v.status==='capturing'?'conversation_capture_in_progress':v.status==='requires_reconciliation'?'conversation_capture_unresolved':'awaiting_next_conversation',until:'long_rest',receipt_ref:v.ref,...(v.status==='retained'?{transcript:v.transcript}:{})})));
  // SRD pp. 75-84; MODERN_EQUIPMENT.md field gear: the owner's carried
  // source-profiled items and their printed effect (NC1 fiction_permission
  // descriptors included), so the GM can interpret an indirect or unusual
  // use by exact instance. Read-only; listing grants no effect or consent.
  const owned=inventory.filter(v=>typeof v?.id==='string'&&v.id&&!v.storage&&!v.disposition&&v.active!==false&&(v.quantity??1)>=1&&inventory.filter(o=>o?.id===v.id).length===1).flatMap(v=>{
   let profile=null;try{profile=narrativeEquipmentProfile(v.name);}catch{}
   if(!profile||profile.category!==v.category||typeof profile.effect!=='string')return [];
   return [{item_ref:v.id,name:v.name,source:profile.page?'SRD 2.0 p. '+profile.page:profile.house,printed:profile.effect,...(authorities.gmSourceAuthority?{field_use_action:{kind:fieldUseOperation,parameters:{item:v.id,pressure:null,declaration:null}}}:{})}];
  });
  const ownedItems=owned.length?{owned_items:{complete:owned.length<=32,items:owned.slice(0,32)}}:{};
  return {status:'available',effects_committed:false,operations,...ownedItems,...(equipmentUses.length?{equipment_uses:equipmentUses}:{})};
 }
 function propose(source,input){
  const actorId=owner(source),p=input.action.parameters,recovery=input.action.kind===recoveryOperation,directEquip=input.action.kind===equipOperation,armor=input.action.kind===armorOperation,consume=input.action.kind===consumableOperation,recall=input.action.kind===recallOperation,exchange=input.action.kind===exchangeOperation,attach=input.action.kind===attachOperation,selectItem=input.action.kind===selectOperation,use=input.action.kind===fieldUseOperation;
  const coat=consume&&p&&Object.hasOwn(p,'weapon_item');
  const transmute=consume&&p&&Object.hasOwn(p,'target_item');
  const recallWaiver=recall&&p?.recall_waiver==='armor';
  if(!actorId||actorId!==input.actor_ref||input.expected_revision!==source.revision||
   Object.keys(p??{}).sort().join(',')!==(selectItem?'declaration,item,pressure,selection':attach?'declaration,item,pressure,target_item':exchange?(p.kind==='barter'?'declaration,handfuls,item,kind,lot_ref,payment_item,payment_name,payment_quantity,pressure,quantity,subject':Object.hasOwn(p,'lot_ref')?'declaration,handfuls,item,kind,lot_ref,pressure,quantity,subject':'declaration,handfuls,item,kind,pressure,quantity,subject'):coat?'amount,declaration,item,pressure,weapon_item':transmute?'amount,declaration,item,pressure,target_item':consume?'amount,declaration,item,pressure':recovery?'declaration,equip,item,pressure':armor&&Object.hasOwn(p,'vault_card')?'declaration,item,pressure,vault_card':directEquip||armor||use?'declaration,item,pressure':recallWaiver?'declaration,incoming_card,outgoing_card,pressure,recall_waiver':recall?'declaration,incoming_card,outgoing_card,pressure':'declaration,incoming_item,outgoing_item,pressure')||
   recovery&&typeof p.equip!=='boolean'||
   !['calm','pressured'].includes(p.pressure)||typeof p.declaration!=='string'||!p.declaration.trim()||
   !source.text.includes(p.declaration)||source.text.indexOf(p.declaration)!==source.text.lastIndexOf(p.declaration))
   throw Error('Current declared owner weapon swap required');
  let gmTerms;
  if(exchange||use){const ga=authorities.gmSourceAuthority,gm=ga.authenticate(ga.issueWorldFrame({campaignId:source.campaign,sceneId:source.scene}));gmTerms={gmSourceRef:gm.id,gmSourceRevision:gm.revision};}
  const change=use?{...gmTerms,useItemId:p.item,declaration:p.declaration}:selectItem?{selectItemId:p.item,selection:p.selection}:attach?{attachItemId:p.item,targetItemId:p.target_item}:exchange?{...gmTerms,...(p.lot_ref==null?{}:{worldLotRef:p.lot_ref}),exchange:{kind:p.kind,item:p.item,quantity:p.quantity,handfuls:p.handfuls,subject:p.subject,...(p.kind==='barter'?{payment_item:p.payment_item,payment_name:p.payment_name,payment_quantity:p.payment_quantity}:{})}}:recall?{recallCard:p.incoming_card,vaultCard:p.outgoing_card,...(recallWaiver?{recallWaiver:'armor'}:{})}:consume?{consumeItemId:p.item,amount:p.amount,...(coat?{weaponItemId:p.weapon_item}:{}),...(transmute?{targetItemId:p.target_item}:{})}:armor?{armorItemId:p.item,...(Object.hasOwn(p,'vault_card')?{vaultCard:p.vault_card}:{})}:recovery?{itemId:p.item,equip:p.equip}:directEquip?{equipItemId:p.item}:{incomingItemId:p.incoming_item,outgoingItemId:p.outgoing_item};
  const request=terms(source,actorId,change);
  const o=options(p.pressure,authorities.check);
  const plan=actionStore.previewWeaponSwap(request,o);
  const row={id:offerKey(source),campaignId:source.campaign,kind:'native_weapon_swap_offer',input:request,pressure:p.pressure,
   termsHash:plan.termsHash,incoming:plan.terms.incoming?.name??null,outgoing:plan.terms.outgoing?.name??null,stressCost:plan.terms.stressCost,
   ...(recovery?{recovery:true}:{}),...(use?{fieldUse:plan.terms.fieldUse}:{}),...(selectItem?{itemSelection:plan.terms.itemSelection}:{}),...(attach?{attachment:plan.terms.attachment}:{}),...(exchange?{exchange:plan.terms.exchange}:{}),...(consume?{consumableEffects:plan.terms.consumableEffects}:{}),
   ...(plan.terms.armorCapacity||plan.terms.exchange?.armorCapacity?{armorCapacity:plan.terms.armorCapacity??plan.terms.exchange.armorCapacity}:{}),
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
  const description=fieldUse(row)?(row.fieldUse.endEffect?'Drop form from ':'Use '+(row.fieldUse.consume?'one ':''))+safeName(row.incoming):selectionUse(row)?selectionDescription(row):attachUse(row)?attachDescription(row):exchangeUse(row)?exchangeDescription(row):recallUse(row)?'Recall '+safeName(row.incoming)+(row.outgoing?' and vault '+safeName(row.outgoing):''):consumableUse(row)?`Use one ${safeName(row.incoming)}`:armorChange(row)
   ?row.incoming?`Equip ${safeName(row.incoming)}${row.outgoing?` and stow ${safeName(row.outgoing)}`:''}${row.input.vaultCard?' and vault '+safeName(row.input.vaultCard):''}`:`Unequip and stow ${safeName(row.outgoing)}`
   :row.recovery?`Retrieve ${safeName(row.incoming)}${row.input.equip?' and equip it':''}`:row.input.equipItemId?`Equip ${safeName(row.incoming)}`:`Swap ${safeName(row.outgoing)} for ${safeName(row.incoming)}`;
  const payload={content:`${description}? ${fieldUse(row)?fieldUseSummary(row):selectionUse(row)?'Confirm the exact selected Experience.':attachUse(row)?'Confirm the exact attachment.':exchangeUse(row)?'Confirm the exact exchange.':row.consumableEffects?consumableSummary(row.consumableEffects,row.consumableDraw,row.traitBonus,row.weaponCoating,row.gold,row.restBonus):waivedRecall(row)?'Use your equipped Armor’s once-per-scene Recall Cost waiver. No Stress cost.':row.stressCost?'Mark '+row.stressCost+' Stress.':'No Stress cost.'}`,
   components:[{type:1,components:[{type:2,style:1,label:fieldUse(row)?row.fieldUse.endEffect?'Confirm drop form':'Confirm use':selectionUse(row)?'Confirm selection':attachUse(row)?'Confirm attachment':exchangeUse(row)?'Confirm exchange':recallUse(row)?'Confirm recall':consumableUse(row)?'Confirm use':armorChange(row)?'Confirm Armor change':row.recovery?'Confirm recovery':row.input.equipItemId?'Confirm equip':'Confirm swap',custom_id:weaponSwapControlPrefix+row.id.slice(weaponSwapReceiptPrefix.length)}]}]};
  // SRD pp. 72-73: disclose actual slot capacity changes before owner consent.
  if(row.armorCapacity){const {before,after}=row.armorCapacity;payload.content+=' Armor Slots (marked/max): '+before.current+'/'+before.max+' to '+after.current+'/'+after.max+'.';}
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
   // SRD pp. 53,81: a duplicate terminal-use interaction is receipt-only.
   // Never try to re-authorize the original action for a dead character.
   const previous=interactionReceipts.read(event.id);
   if(previous?.processing==='committed'){
    const b=previous.binding;
    if(b.campaignId!==c||b.actorId!==row.input.actorId||b.promptRef!==row.id||b.sceneId!==row.input.sceneId||b.channelId!==event.channelId||b.messageId!==event.message.id||b.principal!==event.user.id||b.tokenHash!==hash(event.customId)||hash(deathPromptPayload(event.message))!==delivery.payloadHash||previous.bindingHash!==hash(b))throw Error('Exact committed equipment interaction required');
    inspectOwnerReceiptSource(sourceAuthority,row.input,{campaignId:c,sceneId:b.sceneId,actorId:b.actorId,ownerUserId:b.principal},{privateAudience:true});
    return;
   }
   const source=sourceAuthority.inspectReference(row.input.sourceRef,row.input.sourceRevision),destination=route(source);
   if(event.user.id!==source.principal||destination.channelId!==delivery.channelId||
    hash(deathPromptPayload(event.message))!==delivery.payloadHash)throw Error('Exact owner weapon swap required');
   const binding={id:event.id,campaignId:c,sceneId:source.scene,actorId:row.input.actorId,principal:source.principal,
    channelId:event.channelId,messageId:delivery.messageId,promptRef:row.id,tokenHash:hash(event.customId)};
   const observed=()=>{signal?.throwIfAborted();authorities.check();if(event.id!==binding.id||event.guildId!==binding.campaignId||
    event.channelId!==binding.channelId||event.user?.id!==binding.principal||event.message?.id!==binding.messageId||
    hash(event.customId)!==binding.tokenHash||hash(deathPromptPayload(event.message))!==delivery.payloadHash)throw Error('Weapon swap event changed');};
   const check=()=>{observed();if(!sourceAuthority.revalidate(source))throw Error('Weapon swap source changed');};
   const checkReceipt=scope=>{observed();if(scope.campaignId!==c||scope.sceneId!==binding.sceneId||scope.actorId!==binding.actorId||scope.ownerUserId!==binding.principal||!turnStore.isLatestTurn(c,source.id,source.scene))throw Error('Exact terminal equipment interaction scope required');inspectOwnerReceiptSource(sourceAuthority,row.input,scope,{privateAudience:true});};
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
    const receipt=actionStore.commitWeaponSwap(row.input,binding.id,{...o,rng,check:transactionCheck,checkReceipt,readEquipmentChoice:id=>{
     if(id!==binding.id)return null;
     const evidence=choices.readDecision(confirmed.id);
     return {decision:evidence.decision,sourceRef:evidence.sourceRef,sourceRevision:evidence.sourceRevision,termsHash:evidence.termsHash};
    }});
    interactionReceipts.complete(binding.id,{id:receipt.id,hash:hash(receipt)},{check:authorities.check});
    stage='receipt';
    interactionReceipts.claimReply(binding.id,{check:receipt.consumable?.journeyEnded?()=>checkReceipt({campaignId:c,sceneId:binding.sceneId,actorId:binding.actorId,ownerUserId:binding.principal}):check});
    try{
     const result=row.incoming?(row.recovery&&!row.input.equip?'Recovered':'Equipped'):'Stowed';
     const roll=receipt.consumable?.roll;
     const rollText=roll?` Rolled ${roll.total} (${roll.expression}, die ${roll.dice[0]}).`:'';
     const content=fieldUse(row)?(row.fieldUse.endEffect?'Form ended: ':'Use recorded: ')+safeName(row.incoming)+'. '+(row.fieldUse.consume?receipt.fieldUse.remaining+' left in this stack. ':'')+fieldUseSummary(receipt):selectionUse(row)?selectionDescription(row)+'. Selection recorded.':attachUse(row)?attachDescription(row)+'. Attachment recorded.':exchangeUse(row)?'Exchange completed: '+exchangeDescription(row)+'.':recallUse(row)?'Recalled '+safeName(row.incoming)+(row.outgoing?'; vaulted '+safeName(row.outgoing):'')+'.'+(receipt.stressCost?' Marked '+receipt.stressCost+' Stress.':''):receipt.consumable?.gold
      ?`Used one ${safeName(row.incoming)}. Transmuted one ${safeName(receipt.consumable.gold.targetName)} and gained 1 handful of gold.`
      :receipt.consumable
      ?`Used one ${safeName(row.incoming)}.${rollText} ${consumableSummary(receipt.consumable.effects,undefined,receipt.consumable.traitBonus,receipt.consumable.coating,undefined,receipt.consumable.restBonus)} ${receipt.consumable.remaining} left in this stack.`
      :`${result} ${safeName(row.incoming??row.outgoing)}.${armorChange(row)&&row.input.vaultCard?' Vaulted '+safeName(row.input.vaultCard)+'.':''}${receipt.stressCost?' Marked 1 Stress.':''}`;
     const capacity=receipt.armorCapacity??receipt.consumable?.armorCapacity??receipt.exchange?.armorCapacity;
     await event.editReply({content:content+(capacity?' Armor Slots (marked/max): '+capacity.after.current+'/'+capacity.after.max+'.':''),allowedMentions:{parse:[]}});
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
 const kinds=[operation,recoveryOperation,equipOperation,armorOperation,consumableOperation,recallOperation,exchangeOperation,attachOperation,selectOperation,fieldUseOperation];
 return {authority:{describe:()=>kinds.map(kind=>({kind,version:'1'})),supports:kind=>kinds.includes(kind),context,propose,inspect},publish,bind};
}
