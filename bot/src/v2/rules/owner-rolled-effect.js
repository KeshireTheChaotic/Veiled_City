// Rule reference (native audit):
// SRD 2.0 p. 47: pre-roll modifiers
// p. 49: advantage/disadvantage, Help an Ally, Utilize an Experience
// p. 53: spending resources and post-roll features. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7.
import {verifyPaidHelp,helperDiceFromTerms,helperRollOptions} from './owner-help-terms.js';
import {dualityRoll} from './dice.js';
import {helpRulingStackKey} from './help-disadvantage-policy.js';
import {createHash} from 'node:crypto';
import {aggregateHitPayments} from './native-resource-plan.js';
import {verifyExperiencePayment} from './equipment-trigger-history.js';
import {featureUseKey} from './domain-feature-rules.js';
import {sourceWeaponDamageRule,pairedWeaponRule,attackPreRollPayment} from './pc-attack.js';
import {weaponForcedMovementRule} from './forced-movement-rules.js';
import {readOwnerReviewEvidence} from './roll-store.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Agency-Preserving section 4 and multiplayer rules section 7, owner
// Option A 2026-12-05. Consume only an immutable native plan, not caller
// target flags. Legacy single-peer plans retain their exact saved shape.
export function hostileAttackPlan(plan){
 const e=plan?.input?.effect,r=e?.request,cohort=plan?.hostileCohort;
 if(!cohort){
  if(plan?.executionHold==='mixed_defender_settlement')throw Error('Exact held mixed cohort proof required');
  return e?.kind==='attack'&&!!r?.peerTargetRef;
 }
 const targets=cohort.targets,variable=Array.isArray(r?.additionalTargets),refs=[r?.npcId,...(variable?r.additionalTargets.map(t=>t?.npcId):[r?.additionalTarget?.npcId])];
 const peers=Array.isArray(targets)?targets.flatMap((t,targetIndex)=>t?.kind==='pc'?[{...t,targetIndex}]:[]):[];
 if(e?.kind!=='attack'||plan.inputHash!==hash(plan.input)||cohort.status!=='qualified'||cohort.effectsCommitted!==false||
    cohort.executionAuthority!==false||cohort.containsPeer!==true||cohort.requestHash!==hash(r)||
    !Array.isArray(targets)||targets.length!==refs.length||targets.length<1||targets.length>13||new Set(refs).size!==refs.length||
    targets.some((t,i)=>t.actorId!==refs[i]||!['pc','npc'].includes(t.kind)||!Number.isSafeInteger(t.difficulty)||t.difficulty<0||
     !['rangeHash','contactHash','evidenceHash'].every(k=>/^[a-f0-9]{64}$/.test(t[k])))||
    (cohort.peerDefenders?peers.length<2||!Array.isArray(cohort.peerDefenders)||cohort.peerDefenders.length!==peers.length||cohort.peerDefenders.some((d,i)=>d.actorId!==peers[i].actorId||d.targetIndex!==peers[i].targetIndex||d.evidenceHash!==peers[i].evidenceHash||Object.keys(d).sort().join(',')!=='actorId,evidenceHash,targetIndex,termsHash'||!/^[a-f0-9]{64}$/.test(d.termsHash)):peers.length!==1)||Boolean(r.peerTargetRef)!==(targets[0].kind==='pc')||
    hash(cohort.payment)!==hash(attackPreRollPayment(r))||
    cohort.cohortHash!==hash([cohort.requestHash,targets,cohort.payment,cohort.groupDamageMode??null])||
    plan.prospectiveRequest?.difficulty!==Math.min(...targets.map(t=>t.difficulty)))throw Error('Exact native hostile cohort plan required');
 return true;
}
export const paidOwnerModifierRefs=(r,kind)=>r.termProof.modifiers.filter(m=>m.kind===kind&&m.id.startsWith(kind==='experience'?'owner-action-experience:':'owner-action-help:')).map(m=>({id:m.id,hash:m.evidenceHash}));
export const inheritedHelpRefs=paid=>Array.isArray(paid?.inheritedHelps)?paid.inheritedHelps:paid?.inheritedHelp?[paid.inheritedHelp]:[];
export function verifyInterruptedActionReAdjudication(receipt,before,after){
 const v=receipt?.reAdjudication;
 if(!v||Object.keys(v).sort().join(',')!=='decisionHash,interruptionHash,interruptionRef,kind,newInputHash,oldInputHash'||v.kind!=='completed_fear_hit'||typeof v.interruptionRef!=='string'||!v.interruptionRef||!['decisionHash','interruptionHash','newInputHash','oldInputHash'].every(k=>typeof v[k]==='string'&&/^[a-f0-9]{64}$/.test(v[k]))||!before?.input||!after?.input||v.oldInputHash!==hash(before.input)||v.newInputHash!==hash(after.input)||before.prospectiveRequest?.experience!==0||after.prospectiveRequest?.experience!==0)return false;
 let previousHelpers,currentHelpers;try{previousHelpers=helperDiceFromTerms(before.prospectiveRequest);currentHelpers=helperDiceFromTerms(after.prospectiveRequest);}catch{return false;}if(previousHelpers.length||currentHelpers.length)return false;
 const {difficulty:oldDifficulty,stakes:oldStakes,...oldRest}=before.input,{difficulty:newDifficulty,stakes:newStakes,...newRest}=after.input;
 if(hash(oldRest)!==hash(newRest)||!Number.isSafeInteger(newDifficulty)||newDifficulty<5||newDifficulty>30||typeof newStakes!=='string'||!newStakes.trim()||newStakes.length>2000)return false;
 return v.decisionHash===hash({decision:'continue',difficulty:newDifficulty,stakes:newStakes});
}

