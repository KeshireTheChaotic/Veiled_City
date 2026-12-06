// SRD 2.0 pp. 53,73-74,90: Shifting and Timeslowing.
// A voluntarily paid pre-attack modifier is separate from reducing damage.
// No caller-selected cost, modifier or die size. Source ownership and
// delivery are checked by the ordinary incoming attack authority.
import {armorSlotMarkPlan} from './native-resource-plan.js';
import {armorMarkStressSource,armorMarkHopeSource} from './incoming-damage.js';
import {ordinaryPcLifeReady,stressVulnerable} from './pc-resources.js';
import {successStressFrame} from './action-success-stress.js';
import {diceSpec} from './dice.js';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const armorAttackDefenseDecision='mark_armor_attack_defense';
export const confirmsIncomingDefense=decision=>decision==='confirm_base_defenses'||decision===armorAttackDefenseDecision;
export function validArmorAttackDefense(source){
 return !!source&&typeof source.itemId==='string'&&source.itemId.length>0&&source.itemId.length<=256&&/^[a-f0-9]{64}$/.test(source.itemHash)&&source.cost===1&&
  Object.keys(source).sort().join(',')===(source.kind==='evasion_die'?'cost,itemHash,itemId,kind,sides,slots':source.kind==='evasion_armor_score'?'basis,cost,itemHash,itemId,kind,slots':'cost,itemHash,itemId,kind,slots')&&
  (source.kind==='attack_disadvantage'||source.kind==='evasion_die'&&source.sides===4||source.kind==='evasion_armor_score'&&['total','available'].includes(source.basis))&&
  source.slots&&Object.keys(source.slots).sort().join(',')==='current,max'&&
  Number.isSafeInteger(source.slots.current)&&Number.isSafeInteger(source.slots.max)&&source.slots.current>=0&&source.slots.current<source.slots.max&&source.slots.max<=12;
}
export function armorAttackCost(terms,before,frame=null){
 const source=terms.preAttackDefense;
 if(!validArmorAttackDefense(source)||before?.campaignId!==terms.campaignId||before.actorId!==terms.actorId||before.ownerUserId!==terms.ownerUserId||before.controlRevision!==terms.controlRevision||!Number.isSafeInteger(before.revision)||before.revision<1||!same(before.armorSlots,source.slots))throw Error('Current affected owner Armor cost required');
 // SRD pp. 49-50,72-74: voluntary Armor payment is still an actual
 // Armor mark. Divine awards capped Hope; Painful imposes Stress (not a
 // voluntary Stress cost). Reuse the established mandatory-Stress frame.
 const ref=terms.defenses?.sourceRef,stress=armorMarkStressSource(ref),hope=armorMarkHopeSource(ref);
 const plan=armorSlotMarkPlan(before.armorSlots,source.cost,{stressPerMark:Number(stress),hopePerMark:Number(hope)});
 let after={...before,armorSlots:{...before.armorSlots,current:plan.armor.after},revision:before.revision+1};
 if(!stress&&!hope)return {before,after};
 if(!frame||!same(frame.defenses,before)||!ordinaryPcLifeReady(frame.life)||
  [frame.life,frame.hope].some(v=>v?.campaignId!==terms.campaignId||v.actorId!==terms.actorId||v.ownerUserId!==terms.ownerUserId||!Number.isSafeInteger(v.revision)||v.revision<1)||
  frame.life.controlRevision!==terms.controlRevision||!Number.isSafeInteger(frame.hope.hope)||!Number.isSafeInteger(frame.hope.cap)||frame.hope.cap<1||frame.hope.cap>6||frame.hope.hope<0||frame.hope.hope>frame.hope.cap)throw Error('Exact voluntary Armor mark resource frame required');
 const marked=stress?successStressFrame(frame,plan.stressBatches[0]):null;
 // Final HP requires a distinct owner death window before attack entropy.
 // Until that interruption is qualified, do not claim dice or silently
 // waive the mandatory Stress. Ordinary base defense remains available.
 if(marked?.deathChoiceRequired)throw Error('Final HP from pre-attack Armor payment requires death interruption');
 if(marked)after={...after,hp:marked.after.defenses.hp};
 const gain=Math.min(plan.hopeAward,frame.hope.cap-frame.hope.hope);
 const resources={...frame,defenses:after,life:marked?.after.life??frame.life,hope:gain?{...frame.hope,hope:frame.hope.hope+gain,revision:frame.hope.revision+1}:frame.hope};
 return {before,after,markEffects:{sourceRef:ref,before:frame,after:resources,stressMarked:marked?.stressMarked??0,hpMarked:marked?.hpMarked??0,hopeGain:gain,newVulnerable:stress&&!stressVulnerable(frame.life.stress)&&stressVulnerable(resources.life.stress)}};
}
// SRD pp. 50,53,90: a payment that fills Stress makes the wearer Vulnerable
// before the attack. Only the authoritative post-payment candidate supplies
// the affected attack odds and source-qualified damage modifier.
export function armorAttackPostPayment(terms,cost,next){
 const strip=({ruleFingerprint,preAttackDefense,advantage,disadvantage,damageExpression,...rest})=>rest;
 const option=cost.after.armorSlots.current===cost.after.armorSlots.max?undefined:{...terms.preAttackDefense,slots:cost.after.armorSlots};
 if(!same(strip(next),strip(terms))||!same(next.preAttackDefense,option)||!/^[a-f0-9]{64}$/.test(next.ruleFingerprint))throw Error('Pre-attack Armor cost changed unrelated attack terms');
 const changed=next.advantage!==terms.advantage||next.disadvantage!==terms.disadvantage||next.damageExpression!==terms.damageExpression;
 if(changed){
  const a=diceSpec(terms.damageExpression),b=diceSpec(next.damageExpression);
  if(!cost.markEffects?.newVulnerable||next.advantage!==true||next.disadvantage!==false||a.count!==b.count||a.sides!==b.sides||b.mod<a.mod)throw Error('Unqualified pre-attack Armor mark modifier change');
 }
 return changed?{advantage:next.advantage,disadvantage:next.disadvantage,damageExpression:next.damageExpression,ruleFingerprint:next.ruleFingerprint}:null;
}
export function verifyArmorAttackPayment(terms,pre){
 const expected=armorAttackCost(terms,pre.before,pre.markEffects?.before),{face,postPayment,...saved}=pre;
 if(!same(saved,expected))throw Error('Exact committed pre-attack Armor mark required');
 if(!postPayment)return terms;
 if(Object.keys(postPayment).sort().join(',')!=='advantage,damageExpression,disadvantage,ruleFingerprint')throw Error('Exact post-payment attack terms required');
 const next={...terms,...postPayment,preAttackDefense:expected.after.armorSlots.current===expected.after.armorSlots.max?undefined:{...terms.preAttackDefense,slots:expected.after.armorSlots}};
 if(!same(armorAttackPostPayment(terms,expected,next),postPayment))throw Error('Exact committed post-payment attack modifier required');
 return next;
}
// SRD pp. 67-68,72: Armor Score is capacity; available Armor Score
// is remaining unmarked slots after the feature's required mark.
export function armorScoreEvasionBonus(source){
 if(!validArmorAttackDefense(source)||source.kind!=='evasion_armor_score')throw Error('Exact Armor Score defense source required');
 return source.basis==='total'?source.slots.max:source.slots.max-source.slots.current-source.cost;
}
// SRD pp. 47-49,67-68,73-74,90: one source-qualified optional
// pre-attack contribution, independent of the attacker's dice family.
// Pure arithmetic: the caller owns source/choice/payment/entropy receipts.
export function armorAttackDefenseContribution(source,choice,face){
 if(choice!==armorAttackDefenseDecision){
  if(choice!=='confirm_base_defenses'||face!==undefined)throw Error('Exact base defense choice required');
  return {evasionBonus:0,disadvantage:0};
 }
 if(!validArmorAttackDefense(source))throw Error('Exact printed pre-attack Armor defense required');
 if(source.kind==='evasion_die'){
  if(!Number.isSafeInteger(face)||face<1||face>source.sides)throw Error('Exact pre-attack Evasion die required');
  return {evasionBonus:face,disadvantage:0};
 }
 if(face!==undefined)throw Error('Unexpected pre-attack defense die');
 if(source.kind==='evasion_armor_score')return {evasionBonus:armorScoreEvasionBonus(source),disadvantage:0};
 return {evasionBonus:0,disadvantage:1};
}
export function incomingAttackRollTerms(terms,choice,face){
 const base={kind:'attack',modifier:terms.attackBonus,difficulty:terms.evasion,advantage:terms.advantage,disadvantage:terms.disadvantage};
 const effect=armorAttackDefenseContribution(terms.preAttackDefense,choice,face);
 // SRD p. 90: the GM rolls two d20s and selects the lower face.
 if(effect.disadvantage)return {...base,advantage:false,disadvantage:!base.advantage};
 return {...base,difficulty:base.difficulty+effect.evasionBonus};
}
// SRD pp. 47-49: PC odds are source counts, not the GM boolean pair.
// Return only the projected terms; never spend Armor or draw dice here.
export function peerAttackDefenseRollTerms(terms,choice,face){
 if(!terms||!Number.isSafeInteger(terms.evasion)||terms.evasion<1||
    ![terms.advantage,terms.disadvantage].every(v=>Number.isSafeInteger(v)&&v>=0))
  throw Error('Exact PC attack Evasion and source counts required');
 const effect=armorAttackDefenseContribution(terms.preAttackDefense,choice,face);
 const difficulty=terms.evasion+effect.evasionBonus,disadvantage=terms.disadvantage+effect.disadvantage;
 if(!Number.isSafeInteger(difficulty)||!Number.isSafeInteger(disadvantage))throw Error('PC defense modifier exceeds safe integer arithmetic');
 return {difficulty,advantage:terms.advantage,disadvantage};
}
