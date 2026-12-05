import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createLimitedEquipmentUse} from '../../src/v2/rules/limited-equipment-use.js';
import {readReviewedEquipmentImports} from '../../src/v2/rules/equipment-import-ancestry.js';
import {ownedItemStackActivation} from '../../src/v2/rules/owned-item-effects.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {planEquipmentAttachment,equipmentRangeActivationOptions} from '../../src/v2/rules/equipment-attachment.js';
import {restReceiptKey} from '../../src/v2/rules/rest-history.js';
import {sheetWeapons,weaponAttackActivationOptions} from '../../src/v2/rules/pc-attack.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {createPcBootstrapSource} from '../../src/v2/pc-bootstrap-source.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function fixture(t){
  const connections=[]; const dir=mkdtempSync(join(tmpdir(),'vk3-reviewed-bootstrap-')),scenes=openSceneStore(join(dir,'scenes.sqlite'));let actions=openActionStore(join(dir,'actions.sqlite'),{rulesEnabled:true});
  const character={id:'pc',guild_id:'c',owner_user_id:'u',status:'active',data:{level:2,resources:{hp:{current:4,max:6},armor:{current:2,max:3},stress:{current:3,max:6},hope:2,hope_max:5},features:[],gm_private:'Hidden import hook'}},repository={getCharacter:()=>structuredClone(character)},check=()=>{};
  scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'registered-owner',records:[{kind:'actor',expectedRevision:null,data:{id:'pc',campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:'u',controllerUserId:'u',controlRole:'owner'}}]},{check});
  const world={campaignId:'c',sceneId:'s',complete:true,entities:[{id:'vault',type:'location',status:'active',humanControlled:false,name:'West bank vault',aliases:['Bank safe']}]};
  const readSource=createPcBootstrapSource({sceneStore:scenes,characterRepository:repository,readWorldSnapshot:()=>world,actionStore:{projectWeaponInventory:(...args)=>actions.projectWeaponInventory(...args),readReviewedStorage:(...args)=>actions.readReviewedStorage(...args)}}),source=readSource('c','pc'),review={id:'native-gm-review',kind:'human_gm_pc_bootstrap_review',status:'approved',role:'human_gm',principal:'gm',campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'1',snapshotHash:hash(source),sourceRef:'authenticated-gm-review',sourceRevision:'1'};
  t.after(()=>{for(const db of connections)db.close();actions.close();scenes.close();assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));rmSync(dir,{recursive:true,force:true});});
  return {dir,openDb(){const db=new DatabaseSync(join(dir,'actions.sqlite'));connections.push(db);return db;},character,review,source,readSource,world,options:{check,readSource,inspectReview:()=>review},get actions(){return actions;},projection:()=>createCanonicalActorReaders({sceneStore:scenes,actionStore:actions,characterRepository:repository}),reopen(){actions.close();actions=openActionStore(join(dir,'actions.sqlite'),{rulesEnabled:true});}};
}
test('reviewed native bootstrap initializes exact spent pools and provenance atomically without exposing private sheet data',t=>{
  const f=fixture(t),receipt=f.actions.initializePcFromReviewedSource('c','pc',f.options),state=f.actions.readPcLife('c','pc');assert.equal(receipt.status,'initialized');assert.equal(state.defenses.hp.current,4);assert.equal(state.defenses.armorSlots.current,2);assert.equal(state.hope.hope,2);assert.equal(state.hope.cap,5);assert.equal(state.life.stress.current,3);assert.equal(state.life.sourceRevision,f.source.sourceRevision);assert.equal(f.projection().readActorSnapshot('c','pc').data.gm_private,'Hidden import hook');assert.equal(JSON.stringify(receipt).includes('Hidden import hook'),false);assert.equal(f.character.data.resources.hp.current,4);
});
test('bootstrap receipt replays after native damage and reopen without resetting current resources',t=>{
  const f=fixture(t),receipt=f.actions.initializePcFromReviewedSource('c','pc',f.options),attack={id:'attack',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:'roll',resultHash:'hit',termsHash:'terms',sourceRef:'attempt',sourceRevision:'1',damage:2,major:8,severe:16,defenses:{resistance:'none',armorReduction:1,armorAllowed:true}},armor={id:'armor',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:'attack',actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:'roll',resultHash:'hit',termsHash:'terms',sourceRef:'armor-source',sourceRevision:'1',useArmor:false};f.actions.commitIncomingDamage({campaignId:'c',attackRef:'attack',expectedRevision:1},{check:()=>{},readAttack:()=>attack,readArmorChoice:()=>armor});f.reopen();assert.deepEqual(f.actions.initializePcFromReviewedSource('c','pc',f.options),receipt);assert.equal(f.actions.readPcLife('c','pc').defenses.hp.current,5);
});
test('final native authorization rollback leaves no partial pools or lifecycle and permits a later valid bootstrap',t=>{
  const f=fixture(t);let checks=0;assert.throws(()=>f.actions.initializePcFromReviewedSource('c','pc',{...f.options,check(){if(++checks===2)throw new Error('Review authority revoked');}}),/revoked/);f.reopen();assert.equal(f.actions.readPcDefenses('c','pc'),null);assert.equal(f.actions.readHope('c','pc'),null);assert.equal(f.actions.readPcLife('c','pc'),null);f.actions.initializePcFromReviewedSource('c','pc',f.options);assert.equal(f.actions.readPcLife('c','pc').life.level,2);
});
test('existing partial initialization cannot be overwritten or silently completed',t=>{
  const f=fixture(t);f.actions.initializeHope({campaignId:'c',actorId:'pc',ownerUserId:'u',hope:1,cap:6},{check:()=>{}});assert.throws(()=>f.actions.initializePcFromReviewedSource('c','pc',f.options),/partial native/);assert.equal(f.actions.readHope('c','pc').hope,1);assert.equal(f.actions.readPcDefenses('c','pc'),null);assert.equal(f.actions.readPcLife('c','pc'),null);
});
test('historical death, final HP, zero slots and missing permanent cap remain migration holds without writes',t=>{
  for(const change of [c=>c.data.death_state={request:'old-death',status:'unconscious'},c=>c.data.resources.hp.current=6,c=>{c.data.resources.hope=0;c.data.resources.hope_max=0;},c=>delete c.data.resources.hope_max]){const f=fixture(t);change(f.character);assert.throws(()=>f.actions.initializePcFromReviewedSource('c','pc',f.options));assert.equal(f.actions.readHope('c','pc'),null);assert.equal(f.actions.readPcDefenses('c','pc'),null);}
});
test('owner/campaign mismatches, non-GM review, stale source hashes and changed approvals cannot authorize bootstrap',t=>{
  for(const change of [f=>f.character.owner_user_id='other',f=>f.character.guild_id='other',f=>f.review.role='owner',f=>f.review.snapshotHash='wrong',f=>f.review.status='revoked']){const f=fixture(t);change(f);assert.throws(()=>f.actions.initializePcFromReviewedSource('c','pc',f.options));assert.equal(f.actions.readPcLife('c','pc'),null);}
});
test('source changing at the final transaction boundary rolls back all initialized state',t=>{
  const f=fixture(t);let checks=0;assert.throws(()=>f.actions.initializePcFromReviewedSource('c','pc',{...f.options,check(){if(++checks===2)f.character.data.resources.hope=1;}}),/snapshot or review changed/);f.reopen();assert.equal(f.actions.readPcDefenses('c','pc'),null);assert.equal(f.actions.readHope('c','pc'),null);assert.equal(f.actions.readPcLife('c','pc'),null);
});

