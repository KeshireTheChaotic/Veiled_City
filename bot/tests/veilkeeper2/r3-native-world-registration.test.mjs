import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {openPrivateHookStore} from '../../src/v2/private-hook-store.js';
import {openLegacyReadOnlyRepository} from '../../src/v2/legacy-readonly-repository.js';
const narration='Nessa steps from behind the counter.';
async function fixture(t,{name='Nessa',subject='npc:nessa',motives=false,failWriter=false,onWriterContinuation=null,arrival=false}={}){
 let repo,privateCalls=0,encounterCalls=0,publicCalls=0;const npcPackets=[];t.after(()=>repo?.close());
 const f=await nativeCostFixture(t,{nativeRulesStoreEnabled:true,initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='npc_private'){npcPackets.push(p);return {text:JSON.stringify({portrayal:'initiate',proposal:'Nessa intends to ask a question without exposing her private motives.'})};}
  if(p.context.visibility==='gm_private'&&p.context.purpose==='encounter_adjudication'){
   encounterCalls++;return {text:JSON.stringify({npcs:[{actorId:subject,profileRef:'adversary:pale-court-thrall'}],ranges:[{first:'pc',second:subject,band:'Close'}],contacts:[{actorId:subject,label:'Nessa'}]})};
  }
  if(p.context.visibility==='gm_private'){
   privateCalls++;
   if(arrival&&p.context.scene==='s2'&&!p.history?.length)return {toolCalls:[{id:'arrival',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',subject_ref:subject,claim:'Nessa arrives to follow up her own investigation.',record:{key:'nessa-arrival-s2',attributes:{scene_arrival:true}}}}]};
   if(p.history?.length){await onWriterContinuation?.(f);if(failWriter)throw new Error('Writer lost after native knowledge commit');return {text:'The new identity remains private.'};}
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

test('accepted NPC identity and motivation register and plan despite later private writer failure',async t=>{
 const x=await fixture(t,{motives:true,failWriter:true}),{f}=x;
 f.rootOptions.directorEnabled=true;f.restart();
 for(const status of ['closed','active']){
  const {revision,authorityRevision,participantRevisions,...data}=f.root.sceneStore.readers.readScene('c','s');
  f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'writer-failure-'+status,records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,status}}]},{check(){}});
 }
 await f.root.drain();
 assert.equal(f.errors.length,1);assert.equal(f.errors[0].stage,'native_world_authoring');
 assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,3);
 const actor=f.root.sceneStore.readers.readActor('c','npc:nessa');
 assert.equal(actor.kind,'npc');assert.equal(actor.status,'active');assert.equal(x.npcPackets.length,1);
 assert.ok(x.npcPackets[0].context.records.some(r=>r.text.includes('OWNED-GOAL-CANARY')));
 assert.equal(f.root.knowledgeStore.npcPlanRefs('c','s',actor.id).length,1);assert.equal(f.sent.length,0);assert.equal(x.privateCalls,2);
 f.restart();await f.root.world.considerScene('c','s');assert.deepEqual(f.root.sceneStore.readers.readActor('c',actor.id),actor);assert.equal(x.privateCalls,2);
});
test('interrupted actor registration repairs on next authorized ordinary message after cold restart without repeating inference',async t=>{
 const x=await fixture(t),{f}=x,db=new DatabaseSync(join(f.directory,'scenes.sqlite'));
 try{
  db.exec("CREATE TRIGGER fault_world_registration BEFORE INSERT ON vk2_scene_history WHEN NEW.kind='actor' AND NEW.id='npc:nessa' BEGIN SELECT RAISE(ABORT,'injected actor registration fault'); END;");
  const result=await f.root.world.considerScene('c','s');
  assert.equal(result.registration.status,'registration_held');
  assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa'),null);
  assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,1);
  assert.equal(x.privateCalls,2);assert.equal(f.errors.at(-1).stage,'native_world_registration');
 }finally{db.exec('DROP TRIGGER IF EXISTS fault_world_registration');db.close();}
 f.rootOptions.directorEnabled=true;f.restart();f.errors.length=0;
 await x.look();
 assert.deepEqual(f.errors,[]);assert.equal(x.privateCalls,2);assert.equal(x.publicCalls,1);assert.equal(x.encounterCalls,1);
 const a=f.root.sceneStore.readers.readActor('c','npc:nessa');assert.equal(a.name,'Nessa');
 assert.equal(f.root.actionStore.readTargetingHead('c','s','1','pc','npc:nessa').label.text,'Nessa');
 assert.equal(f.root.sceneStore.history('c','actor',a.id).length,1);
 assert.equal(f.root.world.recoverScene('c','s').status,'already_registered');
 assert.equal(f.sent.length,1);
});
test('world registration never projects accepted records into a closed opening after inference failure',async t=>{
 const x=await fixture(t,{failWriter:true,onWriterContinuation:f=>{
  const {revision,authorityRevision,participantRevisions,...data}=f.root.sceneStore.readers.readScene('c','s');
  f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'close-before-register',records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,status:'closed'}}]},{check(){}});
 }}),{f}=x;
 const result=await f.root.world.considerScene('c','s');assert.equal(result.status,'private_authoring_held');assert.equal(result.registration.status,'registration_held');
 assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa'),null);
 assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,1);assert.equal(x.privateCalls,2);assert.equal(f.sent.length,0);
 assert.throws(()=>f.root.world.recoverScene('c','s'),/Committed native scene opening/);
});
test('concurrent caller cannot project a partially authored NPC before its writer finishes',async t=>{
 let release,ready;const started=new Promise(r=>ready=r),gate=new Promise(r=>release=r);
 const x=await fixture(t,{onWriterContinuation:async()=>{ready();await gate;}}),{f}=x;
 const first=f.root.world.considerScene('c','s');await started;
 try{
  assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,1);
  assert.equal((await f.root.world.considerScene('c','s')).status,'already_considered');
  assert.equal(f.root.world.recoverScene('c','s').status,'authoring_in_progress');
  assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa'),null);
 }finally{release();}
 const result=await first;assert.equal(result.registration.registered,1);
 assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa').name,'Nessa');assert.equal(x.privateCalls,2);
});

