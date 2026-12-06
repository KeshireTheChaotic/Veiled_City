import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openNativeCampaignRepository} from '../../src/v2/native-campaign-repository.js';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openKnowledgeStore} from '../../src/v2/knowledge-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';
import {createWorldIdentityScope} from '../../src/v2/world-identity-scope.js';
import {createWorldKnowledgeAuthority} from '../../src/v2/world-knowledge.js';
import {createWorldAuthoring} from '../../src/v2/world-authoring.js';
import {TOOL_NAMES} from '../../src/v2/kernel.js';
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'nc5-authored-introduction-'));let repo,sceneStore,store,sourceRegistry,authority,readScope,world;
 function open(){
  repo=openNativeCampaignRepository(join(dir,'campaign.sqlite'),{campaignId:'c'});
  sceneStore=openSceneStore(join(dir,'scene.sqlite'));store=openKnowledgeStore(join(dir,'knowledge.sqlite'));sourceRegistry=openSourceRegistry(join(dir,'sources.sqlite'));
  authority=createGmSourceAuthority({...sceneStore.readers,sourceRegistry});readScope=createWorldIdentityScope({sceneStore,repository:repo});
  world=createWorldKnowledgeAuthority({store,sourceAuthority:authority,readScope});
 }
 function close(){sourceRegistry.close();store.close();sceneStore.close();repo.close();}
 open();t.after(()=>{close();rmSync(dir,{recursive:true,force:true});});
 repo.initializeCampaign({campaignId:'c',gmRoleId:'gm',veilExposure:0},{check(){}});
 sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'opening',records:[{kind:'session',expectedRevision:null,data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',expectedRevision:null,data:{id:'s',campaignId:'c',sessionId:'session',status:'active',participants:[]}}]},{check(){}});
 const entry=kind=>repo.readWorldIdentityReservations('c').filter(r=>r.kind===kind).map(r=>repo.readAuthoredIdentity('c',r.key)).find(e=>!readScope.authoredCollision({campaign:'c'},e));
 const source=()=>authority.authenticate(authority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const request=(s,e)=>({source_ref:s.id,kind:'identity',subject_ref:e.ref,claim:e.description,record:{key:e.ref,attributes:{type:e.type,name:e.name,parent_ref:'s',authored_ref:e.ref}}});
 return {get repo(){return repo;},get sceneStore(){return sceneStore;},get store(){return store;},get sourceRegistry(){return sourceRegistry;},get world(){return world;},get readScope(){return readScope;},get authority(){return authority;},source,entry,request,restart(){close();open();}};
}
test('private world author introduces existing authored identities through the existing four-tool path, with no disclosure or mechanical access',async t=>{
 const f=fixture(t),npc=f.entry('npc'),place=f.entry('location'),packets=[],errors=[];
 assert.ok(npc&&place);
 const author=createWorldAuthoring({sceneStore:f.sceneStore,sourceRegistry:f.sourceRegistry,store:f.store,readScope:f.readScope,registerNpcs:true,onError:e=>errors.push(e.message),provider:{async generate(p){
  packets.push(p);assert.equal(p.context.visibility,'gm_private');assert.deepEqual(p.tools.map(x=>x.name),TOOL_NAMES);
  if(packets.length===1)return {toolCalls:[{id:'npc',name:'context_read',arguments:{topic:'knowledge',focus:'world:authored:'+npc.ref}},{id:'location',name:'context_read',arguments:{topic:'knowledge',focus:'world:authored:'+place.ref}}]};
  if(packets.length===2){
   const views=p.history[0].toolResults.map(v=>v.result);
   for(const [i,e] of [npc,place].entries()){
    assert.equal(views[i].description,e.description);assert.equal(views[i].name,e.name);assert.equal(views[i].visibility,'gm_private');assert.equal(views[i].publication_authority,false);
    for(const field of ['secret','want','knows','does_not','leverage'])assert.equal(Object.hasOwn(views[i],field),false);
   }
   const s={id:p.context.source_ref};
   return {toolCalls:views.map((v,i)=>({id:'introduce-'+i,name:'knowledge_propose',arguments:f.request(s,v)}))};
  }
  assert.ok(p.history[1].toolResults.every(v=>v.result.status==='established'),JSON.stringify(p.history[1].toolResults));return {text:'Two independent authored identities are now part of the current fictional setting.'};
 }}});
 let result;try{result=await author.considerScene('c','s');}finally{author.close();}
 assert.equal(result.status,'considered_private_world',errors.join('|'));assert.equal(result.registration?.registered,1,errors.join('|'));assert.equal(packets.length,3);
 const check=()=>{
  const rows=f.store.worldRecordRefs('c').map(ref=>f.store.metadata('c',ref));assert.equal(rows.length,2);
  for(const e of [npc,place]){
   const row=rows.find(v=>v.subjectRef===e.ref);assert.equal(row.attributes.authored_source.entry_hash,e.entryHash);assert.equal(row.attributes.authored_source.source_hash,e.sourceHash);assert.equal(row.visibility,'gm');assert.equal(row.mechanicalAuthority,false);assert.equal(row.canonAuthority,false);assert.equal(row.publicationAuthority,false);assert.equal(f.world.validate(row),true);assert.deepEqual(row.knownBy,[]);assert.equal(f.world.knownOrigin(row,npc.ref),false);
   assert.equal(f.store.readText('c',row.id,row.revision).text,e.description);
   const matching=f.world.snapshot(f.source()).entities.filter(v=>v.id===e.ref);assert.equal(matching.length,1);assert.equal(matching[0].type,e.type);assert.equal(matching[0].status,'active');
  }
  const actor=f.sceneStore.readers.readActor('c',npc.ref);assert.equal(actor.kind,'npc');assert.equal(actor.controllerUserId,null);assert.equal(actor.name,npc.name);assert.equal(actor.sceneId,'s');
  assert.equal(f.sceneStore.readers.readScene('c',place.ref),null);assert.deepEqual(f.sceneStore.sceneNpcRefs('c','s'),[npc.ref]);assert.deepEqual(f.store.candidateRefs('c','s'),[]);assert.deepEqual(f.store.npcKnownRefs('c','s',npc.ref),[]);
  return rows;
 };
 const rows=check();assert.deepEqual(f.world.registerSceneNpcs(f.source(),f.sceneStore),[]);
 f.restart();assert.deepEqual(check(),rows);assert.deepEqual(f.world.registerSceneNpcs(f.source(),f.sceneStore),[]);
 assert.throws(()=>f.world.propose(f.source(),f.request(f.source(),npc)),/Fresh exact authored identity|Closed ordinary world record/);
});
test('forged or conflicting authored introductions cannot bypass ordinary identity reservations or native source scope',t=>{
 const f=fixture(t),e=f.entry('npc'),source=f.source(),req=f.request(source,e),clone=()=>structuredClone(req);
 for(const modify of [r=>r.claim='Replacement description',r=>r.record.attributes.name='Unrelated name',r=>r.record.attributes.type='location',r=>r.record.attributes.parent_ref='elsewhere',r=>r.subject_ref='new:clone',r=>r.record.key='different',r=>r.record.attributes.aliases=['Invented alias'],r=>r.record.attributes.authored_source={entry_hash:'forged'},r=>r.record.expected_revision='1']){
  const r=clone();modify(r);assert.throws(()=>f.world.propose(source,r),/authored|ordinary world record/i);
 }
 assert.throws(()=>f.world.inspect(source,'world:authored:nonexistent'),/Exact authored/);assert.throws(()=>f.repo.readAuthoredIdentity('foreign',e.ref),/scope/);
 assert.throws(()=>f.world.inspect({...source,principal:'player'},'world:authored:'+e.ref),/Independent private world author/);
 const ordinary=clone();delete ordinary.record.attributes.authored_ref;ordinary.subject_ref='new:clone';ordinary.record.key='new:clone';
 assert.throws(()=>f.world.propose(source,ordinary),/protected collision/);
 // An existing live actor already using the authored name must not be
 // overwritten or collapsed into a protected source reservation.
 f.sceneStore.commitSnapshot({campaignId:'c',principal:'fixture',sourceRef:'existing-actor',records:[{kind:'actor',expectedRevision:null,data:{id:'existing',name:e.name,campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}]},{check(){}});
 const fresh=f.source();assert.throws(()=>f.world.propose(fresh,f.request(fresh,e)),/nonconflicting identity/);
 assert.deepEqual(f.store.worldRecordRefs('c'),[]);assert.equal(f.sceneStore.readers.readActor('c',e.ref),null);assert.deepEqual(f.sceneStore.sceneNpcRefs('c','s'),['existing']);
});

test('authored source drift denies commit and registration until exact source ancestry is available',t=>{
 const f=fixture(t),entry=f.entry('npc'),source=f.source(),req=f.request(source,entry),original=f.readScope;
 let reads=0;
 const drift=Object.assign(s=>original(s),original,{authoredIdentity(s,ref){const e=original.authoredIdentity(s,ref);return ++reads===1?e:{...e,sourceHash:'0'.repeat(64)};}});
 const world=scope=>createWorldKnowledgeAuthority({store:f.store,sourceAuthority:f.authority,readScope:scope});
 assert.throws(()=>world(drift).propose(source,req),/World source, identity reservations or actor control changed/);
 assert.deepEqual(f.store.worldRecordRefs('c'),[]);assert.deepEqual(f.sceneStore.sceneNpcRefs('c','s'),[]);
 const valid=f.world.propose(source,req),row=f.store.metadata('c',valid.knowledge_ref);
 assert.equal(f.world.validate(row),true);assert.equal(world(drift).validate(row),false);
 assert.throws(()=>world(drift).registerSceneNpcs(source,f.sceneStore),/World history ancestry requires reconciliation/);
 assert.equal(f.sceneStore.readers.readActor('c',entry.ref),null);
 assert.equal(f.world.registerSceneNpcs(f.source(),f.sceneStore).length,1);
 assert.deepEqual(f.world.registerSceneNpcs(f.source(),f.sceneStore),[]);
});
test('a separate structured private reservation cannot be absorbed into an authored identity or a late registration',t=>{
 const f=fixture(t),entry=f.entry('npc'),source=f.source(),req=f.request(source,entry);
 let reserved=true;
 const scope=createWorldIdentityScope({sceneStore:f.sceneStore,repository:f.repo,privateHookStore:{worldIdentityReservations:()=>reserved?[{kind:'private-reservation',key:'private:independent',name:entry.name}]:[],hasProtectedWorldName:()=>false}});
 const world=createWorldKnowledgeAuthority({store:f.store,sourceAuthority:f.authority,readScope:scope});
 assert.equal(scope.authoredCollision(source,entry),true);assert.throws(()=>world.propose(source,req),/nonconflicting identity/);
 reserved=false;const accepted=world.propose(source,req);assert.equal(accepted.status,'established');
 reserved=true;assert.throws(()=>world.registerSceneNpcs(source,f.sceneStore),/conflicts with current identity reservation/);
 assert.equal(f.sceneStore.readers.readActor('c',entry.ref),null);
 reserved=false;assert.equal(world.registerSceneNpcs(f.source(),f.sceneStore).length,1);
});
