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
 function inspectFrame(input,options){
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
  const ids=new Set([...npcs,...humans].map(a=>a.actorId)),independent=new Set(npcs.map(a=>a.actorId)),pairs=new Set();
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
 function scope(campaign,sceneId,{readScene,readSession,readActor}){
  if(![campaign,sceneId].every(id)||[readScene,readSession,readActor].some(fn=>typeof fn!=='function'))throw new TypeError('Current native encounter readers required');
  const scene=readScene(campaign,sceneId),session=scene&&readSession(campaign,scene.sessionId);
  if(!scene||scene.id!==sceneId||scene.campaignId!==campaign||scene.status!=='active'||session?.id!==scene.sessionId||session.campaignId!==campaign||session.status!=='active')throw new Error('Active native encounter scene/session required');
  const opening=scene.authorityRevision??scene.revision,row=read(campaign,sceneId,opening);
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
 function inspectEncounterNpc(c,s,actorId,options){
  const frame=currentScope(c,s,options),binding=frame?.row.npcs.find(n=>n.actorId===actorId);
  if(!binding||!frame.actors.some(a=>a.id===actorId)||typeof options.catalog?.findAdversary!=='function')throw new Error('Current independent encounter NPC required');
  const profile=options.catalog.findAdversary(binding.profileRef);
  if(!profile||profile.sourceHash!==binding.profileHash||hash(profile.template)!==binding.profileHash||profile.sourceRef!==binding.profileSourceRef||profile.template.difficulty!==binding.difficulty)throw new Error('Current encounter NPC rule source changed');
  if(hash(currentScope(c,s,options))!==hash(frame)||hash(options.catalog.findAdversary(binding.profileRef))!==hash(profile))throw new Error('Encounter NPC or rule source changed');
  const pool=currentResources(c,binding);if(!pool)throw new Error('Current native NPC resources required');
  return Object.freeze({...structuredClone(binding),hp:pool.hp,stress:pool.stress,resourceRevision:pool.revision,encounterId:frame.row.id,sceneId:s,campaignId:c});
 }
 function inspectEncounterRange(c,s,first,second,options){
  const frame=currentScope(c,s,options);
  if(!frame||first===second||![first,second].every(ref=>frame.actors.some(a=>a.id===ref)))throw new Error('Current native range participants required');
  const pair=[first,second].sort(),matches=frame.row.ranges.filter(r=>r.first===pair[0]&&r.second===pair[1]);
  if(matches.length!==1||!RANGE_BANDS.includes(matches[0].band))throw new Error('Current explicit native range required; membership is insufficient');
  return Object.freeze({encounterId:frame.row.id,campaignId:c,sceneId:s,...matches[0],authority:frame.row.rangeAuthority});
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
 return Object.freeze({initializeEncounter:(input,options)=>execute(input,options),previewEncounter:(input,options)=>execute(input,options,true),readEncounterOpening:read,readEncounter,inspectEncounterNpc,inspectEncounterRange,recordEncounterAttackAccess,inspectEncounterAttackAccess,readEncounterAttackAccessHead:readAccessHead});
}
