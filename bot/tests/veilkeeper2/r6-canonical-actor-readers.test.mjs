import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {restChoiceText} from '../../src/v2/rules/party-rest.js';
import {createRollTermsReader} from '../../src/v2/rules/roll-terms.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function fixture(t,{bootstrap=true,cap=6,rulesEnabled=false}={}){
  const dir=mkdtempSync(join(tmpdir(),'vk3-canonical-actor-')),check=()=>{};let scenes,actions,registry,sheets,projection,authority;
  function readCharacter(id){const row=sheets.prepare('SELECT * FROM characters WHERE id=?').get(id);return row?{...row,data:JSON.parse(row.character_json)}:null;}
  function open(){scenes=openSceneStore(join(dir,'scenes.sqlite'));actions=openActionStore(join(dir,'actions.sqlite'),{rulesEnabled});registry=openSourceRegistry(join(dir,'sources.sqlite'));sheets=new DatabaseSync(join(dir,'characters.sqlite'));sheets.exec('CREATE TABLE IF NOT EXISTS characters(id TEXT PRIMARY KEY,guild_id TEXT,owner_user_id TEXT,status TEXT,character_json TEXT)');projection=createCanonicalActorReaders({sceneStore:scenes,actionStore:actions,characterRepository:{getCharacter:readCharacter}});authority=createSourceAuthority({...projection.readers,sourceRegistry:registry});}
  function close(){sheets.close();registry.close();actions.close();scenes.close();}
  open();t.after(()=>{close();assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));rmSync(dir,{recursive:true,force:true});});
  const data={name:'Mira',level:2,death_state:null,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:6,hope_max:6,gold:7},features:['Native feature'],inventory:[{name:'Keepsake'}],location:'Old office',gm_private:'Hidden patron hook'};
  sheets.prepare('INSERT INTO characters VALUES(?,?,?,?,?)').run('pc','c','u','active',JSON.stringify(data));
  const records=[{kind:'session',data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',data:{id:'s',campaignId:'c',sessionId:'session',status:'active',participants:[{actorId:'pc',userId:'u',presence:'present'}]}},{kind:'actor',data:{id:'pc',campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:'u',controllerUserId:'u',controlRole:'owner'}},{kind:'channel',data:{id:'private',campaignId:'c',sceneId:'s',kind:'private',ownerUserId:'u',permissionsVerified:true,recipientIds:['u'],writerIds:['u']}}];for(const id of ['attempt','armor','review','choice'])records.push({kind:'message',data:{id,campaignId:'c',userId:'u',channelId:'private',deleted:false,text:`Native owner ${id} source`}});
  scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'setup',records:records.map(r=>({...r,expectedRevision:null}))},{check});
  if(bootstrap){actions.initializePcDefenses({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'1',hp:{current:5,max:6},armorSlots:{current:0,max:3}},{check});actions.initializeHope({campaignId:'c',actorId:'pc',ownerUserId:'u',hope:Math.min(3,cap),cap},{check});actions.initializePcLife({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'1',sourceRef:'reviewed-profile',sourceRevision:'1',level:2,stress:{current:3,max:6}},{check});}
  const event=id=>({campaignId:'c',messageId:id,userId:'u',actorId:'pc'});
  function editSheet(change){const row=sheets.prepare('SELECT * FROM characters WHERE id=?').get('pc'),value={...row,data:JSON.parse(row.character_json)};change(value);sheets.prepare('UPDATE characters SET guild_id=?,owner_user_id=?,status=?,character_json=? WHERE id=?').run(value.guild_id,value.owner_user_id,value.status,JSON.stringify(value.data),'pc');}
  function death(move='risk_it_all'){
    const sources=Object.fromEntries(['attempt','armor','review','choice'].map(id=>[id,authority.authenticate(event(id))])),attack={id:'attack',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:'saved-hit',resultHash:'native-hit',termsHash:'native-terms',sourceRef:sources.attempt.id,sourceRevision:sources.attempt.revision,damage:10,major:8,severe:16,defenses:{resistance:'none',armorReduction:1,armorAllowed:true}},armor={id:'armor',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:'attack',actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:'saved-hit',resultHash:'native-hit',termsHash:'native-terms',sourceRef:sources.armor.id,sourceRevision:sources.armor.revision,useArmor:false};
    actions.commitIncomingDamage({campaignId:'c',attackRef:'attack',expectedRevision:1},{check,readAttack:()=>attack,readArmorChoice:()=>armor});const eligible=actions.readIncomingDeath('c','attack'),base={campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',requestRef:eligible.id,eligibilityHash:hash(eligible),resourceRevision:2,actorSnapshotHash:hash(projection.readActorSnapshot('c','pc'))},review={...base,id:'review',kind:'incoming_death_review',sequence:1,sourceRef:sources.review.id,sourceRevision:sources.review.revision},choice={...base,id:'choice',kind:'incoming_death_choice',sequence:2,reviewRef:'review',move,sourceRef:sources.choice.id,sourceRevision:sources.choice.revision};actions.recordIncomingDeathReview('c','attack',{check,sourceAuthority:authority,readEvidence:()=>review});actions.recordIncomingDeathChoice('c','attack',{check,sourceAuthority:authority,readEvidence:()=>choice});return sources;
  }
  return {data,event,death,editSheet,readCharacter,get scenes(){return scenes;},get actions(){return actions;},get projection(){return projection;},get authority(){return authority;},get options(){return {check,sourceAuthority:authority,readActorSnapshot:projection.readActorSnapshot};},reopen(){close();open();}};
}

function weaponSwapFixture(t,{pressure='pressured',incoming={}}={}){
  const f=fixture(t,{rulesEnabled:true});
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
 f.reopen();
 replay();
 assert.equal(agility(),3);
 assert.equal(rest('interruption','short',true).result,'none');
 assert.equal(agility(),3);
 assert.equal(evasion(),12);
 assert.equal(rest('short','short',false).result,'short');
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
