
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {openLegacyReadOnlyRepository} from '../../src/v2/legacy-readonly-repository.js';
const witnessed='Nessa watches the brass sign fall from its mounting.';
async function fixture(t,{mode='valid'}={}){
 let f,repo,message,quote=witnessed,privateCalls=0;const npcPackets=[],publicPackets=[];
 t.after(()=>repo?.close());
 f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate:async p=>{
  if(p.context.visibility==='npc_private'){npcPackets.push(p.context);return {text:JSON.stringify({portrayal:'question',proposal:'Nessa considers asking about the fallen sign.'})};}
  if(p.context.visibility==='gm_private'){
   if(p.context.opportunity?.kind!=='delivered_world_candidates')return {text:'The scene continues privately.'};
   privateCalls++;
   if(p.history?.length)return {text:'The observation remains actor-scoped.'};
   if(mode==='decline')return {text:'The NPC did not actually witness the event.'};
   const candidate=p.context.opportunity.candidates[0];
   if(mode==='edited')message.content='I withdraw my question.';
   return {toolCalls:[{id:'perception',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',subject_ref:mode==='wrong-npc'?'npc2':mode==='pc'?'pc':'npc1',claim:mode==='forged'?'Nessa knows a hidden truth.':candidate.claim,record:{key:'witness',attributes:{actor_observed:true,candidate_ref:candidate.id}}}}]};
  }
  publicPackets.push(p.context);
  if(!p.history?.length)return {toolCalls:[{id:'candidate',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',claim:mode==='unquoted'?'Nessa sees the unseen incident.':quote}}]};
  return {text:quote};
 }}});
 const file=join(f.directory,'legacy-observation.sqlite'),db=new DatabaseSync(file);
 db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));db.exec("INSERT INTO campaigns(guild_id) VALUES('c')");db.close();
 repo=openLegacyReadOnlyRepository(file);for(const [k,v] of Object.entries(repo))if(!Object.hasOwn(f.repository,k)&&k!=='close')f.repository[k]=v;
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'fixture',sourceRef:'actors',records:['Nessa','Tomas'].map((name,i)=>({kind:'actor',expectedRevision:null,data:{id:'npc'+(i+1),name,kind:'npc',campaignId:'c',sceneId:'s',status:'active',controllerUserId:mode==='proxy'&&i===0?'u':null,...(mode==='proxy'&&i===0?{controlRole:'proxy',proxyAuthorized:true,delegationRef:'fixture-proxy'}:{})}}))},{check(){}});
 f.rootOptions.directorEnabled=true;f.restart();
 async function send(id,text=witnessed){
  quote=text;message={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'What happens to the sign?',webhookId:null,system:false};
  const m=message,fetch=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===id?m:fetch(q);
  f.client.emit('messageCreate',m);await f.root.drain();return m;
 }
 return {f,send,npcPackets,publicPackets,get privateCalls(){return privateCalls;}};
}
test('P1-02-E a delivered witnessed event produces only the independent observer memory and one Director opportunity',async t=>{
 const x=await fixture(t),{f}=x,life=f.root.actionStore.readPcLife('c','pc'),m=await x.send('witness');
 assert.deepEqual(f.errors,[]);
 const [ref]=f.root.knowledgeStore.worldRecordRefs('c'),row=f.root.knowledgeStore.metadata('c',ref);
 assert.equal(row.attributes.actor_observed,true);assert.deepEqual(row.knownBy,['npc1']);assert.equal(row.visibility,'gm');assert.equal(f.root.world.knownOrigin(row,'npc1'),true);assert.equal(f.root.world.knownOrigin(row,'npc2'),false);
 assert.equal(x.npcPackets.length,1);assert.equal(x.npcPackets[0].actor_ref,'npc1');assert.ok(x.npcPackets[0].records.some(r=>r.ref===ref&&r.text===witnessed&&r.authorship.kind==='npc_witnessed_observation'));
 assert.ok(!f.root.knowledgeStore.candidateRefs('c','s').includes(ref));assert.deepEqual(f.root.actionStore.readPcLife('c','pc'),life);
 assert.equal(f.root.recallStore.readClock('c'),0);
 f.restart();f.client.emit('messageCreate',m);await f.root.drain();assert.equal(x.npcPackets.length,1);
 const replay=await f.root.director.considerPerception('c','s',row.attributes.narrative_ref,[],[ref]);assert.equal(replay.attempts,0);
 assert.equal(f.root.world.knownOrigin(f.root.knowledgeStore.metadata('c',ref),'npc1'),true);
 assert.ok(x.publicPackets.every(p=>!JSON.stringify(p).includes(ref)));assert.deepEqual(f.errors,[]);
});
test('P1-02-E unsupported witness claims, proxy/PC ownership, missing quote and edited source cannot grant NPC memory',async t=>{
 for(const mode of ['wrong-npc','pc','proxy','forged','unquoted','edited','decline']){
  const x=await fixture(t,{mode});await x.send('witness');
  assert.deepEqual(x.f.root.knowledgeStore.worldRecordRefs('c'),[],mode);assert.equal(x.npcPackets.length,0,mode);
 }
});
