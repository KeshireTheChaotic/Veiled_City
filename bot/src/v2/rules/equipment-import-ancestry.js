// SRD 2.0 pp. 52,74,76: imported ownership does not prove an unused
// rest-limited feature. This is reviewed migration evidence, not a rest,
// an equipment acquisition or a new gameplay rule.
import {createHash} from 'node:crypto';
import {ownedItemStackActivation} from './owned-item-effects.js';
import {equipmentRangeActivationOptions} from './equipment-attachment.js';
import {armorProfile,armorRiskHopeSpendRef} from './srd-armor-profiles.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
export function equipmentImportActivations(inventory){
 if(inventory===undefined)return [];
 if(!Array.isArray(inventory))throw Error('Complete imported equipment inventory required');
 const sources=[];
 for(const item of inventory){
  if(!item||typeof item!=='object')continue;
  const owned=ownedItemStackActivation(item),ranges=equipmentRangeActivationOptions(item);
  const armor=item.category==='armor'&&armorProfile(item)?.riskHopeSpend;
  const entries=[...(owned?[owned]:[]),...ranges,...(armor?[{ref:armorRiskHopeSpendRef,feature:'Blessed',name:item.name,restKind:'long'}]:[])];
  if(entries.length&&(!id(item.id)||inventory.filter(v=>v?.id===item.id).length!==1))throw Error('Exact imported activation item identity required');
  for(const entry of entries)sources.push({ref:entry.ref,itemId:item.id,itemHash:hash(item),name:entry.name,feature:entry.feature,restKind:entry.restKind??null});
 }
 return validateEquipmentImportActivations(sources);
}
export function validateEquipmentImportActivations(sources){
 if(!Array.isArray(sources)||sources.some(v=>!v||Object.keys(v).sort().join(',')!=='feature,itemHash,itemId,name,ref,restKind'||![v.ref,v.itemId,v.name,v.feature].every(id)||!/^[a-f0-9]{64}$/.test(v.itemHash)||!([null,'long'].includes(v.restKind)))||new Set(sources.map(v=>JSON.stringify([v.ref,v.itemId]))).size!==sources.length)throw Error('Exact imported activation identities required');
 return sources;
}
export const equipmentImportReviewKey=a=>'pc-equipment-activation-baseline:'+hash(a);
export function readReviewedEquipmentImports(db,c,a,u){
 const ref=equipmentImportReviewKey(a),row=db.prepare('SELECT rowid AS sequence,data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref);
 if(!row)return null;
 const r=JSON.parse(row.data),s=r.source,v=r.review;
 if(r.id!==ref||r.kind!=='reviewed_pc_equipment_activation_baseline'||r.campaignId!==c||r.actorId!==a||r.ownerUserId!==u||r.effectsCommitted!==true||s?.campaignId!==c||s.actorId!==a||s.ownerUserId!==u||v?.kind!=='human_gm_pc_bootstrap_review'||v.role!=='human_gm'||v.status!=='approved'||v.campaignId!==c||v.actorId!==a||v.ownerUserId!==u||v.controlRevision!==s.controlRevision||v.snapshotHash!==hash(s)||r.activationHash!==hash(s.activationImports))throw Error('Reviewed equipment activation ancestry requires reconciliation');
 // A migration of the identical original reviewed character uses that
 // original import boundary. An intervening effective rest stays effective.
 let sequence=row.sequence;
 if(r.epochRef){
  const old=db.prepare('SELECT rowid AS sequence,data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,r.epochRef),p=old&&JSON.parse(old.data);
  if(!p||r.epochRef!=='pc-bootstrap:'+a||p.id!==r.epochRef||p.kind!=='reviewed_pc_bootstrap'||p.effectsCommitted!==true||hash(p)!==r.epochHash||p.source?.sourceRevision!==s.sourceRevision||p.source.ownerUserId!==u||p.review?.snapshotHash!==hash(p.source)||old.sequence>=sequence)throw Error('Exact original equipment import boundary required');
  sequence=old.sequence;
 }
 return {sequence,sources:validateEquipmentImportActivations(s.activationImports)};
}
export const matchesImportedActivation=(entry,source)=>entry.ref===source.ref&&(source.ref!==armorRiskHopeSpendRef||source.itemId===entry.itemId)&&(source.restKind??null)===entry.restKind;
