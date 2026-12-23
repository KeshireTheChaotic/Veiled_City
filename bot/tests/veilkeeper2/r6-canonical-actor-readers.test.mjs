import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {createDomainCardCatalog} from '../../src/v2/rules/domain-card-catalog.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {restChoiceText} from '../../src/v2/rules/party-rest.js';
import {createLimitedEquipmentUse} from '../../src/v2/rules/limited-equipment-use.js';
import {createRestHistory} from '../../src/v2/rules/rest-history.js';
import {createRollTermsReader} from '../../src/v2/rules/roll-terms.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function fixture(t,{bootstrap=true,cap=6,rulesEnabled=false,armorMax=3,level=2}={}){
  const dir=mkdtempSync(join(tmpdir(),'vk3-canonical-actor-')),check=()=>{};let scenes,actions,registry,sheets,projection,authority;
  function readCharacter(id){const row=sheets.prepare('SELECT * FROM characters WHERE id=?').get(id);return row?{...row,data:JSON.parse(row.character_json)}:null;}
  function open(){scenes=openSceneStore(join(dir,'scenes.sqlite'));actions=openActionStore(join(dir,'actions.sqlite'),{rulesEnabled});registry=openSourceRegistry(join(dir,'sources.sqlite'));sheets=new DatabaseSync(join(dir,'characters.sqlite'));sheets.exec('CREATE TABLE IF NOT EXISTS characters(id TEXT PRIMARY KEY,guild_id TEXT,owner_user_id TEXT,status TEXT,character_json TEXT)');projection=createCanonicalActorReaders({sceneStore:scenes,actionStore:actions,characterRepository:{getCharacter:readCharacter}});authority=createSourceAuthority({...projection.readers,sourceRegistry:registry});}
  function close(){sheets.close();registry.close();actions.close();scenes.close();}
  open();t.after(()=>{close();assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));rmSync(dir,{recursive:true,force:true});});
  const data={name:'Mira',level,death_state:null,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:6,hope_max:6,gold:7},features:['Native feature'],inventory:[{name:'Keepsake'}],location:'Old office',gm_private:'Hidden patron hook'};
  sheets.prepare('INSERT INTO characters VALUES(?,?,?,?,?)').run('pc','c','u','active',JSON.stringify(data));
  const records=[{kind:'session',data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',data:{id:'s',campaignId:'c',sessionId:'session',status:'active',participants:[{actorId:'pc',userId:'u',presence:'present'}]}},{kind:'actor',data:{id:'pc',campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:'u',controllerUserId:'u',controlRole:'owner'}},{kind:'channel',data:{id:'private',campaignId:'c',sceneId:'s',kind:'private',ownerUserId:'u',permissionsVerified:true,recipientIds:['u'],writerIds:['u']}}];for(const id of ['attempt','armor','review','choice'])records.push({kind:'message',data:{id,campaignId:'c',userId:'u',channelId:'private',deleted:false,text:`Native owner ${id} source`}});
  scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'setup',records:records.map(r=>({...r,expectedRevision:null}))},{check});
  if(bootstrap){actions.initializePcDefenses({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'1',hp:{current:5,max:6},armorSlots:{current:0,max:armorMax}},{check});actions.initializeHope({campaignId:'c',actorId:'pc',ownerUserId:'u',hope:Math.min(3,cap),cap},{check});actions.initializePcLife({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'1',sourceRef:'reviewed-profile',sourceRevision:'1',level,stress:{current:3,max:6}},{check});}
  const event=id=>({campaignId:'c',messageId:id,userId:'u',actorId:'pc'});
  function editSheet(change){const row=sheets.prepare('SELECT * FROM characters WHERE id=?').get('pc'),value={...row,data:JSON.parse(row.character_json)};change(value);sheets.prepare('UPDATE characters SET guild_id=?,owner_user_id=?,status=?,character_json=? WHERE id=?').run(value.guild_id,value.owner_user_id,value.status,JSON.stringify(value.data),'pc');}
  function death(move='risk_it_all'){
    const sources=Object.fromEntries(['attempt','armor','review','choice'].map(id=>[id,authority.authenticate(event(id))])),attack={id:'attack',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:'saved-hit',resultHash:'native-hit',termsHash:'native-terms',sourceRef:sources.attempt.id,sourceRevision:sources.attempt.revision,damage:10,major:8,severe:16,defenses:{resistance:'none',armorReduction:1,armorAllowed:true}},armor={id:'armor',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:'attack',actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:'saved-hit',resultHash:'native-hit',termsHash:'native-terms',sourceRef:sources.armor.id,sourceRevision:sources.armor.revision,useArmor:false};
    actions.commitIncomingDamage({campaignId:'c',attackRef:'attack',expectedRevision:1},{check,readAttack:()=>attack,readArmorChoice:()=>armor});const eligible=actions.readIncomingDeath('c','attack'),base={campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',requestRef:eligible.id,eligibilityHash:hash(eligible),resourceRevision:2,actorSnapshotHash:hash(projection.readActorSnapshot('c','pc'))},review={...base,id:'review',kind:'incoming_death_review',sequence:1,sourceRef:sources.review.id,sourceRevision:sources.review.revision},choice={...base,id:'choice',kind:'incoming_death_choice',sequence:2,reviewRef:'review',move,sourceRef:sources.choice.id,sourceRevision:sources.choice.revision};actions.recordIncomingDeathReview('c','attack',{check,sourceAuthority:authority,readEvidence:()=>review});actions.recordIncomingDeathChoice('c','attack',{check,sourceAuthority:authority,readEvidence:()=>choice});return sources;
  }
  return {dir,data,event,death,editSheet,readCharacter,get scenes(){return scenes;},get actions(){return actions;},get projection(){return projection;},get authority(){return authority;},get options(){return {check,sourceAuthority:authority,readActorSnapshot:projection.readActorSnapshot};},reopen(){close();open();}};
}

function fixtureLot(terms,ref){return ()=>({campaignId:'c',sceneId:'s',complete:true,entities:[{id:'s',type:'location',status:'active',humanControlled:false}],records:[{id:ref,kind:'observation',status:'active',revision:'1',subjectRef:'s',contentHash:hash(terms),evidenceRef:'fixture-gm-lot',attributes:{exchange_lot:{...terms,claims:1,actor_ref:'pc'}}}]});}

function weaponSwapFixture(t,{pressure='pressured',incoming={},armorMax=3,level=2}={}){
  const f=fixture(t,{rulesEnabled:true,armorMax,level});
  const weapon=(id,equipped)=>({id,name:id,weapon_slot:'primary',hands:1,tier:1,equipped,trait:'Finesse',range:'Close',damage_die:6,damage_modifier:0,damage_type:'physical'});
  f.editSheet(row=>{row.data.inventory=[weapon('blade',true),{...weapon('sling',false),...incoming},{...weapon('shield',true),weapon_slot:'secondary'}];});
  f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'weapon-choice-receipt',records:[{kind:'message',expectedRevision:null,data:{id:'weapon-choice',campaignId:'c',userId:'u',channelId:'private',deleted:false,text:'Selected weapon swap.',origin:'discord_component'}}]},{check(){}});
  const origin=f.authority.authenticate(f.event('attempt')),selection=f.authority.authenticate(f.event('weapon-choice'));
  let choice,revision='1';
  const options=()=>({...f.options,...f.projection.readers,readCharacter:f.readCharacter,
    inspectEquipmentOpportunity:()=>({pressure,revision}),readEquipmentChoice:()=>choice});
  const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:origin.id,sourceRevision:origin.revision,incomingItemId:'sling',outgoingItemId:'blade'};
  return {f,input,options,accept(termsHash){choice={decision:'accept',sourceRef:selection.id,sourceRevision:selection.revision,termsHash};},changeOpportunity(){revision='2';}};
}
test('exact weapon swap choice marks Stress once and updates the canonical inventory across restart',t=>{
  const x=weaponSwapFixture(t),{f,input}=x,before=f.projection.readActorSnapshot('c','pc');
  const plan=f.actions.previewWeaponSwap(input,x.options());
  assert.equal(plan.effectsCommitted,false);
  assert.equal(plan.terms.stressCost,1);
  assert.deepEqual(f.projection.readActorSnapshot('c','pc'),before);
  assert.throws(()=>f.actions.commitWeaponSwap(input,'weapon-choice',x.options()),/delivered weapon swap choice/);
  x.accept(plan.termsHash);
  const done=f.actions.commitWeaponSwap(input,'weapon-choice',x.options());
  f.reopen();
  assert.deepEqual(f.actions.commitWeaponSwap(input,'weapon-choice',x.options()),done);
  const after=f.projection.readActorSnapshot('c','pc');
  assert.deepEqual(after.data.inventory.map(item=>item.equipped),[false,true,true]);
  assert.equal(after.data.resources.stress.current,before.data.resources.stress.current+1);
  assert.deepEqual(after.data.resources.armor,before.data.resources.armor);
  assert.deepEqual(f.projection.readCharacterExport('c','pc').data.inventory,after.data.inventory);
  assert.equal(f.readCharacter('pc').data.inventory[0].equipped,true);
});
test('calm swap costs no Stress and stale or overburdened choices cannot write',t=>{
  const x=weaponSwapFixture(t,{pressure:'calm'}),{f,input}=x;
  const plan=f.actions.previewWeaponSwap(input,x.options());
  assert.equal(plan.terms.stressCost,0);
  x.accept(plan.termsHash);
  x.changeOpportunity();
  assert.throws(()=>f.actions.commitWeaponSwap(input,'weapon-choice',x.options()),/differs from the delivered choice/);
  x.accept(f.actions.previewWeaponSwap(input,x.options()).termsHash);
  const before=f.actions.readPcLife('c','pc').life;
  f.actions.commitWeaponSwap(input,'weapon-choice',x.options());
  assert.deepEqual(f.actions.readPcLife('c','pc').life,before);
  const burden=weaponSwapFixture(t,{incoming:{hands:2}});
  assert.throws(()=>burden.f.actions.previewWeaponSwap(burden.input,burden.options()),/exceed active slots or hands/);
});
test('revoked choice rolls both weapon state and Stress back and permits an exact retry',t=>{
  const x=weaponSwapFixture(t),{f,input}=x;
  x.accept(f.actions.previewWeaponSwap(input,x.options()).termsHash);
  const before=f.projection.readActorSnapshot('c','pc'),options=x.options();
  let reads=0;
  assert.throws(()=>f.actions.commitWeaponSwap(input,'weapon-choice',{...options,readEquipmentChoice:ref=>++reads===1?options.readEquipmentChoice(ref):null}),/delivered weapon swap choice/);
  assert.deepEqual(f.projection.readActorSnapshot('c','pc'),before);
  assert.equal(f.actions.commitWeaponSwap(input,'weapon-choice',x.options()).revision,1);
});
test('canonical projection overlays current resources while preserving native sheet fields without exposing them in source metadata',t=>{
  const f=fixture(t),snapshot=f.projection.readActorSnapshot('c','pc');assert.deepEqual(snapshot.data.resources.hp,{current:5,max:6});assert.deepEqual(snapshot.data.resources.armor,{current:0,max:3});assert.deepEqual(snapshot.data.resources.stress,{current:3,max:6});assert.equal(snapshot.data.resources.hope,3);assert.equal(snapshot.data.resources.gold,7);assert.equal(snapshot.data.gm_private,'Hidden patron hook');assert.equal(snapshot.data.location,'Old office');assert.deepEqual(snapshot.data.inventory,[{name:'Keepsake'}]);const metadata=f.projection.readActor('c','pc');assert.equal(metadata.data,undefined);assert.equal(JSON.stringify(metadata).includes('Hidden patron'),false);snapshot.data.inventory[0].name='Edited returned value';assert.equal(f.projection.readActorSnapshot('c','pc').data.inventory[0].name,'Keepsake');
});
test('canonical death overrides stale active character data and preserves receipt replay without live source grants',t=>{
  const f=fixture(t),sources=f.death(),faces=[1,12],outcome=f.actions.resolveIncomingDeath('c','attack',{...f.options,rng:()=>faces.shift()});assert.equal(outcome.result,'dead');f.reopen();assert.equal(f.projection.readActor('c','pc').status,'dead');assert.equal(f.projection.readActorSnapshot('c','pc').status,'dead');assert.equal(f.authority.revalidate(sources.choice),false);assert.throws(()=>f.authority.authenticate(f.event('choice')));assert.deepEqual(f.actions.resolveIncomingDeath('c','attack',{...f.options,rng(){throw new Error('No reroll');}}),outcome);
});
test('canonical Avoid Death keeps unconscious status and permanent Hope scar despite a stale healthy sheet',t=>{
  const f=fixture(t);f.death('avoid_death');const outcome=f.actions.resolveIncomingDeath('c','attack',{...f.options,rng:()=>2});f.reopen();const snapshot=f.projection.readActorSnapshot('c','pc');assert.equal(outcome.result,'unconscious');assert.equal(snapshot.data.death_state.status,'unconscious');assert.equal(snapshot.data.resources.hope_max,5);assert.equal(snapshot.data.resources.hp.current,6);assert.equal(snapshot.data.resources.stress.current,3);
});
test('missing native lifecycle and incomplete historical death migration cannot create healthy defaults',t=>{
  const missing=fixture(t,{bootstrap:false});assert.throws(()=>missing.projection.readActorSnapshot('c','pc'),/no healthy defaults/);assert.throws(()=>missing.authority.authenticate(missing.event('attempt')));
  for(const change of [c=>c.status='dead',c=>c.data.death_state={request:'old-native-death',status:'unconscious'},c=>c.data.level=3]){const f=fixture(t);f.editSheet(change);assert.throws(()=>f.projection.readActorSnapshot('c','pc'),/migration or identity review/);}
  const zero=fixture(t,{cap:0});assert.throws(()=>zero.projection.readActorSnapshot('c','pc'),/no healthy defaults/);
});
test('owner and campaign changes in the native repository revoke projected source authority',t=>{
  for(const change of [c=>c.owner_user_id='other',c=>c.guild_id='other']){const f=fixture(t),source=f.authority.authenticate(f.event('attempt'));f.editSheet(change);assert.equal(f.authority.revalidate(source),false);assert.throws(()=>f.projection.readActorSnapshot('c','pc'));}
});
test('closed native registration stays closed and cannot be revived by an active gameplay profile',t=>{
  const f=fixture(t),{revision,controlRevision,...actor}=f.scenes.readers.readActor('c','pc');f.scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'close-control',records:[{kind:'actor',data:{...actor,status:'closed'},expectedRevision:Number(revision)}]},{check:()=>{}});assert.equal(f.projection.readActor('c','pc').status,'closed');assert.throws(()=>f.projection.readActorSnapshot('c','pc'));assert.equal(f.actions.readPcLife('c','pc').life.status,'active');
});
test('metadata projection cannot mix an earlier owner record with a later canonical owner snapshot',t=>{
  const f=fixture(t),control=f.scenes.readers.readActor('c','pc');let calls=0;const readers={...f.scenes.readers,readActor(c,id){return ++calls===1?{...control,ownerUserId:'other',controllerUserId:'other'}:f.scenes.readers.readActor(c,id);}},projection=createCanonicalActorReaders({sceneStore:{readers},actionStore:f.actions,characterRepository:{getCharacter:()=>({id:'pc',guild_id:'c',owner_user_id:'u',status:'active',data:f.data})}});assert.throws(()=>projection.readActor('c','pc'),/control changed during projection/);
});

