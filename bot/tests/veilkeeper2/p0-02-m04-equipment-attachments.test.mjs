import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {planEquipmentAttachment} from '../../src/v2/rules/equipment-attachment.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {sheetWeapons,pcWeaponDamage,weaponAttackTraitOptions} from '../../src/v2/rules/pc-attack.js';
import {nativeStaticArmorDefense} from '../../src/v2/rules/srd-armor-profiles.js';
import {incomingDamageOutcome} from '../../src/v2/rules/incoming-damage.js';
const stone=(name,id,quantity=1)=>({name,id,category:'item',quantity});
const weapon=(name,id)=>{const {page,house,...profile}=inventoryExchangeCatalog(name);return {...profile,id,equipped:true};};
test('SRD pp. 75-76: attachment uses printed featureless targets and existing damage/Armor rules',()=>{
 const target=weapon('Longsword','blade'),blood=stone('Bloodstone','blood',2),great=stone('Greatstone','great');
 const bloodPlan=planEquipmentAttachment([target,blood,great],'blood','blade');
 assert.equal(bloodPlan.inventoryAfter.find(v=>v.id==='blood').quantity,1);
 assert.deepEqual(sheetWeapons({inventory:bloodPlan.inventoryAfter}).find(v=>v.name==='Longsword').features,['Brutal']);
 assert.throws(()=>planEquipmentAttachment(bloodPlan.inventoryAfter,'great','blade'),/featureless/);
 const greatPlan=planEquipmentAttachment([target,great],'great','blade');
 assert.deepEqual(sheetWeapons({inventory:greatPlan.inventoryAfter}).find(v=>v.name==='Longsword').features,['Powerful']);
 assert.equal(greatPlan.inventoryAfter.length,1);
 const bloodFaces=[10,2,4],greatFaces=[3,6,9];
 assert.equal(pcWeaponDamage(sheetWeapons({inventory:bloodPlan.inventoryAfter}).find(v=>v.name==='Longsword'),2,false,()=>bloodFaces.shift()).total,19);
 assert.equal(pcWeaponDamage(sheetWeapons({inventory:greatPlan.inventoryAfter}).find(v=>v.name==='Longsword'),2,false,()=>greatFaces.shift()).total,18);
 assert.equal(bloodFaces.length+greatFaces.length,0);
 for(const v of [weapon('Broadsword','blade'),{...target,damage_die:12},{...target,disposition:{kind:'thrown'}}])assert.throws(()=>planEquipmentAttachment([v,blood],'blood','blade'),/featureless/);
 const armor={id:'armor',name:'Leather Armor',category:'armor',tier:1,equipped:true};
 const valor=planEquipmentAttachment([armor,stone('Valorstone','valor')],'valor','armor');
 const {defenses}=nativeStaticArmorDefense({inventory:valor.inventoryAfter,level:1,thresholds:{major:7,severe:14},resources:{armor:{max:3,current:2}}},'physical');
 assert.match(defenses.sourceRef,/^armor:last-slot:/);
 const terms={damage:1,major:7,severe:14,hp:{current:0,max:6},armorSlots:{current:2,max:3},defenses:{...defenses,lastSlotWaiver:defenses.sourceRef},useArmor:true};
 assert.equal(incomingDamageOutcome({...terms,lastSlotFace:6}).armorSlots.current,2);
 assert.equal(incomingDamageOutcome({...terms,lastSlotFace:1}).armorSlots.current,3);
 assert.throws(()=>planEquipmentAttachment([{...armor,name:'Gambeson Armor'},stone('Valorstone','valor')],'valor','armor'),/featureless/);
});
test('existing private equipment control settles attached feature once, preserving source and target across restart',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const c=getCharacter(id);return id==='pc'?{...c,data:{...c.data,inventory:[weapon('Longsword','blade'),stone('Greatstone','great',2),stone('Bloodstone','blood')]}}:c;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('Attachment needs no dice');};
 const source=await f.authoredSource('pc','I attach the Greatstone to my Longsword.');
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const options=history[0].toolResults[0].result.operations.filter(v=>v.action.kind==='equipment.offer_attach');
   assert.equal(options.length,1);const {reason,...proposal}=options[0];assert.match(reason,/Grants Powerful/);
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The stone is ready for attachment.',materialClaims:[]};
 }};
 f.restart();
 const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 const notice=root.sent.find(m=>m.content?.startsWith('Attach Greatstone to Longsword to grant Powerful?'));assert.ok(notice);
 const snapshot=()=>f.options.readActorSnapshot('c','pc').data;
 assert.equal(snapshot().inventory.find(v=>v.id==='great').quantity,2);
 assert.deepEqual(sheetWeapons(snapshot()).find(v=>v.name==='Longsword').features,[]);
 const press=async (id,owner='u')=>{root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',user:{id:owner,bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p)});await root.root.drain();};
 await press('wrong','other');assert.equal(root.errors.length,1);root.errors.length=0;
 await press('attach');assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.find(v=>v.id==='great').quantity,1);
 assert.deepEqual(sheetWeapons(snapshot()).find(v=>v.name==='Longsword').features,['Powerful']);
 f.restart();await press('attach');assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.find(v=>v.id==='great').quantity,1);
 await press('attach-again');assert.equal(root.errors.length,1);assert.equal(snapshot().inventory.find(v=>v.id==='great').quantity,1);
});


