// SRD 2.0 pp. 50,52-53,82: a next-HP-clear bonus applies only when
// marked HP is actually cleared. Stack matching doses (p. 53); all expire
// on the same qualifying recovery, even if no further marked HP remains.
// The caller owns the native recovery transaction. No dice or resource writes.
import {createHash} from 'node:crypto';
import {readEquipmentTriggerReceipt as read,equipmentTriggerAmount,pendingEquipmentTriggerSources} from './equipment-trigger-history.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const triggerKey=(a,cause)=>'equipment-hp-clear:'+hash([a,cause]);
const sourceTotal=(db,c,a,u,sources)=>equipmentTriggerAmount(db,c,a,u,sources,'hp_clear','hpClearBonus');
function validatePlan(db,c,a,u,plan){
 if(!plan||!Array.isArray(plan.sources)||!plan.sources.length||new Set(plan.sources.map(v=>v.ref)).size!==plan.sources.length||![plan.before,plan.baseCleared,plan.extraCleared].every(Number.isSafeInteger)||plan.before<1||plan.baseCleared<1||plan.baseCleared>plan.before)throw Error('Exact HP recovery trigger plan required');
 const amount=sourceTotal(db,c,a,u,plan.sources);
 if(plan.extraCleared!==Math.min(plan.before-plan.baseCleared,amount))throw Error('Exact HP recovery trigger arithmetic required');
}
function parentPlan(parent,a){
 return parent?.kind==='native_party_rest'?parent.actors?.find(v=>v.actorId===a)?.hpClearRider:parent?.consumable?.hpClearRider??parent?.hpClearRider;
}
export function latestHpClearTrigger(db,c,a,u){
 const row=db.prepare("SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_equipment_hp_clear_trigger' AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=? ORDER BY rowid DESC LIMIT 1").get(c,a,u);
 if(!row)return 0;
 const r=JSON.parse(row.data),parent=read(db,c,r.causeRef);
 if(r.id!==row.source||r.id!==triggerKey(a,r.causeRef)||r.campaignId!==c||r.actorId!==a||r.ownerUserId!==u||r.effectsCommitted!==true||!parent?.effectsCommitted||hash(parent)!==r.causeHash||hash(parentPlan(parent,a))!==hash(r.plan))throw Error('Exact committed recovery-trigger ancestry required');
 validatePlan(db,c,a,u,r.plan);
 return row.rowid;
}
export function pendingHpClearBonuses(db,c,a,u){
 const latest=latestHpClearTrigger(db,c,a,u);
 return pendingEquipmentTriggerSources(db,c,a,u,latest,'hp_clear','hpClearBonus');
}
export function planHpClearRider(db,c,defenses,baseCleared){
 if(!baseCleared)return null;
 const {actorId:a,ownerUserId:u,hp}=defenses;
 const sources=pendingHpClearBonuses(db,c,a,u);
 if(!sources.length)return null;
 const plan={sources,before:hp.current,baseCleared,extraCleared:Math.min(hp.current-baseCleared,sourceTotal(db,c,a,u,sources))};
 validatePlan(db,c,a,u,plan);
 return plan;
}
export function recordHpClearRider(db,c,defenses,parent,plan){
 if(!plan)return;
 const {actorId:a,ownerUserId:u}=defenses;
 if(hash(planHpClearRider(db,c,defenses,plan.baseCleared))!==hash(plan)||hash(read(db,c,parent.id))!==hash(parent)||hash(parentPlan(parent,a))!==hash(plan))throw Error('Current committed HP recovery trigger required');
 const row={id:triggerKey(a,parent.id),kind:'native_equipment_hp_clear_trigger',campaignId:c,actorId:a,ownerUserId:u,causeRef:parent.id,causeHash:hash(parent),plan,effectsCommitted:true};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
}
export function verifyHpClearRider(db,c,defenses,parent,baseCleared){
 const {actorId:a,ownerUserId:u}=defenses,plan=parentPlan(parent,a),row=read(db,c,triggerKey(a,parent.id));
 if(!plan){if(row)throw Error('Unexpected recovery trigger');return 0;}
 validatePlan(db,c,a,u,plan);
 if(plan.before!==defenses.hp.current||plan.baseCleared!==baseCleared||row?.kind!=='native_equipment_hp_clear_trigger'||row.id!==triggerKey(a,parent.id)||row.campaignId!==c||row.actorId!==a||row.ownerUserId!==u||row.causeRef!==parent.id||row.causeHash!==hash(parent)||hash(row.plan)!==hash(plan)||row.effectsCommitted!==true)throw Error('Exact committed recovery trigger required');
 return plan.extraCleared;
}
