import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {narrativeEquipmentProfile,equipmentAttributeBonuses} from '../../src/v2/rules/narrative-equipment-use.js';
import {nativeStaticArmorDefense} from '../../src/v2/rules/srd-armor-profiles.js';
import {pcWeaponDamage} from '../../src/v2/rules/pc-attack.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';

test('SRD pp. 83-84 exact tier and fixed scene bonuses, including stacked Proficiency above permanent progression',()=>{
 for(const [level,tier] of [[1,1],[2,2],[4,2],[5,3],[7,3],[8,4],[10,4]])
  assert.deepEqual(equipmentAttributeBonuses(narrativeEquipmentProfile('Steelskin Salve'),level),[{attribute:'thresholds',amount:tier}]);
 assert.deepEqual(equipmentAttributeBonuses(narrativeEquipmentProfile('Drakemantle'),2),[{attribute:'thresholds',amount:5},{attribute:'proficiency',amount:1}]);
 assert.throws(()=>equipmentAttributeBonuses(narrativeEquipmentProfile('Steelskin Salve'),0),/Exact level/);
 const damage=pcWeaponDamage({damage:'d6',features:[]},7,true,()=>3);
 assert.equal(damage.expression,'7d6');assert.equal(damage.total,63);
});

test('scene attribute bonuses stack with Warded Armor, use exact owner confirmation and expire on scene closure',async t=>{
 const f=await nativeFeatureUseFixture(t,{armorMax:4,armorMarked:0,level:2}),root=f.f,getCharacter=root.repository.getCharacter;
 const names=['Steelskin Salve','Drakemantle','Drakemantle'];
 root.repository.getCharacter=id=>{const pc=getCharacter(id);return id==='pc'?{...pc,data:{...pc.data,thresholds:{major:11,severe:23},proficiency:2,evasion:10,inventory:[{id:'armor',name:'Elundrian Chain Armor',category:'armor',tier:2,equipped:true},...names.map((name,i)=>({id:'dose-'+i,name,category:'consumable',quantity:1}))]}}:pc;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 let source,i;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('No dice for scene bonus');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const {reason,...proposal}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item==='dose-'+i);
   assert.match(reason,/printed self-permission/);
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  return {text:'The item is ready.',materialClaims:[]};
 }};
 f.restart();
 const snapshot=()=>f.options.readActorSnapshot('c','pc').data;
 const initial=snapshot();assert.deepEqual(initial.thresholds,{major:11,severe:23});
 for(i=0;i<names.length;i++){
  source=await f.authoredSource('pc','I use my '+names[i]+'.');
  const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length,before=snapshot();
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();
  assert.deepEqual(root.errors,[]);const notice=root.sent.slice(start).find(m=>m.content?.startsWith('Use one '+names[i]+'?'));assert.ok(notice);
  assert.deepEqual(snapshot(),before);
  const choice={id:'scene-dose-'+i,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
  const data=snapshot(),bonus=2+5*i;
  assert.deepEqual(data.thresholds,{major:11+bonus,severe:23+bonus});
  assert.equal(data.proficiency,2+i);assert.equal(data.inventory.some(v=>v.id==='dose-'+i),false);
  assert.equal(nativeStaticArmorDefense(data,'magic').defenses.flatReduction,4);
  f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snapshot(),data);
 }
 const canonical=createCanonicalActorReaders({sceneStore:root.root.sceneStore,actionStore:f.rules,characterRepository:root.repository});
 const exported=canonical.readCharacterExport('c','pc').data;
 assert.deepEqual(exported.thresholds,initial.thresholds);assert.equal(exported.proficiency,2);assert.equal(exported.nativeEquipmentThresholdBonus,undefined);
 const sceneStore=root.root.sceneStore;
 function status(value){
  const {revision,authorityRevision,participantRevisions,...scene}=sceneStore.readers.readScene('c','s');
  sceneStore.commitSnapshot({campaignId:'c',principal:'test',sourceRef:'scene-'+value,records:[{kind:'scene',expectedRevision:Number(revision),data:{...scene,status:value}}]},{check(){}});
 }
 status('closed');assert.deepEqual(snapshot().thresholds,initial.thresholds);assert.equal(snapshot().proficiency,2);
 status('active');assert.deepEqual(snapshot().thresholds,initial.thresholds);assert.equal(snapshot().proficiency,2);
});
