import test from 'node:test';
import assert from 'node:assert/strict';
import {nativePartyFixture as fixture} from './helpers/native-party-fixture.mjs';
test('same-audience queued party declarations enter scoped context but each retains its own turn; private peers never leak',async t=>{
 const {f,packets,turns,emit}=await fixture(t);
 emit('first','party','u','I listen at the door.');
 emit('peer','party','v','I attempt the latch.');
 emit('secret','priv-v','v','PRIVATE-INTENTION-CANARY');
 await f.root.drain();assert.deepEqual(f.errors,[]);assert.equal(packets.length,3);
 const first=packets[0].context,ref=first.queued_player_statement_refs[0];
 assert.equal(first.utterance,'I listen at the door.');assert.equal(first.queued_player_statement_refs.length,1);
 assert.deepEqual(first.queued_player_declarations,[{statement_ref:ref,actor_ref:'pc2',status:'pending',text:'I attempt the latch.'}]);
 assert.equal(first.current_speaker_actor_ref,'pc');
 assert.equal(packets[1].context.current_speaker_actor_ref,'pc2');
 assert.equal(packets[2].context.current_speaker_actor_ref,'pc2');
 assert.match(packets[0].instructions,/second-person address refers to that character, not a queued peer/);
 assert.deepEqual(first.spotlight_opportunities.underrepresented_actor_refs,['pc2']);
 assert.deepEqual(first.spotlight_opportunities.available_response_actor_refs,[]);
 assert.match(packets[0].instructions,/Do not solicit a new declaration from a character whose declaration is already queued/);
 assert.match(packets[0].instructions,/advance a dependent event past their unresolved declaration/);
 assert.deepEqual(packets[1].context.spotlight_opportunities.available_response_actor_refs,['pc']);
 assert.equal(packets[1].context.queued_player_declarations,undefined);
 assert.equal(packets[2].context.queued_player_declarations,undefined);
 assert.equal(first.records.some(r=>r.ref===ref),false);
 assert.match(packets[0].instructions,/Do not answer a question addressed to an NPC in a queued declaration/);
 assert.ok(!JSON.stringify(packets.slice(0,2)).includes('PRIVATE-INTENTION-CANARY'));
 assert.equal(packets[1].context.utterance,'I attempt the latch.');assert.equal(packets[2].context.utterance,'PRIVATE-INTENTION-CANARY');
 assert.deepEqual(f.sent.map(m=>m.channelId),['party','party','priv-v']);
 const draft=turns.inspectNative('c',first.source_ref).data.draft;
 assert.ok(draft.contextDependencies.some(m=>m.records.some(r=>r.ref===ref)));
 assert.equal(f.root.actionStore.readHope('c','pc2').hope,3);
});
test('edited queued statement revokes the dependent earlier publication rather than silently resolving it',async t=>{
 const {f,packets,turns,emit}=await fixture(t,{editDuring:true});
 emit('first','party','u','I listen at the door.');
 emit('peer','party','v','I attempt the latch.');
 await f.root.drain();
 assert.ok(packets[0].context.queued_player_statement_refs.length);
 assert.notEqual(turns.inspectNative('c',packets[0].context.source_ref).status,'published');
 assert.ok(f.errors.length);
});

test('party spotlight uses only confirmed same-channel narration and invites less-addressed owners without imposing initiative',async t=>{
 const {f,packets,emit}=await fixture(t);
 emit('a','party','u','I listen.');await f.root.drain();
 emit('b','party','u','I ask about the noise.');await f.root.drain();
 emit('secret-count','priv-v','v','PRIVATE-FAIRNESS-CANARY');await f.root.drain();
 f.restart();
 emit('c','party','u','I wait for an answer.');await f.root.drain();
 assert.deepEqual(f.errors,[]);
 const context=packets.at(-1).context.spotlight_opportunities;
 assert.equal(context.current_actor_ref,'pc');assert.equal(context.visible_history_turns,2);assert.equal(context.advisory_only,true);
 assert.equal(context.participants.find(p=>p.actor_ref==='pc').recent_addressed_turns,2);
 assert.equal(context.participants.find(p=>p.actor_ref==='pc2').recent_addressed_turns,0);
 assert.deepEqual(context.underrepresented_actor_refs,['pc2']);
 assert.deepEqual(context.available_response_actor_refs,['pc2']);
 assert.ok(!JSON.stringify(packets.at(-1)).includes('PRIVATE-FAIRNESS-CANARY'));
 assert.equal(f.sent.length,4);
 emit('d','party','v','I answer.');await f.root.drain();
 assert.deepEqual(f.errors,[]);assert.equal(packets.at(-1).context.utterance,'I answer.');assert.equal(packets.at(-1).context.spotlight_opportunities.current_actor_ref,'pc2');
});
test('pending mechanical choices are disclosed only to their exact owner private audience',async t=>{
 const {f,packets,emit}=await fixture(t);
 const pending='PRIVATE-PENDING-ROLL-CANARY';
 f.root.actionStore.create({id:pending,campaignId:'c',sceneId:'s',actorId:'pc2',ownerUserId:'v',sourceRef:'private-preparation',sourceRevision:'1',kind:'ordinary_roll'},{check(){}});
 emit('private-status','priv-v','v','What remains unresolved?');await f.root.drain();
 assert.deepEqual(f.errors,[]);
 const p=packets.at(-1).context.spotlight_opportunities.own_pending_rolls[0];
 assert.equal(p.request_ref,pending);assert.equal(p.status,'pending');assert.equal(p.source_current,false);assert.equal(p.entropy_status,'not_claimed');
 emit('public-status','party','v','I look around.');await f.root.drain();
 emit('other-owner','party','u','I look around too.');await f.root.drain();
 assert.deepEqual(f.errors,[]);
 assert.ok(!JSON.stringify(packets.slice(1)).includes(pending));
 assert.equal(f.root.actionStore.read('c',pending).status,'pending');
});

