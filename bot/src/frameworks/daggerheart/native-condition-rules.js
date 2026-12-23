// Rule reference (native audit):
// SRD 2.0 p. 50: Stress and Vulnerable; pp. 51-52: movement and conditions; p. 53: stacking and ongoing effects. Source-specific conditions follow the printed card or adversary feature.
/** Pure Daggerheart roll and movement rules for already validated native conditions. */
const LANES='adversary:traffic-saint:all-lanes-stop';

export function incomingConditionOdds(offer,proposal={}){
  const adv=Number(proposal.advantage===true)+Number(!!offer.native_conditions?.length),dis=Number(proposal.disadvantage===true);
  return {advantage:adv>dis,disadvantage:dis>adv};
}

export function movementConditionIssue(conditions,{range=null,rangeBands}={}){
  for(const condition of conditions){
    // Daggerheart's Restrained condition bars movement entirely; Unlike All Lanes Stop,
    // it has no range-based exception. Callers pass only source-validated conditions.
    if((condition.data?.condition??condition.data?.cause?.condition)==='Restrained')return 'NATIVE_MOVEMENT_RESTRAINED';
    const limit=condition.data?.maxMovement??(condition.data?.feature===LANES?'Very Close':null);
    if(limit!==null&&(!rangeBands.includes(limit)||!rangeBands.includes(range)||rangeBands.indexOf(range)>rangeBands.indexOf(limit)))
      return 'NATIVE_MOVEMENT_LIMIT_VERY_CLOSE';
  }
  return null;
}
