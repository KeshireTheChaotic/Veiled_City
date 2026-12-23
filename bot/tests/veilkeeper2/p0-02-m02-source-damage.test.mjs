import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {pcWeaponDamage,weaponTargetCondition,sourceWeaponDamageRule,createPcAttack,sheetWeapons,compileWeaponThrow,weaponUseEligible,weaponRangeTerms,isolatedTargetTerms,minionOverflowReach,acquiredWeaponEquipQualified} from '../../src/v2/rules/pc-attack.js';
import {imposedStressPlan} from '../../src/v2/rules/native-resource-plan.js';
import {secondaryWeaponBonus} from '../../src/v2/rules/srd-secondary-weapon-profiles.js';
import {actionTableSql} from '../../src/v2/rules/action-schema.js';

const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const weapon=(name,trait,range,damage)=>({name,trait,range,damage,damageType:'magic',features:[]});
const fury=weapon('Fury Gem','Instinct','Close','d8+3');
const fusion=weapon('Fusion Gloves','Knowledge','Very Far','d6+9');
const orb=weapon('M\u00f6bius Orb','Knowledge','Melee','d8+6');
function draw(faces){let i=0;return sides=>{assert.ok(i<faces.length,'unexpected draw');return faces[i++];};}
test('SRD p. 66 Bonded adds level once, not per die or critical',()=>{
 assert.equal(pcWeaponDamage(fusion,2,true,draw([2,4]),{level:8}).total,2+4+9+8+12);
 assert.throws(()=>pcWeaponDamage(fusion,1,false,draw([2])),/level/);
 assert.equal(sourceWeaponDamageRule({...fusion,damage:'d6+8'}),null);
 assert.equal(pcWeaponDamage({...fusion,name:'Unverified',features:['Bonded']},1,false,draw([2]),{level:8}).total,11);
});
test('SRD p. 69 Recursive rolls again on each actual maximum, not the critical bonus',()=>{
 const result=pcWeaponDamage(orb,2,true,draw([8,2,8,5]));
 assert.deepEqual(result.rolled,[8,2,8,5]);
 assert.equal(result.total,8+2+8+5+6+16);
 assert.throws(()=>pcWeaponDamage(orb,1,false,()=>8),/entropy reconciliation/);
});
test('SRD p. 60 Burning tracks actual maximum damage faces',()=>{
 assert.equal(pcWeaponDamage(fury,2,false,draw([8,8])).imposedStress,2);
 assert.equal(pcWeaponDamage(fury,2,true,draw([7,4])).imposedStress,undefined);
});
test('SRD pp. 50,93 imposed Stress shares capped resource math including zero slots',()=>{
 assert.deepEqual(imposedStressPlan({current:0,max:2}),{before:0,after:1,delta:1,hpMarked:0});
 assert.deepEqual(imposedStressPlan({current:2,max:2}),{before:2,after:2,delta:0,hpMarked:1});
 assert.equal(imposedStressPlan({current:0,max:0}).hpMarked,1);
});
function settle(t,{item,faces,thresholds='8 / 12',stress={current:0,max:6},duality='Hope',damageDefenses,proficiency=faces.length,feature,range='Melee',selection=null}){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(actionTableSql('vk3_action_events'));
 const tx=(check,fn)=>{db.exec('BEGIN IMMEDIATE');try{check();const value=fn();check();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}};
 const template={name:'Fixture',type:'Standard',difficulty:12,hp:5,thresholds,...(damageDefenses?{damageDefenses}:{})};
 const profile={profileRef:'adversary:fixture',sourceRef:'fixture:profile',sourceHash:hash(template),template};
 const pool={hp:{current:5,max:5},stress,revision:1};
 const key='npc-resources:'+hash('npc');
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',key,JSON.stringify(pool));
 const npc={controlRevision:'1',profileRef:profile.profileRef,profileSourceRef:profile.sourceRef,profileHash:profile.sourceHash,difficulty:12,hp:pool.hp,resourceRevision:1};
 const pair={band:range},data={inventory:[{id:'weapon',equipped:true,...item}],proficiency,level:2};
 const input={campaignId:'c',sceneId:'s',actorId:'pc',npcId:'npc',resolution:'requires_roll',gmSourceRef:'gm',gmSourceRevision:'1',sourceRef:'owner',sourceRevision:'1',expectedRangeHash:hash(pair),weapon:sheetWeapons(data)[0]};
 const reviewNotice={id:'notice',reviewKind:'damage_type',originalRollId:'roll',messageId:'private'},reviewChoice={id:'choice',status:'recorded',noticeRef:'notice',originalRollId:'roll',choice:{messageId:'private',decision:selection},faces:[]};
 const attacks=createPcAttack({db,tx,readPcLife:()=>({life:{ownerUserId:"u"}}),encounter:{inspectEncounterNpc:()=>npc,inspectEncounterRange:()=>pair},...(selection?{readReviewChoice:()=>reviewChoice,readReviewNotice:()=>reviewNotice}:{})});
 const options={catalog:{findAdversary:()=>profile},readActorSnapshot:()=>({data}),check(){},rng:draw(faces)};
 if(feature)assert.equal(attacks.previewPcAttack(input,options).weaponDamageRule.feature,feature);
 attacks.claimPcAttackDamage('c','q',selection?{...options,request:input,options}:options);
 const proof={requestRef:'q',proof:{requestRef:'q'},critical:duality==='Critical',duality};
 const outcome=tx(options.check,()=>attacks.commitPcAttack(input,options,proof));
 const stored=JSON.parse(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key).data);
 assert.deepEqual(attacks.commitPcAttack(input,options,proof),outcome);
 return {outcome,stored};
}
const furyItem={name:'Fury Gem',trait:'Instinct',range:'Close',damage_die:8,damage_modifier:3,damage_type:'magic',features:['Burning']};
const baton={name:'Collapsible Baton',trait:'Strength',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',features:['Nonlethal']};
const tendril={name:'Blackblood Tendril',trait:'Instinct',range:'Close',damage_die:6,damage_modifier:8,damage_type:'magic',features:['Poisonous']};
test('Burning settles stress and overflow in shared NPC damage receipt, no redraw on replay',t=>{
 const {outcome,stored}=settle(t,{item:furyItem,faces:[8,8],thresholds:'25 / 35',stress:{current:1,max:2},feature:'Burning'});
 assert.equal(outcome.damage.total,19);assert.equal(outcome.stressMarked,1);assert.equal(outcome.stressOverflowHp,1);assert.equal(outcome.marks,2);
 assert.equal(stored.hp.current,3);assert.equal(stored.stress.current,2);
});
test('SRD p. 67 Nonlethal replaces severity HP marks with mandatory Stress',t=>{
 const {outcome,stored}=settle(t,{item:baton,faces:[8,5],feature:'Nonlethal'});
 assert.equal(outcome.damage.total,13);assert.equal(outcome.marks,0);assert.equal(outcome.stressMarked,3);
 assert.equal(stored.hp.current,5);assert.equal(stored.stress.current,3);
});
test('SRD pp. 50,67 Nonlethal uses the one HP fallback if mandatory Stress cannot be marked',t=>{
 const {outcome,stored}=settle(t,{item:baton,faces:[8,5],stress:{current:5,max:6},feature:'Nonlethal'});
 assert.equal(outcome.marks,1);assert.equal(outcome.stressMarked,0);assert.equal(outcome.stressOverflowHp,1);
 assert.equal(stored.hp.current,4);assert.equal(stored.stress.current,5);
});
test('SRD p. 69 Poisonous adds Stress equal to actual HP marked only with Fear',t=>{
 for(const duality of ['Fear','Hope','Critical']){
  const {outcome,stored}=settle(t,{item:tendril,faces:[4],duality,feature:'Poisonous'});
  assert.equal(outcome.marks,3);
  assert.equal(stored.stress.current,duality==='Fear'?3:0);
 }
});
test('Poisonous immunity produces no HP marks and no Stress',t=>{
 const {outcome,stored}=settle(t,{item:tendril,faces:[6],duality:'Fear',damageDefenses:{magic:'immune'},feature:'Poisonous'});
 assert.equal(outcome.marks,0);assert.equal(stored.stress.current,0);
});
test('SRD p. 55 shared thrown weapon terms preserve source-qualified damage triggers',()=>{
 const sheet={inventory:[{...furyItem,id:'fury',equipped:true}]};
 const w=sheetWeapons(sheet)[0];
 assert.equal(compileWeaponThrow(sheet,w).retention,'dropped');
 const spoof={inventory:[{...furyItem,id:'fake',name:'Fake Gem',equipped:true}]};
 assert.equal(compileWeaponThrow(spoof,sheetWeapons(spoof)[0]),null);
});
test('Veiled City Modern Equipment Paired uses the existing secondary range modifier',()=>{
 const primary={name:'Service Pistol',equipped:true,weapon_slot:'primary'};
 const backup={name:'Backup Pistol',equipped:true,weapon_slot:'secondary',trait:'Finesse',range:'Close',damage_die:6,damage_modifier:1,damage_type:'physical'};
 const w={itemHash:hash(primary)},sheet={inventory:[primary,backup]};
 assert.equal(secondaryWeaponBonus(sheet,w,'Melee').damage,2);
 assert.equal(secondaryWeaponBonus(sheet,w,'Close'),null);
 assert.equal(secondaryWeaponBonus(sheet,w,'Far'),null);
 assert.equal(secondaryWeaponBonus({inventory:[primary,{...backup,equipped:false}]},w,'Close'),null);
 assert.equal(secondaryWeaponBonus({inventory:[primary,{...backup,damage_modifier:2}]},w,'Close'),null);
});

test('SRD p. 59 Pompous requires one verified Presence trait of zero or lower',()=>{
 const ego=weapon('Ego Blade','Agility','Melee','d12+4');
 assert.equal(weaponUseEligible({traits:{Presence:0}},ego),true);
 assert.equal(weaponUseEligible({traits:{presence:-1}},ego),true);
 assert.equal(weaponUseEligible({traits:{Presence:1}},ego),false);
 assert.equal(weaponUseEligible({traits:{}},ego),false);
 assert.equal(weaponUseEligible({traits:{Presence:0,presence:0}},ego),false);
});
test('SRD p. 59 Omnipresent extends reach with disadvantage without extending thrown range',()=>{
 const razor=weapon('Displacement Razor','Finesse','Melee','d8+3');
 assert.deepEqual(weaponRangeTerms(razor,'Melee'),{reachable:true});
 assert.deepEqual(weaponRangeTerms(razor,'Very Far'),{reachable:true,odds:'disadvantage'});
 assert.deepEqual(weaponRangeTerms({...razor,damage:'d8+4'},'Far'),{reachable:false});
 assert.deepEqual(weaponRangeTerms(razor,'Far',{thrownRange:'Very Close'}),{reachable:false});
});

// SRD 2.0 pp. 50,52,93: positive Stress capacity and active condition provenance.
test('target vulnerability sources validate windows and avoid zero-slot automatic advantage',async()=>{
 const {npcVulnerabilitySources}=await import('../../src/v2/rules/condition-history.js');
 const native={complete:true,family:'native_npc_condition',conditions:[]};
 const historical={complete:true,family:'native_mixed_condition',refs:[],conditions:[]};
 assert.deepEqual(npcVulnerabilitySources('npc',native,historical,{current:0,max:0}),[]);
 assert.equal(npcVulnerabilitySources('npc',native,historical,{current:2,max:2}).length,1);
 assert.deepEqual(npcVulnerabilitySources('npc',native,historical,{current:1,max:2}),[]);
 assert.throws(()=>npcVulnerabilitySources('npc',{...native,complete:false},historical,{current:2,max:2}));
 assert.throws(()=>npcVulnerabilitySources('npc',native,historical,{current:3,max:2}));
});

test('SRD pp. 62,65 temporary condition triggers use actual HP and mitigated severity',()=>{
 const rime=weapon('Rime Scepter','Knowledge','Close','d8+6'),fang=weapon("Adder's Fang",'Finesse','Melee','d8+9');
 const outcome={marks:2,thresholds:'8 / 12',appliedDamage:8,defeated:false};
 assert.equal(weaponTargetCondition(rime,outcome),'Restrained');assert.equal(weaponTargetCondition(rime,{...outcome,marks:1}),null);
 assert.equal(weaponTargetCondition(fang,outcome),'Vulnerable');assert.equal(weaponTargetCondition(fang,{...outcome,appliedDamage:7}),null);
 assert.equal(weaponTargetCondition(fang,{...outcome,appliedDamage:0}),null);assert.equal(weaponTargetCondition(rime,{...outcome,defeated:true}),null);
 assert.equal(weaponTargetCondition({...fang,damage:'d8+8'},outcome),null);
});

test('SRD p. 61 Dueling uses current complete target-relative creature ranges',()=>{
 const cutlass={name:'Meridian Cutlass',trait:'Presence',range:'Melee',damage:'d10+5',damageType:'physical',features:[]};
 const input={campaignId:'c',sceneId:'s',actorId:'pc',npcId:'npc'};
 let ids=['pc','npc'],band='Far',hp=1;
 const encounter={readEncounter:()=>({id:'e',status:'active',actorIds:ids}),inspectEncounterNpc:()=>({hp:{current:hp}}),inspectEncounterRange:()=>({first:'npc',second:'other',band})};
 const o={readActor:(c,id)=>({id,sceneId:'s',status:'active',kind:id==='pc'?'pc':'npc'})};
 assert.equal(isolatedTargetTerms(cutlass,input,encounter,o).advantage,true);
 ids.push('other');
 assert.equal(isolatedTargetTerms(cutlass,input,encounter,o).advantage,true);
 band='Close';
 assert.equal(isolatedTargetTerms(cutlass,input,encounter,o).advantage,false);
 hp=0;assert.equal(isolatedTargetTerms(cutlass,input,encounter,o).advantage,true);
 hp=1;band='unknown';assert.throws(()=>isolatedTargetTerms(cutlass,input,encounter,o),/positional range/);
 assert.equal(weaponUseEligible({}, {...cutlass,damage:'d10+6'}),false);
 assert.equal(isolatedTargetTerms({...cutlass,damage:'d10+6'},input,encounter,o),null);
});

test('SRD pp. 63-65 area Stress uses one shared hit/defeat cohort and full Stress overflow',t=>{
 for(const [name,trait,die,modifier,type,range,thresholds,hp,expected] of [
  ['Sledge Axe','Strength',12,13,'physical','Very Close','50 / 60',5,1],
  ['Severed Dragon Claw','Instinct',10,11,'physical','Close','50 / 60',5,0],
  ["Demon's Edge",'Presence',8,10,'magic','Close','50 / 60',1,1],
  ["Demon's Edge",'Presence',8,10,'magic','Close','50 / 60',5,0]
 ]){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec(actionTableSql('vk3_action_events'));
  const tx=(check,fn)=>{db.exec('BEGIN IMMEDIATE');try{check();const value=fn();check();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}};
  const template={name:'Fixture',type:'Standard',difficulty:12,hp:5,thresholds},profile={profileRef:'adversary:fixture',sourceRef:'fixture:profile',sourceHash:hash(template),template};
  const pools={npc:{hp:{current:hp,max:5},stress:{current:0,max:6},revision:1},other:{hp:{current:5,max:5},stress:{current:2,max:2},revision:1},far:{hp:{current:5,max:5},stress:{current:0,max:6},revision:1}};
  const key=id=>'npc-resources:'+hash(id);
  for(const [id,pool] of Object.entries(pools))db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',key(id),JSON.stringify(pool));
  const npc=id=>({actorId:id,controlRevision:'1',profileRef:profile.profileRef,profileSourceRef:profile.sourceRef,profileHash:profile.sourceHash,difficulty:12,hp:pools[id].hp,stress:pools[id].stress,resourceRevision:1});
  const pair=(c,s,first,second)=>({first,second,band:second==='npc'?'Melee':second==='other'?range:'Far'});
  const encounter={readEncounter:()=>({id:'e',status:'active',actorIds:['pc','npc','other','far']}),inspectEncounterNpc:(c,s,id)=>npc(id),inspectEncounterRange:pair};
  const data={inventory:[{id:'weapon',equipped:true,name,trait,range:'Melee',damage_die:die,damage_modifier:modifier,damage_type:type}],proficiency:1,level:8};
  const input={campaignId:'c',sceneId:'s',actorId:'pc',npcId:'npc',resolution:'requires_roll',gmSourceRef:'gm',gmSourceRevision:'1',sourceRef:'owner',sourceRevision:'1',expectedRangeHash:hash(pair('c','s','pc','npc')),weapon:sheetWeapons(data)[0]};
  const attacks=createPcAttack({db,tx,readPcLife:()=>({life:{ownerUserId:"u"}}),encounter});
  const options={catalog:{findAdversary:()=>profile},readActorSnapshot:()=>({data}),readActor:(c,id)=>({id,sceneId:'s',status:'active',kind:id==='pc'?'pc':'npc'}),check(){},rng:draw([2])};
  assert.ok(attacks.previewPcAttack(input,options).areaStressHash);
  attacks.claimPcAttackDamage('c','q',{...options,request:input,options});
  const proof={requestRef:'q',proof:{requestRef:'q'},critical:false,duality:'Hope'};
  const outcome=tx(options.check,()=>attacks.commitPcAttack(input,options,proof));
  const stored=id=>JSON.parse(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key(id)).data);
  assert.equal(stored('other').hp.current,5-expected);
  assert.equal(stored('far').hp.current,5);
  assert.equal(stored('npc').stress.current,name==="Demon's Edge"?0:1);
  assert.equal(outcome.areaStress.outcomes.filter(v=>v.actorId==='other').length,expected);
  assert.deepEqual(attacks.commitPcAttack(input,options,proof),outcome);
 }
});