test('recap context carries dense recording order for entitled testimony across restart, independently of relevance ranking',async t=>{
 const {f,packets,emit}=await fixture(t);
 emit('first-record','party','u','I ask about the blue door.');await f.root.drain();
 emit('hidden-record','priv-v','v','PRIVATE-ORDER-CANARY');await f.root.drain();
 emit('second-record','party','v','I ask about the iron latch.');await f.root.drain();
 f.restart();
 emit('recap-record','party','u','What did we ask about?');await f.root.drain();
 assert.deepEqual(f.errors,[]);
 const packet=packets.at(-1),records=packet.context.records;
 const first=records.find(r=>r.text==='I ask about the blue door.'),second=records.find(r=>r.text==='I ask about the iron latch.');
 assert.ok(first&&second);assert.ok(first.recorded_order<second.recorded_order);
 const attributed=records.filter(r=>r.kind==='testimony'&&r.authorship);
 assert.deepEqual(attributed.map(r=>r.recorded_order).sort((a,b)=>a-b),attributed.map((_,i)=>i+1));
 assert.ok(!JSON.stringify(packet).includes('PRIVATE-ORDER-CANARY'));
 assert.match(packet.instructions,/Record array order is relevance, not chronology/);
});
for(const previous of ['published','publication_uncertain','system_notice'])test('cold duplicate '+previous+' party declaration is not a fresh queued intention',async t=>{
 const {f,packets,turns,emit}=await fixture(t,{provider:{async generate(p){
  if(previous==='system_notice'&&p.context.utterance==='I ask about the old door.')throw Error('Synthetic prior provider failure');
  return {text:'The corridor is quiet. A lantern flickers beside the doorway.'};
 }}});
 const oldText='I ask about the old door.',freshText='I ask about the new latch.';
 const party=await f.guild.channels.fetch('party'),send=party.send;
 if(previous==='publication_uncertain')party.send=async body=>{await send(body);throw Error('Synthetic lost response');};
 emit('old','party','u',oldText);await f.root.drain();party.send=send;
 assert.equal(packets.length,1);assert.equal(f.sent.length,1);
 const oldSource=packets[0].context.source_ref,before=turns.inspectNative('c',oldSource);
 assert.equal(before.status,previous==='publication_uncertain'?'publication_uncertain':'published');
 assert.equal(before.data.authorization.kind,previous==='system_notice'?'system_notice':'narrative');
 const life=[f.root.actionStore.readPcLife('c','pc'),f.root.actionStore.readPcLife('c','pc2')];
 f.restart();f.errors.length=0;
 emit('current','party','v','I wait beside the door.');
 emit('old','party','u',oldText);
 emit('fresh','party','u',freshText);
 await f.root.drain();
 assert.equal(packets.length,3);assert.equal(f.sent.length,3);
 const next=packets[1].context,fresh=packets[2].context;
 assert.equal(next.current_speaker_actor_ref,'pc2');assert.equal(next.utterance,'I wait beside the door.');
 assert.deepEqual(next.queued_player_declarations?.map(({actor_ref,status,text})=>({actor_ref,status,text})),[{actor_ref:'pc',status:'pending',text:freshText}]);
 assert.equal(next.queued_player_statement_refs.length,1);
 assert.deepEqual(next.spotlight_opportunities.available_response_actor_refs,[]);
 assert.equal(fresh.utterance,freshText);assert.equal(fresh.queued_player_declarations,undefined);
 assert.deepEqual(turns.inspectNative('c',oldSource),before);
 assert.deepEqual([f.root.actionStore.readPcLife('c','pc'),f.root.actionStore.readPcLife('c','pc2')],life);
 assert.deepEqual(f.errors,[]);
});

