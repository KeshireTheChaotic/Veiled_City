import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
function edit(f,kind,id,patch,source){
 const read=kind==='actor'?'readActor':'readScene',before=f.root.sceneStore.readers[read]('c',id),{revision,controlRevision,authorityRevision,participantRevisions,...data}=before;
 return f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-test',sourceRef:source,records:[{kind,expectedRevision:Number(revision),data:{...data,...patch}}]},{check(){}});
}
function prepare(f){
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-test',sourceRef:'clerk-created',records:[{kind:'actor',expectedRevision:null,data:{id:'clerk',name:'Clerk',campaignId:'c',sceneId:'s',status:'active',kind:'npc',controllerUserId:null}}]},{check(){}});
 f.root.knowledgeStore.append({campaignId:'c',id:'clerk-goal',expectedRevision:null,evidenceRef:'clerk-goal',metadata:{status:'active',kind:'goal',scope:'campaign',visibility:'gm',disclosure:'private',recipientIds:[],knownBy:['clerk'],sourceRefs:[]},body:'The clerk wants to keep the station open.'});
}
test('actual root Director uses durable independent GM scope while protecting every human actor',async t=>{
 const packets=[],f=await nativeCostFixture(t,{provider:{generate:async p=>{packets.push(p);return {text:'The clerk considers asking for help, leaving any answer open.'};}}});prepare(f);
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-test',sourceRef:'proxy-created',records:[{kind:'actor',expectedRevision:null,data:{id:'proxy',name:'Proxy',campaignId:'c',sceneId:'s',status:'active',kind:'npc',ownerUserId:'v',controllerUserId:'v',controlRole:'proxy',proxyAuthorized:true,delegationRef:'delegation'}}]},{check(){}});
 edit(f,'scene','s',{participants:[{userId:'u',actorId:'pc',presence:'present'},{userId:'v',actorId:'proxy',presence:'present'}]},'proxy-attendance');
 const before=f.root.sceneStore.readers.readActor('c','pc'),r=await f.root.director.considerScene('c','s',{maxPlans:4});
 assert.equal(r.attempts,1);assert.equal(packets.length,1);const p=packets[0];assert.equal(p.context.visibility,'npc_private');assert.equal(p.context.actor_ref,'clerk');assert.deepEqual(p.context.human_controlled_actor_refs,['pc','proxy']);assert.equal(p.context.utterance,'');assert.equal(p.tools,undefined);assert.match(p.context.source_ref,/^gm-source:/);assert.equal(JSON.stringify(p.context).includes('cost-hook-canary'),false);
 const registry=openSourceRegistry(join(f.directory,'sources.sqlite'));let source;try{source=registry.get(p.context.source_ref);}finally{registry.close();}assert.equal(source.purpose,'gm_private_adjudication');assert.deepEqual(source.control.actorIds,['clerk']);assert.equal(source.control.role,'ai_gm');
 const refs=f.root.knowledgeStore.npcPlanRefs('c','s','clerk');assert.equal(refs.length,1);const plan=f.root.knowledgeStore.metadata('c',refs[0]);assert.equal(plan.decisionSourceRef,p.context.source_ref);assert.equal(plan.executionAuthority,false);assert.equal(plan.publicationAuthority,false);assert.equal(plan.knowledgeAuthority,false);assert.deepEqual(f.root.sceneStore.readers.readActor('c','pc'),before);assert.equal(f.sent.length,0);assert.equal(f.root.actionStore.readHope('c','pc').hope,3);
 f.restart();assert.equal((await f.root.director.considerScene('c','s')).attempts,0);assert.equal(packets.length,1);
});
test('human attendance contradicting an unreserved NPC prevents independent planning',async t=>{
 let calls=0;const f=await nativeCostFixture(t,{provider:{generate:async()=>{calls++;return {text:'Wait.'};}}});prepare(f);
 edit(f,'scene','s',{participants:[{userId:'u',actorId:'pc',presence:'present'},{userId:'v',actorId:'clerk',presence:'present'}]},'contradictory-proxy');
 assert.equal((await f.root.director.considerScene('c','s')).attempts,0);assert.equal(calls,0);assert.deepEqual(f.root.knowledgeStore.npcPlanRefs('c','s','clerk'),[]);assert.equal(f.sent.length,0);
});
test('proxy acquisition during actual root inference revokes retention and release does not retry the opening',async t=>{
 let calls=0,f;f=await nativeCostFixture(t,{provider:{generate:async()=>{calls++;edit(f,'actor','clerk',{controllerUserId:'v',controlRole:'proxy',proxyAuthorized:true,delegationRef:'new-proxy'},'proxy-acquired');return {text:'The clerk considers asking for help.'};}}});prepare(f);
 const result=await f.root.director.considerScene('c','s');assert.equal(result.results[0].status,'private_planning_held');assert.equal(calls,1);assert.deepEqual(f.root.knowledgeStore.npcPlanRefs('c','s','clerk'),[]);
 edit(f,'actor','clerk',{controllerUserId:null,controlRole:null,proxyAuthorized:false,delegationRef:null},'proxy-released');assert.equal((await f.root.director.considerScene('c','s')).attempts,0);assert.equal(calls,1);assert.equal(f.sent.length,0);
});
test('attendance change during inference revokes the frame without adding a scene opportunity',async t=>{
 let calls=0,f;f=await nativeCostFixture(t,{provider:{generate:async()=>{calls++;edit(f,'scene','s',{participants:[{userId:'u',actorId:'pc',presence:'absent'}]},'attendance-changed');return {text:'The clerk may wait.'};}}});prepare(f);
 assert.equal((await f.root.director.considerScene('c','s')).results[0].status,'private_planning_held');assert.equal((await f.root.director.considerScene('c','s')).attempts,0);assert.equal(calls,1);assert.deepEqual(f.root.knowledgeStore.npcPlanRefs('c','s','clerk'),[]);assert.equal(f.root.recallStore.readClock('c'),0);assert.equal(f.sent.length,0);
});
