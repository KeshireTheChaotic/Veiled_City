import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
const hashState=(f)=>JSON.stringify(f.rules.readPcLife('c','pc'));
function activate(f,provider){
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,k)&&k!=='close')f.f.repository[k]=v;
 f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.provider=provider;f.restart();
}
async function emit(f,source){
 const e=f.options.sourceAuthority.eventForReference(source.id);
 f.f.client.emit('messageCreate',{id:e.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await f.f.root.drain();
}
test('default root resolves owner movement through separate intent adjudication and reviewed receipt',async t=>{
 const f=await nativeFeatureUseFixture(t),source=await f.authoredSource('pc','I move a few feet away from the figure along the clear floor.'),before=hashState(f);
 const calls=[];let proposal,projection;
 const option=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options}).context(source).operations[0];
 activate(f,{async generate(p){
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  calls.push(p);
  if(p.context.purpose==='native_intent_adjudication'){
   assert.ok(!p.tools?.length);assert.doesNotMatch(JSON.stringify(p.context),/PRIVATE_NPC_CANARY/);
   proposal=structuredClone(option);proposal.action.parameters.distance='Very Close';proposal.action.parameters.updates[0].band='Far';
   return {text:JSON.stringify({decision:'resolve',option:0,declaration:source.text,distance:'Very Close',bands:['Far']})};
  }
  projection=p.context.native_intent_resolution.receipt;assert.equal(projection.effects_committed,true);
  const text='The short move puts more space between you and the figure.';
  return {text,materialClaims:[{segment:0,kind:'mechanical_result',excerpt:text,receipt:{ref:projection.receipt_ref,effect:'movement_resolved',resource:'position',amount:1}}]};
 }});
 await emit(f,source);
 assert.deepEqual(f.f.errors,[]);assert.equal(calls.length,2);
 const row=f.rules.readNativePcNoRoll('c',source.id);assert.equal(row.kind,'native_pc_movement');assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');assert.equal(hashState(f),before);
 const turn=f.turns.inspectNative('c',source.id);assert.equal(turn.status,'published');assert.equal(turn.data.authorization.kind,'narrative');assert.equal(turn.data.draft.receiptDependencies[0].receiptRef,row.id);
 assert.ok(f.f.sent.some(m=>m.content.includes('more space')&&m.channelId==='private'));
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 assert.deepEqual(authority.propose(source,proposal),projection);
 assert.throws(()=>authority.propose(source,{...proposal,action:{...proposal.action,parameters:{...proposal.action.parameters,distance:'Far'}}}),/already resolved/);
 assert.throws(()=>f.rules.create({id:'conflict',kind:'ordinary_roll',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',sourceRef:source.id,sourceRevision:source.revision},{check(){}}),/already resolved/);
 const sent=f.f.sent.length;f.restart();await emit(f,source);assert.equal(calls.length,2);assert.equal(f.f.sent.length,sent);assert.deepEqual(f.rules.readNativePcNoRoll('c',source.id),row);
});
test('movement discovery withholds incomplete hidden roster and rejects forged range references',async t=>{
 const f=await nativeFeatureUseFixture(t,{additionalNpcs:[{actorId:'hidden',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc',second:'hidden',band:'Far'}]}),source=await f.authoredSource('pc','I move away from the figure.'),authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const context=authority.context(source),target=f.rules.describeTargets(source,f.options).targets[0].target_ref;
 assert.deepEqual(context.operations,[]);assert.doesNotMatch(JSON.stringify(context),/hidden|PRIVATE_NPC/);
 assert.throws(()=>authority.propose(source,{source_ref:source.id,actor_ref:'pc',action:{kind:'movement.resolve_no_roll',parameters:{distance:'Very Close',updates:[{target_ref:target,band:'Far'},{target_ref:'hidden',band:'Far'}]}}}),/entitled movement terms/);
 assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);
});

test('failed intent inference produces an operational notice without narrating or changing state',async t=>{
 const f=await nativeFeatureUseFixture(t),source=await f.authoredSource('pc','I take two steps back.'),before=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 let calls=0;activate(f,{async generate(p){calls++;assert.equal(p.context.purpose,'native_intent_adjudication');throw Error('Injected provider incomplete');}});
 await emit(f,source);
 assert.equal(calls,1);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);
 const turn=f.turns.inspectNative('c',source.id);assert.equal(turn.status,'published');assert.equal(turn.data.authorization.kind,'system_notice');
 assert.deepEqual(f.f.errors,[]);
});
test('narration cannot bypass a non-action GM decision through action_propose',async t=>{
 const f=await nativeFeatureUseFixture(t),source=await f.authoredSource('pc','Could I step away?'),authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const proposal=authority.context(source).operations[0];proposal.action.parameters.distance='Very Close';let calls=0;
 activate(f,{async generate(p){
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  calls++;
  if(p.context.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  assert.equal(p.context.native_intent_resolution.status,'not_applicable');
  if(!p.history.length)return {toolCalls:[{id:'unapproved-movement',name:'action_propose',arguments:proposal}]};
  assert.equal(p.history[0].toolResults[0].result.status,'blocked');
  return {text:'The floor is clear; a short step is possible.',materialClaims:[]};
 }});
 await emit(f,source);assert.equal(calls,3);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);assert.equal(f.turns.inspectNative('c',source.id).data.authorization.kind,'narrative');assert.deepEqual(f.f.errors,[]);
});
