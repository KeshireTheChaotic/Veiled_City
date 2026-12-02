import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

test('a conversational weapon swap requires the exact delivered private owner control',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f;
 const getCharacter=root.repository.getCharacter;
 const weapon=(id,equipped)=>({id,name:id,equipped,weapon_slot:'primary',tier:1,hands:1,trait:'Finesse',
  range:'Close',damage_die:6,damage_modifier:0,damage_type:'physical'});
 root.repository.getCharacter=id=>{
  const character=getCharacter(id);
  return id==='pc'?{...character,data:{...character.data,inventory:[weapon('Blade',true),weapon('Sling',false)]}}:character;
 };
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const source=await f.authoredSource('pc','I switch from my blade to my sling.');
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Weapon swap should never draw dice');};
 root.rootOptions.provider={async generate(packet){
  const {context,history}=packet;
  if(context.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'equipment-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const option=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_swap');
   assert.ok(option,'owner can discover the swap through the generic capability');
   const {reason,...proposal}=option;
   proposal.action.parameters={...proposal.action.parameters,pressure:'pressured',declaration:source.text};
   return {toolCalls:[{id:'equipment-offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The guard is still advancing. The swap will cost you a Stress.',materialClaims:[]};
 }};
 f.restart();
 const origin=f.options.sourceAuthority.eventForReference(source.id);
 const before=f.rules.readPcLife('c','pc');
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 const notice=root.sent.find(m=>m.components?.some(row=>row.components.some(button=>button.custom_id.startsWith('vk2swap:'))));
 assert.ok(notice);
 assert.match(notice.content,/Mark 1 Stress/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 assert.deepEqual(f.options.readActorSnapshot('c','pc').data.inventory.map(item=>item.equipped),[true,false]);
 const event=(id,owner='u',message=notice)=>({id,client:root.client,guildId:'c',channelId:'private',user:{id:owner,bot:false},
  message,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},
  editReply:async payload=>root.replies.push(payload),reply:async payload=>root.replies.push(payload)});
 root.client.emit('interactionCreate',event('wrong-owner','another-owner'));
 root.client.emit('interactionCreate',event('modified-button','u',{...notice,content:'Costs nothing.'}));
 await root.root.drain();
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 root.errors.length=0;
 root.client.emit('interactionCreate',event('swap-accept'));
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,before.life.stress.current+1);
 assert.deepEqual(f.options.readActorSnapshot('c','pc').data.inventory.map(item=>item.equipped),[false,true]);
 assert.ok(root.replies.some(reply=>reply.content==='Equipped Sling. Marked 1 Stress.'));
 f.restart();
 root.client.emit('interactionCreate',event('swap-accept'));
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 root.client.emit('interactionCreate',event('swap-accept-again'));
 await root.root.drain();
 assert.equal(root.errors.length,1);
 assert.match(root.errors[0].message,/Eligible inventory weapon|stale/);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,before.life.stress.current+1);
 assert.deepEqual(f.options.readActorSnapshot('c','pc').data.inventory.map(item=>item.equipped),[false,true]);
});
