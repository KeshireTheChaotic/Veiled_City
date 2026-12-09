import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';
import {createNpcPrivateContext} from '../../src/v2/npc-private-context.js';
import {createNpcDecisionPlanner} from '../../src/v2/npc-decision-planner.js';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function fixture(t,{perception=true,reviseDuring=null,ignoreCue=false,failSend=false,topic=undefined}={}){
 const packets=[],messages=new Map();let f;
 const provider={generate:async p=>{
  packets.push(p);
  if(p.context.visibility==='npc_private')return {text:JSON.stringify({portrayal:'question',proposal:'Ilex wants to test the courier without revealing PRIVATE-GOAL-CANARY or NPC-SECRET-CANARY.',...(topic===undefined?{}:{spoken_topic:topic})})};
  const cue=p.context.npc_speech_opportunity;
  if(cue&&reviseDuring){await reviseDuring(f);return {text:'Rain strikes the counter.'};}
  const quote=p.context.utterance==='Good evening.'?'Good evening.':cue&&!ignoreCue?'Who sent you this evening?':null;
  if(quote&&!p.history?.length)return {toolCalls:[{id:'speech',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'testimony',claim:quote,subject_ref:'clerk',speech:{rendered:'Ilex says, "'+quote+'"'}}}]};
  return {text:quote?'Ilex says, "'+quote+'"':'Rain strikes the counter.'};
 }};
 f=await nativeCostFixture(t,{characterName:'Mira',directorEnabled:true,provider});
 await f.root.drain();
 const store=f.root.knowledgeStore;
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'clerk',records:[{kind:'actor',expectedRevision:null,data:{id:'clerk',name:'Ilex',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}]},{check(){}});
 for(const [id,kind,body] of [['goal','goal','PRIVATE-GOAL-CANARY: protect the parcel.'],['secret','fact','NPC-SECRET-CANARY: the parcel is a decoy.']])store.append({campaignId:'c',id,expectedRevision:null,evidenceRef:id,metadata:{status:'active',kind,scope:'scene',sceneId:'s',visibility:'gm',disclosure:'private',recipientIds:[],knownBy:['clerk'],sourceRefs:[]},body});
 if(perception)f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'audible',records:['pc','clerk'].map(id=>({kind:'perception',expectedRevision:null,data:{id,campaignId:'c',sceneId:'s',actorRevision:f.root.sceneStore.readers.readActor('c',id).controlRevision,auditoryZone:'counter',presence:'present',canHear:true,canSpeak:true}}))},{check(){}});
 const fetch=f.channel.messages.fetch;f.channel.messages.fetch=async o=>messages.get(o.message)??fetch(o);
 async function dispatch(id,content){
  const m={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content,webhookId:null,system:false};messages.set(id,m);f.client.emit('messageCreate',m);await f.root.drain();
  return 'source:'+hash(['c',id,'pc']);
 }
 await dispatch('greeting','Good evening.');assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,1);
 const result=await f.root.director.considerScene('c','s');
 assert.equal(result.results[0]?.status,'private_proposal_retained');const planRef=result.results[0].planRef;
 assert.equal(store.metadata('c',planRef).portrayalCue,'question');
 assert.ok(packets.some(p=>p.context.visibility==='npc_private'&&JSON.stringify(p.context).includes('PRIVATE-GOAL-CANARY')));
 if(failSend){const send=f.channel.send;f.channel.send=async body=>{await send(body);throw new Error('Lost portrayal delivery response');};}
 return {...f,get root(){return f.root;},dispatch,packets,planRef,offerRef:'npc-portrayal-offer:'+hash(planRef)};
}
test('retained independent NPC plan influences ordinary audience narration once; only verified speech is retained',async t=>{
 const f=await fixture(t);f.restart();const before=f.packets.length,source=await f.dispatch('next','I wait by the counter.');
 assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,2);assert.equal(f.sent.at(-1).content,'Ilex says, "Who sent you this evening?"');
 const turns=f.packets.slice(before);assert.equal(turns.length,2);
 for(const p of turns){assert.deepEqual(p.context.npc_speech_opportunity,{actor_ref:'clerk',speech_direction:'question'});assert.ok(!JSON.stringify(p).includes('PRIVATE-GOAL-CANARY'));assert.ok(!JSON.stringify(p).includes('NPC-SECRET-CANARY'));assert.ok(!JSON.stringify(p).includes(f.planRef));}
 const store=f.root.knowledgeStore,offer=store.proposal('c',f.offerRef),spoken=store.proposal('c',f.offerRef+':speech');
 assert.equal(offer.sourceRef,source);assert.equal(spoken.kind,'native_npc_portrayal_speech');assert.equal(spoken.objectiveAchieved,false);assert.equal(spoken.effectsCommitted,false);assert.equal(spoken.speechRefs.length,1);assert.equal(store.readText('c',spoken.speechRefs[0],store.metadata('c',spoken.speechRefs[0]).revision).text,'Who sent you this evening?');assert.equal(store.metadata('c',f.planRef).disposition,'unexecuted');assert.equal(f.root.actionStore.readHope('c','pc').hope,3);
 f.restart();await f.dispatch('next','I wait by the counter.');assert.equal(f.sent.length,2);assert.equal(f.packets.length,before+2);
 await f.dispatch('later','I look around.');assert.equal(f.packets.at(-1).context.npc_speech_opportunity,undefined);assert.equal(f.sent.length,3);assert.deepEqual(f.errors,[]);
});
test('NC4 proposal: an NPC-chosen spoken topic reaches the audience without private plan text',async t=>{
 const f=await fixture(t,{topic:'whether the relief clerk was seen at the docks'});f.restart();const before=f.packets.length;await f.dispatch('next','I wait by the counter.');
 assert.deepEqual(f.errors,[]);assert.equal(f.root.knowledgeStore.metadata('c',f.planRef).portrayalTopic,'whether the relief clerk was seen at the docks');
 const p=f.packets.slice(before)[0];assert.deepEqual(p.context.npc_speech_opportunity,{actor_ref:'clerk',speech_direction:'question',speech_topic:'whether the relief clerk was seen at the docks'});
 for(const canary of ['PRIVATE-GOAL-CANARY','NPC-SECRET-CANARY',f.planRef,'test the courier'])assert.ok(!JSON.stringify(p).includes(canary),canary);
 assert.equal(f.root.knowledgeStore.metadata('c',f.planRef).disposition,'unexecuted');
});
for(const topic of ['x'.repeat(161),'  ',7])test('NC4 proposal: an unbounded or malformed spoken topic is not retained ('+String(topic).length+')',async t=>{
 await assert.rejects(fixture(t,{topic}));
});
test('co-presence without audibility does not expose even the speech inclination',async t=>{
 const f=await fixture(t,{perception:false});await f.dispatch('next','I wait.');
 assert.equal(f.packets.at(-1).context.npc_speech_opportunity,undefined);assert.equal(f.root.knowledgeStore.proposal('c',f.offerRef),null);assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,2);
});
test('a withdrawn private basis prevents the retained plan from influencing the audience',async t=>{
 const f=await fixture(t),store=f.root.knowledgeStore,old=store.metadata('c','secret');store.append({campaignId:'c',id:'secret',expectedRevision:old.revision,evidenceRef:'secret-retracted',metadata:{...old,status:'retracted'},body:'Retracted.'});
 await f.dispatch('next','I wait.');assert.equal(f.packets.at(-1).context.npc_speech_opportunity,undefined);assert.equal(store.proposal('c',f.offerRef),null);assert.equal(f.sent.length,2);assert.deepEqual(f.errors,[]);
});
test('an audience-safe speech inclination is not executed merely because the turn was delivered',async t=>{
 const f=await fixture(t,{ignoreCue:true});await f.dispatch('next','I wait.');
 assert.ok(f.packets.at(-1).context.npc_speech_opportunity);assert.equal(f.sent.length,2);assert.ok(f.root.knowledgeStore.proposal('c',f.offerRef));assert.equal(f.root.knowledgeStore.proposal('c',f.offerRef+':speech'),null);assert.deepEqual(f.errors,[]);
});
test('uncertain delivery never produces an NPC portrayal execution receipt',async t=>{
 const f=await fixture(t,{failSend:true});await f.dispatch('next','I wait.');
 assert.ok(f.root.knowledgeStore.proposal('c',f.offerRef));assert.equal(f.root.knowledgeStore.proposal('c',f.offerRef+':speech'),null);assert.equal(f.sent.length,2);
 f.restart();await f.dispatch('next','I wait.');assert.equal(f.sent.length,2);assert.equal(f.root.knowledgeStore.proposal('c',f.offerRef+':speech'),null);
});
test('revoked private basis during inference blocks stale portrayal publication',async t=>{
 const f=await fixture(t,{reviseDuring:f=>{const store=f.root.knowledgeStore,old=store.metadata('c','secret');store.append({campaignId:'c',id:'secret',expectedRevision:old.revision,evidenceRef:'mid-turn-retraction',metadata:{...old,status:'retracted'},body:'Retracted.'});}});
 await f.dispatch('next','I wait.');assert.equal(f.sent.length,1);assert.ok(f.errors.length);assert.equal(f.root.knowledgeStore.proposal('c',f.offerRef+':speech'),null);
});

