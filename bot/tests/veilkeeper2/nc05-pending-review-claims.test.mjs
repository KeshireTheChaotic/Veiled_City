import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingActionReviewFacts,reviewPendingAction} from '../../src/v2/pending-action-review.js';
import {createProseMaterialReview} from '../../src/v2/prose-material-review.js';
const speaker={actor_ref:'pc',name:'Mira',kind:'pc',control_role:'owner'},npc={actor_ref:'npc',name:'Warden',kind:'npc',control_role:'gm'};
const claim=(excerpt,kind='mechanical_result',segment=0)=>({segment,kind,excerpt,receipt:null});
const cases=[
 {name:'NPC-led forced relocation',text:'Warden drags Mira across the gap.',claims:[claim('Warden drags Mira across the gap.')],held:true},
 {name:'NPC-led mixed human agency',text:'Warden gestures and Mira agrees to the bargain.',claims:[claim('Warden gestures and Mira agrees to the bargain.','pc_agency')],held:true},
 {name:'NPC name prefix collision',text:'Wardeness accepts the bargain.',claims:[claim('Wardeness accepts the bargain.','pc_agency')],held:true},
 {name:'standalone uncertainty',text:'The result remains uncertain until the roll is resolved.',claims:[claim('The result remains uncertain until the roll is resolved.')],held:false},
 {name:'mixed uncertainty and actual effect',text:'The result remains uncertain, but Mira has already lost one Hope.',claims:[claim('The result remains uncertain, but Mira has already lost one Hope.')],held:true},
 {name:'independent simple NPC action',text:'Warden watches the doorway.',claims:[claim('Warden watches the doorway.','pc_agency')],held:false},
 {name:'narrator finding survives independent omission',text:'Mira accepts the bargain.',claims:[],initial:[claim('Mira accepts the bargain.','pc_agency')],held:true},
 {name:'prospective statement with unsupported sibling',text:'If the rope snaps, you fall into the canal.\n\nMira accepts the bargain.',claims:[claim('Mira accepts the bargain.','pc_agency',1)],held:true}
];
for(const intent of ['awaiting_roll','unresolved'])for(const c of cases)test('NC4 '+intent+' '+c.name,async()=>{
 const facts=pendingActionReviewFacts({utterance:'I try to cross the gap.',native_intent_resolution:{status:intent}},{speaker,controlledActors:[speaker],gmControlledNpcs:[npc],rosterComplete:true});
 let calls=0;
 const parsed=await reviewPendingAction({facts,parsed:{text:c.text,materialClaims:c.initial??[],usage:{}},provider:{async generate(p){calls++;assert.match(p.instructions,/Evaluate the meaning and scope of the entire passage/);return {text:JSON.stringify({material_claims:c.claims})};}},validate(){}});
 const disposition=createProseMaterialReview().review(c.text,{},parsed);
 assert.equal(disposition.some(v=>v.status==='withheld'),c.held);assert.equal(calls,1);
 if(c.name==='prospective statement with unsupported sibling')assert.equal(disposition[1].status,'withheld');
 if(c.initial)assert.deepEqual(parsed.materialClaims,c.initial);
});
