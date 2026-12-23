// NC6 independent check of NC7 06017aee: with publicationMemory restored, contextual odds still require
// a GM statement delivered to this owner. A forged or foreign record, a wrong quotation, and a statement
// whose audience does not include the owner are refused; no plan gains Advantage from them.
// archiveScene is copied from nc07-ordinary-action-roll.test.mjs with an odds-reply hook.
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
 const state={draws:0,intents:0,outcome:null,narrations:[],intentInstructions:[],drafts:[]};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[state.draws++];
 root.rootOptions.onDraft=turn=>{state.drafts.push(turn);};
 root.rootOptions.provider={async generate(p){
  const purpose=p.context.purpose;
  if(purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(purpose==='native_intent_adjudication'){
   state.intents++;state.intentInstructions.push(p.instructions);
   const kinds=p.context.options.map(v=>v.kind),option=p.context.options.find(v=>v.kind==='action.roll_ordinary');
   assert.deepEqual(kinds,['action.roll_ordinary']);assert.deepEqual(option.parameters,{});
   const experience=p.context.experiences.findIndex(v=>v.name==='Archivist');assert.ok(experience>=0);
   if(state.oddsReply){state.records=p.context.records??[];state.contextualOdds=p.context.contextual_odds;return {text:JSON.stringify({decision:'roll',option:option.index,declaration:p.context.utterance,distance:null,bands:[],trait:'Knowledge',difficulty:12,stakes,experience_offer:experience,...state.oddsReply(state.records)})};}
   const gm=state.oddsNext&&p.context.contextual_odds?(p.context.records??[]).find(r=>r.authorship?.kind==='gm_statement'&&r.text.startsWith('The attendant')):null;
   if(state.oddsNext)state.oddsOffered=Boolean(gm);
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:p.context.utterance,distance:null,bands:[],trait:'Knowledge',difficulty:12,stakes,experience_offer:experience,...(gm?{odds:{kind:'advantage',record_ref:gm.ref,excerpt:gm.text.slice(0,20)}}:{})})};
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

const planFor=(f,id)=>f.rules.readNativeOwnerActionRollPlan('c','source:'+createHash('sha256').update(JSON.stringify(['c',id,'pc'])).digest('hex'));
async function afterFailure(t){
 const s=await archiveScene(t,{party:true,faces:[4,1]});
 await s.emit(s.click('nc6-fail-roll','vk2roll:'+s.q,'u',s.notice));assert.deepEqual(s.root.errors,[]);
 assert.deepEqual(s.f.rules.pendingRollMetadata('c','u','s','pc'),[]);
 return s;
}
async function declare(root,id){
 const m={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'"The clerk\'s last sign-out," I say, and I try to talk her into reading me the destination.',webhookId:null,system:false},fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async q=>q.message===id?m:fetch(q);root.client.emit('messageCreate',m);await root.root.drain();
}
const gmOf=records=>records.find(r=>r.authorship?.kind==='gm_statement'&&r.text.startsWith('The attendant'));

test('contextual odds citing a record outside the entitled context, or a wrong quotation, are refused',async t=>{
 const {f,root,state}=await afterFailure(t);
 const cases=[
  records=>({odds:{kind:'advantage',record_ref:'testimony:'+'f'.repeat(64),excerpt:'The attendant'}}),
  records=>({odds:{kind:'advantage',record_ref:gmOf(records).ref,excerpt:'words she never said'}}),
  records=>({odds:{kind:'disadvantage',record_ref:gmOf(records).ref.replace(/.$/,c=>c==='0'?'1':'0'),excerpt:gmOf(records).text.slice(0,20)}}),
 ];
 let n=0;
 for(const reply of cases){
  state.oddsReply=reply;const id='nc6-forged-'+(n++);
  await declare(root,id);root.errors.length=0;
  assert.ok(gmOf(state.records),'a delivered GM statement is in context');
  assert.equal(planFor(f,id),null,'no plan from refused odds');
  assert.equal(state.drafts.at(-1).metrics.intent.status,'unresolved');
 }
 // Control: the genuine delivered statement is accepted.
 state.oddsReply=records=>({odds:{kind:'advantage',record_ref:gmOf(records).ref,excerpt:gmOf(records).text.slice(0,20)}});
 await declare(root,'nc6-genuine');assert.deepEqual(root.errors,[]);
 assert.ok(planFor(f,'nc6-genuine').prospectiveRequest.termProof.modifiers.some(m=>m.kind==='advantage'));
});

test('a delivered GM statement is not entitled evidence for a source whose audience is not its recipients',async t=>{
 const {f,root,state}=await afterFailure(t);
 state.oddsReply=()=>({});await declare(root,'nc6-probe');root.errors.length=0;
 const ref=gmOf(state.records).ref;
 const memory=root.root.publicationMemory;
 const plan=planFor(f,'nc6-probe');assert.ok(plan);
 const sourceRef='source:'+createHash('sha256').update(JSON.stringify(['c','nc6-probe','pc'])).digest('hex');
 const source={id:sourceRef,campaign:'c',scene:'s',principal:'u',recipients:['u'],actors:['pc']};
 const record=root.root.knowledgeStore.metadata('c',ref);
 assert.ok(record,'GM statement row');
 assert.equal(memory.entitled(record,source),true,'delivered to the owner');
 assert.equal(memory.entitled(record,{...source,recipients:['u2']}),false,'another player is not entitled');
 assert.equal(memory.entitled(record,{...source,recipients:['u','u2']}),false,'a wider audience is not entitled');
 assert.equal(memory.entitled(record,{...source,campaign:'other'}),false,'another campaign is not entitled');
});
