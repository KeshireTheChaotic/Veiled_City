// Rule reference (native audit):
// SRD 2.0 pp. 55-69: equipment and weapons
// pp. 72-74: Armor
// pp. 80-84: consumables/gold
// p. 53: spending. Veiled City content/PLAYER/MODERN_EQUIPMENT.md.
import {planRestRecipes,isRestInventoryChoice} from './rest-item-recipes.js';
import {createHash} from 'node:crypto';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
import {nativeResourcePlan} from './native-resource-plan.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {inspectOwnerReceiptSource} from './owner-receipt-source.js';
import {compileWeaponThrow,sheetWeapons,acquiredWeaponEquipQualified} from './pc-attack.js';
import {weaponStaticAttributes,weaponArmorSlotChange} from './weapon-static-attributes.js';
import {armorProfile,armorStats,projectArmorDefense,armorRecallWaiver,domainLoadoutCapacity,equippedBaseArmorScore,dynamicArmorProfile,dynamicArmorSlotChange} from './srd-armor-profiles.js';
import {planConsumable} from './srd-consumable-effects.js';
import {inventoryExchangeCatalog} from './inventory-catalog.js';
import {narrativeEquipmentProfile,planNarrativeEquipmentUse,equipmentAttributeBonuses} from './narrative-equipment-use.js';
import {consumableAttribute} from './trait-consumable-bonuses.js';
import {createRestHistory} from './rest-history.js';
import {createEnvironmentalEquipment} from './environmental-equipment.js';
import {createFieldApplicationHistory,fieldApplicationDuration} from './field-application-history.js';
import {createRestConversationRetention} from './rest-conversation-retention.js';
import {latestEquipmentExpiryEvents} from './equipment-expiry-events.js';
import {latestHpClearTrigger,pendingHpClearBonuses,planHpClearRider,recordHpClearRider} from './equipment-recovery-trigger.js';
import {pendingExperienceWaivers} from './equipment-trigger-history.js';
import {latestSuccessfulAttackTrigger,latestCriticalConversion} from './equipment-attack-trigger.js';
import {d} from './dice.js';
import {planGoldChange,goldStorageKind,planStoredGold} from './gold-wallet.js';
import {planInventoryExchange} from './inventory-exchange.js';
import {createExchangeProvenance} from './exchange-provenance.js';
import {createInventoryStorage,itemStorageKind,planInventoryStorage,resolveStorageLocation,assertStorageImportReconciled} from './inventory-storage.js';
import {readReviewedStorage} from './storage-baseline.js';
import {createLimitedEquipmentUse} from './limited-equipment-use.js';
import {planEquipmentAttachment} from './equipment-attachment.js';
import {ownedItemAttributeDeltas,traitRelic,ownedItemExperienceDeltas,applyOwnedItemExperienceDeltas,planOwnedItemSelection} from './owned-item-effects.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===keys;
const headKey=actorId=>'weapon-inventory:'+hash(actorId);
const swapKey=choiceRef=>'weapon-swap:'+hash(choiceRef);
const throwKey=requestRef=>'weapon-throw:'+hash(requestRef);
const itemDrawKey=(actorId,itemId)=>'equipment-draw-hold:'+hash([actorId,itemId]);
const recallTerms=input=>exact(input,'actorId,campaignId,recallCard,sceneId,sourceRef,sourceRevision,vaultCard')||
 exact(input,'actorId,campaignId,recallCard,recallWaiver,sceneId,sourceRef,sourceRevision,vaultCard')&&input.recallWaiver==='armor';
const recoveryTerms=input=>exact(input,'actorId,campaignId,equip,itemId,sceneId,sourceRef,sourceRevision')&&typeof input.equip==='boolean';
const equipTerms=input=>exact(input,'actorId,campaignId,equipItemId,sceneId,sourceRef,sourceRevision');
const armorTerms=input=>exact(input,'actorId,armorItemId,campaignId,sceneId,sourceRef,sourceRevision')||exact(input,'actorId,armorItemId,campaignId,sceneId,sourceRef,sourceRevision,vaultCard');
const consumableTerms=input=>(exact(input,'actorId,amount,campaignId,consumeItemId,sceneId,sourceRef,sourceRevision')||
 exact(input,'actorId,amount,campaignId,consumeItemId,sceneId,sourceRef,sourceRevision,weaponItemId')||
 exact(input,'actorId,amount,campaignId,consumeItemId,sceneId,sourceRef,sourceRevision,targetItemId'))&&
 (input.amount===null||Number.isSafeInteger(input.amount));
// SRD pp. 55, 75-84, 91: exact GM-approved exchange uses the existing owner inventory transaction.
// Veiled City Modern Equipment: source-bound use, not arbitrary world-state mutation.
const fieldUseTerms=input=>exact(input,'actorId,campaignId,declaration,gmSourceRef,gmSourceRevision,sceneId,sourceRef,sourceRevision,useItemId');
const exchangeTerms=input=>exact(input,'actorId,campaignId,exchange,gmSourceRef,gmSourceRevision,sceneId,sourceRef,sourceRevision')||exact(input,'actorId,campaignId,exchange,gmSourceRef,gmSourceRevision,sceneId,sourceRef,sourceRevision,worldLotRef');
// SRD pp. 75-76: permanent attachments use the existing inventory receipt.
// SRD p. 77: select one printed effect of a carried item through the inventory transaction.
const itemSelectionTerms=input=>exact(input,'actorId,campaignId,sceneId,selectItemId,selection,sourceRef,sourceRevision');
const attachmentTerms=input=>exact(input,'actorId,attachItemId,campaignId,sceneId,sourceRef,sourceRevision,targetItemId');
const exchangeKey=input=>'inventory-exchange-source:'+hash([input.actorId,input.sourceRef,input.sourceRevision]);
const weaponSlots=['primary','secondary'];
const isWeapon=item=>item&&weaponSlots.includes(item.weapon_slot)&&id(item.id)&&
 typeof item.equipped==='boolean'&&typeof item.name==='string'&&item.name.trim()&&
 [1,2].includes(item.hands)&&[1,2,3,4].includes(item.tier)&&item.active!==false&&
 sheetWeapons({inventory:[{...item,equipped:true}]}).some(weapon=>weapon.itemHash);

