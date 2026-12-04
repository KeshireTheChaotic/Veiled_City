import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {openLegacyReadOnlyRepository} from '../../src/v2/legacy-readonly-repository.js';
const quote='Nessa leaves the station through the outer door.';
async function fixture(t,{mode='valid'}={}){
 let f,repo;const results=[];t.after(()=>repo?.close());
 f=await nativeCostFixture(t,{nativeRulesStoreEnabled:true,initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='npc_private')return {text:JSON.stringify({portrayal:null,proposal:'Nessa follows her own lead.'})};
  if(p.context.visibility==='gm_private'){
   if(mode==='index'&&p.context.scene==='s2'&&!p.history?.length)return {toolCalls:[{id:'index',name:'context_read',arguments:{topic:'knowledge',focus:'world:index'}}]};
   if(p.history?.length){results.push(...p.history.flatMap(h=>h.toolResults??[]));return {text:'Retain accepted continuity privately.'};}
   const source_ref=p.context.source_ref;
   if(p.context.opportunity?.kind==='delivered_world_candidates'){
    const candidate=p.context.opportunity.candidates[0];
    return {toolCalls:[{id:'departure',name:'knowledge_propose',arguments:{source_ref,kind:'observation',subject_ref:'npc:nessa',claim:mode==='forged'?'Nessa teleports elsewhere.':candidate.claim,record:{key:'departure',attributes:{scene_departure:true,candidate_ref:candidate.id}}}}]};
   }
   if(p.context.scene==='s2'){
    const ref=f.root.knowledgeStore.worldRecordRefs('c').find(r=>f.root.knowledgeStore.metadata('c',r).attributes.scene_departure===true);
    return {toolCalls:[{id:'arrival',name:'knowledge_propose',arguments:{source_ref,kind:'observation',subject_ref:'npc:nessa',claim:'Nessa arrives to follow her own lead.',record:{key:'arrival-s2',attributes:{scene_arrival:true,departure_ref:mode==='wrong-ref'?'missing':ref??'missing'}}}}]};
   }
   return {toolCalls:[{id:'birth',name:'knowledge_propose',arguments:{source_ref,kind:'identity',subject_ref:'npc:nessa',claim:'An independent night vendor.',record:{key:'nessa',attributes:{type:'npc',name:'Nessa',parent_ref:'s'}}}}]};
  }
  if(!p.history?.length)return {toolCalls:[{id:'candidate',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',claim:mode==='unquoted'?'Nessa leaves through the hidden gate.':quote}}]};
  return {text:quote};
 }}});
 const file=join(f.directory,'legacy-placement.sqlite'),db=new DatabaseSync(file);db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));db.exec("INSERT INTO campaigns(guild_id) VALUES('c')");db.close();
 repo=openLegacyReadOnlyRepository(file);for(const [k,v] of Object.entries(repo))if(!Object.hasOwn(f.repository,k)&&k!=='close')f.repository[k]=v;
 f.rootOptions.directorEnabled=true;f.restart();await f.root.world.considerScene('c','s');
 async function depart(){
  const m={id:'depart',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'What does Nessa do?',webhookId:null,system:false},fetch=f.channel.messages.fetch;
  f.channel.messages.fetch=async q=>q.message===m.id?m:fetch(q);f.client.emit('messageCreate',m);await f.root.drain();return m;
 }
 async function arrive(){
  f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'destination',records:[{kind:'scene',expectedRevision:null,data:{id:'s2',campaignId:'c',sessionId:'sess',status:'active',participants:[]}}]},{check(){}});
  await f.root.drain();
 }
 return {f,results,depart,arrive};
}
test('P1-03-D ordinary delivered departure and later arrival preserve identity and both live scenes',async t=>{
 const x=await fixture(t),{f}=x,read=()=>f.root.sceneStore.readers.readActor('c','npc:nessa'),before=read(),life=f.root.actionStore.readNpcArrivalStatus('c',before.id),pc=f.root.sceneStore.readers.readActor('c','pc');
 const m=await x.depart();assert.equal(read().status,'closed',JSON.stringify([x.results,f.errors]));assert.equal(read().revision,'2');
 assert.deepEqual(f.root.sceneStore.sceneNpcRefs('c','s'),[]);
 await x.arrive();const next=read();assert.equal(next.sceneId,'s2',JSON.stringify([x.results,f.errors]));assert.equal(next.status,'active');assert.equal(next.revision,'3');assert.equal(next.worldIdentityRef,before.worldIdentityRef);
 assert.equal(f.root.sceneStore.readers.readScene('c','s').status,'active');assert.deepEqual(f.root.actionStore.readNpcArrivalStatus('c',before.id),life);assert.deepEqual(f.root.sceneStore.readers.readActor('c','pc'),pc);assert.deepEqual(f.root.sceneStore.sceneNpcRefs('c','s2'),[before.id]);assert.deepEqual(f.errors,[]);
 f.restart();f.client.emit('messageCreate',m);await f.root.drain();assert.deepEqual(read(),next);
});
test('P1-03-D forged, undelivered, and missing departure evidence cannot relocate an actor',async t=>{
 for(const mode of ['forged','unquoted','wrong-ref']){
  const x=await fixture(t,{mode}),{f}=x,read=()=>f.root.sceneStore.readers.readActor('c','npc:nessa');
  const before=read();await x.depart();const departed=read();
  if(mode==='wrong-ref')assert.equal(departed.status,'closed',JSON.stringify(x.results));else assert.deepEqual(departed,before,mode);
  await x.arrive();assert.deepEqual(read(),departed,mode);assert.deepEqual(f.root.sceneStore.sceneNpcRefs('c','s2'),[]);
 }
});

test('P1-03-D pending owner decisions block ordinary NPC departure',async t=>{
 const x=await fixture(t),{f}=x,before=f.root.sceneStore.readers.readActor('c','npc:nessa');
 f.root.actionStore.create({id:'pending-placement-guard',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',sourceRef:f.source.id,sourceRevision:f.source.revision,kind:'hope_cost'},{check(){}});
 assert.equal(f.root.actionStore.readOwnerSpotlightBusy('c','pc'),true);
 await x.depart();assert.deepEqual(f.root.sceneStore.readers.readActor('c','npc:nessa'),before);
 assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,1);
});

test('P1-03-D departed independent NPC remains GM-owned in private index and native snapshot',async t=>{
 const x=await fixture(t,{mode:'index'}),{f}=x;await x.depart();await x.arrive();
 const actor=f.root.sceneStore.readers.readActor('c','npc:nessa');assert.equal(actor.status,'closed');
 const index=x.results.find(v=>v.id==='index').result;
 const e=index.entities.find(v=>v.id===actor.id);assert.equal(e.status,'closed');assert.equal(e.human_controlled,false);
 const snapshot=f.root.world.readMechanicalSnapshot('c','s2');assert.equal(snapshot.entities.find(v=>v.id===actor.id).humanControlled,false);
 assert.equal(snapshot.entities.find(v=>v.id==='pc').humanControlled,true);assert.deepEqual(f.errors,[]);
});