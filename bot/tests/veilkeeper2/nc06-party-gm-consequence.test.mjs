// NC6 independent check of NC7 7ec97c93: GM roll consequences settle in a sole-owner party channel,
// exactly once, through the fiction and the mark_stress branches, and never once the channel
// gains a second reader. The helper is copied from nc07-ordinary-action-roll.test.mjs (archiveScene)
// with a pluggable GM move.
import test from 'node:test';
import {createHash} from 'node:crypto';
import {PermissionsBitField} from 'discord.js';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {installInventory} from './helpers/nc06-source-fixtures.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
// Live run nc07-cc-live-07, turn 4: an archive scene with no encounter and no field gear offered no
// native option, so the GM asked for a player-reported Knowledge roll. SRD 2.0 pp. 47-48: an Action
// Roll is Duality Dice + trait vs the GM's Difficulty; p. 49: an Experience costs 1 Hope when used.
const declaration='I lift the brass weight and read the filing marks before the attendant turns back. I\'ll roll Knowledge for it and use my Archivist experience.';
const stakes='Success: you read the night-request filing marks unseen. Failure: the attendant turns while the weight is raised.';
async function archiveScene(t,{faces=[3,9],party=false,gmMove=null}={}){
 const f=await nativeFeatureUseFixture(t,{deferEncounter:true}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);return id==='pc'?{...pc,data:{...pc.data,traits:{...pc.data.traits,Knowledge:1},experiences:[{name:'Archivist',modifier:2}]}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 assert.equal(f.rules.readEncounter('c','s',f.options),null);
 const source=party?null:await f.authoredSource('pc',declaration),event=party?{messageId:'party-declaration'}:f.options.sourceAuthority.eventForReference(source.id);
 const state={draws:0,intents:0,outcome:null,narrations:[],gmMoves:[]};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[state.draws++];
 root.rootOptions.provider={async generate(p){
  const purpose=p.context.purpose;
  if(purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(purpose==='native_intent_adjudication'){
   state.intents++;
   const kinds=p.context.options.map(v=>v.kind),option=p.context.options.find(v=>v.kind==='action.roll_ordinary');
   assert.deepEqual(kinds,['action.roll_ordinary']);assert.deepEqual(option.parameters,{});
   const experience=p.context.experiences.findIndex(v=>v.name==='Archivist');assert.ok(experience>=0);
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:p.context.utterance,distance:null,bands:[],trait:'Knowledge',difficulty:12,stakes,experience_offer:experience})};
  }
  if(purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(purpose==='post_roll_gm_move'){state.gmMoves.push(p.context.options);return {text:JSON.stringify({move:gmMove?gmMove(p.context.options,root):'fiction_only'})};}
  if(purpose==='post_roll_consequence'){state.outcome=p.context.outcome;return {text:'The marks resolve into a date and a shelf number.',materialClaims:[]};}
  if(purpose)return {text:'{}'};
  if(party!=='shared')assert.equal(p.context.native_intent_resolution.status,'awaiting_roll');state.narrations.push(p);
  return {text:'The attendant\'s scanner hums; the tray sits within reach.',materialClaims:[]};
 }};
 f.restart();
 // Live run nc07-cc-live-08b: the restricted qualification binds one party channel whose only reader is the owner.
 if(party==='shared'){root.members.set('u2',{id:'u2',permissions:new PermissionsBitField([]),roles:{cache:new Map()}});root.guild.memberCount=3;}
 if(party){const message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:declaration,webhookId:null,system:false},fetch=root.channel.messages.fetch;root.channel.messages.fetch=async q=>q.message===message.id?message:fetch(q);
  const {revision,ownerUserId,...ch}=root.root.sceneStore.readers.readChannel('c','private');root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'party-channel',records:[{kind:'channel',expectedRevision:Number(revision),data:{...ch,kind:'party'}}]},{check(){}});}
 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:declaration,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 if(party==='shared')return {f,root,state,sourceRef:'source:'+createHash('sha256').update(JSON.stringify(['c',event.messageId,'pc'])).digest('hex')};
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source?.id??'source:'+createHash('sha256').update(JSON.stringify(['c',event.messageId,'pc'])).digest('hex'));assert.ok(plan,'native owner roll plan');
 const q=plan.prospectiveRequest.id,notice=root.sent.at(-1);notice.createdTimestamp=10000;
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 const click=(id,customId,user='u',message=notice)=>({id,client:root.client,guildId:'c',channelId:'private',user:{id:user,bot:false},message,customId,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async body=>root.replies.push(body)});
 return {f,root,source,plan,q,notice,state,emit,click};
}

