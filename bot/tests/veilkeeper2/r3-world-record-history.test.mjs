import test from 'node:test';import assert from 'node:assert/strict';import {join} from 'node:path';import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';import {openSourceRegistry} from '../../src/v2/source-registry.js';import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';import {createWorldKnowledgeAuthority} from '../../src/v2/world-knowledge.js';
test('ordinary world identity survives source revocation as history while only a fresh GM source can read or author',async t=>{
 const f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate(){throw new Error('No inference in historical provenance test');}}}),registry=openSourceRegistry(join(f.directory,'sources.sqlite'));
 try{
  const authority=createGmSourceAuthority({...f.root.sceneStore.readers,sourceRegistry:registry}),world=createWorldKnowledgeAuthority({store:f.root.knowledgeStore,sourceAuthority:authority,readScope:s=>({campaignId:'c',sceneId:'s',revision:'native-scope-1',complete:true,entities:[{...f.root.sceneStore.readers.readActor('c','pc'),type:'pc',name:'Mira'},{id:'s',type:'location',name:'Night station',status:'active'}]})}),source=authority.authenticate(authority.issueWorldFrame({campaignId:'c',sceneId:'s'})),input={source_ref:source.id,kind:'identity',subject_ref:'npc:nessa',claim:'Nessa keeps a night counter.',record:{key:'vendor',attributes:{type:'npc',name:'Nessa',parent_ref:'s'}}},result=world.propose(source,input),row=f.root.knowledgeStore.metadata('c',result.knowledge_ref);
  for(const status of ['closed','active']){
   const {revision,authorityRevision,participantRevisions,...data}=f.root.sceneStore.readers.readScene('c','s');f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-session',sourceRef:'history-'+status,records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,status}}]},{check(){}});
   assert.equal(authority.revalidate(source),false);assert.equal(world.validate(row),true);assert.throws(()=>world.propose(source,input),/Independent private world author/);assert.throws(()=>world.inspect(source,result.knowledge_ref),/Independent private world author/);
  }
  const current=authority.authenticate(authority.issueWorldFrame({campaignId:'c',sceneId:'s'}));assert.notEqual(current.id,source.id);assert.equal(world.inspect(current,result.knowledge_ref).text,input.claim);assert.equal(f.root.knowledgeStore.history('c',result.knowledge_ref).length,1);assert.deepEqual(f.root.knowledgeStore.candidateRefs('c','s'),[]);assert.equal(f.sent.length,0);assert.equal(f.root.actionStore.readHope('c','pc').hope,3);
 }finally{registry.close();}
});

