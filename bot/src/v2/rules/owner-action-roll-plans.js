// Rule reference (native audit):
// SRD 2.0 pp. 47-49: action/reaction roll procedure, Duality, modifiers, Hope/Fear
// pp. 86-90: GM rolls and Difficulty. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7: owner control and dice integrity.
import {ownerAudience,actingOwnerAudience} from './shared-owner-audience.js';
import {verifyConditionWindowPair} from './condition-window-proof.js';
import {inspectOwnerNoRoll} from './owner-no-roll-adjudication.js';
import {readDeliveredNarrative} from '../publication-memory.js';
import {createOwnerClearanceHistory} from './owner-clearance-continuation.js';
import {equipmentContextualRollOptions} from './narrative-equipment-use.js';
import {helpCostKey,helpDrawKey,helperDiceFromTerms,captureHelpAuthorization,verifyPaidHelp} from './owner-help-terms.js';
import {secondaryWeaponBonus} from './srd-secondary-weapon-profiles.js';
import {helpRulingStackKey} from './help-disadvantage-policy.js';
import {postHitPaymentAvailable} from './native-resource-plan.js';
import {verifyHpClearRider} from './equipment-recovery-trigger.js';
import {ownerContextualTermReader} from './owner-contextual-odds.js';
import {hostileAttackPlan,movementAfterForcedEffect,derivePostHitCostOption,postHitCostOption,postHitCostDecisions,postHitCostSelected,selectedHitResourceCost,postHitCostSelectionAvailable,postHitAttackRequest,verifyOwnerRolledEffect,verifyInterruptedActionReAdjudication,verifyPaidModifierTransition,inheritedHelpRefs,paidOwnerModifierRefs as paidRefs} from './owner-rolled-effect.js';
import {createOwnerRollEvidence} from './owner-roll-evidence.js';
import {projectAttackResult} from './equipment-attack-trigger.js';
import {pendingExperienceWaivers,experienceIdentity} from './equipment-trigger-history.js';
import {experienceCostKey as costKey,sheetExperience,inspectPaidExperienceModifier,commitOwnerExperiencePayment} from './owner-experience-payment.js';
import {createHash} from 'node:crypto';
import {createRollTermsReader} from './roll-terms.js';
import {createOrdinaryRollPreparation} from './ordinary-roll-preparation.js';
import {attackPreRollPayment,sourceWeaponDamageRule,paidWeaponTraitOptions} from './pc-attack.js';
import {armorSilentMovementBonus,armorActionTravelBands,armorConditionImmunity} from './srd-armor-profiles.js';
import {weaponArmorSlotChange} from './weapon-static-attributes.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
// SRD p. 60: bind a paid trait option to an ordinary non-attack Action
// Roll without changing the movement, recovery or project request shape.
const paymentRequest=input=>input.paidTraitBonus?{...input.effect.request,paidTraitBonus:input.paidTraitBonus}:input.effect.request;
// SRD pp. 47-49: a fiction-only Action Roll resolves the agreed stakes with no intrinsic state patch.
const fictionOnlyEffect=kind=>kind==='equipment_context'||kind==='ordinary';
function validEffect(effect){
 if(!['movement','condition_recovery','attack','project','equipment_context','ordinary'].includes(effect?.kind))return false;
 if(exact(effect,'kind,request'))return true;
 if(effect.kind==='project'||fictionOnlyEffect(effect.kind))return false;
 // SRD p. 51: ordinary Close travel may accompany another Action Roll.
 if(effect.kind==='movement')return exact(effect,'kind,moveSilently,request')&&effect.moveSilently===true||exact(effect,'incidental,kind,request')&&effect.incidental===true&&['Melee','Very Close','Close','Far'].includes(effect.request.distance);
 // SRD p. 51: for travel after a possible pull/push, the GM adjudicates
 // the destination from both possible starting positions in advance.
 return Boolean(effect.movement)&&(effect.kind==='attack'&&exact(effect,'kind,movement,movementAfter,movementHitBands,request')&&effect.movementAfter===true&&!!effect.request.forcedMovement&&Array.isArray(effect.movementHitBands)&&effect.movementHitBands.length===effect.movement.updates.length&&effect.movementHitBands.every(v=>['Melee','Very Close','Close','Far','Very Far'].includes(v))||exact(effect,'kind,movement,request')||
  exact(effect,'kind,movement,movementAfter,request')&&effect.movementAfter===true||
  effect.kind==='condition_recovery'&&exact(effect,'kind,movement,movementAfter,movementOnSuccess,request')&&effect.movementAfter===true&&effect.movementOnSuccess===true);
}
/** Non-executable, immutable GM intent and prospective success effect.
 * Reuse native no-effect previews and the ordinary sheet/terms compiler.
 * Activation is a separate native operation; no model-callable permission. */
