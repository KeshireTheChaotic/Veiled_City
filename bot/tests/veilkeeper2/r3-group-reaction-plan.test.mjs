import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
import {LANES,FLASH,FOAM,REGENT} from '../../src/v2/rules/group-feature-rules.js';
const catalog=createAdversaryCatalog(fileURLToPath(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url)));
function fixture(t,{feature=LANES,profileRef=feature.slice(0,feature.lastIndexOf(':')),secondRange='Far',secondAccess='available',fear=5}={}){
 const dir=mkdtempSync(join(tmpdir(),'vk2-reactions-')),file=join(dir,'rules.sqlite'),scenes=openSceneStore(join(dir,'scene.sqlite')),registry=openSourceRegistry(join(dir,'sources.sqlite'));
 let store=openActionStore(file,{rulesEnabled:true});
 t.after(()=>{store.close();registry.close();scenes.close();rmSync(dir,{recursive:true,force:true});});
 const participants=[{userId:'u',actorId:'p1',presence:'present'},{userId:'v',actorId:'p2',presence:'present'}];
 const actors=[{id:'npc',kind:'npc',controllerUserId:null},...participants.map(p=>({id:p.actorId,kind:'pc',ownerUserId:p.userId,controllerUserId:p.userId,controlRole:'owner'}))];
 scenes.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'setup',records:[{kind:'session',data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',data:{id:'s',campaignId:'c',sessionId:'session',status:'active',participants}},...actors.map(a=>({kind:'actor',data:{...a,campaignId:'c',sceneId:'s',status:'active'}}))].map(r=>({...r,expectedRevision:null}))},{check(){}});
 const gmSourceAuthority=createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),source=gmSourceAuthority.authenticate(gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']})),profile=catalog.findAdversary(profileRef);
 const base={...scenes.readers,catalog,gmSourceAuthority,sourceAuthority:gmSourceAuthority,check(){}};
 store.initializeEncounter({campaignId:'c',sceneId:'s',id:'enc',sourceRef:source.id,sourceRevision:source.revision,npcs:[{actorId:'npc',profileRef,profileHash:profile.sourceHash}],ranges:[{first:'npc',second:'p1',band:'Close'},...(secondRange?[{first:'npc',second:'p2',band:secondRange}]:[])]},base);
 for(const p of participants){
  store.initializeHope({campaignId:'c',actorId:p.actorId,ownerUserId:p.userId,hope:3,cap:6},{check(){}});
  store.initializePcDefenses({campaignId:'c',actorId:p.actorId,ownerUserId:p.userId,controlRevision:'1',hp:{current:0,max:6},armorSlots:{current:0,max:3}},{check(){}});
  store.initializePcLife({campaignId:'c',actorId:p.actorId,ownerUserId:p.userId,controlRevision:'1',level:1,sourceRef:'sheet',sourceRevision:'1',stress:{current:2,max:6}},{check(){}});
 }
 store.fear.initialize('c',fear,{check(){}});
 function access(actorId,availability,expectedRevision=0){
  return store.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',npcId:'npc',actorId,availability,expectedRevision,id:actorId+'-'+expectedRevision,sourceRef:source.id,sourceRevision:source.revision},base);
 }
 access('p1','available');if(secondRange&&secondAccess)access('p2',secondAccess);
 const repository={getCharacter:actorId=>({id:actorId,guild_id:'c',owner_user_id:participants.find(p=>p.actorId===actorId)?.userId,status:'active',data:{level:1,traits:{Instinct:actorId==='p1'?2:-1,Agility:1,Presence:0},resources:{}}})};
 function options(){const canonical=createCanonicalActorReaders({sceneStore:scenes,actionStore:store,characterRepository:repository});return {...base,...canonical.readers,readActorSnapshot:canonical.readActorSnapshot};}
 const request={id:'group',campaignId:'c',sceneId:'s',npcId:'npc',feature,sourceRef:source.id,sourceRevision:source.revision,targetActorIds:feature===LANES?['p1','p2']:['p1']};
 return {file,scenes,source,request,options,access,get store(){return store;},reopen(){store.close();store=openActionStore(file,{rulesEnabled:true});}};
}
test('exact two-owner range reaction preparation is durable, private and non-spending',t=>{
 const f=fixture(t),before=readFileSync(f.file),preview=f.store.previewGroupReactionPlan(f.request,f.options());
 assert.equal(preview.status,'preview');assert.deepEqual(readFileSync(f.file),before);assert.equal(f.store.readGroupReactionPlan('c','group'),null);
 const saved=f.store.prepareGroupReactionPlan(f.request,f.options());
 assert.equal(saved.status,'prepared');assert.deepEqual(saved.frame.targets.map(t=>[t.actorId,t.ownerUserId,t.baseTrait]),[['p1','u',2],['p2','v',-1]]);
 assert.equal(saved.frame.difficulty,14);assert.equal(saved.frame.trait,'Instinct');assert.equal(saved.frame.cost.fear,1);
 for(const k of ['effectsCommitted','executionAuthorized','publicationAuthority'])assert.equal(saved[k],false);
 assert.equal(f.store.fear.readPool('c').amount,5);assert.equal(f.store.readHope('c','p1').hope,3);assert.equal(f.store.readHope('c','p2').hope,3);assert.equal(f.store.rolls.readResultForRequest('c','group'),null);
 f.reopen();assert.deepEqual(f.store.readGroupReactionPlan('c','group'),saved);assert.deepEqual(f.store.prepareGroupReactionPlan(f.request,f.options()),saved);
});
test('all-in-range cannot omit an eligible peer or include a duplicate, unknown or out-of-range target',t=>{
 const f=fixture(t),before=readFileSync(f.file);
 for(const targetActorIds of [['p1'],['p1','p1'],['p1','unknown']])assert.throws(()=>f.store.prepareGroupReactionPlan({...f.request,targetActorIds},f.options()));
 assert.deepEqual(readFileSync(f.file),before);
 const g=fixture(t,{secondRange:'Very Far'});assert.throws(()=>g.store.prepareGroupReactionPlan(g.request,g.options()));const saved=g.store.prepareGroupReactionPlan({...g.request,targetActorIds:['p1']},g.options());assert.deepEqual(saved.frame.targets.map(t=>t.actorId),['p1']);
});
test('missing explicit range or directional access holds all-target plans; explicit unavailable is not unknown',t=>{
 for(const cfg of [{secondRange:null},{secondAccess:null}]){const f=fixture(t,cfg),before=readFileSync(f.file);assert.throws(()=>f.store.prepareGroupReactionPlan({...f.request,targetActorIds:['p1']},f.options()));assert.deepEqual(readFileSync(f.file),before);}
 const f=fixture(t,{secondAccess:'unavailable'});const r=f.store.prepareGroupReactionPlan({...f.request,targetActorIds:['p1']},f.options());assert.equal(r.frame.candidates[1].eligible,false);assert.equal(r.frame.candidates[1].access.availability,'unavailable');
});
test('single-target policy uses the same planner and source-owned Stress cost, not one handler per feature',t=>{
 const f=fixture(t,{feature:FLASH}),r=f.store.prepareGroupReactionPlan(f.request,f.options());assert.equal(r.frame.difficulty,12);assert.equal(r.frame.cost.npc_stress,1);assert.equal(r.frame.cost.fear,0);assert.equal(f.store.inspectEncounterNpc('c','s','npc',f.options()).stress.current,0);
 assert.throws(()=>f.store.prepareGroupReactionPlan({...f.request,id:'bad',targetActorIds:['p1','p2']},f.options()));
});
test('unimplemented area or same-zone mechanics, wrong profile and unaffordable costs cannot prepare',t=>{
 for(const cfg of [{feature:FOAM},{feature:REGENT},{feature:LANES,profileRef:'adversary:aster-vale-contractor'},{fear:0}]){
  const f=fixture(t,cfg),before=readFileSync(f.file);assert.throws(()=>f.store.prepareGroupReactionPlan(f.request,f.options()));assert.deepEqual(readFileSync(f.file),before);
 }
});
test('changed access prevents reusing old cohort; saved history remains and final authorization rollback is atomic',t=>{
 const f=fixture(t),r=f.store.prepareGroupReactionPlan(f.request,f.options());f.access('p2','unavailable',1);
 assert.throws(()=>f.store.prepareGroupReactionPlan(f.request,f.options()));assert.deepEqual(f.store.readGroupReactionPlan('c','group'),r);
 const g=fixture(t),before=readFileSync(g.file);assert.throws(()=>g.store.prepareGroupReactionPlan(g.request,{...g.options(),check(){if(g.store.readGroupReactionPlan('c','group'))throw new Error('revoked after write');}}),/revoked after write/);assert.deepEqual(readFileSync(g.file),before);
});
test('wrong GM frame, model odds overrides and disabled native store cannot stage plans',t=>{
 const f=fixture(t),before=readFileSync(f.file);for(const patch of [{sourceRef:'player-source'},{sourceRevision:'changed'},{difficulty:1},{cost:0}])assert.throws(()=>f.store.prepareGroupReactionPlan({...f.request,...patch},f.options()));assert.deepEqual(readFileSync(f.file),before);
 const normal=openActionStore();try{assert.equal(normal.prepareGroupReactionPlan,undefined);}finally{normal.close();}
});
