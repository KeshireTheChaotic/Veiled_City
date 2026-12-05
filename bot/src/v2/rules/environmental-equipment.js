// Veiled City content/PLAYER/MODERN_EQUIPMENT.md: Emergency Ward Strip.
// SRD pp. 48,52: spotlight and Vulnerable. Reuse native spotlight counters;
// the environmental adjudication binds an actual deployed item to delivered fiction.
// No new resource cost, damage, automatic movement, or proximity-based trigger.
import {createHash} from 'node:crypto';
import {narrativeEquipmentProfile} from './narrative-equipment-use.js';
import {armorConditionImmunity} from './srd-armor-profiles.js';
import {readDeliveredNarrative} from '../publication-memory.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const key=(kind,ref)=>'environmental:'+kind+':'+hash(ref);
const read=(db,c,ref)=>{const v=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref);return v?JSON.parse(v.data):null;};
function spotlight(db,c,a){
 const rows=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='spotlight_count' AND json_extract(data,'$.actorId')=?").all(c,a);
 let count=0;
 for(const r of rows){const v=JSON.parse(r.data);if(v.campaignId!==c||v.actorId!==a||r.source!=='spotlight:'+hash([v.encounterId,a])||!Number.isSafeInteger(v.count)||v.count<1)throw Error('Exact spotlight history required');count+=v.count;}
 if(!Number.isSafeInteger(count))throw Error('Spotlight history requires reconciliation');return count;
}
function use(db,c,ref){
 const r=read(db,c,ref),f=r?.fieldUse,p=narrativeEquipmentProfile(f?.name);
 if(r?.id!==ref||r.kind!=='native_equipment_use'||r.campaignId!==c||r.effectsCommitted!==true||r.publicationAuthority!==false||r.input?.useItemId!==f?.itemId||!p?.deploy||Object.entries(p).some(([k,v])=>f[k]!==v)||f.deploymentId!=='deployed:'+hash([f.itemId,r.input.sourceRef])||!r.inventoryAfter?.some(v=>v.id===f.deploymentId&&v.name===f.name&&v.quantity===1&&v.disposition==='deployed'))throw Error('Exact environmental deployment receipt required');
 return r;
}
function placement(db,c,r,narrativeStore=null){
 const p=read(db,c,key('placement',r.id));
 if(p&&(p.kind!=='native_environmental_placement'||p.campaignId!==c||p.useRef!==r.id||p.useHash!==hash(r)||p.id!==key('placement',r.id)||p.effectsCommitted!==true))throw Error('Exact environmental placement required');
 if(p&&narrativeStore){const proof=readDeliveredNarrative(narrativeStore,c,p.sourceRef);if(proof.revision!==p.sourceRevision||proof.receiptHash!==p.receiptHash||proof.audience.scene!==p.sceneId||!proof.audience.recipients.includes(r.ownerUserId)||!proof.text.includes(p.excerpt)||p.anchor&&!p.excerpt.includes(p.anchor))throw Error('Exact environmental placement delivery required');}
 return p;
}
function trigger(db,c,r,p){
 const t=read(db,c,key('trigger',r.id));
 if(t&&(!p||t.kind!=='native_environmental_trigger'||t.campaignId!==c||t.useRef!==r.id||t.useHash!==hash(r)||t.placementHash!==hash(p)||t.id!==key('trigger',r.id)||t.effectsCommitted!==true||t.condition!==r.fieldUse.condition||t.expiry!==r.fieldUse.conditionExpiry))throw Error('Exact environmental trigger required');
 return t;
}
export function readEnvironmentalConditions(db,c,a,kind){
 const rows=db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_environmental_trigger' AND json_extract(data,'$.targetActorId')=?").all(c,a);
 return rows.flatMap(v=>{
  const t=JSON.parse(v.data),r=use(db,c,t.useRef),p=placement(db,c,r);
  if(hash(trigger(db,c,r,p))!==hash(t)||!Number.isSafeInteger(t.castSpotlight)||t.castSpotlight<0||t.targetActorId!==a)throw Error('Exact environmental condition history required');
  if(t.targetKind!==kind||t.immune)return [];
  const count=spotlight(db,c,a);if(count<t.castSpotlight)throw Error('Environmental spotlight ancestry required');
  return [{id:t.id,kind:kind==='pc'?'native_pc_reaction_condition':'native_npc_condition',campaignId:c,sceneId:t.sceneId,actorId:a,targetActorId:a,ownerUserId:t.targetOwnerUserId??null,condition:t.condition,expiry:t.expiry,duration:{until:t.expiry},origin:'environmental_equipment',status:count>t.castSpotlight?'expired':'active',effectsCommitted:true}];
 });
}
export function createEnvironmentalEquipment(db,tx){
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 function candidates(c,scene,narrativeStore=null,deliveredText=null){
  return db.prepare("SELECT source FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_equipment_use' AND json_extract(data,'$.fieldUse.deploy')=1").all(c).flatMap(({source})=>{
   const r=use(db,c,source),p=placement(db,c,r,narrativeStore);if(trigger(db,c,r,p)||read(db,c,key('removed',r.id))||(!p&&r.input.sceneId!==scene)||p&&p.sceneId!==scene&&deliveredText!==null&&(!p.anchor||!deliveredText.includes(p.anchor)))return [];
   return [{ref:r.id,name:r.fieldUse.name,declaration:r.fieldUse.declaration,ownerActorId:r.actorId,placement:p?{ref:p.id,sceneId:p.sceneId,anchor:p.anchor??null,excerpt:p.excerpt}:null,trigger:r.fieldUse.trigger}];
  });
 }
 function record(source,decision,o){
  const c=source.campaign,scene=source.scene,proof=readDeliveredNarrative(o.narrativeStore,c,source.id);
  const check=()=>{o.check();if(!o.sourceAuthority.revalidate(source)||hash(readDeliveredNarrative(o.narrativeStore,c,source.id))!==hash(proof)||proof.revision!==source.revision||proof.audience.scene!==scene)throw Error('Current delivered environmental evidence required');};
  if(!decision||!['place','cross','remove'].includes(decision.kind)||typeof decision.useRef!=='string'||typeof decision.excerpt!=='string'||!decision.excerpt.trim()||proof.text.indexOf(decision.excerpt)<0||proof.text.indexOf(decision.excerpt)!==proof.text.lastIndexOf(decision.excerpt))throw Error('Exact delivered environmental excerpt required');
  return tx(check,()=>{
   const r=use(db,c,decision.useRef),p=placement(db,c,r,o.narrativeStore),t=trigger(db,c,r,p);
   const removed=read(db,c,key('removed',r.id));if(removed)return removed;
   if(t)return t;
   const basis={campaignId:c,sceneId:scene,useRef:r.id,useHash:hash(r),sourceRef:source.id,sourceRevision:source.revision,sourceActorId:source.actors[0],sourcePrincipal:source.principal,receiptHash:proof.receiptHash,excerpt:decision.excerpt,effectsCommitted:true,publicationAuthority:false};
   if(decision.kind==='place'){
    if(p)return p;if(r.input.sceneId!==scene||!source.actors.includes(r.actorId)||source.principal!==r.ownerUserId||Object.keys(decision).sort().join(',')!=='anchor,excerpt,kind,useRef'||typeof decision.anchor!=='string'||!decision.anchor.trim()||decision.anchor.length>256||!decision.excerpt.includes(decision.anchor))throw Error('Exact owner deployment placement required');
    const row={...basis,id:key('placement',r.id),kind:'native_environmental_placement',anchor:decision.anchor};insert.run(c,row.id,JSON.stringify(row));return row;
   }
   // Across scenes, require an explicit reidentification of the exact
   // placed doorway. A shared range or unnamed door cannot transfer a ward.
   if(!p||decision.placementRef!==p.id||p.sceneId!==scene&&(!p.anchor||!decision.excerpt.includes(p.anchor)))throw Error('Exact placed environmental trigger required');
   if(decision.kind==='remove'){
    if(Object.keys(decision).sort().join(',')!=='excerpt,kind,placementRef,useRef')throw Error('Exact environmental removal required');
    const row={...basis,id:key('removed',r.id),kind:'native_environmental_removal',placementHash:hash(p)};insert.run(c,row.id,JSON.stringify(row));return row;
   }
   if(Object.keys(decision).sort().join(',')!=='excerpt,kind,placementRef,targetActorId,useRef'||r.fieldUse.trigger!=='first_hostile_supernatural_crossing'||r.fieldUse.conditionExpiry!=='next_spotlight')throw Error('Exact placed environmental trigger required');
   const actor=o.readActor(c,decision.targetActorId);
   if(!actor||actor.id!==decision.targetActorId||actor.sceneId!==scene||actor.status!=='active'||!['pc','npc'].includes(actor.kind))throw Error('Exact registered crossing creature required');
   const sheet=actor.kind==='pc'?o.readActorSnapshot(c,actor.id):null;
   if(actor.kind==='pc'&&!sheet?.data)throw Error('Exact crossing PC sheet required');
   const row={...basis,id:key('trigger',r.id),kind:'native_environmental_trigger',placementHash:hash(p),targetActorId:actor.id,targetKind:actor.kind,targetOwnerUserId:actor.ownerUserId??null,condition:r.fieldUse.condition,expiry:r.fieldUse.conditionExpiry,castSpotlight:spotlight(db,c,actor.id),immune:!!(sheet&&armorConditionImmunity(sheet.data,r.fieldUse.condition))};
   insert.run(c,row.id,JSON.stringify(row));return row;
  });
 }
 // Owner-visible placement evidence is not proof of its current existence.
 function ownerPlacements(c,a,u,narrativeStore){
  if(!narrativeStore)return [];
  return db.prepare("SELECT source FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_equipment_use' AND json_extract(data,'$.fieldUse.deploy')=1 AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=? ORDER BY rowid DESC").all(c,a,u).flatMap(({source})=>{
   const r=use(db,c,source),p=placement(db,c,r,narrativeStore);if(!p)return [];
   const t=trigger(db,c,r,p)??read(db,c,key('removed',r.id));
   let known=null;
   if(t){const proof=readDeliveredNarrative(narrativeStore,c,t.sourceRef);if(proof.receiptHash!==t.receiptHash||proof.revision!==t.sourceRevision||proof.audience.scene!==t.sceneId||!proof.text.includes(t.excerpt))throw Error('Exact environmental outcome evidence required');if(proof.audience.recipients.includes(u)&&(t.sourceRef===p.sourceRef||t.sourceActorId===a&&t.sourcePrincipal===u))known=t;}
   return [{receipt_ref:r.id,name:r.fieldUse.name,item_ref:r.fieldUse.itemId,subject:p.anchor??p.excerpt,status:known?'application_ended':'last_observed_application',observations:[p.excerpt,...(known?[known.excerpt]:[])],scope:'fiction',source_ref:known?.sourceRef??p.sourceRef}];
  }).slice(0,16);
 }
 return {readEnvironmentalEquipmentCandidates:candidates,recordEnvironmentalEquipment:record,readOwnerEnvironmentalPlacements:ownerPlacements};
}
