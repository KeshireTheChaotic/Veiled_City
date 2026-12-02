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
 const authority=createGmSourceAuthority({...sceneStore.readers,sourceRegistry}),knowledge=createWorldKnowledgeAuthority({store,sourceAuthority:authority,readScope}),pending=new Set(),inFlight=new Set(),registered=new Map(),controller=new AbortController();let closed=false;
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
  if(inFlight.has(attemptKey)&&!force)return {status:'authoring_in_progress',registered:0};
  if(!force&&registered.get(key)===o.id)return {status:'already_registered',registered:0};
  const saved=store.proposal(campaign,o.id);
  if(!saved)return {status:'no_authoring_claim',registered:0};
  if(saved.kind!=='native_world_authoring_attempt'||saved.campaignId!==campaign||saved.sceneId!==sceneId||saved.id!==o.id||saved.status!=='claimed'||saved.visibility!=='gm'||saved.publicationAuthority!==false||saved.effectsCommitted!==false)throw new Error('Exact native world authoring claim required');
  const origin=authority.inspectRecordedOrigin(saved.sourceRef,saved.sourceRevision);
  if(origin.campaignId!==campaign||origin.sceneId!==sceneId||origin.actorIds.length!==0)throw new Error('Independent recorded world authoring required');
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
   if(store.proposal(campaign,o.id)){
    recoverScene(campaign,sceneId,{signal:combined,expectedOpening:o.id});
    return {status:'already_considered',attemptRef:o.id,publicationAuthority:false};
   }
   const frame=authority.issueWorldFrame({campaignId:campaign,sceneId}),source=authority.authenticate(frame),check=()=>{combined.throwIfAborted();if(!authority.revalidate(source)||opening(campaign,sceneId).id!==o.id)throw new Error('World authoring opportunity changed');};
   knowledge.inspect(source,'world:index');
   const claim=store.propose({id:o.id,campaignId:campaign,kind:'native_world_authoring_attempt',sceneId,sourceRef:source.id,sourceRevision:source.revision,status:'claimed',visibility:'gm',publicationAuthority:false,effectsCommitted:false},{check,claim:true});if(!claim.created)return {status:'already_considered',attemptRef:o.id,publicationAuthority:false};
   const kernel=createKernel({authority,journal:createMemoryJournal(),knowledge,context:{read:knowledge.inspect,page:knowledge.page}}),capabilities=kernel.bind(kernel.intake(frame)),planner=createPrivatePlanner({sourceAuthority:authority,records:store,provider,authorize:s=>({sourceRef:s.id,sourceRevision:s.revision,principal:s.principal,campaignId:s.campaign,sceneId:s.scene,revision:s.revision,recordRefs:[],purpose:'independent_development'})});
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
 return Object.freeze({considerScene,recoverScene,readMechanicalSnapshot,knownOrigin:knowledge.knownOrigin,async drain(){await Promise.allSettled([...pending]);},close(){if(closed)return;closed=true;controller.abort();}});
}