test('cold replay burst does not occupy the fresh peer lookahead',async t=>{
 const {f,packets,turns,emit}=await fixture(t);
 const old=Array.from({length:8},(_,i)=>({id:'previous-'+i,text:'I ask about door number '+i+'.'}));
 for(const row of old){emit(row.id,'party','u',row.text);await f.root.drain();}
 assert.equal(packets.length,8);assert.equal(f.sent.length,8);assert.deepEqual(f.errors,[]);
 const saved=packets.map(p=>turns.inspectNative('c',p.context.source_ref));
 assert.ok(saved.every(r=>r.status==='published'));
 const life=[f.root.actionStore.readPcLife('c','pc'),f.root.actionStore.readPcLife('c','pc2')];
 f.restart();
 emit('current-burst','party','v','I listen by the door.');
 for(const row of old)emit(row.id,'party','u',row.text);
 emit('new-peer','party','u','I ask about the new latch.');
 await f.root.drain();
 assert.deepEqual(f.errors,[]);
 assert.equal(packets.length,10);assert.equal(f.sent.length,10);
 const first=packets[8].context,second=packets[9].context;
 assert.equal(first.utterance,'I listen by the door.');
 assert.deepEqual(first.queued_player_declarations?.map(({actor_ref,status,text})=>({actor_ref,status,text})),[{actor_ref:'pc',status:'pending',text:'I ask about the new latch.'}]);
 assert.deepEqual(first.spotlight_opportunities.available_response_actor_refs,[]);
 assert.equal(second.utterance,'I ask about the new latch.');
 assert.equal(second.queued_player_declarations,undefined);
 assert.deepEqual(saved.map(r=>turns.inspectNative('c',r.source)),saved);
 assert.deepEqual([f.root.actionStore.readPcLife('c','pc'),f.root.actionStore.readPcLife('c','pc2')],life);
});

test('queued declarations cannot return as ordinary testimony through a knowledge lookup',async t=>{
 const old='I ask about the painted door.',first='I listen by the window.',peer='I ask the clerk about the iron latch.',recap='What did Sable ask earlier?';
 let pendingRef,oldRef,firstRef,lookup,recall;
 const {f,packets,turns,emit}=await fixture(t,{provider:{async generate(p){
  const c=p.context;
  if(c.utterance===first){
   if(!p.history?.length){
    pendingRef=c.queued_player_statement_refs[0];oldRef=c.records.find(r=>r.text===old).ref;firstRef=c.source_ref;
    return {toolCalls:[{id:'pending',name:'context_read',arguments:{topic:'knowledge',focus:pendingRef}},{id:'history',name:'context_read',arguments:{topic:'knowledge',focus:oldRef}}]};
   }
   lookup=structuredClone(p.history.at(-1).toolResults);
  }
  if(c.utterance===recap){
   if(!p.history?.length)return {toolCalls:[{id:'prior-peer',name:'context_read',arguments:{topic:'knowledge',focus:pendingRef}}]};
   recall=structuredClone(p.history.at(-1).toolResults);
  }
  return {text:'Rain ticks softly against the window.',materialClaims:[]};
 }}});
 emit('earlier','party','u',old);await f.root.drain();
 emit('lookup-first','party','u',first);emit('lookup-peer','party','v',peer);await f.root.drain();
 assert.deepEqual(f.errors,[]);
 assert.ok(lookup&&pendingRef&&oldRef);
 const initial=packets.find(p=>p.context.source_ref===firstRef).context;
 assert.deepEqual(initial.queued_player_declarations,[{statement_ref:pendingRef,actor_ref:'pc2',status:'pending',text:peer}]);
 assert.equal(initial.records.some(r=>r.ref===pendingRef),false);
 assert.deepEqual(lookup.find(r=>r.id==='pending').result,{status:'blocked',code:'context_not_available'});
 assert.equal(lookup.find(r=>r.id==='history').result.records[0].text,old);
 assert.equal(f.sent.length,3);
 assert.equal(turns.inspectNative('c',firstRef).status,'published');
 assert.ok(turns.inspectNative('c',firstRef).data.draft.contextDependencies.some(m=>m.records.some(r=>r.ref===pendingRef)));
 const before=structuredClone(f.root.actionStore.readPcLife('c','pc2'));
 f.restart();emit('lookup-recap','party','u',recap);await f.root.drain();
 assert.deepEqual(f.errors,[]);
 assert.equal(recall[0].result.records[0].text,peer);
 assert.equal(recall[0].result.records[0].ref,pendingRef);
 assert.equal(f.sent.length,4);
 assert.deepEqual(f.root.actionStore.readPcLife('c','pc2'),before);
});
