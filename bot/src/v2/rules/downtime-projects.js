// SRD 2.0 pp. 52, 91: Work on a Project is a long-rest move, with GM-approved
// countdown and automatic one-tick or action-roll progress. Veiled City
// ENGINE/DAGGERHEART_MULTIPLAYER_CORE.md, Downtime and projects: private results
// and no invented canonical effects. Both branches use the same project ledger.
// Existing environment countdowns bind environment-specific ancestry, not
// personal projects. Reuse nativeResourcePlan for decrementing the same pool.
import {createHash} from 'node:crypto';
import {nativeResourcePlan} from './native-resource-plan.js';
import {inspectOwnerNoRoll} from './owner-no-roll-adjudication.js';
import {verifyOwnerRolledEffect} from './owner-rolled-effect.js';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const title=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=200;
const ref=v=>typeof v==='string'&&/^project:[a-f0-9]{64}$/.test(v);
const projectKey=(a,title)=>'project:'+hash([a,title]);
export function isProjectMove(v){
 return exact(v,'countdown,kind,mode,title')&&v.kind==='project'&&['automatic','rolled'].includes(v.mode)&&title(v.title)&&Number.isSafeInteger(v.countdown)&&v.countdown>0
  ||exact(v,'kind,mode,projectRef')&&v.kind==='project'&&['automatic','rolled'].includes(v.mode)&&ref(v.projectRef);
}
// SRD 2.0 pp. 91, 184: progress countdowns advance 0/1/2/3
// on failure / success with Fear / success with Hope / critical success.
export function projectProgressTicks(result){
 if(typeof result?.success!=='boolean'||!['Hope','Fear','Critical'].includes(result.duality)||result.duality==='Critical'&&!result.success)throw Error('Exact settled Action Roll required');
 return !result.success?0:result.duality==='Critical'?3:result.duality==='Hope'?2:1;
}
export function createDowntimeProjects({db,readPcLife,readEncounter}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const set=db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)');
 const read=(c,k)=>{const row=select.get(c,k);return row?JSON.parse(row.data):null;};
 const key=(a,r)=>'downtime-project-head:'+hash([a,r]);
 const rollKey=q=>'project-roll-result:'+hash(q),grantKey=(r,a,i)=>'project-roll-entitlement:'+hash([r,a,i]),usedKey=r=>'project-roll-used:'+hash(r);
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 function current(c,a,u,r){
  const h=read(c,key(a,r));if(!h)return null;
  const receipt=read(c,h.ref);
  const rolled=receipt?.kind==='native_project_roll',row=rolled?receipt:receipt?.projects?.filter(v=>v.projectRef===r&&v.actorId===a).at(-1);
  if((rolled?!verify(c,receipt):receipt?.kind!=='native_party_rest'||receipt.result!=='long')||receipt.campaignId!==c||receipt.effectsCommitted!==true||
    hash(receipt)!==h.hash||!row||row.ownerUserId!==u||row.after.projectRef!==r||row.after.actorId!==a||
    row.after.ownerUserId!==u||row.after.remaining<0||row.after.remaining>row.after.startingValue)
   throw Error('Exact owner project receipt required');
  return row.after;
 }
 function list(c,a,u){
  const rows=db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND source LIKE 'downtime-project-head:%' AND json_extract(data,'$.actorId')=?").all(c,a);
  return rows.map(r=>JSON.parse(r.data)).map(r=>current(c,a,u,r.projectRef)).filter(Boolean).sort((x,y)=>x.title.localeCompare(y.title));
 }
 function preview(c,a,u,moves){
  const staged=new Map(),plans=[];
  for(const [moveIndex,move] of moves.entries()){
   if(!isProjectMove(move))continue;
   const starting=Object.hasOwn(move,'countdown'),r=starting?projectKey(a,move.title):move.projectRef;
   const before=staged.get(r)??current(c,a,u,r);
   if(starting&&before)throw Error('Existing project must be advanced, not restarted');
   if(!starting&&!before)throw Error('Current owned project required');
   const state=before??{projectRef:r,actorId:a,ownerUserId:u,title:move.title,startingValue:move.countdown,remaining:move.countdown};
   if(!state.remaining)throw Error('Completed project cannot advance again');
   const remaining=nativeResourcePlan({current:state.remaining,max:state.startingValue},move.mode==='rolled'?0:-1).after;
   const after={...state,remaining};
   staged.set(r,after);plans.push({actorId:a,ownerUserId:u,projectRef:r,before,after,...(move.mode==='rolled'?{mode:'rolled',moveIndex}:{})});
  }
  return plans;
 }
 function settle(receipt){
  if(receipt.result!=='long'&&receipt.projects?.length)throw Error('Projects require a completed long rest');
  for(const row of receipt.projects??[]){
   set.run(receipt.campaignId,key(row.actorId,row.projectRef),JSON.stringify({ref:receipt.id,hash:hash(receipt),actorId:row.actorId,projectRef:row.projectRef}));
   if(row.mode==='rolled'){
    const id=grantKey(receipt.id,row.actorId,row.moveIndex);
    insert.run(receipt.campaignId,id,JSON.stringify({id,actorId:row.actorId,ownerUserId:row.ownerUserId,projectRef:row.projectRef,restRef:receipt.id,restHash:hash(receipt),moveIndex:row.moveIndex}));
   }
  }
 }
 // SRD pp. 52, 184: each rolled project attempt must be earned by a
 // confirmed Work on a Project move in a completed long rest.
 function grant(c,id){
  const g=read(c,id),rest=g&&read(c,g.restRef);
  const row=rest?.projects?.find(v=>v.actorId===g.actorId&&v.moveIndex===g.moveIndex&&v.mode==='rolled');
  const move=rest?.input?.choices?.find(v=>v.actorId===g.actorId)?.moves?.[g.moveIndex];
  if(!g||id!==grantKey(g.restRef,g.actorId,g.moveIndex)||g.id!==id||rest?.kind!=='native_party_rest'||rest.result!=='long'||rest.campaignId!==c||rest.effectsCommitted!==true||hash(rest)!==g.restHash||!row||row.ownerUserId!==g.ownerUserId||row.projectRef!==g.projectRef||!isProjectMove(move)||move.mode!=='rolled')throw Error('Exact completed long-rest project move required');
  return g;
 }
 function pending(c,a,u){
  return db.prepare("SELECT source FROM vk3_action_events WHERE campaign=? AND source LIKE 'project-roll-entitlement:%' AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=?").all(c,a,u).flatMap(({source})=>{
   const g=grant(c,source);
   if(read(c,usedKey(g.id)))return [];
   const state=current(c,a,u,g.projectRef);
   return state?.remaining?[{id:g.id,projectRef:g.projectRef,title:state.title,remaining:state.remaining}]:[];
  });
 }
 function previewRoll(r,o){
  if(!exact(r,'actorId,campaignId,gmSourceRef,gmSourceRevision,projectRollRef,resolution,sceneId,sourceRef,sourceRevision')||r.resolution!=='requires_roll')throw Error('Exact project Action Roll required');
  inspectOwnerNoRoll(r,o,readPcLife,{preview:true});
  if(readEncounter(r.campaignId,r.sceneId,o))throw Error('Project work requires a quiet scene');
  const g=grant(r.campaignId,r.projectRollRef);
  if(g.actorId!==r.actorId||g.ownerUserId!==o.readActorSnapshot(r.campaignId,r.actorId)?.ownerUserId||read(r.campaignId,usedKey(g.id)))throw Error('Unused owned project attempt required');
  const before=current(r.campaignId,g.actorId,g.ownerUserId,g.projectRef);
  if(!before?.remaining)throw Error('Incomplete owned project required');
  return {status:'preview',effectsCommitted:false,grant:g,before};
 }
 function verify(c,row){
  if(row?.kind!=='native_project_roll'||row.campaignId!==c||row.effectsCommitted!==true||row.id!==rollKey(row.rollProof?.requestRef)||!verifyOwnerRolledEffect(db,row))return false;
  const g=grant(c,row.request.projectRollRef),settlement=read(c,'action-roll:'+row.rollProof.requestRef);
  const ticks=Math.min(row.before.remaining,projectProgressTicks(settlement.evidence.result));
  const use=read(c,usedKey(g.id));
  return g.actorId===row.actorId&&g.ownerUserId===row.ownerUserId&&g.projectRef===row.projectRef&&row.before.actorId===g.actorId&&row.before.ownerUserId===g.ownerUserId&&row.before.projectRef===g.projectRef&&row.before.remaining>0&&row.before.remaining<=row.before.startingValue&&row.ticks===ticks&&hash(row.after)===hash({...row.before,remaining:row.before.remaining-ticks})&&use?.ref===row.id&&use.hash===hash(row);
 }
 function commitRoll(r,o,proof,prepared){
  const c=r.campaignId,g=grant(c,r.projectRollRef),settlement=read(c,'action-roll:'+proof.requestRef);
  if(!prepared||hash(prepared.grant)!==hash(g)||read(c,usedKey(g.id))||hash(current(c,g.actorId,g.ownerUserId,g.projectRef))!==hash(prepared.before)||hash(settlement)!==proof.settlementHash)throw Error('Exact current project settlement required');
  const before=prepared.before,ticks=Math.min(before.remaining,projectProgressTicks(settlement.evidence.result));
  const after={...before,remaining:nativeResourcePlan({current:before.remaining,max:before.startingValue},-ticks).after};
  const row={id:rollKey(proof.requestRef),kind:'native_project_roll',campaignId:c,actorId:g.actorId,ownerUserId:g.ownerUserId,projectRef:g.projectRef,request:r,rollProof:proof,before,after,ticks,effectsCommitted:true};
  if(!verifyOwnerRolledEffect(db,row))throw Error('Exact native project roll proof required');
  insert.run(c,row.id,JSON.stringify(row));
  insert.run(c,usedKey(g.id),JSON.stringify({ref:row.id,hash:hash(row)}));
  set.run(c,key(g.actorId,g.projectRef),JSON.stringify({ref:row.id,hash:hash(row),actorId:g.actorId,projectRef:g.projectRef}));
  if(!verify(c,row))throw Error('Project receipt verification failed');
  return row;
 }
 function readRoll(c,q){const row=read(c,rollKey(q));if(row&&!verify(c,row))throw Error('Project roll ancestry requires reconciliation');return row;}
 return {preview,settle,list,current,pending,previewRoll,commitRoll,readRoll};
}
