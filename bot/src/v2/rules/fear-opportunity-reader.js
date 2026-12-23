// Rule reference (native audit):
// SRD 2.0 pp. 48-49: adversary spotlight, additive Fear costs and cap
// pp. 86-87: GM moves and Fear
// p. 90: adversary attacks. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 5, 7. Reservation, announcement and replay are native safeguards.
/** Native bridge: derive pending/unrolled state from durable records, not model
 * request fields. GM decision inspection remains an explicit native authority.
 */
export function createFearOpportunityReader({sourceAuthority,rollStore,readActor,inspectGmDecision,readSpotlightAnchor=()=>null}){
  if(typeof sourceAuthority?.inspectReference!=='function'||typeof rollStore?.readResultForRequest!=='function'||typeof readActor!=='function'||typeof inspectGmDecision!=='function')throw new TypeError('Native Fear opportunity dependencies required');
  function read(campaignId,requestRef){
    const request=rollStore.readRequest(campaignId,requestRef)??readSpotlightAnchor(campaignId,requestRef);if(!request||request.id!==requestRef||request.campaignId!==campaignId)throw new Error('Current durable owner roll request required');
    const proof=sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision);
    if(proof.campaign!==campaignId||proof.scene!==request.sceneId||proof.principal!==request.ownerUserId||!proof.actors.includes(request.actorId))throw new Error('Current owner roll source required');
    const decision=inspectGmDecision(campaignId,requestRef);if(!decision||decision.requestRef!==requestRef)throw new Error('Inspected native GM attack decision required');
    return {campaignId,sceneId:request.sceneId,owner:readActor(campaignId,request.actorId),request:{...request,rollRef:request.status==='npc_spotlight'?null:rollStore.readResultForRequest(campaignId,requestRef)?.id??null},npc:readActor(campaignId,decision.npcId),decision};
  }
  return Object.freeze({read});
}
