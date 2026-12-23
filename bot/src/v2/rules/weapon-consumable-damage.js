// Rule reference (native audit):
// SRD 2.0 pp. 80-84: consumables
// pp. 47-50: rolls and resources
// p. 53: spending/stacking.
import {createHash} from 'node:crypto';
import {consumableDamageCoating} from './srd-consumable-effects.js';
import {createRestHistory} from './rest-history.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key=(actor,item)=>'weapon-consumable-pending:'+hash([actor,item]);
// SRD pp. 50,53,80-81: retain every pending dose, preserving single-dose receipts.
const linksOf=row=>{
 if(!row)return [];
 const links=Object.hasOwn(row,'links')?row.links:[{ref:row.ref,hash:row.hash}];
 if(!Array.isArray(links)||!links.length||links.some(v=>!v||Object.keys(v).sort().join(',')!=='hash,ref'||typeof v.ref!=='string'||!v.ref||!(/^[a-f0-9]{64}$/.test(v.hash)))||new Set(links.map(v=>v.ref)).size!==links.length)throw Error('Exact weapon coating history requires reconciliation');
 return links;
};
const same=(row,coating)=>hash(linksOf(row))===hash((coating.doses??[coating]).map(({ref,hash})=>({ref,hash})));

/** A source-qualified attachment to one owned weapon until its next damage roll. */
export function createWeaponConsumableDamage(db){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const update=db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?');
 const remove=db.prepare('DELETE FROM vk3_action_events WHERE campaign=? AND source=?');
 const read=(c,k)=>{const row=select.get(c,k);return row?JSON.parse(row.data):null;};
 const restHistory=createRestHistory(db);
 // SRD pp. 52,82: a rest-limited damage-type replacement is not a
 // next-damage-roll die. Read the committed owner/weapon use history.
 const conversionRows=db.prepare("SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_consumable_use' AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=? AND json_extract(data,'$.consumable.coating.itemId')=? AND json_extract(data,'$.consumable.coating.until')='rest' AND rowid>? AND (? IS NULL OR rowid<?) ORDER BY rowid");
 function conversionSource(c,a,u,item,receipt){
  const rule=consumableDamageCoating(receipt?.consumable?.name),use=receipt?.consumable;
  if(!rule?.replacementDamageType||rule.until!=='rest'||receipt.kind!=='native_consumable_use'||receipt.campaignId!==c||receipt.actorId!==a||receipt.ownerUserId!==u||receipt.effectsCommitted!==true||receipt.publicationAuthority!==false||receipt.input?.weaponItemId!==item.id||receipt.input.actorId!==a||receipt.input.campaignId!==c||rule.damageType!==item.damage_type||hash(use.coating)!==hash({...rule,itemId:item.id,name:item.name}))throw Error('Exact rest-limited weapon coating required');
  return {...use.coating,ref:receipt.id,hash:hash(receipt)};
 }
 function inspectConversion(c,actor,item,before=null){
  if(!item?.id)return null;
  const rows=conversionRows.all(c,actor.actorId,actor.ownerUserId,item.id,restHistory.latestForOwner(c,actor.actorId,actor.ownerUserId,null,before),before,before);
  const sources=rows.map(row=>{const receipt=JSON.parse(row.data);if(receipt.id!==row.source)throw Error('Exact weapon conversion receipt required');return conversionSource(c,actor.actorId,actor.ownerUserId,item,receipt);});
  if(!sources.length)return null;
  const type=sources[0].replacementDamageType;
  if(sources.some(v=>v.replacementDamageType!==type))throw Error('Conflicting weapon damage type replacements require reconciliation');
  return {damageType:type,sources};
 }
 function verifyConversion(c,a,u,weapon,conversion){
  if(!conversion?.sources?.length||new Set(conversion.sources.map(v=>v.ref)).size!==conversion.sources.length)throw Error('Exact weapon conversion sources required');
  const item={id:conversion.sources[0].itemId,name:weapon.name,damage_type:weapon.damageType};
  for(const link of conversion.sources){
   const receipt=read(c,link.ref);
   if(receipt?.id!==link.ref||hash(conversionSource(c,a,u,item,receipt))!==hash(link)||link.replacementDamageType!==conversion.damageType)throw Error('Exact weapon conversion ancestry required');
  }
  return true;
 }
 function activate(receipt){
  const {campaignId:c,actorId:a,consumable}=receipt;
  const item=receipt.inventoryAfter?.find(v=>v?.id===consumable.coating.itemId)??{id:consumable.coating.itemId,name:consumable.coating.name,damage_type:consumable.coating.damageType},actor={actorId:a,ownerUserId:receipt.ownerUserId,controlRevision:consumable.controlRevision};
  if(consumable.coating.until==='rest'){
   if(!inspectConversion(c,actor,item)?.sources.some(v=>v.ref===receipt.id&&v.hash===hash(receipt)))throw Error('Exact committed rest-limited coating required');
   return;
  }
  const k=key(a,item.id),prior=read(c,k);
  inspect(c,actor,item);
  const links=linksOf(prior);
  if(links.some(v=>v.ref===receipt.id))throw Error('Weapon coating dose already pending');
  const next=[...links,{ref:receipt.id,hash:hash(receipt)}],after={...(next.length===1?next[0]:{links:next}),heldBy:null};
  verify(c,actor,item,after);
  if(prior)update.run(JSON.stringify(after),c,k);else insert.run(c,k,JSON.stringify(after));
 }
 function inspect(c,actor,item,q=null){
  if(!item?.id)return null;
  const link=read(c,key(actor.actorId,item.id));
  return verify(c,actor,item,link,q);
 }
 function verify(c,actor,item,row,q=null){
  if(!row)return null;
  if(row.heldBy&&row.heldBy!==q)throw Error('Weapon damage attempt is held for reconciliation');
  const doses=linksOf(row).map(link=>{
  const receipt=read(c,link.ref),use=receipt?.consumable,rule=consumableDamageCoating(use?.name);
  // SRD pp. 80-82: these printed bonus dice are additions to the
  // weapon's next damage roll, not independently typed damage.
  // The required weapon type is checked at application. Retain exact
  // historical qualification even if a type conversion expires first.
  const qualification=use?.coating?.qualification;
  let eligible=item.damage_type;
  if(qualification){
   const sourceRow=db.prepare('SELECT rowid FROM vk3_action_events WHERE campaign=? AND source=?').get(c,link.ref);
   const actual=sourceRow&&inspectConversion(c,actor,item,sourceRow.rowid);
   if(!actual||hash(actual)!==hash(qualification))throw Error('Exact historical weapon coating type qualification required');
   eligible=actual.damageType;
  }
  if(receipt?.id!==link.ref||hash(receipt)!==link.hash||receipt.kind!=='native_consumable_use'||
   receipt.effectsCommitted!==true||receipt.campaignId!==c||receipt.actorId!==actor.actorId||
   receipt.ownerUserId!==actor.ownerUserId||use?.controlRevision!==actor.controlRevision||
   !rule||rule.until==='rest'||rule.damageType!==eligible||hash(use.coating)!==hash({...rule,itemId:item.id,name:item.name,...(qualification?{qualification}:{})}))
   throw Error('Exact owned weapon coating requires reconciliation');
  return {...use.coating,ref:link.ref,hash:link.hash};
  });
  return doses.length===1?doses[0]:{itemId:item.id,name:item.name,damageType:item.damage_type,doses};
 }
 function pendingReceipt(c,actor,item,ref,receiptHash){
  if(!item?.id)return false;
  const receipt=read(c,ref);
  if(receipt?.consumable?.coating?.until==='rest')return !!inspectConversion(c,actor,item)?.sources.some(v=>v.ref===ref&&v.hash===receiptHash);
  const row=read(c,key(actor.actorId,item.id));
  verify(c,actor,item,row);
  return linksOf(row).some(v=>v.ref===ref&&v.hash===receiptHash);
 }
 function reserve(c,a,coating,q){
  const k=key(a,coating.itemId),link=read(c,k);
  if(!link||link.heldBy||!same(link,coating))throw Error('Exact unused weapon coating required');
  update.run(JSON.stringify({...link,heldBy:q}),c,k);
 }
 function consume(c,a,coating,q){
  const k=key(a,coating.itemId),link=read(c,k);
  if(link?.heldBy!==q||!same(link,coating))throw Error('Exact claimed weapon coating required');
  remove.run(c,k);
 }
 // SRD pp. 80-82: coating evidence belongs to its exact owned weapon.
 // Reuse the same verified pending and rest-limited conversion readers.
 function activeEffectSources(c,actor,inventory){
  const rows=[];
  for(const item of inventory??[]){
   if(!item?.id||!item.damage_type)continue;
   const coating=inspect(c,actor,item),conversion=inspectConversion(c,actor,item);
   for(const [kind,sources] of [['next_weapon_damage',coating?(coating.doses??[coating]):[]],['weapon_until_rest',conversion?.sources??[]]])for(const {ref,hash:sourceHash,...terms} of sources)rows.push({kind,name:read(c,ref).consumable.name,sourceRef:ref,sourceHash,terms});
  }
  if(new Set(rows.map(v=>v.sourceRef)).size!==rows.length)throw Error('Exact distinct owned coating sources required');
  return rows;
 }
 return {available:(c,a,item)=>!read(c,key(a,item)),activate,inspect,inspectConversion,verifyConversion,pendingReceipt,reserve,consume,activeEffectSources};
}
