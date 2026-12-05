// SRD 2.0 pp. 55, 76, 80, 84: equipment limits, stored items (Infinite Bag
// example), consumable capacity, and off-character gold. Storage is a
// GM-established accessible place, not a new capacity or acquisition rule.
import {createHash} from 'node:crypto';
import {armorProfile} from './srd-armor-profiles.js';
import {hasStorageImport,storageImportHash,readReviewedStorage,resolveStorageIdentity} from './storage-baseline.js';
import {ownedItemStackActivation,qualifiedPassiveItemStack} from './owned-item-effects.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.trim()&&v.length<=256;
const qty=v=>Number.isSafeInteger(v)&&v>0;
const location=v=>v.trim().toLowerCase();
const carried=v=>!v?.storage&&!v?.disposition;
const nameOf=v=>(typeof v==='string'?v:v?.name)?.replace(/[\u2018\u2019]/g,"'").trim();
export const itemStorageKind=kind=>kind==='store_item'||kind==='retrieve_item';
export const storageLocationKind=kind=>itemStorageKind(kind)||kind==='deposit_gold'||kind==='withdraw_gold';
// SRD pp. 55,76,84: imported off-character property is not carried or a new
// acquisition. Hold populated legacy storage until a reviewed baseline exists.
export function assertStorageImportReconciled(data,baseline=null){
 const populated=hasStorageImport(data);
 if((populated||baseline)&&baseline?.importHash!==storageImportHash(data))throw Error('Imported stored property requires reviewed native reconciliation');
}
// SRD pp. 55, 76, 84, 91: the GM establishes where property can be stored.
// Use the existing world identity, not a name-derived entity or an access grant.
export function resolveStorageLocation(input,readWorld){
 if(!storageLocationKind(input.exchange.kind))return null;
 if(typeof readWorld!=='function'||!id(input.exchange.subject))throw Error('Established storage location required');
 const w=readWorld(input.campaignId,input.sceneId);
 if(w?.campaignId!==input.campaignId||w.sceneId!==input.sceneId||w.complete!==true||!Array.isArray(w.entities))throw Error('Complete native storage location scope required');
 const loc=resolveStorageIdentity(w,input.exchange.subject),entity=w.entities.find(e=>e.id===loc.ref);
 // SRD p.84: an old location label can resolve to the same established vault.
 // Only use aliases whose current identity is unambiguous; never merge two balances.
 const aliases=(entity.aliases??[]).filter(name=>{try{return resolveStorageIdentity(w,name).ref===loc.ref;}catch{return false;}});
 return {...loc,...(aliases.length?{aliases}: {})};
}

