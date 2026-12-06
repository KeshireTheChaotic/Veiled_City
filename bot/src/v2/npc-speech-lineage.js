import {readDeliveredNarrative} from './publication-memory.js';
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),textHash=v=>createHash('sha256').update(v).digest('hex');
const independent=a=>a?.kind==='npc'&&a.status==='active'&&a.controllerUserId===null&&a.controlRole==null&&a.delegationRef==null&&a.proxyAuthorized!==true;
/** A delivered quote is evidence that this NPC said it, not that it is true.
 * Explicit authored passages are verified byte-for-byte after delivery; prose is never classified by grammar.
 * Only verified perception can establish hearing.
 */
export function createNpcSpeechLineage({turnStore,store,sceneStore,sourceRegistry,characterRepository,sourceAuthority,readClock=()=>0}){
 if(typeof turnStore?.inspectNative!=='function'||['propose','proposal','append','npcSpeechIntents'].some(k=>typeof store?.[k]!=='function')||typeof sceneStore?.sceneNpcRefs!=='function'||typeof sourceRegistry?.get!=='function'||typeof characterRepository?.getCharacter!=='function'||typeof sourceAuthority?.revalidate!=='function'||typeof readClock!=='function')throw new TypeError('Native delivered NPC speech sources required');
 const delivered=(campaign,source)=>readDeliveredNarrative(turnStore,campaign,source);
 // Exact bytes bind explicitly authored speech to the delivered narrative, not grammar.
 function deliveredOffset(text,rendered,quote){if(typeof rendered!=='string'||!rendered.trim()||rendered.length>10000||typeof quote!=='string'||!quote.trim())return -1;const q=rendered.indexOf(quote),at=text.indexOf(rendered);if(q<0||rendered.indexOf(quote,q+1)!==-1||at<0||text.indexOf(rendered,at+1)!==-1)return -1;return at;}
 function perceptionListeners(campaign,scene,speaker,actors){
  const voice=sceneStore.readers.readPerception(campaign,speaker.id);if(!voice||voice.actorRevision!==speaker.controlRevision||voice.sceneId!==scene||voice.presence!=='present'||voice.canSpeak!==true)return [];
  return actors.filter(a=>a.id!==speaker.id).flatMap(a=>{const frame=sceneStore.readers.readPerception(campaign,a.id);return frame&&frame.actorRevision===a.controlRevision&&frame.sceneId===scene&&frame.presence==='present'&&frame.canHear===true&&frame.auditoryZone===voice.auditoryZone?[{actor:structuredClone(a),frame,voice}]:[];});
 }
 function validListener(event,proof){
  const {actor,frame,voice}=proof;return independent(actor)&&actor.campaignId===event.campaignId&&actor.sceneId===event.sceneId&&frame.id===actor.id&&frame.actorRevision===actor.controlRevision&&frame.presence==='present'&&frame.canHear===true&&voice.id===event.speaker.id&&voice.actorRevision===event.speaker.controlRevision&&voice.presence==='present'&&voice.canSpeak===true&&frame.auditoryZone===voice.auditoryZone&&[frame,voice].every(f=>f.campaignId===event.campaignId&&f.sceneId===event.sceneId&&sceneStore.history(event.campaignId,'perception',f.id).some(h=>hash(h.record)===hash(f)));
 }
 function intentRef(campaign,source,revision,speaker,quote){return 'npc-speech-intent:'+hash([campaign,source,revision,speaker,quote]);}
 function propose(source,input){
  const actor=sceneStore.readers.readActor(source.campaign,input.subject_ref);if(!actor||actor.kind!=='npc')return null;
  if(!sourceAuthority.revalidate(source)||!independent(actor)||actor.campaignId!==source.campaign||actor.sceneId!==source.scene||typeof input.claim!=='string'||!input.claim.trim()||input.claim.length>8000)return {status:'blocked',code:'independent_npc_speech_authority_required'};
  const rendered=input.speech?.rendered;
  if(!input.speech||Object.keys(input.speech).join(',')!=='rendered'||deliveredOffset(rendered??'',rendered,input.claim)<0)return {status:'blocked',code:'explicit_rendered_npc_speech_required'};
  const event={id:intentRef(source.campaign,source.id,source.revision,actor.id,input.claim),kind:'native_npc_speech_intent',campaignId:source.campaign,sourceRef:source.id,sourceRevision:source.revision,speaker:structuredClone(actor),quote:input.claim,rendered,recipientIds:[...source.recipients],status:'proposed',objectiveTruth:false,effectsCommitted:false};
  store.propose(event,{check(){if(!sourceAuthority.revalidate(source)||hash(sceneStore.readers.readActor(source.campaign,actor.id))!==hash(actor))throw new Error('NPC speech authorship changed');}});return {status:'proposed',proposal_ref:event.id,publication_required:true,effects_committed:false};
 }
 // A recovered publication (listeners:false) records the delivered speech but
 // never infers who heard it: perception at delivery time was not recorded.
 function capture(campaign,source,{listeners:withListeners=true}={}){
  const proof=delivered(campaign,source),scene=sceneStore.readers.readScene(campaign,proof.audience.scene),actors=sceneStore.sceneNpcRefs(campaign,scene?.id).map(ref=>sceneStore.readers.readActor(campaign,ref)).filter(independent),saved=sourceRegistry.get(source),refs=[];
  if(!scene||!saved?.event||saved.event.campaignId!==campaign)throw new Error('Native historical speaker scope required');
  const blocked=new Set((scene.participants??[]).flatMap(p=>{const a=sceneStore.readers.readActor(campaign,p.actorId);if(independent(a))return [];return [a?.name,a?.kind==='pc'?characterRepository.getCharacter(a.id)?.name:null].filter(n=>typeof n==='string').map(n=>n.trim().toLowerCase());}));
  const names=new Map();for(const a of actors){if(typeof a.name!=='string'||!a.name.trim())continue;const name=a.name.trim();names.set(name,names.has(name)||blocked.has(name.toLowerCase())?null:a);}
  for(const intent of store.npcSpeechIntents(campaign,source).sort((a,b)=>deliveredOffset(proof.text,a.rendered,a.quote)-deliveredOffset(proof.text,b.rendered,b.quote))){
   const actor=names.get(intent.speaker?.name?.trim()),quote=intent.quote,offset=deliveredOffset(proof.text,intent.rendered,quote);
   if(!actor||actor.id!==intent.speaker.id||offset<0||intent.sourceRevision!==proof.revision||hash(intent.speaker)!==hash(actor)||JSON.stringify(intent.recipientIds)!==JSON.stringify(proof.audience.recipients))continue;
   const ref='npc-speech:'+hash([campaign,source,proof.revision,offset,actor.id,quote]),event={id:ref,kind:'native_npc_speech',intentRef:intent.id,intentHash:hash(intent),campaignId:campaign,sourceRef:source,sourceRevision:proof.revision,sceneId:scene.id,fictionalTick:readClock(campaign),speaker:structuredClone(actor),quote,offset,rendered:intent.rendered,recipientIds:[...proof.audience.recipients],viewActorIds:proof.delivery.mode==='private'?[saved.event.actorId]:null,receiptHash:proof.receiptHash,epistemic:'attributed_testimony',listeners:withListeners?perceptionListeners(campaign,scene.id,actor,actors):[],...(withListeners?{}:{recovered:true}),effectAuthority:false,canonAuthority:false};
   const check=()=>{if(hash(delivered(campaign,source))!==hash(proof)||hash(sceneStore.readers.readActor(campaign,actor.id))!==hash(actor))throw new Error('NPC speech source changed');};
   store.propose(event,{check});persistSpeech(event,check);refs.push(ref);

  }
  return refs;
 }
 function speechMetadata(event){return {status:'active',kind:'testimony',scope:'campaign',visibility:'recipients',disclosure:'observed',recipientIds:[...event.recipientIds],knownBy:[event.speaker.id],sourceRefs:[],...(event.viewActorIds?{viewActorIds:event.viewActorIds}:{}),origin:{kind:'native_npc_speech',eventRef:event.id}};}
 function persistSpeech(event,check){
  const campaign=event.campaignId,ref=event.id,quote=event.quote;
  const spoken=store.append({campaignId:campaign,id:ref,expectedRevision:null,evidenceRef:ref,metadata:speechMetadata(event),body:quote},{check});
  for(const proof of event.listeners){if(!validListener(event,proof))throw new Error('Native listener evidence changed');const heardRef='npc-heard:'+hash([event.id,proof.actor.id]),hearing={id:heardRef,kind:'native_npc_hearing',campaignId:campaign,speechRef:event.id,speechRevision:spoken.revision,listener:proof.actor.id,fictionalTick:event.fictionalTick,speechHash:hash(event),epistemic:'heard_testimony',truthAuthority:false};store.propose(hearing,{check});store.append({campaignId:campaign,id:heardRef,expectedRevision:null,evidenceRef:heardRef,metadata:{status:'active',kind:'testimony',scope:'campaign',visibility:'gm',disclosure:'private',recipientIds:[],knownBy:[proof.actor.id],sourceRefs:[],origin:{kind:'native_npc_hearing',eventRef:heardRef}},body:quote},{check});}
 }
 // Reconcile only the already recorded event. Do not classify prose, create
 // a missing speech event, resnapshot perception, or schedule another plan.
 function recoverRecorded(campaign,source){
  const proof=delivered(campaign,source),refs=store.npcSpeechEventRefs(campaign,source);
  for(const ref of refs){
   const event=store.proposal(campaign,ref);
   const check=()=>{
    const intent=event&&store.proposal(campaign,event.intentRef);
    if(!event||event.id!==ref||event.campaignId!==campaign||event.sourceRef!==source||event.sourceRevision!==proof.revision||event.receiptHash!==proof.receiptHash||event.id!=='npc-speech:'+hash([campaign,source,proof.revision,event.offset,event.speaker?.id,event.quote])||event.effectAuthority!==false||event.canonAuthority!==false||!Number.isSafeInteger(event.fictionalTick)||event.fictionalTick<0||intent?.quote!==event.quote||intent.rendered!==event.rendered||typeof event.rendered!=='string'||!sceneStore.history(campaign,'actor',event.speaker.id).some(h=>hash(h.record)===hash(event.speaker))||hash(delivered(campaign,source))!==hash(proof)||hash(store.proposal(campaign,ref))!==hash(event)||!eventFor({...speechMetadata(event),id:ref,campaignId:campaign,contentHash:textHash(event.quote)}))throw Error('Exact recorded NPC speech required for recovery');
   };
   check();persistSpeech(event,check);check();
  }
  return refs;
 }
 function eventFor(row){try{const o=row.origin;if(!o||Object.keys(o).sort().join(',')!=='eventRef,kind'||o.kind!=='native_npc_speech')return null;const e=store.proposal(row.campaignId,o.eventRef),p=e&&delivered(row.campaignId,e.sourceRef);const intent=e&&store.proposal(row.campaignId,e.intentRef);if(!e||intent?.kind!=='native_npc_speech_intent'||hash(intent)!==e.intentHash||intent.id!==intentRef(row.campaignId,e.sourceRef,e.sourceRevision,e.speaker.id,e.quote)||hash(intent.speaker)!==hash(e.speaker)||e.kind!=='native_npc_speech'||e.campaignId!==row.campaignId||e.speaker?.campaignId!==row.campaignId||e.id!==row.id||JSON.stringify(e.viewActorIds)!==JSON.stringify(p.delivery.mode==='private'?[sourceRegistry.get(e.sourceRef)?.event?.actorId]:null)||!independent(e.speaker)||e.epistemic!=='attributed_testimony'||!Array.isArray(e.listeners)||e.listeners.some(p=>!validListener(e,p))||!(intent.rendered===undefined?Number.isSafeInteger(e.offset)&&e.offset>=0&&p.text.slice(e.offset).split('\n\n')[0].includes(e.quote):e.rendered===intent.rendered&&deliveredOffset(p.text,e.rendered,e.quote)===e.offset)||JSON.stringify(e.recipientIds)!==JSON.stringify(p.audience.recipients)||e.sceneId!==p.audience.scene||e.receiptHash!==p.receiptHash||e.sourceRevision!==p.revision||row.kind!=='testimony'||row.scope!=='campaign'||row.visibility!=='recipients'||row.disclosure!=='observed'||row.contentHash!==textHash(e.quote)||JSON.stringify(row.knownBy)!==JSON.stringify([e.speaker.id])||JSON.stringify(row.recipientIds)!==JSON.stringify(e.recipientIds)||row.sourceRefs?.length!==0||JSON.stringify(row.viewActorIds??null)!==JSON.stringify(e.viewActorIds))return null;return e;}catch{return null;}}
 function heardEvent(row){try{if(row.origin?.kind!=='native_npc_hearing'||Object.keys(row.origin).sort().join(',')!=='eventRef,kind')return null;const hearing=store.proposal(row.campaignId,row.origin.eventRef),speech=hearing&&eventFor(store.metadataVersion(row.campaignId,hearing.speechRef,hearing.speechRevision));if(!speech||hearing.id!==row.id||hearing.kind!=='native_npc_hearing'||hearing.speechHash!==hash(speech)||hearing.epistemic!=='heard_testimony'||hearing.truthAuthority!==false||!speech.listeners.some(p=>p.actor.id===hearing.listener&&validListener(speech,p))||row.kind!=='testimony'||row.scope!=='campaign'||row.visibility!=='gm'||row.disclosure!=='private'||row.recipientIds.length!==0||JSON.stringify(row.knownBy)!==JSON.stringify([hearing.listener])||row.sourceRefs.length!==0||row.contentHash!==textHash(speech.quote))return null;return {speech,hearing};}catch{return null;}}
 function validate(row){return eventFor(row)!==null||heardEvent(row)!==null;}
 function entitled(row,source){const e=eventFor(row);return !!e&&source.campaign===row.campaignId&&source.recipients.every(id=>e.recipientIds.includes(id))&&(!e.viewActorIds||source.actors.some(id=>e.viewActorIds.includes(id)));}
 function describe(row,source){if(!entitled(row,source))throw new Error('Entitled historical NPC speech required');const e=eventFor(row);return {kind:'npc_statement',speaker_ref:e.speaker.id};}
 function knownOrigin(row,actorId){const e=eventFor(row),heard=heardEvent(row);return !!e&&e.speaker.id===actorId||!!heard&&heard.hearing.listener===actorId;}
 function describeKnown(row,actorId){if(!knownOrigin(row,actorId))throw new Error('Known native utterance required');return {kind:'npc_statement',speaker_ref:(eventFor(row)??heardEvent(row).speech).speaker.id};}
 // A new decision opportunity needs a verified delivered quote and a real
 // native hearing record. Co-presence and text in a player message do not qualify.
 function readHearingOpportunities(campaign,sceneId,source,refs){
  if(!Array.isArray(refs)||refs.length>256||new Set(refs).size!==refs.length||refs.some(r=>typeof r!=='string'||!r.startsWith('npc-speech:')))throw new Error('Native delivered speech references required');
  const proof=delivered(campaign,source),current=sourceAuthority.inspectReference(source,proof.revision);
  if(current.campaign!==campaign||current.scene!==sceneId||proof.audience.scene!==sceneId)throw new Error('Current delivered speech scene required');
  const opportunities=[];
  for(const ref of refs){
   const row=store.metadata(campaign,ref),event=row&&eventFor(row);
   if(row?.status!=='active'||!event||event.sourceRef!==source||event.sceneId!==sceneId)throw new Error('Verified native delivered speech required');
   for(const {actor} of event.listeners){
    const heardRef='npc-heard:'+hash([event.id,actor.id]),heard=store.metadata(campaign,heardRef),origin=heard&&heardEvent(heard);
    if(heard?.status==='active'&&origin?.hearing.listener===actor.id&&origin.speech.id===ref)opportunities.push({actorId:actor.id,ref:heardRef});
   }
  }
  if(!sourceAuthority.revalidate(current))throw new Error('Delivered speech opportunity changed');
  return opportunities.sort((a,b)=>a.actorId.localeCompare(b.actorId)||a.ref.localeCompare(b.ref));
 }
 return Object.freeze({propose,capture,recoverRecorded,validate,entitled,describe,knownOrigin,describeKnown,readHearingOpportunities});
}
