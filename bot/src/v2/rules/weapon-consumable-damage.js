import {createHash} from 'node:crypto';
import {consumableDamageCoating} from './srd-consumable-effects.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key=(actor,item)=>'weapon-consumable-pending:'+hash([actor,item]);

/** A source-qualified attachment to one owned weapon until its next damage roll. */
export function createWeaponConsumableDamage(db){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const update=db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?');
 const remove=db.prepare('DELETE FROM vk3_action_events WHERE campaign=? AND source=?');
 const read=(c,k)=>{const row=select.get(c,k);return row?JSON.parse(row.data):null;};
 function activate(receipt){
  const {campaignId:c,actorId:a,consumable}=receipt;
  insert.run(c,key(a,consumable.coating.itemId),JSON.stringify({ref:receipt.id,hash:hash(receipt),heldBy:null}));
 }
 function inspect(c,actor,item,q=null){
  if(!item?.id)return null;
  const link=read(c,key(actor.actorId,item.id));
  if(!link)return null;
  const receipt=read(c,link.ref),use=receipt?.consumable,rule=consumableDamageCoating(use?.name);
  if(receipt?.id!==link.ref||hash(receipt)!==link.hash||receipt.kind!=='native_consumable_use'||
   receipt.effectsCommitted!==true||receipt.campaignId!==c||receipt.actorId!==actor.actorId||
   receipt.ownerUserId!==actor.ownerUserId||use?.controlRevision!==actor.controlRevision||
   !rule||rule.damageType!==item.damage_type||hash(use.coating)!==hash({...rule,itemId:item.id,name:item.name}))
   throw Error('Exact owned weapon coating requires reconciliation');
  if(link.heldBy&&link.heldBy!==q)throw Error('Weapon damage attempt is held for reconciliation');
  return {...use.coating,ref:link.ref,hash:link.hash};
 }
 function reserve(c,a,coating,q){
  const k=key(a,coating.itemId),link=read(c,k);
  if(!link||link.heldBy||link.hash!==coating.hash||link.ref!==coating.ref)throw Error('Exact unused weapon coating required');
  update.run(JSON.stringify({...link,heldBy:q}),c,k);
 }
 function consume(c,a,coating,q){
  const k=key(a,coating.itemId),link=read(c,k);
  if(link?.heldBy!==q||link.hash!==coating.hash||link.ref!==coating.ref)throw Error('Exact claimed weapon coating required');
  remove.run(c,k);
 }
 return {available:(c,a,item)=>!read(c,key(a,item)),activate,inspect,reserve,consume};
}
