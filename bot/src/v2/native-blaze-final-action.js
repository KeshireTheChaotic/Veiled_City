// Rule reference (native audit):
// SRD 2.0 p. 53: Blaze of Glory, Avoid Death, Risk It All
// p. 50: final HP. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md section 9: owner-private choice and lifecycle.
import {createHash} from 'node:crypto';
import {inspectOwnerReceiptSource} from './rules/owner-receipt-source.js';
import {readDeliveredNarrative} from './publication-memory.js';
import {nativeNarrationFailureNotice} from './conversation-instructions.js';
import {createDiscordMessageReader,matchesDeliveredBotMessage} from './discord-message-reader.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

/** P0-02-L: Daggerheart Blaze of Glory. After the owner chose Blaze, their
 * next explicit declaration is the single final action. It automatically
 * critically succeeds with the autonomous AI-GM approval, then the PC dies.
 * The final action is ordinary and fiction-only: no NPC damage family is
 * claimed. All records go through the existing native Blaze lifecycle. */
export const blazeActionRef=(c,source)=>'blaze-final-action:'+hash([c,source.id,source.revision]);
export function pendingBlaze(actionStore,c,actorId){
 const life=actionStore.readPcLife(c,actorId)?.life,request=life?.deathState?.request;
 if(life?.deathState?.status!=='blaze_pending'||typeof request!=='string'||!request.startsWith('incoming-death:'))return null;
 return {attackRef:request.slice('incoming-death:'.length)};
}
export function createBlazeFinalAction({actionStore,sourceAuthority,readActorSnapshot}){
 // Readers derived from the owner's own declaration source; nothing is
 // model-supplied. The action is resolved once its saved Critical exists.
 function readers(source,actorId,attackRef,declaration){
  const c=source.campaign,ref=blazeActionRef(c,source),control=readActorSnapshot(c,actorId)?.controlRevision;
  const action=status=>({actorId,campaignId:c,controlRevision:control,id:ref,kind:'ordinary_action',ownerUserId:source.principal,declaration,parametersHash:hash(['blaze_final_action',source.id,source.revision,declaration]),revision:'1',sceneId:source.scene,sourceRef:source.id,sourceRevision:source.revision,status});
  const readOwnerAction=(campaign,actionRef)=>campaign===c&&actionRef===ref?action(actionStore.readIncomingBlazeCritical(c,attackRef)?'resolved':'accepted'):null;
  const inspectFinalActionPlan=(campaign,actionRef)=>{
   if(campaign!==c||actionRef!==ref)return null;
   return {actionHash:hash(action('accepted')),actionRef:ref,actionRevision:'1',actorId,campaignId:c,controlRevision:control,id:'blaze-plan:'+hash(ref),kind:'native_blaze_final_action_plan',outcomeHash:hash(actionStore.readIncomingDeathOutcome(c,attackRef)),ownerUserId:source.principal,revision:'1',ruleRef:'srd:blaze_of_glory',ruleRevision:'srd2',sceneId:source.scene,sourceRef:source.id,sourceRevision:source.revision,status:'ready'};
  };
  const inspectTerminalAction=(campaign,actionRef)=>{
   const approved=actionStore.readIncomingBlazeApproval(c,attackRef),critical=actionStore.readIncomingBlazeCritical(c,attackRef);
   if(campaign!==c||actionRef!==ref||!approved||!critical)return null;
   const approval=approved.status==='consumed'?(({status,completionRef,...rest})=>({...rest,status:'approved'}))(approved):approved;
   return {actionHash:hash(action('accepted')),actionRef:ref,actionRevision:'1',actorAfterHash:hash(readActorSnapshot(c,actorId)),actorId,approvalHash:hash(approval),approvalRef:approval.id,campaignId:c,consentReceiptHash:null,consentReceiptRef:null,controlRevision:control,criticalHash:hash(critical),criticalRef:critical.id,effectHash:null,effectRef:null,id:'blaze-terminal:'+hash(ref),kind:'ordinary_action',ownerUserId:source.principal,receiptHash:hash(critical),receiptRef:critical.id,revision:'1',sceneId:source.scene,stateAfterHash:hash(actionStore.readPcLife(c,actorId)),status:'resolved'};
  };
  return {ref,readOwnerAction,inspectFinalActionPlan,inspectTerminalAction};
 }
 // Idempotent: a completed Blaze returns its saved completion receipt.
 function execute(source,actorId,attackRef,{check,declaration}){
  const c=source.campaign,a=attackRef,saved=actionStore.readIncomingDeathOutcome(c,a)?.blazeFinal;
  if(typeof declaration!=='string'||!declaration.trim()||typeof source.text!=='string'||!source.text.includes(declaration)||source.text.indexOf(declaration)!==source.text.lastIndexOf(declaration))throw Error('Exact selected Blaze declaration required');
  if(saved){
   const scope={campaignId:c,sceneId:source.scene,actorId,ownerUserId:source.principal},action=actionStore.readIncomingBlazeApproval(c,a)?.binding?.action;
   if(action?.sourceRef!==source.id||action.sourceRevision!==source.revision||action.declaration!==declaration||saved.proof.actionRef!==action.id)throw Error('Exact saved Blaze declaration required');
   inspectOwnerReceiptSource(sourceAuthority,action,scope,{privateAudience:true});return saved;
  }
  if(pendingBlaze(actionStore,c,actorId)?.attackRef!==a)throw Error('Pending Blaze of Glory final action required');
  const r=readers(source,actorId,a,declaration),base={check,sourceAuthority,readActorSnapshot,readOwnerAction:r.readOwnerAction,actionRef:r.ref};
  // Resume from the last saved stage: a saved approval or Critical is never redone.
  const approved=actionStore.readIncomingBlazeApproval(c,a);
  const approvalRef=approved?.binding.gmApproval.id??actionStore.adjudicateIncomingBlaze(c,a,{...base,inspectFinalActionPlan:r.inspectFinalActionPlan}).id;
  const grant={...base,approvalRef,inspectGmApproval:()=>actionStore.inspectIncomingBlazeAdjudication(c,a)};
  if(!approved)actionStore.approveIncomingBlaze(c,a,grant);
  if(!actionStore.readIncomingBlazeCritical(c,a))actionStore.createIncomingBlazeCritical(c,a,grant);
  return actionStore.completeIncomingBlaze(c,a,{...grant,inspectTerminalAction:r.inspectTerminalAction});
 }
 return Object.freeze({execute});
}