test('Otherworldly uses the selected damage-type immunity or resistance, not the most favorable type',t=>{
 const item={name:'Warded Carbine',trait:'Agility',range:'Far',damage_die:10,damage_modifier:4,damage_type:'physical/magic'};
 const cases=[['physical',{physical:'immune',magic:'half'},0],['magic',{physical:'immune',magic:'half'},5],['physical',{magic:'immune'},10],['magic',{magic:'immune'},0]];
 for(const [selection,damageDefenses,expected] of cases){
  const {outcome}=settle(t,{item,faces:[6],range:'Far',selection,damageDefenses,feature:'Otherworldly'});
  assert.equal(outcome.damageType,selection);
  assert.equal(outcome.appliedDamage??outcome.damage.total,expected);
  assert.equal(outcome.damage.total,10);
 }
});

test('SRD pp. 64,94 Minion overflow uses the selected attack reach and same roll',()=>{
 const staff={name:'Infinite Staff',trait:'Presence',range:'Melee',damage:'d10+9',damageType:'physical',features:['Extending']};
 const razor=weapon('Displacement Razor','Finesse','Melee','d8+3');
 assert.equal(minionOverflowReach(staff,'Close','Melee'),true);
 assert.equal(minionOverflowReach(staff,'Close','Very Close'),true);
 assert.equal(minionOverflowReach(staff,'Close','Close'),true);
 assert.equal(minionOverflowReach(staff,'Close','Far'),false);
 assert.equal(minionOverflowReach(razor,'Melee','Close'),false);
 assert.equal(minionOverflowReach(razor,'Far','Very Far'),true);
 assert.equal(minionOverflowReach(razor,'Far','Melee'),true);
 assert.equal(minionOverflowReach(staff,'Very Close','Close',{thrownRange:'Very Close'}),false);
});

