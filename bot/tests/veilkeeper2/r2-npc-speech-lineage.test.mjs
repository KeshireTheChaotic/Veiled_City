import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import test from 'node:test';import assert from 'node:assert/strict';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
async function fixture(t,{text='Ilex says, "The parcel is harmless."',sendFailure=false,publicationEnabled=true,extra=[],author=true,authoredQuote=undefined,renderedPassage=undefined,directorEnabled=false,failPlanning=false}={}){
 const packets=[],f=await nativeCostFixture(t,{characterName:'Mira',publicationEnabled,sendFailure,directorEnabled,provider:{generate:async p=>{packets.push(p);if(failPlanning&&p.context.visibility==='npc_private')throw new Error('Private planner unavailable');const quote=authoredQuote??/^Ilex (?:says|asks|replies|whispers|shouts),? ["“]([^"”]+)["”]$/.exec(text)?.[1];if(author&&quote&&!p.history?.length&&!p.context.repair&&p.context.portrayal?.kind!=='independent_npc')return {toolCalls:[{id:'authored-speech',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'testimony',claim:quote,subject_ref:'clerk',speech:{rendered:renderedPassage??text}}}]};return {text};}}});
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'speakers',records:[{id:'clerk',name:'Ilex'},{id:'guard',name:'Venn'},...extra].map(a=>({kind:'actor',expectedRevision:null,data:{...a,campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}))},{check(){}});
 const message={id:'speech',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'Good evening.',webhookId:null,system:false},read=f.channel.messages.fetch;f.channel.messages.fetch=async o=>o.message===message.id?message:read(o);
 const dispatch=async()=>{f.client.emit('messageCreate',message);await f.root.drain();},refs=()=>f.root.knowledgeStore.npcKnownRefs('c','s','clerk');return {...f,get root(){return f.root;},packets,message,dispatch,refs};
}
test('delivered autonomous NPC quote becomes attributed self-memory, never truth or bystander hearing',async t=>{
 const f=await fixture(t);await f.dispatch();assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,1);const [ref]=f.refs();assert.ok(ref);const row=f.root.knowledgeStore.metadata('c',ref);assert.equal(row.kind,'testimony');assert.deepEqual(row.knownBy,['clerk']);assert.deepEqual(f.root.knowledgeStore.npcKnownRefs('c','s','guard'),[]);assert.equal(f.root.knowledgeStore.readText('c',ref,row.revision).text,'The parcel is harmless.');assert.equal(f.root.npcSpeech.validate(row),true);assert.equal(f.root.npcSpeech.knownOrigin(row,'guard'),false);assert.equal(f.root.actionStore.readHope('c','pc').hope,3);
 const source=f.packets[0].context.source_ref;assert.deepEqual(f.root.npcSpeech.capture('c',source),[ref]);assert.equal(f.root.knowledgeStore.history('c',ref).length,1);await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.packets.length,2);
});
test('shadow and uncertain publication do not create NPC utterance evidence',async t=>{
 for(const options of [{publicationEnabled:false},{sendFailure:true}]){const f=await fixture(t,options);await f.dispatch();assert.deepEqual(f.refs(),[]);assert.throws(()=>f.root.npcSpeech.capture('c',f.packets[0].context.source_ref),/Complete native delivered/);}
});
test('hypothetical, recollected, unattributed and ambiguous-name quotes publish without false NPC memory',async t=>{
 for(const text of ['If asked, Ilex might say, "Trust me."','Ilex recalls saying, "Trust me."','If asked,\nIlex says, "Trust me."','"Trust me."','Ilex says, "Trust me."']){const f=await fixture(t,{text,extra:text==='Ilex says, "Trust me."'?[{id:'other',name:'Ilex'}]:[]});await f.dispatch();assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,1);assert.deepEqual(f.refs(),[]);}
});
test('historical delivered speech survives source edits and restart, retains private actor scope and rejects tampering',async t=>{
 const f=await fixture(t);await f.dispatch();const ref=f.refs()[0],row=f.root.knowledgeStore.metadata('c',ref);f.message.content='Edited after delivery';f.restart();assert.equal(f.root.npcSpeech.validate(row),true);assert.equal(f.root.npcSpeech.entitled(row,{campaign:'c',recipients:['u'],actors:['pc']}),true);assert.equal(f.root.npcSpeech.entitled(row,{campaign:'c',recipients:['v'],actors:['pc']}),false);assert.equal(f.root.npcSpeech.entitled(row,{campaign:'c',recipients:['u'],actors:['other-pc']}),false);
 for(const patch of [{contentHash:'0'.repeat(64)},{knownBy:['guard']},{recipientIds:['v']},{kind:'fact'},{viewActorIds:['other-pc']},{sourceRefs:['secret']}])assert.equal(f.root.npcSpeech.validate({...row,...patch}),false);
});
test('next audience context recalls delivered NPC words with explicit authorship and no original-source body refresh',async t=>{
 const f=await fixture(t);await f.dispatch();const prior=structuredClone(f.message),fetchCurrent=f.channel.messages.fetch;f.channel.messages.fetch=async o=>o.message===prior.id?prior:fetchCurrent(o);f.message.id='speech-next';f.message.content='What did Ilex just say?';await f.dispatch();assert.deepEqual(f.errors,[]);const packet=f.packets.at(-1),record=packet.context.records.find(r=>r.ref.startsWith('npc-speech:'));assert.ok(record);assert.equal(record.kind,'testimony');assert.deepEqual(record.authorship,{kind:'npc_statement',speaker_ref:'clerk'});assert.equal(record.text,'The parcel is harmless.');assert.equal(JSON.stringify(packet).includes('cost-hook-canary'),false);
});
test('private NPC planning recalls its own attributed speech, without teaching another NPC or receiving player text',async t=>{
 const f=await fixture(t);await f.dispatch();const ref=f.refs()[0],request={guildId:'c',channelId:'private',sceneId:'s',messageId:'speech',userId:'u',actorId:'pc',mode:'private',ownerUserId:'u'};await f.root.npcPlanning.plan(request,{npcActorId:'clerk',references:[ref]});const record=f.packets.at(-1).context.records[0];assert.ok(record);assert.deepEqual(record.authorship,{kind:'npc_statement',speaker_ref:'clerk'});assert.equal(f.packets.at(-1).context.utterance,'');await f.root.npcPlanning.plan(request,{npcActorId:'guard',references:[ref]});assert.deepEqual(f.packets.at(-1).context.records,[]);
});

