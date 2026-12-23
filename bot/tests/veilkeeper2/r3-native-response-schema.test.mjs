import test from 'node:test';
import assert from 'node:assert/strict';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {createGeminiProvider} from '../../src/v2/gemini-provider.js';
import {nativeResponseSchema} from '../../src/v2/native-response-schema.js';
import {MATERIAL_SCHEMA} from '../../src/v2/semantic-material.js';
import {adjudicateNativeIntent} from '../../src/v2/native-intent-adjudication.js';
const context={purpose:'native_intent_adjudication',visibility:'recipients',utterance:'I try to jump the gap.',rolled_actions:true,options:[{index:0,kind:'movement.resolve_no_roll'}]};
const decisions=s=>s.anyOf.map(v=>v.properties.decision.enum[0]);
test('native grammar constrains closed intent choices, with rolled variant only when supported',()=>{
 const schema=nativeResponseSchema(context,false);assert.deepEqual(decisions(schema),['none','unresolved','resolve','roll','roll','roll']);
 assert.deepEqual(schema.anyOf[5].properties.incidental_movement,{type:'boolean',enum:[true]});
 assert.deepEqual(schema.anyOf[5].properties.distance.enum,['Melee','Very Close','Close']);
 assert.deepEqual(decisions(nativeResponseSchema({...context,rolled_actions:false},false)),['none','unresolved','resolve']);
 const roll=schema.anyOf[3];assert.equal(roll.additionalProperties,false);assert.deepEqual(roll.properties.option.enum,[0]);assert.ok(roll.required.includes('stakes'));assert.equal(roll.properties.difficulty.minimum,5);assert.equal(roll.properties.difficulty.maximum,30);
 assert.deepEqual(schema.anyOf[4].properties.move_silently,{type:'boolean',enum:[true]});
 assert.throws(()=>nativeResponseSchema({...context,options:[{index:9}]},false),/candidate indices/);
 assert.equal(nativeResponseSchema({utterance:'hello'},false),null);assert.equal(nativeResponseSchema(context,true),MATERIAL_SCHEMA);
});
test('variable target intent may select only a unique subset of the current option',async()=>{
 const source={id:'source',revision:'r',text:'I use Bouncing to hit the sentries.'};
 const attack={source_ref:source.id,actor_ref:'pc',expected_revision:'r',reason:'Qualified targets',
  action:{kind:'attack.npc',parameters:{target_ref:'primary',additional_targets:['second','third'],weapon:'Arc Wand'}}};
 const valid={decision:'roll',option:0,declaration:source.text,distance:null,bands:[],trait:'Presence',difficulty:12,stakes:'One shot at both sentries.'};
 const commits=[];
 const run=decision=>adjudicateNativeIntent({source,packet:{visibility:'recipients',records:[]},
  authority:{context:()=>({operations:[attack]}),prepareRolled(){}},generate:async input=>{
   const grammar=nativeResponseSchema(input.context,false),roll=grammar.anyOf.find(v=>v.properties.decision.enum[0]==='roll');
   assert.ok(roll.required.includes('additional_targets'));
   assert.deepEqual(roll.properties.additional_targets.items.enum,['second','third']);
   return {text:JSON.stringify(decision)};
  },refresh:async()=>{},validate(){},commit(proposal){commits.push(proposal);return {operation:'owner_action_roll_preparation',effects_committed:false};}});
 for(const targets of [undefined,[],['second','second'],['primary'],['private-other']]){
  assert.equal((await run({...valid,additional_targets:targets})).status,'unresolved');
 }
 assert.equal(commits.length,0);
 assert.equal((await run({...valid,additional_targets:['third']})).status,'awaiting_roll');
 assert.deepEqual(commits[0].action.parameters.additional_targets,['third']);
});
test('both provider transports constrain private decisions without overriding narrative grammar or thinking setting',async()=>{
 const output=JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]});
 const p=createOllamaProvider({model:'test',thinking:true,fetchImpl:async(_,o)=>{const body=JSON.parse(o.body);assert.deepEqual(body.format,nativeResponseSchema(context,false));assert.equal(body.think,true);assert.equal(body.messages[1].content,JSON.stringify(context));assert.equal(body.tools,undefined);return {ok:true,json:async()=>({done:true,message:{role:'assistant',content:output}})};}});
 assert.equal((await p.generate({instructions:'Decide only.',context})).text,output);
 const gmContext={purpose:'post_roll_gm_move',visibility:'gm_private',options:['mark_stress','fiction_only','defer']};
 const g=createGeminiProvider({apiKey:'fixture',fetchImpl:async(_,o)=>{const body=JSON.parse(o.body);assert.deepEqual(body.generationConfig.responseJsonSchema,nativeResponseSchema(gmContext,false));assert.equal(body.generationConfig.responseMimeType,'application/json');return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{role:'model',parts:[{text:'{"move":"defer"}'}]}}]})};}});
 assert.equal((await g.generate({instructions:'Select one.',context:gmContext})).text,'{"move":"defer"}');
});
test('schema is not authority: forged evidence and invalid roll terms still fail closed',async()=>{
 const source={id:'source',revision:'r',text:context.utterance},option={source_ref:source.id,actor_ref:'pc',expected_revision:'r',reason:'Qualified movement',action:{kind:'movement.resolve_no_roll',parameters:{distance:null,updates:[{target_ref:'target',band:'Close'}]}}};
 const valid={decision:'roll',option:0,declaration:source.text,distance:'Very Close',bands:['Close'],trait:'Agility',difficulty:12,stakes:'Success crosses; failure remains here.'};
 let commits=0;const run=decision=>adjudicateNativeIntent({source,packet:{visibility:'recipients',records:[]},authority:{context:()=>({operations:[option]}),prepareRolled(){}},generate:async()=>({text:JSON.stringify(decision)}),refresh:async()=>{},validate(){},commit(){commits++;return {operation:'owner_action_roll_preparation',effects_committed:false};}});
 for(const bad of [{...valid,declaration:'I succeeded.'},{...valid,option:1},{...valid,bands:[]},{...valid,difficulty:4},{...valid,difficulty:31},{...valid,difficulty:100},{...valid,trait:'Invented'},{...valid,receipt_ref:'forged'}])assert.equal((await run(bad)).status,'unresolved');
 assert.equal(commits,0);assert.equal((await run(valid)).status,'awaiting_roll');assert.equal(commits,1);
});
test('contextual odds schema accepts only a listed GM statement quotation and native revision, never a scalar or player assertion',async()=>{
 const record={ref:'gm-statement:fixture',revision:'3',kind:'testimony',authorship:{kind:'gm_statement'},text:'The railing is intact.'},testimony={...record,ref:'statement:player',authorship:{kind:'player_statement'}};
 const source={id:'source',revision:'r',text:context.utterance},option={source_ref:source.id,actor_ref:'pc',expected_revision:'r',reason:'Qualified movement',action:{kind:'movement.resolve_no_roll',parameters:{distance:null,updates:[{target_ref:'target',band:'Close'}]}}};
 const base={decision:'roll',option:0,declaration:source.text,distance:'Very Close',bands:['Close'],trait:'Agility',difficulty:12,stakes:'Success crosses; failure remains here.'},odds={kind:'advantage',record_ref:record.ref,excerpt:record.text};
 let commits=0;
 const run=decision=>adjudicateNativeIntent({source,packet:{visibility:'recipients',records:[record,testimony]},authority:{context:()=>({operations:[option]}),prepareRolled(){}},generate:async input=>{const schema=nativeResponseSchema(input.context,false);assert.ok(schema.anyOf[3].required.includes('odds'));return {text:JSON.stringify(decision)};},refresh:async()=>{},validate(){},commit(p,d){commits++;assert.deepEqual(d.odds,{...odds,record_revision:'3'});return {operation:'owner_action_roll_preparation',effects_committed:false};}});
 for(const bad of [{...odds,kind:'experience'},{...odds,amount:2},{...odds,record_ref:testimony.ref},{...odds,excerpt:'I invent a rope.'},{...odds,record_revision:'3'}])assert.equal((await run({...base,odds:bad})).status,'unresolved');
 assert.equal(commits,0);assert.equal((await run({...base,odds})).status,'awaiting_roll');assert.equal(commits,1);
});
test('Help-only schema and intent admit an explicit conversational request but no fabricated target or declaration',async()=>{
 const s={id:'help-source',revision:'r',text:'Can I steady the plank to help Mira cross?'},scope={source:s.id};
 const c={...context,utterance:s.text,options:[],help_offer:true};
 assert.deepEqual(decisions(nativeResponseSchema(c,false)),['none','unresolved','help']);
 assert.equal(nativeResponseSchema({...c,help_offer:false},false),null);
 assert.deepEqual(nativeResponseSchema({purpose:'native_help_eligibility'},false).properties.decision.enum,['approve','reject']);
 const valid={decision:'help',option:null,declaration:s.text,target:'Mira',distance:null,bands:[]};
 let commits=0;
 const run=d=>adjudicateNativeIntent({source:s,packet:{visibility:'recipients',records:[]},authority:{context:()=>({operations:[]}),prepareRolled(){},helpContext:()=>scope},generate:async p=>{assert.equal(p.context.help_offer,true);assert.match(p.instructions,/question requesting to provide that assistance now/);return {text:JSON.stringify(d)};},refresh:async()=>{},validate(){},commit(){assert.fail('Must not create an action roll');},commitHelp(v,expected){commits++;assert.deepEqual(v,valid);assert.deepEqual(expected,scope);return {operation:'owner_help_invitation',effects_committed:false};}});
 for(const bad of [{...valid,target:'Unknown'},{...valid,declaration:'I already helped.'},{...valid,option:0},{...valid,hope_cost:0}])assert.equal((await run(bad)).status,'unresolved');
 assert.equal(commits,0);assert.equal((await run(valid)).status,'awaiting_roll');assert.equal(commits,1);
});