test('conversation control requires current ownership but no native resource bootstrap',t=>{
  const f=fixture(t,{bootstrap:false}),conversation=createSourceAuthority({...f.projection.readers,readActor:f.projection.readConversationActor});
  const source=conversation.authenticate(f.event('attempt'));
  assert.equal(f.projection.readConversationActor('c','pc').status,'active');
  assert.equal(f.projection.readActorName('c','pc'),'Mira');
  assert.equal(JSON.stringify(source).includes('Hidden patron'),false);
  assert.equal(JSON.stringify(f.projection.readActorName('c','pc')).includes('Hidden patron'),false);
  assert.equal(f.actions.readPcLife('c','pc'),null);
  assert.throws(()=>f.authority.authenticate(f.event('attempt')));
  f.editSheet(c=>c.owner_user_id='other');assert.equal(conversation.revalidate(source),false);
});
test('native death revokes mechanical effects while registered owner conversation remains authorized',t=>{
  const f=fixture(t),sources=f.death(),faces=[1,12];f.actions.resolveIncomingDeath('c','attack',{...f.options,rng:()=>faces.shift()});
  const conversation=createSourceAuthority({...f.projection.readers,readActor:f.projection.readConversationActor});
  assert.equal(conversation.authenticate(f.event('attempt')).principal,'u');
  assert.equal(f.projection.readActor('c','pc').status,'dead');assert.equal(f.authority.revalidate(sources.choice),false);
  f.editSheet(c=>c.guild_id='other');assert.throws(()=>conversation.authenticate(f.event('attempt')));
});

test('conversation name projection returns only the current public NPC display name',t=>{
  const f=fixture(t,{bootstrap:false});
  f.scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'npc-name',records:[{kind:'actor',data:{id:'guide',campaignId:'c',sceneId:'s',kind:'npc',status:'active',name:'the guide'},expectedRevision:null}]},{check:()=>{}});
  assert.equal(f.projection.readActorName('c','guide'),'the guide');
  assert.equal(f.projection.readActorName('c','pc'),'Mira');
});

// Owner direction: no mechanical ammunition tracking or reload operation.
test('equipment rejects the removed ammunition reload operation',t=>{
 const x=weaponSwapFixture(t,{pressure:'calm'}),{f}=x;
 f.editSheet(row=>{row.data.inventory=[{id:'blade',name:'Service Pistol',weapon_slot:'primary',hands:1,tier:1,equipped:true,trait:'Finesse',range:'Far',damage_die:6,damage_modifier:2,damage_type:'physical'}];});
 const {incomingItemId,outgoingItemId,...base}=x.input;
 const before=f.actions.readPcLife('c','pc').life;
 assert.throws(()=>f.actions.previewWeaponSwap({...base,reloadItemId:'blade'},x.options()),/Exact owned equipment change terms/);
 assert.deepEqual(f.actions.readPcLife('c','pc').life,before);
 assert.equal(Object.hasOwn(f.projection.readCharacterExport('c','pc').data.inventory[0],'ammo'),false);
});