test('human-controlled NPC proxies and PC-name collisions never become autonomous speaker evidence',async t=>{
 const f=await fixture(t,{text:'Mira says, "I agree."',extra:[{id:'lookalike',name:'Mira'}]});await f.dispatch();assert.deepEqual(f.root.knowledgeStore.npcKnownRefs('c','s','lookalike'),[]);
 const g=await fixture(t),a=g.root.sceneStore.readers.readActor('c','clerk'),{revision,controlRevision,...data}=a;g.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'proxy',records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,controllerUserId:'u',controlRole:'proxy',proxyAuthorized:true,delegationRef:'delegated'}}]},{check(){}});await g.dispatch();assert.deepEqual(g.refs(),[]);
});
test('native speech origin cannot launder body, scope or identity and historical speaker rename preserves testimony',async t=>{
 const f=await fixture(t);await f.dispatch();const ref=f.refs()[0],row=f.root.knowledgeStore.metadata('c',ref),a=f.root.sceneStore.readers.readActor('c','clerk'),{revision,controlRevision,...data}=a;f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'rename',records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,name:'Ilex of the Gate'}}]},{check(){}});assert.equal(f.root.npcSpeech.validate(row),true);assert.equal(f.root.npcSpeech.describe(row,{campaign:'c',recipients:['u'],actors:['pc']}).speaker_ref,'clerk');for(const patch of [{origin:{kind:'native_npc_speech',eventRef:'invented'}},{campaignId:'other'},{scope:'scene'},{disclosure:'public'},{visibility:'public'}])assert.equal(f.root.npcSpeech.validate({...row,...patch}),false);
});

test('an OOC example with an exact NPC dialogue format has no speech event without native authorship intent',async t=>{const f=await fixture(t,{author:false});f.message.content='OOC: give me an example of how Ilex might answer.';await f.dispatch();assert.equal(f.sent.length,1);assert.deepEqual(f.refs(),[]);assert.equal(f.packets.length,1);});


test('autonomous scene Director receives validated historical self-speech through composed private origin readers',async t=>{const f=await fixture(t,{directorEnabled:true});await f.dispatch();assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,1);const result=await f.root.director.considerScene('c','s');assert.equal(result.results[0].actorId,'clerk');assert.equal(result.results[0].status,'private_proposal_retained');const packet=f.packets.at(-1).context,record=packet.records.find(r=>r.ref.startsWith('npc-speech:'));assert.ok(record);assert.deepEqual(record.authorship,{kind:'npc_statement',speaker_ref:'clerk'});assert.equal(packet.utterance,'');assert.equal(f.sent.length,1);assert.deepEqual(f.root.knowledgeStore.npcKnownRefs('c','s','guard'),[]);assert.equal(f.root.actionStore.readHope('c','pc').hope,3);});


