import {createGmSourceAuthority} from './gm-source-authority.js';
import {KeyedSerialQueue} from '../kernel/serial-queue.js';
import {createHash} from 'node:crypto';import {createNpcPrivateContext} from './npc-private-context.js';import {createNpcDecisionPlanner} from './npc-decision-planner.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** Private thought only, on native openings or verified hearing. No timers,
 * player source, speech publication, fictional time, consequences or AI tools.
 */
export function createSceneOpeningDirector({sceneStore,sourceRegistry,store,provider,records=store,recallStore=null,readHearingOpportunities=null,readObservationOpportunities=null,allowedGuildIds=null,onError=()=>{},inferenceDeadlineMs=120000}){
 if(['sceneNpcRefs','history'].some(k=>typeof sceneStore?.[k]!=='function')||['readScene','readSession','readActor'].some(k=>typeof sceneStore?.readers?.[k]!=='function')||['claimNpcSceneOpportunity','npcKnownRefs','npcOpportunityCount','propose','metadata','readText','append'].some(k=>typeof store?.[k]!=='function')||typeof provider?.generate!=='function')throw new TypeError('Native scene Director dependencies required');
 if(!Number.isSafeInteger(inferenceDeadlineMs)||inferenceDeadlineMs<1||inferenceDeadlineMs>600000)throw new Error('Bounded Director inference deadline required');
 if(readHearingOpportunities!==null&&typeof readHearingOpportunities!=='function')throw new TypeError('Native hearing opportunity reader required');
 if(readObservationOpportunities!==null&&typeof readObservationOpportunities!=='function')throw new Error('Native observation opportunity reader required');
 // Veiled City AUDIENCE_FIRST_SPEC sections 1,3 and WEIGHTED_LORE_FRAMEWORK
 // sections 4,9: extend the existing perception-triggered Director cadence.
 // Hearing and witnessed events share one source claim and fairness budget.
 const perceived=(c,s,h)=>[...(h.refs.length?readHearingOpportunities(c,s,h.sourceRef,h.refs):[]),...(h.observations?.length?readObservationOpportunities(c,s,h.sourceRef,h.observations):[])].sort((a,b)=>a.actorId.localeCompare(b.actorId)||a.ref.localeCompare(b.ref));
 const pending=new Set(),controller=new AbortController(),queue=new KeyedSerialQueue();let closed=false;
 function openingFor(campaign,sceneId){
  if(closed||allowedGuildIds&&!allowedGuildIds.has(campaign))throw new Error('Director scene unavailable');
  const scene=sceneStore.readers.readScene(campaign,sceneId),session=scene&&sceneStore.readers.readSession(campaign,scene.sessionId),epoch=scene?.authorityRevision??scene?.revision,opening=scene&&sceneStore.history(campaign,'scene',sceneId).find(h=>h.record.revision===epoch);
  if(scene?.campaignId!==campaign||scene.status!=='active'||session?.status!=='active'||opening?.record.status!=='active'||!opening.sourceRef)throw new Error('Current committed native scene opening required');
  return {id:'director-source:'+hash([campaign,sceneId,epoch,opening.sourceRef]),revision:hash([scene,session,opening])};
 }
 const authority=createGmSourceAuthority({...sceneStore.readers,sourceRegistry}),context=createNpcPrivateContext({sourceAuthority:authority,records,readActor:sceneStore.readers.readActor});
 function consider(campaign,sceneId,{maxPlans=1,signal}={},hearing=null){
  const work=queue.enqueue(JSON.stringify([campaign,sceneId]),async()=>{if(!Number.isSafeInteger(maxPlans)||maxPlans<1||maxPlans>4)throw new Error('Bounded Director planning required');const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal;combined.throwIfAborted();const opening=openingFor(campaign,sceneId),results=[];let attempts=0;
   const heard=hearing?perceived(campaign,sceneId,hearing):null;
   const opportunity=hearing?{id:'director-hearing:'+hash([campaign,sceneId,hearing.sourceRef]),revision:hash([opening,heard])}:opening;
   const focusByActor=new Map();
   if(heard){
    for(const {actorId,ref} of heard){const refs=focusByActor.get(actorId)??[];refs.push(ref);focusByActor.set(actorId,refs);}
    if(!focusByActor.size||store.proposal(campaign,opportunity.id))return Object.freeze({status:'considered_private_opportunity',attempts:0,results:Object.freeze([]),effectsCommitted:false,publicationAuthority:false});
   }
   const opportunityCurrent=()=>openingFor(campaign,sceneId).id===opening.id&&(!hearing||hash(perceived(campaign,sceneId,hearing))===hash(heard));
   const actors=sceneStore.sceneNpcRefs(campaign,sceneId).filter(id=>!heard||focusByActor.has(id)).map(id=>({id,count:store.npcOpportunityCount(campaign,id)})).sort((a,b)=>a.count-b.count||a.id.localeCompare(b.id));
   for(const {id:actorId}of actors){if(attempts>=maxPlans)break;combined.throwIfAborted();const actor=sceneStore.readers.readActor(campaign,actorId);if(actor?.controllerUserId!==null||actor.controlRole!=null||actor.delegationRef!=null||actor.proxyAuthorized===true)continue;
    // Cadence is the committed opening, while permission binds the current
    // independent actor frame. Attendance changes revoke permission without
    // manufacturing another opening or retrying a failed inference.
    let handle;try{handle=authority.issueFrame({campaignId:campaign,sceneId,actorIds:[actorId]});}catch(error){if(error.message==='Current independent native GM frame required')continue;throw error;}
    const source=authority.authenticate(handle);
    const candidates=store.npcKnownRefs(campaign,sceneId,actorId),refs=context.select(source,candidates,{actorId,causes:recallStore?.readCauses(campaign)??[],pins:recallStore?.readPins(campaign)??[],tick:recallStore?.readClock(campaign)??0,focus:focusByActor.get(actorId)??[]});if(!refs.length||heard&&!refs.some(ref=>focusByActor.get(actorId).includes(ref)))continue;
    const actorHash=hash(actor),check=()=>{combined.throwIfAborted();if(!authority.revalidate(source)||!opportunityCurrent()||hash(sceneStore.readers.readActor(campaign,actorId))!==actorHash)throw new Error('Director opportunity changed');};
    // One bounded reconsideration per delivered narrative, even if several
    // listeners qualify. The existing actor opportunity journal tracks fairness.
    if(hearing&&!store.propose({id:opportunity.id,campaignId:campaign,kind:hearing.observations?.length?'native_npc_perception_opportunity':'native_npc_hearing_opportunity',sceneId,sourceRef:hearing.sourceRef,sourceRevision:opportunity.revision,actorId,status:'claimed',publicationAuthority:false,executionAuthority:false},{check,claim:true}).created)break;
    const claim=store.claimNpcSceneOpportunity({campaignId:campaign,sceneId,actorId,actorRevision:actor.controlRevision,sourceRef:opportunity.id,sourceRevision:opportunity.revision},{check});if(!claim.created){results.push({actorId,status:'already_considered'});continue;}
    attempts++;try{const grant=context.issue(source,refs,{actorId}),planner=createNpcDecisionPlanner({contextAuthority:context,provider}),decision=await planner.plan(grant,{signal:AbortSignal.any([combined,AbortSignal.timeout(inferenceDeadlineMs)])});check();const retained=planner.retain(decision,{store});store.propose({campaignId:campaign,id:claim.ref+':result',kind:'native_npc_scene_result',status:'private_proposal_retained',actorId,sourceRef:source.id,planRef:retained.ref,executionAuthority:false,publicationAuthority:false});results.push({actorId,status:'private_proposal_retained',planRef:retained.ref});}catch(error){try{onError(error,{stage:'native_scene_director',campaignId:campaign,sceneId,actorId});}catch{}results.push({actorId,status:'private_planning_held'});}
   }return Object.freeze({status:'considered_private_opportunity',attempts,results:Object.freeze(results),effectsCommitted:false,publicationAuthority:false});
  });pending.add(work);return work.finally(()=>pending.delete(work));
 }
 function considerScene(campaign,sceneId,options){return consider(campaign,sceneId,options);}
 function considerHearing(campaign,sceneId,sourceRef,refs,{signal}={}){
  if(!readHearingOpportunities)throw new Error('Native hearing opportunity reader unavailable');
  return consider(campaign,sceneId,{maxPlans:1,signal},{sourceRef,refs:structuredClone(refs)});
 }
 function considerPerception(campaign,sceneId,sourceRef,refs,observations,{signal}={}){
  if(!Array.isArray(refs)||!Array.isArray(observations)||refs.length&&!readHearingOpportunities||observations.length&&!readObservationOpportunities)throw Error('Native perception opportunity readers required');
  return consider(campaign,sceneId,{maxPlans:1,signal},{sourceRef,refs:structuredClone(refs),observations:structuredClone(observations)});
 }
 return Object.freeze({considerScene,considerHearing,considerPerception,async drain(){await Promise.allSettled([...pending]);},close(){if(closed)return;closed=true;controller.abort();}});
}
