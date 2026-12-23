// Rule reference (native audit):
// SRD 2.0 p. 84: Gold denominations and carried capacity
// p. 91: giving out gold/equipment/loot. Owner-qualified transfers and atomic receipts are implementation policy, not separate printed rules.
import {createHash} from 'node:crypto';
import {verifyOwnerRolledEffect} from './owner-rolled-effect.js';
import {inventoryExchangeCatalog} from './inventory-catalog.js';
import {readReviewedStorage} from './storage-baseline.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const headKey=actor=>'gold-wallet:'+hash(actor);
const MAX_GOLD=199;
// SRD p. 84: gold can be stored elsewhere; no printed off-character cap or extra denomination.
const storageKey=(actor,subject,ref)=>'gold-storage:'+hash([actor,ref?['world-location',ref]:subject.trim().toLowerCase()]);
export const goldStorageKind=kind=>kind==='deposit_gold'||kind==='withdraw_gold';
export const inventoryExchangeGoldDelta=(kind,handfuls)=>['purchase','service','deposit_gold'].includes(kind)?-handfuls:['sale','award','withdraw_gold'].includes(kind)?handfuls:0;
export function planStoredGold(before,kind,handfuls){
 if(!goldStorageKind(kind)||!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(handfuls)||handfuls<1)throw Error('Exact stored gold transfer required');
 const after=before-inventoryExchangeGoldDelta(kind,handfuls);
 if(!Number.isSafeInteger(after)||after<0)throw Error('Insufficient stored gold or unsafe balance');
 return {before,after};
}

export function goldHandfuls(gold){
 if(!gold||Object.keys(gold).sort().join(',')!=='bags,chests,handfuls'||
  ![gold.handfuls,gold.bags,gold.chests].every(Number.isSafeInteger)||
  gold.handfuls<0||gold.handfuls>9||gold.bags<0||gold.bags>9||gold.chests<0||gold.chests>1)
  throw Error('Verified handfuls, bags and chests of gold required');
 return gold.handfuls+10*gold.bags+100*gold.chests;
}

export function planGoldChange(before,delta){
 const total=goldHandfuls(before)+delta;
 if(!Number.isSafeInteger(delta)||!Number.isSafeInteger(total)||total<0||total>MAX_GOLD)
  throw Error('Insufficient gold or carried gold capacity');
 return {handfuls:total%10,bags:Math.floor(total/10)%10,chests:Math.floor(total/100)};
}

