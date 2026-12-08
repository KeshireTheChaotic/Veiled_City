// SRD 2.0 pp. 50, 56, 58, 61-63, 72: positive damage, Major/Severe
// thresholds, Piercing (-2 Major), and Deadly (one extra HP for Severe).
// Used for both PCs and adversaries; Minions retain their separate rule.
export function damageSeverityMarks(damage,major,severe){
 if(![damage,major,severe].every(Number.isSafeInteger)||major<1||severe<major)throw Error('Verified damage thresholds required');
 return damage<=0?0:damage>=severe?3:damage>=major?2:1;
}
export function weaponMajorThreshold(major,features=[]){
 if(!Number.isSafeInteger(major)||major<1)throw Error('Verified Major threshold required');
 // All positive integer damage reaches a threshold of zero or below.
 return Math.max(1,major-(features.includes('Piercing')?2:0));
}
export function addSevereHp(marks,deadly){return marks===3&&deadly?4:marks;}

// SRD pp. 50, 58-60, 67, 69: separate Scary/Burning marks, one
// Nonlethal or Poisonous batch. Imposed Stress overflow is per batch.
export function weaponStressBatches(riders,substitutedMarks,hpMarks){
 if(!riders)return [];
 const {stressOnHit,nonlethal,poisonous}=riders;
 if(!Number.isSafeInteger(stressOnHit)||stressOnHit<0||stressOnHit>1000||![substitutedMarks,hpMarks].every(v=>Number.isSafeInteger(v)&&v>=0))throw Error('Exact compulsory weapon Stress required');
 const batches=Array(stressOnHit).fill(1);
 if(nonlethal&&substitutedMarks)batches.push(substitutedMarks);
 if(poisonous&&hpMarks)batches.push(hpMarks);
 return batches;
}

// SRD 2.0 pp. 50, 58-60, 67, 69, 72: ordinary post-mitigation damage
// marks and compulsory weapon Stress. Nonlethal substitutes the full number
// of otherwise required HP marks; Poisonous uses actual HP marked. Input
// marks already include severity reduction and any Deadly extra mark.
// Caller owns mitigation, pre-damage effects, source/owner qualification,
// Minion defeat/overflow, and the resource transaction. No entropy or writes.
export function postSeverityDamagePlan(marks,remainingHp,riders=null){
 if(!Number.isSafeInteger(marks)||marks<0||marks>4||!Number.isSafeInteger(remainingHp)||remainingHp<0)throw Error('Exact ordinary damage marks and remaining HP required');
 if(riders!==null&&(!riders||typeof riders!=='object'||Array.isArray(riders)||Object.keys(riders).sort().join(',')!=='nonlethal,poisonous,stressOnHit'||typeof riders.nonlethal!=='boolean'||typeof riders.poisonous!=='boolean'))throw Error('Exact post-damage weapon riders required');
 const substitutedMarks=riders?.nonlethal?marks:0;
 const hpMarks=riders?.nonlethal?0:Math.min(remainingHp,marks);
 return Object.freeze({hpMarks,substitutedMarks,stressBatches:Object.freeze(weaponStressBatches(riders,substitutedMarks,hpMarks))});
}

// SRD 2.0 pp. 47, 50: one attack roll against multiple targets, one damage
// roll, independently compare the verified result to each target's defense.
// Critical succeeds regardless of total. This helper neither selects targets
// nor grants damage/entropy authority. The caller retains ordered target
// proofs and the single claim; a complete miss must not draw damage.
export function attackCohortHitPlan(total,critical,difficulties){
 if(!Number.isSafeInteger(total)||typeof critical!=='boolean'||!Array.isArray(difficulties)||!difficulties.length||difficulties.length>13)throw Error('Exact native attack result and target defenses required');
 const hits=[];
 for(const difficulty of difficulties){
  if(!Number.isSafeInteger(difficulty)||difficulty<0)throw Error('Exact native target difficulty required');
  hits.push(critical||total>=difficulty);
 }
 return Object.freeze({hits:Object.freeze(hits),anyHit:hits.some(Boolean)});
}

// SRD 2.0 pp. 47,50,56,92 and multiplayer rules section 7:
// the single verified attack result determines exactly which affected PC
// owners require independent defense. The caller must verify the native
// roster/roll and commit its damage claim; this pure projection grants no
// entropy, disclosure, settlement or action authority.
export function attackCohortDefenderPlan(total,critical,targets){
 if(!Array.isArray(targets)||!targets.length||targets.length>13)throw Error('Exact ordered attack cohort required');
 const ids=new Set();
 for(const t of targets){
  if(!t||typeof t.actorId!=='string'||!t.actorId||t.actorId.length>256||ids.has(t.actorId)||!['pc','npc'].includes(t.kind))throw Error('Exact distinct attack cohort targets required');
  ids.add(t.actorId);
 }
 const hitPlan=attackCohortHitPlan(total,critical,targets.map(t=>t.difficulty));
 const requiredDefenders=targets.flatMap((t,targetIndex)=>t.kind==='pc'&&hitPlan.hits[targetIndex]?[Object.freeze({actorId:t.actorId,targetIndex})]:[]);
 return Object.freeze({...hitPlan,requiredDefenders:Object.freeze(requiredDefenders)});
}
