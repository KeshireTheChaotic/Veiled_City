import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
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
 return {dir,get repo(){return repo;},get sceneStore(){return sceneStore;},get store(){return store;},get sourceRegistry(){return sourceRegistry;},get world(){return world;},get readScope(){return readScope;},get authority(){return authority;},source,entry,request,restart(){close();open();}};
}
test('NC6 authored NPC registration transaction fault preserves private identity and permits exact fresh retry',t=>{
 const f=fixture(t),entry=f.entry('npc'),source=f.source(),result=f.world.propose(source,f.request(source,entry)),row=f.store.metadata('c',result.knowledge_ref);
 const sql=statement=>{const db=new DatabaseSync(join(f.dir,'scene.sqlite'));try{db.exec(statement);}finally{db.close();}};
 const counts=()=>{const db=new DatabaseSync(join(f.dir,'scene.sqlite'),{readOnly:true});try{return {history:db.prepare("SELECT count(*) AS n FROM vk2_scene_history WHERE campaign='c' AND kind='actor' AND id=?").get(entry.ref).n,heads:db.prepare("SELECT count(*) AS n FROM vk2_scene_heads WHERE campaign='c' AND kind='actor' AND id=?").get(entry.ref).n,receipts:db.prepare("SELECT count(*) AS n FROM vk2_scene_receipts WHERE campaign='c' AND source LIKE 'world-npc-registration:%'").get().n};}finally{db.close();}};
 const privateIdentity=()=>{assert.deepEqual(f.store.worldRecordRefs('c'),[row.id]);assert.deepEqual(f.store.metadata('c',row.id),row);assert.equal(f.world.validate(row),true);assert.deepEqual(row.knownBy,[]);assert.deepEqual(row.recipientIds,[]);assert.equal(row.publicationAuthority,false);assert.equal(row.mechanicalAuthority,false);assert.deepEqual(f.store.candidateRefs('c','s'),[]);assert.deepEqual(f.store.npcKnownRefs('c','s',entry.ref),[]);};
 sql("CREATE TRIGGER nc6_authored_registration_fault BEFORE INSERT ON vk2_scene_receipts WHEN NEW.source LIKE 'world-npc-registration:%' BEGIN SELECT CASE WHEN (SELECT count(*) FROM vk2_scene_history WHERE campaign='c' AND kind='actor')<>1 THEN RAISE(ABORT,'NC6 missing actor write') END; SELECT RAISE(ABORT,'NC6 registration receipt fault'); END");
 assert.throws(()=>f.world.registerSceneNpcs(source,f.sceneStore),/NC6 registration receipt fault/);privateIdentity();assert.deepEqual(counts(),{history:0,heads:0,receipts:0});assert.equal(f.sceneStore.readers.readActor('c',entry.ref),null);
 sql('DROP TRIGGER nc6_authored_registration_fault');
 f.restart();privateIdentity();assert.deepEqual(counts(),{history:0,heads:0,receipts:0});
 const fresh=f.source();assert.equal(f.world.registerSceneNpcs(fresh,f.sceneStore).length,1);privateIdentity();assert.deepEqual(counts(),{history:1,heads:1,receipts:1});
 const actor=f.sceneStore.readers.readActor('c',entry.ref);assert.equal(actor.worldIdentityRef,row.id);assert.equal(actor.kind,'npc');assert.equal(actor.controllerUserId,null);
 f.restart();privateIdentity();assert.deepEqual(f.sceneStore.readers.readActor('c',entry.ref),actor);assert.deepEqual(f.world.registerSceneNpcs(f.source(),f.sceneStore),[]);assert.deepEqual(counts(),{history:1,heads:1,receipts:1});
 console.log('NC6_AUTHORED_REGISTRATION_RECOVERY',JSON.stringify({rollback:true,identityRevision:row.revision,registration:counts(),audienceRefs:0}));
});