// SRD 2.0 p. 8: recall marks the incoming card's exact printed Stress cost.
const recallCatalog=createDomainCardCatalog(new URL('../../../content/CARDS/domain_cards.json',import.meta.url));
const recallCards=[
 {name:'Jinx',active:false,domain:'Hex',level:1,recall_cost:0},
 {name:'Sympathetic Thread',active:true,domain:'Hex',level:1},
 {name:'Salt Circle',active:true,domain:'Hex',level:1},
 {name:'Deft Maneuvers',active:true,domain:'Bone',level:1},
 {name:'I See It Coming',active:true,domain:'Bone',level:1},
 {name:'Untouchable',active:true,domain:'Bone',level:1}
];
function recallFixture(t,{cards=recallCards,domains=['Hex','Bone'],pressure='pressured',armorMax=3}={}){
 const x=weaponSwapFixture(t,{pressure,armorMax}),{f}=x;
 f.editSheet(row=>{row.data.domain_cards=structuredClone(cards);row.data.domains=domains;});
 const {incomingItemId,outgoingItemId,...base}=x.input;
 const input={...base,recallCard:'Jinx',vaultCard:'Sympathetic Thread'},options=()=>({...x.options(),catalog:recallCatalog});
 return {...x,input,options};
}
test('paid domain recall uses printed cost not imported metadata, swaps full loadout and persists',t=>{
 const x=recallFixture(t),{f,input}=x,old=f.projection.readActorSnapshot('c','pc').data;
 const preview=f.actions.previewWeaponSwap(input,x.options());
 assert.equal(preview.terms.stressCost,1);
 assert.equal(preview.terms.loadout.source.feature,'domain:hex:jinx');
 assert.deepEqual(preview.terms.loadout.before,recallCards);
 assert.deepEqual(f.projection.readActorSnapshot('c','pc').data,old);
 assert.throws(()=>f.actions.previewWeaponSwap({...input,vaultCard:null},x.options()),/one active card/);
 assert.throws(()=>f.actions.commitWeaponSwap(input,'weapon-choice',x.options()),/delivered weapon swap choice/);
 x.accept(preview.termsHash);
 const receipt=f.actions.commitWeaponSwap(input,'weapon-choice',x.options());
 assert.equal(receipt.kind,'native_domain_recall');assert.equal(receipt.stressCost,1);
 f.reopen();
 assert.deepEqual(f.actions.commitWeaponSwap(input,'weapon-choice',x.options()),receipt);
 const after=f.projection.readCharacterExport('c','pc').data;
 assert.deepEqual(after.domain_cards.map(c=>c.active),[true,false,true,true,true,true]);
 assert.deepEqual(after.inventory,old.inventory);
 assert.equal(after.resources.stress.current,old.resources.stress.current+1);
 assert.throws(()=>f.actions.previewWeaponSwap(input,x.options()),/vaulted card/);
});
test('recall rejects unknown cards, inaccessible domains, stale costs and insufficient Stress',t=>{
 const x=recallFixture(t),{f,input}=x;
 assert.throws(()=>f.actions.previewWeaponSwap({...input,recallCard:'Invented'},x.options()),/vaulted card/);
 const preview=f.actions.previewWeaponSwap(input,x.options());x.accept(preview.termsHash);
 const changed={...x.options(),catalog:{findRecallCard:(d,n)=>{const p=recallCatalog.findRecallCard(d,n);return p&&{...p,recallCost:2};}}};
 assert.throws(()=>f.actions.commitWeaponSwap(input,'weapon-choice',changed),/differs from the delivered choice/);
 assert.deepEqual(f.projection.readActorSnapshot('c','pc').data.domain_cards,recallCards);
 f.editSheet(row=>row.data.domains=['Bone']);
 assert.throws(()=>f.actions.previewWeaponSwap(input,x.options()),/source-owned Recall Cost/);
 const expensive=recallFixture(t,{cards:[{name:'Jinx',active:false}],domains:['Hex']});
 const options={...expensive.options(),catalog:{findRecallCard:()=>({domain:'HEX',level:1,recallCost:4})}};
 assert.throws(()=>expensive.f.actions.previewWeaponSwap({...expensive.input,vaultCard:null},options),/capacity/);
});
test('SRD zero-cost recall with a vacant slot has no Stress cost even under pressure',t=>{
 const x=recallFixture(t,{cards:[{name:'Deft Maneuvers',domain:'Bone',level:1,active:false}],domains:['Bone']}),{f}=x;
 const input={...x.input,recallCard:'Deft Maneuvers',vaultCard:null},preview=f.actions.previewWeaponSwap(input,x.options()),life=f.actions.readPcLife('c','pc').life;
 assert.equal(preview.terms.stressCost,0);assert.match(preview.terms.loadout.source.sourceRef,/content\/SRD\/71-domain-03-bone.md#page=\d+/);
 x.accept(preview.termsHash);f.actions.commitWeaponSwap(input,'weapon-choice',x.options());
 assert.deepEqual(f.actions.readPcLife('c','pc').life,life);
 assert.equal(f.projection.readActorSnapshot('c','pc').data.domain_cards[0].active,true);
});
test('SRD p. 72: an owner-confirmed Mnemonic recall consumes the equipped waiver once per scene',t=>{
 const cards=recallCards.map(card=>card.name==='Salt Circle'?{...card,active:false}:card);
 const x=recallFixture(t,{cards,armorMax:4}),{f}=x;
 const input={...x.input,recallWaiver:'armor'};
 const life=f.actions.readPcLife('c','pc').life;
 assert.throws(()=>f.actions.previewWeaponSwap(input,x.options()),/equipped once-per-scene/);
 f.editSheet(row=>{
  row.data.inventory.push({id:'robes',name:'Enchanter’s Robes',category:'armor',equipped:true,tier:2});
  row.data.thresholds={major:11,severe:22};
 });
 assert.equal(f.actions.previewWeaponSwap(x.input,x.options()).terms.stressCost,1);
 const plan=f.actions.previewWeaponSwap(input,x.options());
 assert.equal(plan.terms.stressCost,0);
 assert.equal(plan.terms.loadout.sceneRecallWaiver.itemId,'robes');
 assert.throws(()=>f.actions.commitWeaponSwap(input,'weapon-choice',x.options()),/delivered weapon swap choice/);
 x.accept(plan.termsHash);
 assert.throws(()=>f.actions.commitWeaponSwap(x.input,'weapon-choice',x.options()),/differs from the delivered choice/);
 const receipt=f.actions.commitWeaponSwap(input,'weapon-choice',x.options());
 assert.equal(receipt.stressCost,0);
 assert.deepEqual(f.actions.readPcLife('c','pc').life,life);
 f.reopen();
 assert.deepEqual(f.actions.commitWeaponSwap(input,'weapon-choice',x.options()),receipt);
 const second={...input,recallCard:'Salt Circle',vaultCard:'Jinx'};
 assert.throws(()=>f.actions.previewWeaponSwap(second,x.options()),/equipped once-per-scene/);
 assert.equal(f.actions.previewWeaponSwap({...x.input,recallCard:'Salt Circle',vaultCard:'Jinx'},x.options()).terms.stressCost,1);
});

test('SRD pp. 52, 53, 80 and 84: consumed trait and Evasion bonuses expire at an effective rest',t=>{
 const x=weaponSwapFixture(t),{f}=x;
 f.editSheet(row=>{
  row.data.traits={Agility:1,Finesse:2};
  row.data.evasion=10;
  row.data.inventory=[{id:'potion',name:'Major Stride Potion',category:'consumable',quantity:3},
   {id:'featherstep',name:'Featherstep Potion',category:'consumable',quantity:1}];
 });
 f.actions.fear.initialize('c',0,{check(){}});
 const message=(id,text,origin)=>{
  f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'evidence-'+id,records:[{
   kind:'message',expectedRevision:null,data:{id,campaignId:'c',userId:'u',channelId:'private',deleted:false,text,...(origin?{origin}:{})}
  }]},{check(){}});
  return f.authority.authenticate(f.event(id));
 };
 const agility=()=>f.projection.readActorSnapshot('c','pc').data.traits.Agility;
 const evasion=()=>f.projection.readActorSnapshot('c','pc').data.evasion;
 const dose=(id,item='potion')=>{
  const source=message('drink-'+id,'I drink the potion.');
  const choice=message('choose-'+id,'Confirm this potion.','discord_component');
  const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,consumeItemId:item,amount:null};
  const plan=f.actions.previewWeaponSwap(input,x.options());
  assert.deepEqual(plan.terms.restBonus,item==='potion'?{attribute:'agility',amount:1}:{attribute:'evasion',amount:2,level:2});
  const options=()=>({...x.options(),readEquipmentChoice:()=>({
   decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:plan.termsHash
  })});
  const result=f.actions.commitWeaponSwap(input,'choose-'+id,options());
  return ()=>assert.deepEqual(f.actions.commitWeaponSwap(input,'choose-'+id,options()),result);
 };
 const rest=(id,requested,interrupted)=>{
  const terms={campaignId:'c',sceneId:'s',restRef:id,requested};
  const source=message('rest-'+id,restChoiceText(terms,[]),'discord_component');
  const gm={id:'gm',revision:'1',campaign:'c',scene:'s'};
  return f.actions.settlePartyRest({...terms,interrupted,gmSourceRef:'gm',gmSourceRevision:'1',
   choices:[{actorId:'pc',moves:[],sourceRef:source.id,sourceRevision:source.revision}]},{
   ...x.options(),readMessage:f.scenes.readers.readMessage,rng:()=>1,
   gmSourceAuthority:{inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true}
  });
 };
 const reader=()=>createRollTermsReader({
  readActorSnapshot:f.projection.readActorSnapshot,readMandatoryRefs:()=>[],inspectModifier:()=>null,
  readTraitConsumableModifier:f.actions.readTraitConsumableModifier
 });
 const source=message('roll','I move quickly.');
 const rollTerms={id:'agility-roll',revision:'1',campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,
  sourceRevision:source.revision,status:'accepted',difficulty:12,stakes:'Reach the ledge.',trait:'Agility',modifierRefs:[]};
 assert.equal(reader().inspect(source,rollTerms).modifier,1);
 const replay=dose('one');
 dose('two');
 dose('feather','featherstep');
 assert.equal(agility(),3);
 assert.equal(evasion(),12);
 assert.equal(reader().inspect(source,rollTerms).modifier,3);
 assert.equal(reader().inspect(source,{...rollTerms,trait:'Finesse'}).modifier,2);
 assert.equal(f.readCharacter('pc').data.traits.Agility,1);
 // SRD pp. 52-53,80,84: exporting must not make expiring bonuses permanent.
 const exportBefore=f.projection.readCharacterExport('c','pc').data;
 assert.equal(exportBefore.traits.Agility,1);assert.equal(exportBefore.evasion,10);
 assert.equal(exportBefore.equipment_effects.executionAuthority,false);assert.equal(exportBefore.equipment_effects.originActorId,'pc');assert.deepEqual(exportBefore.equipment_effects.effects.map(v=>[v.kind,v.name]),[['until_rest','Major Stride Potion'],['until_rest','Major Stride Potion'],['until_rest','Featherstep Potion']]);assert.equal(new Set(exportBefore.equipment_effects.effects.map(v=>v.sourceRef)).size,3);
 assert.equal(f.projection.readActorSnapshot('c','pc').data.equipment_effects,undefined);
 assert.equal(agility(),3);assert.equal(evasion(),12);assert.equal(exportBefore.inventory.length,1);assert.equal(exportBefore.inventory[0].quantity,1);
 f.reopen();
 assert.deepEqual(f.projection.readCharacterExport('c','pc').data,exportBefore);
 replay();
 assert.equal(agility(),3);
 assert.equal(rest('interruption','short',true).result,'none');
 assert.equal(agility(),3);
 assert.equal(evasion(),12);
 assert.equal(rest('short','short',false).result,'short');
 assert.equal(f.projection.readCharacterExport('c','pc').data.equipment_effects,undefined);
 assert.equal(agility(),1);
 assert.equal(evasion(),10);
 dose('three');
 assert.equal(agility(),2);
 assert.equal(rest('long','long',true).result,'short');
 assert.equal(agility(),1);
 assert.equal(f.projection.readActorSnapshot('c','pc').data.inventory.length,0);
});

test('an Avoid Death survivor who wakes with full marked HP can drink a healing potion',t=>{
 const x=weaponSwapFixture(t),{f}=x;
 f.editSheet(row=>{row.data.inventory=[{id:'healing',name:'Health Potion',category:'consumable',quantity:1}];});
 f.death('avoid_death');
 f.actions.resolveIncomingDeath('c','attack',{...f.options,rng:()=>12});
 const {incomingItemId,outgoingItemId,...base}=x.input;
 const use={...base,consumeItemId:'healing',amount:null};
 assert.throws(()=>f.actions.previewWeaponSwap(use,x.options()),/owner state/);
 f.actions.fear.initialize('c',0,{check(){}});
 const terms={campaignId:'c',sceneId:'s',restRef:'wake',requested:'long'};
 f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'wake-confirmation',records:[{
  kind:'message',expectedRevision:null,data:{id:'rest-choice',campaignId:'c',userId:'u',channelId:'private',deleted:false,
   text:restChoiceText(terms,[]),origin:'discord_component'}
 }]},{check(){}});
 const owner=f.authority.authenticate(f.event('rest-choice'));
 const gm={id:'gm',revision:'1',campaign:'c',scene:'s'};
 const options=()=>({...x.options(),readMessage:f.scenes.readers.readMessage,rng:()=>2});
 f.actions.settlePartyRest({...terms,interrupted:false,gmSourceRef:'gm',gmSourceRevision:'1',
  choices:[{actorId:'pc',moves:[],sourceRef:owner.id,sourceRevision:owner.revision}]},{
  ...options(),gmSourceAuthority:{inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true}
 });
 const before=f.actions.readPcLife('c','pc');
 assert.equal(before.life.deathState.status,'recovered');
 assert.deepEqual(before.defenses.hp,{current:6,max:6});
 x.accept(f.actions.previewWeaponSwap(use,options()).termsHash);
 const receipt=f.actions.commitWeaponSwap(use,'weapon-choice',options());
 assert.equal(receipt.consumable.effects.hp.delta,-3);
 assert.equal(f.projection.readActorSnapshot('c','pc').data.resources.hp.current,3);
});

