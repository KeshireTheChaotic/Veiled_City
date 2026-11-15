import test from 'node:test';
import assert from 'node:assert/strict';
import {fileHash} from './helpers/group-feature-history-fixture.mjs';
import {conditionFixture as fixture} from './helpers/condition-history-fixture.mjs';
import {createHistoricalConditionReader} from '../../src/v2/rules/condition-history.js';
test('native NPC condition discovery validates original ancestry, preserves inactive history and never writes',t=>{
 for(const npcCleared of [false,true]){const f=fixture(t,{area:true,conditionName:'Restrained',stress:0,npcFailure:true,npcCleared}),history=createHistoricalConditionReader(f.repo),row=f.repo.getCityRecord('g','native_mixed_condition',f.npcConditionRef),before=fileHash(f.file),w=history.inspectNpcConditionWindow('g',row.actor_key);
  assert.equal(w.complete,true);assert.equal(w.family,'native_mixed_condition');assert.deepEqual(w.refs,[f.npcConditionRef]);assert.equal(w.conditions[0].status,npcCleared?'cleared':'active');assert.equal(fileHash(f.file),before);
  assert.deepEqual(history.inspectNpcConditionWindow('other',row.actor_key).refs,[]);
 }
});
test('misindexed or unproven native NPC conditions hold instead of becoming an empty/healthy window',t=>{
 const f=fixture(t,{area:true,conditionName:'Restrained',stress:0,npcFailure:true}),row=f.repo.getCityRecord('g','native_mixed_condition',f.npcConditionRef),history=createHistoricalConditionReader(f.repo);
 f.db.prepare("UPDATE city_records SET actor_key='wrong' WHERE kind='native_mixed_condition' AND record_key=?").run(f.npcConditionRef);assert.throws(()=>history.inspectNpcConditionWindow('g',row.actor_key),/addressing/);
 f.db.prepare("UPDATE city_records SET actor_key=?,status='cleared' WHERE kind='native_mixed_condition' AND record_key=?").run(row.actor_key,f.npcConditionRef);assert.throws(()=>history.inspectNpcConditionWindow('g',row.actor_key));
});