// Native-only projection for the terminal narration path. Never authenticate
// a dead actor as a player, expose raw death/peer records, or grant execution.
// Scope and messageId come from the registered owner route, not model input.
export function inspectCommittedBlazeNarrative({actionStore,sourceAuthority,sceneStore,turnStore},scope,messageId){
 const {campaignId:c,sceneId:scene,actorId:actor,ownerUserId:owner}=scope;
 const require=(ok)=>{if(!ok)throw Error('Exact current terminal Blaze narrative evidence required');};
 require(typeof sourceAuthority?.inspectReceiptSource==='function'&&typeof messageId==='string'&&messageId.length>0);
 const state=actionStore.readPcLife(c,actor),life=state?.life,request=life?.deathState?.request;
 require(life?.status==='dead'&&life.deathState.status==='dead'&&life.ownerUserId===owner&&typeof request==='string'&&request.startsWith('incoming-death:'));
 const attackRef=request.slice('incoming-death:'.length),outcome=actionStore.readIncomingDeathOutcome(c,attackRef),final=outcome?.blazeFinal,approval=actionStore.readIncomingBlazeApproval(c,attackRef),critical=actionStore.readIncomingBlazeCritical(c,attackRef),binding=approval?.binding,action=binding?.action,proof=final?.proof;
 require(outcome?.status==='resolved'&&outcome.move==='blaze_of_glory'&&outcome.requestRef===request&&final?.id==='incoming-death-blaze-final:'+attackRef&&final.effectsCommitted===true&&hash(final.after)===hash(state)&&approval?.status==='consumed'&&approval.completionRef===final.id&&approval.id==='incoming-death-blaze-approval:'+attackRef&&approval.effectsCommitted===false&&binding?.requestRef===request);
 require(binding.campaignId===c&&binding.sceneId===scene&&binding.actorId===actor&&binding.ownerUserId===owner&&binding.controlRevision===life.controlRevision&&action?.kind==='ordinary_action'&&action.status==='accepted'&&action.campaignId===c&&action.sceneId===scene&&action.actorId===actor&&action.ownerUserId===owner&&action.controlRevision===life.controlRevision);
 const sourceRef='source:'+hash([c,messageId,actor]),sourceRevision=action.sourceRevision;
 require(action.sourceRef===sourceRef&&action.id===blazeActionRef(c,{id:sourceRef,revision:sourceRevision})&&action.parametersHash===hash(['blaze_final_action',sourceRef,sourceRevision,action.declaration]));
 const historical=inspectOwnerReceiptSource(sourceAuthority,action,scope,{privateAudience:true});
 const gm=actionStore.inspectIncomingBlazeAdjudication(c,attackRef);
 require(hash(gm)===hash(binding.gmApproval)&&gm.kind==='native_ai_gm_blaze_approval'&&gm.status==='approved'&&gm.sourceRef===sourceRef&&gm.sourceRevision===sourceRevision&&gm.actionRef===action.id&&gm.actionHash===hash(action)&&gm.outcomeHash===final.outcomeHash&&binding.outcomeHash===final.outcomeHash);
 const frozenApproval={...approval,status:'approved'};delete frozenApproval.completionRef;
 const approvalHash=hash(frozenApproval),criticalHash=hash(critical);
 require(final.approvalRef===approval.id&&final.approvalHash===approvalHash&&critical?.id==='incoming-death-blaze-critical:'+attackRef&&critical.family==='blaze_auto_critical'&&critical.rule==='srd_blaze_of_glory'&&critical.duality==='Critical'&&critical.total===null&&critical.effectsCommitted===false&&critical.campaignId===c&&critical.sceneId===scene&&critical.actorId===actor&&critical.ownerUserId===owner&&critical.actionRef===action.id&&critical.actionRevision===action.revision&&critical.actionHash===hash(action)&&critical.approvalRef===approval.id&&critical.approvalHash===approvalHash&&!['hope','fear','faces'].some(k=>Object.hasOwn(critical,k)));
 require(proof?.kind==='ordinary_action'&&proof.status==='resolved'&&proof.campaignId===c&&proof.sceneId===scene&&proof.actorId===actor&&proof.ownerUserId===owner&&proof.controlRevision===life.controlRevision&&proof.actionRef===action.id&&proof.actionRevision===action.revision&&proof.actionHash===hash(action)&&proof.approvalRef===approval.id&&proof.approvalHash===approvalHash&&proof.criticalRef===critical.id&&proof.criticalHash===criticalHash&&proof.receiptRef===critical.id&&proof.receiptHash===criticalHash&&proof.stateAfterHash===hash(final.before)&&proof.effectRef===null&&proof.effectHash===null&&proof.consentReceiptRef===null&&proof.consentReceiptHash===null);
 const message=sceneStore.readers.readMessage(c,messageId),channel=sceneStore.ownerPrivateChannel(c,scene,owner),turn=turnStore.inspectNative(c,sourceRef);
 require(message?.id===messageId&&message.campaignId===c&&message.userId===owner&&message.deleted===false&&message.origin!=='discord_component'&&typeof message.text==='string'&&message.text.trim()&&typeof action.declaration==='string'&&action.declaration.trim()&&message.text.includes(action.declaration)&&message.text.indexOf(action.declaration)===message.text.lastIndexOf(action.declaration)&&channel?.id===message.channelId&&channel.permissionsVerified===true&&hash(channel.recipientIds)===hash(historical.recipientIds));
 const latest=turnStore.isLatestTurn(c,sourceRef,scene);
 const interrupted=!!readInterruptedNotice(turn,sourceRef);
 const parent=!latest&&turn?.status==='published'&&(turn.data.authorization?.kind==='narrative'||interrupted)?readBlazePeerParent(actionStore,scope,attackRef):null;
 require(!parent||!interrupted||actionStore.readActionRollSettlement(c,parent.requestRef)?.evidence?.result?.duality==='Fear');
 require(turn?.revision===sourceRevision&&['in_progress','draft_saved','publishing','publication_uncertain','published'].includes(turn.status)&&(latest||parent&&turnStore.isImmediateSceneSuccessor(c,sourceRef,parent.sourceRef,scene)));
 const dependency={receiptRef:final.id,receiptHash:hash([historical,final,approval,critical,gm,message,channel])};
 // Once a draft exists it must be the same receipt-only private turn. Do
 // not accept an ordinary conversation draft as a terminal continuation.
 if(turn.status!=='in_progress'){
  const draft=turn.data?.draft,audience=draft?.audience;
  require(draft&&turn.data.fingerprint===hash(draft)&&audience?.campaign===c&&audience.scene===scene&&audience.source_ref===sourceRef&&audience.revision===sourceRevision&&hash(audience.recipients)===hash(historical.recipientIds)&&draft.delivery?.channelId===channel.id&&draft.delivery.mode==='private'&&draft.delivery.messageId===messageId&&Array.isArray(draft.contextDependencies)&&draft.contextDependencies.length===0&&hash(draft.receiptDependencies)===hash([dependency]));
 }
 return Object.freeze({sourceRef,sourceRevision,channelId:channel.id,recipientIds:Object.freeze([...historical.recipientIds]),turnStatus:turn.status,dependency:Object.freeze(dependency),facts:Object.freeze({purpose:'terminal_blaze_consequence',visibility:'recipients',originalDeclaration:action.declaration,outcome:'Critical',automatic:true,deathCommitted:true})});
}

