// Veiled City MODERN_EQUIPMENT.md, Mnemonic Gum; Audience-First sections 1,3.
// SRD pp. 51-52, 82 (Gossip Flower): preserve actual speech, not inferred hearing.
// A party delivery is not itself evidence that every character heard it.
import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from './publication-memory.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function createNativeRetainedConversation({actionStore,turnStore,registry,sourceAuthority,sceneStore,canonical,provider,inferenceDeadlineMs,onError}){
 return async function consider(c,ref,signal,refreshSource=null){
  if(!actionStore.readRetainedConversations||!provider||!turnStore)return;
  const saved=turnStore.inspectNative(c,ref),event=registry.get(ref)?.event;
  if(saved?.status!=='published'||saved.data.authorization?.kind!=='narrative'||!event?.actorId)return;
  const proof=readDeliveredNarrative(turnStore,c,ref),source=sourceAuthority.inspectReference(ref,proof.revision),control=sourceAuthority.inspectControl(source);
  if(control.role!=='owner'||control.kind!=='pc')return;
  const readers=sceneStore?.readers,scene=readers?.readScene(c,source.scene);
  const listeners=[{actorId:event.actorId,ownerUserId:event.userId,peer:false}];
  if(proof.delivery.mode==='party'&&scene?.status==='active')for(const p of scene.participants){
   if(p.actorId===event.actorId||!proof.audience.recipients.includes(p.userId)||!['present','late','guest'].includes(p.presence))continue;
   const a=readers.readActor(c,p.actorId),frame=readers.readPerception(c,p.actorId);
   if(a?.kind!=='pc'||a.status!=='active'||a.controlRole!=='owner'||a.ownerUserId!==p.userId||a.controllerUserId!==p.userId||a.sceneId!==source.scene||frame&&frame.actorRevision===a.controlRevision&&frame.sceneId===source.scene&&(frame.presence!=='present'||frame.canHear!==true))continue;
   listeners.push({actorId:a.id,ownerUserId:a.ownerUserId,peer:true});
  }
  const check=()=>{signal?.throwIfAborted();if(!sourceAuthority.revalidate(source)||hash(readDeliveredNarrative(turnStore,c,ref))!==hash(proof)||!turnStore.isLatestTurn(c,ref,source.scene)||scene&&hash(readers.readScene(c,source.scene))!==hash(scene))throw Error('Current delivered conversation changed');};
  const o={check,sourceAuthority,narrativeStore:turnStore,readActor:readers?.readActor,readScene:readers?.readScene,readPerception:readers?.readPerception};
  for(const listener of listeners){
   const active=actionStore.readRetainedConversations(c,listener.actorId,listener.ownerUserId,turnStore).filter(v=>['pending','capturing'].includes(v.status));
   if(!active.length)continue;
   const groups=new Map();
   for(const v of active){const k=hash([v.status,v.transcript]);const g=groups.get(k)??[];g.push(v);groups.set(k,g);}
   for(const group of groups.values()){
    try{
     check();const deadline=AbortSignal.timeout(inferenceDeadlineMs),combined=signal?AbortSignal.any([signal,deadline]):deadline;
     const result=await provider.generate({instructions:'Independently adjudicate whether the specified listener actually hears the next short conversation in the CURRENT delivered narration. Return only JSON {decision:"none"|"continue"|"complete",excerpts:array of {origin:"player"|"delivered",text:exact spoken words},hearing:null or exact unique excerpt}. None means no qualifying conversation is evidenced. Continue means it begins or continues; complete means it ends. Copy actual spoken words verbatim, using unique contiguous excerpts in their original order. Origin delivered means exact text from deliveredNarration; origin player means exact in-character spoken words from playerDeclaration that this listener actually hears, not a declaration of action, OOC, or private thought. Player speech precedes the delivered reply; never repeat it when the GM merely quotes the same words. For a peer require that the delivered narrative explicitly establishes hearing the player speech too. Never treat a player message as automatic in-world speech or hearing. For an ongoing conversation with no new words return continue with [] or complete with [] if it ended. Never paraphrase or infer omitted speech. Do not preserve OOC, private thoughts, hypothetical speech, mere narration or another character’s unheard conversation. For a peer listener, require an exact passage explicitly establishing that listener actually hears this conversation (or its explicitly observed end); no shared channel, co-presence, generic second person or inference. Set hearing to that exact passage, otherwise return none. For the addressed owner set hearing:null. Do not introduce a duration or word-count rule.',context:{purpose:'native_conversation_retention',visibility:'gm_private',deliveredNarration:proof.text,playerDeclaration:source.text,listener:{actorId:listener.actorId,name:canonical?.readActorName(c,listener.actorId)??null,peer:listener.peer},previousWords:group[0].transcript,captureInProgress:group[0].status==='capturing'},signal:combined,thinking:false});
     combined.throwIfAborted();await refreshSource?.({signal:combined});check();const d=JSON.parse(result.text),keys=Object.keys(d??{}).sort().join(',');
     if(result.toolCalls?.length||!d||!['decision,excerpts','decision,excerpts,hearing'].includes(keys)||!['none','continue','complete'].includes(d.decision)||!Array.isArray(d.excerpts)||d.decision==='none'&&d.excerpts.length||!listener.peer&&d.decision==='none'&&group[0].status==='capturing'||listener.peer&&d.decision!=='none'&&typeof d.hearing!=='string')throw Error('Exact conversation retention decision required');
     if(d.decision!=='none')actionStore.recordRetainedConversation(source,{decision:d.decision,excerpts:d.excerpts},o,group.map(v=>v.ref),listener.peer?{...listener,hearing:d.hearing}:null);
    }catch(error){
     signal?.throwIfAborted();
     // An uncertain addressed-owner capture is not silently replaced. Peer
     // hearing cannot be presumed even when independent adjudication fails.
     if(!listener.peer)actionStore.recordRetainedConversation(source,{decision:'blocked',excerpts:[]},o,group.map(v=>v.ref));
     try{onError?.(error,{stage:'native_conversation_retention',campaignId:c});}catch{}
    }
   }
  }
 };
}
