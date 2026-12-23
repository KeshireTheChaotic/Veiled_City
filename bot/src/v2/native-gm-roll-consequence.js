// Rule reference (native audit):
// SRD 2.0 pp. 47-49, 86-90: action outcomes and GM consequences
// p. 50: imposed Stress
// pp. 93-94: adversary features. Veiled City content/ENGINE/DAGGERHEART_MULTIPLAYER_CORE.md: Investigation and Hope and Fear
// ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7.
import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from './publication-memory.js';
import {deliveredFeaturePreparation} from './native-feature-preparation-authority.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageReader,matchesDeliveredBotMessage} from './discord-message-reader.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {imposedStressOutcome} from './rules/pc-resources.js';
import {canMakeStandardAttack} from './rules/native-attack-context.js';
import {inspectOwnerReceiptSource} from './rules/owner-receipt-source.js';
import {ownerAudience} from './rules/shared-owner-audience.js';
import {readTerminalPredecessor} from './native-blaze-final-action.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function createNativeGmRollConsequence({client,sceneStore,actionStore,authorities,knowledgeStore,turnStore,provider,readGmRoleId,inferenceDeadlineMs,interactionReceipts,reactions=null,sourceRegistry=null}){
 const intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})}),audiences=createDiscordAudienceReader({client});
 const {sourceAuthority,gmSourceAuthority}=authorities,rolls=actionStore.rolls;
 async function settle(c,q,interactionId,result,{signal,recoverOnly=false,recoveryDeathRef=null,recoveryOrigin=null,recoveryCheck=()=>{},peerDeathRef=null,peerOrigin=null,readHistoricalPeerRoll=null}={}){
  if(result.status!=='awaiting_consequence')return null;
  if(recoveryDeathRef)recoveryCheck();
  const request=rolls.readRequest(c,q),action=actionStore.read(c,q),intrinsic=actionStore.readFeatureConditionConsequence(c,q)??actionStore.readNativeOwnerActionIntrinsic(c,q),settlement=actionStore.readActionRollSettlement(c,q),dice=rolls.readResultForRequest(c,q),receipt=interactionReceipts.read(interactionId);
  if(!request||!intrinsic||!settlement||dice?.interactionId!==interactionId||dice.id!==result.rollRef||intrinsic.id!==result.consequenceRef||receipt?.processing!=='committed'||receipt.receipt?.hash!==hash(result)||receipt.binding.requestRef!==q||receipt.binding.principal!==request.ownerUserId||receipt.binding.actorId!==request.actorId)throw new Error('Exact committed owner result required for GM consequence');
  const prior=actionStore.readGmRollConsequence(c,q);if(prior)return prior;
  // SRD pp. 50, 53, 92: finish the affected owner's defense/death window first.
  if(actionStore.readPeerHit?.(c,q)||actionStore.readPeerHits?.(c,q)?.length){const completion=actionStore.readPeerHitCompletion(c,q);if(!completion||completion.deathPending||action.status==='resolved')return null;}
  // Final HP leaves only independent fictional GM consequences until the death choice.
  // SRD pp. 50,53,65,86-87: resume only an explicitly deferred
  // consequence after the exact acting owner's self-caused recovery.
  const recovery=recoveryDeathRef&&actionStore.readIncomingDeathOutcome(c,recoveryDeathRef);
  if(recoveryDeathRef&&(!recovery||recovery.status!=='resolved'||recovery.after?.life.deathState?.status!=='recovered'||intrinsic.deathRequestRef!=='incoming-death:'+recoveryDeathRef||intrinsic.successStressRef!==recoveryDeathRef||actionStore.readPeerHit?.(c,q)||actionStore.readActiveGroupReactionTrigger?.(c,q)||hash(recovery.before)!==hash(intrinsic.resourceAfter)))return null;
  const peerHistory=peerDeathRef&&readHistoricalPeerRoll?.(),peerDeath=peerDeathRef&&actionStore.readIncomingDeathOutcome(c,peerDeathRef);
  if(peerDeathRef&&(recovery||!peerHistory||!peerDeath||hash(peerHistory.result)!==hash(result)||peerHistory.bindingHash!==receipt.bindingHash||peerHistory.sourceRef!==request.sourceRef||peerHistory.sourceRevision!==request.sourceRevision))throw Error('Exact historical mixed GM consequence required');
  const deathPending=!!intrinsic.deathRequestRef&&!recovery&&!peerHistory;
  const resources=recovery?.after??actionStore.readPeerHitCompletion?.(c,q)?.attackerAfter??intrinsic.resourceAfter??settlement.after;
  if(actionStore.readActiveGroupReactionTrigger?.(c,q)){
   const group=actionStore.readGroupReactionCompletion(c,q);
   // Only the original owner's action status may enter the command response.
   // Never return the native multi-owner terminal receipt to the caller.
   return group?{allActionConsequencesCommitted:true}:reactions?await reactions.continueGroup(c,q,{signal}):null;
  }
  const turn=turnStore.inspectNative(c,request.sourceRef);
  if(turn?.status!=='published'||!deliveredFeaturePreparation(actionStore,turnStore,c,q))return null;
  const scope={campaignId:c,sceneId:request.sceneId,actorId:request.actorId,ownerUserId:request.ownerUserId};
  const history=()=>inspectOwnerReceiptSource(sourceAuthority,request,scope,{privateAudience:true});
  const historical=recovery||peerHistory?history():null,plan=recovery||peerHistory?actionStore.readNativeOwnerActionRollPlan(c,request.sourceRef):null;
  if(peerHistory&&(!plan||!peerOrigin||peerOrigin.campaignId!==c||peerOrigin.actorId!==request.actorId||peerOrigin.userId!==request.ownerUserId||'source:'+hash([c,peerOrigin.messageId,request.actorId])!==request.sourceRef))throw Error('Exact original mixed roll route required');
  if(recovery&&(!plan||!recoveryOrigin||recoveryOrigin.campaignId!==c||recoveryOrigin.actorId!==request.actorId||recoveryOrigin.userId!==request.ownerUserId||'source:'+hash([c,recoveryOrigin.messageId,request.actorId])!==request.sourceRef))return null;
  // Do not restore a live source proof. Read only the verified historical
  // declaration and private delivered narrative for the recovered owner.
  const source=recovery||peerHistory?{id:historical.sourceRef,revision:historical.sourceRevision,scene:scope.sceneId,principal:scope.ownerUserId,recipients:historical.recipientIds,text:plan.input.declaration}:sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision);
  // A party channel keeps its mode and exact source audience: the owner alone (restricted qualification #gm-log),
  // or, for an ordinary Action Roll, every reader of the shared party channel (owner ruling 2026-12-10).
  const event=peerHistory?peerOrigin:recovery?recoveryOrigin:sourceAuthority.eventForReference(source.id),narration=readDeliveredNarrative(turnStore,c,source.id),party=narration.delivery.mode==='party',route={guildId:c,sceneId:source.scene,channelId:receipt.binding.channelId,gmRoleId:readGmRoleId(c),...(party?{mode:'party',ownerUserId:null,participantIds:[...source.recipients]}:{mode:'private',ownerUserId:source.principal})};
  if(narration.delivery.channelId!==route.channelId||!['private','party'].includes(narration.delivery.mode)||!ownerAudience(source.recipients,source.principal,recovery||peerHistory?null:actionStore.readNativeOwnerActionRollPlan(c,request.sourceRef),q,recovery||peerHistory?null:actionStore.readNativeOwnerActionPredecessor?.(c,q))||source.recipients.length!==1&&!party||hash([...narration.audience.recipients].sort())!==hash([...source.recipients].sort())||narration.revision!==source.revision)return null;
  const originalRef='gm-stress-selection:'+hash([c,q]),originalOp=knowledgeStore.proposal(c,originalRef),originalChoice=knowledgeStore.proposal(c,originalRef+':decision');
  const recoveryBinding=recovery?{deathRef:recovery.id,deathHash:hash(recovery),originalOpportunityHash:hash(originalOp),originalSelectionHash:hash(originalChoice)}:null;
  if(recovery&&(!originalOp||originalOp.kind!=='native_gm_consequence_opportunity'||originalOp.requestRef!==q||originalOp.sourceRef!==source.id||originalOp.sourceRevision!==source.revision||originalChoice?.kind!=='native_gm_consequence_selection'||originalChoice.requestRef!==q||originalChoice.move!=='defer'||originalChoice.explicitDeathDefer!==true||originalChoice.executionAuthority!==false))return null;
  const ref=recovery?'gm-recovery-selection:'+hash([c,q,recovery.id,hash(recovery)]):originalRef,op=knowledgeStore.proposal(c,ref),saved=knowledgeStore.proposal(c,ref+':decision');
  const rollSource='source:'+hash([c,interactionId,request.actorId]);
  const terminalBlaze=peerDeath?.move==='blaze_of_glory';
  const readPredecessor=()=>readTerminalPredecessor({client,sceneStore,actionStore,sourceAuthority,sourceRegistry,turnStore,readGmRoleId,check:authorities.check},{c,q,request,sourceRef:rollSource,peerDeathRef,channelId:route.channelId,signal});
  const terminalPredecessor=terminalBlaze?await readPredecessor():null;
  if(terminalBlaze&&(!terminalPredecessor||!turnStore.isLatestTurn(c,terminalPredecessor.sourceRef,source.scene)))return null;
  const stillCurrent=()=>terminalBlaze?turnStore.isLatestTurn(c,terminalPredecessor.sourceRef,source.scene):turnStore.isLatestTurn(c,source.id,source.scene)||!!recovery&&turnStore.inspectNative(c,rollSource)?.status==='published'&&turnStore.isLatestTurn(c,rollSource,source.scene);
  // Never redo an ambiguous inference or apply an old move after a newer turn.
  if((recoverOnly||recovery||peerHistory)&&!stillCurrent())return null;
  const interruptedTerminal=terminalBlaze&&op&&!saved;
  if(op&&!interruptedTerminal&&(!saved||saved.move!=='mark_stress'&&!saved.move?.startsWith('group_reaction:')))return null;
  const gm=op?gmSourceAuthority.inspectReference(op.gmSourceRef,op.gmSourceRevision):gmSourceAuthority.authenticate(gmSourceAuthority.issueWorldFrame({campaignId:c,sceneId:source.scene}));
  const current=()=>{signal?.throwIfAborted();authorities.check();terminalPredecessor?.validate();if(recovery)recoveryCheck();if((recoverOnly||recovery||peerHistory)&&!stillCurrent())throw new Error("GM consequence recovery is no longer current");if(recovery&&(hash(actionStore.readIncomingDeathOutcome(c,recoveryDeathRef))!==recoveryBinding.deathHash||hash(knowledgeStore.proposal(c,originalRef))!==recoveryBinding.originalOpportunityHash||hash(knowledgeStore.proposal(c,originalRef+':decision'))!==recoveryBinding.originalSelectionHash))throw Error('Exact deferred self-death recovery ancestry required');if(peerHistory&&(hash(readHistoricalPeerRoll())!==hash(peerHistory)||hash(actionStore.readIncomingDeathOutcome(c,peerDeathRef))!==hash(peerDeath)))throw Error('Historical mixed consequence evidence changed');if((recovery||peerHistory?hash(history())!==hash(historical)||hash(actionStore.readNativeOwnerActionRollPlan(c,request.sourceRef))!==hash(plan):!sourceAuthority.revalidate(source))||!gmSourceAuthority.revalidate(gm)||hash(interactionReceipts.read(interactionId)?.receipt)!==hash(receipt.receipt)||hash(readDeliveredNarrative(turnStore,c,source.id))!==hash(narration))throw new Error('Current native post-roll consequence required');};
  const opts={...authorities,check:current,...(recovery?{recoveryDeathRef,readIncomingInteraction:interactionReceipts.read,recoveryRollResult:result}: {}),...(peerHistory?{peerDeathRef,readHistoricalPeerRoll,readIncomingInteraction:interactionReceipts.read,...(terminalPredecessor?{terminalPredecessor}: {})}: {})},input={campaignId:c,requestRef:q,rollRef:dice.id,expectedActionRevision:action.revision,expectedLifeRevision:actionStore.readPcLife(c,action.actorId).life.revision};
  if(recoverOnly||peerHistory){await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});current();}
  let candidate,fiction;
  if(!recovery)try{fiction=actionStore.previewGmFictionConsequence(gm,input,opts);}catch(error){if(op)throw error;return null;}
  else fiction=null;
  try{if(!peerHistory||peerDeath.after.life.deathState.status==='recovered')candidate=actionStore.previewGmStressConsequence(gm,input,opts);
   // A second final-HP window needs its own qualified publication/choice
   // continuation; do not silently commit it through this bounded slice.
   if((recovery||peerHistory&&candidate)&&imposedStressOutcome({stress:resources.life.stress,hp:resources.defenses.hp}).deathChoiceRequired)candidate=null;
  }catch{candidate=null;}
  if(recovery&&!candidate)return null;
  if(interruptedTerminal){
   // An immutable opportunity without a decision is not permission to
   // repeat inference. Only report the held state, without claiming the
   // original narration turn or changing the selected GM move.
   if(!fiction||candidate||op.kind!=='native_gm_consequence_opportunity'||op.requestRef!==q||op.sourceRef!==source.id||op.sourceRevision!==source.revision||op.executionAuthority!==false||op.candidateHash!==null||op.fictionHash!==hash(fiction)||hash(op.terminalBinding)!==hash(terminalPredecessor.dependency))throw Error('Exact interrupted terminal GM opportunity required');
   const content='Your final action is recorded. The GM consequence of your original attack is not yet confirmed. Your saved results still stand.';
   const key=ref+':interrupted-notice',terminalRow=turnStore.inspectNative(c,terminalPredecessor.sourceRef),audienceFingerprint=terminalRow.data.draft.nativeTerminalReceipt.audienceFingerprint;
   const claim={id:key,campaignId:c,kind:'native_gm_consequence_interruption_notice',requestRef:q,opportunityHash:hash(op),terminalBinding:terminalPredecessor.dependency,sourceRef:terminalPredecessor.sourceRef,actorId:request.actorId,ownerUserId:request.ownerUserId,channelId:route.channelId,contentHash:hash(content),audienceFingerprint,publicationAuthority:false,executionAuthority:false};
   const guard=()=>{
    current();
    if(hash(knowledgeStore.proposal(c,ref))!==hash(op)||knowledgeStore.proposal(c,ref+':decision')||hash(actionStore.read(c,q))!==hash(action)||action.status!=='awaiting_consequence'||actionStore.readGmRollConsequence(c,q)||turnStore.inspectNative(c,rollSource))throw Error('Interrupted terminal GM opportunity changed');
   };
   async function fresh(){
    guard();const proof=await readPredecessor(),audience=await audiences.read(route,{signal});
    if(hash(proof?.dependency)!==hash(terminalPredecessor.dependency)||audience.fingerprint!==audienceFingerprint||hash(audience.channelRecord.recipientIds)!==hash([request.ownerUserId]))throw Error('Interrupted terminal GM notice audience changed');
    guard();
   }
   await fresh();
   const priorClaim=knowledgeStore.proposal(c,key),priorResponse=knowledgeStore.proposal(c,key+':response');
   if(priorClaim&&hash(priorClaim)!==hash(claim)||priorResponse&&!priorClaim)throw Error('Interrupted terminal GM notice ancestry changed');
   if(priorClaim&&!priorResponse)return null; // Unknown response: never resend.
   const guild=await client.guilds.fetch({guild:c,force:true}),channel=await guild.channels.fetch(route.channelId,{force:true});
   if(guild.id!==c||channel?.guildId!==c||channel.id!==route.channelId||typeof channel.messages?.fetch!=='function')throw Error('Exact interrupted terminal GM notice route required');
   await fresh();
   let response=priorResponse;
   if(!priorClaim){
    if(typeof channel.send!=='function'||!knowledgeStore.propose(claim,{check:guard,claim:true}).created)return null;
    const sent=await channel.send({content,allowedMentions:{parse:[]},nonce:hash(key).slice(0,24),enforceNonce:true});
    if(typeof sent?.id!=='string'||!sent.id)throw Error('Interrupted terminal GM notice response missing');
    response={id:key+':response',campaignId:c,kind:'native_gm_consequence_interruption_notice_response',claimHash:hash(claim),messageId:sent.id,publicationAuthority:false,executionAuthority:false};
    knowledgeStore.propose(response,{check:guard});
   }
   if(response.kind!=='native_gm_consequence_interruption_notice_response'||response.claimHash!==hash(claim)||response.executionAuthority!==false||response.publicationAuthority!==false)throw Error('Interrupted terminal GM notice response changed');
   const message=await channel.messages.fetch({message:response.messageId,force:true});
   await fresh();
   if(!matchesDeliveredBotMessage(message,route,response.messageId,client.user?.id)||message.content!==content||message.components?.length)throw Error('Exact interrupted terminal GM notice readback required');
   return null;
  }
  function discover(){
   if(recovery||peerHistory||deathPending||!reactions||!actionStore.discoverGroupReactionPlans)return [];
   current();const refs=sceneStore.sceneNpcRefs(c,source.scene);
   if(refs.length>32)return [];
   return actionStore.discoverGroupReactionPlans({campaignId:c,sceneId:source.scene,actorId:request.actorId,requestRef:q,npcIds:refs},opts).filter(v=>v.request.targetActorIds.every(actorId=>{const actor=authorities.readActor(c,actorId),ch=actor&&sceneStore.ownerPrivateChannel(c,source.scene,actor.ownerUserId);return ch?.kind==='private'&&ch.permissionsVerified===true&&ch.ownerUserId===actor.ownerUserId&&hash(ch.recipientIds)===hash([actor.ownerUserId])&&ch.writerIds.includes(actor.ownerUserId);}));
  }
  const groupCandidates=discover(),manifest=groupCandidates.map(v=>({move:v.move,signature:v.signature}));
  // SRD pp. 48-49, 86-87: spotlighting an adversary is a GM move. The attack itself is chosen and offered after
  // this roll's narration is delivered (native-feature-rolls onDelivered).
  const fighting=!recovery&&!peerHistory&&!deathPending&&!!fiction&&canAnswer();
  // Only an enemy this character perceives, still standing and able to reach them, can answer.
  function canAnswer(){
   const encounter=actionStore.readEncounter?.(c,source.scene,opts);if(!encounter)return false;
   return actionStore.describeTargets(source,opts).targets.some(target=>{try{
    const npc=actionStore.inspectTarget(source,target.target_ref,opts).targetActorId;
    const sheet=encounter.actorIds.includes(npc)&&authorities.readActor(c,npc)?.kind==='npc'&&actionStore.inspectEncounterNpc(c,source.scene,npc,opts);
    return sheet&&sheet.hp.current>0&&canMakeStandardAttack(authorities.catalog.findAdversary(sheet.profileRef))&&
     actionStore.inspectEncounterAttackAccess(c,source.scene,npc,request.actorId,opts).availability==='available';
   }catch{return false;}});
  }
  const moves=[...(candidate?['mark_stress']:[]),...(recovery||terminalBlaze&&!fiction?[]:['fiction_only',...groupCandidates.map(v=>v.move)]),...(fighting?['adversary_spotlight']:[]),'defer'];
  async function executeGroup(selected){
   const fresh=discover().find(v=>v.move===selected.move);
   if(!fresh||fresh.signature!==selected.signature)throw new Error('Saved reaction selection evidence changed');
   actionStore.prepareGroupReactionPlan(fresh.request,opts);
   actionStore.bindGroupReactionTrigger({campaignId:c,requestRef:q,planRef:fresh.request.id,rollRef:dice.id,expectedActionRevision:input.expectedActionRevision},opts);
   return reactions.continueGroup(c,q,{signal});
  }
  if(op){
   if(op.kind!=='native_gm_consequence_opportunity'||op.requestRef!==q||op.sourceRef!==source.id||op.sourceRevision!==source.revision||saved.kind!=='native_gm_consequence_selection'||saved.requestRef!==q||saved.executionAuthority!==false||recovery&&(hash(op.recoveryBinding)!==hash(recoveryBinding)||hash(saved.recoveryBinding)!==hash(recoveryBinding)))throw new Error('Saved GM consequence selection requires reconciliation');
   await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});current();
   if(saved.move.startsWith('group_reaction:')){
    const chosen=op.groupCandidates?.find(v=>v.move===saved.move);
    if(!chosen||saved.candidateHash!==chosen.signature)throw new Error('Saved GM reaction selection requires reconciliation');
    return executeGroup(chosen);
   }
   if(!candidate||op.candidateHash!==hash(candidate)||saved.candidateHash!==op.candidateHash||hash(actionStore.previewGmStressConsequence(gm,input,opts))!==op.candidateHash)throw new Error('Saved GM consequence evidence changed');
   return actionStore.commitGmStressConsequence(gm,input,opts);
  }
  if(!knowledgeStore.propose({id:ref,campaignId:c,kind:'native_gm_consequence_opportunity',requestRef:q,candidateHash:candidate?hash(candidate):null,fictionHash:hash(fiction),...(manifest.length?{groupCandidates:manifest}:{}),sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,...(recovery?{recoveryBinding}:{}),...(terminalPredecessor?{terminalBinding:terminalPredecessor.dependency}:{}),executionAuthority:false},{claim:true,check:current}).created)return null;
  const timeout=AbortSignal.timeout(inferenceDeadlineMs??120000),combined=signal?AbortSignal.any([signal,timeout]):timeout;
  let selection='defer',explicitDefer=false,validSelection=false;
  try{
   const response=await provider.generate({instructions:'Independently adjudicate the next GM move after the committed roll. The qualified mechanical option is imposing one Stress on the acting PC, not a voluntary ability cost. Full Stress means Vulnerable; further imposed Stress marks one HP, which may require a player-owned death move. Choose this only if proportionate to the established fiction and outcome. Preserve successful intrinsic effects; failure with Hope should be less severe than failure with Fear. If a concrete fictional setback, complication, revelation or NPC reaction alone completes the GM move without a mechanical effect or unresolved mandatory choice, choose fiction_only. Choose defer if another mechanical move is required or the proper outcome is uncertain. Only choose a listed move. Stress and fiction_only apply only to the acting PC. If final HP has been marked, do not impose further damage, decide the death move, or narrate voluntary actions; a fiction-only consequence can describe independent external events without resolving the death choice. A listed group_reaction option is a distinct qualified independent NPC move; only choose it if appropriate to the established fiction. Its affected cohort, costs, stakes and dice are native-controlled; never infer player responses or supply changes. Do not select a group move merely because it is available. Other present characters retain their actions and reactions; do not select fiction_only to settle a shared threat, move another character, impose effects on others, or advance past the unresolved response of another participant. If adversary_spotlight is listed, a fight is under way: choose it when a hostile adversary would answer this roll with an attack, which is the usual GM move in a fight after a failure, or when the stakes said the enemy would strike. It costs no Fear; the attack, defenses and dice follow after the narration. Do not choose fiction_only merely to describe an enemy threatening or taking aim again. Defer if a shared or multi-owner consequence is required and no listed group reaction fits. Do not invent another action or resource effect. Return only a JSON object with one key move and a listed value.'+(peerHistory?' The original mixed attack and attacker death move are already committed. The acting character’s resolved death state is supplied. Choose fiction_only only for a concrete independent external consequence that does not decide any further PC action, resource, death or recovery. Otherwise choose defer; do not substitute a fictional event for a required mechanic. If mark_stress is listed, the attacker has recovered and the native nonlethal imposed Stress consequence is qualified. Select it only when appropriate to the fiction; it is not a voluntary cost. Dead or unconscious attackers cannot receive that move.':'')+(terminalPredecessor?(terminalPredecessor.interrupted?' The final action and death are committed but their narration was interrupted; only an operational notice was delivered.':' The final action and death have already been privately narrated.')+' Select only an independent external complication belonging to the original attack before that final action; no further mechanical consequence against the deceased, no new action or shared resolution.':'')+(recovery?' The original attack and death choice are already settled. The owner recovered. This is a single reconsideration of the earlier explicitly deferred consequence using current recovered resources. Only mark_stress or defer are qualified here; do not redo death or narrate a new player action.':''),context:{visibility:'gm_private',purpose:'post_roll_gm_move',declaration:source.text,previousNarration:narration.text,stakes:request.stakes,outcome:result.roll,stressCapacity:{marked:resources.life.stress.current,max:resources.life.stress.max},hpCapacity:{marked:resources.defenses.hp.current,max:resources.defenses.hp.max},options:moves,...(peerHistory?{attackerDeathState:peerDeath.after.life.deathState.status}:{}),...(groupCandidates.length?{group_reactions:groupCandidates.map(({move,npcId,feature,stakes,cost,targetCount})=>({move,npcId,feature,stakes,cost,targetCount}))}:{})},signal:combined});
   combined.throwIfAborted();const value=JSON.parse(response.text);
   if(!response.toolCalls?.length&&Object.keys(value).join(',')==='move'&&moves.includes(value.move)){selection=value.move;validSelection=true;explicitDefer=value.move==='defer';}
  }catch{signal?.throwIfAborted();}
  await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});current();
  if(terminalPredecessor){const fresh=await readPredecessor();if(hash(fresh?.dependency)!==hash(terminalPredecessor.dependency))throw Error('Terminal GM predecessor delivery changed');current();}
  if(recovery&&!validSelection)return null;
  // The roll's own consequence closes through its narration; the flagged enemy attack follows it.
  const adversarySpotlight=selection==='adversary_spotlight';if(adversarySpotlight)selection='fiction_only';
  let group=groupCandidates.find(v=>v.move===selection);
  if(group){
   if(!discover().some(v=>v.move===group.move&&v.signature===group.signature)){selection='defer';group=null;}
  }else if(selection!=='defer'){
   let fresh;try{fresh=selection==='mark_stress'?actionStore.previewGmStressConsequence(gm,input,opts):actionStore.previewGmFictionConsequence(gm,input,opts);}catch{}
   if(!fresh||hash(fresh)!==hash(selection==='mark_stress'?candidate:fiction)){if(recovery)return null;selection='defer';}
  }
  knowledgeStore.propose({id:ref+':decision',campaignId:c,kind:'native_gm_consequence_selection',requestRef:q,move:selection,...(adversarySpotlight&&selection==='fiction_only'?{adversarySpotlight:true}:{}),candidateHash:group?group.signature:selection==='fiction_only'?hash(fiction):candidate?hash(candidate):null,...(deathPending&&explicitDefer?{explicitDeathDefer:true}:{}),...(recovery?{recoveryBinding}:{}),...(terminalPredecessor?{terminalBinding:terminalPredecessor.dependency}:{}),executionAuthority:false},{check:current});
  if(group)return executeGroup(group);
  return selection==='mark_stress'?actionStore.commitGmStressConsequence(gm,input,opts):null;
 }
 return Object.freeze({settle});
}
