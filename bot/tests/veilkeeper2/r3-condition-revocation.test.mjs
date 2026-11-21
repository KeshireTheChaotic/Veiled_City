import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeConditionFixture,incomingAgainstCaster} from './helpers/native-condition-fixture.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

test('actual owner message revision after condition writes rolls back only the new consequence and preserves committed dice and resources',async t=>{
 const {f,r,roll,input}=await nativeConditionFixture(t,{apply:false}),scene=f.f.root.sceneStore,event=f.options.sourceAuthority.eventForReference(f.source.id),message=scene.readers.readMessage('c',event.messageId),before={action:f.rules.read('c',r.request.id),resources:f.rules.readPcLife('c','pc'),roll:f.rules.rolls.readResultForRequest('c',r.request.id),attempt:f.rules.rolls.readDiceAttempt('c',r.request.id),usage:f.rules.readFeatureUseClaim('c',r.request.id)};let edited=false;
 const check=()=>{
  if(edited||!f.rules.readFeatureConditionConsequence('c',r.request.id))return;
  const data=Object.fromEntries(['id','campaignId','channelId','userId','deleted','text','origin'].filter(key=>Object.hasOwn(message,key)).map(key=>[key,message[key]]));data.text+=' I withdraw that statement.';
  const owner=scene.readers.readActor('c',event.actorId),channel=scene.readers.readChannel('c',message.channelId);
  scene.commitSnapshot({campaignId:'c',principal:event.userId,sourceRef:'observed-edit:'+event.messageId,records:[{kind:'message',expectedRevision:Number(message.revision),data}]},{check(){assert.deepEqual(scene.readers.readActor('c',event.actorId),owner);assert.deepEqual(scene.readers.readChannel('c',message.channelId),channel);}});edited=true;
 };
 assert.throws(()=>f.rules.commitFeatureCondition(f.source,input,{...f.options,check}));assert.equal(edited,true);assert.equal(f.options.sourceAuthority.revalidate(f.source),false);
 assert.equal(f.rules.readFeatureConditionConsequence('c',r.request.id),null);assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,0);assert.deepEqual(f.rules.read('c',r.request.id),before.action);assert.deepEqual(f.rules.readPcLife('c','pc'),before.resources);assert.deepEqual(f.rules.rolls.readResultForRequest('c',r.request.id),before.roll);assert.equal(before.roll.id,roll.id);assert.deepEqual(f.rules.rolls.readDiceAttempt('c',r.request.id),before.attempt);assert.equal(before.attempt.status,'recorded');assert.deepEqual(f.rules.readFeatureUseClaim('c',r.request.id),before.usage);
});

test('native attack success against a verified non-ally preserves the condition; contradictory native snapshots hold before entropy',async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const {f}=await nativeConditionFixture(t,{fixtureOptions:{extraPc,pairwiseRanges:[{first:'pc2',second:'npc',band:'Close'}]}});await f.observeExtraPc();
 const caster=await f.authoredSource('pc','PC2 is not my ally.'),other=await f.authoredSource('pc2','PC is not my ally.'),before=f.rules.readNativeNpcConditionWindow('c','npc');
 const negative=(campaignId,sceneId,actorId)=>{
  assert.equal(f.options.sourceAuthority.revalidate(caster),true);assert.equal(f.options.sourceAuthority.revalidate(other),true);
  return {campaignId,sceneId,actorId,complete:true,revision:hash([caster,other]),sourceRef:caster.id,sourceRevision:caster.revision,actorRefs:[],evidenceRefs:[caster.id,other.id]};
 };
 const incoming=incomingAgainstCaster(f,'non-ally',{source:other});let draws=0;const result=incoming.roll(sides=>{draws++;return sides===20?20:4;},negative);assert.equal(result.roll.success,true);assert.equal(draws,2);assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),before);assert.equal(f.rules.readPcDefenses('c','pc2').hp.current,0);
 const contradictory=incomingAgainstCaster(f,'contradictory-context',{source:other});let reads=0,attempted=0;
 assert.throws(()=>contradictory.roll(()=>{attempted++;return 20;},(...args)=>({...negative(...args),revision:'snapshot-'+(++reads),actorRefs:reads%2?['pc2']:[]})),/ally source changed/);
 assert.equal(attempted,0);assert.equal(f.rules.fear.read('c','contradictory-context').incoming.drawAttempt,undefined);assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),before);

 // A native reader can lose its evidence after drawing. Roll back the attack
 // and its effects while retaining the consumed entropy claim for recovery.
 const revoked=incomingAgainstCaster(f,'revoked-context',{source:other});
 let changed=false,revokedDraws=0;
 const changing=(...args)=>({...negative(...args),revision:changed?'revoked':'confirmed',actorRefs:changed?[]:['pc2']});
 assert.throws(()=>revoked.roll(sides=>{changed=true;revokedDraws++;return sides===20?20:4;},changing),/ally source changed during incoming execution/);
 const held=f.rules.fear.read('c','revoked-context');
 assert.equal(revokedDraws,2);
 assert.equal(held.incoming.result,undefined);
 assert.equal(held.incoming.drawAttempt.status,'held');
 assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),before);
 assert.equal(f.rules.readPcDefenses('c','pc2').hp.current,0);
 assert.equal(f.rules.fear.initialize('c',result.fear.after,{check:revoked.check}),result.fear.after);
 assert.throws(()=>revoked.roll(()=>{revokedDraws++;return 20;},changing),/no reroll/);
 assert.equal(revokedDraws,2);
 // These are controlled native-reader contexts rooted in actual transport
 // declarations. Semantic canonical/imported relationship reconciliation is
 // still a production adapter gate, not inferred by this test or the engine.
});
