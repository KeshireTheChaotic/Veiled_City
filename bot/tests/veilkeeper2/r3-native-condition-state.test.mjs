import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveredReactionConditionFixture} from './helpers/delivered-reaction-condition-fixture.mjs';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
test('delivered current condition evidence is owner-scoped, revision-bound and refreshes after recovery',async t=>{
 const {f,conditionRef}=await deliveredReactionConditionFixture(t),authority=()=>createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const s=await f.authoredSource('pc','I recover my bearings in safety.'),peer=await f.authoredSource('pc2','What happened to my companion?');
 const before=authority().conditionState(s);assert.equal(before.operation,'condition_state');assert.equal(before.effects_committed,false);
 assert.deepEqual(before.conditions,[{condition:'Vulnerable',status:'active',expiry:'until_cleared'}]);assert.doesNotMatch(JSON.stringify(before),/PRIVATE_NPC|saint|pc2|group-reaction-roll:/);
 assert.deepEqual(authority().inspect(s,before.receipt_ref),before);assert.equal(authority().conditionState(peer),null);assert.throws(()=>authority().inspect(peer,before.receipt_ref));
 const option=authority().context(s).operations.find(v=>v.action.kind==='condition.clear_no_roll');assert.equal(option.action.parameters.condition_ref,conditionRef);
 const clear=authority().propose(s,option),after=authority().conditionState(s);assert.equal(clear.effects_committed,true);
 assert.deepEqual(after.conditions,[{condition:'Vulnerable',status:'cleared',expiry:'until_cleared'}]);assert.equal(after.receipt_ref,before.receipt_ref);assert.notEqual(after.receipt_hash,before.receipt_hash);
 assert.equal(authority().context(s).operations.some(v=>v.action.kind==='condition.clear_no_roll'),false);
 f.restart();assert.deepEqual(authority().inspect(s,after.receipt_ref),after);assert.equal(authority().conditionState(peer),null);
 const next=await f.authoredSource('pc','OOC: Am I still Vulnerable?'),current=authority().conditionState(next);assert.deepEqual(current.conditions,after.conditions);assert.notEqual(current.receipt_ref,after.receipt_ref);assert.throws(()=>authority().inspect(next,after.receipt_ref));
});