// SRD pp. 8, 52, 74: Attuned is a coupled equipment/loadout change, not a forced owner decision.
test('Attuned equip atomically vaults the selected card and changes thresholds and capacity',t=>{
 const x=weaponSwapFixture(t,{pressure:'calm',level:8,armorMax:3}),{f}=x;
 f.editSheet(row=>{
  row.data.domain_cards=structuredClone(recallCards);
  row.data.domains=['Hex','Bone'];
  row.data.inventory=[{name:'Leather Armor',category:'armor',id:'leather',tier:1,equipped:true},
   {name:'Rune-Forged Exosuit',category:'armor',id:'exosuit',tier:4,equipped:false,storage:'stowed',marked_slots:2}];
  row.data.thresholds={major:14,severe:21};row.data.evasion=10;
 });
 const {incomingItemId,outgoingItemId,...base}=x.input,input={...base,armorItemId:'exosuit',vaultCard:'Sympathetic Thread'};
 const options=()=>({...x.options(),catalog:recallCatalog});
 const before=f.projection.readActorSnapshot('c','pc').data;
 assert.throws(()=>f.actions.previewWeaponSwap({...base,armorItemId:'exosuit'},options()),/Choose one active card/);
 assert.throws(()=>f.actions.previewWeaponSwap({...input,vaultCard:'Jinx'},options()),/Choose one active card/);
 const plan=f.actions.previewWeaponSwap(input,options());
 assert.equal(plan.terms.armorLoadout.after.filter(c=>c.active).length,4);
 assert.equal(plan.terms.stressCost,0);
 assert.deepEqual(f.projection.readActorSnapshot('c','pc').data,before);
 x.accept(plan.termsHash);
 assert.throws(()=>f.actions.commitWeaponSwap({...input,vaultCard:'Salt Circle'},'weapon-choice',options()),/differs from the delivered choice/);
 const saved=f.actions.commitWeaponSwap(input,'weapon-choice',options());
 assert.equal(saved.kind,'native_armor_change');
 assert.equal(saved.inventoryAfter.find(i=>i.id==='exosuit').equipped,true);
 assert.equal(saved.loadouts[0].after.find(c=>c.name==='Sympathetic Thread').active,false);
 f.reopen();
 assert.deepEqual(f.actions.commitWeaponSwap(input,'weapon-choice',options()),saved);
 const data=f.projection.readActorSnapshot('c','pc').data;
 assert.deepEqual(data.thresholds,{major:24,severe:51});
 assert.deepEqual(data.resources.armor,{current:2,max:7});
 assert.equal(data.domain_cards.filter(c=>c.active).length,4);
 assert.throws(()=>f.actions.previewWeaponSwap({...base,recallCard:'Jinx',vaultCard:null},options()),/one active card/);
 const recall=f.actions.previewWeaponSwap({...base,recallCard:'Jinx',vaultCard:'Salt Circle'},options());
 assert.equal(recall.terms.loadout.after.filter(c=>c.active).length,4);
 assert.equal(recall.terms.stressCost,1);
 // Use the ordinary rest settlement path; a fifth card cannot bypass Attuned.
 f.actions.fear.initialize('c',0,{check(){}});
 const terms={campaignId:'c',sceneId:'s',restRef:'attuned-rest',requested:'long'};
 const five=recallCards.filter(c=>c.active).map(c=>c.name);
 f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'attuned-rest-choice',records:[{
  kind:'message',expectedRevision:null,data:{id:'attuned-rest',campaignId:'c',userId:'u',channelId:'private',deleted:false,text:restChoiceText(terms,[],false,five),origin:'discord_component'}
 }]},{check(){}});
 const owner=f.authority.authenticate(f.event('attuned-rest')),gm={id:'gm',revision:'1',campaign:'c',scene:'s'};
 assert.throws(()=>f.actions.settlePartyRest({...terms,interrupted:false,gmSourceRef:'gm',gmSourceRevision:'1',choices:[{actorId:'pc',moves:[],loadout:five,sourceRef:owner.id,sourceRevision:owner.revision}]},{
  ...options(),readMessage:f.scenes.readers.readMessage,rng(){throw Error('invalid rest must not draw');},
  gmSourceAuthority:{inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true}
 }),/up to 4 unique already owned/);
 assert.equal(f.projection.readActorSnapshot('c','pc').data.domain_cards.filter(c=>c.active).length,4);
});

// SRD 2.0 p. 73: Reinforced tracks the last marked Armor Slot using existing native equipment, damage and rest state.
test('Reinforced Armor raises thresholds after the last slot is marked and loses the bonus on repair',t=>{
 const x=weaponSwapFixture(t,{pressure:'calm',level:2,armorMax:3}),{f}=x;
 f.editSheet(row=>{row.data.inventory=[{id:'leather',name:'Leather Armor',category:'armor',tier:1,equipped:true},{id:'irontree',name:'Irontree Breastplate Armor',category:'armor',tier:2,equipped:false,storage:'stowed',marked_slots:3}];row.data.thresholds={major:8,severe:15};row.data.evasion=10;});
 const {incomingItemId,outgoingItemId,...base}=x.input,input={...base,armorItemId:'irontree'},plan=f.actions.previewWeaponSwap(input,x.options());x.accept(plan.termsHash);f.actions.commitWeaponSwap(input,'weapon-choice',x.options());
 const snapshot=()=>f.projection.readActorSnapshot('c','pc').data;
 assert.deepEqual(snapshot().thresholds,{major:11,severe:22});assert.deepEqual(snapshot().resources.armor,{current:3,max:4});
 const sources=Object.fromEntries(['attempt','armor'].map(id=>[id,f.authority.authenticate(f.event(id))])),attack={id:'reinforced-hit',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:'saved-hit',resultHash:'native-hit',termsHash:'native-terms',sourceRef:sources.attempt.id,sourceRevision:sources.attempt.revision,damage:10,major:11,severe:22,defenses:{resistance:'none',armorReduction:1,armorAllowed:true}},armor={id:'armor',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:attack.id,actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:attack.resultRef,resultHash:attack.resultHash,termsHash:attack.termsHash,sourceRef:sources.armor.id,sourceRevision:sources.armor.revision,useArmor:true};
 const damage=f.actions.commitIncomingDamage({campaignId:'c',attackRef:attack.id,expectedRevision:f.actions.readPcDefenses('c','pc').revision},{check(){},readAttack:()=>attack,readArmorChoice:()=>armor});
 assert.equal(damage.outcome.hpMarks,0);assert.deepEqual(snapshot().thresholds,{major:13,severe:24});assert.deepEqual(snapshot().resources.armor,{current:4,max:4});
 f.reopen();assert.deepEqual(snapshot().thresholds,{major:13,severe:24});
 // SRD p. 73: the export retains the marked slots and printed baseline;
 // the same native projection reapplies Reinforced rather than persisting +2.
 const exported=f.projection.readCharacterExport('c','pc').data;
 assert.deepEqual(exported.thresholds,{major:11,severe:22});assert.deepEqual(exported.resources.armor,{current:4,max:4});
 f.actions.fear.initialize('c',0,{check(){}});const terms={campaignId:'c',sceneId:'s',restRef:'repair-irontree',requested:'short'};
 f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'rest-repair',records:[{kind:'message',expectedRevision:null,data:{id:'repair-choice',campaignId:'c',userId:'u',channelId:'private',deleted:false,text:restChoiceText(terms,['armor']),origin:'discord_component'}}]},{check(){}});
 const owner=f.authority.authenticate(f.event('repair-choice')),gm={id:'gm',revision:'1',campaign:'c',scene:'s'};
 f.actions.settlePartyRest({...terms,interrupted:false,gmSourceRef:'gm',gmSourceRevision:'1',choices:[{actorId:'pc',moves:['armor'],sourceRef:owner.id,sourceRevision:owner.revision}]},{...x.options(),readMessage:f.scenes.readers.readMessage,rng:()=>1,gmSourceAuthority:{inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true}});
 assert.deepEqual(snapshot().thresholds,{major:11,severe:22});assert.equal(snapshot().resources.armor.current,1);assert.deepEqual(f.readCharacter('pc').data.thresholds,{major:8,severe:15});
});

test('SRD pp. 52, 53, 79 and 80: carried and consumed downtime entitlements share rest selection and expiry',t=>{
 const x=weaponSwapFixture(t),{f}=x;
 f.editSheet(row=>{row.data.inventory=[{id:'pendant',name:"Timekeeper's Pendant",category:'item',quantity:1},{id:'potion',name:'Potion of Stability',category:'consumable',quantity:2}];});
 f.actions.fear.initialize('c',0,{check(){}});
 const message=(id,text,origin)=>{
  f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'evidence-'+id,records:[{
   kind:'message',expectedRevision:null,data:{id,campaignId:'c',userId:'u',channelId:'private',deleted:false,text,...(origin?{origin}:{})}
  }]},{check(){}});
  return f.authority.authenticate(f.event(id));
 };
 const gm={id:'gm',revision:'1',campaign:'c',scene:'s'};
 const opts=()=>({...x.options(),readMessage:f.scenes.readers.readMessage,rng:()=>1,
  gmSourceAuthority:{inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true}});
 const terms={campaignId:'c',sceneId:'s',requested:'short',gmSourceRef:'gm',gmSourceRevision:'1'};
 const limit=()=>f.actions.previewPartyRestWindow(terms,opts()).actors[0].moveEntitlement?.limit??2;
 const dose=id=>{
  const source=message('drink-'+id,'I drink a Potion of Stability.'),choice=message('choose-'+id,'Confirm this potion.','discord_component');
  const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,consumeItemId:'potion',amount:null};
  const plan=f.actions.previewWeaponSwap(input,opts());
  assert.deepEqual(plan.terms.restBonus,{attribute:'downtime_moves',amount:1});
  const useOptions=()=>({...opts(),readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:plan.termsHash}),rng(){throw Error('Stability needs no dice');}});
  const result=f.actions.commitWeaponSwap(input,'choose-'+id,useOptions());
  return ()=>assert.deepEqual(f.actions.commitWeaponSwap(input,'choose-'+id,useOptions()),result);
 };
 const rest=(id,moves,interrupted=false,requested='short')=>{
  const input={...terms,restRef:id,requested,interrupted};
  const source=message('rest-'+id,restChoiceText(input,moves),'discord_component');
  return f.actions.settlePartyRest({...input,choices:[{actorId:'pc',moves,sourceRef:source.id,sourceRevision:source.revision}]},opts());
 };
 assert.equal(limit(),3);
 assert.throws(()=>rest('too-many',['hp','hp','hp','hp']),/entitlement/);
 const replay=dose('one');dose('two');assert.equal(limit(),5);
 f.reopen();replay();assert.equal(limit(),5);
 assert.equal(rest('interrupted',['hp','stress','prepare','prepare','armor'],true).result,'none');assert.equal(limit(),5);
 const result=rest('complete',['hp','stress','prepare','prepare','armor']);
 assert.equal(result.actors[0].moveEntitlement.limit,5);assert.deepEqual(result.dice,[1,1,1,1]);assert.equal(limit(),3);
 assert.equal(result.actors[0].after.defenses.hp.current,2);assert.equal(result.actors[0].after.life.stress.current,0);
 f.reopen();assert.equal(limit(),3);
 assert.equal(f.projection.readActorSnapshot('c','pc').data.inventory.length,1);
 assert.throws(()=>rest('expired',['hp','hp','hp','hp']),/entitlement/);
 assert.equal(rest('pendant-again',['hp','hp','prepare']).actors[0].moveEntitlement.limit,3);
});

