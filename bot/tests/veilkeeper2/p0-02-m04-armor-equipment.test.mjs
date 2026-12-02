import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

test('private Armor changes preserve each piece’s marks and project active defenses after restart',async t=>{
 const f=await nativeFeatureUseFixture(t,{armorMarked:2}),root=f.f;
 const getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{
  const character=getCharacter(id);
  if(id!=='pc')return character;
  return {...character,data:{...character.data,evasion:10,thresholds:{major:8,severe:15},inventory:[
   {category:'armor',id:'leather',name:'Leather Armor',tier:1,equipped:true},
   {category:'armor',id:'chain',name:'Chainmail Armor',tier:1,equipped:false,storage:'stowed',marked_slots:1},
   {category:'armor',id:'higher',name:'Advanced Gambeson Armor',tier:3,equipped:false,storage:'stowed'},
   {category:'armor',id:'dynamic',name:'Full Plate Armor',tier:1,equipped:false,storage:'stowed'}
  ]}};
 };
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Armor changes do not draw dice');};
 let source,item,pressure='calm';
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'armor-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const choices=history[0].toolResults[0].result.operations.filter(v=>v.action.kind==='equipment.offer_armor');
   assert.ok(choices.every(v=>!['higher','dynamic'].includes(v.action.parameters.item)));
   const option=choices.find(v=>v.action.parameters.item===item);
   assert.ok(option);
   const {reason,...proposal}=option;
   proposal.action.parameters={...proposal.action.parameters,pressure,declaration:source.text};
   return {toolCalls:[{id:'armor-offer',name:'action_propose',arguments:proposal}]};
  }
  if(pressure==='calm')assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The armor stand is beside the door.',materialClaims:[]};
 }};
 f.restart();
 const equipmentButtons=()=>root.sent.filter(m=>m.components?.some(row=>row.components.some(button=>button.custom_id.startsWith('vk2swap:'))));
 const snapshot=()=>f.options.readActorSnapshot('c','pc').data;
 const defenses=()=>f.rules.readPcLife('c','pc').defenses;
 async function offer(target,text){
  item=target;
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
 const before=defenses(),lifeBefore=f.rules.readPcLife('c','pc').life;
 pressure='pressured';
 assert.equal(await offer('chain','I try to put the chainmail on while the guard rushes me.'),undefined);
 assert.deepEqual(defenses(),before);
 pressure='calm';
 const chain=await offer('chain','I trade my leather for the chainmail on the armor stand.');
 assert.match(chain.content,/Equip Chainmail Armor and stow Leather Armor/);
 await accept(chain,'wrong-owner','other');
 assert.equal(root.errors.length,1);
 root.errors.length=0;
 assert.deepEqual(defenses(),before);
 await accept(chain,'equip-chain');
 assert.deepEqual(root.errors,[]);
 assert.deepEqual(defenses().armorSlots,{current:1,max:4});
 assert.deepEqual(defenses().hp,before.hp);
 assert.deepEqual(f.rules.readPcLife('c','pc').life,lifeBefore);
 assert.equal(defenses().revision,before.revision+1);
 assert.deepEqual(snapshot().thresholds,{major:9,severe:17});
 assert.equal(snapshot().evasion,9);
 assert.equal(snapshot().inventory.find(i=>i.id==='leather').marked_slots,2);
 f.restart();
 await accept(chain,'equip-chain');
 assert.deepEqual(root.errors,[]);
 assert.equal(defenses().revision,before.revision+1);
 const unarmored=await offer(null,'I take off the chainmail and leave it on the armor stand.');
 assert.match(unarmored.content,/Unequip and stow Chainmail Armor/);
 await accept(unarmored,'stow-chain');
 assert.deepEqual(root.errors,[]);
 assert.deepEqual(defenses().armorSlots,{current:0,max:0});
 assert.deepEqual(snapshot().thresholds,{major:2,severe:4});
 assert.equal(snapshot().evasion,10);
 const leather=await offer('leather','I put my old leather armor back on from the stand.');
 await accept(leather,'equip-leather');
 assert.deepEqual(root.errors,[]);
 assert.deepEqual(defenses().armorSlots,{current:2,max:3});
 assert.deepEqual(snapshot().thresholds,{major:8,severe:15});
 assert.equal(snapshot().inventory.find(i=>i.id==='chain').marked_slots,1);
});
