import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {planConsumable} from '../../src/v2/rules/srd-consumable-effects.js';

test('immediate consumable plans cap Hope and validate exact owner choices and costs',()=>{
 const pc={hope:{hope:5,cap:6,revision:1},life:{stress:{current:2,max:6},revision:1},
  defenses:{hp:{current:1,max:6},armorSlots:{current:3,max:4},revision:1}};
 assert.deepEqual(planConsumable('Varik Leaves',null,pc).plans,{hope:{before:5,after:6,delta:1}});
 assert.deepEqual(planConsumable('Snap Powder',null,pc).plans,{stress:{before:2,after:3,delta:1},hp:{before:1,after:0,delta:-1}});
 assert.deepEqual(planConsumable('Armor Stitcher',2,pc).plans,{hope:{before:5,after:3,delta:-2},armor:{before:3,after:1,delta:-2}});
 assert.throws(()=>planConsumable('Armor Stitcher',4,pc),/owner amount/);
 assert.throws(()=>planConsumable('Varik Leaves',2,pc),/owner amount/);
 assert.throws(()=>planConsumable('Snap Powder',null,{...pc,life:{stress:{current:6,max:6}}}),/capacity/);
 assert.throws(()=>planConsumable('Unknown',null,pc),/supported consumable/);
 for(const [name,resource,bonus] of [
  ['Minor Health Potion','hp',0],['Health Potion','hp',1],['Major Health Potion','hp',2],
  ['Minor Stamina Potion','stress',0],['Stamina Potion','stress',1],['Major Stamina Potion','stress',2]
 ]){
  assert.deepEqual(planConsumable(name,null,pc).draw,{expression:'1d4'+(bonus?`+${bonus}`:''),clear:resource});
  const settled=planConsumable(name,null,pc,sides=>{assert.equal(sides,4);return 3;});
  assert.equal(settled.roll.total,3+bonus);
  assert.equal(settled.plans[resource].after,0);
 }
});

test('Featherstep’s private offer and committed reply show the tier bonus and its rest duration',async t=>{
 const f=await nativeFeatureUseFixture(t,{level:5}),root=f.f;
 const original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{
  const pc=original(id);
  return id!=='pc'?pc:{...pc,data:{...pc.data,evasion:10,
   inventory:[{id:'potion',name:'Featherstep Potion',category:'consumable',quantity:1}]}};
 };
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Featherstep must not draw dice');};
 const source=await f.authoredSource('pc','I drink my Featherstep Potion.');
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const {reason,...proposal}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_consume'&&v.action.parameters.item==='potion');
   assert.match(reason,/Gain \+3 Evasion until your next rest/);
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  return {text:'The vial is ready.',materialClaims:[]};
 }};
 f.restart();
 const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();
 const notice=root.sent.find(m=>m.content?.startsWith('Use one Featherstep Potion?'));
 assert.deepEqual(root.errors,[]);
 assert.match(notice.content,/Gain \+3 Evasion until your next rest/);
 assert.equal(f.options.readActorSnapshot('c','pc').data.evasion,10);
 const choice={id:'drink-featherstep',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},
  message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
 root.client.emit('interactionCreate',choice);
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 assert.match(root.replies.at(-1).content,/Gain \+3 Evasion until your next rest/);
 assert.equal(f.options.readActorSnapshot('c','pc').data.evasion,13);
});

