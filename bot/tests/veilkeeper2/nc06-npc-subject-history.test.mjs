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
async function fixture(t,{perception=true,reviseDuring=null,ignoreCue=false,failSend=false,subject=null}={}){
 const packets=[],messages=new Map();let f;
 const provider={generate:async p=>{
  packets.push(p);
  if(p.context.visibility==='npc_private')return {text:JSON.stringify({portrayal:'question',proposal:'Ilex wants to test the courier without revealing PRIVATE-GOAL-CANARY or NPC-SECRET-CANARY.',...(subject?{subject_ref:subject}:{})})};
  const cue=p.context.npc_speech_opportunity;
  if(cue&&reviseDuring){await reviseDuring(f);return {text:'Rain strikes the counter.'};}
  const quote=p.context.utterance==='Good evening.'?'Good evening.':cue&&!ignoreCue?(cue.subject_ref==='public-clerk'?'Have you seen the relief clerk?':cue.subject_ref==='public-parcel'?'Is this the parcel you expected?':'Who sent you this evening?'):null;
  if(quote&&!p.history?.length)return {toolCalls:[{id:'speech',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'testimony',claim:quote,subject_ref:'clerk',speech:{rendered:'Ilex says, "'+quote+'"'}}}]};
  return {text:quote?'Ilex says, "'+quote+'"':'Rain strikes the counter.'};
 }};
 f=await nativeCostFixture(t,{characterName:'Mira',directorEnabled:true,provider});
 await f.root.drain();
 const store=f.root.knowledgeStore;
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'clerk',records:[{kind:'actor',expectedRevision:null,data:{id:'clerk',name:'Ilex',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}]},{check(){}});
 for(const [id,kind,body] of [['goal','goal','PRIVATE-GOAL-CANARY: protect the parcel.'],['secret','fact','NPC-SECRET-CANARY: the parcel is a decoy.']])store.append({campaignId:'c',id,expectedRevision:null,evidenceRef:id,metadata:{status:'active',kind,scope:'scene',sceneId:'s',visibility:'gm',disclosure:'private',recipientIds:[],knownBy:['clerk'],sourceRefs:[]},body});
 for(const [id,body,sourceRefs] of [['public-clerk','The relief clerk was expected this evening.',[]],['public-parcel','The parcel is on the counter.',[]],['private-derived','A subject whose ancestry is restricted.',['secret']]])store.append({campaignId:'c',id,expectedRevision:null,evidenceRef:id,metadata:{status:'active',kind:'observation',scope:'scene',sceneId:'s',visibility:'public',disclosure:'public',recipientIds:[],knownBy:['clerk'],sourceRefs},body});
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

