// NC4 fiction delegation: the GM reads the exact owned item's printed text and
// interprets indirect use; native operations keep cost, consumption and expiry.
// Mocked GM responses exercise the registered runtime, not model behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';

// Ledger rows classified purely fictional (no cost, consumption, roll term,
// frequency or expiry) in NC04_NARRATIVE_REPORT.md, fiction delegation map.
export const PURE_FICTION_ROWS=Object.freeze({
 'P0-02-M.04.102':'Piper Whistle','P0-02-M.04.104':"Alistair's Torch",'P0-02-M.04.105':'Speaking Orbs','P0-02-M.04.106':'Manacles',
 'P0-02-M.04.107':'Arcane Cloak','P0-02-M.04.110':'Suspended Rod','P0-02-M.04.112':'Empty Chest','P0-02-M.04.120':'Homing Compasses',
 'P0-02-M.04.122':'Gecko Gloves','P0-02-M.04.130':'Dual Flask','P0-02-M.04.140':'Infinite Bag','P0-02-M.04.149':'Lakestrider Boots',
 'P0-02-M.04.150':'Clay Companion','P0-02-M.04.163':'Ball Bearings','P0-02-M.04.164':'Box of Dragon Dust','P0-02-M.04.166':'Elven Spyglass',
 'P0-02-M.04.167':'Gourmet Granules','P0-02-M.04.168':'Collapsible Pole','P0-02-M.04.169':'Blackwing Quill',"P0-02-M.04.170":"Silee's Folding Knife",
 'P0-02-M.04.171':'Windup Toy','P0-02-M.04.173':'Hollowbark Horn','P0-02-M.04.174':'Self-Tying Rope','P0-02-M.04.175':"Thief's Compass",
 'P0-02-M.04.177':'Mandragorian Torch','P0-02-M.04.178':'Boots of Supple Mystique','P0-02-M.04.179':"Zephyr's Jar",'P0-02-M.04.183':'Iron Veil',
 'P0-02-M.04.185':'Whisperstep Anklet','P0-02-M.04.186':"Enchanter's Loupe",'P0-02-M.04.189':"Gravewarden's Bell",'P0-02-M.04.191':'Map of Revelation',
 'P0-02-M.04.192':"Dagginae's Obsidian Slate",'P0-02-M.04.199':"Wildrider's Saddle",'P0-02-M.04.205':'Force Disc','P0-02-M.04.209':'Collar of Ascendancy',
 'P0-02-M.04.218':'Portal Frames'
});
const raw=['../../../content/SRD/23-loot-and-items.md','../../../content/PLAYER/MODERN_EQUIPMENT.md'].map(p=>readFileSync(new URL(p,import.meta.url),'utf8')).join('\n').replace(/<br>|\|/g,' ').replace(/[‘’]/g,"'").replace(/[*_]/g,'').replace(/\s+/g,' ');
const useFixture=async(t,inventory)=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);return id==='pc'?{...pc,data:{...pc.data,inventory:inventory()}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 root.rootOptions.nativeFeatureRollsEnabled=true;
 return f;
};
const send=async(f,source)=>{const root=f.f,event=f.options.sourceAuthority.eventForReference(source.id);root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);};
const item=(name,id,extra={})=>({id,name,category:inventoryExchangeCatalog(name).category,quantity:1,...extra});

test('NC4 GM context retrieves exact printed text for every owned purely fictional ledger item',async t=>{
 const names=Object.values(PURE_FICTION_ROWS),batches=[names.slice(0,32),names.slice(32)];
 let current=[],packets=[];
 const f=await useFixture(t,()=>current),root=f.f;
 root.rootOptions.rng=()=>{throw Error('Fictional permissions draw no dice');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='native_environmental_equipment')return {text:'{"events":[],"applications":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'items',name:'context_read',arguments:{topic:'actions'}}]};
  packets.push(history[0].toolResults[0].result);
  return {text:'The GM describes the result from the printed text.',materialClaims:[]};
 }};
 f.restart();
 const before=f.rules.readPcLife('c','pc');
 for(const batch of batches){
  // Stowed and foreign-category copies must not appear; only carried exact identities.
  current=[...batch.map((n,i)=>item(n,'f-'+n.length+'-'+i)),item('Piper Whistle','stowed-whistle',{storage:'stowed'}),{id:'forged',name:'Piper Whistle',category:'consumable',quantity:1}];
  await send(f,await f.authoredSource('pc','I put my gear to an unusual use.'));
  const packet=packets.at(-1);
  assert.equal(packet.owned_items.complete,true);
  assert.equal(packet.owned_items.items.length,batch.length);
  for(const [i,name] of batch.entries()){
   const row=packet.owned_items.items[i],catalog=inventoryExchangeCatalog(name);
   assert.equal(row.item_ref,current[i].id);assert.equal(row.name,name);
   assert.equal(row.source,'SRD 2.0 p. '+catalog.page);
   assert.ok(row.printed.length>10&&raw.includes(row.printed),name+': '+row.printed);
   // NC1 fiction_permission descriptor: the owner may record a confirmed use; the GM adjudicates it.
   assert.deepEqual(row.field_use_action,{kind:'equipment.offer_use',parameters:{item:current[i].id,pressure:null,declaration:null}});
  }
  assert.equal(packet.effects_committed,false);
  assert.ok(!packet.owned_items.items.some(v=>['stowed-whistle','forged'].includes(v.item_ref)));
 }
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc','s','u'),[]);
});

