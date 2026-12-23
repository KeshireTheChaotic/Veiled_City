import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openNativeCampaignRepository} from '../../src/v2/native-campaign-repository.js';
import {createConditionSourceReader,npcVulnerabilitySources} from '../../src/v2/rules/condition-history.js';
import {nativeConditionFixture,incomingAgainstCaster} from './helpers/native-condition-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('NC6 current condition proof is bound to the exact committed native window',async t=>{
 const {f}=await nativeConditionFixture(t),repo=openNativeCampaignRepository(':memory:',{campaignId:'c'});
 t.after(()=>repo.close());
 repo.initializeCampaign({campaignId:'c',gmRoleId:'gm',veilExposure:0},{check(){}});
 const reader=()=>createConditionSourceReader(repo,f.rules);
 const capture=()=>({native:f.rules.readNativeNpcConditionWindow('c','npc'),proof:reader().inspectNpcConditionWindow('c','npc')});
 const before=capture();assert.equal(before.proof.nativeWindowHash,hash(before.native));
 assert.equal(npcVulnerabilitySources('npc',before.native,before.proof).length,1);
 assert.throws(()=>reader().inspectNpcConditionWindow('foreign','npc'),/scope/);
 assert.throws(()=>createConditionSourceReader(repo,{}),/authority/);
 const incomplete={readNativePcReactionConditionWindow:f.rules.readNativePcReactionConditionWindow,readNativeNpcConditionWindow:()=>({...before.native,complete:false})};
 assert.throws(()=>createConditionSourceReader(repo,incomplete).inspectNpcConditionWindow('c','npc'),/Complete current native condition/);
 const wrongScope={...incomplete,readNativeNpcConditionWindow:()=>({...before.native,conditions:before.native.conditions.map(v=>({...v,campaignId:'foreign'}))})};
 assert.throws(()=>createConditionSourceReader(repo,wrongScope).inspectNpcConditionWindow('c','npc'),/Complete current native condition/);
 const incoming=incomingAgainstCaster(f);let draws=0;incoming.roll(()=>[20,4][draws++]);assert.equal(draws,2);
 f.restart();const after=capture();assert.equal(after.proof.nativeWindowHash,hash(after.native));assert.notEqual(after.proof.nativeWindowHash,before.proof.nativeWindowHash);
 assert.deepEqual(npcVulnerabilitySources('npc',after.native,after.proof),[]);
 // Both windows and both supplemental proofs originated from real native
 // persisted state. Simulate a consumer accidentally pairing the two epochs.
 const crossed=[];
 for(const [native,proof] of [[before.native,after.proof],[after.native,before.proof]]){
  try{crossed.push({accepted:true,advantage:npcVulnerabilitySources('npc',native,proof).length});}
  catch(error){crossed.push({accepted:false,error:error.message});}
 }
 console.log('NC6_CURRENT_CONDITION_PROOF',JSON.stringify({crossed,draws}));
 assert.ok(crossed.every(v=>!v.accepted),'Current-native supplemental proof must bind the consumed native window');
});
