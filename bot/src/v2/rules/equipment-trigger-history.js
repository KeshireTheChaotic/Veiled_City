// SRD 2.0 pp. 48-50,53,82-83: one-shot equipment effects share
// source-verified owner use receipts, stacking and committed event boundaries.
import {createHash} from 'node:crypto';
import {narrativeEquipmentProfile} from './narrative-equipment-use.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const readEquipmentTriggerReceipt=(db,c,k)=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,k);return row?JSON.parse(row.data):null;};
function sourceAmount(db,c,a,u,link,until,field){
 const r=readEquipmentTriggerReceipt(db,c,link.ref),p=narrativeEquipmentProfile(r?.fieldUse?.name);
 if(r?.id!==link.ref||hash(r)!==link.hash||r.kind!=='native_equipment_use'||r.campaignId!==c||r.actorId!==a||r.ownerUserId!==u||r.effectsCommitted!==true||r.input?.actorId!==a||r.input?.useItemId!==r.fieldUse?.itemId||p?.until!==until||!Number.isSafeInteger(p[field])||p[field]<1||p[field]!==r.fieldUse[field])throw Error('Exact committed owner equipment trigger source required');
 return p[field];
}
export function equipmentTriggerAmount(db,c,a,u,sources,until,field){
 if(!Array.isArray(sources)||!sources.length||new Set(sources.map(v=>v.ref)).size!==sources.length)throw Error('Exact unique equipment trigger sources required');
 const amount=sources.reduce((n,v)=>n+sourceAmount(db,c,a,u,v,until,field),0);
 if(!Number.isSafeInteger(amount))throw Error('Equipment trigger amount exceeds native arithmetic');
 return amount;
}
export function pendingEquipmentTriggerSources(db,c,a,u,latest,until,field,before=null){
 const rows=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND rowid>? AND json_extract(data,'$.kind')='native_equipment_use' AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=? AND json_extract(data,'$.fieldUse.until')=? AND (? IS NULL OR rowid<?) ORDER BY rowid").all(c,latest,a,u,until,before,before);
 return rows.map(row=>{const link={ref:row.source,hash:hash(JSON.parse(row.data))};sourceAmount(db,c,a,u,link,until,field);return link;});
}


// SRD pp. 49,83: one dose pays for one Experience, not every Experience
// on an action. The committed Experience payment itself consumes the waiver.
const experienceUntil='experience_waiver',experienceField='experienceWaiver';
export function verifyExperiencePayment(db,c,payment){
 const p=payment,b=p?.beforeHope,a=p?.afterHope;
 if(!p||p.kind!=='native_owner_action_experience'||p.campaignId!==c||p.effectsCommitted!==true||p.approval?.hopeCost!==p.hopeSpent||![0,1].includes(p.hopeSpent)||!b||!a||b.actorId!==p.actorId||b.ownerUserId!==p.ownerUserId||b.campaignId!==c||!Number.isSafeInteger(b.hope)||b.hope<p.hopeSpent||hash(a)!==hash(p.hopeSpent?{...b,hope:b.hope-1,revision:b.revision+1}:b))return false;
 if(p.hopeSpent===1)return p.waiver===undefined&&p.approval.waiver===undefined;
 if(!p.waiver||hash(p.waiver)!==hash(p.approval.waiver)||equipmentTriggerAmount(db,c,p.actorId,p.ownerUserId,[p.waiver],experienceUntil,experienceField)!==1)return false;
 const rows=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_owner_action_experience' AND json_extract(data,'$.waiver.ref')=?").all(c,p.waiver.ref);
 if(rows.length!==1||rows[0].source!==p.id||hash(JSON.parse(rows[0].data))!==hash(p))return false;
 const seq=db.prepare("SELECT source,rowid FROM vk3_action_events WHERE campaign=? AND source IN (?,?) ORDER BY rowid").all(c,p.waiver.ref,p.id);
 return seq.length===2&&seq[0].source===p.waiver.ref;
}
export function pendingExperienceWaivers(db,c,a,u){
 const sources=pendingEquipmentTriggerSources(db,c,a,u,0,experienceUntil,experienceField);
 const spent=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_owner_action_experience' AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=? AND json_extract(data,'$.waiver.ref') IS NOT NULL").all(c,a,u);
 const used=new Set();
 for(const row of spent){
  const p=JSON.parse(row.data);
  if(p.id!==row.source||!verifyExperiencePayment(db,c,p)||used.has(p.waiver.ref))throw Error('Exact committed Experience waiver required');
  used.add(p.waiver.ref);
 }
 return sources.filter(v=>!used.has(v.ref));
}
// A zero-cost offer names the precise previously activated dose. A normal
// paid offer retains its historical shape and never silently changes cost.
export const experienceOfferCost=offer=>offer?.waiver?0:1;
export const experienceOfferLabel=offer=>experienceOfferCost(offer)===0?'0 Hope; potion':'1 Hope';
export const experienceIdentity=offer=>({name:offer.name,amount:offer.amount});
