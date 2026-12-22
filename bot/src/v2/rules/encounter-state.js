// Rule reference (native audit):
// SRD 2.0 pp. 48, 51-52: movement, range, conditions
// pp. 93-96: adversaries/encounters. Veiled City content/ENGINE/MULTIPLAYER_ENCOUNTER_GUIDE.md
// ENGINE/MULTIPLAYER_GM_RULES.md sections 2, 5, 16.
import {verifyConditionWindowPair} from './condition-window-proof.js';
import {readDeliveredNarrative} from '../publication-memory.js';
import {verifyOwnerRolledEffect} from './owner-rolled-effect.js';
import {verifyCompletedOwnerMovement} from './owner-clearance-continuation.js';
import {verifyDomainDamageReceipt,domainDamageKey} from './domain-damage.js';
import {domainFeatureConditionPolicy} from './domain-feature-rules.js';
import {weaponForcedMovementRule,forcedMovementPrevention,rootedMovementSource,rightOfWaySource,validForcedMovementContext} from './forced-movement-rules.js';
import {areaWeaponMovementRule,areaWeaponMovementSources} from './forced-movement-rules.js';
import {nativeResourcePlan} from './native-resource-plan.js';
import {areaMovementCohort} from './pc-attack.js';
import {movementReactionRule} from './movement-reaction-rules.js';
import {featureCostPlan} from './feature-cost-plan.js';
import {advanceNativeSpotlight} from './action-roll-settlement.js';
import {inspectOwnerNoRoll} from './owner-no-roll-adjudication.js';
import {movementConditionIssue} from '../../frameworks/daggerheart/native-condition-rules.js';
import {armorConditionImmunity} from './srd-armor-profiles.js';
import {postHitReactionKey,postHitReactionRule,readCompletedHit} from './post-hit-reaction.js';
import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===keys;
const decode=row=>row?JSON.parse(row.data):null;
export const RANGE_BANDS=Object.freeze(['Melee','Very Close','Close','Far','Very Far']);
const key=(scene,opening)=>'encounter-opening:'+hash([scene,opening]);
const resourceKey=actor=>'npc-resources:'+hash(actor);
/** Initial NPC mechanics only. GM range adjudication is recorded as such, never
 * inferred from NPC beliefs, membership, hearing, names or player prose. No PC
 * movement, attack, spotlight, Fear, perception or publication follows from setup. */