test('NC4 indirect Ghost Battery reference reaches the exact owned item and keeps owner confirmation',async t=>{
 const inventory=[item('Ghost Battery','gb'),item('Piper Whistle','whistle')];
 const f=await useFixture(t,()=>inventory),root=f.f;
 const declaration='I clip the spirit cell from my kit onto the dead Signal receiver.';
 let source,packet;
 root.rootOptions.rng=()=>{throw Error('Field use draws no dice');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='native_environmental_equipment')return {text:'{"events":[],"applications":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'gear',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   packet=history[0].toolResults[0].result;
   const battery=packet.owned_items.items.find(v=>v.name==='Ghost Battery');
   assert.deepEqual(battery.field_use_action,{kind:'equipment.offer_use',parameters:{item:'gb',pressure:null,declaration:null}});
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:{source_ref:source.id,expected_revision:source.revision,actor_ref:'pc',action:{...battery.field_use_action,parameters:{...battery.field_use_action.parameters,pressure:'calm',declaration}}}}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The receiver waits for your confirmation.',materialClaims:[]};
 }};
 f.restart();
 const before=f.rules.readPcLife('c','pc'),start=root.sent.length;
 source=await f.authoredSource('pc',declaration);
 await send(f,source);
 // The item was never named: no literal offer exists, the owned-item source supplies identity.
 assert.equal(packet.operations.filter(v=>v.action.kind==='equipment.offer_use').length,0);
 assert.match(packet.owned_items.items.find(v=>v.item_ref==='gb').printed,/power one supernatural or Signal device for a scene/i);
 const notice=root.sent.slice(start).find(m=>m.content?.startsWith('Use Ghost Battery?'));
 assert.ok(notice,JSON.stringify(root.sent.slice(start).map(m=>m.content)));
 assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc',source.scene,'u'),[]);
 const choice={id:'use-gb',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p)};
 root.client.emit('interactionCreate',{...choice,id:'wrong-owner',user:{id:'other',bot:false}});await root.root.drain();
 assert.equal(root.errors.length,1);root.errors.length=0;
 assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc',source.scene,'u'),[]);
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.match(root.replies.at(-1).content,/Use recorded/);
 const scene=root.root.sceneStore.readers.readScene('c',source.scene),epoch=scene.authorityRevision??scene.revision;
 const [use]=f.rules.readEquipmentUseHistory('c','pc',source.scene,'u',epoch);
 assert.equal(use.name,'Ghost Battery');assert.equal(use.status,'current_scene_use_context');assert.equal(use.consumed,false);
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory.find(v=>v.id==='gb').quantity,1);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.readEquipmentUseHistory('c','pc',source.scene,'u').length,1);
});

test('NC4 indirect Veil Chalk reference keeps one printed Advantage and one discovery option',async t=>{
 const inventory=[item('Veil Chalk','chalk-a'),item('Veil Chalk','chalk-b')];
 const f=await useFixture(t,()=>inventory),root=f.f;
 const declaration='I trace a warding ring across the floorboards with the pale stick from my kit.';
 let draws=0,options;const faces=[10,2,5];
 root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[draws++];
 root.rootOptions.provider={async generate(p){
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='native_intent_adjudication'){
   options=p.context.options.filter(v=>v.kind==='equipment.roll_context');
   return {text:JSON.stringify({decision:'roll',option:options[0].index,declaration,distance:null,bands:[],trait:'Instinct',difficulty:15,stakes:'Success closes the ring; failure leaves a gap.'})};
  }
  if(p.context.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(p.context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(p.context.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(p.context.purpose==='post_roll_consequence')return {text:'The ring closes.',materialClaims:[]};
  return {text:'The outcome is uncertain.',materialClaims:[]};
 }};
 f.restart();
 const source=await f.authoredSource('pc',declaration);
 await send(f,source);
 assert.equal(options.length,1);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);
 assert.equal(plan.prospectiveRequest.advantage,1);
 assert.equal(plan.prospectiveRequest.termProof.modifiers.filter(m=>m.stackKey==='equipment:context-odds').length,1);
 assert.equal(draws,0);
 const notice=root.sent.at(-1);assert.match(notice.content,/Advantage applies/);notice.createdTimestamp=10000;
 const choice={id:'chalk-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+plan.prospectiveRequest.id,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(draws,3);
 assert.deepEqual(f.options.readActorSnapshot('c','pc').data.inventory.map(v=>v.quantity),[1,1]);
});

// Live run 07: with no native roll prepared, the narration asked the player to
// roll Knowledge and report the total and Hope/Fear. The GM prompt forbids that.
test('NC4 proposal: narration never asks the player to roll or report dice when no native roll exists',async t=>{
 const {gmConversationInstructions}=await import('../../src/v2/conversation-instructions.js');
 const rule=/Never ask a player to roll physical dice or to report dice, a total, or a Hope or Fear result; only native roll controls draw dice\. If no native roll was prepared for an uncertain attempt, describe the situation and leave the attempt open, without naming a trait, Difficulty or result\./;
 assert.match(gmConversationInstructions({utterance:'I search the archive shelves for the missing ledger.'}),rule);
 const f=await useFixture(t,()=>[]),root=f.f,seen=[];
 root.rootOptions.rng=()=>{throw Error('No native roll was prepared');};
 root.rootOptions.provider={async generate(input){
  const p=input.context?.purpose;
  if(p==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(p==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p==='native_environmental_equipment')return {text:'{"events":[],"applications":[]}'};
  if(p==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(p==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  seen.push(input.instructions);
  return {text:'Dust lies thick on the archive shelves; the ledger could be anywhere among them.',materialClaims:[]};
 }};
 f.restart();
 const source=await f.authoredSource('pc','I search the archive shelves for the missing ledger.');
 await send(f,source);
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 assert.ok(seen.length>=1);for(const instructions of seen)assert.match(instructions,rule);
});