// Re-read the transport evidence without ingesting/authenticating a dead PC.
// The only caller is the native receipt-only publication path.
export function createTerminalNarrativeVerifier({actionStore,sourceAuthority,sceneStore,turnStore,messageReader,readGmRoleId,check=()=>{}}){
 return async function verify(request,{signal,allowAbsent=false}={}){
  const {guildId:c,sceneId:scene,actorId:actor,userId:owner,messageId}=request;
  const scope={campaignId:c,sceneId:scene,actorId:actor,ownerUserId:owner};
  // Conversation ownership deliberately survives some mechanical lifecycle
  // changes. Discover an interrupted terminal source from native life and the
  // original approval, never from the conversation actor's status.
  if(allowAbsent){
   signal?.throwIfAborted();check();
   const life=actionStore.readPcLife(c,actor)?.life,deathRequest=life?.deathState?.request;
   if(life?.status!=='dead'||typeof deathRequest!=='string'||!deathRequest.startsWith('incoming-death:'))return null;
   const approval=actionStore.readIncomingBlazeApproval(c,deathRequest.slice('incoming-death:'.length));
   if(approval?.binding?.action?.sourceRef!=='source:'+hash([c,messageId,actor]))return null;
  }
  const capture=()=>{signal?.throwIfAborted();check();if(request.mode!=='private'||request.ownerUserId!==owner||request.gmRoleId!==readGmRoleId(c)||request.participantIds?.length!==0)throw Error('Current terminal private route required');const p=inspectCommittedBlazeNarrative({actionStore,sourceAuthority,sceneStore,turnStore},scope,messageId);if(p.channelId!==request.channelId)throw Error('Terminal destination changed');return p;};
  const stable=({turnStatus,...p})=>p;
  const initial=capture(),before=hash(stable(initial));
  const observed=await messageReader.read(request,{signal});
  const validate=()=>{
   const current=capture(),{revision:mr,...message}=sceneStore.readers.readMessage(c,messageId),{revision:cr,...channel}=sceneStore.readers.readChannel(c,request.channelId);
   if(hash(stable(current))!==before||!sameRecord(message,observed.messageRecord)||!sameRecord(channel,observed.audience.channelRecord))throw Error('Terminal declaration or audience changed');
   return current;
  };
  validate();
  return {projection:stable(initial),messageFingerprint:observed.fingerprint,audienceFingerprint:observed.audience.fingerprint,validate};
 };
}

