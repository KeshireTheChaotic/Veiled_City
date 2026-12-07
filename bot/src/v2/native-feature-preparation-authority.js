// Rule reference (native audit):
// SRD 2.0 p. 8: domain loadout, vault, usage
// p. 48: Spellcast Rolls
// pp. 52-53: condition, duration and spending. Veiled City content/CARDS/DOMAINS/HEX.md: Jinx
// CARDS/DOMAIN_ACCESS.md. Only source-pinned implemented effects are supported.
import {createHash} from 'node:crypto';
import {ownerRollPlanProjection} from './native-no-roll-authority.js';
import {readDeliveredNarrative} from './publication-memory.js';
import {peerAttackDefenseRollTerms} from './rules/armor-attack-defense.js';
const kind='feature.prepare',prefix='feature-preparation:';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** Internal family behind action_propose. No additional AI capability or
 * inference-time GM-private profile projection is installed here. */
export function createNativeFeaturePreparationAuthority({sourceAuthority,compiler,discover=()=>[]}){
 if(['revalidate','inspectControl'].some(k=>typeof sourceAuthority?.[k]!=='function')||['prepare','inspect'].some(k=>typeof compiler?.[k]!=='function')||typeof discover!=='function')throw new TypeError('Native feature preparation compiler required');
 const current=source=>{if(sourceAuthority.revalidate(source)!==true)throw new Error('Native feature source changed');};
 function projection(p){const value={receipt_ref:prefix+p.requestRef,operation:'feature_preparation',status:p.status,source_ref:p.sourceRef,source_revision:p.sourceRevision,actor_ref:p.actorId,feature:p.feature,target_ref:p.targetRef,label:p.label,request_ref:p.requestRef,notice_ref:p.noticeRef,effects_committed:false,activation_authorized:false,disclosure:{recipient_ids:[],npc_knowledge:false}};return value;}
 function inspect(source,ref){current(source);if(typeof ref!=='string'||!ref.startsWith(prefix))throw new Error('Native feature preparation receipt required');const value=projection(compiler.inspect(source,sourceAuthority.inspectControl(source).actorId,ref.slice(prefix.length)));value.disclosure.recipient_ids=[source.principal];current(source);return Object.freeze({...value,receipt_hash:hash(value)});}
 function propose(source,input){current(source);if(input?.source_ref!==source.id||input.action?.kind!==kind||!source.actors.includes(input.actor_ref))throw new Error('Exact native feature proposal source required');const p=compiler.prepare(source,input.actor_ref,input.action.parameters);return inspect(source,prefix+p.requestRef);}
 return Object.freeze({supports:name=>name===kind,describe:()=>[{kind,version:'1'}],propose,inspect,context(source){current(source);const operations=discover(source);current(source);return {status:'available',operations,effects_committed:false};}});
}

