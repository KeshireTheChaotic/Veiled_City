import test from 'node:test';
import assert from 'node:assert/strict';
import {armorProfile,armorAttackDefense,nativeStaticArmorDefense} from '../../src/v2/rules/srd-armor-profiles.js';
import {inventoryExchangeCatalog,planInventoryExchange} from '../../src/v2/rules/inventory-exchange.js';

const house='content/PLAYER/MODERN_EQUIPMENT.md';
const runetan={id:'runetan',name:'Runetan Floating Armor',category:'armor',tier:2,equipped:true};
const sheet=item=>({level:2,inventory:[item],thresholds:{major:11,severe:22},resources:{armor:{current:0,max:4}}});

test('printed SRD Armor accepts omitted or exact source, never explicit contradictory provenance',()=>{
 const expected=armorProfile(runetan);assert.ok(expected);
 for(const item of [runetan,{...runetan,page:73}]){
  assert.deepEqual(armorProfile(item),expected);
  const proof=armorAttackDefense(sheet(item));assert.equal(proof.kind,'attack_disadvantage');assert.equal(proof.cost,1);assert.equal(proof.itemId,item.id);assert.equal(Object.hasOwn(proof,'sides'),false);
 }
 for(const extra of [{page:74},{page:'73'},{page:null},{house},{house:null},{page:73,house}]){
  const item={...runetan,...extra};assert.equal(armorProfile(item),null);
  assert.throws(()=>armorAttackDefense(sheet(item)),/Exact equipped/);
 }
 assert.equal(armorAttackDefense({...sheet(runetan),resources:{armor:{current:4,max:4}}}),null);
 assert.equal(armorAttackDefense(sheet({...runetan,equipped:false,storage:'stowed'})),null);
 assert.throws(()=>armorAttackDefense({...sheet(runetan),level:1}));
});

test('House Armor accepts only its own explicit provenance and preserves minimal rows',()=>{
 const item={id:'covenant',name:'Covenant Mantle',category:'armor',tier:4,equipped:true};
 const data=i=>({level:8,inventory:[i],thresholds:{major:22,severe:47},resources:{armor:{current:0,max:6}}});
 assert.equal(armorProfile(item).armorReduction,2);
 assert.deepEqual(armorProfile({...item,house}),armorProfile(item));
 for(const extra of [{house:'content/PLAYER/OTHER.md'},{page:74},{house,page:74},{house:null}]){
  assert.equal(armorProfile({...item,...extra}),null);
  assert.throws(()=>nativeStaticArmorDefense(data({...item,...extra}),'physical'),/Exact equipped static Armor/);
 }
 assert.equal(nativeStaticArmorDefense(data({...item,house}),'physical').defenses.armorReduction,2);
});

test('actual catalog loot retains source on exchange receipt, not owned row',()=>{
 const row=inventoryExchangeCatalog(runetan.name);assert.equal(row.page,73);
 const loot=planInventoryExchange({kind:'loot',item:row.name,quantity:1,handfuls:0,subject:'Synthetic finite loot'},[],null,{itemId:runetan.id});
 assert.deepEqual(loot.source,{page:73});assert.equal(loot.delta,0);assert.equal(loot.afterGold,null);
 const [owned]=loot.inventoryAfter;assert.equal(owned.equipped,false);assert.equal(owned.storage,'stowed');assert.equal(owned.marked_slots,0);
 assert.equal(Object.hasOwn(owned,'page'),false);assert.equal(Object.hasOwn(owned,'house'),false);
 assert.deepEqual(armorProfile(owned),armorProfile(runetan));
 const {storage,...equipped}=owned;
 assert.equal(armorAttackDefense(sheet({...equipped,equipped:true})).kind,'attack_disadvantage');
});