function addStorage(f){
 f.character.data.inventory=[];
 f.character.data.stored_inventory=[{location:'Bank safe',item:{id:'potion',name:'Minor Health Potion',category:'consumable',quantity:2}}];
 f.character.data.stored_gold=[{location:'West bank vault',locationRef:'vault',handfuls:250}];
 f.review.snapshotHash=hash(f.readSource('c','pc'));
}
test('reviewed storage import initializes exact location-bound property and no carried effects',t=>{
 const f=fixture(t);addStorage(f);
 const receipt=f.actions.initializePcFromReviewedSource('c','pc',f.options);
 assert.equal(receipt.kind,'reviewed_pc_bootstrap');
 assert.deepEqual(f.actions.projectStoredGold('c','pc','u'),[{location:'West bank vault',locationRef:'vault',handfuls:250}]);
 assert.deepEqual(f.actions.projectStoredItems('c','pc','u'),[{location:'West bank vault',locationRef:'vault',item:f.character.data.stored_inventory[0].item}]);
 const data=f.projection().readActorSnapshot('c','pc').data;assert.deepEqual(data.inventory,[]);assert.equal(data.stored_inventory,undefined);
 assert.deepEqual(f.projection().readCharacterExport('c','pc').data.stored_gold,f.actions.projectStoredGold('c','pc','u'));
 f.reopen();assert.deepEqual(f.actions.initializePcFromReviewedSource('c','pc',f.options),receipt);
 assert.equal(f.actions.projectStoredGold('c','pc','u')[0].handfuls,250);
});
test('storage-only review adopts populated legacy property without resetting current native PC state',t=>{
 const f=fixture(t);f.actions.initializePcFromReviewedSource('c','pc',f.options);
 const before=f.actions.readPcLife('c','pc');addStorage(f);
 const receipt=f.actions.initializePcFromReviewedSource('c','pc',f.options);
 assert.equal(receipt.kind,'reviewed_pc_storage_baseline');
 assert.deepEqual(f.actions.readPcLife('c','pc'),before);
 f.reopen();assert.deepEqual(f.actions.initializePcFromReviewedSource('c','pc',f.options),receipt);
 f.character.data.stored_gold[0].handfuls=251;f.review.snapshotHash=hash(f.readSource('c','pc'));
 assert.throws(()=>f.actions.initializePcFromReviewedSource('c','pc',f.options),/Immutable storage baseline conflict/);
 assert.throws(()=>f.projection().readCharacterExport('c','pc'),/reviewed native reconciliation/);
 assert.equal(f.actions.projectStoredGold('c','pc','u')[0].handfuls,250);
});
test('reviewed storage rejects duplicate item, fabricated metadata, stale location and final authorization revocation',t=>{
 const f=fixture(t);addStorage(f);
 f.character.data.inventory=[f.character.data.stored_inventory[0].item];
 assert.throws(()=>f.readSource('c','pc'),/duplicates carried/);f.character.data.inventory=[];
 f.character.data.stored_inventory[0].item.damage_die=99;
 assert.throws(()=>f.readSource('c','pc'),/metadata/);delete f.character.data.stored_inventory[0].item.damage_die;
 f.world.entities[0].status='closed';assert.throws(()=>f.readSource('c','pc'),/unambiguous/);f.world.entities[0].status='active';
 let checks=0;assert.throws(()=>f.actions.initializePcFromReviewedSource('c','pc',{...f.options,check(){if(++checks===2)throw Error('revoked');}}),/revoked/);
 f.reopen();assert.equal(f.actions.readReviewedStorage('c','pc','u'),null);assert.equal(f.actions.readPcLife('c','pc'),null);
 f.actions.initializePcFromReviewedSource('c','pc',f.options);assert.equal(f.actions.projectStoredItems('c','pc','u').length,1);
});

