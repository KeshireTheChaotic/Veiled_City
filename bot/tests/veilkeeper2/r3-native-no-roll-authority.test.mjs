import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
const readActions={id:'actions',name:'context_read',arguments:{topic:'actions'}};
const copy=v=>structuredClone(v);
const hashState=(f)=>JSON.stringify(f.rules.readPcLife('c','pc'));
function activate(f,provider){
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,k)&&k!=='close')f.f.repository[k]=v;
 f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.provider=provider;f.restart();
}
async function emit(f,source){
 const e=f.options.sourceAuthority.eventForReference(source.id);
 f.f.client.emit('messageCreate',{id:e.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await f.f.root.drain();
}
test('default root resolves owner movement through the generic action tool and reviewed receipt',async t=>{
 const f=await nativeFeatureUseFixture(t),source=await f.authoredSource('pc','I move a few feet away from the figure along the clear floor.'),before=hashState(f);
 const calls=[];let proposal,projection;
 activate(f,{async generate(p){
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  calls.push(p);
  if(!p.history?.length)return {toolCalls:[readActions]};
  if(p.history.length===1){
   const actions=p.history[0].toolResults[0].result;
   proposal=copy(actions.operations.find(v=>v.action.kind==='movement.resolve_no_roll'));assert.ok(proposal);
   assert.doesNotMatch(JSON.stringify(proposal),/PRIVATE_NPC_CANARY/);
   proposal.action.parameters.distance='Very Close';proposal.action.parameters.updates[0].band='Far';
   return {toolCalls:[{id:'move',name:'action_propose',arguments:proposal}]};
  }
  projection=p.history[1].toolResults[0].result;assert.equal(projection.effects_committed,true);
  const text='The short move puts more space between you and the figure.';
  return {text,materialClaims:[{segment:0,kind:'mechanical_result',excerpt:text,receipt:{ref:projection.receipt_ref,effect:'movement_resolved',resource:'position',amount:1}}]};
 }});
 await emit(f,source);
 assert.deepEqual(f.f.errors,[]);assert.equal(calls.length,3);
 const row=f.rules.readNativePcNoRoll('c',source.id);assert.equal(row.kind,'native_pc_movement');assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');assert.equal(hashState(f),before);
 const turn=f.turns.inspectNative('c',source.id);assert.equal(turn.status,'published');assert.equal(turn.data.authorization.kind,'narrative');assert.equal(turn.data.draft.receiptDependencies[0].receiptRef,row.id);
 assert.ok(f.f.sent.some(m=>m.content.includes('more space')&&m.channelId==='private'));
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 assert.deepEqual(authority.propose(source,proposal),projection);
 assert.throws(()=>authority.propose(source,{...proposal,action:{...proposal.action,parameters:{...proposal.action.parameters,distance:'Far'}}}),/already resolved/);
 assert.throws(()=>f.rules.create({id:'conflict',kind:'ordinary_roll',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',sourceRef:source.id,sourceRevision:source.revision},{check(){}}),/already resolved/);
 const sent=f.f.sent.length;f.restart();await emit(f,source);assert.equal(calls.length,3);assert.equal(f.f.sent.length,sent);assert.deepEqual(f.rules.readNativePcNoRoll('c',source.id),row);
});
test('movement discovery withholds incomplete hidden roster and rejects forged range references',async t=>{
 const f=await nativeFeatureUseFixture(t,{additionalNpcs:[{actorId:'hidden',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc',second:'hidden',band:'Far'}]}),source=await f.authoredSource('pc','I move away from the figure.'),authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const context=authority.context(source),target=f.rules.describeTargets(source,f.options).targets[0].target_ref;
 assert.deepEqual(context.operations,[]);assert.doesNotMatch(JSON.stringify(context),/hidden|PRIVATE_NPC/);
 assert.throws(()=>authority.propose(source,{source_ref:source.id,actor_ref:'pc',action:{kind:'movement.resolve_no_roll',parameters:{distance:'Very Close',updates:[{target_ref:target,band:'Far'},{target_ref:'hidden',band:'Far'}]}}}),/entitled movement terms/);
 assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);
});
