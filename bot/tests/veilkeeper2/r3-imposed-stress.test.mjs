import test from 'node:test';
import assert from 'node:assert/strict';
import {imposedStressOutcome,stressVulnerable,pcEffectResource} from '../../src/v2/rules/pc-resources.js';
test('imposed Stress covers ordinary, final, overflow, and final HP transitions',()=>{
 const hp={current:0,max:6},stress={current:4,max:6};
 assert.deepEqual(imposedStressOutcome({stress,hp}),{stress:{current:5,max:6},hp,stressMarked:1,hpMarked:0,stressVulnerable:false,deathChoiceRequired:false});
 const final=imposedStressOutcome({stress:{current:5,max:6},hp});assert.equal(final.stressVulnerable,true);assert.equal(final.hpMarked,0);
 const overflow=imposedStressOutcome({stress:final.stress,hp});assert.equal(overflow.hpMarked,1);assert.equal(overflow.stressMarked,0);assert.deepEqual(overflow.stress,final.stress);
 assert.equal(imposedStressOutcome({stress:final.stress,hp:{current:5,max:6}}).deathChoiceRequired,true);
 assert.equal(stressVulnerable({current:5,max:6}),false);
 assert.throws(()=>pcEffectResource({resources:{stress:final.stress}},'stress',1),/overflow/i);
 assert.throws(()=>imposedStressOutcome({stress:final.stress,hp:{current:6,max:6}}),/available HP/);
 assert.throws(()=>stressVulnerable({current:7,max:6}),/capacity/);
});
