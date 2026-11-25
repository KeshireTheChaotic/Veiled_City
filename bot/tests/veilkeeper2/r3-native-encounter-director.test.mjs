import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {openLegacyReadOnlyRepository} from '../../src/v2/legacy-readonly-repository.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
const narration='A tall figure waits beside the door.';
const valid={attackAccess:[{actorId:'npc',availability:'available'}],npcs:[{actorId:'npc',profileRef:'adversary:pale-court-thrall'}],ranges:[{first:'pc',second:'npc',band:'Close'}],contacts:[{actorId:'npc',label:'A tall figure'}]};
async function fixture(t,plan=valid,{withNpc=true,sendFailure=false,editDuringAdjudication=false}={}){
 let privateCalls=0,publicCalls=0,lastSource,packet,repository,registry,latestMessage; t.after(()=>{registry?.close();repository?.close();});
 const f=await nativeCostFixture(t,{nativeRulesStoreEnabled:true,initialCost:false,characterName:'Mira',sendFailure,provider:{generate:async p=>{
  if(p.context.visibility==='gm_private'){privateCalls++;packet=p.context;if(editDuringAdjudication)latestMessage.content='I retract that declaration.';return {text:JSON.stringify(typeof plan==='function'?plan(privateCalls,p.context):plan)};}
  publicCalls++;lastSource=p.context.source_ref;return {text:narration};
 }}});
 const file=join(f.directory,'legacy-test.sqlite'),db=new DatabaseSync(file);db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));db.close();
 repository=openLegacyReadOnlyRepository(file);
 for(const [key,value] of Object.entries(repository))if(!Object.hasOwn(f.repository,key)&&key!=='close')f.repository[key]=value;
 if(withNpc)f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'setup',sourceRef:'independent-npc',records:[{kind:'actor',expectedRevision:null,data:{id:'npc',name:'SECRET_NPC_NAME',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}]},{check(){}});
 f.rootOptions.nativeFeatureRollsEnabled=true;f.restart();
 registry=openSourceRegistry(join(f.directory,'sources.sqlite'));
 async function send(id='look'){
  const m={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'Who is by the door?',webhookId:null,system:false},fetch=f.channel.messages.fetch;
  latestMessage=m;f.channel.messages.fetch=async q=>q.message===id?m:fetch(q);
  f.client.emit('messageCreate',m);await f.root.drain();return m;
 }
 function source(){const canonical=createCanonicalActorReaders({sceneStore:f.root.sceneStore,actionStore:f.root.actionStore,characterRepository:f.repository}),authority=createSourceAuthority({...canonical.readers,readActor:canonical.readConversationActor,sourceRegistry:registry});return authority.authenticate(authority.eventForReference(lastSource));}
 return {f,send,source,get privateCalls(){return privateCalls;},get publicCalls(){return publicCalls;},get packet(){return packet;}};
}
test('delivered narration drives native encounter initialization and entitled contacts without model-provided stats',async t=>{
 const x=await fixture(t),{f}=x,pc=f.root.actionStore.readPcLife('c','pc');
 const msg=await x.send();
 assert.deepEqual(f.errors,[]);assert.equal(x.privateCalls,1);assert.equal(x.publicCalls,1);
 assert.equal(x.packet.purpose,'encounter_adjudication');assert.equal(x.packet.independentNpcs[0].name,'SECRET_NPC_NAME');
 assert.equal(f.sent.length,1);assert.equal(f.sent[0].content,narration);assert.ok(!f.sent[0].content.includes('SECRET_NPC_NAME'));
 const encounter=f.root.actionStore.readEncounterOpening('c','s','1');
 assert.equal(encounter.npcs[0].profileRef,'adversary:pale-court-thrall');assert.equal(encounter.npcs[0].difficulty,10);assert.deepEqual(encounter.npcs[0].hp,{current:1,max:1});
 assert.equal(encounter.ranges[0].band,'Close');
 const access=f.root.actionStore.readEncounterAttackAccessHead('c','s','1','npc','pc');assert.equal(access.availability,'available');assert.equal(access.publicationAuthority,false);
 const head=f.root.actionStore.readTargetingHead('c','s','1','pc','npc');assert.equal(head.label.text,'A tall figure');assert.equal(head.npcKnowledge,false);
 const targets=f.root.r3.actions.targets(x.source()).targets;assert.deepEqual(targets,[{target_ref:head.targetRef,label:'A tall figure'}]);
 assert.deepEqual(f.root.actionStore.readPcLife('c','pc'),pc);
 f.restart();f.client.emit('messageCreate',msg);await f.root.drain();assert.equal(x.privateCalls,1);assert.equal(f.sent.length,1);
 await x.send('another-look');assert.equal(x.privateCalls,1);assert.equal(x.publicCalls,2);assert.deepEqual(f.root.actionStore.readTargetingHead('c','s','1','pc','npc'),head);assert.deepEqual(f.errors,[]);
});
test('invalid GM plan cannot initialize fabricated profiles, PC movement, or undelivered target descriptions',async t=>{
 for(const plan of [{...valid,npcs:[{actorId:'npc',profileRef:'adversary:imaginary'}]},{...valid,npcs:[{actorId:'pc',profileRef:'adversary:pale-court-thrall'}]},{...valid,contacts:[{actorId:'npc',label:'SECRET_NPC_NAME'}]},{...valid,ranges:[{first:'pc',second:'npc',band:'Invented'}]},{...valid,npcs:[{...valid.npcs[0],hp:999}]}]){
  const x=await fixture(t,plan);await x.send();assert.equal(x.privateCalls,1);assert.equal(x.f.sent.length,1);assert.equal(x.f.errors.length,1);assert.equal(x.f.errors[0].stage,'native_encounter_adjudication');
  assert.equal(x.f.root.actionStore.readEncounterOpening('c','s','1'),null);assert.equal(x.f.root.actionStore.readTargetingHead('c','s','1','pc','npc'),null);
 }
});
test('ordinary NPC-free narration and uncertain delivery invoke no encounter model call',async t=>{
 for(const options of [{withNpc:false},{sendFailure:true}]){
  const x=await fixture(t,valid,options);await x.send();assert.equal(x.privateCalls,0);assert.equal(x.f.root.actionStore.readEncounterOpening('c','s','1'),null);
 }
});

