import {verifyPaidHelp,helperDiceFromTerms} from './owner-help-terms.js';
import {helpRulingStackKey} from './help-disadvantage-policy.js';
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const paidOwnerModifierRefs=(r,kind)=>r.termProof.modifiers.filter(m=>m.kind===kind&&m.id.startsWith(kind==='experience'?'owner-action-experience:':'owner-action-help:')).map(m=>({id:m.id,hash:m.evidenceHash}));
export const inheritedHelpRefs=paid=>Array.isArray(paid?.inheritedHelps)?paid.inheritedHelps:paid?.inheritedHelp?[paid.inheritedHelp]:[];
export function verifyInterruptedActionReAdjudication(receipt,before,after){
 const v=receipt?.reAdjudication;
 if(!v||Object.keys(v).sort().join(',')!=='decisionHash,interruptionHash,interruptionRef,kind,newInputHash,oldInputHash'||v.kind!=='completed_fear_hit'||typeof v.interruptionRef!=='string'||!v.interruptionRef||!['decisionHash','interruptionHash','newInputHash','oldInputHash'].every(k=>typeof v[k]==='string'&&/^[a-f0-9]{64}$/.test(v[k]))||!before?.input||!after?.input||v.oldInputHash!==hash(before.input)||v.newInputHash!==hash(after.input)||before.prospectiveRequest?.experience!==0||after.prospectiveRequest?.experience!==0)return false;
 let previousHelpers,currentHelpers;try{previousHelpers=helperDiceFromTerms(before.prospectiveRequest);currentHelpers=helperDiceFromTerms(after.prospectiveRequest);}catch{return false;}if(previousHelpers.length||currentHelpers.length)return false;
 const {difficulty:oldDifficulty,stakes:oldStakes,...oldRest}=before.input,{difficulty:newDifficulty,stakes:newStakes,...newRest}=after.input;
 if(hash(oldRest)!==hash(newRest)||!Number.isSafeInteger(newDifficulty)||newDifficulty<5||newDifficulty>30||typeof newStakes!=='string'||!newStakes.trim()||newStakes.length>2000)return false;
 return v.decisionHash===hash({decision:'continue',difficulty:newDifficulty,stakes:newStakes});
}

/** One new paid modifier per replacement; preserve prior exact receipts and actual helper dice. */
export function verifyPaidModifierTransition(read,c,before,after,v,planRef){
 const earlier=paidOwnerModifierRefs(before,'experience'),priorHelp=paidOwnerModifierRefs(before,'helper'),current=paidOwnerModifierRefs(after,'experience'),currentHelp=paidOwnerModifierRefs(after,'helper');
 if(v.experienceRef&&v.helpRef||!v.experienceRef&&!v.helpRef&&(earlier.length||priorHelp.length))return false;
 if(v.experienceRef){const paid=read(c,v.experienceRef);if(!paid||hash(paid)!==v.experienceHash||paid.planRef!==planRef||paid.approval.requestRef!==v.oldRequestRef||paid.approval.interactionId!==v.interactionId||paid.hopeSpent!==1||paid.effectsCommitted!==true||hash(paid.inherited??[])!==hash(earlier)||hash(inheritedHelpRefs(paid))!==hash(priorHelp))return false;}
 if(v.helpRef){const cost=read(c,v.helpRef);if(!verifyPaidHelp(read,c,planRef,cost)||hash(cost)!==v.helpHash||hash(inheritedHelpRefs(cost))!==hash(priorHelp)||cost.face!==helperDiceFromTerms(after).at(-1)||cost.authorization.approval.requestRef!==v.oldRequestRef||cost.authorization.choices[1].choice.interactionId!==v.interactionId||hash(cost.inherited??[])!==hash(earlier))return false;}
 if(hash(current)!==hash([...earlier,...(v.experienceRef?[{id:v.experienceRef,hash:v.experienceHash}]:[])])||hash(currentHelp)!==hash([...priorHelp,...(v.helpRef?[{id:v.helpRef,hash:v.helpHash}]:[])])||[...current,...currentHelp].some(m=>hash(read(c,m.id))!==m.hash))return false;
 const faces=helperDiceFromTerms(after);if(currentHelp.length!==faces.length)return false;
 const helpers=new Set(),owners=new Set();for(let i=0;i<currentHelp.length;i++){const cost=read(c,currentHelp[i].id);if(!cost||!verifyPaidHelp(read,c,cost.planRef,cost)||cost.face!==faces[i])return false;const a=cost.authorization.approval,term=after.termProof.modifiers.find(m=>m.id===cost.id);if(term?.stackKey!==helpRulingStackKey(cost.planRef,a.oddsRuling)||!!a.oddsRuling!==(after.disadvantage>after.advantage)||helpers.has(a.helperActorId)||owners.has(a.helperOwnerUserId))return false;helpers.add(a.helperActorId);owners.add(a.helperOwnerUserId);}
 return true;
}
/** Historical native effect proof. Called inside the same rules transaction
 * and on later range/condition reads; no model or supplied dice authority. */