import {createNpcDecisionPlanner as legacyPlanner} from './helpers/nc06-pre-subject-planner.mjs';
test('NC6 historical pre-subject planner record remains usable',async t=>{
 const f=await fixture(t),store=f.root.knowledgeStore,registry=openSourceRegistry(join(f.directory,'sources.sqlite'));
 let legacy;
 try{
  const authority=createGmSourceAuthority({...f.root.sceneStore.readers,sourceRegistry:registry}),source=authority.authenticate(authority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['clerk']}));
  const context=createNpcPrivateContext({sourceAuthority:authority,records:store,readActor:f.root.sceneStore.readers.readActor});
  const planner=legacyPlanner({contextAuthority:context,provider:{generate:async()=>({text:JSON.stringify({proposal:'Ilex asks who sent the visitor.',portrayal:'question'})})}});
  legacy=planner.retain(await planner.plan(context.issue(source,['goal','public-clerk'],{actorId:'clerk'})),{store});
 }finally{registry.close();}
 const offerRef='npc-portrayal-offer:'+hash(legacy.ref),saved=store.metadata('c',legacy.ref);
 assert.equal(saved.portrayalSubjectRef,undefined);assert.equal(saved.disposition,'unexecuted');
 f.restart();await f.dispatch('legacy-next','I wait.');
 assert.deepEqual(f.errors,[]);assert.deepEqual(f.packets.at(-1).context.npc_speech_opportunity,{actor_ref:'clerk',speech_direction:'question'});
 const offer=f.root.knowledgeStore.proposal('c',offerRef),speech=f.root.knowledgeStore.proposal('c',offerRef+':speech');
 assert.equal(offer.basis.planRef,legacy.ref);assert.equal(offer.basis.subjectRef,undefined);assert.equal(speech.objectiveAchieved,false);assert.equal(speech.effectsCommitted,false);assert.deepEqual(f.root.knowledgeStore.metadata('c',legacy.ref),saved);
 const count=f.packets.length;f.restart();await f.dispatch('legacy-next','I wait.');assert.equal(f.packets.length,count);assert.equal(f.sent.length,2);assert.deepEqual(f.root.knowledgeStore.proposal('c',offerRef+':speech'),speech);
});
test('NC6 projected subject content revision during inference prevents publication',async t=>{
 const f=await fixture(t,{subject:'public-clerk',reviseDuring:f=>{const s=f.root.knowledgeStore,old=s.metadata('c','public-clerk');s.append({campaignId:'c',id:old.id,expectedRevision:old.revision,evidenceRef:'changed-content',metadata:{...old},body:'The relief clerk is no longer expected.'});}});
 await f.dispatch('next','I wait.');assert.equal(f.sent.length,1);assert.ok(f.errors.length);assert.equal(f.root.knowledgeStore.proposal('c',f.offerRef+':speech'),null);assert.equal(f.root.actionStore.readHope('c','pc').hope,3);
});
test('NC6 tampered retained subject cannot redirect the plan',async t=>{
 const f=await fixture(t,{subject:'public-clerk'}),store=f.root.knowledgeStore,old=store.metadata('c',f.planRef),body=store.readText('c',f.planRef,old.revision).text;
 store.append({campaignId:'c',id:f.planRef,expectedRevision:old.revision,evidenceRef:'changed-subject',metadata:{...old,portrayalSubjectRef:'public-parcel'},body});
 await f.dispatch('next','I wait.');assert.equal(f.packets.at(-1).context.npc_speech_opportunity,undefined);assert.equal(store.proposal('c',f.offerRef),null);assert.equal(f.sent.length,2);assert.deepEqual(f.errors,[]);
});
test('NC6 projected subject historical speech recovery after subject retraction',async t=>{
 const f=await fixture(t,{subject:'public-clerk'}),db=new DatabaseSync(join(f.directory,'knowledge.sqlite'));let source;
 try{
  db.exec("CREATE TRIGGER fault_portrayal_receipt BEFORE INSERT ON vk2_knowledge_proposals WHEN json_extract(NEW.data,'$.kind')='native_npc_portrayal_speech' BEGIN SELECT RAISE(ABORT,'injected portrayal receipt fault'); END;");
  source=await f.dispatch('next','I wait by the counter.');
  assert.equal(f.sent.length,2);assert.equal(f.errors.at(-1).stage,'native_npc_portrayal_receipt');assert.equal(f.root.knowledgeStore.proposal('c',f.offerRef+':speech'),null);
 }finally{db.exec('DROP TRIGGER IF EXISTS fault_portrayal_receipt');db.close();}
 const store=f.root.knowledgeStore,[ref]=store.npcSpeechEventRefs('c',source),original=store.evidence('c',ref),offer=store.proposal('c',f.offerRef);
 assert.ok(original);assert.equal(f.root.npcSpeech.validate(original),true);assert.equal(offer.basis.subjectRef,'public-clerk');
 const subject=store.metadata('c','public-clerk');
 store.append({campaignId:'c',id:'public-clerk',expectedRevision:subject.revision,evidenceRef:'retire-subject',metadata:{...subject,status:'retracted'},body:'Retracted.'});
 const count=f.packets.length;f.restart();f.errors.length=0;await f.dispatch('next','I wait by the counter.');
 const receipt=f.root.knowledgeStore.proposal('c',f.offerRef+':speech');assert.deepEqual(f.errors,[]);assert.deepEqual(receipt.speechRefs,[ref]);assert.deepEqual(receipt.speechHashes,[hash(original)]);assert.equal(receipt.objectiveAchieved,false);assert.equal(receipt.effectsCommitted,false);assert.equal(f.root.knowledgeStore.metadata('c','public-clerk').status,'retracted');assert.equal(f.packets.length,count);assert.equal(f.sent.length,2);
 await f.dispatch('next','I wait by the counter.');assert.deepEqual(f.root.knowledgeStore.proposal('c',f.offerRef+':speech'),receipt);assert.equal(f.packets.length,count);assert.equal(f.sent.length,2);
});
