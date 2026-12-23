import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {armorAttackDefense} from '../../src/v2/rules/srd-armor-profiles.js';
import {armorAttackCost,armorScoreEvasionBonus,incomingAttackRollTerms,validArmorAttackDefense,armorAttackDefenseDecision} from '../../src/v2/rules/armor-attack-defense.js';
const weapon=name=>({...inventoryExchangeCatalog(name),id:'weapon',equipped:true});
const data=(name,current=1)=>({level:5,resources:{armor:{current,max:4}},thresholds:{major:14,severe:24},inventory:[{name:'Improved Leather Armor',category:'armor',tier:2,id:'armor',equipped:true},weapon(name)]});
for(const [name,basis] of [['Eldritch Vambrace','total'],['Buckler','available']])test('SRD pp. 67-68 '+name+' score and source qualification',()=>{
 for(let marked=0;marked<4;marked++){
  const sheet=data(name,marked),option=armorAttackDefense(sheet),bonus=basis==='total'?4:3-marked;
  assert.equal(option.basis,basis);assert.ok(validArmorAttackDefense(option));assert.equal(armorScoreEvasionBonus(option),bonus);
  const terms={campaignId:'c',actorId:'pc',ownerUserId:'owner',controlRevision:'1',preAttackDefense:option,evasion:12,attackBonus:2,advantage:true,disadvantage:false};
  const before={campaignId:'c',actorId:'pc',ownerUserId:'owner',controlRevision:'1',revision:1,armorSlots:sheet.resources.armor};
  assert.equal(armorAttackCost(terms,before).after.armorSlots.current,marked+1);
  assert.deepEqual(incomingAttackRollTerms(terms,armorAttackDefenseDecision),{kind:'attack',modifier:2,difficulty:12+bonus,advantage:true,disadvantage:false});
  assert.equal(incomingAttackRollTerms(terms,'confirm_base_defenses').difficulty,12);
  assert.throws(()=>incomingAttackRollTerms(terms,armorAttackDefenseDecision,1));
  assert.equal(sheet.resources.armor.current,marked);
  assert.throws(()=>armorAttackCost(terms,{...before,ownerUserId:'other'}));
 }
 assert.equal(armorAttackDefense(data(name,4)),null);
 const sheet=data(name),item=sheet.inventory[1];
 for(const invalid of [{...item,damage_die:20},{...item,features:['Invented']},{...item,tier:4},{...item,storage:'vault'},{...item,category:'item'}])assert.throws(()=>armorAttackDefense({...sheet,inventory:[sheet.inventory[0],invalid]}),/Exact equipped pre-attack weapon defense/);
 assert.equal(armorAttackDefense({...sheet,inventory:[sheet.inventory[0],{...item,equipped:false}]}),null);
 const {features,feature,...omitted}=item;assert.equal(armorAttackDefense({...sheet,inventory:[sheet.inventory[0],omitted]}).basis,basis);
});
test('independent pre-attack sources remain distinct and mandatory mark riders use the same payment',()=>{
 const sheet=data('Buckler');
 const withArmor=(name,tier,major,severe,max)=>({...sheet,level:5,thresholds:{major,severe},resources:{armor:{current:1,max}},inventory:[{id:'armor',name,category:'armor',tier,equipped:true},sheet.inventory[1]]});
 assert.throws(()=>armorAttackDefense(withArmor('Runetan Floating Armor',2,14,25,4)),/Multiple pre-attack defense sources/);
 assert.equal(armorAttackDefense(withArmor('Runes of Fortification',3,22,48,6)).basis,'available');
});
