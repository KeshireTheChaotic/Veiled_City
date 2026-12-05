// Rule reference (native audit):
// SRD 2.0 p. 53: Blaze of Glory, Avoid Death, Risk It All
// p. 50: final HP. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md section 9: owner-private choice and lifecycle.
import {createHash} from 'node:crypto';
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
 function readers(source,actorId,attackRef){
  const c=source.campaign,ref=blazeActionRef(c,source),control=readActorSnapshot(c,actorId)?.controlRevision;
  const action=status=>({actorId,campaignId:c,controlRevision:control,id:ref,kind:'ordinary_action',ownerUserId:source.principal,parametersHash:hash(['blaze_final_action',source.id,source.revision]),revision:'1',sceneId:source.scene,sourceRef:source.id,sourceRevision:source.revision,status});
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
 function execute(source,actorId,attackRef,{check}){
  const c=source.campaign,a=attackRef,saved=actionStore.readIncomingDeathOutcome(c,a)?.blazeFinal;
  if(saved)return saved;
  if(pendingBlaze(actionStore,c,actorId)?.attackRef!==a)throw Error('Pending Blaze of Glory final action required');
  const r=readers(source,actorId,a),base={check,sourceAuthority,readActorSnapshot,readOwnerAction:r.readOwnerAction,actionRef:r.ref};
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
