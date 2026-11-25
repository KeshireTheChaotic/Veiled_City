import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from './publication-memory.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageReader} from './discord-message-reader.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function createNativeGmRollConsequence({client,sceneStore,actionStore,authorities,knowledgeStore,turnStore,provider,readGmRoleId,inferenceDeadlineMs,interactionReceipts}){
 const intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
 const {sourceAuthority,gmSourceAuthority}=authorities,rolls=actionStore.rolls;
 async function settle(c,q,interactionId,result,{signal}={}){
  if(result.status!=='awaiting_consequence')return null;
  const request=rolls.readRequest(c,q),action=actionStore.read(c,q),intrinsic=actionStore.readFeatureConditionConsequence(c,q),settlement=actionStore.readActionRollSettlement(c,q),dice=rolls.readResultForRequest(c,q),receipt=interactionReceipts.read(interactionId);
  if(!request||!intrinsic||!settlement||dice?.interactionId!==interactionId||dice.id!==result.rollRef||intrinsic.id!==result.consequenceRef||receipt?.processing!=='committed'||receipt.receipt?.hash!==hash(result)||receipt.binding.requestRef!==q||receipt.binding.principal!==request.ownerUserId||receipt.binding.actorId!==request.actorId)throw new Error('Exact committed owner result required for GM consequence');
  const prior=actionStore.readGmRollConsequence(c,q);if(prior)return prior;
  const turn=turnStore.inspectNative(c,request.sourceRef);
  if(turn?.status!=='published'||!turn.data.draft.receiptDependencies?.some(d=>d.receiptRef==='feature-preparation:'+q))return null;
  const source=sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision),event=sourceAuthority.eventForReference(source.id),narration=readDeliveredNarrative(turnStore,c,source.id),route={guildId:c,sceneId:source.scene,channelId:receipt.binding.channelId,mode:'private',ownerUserId:source.principal,gmRoleId:readGmRoleId(c)};
  if(narration.delivery.channelId!==route.channelId||narration.delivery.mode!=='private'||source.recipients.length!==1||source.recipients[0]!==source.principal)return null;
  const gm=gmSourceAuthority.authenticate(gmSourceAuthority.issueWorldFrame({campaignId:c,sceneId:source.scene}));
  const current=()=>{signal?.throwIfAborted();authorities.check();if(!sourceAuthority.revalidate(source)||!gmSourceAuthority.revalidate(gm)||hash(interactionReceipts.read(interactionId)?.receipt)!==hash(receipt.receipt)||hash(readDeliveredNarrative(turnStore,c,source.id))!==hash(narration))throw new Error('Current native post-roll consequence required');};
  const opts={...authorities,check:current},input={campaignId:c,requestRef:q,rollRef:dice.id,expectedActionRevision:action.revision,expectedLifeRevision:actionStore.readPcLife(c,action.actorId).life.revision};
  let candidate;
  try{candidate=actionStore.previewGmStressConsequence(gm,input,opts);}catch{return null;}
  const ref='gm-stress-selection:'+hash([c,q]);
  if(!knowledgeStore.propose({id:ref,campaignId:c,kind:'native_gm_consequence_opportunity',requestRef:q,candidateHash:hash(candidate),sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,executionAuthority:false},{claim:true,check:current}).created)return null;
  const timeout=AbortSignal.timeout(inferenceDeadlineMs??120000),combined=signal?AbortSignal.any([signal,timeout]):timeout;
  let selection='defer';
  try{
   const response=await provider.generate({instructions:'Independently adjudicate the next GM move after the committed roll. The only qualified mechanical option here is imposing exactly one Stress on the acting PC as a consequence, not as a voluntary ability cost. Choose this only if proportionate to the established fiction and outcome. Preserve successful intrinsic effects; failure with Hope should be less severe than failure with Fear. If a different move is more appropriate or a Stress consequence would not fit, defer mechanical settlement to narration. Do not invent another action or resource effect. Return only {"move":"mark_stress"} or {"move":"defer"}.',context:{visibility:'gm_private',purpose:'post_roll_gm_move',declaration:source.text,previousNarration:narration.text,stakes:request.stakes,outcome:result.roll,options:['mark_stress','defer']},signal:combined});
   combined.throwIfAborted();const value=JSON.parse(response.text);
   if(!response.toolCalls?.length&&Object.keys(value).join(',')==='move'&&value.move==='mark_stress')selection=value.move;
  }catch{signal?.throwIfAborted();}
  await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});current();
  if(selection==='mark_stress'){
   let fresh;try{fresh=actionStore.previewGmStressConsequence(gm,input,opts);}catch{}
   if(!fresh||hash(fresh)!==hash(candidate))selection='defer';
  }
  knowledgeStore.propose({id:ref+':decision',campaignId:c,kind:'native_gm_consequence_selection',requestRef:q,move:selection,candidateHash:hash(candidate),executionAuthority:false},{check:current});
  return selection==='mark_stress'?actionStore.commitGmStressConsequence(gm,input,opts):null;
 }
 return Object.freeze({settle});
}