test('SRD p. 77 trait gems add options without changing printed weapon features',()=>{
 const gems=[['Alacrity','Agility'],['Might','Strength'],['Precision','Finesse'],['Insight','Instinct'],['Audacity','Presence'],['Sagacity','Knowledge']];
 const base=weapon('Broadsword','blade');let inventory=[base,...gems.map(([n],i)=>stone('Gem of '+n,'gem'+i))];
 for(let i=0;i<gems.length;i++)inventory=planEquipmentAttachment(inventory,'gem'+i,'blade').inventoryAfter;
 const sheet={inventory},actual=sheetWeapons(sheet).find(v=>v.name===base.name),original=sheetWeapons({inventory:[base]}).find(v=>v.name===base.name);
 assert.deepEqual(weaponAttackTraitOptions(sheet,actual),gems.map(v=>v[1]));
 assert.deepEqual({...actual,itemHash:original.itemHash},original);
 assert.equal(inventory.length,1);
 const invalid={...inventory[0],traitAttachments:[{...inventory[0].traitAttachments[0],feature:'Attack with Knowledge'}]};
 assert.throws(()=>sheetWeapons({inventory:[invalid]}),/Exact printed trait attachment/);
 assert.throws(()=>planEquipmentAttachment([{...base,damage_die:99},stone('Gem of Might','gem')],'gem','blade'),/printed/);
 const target=weapon('Longsword','blade'),blood=stone('Bloodstone','blood'),gem=stone('Gem of Insight','gem');
 let both=planEquipmentAttachment([target,blood,gem],'blood','blade').inventoryAfter;
 both=planEquipmentAttachment(both,'gem','blade').inventoryAfter;
 const w=sheetWeapons({inventory:both}).find(v=>v.name==='Longsword');
 assert.deepEqual(w.features,['Brutal']);
 assert.deepEqual(weaponAttackTraitOptions({inventory:both},w),['Instinct']);
});

test('existing private equipment control settles trait gem once, preserving source and target across restart',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const c=getCharacter(id);return id==='pc'?{...c,data:{...c.data,inventory:[weapon('Longsword','blade'),stone('Gem of Precision','great',2),stone('Bloodstone','blood')]}}:c;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('Attachment needs no dice');};
 const source=await f.authoredSource('pc','I attach the Gem of Precision to my Longsword.');
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const options=history[0].toolResults[0].result.operations.filter(v=>v.action.kind==='equipment.offer_attach');
   assert.equal(options.length,1);const {reason,...proposal}=options[0];assert.match(reason,/Grants Attack with Finesse/);
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The stone is ready for attachment.',materialClaims:[]};
 }};
 f.restart();
 const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 const notice=root.sent.find(m=>m.content?.startsWith('Attach Gem of Precision to Longsword to grant Attack with Finesse?'));assert.ok(notice);
 const snapshot=()=>f.options.readActorSnapshot('c','pc').data;
 assert.equal(snapshot().inventory.find(v=>v.id==='great').quantity,2);
 assert.deepEqual(sheetWeapons(snapshot()).find(v=>v.name==='Longsword').features,[]);
 const press=async (id,owner='u')=>{root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',user:{id:owner,bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p)});await root.root.drain();};
 await press('wrong','other');assert.equal(root.errors.length,1);root.errors.length=0;
 await press('attach');assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.find(v=>v.id==='great').quantity,1);
 assert.deepEqual(sheetWeapons(snapshot()).find(v=>v.name==='Longsword').features,[]);
 assert.deepEqual(weaponAttackTraitOptions(snapshot(),sheetWeapons(snapshot()).find(v=>v.name==='Longsword')),['Finesse']);
 f.restart();await press('attach');assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.find(v=>v.id==='great').quantity,1);
 await press('attach-again');assert.equal(root.errors.length,1);assert.equal(snapshot().inventory.find(v=>v.id==='great').quantity,1);
});