test('registered independent identities permit description correction without rewriting actor control or history',async t=>{
 const f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate(){throw new Error('No inference');}}}),registry=openSourceRegistry(join(f.directory,'sources.sqlite'));
 try{
  const authority=createGmSourceAuthority({...f.root.sceneStore.readers,sourceRegistry:registry});
  const world=createWorldKnowledgeAuthority({store:f.root.knowledgeStore,sourceAuthority:authority,readScope:()=>({campaignId:'c',sceneId:'s',revision:'scope',complete:true,entities:[{id:'s',type:'location',name:'Night station',status:'active'},...f.root.sceneStore.worldIdentityRows('c').filter(r=>r.kind==='actor').map(({data:a})=>({...a,type:a.kind,name:a.name??'Mira'}))]})});
  const fresh=()=>authority.authenticate(authority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
  let source=fresh();
  const input={source_ref:source.id,kind:'identity',subject_ref:'npc:nessa',claim:'Nessa keeps a night counter.',record:{key:'vendor',attributes:{type:'npc',name:'Nessa',parent_ref:'s'}}};
  const first=world.propose(source,input);world.registerSceneNpcs(source,f.root.sceneStore);
  source=fresh();
  const actor=f.root.sceneStore.readers.readActor('c','npc:nessa');
  const update={...input,source_ref:source.id,claim:'Nessa keeps a tea counter at night.',record:{...input.record,expected_revision:first.revision}};
  const second=world.propose(source,update);
  assert.equal(second.revision,'2');assert.equal(world.inspect(source,first.knowledge_ref).text,update.claim);
  assert.deepEqual(f.root.sceneStore.readers.readActor('c','npc:nessa'),actor);
  assert.equal(f.root.knowledgeStore.history('c',first.knowledge_ref).length,2);
  const changed={...update,record:{...update.record,expected_revision:'2'}};
  assert.throws(()=>world.propose(source,{...changed,record:{...changed.record,attributes:{...changed.record.attributes,name:'Mira'}}}),/protected collision/);
  assert.throws(()=>world.propose(source,{...changed,record:{...changed.record,status:'retracted'}}),/protected collision/);
  assert.deepEqual(world.registerSceneNpcs(source,f.root.sceneStore),[]);
  const {revision,controlRevision,...data}=actor;
  f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'close-identity',records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,status:'closed'}}]},{check(){}});
  source=fresh();const third=world.propose(source,{...changed,source_ref:source.id,record:{...changed.record,status:'retracted'}});
  assert.equal(third.status,'retracted');assert.equal(f.root.knowledgeStore.history('c',first.knowledge_ref).length,3);
  assert.equal(f.root.sceneStore.readers.readActor('c','npc:nessa').status,'closed');
  assert.deepEqual(world.registerSceneNpcs(source,f.root.sceneStore),[]);
 }finally{registry.close();}
});

test('native identity aliases reserve normalized alternate names and survive descriptive corrections',async t=>{
 const f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',provider:{generate(){throw new Error('No inference');}}}),registry=openSourceRegistry(join(f.directory,'sources.sqlite'));
 try{
  const authority=createGmSourceAuthority({...f.root.sceneStore.readers,sourceRegistry:registry});
  const world=createWorldKnowledgeAuthority({store:f.root.knowledgeStore,sourceAuthority:authority,readScope:()=>({campaignId:'c',sceneId:'s',revision:'scope',complete:true,entities:[{id:'s',type:'location',name:'Night station',status:'active'},...f.root.sceneStore.worldIdentityRows('c').filter(r=>r.kind==='actor').map(({data:a})=>({...a,type:a.kind,name:a.name??'Mira',...(a.id==='pc'?{aliases:['Silver Lantern']}: {})}))]})});
  const fresh=()=>authority.authenticate(authority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
  let source=fresh();
  const input={source_ref:source.id,kind:'identity',subject_ref:'npc:nessa',claim:'Nessa keeps a counter.',record:{key:'vendor',attributes:{type:'npc',name:'Nessa',parent_ref:'s',aliases:['Night Vendor']}}};
  const first=world.propose(source,input);world.registerSceneNpcs(source,f.root.sceneStore);source=fresh();
  const actor=f.root.sceneStore.readers.readActor('c','npc:nessa');
  const duplicate={...input,source_ref:source.id,subject_ref:'npc:duplicate',record:{key:'duplicate',attributes:{type:'npc',name:'Night-Vendor',parent_ref:'s'}}};
  assert.throws(()=>world.propose(source,duplicate),/protected collision/);
  const update={...input,source_ref:source.id,claim:'Nessa keeps a tea counter.',record:{...input.record,expected_revision:first.revision,attributes:{type:'npc',name:'Nessa',parent_ref:'s'}}};
  assert.throws(()=>world.propose(source,{...update,record:{...update.record,attributes:{...update.record.attributes,aliases:['Silver-Lantern']}}}),/protected collision/);
  const second=world.propose(source,update);
  assert.equal(second.revision,'2');assert.deepEqual(f.root.knowledgeStore.metadata('c',first.knowledge_ref).attributes.aliases,['Night Vendor']);assert.deepEqual(f.root.sceneStore.readers.readActor('c','npc:nessa'),actor);
  assert.deepEqual(f.root.knowledgeStore.candidateRefs('c','s'),[]);
 }finally{registry.close();}
});
