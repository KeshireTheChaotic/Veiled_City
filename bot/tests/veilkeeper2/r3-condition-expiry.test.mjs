import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeConditionFixture,incomingAgainstCaster} from './helpers/native-condition-fixture.mjs';
test('an actual successful native attack against the caster clears Jinx without choosing Armor or marking PC HP',async t=>{
 const {f,commit}=await nativeConditionFixture(t),before=f.rules.readNativeNpcConditionWindow('c','npc'),incoming=incomingAgainstCaster(f);let draws=0;
 const result=incoming.roll(sides=>{draws++;return sides===20?20:4;});assert.equal(result.roll.success,true);assert.equal(result.hpEffectsCommitted,false);assert.equal(draws,2);
 const after=f.rules.readNativeNpcConditionWindow('c','npc');assert.equal(after.conditions[0].status,'cleared');assert.equal(after.conditions[0].id,before.conditions[0].id);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);assert.equal(f.rules.readHope('c','pc').hope,4);
 assert.deepEqual(incoming.roll(()=>{throw new Error('No replay RNG');}),result);commit();assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),after);f.restart();assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),after);
});
test('a native miss and failed native RNG cannot clear Jinx; failure retains the entropy hold across restart',async t=>{
 const {f}=await nativeConditionFixture(t),before=f.rules.readNativeNpcConditionWindow('c','npc'),miss=incomingAgainstCaster(f,'miss'),result=miss.roll(()=>1);
 assert.equal(result.roll.success,false);assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),before);
 const failed=incomingAgainstCaster(f,'failed');let draws=0;assert.throws(()=>failed.roll(()=>{draws++;return 21;}));assert.equal(draws,1);assert.equal(f.rules.fear.read('c','failed').incoming.drawAttempt.status,'held');assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),before);
 f.restart();assert.throws(()=>f.rules.fear.rollIncoming('c','failed',{check(){},readCandidate:failed.readCandidate,readDefense:failed.readDefense,rng(){draws++;return 20;}}),/no reroll/);assert.equal(draws,1);assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),before);
});
test('an attack claimed before a later condition cannot clear it, including result replay',async t=>{
 const {f,commit}=await nativeConditionFixture(t,{apply:false}),incoming=incomingAgainstCaster(f,'older-attack');let added=false;
 const result=incoming.roll(sides=>{if(!added){commit();added=true;}return sides===20?20:4;});assert.equal(result.roll.success,true);assert.equal(f.rules.fear.read('c','older-attack').incoming.drawAttempt.conditionContext,undefined);
 const after=f.rules.readNativeNpcConditionWindow('c','npc');assert.equal(after.conditions[0].status,'active');assert.deepEqual(incoming.roll(()=>{throw new Error('Old result replayed RNG');}),result);assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),after);
});
