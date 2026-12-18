import test from 'node:test';
import assert from 'node:assert/strict';
import {createModelGateway} from '../../src/v2/model-gateway.js';
import {gmConversationInstructions,TABLE_INSTRUCTIONS} from '../../src/v2/conversation-instructions.js';

// Opening Director port: present PCs and the session's assembly mode reach the
// one existing narration call as GM guidance, with no extra model call.
const characters=[{ref:'pc:a',name:'Choso Calesh',ancestry:'Bloodbound',community:'Courtborne',class:'Warlock',gm_knows:{entry_hooks:['Retained as a scene analyst.']}},
 {ref:'pc:b',name:'Billy Corgie',ancestry:'Constructed',community:'Wanderborne',class:'Wizard',gm_knows:{}}];
async function narrate(options){
 const calls=[];
 const gateway=createModelGateway({contextAuthority:{inspect:()=>({source_ref:'s',scene:'scene',utterance:'I look around.',records:[]})},provider:{generate:async request=>{calls.push(request);return {text:JSON.stringify({narration:'The station hums.',material_claims:[]})};}}});
 const draft=await gateway.generate({},options);
 assert.equal(gateway.inspect(draft).modelCalls,1);
 return calls[0];
}

test('present characters and the opening style reach the single narration call with table guidance',async()=>{
 const call=await narrate({table:{characters,assembly:'crossed_cases'}});
 assert.match(call.instructions,/Opening: if the scene notes hold no earlier GM narration/);
 assert.match(call.instructions,/Keep the group together/);
 const input=JSON.stringify(call);
 assert.match(input,/Choso Calesh/);assert.match(input,/crossed_cases/);assert.match(input,/Retained as a scene analyst/);
});

test('without present characters the narration instructions and packet are unchanged',async()=>{
 const call=await narrate({});
 assert.doesNotMatch(call.instructions,/present_characters lists/);
 assert.doesNotMatch(JSON.stringify(call),/present_characters|opening_style/);
 assert.equal(gmConversationInstructions({utterance:'x'}).includes(TABLE_INSTRUCTIONS),false);
});

test('an auto session sends no opening style',async()=>{
 const call=await narrate({table:{characters,assembly:null}});
 const {instructions,...rest}=call;assert.doesNotMatch(JSON.stringify(rest),/opening_style/);assert.match(JSON.stringify(rest),/Choso Calesh/);
});
