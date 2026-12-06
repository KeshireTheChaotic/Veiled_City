import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createSourceFixturePackage,sourceFixturePackage} from './helpers/nc05-source-overlay.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {equipmentOperationSource} from '../../src/frameworks/daggerheart/feature-operation-descriptors.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const kind=['additional_attack_target','consumable_recovery','weapon_paid_modifier'];
const feature=['Quick',undefined,'Entangling'];
async function load(path){
 const module=async file=>import(pathToFileURL(join(path,'bot/src',file)).href);
 return {source:(await module('frameworks/daggerheart/feature-operation-descriptors.js')).equipmentOperationSource,
  catalog:(await module('v2/rules/inventory-catalog.js')).inventoryExchangeCatalog,
  quick:(await module('v2/rules/srd-quick-weapon-profiles.js')).hasQuick,
  attack:await module('v2/rules/pc-attack.js'),
  recovery:await module('v2/rules/srd-consumable-effects.js')};
}

test('NC5 fixture identities are unavailable in the shipped source package',()=>{
 const {fixtures}=sourceFixturePackage();
 for(const [i,f] of fixtures.entries()){
  assert.equal(inventoryExchangeCatalog(f.name),null);
  assert.equal(equipmentOperationSource({...f.printed,name:f.name},kind[i],feature[i]),null);
  assert.ok(equipmentOperationSource(f.printed,kind[i],feature[i]));
 }
});

test('NC5 source-origin package reuses exact printed mechanics for all three test identities',async t=>{
 const {path,fixtures,operations}=createSourceFixturePackage(t);
 const runtime=await load(path);
 for(const [i,f] of fixtures.entries()){
  const row=runtime.catalog(f.name),original=runtime.catalog(f.printed.name);
  const origin=runtime.source(original,kind[i],feature[i]),alias=runtime.source(row,kind[i],feature[i]);
  assert.ok(origin);assert.ok(alias);
  assert.equal(alias.id,f.id);assert.equal(alias.itemHash,hash(row));
  assert.notEqual(alias.id,origin.id);assert.notEqual(alias.sourceRevision,origin.sourceRevision);
  assert.deepEqual(alias.descriptor,origin.descriptor);
  assert.equal(alias.sourceRevision,hash([origin.id,operations.equipment.definitions[origin.id].source,origin.descriptor,alias.id,alias.itemHash]));
  assert.equal(runtime.source({...row,page:row.page+1},kind[i],feature[i]),null);
  assert.equal(runtime.source({...row,category:'item'},kind[i],feature[i]),null);
  assert.equal(runtime.source(row,'unsupported',feature[i]),null);
  assert.equal(runtime.source({...row,origin:origin.id},kind[i],feature[i]),null);
 }
 const [q,r,e]=fixtures;
 const blade={...runtime.catalog(q.name),id:'owned-blade',equipped:true};
 const sheet={inventory:[blade]};
 const weapon=runtime.attack.sheetWeapons(sheet).find(w=>w.name===q.name);
 assert.ok(weapon);
 assert.equal(runtime.quick(weapon,sheet),true);
 assert.equal(runtime.attack.acquiredWeaponEquipQualified(blade),true);
 assert.equal(runtime.quick(weapon,{inventory:[blade,{...blade,equipped:false}]}),false);
 assert.equal(runtime.quick(weapon,{inventory:[{...blade,storage:'vault'}]}),false);
 assert.equal(runtime.quick(weapon,{inventory:[{...blade,hands:1}]}),false);
 const pc={hope:{hope:3,cap:6},life:{status:'active',stress:{current:3,max:6}},defenses:{hp:{current:4,max:6},armorSlots:{current:1,max:3}}};
 const originalPlan=runtime.recovery.planConsumable(r.printed.name,null,pc);
 const plan=runtime.recovery.planConsumable(r.name,null,pc);
 assert.deepEqual(plan.draw,originalPlan.draw);assert.equal(plan.recoverySource.id,r.id);
 const settled=runtime.recovery.planConsumable(r.name,null,pc,()=>3);
 const canonical=runtime.recovery.planConsumable(r.printed.name,null,pc,()=>3);
 assert.deepEqual(settled,canonical);
 const main={...runtime.catalog('Dagger'),id:'owned-dagger',equipped:true};
 const wire={...runtime.catalog(e.name),id:'owned-wire',equipped:true};
 const combined={inventory:[main,wire]};
 const primary=runtime.attack.sheetWeapons(combined).find(w=>w.name==='Dagger');
 const paid=runtime.attack.paidWeaponCondition(combined,primary,'Very Close');
 assert.equal(paid?.source.name,e.name);
 assert.deepEqual({feature:paid.feature,name:paid.name,amount:paid.amount},{feature:'Entangling',name:'Vulnerable',amount:1});
 assert.equal(runtime.attack.paidWeaponCondition(combined,primary,'Close'),null);
 assert.equal(runtime.attack.paidWeaponCondition({inventory:[main,{...wire,page:66}]},primary,'Very Close'),null);
});

for(const [label,mutate] of [
 ['forged alias row with recomputed hash',({operations,catalog,fixtures:[f]})=>{const row=catalog.find(r=>r.name===f.name);row.hands=1;operations.equipment.definitions[f.id].itemHash=hash(row);}],
 ['wrong origin',({operations,fixtures:[f]})=>{operations.equipment.definitions[f.id].origin='equipment:weapon:razor-wire';}],
 ['missing origin',({operations,fixtures:[f]})=>{operations.equipment.definitions[f.id].origin='missing';}],
 ['self origin',({operations,fixtures:[f]})=>{operations.equipment.definitions[f.id].origin=f.id;}],
 ['unapproved mechanical override',({operations,fixtures:[f]})=>{operations.equipment.definitions[f.id].descriptors=[{kind:'additional_attack_target',feature:'Quick',cost:{resource:'stress',amount:0}}];}],
 ['ambiguous source',({operations,fixtures:[f]})=>{const origin=operations.equipment.definitions[f.id].origin;operations.equipment.definitions['duplicate-origin']=structuredClone(operations.equipment.definitions[origin]);}],
 ['changed printed source hash',({operations,fixtures:[f]})=>{operations.equipment.definitions[operations.equipment.definitions[f.id].origin].source.hash='0'.repeat(64);}]
])test('NC5 source-origin refuses '+label,async t=>{
 const {path,fixtures:[f]}=createSourceFixturePackage(t,{mutate});
 const runtime=await load(path);
 assert.equal(runtime.source(runtime.catalog(f.name),kind[0],feature[0]),null);
});
