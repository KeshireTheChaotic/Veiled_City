import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {readDeliveredNarrative} from '../../src/v2/publication-memory.js';
const modes=['partial','invalid','total','review-failure','tool','affirmative','deadline','cold','committed'];
for(const mode of modes.filter(v=>!process.env.VK2_NC4_OUTAGE_CASE||v===process.env.VK2_NC4_OUTAGE_CASE))test('NC4 local HTTP outage '+mode,async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc',mode==='committed'?'I move a few feet away from the figure along the clear floor.':'I try to cross the narrow slippery beam.'),event=f.options.sourceAuthority.eventForReference(source.id),safe='Water hisses below the beam. Warden holds the lantern beside the railing.',bad='With a jolt, you land on the far ledge.';
 let current,draws=0;const calls=[],wire=[],errors=[];
 const server=createServer(async(req,res)=>{try{
  assert.equal(req.url,'/api/chat');assert.equal(req.method,'POST');
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=JSON.parse(raw),p=current,kind=p.context.purpose==='native_intent_adjudication'?'intent':p.context.purpose==='native_pending_action_review'?'review':p.context.repair?'repair':p.materialProtocol?'narration':p.context.purpose??'unexpected';wire.push(kind);
  assert.equal(body.model,'nc04-synthetic');assert.equal(body.stream,false);
  if(mode==='total'){req.socket.destroy();return;}
  if(kind==='intent'&&mode==='deadline'){return;} // real pending HTTP request; caller's shared deadline aborts it.
  if(kind==='intent'&&!['invalid','committed'].includes(mode)){res.writeHead(503);res.end('PRIVATE_PROVIDER_ERROR');return;}
  if(kind==='narration'&&mode==='committed'){assert.equal(p.context.native_intent_resolution.status,'committed');assert.equal(p.context.native_intent_resolution.receipt.effects_committed,true);req.socket.destroy();return;}
  if(kind==='review'&&mode==='review-failure'){res.writeHead(503);res.end('PRIVATE_REVIEW_ERROR');return;}
  let text,tools;
  if(kind==='intent'){
   const selected=p.context.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(selected);
   text=JSON.stringify(mode==='committed'?{decision:'resolve',option:selected.index,declaration:source.text,distance:'Very Close',bands:['Far']}:{decision:'roll',option:selected.index,declaration:source.text,distance:'Very Close',bands:['invalid'],trait:'Instinct',difficulty:14,stakes:'Cross the beam or stay here.'});
  }else if(kind==='review'){assert.equal(body.tools,undefined);assert.equal(p.context.intent,'unresolved');text='{"material_claims":[]}';}
  else if(kind==='narration'||kind==='repair'){
   assert.equal(body.tools,undefined);assert.equal(p.tools,undefined);assert.match(body.messages[0].content,/No tools, new mechanical results/);
   if(mode==='tool'){text='';tools=[{function:{name:'action_propose',arguments:{action:{kind:'movement.resolve_no_roll'}}}}];}
   else text=JSON.stringify({narration:mode==='affirmative'?(kind==='repair'?(wire.filter(v=>v==='repair').length===1?'You cross the beam and reach the far ledge.':'You fall into the canal.'):bad):safe,material_claims:[]});
  }else if(kind==='encounter_adjudication')text='{"npcs":[],"ranges":[],"contacts":[]}';
  else if(kind==='npc_spotlight')text='{"move":"pass"}';
  else throw Error('Unexpected provider purpose '+kind);
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({done:true,done_reason:'stop',message:{role:'assistant',content:text,...(tools?{tool_calls:tools}:{})}}));
 }catch(e){errors.push(e.message);res.destroy();}});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const transport=createOllamaProvider({model:'nc04-synthetic',baseUrl:'http://127.0.0.1:'+server.address().port,timeoutMs:5000});
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.inferenceDeadlineMs=mode==='deadline'?250:120000;root.rootOptions.rng=()=>{draws++;throw Error('Unexpected dice')};
 root.rootOptions.provider={async generate(p){current=p;calls.push(p.context.purpose==='native_intent_adjudication'?'intent':p.context.purpose==='native_pending_action_review'?'review':p.context.repair?'repair':p.materialProtocol?'narration':p.context.purpose??'unexpected');return transport.generate(p);}};
 f.restart();
 const life=f.rules.readPcLife('c','pc'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),sentBefore=root.sent.length;
 const msg={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 if(mode==='cold'){const result=await root.root.turns.respond({guildId:'c',channelId:'private',sceneId:'s',messageId:event.messageId,userId:'u',actorId:'pc',mode:'private',ownerUserId:'u',gmRoleId:'gm'});assert.equal(f.turns.inspectNative('c',source.id).data.draft.readOnlyFallback,true);assert.equal(root.sent.length,sentBefore);assert.ok(result.publication.id);f.restart();}
 root.client.emit('messageCreate',msg);await root.root.drain();
 assert.deepEqual(errors,[]);assert.deepEqual(root.errors,[]);
 const row=f.turns.inspectNative('c',source.id),published=['partial','invalid','cold'].includes(mode);
 assert.equal(row.status,'published');assert.equal(row.data.authorization.kind,published?'narrative':'system_notice');
 assert.equal(root.sent.length,sentBefore+1);
 const message=root.sent.at(-1).content;assert.equal(message,published?safe:"I couldn't finish that narration. Any confirmed dice or resource results still stand.");
 assert.doesNotMatch(message,/PRIVATE_PROVIDER_ERROR|PRIVATE_REVIEW_ERROR|land on/);
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);const movement=f.rules.readNativePcNoRoll('c',source.id);if(mode==='committed'){assert.equal(movement.kind,'native_pc_movement');assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');assert.ok(row.data.draft.receiptDependencies.some(d=>d.receiptRef===movement.id));}else{assert.equal(movement,null);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),range);}assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.equal(draws,0);
 const rows=root.root.knowledgeStore.candidateRefs('c','s').map(ref=>root.root.knowledgeStore.metadata('c',ref));
 // Owner direction 2026-12-22: an unresolved turn that reached the table is remembered as conversation only.
 assert.equal(rows.some(r=>r.origin?.kind==='native_gm_statement'&&r.origin.sourceRef===source.id),published&&row.data.draft.readOnlyFallback===true);
 if(published){
  assert.equal(row.data.draft.readOnlyFallback,true);assert.ok(row.data.draft.pendingReviewDependency);assert.equal(readDeliveredNarrative(f.turns,'c',source.id,{allowReadOnly:true}).text,safe);assert.throws(()=>readDeliveredNarrative(f.turns,'c',source.id),/Read-only fallback/);assert.equal(root.root.publicationMemory.capture('c',source.id).length,1);
  const tampered=structuredClone(row);delete tampered.data.draft.readOnlyFallback;assert.throws(()=>readDeliveredNarrative({inspectNative:()=>tampered},'c',source.id),/Complete native delivered narrative/);
 }else{assert.throws(()=>readDeliveredNarrative(f.turns,'c',source.id,{allowReadOnly:true}),/Complete native delivered narrative/);}
 const expected=mode==='deadline'?['intent']:['total','committed'].includes(mode)?['intent','narration']:mode==='tool'?['intent','narration']:mode==='affirmative'?['intent','narration','review','repair','review','repair','review']:['intent','narration','review'];
 assert.deepEqual(calls,expected);assert.deepEqual(wire,expected);
 const count=root.sent.length;f.restart();root.client.emit('messageCreate',msg);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.deepEqual(calls,expected);assert.equal(draws,0);assert.deepEqual(f.rules.readNativePcNoRoll('c',source.id),movement);
 console.log('NC4_OUTAGE '+JSON.stringify({mode,calls,kind:row.data.authorization.kind,readOnly:row.data.draft.readOnlyFallback===true}));
});