// Derive the only possible original mixed attack successor from the committed
// attacker death and aggregate settlement; never accept a supplied turn ID.
export function readBlazePeerParent(actionStore,scope,deathRef){
 const {campaignId:c,actorId:actor,ownerUserId:owner,sceneId:scene}=scope;
 const death=actionStore.readIncomingDeathOutcome(c,deathRef),final=death?.blazeFinal;
 if(death?.move!=='blaze_of_glory'||death.status!=='resolved'||final?.effectsCommitted!==true||final.proof.actorId!==actor||final.proof.ownerUserId!==owner||final.proof.sceneId!==scene)return null;
 const cause=actionStore.readIncomingDamage(c,deathRef);
 const hit=actionStore.readPeerHitByAttackRef?.(c,deathRef)??(cause?.retaliationAttackRef?actionStore.readPeerHitByAttackRef?.(c,cause.retaliationAttackRef):null)??actionStore.readPeerHitForDeathCause?.(c,deathRef);
 if(!hit)return null;
 const q=hit.requestRef,completion=actionStore.readPeerHitCompletion(c,q),request=actionStore.rolls.readRequest(c,q),dice=actionStore.rolls.readResultForRequest(c,q);
 if(!completion||completion.deathPending||completion.attackerDeathRef!==deathRef||hash(completion.attackerAfter)!==hash(death.after)||!actionStore.readPcAttack(c,q)?.hostileCohort||request?.actorId!==actor||request.ownerUserId!==owner||request.sceneId!==scene||request.campaignId!==c||!dice?.interactionId)return null;
 return {requestRef:q,sourceRef:'source:'+hash([c,dice.interactionId,actor]),originalSourceRef:request.sourceRef};
}

