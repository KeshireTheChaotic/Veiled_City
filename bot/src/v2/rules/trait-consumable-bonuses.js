// Rule reference (native audit):
// SRD 2.0 pp. 80-84: consumables
// pp. 47-50: rolls and resources
// p. 53: spending/stacking.
import {createHash} from 'node:crypto';
import {consumableTraitBonus,consumableRestBonus} from './srd-consumable-effects.js';
import {createRestHistory} from './rest-history.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const pendingKey=(actor,trait)=>'trait-consumable-pending:'+hash([actor,trait]);
const claimKey=(actor,trait,adjudication)=>'trait-consumable-claim:'+hash([actor,trait,adjudication]);

export function consumableAttribute(data,attribute){
 if(attribute==='evasion'&&Number.isSafeInteger(data?.evasion))return {key:'evasion',value:data.evasion};
 const traits=data?.traits;
 const keys=Object.keys(traits??{}).filter(key=>key.toLowerCase()===attribute);
 const key=keys[0];
 if(attribute==='evasion'||keys.length!==1||!Number.isSafeInteger(traits[key]))
  throw Error('Exact canonical attribute required for a rest-timed consumable');
 return {key,value:traits[key]};
}

/** A qualifying item use and a qualifying die claim share the action database. */
export function createTraitConsumableBonuses(db){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const remove=db.prepare('DELETE FROM vk3_action_events WHERE campaign=? AND source=?');
 const update=db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?');
 const readDraw=db.prepare("SELECT id FROM vk3_roll_events WHERE campaign=? AND request=? AND kind='native_draw'");
 const readRoll=db.prepare("SELECT 1 FROM vk3_roll_events WHERE campaign=? AND request=? AND kind='roll'");
 const read=(c,k)=>{const row=select.get(c,k);return row?JSON.parse(row.data):null;};
 const restHistory=createRestHistory(db);
 const durations=db.prepare(`SELECT source,data FROM vk3_action_events
  WHERE campaign=? AND rowid>? AND source LIKE 'weapon-swap:%'
   AND json_extract(data,'$.kind')='native_consumable_use'
   AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=?
   AND json_type(data,'$.consumable.restBonus')='object'
  ORDER BY rowid`);
 const prefix='consumable-trait:';
 // SRD pp. 53,80: every dose grants +1 to the next matching roll, and
 // effects stack unless stated otherwise. Preserve the original single-dose
 // receipt shape and bind multiple doses to the same native dice claim.
 const available=(c,a,trait)=>!read(c,pendingKey(a,trait));
 function linksOf(row){
  if(!row)return [];
  const links=Object.hasOwn(row,'links')?row.links:[{receiptRef:row.receiptRef,receiptHash:row.receiptHash,ownerUserId:row.ownerUserId}];
  if(!Array.isArray(links)||!links.length||links.some(v=>!v||Object.keys(v).sort().join(',')!=='ownerUserId,receiptHash,receiptRef'||typeof v.receiptRef!=='string'||!v.receiptRef||typeof v.ownerUserId!=='string'||!v.ownerUserId||!(/^[a-f0-9]{64}$/.test(v.receiptHash)))||new Set(links.map(v=>v.receiptRef)).size!==links.length)throw Error('Exact potion dose history requires reconciliation');
  return links;
 }
 const shape=links=>links.length===1?links[0]:{links};
 function verifiedModifier(c,a,u,controlRevision,trait,row){
  const links=linksOf(row);
  if(!links.length)return null;
  let amount=0;
  for(const link of links){
   const receipt=read(c,link.receiptRef),use=receipt?.consumable,bonus=consumableTraitBonus(use?.name);
   if(link.ownerUserId!==u||receipt?.id!==link.receiptRef||hash(receipt)!==link.receiptHash||
    receipt.kind!=='native_consumable_use'||receipt.effectsCommitted!==true||receipt.actorId!==a||receipt.campaignId!==c||
    receipt.ownerUserId!==u||use?.controlRevision!==controlRevision||bonus?.trait!==trait||hash(use.traitBonus)!==hash(bonus))
    throw Error('Current owned source for the next trait roll requires reconciliation');
   amount+=bonus.amount;
  }
  if(!Number.isSafeInteger(amount))throw Error('Stacked potion amount exceeds safe arithmetic');
  const evidenceHash=links.length===1?links[0].receiptHash:hash(links),identity=links.length===1?hash(links[0].receiptRef):hash(links.map(v=>v.receiptRef));
  return {id:prefix+identity,revision:evidenceHash,stackKey:prefix+trait,kind:'flat',amount,evidenceHash};
 }
 const inspectPending=(c,a,u,controlRevision,trait)=>verifiedModifier(c,a,u,controlRevision,trait,read(c,pendingKey(a,trait)));
 function pendingReceipt(c,a,u,controlRevision,trait,ref,receiptHash){
  const row=read(c,pendingKey(a,trait));
  verifiedModifier(c,a,u,controlRevision,trait,row);
  return linksOf(row).some(v=>v.receiptRef===ref&&v.receiptHash===receiptHash);
 }
 function activate(receipt){
  const {campaignId:c,actorId:a,ownerUserId,consumable}=receipt;
  const {trait}=consumable.traitBonus;
  const key=pendingKey(a,trait),prior=read(c,key),links=linksOf(prior);
  verifiedModifier(c,a,ownerUserId,consumable.controlRevision,trait,prior);
  if(links.some(v=>v.receiptRef===receipt.id))throw Error('Potion dose already pending');
  const after=shape([...links,{receiptRef:receipt.id,receiptHash:hash(receipt),ownerUserId}]);
  verifiedModifier(c,a,ownerUserId,consumable.controlRevision,trait,after);
  if(prior)update.run(JSON.stringify(after),c,key);else insert.run(c,key,JSON.stringify(after));
 }
 // SRD 2.0 pp. 52–53, 80 and 84: each consumed dose contributes
 // independently until this character completes a qualifying rest.
 function restTimedBonuses(c,a,u){
  return durations.all(c,restHistory.latestForOwner(c,a,u),a,u).map(({source,data})=>{
   const receipt=JSON.parse(data),use=receipt.consumable,bonus=consumableRestBonus(use?.name,use?.restBonus?.level);
   if(receipt.id!==source||receipt.campaignId!==c||receipt.effectsCommitted!==true||
    receipt.input?.campaignId!==c||receipt.input.actorId!==a||!receipt.input.consumeItemId||
    !bonus||hash(bonus)!==hash(use.restBonus))
    throw Error('Exact owned source for a rest-timed consumable bonus required');
   return {...bonus,receiptRef:receipt.id,evidenceHash:hash(receipt)};
  });
 }
 function modifier(c,a,u,controlRevision,trait,adjudication,requestRef){
  if(typeof trait!=='string')return null;
  trait=trait.toLowerCase();
  const claim=read(c,claimKey(a,trait,adjudication));
  if(requestRef){
   const draw=readDraw.get(c,requestRef);
   if(claim&&(claim.requestRef!==requestRef||claim.attemptId!==draw?.id))throw Error('Exact potion bonus and dice ancestry required');
   if(!claim&&(draw||readRoll.get(c,requestRef)))return null;
  }
  return verifiedModifier(c,a,u,controlRevision,trait,claim??read(c,pendingKey(a,trait)));
 }
 function claim(c,r,attemptId){
  const trait=r.termProof?.trait?.name?.toLowerCase();
  const adjudication=r.adjudicationRef??r.id;
  const expected=modifier(c,r.actorId,r.ownerUserId,r.controlRevision,trait,adjudication,r.id);
  const included=r.termProof?.modifiers?.filter(row=>row.id.startsWith(prefix))??[];
  if(hash(included)!==hash(expected?[expected]:[]))throw Error('Current potion bonus must match the qualified roll terms');
  if(!expected)return;
  const key=pendingKey(r.actorId,trait),link=read(c,key);
  if(!link||hash(verifiedModifier(c,r.actorId,r.ownerUserId,r.controlRevision,trait,link))!==hash(expected))throw Error('Exact pending potion bonus required before entropy');
  insert.run(c,claimKey(r.actorId,trait,adjudication),JSON.stringify({...link,requestRef:r.id,attemptId}));
  remove.run(c,key);
 }
 function requireNative(r){
  if(r&&modifier(r.campaignId,r.actorId,r.ownerUserId,r.controlRevision,r.termProof?.trait?.name,r.adjudicationRef??r.id,r.id))
   throw Error('A pending potion bonus requires a native owner draw');
 }
 // SRD pp. 52-53,80,84: owner export retains each currently pending or
 // rest-timed dose as evidence; it does not consume or renew the effect.
 function activeEffectSources(c,a,u,controlRevision){
  const pending=['agility','strength','finesse','instinct','presence','knowledge'].flatMap(trait=>{
   const row=read(c,pendingKey(a,trait));verifiedModifier(c,a,u,controlRevision,trait,row);
   return linksOf(row).map(link=>{const use=read(c,link.receiptRef).consumable;return {kind:'next_trait_roll',name:use.name,sourceRef:link.receiptRef,sourceHash:link.receiptHash,terms:use.traitBonus};});
  });
  const timed=restTimedBonuses(c,a,u).map(({receiptRef,evidenceHash,...terms})=>({kind:'until_rest',name:read(c,receiptRef).consumable.name,sourceRef:receiptRef,sourceHash:evidenceHash,terms}));
  return [...pending,...timed];
 }
 return {available,inspectPending,pendingReceipt,activate,modifier,claim,requireNative,restTimedBonuses,activeEffectSources};
}