function senses(f,{zone='counter',canHear=true,canSpeak=true,presence='present'}={}){f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'perception',records:['clerk','guard'].map(id=>({kind:'perception',expectedRevision:null,data:{id,campaignId:'c',sceneId:'s',actorRevision:f.root.sceneStore.readers.readActor('c',id).controlRevision,auditoryZone:id==='clerk'?'counter':zone,presence:id==='clerk'?'present':presence,canHear,canSpeak}}))},{check(){}});}
test('native audible perception proves listener learning separately from truth and human audience',async t=>{const f=await fixture(t);senses(f);await f.dispatch();assert.deepEqual(f.errors,[]);const [heard]=f.root.knowledgeStore.npcKnownRefs('c','s','guard'),row=f.root.knowledgeStore.metadata('c',heard);assert.ok(heard.startsWith('npc-heard:'));assert.equal(row.kind,'testimony');assert.equal(row.visibility,'gm');assert.deepEqual(row.knownBy,['guard']);assert.equal(f.root.npcSpeech.validate(row),true);assert.equal(f.root.npcSpeech.knownOrigin(row,'guard'),true);assert.equal(f.root.npcSpeech.knownOrigin(row,'clerk'),false);assert.equal(f.root.knowledgeStore.candidateRefs('c','s').includes(heard),false);await f.root.npcPlanning.plan({guildId:'c',channelId:'private',sceneId:'s',messageId:'speech',userId:'u',actorId:'pc',mode:'private',ownerUserId:'u'},{npcActorId:'guard'});const record=f.packets.at(-1).context.records.find(r=>r.ref===heard);assert.deepEqual(record.authorship,{kind:'npc_statement',speaker_ref:'clerk'});assert.equal(record.text,'The parcel is harmless.');for(const patch of [{kind:'fact'},{visibility:'public'},{knownBy:['clerk']},{contentHash:'0'.repeat(64)}])assert.equal(f.root.npcSpeech.validate({...row,...patch}),false);assert.equal(f.root.actionStore.readHope('c','pc').hope,3);});
test('scene co-presence, blocked sound, absent listeners and stale perception never grant hearing',async t=>{for(const config of [null,{zone:'other-room'},{canHear:false},{canSpeak:false},{presence:'absent'},{stale:true}]){const f=await fixture(t);if(config)senses(f,config);if(config?.stale){const {revision,controlRevision,...data}=f.root.sceneStore.readers.readActor('c','guard');f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'stale-listener',records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,name:'Venn renamed'}}]},{check(){}});}await f.dispatch();assert.deepEqual(f.errors,[]);assert.deepEqual(f.root.knowledgeStore.npcKnownRefs('c','s','guard'),[]);}});
test('historical listener memory survives original recall retraction and restart without rewriting belief',async t=>{const f=await fixture(t);senses(f);await f.dispatch();const [heard]=f.root.knowledgeStore.npcKnownRefs('c','s','guard'),[spoken]=f.root.knowledgeStore.npcKnownRefs('c','s','clerk'),row=f.root.knowledgeStore.metadata('c',spoken);f.root.knowledgeStore.append({campaignId:'c',id:spoken,expectedRevision:row.revision,evidenceRef:'recall-retirement',metadata:{...row,status:'retracted'},body:row.contentHash?'The parcel is harmless.':''});f.restart();const observed=f.root.knowledgeStore.metadata('c',heard);assert.equal(f.root.npcSpeech.validate(observed),true);assert.equal(f.root.knowledgeStore.readText('c',heard,observed.revision).text,'The parcel is harmless.');assert.equal(f.root.knowledgeStore.metadata('c',spoken).status,'retracted');assert.equal(f.root.knowledgeStore.history('c',spoken).length,2);});