for(const [name,rolled] of [['Feast of Xuria',true],['Godling’s Pomelo',false]])test(`an owner-confirmed ${name} clears both pools exactly once`,async t=>{
 const f=await nativeFeatureUseFixture(t,{hpMarked:3,stressMarked:4,hope:5}),root=f.f;
 const getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{
  const pc=getCharacter(id);
  return id==='pc'?{...pc,data:{...pc.data,inventory:[{id:'food',name,category:'consumable',quantity:2}]}}:pc;
 };
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const source=await f.authoredSource('pc',`I eat a ${name}.`);
 root.rootOptions.nativeFeatureRollsEnabled=true;
 let draws=0;
 root.rootOptions.rng=sides=>{assert.equal(sides,4);draws++;return 3;};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'feast-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const {reason,...proposal}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_consume'&&v.action.parameters.item==='food');
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'feast-offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The food is on the table.',materialClaims:[]};
 }};
 f.restart();
 const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 const notice=root.sent.find(m=>m.content?.startsWith(`Use one ${name}?`));
 assert.match(notice.content,rolled?/Clear all HP and Stress\. Roll 1d4 to gain Hope/:/Clear 4 Stress\. Clear 3 HP/);
 const pools=()=>f.rules.readPcLife('c','pc');
 const stack=()=>f.options.readActorSnapshot('c','pc').data.inventory.find(item=>item.id==='food').quantity;
 assert.equal(draws,0);
 assert.equal(pools().defenses.hp.current,3);
 assert.equal(pools().life.stress.current,4);
 assert.equal(stack(),2);
 const choice={id:'eat-feast',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},
  message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
 root.client.emit('interactionCreate',choice);
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 assert.equal(draws,Number(rolled));
 assert.equal(pools().defenses.hp.current,0);
 assert.equal(pools().life.stress.current,0);
 assert.equal(pools().hope.hope,rolled?6:5);
 assert.equal(stack(),1);
 const after=pools();
 f.restart();
 root.client.emit('interactionCreate',choice);
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 assert.equal(draws,Number(rolled));
 assert.equal(stack(),1);
 assert.deepEqual(pools(),after);
});

