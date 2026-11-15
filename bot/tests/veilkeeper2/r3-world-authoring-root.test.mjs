import test from 'node:test';import assert from 'node:assert/strict';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
function scopeFor(f,source){const a=f.root.sceneStore.readers.readActor(source.campaign,'pc');return {campaignId:source.campaign,sceneId:source.scene,revision:'scope-1',complete:true,entities:[{...a,type:'pc',name:'Mira'},{id:source.scene,type:'location',name:'Night station',status:'active'},{id:'reserved',type:'protected',name:'The Archivist',status:'reserved'}]};}
function response(request){return {toolCalls:[{id:'vendor',name:'knowledge_propose',arguments:{source_ref:request.context.source_ref,kind:'identity',claim:'Nessa keeps a night counter.',subject_ref:'npc:nessa',record:{key:'night-vendor',attributes:{type:'npc',name:'Nessa',parent_ref:'s'}}}}]};}
test('actual root world pass persists private identity once across concurrent calls and restart',async t=>{
 let f;const packets=[];f=await nativeCostFixture(t,{initialCost:false,worldScopeReader:s=>scopeFor(f,s),provider:{generate:async request=>{packets.push(request);assert.equal(request.context.visibility,'gm_private');return packets.length===1?response(request):{text:'Nessa may offer shelter; no PC has accepted.'};}}});
 const [a,b]=await Promise.all([f.root.world.considerScene('c','s'),f.root.world.considerScene('c','s')]);assert.equal(a.status,'considered_private_world');assert.equal(b.status,'already_considered');assert.equal(packets.length,2);assert.equal(a.toolCalls,1);assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,1);assert.deepEqual(f.root.knowledgeStore.candidateRefs('c','s'),[]);assert.equal(f.sent.length,0);assert.equal(f.root.actionStore.readHope('c','pc').hope,3);
 f.restart();assert.equal((await f.root.world.considerScene('c','s')).status,'already_considered');assert.equal(packets.length,2);assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,1);
});
test('held private world generation preserves accepted knowledge and cold replay never repeats inference',async t=>{
 let f,calls=0;f=await nativeCostFixture(t,{initialCost:false,worldScopeReader:s=>scopeFor(f,s),provider:{generate:async request=>{if(++calls===1)return response(request);throw new Error('Provider lost');}}});
 assert.equal((await f.root.world.considerScene('c','s')).status,'private_authoring_held');assert.equal(calls,2);assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,1);assert.equal(f.sent.length,0);f.restart();assert.equal((await f.root.world.considerScene('c','s')).status,'already_considered');assert.equal(calls,2);assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,1);
});
test('incomplete native identity/canon scope prevents world inference without blocking ordinary conversation',async t=>{
 let f,calls=0;f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',worldScopeReader:s=>({...scopeFor(f,s),complete:false}),provider:{generate:async()=>{calls++;return {text:'Rain taps against the glass.'};}}});
 await assert.rejects(()=>f.root.world.considerScene('c','s'),/Complete native/);assert.equal(calls,0);
 const message={id:'greeting',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'Good evening.',webhookId:null,system:false},read=f.channel.messages.fetch;f.channel.messages.fetch=async o=>o.message===message.id?message:read(o);f.client.emit('messageCreate',message);await f.root.drain();assert.equal(calls,1);assert.equal(f.sent.length,1);assert.equal(f.sent[0].content,'Rain taps against the glass.');
});
test('a committed reopening can trigger autonomous private world authoring without a player prompt or wall timer',async t=>{
 let f,calls=0;f=await nativeCostFixture(t,{initialCost:false,worldScopeReader:s=>scopeFor(f,s),provider:{generate:async request=>{calls++;return calls===1?response(request):{text:'Nessa remains an ordinary private world identity.'};}}});f.rootOptions.directorEnabled=true;f.restart();
 for(const status of ['closed','active']){const {revision,authorityRevision,participantRevisions,...data}=f.root.sceneStore.readers.readScene('c','s');f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-session',sourceRef:'reopen-'+status,records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,status}}]},{check(){}});}
 await f.root.drain();assert.equal(calls,2);assert.equal(f.root.knowledgeStore.worldRecordRefs('c').length,1);assert.equal(f.sent.length,0);assert.equal(f.root.recallStore.readClock('c'),0);
});