export function planInventoryStorage(input,inventory,stored,{itemId,canStore=()=>true,storageLocation=null,splitActivation=null}={}){
 if(!input||Object.keys(input).sort().join(',')!=='handfuls,item,kind,quantity,subject'||!itemStorageKind(input.kind)||input.handfuls!==0||!id(input.subject)||input.subject.length>100||!id(input.item)||!qty(input.quantity)||
 !Array.isArray(inventory)||!Array.isArray(stored))throw Error('Exact item storage terms required');
 const storing=input.kind==='store_item',source=storing?inventory:stored,dest=storing?stored:inventory;
 const matches=source.filter(v=>(storing?v:v.item)?.id===input.item),record=matches[0],item=storing?record:record?.item;
 if(matches.length!==1||!id(item?.id)||!id(item?.name)||item.equipped===true||item.disposition||item.active===false||
 (item.storage&&!(item.category==='armor'&&item.storage==='stowed'))||!qty(item.quantity??1)||input.quantity>(item.quantity??1)||
 (!storing&&(record.locationRef?record.locationRef!==storageLocation?.ref:![storageLocation?.name??input.subject,...(storageLocation?.aliases??[])].some(label=>location(record.location)===location(label))))||
 (storing&&!canStore(item)))throw Error('Exact available item at the established location required');
 const remaining=(item.quantity??1)-input.quantity,partial=remaining>0;
 // SRD pp. 52-53,75-76: identical reusable units may be separated, but
 // separation is not a rest or a new source of limited activations.
 const moved=partial?{...item,id:itemId,quantity:input.quantity}:structuredClone(item);
 let activationSplit=null;
 if(partial){
  if(!id(itemId)||Object.keys(item).some(k=>!['id','name','category','quantity','equipped','active'].includes(k)))throw Error('Partial storage of this item identity requires reconciliation');
  const activation=ownedItemStackActivation(item);
  if(activation){
   if(typeof splitActivation!=='function')throw Error('Exact reusable activation ancestry required');
   activationSplit=splitActivation(activation,ownedItemStackActivation({...item,quantity:remaining}),ownedItemStackActivation(moved));
  }else if(!['consumable','mundane'].includes(item.category)&&!qualifiedPassiveItemStack(item))throw Error('Partial storage of this item identity requires reconciliation');
 }
 if(dest.some(v=>(storing?v.item:v)?.id===moved.id)||partial&&source.some(v=>(storing?v:v.item)?.id===itemId))throw Error('Duplicate storage item identity');
 if(!storing){
  if(item.category==='armor'&&!armorProfile(item))throw Error('Qualified stowed Armor required');
  if(item.weapon_slot&&(input.quantity!==1||inventory.some(v=>typeof v==='string'&&/\bd\d+.*\b(?:physical|magic)\b/i.test(v))||
   inventory.filter(v=>v?.weapon_slot&&!v.equipped&&!v.disposition).length>=2))throw Error('Available inventory weapon slot required');
  const same=inventory.filter(v=>carried(v)&&nameOf(v)===nameOf(item));
  if(item.category==='consumable'&&(same.some(v=>v.category!=='consumable'||!qty(v.quantity??1))||same.reduce((n,v)=>n+(v.quantity??1),0)+input.quantity>5))throw Error('Carried consumable limit is five of each');
  if(item.category==='item'&&/\bRelic$/.test(item.name)&&(input.quantity!==1||inventory.some(v=>carried(v)&&/\bRelic$/.test(nameOf(v)??''))))throw Error('Only one carried relic allowed');
 }
 const reduced=source.flatMap(v=>v!==record?[v]:remaining?[storing?{...item,quantity:remaining}:{...record,...(storageLocation?{location:storageLocation.name,locationRef:storageLocation.ref}:{}),item:{...item,quantity:remaining}}]:[]);
 return {inventoryAfter:storing?reduced:[...inventory,moved],storedAfter:storing?[...stored,{location:storageLocation?.name??input.subject.trim(),...(storageLocation?{locationRef:storageLocation.ref}:{}),item:moved}]:reduced,description:item.name,...(activationSplit?{activationSplit}:{})};
}

// Same action-event database and transaction as ordinary inventory changes.
export function createInventoryStorage(db){
 const key=a=>'off-character-items:'+hash(a),select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const read=(c,k)=>{const row=select.get(c,k);return row?JSON.parse(row.data):null;};
 const write=db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)');
 function project(c,a,u){
  const head=read(c,key(a));if(!head)return readReviewedStorage(db,c,a,u)?.items??[];
  const row=read(c,head.ref),detail=row?.exchange?.itemStorage;
  if(row?.id!==head.ref||hash(row)!==head.hash||row.campaignId!==c||row.actorId!==a||row.ownerUserId!==u||row.kind!=='native_inventory_exchange'||row.effectsCommitted!==true||
   !itemStorageKind(row.input?.exchange?.kind)||!Array.isArray(detail?.after)||!detail.after.every(v=>id(v.location)&&id(v.item?.id)&&(v.locationRef===undefined||id(v.locationRef)))||
   new Set(detail.after.map(v=>v.item.id)).size!==detail.after.length)throw Error('Stored item history requires reconciliation');
  return detail.after;
 }
 function settle(receipt){
  const {campaignId:c,actorId:a,ownerUserId:u,exchange:{itemStorage:detail}}=receipt;
  if(!detail||hash(project(c,a,u))!==detail.beforeHash||hash(read(c,receipt.id))!==hash(receipt))throw Error('Current exact stored item balance required');
  write.run(c,key(a),JSON.stringify({ref:receipt.id,hash:hash(receipt)}));
 }
 return {project,settle};
}
