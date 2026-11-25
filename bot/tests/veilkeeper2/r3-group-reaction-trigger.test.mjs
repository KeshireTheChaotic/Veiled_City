import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {LANES} from '../../src/v2/rules/group-feature-rules.js';
async function fixture(t,faces=[1,2]){
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc,additionalNpcs:[{actorId:'saint',profileRef:'adversary:traffic-saint'}],pairwiseRanges:[{first:'pc',second:'saint',band:'Close'},{first:'pc2',second:'saint',band:'Far'},{first:'pc2',second:'npc',band:'Close'}]});
 const r=f.prepare({atomic:true});await f.publish(r.request);let draws=0;
 const roll=f.rules.rolls.generateOwnerRoll('c',r.request.id,{interactionId:'trigger-cast',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){return faces[draws++];}});
 f.lifecycle.ownerRolled(f.source,r.request.id,roll.id);
 const opts=()=>f.options;
 f.rules.commitActionRoll({campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}});
 const intrinsic=f.rules.commitFeatureCondition(f.source,{campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:5},f.options);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['saint']}));
 for(const actorId of ['pc','pc2'])f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'access-'+actorId,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',actorId,availability:'available',expectedRevision:0},f.options);
 const plan={campaignId:'c',id:'reaction',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',feature:LANES,targetActorIds:['pc','pc2']};
 f.rules.prepareGroupReactionPlan(plan,f.options);
 const input={campaignId:'c',planRef:plan.id,requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:intrinsic.actionAfter.revision};
 return {f,opts,plan,input,roll,draws,file:join(f.f.directory,'actions.sqlite')};
}
test('actual unresolved owner roll binds one exact two-owner reaction trigger without another cost or die',async t=>{
 const {f,input,opts,draws}=await fixture(t),pool=f.rules.fear.readPool('c'),before=f.rules.readPcLife('c','pc2'),r=f.rules.bindGroupReactionTrigger(input,opts());
 assert.equal(draws,2);assert.equal(r.status,'awaiting_activation');assert.equal(r.actionAfter.status,'awaiting_consequence');assert.deepEqual(r.actionAfter,r.actionBefore);assert.equal(r.effectsCommitted,false);assert.equal(r.publicationAuthority,false);
 assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.deepEqual(f.rules.readPcLife('c','pc2'),before);assert.deepEqual(f.rules.read('c',input.requestRef),r.actionAfter);
 assert.equal(f.rules.pendingRollMetadata('c','u','s','pc')[0].status,'awaiting_group_reactions');assert.deepEqual(f.rules.pendingRollMetadata('c','u2','s','pc2'),[]);
 assert.deepEqual(f.rules.bindGroupReactionTrigger(input,opts()),r);f.restart();assert.deepEqual(f.rules.readGroupReactionTrigger('c',input.requestRef),r);assert.deepEqual(f.rules.bindGroupReactionTrigger(input,opts()),r);
 const world=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const move={campaignId:'c',requestRef:input.requestRef,rollRef:input.rollRef,expectedActionRevision:input.expectedActionRevision,expectedLifeRevision:f.rules.readPcLife('c','pc').life.revision};
 assert.throws(()=>f.rules.commitGmStressConsequence(world,move,f.options),/group reaction already owns/);
});
test('no forged roll, revision, or second plan can take the same GM move; final revocation rolls back',async t=>{
 const {f,input,plan,file}=await fixture(t),before=readFileSync(file);
 for(const patch of [{rollRef:'fake'},{requestRef:'fake'},{expectedActionRevision:1},{planRef:'fake'},{success:false}])assert.throws(()=>f.rules.bindGroupReactionTrigger({...input,...patch},f.options));
 assert.deepEqual(readFileSync(file),before);
 assert.throws(()=>f.rules.bindGroupReactionTrigger(input,{...f.options,check(){if(f.rules.readGroupReactionTrigger('c',input.requestRef))throw new Error('revoked');}}),/revoked/);assert.deepEqual(readFileSync(file),before);
 const prior=f.rules.bindGroupReactionTrigger(input,f.options);f.rules.prepareGroupReactionPlan({...plan,id:'second'},f.options);
 assert.throws(()=>f.rules.bindGroupReactionTrigger({...input,planRef:'second'},f.options));assert.deepEqual(f.rules.readGroupReactionTrigger('c',input.requestRef),prior);
});
test('a success with Hope does not yield a GM reaction opportunity',async t=>{
 const {f,input,file}=await fixture(t,[12,1]),before=readFileSync(file);
 assert.throws(()=>f.rules.bindGroupReactionTrigger(input,f.options),/unresolved native GM reaction opportunity/);assert.deepEqual(readFileSync(file),before);
});

test('unactivated stale reaction claim can retire without a cost and return the unresolved move to native arbitration',async t=>{
 const {f,input,file}=await fixture(t),claim=f.rules.bindGroupReactionTrigger(input,f.options),pool=f.rules.fear.readPool('c');
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const retire={campaignId:'c',requestRef:input.requestRef,triggerRef:claim.id};
 const before=readFileSync(file);
 assert.throws(()=>f.rules.retireGroupReactionTrigger(gm,{...retire,triggerRef:'fake'},f.options));assert.deepEqual(readFileSync(file),before);
 const retired=f.rules.retireGroupReactionTrigger(gm,retire,f.options);
 assert.equal(retired.status,'retired_before_activation');assert.equal(f.rules.readActiveGroupReactionTrigger('c',input.requestRef),null);assert.deepEqual(f.rules.readGroupReactionTrigger('c',input.requestRef),claim);
 assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.equal(f.rules.pendingRollMetadata('c','u','s','pc')[0].status,'awaiting_consequence');
 assert.throws(()=>f.rules.bindGroupReactionTrigger(input,f.options));f.restart();assert.deepEqual(f.rules.readGroupReactionRetirement('c',input.requestRef),retired);assert.deepEqual(f.rules.retireGroupReactionTrigger(gm,retire,f.options),retired);
 const move={campaignId:'c',requestRef:input.requestRef,rollRef:input.rollRef,expectedActionRevision:input.expectedActionRevision,expectedLifeRevision:f.rules.readPcLife('c','pc').life.revision};
 const done=f.rules.commitGmStressConsequence(gm,move,f.options);assert.equal(done.stressMarked,1);assert.equal(done.actionAfter.status,'resolved');assert.deepEqual(f.rules.retireGroupReactionTrigger(gm,retire,f.options),retired);
});