test('P1-03-E verified owner interest promotes only the established mundane identity; replay and OOC cannot inflate it',async t=>{
 const {createHash}=await import('node:crypto'),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 let f,repository,worldCalls=0;const inspected=[];
 t.after(()=>repository?.close());
 f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='npc_private')return {text:JSON.stringify({portrayal:null,proposal:'Nessa waits.'})};
  if(p.context.visibility==='gm_private'){
   worldCalls++;
   if(worldCalls===1)return {toolCalls:[{id:'birth',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'identity',claim:'Nessa runs a quiet tea stall.',subject_ref:'npc:nessa',record:{key:'vendor',attributes:{type:'npc',name:'Nessa',parent_ref:'s'}}}}]};
   if(p.history?.length){inspected.push(...p.history.flatMap(h=>h.toolResults));return {text:'The existing identity is retained privately.'};}
   return {toolCalls:[{id:'inspect',name:'context_read',arguments:{topic:'knowledge',focus:f.root.knowledgeStore.worldRecordRefs('c')[0]}}]};
  }
  if(!p.history?.length)return {toolCalls:[{id:'speech',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'testimony',subject_ref:'npc:nessa',claim:'The tea is ready.',speech:{rendered:'Nessa says, "The tea is ready."'}}}]};
  return {text:'Nessa says, "The tea is ready."'};
 }}});
 const file=join(f.directory,'legacy-persistence.sqlite'),db=new DatabaseSync(file);db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));db.close();
 repository=openLegacyReadOnlyRepository(file);for(const [k,v] of Object.entries(repository))if(!Object.hasOwn(f.repository,k)&&k!=='close')f.repository[k]=v;
 f.rootOptions.directorEnabled=true;f.restart();
 await f.root.world.considerScene('c','s');
 const [ref]=f.root.knowledgeStore.worldRecordRefs('c'),row=f.root.knowledgeStore.metadata('c',ref),key='world-identity-persistence:'+hash(['c',ref,row.subjectRef,row.attributes]);
 assert.equal(row.persistence,'provisional');assert.ok(f.root.sceneStore.readers.readActor('c','npc:nessa'));
 const send=async(id,content)=>{const message={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content,webhookId:null,system:false},fetch=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===id?message:fetch(q);f.client.emit('messageCreate',message);await f.root.drain();return message;};
 await send('ooc','OOC: Nessa Nessa Nessa.');
 assert.equal(f.root.recallStore.readCauses('c').length,0);
 for(let i=0;i<6;i++)await send('interest-'+i,'Nessa, may I ask about tea number '+i+'?');
 assert.equal(f.root.recallStore.readCauses('c').length,6);assert.equal(f.root.knowledgeStore.proposal('c',key),null);
 await send('duplicate','Nessa, may I ask about tea number 0?');
 assert.equal(f.root.knowledgeStore.proposal('c',key),null);
 const message=await send('interest-6','Nessa, may I ask about tea number 6?');
 const promotion=f.root.knowledgeStore.proposal('c',key);
 assert.ok(promotion,JSON.stringify(f.errors));assert.equal(promotion.score,21);assert.equal(promotion.evidence.length,7);assert.equal(promotion.canonAuthority,false);assert.equal(promotion.publicationAuthority,false);assert.equal(promotion.executionAuthority,false);assert.equal(promotion.visibility,'gm');
 assert.deepEqual(f.root.knowledgeStore.metadata('c',ref),row);assert.equal(f.root.knowledgeStore.candidateRefs('c','s').includes(ref),false);assert.equal(f.root.actionStore.readHope('c','pc').hope,3);
 const before=f.root.recallStore.readCauses('c').length;f.restart();f.client.emit('messageCreate',message);await f.root.drain();assert.equal(f.root.recallStore.readCauses('c').length,before);
 for(const status of ['closed','active']){const {revision,authorityRevision,participantRevisions,...data}=f.root.sceneStore.readers.readScene('c','s');f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'persistence-'+status,records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,status}}]},{check(){}});}
 await f.root.drain();
 assert.ok(inspected.some(v=>v.result?.ref===ref&&v.result?.persistence==='durable'),JSON.stringify(inspected));
 assert.deepEqual(f.errors,[]);assert.deepEqual(f.root.knowledgeStore.proposal('c',key),promotion);
});