/** Typed native effects on owned equipment and existing native PC pools. */
export function createWeaponInventory({db,tx,readPcLife,standingFullHpReady=()=>false,ownerBusy,traitConsumables,weaponCoatings,goldWallet,domainLoadout}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const read=(c,key)=>{const row=select.get(c,key);return row?JSON.parse(row.data):null;};
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const setHead=db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)');
 const itemStorage=createInventoryStorage(db),exchangeProvenance=createExchangeProvenance(db),limitedEquipment=createLimitedEquipmentUse(db);
 const restHistory=createRestHistory(db);
 const retainedConversations=createRestConversationRetention(db,tx),environmentalEquipment=createEnvironmentalEquipment(db,tx),fieldApplications=createFieldApplicationHistory(db,tx);

 function state(c,a,u,inventory){
  const head=read(c,headKey(a));
  if(!head)return {inventory,revision:0};
  const row=read(c,head.ref);
  if(!['native_weapon_swap','native_weapon_throw','native_weapon_recovery','native_weapon_equip','native_armor_change','native_consumable_use','native_inventory_exchange','native_equipment_attachment','native_equipment_selection','native_equipment_use','native_equipment_end','native_rest_inventory','native_advancement_inventory'].includes(row?.kind)||row.id!==head.ref||row.campaignId!==c||row.actorId!==a||row.ownerUserId!==u||
   row.effectsCommitted!==true||row.revision!==head.revision||hash(row)!==head.hash||hash(inventory)!==row.baseHash)throw Error('Native equipment history or imported inventory requires reconciliation');
  // SRD p. 84: an advancement inventory head is bound to the same
  // committed party milestone and its exact owner use.
  if(row.kind==='native_advancement_inventory'){
   const parent=read(c,row.advancementRef),member=parent?.actors?.find(v=>v.actorId===a&&v.ownerUserId===u);
   const {id:ignored,kind,campaignId,advancementRef,advancementHash,effectsCommitted,publicationAuthority,...plan}=row;
   if(!parent||parent.kind!=='native_party_advancement'||parent.effectsCommitted!==true||hash(parent)!==row.advancementHash||hash(member?.inventory??null)!==hash(plan))throw Error('Exact committed advancement inventory required');
  }
  return {inventory:row.inventoryAfter,revision:row.revision};
 }

 function ownerSource(c,s,a,ref,revision,o){
  const source=o.sourceAuthority.inspectReference(ref,revision);
  const control=o.sourceAuthority.inspectControl(source);
  const actor=o.readActor(c,a);
  if(source.id!==ref||source.revision!==revision||source.campaign!==c||source.scene!==s||
   source.recipients?.length!==1||source.recipients[0]!==source.principal||control.role!=='owner'||control.kind!=='pc'||control.actorId!==a||
   actor?.id!==a||actor.campaignId!==c||actor.sceneId!==s||actor.status!=='active'||actor.kind!=='pc'||actor.controlRole!=='owner'||
   actor.ownerUserId!==source.principal||actor.controllerUserId!==source.principal||!o.sourceAuthority.revalidate(source))throw Error('Current private equipment owner required');
  return {source,actor};
 }

 function captureArmor(input,sheet,inventory,pc,opportunity,effective){
  if(opportunity.pressure!=='calm')throw Error('Armor changes require a moment of calm');
  const pieces=inventory.filter(item=>item?.category==='armor');
  const active=pieces.filter(item=>item.equipped===true);
  const outgoing=active[0]??null;
  const incoming=input.armorItemId===null?null:pieces.find(item=>item.id===input.armorItemId);
  const selected=[outgoing,incoming].filter(Boolean);
  if(active.length>1||outgoing===incoming||input.armorItemId!==null&&!incoming||
   selected.some(item=>!id(item.id)||inventory.filter(other=>other?.id===item.id).length!==1||
    !armorProfile(item)||item.tier>tierForLevel(pc.life.level))||
   incoming&&(incoming.equipped!==false||incoming.storage!=='stowed'))
   throw Error('Exact qualified active or stowed Armor required');
  const original=sheet.inventory.find(item=>item?.category==='armor'&&item.equipped===true);
  const originalProfile=armorProfile(original),originalStats=armorStats(originalProfile,pc.life.level,sheet);
  const originalWeapon=weaponStaticAttributes(sheet.inventory,pc.life.level);
  const originalRaw=originalProfile?.thresholdSpellcastBonus&&{major:originalProfile.major+pc.life.level+originalWeapon.major,severe:originalProfile.severe+pc.life.level+originalWeapon.severe};
  const activeStats=armorStats(armorProfile(outgoing),pc.life.level,{...(armorProfile(outgoing)?.scoreTrait?effective:sheet),inventory});
  const slots=pc.defenses.armorSlots;
  if(original&&!originalProfile||hash(sheet.thresholds)!==hash(originalStats.thresholds)&&(!originalRaw||hash(sheet.thresholds)!==hash(originalRaw))||
   !Number.isSafeInteger(sheet.evasion)||pc.defenses.controlRevision!==pc.life.controlRevision||
   pc.defenses.ownerUserId!==pc.life.ownerUserId||slots.max!==activeStats.slots||
   !Number.isSafeInteger(slots.current)||slots.current<0||slots.current>slots.max)
   throw Error('Current Armor baseline requires reconciliation');
  const inventoryAfter=inventory.map(item=>{
   if(outgoing&&item===outgoing)return {...item,equipped:false,storage:'stowed',marked_slots:slots.current};
   if(!incoming||item!==incoming)return item;
   const {storage,marked_slots,...equipped}=item;
   return {...equipped,equipped:true};
  });
  // SRD pp. 72-73: use the prospective effective trait, after removing the
  // outgoing Armor modifiers, and keep only marks in slots that still exist.
  const max=armorProfile(incoming)?.scoreTrait?dynamicArmorSlotChange(effective,slots,inventoryAfter).max:armorStats(armorProfile(incoming),pc.life.level,{...sheet,inventory}).slots;
  const stored=incoming?.marked_slots??0,current=Math.min(stored,max);
  if(!Number.isSafeInteger(stored)||stored<0||stored>12||stored>max&&!armorProfile(incoming)?.scoreTrait&&!weaponStaticAttributes(inventory,pc.life.level).armor&&stored>(armorProfile(incoming)?.score??0))throw Error('Recorded Armor marks are invalid');
  projectArmorDefense(sheet,inventoryAfter,{max});
  // SRD 2.0 pp. 72-74; Modern Equipment: stat-bearing Armor changes bind the sheet trait baseline as well.
  const traitBound=[original,outgoing,incoming].some(item=>armorProfile(item)?.traits||armorProfile(item)?.scoreTrait);
  const spellcastBound=[original,outgoing,incoming].some(item=>armorProfile(item)?.thresholdSpellcastBonus);
  return {incoming,outgoing,inventoryAfter,...(effective?{armorCapacity:{before:slots,after:{current,max}}}:{}),armorBaseline:[sheet.thresholds,sheet.evasion],
   ...(traitBound?{armorTraitsHash:hash(sheet.traits??null)}:{}),...(spellcastBound?{armorSpellcastHash:hash([sheet.class,sheet.subclass,sheet.multiclass,sheet.traits])}:{}),
   defensesAfter:{...pc.defenses,armorSlots:{current,max},revision:pc.defenses.revision+1}};
 }

 function captureConsumable(input,inventory,pc,drawClaim,baseGold,o){
  const selected=inventory.filter(item=>item?.id===input.consumeItemId);
  const [item]=selected;
  if(selected.length!==1||item?.category!=='consumable'||item.storage||item.disposition||
   pc.defenses.controlRevision!==pc.life.controlRevision||
   [pc.defenses,pc.hope].some(row=>row.ownerUserId!==pc.life.ownerUserId))
   throw Error('Exact carried consumable and current owner resources required');
  const stacks=inventory.filter(candidate=>(typeof candidate==='string'?candidate:candidate?.name)===item.name&&!candidate?.storage&&!candidate?.disposition);
  if(stacks.some(stack=>stack?.category!=='consumable'||!id(stack.id)||!Number.isSafeInteger(stack.quantity)||stack.quantity<1)||
   stacks.reduce((sum,stack)=>sum+stack.quantity,0)>5)throw Error('Verified carried consumable quantity required');
  // SRD p. 53: standing after Avoid Death is not permission to bypass a
  // later unresolved final-HP decision. Reuse canonical native ancestry
  // before preview, confirmation and any new consumable dice claim.
  if(pc.defenses.hp.current===pc.defenses.hp.max&&!standingFullHpReady(input.campaignId,input.actorId))
   throw Error('Current consumable lifecycle requires native recovery');
  const effect=planConsumable(item.name,input.amount,pc);
  if(effect.recoverySource){
   const source=inventoryExchangeCatalog(item.name);
   if(item.active===false||['page','house'].some(key=>Object.hasOwn(item,key)&&item[key]!==source[key]))
    throw Error('Exact active recovery consumable source required');
  }
  // SRD p. 82: bind pending recovery riders before the owner confirms any potential HP clear.
  const hpPossible=effect.plans.hp?.delta<0||effect.draw?.clear==='hp'||effect.draw?.outcomes?.some(v=>v.clear==='hp');
  if(hpPossible){const pending=pendingHpClearBonuses(db,input.campaignId,input.actorId,pc.life.ownerUserId);if(pending.length)effect.pendingHpClearBonuses=pending;}
  if(effect.restBonus){
   const actor=o.readActorSnapshot(input.campaignId,input.actorId);
   if(actor?.actorId!==input.actorId||actor.ownerUserId!==pc.life.ownerUserId||actor.controlRevision!==pc.life.controlRevision)
    throw Error('Exact owner required for a rest-timed consumable');
   // SRD p. 80: extra downtime moves are an entitlement, not a sheet trait.
   const value=effect.restBonus.attribute==='downtime_moves'?traitConsumables.restTimedBonuses(input.campaignId,input.actorId,pc.life.ownerUserId).filter(b=>b.attribute==='downtime_moves').reduce((sum,b)=>sum+b.amount,0):consumableAttribute(actor.data,effect.restBonus.attribute).value;
   if(!Number.isSafeInteger(value+effect.restBonus.amount))throw Error('Canonical consumable attribute exceeds supported capacity');
   effect.restBonusBaseline=value;
  }
  // SRD pp. 53,80: repeated matching doses stack in the existing native modifier ledger.
  if(effect.traitBonus)traitConsumables.inspectPending(input.campaignId,input.actorId,pc.life.ownerUserId,pc.life.controlRevision,effect.traitBonus.trait);
  if(effect.coating){
   const weapon=inventory.find(candidate=>candidate?.id===input.weaponItemId);
   if(!id(weapon?.id)||weapon.equipped!==true||weapon.disposition||
    inventory.filter(candidate=>candidate?.id===weapon.id).length!==1||
    !sheetWeapons({inventory}).some(candidate=>candidate.itemHash===hash(weapon)&&candidate.damageType===weapon.damage_type))
    throw Error('Equipped owned weapon of the printed damage type required');
   // SRD pp. 53,80-81: validate the existing stack rather than forbid it.
   const actor={actorId:input.actorId,ownerUserId:pc.life.ownerUserId,controlRevision:pc.life.controlRevision};
   weaponCoatings.inspect(input.campaignId,actor,weapon);
   const conversion=weaponCoatings.inspectConversion(input.campaignId,actor,weapon);
   // SRD pp. 80-82: application checks the effective damage type.
   // The printed bonus die belongs to the weapon's next damage roll,
   // so its eligibility receipt remains valid after conversion expires.
   if((conversion?.damageType??weapon.damage_type)!==effect.coating.damageType)throw Error('Equipped owned weapon of the printed damage type required');
   effect.coating={...effect.coating,itemId:weapon.id,name:weapon.name,...(conversion?{qualification:conversion}:{})};
  }else if(Object.hasOwn(input,'weaponItemId'))throw Error('Only weapon coating effects take a weapon');
  let target,gold;
  if(effect.transmute){
   target=inventory.find(entry=>entry?.id===input.targetItemId);
   if(!(exact(target,'category,id,name')||exact(target,'category,id,name,quantity')&&Number.isSafeInteger(target.quantity)&&target.quantity>0)||
    target.category!=='mundane'||!id(target.name)||inventory.filter(entry=>entry?.id===target.id).length!==1)
    throw Error('Exact owned mundane item required for transmutation');
   const before=goldWallet.project(input.campaignId,input.actorId,pc.life.ownerUserId,baseGold);
   gold={targetItemId:target.id,targetName:target.name,baseHash:hash([baseGold]),before,after:planGoldChange(before,1)};
  }else if(Object.hasOwn(input,'targetItemId'))throw Error('Only transmutation takes a mundane item');
  if(hash(read(input.campaignId,itemDrawKey(input.actorId,item.id)))!==hash(drawClaim))
   throw Error('Pending consumable dice require reconciliation before reuse');
  const inventoryAfter=inventory.flatMap(entry=>{
   if(entry!==item&&(!target||entry!==target))return [entry];
   return entry.quantity>1?[{...entry,quantity:entry.quantity-1}]:[];
  });
  // SRD pp. 72-73,80: a rest-timed trait bonus may change the actual Armor pool.
  if(effect.restBonus&&dynamicArmorProfile(inventory)){
   const snapshot=o.readActorSnapshot(input.campaignId,input.actorId),slots=dynamicArmorSlotChange(snapshot.data,pc.defenses.armorSlots,inventoryAfter,[effect.restBonus]);
   if(slots!==pc.defenses.armorSlots){effect.armorCapacity={before:pc.defenses.armorSlots,after:slots};effect.after={...effect.after,defenses:{...effect.after.defenses,armorSlots:slots,revision:pc.defenses.revision+1}};}
  }
  return {item,...effect,inventoryAfter,before:pc,gold,baseGold};
 }

 // SRD p. 91: only an independent GM frame may establish the exchange terms.
 function inspectExchangeGm(input,o){
  const gm=o.gmSourceAuthority.inspectReference(input.gmSourceRef,input.gmSourceRevision),control=o.gmSourceAuthority.inspectControl(gm);
  if(gm.id!==input.gmSourceRef||gm.revision!==input.gmSourceRevision||gm.campaign!==input.campaignId||gm.scene!==input.sceneId||control.role!=='ai_gm'||control.kind!=='world'||!o.gmSourceAuthority.revalidate(gm))throw Error('Current independent GM exchange frame required');
 }
 function capture(input,o,drawClaim=null){
  const recovery=recoveryTerms(input),directEquip=equipTerms(input),armor=armorTerms(input),consume=consumableTerms(input),recall=recallTerms(input),exchange=exchangeTerms(input),attach=attachmentTerms(input),selectItem=itemSelectionTerms(input),fieldUse=fieldUseTerms(input);
  if(!recovery&&!directEquip&&!armor&&!consume&&!recall&&!exchange&&!attach&&!selectItem&&!fieldUse&&(!exact(input,'actorId,campaignId,incomingItemId,outgoingItemId,sceneId,sourceRef,sourceRevision')||input.incomingItemId===input.outgoingItemId)||
   !Object.entries(input).every(([key,value])=>key==='equip'||exchange&&key==='exchange'||consume&&key==='amount'||(key==='armorItemId'||recall&&key==='vaultCard')&&value===null||fieldUse&&key==='declaration'&&typeof value==='string'&&value.trim()&&value.length<=2000||id(value)))throw Error('Exact owned equipment change terms required');
  const {campaignId:c,sceneId:s,actorId:a}=input;
  const {source,actor}=ownerSource(c,s,a,input.sourceRef,input.sourceRevision,o);
  const sheet=o.readCharacter(a),pc=readPcLife(c,a),opportunity=o.inspectEquipmentOpportunity(source);
  if(sheet?.id!==a||sheet.guild_id!==c||sheet.owner_user_id!==source.principal||!recall&&!Array.isArray(sheet.data?.inventory)||
   !ordinaryPcLifeReady(pc?.life)||pc.life.controlRevision!==actor.controlRevision||pc.life.ownerUserId!==source.principal||
   !Number.isInteger(pc.life.level)||pc.life.level<1||pc.life.level>10||sheet.data.level!==pc.life.level||
   !exact(opportunity,'pressure,revision')||!['calm','pressured'].includes(opportunity.pressure)||!id(opportunity.revision)||ownerBusy(c,a))
   throw Error('Current equipment opportunity and native owner state required');
  const base=sheet.data.inventory,{inventory,revision}=state(c,a,source.principal,base);
  if(fieldUse){
   inspectExchangeGm(input,o);
   if(!source.text.includes(input.declaration)||source.text.indexOf(input.declaration)!==source.text.lastIndexOf(input.declaration))throw Error('Exact equipment declaration required');
   // SRD p. 81: voluntary cancellation is an owner-confirmed change to
   // an exact active dose, not another consumption or an arbitrary state patch.
   const ending=read(c,input.useItemId);
   if(ending?.kind==='native_equipment_use'){
    const profile=narrativeEquipmentProfile(ending.fieldUse?.name);
    const active=readEquipmentUseHistory(c,a,s,source.principal).find(v=>v.receipt_ref===ending.id&&v.status==='active_fictional_permission');
    if(!profile?.ownerDismissible||!active||active.receipt_hash!==hash(ending))throw Error('Exact active dismissible owner equipment effect required');
    const fieldUse={itemId:ending.id,name:ending.fieldUse.name,consume:false,endEffect:{ref:ending.id,hash:hash(ending)},declaration:input.declaration,effect:'End the selected form and its printed modifiers.'};
    const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),resourceHash:hash(pc),incoming:{id:ending.id,name:fieldUse.name},outgoing:null,stressCost:0,fieldUse};
    return {terms,inventory,life:pc.life,inventoryAfter:inventory,fieldUse};
   }
   const plan=planNarrativeEquipmentUse(inventory,input.useItemId,input.declaration,input.sourceRef);
   // SRD pp. 80-83: freeze the printed fictional duration at activation.
   const duration=fieldApplicationDuration(plan.fieldUse.name,pc.life.level);
   if(duration)plan.fieldUse.fictionalDuration=duration;
   // SRD pp. 82-83: the end of a scene expires a permission even if
   // an administrative correction later reopens the same scene ID.
   // Veiled City Modern Equipment (Silver Nitrate Spray, Ghost Battery):
   // retain object/device use context for the scene, not an actor-wide effect.
   if(plan.fieldUse.until==='scene'||plan.fieldUse.contextUntil==='scene'){
    const scene=o.readEquipmentScene?.(c,s),epoch=scene?.authorityRevision??scene?.revision;
    if(scene?.id!==s||scene.campaignId!==c||scene.status!=='active'||!id(epoch))throw Error('Exact active equipment scene epoch required');
    plan.fieldUse.sceneEpoch=epoch;
   }
   // SRD pp. 50,53,83-84: bind numerical bonuses to the canonical baseline
   // and the same scene-use receipt as the fictional permission.
   const scaledSnapshot=plan.fieldUse.scaledTrait?o.readActorSnapshot(c,a):null;
   const traitBasis=scaledSnapshot?consumableAttribute(scaledSnapshot.data,plan.fieldUse.scaledTrait).value:undefined;
   const attributes=equipmentAttributeBonuses(plan.fieldUse,pc.life.level,traitBasis);
   if(attributes.length){
    const snapshot=scaledSnapshot??o.readActorSnapshot(c,a),data=snapshot?.data;
    if(snapshot?.ownerUserId!==source.principal||snapshot.controlRevision!==actor.controlRevision)throw Error('Exact equipment attribute owner required');
    for(const {attribute,amount} of attributes){
     const values=attribute==='thresholds'?[data?.thresholds?.major,data?.thresholds?.severe]:['proficiency','evasion'].includes(attribute)?[data?.[attribute]]:[consumableAttribute(data,attribute).value];
     if(values.some(v=>!Number.isSafeInteger(v)||!Number.isSafeInteger(v+amount)))throw Error('Exact equipment attribute baseline required');
    }
    plan.fieldUse.attributeLevel=pc.life.level;
    if(traitBasis!==undefined)plan.fieldUse.attributeBasis=traitBasis;
    plan.fieldUse.attributeBonuses=attributes;
   }
   // SRD pp. 49,53,80: a printed voluntary Hope cost is paid only
   // after the owner confirms, atomically with the one-use inventory change.
   let fieldHopeAfter;
   if(plan.fieldUse.hopeCost){
    if(pc.hope.ownerUserId!==source.principal)throw Error('Current equipment Hope owner required');
    const payment=nativeResourcePlan({current:pc.hope.hope,max:pc.hope.cap},-plan.fieldUse.hopeCost);
    plan.fieldUse.hopePayment=payment;
    fieldHopeAfter={...pc.hope,hope:payment.after,revision:pc.hope.revision+1};
   }
   // SRD pp. 50,65: voluntary Stress is paid only on owner confirmation;
   // the scene-limited weapon permission and cost share the inventory receipt.
   const stress=plan.fieldUse.stressCost?nativeResourcePlan(pc.life.stress,plan.fieldUse.stressCost):null;
   if(plan.fieldUse.manifestWeapon){
    if(tierForLevel(pc.life.level)<inventory.find(v=>v?.id===plan.fieldUse.itemId).tier)throw Error('Exact tier-eligible manifestation source required');
    if(readEquipmentUseHistory(c,a,s,source.principal,plan.fieldUse.sceneEpoch).some(v=>v.status==='active_fictional_permission'&&v.manifested_item_id===plan.fieldUse.itemId))throw Error('Weapon is already manifested in this scene');
   }
   if(stress)plan.fieldUse.stressPayment=stress;
   const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),resourceHash:hash(pc),incoming:{id:plan.fieldUse.itemId,name:plan.fieldUse.name},outgoing:null,stressCost:plan.fieldUse.stressCost??0,fieldUse:plan.fieldUse};
   return {terms,inventory,life:pc.life,...plan,fieldHopeAfter,...(stress?{stress}:{})};
  }
  if(selectItem){
   const plan=planOwnedItemSelection(inventory,input.selectItemId,input.selection,sheet.data);
   const selection={item:plan.item,choice:plan.selection,amount:plan.amount,page:plan.page,experienceHash:hash(sheet.data.experiences)};
   const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),resourceHash:hash(pc),incoming:plan.item,outgoing:null,stressCost:0,itemSelection:selection};
   return {terms,inventory,life:pc.life,inventoryAfter:plan.inventoryAfter,itemSelection:selection};
  }
  if(attach){
   const plan=planEquipmentAttachment(inventory,input.attachItemId,input.targetItemId);
   const target=plan.inventoryAfter.find(v=>v?.id===input.targetItemId);
   if(target.category==='armor'&&!armorProfile(target)||target.weapon_slot&&!isWeapon(target)||read(c,itemDrawKey(a,input.attachItemId)))throw Error('Exact qualified attachment equipment required');
   const attachment={...plan.attachment,target:plan.target};
   const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),resourceHash:hash(pc),incoming:{id:input.attachItemId,name:plan.attachment.name},outgoing:null,stressCost:0,attachment};
   return {terms,inventory,life:pc.life,inventoryAfter:plan.inventoryAfter,attachment};
  }
  if(exchange){
   inspectExchangeGm(input,o);
   if(read(c,exchangeKey(input)))throw Error('Exchange source already settled');
   const worldLot=exchangeProvenance.preview(input,o.readWorldSnapshot),storageLocation=resolveStorageLocation(input,o.readWorldSnapshot);
   if(storageLocation)assertStorageImportReconciled(sheet.data,readReviewedStorage(db,c,a,source.principal));
   const baseGold=sheet.data.resources?.gold,before=goldWallet.project(c,a,source.principal,baseGold);
   const itemId='acquired:'+hash([c,a,input.sourceRef,input.sourceRevision]),canMove=item=>!read(c,itemDrawKey(a,item.id))&&weaponCoatings.available(c,a,item.id)&&!weaponCoatings.inspectConversion(c,{actorId:a,ownerUserId:source.principal},item);
   const storedBefore=itemStorageKind(input.exchange.kind)?itemStorage.project(c,a,source.principal):null;
   const plan=storedBefore?{...planInventoryStorage(input.exchange,inventory,storedBefore,{itemId,canStore:canMove,storageLocation,splitActivation:(...args)=>limitedEquipment.previewSplit(c,a,source.principal,...args)}),delta:0,source:{page:55}}:planInventoryExchange(input.exchange,inventory,before,{itemId,canSell:canMove});
   // SRD pp. 76-77: validate the canonical attribute baseline before accepting a relic exchange.
   const attributeDeltas=ownedItemAttributeDeltas(base,plan.inventoryAfter);
   for(const {attribute,amount} of attributeDeltas){const {value}=consumableAttribute(sheet.data,attribute);if(!Number.isSafeInteger(value+amount))throw Error('Exact canonical relic attribute required');}
   const experienceDeltas=ownedItemExperienceDeltas(base,plan.inventoryAfter);
   applyOwnedItemExperienceDeltas(structuredClone(sheet.data),experienceDeltas);
   const experienceHash=experienceDeltas.length||plan.description==='Honing Relic'?hash(sheet.data.experiences):null;
   const traitHash=attributeDeltas.length||input.exchange.kind==='sale'&&traitRelic(plan.description)?hash(sheet.data.traits):null;
   const gold=plan.delta?{baseHash:hash([baseGold]),before,after:plan.afterGold,delta:plan.delta}:null;
   // SRD pp. 72-73,76-77: carried relic trait changes settle capacity in the same exchange.
   const slots=dynamicArmorProfile(inventory)?dynamicArmorSlotChange(o.readActorSnapshot(c,a).data,pc.defenses.armorSlots,plan.inventoryAfter,ownedItemAttributeDeltas(inventory,plan.inventoryAfter)):pc.defenses.armorSlots;
   const weaponDefense=slots===pc.defenses.armorSlots?null:{...pc.defenses,armorSlots:slots,revision:pc.defenses.revision+1};
   // SRD p. 84: owner-confirmed movement conserves carried plus stored gold.
   const storage=goldStorageKind(input.exchange.kind)?planStoredGold(goldWallet.stored(c,a,source.principal,storageLocation.name,storageLocation.ref,storageLocation.aliases),input.exchange.kind,input.exchange.handfuls):null;
   const detail={...(worldLot?{worldLot}:{}),...(storageLocation?{storageLocation}:{}),...(storedBefore?{itemStorage:{beforeHash:hash(storedBefore),after:plan.storedAfter,...(plan.activationSplit?{activationSplit:plan.activationSplit}:{})}}:{}),...(storage?{storage}:{}),...(weaponDefense?{armorCapacity:{before:pc.defenses.armorSlots,after:slots}}:{}),description:plan.description,source:plan.source,...(gold?{gold}:{}),...(traitHash?{traitHash,attributeDeltas}:{}),...(experienceHash?{experienceHash,experienceDeltas}:{})};
   const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),resourceHash:hash(pc),incoming:plan.description?{id:input.exchange.item,name:plan.description}:null,outgoing:null,stressCost:0,exchange:detail};
   return {terms,inventory,life:pc.life,inventoryAfter:plan.inventoryAfter,exchange:detail,baseGold,weaponDefense};
  }
  if(recall){
   // SRD p. 8: printed Recall Cost, regardless of calm/pressured opportunity.
   const loadout=domainLoadout.previewRecall(c,a,source.principal,input.recallCard,input.vaultCard,o);
   // SRD p. 72: Mnemonic is an explicit alternative to marking the Recall Cost.
   if(input.recallWaiver==='armor'){
    const snapshot=o.readActorSnapshot(c,a);
    const waiver=armorRecallWaiver(snapshot?.data);
    if(!waiver||snapshot.actorId!==a||snapshot.ownerUserId!==source.principal||
     snapshot.controlRevision!==actor.controlRevision||loadout.source.recallCost===0||
     domainLoadout.sceneRecallWaiverUsed(c,a,s))throw Error('Available equipped once-per-scene Recall Cost waiver required');
    loadout.sceneRecallWaiver=waiver;
   }
   const stress=nativeResourcePlan(pc.life.stress,loadout.sceneRecallWaiver?0:loadout.source.recallCost);
   const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash([inventory]),baseHash:hash([base]),lifeRevision:pc.life.revision,incoming:{id:loadout.incoming,name:loadout.incoming},outgoing:loadout.outgoing===null?null:{id:loadout.outgoing,name:loadout.outgoing},stressCost:stress.delta,loadout};
   return {terms,inventory,life:pc.life,stress,loadout};
  }
  if(consume){
   const consumable=captureConsumable(input,inventory,pc,drawClaim,sheet.data.resources?.gold,o);
   const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,
    opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),
    resourceHash:hash(pc),incoming:{id:consumable.item.id,name:consumable.item.name},outgoing:null,
    stressCost:consumable.plans.stress?.delta??0,consumableEffects:consumable.plans,
    ...(consumable.recoverySource?{recoverySource:consumable.recoverySource}:{}),
    ...(consumable.draw?{consumableDraw:consumable.draw}:{}),...(consumable.pendingHpClearBonuses?{pendingHpClearBonuses:consumable.pendingHpClearBonuses}:{}),
    ...(consumable.traitBonus?{traitBonus:consumable.traitBonus}:{}),
    ...(consumable.restBonus?{restBonus:consumable.restBonus,restBonusBaseline:consumable.restBonusBaseline}:{}),...(consumable.armorCapacity?{armorCapacity:consumable.armorCapacity}:{}),
    ...(consumable.coating?{weaponCoating:consumable.coating}:{}),
    ...(consumable.gold?{gold:consumable.gold}:{})};
   return {terms,inventory,life:pc.life,consumable};
  }
  if(armor){
   const effective=dynamicArmorProfile(inventory)||armorProfile(inventory.find(v=>v?.id===input.armorItemId))?.scoreTrait?o.readActorSnapshot(c,a).data:null;
   const change=captureArmor(input,sheet.data,inventory,pc,opportunity,effective);
   // SRD pp. 8, 74: if equipping Armor shrinks the active loadout, the owner
   // must choose the card to vault in the same confirmed equipment transaction.
   const capacity=domainLoadoutCapacity(change.inventoryAfter,pc.life.level),before=domainLoadout.project(c,a,source.principal,sheet.data.domain_cards),active=Array.isArray(before)?before.filter(v=>v?.active===true).map(v=>v.name):[];
   let armorLoadout=null;
   if(capacity<5&&!Array.isArray(before))throw Error('Exact owned domain loadout required');
   if(active.length>capacity){
    if(active.length!==capacity+1||!active.includes(input.vaultCard))throw Error('Choose one active card to vault for reduced Armor loadout capacity');
    armorLoadout=domainLoadout.preview(c,a,source.principal,active.filter(n=>n!==input.vaultCard),o,capacity);
   }else if(Object.hasOwn(input,'vaultCard'))throw Error('No card needs to be vaulted for this Armor change');
   const describe=item=>item?{id:item.id,name:item.name}:null;
   const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,
    opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),lifeRevision:pc.life.revision,
    defenseHash:hash([pc.defenses,sheet.data.thresholds,sheet.data.evasion]),...(change.armorCapacity?{armorCapacity:change.armorCapacity}:{}),...(change.armorTraitsHash?{armorTraitsHash:change.armorTraitsHash}:{}),...(change.armorSpellcastHash?{armorSpellcastHash:change.armorSpellcastHash}:{}),incoming:describe(change.incoming),outgoing:describe(change.outgoing),stressCost:0,...(armorLoadout?{armorLoadout}: {})};
   return {terms,inventory,life:pc.life,...change,armorLoadout};
  }
  const weapons=inventory.filter(isWeapon);
  // A mixed or ambiguous weapon roster cannot confer a capacity or slot ruling.
  if(inventory.some(item=>item&&typeof item==='object'&&(weaponSlots.includes(item.weapon_slot)||Object.hasOwn(item,'damage_die'))&&!isWeapon(item))||
   inventory.some(item=>typeof item==='string'&&/\s[—–]\s.*\bd\d+.*\b(?:physical|magic)\b/u.test(item))||
   new Set(weapons.map(item=>item.id)).size!==weapons.length||weapons.filter(item=>!item.equipped&&!item.disposition).length>2)
   throw Error('Complete structured weapon slots required');
  const incoming=weapons.find(item=>item.id===(input.itemId??input.equipItemId??input.incomingItemId));
  const outgoing=recovery?null:weapons.find(item=>item.id===input.outgoingItemId);
  const equip=!recovery||input.equip;
  if(!incoming||incoming.equipped||[incoming,...(outgoing?[outgoing]:[])].some(weapon=>inventory.filter(item=>item?.id===weapon.id).length!==1))
   throw Error('Exact owned weapon required');
  if(recovery){
   const disposed=incoming.disposition,origin=disposed&&read(c,disposed.receiptRef);
   if(disposed?.kind!=='thrown'||disposed.sceneId!==s||origin?.kind!=='native_weapon_throw'||origin.actorId!==a||
    origin.ownerUserId!==source.principal||origin.itemId!==incoming.id||origin.input.sceneId!==s||
    hash(origin.inventoryAfter.find(item=>item?.id===incoming.id))!==hash(incoming))
    throw Error('Exact thrown weapon in this scene required');
   if(!equip&&weapons.filter(item=>!item.equipped&&!item.disposition).length>=2)throw Error('No inventory weapon slot for recovery');
  }else if(incoming.disposition||!directEquip&&!outgoing?.equipped)throw Error('Eligible inventory weapon and active weapon required');
  if(equip){
   if(incoming.id.startsWith('acquired:')&&!acquiredWeaponEquipQualified(incoming))throw Error('Acquired weapon feature requires native qualification');
   const active=weapons.filter(item=>item.equipped&&item.id!==outgoing?.id).concat(incoming);
   if(incoming.tier>tierForLevel(pc.life.level))throw Error('Weapon tier exceeds character tier');
   if(new Set(active.map(item=>item.weapon_slot)).size!==active.length||
    active.reduce((hands,item)=>hands+item.hands,0)>2)throw Error('Weapon change would exceed active slots or hands');
  }
  // SRD pp. 55, 66-69,72: compute the same equipped modifiers for
  // the prospective swap and the committed canonical defense projection.
  const nextInventory=inventory.map(item=>item===incoming?{...item,equipped:equip}:item===outgoing?{...item,equipped:false}:item);
  const oldWeapon=weaponStaticAttributes(inventory,pc.life.level),nextWeapon=weaponStaticAttributes(nextInventory,pc.life.level);
  const baseScore=oldWeapon.armor!==nextWeapon.armor?equippedBaseArmorScore(inventory,dynamicArmorProfile(inventory)?o.readActorSnapshot(c,a).data:undefined):null;
  const slots=weaponArmorSlotChange(pc.defenses.armorSlots,oldWeapon.armor,nextWeapon.armor,baseScore);
  const weaponDefense=slots===pc.defenses.armorSlots?null:{...pc.defenses,armorSlots:slots,revision:pc.defenses.revision+1};
  if(hash(oldWeapon)!==hash(nextWeapon))projectArmorDefense(sheet.data,nextInventory,slots);
  const stressCost=Number(equip&&opportunity.pressure==='pressured');
  const stress=nativeResourcePlan(pc.life.stress,stressCost);
  const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,
   opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),lifeRevision:pc.life.revision,
   incoming:{id:incoming.id,name:incoming.name},outgoing:outgoing?{id:outgoing.id,name:outgoing.name}:null,stressCost,...(hash(oldWeapon)!==hash(nextWeapon)?{weaponAttributes:{before:oldWeapon,after:nextWeapon,...(dynamicArmorProfile(inventory)&&baseScore!==null?{effectiveArmorBaseScore:baseScore}:{}),defenseHash:hash(pc.defenses),baselineHash:hash([sheet.data.traits,sheet.data.evasion,sheet.data.thresholds])}}:{})};
  return {terms,inventory,life:pc.life,stress,weaponDefense};
 }

 function preview(input,o){
  o.check();
  const result=capture(input,o).terms;
  if(hash(capture(input,o).terms)!==hash(result))throw Error('Weapon swap terms changed');
  return {terms:result,termsHash:hash(result),effectsCommitted:false};
 }

 function commit(input,choiceRef,o){
  if(!id(choiceRef))throw Error('Verified owner equipment choice required');
  input=structuredClone(input);
  const c=input?.campaignId,a=input?.actorId,ref=swapKey(choiceRef);
  let saved,opportunity,drawClaim,face=null;
  const receiptScope=ownerUserId=>({campaignId:c,sceneId:input.sceneId,actorId:a,ownerUserId});
  function consent(){
   const choice=o.readEquipmentChoice(choiceRef);
   if(!exact(choice,'decision,sourceRef,sourceRevision,termsHash')||choice.decision!=='accept'||
    !/^[a-f0-9]{64}$/.test(choice.termsHash??''))throw Error('Exact delivered weapon swap choice required');
   const {source}=ownerSource(c,input.sceneId,a,choice.sourceRef,choice.sourceRevision,o);
   const event=o.sourceAuthority.eventForReference(source.id);
   if(event.messageId!==choiceRef||o.readMessage(c,choiceRef)?.origin!=='discord_component') throw Error('Observed equipment component source required');
   return {choice,source};
  }
  // SRD pp. 53,81: the final Hope scar terminates live action authority.
  // After that exact transition, validate only immutable owner receipt
  // ancestry and the observed component, as the native death workflow does.
  function terminalReceipt(row,{settling=false}={}){
   if(!row?.consumable?.journeyEnded||row.id!==ref||row.kind!=='native_consumable_use'||row.campaignId!==c||row.actorId!==a||hash(row.input)!==hash(input)||row.effectsCommitted!==true||!row.ownerChoice||row.ownerChoice.termsHash!==row.termsHash)throw Error('Exact terminal consumable receipt required');
   const scope=receiptScope(row.ownerUserId);
   if(typeof o.checkReceipt!=='function')throw Error('Terminal consumable receipt authority required');
   o.checkReceipt(scope);
   inspectOwnerReceiptSource(o.sourceAuthority,input,scope,{privateAudience:true});
   inspectOwnerReceiptSource(o.sourceAuthority,row.ownerChoice,scope,{privateAudience:true});
   if(o.readMessage(c,choiceRef)?.origin!=='discord_component'||o.readMessage(c,choiceRef)?.userId!==row.ownerUserId)throw Error('Exact terminal owner component required');
   const pc=readPcLife(c,a);
   if(pc?.life.status!=='dead'||pc.life.deathState?.request!==ref||pc.life.deathState.status!=='journey_ended'||pc.hope.cap!==0||pc.hope.hope!==0||hash(pc)!==row.consumable.afterHash)throw Error('Exact terminal Hope and lifecycle settlement required');
   if(settling&&(hash(read(c,ref))!==hash(row)||read(c,headKey(a))?.hash!==hash(row)||hash(o.readCharacter(a)?.data?.inventory)!==row.baseHash||read(c,itemDrawKey(a,input.consumeItemId))))throw Error('Terminal consumable settlement changed');
   return row;
  }
  const terminalPrior=read(c,ref);
  if(terminalPrior?.consumable?.journeyEnded)return terminalReceipt(terminalPrior);
  const check=()=>{
   if(saved?.consumable?.journeyEnded){terminalReceipt(saved,{settling:true});return;}
   o.check();
   if(saved){
    const {choice}=consent();
    const original=ownerSource(c,input.sceneId,a,input.sourceRef,input.sourceRevision,o).source;
    if(saved.fieldUse){inspectExchangeGm(input,o);
     if(saved.fieldUse.endEffect&&!equipmentEnd(c,a,saved.ownerUserId,read(c,saved.fieldUse.endEffect.ref)))throw Error('Exact committed owner equipment cancellation required');
     if(saved.fieldHopeAfterHash&&hash(readPcLife(c,a)?.hope)!==saved.fieldHopeAfterHash)throw Error('Equipment Hope payment changed');}
    if(saved.itemSelection&&saved.itemSelection.experienceHash!==hash(o.readCharacter(a)?.data?.experiences))throw Error('Item selection Experience baseline changed');
    if(saved.exchange){inspectExchangeGm(input,o);if(saved.exchange.worldLot)exchangeProvenance.verify(saved,o.readWorldSnapshot);if(saved.exchange.itemStorage?.activationSplit)limitedEquipment.verifySplit(saved);if(saved.exchange.storageLocation&&hash(resolveStorageLocation(input,o.readWorldSnapshot))!==hash(saved.exchange.storageLocation))throw Error('Storage location changed');if(saved.exchange.itemStorage&&hash(itemStorage.project(c,a,saved.ownerUserId))!==hash(saved.exchange.itemStorage.after)||saved.exchange.storage&&goldWallet.stored(c,a,saved.ownerUserId,saved.exchange.storageLocation?.name??input.exchange.subject,saved.exchange.storageLocation?.ref,saved.exchange.storageLocation?.aliases)!==saved.exchange.storage.after||saved.exchange.experienceHash&&saved.exchange.experienceHash!==hash(o.readCharacter(a)?.data?.experiences)||saved.exchange.traitHash&&saved.exchange.traitHash!==hash(o.readCharacter(a)?.data?.traits)||read(c,exchangeKey(input))?.ref!==ref||saved.exchange.gold&&hash(goldWallet.project(c,a,saved.ownerUserId,o.readCharacter(a)?.data?.resources?.gold))!==hash(saved.exchange.gold.after))throw Error('Exchange settlement changed');}
    if(choice.termsHash!==saved.termsHash||hash(read(c,ref))!==hash(saved)||
     (saved.kind!=='native_domain_recall'&&read(c,headKey(a))?.hash!==hash(saved))||hash(readPcLife(c,a)?.life)!==saved.lifeAfterHash||
     saved.consumable&&saved.consumable.afterHash!==hash(readPcLife(c,a))||
     saved.consumable?.restBonus&&!traitConsumables.restTimedBonuses(c,a,saved.ownerUserId).some(b=>b.evidenceHash===hash(saved))||
     saved.consumable?.traitBonus&&!traitConsumables.pendingReceipt(c,a,saved.ownerUserId,saved.consumable.controlRevision,saved.consumable.traitBonus.trait,saved.id,hash(saved))||
     saved.consumable?.coating&&!weaponCoatings.pendingReceipt(c,{actorId:a,ownerUserId:saved.ownerUserId,controlRevision:saved.consumable.controlRevision},saved.inventoryAfter.find(item=>item?.id===saved.consumable.coating.itemId),saved.id,hash(saved))||
     saved.consumable?.gold&&hash([goldWallet.project(c,a,saved.ownerUserId,o.readCharacter(a)?.data?.resources?.gold)])!==hash([saved.consumable.gold.after])||
     drawClaim&&read(c,drawClaim.id)||
     saved.weaponDefenseHash&&saved.weaponDefenseHash!==hash(readPcLife(c,a)?.defenses)||saved.weaponAttributes&&saved.weaponAttributes.baselineHash!==hash((d=>[d.traits,d.evasion,d.thresholds])(o.readCharacter(a).data))||
     saved.defensesAfterHash&&saved.defensesAfterHash!==hash([readPcLife(c,a)?.defenses,o.readCharacter(a)?.data?.thresholds,o.readCharacter(a)?.data?.evasion])||
     saved.armorTraitsHash&&saved.armorTraitsHash!==hash(o.readCharacter(a)?.data?.traits??null)||
     saved.armorSpellcastHash&&saved.armorSpellcastHash!==hash((v=>[v?.class,v?.subclass,v?.multiclass,v?.traits])(o.readCharacter(a)?.data))||
     saved.loadouts?.[0].sceneRecallWaiver&&hash(armorRecallWaiver(o.readActorSnapshot(c,a)?.data))!==hash(saved.loadouts[0].sceneRecallWaiver)||
     (saved.kind==='native_domain_recall'?hash([o.readCharacter(a)?.data?.inventory]):hash(o.readCharacter(a)?.data?.inventory))!==saved.baseHash||hash(o.inspectEquipmentOpportunity(original))!==hash(opportunity)||
     saved.loadouts&&(hash(domainLoadout.project(c,a,saved.ownerUserId,o.readCharacter(a)?.data?.domain_cards))!==hash(saved.loadouts[0].after)||
      saved.kind==='native_domain_recall'&&hash(o.catalog.findRecallCard(saved.loadouts[0].source.domain,saved.loadouts[0].incoming))!==hash(saved.loadouts[0].source)))
     throw Error('Weapon swap authority changed during settlement');
   }
  };
  function authorizedCapture(choice,source){
   const plan=capture(input,o,drawClaim??null);
   const {terms,life}=plan;
   if(hash(terms)!==choice.termsHash||terms.ownerUserId!==source.principal||terms.controlRevision!==life.controlRevision)
    throw Error('Current equipment change differs from the delivered choice');
   return plan;
  }
  if(consumableTerms(input)&&!read(c,ref)){
   check();
   const {choice,source}=consent();
   const {terms,consumable}=authorizedCapture(choice,source);
   if(consumable.draw){
    if(consumable.before.hope.cap===1&&consumable.draw.outcomes?.some(v=>v.scar)&&typeof o.checkReceipt!=='function')throw Error('Terminal consumable receipt authority required before entropy');
    // Persist an item-scoped hold before any entropy is drawn. It survives
    // revocation, rollback, restart and a fresh declaration of the same use.
    const claim={id:itemDrawKey(a,input.consumeItemId),campaignId:c,actorId:a,ownerUserId:source.principal,
     itemId:input.consumeItemId,termsHash:choice.termsHash,choiceRef,draw:consumable.draw,status:'claimed'};
    tx(check,()=>{
     const current=consent();
     if(hash(authorizedCapture(current.choice,current.source).terms)!==hash(terms))throw Error('Consumable terms changed before dice claim');
     insert.run(c,claim.id,JSON.stringify(claim));
    });
    drawClaim=claim;
   }
  }
  function apply(){
   const {choice,source}=consent(),prior=read(c,ref);
   if(prior){
    if(prior.termsHash!==choice.termsHash||hash(prior.input)!==hash(input)||prior.ownerUserId!==source.principal)throw Error('Immutable weapon swap replay conflict');
    return prior;
   }
   const {terms,inventory,life,stress,inventoryAfter:armorInventory,defensesAfter,armorBaseline,consumable,loadout,armorLoadout,exchange,baseGold,attachment,itemSelection,weaponDefense,fieldUse,fieldHopeAfter}=authorizedCapture(choice,source);
   if(consumable?.draw){
    if(!drawClaim||drawClaim.termsHash!==choice.termsHash)throw Error('Exact consumable dice claim required');
    Object.assign(consumable,planConsumable(consumable.item.name,input.amount,consumable.before,sides=>{
     const value=(o.rng??d)(sides);
     face=Number.isSafeInteger(value)?value:null;
     return value;
    }));
    if(consumable.journeyEnded){
     // SRD pp. 53,81: losing the last Hope slot ends the journey, not
     // an invented death move. Bind its cause to the actual use receipt.
     if(typeof o.checkReceipt!=='function')throw Error('Terminal consumable receipt authority required');
     consumable.after.life={...life,status:'dead',deathState:{request:ref,status:'journey_ended'},revision:life.revision+1};
    }
   }
   if(consumable?.plans.hp?.delta<0){
    const rider=planHpClearRider(db,c,consumable.before.defenses,-consumable.plans.hp.delta);
    if(hash(rider?.sources??null)!==hash(consumable.pendingHpClearBonuses??null))throw Error('Delivered HP recovery bonus changed');
    if(rider){
     consumable.hpClearRider=rider;
     consumable.plans.hp=nativeResourcePlan(consumable.before.defenses.hp,-rider.baseCleared-rider.extraCleared);
     consumable.after.defenses={...consumable.after.defenses,hp:{...consumable.before.defenses.hp,current:consumable.plans.hp.after}};
    }
   }
   opportunity=terms.opportunity;
   const recovered=recoveryTerms(input),directEquip=equipTerms(input);
   const inventoryAfter=loadout?inventory:consumable?.inventoryAfter??armorInventory??inventory.map(item=>{
    if(recovered&&item?.id===input.itemId){
     const {disposition,...owned}=item;
     return {...owned,equipped:input.equip};
    }
    if(recovered)return item;
    if(item?.id===(input.equipItemId??input.incomingItemId))return {...item,equipped:true};
    if(item?.id===input.outgoingItemId)return {...item,equipped:false};
    return item;
   });
   const lifeAfter=consumable?.after.life??(terms.stressCost?{...life,stress:{...life.stress,current:stress.after},revision:life.revision+1}:life);
   saved={id:ref,kind:fieldUse?.endEffect?'native_equipment_end':fieldUse?'native_equipment_use':itemSelection?'native_equipment_selection':attachment?'native_equipment_attachment':exchange?'native_inventory_exchange':loadout?'native_domain_recall':consumable?'native_consumable_use':defensesAfter?'native_armor_change':recovered?'native_weapon_recovery':directEquip?'native_weapon_equip':'native_weapon_swap',campaignId:c,actorId:a,ownerUserId:source.principal,input:terms.input,
    termsHash:choice.termsHash,baseHash:terms.baseHash,revision:terms.inventoryRevision+Number(!loadout),...(loadout?{loadouts:[loadout]}:{inventoryAfter,...(armorLoadout?{loadouts:[armorLoadout]}:{})}),
    ...(weaponDefense?{weaponDefenseHash:hash(weaponDefense)}:{}),...(defensesAfter&&terms.armorCapacity?{armorCapacity:terms.armorCapacity}:{}),...(terms.weaponAttributes?{weaponAttributes:terms.weaponAttributes}:{}),...(defensesAfter?{defensesAfterHash:hash([defensesAfter,...armorBaseline]),...(terms.armorTraitsHash?{armorTraitsHash:terms.armorTraitsHash}:{}),...(terms.armorSpellcastHash?{armorSpellcastHash:terms.armorSpellcastHash}:{})}:{}),
    ...(consumable?{consumable:{effects:consumable.plans,remaining:consumable.item.quantity-1,afterHash:hash(consumable.after),
      ...(terms.recoverySource?{recoverySource:terms.recoverySource}:{}),
     ...(consumable.traitBonus?{traitBonus:consumable.traitBonus,name:consumable.item.name,controlRevision:terms.controlRevision}:{}),
     ...(consumable.restBonus?{restBonus:consumable.restBonus,name:consumable.item.name}:{}),...(consumable.armorCapacity?{armorCapacity:consumable.armorCapacity}:{}),
     ...(consumable.coating?{coating:consumable.coating,name:consumable.item.name,controlRevision:terms.controlRevision}:{}),
     ...(consumable.gold?{gold:consumable.gold,name:consumable.item.name}:{}),
     ...(consumable.hpClearRider?{hpClearRider:consumable.hpClearRider}:{}),...(consumable.roll?{roll:consumable.roll,drawClaim}: {}),...(consumable.journeyEnded?{journeyEnded:true}:{})},...(consumable.journeyEnded?{ownerChoice:structuredClone(choice)}:{})}:{}),
    ...(fieldUse?{fieldUse,...(fieldHopeAfter?{fieldHopeAfterHash:hash(fieldHopeAfter)}:{})}:{}),...(itemSelection?{itemSelection}:{}),...(attachment?{attachment}:{}),...(exchange?{exchange}:{}),stressCost:terms.stressCost,lifeAfterHash:hash(lifeAfter),effectsCommitted:true,publicationAuthority:false};
   insert.run(c,ref,JSON.stringify(saved));
   if(exchange){insert.run(c,exchangeKey(input),JSON.stringify({ref}));if(exchange.gold)goldWallet.settleExchange(saved,baseGold);if(exchange.itemStorage)itemStorage.settle(saved);}
   if(loadout||armorLoadout)domainLoadout.settle(saved);
   if(!loadout)setHead.run(c,headKey(a),JSON.stringify({ref,hash:hash(saved),revision:saved.revision}));
   if(lifeAfter!==life)db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(lifeAfter),c,a);
   if(fieldHopeAfter)db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(fieldHopeAfter),c,a);
   if(defensesAfter||weaponDefense)db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(defensesAfter??weaponDefense),c,a);
   if(consumable){
    const {before,after}=consumable;
    if(before.hope!==after.hope)db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.hope),c,a);
    if(before.defenses!==after.defenses)db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.defenses),c,a);
    recordHpClearRider(db,c,before.defenses,saved,consumable.hpClearRider);
    if(consumable.traitBonus)traitConsumables.activate(saved);
    if(consumable.coating)weaponCoatings.activate(saved);
    if(consumable.gold)goldWallet.creditFromTransmutation(saved,consumable.baseGold);
   }
   if(drawClaim)db.prepare('DELETE FROM vk3_action_events WHERE campaign=? AND source=?').run(c,drawClaim.id);
   return saved;
  }
  try{return tx(check,apply);}
  catch(error){
   if(drawClaim){
    try{tx(()=>{},()=>{
     if(hash(read(c,drawClaim.id))===hash(drawClaim))setHead.run(c,drawClaim.id,JSON.stringify({...drawClaim,status:'held',face}));
    });}catch{/* The committed claim still prevents a second draw. */}
   }
   throw error;
  }
 }
 // The roll planner calls this inside the owner settlement transaction, even
 // when damage missed. It is intentionally absent from the public store API.
 function settleThrow(input,proof,o){
  const {campaignId:c,actorId:a,sceneId:s}=input;
  const {source}=ownerSource(c,s,a,input.sourceRef,input.sourceRevision,o);
  const sheet=o.readCharacter(a),base=sheet?.data?.inventory;
  if(sheet?.id!==a||sheet.guild_id!==c||sheet.owner_user_id!==source.principal||!Array.isArray(base))throw Error('Current native weapon inventory required');
  const {inventory,revision}=state(c,a,source.principal,base);
  const rule=compileWeaponThrow({inventory},input.weapon);
  if(!rule||input.thrown!==true||!id(proof?.requestRef))throw Error('Current exact thrown weapon required');
  const {item,retention,feature}=rule;
  const ref=throwKey(proof.requestRef),disposition={kind:'thrown',sceneId:s,receiptRef:ref};
  const dropped=retention==='dropped';
  const inventoryAfter=dropped?inventory.map(entry=>entry?.id===item.id?{...entry,equipped:false,disposition}:entry):inventory;
  const pc=readPcLife(c,a),oldWeapon=weaponStaticAttributes(inventory,pc.life.level),nextWeapon=weaponStaticAttributes(inventoryAfter,pc.life.level),baseScore=oldWeapon.armor!==nextWeapon.armor?equippedBaseArmorScore(inventory,dynamicArmorProfile(inventory)?o.readActorSnapshot(c,a).data:undefined):null,slots=weaponArmorSlotChange(pc.defenses.armorSlots,oldWeapon.armor,nextWeapon.armor,baseScore);
  if(hash(oldWeapon)!==hash(nextWeapon))projectArmorDefense(sheet.data,inventoryAfter,slots);
  const resourceAfter=slots===pc.defenses.armorSlots?null:{...pc,defenses:{...pc.defenses,armorSlots:slots,revision:pc.defenses.revision+1}};
  if(resourceAfter)db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(resourceAfter.defenses),c,a);
  const row={id:ref,kind:'native_weapon_throw',campaignId:c,actorId:a,ownerUserId:source.principal,input,
   proof,itemId:item.id,baseHash:hash(base),revision:revision+Number(dropped),inventoryAfter,...(resourceAfter?{weaponArmorChange:{before:pc.defenses.armorSlots,oldBonus:oldWeapon.armor,newBonus:nextWeapon.armor,baseScore,resourceAfter}}:{}),
   ...(feature?{feature,retention}:{}),effectsCommitted:true,publicationAuthority:false};
  insert.run(c,ref,JSON.stringify(row));
  if(dropped)setHead.run(c,headKey(a),JSON.stringify({ref,hash:hash(row),revision:row.revision}));
  return row;
 }
 // SRD pp. 52, 75-77: rest crafting uses the same inventory head and
 // atomic receipt as other inventory changes; never a separate inventory.
 // SRD pp. 53-54,80,84: level-up consumables use the same owned
 // inventory head as rest recipes and ordinary one-use equipment.
 function previewAdvancementInventory(c,a,u,base,use){
  if(!Array.isArray(base))throw Error('Exact imported advancement inventory required');
  const {inventory,revision}=state(c,a,u,base),item=inventory.find(v=>v?.id===use.id);
  if(!item||item.name!==use.name||item.category!=='consumable'||item.storage||item.disposition||item.active===false||!Number.isSafeInteger(item.quantity)||item.quantity<1||inventory.filter(v=>v?.id===item.id).length!==1)throw Error('Exact carried advancement consumable required');
  const inventoryAfter=inventory.flatMap(v=>v!==item?[v]:v.quantity>1?[{...v,quantity:v.quantity-1}]:[]);
  return {actorId:a,ownerUserId:u,baseHash:hash(base),beforeHash:hash(inventory),revision:revision+1,use,inventoryAfter};
 }
 function settleAdvancementInventory(receipt,plans,o){
  if(receipt.kind!=='native_party_advancement'||receipt.effectsCommitted!==true||hash(read(receipt.campaignId,receipt.id))!==hash(receipt))throw Error('Committed advancement ancestry required');
  for(const plan of plans){
   const c=receipt.campaignId,a=plan.actorId,u=plan.ownerUserId,raw=o.readImportedCharacter(a);
   const member=receipt.actors.find(v=>v.actorId===a&&v.ownerUserId===u);
   if(!member||hash(member.inventory)!==hash(plan)||hash(member.plan.levelup_equipment)!==hash(plan.use)||raw?.owner_user_id!==u||hash(previewAdvancementInventory(c,a,u,raw.data.inventory,plan.use))!==hash(plan))throw Error('Exact advancement inventory ancestry required');
   const ref='advancement-inventory:'+hash([receipt.id,a]),row={id:ref,kind:'native_advancement_inventory',campaignId:c,actorId:a,ownerUserId:u,advancementRef:receipt.id,advancementHash:hash(receipt),...plan,effectsCommitted:true,publicationAuthority:false};
   insert.run(c,ref,JSON.stringify(row));setHead.run(c,headKey(a),JSON.stringify({ref,hash:hash(row),revision:row.revision}));
  }
 }
 function previewRestInventory(c,a,u,restRef,moves,restKind,o){
  if(!moves.some(isRestInventoryChoice))return null;
  const sheet=o.readCharacter(a),base=sheet?.data?.inventory,pc=readPcLife(c,a);
  if(sheet?.id!==a||sheet.guild_id!==c||sheet.owner_user_id!==u||!Array.isArray(base)||pc?.life.ownerUserId!==u)throw Error('Exact owner crafting inventory required');
  const {inventory,revision}=state(c,a,u,base);
  const plan=planRestRecipes({campaignId:c,actorId:a,restRef,moves,inventory,stress:pc.life.stress,level:pc.life.level,restKind});
  return {actorId:a,ownerUserId:u,baseHash:hash(base),beforeHash:hash(inventory),revision:revision+1,...plan};
 }
 function settleRestInventory(rest,plans,o){
  if(rest.kind!=='native_party_rest'||rest.effectsCommitted!==true||rest.result==='none'||hash(read(rest.campaignId,rest.id))!==hash(rest))throw Error('Committed rest ancestry required');
  for(const plan of plans){
   const c=rest.campaignId,a=plan.actorId,u=plan.ownerUserId,base=o.readCharacter(a)?.data?.inventory;
   const {inventory,revision}=state(c,a,u,base);
   if(hash(base)!==plan.baseHash||hash(inventory)!==plan.beforeHash||revision+1!==plan.revision)throw Error('Rest inventory changed');
   const ref='rest-inventory:'+hash([rest.id,a]);
   const row={id:ref,kind:'native_rest_inventory',campaignId:c,actorId:a,ownerUserId:u,restRef:rest.id,restHash:hash(rest),...plan,effectsCommitted:true,publicationAuthority:false};
   insert.run(c,ref,JSON.stringify(row));setHead.run(c,headKey(a),JSON.stringify({ref,hash:hash(row),revision:row.revision}));
  }
 }
 // SRD pp. 52, 80-84; Veiled City Modern Equipment: project confirmed
 // owner-only permissions with a printed rest or scene boundary. A use
 // receipt never grants a discovery, a target, or automatic movement.
 // SRD p. 81: cancellation belongs to one immutable use receipt and
 // cannot remove another owner's form, another dose, or a non-dismissible effect.
 function equipmentEnd(c,a,u,original){
  if(!original)return false;
  const rows=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_equipment_end' AND json_extract(data,'$.fieldUse.endEffect.ref')=?").all(c,original.id);
  if(!rows.length)return false;
  const end=JSON.parse(rows[0].data),p=narrativeEquipmentProfile(original.fieldUse?.name);
  if(rows.length!==1||end.id!==rows[0].source||end.campaignId!==c||end.actorId!==a||end.ownerUserId!==u||original.actorId!==a||original.ownerUserId!==u||end.effectsCommitted!==true||end.publicationAuthority!==false||end.input?.useItemId!==original.id||end.input.actorId!==a||end.input.campaignId!==c||end.input.declaration!==end.fieldUse.declaration||end.fieldUse.consume!==false||end.fieldUse.name!==original.fieldUse.name||end.fieldUse.itemId!==original.id||end.fieldUse.endEffect.hash!==hash(original)||!p?.ownerDismissible)throw Error('Exact committed equipment cancellation required');
  return true;
 }
 function readEquipmentUseHistory(c,a,s,u,sceneEpoch=null){
  const scope="campaign=? AND json_extract(data,'$.kind')='native_equipment_use' AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=?";
  const latestRest=restHistory.latestForOwner(c,a,u),latestLongRest=restHistory.latestForOwner(c,a,u,'long');
  // SRD pp. 49-50,83-84: use committed native events rather than the
  // current HP total (healing must not resurrect a spent Vigilance dose).
  const {hpMark,fearRoll,deathMove}=latestEquipmentExpiryEvents(db,c,a,u),hpClear=latestHpClearTrigger(db,c,a,u),successfulAttack=latestSuccessfulAttackTrigger(db,c,a,u),criticalAttack=latestCriticalConversion(db,c,a,u);
  const waiverRefs=new Set(pendingExperienceWaivers(db,c,a,u).map(v=>v.ref));
  const recent=db.prepare("SELECT rowid,source,data FROM vk3_action_events WHERE "+scope+" AND json_extract(data,'$.input.sceneId')=? ORDER BY rowid DESC LIMIT 16").all(c,a,u,s);
  const active=db.prepare("SELECT rowid,source,data FROM vk3_action_events WHERE "+scope+" AND ((json_extract(data,'$.fieldUse.until')='rest' AND rowid>?) OR (json_extract(data,'$.fieldUse.until')='long_rest' AND rowid>?) OR (json_extract(data,'$.fieldUse.until')='rest_or_death_move' AND rowid>?) OR (json_extract(data,'$.fieldUse.until')='hp_mark' AND rowid>?) OR (json_extract(data,'$.fieldUse.until')='fear_roll' AND rowid>?) OR (json_extract(data,'$.fieldUse.until')='hp_clear' AND rowid>?) OR (json_extract(data,'$.fieldUse.until')='successful_attack' AND rowid>?) OR (json_extract(data,'$.fieldUse.until')='successful_attack_critical' AND rowid>?) OR ((json_extract(data,'$.fieldUse.until')='scene' OR json_extract(data,'$.fieldUse.contextUntil')='scene') AND json_extract(data,'$.input.sceneId')=? AND json_extract(data,'$.fieldUse.sceneEpoch')=?)) ORDER BY rowid DESC").all(c,a,u,latestRest,latestLongRest,Math.max(latestRest,deathMove),hpMark,fearRoll,hpClear,successfulAttack,criticalAttack,s,sceneEpoch).filter(row=>!equipmentEnd(c,a,u,JSON.parse(row.data)));
  for(const ref of waiverRefs){const row=db.prepare('SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref);if(row&&!active.some(v=>v.source===ref))active.push(row);}
  // Never silently discard a currently applicable permission. Historical
  // use evidence can be bounded independently of active permissions.
  if(active.length>16)throw Error('Owner active equipment permissions require curation');
  const rows=[...active,...recent.filter(row=>!active.some(v=>v.source===row.source))].slice(0,16).sort((x,y)=>y.rowid-x.rowid);
  return rows.map(({rowid,source,data})=>{
   const r=JSON.parse(data),p=narrativeEquipmentProfile(r.fieldUse?.name);
   if(r.id!==source||r.campaignId!==c||r.actorId!==a||r.ownerUserId!==u||r.input.actorId!==a||r.input.campaignId!==c||r.input.useItemId!==r.fieldUse?.itemId||r.input.declaration!==r.fieldUse?.declaration||r.effectsCommitted!==true||r.publicationAuthority!==false||!p||Object.entries(p).some(([k,v])=>hash(r.fieldUse[k]??null)!==hash(v)&&!(k==='contextUntil'&&r.fieldUse[k]===undefined&&r.fieldUse.sceneEpoch===undefined)))throw Error('Exact committed equipment use required');
   if(p.hopeCost){
    const payment=r.fieldUse.hopePayment;
    if(!payment||!Number.isSafeInteger(payment.before)||payment.before>6||payment.after<0||payment.before-payment.after!==p.hopeCost||payment.delta!==-p.hopeCost||!(/^[a-f0-9]{64}$/.test(r.fieldHopeAfterHash??'')))throw Error('Exact committed equipment Hope payment required');
   }
   if(p.stressCost){
    const payment=r.fieldUse.stressPayment;
    if(!payment||!Number.isSafeInteger(payment.before)||!Number.isSafeInteger(payment.after)||payment.before<0||payment.after-payment.before!==p.stressCost||payment.delta!==p.stressCost||r.stressCost!==p.stressCost||!/^[a-f0-9]{64}$/.test(r.lifeAfterHash??''))throw Error('Exact committed equipment Stress payment required');
   }
   if(p.manifestWeapon&&(!id(r.fieldUse.itemId)||!id(r.fieldUse.sceneEpoch)||!r.inventoryAfter?.some(item=>item?.id===r.fieldUse.itemId&&item.name===r.fieldUse.name&&item.equipped===true)))throw Error('Exact committed manifested weapon required');
   const duration=r.fieldUse.fictionalDuration?fieldApplicationDuration(r.fieldUse.name,r.fieldUse.fictionalDuration.level):null;
   if(r.fieldUse.fictionalDuration&&hash(duration)!==hash(r.fieldUse.fictionalDuration))throw Error('Exact printed fictional equipment duration required');
   const attributes=equipmentAttributeBonuses(p,r.fieldUse.attributeLevel,r.fieldUse.attributeBasis);
   if(attributes.length&&hash(attributes)!==hash(r.fieldUse.attributeBonuses))throw Error('Exact committed equipment attribute bonuses required');
   const current=!equipmentEnd(c,a,u,r)&&(p.until==='rest'?rowid>latestRest:p.until==='long_rest'?rowid>latestLongRest:p.until==='rest_or_death_move'?rowid>Math.max(latestRest,deathMove):p.until==='hp_mark'?rowid>hpMark:p.until==='fear_roll'?rowid>fearRoll:p.until==='hp_clear'?rowid>hpClear:p.until==='successful_attack'?rowid>successfulAttack:p.until==='successful_attack_critical'?rowid>criticalAttack:p.until==='experience_waiver'?waiverRefs.has(r.id):p.until==='scene'&&id(sceneEpoch)&&r.input.sceneId===s&&r.fieldUse.sceneEpoch===sceneEpoch);
   // Veiled City Modern Equipment: active context is evidence of use only;
   // never infer the object, device, or successful effect from a declaration.
   const contextual=p.contextUntil==='scene'&&r.fieldUse.contextUntil==='scene'&&id(sceneEpoch)&&r.input.sceneId===s&&r.fieldUse.sceneEpoch===sceneEpoch;
   return {receipt_ref:r.id,receipt_hash:hash(r),name:r.fieldUse.name,declaration:r.fieldUse.declaration,effect:r.fieldUse.effect,consumed:r.fieldUse.consume,source_ref:r.input.sourceRef,source_revision:r.input.sourceRevision,...(p.until?{until:p.until}:{}),...(duration?{fictional_duration:duration}:{}),...(current&&p.manifestWeapon?{manifested_item_id:r.fieldUse.itemId}:{}),...(current&&attributes.length?{attribute_bonuses:attributes}:{}),status:current?'active_fictional_permission':contextual?'current_scene_use_context':'use_recorded_not_current_effect'};
  });
 }
 return Object.freeze({...retainedConversations,...environmentalEquipment,...fieldApplications,readEquipmentUseHistory,previewRestInventory,settleRestInventory,previewAdvancementInventory,settleAdvancementInventory,projectWeaponInventory:(c,a,u,inventory)=>state(c,a,u,inventory).inventory,projectGoldBalance:goldWallet.project,projectStoredItems:itemStorage.project,projectStoredGold:goldWallet.listStored,readReviewedStorage:(c,a,u)=>readReviewedStorage(db,c,a,u),previewExchangeLot:exchangeProvenance.preview,
 previewWeaponSwap:preview,commitWeaponSwap:commit,settleThrow,readThrow:(c,q)=>read(c,throwKey(q))});
}
