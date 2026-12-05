// SRD 2.0 pp. 50,74,93: mandatory Stress and overflow on an attack trigger.
// The existing NPC resource ledger stores remaining HP and marked Stress.
// This is a transaction-local operation, not a new action or dice protocol.
import {createHash} from 'node:crypto';
import {imposedStressPlan,nativeResourcePlan} from './native-resource-plan.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const key=a=>'npc-resources:'+hash(a);
const exact=(v,k)=>v&&Object.keys(v).sort().join(',')===k;
export function validAttackStress(v){
 return exact(v,'amount,itemHash,itemId,resourceRevision')&&typeof v.itemId==='string'&&v.itemId.length>0&&v.itemId.length<=256&&/^[a-f0-9]{64}$/.test(v.itemHash)&&v.amount===1&&Number.isSafeInteger(v.resourceRevision)&&v.resourceRevision>=1;
}
export function readNpcAttackStressPool(db,c,a){
 const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key(a));
 return row?JSON.parse(row.data):null;
}
export function npcImposedStressOutcome(pool,amount){
 const hp=nativeResourcePlan(pool.hp,0),stress=imposedStressPlan(pool.stress,amount);
 const hpMarked=Math.min(hp.before,stress.hpMarked);
 return {hp:{...pool.hp,current:hp.before-hpMarked},stress:{...pool.stress,current:stress.after},hpMarked,stressMarked:stress.delta};
}
function planNpcAttackStress(c,terms,before){
 const source=terms.attackStress;
 if(!validAttackStress(source)||before?.kind!=='native_npc_resources'||before.campaignId!==c||before.actorId!==terms.npcId||before.status!=='active'||before.profileHash!==terms.statblockRevision||before.revision!==source.resourceRevision||before.hp.current<=0)throw Error('Current source-qualified attacking adversary resources required');
 const {hp,stress,hpMarked,stressMarked}=npcImposedStressOutcome(before,source.amount);
 const after={...before,hp,stress,revision:before.revision+Number(!!(hpMarked||stressMarked))};
 return {source,before,after,hpMarked,stressMarked};
}
export function settleNpcAttackStress(db,c,terms){
 const receipt=planNpcAttackStress(c,terms,readNpcAttackStressPool(db,c,terms.npcId));
 db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(receipt.after),c,key(terms.npcId));
 return receipt;
}
export function verifyNpcAttackStress(c,terms,result){
 const receipt=result?.attackStress;
 if(!terms.attackStress){if(receipt)throw Error('Unexpected attack Stress receipt');return;}
 if(!receipt||hash(receipt)!==hash(planNpcAttackStress(c,terms,receipt.before)))throw Error('Exact committed attack Stress receipt required');
}

// SRD p. 74: Accursed uses one d4 for all actual HP marked from an attack.
// On four, impose that number of Stress as a single mandatory batch.
export function validHpMarkStress(v){
 return exact(v,'itemHash,itemId,resourceRevision')&&validAttackStress({...v,amount:1});
}
export function hpMarkStressPlan(c,terms,pool,hpMarks,face){
 const source=terms.hpMarkStress;
 if(!validHpMarkStress(source)||!Number.isSafeInteger(hpMarks)||hpMarks<1||hpMarks>12||!Number.isSafeInteger(face)||face<1||face>4||pool?.kind!=='native_npc_resources'||pool.campaignId!==c||pool.actorId!==terms.npcId||pool.status!=='active'||pool.profileHash!==terms.statblockRevision||pool.revision!==source.resourceRevision||pool.hp.current<=0)throw Error('Exact attack HP mark retaliation required');
 const effect=face===4?npcImposedStressOutcome(pool,hpMarks):{hp:pool.hp,stress:pool.stress,hpMarked:0,stressMarked:0};
 const after={...pool,hp:effect.hp,stress:effect.stress,revision:pool.revision+Number(!!(effect.hpMarked||effect.stressMarked))};
 return {source,face,sides:4,hpMarks,before:pool,after,hpMarked:effect.hpMarked,stressMarked:effect.stressMarked};
}
export function settleHpMarkStress(db,c,terms,hpMarks,face){
 const receipt=hpMarkStressPlan(c,terms,readNpcAttackStressPool(db,c,terms.npcId),hpMarks,face);
 if(receipt.after.revision!==receipt.before.revision)db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(receipt.after),c,key(terms.npcId));
 return receipt;
}
