// Veiled City WEIGHTED_LORE_FRAMEWORK.md sections 4-5, 7-8.
// Port the existing mundane identity-only threshold (frameworks/world/identity-persistence.js).
// This adapter reuses native recall causes. It never changes canon, actor control,
// knowledge entitlement, or any Daggerheart mechanic.
import {createHash} from 'node:crypto';
import {characterSourceRanges} from '../frameworks/intent/source-communication.js';
import {identityLabels,containsIdentityName} from './world-identity-scope.js';
import {statementReference} from './statement-lineage.js';
import {readDeliveredNarrative} from './publication-memory.js';
import {decayedRecallWeight,RECALL_WEIGHTS,recallRetired} from './recall-planner.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const THRESHOLD=20;
const independent=a=>a?.kind==='npc'&&a.status==='active'&&a.controllerUserId===null&&a.ownerUserId==null&&a.controlRole==null&&a.delegationRef==null&&a.proxyAuthorized!==true;
const identityMention=(text,row)=>identityLabels(row.attributes).some(name=>name.length>=3&&containsIdentityName(text,name));
const observedKinds=new Set(['mention','lead','gm_reuse','interaction']);
const causeKinds=new Set([...observedKinds,'interaction','return']);
const observationKind=row=>Object.keys(row.attributes).length===0?'mention':Object.keys(row.attributes).length===1&&['lead','gm_reuse'].includes(row.attributes.interest_kind)?row.attributes.interest_kind:row.attributes.interest_kind==='interaction'&&typeof row.attributes.declaration==='string'?'interaction':null;
// Weighted Lore ??7-8: aliases are descriptive revisions of the same identity.
// Preserve the original promotion key and historical proof across alias edits.
const identityCore=row=>({type:row.attributes.type,name:row.attributes.name,parent_ref:row.attributes.parent_ref});
const promotionRef=(c,row)=>'world-identity-persistence:'+hash([c,row.id,row.subjectRef,identityCore(row)]);
export function createWorldIdentityPersistence({store,recallStore,sourceRegistry,statementLineage,npcSpeech,conversationAuthority,sceneStore,gmAuthority,validateIdentity,turnStore=null,readResolvedInteraction=null}){
 if(!recallStore||!statementLineage||!npcSpeech||!conversationAuthority||!sourceRegistry||!sceneStore||!gmAuthority||typeof validateIdentity!=='function')throw new TypeError('Native identity persistence provenance required');
 // Veiled City Weighted Lore sections 4-5, 7: an accepted observation of a
 // location can support identity salience. It does not prove access or travel.
 // The receipt ties an independently accepted observation to its original
 // exact delivered audience and private authoring attempt.
 // Weighted Lore sections 4, 7-9: explicit aliases are not fuzzy matching.
 // Bind their actual historical revision once, so later alias edits neither
 // create retroactive interest nor erase valid earlier evidence.
 const labelRef=(c,row,source,proof)=>'identity-label:'+hash([c,row.id,source,proof]);
 function labelVersion(c,row,source,proof){
  const ref=labelRef(c,row,source,proof),saved=store.proposal(c,ref);
  if(!saved)return {...row,attributes:identityCore(row)};
  const old=store.metadataVersion(c,row.id,saved.identityRevision);
  if(!old||saved.kind!=='native_world_identity_label'||saved.id!==ref||saved.campaignId!==c||saved.identityRef!==row.id||saved.sourceRef!==source||saved.proofRef!==proof||saved.identityHash!==hash(old)||old.status!=='active'||!validateIdentity(old)||hash(identityCore(old))!==hash(identityCore(row))||saved.publicationAuthority!==false||saved.executionAuthority!==false)throw Error('Historical identity label proof changed');
  return old;
 }
 function bindLabels(gm,owner,row,proof,check){
  if(!row.attributes.aliases?.length)return;
  const c=owner.campaign,ref=labelRef(c,row,owner.id,proof);
  if(store.proposal(c,ref)){labelVersion(c,row,owner.id,proof);return;}
  store.propose({id:ref,kind:'native_world_identity_label',campaignId:c,identityRef:row.id,identityRevision:row.revision,identityHash:hash(row),sourceRef:owner.id,proofRef:proof,publicationAuthority:false,executionAuthority:false},{check(){if(!gmAuthority.revalidate(gm)||!conversationAuthority.revalidate(owner)||!check()||hash(store.metadata(c,row.id))!==hash(row))throw Error('Identity label source changed');}});
 }
 const observationRef=(c,attempt,id,revision)=>'identity-observation:'+hash([c,attempt,id,revision]);
 function observationEvidence(c,row,ref,tick,origin,statement,kind){
  if(!turnStore||!observedKinds.has(kind)||kind==='mention'&&row.attributes.type!=='location')return null;
  const e=store.proposal(c,ref),attempt=e&&store.proposal(c,e.attemptRef),o=e&&store.metadataVersion(c,e.observationRef,e.observationRevision),author=o&&store.proposal(c,o.evidenceRef);
  if(!e||e.kind!=='native_world_observation_interest'||e.campaignId!==c||e.id!==ref||ref!==observationRef(c,e.attemptRef,e.observationRef,e.observationRevision)||e.identityRef!==row.id||e.tick!==tick||e.sourceRef!==origin.sourceRef||e.sourceRevision!==origin.sourceRevision||e.publicationAuthority!==false||e.executionAuthority!==false||!attempt||attempt.kind!=='native_world_turn_authoring_attempt'||attempt.campaignId!==c||attempt.narrativeRef!==e.sourceRef||attempt.narrativeRevision!==e.sourceRevision||attempt.receiptHash!==e.receiptHash||!o||o.kind!=='observation'||o.status!=='active'||o.subjectRef!==row.subjectRef||observationKind(o)!==kind||!validateIdentity(o)||hash(o)!==e.observationHash||author?.sourceRef!==attempt.sourceRef||author.sourceRevision!==attempt.sourceRevision||o.authoredSceneId!==attempt.sceneId)return null;
  const proof=readDeliveredNarrative(turnStore,c,e.sourceRef);
  if(proof.revision!==e.sourceRevision||proof.receiptHash!==e.receiptHash||proof.audience.scene!==attempt.sceneId||hash(proof.audience.recipients)!==hash(statement.recipientIds)||typeof e.quote!=='string'||!e.quote.trim()||proof.text.indexOf(e.quote)<0||proof.text.indexOf(e.quote)!==proof.text.lastIndexOf(e.quote)||createHash('sha256').update(e.quote).digest('hex')!==o.contentHash||!identityMention(e.quote,labelVersion(c,row,e.sourceRef,ref)))return null;
  const candidate=store.proposal(c,e.candidateRef);
  if(!attempt.candidateRefs.includes(e.candidateRef)||candidate?.kind!=='observation'||candidate.authorship!=='model_proposal'||candidate.sourceRef!==e.sourceRef||candidate.sourceRevision!==e.sourceRevision||candidate.claim!==e.quote||candidate.subjectRef!==null&&candidate.subjectRef!==row.subjectRef||kind!=='mention'&&(e.interestKind!==kind||e.sceneId!==attempt.sceneId))return null;
  if(kind==='interaction'){
   // Weighted Lore sections 4-5: exact in-character owner declaration,
   // independently accepted delivered observation; NPC inquiries also require
   // the actual attributed reply in that same entitled delivery.
   const text=store.readText(c,statement.id,'1')?.text,d=o.attributes.declaration;
   if(typeof text!=='string'||typeof d!=='string'||!d.trim()||text.indexOf(d)<0||text.indexOf(d)!==text.lastIndexOf(d)||!characterSourceRanges(text).some(r=>text.slice(r.start,r.end).includes(d)))return null;
   if(row.attributes.type==='npc'){
    const sr=o.attributes.speech_ref,speech=store.metadataVersion(c,sr,'1'),event=store.proposal(c,sr);
    if(!speech||speech.origin?.kind!=='native_npc_speech'||event?.speaker?.id!==row.subjectRef||event.speaker.worldIdentityRef!==row.id||event.recovered===true||event.sourceRef!==origin.sourceRef||event.sourceRevision!==origin.sourceRevision||event.fictionalTick!==tick||hash(event.recipientIds)!==hash(statement.recipientIds)||!npcSpeech.validate(speech))return null;
   }else if(o.attributes.speech_ref!==undefined)return null;
  }
  return e;
 }
 // Evidence is private to the GM. Only distinct current, in-character owner
 // mentions paired with a verified NPC-authored, delivered reply qualify here.
 // Use the existing mention weight, not the stronger resolved-action weight.
 // SRD 2.0 pp. 47-49, 93-96; Veiled City WEIGHTED_LORE_FRAMEWORK
 // sections 4-5,7. A resolved, owner-authored encounter can increase
 // mundane identity salience. Use the committed action family reader,
 // never a proposed action, an invented roll or a statement of damage.
 const interactionRef=(c,row,q)=>'identity-interaction:'+hash([c,row.id,q]);
 function interactionEvidence(c,row,ref,tick,origin,statement){
  if(typeof readResolvedInteraction!=='function'||!turnStore||row.attributes.type!=='npc')return null;
  const e=store.proposal(c,ref);
  if(!e||e.kind!=='native_world_interaction_interest'||e.campaignId!==c||e.id!==ref||ref!==interactionRef(c,row,e.requestRef)||e.identityRef!==row.id||e.tick!==tick||e.sourceRef!==origin.sourceRef||e.sourceRevision!==origin.sourceRevision||e.publicationAuthority!==false||e.executionAuthority!==false)return null;
  const resolved=readResolvedInteraction(c,e.requestRef);
  if(!resolved||hash(resolved)!==e.interactionHash||resolved.sourceRef!==e.sourceRef||resolved.sourceRevision!==e.sourceRevision||resolved.actorId!==e.ownerActorId||resolved.ownerUserId!==e.ownerUserId||resolved.sceneId!==e.sceneId||!resolved.targetIds.includes(row.subjectRef)||resolved.narrativeRef!==e.narrativeRef)return null;
  const proof=readDeliveredNarrative(turnStore,c,e.narrativeRef),actor=sceneStore.history(c,'actor',row.subjectRef).find(h=>h.record.revision===e.actorRevision)?.record;
  if(!independent(actor)||actor.worldIdentityRef!==row.id||actor.name!==row.attributes.name||actor.sceneId!==e.sceneId||hash(actor)!==e.actorHash||resolved.targetRevisions[row.subjectRef]!==actor.controlRevision||proof.receiptHash!==e.receiptHash||proof.audience.scene!==e.sceneId||hash(proof.audience.recipients)!==hash(statement.recipientIds)||proof.delivery.mode!=='private'||hash(statement.recipientIds)!==hash([e.ownerUserId]))return null;
  const saved=sourceRegistry.get(e.narrativeRef);
  if(saved?.event?.campaignId!==c||saved.event.actorId!==e.ownerActorId||saved.event.userId!==e.ownerUserId||saved.event.messageId!==resolved.interactionId||saved.control?.role!=='owner')return null;
  return e;
 }
 // Veiled City Weighted Lore sections 4-5,7; legacy narrative-salience
 // uses the existing return weight on renewal of an archived identity.
 // Capture the exact prior causes and retirement decision at fictional time.
 const returnRef=(c,row,source,scope)=>'identity-return:'+hash([c,row.id,source,scope]);
 function returnEvidence(c,row,cause,scope,sourceRef){
  const ref=cause.sourceRefs[2],r=store.proposal(c,ref);
  if(!r||r.kind!=='native_world_identity_return'||r.id!==ref||ref!==returnRef(c,row,sourceRef,scope)||r.campaignId!==c||r.identityRef!==row.id||r.sourceRef!==sourceRef||hash(r.scope)!==hash(scope)||r.tick!==cause.tick||r.publicationAuthority!==false||r.executionAuthority!==false||!Array.isArray(r.basis)||!r.basis.length||r.basis.length>4096)return false;
  const gm=gmAuthority.inspectRecordedOrigin(r.gmSourceRef,r.gmSourceRevision);
  if(gm.role!=='ai_gm'||gm.actorIds.length||gm.campaignId!==c||gm.sceneId!==r.sceneId)return false;
  const sources=new Set(),bodies=new Set();let score=0,last=null;
  for(const b of r.basis){
   const prior=recallStore.readCause(c,b.id);
   if(!prior||prior.id===cause.id||hash(prior)!==b.causeHash||prior.campaignId!==c||prior.targetRefs.length!==1||prior.targetRefs[0]!==row.id||prior.kind!==b.kind||!causeKinds.has(b.kind)||prior.tick!==b.tick||b.tick>r.tick||sources.has(b.sourceRef)||bodies.has(b.sourceHash)||b.sourceRef===sourceRef)return false;
   sources.add(b.sourceRef);bodies.add(b.sourceHash);score+=decayedRecallWeight(RECALL_WEIGHTS[b.kind],b.tick,r.tick);last=Math.max(last??0,b.tick);
  }
  return score===r.score&&last===r.last&&recallRetired({score,last},r.tick);
 }
 function evidence(c,row,cause,{historical=false}={}){
  try{
   if(!causeKinds.has(cause?.kind)||cause.authority!=='native_recall'||cause.status!=='committed'||cause.independentlyAuthenticated!==true||cause.campaignId!==c||cause.targetRefs.length!==1||cause.targetRefs[0]!==row.id||cause.sourceRefs.length!==(cause.kind==='return'?3:2))return null;
   const [statementRef,evidenceRef]=cause.sourceRefs,statement=store.metadataVersion(c,statementRef,'1'),origin=statement?.origin,saved=origin&&sourceRegistry.get(origin.sourceRef);
   if(!statement||saved?.control?.role!=='owner'||saved.control.kind!=='pc'||saved.event?.campaignId!==c||statement.id!==statementReference({campaign:c,id:origin.sourceRef,revision:origin.sourceRevision}))return null;
   let proof;
   if(cause.kind==='interaction'){
    if(evidenceRef.startsWith('identity-observation:')){proof=observationEvidence(c,row,evidenceRef,cause.tick,origin,statement,'interaction');if(!proof)return null;}else{proof=interactionEvidence(c,row,evidenceRef,cause.tick,origin,statement);if(!proof||proof.ownerActorId!==saved.event.actorId||proof.ownerUserId!==saved.event.userId)return null;}
   }else if(row.attributes.type==='location'||!['mention','return'].includes(cause.kind)){
    proof=observationEvidence(c,row,evidenceRef,cause.tick,origin,statement,cause.kind==='return'?'mention':cause.kind);if(!proof)return null;
   }else{
    const speech=store.metadataVersion(c,evidenceRef,'1'),event=store.proposal(c,evidenceRef);
    if(!speech||speech.origin?.kind!=='native_npc_speech'||event?.speaker?.id!==row.subjectRef||event.speaker.worldIdentityRef!==row.id||event.speaker.name!==row.attributes.name||event.recovered===true||event.sourceRef!==origin.sourceRef||event.sourceRevision!==origin.sourceRevision||event.fictionalTick!==cause.tick||hash(statement.recipientIds)!==hash(event.recipientIds)||!npcSpeech.validate(speech))return null;
    proof=speech;
   }
   const scope={owner:saved.event.userId,actor:saved.event.actorId,recipients:statement.recipientIds};
   const expectedId=cause.kind==='interaction'?'recall:identity-interaction:'+hash([c,row.id,origin.sourceRef,scope]):['mention','return'].includes(cause.kind)?'recall:identity:'+hash([c,row.id,origin.sourceRef,scope]):'recall:identity-observation:'+hash([c,row.id,proof.sceneId,cause.kind,scope]);
   if(cause.id!==expectedId||cause.kind==='return'&&!returnEvidence(c,row,cause,scope,origin.sourceRef))return null;
   if(!historical){
    if(!statementLineage.validate(statement))return null;
    const body=store.readText(c,statementRef,'1');
    if(!body||createHash('sha256').update(body.text).digest('hex')!==statement.contentHash||!characterSourceRanges(body.text).some(r=>['mention','return'].includes(cause.kind)?identityMention(body.text.slice(r.start,r.end),labelVersion(c,row,origin.sourceRef,evidenceRef)):body.text.slice(r.start,r.end).trim()))return null;
   }
   return {id:cause.id,sourceRef:origin.sourceRef,sourceHash:['mention','interaction','return'].includes(cause.kind)?statement.contentHash:hash(proof.quote),scope,tick:cause.tick,statementHash:hash(statement),speechHash:hash(proof),...(cause.kind==='mention'?{}:{kind:cause.kind})};
  }catch{return null;}
 }
 function persistence(row){
  if(!row||row.kind!=='identity'||row.status!=='active'||!validateIdentity(row))return row?.persistence;
  const ref=promotionRef(row.campaignId,row),r=store.proposal(row.campaignId,ref);
  if(!r)return row.persistence;
  try{
   const original=store.metadataVersion(row.campaignId,row.id,r.identityRevision),origin=gmAuthority.inspectRecordedOrigin(r.gmSourceRef,r.gmSourceRevision);
   if(r.kind!=='native_world_identity_persistence'||r.id!==ref||r.campaignId!==row.campaignId||r.identityRef!==row.id||!validateIdentity(original)||hash(original)!==r.identityHash||hash(identityCore(original))!==hash(identityCore(row))||original.status!=='active'||origin.role!=='ai_gm'||origin.actorIds.length!==0||origin.campaignId!==row.campaignId||origin.sceneId!==r.sceneId||r.visibility!=='gm'||r.canonicalScope!=='mundane_identity_only'||r.canonAuthority!==false||r.publicationAuthority!==false||r.executionAuthority!==false||!Number.isSafeInteger(r.tick)||!Array.isArray(r.evidence)||r.evidence.length>4096||r.evidence.length<1)return row.persistence;
   const items=r.evidence.map(v=>evidence(row.campaignId,original,recallStore.readCause(row.campaignId,v.id),{historical:true}));
   if(items.some((v,i)=>!v||hash(v)!==hash(r.evidence[i])||hash(v.scope)!==hash(r.scope)||v.tick>r.tick)||new Set(items.map(v=>v.sourceRef)).size!==items.length||new Set(items.map(v=>v.sourceHash)).size!==items.length)return row.persistence;
   const score=items.reduce((n,v)=>n+decayedRecallWeight(RECALL_WEIGHTS[v.kind??'mention'],v.tick,r.tick),0);
   return score===r.score&&score>=THRESHOLD?'durable':row.persistence;
  }catch{return row.persistence;}
 }
 // Keep the strongest independent cause for each source. Include zero-weight
 // historical entries when testing retirement (last interest is still real).
 function distinctEvidence(c,row,scope,tick,{exclude=null,includeZero=false}={}){
  const qualified=recallStore.readCauses(c).flatMap(candidate=>{
   const e=evidence(c,row,candidate);
   if(!e||hash(e.scope)!==hash(scope)||e.sourceRef===exclude||e.tick>tick)return [];
   const weight=decayedRecallWeight(RECALL_WEIGHTS[candidate.kind],e.tick,tick);
   return weight||includeZero?[{e,weight,cause:candidate}]:[];
  }).sort((a,b)=>b.weight-a.weight||b.e.tick-a.e.tick||a.e.id.localeCompare(b.e.id));
  const sources=new Set(),bodies=new Set();
  return qualified.filter(({e})=>{
   if(sources.has(e.sourceRef)||bodies.has(e.sourceHash))return false;
   sources.add(e.sourceRef);bodies.add(e.sourceHash);return true;
  });
 }
 function recordCause(gm,owner,row,statement,proofRef,stillCurrent,kind='mention'){
  const c=owner.campaign,statementRef=statement.id;
   const scope={owner:owner.principal,actor:owner.actors[0],recipients:statement.recipientIds},id=kind==='interaction'?'recall:identity-interaction:'+hash([c,row.id,owner.id,scope]):kind==='mention'?'recall:identity:'+hash([c,row.id,owner.id,scope]):'recall:identity-observation:'+hash([c,row.id,owner.scene,kind,scope]),tick=recallStore.readClock(c),prior=recallStore.readCause(c,id);
   let sourceRefs=[statementRef,proofRef];
   if(kind==='mention'){
    if(prior?.kind==='return'){if(prior.sourceRefs[0]!==statementRef||prior.sourceRefs[1]!==proofRef)return;kind='return';sourceRefs=[...prior.sourceRefs];}
    else if(!prior){
     const basis=distinctEvidence(c,row,scope,tick,{exclude:owner.id,includeZero:true});
     const score=basis.reduce((sum,v)=>sum+v.weight,0),last=basis.length?Math.max(...basis.map(v=>v.e.tick)):null;
     const pinned=recallStore.readPins(c).some(p=>p.targetRefs.includes(row.id));
     if(recallRetired({score,last,pinned},tick)&&!basis.some(v=>v.e.sourceHash===statement.contentHash)){
      const ref=returnRef(c,row,owner.id,scope),r={id:ref,campaignId:c,kind:'native_world_identity_return',identityRef:row.id,sourceRef:owner.id,scope,tick,score,last,sceneId:gm.scene,gmSourceRef:gm.id,gmSourceRevision:gm.revision,basis:basis.map(({e,cause})=>({id:e.id,causeHash:hash(cause),kind:cause.kind,tick:e.tick,sourceRef:e.sourceRef,sourceHash:e.sourceHash})),publicationAuthority:false,executionAuthority:false};
      const check=()=>{if(!gmAuthority.revalidate(gm)||!conversationAuthority.revalidate(owner)||!stillCurrent()||hash(store.metadata(c,row.id))!==hash(row)||recallStore.readClock(c)!==tick||recallStore.readPins(c).some(p=>p.targetRefs.includes(row.id))||hash(distinctEvidence(c,row,scope,tick,{exclude:owner.id,includeZero:true}))!==hash(basis))throw Error('Native recall retirement basis changed');};
      store.propose(r,{check});kind='return';sourceRefs.push(ref);
     }
    }
   }
   const cause={id,campaignId:c,authority:'native_recall',status:'committed',independentlyAuthenticated:true,kind,tick:prior?.tick??tick,sourceRefs,targetRefs:[row.id]};
   const check=()=>{if(!gmAuthority.revalidate(gm)||!conversationAuthority.revalidate(owner)||hash(store.metadata(c,row.id))!==hash(row)||!stillCurrent()||!evidence(c,row,cause))throw new Error('Identity interest source changed');};
   if(!prior){check();recallStore.recordCause(cause,{check});}else if(hash(prior)!==hash(cause)||!evidence(c,row,prior))return;
   // Same source can carry a mention and a GM-established lead. The existing
   // legacy salience contract counts the strongest cause, never their sum.
   const qualified=distinctEvidence(c,row,scope,tick),items=qualified.map(v=>v.e),score=qualified.reduce((sum,v)=>sum+v.weight,0);
   if(score<THRESHOLD)return;
   const r={id:promotionRef(c,row),campaignId:c,kind:'native_world_identity_persistence',identityRef:row.id,identityRevision:row.revision,identityHash:hash(row),gmSourceRef:gm.id,gmSourceRevision:gm.revision,sceneId:gm.scene,scope,tick,score,evidence:items,visibility:'gm',canonicalScope:'mundane_identity_only',canonAuthority:false,publicationAuthority:false,executionAuthority:false};
   store.propose(r,{check(){check();if(items.some(e=>hash(evidence(c,row,recallStore.readCause(c,e.id)))!==hash(e))||recallStore.readClock(c)!==tick)throw new Error('Identity persistence evidence changed');}});return r.id;
 }
 function recordObservation(gm,owner,{attemptRef,candidate,observationRef:recordRef,revision,proof,check}){
  if(!turnStore||!gmAuthority.revalidate(gm)||gmAuthority.inspectControl(gm).kind!=='world'||!conversationAuthority.revalidate(owner)||conversationAuthority.inspectControl(owner).role!=='owner'||gm.campaign!==owner.campaign||gm.scene!==owner.scene)return null;
  const c=owner.campaign,statement=store.metadata(c,statementReference(owner)),observation=store.metadata(c,recordRef);
  const kind=observation&&observationKind(observation);
  if(!kind||!statement||!statementLineage.validate(statement)||observation?.revision!==revision||observation.kind!=='observation'||!validateIdentity(observation)||candidate?.kind!=='observation'||candidate.subjectRef!==null&&candidate.subjectRef!==observation.subjectRef||!proof.text.includes(candidate.claim))return null;
  const row=store.worldRecordRefs(c).map(ref=>store.metadata(c,ref)).find(r=>r.kind==='identity'&&r.status==='active'&&(kind!=='mention'||r.attributes.type==='location')&&r.subjectRef===observation.subjectRef&&validateIdentity(r));
  if(!row||persistence(row)==='durable'||!identityMention(candidate.claim,row)||!characterSourceRanges(owner.text).some(r=>kind==='mention'?identityMention(owner.text.slice(r.start,r.end),row):owner.text.slice(r.start,r.end).trim()))return null;
  const ref=observationRef(c,attemptRef,recordRef,revision),tick=recallStore.readClock(c),e={id:ref,campaignId:c,kind:'native_world_observation_interest',attemptRef,candidateRef:candidate.id,identityRef:row.id,observationRef:recordRef,observationRevision:revision,observationHash:hash(observation),sourceRef:owner.id,sourceRevision:owner.revision,receiptHash:proof.receiptHash,quote:candidate.claim,tick,...(kind==='mention'?{}:{interestKind:kind,sceneId:gm.scene}),executionAuthority:false,publicationAuthority:false};
  const current=()=>{check();if(hash(store.metadata(c,row.id))!==hash(row)||hash(store.metadata(c,recordRef))!==hash(observation)||recallStore.readClock(c)!==tick)throw Error('Location observation changed');};
  current();store.propose(e,{check:current});bindLabels(gm,owner,row,ref,()=>{current();return true;});
  if(!observationEvidence(c,row,ref,tick,statement.origin,statement,kind))return null;
  return recordCause(gm,owner,row,statement,ref,()=>{current();return true;},kind);
 }
 function recordInteraction(gm,owner,requestRef,narrativeRef){
  if(!turnStore||typeof readResolvedInteraction!=='function'||!gmAuthority.revalidate(gm)||gmAuthority.inspectControl(gm).kind!=='world'||!conversationAuthority.revalidate(owner)||conversationAuthority.inspectControl(owner).role!=='owner'||gm.campaign!==owner.campaign||gm.scene!==owner.scene)return [];
  const c=owner.campaign,resolved=readResolvedInteraction(c,requestRef);
  if(!resolved||resolved.sourceRef!==owner.id||resolved.sourceRevision!==owner.revision||resolved.actorId!==owner.actors[0]||resolved.ownerUserId!==owner.principal||resolved.sceneId!==owner.scene||resolved.narrativeRef!==narrativeRef)return [];
  const proof=readDeliveredNarrative(turnStore,c,narrativeRef),statement=store.metadata(c,statementReference(owner)),tick=recallStore.readClock(c),results=[];
  if(!statement||!statementLineage.validate(statement)||!characterSourceRanges(owner.text).some(r=>owner.text.slice(r.start,r.end).trim())||proof.delivery.mode!=='private'||hash(proof.audience.recipients)!==hash(owner.recipients))return [];
  for(const targetId of resolved.targetIds){
   const actor=sceneStore.readers.readActor(c,targetId);
   if(!independent(actor)||actor.sceneId!==owner.scene||!actor.worldIdentityRef||actor.controlRevision!==resolved.targetRevisions[targetId])continue;
   const row=store.metadata(c,actor.worldIdentityRef);
   if(!row||row.kind!=='identity'||row.status!=='active'||row.subjectRef!==targetId||!validateIdentity(row)||persistence(row)==='durable')continue;
   const ref=interactionRef(c,row,requestRef),e={id:ref,campaignId:c,kind:'native_world_interaction_interest',identityRef:row.id,requestRef,interactionHash:hash(resolved),sourceRef:owner.id,sourceRevision:owner.revision,narrativeRef,receiptHash:proof.receiptHash,ownerActorId:owner.actors[0],ownerUserId:owner.principal,sceneId:owner.scene,actorRevision:actor.revision,actorHash:hash(actor),tick,executionAuthority:false,publicationAuthority:false};
   const prior=store.proposal(c,ref);
   if(prior&&hash(prior)!==hash(e))continue;
   const current=()=>gmAuthority.revalidate(gm)&&conversationAuthority.revalidate(owner)&&hash(readResolvedInteraction(c,requestRef))===hash(resolved)&&hash(readDeliveredNarrative(turnStore,c,narrativeRef))===hash(proof)&&hash(sceneStore.readers.readActor(c,targetId))===hash(actor)&&hash(store.metadata(c,row.id))===hash(row)&&recallStore.readClock(c)===tick;
   store.propose(e,{check(){if(!current())throw Error('Identity interaction source changed');}});
   if(!interactionEvidence(c,row,ref,tick,statement.origin,statement))continue;
   const result=recordCause(gm,owner,row,statement,ref,current,'interaction');if(result)results.push(result);
  }
  return results;
 }
 function record(gm,owner,speechRefs){
  if(!gmAuthority.revalidate(gm)||gmAuthority.inspectControl(gm).kind!=='world'||!conversationAuthority.revalidate(owner)||conversationAuthority.inspectControl(owner).role!=='owner'||gm.campaign!==owner.campaign||gm.scene!==owner.scene)return [];
  const c=owner.campaign,statementRef=statementReference(owner),statement=store.metadata(c,statementRef),results=[];
  if(!statement||!statementLineage.validate(statement))return results;
  const seen=new Set();
  for(const speechRef of speechRefs){
   const speech=store.metadata(c,speechRef),event=store.proposal(c,speechRef),actor=event&&sceneStore.readers.readActor(c,event.speaker?.id);
   if(!speech||!npcSpeech.entitled(speech,owner)||event?.sourceRef!==owner.id||event.sourceRevision!==owner.revision||!independent(actor)||!actor.worldIdentityRef||seen.has(actor.worldIdentityRef))continue;
   const row=store.metadata(c,actor.worldIdentityRef);
   if(!row||row.kind!=='identity'||row.status!=='active'||row.subjectRef!==actor.id||!validateIdentity(row)||persistence(row)==='durable')continue;
   if(!characterSourceRanges(owner.text).some(r=>identityMention(owner.text.slice(r.start,r.end),row)))continue;
   seen.add(row.id);
   bindLabels(gm,owner,row,speechRef,()=>hash(sceneStore.readers.readActor(c,actor.id))===hash(actor));
   const result=recordCause(gm,owner,row,statement,speechRef,()=>hash(sceneStore.readers.readActor(c,actor.id))===hash(actor));if(result)results.push(result);
  }
  return results;
 }
 return Object.freeze({record,recordObservation,recordInteraction,persistence});
}
