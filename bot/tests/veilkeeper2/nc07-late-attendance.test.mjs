import test from 'node:test';
import {createHash} from 'node:crypto';
import {PermissionsBitField} from 'discord.js';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
// Live run nc07-cc-live-07, turn 4: an archive scene with no encounter and no field gear offered no
// native option, so the GM asked for a player-reported Knowledge roll. SRD 2.0 pp. 47-48: an Action
// Roll is Duality Dice + trait vs the GM's Difficulty; p. 49: an Experience costs 1 Hope when used.
const declaration='I lift the brass weight and read the filing marks before the attendant turns back. I\'ll roll Knowledge for it.';
const stakes='Success: you read the night-request filing marks unseen. Failure: the attendant turns while the weight is raised.';
const clue='The attendant turns and snaps, "Leave shelf seven alone!" Her hand drops to the index cover.';
async function archiveScene(t,{faces=[3,9],party=false}={}){
 const f=await nativeFeatureUseFixture(t,{deferEncounter:true,extraPc:{id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Nia',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}}}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);return id==='pc'?{...pc,data:{...pc.data,traits:{...pc.data.traits,Knowledge:1},experiences:[{name:'Archivist',modifier:2}]}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 assert.equal(f.rules.readEncounter('c','s',f.options),null);
 const source=party?null:await f.authoredSource('pc',declaration),event=party?{messageId:'party-declaration'}:f.options.sourceAuthority.eventForReference(source.id);
 const state={draws:0};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[state.draws++];
 root.rootOptions.provider={async generate(p){
  const purpose=p.context.purpose;
  state.calls=(state.calls??0)+1;
  if(state.calls>10)throw Error('budget');
  if(state.second)state.inputs.push(JSON.stringify(p));
  if(state.second&&purpose!=='encounter_adjudication'&&purpose!=='npc_spotlight'){
   if(purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
   return {text:'The clerk pauses for your question.',materialClaims:[]};
  }
  if(purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(purpose==='native_intent_adjudication'){
   const kinds=p.context.options.map(v=>v.kind),option=p.context.options.find(v=>v.kind==='action.roll_ordinary');
   assert.deepEqual(kinds,['action.roll_ordinary']);assert.deepEqual(option.parameters,{});
   // Owner ruling 2026-12-18: a shared party channel roll may offer the owner's Experiences.
   assert.ok(p.context.experiences===undefined||Array.isArray(p.context.experiences));
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:p.context.utterance,distance:null,bands:[],trait:'Knowledge',difficulty:12,stakes,experience_offer:null})};
  }
  if(purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(purpose==='post_roll_consequence'){state.outcome=p.context.outcome;return {text:party==='shared'&&!p.context.outcome.success?clue:'The marks resolve into a date and a shelf number.',materialClaims:[]};}
  if(purpose)return {text:'{}'};
  assert.equal(p.context.native_intent_resolution.status,'awaiting_roll');
  return {text:'The attendant\'s scanner hums; the tray sits within reach.',materialClaims:[]};
 }};
 f.restart();
 const store=root.root.sceneStore;
 const {revision,authorityRevision,participantRevisions,...scene}=store.readers.readScene('c','s');
 scene.participants.find(p=>p.actorId==='pc2').presence='absent';
 const shared={...root.channel,id:'party',permissionsFor:()=>new PermissionsBitField(['ViewChannel','SendMessages']),
 messages:{fetch:async({message})=>message===event.messageId?entry:root.sent.find(m=>m.channelId==='party'&&m.id===message)},
 send:async body=>{const m=await root.channel.send(body);m.channelId='party';return m}};
 const entry={id:event.messageId,guildId:'c',channelId:'party',author:{id:'u',bot:false},content:declaration,webhookId:null,system:false};
 const old=root.guild.channels.fetch;root.guild.channels.fetch=async id=>id==='party'?shared:old(id);
 store.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'arrival',records:[
 {kind:'scene',expectedRevision:Number(revision),data:scene},
 {kind:'channel',expectedRevision:null,data:{campaignId:'c',id:'party',sceneId:'s',kind:'party',permissionsVerified:true,recipientIds:['u','u2'],writerIds:['u','u2']}}]},{check(){}});
 assert.ok(root.sent.some(m=>m.channelId==='private'&&m.content.includes('A tall figure')));
 assert.equal(root.channel.permissionsFor('u2').has('ViewChannel'),false);

 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'party',author:{id:'u',bot:false},content:declaration,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source?.id??'source:'+createHash('sha256').update(JSON.stringify(['c',event.messageId,'pc'])).digest('hex'));assert.ok(plan,'native owner roll plan');
 const q=plan.prospectiveRequest.id,notice=root.sent.at(-1);notice.createdTimestamp=10000;
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 const click=(id,customId,user='u',message=notice)=>({id,client:root.client,guildId:'c',channelId:'party',user:{id:user,bot:false},message,customId,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async body=>root.replies.push(body)});
 return {f,root,source,plan,q,notice,state,emit,click};
}
test('late attendance preserves the pending ordinary roll, owner control and private follow-up',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:'shared',faces:[8,5]});
 const scene=()=>root.root.sceneStore.readers.readScene('c','s').participants.find(p=>p.actorId==='pc2');
 const life=()=>['pc','pc2'].map(id=>f.rules.readPcLife('c',id));
 const status=()=>f.rules.read('c',q).status;
 const before=life(),pending=status(),count=root.sent.length;
 assert.equal(scene().presence,'absent');
 assert.equal(notice.channelId,'party');assert.ok(notice.components[0].components.some(x=>x.custom_id==='vk2roll:'+q));
 const clean=x=>assert.doesNotMatch(JSON.stringify(x),/A tall figure|cost-hook-canary|Archivist/i);
 clean(root.sent.filter(m=>m.channelId==='party'));

 let ack='';
 await emit({id:'arrive2',client:root.client,guildId:'c',channelId:'party',user:{id:'u2',bot:false},commandName:'vc-session',isButton:()=>false,isChatInputCommand:()=>true,options:{getSubcommand:()=>'arrive',getString:()=> 'pc2'},deferred:false,replied:false,async deferReply(opts){assert.equal(opts.flags,64);this.deferred=true},async editReply(body){ack=body.content;this.replied=true}});
 assert.deepEqual(root.errors,[]);assert.match(ack,/does not establish fictional arrival/);clean(ack);
 assert.equal(scene().presence,'late');assert.equal(status(),pending);assert.deepEqual(life(),before);

 await emit(click('denied','vk2roll:'+q,'u2'));
 assert.equal(root.errors[0]?.message,'Current private native roll owner required');root.errors.length=0;
 assert.equal(state.draws,0);assert.deepEqual(life(),before);assert.equal(status(),pending);assert.equal(root.sent.length,count);
 const owner=()=>click('owner','vk2roll:'+q);
 await emit(owner());
 assert.deepEqual(life().map(x=>x.hope.hope),[4,3]);
 assert.deepEqual(root.errors,[]);assert.equal(state.draws,2);assert.equal(status(),'resolved');
 assert.ok(root.sent.slice(count).some(m=>m.channelId==='party'&&m.content.includes('The marks resolve')));
 const after=life(),metrics=()=>[state.draws,state.calls,root.sent.length,root.replies.length],saved=metrics();

 root.restart();await emit(owner());assert.deepEqual(metrics(),saved);assert.deepEqual(life(),after);assert.equal(status(),'resolved');assert.equal(scene().presence,'late');
 root.errors.length=0;
 state.second=true;state.inputs=[];
 const channel=await root.guild.channels.fetch('private-pc2'),fetch=channel.messages.fetch;
 const m={id:'second-turn',guildId:'c',channelId:channel.id,author:{id:'u2',bot:false},content:'I ask the clerk when the archive closes.',webhookId:null,system:false};
 channel.messages.fetch=async x=>x.message===m.id?m:fetch(x);
 root.client.emit('messageCreate',m);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.ok(state.inputs.length);clean(state.inputs);assert.ok(state.inputs.some(x=>x.includes(m.content)));
 assert.ok(root.sent.slice(saved[2]).some(x=>x.channelId===channel.id&&x.content.includes('clerk pauses')));
 clean(root.sent.filter(x=>x.channelId!=='private'));assert.equal(state.draws,2);

});

test('owner departure and return cannot reactivate an earlier notice',async t=>{
 const {f,root,q,state,emit,click}=await archiveScene(t,{party:'shared',faces:[8,5]});
 const store=root.root.sceneStore,before=f.rules.readPcLife('c','pc');
 for(const presence of ['absent','late']){
  const {revision,authorityRevision,participantRevisions,...scene}=store.readers.readScene('c','s');
  scene.participants.find(p=>p.actorId==='pc').presence=presence;
  store.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'attendance-'+presence,records:[
   {kind:'scene',expectedRevision:Number(revision),data:scene}
  ]},{check(){}});
 }
 await emit(click('returned-owner','vk2roll:'+q));
 assert.equal(state.draws,0);
 assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 assert.notEqual(f.rules.read('c',q).status,'resolved');
});
