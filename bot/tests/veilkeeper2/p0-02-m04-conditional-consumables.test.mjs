import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {planConsumable} from '../../src/v2/rules/srd-consumable-effects.js';

test('SRD pp. 53,81 Sun Tree Sap uses exactly one die and applies the printed outcome for every face',()=>{
 const pc={hope:{hope:4,cap:4,revision:1},life:{status:'active',stress:{current:5,max:6},revision:1},defenses:{hp:{current:5,max:6},armorSlots:{current:1,max:3},revision:1}};
 const preview=planConsumable('Sun Tree Sap',null,pc);assert.equal(preview.draw.expression,'1d6');
 for(let face=1;face<=6;face++){
  let draws=0;const plan=planConsumable('Sun Tree Sap',null,pc,sides=>{assert.equal(sides,6);draws++;return face;});
  assert.equal(draws,1);assert.equal(plan.roll.total,face);
  if(face===1){assert.deepEqual(plan.plans.hopeCap,{before:4,after:3,delta:-1});assert.equal(plan.after.hope.hope,3);}
  else if(face<=4){assert.equal(plan.after.life.stress.current,2);assert.equal(plan.after.defenses.hp.current,5);}
  else{assert.equal(plan.after.defenses.hp.current,3);assert.equal(plan.after.life.stress.current,5);}
 }
 const terminal=planConsumable('Sun Tree Sap',null,{...pc,hope:{hope:1,cap:1,revision:1}},()=>1);
 assert.equal(terminal.journeyEnded,true);assert.equal(terminal.after.hope.cap,0);assert.equal(terminal.after.hope.hope,0);
 assert.throws(()=>planConsumable('Sun Tree Sap',null,pc,()=>7),/out of range/);
});

for(const [cap,face] of [[4,1],[4,3],[4,5],[1,1]]){
 test('Sun Tree Sap owner confirmation and durable outcome: Hope cap '+cap+', die '+face,async t=>{
  const f=await nativeFeatureUseFixture(t,{hope:cap,hopeCap:cap,hpMarked:4,stressMarked:4}),root=f.f,getCharacter=root.repository.getCharacter;
  root.repository.getCharacter=id=>{const pc=getCharacter(id);return id==='pc'?{...pc,data:{...pc.data,inventory:[{id:'sap',name:'Sun Tree Sap',category:'consumable',quantity:2}]}}:pc;};
  for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
  let draws=0;
  root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=sides=>{assert.equal(sides,6);draws++;return face;};
  const source=await f.authoredSource('pc','I drink my Sun Tree Sap.');
  root.rootOptions.provider={async generate({context,history}){
   if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
   if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
   if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
   if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
   if(history.length===1){
    const {reason,...proposal}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_consume'&&v.action.parameters.item==='sap');
    assert.match(reason,/ends your journey/);
    proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
    return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
   }
   return {text:'The sap is ready.',materialClaims:[]};
  }};
  f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id),before=f.rules.readPcLife('c','pc');
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();
  assert.deepEqual(root.errors,[]);const notice=root.sent.find(m=>m.content?.startsWith('Use one Sun Tree Sap?'));assert.ok(notice,JSON.stringify(root.sent));assert.match(notice.content,/ends your journey/);assert.equal(draws,0);
  const choice={id:'sap-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,1);
  const after=f.rules.readPcLife('c','pc'),data=f.options.readActorSnapshot('c','pc');
  assert.equal(data.data.inventory.find(v=>v.id==='sap').quantity,1);
  assert.match(root.replies.at(-1).content,new RegExp('Rolled '+face));
  if(face===1){assert.equal(after.hope.cap,cap-1);assert.equal(after.hope.hope,cap-1);assert.match(root.replies.at(-1).content,/Gain 1 scar/);}
  if(face===3)assert.equal(after.life.stress.current,before.life.stress.current-3);
  if(face===5)assert.equal(after.defenses.hp.current,before.defenses.hp.current-2);
  if(cap===1){assert.equal(after.life.status,'dead');assert.equal(after.life.deathState.status,'journey_ended');assert.match(root.replies.at(-1).content,/journey ends/);assert.equal(f.options.sourceAuthority.revalidate(source),false);}
  // The fixture's live source reauthentication correctly fails for a dead PC.
  if(cap===1)root.restart();else f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,1);assert.deepEqual(f.rules.readPcLife('c','pc'),after);
 });
}
