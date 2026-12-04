// Rule reference (native audit):
// SRD 2.0 pp. 48, 51-52: movement, range, conditions
// pp. 93-96: adversaries/encounters. Veiled City content/ENGINE/MULTIPLAYER_ENCOUNTER_GUIDE.md
// ENGINE/MULTIPLAYER_GM_RULES.md sections 2, 5, 16.
import {readDeliveredNarrative} from '../publication-memory.js';
import {verifyOwnerRolledEffect} from './owner-rolled-effect.js';
import {advanceNativeSpotlight} from './action-roll-settlement.js';
import {inspectOwnerNoRoll} from './owner-no-roll-adjudication.js';
import {movementConditionIssue} from '../../frameworks/daggerheart/native-condition-rules.js';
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
export function createEncounterState({db,tx}){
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
  if(sourceAuthority.revalidate(source)!==true||source.campaign!==input.campaignId||source.scene!==input.sceneId||control.role!=='ai_gm'||control.kind!=='independent_npc'||!Array.isArray(control.actorIds)||scene?.id!==input.sceneId||scene.campaignId!==input.campaignId||scene.status!=='active'||!id(scene.authorityRevision??scene.revision)||session?.id!==scene.sessionId||session.campaignId!==input.campaignId||session.status!=='active')throw new Error('Current independent GM encounter frame required');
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
  const ids=new Set([...npcs,...humans].map(a=>a.actorId).concat(existingIds)),independent=new Set(npcs.map(a=>a.actorId)),pairs=new Set();
  const ranges=input.ranges.map(r=>{
   if(!exact(r,'band,first,second')||r.first===r.second||!ids.has(r.first)||!ids.has(r.second)||!independent.has(r.first)&&!independent.has(r.second)||!RANGE_BANDS.includes(r.band))throw new Error('Initial NPC-relative native range adjudication required');
   const [first,second]=[r.first,r.second].sort(),pair=hash([first,second]);if(pairs.has(pair))throw new Error('Unique initial range pair required');pairs.add(pair);return {first,second,band:r.band};
  }).sort((a,b)=>a.first.localeCompare(b.first)||a.second.localeCompare(b.second));
  return {scene,session,source,control,npcs,humans,ranges};
 }
 function execute(input,options,preview=false){
  if(!exact(input,'campaignId,id,npcs,ranges,sceneId,sourceRef,sourceRevision')||!['campaignId','id','sceneId','sourceRef','sourceRevision'].every(k=>id(input[k]))||!Array.isArray(input.npcs)||input.npcs.length<1||input.npcs.length>32||!Array.isArray(input.ranges)||input.ranges.length>4096||typeof options?.check!=='function')throw new Error('Closed native encounter initialization required');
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
   if(!e||e.id!==ref||e.kind!=='native_encounter_extension'||e.campaignId!==c||e.sceneId!==s||e.openingRevision!==o||e.encounterId!==base.id||e.previousHash!==hash(row)||e.requestHash!==hash(e.request)||ref!==extensionRef(c,e.request.id)||e.request.expectedRevision!==row.revision||e.effectsCommitted!==true||e.publicationAuthority!==false||!Array.isArray(e.npcs)||!Array.isArray(e.ranges)||!e.npcs.length||e.npcs.some(n=>row.actorIds.includes(n.actorId))||e.ranges.some(r=>row.ranges.some(v=>v.first===r.first&&v.second===r.second)))throw Error('Encounter extension ancestry requires reconciliation');
   const renewed=new Set(e.npcs.filter(n=>(row.withdrawn??[]).includes(n.actorId)).map(n=>n.actorId));
   if(e.npcs.some(n=>(n.admissionRef??null)!==(renewed.has(n.actorId)?ref:null))||e.ranges.some(r=>(r.generation??null)!==(renewed.has(r.first)||renewed.has(r.second)?ref:null)))throw Error('Encounter re-entry ancestry requires reconciliation');
   row=addRoster(row,e.npcs,e.ranges);
  }
  if(head.hash!==hash(row))throw Error('Encounter extension head requires reconciliation');
  return row;
 }
 function extend(input,options,preview=false){
  if(!exact(input,'campaignId,expectedRevision,id,npcs,ranges,sceneId,sourceRef,sourceRevision')||!['campaignId','id','sceneId','sourceRef','sourceRevision'].every(k=>id(input[k]))||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<1||!Array.isArray(input.npcs)||input.npcs.length<1||input.npcs.length>32||!Array.isArray(input.ranges)||input.ranges.length>4096||typeof options?.check!=='function')throw Error('Closed native encounter extension required');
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
   if(extra.ranges.some(v=>!allowed.has(v.first)||!allowed.has(v.second)||frame.row.ranges.some(r=>r.first===v.first&&r.second===v.second)||
    (!incoming.has(v.first)&&!incoming.has(v.second))))throw Error('Only fresh explicit encounter ranges may be established');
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
    if(!frame||prior.kind!=='native_encounter_extension'||prior.requestHash!==signature||hash(prior.request)!==signature||prior.encounterId!==frame.row.id||prior.openingRevision!==frame.row.openingRevision||source.campaign!==c||source.scene!==s||control.role!=='ai_gm'||control.kind!=='independent_npc'||!r.npcs.every(n=>source.actors.includes(n.actorId)))throw Error('Immutable encounter extension conflict');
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
 const moveKey=(c,source)=>'pc-no-roll:'+hash([c,source]);
 const rangeKey=(s,opening,first,second,generation)=>'movement-range-head:'+hash([s,opening,first,second,...(generation?[generation]:[])]);
 const event=(c,ref)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
 function currentRange(frame,first,second,o){
  const [a,b]=[first,second].sort(),initial=frame.row.ranges.filter(r=>r.first===a&&r.second===b);
  if(initial.length!==1||!RANGE_BANDS.includes(initial[0].band))throw new Error('Current explicit native range required; membership is insufficient');
  const c=frame.row.campaignId,s=frame.row.sceneId,head=event(c,rangeKey(s,frame.row.openingRevision,a,b,initial[0].generation));
  const base={encounterId:frame.row.id,campaignId:c,sceneId:s,...initial[0],authority:frame.row.rangeAuthority};
  if(!head)return base;
  const move=event(c,head.receiptRef),after=move?.after?.find(r=>r.first===a&&r.second===b);
  if(move?.kind==='native_npc_spotlight_movement'){
   const other=move.npcId===a?b:move.npcId===b?a:null;
   const band=other===move.actorId?move.request?.band:move.request?.rangeUpdates?.find(u=>u.actorId===other)?.band;
   if(!other||!band||move.id!==npcMoveKey(c,move.request?.id)||move.campaignId!==c||move.sceneId!==s||move.encounterId!==frame.row.id||move.openingRevision!==frame.row.openingRevision||move.requestHash!==hash(move.request)||move.effectsCommitted!==true||hash(move)!==head.receiptHash||after?.band!==band||!RANGE_BANDS.includes(band)||after.movementRef!==move.id)throw new Error('Native NPC movement range ancestry requires reconciliation');
   const gm=o.gmSourceAuthority.inspectRecordedOrigin(move.request.gmSourceRef,move.request.gmSourceRevision);
   if(gm.campaignId!==c||gm.sceneId!==s||gm.role!=='ai_gm'||!gm.actorIds.includes(move.npcId))throw new Error('Native NPC movement GM ancestry changed');
   return after;
  }
  if(!move||move.id!==moveKey(c,move.request?.sourceRef)||move.kind!=='native_pc_movement'||move.campaignId!==c||move.sceneId!==s||move.encounterId!==frame.row.id||move.openingRevision!==frame.row.openingRevision||![a,b].includes(move.actorId)||move.requestHash!==hash(move.request)||move.effectsCommitted!==true||!verifyOwnerRolledEffect(db,move)||hash(move)!==head.receiptHash||!after||!RANGE_BANDS.includes(after.band)||after.movementRef!==move.id||hash(head)!==hash({receiptRef:move.id,receiptHash:hash(move)}))throw new Error('Native movement range ancestry requires reconciliation');
  const gm=o.gmSourceAuthority.inspectRecordedOrigin(move.request.gmSourceRef,move.request.gmSourceRevision);
  if(gm.campaignId!==c||gm.sceneId!==s||gm.role!=='ai_gm'||gm.actorIds.length!==0)throw new Error('Native movement GM ancestry changed');
  return after;
 }
 function resolveMovement(input,o,preview=false,rollContext=null){
  if(!exact(input,'actorId,campaignId,distance,gmSourceRef,gmSourceRevision,resolution,sceneId,sourceRef,sourceRevision,updates')||!RANGE_BANDS.includes(input.distance)||!Array.isArray(input.updates)||!input.updates.length||input.updates.length>32||input.updates.some(u=>!exact(u,'band,expectedRangeHash,npcId')||!id(u.npcId)||!RANGE_BANDS.includes(u.band)||!/^([a-f0-9]{64})$/.test(u.expectedRangeHash??''))||new Set(input.updates.map(u=>u.npcId)).size!==input.updates.length||typeof o?.check!=='function'||typeof o.readNativePcReactionConditionWindow!=='function'||typeof o.readHistoricalPcConditionWindow!=='function'||typeof o.readPcLife!=='function')throw new Error('Closed native movement adjudication required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,s=r.sceneId,a=r.actorId,ref=moveKey(c,r.sourceRef);
  let before,saved,authorization;
  function qualify(){
   const auth=inspectOwnerNoRoll(r,o,o.readPcLife,{preview,rolled:!!rollContext?.proof});
   if(hash(input)!==signature)throw new Error('Native movement request changed');
   const frame=currentScope(c,s,o);
   if(!frame||!frame.row.humans.some(v=>v.actorId===a&&v.controlRevision===auth.actor.controlRevision)||!frame.actors.some(v=>v.id===a))throw new Error('Current native movement encounter required');
   return {auth,frame};
  }
  function capture(){
   const {auth,frame}=qualify(),npcIds=frame.row.npcs.filter(v=>frame.actors.some(x=>x.id===v.actorId)).map(v=>v.actorId).sort();
   if(hash([...r.updates.map(u=>u.npcId)].sort())!==hash(npcIds))throw new Error('Exact complete current NPC-relative movement ranges required');
   const legacy=o.readHistoricalPcConditionWindow(c,a),native=o.readNativePcReactionConditionWindow(c,a);
   if(legacy?.complete!==true||legacy.family!=='pc_native_condition'||!Array.isArray(legacy.conditions)||native?.complete!==true||native.family!=='native_pc_reaction_condition'||!Array.isArray(native.conditions))throw new Error('Complete native movement condition history required');
   const active=[...legacy.conditions.filter(v=>v.status==='active'),...native.conditions.filter(v=>v.status==='active').map(v=>({data:{condition:v.condition,maxMovement:v.maxMovement}}))];
   const issue=movementConditionIssue(active,{range:r.distance,rangeBands:RANGE_BANDS});
   if(issue)throw new Error(issue);
   // Until broader changed-stakes execution is qualified, a pending action
   // for this owner or an active cohort containing them blocks movement.
   if(db.prepare("SELECT 1 FROM vk3_actions WHERE campaign=? AND json_extract(data,'$.actorId')=? AND id<>? AND ((json_extract(data,'$.sourceRef')=? AND (json_extract(data,'$.status')<>'cancelled' OR ?=0 OR NOT EXISTS (SELECT 1 FROM vk3_action_events e WHERE e.campaign=vk3_actions.campaign AND json_extract(e.data,'$.kind')='native_owner_roll_withdrawal' AND json_extract(e.data,'$.requestRef')=vk3_actions.id) OR NOT EXISTS (SELECT 1 FROM vk3_action_events e WHERE e.campaign=vk3_actions.campaign AND json_extract(e.data,'$.kind')='native_owner_action_roll_binding' AND json_extract(e.data,'$.requestRef')=vk3_actions.id))) OR json_extract(data,'$.status') IN ('pending','awaiting_notice','awaiting_player_roll','ready_to_resolve','awaiting_consequence')) LIMIT 1").get(c,a,rollContext?.requestRef??"",r.sourceRef,Number(r.resolution==="requires_roll"))||db.prepare("SELECT 1 FROM vk3_action_events e JOIN vk3_actions p ON p.campaign=e.campaign AND p.id=json_extract(e.data,'$.requestRef') WHERE e.campaign=? AND json_extract(e.data,'$.kind')='native_group_reaction_activation' AND json_extract(p.data,'$.status')='awaiting_consequence' AND EXISTS (SELECT 1 FROM json_each(e.data,'$.notices') n WHERE json_extract(n.value,'$.actorId')=?) LIMIT 1").get(c,a))throw new Error('Native owner action or cohort requires settlement before movement');
   const ranges=npcIds.map(n=>currentRange(frame,a,n,o));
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
   const row={id:ref,kind:'native_pc_movement',campaignId:c,sceneId:s,actorId:a,ownerUserId:before.auth.source.principal,encounterId:before.frame.row.id,openingRevision:before.frame.row.openingRevision,request:r,requestHash:signature,conditionHash:hash([before.legacy,before.native]),before:before.ranges,after,...(rollContext?.proof?{rollProof:rollContext.proof}:{}),effectsCommitted:true,publicationAuthority:false};
   if(preview)return {...row,status:'preview',effectsCommitted:false};
   if(!verifyOwnerRolledEffect(db,row))throw Error('Exact successful native rolled movement evidence required');
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,ref,JSON.stringify(row));
   for(const range of after)db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,rangeKey(s,row.openingRevision,range.first,range.second,range.generation),JSON.stringify({receiptRef:ref,receiptHash:hash(row)}));
   saved=row;return row;
  });
 }
 // P1-02-D: an independent NPC spends the GM's Fear to take the spotlight and
 // reposition relative to an owned PC. Fear, spotlight count and the
 // range head commit together; access recorded at the old range becomes stale.
 const npcMoveKey=(c,ref)=>'npc-spotlight-move:'+hash([c,ref]);
 // SRD 2.0 pp. 50, 72, 92: preserve the affected owner damage decision window.
 function ownerBusy(c,a){
  return !!(db.prepare("SELECT 1 FROM vk3_actions WHERE campaign=? AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.status') IN ('pending','awaiting_notice','awaiting_player_roll','ready_to_resolve','awaiting_consequence') LIMIT 1").get(c,a)
   ||db.prepare("SELECT 1 FROM vk3_fear_reservations WHERE campaign=? AND request LIKE 'npc-spotlight-attack:%' AND json_extract(data,'$.terms.actorId')=? AND json_extract(data,'$.status') NOT IN ('completed','cancelled') LIMIT 1").get(c,a)
   ||db.prepare("SELECT 1 FROM vk3_action_events a WHERE a.campaign=? AND a.source LIKE 'npc-spotlight-anchor:%' AND json_extract(a.data,'$.actorId')=? AND NOT EXISTS (SELECT 1 FROM vk3_fear_reservations f WHERE f.campaign=a.campaign AND f.request=json_extract(a.data,'$.id') AND json_extract(f.data,'$.status') IN ('completed','cancelled')) LIMIT 1").get(c,a));
 }
 function npcMovementConditions(c,actor,o,distance){
  const historical=o.readHistoricalNpcConditionWindow?.(c,actor),native=o.readNativeNpcConditionWindow?.(c,actor);
  if(historical?.family!=='native_mixed_condition'||historical.complete!==true||!Array.isArray(historical.conditions)||historical.conditions.length!==historical.refs?.length||
     historical.conditions.some(row=>row.actor_key!==actor||row.data?.target?.kind!=='npc'||row.data.target.key!==actor)||
     native?.family!=='native_npc_condition'||native.complete!==true||!Array.isArray(native.conditions)||native.conditions.some(row=>row.targetActorId!==actor))throw Error('Complete native NPC movement condition history required');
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
 function inspectNpcMovementRanges(c,s,npc,o){
  const frame=currentScope(c,s,o);
  if(!frame?.actors.some(a=>a.id===npc)||!frame.row.npcs.some(a=>a.actorId===npc))throw new Error('Current independent encounter NPC required');
  return trackedNpcRanges(frame,npc,o);
 }
 function resolveNpcSpotlightMovement(input,o,preview=false,attackRef=null){
  const simple=exact(input,'actorId,band,campaignId,expectedRangeHash,gmSourceRef,gmSourceRevision,id,npcId,sceneId');
  const withdrawal=input?.band==='Out of Range';
  const complete=(withdrawal?exact(input,'actorId,band,campaignId,distance,exitEvidence,expectedRangeHash,gmSourceRef,gmSourceRevision,id,npcId,rangeUpdates,sceneId'):exact(input,'actorId,band,campaignId,distance,expectedRangeHash,gmSourceRef,gmSourceRevision,id,npcId,rangeUpdates,sceneId'))&&RANGE_BANDS.includes(input.distance)&&Array.isArray(input.rangeUpdates)&&input.rangeUpdates.length<=288&&input.rangeUpdates.every(u=>exact(u,'actorId,band,expectedRangeHash')&&id(u.actorId)&&(withdrawal?u.band==='Out of Range':RANGE_BANDS.includes(u.band)));
  if((!simple&&!complete)||!['actorId','campaignId','gmSourceRef','gmSourceRevision','id','npcId','sceneId'].every(k=>id(input[k]))||(!RANGE_BANDS.includes(input.band)&&!(withdrawal&&complete))||!/^[a-f0-9]{64}$/.test(input.expectedRangeHash??'')||typeof o?.check!=='function'||typeof o.readFearPool!=='function'||typeof o.readActor!=='function')throw new Error('Closed native NPC spotlight movement required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,s=r.sceneId,ref=npcMoveKey(c,r.id);
  if(attackRef&&(withdrawal||!complete||r.id!==attackRef||RANGE_BANDS.indexOf(r.distance)>RANGE_BANDS.indexOf('Close')))throw new Error('Explicit NPC travel within Close required for a combined attack');
  let before,saved,pool,withdrawalHead;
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
   if(!frame||!frame.row.npcs.some(v=>v.actorId===r.npcId)||!frame.row.humans.some(v=>v.actorId===r.actorId)||![r.npcId,r.actorId].every(x=>frame.actors.some(v=>v.id===x))||pc?.kind!=='pc'||pc.status!=='active'||pc.controlRole!=='owner'||pc.ownerUserId!==pc.controllerUserId)throw new Error('Current encounter NPC and owned PC required');
   if(inspectEncounterNpc(c,s,r.npcId,o).hp.current<=0)throw new Error('Defeated NPC cannot take the spotlight');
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
   if(ownerBusy(c,r.actorId)||peers.some(v=>updates.get(v.actorId).band!==v.range.band&&ownerBusy(c,v.actorId)))throw new Error('Pending owner action blocks NPC spotlight movement');
   const fear=o.readFearPool(c);
   if(!Number.isSafeInteger(fear?.available)||fear.available<1)throw new Error('One unreserved Fear required');
   return {frame,ranges,fear,conditionHash,exit};
  }
  const check=()=>{
   o.check();
   if(saved){
    const frame=currentScope(c,s,o);
    const gm=o.gmSourceAuthority.inspectReference(r.gmSourceRef,r.gmSourceRevision);
    const ranges=withdrawal?[]:trackedNpcRanges(frame,r.npcId,o).map(v=>v.range);
    const expected=withdrawal?{...before.frame,row:withdrawRoster(before.frame.row,r.npcId),actors:before.frame.actors.filter(a=>a.id!==r.npcId)}:before.frame;
    if(hash(frame)!==hash(expected)||!o.gmSourceAuthority.revalidate(gm)||hash(event(c,ref))!==hash(saved)||hash(o.readFearPool(c))!==hash(pool)||npcMovementConditions(c,r.npcId,o,r.distance)!==before.conditionHash||(withdrawal?hash(exitProof())!==hash(before.exit)||hash(event(c,extensionHead(s,frame.row.openingRevision)))!==hash(withdrawalHead):hash(ranges)!==hash(saved.after)))throw new Error('Native NPC spotlight movement changed');
   }
   else if(before&&hash(capture())!==hash(before))throw new Error('Native NPC spotlight frame changed');
  };
  return tx(check,()=>{
   const prior=event(c,ref);
   if(prior){if(prior.kind!=='native_npc_spotlight_movement'||prior.requestHash!==signature||(prior.attackRef??null)!==attackRef)throw new Error('Immutable NPC spotlight movement conflict');return prior;}
   before=capture();
   const {frame,ranges,fear}=before,after=ranges.map(({actorId,range})=>{
    const band=actorId===r.actorId?r.band:r.rangeUpdates.find(u=>u.actorId===actorId).band;
    return band===range.band?range:{...range,band,authority:'native_npc_spotlight_movement',movementRef:ref};
   });
   const cost=attackRef?{fear:0,attackRef}:{fear:1,fearBefore:fear.amount,fearAfter:fear.amount-1};
   const row={id:ref,kind:'native_npc_spotlight_movement',campaignId:c,sceneId:s,npcId:r.npcId,actorId:r.actorId,encounterId:frame.row.id,openingRevision:frame.row.openingRevision,request:r,requestHash:signature,before:ranges.map(v=>v.range),after,cost,...(withdrawal?{withdrawal:true,previousRosterHash:hash(frame.row),exitProof:before.exit}:{}),...(attackRef?{attackRef}:{}),effectsCommitted:true,publicationAuthority:false};
   if(preview)return {...row,status:'preview',effectsCommitted:false};
   if(!attackRef)db.prepare('UPDATE vk3_fear_pool SET amount=? WHERE campaign=?').run(fear.amount-1,c);
   const spotlight=advanceNativeSpotlight(db,c,s,frame.row.id,r.npcId),done={...row,spotlight};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,ref,JSON.stringify(done));
   if(withdrawal){
    const headRef=extensionHead(s,frame.row.openingRevision),old=event(c,headRef);
    if((old?.refs?.length??0)>=32)throw Error('Encounter extension history requires curation');
    withdrawalHead={refs:[...(old?.refs??[]),ref],hash:hash(withdrawRoster(frame.row,r.npcId))};
    db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,headRef,JSON.stringify(withdrawalHead));
   }
   else for(const range of after)if(range.movementRef===ref)db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,rangeKey(s,frame.row.openingRevision,range.first,range.second,range.generation),JSON.stringify({receiptRef:ref,receiptHash:hash(done)}));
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
 return Object.freeze({initializeEncounter:(input,options)=>execute(input,options),previewEncounter:(input,options)=>execute(input,options,true),readEncounterOpening:read,readEncounterRoster:roster,readNpcArrivalStatus,extendEncounter:(input,options)=>extend(input,options),previewEncounterExtension:(input,options)=>extend(input,options,true),readEncounter,inspectEncounterNpc,inspectEncounterRange,inspectNpcMovementRanges,recordEncounterAttackAccess,inspectEncounterAttackAccess,readEncounterAttackAccessHead:readAccessHead,resolveMovement,resolveNpcAttackMovement:(input,options,attackRef)=>resolveNpcSpotlightMovement(input,options,false,attackRef),previewNpcSpotlightMovement:(input,options)=>resolveNpcSpotlightMovement(input,options,true),commitNpcSpotlightMovement:(input,options)=>resolveNpcSpotlightMovement(input,options),readNpcSpotlightMovement,readOwnerSpotlightBusy:ownerBusy});
}
