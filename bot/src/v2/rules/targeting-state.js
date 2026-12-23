// Rule reference (native audit):
// SRD 2.0 pp. 48, 51-52: movement, range, conditions
// pp. 93-96: adversaries/encounters. Veiled City content/ENGINE/MULTIPLAYER_ENCOUNTER_GUIDE.md
// ENGINE/MULTIPLAYER_GM_RULES.md sections 2, 5, 16.
import {createHash,randomUUID} from 'node:crypto';
import {readDeliveredNarrative} from '../publication-memory.js';
import {verifyCompletedOwnerMovement} from './owner-clearance-continuation.js';
import {actingOwnerAudience} from './shared-owner-audience.js';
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
 // readers (optional): every reader of a shared party channel source must have received the label, so a
 // label delivered only to the acting owner is never offered at the table (owner ruling 2026-12-18).
 function description(c,s,observer,d,options,readers=null){
  const controller=observer.controllerUserId;
  if(!exact(d,'end,sourceRef,sourceRevision,start')||![d.sourceRef,d.sourceRevision].every(id)||![d.start,d.end].every(Number.isSafeInteger)||d.start<0||d.end<=d.start||d.end-d.start>200||typeof options.narrativeSourceAuthority?.inspectReference!=='function'||typeof options.narrativeStore?.inspectNative!=='function')throw new Error('Exact delivered target description reference required');
  // Verify original audience before reading narrative bodies. A private GM
  // source or another player's narration cannot become a target's public label.
  const origin=options.narrativeSourceAuthority.inspectReference(d.sourceRef,d.sourceRevision);
  if(origin.campaign!==c||origin.scene!==s||!origin.recipients.includes(controller))throw new Error('Target description audience is not entitled');
  // A single-recipient source is not transferable between characters
  // controlled by the same account (including a delegated NPC proxy).
  const sameObserver=Array.isArray(origin.actors)&&origin.actors.length===1&&origin.actors[0]===observer.id;
  if(origin.recipients.length===1&&!sameObserver)throw new Error('Target description actor is not entitled');
  const proof=readDeliveredNarrative(options.narrativeStore,c,d.sourceRef);
  if(proof.delivery.mode==='private'&&!sameObserver)throw new Error('Target description actor is not entitled');
  if(options.requireFullNarrative===true&&proof.readOnlyFallback===true||proof.revision!==d.sourceRevision||!proof.audience.recipients.includes(controller)||JSON.stringify([...origin.recipients].sort())!==JSON.stringify([...proof.audience.recipients].sort())||d.end>proof.text.length)throw new Error('Exact current delivered target description required');
  if(readers&&!readers.every(r=>proof.audience.recipients.includes(r)))throw new Error('Target description is not shared with every reader');
  if(d.start>0&&/[\uDC00-\uDFFF]/.test(proof.text[d.start])||d.end<proof.text.length&&/[\uD800-\uDBFF]/.test(proof.text[d.end-1]))throw new Error('Complete target description characters required');
  const text=proof.text.slice(d.start,d.end);if(!text.trim())throw new Error('Nonempty delivered target description required');
  return {text,receiptHash:proof.receiptHash,reference:structuredClone(d)};
 }
 // SRD 2.0 pp. 51-52, 92; Veiled City AGENTS.md (2026-12-03 PvP):
 // PC sight is an independent GM world observation, never GM control of a PC,
 // reciprocal perception, target consent, or permission to resolve an attack.
 function pcContactFrame(input,scene,observer,target,options){
  const attendance=scene.participants.filter(p=>p.actorId===target.id);
  if(observer.kind!=='pc'||observer.controlRole!=='owner'||observer.ownerUserId!==observer.controllerUserId||target.kind!=='pc'||target.status!=='active'||target.controlRole!=='owner'||!id(target.ownerUserId)||target.controllerUserId!==target.ownerUserId||target.sceneId!==scene.id||attendance.length!==1||attendance[0].presence!=='present'||attendance[0].userId!==target.ownerUserId)throw Error('Current independently owned PC observation required');
  const range=encounter.inspectEncounterRange(input.campaignId,input.sceneId,observer.id,target.id,options);
  return {targetKind:'pc',targetAttendanceRevision:scene.participantRevisions?.[target.id]??scene.revision,rangeHash:hash(range)};
 }
 function frame(input,options){
  const {gmSourceAuthority,readScene,readActor}=options;
  if(['inspectReference','inspectControl','inspectRecordedOrigin','revalidate'].some(k=>typeof gmSourceAuthority?.[k]!=='function')||[readScene,readActor].some(fn=>typeof fn!=='function'))throw new TypeError('Native GM perception and actor readers required');
  const source=gmSourceAuthority.inspectReference(input.sourceRef,input.sourceRevision),control=gmSourceAuthority.inspectControl(source);
  if(gmSourceAuthority.revalidate(source)!==true||control.role!=='ai_gm'||!['world','independent_npc'].includes(control.kind)||source.campaign!==input.campaignId||source.scene!==input.sceneId||control.kind==='independent_npc'&&!source.actors.includes(input.targetActorId))throw new Error('Current independently controlled GM target required');
  const scope=encounter.readEncounter(input.campaignId,input.sceneId,options),scene=readScene(input.campaignId,input.sceneId),observer=readActor(input.campaignId,input.observerActorId),target=readActor(input.campaignId,input.targetActorId),attendance=scene.participants.find(p=>p.actorId===input.observerActorId);
  if(!scope||![input.observerActorId,input.targetActorId].every(a=>scope.actorIds.includes(a))||!observer||!target||observer.id!==input.observerActorId||target.id!==input.targetActorId||attendance?.presence!=='present'||attendance.userId!==observer.controllerUserId||!id(observer.controllerUserId)||!['owner','proxy'].includes(observer.controlRole)||observer.kind==='pc'&&observer.ownerUserId!==observer.controllerUserId||observer.kind==='npc'&&(observer.controlRole!=='proxy'||observer.proxyAuthorized!==true)|| (control.kind==='world'?target.kind!=='pc':target.kind!=='npc'||target.controllerUserId!==null))throw new Error('Current observer and independent encounter target required');
  const pc=control.kind==='world'?pcContactFrame(input,scene,observer,target,options):null;
  const label=input.availability==='available'?description(input.campaignId,input.sceneId,observer,input.description,options):null;
  // SRD p. 51 and Veiled City MULTIPLAYER_GM_RULES 6-7: after a committed
  // withdrawal and fresh encounter admission, old sight cannot become current.
  const opening=scene.authorityRevision??scene.revision,admissionRef=pc?null:encounter.readEncounterRoster(input.campaignId,input.sceneId,opening)?.npcs.find(n=>n.actorId===target.id)?.admissionRef??null;
  return {source,scope,scene,observer,target,label,opening,attendanceRevision:scene.participantRevisions?.[observer.id]??scene.revision,...(pc?{pc}:{}),...(admissionRef?{admissionRef}:{})};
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
   const revision=request.expectedRevision+1,receipt={id:ref,kind:'native_targeting_adjudication',version:1,campaignId:request.campaignId,sceneId:request.sceneId,request,openingRevision:captured.opening,controllerUserId:captured.observer.controllerUserId,observerActorId:captured.observer.id,observerControlRevision:captured.observer.controlRevision,observerAttendanceRevision:captured.attendanceRevision,targetActorId:captured.target.id,targetControlRevision:captured.target.controlRevision,...(captured.pc??{}),...(captured.admissionRef?{admissionRef:captured.admissionRef}:{}),availability:request.availability,sense:'sight',revision,targetRef:preview?null:'target:'+randomUUID(),label:captured.label,effectsCommitted:true,actionOpportunity:false,publicationAuthority:false,canonAuthority:false,npcKnowledge:false};
   if(preview)return {...receipt,status:'preview',effectsCommitted:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(request.campaignId,ref,JSON.stringify(receipt));db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(request.campaignId,head,JSON.stringify(receipt));return receipt;
  });
 }
 // Owner ruling 2026-12-18 (pop-up combat): the acting owner's sight is usable from a shared party
 // channel. Only the principal's own controlled observer and its contacts are read.
 function owner(source,options){
  const a=options.sourceAuthority;
  if(typeof a?.revalidate!=='function'||typeof a?.inspectControl!=='function'||a.revalidate(source)!==true||!actingOwnerAudience(source.recipients,source.principal))throw new Error('Current owner target source required');
  const control=a.inspectControl(source);
  if(!['owner','proxy'].includes(control.role)||!source.actors.includes(control.actorId))throw new Error('Current human-controlled target observer required');
  const scene=options.readScene(source.campaign,source.scene),actor=options.readActor(source.campaign,control.actorId);
  if(!scene||scene.status!=='active'||actor?.controllerUserId!==source.principal||actor.status!=='active')throw new Error('Current native observer required');
  return {actor,scene,opening:scene.authorityRevision??scene.revision};
 }
 function inspectTarget(source,ref,options,pc=false,move=null){
  return inspectContact(source,ref,options,pc,move,()=>owner(source,options));
 }
 // Internal scope only; callers independently authenticate the observer view.
 function inspectContact(source,ref,options,pc,move,readView){
  const first=readView();if(!id(ref)||!ref.startsWith('target:'))throw new Error('Opaque native target reference required');
  // SQL filters recipient and observer before returning any native target body.
  const row=decode(db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND source LIKE 'target-head:%' AND json_extract(data,'$.kind')='native_targeting_adjudication' AND json_extract(data,'$.targetRef')=? AND json_extract(data,'$.observerActorId')=? AND json_extract(data,'$.controllerUserId')=? AND json_extract(data,'$.openingRevision')=? AND json_extract(data,'$.sceneId')=? AND json_extract(data,'$.availability')='available' AND COALESCE(json_extract(data,'$.targetKind'),'npc')=? LIMIT 1").get(source.campaign,ref,first.actor.id,source.principal,first.opening,source.scene,pc?'pc':'npc'));
  if(!row||row.sceneId!==source.scene||row.sense!=='sight'||row.observerControlRevision!==first.actor.controlRevision||row.observerAttendanceRevision!==(first.scene.participantRevisions?.[first.actor.id]??first.scene.revision)||hash(event(source.campaign,row.id))!==hash(row))throw new Error('Current entitled target adjudication required');
  const origin=options.gmSourceAuthority.inspectRecordedOrigin(row.request.sourceRef,row.request.sourceRevision);
  if(origin.role!=='ai_gm'||origin.currentAuthority!==false||origin.campaignId!==source.campaign||origin.sceneId!==source.scene||(pc?origin.actorIds.length!==0:!origin.actorIds.includes(row.targetActorId)))throw new Error('Recorded native GM targeting origin required');
  const scope=encounter.readEncounter(source.campaign,source.scene,options),target=options.readActor(source.campaign,row.targetActorId);
  if(!scope||![first.actor.id,row.targetActorId].every(a=>scope.actorIds.includes(a))||target?.controlRevision!==row.targetControlRevision||(pc?target.kind!=='pc':target.controllerUserId!==null||target.kind!=='npc'||target.controlRole!=null||target.proxyAuthorized===true))throw new Error('Current independently controlled observed target required');
  if(!pc&&(row.admissionRef??null)!==(encounter.readEncounterRoster(source.campaign,source.scene,first.opening)?.npcs.find(n=>n.actorId===target.id)?.admissionRef??null))throw Error('Current encounter admission perception required');
  if(pc){
   const current=pcContactFrame({campaignId:source.campaign,sceneId:source.scene},first.scene,first.actor,target,options);
   const old={targetKind:row.targetKind,targetAttendanceRevision:row.targetAttendanceRevision,rangeHash:row.rangeHash};
   // SRD p. 51: the GM adjudicates the declared approach and sight at the
   // destination as one action. Only the exact committed move from that
   // declaration can bridge the old contact to the new range for THIS attack.
   // It never renews general perception or grants another attack.
   if(move){
    const pair=v=>[v.first,v.second].includes(first.actor.id)&&[v.first,v.second].includes(target.id);
    const before=move.before?.find(pair),after=move.after?.find(pair);
    if(move.kind!=='native_pc_movement'||move.actorId!==first.actor.id||move.campaignId!==source.campaign||move.sceneId!==source.scene||
     move.request?.sourceRef!==source.id||move.request?.sourceRevision!==source.revision||move.effectsCommitted!==true||
     hash(event(source.campaign,move.id))!==hash(move)||!verifyCompletedOwnerMovement(db,move)||
     !before||!after||hash(before)!==old.rangeHash||hash(after)!==current.rangeHash||
     hash({...current,rangeHash:old.rangeHash})!==hash(old))throw Error('Exact committed approach and current PC sight required');
   }else if(hash(current)!==hash(old))throw Error('Current PC sight range or attendance changed');
  }
  const label=description(source.campaign,source.scene,first.actor,row.label?.reference,options,Array.isArray(source.recipients)&&source.recipients.length>1?source.recipients:null);
  if(hash(label)!==hash(row.label)||hash(readView())!==hash(first))throw new Error('Target description or observer changed');
  return Object.freeze({targetRef:ref,targetActorId:target.id,observerActorId:first.actor.id,sceneId:source.scene,campaignId:source.campaign,openingRevision:first.opening,revision:row.revision,receiptRef:row.id,label:label.text,perceptionAuthority:'native_gm_adjudication',effectsCommitted:false,actionOpportunity:false});
 }
 function describeTargets(source,options,pc=false,requireComplete=false){
  const view=owner(source,options),refs=db.prepare("SELECT json_extract(data,'$.targetRef') ref FROM vk3_action_events WHERE campaign=? AND source LIKE 'target-head:%' AND json_extract(data,'$.observerActorId')=? AND json_extract(data,'$.controllerUserId')=? AND json_extract(data,'$.openingRevision')=? AND json_extract(data,'$.sceneId')=? AND json_extract(data,'$.availability')='available' AND COALESCE(json_extract(data,'$.targetKind'),'npc')=? ORDER BY source LIMIT 65").all(source.campaign,view.actor.id,source.principal,view.opening,source.scene,pc?'pc':'npc');
  if(refs.length>64)throw new Error('Target discovery requires curation');
  // Internal staged reaction discovery must account for the current encounter,
  // not just the subset of contact heads returned by the visible projection.
  if(requireComplete){
   const scope=encounter.readEncounter(source.campaign,source.scene,options);
   if(!scope?.actorIds.includes(view.actor.id))throw Error('Immediate reaction contact ancestry requires reconciliation');
   const actors=scope.actorIds.map(a=>options.readActor(source.campaign,a));
   if(actors.some(a=>!a))throw Error('Immediate reaction contact ancestry requires reconciliation');
   const npcs=actors.filter(a=>a.kind==='npc');
   if(npcs.length>32)throw Error('Immediate reaction contact ancestry requires reconciliation');
   const available=[];
   for(const npc of npcs){
    const head=readTargetingHead(source.campaign,source.scene,view.opening,view.actor.id,npc.id);
    if(!head||head.controllerUserId!==source.principal||head.observerControlRevision!==view.actor.controlRevision||head.observerAttendanceRevision!==(view.scene.participantRevisions?.[view.actor.id]??view.scene.revision)||head.targetControlRevision!==npc.controlRevision||head.sense!=='sight'||(head.targetKind??'npc')!=='npc'||!['available','unavailable'].includes(head.availability)||(head.admissionRef??null)!==(encounter.readEncounterRoster(source.campaign,source.scene,view.opening)?.npcs.find(n=>n.actorId===npc.id)?.admissionRef??null))throw Error('Immediate reaction contact ancestry requires reconciliation');
    const origin=options.gmSourceAuthority.inspectRecordedOrigin(head.request.sourceRef,head.request.sourceRevision);
    if(origin.role!=='ai_gm'||origin.currentAuthority!==false||origin.campaignId!==source.campaign||origin.sceneId!==source.scene||!origin.actorIds.includes(npc.id))throw Error('Immediate reaction contact ancestry requires reconciliation');
    if(head.availability==='available')available.push(head.targetRef);
    else if(head.label!==null||head.request.availability!=='unavailable'||head.request.description!==null)throw Error('Immediate reaction contact ancestry requires reconciliation');
   }
   if(hash(available.sort())!==hash(refs.map(v=>v.ref).sort()))throw Error('Immediate reaction contact ancestry requires reconciliation');
  }
  const targets=[];for(const {ref}of refs){try{const t=inspectTarget(source,ref,options,pc);targets.push({target_ref:ref,label:t.label});}catch{if(requireComplete)throw Error('Immediate reaction contact ancestry requires reconciliation');}}
  owner(source,options);return Object.freeze({status:'available',targets:Object.freeze(targets.map(Object.freeze)),effects_committed:false});
 }
 // Internal head read for independent adjudication. No model-facing metadata.
 function readTargetingHead(c,s,opening,observer,target){
  if(![c,s,opening,observer,target].every(id))throw new Error('Native targeting head scope required');
  const row=event(c,headKey(s,opening,observer,target));
  if(row&&(row.kind!=='native_targeting_adjudication'||row.campaignId!==c||row.sceneId!==s||row.openingRevision!==opening||row.observerActorId!==observer||row.targetActorId!==target||!Number.isSafeInteger(row.revision)||row.revision<1||hash(event(c,row.id))!==hash(row)))throw new Error('Native targeting history requires reconciliation');
  return row;
 }

 // SRD 2.0 pp. 51-52; Audience-First and MULTIPLAYER_GM_RULES sec. 11.
 // Current directional sight is necessary, NOT sufficient, for shared depiction.
 function pcSightView(c,scene,opening,recipient,options,denied){
    const assignments=scene.participants.filter(a=>a.userId===recipient&&a.presence==='present');
    if(assignments.length!==1)denied();
    const actor=options.readActor(c,assignments[0].actorId);
    if(!actor||actor.campaignId!==c||actor.sceneId!==scene.id||actor.id!==assignments[0].actorId||actor.kind!=='pc'||actor.status!=='active'||actor.controlRole!=='owner'||actor.ownerUserId!==recipient||actor.controllerUserId!==recipient||!id(actor.controlRevision))denied();
    return {actor,scene,opening};
   }
 function sightHead(c,scene,opening,v,subjectActorId,denied){
    const head=readTargetingHead(c,scene.id,opening,v.view.actor.id,subjectActorId);
    if(!head||head.targetKind!=='pc'||head.availability!=='available'||head.controllerUserId!==v.recipient||head.request?.observerActorId!==v.view.actor.id||head.request?.targetActorId!==subjectActorId||head.request?.availability!=='available'||head.request?.sense!=='sight'||hash(head.request?.description)!==hash(head.label?.reference))denied();
  return head;
 }
 function sightEvidence(c,scene,{recipient,view,head},subjectActorId,options,currentView,denied){
    const observerScope={campaign:c,scene:scene.id,principal:recipient};
    const contact=inspectContact(observerScope,head.targetRef,options,true,null,currentView);
    if(contact.targetActorId!==subjectActorId||contact.observerActorId!==view.actor.id||contact.receiptRef!==head.id||hash(readTargetingHead(c,scene.id,view.opening,view.actor.id,subjectActorId))!==hash(head))denied();
    return {observerActorId:view.actor.id,recipientId:recipient,receiptRef:head.id,receiptHash:hash(head)};
 }

 // Internal event-time candidate, not a witnessed manifestation or audience grant.
 function captureReactionSight(r,options){
  const denied=()=>{throw Error('Current reaction observer evidence required');};
  const c=r.campaignId,s=r.sceneId,subjectActorId=r.actorId,scene=options.readScene(c,s),opening=scene?.authorityRevision??scene?.revision;
  if(!scene||scene.status!=='active'||scene.campaignId!==c||scene.id!==s||!id(opening)||!Array.isArray(scene.participants)||scene.participants.length>32)denied();
  const subject=pcSightView(c,scene,opening,r.ownerUserId,options,denied);
  if(subject.actor.id!==subjectActorId||subject.actor.controlRevision!==r.controlRevision)denied();
  const contacts=[];
  for(const recipient of [...new Set(scene.participants.filter(p=>p.presence==='present').map(p=>p.userId))].sort()){
   if(recipient===r.ownerUserId)continue;
   try{
    const view=pcSightView(c,scene,opening,recipient,options,denied),head=sightHead(c,scene,opening,{recipient,view},subjectActorId,denied);
    const currentView=()=>{if(hash(options.readScene(c,s))!==hash(scene))denied();return pcSightView(c,scene,opening,recipient,options,denied);};
    const evidence=sightEvidence(c,scene,{recipient,view,head},subjectActorId,{...options,requireFullNarrative:true},currentView,denied);
    contacts.push({...evidence,observerControlRevision:head.observerControlRevision,observerAttendanceRevision:head.observerAttendanceRevision,targetAttendanceRevision:head.targetAttendanceRevision,rangeHash:head.rangeHash});
   }catch{ /* unqualified observers do not prevent private resolution */ }
  }
  if(hash(options.readScene(c,s))!==hash(scene)||hash(pcSightView(c,scene,opening,r.ownerUserId,options,denied))!==hash(subject))denied();
  return contacts.length?{campaignId:c,sceneId:s,openingRevision:opening,sceneHash:hash(scene),subjectActorId,subjectControlRevision:r.controlRevision,contacts,reactionWitnessed:false,publicationAuthority:false}:null;
 }
 function captureSharedPcSight(source,subjectActorId,options){
  const auth=options.sourceAuthority;
  const denied=()=>{throw Error('Complete current shared PC sight required');};
  if(!id(subjectActorId)||!auth?.revalidate(source)||!Array.isArray(source.recipients)||source.recipients.length<2||source.recipients.length>32||new Set(source.recipients).size!==source.recipients.length)denied();
  const control=auth.inspectControl(source),event=auth.eventForReference(source.id);
  if(control.kind!=='pc'||control.role!=='owner'||source.actors.length!==1||source.actors[0]!==control.actorId||event.actorId!==control.actorId||event.userId!==source.principal||event.campaignId!==source.campaign)denied();
  function capture(){
   if(!auth.revalidate(source))denied();
   const c=source.campaign,scene=options.readScene(c,source.scene),message=options.readMessage(c,event.messageId),channel=message&&options.readChannel(c,message.channelId);
   if(scene?.status!=='active'||scene.campaignId!==c||scene.id!==source.scene||channel?.kind!=='party'||channel.permissionsVerified!==true||channel.sceneId!==scene.id||channel.campaignId!==c||hash([...channel.recipientIds].sort())!==hash([...source.recipients].sort()))denied();
   const opening=scene.authorityRevision??scene.revision;
   const viewFor=recipient=>pcSightView(c,scene,opening,recipient,options,denied);
   const views=source.recipients.map(recipient=>({recipient,view:viewFor(recipient)}));
   const subject=views.find(v=>v.view.actor.id===subjectActorId);
   if(!subject||!views.some(v=>v.recipient===source.principal&&v.view.actor.id===control.actorId)||new Set(views.map(v=>v.view.actor.id)).size!==views.length)denied();
   const contacts=views.filter(v=>v!==subject).map(v=>{
    const head=sightHead(c,scene,opening,v,subjectActorId,denied);
    return {...v,head};
   });
   const evidence=contacts.map(({recipient,view,head})=>{
    return sightEvidence(c,scene,{recipient,view,head},subjectActorId,options,()=>{if(!auth.revalidate(source)||hash(options.readScene(c,scene.id))!==hash(scene))denied();return viewFor(recipient);},denied);
   });
   if(!auth.revalidate(source)||hash(options.readScene(c,scene.id))!==hash(scene)||hash(options.readChannel(c,channel.id))!==hash(channel))denied();
   return {kind:'native_shared_pc_sight_frame',campaignId:c,sceneId:scene.id,openingRevision:opening,sourceRef:source.id,sourceRevision:source.revision,subjectActorId,subjectControlRevision:subject.view.actor.controlRevision,audienceHash:hash([channel,source.recipients]),recipientIds:[...source.recipients],contacts:evidence,effectsCommitted:false,actionOpportunity:false,publicationAuthority:false,reactionWitnessed:false};
  }
  const first=capture();
  if(hash(capture())!==hash(first))denied();
  return first;
 }
 return Object.freeze({captureSharedPcSight,captureReactionSight,readTargetingHead,recordTargeting:(input,options)=>execute(input,options),previewTargeting:(input,options)=>execute(input,options,true),inspectTarget:(s,r,o)=>inspectTarget(s,r,o),describeTargets:(s,o)=>describeTargets(s,o),describeImmediateReactionTargets:(s,o)=>describeTargets(s,o,false,true),inspectPcTarget:(s,r,o)=>inspectTarget(s,r,o,true),inspectPcTargetAfterApproach:(s,r,o,move)=>inspectTarget(s,r,o,true,move),describePcTargets:(s,o)=>describeTargets(s,o,true),readTargetingAdjudication(c,ref){if(!id(ref)||!ref.startsWith('target-adjudication:'))throw new Error('Native targeting receipt namespace required');return event(c,ref);}});
}