/** Native-only projection of source-qualified gold settlements over the verified sheet. */
export function createGoldWallet(db){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const upsert=db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)');
 const read=(c,k)=>{const row=select.get(c,k);return row?JSON.parse(row.data):null;};
 // SRD pp. 65,84: exact successful printed damage purchase. The existing
 // wallet head tracks the expenditure; no inventory mutation or separate wallet.
 function attackCost(receipt){
  const gold=receipt?.goldCost,weapon=receipt?.weapon,entry=inventoryExchangeCatalog(weapon?.name),request=receipt?.request,rule=request?.successProficiency;
  if(!gold||receipt.kind!=='native_pc_attack'||!entry?.features?.includes('Greedy')||hash([entry.trait,entry.range,'d'+entry.damage_die+'+'+entry.damage_modifier,entry.damage_type])!==hash([weapon.trait,weapon.range,weapon.damage,weapon.damageType])||rule?.feature!=='Greedy'||rule.resource!=='gold'||rule.amount!==1||rule.proficiency!==1||hash(rule.source)!==hash(weapon)||receipt.damage?.proficiencyBonus!==1||gold.feature!==rule.feature||gold.amount!==rule.amount||gold.ownerUserId!==read(receipt.campaignId,'action-roll:'+receipt.requestRef)?.actionAfter?.ownerUserId||!verifyOwnerRolledEffect(db,receipt))throw Error('Exact printed weapon gold cost required');
  const claim=read(receipt.campaignId,'pc-attack-damage-claim:'+hash(receipt.requestRef));
  if(claim?.status!=='recorded'||claim.effectRef!==receipt.id||claim.requestHash!==hash(request)||hash(claim.successGoldCost)!==hash(gold))throw Error('Exact weapon gold claim required');
  return gold;
 }
 function project(c,a,u,base){
  const head=read(c,headKey(a));
  if(!head)return base;
  const receipt=read(c,head.ref);
  let gold,delta;
  if(receipt?.kind==='native_consumable_use'&&receipt.actorId===a&&receipt.ownerUserId===u&&
   receipt.consumable?.name==='Midas Flask'&&receipt.consumable.gold?.targetItemId){
   gold=receipt.consumable.gold;
   delta=1;
  }
  // SRD pp. 84, 91: GM-established economic exchange shares the wallet.
  if(receipt?.kind==='native_inventory_exchange'&&receipt.actorId===a&&receipt.ownerUserId===u&&receipt.exchange?.gold){
   gold=receipt.exchange.gold;
   const {kind,handfuls}=receipt.input.exchange;
   delta=inventoryExchangeGoldDelta(kind,handfuls);
   if(!delta||gold.delta!==delta)throw Error('Exact exchange gold settlement required');
  }
  if(receipt?.kind==='native_pc_attack'&&receipt.actorId===a&&receipt.goldCost?.ownerUserId===u){gold=attackCost(receipt);delta=-gold.amount;}
  if(receipt?.kind==='native_gold_transfer'){
   const payer=receipt.terms.from.actorId===a&&receipt.terms.from.ownerUserId===u;
   const recipient=receipt.terms.to.actorId===a&&receipt.terms.to.ownerUserId===u;
   if(payer||recipient){
    gold=payer?receipt.terms.from:receipt.terms.to;
    delta=receipt.terms.input.handfuls*(payer?-1:1);
   }
  }
  if(receipt?.id!==head.ref||hash(receipt)!==head.hash||receipt.campaignId!==c||receipt.effectsCommitted!==true||
   !gold||gold.baseHash!==hash([base])||hash(planGoldChange(gold.before,delta))!==hash(gold.after))
   throw Error('Native gold history or imported gold requires reconciliation');
  return gold.after;
 }
 function creditFromTransmutation(receipt,base){
  const {campaignId:c,actorId:a,ownerUserId:u,consumable}=receipt;
  const gold=consumable.gold;
  if(gold.baseHash!==hash([base])||hash([gold.before])!==hash([project(c,a,u,base)])||
   hash(planGoldChange(gold.before,1))!==hash(gold.after))
   throw Error('Exact current gold settlement required');
  upsert.run(c,headKey(a),JSON.stringify({ref:receipt.id,hash:hash(receipt)}));
 }
 function settleTransfer(receipt,fromBase,toBase){
  const {campaignId:c,terms:{from,to,input}}=receipt;
  for(const [side,base,delta] of [[from,fromBase,-input.handfuls],[to,toBase,input.handfuls]]){
   if(side.baseHash!==hash([base])||hash([side.before])!==hash([project(c,side.actorId,side.ownerUserId,base)])||
    hash(planGoldChange(side.before,delta))!==hash(side.after))throw Error('Current exact gold transfer balance required');
  }
  const link=JSON.stringify({ref:receipt.id,hash:hash(receipt)});
  upsert.run(c,headKey(from.actorId),link);
  upsert.run(c,headKey(to.actorId),link);
 }
 // SRD p. 84: stored gold is bound to a committed exchange receipt at an exact GM-established location.
 function stored(c,a,u,subject,locationRef,aliases=[]){
  const key=storageKey(a,subject,locationRef),keys=[...new Set([key,...(locationRef?[subject,...aliases].map(label=>storageKey(a,label)):[])])];
  const heads=keys.map(k=>({key:k,head:read(c,k)})).filter(v=>v.head);
  if(heads.length>1)throw Error('Stored gold location requires reconciliation');
  const selected=heads[0],head=selected?.head;if(!head)return readReviewedStorage(db,c,a,u)?.gold.find(r=>locationRef?r.locationRef===locationRef:r.location.trim().toLowerCase()===subject.trim().toLowerCase())?.handfuls??0;
  const row=read(c,head.ref),detail=row?.exchange?.storage,terms=row?.input?.exchange;
  if(row?.id!==head.ref||hash(row)!==head.hash||row.campaignId!==c||row.actorId!==a||row.ownerUserId!==u||row.kind!=='native_inventory_exchange'||row.effectsCommitted!==true||!detail||!goldStorageKind(terms?.kind)||storageKey(a,row.exchange.storageLocation?.name??terms.subject,row.exchange.storageLocation?.ref)!==selected.key||hash(planStoredGold(detail.before,terms.kind,terms.handfuls))!==hash(detail))throw Error('Stored gold history requires reconciliation');
  return detail.after;
 }
 function listStored(c,a,u){
  const heads=db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND source LIKE 'gold-storage:%'").all(c);
  const entries=heads.flatMap(({data})=>{const head=JSON.parse(data),row=read(c,head.ref);if(row?.actorId!==a)return [];const loc=row.exchange?.storageLocation,subject=loc?.name??row.input.exchange.subject,handfuls=stored(c,a,u,subject,loc?.ref,loc?.aliases);return [{location:subject,...(loc?{locationRef:loc.ref}:{}),handfuls}];});
  const baseline=readReviewedStorage(db,c,a,u)?.gold??[];
  return [...entries,...baseline.filter(b=>!entries.some(e=>e.locationRef===b.locationRef))].filter(e=>e.handfuls>0);
 }
 // SRD pp. 84, 91: one atomic gold change alongside the inventory receipt.
 function settleExchange(receipt,base){
  const {campaignId:c,actorId:a,ownerUserId:u,exchange:{gold}}=receipt;
  if(gold.baseHash!==hash([base])||hash(gold.before)!==hash(project(c,a,u,base))||hash(planGoldChange(gold.before,gold.delta))!==hash(gold.after))throw Error('Current exact exchange gold balance required');
  const terms=receipt.input.exchange,detail=receipt.exchange.storage;
  if(goldStorageKind(terms.kind)){
   const loc=receipt.exchange.storageLocation,subject=loc?.name??terms.subject;
   if(!detail||hash(planStoredGold(stored(c,a,u,subject,loc?.ref,loc?.aliases),terms.kind,terms.handfuls))!==hash(detail))throw Error('Exact current stored gold balance required');
   if(loc)for(const label of [subject,...(loc.aliases??[])])db.prepare('DELETE FROM vk3_action_events WHERE campaign=? AND source=?').run(c,storageKey(a,label));
   upsert.run(c,storageKey(a,subject,loc?.ref),JSON.stringify({ref:receipt.id,hash:hash(receipt)}));
  }else if(detail)throw Error('Unexpected stored gold movement');
  upsert.run(c,headKey(a),JSON.stringify({ref:receipt.id,hash:hash(receipt)}));
 }
 function settleAttackCost(receipt,base){
  const {campaignId:c,actorId:a}=receipt,gold=attackCost(receipt);
  if(gold.baseHash!==hash([base])||hash(gold.before)!==hash(project(c,a,gold.ownerUserId,base))||hash(gold.after)!==hash(planGoldChange(gold.before,-gold.amount)))throw Error('Exact current weapon gold payment required');
  upsert.run(c,headKey(a),JSON.stringify({ref:receipt.id,hash:hash(receipt)}));
 }
 return {project,stored,listStored,creditFromTransmutation,settleTransfer,settleExchange,settleAttackCost};
}
