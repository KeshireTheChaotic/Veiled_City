// Historical receipt validation only: SRD pp.51-52,94 and House No Appeal.
// Share the exact staged clearance ancestry across intrinsic, range,
// movement and target-contact readers. No current source or effect authority.
import {createHash} from 'node:crypto';
import {verifyOwnerRolledEffect} from './owner-rolled-effect.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const resultKey=q=>'owner-action-intrinsic:'+hash(q);
const histories=new WeakMap();
function history(db){
 if(histories.has(db))return histories.get(db);
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?'),position=db.prepare('SELECT rowid FROM vk3_action_events WHERE campaign=? AND source=?');
 const read=(c,ref)=>{const row=select.get(c,ref??'');return row?JSON.parse(row.data):null;};
 const pos=(c,ref)=>position.get(c,ref)?.rowid;
 function planForRequest(c,q){
  const ref='owner-action-binding:'+hash(q),binding=read(c,ref);
  if(!binding)return null;
  const p=read(c,binding.planRef??'owner-action-plan:'+hash([c,binding.sourceRef]));
  if(binding.id!==ref||binding.kind!=='native_owner_action_roll_binding'||binding.campaignId!==c||binding.requestRef!==q||!p||p.kind!=='native_owner_action_roll_plan'||p.campaignId!==c||p.prospectiveRequest?.id!==q||p.inputHash!==hash(p.input)||hash(p)!==binding.planHash||p.adjudication.sourceRevision!==binding.sourceRevision||p.actorId!==binding.actorId||p.ownerUserId!==binding.ownerUserId)throw Error('Exact staged clearance roll plan ancestry required');
  return p;
 }
 const result={read,planForRequest,pos};histories.set(db,result);return result;
}
export function createOwnerClearanceHistory(db,readPlan=null){
 const {read,pos,planForRequest:historicalPlan}=history(db),planForRequest=readPlan??historicalPlan;
 const clearPlanKey=q=>'pc-post-clear-plan:'+hash(q),clearTerminalKey=q=>'pc-post-clear-terminal:'+hash(q);
 function clearPlan(c,q,row=read(c,resultKey(q))){
  const p=read(c,clearPlanKey(q));
  if(!p&&!row?.stagedMovementRef){if(read(c,clearTerminalKey(q))||read(c,'pc-post-clear-resolution:'+hash(q)))throw Error('Owner clearance plan ancestry missing');return null;}
  const plan=planForRequest(c,q),clear=row?.effectRef&&read(c,row.effectRef),effect=plan?.input.effect;
  if(!p||!row||!plan||!clear||effect?.kind!=='condition_recovery'||effect.movementOnSuccess!==true||row.result.success!==true||row.movementRef||row.movementHash||row.stagedMovementRef!==p.id||row.stagedMovementHash!==hash(p)||p.id!==clearPlanKey(q)||p.kind!=='native_pc_post_clear_plan'||p.campaignId!==c||p.requestRef!==q||p.planHash!==hash(plan)||p.clearRef!==clear.id||p.clearHash!==hash(clear)||p.requestHash!==hash(effect.movement)||hash(p.request)!==p.requestHash||row.kind!=='native_owner_action_intrinsic'||row.id!==resultKey(q)||row.campaignId!==c||row.requestRef!==q||row.effectHash!==hash(clear)||clear.kind!=='native_pc_condition_clear'||clear.campaignId!==c||clear.actorId!==row.actorId||clear.requestHash!==hash(effect.request)||hash(clear.request)!==clear.requestHash||clear.effectsCommitted!==true||hash(p.proof)!==hash(clear.rollProof)||!(pos(c,clear.id)<pos(c,p.id)&&pos(c,p.id)<pos(c,row.id)))throw Error('Exact staged owner clearance ancestry required');
  return p;
 }
 function terminalReceipt(c,q,p,row,decision,move,reaction){
  return {id:clearTerminalKey(q),kind:'native_pc_post_clear_terminal',campaignId:c,requestRef:q,planRef:p.id,planHash:hash(p),intrinsicRef:row.id,intrinsicHash:hash(row),decisionRef:decision.id,decisionHash:hash(decision),reactionRef:reaction?.id??null,reactionHash:reaction?hash(reaction):null,movementRef:move?.id??null,movementHash:move?hash(move):null,reason:move?null:'current_movement_authority_changed',effectsCommitted:!!move};
 }
 function inspectTerminal(c,q,row,p,checkMove){
  const terminal=read(c,clearTerminalKey(q));if(!terminal){if(p&&(read(c,'pc-post-clear-resolution:'+hash(q))||read(c,'pc-roll-movement:'+hash([c,row.sourceRef]))))throw Error('Owner clearance continuation receipt missing');return null;}
  const decision=read(c,'pc-post-clear-resolution:'+hash(q)),move=terminal.movementRef&&read(c,terminal.movementRef),reaction=terminal.reactionRef&&read(c,terminal.reactionRef);
  if(!p||!decision||decision.kind!=='native_pc_post_clear_resolution'||decision.id!=='pc-post-clear-resolution:'+hash(q)||decision.campaignId!==c||decision.requestRef!==q||decision.planHash!==hash(p)||!(pos(c,row.id)<pos(c,decision.id)&&pos(c,decision.id)<pos(c,terminal.id))||
    (decision.move==='pass'?!!reaction||!move||decision.reactionRef!==null||decision.reactionHash!==null:!!move||!reaction||!decision.move.startsWith('condition_reaction:')||decision.reactionRef!==reaction.id||decision.reactionHash!==hash(reaction)||reaction.reactionProof?.clearRef!==p.clearRef||reaction.reactionProof?.clearHash!==p.clearHash||!(pos(c,row.id)<pos(c,reaction.id)&&pos(c,reaction.id)<pos(c,decision.id)))||
    move&&(move.kind!=='native_pc_movement'||move.sideEffect!==true||!move.request||!move.rollProof||!p.proof||move.requestHash!==p.requestHash||hash(move.request)!==p.requestHash||hash(move.rollProof)!==hash(p.proof)||!checkMove(move)||!(pos(c,decision.id)<pos(c,move.id)&&pos(c,move.id)<pos(c,terminal.id)))||
    hash(terminal)!==hash(terminalReceipt(c,q,p,row,decision,move,reaction)))throw Error('Owner clearance continuation receipt changed');
  return terminal;
 }
 function readClearTerminal(c,q,row=read(c,resultKey(q)),p=clearPlan(c,q,row)){return inspectTerminal(c,q,row,p,move=>verifyOwnerRolledEffect(db,move));}
 function verifyMovement(move){
  const c=move.campaignId,q=move.rollProof.requestRef,row=read(c,resultKey(q)),plan=historicalPlan(c,q),effect=plan?.input.effect;
  if(effect?.kind!=='condition_recovery'||effect.movementOnSuccess!==true)return true;
  const stage=clearPlan(c,q,row);
  if(stage){const movementHash=hash(move),terminal=inspectTerminal(c,q,row,stage,saved=>saved.id===move.id&&hash(saved)===movementHash);return terminal?.movementRef===move.id&&terminal.movementHash===movementHash&&terminal.effectsCommitted===true;}
  return row?.kind==='native_owner_action_intrinsic'&&row.id===resultKey(q)&&row.campaignId===c&&row.requestRef===q&&row.result?.success===true&&row.movementRef===move.id&&row.movementHash===hash(move);
 }
 return {clearPlanKey,clearTerminalKey,pos,clearPlan,terminalReceipt,readClearTerminal,verifyMovement};
}
// The base roll verifier intentionally also supports pre-insert entitlement.
// Do not use it alone to authorize a persisted staged movement.
export function verifyCompletedOwnerMovement(db,move){
 if(!verifyOwnerRolledEffect(db,move))return false;
 if(move.kind!=='native_pc_movement'||move.sideEffect!==true||!move.rollProof||move.rollProof.featureBindingHash)return true;
 return createOwnerClearanceHistory(db).verifyMovement(move);
}
