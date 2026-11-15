import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fixedNativeRng,runR3Case,r3Coverage} from '../../tooling/veilkeeper2/r3-qualification.mjs';
import {gmD20Roll} from '../../src/v2/rules/dice.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
const sourceRefs=['bot/src/v2/rules/dice.js'];

test('fixed RNG harness exercises actual native GM dice without minting action or effect authority',async()=>{
 let closed=false;const rng=fixedNativeRng([12]);
 const result=await runR3Case({id:'native-d20',family:'rolls',mode:'fixed_rng',sourceRefs,expected:{family:'gm_d20',kind:'attack',faces:[12],selected:12,modifier:2,total:14,difficulty:14,success:true,critical:'none'},expectedDraws:1},()=>({invoke:()=>gmD20Roll({kind:'attack',modifier:2,difficulty:14},rng.draw),snapshot:()=>({}),drawCount:rng.count,close(){closed=true;}}));
 assert.equal(result.qualification,'native_fixture_only');assert.equal(closed,true);assert.throws(()=>rng.draw(20),/exhausted/);const invalid=fixedNativeRng([21]);assert.throws(()=>invalid.draw(20));assert.equal(invalid.count(),0);
 assert.equal(r3Coverage([result]).phaseClosed,false);assert.ok(r3Coverage([]).families.every(row=>!row.parityQualified&&row.missing.length>0));
});

test('harness fault checks detect preview mutation and doubled initial concurrent effects with controlled drivers',async()=>{
 let balance=3,closed=0;const make=()=>({invoke:async()=>{balance--;return {receipt:'same'};},snapshot:()=>({balance}),drawCount:()=>0,close(){closed++;}});
 await assert.rejects(()=>runR3Case({id:'bad-preview',family:'costs',mode:'preview',sourceRefs,expected:{receipt:'same'}},make),/Preview changed/);
 balance=3;await assert.rejects(()=>runR3Case({id:'bad-concurrency',family:'costs',mode:'concurrent_replay',sourceRefs,expected:{receipt:'same'},expectedState:{balance:2},expectedDraws:0},make));assert.equal(closed,2);
});

test('actual older native store migration refusal preserves exact populated bytes through the harness',async t=>{
 const f=await nativeCostFixture(t),file=join(f.directory,'actions.sqlite'),before=readFileSync(file);
 const result=await runR3Case({id:'old-native-store',family:'adoption',mode:'adoption_reject',sourceRefs:['bot/src/v2/rules/action-store.js'],expectedError:'Existing action store requires explicit rules-store migration before DDL'},()=>({invoke(){const store=openActionStore(file,{rulesEnabled:true});store.close();},snapshot:()=>readFileSync(file),drawCount:()=>0,close(){}}));
 assert.equal(result.status,'passed');assert.deepEqual(readFileSync(file),before);assert.ok(r3Coverage([result]).families.find(row=>row.id==='adoption').missing.includes('adopt_rollback'));
});

test('actual native root restart preserves the scaffold and current Hope without extra draws',async t=>{
 const f=await nativeCostFixture(t,{initialCost:false});let draws=0;const nativeRng=f.rootOptions.rng;f.rootOptions.rng=(...args)=>{draws++;return nativeRng(...args);};
 const result=await runR3Case({id:'root-restart',family:'adoption',mode:'restart',sourceRefs:['bot/src/v2/native-root.js'],expected:{hope:3,families:20}},()=>({invoke:()=>({hope:f.root.actionStore.readHope('c','pc').hope,families:f.root.r3.readiness().families.length}),snapshot:()=>f.root.actionStore.readHope('c','pc'),drawCount:()=>draws,restart:()=>f.restart(),close(){}}));
 assert.equal(result.status,'passed');
});
