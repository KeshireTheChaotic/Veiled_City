import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createGoldWallet,planGoldChange} from '../../src/v2/rules/gold-wallet.js';
import {planInventoryStorage} from '../../src/v2/rules/inventory-storage.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('SRD p.84: a unique legacy vault alias migrates its exact gold head, never merges balances',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const insert=(ref,row)=>db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',ref,JSON.stringify(row));
 const legacyKey=label=>'gold-storage:'+hash(['a',label.toLowerCase()]),wallet=createGoldWallet(db),base={handfuls:5,bags:0,chests:0};
 function legacy(label,id){
  const row={id,kind:'native_inventory_exchange',campaignId:'c',actorId:'a',ownerUserId:'u',effectsCommitted:true,input:{exchange:{kind:'deposit_gold',subject:label,handfuls:3,item:null,quantity:0}},exchange:{storage:{before:0,after:3},gold:{before:base,after:planGoldChange(base,-3),baseHash:hash([base]),delta:-3}}};
  insert(id,row);insert(legacyKey(label),{ref:id,hash:hash(row)});return row;
 }
 const old=legacy('Bank safe','legacy-receipt');
 insert('gold-wallet:'+hash('a'),{ref:old.id,hash:hash(old)});
 assert.equal(wallet.stored('c','a','u','West bank vault','vault',['Bank safe']),3);
 legacy('West bank vault','conflicting-receipt');
 assert.throws(()=>wallet.stored('c','a','u','West bank vault','vault',['Bank safe']),/reconciliation/);
 db.prepare('DELETE FROM vk3_action_events WHERE campaign=? AND source=?').run('c',legacyKey('West bank vault'));
 const row={id:'withdrawal',kind:'native_inventory_exchange',campaignId:'c',actorId:'a',ownerUserId:'u',effectsCommitted:true,input:{exchange:{kind:'withdraw_gold',subject:'West bank vault',handfuls:3,item:null,quantity:0}},exchange:{storageLocation:{ref:'vault',name:'West bank vault',aliases:['Bank safe']},storage:{before:3,after:0},gold:{before:planGoldChange(base,-3),after:base,baseHash:hash([base]),delta:3}}};
 db.exec('BEGIN');insert(row.id,row);wallet.settleExchange(row,base);db.exec('COMMIT');
 assert.equal(wallet.stored('c','a','u','West bank vault','vault',['Bank safe']),0);
 assert.equal(wallet.stored('c','a','u','Bank safe'),0);
 assert.deepEqual(wallet.listStored('c','a','u'),[]);assert.deepEqual(wallet.project('c','a','u',base),base);
 assert.equal(db.prepare('SELECT count(*) AS n FROM vk3_action_events WHERE source=?').get(legacyKey('Bank safe')).n,0);
});
test('SRD pp.55,80: a legacy item storage label binds to its unambiguous native identity',()=>{
 const item={id:'p',name:'Minor Health Potion',category:'consumable',quantity:2};
 const plan=planInventoryStorage({kind:'retrieve_item',item:'p',quantity:1,handfuls:0,subject:'West bank vault'},[],[{location:'Bank safe',item}],{itemId:'returned',storageLocation:{ref:'vault',name:'West bank vault',aliases:['Bank safe']}});
 assert.deepEqual(plan.storedAfter,[{location:'West bank vault',locationRef:'vault',item:{...item,quantity:1}}]);
 assert.equal(plan.inventoryAfter[0].id,'returned');
});
