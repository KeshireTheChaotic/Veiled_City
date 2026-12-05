import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {fixtureDefinitions,inventoryInstance,installInventory} from './helpers/nc06-source-fixtures.mjs';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';

test('NC6 fixture sources pin printed Quick, Health Potion and Entangling without admitting fixture-only identities',()=>{
 const definitions=fixtureDefinitions();
 assert.equal(new Set(definitions.map(d=>d.id)).size,3);
 for(const d of definitions){
  assert.equal(d.fixtureOnly,true);
  assert.match(d.source.rowHash,/^[a-f0-9]{64}$/);
  assert.match(d.source.catalogHash,/^[a-f0-9]{64}$/);
  assert.equal(inventoryExchangeCatalog(d.name),null);
 }
});

async function discover(t,items){
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',
  additionalNpcs:[{actorId:'second',profileRef:'adversary:pale-court-fixer'}],
  pairwiseRanges:[{first:'pc',second:'second',band:'Melee'}]});
 const second=f.observeTarget('second');
 installInventory(f,items);
 const source=await f.authoredSource('pc','I attack both figures if my equipment permits it.');
 const before=f.rules.readPcLife('c','pc');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const options=authority.context(source).operations;
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 assert.doesNotMatch(JSON.stringify(options),/PRIVATE_NPC_CANARY|PRIVATE_NPC_second/);
 return {f,source,second,options};
}
function extraTargetOptions(options,name){
 return options.filter(({action:a})=>a.kind==='attack.npc'&&a.parameters.weapon===name&&
  (a.parameters.additional_target||a.parameters.additional_targets?.length||a.parameters.secondary==='subset'));
}

test('NC6 printed Quick discovery is eligible but a renamed unadmitted copy receives no Quick option',async t=>{
 const [quick]=fixtureDefinitions();
 const valid=inventoryInstance(quick);
 const {options}=await discover(t,[valid]);
 assert.ok(extraTargetOptions(options,valid.name).length,'positive printed control');
 const renamed=inventoryInstance(quick,{renamed:true});
 const other=await discover(t,[renamed]);
 assert.equal(extraTargetOptions(other.options,renamed.name).length,0);
});

test('NC6 source authority: imported Katana burden mismatch cannot grant Quick',async t=>{
 const [quick]=fixtureDefinitions();
 // Same printed name and damage, but mismatched burden; exercise imported IDs,
 // not just acquired:* items which already take the exact-source guard.
 const forged=inventoryInstance(quick,{id:'imported:katana',hands:1});
 const {options}=await discover(t,[forged]);
 assert.equal(extraTargetOptions(options,forged.name).length,0,
  'reviewed ownership does not authorize a forged printed profile');
});

test('NC6 Entangling discovery requires the actual secondary source rather than its copied feature text',async t=>{
 const [, ,entangling]=fixtureDefinitions();
 const dagger={...inventoryExchangeCatalog('Dagger'),id:'nc06-dagger',equipped:true};
 const optionsFor=async wire=>(await discover(t,[dagger,wire])).options.filter(({action:a})=>
  a.kind==='attack.npc'&&a.parameters.weapon==='Dagger'&&a.parameters.success_condition==='Vulnerable');
 assert.ok((await optionsFor(inventoryInstance(entangling))).length,'positive printed control');
 assert.equal((await optionsFor(inventoryInstance(entangling,{renamed:true}))).length,0);
});

test('NC6 Health Potion fixed-input registered recovery has private owner control and durable replay',async t=>{
 const [,recovery]=fixtureDefinitions();
 const f=await nativeFeatureUseFixture(t,{hpMarked:2,stressMarked:3,hope:3});
 const root=f.f,printed=inventoryInstance(recovery,{id:'printed',quantity:2}),
  renamed=inventoryInstance(recovery,{id:'unadmitted',renamed:true});
 installInventory(f,[printed,renamed]);
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const draws=[];
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=sides=>{assert.equal(sides,4);draws.push(sides);return 4;};
 const source=await f.authoredSource('pc','I drink my Health Potion.');
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const choices=history[0].toolResults[0].result.operations.filter(v=>v.action.kind==='equipment.offer_consume');
   assert.ok(choices.every(v=>v.action.parameters.item!=='unadmitted'));
   const {reason,...proposal}=choices.find(v=>v.action.parameters.item==='printed');
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The vial remains in your hand.',materialClaims:[]};
 }};
 f.restart();
 const state=()=>f.rules.readPcLife('c','pc');
 const inventory=()=>f.options.readActorSnapshot('c','pc').data.inventory;
 const before=structuredClone(state()),initialInventory=structuredClone(inventory());
 const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',
  author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 const notice=root.sent.find(m=>m.content?.startsWith('Use one Health Potion?'));
 assert.ok(notice);assert.equal(notice.channelId,'private');
 assert.deepEqual(draws,[]);assert.deepEqual(state(),before);assert.deepEqual(inventory(),initialInventory);
 function click(user,id){root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',
  user:{id:user,bot:false},message:notice,customId:notice.components[0].components[0].custom_id,
  isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)});}
 click('other','nc06-rejected');await root.root.drain();
 assert.equal(root.errors.length,1);root.errors.length=0;
 assert.deepEqual(draws,[]);assert.deepEqual(state(),before);assert.deepEqual(inventory(),initialInventory);
 click('u','nc06-recovery');await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.deepEqual(draws,[4]);assert.equal(state().defenses.hp.current,0);
 assert.deepEqual(state().life.stress,before.life.stress);assert.deepEqual(state().hope,before.hope);
 assert.equal(inventory().find(v=>v.id==='printed').quantity,1);
 assert.equal(inventory().find(v=>v.id==='unadmitted').quantity,1);
 const after=structuredClone(state()),afterInventory=structuredClone(inventory());
 f.restart();click('u','nc06-recovery');await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.deepEqual(draws,[4]);assert.deepEqual(state(),after);assert.deepEqual(inventory(),afterInventory);
});
