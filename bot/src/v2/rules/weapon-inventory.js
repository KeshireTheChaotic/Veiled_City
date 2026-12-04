import {createHash} from 'node:crypto';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
import {nativeResourcePlan} from './native-resource-plan.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {compileWeaponThrow,sheetWeapons} from './pc-attack.js';
import {armorProfile,armorStats,projectArmorDefense} from './srd-armor-profiles.js';
import {planConsumable} from './srd-consumable-effects.js';
import {consumableAttribute} from './trait-consumable-bonuses.js';
import {d} from './dice.js';
import {planGoldChange} from './gold-wallet.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===keys;
const headKey=actorId=>'weapon-inventory:'+hash(actorId);
const swapKey=choiceRef=>'weapon-swap:'+hash(choiceRef);
const throwKey=requestRef=>'weapon-throw:'+hash(requestRef);
const itemDrawKey=(actorId,itemId)=>'equipment-draw-hold:'+hash([actorId,itemId]);
const recoveryTerms=input=>exact(input,'actorId,campaignId,equip,itemId,sceneId,sourceRef,sourceRevision')&&typeof input.equip==='boolean';
const equipTerms=input=>exact(input,'actorId,campaignId,equipItemId,sceneId,sourceRef,sourceRevision');
const armorTerms=input=>exact(input,'actorId,armorItemId,campaignId,sceneId,sourceRef,sourceRevision');
const consumableTerms=input=>(exact(input,'actorId,amount,campaignId,consumeItemId,sceneId,sourceRef,sourceRevision')||
 exact(input,'actorId,amount,campaignId,consumeItemId,sceneId,sourceRef,sourceRevision,weaponItemId')||
 exact(input,'actorId,amount,campaignId,consumeItemId,sceneId,sourceRef,sourceRevision,targetItemId'))&&
 (input.amount===null||Number.isSafeInteger(input.amount));
const weaponSlots=['primary','secondary'];
const isWeapon=item=>item&&weaponSlots.includes(item.weapon_slot)&&id(item.id)&&
 typeof item.equipped==='boolean'&&typeof item.name==='string'&&item.name.trim()&&
 [1,2].includes(item.hands)&&[1,2,3,4].includes(item.tier)&&item.active!==false&&
 sheetWeapons({inventory:[{...item,equipped:true}]}).some(weapon=>weapon.itemHash);