export function createOwnerActionRollPlans({db,tx,verifyRecoveredEntropy=()=>{},rollStore,readPcLife,standingFullHpReady=()=>false,inspectPostHitInterruption=()=>null,readNativeWindow,inspectDeliveredCondition,previewMovement,previewClear,commitMovement,commitClear,pcAttack=null,projectRolls,successStress,settleThrow,readThrow,prepareRequest,withdrawOwnerRoll,readAction,transition,commitActionRoll,readEncounter,inspectPass,readTraitConsumableModifier}){
 const read=(c,key)=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key);return row?JSON.parse(row.data):null;};
 const key=(c,s)=>'owner-action-plan:'+hash([c,s]);
 function inheritedCost(c,v,prefix){if(!exact(v,'hash,id')||!id(v.id)||!v.id.startsWith(prefix))throw Error('Exact inherited paid modifier reference required');const row=read(c,v.id);if(!row||hash(row)!==v.hash)throw Error('Exact inherited paid modifier receipt required');return row;}
 // SRD Reliable: +1 to attack rolls with that weapon, as a native flat modifier.
 function modifiers(input,o,ref,compulsory=[]){
  const base=baseModifiers(input,o,ref),{request}=input.effect,weapon=input.effect.kind==='attack'?request.weapon:null;
  const thrown=request.thrown===true;
  // SRD Trusty: an equipped secondary weapon adds +1 to primary weapon attack rolls.
  const slot=weapon&&!thrown?secondaryWeaponBonus(o.readActorSnapshot(request.campaignId,request.actorId)?.data,weapon):null,trusty=slot?.attack?slot:null;
  // SRD 2.0 p. 73 and Modern Equipment, Armor: the qualified roll to move
  // silently gets Quiet both at preparation and when reading the live roll terms.
  const quietArmor=input.effect.moveSilently?armorSilentMovementBonus(o.readActorSnapshot(request.campaignId,request.actorId)?.data):null;
  const quiet=quietArmor?{id:'armor-movement:'+hash(ref),revision:'1',stackKey:'armor:quiet',
   kind:'flat',amount:quietArmor.amount,evidenceHash:hash([quietArmor,request.sourceRef,request.sourceRevision])}:null;
  // Veiled City Modern Equipment: printed contextual gear uses the standard
  // SRD p. 49 advantage term; the exact item and declaration are revalidated.
  let gear=null;
  if(input.effect.kind==='equipment_context'){
   const matches=equipmentContextualRollOptions(o.readActorSnapshot(request.campaignId,request.actorId)?.data?.inventory).filter(v=>v.itemId===request.itemId);
   if(matches.length!==1)throw Error('Exact carried contextual roll equipment required');
   gear={id:'equipment-context-odds:'+hash(ref),revision:'1',stackKey:'equipment:context-odds',kind:'advantage',amount:1,evidenceHash:hash([matches[0],request.sourceRef,request.sourceRevision,input.declaration])};
  }
  const rows=[...(gear?[gear]:[]),...(!thrown&&weapon?.features?.includes('Reliable')?[{id:'weapon-feature:reliable:'+hash(ref),revision:'1',stackKey:'weapon:reliable',kind:'flat',amount:1,evidenceHash:hash(weapon)}]:[]),
   ...(trusty?[{id:'weapon-feature:trusty:'+hash(ref),revision:'1',stackKey:'weapon:trusty',kind:'flat',amount:trusty.attack,evidenceHash:hash([weapon,trusty.itemHash])}]:[]),
   ...(quiet?[quiet]:[]),...compulsory];
  if(!rows.length)return base;
  const ids=rows.map(r=>r.id);
  return {refs:[...base.refs,...ids],readMandatoryRefs:(s,a,actor)=>[...base.readMandatoryRefs(s,a,actor),...ids],inspectModifier:(s,a,r,actor)=>{const row=rows.find(v=>v.id===r);return row?{...row}:base.inspectModifier(s,a,r,actor);}};
 }
 function baseModifiers(input,o,ref){
  const contextual=ownerContextualTermReader(input,o,ref),c=input.effect.request.campaignId,paid=read(c,costKey(ref));
  const directHelp=read(c,helpCostKey(ref));
  if(paid&&directHelp)throw Error('One new paid modifier per replacement required');
  if(!paid&&!directHelp)return contextual;
  const inherited=paid?.inherited??directHelp?.inherited??[];
  if(!Array.isArray(inherited)||inherited.length>(paid?15:16))throw Error('Bounded inherited paid Experiences required');
  const costs=[...inherited.map(v=>inheritedCost(c,v,'owner-action-experience:')),...(paid?[paid]:[])];
  const inheritedHelps=inheritedHelpRefs(paid??directHelp);if(inheritedHelps.length>15)throw Error('Bounded inherited Help receipts required');
  const helps=[...inheritedHelps.map(v=>inheritedCost(c,v,'owner-action-help:')),...(directHelp?[directHelp]:[])];
  if(new Set(helps.map(v=>v.authorization.approval.helperActorId)).size!==helps.length||new Set(helps.map(v=>v.authorization.approval.helperOwnerUserId)).size!==helps.length)throw Error('One paid Help per independent helper required');
  const inspectHelp=(help,s,a,actor)=>{
   if(!verifyPaidHelp(read,c,help.planRef,help)||help===directHelp&&help.planRef!==ref||help.authorization.approval.recipientActorId!==actor.actorId||help.authorization.approval.recipientOwnerUserId!==s.principal||help.sourceRef!==s.id||help.sourceRevision!==s.revision||help.controlRevision!==actor.controlRevision)throw Error('Exact paid native Help evidence required');
   return {id:help.id,revision:hash(help),stackKey:helpRulingStackKey(help.planRef,help.authorization.approval.oddsRuling),kind:'helper',amount:help.face,evidenceHash:hash(help)};
  };
  const inspect=(row,s,a,actor)=>inspectPaidExperienceModifier(db,c,row,s,actor,row===paid?ref:null);
  return {refs:[...contextual.refs,...costs.map(row=>row.id),...helps.map(row=>row.id)],readMandatoryRefs:(s,a,actor)=>[...contextual.readMandatoryRefs(s,a,actor),...costs.map(row=>inspect(row,s,a,actor).id),...helps.map(row=>inspectHelp(row,s,a,actor).id)],inspectModifier:(s,a,r,actor)=>{const row=costs.find(v=>v.id===r);const help=helps.find(v=>v.id===r);return row?inspect(row,s,a,actor):help?inspectHelp(help,s,a,actor):contextual.inspectModifier(s,a,r,actor);}};
 }
 // SRD 2.0 p. 51: ordinary Close movement may accompany another action roll.
 function capture(input,o,qRef=null,planId=null,bound=false){
  o.check();
  const {paidTraitBonus:ordinaryBoost,...baseInput}=input??{};
  if(Object.hasOwn(input??{},'paidTraitBonus')&&(!ordinaryBoost||input.effect?.kind==='attack')||!(exact(baseInput,'declaration,difficulty,effect,stakes,trait')||exact(baseInput,'contextual,declaration,difficulty,effect,stakes,trait')&&input.contextual||exact(baseInput,'declaration,difficulty,effect,experienceOffer,stakes,trait')&&input.experienceOffer||exact(baseInput,'contextual,declaration,difficulty,effect,experienceOffer,stakes,trait')&&input.contextual&&input.experienceOffer)||typeof input.declaration!=='string'||!input.declaration.trim()||!Number.isSafeInteger(input.difficulty)||input.difficulty<5||input.difficulty>30||typeof input.stakes!=='string'||!input.stakes.trim()||input.stakes.length>2000||!['Agility','Strength','Finesse','Instinct','Presence','Knowledge'].includes(input.trait)||!validEffect(input.effect))throw Error('Closed owner Action Roll plan required');
  const {request:r,movement,movementAfter,movementOnSuccess}=input.effect;
  // SRD pp. 51, 92; Veiled City AGENTS.md PvP: own Close movement
  // after the attack does not invalidate sight used for that prior attack.
  // Before an attack, the changed range still requires fresh GM sight.
  // An exact committed pre-attack movement receipt bridges the initial sight
  // adjudication only for this attack; ordinary subsequent contacts stay stale.
  // SRD pp. 51, 66-69: before-attack movement precedes any hit-triggered rider.
  // A post-hit move needs distinct destination geometry for hit and miss.
  // SRD pp. 51,66-69: non-relocation paid hit riders use the actual
  // attack range (projected approach or starting range before retreat).
  // Compound forced movement still needs distinct adjudicated geometry.
  if(movement&&r?.forcedMovement&&(movementAfter&&!input.effect.movementHitBands||r.successCondition||r.successProficiency||r.successDrain))throw Error('Combined action requires separate current range adjudication');
  if(r?.resolution!=='requires_roll'||![r.campaignId,r.actorId,r.sourceRef,r.sourceRevision].every(id))throw Error('Exact prospective rolled owner effect required');
  const c=r.campaignId,a=r.actorId,source=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),q=input.declaration;
  if(source.text.indexOf(q)<0||source.text.indexOf(q)!==source.text.lastIndexOf(q))throw Error('Exact current declaration evidence required');
  // SRD pp. 51,73: current exact equipment determines bundled travel.
  const sheet=o.readActorSnapshot(c,a)?.data,travelBands=armorActionTravelBands(sheet);
  if(input.effect.incidental&&!travelBands.includes(r.distance))throw Error('Incidental travel exceeds the current Action Roll movement range');
  if(movement&&(!travelBands.includes(movement.distance)||
    ['actorId','campaignId','sceneId','sourceRef','sourceRevision','gmSourceRef','gmSourceRevision','resolution'].some(k=>movement[k]!==r[k])))
   throw Error('Exact bundled movement from the same declaration required');
  // SRD 2.0 pp. 51-52: a move contingent on recovery cannot precede its clearance.
  // Project only the exact condition whose owner-authorized recovery was previewed.
  const recoveryPreview=movementOnSuccess?previewClear(r,o,qRef):null;
  const movementPreview=movement&&previewMovement(movement,o,qRef,recoveryPreview);
  // SRD pp. 47-49: a fiction-only skill roll has no intrinsic state patch.
  // Veiled City Modern Equipment: exact owner, independent GM and item source.
  let equipmentPreview=null;
  if(input.effect.kind==='equipment_context'){
   if(!exact(r,'actorId,campaignId,gmSourceRef,gmSourceRevision,itemId,resolution,sceneId,sourceRef,sourceRevision'))throw Error('Closed contextual equipment terms required');
   // Owner ruling 2026-12-18 (pop-up combat): combat items may be used from a shared party channel.
   inspectOwnerNoRoll(r,o,readPcLife,{preview:true,shared:true});
   const gear=equipmentContextualRollOptions(sheet?.inventory).filter(v=>v.itemId===r.itemId);
   if(gear.length!==1)throw Error('Exact current contextual gear required');
   equipmentPreview={status:'preview',effectsCommitted:false,gear:gear[0]};
  }else if(input.effect.kind==='ordinary'){
   // SRD pp. 47-49: an ordinary trait roll outside an encounter; the same owner and GM source terms, no item.
   if(!exact(r,'actorId,campaignId,gmSourceRef,gmSourceRevision,resolution,sceneId,sourceRef,sourceRevision'))throw Error('Closed ordinary action roll terms required');
   // Owner ruling 2026-12-10: the ordinary roll may come from a shared party channel source.
   inspectOwnerNoRoll(r,o,readPcLife,{preview:true,shared:true,bound});
   equipmentPreview={status:'preview',effectsCommitted:false};
  }
  const heldMixed=input.effect.kind==='attack'&&pcAttack.previewMixedCohort(r,o,qRef);
  if(heldMixed&&(movement||input.experienceOffer||input.contextual))throw Error('Mixed cohort requires separate native continuation qualification');
  const preview=(heldMixed||equipmentPreview)??(input.effect.kind==='project'?projectRolls.preview(r,o):input.effect.kind==='attack'?pcAttack.previewPcAttack(r,{...o,readPcLife,allowProspectiveSuccessCost:true},qRef,movementAfter?undefined:movementPreview?.after):(input.effect.kind==='movement'?previewMovement(r,o,qRef):recoveryPreview??previewClear(r,o,qRef)));
  let forcedFollowup=null;
  if(input.effect.movementHitBands){
   const forced=pcAttack.previewForcedMovement(r,{...o,readPcLife,allowProspectiveSuccessCost:true},qRef);
   if(!forced)throw Error('Exact prospective forced movement required');
   if(!forced.prevented)forcedFollowup=previewMovement(movementAfterForcedEffect(input.effect,forced),o,qRef,null,forced.after);
  }
  if(preview?.status!=='preview'||preview.effectsCommitted!==false)throw Error('Uncommitted prospective effect required');
  // An attack rolls the weapon trait against the target Difficulty (SRD); neither is model-chosen.
  if(input.effect.kind==='attack'&&(input.trait!==preview.trait||input.difficulty!==preview.difficulty))throw Error('Attack trait and Difficulty must match the weapon and target');
  const legacy=o.readHistoricalPcConditionWindow(c,a),native=readNativeWindow(c,a);
  if(legacy?.complete!==true||legacy.family!=='pc_native_condition'||!Array.isArray(legacy.conditions)||native?.complete!==true||native.family!=='native_pc_reaction_condition'||!Array.isArray(native.conditions))throw Error('Complete owner condition terms required');
  verifyConditionWindowPair(native,legacy);
  // Current scoped untargeted trait actions have no compulsory odds
  // from Vulnerable or a movement cap. Unknown active legacy/native
  // conditions remain unqualified, not ignored. Paid Experience is compiled from its native receipt.
  if(legacy.conditions.some(v=>v.status==='active'&&!armorConditionImmunity(sheet,v.data?.condition??v.data?.cause?.condition))||native.conditions.some(v=>v.status==='active'&&!['Vulnerable','Movement Limited','Restrained'].includes(v.condition)&&!v.maxMovement))throw Error('Unsupported active condition for base-trait action plan');
  if(input.effect.kind==='condition_recovery'){const condition=native.conditions.find(v=>v.id===r.conditionRef);if(!condition||inspectDeliveredCondition(c,condition,o)!==true)throw Error('Delivered owner condition required before a recovery roll plan');}
  if(input.experienceOffer&&hash(sheetExperience(o.readActorSnapshot(c,a),input.experienceOffer.name))!==hash(experienceIdentity(input.experienceOffer)))throw Error("Exact GM-approved sheet Experience offer required");
  if(input.experienceOffer?.waiver&&!qRef&&!pendingExperienceWaivers(db,c,a,source.principal).some(v=>hash(v)===hash(input.experienceOffer.waiver)))throw Error('Exact pending Experience waiver required');
  const paidRequest=paymentRequest(input),current=readPcLife(c,a),cost=attackPreRollPayment(paidRequest)&&pcAttack.readPcAttackCost(c,qRef);
  if(ordinaryBoost){
   if(!paidWeaponTraitOptions(o.readActorSnapshot(c,a)?.data,input.trait).some(v=>hash(v)===hash(ordinaryBoost)))throw Error('Exact equipped paid trait bonus required');
   if(!cost&&current.life.stress.current+ordinaryBoost.cost>current.life.stress.max)throw Error('Insufficient Stress slots for paid trait bonus');
  }
  if(cost&&(cost.attemptId!==rollStore.readDiceAttempt(c,qRef)?.id||cost.requestHash!==hash(paidRequest)||cost.afterHash!==hash(current)))
   throw Error('Exact pre-roll weapon cost state required');
  const life=cost?cost.before:current,planRef=planId??key(c,source.id);
  const extension=preview.extending?{id:'weapon-feature:extending:'+hash(planRef),revision:'1',stackKey:'weapon:extending',kind:'flat',
   amount:preview.extending,evidenceHash:hash([r.weapon,preview.rangeHash,preview.extending])}:preview.rangeOdds?{
   id:'weapon-feature:range-odds:'+hash(planRef),revision:'1',stackKey:'weapon:range-odds',kind:preview.rangeOdds,amount:1,evidenceHash:hash([r.weapon,preview.rangeHash,preview.rangeOdds])}:null;
  // SRD pp. 50,52,93: Vulnerable grants advantage on the same attack roll.
  const vulnerable=preview.vulnerableTargetHash?{id:'weapon-feature:target-vulnerable:'+hash(planRef),revision:'1',stackKey:'weapon:target-vulnerable',kind:'advantage',amount:1,evidenceHash:preview.vulnerableTargetHash}:null;
  // SRD p. 61: positional advantage uses the existing roll-term compiler.
  const position=preview.isolation?.advantage?{id:'weapon-feature:position-odds:'+hash(planRef),revision:'1',stackKey:'weapon:position-odds',kind:'advantage',amount:1,evidenceHash:preview.isolation.evidenceHash}:null;
  // SRD p. 76: a qualified Corrector Sprite activation uses the ordinary
  // advantage term, not an added attack die family or forced success.
  const selectedOdds=(preview.equipmentActivations??[preview.equipmentActivation]).find(v=>v?.advantage);
  const activationOdds=selectedOdds?{id:'equipment-activation-odds:'+hash(planRef),revision:'1',stackKey:'equipment:activation-odds',kind:'advantage',amount:1,evidenceHash:hash(selectedOdds)}:null;
  // SRD p. 60: paid equipment trait bonus shares ordinary flat modifiers.
  const boost=preview.paidTraitBonus??ordinaryBoost;
  const paidTrait=boost?{id:'weapon-trait-boost:'+hash(planRef),revision:'1',stackKey:'weapon:paid-trait',kind:'flat',amount:boost.amount,evidenceHash:hash(boost)}:null;
  // SRD pp. 47-49,73: one paid Shifting source, separate from range odds.
  const peerDefense=preview.peerPreAttack?.disadvantage?{id:'peer-pre-attack-odds:'+hash(planRef),revision:'1',stackKey:'armor:peer-pre-attack',kind:'disadvantage',amount:1,evidenceHash:preview.peerPreAttack.receiptHash}:null;
  const odds=modifiers(input,o,planRef,[extension,vulnerable,position,activationOdds,paidTrait,peerDefense].filter(Boolean));
  const adjudication={id:planRef,revision:'1',campaignId:c,sceneId:r.sceneId,actorId:a,sourceRef:source.id,sourceRevision:source.revision,status:'accepted',difficulty:input.difficulty,stakes:input.stakes,trait:input.trait,modifierRefs:odds.refs};
  const termReader=createRollTermsReader({readActorSnapshot:o.readActorSnapshot,readTraitConsumableModifier,...odds});
  const preparation=createOrdinaryRollPreparation({sourceAuthority:o.sourceAuthority,readAdjudication:(campaign,ref)=>campaign===c&&ref===planRef?adjudication:null,readActor:o.readActor,rollStore,termReader});
  const terms=preparation.previewRequest(source,a,{adjudication_ref:planRef});
  const aggregatePayment=heldMixed?pcAttack.readAggregatePeerPreAttackPayment(r):null;
  const plan={id:planRef,kind:'native_owner_action_roll_plan',campaignId:c,sceneId:r.sceneId,actorId:a,ownerUserId:source.principal,input:structuredClone(input),inputHash:hash(input),adjudication,prospectiveRequest:terms,effectPreviewHash:hash(movementPreview?[movementPreview,preview,...(forcedFollowup?[forcedFollowup]:[])]:preview),...(heldMixed?{hostileCohort:heldMixed.hostileCohort}:{}),...(aggregatePayment?{aggregateDefensePaymentHash:hash(aggregatePayment)}:{}),...(preview.recoveredPeerEvidence?{recoveredPeerEvidence:preview.recoveredPeerEvidence}:{}),...(preview.equipmentActivations?{equipmentActivations:preview.equipmentActivations}:preview.equipmentActivation?{equipmentActivation:preview.equipmentActivation}:{}),...(preview.fearHope?{fearHope:preview.fearHope}:{}),...(preview.criticalHpRecovery?{criticalHpRecovery:preview.criticalHpRecovery}:{}),...(preview.successHopeCost?{successHopeCost:preview.successHopeCost}:{}),...(preview.successConditionTarget?{successConditionTarget:preview.successConditionTarget}:{}),...(preview.successStressCost?{successStressCost:preview.successStressCost}:{}),...(preview.successGoldCost?{successGoldCost:preview.successGoldCost}:{}),conditionHash:hash([legacy,native]),lifeHash:hash(life),status:'planned',executionAuthority:false,effectsCommitted:false,publicationAuthority:false};
  if(heldMixed)hostileAttackPlan(plan);
  const election=derivePostHitCostOption(plan);
  if(r.additionalTarget&&r.successCondition&&!election?.target)throw Error('Exact target-bound post-hit election required');
  if(r.forcedMovement&&r.successCondition&&!election?.alternatives&&!election?.payments)throw Error('Exact mutually exclusive hit election required');
  if(plan.successHopeCost&&plan.successStressCost&&!election?.payments)throw Error('Exact independent hit payments required');
  // SRD pp. 49-50,53,62-69: a prospective hit cost may become affordable
  // from the actual Hope/Critical outcome. Never relax pre-roll payment,
  // PvP, or a legacy/unsupported path lacking a private hit election.
  if(!election&&(plan.successHopeCost&&current.hope.hope<plan.successHopeCost.amount||plan.successStressCost&&current.life.stress.max-current.life.stress.current<plan.successStressCost.amount))throw Error('Affordable payment or independent post-hit election required');
  return election?{...plan,successCostReview:election}:plan;
 }
 function inspect(input,o,qRef=null,planId=null,bound=false){
  const inspectCurrent=()=>{
   const first=capture(input,o,qRef,planId,bound);
   if(hash(capture(input,o,qRef,planId,bound))!==hash(first))throw Error('Owner Action Roll plan terms changed');
   return first;
  };
  const {kind,request}=input?.effect??{};
  const multiTarget=kind==='attack'&&(Object.hasOwn(request??{},'additionalTarget')||Object.hasOwn(request??{},'additionalTargets'));
  // Each synchronous inspection rechecks live inputs and ends with a fresh projection.
  return o.withActorReadScope&&(kind==='ordinary'||multiTarget)?o.withActorReadScope(inspectCurrent):inspectCurrent();
 }
 function execute(input,o,preview=false){
  const first=inspect(input,o),signature=hash(first),check=()=>{if(hash(inspect(input,o))!==signature)throw Error('Owner Action Roll plan changed');};
  return tx(check,()=>{
   const previous=read(first.campaignId,first.id);
   if(previous&&hash(previous)!==signature)throw Error('Immutable owner Action Roll plan conflict');
   if(preview)return {...first,status:'preview'};
   if(!previous)db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(first.campaignId,first.id,JSON.stringify(first));
   return previous??first;
  });
 }
 function readPlanAt(c,source,ref){
  if(![c,source,ref].every(id))throw Error('Exact owner Action Roll plan source required');
  const row=read(c,ref);
  if(row&&(row.id!==ref||row.kind!=='native_owner_action_roll_plan'||row.campaignId!==c||row.input?.effect?.request?.sourceRef!==source||row.inputHash!==hash(row.input)||row.status!=='planned'||row.executionAuthority!==false||row.effectsCommitted!==false||row.publicationAuthority!==false))throw Error('Owner Action Roll plan history requires reconciliation');
  if(row?.hostileCohort||row?.executionHold)hostileAttackPlan(row);
  if(row?.hostileCohort||row?.aggregateDefensePaymentHash){
   const paid=pcAttack.readAggregatePeerPreAttackPayment(row.input.effect.request);
   if(paid||row.aggregateDefensePaymentHash){
    if(!paid||!row.hostileCohort||row.aggregateDefensePaymentHash!==hash(paid)||paid.inputHash!==hash({...row.input,difficulty:Math.min(...paid.capture.cohort.targets.map(t=>t.difficulty))}))throw Error('Exact aggregate defense payment and roll-plan ancestry required');
   }
  }
  return row;
 }
 function readPlan(c,source){
  return readPlanAt(c,source,key(c,source));
 }
 const bindingKey=q=>'owner-action-binding:'+hash(q),resultKey=q=>'owner-action-intrinsic:'+hash(q);
 const armed=new Map(),creating=new Map(),drawing=new Map();
 function readBinding(c,q){
  const b=read(c,bindingKey(q));if(!b)return null;
  const p=readPlanAt(c,b.sourceRef,b.planRef??key(c,b.sourceRef));
  if(b.kind!=='native_owner_action_roll_binding'||b.id!==bindingKey(q)||b.campaignId!==c||b.requestRef!==q||!p||p.executionHold||p.prospectiveRequest.id!==q||hash(p)!==b.planHash||b.sourceRevision!==p.adjudication.sourceRevision||b.actorId!==p.actorId||b.ownerUserId!==p.ownerUserId)throw Error('Native owner Action Roll binding ancestry requires reconciliation');
  if(b.planRef&&!creating.has(hash([c,q]))){const v=read(c,predecessorKey(q));if(v?.newRequestRef!==q||v.newBindingHash!==hash(b)||v.sourceRef!==b.sourceRef)throw Error("Native replacement binding requires its immutable predecessor");}
  return b;
 }
 const successorKey=q=>'owner-action-replacement:'+hash(q),predecessorKey=q=>'owner-action-predecessor:'+hash(q);
 function planForRequest(c,q){
  const b=readBinding(c,q);
  return b?readPlanAt(c,b.sourceRef,b.planRef??key(c,b.sourceRef)):null;
 }
 function readPredecessor(c,q){
  const v=read(c,predecessorKey(q));if(!v)return null;
  const pointer=read(c,successorKey(v.oldRequestRef)),old=readBinding(c,v.oldRequestRef),next=readBinding(c,q),withdrawal=read(c,"owner-roll-withdrawal:"+hash([c,v.oldRequestRef]));
  if(v.kind!=='native_owner_action_replacement'||v.id!==predecessorKey(q)||v.campaignId!==c||v.newRequestRef!==q||!old||!next||pointer?.receiptRef!==v.id||pointer.receiptHash!==hash(v)||pointer.newRequestRef!==q||hash(old)!==v.oldBindingHash||hash(next)!==v.newBindingHash||hash(readAction(c,v.oldRequestRef))!==hash(v.oldActionAfter)||old.sourceRef!==next.sourceRef||old.sourceRevision!==next.sourceRevision||old.ownerUserId!==next.ownerUserId||v.sourceRef!==old.sourceRef||v.rootRequestRef!==readPlan(c,old.sourceRef)?.prospectiveRequest.id||v.effectsCommitted!==false||withdrawal?.kind!=="native_owner_roll_withdrawal"||hash(withdrawal)!==v.withdrawalHash||hash(withdrawal.actionAfter)!==hash(v.oldActionAfter)||v.oldActionAfter.status!=="cancelled"||!Number.isSafeInteger(v.depth)||v.depth<1||v.depth>16)throw Error('Exact native owner Action Roll replacement history required');
  const before=planForRequest(c,v.oldRequestRef),after=planForRequest(c,q);if(!verifyPaidModifierTransition(read,c,before.prospectiveRequest,after.prospectiveRequest,v,next.planRef)||v.reAdjudication&&!verifyInterruptedActionReAdjudication(v,before,after)||hash(before.input)!==hash(after.input)&&!verifyInterruptedActionReAdjudication(v,before,after))throw Error('Exact paid Help/Experience modifier or interrupted re-adjudication ancestry required');
  return v;
 }
 function readReplacement(c,q){
  const pointer=read(c,successorKey(q));if(!pointer)return null;
  const v=readPredecessor(c,pointer.newRequestRef);if(v?.oldRequestRef!==q)throw Error('Exact native owner replacement pointer required');return v;
 }
 function interruptionCore(c,q,b,o){
  if(typeof o.readInterruption!=='function'||typeof o.readIncomingDamage!=='function')throw Error('Native completed interruption readers required');
  const row=o.readInterruption(c,q),incoming=row?.incoming,t=incoming?.terms,damage=t&&o.readIncomingDamage(c,t.id),life=readPcLife(c,b.actorId),request=rollStore.readRequest(c,q);
  if(!row||row.terms?.campaignId!==c||row.terms?.requestRef!==q||row.terms?.sceneId!==b.sceneId||row.terms?.actorId!==b.actorId||row.terms?.ownerUserId!==b.ownerUserId||row.publication?.status!=='delivered'||row.publication.messageId!==row.notice?.messageId||row.publication.response?.messageId!==row.notice?.messageId||row.publication.response?.channelId!==rollStore.readDelivery(c,request?.noticeRef)?.channelId||row.notice?.status!=='delivered'||row.notice.kind!=='pre_roll_fear'||row.notice.requestRef!==q||row.notice.bindingHash!==row.bindingHash||hash(row.notice.recipientIds)!==hash([b.ownerUserId])||row.status!=='completed'||!row.completion||row.completion.originalActionBlocked!==false||row.completion.requiresOriginalActionReview!==true||row.completion.deathOutcomeRef||!incoming||incoming.status!=='resolved'||incoming.result?.roll?.success!==true||incoming.result?.id!==t?.id+':roll'||incoming.result?.requestRef!==q||incoming.result?.attackRef!==t?.id||incoming.result?.decisionRef!==t?.decisionRef||incoming.result?.termsHash!==incoming.termsHash||incoming.termsHash!==hash(t)||!t||row.terms?.decisionRef!==t.decisionRef||row.terms?.npcId!==t.npcId||t.campaignId!==c||t.requestRef!==q||t.sceneId!==b.sceneId||t.actorId!==b.actorId||t.ownerUserId!==b.ownerUserId||t.sourceRef!==b.sourceRef||t.sourceRevision!==b.sourceRevision||!damage||damage.kind!=='incoming_damage'||damage.id!=='incoming-damage:'+t.id||damage.request?.campaignId!==c||damage.request?.attackRef!==t.id||damage.request?.expectedRevision!==damage.before?.revision||damage.after?.revision!==damage.before?.revision+1||damage.outcome?.effectsCommitted!==true||damage.outcome?.deathChoiceRequired===true||damage.attack?.id!==t.id||damage.attack?.resultRef!==incoming.result.id||damage.attack?.resultHash!==hash(incoming.result)||damage.attack?.termsHash!==incoming.termsHash||damage.attack?.actorId!==b.actorId||damage.attack?.ownerUserId!==b.ownerUserId||damage.attack?.controlRevision!==request?.controlRevision||damage.attack?.sceneId!==b.sceneId||damage.attack?.sourceRef!==b.sourceRef||damage.attack?.sourceRevision!==b.sourceRevision||damage.ownerChoice?.actorId!==b.actorId||damage.ownerChoice?.ownerUserId!==b.ownerUserId||damage.ownerChoice?.controlRevision!==request?.controlRevision||row.completion.damageRef!==damage.id||row.completion.damageHash!==hash(damage)||!life||life.life?.status!=='active'||life.defenses?.hp?.current<1||hash(life.defenses)!==hash(damage.after))throw Error('Exact completed nonlethal Fear hit and post-hit life evidence required');
  const reaction=inspectPostHitInterruption(c,q,o.knowledgeStore);
  return {row,damage,life,...(reaction?{postHitReaction:reaction}:{})};
 }
 function interruptedSnapshot(c,q,o){
  const b=readBinding(c,q),p=b&&planForRequest(c,q),r=rollStore.readRequest(c,q),a=readAction(c,q),hold=rollStore.readFearHold(c,q);
  if(!b||!p||!r||!a||hold?.status!=='held'||hold.campaignId!==c||hold.requestRef!==q||hold.decisionRef!==o.readInterruption?.(c,q)?.terms?.decisionRef||a.status!=='awaiting_player_roll'||a.effectsCommitted!==false||a.campaignId!==c||a.actorId!==b.actorId||a.ownerUserId!==b.ownerUserId||a.sceneId!==b.sceneId||a.sourceRef!==b.sourceRef||a.sourceRevision!==b.sourceRevision||r.status!=='awaiting_player_roll'||r.actorId!==b.actorId||r.ownerUserId!==b.ownerUserId||r.sceneId!==b.sceneId||r.sourceRef!==b.sourceRef||r.sourceRevision!==b.sourceRevision||hash({...r,status:'awaiting_notice'})!==hash({...p.prospectiveRequest,status:'awaiting_notice'})||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||readReplacement(c,q)||r.experience!==0||helperDiceFromTerms(r).length)throw Error('Exact interrupted unrolled owner action without paid modifiers required');
  return {b,p,r,a,hold,core:interruptionCore(c,q,b,o),interruptionRef:o.readInterruption(c,q).incoming.terms.id};
 }
 // SRD pp.47-50,73-74: a defender's election and paid preparation bind
 // the original attack, not a newly compiled roll or another Help claim.
 function requireReplaceablePeerPreparation(p){
  const r=p?.input?.effect?.request;
  if(p?.input?.effect?.kind==='attack'&&(p.aggregateDefensePaymentHash||r?.peerTargetRef&&pcAttack?.readPeerPreAttackPayment(r)?.preparation))throw Error('Paid peer defense requires a fresh declaration');
 }
 // Recompile printed terms, one authorized paid modifier, or an exact completed-interruption re-adjudication.
 function replace(c,q,owner,o,experience=null,help=null,renewal=null){
  const old=readBinding(c,q),p=planForRequest(c,q),r=rollStore.readRequest(c,q);
  if(!old||!p||!r||owner.actorId!==old.actorId||owner.ownerUserId!==old.ownerUserId||owner.sceneId!==old.sceneId||owner.controlRevision!==r.controlRevision||!id(owner.interactionId))throw Error('Exact current private owner replacement required');
  const prior=readReplacement(c,q);if(prior)return prior;requireReplaceablePeerPreparation(p);if(renewal&&(experience||help||r.experience||helperDiceFromTerms(r).length))throw Error('Interrupted re-adjudication cannot silently carry or change paid modifiers');if((p.prospectiveRequest.experience||helperDiceFromTerms(p.prospectiveRequest).length)&&!experience&&!help&&!renewal)throw Error("Paid modifier replacement requires separate adjudication");
  let interrupted=null,replacementInput=p.input;
  if(renewal){
   if(!exact(renewal,'decision,decisionHash,input,interruptionHash,interruptionRef')||!exact(renewal.decision,'decision,difficulty,stakes')||renewal.decision.decision!=='continue'||renewal.decisionHash!==hash(renewal.decision)||typeof renewal.interruptionRef!=='string'||!renewal.interruptionRef||typeof renewal.interruptionHash!=='string'||!/^[a-f0-9]{64}$/.test(renewal.interruptionHash))throw Error('Exact completed-interruption GM re-adjudication required');
   interrupted=interruptedSnapshot(c,q,o);if(renewal.interruptionRef!==interrupted.interruptionRef||renewal.interruptionHash!==hash(interrupted.core))throw Error('Current completed interruption evidence changed');
   const {difficulty:oldDifficulty,stakes:oldStakes,...oldRest}=p.input,{difficulty:newDifficulty,stakes:newStakes,...newRest}=renewal.input;
   if(hash(oldRest)!==hash(newRest)||renewal.decision.difficulty!==newDifficulty||renewal.decision.stakes!==newStakes||!Number.isSafeInteger(newDifficulty)||newDifficulty<5||newDifficulty>30||typeof newStakes!=='string'||!newStakes.trim()||newStakes.length>2000)throw Error('Re-adjudication may only change Difficulty and fictional stakes for the same attempt');
   replacementInput=renewal.input;
  }
  const root=readPlan(c,old.sourceRef),previous=readPredecessor(c,q),depth=(previous?.depth??0)+1;
  if(depth>16)throw Error('Native owner Action Roll replacement history requires curation');
  const ref='owner-action-plan:'+hash([c,old.sourceRef,q]);
  let receipt=null,initial=null;
  const check=()=>{o.check();help?.checkConsent();if(renewal&&hash(interruptionCore(c,q,old,o))!==hash(interrupted.core))throw Error('Completed interruption or post-hit life evidence changed');if(receipt){if(hash(readReplacement(c,q))!==hash(receipt))throw Error('Native replacement changed');currentBinding(c,receipt.newRequestRef,o);}else if(initial&&(hash(readAction(c,q))!==hash(initial)||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||(renewal?rollStore.readFearHold(c,q)?.status!=='held':rollStore.readFearHold(c,q)||readReplacement(c,q))))throw Error('Original owner Action Roll changed');};
  return tx(check,()=>{
   const a=readAction(c,q),notice=rollStore.readDelivery(c,r.noticeRef),hold=rollStore.readFearHold(c,q);
   if(a?.status!=='awaiting_player_roll'||a.effectsCommitted!==false||r.status!=='awaiting_player_roll'||notice?.status!=='delivered'||notice.termHash!==r.termProof.hash||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||(renewal?hold?.status!=='held'||hash(interruptionCore(c,q,old,o))!==hash(interrupted.core):hold)||readReplacement(c,q))throw Error('Only delivered unrolled owner Action Roll with exact replacement evidence may be replaced');
   initial=a;
   let fresh=inspect(replacementInput,o,q,renewal?ref:r.experience||helperDiceFromTerms(r).length?p.id:ref),next=fresh.prospectiveRequest;
   if(renewal){if(fresh.lifeHash!==hash(interrupted.core.life)||next.controlRevision!==r.controlRevision||next.modifier!==r.modifier||next.experience!==r.experience||next.advantage!==r.advantage||next.disadvantage!==r.disadvantage||hash(next.termProof.modifiers)!==hash(r.termProof.modifiers))throw Error('Exact current interrupted owner terms and modifiers required');}
   else if(fresh.lifeHash!==p.lifeHash||fresh.conditionHash!==p.conditionHash||fresh.effectPreviewHash!==p.effectPreviewHash||next.controlRevision!==r.controlRevision||!experience&&!help&&!['modifier','experience','advantage','disadvantage'].some(k=>next[k]!==r[k])||(experience||help)&&['modifier','experience','advantage','disadvantage'].some(k=>next[k]!==r[k]))throw Error('Changed printed roll terms without changed fictional stakes required');
   const pass=renewal?null:inspectPass(c,q,o);check();help?.current();
   const withdrawal=withdrawOwnerRoll(c,q,owner,{check:o.check,knowledgeStore:o.knowledgeStore});
   initial=null;
   let paid=null,helpPaid=null;
   if(experience){
    const source=o.sourceAuthority.inspectReference(old.sourceRef,old.sourceRevision),actor=o.readActorSnapshot(c,old.actorId),approval=o.readExperienceApproval?.(owner.interactionId);
    const inherited=paidRefs(r,'experience'),inheritedHelps=paidRefs(r,'helper');
    paid=commitOwnerExperiencePayment(db,{c,q,ref,old,r,owner,source,actor,experience,approval,inherited,inheritedHelps,readPcLife});
    fresh=inspect(p.input,o,q,ref);next=fresh.prospectiveRequest;
    if(fresh.conditionHash!==p.conditionHash||fresh.effectPreviewHash!==p.effectPreviewHash||next.experience!==r.experience+paid.experience.amount||hash(helperDiceFromTerms(next))!==hash(helperDiceFromTerms(r))||hash(readPcLife(c,old.actorId).hope)!==hash(paid.afterHope))throw Error('Exact paid Experience replacement terms required');
   }
   if(help){
    const {authorization,face,claim}=help,drawRef=helpDrawKey(q),payer=authorization.approval.helperActorId;
    if(hash(read(c,drawRef))!==hash(claim)||claim.status!=='claimed'||claim.authorizationHash!==hash(authorization)||hash(readPcLife(c,payer))!==authorization.helperLifeHash||!Number.isSafeInteger(face)||face<1||face>6)throw Error('Exact claimed native Help die required');
    const inherited=paidRefs(r,'experience'),inheritedHelps=paidRefs(r,'helper');
    helpPaid={id:helpCostKey(ref),kind:'native_owner_action_help',campaignId:c,planRef:ref,sourceRef:old.sourceRef,sourceRevision:old.sourceRevision,controlRevision:r.controlRevision,drawRef,authorization,face,hopeSpent:1,beforeHope:authorization.beforeHope,afterHope:authorization.afterHope,effectsCommitted:true,...(inherited.length?{inherited}:{}),...(inheritedHelps.length?{inheritedHelps}:{})};
    db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(helpPaid.afterHope),c,payer);
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,helpPaid.id,JSON.stringify(helpPaid));
    db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...claim,status:'recorded',face,costRef:helpPaid.id}),c,drawRef);
    fresh=inspect(p.input,o,q,ref);next=fresh.prospectiveRequest;
    if(fresh.lifeHash!==p.lifeHash||fresh.conditionHash!==p.conditionHash||fresh.effectPreviewHash!==p.effectPreviewHash||next.experience!==r.experience||hash(helperDiceFromTerms(next))!==hash([...helperDiceFromTerms(r),face])||hash(readPcLife(c,payer).hope)!==hash(helpPaid.afterHope))throw Error('Exact paid Help replacement terms required');
   }
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,ref,JSON.stringify(fresh));
   const prepared=activatePlan(fresh,o);
   receipt={id:predecessorKey(next.id),kind:'native_owner_action_replacement',campaignId:c,sourceRef:old.sourceRef,sourceRevision:old.sourceRevision,sceneId:old.sceneId,actorId:old.actorId,ownerUserId:old.ownerUserId,interactionId:owner.interactionId,oldRequestRef:q,newRequestRef:next.id,rootRequestRef:root.prospectiveRequest.id,depth,oldBindingHash:hash(old),newBindingHash:hash(prepared.binding),oldActionAfter:withdrawal.actionAfter,withdrawalHash:hash(withdrawal),priorPass:pass,...(renewal?{reAdjudication:{kind:'completed_fear_hit',interruptionRef:renewal.interruptionRef,interruptionHash:renewal.interruptionHash,decisionHash:renewal.decisionHash,oldInputHash:hash(p.input),newInputHash:hash(fresh.input)}}:{}),...(paid?{experienceRef:paid.id,experienceHash:hash(paid)}:{}),...(helpPaid?{helpRef:helpPaid.id,helpHash:hash(helpPaid)}:{}),effectsCommitted:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,successorKey(q),JSON.stringify({receiptRef:receipt.id,receiptHash:hash(receipt),newRequestRef:next.id}));
   return receipt;
  });
 }
 // Native Help: transport must supply two independently observed
 // choices, qualified contextual delivery
 // and cross-audience consent.
 function replaceWithHelp(c,q,owner,offerRef,o){
  const b=readBinding(c,q),r=rollStore.readRequest(c,q),p=planForRequest(c,q),prior=readReplacement(c,q);
  if(!b||!r||!p||!id(offerRef)||owner.actorId!==b.actorId||owner.ownerUserId!==b.ownerUserId||owner.sceneId!==b.sceneId||owner.controlRevision!==r.controlRevision||!id(owner.interactionId)||typeof o.rng!=='function')throw Error('Exact native Help replacement owner required');
  if(prior){
   const paid=prior.helpRef&&read(c,prior.helpRef);
   if(!paid||prior.interactionId!==owner.interactionId||paid.authorization.approval.id!==offerRef)throw Error('Original action already replaced');
   return prior;
  }
  requireReplaceablePeerPreparation(p);
  const drawRef=helpDrawKey(q);
  function capture(){
   const {a}=currentBinding(c,q,o),notice=rollStore.readDelivery(c,r.noticeRef),pub=rollStore.readNoticePublication(c,q);
   if(a.status!=='awaiting_player_roll'||a.effectsCommitted!==false||r.status!=='awaiting_player_roll'||notice?.status!=='delivered'||pub?.status!=='delivered'||notice.termHash!==r.termProof.hash||pub.response?.messageId!==notice.messageId||hash(notice.recipientIds)!==hash([b.ownerUserId])||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||rollStore.readFearHold(c,q))throw Error('One eligible uninterrupted Help target required');
   inspectPass(c,q,o);
   const authorization=captureHelpAuthorization(c,r,b,owner,offerRef,o,readPcLife,standingFullHpReady),priorHelps=readHelps(c,q);if(priorHelps.some(v=>v.authorization.approval.helperActorId===authorization.approval.helperActorId||v.authorization.approval.helperOwnerUserId===authorization.approval.helperOwnerUserId))throw Error('Distinct independent Help owner required');if(authorization.approval.noticeHash!==hash(notice)||authorization.approval.publicationHash!==hash(pub))throw Error('Exact delivered Help target evidence required');return authorization;
  }
  if((readPredecessor(c,q)?.depth??0)>=16)throw Error('Native owner Action Roll replacement history requires curation');
  const authorization=capture(),signature=hash(authorization),current=()=>{if(hash(capture())!==signature)throw Error('Native Help authorization changed');};
  const checkConsent=()=>{o.check();const a=authorization.approval,s=o.sourceAuthority.inspectReference(a.helperSourceRef,a.helperSourceRevision);if(!o.sourceAuthority.revalidate(s)||hash(o.readHelpApproval(c,offerRef))!==hash(a)||hash(o.readHelpInvitation(c,a.invitationRef))!==hash(authorization.invitation)||authorization.choices.some(v=>hash(o.readHelpChoice(v.choice.interactionId))!==hash(v.choice)||hash(o.readHelpInteraction(v.choice.interactionId))!==hash(v.transport)))throw Error('Native Help consent changed');};
  const claim={id:drawRef,kind:'native_owner_help_draw',campaignId:c,requestRef:q,authorizationHash:signature,status:'claimed',face:null,effectsCommitted:false};
  tx(current,()=>{if(read(c,drawRef))throw Error('Native Help entropy already claimed; no redraw');db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,drawRef,JSON.stringify(claim));});
  let face=null;
  try{
   current();face=o.rng(6);if(!Number.isSafeInteger(face)||face<1||face>6)throw Error('Native helper d6 out of range');
   current();
   return replace(c,q,owner,o,null,{authorization,face,claim,current,checkConsent});
  }catch(error){
   try{tx(()=>{},()=>{if(hash(read(c,drawRef))===hash(claim))db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...claim,status:'held',face:Number.isSafeInteger(face)?face:null}),c,drawRef);});}catch{}
   throw error;
  }
 }
 function checkReplacementChain(c,q,b){
  if(!b.planRef||creating.has(hash([c,q])))return;
  const root=readPlan(c,b.sourceRef)?.prospectiveRequest.id;let ref=q,depth=null;
  for(let i=0;i<16&&ref!==root;i++){
   const row=readPredecessor(c,ref),before=row&&planForRequest(c,row.oldRequestRef),after=planForRequest(c,ref);
   if(!row||row.rootRequestRef!==root||depth!==null&&row.depth!==depth||hash(before?.input)!==hash(after?.input)&&!verifyInterruptedActionReAdjudication(row,before,after))throw Error('Exact bounded owner Action Roll replacement chain required');
   depth=row.depth-1;ref=row.oldRequestRef;
  }
  if(ref!==root||depth!==0)throw Error('Native replacement root requires reconciliation');
 }
 function currentBinding(c,q,o){
  const b=readBinding(c,q),p=b&&readPlanAt(c,b.sourceRef,b.planRef??key(c,b.sourceRef));
  if(!p||hash(inspect(p.input,o,q,p.id,true))!==hash(p))throw Error('Current native owner Action Roll binding required');
  checkReplacementChain(c,q,b);const r=rollStore.readRequest(c,q),a=readAction(c,q);
  if(!r||hash({...r,status:'awaiting_notice'})!==hash({...p.prospectiveRequest,status:'awaiting_notice'})||a?.kind!=='ordinary_roll'||a.sourceRef!==b.sourceRef||a.actorId!==b.actorId||!['awaiting_notice','awaiting_player_roll','ready_to_resolve','awaiting_consequence'].includes(a.status))throw Error('Exact active native owner Action Roll required');
  return {b,p,r,a};
 }
 function arm(c,q,o){const value=currentBinding(c,q,o);armed.set(hash([c,q]),o);return value;}
 // A paid but unactivated preparation is withdrawable without creating a roll.
 function readPreparationWithdrawal(c,sourceRef){
  const p=readPlan(c,sourceRef);if(!p)return null;
  const q=p.prospectiveRequest.id,v=read(c,'owner-roll-withdrawal:'+hash([c,q]));
  if(!v||v.kind==='native_owner_roll_withdrawal')return null;
  const r=p.input?.effect?.request,paid=p.input?.effect?.kind==='attack'&&(pcAttack.readAggregatePeerPreAttackPayment(r)??(r?.peerTargetRef&&pcAttack.readPeerPreAttackPayment(r)));
  if(v.kind!=='native_owner_preparation_withdrawal'||v.id!=='owner-roll-withdrawal:'+hash([c,q])||v.campaignId!==c||v.requestRef!==q||v.sourceRef!==sourceRef||v.planHash!==hash(p)||!paid?.preparation||v.paymentHash!==hash(paid)||v.effectsCommitted!==false||!exact(v.owner,'actorId,controlRevision,interactionId,ownerUserId,sceneId')||!Object.values(v.owner).every(id)||v.owner.actorId!==p.actorId||v.owner.ownerUserId!==p.ownerUserId||v.owner.sceneId!==p.sceneId||v.owner.controlRevision!==p.prospectiveRequest.controlRevision||readBinding(c,q)||readAction(c,q)||rollStore.readRequest(c,q)||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||rollStore.readNoticePublication(c,q))throw Error('Exact withdrawn owner preparation required');
  return v;
 }
 function withdrawPreparation(c,sourceRef,owner,o){
  const p=readPlan(c,sourceRef),r=p?.input?.effect?.request,q=p?.prospectiveRequest?.id,paid=p?.input?.effect?.kind==='attack'&&(pcAttack.readAggregatePeerPreAttackPayment(r)??(r?.peerTargetRef&&pcAttack.readPeerPreAttackPayment(r)));
  if(!paid?.preparation||!exact(owner,'actorId,controlRevision,interactionId,ownerUserId,sceneId')||!Object.values(owner).every(id)||owner.actorId!==p.actorId||owner.ownerUserId!==p.ownerUserId||owner.sceneId!==p.sceneId||owner.controlRevision!==p.prospectiveRequest.controlRevision)throw Error('Exact owned paid preparation required');
  const key='owner-roll-withdrawal:'+hash([c,q]);
  const check=()=>{o.check();const a=o.readActorSnapshot(c,p.actorId);if(!a||a.ownerUserId!==owner.ownerUserId||a.controlRevision!==owner.controlRevision||a.status!=='active'||hash(readPlan(c,sourceRef))!==hash(p)||hash(pcAttack.readAggregatePeerPreAttackPayment(r)??pcAttack.readPeerPreAttackPayment(r))!==hash(paid)||readBinding(c,q)||readAction(c,q)||rollStore.readRequest(c,q)||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||rollStore.readNoticePublication(c,q))throw Error('Current unactivated paid preparation required');};
  return tx(check,()=>{check();const prior=readPreparationWithdrawal(c,sourceRef);if(prior)return prior;const receipt={id:key,kind:'native_owner_preparation_withdrawal',campaignId:c,requestRef:q,sourceRef,planHash:hash(p),paymentHash:hash(paid),owner:structuredClone(owner),effectsCommitted:false};db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,key,JSON.stringify(receipt));return receipt;});
 }
 function activate(c,sourceRef,o){
  const p=readPlan(c,sourceRef);if(!p)throw Error('Saved owner Action Roll plan required');
  return activatePlan(p,o);
 }
 function verifyAggregatePreparation(p,o){
  if(!p?.aggregateDefensePaymentHash)return;
  const paid=pcAttack.readAggregatePeerPreAttackPayment(p.input.effect.request),live=o.aggregateVerification;
  if(!paid?.preparation||hash(paid)!==p.aggregateDefensePaymentHash||typeof live?.validate!=='function'||live.planHash!==hash(p)||live.paymentHash!==hash(paid)||live.requestRef!==p.prospectiveRequest.id)throw Error('Aggregate peer defense requires delivered preparation qualification before activation or entropy');
  live.validate();
 }
 function activatePlan(p,o){
  const c=p.campaignId,sourceRef=p.adjudication.sourceRef;
  if(readPreparationWithdrawal(c,sourceRef))throw Error('Original owner preparation is withdrawn');
  if(p.executionHold)throw Error('Mixed cohort requires native defender settlement qualification before activation');
  verifyAggregatePreparation(p,o);
  const q=p.prospectiveRequest.id,old=readBinding(c,q);
  if(old){arm(c,q,o);return {binding:old,request:rollStore.readRequest(c,q)};}
  const check=()=>{o.check();verifyAggregatePreparation(p,o);if(hash(inspect(p.input,o,q,p.id))!==hash(p))throw Error('Owner Action Roll activation terms changed');};
  const b={id:bindingKey(q),kind:'native_owner_action_roll_binding',campaignId:c,sceneId:p.sceneId,actorId:p.actorId,ownerUserId:p.ownerUserId,sourceRef:p.adjudication.sourceRef,sourceRevision:p.adjudication.sourceRevision,requestRef:q,planHash:hash(p),...(p.id!==key(c,sourceRef)?{planRef:p.id}:{}),effectsCommitted:false};
  const k=hash([c,q]);if(creating.has(k))throw Error('Owner Action Roll activation already in progress');
  try{
   const result=tx(check,()=>{creating.set(k,p.id);const request=prepareRequest(p.prospectiveRequest,{check});db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,b.id,JSON.stringify(b));return {binding:b,request};});
   arm(c,q,o);return result;
  }finally{creating.delete(k);}
 }
 const isPlan=r=>typeof r?.adjudicationRef==='string'&&r.adjudicationRef.startsWith('owner-action-plan:');
 function allowRequest(r){if(!isPlan(r)||!creating.has(hash([r.campaignId,r.id])))return false;const p=readPlanAt(r.campaignId,r.sourceRef,creating.get(hash([r.campaignId,r.id])));return !!p&&hash(p.prospectiveRequest)===hash(r);}
 function validateCurrent(c,q){if(!isPlan(rollStore.readRequest(c,q)))return;const o=armed.get(hash([c,q]));if(!o)throw Error('Owner Action Roll requires current native rebinding');currentBinding(c,q,o);}
 function beforeDraw(c,q,r,attemptRef,choiceBinding){
  if(!isPlan(r))return;
  const d=drawing.get(hash([c,q]));if(!d||hash(d.binding)!==hash(choiceBinding))throw Error('Exact observed owner Action Roll choice required before entropy');
  d.check();
  const p=planForRequest(c,q);
  // SRD p. 76: a limited equipment use is spent in the same observed
  // owner entropy transaction as printed attack costs, even on a miss.
  if(p.equipmentActivation||p.equipmentActivations)pcAttack.claimEquipmentActivation(c,p.actorId,p.ownerUserId,q,attemptRef,p.equipmentActivations??p.equipmentActivation,p.input.effect.request);
   const paid=paymentRequest(p.input);
   if(attackPreRollPayment(paid))pcAttack.payPcAttackCost(paid,q,attemptRef,p.lifeHash);
 }
 function ports(c,q,o){
  const {p}=arm(c,q,o),a=p.adjudication;
  // SRD pp. 59,64: range-specific modifiers are already revalidated by arm().
  const compulsory=p.prospectiveRequest.termProof.modifiers.filter(v=>['weapon:extending','weapon:range-odds','weapon:target-vulnerable','weapon:position-odds','equipment:activation-odds','weapon:paid-trait','armor:peer-pre-attack'].includes(v.stackKey));
  const termReader=createRollTermsReader({readActorSnapshot:o.readActorSnapshot,readTraitConsumableModifier,...modifiers(p.input,o,p.id,compulsory)});
  const readAdjudication=(campaign,ref)=>campaign===c&&ref===a.id?a:null;
  return {termReader,preparation:createOrdinaryRollPreparation({sourceAuthority:o.sourceAuthority,readAdjudication,readActor:o.readActor,rollStore,termReader}),ownerInspector:createOwnerRollEvidence({sourceAuthority:o.sourceAuthority,readAdjudication,readActor:o.readActor,readRequest:rollStore.readRequest,readRoll:rollStore.readRoll,readDelivery:rollStore.readDelivery,termReader,projectResult:(request,result)=>projectAttackResult(db,request,result)})};
 }
 function observed(c,q,choice,o){
  o.check();const b=readBinding(c,q),r=rollStore.readRequest(c,q),notice=r&&rollStore.readDelivery(c,r.noticeRef),source=b&&o.sourceAuthority.inspectReference(b.sourceRef,b.sourceRevision);
  if(!source||!o.sourceAuthority.revalidate(source)||source.principal!==b.ownerUserId||!ownerAudience(source.recipients,b.ownerUserId,readPlan(c,source.id),q,readPredecessor(c,q))||source.scene!==b.sceneId||!source.actors.includes(b.actorId))throw Error('Current private owner Action Roll choice source required');
  if(!b||!r||typeof o.readOwnerRollChoice!=='function'||!choice||hash(o.readOwnerRollChoice(choice.interactionId))!==hash(choice)||choice.purpose!=='owner_roll_choice_evidence'||choice.decision!=='roll'||choice.executionAuthority!==false||choice.campaignId!==c||choice.requestRef!==q||choice.actorId!==b.actorId||choice.ownerUserId!==b.ownerUserId||choice.sourceRef!==b.sourceRef||choice.sourceRevision!==b.sourceRevision||choice.sceneId!==b.sceneId||choice.noticeRef!==notice?.id||choice.noticeMessageId!==notice.messageId||choice.channelId!==notice.channelId||choice.termHash!==r.termProof.hash||choice.requestHash!==hash({...r,status:'awaiting_notice'})||choice.deliveryHash!==hash(notice))throw Error('Exact observed owner Action Roll choice required');
  return {interactionId:choice.interactionId,ownerUserId:choice.ownerUserId,bindingHash:choice.bindingHash};
 }
 function draw(c,q,choice,o){
  if(typeof o.rng!=='function')throw Error('Native RNG authority required');
  verifyRecoveredEntropy(c,q,o);verifyAggregatePreparation(planForRequest(c,q),o);
  const binding=observed(c,q,choice,o),k=hash([c,q]);arm(c,q,o);
  const check=()=>{o.check();verifyRecoveredEntropy(c,q,o);verifyAggregatePreparation(planForRequest(c,q),o);currentBinding(c,q,o);const hold=rollStore.readFearHold(c,q);if(hash(observed(c,q,choice,o))!==hash(binding)||hold&&!["cancelled","completed"].includes(hold.status)||hold?.status==="completed"&&typeof o.readContinuation!=="function")throw Error('Owner Action Roll choice or arbitration changed');const pass=inspectPass(c,q,o),b=readBinding(c,q);if(pass.bindingHash!==hash(b))throw Error('Exact owner Action Roll GM pass required');};
  check();if(drawing.has(k))throw Error('Owner Action Roll draw already active');
  try{drawing.set(k,{binding,check});return rollStore.generateOwnerRoll(c,q,binding,{check,rng:o.rng,readContinuation:o.readContinuation});}finally{drawing.delete(k);}
 }
 // SRD pp. 50,60,66-68: qualify the actual fixed recovery die before
 // electing a hit payment. No resource mutation until native settlement.
 function hitPaymentAvailable(c,q,plan,roll,payment){
  if(payment.target&&roll.duality!=='Critical'&&roll.total<payment.target.difficulty)return false;
  const request=plan.input.effect.request,rule=sourceWeaponDamageRule(request.weapon)?.successRecovery;
  const trigger=rule&&!hostileAttackPlan(plan)&&plan.successCostReview?pcAttack.readRecoveryTrigger(c,q,request):null;
  const successStressClear=trigger?.face===rule?.face&&rule?.resource==='stress'?rule.amount:0;
  return postHitPaymentAvailable(readPcLife(c,plan.actorId),payment.resource,payment.amount,roll.duality,{suppress:hostileAttackPlan(plan),fearHope:plan.fearHope?.amount??0,successStressClear});
 }
 function inspectReview(c,q,o,selectedKind=undefined){
  const initial=rollStore.readOriginalRoll(c,q),plan=planForRequest(c,q);
  if(!initial||plan?.input.effect.kind!=='attack'||read(c,resultKey(q)))return null;
  const request=plan.input.effect.request,rule=sourceWeaponDamageRule(request.weapon),damageTypeChoices=rule?.damageTypeChoices;
  // Veiled City AGENTS.md PvP: no recovery trigger or choice can grant player resources.
  const cost=postHitCostOption(plan); if(!cost&&request.rerollOnMiss!==true&&!damageTypeChoices&&(!rule?.successRecoveryChoice||hostileAttackPlan(plan)))return null;
  const {b}=arm(c,q,o),source=o.sourceAuthority.inspectReference(b.sourceRef,b.sourceRevision);
  const original=o.readOwnerRollChoice(initial.interactionId),binding=observed(c,q,original,o);
  if(initial.interactionBindingHash!==binding.bindingHash)throw Error('Exact original owner roll review evidence required');
  const roll=ports(c,q,o).ownerInspector.inspect(source,{requestRef:q,rollRef:initial.id});
  // SRD pp. 56,59,62,64; Veiled City Otherworldly: the choice follows a successful attack.
  const pending=review=>selectedKind===undefined?rollStore.readReviewChoice(c,q,review.kind??null)?.status!=='recorded':(review.kind??null)===selectedKind;
  if(!roll.success){const review={source,original,roll};return request.rerollOnMiss===true&&pending(review)?review:null;}
  if(damageTypeChoices){const review={source,original,roll,kind:'damage_type',decisions:damageTypeChoices};if(pending(review))return review;}
  if(rule?.successRecoveryChoice&&!hostileAttackPlan(plan)){
   if(selectedKind!==undefined&&selectedKind!=='recovery_resource')return null;
   const trigger=pcAttack.readRecoveryTrigger(c,q,request);
   if(!trigger)return {source,original,roll,kind:'recovery_resource',pendingTrigger:true};
   const review={source,original,roll,kind:'recovery_resource',decisions:trigger.rule.resources,trigger};return trigger.face===trigger.rule.face&&pending(review)?review:null;
  }
  if(cost){
   const fixed=rule?.successRecovery&&!hostileAttackPlan(plan)?pcAttack.readRecoveryTrigger(c,q,request):null;
   if(rule?.successRecovery&&!hostileAttackPlan(plan)&&!fixed)return {source,original,roll,kind:'success_cost',pendingTrigger:true};
   const available=payment=>hitPaymentAvailable(c,q,plan,roll,payment);
   const decisions=postHitCostDecisions(cost).filter(decision=>postHitCostSelectionAvailable(cost,decision,available));
   const review={source,original,roll,kind:'success_cost',decisions,cost:{...(cost.payments?{...cost,availableDecisions:decisions}:available(cost)?cost:{...cost,unavailable:true}),...(cost.target&&roll.duality!=='Critical'&&roll.total<cost.target.difficulty?{targetMissed:true}:{}),...(fixed?{fixedRecovery:{face:fixed.face,rule:fixed.rule}}:{})}};
   if(pending(review))return review;
  }
  return null;
 }
 // SRD p. 65: generated only from the live recorded successful owner action.
 // Inspection and reconciliation never generate a trigger die.
 function prepareReviewTrigger(c,q,choice,o){
  const check=()=>{o.check();const b=observed(c,q,choice,o),initial=rollStore.readOriginalRoll(c,q),{p}=arm(c,q,o);
   if(initial?.interactionBindingHash!==b.bindingHash||!ports(c,q,o).ownerInspector.inspect(o.sourceAuthority.inspectReference(p.adjudication.sourceRef,p.adjudication.sourceRevision),{requestRef:q,rollRef:initial.id}).success||hostileAttackPlan(p)||!(sourceWeaponDamageRule(p.input.effect.request.weapon)?.successRecoveryChoice||p.successCostReview&&sourceWeaponDamageRule(p.input.effect.request.weapon)?.successRecovery)||read(c,resultKey(q)))throw Error('Exact successful original attack required for recovery trigger');
  };
  check();return pcAttack.prepareRecoveryTrigger(c,q,planForRequest(c,q).input.effect.request,{check,rng:o.rng});
 }
 const reviewing=new Map();
 function chooseReview(c,q,choice,o){
  const k=hash([c,q]),choiceHash=hash(choice),selected=inspectReview(c,q,o);
  if(!selected||!(selected.decisions??['keep','reroll']).includes(choice.decision))throw Error('Current unresolved native roll review required');
  const current=()=>{
   o.check();
   const review=inspectReview(c,q,o,selected.kind??null),receipt=o.readRollReviewInteraction?.(choice.interactionId),notice=rollStore.readReviewNotice(c,q,selected.kind??null);
   const binding=receipt?.binding;
   if(!review||review.pendingTrigger||!(review.decisions??['keep','reroll']).includes(choice.decision)||notice?.reviewKind!==review.kind||receipt?.ack!=='deferred'||receipt.processing!=='pending'||binding?.kind!=='discord_command'||
     binding.id!==choice.interactionId||binding.campaignId!==c||binding.requestRef!==q||binding.principal!==review.source.principal||
     binding.actorId!==review.original.actorId||binding.sceneId!==review.source.scene||binding.channelId!==review.original.channelId||
     receipt.bindingHash!==choice.bindingHash||hash(binding)!==choice.bindingHash||notice?.messageId!==choice.messageId||
     binding.commandHash!==hash(['button','review',q,choice.createdTimestamp,choice.messageId,choice.decision])||hash(choice)!==choiceHash)
    throw Error('Exact observed owner roll review choice required');
  };
  if(reviewing.has(k))throw Error('Owner roll review already active');
  try{reviewing.set(k,choiceHash);return rollStore.resolveReview(c,q,choice,{check:current,rng:o.rng});}
  finally{reviewing.delete(k);}
 }
 const authorizeReview=(c,q,choice)=>reviewing.get(hash([c,q]))===hash(choice);
 // SRD pp. 51-52,94; House ADVERSARY_COMPENDIUM: a completed
 // recovery opens immediate source-owned reactions before dependent travel.
 const {clearPlanKey,pos,clearPlan,terminalReceipt,readClearTerminal}=createOwnerClearanceHistory(db,planForRequest);
 function settleClearMovement(c,q,interactionId,o){
  const check=()=>{o.check();};
  return tx(check,()=>{
   const row=readIntrinsic(c,q),p=clearPlan(c,q,row);
   if(!p)throw Error('Exact staged owner clearance required');
   const prior=readClearTerminal(c,q,row,p);if(prior)return prior;
   const clear=read(c,p.clearRef),source=o.sourceAuthority.inspectReference(row.sourceRef,row.sourceRevision),proof=readDeliveredNarrative(o.narrativeStore,c,source.id),transport=o.readIncomingInteraction?.(interactionId),settlement=read(c,'action-roll:'+q),result=settlement.evidence.result,dice=rollStore.readResultForRequest(c,q);
   const projection={status:row.allActionConsequencesCommitted?'resolved':'awaiting_consequence',requestRef:q,rollRef:dice.id,roll:{hope:result.hope,fear:result.fear,total:result.total,duality:result.duality,difficulty:result.difficulty,success:result.success},resources:settlement.effects,consequenceRef:row.id,...(row.deathRequestRef?{deathRequestRef:row.deathRequestRef}:{}),publicationAuthority:false};
   const binding=transport?.binding;
   if(!o.sourceAuthority.revalidate(source)||!o.narrativeStore.isLatestTurn(c,source.id,source.scene)||proof.revision!==source.revision||source.campaign!==c||source.scene!==clear.sceneId||source.principal!==clear.ownerUserId||hash(source.actors)!==hash([row.actorId])||!actingOwnerAudience(source.recipients,clear.ownerUserId)||!['private','party'].includes(proof.delivery.mode)||proof.audience.scene!==source.scene||hash([...proof.audience.recipients].sort())!==hash([...source.recipients].sort())||hash(readAction(c,q))!==hash(row.actionAfter)||dice.interactionId!==interactionId||transport?.processing!=='committed'||transport.bindingHash!==hash(binding)||binding.id!==interactionId||binding.requestRef!==q||binding.actorId!==row.actorId||binding.principal!==clear.ownerUserId||binding.sceneId!==source.scene||binding.campaignId!==c||transport.receipt?.id!==row.id||transport.receipt.hash!==hash(projection))throw Error('Exact current delivered owner clearance required');
   const attempt='npc-spotlight:'+hash([c,source.id,source.revision,interactionId]),store=o.knowledgeStore,op=store?.proposal(c,attempt),choice=store?.proposal(c,attempt+':decision');
   if(op?.id!==attempt||op.kind!=='native_npc_spotlight_opportunity'||op.campaignId!==c||op.executionAuthority!==false||op.sourceRef!==source.id||op.sourceRevision!==source.revision||!/^[a-f0-9]{64}$/.test(op.evidenceHash??'')||choice?.id!==attempt+':decision'||choice.kind!=='native_npc_spotlight_selection'||choice.campaignId!==c||choice.executionAuthority!==false||choice.sourceRef!==source.id||typeof choice.move!=='string'||choice.move==='pass'&&!exact(choice,'campaignId,executionAuthority,id,kind,move,sourceRef'))throw Error('Exact immediate clearance reaction decision required');
   let reaction=null;
   if(choice.move==='pass'){
    if(typeof o.verifyClearancePass!=='function')throw Error('Current immediate reaction discovery proof required');
    o.verifyClearancePass();
   }else{
    reaction=read(c,'npc-spotlight-move:'+hash([c,choice.input?.id]));
    const n=store.proposal(c,attempt+':notice'),d=store.proposal(c,attempt+':notice:response');
    if(!choice.move.startsWith('condition_reaction:')||reaction?.reactionProof?.clearRef!==clear.id||reaction.reactionProof.clearHash!==hash(clear)||reaction.reactionProof.intrinsicHash!==hash(row)||reaction.requestHash!==hash(choice.input)||hash(reaction.request)!==reaction.requestHash||n?.receiptRef!==reaction.id||n.receiptHash!==hash(reaction)||!d?.messageId||d.audienceFingerprint!==n.audienceFingerprint||!(pos(c,row.id)<pos(c,reaction.id)))throw Error('Exact delivered immediate owner clearance reaction required');
   }
   const decision={id:'pc-post-clear-resolution:'+hash(q),kind:'native_pc_post_clear_resolution',campaignId:c,requestRef:q,planHash:hash(p),selectionHash:hash(choice),move:choice.move,reactionRef:reaction?.id??null,reactionHash:reaction?hash(reaction):null};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,decision.id,JSON.stringify(decision));
   // A chosen reaction changes the anchor pair, so do not rebase the
   // original owner's movement on altered geometry. A pass retains the
   // original complete native range and condition checks.
   const finish=movement=>{
    const terminal=terminalReceipt(c,q,p,row,decision,movement,reaction);
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,terminal.id,JSON.stringify(terminal));
   };
   if(reaction)finish(null);
   else commitMovement(p.request,o,{requestRef:q,proof:p.proof,sideEffect:true,completeClearanceMovement:finish});
   return readClearTerminal(c,q,row,p);
  });
 }
 function readIntrinsic(c,q){
  const row=read(c,resultKey(q));if(!row)return null;
  const b=readBinding(c,q),settlement=read(c,'action-roll:'+q),dice=rollStore.readResultForRequest(c,q),effect=row.effectRef?read(c,row.effectRef):null;
  const fictionOnly=fictionOnlyEffect(planForRequest(c,q)?.input.effect.kind);
  if(!b||!settlement||!dice||row.kind!=='native_owner_action_intrinsic'||row.id!==resultKey(q)||row.campaignId!==c||row.requestRef!==q||row.sourceRef!==b.sourceRef||row.sourceRevision!==b.sourceRevision||row.actorId!==b.actorId||row.bindingHash!==hash(b)||row.settlementHash!==hash(settlement)||row.request.rollRef!==dice.id||row.result.success!==settlement.evidence.result.success||row.result.duality!==settlement.evidence.result.duality||row.effectsCommitted!==true||row.allActionConsequencesCommitted!==(row.result.success&&['Hope','Critical'].includes(row.result.duality)&&!effect?.peerTarget&&!effect?.peerChildRefs?.length)||Boolean(!fictionOnly&&(row.result.success||effect?.kind==='native_project_roll'||effect?.kind==='native_pc_movement'&&planForRequest(c,q)?.input.effect.incidental)) !==!!effect||effect&&(hash(effect)!==row.effectHash||!verifyOwnerRolledEffect(db,effect)))throw Error('Native owner Action Roll intrinsic ancestry requires reconciliation');
  checkReplacementChain(c,q,b);
  const boundPlan=planForRequest(c,q),plannedEffect=boundPlan?.input.effect,planned=row.result.success&&postHitCostOption(boundPlan)?postHitAttackRequest(boundPlan,rollStore.readReviewNotice(c,q,'success_cost'),rollStore.readReviewChoice(c,q,'success_cost'),rollStore.readOriginalRoll(c,q)):plannedEffect?.request;
  const declined=!postHitCostSelected(boundPlan,planned),hostile=hostileAttackPlan(boundPlan);
  // Option A applies even when the PC misses or the entire cohort misses.
  // Check the actual saved resource deltas, not just the zero-award flags.
  if(hostile){
   const {before,after,effects}=settlement,hopeSpent=effects.hopeSpent??0,stressSpent=effects.stressSpent??0;
   if(settlement.playerGainsSuppressed!==true||effects.hopeGain!==0||effects.stressCleared!==0||(effects.hpCleared??0)!==0||
      settlement.successRecovery||settlement.criticalHpRecovery||settlement.fearHope||settlement.hpClearRider||
      ![hopeSpent,stressSpent].every(n=>Number.isSafeInteger(n)&&n>=0)||
      hash(after.defenses)!==hash(before.defenses)||
      hash(after.hope)!==hash({...before.hope,hope:before.hope.hope-hopeSpent,revision:before.hope.revision+Number(hopeSpent>0)})||
      hash(after.life)!==hash({...before.life,stress:{...before.life.stress,current:before.life.stress.current+stressSpent},revision:before.life.revision+Number(stressSpent>0)}))throw Error('Exact suppressed hostile action resource settlement required');
  }
  // SRD p. 69: verify the exact Fear-triggered Hope source, including misses.
  // SRD p. 73: verify saved automatic critical HP recovery against the
  // pre-roll qualified Armor, actual target range, and immutable damage claim.
  const recoveryRule=plannedEffect?.kind==='attack'&&!hostile&&row.result.duality==='Critical'&&row.result.success?boundPlan.criticalHpRecovery:null;
  const criticalBase=recoveryRule?Math.min(recoveryRule.amount,settlement.before.defenses.hp.current):0;
  const ordinaryHpClear=settlement.successRecovery?.rule.resource==='hp'?settlement.successRecovery.cleared:0;
  const extraHpClear=verifyHpClearRider(db,c,settlement.before.defenses,settlement,criticalBase||ordinaryHpClear);
  if(recoveryRule){const claim=pcAttack.readPcAttackDamageClaim(c,q),cleared=Math.min(recoveryRule.amount,settlement.before.defenses.hp.current);if(hash(claim?.criticalHpRecovery)!==hash(recoveryRule)||claim?.requestHash!==hash(planned)||hash(settlement.criticalHpRecovery)!==hash({rule:recoveryRule,claimRef:claim.id,cleared})||settlement.after.defenses.hp.current!==settlement.before.defenses.hp.current-cleared-ordinaryHpClear-extraHpClear||settlement.effects.hpCleared!==cleared+ordinaryHpClear+extraHpClear)throw Error('Exact critical attack recovery ancestry required');}else if(settlement.criticalHpRecovery||settlement.effects.hpCleared&&settlement.successRecovery?.rule.resource!=='hp')throw Error('Unexpected critical HP recovery');
  const fearHopeRule=plannedEffect?.kind==='attack'&&!hostile&&row.result.duality==='Fear'?boundPlan.fearHope:null;
  const expectedFearHope=fearHopeRule?{amount:fearHopeRule.amount,planHash:hash(boundPlan),weaponHash:fearHopeRule.weaponHash}:undefined;
  if(hash(settlement.fearHope??null)!==hash(expectedFearHope??null)||fearHopeRule&&settlement.effects.hopeGain!==Math.min(fearHopeRule.amount,settlement.before.hope.cap-settlement.before.hope.hope))throw Error('Exact Fear-triggered Hope ancestry required');
  const costRule=row.result.success?selectedHitResourceCost(boundPlan,planned,'hope'):null;
  if(costRule){const claim=pcAttack.readPcAttackDamageClaim(c,q);if(hash(settlement.successHopeCost)!==hash({rule:costRule,claimRef:claim?.id})||settlement.effects.hopeSpent!==costRule.amount||settlement.after.hope.hope!==settlement.before.hope.hope+settlement.effects.hopeGain-costRule.amount||hash(claim.successHopeCost)!==hash(costRule)||claim.requestHash!==hash(planned))throw Error('Exact success Hope cost ancestry required');}else if(settlement.successHopeCost||settlement.effects.hopeSpent)throw Error('Unexpected successful action Hope cost');
  const voluntaryStress=row.result.success&&postHitCostSelected(boundPlan,planned,'stress')?boundPlan.successStressCost:null;
  if(voluntaryStress){const claim=pcAttack.readPcAttackDamageClaim(c,q);if(hash(settlement.successStressCost)!==hash({rule:voluntaryStress,claimRef:claim?.id})||settlement.effects.stressSpent!==voluntaryStress.amount||settlement.after.life.stress.current!==settlement.before.life.stress.current-settlement.effects.stressCleared+voluntaryStress.amount||hash(claim.successStressCost)!==hash(voluntaryStress)||claim.requestHash!==hash(planned))throw Error('Exact success Stress cost ancestry required');}else if(settlement.successStressCost||settlement.effects.stressSpent)throw Error('Unexpected voluntary success Stress cost');
  if(row.result.success&&!declined&&boundPlan.successGoldCost){const claim=pcAttack.readPcAttackDamageClaim(c,q);if(hash(boundPlan.successGoldCost)!==hash(effect?.goldCost)||hash(claim?.successGoldCost)!==hash(effect.goldCost)||claim.requestHash!==hash(planned))throw Error('Exact successful gold payment ancestry required');}else if(effect?.goldCost)throw Error('Unexpected successful gold payment');
  if(row.result.success&&plannedEffect?.kind==='attack'&&!hostile&&boundPlan.successCostReview&&sourceWeaponDamageRule(planned.weapon)?.successRecovery){
   const recovery=pcAttack.successRecoveryTerms(c,q,planned),claim=pcAttack.readPcAttackDamageClaim(c,q),receipt=settlement.successRecovery;
   const critical=row.result.duality==='Critical'?Math.min(1,settlement.before.life.stress.current):0,cleared=recovery.trigger.face===recovery.rule.face?Math.min(recovery.rule.amount,settlement.before.life.stress.current-critical):0;
   if(!receipt||hash(receipt.rule)!==hash(recovery.rule)||receipt.face!==recovery.trigger.face||hash(receipt.trigger)!==hash(recovery.trigger)||receipt.claimRef!==claim?.id||hash(claim.recoveryTrigger)!==hash(recovery.trigger)||claim.requestHash!==hash(planned)||receipt.cleared!==cleared||settlement.effects.stressCleared!==critical+cleared||settlement.after.life.stress.current!==settlement.before.life.stress.current-critical-cleared+(settlement.effects.stressSpent??0))throw Error('Exact fixed recovery ancestry required');
  }
  if(row.result.success&&plannedEffect?.kind==='attack'&&!hostile&&sourceWeaponDamageRule(planned.weapon)?.successRecoveryChoice){
   const recovery=pcAttack.successRecoveryTerms(c,q,planned),claim=pcAttack.readPcAttackDamageClaim(c,q),receipt=settlement.successRecovery;
   const before=receipt?.rule.resource==='hp'?settlement.before.defenses.hp.current-criticalBase-(criticalBase?extraHpClear:0):settlement.before.life.stress.current-(row.result.duality==='Critical'?Math.min(1,settlement.before.life.stress.current):0);
   const cleared=receipt?.rule.resource?Math.min(1,before):0;
   if(!receipt||hash(receipt.rule)!==hash(recovery.rule)||receipt.face!==recovery.trigger.face||hash(receipt.trigger)!==hash(recovery.trigger)||hash(receipt.review??null)!==hash(recovery.review??null)||receipt.claimRef!==claim?.id||hash(claim.recoveryTrigger)!==hash(recovery.trigger)||hash(claim.recoveryReview??null)!==hash(recovery.review??null)||receipt.cleared!==cleared||settlement.after.defenses.hp.current!==settlement.before.defenses.hp.current-criticalBase-(receipt.rule.resource==='hp'?cleared:0)-extraHpClear||settlement.after.life.stress.current!==settlement.before.life.stress.current-(row.result.duality==='Critical'?Math.min(1,settlement.before.life.stress.current):0)-(receipt.rule.resource==='stress'?cleared:0)+(settlement.effects.stressSpent??0))throw Error('Exact chosen recovery ancestry required');
  }
  if(plannedEffect?.kind==='project'&&(effect?.kind!=='native_project_roll'||hash(effect)!==hash(projectRolls.read(c,q))))throw Error('Exact project result required');
  const staged=clearPlan(c,q,row);
  if(staged){readClearTerminal(c,q,row,staged);}
  else if(plannedEffect?.movement&&(!plannedEffect.movementOnSuccess||row.result.success)){
   const move=read(c,row.movementRef);
   if(!move||hash(move)!==row.movementHash||hash(move.request)!==hash(movementAfterForcedEffect(plannedEffect,effect?.forcedMovement))||!verifyOwnerRolledEffect(db,move))
    throw Error('Exact bundled movement ancestry required');
  }else if(row.movementRef||row.movementHash)throw Error('Unexpected bundled movement ancestry');
  if(boundPlan.equipmentActivation||boundPlan.equipmentActivations){const use=pcAttack.readEquipmentActivation(c,q);if(!use||use.attemptId!==rollStore.readDiceAttempt(c,q)?.id||use.requestHash!==hash(plannedEffect.request)||hash(use.sources??use.source)!==hash(boundPlan.equipmentActivations??boundPlan.equipmentActivation)||use.actorId!==boundPlan.actorId||use.ownerUserId!==boundPlan.ownerUserId)throw Error('Exact equipment activation entropy ancestry required');}
  const paid=paymentRequest(boundPlan.input);
  if(attackPreRollPayment(paid)){
   const payment=attackPreRollPayment(paid),cost=pcAttack.readPcAttackCost(c,q);
   if(payment.resource==='hope'&&(!cost||cost.resource!==payment.resource||cost.amount!==payment.amount||cost.hopeBefore!==cost.before.hope.hope||cost.hopeAfter!==cost.hopeBefore-payment.amount||cost.hopeAfter<0||hash({...cost.before,hope:{...cost.before.hope,hope:cost.hopeAfter,revision:cost.before.hope.revision+1}})!==cost.afterHash))throw Error('Exact pre-roll weapon Hope payment required');
   // SRD pp. 50,53,60: validate the actual pre-roll marked Stress, not
   // just the post-payment life hash. Voluntary costs never overflow to HP.
   if(payment.resource==='stress'&&cost?.attemptId&&(!cost.before?.life||hash(cost.stressBefore)!==hash(cost.before.life.stress)||cost.stressAfter?.current!==cost.stressBefore.current+payment.amount||cost.stressAfter.current>cost.stressAfter.max||cost.stressAfter.max!==cost.stressBefore.max||hash({...cost.before,life:{...cost.before.life,stress:cost.stressAfter,revision:cost.before.life.revision+1}})!==cost.afterHash))throw Error('Exact pre-roll weapon Stress payment required');
   if(!cost||cost.feature!==payment.feature||(cost.attemptId
    ?row.weaponCostRef!==cost.id||row.weaponCostHash!==hash(cost)||cost.attemptId!==rollStore.readDiceAttempt(c,q)?.id||
     cost.requestHash!==hash(paid)||cost.afterHash!==hash(settlement.before)
    :row.weaponCostRef||row.weaponCostHash||cost.effectsCommitted!==true||cost.feature!=='Devastating'))
    throw Error('Native paid weapon cost ancestry requires reconciliation');
  }else if(row.weaponCostRef||row.weaponCostHash)throw Error('Unexpected paid weapon cost');
  let throwResourceAfter=null;
  if(planned?.thrown){
   const thrown=readThrow(c,q);
   if(!thrown||thrown.id!==row.weaponDispositionRef||hash(thrown)!==row.weaponDispositionHash||
    thrown.kind!=='native_weapon_throw'||hash(thrown.input)!==hash(planned)||
    hash(thrown.proof)!==hash({requestRef:q,rollRef:dice.id,planHash:b.planHash,settlementHash:hash(settlement),choiceHash:dice.interactionBindingHash}))
    throw Error('Native thrown weapon disposition requires reconciliation');
   // SRD pp. 55,72: losing a stat-bearing thrown weapon removes its Armor Slots.
   // Verify the exact saved change against the initial action settlement.
   if(thrown.weaponArmorChange){const change=thrown.weaponArmorChange,before=settlement.after,slots=weaponArmorSlotChange(before.defenses.armorSlots,change.oldBonus,change.newBonus,change.baseScore);
    throwResourceAfter={...before,defenses:{...before.defenses,armorSlots:slots,revision:before.defenses.revision+1}};
    if(slots===before.defenses.armorSlots||hash(change.before)!==hash(before.defenses.armorSlots)||hash(change.resourceAfter)!==hash(throwResourceAfter)||hash(row.resourceAfter)!==hash(throwResourceAfter)||row.successStressRef)throw Error('Exact thrown weapon Armor Score settlement required');}
  }else if(row.weaponDispositionRef||row.weaponDispositionHash)throw Error('Unexpected weapon disposition');
  successStress.verify(c,q,plannedEffect?.kind==='attack'?sourceWeaponDamageRule(planned.weapon):null,settlement,effect,throwResourceAfter?{...row,resourceAfter:undefined}:row);
  if(plannedEffect?.kind==='attack'&&sourceWeaponDamageRule(planned.weapon)?.damageTypeChoices&&row.result.success&&hash(pcAttack.readPcAttack(c,q))!==hash(effect))throw Error('Exact selected damage type effect required');
  const expected={...settlement.actionAfter,revision:settlement.actionAfter.revision+1,ownerActionConsequenceRef:row.id,...(row.allActionConsequencesCommitted?{status:'resolved'}:{})};
  if(hash(row.actionAfter)!==hash(expected)||row.publicationAuthority!==false)throw Error('Native owner Action Roll intrinsic lifecycle changed');
  return row;
 }
 function settle(c,q,choice,o){
  const binding=observed(c,q,choice,o),old=readIntrinsic(c,q);
  const dice=rollStore.readResultForRequest(c,q),attempt=rollStore.readDiceAttempt(c,q);
  if(!dice||attempt?.status!=='recorded'||dice.interactionId!==binding.interactionId||dice.interactionBindingHash!==binding.bindingHash)throw Error('Exact recorded owner Action Roll dice required; recovery cannot draw');
  if(old)return old;
  verifyRecoveredEntropy(c,q,o);verifyAggregatePreparation(planForRequest(c,q),o);
  if(inspectReview(c,q,o))throw Error('Owner must resolve the roll review before settlement');
  const {p,r,b}=arm(c,q,o),source=o.sourceAuthority.inspectReference(b.sourceRef,b.sourceRevision),{ownerInspector}=ports(c,q,o);
  const result=ownerInspector.inspect(source,{requestRef:q,rollRef:dice.id});let saved;
  const attack=p.input.effect.kind==='attack',project=p.input.effect.kind==='project',incidental=p.input.effect.incidental===true;
  const projectPreview=project?projectRolls.preview(p.input.effect.request,o):null;
  const paid=paymentRequest(p.input),cost=attackPreRollPayment(paid)?pcAttack.readPcAttackCost(c,q):null;
  if(attackPreRollPayment(paid)&&(!cost||cost.attemptId!==attempt.id||hash(cost.before)!==p.lifeHash))
   throw Error('Exact pre-roll weapon attack payment required');
  const {movement,movementAfter,movementOnSuccess}=p.input.effect;
  const projectedRanges=attack&&movement&&!movementAfter?previewMovement(movement,o,q).after:undefined;
  const attackRequest=attack&&result.success&&postHitCostOption(p)?postHitAttackRequest(p,rollStore.readReviewNotice(c,q,'success_cost'),rollStore.readReviewChoice(c,q,'success_cost'),rollStore.readOriginalRoll(c,q)):p.input.effect.request;
  if(attack&&result.success){
   const election=postHitCostOption(p),available=election&&postHitCostSelectionAvailable(election,rollStore.readReviewChoice(c,q,'success_cost')?.choice.decision,v=>hitPaymentAvailable(c,q,p,result,v));
   if(election&&!available)throw Error('Exact affordable selected post-hit payments required');
   pcAttack.claimPcAttackDamage(c,q,{check:()=>{o.check();verifyRecoveredEntropy(c,q,o);verifyAggregatePreparation(planForRequest(c,q),o);currentBinding(c,q,o);},request:attackRequest,options:{...o,allowProspectiveSuccessCost:!!available},projectedRanges,verifiedResult:result,recoveryOnly:o.recoveryOnly===true});
  }
  const check=()=>{o.check();if(!o.sourceAuthority.revalidate(source)||hash(observed(c,q,choice,o))!==hash(binding)||hash(rollStore.readResultForRequest(c,q))!==hash(dice))throw Error('Owner Action Roll settlement authority changed');if(saved){if(hash(readIntrinsic(c,q))!==hash(saved)||hash(readAction(c,q))!==hash(saved.actionAfter))throw Error('Owner Action Roll settlement changed');}else currentBinding(c,q,o);};
  return tx(check,()=>{
   const action=readAction(c,q);
   if(action.status==='awaiting_player_roll')transition({campaignId:c,actionId:q,expectedRevision:action.revision,sourceRef:q+':roll:'+dice.id,to:'ready_to_resolve'},{check:()=>{o.check();ownerInspector.inspect(source,{requestRef:q,rollRef:dice.id});}});
   const prior=readAction(c,q),life=readPcLife(c,b.actorId),settlement=commitActionRoll({campaignId:c,requestRef:q,rollRef:dice.id,expectedActionRevision:prior.revision,expectedHopeRevision:life.hope.revision,expectedLifeRevision:life.life.revision},{sourceAuthority:o.sourceAuthority,ownerInspector,rollStore,readEncounter:(c,s)=>readEncounter(c,s,o),check:o.check,rng:o.rng});
   if(hash(settlement.before)!==(cost?.afterHash??p.lifeHash)||hash(settlement.evidence.result)!==hash(result))throw Error('Exact planned owner Action Roll settlement required');
   const proof={requestRef:q,rollRef:dice.id,planHash:hash(p),settlementHash:hash(settlement),choiceHash:binding.bindingHash};
   const movementContext={requestRef:q,proof,sideEffect:!attack};
   let move=movement&&!movementAfter?commitMovement(movement,o,movementContext):null;
   const effect=fictionOnlyEffect(p.input.effect.kind)?null:project?projectRolls.commit(p.input.effect.request,o,proof,projectPreview):!result.success&&!incidental?null:attack?pcAttack.commitPcAttack(attackRequest,{...o,readPcLife},{requestRef:q,proof,critical:result.duality==='Critical',total:result.total,duality:result.duality,movementReceipt:move}):(p.input.effect.kind==='movement'?commitMovement:commitClear)(p.input.effect.request,o,{requestRef:q,proof});
   let staged=null;
   if(movementOnSuccess&&result.success){
    staged={id:clearPlanKey(q),kind:'native_pc_post_clear_plan',campaignId:c,requestRef:q,planHash:hash(p),clearRef:effect.id,clearHash:hash(effect),request:p.input.effect.movement,requestHash:hash(p.input.effect.movement),proof};
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,staged.id,JSON.stringify(staged));
   }else if(movementAfter&&!movementOnSuccess)move=commitMovement(movementAfterForcedEffect(p.input.effect,effect?.forcedMovement),o,movementContext);
   const thrown=attack&&p.input.effect.request.thrown?settleThrow(p.input.effect.request,proof,o):null;
   // SRD pp. 50, 65: mandatory post-success Stress follows the completed attack and legal movement.
   const rule=attack&&result.success?sourceWeaponDamageRule(p.input.effect.request.weapon):null;
   const rider=rule?.successStress||effect?.resourceTransfer||effect?.selfDirectHp?successStress.commit(c,q,rule,settlement,effect):null;
   if(rider&&thrown?.weaponArmorChange)throw Error('Concurrent post-hit resource changes require shared ordering');
   const complete=result.success&&['Hope','Critical'].includes(result.duality)&&!effect?.peerTarget&&!effect?.peerChildRefs?.length,a=readAction(c,q),after={...a,revision:a.revision+1,ownerActionConsequenceRef:resultKey(q),...(complete?{status:'resolved'}:{})};
   saved={id:resultKey(q),kind:'native_owner_action_intrinsic',campaignId:c,requestRef:q,sourceRef:b.sourceRef,sourceRevision:b.sourceRevision,actorId:b.actorId,request:{campaignId:c,requestRef:q,rollRef:dice.id},bindingHash:hash(b),settlementHash:hash(settlement),effectRef:effect?.id??null,effectHash:effect?hash(effect):null,...(move?{movementRef:move.id,movementHash:hash(move)}:{}),...(staged?{stagedMovementRef:staged.id,stagedMovementHash:hash(staged)}:{}),...(thrown?{weaponDispositionRef:thrown.id,weaponDispositionHash:hash(thrown),...(thrown.weaponArmorChange?{resourceAfter:thrown.weaponArmorChange.resourceAfter}:{})}:{}),...(cost?{weaponCostRef:cost.id,weaponCostHash:hash(cost)}:{}),...(rider?{successStressRef:rider.id,successStressHash:hash(rider),resourceAfter:rider.after,...(rider.deathRequestRef?{deathRequestRef:rider.deathRequestRef}:{})}:{}),result:{success:result.success,duality:result.duality},actionAfter:after,effectsCommitted:true,allActionConsequencesCommitted:complete,publicationAuthority:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,saved.id,JSON.stringify(saved));db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(after),c,q);return saved;
  });
 }
 function readHelps(c,q){const p=planForRequest(c,q);if(!p)return [];const refs=paidRefs(p.prospectiveRequest,'helper'),faces=helperDiceFromTerms(p.prospectiveRequest);if(refs.length!==faces.length)throw Error('Exact historical paid Help required');if(!refs.length)return [];checkReplacementChain(c,q,readBinding(c,q));return refs.map((ref,i)=>{const cost=inheritedCost(c,ref,'owner-action-help:');if(!verifyPaidHelp(read,c,cost.planRef,cost)||faces[i]!==cost.face)throw Error('Exact historical paid Help required');return cost;});}
 return Object.freeze({readPcClearMovementPlan:clearPlan,readPcClearMovementTerminal:readClearTerminal,settlePcClearMovement:settleClearMovement,allowRequest,validateCurrent,beforeDraw,authorizeReview,readBinding,activateNativeOwnerActionRoll:activate,readNativeOwnerPreparationWithdrawal:readPreparationWithdrawal,withdrawNativeOwnerPreparation:withdrawPreparation,inspectNativeOwnerActionRollBinding:arm,nativeOwnerActionRollPorts:ports,drawNativeOwnerActionRoll:draw,settleNativeOwnerActionRoll:settle,inspectNativeOwnerRollReview:inspectReview,prepareNativeOwnerRollReviewTrigger:prepareReviewTrigger,chooseNativeOwnerRollReview:chooseReview,readNativeOwnerActionIntrinsic:readIntrinsic,previewNativeOwnerActionRollPlan:(r,o)=>execute(r,o,true),prepareNativeOwnerActionRollPlan:(r,o)=>execute(r,o),readNativeOwnerActionRollPlan:readPlan,readNativeOwnerActionPlanForRequest:planForRequest,inspectNativeOwnerActionInterruptedRenewal:(c,q,o)=>interruptedSnapshot(c,q,o),readNativeOwnerActionReplacement:readReplacement,readNativeOwnerActionPredecessor:readPredecessor,replaceNativeOwnerActionRoll:(c,q,owner,o,experience)=>replace(c,q,owner,o,experience),replaceNativeOwnerActionAfterInterruption:(c,q,owner,o,renewal)=>replace(c,q,owner,o,null,null,renewal),replaceNativeOwnerActionWithHelp:replaceWithHelp,readNativeOwnerActionHelps:readHelps,readNativeOwnerActionHelp(c,q,ref=null){const rows=readHelps(c,q);return ref?rows.find(v=>v.id===ref)??null:rows.at(-1)??null;},readNativeOwnerHelpDraw:(c,q)=>read(c,helpDrawKey(q)),readNativeOwnerActionExperience(c,q){const p=planForRequest(c,q);return p?read(c,costKey(p.id)):null;},inspectNativeOwnerActionRollPlan(c,source,o){const row=readPlan(c,source);if(!row||hash(inspect(row.input,o))!==hash(row))throw Error('Current native owner Action Roll plan required');return row;}});
}
