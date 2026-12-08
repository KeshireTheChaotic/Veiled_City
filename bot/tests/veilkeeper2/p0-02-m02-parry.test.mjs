import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {damageDiceDefenseSources,applyDamageDiceDefense,peerDamageContributions} from '../../src/v2/rules/weapon-damage-dice-defense.js';
import {gmAttackDamage} from '../../src/v2/rules/dice.js';
const item=(name,id='weapon')=>({...inventoryExchangeCatalog(name),id,equipped:true});
test('SRD pp. 50,58,67 Parry uses exact equipment and Proficiency, not modifiers',()=>{
 const fan=item('Bladed Fan'),dagger=item('Parrying Dagger','secondary');
 const sheet={level:2,proficiency:2,inventory:[fan,dagger]};
 const sources=damageDiceDefenseSources(sheet);
 assert.deepEqual(sources.map(({count,sides})=>({count,sides})),[{count:2,sides:8},{count:2,sides:6}]);
 for(const bad of [{...fan,damage_die:6},{...fan,id:null},{...fan,tier:1}])assert.throws(()=>damageDiceDefenseSources({...sheet,inventory:[bad]}),/Exact equipped/);
 assert.throws(()=>damageDiceDefenseSources({...sheet,inventory:[fan,fan]}),/Exact equipped/);
 assert.deepEqual(damageDiceDefenseSources({...sheet,inventory:[{...fan,equipped:false}]}),[]);
 assert.throws(()=>damageDiceDefenseSources({...sheet,level:1}),/Exact equipped/);
});
test('all matching rolled faces are discarded once; flat and critical maximum remain',()=>{
 const sources=damageDiceDefenseSources({level:2,proficiency:2,inventory:[item('Bladed Fan'),item('Parrying Dagger','secondary')]});
 const faces=[4,2,4,3];let i=0;
 const raw={dice:[4,4,3,6],modifier:2,critical_bonus:24,total:43};
 const result=applyDamageDiceDefense(raw,sources,()=>faces[i++]);
 assert.equal(i,4);assert.deepEqual(result.damageDiceDefense.discarded,[4,4,3]);assert.equal(result.total,32);assert.deepEqual(raw.dice,[4,4,3,6]);
 assert.throws(()=>applyDamageDiceDefense(raw,sources,()=>0),/out of range/);
 const crit={family:'gm_d20',kind:'attack',success:true,critical:'attack_success'};
 let j=0;const d=gmAttackDamage(crit,'2d6+2',()=>[4,4,4,1][j++],[sources[0]]);
 assert.equal(d.total,14);assert.deepEqual(d.damageDiceDefense.discarded,[4,4]);
 assert.equal(gmAttackDamage({...crit,success:false},'2d6+2',()=>{throw Error('unexpected draw')},sources),null);
});

test('peer damage contributions preserve natural faces, counted damage and actual bonus dice',()=>{
 const source=damageDiceDefenseSources({level:2,proficiency:2,inventory:[item('Bladed Fan')]});
 const damage={expression:'3d8+2',rolled:[1,4,6],dice:[4,6],modifier:2,criticalBonus:16,coating:{die:4,criticalBonus:6},conditionalBonus:{die:2,criticalBonus:6},secondary:{amount:3},total:49};
 assert.deepEqual(peerDamageContributions(damage),[{face:4,value:4},{face:6,value:6},{face:4,value:4},{face:2,value:2}]);
 let i=0;const r=applyDamageDiceDefense(damage,source,()=>[4,2][i++],peerDamageContributions(damage));
 assert.equal(r.total,39);assert.deepEqual(r.damageDiceDefense.discarded,[4,4,2]);assert.equal(damage.total,49);
 const serrated={expression:'2d8+2',rolled:[1,8],dice:[8,8],total:18};
 i=0;const s=applyDamageDiceDefense(serrated,source,()=>[1,2][i++],peerDamageContributions(serrated));
 assert.equal(s.total,10);assert.deepEqual(s.damageDiceDefense.discarded,[1]);
});
test('exact printed Parry sources qualify for acquisition with or without corroborating feature text',async()=>{
 const {acquiredWeaponEquipQualified}=await import('../../src/v2/rules/pc-attack.js');
 for(const name of ['Bladed Fan','Parrying Dagger']){
  const full=item(name),{features,feature,...omitted}=full;
  assert.equal(acquiredWeaponEquipQualified(full),true);
  assert.equal(acquiredWeaponEquipQualified(omitted),true);
  assert.equal(acquiredWeaponEquipQualified({...full,features:['Invented Feature']}),false);
 }
});