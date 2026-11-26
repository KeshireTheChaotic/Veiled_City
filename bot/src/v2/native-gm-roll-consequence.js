import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from './publication-memory.js';
import {deliveredFeaturePreparation} from './native-feature-preparation-authority.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageReader} from './discord-message-reader.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function createNativeGmRollConsequence({client,sceneStore,actionStore,authorities,knowledgeStore,turnStore,provider,readGmRoleId,inferenceDeadlineMs,interactionReceipts}){
 const intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
 const {sourceAuthority,gmSourceAuthority}=authorities,rolls=actionStore.rolls;
 async function settle(c,q,interactionId,result,{signal,recoverOnly=false}={}){
  if(result.status!=='awaiting_consequence')return null;
  const request=rolls.readRequest(c,q),action=actionStore.read(c,q),intrinsic=actionStore.readFeatureConditionConsequence(c,q),settlement=actionStore.readActionRollSettlement(c,q),dice=rolls.readResultForRequest(c,q),receipt=interactionReceipts.read(interactionId);
  if(!request||!intrinsic||!settlement||dice?.interactionId!==interactionId||dice.id!==result.rollRef||intrinsic.id!==result.consequenceRef||receipt?.processing!=='committed'||receipt.receipt?.hash!==hash(result)||receipt.binding.requestRef!==q||receipt.binding.principal!==request.ownerUserId||receipt.binding.actorId!==request.actorId)throw new Error('Exact committed owner result required for GM consequence');
  const prior=actionStore.readGmRollConsequence(c,q);if(prior)return prior;
  if(actionStore.readActiveGroupReactionTrigger?.(c,q)){
   const group=actionStore.readGroupReactionCompletion(c,q);
   // Only the original owner's action status may enter the command response.
   // Never return the native multi-owner terminal receipt to the caller.
   return group?{allActionConsequencesCommitted:true}:null;
  }
  const turn=turnStore.inspectNative(c,request.sourceRef);
  if(turn?.status!=='published'||!deliveredFeaturePreparation(actionStore,turnStore,c,q))return null;
  const source=sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision),event=sourceAuthority.eventForReference(source.id),narration=readDeliveredNarrative(turnStore,c,source.id),route={guildId:c,sceneId:source.scene,channelId:receipt.binding.channelId,mode:'private',ownerUserId:source.principal,gmRoleId:readGmRoleId(c)};
  if(narration.delivery.channelId!==route.channelId||narration.delivery.mode!=='private'||source.recipients.length!==1||source.recipients[0]!==source.principal)return null;
  const ref='gm-stress-selection:'+hash([c,q]),op=knowledgeStore.proposal(c,ref),saved=knowledgeStore.proposal(c,ref+':decision');
  // Never redo an ambiguous inference or apply an old move after a newer turn.
  if(recoverOnly&&!turnStore.isLatestTurn(c,source.id,source.scene))return null;
  if(op&&(!saved||saved.move!=='mark_stress'))return null;
  const gm=op?gmSourceAuthority.inspectReference(op.gmSourceRef,op.gmSourceRevision):gmSourceAuthority.authenticate(gmSourceAuthority.issueWorldFrame({campaignId:c,sceneId:source.scene}));
  const current=()=>{signal?.throwIfAborted();authorities.check();if(recoverOnly&&!turnStore.isLatestTurn(c,source.id,source.scene))throw new Error("GM consequence recovery is no longer current");if(!sourceAuthority.revalidate(source)||!gmSourceAuthority.revalidate(gm)||hash(interactionReceipts.read(interactionId)?.receipt)!==hash(receipt.receipt)||hash(readDeliveredNarrative(turnStore,c,source.id))!==hash(narration))throw new Error('Current native post-roll consequence required');};
  const opts={...authorities,check:current},input={campaignId:c,requestRef:q,rollRef:dice.id,expectedActionRevision:action.revision,expectedLifeRevision:actionStore.readPcLife(c,action.actorId).life.revision};
  if(recoverOnly){await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});current();}
  let candidate,fiction;
  try{fiction=actionStore.previewGmFictionConsequence(gm,input,opts);}catch(error){if(op)throw error;return null;}
  try{candidate=actionStore.previewGmStressConsequence(gm,input,opts);}catch{}
  const moves=[...(candidate?['mark_stress']:[]),'fiction_only','defer'];
  if(op){
   if(!candidate||op.kind!=='native_gm_consequence_opportunity'||op.requestRef!==q||op.sourceRef!==source.id||op.sourceRevision!==source.revision||op.candidateHash!==hash(candidate)||saved.kind!=='native_gm_consequence_selection'||saved.requestRef!==q||saved.candidateHash!==op.candidateHash||saved.executionAuthority!==false)throw new Error('Saved GM consequence selection requires reconciliation');
   await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});current();
   if(hash(actionStore.previewGmStressConsequence(gm,input,opts))!==op.candidateHash)throw new Error('Saved GM consequence evidence changed');
   return actionStore.commitGmStressConsequence(gm,input,opts);
  }
  if(!knowledgeStore.propose({id:ref,campaignId:c,kind:'native_gm_consequence_opportunity',requestRef:q,candidateHash:candidate?hash(candidate):null,fictionHash:hash(fiction),sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,executionAuthority:false},{claim:true,check:current}).created)return null;
  const timeout=AbortSignal.timeout(inferenceDeadlineMs??120000),combined=signal?AbortSignal.any([signal,timeout]):timeout;
  let selection='defer';
  try{
   const response=await provider.generate({instructions:'Independently adjudicate the next GM move after the committed roll. The qualified mechanical option is imposing one Stress on the acting PC, not a voluntary ability cost. Full Stress means Vulnerable; further imposed Stress marks one HP, which may require a player-owned death move. Choose this only if proportionate to the established fiction and outcome. Preserve successful intrinsic effects; failure with Hope should be less severe than failure with Fear. If a concrete fictional setback, complication, revelation or NPC reaction alone completes the GM move without a mechanical effect or unresolved mandatory choice, choose fiction_only. Choose defer if another mechanical move is required or the proper outcome is uncertain. Only choose a listed move. These choices apply only to the acting PC. Other present characters retain their actions and reactions; do not select fiction_only to settle a shared threat, move another character, impose effects on others, or advance past the unresolved response of another participant. Defer if a shared or multi-owner consequence is required. Do not invent another action or resource effect. Return only a JSON object with one key move and a listed value.',context:{visibility:'gm_private',purpose:'post_roll_gm_move',declaration:source.text,previousNarration:narration.text,stakes:request.stakes,outcome:result.roll,stressCapacity:{marked:settlement.after.life.stress.current,max:settlement.after.life.stress.max},hpCapacity:{marked:settlement.after.defenses.hp.current,max:settlement.after.defenses.hp.max},options:moves},signal:combined});
   combined.throwIfAborted();const value=JSON.parse(response.text);
   if(!response.toolCalls?.length&&Object.keys(value).join(',')==='move'&&moves.includes(value.move))selection=value.move;
  }catch{signal?.throwIfAborted();}
  await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});current();
  if(selection!=='defer'){
   let fresh;try{fresh=selection==='mark_stress'?actionStore.previewGmStressConsequence(gm,input,opts):actionStore.previewGmFictionConsequence(gm,input,opts);}catch{}
   if(!fresh||hash(fresh)!==hash(selection==='mark_stress'?candidate:fiction))selection='defer';
  }
  knowledgeStore.propose({id:ref+':decision',campaignId:c,kind:'native_gm_consequence_selection',requestRef:q,move:selection,candidateHash:selection==='fiction_only'?hash(fiction):candidate?hash(candidate):null,executionAuthority:false},{check:current});
  return selection==='mark_stress'?actionStore.commitGmStressConsequence(gm,input,opts):null;
 }
 return Object.freeze({settle});
}
