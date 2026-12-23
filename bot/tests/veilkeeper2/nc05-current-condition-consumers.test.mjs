import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openNativeCampaignRepository} from '../../src/v2/native-campaign-repository.js';
import {createConditionSourceReader,npcVulnerabilitySources} from '../../src/v2/rules/condition-history.js';
import {verifyConditionWindowPair} from '../../src/v2/rules/condition-window-proof.js';
import {nativeConditionFixture,incomingAgainstCaster} from './helpers/native-condition-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('current native condition source participates in actual Jinx preparation, commit and expiry across restart',async t=>{
 const {f}=await nativeConditionFixture(t,{fixtureOptions:{currentConditions:true}});
 const repo=openNativeCampaignRepository(':memory:',{campaignId:'c'});
 t.after(()=>repo.close());
 repo.initializeCampaign({campaignId:'c',gmRoleId:'gm',veilExposure:0},{check(){}});
 const inspect=()=>{
  const native=f.rules.readNativeNpcConditionWindow('c','npc'),supplement=createConditionSourceReader(repo,f.rules).inspectNpcConditionWindow('c','npc');
  assert.equal(supplement.sourceKind,'current_native_only');
  assert.equal(supplement.nativeWindowHash,hash(native));
  return {native,sources:npcVulnerabilitySources('npc',native,supplement)};
 };
 const before=inspect();assert.equal(before.sources.length,1);assert.equal(before.native.conditions[0].condition,'Vulnerable');
 f.restart();assert.deepEqual(inspect(),before);
 const incoming=incomingAgainstCaster(f);let draws=0;
 incoming.roll(()=>[20,4][draws++]);assert.equal(draws,2);
 const after=inspect();assert.deepEqual(after.sources,[]);assert.notEqual(hash(after.native),hash(before.native));
 f.restart();assert.deepEqual(inspect(),after);
});

test('PC pair rejects altered revision, family and partial proofs',()=>{
 const native={family:'native_pc_reaction_condition',complete:true,conditions:[]}, proof={family:'pc_native_condition',complete:true,sourceKind:'current_native_only',nativeWindowHash:hash(native),refs:[],conditions:[]};
 assert.doesNotThrow(()=>verifyConditionWindowPair(native,proof));
 for(const other of [{...proof,nativeWindowHash:'a'.repeat(64)},{...proof,family:'native_mixed_condition'},{...proof,sourceKind:undefined},{...proof,refs:['x']},{...proof,conditions:[{}]}])assert.throws(()=>verifyConditionWindowPair(native,other),/Exact current native condition window proof/);
});