test('a newer choice to wait does not revive an older conversational intention',async t=>{
 const f=await fixture(t),store=f.root.knowledgeStore,registry=openSourceRegistry(join(f.directory,'sources.sqlite'));
 try{
  const authority=createGmSourceAuthority({...f.root.sceneStore.readers,sourceRegistry:registry}),source=authority.authenticate(authority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['clerk']}));
  const context=createNpcPrivateContext({sourceAuthority:authority,records:store,readActor:f.root.sceneStore.readers.readActor});
  const planner=createNpcDecisionPlanner({contextAuthority:context,provider:{generate:async()=>({text:'Ilex elects to wait silently.'})}});
  const grant=context.issue(source,['goal'],{actorId:'clerk'}),newer=planner.retain(await planner.plan(grant),{store});assert.notEqual(newer.ref,f.planRef);
 }finally{registry.close();}
 await f.dispatch('next','I wait.');assert.equal(f.packets.at(-1).context.npc_speech_opportunity,undefined);assert.equal(store.proposal('c',f.offerRef),null);assert.deepEqual(f.errors,[]);
});
test('NPC control reassignment prevents private initiative from entering audience inference',async t=>{
 const f=await fixture(t),a=f.root.sceneStore.readers.readActor('c','clerk'),{revision,controlRevision,...data}=a;
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'proxy',records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,controllerUserId:'u',controlRole:'proxy',delegationRef:'human',proxyAuthorized:true}}]},{check(){}});
 await f.dispatch('next','I wait.');assert.equal(f.packets.at(-1).context.npc_speech_opportunity,undefined);assert.equal(f.root.knowledgeStore.proposal('c',f.offerRef),null);assert.deepEqual(f.errors,[]);
});

