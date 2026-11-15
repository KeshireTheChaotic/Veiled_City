import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
import {createLegacySpellcastConditionModifiers} from '../../src/v2/rules/spellcast-condition-modifiers.js';
for(const row of [
 {profile:'ritual-enforcement-team',faces:[8,4],total:14,difficulty:15,success:false},
 {profile:'veil-anchor-sentinel',exposure:0,faces:[9,7],total:18,difficulty:19,success:false},
 {profile:'veil-engine-custodian',exposure:0,faces:[11,9],total:22,difficulty:23,success:false},
 {profile:'veil-engine-custodian',exposure:5,faces:[10,8],total:20,difficulty:20,success:true}
])test(`native owner dice apply ${row.profile} passive at Exposure ${row.exposure??'not applicable'}`,async t=>{
 const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:'+row.profile,readCampaignSnapshot:()=>({campaignId:'c',revision:'v1',veilExposure:row.exposure})});
 const compiler=createFeaturePreparation({actionStore:f.rules,modifiers:createLegacySpellcastConditionModifiers({repository:f.conditions,catalog:f.catalog,adjudications:f.adjudications,sourceAuthority:f.options.sourceAuthority,readActorSnapshot:f.options.readActorSnapshot}),...f.options});
 const prepared=compiler.prepare(f.source,'pc',{...f.locator,target_ref:f.rules.describeTargets(f.source,f.options).targets[0].target_ref}),request=f.rules.rolls.readRequest('c',prepared.requestRef);
 assert.equal(request.difficulty,row.difficulty);await f.publish(request);let draws=0;
 const roll=f.rules.rolls.generateOwnerRoll('c',request.id,{interactionId:'fixed-outcome',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){return row.faces[draws++];}}),result=f.ownerInspector.inspect(f.source,{requestRef:request.id,rollRef:roll.id});
 assert.equal(draws,2);assert.equal(result.total,row.total);assert.equal(result.difficulty,row.difficulty);assert.equal(result.success,row.success);assert.equal(result.effectsCommitted,false);
 assert.equal(f.rules.readFeatureUseClaim('c',request.id).status,'claimed_with_entropy');assert.equal(f.rules.inspectEncounterNpc('c','s','npc',f.options).hp.current,f.catalog.findAdversary('adversary:'+row.profile).template.hp);
});
