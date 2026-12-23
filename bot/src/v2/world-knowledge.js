import {createHash,randomUUID} from 'node:crypto';
import {validateExchangeLot} from './rules/exchange-provenance.js';
import {readDeliveredNarrative} from './publication-memory.js';
import {containsIdentityName,identityLabelKey,identityLabels,identityLabelsCollide} from './world-identity-scope.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.trim().length>0&&v.length<=256;
const exact=(v,required,optional=[])=>v&&typeof v==='object'&&!Array.isArray(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
// Ownership and placement are separate: a departed NPC is not a human proxy.
const npcOwnedByGm=e=>e?.type==='npc'&&e.controllerUserId===null&&e.ownerUserId==null&&e.controlRole==null&&e.delegationRef==null&&e.proxyAuthorized!==true;
const independent=e=>npcOwnedByGm(e)&&e.status==='active';
const relations=new Set(['trust','fear','hostility','affection','respect','family','ally','rival','contact','suspicion','protective','other']);

/** Independent ordinary world records in the existing knowledge history. This is
 * a knowledge_propose implementation, not a second narrative or rules engine.
 * All records start GM-private. Existence/attitude never grants mechanics,
 * perception, reciprocal consent, actor control or player disclosure.
 * readScope is a complete native identity/canon reservation snapshot, not model JSON.
 */
export function createWorldKnowledgeAuthority({store,sourceAuthority,readScope,readPersistence=row=>row.persistence,sceneStore=null,readNpcArrivalStatus=null,turnStore=null,readPlacementGuard=null}){
 if(['metadata','metadataVersion','worldRecordRefs','propose','proposal','append','readText'].some(k=>typeof store?.[k]!=='function')||['revalidate','inspectControl','inspectRecordedOrigin','humanControlledActors'].some(k=>typeof sourceAuthority?.[k]!=='function')||typeof readScope!=='function')throw new TypeError('Complete native world history, source and identity scope required');
 const cursors=new Map();
 function current(source){const c=sourceAuthority.revalidate(source)&&sourceAuthority.inspectControl(source);if(c?.role!=='ai_gm'||c.kind!=='world'||c.actorIds?.length!==0||source.actors?.length!==0||source.recipients.length!==1||source.recipients[0]!==source.principal)throw new Error('Independent private world author required');}
 function scope(source,skip){
  current(source);const native=structuredClone(readScope(source));
  if(!exact(native,['campaignId','sceneId','revision','complete','entities'])||native.campaignId!==source.campaign||native.sceneId!==source.scene||!id(native.revision)||native.complete!==true||!Array.isArray(native.entities)||native.entities.length>16384||native.entities.some(e=>!id(e.id)||!id(e.name)||!['pc','npc','proxy','location','protected'].includes(e.type)||!['active','closed','reserved'].includes(e.status))||new Set(native.entities.map(e=>e.id)).size!==native.entities.length)throw new Error('Complete native world identity and protected-name scope required');
  const world=store.worldRecordRefs(source.campaign).filter(ref=>ref!==skip).map(ref=>{const row=store.metadata(source.campaign,ref);if(!validate(row))throw new Error('World history ancestry requires reconciliation');return row;});
  return {native,world};
 }
 // The authored reservation and its introduced identity share one stable
 // reference. Do not expose two entities or waive another reservation.
 const ownAuthoredReservation=(entity,row)=>entity.type==='protected'&&!!row.attributes.authored_source&&entity.reservationKey===row.attributes.authored_source.ref;
 function authoredEntry(source,ref){
  if(typeof readScope.authoredIdentity!=='function')throw Error('Current authored identity source required');
  return readScope.authoredIdentity(source,ref);
 }
 const authoredProvenance=entry=>({ref:entry.ref,source_path:entry.sourcePath,source_hash:entry.sourceHash,entry_hash:entry.entryHash});
 function entities(frame){
  const projections=new Map(frame.native.entities.filter(e=>e.worldIdentityRef).map(e=>[e.id,e]));
  const identities=frame.world.filter(r=>r.kind==='identity');
  for(const [ref,e] of projections){const row=identities.find(r=>r.subjectRef===ref);if(row&&(row.id!==e.worldIdentityRef||row.attributes.name!==e.name||row.attributes.type!=='npc'||!['npc','proxy'].includes(e.type)))throw new Error('World identity projection requires reconciliation');}
  return [...frame.native.entities.filter(e=>!identities.some(r=>ownAuthoredReservation(e,r))).map(e=>{const r=identities.find(r=>r.id===e.worldIdentityRef);return r?.attributes.aliases?{...e,aliases:r.attributes.aliases}:e;}),...identities.filter(r=>!projections.has(r.subjectRef)).map(r=>({id:r.subjectRef,type:r.attributes.type,name:r.attributes.name,aliases:r.attributes.aliases??[],parentRef:r.attributes.parent_ref,status:r.status==='active'?'active':'reserved',sceneId:r.authoredSceneId,recordRef:r.id,recordRevision:r.revision,persistence:r.persistence??'provisional',controllerUserId:null,ownerUserId:null,proxyAuthorized:false}))];}
 // Veiled City Creative-First section 3; Weighted Lore section 7;
 // MULTIPLAYER_GM_RULES sections 1-3. The existing actor snapshot is the
 // placement authority; an observation records independent GM intent and
 // exact closed-to-current scene ancestry, not new identity or PC movement.
 // Scene departure is a placement revision, not death or resurrection.
 // SRD 2.0 pp. 51-52 and 93-96; Veiled City MULTIPLAYER_GM_RULES sections
 // 1-3,5,7 and WEIGHTED_LORE_FRAMEWORK section 7. An encounter-bound
 // departure must use its mechanical authority; this is ordinary fiction.
 const departureReceipt=(c,row)=>'world-npc-departure:'+hash([c,row.id,row.revision]);
 function placementGuard(c,actorId,scene){
  if(typeof readPlacementGuard!=='function')throw Error('Current native placement guard required');
  const guard=readPlacementGuard(c,actorId,scene.id,scene.authorityRevision??scene.revision);
  if(guard?.unbound!==true||guard.busy!==false)throw Error('Native encounter or pending action blocks ordinary placement');
  return guard;
 }
 function departureBasis(source,actorId,identity){
  const c=source.campaign,actor=sceneStore?.readers.readActor(c,actorId),scene=sceneStore?.readers.readScene(c,source.scene);
  if(!actor||actor.sceneId!==source.scene||actor.status!=='active'||actor.kind!=='npc'||actor.controllerUserId!==null||actor.ownerUserId!=null||actor.controlRole!=null||actor.delegationRef!=null||actor.proxyAuthorized===true||!identity||!validate(identity)||identity.kind!=='identity'||identity.status!=='active'||identity.subjectRef!==actorId||identity.attributes.type!=='npc'||actor.worldIdentityRef!==identity.id||actor.name!==identity.attributes.name||scene?.status!=='active'||scene.participants.some(p=>p.actorId===actorId))throw Error('Current ordinary independent NPC departure required');
  const mechanical=readNpcArrivalStatus?.(c,actorId),guard=placementGuard(c,actorId,scene);
  if(mechanical?.eligible!==true)throw Error('NPC departure is blocked by current mechanical state');
  return {actor,scene,mechanical,guard};
 }
 function departureOrigin(c,actor,ref){
  const row=store.metadata(c,ref);
  if(!row||!validate(row)||row.kind!=='observation'||row.status!=='active'||row.attributes.scene_departure!==true||row.subjectRef!==actor.id||row.authoredSceneId!==actor.sceneId||row.attributes.identity_ref!==actor.worldIdentityRef||String(Number(row.attributes.actor_revision)+1)!==actor.revision)return null;
  const receiptRef=departureReceipt(c,row),receipt=sceneStore.readReceipt(c,receiptRef),history=sceneStore.history(c,'actor',actor.id).find(h=>h.record.revision===actor.revision);
  if(!receipt||receipt.campaignId!==c||receipt.sourceRef!==receiptRef||receipt.records.length!==1||receipt.records[0].kind!=='actor'||receipt.records[0].id!==actor.id||String(receipt.records[0].revision)!==actor.revision||history?.sourceRef!==receiptRef||hash(history.record)!==hash(actor)||actor.status!=='closed')return null;
  return {ref:row.id,revision:row.revision,receiptRef,receiptHash:hash(receipt)};
 }
 function arrivalBasis(source,actorId,identity,departureRef=null){
  if(!sceneStore||typeof readNpcArrivalStatus!=='function'||!identity||!validate(identity)||identity.kind!=='identity'||identity.status!=='active'||identity.attributes.type!=='npc'||identity.subjectRef!==actorId)throw Error('Verified ordinary NPC arrival authority required');
  const c=source.campaign,actor=sceneStore.readers.readActor(c,actorId),to=sceneStore.readers.readScene(c,source.scene),from=actor&&sceneStore.readers.readScene(c,actor.sceneId);
  if(!actor||actor.kind!=='npc'||actor.controllerUserId!==null||actor.ownerUserId!=null||actor.controlRole!=null||actor.delegationRef!=null||actor.proxyAuthorized===true||actor.worldIdentityRef!==identity.id||actor.name!==identity.attributes.name||!from||to?.status!=='active'||to.participants.some(p=>p.actorId===actorId)||from.participants.some(p=>p.actorId===actorId))throw Error('Arrival requires an independent ordinary NPC');
  const departure=departureRef&&departureOrigin(c,actor,departureRef);
  if(departureRef?!departure:actor.status!=='active'||from.status!=='closed'||from.id===source.scene)throw Error('Arrival requires a closed origin scene or exact committed ordinary departure');
  const mechanical=readNpcArrivalStatus(c,actorId);
  if(mechanical?.eligible!==true)throw Error('NPC arrival is blocked by current mechanical state');
  const guard=readPlacementGuard?placementGuard(c,actorId,to):null;
  if(departure&&!guard)throw Error('Native arrival placement guard required');
  return {actor,from,to,mechanical,guard,departure:departure??null};
 }
 // SRD 2.0 pp. 51-52; Veiled City AUDIENCE_FIRST_SPEC sections 1, 3,
 // WEIGHTED_LORE_FRAMEWORK sections 4, 9. A witnessed mundane event is
 // actor-specific memory, not generalized sight, target access or truth.
 function observedBasis(c,scene,actorId,a,claim){
  if(!turnStore||!sceneStore||a.actor_observed!==true&&a.scene_departure!==true)return null;
  const attempt=store.proposal(c,a.attempt_ref),candidate=store.proposal(c,a.candidate_ref),proof=readDeliveredNarrative(turnStore,c,a.narrative_ref);
  const actor=sceneStore.history(c,'actor',actorId).find(h=>h.record.revision===a.actor_revision)?.record;
  const author=attempt&&sourceAuthority.inspectRecordedOrigin(attempt.sourceRef,attempt.sourceRevision);
  if(!actor||actor.campaignId!==c||actor.sceneId!==scene||actor.status!=='active'||actor.kind!=='npc'||actor.controllerUserId!==null||actor.ownerUserId!=null||actor.controlRole!=null||actor.delegationRef!=null||actor.proxyAuthorized===true||hash(actor)!==a.actor_hash||typeof actor.name!=='string'||actor.name.length<3||!containsIdentityName(claim,actor.name)||attempt?.kind!=='native_world_turn_authoring_attempt'||attempt.campaignId!==c||attempt.sceneId!==scene||author?.role!=='ai_gm'||author.campaignId!==c||author.sceneId!==scene||author.actorIds.length!==0||attempt.narrativeRef!==a.narrative_ref||attempt.narrativeRevision!==proof.revision||attempt.receiptHash!==proof.receiptHash||a.receipt_hash!==proof.receiptHash||proof.audience.scene!==scene||!attempt.candidateRefs.includes(a.candidate_ref)||candidate?.kind!=='observation'||candidate.campaignId!==c||candidate.authorship!=='model_proposal'||candidate.visibility!=='gm'||candidate.effectsCommitted!==false||candidate.sourceRef!==a.narrative_ref||candidate.sourceRevision!==proof.revision||candidate.subjectRef!==null&&candidate.subjectRef!==actorId||candidate.claim!==claim||typeof claim!=='string'||!claim.trim()||claim.length>1000||proof.text.indexOf(claim)<0||proof.text.indexOf(claim)!==proof.text.lastIndexOf(claim))return null;
  return {actor,attempt,proof};
 }
 function compile(source,input,opportunity=null){
  current(source);
  if(!exact(input,['source_ref','kind','claim','subject_ref','record'],['evidence_refs'])||input.source_ref!==source.id||!['identity','relationship','observation','goal'].includes(input.kind)||typeof input.claim!=='string'||!input.claim.trim()||input.claim.length>8000||!id(input.subject_ref)||input.evidence_refs!==undefined&&(!Array.isArray(input.evidence_refs)||input.evidence_refs.length)||!exact(input.record,['key','attributes'],['expected_revision','status'])||!id(input.record.key)||input.record.expected_revision!==undefined&&!/^[1-9][0-9]*$/.test(input.record.expected_revision)||input.record.status!==undefined&&!['active','retracted'].includes(input.record.status))throw new Error('Closed ordinary world record required; beliefs/facts/canon need their separate evidence');
  const r=input.record,a=r.attributes,ref='world-record:'+hash([source.campaign,a?.actor_observed===true||a?.scene_departure===true?[a.actor_observed===true?'npc-observation':'npc-departure',opportunity?.attemptRef,input.subject_ref,a.candidate_ref]:r.key]),prior=store.metadata(source.campaign,ref),frame=scope(source,ref),all=entities(frame),subject=all.filter(e=>e.id===input.subject_ref),status=r.status??'active',humans=new Set(sourceAuthority.humanControlledActors(source)),allowedNpc=e=>independent(e)&&!humans.has(e.id);let attributes,knownBy=[],protectedNames=[],observationBasis=null,placementBasis=null,authoredBasis=null;
  if(input.kind==='identity'){
   if(Object.hasOwn(a??{},'authored_ref')||prior?.attributes?.authored_source){
    // Introduce an existing authored NPC or location once; movement and
    // reintroduction of registered NPCs use the existing placement path.
    if(prior||r.expected_revision!==undefined||status!=='active'||!exact(a,['type','name','parent_ref','authored_ref'])||input.subject_ref!==a.authored_ref||r.key!==a.authored_ref||a.parent_ref!==source.scene)throw Error('Fresh exact authored identity introduction required');
    const entry=authoredEntry(source,a.authored_ref),attrs={type:entry.type,name:entry.name,parent_ref:source.scene,authored_source:authoredProvenance(entry)};
    if(a.type!==entry.type||a.name!==entry.name||input.claim!==entry.description||humans.has(entry.ref)||!frame.native.entities.some(e=>e.id===entry.ref&&ownAuthoredReservation(e,{attributes:attrs}))||all.some(e=>(e.id===entry.ref||identityLabelsCollide(e,attrs))&&!ownAuthoredReservation(e,{attributes:attrs}))||readScope.authoredCollision?.(source,entry)!==false)throw Error('Exact authored source and nonconflicting identity required');
    authoredBasis=entry;attributes=attrs;
   }else{
   // Veiled City Weighted Lore Framework §§4,7,8: correction is versioned
   // continuity, not an actor-control or canon operation. An exact existing
   // projection reserves its own name; it is not a competing identity.
   const ownProjection=prior&&validate(prior)&&prior.kind==='identity'&&prior.subjectRef===input.subject_ref&&subject.length===1&&subject[0].worldIdentityRef===ref&&subject[0].type==='npc'&&subject[0].name===prior.attributes.name&&subject[0].controllerUserId===null&&subject[0].ownerUserId==null&&subject[0].controlRole==null&&subject[0].delegationRef==null&&subject[0].proxyAuthorized!==true&&a?.type===prior.attributes.type&&a?.name?.trim()===prior.attributes.name&&a?.parent_ref===prior.attributes.parent_ref&&(status==='active'?subject[0].status==='active':subject[0].status==='closed');
   // Weighted Lore ??4,7-9; legacy identity-rules alias limit (6 x 80).
   // Preserve omitted aliases on correction; do not create a second actor.
   const aliases=a&&Object.hasOwn(a,'aliases')?a.aliases:prior?.attributes?.aliases??[];
   if(!Array.isArray(aliases)||aliases.length>6||aliases.some(v=>!id(v)||v.length>80))throw Error('Bounded identity aliases required');
   const labels={name:a?.name,aliases:aliases.map(v=>v.trim())};
   if(!id(labels.name)||new Set(identityLabels(labels).map(identityLabelKey)).size!==1+aliases.length)throw Error('Duplicate identity alias');
   if(!exact(a,['type','name','parent_ref'],['aliases'])||!['npc','location'].includes(a.type)||!id(a.name)||!id(a.parent_ref)||humans.has(input.subject_ref)||(subject.length&&!ownProjection)||all.some(e=>identityLabelsCollide(e,labels)&&!(ownProjection&&e===subject[0]))||a.parent_ref!==source.scene&&!all.some(e=>e.id===a.parent_ref&&e.type==='location'&&e.status==='active'))throw new Error('Ordinary unique identity and existing parent required; no protected collision');
   attributes={type:a.type,name:a.name.trim(),parent_ref:a.parent_ref,...(aliases.length?{aliases:labels.aliases}:{})};
   // Veiled City Weighted Lore sections 4, 7-9: existing private prose
   // can reserve an identity, but no source body or matching phrase escapes.
   protectedNames=identityLabels(attributes).filter(label=>!prior||!identityLabels(prior.attributes).includes(label));
   if(protectedNames.some(label=>readScope.hasProtectedName?.(source,label)))throw Error('Ordinary identity requires protected-source reconciliation');
   if(prior&&(prior.attributes.type!==a.type||prior.attributes.parent_ref!==a.parent_ref))throw new Error('Identity correction cannot move an actor or change entity kind');
   }
  }else{
   if(subject.length!==1||subject[0].status!=='active'&&!(input.kind==='observation'&&a?.scene_arrival===true&&id(a.departure_ref)&&subject[0].status==='closed'))throw new Error('Existing unambiguous world subject required');
   if(input.kind==='relationship'){
    const target=all.filter(e=>e.id===a?.target_ref);
    if(!exact(a,['target_ref','type'])||!relations.has(a.type)||a.target_ref===input.subject_ref||!allowedNpc(subject[0])||target.length!==1||!allowedNpc(target[0]))throw new Error('Directional independent NPC relationship required; no PC/proxy or reciprocal commitment');
    attributes={target_ref:a.target_ref,type:a.type};
   }else{
    if(input.kind==='goal'){
     if(!exact(a,[],['actor_owned'])||Object.hasOwn(a,'actor_owned')&&a.actor_owned!==true||!allowedNpc(subject[0]))throw new Error('Ordinary observation or independent NPC goal required');
     // A goal can be a GM-only seed or this NPC's own motivation. Neither
     // form establishes the factual premises of the goal as knowledge.
     attributes=a.actor_owned===true?{actor_owned:true}:{};
     if(attributes.actor_owned)knownBy=[input.subject_ref];
    }else{
     if(exact(a,['scene_departure','candidate_ref'])&&a.scene_departure===true){
      if(!opportunity||!id(a.candidate_ref)||prior||r.expected_revision!==undefined||status!=='active'||!allowedNpc(subject[0]))throw Error('Fresh independently adjudicated NPC departure required');
      const identity=frame.world.find(v=>v.kind==='identity'&&v.subjectRef===input.subject_ref&&v.id===subject[0].worldIdentityRef);
      placementBasis=departureBasis(source,input.subject_ref,identity);
      const actor=placementBasis.actor,candidate=opportunity.candidates.find(v=>v.id===a.candidate_ref);
      if(!candidate||candidate.claim!==input.claim)throw Error('Exact delivered departure evidence required');
      attributes={scene_departure:true,candidate_ref:a.candidate_ref,attempt_ref:opportunity.attemptRef,narrative_ref:candidate.sourceRef,receipt_hash:opportunity.proof.receiptHash,actor_revision:actor.revision,actor_hash:hash(actor),from_opening:placementBasis.scene.authorityRevision??placementBasis.scene.revision,identity_ref:identity.id,identity_revision:identity.revision,resource_revision:placementBasis.mechanical.resourceRevision};
      observationBasis=observedBasis(source.campaign,source.scene,input.subject_ref,attributes,input.claim);
      if(!observationBasis||hash(observationBasis.actor)!==hash(actor)||observationBasis.attempt.sourceRef!==source.id||observationBasis.attempt.sourceRevision!==source.revision)throw Error('Verified delivered NPC departure required');
     }else if(exact(a,['actor_observed','candidate_ref'])&&a.actor_observed===true){
      if(!opportunity||!id(a.candidate_ref)||prior||r.expected_revision!==undefined||status!=='active'||!allowedNpc(subject[0]))throw Error('Fresh independently adjudicated NPC observation required');
      const actor=sceneStore?.readers.readActor(source.campaign,input.subject_ref),candidate=opportunity.candidates.find(v=>v.id===a.candidate_ref);
      if(!actor||!candidate||candidate.claim!==input.claim)throw Error('Current explicit NPC observation evidence required');
      attributes={actor_observed:true,candidate_ref:a.candidate_ref,attempt_ref:opportunity.attemptRef,narrative_ref:candidate.sourceRef,receipt_hash:opportunity.proof.receiptHash,actor_revision:actor.revision,actor_hash:hash(actor)};
      observationBasis=observedBasis(source.campaign,source.scene,input.subject_ref,attributes,input.claim);
      if(!observationBasis||hash(observationBasis.actor)!==hash(actor)||observationBasis.attempt.sourceRef!==source.id||observationBasis.attempt.sourceRevision!==source.revision)throw Error('Verified delivered NPC witness required');
      knownBy=[input.subject_ref];
     }else if(exact(a,['scene_arrival'],['departure_ref'])&&a.scene_arrival===true){
      if(prior||status!=='active'||a.departure_ref!==undefined&&!id(a.departure_ref)||!a.departure_ref&&!allowedNpc(subject[0]))throw Error('Fresh independent arrival observation required');
      const identity=frame.world.find(v=>v.kind==='identity'&&v.subjectRef===input.subject_ref&&v.id===subject[0].worldIdentityRef),basis=arrivalBasis(source,input.subject_ref,identity,a.departure_ref??null);
      placementBasis=basis;
      attributes={scene_arrival:true,from_scene:basis.from.id,from_revision:basis.from.revision,to_scene:basis.to.id,to_opening:basis.to.authorityRevision??basis.to.revision,actor_revision:basis.actor.revision,identity_ref:identity.id,identity_revision:identity.revision,resource_revision:basis.mechanical.resourceRevision,...(basis.departure?{departure_ref:basis.departure.ref,departure_revision:basis.departure.revision,departure_receipt_hash:basis.departure.receiptHash}:{})};
     }else if(exact(a,['interest_kind'])&&['lead','gm_reuse'].includes(a.interest_kind)||exact(a,['interest_kind','declaration'],['speech_ref'])&&a.interest_kind==='interaction'){
      // Veiled City WEIGHTED_LORE_FRAMEWORK sections 4-5,7: a source-bound
      // mundane observation may carry salience classification, not a truth,
      // canon, access or gameplay effect. Use the existing recall weights.
      const identity=frame.world.find(v=>v.kind==='identity'&&v.status==='active'&&v.subjectRef===input.subject_ref);
      const candidate=opportunity?.candidates.find(p=>p.kind==='observation'&&(p.subjectRef===null||p.subjectRef===input.subject_ref)&&p.claim===input.claim);
      const proof=opportunity?.proof;
      if(!identity||prior||r.expected_revision!==undefined||status!=='active'||subject[0].type!=='location'&&!allowedNpc(subject[0])||!candidate||!proof||!identityLabels(identity.attributes).some(name=>containsIdentityName(input.claim,name))||proof.text.indexOf(input.claim)<0||proof.text.indexOf(input.claim)!==proof.text.lastIndexOf(input.claim))throw Error('Exact delivered mundane identity interest required');
      // Weighted Lore sections 4-5: resolved ordinary inquiry or examination
      // is interest, not new mechanics, truth, access, or PC action authority.
      if(a.interest_kind==='interaction'&&(typeof a.declaration!=='string'||!a.declaration.trim()||a.declaration.length>1000||!opportunity.ownerText?.includes(a.declaration)||subject[0].type==='npc'&&!id(a.speech_ref)||subject[0].type==='location'&&a.speech_ref!==undefined))throw Error('Exact declared ordinary interaction required');
      attributes={interest_kind:a.interest_kind,...(a.interest_kind==='interaction'?{declaration:a.declaration,...(a.speech_ref?{speech_ref:a.speech_ref}:{})}:{})};
     }else if(exact(a,['exchange_lot'])){
      // SRD pp. 75, 80, 91: the GM may establish finite actual availability
      // and terms. This is world provenance only; an owner must still settle.
      const lot=validateExchangeLot(a.exchange_lot);
      if(subject[0].type!=='location'&&!allowedNpc(subject[0])||lot.actor_ref!==null&&!all.some(e=>e.id===lot.actor_ref&&e.type==='pc'&&e.status==='active')||prior&&(!prior.attributes?.exchange_lot||hash(prior.attributes.exchange_lot)!==hash(lot)||status!=='retracted'&&(r.expected_revision!==undefined||prior.contentHash!==createHash('sha256').update(input.claim).digest('hex'))))throw Error('Exact independently authored immutable exchange lot required');
      attributes={exchange_lot:lot};
     }else{
      if(!exact(a,[])||subject[0].type!=='location'&&!allowedNpc(subject[0])||prior?.attributes?.scene_arrival||prior?.attributes?.actor_observed||prior?.attributes?.scene_departure||prior?.attributes?.interest_kind||prior?.attributes?.exchange_lot)throw new Error('Ordinary observation or independent NPC goal required');attributes={};
     }
    }
   }
  }
  if(prior&&(prior.worldAuthority!=='independent_gm'||prior.kind!==input.kind||prior.subjectRef!==input.subject_ref||prior.kind==='relationship'&&prior.attributes.target_ref!==attributes.target_ref))throw new Error('World correction cannot replace another record or epistemic kind');
  if(!prior&&status==='retracted'||prior?.status==='retracted'&&status!=='retracted')throw new Error('Retraction preserves history; a new claim needs a new key');
  const expectedRevision=r.expected_revision??null,metadata={kind:input.kind,status,scope:'campaign',sceneId:null,authoredSceneId:source.scene,visibility:'gm',disclosure:'private',recipientIds:[],knownBy,sourceRefs:[],worldAuthority:'independent_gm',...(input.kind==='identity'?{persistence:'provisional'}:{}),promotionAuthority:false,subjectRef:input.subject_ref,attributes,actorKnowledgeAuthority:false,mechanicalAuthority:false,consentAuthority:false,canonAuthority:false,publicationAuthority:false};
  return {ref,expectedRevision,metadata,body:input.claim,frame,protectedNames,observationBasis,placementBasis,authoredBasis};
 }
 function propose(source,input,opportunity=null){
  const p=compile(source,input,opportunity),basis=hash(p.frame),request={id:p.ref,expectedRevision:p.expectedRevision,metadata:p.metadata,body:p.body},evidenceRef='world-authorship:'+hash([source.id,source.revision,request]);
  request.metadata.origin={kind:'native_world_authorship',evidenceRef};
  const event={id:evidenceRef,campaignId:source.campaign,kind:'native_world_authorship',sourceRef:source.id,sourceRevision:source.revision,record:request};
  const signature=hash(input),check=()=>{current(source);if(hash(input)!==signature||hash(scope(source,p.ref))!==basis||p.authoredBasis&&(hash(authoredEntry(source,p.authoredBasis.ref))!==hash(p.authoredBasis)||readScope.authoredCollision?.(source,p.authoredBasis)!==false)||p.protectedNames.some(label=>readScope.hasProtectedName?.(source,label))||p.observationBasis&&(hash(sceneStore.readers.readActor(source.campaign,input.subject_ref))!==hash(p.observationBasis.actor)||hash(observedBasis(source.campaign,source.scene,input.subject_ref,p.metadata.attributes,input.claim))!==hash(p.observationBasis))||p.placementBasis&&hash(p.metadata.attributes.scene_departure?departureBasis(source,input.subject_ref,store.metadata(source.campaign,p.metadata.attributes.identity_ref)):arrivalBasis(source,input.subject_ref,store.metadata(source.campaign,p.metadata.attributes.identity_ref),p.metadata.attributes.departure_ref??null))!==hash(p.placementBasis))throw new Error('World source, identity reservations or actor control changed');};
  store.propose(event,{check});
  const row=store.append({campaignId:source.campaign,id:p.ref,expectedRevision:p.expectedRevision,evidenceRef,metadata:request.metadata,body:p.body},{check});
  return Object.freeze({status:row.status==='retracted'?'retracted':'established',knowledge_ref:row.id,revision:row.revision,visibility:'gm_private',effects_committed:false,publication_authority:false});
 }
 function validate(row){try{
  if(row?.origin?.kind!=='native_world_authorship'||row.worldAuthority!=='independent_gm')return false;
  const e=store.proposal(row.campaignId,row.origin.evidenceRef),r=e?.record,o=e&&sourceAuthority.inspectRecordedOrigin(e.sourceRef,e.sourceRevision);
  if(e?.kind!=='native_world_authorship'||e.id!==row.evidenceRef||e.campaignId!==row.campaignId||o?.role!=='ai_gm'||o.actorIds.length!==0||o.campaignId!==row.campaignId||o.sceneId!==row.authoredSceneId||r?.id!==row.id||r.expectedRevision!==row.previousRevision||String(Number(r.expectedRevision??0)+1)!==row.revision||hash(r.metadata)!==hash(Object.fromEntries(Object.keys(r.metadata).map(k=>[k,row[k]])))||createHash('sha256').update(r.body).digest('hex')!==row.contentHash)return false;
  if(row.attributes?.authored_source){
   const a=row.attributes,entry=authoredEntry({campaign:row.campaignId,scene:row.authoredSceneId},a.authored_source.ref);
   if(row.kind!=='identity'||row.status!=='active'||row.revision!=='1'||row.previousRevision!==null||row.subjectRef!==entry.ref||row.id!=='world-record:'+hash([row.campaignId,entry.ref])||!exact(a,['type','name','parent_ref','authored_source'])||a.type!==entry.type||a.name!==entry.name||a.parent_ref!==row.authoredSceneId||hash(a.authored_source)!==hash(authoredProvenance(entry))||r.body!==entry.description)return false;
  }
  if(row.attributes?.actor_observed===true||row.attributes?.scene_departure===true){
   const basis=observedBasis(row.campaignId,row.authoredSceneId,row.subjectRef,row.attributes,r.body);
   if(!basis||row.kind!=='observation'||row.status!=='active'||row.id!=='world-record:'+hash([row.campaignId,[row.attributes.scene_departure===true?'npc-departure':'npc-observation',row.attributes.attempt_ref,row.subjectRef,row.attributes.candidate_ref]])||basis.attempt.sourceRef!==e.sourceRef||basis.attempt.sourceRevision!==e.sourceRevision||hash(row.knownBy)!==hash(row.attributes.scene_departure===true?[]:[row.subjectRef]))return false;
  }
  return true;
 }catch{return false;}}
 function page(source,input){
  current(source);if(!exact(input,['focus'],['cursor'])||input.focus!=='world:index'||input.cursor!==undefined&&!id(input.cursor))throw new Error('Native world index query required');
  const frame=scope(source,null),fingerprint=f=>hash([f,f.world.map(r=>readPersistence(r))]),snapshotHash=fingerprint(frame),prior=input.cursor===undefined?null:cursors.get(input.cursor);
  if(input.cursor!==undefined&&(!prior||prior.sourceRef!==source.id||prior.sourceRevision!==source.revision||prior.snapshotHash!==snapshotHash))throw new Error('World index cursor unavailable or stale');
  const humanRefs=new Set(sourceAuthority.humanControlledActors(source)),rank=e=>e.id===source.scene?0:humanRefs.has(e.id)?1:e.sceneId===source.scene||e.parentRef===source.scene?2:3;
  const listing=entities(frame).sort((a,b)=>rank(a)-rank(b)||a.id.localeCompare(b.id)).map(e=>({entry:'entity',value:{id:e.id,type:e.type,name:e.name,...(e.aliases?.length?{aliases:e.aliases}:{}),status:e.status,human_controlled:e.type==='pc'||e.type==='proxy'||humanRefs.has(e.id)||e.type==='npc'&&!npcOwnedByGm(e),...(e.parentRef?{parent_ref:e.parentRef}:{}),...(e.sceneId?{scene_ref:e.sceneId}:{}),...((e.recordRef||e.worldIdentityRef)?(()=>{const r=frame.world.find(r=>r.id===(e.recordRef??e.worldIdentityRef));return r?{record_ref:r.id,revision:r.revision,persistence:readPersistence(r)}:{};})():{})}}));
  listing.push(...frame.world.map(r=>({entry:'record',value:{ref:r.id,revision:r.revision,kind:r.kind,status:r.status,subject_ref:r.subjectRef,attributes:structuredClone(r.attributes),...(r.persistence?{persistence:readPersistence(r)}:{})}})));
  const offset=prior?.offset??0,selected=listing.slice(offset,offset+64);let next_cursor=null;
  if(fingerprint(scope(source,null))!==snapshotHash)throw new Error('World index changed during read');current(source);
  if(offset+selected.length<listing.length){next_cursor='world-page:'+randomUUID();cursors.set(next_cursor,{sourceRef:source.id,sourceRevision:source.revision,snapshotHash,offset:offset+selected.length});if(cursors.size>256)cursors.delete(cursors.keys().next().value);}
  return Object.freeze({visibility:'gm_private',entities:selected.filter(e=>e.entry==='entity').map(e=>e.value),records:selected.filter(e=>e.entry==='record').map(e=>e.value),total:listing.length,next_cursor,effects_committed:false,publication_authority:false});
 }
 function inspect(source,ref){current(source);if(ref==='world:index')return page(source,{focus:ref});if(typeof ref==='string'&&ref.startsWith('world:authored:')){const entry=authoredEntry(source,ref.slice('world:authored:'.length));current(source);return Object.freeze({ref:entry.ref,type:entry.type,name:entry.name,description:entry.description,source:authoredProvenance(entry),visibility:'gm_private',effects_committed:false,publication_authority:false});}const row=store.metadata(source.campaign,ref);if(!validate(row))throw new Error('Verified native world record required');const body=store.readText(source.campaign,ref,row.revision);if(!body||body.revision!==row.revision||createHash('sha256').update(body.text).digest('hex')!==row.contentHash)throw new Error('World record changed');current(source);return Object.freeze({ref,revision:row.revision,kind:row.kind,status:row.status,subject_ref:row.subjectRef,attributes:structuredClone(row.attributes),...(row.persistence?{persistence:readPersistence(row)}:{}),promotion_authority:false,text:body.text,visibility:'gm_private',effects_committed:false,publication_authority:false});}
 // Native consumers only: no bodies and no actor knowledge/publication grant.
 // Unlike model discovery this is a complete metadata snapshot, not a page.
 function snapshot(source){
  const frame=scope(source,null),signature=hash(frame),humans=new Set(sourceAuthority.humanControlledActors(source));
  const result={campaignId:source.campaign,sceneId:source.scene,sourceRef:source.id,sourceRevision:source.revision,scopeRevision:frame.native.revision,complete:true,
   entities:entities(frame).map(e=>({id:e.id,type:e.type,status:e.status,...(e.type==='location'?{name:e.name,aliases:e.aliases??[]}:{}),humanControlled:e.type==='pc'||e.type==='proxy'||humans.has(e.id)||e.type==='npc'&&!npcOwnedByGm(e)})),
   records:frame.world.map(r=>({id:r.id,revision:r.revision,kind:r.kind,status:r.status,subjectRef:r.subjectRef,attributes:structuredClone(r.attributes),contentHash:r.contentHash,evidenceRef:r.evidenceRef}))};
  if(hash(scope(source,null))!==signature||hash([...sourceAuthority.humanControlledActors(source)])!==hash([...humans]))throw new Error('Native world snapshot changed');current(source);
  return Object.freeze(result);
 }
 function projectSceneDepartures(source,targetStore){
  const c=source.campaign,scene=targetStore.readers.readScene(c,source.scene),opening=scene.authorityRevision??scene.revision,frame=scope(source,null);
  const rows=frame.world.filter(r=>r.kind==='observation'&&r.status==='active'&&r.attributes.scene_departure===true&&r.authoredSceneId===source.scene&&r.attributes.from_opening===opening);
  if(rows.length>32)throw Error('NPC departure projection requires curation');
  const receipts=[];
  for(const row of rows){
   const a=row.attributes,ref=departureReceipt(c,row);
   if(targetStore.readReceipt(c,ref))continue;
   const identity=store.metadata(c,a.identity_ref);
   if(identity?.revision!==a.identity_revision)continue;
   let basis;try{basis=departureBasis(source,row.subjectRef,identity);}catch{continue;}
   if(hash(basis.actor)!==a.actor_hash||basis.mechanical.resourceRevision!==a.resource_revision)continue;
   const {revision,controlRevision,...old}=basis.actor,data={...old,status:'closed'};
   const check=()=>{
    current(source);
    if(hash(store.metadata(c,row.id))!==hash(row)||!validate(row)||hash(store.metadata(c,identity.id))!==hash(identity)||hash(targetStore.readers.readScene(c,source.scene))!==hash(basis.scene)||hash(readNpcArrivalStatus(c,row.subjectRef))!==hash(basis.mechanical)||hash(placementGuard(c,row.subjectRef,basis.scene))!==hash(basis.guard))throw Error('NPC departure authority changed');
    const actor=targetStore.readers.readActor(c,row.subjectRef),next={...data,revision:String(Number(revision)+1),controlRevision:String(Number(revision)+1)};
    if(hash(actor)!==hash(basis.actor)&&hash(actor)!==hash(next))throw Error('NPC departure actor changed');
   };
   receipts.push(targetStore.commitSnapshot({campaignId:c,principal:source.principal,sourceRef:ref,records:[{kind:'actor',expectedRevision:Number(revision),data}]},{check}));
  }
  return receipts;
 }
 function projectSceneArrivals(source,targetStore){
  current(source);const c=source.campaign,scene=targetStore.readers.readScene(c,source.scene),opening=scene.authorityRevision??scene.revision;
  const frame=scope(source,null),arrivals=frame.world.filter(r=>r.kind==='observation'&&r.status==='active'&&r.attributes.scene_arrival===true&&r.attributes.to_scene===source.scene&&r.attributes.to_opening===opening);
  if(arrivals.length>32)throw Error('NPC arrival projection requires curation');
  const receipts=[];
  for(const row of arrivals){
   const a=row.attributes,ref='world-npc-arrival:'+hash([c,row.id,row.revision]),prior=targetStore.readReceipt(c,ref);
   if(prior)continue; // exact committed scene snapshot is historical, never replay placement
   const identity=store.metadata(c,a.identity_ref);
   if(!identity||identity.revision!==a.identity_revision)continue;
   let basis;try{basis=arrivalBasis(source,row.subjectRef,identity,a.departure_ref??null);}catch{continue;}
   if(basis.actor.revision!==a.actor_revision||basis.from.id!==a.from_scene||basis.from.revision!==a.from_revision||basis.mechanical.resourceRevision!==a.resource_revision||a.departure_ref&&(basis.departure?.revision!==a.departure_revision||basis.departure?.receiptHash!==a.departure_receipt_hash))continue;
   const {revision,controlRevision,...old}=basis.actor,data={...old,sceneId:source.scene,status:'active'};
   const check=()=>{
    current(source);
    if(hash(store.metadata(c,row.id))!==hash(row)||!validate(row)||hash(store.metadata(c,identity.id))!==hash(identity)||hash(targetStore.readers.readScene(c,basis.from.id))!==hash(basis.from)||hash(targetStore.readers.readScene(c,source.scene))!==hash(basis.to)||hash(readNpcArrivalStatus(c,row.subjectRef))!==hash(basis.mechanical)||basis.guard&&hash(placementGuard(c,row.subjectRef,basis.to))!==hash(basis.guard)||basis.departure&&hash(departureOrigin(c,basis.actor,a.departure_ref))!==hash(basis.departure))throw Error('NPC arrival source or state changed');
    const actor=targetStore.readers.readActor(c,row.subjectRef),next={...data,revision:String(Number(revision)+1),controlRevision:String(Number(revision)+1)};
    if(hash(actor)!==hash(basis.actor)&&hash(actor)!==hash(next))throw Error('NPC arrival actor changed');
   };
   receipts.push(targetStore.commitSnapshot({campaignId:c,principal:source.principal,sourceRef:ref,records:[{kind:'actor',expectedRevision:Number(revision),data}]},{check}));
  }
  return receipts;
 }
 function registerSceneNpcs(source,sceneStore){
  current(source);const frame=scope(source,null);
  const rows=frame.world.filter(r=>r.kind==='identity'&&r.status==='active'&&r.persistence==='provisional'&&r.attributes.type==='npc'&&r.attributes.parent_ref===source.scene);
  if(rows.length>32)throw new Error('Provisional scene NPC roster requires curation');
  const receipts=[...projectSceneDepartures(source,sceneStore),...projectSceneArrivals(source,sceneStore)];
  for(const row of rows){
   const data={id:row.subjectRef,campaignId:source.campaign,sceneId:source.scene,kind:'npc',status:'active',controllerUserId:null,name:row.attributes.name,worldIdentityRef:row.id};
   const existing=sceneStore.readers.readActor(source.campaign,row.subjectRef);
   if(existing){
    if(existing.worldIdentityRef!==row.id||existing.name!==data.name||existing.kind!=='npc')throw new Error('Provisional NPC identity conflicts with registered actor');
    continue; // Never reopen or reclaim a closed/proxied actor.
   }
   const check=()=>{
    current(source);if(hash(store.metadata(source.campaign,row.id))!==hash(row)||!validate(row))throw new Error('Provisional world identity changed');
    const latest=scope(source,null);
    if(row.attributes.authored_source&&readScope.authoredCollision?.(source,authoredEntry(source,row.subjectRef))!==false||latest.native.entities.some(e=>(e.id===data.id||identityLabelsCollide(e,row.attributes))&&!ownAuthoredReservation(e,row)&&!(e.id===data.id&&e.worldIdentityRef===row.id&&e.name===data.name)))throw new Error('Provisional NPC conflicts with current identity reservation');
   };
   const reservation=frame.native.entities.find(e=>(e.id===data.id||identityLabelsCollide(e,row.attributes))&&!ownAuthoredReservation(e,row));
   if(reservation)throw new Error('Provisional NPC conflicts with current identity reservation');
   receipts.push(sceneStore.commitSnapshot({campaignId:source.campaign,principal:source.principal,sourceRef:'world-npc-registration:'+hash([source.campaign,row.id,row.revision]),records:[{kind:'actor',expectedRevision:null,data}]},{check}));
  }
  return receipts;
 }
 return Object.freeze({propose,inspect,page,snapshot,validate,registerSceneNpcs,knownOrigin:(row,actorId)=>row?.status==='active'&&(row.kind==='goal'&&row.attributes?.actor_owned===true||row.kind==='observation'&&row.attributes?.actor_observed===true)&&row.subjectRef===actorId&&JSON.stringify(row.knownBy)===JSON.stringify([actorId])&&validate(row)});
}