const sourceOf=id=>'source:'+createHash('sha256').update(JSON.stringify(['c',id,'pc'])).digest('hex');
async function secondDeclaration(root,id){
 const second={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'I tear the leaf free along the stitching in one quick pull before the attendant reaches the desk.',webhookId:null,system:false},fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async m=>m.message===second.id?second:fetch(m);
 root.client.emit('messageCreate',second);await root.root.drain();
}

test('party channel: a Success with Fear consequence settles exactly once, replay is inert, and the next risky attempt gets a plan',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true});
 await emit(click('nc6-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.equal(state.outcome.success,true);assert.ok(state.outcome.fear>state.outcome.hope);
 assert.equal(state.gmMoves.length,1);assert.deepEqual(f.rules.pendingRollMetadata('c','u','s','pc'),[]);
 const sent=root.sent.length,life=f.rules.readPcLife('c','pc');
 await emit(click('nc6-roll','vk2roll:'+q,'u',notice));await emit(click('nc6-roll-2','vk2roll:'+q,'u',notice));root.errors.length=0;
 assert.equal(state.draws,2);assert.equal(state.gmMoves.length,1);assert.equal(root.sent.length,sent);
 assert.deepEqual(f.rules.readPcLife('c','pc'),life);
 await secondDeclaration(root,'nc6-second');assert.deepEqual(root.errors,[]);
 assert.equal(state.intents,2);assert.ok(f.rules.readNativeOwnerActionRollPlan('c',sourceOf('nc6-second')));
});

test('party channel: the mark_stress GM consequence settles in a sole-owner party channel',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true,gmMove:options=>options.includes('mark_stress')?'mark_stress':'fiction_only'});
 const before=f.rules.readPcLife('c','pc').life.stress.current;
 await emit(click('nc6-stress-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.equal(state.gmMoves.length,1);assert.ok(state.gmMoves[0].includes('mark_stress'),'mark_stress offered: '+JSON.stringify(state.gmMoves[0]));
 assert.ok(f.rules.readPcLife('c','pc').life.stress.current>before,'Stress marked');
 assert.deepEqual(f.rules.pendingRollMetadata('c','u','s','pc'),[]);
 const stress=f.rules.readPcLife('c','pc').life.stress.current;
 await emit(click('nc6-stress-roll','vk2roll:'+q,'u',notice));root.errors.length=0;
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,stress);assert.equal(state.gmMoves.length,1);
 await secondDeclaration(root,'nc6-stress-second');assert.deepEqual(root.errors,[]);
 assert.ok(f.rules.readNativeOwnerActionRollPlan('c',sourceOf('nc6-stress-second')));
});

test('party channel: a consequence is never settled once the channel gains a second reader',async t=>{
 const widen=(options,root)=>{const {revision,ownerUserId,...ch}=root.root.sceneStore.readers.readChannel('c','private');
  root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'nc6-widen',records:[{kind:'channel',expectedRevision:Number(revision),data:{...ch,recipientIds:['u','u2'],writerIds:[...new Set([...ch.writerIds,'u2'])]}}]},{check(){}});
  return options.includes('mark_stress')?'mark_stress':'fiction_only';};
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true,gmMove:widen});
 const before=f.rules.readPcLife('c','pc').life.stress.current;
 await emit(click('nc6-widen-roll','vk2roll:'+q,'u',notice));
 assert.equal(state.gmMoves.length,1);
 assert.deepEqual(root.root.sceneStore.readers.readChannel('c','private').recipientIds,['u','u2']);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,before,'no Stress committed to a shared channel');
 assert.notDeepEqual(f.rules.pendingRollMetadata('c','u','s','pc'),[],'consequence stays unsettled');
});
