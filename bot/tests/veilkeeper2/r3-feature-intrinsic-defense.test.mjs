import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
import {createLegacySpellcastConditionModifiers} from '../../src/v2/rules/spellcast-condition-modifiers.js';
function compiler(f,overrides={}){return createFeaturePreparation({actionStore:f.rules,modifiers:createLegacySpellcastConditionModifiers({repository:f.conditions,catalog:f.catalog,adjudications:f.adjudications,sourceAuthority:f.options.sourceAuthority,readActorSnapshot:f.options.readActorSnapshot}),...f.options,...overrides});}
function parameters(f){return {...f.locator,target_ref:f.rules.describeTargets(f.source,f.options).targets[0].target_ref};}
function remainingHp(f,value){
 // Simulates a separately committed native resource change; does not qualify
 // the unfinished damage controller or authorize a generic state-patch tool.
 const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'));
 try{const row=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign='c' AND json_extract(data,'$.kind')='native_npc_resources' AND json_extract(data,'$.actorId')='npc'").get(),data=JSON.parse(row.data);data.hp.current=value;data.revision++;db.prepare("UPDATE vk3_action_events SET data=? WHERE campaign='c' AND source=?").run(JSON.stringify(data),row.source);}finally{db.close();}
}
test('native feature preparation publishes Stack Formation Difficulty and holds changed delivered terms before dice',async t=>{
 const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:ritual-enforcement-team'}),p=parameters(f),c=compiler(f),before=readFileSync(join(f.f.directory,'actions.sqlite')),preview=c.preview(f.source,'pc',p);
 assert.equal(preview.adjudication.difficulty,15);assert.deepEqual(readFileSync(join(f.f.directory,'actions.sqlite')),before);
 const prepared=c.prepare(f.source,'pc',p),request=f.rules.rolls.readRequest('c',prepared.requestRef);
 assert.equal(request.difficulty,15);assert.equal(f.rules.readFeatureUseBinding('c',request.id).intrinsicDefense.bonus,1);
 await f.publish(request);assert.match(f.f.sent.at(-1).content,/Difficulty 15/);
 remainingHp(f,3);assert.throws(()=>f.rules.inspectFeatureUseBinding('c',request.id,f.options));
 let draws=0;assert.throws(()=>f.rules.rolls.generateOwnerRoll('c',request.id,{interactionId:'changed-hp',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){draws++;return 8;}}));assert.equal(draws,0);assert.equal(f.rules.rolls.readDiceAttempt('c',request.id),null);
 assert.equal(f.rules.readFeatureUseClaim('c',request.id),null);assert.equal(f.rules.rolls.readResultForRequest('c',request.id),null);assert.equal(f.rules.readHope('c','pc').hope,3);
 f.restart();assert.throws(()=>f.rules.inspectFeatureUseBinding('c',request.id,f.options));
 const next=compiler(f).preview(f.source,'pc',p);assert.equal(next.adjudication.difficulty,14);assert.notEqual(next.adjudication.id,preview.adjudication.id);
 const replacement=compiler(f).prepare(f.source,'pc',p);assert.notEqual(replacement.requestRef,request.id);assert.equal(f.rules.rolls.readRequest('c',request.id).difficulty,15);
});
test('campaign passive proof binds zero bonuses and revision, requiring new terms after Exposure changes',async t=>{
 let campaign={campaignId:'c',revision:'v1',veilExposure:3};
 const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:veil-engine-custodian',readCampaignSnapshot:()=>({...campaign})}),c=compiler(f),p=parameters(f),first=c.preview(f.source,'pc',p),prepared=c.prepare(f.source,'pc',p),request=f.rules.rolls.readRequest('c',prepared.requestRef);
 assert.equal(first.adjudication.difficulty,21);assert.equal(f.rules.readFeatureUseBinding('c',request.id).intrinsicDefense.bonus,0);
 await f.publish(request);campaign={campaignId:'c',revision:'same-band-v2',veilExposure:4};
 assert.throws(()=>f.rules.inspectFeatureUseBinding('c',request.id,f.options));const sameBand=c.preview(f.source,'pc',p);assert.equal(sameBand.adjudication.difficulty,21);assert.notEqual(sameBand.adjudication.id,first.adjudication.id);
 campaign={campaignId:'c',revision:'v3',veilExposure:5};
 assert.throws(()=>f.rules.inspectFeatureUseBinding('c',request.id,f.options));assert.equal(f.rules.rolls.readResultForRequest('c',request.id),null);
 const second=c.preview(f.source,'pc',p);assert.equal(second.adjudication.difficulty,20);assert.notEqual(second.adjudication.id,first.adjudication.id);
 assert.equal(f.rules.rolls.readRequest('c',request.id).difficulty,21);
 campaign={campaignId:'other',revision:'v3',veilExposure:0};assert.throws(()=>c.prepare(f.source,'pc',p));
});
test('passive source race during adjudication persistence leaves no executable request or use claim',async t=>{
 let campaign={campaignId:'c',revision:'v1',veilExposure:0};
 const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:veil-anchor-sentinel',readCampaignSnapshot:()=>({...campaign})}),p=parameters(f),base=compiler(f),preview=base.preview(f.source,'pc',p),save=f.adjudications.save;
 const racing=compiler(f,{adjudications:{...f.adjudications,save(...args){const r=save(...args);campaign={campaignId:'c',revision:'v2',veilExposure:3};return r;}}});
 assert.throws(()=>racing.prepare(f.source,'pc',p));assert.equal(f.adjudications.read('c',preview.adjudication.id).difficulty,preview.adjudication.difficulty);
 const request=f.options.preparation.previewRequest(f.source,'pc',{adjudication_ref:preview.adjudication.id});
 assert.equal(f.rules.read('c',request.id),null);assert.equal(f.rules.rolls.readRequest('c',request.id),null);assert.equal(f.rules.readFeatureUseBinding('c',request.id),null);
});
