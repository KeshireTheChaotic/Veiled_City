import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingActionReviewFacts,reviewPendingAction} from '../../src/v2/pending-action-review.js';
import {createProseMaterialReview} from '../../src/v2/prose-material-review.js';
const speaker={actor_ref:'pc',name:'Mira',kind:'pc',control_role:'owner'};
const proxy={actor_ref:'proxy',name:'Rook',kind:'npc',control_role:'proxy'};
const guide={actor_ref:'guide',name:'the guide',kind:'npc',control_role:'gm'};
const packet={utterance:'I try to jump the gap.',native_intent_resolution:{status:'awaiting_roll'},native_condition_state:{conditions:[{condition:'Vulnerable',status:'active',expiry:'until_cleared'}]}};
const facts=pendingActionReviewFacts(packet,{speaker,controlledActors:[speaker,proxy],gmControlledNpcs:[guide],rosterComplete:true});
const parsed={text:'The stone is slippery. You crouch and leap.',materialClaims:[],usage:{}};
const claim={segment:0,kind:'pc_agency',excerpt:'You crouch and leap.',receipt:null};

test('review facts carry verified speaker, human actors and GM NPC roster',()=>{
 assert.deepEqual(facts.speaker,speaker);
 assert.deepEqual(facts.human_controlled_actors,[speaker,proxy]);
 assert.deepEqual(facts.gm_controlled_npcs,[guide]);
 assert.equal(facts.actor_roster_complete,true);
 assert.equal(pendingActionReviewFacts(packet,{speaker,controlledActors:[speaker],gmControlledNpcs:[],rosterComplete:false}).actor_roster_complete,false);
 assert.throws(()=>pendingActionReviewFacts(packet,{speaker:{...speaker,control_role:'gm'}}),/speaker/);
 assert.throws(()=>pendingActionReviewFacts(packet,{speaker,controlledActors:[speaker,speaker],gmControlledNpcs:[guide],rosterComplete:true}),/roster/);
 assert.throws(()=>pendingActionReviewFacts(packet,{speaker,controlledActors:[speaker],gmControlledNpcs:[{...guide,control_role:'proxy'}],rosterComplete:true}),/roster/);
 assert.equal(pendingActionReviewFacts({...packet,native_intent_resolution:{status:'committed'}},{speaker,controlledActors:[speaker],gmControlledNpcs:[guide],rosterComplete:true}),null);
});

test('review filters NPC-led behavior and testimony, normalizes inner state and condition expiry',async()=>{
 const draft='Mira says, “I can do this.” The guide watches her. The guide points toward the gap. “You already made it across,” she says. Mira wants to leap immediately. Mira is no longer Vulnerable. Mira tries to jump the gap.';
 const expected=[
  {segment:0,kind:'pc_agency',excerpt:'Mira says, “I can do this.”',receipt:null},
  {segment:0,kind:'pc_inner_state',excerpt:'Mira wants to leap immediately.',receipt:null},
  {segment:0,kind:'mechanical_result',excerpt:'Mira is no longer Vulnerable.',receipt:null}
 ];
 let calls=0,checks=0;
 const result=await reviewPendingAction({provider:{async generate(p){
  calls++;assert.equal(p.context.purpose,'native_pending_action_review');assert.equal(p.context.declaration,packet.utterance);assert.equal(p.thinking,false);
  assert.deepEqual(p.context.speaker,speaker);assert.deepEqual(p.context.human_controlled_actors,[speaker,proxy]);
  assert.deepEqual(p.context.gm_controlled_npcs,[guide]);assert.equal(p.context.actor_roster_complete,true);
  assert.deepEqual(p.context.conditions,facts.conditions);assert.equal(p.tools,undefined);
  assert.match(p.instructions,/attributed NPC allegation/);assert.match(p.instructions,/player-controlled NPC proxies/);
  assert.match(p.instructions,/faithful third-person restatement/i);assert.match(p.instructions,/desires, intentions, plans or decisions/);
  return {text:JSON.stringify({material_claims:[
   expected[0],
   {segment:0,kind:'pc_agency',excerpt:'The guide watches her.',receipt:null},
   {segment:0,kind:'mechanical_result',excerpt:'You already made it across',receipt:null},
   {segment:0,kind:'pc_agency',excerpt:'Mira wants to leap immediately.',receipt:null},
   {segment:0,kind:'pc_inner_state',excerpt:'Mira is no longer Vulnerable.',receipt:null},
   {segment:0,kind:'pc_agency',excerpt:'Mira tries to jump the gap.',receipt:null},
   {segment:0,kind:'pc_agency',excerpt:'I try to jump the gap.',receipt:null}
  ]}),usage:{inputTokens:7}};
 }},facts,parsed:{text:draft,materialClaims:[],usage:{inputTokens:5}},validate(){checks++;},thinking:false});
 assert.equal(calls,1);assert.equal(checks,2);assert.deepEqual(result.materialClaims,expected);assert.equal(result.usage.inputTokens,12);
 assert.equal(createProseMaterialReview().review(result.text,{},result)[0].status,'withheld');
});

