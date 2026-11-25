import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openActionStore} from '../../src/v2/rules/action-store.js';
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'vk2-fear-bootstrap-')),file=join(dir,'actions.sqlite');
 let store=openActionStore(file,{rulesEnabled:true});
 t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 return {file,get store(){return store;},restart(){store.close();store=openActionStore(file,{rulesEnabled:true});}};
}
test('campaign Fear adopts exact saved value once, including zero; later source reads cannot reset native balance',t=>{
 for(const amount of [0,5,12]){
  const f=fixture(t);let reads=0,source={guild_id:'c',fear:amount};
  const opts={readCampaign:()=>{reads++;return source;},check(){}};
  assert.deepEqual(f.store.ensureCampaignFear('c',opts),{amount,reserved:0,available:amount});
  assert.ok(reads>0);f.restart();source={guild_id:'c',fear:amount===12?0:12};reads=0;
  assert.equal(f.store.ensureCampaignFear('c',opts).amount,amount);assert.equal(reads,0);
  const db=new DatabaseSync(f.file,{readOnly:true});
  try{const receipt=JSON.parse(db.prepare("SELECT data FROM vk3_action_events WHERE campaign='c' AND source='campaign-fear-bootstrap'").get().data);assert.deepEqual(receipt.source,{campaignId:'c',amount});assert.equal(receipt.effectsCommitted,true);}
  finally{db.close();}
 }
});
test('missing, invalid, changing or revoked campaign source cannot create a Fear balance',t=>{
 const f=fixture(t);
 for(const source of [null,{guild_id:'other',fear:3},{guild_id:'c'},{guild_id:'c',fear:-1},{guild_id:'c',fear:13}]){
  assert.throws(()=>f.store.ensureCampaignFear('c',{readCampaign:()=>source,check(){}}),/Saved campaign Fear balance required/);
 }
 let amount=0;
 assert.throws(()=>f.store.ensureCampaignFear('c',{readCampaign:()=>({guild_id:'c',fear:amount++}),check(){}}),/changed/);
 let checks=0;
 assert.throws(()=>f.store.ensureCampaignFear('c',{readCampaign:()=>({guild_id:'c',fear:4}),check(){if(++checks===4)throw new Error('revoked');}}),/revoked/);
 assert.throws(()=>f.store.fear.readPool('c'),/initialized/);
 assert.equal(f.store.ensureCampaignFear('c',{readCampaign:()=>({guild_id:'c',fear:4}),check(){}}).amount,4);
});
test('missing previously initialized pool is never silently restored from legacy',t=>{
 const f=fixture(t),opts={readCampaign:()=>({guild_id:'c',fear:5}),check(){}};
 f.store.ensureCampaignFear('c',opts);
 const db=new DatabaseSync(f.file);try{db.exec("DELETE FROM vk3_fear_pool WHERE campaign='c'");}finally{db.close();}
 assert.throws(()=>f.store.ensureCampaignFear('c',opts),/reconciliation/);
 assert.throws(()=>f.store.fear.readPool('c'),/initialized/);
});
