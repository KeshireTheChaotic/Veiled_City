import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {openPrivateHookStore} from '../../src/v2/private-hook-store.js';
import {openLegacyReadOnlyRepository} from '../../src/v2/legacy-readonly-repository.js';
const narration='Nessa steps from behind the counter.';
async function fixture(t,{name='Nessa',subject='npc:nessa',motives=false}={}){
 let repo,privateCalls=0,encounterCalls=0,publicCalls=0;const npcPackets=[];t.after(()=>repo?.close());
 const f=await nativeCostFixture(t,{nativeRulesStoreEnabled:true,initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='npc_private'){npcPackets.push(p);return {text:'PORTRAYAL: initiate\nNessa intends to ask a question without exposing her private motives.'};}
  if(p.context.visibility==='gm_private'&&p.context.purpose==='encounter_adjudication'){
   encounterCalls++;return {text:JSON.stringify({npcs:[{actorId:subject,profileRef:'adversary:pale-court-thrall'}],ranges:[{first:'pc',second:subject,band:'Close'}],contacts:[{actorId:subject,label:'Nessa'}]})};
  }
  if(p.context.visibility==='gm_private'){
   privateCalls++;
   if(p.history?.length)return {text:'The new identity remains private.'};
   return {toolCalls:[{id:'identity',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'identity',claim:'An independent night vendor.',subject_ref:subject,record:{key:'night-vendor',attributes:{type:'npc',name,parent_ref:'s'}}}},...(motives?[{id:'owned-goal',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'goal',claim:'OWNED-GOAL-CANARY: Nessa wants to preserve the station.',subject_ref:subject,record:{key:'own-motivation',attributes:{actor_owned:true}}}},{id:'hidden-seed',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'goal',claim:'GM-SEED-CANARY: a hidden future possibility.',subject_ref:subject,record:{key:'hidden-seed',attributes:{}}}}]:[])]};
  }
  publicCalls++;assert.ok(!JSON.stringify(p.context).includes('An independent night vendor.'));assert.ok(!JSON.stringify(p.context).includes('OWNED-GOAL-CANARY'));assert.ok(!JSON.stringify(p.context).includes('GM-SEED-CANARY'));return {text:narration};
 }}});
 const file=join(f.directory,'legacy-world.sqlite'),db=new DatabaseSync(file);
 db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO campaigns(guild_id) VALUES('c'),('foreign');INSERT INTO reference_entries(guild_id,kind,entity_key,display_name,visibility) VALUES('c','npc','the-archivist','The Archivist','gm'),('foreign','npc','foreign-nessa','Nessa','gm');");
 db.close();repo=openLegacyReadOnlyRepository(file);
 for(const [key,value] of Object.entries(repo))if(!Object.hasOwn(f.repository,key)&&key!=='close')f.repository[key]=value;
 f.rootOptions.nativeFeatureRollsEnabled=true;f.restart();
 return {f,repo,npcPackets,get privateCalls(){return privateCalls;},get encounterCalls(){return encounterCalls;},get publicCalls(){return publicCalls;},async look(){const message={id:'look',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'Who is at the counter?',webhookId:null,system:false},fetch=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===message.id?message:fetch(q);f.client.emit('messageCreate',message);await f.root.drain();}};
}
test('default world scope registers autonomous provisional NPCs and enables later native encounters without exposing private records',async t=>{
 const x=await fixture(t),{f}=x;
 assert.ok(f.root.world);const result=await f.root.world.considerScene('c','s');assert.equal(result.status,'considered_private_world');
 const refs=f.root.knowledgeStore.worldRecordRefs('c');assert.equal(refs.length,1);
 const actor=f.root.sceneStore.readers.readActor('c','npc:nessa');assert.equal(actor.name,'Nessa');assert.equal(actor.controllerUserId,null);assert.equal(actor.worldIdentityRef,refs[0]);
 assert.deepEqual(f.root.knowledgeStore.candidateRefs('c','s'),[]);assert.equal(f.sent.length,0);assert.equal(f.root.actionStore.readEncounterOpening('c','s','1'),null);
 f.restart();assert.equal((await f.root.world.considerScene('c','s')).status,'already_considered');assert.equal(x.privateCalls,2);assert.deepEqual(f.root.sceneStore.readers.readActor('c','npc:nessa'),actor);
 await x.look();assert.deepEqual(f.errors,[]);assert.equal(x.encounterCalls,1);assert.equal(x.publicCalls,1);
 const encounter=f.root.actionStore.readEncounterOpening('c','s','1');assert.equal(encounter.npcs[0].actorId,'npc:nessa');
 assert.equal(f.root.actionStore.readTargetingHead('c','s','1','pc','npc:nessa').label.text,'Nessa');
});
test('structured protected names and keys reject world inventions while foreign campaigns do not reserve them',async t=>{
 for(const patch of [{name:'The Archivist'},{name:'the archivist'},{subject:'the-archivist'},{name:'Mira'}]){
  const x=await fixture(t,patch),{f}=x;await f.root.world.considerScene('c','s');
  assert.deepEqual(f.root.knowledgeStore.worldRecordRefs('c'),[]);
  assert.equal(f.root.sceneStore.readers.readActor('c',patch.subject??'npc:nessa'),null);
  assert.equal(f.sent.length,0);
 }
});
test('registered provisional actor is not reset or reclaimed on replay after closing',async t=>{
 const x=await fixture(t),{f}=x;await f.root.world.considerScene('c','s');
 const actor=f.root.sceneStore.readers.readActor('c','npc:nessa'),{revision,controlRevision,...data}=actor;
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'close-npc',records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,status:'closed'}}]},{check(){}});
 f.restart();assert.equal((await f.root.world.considerScene('c','s')).status,'already_considered');
 assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa').status,'closed');assert.equal(x.privateCalls,2);
});

