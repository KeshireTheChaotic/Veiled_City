import {createHash} from 'node:crypto';
import {createGmSourceAuthority} from './gm-source-authority.js';
import {createWorldKnowledgeAuthority} from './world-knowledge.js';
import {createKernel,createMemoryJournal} from './kernel.js';
import {createPrivatePlanner} from './private-planner.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** Native scene-opening world authoring. Never a player command, wall timer,
 * audience writer or mechanical executor. Accepted knowledge survives writer
 * failure; the durable claim prevents a cold restart from repeating the pass.
 */
export function createWorldAuthoring({sceneStore,sourceRegistry,store,readScope,provider,allowedGuildIds=null,onError=()=>{},registerNpcs=false,inferenceDeadlineMs=120000}){
 if(typeof sceneStore?.history!=='function'||typeof provider?.generate!=='function'||typeof store?.propose!=='function'||typeof store?.proposal!=='function')throw new TypeError('Native world authoring dependencies required');
 const authority=createGmSourceAuthority({...sceneStore.readers,sourceRegistry}),knowledge=createWorldKnowledgeAuthority({store,sourceAuthority:authority,readScope}),pending=new Set(),controller=new AbortController();let closed=false;
 function opening(campaign,sceneId){
  if(closed||allowedGuildIds&&!allowedGuildIds.has(campaign))throw new Error('World authoring scene unavailable');
  const scene=sceneStore.readers.readScene(campaign,sceneId),epoch=scene?.authorityRevision??scene?.revision,origin=scene&&sceneStore.history(campaign,'scene',sceneId).find(h=>h.record.revision===epoch);
  if(scene?.campaignId!==campaign||scene.status!=='active'||origin?.record.status!=='active'||!origin.sourceRef)throw new Error('Committed native scene opening required');
  return {id:'world-authoring:'+hash([campaign,sceneId,epoch,origin.sourceRef]),epoch};
 }
 function considerScene(campaign,sceneId,{signal}={}){
  const job=(async()=>{
   const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal;combined.throwIfAborted();const o=opening(campaign,sceneId);
   if(store.proposal(campaign,o.id)){
    if(registerNpcs){const source=authority.authenticate(authority.issueWorldFrame({campaignId:campaign,sceneId}));knowledge.registerSceneNpcs(source,sceneStore);}
    return {status:'already_considered',attemptRef:o.id,publicationAuthority:false};
   }
   const frame=authority.issueWorldFrame({campaignId:campaign,sceneId}),source=authority.authenticate(frame),check=()=>{combined.throwIfAborted();if(!authority.revalidate(source)||opening(campaign,sceneId).id!==o.id)throw new Error('World authoring opportunity changed');};
   knowledge.inspect(source,'world:index');
   const claim=store.propose({id:o.id,campaignId:campaign,kind:'native_world_authoring_attempt',sceneId,sourceRef:source.id,sourceRevision:source.revision,status:'claimed',visibility:'gm',publicationAuthority:false,effectsCommitted:false},{check,claim:true});if(!claim.created)return {status:'already_considered',attemptRef:o.id,publicationAuthority:false};
   const kernel=createKernel({authority,journal:createMemoryJournal(),knowledge,context:{read:knowledge.inspect,page:knowledge.page}}),capabilities=kernel.bind(kernel.intake(frame)),planner=createPrivatePlanner({sourceAuthority:authority,records:store,provider,authorize:s=>({sourceRef:s.id,sourceRevision:s.revision,principal:s.principal,campaignId:s.campaign,sceneId:s.scene,revision:s.revision,recordRefs:[],purpose:'independent_development'})});
   try{
    const handle=await planner.plan(source,{signal:AbortSignal.any([combined,AbortSignal.timeout(inferenceDeadlineMs)]),capabilities}),plan=planner.inspect(handle);check();
    store.propose({id:o.id+':result',campaignId:campaign,kind:'native_world_authoring_result',sceneId,sourceRef:source.id,sourceRevision:source.revision,status:'private_proposal',visibility:'gm',text:plan.text,metrics:plan.metrics,publicationAuthority:false,executionAuthority:false},{check});
    if(registerNpcs)knowledge.registerSceneNpcs(source,sceneStore);
    return {status:'considered_private_world',attemptRef:o.id,modelCalls:plan.metrics.modelCalls,toolCalls:plan.metrics.toolCalls,publicationAuthority:false};
   }catch(error){try{onError(error,{stage:'native_world_authoring',campaignId:campaign,sceneId});}catch{}return {status:'private_authoring_held',attemptRef:o.id,publicationAuthority:false};}
  })();pending.add(job);return job.finally(()=>pending.delete(job));
 }
 return Object.freeze({considerScene,knownOrigin:knowledge.knownOrigin,async drain(){await Promise.allSettled([...pending]);},close(){if(closed)return;closed=true;controller.abort();}});
}
