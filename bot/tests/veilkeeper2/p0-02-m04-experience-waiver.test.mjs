import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {pendingExperienceWaivers,verifyExperiencePayment} from '../../src/v2/rules/equipment-trigger-history.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

// SRD pp.49,83: one dose waives one utilization, even when multiple
// experiences or multiple doses are available. Native receipt history is
// authoritative, not the character's Hope balance or the number of rolls.
test('Experience waiver sources are owner-bound, individually consumed and tamper-checked',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const insert=v=>db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(v.campaignId,v.id,JSON.stringify(v));
 const dose=(id,ownerUserId='u')=>{
  const r={id,campaignId:'c',actorId:'pc',ownerUserId,kind:'native_equipment_use',effectsCommitted:true,input:{actorId:'pc',useItemId:id},fieldUse:{name:'Mnemonic Potion',itemId:id,until:'experience_waiver',experienceWaiver:1}};
  insert(r);return {ref:id,hash:hash(r)};
 };
 const first=dose('one'),second=dose('two'),foreign=dose('foreign','other');
 const read=()=>pendingExperienceWaivers(db,'c','pc','u');
 assert.deepEqual(read(),[first,second]);
 assert.deepEqual(pendingExperienceWaivers(db,'c','pc','other'),[foreign]);
 const hope={campaignId:'c',actorId:'pc',ownerUserId:'u',cap:6,hope:0,revision:1};
 const spend=(id,waiver)=>({id,campaignId:'c',actorId:'pc',ownerUserId:'u',kind:'native_owner_action_experience',hopeSpent:0,waiver,approval:{hopeCost:0,waiver},beforeHope:hope,afterHope:hope,effectsCommitted:true});
 const one=spend('first-use',first);insert(one);
 assert.equal(verifyExperiencePayment(db,'c',one),true);
 assert.deepEqual(read(),[second]);
 const two=spend('second-use',second);insert(two);
 assert.equal(verifyExperiencePayment(db,'c',two),true);assert.deepEqual(read(),[]);
 assert.equal(verifyExperiencePayment(db,'c',{...two,afterHope:{...hope,hope:1}}),false);
 insert(spend('reused',first));
 assert.throws(read,/Exact committed Experience waiver required/);
});