test('anonymous native observers retain attributed speech at the actual fictional tick without acquiring identity or truth',async t=>{const f=await fixture(t,{extra:[{id:'anonymous-observer'}]});senses(f);f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'anonymous-perception',records:[{kind:'perception',expectedRevision:null,data:{id:'anonymous-observer',campaignId:'c',sceneId:'s',actorRevision:f.root.sceneStore.readers.readActor('c','anonymous-observer').controlRevision,auditoryZone:'counter',presence:'present',canHear:true,canSpeak:false}}]},{check(){}});f.root.recallStore.advance({campaignId:'c',id:'fictional-opportunity',expectedTick:0,tick:7},{check(){}});await f.dispatch();assert.deepEqual(f.errors,[]);const [ref]=f.root.knowledgeStore.npcKnownRefs('c','s','anonymous-observer'),row=f.root.knowledgeStore.metadata('c',ref),event=f.root.knowledgeStore.proposal('c',row.origin.eventRef);assert.equal(event.fictionalTick,7);assert.equal(event.truthAuthority,false);assert.deepEqual(row.knownBy,['anonymous-observer']);assert.equal(f.root.npcSpeech.validate(row),true);});

test('verified NPC hearing autonomously schedules one scoped listener decision after delivery',async t=>{
 const f=await fixture(t,{directorEnabled:true});senses(f);await f.dispatch();
 assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,1);assert.equal(f.packets.length,3);
 const p=f.packets.at(-1).context;assert.equal(p.visibility,'npc_private');assert.equal(p.actor_ref,'guard');assert.equal(p.utterance,'');
 const heard=f.root.knowledgeStore.npcKnownRefs('c','s','guard').find(r=>r.startsWith('npc-heard:'));
 assert.ok(p.records.some(r=>r.ref===heard&&r.kind==='testimony'&&r.text==='The parcel is harmless.'));
 assert.equal(f.root.knowledgeStore.npcPlanRefs('c','s','guard').length,1);
 assert.equal(f.root.knowledgeStore.npcPlanRefs('c','s','clerk').length,0);
 const source=f.packets[0].context.source_ref,refs=f.refs();
 f.restart();await f.dispatch();const replay=await f.root.director.considerHearing('c','s',source,refs);
 assert.equal(replay.attempts,0);assert.equal(f.packets.length,3);assert.equal(f.sent.length,1);
 assert.equal(f.root.knowledgeStore.candidateRefs('c','s').includes(heard),false);
});

test('co-presence without native hearing does not trigger a listener plan or add an inference call',async t=>{
 const f=await fixture(t,{directorEnabled:true});senses(f,{zone:'other-room'});await f.dispatch();
 assert.deepEqual(f.errors,[]);assert.equal(f.packets.length,2);assert.equal(f.sent.length,1);
 assert.deepEqual(f.root.knowledgeStore.npcPlanRefs('c','s','guard'),[]);
 await assert.rejects(()=>f.root.director.considerHearing('c','s',f.packets[0].context.source_ref,['npc-speech:invented']),/Verified native delivered speech/);
});

test('only one eligible listener is considered per delivered narrative, including concurrent duplicate requests',async t=>{
 const f=await fixture(t,{directorEnabled:true,extra:[{id:'z-observer',name:'Observer'}]});senses(f);
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'third-perception',records:[{kind:'perception',expectedRevision:null,data:{id:'z-observer',campaignId:'c',sceneId:'s',actorRevision:f.root.sceneStore.readers.readActor('c','z-observer').controlRevision,auditoryZone:'counter',presence:'present',canHear:true,canSpeak:false}}]},{check(){}});
 await f.dispatch();const source=f.packets[0].context.source_ref,refs=f.refs();
 const results=await Promise.all([f.root.director.considerHearing('c','s',source,refs),f.root.director.considerHearing('c','s',source,refs)]);
 assert.equal(f.packets.length,3);assert.ok(results.every(r=>r.attempts===0));assert.equal(f.root.knowledgeStore.npcPlanRefs('c','s','guard').length,1);
 assert.equal(f.root.knowledgeStore.npcPlanRefs('c','s','z-observer').length,0);
});

test('listener planning failure leaves delivered testimony intact and is not retried after restart',async t=>{
 const f=await fixture(t,{directorEnabled:true,failPlanning:true});senses(f);await f.dispatch();
 assert.equal(f.sent.length,1);assert.equal(f.packets.length,3);
 const heard=f.root.knowledgeStore.npcKnownRefs('c','s','guard').find(r=>r.startsWith('npc-heard:'));
 assert.equal(f.root.npcSpeech.validate(f.root.knowledgeStore.metadata('c',heard)),true);
 assert.equal(f.root.knowledgeStore.npcPlanRefs('c','s','guard').length,0);
 assert.equal(f.errors.length,1);assert.equal(f.errors[0].stage,'native_scene_director');
 const source=f.packets[0].context.source_ref,refs=f.refs();f.restart();
 const replay=await f.root.director.considerHearing('c','s',source,refs);assert.equal(replay.attempts,0);
 assert.equal(f.packets.length,3);assert.equal(f.sent.length,1);
});

