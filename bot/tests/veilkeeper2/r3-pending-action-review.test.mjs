import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingActionReviewFacts,reviewPendingAction} from '../../src/v2/pending-action-review.js';
import {createProseMaterialReview} from '../../src/v2/prose-material-review.js';
const facts=pendingActionReviewFacts({utterance:'I try to jump.',native_intent_resolution:{status:'awaiting_roll'},native_condition_state:{conditions:[{condition:'Vulnerable',status:'active',expiry:'until_cleared'}]}});
const parsed={text:'The stone is slippery. You crouch and leap.',materialClaims:[],usage:{inputTokens:5}};
const claim={segment:0,kind:'pc_agency',excerpt:'You crouch and leap.',receipt:null};
test('independent review detects an omitted exact agency claim and withholds the fragment',async()=>{
 let calls=0,checks=0;const result=await reviewPendingAction({provider:{async generate(p){calls++;assert.equal(p.context.purpose,'native_pending_action_review');assert.equal(p.context.declaration,'I try to jump.');assert.deepEqual(p.context.conditions,facts.conditions);assert.equal(p.tools,undefined);return {text:JSON.stringify({material_claims:[claim]}),usage:{inputTokens:7}};}},facts,parsed,validate(){checks++;}});
 assert.equal(calls,1);assert.equal(checks,2);assert.deepEqual(result.materialClaims,[claim]);assert.equal(result.usage.inputTokens,12);assert.equal(result.text,parsed.text);
 assert.equal(createProseMaterialReview().review(result.text,{},result)[0].status,'withheld');
});
test('independent review never clears existing claims and rejects forged spans, receipts or tools',async()=>{
 const run=(response,original=parsed)=>reviewPendingAction({provider:{async generate(){return response;}},facts,parsed:original,validate(){}});
 const old={...parsed,materialClaims:[claim]};
 assert.deepEqual((await run({text:'{"material_claims":[]}'},old)).materialClaims,[claim]);
 for(const bad of [{...claim,excerpt:'Not in the draft'},{...claim,receipt:{ref:'forged'}},{...claim,segment:9}]){
  await assert.rejects(run({text:JSON.stringify({material_claims:[bad]})}));
 }
 await assert.rejects(run({text:'{"material_claims":[]}',toolCalls:[{}]}));
 assert.equal(pendingActionReviewFacts({native_intent_resolution:{status:'not_applicable'}}),null);
 assert.equal(pendingActionReviewFacts({native_intent_resolution:{status:'committed'}}),null);
});