test('SRD pp. 48,54,72-74 Enchanted thresholds follow the verified Spellcast trait, inventory and effective rest',t=>{
 const x=weaponSwapFixture(t,{pressure:'calm',level:2,armorMax:3}),{f}=x;
 f.editSheet(row=>{
  row.data.class='Sorcerer';row.data.subclass='Primal Origin';row.data.traits={Agility:1,Instinct:2};row.data.evasion=10;row.data.thresholds={major:8,severe:15};
  row.data.inventory=[{id:'leather',name:'Leather Armor',category:'armor',tier:1,equipped:true},{id:'robes',name:'Improved Mage Robes',category:'armor',tier:2,equipped:false,storage:'stowed'},{id:'potion',name:'Major Attune Potion',category:'consumable',quantity:1}];
 });
 const {incomingItemId,outgoingItemId,...base}=x.input,swap={...base,armorItemId:'robes'};
 const preview=f.actions.previewWeaponSwap(swap,x.options());x.accept(preview.termsHash);f.actions.commitWeaponSwap(swap,'weapon-choice',x.options());
 const data=()=>f.projection.readActorSnapshot('c','pc').data;
 assert.deepEqual(data().thresholds,{major:10,severe:19});
 const message=(id,text,origin)=>{
  f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'evidence-'+id,records:[{kind:'message',expectedRevision:null,data:{id,campaignId:'c',userId:'u',channelId:'private',deleted:false,text,...(origin?{origin}:{})}}]},{check(){}});
  return f.authority.authenticate(f.event(id));
 };
 const source=message('drink-attune','I drink my Major Attune Potion.'),choice=message('choose-attune','Confirm potion.','discord_component');
 const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,consumeItemId:'potion',amount:null};
 const plan=f.actions.previewWeaponSwap(input,x.options()),options=()=>({...x.options(),readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:plan.termsHash})});
 f.actions.commitWeaponSwap(input,'choose-attune',options());assert.deepEqual(data().thresholds,{major:11,severe:20});
 f.reopen();assert.deepEqual(data().thresholds,{major:11,severe:20});
 f.actions.fear.initialize('c',0,{check(){}});
 const terms={campaignId:'c',sceneId:'s',restRef:'enchanted-rest',requested:'short'},rest=message('rest-enchanted',restChoiceText(terms,[]),'discord_component'),gm={id:'gm',revision:'1',campaign:'c',scene:'s'};
 f.actions.settlePartyRest({...terms,interrupted:false,gmSourceRef:'gm',gmSourceRevision:'1',choices:[{actorId:'pc',moves:[],sourceRef:rest.id,sourceRevision:rest.revision}]},{...x.options(),readMessage:f.scenes.readers.readMessage,rng:()=>1,gmSourceAuthority:{inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true}});
 assert.deepEqual(data().thresholds,{major:10,severe:19});
 assert.deepEqual(f.readCharacter('pc').data.thresholds,{major:8,severe:15});
});

// SRD pp. 55-69,72: weapon stat features use the same canonical equipment/Armor projection.
test('equipped weapon stat changes share canonical Armor slots, thresholds and replay',async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const x=weaponSwapFixture(t,{pressure:'calm',armorMax:3,level:2}),{f}=x;
 const item=(name,id,equipped)=>({...inventoryExchangeCatalog(name),id,equipped});
 f.editSheet(row=>{row.data={...row.data,traits:{Agility:0,Finesse:2},evasion:12,thresholds:{major:8,severe:15},inventory:[item('Leather Armor','armor',true),item('Dagger','blade',true),item('Round Shield','sling',false),item('Fighting Cloak','shield',true)]};row.data.thresholds={major:10,severe:17};});
 // Leather Armor tier 1 thresholds 6/13 + level 2 + Padded 2; score 3.
 const input={...x.input,outgoingItemId:'shield'},before=f.projection.readActorSnapshot('c','pc').data;
 assert.equal(before.thresholds.major,10);assert.equal(before.resources.armor.max,3);
 const plan=f.actions.previewWeaponSwap(input,x.options());assert.equal(plan.terms.weaponAttributes.after.armor,1);
 assert.equal(plan.terms.weaponAttributes.before.major,2);
 x.accept(plan.termsHash);const receipt=f.actions.commitWeaponSwap(input,'weapon-choice',x.options());
 const after=f.projection.readActorSnapshot('c','pc').data;assert.deepEqual(after.thresholds,{major:8,severe:15});assert.deepEqual(after.resources.armor,{current:0,max:4});
 f.reopen();assert.deepEqual(f.actions.commitWeaponSwap(input,'weapon-choice',x.options()),receipt);
 assert.deepEqual(f.projection.readActorSnapshot('c','pc').data,after);
});
test('weapon attribute source covers every printed tier and capped Armor Score',async()=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const {weaponStaticAttributes,weaponArmorSlotChange}=await import('../../src/v2/rules/weapon-static-attributes.js');
 const {acquiredWeaponEquipQualified,pcWeaponDamage,sheetWeapons}=await import('../../src/v2/rules/pc-attack.js');
 const item=name=>({...inventoryExchangeCatalog(name),id:name,equipped:true});
 for(const [prefix,tier] of [['',1],['Improved ',2],['Advanced ',3],['Legendary ',4]]){
  for(const [name,expected] of [['Round Shield',{armor:tier}],['Rune Shield',{armor:tier}],['Tower Shield',{armor:tier+1,evasion:-1}],['Fighting Cloak',{major:tier+1,severe:tier+1}],['Greatsword',{evasion:-1}],['Warhammer',{evasion:-1}],['Halberd',{traits:{Finesse:-1}}],['Longbow',{traits:{Finesse:-1}}]]){
   const w=item(prefix+name),result=weaponStaticAttributes([w],10);
   for(const [key,value] of Object.entries(expected))assert.deepEqual(result[key],value,prefix+name);
   assert.equal(acquiredWeaponEquipQualified({...w,equipped:false}),true,prefix+name);
   assert.throws(()=>weaponStaticAttributes([{...w,damage_modifier:w.damage_modifier+1}],10),/printed weapon attribute/);
   assert.equal(weaponStaticAttributes([{...w,equipped:false}],10).armor,0);
  }
 }
 for(const [name,expected] of [['Riot Shield',{armor:1}],['Spiked Shield',{armor:1}],['Segmented Staff',{armor:1}],['Enchanted Shillelagh',{armor:1}],['Labrys Axe',{armor:1}],['Bravesword',{evasion:-1,severe:3}],['Sledge Axe',{traits:{Agility:-1}}],['Severed Dragon Claw',{traits:{Agility:-1}}],['Lance',{traits:{Finesse:-1}}]]){
  const result=weaponStaticAttributes([item(name)],10);for(const [key,value] of Object.entries(expected))assert.deepEqual(result[key],value,name);
 }
 assert.deepEqual(weaponArmorSlotChange({current:12,max:12},5,0,8),{current:8,max:8});
 assert.deepEqual(weaponArmorSlotChange({current:8,max:8},0,5,8),{current:8,max:12});
 const greatsword=sheetWeapons({inventory:[item('Greatsword')]})[0];let i=0;
 assert.equal(pcWeaponDamage(greatsword,2,true,()=>[1,8,6][i++]).total,37);assert.equal(i,3);
});

test('SRD pp. 72-73,80 Magnificent settles trait-derived Armor slots on equip, consumable and effective rest',t=>{
 const x=weaponSwapFixture(t,{pressure:'calm',level:5,armorMax:3}),{f}=x;
 f.editSheet(row=>{
  row.data.traits={Agility:1,Presence:2};row.data.evasion=10;row.data.thresholds={major:11,severe:18};
  row.data.inventory=[{id:'leather',name:'Leather Armor',category:'armor',tier:1,equipped:true},{id:'finery',name:"Granminster's Finery",category:'armor',tier:3,equipped:false,storage:'stowed',marked_slots:2},{id:'potion',name:'Major Charm Potion',category:'consumable',quantity:1}];
 });
 const {incomingItemId,outgoingItemId,...base}=x.input,swap={...base,armorItemId:'finery'};
 const preview=f.actions.previewWeaponSwap(swap,x.options());assert.deepEqual(preview.terms.armorCapacity.after,{current:2,max:4});
 x.accept(preview.termsHash);f.actions.commitWeaponSwap(swap,'weapon-choice',x.options());
 const data=()=>f.projection.readActorSnapshot('c','pc').data;
 assert.deepEqual(data().resources.armor,{current:2,max:4});
 assert.deepEqual(data().thresholds,{major:16,severe:32});
 const message=(id,text,origin)=>{
  f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'evidence-'+id,records:[{kind:'message',expectedRevision:null,data:{id,campaignId:'c',userId:'u',channelId:'private',deleted:false,text,...(origin?{origin}:{})}}]},{check(){}});
  return f.authority.authenticate(f.event(id));
 };
 const source=message('drink-charm','I drink my Major Charm Potion.'),choice=message('choose-charm','Confirm potion.','discord_component');
 const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,consumeItemId:'potion',amount:null};
 const plan=f.actions.previewWeaponSwap(input,x.options()),options=()=>({...x.options(),readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:plan.termsHash})});
 const receipt=f.actions.commitWeaponSwap(input,'choose-charm',options());
 assert.deepEqual(data().resources.armor,{current:2,max:5});assert.equal(data().traits.Presence,3);
 const exported=f.projection.readCharacterExport('c','pc').data;
 assert.deepEqual(exported.resources.armor,{current:2,max:4});assert.equal(exported.traits.Presence,2);assert.deepEqual(exported.thresholds,data().thresholds);
 assert.equal(data().resources.armor.max,5);assert.equal(data().traits.Presence,3);
 f.reopen();assert.deepEqual(f.projection.readCharacterExport('c','pc').data,exported);assert.deepEqual(f.actions.commitWeaponSwap(input,'choose-charm',options()),receipt);assert.equal(data().resources.armor.max,5);
 f.actions.fear.initialize('c',0,{check(){}});
 const gm={id:'gm',revision:'1',campaign:'c',scene:'s'};
 const rest=(id,interrupted)=>{const terms={campaignId:'c',sceneId:'s',restRef:id,requested:'short'},s=message('rest-'+id,restChoiceText(terms,[]),'discord_component');return f.actions.settlePartyRest({...terms,interrupted,gmSourceRef:'gm',gmSourceRevision:'1',choices:[{actorId:'pc',moves:[],sourceRef:s.id,sourceRevision:s.revision}]},{...x.options(),readMessage:f.scenes.readers.readMessage,rng:()=>1,gmSourceAuthority:{inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true}});};
 assert.equal(rest('interrupted-finery',true).result,'none');assert.equal(data().resources.armor.max,5);
 const result=rest('complete-finery',false);assert.equal(result.actors[0].after.defenses.armorSlots.max,4);assert.equal(data().traits.Presence,2);
 f.reopen();assert.deepEqual(data().resources.armor,{current:2,max:4});
});

test('SRD pp. 72-73 Magnificent and Protective use one capped Armor pool',async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const {dynamicArmorSlotChange}=await import('../../src/v2/rules/srd-armor-profiles.js');
 const x=weaponSwapFixture(t,{pressure:'calm',armorMax:4,level:5}),{f}=x;
 const finery={id:'finery',name:"Granminster's Finery",category:'armor',tier:3,equipped:true},item=(name,id,equipped)=>({...inventoryExchangeCatalog(name),id,equipped});
 f.editSheet(row=>{row.data={...row.data,traits:{Agility:0,Presence:2,Finesse:2},evasion:12,thresholds:{major:18,severe:34},inventory:[finery,item('Dagger','blade',true),item('Round Shield','sling',false),item('Fighting Cloak','shield',true)]};});
 const input={...x.input,outgoingItemId:'shield'},plan=f.actions.previewWeaponSwap(input,x.options());
 assert.equal(plan.terms.weaponAttributes.effectiveArmorBaseScore,4);x.accept(plan.termsHash);
 const receipt=f.actions.commitWeaponSwap(input,'weapon-choice',x.options());assert.equal(f.projection.readActorSnapshot('c','pc').data.resources.armor.max,5);
 f.reopen();assert.deepEqual(f.actions.commitWeaponSwap(input,'weapon-choice',x.options()),receipt);
 const data={level:5,inventory:[finery],traits:{Presence:10}};
 assert.deepEqual(dynamicArmorSlotChange(data,{current:12,max:12},data.inventory,[{attribute:'presence',amount:-1}]),{current:11,max:11});
});