/** One new paid modifier per replacement; preserve prior exact receipts and actual helper dice. */
export function verifyPaidModifierTransition(read,c,before,after,v,planRef){
 const earlier=paidOwnerModifierRefs(before,'experience'),priorHelp=paidOwnerModifierRefs(before,'helper'),current=paidOwnerModifierRefs(after,'experience'),currentHelp=paidOwnerModifierRefs(after,'helper');
 if(v.experienceRef&&v.helpRef||!v.experienceRef&&!v.helpRef&&(earlier.length||priorHelp.length))return false;
 if(v.experienceRef){const paid=read(c,v.experienceRef);if(!paid||hash(paid)!==v.experienceHash||paid.planRef!==planRef||paid.approval.requestRef!==v.oldRequestRef||paid.approval.interactionId!==v.interactionId||![0,1].includes(paid.hopeSpent)||paid.approval.hopeCost!==paid.hopeSpent||paid.hopeSpent===0&&(!paid.waiver||hash(paid.waiver)!==hash(paid.approval.waiver))||paid.hopeSpent===1&&paid.waiver!==undefined||paid.effectsCommitted!==true||hash(paid.inherited??[])!==hash(earlier)||hash(inheritedHelpRefs(paid))!==hash(priorHelp))return false;}
 if(v.helpRef){const cost=read(c,v.helpRef);if(!verifyPaidHelp(read,c,planRef,cost)||hash(cost)!==v.helpHash||hash(inheritedHelpRefs(cost))!==hash(priorHelp)||cost.face!==helperDiceFromTerms(after).at(-1)||cost.authorization.approval.requestRef!==v.oldRequestRef||cost.authorization.choices[1].choice.interactionId!==v.interactionId||hash(cost.inherited??[])!==hash(earlier))return false;}
 if(hash(current)!==hash([...earlier,...(v.experienceRef?[{id:v.experienceRef,hash:v.experienceHash}]:[])])||hash(currentHelp)!==hash([...priorHelp,...(v.helpRef?[{id:v.helpRef,hash:v.helpHash}]:[])])||[...current,...currentHelp].some(m=>hash(read(c,m.id))!==m.hash))return false;
 const faces=helperDiceFromTerms(after);if(currentHelp.length!==faces.length)return false;
 const helpers=new Set(),owners=new Set();for(let i=0;i<currentHelp.length;i++){const cost=read(c,currentHelp[i].id);if(!cost||!verifyPaidHelp(read,c,cost.planRef,cost)||cost.face!==faces[i])return false;const a=cost.authorization.approval,term=after.termProof.modifiers.find(m=>m.id===cost.id);if(term?.stackKey!==helpRulingStackKey(cost.planRef,a.oddsRuling)||!!a.oddsRuling!==(after.disadvantage>after.advantage)||helpers.has(a.helperActorId)||owners.has(a.helperOwnerUserId))return false;helpers.add(a.helperActorId);owners.add(a.helperOwnerUserId);}
 return true;
}
// SRD 2.0 p. 51, pp. 66-69: travel after a hit-triggered relocation
// uses the actual resulting range, not the prospective miss geometry.
// The owner declares both destinations before rolling; immunity uses the
// unchanged-position branch. Never choose or infer a destination here.
export function movementAfterForcedEffect(planned,effect){
 const move=planned.movement;
 if(!planned.movementHitBands||!effect||effect.prevented)return move;
 if(!['attack','domain_spellcast'].includes(planned.kind)||planned.movementAfter!==true||effect.anchorId!==move.actorId||effect.moverId!==planned.request.npcId||
    planned.movementHitBands.length!==move.updates.length)throw Error('Exact post-forced movement branch required');
 return {...move,updates:move.updates.map((u,i)=>{
  const [first,second]=[move.actorId,u.npcId].sort(),before=effect.before.find(v=>v.first===first&&v.second===second),after=effect.after.find(v=>v.first===first&&v.second===second);
  if(before&&hash(before)!==u.expectedRangeHash||Boolean(before)!==Boolean(after))throw Error('Exact post-forced range ancestry required');
  return {...u,band:planned.movementHitBands[i],expectedRangeHash:after?hash(after):u.expectedRangeHash};
 })};
}
// SRD p. 51: both attack and Spellcast use the same hit/miss geometry.
export function featureMovementRequest(b,result,read){
 const m=b.input?.movement;if(!m)return null;
 if(m.timing!=='after'||!m.hitBands||!result.success)return m.request;
 const hit=read('domain-damage:'+hash(b.requestRef));
 const claim=read('domain-damage-claim:'+hash(b.requestRef));
 if(!hit||claim?.status!=='recorded'||claim.effectRef!==hit.id||claim.receiptHash!==hash(hit)||hit.frameHash!==hash(b.damageFrame)||hash(hit.forcedMovement)!==hash(b.damageFrame.forcedMovement))throw Error('Exact domain forced movement branch required');
 return movementAfterForcedEffect({kind:'domain_spellcast',movement:m.request,movementAfter:true,movementHitBands:m.hitBands,request:b.damageFrame.request},hit.forcedMovement);
}
/** Historical native effect proof. Called inside the same rules transaction
 * and on later range/condition reads; no model or supplied dice authority. */
