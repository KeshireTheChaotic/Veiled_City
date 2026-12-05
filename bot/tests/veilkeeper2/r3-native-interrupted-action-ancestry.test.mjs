import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyInterruptedActionReAdjudication} from '../../src/v2/rules/owner-rolled-effect.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function fixture(){
 const before={input:{declaration:'I cross the unstable walkway.',difficulty:14,stakes:'Success crosses; failure stays here.',trait:'Instinct',effect:{kind:'movement',request:{resolution:'requires_roll',distance:'Very Close',targetRef:'npc'}}},prospectiveRequest:{experience:0,termProof:{modifiers:[]}}};
 const after={input:{...before.input,difficulty:12,stakes:'Success crosses the slick walkway despite the injury; failure leaves the character exposed.'},prospectiveRequest:{experience:0,termProof:{modifiers:[]}}};
 const decision={decision:'continue',difficulty:12,stakes:after.input.stakes};
 const receipt={reAdjudication:{kind:'completed_fear_hit',interruptionRef:'fear:completed:1',interruptionHash:hash({attack:'hit',damage:4,hp:2}),decisionHash:hash(decision),oldInputHash:hash(before.input),newInputHash:hash(after.input)}};
 return {before,after,receipt};
}
test('interrupted-action ancestry accepts only an exact Difficulty/stakes re-adjudication',()=>{
 const {before,after,receipt}=fixture();assert.equal(verifyInterruptedActionReAdjudication(receipt,before,after),true);
});
test('interrupted-action ancestry rejects changes to declaration, trait, or intended effect',()=>{
 const {before,after,receipt}=fixture();
 for(const change of [{declaration:'I jump instead.'},{trait:'Agility'},{effect:{kind:'condition_recovery',request:{resolution:'requires_roll',conditionRef:'condition:1'}}}])assert.equal(verifyInterruptedActionReAdjudication(receipt,before,{...after,input:{...after.input,...change}}),false);
});
test('interrupted-action ancestry rejects altered decision or interruption hashes',()=>{
 const {before,after,receipt}=fixture();
 for(const field of ['decisionHash','oldInputHash','newInputHash'])assert.equal(verifyInterruptedActionReAdjudication({...receipt,reAdjudication:{...receipt.reAdjudication,[field]:'0'.repeat(64)}},before,after),false);
 assert.equal(verifyInterruptedActionReAdjudication({...receipt,reAdjudication:{...receipt.reAdjudication,interruptionHash:'not-a-hash'}},before,after),false);
});
test('interrupted-action ancestry rejects paid Experience and helper dice',()=>{
 const {before,after,receipt}=fixture();
 assert.equal(verifyInterruptedActionReAdjudication(receipt,{...before,prospectiveRequest:{experience:1,termProof:{modifiers:[]}}},after),false);
 assert.equal(verifyInterruptedActionReAdjudication(receipt,before,{...after,prospectiveRequest:{experience:0,termProof:{modifiers:[{kind:'helper',id:'owner-action-help:1'}]}}}),false);
});
test('interrupted-action ancestry rejects a Difficulty outside the bounded native plan range',()=>{
 const {before,after,receipt}=fixture();
 for(const difficulty of [4,31,100]){const next={...after,input:{...after.input,difficulty}};const marker={reAdjudication:{...receipt.reAdjudication,decisionHash:hash({decision:'continue',difficulty,stakes:next.input.stakes}),newInputHash:hash(next.input)}};assert.equal(verifyInterruptedActionReAdjudication(marker,before,next),false);}
});