test('the exact delivered private owner choice consumes once and commits its existing pools together',async t=>{
 const f=await nativeFeatureUseFixture(t,{armorMarked:3,hpMarked:2,hope:5}),root=f.f;
 const getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{
  const character=getCharacter(id);
  if(id!=='pc')return character;
  const item=(id,name,quantity)=>({id,name,quantity,category:'consumable'});
  return {...character,data:{...character.data,inventory:[
   item('leaves','Varik Leaves',2),item('powder','Snap Powder',1),item('stitcher','Armor Stitcher',1),
   item('excess','Armor Stitcher',5),item('unimplemented','Potion of Stability',1),
   item('healing','Major Health Potion',2),item('stamina','Stamina Potion',1)
  ].filter(entry=>entry.id!=='excess'||overLimit)}};
 };
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 let overLimit=true,expectHeld=false,source,item,amount,draws=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=sides=>{
  assert.equal(sides,4);
  return [3,2,0][draws++];
 };
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'consumable-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const choices=history[0].toolResults[0].result.operations.filter(v=>v.action.kind==='equipment.offer_consume');
   assert.ok(choices.every(v=>v.action.parameters.item!=='unimplemented'&&(!overLimit||!['stitcher','excess'].includes(v.action.parameters.item))));
   if(overLimit)return {text:'Your pack is beside you.',materialClaims:[]};
   const option=choices.find(v=>v.action.parameters.item===item&&v.action.parameters.amount===amount);
   if(expectHeld){assert.equal(option,undefined);return {text:'The vial remains in your pack.',materialClaims:[]};}
   assert.ok(option);
   const {reason,...proposal}=option;
   proposal.action.parameters={...proposal.action.parameters,pressure:'pressured',declaration:source.text};
   return {toolCalls:[{id:'consumable-offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'Your pack is within reach.',materialClaims:[]};
 }};
 f.restart();
 const equipmentButtons=()=>root.sent.filter(m=>m.components?.some(row=>row.components.some(button=>button.custom_id.startsWith('vk2swap:'))));
 const inventory=()=>f.options.readActorSnapshot('c','pc').data.inventory;
 const pools=()=>f.rules.readPcLife('c','pc');
 async function offer(target,spend,text){
  item=target;
  amount=spend;
  source=await f.authoredSource('pc',text);
  const origin=f.options.sourceAuthority.eventForReference(source.id),count=equipmentButtons().length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
  await root.root.drain();
  assert.deepEqual(root.errors,[]);
  return equipmentButtons()[count];
 }
 async function accept(notice,id,owner='u'){
  root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',user:{id:owner,bot:false},
   message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},
   editReply:async payload=>root.replies.push(payload)});
  await root.root.drain();
 }
 const before=pools();
 assert.equal(await offer('stitcher',2,'I use the Armor Stitcher for 2 Hope.'),undefined);
 assert.deepEqual(pools(),before);
 overLimit=false;
 const leaves=await offer('leaves',null,'I eat my Varik Leaves.');
 assert.match(leaves.content,/Use one Varik Leaves\? Gain 1 Hope/);
 await accept(leaves,'another-owner-use','other');
 assert.equal(root.errors.length,1);
 root.errors.length=0;
 assert.deepEqual(pools(),before);
 assert.equal(inventory().find(entry=>entry.id==='leaves').quantity,2);
 await accept(leaves,'use-leaves');
 assert.deepEqual(root.errors,[]);
 assert.equal(pools().hope.hope,6);
 assert.equal(inventory().find(entry=>entry.id==='leaves').quantity,1);
 assert.ok(root.replies.some(reply=>reply.content==='Used one Varik Leaves. Gain 1 Hope. 1 left in this stack.'));
 f.restart();
 await accept(leaves,'use-leaves');
 assert.deepEqual(root.errors,[]);
 await accept(leaves,'second-use-same-offer');
 assert.equal(root.errors.length,1);
 assert.match(root.errors[0].message,/stale/);
 root.errors.length=0;
 assert.equal(pools().hope.hope,6);
 assert.equal(inventory().find(entry=>entry.id==='leaves').quantity,1);
 const powder=await offer('powder',null,'I use Snap Powder now.');
 assert.match(powder.content,/Mark 1 Stress\. Clear 1 HP/);
 await accept(powder,'use-powder');
 assert.deepEqual(root.errors,[]);
 assert.equal(pools().life.stress.current,before.life.stress.current+1);
 assert.equal(pools().defenses.hp.current,before.defenses.hp.current-1);
 assert.equal(inventory().some(entry=>entry.id==='powder'),false);
 const stitcher=await offer('stitcher',2,'I press the Armor Stitcher against the seam and spend 2 Hope.');
 assert.match(stitcher.content,/Spend 2 Hope\. Clear 2 Armor/);
 await accept(stitcher,'use-stitcher');
 assert.deepEqual(root.errors,[]);
 assert.equal(pools().hope.hope,4);
 assert.equal(pools().defenses.armorSlots.current,1);
 assert.equal(inventory().some(entry=>entry.id==='stitcher'),false);
 assert.equal(draws,0);
 const health=await offer('healing',null,'I drink one of my Major Health Potions.');
 assert.match(health.content,/Roll 1d4\+2 to clear HP/);
 assert.equal(draws,0);
 await accept(health,'health-roll');
 assert.deepEqual(root.errors,[]);
 assert.equal(draws,1);
 assert.equal(pools().defenses.hp.current,0);
 assert.equal(inventory().find(entry=>entry.id==='healing').quantity,1);
 assert.ok(root.replies.some(reply=>reply.content==='Used one Major Health Potion. Rolled 5 (1d4+2, die 3). Clear 1 HP. 1 left in this stack.'));
 f.restart();
 await accept(health,'health-roll');
 assert.deepEqual(root.errors,[]);
 assert.equal(draws,1);
 const stamina=await offer('stamina',null,'I drink the Stamina Potion.');
 assert.match(stamina.content,/Roll 1d4\+1 to clear Stress/);
 await accept(stamina,'stamina-roll');
 assert.deepEqual(root.errors,[]);
 assert.equal(draws,2);
 assert.equal(pools().life.stress.current,0);
 assert.equal(inventory().some(entry=>entry.id==='stamina'),false);
 const invalid=await offer('healing',null,'I drink my remaining Major Health Potion.');
 const beforeInvalid=pools();
 await accept(invalid,'invalid-die');
 assert.equal(root.errors.length,1);
 assert.match(root.errors[0].message,/die out of range/);
 root.errors.length=0;
 assert.equal(draws,3);
 assert.deepEqual(pools(),beforeInvalid);
 assert.equal(inventory().find(entry=>entry.id==='healing').quantity,1);
 f.restart();
 expectHeld=true;
 assert.equal(await offer('healing',null,'I try to drink that same Major Health Potion again.'),undefined);
 assert.equal(draws,3);
 assert.deepEqual(pools(),beforeInvalid);
});
