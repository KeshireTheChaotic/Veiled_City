import {createHash} from 'node:crypto';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const headKey=actor=>'gold-wallet:'+hash(actor);
const MAX_GOLD=199;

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
 function project(c,a,u,base){
  const head=read(c,headKey(a));
  if(!head)return base;
  const receipt=read(c,head.ref),use=receipt?.consumable,gold=use?.gold;
  if(receipt?.id!==head.ref||hash(receipt)!==head.hash||receipt.kind!=='native_consumable_use'||
   receipt.campaignId!==c||receipt.actorId!==a||receipt.ownerUserId!==u||receipt.effectsCommitted!==true||
   use?.name!=='Midas Flask'||!gold?.targetItemId||gold.baseHash!==hash([base])||
   hash(planGoldChange(gold.before,1))!==hash(gold.after))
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
 return {project,creditFromTransmutation};
}