test('P1-03-D/E recurring independent NPC can arrive from a closed scene without identity or resource reset',async t=>{
 const x=await fixture(t,{arrival:true,motives:true}),{f}=x;
 await f.root.world.considerScene('c','s');await x.look();
 const actor=f.root.sceneStore.readers.readActor('c','npc:nessa'),identity=f.root.knowledgeStore.metadata('c',actor.worldIdentityRef),life=f.root.actionStore.readNpcArrivalStatus('c',actor.id),pc=f.root.sceneStore.readers.readActor('c','pc');
 assert.equal(life.eligible,true);assert.equal(life.resourceRevision,1);
 f.rootOptions.directorEnabled=true;f.restart();
 const {revision,authorityRevision,participantRevisions,...data}=f.root.sceneStore.readers.readScene('c','s');
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'transition-close',records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,status:'closed'}}]},{check(){}});
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'transition-open',records:[{kind:'scene',expectedRevision:null,data:{id:'s2',campaignId:'c',sessionId:'sess',status:'active',participants:[]}}]},{check(){}});
 await f.root.drain();assert.deepEqual(f.errors,[]);
 const next=f.root.sceneStore.readers.readActor('c',actor.id);assert.equal(next.sceneId,'s2');assert.equal(next.revision,'2');assert.equal(next.controlRevision,'2');assert.equal(next.worldIdentityRef,actor.worldIdentityRef);
 assert.deepEqual(f.root.knowledgeStore.metadata('c',actor.worldIdentityRef),identity);assert.deepEqual(f.root.actionStore.readNpcArrivalStatus('c',actor.id),life);assert.deepEqual(f.root.sceneStore.readers.readActor('c','pc'),pc);
 assert.deepEqual(f.root.sceneStore.sceneNpcRefs('c','s'),[]);assert.deepEqual(f.root.sceneStore.sceneNpcRefs('c','s2'),[actor.id]);assert.equal(f.root.actionStore.readEncounterOpening('c','s2','1'),null);
 assert.ok(x.npcPackets.some(p=>p.context.scene==='s2'||p.context.scene_ref==='s2'),JSON.stringify(x.npcPackets.map(p=>p.context)));
 const calls=x.privateCalls;f.restart();assert.equal((await f.root.world.considerScene('c','s2')).status,'already_considered');assert.equal(x.privateCalls,calls);assert.deepEqual(f.root.sceneStore.readers.readActor('c',actor.id),next);
});
test('P1-03-D/E scene arrival cannot take an NPC from a live scene, reclaim a proxy, or reopen a closed actor',async t=>{
 for(const status of ['active-scene','closed-actor','proxy']){
  const x=await fixture(t,{arrival:true}),{f}=x;
  await f.root.world.considerScene('c','s');
  if(status!=='active-scene'){
   const {revision,authorityRevision,participantRevisions,...data}=f.root.sceneStore.readers.readScene('c','s');
   f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'close-origin',records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,status:'closed'}}]},{check(){}});
   const {revision:ar,controlRevision,...a}=f.root.sceneStore.readers.readActor('c','npc:nessa');
   f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'change-origin-actor',records:[{kind:'actor',expectedRevision:Number(ar),data:{...a,...(status==='closed-actor'?{status:'closed'}:{controllerUserId:'u',controlRole:'proxy',proxyAuthorized:true,delegationRef:'delegation'})}}]},{check(){}});
  }
  const before=f.root.sceneStore.readers.readActor('c','npc:nessa');
  f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'open-destination',records:[{kind:'scene',expectedRevision:null,data:{id:'s2',campaignId:'c',sessionId:'sess',status:'active',participants:[]}}]},{check(){}});
  await f.root.world.considerScene('c','s2');
  assert.deepEqual(f.root.sceneStore.readers.readActor('c','npc:nessa'),before);assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,1);assert.deepEqual(f.root.sceneStore.sceneNpcRefs('c','s2'),[]);
 }
});

test('P1-03-E independently accepted location observations reuse weighted identity promotion without granting travel',async t=>{
 let f,repository,worldCalls=0,latestId,quote;const inspected=[];
 t.after(()=>repository?.close());
 f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='gm_private'){
   worldCalls++;
   if(p.history?.length){inspected.push(...p.history.flatMap(h=>h.toolResults??[]));return {text:'Retain the ordinary observation privately.'};}
   if(p.context.opportunity?.kind==='delivered_world_candidates')return {toolCalls:[{id:'observation',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',subject_ref:'location:tea-arcade',claim:p.context.opportunity.deliveredNarration,record:{key:'arcade-observation-'+latestId,attributes:{}}}}]};
   if(p.context.scene==='s2')return {toolCalls:[{id:'inspect',name:'context_read',arguments:{topic:'knowledge',focus:f.root.knowledgeStore.worldRecordRefs('c').find(r=>f.root.knowledgeStore.metadata('c',r).kind==='identity')}}]};
   return {toolCalls:[{id:'birth',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'identity',claim:'An ordinary local arcade.',subject_ref:'location:tea-arcade',record:{key:'tea-arcade',attributes:{type:'location',name:'Tea Arcade',parent_ref:'s'}}}}]};
  }
  if(!p.history?.length)return {toolCalls:[{id:'observed',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',claim:quote}}]};
  return {text:quote};
 }}});
 const file=join(f.directory,'legacy-location-persistence.sqlite'),db=new DatabaseSync(file);db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));db.close();
 repository=openLegacyReadOnlyRepository(file);for(const [k,v] of Object.entries(repository))if(!Object.hasOwn(f.repository,k)&&k!=='close')f.repository[k]=v;
 f.rootOptions.directorEnabled=true;f.restart();
 await f.root.world.considerScene('c','s');
 const [ref]=f.root.knowledgeStore.worldRecordRefs('c'),row=f.root.knowledgeStore.metadata('c',ref),before=f.root.sceneStore.readers.readActor('c','pc'),life=f.root.actionStore.readPcLife('c','pc');
 const {createHash}=await import('node:crypto'),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),key='world-identity-persistence:'+hash(['c',ref,row.subjectRef,row.attributes]);
 assert.equal(row.attributes.type,'location');
 const send=async(id,content,n)=>{latestId=id;quote='From the public pavement, the Tea Arcade sign displays notice '+n+'.';const message={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content,webhookId:null,system:false},fetch=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===id?message:fetch(q);f.client.emit('messageCreate',message);await f.root.drain();return message;};
 await send('ooc','OOC: Tea Arcade.',0);assert.equal(f.root.recallStore.readCauses('c').length,0);
 for(let i=0;i<6;i++)await send('loc-'+i,'What notice '+i+' is visible at Tea Arcade?',i);
 assert.equal(f.root.recallStore.readCauses('c').length,6);assert.equal(f.root.knowledgeStore.proposal('c',key),null);
 const msg=await send('loc-6','What notice 6 is visible at Tea Arcade?',6);
 const promoted=f.root.knowledgeStore.proposal('c',key);assert.ok(promoted,JSON.stringify(f.errors));assert.equal(promoted.score,21);assert.equal(promoted.evidence.length,7);
 assert.deepEqual(f.root.knowledgeStore.metadata('c',ref),row);assert.deepEqual(f.root.sceneStore.readers.readActor('c','pc'),before);assert.deepEqual(f.root.actionStore.readPcLife('c','pc'),life);
 assert.ok(!f.root.knowledgeStore.candidateRefs('c','s').includes(ref));
 const count=f.root.recallStore.readCauses('c').length;f.restart();f.client.emit('messageCreate',msg);await f.root.drain();assert.equal(f.root.recallStore.readCauses('c').length,count);
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'loc-new-scene',records:[{kind:'scene',expectedRevision:null,data:{id:'s2',campaignId:'c',sessionId:'sess',status:'active',participants:[]}}]},{check(){}});
 await f.root.drain();assert.ok(inspected.some(v=>v.result?.ref===ref&&v.result?.persistence==='durable'),JSON.stringify(inspected));assert.deepEqual(f.errors,[]);
});

