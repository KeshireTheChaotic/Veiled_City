// Veiled City MODERN_EQUIPMENT.md, field gear; SRD pp. 48,52.
// An independent GM identifies an actual crossing in published fiction.
// Range or a player declaration alone is not evidence of crossing a doorway.
import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from './publication-memory.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function createNativeEnvironmentalEquipment({actionStore,turnStore,sourceAuthority,sceneStore,canonical,provider,inferenceDeadlineMs,onError}){
 return async function consider(c,ref,signal,refreshSource=null){
  if(!actionStore.readEnvironmentalEquipmentCandidates||!provider||!turnStore)return;
  const saved=turnStore.inspectNative(c,ref);
  if(saved?.status!=='published'||saved.data.authorization?.kind!=='narrative')return;
  const proof=readDeliveredNarrative(turnStore,c,ref),source=sourceAuthority.inspectReference(ref,proof.revision);
  const scene=sceneStore.readers.readScene(c,source.scene);
  if(scene?.status!=='active')return;
  const candidates=actionStore.readEnvironmentalEquipmentCandidates(c,source.scene,turnStore,proof.text);
  const control=sourceAuthority.inspectControl(source);
  const applications=control.kind==='pc'&&control.role==='owner'?(actionStore.readFieldApplicationCandidates?.(c,control.actorId,source.principal,source.scene,turnStore,scene.authorityRevision??scene.revision,proof.text)??[]):[];
  if(!candidates.length&&!applications.length)return;
  const roster=[...new Set([...scene.participants.filter(p=>p.presence!=='absent').map(p=>p.actorId),...sceneStore.sceneNpcRefs(c,source.scene)])].map(id=>sceneStore.readers.readActor(c,id)).filter(a=>a?.status==='active'&&a.sceneId===source.scene).map(a=>({id:a.id,kind:a.kind,name:canonical.readActorName(c,a.id)}));
  const check=()=>{signal?.throwIfAborted();if(!sourceAuthority.revalidate(source)||!turnStore.isLatestTurn(c,ref,source.scene)||hash(readDeliveredNarrative(turnStore,c,ref))!==hash(proof)||hash(sceneStore.readers.readScene(c,source.scene))!==hash(scene))throw Error('Current environmental adjudication changed');};
  const o={check,sourceAuthority,narrativeStore:turnStore,readActor:sceneStore.readers.readActor,readActorSnapshot:canonical.readActorSnapshot,readScene:sceneStore.readers.readScene};
  try{
   check();
   const deadline=AbortSignal.timeout(inferenceDeadlineMs),combined=signal?AbortSignal.any([signal,deadline]):deadline;
   const result=await provider.generate({instructions:'Independently adjudicate environmental equipment from CURRENT delivered GM fiction only. Return JSON {events:[]} or events with exact keys {kind:"place",useRef,anchor,excerpt}, {kind:"cross",useRef,placementRef,targetActorId,excerpt} or {kind:"remove",useRef,placementRef,excerpt}. Anchor is an exact distinctive doorway phrase in the placement excerpt. For a crossing/removal after placement use its exact placementRef. For a new placement followed by crossing/removal in the same turn use the value "new"; native code binds the committed placement. Cross-scene use requires explicit evidence that this is the same previously warded doorway, including the exact anchor. Removal requires actual removal/destruction, not assumed expiry. Each candidate is already a committed owner deployment receipt, NOT a proposed item use. A narrated physical attachment of that confirmed strip to a specific doorway establishes placement even if phrased passively (e.g. the strip adheres to the doorway). Emit place before cross when both occur in that order in the same passage. A bare inventory confirmation, intent, or hypothetical placement is insufficient. Crossing requires the first ACTUAL crossing of that SAME doorway by a hostile supernatural creature while the strip is applied. Do not infer hostility, supernatural nature, doorway identity, crossing, or PC action from names, range, player assertion, co-presence or hypothetical prose. Only use registered actor IDs and candidate refs. Exact unique verbatim delivered excerpt per event. Events must occur in delivered order. Do not add conditions or alter fiction; native engine applies the printed result. Return no event if evidence is insufficient. For fieldApplications, optionally return a second array applications with {useRef,subject,state,excerpt}. Subject is the exact identifying phrase in the delivered passage (reuse the existing subject verbatim when updating); state observed records only an actual printed application/result and ended only an explicitly established end. For a new application, verify the confirmed owner use, actual target and all printed prerequisites; the declaration is not proof. Do not infer a hidden fact, item activation, elapsed fictional time, extra numerical modifier or ghost consent. Use the printed task and captured fictionalDuration if supplied. Rest expiry is handled by the native ledger. For a timed effect record ended only when established fictional time or the printed ending event has actually occurred; never infer expiry from message count or wall-clock time. A permanent or instantaneous effect is recorded as history, not an invented state patch. Record negative observations only when the delivered fiction establishes them. Historical applications do not establish current effects. Only record one event per use per turn. Copy an exact unique excerpt including subject. For a later scene establish the actual same object or area before recording; do not equate generic names. Omit uncertain applications. Return {events:[],applications:[]} if none.',context:{purpose:'native_environmental_equipment',visibility:'gm_private',deliveredNarration:proof.text,sceneId:source.scene,candidates,fieldApplications:applications,roster},signal:combined,thinking:false});
   combined.throwIfAborted();await refreshSource?.({signal:combined});check();const d=JSON.parse(result.text);
   if(result.toolCalls?.length||!d||!['events','applications,events'].includes(Object.keys(d).sort().join(','))||!Array.isArray(d.events)||d.events.length>2*candidates.length||d.applications!==undefined&&(!Array.isArray(d.applications)||d.applications.length>applications.length))throw Error('Exact environmental event decision required');
   let previous=-1;const seen=new Set(),placed=new Map();
   for(const e of d.events){
    const offset=proof.text.indexOf(e.excerpt),k=JSON.stringify([e.useRef,e.kind]);
    if(!candidates.some(v=>v.ref===e.useRef)||seen.has(k)||offset<0||offset<previous||e.kind==='cross'&&!roster.some(a=>a.id===e.targetActorId))throw Error('Exact ordered environmental event required');
    seen.add(k);previous=offset;
    const decision=e.placementRef==='new'?{...e,placementRef:placed.get(e.useRef)}:e;
    const receipt=actionStore.recordEnvironmentalEquipment(source,decision,o);
    if(e.kind==='place')placed.set(e.useRef,receipt.id);
   }
   const applicationRefs=new Set();
   for(const a of d.applications??[]){if(!applications.some(v=>v.ref===a.useRef)||applicationRefs.has(a.useRef))throw Error('Exact field application candidate required');applicationRefs.add(a.useRef);actionStore.recordFieldApplication(source,a,o);}
  }catch(error){try{onError?.(error,{stage:'native_environmental_equipment',campaignId:c,sceneId:source.scene});}catch{}}
 };
}
