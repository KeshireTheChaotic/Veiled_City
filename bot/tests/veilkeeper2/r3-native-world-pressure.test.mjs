
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {openLegacyReadOnlyRepository} from '../../src/v2/legacy-readonly-repository.js';
import {restChoiceText} from '../../src/v2/rules/party-rest.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
import {fileURLToPath} from 'node:url';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const key='faction:the-concord',ref='world-pressure:'+hash(['c',key]);
const path='GM_PRIVATE/FACTIONS/factions.json';
const first='The Concord dispatches auditors to review the unusual Veil event.';
const second='The Concord restricts access to the anchor records.';
const sourceBody=readFileSync(new URL('../../../content/GM_PRIVATE/FACTIONS/factions.json',import.meta.url),'utf8');
const dossier=JSON.parse(sourceBody)[0];
async function fixture(t,{initial=0,corrupt=false,mode='valid'}={}){
 let f,repo,latest,quote,proposal,privateCalls=0;const openingPackets=[],audiencePackets=[],npcPackets=[],toolResults=[],bindings=new Map(),bindingChanges=[];
 t.after(()=>repo?.close());
 f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',nativeRulesStoreEnabled:(mode.startsWith('cycle')||mode.startsWith('fear')),provider:{generate:async p=>{
  if(p.context.visibility==='npc_private'){npcPackets.push(p.context);return {text:JSON.stringify({portrayal:null,proposal:'The auditor considers a discreet inquiry.'})};}
  if(p.context.visibility==='gm_private'){
   const k=p.context.source_ref,binding=hash([p.instructions,p.context,p.tools]);if(!p.history?.length)bindings.set(k,binding);else if(bindings.get(k)!==binding)bindingChanges.push(k);
   if((mode.startsWith('cycle')||mode.startsWith('fear'))){
    const cycle=p.context.opportunity?.pressureCycle??p.context.pressureCycle,tracks=p.context.opportunity?.pressureTracks??p.context.pressureTracks;
    if(!cycle)return {text:'No completed downtime opportunity.'};
    if(p.history?.length){toolResults.push(...p.history.flatMap(h=>h.toolResults??[]));return {text:'Private pressure retained.'};}
    privateCalls++;
    if(mode==='cycle-decline'||mode==='fear-decline')return {text:'Downtime does not justify escalation.'};
    const track=tracks.find(v=>v.key===key);
    return {toolCalls:[{id:'cycle-pressure',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',subject_ref:key,claim:cycle.kind==='committed_fear_consequence'?'The committed NPC movement gives the Concord a reason to dispatch its auditors.':'Existing audit preparations progress during the completed downtime.',record:{key,attributes:{pressure_advance:true,cycle_ref:['cycle-forged','fear-forged'].includes(mode)?'invented':cycle.id},...(track.revision?{expected_revision:track.revision}:{})}}}]};
   }
   if(p.context.opportunity?.kind!=='delivered_world_candidates'){
    openingPackets.push(p.context);
    if(mode==='goal'&&p.context.pressureTracks?.some(v=>v.key===key&&v.value===1)&&!p.history?.length){
     const source_ref=p.context.source_ref;
     return {toolCalls:[{id:'introduce',name:'knowledge_propose',arguments:{source_ref,kind:'identity',subject_ref:'npc:auditor',claim:'A mundane independent records auditor.',record:{key:'auditor',attributes:{type:'npc',name:'Iris Bell',parent_ref:'s2'}}}},{id:'motive',name:'knowledge_propose',arguments:{source_ref,kind:'goal',subject_ref:'npc:auditor',claim:'Ask for an account of unusual public incidents without pressuring witnesses.',record:{key:'auditor-goal',attributes:{actor_owned:true}}}}]};
    }
    return {text:'Consider future consequences privately.'};
   }
   privateCalls++;
   if(p.history?.length){toolResults.push(...p.history.flatMap(h=>h.toolResults??[]));return {text:'The pressure remains private.'};}
   const track=p.context.opportunity.pressureTracks.find(v=>v.key===key),candidate=p.context.opportunity.candidates[0];
   if(mode==='decline')return {text:'No stage progression justified.'};
   proposal={source_ref:p.context.source_ref,kind:'observation',subject_ref:mode==='unknown'?'faction:unknown':key,claim:'The delivered event justifies the next authored stage.',record:{key:mode==='unknown'?'faction:unknown':key,attributes:{pressure_advance:true,candidate_ref:candidate.id},...(track.revision?{expected_revision:track.revision}:{})}};
   if(mode==='stale')proposal.record.expected_revision='999';
   if(mode==='edit')latest.content='I withdraw that question.';
   return {toolCalls:[{id:'pressure',name:'knowledge_propose',arguments:proposal},...(mode==='duplicate'?[{id:'duplicate-pressure',name:'knowledge_propose',arguments:proposal}]:[])]};
  }
  audiencePackets.push(p.context);
  if(!p.history?.length&&quote)return {toolCalls:[{id:'candidate',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',claim:mode==='unquoted'?'An unsupported pressure escalation.':quote}}]};
  return {text:quote??'The street is quiet.'};
 }}});
 const file=join(f.directory,'legacy-pressure.sqlite'),db=new DatabaseSync(file);
 db.exec(readFileSync(new URL('../../sql/schema.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO campaigns(guild_id) VALUES('c'),('foreign')");
 for(const c of ['c','foreign']){
  db.prepare('INSERT INTO seed_documents(guild_id,source_path,sha256,encoding,body,visibility,imported_by) VALUES(?,?,?,?,?,?,?)').run(c,path,createHash('sha256').update(sourceBody).digest('hex'),'utf8',sourceBody,'gm','fixture');
  db.prepare('INSERT INTO seed_catalog(guild_id,source_path,entry_key,kind,data_json,visibility) VALUES(?,?,?,?,?,?)').run(c,path,'0','faction',JSON.stringify(corrupt?{...dossier,clock:['zero','forged']}:dossier),'gm');
  db.prepare('INSERT INTO clocks(guild_id,clock_key,label,value,max_value,visibility) VALUES(?,?,?,?,?,?)').run(c,key,'Escalation',c==='c'?initial:0,dossier.clock.length-1,'gm');
 }
 db.close();
 repo=openLegacyReadOnlyRepository(file);for(const [k,v] of Object.entries(repo))if(!Object.hasOwn(f.repository,k)&&k!=='close')f.repository[k]=v;
 f.rootOptions.directorEnabled=true;f.restart();
 async function send(id,text){
  quote=text;latest={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'What is happening nearby?',webhookId:null,system:false};
  const message=latest,fetch=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===id?message:fetch(q);
  f.client.emit('messageCreate',message);await f.root.drain();return message;
 }
 return {f,repo,file,send,openingPackets,audiencePackets,npcPackets,toolResults,bindingChanges,get privateCalls(){return privateCalls;}};
}
test('P1-02-E authored pressure stages advance on delivered fiction, preserve baseline, and survive restart without private disclosure',async t=>{
 const x=await fixture(t,{mode:'duplicate'}),{f}=x,life=f.root.actionStore.readPcLife('c','pc'),before=f.root.recallStore.readClock('c');
 const old=await x.send('audit',first);
 assert.deepEqual(f.errors,[]);assert.deepEqual(x.bindingChanges,[]);const row=f.root.knowledgeStore.metadata('c',ref);assert.ok(row,JSON.stringify(x.toolResults));assert.equal(row.origin.before,0);assert.equal(row.origin.after,1);assert.equal(row.revision,'1');
 assert.equal(f.root.knowledgeStore.history('c',ref).length,1);assert.equal(row.visibility,'gm');assert.ok(!f.root.knowledgeStore.candidateRefs('c','s').includes(ref));assert.deepEqual(f.root.actionStore.readPcLife('c','pc'),life);assert.equal(f.root.recallStore.readClock('c'),before);
 f.restart();f.client.emit('messageCreate',old);await f.root.drain();assert.deepEqual(f.root.knowledgeStore.metadata('c',ref),row);
 await x.send('recap',first);assert.deepEqual(f.root.knowledgeStore.metadata('c',ref),row);
 await x.send('restrict',second);const next=f.root.knowledgeStore.metadata('c',ref);assert.equal(next.revision,'2');assert.equal(next.origin.before,1);assert.equal(next.origin.after,2);
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'new-scene',records:[{kind:'scene',expectedRevision:null,data:{id:'s2',campaignId:'c',sessionId:'sess',status:'active',participants:[]}}]},{check(){}});
 await f.root.drain();assert.equal(x.openingPackets.at(-1).pressureTracks[0].current_stage,dossier.clock[2]);
 assert.deepEqual(f.root.knowledgeStore.metadata('c',ref),next);assert.equal(f.root.knowledgeStore.metadata('foreign',ref),null);
 assert.ok(x.audiencePackets.every(p=>!JSON.stringify(p).includes(dossier.clock[3])));assert.deepEqual(f.errors,[]);assert.deepEqual(x.bindingChanges,[]);
 const db=new DatabaseSync(x.file,{readOnly:true});try{assert.equal(db.prepare('SELECT value FROM clocks WHERE guild_id=? AND clock_key=?').get('c',key).value,0);}finally{db.close();}
});
test('P1-02-E unknown tracks, stale revisions, non-delivered claims, source edits, and GM decline cannot advance pressure',async t=>{
 for(const mode of ['unknown','stale','unquoted','edit','decline']){
  const x=await fixture(t,{mode});await x.send('attempt-pressure',first);
  assert.equal(x.f.root.knowledgeStore.metadata('c',ref),null,mode);
  assert.equal(x.f.root.recallStore.readClock('c'),0);
 }
});
test('P1-02-E legacy pressure baseline is preserved; completed tracks and mismatched seed archive hold',async t=>{
 const x=await fixture(t,{initial:5});await x.send('complete','The Concord invokes the Emergency Compact.');
 const row=x.f.root.knowledgeStore.metadata('c',ref);assert.ok(row,JSON.stringify(x.toolResults));assert.equal(row.origin.before,5);assert.equal(row.origin.after,6);
 await x.send('overrun','Another escalation occurs.');assert.deepEqual(x.f.root.knowledgeStore.metadata('c',ref),row);
 const bad=await fixture(t,{corrupt:true});await bad.send('bad-source',first);assert.equal(bad.f.root.knowledgeStore.metadata('c',ref),null);
});

// Synthetic rest sources use the same exact owner confirmation contract as
// p0-02-m05-party-rest. The native rest store, not the model, commits the cycle.
function settleCycle(f,ref,requested='long',interrupted=false){
 const {readScene,readSession,readActor}=f.root.sceneStore.readers;
 const gm={id:'rest-gm',revision:'1',campaign:'c',scene:'s'},input={campaignId:'c',sceneId:'s',restRef:ref,requested,interrupted,gmSourceRef:gm.id,gmSourceRevision:gm.revision,choices:[{actorId:'pc',moves:[],sourceRef:ref+'-choice',sourceRevision:'1'}]};
 const choice={id:ref+'-choice',revision:'1',campaign:'c',scene:'s',principal:'u',recipients:['u'],text:restChoiceText(input,[])};
 return f.root.actionStore.settlePartyRest(input,{check(){},readScene,readSession,readActor,readActorSnapshot:()=>({actorId:'pc',ownerUserId:'u',controlRevision:'1',data:f.repository.getCharacter('pc').data}),gmSourceAuthority:{inspectReference:()=>gm,revalidate:()=>true,inspectControl:()=>({role:'ai_gm',kind:'world'})},sourceAuthority:{inspectReference:()=>choice,eventForReference:()=>({messageId:choice.id}),revalidate:()=>true,inspectControl:()=>({role:'owner',kind:'pc',actorId:'pc'})},readMessage:()=>({origin:'discord_component'}),rng:()=>1});
}
test('P1-02-E completed downtime can justify one private authored stage with no nominated narrative candidate',async t=>{
 const x=await fixture(t,{mode:'cycle'}),{f}=x;
 f.root.actionStore.fear.initialize('c',3,{check(){}});
 await x.send('no-rest',null);assert.equal(x.privateCalls,0);
 assert.equal(settleCycle(f,'interrupted','short',true).result,'none');
 await x.send('no-complete',null);assert.equal(x.privateCalls,0);
 const rest=settleCycle(f,'completed');
 const life=f.root.actionStore.readPcLife('c','pc'),fear=f.root.actionStore.fear.readPool('c');
 await x.send('after-rest',null);
 const row=f.root.knowledgeStore.metadata('c',ref);
 assert.ok(row,JSON.stringify([f.errors,x.toolResults]));assert.equal(row.origin.cycleId,rest.id);assert.equal(row.origin.after,1);assert.equal(x.privateCalls,1);
 assert.equal(f.root.recallStore.readClock('c'),1);
 f.restart();await x.send('repeat',null);assert.deepEqual(f.root.knowledgeStore.metadata('c',ref),row);assert.equal(x.privateCalls,1);
 assert.deepEqual(f.root.actionStore.readPcLife('c','pc'),life);assert.deepEqual(f.root.actionStore.fear.readPool('c'),fear);
 assert.ok(!f.root.knowledgeStore.candidateRefs('c','s').includes(ref));assert.ok(x.audiencePackets.every(p=>!JSON.stringify(p).includes('pressureCycle')));
 assert.deepEqual(f.errors,[]);assert.deepEqual(x.bindingChanges,[]);
});
test('P1-02-E independent GM decline and forged downtime reference cannot progress authored pressure',async t=>{
 for(const mode of ['cycle-decline','cycle-forged']){
  const x=await fixture(t,{mode}),{f}=x;f.root.actionStore.fear.initialize('c',3,{check(){}});
  settleCycle(f,'completed');await x.send('after-rest',null);await x.send('repeat',null);
  assert.equal(x.privateCalls,1);assert.equal(f.root.knowledgeStore.metadata('c',ref),null);assert.equal(f.root.recallStore.readClock('c'),1);
 }
});

// Exercise the actual native movement transaction, not a fabricated Fear delta.
test('P1-02-E committed Fear movement offers private pressure authority without spending again',async t=>{
 for(const mode of ['fear','fear-decline','fear-forged']){
  const x=await fixture(t,{mode}),{f}=x,ss=f.root.sceneStore,action=f.root.actionStore;
  const registry=openSourceRegistry(join(f.directory,'sources.sqlite'));try{
  ss.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'fear-actor',records:[{kind:'actor',expectedRevision:null,data:{id:'npc',name:'Concord observer',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}]},{check(){}});
  const authority=createGmSourceAuthority({...ss.readers,sourceRegistry:registry}),gm=authority.authenticate(authority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
  const catalog=createAdversaryCatalog(fileURLToPath(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url))),profile=catalog.findAdversary('adversary:pale-court-thrall');
  const o={...ss.readers,sourceAuthority:authority,gmSourceAuthority:authority,catalog,readHistoricalNpcConditionWindow:()=>({family:'native_mixed_condition',complete:true,refs:[],conditions:[]}),check(){}};
  action.fear.initialize('c',3,{check(){}});
  action.initializeEncounter({campaignId:'c',id:'enc',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,npcs:[{actorId:'npc',profileRef:profile.profileRef,profileHash:profile.sourceHash}],ranges:[{first:'pc',second:'npc',band:'Close'}]},o);
  await x.send('before-fear',null);assert.equal(x.privateCalls,0);
  const range=action.inspectEncounterRange('c','s','pc','npc',o);
  const receipt=action.commitNpcSpotlightMovement({campaignId:'c',sceneId:'s',id:'move',npcId:'npc',actorId:'pc',band:'Very Close',expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision},o);
  const causes=action.readFearPressureCauses('c');assert.equal(causes.length,1);assert.equal(causes[0].id,receipt.id);assert.equal(causes[0].receiptHash,hash(receipt));assert.deepEqual(action.readFearPressureCauses('foreign'),[]);
  await x.send('after-fear',null);
  const row=f.root.knowledgeStore.metadata('c',ref);
  if(mode==='fear'){assert.ok(row,JSON.stringify([f.errors,x.toolResults]));assert.equal(row.origin.cycleId,receipt.id);assert.equal(row.origin.after,1);}
  else assert.equal(row,null);
  assert.equal(f.root.recallStore.readClock('c'),0);assert.equal(action.fear.readPool('c').amount,2);assert.equal(x.privateCalls,1);
  f.restart();await x.send('after-restart',null);assert.deepEqual(f.root.knowledgeStore.metadata('c',ref),row);assert.equal(f.root.actionStore.fear.readPool('c').amount,2);assert.equal(x.privateCalls,1);
  assert.ok(x.audiencePackets.every(p=>!JSON.stringify(p).includes('committed_fear_consequence')));assert.deepEqual(f.errors,[]);assert.deepEqual(x.bindingChanges,[]);
  }finally{registry.close();}
 }
});

test('P1-02-E scene-opening downtime pressure preserves provider continuation binding after commit',async t=>{
 const x=await fixture(t,{mode:'cycle'}),{f}=x;
 f.root.actionStore.fear.initialize('c',3,{check(){}});
 await x.send('before-opening',null);
 const rest=settleCycle(f,'opening-rest');
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'after-downtime-opening',records:[{kind:'scene',expectedRevision:null,data:{id:'s2',campaignId:'c',sessionId:'sess',status:'active',participants:[]}}]},{check(){}});
 await f.root.drain();
 const row=f.root.knowledgeStore.metadata('c',ref);
 assert.ok(row,JSON.stringify([f.errors,x.toolResults]));assert.equal(row.origin.cycleId,rest.id);assert.equal(row.origin.after,1);
 assert.deepEqual(x.bindingChanges,[]);assert.deepEqual(f.errors,[]);
 assert.ok(x.toolResults.some(v=>v.result?.status==='pressure_advanced'&&v.result.revision==='1'));
});