test('interrupted-action reassessment grammar admits only closed continue terms or a no-terms hold',()=>{
 const schema=nativeResponseSchema({purpose:'native_interrupted_action_adjudication',visibility:'gm_private'},false);
 const [cont,hold]=schema.anyOf;
 assert.deepEqual(cont.required,['decision','difficulty','stakes']);assert.equal(cont.additionalProperties,false);
 assert.deepEqual(cont.properties.decision.enum,['continue']);assert.equal(cont.properties.difficulty.minimum,5);assert.equal(cont.properties.difficulty.maximum,30);
 assert.deepEqual(hold.required,['decision']);assert.equal(hold.additionalProperties,false);assert.deepEqual(hold.properties.decision.enum,['fresh_declaration','unresolved']);
});

test('encounter adjudication grammar limits contacts and access to entitled candidates',()=>{
 const existing=nativeResponseSchema({purpose:'encounter_adjudication',visibility:'gm_private',existingEncounter:{id:'e'},independentNpcs:[{actorId:'npc'},{actorId:'other'}],candidateContacts:[],staleAttackAccess:[{actorId:'npc',band:'Melee'}],profiles:[]},false);
 assert.deepEqual(existing.required,['npcs','ranges','contacts','attackAccess']);assert.equal(existing.additionalProperties,false);
 assert.equal(existing.properties.npcs.maxItems,0);assert.equal(existing.properties.ranges.maxItems,0);assert.equal(existing.properties.contacts.maxItems,0);
 assert.deepEqual(existing.properties.attackAccess.items.properties.actorId.enum,['npc']);assert.deepEqual(existing.properties.attackAccess.items.properties.availability.enum,['available','unavailable']);
 const fresh=nativeResponseSchema({purpose:'encounter_adjudication',visibility:'gm_private',existingEncounter:null,independentNpcs:[{actorId:'npc'}],candidateContacts:['npc'],profiles:[{profileRef:'adversary:x'}]},false);
 assert.deepEqual(fresh.properties.npcs.items.properties.profileRef.enum,['adversary:x']);assert.deepEqual(fresh.properties.contacts.items.properties.actorId.enum,['npc']);assert.deepEqual(fresh.properties.attackAccess.items.properties.actorId.enum,['npc']);
});
test('intent schema covers 16 specific options plus the ordinary-roll catch-all, not more',()=>{
 const window=n=>({...context,options:Array.from({length:n},(_,index)=>({index,kind:index===n-1?'action.roll_ordinary':'downtime.roll_project'}))});
 assert.ok(nativeResponseSchema(window(17),false));assert.equal(nativeResponseSchema(window(18),false),null);
});
