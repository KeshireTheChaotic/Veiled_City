// Rule reference (native audit):
// SRD 2.0 p. 49: Hope cap
// p. 50: HP, Stress and overflow
// p. 52: conditions
// p. 53: death scars and resource spending
// p. 72: Armor.
// SRD pp. 49-50,53,69: resolve ordinary Duality gains before a
// voluntary successful-hit cost. Veiled City AGENTS.md (2026-12-03):
// hostile PC resolution suppresses all player gains, not costs.
export function actionRollPlayerGains(life,duality,{suppress=false,fearHope=0}={}){
 return {hopeGain:suppress?0:Math.min(duality==='Fear'?fearHope:1,life.hope.cap-life.hope.hope),
  criticalClear:!suppress&&duality==='Critical'?Math.min(1,life.life.stress.current):0};
}
export function postHitPaymentAvailable(life,resource,amount,duality,options={}){
 const {hopeGain,criticalClear}=actionRollPlayerGains(life,duality,options);
 return resource==='hope'?life.hope.hope+hopeGain>=amount:resource==='stress'?life.life.stress.max-life.life.stress.current+criticalClear+(!options.suppress?Math.min(life.life.stress.current-criticalClear,options.successStressClear??0):0)>=amount:true;
}
// SRD pp. 49,53,63,67: sum separately qualified voluntary costs.
// Preserve single-payment receipt shape and retain each source in a compound debit.
export function aggregateHitPayments(payments){
 if(!payments.length)return null;
 if(payments.length===1){const {feature,amount}=payments[0];return {feature,amount};}
 return {feature:'Independent hit features',amount:payments.reduce((sum,p)=>sum+p.amount,0),payments:payments.map(({key,feature,amount})=>({key,feature,amount}))};
}
// SRD pp. 53,63,67: a consequence verifies its own payment component,
// the total debit, and the caller's exact source-qualified damage claim.
export function hitPaymentIncludes(rule,key,feature,amount,spent){
 if(!rule||rule.amount!==spent)return false;
 if(!rule.payments)return rule.feature===feature&&rule.amount===amount;
 const rows=rule.payments;
 return Array.isArray(rows)&&rows.length>1&&new Set(rows.map(v=>v.key)).size===rows.length&&rows.every(v=>Number.isSafeInteger(v.amount)&&v.amount>0)&&rows.reduce((sum,v)=>sum+v.amount,0)===rule.amount&&rows.some(v=>v.key===key&&v.feature===feature&&v.amount===amount);
}
// SRD pp. 49-50,53,73: voluntary costs must be fully payable; mandatory
// Stress overflow is distinct. Shared weapon and Spellcast roll arithmetic.
export function voluntaryRollCostPlan(before,resource,amount){
 if(!Number.isSafeInteger(amount)||amount<1||!['hope','stress'].includes(resource))throw Error('Exact voluntary roll cost required');
 if(resource==='hope'){
  const plan=nativeResourcePlan({current:before.hope.hope,max:before.hope.cap},-amount);
  return {...before,hope:{...before.hope,hope:plan.after,revision:before.hope.revision+1}};
 }
 const plan=nativeResourcePlan(before.life.stress,amount);
 return {...before,life:{...before.life,stress:{...before.life.stress,current:plan.after},revision:before.life.revision+1}};
}
/** Pure arithmetic only; no source, consent or mutation authority. */
const fail=code=>new Error(code);
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)
  &&Object.keys(value).sort().join()===keys;

export function nativeResourcePlan(balance,delta,{overflow='hold'}={}){
  if(!exact(balance,'current,max')||![balance.current,balance.max,delta].every(Number.isSafeInteger)
    ||balance.max<0||balance.current<0||balance.current>balance.max||!['hold','cap'].includes(overflow))throw fail('native_resource_operation_shape');
  const raw=balance.current+delta;
  if(!Number.isSafeInteger(raw)||raw<0||overflow==='hold'&&raw>balance.max)throw fail('native_resource_operation_capacity');
  const after=Math.min(balance.max,raw);
  return Object.freeze({before:balance.current,after,delta:after-balance.current});
}

// SRD 2.0 pp. 49,53,81,83: scars cross out Hope slots, healing restores
// slots. The final lost slot ends the character's journey; capacity is not
// current Hope and this pure helper grants no lifecycle authority.
export function hopeCapacityPlan(cap,delta){
 if(!Number.isSafeInteger(cap)||cap<1||cap>6||!Number.isSafeInteger(delta)||!Number.isSafeInteger(cap+delta))throw Error('Exact Hope capacity and scar change required');
 const after=Math.max(0,Math.min(6,cap+delta));
 return {before:cap,after,delta:after-cap};
}

