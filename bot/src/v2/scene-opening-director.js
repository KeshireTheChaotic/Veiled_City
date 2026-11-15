import {createGmSourceAuthority} from './gm-source-authority.js';
import {createHash} from 'node:crypto';import {createNpcPrivateContext} from './npc-private-context.js';import {createNpcDecisionPlanner} from './npc-decision-planner.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** Private thought only, once per native opening/reopening and NPC. No timers,
 * player source, speech publication, fictional time, consequences or AI tools.
 */
export function createSceneOpeningDirector({sceneStore,sourceRegistry,store,provider,records=store,recallStore=null,allowedGuildIds=null,onError=()=>{}}){
 if(['sceneNpcRefs','history'].some(k=>typeof sceneStore?.[k]!=='function')||['readScene','readSession','readActor'].some(k=>typeof sceneStore?.readers?.[k]!=='function')||['claimNpcSceneOpportunity','npcKnownRefs','npcOpportunityCount','propose','metadata','readText','append'].some(k=>typeof store?.[k]!=='function')||typeof provider?.generate!=='function')throw new TypeError('Native scene Director dependencies required');
 const pending=new Set(),controller=new AbortController();let closed=false;
 function openingFor(campaign,sceneId){
  if(closed||allowedGuildIds&&!allowedGuildIds.has(campaign))throw new Error('Director scene unavailable');
  const scene=sceneStore.readers.readScene(campaign,sceneId),session=scene&&sceneStore.readers.readSession(campaign,scene.sessionId),epoch=scene?.authorityRevision??scene?.revision,opening=scene&&sceneStore.history(campaign,'scene',sceneId).find(h=>h.record.revision===epoch);
  if(scene?.campaignId!==campaign||scene.status!=='active'||session?.status!=='active'||opening?.record.status!=='active'||!opening.sourceRef)throw new Error('Current committed native scene opening required');
  return {id:'director-source:'+hash([campaign,sceneId,epoch,opening.sourceRef]),revision:hash([scene,session,opening])};
 }
 const authority=createGmSourceAuthority({...sceneStore.readers,sourceRegistry}),context=createNpcPrivateContext({sourceAuthority:authority,records,readActor:sceneStore.readers.readActor});
 function considerScene(campaign,sceneId,{maxPlans=1,signal}={}){
  const work=(async()=>{if(!Number.isSafeInteger(maxPlans)||maxPlans<1||maxPlans>4)throw new Error('Bounded Director planning required');const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal;combined.throwIfAborted();const opening=openingFor(campaign,sceneId),results=[];let attempts=0;
   const actors=sceneStore.sceneNpcRefs(campaign,sceneId).map(id=>({id,count:store.npcOpportunityCount(campaign,id)})).sort((a,b)=>a.count-b.count||a.id.localeCompare(b.id));
   for(const {id:actorId}of actors){if(attempts>=maxPlans)break;combined.throwIfAborted();const actor=sceneStore.readers.readActor(campaign,actorId);if(actor?.controllerUserId!==null||actor.controlRole!=null||actor.delegationRef!=null||actor.proxyAuthorized===true)continue;
    // Cadence is the committed opening, while permission binds the current
    // independent actor frame. Attendance changes revoke permission without
    // manufacturing another opening or retrying a failed inference.
    let handle;try{handle=authority.issueFrame({campaignId:campaign,sceneId,actorIds:[actorId]});}catch(error){if(error.message==='Current independent native GM frame required')continue;throw error;}
    const source=authority.authenticate(handle);
    const candidates=store.npcKnownRefs(campaign,sceneId,actorId),refs=context.select(source,candidates,{actorId,causes:recallStore?.readCauses(campaign)??[],pins:recallStore?.readPins(campaign)??[],tick:recallStore?.readClock(campaign)??0});if(!refs.length)continue;
    const actorHash=hash(actor),check=()=>{combined.throwIfAborted();if(!authority.revalidate(source)||openingFor(campaign,sceneId).id!==opening.id||hash(sceneStore.readers.readActor(campaign,actorId))!==actorHash)throw new Error('Director opportunity changed');},claim=store.claimNpcSceneOpportunity({campaignId:campaign,sceneId,actorId,actorRevision:actor.controlRevision,sourceRef:opening.id,sourceRevision:opening.revision},{check});if(!claim.created){results.push({actorId,status:'already_considered'});continue;}
    attempts++;try{const grant=context.issue(source,refs,{actorId}),planner=createNpcDecisionPlanner({contextAuthority:context,provider}),decision=await planner.plan(grant,{signal:combined});check();const retained=planner.retain(decision,{store});store.propose({campaignId:campaign,id:claim.ref+':result',kind:'native_npc_scene_result',status:'private_proposal_retained',actorId,sourceRef:source.id,planRef:retained.ref,executionAuthority:false,publicationAuthority:false});results.push({actorId,status:'private_proposal_retained',planRef:retained.ref});}catch(error){try{onError(error,{stage:'native_scene_director',campaignId:campaign,sceneId,actorId});}catch{}results.push({actorId,status:'private_planning_held'});}
   }return Object.freeze({status:'considered_private_opportunity',attempts,results:Object.freeze(results),effectsCommitted:false,publicationAuthority:false});
  })();pending.add(work);return work.finally(()=>pending.delete(work));
 }
 return Object.freeze({considerScene,async drain(){await Promise.allSettled([...pending]);},close(){if(closed)return;closed=true;controller.abort();}});
}
