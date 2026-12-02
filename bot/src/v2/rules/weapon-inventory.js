import {createHash} from 'node:crypto';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
import {nativeResourcePlan} from './native-resource-plan.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {sheetWeapons} from './pc-attack.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===keys;
const headKey=actorId=>'weapon-inventory:'+hash(actorId);
const swapKey=choiceRef=>'weapon-swap:'+hash(choiceRef);
const weaponSlots=['primary','secondary'];
const isWeapon=item=>item&&weaponSlots.includes(item.weapon_slot)&&id(item.id)&&
 typeof item.equipped==='boolean'&&typeof item.name==='string'&&item.name.trim()&&
 [1,2].includes(item.hands)&&[1,2,3,4].includes(item.tier)&&item.active!==false&&
 sheetWeapons({inventory:[{...item,equipped:true}]}).some(weapon=>weapon.itemHash);

/** Typed native effects on owned structured weapons and the existing Stress pool. */
export function createWeaponInventory({db,tx,readPcLife,ownerBusy}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const read=(c,key)=>{const row=select.get(c,key);return row?JSON.parse(row.data):null;};
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const setHead=db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)');

 function state(c,a,u,inventory){
  const head=read(c,headKey(a));
  if(!head)return {inventory,revision:0};
  const row=read(c,head.ref);
  if(row?.kind!=='native_weapon_swap'||row.id!==head.ref||row.campaignId!==c||row.actorId!==a||row.ownerUserId!==u||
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

 function capture(input,o){
  if(!exact(input,'actorId,campaignId,incomingItemId,outgoingItemId,sceneId,sourceRef,sourceRevision')||
   !Object.values(input).every(id)||input.incomingItemId===input.outgoingItemId)throw Error('Exact owned weapon swap terms required');
  const {campaignId:c,sceneId:s,actorId:a}=input;
  const {source,actor}=ownerSource(c,s,a,input.sourceRef,input.sourceRevision,o);
  const sheet=o.readCharacter(a),pc=readPcLife(c,a),opportunity=o.inspectEquipmentOpportunity(source);
  if(sheet?.id!==a||sheet.guild_id!==c||sheet.owner_user_id!==source.principal||!Array.isArray(sheet.data?.inventory)||
   !ordinaryPcLifeReady(pc?.life)||pc.life.controlRevision!==actor.controlRevision||pc.life.ownerUserId!==source.principal||
   !Number.isInteger(pc.life.level)||pc.life.level<1||pc.life.level>10||sheet.data.level!==pc.life.level||
   !exact(opportunity,'pressure,revision')||!['calm','pressured'].includes(opportunity.pressure)||!id(opportunity.revision)||ownerBusy(c,a))
   throw Error('Current equipment opportunity and native owner state required');
  const base=sheet.data.inventory,{inventory,revision}=state(c,a,source.principal,base),weapons=inventory.filter(isWeapon);
  // A mixed or ambiguous weapon roster cannot confer a capacity or slot ruling.
  if(inventory.some(item=>item&&typeof item==='object'&&(weaponSlots.includes(item.weapon_slot)||Object.hasOwn(item,'damage_die'))&&!isWeapon(item))||
   inventory.some(item=>typeof item==='string'&&/\s[—–]\s.*\bd\d+.*\b(?:physical|magic)\b/u.test(item))||
   new Set(weapons.map(item=>item.id)).size!==weapons.length||weapons.filter(item=>!item.equipped).length>2)
   throw Error('Complete structured weapon slots required');
  const incoming=weapons.find(item=>item.id===input.incomingItemId),outgoing=weapons.find(item=>item.id===input.outgoingItemId);
  if(!incoming||incoming.equipped||!outgoing?.equipped||incoming.tier>tierForLevel(pc.life.level)||
   [incoming,outgoing].some(weapon=>inventory.filter(item=>item?.id===weapon.id).length!==1))
   throw Error('Eligible inventory weapon and active weapon required');
  const active=weapons.filter(item=>item.equipped&&item.id!==outgoing.id).concat(incoming);
  if(new Set(active.map(item=>item.weapon_slot)).size!==active.length||active.reduce((hands,item)=>hands+item.hands,0)>2)
   throw Error('Weapon swap would exceed active slots or hands');
  const stressCost=Number(opportunity.pressure==='pressured');
  const stress=nativeResourcePlan(pc.life.stress,stressCost);
  const terms={input:structuredClone(input),ownerUserId:source.principal,controlRevision:actor.controlRevision,
   opportunity:structuredClone(opportunity),inventoryRevision:revision,inventoryHash:hash(inventory),baseHash:hash(base),lifeRevision:pc.life.revision,
   incoming:{id:incoming.id,name:incoming.name},outgoing:{id:outgoing.id,name:outgoing.name},stressCost};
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
  let saved,opportunity;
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
     hash(o.readCharacter(a)?.data?.inventory)!==saved.baseHash||hash(o.inspectEquipmentOpportunity(original))!==hash(opportunity))
     throw Error('Weapon swap authority changed during settlement');
   }
  };
  return tx(check,()=>{
   const {choice,source}=consent(),prior=read(c,ref);
   if(prior){
    if(prior.termsHash!==choice.termsHash||hash(prior.input)!==hash(input)||prior.ownerUserId!==source.principal)throw Error('Immutable weapon swap replay conflict');
    return prior;
   }
   const {terms,inventory,life,stress}=capture(input,o);
   if(hash(terms)!==choice.termsHash||terms.ownerUserId!==source.principal||terms.controlRevision!==life.controlRevision)
    throw Error('Current weapon swap differs from the delivered choice');
   opportunity=terms.opportunity;
   const inventoryAfter=inventory.map(item=>item?.id===input.incomingItemId?{...item,equipped:true}:item?.id===input.outgoingItemId?{...item,equipped:false}:item);
   const lifeAfter=terms.stressCost?{...life,stress:{...life.stress,current:stress.after},revision:life.revision+1}:life;
   saved={id:ref,kind:'native_weapon_swap',campaignId:c,actorId:a,ownerUserId:source.principal,input:terms.input,
    termsHash:choice.termsHash,baseHash:terms.baseHash,revision:terms.inventoryRevision+1,inventoryAfter,
    stressCost:terms.stressCost,lifeAfterHash:hash(lifeAfter),effectsCommitted:true,publicationAuthority:false};
   insert.run(c,ref,JSON.stringify(saved));
   setHead.run(c,headKey(a),JSON.stringify({ref,hash:hash(saved),revision:saved.revision}));
   if(terms.stressCost)db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(lifeAfter),c,a);
   return saved;
  });
 }
 return Object.freeze({projectWeaponInventory:(c,a,u,inventory)=>state(c,a,u,inventory).inventory,
  previewWeaponSwap:preview,commitWeaponSwap:commit});
}