test('SRD pp. 72-73,76-77 Magnificent capacity follows acquired and removed Presence relics',t=>{
 const x=weaponSwapFixture(t,{pressure:'calm',armorMax:4,level:5}),{f}=x;
 f.editSheet(row=>{row.data.traits={Presence:2};row.data.evasion=10;row.data.thresholds={major:16,severe:32};row.data.inventory=[{id:'finery',name:"Granminster's Finery",category:'armor',tier:3,equipped:true}];row.data.resources.gold={handfuls:0,bags:1,chests:0};});
 const gm={id:'gm',revision:'1',campaign:'c',scene:'s'};
 const message=(id,text,origin)=>{f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'evidence-'+id,records:[{kind:'message',expectedRevision:null,data:{id,campaignId:'c',userId:'u',channelId:'private',deleted:false,text,...(origin?{origin}:{})}}]},{check(){}});return f.authority.authenticate(f.event(id));};
 const exchange=(id,terms)=>{const source=message(id,'I accept the exchange.'),choice=message('choose-'+id,'Confirm exchange.','discord_component');const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:'gm',gmSourceRevision:'1',exchange:terms,...(terms.kind==='loot'?{worldLotRef:'charm-lot'}:{})};const o={...x.options(),readWorldSnapshot:fixtureLot(terms,'charm-lot'),gmSourceAuthority:{inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true}};const plan=f.actions.previewWeaponSwap(input,o);return f.actions.commitWeaponSwap(input,'choose-'+id,{...o,readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:plan.termsHash})});};
 const data=()=>f.projection.readActorSnapshot('c','pc').data;
 const receipt=exchange('loot-charm',{kind:'loot',item:'Charm Relic',quantity:1,handfuls:0,subject:'cache'});assert.equal(receipt.exchange.armorCapacity.after.max,5);
 assert.equal(data().traits.Presence,3);assert.equal(data().resources.armor.max,5);
 const relic=data().inventory.find(v=>v.name==='Charm Relic');
 exchange('sell-charm',{kind:'sale',item:relic.id,quantity:1,handfuls:1,subject:'market'});
 f.reopen();assert.equal(data().traits.Presence,2);assert.equal(data().resources.armor.max,4);
});

// SRD pp. 55-56,76-77: use the real inventory, attachment and equip receipts.
test('acquired weapon attachments and equip share one canonical inventory history',async t=>{
 const x=weaponSwapFixture(t,{pressure:'calm'}),{f}=x;
 const {sheetWeapons,pcWeaponDamage,weaponAttackTraitOptions,weaponAttackActivationOptions}=await import('../../src/v2/rules/pc-attack.js');
 f.editSheet(row=>{row.data.inventory=[{id:'stone',name:'Greatstone',category:'item',quantity:1},{id:'gem',name:'Gem of Might',category:'item',quantity:1},{id:'charm',name:'Airblade Charm',category:'item',quantity:1}];row.data.resources.gold={handfuls:5,bags:0,chests:0};});
 const gm={id:'gm-exchange',revision:'1',campaign:'c',scene:'s'};
 const source=(id,origin)=>{f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'source-'+id,records:[{kind:'message',expectedRevision:null,data:{id,campaignId:'c',userId:'u',channelId:'private',deleted:false,text:id,...(origin?{origin}: {})}}]},{check(){}});return f.authority.authenticate(f.event(id));};
 const snapshot=()=>f.projection.readActorSnapshot('c','pc').data;
 function perform(label,terms){
  const original=source(label),choice=source(label+'-choice','discord_component');
  const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:original.id,sourceRevision:original.revision,...terms};
  const options=()=>({...x.options(),...(terms.exchange?{readWorldSnapshot:fixtureLot(terms.exchange,'longsword-lot')}:{}),gmSourceAuthority:{inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true}});
  const preview=f.actions.previewWeaponSwap(input,options());
  const confirmed=()=>({...options(),readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:preview.termsHash})});
  const receipt=f.actions.commitWeaponSwap(input,label+'-choice',confirmed());
  f.reopen();assert.deepEqual(f.actions.commitWeaponSwap(input,label+'-choice',confirmed()),receipt);
  return receipt;
 }
 const loot=perform('loot-longsword',{exchange:{kind:'loot',item:'Longsword',quantity:1,handfuls:0,subject:'Established treasure'},worldLotRef:'longsword-lot',gmSourceRef:gm.id,gmSourceRevision:gm.revision});
 const blade=snapshot().inventory.find(v=>v.name==='Longsword');assert.ok(blade.id.startsWith('acquired:'));assert.equal(blade.equipped,false);assert.equal(loot.kind,'native_inventory_exchange');
 for(const id of ['stone','gem','charm'])assert.equal(perform('attach-'+id,{attachItemId:id,targetItemId:blade.id}).kind,'native_equipment_attachment');
 assert.equal(snapshot().inventory.length,1);
 assert.equal(perform('equip-blade',{equipItemId:blade.id}).kind,'native_weapon_equip');
 const data=snapshot(),weapon=sheetWeapons(data).find(v=>v.name==='Longsword');assert.deepEqual(weapon.features,['Powerful']);assert.deepEqual(weaponAttackTraitOptions(data,weapon),['Strength']);assert.deepEqual(weaponAttackActivationOptions(data,weapon).map(v=>[v.range,v.limit]),[['Close',3]]);
 const faces=[2,4,7];assert.equal(pcWeaponDamage(weapon,2,false,()=>faces.shift()).total,14);assert.equal(faces.length,0);
 assert.equal(data.resources.stress.current,3);assert.deepEqual(data.resources.gold,{handfuls:5,bags:0,chests:0});assert.equal(f.readCharacter('pc').data.inventory.length,3);
});


function equipmentEventFixture(t,names){
 const x=weaponSwapFixture(t,{pressure:'calm'}),{f}=x;
 f.editSheet(row=>{row.data.inventory=names.map((name,i)=>({id:'event-'+i,name,category:'consumable',quantity:1}));row.data.evasion=10;});
 f.actions.fear.initialize('c',0,{check(){}});
 const message=(id,text,origin)=>{
  f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'event-'+id,records:[{kind:'message',expectedRevision:null,data:{id,campaignId:'c',userId:'u',channelId:'private',deleted:false,text,...(origin?{origin}:{})}}]},{check(){}});
  return f.authority.authenticate(f.event(id));
 };
 const gm={id:'gm',revision:'1',campaign:'c',scene:'s'},gmSourceAuthority={inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true};
 function dose(i,field=true,face=1){
  const declaration='I use my '+names[i]+'.',source=message('dose-'+i,declaration),choice=message('choose-dose-'+i,'Confirm.', 'discord_component');
  const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,...(field?{gmSourceRef:'gm',gmSourceRevision:'1',useItemId:'event-'+i,declaration}:{consumeItemId:'event-'+i,amount:null})};
  const o={...x.options(),gmSourceAuthority};
  const plan=f.actions.previewWeaponSwap(input,o);
  return f.actions.commitWeaponSwap(input,'choose-dose-'+i,{...o,rng:()=>face,readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:plan.termsHash})});
 }
 function rest(ref,requested,interrupted=false,moves=[]){
  const terms={campaignId:'c',sceneId:'s',restRef:ref,requested},source=message('rest-'+ref,restChoiceText(terms,moves),'discord_component');
  return f.actions.settlePartyRest({...terms,interrupted,gmSourceRef:'gm',gmSourceRevision:'1',choices:[{actorId:'pc',moves,sourceRef:source.id,sourceRevision:source.revision}]},{...x.options(),gmSourceAuthority,rng:()=>1});
 }
 function hit(ref,damage,useArmor){
  const source=message('attack-'+ref,'I face the attack.'),choiceSource=message('armor-'+ref,'I choose my defense.');
  const attack={id:ref,campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:'hit-'+ref,resultHash:'native-hit',termsHash:'native-terms',sourceRef:source.id,sourceRevision:source.revision,damage,major:8,severe:16,defenses:{resistance:'none',armorReduction:1,armorAllowed:true}};
  const armor={id:'armor-'+ref,kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:ref,actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:attack.resultRef,resultHash:attack.resultHash,termsHash:attack.termsHash,sourceRef:choiceSource.id,sourceRevision:choiceSource.revision,useArmor};
  return f.actions.commitIncomingDamage({campaignId:'c',attackRef:ref,expectedRevision:f.actions.readPcLife('c','pc').defenses.revision},{check(){},readAttack:()=>attack,readArmorChoice:()=>armor});
 }
 const snapshot=()=>f.projection.readActorSnapshot('c','pc').data;
 const active=()=>f.actions.readEquipmentUseHistory('c','pc','s','u','1').filter(v=>v.status==='active_fictional_permission').map(v=>v.name);

 return {f,dose,rest,hit,snapshot,active,message};
}

test('SRD pp. 82-83: owner-confirmed long-rest permission and Evasion expiry on actual HP mark',t=>{
 const names=["Cupbearer's Bezoar",'Potion of Vigilance','Health Potion','Health Potion'];
 const {f,dose:use,rest,hit,snapshot,active}=equipmentEventFixture(t,names),dose=(i,field=true)=>use(i,field,4);
 dose(0);dose(1);assert.equal(snapshot().evasion,11);
 assert.equal(f.projection.readCharacterExport('c','pc').data.evasion,10);
 assert.deepEqual(new Set(active()),new Set(names.slice(0,2)));
 dose(2,false);assert.equal(snapshot().resources.hp.current,0);assert.equal(snapshot().evasion,11);
 assert.equal(rest('interrupted','long',true).result,'short');assert.equal(active().includes(names[0]),true);
 assert.equal(rest('short','short').result,'short');assert.equal(active().includes(names[0]),true);
 hit('armor-only',1,true);assert.equal(snapshot().resources.hp.current,0);assert.equal(snapshot().evasion,11);
 hit('actual-hp',1,false);assert.equal(snapshot().resources.hp.current,1);assert.equal(snapshot().evasion,10);
 assert.equal(active().includes(names[1]),false);
 dose(3,false);assert.equal(snapshot().resources.hp.current,0);assert.equal(snapshot().evasion,10);
 f.reopen();assert.equal(snapshot().evasion,10);assert.equal(active().includes(names[0]),true);
 assert.equal(rest('long','long').result,'long');assert.equal(active().includes(names[0]),false);
});

test('SRD p.82 Yakamel Milk stacks on the first positive HP clear across consumable and downtime recovery',t=>{
 const names=['Yakamel Milk','Yakamel Milk','Health Potion','Yakamel Milk','Health Potion','Yakamel Milk','Health Potion','Minor Stamina Potion','Health Potion'];
 const {f,dose,rest,hit,snapshot,active}=equipmentEventFixture(t,names);
 const marked=()=>snapshot().resources.hp.current;
 const pending=()=>active().filter(name=>name==='Yakamel Milk').length;
 dose(0);dose(1);assert.equal(pending(),2);assert.equal(marked(),5);
 dose(7,false);assert.equal(pending(),2);assert.equal(marked(),5);
 f.reopen();
 const heal=dose(2,false);assert.equal(heal.consumable.hpClearRider.baseCleared,2);assert.equal(heal.consumable.hpClearRider.extraCleared,2);assert.equal(marked(),1);assert.equal(pending(),0);
 dose(3);const capped=dose(4,false);assert.equal(capped.consumable.hpClearRider.extraCleared,0);assert.equal(marked(),0);assert.equal(pending(),0);
 dose(5);const empty=dose(6,false);assert.equal(empty.consumable.hpClearRider,undefined);assert.equal(pending(),1);
 rest('no-heal','short');assert.equal(pending(),1);
 hit('one',8,false);hit('two',8,false);hit('three',1,false);assert.equal(marked(),5);
 const r=rest('actual-heal','short',false,['hp']);assert.equal(r.actors[0].hpClearRider.baseCleared,3);assert.equal(r.actors[0].hpClearRider.extraCleared,1);assert.equal(marked(),1);assert.equal(pending(),0);
 f.reopen();assert.equal(marked(),1);assert.equal(pending(),0);
 const next=dose(8,false);assert.equal(next.consumable.hpClearRider,undefined);assert.equal(marked(),0);
});


