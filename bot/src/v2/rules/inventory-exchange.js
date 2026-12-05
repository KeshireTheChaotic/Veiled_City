// SRD 2.0 pp. 55, 72-84, 91: equipment capacity, loot, consumables,
// carried gold, and GM-established availability/prices/rewards.
// Veiled City content/PLAYER/MODERN_EQUIPMENT.md: printed modern profiles.
// The GM chooses actual terms; no default prices or model-authored item stats.
import {inventoryExchangeCatalog} from './inventory-catalog.js';
export {inventoryExchangeCatalog} from './inventory-catalog.js';
import {armorProfile} from './srd-armor-profiles.js';
import {planGoldChange,inventoryExchangeGoldDelta} from './gold-wallet.js';
const normalize=name=>typeof name==='string'?name.replace(/[\u2018\u2019]/g,"'").trim():null;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const carried=v=>!v?.storage&&!v?.disposition;
const nameOf=v=>normalize(typeof v==='string'?v:v?.name);
const validQuantity=v=>Number.isSafeInteger(v)&&v>0;
export function planInventoryExchange(input,inventory,gold,{itemId,canSell=()=>true}={}){
 // Veiled City MODERN_EQUIPMENT.md, Glass Market Scrip; SRD pp. 75-80, 91:
 // non-gold offers use the same inventory ledger, acquisition limits and
 // actual GM-established terms. No exchange rate or automatic redemption.
 if(input?.kind==='barter'){
  if(!exact(input,'handfuls,item,kind,payment_item,payment_name,payment_quantity,quantity,subject')||
    input.handfuls!==0||!id(input.subject)||input.subject.length>100||!id(input.payment_item)||!id(input.payment_name)||
    inventoryExchangeCatalog(input.payment_name)?.name!==input.payment_name||!validQuantity(input.payment_quantity)||
    !Array.isArray(inventory)||new Set(inventory.filter(v=>typeof v==='object'&&v?.id).map(v=>v.id)).size!==inventory.filter(v=>typeof v==='object'&&v?.id).length)throw Error('Exact GM-established barter terms required');
  const matches=inventory.filter(v=>v?.id===input.payment_item),payment=matches[0],entry=inventoryExchangeCatalog(input.payment_name);
  if(matches.length!==1||nameOf(payment)!==entry.name||payment.category!==entry.category||!carried(payment)||payment.active===false||payment.equipped===true||!validQuantity(payment.quantity??1)||input.payment_quantity>(payment.quantity??1)||!canSell(payment))throw Error('Exact available owned barter payment required');
  const remaining=(payment.quantity??1)-input.payment_quantity;
  const after=inventory.flatMap(v=>v!==payment?[v]:remaining?[{...v,quantity:remaining}]:[]);
  if(input.item===null&&input.quantity===0)return {inventoryAfter:after,description:null,source:{house:'content/PLAYER/MODERN_EQUIPMENT.md',page:91},delta:0,afterGold:null};
  return planInventoryExchange({kind:'loot',item:input.item,quantity:input.quantity,handfuls:0,subject:input.subject},after,gold,{itemId,canSell});
 }
 if(!exact(input,'handfuls,item,kind,quantity,subject')||!['purchase','sale','loot','award','service','deposit_gold','withdraw_gold'].includes(input.kind)||
  !Number.isSafeInteger(input.handfuls)||input.handfuls<0||input.handfuls>199||!Number.isSafeInteger(input.quantity)||!id(input.subject)||input.subject.length>100||!input.subject.trim()||
  !Array.isArray(inventory)||new Set(inventory.filter(v=>typeof v==='object'&&v?.id).map(v=>v.id)).size!==inventory.filter(v=>typeof v==='object'&&v?.id).length)
  throw Error('Exact GM-established exchange and canonical inventory required');
 const {kind,handfuls,quantity,item}=input;
 if(['award','service','deposit_gold','withdraw_gold'].includes(kind)){
  if(item!==null||quantity!==0||handfuls<1)throw Error('Gold-only exchange requires a positive amount');
 }else if(!id(item)||!validQuantity(quantity)||kind==='loot'&&handfuls!==0||kind!=='loot'&&handfuls<1)
  throw Error('Exact item quantity and GM-established gold amount required');
 const delta=inventoryExchangeGoldDelta(kind,handfuls);
 const afterGold=delta?planGoldChange(gold,delta):null;
 let after=structuredClone(inventory),description=null,source=null;
 if(kind==='purchase'||kind==='loot'){
  const entry=inventoryExchangeCatalog(item);
  if(!entry||!id(itemId)||after.some(v=>v?.id===itemId))throw Error('Exact printed inventory catalog item required');
  const {page,house,...stats}=entry;
  source=page?{page}:{house};
  if(entry.category==='armor'){
   // SRD p. 55: Armor is not carried in inventory; use established storage
   // and the existing swap to equip a qualified profile.
   if(quantity!==1||!armorProfile(stats))throw Error('Qualified stowed Armor profile required');
   after.push({...stats,id:itemId,equipped:false,storage:'stowed',marked_slots:0});
  }else if(entry.category==='weapon'){
   if(quantity!==1||inventory.some(v=>typeof v==='string'&&/\bd\d+.*\b(?:physical|magic)\b/i.test(v))||
    inventory.filter(v=>v?.weapon_slot&&!v.equipped&&!v.disposition).length>=2)
    throw Error('Available inventory weapon slot required');
   after.push({...stats,id:itemId,equipped:false});
  }else{
   // SRD pp. 76-79: one carried relic; p. 80: five of each consumable.
   const same=inventory.filter(v=>nameOf(v)===entry.name);
   if(same.some(v=>typeof v!=='object'||v.category!==entry.category||!id(v.id)||!validQuantity(v.quantity??1)))
    throw Error('Exact existing item stacks required');
   const count=same.filter(carried).reduce((sum,v)=>sum+(v.quantity??1),0);
   if(entry.category==='consumable'&&count+quantity>5)throw Error('Carried consumable limit is five of each');
   if(entry.category==='item'&&/\bRelic$/.test(entry.name)&&
    (quantity!==1||inventory.some(v=>carried(v)&&/\bRelic$/.test(nameOf(v)??''))))throw Error('Only one carried relic allowed');
   if(!Number.isSafeInteger(count+quantity))throw Error('Inventory quantity exceeds safe capacity');
   after.push({...stats,id:itemId,quantity});
  }
  description=entry.name;
 }else if(kind==='sale'){
  const matches=inventory.filter(v=>v?.id===item),v=matches[0];
  if(matches.length!==1||!id(v.name)||v.equipped===true||v.disposition||
   (v.storage&&!(v.category==='armor'&&v.storage==='stowed'))||
   !validQuantity(v.quantity??1)||quantity>(v.quantity??1)||!canSell(v))
    throw Error('Exact available owned unequipped item required for sale');
  after=after.flatMap(entry=>entry?.id!==item?[entry]:(v.quantity??1)>quantity?[{...entry,quantity:(v.quantity??1)-quantity}]:[]);
  description=v.name;
 }
 return {inventoryAfter:after,description,source,delta,afterGold};
}