/** Typed native effects on owned equipment and existing native PC pools. */
export function createWeaponInventory({db,tx,readPcLife,ownerBusy,traitConsumables,weaponCoatings,goldWallet}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const read=(c,key)=>{const row=select.get(c,key);return row?JSON.parse(row.data):null;};
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const setHead=db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)');

 function state(c,a,u,inventory){
  const head=read(c,headKey(a));
  if(!head)return {inventory,revision:0};
  const row=read(c,head.ref);
  if(!['native_weapon_swap','native_weapon_throw','native_weapon_recovery','native_weapon_equip','native_armor_change','native_consumable_use'].includes(row?.kind)||row.id!==head.ref||row.campaignId!==c||row.actorId!==a||row.ownerUserId!==u||
   row.effectsCommitted!==true||row.revision!==head.revision||hash(row)!==head.hash||hash(inventory)!==row.baseHash)throw Error('Native equipment history or imported inventory requires reconciliation');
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

 function captureArmor(input,sheet,inventory,pc,opportunity){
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
  const originalStats=armorStats(armorProfile(original),pc.life.level);
  const activeStats=armorStats(armorProfile(outgoing),pc.life.level);
  const slots=pc.defenses.armorSlots;
  if(original&&!armorProfile(original)||sheet.thresholds?.major!==originalStats.thresholds.major||
   sheet.thresholds?.severe!==originalStats.thresholds.severe||
   !Number.isSafeInteger(sheet.evasion)||pc.defenses.controlRevision!==pc.life.controlRevision||
   pc.defenses.ownerUserId!==pc.life.ownerUserId||slots.max!==activeStats.slots||
   !Number.isSafeInteger(slots.current)||slots.current<0||slots.current>slots.max)
   throw Error('Current Armor baseline requires reconciliation');
  const max=armorStats(armorProfile(incoming),pc.life.level).slots;
  const current=incoming?.marked_slots??0;
  if(!Number.isSafeInteger(current)||current<0||current>max)throw Error('Recorded Armor marks are invalid');
  const inventoryAfter=inventory.map(item=>{
   if(outgoing&&item===outgoing)return {...item,equipped:false,storage:'stowed',marked_slots:slots.current};
   if(!incoming||item!==incoming)return item;
   const {storage,marked_slots,...equipped}=item;
   return {...equipped,equipped:true};
  });
  projectArmorDefense(sheet,inventoryAfter,{max});
  return {incoming,outgoing,inventoryAfter,armorBaseline:[sheet.thresholds,sheet.evasion],
   defensesAfter:{...pc.defenses,armorSlots:{current,max},revision:pc.defenses.revision+1}};
 }

 function captureConsumable(input,inventory,pc,drawClaim,baseGold,o){
  const selected=inventory.filter(item=>item?.id===input.consumeItemId);
  const [item]=selected;
  if(selected.length!==1||item?.category!=='consumable'||item.storage||item.disposition||
   pc.defenses.controlRevision!==pc.life.controlRevision||
   [pc.defenses,pc.hope].some(row=>row.ownerUserId!==pc.life.ownerUserId))
   throw Error('Exact carried consumable and current owner resources required');
  const stacks=inventory.filter(candidate=>(typeof candidate==='string'?candidate:candidate?.name)===item.name);
  if(stacks.some(stack=>stack?.category!=='consumable'||!id(stack.id)||!Number.isSafeInteger(stack.quantity)||stack.quantity<1)||
   stacks.reduce((sum,stack)=>sum+stack.quantity,0)>5)throw Error('Verified carried consumable quantity required');
  const effect=planConsumable(item.name,input.amount,pc);
  if(effect.restBonus){
   const actor=o.readActorSnapshot(input.campaignId,input.actorId);
   if(actor?.actorId!==input.actorId||actor.ownerUserId!==pc.life.ownerUserId||actor.controlRevision!==pc.life.controlRevision)
    throw Error('Exact owner required for a rest-timed consumable');
   const {value}=consumableAttribute(actor.data,effect.restBonus.attribute);
   if(!Number.isSafeInteger(value+effect.restBonus.amount))throw Error('Canonical consumable attribute exceeds supported capacity');
   effect.restBonusBaseline=value;
  }
  if(effect.traitBonus&&!traitConsumables.available(input.campaignId,input.actorId,effect.traitBonus.trait))
   throw Error('A potion bonus for this trait is already pending');
  if(effect.coating){
   const weapon=inventory.find(candidate=>candidate?.id===input.weaponItemId);
   if(!id(weapon?.id)||weapon.equipped!==true||weapon.disposition||weapon.damage_type!==effect.coating.damageType||
    inventory.filter(candidate=>candidate?.id===weapon.id).length!==1||
    !sheetWeapons({inventory}).some(candidate=>candidate.itemHash===hash(weapon))||
    !weaponCoatings.available(input.campaignId,input.actorId,weapon.id))
    throw Error('Uncoated equipped owned weapon of the printed damage type required');
   effect.coating={...effect.coating,itemId:weapon.id,name:weapon.name};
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
  return {item,...effect,inventoryAfter,before:pc,gold,baseGold};
 }

 function capture(input,o,drawClaim=null){
  const recovery=recoveryTerms(input),directEquip=equipTerms(input),armor=armorTerms(input),consume=consumableTerms(input);
  if(!recovery&&!directEquip&&!armor&&!consume&&(!exact(input,'actorId,campaignId,incomingItemId,outgoingItemId,sceneId,sourceRef,sourceRevision')||input.incomingItemId===input.outgoingItemId)||
   !Object.entries(input).every(([key,value])=>key==='equip'||consume&&key==='amount'||key==='armorItemId'&&value===null||id(value)))throw Error('Exact owned equipment change terms required');
  const {campaignId:c,sceneId:s,actorId:a}=input;
  const {source,actor}=ownerSource(c,s,a,input.sourceRef,input.sourceRevision,o);
  const sheet=o.readCharacter(a),pc=readPcLife(c,a),opportunity=o.inspectEquipmentOpportunity(source);
  if(sheet?.id!==a||sheet.guild_id!==c||sheet.owner_user_id!==source.principal||!Array.isArray(sheet.data?.inventory)||
   !ordinaryPcLifeReady(pc?.life)||pc.life.controlRevision!==actor.controlRevision||pc.life.ownerUserId!==source.principal||
   !Number.isInteger(pc.life.level)||pc.life.level<1||pc.life.level>10||sheet.data.level!==pc.life.level||
   !exact(opportunity,'pressure,revision')||!['calm','pressured'].includes(opportunity.pressure)||!id(opportunity.revision)||ownerBusy(c,a))
   throw Error('Current equipment opportunity and native owner state required');
  const base=sheet.data.inventory,{inventory,revision}=state(c,a,source.principal,base);
  if(consume){
   const consumable=captureConsumable(input,inventory,pc,drawClaim,sheet.data.resources?.gold,o);
   const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,
    opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),
    resourceHash:hash(pc),incoming:{id:consumable.item.id,name:consumable.item.name},outgoing:null,
    stressCost:consumable.plans.stress?.delta??0,consumableEffects:consumable.plans,
    ...(consumable.draw?{consumableDraw:consumable.draw}:{}),
    ...(consumable.traitBonus?{traitBonus:consumable.traitBonus}:{}),
    ...(consumable.restBonus?{restBonus:consumable.restBonus,restBonusBaseline:consumable.restBonusBaseline}:{}),
    ...(consumable.coating?{weaponCoating:consumable.coating}:{}),
    ...(consumable.gold?{gold:consumable.gold}:{})};
   return {terms,inventory,life:pc.life,consumable};
  }
  if(armor){
   const change=captureArmor(input,sheet.data,inventory,pc,opportunity);
   const describe=item=>item?{id:item.id,name:item.name}:null;
   const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,
    opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),lifeRevision:pc.life.revision,
    defenseHash:hash([pc.defenses,sheet.data.thresholds,sheet.data.evasion]),incoming:describe(change.incoming),outgoing:describe(change.outgoing),stressCost:0};
   return {terms,inventory,life:pc.life,...change};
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
   const active=weapons.filter(item=>item.equipped&&item.id!==outgoing?.id).concat(incoming);
   if(incoming.tier>tierForLevel(pc.life.level))throw Error('Weapon tier exceeds character tier');
   if(new Set(active.map(item=>item.weapon_slot)).size!==active.length||
    active.reduce((hands,item)=>hands+item.hands,0)>2)throw Error('Weapon change would exceed active slots or hands');
  }
  const stressCost=Number(equip&&opportunity.pressure==='pressured');
  const stress=nativeResourcePlan(pc.life.stress,stressCost);
  const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,
   opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),lifeRevision:pc.life.revision,
   incoming:{id:incoming.id,name:incoming.name},outgoing:outgoing?{id:outgoing.id,name:outgoing.name}:null,stressCost};
  return {terms,inventory,life:pc.life,stress};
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
  function consent(){
   const choice=o.readEquipmentChoice(choiceRef);
   if(!exact(choice,'decision,sourceRef,sourceRevision,termsHash')||choice.decision!=='accept'||
    !/^[a-f0-9]{64}$/.test(choice.termsHash??''))throw Error('Exact delivered weapon swap choice required');
   const {source}=ownerSource(c,input.sceneId,a,choice.sourceRef,choice.sourceRevision,o);
   const event=o.sourceAuthority.eventForReference(source.id);
   if(event.messageId!==choiceRef||o.readMessage(c,choiceRef)?.origin!=='discord_component') throw Error('Observed equipment component source required');
   return {choice,source};
  }
  const check=()=>{
   o.check();
   if(saved){
    const {choice}=consent();
    const original=ownerSource(c,input.sceneId,a,input.sourceRef,input.sourceRevision,o).source;
    if(choice.termsHash!==saved.termsHash||hash(read(c,ref))!==hash(saved)||
     read(c,headKey(a))?.hash!==hash(saved)||hash(readPcLife(c,a)?.life)!==saved.lifeAfterHash||
     saved.consumable&&saved.consumable.afterHash!==hash(readPcLife(c,a))||
     saved.consumable?.restBonus&&!traitConsumables.restTimedBonuses(c,a,saved.ownerUserId).some(b=>b.evidenceHash===hash(saved))||
     saved.consumable?.traitBonus&&traitConsumables.modifier(c,a,saved.ownerUserId,saved.consumable.controlRevision,saved.consumable.traitBonus.trait,null)?.evidenceHash!==hash(saved)||
     saved.consumable?.coating&&weaponCoatings.inspect(c,{actorId:a,ownerUserId:saved.ownerUserId,controlRevision:saved.consumable.controlRevision},saved.inventoryAfter.find(item=>item?.id===saved.consumable.coating.itemId))?.hash!==hash(saved)||
     saved.consumable?.gold&&hash([goldWallet.project(c,a,saved.ownerUserId,o.readCharacter(a)?.data?.resources?.gold)])!==hash([saved.consumable.gold.after])||
     drawClaim&&read(c,drawClaim.id)||
     saved.defensesAfterHash&&saved.defensesAfterHash!==hash([readPcLife(c,a)?.defenses,o.readCharacter(a)?.data?.thresholds,o.readCharacter(a)?.data?.evasion])||
     hash(o.readCharacter(a)?.data?.inventory)!==saved.baseHash||hash(o.inspectEquipmentOpportunity(original))!==hash(opportunity))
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
   const {terms,inventory,life,stress,inventoryAfter:armorInventory,defensesAfter,armorBaseline,consumable}=authorizedCapture(choice,source);
   if(consumable?.draw){
    if(!drawClaim||drawClaim.termsHash!==choice.termsHash)throw Error('Exact consumable dice claim required');
    Object.assign(consumable,planConsumable(consumable.item.name,input.amount,consumable.before,sides=>{
     const value=(o.rng??d)(sides);
     face=Number.isSafeInteger(value)?value:null;
     return value;
    }));
   }
   opportunity=terms.opportunity;
   const recovered=recoveryTerms(input),directEquip=equipTerms(input);
   const inventoryAfter=consumable?.inventoryAfter??armorInventory??inventory.map(item=>{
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
   saved={id:ref,kind:consumable?'native_consumable_use':defensesAfter?'native_armor_change':recovered?'native_weapon_recovery':directEquip?'native_weapon_equip':'native_weapon_swap',campaignId:c,actorId:a,ownerUserId:source.principal,input:terms.input,
    termsHash:choice.termsHash,baseHash:terms.baseHash,revision:terms.inventoryRevision+1,inventoryAfter,
    ...(defensesAfter?{defensesAfterHash:hash([defensesAfter,...armorBaseline])}:{}),
    ...(consumable?{consumable:{effects:consumable.plans,remaining:consumable.item.quantity-1,afterHash:hash(consumable.after),
     ...(consumable.traitBonus?{traitBonus:consumable.traitBonus,name:consumable.item.name,controlRevision:terms.controlRevision}:{}),
     ...(consumable.restBonus?{restBonus:consumable.restBonus,name:consumable.item.name}:{}),
     ...(consumable.coating?{coating:consumable.coating,name:consumable.item.name,controlRevision:terms.controlRevision}:{}),
     ...(consumable.gold?{gold:consumable.gold,name:consumable.item.name}:{}),
     ...(consumable.roll?{roll:consumable.roll,drawClaim}: {})}}:{}),
    stressCost:terms.stressCost,lifeAfterHash:hash(lifeAfter),effectsCommitted:true,publicationAuthority:false};
   insert.run(c,ref,JSON.stringify(saved));
   setHead.run(c,headKey(a),JSON.stringify({ref,hash:hash(saved),revision:saved.revision}));
   if(lifeAfter!==life)db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(lifeAfter),c,a);
   if(defensesAfter)db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(defensesAfter),c,a);
   if(consumable){
    const {before,after}=consumable;
    if(before.hope!==after.hope)db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.hope),c,a);
    if(before.defenses!==after.defenses)db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.defenses),c,a);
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
  const row={id:ref,kind:'native_weapon_throw',campaignId:c,actorId:a,ownerUserId:source.principal,input,
   proof,itemId:item.id,baseHash:hash(base),revision:revision+Number(dropped),inventoryAfter,
   ...(feature?{feature,retention}:{}),effectsCommitted:true,publicationAuthority:false};
  insert.run(c,ref,JSON.stringify(row));
  if(dropped)setHead.run(c,headKey(a),JSON.stringify({ref,hash:hash(row),revision:row.revision}));
  return row;
 }
 return Object.freeze({projectWeaponInventory:(c,a,u,inventory)=>state(c,a,u,inventory).inventory,projectGoldBalance:goldWallet.project,
  previewWeaponSwap:preview,commitWeaponSwap:commit,settleThrow,readThrow:(c,q)=>read(c,throwKey(q))});
}