// Exact prior pending-defense receipt plus atomically committed payment.
 // Historical verification deliberately does not re-read spent live defenses.
 export function deliveredPeerPreparation(actionStore,turnStore,c,plan){
  try{
   const r=plan?.input?.effect?.request,t=plan?.prospectiveRequest;
   if(plan?.input?.effect?.kind!=='attack'||r?.campaignId!==c||plan.inputHash!==hash(plan.input))return false;
   if(plan.aggregateDefensePaymentHash){
    const paid=actionStore.readAggregatePeerPreAttackPayment(r),lineage=paid?.preparation;
    if(!lineage||hash(paid)!==plan.aggregateDefensePaymentHash)return false;
    const capture=paid.capture,input={...plan.input,difficulty:Math.min(...capture.cohort.targets.map(v=>v.difficulty))};
    const offer={id:'peer-pre-attack:'+hash([c,r.sourceRef]),campaignId:c,kind:'native_peer_preattack_cohort_offer',request:r,capture,captureHash:hash(capture),executionAuthority:false,effectsCommitted:false,publicationAuthority:false,planInput:input,planInputHash:hash(input)};
    const value={receipt_ref:'pc-no-roll:peer-preattack:'+hash([c,r.sourceRef]),operation:'owner_attack_preparation_pending',status:'awaiting_defense',source_ref:r.sourceRef,source_revision:r.sourceRevision,actor_ref:r.actorId,offer_hash:hash(offer),effects_committed:false,activation_authorized:false,disclosure:{recipient_ids:[plan.ownerUserId],npc_knowledge:false}};
    const proof=readDeliveredNarrative(turnStore,c,r.sourceRef),turn=turnStore.inspectNative(c,r.sourceRef);
    return paid.inputHash===hash(input)&&t.sourceRef===r.sourceRef&&t.sourceRevision===r.sourceRevision&&t.actorId===r.actorId&&t.ownerUserId===plan.ownerUserId&&t.difficulty===plan.input.difficulty&&lineage.offerHash===hash(offer)&&lineage.receiptRef===value.receipt_ref&&lineage.receiptHash===hash(value)&&lineage.deliveryHash===proof.receiptHash&&proof.revision===r.sourceRevision&&proof.audience.campaign===c&&proof.audience.scene===r.sceneId&&proof.audience.source_ref===r.sourceRef&&hash(proof.audience.recipients)===hash([plan.ownerUserId])&&proof.delivery.mode==='private'&&turn.data.draft.receiptDependencies.some(d=>d.receiptRef===lineage.receiptRef&&d.receiptHash===lineage.receiptHash);
   }
   if(!r.peerTargetRef)return false;
   const paid=actionStore.readPeerPreAttackPayment(r),lineage=paid?.preparation;
   if(!lineage)return false;
   const terms=paid.review.terms,modifier=paid.deathRef&&terms.preAttackDefense.kind==='evasion_armor_score'?peerAttackDefenseRollTerms({evasion:terms.evasion,advantage:0,disadvantage:0,preAttackDefense:terms.preAttackDefense},paid.choice.decision):paid.modifier;
   const input={...plan.input,difficulty:paid.review.terms.evasion},offer={id:'peer-pre-attack:'+hash([c,r.sourceRef]),campaignId:c,kind:'native_peer_preattack_offer',request:r,review:paid.review,reviewHash:paid.reviewHash,planInput:input,planInputHash:hash(input),executionAuthority:false,effectsCommitted:false,publicationAuthority:false};
   const value={receipt_ref:'pc-no-roll:peer-preattack:'+hash([c,r.sourceRef]),operation:'owner_attack_preparation_pending',status:'awaiting_defense',source_ref:r.sourceRef,source_revision:r.sourceRevision,actor_ref:r.actorId,offer_hash:hash(offer),effects_committed:false,activation_authorized:false,disclosure:{recipient_ids:[plan.ownerUserId],npc_knowledge:false}};
   const proof=readDeliveredNarrative(turnStore,c,r.sourceRef),turn=turnStore.inspectNative(c,r.sourceRef);
   return t.sourceRef===r.sourceRef&&t.sourceRevision===r.sourceRevision&&t.actorId===r.actorId&&t.ownerUserId===plan.ownerUserId&&t.difficulty===modifier.difficulty&&plan.input.difficulty===t.difficulty&&lineage.offerHash===hash(offer)&&lineage.receiptRef===value.receipt_ref&&lineage.receiptHash===hash(value)&&lineage.deliveryHash===proof.receiptHash&&proof.revision===r.sourceRevision&&proof.audience.campaign===c&&proof.audience.scene===r.sceneId&&proof.audience.source_ref===r.sourceRef&&hash(proof.audience.recipients)===hash([plan.ownerUserId])&&proof.delivery.mode==='private'&&turn.data.draft.receiptDependencies.some(d=>d.receiptRef===lineage.receiptRef&&d.receiptHash===lineage.receiptHash);
  }catch{return false;}
 }

 // Replacement notices inherit the original delivered proposal, never a new
// model action. Verify the bounded immutable native replacement chain.
export function deliveredFeaturePreparation(actionStore,turnStore,c,q){
 const request=actionStore.rolls.readRequest(c,q),turn=request&&turnStore.inspectNative(c,request.sourceRef);
 if(turn?.status!=='published'||turn.revision!==request.sourceRevision||turn.data.authorization?.kind!=='narrative')return false;
 const dependencies=turn.data.draft.receiptDependencies??[];
  if(actionStore.readNativeOwnerActionRollBinding?.(c,q)){
  const plan=actionStore.readNativeOwnerActionRollPlan(c,request.sourceRef);if(!plan)return false;
  const root=plan.prospectiveRequest.id;let ref=q,depth=0;
  while(ref!==root&&depth++<16){const prior=actionStore.readNativeOwnerActionPredecessor(c,ref);if(!prior||prior.rootRequestRef!==root||prior.sourceRef!==request.sourceRef||prior.sourceRevision!==request.sourceRevision)return false;ref=prior.oldRequestRef;}
  return ref===root&&(dependencies.some(d=>d.receiptRef==='pc-no-roll:roll-plan:'+root&&d.receiptHash===ownerRollPlanProjection(plan).receipt_hash)||deliveredPeerPreparation(actionStore,turnStore,c,plan));
 }
 let ref=q,depth=0,expectedRoot=null;
 while(depth<=16){
  if(dependencies.some(d=>d.receiptRef===prefix+ref))return expectedRoot===null||expectedRoot===ref;
  const row=actionStore.readFeatureRollPredecessor?.(c,ref);
  if(!row||row.newRequestRef!==ref||row.sourceRef!==request.sourceRef||row.sourceRevision!==request.sourceRevision||row.actorId!==request.actorId||row.ownerUserId!==request.ownerUserId||row.sceneId!==request.sceneId||row.effectsCommitted!==false||expectedRoot!==null&&row.rootRequestRef!==expectedRoot)return false;
  expectedRoot=row.rootRequestRef;ref=row.oldRequestRef;depth++;
 }
 return false;
}