test('explicit speech evidence survives creative attribution and requires exact unique delivery',async t=>{for(const text of ['"The parcel is harmless," Ilex insists.','Ilex taps the counter. "The parcel is harmless."','The words tumble out of Ilex: The parcel is harmless.']){const f=await fixture(t,{text,authoredQuote:'The parcel is harmless'});await f.dispatch();assert.deepEqual(f.errors,[]);assert.equal(f.refs().length,1);const row=f.root.knowledgeStore.metadata('c',f.refs()[0]);assert.equal(f.root.npcSpeech.validate(row),true);}for(const text of ['Ilex waits.','Ilex insists: Trust me. Ilex insists: Trust me.']){const f=await fixture(t,{text,authoredQuote:'Trust me.',renderedPassage:'Ilex insists: Trust me.'});await f.dispatch();assert.deepEqual(f.errors,[]);assert.deepEqual(f.refs(),[]);}});
// P0-05-H: a narration recovered after an interrupted publication records the
// NPC's delivered speech, but never infers listeners from later perception.
test('recovered delivery records NPC speech without inferring who heard it',async t=>{
 const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path');
 const f=await fixture(t);senses(f);
 const db=new DatabaseSync(join(f.directory,'turns.sqlite'));
 db.exec("CREATE TRIGGER fixture_crash BEFORE UPDATE ON vk2_turns WHEN NEW.status='published' BEGIN SELECT RAISE(ABORT,'Injected delivery commit fault'); END");
 try{await f.dispatch();}finally{db.exec('DROP TRIGGER fixture_crash');db.close();}
 assert.deepEqual(f.refs(),[],'no speech evidence before the delivery is confirmed');
 f.errors.length=0;f.restart();await f.dispatch();
 const spoken=f.refs();assert.equal(spoken.length,1,JSON.stringify(f.errors));assert.ok(spoken[0].startsWith('npc-speech:'));
 assert.deepEqual(f.root.knowledgeStore.npcKnownRefs('c','s','guard'),[],'no hearing is inferred for a recovered delivery');
 const event=f.root.knowledgeStore.proposal('c',spoken[0]);assert.deepEqual(event.listeners,[]);assert.equal(event.recovered,true);
 f.restart();await f.dispatch();assert.deepEqual(f.refs(),spoken,'replay records nothing new');
});

// A journaled, delivered quote can outlive a failed speech-memory write.
// Cold replay may recover exact self-testimony, never new hearing evidence.
test('published NPC speech recovers after an interrupted self-memory write without later hearing',async t=>{
 const f=await fixture(t),db=new DatabaseSync(join(f.directory,'knowledge.sqlite'));let source;
 try{
  db.exec("CREATE TRIGGER nc4_speech_fault BEFORE INSERT ON vk2_knowledge_history WHEN json_extract(NEW.data,'$.origin.kind')='native_npc_speech' BEGIN SELECT RAISE(ABORT,'NC4 interrupted NPC speech memory'); END");
  await f.dispatch();source=f.packets[0].context.source_ref;
  assert.equal(f.sent.length,1);assert.ok(f.errors.some(e=>e.message.includes('NC4 interrupted NPC speech memory')));
  assert.deepEqual(f.refs(),[]);assert.equal(f.root.knowledgeStore.npcSpeechEventRefs('c',source).length,1);
 }finally{db.exec('DROP TRIGGER IF EXISTS nc4_speech_fault');db.close();}
 const store=f.root.knowledgeStore,[ref]=store.npcSpeechEventRefs('c',source),event=store.proposal('c',ref),calls=f.packets.length;
 assert.deepEqual(event.listeners,[]);assert.equal(store.evidence('c',ref),null);
 senses(f);f.restart();f.errors.length=0;await f.dispatch();
 const current=f.root.knowledgeStore,row=current.evidence('c',ref);
 assert.ok(row);assert.equal(f.root.npcSpeech.validate(row),true);assert.deepEqual(row.knownBy,['clerk']);assert.equal(current.readText('c',ref,row.revision).text,'The parcel is harmless.');
 assert.deepEqual(current.proposal('c',ref),event);assert.deepEqual(current.npcKnownRefs('c','s','guard'),[]);assert.equal(f.sent.length,1);assert.equal(f.packets.length,calls);assert.deepEqual(f.errors,[]);
 f.restart();await f.dispatch();assert.deepEqual(f.root.knowledgeStore.evidence('c',ref),row);assert.equal(f.root.knowledgeStore.history('c',ref).length,1);assert.deepEqual(f.root.knowledgeStore.npcKnownRefs('c','s','guard'),[]);assert.equal(f.sent.length,1);assert.equal(f.packets.length,calls);
});

