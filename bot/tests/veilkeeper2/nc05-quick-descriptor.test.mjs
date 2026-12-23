import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {equipmentOperationDescriptor,equipmentOperationSource} from '../../src/frameworks/daggerheart/feature-operation-descriptors.js';
import {hasQuick} from '../../src/v2/rules/srd-quick-weapon-profiles.js';
import {pairedWeaponRule,sheetWeapons,acquiredWeaponEquipQualified,paidWeaponCondition,paidConditionSourceValid} from '../../src/v2/rules/pc-attack.js';

const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const catalog=JSON.parse(readFileSync(new URL('../../src/v2/rules/srd-inventory-catalog.json',import.meta.url),'utf8'));
const registry=JSON.parse(readFileSync(new URL('../../src/frameworks/daggerheart/native-feature-operations.json',import.meta.url),'utf8'));
const expected={kind:'additional_attack_target',feature:'Quick',cost:{resource:'stress',amount:1},maximumExtraTargets:1,range:'weapon'};

test('NC5 Quick: every historical printed source uses the reviewed bounded descriptor, not feature text alone',()=>{
 const rows=catalog.filter(r=>r.category==='weapon'&&r.features?.includes('Quick'));
 assert.equal(rows.length,16); // SRD 2.0 p.70 adds four Light-Frame Wheelchair rows (NC1 catalog)
 const definitions=Object.values(registry.equipment.definitions);
 assert.equal(definitions.filter(d=>d.descriptors.some(s=>s.kind==='additional_attack_target'&&s.feature==='Quick')).length,16);
 for(const row of rows){
  const spec=equipmentOperationDescriptor(row,'additional_attack_target','Quick');
  assert.deepEqual(spec,expected);assert.ok(Object.isFrozen(spec)&&Object.isFrozen(spec.cost));
  const item={...row,id:'acquired:quick',equipped:true};
  const sheet={inventory:[item]},weapon=sheetWeapons(sheet).find(w=>w.itemHash===hash(item));
  assert.ok(weapon);
  assert.equal(acquiredWeaponEquipQualified(item),true);
  assert.deepEqual(pairedWeaponRule(weapon,sheet),{feature:'Quick'});
  assert.equal(equipmentOperationDescriptor({...row,hands:row.hands===1?2:1},'additional_attack_target','Quick'),null);
  assert.equal(equipmentOperationDescriptor(row,'modifier','Quick'),null);
 }
 assert.equal(equipmentOperationDescriptor({...rows[0],name:'Unadmitted Quick'},'additional_attack_target','Quick'),null);
 assert.equal(inventoryExchangeCatalog('Light-Frame Wheelchair')?.page,70);
});

test('NC5 Quick: owned projection rejects duplicate, inactive, stored and changed instances; legacy omissions remain compatible',()=>{
 const row=inventoryExchangeCatalog('Katana'),item={...row,id:'imported:katana',equipped:true};
 const weapon=sheetWeapons({inventory:[item]}).find(w=>w.itemHash);
 assert.equal(hasQuick(weapon,{inventory:[item]}),true);
 for(const items of [[item,{...item,name:'Duplicate'}],[],[{...item,active:false}],[{...item,storage:'vault'}],[{...item,disposition:{kind:'thrown'}}],[{...item,hands:1}]]){
  assert.equal(hasQuick(weapon,{inventory:items}),false);
 }
 for(const patch of [{storage:'vault'},{disposition:{kind:'thrown'}},{id:''},{id:undefined}]){
  const bad={...item,...patch};
  const projection=sheetWeapons({inventory:[bad]}).find(w=>w.itemHash);
  if(projection)assert.equal(hasQuick(projection,{inventory:[bad]}),false);
 }
 const legacy={...item};
 for(const field of ['category','tier','hands','weapon_slot','features','feature'])delete legacy[field];
 const sheet={inventory:[legacy]};
 assert.equal(hasQuick(sheetWeapons(sheet).find(w=>w.itemHash),sheet),true);
});

test('NC5 recovery accepts only the exact printed consumable and featureless recovery operation',()=>{
 const row=inventoryExchangeCatalog('Health Potion');
 const plan=equipmentOperationDescriptor(row,'consumable_recovery');
 assert.deepEqual(plan,{kind:'consumable_recovery',resource:'hp',dice:'1d4+1'});
 assert.ok(Object.isFrozen(plan));
 const source=equipmentOperationSource(row,'consumable_recovery');
 const definition=registry.equipment.definitions['equipment:consumable:health-potion'];
 assert.deepEqual(source,{id:'equipment:consumable:health-potion',itemHash:hash(row),sourceRevision:hash([definition.source,plan]),descriptor:plan});
 assert.equal(equipmentOperationDescriptor({...row,page:81},'consumable_recovery'),null);
 assert.equal(equipmentOperationDescriptor({...row,category:'item'},'consumable_recovery'),null);
 assert.equal(equipmentOperationDescriptor(row,'consumable_recovery','Recovery'),null);
 assert.equal(equipmentOperationDescriptor(inventoryExchangeCatalog('Katana'),'consumable_recovery'),null);
});

test('NC5 Entangling uses the printed secondary and keeps the historical paid condition shape',()=>{
 const main={...inventoryExchangeCatalog('Dagger'),id:'dagger',equipped:true};
 const printed=inventoryExchangeCatalog('Razor Wire');
 const wire={...printed,id:'wire',equipped:true};
 const legacy={...wire};delete legacy.page;
 const sheet=inventory=>({inventory});
 const weapon=sheetWeapons(sheet([main,wire])).find(w=>w.name==='Dagger');
 const source=sheetWeapons(sheet([main,legacy])).find(w=>w.name==='Razor Wire');
 const historical={feature:'Entangling',name:'Vulnerable',amount:1,source};
 assert.deepEqual(paidWeaponCondition(sheet([main,legacy]),weapon,'Very Close'),historical);
 assert.equal(paidConditionSourceValid({weapon,successCondition:historical},historical),true);
 assert.equal(paidConditionSourceValid({weapon,successCondition:{...historical,amount:2}},historical),false);
 assert.equal(paidWeaponCondition(sheet([main,wire]),weapon,'Close'),null);
 for(const change of [{page:66},{active:false},{storage:{location:'vault'}},{disposition:{kind:'stored'}},{hands:2}]){
  assert.equal(paidWeaponCondition(sheet([main,{...wire,...change}]),weapon,'Very Close'),null);
 }
 assert.equal(paidWeaponCondition(sheet([main,wire,{...wire}]),weapon,'Very Close'),null);
});
