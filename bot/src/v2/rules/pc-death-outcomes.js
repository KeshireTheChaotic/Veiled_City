// Rule reference (native audit):
// SRD 2.0 p. 53: Blaze of Glory, Avoid Death, Risk It All
// p. 50: final HP. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md section 9: owner-private choice and lifecycle.
/** Native result mapping for owner-selected death moves; no dice, PC choice, or writes. */
import {hopeCap} from './pc-resources.js';
import {ownedItemEffect} from './owned-item-effects.js';
import {dualityRoll} from './dice.js';
import {hopeCapacityPlan,nativeResourcePlan} from './native-resource-plan.js';
import {armorRiskHopeSpend} from './srd-armor-profiles.js';

export function riskItAllOutcome(duality){
  return duality==='Fear'?'dead':duality==='Critical'?'recovered':'allocate_recovery';
}

// SRD 2.0 pp. 53, 78: Risk It All compares the Hope and Fear results;
// a source-qualified Hope Die bonus modifies the comparison and recovery.
// Preserve the actual d12 faces separately; never request an extra die.
// SRD p. 74: the optional paid bonus stacks with the carried p.78 bonus.
export function riskItAllRoll(data,rng,hopeSpent=0){
  if(!Number.isSafeInteger(hopeSpent)||hopeSpent<0)throw Error('Exact Risk It All Hope expenditure required');
  const paid=hopeSpent?armorRiskHopeSpend(data):null;
  if(hopeSpent&&!paid)throw Error('Exact equipped Risk It All Hope payment source required');
  if(paid)nativeResourcePlan({current:data.resources.hope,max:data.resources.hope_max},-hopeSpent);
  const bonus=ownedItemEffect(data,'risk_hope_die'),roll=dualityRoll({},rng);
  if(!bonus&&!paid)return roll;
  const amount=(bonus?.amount??0)+hopeSpent,hopeTotal=roll.hope+amount,total=hopeTotal+roll.fear;
  if(!Number.isSafeInteger(total))throw Error('Death die bonus exceeds supported capacity');
  return {...roll,total,duality:hopeTotal===roll.fear?'Critical':hopeTotal>roll.fear?'Hope':'Fear',
    hopeBonus:{...bonus,amount,natural:roll.hope,total:hopeTotal,...(paid?{payment:{source:paid,amount:hopeSpent}}:{})}};
}

// Re-derive the saved result from its immutable actor frame and raw faces.
// The same budget is used for private owner controls and actual settlement.
export function riskRecoveryBudget(outcome){
  const roll=outcome?.roll;
  if(!roll||!Number.isSafeInteger(roll.hope)||roll.hope<1||roll.hope>12||
     !Number.isSafeInteger(roll.fear)||roll.fear<1||roll.fear>12)
    throw Error('Exact saved native recovery dice required');
  const faces=[roll.hope,roll.fear];
  const spent=outcome.hopeSpent??0;
  const expected=riskItAllRoll(outcome.actorBefore?.data,()=>faces.shift(),spent);
  if(spent&&(!outcome.before?.hope||outcome.after?.hope?.hope!==outcome.before.hope.hope-spent||outcome.after.hope.revision!==outcome.before.hope.revision+1))throw Error('Exact saved native recovery bonus payment required');
  if(JSON.stringify(roll.hopeBonus??null)!==JSON.stringify(expected.hopeBonus??null)||
     roll.duality!==expected.duality||expected.duality!=='Hope'||roll.total!==expected.total)
    throw Error('Exact saved native recovery bonus required');
  return Math.min(expected.hopeBonus?.total??expected.hope,
    outcome.after.defenses.hp.current+outcome.after.life.stress.current);
}

export function avoidDeathOutcome(data,hope,level){
  // SRD p. 76: one or more carried Phoenix Feathers add +1 to the scar roll.
  const bonus=ownedItemEffect(data,'scar_roll'),scar=hope+(bonus?.amount??0)<=level,cap=hopeCap(data),hope_max=hopeCapacityPlan(cap,scar?-1:0).after;
  return {scar,hope_max,result:scar&&cap===1?'journey_ended':'unconscious',...(bonus?{scarRoll:{natural:hope,total:hope+bonus.amount,...bonus}}:{})};
}

// SRD 2.0 p. 53, Avoid Death: actual ally HP recovery or completed long rest
// ends unconsciousness. Waking alone does not clear HP or restore Hope slots.
export function wakeAfterAvoidDeath(life,{allyHpCleared=0,completedLongRest=false}={}){
 if(!Number.isSafeInteger(allyHpCleared)||allyHpCleared<0||typeof completedLongRest!=='boolean')throw Error('Exact committed recovery required');
 return life?.status==='active'&&life.deathState?.status==='unconscious'&&(allyHpCleared>0||completedLongRest)
  ?{...life.deathState,status:'recovered'}:life?.deathState;
}