test('private canon reservations remain protected when private imports are opted out',async t=>{
 const x=await fixture(t,{name:'Hidden Witness'}),{f}=x;
 const file=join(f.directory,'private-hooks.sqlite'),store=openPrivateHookStore(file);store.close();
 const db=new DatabaseSync(file);
 try{db.prepare('INSERT INTO vk2_canon_heads VALUES(?,?,?)').run('c','hidden-witness',1);}finally{db.close();}
 assert.equal(f.root.privateHookStore,null);
 await f.root.world.considerScene('c','s');
 assert.deepEqual(f.root.knowledgeStore.worldRecordRefs('c'),[]);assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa'),null);
});
test('default world authoring starts on committed scene reopening without a player message',async t=>{
 const x=await fixture(t),{f}=x;
 f.rootOptions.directorEnabled=true;f.restart();
 for(const status of ['closed','active']){
  const {revision,authorityRevision,participantRevisions,...data}=f.root.sceneStore.readers.readScene('c','s');
  f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'world-reopen-'+status,records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,status}}]},{check(){}});
 }
 await f.root.drain();assert.deepEqual(f.errors,[]);assert.equal(x.privateCalls,2);assert.equal(x.publicCalls,0);assert.equal(f.sent.length,0);assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa').name,'Nessa');
});

test('scene opening authors and registers an NPC before privately planning its own motivation',async t=>{
 const x=await fixture(t,{motives:true}),{f}=x;
 f.rootOptions.directorEnabled=true;f.restart();
 for(const status of ['closed','active']){
  const {revision,authorityRevision,participantRevisions,...data}=f.root.sceneStore.readers.readScene('c','s');
  f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'motivation-'+status,records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,status}}]},{check(){}});
 }
 await f.root.drain();assert.deepEqual(f.errors,[]);assert.equal(x.privateCalls,2);assert.equal(x.npcPackets.length,1);assert.equal(x.publicCalls,0);assert.equal(f.sent.length,0);
 const store=f.root.knowledgeStore,actor=f.root.sceneStore.readers.readActor('c','npc:nessa'),packet=x.npcPackets[0].context;
 assert.equal(actor.kind,'npc');assert.equal(actor.status,'active');assert.equal(packet.actor_ref,actor.id);assert.equal(packet.utterance,'');
 assert.ok(packet.records.some(r=>r.kind==='goal'&&r.authorship.kind==='gm_authored_goal'&&r.text.includes('OWNED-GOAL-CANARY')));
 assert.ok(!JSON.stringify(packet).includes('GM-SEED-CANARY'));assert.equal(store.worldRecordRefs('c').length,3);assert.equal(store.npcPlanRefs('c','s',actor.id).length,1);assert.deepEqual(store.candidateRefs('c','s'),[]);
 f.restart();await f.root.world.considerScene('c','s');await f.root.director.considerScene('c','s');assert.equal(x.npcPackets.length,1);assert.equal(x.privateCalls,2);
 await x.look();assert.deepEqual(f.errors,[]);assert.equal(x.publicCalls,1);assert.equal(f.sent.length,1);
});
