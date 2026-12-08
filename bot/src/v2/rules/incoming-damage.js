// Rule reference (native audit):
// SRD 2.0 pp. 50-51: thresholds and mitigation
// p. 53: incoming damage and death
// p. 72: Armor. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 7, 9.
// Only native readCandidate-produced terms can reach this confirmation gate.
// SRD p. 73 (Warded, Physical, Magic), p. 74 (Fortified).
// Optional flatReduction is confined to the source-qualified Warded family.
export function incomingDefenseTermsValid(d){
 if(!d||!['armorAllowed,armorReduction,resistance,sourceRef','armorAllowed,armorReduction,flatReduction,resistance,sourceRef'].includes(Object.keys(d).sort().join(','))||
  !['none','half','immune'].includes(d.resistance)||![1,2].includes(d.armorReduction)||typeof d.armorAllowed!=='boolean'||typeof d.sourceRef!=='string'||!d.sourceRef)return false;
 return !Object.hasOwn(d,'flatReduction')||Number.isSafeInteger(d.flatReduction)&&d.flatReduction>0&&d.flatReduction<=12&&/^armor:warded:[a-f0-9]{64}$/.test(d.sourceRef)&&d.resistance==='none'&&d.armorAllowed&&d.armorReduction===1;
}
export function qualifiedStaticDefense(d){
 if(!incomingDefenseTermsValid(d)||d.resistance!=='none')return false;
 if(d.sourceRef==='base')return d.armorAllowed&&d.armorReduction===1;
 if(/^armor:fortified:[a-f0-9]{64}$/.test(d.sourceRef))return d.armorAllowed&&d.armorReduction===2;
 if(/^armor:typed:[a-f0-9]{64}$/.test(d.sourceRef))return d.armorReduction===1;
 if(lastSlotWaiverSource(d.sourceRef)||minorStressSource(d.sourceRef)||severeStressSource(d.sourceRef)||armorMarkStressSource(d.sourceRef)||armorMarkHopeSource(d.sourceRef)||absorbingArmorSource(d.sourceRef))return d.armorAllowed&&d.armorReduction===1&&!Object.hasOwn(d,'flatReduction');
 return /^armor:warded:[a-f0-9]{64}$/.test(d.sourceRef)&&d.armorAllowed&&d.armorReduction===1;
}
// Apply the same native damage-type mitigation and printed flat reduction to
// preview, owner choice availability and final settlement.
export function mitigatedIncomingDamage(damage,defenses){
 const flat=defenses.flatReduction??0;
 if(!Number.isSafeInteger(flat)||flat<0||flat>12)throw Error('Verified incoming flat damage reduction required');
 return Math.max(0,damageAfterMitigation(damage,defenses.resistance)-flat);
}
import {damageAfterMitigation} from './damage-mitigation.js';
import {nativeResourcePlan,imposedStressPlan,armorSlotMarkPlan,imposedStressBatchPlan} from './native-resource-plan.js';
import {damageSeverityMarks,addSevereHp,postSeverityDamagePlan} from './damage-severity.js';
// SRD 2.0 pp. 72-74: Lined, a voluntary 1 Stress cost negates Minor damage.
// SRD pp. 72-74, Bulky: mandatory Stress after final Severe severity.
export const severeStressSource=ref=>typeof ref==='string'&&/^armor:severe-stress:[a-f0-9]{64}$/.test(ref);
// SRD p. 73: Painful reuses the compulsory Stress plan on an actual slot mark.
// SRD p. 74: Divine, gain Hope after an actual Armor mark, not a waived mark.
// SRD p. 73: Absorbing is an optional post-mitigation magic-damage recovery.
export const absorbingArmorSource=ref=>typeof ref==='string'&&/^armor:absorbing:[a-f0-9]{64}$/.test(ref);
export const armorMarkHopeSource=ref=>typeof ref==='string'&&/^armor:armor-mark-hope:[a-f0-9]{64}$/.test(ref);
export const armorMarkStressSource=ref=>typeof ref==='string'&&/^armor:armor-mark-stress:[a-f0-9]{64}$/.test(ref);
export const minorStressSource=ref=>typeof ref==='string'&&/^armor:minor-stress:[a-f0-9]{64}$/.test(ref);
// SRD pp. 50,68,73: a compulsory hit-triggered mark precedes a voluntary Lined cost.
export function minorStressDefenseAvailable({damage,major,defenses,stress,riders=null}){
 if(riders?.preDamageStress&&stress)stress={...stress,current:imposedStressPlan(stress,riders.preDamageStress).after};
 return minorStressSource(defenses.minorStressNegation??defenses.sourceRef)&&Number.isSafeInteger(stress?.current)&&Number.isSafeInteger(stress.max)&&stress.current>=0&&stress.current<stress.max&&mitigatedIncomingDamage(damage,defenses)>0&&mitigatedIncomingDamage(damage,defenses)<major;
}
// SRD 2.0 p. 73 Resilient; Veiled City MODERN_EQUIPMENT.md Armor: Last-Light.
// An owner-selected last slot reduces severity as usual; a 6 waives the mark.
export const lastSlotWaiverSource=ref=>typeof ref==='string'&&/^armor:last-slot:[a-f0-9]{64}$/.test(ref);
export function lastSlotArmorRollRequired({damage,armorSlots,defenses,useArmor}){
 if(Object.hasOwn(defenses,'lastSlotWaiver')&&(!lastSlotWaiverSource(defenses.lastSlotWaiver)||defenses.resistance!=='none'||defenses.armorReduction!==1||defenses.armorAllowed!==true||Object.hasOwn(defenses,'flatReduction')))throw Error('Exact printed last-slot Armor waiver required');
 return !!(defenses.lastSlotWaiver&&useArmor&&armorSlots.max>0&&armorSlots.current===armorSlots.max-1&&mitigatedIncomingDamage(damage,defenses)>0);
}

