// SRD 2.0 pp. 55, 75-84: existing property remains owned when stored.
// Reviewed import is a migration of the existing character, not acquisition,
// a new carrying capacity, a new rest, or an AI-GM gameplay approval.
import {createHash} from 'node:crypto';
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from './inventory-catalog.js';
import {validateRestEquipmentSelection} from './rest-equipment-selection.js';
import {armorProfile} from './srd-armor-profiles.js';
import {equipmentAttachment,equipmentAttackTraits,equipmentRangeAttachments} from './equipment-attachment.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.trim().length>0&&v.length<=256;
const qty=v=>Number.isSafeInteger(v)&&v>0;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const label=v=>v.trim().toLowerCase();
export const storageImportHash=data=>hash([data?.stored_inventory,data?.stored_gold]);
export function hasStorageImport(data){
 for(const k of ['stored_inventory','stored_gold'])if(data?.[k]!==undefined&&!Array.isArray(data[k]))throw Error('Malformed imported stored property requires reviewed native reconciliation');
 return Boolean(data?.stored_inventory?.length||data?.stored_gold?.length);
}
export function resolveStorageIdentity(w,name,ref=null){
 if(w?.complete!==true||!Array.isArray(w.entities)||!id(name))throw Error('Complete native storage location scope required');
 const matches=w.entities.filter(e=>e.type==='location'&&e.status==='active'&&e.humanControlled===false&&id(e.name)&&[e.name,...(e.aliases??[])].some(v=>id(v)&&label(v)===label(name)));
 if(matches.length!==1||!id(matches[0].id)||ref!==null&&matches[0].id!==ref)throw Error('Exact unambiguous established storage location required');
 return {ref:matches[0].id,name:matches[0].name};
}
function validateItem(item){
 if(!id(item?.id)||!id(item.name)||!qty(item.quantity??1)||item.equipped===true||item.active===false||item.disposition)throw Error('Exact owned stored item required');
 const printed=inventoryExchangeCatalog(item.name),allowed=new Set(['id','name','category','quantity','equipped']);
 if(!printed){
  if(item.category!=='mundane'||Object.keys(item).some(k=>!allowed.has(k)))throw Error('Unknown imported equipment requires source reconciliation');
  return;
 }
 if(item.name!==printed.name||item.category!==printed.category)throw Error('Exact printed stored equipment required');
 for(const k of Object.keys(printed))if(!['page','house'].includes(k))allowed.add(k);
 if(printed.category==='weapon'){
  if(item.equipped!==false||(item.quantity??1)!==1||!printedWeaponFeatureDeclarationsMatch(item,printed)||['tier','weapon_slot','hands','trait','range','damage_die','damage_modifier','damage_type'].some(k=>item[k]!==printed[k]))throw Error('Exact printed stored weapon required');
  for(const k of ['attachment','traitAttachments','rangeAttachments','feature','features'])allowed.add(k);
  equipmentAttachment(item);equipmentAttackTraits(item);equipmentRangeAttachments(item);
  // Veiled City MODERN_EQUIPMENT.md: preserve reviewed selected material with its weapon.
  if(validateRestEquipmentSelection(item))allowed.add('restSelection');
 }else if(printed.category==='armor'){
  const p=armorProfile(item);
  if(!p||item.equipped!==false||item.storage!=='stowed'||(item.quantity??1)!==1||!Number.isSafeInteger(item.marked_slots)||item.marked_slots<0||item.marked_slots>12)throw Error('Exact printed stored Armor required');
  for(const k of ['storage','marked_slots','attachment'])allowed.add(k);
 }else{
  if(item.name==='Honing Relic'&&item.effectSelection!==undefined){
   if(!exact(item.effectSelection,'kind,name')||item.effectSelection.kind!=='experience'||!id(item.effectSelection.name))throw Error('Exact stored relic selection required');
   allowed.add('effectSelection');
  }
  if(/\bRelic$/.test(item.name)&&(item.quantity??1)!==1)throw Error('Exact stored relic quantity required');
 }
 if(Object.keys(item).some(k=>!allowed.has(k)))throw Error('Unqualified imported equipment metadata requires reconciliation');
}
export function validateStorageBaseline(v){
 if(!exact(v,'gold,importHash,items')||!/^[a-f0-9]{64}$/.test(v.importHash)||!Array.isArray(v.items)||!Array.isArray(v.gold))throw Error('Exact reviewed storage baseline required');
 for(const row of v.items){
  if(!exact(row,'item,location,locationRef')||!id(row.location)||!id(row.locationRef))throw Error('Exact stored item location required');
  validateItem(row.item);
 }
 for(const row of v.gold)if(!exact(row,'handfuls,location,locationRef')||!id(row.location)||!id(row.locationRef)||!qty(row.handfuls))throw Error('Exact stored gold balance required');
 if(new Set(v.items.map(r=>r.item.id)).size!==v.items.length||new Set(v.gold.map(r=>r.locationRef)).size!==v.gold.length)throw Error('Duplicate imported stored property requires reconciliation');
 return v;
}
export function prepareStorageBaseline(data,world,inventory=data.inventory){
 if(!hasStorageImport(data))return null;
 if(!Array.isArray(inventory))throw Error('Complete carried inventory required for storage review');
 const location=r=>{if(!id(r?.location)||r.locationRef!==undefined&&!id(r.locationRef))throw Error('Exact stored property location required');const loc=resolveStorageIdentity(world,r.location,r.locationRef??null);return {location:loc.name,locationRef:loc.ref};};
 const items=(data.stored_inventory??[]).map(r=>{if(!exact(r,Object.hasOwn(r??{},'locationRef')?'item,location,locationRef':'item,location'))throw Error('Exact imported stored item required');return {...location(r),item:structuredClone(r.item)};});
 const gold=(data.stored_gold??[]).map(r=>{if(!exact(r,Object.hasOwn(r??{},'locationRef')?'handfuls,location,locationRef':'handfuls,location'))throw Error('Exact imported stored gold required');return {...location(r),handfuls:r.handfuls};});
 const result=validateStorageBaseline({importHash:storageImportHash(data),items,gold});
 if(items.some(r=>inventory.some(i=>i?.id===r.item.id)))throw Error('Stored property duplicates carried inventory');
 return result;
}
// The reviewed PC bootstrap's own immutable receipt is the baseline; heads
// created by later inventory/wallet settlements supersede it, including zero.
export const storageReviewKey=a=>'pc-storage-baseline:'+hash(a);
export function readReviewedStorage(db,c,a,u){
 const ref=storageReviewKey(a),row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref);
 if(!row)return null;
 const r=JSON.parse(row.data),s=r.source,v=r.review;
 if(r.id!==ref||r.kind!=='reviewed_pc_storage_baseline'||r.campaignId!==c||r.actorId!==a||r.ownerUserId!==u||r.effectsCommitted!==true||s?.campaignId!==c||s.actorId!==a||s.ownerUserId!==u||v?.kind!=='human_gm_pc_bootstrap_review'||v.role!=='human_gm'||v.status!=='approved'||v.campaignId!==c||v.actorId!==a||v.ownerUserId!==u||v.controlRevision!==s.controlRevision||v.snapshotHash!==hash(s)||r.storageHash!==hash(s.storage))throw Error('Reviewed stored property requires reconciliation');
 return validateStorageBaseline(s.storage);
}
