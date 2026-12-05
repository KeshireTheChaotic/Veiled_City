// SRD 2.0 pp. 50, 65: compulsory post-success Stress (Painful), not a voluntary cost.
// Uses the native imposed-Stress calculator and common final-HP cause registration.
// This family never authorizes an action, chooses a death move, or draws dice.
import {createHash} from 'node:crypto';
import {imposedStressOutcome} from './pc-resources.js';
import {imposedStressPlan,nativeResourcePlan} from './native-resource-plan.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function successStressFrame(before,amount){
 const plan=imposedStressOutcome({stress:before.life.stress,hp:before.defenses.hp},amount);
 const after={...before,life:plan.stressMarked?{...before.life,stress:plan.stress,revision:before.life.revision+1}:before.life,
  defenses:plan.hpMarked?{...before.defenses,hp:plan.hp,revision:before.defenses.revision+1}:before.defenses};
 return {after,stressMarked:plan.stressMarked,hpMarked:plan.hpMarked,stressVulnerable:plan.stressVulnerable,deathChoiceRequired:plan.deathChoiceRequired};
}
export function createSuccessStressSettlement({db,readPcLife,recordFinalHpEligibility}){
 const read=(c,k)=>{const r=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,k);return r?JSON.parse(r.data):null;};
 const key=q=>'action-success-stress:'+hash(q);
 function frame(c,q,rule,settlement,effect){
  const before=settlement.after,a=settlement.actionAfter,ref=key(q);
  // SRD pp. 50-51,64: a compulsory self HP mark uses this same
  // post-hit resource/death receipt, not a fictitious damage threshold.
  if(effect?.selfDirectHp){
   const claim=read(c,'pc-attack-damage-claim:'+hash(q)),amount=rule?.areaHp?.amount;
   if(!amount||effect.selfDirectHp!==amount||claim?.selfDirectHp!==amount||claim.effectRef!==effect.id||claim.requestHash!==hash(effect.request)||claim.areaHpHash!==effect.areaHp?.evidenceHash)throw Error('Exact claimed self direct HP mark required');
   const plan=nativeResourcePlan(before.defenses.hp,amount,{overflow:'cap'}),after={...before,defenses:{...before.defenses,hp:{...before.defenses.hp,current:plan.after},revision:before.defenses.revision+Number(plan.delta>0)}};
   const deathChoiceRequired=plan.delta>0&&plan.after===before.defenses.hp.max;
   return {id:ref,kind:'native_action_success_stress',campaignId:c,requestRef:q,actorId:a.actorId,ownerUserId:a.ownerUserId,sourceRef:a.sourceRef,sourceRevision:a.sourceRevision,feature:rule.feature,amount,settlementHash:hash(settlement),effectHash:hash(effect),before,after,directHp:true,stressMarked:0,hpMarked:plan.delta,deathChoiceRequired,...(deathChoiceRequired?{deathRequestRef:'incoming-death:'+ref}:{}),effectsCommitted:true};
  }
  // SRD pp. 50,68: reuse the exact post-attack resource settlement for a
  // paid target-resource trigger. No recovery on overflow, no PvP gains.
  if(effect?.resourceTransfer){
   const t=effect.resourceTransfer,claim=read(c,'pc-attack-damage-claim:'+hash(q)),p=imposedStressPlan(t.targetStressBefore,rule.successDrain.amount);
   if(effect.peerTarget||effect.request.successDrain!==true||hash(t.rule)!==hash(rule.successDrain)||hash(claim?.successDrain)!==hash(t.rule)||claim?.effectRef!==effect.id||claim?.requestHash!==hash(effect.request)||settlement.effects.hopeSpent!==t.rule.hopeCost||settlement.successHopeCost?.claimRef!==claim.id||t.marked!==p.delta||t.hpOverflow!==p.hpMarked||hash(t.targetStressAfter)!==hash({...t.targetStressBefore,current:p.after}))throw Error('Exact committed resource-transfer trigger required');
   const cleared=Math.min(before.life.stress.current,t.marked),stress=nativeResourcePlan(before.life.stress,-cleared);
   const after={...before,life:{...before.life,stress:{...before.life.stress,current:stress.after},revision:before.life.revision+Number(cleared>0)}};
   return {id:ref,kind:'native_action_success_stress',campaignId:c,requestRef:q,actorId:a.actorId,ownerUserId:a.ownerUserId,sourceRef:a.sourceRef,sourceRevision:a.sourceRevision,feature:rule.feature,amount:t.rule.amount,settlementHash:hash(settlement),effectHash:hash(effect),before,after,stressCleared:cleared,stressMarked:0,hpMarked:0,deathChoiceRequired:false,effectsCommitted:true};
  }
  const result=successStressFrame(before,rule.successStress);
  return {id:ref,kind:'native_action_success_stress',campaignId:c,requestRef:q,actorId:a.actorId,ownerUserId:a.ownerUserId,sourceRef:a.sourceRef,sourceRevision:a.sourceRevision,feature:rule.feature,amount:rule.successStress,settlementHash:hash(settlement),effectHash:hash(effect),before,...result,...(result.deathChoiceRequired?{deathRequestRef:'incoming-death:'+ref}:{}),effectsCommitted:true};
 }
 function commit(c,q,rule,settlement,effect){
  const row=frame(c,q,rule,settlement,effect),a=settlement.actionAfter;
  if(settlement.evidence.result.success!==true||effect?.kind!=='native_pc_attack'||effect.requestRef!==q||effect.actorId!==a.actorId||read(c,row.id)||hash(readPcLife(c,a.actorId))!==hash(row.before))throw Error('Exact committed successful attack and current self-Stress frame required');
  if(row.stressMarked||row.stressCleared)db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(row.after.life),c,a.actorId);
  if(row.hpMarked){
   db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(row.after.defenses),c,a.actorId);
   const cause={id:'incoming-damage:'+row.id,kind:row.directHp?'direct_hp_mark':'imposed_stress_overflow',requestRef:q,successStressRef:row.id,attack:{id:row.id,campaignId:c,sceneId:a.sceneId,actorId:a.actorId,ownerUserId:a.ownerUserId,controlRevision:row.before.life.controlRevision,sourceRef:a.sourceRef,sourceRevision:a.sourceRevision},before:row.before.defenses,after:row.after.defenses,outcome:{hpMarks:row.hpMarked,deathChoiceRequired:row.deathChoiceRequired,effectsCommitted:true}};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,cause.id,JSON.stringify(cause));
   if(row.deathChoiceRequired)recordFinalHpEligibility(c,row.id,cause);
  }
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));return row;
 }
 function verify(c,q,rule,settlement,effect,intrinsic){
  const row=read(c,key(q));
  if((!rule?.successStress&&!effect?.selfDirectHp&&!(rule?.successDrain&&!effect?.peerTarget&&effect?.request.successDrain===true))||!settlement.evidence.result.success){
   if(row||intrinsic.successStressRef||intrinsic.successStressHash||intrinsic.resourceAfter||intrinsic.deathRequestRef)throw Error('Unexpected success Stress evidence');
   return;
  }
  if(rule?.successDrain&&effect.request.successDrain===true&&!effect.resourceTransfer)throw Error('Exact paid target-resource effect required');
  if(!row||row.id!==intrinsic.successStressRef||hash(row)!==intrinsic.successStressHash||hash(row)!==hash(frame(c,q,rule,settlement,effect))||hash(row.after)!==hash(intrinsic.resourceAfter)||row.deathRequestRef!==intrinsic.deathRequestRef)throw Error('Exact saved success Stress evidence required');
  if(row.hpMarked){
   const cause=read(c,'incoming-damage:'+row.id);
   if(cause?.kind!==(row.directHp?'direct_hp_mark':'imposed_stress_overflow')||cause?.successStressRef!==row.id||hash(cause.before)!==hash(row.before.defenses)||hash(cause.after)!==hash(row.after.defenses)||cause.outcome?.deathChoiceRequired!==row.deathChoiceRequired||cause.outcome?.effectsCommitted!==true)throw Error('Exact Stress overflow cause required');
   if(row.deathChoiceRequired){
    const eligible=read(c,row.deathRequestRef);
    if(eligible?.id!==row.deathRequestRef||eligible.causeRef!==cause.id||eligible.actorId!==row.actorId||eligible.ownerUserId!==row.ownerUserId||eligible.campaignId!==c||eligible.controlRevision!==row.before.life.controlRevision)throw Error('Exact final-HP eligibility required');
   }
  }
 }
 return {commit,verify};
}