test('printed mandatory feature guard and qualified acquired weapons use the shared inventory catalog',async()=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 for(const name of ['Pump Shotgun','Extended Polearm','Singing Sword','Ethereal Zweih\u00e4nder',"Saint's Emergency Hammer",'Silver-Jacket Service Pistol','Cold-Iron Crowbar','Choirbreaker Rifle']){
  const item=inventoryExchangeCatalog(name);assert.ok(item,name);
  const [w]=sheetWeapons({inventory:[{...item,id:'weapon',equipped:true,features:[]}]});
  assert.equal(weaponUseEligible({},w),false,name);
 }
 for(const name of ['Rocket Maul','Impact Gauntlet','Swinging Ropeblade','Razor Wire','Hatchet','Powered Gauntlet','Void Needle','Warded Carbine','Returning Blade','Enchanted Chakram','Grappler','Spirit Chain','Meridian Cutlass','Midas Scythe','Siphoning Gauntlets','Soul Chain','Black Powder Serpentine','Hammer of Exota']){
  const item={...inventoryExchangeCatalog(name),id:'acquired:weapon',equipped:false};
  assert.equal(acquiredWeaponEquipQualified(item),true,name);
  assert.equal(acquiredWeaponEquipQualified({...item,damage_modifier:item.damage_modifier+1}),false,name);
 }
});

 // SRD pp. 50-51,64: Incendiary marks HP directly even on an immune
 // creature. All creatures includes the origin target, not merely adversaries.
 test('Incendiary direct mark cohort includes the target, ignores immunity, and holds other-owner collateral',t=>{
  for(const mixed of [false,true]){
   const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec(actionTableSql('vk3_action_events'));
   const tx=(check,fn)=>{db.exec('BEGIN IMMEDIATE');try{check();const v=fn();check();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
   const template={name:'Fixture',type:'Standard',difficulty:12,hp:5,thresholds:'50 / 60',damageDefenses:{physical:'immune'}},profile={profileRef:'adversary:fixture',sourceRef:'fixture:profile',sourceHash:hash(template),template};
   const ids=['npc','other','far'],pool={hp:{current:5,max:5},stress:{current:0,max:6},revision:1},key=id=>'npc-resources:'+hash(id);
   for(const id of ids)db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',key(id),JSON.stringify(pool));
   const npc=id=>({actorId:id,controlRevision:'1',profileRef:profile.profileRef,profileSourceRef:profile.sourceRef,profileHash:profile.sourceHash,difficulty:12,hp:pool.hp,stress:pool.stress,resourceRevision:1});
   const pair=(c,s,first,second)=>({first,second,band:['other','pc2'].includes(second)?'Very Close':'Far'});
   const encounter={readEncounter:()=>({id:'e',status:'active',actorIds:['pc',...ids,...(mixed?['pc2']:[])]}),inspectEncounterNpc:(c,s,id)=>npc(id),inspectEncounterRange:pair};
   const data={inventory:[{id:'weapon',equipped:true,name:'Black Powder Serpentine',trait:'Strength',range:'Far',damage_die:8,damage_modifier:12,damage_type:'physical'}],proficiency:1,level:8};
   const input={campaignId:'c',sceneId:'s',actorId:'pc',npcId:'npc',resolution:'requires_roll',gmSourceRef:'gm',gmSourceRevision:'1',sourceRef:'owner',sourceRevision:'1',expectedRangeHash:hash(pair('c','s','pc','npc')),weapon:sheetWeapons(data)[0]};
   const attacks=createPcAttack({db,tx,readPcLife:()=>({life:{ownerUserId:"u"}}),encounter});
   let draws=0;
   const options={catalog:{findAdversary:()=>profile},readActorSnapshot:()=>({data}),readActor:(c,id)=>({id,sceneId:'s',status:'active',kind:id.startsWith('pc')?'pc':'npc',controlRevision:'1'}),check(){},rng(){draws++;return 2;}};
   if(mixed){assert.throws(()=>attacks.previewPcAttack(input,options),/affected-PC final-HP authority/);assert.equal(draws,0);continue;}
   assert.ok(attacks.previewPcAttack(input,options).areaHpHash);
   attacks.claimPcAttackDamage('c','q',{check:options.check,request:input,options});
   const proof={requestRef:'q',proof:{requestRef:'q'},critical:false,duality:'Hope'};
   const outcome=tx(options.check,()=>attacks.commitPcAttack(input,options,proof));
   const stored=id=>JSON.parse(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key(id)).data);
   assert.equal(outcome.appliedDamage,0);assert.equal(outcome.marks,1);assert.equal(outcome.directHpMarks,1);
   assert.deepEqual(outcome.areaHp.outcomes.map(v=>v.actorId).sort(),['npc','other']);
   assert.equal(stored('npc').hp.current,4);assert.equal(stored('other').hp.current,4);assert.equal(stored('far').hp.current,5);
   assert.equal(draws,1);assert.deepEqual(attacks.commitPcAttack(input,options,proof),outcome);assert.equal(draws,1);
  }
 });

// SRD pp. 55-69: printed attack modifiers survive featureless legacy and structured imports.
test('exact printed weapon attack features survive missing imported text',async()=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 for(const [name,feature] of [['Broadsword','Reliable'],['Greatsword','Massive'],['Twisted Dagger','Piercing'],['War Pick','Deadly'],['Cyrurgien\'s Scalpel','Scary'],['Flickerfly Blade','Sharpwing'],['Hammer of Wrath','Devastating'],['Arc Wand','Bouncing'],['Infinite Staff','Extending'],['Hunting Rifle','Aimed']]){
  const p=inventoryExchangeCatalog(name);assert.ok(p,name);
  const item={...p,id:'weapon',equipped:true,features:[]};delete item.feature;
  assert.ok(sheetWeapons({inventory:[item]})[0].features.includes(feature),name);
  const text=p.name+' '+String.fromCharCode(8212)+' '+p.trait+', '+p.range+', d'+p.damage_die+(p.damage_modifier?'+'+p.damage_modifier:'')+' '+p.damage_type;
  assert.ok(sheetWeapons({inventory:[text]})[0].features.includes(feature),name);
  assert.ok(!sheetWeapons({inventory:[{...item,damage_modifier:p.damage_modifier+1}]})[0].features.includes(feature),name+' mismatched profile');
 }
});

 // SRD pp. 50-51,60,90: Eruptive reuses the one damage roll and
 // each eligible other adversary's d20 reaction, not an extra attack.
 test('Eruptive shares damage across source-qualified NPC reactions, with immunity and replay',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec(actionTableSql('vk3_action_events'));
  const tx=(check,fn)=>{db.exec('BEGIN IMMEDIATE');try{check();const v=fn();check();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
  const ids=['npc','failed','saved','immune','far','ally'],key=id=>'npc-resources:'+hash(id),pool={hp:{current:5,max:5},stress:{current:0,max:6},revision:1};
  const profiles=Object.fromEntries(ids.map(id=>{const template={name:id,type:'Standard',difficulty:12,hp:5,thresholds:'5 / 9',...(id==='immune'?{damageDefenses:{magic:'immune'}}:{})};return [id,{profileRef:id,sourceRef:'fixture:'+id,sourceHash:hash(template),template}];}));
  for(const id of ids)db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',key(id),JSON.stringify(pool));
  const npc=id=>({actorId:id,controlRevision:'1',profileRef:id,profileSourceRef:profiles[id].sourceRef,profileHash:profiles[id].sourceHash,difficulty:12,hp:pool.hp,stress:pool.stress,resourceRevision:1});
  const pair=(c,s,first,second)=>({first,second,band:second==='npc'?'Melee':second==='far'?'Far':'Very Close'});
  const encounter={readEncounter:()=>({id:'e',status:'active',actorIds:['pc',...ids]}),inspectEncounterNpc:(c,s,id)=>npc(id),inspectEncounterRange:pair};
  const data={inventory:[{id:'weapon',equipped:true,name:'Hammer of Exota',trait:'Instinct',range:'Melee',damage_die:8,damage_modifier:6,damage_type:'magic'}],proficiency:1,level:2};
  const input={campaignId:'c',sceneId:'s',actorId:'pc',npcId:'npc',resolution:'requires_roll',gmSourceRef:'gm',gmSourceRevision:'1',sourceRef:'owner',sourceRevision:'1',expectedRangeHash:hash(pair('c','s','pc','npc')),weapon:sheetWeapons(data)[0]};
  const attacks=createPcAttack({db,tx,readPcLife:()=>({life:{ownerUserId:"u"}}),encounter});
  const faces=[8,1,2,20];let draws=0;
  const options={catalog:{findAdversary:id=>profiles[id]},readActorSnapshot:()=>({data}),readActor:(c,id)=>({id,sceneId:'s',status:'active',kind:id==='pc'?'pc':'npc',controlRevision:'1'}),readWorldSnapshot:()=>({campaignId:'c',sceneId:'s',complete:true,sourceRef:'gm',sourceRevision:'1',scopeRevision:'1',entities:ids.map(id=>({id,type:'npc',status:'active'})),records:[{kind:'relationship',status:'active',subjectRef:'ally',attributes:{type:'ally',target_ref:'pc'}}]}),check(){},rng(sides){assert.ok(draws<faces.length);assert.ok(faces[draws]<=sides);return faces[draws++];}};
  assert.ok(attacks.previewPcAttack(input,options).areaReactionHash);
  attacks.claimPcAttackDamage('c','q',{check:options.check,request:input,options});
  const proof={requestRef:'q',proof:{requestRef:'q'},critical:false,duality:'Hope'};
  const result=tx(options.check,()=>attacks.commitPcAttack(input,options,proof)),outcomes=Object.fromEntries(result.areaReaction.outcomes.map(v=>[v.actorId,v]));
  assert.equal(result.damage.total,14);assert.equal(result.marks,3);
  assert.deepEqual(Object.keys(outcomes).sort(),['failed','immune','saved']);
  assert.equal(outcomes.failed.reaction.result.success,false);assert.equal(outcomes.failed.appliedDamage,7);assert.equal(outcomes.failed.marks,2);
  assert.equal(outcomes.immune.reaction.result.success,false);assert.equal(outcomes.immune.appliedDamage,0);
  assert.equal(outcomes.saved.reaction.result.critical,'reaction_success');assert.equal(outcomes.saved.marks,0);
  assert.deepEqual(attacks.readPcAttack('c','q'),result);assert.deepEqual(attacks.commitPcAttack(input,options,proof),result);assert.equal(draws,4);
 });

 // SRD 55-69; Modern Equipment: all pinned profiles parse, and each
 // profile's printed attack feature flags and acquisition gate are auditable.
 test('every catalog weapon parses and exact acquired Rooted source qualifies',async()=>{
  const {readFileSync}=await import('node:fs');
  const catalog=JSON.parse(readFileSync(new URL('../../src/v2/rules/srd-inventory-catalog.json',import.meta.url),'utf8')).filter(p=>p.category==='weapon');
  const auto=new Set(['Reliable','Powerful','Massive','Brutal','Serrated','Piercing','Deadly','Scary','Sharpwing','Devastating','Bouncing','Extending','Aimed','Hooked']);
  // SRD 2.0 p.71: Arcane-Frame Wheelchair attacks with Spellcast, which comes from the subclass. NC1 holds exactly
  // these rows in sourceImportQualification; they must not project as an ordinary-trait sheet weapon.
  const held=new Set(JSON.parse(readFileSync(new URL('../../src/frameworks/daggerheart/native-feature-holds.json',import.meta.url),'utf8'))
   .equipment.sourceImportQualification.map(h=>h.name));
  assert.deepEqual([...held].sort(),catalog.filter(e=>e.trait==='Spellcast').map(e=>e.name).sort());
  for(const entry of catalog){
   const item={...entry,id:'acquired:fixture',equipped:true};
   const w=sheetWeapons({inventory:[item]}).find(w=>w.itemHash);
   if(held.has(entry.name)){assert.equal(w,undefined,entry.name);continue;}
   assert.ok(w,entry.name);
   assert.deepEqual(new Set(w.features),new Set((entry.features??[]).filter(f=>auto.has(f))),entry.name);
  }
  const maul={...catalog.find(p=>p.name==='Greenheart Maul'),id:'acquired:maul',equipped:false};
  assert.equal(acquiredWeaponEquipQualified(maul),true);
  assert.equal(acquiredWeaponEquipQualified({...maul,damage_modifier:9}),false);
  assert.equal(acquiredWeaponEquipQualified({...maul,hands:1}),false);
 });

 test('SRD p. 60 paid trait descriptor binds exact equipped source, not the weapon used',async()=>{
  const {paidWeaponTraitOptions}=await import('../../src/v2/rules/pc-attack.js');
  const item={id:'wand',name:'Wand of Enthrallment',equipped:true,trait:'Presence',range:'Far',damage_die:6,damage_modifier:4,damage_type:'magic',weapon_slot:'primary',hands:1,tier:2};
  const sheet={inventory:[item]};
  const [source]=paidWeaponTraitOptions(sheet,'Presence');assert.equal(source.amount,2);assert.equal(source.cost,1);assert.equal(source.resource,'stress');
  assert.deepEqual(paidWeaponTraitOptions(sheet,'Strength'),[]);
  assert.deepEqual(paidWeaponTraitOptions({inventory:[{...item,equipped:false}]},'Presence'),[]);
  assert.deepEqual(paidWeaponTraitOptions({inventory:[{...item,damage_modifier:5}]},'Presence'),[]);
  assert.deepEqual(paidWeaponTraitOptions({inventory:[item,{...item,equipped:false}]},'Presence'),[]);
 });
