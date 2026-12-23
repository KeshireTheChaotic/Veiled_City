// SRD 2.0 pp. 52-53,76: limited equipment activations refresh on an
// effective rest. Use the existing action-event and pre-entropy transaction,
// not a separate resource or an arbitrary feature supplied by the model.
import {createHash} from 'node:crypto';
import {createRestHistory} from './rest-history.js';
import {ownedItemStackActivation} from './owned-item-effects.js';
import {armorRiskHopeSpendRef} from './srd-armor-profiles.js';
import {equipmentImportActivations,readReviewedEquipmentImports,matchesImportedActivation} from './equipment-import-ancestry.js';
import {readReviewedStorage,storageReviewKey} from './storage-baseline.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const key=q=>'equipment-roll-use:'+hash(q);
const nonnegative=v=>Number.isSafeInteger(v)&&v>=0;
const descriptor=v=>v&&typeof v.ref==='string'&&typeof v.feature==='string'&&Number.isSafeInteger(v.limit)&&v.limit>0&&typeof v.itemHash==='string';
const sameFamily=(a,b)=>descriptor(a)&&descriptor(b)&&a.feature===b.feature&&a.name===b.name&&(a.restKind??null)===(b.restKind??null);
export function createLimitedEquipmentUse(db){
 const history=createRestHistory(db),select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const read=(c,q)=>{const r=q&&select.get(c,key(q));return r?JSON.parse(r.data):null;};
 const recent=db.prepare(`SELECT source,data FROM vk3_action_events WHERE campaign=? AND rowid>? AND json_extract(data,'$.actorId')=? AND (
 (source LIKE 'equipment-roll-use:%' AND (json_extract(data,'$.source.ref')=? OR EXISTS(SELECT 1 FROM json_each(data,'$.sources') AS member WHERE json_extract(member.value,'$.ref')=?))) OR
 (json_extract(data,'$.kind')='native_inventory_exchange' AND
 (json_extract(data,'$.exchange.itemStorage.activationSplit.before.ref')=? OR json_extract(data,'$.exchange.itemStorage.activationSplit.moved.ref')=?))) ORDER BY rowid`);
 // SRD pp. 52,75-76: represent the spent activations of identical units in
 // existing inventory settlement receipts. Assign spent uses to retained
 // units first and move the excess with the split; neither side refreshes.
 function validateSplit(r,c,a,u){
  const s=r.exchange?.itemStorage?.activationSplit,{before,remaining,moved}=s??{};
  if(r.kind!=='native_inventory_exchange'||r.campaignId!==c||r.actorId!==a||r.ownerUserId!==u||r.effectsCommitted!==true||
   !['store_item','retrieve_item'].includes(r.input?.exchange?.kind)||!sameFamily(before,remaining)||!sameFamily(before,moved)||
   before.ref!==remaining.ref||before.ref===moved.ref||before.limit!==remaining.limit+moved.limit||
   !nonnegative(s.rest)||!nonnegative(s.usedBefore)||s.usedBefore>before.limit||s.movedUsed!==Math.max(0,s.usedBefore-remaining.limit)||
   !Array.isArray(r.inventoryAfter)||!Array.isArray(r.exchange.itemStorage.after))throw Error('Exact limited equipment split history required');
  const all=[...r.inventoryAfter,...r.exchange.itemStorage.after.map(v=>v.item)],from=all.find(v=>v?.id===r.input.exchange.item);
  const matching=all.filter(v=>v?.name===before.name&&hash(ownedItemStackActivation(v))===hash(moved)),to=matching[0];
  if(!from||matching.length!==1||to.quantity!==r.input.exchange.quantity||hash(ownedItemStackActivation(from))!==hash(remaining)||hash(ownedItemStackActivation({...from,quantity:from.quantity+to.quantity}))!==hash(before))throw Error('Exact split equipment identities required');
  return s;
 }
 // SRD pp. 52,75-76: imported reusable stacks may have been split by
 // older native builds. Their exact receipt ancestry still follows the unit.
 function importedStackAncestor(c,a,u,source,entries){
  let current=source;const visited=new Set();
  for(let depth=0;depth<64;depth++){
   if(entries.some(v=>matchesImportedActivation(v,current)))return true;
   if(!current.ref.startsWith('owned-activation:'))return false;
   if(visited.has(current.ref))throw Error('Cyclic equipment activation split history');visited.add(current.ref);
   const parents=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.kind')='native_inventory_exchange' AND json_extract(data,'$.exchange.itemStorage.activationSplit.moved.ref')=? LIMIT 2").all(c,a,current.ref);
   if(!parents.length)return false;
   if(parents.length!==1)throw Error('Ambiguous equipment activation split history');
   const row=JSON.parse(parents[0].data),split=validateSplit(row,c,a,u);
   if(row.id!==parents[0].source||!sameFamily(current,split.moved)||split.moved.ref!==current.ref)throw Error('Exact imported activation split ancestry required');
   current=split.before;
  }
  throw Error('Equipment activation split history requires reconciliation');
 }
 function count(c,a,u,source,q=null){
  // SRD p. 83: feature-only refresh shares the usage epoch, not rest benefits.
  const rest=history.latestFeatureRefreshForOwner(c,a,u,source.restKind??null);
  // SRD pp. 52,76: reviewed property proves ownership, not unused activations.
  // If the imported sheet has no live usage history, an actual effective rest
  // establishes the first known refresh rather than inventing historical uses.
  // SRD pp. 52,74,76: stored attachments and long-rest Armor features
  // retain their existing identities, but a migration cannot prove unused uses.
  if(source.ref.startsWith('owned-activation:')||source.ref.startsWith('range-attachment:')||source.ref===armorRiskHopeSpendRef){
   const epoch=db.prepare('SELECT rowid AS sequence FROM vk3_action_events WHERE campaign=? AND source=?').get(c,storageReviewKey(a));
   if(epoch&&rest<epoch.sequence&&equipmentImportActivations(readReviewedStorage(db,c,a,u).items.map(v=>v.item)).some(v=>matchesImportedActivation(v,source)))throw Error('Imported activation ancestry requires an effective rest');
   const imported=readReviewedEquipmentImports(db,c,a,u);
   // Exact current native claims survive migration; otherwise the first
   // source-qualified refresh must follow the reviewed import boundary.
   if(imported&&rest<imported.sequence&&importedStackAncestor(c,a,u,source,imported.sources)&&!read(c,q))throw Error('Imported activation ancestry requires an effective rest');
  }
  let used=0,priorFound=false;
  for(const {source:ref,data} of recent.all(c,rest,a,source.ref,source.ref,source.ref,source.ref)){
   const row=JSON.parse(data);
   if(row.id!==ref||row.campaignId!==c||row.actorId!==a||row.ownerUserId!==u||row.effectsCommitted!==true)throw Error('Exact limited equipment use history required');
   if(row.kind==='native_inventory_exchange'){
    const split=validateSplit(row,c,a,u);
    if(!sameFamily(source,split.before)||split.rest!==rest)throw Error('Exact limited equipment split epoch required');
    if(source.ref===split.before.ref){
     if(used!==split.usedBefore)throw Error('Exact retained activation ancestry required');
     used-=split.movedUsed;
    }else{
     if(used!==0)throw Error('Split activation identity already used');
     used=split.movedUsed;
    }
    continue;
   }
   const claims=receiptSources(row),matched=claims.filter(v=>v.ref===source.ref),s=matched[0];
   if(row.id!==key(row.requestRef)||row.kind!=='native_equipment_roll_use'||matched.length!==1||s.used!==used||s.feature!==source.feature||s.rest!==rest||(s.restKind??null)!==(source.restKind??null))throw Error('Exact limited equipment use history required');
   if(row.requestRef===q)priorFound=true;
   used++;
  }
  return {rest,used:used-Number(priorFound),priorFound};
 }
 function inspect(c,a,u,source,q=null){
  const {rest,used,priorFound}=count(c,a,u,source,q),prior=read(c,q);
  if(prior&&(!priorFound||hash(receiptSources(prior).find(v=>v.ref===source.ref))!==hash({...source,rest,used})))throw Error('Exact existing equipment roll activation required');
  if(used>=source.limit)throw Error('Equipment activation limit reached until next rest');
  return {...source,rest,used};
 }
 function previewSplit(c,a,u,before,remaining,moved){
  if(!sameFamily(before,remaining)||!sameFamily(before,moved)||before.ref!==remaining.ref||before.ref===moved.ref||before.limit!==remaining.limit+moved.limit)throw Error('Exact reusable activation split required');
  const {rest,used:usedBefore}=count(c,a,u,before),other=count(c,a,u,moved);
  if(other.used!==0||other.rest!==rest||usedBefore>before.limit)throw Error('Reusable activation split requires reconciliation');
  return {before,remaining,moved,rest,usedBefore,movedUsed:Math.max(0,usedBefore-remaining.limit)};
 }
 function verifySplit(receipt){
  const {campaignId:c,actorId:a,ownerUserId:u}=receipt,split=validateSplit(receipt,c,a,u);
  const old=count(c,a,u,split.remaining),next=count(c,a,u,split.moved);
  if(old.rest!==split.rest||next.rest!==split.rest||old.used!==split.usedBefore-split.movedUsed||next.used!==split.movedUsed)throw Error('Exact reusable activation split settlement required');
 }
 // SRD pp. 53,76: independent limited-use effects can share a single
 // owner roll. Preserve the original singleton receipt shape; grouped uses
 // are one atomic receipt with each exact source and refresh epoch.
 function receiptSources(row){
  const sources=row.sources??[row.source];
  if(!Array.isArray(sources)||!sources.length||row.sources&&(row.source!==undefined||sources.length<2)||sources.some(v=>!descriptor(v)||!nonnegative(v.used)||v.used>=v.limit)||new Set(sources.map(v=>v.ref)).size!==sources.length)throw Error('Exact distinct limited equipment sources required');
  return sources;
 }
 function claim(c,a,u,q,attempt,source,request){
  const sources=Array.isArray(source)?source:[source],grouped=Array.isArray(source);
  const row={id:key(q),kind:'native_equipment_roll_use',campaignId:c,actorId:a,ownerUserId:u,requestRef:q,attemptId:attempt,requestHash:hash(request),...(grouped?{sources}:{source}),effectsCommitted:true};
  receiptSources(row);
  if(read(c,q)||sources.some(v=>{const {rest,used,...descriptor}=v;return hash(inspect(c,a,u,descriptor))!==hash(v);}))throw Error('Exact unspent equipment activation required');
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));return row;
 }
 return {inspect,claim,read,previewSplit,verifySplit};
}