test('P1-03-E exact private prose collisions reserve identities without exposing protected text or cross-campaign names',async t=>{
 for(const [name,source] of [['Aster Vale','legacy'],['Bronze Archivist','private'],['Foreign Custodian','foreign'],['Vale','partial']]){
  // The partial-token case is deliberately a distinct string rather than
  // relying on an alias or fuzzy name extraction.
  const actualName=source==='partial'?'Valeria':name,x=await fixture(t,{name:actualName}),{f}=x;
  const legacy=new DatabaseSync(join(f.directory,'legacy-world.sqlite'));
  try{legacy.prepare("INSERT INTO canon_events(id,guild_id,canon_key,value,visibility,status) VALUES(?,?,?,?,?,?)").run('hidden-fact','c','unrelated-chronicle','PROTECTED-CANARY: Aster Vale guards the old archive.','gm','current');legacy.prepare("INSERT INTO canon_events(id,guild_id,canon_key,value,visibility,status) VALUES(?,?,?,?,?,?)").run('foreign-fact','foreign','unrelated-chronicle','Foreign Custodian guards the archive.','gm','current');}finally{legacy.close();}
  const file=join(f.directory,'private-hooks.sqlite'),store=openPrivateHookStore(file);store.close();
  const db=new DatabaseSync(file);
  try{db.prepare('INSERT INTO vk2_private_narratives VALUES(?,?,?,?)').run('c','pc',1,JSON.stringify({text:'SECRET-CANARY: The Bronze Archivist waits below the bridge.',visibility:'gm',campaignId:'c',characterId:'pc',revision:1}));}finally{db.close();}
  assert.equal(f.root.privateHookStore,null);
  await f.root.world.considerScene('c','s');
  const rows=f.root.knowledgeStore.worldRecordRefs('c');
  if(['legacy','private'].includes(source)){assert.deepEqual(rows,[]);assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa'),null);}
  else {assert.equal(rows.length,1);assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa').name,actualName);}
  assert.ok(!JSON.stringify(f.errors).includes('PROTECTED-CANARY'));assert.ok(!JSON.stringify(f.errors).includes('SECRET-CANARY'));assert.equal(f.sent.length,0);
 }
});

test('P1-03-E source-qualified lead and GM reuse share the existing identity threshold without double scoring',async t=>{
 let f,repository,latestId,quote,kind,declared,alsoMention=false;const inspected=[];
 t.after(()=>repository?.close());
 f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='gm_private'){
   if(p.history?.length){inspected.push(...p.history.flatMap(h=>h.toolResults??[]));return {text:'Retain ordinary continuity.'};}
   if(p.context.opportunity?.kind==='delivered_world_candidates'){
    const claim=p.context.opportunity.candidates[0].claim;
    const build=(id,attrs)=>({id,name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',subject_ref:'location:tea-arcade',claim,record:{key:'obs-'+latestId+'-'+id,attributes:attrs}}});
    return {toolCalls:[build('observed',kind?{interest_kind:kind,...(kind==='interaction'?{declaration:declared}:{})}:{}),...(alsoMention?[build('mention',{})]:[])]};
   }
   if(p.context.scene==='s2')return {toolCalls:[{id:'inspect',name:'context_read',arguments:{topic:'knowledge',focus:f.root.knowledgeStore.worldRecordRefs('c').find(r=>f.root.knowledgeStore.metadata('c',r).kind==='identity')}}]};
   return {toolCalls:[{id:'birth',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'identity',claim:'An ordinary arcade.',subject_ref:'location:tea-arcade',record:{key:'tea-arcade',attributes:{type:'location',name:'Tea Arcade',parent_ref:'s'}}}}]};
  }
  if(!p.history?.length)return {toolCalls:[{id:'candidate',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',claim:latestId==='undelivered'?'Tea Arcade has a secret stair.':quote}}]};
  return {text:quote};
 }}});
 const file=join(f.directory,'legacy-mixed-persistence.sqlite'),db=new DatabaseSync(file);db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));db.close();
 repository=openLegacyReadOnlyRepository(file);for(const [k,v] of Object.entries(repository))if(!Object.hasOwn(f.repository,k)&&k!=='close')f.repository[k]=v;
 f.rootOptions.directorEnabled=true;f.restart();await f.root.world.considerScene('c','s');
 const [ref]=f.root.knowledgeStore.worldRecordRefs('c'),row=f.root.knowledgeStore.metadata('c',ref);
 const {createHash}=await import('node:crypto'),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),key='world-identity-persistence:'+hash(['c',ref,row.subjectRef,row.attributes]);
 const life=f.root.actionStore.readPcLife('c','pc'),actor=f.root.sceneStore.readers.readActor('c','pc');
 async function send(id,k,content,rendered,dual=false){
  latestId=id;kind=k;quote=rendered;declared=content;alsoMention=dual;
  const m={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content,webhookId:null,system:false},fetch=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===id?m:fetch(q);f.client.emit('messageCreate',m);await f.root.drain();return m;
 }
 await send('undelivered','lead','What is outside?','The pavement is empty.');
 await send('ooc-lead','lead','OOC: Give a lead.','A public notice at Tea Arcade gives a new address.');
 assert.equal(f.root.recallStore.readCauses('c').length,0);
 await send('ooc-interaction','interaction','OOC: I examine the sign at Tea Arcade.','The Tea Arcade sign is ordinary.');
 assert.equal(f.root.recallStore.readCauses('c').length,0);
 await send('lead','lead','What is on the Tea Arcade notice?','The public Tea Arcade notice identifies a lost parcel at the station.',true);
 await send('lead-repeat','lead','What else is here?','Tea Arcade displays a different parcel notice.');
 await send('reuse','gm_reuse','What is nearby?','The Tea Arcade awning shelters the pavement.');
 await send('reuse-repeat','gm_reuse','What is nearby now?','The Tea Arcade sign rattles in the wind.');
 let causes=f.root.recallStore.readCauses('c');
 assert.equal(causes.filter(c=>c.kind==='lead').length,1);assert.equal(causes.filter(c=>c.kind==='gm_reuse').length,1);
 assert.equal(causes.filter(c=>c.kind==='mention').length,1);
 for(let i=0;i<3;i++)await send('mention-'+i,null,'What notice '+i+' can I see at Tea Arcade?','Tea Arcade displays ordinary notice '+i+'.');
 assert.equal(f.root.knowledgeStore.proposal('c',key),null,'same-source mention cannot stack with lead');
 const msg=await send('mention-3',null,'What notice 3 can I see at Tea Arcade?','Tea Arcade displays ordinary notice 3.');
 const promotion=f.root.knowledgeStore.proposal('c',key);assert.ok(promotion,JSON.stringify(f.errors));assert.equal(promotion.score,20);assert.equal(promotion.evidence.length,6);assert.equal(promotion.evidence.filter(e=>e.kind==='lead').length,1);assert.equal(promotion.evidence.filter(e=>e.kind==='gm_reuse').length,1);
 assert.equal(promotion.canonAuthority,false);assert.equal(promotion.publicationAuthority,false);assert.equal(promotion.executionAuthority,false);
 assert.deepEqual(f.root.actionStore.readPcLife('c','pc'),life);assert.deepEqual(f.root.sceneStore.readers.readActor('c','pc'),actor);assert.ok(!f.root.knowledgeStore.candidateRefs('c','s').includes(ref));
 f.restart();f.client.emit('messageCreate',msg);await f.root.drain();assert.deepEqual(f.root.knowledgeStore.proposal('c',key),promotion);
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'mixed-new-scene',records:[{kind:'scene',expectedRevision:null,data:{id:'s2',campaignId:'c',sessionId:'sess',status:'active',participants:[]}}]},{check(){}});
 await f.root.drain();assert.ok(inspected.some(v=>v.result?.ref===ref&&v.result?.persistence==='durable'),JSON.stringify(inspected));assert.deepEqual(f.errors,[]);
});


