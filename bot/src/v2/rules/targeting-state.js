import {createHash,randomUUID} from 'node:crypto';
import {readDeliveredNarrative} from '../publication-memory.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===keys;
const decode=row=>row?JSON.parse(row.data):null;
const headKey=(scene,opening,observer,target)=>'target-head:'+hash([scene,opening,observer,target]);
/** A native GM perceptual adjudication offers a selectable contact. It never
 * establishes canonical identity, changes a PC's attention/knowledge, proves a
 * hit, bypasses feature target rules, or discloses private profile information. */
export function createTargetingState({db,tx,encounter}){
 const event=(c,ref)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
 function description(c,s,controller,d,options){
  if(!exact(d,'end,sourceRef,sourceRevision,start')||![d.sourceRef,d.sourceRevision].every(id)||![d.start,d.end].every(Number.isSafeInteger)||d.start<0||d.end<=d.start||d.end-d.start>200||typeof options.narrativeSourceAuthority?.inspectReference!=='function'||typeof options.narrativeStore?.inspectNative!=='function')throw new Error('Exact delivered target description reference required');
  // Verify original audience before reading narrative bodies. A private GM
  // source or another player's narration cannot become a target's public label.
  const origin=options.narrativeSourceAuthority.inspectReference(d.sourceRef,d.sourceRevision);
  if(origin.campaign!==c||origin.scene!==s||!origin.recipients.includes(controller))throw new Error('Target description audience is not entitled');
  const proof=readDeliveredNarrative(options.narrativeStore,c,d.sourceRef);
  if(proof.revision!==d.sourceRevision||!proof.audience.recipients.includes(controller)||JSON.stringify([...origin.recipients].sort())!==JSON.stringify([...proof.audience.recipients].sort())||d.end>proof.text.length)throw new Error('Exact current delivered target description required');
  if(d.start>0&&/[\uDC00-\uDFFF]/.test(proof.text[d.start])||d.end<proof.text.length&&/[\uD800-\uDBFF]/.test(proof.text[d.end-1]))throw new Error('Complete target description characters required');
  const text=proof.text.slice(d.start,d.end);if(!text.trim())throw new Error('Nonempty delivered target description required');
  return {text,receiptHash:proof.receiptHash,reference:structuredClone(d)};
 }
 function frame(input,options){
  const {gmSourceAuthority,readScene,readActor}=options;
  if(['inspectReference','inspectControl','inspectRecordedOrigin','revalidate'].some(k=>typeof gmSourceAuthority?.[k]!=='function')||[readScene,readActor].some(fn=>typeof fn!=='function'))throw new TypeError('Native GM perception and actor readers required');
  const source=gmSourceAuthority.inspectReference(input.sourceRef,input.sourceRevision),control=gmSourceAuthority.inspectControl(source);
  if(gmSourceAuthority.revalidate(source)!==true||control.role!=='ai_gm'||control.kind!=='independent_npc'||source.campaign!==input.campaignId||source.scene!==input.sceneId||!source.actors.includes(input.targetActorId))throw new Error('Current independently controlled GM target required');
  const scope=encounter.readEncounter(input.campaignId,input.sceneId,options),scene=readScene(input.campaignId,input.sceneId),observer=readActor(input.campaignId,input.observerActorId),target=readActor(input.campaignId,input.targetActorId),attendance=scene.participants.find(p=>p.actorId===input.observerActorId);
  if(!scope||![input.observerActorId,input.targetActorId].every(a=>scope.actorIds.includes(a))||!observer||!target||observer.id!==input.observerActorId||target.id!==input.targetActorId||attendance?.presence!=='present'||attendance.userId!==observer.controllerUserId||!id(observer.controllerUserId)||!['owner','proxy'].includes(observer.controlRole)||observer.kind==='pc'&&observer.ownerUserId!==observer.controllerUserId||observer.kind==='npc'&&(observer.controlRole!=='proxy'||observer.proxyAuthorized!==true)||target.kind!=='npc'||target.controllerUserId!==null)throw new Error('Current observer and independent encounter target required');
  const label=input.availability==='available'?description(input.campaignId,input.sceneId,observer.controllerUserId,input.description,options):null;
  // SRD pp. 51-52; Veiled City MULTIPLAYER_GM_RULES: a fresh admission requires fresh directional contact.
  const opening=scene.authorityRevision??scene.revision,admissionRef=encounter.readEncounterRoster(input.campaignId,input.sceneId,opening)?.npcs.find(n=>n.actorId===target.id)?.admissionRef??null;
  return {source,scope,scene,observer,target,label,opening,attendanceRevision:scene.participantRevisions?.[observer.id]??scene.revision,...(admissionRef?{admissionRef}:{})};
 }
 function execute(input,options,preview=false){
  if(!exact(input,'availability,campaignId,description,expectedRevision,id,observerActorId,sceneId,sense,sourceRef,sourceRevision,targetActorId')||!['campaignId','id','observerActorId','sceneId','sourceRef','sourceRevision','targetActorId'].every(k=>id(input[k]))||input.observerActorId===input.targetActorId||input.sense!=='sight'||!['available','unavailable'].includes(input.availability)||input.availability==='unavailable'&&input.description!==null||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||input.expectedRevision>=Number.MAX_SAFE_INTEGER||typeof options?.check!=='function')throw new Error('Closed native targeting adjudication required');
  const request=structuredClone(input),fingerprint=hash(request),ref='target-adjudication:'+hash([input.campaignId,input.id]);let captured;
  const check=()=>{options.check();if(hash(input)!==fingerprint)throw new Error('Target adjudication request changed');const current=frame(request,options);if(captured&&hash(current)!==hash(captured))throw new Error('Target adjudication frame changed');};
  return tx(check,()=>{
   captured=frame(request,options);const prior=event(request.campaignId,ref);if(prior){if(prior.kind!=='native_targeting_adjudication'||hash(prior.request)!==fingerprint)throw new Error('Immutable targeting adjudication conflict');return preview?{status:'already_committed',receiptRef:ref,effectsCommitted:false}:prior;}
   const head=headKey(request.sceneId,captured.opening,request.observerActorId,request.targetActorId),old=event(request.campaignId,head);
   if(old&&(old.kind!=='native_targeting_adjudication'||old.campaignId!==request.campaignId||old.sceneId!==request.sceneId||old.openingRevision!==captured.opening||old.observerActorId!==request.observerActorId||old.targetActorId!==request.targetActorId||!Number.isSafeInteger(old.revision)||old.revision<1||hash(event(request.campaignId,old.id))!==hash(old)))throw new Error('Targeting history requires reconciliation');
   if((old?.revision??0)!==request.expectedRevision)throw new Error('Targeting revision conflict');
   // Identifier entropy is not game dice. Private identities must not be
   // recoverable by enumerating deterministic hashes of candidate NPCs.
   const revision=request.expectedRevision+1,receipt={id:ref,kind:'native_targeting_adjudication',version:1,campaignId:request.campaignId,sceneId:request.sceneId,request,openingRevision:captured.opening,controllerUserId:captured.observer.controllerUserId,observerActorId:captured.observer.id,observerControlRevision:captured.observer.controlRevision,observerAttendanceRevision:captured.attendanceRevision,targetActorId:captured.target.id,targetControlRevision:captured.target.controlRevision,...(captured.admissionRef?{admissionRef:captured.admissionRef}:{}),availability:request.availability,sense:'sight',revision,targetRef:preview?null:'target:'+randomUUID(),label:captured.label,effectsCommitted:true,actionOpportunity:false,publicationAuthority:false,canonAuthority:false,npcKnowledge:false};
   if(preview)return {...receipt,status:'preview',effectsCommitted:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(request.campaignId,ref,JSON.stringify(receipt));db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(request.campaignId,head,JSON.stringify(receipt));return receipt;
  });
 }
 function owner(source,options){
  const a=options.sourceAuthority;
  if(typeof a?.revalidate!=='function'||typeof a?.inspectControl!=='function'||a.revalidate(source)!==true||source.recipients?.length!==1||source.recipients[0]!==source.principal)throw new Error('Current owner-private target source required');
  const control=a.inspectControl(source);
  if(!['owner','proxy'].includes(control.role)||!source.actors.includes(control.actorId))throw new Error('Current human-controlled target observer required');
  const scene=options.readScene(source.campaign,source.scene),actor=options.readActor(source.campaign,control.actorId);
  if(!scene||scene.status!=='active'||actor?.controllerUserId!==source.principal||actor.status!=='active')throw new Error('Current native observer required');
  return {actor,scene,opening:scene.authorityRevision??scene.revision};
 }
 function inspectTarget(source,ref,options){
  const first=owner(source,options);if(!id(ref)||!ref.startsWith('target:'))throw new Error('Opaque native target reference required');
  // SQL filters recipient and observer before returning any native target body.
  const row=decode(db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND source LIKE 'target-head:%' AND json_extract(data,'$.kind')='native_targeting_adjudication' AND json_extract(data,'$.targetRef')=? AND json_extract(data,'$.observerActorId')=? AND json_extract(data,'$.controllerUserId')=? AND json_extract(data,'$.openingRevision')=? AND json_extract(data,'$.sceneId')=? AND json_extract(data,'$.availability')='available' LIMIT 1").get(source.campaign,ref,first.actor.id,source.principal,first.opening,source.scene));
  if(!row||row.sceneId!==source.scene||row.sense!=='sight'||row.observerControlRevision!==first.actor.controlRevision||row.observerAttendanceRevision!==(first.scene.participantRevisions?.[first.actor.id]??first.scene.revision)||hash(event(source.campaign,row.id))!==hash(row))throw new Error('Current entitled target adjudication required');
  const origin=options.gmSourceAuthority.inspectRecordedOrigin(row.request.sourceRef,row.request.sourceRevision);
  if(origin.role!=='ai_gm'||origin.currentAuthority!==false||origin.campaignId!==source.campaign||origin.sceneId!==source.scene||!origin.actorIds.includes(row.targetActorId))throw new Error('Recorded native GM targeting origin required');
  const scope=encounter.readEncounter(source.campaign,source.scene,options),target=options.readActor(source.campaign,row.targetActorId);
  if(!scope||![first.actor.id,row.targetActorId].every(a=>scope.actorIds.includes(a))||target?.controlRevision!==row.targetControlRevision||target.controllerUserId!==null||target.kind!=='npc'||target.controlRole!=null||target.proxyAuthorized===true)throw new Error('Current independently controlled observed target required');
  if((row.admissionRef??null)!==(encounter.readEncounterRoster(source.campaign,source.scene,first.opening)?.npcs.find(n=>n.actorId===target.id)?.admissionRef??null))throw Error('Current encounter admission perception required');
  const label=description(source.campaign,source.scene,source.principal,row.label?.reference,options);
  if(hash(label)!==hash(row.label)||hash(owner(source,options))!==hash(first))throw new Error('Target description or observer changed');
  return Object.freeze({targetRef:ref,targetActorId:target.id,observerActorId:first.actor.id,sceneId:source.scene,campaignId:source.campaign,openingRevision:first.opening,revision:row.revision,receiptRef:row.id,label:label.text,perceptionAuthority:'native_gm_adjudication',effectsCommitted:false,actionOpportunity:false});
 }
 function describeTargets(source,options){
  const view=owner(source,options),refs=db.prepare("SELECT json_extract(data,'$.targetRef') ref FROM vk3_action_events WHERE campaign=? AND source LIKE 'target-head:%' AND json_extract(data,'$.observerActorId')=? AND json_extract(data,'$.controllerUserId')=? AND json_extract(data,'$.openingRevision')=? AND json_extract(data,'$.sceneId')=? AND json_extract(data,'$.availability')='available' ORDER BY source LIMIT 65").all(source.campaign,view.actor.id,source.principal,view.opening,source.scene);
  if(refs.length>64)throw new Error('Target discovery requires curation');
  const targets=[];for(const {ref}of refs){try{const t=inspectTarget(source,ref,options);targets.push({target_ref:ref,label:t.label});}catch{}}
  owner(source,options);return Object.freeze({status:'available',targets:Object.freeze(targets.map(Object.freeze)),effects_committed:false});
 }
 // Internal head read for independent adjudication. No model-facing metadata.
 function readTargetingHead(c,s,opening,observer,target){
  if(![c,s,opening,observer,target].every(id))throw new Error('Native targeting head scope required');
  const row=event(c,headKey(s,opening,observer,target));
  if(row&&(row.kind!=='native_targeting_adjudication'||row.campaignId!==c||row.sceneId!==s||row.openingRevision!==opening||row.observerActorId!==observer||row.targetActorId!==target||!Number.isSafeInteger(row.revision)||row.revision<1||hash(event(c,row.id))!==hash(row)))throw new Error('Native targeting history requires reconciliation');
  return row;
 }
 return Object.freeze({readTargetingHead,recordTargeting:(input,options)=>execute(input,options),previewTargeting:(input,options)=>execute(input,options,true),inspectTarget,describeTargets,readTargetingAdjudication(c,ref){if(!id(ref)||!ref.startsWith('target-adjudication:'))throw new Error('Native targeting receipt namespace required');return event(c,ref);}});
}