/** Pure PC marked-HP calculation from pinned incoming-attack-rules.js:485–509.
 * Requires native hit/defense/owner-choice authority outside this calculator.
 * Does not spend Armor, modify HP or select a death move.
 */
export function incomingDamageOutcome({damage,major,severe,hp,armorSlots,defenses,useArmor,lastSlotFace,useStress=false,stress,riders=null,recoverArmor=false}){
  if(![damage,major,severe,hp?.current,hp?.max,armorSlots?.current,armorSlots?.max].every(Number.isSafeInteger)
    ||damage<0||major<1||severe<major||hp.max<1||hp.max>12||hp.current<0||hp.current>hp.max
    ||armorSlots.max<0||armorSlots.current<0||armorSlots.current>armorSlots.max
    ||!['none','half','immune'].includes(defenses?.resistance)||![1,2].includes(defenses.armorReduction)||typeof defenses.armorAllowed!=='boolean'||typeof useArmor!=='boolean'||typeof useStress!=='boolean'||useStress&&useArmor)throw new Error('Verified native incoming damage, defenses and marked resources required');
  if(useArmor&&(armorSlots.current===armorSlots.max||!defenses.armorAllowed))throw new Error('Available applicable owner-selected Armor Slot required');
  if(typeof recoverArmor!=='boolean'||recoverArmor&&(!absorbingArmorSource(defenses.absorbing)||useStress||riders||defenses.resistance!=='none'||defenses.armorReduction!==1||!defenses.armorAllowed||Object.keys(defenses).sort().join(',')!=='absorbing,armorAllowed,armorReduction,resistance'))throw Error('Exact printed Absorbing defense required');
  const afterResistance=damageAfterMitigation(damage,defenses.resistance),mitigated=mitigatedIncomingDamage(damage,defenses);
  const baseMarks=damageSeverityMarks(mitigated,major,severe);
  if(riders!==null&&(!['deadly,nonlethal,poisonous,stressOnHit','deadly,nonlethal,poisonous,preDamageStress,stressOnHit'].includes(Object.keys(riders).sort().join(','))||Object.hasOwn(riders,'preDamageStress')&&(!Number.isSafeInteger(riders.preDamageStress)||riders.preDamageStress<1||riders.preDamageStress>1000)||!['deadly','nonlethal','poisonous'].every(k=>typeof riders[k]==='boolean')||!Number.isSafeInteger(riders.stressOnHit)||riders.stressOnHit<0||riders.stressOnHit>1000))throw Error('Exact native incoming weapon riders required');
  if(useArmor&&!baseMarks)throw new Error('No positive damage to reduce with Armor');
  if(Object.hasOwn(defenses,'minorStressNegation')&&(!minorStressSource(defenses.minorStressNegation)||defenses.resistance!=='none'||defenses.armorReduction!==1||defenses.armorAllowed!==true||Object.hasOwn(defenses,'flatReduction')||Object.hasOwn(defenses,'lastSlotWaiver')))throw Error('Exact printed Minor Stress defense required');
  if(useStress&&(!minorStressSource(defenses.minorStressNegation)||!minorStressDefenseAvailable({damage,major,defenses,stress,riders})))throw Error('Available Stress and Minor damage required for owner-selected defense');
  if(Object.hasOwn(defenses,'severeStress')&&(!severeStressSource(defenses.severeStress)||defenses.resistance!=='none'||defenses.armorReduction!==1||!defenses.armorAllowed||Object.hasOwn(defenses,'flatReduction')||Object.hasOwn(defenses,'minorStressNegation')||Object.hasOwn(defenses,'lastSlotWaiver')))throw Error('Exact printed Severe Stress defense required');
  if(Object.hasOwn(defenses,'armorMarkStress')&&(!armorMarkStressSource(defenses.armorMarkStress)||defenses.resistance!=='none'||defenses.armorReduction!==1||!defenses.armorAllowed||Object.hasOwn(defenses,'flatReduction')||Object.hasOwn(defenses,'minorStressNegation')||Object.hasOwn(defenses,'lastSlotWaiver')||Object.hasOwn(defenses,'severeStress')))throw Error('Exact printed Armor mark Stress defense required');
  if(Object.hasOwn(defenses,'armorMarkHope')&&(!armorMarkHopeSource(defenses.armorMarkHope)||defenses.resistance!=='none'||defenses.armorReduction!==1||!defenses.armorAllowed||Object.hasOwn(defenses,'flatReduction')||Object.hasOwn(defenses,'minorStressNegation')||Object.hasOwn(defenses,'lastSlotWaiver')||Object.hasOwn(defenses,'severeStress')||Object.hasOwn(defenses,'armorMarkStress')))throw Error('Exact printed Armor mark Hope defense required');
  // SRD pp. 50,68: resolve compulsory on-hit Stress before damage; overflow is a direct HP mark.
  const pre=riders?.preDamageStress?imposedStressPlan(stress,riders.preDamageStress):null;
  const preStress=pre?{...stress,current:pre.after}:stress;
  let stressAfter=useStress?{...preStress,current:nativeResourcePlan(preStress,1).after}:riders||defenses.severeStress||defenses.armorMarkStress?{...preStress,current:nativeResourcePlan(preStress,0).after}:null;
  const draw=lastSlotArmorRollRequired({damage,armorSlots,defenses,useArmor});
  if(draw? !Number.isSafeInteger(lastSlotFace)||lastSlotFace<1||lastSlotFace>6:lastSlotFace!==undefined)throw Error('Exact required last-slot Armor d6 evidence');
  const waived=draw&&lastSlotFace===6;
  // SRD pp. 50, 58-60, 67, 69, 72: Armor changes severity before
  // damage riders; Nonlethal substitutes Stress and Poisonous uses actual
  // HP marked. Compulsory Stress uses the same overflow plan as NPC hits.
  const severity=useStress?0:Math.max(0,baseMarks-(useArmor?defenses.armorReduction:0));
  const marks=addSevereHp(severity,riders?.deadly),directHp=riders?.nonlethal?0:marks;
  const hpBeforeDamage=Math.min(hp.max,hp.current+(pre?.hpMarked??0));
  const post=postSeverityDamagePlan(marks,hp.max-hpBeforeDamage,riders?{nonlethal:riders.nonlethal,poisonous:riders.poisonous,stressOnHit:riders.stressOnHit}:null);
  let afterHp=hpBeforeDamage+post.hpMarks,stressOverflowHp=hpBeforeDamage-hp.current;
  // SRD pp. 50, 72-74: Bulky shares mandatory Stress overflow; no additional roll.
  const batches=[...post.stressBatches];
  if(defenses.severeStress&&severity===3&&!riders?.nonlethal)batches.push(1);
  // SRD p. 73: Painful triggers only when a slot is actually marked.
  const slotMark=armorSlotMarkPlan(armorSlots,Number(useArmor&&!waived),{stressPerMark:Number(!!defenses.armorMarkStress),hopePerMark:Number(!!defenses.armorMarkHope)});
  batches.push(...slotMark.stressBatches);
  if(batches.length){
   const batch=imposedStressBatchPlan(stressAfter,batches,hp.max-afterHp);
   stressAfter={...stressAfter,current:batch.after};
   afterHp+=batch.hpMarked;stressOverflowHp+=batch.hpMarked;
  }
  // SRD pp. 50,72-73: finish normal mitigation, then optionally clear a mark
  // only if the hit still deals damage. Zero damage is not taking magic damage.
  const armorMarked=slotMark.armor.after;
  if(recoverArmor&&(!severity||!armorMarked))throw Error('Magic damage and a marked Armor Slot required for Absorbing');
  return {damageAfterResistance:afterResistance,...(defenses.flatReduction?{damageAfterFlatReduction:mitigated}:{}),baseMarks,hpMarks:afterHp-hp.current,
    hp:{...hp,current:afterHp},armorSlots:{...armorSlots,current:armorMarked-Number(recoverArmor)},...(recoverArmor?{armorRecovery:{sourceRef:defenses.absorbing,cleared:1}}:{}),
    ...(stressAfter?{stress:stressAfter,stressMarked:stressAfter.current-stress.current}:{}),...(stressOverflowHp?{stressOverflowHp}:{}),...(draw?{lastSlotRoll:{sourceRef:defenses.lastSlotWaiver,face:lastSlotFace,sides:6,waived}}:{}),deathChoiceRequired:afterHp===hp.max&&(directHp>0||stressOverflowHp>0),effectsCommitted:false};
}
