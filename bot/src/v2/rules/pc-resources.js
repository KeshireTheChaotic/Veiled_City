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
  const after=Math.max(0,Math.min(max,before+amount));
  if(amount>0&&before+amount>max||amount<0&&['hope'].includes(resourceName)&&before+amount<0)fail('Insufficient resources or cost overflow.');
  return {before,max,after};
}

// SRD 2.0: full Stress supplies Vulnerable until at least one slot clears.
export function stressVulnerable(stress){
  if(!Number.isSafeInteger(stress?.current)||!Number.isSafeInteger(stress?.max)||stress.max<1||stress.current<0||stress.current>stress.max)fail('Verified Stress capacity required.');
  return stress.current===stress.max;
}

// Imposed Stress is not a voluntary feature cost. At capacity, mark one HP
// instead; no attack severity, resistance or Armor choice is involved.
export function imposedStressOutcome({stress,hp}){
  const full=stressVulnerable(stress);
  if(!Number.isSafeInteger(hp?.max)||hp.max<1||hp.max>12||!Number.isSafeInteger(hp.current)||hp.current<0||hp.current>=hp.max)fail('Living PC with available HP required.');
  const afterStress=full?{...stress}:{...stress,current:stress.current+1};
  const afterHp=full?{...hp,current:hp.current+1}:{...hp};
  return {stress:afterStress,hp:afterHp,stressMarked:full?0:1,hpMarked:full?1:0,stressVulnerable:stressVulnerable(afterStress),deathChoiceRequired:full&&afterHp.current===hp.max};
}

// A resolved recovery retains death ancestry for audit. It is not a pending
// death move. Other lifecycle states remain barred from ordinary actions.
export function ordinaryPcLifeReady(life){
  return life?.status==='active'&&(life.deathState===null||life.deathState?.status==='recovered');
}
