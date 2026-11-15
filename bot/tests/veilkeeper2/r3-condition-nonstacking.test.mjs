import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
async function finish(f,source,prepared,faces){
 const request=f.rules.rolls.readRequest('c',prepared.requestRef);await f.publish(request,source);let draws=0;
 const roll=f.rules.rolls.generateOwnerRoll('c',request.id,{interactionId:'cast-'+source.actors[0],ownerUserId:source.principal,bindingHash:'a'.repeat(64)},{check(){},rng(){return faces[draws++];}});
 f.lifecycle.ownerRolled(source,request.id,roll.id);
 f.rules.commitActionRoll({campaignId:'c',requestRef:request.id,rollRef:roll.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}});
 const result=f.rules.commitFeatureCondition(source,{campaignId:'c',requestRef:request.id,rollRef:roll.id,expectedActionRevision:5},f.options);return {result,request,roll,draws};
}
test('two independently owned private-source casts produce one Vulnerable condition without refreshing its original duration',async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6},gm_private:'PC2_PRIVATE_CANARY'}};
 const f=await nativeFeatureUseFixture(t,{extraPc,pairwiseRanges:[{first:'pc2',second:'npc',band:'Close'}]}),compiler=()=>createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,...f.options});
 const one=compiler().prepare(f.source,'pc',{...f.locator,target_ref:f.rules.describeTargets(f.source,f.options).targets[0].target_ref}),first=await finish(f,f.source,one,[12,1]),before=f.rules.readNativeNpcConditionWindow('c','npc');
 const secondOwner=await f.observeExtraPc();assert.equal(secondOwner.source.principal,'u2');assert.deepEqual(secondOwner.source.recipients,['u2']);assert.equal(JSON.stringify(secondOwner.packet).includes('cost-hook-canary'),false);
 const two=compiler().prepare(secondOwner.source,'pc2',{...f.locator,target_ref:secondOwner.contact.targetRef}),second=await finish(f,secondOwner.source,two,[12,1,6]);
 assert.equal(first.draws,2);assert.equal(second.draws,3);assert.equal(second.request.advantage,1);assert.equal(second.result.alreadyPresent,true);assert.equal(second.result.condition,null);assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),before);assert.equal(before.conditions[0].casterActorId,'pc');
 assert.equal(f.rules.readHope('c','pc').hope,4);assert.equal(f.rules.readHope('c','pc2').hope,4);
});
