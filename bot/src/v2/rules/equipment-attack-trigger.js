// SRD 2.0 pp. 48,50,53,83: Demiurge's Draught grants Proficiency
// for the next successful attack, including damaging Spellcasts. Misses
// do not consume it. Damage claims hold the exact pending sources before
// entropy; only a committed successful attack is the expiry boundary.
import {createHash} from 'node:crypto';
import {readEquipmentTriggerReceipt as read,equipmentTriggerAmount,pendingEquipmentTriggerSources} from './equipment-trigger-history.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const until='successful_attack',field='successProficiencyBonus';
export const successfulAttackRiderStakes=rider=>rider?' On a successful attack, gain +'+rider.amount+' Proficiency from pending equipment effects.':'';
const claimRef=(q,domain)=>(domain?'domain-damage-claim:':'pc-attack-damage-claim:')+hash(q);
function validate(db,c,a,u,rider){
 if(rider?.actorId!==a||rider.ownerUserId!==u||rider.amount!==equipmentTriggerAmount(db,c,a,u,rider.sources,until,field))throw Error('Exact source-qualified successful attack bonus required');
}
export function verifySuccessfulAttackRider(db,c,row){
 const q=row.requestRef,domain=row.kind==='native_domain_damage',claim=read(db,c,claimRef(q,domain)),rider=row.attackRider;
 if(!rider){if(claim?.attackRider)throw Error('Missing committed successful attack bonus');return 0;}
 const a=row.actorId,u=rider.ownerUserId,settlement=read(db,c,'action-roll:'+q);
 validate(db,c,a,u,rider);
 if(!['native_pc_attack','native_domain_damage'].includes(row.kind)||row.id!==(domain?'domain-damage:':'pc-attack:')+hash(q)||row.campaignId!==c||row.effectsCommitted!==true||
   claim?.status!=='recorded'||claim.effectRef!==row.id||hash(claim.attackRider)!==hash(rider)||settlement?.effectsCommitted!==true||
   settlement.evidence?.result?.success!==true||settlement.actionAfter?.actorId!==a||settlement.actionAfter?.ownerUserId!==u||
   hash(settlement)!==row.rollProof?.settlementHash||(!domain&&claim.requestHash!==hash(row.request))||
   row.damage?.successfulAttackProficiency!==rider.amount)throw Error('Exact committed successful attack bonus ancestry required');
 return rider.amount;
}
export function latestSuccessfulAttackTrigger(db,c,a,u){
 const row=db.prepare("SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind') IN ('native_pc_attack','native_domain_damage') AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.attackRider.ownerUserId')=? ORDER BY rowid DESC LIMIT 1").get(c,a,u);
 if(!row)return 0;
 const value=JSON.parse(row.data);
 if(value.id!==row.source||!verifySuccessfulAttackRider(db,c,value))throw Error('Exact committed successful attack trigger required');
 return row.rowid;
}
export function pendingSuccessfulAttackRider(db,c,a,u,q=null){
 const sources=pendingEquipmentTriggerSources(db,c,a,u,latestSuccessfulAttackTrigger(db,c,a,u),until,field);
 if(!sources.length)return null;
 const rider={actorId:a,ownerUserId:u,sources,amount:equipmentTriggerAmount(db,c,a,u,sources,until,field)};
 const held=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind') IN ('native_pc_attack_damage_claim','native_domain_damage_claim') AND json_extract(data,'$.status')='claimed' AND json_extract(data,'$.attackRider.actorId')=? AND json_extract(data,'$.attackRider.ownerUserId')=?").all(c,a,u);
 for(const v of held){const r=JSON.parse(v.data);if(r.id!==v.source||r.requestRef!==q||hash(r.attackRider)!==hash(rider))throw Error('Successful attack bonus held for damage reconciliation');}
 return rider;
}