function sameRecord(a,b){
 return !!a&&!!b&&Object.keys(a).sort().join(',')===Object.keys(b).sort().join(',')&&Object.keys(a).every(k=>hash(a[k])===hash(b[k]));
}

// Only the code-owned recovered unsaved terminal claim may qualify. A
// delivered operational notice is causal evidence, never delivered fiction.
function readInterruptedNotice(row,sourceRef){
 const d=row?.data,a=d?.authorization,p=d?.deliveredParts,draft=d?.draft;
 if(row?.status!=='published'||a?.kind!=='system_notice'||draft?.terminalDraftInterrupted!==true)return null;
 if(draft.operationalNotice!==true||!draft.nativeTerminalReceipt||draft.text!==nativeNarrationFailureNotice||hash(draft.materialClaims)!==hash([])||hash(draft)!==d.fingerprint||a.authority!=='native_ai_gm'||a.sourceRef!==sourceRef||a.sourceRevision!==row.revision||a.traceId!==draft.traceId||a.reviewHash!==d.review?.fingerprint||hash(d.review?.value)!==a.reviewHash||d.review?.value?.heldCount!==0||d.review.value.candidateText!==nativeNarrationFailureNotice||hash(a.parts)!==hash([nativeNarrationFailureNotice])||a.textHash!==hash(nativeNarrationFailureNotice)||!Array.isArray(p)||p.length!==1||p[0].index!==0||typeof p[0].messageId!=='string'||!p[0].messageId||p[0].textHash!==a.textHash||d.published?.messageId!==p[0].messageId||hash(d.published?.messageIds)!==hash([p[0].messageId]))throw Error('Exact interrupted terminal notice required');
 return {audience:draft.audience,delivery:draft.delivery,receiptHash:hash([a,p,d.published]),terminalReceiptOnly:true};
}