// SRD 2.0 pp. 50, 52-53, 60, 80-84: clear marked HP, Stress or Armor
// only up to the amount actually marked. This is not Hope spending, a
// compulsory mark, or recovery authority; callers bind the source and choice.
export function markedSlotRecoveryPlan(balance,amount){
 if(!Number.isSafeInteger(amount)||amount<0)throw Error('Exact nonnegative marked-slot recovery required');
 return nativeResourcePlan(balance,-Math.min(balance?.current,amount));
}

// SRD 2.0 pp. 50, 60: capped recovery after a source-qualified successful attack.
// The caller supplies the printed rule and actual claimed die; this is arithmetic only.
export function conditionalRecoveryPlan(balance,rule,face){
 nativeResourcePlan(balance,0);
 if(!exact(rule,'amount,face,resource,sides')||!['hp','stress'].includes(rule.resource)||![rule.amount,rule.face,rule.sides,face].every(Number.isSafeInteger)||rule.amount<1||rule.sides<2||rule.face<1||rule.face>rule.sides||face<1||face>rule.sides)throw Error('Exact printed conditional recovery and die required');
 return markedSlotRecoveryPlan(balance,face===rule.face?rule.amount:0);
}

// SRD 2.0 pp. 49-50,72-74: Armor costs and on-mark effects.
// Painful (p. 73) imposes Stress per actual slot marked; Divine (p. 74)
// gains Hope per actual slot marked. A waived mark is zero, not a cost.
// The caller must qualify the equipped source, owner choice and transaction.
// Keep separate mandatory Stress batches: each individual mark can overflow.
export function armorSlotMarkPlan(balance,amount,{stressPerMark=0,hopePerMark=0}={}){
 if(![amount,stressPerMark,hopePerMark].every(Number.isSafeInteger)||amount<0||amount>12||stressPerMark<0||stressPerMark>1||hopePerMark<0||hopePerMark>1||stressPerMark&&hopePerMark)throw Error('Exact Armor mark effects required');
 const armor=nativeResourcePlan(balance,amount);
 return {armor,stressBatches:stressPerMark?Array.from({length:armor.delta},()=>stressPerMark):[],hopeAward:armor.delta*hopePerMark};
}

// SRD 2.0 pp. 50, 93: mandatory Stress at capacity marks one HP instead.
export function imposedStressPlan(balance,amount=1){
 if(!Number.isSafeInteger(amount)||amount<1)throw Error('Positive imposed Stress amount required');
 const current=nativeResourcePlan(balance,0);
 // SRD 2.0 p. 50: when one or more mandatory Stress cannot be marked,
 // mark one HP instead. Do not partially settle an unaffordable batch.
 if(balance.max-balance.current<amount)return Object.freeze({...current,hpMarked:1});
 return Object.freeze({...nativeResourcePlan(balance,amount),hpMarked:0});
}

// SRD 2.0 pp. 50, 93: resolve each compulsory Stress instruction in order.
// A batch that cannot be marked costs one HP instead. The caller supplies
// remaining HP (PC unmarked slots or NPC HP remaining) and owns the write.
export function imposedStressBatchPlan(balance,batches,remainingHp){
 if(!Array.isArray(batches)||!Number.isSafeInteger(remainingHp)||remainingHp<0)throw Error('Exact compulsory Stress batches and remaining HP required');
 const {before}=nativeResourcePlan(balance,0);
 let current=before,hpMarked=0;
 for(const amount of batches){
  if(amount===undefined)throw Error('Explicit compulsory Stress amount required');
  const plan=imposedStressPlan({current,max:balance.max},amount);
  current=plan.after;
  hpMarked=Math.min(remainingHp,hpMarked+plan.hpMarked);
 }
 return Object.freeze({before,after:current,delta:current-before,hpMarked});
}

// SRD 2.0 pp. 56-58, 60-65: Quick/Ricochet pay for one extra target;
// Bouncing pays per additional creature or per target (printed variant);
// Volleyed pays one Hope for the group. This is only arithmetic on the
// already-qualified current additional-target rule projection, not a source
// descriptor or target/owner check. The 12-extra limit is the existing
// native request-processing bound, not a new printed rule.
export function additionalTargetPaymentPlan(additionalCount,rule){
 if(!exact(rule,'includesPrimary,resource'))throw Error('Exact paid target cost projection required');
 const {resource,includesPrimary}=rule;
 if(!Number.isSafeInteger(additionalCount)||additionalCount<0||additionalCount>12||!['hope','stress'].includes(resource)||typeof includesPrimary!=='boolean'||resource==='hope'&&includesPrimary||additionalCount===0&&!includesPrimary)throw Error('Exact paid additional-target count required');
 return Object.freeze({resource,amount:resource==='hope'?1:additionalCount+Number(includesPrimary)});
}
