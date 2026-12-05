// Rule reference (native audit):
// SRD 2.0 pp. 48-49: adversary spotlight, additive Fear costs and cap
// pp. 86-87: GM moves and Fear
// p. 90: adversary attacks. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 5, 7. Reservation, announcement and replay are native safeguards.
import {createFearOpportunityReader} from './fear-opportunity-reader.js';
import {createPreRollFearCoordinator} from './pre-roll-fear-coordinator.js';
import {createStandardAttackCandidateReader} from './standard-attack-candidate.js';

/** Native application composition. Bind the attack compiler once so a caller
 * cannot replace it with supplied attack numbers at a later stage. */
export function createNativeFearInterruption({actionStore, authorities, readAttackContext, termReader, readAdjudication}) {
  if (typeof actionStore?.inspectGmAttackDecision !== 'function') throw new TypeError('Integrated native GM decision store required');
  const {readActor, readActorSnapshot, sourceAuthority} = authorities;
  const rollStore = actionStore.rolls;
  const fearStore = actionStore.fear;
  const readSpotlightAnchor = (c, q) => actionStore.readNpcSpotlightAnchor?.(c, q) ?? null;
  const opportunityReader = createFearOpportunityReader({
    sourceAuthority, rollStore, readActor, readSpotlightAnchor,
    inspectGmDecision: (campaign, request) => actionStore.inspectGmAttackDecision(campaign, request, authorities)
  });
  const readCandidate = createStandardAttackCandidateReader({
    opportunityReader, encounter: actionStore, encounterOptions: authorities, readActorSnapshot, readAttackContext
  });
  // Compile a prospective decision through exactly the same native readers.
  // This is a private preflight, not an attack or Fear reservation.
  function previewAttack(gm,c,q,npcId){
    const reader=createFearOpportunityReader({sourceAuthority,rollStore,readActor,readSpotlightAnchor,
      inspectGmDecision:(campaign,request)=>actionStore.previewGmAttackDecision(gm,{campaignId:campaign,requestRef:request,npcId},authorities)});
    return createStandardAttackCandidateReader({opportunityReader:reader,encounter:actionStore,encounterOptions:authorities,readActorSnapshot,readAttackContext})(c,q);
  }
  function previewSpotlightAttack(gm,input){
    const {anchor,decision}=actionStore.previewNpcSpotlightAttack(gm,input,authorities);
    const reader=createFearOpportunityReader({sourceAuthority,rollStore,readActor,readSpotlightAnchor:()=>anchor,inspectGmDecision:()=>decision});
    return createStandardAttackCandidateReader({opportunityReader:reader,encounter:actionStore,encounterOptions:authorities,readActorSnapshot,readAttackContext})(input.campaignId,input.requestRef);
  }
  // The canonical actor reader returns control metadata. Join the current
  // sheet projection only inside the native continuation authority.
  function readContinuationActor(campaign, actorId) {
    const actor = readActor(campaign, actorId);
    if (actor?.kind !== 'pc') return actor;
    const snapshot = readActorSnapshot(campaign, actorId);
    if (snapshot.actorId !== actor.id || snapshot.ownerUserId !== actor.ownerUserId ||
        snapshot.controlRevision !== actor.controlRevision || snapshot.status !== actor.status) {
      throw new Error('Native continuation actor changed');
    }
    return {...actor, data:snapshot.data};
  }
  // Generic owner plans keep their accepted terms in the same immutable
  // action store, rather than the domain-feature adjudication database.
  const routedAdjudication=(c,ref,q)=>{
    if(!actionStore.readNativeOwnerActionRollBinding?.(c,q))return readAdjudication(c,ref);
    const {p}=actionStore.inspectNativeOwnerActionRollBinding(c,q,authorities);
    return p.adjudication.id===ref?p.adjudication:null;
  };
  const routedTerms={inspect(source,a){
    const p=source&&actionStore.readNativeOwnerActionRollPlan?.(source.campaign,source.id);
    if(p&&p.adjudication.id===a?.id)return actionStore.nativeOwnerActionRollPorts(source.campaign,p.prospectiveRequest.id,authorities).termReader.inspect(source,a);
    return termReader.inspect(source,a);
  }};
  const continuationOptions = {...authorities, readActor:readContinuationActor, termReader:routedTerms, readAdjudication:routedAdjudication};
  const coordinator = createPreRollFearCoordinator({rollStore, fearStore, opportunityReader, sourceAuthority, readSpotlightAnchor,
    readActor:readContinuationActor, termReader:routedTerms, readAdjudication:routedAdjudication,
    inspectPostHitInterruption:(c,q)=>actionStore.inspectPostHitInterruption?.(c,q,authorities.knowledgeStore),
    readContinuationReview:(campaign, request)=>actionStore.inspectFearContinuationReview(campaign, request, continuationOptions)});

  function currentAttack(campaign, request, check) {
    if (typeof check !== 'function') throw new TypeError('Native Fear authority required');
    check();
    const expected = JSON.stringify(readCandidate(campaign, request));
    return () => {
      check();
      if (JSON.stringify(readCandidate(campaign, request)) !== expected) throw new Error('Native attack legality changed');
    };
  }

  const reserve=(c,q,{check})=>coordinator.reserve(c,q,{check:currentAttack(c,q,check)});
  function movingSpotlightAttack(gm,attack,movement,{check,expectedCandidateHash=null,timing='before'}){
    return actionStore.stageNpcAttackMovement(gm,attack,movement,{...authorities,check},{
      compile:readCandidate,expectedCandidateHash,timing,reserve:expectedCandidateHash?reserve:null
    });
  }
  return Object.freeze({
    ...coordinator,previewAttack,previewSpotlightAttack,movingSpotlightAttack,readCandidate,
    recordContinuationReview: (gm, c, q) => actionStore.recordFearContinuationReview(gm, c, q, continuationOptions),
    reserve,
    claimAnnouncement: (c, q, {check}) => coordinator.claimAnnouncement(c, q, {check:currentAttack(c, q, check)}),
    prepareIncoming: (c, q, options) => coordinator.prepareIncoming(c, q, {...options, readCandidate}),
    refreshIncoming: (c, q, options) => coordinator.refreshIncoming(c, q, {...options, readCandidate}),
    reviewIncoming: (c, q, options) => coordinator.reviewIncoming(c, q, {...options, readCandidate}),
    recordIncomingDefense: (c, q, options) => coordinator.recordIncomingDefense(c, q, {...options, readCandidate}),
    rollIncoming: (c, q, options) => coordinator.rollIncoming(c, q, {...options, readCandidate,readAlliedActors:authorities.readAlliedActors})
  });
}