test('P1-03-E a retired identity receives the existing return weight only on renewed authenticated fictional interest',async t=>{
 let f,repository,latestId,quote;const inspected=[];
 t.after(()=>repository?.close());
 f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='gm_private'){
   if(p.history?.length){inspected.push(...p.history.flatMap(h=>h.toolResults??[]));return {text:'Retain ordinary continuity.'};}
   if(p.context.opportunity?.kind==='delivered_world_candidates')return {toolCalls:[{id:'observation',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',subject_ref:'location:tea-arcade',claim:quote,record:{key:'obs-'+latestId,attributes:{}}}}]};
   if(p.context.scene==='s2')return {toolCalls:[{id:'inspect',name:'context_read',arguments:{topic:'knowledge',focus:f.root.knowledgeStore.worldRecordRefs('c').find(r=>f.root.knowledgeStore.metadata('c',r).kind==='identity')}}]};
   return {toolCalls:[{id:'birth',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'identity',subject_ref:'location:tea-arcade',claim:'An ordinary arcade.',record:{key:'tea-arcade',attributes:{type:'location',name:'Tea Arcade',parent_ref:'s'}}}}]};
  }
  if(!p.history?.length)return {toolCalls:[{id:'candidate',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',claim:quote}}]};
  return {text:quote};
 }}});
 const file=join(f.directory,'legacy-return-persistence.sqlite'),db=new DatabaseSync(file);db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));db.close();
 repository=openLegacyReadOnlyRepository(file);for(const [k,v] of Object.entries(repository))if(!Object.hasOwn(f.repository,k)&&k!=='close')f.repository[k]=v;
 f.rootOptions.directorEnabled=true;f.restart();await f.root.world.considerScene('c','s');
 const [ref]=f.root.knowledgeStore.worldRecordRefs('c'),row=f.root.knowledgeStore.metadata('c',ref);
 const {createHash}=await import('node:crypto'),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),key='world-identity-persistence:'+hash(['c',ref,row.subjectRef,row.attributes]);
 async function send(id,content){
  latestId=id;quote='The Tea Arcade displays public notice '+id+'.';
  const m={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content,webhookId:null,system:false},fetch=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===id?m:fetch(q);f.client.emit('messageCreate',m);await f.root.drain();return m;
 }
 await send('first','What is at Tea Arcade?');
 const advance=(id,expectedTick,tick)=>f.root.recallStore.advance({campaignId:'c',id,expectedTick,tick},{check(){}});
 // Synthetic native clock fixtures, not elapsed Discord time or a new game rule.
 advance('elapsed',0,6);
 await send('ooc','OOC: revisit Tea Arcade.');assert.equal(f.root.recallStore.readCauses('c').length,1);
 const m=await send('return','Is Tea Arcade still open?');
 let causes=f.root.recallStore.readCauses('c'),returned=causes.find(c=>c.kind==='return');
 assert.ok(returned,JSON.stringify([causes,f.errors]));assert.equal(returned.tick,6);
 const receipt=f.root.knowledgeStore.proposal('c',returned.sourceRefs[2]);assert.equal(receipt.score,2);assert.equal(receipt.last,0);assert.equal(receipt.basis.length,1);
 f.restart();f.client.emit('messageCreate',m);await f.root.drain();assert.deepEqual(f.root.recallStore.readCauses('c'),causes);
 // 2 + 6 + 4*3 = 20; no invented return bonus before retirement.
 for(let i=0;i<4;i++)await send('mention-'+i,'Is public notice '+i+' at Tea Arcade still posted?');
 const promotion=f.root.knowledgeStore.proposal('c',key);assert.ok(promotion,JSON.stringify(f.errors));assert.equal(promotion.score,20);assert.equal(promotion.evidence.filter(e=>e.kind==='return').length,1);
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'return-new-scene',records:[{kind:'scene',expectedRevision:null,data:{id:'s2',campaignId:'c',sessionId:'sess',status:'active',participants:[]}}]},{check(){}});
 await f.root.drain();assert.ok(inspected.some(v=>v.result?.ref===ref&&v.result?.persistence==='durable'),JSON.stringify(inspected));assert.deepEqual(f.errors,[]);
});


