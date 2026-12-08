// Rule reference (native audit):
// SRD 2.0 p. 49: Hope cap
// p. 50: HP, Stress and overflow
// p. 52: conditions
// p. 53: death scars and resource spending
// p. 72: Armor.
import {imposedStressPlan,markedSlotRecoveryPlan,nativeResourcePlan} from './native-resource-plan.js';
/** Pure PC pool/marked-slot arithmetic. No ownership, consent, spending or effect authority. */
const fail=message=>{throw Object.assign(new Error(message),{code:'PC_NATIVE_ELIGIBILITY',expected:true});};
export function hopeCap(data){const cap=data.resources?.hope_max??6;
  if(!Number.isSafeInteger(cap)||cap<0||cap>6)fail("Verified permanent Hope-slot cap required.");return cap;
}

export function pcEffectResource(data,resourceName,amount){
  if(!['hope','hp','stress','armor'].includes(resourceName)||!Number.isSafeInteger(amount))fail('Verified native pool and integer resource delta required.');
  const fail=message=>{throw Object.assign(new Error(message),{code:'PC_EFFECT_AUTHORITY',expected:true});};
  const resource=data.resources?.[resourceName],before=resourceName==='hope'?resource:resource?.current,max=resourceName==='hope'?hopeCap(data):resource?.max;
  if(!Number.isSafeInteger(before)||!Number.isSafeInteger(max)||before<0||before>max)fail('Verified current resource required.');
  if(amount>max-before||resourceName==='hope'&&amount< -before)fail('Insufficient resources or cost overflow.');
  const plan=amount<0&&resourceName!=='hope'?markedSlotRecoveryPlan({current:before,max},-amount):nativeResourcePlan({current:before,max},amount);
  return {before,max,after:plan.after};
}

// SRD 2.0: full Stress supplies Vulnerable until at least one slot clears.
export function stressVulnerable(stress){
  if(!Number.isSafeInteger(stress?.current)||!Number.isSafeInteger(stress?.max)||stress.max<1||stress.current<0||stress.current>stress.max)fail('Verified Stress capacity required.');
  return stress.current===stress.max;
}

// Imposed Stress is not a voluntary feature cost. At capacity, mark one HP
// instead; no attack severity, resistance or Armor choice is involved.
export function imposedStressOutcome({stress,hp},amount=1){
  stressVulnerable(stress);
  if(!Number.isSafeInteger(hp?.max)||hp.max<1||hp.max>12||!Number.isSafeInteger(hp.current)||hp.current<0||hp.current>=hp.max)fail('Living PC with available HP required.');
  const plan=imposedStressPlan({current:stress.current,max:stress.max},amount);
  const afterStress={...stress,current:plan.after};
  const afterHp={...hp,current:hp.current+plan.hpMarked};
  return {stress:afterStress,hp:afterHp,stressMarked:plan.delta,hpMarked:plan.hpMarked,stressVulnerable:stressVulnerable(afterStress),deathChoiceRequired:plan.hpMarked>0&&afterHp.current===hp.max};
}

// A resolved recovery retains death ancestry for audit. It is not a pending
// death move. Other lifecycle states remain barred from ordinary actions.
export function ordinaryPcLifeReady(life){
  return life?.status==='active'&&(life.deathState===null||life.deathState?.status==='recovered');
}