export function verifyOwnerRolledEffect(db,row){
 const r=row.request,c=row.campaignId,proof=row.rollProof;
 if(r.resolution==='resolved_no_roll')return proof===undefined;
 if(r.resolution!=='requires_roll'||!proof)return false;
 const read=key=>{const v=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key);return v?JSON.parse(v.data):null;};
 const binding=read('owner-action-binding:'+hash(proof.requestRef)),plan=read(binding?.planRef??'owner-action-plan:'+hash([c,r.sourceRef])),settlement=read('action-roll:'+proof.requestRef);
 const request=db.prepare('SELECT data FROM vk3_requests WHERE campaign=? AND id=?').get(c,proof.requestRef);
 const dice=db.prepare("SELECT sequence,data FROM vk3_roll_events WHERE campaign=? AND request=? AND id=? AND kind IN ('roll','owner_reroll')").get(c,proof.requestRef,proof.rollRef);
 if(!plan||!binding||!settlement||!request||!dice)return false;
 let currentBinding=binding,currentPlan=plan,currentRef=proof.requestRef,depth=null;
 for(let i=0;currentBinding.planRef&&i<16;i++){
  const predecessor=read('owner-action-predecessor:'+hash(currentRef)),pointer=predecessor&&read('owner-action-replacement:'+hash(predecessor.oldRequestRef)),old=predecessor&&read('owner-action-binding:'+hash(predecessor.oldRequestRef)),oldPlan=old&&read(old.planRef??'owner-action-plan:'+hash([c,r.sourceRef]));
  if(!predecessor||!old||!oldPlan||predecessor.newBindingHash!==hash(currentBinding)||predecessor.oldBindingHash!==hash(old)||old.planHash!==hash(oldPlan)||predecessor.newRequestRef!==currentRef||pointer?.receiptHash!==hash(predecessor)||pointer.newRequestRef!==currentRef||old.sourceRef!==binding.sourceRef||old.sourceRevision!==binding.sourceRevision||old.ownerUserId!==binding.ownerUserId||hash(oldPlan.input)!==hash(currentPlan.input)&&!verifyInterruptedActionReAdjudication(predecessor,oldPlan,currentPlan)||!Number.isSafeInteger(predecessor.depth)||predecessor.depth<1||predecessor.depth>16||depth!==null&&predecessor.depth!==depth||!verifyPaidModifierTransition((_c,k)=>read(k),c,oldPlan.prospectiveRequest,currentPlan.prospectiveRequest,predecessor,currentBinding.planRef))return false;
  depth=predecessor.depth-1;currentBinding=old;currentPlan=oldPlan;currentRef=predecessor.oldRequestRef;
 }
 if(currentBinding.planRef||depth!==null&&depth!==0)return false;
 const {status,...terms}=JSON.parse(request.data),d=JSON.parse(dice.data);
 const planned=plan.input.effect,bundled=row.kind==='native_pc_movement'&&planned.kind==='attack'&&planned.movement;
 const matchingEffect=bundled?hash(planned.movement)===hash(r):
  hash(planned.request)===hash(r)&&planned.kind===({native_pc_movement:'movement',native_pc_attack:'attack'}[row.kind]??'condition_recovery');
 return plan.kind==='native_owner_action_roll_plan'&&plan.inputHash===hash(plan.input)&&hash(plan)===proof.planHash&&hash(plan.prospectiveRequest)===hash(terms)&&matchingEffect&&binding.kind==='native_owner_action_roll_binding'&&binding.planHash===proof.planHash&&binding.requestRef===proof.requestRef&&settlement.kind==='action_roll_metacurrency'&&settlement.effectsCommitted===true&&hash(settlement)===proof.settlementHash&&settlement.request.rollRef===proof.rollRef&&(!!bundled||settlement.evidence.result.success===true)&&settlement.evidence.result.id===proof.rollRef&&d.id===proof.rollRef&&d.interactionBindingHash===proof.choiceHash&&hash(settlement.evidence.dice)===hash({...d,sequence:dice.sequence});
}
