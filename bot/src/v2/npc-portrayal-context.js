import {createContextAuthority} from './context-authority.js';
import {createHash} from 'node:crypto';
import {createGmSourceAuthority} from './gm-source-authority.js';
import {createNpcPrivateContext} from './npc-private-context.js';
import {readDeliveredNarrative} from './publication-memory.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const independent=a=>a?.kind==='npc'&&a.status==='active'&&a.controllerUserId===null&&a.controlRole==null&&a.delegationRef==null&&a.proxyAuthorized!==true;
const cues=new Set(['initiate','question','decline']);
const offerRef=ref=>'npc-portrayal-offer:'+hash(ref);
// This bridge deliberately projects only a finite conversational direction.
// Private plan bodies, private memories, hidden identities and reasoning
// never enter the audience model packet or its tool history.
export function createNpcPortrayalContext({sceneStore,sourceRegistry,sourceAuthority,store,records,npcSpeech,turnStore}){
 const readers=sceneStore.readers,gm=createGmSourceAuthority({...readers,sourceRegistry}),mind=createNpcPrivateContext({sourceAuthority:gm,records,readActor:readers.readActor});
 const audience=createContextAuthority({sourceAuthority,records,readActor:readers.readActor});
 function latestPlan(c,s,actorId){
  const plans=new Set(store.npcPlanRefs(c,s,actorId));
  return store.npcKnownRefs(c,s,actorId).find(ref=>plans.has(ref));
 }
 function capture(source,planRef,speechRef,projectSubject=false){
  if(!sourceAuthority.revalidate(source))throw new Error('Current portrayal audience required');
  const c=source.campaign,s=source.scene,row=store.metadata(c,planRef),basis=row?.decisionManifest,actorId=basis?.actorId,a=actorId&&readers.readActor(c,actorId),scene=readers.readScene(c,s),spoken=store.metadata(c,speechRef);
  if(!row||row.status!=='active'||row.kind!=='plan'||row.authorship!=='native_npc_proposal'||row.disposition!=='unexecuted'||row.visibility!=='gm'||row.disclosure!=='private'||row.recipientIds?.length!==0||row.scope!=='scene'||row.sceneId!==s||hash(row.knownBy)!==hash([actorId])||!cues.has(row.portrayalCue)||basis?.version!==1||basis.visibility!=='npc_private'||basis.campaignId!==c||basis.sceneId!==s||basis.sourceRef!==row.decisionSourceRef||basis.sourceRevision!==row.decisionSourceRevision||!Array.isArray(basis.records)||basis.records.length>256||!independent(a)||a.sceneId!==s||basis.actorRevision!==hash(a)||scene?.status!=='active'||!spoken||spoken.status!=='active'||spoken.origin?.kind!=='native_npc_speech'||!npcSpeech.entitled(spoken,source)||npcSpeech.describe(spoken,source).speaker_ref!==actorId)throw new Error('Qualified visible NPC plan required');
  if(latestPlan(c,s,actorId)!==planRef)throw new Error('NPC intention has been superseded');
  // Only current Director GM frames qualify here, not owner-proxied plans.
  const origin=gm.inspectReference(basis.sourceRef,basis.sourceRevision);
  if(origin.scene!==s||origin.campaign!==c||hash(origin.actors)!==hash([actorId])||!mind.entitled(origin,planRef,{actorId})||!basis.records.every(e=>hash(store.metadata(c,e.ref))===e.metadataHash)||!row.sourceRefs.every(ref=>basis.records.some(e=>e.ref===ref)))throw new Error('Current private plan lineage required');
  const body=store.readText(c,planRef,row.revision)?.text,prefix='Unexecuted NPC proposal (not an action, speech event or elapsed time):\n';
  if(typeof body!=='string'||!body.startsWith(prefix)||hash([basis,body.slice(prefix.length),row.portrayalCue,...(row.portrayalSubjectRef?[row.portrayalSubjectRef]:[]),...(row.portrayalTopic?[{topic:row.portrayalTopic}]:[])])!==planRef.slice('npc-plan:'.length))throw new Error('Exact retained structured plan cue required');
  const subjectRef=row.portrayalSubjectRef;
  if(subjectRef!==undefined&&(typeof subjectRef!=='string'||!row.sourceRefs.includes(subjectRef)||!basis.records.some(e=>e.ref===subjectRef)))throw Error('Exact retained private subject required');
  if(projectSubject&&(!subjectRef||!audience.entitled(source,subjectRef)))throw Error('Current audience-entitled subject required');
  const voice=readers.readPerception(c,actorId);
  if(!voice||voice.actorRevision!==a.controlRevision||voice.sceneId!==s||voice.presence!=='present'||voice.canSpeak!==true)throw new Error('Current NPC speech perception required');
  const listeners=source.recipients.map(user=>{
   const assignments=scene.participants.filter(p=>p.userId===user&&['present','late','guest'].includes(p.presence));
   if(assignments.length!==1)throw new Error('Current unique audience listener required');
   const pc=readers.readActor(c,assignments[0].actorId),frame=pc&&readers.readPerception(c,pc.id);
   if(pc?.kind!=='pc'||pc.status!=='active'||pc.ownerUserId!==user||pc.controllerUserId!==user||pc.controlRole!=='owner'||pc.sceneId!==s||frame?.actorRevision!==pc.controlRevision||frame.sceneId!==s||frame.presence!=='present'||frame.canHear!==true||frame.auditoryZone!==voice.auditoryZone)throw new Error('Native audience audibility required');
   return {pc,frame};
  });
  if(source.actors.some(ref=>!listeners.some(l=>l.pc.id===ref)))throw new Error('Current acting audience listener required');
  return {planRef,planHash:hash(row),speechRef,speechHash:hash(spoken),actorId,cue:row.portrayalCue,...(projectSubject?{subjectRef}:{}),...(row.portrayalTopic?{topic:row.portrayalTopic}:{}),scopeHash:hash([source.id,source.revision,source.recipients,scene,a,voice,listeners])};
 }
 function select(source,visibleRecords){
  if(!Array.isArray(visibleRecords))return null;
  for(const visible of visibleRecords.filter(r=>r.authorship?.kind==='npc_statement').slice(0,16)){
   const actorId=visible.authorship.speaker_ref;
   // Known refs are in native recency order, not lexical hash order.
   const latest=latestPlan(source.campaign,source.scene,actorId);
   for(const planRef of latest?[latest]:[]){
    if(store.proposal(source.campaign,offerRef(planRef)))continue;
    let basis;try{
    const subject=store.metadata(source.campaign,planRef)?.portrayalSubjectRef;
    const row=subject&&records.metadata(source.campaign,subject);
    const projectSubject=!!row&&visibleRecords.some(r=>r.ref===subject&&r.revision===row.revision&&typeof r.text==='string'&&createHash('sha256').update(r.text).digest('hex')===row.contentHash)&&audience.entitled(source,subject);
    basis=capture(source,planRef,visible.ref,projectSubject);
   }catch{continue;}
    const row={id:offerRef(planRef),kind:'native_npc_portrayal_offer',campaignId:source.campaign,sceneId:source.scene,sourceRef:source.id,sourceRevision:source.revision,basis,publicationAuthority:false,effectsCommitted:false};
    const check=()=>{if(hash(capture(source,planRef,visible.ref,!!basis.subjectRef))!==hash(basis))throw new Error('NPC portrayal context changed');};
    if(!store.propose(row,{check,claim:true}).created)continue;
    return {manifest:{offerRef:row.id,offerHash:hash(row)},cue:{actor_ref:actorId,speech_direction:basis.cue,...(basis.subjectRef?{subject_ref:basis.subjectRef}:{}),...(basis.topic?{speech_topic:basis.topic}:{})}};
   }
  }
  return null;
 }
 function verify(source,manifest){
  const row=store.proposal(source.campaign,manifest?.offerRef);
  if(!row||row.kind!=='native_npc_portrayal_offer'||hash(row)!==manifest.offerHash||row.sourceRef!==source.id||row.sourceRevision!==source.revision||row.sceneId!==source.scene||hash(capture(source,row.basis.planRef,row.basis.speechRef,!!row.basis.subjectRef))!==hash(row.basis))throw new Error('Native NPC portrayal dependency changed');
  return row;
 }
 function captureSpeech(c,source){
  const turn=turnStore.inspectNative(c,source),m=turn?.data?.draft?.npcPortrayalDependency;
  if(!m||turn.status!=='published'||turn.data.authorization?.kind!=='narrative')return null;
  const proof=readDeliveredNarrative(turnStore,c,source),offer=store.proposal(c,m.offerRef);
  if(!offer||offer.kind!=='native_npc_portrayal_offer'||offer.campaignId!==c||hash(offer)!==m.offerHash||offer.sourceRef!==source||offer.sourceRevision!==proof.revision||offer.sceneId!==proof.audience.scene)throw new Error('Exact delivered NPC portrayal offer required');
  const prior=store.proposal(c,offer.id+':speech'),refs=prior?.speechRefs??store.npcSpeechEventRefs(c,source);
  if(!Array.isArray(refs)||refs.length>256||new Set(refs).size!==refs.length)throw new Error('Bounded historical speech references required');
  // Use original immutable speech evidence, never the current actor or
  // perception frame. No retroactive hearing or speech is minted here.
  const events=refs.flatMap(ref=>{
   const row=store.evidence(c,ref),event=store.proposal(c,ref);
   if(!row)return []; // Journal without an accepted speech record is not evidence.
   if(row.id!==ref||row.evidenceRef!==ref||row.revision!=='1'||row.origin?.kind!=='native_npc_speech'||!npcSpeech.validate(row)||event?.sourceRef!==source||event.sourceRevision!==proof.revision||event.receiptHash!==proof.receiptHash)throw new Error('Exact historical NPC speech required');
   return row.knownBy.length===1&&row.knownBy[0]===offer.basis.actorId?[row]:[];
  });
  if(!events.length){if(prior)throw new Error('Recorded portrayal speech evidence unavailable');return null;}
  // This proves the NPC spoke, not that its hidden objective succeeded.
  const result={id:offer.id+':speech',kind:'native_npc_portrayal_speech',campaignId:c,sceneId:offer.sceneId,offerRef:offer.id,offerHash:hash(offer),sourceRef:source,sourceRevision:proof.revision,receiptHash:proof.receiptHash,speechRefs:events.map(row=>row.id),speechHashes:events.map(hash),objectiveAchieved:false,effectsCommitted:false,canonAuthority:false};
  if(prior&&hash(prior)!==hash(result))throw new Error('Immutable portrayal receipt conflict');
  return store.propose(result,{check(){if(hash(readDeliveredNarrative(turnStore,c,source))!==hash(proof)||hash(store.proposal(c,offer.id))!==hash(offer)||events.some((row,i)=>hash(store.evidence(c,row.evidenceRef))!==result.speechHashes[i]||!npcSpeech.validate(row)))throw new Error('NPC portrayal delivery changed');}});
 }
 return Object.freeze({select,verify,captureSpeech});
}
