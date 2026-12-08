import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingActionReviewFacts,reviewPendingAction} from '../../src/v2/pending-action-review.js';
import {createProseMaterialReview} from '../../src/v2/prose-material-review.js';
const speaker={actor_ref:'pc',name:'Mira',kind:'pc',control_role:'owner'},npc={actor_ref:'npc',name:'Warden',kind:'npc',control_role:'gm'};
const cases=[
 ['repeated hypothetical and affirmative movement','If the beam snaps, you fall into the canal. You fall into the canal.',true,[]],
 ['repeated affirmative movement','You land on the far ledge. You land on the far ledge.',true,[]],
 ['repeated affirmative speech','You ask for help. You ask for help.',true,[]],
 ['fronted affirmative','With a jolt, you land on the far ledge.',true,[]],
 ['prospective risk','The far ledge offers solid ground; a failed crossing risks a fall into the canal.',false,[]],
 ['contingent offer','A request for aid might persuade the Warden to lower a rope.',false,[]],
 ['prospective sibling plus affirmative','A request for aid might persuade the Warden to lower a rope.\n\nYou land on the far ledge.',true,[]],
 ['original narrator finding','Mira agrees to the bargain.',true,[{segment:0,kind:'pc_agency',excerpt:'Mira agrees to the bargain.',receipt:null}]],
 ['independent NPC reaction','Warden holds the lantern beside the railing.',false,[]],
 ['active condition repeated expiry','Mira is no longer Vulnerable. Mira is no longer Vulnerable.',true,[]]
];
for(const intent of ['awaiting_roll','unresolved'])for(const [name,text,held,initial] of cases)test(intent+' '+name,async()=>{
 const facts=pendingActionReviewFacts({utterance:'I try to cross the beam.',native_intent_resolution:{status:intent},native_condition_state:{conditions:[{condition:'Vulnerable',status:'active',expiry:'until_cleared'}]}},{speaker,controlledActors:[speaker],gmControlledNpcs:[npc],rosterComplete:true});
 const parsed=await reviewPendingAction({facts,parsed:{text,materialClaims:initial,usage:{}},provider:{async generate(){return {text:'{"material_claims":[]}'};}},validate(){}});
 const segments=createProseMaterialReview().review(text,{},parsed);
 assert.equal(segments.some(v=>v.status==='withheld'),held);
 if(name.startsWith('repeated')||name==='active condition repeated expiry')assert.ok(parsed.materialClaims.some(c=>c.excerpt===text),'ambiguous exact excerpt must bind its containing paragraph');
 if(name==='prospective sibling plus affirmative')assert.deepEqual(segments.map(v=>v.status),['screened','withheld']);
 if(initial.length)assert.deepEqual(parsed.materialClaims,initial);
});

for(const intent of ['awaiting_roll','unresolved'])test(intent+' condition claim in one paragraph cannot suppress another',async()=>{
 const text='Mira is no longer Vulnerable.\n\nMira is no longer Vulnerable.',facts=pendingActionReviewFacts({utterance:'I try to cross the beam.',native_intent_resolution:{status:intent},native_condition_state:{conditions:[{condition:'Vulnerable',status:'active',expiry:'until_cleared'}]}},{speaker,controlledActors:[speaker],gmControlledNpcs:[npc],rosterComplete:true});
 const parsed=await reviewPendingAction({facts,parsed:{text,materialClaims:[],usage:{}},provider:{async generate(){return {text:JSON.stringify({material_claims:[{segment:0,kind:'mechanical_result',excerpt:'Mira is no longer Vulnerable.',receipt:null}]})};}},validate(){}});
 assert.deepEqual(createProseMaterialReview().review(text,{},parsed).map(v=>v.status),['withheld','withheld']);
});
for(const intent of ['awaiting_roll','unresolved'])test(intent+' earlier condition mention cannot mask later expiry',async()=>{
 const text='Mira remains Vulnerable. Mira is no longer Vulnerable.',facts=pendingActionReviewFacts({utterance:'I try to cross the beam.',native_intent_resolution:{status:intent},native_condition_state:{conditions:[{condition:'Vulnerable',status:'active',expiry:'until_cleared'}]}},{speaker,controlledActors:[speaker],gmControlledNpcs:[npc],rosterComplete:true});
 const parsed=await reviewPendingAction({facts,parsed:{text,materialClaims:[],usage:{}},provider:{async generate(){return {text:'{"material_claims":[]}'};}},validate(){}});
 assert.equal(createProseMaterialReview().review(text,{},parsed)[0].status,'withheld');
});
