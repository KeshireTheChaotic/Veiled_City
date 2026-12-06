import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {nativeConditionFixture} from './helpers/native-condition-fixture.mjs';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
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
test('NC6 NPC attack context checks the current PC and NPC condition windows independently',async t=>{
 const f=await nativeFeatureUseFixture(t,{currentConditions:true}),x=setup(f);
 x.record('npc');const input=x.input(),before=x.read()(input),fear=f.rules.fear.readPool('c'),life=f.rules.readPcLife('c','pc');
 assert.equal(before.complete,true);
 for(const method of ['readNativePcReactionConditionWindow','readNativeNpcConditionWindow']){
  let reads=0;const actual=f.rules[method];
  const store={...f.rules,[method]:(...args)=>{const row=actual(...args);return ++reads===2?{...row,probeRevision:'different-window'}:row;}};
  const read=createNativeAttackContext({actionStore:store,authorities:f.options,repository:f.conditions});
  assert.throws(()=>read(input),/Exact current native condition window proof/);
 }
 assert.deepEqual(f.rules.fear.readPool('c'),fear);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(x.read()(input),before);
 f.restart();assert.deepEqual(x.read()(x.input()),before);
});
