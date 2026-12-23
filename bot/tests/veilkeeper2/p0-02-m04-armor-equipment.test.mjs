import test from 'node:test';
import assert from 'node:assert/strict';
import {armorProfile,armorStats,projectArmorDefense} from '../../src/v2/rules/srd-armor-profiles.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

test('private Armor changes preserve marks and equipped Mnemonic uses the private recall control',async t=>{
 const f=await nativeFeatureUseFixture(t,{armorMarked:2}),root=f.f;
 const getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{
  const character=getCharacter(id);
  if(id!=='pc')return character;
  return {...character,data:{...character.data,domains:['Hex'],domain_cards:[{name:'Jinx',domain:'Hex',active:false}],
   traits:{Agility:2,Finesse:1,Strength:0,Presence:0,Instinct:0,Knowledge:0},evasion:10,thresholds:{major:8,severe:15},inventory:[
   {category:'armor',id:'leather',name:'Leather Armor',tier:1,equipped:true},
   {category:'armor',id:'chain',name:'Chainmail Armor',tier:1,equipped:false,storage:'stowed',marked_slots:1},
   {category:'armor',id:'higher',name:'Advanced Gambeson Armor',tier:3,equipped:false,storage:'stowed'},
   {category:'armor',id:'dynamic',name:'Banded Armor',tier:1,equipped:false,storage:'stowed'},
   {category:'armor',id:'plate',name:'Full Plate Armor',tier:1,equipped:false,storage:'stowed'},
   {category:'armor',id:'streetwear',name:'Reinforced Streetwear',tier:1,equipped:false,storage:'stowed',marked_slots:1},
   {category:'armor',id:'robes',name:'Enchanter’s Robes',tier:2,equipped:false,storage:'stowed'}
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
   const isRecall=item==='recall';
   const choices=history[0].toolResults[0].result.operations.filter(v=>v.action.kind===(isRecall?'equipment.offer_recall':'equipment.offer_armor'));
   // SRD p. 72: Bulky is now qualified by the shared Severe Stress rider.
   assert.ok(choices.every(v=>v.action.parameters.item!=='higher'));
   if(!isRecall)assert.ok(choices.some(v=>v.action.parameters.item==='dynamic'));
   if(isRecall)assert.equal(choices.length,2);
   const option=choices.find(v=>isRecall?v.action.parameters.recall_waiver==='armor':v.action.parameters.item===item);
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
 const street=await offer('streetwear','I put on my Reinforced Streetwear.');
 await accept(street,'equip-streetwear');
 assert.deepEqual(root.errors,[]);
 assert.deepEqual(defenses().armorSlots,{current:1,max:3});
 assert.deepEqual(snapshot().thresholds,{major:7,severe:13});
 assert.equal(snapshot().evasion,11);
 const plate=await offer('plate','I equip my Full Plate Armor.');
 await accept(plate,'equip-plate');
 assert.deepEqual(root.errors,[]);
 assert.equal(snapshot().traits.Agility,1);
 assert.equal(snapshot().evasion,8);
 assert.deepEqual(snapshot().thresholds,{major:10,severe:19});
 f.restart();
 assert.equal(snapshot().traits.Agility,1);
 const returnStreet=await offer('streetwear','I change back to Reinforced Streetwear.');
 await accept(returnStreet,'return-streetwear');
 assert.deepEqual(root.errors,[]);
 assert.equal(snapshot().traits.Agility,2);
 assert.equal(snapshot().evasion,11);
 assert.deepEqual(defenses().armorSlots,{current:1,max:3});
 const robes=await offer('robes','I put on my Enchanter’s Robes.');
 await accept(robes,'equip-robes');
 assert.deepEqual(root.errors,[]);
 const stress=f.rules.readPcLife('c','pc').life.stress;
 const recall=await offer('recall','I use my robes to recall Jinx without marking Stress.');
 assert.match(recall.content,/once-per-scene Recall Cost waiver/);
 assert.equal(snapshot().domain_cards[0].active,false);
 await accept(recall,'confirm-waived-recall');
 assert.deepEqual(root.errors,[]);
 assert.equal(snapshot().domain_cards[0].active,true);
 assert.deepEqual(f.rules.readPcLife('c','pc').life.stress,stress);
});
test('Veiled City Modern Equipment Armor static profiles use existing level and Evasion projection',()=>{
 const item=(name,tier)=>({name,tier,category:'armor',equipped:true});
 for(const [name,tier,major,severe,score,evasion] of [
 ['Reinforced Streetwear',1,5,11,3,1],['Concealable Vest',1,6,13,3,0],
 ['Tactical Vest',1,7,15,4,-1],['Professional Body Armor',2,9,20,4,0],
 ['Riot Armor',2,11,24,5,-1],['Court Aegis Suit',3,15,36,6,-1]]){
 const equipped={...item(name,tier),id:name};
 const profile=armorProfile(equipped);
 assert.equal(profile.evasion,evasion);
 assert.deepEqual(armorStats(profile,5),{thresholds:{major:major+5,severe:severe+5},slots:score});
 assert.deepEqual(projectArmorDefense({inventory:[],level:5,evasion:10},[equipped],{max:score}),{thresholds:{major:major+5,severe:severe+5},evasion:10+evasion});
 assert.equal(armorProfile({...equipped,tier:4}),null);
 }
 assert.deepEqual(armorProfile(item('Consensus Harness',4)).traits,{Agility:-1});
 // NC2 proposal: base Armor is usable; the optional reaction feature is explicitly held, not executed.
 assert.equal(armorProfile(item('Warded Coat',1)).heldFeature,'Insulated');
});

test('static SRD Armor traits project from the exact baseline without stacking on repeated changes',()=>{
 const item=(name,tier)=>({name,tier,category:'armor',equipped:true,id:name});
 const plate=item('Full Plate Armor',1),scale=item('Scale Mail Armor',1),all=item('Savior Chainmail',4);
 const data={inventory:[plate],level:2,evasion:8,traits:{agility:1,Finesse:1,Strength:0,Instinct:0,Presence:0,Knowledge:0}};
 assert.deepEqual(projectArmorDefense(data,[scale],{max:3}),{thresholds:{major:9,severe:16},evasion:10,traits:{...data.traits,agility:2,Finesse:0}});
 assert.deepEqual(projectArmorDefense(data,[],{max:0}).traits,{...data.traits,agility:2});
 assert.deepEqual(projectArmorDefense(data,[all],{max:8}).traits,{agility:1,Finesse:0,Strength:-1,Instinct:-1,Presence:-1,Knowledge:-1});
 assert.throws(()=>projectArmorDefense({...data,traits:{Agility:1,agility:1}},[scale],{max:3}),/trait baseline/);
});

test('all four printed Enchanted profiles and primary/multiclass source resolution',()=>{
 const data={class:'Wizard',subclass:'School of Knowledge',traits:{Knowledge:3,Instinct:1},multiclass:{class:'Sorcerer',subclass:'Primal Origin'}};
 for(const [name,tier,level,major,severe,score] of [['Mage Robes',1,1,4,10,2],['Improved Mage Robes',2,2,6,15,3],['Advanced Mage Robes',3,5,8,22,4],['Legendary Mage Robes',4,8,10,31,5]]){
  const profile=armorProfile({name,tier,category:'armor'});
  assert.deepEqual(armorStats(profile,level,data),{thresholds:{major:major+level+3,severe:severe+level+3},slots:score});
  assert.deepEqual(armorStats(profile,level,{...data,class:'Guardian',subclass:'Stalwart'}),{thresholds:{major:major+level+1,severe:severe+level+1},slots:score});
  assert.deepEqual(armorStats(profile,level,{...data,class:'Guardian',subclass:'Stalwart',multiclass:null}),{thresholds:{major:major+level,severe:severe+level},slots:score});
  assert.throws(()=>armorStats(profile,level,{...data,subclass:'Unknown'}),/spellcast_subclass_source_unavailable/);
 }
});
