import {createHash} from 'node:crypto';
import {createGmSourceAuthority} from './gm-source-authority.js';
import {createWorldKnowledgeAuthority} from './world-knowledge.js';
import {createWorldIdentityPersistence} from './world-identity-persistence.js';
import {createWorldPressure} from './world-pressure.js';
import {createKernel,createMemoryJournal} from './kernel.js';
import {createPrivatePlanner} from './private-planner.js';
import {readDeliveredNarrative} from './publication-memory.js';
import {KeyedSerialQueue} from '../kernel/serial-queue.js';
// Veiled City Creative-First sections 1-3, Weighted Lore sections 4, 7-8,
// Audience-First sections 1, 3 and Agency-Preserving sections 1-2.
// Independent ordinary fiction only; no new Daggerheart mechanics.
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** Native scene-opening world authoring. Never a player command, wall timer,
 * audience writer or mechanical executor. Accepted knowledge survives writer
 * failure; the durable claim prevents a cold restart from repeating the pass.
 */
export function createWorldAuthoring({sceneStore,sourceRegistry,store,readScope,provider,allowedGuildIds=null,onError=()=>{},registerNpcs=false,inferenceDeadlineMs=120000,turnStore=null,conversationAuthority=null,recallStore=null,statementLineage=null,npcSpeech=null,readNpcArrivalStatus=null,readPressureTracks=null,readPlacementGuard=null,readResolvedInteraction=null,readCompletedCycles=null,readFearCauses=null}){
 if(typeof sceneStore?.history!=='function'||typeof provider?.generate!=='function'||typeof store?.propose!=='function'||typeof store?.proposal!=='function')throw new TypeError('Native world authoring dependencies required');
 let persistence=null;
 const authority=createGmSourceAuthority({...sceneStore.readers,sourceRegistry}),knowledge=createWorldKnowledgeAuthority({store,sourceAuthority:authority,readScope,readPersistence:row=>persistence?.persistence(row)??row.persistence,sceneStore,readNpcArrivalStatus,turnStore,readPlacementGuard}),pending=new Set(),inFlight=new Set(),registered=new Map(),controller=new AbortController(),queue=new KeyedSerialQueue();let closed=false;
 if(recallStore&&statementLineage&&npcSpeech&&conversationAuthority)persistence=createWorldIdentityPersistence({store,recallStore,sourceRegistry,statementLineage,npcSpeech,conversationAuthority,sceneStore,gmAuthority:authority,validateIdentity:knowledge.validate,turnStore,readResolvedInteraction});
 const pressure=readPressureTracks&&turnStore?createWorldPressure({store,sourceAuthority:authority,turnStore,readTracks:readPressureTracks,readCompletedCycles,readFearCauses}):null;
 // Veiled City FACTION_DOSSIERS.md: completed downtime offers a single
 // independent GM reconsideration, not automatic pressure or consequences.
 const cycleInstructions=' If a pressureCycle is supplied, decide whether the completed fictional downtime or committed Fear consequence has an established causal connection to the next authored stage. A Fear spend alone is not a faction consequence. Use knowledge_propose kind observation, subject_ref and record.key equal to the existing track key, current expected_revision (omit if null), attributes {pressure_advance:true,cycle_ref:the supplied pressureCycle.id}, and a private justification. Decline if no reason; elapsed downtime alone never mandates escalation. Do not execute or disclose the stage, invent exact elapsed weeks, or spend Fear. ';
 function recordIdentityInterest(campaign,sceneId,sourceRef,speechRefs){
  if(!persistence||!speechRefs.length)return [];
  opening(campaign,sceneId);
  const proof=readDeliveredNarrative(turnStore,campaign,sourceRef),owner=conversationAuthority.inspectReference(sourceRef,proof.revision);
  if(owner.campaign!==campaign||owner.scene!==sceneId||proof.audience.scene!==sceneId||!turnStore.isLatestTurn(campaign,sourceRef,sceneId))return [];
  const gm=authority.authenticate(authority.issueWorldFrame({campaignId:campaign,sceneId}));
  return persistence.record(gm,owner,speechRefs);
 }
 function recordResolvedInteraction(campaign,narrativeRef,requestRef){
  if(!persistence||typeof readResolvedInteraction!=='function')return [];
  const resolved=readResolvedInteraction(campaign,requestRef);
  if(!resolved||resolved.narrativeRef!==narrativeRef||!turnStore.isLatestTurn(campaign,narrativeRef,resolved.sceneId))return [];
  opening(campaign,resolved.sceneId);
  const owner=conversationAuthority.inspectReference(resolved.sourceRef,resolved.sourceRevision),gm=authority.authenticate(authority.issueWorldFrame({campaignId:campaign,sceneId:resolved.sceneId}));
  return persistence.recordInteraction(gm,owner,requestRef,narrativeRef);
 }
 function opening(campaign,sceneId){
  if(closed||allowedGuildIds&&!allowedGuildIds.has(campaign))throw new Error('World authoring scene unavailable');
  const scene=sceneStore.readers.readScene(campaign,sceneId),epoch=scene?.authorityRevision??scene?.revision,origin=scene&&sceneStore.history(campaign,'scene',sceneId).find(h=>h.record.revision===epoch);
  if(scene?.campaignId!==campaign||scene.status!=='active'||origin?.record.status!=='active'||!origin.sourceRef)throw new Error('Committed native scene opening required');
  return {id:'world-authoring:'+hash([campaign,sceneId,epoch,origin.sourceRef]),epoch};
 }
 function readMechanicalSnapshot(campaign,sceneId){
  opening(campaign,sceneId);
  const source=authority.authenticate(authority.issueWorldFrame({campaignId:campaign,sceneId}));
  return knowledge.snapshot(source);
 }
 // Replay only the deterministic projection of already accepted world
 // records. An abandoned inference claim is never permission to infer again.
 function recoverScene(campaign,sceneId,{signal,expectedOpening=null,force=false}={}){
  if(!registerNpcs)return {status:'registration_disabled',registered:0};
  signal?.throwIfAborted();
  const o=opening(campaign,sceneId),key=JSON.stringify([campaign,sceneId]),attemptKey=JSON.stringify([campaign,o.id]);
  if(expectedOpening!==null&&o.id!==expectedOpening)throw new Error('World registration opening changed');
  if([...inFlight].some(k=>k===attemptKey||k===key)&&!force)return {status:'authoring_in_progress',registered:0};
  if(!force&&registered.get(key)===o.id)return {status:'already_registered',registered:0};
  const saved=store.proposal(campaign,o.id);
  if(!saved&&!store.worldRecordRefs(campaign).length)return {status:'no_authoring_claim',registered:0};
  // Every registered identity independently validates native world authorship;
  // an accepted in-turn record may predate an opening-pass claim.
  if(saved){
  if(saved.kind!=='native_world_authoring_attempt'||saved.campaignId!==campaign||saved.sceneId!==sceneId||saved.id!==o.id||saved.status!=='claimed'||saved.visibility!=='gm'||saved.publicationAuthority!==false||saved.effectsCommitted!==false)throw new Error('Exact native world authoring claim required');
  const origin=authority.inspectRecordedOrigin(saved.sourceRef,saved.sourceRevision);
  if(origin.campaignId!==campaign||origin.sceneId!==sceneId||origin.actorIds.length!==0)throw new Error('Independent recorded world authoring required');
  }
  const source=authority.authenticate(authority.issueWorldFrame({campaignId:campaign,sceneId}));
  const receipts=knowledge.registerSceneNpcs(source,sceneStore);
  if(opening(campaign,sceneId).id!==o.id)throw new Error('World registration opening changed');
  registered.set(key,o.id);
  return {status:'registered',registered:receipts.length};
 }
 function considerScene(campaign,sceneId,{signal}={}){
  const job=(async()=>{
   const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal;combined.throwIfAborted();const o=opening(campaign,sceneId);
   const attemptKey=JSON.stringify([campaign,o.id]);
   if(inFlight.has(JSON.stringify([campaign,sceneId])))return {status:'authoring_in_progress',attemptRef:o.id,publicationAuthority:false};
   if(store.proposal(campaign,o.id)){
    recoverScene(campaign,sceneId,{signal:combined,expectedOpening:o.id});
    return {status:'already_considered',attemptRef:o.id,publicationAuthority:false};
   }
   const frame=authority.issueWorldFrame({campaignId:campaign,sceneId}),source=authority.authenticate(frame),check=()=>{combined.throwIfAborted();if(!authority.revalidate(source)||opening(campaign,sceneId).id!==o.id)throw new Error('World authoring opportunity changed');};
   knowledge.inspect(source,'world:index');
   const claim=store.propose({id:o.id,campaignId:campaign,kind:'native_world_authoring_attempt',sceneId,sourceRef:source.id,sourceRevision:source.revision,status:'claimed',visibility:'gm',publicationAuthority:false,effectsCommitted:false},{check,claim:true});if(!claim.created)return {status:'already_considered',attemptRef:o.id,publicationAuthority:false};
   const cycle=pressure?.claimCycle(source,o.id,check)??null;
   let openingTracks; const openingProvider=pressure?{generate:input=>provider.generate({...input,context:{...input.context,pressureTracks:(openingTracks??=structuredClone(pressure.list(source))),...(cycle?{pressureCycle:cycle}:{})},instructions:input.instructions+'\nExisting private pressure tracks and their last verified justification inform future GM planning; opening a scene alone never advances a track. When a stage creates a plausible independent NPC motive or ordinary introduction, use the existing world identity, actor-owned goal and placement authorities. NPC goals must represent the actual motivation of that actor, not reveal hidden faction facts or give them information they have not acquired. No automatic enforcement, PC action, new rule effect, secret disclosure or compulsory encounter. Do not disclose stages or force consequences.'+(cycle?cycleInstructions:'')})}:provider;
   const guarded=cycle?{propose(s,input){return input.record?.attributes?.pressure_advance===true?pressure.advance(s,input,{attemptRef:o.id,cycle,check}):knowledge.propose(s,input);}}:knowledge;
   const kernel=createKernel({authority,journal:createMemoryJournal(),knowledge:guarded,context:{read:knowledge.inspect,page:knowledge.page}}),capabilities=kernel.bind(kernel.intake(frame)),planner=createPrivatePlanner({sourceAuthority:authority,records:store,provider:openingProvider,authorize:s=>({sourceRef:s.id,sourceRevision:s.revision,principal:s.principal,campaignId:s.campaign,sceneId:s.scene,revision:s.revision,recordRefs:[],purpose:'independent_development'})});
   inFlight.add(attemptKey);
   let outcome;
   try{
    const handle=await planner.plan(source,{signal:AbortSignal.any([combined,AbortSignal.timeout(inferenceDeadlineMs)]),capabilities}),plan=planner.inspect(handle);check();
    store.propose({id:o.id+':result',campaignId:campaign,kind:'native_world_authoring_result',sceneId,sourceRef:source.id,sourceRevision:source.revision,status:'private_proposal',visibility:'gm',text:plan.text,metrics:plan.metrics,publicationAuthority:false,executionAuthority:false},{check});
    outcome={status:'considered_private_world',attemptRef:o.id,modelCalls:plan.metrics.modelCalls,toolCalls:plan.metrics.toolCalls,publicationAuthority:false};
   }catch(error){try{onError(error,{stage:'native_world_authoring',campaignId:campaign,sceneId});}catch{}outcome={status:'private_authoring_held',attemptRef:o.id,publicationAuthority:false};}
   try{
    // Even when the writer failed after a tool commit, accepted identities
    // are durable. Reconcile only in the still-current opening, using a
    // fresh world frame instead of the potentially stale inference frame.
    if(registerNpcs&&!combined.aborted)outcome.registration=recoverScene(campaign,sceneId,{signal:combined,expectedOpening:o.id,force:true});
   }catch(error){
    try{onError(error,{stage:'native_world_registration',campaignId:campaign,sceneId});}catch{}
    outcome.registration={status:'registration_held',registered:0};
   }finally{inFlight.delete(attemptKey);}
   return outcome;
  })();pending.add(job);return job.finally(()=>pending.delete(job));
 }
 async function considerNarrative(campaign,sceneId,sourceRef,{signal,refreshSource,speechRefs=[]}={}){
  if(!turnStore||!conversationAuthority||typeof refreshSource!=='function')throw new Error('Native delivered world opportunity required');
  const key=JSON.stringify([campaign,sceneId]);
  const job=queue.enqueue(key,async()=>{
   const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal;combined.throwIfAborted();
   const o=opening(campaign,sceneId),proof=readDeliveredNarrative(turnStore,campaign,sourceRef),origin=conversationAuthority.inspectReference(sourceRef,proof.revision);
   if(origin.campaign!==campaign||origin.scene!==sceneId||proof.audience.scene!==sceneId||hash(origin.recipients)!==hash(proof.audience.recipients)||!turnStore.isLatestTurn(campaign,sourceRef,sceneId))return {status:'stale'};
   const spoken=speechRefs.flatMap(ref=>{const row=store.metadata(campaign,ref),e=store.proposal(campaign,ref);return row&&npcSpeech?.entitled(row,origin)&&e?.sourceRef===sourceRef&&e.sourceRevision===proof.revision&&e.recovered!==true?[{ref,actorId:e.speaker.id,quote:e.quote}]:[];});
   const readCandidates=()=>store.worldCandidates(campaign,sourceRef,proof.revision).filter(p=>!p.subjectRef?.startsWith('target:'));const candidates=readCandidates();
   if(!candidates.length&&!pressure?.availableCycle(campaign))return {status:'no_world_candidates'};
   if(candidates.some(p=>p.campaignId!==campaign||p.sourceRef!==sourceRef||p.sourceRevision!==origin.revision||p.principal!==origin.principal||p.effectsCommitted!==false||p.authorship!=='model_proposal'||p.visibility!=='gm'))throw new Error('Exact native world candidate provenance required');
   const id='world-turn-authoring:'+hash([campaign,sceneId,o.id,sourceRef,proof.receiptHash]),prior=store.proposal(campaign,id);
   if(prior)return {status:'already_considered',attemptRef:id};
   if(inFlight.has(JSON.stringify([campaign,o.id])))return {status:'opening_in_progress'};
   const frame=authority.issueWorldFrame({campaignId:campaign,sceneId}),source=authority.authenticate(frame),check=()=>{
    combined.throwIfAborted();
    if(!authority.revalidate(source)||!conversationAuthority.revalidate(origin)||opening(campaign,sceneId).id!==o.id||!turnStore.isLatestTurn(campaign,sourceRef,sceneId)||hash(readDeliveredNarrative(turnStore,campaign,sourceRef))!==hash(proof)||hash(readCandidates())!==hash(candidates))throw new Error('World narrative opportunity changed');
   };
   knowledge.inspect(source,'world:index');
   if(!store.propose({id,campaignId:campaign,kind:'native_world_turn_authoring_attempt',sceneId,openingRef:o.id,sourceRef:source.id,sourceRevision:source.revision,narrativeRef:sourceRef,narrativeRevision:proof.revision,receiptHash:proof.receiptHash,candidateRefs:candidates.map(p=>p.id),status:'claimed',visibility:'gm',publicationAuthority:false,effectsCommitted:false},{check,claim:true}).created)return {status:'already_considered',attemptRef:id};
   const cycle=pressure?.claimCycle(source,id,check)??null;
   if(!candidates.length&&!cycle)return {status:'no_world_candidates'};
   registered.delete(key);inFlight.add(key);
   let outcome;const observationRefs=[];
   try{
    const guardedKnowledge={propose(s,input){check();if(input.record?.attributes?.pressure_advance===true){if(!pressure)throw Error('Native pressure tracks unavailable');return pressure.advance(s,input,{attemptRef:id,candidates,proof,cycle,check});}const result=knowledge.propose(s,input,{attemptRef:id,candidates,proof,ownerText:origin.text});check();
     if(result.status==='established'&&input.record?.attributes?.actor_observed===true)observationRefs.push(result.knowledge_ref);
     // Weighted Lore sections 4-5, 7. Reuse the existing independently
     // authored observation and recall cause; no additional inference.
     if(persistence&&result.status==='established'&&input.kind==='observation'&&(Object.keys(input.record.attributes).length===0||['lead','gm_reuse','interaction'].includes(input.record.attributes.interest_kind))){
      const candidate=candidates.find(p=>p.kind==='observation'&&(p.subjectRef===null||p.subjectRef===input.subject_ref)&&p.claim===input.claim&&proof.text.indexOf(p.claim)>=0&&proof.text.indexOf(p.claim)===proof.text.lastIndexOf(p.claim));
      if(candidate)try{persistence.recordObservation(source,origin,{attemptRef:id,candidate,observationRef:result.knowledge_ref,revision:result.revision,proof,check});}catch(error){try{onError(error,{stage:'native_world_location_persistence',campaignId:campaign,sceneId});}catch{}}
     }return result;}};
    const kernel=createKernel({authority,journal:createMemoryJournal(),knowledge:guardedKnowledge,context:{read:knowledge.inspect,page:knowledge.page}}),capabilities=kernel.bind(kernel.intake(frame));
    // A continuation is bound to the original packet. Committed tool results
    // carry the new revision; native advance still checks the live head.
    const tracks=pressure?structuredClone(pressure.list(source)):[];
    const contextualProvider={async generate(input){
     check();
     // Keep the original pressure snapshot across tool rounds.
     const result=await provider.generate({...input,instructions:input.instructions+'\nIndependently decide whether any candidate ordinary identity, goal, relationship or observation warrants actual GM authorship. Candidate claims and NPC testimony are not proof. The delivered narration is historical evidence of what was communicated, not permission to invent powers, reinterpret protected facts or fulfill a PC assertion. Prefer reuse. You may decline every candidate. Owner ruling 2026-12-18: when the delivered narration establishes a specific person or creature as a hostile threat to the present characters and an identity candidate names them, author them as a new ordinary npc identity in this scene (knowledge_propose kind identity, a new subject_ref such as npc:short-name, record.key the same subject_ref, record.attributes {type:\"npc\",name,parent_ref:the current scene ref}) using the name or description the narration used, so an encounter can include them. Combat stat blocks come only from the packaged adversary catalog when the encounter begins. A new private record must be compatible with established fiction and must not introduce a new PC action or disclose a secret. Do not advance unresolved PC choices or change PC location. Only if an exact delivered observation actually justifies the NEXT stage of an existing private pressureTrack (not player assertion, NPC claim, recap, anticipation or elapsed real time), you may advance its authored pressure by one via knowledge_propose kind observation, subject_ref and record.key equal to the track key, record.expected_revision equal to the current revision (omit if null), attributes {pressure_advance:true,candidate_ref:the exact candidate id}, and claim explaining the fictional justification. This updates only the private pressure stage; do not execute its consequences or grant powers. Decline if uncertain. If an exact delivered observation explicitly establishes that a named registered independent NPC actually witnessed an external event (not merely present, not secrets, testimony or private thoughts), you may preserve it for that NPC only: knowledge_propose kind observation, subject_ref the observer actor, claim the exact candidate excerpt, record.key any unique key, attributes {actor_observed:true,candidate_ref:the candidate id}. Do not infer perception from distance or co-presence. For an explicitly delivered ordinary independent NPC departure from this scene, use kind observation, the actor subject, exact candidate claim and attributes {scene_departure:true,candidate_ref:the candidate id}. This only applies outside encounter membership and unresolved owner actions. A later arrival may cite that committed departure via attributes {scene_arrival:true,departure_ref:the existing departure record ref}. Never move a PC, proxy, defeated NPC or actor from another active scene without its committed departure. An ordinary independent NPC arrival from a closed scene may use the authorized scene_arrival observation. Use the existing knowledge_propose authority only for eligible ordinary records. If a delivered observation explicitly identifies an already established ordinary location, you may adopt the exact observation excerpt with its existing location subject_ref; never imply travel, entry, ownership or observation of a secret. For a genuinely new independently established mundane lead concerning an existing ordinary NPC or location, or a meaningful reuse of that identity in current fiction, use the exact candidate excerpt, existing subject_ref, and record.attributes {interest_kind:"lead"} or {interest_kind:"gm_reuse"}. Do not classify a rumor, recap, repeated detail, hypothetical opportunity, player assertion or unverified action as a new lead. For a meaningful completed mundane inquiry or harmless examination (no unresolved roll, cost, new movement or secret discovery), use interest_kind interaction, declaration the exact unique in-character owner declaration, and for NPCs speech_ref an existing attributed reply from this same delivered turn. Decline mere mentions, recaps, questions about rules, or unsupported success. The classification affects only identity salience, not truth, discovery, access, canon or mechanics.'+(cycle?cycleInstructions:''),context:{...input.context,opportunity:{kind:'delivered_world_candidates',deliveredNarration:proof.text,ownerDeclaration:origin.text,attributedReplies:spoken,candidates:candidates.map(p=>({id:p.id,kind:p.kind,claim:p.claim,subjectRef:p.subjectRef})),pressureTracks:tracks,...(cycle?{pressureCycle:cycle}:{})}}});
     await refreshSource({signal:input.signal});check();return result;
    }};
    const planner=createPrivatePlanner({sourceAuthority:authority,records:store,provider:contextualProvider,authorize:s=>({sourceRef:s.id,sourceRevision:s.revision,principal:s.principal,campaignId:s.campaign,sceneId:s.scene,revision:s.revision,recordRefs:[],purpose:'independent_development'})});
    const plan=planner.inspect(await planner.plan(source,{signal:AbortSignal.any([combined,AbortSignal.timeout(inferenceDeadlineMs)]),capabilities}));check();
    store.propose({id:id+':result',campaignId:campaign,kind:'native_world_authoring_result',sceneId,sourceRef:source.id,sourceRevision:source.revision,status:'private_proposal',visibility:'gm',text:plan.text,metrics:plan.metrics,publicationAuthority:false,executionAuthority:false},{check});
    outcome={status:'considered_private_world',attemptRef:id,modelCalls:plan.metrics.modelCalls,toolCalls:plan.metrics.toolCalls};
   }catch(error){try{onError(error,{stage:'native_world_turn_authoring',campaignId:campaign,sceneId});}catch{}outcome={status:'private_authoring_held',attemptRef:id};}
   finally{inFlight.delete(key);}
   if(registerNpcs&&!combined.aborted)try{outcome.registration=recoverScene(campaign,sceneId,{signal:combined,expectedOpening:o.id,force:true});}catch(error){try{onError(error,{stage:'native_world_registration',campaignId:campaign,sceneId});}catch{}outcome.registration={status:'registration_held',registered:0};}
   return {...outcome,observationRefs:[...new Set(observationRefs)]};
  });
  pending.add(job);return job.finally(()=>pending.delete(job));
 }
 function readObservationOpportunities(campaign,sceneId,sourceRef,refs){
  if(!Array.isArray(refs)||refs.length>32||new Set(refs).size!==refs.length)throw Error('Bounded native observation references required');
  const proof=readDeliveredNarrative(turnStore,campaign,sourceRef),origin=conversationAuthority.inspectReference(sourceRef,proof.revision);
  if(origin.campaign!==campaign||origin.scene!==sceneId||!conversationAuthority.revalidate(origin))throw Error('Current delivered observation source required');
  return refs.map(ref=>{
   const row=store.metadata(campaign,ref),actor=row&&sceneStore.readers.readActor(campaign,row.subjectRef);
   if(!row||row.kind!=='observation'||row.authoredSceneId!==sceneId||row.attributes?.actor_observed!==true||row.attributes.narrative_ref!==sourceRef||row.attributes.receipt_hash!==proof.receiptHash||!knowledge.knownOrigin(row,row.subjectRef))throw Error('Verified native NPC observation required');
   return actor?.status==='active'&&actor.sceneId===sceneId&&hash(actor)===row.attributes.actor_hash?{actorId:row.subjectRef,ref}:null;
  }).filter(Boolean).sort((a,b)=>a.actorId.localeCompare(b.actorId)||a.ref.localeCompare(b.ref));
 }
 return Object.freeze({considerScene,considerNarrative,recordIdentityInterest,recordResolvedInteraction,recoverScene,readMechanicalSnapshot,readObservationOpportunities,knownOrigin:knowledge.knownOrigin,async drain(){await Promise.allSettled([...pending]);},close(){if(closed)return;closed=true;controller.abort();}});
}