test('SRD pp.53,82 Yakamel Milk adds recovery beyond the Risk It All Hope allocation without spending its bonus on Stress',t=>{
 const {f,dose,active,message,snapshot}=equipmentEventFixture(t,['Yakamel Milk']);
 dose(0);f.death();const faces=[5,1],initial=f.actions.resolveIncomingDeath('c','attack',{...f.options,rng:()=>faces.shift()});
 assert.equal(initial.status,'awaiting_allocation');assert.equal(active().includes('Yakamel Milk'),true);
 const source=message('death-allocation','Allocate 3 HP and 2 Stress.','discord_component'),e={id:'death-allocation',kind:'incoming_death_allocation',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',sourceRef:source.id,sourceRevision:source.revision,requestRef:initial.requestRef,outcomeHash:hash(initial),sequence:3,hp:3,stress:2};
 const result=f.actions.allocateIncomingDeathRecovery('c','attack',{...f.options,readEvidence:()=>e});
 assert.equal(result.allocation.hpClearRider.extraCleared,1);assert.equal(result.after.defenses.hp.current,2);assert.equal(result.after.life.stress.current,1);
 f.reopen();assert.equal(snapshot().resources.hp.current,2);assert.equal(active().includes('Yakamel Milk'),false);
 assert.deepEqual(f.actions.allocateIncomingDeathRecovery('c','attack',{...f.options,readEvidence:()=>e}),result);
});


// SRD p. 83: actual owner-confirmed feature refresh, not a rest.
test('Cockerel Claw Tea resets only owner rest-limited activations without clearing resources or expiring effects',t=>{
 const {f,dose,rest,snapshot,active}=equipmentEventFixture(t,['Cockerel Claw Tea','Vial of Moondrip',"Cupbearer's Bezoar"]);
 dose(1);dose(2);
 const db=new DatabaseSync(join(f.dir,'actions.sqlite'));
 try{
 let limited=createLimitedEquipmentUse(db),history=createRestHistory(db);
 const descriptors=[{ref:'range-attachment:weapon',feature:'Airblade',name:'Airblade Charm',limit:1,itemHash:'exact'},{ref:'armor:risk-hope-spend',feature:'Blessed',limit:1,restKind:'long',itemHash:'exact'}];
 for(const [i,desc] of descriptors.entries()){
  limited.claim('c','pc','u','before-'+i,'attempt-'+i,limited.inspect('c','pc','u',desc),{id:'before-'+i});
  assert.throws(()=>limited.inspect('c','pc','u',desc),/limit reached/);
 }
 const before=snapshot(),fear=f.actions.fear.readPool('c'),cycles=history.completedCycles('c');
 const receipt=dose(0);
 assert.equal(receipt.fieldUse.featureRefresh,'long');
 assert.deepEqual(snapshot().resources,before.resources);
 assert.deepEqual(f.actions.fear.readPool('c'),fear);
 assert.deepEqual(history.completedCycles('c'),cycles);
 assert.equal(history.latestForOwner('c','pc','u'),0);
 assert.ok(history.latestFeatureRefreshForOwner('c','pc','u','long')>0);
 assert.deepEqual(new Set(active()),new Set(['Vial of Moondrip',"Cupbearer's Bezoar"]));
 assert.ok(!snapshot().inventory.some(v=>v.name==='Cockerel Claw Tea'));
 f.reopen();limited=createLimitedEquipmentUse(db);
 for(const [i,desc] of descriptors.entries()){
  assert.equal(limited.inspect('c','pc','u',desc).used,0);
  limited.claim('c','pc','u','after-'+i,'attempt-after-'+i,limited.inspect('c','pc','u',desc),{id:'after-'+i});
  assert.throws(()=>limited.inspect('c','pc','u',desc),/limit reached/);
 }
 assert.equal(history.latestFeatureRefreshForOwner('c','other','other'),0);
 rest('short','short');
 assert.equal(limited.inspect('c','pc','u',descriptors[0]).used,0);
 assert.throws(()=>limited.inspect('c','pc','u',descriptors[1]),/limit reached/);
 rest('long','long');
 assert.equal(limited.inspect('c','pc','u',descriptors[1]).used,0);
 }finally{db.close();}
});


// SRD pp. 52,81: rest supplement resolves only on the qualified
// completed overnight rest; it is not immediate Stress recovery.
test('Sleeping Sap is a full-night recovery supplement with no extra die or downtime move',t=>{
 const {f,rest,snapshot}=equipmentEventFixture(t,['Sleeping Sap']);
 const move={kind:'rest_item',itemId:'event-0',resource:'stress'};
 const initial=snapshot();
 assert.equal(initial.resources.stress.current,3);
 assert.throws(()=>rest('wrong','short',false,[move]),/requires long rest/);
 assert.deepEqual(snapshot(),initial);
 const interrupted=rest('interrupted-sap','long',true,[move]);
 assert.equal(interrupted.result,'short');
 assert.equal(interrupted.actors[0].consumedRestItems,undefined);
 assert.equal(snapshot().resources.stress.current,3);
 assert.equal(snapshot().inventory[0].name,'Sleeping Sap');
 const completed=rest('full-night','long',false,['hp','prepare',move]);
 assert.equal(completed.result,'long');assert.deepEqual(completed.dice,[1]);
 assert.equal(completed.actors[0].restItemEffects[0].cleared,3);
 assert.equal(completed.actors[0].restItemEffects[0].completion,'full_nights_sleep');
 assert.equal(snapshot().resources.stress.current,0);
 assert.equal(snapshot().resources.hp.current,0);
 assert.equal(snapshot().resources.hope,4);
 assert.equal(snapshot().inventory.length,0);
 f.reopen();assert.equal(snapshot().resources.stress.current,0);assert.equal(snapshot().inventory.length,0);
});


// SRD pp. 53,83: signed, scaled attributes use the actual Instinct
// at consumption, then expire on a rest or a committed death move.
test('Berserker Brew stacks exact signed traits, survives interrupted rest and expires at effective rest',t=>{
 const {f,dose,rest,snapshot,active}=equipmentEventFixture(t,["Berserker's Brew","Berserker's Brew","Berserker's Brew"]);
 const base={Strength:1,Finesse:2,Knowledge:-1,Instinct:3};
 f.editSheet(row=>{row.data.traits=base;});
 const first=dose(0);assert.equal(first.fieldUse.attributeBasis,3);assert.deepEqual(snapshot().traits,{Strength:4,Finesse:-1,Knowledge:-4,Instinct:3});
 dose(1);assert.deepEqual(snapshot().traits,{Strength:7,Finesse:-4,Knowledge:-7,Instinct:3});
 const exported=f.projection.readCharacterExport('c','pc').data;assert.deepEqual(exported.traits,base);assert.equal(exported.equipment_effects.effects.length,2);assert.ok(exported.equipment_effects.effects.every(v=>v.kind==='equipment_permission'&&v.name==="Berserker's Brew"&&v.terms.until==='rest_or_death_move'&&!Object.hasOwn(v,'declaration')));
 f.reopen();assert.equal(active().length,2);
 rest('interrupted-short','short',true);assert.equal(snapshot().traits.Strength,7);
 rest('short','short');assert.deepEqual(snapshot().traits,base);assert.equal(active().length,0);
 f.editSheet(row=>{row.data.traits={...base,Instinct:-1};});
 dose(2);assert.deepEqual(snapshot().traits,{Strength:2,Finesse:1,Knowledge:-2,Instinct:-1});
});
for(const [move,faces] of [['risk_it_all',[5,1]],['avoid_death',[12]],['blaze_of_glory',[]]]){
 test('Berserker Brew expires on committed '+move+' and preserves the actual post-move actor frame',t=>{
  const {f,dose,active,snapshot,message}=equipmentEventFixture(t,["Berserker's Brew"]);
  const base={Strength:1,Finesse:2,Knowledge:-1,Instinct:3};
  f.editSheet(row=>{row.data.traits=base;});
  dose(0);assert.equal(snapshot().traits.Strength,4);
  f.death(move);assert.equal(active().length,1);
  let index=0;
  const outcome=f.actions.resolveIncomingDeath('c','attack',{...f.options,rng:()=>faces[index++]});
  assert.equal(index,faces.length);
  assert.deepEqual(outcome.actorBefore.data.traits,{Strength:4,Finesse:-1,Knowledge:-4,Instinct:3});
  assert.deepEqual(outcome.actorAfter.data.traits,base);
  assert.deepEqual(f.projection.readActorSnapshot('c','pc'),outcome.actorAfter);
  assert.equal(active().length,0);
  if(move==='risk_it_all'){
   const source=message('brew-allocation','Allocate 3 HP and 2 Stress.','discord_component'),e={id:'brew-allocation',kind:'incoming_death_allocation',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',sourceRef:source.id,sourceRevision:source.revision,requestRef:outcome.requestRef,outcomeHash:hash(outcome),sequence:3,hp:3,stress:2};
   const recovered=f.actions.allocateIncomingDeathRecovery('c','attack',{...f.options,readEvidence:()=>e});assert.equal(recovered.status,'resolved');
  }
  f.reopen();assert.deepEqual(snapshot().traits,base);assert.equal(active().length,0);
 });
}


// SRD p. 81: voluntary form cancellation reuses exact owner equipment choice.
test('Growing Potion applies source-qualified form and can be dropped without another dose',t=>{
 const {f,dose,rest,snapshot,active,message}=equipmentEventFixture(t,['Growing Potion','Growing Potion']);
 f.editSheet(row=>{row.data.traits={Strength:1};row.data.proficiency=1;});
 const first=dose(0);
 assert.equal(snapshot().traits.Strength,3);assert.equal(snapshot().proficiency,2);
 assert.equal(f.projection.readCharacterExport('c','pc').data.proficiency,1);
 assert.equal(f.projection.readCharacterExport('c','pc').data.traits.Strength,1);
 const source=message('drop-form','I drop my enlarged form.'),choice=message('drop-form-choice','Confirm.','discord_component');
 const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:'gm',gmSourceRevision:'1',useItemId:first.id,declaration:'I drop my enlarged form.'};
 const gm={id:'gm',revision:'1',campaign:'c',scene:'s'},o={...f.options,...f.projection.readers,readCharacter:f.readCharacter,inspectEquipmentOpportunity:()=>({pressure:'calm',revision:'1'}),gmSourceAuthority:{inspectReference:()=>gm,inspectControl:()=>({role:'ai_gm',kind:'world'}),revalidate:()=>true}};
 const plan=f.actions.previewWeaponSwap(input,o);
 assert.equal(plan.terms.fieldUse.endEffect.ref,first.id);
 assert.equal(snapshot().proficiency,2);
 const options={...o,readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:plan.termsHash})};
 const end=f.actions.commitWeaponSwap(input,'drop-form-choice',options);
 assert.equal(end.kind,'native_equipment_end');assert.equal(snapshot().traits.Strength,1);assert.equal(snapshot().proficiency,1);assert.equal(snapshot().inventory.length,1);
 assert.deepEqual(f.actions.commitWeaponSwap(input,'drop-form-choice',options),end);
 assert.throws(()=>f.actions.previewWeaponSwap(input,o),/active dismissible/);
 f.reopen();assert.equal(snapshot().proficiency,1);assert.equal(active().length,0);
 dose(1);assert.equal(snapshot().proficiency,2);
 rest('after-growth','short');assert.equal(snapshot().proficiency,1);assert.equal(snapshot().traits.Strength,1);
});


