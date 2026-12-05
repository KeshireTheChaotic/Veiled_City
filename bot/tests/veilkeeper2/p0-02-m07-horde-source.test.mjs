import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
import {nativeHordeDamage} from '../../src/v2/rules/standard-attack-candidate.js';
import {hordeDamageExpression} from '../../src/frameworks/daggerheart/standard-damage-passives.js';
const catalog=createAdversaryCatalog(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url));
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('SRD pp. 93-94: all four printed Veiled City Horde expressions use shared half-marked HP arithmetic',()=>{
 for(const [name,normal,reduced] of [['ritual-enforcement-team','2d8+3','1d8+3'],['blacksite-null-team','3d8+5','2d8+5'],['wraith-pack','2d8+4','1d8+4'],['green-root-host','4d8+12','3d8+8']]){
  const p=catalog.findAdversary('adversary:'+name),max=p.template.hp;
  for(let current=0;current<=max;current++){
   const actual=nativeHordeDamage(p,{profileHash:p.sourceHash,hp:{current,max}},normal);
   assert.equal(actual,max-current>=Math.ceil(max/2)?reduced:normal);
   assert.equal(actual,hordeDamageExpression({hp_current:current,hp_max:max},normal,reduced));
  }
  const changed=structuredClone(p);changed.template.features[0]+=' changed';changed.sourceHash=hash(changed.template);
  assert.throws(()=>nativeHordeDamage(changed,{profileHash:changed.sourceHash,hp:{current:max,max}},normal),/Exact printed Horde/);
  assert.throws(()=>nativeHordeDamage(p,{profileHash:p.sourceHash,hp:{current:max,max:max+1}},normal),/Current Horde/);
 }
});
