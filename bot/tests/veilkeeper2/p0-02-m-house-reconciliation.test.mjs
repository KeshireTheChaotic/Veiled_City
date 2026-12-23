import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {aimedAttackTerms,readAimedAllies,hasAimed,sourceWeaponDamageRule,pcWeaponDamage} from '../../src/v2/rules/pc-attack.js';
import {secondaryWeaponBonus} from '../../src/v2/rules/srd-secondary-weapon-profiles.js';
import {armorProfile,nativeFortifiedArmor} from '../../src/v2/rules/srd-armor-profiles.js';
import {incomingDamageOutcome,qualifiedStaticDefense} from '../../src/v2/rules/incoming-damage.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const rifle={name:'Hunting Rifle',trait:'Agility',range:'Very Far',damage:'d8+3',damageType:'physical',features:['Aimed']};
test('Aimed uses target-relative ally distance, not shooter-relative range; incomplete and changing proof fail closed',()=>{
 const proof={campaignId:'c',sceneId:'s',actorId:'pc',complete:true,revision:'1',sourceRef:'ally',sourceRevision:'1',actorRefs:['peer'],evidenceRefs:['ally']};
 let band='Melee';
 const options={campaignId:'c',sceneId:'s',actorId:'pc',npcId:'npc',readAlliedActors:()=>proof,readRange:(c,s,a,b)=>({first:a,second:b,band})};
 assert.equal(aimedAttackTerms(rifle,'Far',options).disadvantage,true);
 band='Very Close';assert.equal(aimedAttackTerms(rifle,'Far',options).disadvantage,false);
 assert.throws(()=>aimedAttackTerms(rifle,'Far',{...options,readRange:()=>null}),/range/);
 let n=0;assert.throws(()=>aimedAttackTerms(rifle,'Far',{...options,readAlliedActors:()=>({...proof,revision:String(++n)})}),/changed/);
 assert.equal(hasAimed({...rifle,damage:'d12'}),false);
});
test('solo encounter needs no redundant ally declaration; NPC alliance must be source-backed',()=>{
 const encounter={readEncounter:()=>({id:'enc',status:'active',actorIds:['pc','npc']}),inspectEncounterNpc:(c,s,a)=>({actorId:a,hp:{current:2}})};
 const o={readAlliedActors(){throw Error('not needed');},readActor:(c,id)=>({id,kind:'npc',sceneId:'s',status:'active'})};
 assert.deepEqual(readAimedAllies('c','s','pc','npc',encounter,o).actorRefs,[]);
 encounter.readEncounter=()=>({id:'enc',status:'active',actorIds:['pc','npc','companion']});
 assert.throws(()=>readAimedAllies('c','s','pc','npc',encounter,o),/NPC ally context/);
 o.readWorldSnapshot=()=>({complete:true,campaignId:'c',sceneId:'s',sourceRef:'world',sourceRevision:'1',scopeRevision:'1',entities:[{id:'companion',type:'npc',status:'active',humanControlled:false}],records:[{kind:'relationship',status:'active',subjectRef:'companion',attributes:{type:'ally',target_ref:'pc'}}]});
 assert.deepEqual(readAimedAllies('c','s','pc','npc',encounter,o).actorRefs,['companion']);
});
test('Backup Pistol Paired bonus only in Melee; Tactical Baton uses Nonlethal and Breach Shotgun uses Powerful',()=>{
 const primary={name:'Primary',weapon_slot:'primary',equipped:true},backup={name:'Backup Pistol',weapon_slot:'secondary',equipped:true,trait:'Finesse',range:'Close',damage_die:6,damage_modifier:1,damage_type:'physical'};
 const sheet={inventory:[primary,backup]},weapon={itemHash:hash(primary)};
 assert.equal(secondaryWeaponBonus(sheet,weapon,'Melee').damage,2);
 assert.equal(secondaryWeaponBonus(sheet,weapon,'Very Close'),null);
 assert.equal(secondaryWeaponBonus(sheet,weapon,'Close'),null);
 const baton={name:'Tactical Baton',trait:'Agility',range:'Melee',damage:'d8',damageType:'physical'};
 assert.equal(sourceWeaponDamageRule(baton).replaceHpWithStress,true);
 assert.equal(sourceWeaponDamageRule({...baton,damage:'d12'}),null);
 let i=0;const d=pcWeaponDamage({name:'Breach Shotgun',trait:'Strength',range:'Close',damage:'d12+5',damageType:'physical',features:['Powerful']},1,false,()=>[2,11][i++]);
 assert.equal(d.total,16);assert.deepEqual(d.dice,[11]);assert.equal(i,2);
});
test('Fortified reuses incoming damage owner selection, with verified printed thresholds and capacity',()=>{
 for(const [name,major,severe,score] of [['Covenant Mantle',14,39,6],['Full Fortified Armor',15,40,4]]){
  const item={name,id:'armor',category:'armor',tier:4,equipped:true};
  const data={level:8,inventory:[item],thresholds:{major:major+8,severe:severe+8},resources:{armor:{current:0,max:score}}};
  assert.equal(armorProfile(item).armorReduction,2);
  const proof=nativeFortifiedArmor(data);assert.equal(qualifiedStaticDefense(proof.defenses),true);
  const terms={damage:severe+8,major:major+8,severe:severe+8,hp:{current:0,max:6},armorSlots:{current:0,max:score},defenses:proof.defenses};
  const paid=incomingDamageOutcome({...terms,useArmor:true}),unpaid=incomingDamageOutcome({...terms,useArmor:false});
  assert.equal(paid.hpMarks,1);assert.equal(paid.armorSlots.current,1);
  assert.equal(unpaid.hpMarks,3);assert.equal(unpaid.armorSlots.current,0);
  assert.throws(()=>nativeFortifiedArmor({...data,thresholds:{major:1,severe:2}}),/baseline/);
  assert.throws(()=>nativeFortifiedArmor({...data,inventory:[item,{...item,id:'other'}]}),/Exact equipped/);
 }
 assert.equal(qualifiedStaticDefense({sourceRef:'base',resistance:'none',armorReduction:2,armorAllowed:true}),false);
});
