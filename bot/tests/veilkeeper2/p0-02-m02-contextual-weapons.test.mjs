import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {equipmentContextualRollOptions} from '../../src/v2/rules/narrative-equipment-use.js';

import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {acquiredWeaponEquipQualified,sheetWeapons,pcWeaponDamage,attackPreRollPayment} from '../../src/v2/rules/pc-attack.js';
const cases=[['Fire Axe','I use my Fire Axe to breach the mundane wooden door.'],['Compact Pistol','I hide my Compact Pistol in my clothing during the routine search.']];
test('contextual equipment options are exact carried source profiles, not arbitrary bonuses',()=>{
 for(const [name,text] of cases){
  const item={...inventoryExchangeCatalog(name),id:'gear',equipped:false,quantity:1};
  const [option]=equipmentContextualRollOptions([item],text);
  assert.equal(option.advantage,1);
  assert.equal(option.itemId,item.id);
  assert.equal(acquiredWeaponEquipQualified(item),true);
  assert.equal(acquiredWeaponEquipQualified({...item,features:['Invented']}),false);
  for(const bad of [{...item,damage_die:20},{...item,features:['Invented']},{...item,tier:4}])assert.deepEqual(equipmentContextualRollOptions([bad],text),[]);
  for(const inventory of [[],[{...item,storage:'stowed'}],[{...item,active:false}],[{...item,quantity:0}],[item,item],[{...item,category:'consumable'}]])assert.deepEqual(equipmentContextualRollOptions(inventory,text),[]);
  // The GM, not a display-name match, decides whether a declaration is the printed task.
  assert.deepEqual(equipmentContextualRollOptions([item]),equipmentContextualRollOptions([item],'An indirect attempt that never names the item.'));
 }
});
for(const [name,declaration] of cases)test(name+' uses owner-confirmed ordinary advantage and no invented resource cost',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,original=root.repository.getCharacter;
 const item={...inventoryExchangeCatalog(name),id:'gear',equipped:false,quantity:1};
 root.repository.getCharacter=id=>{const pc=original(id);return id==='pc'?{...pc,data:{...pc.data,inventory:[item]}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc',declaration),event=f.options.sourceAuthority.eventForReference(source.id);
 let draws=0,outcome;
 const faces=[10,2,5],stakes='Success completes the declared task; failure leaves it incomplete.';
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[draws++];
 root.rootOptions.provider={async generate(p){
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='native_intent_adjudication'){
   const option=p.context.options.find(v=>v.kind==='equipment.roll_context');
   assert.ok(option);assert.equal(option.parameters.item,'gear');
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration,distance:null,bands:[],trait:'Instinct',difficulty:15,stakes})};
  }
  if(p.context.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(p.context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(p.context.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(p.context.purpose==='post_roll_consequence'){outcome=p.context.outcome;return {text:'The declared task succeeds.',materialClaims:[]};}
  assert.equal(p.context.native_intent_resolution.status,'awaiting_roll');
  assert.equal(p.context.native_intent_resolution.receipt.advantage,1);
  return {text:'The outcome is uncertain.',materialClaims:[]};
 }};
 f.restart();
 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:declaration,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);const q=plan.prospectiveRequest.id;
 assert.equal(plan.prospectiveRequest.advantage,1);assert.equal(plan.prospectiveRequest.termProof.modifiers.filter(m=>m.stackKey==='equipment:context-odds').length,1);
 assert.equal(draws,0);
 const notice=root.sent.at(-1);assert.match(notice.content,/Advantage applies/);notice.createdTimestamp=10000;
 const choice={id:'gear-roll-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async body=>root.replies.push(body)};
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(draws,3);assert.equal(outcome.total,19);assert.equal(outcome.success,true);
 const result=f.rules.readNativeOwnerActionIntrinsic('c',q);assert.equal(result.effectRef,null);assert.equal(result.result.success,true);
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory[0].quantity,1);
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,3);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),result);
});

test('contextual weapon features never become combat attack modifiers or costs',()=>{
 for(const [name] of cases){
  const item={...inventoryExchangeCatalog(name),id:'acquired:contextual',equipped:true};
  const weapon=sheetWeapons({inventory:[item]}).find(w=>w.name===name);
  assert.ok(weapon);
  assert.deepEqual(weapon.features,[]);
  assert.equal(attackPreRollPayment({weapon}),null);
  let draws=0;
  const damage=pcWeaponDamage(weapon,1,false,()=>{draws++;return 4;});
  assert.equal(draws,1);assert.equal(damage.total,4+item.damage_modifier);
 }
});