// SRD pp. 48-50,81: critical-success conversion is a result transform,
// not another die roll and not a bonus that can turn a miss into a hit.
// Its boundary is the committed action-roll settlement, independently
// of damage riders, which settle later.
const criticalUntil='successful_attack_critical',criticalField='successCritical';
export const criticalConversionStakes=rider=>rider?' On a successful attack, the pending equipment effect makes it a critical success.':'';
function attackScope(db,c,q,a,u){
 const b=read(db,c,'owner-action-binding:'+hash(q)),feature=read(db,c,'feature-use-binding:'+hash(q));
 if(b&&feature)throw Error('Ambiguous native attack classification');
 if(b){
  const plan=read(db,c,b.planRef??'owner-action-plan:'+hash([c,b.sourceRef]));
  if(!plan||b.kind!=='native_owner_action_roll_binding'||b.requestRef!==q||b.campaignId!==c||b.actorId!==a||b.ownerUserId!==u||b.planHash!==hash(plan)||plan.prospectiveRequest?.id!==q||plan.actorId!==a||plan.ownerUserId!==u)throw Error('Exact native attack plan required');
  return plan.input?.effect?.kind==='attack';
 }
 if(feature){
  if(feature.kind!=='native_feature_use_binding'||feature.campaignId!==c||feature.requestRef!==q||feature.actorId!==a||feature.ownerUserId!==u)throw Error('Exact native feature attack binding required');
  return Boolean(feature.damageFrame);
 }
 return false;
}
function naturalDuality(result){
 if(![result.hope,result.fear].every(v=>Number.isSafeInteger(v)&&v>=1&&v<=12)||!Number.isSafeInteger(result.total)||!Number.isSafeInteger(result.difficulty))throw Error('Exact natural Duality evidence required');
 return result.hope===result.fear?'Critical':result.hope>result.fear?'Hope':'Fear';
}
function verifyCriticalSettlement(db,c,a,u,row){
 const r=JSON.parse(row.data),result=r.evidence?.result,conversion=result?.criticalConversion,q=r.request?.requestRef;
 if(r.kind!=='action_roll_metacurrency'||r.id!==row.source||r.id!=='action-roll:'+q||r.request.campaignId!==c||r.effectsCommitted!==true||r.actionAfter?.actorId!==a||r.actionAfter?.ownerUserId!==u||!attackScope(db,c,q,a,u)||result.success!==true||result.duality!=='Critical'||result.naturalDuality!==naturalDuality(result)||result.naturalDuality!=='Critical'&&result.total<result.difficulty||r.evidence.dice.hope!==result.hope||r.evidence.dice.fear!==result.fear||conversion?.actorId!==a||conversion.ownerUserId!==u||equipmentTriggerAmount(db,c,a,u,conversion.sources,criticalUntil,criticalField)!==conversion.sources.length)throw Error('Exact committed successful-attack critical conversion required');
 return r;
}
export function latestCriticalConversion(db,c,a,u,before=null){
 const row=db.prepare("SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='action_roll_metacurrency' AND json_extract(data,'$.actionAfter.actorId')=? AND json_extract(data,'$.actionAfter.ownerUserId')=? AND json_extract(data,'$.evidence.result.criticalConversion') IS NOT NULL AND (? IS NULL OR rowid<?) ORDER BY rowid DESC LIMIT 1").get(c,a,u,before,before);
 if(!row)return 0;
 verifyCriticalSettlement(db,c,a,u,row);return row.rowid;
}
export function pendingCriticalConversion(db,c,a,u,q=null){
 const committed=q?db.prepare('SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'action-roll:'+q):null;
 const before=committed?.rowid??null,latest=latestCriticalConversion(db,c,a,u,before);
 const sources=pendingEquipmentTriggerSources(db,c,a,u,latest,criticalUntil,criticalField,before);
 return sources.length?{actorId:a,ownerUserId:u,sources}:null;
}
export function projectAttackResult(db,request,result){
 const c=request.campaignId,q=request.id,a=request.actorId,u=request.ownerUserId;
 const {naturalDuality:declaredNatural,criticalConversion:declared,...raw}=result;
 // No attack scope, no effect. Ordinary rolls, death moves, and reactions
 // retain their normal outcome even while the potion is pending.
 if(!attackScope(db,c,q,a,u)){if(declared||declaredNatural)throw Error('Critical conversion requires native attack scope');return result;}
 const natural=naturalDuality(raw),success=natural==='Critical'||raw.total>=raw.difficulty;
 if(raw.success!==success||(!declared&&raw.duality!==natural)||declared&&declaredNatural!==natural)throw Error('Exact natural successful attack result required');
 const conversion=success?pendingCriticalConversion(db,c,a,u,q):null;
 const effective=conversion?{...raw,duality:'Critical',naturalDuality:natural,criticalConversion:conversion}: {...raw,duality:natural};
 if(declared&&hash(effective)!==hash(result))throw Error('Exact critical conversion result required');
 return effective;
}
