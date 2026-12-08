import {createServer} from 'node:http';
import {once} from 'node:events';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {claim,narrative} from './helpers/mock-semantic-provider.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {createNativeAttackContext} from '../../src/v2/rules/native-attack-context.js';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function fixture(t,{dice=[1,3],bad=false,fail=false,fault=null,interrupt=null,gmMove="defer",stressMarked=0,hpMarked=0,multiplayer=false,movement=false}={}){
 let proposal,generated=0,draws=0,calls=0,gmCalls=0,packet,peerBefore,atWire,wireCalls=0;
 const wireErrors=[];
 const server=createServer(async(req,res)=>{try{
  assert.equal(req.url,'/api/chat');assert.equal(req.method,'POST');
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=JSON.parse(raw);wireCalls++;
  assert.equal(body.model,'nc04-synthetic-roll');assert.equal(body.stream,false);assert.equal(body.tools,undefined);
  assert.match(body.messages[0].content,/verified player roll/);
  assert.doesNotMatch(JSON.stringify(body),/PEER_PRIVATE_CANARY|PEER_PENDING_CANARY|PRIVATE_NPC_CANARY|cost-hook-canary/);
  atWire=snapshot();
  assert.equal(atWire.settlement.effectsCommitted,true);assert.equal(atWire.dice.interactionId,'roll-consequence');assert.equal(atWire.intrinsic.request.rollRef,atWire.dice.id);
  if(fault==='socket'){req.socket.destroy();return;}
  if(fault==='503'){res.writeHead(503);res.end('PRIVATE_PROVIDER_FAULT');return;}
  if(fault==='truncated'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{"done":');return;}
  throw Error('Unknown fault');
 }catch(e){wireErrors.push(e.message);res.destroy();}});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const transport=createOllamaProvider({model:'nc04-synthetic-roll',baseUrl:'http://127.0.0.1:'+server.address().port,timeoutMs:5000});
 const extraPc=multiplayer?{id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Other Owner',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6},gm_private:'PEER_PRIVATE_CANARY'}}:null;
 const f=await nativeFeatureUseFixture(t,{stressMarked,hpMarked,extraPc,pairwiseRanges:multiplayer?[{first:"pc2",second:"npc",band:"Close"}]:[],generate:async p=>{
  // Scripted contract fixture: a Jinx declaration is outside movement/recovery.
  if(p.context.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(p.context.purpose==='post_roll_gm_move'){
   gmCalls++;assert.ok(!p.tools?.length);assert.deepEqual(p.context.options,['mark_stress','fiction_only','defer']);
   return {text:JSON.stringify({move:gmMove})};
  }
  if(p.context.purpose==='post_roll_consequence'){
   calls++;packet=p;assert.ok(!p.tools?.length);
   if(fail)return transport.generate(p);
   if(bad)return narrative('You decide to run. You take 99 damage.',[claim('You decide to run.'),claim('You take 99 damage.','mechanical_result')]);
   return {text:p.context.outcome.success?'The figure falters under the hex. A second shadow stretches across the doorway.':'The hex gutters out. The figure bares its teeth, blocking the doorway.'};
  }
  if(!proposal)return {text:'A tall figure waits beside the door.'};
  if(!generated++)return {toolCalls:[{id:'prepare',name:'action_propose',arguments:proposal}]};
  return {text:'The figure turns toward you. The attempt remains unresolved.'};
 }});
 const root=f.f;for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 let peerRequest=null;
 if(multiplayer){
  const peer=await f.observeExtraPc(),prepared=createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,...f.options}).prepare(peer.source,'pc2',{...f.locator,target_ref:peer.contact.targetRef});
  peerRequest=f.rules.rolls.readRequest('c',prepared.requestRef);await f.publish(peerRequest,peer.source);
 }
 const source=await f.authoredSource('pc',movement?'I cast Jinx on the figure then step back.':'I cast Jinx on the figure.'),event=f.options.sourceAuthority.eventForReference(source.id),message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>dice[draws++];f.restart();
 const target=f.rules.describeTargets(source,f.options).targets[0];
 proposal={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'feature.prepare',parameters:{...f.locator,target_ref:target.target_ref,...(movement?{movement:{declaration:'then step back',distance:'Close',timing:'after',updates:[{target_ref:target.target_ref,band:'Far'}]}}:{})}}};
 root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
 const dep=f.turns.inspectNative('c',source.id).data.draft.receiptDependencies.find(d=>d.receiptRef.startsWith('feature-preparation:')),q=dep.receiptRef.slice('feature-preparation:'.length),notice=root.sent.at(-1);notice.createdTimestamp=10000;
 const choice={id:'roll-consequence',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
 const ref='source:'+hash(['c',choice.id,'pc']),fetch=root.guild.channels.fetch,send=root.channel.send;
 function snapshot(){return {dice:f.rules.rolls.readResultForRequest('c',q),settlement:f.rules.readActionRollSettlement('c',q),intrinsic:f.rules.readFeatureConditionConsequence('c',q),gm:f.rules.readGmRollConsequence('c',q),life:f.rules.readPcLife('c','pc'),fear:f.rules.fear.readPool('c'),action:f.rules.read('c',q),conditions:f.rules.readNativeNpcConditionWindow('c','npc'),peer:peerRequest?{life:f.rules.readPcLife('c','pc2'),action:f.rules.read('c',peerRequest.id),dice:f.rules.rolls.readDiceAttempt('c',peerRequest.id)}:null};}
 if(interrupt==='never_sent')root.guild.channels.fetch=async (...args)=>{
  if(f.turns.inspectNative('c',ref)?.status==='draft_saved')throw new Error('Publication route temporarily unavailable');
  return fetch(...args);
 };
 if(interrupt==='uncertain')root.channel.send=async body=>{
  const sent=await send(body);if(f.turns.inspectNative('c',ref)?.status==='publishing')throw new Error('Consequence send response lost');return sent;
 };
 let faultDb;
 if(['before_metacurrency','before_intrinsic'].includes(interrupt)){
  faultDb=new DatabaseSync(join(root.directory,'actions.sqlite'));
  const kind=interrupt==='before_metacurrency'?'action_roll_metacurrency':'native_feature_condition';
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='"+kind+"' BEGIN SELECT RAISE(ABORT,'Fixture interrupted native settlement'); END");
 }
 if(interrupt==='delivery_commit'){
  faultDb=new DatabaseSync(join(root.directory,'turns.sqlite'));
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE UPDATE ON vk2_turns WHEN NEW.source='"+ref+"' AND NEW.status='published' BEGIN SELECT RAISE(ABORT,'Fixture delivery commit interrupted'); END");
 }
 if(interrupt==='before_draft'){
  faultDb=new DatabaseSync(join(root.directory,'turns.sqlite'));
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE INSERT ON vk2_turns WHEN NEW.source='"+ref+"' BEGIN SELECT RAISE(ABORT,'Fixture before consequence claim'); END");
 }
 if(interrupt==='gm_commit'){
  faultDb=new DatabaseSync(join(root.directory,'actions.sqlite'));
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_gm_roll_stress' BEGIN SELECT RAISE(ABORT,'Fixture GM consequence commit'); END");
 }
 if(interrupt==='transport_commit'){
  faultDb=new DatabaseSync(join(root.directory,'interactions.sqlite'));
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE UPDATE ON vk3_native_interactions WHEN NEW.id='roll-consequence' AND json_extract(NEW.data,'$.processing')='committed' BEGIN SELECT RAISE(ABORT,'Fixture transport receipt commit'); END");
 }
 if(interrupt==='after_publish'){
  faultDb=new DatabaseSync(join(root.directory,'actions.sqlite'));
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_gm_roll_fiction' BEGIN SELECT RAISE(ABORT,'Fixture interruption after publication'); END");
 }
 if(multiplayer){


  peerBefore={life:f.rules.readPcLife('c','pc2'),hope:f.rules.readHope('c','pc2'),action:f.rules.read('c',peerRequest.id),request:f.rules.rolls.readRequest('c',peerRequest.id)};
 }
 const before=root.sent.length;
 try{if(interrupt!=='skip_choice'){root.client.emit('interactionCreate',choice);await root.root.drain();}}
 finally{if(faultDb){faultDb.exec('DROP TRIGGER fixture_interrupt_fiction');faultDb.close();}}
 root.guild.channels.fetch=fetch;root.channel.send=send;
 return {f,root,q,choice,before,ref,peerBefore,peerRequest,snapshot,get atWire(){return atWire;},get wireCalls(){return wireCalls;},wireErrors,get calls(){return calls;},get draws(){return draws;},get packet(){return packet;},get gmCalls(){return gmCalls;}};
}

const cases=[
 {name:'failed-roll-socket',dice:[1,3],gmMove:'defer',fault:'socket',success:false,duality:'Fear',status:'awaiting_consequence',stress:0,hope:3,fear:6},
 {name:'success-fear-http503',dice:[9,12],gmMove:'mark_stress',fault:'503',success:true,duality:'Fear',status:'resolved',stress:1,hope:3,fear:6},
 {name:'critical-truncated-json',dice:[8,8],stressMarked:1,gmMove:'defer',fault:'truncated',success:true,duality:'Critical',status:'resolved',stress:0,hope:4,fear:5},
 {name:'fiction-only-http503',dice:[1,3],gmMove:'fiction_only',fault:'503',success:false,duality:'Fear',status:'awaiting_consequence',stress:0,hope:3,fear:6},
 {name:'never-sent-notice',dice:[9,12],gmMove:'mark_stress',fault:'socket',interrupt:'never_sent',success:true,duality:'Fear',status:'resolved',stress:1,hope:3,fear:6},
 {name:'uncertain-notice',dice:[1,3],gmMove:'fiction_only',fault:'socket',interrupt:'uncertain',success:false,duality:'Fear',status:'awaiting_consequence',stress:0,hope:3,fear:6}
];
for(const c of cases.filter(c=>!process.env.VK2_NC4_ROLL_OUTAGE_CASE||process.env.VK2_NC4_ROLL_OUTAGE_CASE===c.name))test('NC4 actual HTTP committed roll '+c.name,async t=>{
 const x=await fixture(t,{...c,fail:true,multiplayer:c.name==='success-fear-http503'}),{f,root,q,ref}=x;
 const now=()=>x.snapshot();
 const state=now();assert.deepEqual(state,x.atWire);assert.equal(x.calls,1);assert.equal(x.draws,2);assert.equal(x.wireCalls,1);assert.deepEqual(x.wireErrors,[]);
 assert.equal(state.dice.hope,c.dice[0]);assert.equal(state.dice.fear,c.dice[1]);assert.equal(state.dice.ownerUserId,'u');assert.equal(state.dice.interactionId,x.choice.id);
 assert.equal(state.settlement.evidence.result.success,c.success);assert.equal(state.settlement.evidence.result.duality,c.duality);assert.equal(state.settlement.effectsCommitted,true);assert.equal(state.intrinsic.request.rollRef,state.dice.id);
 assert.equal(state.life.life.stress.current,c.stress);assert.equal(state.life.hope.hope,c.hope);assert.equal(state.fear.amount,c.fear);assert.equal(state.action.status,c.status);
 assert.equal(state.conditions.conditions.length,c.success?1:0);if(c.success)assert.equal(state.conditions.conditions[0].condition,'Vulnerable');
 if(c.gmMove==='mark_stress'){assert.equal(state.gm.stressMarked,1);assert.equal(state.gm.effectsCommitted,true);}else assert.equal(state.gm,null);
 if(x.peerRequest){assert.deepEqual({life:f.rules.readPcLife('c','pc2'),hope:f.rules.readHope('c','pc2'),action:f.rules.read('c',x.peerRequest.id),request:f.rules.rolls.readRequest('c',x.peerRequest.id)},x.peerBefore);assert.equal(f.rules.rolls.readDiceAttempt('c',x.peerRequest.id),null);}
 const read=()=>f.turns.inspectNative('c',ref),notice="I couldn't finish that narration. Any confirmed dice or resource results still stand.";
 assert.equal(read().status,c.interrupt==='never_sent'?'draft_saved':c.interrupt==='uncertain'?'publication_uncertain':'published');
 assert.equal(read().data.draft.operationalNotice,true);assert.equal(read().data.draft.text,notice);assert.equal(read().data.draft.receiptDependencies[0].receiptRef,'post-roll:'+q);assert.match(read().data.draft.receiptDependencies[0].receiptHash,/^[0-9a-f]{64}$/);
 if(c.gmMove==='fiction_only')assert.equal(read().data.draft.receiptDependencies[1].receiptRef,'gm-fiction:'+q);
 if(!c.interrupt)assert.deepEqual(root.errors,[]);else if(c.interrupt==='never_sent')assert.ok(root.errors.length);
 const receipt=()=>{const db=new DatabaseSync(join(root.directory,'interactions.sqlite'),{readOnly:true});try{return JSON.parse(db.prepare('SELECT data FROM vk3_native_interactions WHERE id=?').get(x.choice.id).data);}finally{db.close();}};
 const initialReceipt=receipt();assert.equal(initialReceipt.processing,'committed');assert.equal(initialReceipt.receipt.id,state.intrinsic.id);
 const count=root.sent.length;assert.equal(count,x.before+(c.interrupt==='never_sent'?0:1));
 const memory=()=>root.root.knowledgeStore.candidateRefs('c','s').map(r=>root.root.knowledgeStore.metadata('c',r)).filter(r=>r.origin?.sourceRef===ref);assert.deepEqual(memory(),[]);
 root.errors.length=0;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.calls,1);assert.equal(x.wireCalls,1);assert.equal(x.draws,2);assert.deepEqual(now(),state);
 assert.equal(root.sent.length,count+(c.interrupt==='never_sent'?1:0));assert.equal(root.sent.at(-1).content,notice);assert.equal(root.sent.at(-1).channelId,'private');
 assert.equal(read().status,c.interrupt==='uncertain'?'publication_uncertain':'published');assert.equal(read().data.authorization.kind,'system_notice');assert.deepEqual(memory(),[]);
 assert.deepEqual(receipt().receipt,initialReceipt.receipt);assert.equal(receipt().processing,'committed');
 const deliveredCount=root.sent.length;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,deliveredCount);assert.equal(x.draws,2);assert.equal(x.calls,1);assert.equal(x.wireCalls,1);assert.deepEqual(now(),state);assert.deepEqual(memory(),[]);
 console.log('NC4_ROLL_OUTAGE '+JSON.stringify({name:c.name,duality:c.duality,success:c.success,action:state.action.status,turn:read().status,hope:c.hope,stress:c.stress,fear:c.fear,draws:x.draws,wireCalls:x.wireCalls,gmCalls:x.gmCalls}));
});
