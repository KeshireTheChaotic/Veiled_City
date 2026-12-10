// NC6 independent check of NC7 f438c04c: a party channel counts as the owner's roll audience only when
// the owner is its sole reader and, for buttons, it is the exact channel the notice was published to.
// The helper below is copied from nc07-ordinary-action-roll.test.mjs (archiveScene).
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
async function archiveScene(t,{faces=[3,9],party=false}={}){
 const f=await nativeFeatureUseFixture(t,{deferEncounter:true}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);return id==='pc'?{...pc,data:{...pc.data,traits:{...pc.data.traits,Knowledge:1},experiences:[{name:'Archivist',modifier:2}]}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 assert.equal(f.rules.readEncounter('c','s',f.options),null);
 const source=party?null:await f.authoredSource('pc',declaration),event=party?{messageId:'party-declaration'}:f.options.sourceAuthority.eventForReference(source.id);
 const state={draws:0,intents:0,outcome:null,narrations:[]};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[state.draws++];
 root.rootOptions.provider={async generate(p){
  const purpose=p.context.purpose;
  if(purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(purpose==='native_intent_adjudication'){
   state.intents++;
   const kinds=p.context.options.map(v=>v.kind),option=p.context.options.find(v=>v.kind==='action.roll_ordinary');
   assert.deepEqual(kinds,['action.roll_ordinary']);assert.deepEqual(option.parameters,{});
   const experience=p.context.experiences.findIndex(v=>v.name==='Archivist');assert.ok(experience>=0);
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration,distance:null,bands:[],trait:'Knowledge',difficulty:12,stakes,experience_offer:experience})};
  }
  if(purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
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

function cloneChannel(root,id,patch){
 const {revision,ownerUserId,...ch}=root.root.sceneStore.readers.readChannel('c','private');
 const existing=root.root.sceneStore.readers.readChannel('c',id);
 root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'nc6-'+id,records:[{kind:'channel',expectedRevision:existing?Number(existing.revision):null,data:{...ch,id,...patch}}]},{check(){}});
}
const hopeOf=f=>f.rules.readPcLife('c','pc').hope.hope;

test('party notice: a click from another sole-owner party channel is refused',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true});
 cloneChannel(root,'party2',{kind:'party'});
 assert.equal(root.root.sceneStore.readers.readChannel('c','party2').kind,'party');
 const hope=hopeOf(f),count=root.sent.length;
 await emit({...click('nc6-other-party','vk2roll:'+q,'u',notice),channelId:'party2'});
 assert.ok(root.errors.length);root.errors.length=0;
 assert.equal(state.draws,0);assert.equal(hopeOf(f),hope);assert.equal(root.sent.length,count);
 // The published channel still works afterwards.
 await emit(click('nc6-published','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);assert.equal(state.draws,2);
});

test('party notice: once a second reader joins the channel, the owner click is refused',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true});
 const ch=root.root.sceneStore.readers.readChannel('c','private');
 cloneChannel(root,'private',{kind:'party',recipientIds:['u','u2'],writerIds:[...new Set([...ch.writerIds,'u2'])]});
 const hope=hopeOf(f);
 await emit(click('nc6-shared','vk2roll:'+q,'u',notice));
 assert.ok(root.errors.length);root.errors.length=0;
 assert.equal(state.draws,0);assert.equal(hopeOf(f),hope);
 await emit(click('nc6-shared-u2','vk2roll:'+q,'u2',notice));
 assert.ok(root.errors.length);root.errors.length=0;assert.equal(state.draws,0);
});

test('party notice: the owner rolls once in the published channel; replays and new clicks are inert',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true,faces:[9,4]});
 const hope=hopeOf(f);
 await emit(click('nc6-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.equal(state.draws,2);const after=root.sent.length,hopeAfter=hopeOf(f);
 assert.ok(hopeAfter>=hope-0,'no Hope is spent by the plain roll');
 await emit(click('nc6-roll','vk2roll:'+q,'u',notice));
 await emit(click('nc6-roll-again','vk2roll:'+q,'u',notice));
 root.errors.length=0;
 assert.equal(state.draws,2);assert.equal(hopeOf(f),hopeAfter);
 assert.ok(root.sent.slice(after).every(m=>!m.components?.some(r=>r.components.some(b=>String(b.custom_id).startsWith('vk2roll:')))));
});

test('party notice: a click from the owner\'s private channel does not substitute for the published party channel',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true});
 cloneChannel(root,'own-private',{kind:'private',ownerUserId:'u'});
 const owned=root.root.sceneStore.readers.readChannel('c','own-private');
 assert.equal(owned.kind,'private');
 const hope=hopeOf(f);
 await emit({...click('nc6-private-sub','vk2roll:'+q,'u',notice),channelId:'own-private'});
 const accepted=state.draws>0;
 root.errors.length=0;
 assert.equal(accepted,false,'party-published notice rolled from a private channel');
 assert.equal(hopeOf(f),hope);
});
