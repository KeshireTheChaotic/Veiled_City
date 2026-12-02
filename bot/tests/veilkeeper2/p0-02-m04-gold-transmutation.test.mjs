import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {goldHandfuls,planGoldChange} from '../../src/v2/rules/gold-wallet.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {playerMarkdown} from '../../src/v2/character-export-formats.js';

test('gold rolls over in decimal units and rejects over-capacity or invalid balances',()=>{
 assert.equal(goldHandfuls({handfuls:9,bags:9,chests:1}),199);
 assert.deepEqual(planGoldChange({handfuls:9,bags:0,chests:0},1),{handfuls:0,bags:1,chests:0});
 assert.deepEqual(planGoldChange({handfuls:9,bags:9,chests:0},1),{handfuls:0,bags:0,chests:1});
 assert.throws(()=>planGoldChange({handfuls:9,bags:9,chests:1},1),/capacity/);
 assert.throws(()=>planGoldChange({handfuls:0,bags:0,chests:0},-1),/Insufficient gold/);
 assert.throws(()=>planGoldChange({handfuls:10,bags:0,chests:0},1),/Verified/);
 assert.throws(()=>planGoldChange(undefined,1),/Verified/);
});

test('Midas Flask consumes one exact mundane item and credits its owner only after private confirmation',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,getCharacter=root.repository.getCharacter;
 const goldBefore={handfuls:9,bags:9,chests:0};
 root.repository.getCharacter=id=>{
  const c=getCharacter(id);
  if(id!=='pc')return c;
  return {...c,data:{...c.data,resources:{...c.data.resources,gold:goldBefore},inventory:[
   {id:'flask',name:'Midas Flask',category:'consumable',quantity:2},
   {id:'cup',name:'Tin Cup',category:'mundane',quantity:2},
   {id:'rune',name:'Glowing Rune',category:'magical'},
   {id:'bond',name:'Bonded Keepsake',category:'mundane',active:true}
  ]}};
 };
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Midas Flask needs no dice');};
 let source;
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'items',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const options=history[0].toolResults[0].result.operations.filter(v=>v.action.kind==='equipment.offer_consume');
   assert.deepEqual(options.map(v=>v.action.parameters.target_item),['cup']);
   const {reason,...proposal}=options[0];
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'transmutation',name:'action_propose',arguments:proposal}]};
  }
  assert.deepEqual(history[1].toolResults[0].result.gold_transmutation,{item:'Tin Cup',handfuls:1});
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The flask is within reach.',materialClaims:[]};
 }};
 f.restart();
 const snapshot=()=>f.options.readActorSnapshot('c','pc').data;
 async function offer(text){
  source=await f.authoredSource('pc',text);
  const origin=f.options.sourceAuthority.eventForReference(source.id),count=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
  await root.root.drain();
  assert.deepEqual(root.errors,[]);
  const notice=root.sent.slice(count).find(entry=>entry.content?.includes('Transmute one Tin Cup into 1 handful of gold.'));
  assert.ok(notice);
  return notice;
 }
 async function accept(notice,id,owner='u'){
  root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',user:{id:owner,bot:false},
   message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},
   editReply:async payload=>root.replies.push(payload)});
  await root.root.drain();
 }
 const first=await offer('I pour my Midas Flask on one tin cup.');
 await accept(first,'wrong-owner','other');
 assert.equal(root.errors.length,1);
 root.errors.length=0;
 assert.deepEqual(snapshot().resources.gold,goldBefore);
 assert.equal(snapshot().inventory[1].quantity,2);
 await accept(first,'first-gold');
 assert.deepEqual(root.errors,[]);
 assert.deepEqual(snapshot().resources.gold,{handfuls:0,bags:0,chests:1});
 assert.deepEqual(snapshot().inventory.slice(0,2).map(item=>item.quantity),[1,1]);
 f.restart();
 await accept(first,'first-gold');
 assert.deepEqual(root.errors,[]);
 assert.deepEqual(snapshot().resources.gold,{handfuls:0,bags:0,chests:1});
 const second=await offer('I pour the second Midas Flask on the other cup.');
 await accept(second,'second-gold');
 assert.deepEqual(root.errors,[]);
 assert.deepEqual(snapshot().resources.gold,{handfuls:1,bags:0,chests:1});
 assert.deepEqual(snapshot().inventory.map(item=>item.id),['rune','bond']);
 const canonical=createCanonicalActorReaders({sceneStore:root.root.sceneStore,actionStore:f.rules,characterRepository:root.repository});
 const exported=canonical.readCharacterExport('c','pc');
 assert.deepEqual(exported.data.resources.gold,snapshot().resources.gold);
 assert.match(playerMarkdown(exported.data),/Gold:\*\* 1 handful, 0 bags, 1 chest/);
 assert.deepEqual(getCharacter('pc').data.resources.gold,undefined);
});
