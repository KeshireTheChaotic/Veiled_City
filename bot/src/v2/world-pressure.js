// Veiled City GM_PRIVATE/FACTIONS/FACTION_DOSSIERS.md: pressure tracks
// advance only when fiction, elapsed time, player action or Fear justifies it.
// AI_GM_CONSTITUTION.md (Session-end save protocol, Evidence and aftermath).
// SRD 2.0 p. 190: faction objective countdowns are distinct; do not turn
// delivered turns into in-game weeks or treat pressure stages as objectives.
// Existing nativeResourcePlan and the versioned knowledge store are reused.
import {createHash} from 'node:crypto';
import {nativeResourcePlan} from './rules/native-resource-plan.js';
import {readDeliveredNarrative} from './publication-memory.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const textHash=v=>createHash('sha256').update(v).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const refFor=(c,key)=>'world-pressure:'+hash([c,key]);
const evidenceFor=(c,key,source)=>'world-pressure-event:'+hash([c,key,source]);
export function createWorldPressure({store,sourceAuthority,turnStore,readTracks,readCompletedCycles=null,readFearCauses=null}){
 if(typeof readTracks!=='function'||!turnStore||!store||!sourceAuthority)throw TypeError('Native pressure authority dependencies required');
 function gm(source){
  if(!sourceAuthority.revalidate(source)||sourceAuthority.inspectControl(source).kind!=='world'||source.actors.length!==0||source.recipients.length!==1||source.recipients[0]!==source.principal)throw Error('Independent private GM pressure authority required');
 }
 function catalog(c){
  const rows=readTracks(c);
  if(!Array.isArray(rows)||rows.length>256||new Set(rows.map(r=>r.key)).size!==rows.length||rows.some(r=>!id(r.key)||!id(r.name)||!Array.isArray(r.stages)||r.stages.length<2||r.stages.length>64||r.stages.some(s=>typeof s!=='string'||!s.trim())||!Number.isSafeInteger(r.initial)||r.initial<0||r.initial>=r.stages.length||!/^[a-f0-9]{64}$/.test(r.sourceHash)))throw Error('Complete source-backed pressure catalog required');
  return rows;
 }
 // Veiled City FACTION_DOSSIERS.md and AI_DM_COMPENDIUM.md: elapsed
 // fictional downtime may justify an offscreen pressure stage. It does
 // not mandate one. Reuse the committed downtime-cycle reader and the
 // existing GM-private authoring pass; never infer elapsed weeks.
 // SRD pp. 48-49, 86-87 and FACTION_DOSSIERS.md: a committed Fear
 // consequence may also justify pressure, never automatically spend Fear again.
 const cycleKey=(c,id)=>'world-pressure-cycle:'+hash([c,id]);
 function cycles(c){
  const rows=[...(readCompletedCycles?.(c)??[]),...(readFearCauses?.(c)??[])];
  if(!Array.isArray(rows)||rows.length>4096||new Set(rows.map(v=>v.id)).size!==rows.length||rows.some(v=>v.campaignId!==c||!id(v.id)||!id(v.sceneId)||!(v.kind==='downtime'&&['short','long'].includes(v.result)||['fear','fear_attack'].includes(v.kind)&&v.consequence&&typeof v.consequence.kind==='string')||!/^[a-f0-9]{64}$/.test(v.receiptHash)))throw Error('Exact completed downtime pressure source required');
  return rows;
 }
 function availableCycle(c){
  const all=cycles(c),cycle=['downtime','fear','fear_attack'].map(kind=>all.filter(v=>v.kind===kind).at(-1)).find(v=>v&&!store.proposal(c,cycleKey(c,v.id)));
  if(!cycle||store.proposal(c,cycleKey(c,cycle.id))||!catalog(c).some(t=>{const row=state(c,t);return row.value<row.max;}))return null;
  return cycle;
 }
 function claimCycle(source,attemptRef,check){
  gm(source);const c=source.campaign,cycle=availableCycle(c);if(!cycle)return null;
  const ref=cycleKey(c,cycle.id),row={id:ref,campaignId:c,kind:'native_world_pressure_cycle',cycle,attemptRef,sceneId:source.scene,gmRef:source.id,gmRevision:source.revision,visibility:'gm',executionAuthority:false,publicationAuthority:false};
  if(!store.propose(row,{claim:true,check(){check();gm(source);if(hash(cycles(c).filter(v=>v.kind===cycle.kind).at(-1))!==hash(cycle))throw Error('Downtime pressure source changed');}}).created)return null;
  return cycle.kind==='downtime'?{id:ref,kind:'completed_downtime',rest:cycle.result}:{id:ref,kind:'committed_fear_consequence',consequence:cycle.consequence};
 }
 function cycleProof(c,origin){
  const r=store.proposal(c,origin.cycleRef),attempt=r&&store.proposal(c,r.attemptRef),author=sourceAuthority.inspectRecordedOrigin(origin.gmRef,origin.gmRevision);
  const cycle=cycles(c).find(v=>v.id===origin.cycleId);
  if(!r||!cycle||r.kind!=='native_world_pressure_cycle'||r.id!==cycleKey(c,cycle.id)||r.campaignId!==c||r.visibility!=='gm'||r.executionAuthority!==false||r.publicationAuthority!==false||hash(r.cycle)!==hash(cycle)||r.gmRef!==origin.gmRef||r.gmRevision!==origin.gmRevision||r.attemptRef!==origin.attemptRef||author.role!=='ai_gm'||author.actorIds.length!==0||author.campaignId!==c||author.sceneId!==r.sceneId||!attempt||!['native_world_authoring_attempt','native_world_turn_authoring_attempt'].includes(attempt.kind)||attempt.campaignId!==c||attempt.sceneId!==r.sceneId||attempt.sourceRef!==r.gmRef||attempt.sourceRevision!==r.gmRevision||attempt.status!=='claimed'||attempt.publicationAuthority!==false||attempt.effectsCommitted!==false)throw Error('Exact claimed downtime pressure opportunity required');
  return {cycle,sourceKey:r.id,receiptHash:cycle.receiptHash,quoteHash:hash(cycle)};
 }
 function opportunity(c,origin){
  if(origin.cycleRef)return cycleProof(c,origin);
  const attempt=store.proposal(c,origin.attemptRef),candidate=store.proposal(c,origin.candidateRef),proof=readDeliveredNarrative(turnStore,c,origin.narrativeRef);
  const author=sourceAuthority.inspectRecordedOrigin(origin.gmRef,origin.gmRevision);
  if(attempt?.kind!=='native_world_turn_authoring_attempt'||attempt.campaignId!==c||attempt.sceneId!==author.sceneId||attempt.sourceRef!==origin.gmRef||attempt.sourceRevision!==origin.gmRevision||attempt.narrativeRef!==origin.narrativeRef||attempt.narrativeRevision!==proof.revision||attempt.receiptHash!==proof.receiptHash||author.role!=='ai_gm'||author.actorIds.length!==0||author.campaignId!==c||proof.audience.scene!==attempt.sceneId||!attempt.candidateRefs.includes(origin.candidateRef)||candidate?.kind!=='observation'||candidate.campaignId!==c||candidate.authorship!=='model_proposal'||candidate.visibility!=='gm'||candidate.effectsCommitted!==false||candidate.sourceRef!==origin.narrativeRef||candidate.sourceRevision!==proof.revision||candidate.subjectRef!==null&&candidate.subjectRef!==origin.key||typeof candidate.claim!=='string'||!candidate.claim.trim()||candidate.claim.length>1000||proof.text.indexOf(candidate.claim)<0||proof.text.indexOf(candidate.claim)!==proof.text.lastIndexOf(candidate.claim))throw Error('Exact delivered pressure evidence required');
  return {candidate,proof,sourceKey:origin.narrativeRef,receiptHash:proof.receiptHash,quoteHash:textHash(candidate.claim)};
 }
 function state(c,track){
  const ref=refFor(c,track.key),rows=store.history(c,ref),sourceHash=hash(track),seenSources=new Set(),seenQuotes=new Set();
  let value=track.initial,revision=null;
  if(rows.length>track.stages.length-1-track.initial)throw Error('Pressure track history exceeds source capacity');
  for(const row of rows){
   const o=row.origin,proof=opportunity(c,o),next=nativeResourcePlan({current:value,max:track.stages.length-1},1).after;
   if(row.id!==ref||row.campaignId!==c||row.kind!=='clock'||row.status!=='active'||row.scope!=='campaign'||row.visibility!=='gm'||row.disclosure!=='private'||row.recipientIds.length||row.knownBy.length||row.sourceRefs.length||row.subjectRef!==track.key||row.previousRevision!==revision||row.revision!==String(Number(revision??0)+1)||o.kind!=='native_world_pressure'||o.key!==track.key||o.trackHash!==sourceHash||o.receiptHash!==proof.receiptHash||o.before!==value||o.after!==next||o.quoteHash!==proof.quoteHash||row.evidenceRef!==evidenceFor(c,track.key,proof.sourceKey)||row.contentHash!==textHash(row.body)||typeof row.body!=='string'||!row.body.trim()||row.publicationAuthority!==false||row.executionAuthority!==false||seenSources.has(proof.sourceKey)||seenQuotes.has(o.quoteHash))throw Error('Native pressure history requires reconciliation');
   seenSources.add(proof.sourceKey);seenQuotes.add(o.quoteHash);revision=row.revision;value=next;
  }
  const head=store.metadata(c,ref);
  if((head?.revision??null)!==revision||head&&head.evidenceRef!==rows.at(-1)?.evidenceRef)throw Error('Native pressure head requires reconciliation');
  return {key:track.key,ref,name:track.name,revision,value,max:track.stages.length-1,current_stage:track.stages[value],next_stage:track.stages[value+1]??null,last_justification:rows.at(-1)?.body??null,seenSources,seenQuotes};
 }
 function list(source){
  gm(source);return catalog(source.campaign).map(t=>{const {seenSources,seenQuotes,...row}=state(source.campaign,t);return row;});
 }
 function advance(source,input,{attemptRef,candidates=[],proof=null,cycle=null,check}){
  gm(source);check();
  const a=input?.record?.attributes;
  if(!exact(input,'claim,kind,record,source_ref,subject_ref')||input.source_ref!==source.id||input.kind!=='observation'||!id(input.subject_ref)||!exact(input.record,Object.hasOwn(input.record,'expected_revision')?'attributes,expected_revision,key':'attributes,key')||input.record.key!==input.subject_ref||!(exact(a,'candidate_ref,pressure_advance')&&id(a.candidate_ref)||exact(a,'cycle_ref,pressure_advance')&&id(a.cycle_ref))||a.pressure_advance!==true||typeof input.claim!=='string'||!input.claim.trim()||input.claim.length>2000)throw Error('Closed GM pressure advance required');
  const c=source.campaign,key=input.subject_ref,track=catalog(c).find(v=>v.key===key);
  if(!track)throw Error('Existing authored pressure track required');
  const initial=state(c,track),candidate=candidates.find(v=>v.id===a.candidate_ref);
  if((a.cycle_ref?cycle?.id!==a.cycle_ref:!candidate)||initial.revision!==(input.record.expected_revision??null)||initial.value===initial.max)throw Error('Current incomplete pressure revision required');
  const settled=a.cycle_ref?store.proposal(c,a.cycle_ref)?.cycle:null;
  if(a.cycle_ref&&!settled)throw Error('Current completed downtime opportunity required');
  const origin={kind:'native_world_pressure',key,trackHash:hash(track),attemptRef,...(settled?{cycleRef:a.cycle_ref,cycleId:settled.id,receiptHash:settled.receiptHash,quoteHash:hash(settled)}:{candidateRef:a.candidate_ref,narrativeRef:candidate.sourceRef,receiptHash:proof.receiptHash,quoteHash:textHash(candidate.claim)}),gmRef:source.id,gmRevision:source.revision,before:initial.value,after:nativeResourcePlan({current:initial.value,max:initial.max},1).after};
  const e=opportunity(c,origin);
  if((settled?hash(e.cycle)!==hash(cycles(c).filter(v=>v.kind===settled.kind).at(-1)):hash(e.candidate)!==hash(candidate)||hash(e.proof)!==hash(proof))||initial.seenSources.has(e.sourceKey)||initial.seenQuotes.has(origin.quoteHash))throw Error('Fresh delivered or elapsed fictional pressure evidence required');
  const signature=hash(input),metadata={kind:'clock',status:'active',scope:'campaign',sceneId:null,visibility:'gm',disclosure:'private',recipientIds:[],knownBy:[],sourceRefs:[],subjectRef:key,origin,publicationAuthority:false,executionAuthority:false};
  const evidenceRef=evidenceFor(c,key,e.sourceKey),checkCurrent=()=>{
   check();gm(source);
   const current=catalog(c).find(t=>t.key===key);
   if(!current||hash(current)!==origin.trackHash||hash(input)!==signature||hash(opportunity(c,origin))!==hash(e)||settled&&hash(cycles(c).filter(v=>v.kind===settled.kind).at(-1))!==hash(settled))throw Error('Pressure authority changed');
  };
  const row=store.append({campaignId:c,id:initial.ref,expectedRevision:initial.revision,evidenceRef,metadata,body:input.claim},{check:checkCurrent});
  return {status:'pressure_advanced',knowledge_ref:row.id,revision:row.revision,value:origin.after,max:initial.max,stage:track.stages[origin.after],visibility:'gm_private',effects_committed:true,publication_authority:false,execution_authority:false};
 }
 return Object.freeze({list,advance,availableCycle,claimCycle});
}
