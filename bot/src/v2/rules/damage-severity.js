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
