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
async function fixture(t,{perception=true,reviseDuring=null,ignoreCue=false,failSend=false,subject=null,recipient=null}={}){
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
 if(recipient)store.append({campaignId:'c',id:'recipient-subject',expectedRevision:null,evidenceRef:'recipient-subject',metadata:{status:'active',kind:'observation',scope:'scene',sceneId:'s',visibility:'recipients',disclosure:'observed',recipientIds:[recipient],knownBy:['clerk'],sourceRefs:[]},body:'RECIPIENT-SUBJECT-CANARY: the clerk saw a sealed letter.'});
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

for(const recipient of ['u','other-owner'])test('NC6 subject recipient boundary '+recipient,async t=>{
 const f=await fixture(t,{subject:'recipient-subject',recipient}),store=f.root.knowledgeStore,plan=store.metadata('c',f.planRef),allowed=recipient==='u';
 assert.equal(plan.portrayalSubjectRef,'recipient-subject');assert.ok(f.packets.some(p=>p.context.visibility==='npc_private'&&p.context.records.some(r=>r.ref==='recipient-subject')));
 const before=f.packets.length;await f.dispatch('next','I wait.');assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,2);
 for(const p of f.packets.slice(before)){assert.deepEqual(p.context.npc_speech_opportunity,{actor_ref:'clerk',speech_direction:'question',...(allowed?{subject_ref:'recipient-subject'}:{})});assert.equal(p.context.records.some(r=>r.ref==='recipient-subject'),allowed);assert.equal(JSON.stringify(p).includes('RECIPIENT-SUBJECT-CANARY'),allowed);assert.ok(!JSON.stringify(p).includes('PRIVATE-GOAL-CANARY'));assert.ok(!JSON.stringify(p).includes('NPC-SECRET-CANARY'));}
 const offer=store.proposal('c',f.offerRef);assert.equal(offer.basis.subjectRef??null,allowed?'recipient-subject':null);assert.equal(store.proposal('c',f.offerRef+':speech').objectiveAchieved,false);
});
