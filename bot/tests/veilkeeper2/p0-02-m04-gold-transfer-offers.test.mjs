import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

// P0-02-M.04: a spoken gift of gold settles only after both owners confirm
// in their own private channels.
test('a conversational gold gift needs both private owner confirmations and settles once',async t=>{
 const second={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Ivo',
  data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc:second}),root=f.f,getCharacter=root.repository.getCharacter;
 let payerGold={handfuls:9,bags:0,chests:0};
 root.repository.getCharacter=id=>{const c=getCharacter(id);return c?{...c,data:{...c.data,resources:{...c.data.resources,gold:id==='pc'?payerGold:{handfuls:9,bags:0,chests:0}}}}:c;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const source=await f.authoredSource('pc','I hand Ivo two handfuls of gold.');
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('A gold gift never draws dice');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'gold-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const option=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='economy.offer_gold_transfer'&&v.action.parameters.recipient==='pc2');
   assert.ok(option,'the payer can discover the gift through the generic capability');
   const {reason,...proposal}=option;proposal.action.parameters={...proposal.action.parameters,handfuls:2,declaration:source.text};
   return {toolCalls:[{id:'gold-offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'Ivo eyes the coins in your palm.',materialClaims:[]};
 }};
 f.restart();
 const origin=f.options.sourceAuthority.eventForReference(source.id),gold=a=>f.options.readActorSnapshot('c',a).data.resources.gold;
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 const control=suffix=>root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id.startsWith('vk2gold:')&&b.custom_id.endsWith(suffix))));
 const payer=control(':from'),payee=control(':to');
 assert.equal(payer.channelId,'private');assert.equal(payee.channelId,'private-pc2');
 assert.match(payer.content,/Give 2 handfuls of gold to Ivo/);assert.match(payee.content,/Mira offers you 2 handfuls of gold/);
 const press=(id,user,message,channelId=message.channelId)=>({id,client:root.client,guildId:'c',channelId,user:{id:user,bot:false},message,customId:message.components[0].components[0].custom_id,
  isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p),reply:async p=>root.replies.push(p)});
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 const nine={handfuls:9,bags:0,chests:0};
 await emit(press('wrong-owner','u2',payer));root.errors.length=0;
 await emit(press('altered-control','u',{...payer,content:'Give 20 handfuls of gold to Ivo?'}));root.errors.length=0;
 assert.deepEqual(gold('pc'),nine);assert.deepEqual(gold('pc2'),nine);
 await emit(press('payer-accept','u',payer));assert.deepEqual(root.errors,[]);
 assert.ok(root.replies.some(r=>/Waiting for Ivo/.test(r.content??'')));assert.deepEqual(gold('pc'),nine,'one acceptance moves nothing');
 payerGold={handfuls:1,bags:0,chests:0};
 await emit(press('payee-stale','u2',payee));root.errors.length=0;
 assert.deepEqual(gold('pc2'),nine,'a changed payer balance makes the offer stale');
 payerGold=nine;
 const originalPayerGuild=payer.guildId;
 payer.guildId='different-guild';
 await emit(press('payee-foreign-guild','u2',payee));
 assert.match(root.errors.at(-1)?.message,/Exact delivered gold transfer control/);
 assert.deepEqual(gold('pc'),nine);assert.deepEqual(gold('pc2'),nine);
 payer.guildId=originalPayerGuild;
 root.errors.length=0;
 const originalPayerContent=payer.content;
 payer.content='Give 20 handfuls of gold to Ivo?';
 await emit(press('payee-accept','u2',payee));
 assert.match(root.errors.at(-1)?.message,/Exact delivered gold transfer control/);
 assert.deepEqual(gold('pc'),nine);assert.deepEqual(gold('pc2'),nine);
 payer.content=originalPayerContent;
 root.errors.length=0;
 f.restart();
 await emit(press('payee-resume','u2',payee));assert.deepEqual(root.errors,[]);
 assert.deepEqual(gold('pc'),{handfuls:7,bags:0,chests:0});assert.deepEqual(gold('pc2'),{handfuls:1,bags:1,chests:0});
 assert.ok(root.replies.some(r=>r.content==='Received 2 handfuls of gold from Mira.'));
 f.restart();await emit(press('payee-accept','u2',payee));await emit(press('payer-again','u',payer));root.errors.length=0;
 assert.deepEqual(gold('pc'),{handfuls:7,bags:0,chests:0},'no second payment after restart or a repeated press');assert.deepEqual(gold('pc2'),{handfuls:1,bags:1,chests:0});
});
