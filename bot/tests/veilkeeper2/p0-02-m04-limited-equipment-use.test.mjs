
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createLimitedEquipmentUse} from '../../src/v2/rules/limited-equipment-use.js';
import {restReceiptKey} from '../../src/v2/rules/rest-history.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('SRD pp. 52,76 limited equipment use claims exact owner and rest cycle',()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 let engine=createLimitedEquipmentUse(db);
 const descriptor={ref:'range-attachment:weapon',feature:'Airblade',name:'Airblade Charm',range:'Close',limit:3,itemHash:'exact'};
 const inspect=(q=null)=>engine.inspect('c','a','u',descriptor,q);
 for(let i=0;i<3;i++){const q='q'+i,source=inspect();assert.equal(source.used,i);const row=engine.claim('c','a','u',q,'attempt'+i,source,{id:q});assert.equal(row.source.used,i);assert.deepEqual(inspect(q),source);assert.throws(()=>engine.claim('c','a','u',q,'new-attempt',source,{id:q}),/unspent/);engine=createLimitedEquipmentUse(db);}
 assert.throws(()=>inspect(),/limit reached/);
 const rest=(id,result)=>{const input={campaignId:'c',sceneId:'s',restRef:id},row={id:restReceiptKey(id),kind:'native_party_rest',campaignId:'c',input,inputHash:hash(input),result,actors:[{actorId:'a',before:{life:{actorId:'a',ownerUserId:'u'}},after:{life:{actorId:'a',ownerUserId:'u'}}}],effectsCommitted:true};db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',row.id,JSON.stringify(row));};
 rest('interrupted','none');assert.throws(()=>inspect(),/limit reached/);
 rest('complete','short');assert.equal(inspect().used,0);
 assert.equal(engine.claim('c','a','u','q3','attempt3',inspect(),{id:'q3'}).source.used,0);
 rest('long','long');assert.equal(inspect().used,0);
 }finally{db.close();}
});

 // SRD pp. 52,74: a feature-scoped long-rest limit does not reset on
 // short rests, interrupted long rests, or replacing the armor item.
 test('Blessed long-rest use is feature-scoped, owner-scoped and restart-safe',()=>{
  const db=new DatabaseSync(':memory:');
  try{
   db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
   const desc={ref:'armor:risk-hope-spend',feature:'Blessed',limit:1,restKind:'long',itemId:'plate1',itemHash:'exact'};
   let e=createLimitedEquipmentUse(db);
   const read=(d=desc,a='a',u='u')=>e.inspect('c',a,u,d);
   e.claim('c','a','u','death:1','attempt1',read(),{id:'choice1'});
   e=createLimitedEquipmentUse(db);
   assert.throws(()=>read(),/limit reached/);
   assert.throws(()=>read({...desc,itemId:'plate2',itemHash:'other'}),/limit reached/);
   assert.equal(read(desc,'b','other').used,0);
   function rest(id,result,a='a',u='u'){
    const input={campaignId:'c',sceneId:'s',restRef:id},state={life:{actorId:a,ownerUserId:u}};
    const row={id:restReceiptKey(id),kind:'native_party_rest',campaignId:'c',input,inputHash:hash(input),result,actors:[{actorId:a,before:state,after:state}],effectsCommitted:true};
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',row.id,JSON.stringify(row));
   }
   rest('interrupted','none');assert.throws(()=>read(),/limit reached/);
   rest('short','short');assert.throws(()=>read(),/limit reached/);
   rest('interrupted-long','short');assert.throws(()=>read(),/limit reached/);
   rest('other-long','long','b','other');assert.throws(()=>read(),/limit reached/);
   rest('long','long');assert.equal(read().used,0);
   const replacement={...desc,itemId:'plate2',itemHash:'other'};
   e.claim('c','a','u','death:2','attempt2',read(replacement),{id:'choice2'});
   assert.throws(()=>read(),/limit reached/);
  }finally{db.close();}
 });

test('SRD pp.53,76 grouped use claims every distinct source atomically and counts each epoch independently',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
  let engine=createLimitedEquipmentUse(db);
  const descriptors=[{ref:'range:one',feature:'Airblade',name:'Airblade Charm',range:'Close',limit:3,itemHash:'exact1'},{ref:'odds:two',feature:'Corrector Sprite',name:'Corrector Sprite',advantage:1,limit:1,itemHash:'exact2'}];
  const sources=descriptors.map(v=>engine.inspect('c','a','u',v));
  assert.throws(()=>engine.claim('c','a','u','q','attempt',[sources[0],sources[0]],{}),/distinct/);
  assert.throws(()=>engine.claim('c','a','u','q','attempt',[sources[0],{...sources[1],used:1}],{}),/distinct/);
  assert.equal(engine.read('c','q'),null);
  const receipt=engine.claim('c','a','u','q','attempt',sources,{id:'q'});
  assert.deepEqual(receipt.sources,sources);
  engine=createLimitedEquipmentUse(db);
  assert.deepEqual(descriptors.map(v=>engine.inspect('c','a','u',v,'q')),sources);
  assert.equal(engine.inspect('c','a','u',descriptors[0]).used,1);
  assert.throws(()=>engine.inspect('c','a','u',descriptors[1]),/limit reached/);
  assert.throws(()=>engine.claim('c','a','u','q2','attempt2',[engine.inspect('c','a','u',descriptors[0]),sources[1]],{}),/limit reached/);
  assert.equal(engine.read('c','q2'),null);assert.equal(engine.inspect('c','a','u',descriptors[0]).used,1);
 }finally{db.close();}
});
