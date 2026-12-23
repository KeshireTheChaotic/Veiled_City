import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {planNarrativeEquipmentUse,narrativeEquipmentProfile} from '../../src/v2/rules/narrative-equipment-use.js';
import {createWeaponInventory} from '../../src/v2/rules/weapon-inventory.js';
import {restReceiptKey} from '../../src/v2/rules/rest-history.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const restNames=['Vial of Moondrip','Morphing Clay','Ogre Musk','Mossmantle Potion','Bundle of Spiderlegs',"Mesmer's Tonic"];
const sceneNames=['Lyrebird Lozenge','Formoid Serum'];
const historical=['Gill Salve','Acidpaste','Featherbone','Wingsprout','Bridge Seed','Bonding Honey','Warding Candle','Verglasian Seed','Packet of Space Dust',"Deathseer's Powder","Slayer's Salt",'Glowmoss Mushroom','Instant Camp','Gossip Flower',"Stonemason's Fortune",'Sunlight Orb','Moonlight Orb',"Psychopomp's Shroud",'Phial of Deep Ink','Quintessential Severant',"Necroprancer's Bell"];
const all=[...restNames,...sceneNames,...historical];
test('SRD pp.80-84 source-qualified narrative use reuses the carried item cap and does not grant a mechanical result',()=>{
 for(const name of all){
  const p=narrativeEquipmentProfile(name),item={id:'item',name,category:'consumable',quantity:1};
  assert.ok(p.page>=80&&p.page<=84);
  assert.equal(p.until,restNames.includes(name)?'rest':sceneNames.includes(name)?'scene':undefined);
  const plan=planNarrativeEquipmentUse([item],item.id,'I use my '+name);
  assert.deepEqual(plan.inventoryAfter,[]);assert.equal(plan.fieldUse.remaining,0);
  assert.throws(()=>planNarrativeEquipmentUse([{...item,quantity:6}],item.id,name),/quantity/);
  assert.throws(()=>planNarrativeEquipmentUse([{...item,storage:'stowed'}],item.id,name),/Exact carried/);
 }
 for(const name of ['Replication Parchment','Sun Tree Sap','Invisibility Potion','Death Tea'])assert.equal(narrativeEquipmentProfile(name),null);
});
test('rest and scene permission projection is source-bound and separates actual expiry from historical use',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const store=createWeaponInventory({db,goldWallet:{project(){},listStored(){}}}),insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 function use(name,a='pc',u='u'){
  const item={id:'item-'+name,name,category:'consumable',quantity:1};
  const fieldUse=planNarrativeEquipmentUse([item],item.id,'I use '+name).fieldUse;
  if(fieldUse.until==='scene')fieldUse.sceneEpoch='1';
  if(fieldUse.hopeCost)fieldUse.hopePayment={before:3,after:2,delta:-1};
  const input={campaignId:'c',actorId:a,sceneId:'s',useItemId:item.id,declaration:fieldUse.declaration,sourceRef:'source-'+name,sourceRevision:'1'};
  const row={id:'weapon-swap:'+hash([name,a]),campaignId:'c',actorId:a,ownerUserId:u,kind:'native_equipment_use',input,fieldUse,...(fieldUse.hopeCost?{fieldHopeAfterHash:hash('paid')}:{}),effectsCommitted:true,publicationAuthority:false};
  insert.run('c',row.id,JSON.stringify(row));return row;
 }
 for(const name of [...restNames,...sceneNames,'Acidpaste'])use(name);
 use('Vial of Moondrip','other','v');
 const history=(s='s',u='u',a='pc',epoch='1')=>store.readEquipmentUseHistory('c',a,s,u,epoch);
 assert.equal(history().filter(v=>v.status==='active_fictional_permission').length,8);
 assert.equal(history().find(v=>v.name==='Acidpaste').status,'use_recorded_not_current_effect');
 assert.equal(history('next').length,6);
 assert.equal(history('s','u','pc','2').filter(v=>v.status==='active_fictional_permission').length,6);
 assert.deepEqual(history('s','v'),[]);
 function rest(ref,result,actor,owner){
  const input={restRef:ref},state={life:{actorId:actor,ownerUserId:owner}},row={id:restReceiptKey(ref),campaignId:'c',input,inputHash:hash(input),kind:'native_party_rest',result,effectsCommitted:true,actors:[{actorId:actor,before:state,after:state}]};
  insert.run('c',row.id,JSON.stringify(row));
 }
 rest('interrupted','none','pc','u');assert.equal(history('next').length,6);
 rest('other-rest','long','other','v');assert.equal(history('next').length,6);
 rest('effective','short','pc','u');assert.deepEqual(history('next'),[]);
 assert.equal(history().filter(v=>v.status==='active_fictional_permission').length,2);
 assert.equal(history().find(v=>v.name==='Vial of Moondrip').status,'use_recorded_not_current_effect');
});

