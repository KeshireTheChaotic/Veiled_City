// SRD 2.0 p. 52: completed short or long rests end next-rest effects.
// An interrupted short rest grants no benefits. An interrupted long rest
// is recorded with the short-rest outcome by the native rest controller.
import {createHash} from 'node:crypto';
import {narrativeEquipmentProfile} from './narrative-equipment-use.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const restReceiptKey=ref=>'party-rest:'+hash(ref);

export function createRestHistory(db){
 const completed=`FROM vk3_action_events
  WHERE campaign=? AND source LIKE 'party-rest:%' AND length(source)=length('party-rest:')+64
   AND json_extract(data,'$.result') IN ('short','long')`;
 const recent=db.prepare(`SELECT source,data ${completed} ORDER BY rowid DESC LIMIT 3`);
 // Veiled City WEIGHTED_LORE_FRAMEWORK.md section 5; legacy
 // frameworks/world/simulation.js commitNpcDirector: a completed downtime
 // cycle is one fictional recall tick, not a fixed elapsed-time unit.
 const cycles=db.prepare(`SELECT source,data ${completed} ORDER BY rowid LIMIT 4097`);
 const latestOwner=db.prepare(`SELECT rowid AS sequence,source,data ${completed}
  AND EXISTS (SELECT 1 FROM json_each(data,'$.actors') AS actor
   WHERE json_extract(actor.value,'$.actorId')=? AND json_extract(actor.value,'$.before.life.ownerUserId')=?)
  AND (? IS NULL OR json_extract(data,'$.result')=?) AND (? IS NULL OR rowid<?)
  ORDER BY rowid DESC LIMIT 1`);
 // SRD p. 83: a feature refresh is a committed owned equipment use,
 // never a completed downtime cycle, resource recovery, or effect expiry.
 const latestRefresh=db.prepare("SELECT rowid AS sequence,source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_equipment_use' AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=? AND json_extract(data,'$.fieldUse.featureRefresh')='long' ORDER BY rowid DESC LIMIT 1");
 function receipt({source,data}){
  const value=JSON.parse(data);
  if(value.kind!=='native_party_rest'||value.id!==source||restReceiptKey(value.input?.restRef)!==source||
   value.inputHash!==hash(value.input)||value.effectsCommitted!==true)throw Error('Exact party rest history required');
  return value;
 }
 function latestForOwner(c,a,u,kind=null,before=null){
  if(kind!==null&&!['short','long'].includes(kind))throw Error('Exact rest expiry kind required');
  const row=latestOwner.get(c,a,u,kind,kind,before,before);
  if(!row)return 0;
  const value=receipt(row);
  const actors=value.actors.filter(actor=>actor.actorId===a);
  if(value.campaignId!==c||actors.length!==1||
   [actors[0].before,actors[0].after].some(state=>state?.life?.actorId!==a||state.life.ownerUserId!==u))
   throw Error('Exact owner rest history required');
  return row.sequence;
 }
 return {
  latestFeatureRefreshForOwner(c,a,u,kind=null){
   const rest=latestForOwner(c,a,u,kind),row=latestRefresh.get(c,a,u);
   if(!row||row.sequence<=rest)return rest;
   const r=JSON.parse(row.data),f=r.fieldUse,p=narrativeEquipmentProfile(f?.name);
   if(r.id!==row.source||r.campaignId!==c||r.actorId!==a||r.ownerUserId!==u||r.kind!=='native_equipment_use'||r.effectsCommitted!==true||r.publicationAuthority!==false||r.input?.campaignId!==c||r.input.actorId!==a||r.input.useItemId!==f?.itemId||r.input.declaration!==f.declaration||p?.featureRefresh!=='long'||p.consume!==true||Object.entries(p).some(([k,v])=>f[k]!==v)||!Number.isSafeInteger(f.remaining)||f.remaining<0||!Array.isArray(r.inventoryAfter)||!/^[a-f0-9]{64}$/.test(r.termsHash??''))throw Error('Exact committed feature refresh required');
   return row.sequence;
  },
  recent(c){return recent.all(c).map(row=>{
   const value=receipt(row);
   if(value.campaignId!==c)throw Error('Exact party rest history required');
   return {result:value.result,receiptHash:hash(value)};
  });},
  completedCycles(c){
   const rows=cycles.all(c);
   if(rows.length>4096)throw Error('Native downtime cycle history requires curation');
   return rows.map(row=>{
    const value=receipt(row);
    if(value.campaignId!==c||value.input.campaignId!==c||typeof value.input.sceneId!=='string')throw Error('Exact campaign downtime cycle required');
    return {kind:'downtime',id:value.id,campaignId:c,sceneId:value.input.sceneId,result:value.result,receiptHash:hash(value)};
   });
  },
  // SRD pp. 52,82: next-long-rest effects survive short rests and
  // interrupted long rests (which settle as short rests).
  latestForOwner
 };
}