// An unrolled lethal defender payment is not a peer hit. Reuse the existing
// receipt-only terminal verifier; never manufacture a parent roll or result.
export async function readLethalBlazeTerminal({actionStore,turnStore,verify,client},request,deathRef,{signal}={}){
 const c=request.guildId,cause=actionStore.readIncomingDamage(c,deathRef);
 if(!cause?.peerPreparationRef)return null;
 const ref='source:'+hash([c,request.messageId,request.actorId]),row=turnStore.inspectNative(c,ref);
 const death=actionStore.readIncomingDeathOutcome(c,deathRef);
 if(death?.move!=='blaze_of_glory'||death.status!=='resolved'||death.blazeFinal?.effectsCommitted!==true||death.blazeFinal.proof.actorId!==request.actorId||death.blazeFinal.proof.ownerUserId!==request.userId||death.blazeFinal.proof.sceneId!==request.sceneId||row?.status!=='published')throw Error('Exact lethal Blaze terminal outcome required');
 const delivered=row.data.authorization?.kind==='system_notice'?readInterruptedNotice(row,ref):readDeliveredNarrative(turnStore,c,ref,{allowReadOnly:true});
 const first=await verify(request,{signal}),marker=row.data.draft.nativeTerminalReceipt;
 if(!delivered?.terminalReceiptOnly||first.projection.sourceRef!==ref||delivered.delivery.channelId!==request.channelId||hash(delivered.audience.recipients)!==hash([request.userId])||hash(marker)!==hash({actorId:request.actorId,receiptHash:first.projection.dependency.receiptHash,messageFingerprint:first.messageFingerprint,audienceFingerprint:first.audienceFingerprint}))throw Error('Exact lethal Blaze terminal publication required');
 const guild=await client.guilds.fetch({guild:c,force:true}),channel=await guild.channels.fetch(request.channelId,{force:true});
 if(guild.id!==c||channel?.guildId!==c||channel.id!==request.channelId)throw Error('Exact lethal Blaze terminal route required');
 for(const [i,part] of row.data.deliveredParts.entries()){
  const m=await channel.messages.fetch({message:part.messageId,force:true});
  if(!matchesDeliveredBotMessage(m,request,part.messageId,client.user?.id)||m.content!==row.data.authorization.parts[i].trim()||m.components?.length)throw Error('Exact lethal Blaze terminal delivery required');
 }
 const after=await verify(request,{signal}),rowHash=hash(row),deathHash=hash(death);
 const check=()=>{signal?.throwIfAborted();after.validate();if(hash(after.projection)!==hash(first.projection)||after.messageFingerprint!==first.messageFingerprint||after.audienceFingerprint!==first.audienceFingerprint||hash(turnStore.inspectNative(c,ref))!==rowHash||hash(actionStore.readIncomingDeathOutcome(c,deathRef))!==deathHash||hash(actionStore.readIncomingDamage(c,deathRef))!==hash(cause))throw Error('Lethal Blaze terminal ancestry changed');};
 check();return {check};
}