// SRD pp. 50,53,62-69: optional success costs affect the hit, not the
// Action Roll. The declared option is a candidate, not permission to spend.
// Independent costs may share a bounded subset review; damage type uses its own slot.
// Other compound cost families still require independent qualification.
export function derivePostHitCostOption(plan){
 const e=plan?.input?.effect,r=e?.request;
 // SRD pp. 53,65,67,76: a qualified reach/odds use before the roll
 // remains spent regardless of an independent hit election. Geometry-changing
 // effects are still held by the native attack qualifier when incompatible.
 // SRD pp. 53,60,64: Persuasive is paid before entropy; independent
 // Follow-Up is elected after a hit using the then-current Stress capacity.
 if(e?.kind!=='attack'||!r||plan.input.paidTraitBonus||
    ['additionalTargets','rerollOnMiss','devastating','ignoreAimed','thrown'].some(k=>Object.hasOwn(r,k)))return null;
 if(r.additionalTarget){
  const target=plan.successConditionTarget;
  // Only the exact selected primary in the already qualified two-target
  // plan is eligible. Existing single-target review shapes stay unchanged.
  if(!target||target.npcId!==r.npcId||typeof target.label!=='string'||!target.label||!Number.isSafeInteger(target.difficulty)||target.difficulty<0||typeof target.evidenceHash!=='string'||!/^[a-f0-9]{64}$/.test(target.evidenceHash)||r.peerTargetRef||e.movement||r.successCondition?.feature!=='Entangling'||pairedWeaponRule(r.weapon)?.feature!=='Quick'||r.forcedMovement||r.successDrain||r.successProficiency||plan.successStressCost||plan.successGoldCost||plan.successHopeCost?.feature!==r.successCondition.feature||plan.successHopeCost.amount!==r.successCondition.amount)return null;
  return {resource:'hope',feature:plan.successHopeCost.feature,amount:plan.successHopeCost.amount,key:'successCondition',benefit:'make '+target.label+' temporarily '+r.successCondition.name,target};
 }
 const damageRule=sourceWeaponDamageRule(r.weapon);
 if(damageRule?.successRecoveryChoice)return null;
 const costs=[['hope',plan.successHopeCost],['stress',plan.successStressCost],['gold',plan.successGoldCost]].filter(v=>v[1]);
// SRD pp. 66-69 Hooked; Veiled City MODERN_EQUIPMENT.md Spirit Chain:
// a successful-hit pull is optional even when it has no resource cost.
 const relocation=r.forcedMovement&&weaponForcedMovementRule(r.weapon);
 if(costs.length===0&&relocation&&!relocation.hopeCost)return {resource:'none',feature:relocation.feature,amount:0,key:'forcedMovement',benefit:'pull the target into '+relocation.anchorBand+' range'};
 // SRD pp. 62-64,66-69: a one-handed paid relocation weapon may
 // be paired with an equipped secondary paid Proficiency source.
 // Distinct Hope and Stress payments are independent.
 if(costs.length===2&&plan.successHopeCost&&plan.successStressCost&&relocation?.hopeCost&&r.successProficiency&&!e.movement&&!r.successCondition&&!r.successDrain&&plan.successHopeCost.feature===relocation.feature&&plan.successHopeCost.amount===relocation.hopeCost&&r.successProficiency.feature===plan.successStressCost.feature&&r.successProficiency.amount===plan.successStressCost.amount){
  return {resource:'multiple',feature:'Independent hit features',payments:[
   {resource:'hope',feature:plan.successHopeCost.feature,amount:plan.successHopeCost.amount,key:'forcedMovement',benefit:'move target into '+relocation.anchorBand+' range'},
   {resource:'stress',feature:plan.successStressCost.feature,amount:plan.successStressCost.amount,key:'successProficiency',benefit:'+1 damage Proficiency'}
  ]};
 }
 // SRD pp. 63,67: independent Hope costs from distinct equipped sources.
 // Grappling's single payment remains an exclusive choice below.
 if(costs.length===1&&plan.successHopeCost?.payments&&relocation?.hopeCost&&r.successCondition&&!r.successProficiency&&!r.successDrain&&!e.movement&&relocation.feature!==r.successCondition.feature){
  const payments=[{key:'forcedMovement',feature:relocation.feature,amount:relocation.hopeCost},{key:'successCondition',feature:r.successCondition.feature,amount:r.successCondition.amount}];
  if(hash(plan.successHopeCost)!==hash(aggregateHitPayments(payments)))return null;
  return {resource:'multiple',feature:'Independent hit features',payments:payments.map((p,i)=>({...p,resource:'hope',decision:i?'condition':'relocate',benefit:i?'make target temporarily '+r.successCondition.name:'move target into '+relocation.anchorBand+' range'}))};
 }
 if(costs.length!==1)return null;
 const [resource,rule]=costs[0],keys=['successCondition','successDrain','successProficiency','forcedMovement'].filter(k=>Object.hasOwn(r,k));
 // SRD p. 64: one qualified shared payment can elect one of the
 // source-defined mutually exclusive effects. Never commit both.
 if(keys.length===2&&keys.includes('successCondition')&&keys.includes('forcedMovement')&&!e.movement&&resource==='hope'&&relocation?.feature==='Grappling'&&rule.feature===relocation.feature&&rule.amount===relocation.hopeCost&&r.successCondition.feature===rule.feature&&r.successCondition.amount===rule.amount&&r.successCondition.name==='Restrained'){
  return {resource,feature:rule.feature,amount:rule.amount,alternatives:[{decision:'condition',key:'successCondition',benefit:'Make target temporarily Restrained'},{decision:'relocate',key:'forcedMovement',benefit:'Pull target into Melee range'}],benefit:'choose one of the qualified effects'};
 }
 if(keys.length!==1)return null;
 const key=keys[0],benefit=key==='successProficiency'?'+1 damage Proficiency':key==='successCondition'?'temporary '+r.successCondition.name:key==='successDrain'?'target marks 1 Stress'+(r.peerTargetRef?' (no PvP recovery)':' and clear 1 Stress if marked'):'the declared forced movement';
 return {resource,feature:rule.feature,amount:rule.amount,key,benefit};
}
// Persist the selected policy in the immutable plan; historical settled
// actions without this field remain readable and cannot acquire new effects.
export function postHitCostOption(plan){
 if(!plan?.successCostReview)return null;
 const expected=derivePostHitCostOption(plan);
 if(!expected||hash(expected)!==hash(plan.successCostReview))throw Error('Exact planned post-hit election required');
 return expected;
}
export function postHitCostDecisions(option){return option.payments?[...option.payments.map(v=>v.decision??v.resource+'_only'),'both','decline']:[...(option.alternatives?.map(v=>v.decision)??['activate']),'decline'];}