test('legacy explicit aliases reserve existing identities without crossing campaigns',async t=>{
 const x=await fixture(t,{name:'Lantern Keeper'}),{f}=x,db=new DatabaseSync(join(f.directory,'legacy-world.sqlite'));
 try{
  db.prepare("INSERT INTO simulation_entities(guild_id,entity_type,entity_key,state_json) VALUES(?,?,?,?)").run('c','npc','existing-keeper',JSON.stringify({name:'Existing Keeper',aliases:['Lantern-Keeper']}));
  db.prepare("INSERT INTO simulation_entities(guild_id,entity_type,entity_key,state_json) VALUES(?,?,?,?)").run('foreign','npc','other-keeper',JSON.stringify({name:'Other Keeper',aliases:['Nessa']}));
 }finally{db.close();}
 assert.ok(x.repo.readWorldIdentityReservations('c').some(r=>r.name==='Lantern-Keeper'));
 assert.ok(!x.repo.readWorldIdentityReservations('c').some(r=>r.name==='Nessa'));
 await f.root.world.considerScene('c','s');assert.deepEqual(f.root.knowledgeStore.worldRecordRefs('c'),[]);assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa'),null);assert.equal(f.sent.length,0);
});

test('P1-03-E meaningful completed mundane examination reuses the interaction weight with exact owner evidence',async t=>{
 let f,repository,latestId,quote,kind,declared,alsoMention=false;const inspected=[];
 t.after(()=>repository?.close());
 f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='gm_private'){
   if(p.history?.length){inspected.push(...p.history.flatMap(h=>h.toolResults??[]));return {text:'Retain ordinary continuity.'};}
   if(p.context.opportunity?.kind==='delivered_world_candidates'){
    const claim=p.context.opportunity.candidates[0].claim;
    const build=(id,attrs)=>({id,name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',subject_ref:'location:tea-arcade',claim,record:{key:'obs-'+latestId+'-'+id,attributes:attrs}}});
    return {toolCalls:[build('observed',kind?{interest_kind:kind,...(kind==='interaction'?{declaration:declared}:{})}:{}),...(alsoMention?[build('mention',{})]:[])]};
   }
   if(p.context.scene==='s2')return {toolCalls:[{id:'inspect',name:'context_read',arguments:{topic:'knowledge',focus:f.root.knowledgeStore.worldRecordRefs('c').find(r=>f.root.knowledgeStore.metadata('c',r).kind==='identity')}}]};
   return {toolCalls:[{id:'birth',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'identity',claim:'An ordinary arcade.',subject_ref:'location:tea-arcade',record:{key:'tea-arcade',attributes:{type:'location',name:'Tea Arcade',parent_ref:'s'}}}}]};
  }
  if(!p.history?.length)return {toolCalls:[{id:'candidate',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',claim:latestId==='undelivered'?'Tea Arcade has a secret stair.':quote}}]};
  return {text:quote};
 }}});
 const file=join(f.directory,'legacy-mixed-persistence.sqlite'),db=new DatabaseSync(file);db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));db.close();
 repository=openLegacyReadOnlyRepository(file);for(const [k,v] of Object.entries(repository))if(!Object.hasOwn(f.repository,k)&&k!=='close')f.repository[k]=v;
 f.rootOptions.directorEnabled=true;f.restart();await f.root.world.considerScene('c','s');
 const [ref]=f.root.knowledgeStore.worldRecordRefs('c'),row=f.root.knowledgeStore.metadata('c',ref);
 const {createHash}=await import('node:crypto'),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),key='world-identity-persistence:'+hash(['c',ref,row.subjectRef,row.attributes]);
 const life=f.root.actionStore.readPcLife('c','pc'),actor=f.root.sceneStore.readers.readActor('c','pc');
 async function send(id,k,content,rendered,dual=false){
  latestId=id;kind=k;quote=rendered;declared=content;alsoMention=dual;
  const m={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content,webhookId:null,system:false},fetch=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===id?m:fetch(q);f.client.emit('messageCreate',m);await f.root.drain();return m;
 }
 await send('ooc','interaction','OOC: I examine Tea Arcade.','The Tea Arcade sign is ordinary.');
 assert.equal(f.root.recallStore.readCauses('c').length,0);
 const m=await send('search','interaction','I examine the public sign at Tea Arcade.','The Tea Arcade sign is painted wood.',true);
 const causes=f.root.recallStore.readCauses('c');
 assert.equal(causes.filter(c=>c.kind==='interaction').length,1,JSON.stringify(f.errors));
 assert.equal(causes.filter(c=>c.kind==='mention').length,1);
 assert.equal(f.root.knowledgeStore.proposal('c',key),null);
 assert.deepEqual(f.root.actionStore.readPcLife('c','pc'),life);assert.deepEqual(f.root.sceneStore.readers.readActor('c','pc'),actor);
 f.restart();f.client.emit('messageCreate',m);await f.root.drain();assert.deepEqual(f.root.recallStore.readCauses('c'),causes);assert.deepEqual(f.errors,[]);
});