function addActivationImports(f){
 const {page,house,...printed}=inventoryExchangeCatalog('Longsword');
 const sprite={id:'sprite',name:'Corrector Sprite',category:'item',quantity:2};
 const blade=planEquipmentAttachment([{...printed,id:'blade',equipped:true},{id:'charm',name:'Airblade Charm',category:'item',quantity:1}],'charm','blade').inventoryAfter[0];
 f.character.data.inventory=[blade,sprite];
 f.review.snapshotHash=hash(f.readSource('c','pc'));
 return {sprite,blade};
}
function fixtureRest(db,restRef,result){
 const input={campaignId:'c',sceneId:'s',restRef},state={life:{actorId:'pc',ownerUserId:'u'}};
 const r={id:restReceiptKey(restRef),kind:'native_party_rest',campaignId:'c',input,inputHash:hash(input),result,actors:[{actorId:'pc',before:state,after:state}],effectsCommitted:true};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',r.id,JSON.stringify(r));
}
test('reviewed carried equipment imports bind limited-use ancestry without granting activations or changing resources',t=>{
 const f=fixture(t),{sprite,blade}=addActivationImports(f),source=f.readSource('c','pc');
 assert.equal(source.activationImports.length,2);
 const receipt=f.actions.initializePcFromReviewedSource('c','pc',f.options),life=f.actions.readPcLife('c','pc');
 const inspect=()=>{const sheet=f.projection().readActorSnapshot('c','pc').data,weapon=sheetWeapons(sheet)[0];return weaponAttackActivationOptions(sheet,weapon).map(v=>()=>f.actions.inspectWeaponActivation('c','pc',weapon,v.ref,{readActorSnapshot:f.projection().readActorSnapshot}));};
 for(const use of inspect())assert.throws(use,/effective rest/);
 f.reopen();assert.deepEqual(f.actions.initializePcFromReviewedSource('c','pc',f.options),receipt);
 assert.deepEqual(f.actions.readPcLife('c','pc'),life);
 const db=f.openDb();const ledger=createLimitedEquipmentUse(db);
 const reviewed=readReviewedEquipmentImports(db,'c','pc','u');assert.deepEqual(reviewed.sources,source.activationImports);
 fixtureRest(db,'interrupted-import','none');
 for(const use of inspect())assert.throws(use,/effective rest/);
 fixtureRest(db,'completed-import','short');
 for(const use of inspect())assert.equal(use().used,0);
 const desc=ownedItemStackActivation(sprite);ledger.claim('c','pc','u','use','attempt',ledger.inspect('c','pc','u',desc),{});
 assert.equal(ledger.inspect('c','pc','u',desc).used,1);
 f.reopen();assert.deepEqual(f.actions.initializePcFromReviewedSource('c','pc',f.options),receipt);assert.equal(ledger.inspect('c','pc','u',desc).used,1);
 assert.deepEqual(f.actions.readPcLife('c','pc'),life);
});
test('migration of an identical original bootstrap preserves intervening real refreshes and existing claims',t=>{
 const f=fixture(t),{sprite}=addActivationImports(f);
 const oldSource=()=>{const {activationImports,...source}=f.readSource('c','pc');return source;};
 const oldReview={...f.review,snapshotHash:hash(oldSource())};
 const original=f.actions.initializePcFromReviewedSource('c','pc',{...f.options,readSource:oldSource,inspectReview:()=>oldReview});
 const db=f.openDb();const ledger=createLimitedEquipmentUse(db),desc=ownedItemStackActivation(sprite);
 fixtureRest(db,'already-rested','short');ledger.claim('c','pc','u','old-use','attempt',ledger.inspect('c','pc','u',desc),{});
 const before=f.actions.readPcLife('c','pc'),review=f.actions.initializePcFromReviewedSource('c','pc',f.options);
 assert.equal(review.kind,'reviewed_pc_equipment_activation_baseline');assert.equal(review.epochRef,original.id);
 assert.equal(ledger.inspect('c','pc','u',desc).used,1);
 assert.deepEqual(f.actions.readPcLife('c','pc'),before);
 f.reopen();assert.deepEqual(f.actions.initializePcFromReviewedSource('c','pc',f.options),review);assert.equal(ledger.inspect('c','pc','u',desc).used,1);
 f.character.data.inventory.find(v=>v.id==='sprite').quantity=3;f.review.snapshotHash=hash(f.readSource('c','pc'));
 assert.throws(()=>f.actions.initializePcFromReviewedSource('c','pc',f.options),/Immutable equipment activation baseline conflict/);
});
test('revoked carried activation migration rolls back the new baseline and never replaces initialized pools',t=>{
 const f=fixture(t);f.actions.initializePcFromReviewedSource('c','pc',f.options);addActivationImports(f);
 const before=f.actions.readPcLife('c','pc');let checks=0;
 assert.throws(()=>f.actions.initializePcFromReviewedSource('c','pc',{...f.options,check(){if(++checks===2)throw Error('revoked');}}),/revoked/);
 f.reopen();const db=f.openDb();
 assert.equal(readReviewedEquipmentImports(db,'c','pc','u'),null);assert.deepEqual(f.actions.readPcLife('c','pc'),before);
 const receipt=f.actions.initializePcFromReviewedSource('c','pc',f.options);
 assert.equal(receipt.kind,'reviewed_pc_equipment_activation_baseline');assert.deepEqual(f.actions.readPcLife('c','pc'),before);
});