export function createEncounterState({db,tx,standingFullHpReady=()=>false,readReactionEffect=()=>null}){
 const read=(campaign,scene,opening)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaign,key(scene,opening)));
 const resources=(campaign,actor)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaign,resourceKey(actor)));
 function currentResources(campaign,binding){
  const row=resources(campaign,binding.actorId);
  if(!row)return null;
  if(row.kind!=='native_npc_resources'||row.campaignId!==campaign||row.actorId!==binding.actorId||row.profileRef!==binding.profileRef||row.profileHash!==binding.profileHash||!Number.isSafeInteger(row.revision)||row.revision<1||row.status!=='active'||[row.hp,row.stress].some(p=>!exact(p,'current,max')||![p.current,p.max].every(Number.isSafeInteger)||p.current<0||p.max<0||p.current>p.max)||row.hp.max!==binding.hp.max||row.stress.max!==binding.stress.max)throw new Error('Existing NPC resources require explicit reconciliation; no reset');
  return row;
 }
 function inspectFrame(input,options,existingIds=[]){
  const {sourceAuthority,readScene,readSession,readActor,catalog}=options;
  if(['inspectReference','inspectControl','revalidate'].some(k=>typeof sourceAuthority?.[k]!=='function')||[readScene,readSession,readActor].some(fn=>typeof fn!=='function')||typeof catalog?.findAdversary!=='function')throw new TypeError('Native GM, scene and packaged profile authorities required');
  const source=sourceAuthority.inspectReference(input.sourceRef,input.sourceRevision),control=sourceAuthority.inspectControl(source),scene=readScene(input.campaignId,input.sceneId),session=scene&&readSession(input.campaignId,scene.sessionId);
  // SRD 2.0 pp. 51, 92; Veiled City AGENTS.md (2026-12-03 PvP override):
  // a PC-only conflict uses GM world adjudication, never authority over PCs.
  const pcOnly=input.npcs.length===0;
  if(sourceAuthority.revalidate(source)!==true||source.campaign!==input.campaignId||source.scene!==input.sceneId||control.role!=='ai_gm'||control.kind!==(pcOnly?'world':'independent_npc')||!Array.isArray(control.actorIds)||scene?.id!==input.sceneId||scene.campaignId!==input.campaignId||scene.status!=='active'||!id(scene.authorityRevision??scene.revision)||session?.id!==scene.sessionId||session.campaignId!==input.campaignId||session.status!=='active')throw new Error('Current independent GM encounter frame required');
  const npcs=input.npcs.map(binding=>{
   if(!exact(binding,'actorId,profileHash,profileRef')||!id(binding.actorId)||!id(binding.profileRef)||!source.actors.includes(binding.actorId)||!control.actorIds.includes(binding.actorId))throw new Error('Independent scoped NPC profile binding required');
   const actor=readActor(input.campaignId,binding.actorId),profile=catalog.findAdversary(binding.profileRef),t=profile?.template;
   if(actor?.id!==binding.actorId||actor.kind!=='npc'||actor.status!=='active'||actor.campaignId!==input.campaignId||actor.sceneId!==input.sceneId||actor.controllerUserId!==null||actor.ownerUserId!=null||actor.controlRole!=null||actor.delegationRef!=null||actor.proxyAuthorized===true||!id(actor.controlRevision)||profile?.profileRef!==binding.profileRef||profile.sourceHash!==binding.profileHash||hash(t)!==binding.profileHash||!id(profile.sourceRef)||!Number.isSafeInteger(t.difficulty)||t.difficulty<0||!Number.isSafeInteger(t.hp)||t.hp<1||!Number.isSafeInteger(t.stress)||t.stress<0)throw new Error('Current source-qualified NPC profile required');
   return {actorId:actor.id,controlRevision:actor.controlRevision,profileRef:profile.profileRef,profileHash:profile.sourceHash,profileSourceRef:profile.sourceRef,difficulty:t.difficulty,hp:{current:t.hp,max:t.hp},stress:{current:0,max:t.stress}};
  }).sort((a,b)=>a.actorId.localeCompare(b.actorId));
  if(new Set(npcs.map(n=>n.actorId)).size!==npcs.length)throw new Error('Unique NPC profile bindings required');
  if(!Array.isArray(scene.participants)||scene.participants.length>256)throw new Error('Current encounter attendance required');
  const humans=scene.participants.filter(p=>p.presence==='present').map(p=>{
   const a=readActor(input.campaignId,p.actorId);
   if(!id(p.userId)||!id(p.actorId)||a?.id!==p.actorId||a.campaignId!==input.campaignId||a.sceneId!==input.sceneId||a.status!=='active'||a.controllerUserId!==p.userId||!id(a.controlRevision)||!['pc','npc'].includes(a.kind)||a.kind==='pc'&&(a.ownerUserId!==p.userId||a.controlRole!=='owner')||a.kind==='npc'&&(a.controlRole!=='proxy'||a.proxyAuthorized!==true||!id(a.delegationRef))||npcs.some(n=>n.actorId===p.actorId))throw new Error('Current human-controlled encounter participant required');
   return {actorId:a.id,controllerUserId:p.userId,controlRevision:a.controlRevision};
  }).sort((a,b)=>a.actorId.localeCompare(b.actorId));
  if(new Set(humans.map(a=>a.actorId)).size!==humans.length)throw new Error('Unique human encounter participants required');
  if(pcOnly&&(humans.length<2||humans.some(h=>readActor(input.campaignId,h.actorId)?.kind!=='pc')||!input.ranges.length))throw new Error('Explicit PC conflict participants and range required');
  const ids=new Set([...npcs,...humans].map(a=>a.actorId).concat(existingIds)),independent=new Set(npcs.map(a=>a.actorId)),pairs=new Set();
  const ranges=input.ranges.map(r=>{
   if(!exact(r,'band,first,second')||r.first===r.second||!ids.has(r.first)||!ids.has(r.second)||!pcOnly&&!independent.has(r.first)&&!independent.has(r.second)||!RANGE_BANDS.includes(r.band))throw new Error('Initial NPC-relative native range adjudication required');
   const [first,second]=[r.first,r.second].sort(),pair=hash([first,second]);if(pairs.has(pair))throw new Error('Unique initial range pair required');pairs.add(pair);return {first,second,band:r.band};
  }).sort((a,b)=>a.first.localeCompare(b.first)||a.second.localeCompare(b.second));
  return {scene,session,source,control,npcs,humans,ranges};
 }
 function execute(input,options,preview=false){
  if(!exact(input,'campaignId,id,npcs,ranges,sceneId,sourceRef,sourceRevision')||!['campaignId','id','sceneId','sourceRef','sourceRevision'].every(k=>id(input[k]))||!Array.isArray(input.npcs)||input.npcs.length>32||!Array.isArray(input.ranges)||input.ranges.length>4096||typeof options?.check!=='function')throw new Error('Closed native encounter initialization required');
  const request=structuredClone(input),signature=hash(request);let frame;
  const check=()=>{options.check();if(hash(input)!==signature)throw new Error('Encounter initialization changed');const current=inspectFrame(request,options);if(frame&&hash(current)!==hash(frame))throw new Error('Encounter initialization frame changed');};
  return tx(check,()=>{
   frame=inspectFrame(request,options);const opening=frame.scene.authorityRevision??frame.scene.revision,prior=read(request.campaignId,request.sceneId,opening);
   if(prior){if(prior.kind!=='native_encounter_initialization'||hash(prior.request)!==signature)throw new Error('Encounter already initialized; no reset');return preview?{status:'already_initialized',receiptRef:prior.id,effectsCommitted:false}:prior;}
   if(db.prepare("SELECT 1 FROM vk3_actions WHERE campaign=? AND json_extract(data,'$.sceneId')=? LIMIT 1").get(request.campaignId,request.sceneId)||db.prepare("SELECT 1 FROM vk3_requests WHERE campaign=? AND json_extract(data,'$.sceneId')=? LIMIT 1").get(request.campaignId,request.sceneId))throw new Error('Encounter setup must precede native action preparation; populated play requires migration');
   if(db.prepare("SELECT 1 FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_encounter_initialization' AND json_extract(data,'$.id')=? LIMIT 1").get(request.campaignId,request.id))throw new Error('Encounter identity already used');
   // Identity persists across encounters: closing/reopening a scene is never
   // healing, stress recovery, or permission to replace a surviving stat block.
   const pools=frame.npcs.map(binding=>currentResources(request.campaignId,binding)??{kind:'native_npc_resources',campaignId:request.campaignId,actorId:binding.actorId,profileRef:binding.profileRef,profileHash:binding.profileHash,hp:binding.hp,stress:binding.stress,revision:1,status:'active'});
   const npcs=frame.npcs.map((binding,index)=>({...binding,hp:pools[index].hp,stress:pools[index].stress,resourceRevision:pools[index].revision}));
   const receipt={id:request.id,kind:'native_encounter_initialization',version:'daggerheart-srd2-vc1',campaignId:request.campaignId,sceneId:request.sceneId,sessionId:frame.scene.sessionId,openingRevision:opening,request,actorIds:[...npcs,...frame.humans].map(a=>a.actorId),npcs,humans:frame.humans,ranges:frame.ranges,rangeAuthority:'initial_native_gm_adjudication',revision:1,status:'active',effectsCommitted:true,publicationAuthority:false,actionOpportunity:false};
   if(preview)return {...receipt,status:'preview',effectsCommitted:false};
   for(const pool of pools)if(!resources(request.campaignId,pool.actorId))db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(request.campaignId,resourceKey(pool.actorId),JSON.stringify(pool));
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(request.campaignId,key(request.sceneId,opening),JSON.stringify(receipt));return receipt;
  });
 }
 // SRD 2.0 pp. 51-52, 93-96: new adversary positioning and packaged stat
 // blocks use the existing encounter authority. Veiled City MULTIPLAYER_GM_RULES
 // sections 1-2, 5, 7: no owner action, dice, Fear or healing from roster entry.
 const extensionHead=(s,o)=>'encounter-extension-head:'+hash([s,o]);
 const extensionRef=(c,id)=>'encounter-extension:'+hash([c,id]);
 // SRD 2.0 pp. 48-49, 51-52, 86-87: an independent adversary may spend
 // its spotlight moving out of the conflict. Out of Range is a resulting
 // position, not a travel band or a condition. Preserve the historical
 // roster and each old range/target receipt; re-entry needs fresh terms.
 function withdrawRoster(row,actorId){
  return {...row,npcs:row.npcs.filter(v=>v.actorId!==actorId),actorIds:row.actorIds.filter(v=>v!==actorId),ranges:row.ranges.filter(v=>v.first!==actorId&&v.second!==actorId),withdrawn:[...new Set([...(row.withdrawn??[]),actorId])],revision:row.revision+1};
 }
 function addRoster(row,npcs,ranges){
  return {...row,npcs:[...row.npcs,...npcs],actorIds:[...row.actorIds,...npcs.map(n=>n.actorId)],ranges:[...row.ranges,...ranges],revision:row.revision+1};
 }
 function roster(c,s,o){
  const base=read(c,s,o);if(!base)return null;
  const head=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,extensionHead(s,o)));
  if(!head)return base;
  if(!Array.isArray(head.refs)||head.refs.length<1||head.refs.length>32||new Set(head.refs).size!==head.refs.length)throw Error('Encounter extension history requires reconciliation');
  let row=base;
  for(const ref of head.refs){
   const e=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
   if(e?.kind==='native_npc_spotlight_movement'&&e.withdrawal===true){
    if(e.id!==ref||ref!==npcMoveKey(c,e.request?.id)||e.campaignId!==c||e.sceneId!==s||e.openingRevision!==o||e.encounterId!==base.id||e.previousRosterHash!==hash(row)||e.requestHash!==hash(e.request)||e.request.band!=='Out of Range'||!e.request.exitEvidence||e.request.npcId!==e.npcId||!row.npcs.some(n=>n.actorId===e.npcId)||e.effectsCommitted!==true||e.publicationAuthority!==false||e.cost?.fear!==1||!Array.isArray(e.before)||!e.before.length||!Array.isArray(e.after)||e.before.length!==e.after.length||e.after.some((v,i)=>v.band!=='Out of Range'||hash(v)!==hash({...e.before[i],band:'Out of Range',authority:'native_npc_spotlight_movement',movementRef:ref})))throw Error('Encounter withdrawal ancestry requires reconciliation');
    row=withdrawRoster(row,e.npcId);continue;
   }
   if(!e||e.id!==ref||e.kind!=='native_encounter_extension'||e.campaignId!==c||e.sceneId!==s||e.openingRevision!==o||e.encounterId!==base.id||e.previousHash!==hash(row)||e.requestHash!==hash(e.request)||ref!==extensionRef(c,e.request.id)||e.request.expectedRevision!==row.revision||e.effectsCommitted!==true||e.publicationAuthority!==false||!Array.isArray(e.npcs)||!Array.isArray(e.ranges)||!e.npcs.length&&!e.ranges.length||e.npcs.some(n=>row.actorIds.includes(n.actorId))||e.ranges.some(r=>row.ranges.some(v=>v.first===r.first&&v.second===r.second))||!e.npcs.length&&e.ranges.some(r=>![r.first,r.second].every(a=>row.humans.some(h=>h.actorId===a))))throw Error('Encounter extension ancestry requires reconciliation');
   const renewed=new Set(e.npcs.filter(n=>(row.withdrawn??[]).includes(n.actorId)).map(n=>n.actorId));
   if(e.npcs.some(n=>(n.admissionRef??null)!==(renewed.has(n.actorId)?ref:null))||e.ranges.some(r=>(r.generation??null)!==(renewed.has(r.first)||renewed.has(r.second)?ref:null)))throw Error('Encounter re-entry ancestry requires reconciliation');
   row=addRoster(row,e.npcs,e.ranges);
  }
  if(head.hash!==hash(row))throw Error('Encounter extension head requires reconciliation');
  return row;
 }
 function extend(input,options,preview=false){
  if(!exact(input,'campaignId,expectedRevision,id,npcs,ranges,sceneId,sourceRef,sourceRevision')||!['campaignId','id','sceneId','sourceRef','sourceRevision'].every(k=>id(input[k]))||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<1||!Array.isArray(input.npcs)||input.npcs.length>32||!Array.isArray(input.ranges)||!input.npcs.length&&!input.ranges.length||input.ranges.length>4096||typeof options?.check!=='function')throw Error('Closed native encounter extension required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,s=r.sceneId,ref=extensionRef(c,r.id);let before,committed;
  function capture(){
   options.check();if(hash(input)!==signature)throw Error('Encounter extension request changed');
   const frame=currentScope(c,s,options);
   if(!frame||frame.row.revision!==r.expectedRevision||r.npcs.some(n=>frame.row.actorIds.includes(n?.actorId))||frame.row.npcs.length+r.npcs.length>32)throw Error('Current unique encounter roster revision required');
   if(frame.actors.some(a=>ownerBusy(c,a.id)))throw Error('Pending owner action blocks encounter roster changes');
   const activeIds=frame.actors.map(a=>a.id),extra=inspectFrame(r,options,activeIds);
   const activeHumans=frame.row.humans.filter(h=>activeIds.includes(h.actorId));
   if(hash(extra.humans)!==hash(activeHumans))throw Error('Encounter attendance changed; roster extension cannot add human actors');
   const incoming=new Set(extra.npcs.map(n=>n.actorId)),allowed=new Set([...activeIds,...incoming]);
   // SRD pp. 51-52, 92; Veiled City AGENTS.md PvP. Existing roster extension
   // may establish previously untracked PC pairs under a world frame, never
   // overwrite an established range or silently move an existing participant.
   const peerOnly=!incoming.size;
   if(extra.ranges.some(v=>!allowed.has(v.first)||!allowed.has(v.second)||frame.row.ranges.some(r=>r.first===v.first&&r.second===v.second)||
    (peerOnly?![v.first,v.second].every(a=>activeHumans.some(h=>h.actorId===a)&&options.readActor(c,a)?.kind==='pc'):!incoming.has(v.first)&&!incoming.has(v.second))))throw Error('Only fresh explicit encounter ranges may be established');
   for(const a of incoming)for(const b of allowed)if(a!==b&&!extra.ranges.some(v=>v.first===a&&v.second===b||v.first===b&&v.second===a))throw Error('Complete explicit arrival ranges required');
   const pools=extra.npcs.map(binding=>currentResources(c,binding)??{kind:'native_npc_resources',campaignId:c,actorId:binding.actorId,profileRef:binding.profileRef,profileHash:binding.profileHash,hp:binding.hp,stress:binding.stress,revision:1,status:'active'});
   if(pools.some(p=>p.hp.current<=0))throw Error('Defeated NPC cannot enter a new encounter');
   return {frame,extra,pools};
  }
  const check=()=>{
   options.check();if(hash(input)!==signature)throw Error('Encounter extension request changed');
   if(committed){
    const current=currentScope(c,s,options);
    if(!current||hash(current.row)!==committed.hash||hash(current.scene)!==hash(before.frame.scene)||hash(current.session)!==hash(before.frame.session)||!options.sourceAuthority.revalidate(before.extra.source)||before.pools.some(p=>hash(resources(c,p.actorId))!==hash(p)))throw Error('Encounter extension settlement changed');
   }else if(before&&hash(capture())!==hash(before))throw Error('Encounter extension authority changed');
  };
  return tx(check,()=>{
   const prior=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
   if(prior){
    const source=options.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),control=options.sourceAuthority.inspectControl(source),frame=currentScope(c,s,options);
    if(!frame||prior.kind!=='native_encounter_extension'||prior.requestHash!==signature||hash(prior.request)!==signature||prior.encounterId!==frame.row.id||prior.openingRevision!==frame.row.openingRevision||source.campaign!==c||source.scene!==s||control.role!=='ai_gm'||control.kind!==(r.npcs.length?'independent_npc':'world')||!r.npcs.every(n=>source.actors.includes(n.actorId)))throw Error('Immutable encounter extension conflict');
    return preview?{...prior,status:'already_committed',effectsCommitted:false}:prior;
   }
   before=capture();const {frame,extra,pools}=before,o=frame.row.openingRevision;
   const renewed=new Set(extra.npcs.filter(n=>(frame.row.withdrawn??[]).includes(n.actorId)).map(n=>n.actorId));
   const npcs=extra.npcs.map((n,i)=>({...n,hp:pools[i].hp,stress:pools[i].stress,resourceRevision:pools[i].revision,...(renewed.has(n.actorId)?{admissionRef:ref}:{})}));
   const ranges=extra.ranges.map(r=>({...r,...(renewed.has(r.first)||renewed.has(r.second)?{generation:ref}:{})}));
   const row={id:ref,kind:'native_encounter_extension',campaignId:c,sceneId:s,openingRevision:o,encounterId:frame.row.id,request:r,requestHash:signature,previousHash:hash(frame.row),npcs,ranges,effectsCommitted:true,publicationAuthority:false,actionOpportunity:false};
   if(preview)return {...row,status:'preview',effectsCommitted:false};
   const old=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,extensionHead(s,o)));
   if((old?.refs?.length??0)>=32)throw Error('Encounter extension history requires curation');
   for(const pool of pools)if(!resources(c,pool.actorId))db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,resourceKey(pool.actorId),JSON.stringify(pool));
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,ref,JSON.stringify(row));
   const next=addRoster(frame.row,npcs,ranges);
   committed={refs:[...(old?.refs??[]),ref],hash:hash(next)};
   db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,extensionHead(s,o),JSON.stringify(committed));
   return row;
  });
 }
 function scope(campaign,sceneId,{readScene,readSession,readActor}){
  if(![campaign,sceneId].every(id)||[readScene,readSession,readActor].some(fn=>typeof fn!=='function'))throw new TypeError('Current native encounter readers required');
  const scene=readScene(campaign,sceneId),session=scene&&readSession(campaign,scene.sessionId);
  if(!scene||scene.id!==sceneId||scene.campaignId!==campaign||scene.status!=='active'||session?.id!==scene.sessionId||session.campaignId!==campaign||session.status!=='active')throw new Error('Active native encounter scene/session required');
  const opening=scene.authorityRevision??scene.revision,row=roster(campaign,sceneId,opening);
  if(!row)return null;
  if(row.kind!=='native_encounter_initialization'||row.version!=='daggerheart-srd2-vc1'||row.sceneId!==sceneId||row.campaignId!==campaign||row.openingRevision!==opening||row.sessionId!==session.id||row.status!=='active'||row.rangeAuthority!=='initial_native_gm_adjudication'||!Array.isArray(row.npcs)||!Array.isArray(row.humans)||!Array.isArray(row.ranges))throw new Error('Native encounter history requires reconciliation');
  const actors=[...row.npcs,...row.humans].flatMap(binding=>{
   const actor=readActor(campaign,binding.actorId),human=row.humans.includes(binding),attendance=scene.participants?.find(p=>p.actorId===binding.actorId);
   if(actor?.id!==binding.actorId||actor.campaignId!==campaign||actor.sceneId!==sceneId||actor.status!=='active'||actor.controlRevision!==binding.controlRevision)return [];
   if(human)return attendance?.presence==='present'&&attendance.userId===binding.controllerUserId&&actor.controllerUserId===binding.controllerUserId?[{id:actor.id,hash:hash(actor)}]:[];
   return actor.kind==='npc'&&actor.controllerUserId===null&&actor.ownerUserId==null&&actor.controlRole==null&&actor.delegationRef==null&&actor.proxyAuthorized!==true&&!attendance?[{id:actor.id,hash:hash(actor)}]:[];
  });
  return {scene,session,row,actors};
 }
 function currentScope(c,s,options){const first=scope(c,s,options);if(hash(scope(c,s,options))!==hash(first))throw new Error('Native encounter scope changed');return first;}
 function readEncounter(c,s,options){const frame=currentScope(c,s,options);return frame?Object.freeze({id:frame.row.id,campaignId:c,sceneId:s,status:'active',actorIds:frame.actors.map(a=>a.id)}):null;}
 // Veiled City Weighted Lore Framework section 7; SRD 2.0 pp. 93-96.
 // Scene transitions preserve existing adversary resources; defeated NPCs
 // must not be automatically reintroduced as living actors.
 function readNpcArrivalStatus(c,actorId){
  if(![c,actorId].every(id))throw Error('Exact NPC arrival scope required');
  const row=resources(c,actorId);
  if(!row)return {eligible:!ownerBusy(c,actorId),resourceRevision:null};
  if(row.kind!=='native_npc_resources'||row.campaignId!==c||row.actorId!==actorId||row.status!=='active'||!Number.isSafeInteger(row.revision)||row.revision<1||[row.hp,row.stress].some(p=>!exact(p,'current,max')||![p.current,p.max].every(Number.isSafeInteger)||p.current<0||p.max<0||p.current>p.max))throw Error('NPC arrival resource history requires reconciliation');
  return {eligible:row.hp.current>0&&!ownerBusy(c,actorId),resourceRevision:row.revision};
 }
 function inspectEncounterNpc(c,s,actorId,options){
  const frame=currentScope(c,s,options),binding=frame?.row.npcs.find(n=>n.actorId===actorId);
  if(!binding||!frame.actors.some(a=>a.id===actorId)||typeof options.catalog?.findAdversary!=='function')throw new Error('Current independent encounter NPC required');
  const profile=options.catalog.findAdversary(binding.profileRef);
  if(!profile||profile.sourceHash!==binding.profileHash||hash(profile.template)!==binding.profileHash||profile.sourceRef!==binding.profileSourceRef||profile.template.difficulty!==binding.difficulty)throw new Error('Current encounter NPC rule source changed');
  if(hash(currentScope(c,s,options))!==hash(frame)||hash(options.catalog.findAdversary(binding.profileRef))!==hash(profile))throw new Error('Encounter NPC or rule source changed');
  const pool=currentResources(c,binding);if(!pool)throw new Error('Current native NPC resources required');
  return Object.freeze({...structuredClone(binding),hp:pool.hp,stress:pool.stress,resourceRevision:pool.revision,encounterId:frame.row.id,sceneId:s,campaignId:c});
 }
 // Movement updates the NPC-relative range facts without granting directional
 // access, contact, attack, another actor's movement or narrative authority.
 // SRD 2.0 pp. 51–52: movement alongside recovery has its own receipt,
 // because the recovery already owns the declaration's primary receipt.
 const moveKey=(c,source,sideEffect=false)=>
  (sideEffect?'pc-roll-movement:':'pc-no-roll:')+hash([c,source]);
 const rangeKey=(s,opening,first,second,generation)=>'movement-range-head:'+hash([s,opening,first,second,...(generation?[generation]:[])]);
 const event=(c,ref)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
 function currentRange(frame,first,second,o){
  const [a,b]=[first,second].sort(),initial=frame.row.ranges.filter(r=>r.first===a&&r.second===b);
  if(initial.length!==1||!RANGE_BANDS.includes(initial[0].band))throw new Error('Current explicit native range required; membership is insufficient');
  const c=frame.row.campaignId,s=frame.row.sceneId,head=event(c,rangeKey(s,frame.row.openingRevision,a,b,initial[0].generation));
  const base={encounterId:frame.row.id,campaignId:c,sceneId:s,...initial[0],authority:frame.row.rangeAuthority};
  if(!head)return base;
  const move=event(c,head.receiptRef),after=Array.isArray(move?.after)?move.after.find(r=>r.first===a&&r.second===b):undefined;
  // SRD pp. 48, 51-52, 94: a source-owned failed reaction can move
  // its affected creature. Use the existing group effect history reader.
  // SRD pp. 51,66-69: a standalone area effect owns its changed pair heads.
  if(move?.kind==='native_pc_area_movement'){
   if(!validAreaMovementReceipt(move)||move.campaignId!==c||move.sceneId!==s||move.encounterId!==frame.row.id||move.openingRevision!==frame.row.openingRevision||hash(move)!==head.receiptHash||!after||after.generation!==initial[0].generation||after.movementRef!==move.id||!RANGE_BANDS.includes(after.band))throw Error('Native area movement range ancestry requires reconciliation');
   const gm=o.gmSourceAuthority.inspectRecordedOrigin(move.request.gmSourceRef,move.request.gmSourceRevision);
   if(gm.campaignId!==c||gm.sceneId!==s||gm.role!=='ai_gm'||gm.actorIds.length!==0)throw Error('Native area movement GM ancestry changed');
   return after;
  }
  if(move?.kind==='native_group_reaction_effect'){
   const effect=move.forcedMovement,next=effect?.after.find(v=>v.first===a&&v.second===b);
   if(!effect||effect.prevented||effect.moverId!==move.actorId||![a,b].includes(effect.moverId)||effect.encounterId!==frame.row.id||effect.openingRevision!==frame.row.openingRevision||move.campaignId!==c||move.sceneId!==s||hash(move)!==head.receiptHash||hash(readReactionEffect(c,move.requestRef))!==hash(move)||!next||next.movementRef!==move.id||next.generation!==initial[0].generation||!RANGE_BANDS.includes(next.band))throw Error('Native reaction movement range ancestry requires reconciliation');
   return next;
  }
  if(['native_pc_attack','native_domain_damage'].includes(move?.kind)){
   // SRD 2.0 pp. 51, 66-69; Modern Equipment / Hooked. The successful
   // attack receipt is the range head, not another movement action or roll.
   const domain=move.kind==='native_domain_damage',effect=move.forcedMovement,rule=domain?domainFeatureConditionPolicy(move.feature,move.sourceHash).success.forcedMovement:weaponForcedMovementRule(move.weapon),next=effect?.after?.find(v=>v.first===a&&v.second===b);
   const update=move.request?.forcedMovement?.updates?.find(u=>u.actorId===(effect?.moverId===a?b:a));
   if(!rule||!effect||effect.prevented||![a,b].includes(effect.moverId)||effect.moverId!==move.npcId||effect.anchorId!==move.actorId||
    move.id!==(domain?domainDamageKey(move.requestRef):'pc-attack:'+hash(move.requestRef))||move.campaignId!==c||move.sceneId!==s||effect.encounterId!==frame.row.id||effect.openingRevision!==frame.row.openingRevision||
    move.requestHash!==hash(move.request)||hash(move)!==head.receiptHash||move.effectsCommitted!==true||!(domain?verifyDomainDamageReceipt(db,move):verifyOwnerRolledEffect(db,move))||
    !next||next.band!==update?.band||!RANGE_BANDS.includes(next.band)||next.movementRef!==move.id||next.generation!==initial[0].generation||
    hash(head)!==hash({receiptRef:move.id,receiptHash:hash(move)}))throw Error('Native forced movement range ancestry requires reconciliation');
   return next;
  }
  if(move?.kind==='native_npc_spotlight_movement'){
   const other=move.npcId===a?b:move.npcId===b?a:null;
   const band=other===move.actorId?move.request?.band:move.request?.rangeUpdates?.find(u=>u.actorId===other)?.band;
   if(!other||!band||move.id!==npcMoveKey(c,move.request?.id)||move.campaignId!==c||move.sceneId!==s||move.encounterId!==frame.row.id||move.openingRevision!==frame.row.openingRevision||move.requestHash!==hash(move.request)||move.effectsCommitted!==true||hash(move)!==head.receiptHash||after?.band!==band||!RANGE_BANDS.includes(band)||after.movementRef!==move.id)throw new Error('Native NPC movement range ancestry requires reconciliation');
   if(move.request.reaction){
    const proof=conditionReactionProof(move.request,frame.row.npcs.find(v=>v.actorId===move.npcId)?.profileHash);
    const original=move.before?.find(v=>[v.first,v.second].includes(move.actorId)&&[v.first,v.second].includes(move.npcId));
    const cost=featureCostPlan(proof.rule,{timing:'reaction',fear:0,stress:move.cost?.stressBefore?.current,stressMax:move.cost?.stressBefore?.max});
    if(!original||hash(original)!==move.request.expectedRangeHash||RANGE_BANDS.indexOf(original.band)>RANGE_BANDS.indexOf(proof.rule.maximumRange)||hash(proof)!==hash(move.reactionProof)||move.cost?.fear!==cost.fear||move.cost?.npcStress!==cost.npc_stress||hash(move.cost.stressAfter)!==hash({...move.cost.stressBefore,current:move.cost.stressBefore.current+cost.npc_stress})||move.spotlight!==undefined)throw Error('Native condition-triggered movement ancestry requires reconciliation');
    if(proof.planRef){
     const clear=event(c,proof.clearRef),resolution=event(c,'npc-post-clear-resolution:'+hash(clear.request.id));
     const position=ref=>db.prepare('SELECT rowid FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref)?.rowid;
     if(!(position(proof.clearRef)<position(proof.planRef)&&position(proof.planRef)<position(move.id))||
      resolution&&(resolution.planRef!==proof.planRef||resolution.planHash!==proof.planHash||resolution.reactionRef!==move.id||resolution.reactionHash!==hash(move)||!(position(move.id)<position(resolution.id))))throw Error('Immediate reaction ordering ancestry requires reconciliation');
    }
   }else if(move.clearRef){
    const clear=event(c,move.clearRef);
    if(move.timing!=='after'||move.attackRef||clear?.kind!=='native_npc_temporary_condition_clear'||clear.npcId!==move.npcId||
      clear.campaignId!==c||clear.sceneId!==s||clear.id!==move.completion?.clearRef||hash(clear)!==move.completion.clearHash||
      clear.requestHash!==hash(clear.request)||clear.cost?.fear!==1||move.cost?.fear!==0||hash(clear.spotlight)!==hash(move.spotlight))throw Error('Post-clearance movement ancestry requires reconciliation');
    const plan=event(c,'npc-post-clear-plan:'+hash(move.request.id));
    if(plan){
     const resolution=event(c,'npc-post-clear-resolution:'+hash(move.request.id));
     const position=ref=>db.prepare('SELECT rowid FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref)?.rowid;
     if(plan.kind!=='native_npc_post_clear_plan'||plan.campaignId!==c||plan.clearRef!==clear.id||plan.clearHash!==hash(clear)||plan.requestHash!==move.requestHash||hash(plan.request)!==move.requestHash||
      move.completion.planRef!==plan.id||move.completion.planHash!==hash(plan)||resolution?.kind!=='native_npc_post_clear_resolution'||resolution.campaignId!==c||resolution.planRef!==plan.id||resolution.planHash!==hash(plan)||resolution.clearHash!==hash(clear)||resolution.move!=='pass'||resolution.reactionRef!==null||move.completion.resolutionRef!==resolution.id||move.completion.resolutionHash!==hash(resolution)||
      !(position(clear.id)<position(plan.id)&&position(plan.id)<position(resolution.id)&&position(resolution.id)<position(move.id)))throw Error('Post-clearance reaction decision ancestry requires reconciliation');
    }else if(move.completion.planRef||move.completion.resolutionRef)throw Error('Missing staged clearance ancestry');
   }else if(move.timing==='after'){
    const plan=event(c,move.completion?.planRef),fear=decode(db.prepare('SELECT data FROM vk3_fear_reservations WHERE campaign=? AND request=?').get(c,move.attackRef));
    if(plan?.kind!=='native_npc_post_attack_plan'||hash(plan)!==move.completion.planHash||plan.requestHash!==move.requestHash||fear?.status!=='completed'||hash(fear.completion)!==move.completion.completionHash||move.cost?.fear!==0)throw Error('Post-attack movement ancestry requires reconciliation');
    const hold=event(c,'npc-post-attack-reaction-hold:'+hash(move.attackRef));
    if(hold){
     const resolution=event(c,'npc-post-attack-reaction-resolution:'+hash(move.attackRef)),position=ref=>db.prepare('SELECT rowid FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref)?.rowid;
     if(hold.kind!=='native_npc_post_attack_reaction_hold'||hold.campaignId!==c||hold.requestRef!==move.attackRef||hold.planHash!==hash(plan)||hold.completionHash!==hash(fear.completion)||resolution?.kind!=='native_npc_post_attack_reaction_resolution'||resolution.holdHash!==hash(hold)||move.completion.reactionResolutionRef!==resolution.id||move.completion.reactionResolutionHash!==hash(resolution)||
      !(position(plan.id)<position(hold.id)&&position(hold.id)<position(resolution.id)&&position(resolution.id)<position(move.id))||resolution.decisions.some(v=>v.terminalRef&&(hash(event(c,v.terminalRef))!==v.terminalHash||!(position(hold.id)<position(v.terminalRef)&&position(v.terminalRef)<position(resolution.id)))))throw Error('Post-hit reaction ordering ancestry requires reconciliation');
    }else if(move.completion.reactionResolutionRef)throw Error('Missing post-hit reaction ancestry');
   }
   const gm=o.gmSourceAuthority.inspectRecordedOrigin(move.request.gmSourceRef,move.request.gmSourceRevision);
   if(gm.campaignId!==c||gm.sceneId!==s||gm.role!=='ai_gm'||!gm.actorIds.includes(move.npcId))throw new Error('Native NPC movement GM ancestry changed');
   return after;
  }
  if(!move||move.id!==moveKey(c,move.request?.sourceRef,move.sideEffect===true)||move.kind!=='native_pc_movement'||move.campaignId!==c||move.sceneId!==s||move.encounterId!==frame.row.id||move.openingRevision!==frame.row.openingRevision||![a,b].includes(move.actorId)||move.requestHash!==hash(move.request)||move.effectsCommitted!==true||!verifyCompletedOwnerMovement(db,move)||hash(move)!==head.receiptHash||!after||!RANGE_BANDS.includes(after.band)||after.movementRef!==move.id||hash(head)!==hash({receiptRef:move.id,receiptHash:hash(move)}))throw new Error('Native movement range ancestry requires reconciliation');
  const gm=o.gmSourceAuthority.inspectRecordedOrigin(move.request.gmSourceRef,move.request.gmSourceRevision);
  if(gm.campaignId!==c||gm.sceneId!==s||gm.role!=='ai_gm'||gm.actorIds.length!==0)throw new Error('Native movement GM ancestry changed');
  return after;
 }
 function resolveMovement(input,o,preview=false,rollContext=null){
  if(!exact(input,'actorId,campaignId,distance,gmSourceRef,gmSourceRevision,resolution,sceneId,sourceRef,sourceRevision,updates')||!RANGE_BANDS.includes(input.distance)||!Array.isArray(input.updates)||!input.updates.length||input.updates.length>32||input.updates.some(u=>!exact(u,'band,expectedRangeHash,npcId')||!id(u.npcId)||!RANGE_BANDS.includes(u.band)||!/^([a-f0-9]{64})$/.test(u.expectedRangeHash??''))||new Set(input.updates.map(u=>u.npcId)).size!==input.updates.length||typeof o?.check!=='function'||typeof o.readNativePcReactionConditionWindow!=='function'||typeof o.readHistoricalPcConditionWindow!=='function'||typeof o.readPcLife!=='function')throw new Error('Closed native movement adjudication required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,s=r.sceneId,a=r.actorId,
   sideEffect=rollContext?.sideEffect===true,ref=moveKey(c,r.sourceRef,sideEffect);
  let before,saved,authorization;
  function qualify(){
   // Owner ruling 2026-12-18 (pop-up combat): movement may be declared in a shared party channel.
   const auth=inspectOwnerNoRoll(r,o,o.readPcLife,{preview,rolled:!!rollContext?.proof,standingFullHpReady,shared:true});
   if(hash(input)!==signature)throw new Error('Native movement request changed');
   const frame=currentScope(c,s,o);
   if(!frame||!frame.row.humans.some(v=>v.actorId===a&&v.controlRevision===auth.actor.controlRevision)||!frame.actors.some(v=>v.id===a))throw new Error('Current native movement encounter required');
   return {auth,frame};
  }
  function capture(){
   const {auth,frame}=qualify(),activeIds=new Set(frame.actors.map(v=>v.id));
   if(peerDefenseBusy(c,a))throw Error("Pending incoming damage blocks movement");
   if(postHitBusy(c,a))throw Error("Pending incoming reaction blocks movement");
   // SRD pp. 51, 92: repositioning changes every tracked pair involving the mover.
   // Retain the existing NPC completeness requirement; PC ranges are explicit only.
   const npcIds=[...new Set([...frame.row.npcs.filter(v=>activeIds.has(v.actorId)).map(v=>v.actorId),...frame.row.ranges.flatMap(v=>v.first===a&&activeIds.has(v.second)?[v.second]:v.second===a&&activeIds.has(v.first)?[v.first]:[])])].sort();
   if(hash([...r.updates.map(u=>u.npcId)].sort())!==hash(npcIds))throw new Error('Exact complete current NPC-relative movement ranges required');
   const legacy=o.readHistoricalPcConditionWindow(c,a),native=o.readNativePcReactionConditionWindow(c,a);
   if(legacy?.complete!==true||legacy.family!=='pc_native_condition'||!Array.isArray(legacy.conditions)||native?.complete!==true||native.family!=='native_pc_reaction_condition'||!Array.isArray(native.conditions))throw new Error('Complete native movement condition history required');
   verifyConditionWindowPair(native,legacy);
   // SRD 2.0 pp. 51-52: preview a post-recovery destination without clearing
   // any state. Only an internal, exact recovery preview may omit its own
   // condition; actual movement always rechecks the real condition window.
   const projected=preview?rollContext?.projectedClear:null;
   if(projected&&(projected.kind!=='native_pc_condition_clear'||projected.status!=='preview'||projected.effectsCommitted!==false||
    ['actorId','campaignId','sceneId','sourceRef','sourceRevision','gmSourceRef','gmSourceRevision','resolution'].some(k=>projected.request?.[k]!==r[k])||
    !native.conditions.some(v=>v.id===projected.request.conditionRef&&v.status==='active')))throw Error('Exact projected recovery required');
   const active=[...legacy.conditions.filter(v=>v.status==='active'),...native.conditions.filter(v=>v.status==='active'&&v.id!==projected?.request.conditionRef).map(v=>({data:{condition:v.condition,maxMovement:v.maxMovement}}))];
   // SRD pp. 52,73: immunity applies only to its printed condition.
   // Existing historical cause receipts remain auditable.
   const sheet=o.readActorSnapshot?.(c,a)?.data;
   const applicable=active.filter(v=>!armorConditionImmunity(sheet,v.data?.condition??v.data?.cause?.condition));
   const issue=movementConditionIssue(applicable,{range:r.distance,rangeBands:RANGE_BANDS});
   if(issue)throw new Error(issue);
   // Until broader changed-stakes execution is qualified, a pending action
   // for this owner or an active cohort containing them blocks movement.
   if(db.prepare("SELECT 1 FROM vk3_actions WHERE campaign=? AND json_extract(data,'$.actorId')=? AND id<>? AND id NOT IN (SELECT value FROM json_each(?)) AND ((json_extract(data,'$.sourceRef')=? AND (json_extract(data,'$.status')<>'cancelled' OR ?=0 OR NOT EXISTS (SELECT 1 FROM vk3_action_events e WHERE e.campaign=vk3_actions.campaign AND json_extract(e.data,'$.kind')='native_owner_roll_withdrawal' AND json_extract(e.data,'$.requestRef')=vk3_actions.id) OR NOT EXISTS (SELECT 1 FROM vk3_action_events e WHERE e.campaign=vk3_actions.campaign AND json_extract(e.data,'$.kind')='native_owner_action_roll_binding' AND json_extract(e.data,'$.requestRef')=vk3_actions.id))) OR json_extract(data,'$.status') IN ('pending','awaiting_notice','awaiting_player_roll','ready_to_resolve','awaiting_consequence')) LIMIT 1").get(c,a,rollContext?.requestRef??"",JSON.stringify(rollContext?.replacedRequests??[]),r.sourceRef,Number(r.resolution==="requires_roll"))||db.prepare("SELECT 1 FROM vk3_action_events e JOIN vk3_actions p ON p.campaign=e.campaign AND p.id=json_extract(e.data,'$.requestRef') WHERE e.campaign=? AND json_extract(e.data,'$.kind')='native_group_reaction_activation' AND json_extract(p.data,'$.status')='awaiting_consequence' AND EXISTS (SELECT 1 FROM json_each(e.data,'$.notices') n WHERE json_extract(n.value,'$.actorId')=?) LIMIT 1").get(c,a))throw new Error('Native owner action or cohort requires settlement before movement');
   // SRD p. 51: only internal prospective effect geometry may be projected
   // when qualifying the second leg of a combined action. Actual movement
   // always reads the committed range heads.
   const ranges=npcIds.map(n=>{
    const range=currentRange(frame,a,n,o);
    return preview?rollContext?.projectedRanges?.find(v=>v.first===range.first&&v.second===range.second)??range:range;
   });
   for(const range of ranges){const other=range.first===a?range.second:range.first,u=r.updates.find(v=>v.npcId===other);if(u.expectedRangeHash!==hash(range))throw new Error('Native movement range revision changed');}
   return {auth,frame,ranges,legacy,native};
  }
  const check=()=>{
   o.check();
   if(saved){const {auth,frame}=qualify();if(hash(auth)!==hash(authorization.auth)||hash(frame)!==hash(authorization.frame)||hash(event(c,ref))!==hash(saved))throw new Error('Native movement authority changed');
    for(const range of saved.after)if(hash(currentRange(frame,range.first,range.second,o))!==hash(range))throw new Error('Native movement range settlement changed');
   }else if(before&&hash(capture())!==hash(before))throw new Error('Native movement frame changed');
  };
  return tx(check,()=>{
   authorization=qualify();
   const prior=event(c,ref);
   if(prior){if(r.resolution==='requires_roll')throw Error('Owner declaration already resolved');if(prior.kind!=='native_pc_movement'||prior.requestHash!==signature||hash(prior.request)!==signature)throw new Error('Native no-roll declaration already resolved');return prior;}
   before=capture();const after=before.ranges.map(range=>({...range,band:r.updates.find(u=>u.npcId===(range.first===a?range.second:range.first)).band,authority:'native_owner_movement',movementRef:ref}));
   const row={id:ref,kind:'native_pc_movement',campaignId:c,sceneId:s,actorId:a,ownerUserId:before.auth.source.principal,encounterId:before.frame.row.id,openingRevision:before.frame.row.openingRevision,request:r,requestHash:signature,conditionHash:hash([before.legacy,before.native]),before:before.ranges,after,...(sideEffect?{sideEffect}:{}),...(rollContext?.proof?{rollProof:rollContext.proof}:{}),effectsCommitted:true,publicationAuthority:false};
   if(preview)return {...row,status:'preview',effectsCommitted:false};
   if(!verifyOwnerRolledEffect(db,row))throw Error('Exact successful native rolled movement evidence required');
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,ref,JSON.stringify(row));
   // Internal continuation completion joins the same native transaction,
   // before publishing range heads and before the movement post-check.
   if(rollContext?.completeClearanceMovement){
    if(!db.isTransaction||!sideEffect||!rollContext.proof||typeof rollContext.completeClearanceMovement!=='function')throw Error('Exact staged clearance movement transaction required');
    rollContext.completeClearanceMovement(row);
    if(!verifyCompletedOwnerMovement(db,row))throw Error('Exact staged clearance movement terminal required');
   }
   writeRangeHeads(c,s,row.openingRevision,row,after);
   saved=row;return row;
  });
 }
 // P1-02-D: an independent NPC spends the GM's Fear to take the spotlight and
 // reposition relative to an owned PC. Fear, spotlight count and the
 // range head commit together; access recorded at the old range becomes stale.
 const npcMoveKey=(c,ref)=>'npc-spotlight-move:'+hash([c,ref]);
 // SRD 2.0 pp. 50, 72, 92: preserve the affected owner damage decision window.
 function peerDefenseBusy(c,a){return !!db.prepare("SELECT 1 FROM vk3_action_events h WHERE h.campaign=? AND json_extract(h.data,'$.kind') IN ('native_pc_attack','native_pc_attack_peer_child') AND json_extract(h.data,'$.peerTarget.actorId')=? AND NOT EXISTS (SELECT 1 FROM vk3_action_events d WHERE d.campaign=h.campaign AND d.source='incoming-damage:'||h.source) LIMIT 1").get(c,a);}
 function postHitBusy(c,a,exceptRequest=null){
  return !!db.prepare("SELECT 1 FROM vk3_action_events e WHERE e.campaign=? AND json_extract(e.data,'$.kind')='native_group_reaction_trigger' AND json_extract(e.data,'$.postHit')=1 AND json_extract(e.data,'$.parentBefore.reservation.incoming.terms.actorId')=? AND json_extract(e.data,'$.request.requestRef')<>? AND NOT EXISTS (SELECT 1 FROM vk3_action_events t WHERE t.campaign=e.campaign AND json_extract(t.data,'$.requestRef')=json_extract(e.data,'$.request.requestRef') AND json_extract(t.data,'$.kind') IN ('native_group_reaction_terminal','native_group_reaction_retirement')) LIMIT 1").get(c,a,exceptRequest??'');
 }
 function ownerBusy(c,a,exceptRequest=null,exceptAction=exceptRequest){
  return postHitBusy(c,a,exceptRequest)||peerDefenseBusy(c,a)||!!(db.prepare("SELECT 1 FROM vk3_actions WHERE campaign=? AND json_extract(data,'$.actorId')=? AND id<>? AND json_extract(data,'$.status') IN ('pending','awaiting_notice','awaiting_player_roll','ready_to_resolve','awaiting_consequence') LIMIT 1").get(c,a,exceptAction??'')
   ||db.prepare("SELECT 1 FROM vk3_fear_reservations WHERE campaign=? AND request LIKE 'npc-spotlight-attack:%' AND json_extract(data,'$.terms.actorId')=? AND json_extract(data,'$.status') NOT IN ('completed','cancelled') LIMIT 1").get(c,a)
   ||db.prepare("SELECT 1 FROM vk3_action_events a WHERE a.campaign=? AND a.source LIKE 'npc-spotlight-anchor:%' AND json_extract(a.data,'$.actorId')=? AND NOT EXISTS (SELECT 1 FROM vk3_fear_reservations f WHERE f.campaign=a.campaign AND f.request=json_extract(a.data,'$.id') AND json_extract(f.data,'$.status') IN ('completed','cancelled')) LIMIT 1").get(c,a));
 }
 function npcMovementConditions(c,actor,o,distance){
  const historical=o.readHistoricalNpcConditionWindow?.(c,actor),native=o.readNativeNpcConditionWindow?.(c,actor);
  if(historical?.family!=='native_mixed_condition'||historical.complete!==true||!Array.isArray(historical.conditions)||historical.conditions.length!==historical.refs?.length||
     historical.conditions.some(row=>row.actor_key!==actor||row.data?.target?.kind!=='npc'||row.data.target.key!==actor)||
     native?.family!=='native_npc_condition'||native.complete!==true||!Array.isArray(native.conditions)||native.conditions.some(row=>row.targetActorId!==actor))throw Error('Complete native NPC movement condition history required');
  verifyConditionWindowPair(native,historical);
  const active=[...historical.conditions.filter(row=>row.status==='active'),...native.conditions.filter(row=>row.status==='active').map(row=>({data:{condition:row.condition}}))];
  const issue=movementConditionIssue(active,{range:distance,rangeBands:RANGE_BANDS});
  if(issue)throw new Error(issue);
  return hash([historical,native]);
 }
 function trackedNpcRanges(frame,npc,o){
  const active=new Set(frame.actors.map(a=>a.id));
  return frame.row.ranges.flatMap(({first,second})=>{
   const actorId=first===npc?second:second===npc?first:null;
   return active.has(actorId)?[{actorId,range:currentRange(frame,npc,actorId,o)}]:[];
  });
 }
 // SRD 2.0 pp. 51, 66-69; Veiled City Modern Equipment / Spirit Chain.
 // Forced movement uses the same tracked ranges and range heads as voluntary
 // NPC movement, but derives its authority from a successful source-qualified
 // effect rather than charging another spotlight or imposing a voluntary action.
 function previewEffectMovement(r,rule,o,requestRef=null,projectedRanges=[],receiptRef=null,postHitCause=null){
  // SRD pp. 51-52, 94: source-directed travel is not necessarily a
  // destination band relative to the attacker (River Hound / Drag Down).
  // The existing forced range writer accepts an explicit moved creature
  // and all its pairwise ranges; retain the old weapon/domain contract.
  const c=r.campaignId,s=r.sceneId,mover=r.moverId??r.npcId,anchor=r.anchorId??r.actorId,terms=r.forcedMovement;
  const travel=rule?.travelDistance!==undefined;
  if(travel&&(!RANGE_BANDS.includes(rule.travelDistance)||!['pc','npc'].includes(rule.moverKind)||!id(r.moverId)||!id(r.anchorId)||r.moverId===r.anchorId))throw Error('Exact source-directed forced travel required');
  if(!rule||!(exact(terms,'updates')||exact(terms,'context,updates')&&validForcedMovementContext(terms.context))||!Array.isArray(terms.updates)||!terms.updates.length||terms.updates.length>288||
   terms.updates.some(u=>!exact(u,'actorId,band,expectedRangeHash')||!id(u.actorId)||!RANGE_BANDS.includes(u.band)||!/^[a-f0-9]{64}$/.test(u.expectedRangeHash)))throw Error('Exact source-qualified forced movement terms required');
  // SRD p. 51: a declared approach occurs before the attack; project only
  // the exact pair affected by that owner's movement, never other pairs.
  const frame=currentScope(c,s,o),ranges=frame&&trackedNpcRanges(frame,mover,o).map(v=>({actorId:v.actorId,range:projectedRanges.find(x=>x.first===v.range.first&&x.second===v.range.second)??v.range}));
  const moved=frame?.actors.some(v=>v.id===mover)?o.readActor(c,mover):null;
  if(!moved||!['pc','npc'].includes(moved.kind)||(travel?moved.kind!==rule.moverKind:(moved.kind==='pc')!==Boolean(r.peerTargetRef))||!ranges?.length||!ranges.some(v=>v.actorId===anchor)||
   new Set(terms.updates.map(u=>u.actorId)).size!==terms.updates.length||terms.updates.length!==ranges.length)throw Error('Complete current forced movement ranges required');
  const updates=new Map(terms.updates.map(u=>[u.actorId,u]));
  if(!travel&&(updates.get(anchor)?.band!==rule.anchorBand||!rule.mandatory&&ranges.find(v=>v.actorId===anchor).range.band===rule.anchorBand)||
   ranges.some(v=>updates.get(v.actorId)?.expectedRangeHash!==hash(v.range)))throw Error('Current forced movement range and printed destination required');
  // Preserve other owners' unresolved choices. The acting owner's own roll is
  // the cause, not a competing action. No new permission to move another PC.
  // SRD pp. 48-49,51-52,94: the exact interrupted owner attempt is
    // a causal predecessor, not a competing voluntary action. Only the
    // source-qualified post-hit reaction may exempt that single attempt.
    let exceptAction=travel?requestRef:null;
    if(postHitCause){
     if(!travel||!exact(postHitCause,'attackRef,feature')||requestRef!==postHitReactionKey(postHitCause))throw Error('Exact forced movement post-hit parent required');
     const hit=readCompletedHit(db,c,postHitCause.attackRef),t=hit.reservation.incoming.terms,policy=postHitReactionRule(postHitCause.feature,t.statblockRevision);
     if(!policy||hash(policy.movement)!==hash(rule)||t.actorId!==mover||t.npcId!==anchor||t.sceneId!==s)throw Error('Exact printed post-hit movement parent required');
     const request=decode(db.prepare('SELECT data FROM vk3_requests WHERE campaign=? AND id=?').get(c,postHitCause.attackRef));
     if(request){
      const hold=event(c,'npc-post-attack-reaction-hold:'+hash(request.id)),fearHold=decode(db.prepare('SELECT data FROM vk3_roll_fear_holds WHERE campaign=? AND request=?').get(c,request.id)),action=decode(db.prepare('SELECT data FROM vk3_actions WHERE campaign=? AND id=?').get(c,request.id));
      if(hold?.interruptedOwnerRoll!==true||hold.requestRef!==request.id||hold.ownerRequestHash!==hash({...request,status:'awaiting_notice'})||hold.hitHash!==hash(hit)||!hold.rules?.some(v=>v.feature===policy.feature&&v.ruleHash===hash(policy))||fearHold?.status!=='held'||fearHold.decisionRef!==t.decisionRef||action?.status!=='awaiting_player_roll'||action.effectsCommitted!==false||action.actorId!==mover||action.ownerUserId!==t.ownerUserId||request.controlRevision!==t.controlRevision)throw Error('Exact unresolved causal owner attempt required');
      exceptAction=request.id;
     }
    }
    if(ownerBusy(c,mover,travel?requestRef:null,exceptAction)||ranges.some(v=>v.actorId!==anchor&&updates.get(v.actorId).band!==v.range.band&&ownerBusy(c,v.actorId)))throw Error('Pending action blocks forced movement');
  // SRD pp. 51, 66-69, 92: a hit-triggered pull changes a creature's
  // position regardless of its control role; it is not its own action.
  const binding=frame.row.npcs.find(v=>v.actorId===mover),profile=binding&&o.catalog.findAdversary(binding.profileRef);
  if(moved.kind==='npc'&&(!binding||profile?.sourceHash!==binding.profileHash||hash(profile.template)!==binding.profileHash))throw Error('Exact forced movement target profile required');
  // The current authenticated GM frame supplies contextual terrain rulings,
  // not player claims. Source ownership, alliance and range remain native.
  const contextual=[];
  const rooted=moved.kind==='pc'?rootedMovementSource(o.readActorSnapshot(c,mover)?.data):null;
  if(rooted){
   if(!terms.context||terms.context.ground==='unknown')throw Error('Current GM ground adjudication required for Rooted');
   if(terms.context.ground==='natural')contextual.push({feature:'Rooted',itemHash:hash(rooted)});
  }
  for(const saint of frame.row.npcs.filter(v=>v.actorId!==mover&&v.profileRef==='adversary:traffic-saint'&&frame.actors.some(a=>a.id===v.actorId))){
   const p=o.catalog.findAdversary(saint.profileRef),aura=rightOfWaySource(p);
   if(!aura||p.sourceHash!==saint.profileHash||hash(p.template)!==saint.profileHash)throw Error('Exact Right of Way source required');
   if(currentResources(c,saint).hp.current<=0)continue;
   const near=ranges.find(v=>v.actorId===saint.actorId)?.range;
   if(!near)throw Error('Current Traffic Saint range required');
   if(RANGE_BANDS.indexOf(near.band)>RANGE_BANDS.indexOf('Close'))continue;
   const world=o.readWorldSnapshot?.(c,s);
   if(world?.complete!==true||world.campaignId!==c||world.sceneId!==s||!Array.isArray(world.records))throw Error('Complete current Right of Way alliance evidence required');
   const relations=world.records.filter(v=>v.kind==='relationship'&&v.status==='active'&&v.attributes?.type==='ally'&&
    (v.subjectRef===mover&&v.attributes?.target_ref===saint.actorId||v.subjectRef===saint.actorId&&v.attributes?.target_ref===mover));
   if(!relations.length)continue;
   if(!terms.context||terms.context.routeTravel==='unknown')throw Error('Current GM marked-route travel adjudication required for Right of Way');
   if(terms.context.routeTravel==='marked')contextual.push({...aura,actorId:saint.actorId,rangeHash:hash(near),relationHash:hash(relations)});
  }
  const grace=forcedMovementPrevention(profile);
  let prevention=contextual[0]??null,prevented=!!prevention;
  if(grace){
   const prior=db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind') IN ('native_pc_attack','native_domain_damage') AND json_extract(data,'$.sceneId')=? AND json_extract(data,'$.forcedMovement.moverId')=? AND json_extract(data,'$.forcedMovement.prevented')=1 AND json_extract(data,'$.forcedMovement.prevention.feature')='Predatory Grace' LIMIT 2").all(c,s,mover).map(decode);
   // Veiled City Predatory Grace: include standalone area relocation history.
   const areaPrior=db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_pc_area_movement' AND json_extract(data,'$.sceneId')=?").all(c,s).map(decode).filter(v=>v.effects?.some(e=>e.moverId===mover&&e.prevented&&e.prevention?.feature==='Predatory Grace'));
   if(areaPrior.some(v=>!validAreaMovementReceipt(v))||prior.length+areaPrior.length>1)throw Error('Area movement prevention history requires reconciliation');
   if(prior.length>1||prior.some(v=>!(v.kind==='native_domain_damage'?verifyDomainDamageReceipt(db,v):verifyOwnerRolledEffect(db,v))||v.forcedMovement.prevention?.profileHash!==grace.profileHash||v.requestHash!==hash(v.request)))throw Error('Forced movement prevention history requires reconciliation');
   // The first attempted forced movement consumes Grace even if an
   // overlapping passive would also prevent it; both are the same instance.
   if(prior.length===0&&areaPrior.length===0){prevention=grace;prevented=true;}
  }
  const ref=receiptRef??(requestRef?'pc-attack:'+hash(requestRef):null);
  return {moverId:mover,anchorId:anchor,encounterId:frame.row.id,openingRevision:frame.row.openingRevision,rule,before:ranges.map(v=>v.range),
   after:ranges.map(({actorId,range})=>prevented||updates.get(actorId).band===range.band?range:{...range,band:updates.get(actorId).band,authority:'native_forced_movement',movementRef:ref}),
   prevented,...(terms.context?{context:terms.context}:{}),...(contextual.length?{contextualPreventions:contextual}:{}),...(prevented?{prevention}:{})};
 }
 // SRD pp. 50-51,66-69: shared cohort planner. Reuse the ordinary
 // forced-movement preview, passive prevention and pair writer. One payment.
 function validAreaMovementReceipt(row){
  return row?.kind==='native_pc_area_movement'&&row.id===moveKey(row.campaignId,row.request?.sourceRef)&&row.requestHash===hash(row.request)&&hash(areaWeaponMovementRule(row.sourceName))===hash(row.rule)&&row.effectsCommitted===true&&row.stressAfter?.current===row.stressBefore?.current+row.rule?.stressCost&&row.stressAfter.max===row.stressBefore.max&&row.stressAfter.current<=row.stressAfter.max&&Array.isArray(row.effects)&&Array.isArray(row.after)&&row.after.every(v=>row.effects.some(e=>!e.prevented&&e.after.some(x=>hash(x)===hash(v))));
 }
 function inspectAreaMovement(c,s,a,rule,o){
  const frame=currentScope(c,s,o);
  if(!frame||!frame.actors.some(v=>v.id===a))throw Error('Current area movement encounter required');
  const cohort=areaMovementCohort({campaignId:c,sceneId:s,actorId:a},rule,{readEncounter,inspectEncounterNpc,inspectEncounterRange},o);
  const targets=cohort.targets.map(t=>({...t,key:hash([c,s,a,t.actorId])})),pairs=new Map();
  for(const target of targets)for(const {range} of trackedNpcRanges(frame,target.actorId,o)){
   const key=hash([range.first,range.second]);
   pairs.set(key,{key,range,anchor:[range.first,range.second].includes(a)});
  }
  return {encounterId:frame.row.id,openingRevision:frame.row.openingRevision,cohort,targets,pairs:[...pairs.values()].sort((x,y)=>x.key.localeCompare(y.key))};
 }
 function resolveAreaMovement(input,o,preview=false){
  const {contexts,...base}=input??{};
  if(Object.hasOwn(input??{},'contexts')&&(!Array.isArray(contexts)||contexts.length>32||contexts.some(v=>!exact(v,'context,key')||!id(v.key)||!validForcedMovementContext(v.context))||new Set(contexts.map(v=>v.key)).size!==contexts.length)||!(exact(base,'actorId,campaignId,gmSourceRef,gmSourceRevision,itemId,pairs,resolution,sceneId,sourceRef,sourceRevision')||exact(base,'actorId,campaignId,expectedGeometryHash,gmSourceRef,gmSourceRevision,itemId,pairs,resolution,sceneId,sourceRef,sourceRevision')&&/^[a-f0-9]{64}$/.test(input.expectedGeometryHash))||!Array.isArray(input.pairs)||input.pairs.length>288||input.pairs.some(v=>!exact(v,'band,key')||!RANGE_BANDS.includes(v.band)||!id(v.key))||new Set(input.pairs.map(v=>v.key)).size!==input.pairs.length)throw Error('Closed native area movement terms required');
  const r=structuredClone(input),c=r.campaignId,s=r.sceneId,a=r.actorId,ref=moveKey(c,r.sourceRef),signature=hash(r);
  let before,saved;
  function capture(){
   const auth=inspectOwnerNoRoll(r,o,o.readPcLife,{preview,shared:true}),source=areaWeaponMovementSources(o.readActorSnapshot(c,a)?.data).find(v=>v.item.id===r.itemId);
   if(!source||ownerBusy(c,a))throw Error('Current equipped area movement source and free owner required');
   const {rule}=source,life=auth.life.life,cost=nativeResourcePlan(life.stress,rule.stressCost),geometry=inspectAreaMovement(c,s,a,rule,o);
   if(!geometry.targets.length||r.expectedGeometryHash&&r.expectedGeometryHash!==hash(geometry)||geometry.pairs.length!==r.pairs.length||geometry.pairs.some(p=>!r.pairs.some(v=>v.key===p.key&&(!p.anchor||v.band===rule.anchorBand))))throw Error('Exact complete area movement geometry required');
   if(r.contexts?.some(v=>!geometry.targets.some(t=>t.key===v.key)))throw Error('Exact current area movement context target required');
   const updates=new Map(r.pairs.map(v=>[v.key,v.band])),effects=geometry.targets.map(target=>{
    const mover=target.actorId;
    return previewEffectMovement({...r,npcId:mover,...(target.kind==='pc'?{peerTargetRef:mover}:{}),forcedMovement:{...(r.contexts?.some(v=>v.key===target.key)?{context:r.contexts.find(v=>v.key===target.key).context}:{}),updates:trackedNpcRanges(currentScope(c,s,o),mover,o).map(({actorId,range})=>({actorId,band:updates.get(hash([range.first,range.second])),expectedRangeHash:hash(range)}))}},rule,o,null,[],ref);
   });
   const after=new Map();
   for(const effect of effects)if(!effect.prevented)for(const range of effect.after)if(range.movementRef===ref){
    const key=hash([range.first,range.second]),old=after.get(key);
    if(old&&hash(old)!==hash(range))throw Error('Conflicting area movement pair');
    after.set(key,range);
   }
   // Veiled City MULTIPLAYER_GM_RULES.md: capture entitlement before moving
   // anyone. A hidden mover is never included in the owner's public proof.
   const visibleMovement=effects.flatMap(e=>{
    const before=e.before.find(v=>[v.first,v.second].includes(a)&&[v.first,v.second].includes(e.moverId));
    const head=o.readTargetingHead?.(c,s,geometry.openingRevision,a,e.moverId);
    return !e.prevented&&before&&head?.availability==='available'&&head.controllerUserId===auth.source.principal&&head.observerControlRevision===auth.actor.controlRevision&&(head.targetKind!=='pc'||head.rangeHash===hash(before))&&e.after.some(v=>v.movementRef===ref&&[v.first,v.second].includes(a))?[{moverId:e.moverId,headHash:hash(head),beforeHash:hash(before)}]:[];
   });
   // Veiled City MULTIPLAYER_GM_RULES.md: bind affected owner identity
   // at the effect, not from a later controller or audience inference.
   const affectedOwners=effects.flatMap(e=>{
    if(e.prevented)return [];
    const target=geometry.targets.find(t=>t.actorId===e.moverId);
    if(target.kind!=='pc')return [];
    const actor=o.readActor(c,e.moverId),moved=e.after.find(v=>v.movementRef===ref&&[v.first,v.second].includes(a));
    if(!moved)return [];
    if(actor?.controlRole!=='owner'||actor.ownerUserId!==actor.controllerUserId||!id(actor.ownerUserId)||!id(actor.controlRevision))throw Error('Exact affected PC owner required');
    return [{actorId:actor.id,ownerUserId:actor.ownerUserId,controlRevision:actor.controlRevision,band:moved.band}];
   });
   return {auth,source,life,cost,geometry,effects,visibleMovement,affectedOwners,after:[...after.values()]};
  }
  const check=()=>{o.check();if(saved){if(hash(event(c,ref))!==hash(saved)||hash(o.readPcLife(c,a)?.life.stress)!==hash(saved.stressAfter)||saved.after.some(v=>hash(currentRange(currentScope(c,s,o),v.first,v.second,o))!==hash(v)))throw Error('Native area movement settlement changed');}else if(before&&hash(capture())!==hash(before))throw Error('Native area movement terms changed');};
  return tx(check,()=>{
   const prior=event(c,ref);if(prior){if(!validAreaMovementReceipt(prior)||prior.requestHash!==signature)throw Error('Native no-roll declaration already resolved');return prior;}
   before=capture();const {auth,source,life,cost,geometry,effects,visibleMovement,affectedOwners,after}=before;
   if(preview)return {status:'preview',effectsCommitted:false,rule:source.rule};
   const stressAfter={...life.stress,current:cost.after};
   const row={id:ref,kind:'native_pc_area_movement',campaignId:c,sceneId:s,actorId:a,ownerUserId:auth.source.principal,encounterId:geometry.encounterId,openingRevision:geometry.openingRevision,request:r,requestHash:signature,rule:source.rule,sourceName:source.item.name,itemHash:hash(source.item),cohortHash:geometry.cohort.evidenceHash,stressBefore:life.stress,stressAfter,effects,visibleMovement,affectedOwners,after,effectsCommitted:true,publicationAuthority:false};
   db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify({...life,stress:stressAfter,revision:life.revision+1}),c,a);
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,ref,JSON.stringify(row));writeRangeHeads(c,s,row.openingRevision,row,after);saved=row;return row;
  });
 }
 function recordEffectMovement(row,o){
  const effect=row.forcedMovement,c=row.campaignId,s=row.sceneId;
  if(!effect||hash(event(c,row.id))!==hash(row)||!(row.kind==='native_group_reaction_effect'?hash(readReactionEffect(c,row.requestRef))===hash(row):row.kind==='native_domain_damage'?verifyDomainDamageReceipt(db,row):verifyOwnerRolledEffect(db,row)))throw Error('Exact successful forced movement effect required');
  const frame=currentScope(c,s,o);
  if(!frame||frame.row.id!==effect.encounterId||frame.row.openingRevision!==effect.openingRevision||
   hash(trackedNpcRanges(frame,effect.moverId,o).map(v=>v.range))!==hash(effect.before))throw Error('Forced movement range changed before settlement');
  if(effect.prevented)return;
  writeRangeHeads(c,s,frame.row.openingRevision,row,effect.after);
  for(const range of effect.after)if(hash(currentRange(frame,range.first,range.second,o))!==hash(range))throw Error('Forced movement range settlement changed');
 }
 function writeRangeHeads(c,s,opening,row,after){
  for(const range of after)if(range.movementRef===row.id)db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,rangeKey(s,opening,range.first,range.second,range.generation),JSON.stringify({receiptRef:row.id,receiptHash:hash(row)}));
 }
 // SRD pp. 51, 92: both kinds of creature have the same explicit pair
 // range representation; the ordinary NPC-only reader retains its gate.
 function inspectActorMovementRanges(c,s,actor,o){
  const frame=currentScope(c,s,o);
  if(!frame?.actors.some(a=>a.id===actor)||!['pc','npc'].includes(o.readActor(c,actor)?.kind))throw Error('Current encounter creature required');
  return trackedNpcRanges(frame,actor,o);
 }
 function inspectNpcMovementRanges(c,s,npc,o){
  const frame=currentScope(c,s,o);
  if(!frame?.actors.some(a=>a.id===npc)||!frame.row.npcs.some(a=>a.actorId===npc))throw new Error('Current independent encounter NPC required');
  return inspectActorMovementRanges(c,s,npc,o);
 }
 // SRD pp. 51-52, 94; Veiled City No Appeal. A verified clearance
 // is the causal trigger, not a new spotlight or an inferred PC decision.
 function conditionReactionProof(r,profileHash){
  const t=r.reaction,rule=movementReactionRule(t?.feature,profileHash);
  if(!rule||!(exact(t,'clearHash,clearRef,feature,triggerSourceRef,triggerSourceRevision')||exact(t,'clearHash,clearRef,feature,rollInteractionId,triggerSourceRef,triggerSourceRevision'))||!Object.values(t).every(id)||r.id!=='npc-condition-reaction:'+hash([t.clearRef,r.npcId,t.feature])||r.band!==rule.destination)throw Error('Exact source-owned movement reaction required');
  const clear=event(r.campaignId,t.clearRef);
  // SRD pp. 51-52, 94; No Appeal names a target, not just a PC.
  // Reuse the existing NPC temporary-condition clearance ancestry.
  if(clear?.kind==='native_npc_temporary_condition_clear'){
   const condition=event(r.campaignId,clear.conditionRef);
   if(clear.npcId!==r.actorId||clear.campaignId!==r.campaignId||clear.sceneId!==r.sceneId||clear.effectsCommitted!==true||hash(clear)!==t.clearHash||clear.id!=='npc-condition-clear:'+hash([r.campaignId,clear.request.id])||clear.requestHash!==hash(clear.request)||clear.request.npcId!==r.actorId||condition?.kind!=='native_npc_condition'||condition.targetActorId!==r.actorId||condition.status!=='cleared'||condition.clearRef!==clear.id||condition.revision!==2||!rule.conditions.includes(condition.condition)||clear.condition!==condition.condition||clear.conditionHash!==hash(Object.fromEntries(Object.entries({...condition,status:'active',revision:1}).filter(([k])=>k!=='clearRef')))||clear.cost?.fear!==1||clear.cost.fearAfter!==clear.cost.fearBefore-1||clear.spotlight?.actorId!==r.actorId||event(r.campaignId,npcMoveKey(r.campaignId,clear.request.id)))throw Error('Exact immediate NPC condition clearance required');
   const plan=event(r.campaignId,'npc-post-clear-plan:'+hash(clear.request.id));
   if(plan&&(plan.kind!=='native_npc_post_clear_plan'||plan.campaignId!==r.campaignId||plan.clearRef!==clear.id||plan.clearHash!==hash(clear)||plan.request?.id!==clear.request.id||plan.request.npcId!==r.actorId||plan.requestHash!==hash(plan.request)))throw Error('Exact staged clearance ancestry required');
   return {rule,clearRef:clear.id,clearHash:hash(clear),conditionRef:condition.id,conditionHash:clear.conditionHash,condition:condition.condition,targetKind:'npc',...(plan?{planRef:plan.id,planHash:hash(plan)}:{})};
  }
  const condition=clear&&event(r.campaignId,clear.request.conditionRef),pointer=condition&&event(r.campaignId,'pc-reaction-clear:'+hash(condition.id));
  if(clear?.kind!=='native_pc_condition_clear'||clear.actorId!==r.actorId||clear.campaignId!==r.campaignId||clear.sceneId!==r.sceneId||clear.effectsCommitted!==true||hash(clear)!==t.clearHash||clear.requestHash!==hash(clear.request)||!verifyOwnerRolledEffect(db,clear)||condition?.kind!=='native_pc_reaction_condition'||condition.actorId!==r.actorId||!rule.conditions.includes(condition.condition)||clear.conditionHash!==hash(condition)||pointer?.receiptRef!==clear.id||pointer.receiptHash!==hash(clear))throw Error('Exact committed qualifying condition clearance required');
  if(t.rollInteractionId){
   const q=clear.rollProof?.requestRef,dice=q&&decode(db.prepare('SELECT data FROM vk3_roll_events WHERE campaign=? AND request=? AND id=?').get(r.campaignId,q,clear.rollProof.rollRef));
   if(!dice||dice.interactionId!==t.rollInteractionId||t.triggerSourceRef!==clear.request.sourceRef||t.triggerSourceRevision!==clear.request.sourceRevision)throw Error('Exact rolled clearance origin required');
  }
  // A rolled clearance may include movement BEFORE clearance; an already
  // completed AFTER-clearance move is not a valid immediate trigger.
  const bundled=event(r.campaignId,moveKey(r.campaignId,clear.request.sourceRef,true));
  if(bundled){
   const q=clear.rollProof?.requestRef,binding=q&&event(r.campaignId,'owner-action-binding:'+hash(q)),plan=binding&&event(r.campaignId,binding.planRef??'owner-action-plan:'+hash([r.campaignId,clear.request.sourceRef]));
   if(!plan||plan.input.effect.movementAfter===true)throw Error('Immediate reaction requires clearance before subsequent voluntary travel');
  }
  const q=t.rollInteractionId?clear.rollProof.requestRef:null;
  const intrinsic=q&&decode(db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_owner_action_intrinsic' AND json_extract(data,'$.requestRef')=?").get(r.campaignId,q));
  if(q&&(!intrinsic||intrinsic.effectRef!==clear.id||intrinsic.effectHash!==hash(clear)||intrinsic.result.success!==true))throw Error('Exact rolled clearance intrinsic ancestry required');
  return {rule,clearRef:clear.id,clearHash:hash(clear),conditionRef:condition.id,conditionHash:hash(condition),condition:condition.condition,...(q?{rollRequestRef:q,intrinsicRef:intrinsic.id,intrinsicHash:hash(intrinsic)}:{})};
 }
 function currentConditionReaction(r,profileHash,o){
  const proof=conditionReactionProof(r,profileHash),t=r.reaction,clear=event(r.campaignId,t.clearRef),authority=o.narrativeSourceAuthority??o.sourceAuthority;
  const source=authority.inspectReference(t.triggerSourceRef,t.triggerSourceRevision),origin=authority.eventForReference(source.id);
  if(!authority.revalidate(source)||source.campaign!==r.campaignId||source.scene!==r.sceneId||source.recipients.length!==1||source.recipients[0]!==source.principal||!o.narrativeStore?.isLatestTurn(r.campaignId,source.id,r.sceneId))throw Error('Current immediate clearance narrative required');
  if(proof.targetKind!=='npc'&&(!source.actors.includes(r.actorId)||source.recipients[0]!==clear.ownerUserId))throw Error('Current clearance owner required');
  const delivered=readDeliveredNarrative(o.narrativeStore,r.campaignId,source.id);
  if(delivered.revision!==source.revision)throw Error('Exact clearance delivery required');
  if(proof.targetKind==='npc'){
   // The previous spotlight selection and acknowledged private notice
   // establish this exact clearance's immediate origin, not a later turn.
   const key='npc-spotlight:'+hash([r.campaignId,source.id,source.revision]),store=o.knowledgeStore,op=store?.proposal(r.campaignId,key),choice=store?.proposal(r.campaignId,key+':decision'),notice=store?.proposal(r.campaignId,key+':notice'),response=store?.proposal(r.campaignId,key+':notice:response');
   const plan=event(r.campaignId,'npc-post-clear-plan:'+hash(clear.request.id)),terminal=event(r.campaignId,'npc-post-clear-terminal:'+hash(clear.request.id));
   const standalone=choice?.move==='clear_condition:'+r.actorId+':'+clear.conditionRef&&hash(choice.input)===hash(clear.request);
   const bundled=choice?.move==='after_clear:'+r.actorId+':'+clear.conditionRef+':'+plan?.request?.band&&
    plan?.kind==='native_npc_post_clear_plan'&&plan.campaignId===r.campaignId&&plan.clearRef===clear.id&&plan.clearHash===hash(clear)&&
    hash(choice.input?.clearance)===clear.requestHash&&hash(Object.fromEntries(Object.entries(choice.input).filter(([k])=>k!=='clearance')))===plan.requestHash&&
    hash(plan.request)===plan.requestHash&&notice?.planRef===plan.id&&notice.planHash===hash(plan)&&!terminal;
   if(!op||op.sourceRef!==source.id||op.sourceRevision!==source.revision||op.gmSourceRef!==clear.request.gmSourceRef||op.gmSourceRevision!==clear.request.gmSourceRevision||!(standalone||bundled)||notice?.receiptRef!==clear.id||notice.receiptHash!==hash(clear)||!response?.messageId||response.audienceFingerprint!==notice.audienceFingerprint)throw Error('Exact delivered NPC clearance origin required');
   const condition=o.readNativeNpcConditionWindow(r.campaignId,r.actorId).conditions.find(v=>v.id===clear.conditionRef);
   if(condition?.status!=='cleared'||condition.clearRef!==clear.id)throw Error('Exact native NPC clearance history required');
  }else if(t.rollInteractionId){
   // SRD pp. 48, 51-52, 94: trigger from the completed intrinsic
   // effect BEFORE the optional Fear consequence, not after its narration.
   const q=clear.rollProof.requestRef,transport=o.readIncomingInteraction?.(t.rollInteractionId),intrinsic=o.readNativeOwnerActionIntrinsic?.(r.campaignId,q),settlement=event(r.campaignId,'action-roll:'+q),action=decode(db.prepare('SELECT data FROM vk3_actions WHERE campaign=? AND id=?').get(r.campaignId,q));
   const result=settlement?.evidence.result;
   if(!intrinsic||intrinsic.effectRef!==clear.id||intrinsic.effectHash!==hash(clear)||intrinsic.result.success!==true||hash(action)!==hash(intrinsic.actionAfter)||!result||result.success!==true)throw Error('Current intrinsic condition clearance required');
   const projection={status:intrinsic.allActionConsequencesCommitted?'resolved':'awaiting_consequence',requestRef:q,rollRef:clear.rollProof.rollRef,roll:{hope:result.hope,fear:result.fear,total:result.total,duality:result.duality,difficulty:result.difficulty,success:result.success},resources:settlement.effects,consequenceRef:intrinsic.id,...(intrinsic.deathRequestRef?{deathRequestRef:intrinsic.deathRequestRef}:{}),publicationAuthority:false};
   if(transport?.processing!=='committed'||transport.bindingHash!==hash(transport.binding)||transport.binding.id!==t.rollInteractionId||transport.binding.campaignId!==r.campaignId||transport.binding.sceneId!==r.sceneId||transport.binding.actorId!==r.actorId||transport.binding.principal!==clear.ownerUserId||transport.binding.requestRef!==q||transport.receipt?.id!==intrinsic.id||transport.receipt.hash!==hash(projection))throw Error('Exact committed owner roll interaction required');
   return {...proof,rollRequestRef:q,intrinsicRef:intrinsic.id,intrinsicHash:hash(intrinsic)};
  }else if(clear.rollProof){
   const dice=decode(db.prepare('SELECT data FROM vk3_roll_events WHERE campaign=? AND request=? AND id=?').get(r.campaignId,clear.rollProof.requestRef,clear.rollProof.rollRef));
   if(!dice||origin.messageId!==dice.interactionId)throw Error('Exact clearance roll publication required');
  }else if(source.id!==clear.request.sourceRef||source.revision!==clear.request.sourceRevision)throw Error('Exact clearance declaration publication required');
  return proof;
 }
 // SRD 2.0 pp. 48, 51: movement within Close may accompany an adversary
 // action. Post-attack movement is authorized only by its completed attack
 // and prequalified range plan; it does not buy a second spotlight.
 function resolveNpcSpotlightMovement(input,o,preview=false,attackRef=null,timing='before',clearRef=null){
  if(!['before','after'].includes(timing)||timing==='after'&&!attackRef&&!clearRef||attackRef&&clearRef||clearRef&&timing!=='after')throw Error('Exact NPC movement timing required');
  const simple=exact(input,'actorId,band,campaignId,expectedRangeHash,gmSourceRef,gmSourceRevision,id,npcId,sceneId');
  const reaction=input?.reaction,withdrawal=input?.band==='Out of Range';
  const complete=(withdrawal?exact(input,'actorId,band,campaignId,distance,exitEvidence,expectedRangeHash,gmSourceRef,gmSourceRevision,id,npcId,rangeUpdates,sceneId'):exact(input,reaction?'actorId,band,campaignId,distance,expectedRangeHash,gmSourceRef,gmSourceRevision,id,npcId,rangeUpdates,reaction,sceneId':'actorId,band,campaignId,distance,expectedRangeHash,gmSourceRef,gmSourceRevision,id,npcId,rangeUpdates,sceneId'))&&RANGE_BANDS.includes(input.distance)&&Array.isArray(input.rangeUpdates)&&input.rangeUpdates.length<=288&&input.rangeUpdates.every(u=>exact(u,'actorId,band,expectedRangeHash')&&id(u.actorId)&&(withdrawal?u.band==='Out of Range':RANGE_BANDS.includes(u.band)));
  if((!simple&&!complete)||!['actorId','campaignId','gmSourceRef','gmSourceRevision','id','npcId','sceneId'].every(k=>id(input[k]))||(!RANGE_BANDS.includes(input.band)&&!(withdrawal&&complete))||!/^[a-f0-9]{64}$/.test(input.expectedRangeHash??'')||typeof o?.check!=='function'||typeof o.readFearPool!=='function'||typeof o.readActor!=='function')throw new Error('Closed native NPC spotlight movement required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,s=r.sceneId,ref=npcMoveKey(c,r.id);
  if(reaction&&(attackRef||clearRef||withdrawal||!complete||RANGE_BANDS.indexOf(r.distance)>RANGE_BANDS.indexOf('Close')))throw Error('Exact immediate reaction travel required');
  if((attackRef||clearRef)&&(withdrawal||!complete||(attackRef?r.id!==attackRef:clearRef!=='npc-condition-clear:'+hash([c,r.id]))||RANGE_BANDS.indexOf(r.distance)>RANGE_BANDS.indexOf('Close')))throw new Error('Explicit NPC travel within Close required for a combined action');
  let before,saved,pool,withdrawalHead;
  function completionProof(){
   if(timing!=='after')return null;
   // SRD pp. 51-52: once a temporary condition is cleared on this
   // spotlight, reuse that exact paid action for the accompanying travel.
   if(clearRef){
    const clear=event(c,clearRef),condition=o.readNativeNpcConditionWindow(c,r.npcId).conditions.find(v=>v.id===clear?.conditionRef);
    if(clear?.kind!=='native_npc_temporary_condition_clear'||clear.id!==clearRef||clear.campaignId!==c||clear.sceneId!==s||
      clear.npcId!==r.npcId||clear.requestHash!==hash(clear.request)||clear.request.gmSourceRef!==r.gmSourceRef||
      clear.request.gmSourceRevision!==r.gmSourceRevision||clear.effectsCommitted!==true||clear.cost?.fear!==1||
      clear.spotlight?.actorId!==r.npcId||condition?.status!=='cleared'||condition.clearRef!==clearRef)
      throw Error('Exact completed temporary condition clearance required');
    const plan=event(c,'npc-post-clear-plan:'+hash(r.id));
    if(!plan)return {clearRef,clearHash:hash(clear)};
    const resolution=event(c,'npc-post-clear-resolution:'+hash(r.id));
    if(plan.kind!=='native_npc_post_clear_plan'||plan.campaignId!==c||plan.clearRef!==clear.id||plan.clearHash!==hash(clear)||plan.requestHash!==signature||hash(plan.request)!==signature||
     resolution?.kind!=='native_npc_post_clear_resolution'||resolution.campaignId!==c||resolution.requestRef!==r.id||resolution.planRef!==plan.id||resolution.planHash!==hash(plan)||resolution.clearHash!==hash(clear)||resolution.move!=='pass'||resolution.reactionRef!==null||resolution.reactionHash!==null)throw Error('Exact completed clearance reaction decision required');
    return {clearRef,clearHash:hash(clear),planRef:plan.id,planHash:hash(plan),resolutionRef:resolution.id,resolutionHash:hash(resolution)};
   }
   const plan=event(c,'npc-post-attack-plan:'+hash(attackRef));
   const reservation=decode(db.prepare('SELECT data FROM vk3_fear_reservations WHERE campaign=? AND request=?').get(c,attackRef));
   if(plan?.kind!=='native_npc_post_attack_plan'||plan.requestHash!==signature||hash(plan.request)!==signature||
     reservation?.status!=='completed'||!reservation.completion||reservation.terms?.actorId!==r.actorId||reservation.terms?.npcId!==r.npcId||
     reservation.terms?.sceneId!==s||reservation.completion.deathOutcomeRef)throw Error('Exact completed NPC attack and unchanged post-attack plan required');
   const hold=event(c,'npc-post-attack-reaction-hold:'+hash(attackRef));
   if(!hold)return {planRef:plan.id,planHash:hash(plan),completionHash:hash(reservation.completion)};
   const resolution=event(c,'npc-post-attack-reaction-resolution:'+hash(attackRef));
   if(hold.kind!=='native_npc_post_attack_reaction_hold'||hold.campaignId!==c||hold.requestRef!==attackRef||hold.planHash!==hash(plan)||hold.completionHash!==hash(reservation.completion)||
    resolution?.kind!=='native_npc_post_attack_reaction_resolution'||resolution.campaignId!==c||resolution.requestRef!==attackRef||resolution.holdHash!==hash(hold)||!Array.isArray(resolution.decisions)||resolution.decisions.length!==hold.rules?.length||
    resolution.decisions.some((v,i)=>v.feature!==hold.rules[i].feature||v.terminalRef&&hash(event(c,v.terminalRef))!==v.terminalHash))throw Error('Exact completed post-hit reaction decision required');
   return {planRef:plan.id,planHash:hash(plan),completionHash:hash(reservation.completion),reactionResolutionRef:resolution.id,reactionResolutionHash:hash(resolution)};
  }
  function exitProof(){
   if(!withdrawal)return null;
   const e=r.exitEvidence;
   if(!exact(e,'end,sourceRef,sourceRevision,start')||![e.sourceRef,e.sourceRevision].every(id)||![e.start,e.end].every(Number.isSafeInteger)||e.start<0||e.end<=e.start||e.end-e.start>1000)throw Error('Exact delivered exit opportunity required');
   const source=o.narrativeSourceAuthority?.inspectReference(e.sourceRef,e.sourceRevision);
   if(!source||!o.narrativeSourceAuthority.revalidate(source)||source.campaign!==c||source.scene!==s||source.actors.length!==1||source.actors[0]!==r.actorId||source.recipients.length!==1||source.recipients[0]!==source.principal||!o.narrativeStore?.isLatestTurn(c,e.sourceRef,s))throw Error('Current owner-entitled exit opportunity required');
   const proof=readDeliveredNarrative(o.narrativeStore,c,e.sourceRef),text=proof.text.slice(e.start,e.end);
   if(proof.revision!==e.sourceRevision||proof.audience.scene!==s||hash(proof.audience.recipients)!==hash(source.recipients)||e.end>proof.text.length||!text.trim()||proof.text.indexOf(text)!==e.start||proof.text.lastIndexOf(text)!==e.start)throw Error('Exact unique delivered exit evidence required');
   return {sourceRef:e.sourceRef,sourceRevision:e.sourceRevision,receiptHash:proof.receiptHash,excerptHash:hash(text)};
  }
  function capture(){
   const gm=o.gmSourceAuthority.inspectReference(r.gmSourceRef,r.gmSourceRevision),control=o.gmSourceAuthority.inspectControl(gm);
   if(!o.gmSourceAuthority.revalidate(gm)||gm.campaign!==c||gm.scene!==s||control.role!=='ai_gm'||control.kind!=='independent_npc'||!control.actorIds.includes(r.npcId))throw new Error('Current independent GM spotlight authority required');
   const frame=currentScope(c,s,o),pc=o.readActor(c,r.actorId);
   const npcAnchor=reaction&&pc?.kind==='npc'&&frame?.row.npcs.some(v=>v.actorId===r.actorId);
   const ownerAnchor=frame?.row.humans.some(v=>v.actorId===r.actorId)&&pc?.kind==='pc'&&pc.controlRole==='owner'&&pc.ownerUserId===pc.controllerUserId;
   if(!frame||r.npcId===r.actorId||!frame.row.npcs.some(v=>v.actorId===r.npcId)||![r.npcId,r.actorId].every(x=>frame.actors.some(v=>v.id===x))||pc?.status!=='active'||!(npcAnchor||ownerAnchor))throw new Error('Current encounter NPC and qualified target required');
   if(npcAnchor&&inspectEncounterNpc(c,s,r.actorId,o).hp.current<=0)throw Error('Living reaction target required');
   const npc=inspectEncounterNpc(c,s,r.npcId,o);
   if(npc.hp.current<=0)throw new Error('Defeated NPC cannot move');
   const reactionProof=reaction?currentConditionReaction(r,npc.profileHash,o):null;
   if(reactionProof&&Boolean(npcAnchor)!==(reactionProof.targetKind==='npc'))throw Error('Exact clearance target role required');
   const conditionHash=npcMovementConditions(c,r.npcId,o,r.distance);
   const ranges=trackedNpcRanges(frame,r.npcId,o),range=ranges.find(v=>v.actorId===r.actorId)?.range;
   if(!range)throw new Error('Current explicit native range required');
   const exit=exitProof();
   if(withdrawal&&(ranges.length!==frame.actors.length-1||frame.actors.some(a=>ownerBusy(c,a.id))||frame.scene.participants.some(p=>ownerBusy(c,p.actorId))))throw Error('Complete current encounter ranges and settled owner choices required for withdrawal');
   const difference=withdrawal?1:Math.abs(RANGE_BANDS.indexOf(range.band)-RANGE_BANDS.indexOf(r.band));
   if(hash(range)!==r.expectedRangeHash||difference===0||simple&&difference!==1)throw new Error('Current range and one-band NPC movement or explicit travel required');
   const peers=ranges.filter(v=>v.actorId!==r.actorId),updates=new Map((r.rangeUpdates??[]).map(u=>[u.actorId,u]));
   if(updates.size!==peers.length||updates.size!==(r.rangeUpdates??[]).length||peers.some(v=>updates.get(v.actorId)?.expectedRangeHash!==hash(v.range)))throw new Error('Complete current NPC movement ranges required');
   // Never change distance under a pending owner action or spotlight attack.
   if(ownerBusy(c,r.actorId,reactionProof?.rollRequestRef)||peers.some(v=>updates.get(v.actorId).band!==v.range.band&&ownerBusy(c,v.actorId)))throw new Error('Pending owner action blocks NPC spotlight movement');
   const fear=o.readFearPool(c);
   if(!Number.isSafeInteger(fear?.available)||!reaction&&timing!=='after'&&fear.available<1)throw new Error('One unreserved Fear required');
   let reactionCost=null,npcPool=null;
   if(reactionProof){
    if(RANGE_BANDS.indexOf(range.band)>RANGE_BANDS.indexOf(reactionProof.rule.maximumRange))throw Error('Clearance reaction target outside printed range');
    npcPool=currentResources(c,frame.row.npcs.find(v=>v.actorId===r.npcId));
    reactionCost=featureCostPlan(reactionProof.rule,{timing:'reaction',fear:fear.available,stress:npcPool.stress.current,stressMax:npcPool.stress.max});
   }
   return {frame,ranges,fear,conditionHash,exit,completion:completionProof(),...(reactionProof?{reactionProof,reactionCost,npcPool}:{})};
  }
  const check=()=>{
   o.check();
   if(saved){
    const frame=currentScope(c,s,o);
    const gm=o.gmSourceAuthority.inspectReference(r.gmSourceRef,r.gmSourceRevision);
    const ranges=withdrawal?[]:trackedNpcRanges(frame,r.npcId,o).map(v=>v.range);
    const expected=withdrawal?{...before.frame,row:withdrawRoster(before.frame.row,r.npcId),actors:before.frame.actors.filter(a=>a.id!==r.npcId)}:before.frame;
    if(reaction&&hash(currentResources(c,frame.row.npcs.find(v=>v.actorId===r.npcId)))!==hash({...before.npcPool,stress:saved.cost.stressAfter,revision:before.npcPool.revision+1}))throw Error('Movement reaction resource settlement changed');
    if(hash(frame)!==hash(expected)||!o.gmSourceAuthority.revalidate(gm)||hash(event(c,ref))!==hash(saved)||hash(o.readFearPool(c))!==hash(pool)||npcMovementConditions(c,r.npcId,o,r.distance)!==before.conditionHash||(withdrawal?hash(exitProof())!==hash(before.exit)||hash(event(c,extensionHead(s,frame.row.openingRevision)))!==hash(withdrawalHead):hash(ranges)!==hash(saved.after)))throw new Error('Native NPC spotlight movement changed');
   }
   else if(before&&hash(capture())!==hash(before))throw new Error('Native NPC spotlight frame changed');
  };
  return tx(check,()=>{
   const prior=event(c,ref);
   if(prior){if(prior.kind!=='native_npc_spotlight_movement'||prior.requestHash!==signature||(prior.attackRef??null)!==attackRef||(prior.timing??'before')!==timing||(prior.clearRef??null)!==clearRef)throw new Error('Immutable NPC spotlight movement conflict');return prior;}
   before=capture();
   const {frame,ranges,fear}=before,after=ranges.map(({actorId,range})=>{
    const band=actorId===r.actorId?r.band:r.rangeUpdates.find(u=>u.actorId===actorId).band;
    return band===range.band?range:{...range,band,authority:'native_npc_spotlight_movement',movementRef:ref};
   });
   const cost=reaction?{fear:before.reactionCost.fear,npcStress:before.reactionCost.npc_stress,stressBefore:before.npcPool.stress,stressAfter:{...before.npcPool.stress,current:before.npcPool.stress.current+before.reactionCost.npc_stress}}:attackRef?{fear:0,attackRef}:clearRef?{fear:0,clearRef}:{fear:1,fearBefore:fear.amount,fearAfter:fear.amount-1};
   const row={id:ref,kind:'native_npc_spotlight_movement',campaignId:c,sceneId:s,npcId:r.npcId,actorId:r.actorId,encounterId:frame.row.id,openingRevision:frame.row.openingRevision,request:r,requestHash:signature,before:ranges.map(v=>v.range),after,cost,...(reaction?{reactionProof:before.reactionProof}:{}),...(withdrawal?{withdrawal:true,previousRosterHash:hash(frame.row),exitProof:before.exit}:{}),...(attackRef?{attackRef}:{}),...(clearRef?{clearRef}:{}),...(timing==='after'?{timing,completion:before.completion}:{}),effectsCommitted:true,publicationAuthority:false};
   if(preview)return {...row,status:'preview',effectsCommitted:false};
   if(reaction){
    db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...before.npcPool,stress:cost.stressAfter,revision:before.npcPool.revision+1}),c,resourceKey(r.npcId));
   }else if(!attackRef&&!clearRef)db.prepare('UPDATE vk3_fear_pool SET amount=? WHERE campaign=?').run(fear.amount-1,c);
   const done=reaction?row:{...row,spotlight:clearRef?event(c,clearRef).spotlight:advanceNativeSpotlight(db,c,s,frame.row.id,r.npcId)};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,ref,JSON.stringify(done));
   if(withdrawal){
    const headRef=extensionHead(s,frame.row.openingRevision),old=event(c,headRef);
    if((old?.refs?.length??0)>=32)throw Error('Encounter extension history requires curation');
    withdrawalHead={refs:[...(old?.refs??[]),ref],hash:hash(withdrawRoster(frame.row,r.npcId))};
    db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,headRef,JSON.stringify(withdrawalHead));
   }
   else writeRangeHeads(c,s,frame.row.openingRevision,done,after);
   saved=done;pool=o.readFearPool(c);return done;
  });
 }
 const readNpcSpotlightMovement=(c,ref)=>event(c,npcMoveKey(c,ref));
 function inspectEncounterRange(c,s,first,second,options){
  const frame=currentScope(c,s,options);
  if(!frame||first===second||![first,second].every(ref=>frame.actors.some(a=>a.id===ref)))throw new Error('Current native range participants required');
  return Object.freeze(currentRange(frame,first,second,options));
 }
 // Directional, independently adjudicated access is deliberately separate
 // from PC target visibility and from symmetric distance.
 const accessKey=(s,opening,npc,pc)=>'attack-access-head:'+hash([s,opening,npc,pc]);
 const accessEvent=(c,ref)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
 function accessFrame(c,s,npc,pc,options){
  const frame=currentScope(c,s,options),attacker=frame?.row.npcs.find(n=>n.actorId===npc),target=frame?.row.humans.find(a=>a.actorId===pc),owner=options.readActor(c,pc);
  if(!frame||!attacker||!target||owner?.kind!=='pc'||owner.controlRole!=='owner'||owner.ownerUserId!==owner.controllerUserId||![npc,pc].every(id=>frame.actors.some(a=>a.id===id)))throw new Error('Current independent attacker and owned encounter PC required');
  const range=inspectEncounterRange(c,s,npc,pc,options);
  return {encounterId:frame.row.id,opening:frame.row.openingRevision,attackerControlRevision:attacker.controlRevision,targetControlRevision:target.controlRevision,targetAttendanceRevision:frame.scene.participantRevisions?.[pc]??frame.scene.revision,range};
 }
 function readAccessHead(c,s,opening,npc,pc){
  const row=accessEvent(c,accessKey(s,opening,npc,pc));
  if(row&&(row.kind!=='native_encounter_attack_access'||row.campaignId!==c||row.sceneId!==s||row.openingRevision!==opening||row.npcId!==npc||row.actorId!==pc||!Number.isSafeInteger(row.revision)||row.revision<1||!['available','unavailable'].includes(row.availability)||hash(accessEvent(c,row.id))!==hash(row)))throw new Error('Native attack access history requires reconciliation');
  return row;
 }
 function recordEncounterAttackAccess(input,options){
  if(!exact(input,'actorId,availability,campaignId,expectedRevision,id,npcId,sceneId,sourceRef,sourceRevision')||!['actorId','campaignId','id','npcId','sceneId','sourceRef','sourceRevision'].every(k=>id(input[k]))||!['available','unavailable'].includes(input.availability)||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||input.expectedRevision>=Number.MAX_SAFE_INTEGER||typeof options?.check!=='function')throw new Error('Closed native attack access adjudication required');
  const r=structuredClone(input),signature=hash(r),ref='attack-access:'+hash([r.campaignId,r.id]),authority=options.gmSourceAuthority;
  function capture(){
   options.check();
   const source=authority.inspectReference(r.sourceRef,r.sourceRevision),control=authority.inspectControl(source);
   if(hash(input)!==signature||!authority.revalidate(source)||source.campaign!==r.campaignId||source.scene!==r.sceneId||control.role!=='ai_gm'||control.kind!=='independent_npc'||!control.actorIds.includes(r.npcId))throw new Error('Current independent native attack access authority required');
   return accessFrame(r.campaignId,r.sceneId,r.npcId,r.actorId,options);
  }
  const before=capture(),check=()=>{if(hash(capture())!==hash(before))throw new Error('Native attack access frame changed');};
  return tx(check,()=>{
   const prior=accessEvent(r.campaignId,ref);if(prior){if(hash(prior.request)!==signature||hash(prior.frame)!==hash(before))throw new Error('Immutable native attack access conflict');return prior;}
   const old=readAccessHead(r.campaignId,r.sceneId,before.opening,r.npcId,r.actorId);
   if((old?.revision??0)!==r.expectedRevision)throw new Error('Native attack access revision conflict');
   const row={id:ref,kind:'native_encounter_attack_access',campaignId:r.campaignId,sceneId:r.sceneId,openingRevision:before.opening,npcId:r.npcId,actorId:r.actorId,availability:r.availability,revision:r.expectedRevision+1,request:r,frame:before,publicationAuthority:false,actionOpportunity:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(r.campaignId,ref,JSON.stringify(row));
   db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(r.campaignId,accessKey(r.sceneId,before.opening,r.npcId,r.actorId),JSON.stringify(row));
   return row;
  });
 }
 function inspectEncounterAttackAccess(c,s,npc,pc,options){
  const frame=accessFrame(c,s,npc,pc,options),row=readAccessHead(c,s,frame.opening,npc,pc);
  if(!row||hash(row.frame)!==hash(frame))throw new Error('Current directional native attack access required');
  const origin=options.gmSourceAuthority.inspectRecordedOrigin(row.request.sourceRef,row.request.sourceRevision);
  if(origin.role!=='ai_gm'||origin.campaignId!==c||origin.sceneId!==s||!origin.actorIds.includes(npc)||hash(accessFrame(c,s,npc,pc,options))!==hash(frame)||hash(readAccessHead(c,s,frame.opening,npc,pc))!==hash(row))throw new Error('Native attack access authority changed');
  return row;
 }
 // Native-private readers only; no audience, target entitlement or generic AI
 // state_inspect adapter is minted by these internal mechanics operations.
 return Object.freeze({initializeEncounter:(input,options)=>execute(input,options),previewEncounter:(input,options)=>execute(input,options,true),readEncounterOpening:read,readEncounterRoster:roster,readNpcArrivalStatus,extendEncounter:(input,options)=>extend(input,options),previewEncounterExtension:(input,options)=>extend(input,options,true),readEncounter,inspectEncounterNpc,inspectEncounterRange,inspectNpcMovementRanges,inspectActorMovementRanges,recordEncounterAttackAccess,inspectEncounterAttackAccess,readEncounterAttackAccessHead:readAccessHead,resolveMovement,resolveNpcAttackMovement:(input,options,attackRef,timing='before',preview=false)=>resolveNpcSpotlightMovement(input,options,preview,attackRef,timing),resolveNpcClearMovement:(input,options,clearRef,preview=false)=>resolveNpcSpotlightMovement(input,options,preview,null,'after',clearRef),previewNpcSpotlightMovement:(input,options)=>resolveNpcSpotlightMovement(input,options,true),commitNpcSpotlightMovement:(input,options)=>resolveNpcSpotlightMovement(input,options),readNpcSpotlightMovement,previewEffectMovement,recordEffectMovement,inspectAreaMovement,resolveAreaMovement,readOwnerSpotlightBusy:(c,a)=>ownerBusy(c,a),readPeerDefenseBusy:peerDefenseBusy});
}
