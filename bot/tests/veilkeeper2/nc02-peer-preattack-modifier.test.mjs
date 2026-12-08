import test from 'node:test';
import assert from 'node:assert/strict';
import {armorAttackDefense} from '../../src/v2/rules/srd-armor-profiles.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {armorAttackCost,armorAttackDefenseDecision,armorAttackDefenseContribution,incomingAttackRollTerms,peerAttackDefenseRollTerms} from '../../src/v2/rules/armor-attack-defense.js';
import {dualityRoll,gmD20Roll} from '../../src/v2/rules/dice.js';
const use=armorAttackDefenseDecision,decline='confirm_base_defenses';
const item=(name,id)=>({...inventoryExchangeCatalog(name),id,equipped:true});
const sheet=(name,level,major,severe,max,current=0,weapon=null)=>({level,thresholds:{major,severe},resources:{armor:{current,max}},inventory:[item(name,'armor'),...(weapon?[item(weapon,'weapon')]:[])]});
const terms=(preAttackDefense,advantage=0,disadvantage=0)=>({evasion:12,advantage,disadvantage,preAttackDefense});
function draw(fn,opts,faces){
 const taken=[];
 const result=fn(opts,sides=>{const v=faces[taken.length];assert.ok(v,'Unexpected entropy');assert.equal(v[0],sides);taken.push(v);return v[1];});
 assert.deepEqual(taken,faces);
 return result;
}
test('Shifting contributes one source count; existing Duality calculator handles cancellation, stacking and Critical',()=>{
 const source=armorAttackDefense(sheet('Runetan Floating Armor',2,11,22,4));
 assert.deepEqual(armorAttackDefenseContribution(source,use),{evasionBonus:0,disadvantage:1});
 for(const [a,d,faces,net] of [
  [0,0,[[12,7],[12,5],[6,4]],-4],
  [1,0,[[12,7],[12,5]],0],
  [2,0,[[12,7],[12,5],[6,4]],4],
  [1,1,[[12,7],[12,5],[6,4]],-4],
  [0,3,[[12,7],[12,5],[6,4]],-4]
 ]){
  const input=terms(source,a,d),before=structuredClone(input);
  const projected=peerAttackDefenseRollTerms(input,use);
  assert.deepEqual(projected,{difficulty:12,advantage:a,disadvantage:d+1});
  assert.deepEqual(draw(dualityRoll,{...projected,modifier:2},faces).adv_net,net);
  assert.deepEqual(input,before);
  assert.deepEqual(peerAttackDefenseRollTerms(input,decline),{difficulty:12,advantage:a,disadvantage:d});
 }
 const critical=draw(dualityRoll,peerAttackDefenseRollTerms(terms(source),use),[[12,1],[12,1],[6,6]]);
 assert.equal(critical.duality,'Critical');assert.equal(critical.total,-4);
 assert.equal(draw(gmD20Roll,incomingAttackRollTerms({preAttackDefense:source,evasion:12,attackBonus:2,advantage:false,disadvantage:false},use),[[20,15],[20,3]]).selected,3);
});
test('Timeslowing uses the exact previously claimed d4 face only for affected Evasion',()=>{
 const source=armorAttackDefense(sheet('Dunamis Silkchain',8,21,44,7,2));
 for(let face=1;face<=4;face++){
  assert.deepEqual(peerAttackDefenseRollTerms(terms(source,2,1),use,face),{difficulty:12+face,advantage:2,disadvantage:1});
 }
 assert.deepEqual(peerAttackDefenseRollTerms(terms(source),decline),{difficulty:12,advantage:0,disadvantage:0});
 for(const face of [undefined,0,5,1.5,'4'])assert.throws(()=>peerAttackDefenseRollTerms(terms(source),use,face));
 assert.throws(()=>peerAttackDefenseRollTerms(terms(source),decline,4));
});
test('Deflecting uses total or post-payment available Armor Score, including zero bonus at last slot',()=>{
 for(const [name,basis] of [['Eldritch Vambrace','total'],['Buckler','available']]){
  for(let current=0;current<4;current++){
   const data=sheet('Improved Leather Armor',5,14,24,4,current,name),source=armorAttackDefense(data);
   assert.equal(source.basis,basis);
   const base={campaignId:'c',actorId:'pc',ownerUserId:'owner',controlRevision:'1'};
   const before={...base,revision:1,armorSlots:{current,max:4}};
   const payment=armorAttackCost({...base,preAttackDefense:source},before);
   assert.equal(payment.after.armorSlots.current,current+1);
   assert.deepEqual(peerAttackDefenseRollTerms(terms(source,1,2),use),{difficulty:12+(basis==='total'?4:3-current),advantage:1,disadvantage:2});
   assert.equal(before.armorSlots.current,current);
   assert.throws(()=>peerAttackDefenseRollTerms(terms(source),use,1));
  }
  assert.equal(armorAttackDefense(sheet('Improved Leather Armor',5,14,24,4,4,name)),null);
 }
});
test('Pure peer projection rejects invalid source shapes, missing choices and invalid counts without effects',()=>{
 const source=armorAttackDefense(sheet('Runetan Floating Armor',2,11,22,4));
 for(const bad of [null,{...source,cost:0},{...source,itemHash:'forged'},{...source,slots:{current:4,max:4}},{...source,extra:true}])assert.throws(()=>peerAttackDefenseRollTerms(terms(bad),use));
 for(const bad of [true,-1,1.5,Infinity,'1',undefined])assert.throws(()=>peerAttackDefenseRollTerms({...terms(source),advantage:bad},use));
 for(const bad of ['withhold_defense',null,undefined,'approve_attack'])assert.throws(()=>peerAttackDefenseRollTerms(terms(source),bad));
 assert.throws(()=>peerAttackDefenseRollTerms(terms(source,0,Number.MAX_SAFE_INTEGER),use));
 assert.throws(()=>peerAttackDefenseRollTerms({...terms(source),evasion:0},use));
 assert.throws(()=>peerAttackDefenseRollTerms(terms(source),use,3));
 assert.deepEqual(peerAttackDefenseRollTerms(terms(null),decline),{difficulty:12,advantage:0,disadvantage:0});
});