// Representative rest and scene permissions plus object-use receipt through the
// same conversational discovery, private confirmation and restart transport.
test('owner-confirmed SRD consumables publish only their qualified fictional permission or historical use',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,getCharacter=root.repository.getCharacter;
 const entries=['Vial of Moondrip','Lyrebird Lozenge','Morphing Clay','Acidpaste'];
 root.repository.getCharacter=id=>{const pc=getCharacter(id);return id==='pc'?{...pc,data:{...pc.data,inventory:entries.map((name,i)=>({id:'dose-'+i,name,category:'consumable',quantity:1}))}}:pc;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 let source,i;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('No dice for this qualified no-roll use');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(context.purpose==='native_environmental_equipment')return {text:'{"events":[],"applications":[]}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const packet=history[0].toolResults[0].result;
   assert.equal((packet.equipment_uses??[]).length,i);
   assert.ok((packet.equipment_uses??[]).every(v=>v.status==='active_fictional_permission'));
   const {reason,...proposal}=packet.operations.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item==='dose-'+i);
   assert.match(reason,i<3?/printed self-permission/:/confirmation only records use/);
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The item is ready.',materialClaims:[]};
 }};
 f.restart();
 const before=f.rules.readPcLife('c','pc');
 for(i=0;i<entries.length;i++){
  const name=entries[i];source=await f.authoredSource('pc','I use my '+name+'.');
  const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();
  assert.deepEqual(root.errors,[]);const notice=root.sent.slice(start).find(m=>m.content?.startsWith('Use one '+name+'?'));assert.ok(notice);
  const inv=()=>f.options.readActorSnapshot('c','pc').data.inventory;
  assert.ok(inv().some(v=>v.id==='dose-'+i));
  if(i===2){assert.match(notice.content,/Spend 1 Hope/);assert.equal(f.rules.readPcLife('c','pc').hope.hope,before.hope.hope);}
  const choice={id:'consume-narrative-'+i,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.ok(!inv().some(v=>v.id==='dose-'+i));
  const after=f.rules.readPcLife('c','pc');assert.deepEqual(after,{...before,hope:i>=2?{...before.hope,hope:before.hope.hope-1,revision:before.hope.revision+1}:before.hope});
  const scene=root.root.sceneStore.readers.readScene('c',source.scene);
  const use=f.rules.readEquipmentUseHistory('c','pc',source.scene,'u',scene.authorityRevision??scene.revision)[0];
  assert.equal(use.name,name);assert.equal(use.status,i<3?'active_fictional_permission':'use_recorded_not_current_effect');
  f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.ok(!inv().some(v=>v.id==='dose-'+i));assert.deepEqual(f.rules.readPcLife('c','pc'),after);
 }
});

test('Morphing Clay is not offered at zero Hope and cannot consume the dose',async t=>{
 const f=await nativeFeatureUseFixture(t,{hope:0}),root=f.f,getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=getCharacter(id);return id==='pc'?{...pc,data:{...pc.data,inventory:[{id:'clay',name:'Morphing Clay',category:'consumable',quantity:1}]}}:pc;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const source=await f.authoredSource('pc','I use my Morphing Clay.');
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('No dice');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(context.purpose==='native_environmental_equipment')return {text:'{"events":[],"applications":[]}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  assert.ok(!history[0].toolResults[0].result.operations.some(v=>v.action.parameters?.item==='clay'));
  return {text:'You lack the Hope to activate the clay.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.ok(!root.sent.slice(start).some(v=>v.content?.startsWith('Use one Morphing Clay?')));
 assert.equal(f.rules.readPcLife('c','pc').hope.hope,0);
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory.find(v=>v.id==='clay').quantity,1);
});


// SRD p. 81: use the existing conversational offer and owner control
// to voluntarily end a form whose consumed dose is no longer carried.
test('Growing Potion form dismissal uses the exact private Discord control and survives restart',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=getCharacter(id);return id==='pc'?{...pc,data:{...pc.data,traits:{...pc.data.traits,Strength:1},proficiency:1,inventory:[{id:'growth',name:'Growing Potion',category:'consumable',quantity:1}]}}:pc;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 let source,ending=false,activationRef;
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('No dice for either form decision');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(context.purpose==='native_environmental_equipment')return {text:'{"events":[],"applications":[]}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const packet=history[0].toolResults[0].result;
   const {reason,...proposal}=packet.operations.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item===(ending?activationRef:'growth'));
   assert.match(reason,ending?/drop the active form/:/Double your size/);
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'Confirm your decision.',materialClaims:[]};
 }};
 f.restart();
 const data=()=>f.options.readActorSnapshot('c','pc').data;
 for(const i of [0,1]){
  ending=i===1;
  source=await f.authoredSource('pc',ending?'I drop my enlarged form.':'I drink my Growing Potion.');
  const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();
  assert.deepEqual(root.errors,[]);
  const notice=root.sent.slice(start).find(m=>m.content?.startsWith(ending?'Drop form from Growing Potion?':'Use one Growing Potion?'));assert.ok(notice);
  assert.equal(data().proficiency,ending?2:1);
  const choice={id:'form-choice-'+i,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.equal(data().proficiency,ending?1:2);assert.equal(data().traits.Strength,ending?1:3);assert.equal(data().inventory.length,0);
  const scene=root.root.sceneStore.readers.readScene('c',source.scene);
  const use=f.rules.readEquipmentUseHistory('c','pc',source.scene,'u',scene.authorityRevision??scene.revision)[0];
  if(!ending){activationRef=use.receipt_ref;assert.equal(use.status,'active_fictional_permission');}
  else assert.equal(use.status,'use_recorded_not_current_effect');
  f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(data().proficiency,ending?1:2);
 }
});
