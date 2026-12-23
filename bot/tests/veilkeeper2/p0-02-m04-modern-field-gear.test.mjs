import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {planNarrativeEquipmentUse,narrativeEquipmentProfile} from '../../src/v2/rules/narrative-equipment-use.js';
const entries=['Black Salt Ampoule','Silver Nitrate Spray','Cold-Iron Nails','Ghost Battery','Burner Phone',"Mourner's Candle",'Static Coin'];
const item=(name,i)=>({id:'gear-'+i,name,category:narrativeEquipmentProfile(name).category,quantity:2});
test('source-bound narrative gear use conserves only quantities the house rules consume',()=>{
 const inventory=entries.map(item);
 for(const [i,name] of entries.entries()){
  const original=inventory[i],plan=planNarrativeEquipmentUse(inventory,original.id,'I use my '+name+'.');
  assert.equal(plan.fieldUse.remaining,i<2?1:2);
  assert.equal(plan.fieldUse.consume,i<2);
  assert.equal(plan.inventoryAfter[i].quantity,i<2?1:2);
  assert.equal(original.quantity,2);
  assert.throws(()=>planNarrativeEquipmentUse([{...original,storage:'stowed'}],original.id,name),/Exact carried/);
  assert.throws(()=>planNarrativeEquipmentUse([{...original,active:false}],original.id,name),/Exact carried/);
  assert.throws(()=>planNarrativeEquipmentUse([original,original],original.id,name),/Exact carried/);
  assert.throws(()=>planNarrativeEquipmentUse([original],original.id,' '),/Exact carried/);
  // An exact owned instance with an indirect declaration remains plannable; the GM and owner confirm it.
  assert.equal(planNarrativeEquipmentUse(inventory,original.id,'I use the thing from my kit.').fieldUse.itemId,original.id);
 }
 assert.throws(()=>planNarrativeEquipmentUse([{...inventory[0],quantity:6}],inventory[0].id,entries[0]),/quantity/);
 for(const name of ['Red Thread Kit','Veil Chalk','Glass Market Scrip','Mnemonic Gum'])assert.equal(narrativeEquipmentProfile(name),null);
});
test('all seven narrative gear profiles share the delivered owner confirmation and durable inventory ledger',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{
  const pc=getCharacter(id);
  return id==='pc'?{...pc,data:{...pc.data,inventory:entries.map(item)}}:pc;
 };
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const observations=[
  ['chalk-marked vestibule','Invisible footprints become visible across the chalk-marked vestibule, leading to the stair.'],
  ['pocket knife','The pocket knife bears a thin silver treatment.'],
  ['service hatch','Cold iron forms a crude boundary around the service hatch; the fae hesitates but is not barred.'],
  ['Signal receiver','The Ghost Battery powers the Signal receiver without mains electricity.'],
  ['handset B-19','The handset B-19 now has an outgoing call to the listed number.'],
  ['candle by the urn','The lit candle by the urn lets the nearby ghost choose whether to manifest; it remains unseen.'],
  ['red cabinet','The Static Coin lands edge-up beside the red cabinet, indicating an active concealed transmitter within Very Close.']
 ];
 let source,target,observing=false;
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Narrative use must not draw dice');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'}; 
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'}; 
  if(context.purpose==='native_environmental_equipment'){
   const candidate=observing?context.fieldApplications.find(v=>v.itemRef===target):null;
   const [subject,excerpt]=observations[Number(target.split('-').at(-1))];
   return {text:JSON.stringify({events:[],applications:candidate?[{useRef:candidate.ref,subject,excerpt,state:'observed'}]:[]})};
  }
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'}; 
  if(observing)return {text:observations[Number(target.split('-').at(-1))][1],materialClaims:[]};
  if(!history?.length)return {toolCalls:[{id:'gear-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const packet=history[0].toolResults[0].result;
   const previous=entries.indexOf(entries.find((_,i)=>'gear-'+i===target));
   assert.equal((packet.equipment_uses??[]).length,previous);
   for(const use of packet.equipment_uses??[])assert.equal(use.status,['Silver Nitrate Spray','Ghost Battery'].includes(use.name)?'current_scene_use_context':'use_recorded_not_current_effect');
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
 for(const [i,name] of entries.entries()){
  target='gear-'+i;
  source=await f.authoredSource('pc','I use my '+name+'.');
  const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
  await root.root.drain();
  assert.deepEqual(root.errors,[]);
  const notice=root.sent.slice(start).find(m=>m.content?.startsWith('Use '+(i<2?'one ':'')+name+'?'));
  assert.ok(notice);
  assert.equal(inventory().find(v=>v.id===target).quantity,2);
  const choice={id:'use-gear-'+i,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
  if(i===0){
   root.client.emit('interactionCreate',{...choice,id:'wrong-gear-owner',user:{id:'other',bot:false}});
   await root.root.drain();
   assert.equal(root.errors.length,1);
   root.errors.length=0;
   assert.equal(inventory().find(v=>v.id===target).quantity,2);
  }
  root.client.emit('interactionCreate',choice);
  await root.root.drain();
  assert.deepEqual(root.errors,[]);
  assert.match(root.replies.at(-1).content,/Use recorded/);
  assert.equal(inventory().find(v=>v.id===target).quantity,i<2?1:2);
  assert.deepEqual(pools(),before);
  const uses=f.rules.readEquipmentUseHistory('c','pc',source.scene,'u');
  assert.equal(uses[0].name,name);
  const scene=root.root.sceneStore.readers.readScene('c',source.scene);
  const epoch=scene.authorityRevision??scene.revision;
  const scoped=f.rules.readEquipmentUseHistory('c','pc',source.scene,'u',epoch)[0];
  assert.equal(scoped.status,[1,3].includes(i)?'current_scene_use_context':'use_recorded_not_current_effect');
  assert.equal(f.rules.readEquipmentUseHistory('c','pc',source.scene,'u','other-epoch')[0].status,'use_recorded_not_current_effect');
  assert.equal(uses[0].consumed,i<2);
  assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc',source.scene,'other'),[]);
  assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc','other','u'),[]);
  observing=true;
  const follow=await f.authoredSource('pc','What is the actual result of that equipment use?'),event=f.options.sourceAuthority.eventForReference(follow.id);
  root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:follow.text,webhookId:null,system:false});await root.root.drain();
  assert.deepEqual(root.errors,[]);
  const application=f.rules.readFieldApplications('c','pc','u',source.scene,epoch,f.turns).find(v=>v.item_ref===target);
  assert.ok(application,JSON.stringify(root.sent.slice(-4)));assert.equal(application.subject,observations[i][0]);assert.deepEqual(application.observations,[observations[i][1]]);
  assert.deepEqual(f.rules.readFieldApplications('c','pc','other',source.scene,epoch,f.turns),[]);
  const away=f.rules.readFieldApplications('c','pc','u','other','other-epoch',f.turns).find(v=>v.item_ref===target);
  assert.equal(away.status,[0,2,5].includes(i)?'last_observed_application':'historical_application');
  observing=false;
  f.restart();
  assert.deepEqual(f.rules.readFieldApplications('c','pc','u',source.scene,epoch,f.turns).find(v=>v.item_ref===target),application);
  root.client.emit('interactionCreate',choice);
  await root.root.drain();
  assert.deepEqual(root.errors,[]);
  assert.equal(inventory().find(v=>v.id===target).quantity,i<2?1:2);
 }
});
