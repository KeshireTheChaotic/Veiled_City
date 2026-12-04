import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {openRecallStore} from '../../src/v2/recall-store.js';import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
const cause=()=>({id:'cause',campaignId:'c',authority:'native_recall',status:'committed',independentlyAuthenticated:true,kind:'lead',tick:0,sourceRefs:['a00'],targetRefs:['z']});
test('canonical causes and fictional time survive reopen, replay once and reject conflicting identities',t=>{const dir=mkdtempSync(join(tmpdir(),'vk2-recall-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const file=join(dir,'recall.sqlite');let db=openRecallStore(file);db.recordCause(cause(),{check(){}});db.advance({campaignId:'c',id:'time',expectedTick:0,tick:6},{check(){}});db.close();db=openRecallStore(file);try{assert.equal(db.readClock('c'),6);assert.equal(db.readClock('other'),0);assert.deepEqual(db.recordCause(cause(),{check(){}}),cause());assert.equal(db.readCauses('c').length,1);assert.throws(()=>db.recordCause({...cause(),kind:'mention'},{check(){}}),/Immutable/);assert.throws(()=>db.advance({campaignId:'c',id:'other',expectedTick:0,tick:7},{check(){}}),/revision/);assert.equal(db.advance({campaignId:'c',id:'time',expectedTick:0,tick:6},{check(){}}).tick,6);}finally{db.close();}});
test('unauthorized or future causes cannot become scores and final authorization rollback preserves clock',()=>{const db=openRecallStore();try{assert.throws(()=>db.recordCause(cause()));assert.throws(()=>db.recordCause({...cause(),tick:1},{check(){}}),/tick/);assert.throws(()=>db.recordCause({...cause(),independentlyAuthenticated:false},{check(){}}));let n=0;assert.throws(()=>db.advance({campaignId:'c',id:'time',expectedTick:0,tick:6},{check(){if(++n===2)throw new Error('revoked');}}),/revoked/);assert.equal(db.readClock('c'),0);assert.deepEqual(db.readCauses('c'),[]);}finally{db.close();}});
test('composed root ranks a durable native lead above ID order without promoting testimony',async t=>{let packet;const f=await nativeCostFixture(t,{provider:{generate:async input=>{packet=input.context;return {text:'The clerk waits.'};}}});for(const id of [...Array.from({length:64},(_,i)=>'a'+String(i).padStart(2,'0')),'z'])f.root.knowledgeStore.append({campaignId:'c',id,expectedRevision:null,evidenceRef:'e:'+id,metadata:{status:'active',kind:'testimony',scope:'campaign',sourceRefs:[],recipientIds:[],knownBy:[],visibility:'public',disclosure:'public'},body:'Rumor '+id});f.root.recallStore.recordCause(cause(),{check(){}});f.restart();await f.root.turns.respond({guildId:'c',channelId:'private',sceneId:'s',messageId:'attempt',userId:'u',actorId:'pc',mode:'private',ownerUserId:'u'});assert.equal(packet.records.length,64);assert.equal(packet.records[0].ref,'z');assert.equal(packet.records[0].kind,'testimony');assert.equal(f.sent.length,0);assert.equal(f.root.recallStore.readCauses('c').length,1);});

test('a cause backed only by another recipient private source cannot influence audience ranking or leak its body',async t=>{let packet;const f=await nativeCostFixture(t,{provider:{generate:async input=>{packet=input.context;return {text:'The clerk waits.'};}}});for(const id of ['a00','z','secret'])f.root.knowledgeStore.append({campaignId:'c',id,expectedRevision:null,evidenceRef:'e:'+id,metadata:{status:'active',kind:'testimony',scope:'campaign',sourceRefs:[],knownBy:[],recipientIds:id==='secret'?['v']:[],visibility:id==='secret'?'recipients':'public',disclosure:id==='secret'?'observed':'public'},body:id==='secret'?'private-cause-canary':'Rumor '+id});f.root.recallStore.recordCause({...cause(),targetRefs:['a00'],sourceRefs:['secret']},{check(){}});await f.root.turns.respond({guildId:'c',channelId:'private',sceneId:'s',messageId:'attempt',userId:'u',actorId:'pc',mode:'private',ownerUserId:'u'});assert.deepEqual(packet.records.map(r=>r.ref),['z','a00']);assert.equal(JSON.stringify(packet).includes('private-cause-canary'),false);});


test('P1-03-E actual scene closure is a fictional cycle, not scene creation, attendance or replay',async t=>{
 const f=await nativeCostFixture(t,{initialCost:false,provider:{generate:async()=>({text:"The clerk waits."})}});
 const store=()=>f.root.sceneStore,clock=()=>f.root.recallStore.readClock('c');
 const edit=(ref,patch={})=>{
  const {revision,authorityRevision,participantRevisions,...data}=store().readers.readScene('c','s');
  const input={campaignId:'c',principal:'native',sourceRef:ref,records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,...patch}}]};
  store().commitSnapshot(input,{check(){}});return input;
 };
 assert.equal(clock(),0);
 edit('absence',{participants:[{actorId:'pc',userId:'u',presence:'absent'}]});assert.equal(clock(),0);
 const closed=edit('scene-complete',{status:'closed'});assert.equal(clock(),1);
 assert.equal(store().readCompletedSceneCycles('c').length,1);
 store().commitSnapshot(closed,{check(){}});assert.equal(clock(),1);
 f.restart();assert.equal(clock(),1);
 edit('reopened',{status:'active'});assert.equal(clock(),1);
 edit('new-completion',{status:'closed'});assert.equal(clock(),2);
 assert.equal(store().readCompletedSceneCycles('c').length,2);assert.equal(f.root.recallStore.readClock('foreign'),0);
 store().commitSnapshot({campaignId:'c',principal:'native',sourceRef:'initial-closed',records:[{kind:'scene',expectedRevision:null,data:{id:'archived',campaignId:'c',sessionId:'sess',status:'closed',participants:[]}}]},{check(){}});
 assert.equal(clock(),2);assert.deepEqual(f.errors,[]);
});
