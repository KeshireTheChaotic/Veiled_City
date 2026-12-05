import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {VeiledDB} from '../../src/frameworks/persistence/database.js';
import {openLegacyReadOnlyRepository} from '../../src/v2/legacy-readonly-repository.js';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {createPcBootstrapSource} from '../../src/v2/pc-bootstrap-source.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {buildPlayerExport} from '../../src/v2/character-packages.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function fixture(t){
 const folder=mkdtempSync(join(tmpdir(),'vk3-import-roundtrip-')),filename=join(folder,'legacy.sqlite');
 const db=new VeiledDB(filename,fileURLToPath(new URL('../../sql/schema.sql',import.meta.url)));
 db.upsertPlayer('c','u','Owner');
 const repository=openLegacyReadOnlyRepository(filename),scenes=openSceneStore(join(folder,'scenes.sqlite')),actions=openActionStore(join(folder,'actions.sqlite'),{rulesEnabled:true});
 t.after(()=>{actions.close();scenes.close();repository.close();db.close();rmSync(folder,{recursive:true,force:true});});
 const register=actorId=>scenes.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'register:'+actorId,records:[{kind:'actor',expectedRevision:null,data:{id:actorId,campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:'u',controllerUserId:'u',controlRole:'owner'}}]},{check(){}});
 const readSource=createPcBootstrapSource({sceneStore:scenes,characterRepository:repository,actionStore:actions,readWorldSnapshot:()=>({campaignId:'c',sceneId:'s',complete:true,entities:[{id:'vault',type:'location',status:'active',humanControlled:false,name:'Vault'}]})});
 const review=actorId=>({id:'gm-review:'+actorId,kind:'human_gm_pc_bootstrap_review',status:'approved',role:'human_gm',principal:'gm',campaignId:'c',actorId,ownerUserId:'u',controlRevision:'1',snapshotHash:hash(readSource('c',actorId)),sourceRef:'gm-review',sourceRevision:'1'});
 const bootstrap=actorId=>actions.initializePcFromReviewedSource('c',actorId,{check(){},readSource,inspectReview:()=>review(actorId)});
 return {db,actions,repository,register,readSource,bootstrap,projection:createCanonicalActorReaders({sceneStore:scenes,characterRepository:repository,actionStore:actions})};
}
const historical=()=>({name:'Mira',level:2,resources:{hp:{current:3,max:6},stress:{current:2,max:6},armor:{current:1,max:3},hope:2,hope_max:5,gold:{handfuls:7,bags:3,chests:1}},inventory:[],stored_inventory:[{location:'Vault',locationRef:'vault',item:{id:'rope',name:'Rope',category:'mundane',quantity:1}}],stored_gold:[{location:'Vault',locationRef:'vault',handfuls:250}],death_state:null});
test('real SQLite character import preserves exact reviewed resources, gold and stored property through native owner export',t=>{
 const f=fixture(t),original=historical(),pc=f.db.importCharacter('c','u',{...original,owner_user_id:'other',id:'forged',nativeEquipmentTraitBonuses:[{attribute:'agility',amount:999}]});
 assert.equal(pc.owner_user_id,'u');assert.notEqual(pc.id,'forged');assert.equal(pc.data.nativeEquipmentTraitBonuses,undefined);
 assert.deepEqual(pc.data.resources,original.resources);assert.deepEqual(pc.data.stored_inventory,original.stored_inventory);assert.deepEqual(pc.data.stored_gold,original.stored_gold);
 f.register(pc.id);assert.equal(f.actions.readPcLife('c',pc.id),null);f.bootstrap(pc.id);
 const state=f.actions.readPcLife('c',pc.id);assert.equal(state.hope.cap,5);assert.equal(state.hope.hope,2);assert.deepEqual(state.defenses.hp,original.resources.hp);assert.deepEqual(state.defenses.armorSlots,original.resources.armor);
 const live=f.projection.readActorSnapshot('c',pc.id).data;assert.deepEqual(live.resources.gold,original.resources.gold);assert.equal(live.stored_inventory,undefined);
 const canonical=f.projection.readCharacterExport('c',pc.id),payload=buildPlayerExport({playerFactsFor:()=>[],listRelationships:()=>[]},'c',canonical);
 const imported=f.db.importCharacter('c','u',payload);assert.notEqual(imported.id,pc.id);
 assert.deepEqual(imported.data.resources,original.resources);assert.deepEqual(imported.data.stored_inventory,original.stored_inventory);assert.deepEqual(imported.data.stored_gold,original.stored_gold);
 assert.equal(f.actions.readPcLife('c',imported.id),null);
});
test('missing or malformed imported native evidence is held; no creation defaults or silent death recovery',t=>{
 const f=fixture(t);
 for(const change of [v=>delete v.resources.hp,v=>delete v.resources.hope_max,v=>v.resources.gold.bags=10,v=>v.death_state={status:'unconscious'},v=>v.stored_inventory='invalid']){
  const data=historical();change(data);const pc=f.db.importCharacter('c','u',data);f.register(pc.id);
  assert.throws(()=>f.bootstrap(pc.id));assert.equal(f.actions.readPcLife('c',pc.id),null);
 }
 const created=f.db.createCharacter('c','u','New character');assert.equal(created.data.resources.hope,2);assert.deepEqual(created.data.resources.stress,{current:0,max:6});
});

test('an uploaded active-effect manifest survives import but cannot become a new character use receipt',t=>{
 const f=fixture(t),manifest={version:1,originCampaignId:'c',originActorId:'old',executionAuthority:false,effects:[{kind:'next_trait_roll',name:'Stride Potion',sourceRef:'native-use',sourceHash:'a'.repeat(64),terms:{trait:'agility',amount:1}}]};
 const imported=f.db.importCharacter('c','u',{...historical(),equipment_effects:manifest});
 assert.deepEqual(f.repository.getCharacter(imported.id).data.equipment_effects,manifest);
 f.register(imported.id);assert.throws(()=>f.bootstrap(imported.id),/active equipment receipts require native identity/);
 assert.equal(f.actions.readPcLife('c',imported.id),null);
});