export function postHitCostSelectionAvailable(option,decision,available){
 if(!option.payments)return decision==='decline'||available(option);
 const chosen=option.payments.filter(v=>decision==='both'||decision===(v.decision??v.resource+'_only'));
 return decision==='decline'||chosen.length>0&&[...new Set(chosen.map(v=>v.resource))].every(resource=>available({resource,amount:chosen.filter(v=>v.resource===resource).reduce((sum,v)=>sum+v.amount,0)}));
}
export function selectedHitResourceCost(plan,request,resource){
 const rule=resource==='hope'?plan.successHopeCost:plan.successStressCost;
 if(!postHitCostSelected(plan,request,resource))return null;
 if(rule?.payments)return aggregateHitPayments(rule.payments.filter(v=>Object.hasOwn(request,v.key)));
 return rule??null;
}
export function postHitCostSelected(plan,request,resource){
 const option=postHitCostOption(plan);
 return !option||(option.payments?option.payments.filter(v=>!resource||v.resource===resource):option.alternatives??[option]).some(v=>Object.hasOwn(request,v.key));
}
// Same effective request is derived during execution and historical verification.
// A decline removes only the optional rider; no new target or roll terms.
export function postHitAttackRequest(plan,notice,verdict,original){
 const r=plan?.input?.effect?.request,option=postHitCostOption(plan);
 if(!option)return r;
 if(notice?.reviewKind!=='success_cost'||verdict?.status!=='recorded'||verdict.noticeRef!==notice.id||
    verdict.originalRollId!==original?.id||notice.originalRollId!==original.id||verdict.choice?.messageId!==notice.messageId||
    !postHitCostDecisions(option).includes(verdict.choice.decision)||verdict.faces?.length!==0||
    !(original.sequence<notice.sequence&&notice.sequence<verdict.sequence))throw Error('Exact independent post-hit cost election required');
 if(option.payments){
  return Object.fromEntries(Object.entries(r).filter(([key])=>!option.payments.some(v=>v.key===key)||option.payments.some(v=>v.key===key&&(verdict.choice.decision==='both'||verdict.choice.decision===(v.decision??v.resource+'_only')))));
 }
 if(option.alternatives){
  const chosen=option.alternatives.find(v=>v.decision===verdict.choice.decision);
  return Object.fromEntries(Object.entries(r).filter(([key])=>!option.alternatives.some(v=>v.key===key)||chosen?.key===key));
 }
 if(verdict.choice.decision==='activate'){
  if(option.target){
   // Re-evaluate the exact recorded natural faces and immutable roll terms,
   // not the group's minimum Difficulty or an untrusted success flag.
   const terms=plan.prospectiveRequest,faces=[original.hope,original.fear,...(original.advDice??[])];let i=0;
   const result=dualityRoll({...terms,...helperRollOptions(terms)},()=>faces[i++]);
   if(i!==faces.length||result.duality!=='Critical'&&result.total<option.target.difficulty)throw Error('Exact successful selected condition target required');
  }
  return r;
 }
 const {[option.key]:ignored,...base}=r;
 return base;
}
export function verifyOwnerRolledEffect(db,row){
 const r=row.request,c=row.campaignId,proof=row.rollProof;
 if(r.resolution==='resolved_no_roll')return proof===undefined&&row.sideEffect!==true;
 if(r.resolution!=='requires_roll'||!proof)return false;
 const read=key=>{const v=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key);return v?JSON.parse(v.data):null;};
 const binding=read('owner-action-binding:'+hash(proof.requestRef)),plan=read(binding?.planRef??'owner-action-plan:'+hash([c,r.sourceRef])),settlement=read('action-roll:'+proof.requestRef);
 const request=db.prepare('SELECT data FROM vk3_requests WHERE campaign=? AND id=?').get(c,proof.requestRef);
 const dice=db.prepare("SELECT sequence,data FROM vk3_roll_events WHERE campaign=? AND request=? AND id=? AND kind IN ('roll','owner_reroll')").get(c,proof.requestRef,proof.rollRef);
 // SRD pp. 48, 51: feature-bound incidental travel is independent of
 // the Spellcast result. Its original feature use/entropy receipt is the
 // authority; it must not impersonate a generic Action Roll plan.
 if(proof.featureBindingHash){
  const b=read('feature-use-binding:'+hash(proof.requestRef)),use=b&&read(featureUseKey(b));
  if(!b||!use||!settlement||!request||!dice||!['native_pc_movement','native_domain_damage'].includes(row.kind)||b.kind!=='native_feature_use_binding'||b.requestRef!==proof.requestRef||hash(b)!==proof.featureBindingHash||
    b.actorId!==row.actorId||b.ownerUserId!==row.ownerUserId||b.sceneId!==row.sceneId||(row.kind==='native_pc_movement'?(row.sideEffect!==true||hash(featureMovementRequest(b,settlement.evidence.result,read))!==hash(r)):(settlement.evidence.result.success!==true||hash(b.damageFrame?.request)!==hash(r)||row.frameHash!==hash(b.damageFrame)))||use.requestRef!==proof.requestRef||use.bindingHash!==hash(b)||use.status!=='claimed_with_entropy')return false;
  // SRD pp. 48, 51: verify the bounded immutable replacement chain;
  // a cancelled declaration cannot become a second movement entitlement.
  let ref=proof.requestRef,current=b,depth=null;
  for(let i=0;i<=16;i++){
   const prior=read('feature-roll-predecessor:'+hash(ref));
   if(!prior){if(depth!==null&&depth!==0)return false;break;}
   if(i===16)return false;
   const pointer=read('feature-roll-replacement:'+hash(prior.oldRequestRef)),old=read('feature-use-binding:'+hash(prior.oldRequestRef));
   const action=db.prepare('SELECT data FROM vk3_actions WHERE campaign=? AND id=?').get(c,prior.oldRequestRef);
   if(!old||!action||prior.kind!=='native_feature_roll_replacement'||prior.campaignId!==c||prior.newRequestRef!==ref||prior.newBindingHash!==hash(current)||prior.oldBindingHash!==hash(old)||pointer?.receiptHash!==hash(prior)||pointer.receiptRef!==prior.id||pointer.newRequestRef!==ref||hash(JSON.parse(action.data))!==hash(prior.oldActionAfter)||prior.oldActionAfter.status!=='cancelled'||hash(old.input.movement??null)!==hash(b.input.movement??null)||hash(old.input.forced??null)!==hash(b.input.forced??null)||hash(old.paidRollModifier??null)!==hash(b.paidRollModifier??null)||old.sourceRef!==b.sourceRef||old.sourceRevision!==b.sourceRevision||old.actorId!==b.actorId||old.targetActorId!==b.targetActorId||old.feature!==b.feature||!Number.isSafeInteger(prior.depth)||prior.depth<1||prior.depth>16||depth!==null&&prior.depth!==depth)return false;
   depth=prior.depth-1;ref=prior.oldRequestRef;current=old;
  }
  const raw=JSON.parse(request.data),d=JSON.parse(dice.data);
  return b.requestHash===hash(raw)&&settlement.kind==='action_roll_metacurrency'&&settlement.effectsCommitted===true&&hash(settlement)===proof.settlementHash&&settlement.request.rollRef===proof.rollRef&&settlement.evidence.result.id===proof.rollRef&&d.id===proof.rollRef&&d.interactionBindingHash===proof.choiceHash&&hash(settlement.evidence.dice)===hash({...d,sequence:dice.sequence});
 }
 if(!plan||!binding||!settlement||!request||!dice)return false;
 let currentBinding=binding,currentPlan=plan,currentRef=proof.requestRef,depth=null;
 for(let i=0;currentBinding.planRef&&i<16;i++){
  const predecessor=read('owner-action-predecessor:'+hash(currentRef)),pointer=predecessor&&read('owner-action-replacement:'+hash(predecessor.oldRequestRef)),old=predecessor&&read('owner-action-binding:'+hash(predecessor.oldRequestRef)),oldPlan=old&&read(old.planRef??'owner-action-plan:'+hash([c,r.sourceRef]));
  if(!predecessor||!old||!oldPlan||predecessor.newBindingHash!==hash(currentBinding)||predecessor.oldBindingHash!==hash(old)||old.planHash!==hash(oldPlan)||predecessor.newRequestRef!==currentRef||pointer?.receiptHash!==hash(predecessor)||pointer.newRequestRef!==currentRef||old.sourceRef!==binding.sourceRef||old.sourceRevision!==binding.sourceRevision||old.ownerUserId!==binding.ownerUserId||hash(oldPlan.input)!==hash(currentPlan.input)&&!verifyInterruptedActionReAdjudication(predecessor,oldPlan,currentPlan)||!Number.isSafeInteger(predecessor.depth)||predecessor.depth<1||predecessor.depth>16||depth!==null&&predecessor.depth!==depth||!verifyPaidModifierTransition((_c,k)=>read(k),c,oldPlan.prospectiveRequest,currentPlan.prospectiveRequest,predecessor,currentBinding.planRef))return false;
  depth=predecessor.depth-1;currentBinding=old;currentPlan=oldPlan;currentRef=predecessor.oldRequestRef;
 }
 if(currentBinding.planRef||depth!==null&&depth!==0)return false;
 const {status,...terms}=JSON.parse(request.data),d=JSON.parse(dice.data);
 if(paidOwnerModifierRefs(terms,'experience').some(m=>!verifyExperiencePayment(db,c,read(m.id))))return false;
 // SRD 2.0 p. 51: a legal Close move bundled with an action roll is
 // independent of the roll's success, including a condition recovery roll.
 const planned=plan.input.effect,bundled=row.kind==='native_pc_movement'&&planned.movement;
 const election=planned.kind==='attack'&&settlement.evidence.result.success&&postHitCostOption(plan)?readOwnerReviewEvidence(db,c,proof.requestRef,'success_cost'):null;
 const effective=election?postHitAttackRequest(plan,election.notice,election.verdict,{...d,sequence:dice.sequence}):planned.request;
 if((row.sideEffect===true)!==Boolean(bundled&&planned.kind!=='attack'))return false;
 let expected=planned.movement;
 if(bundled&&planned.movementHitBands&&settlement.evidence.result.success){
  const hit=read('pc-attack:'+hash(proof.requestRef));
  if(!hit||hash(hit.request)!==hash(effective)||!verifyOwnerRolledEffect(db,hit)||Boolean(hit.forcedMovement)!==Boolean(effective.forcedMovement))return false;
  expected=movementAfterForcedEffect(planned,hit.forcedMovement);
 }
 const matchingEffect=bundled?hash(expected)===hash(r):
  hash(effective)===hash(r)&&planned.kind===({native_pc_movement:'movement',native_pc_attack:'attack',native_project_roll:'project'}[row.kind]??'condition_recovery');
 return plan.kind==='native_owner_action_roll_plan'&&plan.inputHash===hash(plan.input)&&hash(plan)===proof.planHash&&hash(plan.prospectiveRequest)===hash(terms)&&matchingEffect&&binding.kind==='native_owner_action_roll_binding'&&binding.planHash===proof.planHash&&binding.requestRef===proof.requestRef&&settlement.kind==='action_roll_metacurrency'&&settlement.effectsCommitted===true&&hash(settlement)===proof.settlementHash&&settlement.request.rollRef===proof.rollRef&&((!!bundled&&!planned.movementOnSuccess)||row.kind==='native_project_roll'||row.kind==='native_pc_movement'&&planned.incidental===true||settlement.evidence.result.success===true)&&settlement.evidence.result.id===proof.rollRef&&d.id===proof.rollRef&&d.interactionBindingHash===proof.choiceHash&&hash(settlement.evidence.dice)===hash({...d,sequence:dice.sequence});
}
