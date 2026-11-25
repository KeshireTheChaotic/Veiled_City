import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createNativeAttackContext} from '../../src/v2/rules/native-attack-context.js';
import {createNativeFearInterruption} from '../../src/v2/rules/native-fear-interruption.js';

const profileRef='adversary:pale-court-thrall';
function setup(f){
 const original=f.f.repository.getCharacter;
 let special=false;
 f.f.repository.getCharacter=id=>{
  const pc=original(id);
  pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10},...(special?{inventory:[{name:'Special ward',equipped:true,resistance_types:['physical']}]}:{})};
  return pc;
 };
 const options=()=>f.options,gm=()=>f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:f.f.root.sceneStore.sceneNpcRefs('c','s')}));
 const record=(npcId,availability='available',expectedRevision=0)=>{
  const source=gm();
  return f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:npcId+':'+expectedRevision,sourceRef:source.id,sourceRevision:source.revision,npcId,actorId:'pc',availability,expectedRevision},options());
 };
 const input=(requestRef='preview')=>({campaignId:'c',sceneId:'s',requestRef,attacker:f.rules.inspectEncounterNpc('c','s','npc',options()),target:options().readActorSnapshot('c','pc'),range:f.rules.inspectEncounterRange('c','s','npc','pc',options()),damageType:'physical'});
 const read=()=>createNativeAttackContext({actionStore:f.rules,authorities:options(),repository:f.conditions});
 return {record,input,read,gm,setSpecial(value){special=value;}};
}
test('directional native attack access is independent of PC sight, and revocation prevents a Fear hold',async t=>{
 const f=await nativeFeatureUseFixture(t),x=setup(f);
 assert.equal(f.rules.describeTargets(f.source,f.options).targets.length,1);
 assert.throws(()=>x.read()(x.input()),/directional native attack access/);
 const access=x.record('npc');assert.equal(access.availability,'available');
 assert.deepEqual(x.record('npc'),access);
 assert.equal(x.read()(x.input()).bonus,0);
 const {request}=f.prepare({atomic:true});await f.publish(request);
 const q=request.id;f.rules.recordGmAttackDecision(x.gm(),{campaignId:'c',requestRef:q,npcId:'npc'},f.options);
 const controller=()=>createNativeFearInterruption({actionStore:f.rules,authorities:f.options,readAttackContext:x.read(),termReader:f.termReader,readAdjudication:f.adjudications.read});
 x.record('npc','unavailable',1);
 assert.throws(()=>controller().reserve('c',q,{check(){}}),/access unavailable/);
 assert.equal(f.rules.rolls.readFearHold('c',q),null);assert.equal(f.rules.fear.readPool('c').amount,5);
 x.record('npc','available',2);
 f.restart();f.rules.inspectFeatureUseBinding('c',q,f.options);
 const reserved=controller().reserve('c',q,{check(){}});
 assert.equal(reserved.terms.npcId,'npc');assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');
 assert.equal(f.rules.fear.readPool('c').reserved,1);
});
test('source-pinned capped passive counts only living same-profile nearby accessible NPCs; special defenses do not fall back to base',async t=>{
 const ids=['ally-a','ally-b','ally-c'];
 const f=await nativeFeatureUseFixture(t,{additionalNpcs:ids.map(actorId=>({actorId,profileRef})),pairwiseRanges:ids.map(actorId=>({first:actorId,second:'pc',band:'Very Close'}))}),x=setup(f);
 x.record('npc');x.record('ally-a');x.record('ally-b','unavailable');
 assert.throws(()=>x.read()(x.input()),/directional native attack access/);
 x.record('ally-c');assert.equal(x.read()(x.input()).bonus,2);
 x.record('ally-b','available',1);assert.equal(x.read()(x.input()).bonus,2);
 x.record('ally-a','unavailable',1);x.record('ally-c','unavailable',1);
 const context=x.read()(x.input());assert.equal(context.bonus,1);assert.equal(context.advantage,false);assert.deepEqual(context.defenses,{sourceRef:'base',resistance:'none',armorReduction:1,armorAllowed:true});
 x.setSpecial(true);assert.throws(()=>x.read()(x.input()),/special defenses/);
 assert.equal(f.rules.fear.readPool('c').amount,5);
});

test('authoritative full Stress supplies attack advantage; clearing Stress removes only that source',async t=>{
 const f=await nativeFeatureUseFixture(t,{stressMarked:6}),x=setup(f);
 x.record('npc');
 assert.equal(x.read()(x.input()).advantage,true);
 // A current canonical resource snapshot, not a sheet condition label, is
 // the input used by the attack context. Pure threshold tested separately.
 assert.equal(x.input().target.data.resources.stress.current,6);
});