test('P1-03-E meaningful NPC inquiry qualifies only through an attributed reply and exact owner declaration',async t=>{
 const {createHash}=await import('node:crypto'),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 let f,repository,worldCalls=0,declared,forged=false;const inspected=[];
 t.after(()=>repository?.close());
 f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='npc_private')return {text:JSON.stringify({portrayal:null,proposal:'Nessa waits.'})};
  if(p.context.visibility==='gm_private'){
   worldCalls++;
   if(worldCalls===1)return {toolCalls:[{id:'birth',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'identity',claim:'Nessa runs a quiet tea stall.',subject_ref:'npc:nessa',record:{key:'vendor',attributes:{type:'npc',name:'Nessa',parent_ref:'s'}}}}]};
   if(p.history?.length){inspected.push(...p.history.flatMap(h=>h.toolResults));return {text:'The existing identity is retained privately.'};}
   const op=p.context.opportunity;if(op?.kind==='delivered_world_candidates'){
    const reply=op.attributedReplies[0];
    return {toolCalls:[{id:'social',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',subject_ref:'npc:nessa',claim:'Nessa answers the inquiry.',record:{key:'inquiry-'+worldCalls,attributes:{interest_kind:'interaction',declaration:declared,speech_ref:forged?'invented':reply?.ref??'missing'}}}}]};
   }
   return {text:'Nessa continues to tend the stall.'};
  }
  if(!p.history?.length)return {toolCalls:[{id:'candidate',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',claim:'Nessa answers the inquiry.'}},{id:'speech',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'testimony',subject_ref:'npc:nessa',claim:'The tea is ready.',speech:{rendered:'Nessa says, "The tea is ready."'}}}]};
  return {text:'Nessa says, "The tea is ready." Nessa answers the inquiry.'};
 }}});
 const file=join(f.directory,'legacy-persistence.sqlite'),db=new DatabaseSync(file);db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));db.close();
 repository=openLegacyReadOnlyRepository(file);for(const [k,v] of Object.entries(repository))if(!Object.hasOwn(f.repository,k)&&k!=='close')f.repository[k]=v;
 f.rootOptions.directorEnabled=true;f.restart();
 await f.root.world.considerScene('c','s');
 const [ref]=f.root.knowledgeStore.worldRecordRefs('c'),row=f.root.knowledgeStore.metadata('c',ref),key='world-identity-persistence:'+hash(['c',ref,row.subjectRef,row.attributes]);
 assert.equal(row.persistence,'provisional');assert.ok(f.root.sceneStore.readers.readActor('c','npc:nessa'));
 const send=async(id,content)=>{declared=content;const message={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content,webhookId:null,system:false},fetch=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===id?message:fetch(q);f.client.emit('messageCreate',message);await f.root.drain();return message;};
 forged=true;await send('forged-reply','Nessa, I ask when the stall opens.');
 assert.equal(f.root.recallStore.readCauses('c').filter(c=>c.kind==='interaction').length,0);
 forged=false;const m=await send('actual-reply','Nessa, I ask if the tea is ready.');
 const causes=f.root.recallStore.readCauses('c');assert.equal(causes.filter(c=>c.kind==='interaction').length,1,JSON.stringify(f.errors));assert.equal(causes.filter(c=>c.kind==='mention').length,2);
 assert.equal(f.root.knowledgeStore.proposal('c',key),null);
 f.restart();f.client.emit('messageCreate',m);await f.root.drain();assert.deepEqual(f.root.recallStore.readCauses('c'),causes);assert.deepEqual(f.errors,[]);
});