test('recorded event recovers only its original listener after hearing-memory interruption and changed perception',async t=>{
 const f=await fixture(t);senses(f);const db=new DatabaseSync(join(f.directory,'knowledge.sqlite'));let source;
 try{
  db.exec("CREATE TRIGGER nc4_hearing_fault BEFORE INSERT ON vk2_knowledge_history WHEN json_extract(NEW.data,'$.origin.kind')='native_npc_hearing' BEGIN SELECT RAISE(ABORT,'NC4 interrupted NPC hearing memory'); END");
  await f.dispatch();source=f.packets[0].context.source_ref;
  assert.equal(f.sent.length,1);assert.ok(f.errors.some(e=>e.message.includes('NC4 interrupted NPC hearing memory')));assert.deepEqual(f.root.knowledgeStore.npcKnownRefs('c','s','guard'),[]);
 }finally{db.exec('DROP TRIGGER IF EXISTS nc4_hearing_fault');db.close();}
 const store=f.root.knowledgeStore,[ref]=store.npcSpeechEventRefs('c',source),event=store.proposal('c',ref),row=store.evidence('c',ref),calls=f.packets.length;
 assert.equal(event.listeners.length,1);assert.equal(event.listeners[0].actor.id,'guard');assert.ok(f.root.npcSpeech.validate(row));
 // The historical listener has since moved, and the speaker has changed name.
 const frame=f.root.sceneStore.readers.readPerception('c','guard'),{revision:pr,...perception}=frame,a=f.root.sceneStore.readers.readActor('c','clerk'),{revision:ar,controlRevision,...actor}=a;
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'later-perception-and-rename',records:[{kind:'perception',expectedRevision:Number(pr),data:{...perception,auditoryZone:'elsewhere'}},{kind:'actor',expectedRevision:Number(ar),data:{...actor,name:'Ilex of the Gate'}}]},{check(){}});
 // A changed event receipt must not grant missing hearing. Restore exact bytes.
 const corrupt=new DatabaseSync(join(f.directory,'knowledge.sqlite')),stored=corrupt.prepare('SELECT data FROM vk2_knowledge_proposals WHERE campaign=? AND id=?').get('c',ref);
 try{
  corrupt.prepare('UPDATE vk2_knowledge_proposals SET data=? WHERE campaign=? AND id=?').run(JSON.stringify({...event,receiptHash:'0'.repeat(64)}),'c',ref);
  f.restart();f.errors.length=0;await f.dispatch();assert.ok(f.errors.some(e=>e.message==='Exact recorded NPC speech required for recovery'));assert.deepEqual(f.root.knowledgeStore.npcKnownRefs('c','s','guard'),[]);
  corrupt.prepare('UPDATE vk2_knowledge_proposals SET data=? WHERE campaign=? AND id=?').run(stored.data,'c',ref);
 }finally{corrupt.close();}
 f.restart();f.errors.length=0;await f.dispatch();
 const current=f.root.knowledgeStore,[heard]=current.npcKnownRefs('c','s','guard'),memory=current.evidence('c',heard);assert.ok(heard.startsWith('npc-heard:'));assert.equal(f.root.npcSpeech.validate(memory),true);assert.equal(f.root.npcSpeech.knownOrigin(memory,'guard'),true);assert.deepEqual(current.proposal('c',ref),event);assert.deepEqual(current.evidence('c',ref),row);
 assert.equal(current.readText('c',heard,memory.revision).text,'The parcel is harmless.');assert.deepEqual(memory.recipientIds,[]);assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,1);assert.equal(f.packets.length,calls);
 // Retraction is not undone by another replay.
 current.append({campaignId:'c',id:heard,expectedRevision:memory.revision,evidenceRef:'retired-hearing',metadata:{...memory,status:'retracted'},body:'The parcel is harmless.'});
 f.restart();await f.dispatch();assert.equal(f.root.knowledgeStore.metadata('c',heard).status,'retracted');assert.equal(f.root.knowledgeStore.history('c',heard).length,2);assert.deepEqual(f.root.knowledgeStore.evidence('c',heard),memory);assert.equal(f.sent.length,1);assert.equal(f.packets.length,calls);assert.deepEqual(f.errors,[]);
});
