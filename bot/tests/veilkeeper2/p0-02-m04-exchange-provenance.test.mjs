import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createExchangeProvenance,lotTerms,validateExchangeLot} from '../../src/v2/rules/exchange-provenance.js';

function fixture(t,over={}){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const lot={kind:'award',item:null,quantity:0,handfuls:2,subject:'Payment for the recovered journal',claims:2,actor_ref:null,...over};
 const world={campaignId:'c',sceneId:'s',complete:true,entities:[{id:'vendor',type:'npc',status:'active',humanControlled:false}],records:[{id:'lot',kind:'observation',status:'active',revision:'1',subjectRef:'vendor',evidenceRef:'gm-record',contentHash:'a'.repeat(64),attributes:{exchange_lot:lot}}]};
 const provenance=createExchangeProvenance(db),readWorld=()=>world;
 const input=(actorId='a')=>({campaignId:'c',sceneId:'s',actorId,worldLotRef:'lot',exchange:lotTerms(lot)});
 function settle(i,id,basis=provenance.preview(i,readWorld)){
  const receipt={id,kind:'native_inventory_exchange',campaignId:i.campaignId,actorId:i.actorId,input:i,effectsCommitted:true,exchange:{worldLot:basis}};
  db.exec('BEGIN');
  try{db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(i.campaignId,id,JSON.stringify(receipt));provenance.verify(receipt,readWorld);db.exec('COMMIT');return receipt;}catch(e){db.exec('ROLLBACK');throw e;}
 }
 return {db,lot,world,provenance,readWorld,input,settle};
}
test('finite GM batch is shared by all eligible owners; stale settlement rolls back',t=>{
 const f=fixture(t),a=f.input('a'),b=f.input('b'),stale=f.provenance.preview(b,f.readWorld);
 assert.equal(f.provenance.preview(a,f.readWorld).used,0);
 f.settle(a,'one');
 assert.throws(()=>f.settle(b,'stale',stale),/history|settlement/);
 assert.equal(f.provenance.preview(b,f.readWorld).used,1);
 f.settle(b,'two');
 assert.throws(()=>f.provenance.preview(a,f.readWorld),/exhausted/);
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM vk3_action_events').get().n,2);
});
test('finite reward requires exact authored terms, eligible recipient and active source',t=>{
 const f=fixture(t,{actor_ref:'a',claims:1}),a=f.input();
 assert.throws(()=>f.provenance.preview(f.input('b'),f.readWorld),/recipient/);
 assert.throws(()=>f.provenance.preview({...a,worldLotRef:undefined},f.readWorld),/independent/);
 assert.throws(()=>f.provenance.preview({...a,exchange:{...a.exchange,handfuls:3}},f.readWorld),/recipient/);
 assert.throws(()=>f.provenance.preview({...a,campaignId:'other'},f.readWorld),/complete/);
 f.world.entities[0].humanControlled=true;
 assert.throws(()=>f.provenance.preview(a,f.readWorld),/recipient/);
 f.world.entities[0].humanControlled=false;
 f.world.records[0].status='retracted';
 assert.throws(()=>f.provenance.preview(a,f.readWorld),/recipient/);
});
test('finite batch validation is source-bound rather than a universal pricing rule',()=>{
 const lot={kind:'award',item:null,quantity:0,handfuls:5,subject:'GM reward',claims:1,actor_ref:null};
 assert.deepEqual(validateExchangeLot(lot),lot);
 for(const patch of [{claims:0},{handfuls:200},{quantity:1},{kind:'sale'},{price:9}])
  assert.throws(()=>validateExchangeLot({...lot,...patch}),/finite exchange lot/);
});
