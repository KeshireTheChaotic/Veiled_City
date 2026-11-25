import test from 'node:test';import assert from 'node:assert/strict';import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
function prepare(f,ids=['clerk']){for(const id of ids){f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'npc:'+id,records:[{kind:'actor',expectedRevision:null,data:{id,name:id,campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}]},{check(){}});f.root.knowledgeStore.append({campaignId:'c',id:'mind:'+id,expectedRevision:null,evidenceRef:'mind:'+id,metadata:{status:'active',kind:'goal',scope:'campaign',visibility:'gm',disclosure:'private',recipientIds:[],knownBy:[id],sourceRefs:[]},body:id+' wants to protect the depot and may choose to wait.'});}}
function change(f,kind,id,patch,source){const before=f.root.sceneStore.readers[kind==='scene'?'readScene':'readMessage']('c',id),{revision,authorityRevision,participantRevisions,...data}=before;return f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:source,records:[{kind,expectedRevision:Number(revision),data:{...data,...patch}}]},{check(){}});}
test('opt-in root Director plans on an actual reopening with no present players or valid player message, once across restart',async t=>{
 const packets=[],f=await nativeCostFixture(t,{directorEnabled:true,provider:{generate:async input=>{packets.push(input);return {text:'The clerk considers waiting. No one is required to answer.'};}}});prepare(f);change(f,'message','attempt',{deleted:true},'delete-player-source');change(f,'scene','s',{status:'closed',participants:[]},'close');change(f,'scene','s',{status:'active',participants:[]},'reopen');await f.root.drain();assert.equal(packets.length,1);assert.equal(packets[0].context.visibility,'npc_private');assert.equal(packets[0].context.utterance,'');assert.deepEqual(packets[0].context.human_controlled_actor_refs,[]);assert.equal(packets[0].tools,undefined);assert.equal(f.root.knowledgeStore.npcPlanRefs('c','s','clerk').length,1);assert.equal(f.root.actionStore.readHope('c','pc').hope,3);assert.equal(f.root.recallStore.readClock('c'),0);assert.equal(f.sent.length,0);
 f.restart();const replay=await f.root.director.considerScene('c','s');assert.equal(replay.attempts,0);assert.equal(packets.length,1);
});
test('private attention favors less-considered NPCs without imposing player initiative',async t=>{
 const packets=[],f=await nativeCostFixture(t,{provider:{generate:async input=>{packets.push(input);return {text:'A private intention to wait.'};}}});prepare(f,['a','b']);await f.root.director.considerScene('c','s');assert.equal(packets[0].context.actor_ref,'a');change(f,'scene','s',{status:'closed'},'close');change(f,'scene','s',{status:'active'},'reopen');await f.root.director.considerScene('c','s');assert.equal(packets[1].context.actor_ref,'b');assert.equal(f.root.knowledgeStore.npcOpportunityCount('c','a'),1);assert.equal(f.root.knowledgeStore.npcOpportunityCount('c','b'),1);assert.equal(f.sent.length,0);
});
test('failed private inference is not blindly retried on a repeated opportunity or cold restart',async t=>{
 let calls=0;const f=await nativeCostFixture(t,{provider:{generate:async()=>{calls++;throw new Error('offline');}}});prepare(f);const first=await f.root.director.considerScene('c','s');assert.equal(first.results[0].status,'private_planning_held');await f.root.director.considerScene('c','s');f.restart();await f.root.director.considerScene('c','s');assert.equal(calls,1);assert.deepEqual(f.root.knowledgeStore.npcPlanRefs('c','s','clerk'),[]);
});
test('attendance metadata and wall time do not become new scene-opening opportunities',async t=>{
 let calls=0;const f=await nativeCostFixture(t,{directorEnabled:true,provider:{generate:async()=>{calls++;return {text:'Waiting is reasonable.'};}}});prepare(f);await f.root.director.considerScene('c','s');change(f,'scene','s',{participants:[{userId:'u',actorId:'pc',presence:'absent'}]},'attendance');await f.root.drain();await f.root.director.considerScene('c','s');assert.equal(calls,1);assert.equal(f.root.recallStore.readClock('c'),0);
});
test('human proxy reservations and closed scenes cannot drive private independent decisions',async t=>{
 let calls=0;const f=await nativeCostFixture(t,{provider:{generate:async()=>{calls++;return {text:'Wait.'};}}});prepare(f);const a=f.root.sceneStore.readers.readActor('c','clerk'),{revision,controlRevision,...data}=a;f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'proxy',records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,controlRole:'proxy',delegationRef:'human',proxyAuthorized:false}}]},{check(){}});assert.equal((await f.root.director.considerScene('c','s')).attempts,0);change(f,'scene','s',{status:'closed'},'close');await assert.rejects(f.root.director.considerScene('c','s'),/opening/);assert.equal(calls,0);
});
test('an optional Director failure cannot roll back committed scene setup or manufacture a public reply',async t=>{
 const f=await nativeCostFixture(t,{directorEnabled:true,provider:{generate:async()=>{throw new Error('offline optional planner');}}});prepare(f);change(f,'scene','s',{status:'closed'},'close');const receipt=change(f,'scene','s',{status:'active'},'reopen');await f.root.drain();assert.equal(receipt.status,'recorded');assert.equal(f.root.sceneStore.readers.readScene('c','s').status,'active');assert.equal(f.sent.length,0);assert.equal(f.replies.length,0);assert.deepEqual(f.root.knowledgeStore.npcPlanRefs('c','s','clerk'),[]);assert.equal((await f.root.director.considerScene('c','s')).attempts,0);
});

test('autonomous private NPC planning respects the configured inference deadline without retry',async t=>{
 let calls=0;
 const f=await nativeCostFixture(t,{inferenceDeadlineMs:20,provider:{generate:async p=>{
  calls++;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>resolve({text:'Too late.'}),200);
   p.signal.addEventListener('abort',()=>{clearTimeout(timer);reject(p.signal.reason);},{once:true});
  });
 }}});
 prepare(f);
 const first=await f.root.director.considerScene('c','s');assert.equal(first.results[0].status,'private_planning_held');assert.equal(calls,1);assert.deepEqual(f.root.knowledgeStore.npcPlanRefs('c','s','clerk'),[]);assert.equal(f.sent.length,0);
 f.restart();await f.root.director.considerScene('c','s');assert.equal(calls,1);
});
