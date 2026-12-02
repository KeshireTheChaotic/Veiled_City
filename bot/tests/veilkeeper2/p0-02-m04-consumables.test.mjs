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
   item('excess','Armor Stitcher',5),item('unimplemented','Stride Potion',1)
  ].filter(entry=>entry.id!=='excess'||overLimit)}};
 };
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 let overLimit=true,source,item,amount;
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Immediate pool consumables do not draw dice');};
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
});
