import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createTraitConsumableBonuses} from '../../src/v2/rules/trait-consumable-bonuses.js';
import {consumableTraitBonus,consumableRestBonus} from '../../src/v2/rules/srd-consumable-effects.js';
import {restReceiptKey} from '../../src/v2/rules/rest-history.js';

test('printed trait potions supply only their matching +1',()=>{
 for(const [name,trait] of [
  ['Stride','agility'],['Bolster','strength'],['Control','finesse'],
  ['Attune','instinct'],['Charm','presence'],['Enlighten','knowledge']
 ]){
  assert.deepEqual(consumableTraitBonus(name+' Potion'),{trait,amount:1});
  assert.equal(consumableTraitBonus('Major '+name+' Potion'),null);
  assert.deepEqual(consumableRestBonus('Major '+name+' Potion'),{attribute:trait,amount:1});
 }
 for(const [level,tier] of [[1,1],[2,2],[4,2],[5,3],[7,3],[8,4],[10,4]])
  assert.deepEqual(consumableRestBonus('Featherstep Potion',level),{attribute:'evasion',amount:tier,level});
});

test('an authenticated dice claim binds the bonus to one request and later potions cannot rewrite its terms',t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source)); CREATE TABLE vk3_roll_events(campaign TEXT,request TEXT,kind TEXT,id TEXT)');
 const bonusStore=createTraitConsumableBonuses(db);
 const record=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const dice=db.prepare('INSERT INTO vk3_roll_events VALUES(?,?,?,?)');
 function activate(id){
  const receipt={id,campaignId:'c',actorId:'pc',ownerUserId:'u',kind:'native_consumable_use',effectsCommitted:true,
   consumable:{name:'Stride Potion',controlRevision:'1',traitBonus:{trait:'agility',amount:1}}};
  record.run('c',id,JSON.stringify(receipt));
  bonusStore.activate(receipt);
 }
 const modifier=(adjudication,request)=>bonusStore.modifier('c','pc','u','1','Agility',adjudication,request);
 dice.run('c','prior','roll','prior-roll');
 activate('first-item-use');
 assert.equal(modifier('prior','prior'),null);
 assert.equal(bonusStore.modifier('c','pc','u','1','Finesse','first','first'),null);
 assert.throws(()=>bonusStore.modifier('c','pc','other','1','Agility','first','first'),/requires reconciliation/);
 const expected=modifier('first','first');
 const request={id:'first',actorId:'pc',ownerUserId:'u',controlRevision:'1',termProof:{trait:{name:'Agility'},modifiers:[]}};
 assert.throws(()=>bonusStore.claim('c',request,'draw-first'),/must match/);
 assert.equal(bonusStore.available('c','pc','agility'),false);
 db.exec('BEGIN');
 bonusStore.claim('c',{...request,termProof:{...request.termProof,modifiers:[expected]}},'draw-first');
 dice.run('c','first','native_draw','draw-first');
 db.exec('COMMIT');
 assert.equal(bonusStore.available('c','pc','agility'),true);
 assert.deepEqual(modifier('first','first'),expected);
 assert.equal(modifier('second','second'),null);
 activate('second-item-use');
 assert.deepEqual(modifier('first','first'),expected);
 assert.equal(modifier('prior','prior'),null);
 assert.notEqual(modifier('second','second').evidenceHash,expected.evidenceHash);
});

test('a completed rest expires the bonuses of participants only',t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source)); CREATE TABLE vk3_roll_events(campaign TEXT,request TEXT,kind TEXT,id TEXT)');
 const store=createTraitConsumableBonuses(db),record=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
 for(const a of ['here','away']){
  const receipt={id:'weapon-swap:'+hash(a),campaignId:'c',actorId:a,ownerUserId:'owner-'+a,kind:'native_consumable_use',effectsCommitted:true,
   input:{campaignId:'c',actorId:a,consumeItemId:'potion'},consumable:{name:'Major Stride Potion',restBonus:{attribute:'agility',amount:1}}};
  record.run('c',receipt.id,JSON.stringify(receipt));
 }
 const read=actor=>store.restTimedBonuses('c',actor,'owner-'+actor);
 assert.equal(read('here').length,1);
 assert.equal(read('away').length,1);
 const input={restRef:'short'},state={life:{actorId:'here',ownerUserId:'owner-here'}};
 const receipt={id:restReceiptKey(input.restRef),campaignId:'c',input,inputHash:hash(input),kind:'native_party_rest',
  result:'short',effectsCommitted:true,actors:[{actorId:'here',before:state,after:state}]};
 record.run('c',receipt.id,JSON.stringify(receipt));
 assert.deepEqual(read('here'),[]);
 assert.equal(read('away').length,1);
});

test('SRD pp. 53,80: multiple doses stack and are all claimed by the next matching roll',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source)); CREATE TABLE vk3_roll_events(campaign TEXT,request TEXT,kind TEXT,id TEXT)');
 let store=createTraitConsumableBonuses(db);
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)'),draw=db.prepare('INSERT INTO vk3_roll_events VALUES(?,?,?,?)');
 const dose=(name,trait,id)=>{const receipt={id,campaignId:'c',actorId:'pc',ownerUserId:'u',kind:'native_consumable_use',effectsCommitted:true,consumable:{name,controlRevision:'1',traitBonus:{trait,amount:1}}};insert.run('c',id,JSON.stringify(receipt));store.activate(receipt);return receipt;};
 const one=dose('Stride Potion','agility','one'),two=dose('Stride Potion','agility','two');
 dose('Control Potion','finesse','control');
 const read=(trait,q)=>store.modifier('c','pc','u','1',trait,q,q);
 assert.equal(read('Agility','q').amount,2);assert.equal(read('Finesse','q').amount,1);
 assert.ok(store.pendingReceipt('c','pc','u','1','agility',one.id,createHash('sha256').update(JSON.stringify(one)).digest('hex')));
 assert.ok(store.pendingReceipt('c','pc','u','1','agility',two.id,createHash('sha256').update(JSON.stringify(two)).digest('hex')));
 assert.throws(()=>store.activate(one),/already pending/);
 assert.throws(()=>store.inspectPending('c','pc','other','1','agility'),/requires reconciliation/);
 assert.deepEqual(store.activeEffectSources('c','pc','u','1').map(v=>[v.kind,v.sourceRef]),[['next_trait_roll','one'],['next_trait_roll','two'],['next_trait_roll','control']]);
 const bonus=read('Agility','q'),request={id:'q',actorId:'pc',ownerUserId:'u',controlRevision:'1',termProof:{trait:{name:'Agility'},modifiers:[bonus]}};
 db.exec('BEGIN');store.claim('c',request,'attempt');draw.run('c','q','native_draw','attempt');db.exec('COMMIT');
 store=createTraitConsumableBonuses(db);assert.deepEqual(store.activeEffectSources('c','pc','u','1').map(v=>v.sourceRef),['control']);assert.deepEqual(read('Agility','q'),bonus);assert.equal(read('Agility','new'),null);assert.equal(read('Finesse','new').amount,1);
 dose('Stride Potion','agility','three');assert.deepEqual(read('Agility','q'),bonus);assert.equal(read('Agility','new').amount,1);
});
