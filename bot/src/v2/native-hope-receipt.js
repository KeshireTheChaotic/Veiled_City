// Rule reference (native audit):
// SRD 2.0 p. 47: pre-roll modifiers
// p. 49: advantage/disadvantage, Help an Ally, Utilize an Experience
// p. 53: spending resources and post-roll features. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7.
import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Native immutable cost math/identity only. Callers must separately enforce viewer and source authority. */
export function inspectHopeReceipt({actionStore,campaignId,actionRef,actorId,ownerUserId,sceneId}){
  const ref=actionRef,action=actionStore.read(campaignId,ref);
  if(!action||action.kind!=='hope_cost'||action.campaignId!==campaignId||action.actorId!==actorId||action.ownerUserId!==ownerUserId||action.sceneId!==sceneId)throw new Error('Exact native cost receipt scope required');
    const receipt=actionStore.readOutcome(campaignId,ref),terms=actionStore.readActionTerms(campaignId,ref),consent=receipt&&actionStore.readConsent(campaignId,receipt.cost?.id);
    if(action.status!=='resolved'||action.effectsCommitted!==true||receipt?.effectsCommitted!==true||JSON.stringify(receipt.afterAction)!==JSON.stringify(action)||receipt.request?.actionId!==ref||receipt.request.campaignId!==campaignId||!terms||!consent||consent.status!=='accepted'||receipt.cost?.ownerConfirmed!==true)throw new Error('Committed native action receipt required');
    for(const key of ['id','campaignId','sceneId','actorId','ownerUserId','sourceRef','sourceRevision'])if(terms[key]!==action[key])throw new Error('Native receipt identity mismatch');
    for(const key of ['campaignId','sceneId','actorId','ownerUserId','sourceRef','sourceRevision'])if(consent[key]!==action[key]||key!=='sceneId'&&receipt.cost[key]!==action[key])throw new Error('Native consent identity mismatch');
    if(consent.actionRevision!==terms.revision||receipt.cost.revision!==consent.revision||receipt.cost.operation!=='spend_hope'||receipt.cost.status!=='accepted'||receipt.cost.choiceSourceRef!==consent.choiceSourceRef||receipt.cost.choiceSourceRevision!==consent.choiceSourceRevision)throw new Error('Native consent lineage mismatch');
    if(terms.cost?.resource!=='hope'||!Number.isSafeInteger(terms.cost.amount)||terms.cost.amount<1||consent.actionRef!==ref||consent.amount!==terms.cost.amount||consent.costSlot!==terms.cost.slot||receipt.cost.amount!==terms.cost.amount||receipt.cost.actionRef!==ref||receipt.cost.costSlot!==terms.cost.slot||receipt.cost.ownerUserId!==action.ownerUserId||receipt.beforeHope?.actorId!==action.actorId||receipt.afterHope?.actorId!==action.actorId||receipt.beforeHope.ownerUserId!==action.ownerUserId||receipt.afterHope.ownerUserId!==action.ownerUserId||receipt.afterHope.hope!==receipt.beforeHope.hope-terms.cost.amount||receipt.afterHope.revision!==receipt.beforeHope.revision+1)throw new Error('Exact native Hope outcome required');
    return Object.freeze({receipt_ref:ref,receipt_hash:hash([action,receipt,terms,consent]),status:'resolved',operation:'hope_cost',actor_ref:action.actorId,source_ref:action.sourceRef,source_revision:action.sourceRevision,effects_committed:true,disclosure:Object.freeze({recipient_ids:Object.freeze([ownerUserId]),npc_knowledge:false}),effects:Object.freeze([Object.freeze({kind:'resource_spent',resource:'hope',amount:terms.cost.amount})])});
}