test('recorded speech repairs missing portrayal receipt after restart without regenerating dialogue or historical hearing',async t=>{
 const f=await fixture(t),db=new DatabaseSync(join(f.directory,'knowledge.sqlite'));
 let source;
 try{
  db.exec("CREATE TRIGGER fault_portrayal_receipt BEFORE INSERT ON vk2_knowledge_proposals WHEN json_extract(NEW.data,'$.kind')='native_npc_portrayal_speech' BEGIN SELECT RAISE(ABORT,'injected portrayal receipt fault'); END;");
  source=await f.dispatch('next','I wait by the counter.');
  assert.equal(f.sent.length,2);assert.equal(f.errors.at(-1).stage,'native_npc_portrayal_receipt');
  assert.equal(f.root.knowledgeStore.proposal('c',f.offerRef+':speech'),null);
 }finally{db.exec('DROP TRIGGER IF EXISTS fault_portrayal_receipt');db.close();}
 const store=f.root.knowledgeStore,[ref]=store.npcSpeechEventRefs('c',source),original=store.evidence('c',ref);
 assert.ok(original);assert.equal(f.root.npcSpeech.validate(original),true);
 const a=f.root.sceneStore.readers.readActor('c','clerk'),{revision,controlRevision,...data}=a;
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'rename-after-delivery',records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,name:'Ilex of the Gate'}}]},{check(){}});
 store.append({campaignId:'c',id:ref,expectedRevision:original.revision,evidenceRef:'retire-speech-recall',metadata:{...original,status:'retracted'},body:'Retired from recall.'});
 const count=f.packets.length;f.restart();f.errors.length=0;
 await f.dispatch('next','I wait by the counter.');
 const receipt=f.root.knowledgeStore.proposal('c',f.offerRef+':speech');
 assert.deepEqual(f.errors,[]);assert.deepEqual(receipt.speechRefs,[ref]);assert.deepEqual(receipt.speechHashes,[hash(original)]);
 assert.equal(receipt.objectiveAchieved,false);assert.equal(f.root.knowledgeStore.metadata('c',ref).status,'retracted');assert.equal(f.root.knowledgeStore.history('c',ref).length,2);
 assert.equal(f.packets.length,count);assert.equal(f.sent.length,2);
 await f.dispatch('next','I wait by the counter.');assert.deepEqual(f.root.knowledgeStore.proposal('c',f.offerRef+':speech'),receipt);
 assert.equal(f.packets.length,count);assert.equal(f.sent.length,2);
});

test('newer independent decision during audience inference revokes superseded portrayal before publication',async t=>{
 const f=await fixture(t,{reviseDuring:async f=>{
  const store=f.root.knowledgeStore,registry=openSourceRegistry(join(f.directory,'sources.sqlite'));
  try{
   const authority=createGmSourceAuthority({...f.root.sceneStore.readers,sourceRegistry:registry}),source=authority.authenticate(authority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['clerk']}));
   const context=createNpcPrivateContext({sourceAuthority:authority,records:store,readActor:f.root.sceneStore.readers.readActor});
   const planner=createNpcDecisionPlanner({contextAuthority:context,provider:{generate:async()=>({text:'Ilex decides to remain silent.'})}});
   const grant=context.issue(source,['goal'],{actorId:'clerk'});planner.retain(await planner.plan(grant),{store});
  }finally{registry.close();}
 }});
 await f.dispatch('next','I wait.');
 assert.equal(f.sent.length,1);assert.ok(f.errors.length);assert.equal(f.root.knowledgeStore.proposal('c',f.offerRef+':speech'),null);
});
