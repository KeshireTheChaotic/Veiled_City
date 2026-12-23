import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {acquiredWeaponEquipQualified, sheetWeapons, weaponUseEligible} from '../../src/v2/rules/pc-attack.js';
import {planNarrativeEquipmentUse,narrativeEquipmentProfile} from '../../src/v2/rules/narrative-equipment-use.js';
const entries=['Cane Sword','Retractable Saber','Sword of Light & Flame'];
test('SRD pp. 58,61,65: all printed narrative weapons qualify for acquisition and non-consuming use',()=>{
 for(const [i,name] of entries.entries()){
  const item={...inventoryExchangeCatalog(name),id:'weapon',equipped:true};
  assert.equal(acquiredWeaponEquipQualified({...item,equipped:false}),true,name);
  assert.equal(weaponUseEligible({},sheetWeapons({inventory:[item]})[0]),true,name);
  const plan=planNarrativeEquipmentUse([item],item.id,'I use my '+name+'.');
  assert.deepEqual(plan.inventoryAfter,[item]);
  assert.equal(plan.fieldUse.consume,false);
  assert.equal(plan.fieldUse.page,[58,61,65][i]);
  assert.equal(plan.fieldUse.effect,item.feature);
  for(const bad of [{...item,equipped:false},{...item,damage_modifier:99},{...item,features:[]},{...item,disposition:'thrown'}])assert.throws(()=>planNarrativeEquipmentUse([bad],item.id,name),/Exact/);
  assert.throws(()=>planNarrativeEquipmentUse([item,item],item.id,name),/Exact/);
  assert.throws(()=>planNarrativeEquipmentUse([item],item.id,' '),/Exact/);
  // An indirect declaration still binds the exact equipped instance; the GM and owner confirm it.
  assert.equal(planNarrativeEquipmentUse([item],item.id,'I use the blade at my hip.').fieldUse.itemId,item.id);
 }
 assert.equal(narrativeEquipmentProfile('Singing Sword'),null);
});
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
test('SRD narrative weapon profiles share the delivered owner confirmation and durable inventory ledger',async t=>{
 for(const [i,name] of entries.entries()) await t.test(name,async t=>{
 const f=await nativeFeatureUseFixture(t,{level:10}),root=f.f,getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{
  const pc=getCharacter(id);
  return id==='pc'?{...pc,data:{...pc.data,inventory:[{...inventoryExchangeCatalog(name),id:'gear-'+i,equipped:true,quantity:1}]}}:pc;
 };
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 let source,target;
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Narrative use must not draw dice');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'}; 
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'}; 
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'}; 
  if(!history?.length)return {toolCalls:[{id:'gear-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const packet=history[0].toolResults[0].result;
   const previous=0;
   assert.equal((packet.equipment_uses??[]).length,previous);
   for(const use of packet.equipment_uses??[])assert.equal(use.status,'use_recorded_not_current_effect');
   const options=packet.operations.filter(v=>v.action.kind==='equipment.offer_use');
   assert.equal(options.length,1);
   const {reason,...proposal}=options[0];
   assert.equal(proposal.action.parameters.item,target);
   assert.match(reason,/confirmation only records use/);
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'gear-offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The equipment is within reach.',materialClaims:[]};
 }};
 f.restart();
 const pools=()=>f.rules.readPcLife('c','pc'),before=pools();
 const inventory=()=>f.options.readActorSnapshot('c','pc').data.inventory;
 {
  target='gear-'+i;
  source=await f.authoredSource('pc','I use my '+name+'.');
  const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
  await root.root.drain();
  assert.deepEqual(root.errors,[]);
  const notice=root.sent.slice(start).find(m=>m.content?.startsWith('Use '+('')+name+'?'));
  assert.ok(notice);
  assert.equal(inventory().find(v=>v.id===target).quantity,1);
  const choice={id:'use-gear-'+i,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
  if(i===0){
   root.client.emit('interactionCreate',{...choice,id:'wrong-gear-owner',user:{id:'other',bot:false}});
   await root.root.drain();
   assert.equal(root.errors.length,1);
   root.errors.length=0;
   assert.equal(inventory().find(v=>v.id===target).quantity,1);
  }
  root.client.emit('interactionCreate',choice);
  await root.root.drain();
  assert.deepEqual(root.errors,[]);
  assert.match(root.replies.at(-1).content,/Use recorded/);
  assert.equal(inventory().find(v=>v.id===target).quantity,1);
  assert.deepEqual(pools(),before);
  const uses=f.rules.readEquipmentUseHistory('c','pc',source.scene,'u');
  assert.equal(uses[0].name,name);
  assert.equal(uses[0].consumed,false);
  assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc',source.scene,'other'),[]);
  assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc','other','u'),[]);
  f.restart();
  root.client.emit('interactionCreate',choice);
  await root.root.drain();
  assert.deepEqual(root.errors,[]);
  assert.equal(inventory().find(v=>v.id===target).quantity,1);
 }
 });
});

