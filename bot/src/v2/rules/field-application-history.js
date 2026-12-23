// Veiled City content/PLAYER/MODERN_EQUIPMENT.md, Consumables and field gear.
// SRD pp. 80-84: object/area-scoped fictional item effects (Warding Candle,
// Slayer's Salt, Gossip Flower, Bonding Honey); pp. 86-89: GM adjudicates fiction.
// This is a generic evidence ledger, not a second clock, world-state patch,
// actor buff, or automatic discovery. Printed conditions remain GM-qualified.
import {createHash} from 'node:crypto';
import {narrativeEquipmentProfile} from './narrative-equipment-use.js';
import {readDeliveredNarrative} from '../publication-memory.js';
import {createRestHistory} from './rest-history.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const policies=new Map([
 ['Black Salt Ampoule',{scope:'fiction',task:'Record actual invisible footprints or crossings revealed in the Very Close area, or an actual negative result; a few fictional minutes only.'}],
 ['Silver Nitrate Spray',{scope:'scene',task:'Record the exact small object or Melee weapon actually treated with silver; no damage modifier.'}],
 ['Cold-Iron Nails',{scope:'fiction',task:'Record the actual prepared Very Close anti-fae boundary; inconvenience, not absolute exclusion of powerful entities.'}],
 ['Ghost Battery',{scope:'scene',task:'Record the exact supernatural or Signal device actually powered; one device for the scene.'}],
 ['Burner Phone',{scope:'history',task:'Record the actual handset used and the established connection, if any. Do not infer a connection before use.'}],
 ["Mourner's Candle",{scope:'fiction',task:'Identify the exact candle as subject, not the ghost. Record actual lit or extinguished state; nearby ghosts may manifest visibly only by their own choice.'}],
 ['Static Coin',{scope:'history',task:'Record the actual flip and result; edge-up only for an active concealed transmitter within Very Close. No automatic identification.'}],
 // SRD pp. 80-84: the existing delivered application ledger captures
 // actual fictional subjects and outcomes; rest expiry uses native rest
 // receipts, while elapsed fictional minutes/hours remain GM-adjudicated.
 ['Gill Salve',{page:80,scope:'fiction',duration:'level_minutes',task:'Record application to the owner neck and actual underwater breathing permission; duration is the level at activation in fictional minutes.'}],
 ['Acidpaste',{page:81,scope:'history',task:'Record the actual wall or other surface eaten away in bright flashes. Do not invent a passage, structural collapse, or creature damage.'}],
 ['Featherbone',{page:81,scope:'fiction',duration:'level_minutes',task:'Record the owner controlling falling speed for their level at activation in fictional minutes; no automatic relocation or damage immunity.'}],
 ['Wingsprout',{page:81,scope:'fiction',duration:'level_minutes',task:'Record the owner gaining magic wings and flight for their level at activation in fictional minutes. Flight is not permission to move without the normal movement adjudication.'}],
 ['Bridge Seed',{page:81,scope:'fiction',rest:'short',task:'Record actual climbable vines from the owner to the chosen point within Far; dissipate on the next completed short rest. Do not move the owner automatically.'}],
 ['Bonding Honey',{page:81,scope:'history',task:'Record both exact objects permanently glued together; identify them in the subject. Do not invent an unobserved target or an additional restriction.'}],
 ['Warding Candle',{page:82,scope:'fiction',duration:60,task:'Record the actual lit candle and Close halo. For one fictional hour, creatures outside with ill intent toward a creature inside cannot enter. Do not infer ill intent from identity or proximity.'}],
 ['Verglasian Seed',{page:82,scope:'history',task:'Record the actual area of water instantly frozen, no larger than Close. Do not invent a creature condition, damage, or terrain beyond the established effect.'}],
 ['Packet of Space Dust',{page:82,scope:'fiction',duration:60,task:'Record the exact covered objects, no more than the contents of a picnic basket; lighter than air for one fictional hour. Do not infer movement.'}],
 ["Deathseer's Powder",{page:82,scope:'history',task:'Record the actual spectral reprise of the last minute of the identified recently deceased corpse. Use only GM-established events; do not invent knowledge from the declaration.'}],
 ["Slayer's Salt",{page:82,scope:'fiction',task:'Record the exact salt line on a windowsill or threshold. Undead cannot cross it until broken; record a break only when established.'}],
 ['Glowmoss Mushroom',{page:82,scope:'fiction',rest:'long',task:'Record the exact pieces broken from the mushroom and their bright blue glow until the owner next completes a long rest.'}],
 ['Instant Camp',{page:82,scope:'fiction',rest:'long',task:'Record the actual unfolded tent, safely housing at most six people. It collapses at the end of the owner next long rest. Do not place characters inside automatically.'}],
 ['Gossip Flower',{page:82,scope:'fiction',task:'Record the flower planted in soil. It records what it actually hears for up to one week; when plucked it recites in real time and withers. Record only GM-established audible speech, never private or invented testimony. The recording limit does not itself establish withering.'}],
 ["Stonemason's Fortune",{page:82,scope:'history',task:'Record the actual solid stone wall created where the brick was thrown on the ground, 6 feet tall, 10 feet wide, 2 feet deep. Do not assign unprinted cover, damage, or movement.'}],
 ['Sunlight Orb',{page:83,scope:'fiction',duration:1440,task:'Record the actual area within Very Far appearing as sunlit daytime for 24 fictional hours; no actual change of time, sunlight damage, or sunrise.'}],
 ['Moonlight Orb',{page:83,scope:'fiction',duration:1440,task:'Record the actual area within Very Far appearing as moonlit nighttime for 24 fictional hours; no actual change of time or sunset.'}],
 ["Psychopomp's Shroud",{page:83,scope:'fiction',task:'Record the shroud on the exact recently deceased corpse and spirit serving as spectral assistant until next sunrise, then departing with the shroud. No invented testimony or player control of the spirit.'}],
 ['Phial of Deep Ink',{page:83,scope:'fiction',duration:60,task:'Record the owner transformed into a roughly same-sized cephalopod with rubbery skin, soft bones, underwater breathing and eight total limbs for one fictional hour.'}],
 ['Quintessential Severant',{page:84,scope:'history',task:'Record the exact magical or metaphysical bond actually cut and blade shattering. Do not remove arbitrary conditions, contracts, or protected canon by assertion.'}],
 ["Necroprancer's Bell",{page:84,scope:'fiction',task:'Record the actual skeletal steed summoned by breaking the bell against the ground; it serves the owner until next sunrise. Do not invent combat statistics or movement.'}]
]);
const normalize=v=>typeof v==='string'?v.replace(/[\u2018\u2019]/g,"'"):v;
const profile=r=>policies.get(normalize(r?.fieldUse?.name));
// SRD pp. 80-83: capture level-scaled duration at use, not at later
// observation or advancement. This is not a clock or a scene counter.
export function fieldApplicationDuration(name,level){
 const p=policies.get(normalize(name));
 if(!p?.duration)return null;
 if(p.duration==='level_minutes'&&(!Number.isSafeInteger(level)||level<1||level>10))throw Error('Exact equipment activation level required');
 return {minutes:p.duration==='level_minutes'?level:p.duration,...(p.duration==='level_minutes'?{level}:{})};
}
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
export function createFieldApplicationHistory(db,tx){
 const rests=createRestHistory(db);
 const lookup=db.prepare('SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND source=?');
 const uses=db.prepare("SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_equipment_use' AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=? ORDER BY rowid DESC");
 const events=db.prepare("SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_field_application' AND json_extract(data,'$.useRef')=? ORDER BY rowid");
 const put=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const eventKey=(ref,source)=>'field-application:'+hash([ref,source]);
 function inspect(c,row,narrativeStore){
  const r=JSON.parse(row.data),p=profile(r),printed=narrativeEquipmentProfile(r.fieldUse?.name);
  if(!p)return null;
  if(r.id!==row.source||r.campaignId!==c||r.kind!=='native_equipment_use'||r.effectsCommitted!==true||r.publicationAuthority!==false||r.input?.actorId!==r.actorId||r.input?.useItemId!==r.fieldUse.itemId||r.input?.declaration!==r.fieldUse.declaration||!printed||p.page&&printed.page!==p.page||Object.entries(printed).some(([k,v])=>hash(r.fieldUse[k]??null)!==hash(v??null)&&!(k==='contextUntil'&&r.fieldUse[k]===undefined&&r.fieldUse.sceneEpoch===undefined)))throw Error('Exact confirmed field application source required');
  const duration=p.duration&&r.fieldUse.fictionalDuration?fieldApplicationDuration(r.fieldUse.name,r.fieldUse.fictionalDuration.level):null;
  if(duration&&hash(duration)!==hash(r.fieldUse.fictionalDuration))throw Error('Exact printed fictional duration required');
  // Existing historical receipts lacking a captured level remain useful
  // as evidence, but cannot acquire a fabricated activation-level value.
  const expired=p.rest?rests.latestForOwner(c,r.actorId,r.ownerUserId,p.rest)>row.rowid:false;
  let previous=null,history=[];
  for(const e of events.all(c,r.id)){
   const v=JSON.parse(e.data),proof=readDeliveredNarrative(narrativeStore,c,v.sourceRef);
   if(e.rowid<=row.rowid||p.rest&&rests.latestForOwner(c,r.actorId,r.ownerUserId,p.rest,e.rowid)>row.rowid||v.id!==e.source||v.id!==eventKey(r.id,v.sourceRef)||v.campaignId!==c||v.useRef!==r.id||v.useHash!==hash(r)||v.actorId!==r.actorId||v.ownerUserId!==r.ownerUserId||v.previousHash!==previous||v.effectsCommitted!==true||v.publicationAuthority!==false||!['observed','ended'].includes(v.state)||!history.length&&v.state==='ended'||history.at(-1)?.state==='ended'||proof.revision!==v.sourceRevision||proof.receiptHash!==v.deliveryHash||proof.audience.scene!==v.sceneId||!proof.audience.recipients.includes(r.ownerUserId)||proof.text.slice(v.offset,v.offset+v.excerpt.length)!==v.excerpt||!v.excerpt.includes(v.subject)||history.length&&v.subject!==history[0].subject)throw Error('Exact delivered field application ancestry required');
   history.push(v);previous=hash(v);
  }
  return {r,p,history,previous,expired,duration};
 }
 function read(c,a,u,s,epoch,narrativeStore){
  if(!narrativeStore)return [];
  return uses.all(c,a,u).flatMap(row=>{
   const v=inspect(c,row,narrativeStore);if(!v?.history.length)return [];
   const {r,p,history,expired,duration}=v,first=history[0],last=history.at(-1);
   // Historical observations remain evidence even after expiry. No inferred
   // minute clock, permanent candle flame, intact boundary or transmitter.
   const status=expired||last.state==='ended'?'application_ended':p.scope==='scene'?(first.sceneId===s&&first.sceneEpoch===epoch?'current_scene_application':'historical_application'):p.scope==='fiction'?'last_observed_application':'historical_application';
   return [{receipt_ref:r.id,name:r.fieldUse.name,item_ref:r.fieldUse.itemId,status,subject:first.subject,observations:history.map(e=>e.excerpt),scope:p.scope,...(p.rest?{rest_expiry:p.rest}:{}),...(expired?{expiry_reason:'completed_'+p.rest+'_rest'}:{}),...(duration?{fictional_duration:duration}:{}),source_ref:last.sourceRef}];
  }).slice(0,16);
 }
 function candidates(c,a,u,s,narrativeStore,epoch=null,deliveredText=''){
  return uses.all(c,a,u).flatMap(row=>{
   const v=inspect(c,row,narrativeStore);if(!v)return [];
   const {r,p,history,expired,duration}=v,first=history[0],last=history.at(-1);
   if(expired||!first&&(r.input.sceneId!==s||p.scope==='scene'&&r.fieldUse.sceneEpoch!==epoch)||last?.state==='ended'||first&&p.scope==='history'||first&&p.scope==='scene'&&(first.sceneId!==s||first.sceneEpoch!==epoch)||first&&!deliveredText.includes(first.subject))return [];
   return [{ref:r.id,name:r.fieldUse.name,itemRef:r.fieldUse.itemId,declaration:r.fieldUse.declaration,task:p.task,...(duration?{fictionalDuration:duration}:{}),...(p.rest?{restExpiry:p.rest}:{}),subject:first?.subject??null,lastObservation:last?.excerpt??null}];
  }).slice(0,16);
 }
 function record(source,d,o){
  if(!exact(d,'excerpt,state,subject,useRef')||!['observed','ended'].includes(d.state)||typeof d.subject!=='string'||!d.subject.trim()||d.subject.length>256||typeof d.excerpt!=='string'||!d.excerpt.includes(d.subject))throw Error('Exact field application decision required');
  const c=source.campaign,a=source.actors[0],u=source.principal,s=source.scene,proof=readDeliveredNarrative(o.narrativeStore,c,source.id),scene=o.readScene(c,s),offset=proof.text.indexOf(d.excerpt);
  const check=()=>{o.check();const control=o.sourceAuthority.inspectControl(source);if(!o.sourceAuthority.revalidate(source)||control.role!=='owner'||control.kind!=='pc'||control.actorId!==a||source.actors.length!==1||proof.revision!==source.revision||proof.audience.scene!==s||!proof.audience.recipients.includes(u)||hash(readDeliveredNarrative(o.narrativeStore,c,source.id))!==hash(proof)||scene?.status!=='active'||hash(o.readScene(c,s))!==hash(scene))throw Error('Current owner field application delivery required');};
  if(offset<0||offset!==proof.text.lastIndexOf(d.excerpt))throw Error('Exact unique delivered field application excerpt required');
  return tx(check,()=>{
   const row=lookup.get(c,d.useRef),v=row&&inspect(c,row,o.narrativeStore);
   if(!v||v.r.actorId!==a||v.r.ownerUserId!==u)throw Error('Exact owned field application required');
   const {r,p,history,previous,expired}=v,first=history[0],last=history.at(-1),id=eventKey(r.id,source.id),prior=lookup.get(c,id);
   if(prior){const old=JSON.parse(prior.data);if(old.state!==d.state||old.subject!==d.subject||old.excerpt!==d.excerpt)throw Error('Immutable field application replay conflict');return old;}
   if(expired||!first&&(r.input.sceneId!==s||d.state==='ended'||p.scope==='scene'&&r.fieldUse.sceneEpoch!==(scene.authorityRevision??scene.revision))||first&&(first.subject!==d.subject||last.state==='ended'||p.scope==='history'||p.scope==='scene'&&(first.sceneId!==s||first.sceneEpoch!==(scene.authorityRevision??scene.revision))))throw Error('Current exact field application subject and scope required');
   const result={id,kind:'native_field_application',campaignId:c,actorId:a,ownerUserId:u,useRef:r.id,useHash:hash(r),previousHash:previous,sourceRef:source.id,sourceRevision:source.revision,deliveryHash:proof.receiptHash,sceneId:s,sceneEpoch:scene.authorityRevision??scene.revision,offset,excerpt:d.excerpt,subject:d.subject,state:d.state,effectsCommitted:true,publicationAuthority:false};
   put.run(c,id,JSON.stringify(result));return result;
  });
 }
 return {readFieldApplications:read,readFieldApplicationCandidates:candidates,recordFieldApplication:record};
}
