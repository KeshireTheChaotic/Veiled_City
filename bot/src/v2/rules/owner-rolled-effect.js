import {verifyPaidHelp,helperDiceFromTerms} from './owner-help-terms.js';
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** Historical native effect proof. Called inside the same rules transaction
 * and on later range/condition reads; no model or supplied dice authority. */
export function verifyOwnerRolledEffect(db,row){
 const r=row.request,c=row.campaignId,proof=row.rollProof;
 if(r.resolution==='resolved_no_roll')return proof===undefined;
 if(r.resolution!=='requires_roll'||!proof)return false;
 const read=key=>{const v=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key);return v?JSON.parse(v.data):null;};
 const binding=read('owner-action-binding:'+hash(proof.requestRef)),plan=read(binding?.planRef??'owner-action-plan:'+hash([c,r.sourceRef])),settlement=read('action-roll:'+proof.requestRef);
 const request=db.prepare('SELECT data FROM vk3_requests WHERE campaign=? AND id=?').get(c,proof.requestRef),dice=db.prepare("SELECT data FROM vk3_roll_events WHERE campaign=? AND request=? AND kind='roll'").get(c,proof.requestRef);
 if(!plan||!binding||!settlement||!request||!dice)return false;
 if(binding.planRef){
  const predecessor=read('owner-action-predecessor:'+hash(proof.requestRef)),pointer=predecessor&&read('owner-action-replacement:'+hash(predecessor.oldRequestRef));
  const helpFaces=helperDiceFromTerms(plan.prospectiveRequest);
  if(!!predecessor?.helpRef!==!!helpFaces.length||predecessor?.helpRef&&(!verifyPaidHelp((_c,k)=>read(k),c,binding.planRef,read(predecessor.helpRef))||hash(read(predecessor.helpRef))!==predecessor.helpHash||read(predecessor.helpRef).face!==helpFaces[0]))return false;
  if(predecessor?.experienceRef&&hash(read(predecessor.experienceRef))!==predecessor.experienceHash)return false;
  if(!predecessor||predecessor.newBindingHash!==hash(binding)||predecessor.newRequestRef!==proof.requestRef||pointer?.receiptHash!==hash(predecessor)||pointer.newRequestRef!==proof.requestRef)return false;
 }
 const {status,...terms}=JSON.parse(request.data),d=JSON.parse(dice.data);
 return plan.kind==='native_owner_action_roll_plan'&&plan.inputHash===hash(plan.input)&&hash(plan)===proof.planHash&&hash(plan.prospectiveRequest)===hash(terms)&&hash(plan.input.effect.request)===hash(r)&&plan.input.effect.kind===(row.kind==='native_pc_movement'?'movement':'condition_recovery')&&binding.kind==='native_owner_action_roll_binding'&&binding.planHash===proof.planHash&&binding.requestRef===proof.requestRef&&settlement.kind==='action_roll_metacurrency'&&settlement.effectsCommitted===true&&hash(settlement)===proof.settlementHash&&settlement.request.rollRef===proof.rollRef&&settlement.evidence.result.success===true&&settlement.evidence.result.id===proof.rollRef&&d.id===proof.rollRef&&d.interactionBindingHash===proof.choiceHash&&settlement.evidence.dice.interactionBindingHash===proof.choiceHash;
}
