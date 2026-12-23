// SRD pp. 52-53,76,80-84: preserve original receipt identity via the
// existing sealed native snapshot, never via a player-supplied state patch.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareRuntimeDirectory} from '../../src/v2/runtime-directory.js';
import {createRuntimeSnapshot,restoreRuntimeSnapshot} from '../../src/v2/runtime-snapshots.js';
import {openFixture} from './helpers/native-startup-fixture.mjs';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createTraitConsumableBonuses} from '../../src/v2/rules/trait-consumable-bonuses.js';
import {createWeaponConsumableDamage} from '../../src/v2/rules/weapon-consumable-damage.js';
import {createLimitedEquipmentUse} from '../../src/v2/rules/limited-equipment-use.js';
import {ownedItemStackActivation} from '../../src/v2/rules/owned-item-effects.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('sealed offline snapshot preserves native active equipment receipts and pending claims without renewing them',async t=>{
 const base=mkdtempSync(join(tmpdir(),'vk2-equipment-restore-')),c='1467249344947159291',a='pc',u='u',legacyDb=join(base,'legacy.sqlite'),directory=join(base,'native'),leaseDirectory=join(base,'leases');
 const opened=[];const open=(factory,...args)=>{const port=factory(...args);opened.push(port);return port;};const closeAll=()=>{while(opened.length)opened.pop().close();};
 t.after(()=>{closeAll();rmSync(base,{recursive:true,force:true});});
 const weapon={...inventoryExchangeCatalog('Dagger'),id:'blade',equipped:true},sprite={id:'sprite',name:'Corrector Sprite',category:'item',quantity:1},inventory=[weapon,sprite,...['Control Potion','Major Stride Potion','Grindletooth Venom'].map((name,i)=>({id:'dose-'+i,name,category:'consumable',quantity:1}))];
 const data={name:'Mira',level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6,gold:{handfuls:1,bags:0,chests:0}},inventory,traits:{Finesse:2,Agility:1},thresholds:{major:8,severe:16},evasion:10,proficiency:1};
 const legacy=open(p=>new DatabaseSync(p),legacyDb);legacy.exec('CREATE TABLE characters(id TEXT PRIMARY KEY,guild_id TEXT,owner_user_id TEXT,status TEXT,name TEXT,character_json TEXT)');legacy.prepare('INSERT INTO characters VALUES(?,?,?,?,?,?)').run(a,c,u,'active','Mira',JSON.stringify(data));closeAll();
 // A real start creates the complete store set; the sheet fixture stays outside it.
 const f=openFixture(base,c);await f.start({VK2_DIRECTOR:'0'});await f.close();
 const runtime=open(prepareRuntimeDirectory,{directory,guildId:c,resume:true});
 function stores(dir,legacyPath){
  const scenes=open(openSceneStore,join(dir,'scenes.sqlite')),actions=open(openActionStore,join(dir,'actions.sqlite'),{rulesEnabled:true}),registry=open(openSourceRegistry,join(dir,'sources.sqlite')),sheet=open(p=>new DatabaseSync(p,{readOnly:true}),legacyPath);
  const readCharacter=id=>{const row=sheet.prepare('SELECT * FROM characters WHERE id=?').get(id);return row?{...row,data:JSON.parse(row.character_json)}:null;};
  const canonical=createCanonicalActorReaders({sceneStore:scenes,actionStore:actions,characterRepository:{getCharacter:readCharacter}}),authority=createSourceAuthority({...canonical.readers,sourceRegistry:registry});
  return {scenes,actions,canonical,authority,readCharacter};
 }
 const first=stores(directory,legacyDb),check=()=>{};
 first.scenes.commitSnapshot({campaignId:c,principal:'admin',sourceRef:'setup',records:[{kind:'session',data:{id:'session',campaignId:c,status:'active'}},{kind:'scene',data:{id:'s',campaignId:c,sessionId:'session',status:'active',participants:[{actorId:a,userId:u,presence:'present'}]}},{kind:'actor',data:{id:a,campaignId:c,sceneId:'s',kind:'pc',status:'active',ownerUserId:u,controllerUserId:u,controlRole:'owner'}},{kind:'channel',data:{id:'private',campaignId:c,sceneId:'s',kind:'private',ownerUserId:u,permissionsVerified:true,recipientIds:[u],writerIds:[u]}}].map(r=>({...r,expectedRevision:null}))},{check});
 first.actions.initializePcDefenses({campaignId:c,actorId:a,ownerUserId:u,controlRevision:'1',hp:data.resources.hp,armorSlots:data.resources.armor},{check});
 first.actions.initializeHope({campaignId:c,actorId:a,ownerUserId:u,hope:3,cap:6},{check});
 first.actions.initializePcLife({campaignId:c,actorId:a,ownerUserId:u,controlRevision:'1',sourceRef:'reviewed-profile',sourceRevision:'1',level:2,stress:data.resources.stress},{check});
 const message=(id,origin)=>{first.scenes.commitSnapshot({campaignId:c,principal:u,sourceRef:'source-'+id,records:[{kind:'message',expectedRevision:null,data:{id,campaignId:c,userId:u,channelId:'private',deleted:false,text:id,...(origin?{origin}:{})}}]},{check});return first.authority.authenticate({campaignId:c,messageId:id,userId:u,actorId:a});};
 const receipts=[];
 for(let i=0;i<3;i++){
  const source=message('use-'+i),choice=message('choice-'+i,'discord_component'),input={campaignId:c,sceneId:'s',actorId:a,sourceRef:source.id,sourceRevision:source.revision,consumeItemId:'dose-'+i,amount:null,...(i===2?{weaponItemId:'blade'}:{})};
  const o={check,...first.canonical.readers,sourceAuthority:first.authority,readActorSnapshot:first.canonical.readActorSnapshot,readCharacter:first.readCharacter,inspectEquipmentOpportunity:()=>({pressure:'calm',revision:'1'})};
  const preview=first.actions.previewWeaponSwap(input,o);
  receipts.push(first.actions.commitWeaponSwap(input,'choice-'+i,{...o,readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:preview.termsHash})}));
 }
 const before=first.canonical.readCharacterExport(c,a).data,actor=first.canonical.readActorSnapshot(c,a);
 assert.deepEqual(before.equipment_effects.effects.map(v=>v.kind),['next_trait_roll','until_rest','next_weapon_damage']);
 assert.equal(actor.data.traits.Agility,2);assert.equal(before.traits.Agility,1);assert.equal(before.inventory.length,2);
 // Isolated ledger fixture: exact limited claim and unresolved damage hold.
 const db=open(p=>new DatabaseSync(p),join(directory,'actions.sqlite')),limited=createLimitedEquipmentUse(db),source=ownedItemStackActivation(sprite),use=limited.claim(c,a,u,'synthetic-request','synthetic-attempt',limited.inspect(c,a,u,source),{actorId:a});
 assert.throws(()=>limited.inspect(c,a,u,source),/limit reached/);
 const trait=createTraitConsumableBonuses(db),coats=createWeaponConsumableDamage(db),mod=trait.modifier(c,a,u,'1','Finesse','next','next'),coating=coats.inspect(c,actor,weapon);
 assert.equal(mod.amount,1);assert.equal(coating.sides,6);
 coats.reserve(c,a,coating,'held-damage');assert.throws(()=>first.canonical.readCharacterExport(c,a),/held/);
 runtime.seal();const runId=runtime.runId;closeAll();
 const snap=createRuntimeSnapshot({directory,guildId:c,leaseDirectory,destination:join(base,'snapshot')});
 const restored=restoreRuntimeSnapshot({snapshotDirectory:snap.directory,expectedHash:snap.snapshotHash,destination:join(base,'restored'),leaseDirectory});
 assert.equal(restored.runId,runId);
 const resumed=open(prepareRuntimeDirectory,{directory:restored.directory,guildId:c,resume:true}),next=stores(restored.directory,legacyDb);
 assert.equal(resumed.inspectManifest().restoration.snapshotHash,snap.snapshotHash);
 assert.deepEqual(next.canonical.readActorSnapshot(c,a),actor);
 assert.throws(()=>next.canonical.readCharacterExport(c,a),/held/);
 const db2=open(p=>new DatabaseSync(p),join(restored.directory,'actions.sqlite')),coats2=createWeaponConsumableDamage(db2),trait2=createTraitConsumableBonuses(db2),limited2=createLimitedEquipmentUse(db2);
 assert.deepEqual(limited2.read(c,'synthetic-request'),use);
 assert.throws(()=>limited2.inspect(c,a,u,source),/limit reached/);
 assert.deepEqual(trait2.modifier(c,a,u,'1','Finesse','next','next'),mod);
 assert.deepEqual(coats2.inspect(c,actor,weapon,'held-damage'),coating);assert.throws(()=>coats2.inspect(c,actor,weapon,'different'),/held/);
 for(const receipt of receipts)assert.equal(hash(JSON.parse(db2.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,receipt.id).data)),hash(receipt));
 coats2.consume(c,a,coating,'held-damage');
 const after=next.canonical.readCharacterExport(c,a).data;assert.deepEqual(after.equipment_effects.effects,before.equipment_effects.effects.filter(v=>v.kind!=='next_weapon_damage'));
 assert.equal(after.equipment_effects.originActorId,a);assert.equal(after.equipment_effects.originCampaignId,c);
});