export async function readTerminalPredecessor({client,sceneStore,actionStore,sourceAuthority,sourceRegistry,turnStore,readGmRoleId,check}, {c,q,request,sourceRef,peerDeathRef,channelId,signal}){
   const terminalScope={campaignId:c,sceneId:request.sceneId,actorId:request.actorId,ownerUserId:request.ownerUserId};
   const parent=readBlazePeerParent(actionStore,terminalScope,peerDeathRef),approval=actionStore.readIncomingBlazeApproval(c,peerDeathRef),action=approval?.binding?.action;
   if(!parent||parent.requestRef!==q||parent.sourceRef!==sourceRef||parent.originalSourceRef!==request.sourceRef||!action)return null;
   const origin=sourceRegistry?.get(action.sourceRef)?.event,row=turnStore.inspectNative(c,action.sourceRef);
   if(!origin||origin.actorId!==request.actorId||origin.userId!==request.ownerUserId||origin.campaignId!==c||row?.status!=='published'||!['narrative','system_notice'].includes(row.data.authorization?.kind)||!row.data.draft?.nativeTerminalReceipt||!turnStore.isLatestTurn(c,action.sourceRef,request.sceneId)&&!turnStore.isImmediateSceneSuccessor(c,action.sourceRef,sourceRef,request.sceneId))return null;
   const interrupted=row.data.authorization.kind==='system_notice';
   if(interrupted&&actionStore.readActionRollSettlement(c,q)?.evidence?.result?.duality!=='Fear')return null;
   const delivered=interrupted?readInterruptedNotice(row,action.sourceRef):readDeliveredNarrative(turnStore,c,action.sourceRef,{allowReadOnly:true}),marker=row.data.draft.nativeTerminalReceipt;
   if(!delivered)return null;
   const route={guildId:c,sceneId:request.sceneId,channelId:channelId,messageId:origin.messageId,userId:origin.userId,actorId:origin.actorId,mode:'private',ownerUserId:request.ownerUserId,gmRoleId:readGmRoleId(c),participantIds:[]};
   const verify=createTerminalNarrativeVerifier({actionStore,sourceAuthority,sceneStore,turnStore,messageReader:createDiscordMessageReader({client}),readGmRoleId,check});
   const verified=await verify(route,{signal});
   if(verified.projection.sourceRef!==action.sourceRef||verified.projection.sourceRevision!==action.sourceRevision||!delivered.terminalReceiptOnly||delivered.delivery.channelId!==channelId||hash(delivered.audience.recipients)!==hash([request.ownerUserId])||hash(marker)!==hash({actorId:origin.actorId,receiptHash:verified.projection.dependency.receiptHash,messageFingerprint:verified.messageFingerprint,audienceFingerprint:verified.audienceFingerprint}))throw Error('Exact terminal predecessor narrative required');
   const guild=await client.guilds.fetch({guild:c,force:true}),channel=await guild.channels.fetch(route.channelId,{force:true});
   if(guild.id!==c||channel?.guildId!==c||channel.id!==route.channelId)throw Error('Exact terminal predecessor delivery route required');
   for(const [i,part] of row.data.deliveredParts.entries()){
    const m=await channel.messages.fetch({message:part.messageId,force:true});
    if(!matchesDeliveredBotMessage(m,route,part.messageId,client.user?.id)||m.content!==row.data.authorization.parts[i].trim()||m.components?.length)throw Error('Exact terminal predecessor delivery readback required');
   }
   const after=await verify(route,{signal}),rowHash=hash(row);
   if(hash(after.projection)!==hash(verified.projection)||after.messageFingerprint!==verified.messageFingerprint||after.audienceFingerprint!==verified.audienceFingerprint||hash(turnStore.inspectNative(c,action.sourceRef))!==rowHash)throw Error('Terminal predecessor changed');
   const validate=()=>{after.validate();if(hash(turnStore.inspectNative(c,action.sourceRef))!==rowHash||hash(readBlazePeerParent(actionStore,terminalScope,peerDeathRef))!==hash(parent))throw Error('Terminal predecessor ancestry changed');};
   const dependency={receiptRef:'terminal-predecessor:'+hash([q,action.sourceRef]),receiptHash:hash([verified.projection.dependency,delivered.receiptHash,marker])};
   validate();return {sourceRef:action.sourceRef,dependency,validate,interrupted};
  }