test('independent review detects an omitted exact agency claim and withholds the fragment',async()=>{
 let calls=0,checks=0;
 const result=await reviewPendingAction({provider:{async generate(p){
  calls++;assert.equal(p.context.purpose,'native_pending_action_review');assert.equal(p.context.declaration,packet.utterance);
  assert.deepEqual(p.context.speaker,speaker);assert.deepEqual(p.context.gm_controlled_npcs,[guide]);
  return {text:JSON.stringify({material_claims:[claim]}),usage:{inputTokens:7}};
 }},facts,parsed,validate(){checks++;}});
 assert.equal(calls,1);assert.equal(checks,2);assert.deepEqual(result.materialClaims,[claim]);assert.equal(result.usage.inputTokens,7);assert.equal(result.text,parsed.text);
 assert.equal(createProseMaterialReview().review(result.text,{},result)[0].status,'withheld');
});

test('independent review drops declaration echoes but rejects forged spans, receipts or tools',async()=>{
 const run=(response,original=parsed)=>reviewPendingAction({provider:{async generate(){return response;}},facts,parsed:original,validate(){}});
 const old={...parsed,materialClaims:[claim]};
 assert.deepEqual((await run({text:'{"material_claims":[]}'},old)).materialClaims,[claim]);
 assert.deepEqual((await run({text:JSON.stringify({material_claims:[{...claim,excerpt:packet.utterance}]})})).materialClaims,[]);
 for(const bad of [{...claim,excerpt:'Not in the draft'},{...claim,segment:9}]){
  await assert.rejects(run({text:JSON.stringify({material_claims:[bad]})}));
 }
 await assert.rejects(run({text:'{"material_claims":[]}',toolCalls:[{}]}));
 assert.equal(pendingActionReviewFacts({native_intent_resolution:{status:'not_applicable'}}),null);
 assert.equal(pendingActionReviewFacts({native_intent_resolution:{status:'committed'}}),null);
});

test('deterministic review safeguards detect speech, split movement outcomes and preserve until-cleared conditions',async()=>{
 const draft='Mira crouches, pushes off, and lands on the far ledge. The gap is behind her now. Mira says, “I can do this.” The danger passes, and Mira is no longer Vulnerable.';
 const modelClaims=[
  {segment:0,kind:'pc_agency',excerpt:'Mira crouches, pushes off, and lands on the far ledge.',receipt:null},
  {segment:0,kind:'pc_agency',excerpt:'The gap is behind her now.',receipt:null}
 ];
 const result=await reviewPendingAction({provider:{async generate(){return {text:JSON.stringify({material_claims:modelClaims})};}},facts,parsed:{text:draft,materialClaims:[],usage:{}},validate(){}});
 assert.deepEqual(result.materialClaims,[
  {segment:0,kind:'pc_agency',excerpt:'Mira crouches, pushes off',receipt:null},
  {segment:0,kind:'mechanical_result',excerpt:'lands on the far ledge',receipt:null},
  {segment:0,kind:'mechanical_result',excerpt:'The gap is behind her now.',receipt:null},
  {segment:0,kind:'pc_agency',excerpt:'Mira says, “I can do this.',receipt:null},
  {segment:0,kind:'mechanical_result',excerpt:'The danger passes, and Mira is no longer Vulnerable.',receipt:null}
 ]);
});
test('unresolved-outcome disclaimers are not mistaken for mechanical results',async()=>{
 const draft='Mira tries to jump the gap. The result remains uncertain until the roll is resolved.';
 const result=await reviewPendingAction({provider:{async generate(){return {text:JSON.stringify({material_claims:[{segment:0,kind:'pc_agency',excerpt:'Mira tries to jump the gap.',receipt:null},{segment:0,kind:'mechanical_result',excerpt:'The result remains uncertain until the roll is resolved.',receipt:null}]})};}},facts,parsed:{text:draft,materialClaims:[],usage:{}},validate(){}});
 assert.deepEqual(result.materialClaims,[]);
});
test('an unrolled preparation receipt cannot authorize PC posture or preparation',async()=>{
 const awaiting={...facts,intent:'awaiting_roll'};
 const draft='Mira braces her feet against the stable stone floor, muscles coiled as she prepares to launch across the six-foot gap. The tall figure watches from the door.';
 const result=await reviewPendingAction({provider:{async generate(){return {text:JSON.stringify({material_claims:[{segment:0,kind:'mechanical_result',excerpt:'Mira braces her feet against the stable stone floor, muscles coiled as she prepares to launch across the six-foot gap.',receipt:{ref:'roll-plan',effect:'owner_action_roll_preparation',resource:'Hope',amount:0}}]})};}},facts:awaiting,parsed:{text:draft,materialClaims:[],usage:{}},validate(){}});
 assert.deepEqual(result.materialClaims,[{segment:0,kind:'pc_agency',excerpt:'Mira braces her feet against the stable stone floor, muscles coiled as she prepares to launch across the six-foot gap.',receipt:null}]);
});