test('later delivered sight can establish a missing contact without reinitializing an existing encounter',async t=>{
 const x=await fixture(t,(n,packet)=>n===1?{...valid,contacts:[]}:{npcs:[],ranges:[],contacts:valid.contacts});
 await x.send();const before=x.f.root.actionStore.readEncounterOpening('c','s','1');assert.ok(before);
 assert.equal(x.f.root.actionStore.readTargetingHead('c','s','1','pc','npc'),null);
 await x.send('second-look');assert.equal(x.privateCalls,2);assert.equal(x.packet.existingEncounter.id,before.id);assert.deepEqual(x.packet.profiles,[]);
 assert.deepEqual(x.f.root.actionStore.readEncounterOpening('c','s','1'),before);
 assert.equal(x.f.root.actionStore.readTargetingHead('c','s','1','pc','npc').label.text,'A tall figure');assert.deepEqual(x.f.errors,[]);
});
test('live source edit during private adjudication withholds encounter and contact commits',async t=>{
 const x=await fixture(t,valid,{editDuringAdjudication:true});await x.send();
 assert.equal(x.privateCalls,1);assert.equal(x.f.sent.length,1);assert.equal(x.f.errors.length,1);
 assert.equal(x.f.errors[0].stage,'native_encounter_adjudication');
 assert.equal(x.f.root.actionStore.readEncounterOpening('c','s','1'),null);
 assert.equal(x.f.root.actionStore.readTargetingHead('c','s','1','pc','npc'),null);
});
