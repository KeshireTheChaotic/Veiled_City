// SRD 2.0 pp. 49,83: Utilize an Experience; Mnemonic Potion.
// Shared source-bound receipt and modifier composition. The caller owns the
// action transaction and exact delivered owner choice; no independent write
// authority or model-facing operation is exposed.
import {createHash} from 'node:crypto';
import {pcEffectResource} from './pc-resources.js';
import {pendingExperienceWaivers,verifyExperiencePayment} from './equipment-trigger-history.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const experienceCostKey=ref=>'owner-action-experience:'+hash(ref);
export function sheetExperience(actor,name){
  const matches=(Array.isArray(actor?.data?.experiences)?actor.data.experiences:[]).filter(v=>v?.name===name);
  if(matches.length!==1||typeof name!=='string'||!name.trim()||name.length>100||!Number.isSafeInteger(matches[0].modifier)||matches[0].modifier<1||matches[0].modifier>20)throw Error('Exact current positive sheet Experience required');
  return {name,amount:matches[0].modifier};
 }

export function inspectPaidExperienceModifier(db,c,row,source,actor,ref=null){
 const exp=sheetExperience(actor,row.experience.name);
 if(row.kind!=='native_owner_action_experience'||row.id!==experienceCostKey(row.planRef)||ref!==null&&row.planRef!==ref||row.campaignId!==c||row.sourceRef!==source.id||row.sourceRevision!==source.revision||row.actorId!==actor.actorId||row.ownerUserId!==source.principal||row.controlRevision!==actor.controlRevision||hash(exp)!==hash(row.experience)||!verifyExperiencePayment(db,c,row)||hash(JSON.parse(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,row.id)?.data??'null'))!==hash(row))throw Error('Exact paid owner Experience required');
 return {id:row.id,revision:(row.waiver?'waived:':'')+hash(row),stackKey:'owner-experience:'+exp.name,kind:'experience',amount:exp.amount,evidenceHash:hash(row)};
}
export function commitOwnerExperiencePayment(db,{c,q,ref,old,r,owner,source,actor,experience,approval,inherited,inheritedHelps,readPcLife}){
 if(!db.isTransaction)throw Error('Native Experience payment requires enclosing action transaction');
 const exp=sheetExperience(actor,experience.name);
    if(!approval||approval.kind!=='native_owner_experience_approval'||approval.status!=='approved'||approval.interactionId!==owner.interactionId||approval.requestRef!==q||approval.requestHash!==hash(r)||approval.bindingHash!==hash(old)||approval.sourceRef!==source.id||approval.sourceRevision!==source.revision||approval.actorId!==old.actorId||approval.ownerUserId!==old.ownerUserId||![0,1].includes(approval.hopeCost)||hash(approval.experience)!==hash(exp)||hash(approval)!==experience.approvalHash)throw Error('Exact GM relevance and explicit owner Experience approval required');

 if(!Array.isArray(inherited)||inherited.length>=16||!Array.isArray(inheritedHelps)||inheritedHelps.length>16||r.termProof.modifiers.some(m=>m.stackKey==='owner-experience:'+exp.name))throw Error('Distinct paid owner Experience required');
    // SRD pp. 49,83: the owner confirms the offered waiver or ordinary
    // Hope payment. No automatic expenditure or substitution at settlement.
    const waiver=approval.waiver,hopeSpent=approval.hopeCost;
    if(hopeSpent===0?!waiver||!pendingExperienceWaivers(db,c,old.actorId,old.ownerUserId).some(v=>hash(v)===hash(waiver)):waiver!==undefined)throw Error('Exact available Experience payment required');
    const before=readPcLife(c,old.actorId).hope,change=hopeSpent?pcEffectResource({resources:{hope:before.hope,hope_max:before.cap}},'hope',-hopeSpent):null,after=change?{...before,hope:change.after,revision:before.revision+1}:before;
    const paid={id:experienceCostKey(ref),kind:'native_owner_action_experience',campaignId:c,planRef:ref,sourceRef:source.id,sourceRevision:source.revision,actorId:old.actorId,ownerUserId:old.ownerUserId,controlRevision:r.controlRevision,experience:exp,approval,hopeSpent,...(waiver?{waiver}:{}),beforeHope:before,afterHope:after,effectsCommitted:true,...(inherited.length?{inherited}:{}),...(inheritedHelps.length===1?{inheritedHelp:inheritedHelps[0]}:inheritedHelps.length?{inheritedHelps}:{})};
    db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after),c,old.actorId);
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,paid.id,JSON.stringify(paid));

 return paid;
}