// SRD pp. 50,81: the printed penalty may reduce Proficiency to zero.
test('Shrinking Potion preserves signed modifiers and restores them on rest',async t=>{
 const {pcWeaponDamage}=await import('../../src/v2/rules/pc-attack.js');
 const {f,dose,rest,snapshot,active}=equipmentEventFixture(t,['Shrinking Potion','Shrinking Potion']);
 f.editSheet(row=>{row.data.traits={Agility:1};row.data.proficiency=1;});
 dose(0);assert.equal(snapshot().traits.Agility,3);assert.equal(snapshot().proficiency,0);
 const noDraw=()=>{throw Error('No base dice at zero Proficiency');};
 assert.deepEqual(pcWeaponDamage({damage:'d8+2',features:[]},0,true,noDraw),{expression:'0d8+2',dice:[],modifier:2,criticalBonus:0,total:2});
 assert.equal(f.projection.readCharacterExport('c','pc').data.proficiency,1);
 dose(1);assert.equal(snapshot().traits.Agility,5);assert.equal(snapshot().proficiency,-1);
 assert.throws(()=>pcWeaponDamage({damage:'d8+2',features:[]},-1,false,noDraw),/nonnegative/);
 f.reopen();assert.equal(snapshot().proficiency,-1);assert.equal(active().length,2);
 rest('shrinking-rest','short');assert.equal(snapshot().proficiency,1);assert.equal(snapshot().traits.Agility,1);
});


// SRD pp. 52,82: a rest-limited coating remains on the exact weapon
// through a failed rest and expires only on a completed owner rest.
test('Chimeric Saliva owner receipt and exact weapon conversion expire on rest',async t=>{
 const {createWeaponConsumableDamage}=await import('../../src/v2/rules/weapon-consumable-damage.js');
 const {f,rest,snapshot,message}=equipmentEventFixture(t,['Chimeric Saliva']);
 const weapon={id:'weapon',name:'Compact Pistol',equipped:true,trait:'Finesse',range:'Close',damage_die:8,damage_modifier:0,damage_type:'physical'};
 const other={...weapon,id:'other',equipped:false};
 f.editSheet(row=>{row.data.inventory.push(weapon,other);row.data.traits={Finesse:2};row.data.proficiency=1;});
 const source=message('apply-saliva','I apply Chimeric Saliva to my Compact Pistol.'),choice=message('saliva-choice','Confirm.','discord_component');
 const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,consumeItemId:'event-0',amount:null,weaponItemId:weapon.id};
 const o={...f.options,...f.projection.readers,readCharacter:f.readCharacter,inspectEquipmentOpportunity:()=>({pressure:'calm',revision:'1'})};
 const plan=f.actions.previewWeaponSwap(input,o);
 const db=new DatabaseSync(join(f.dir,'actions.sqlite'));
 try{
 const coats=createWeaponConsumableDamage(db),actor={actorId:'pc',ownerUserId:'u',controlRevision:'1'},current=()=>coats.inspectConversion('c',actor,weapon);
 assert.equal(current(),null);
 const receipt=f.actions.commitWeaponSwap(input,'saliva-choice',{...o,readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:plan.termsHash})});
 assert.equal(receipt.consumable.coating.replacementDamageType,'magic');
 assert.equal(current().damageType,'magic');
 const evidence=f.projection.readCharacterExport('c','pc').data.equipment_effects.effects;assert.equal(evidence.length,1);assert.equal(evidence[0].kind,'weapon_until_rest');assert.equal(evidence[0].name,'Chimeric Saliva');assert.equal(evidence[0].terms.itemId,weapon.id);assert.equal(evidence[0].sourceRef,receipt.id);
 assert.equal(coats.inspectConversion('c',actor,other),null);
 assert.equal(coats.inspectConversion('c',{...actor,ownerUserId:'other'},weapon),null);
 assert.equal(snapshot().inventory.find(v=>v.id===weapon.id).damage_type,'physical');
 assert.equal(snapshot().inventory.length,2);
 f.reopen();assert.equal(current().damageType,'magic');
 rest('saliva-interrupted','short',true);assert.equal(current().damageType,'magic');
 rest('saliva-completed','short');assert.equal(current(),null);assert.equal(f.projection.readCharacterExport('c','pc').data.equipment_effects,undefined);
 assert.equal(snapshot().inventory.find(v=>v.id===weapon.id).damage_type,'physical');
 f.reopen();assert.equal(current(),null);
 }finally{db.close();}
});


// SRD pp. 80-82: the type requirement applies at coating application;
// printed added dice remain attached to the next weapon damage roll.
test('Chimeric Saliva permits already-applied venom and qualifies Mythic Dust on effective magic type',async t=>{
 const {createWeaponConsumableDamage}=await import('../../src/v2/rules/weapon-consumable-damage.js');
 const {f,rest,snapshot,message}=equipmentEventFixture(t,['Grindletooth Venom','Chimeric Saliva','Mythic Dust','Redthorn Saliva']);
 const weapon={id:'weapon',name:'Compact Pistol',equipped:true,trait:'Finesse',range:'Close',damage_die:8,damage_modifier:0,damage_type:'physical'};
 f.editSheet(row=>{row.data.inventory.push(weapon);row.data.traits={Finesse:2};row.data.proficiency=1;});
 const o={...f.options,...f.projection.readers,readCharacter:f.readCharacter,inspectEquipmentOpportunity:()=>({pressure:'calm',revision:'1'})};
 const apply=i=>{
  const name=snapshot().inventory.find(v=>v.id==='event-'+i).name;
  const source=message('coat-'+i,'Apply '+name+' to my pistol.'),choice=message('coat-choice-'+i,'Confirm.','discord_component');
  const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,consumeItemId:'event-'+i,amount:null,weaponItemId:weapon.id};
  const plan=f.actions.previewWeaponSwap(input,o);
  return f.actions.commitWeaponSwap(input,'coat-choice-'+i,{...o,readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:plan.termsHash})});
 };
 const db=new DatabaseSync(join(f.dir,'actions.sqlite'));
 try{
 const coats=createWeaponConsumableDamage(db),actor={actorId:'pc',ownerUserId:'u',controlRevision:'1'};
 apply(0);apply(1);const dust=apply(2);
 assert.equal(dust.consumable.coating.qualification.damageType,'magic');
 assert.deepEqual(coats.inspect('c',actor,weapon).doses.map(v=>v.sides),[6,12]);
 assert.throws(()=>apply(3),/printed damage type/);
 rest('coating-rest','short');
 assert.equal(coats.inspectConversion('c',actor,weapon),null);
 assert.deepEqual(coats.inspect('c',actor,weapon).doses.map(v=>v.sides),[6,12]);
 f.reopen();assert.deepEqual(coats.inspect('c',actor,weapon).doses.map(v=>v.sides),[6,12]);
 }finally{db.close();}
});

test('NC5 scoped actor read rejects a durable owner change from a separate process',t=>{
 const f=fixture(t),source=f.authority.authenticate(f.event('attempt')),scope=f.projection.readers.withActorReadScope;
 const before=f.projection.readActorSnapshot('c','pc');
 const file=join(f.dir,'characters.sqlite');
 const writeOwner=owner=>{
  const script="const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.argv[1]);try{db.prepare('UPDATE characters SET owner_user_id=? WHERE id=?').run(process.argv[2],'pc')}finally{db.close()}";
  const child=spawnSync(process.execPath,['-e',script,file,owner],{encoding:'utf8',timeout:10000});
  assert.equal(child.status,0,child.stderr);assert.equal(f.readCharacter('pc').owner_user_id,owner);
 };
 try{
  assert.throws(()=>scope(()=>{
   assert.deepEqual(f.projection.readActorSnapshot('c','pc'),before);
   writeOwner('other');
   // Nested projections may be cached, but the outer scope must not return a valid result.
   return scope(()=>f.projection.readActorSnapshot('c','pc'));
  }),/migration or identity review|projection changed/);
  assert.equal(f.authority.revalidate(source),false);
  assert.throws(()=>f.projection.readActorSnapshot('c','pc'),/migration or identity review/);
 }finally{writeOwner('u');}
 assert.deepEqual(f.projection.readActorSnapshot('c','pc'),before);
});
test('NC5 nested actor scope does not preserve a revoked source revision',t=>{
 const f=fixture(t),scope=f.projection.readers.withActorReadScope,source=f.authority.authenticate(f.event('attempt'));
 const before=f.projection.readActorSnapshot('c','pc');
 const read=()=>f.scenes.readers.readMessage('c','attempt');
 const original=read(),{revision,...message}=original;
 const result=scope(()=>{
  assert.deepEqual(f.projection.readActorSnapshot('c','pc'),before);
  f.scenes.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'synthetic-edit',records:[{kind:'message',data:{...message,text:'Withdraw the original attempt.'},expectedRevision:Number(revision)}]},{check(){}});
  return scope(()=>f.authority.revalidate(source));
 });
 assert.equal(result,false);assert.notEqual(read().revision,original.revision);
 assert.deepEqual(f.projection.readActorSnapshot('c','pc'),before);
});
test('NC5 a rejected async nested inspection cannot retain the actor projection across await',async t=>{
 const f=fixture(t),scope=f.projection.readers.withActorReadScope;
 let continuation;
 const before=f.projection.readActorSnapshot('c','pc');
 assert.throws(()=>scope(()=>scope(()=>{
  assert.deepEqual(f.projection.readActorSnapshot('c','pc'),before);
  continuation=Promise.resolve().then(()=>f.projection.readActorSnapshot('c','pc'));
  return continuation;
 })),/Synchronous actor inspection required/);
 f.editSheet(row=>{row.data.location='Changed after scope';});
 const fresh=await continuation;
 assert.equal(fresh.data.location,'Changed after scope');
 assert.deepEqual(fresh,f.projection.readActorSnapshot('c','pc'));
});

test('NC5 scoped source authority refuses an observed transient repository owner mismatch',t=>{
 const f=fixture(t),scope=f.projection.readers.withActorReadScope,source=f.authority.authenticate(f.event('attempt'));
 const before=f.projection.readActorSnapshot('c','pc');let currentDuringChange;
 assert.throws(()=>scope(()=>{
  assert.deepEqual(f.projection.readActorSnapshot('c','pc'),before);
  try{
   f.editSheet(row=>{row.owner_user_id='other';});
   currentDuringChange=f.authority.revalidate(source);
  }finally{f.editSheet(row=>{row.owner_user_id='u';});}
  return f.projection.readActorSnapshot('c','pc');
 }),/actor projection changed during inspection/);
 assert.equal(currentDuringChange,false);
 assert.deepEqual(f.projection.readActorSnapshot('c','pc'),before);
});
