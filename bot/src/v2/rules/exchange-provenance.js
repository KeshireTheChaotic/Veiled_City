// SRD 2.0 pp. 75, 80, 91: the GM establishes available loot, stock and
// actual prices. A finite lot is an exact GM-authored batch of terms, not
// a universal merchant inventory, price, refill schedule, or loot rule.
import {createHash} from 'node:crypto';
import {inventoryExchangeCatalog} from './inventory-catalog.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.trim().length>0&&v.length<=256;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
export const requiresExchangeLot=kind=>['purchase','loot','award','barter'].includes(kind);
// Veiled City MODERN_EQUIPMENT.md, Glass Market Scrip; SRD p. 91:
// a vendor may establish an actual non-gold offer, never a fixed conversion.
export function validateExchangeLot(lot){
 const barter=lot?.kind==='barter';
 if(!exact(lot,barter?'actor_ref,claims,handfuls,item,kind,payment_name,payment_quantity,quantity,subject':'actor_ref,claims,handfuls,item,kind,quantity,subject')||!requiresExchangeLot(lot.kind)||
 !id(lot.subject)||lot.subject.length>100||lot.actor_ref!==null&&!id(lot.actor_ref)||
 !Number.isSafeInteger(lot.claims)||lot.claims<1||!Number.isSafeInteger(lot.handfuls)||lot.handfuls<0||lot.handfuls>199||
 !Number.isSafeInteger(lot.quantity)||lot.quantity<0||
 (barter?(!id(lot.payment_name)||inventoryExchangeCatalog(lot.payment_name)?.name!==lot.payment_name||!Number.isSafeInteger(lot.payment_quantity)||lot.payment_quantity<1||lot.handfuls!==0||
   (lot.item===null?lot.quantity!==0:!id(lot.item)||inventoryExchangeCatalog(lot.item)?.name!==lot.item||lot.quantity<1)):
  lot.kind==='award'?(lot.item!==null||lot.quantity!==0||lot.handfuls<1):
  (!id(lot.item)||inventoryExchangeCatalog(lot.item)?.name!==lot.item||lot.quantity<1||
    (lot.kind==='purchase'?lot.handfuls<1:lot.handfuls!==0))))
 throw Error('Exact GM-authored finite exchange lot required');
 return structuredClone(lot);
}
export const lotTerms=lot=>({kind:lot.kind,item:lot.item,quantity:lot.quantity,handfuls:lot.handfuls,subject:lot.subject,...(lot.kind==='barter'?{payment_name:lot.payment_name,payment_quantity:lot.payment_quantity}:{})});
const matches=(x,y)=>['kind','item','quantity','handfuls','subject',...(x.kind==='barter'||y.kind==='barter'?['payment_name','payment_quantity']:[])].every(k=>x[k]===y[k]);

// Read the existing complete native world snapshot, never model-supplied
// stock or a player-authored claim. Actor eligibility and access are distinct.
function resolve(input,readWorld){
 const {campaignId:c,sceneId:s,actorId:a,worldLotRef:ref,exchange}=input;
 if(!id(ref)||typeof readWorld!=='function')throw Error('Existing independent GM exchange lot required');
 const world=readWorld(c,s);
 if(world?.campaignId!==c||world.sceneId!==s||world.complete!==true||!Array.isArray(world.records)||!Array.isArray(world.entities))throw Error('Current complete GM exchange world required');
 const records=world.records.filter(v=>v.id===ref),r=records[0],lot=validateExchangeLot(r?.attributes?.exchange_lot);
 const entities=world.entities.filter(v=>v.id===r.subjectRef),entity=entities[0];
 if(records.length!==1||r.kind!=='observation'||r.status!=='active'||!id(r.revision)||!id(r.evidenceRef)||!/^[a-f0-9]{64}$/.test(r.contentHash)||
 entities.length!==1||!['npc','location'].includes(entity.type)||entity.status!=='active'||entity.humanControlled!==false||
 lot.actor_ref!==null&&lot.actor_ref!==a||!matches(lotTerms(lot),exchange))throw Error('Exact available GM exchange lot and recipient required');
 return {ref,revision:r.revision,subjectRef:r.subjectRef,evidenceRef:r.evidenceRef,contentHash:r.contentHash,lot};
}
export function createExchangeProvenance(db){
 const history=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_inventory_exchange' AND json_extract(data,'$.exchange.worldLot.ref')=? ORDER BY rowid");
 function count(c,basis){
  const rows=history.all(c,basis.ref);
  for(const [i,{source,data}] of rows.entries()){
   const row=JSON.parse(data),detail=row.exchange?.worldLot;
   if(row.id!==source||row.campaignId!==c||row.kind!=='native_inventory_exchange'||row.effectsCommitted!==true||
    row.input?.worldLotRef!==basis.ref||!matches(row.input.exchange,lotTerms(basis.lot))||
    hash(detail)!==hash({...basis,used:i})||basis.lot.actor_ref!==null&&row.actorId!==basis.lot.actor_ref)
    throw Error('Finite exchange history requires reconciliation');
  }
  return rows.length;
 }
 function preview(input,readWorld){
  if(!requiresExchangeLot(input.exchange.kind)){if(input.worldLotRef!==undefined)throw Error('Unexpected exchange lot');return null;}
  const basis=resolve(input,readWorld),used=count(input.campaignId,basis);
  if(used>=basis.lot.claims)throw Error('GM exchange lot exhausted');
  return {...basis,used};
 }
 function verify(receipt,readWorld){
  const detail=receipt.exchange.worldLot,basis=resolve(receipt.input,readWorld);
  if(!detail||hash(detail)!==hash({...basis,used:detail.used})||count(receipt.campaignId,basis)!==detail.used+1||detail.used>=basis.lot.claims)throw Error('Finite exchange settlement changed');
 }
 return {preview,verify};
}