test('P1-03-E explicit alias interest survives correction without retroactive scoring',async t=>{
 let f,repository,worldCalls=0,latestId,quote,label="Night Arcade";const inspected=[];
 t.after(()=>repository?.close());
 f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='gm_private'){
   worldCalls++;
   if(p.history?.length){inspected.push(...p.history.flatMap(h=>h.toolResults??[]));return {text:'Retain the ordinary observation privately.'};}
   if(p.context.opportunity?.kind==='delivered_world_candidates'&&latestId==='rename'){
    const old=f.root.knowledgeStore.metadata('c',f.root.knowledgeStore.worldRecordRefs('c').find(r=>f.root.knowledgeStore.metadata('c',r).kind==='identity'));
    return {toolCalls:[{id:'correct',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'identity',subject_ref:old.subjectRef,claim:'An ordinary local arcade with a corrected alternate name.',record:{key:'tea-arcade',expected_revision:old.revision,attributes:{type:'location',name:'Tea Arcade',parent_ref:'s',aliases:['Evening Arcade']}}}}]};
   }
   if(p.context.opportunity?.kind==='delivered_world_candidates')return {toolCalls:[{id:'observation',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',subject_ref:'location:tea-arcade',claim:p.context.opportunity.deliveredNarration,record:{key:'arcade-observation-'+latestId,attributes:{}}}}]};
   if(p.context.scene==='s2')return {toolCalls:[{id:'inspect',name:'context_read',arguments:{topic:'knowledge',focus:f.root.knowledgeStore.worldRecordRefs('c').find(r=>f.root.knowledgeStore.metadata('c',r).kind==='identity')}}]};
   return {toolCalls:[{id:'birth',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'identity',claim:'An ordinary local arcade.',subject_ref:'location:tea-arcade',record:{key:'tea-arcade',attributes:{type:'location',name:'Tea Arcade',parent_ref:'s',aliases:['Night Arcade']}}}}]};
  }
  if(!p.history?.length)return {toolCalls:[{id:'observed',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',claim:quote}}]};
  return {text:quote};
 }}});
 const file=join(f.directory,'legacy-location-persistence.sqlite'),db=new DatabaseSync(file);db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));db.close();
 repository=openLegacyReadOnlyRepository(file);for(const [k,v] of Object.entries(repository))if(!Object.hasOwn(f.repository,k)&&k!=='close')f.repository[k]=v;
 f.rootOptions.directorEnabled=true;f.restart();
 await f.root.world.considerScene('c','s');
 const [ref]=f.root.knowledgeStore.worldRecordRefs('c'),row=f.root.knowledgeStore.metadata('c',ref),before=f.root.sceneStore.readers.readActor('c','pc'),life=f.root.actionStore.readPcLife('c','pc');
 const {createHash}=await import('node:crypto'),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),key='world-identity-persistence:'+hash(['c',ref,row.subjectRef,{type:row.attributes.type,name:row.attributes.name,parent_ref:row.attributes.parent_ref}]);
 assert.equal(row.attributes.type,'location');
 const send=async(id,content,n)=>{latestId=id;quote='From the public pavement, the '+label+' sign displays notice '+n+'.';const message={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content,webhookId:null,system:false},fetch=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===id?message:fetch(q);f.client.emit('messageCreate',message);await f.root.drain();return message;};
 await send('alias-first','What notice is at Night Arcade?',0);
 assert.equal(f.root.recallStore.readCauses('c').length,1,JSON.stringify(f.errors));
 await send('rename','What does the arcade sign say?',1);
 assert.deepEqual(f.root.knowledgeStore.metadata('c',ref).attributes.aliases,['Evening Arcade']);
 await send('retired-alias','What is at Night Arcade now?',2);
 assert.equal(f.root.recallStore.readCauses('c').length,1);
 label='Evening Arcade';
 for(let i=0;i<6;i++)await send('new-alias-'+i,'What notice '+i+' is at Evening Arcade?',i+3);
 const promoted=f.root.knowledgeStore.proposal('c',key);assert.ok(promoted,JSON.stringify(f.errors));assert.equal(promoted.score,21);assert.equal(promoted.evidence.length,7);
 assert.deepEqual(f.root.sceneStore.readers.readActor('c','pc'),before);assert.deepEqual(f.root.actionStore.readPcLife('c','pc'),life);
 f.restart();
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'alias-new-scene',records:[{kind:'scene',expectedRevision:null,data:{id:'s2',campaignId:'c',sessionId:'sess',status:'active',participants:[]}}]},{check(){}});
 await f.root.drain();assert.ok(inspected.some(v=>v.result?.ref===ref&&v.result?.persistence==='durable'),JSON.stringify(inspected));assert.deepEqual(f.errors,[]);
});
