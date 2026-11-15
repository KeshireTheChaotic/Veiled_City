import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeConditionFixture,incomingAgainstCaster} from './helpers/native-condition-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('an attack against another PC needs source-qualified ally context before any dice; observed owner declarations supply the controlled test context',async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const {f}=await nativeConditionFixture(t,{fixtureOptions:{extraPc,pairwiseRanges:[{first:'pc2',second:'npc',band:'Close'}]}});await f.observeExtraPc();
 const caster=await f.authoredSource('pc','PC2 is my only ally.'),ally=await f.authoredSource('pc2','PC is my only ally.'),incoming=incomingAgainstCaster(f,'ally-attack',{source:ally});let draws=0;
 const rng=sides=>{draws++;return sides===20?20:4;};assert.throws(()=>incoming.roll(rng),/ally context/);assert.equal(draws,0);assert.equal(f.rules.fear.read('c','ally-attack').incoming.drawAttempt,undefined);
 const readAlliedActors=(campaign,scene,actor)=>{
  // Test-only closed fixture facts from actual owner-scoped transport records.
  // This does not qualify the production canonical/imported relationship index.
  assert.equal(f.options.sourceAuthority.revalidate(caster),true);assert.equal(f.options.sourceAuthority.revalidate(ally),true);assert.equal(f.options.sourceAuthority.inspectControl(caster).actorId,'pc');assert.equal(f.options.sourceAuthority.inspectControl(ally).actorId,'pc2');assert.equal(caster.text,'PC2 is my only ally.');assert.equal(ally.text,'PC is my only ally.');
  return {campaignId:campaign,sceneId:scene,actorId:actor,complete:true,revision:hash([caster,ally]),sourceRef:caster.id,sourceRevision:caster.revision,actorRefs:['pc2'],evidenceRefs:[caster.id,ally.id]};
 };
 assert.throws(()=>incoming.roll(rng,(...args)=>({...readAlliedActors(...args),campaignId:'foreign'})),/source-qualified/);assert.equal(draws,0);
 const result=incoming.roll(rng,readAlliedActors);assert.equal(result.roll.success,true);assert.equal(draws,2);assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions[0].status,'cleared');assert.equal(f.rules.readPcDefenses('c','pc2').hp.current,0);
});