// Veiled City faction dossiers use fiction-driven pressure. Existing ordinary
// identity and owned-goal authoring must make the consequences playable,
// without promoting the private clock or granting the NPC secret knowledge.
test('P1-02-E a committed stage informs later ordinary independent NPC introduction and cognition',async t=>{
 const x=await fixture(t,{mode:'goal'}),{f}=x;
 await x.send('audit-event',first);
 const pressure=f.root.knowledgeStore.metadata('c',ref);
 assert.ok(pressure);assert.equal(pressure.origin.after,1);
 const before=f.root.actionStore.readPcLife('c','pc');
 f.restart();
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'audit-opening',records:[{kind:'scene',expectedRevision:null,data:{id:'s2',campaignId:'c',sessionId:'sess',status:'active',participants:[]}}]},{check(){}});
 await f.root.drain();
 const track=x.openingPackets.at(-1).pressureTracks.find(v=>v.key===key);
 assert.equal(track.current_stage,dossier.clock[1]);assert.equal(track.last_justification,'The delivered event justifies the next authored stage.');
 const actor=f.root.sceneStore.readers.readActor('c','npc:auditor');assert.ok(actor,JSON.stringify(f.errors));
 const goal=f.root.knowledgeStore.worldRecordRefs('c').map(r=>f.root.knowledgeStore.metadata('c',r)).find(r=>r.kind==='goal');
 assert.ok(goal);assert.deepEqual(goal.knownBy,[actor.id]);assert.equal(f.root.world.knownOrigin(goal,actor.id),true);
 assert.ok(x.npcPackets.some(p=>p.actor_ref===actor.id&&p.records.some(r=>r.ref===goal.id)));
 assert.ok(x.npcPackets.every(p=>!JSON.stringify(p).includes('pressureTracks')&&!JSON.stringify(p).includes(track.last_justification)));
 assert.ok(x.audiencePackets.every(p=>!JSON.stringify(p).includes(track.last_justification)));
 assert.deepEqual(f.root.actionStore.readPcLife('c','pc'),before);assert.deepEqual(f.root.knowledgeStore.metadata('c',ref),pressure);assert.deepEqual(f.errors,[]);assert.deepEqual(x.bindingChanges,[]);
});
