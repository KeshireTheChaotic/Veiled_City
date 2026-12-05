import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
import {adversaryTaxonomyProof,signalProfileHash} from '../../src/v2/rules/adversary-taxonomy.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {acquiredWeaponEquipQualified,sheetWeapons,weaponUseEligible,sourceWeaponDamageRule} from '../../src/v2/rules/pc-attack.js';
const catalog=createAdversaryCatalog(fileURLToPath(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url))),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const proof=p=>({profileRef:p.profileRef,profileHash:p.sourceHash,profileSourceRef:p.sourceRef});
test('Veiled City Disruptive shares exact Signal taxonomy and source-defined spirits; names and tags cannot qualify',()=>{
 let signal=0,spirit=0;
 for(const entry of catalog.listAdversaries()){
  const p=catalog.findAdversary(entry.profileRef),result=adversaryTaxonomyProof(proof(p),p);
  signal+=Number(result.signal);spirit+=Number(result.spirit);
  assert.equal(result.signal,signalProfileHash(p.profileRef)===p.sourceHash);
 }
 assert.equal(signal,8);assert.equal(spirit,4);
 const mortal=catalog.findAdversary('adversary:aster-vale-contractor');
 assert.deepEqual(adversaryTaxonomyProof({...proof(mortal),name:'Ghost',taxonomy:['signal','spirit']},mortal),{profileRef:mortal.profileRef,profileHash:mortal.sourceHash,signal:false,spirit:false});
 const p=catalog.findAdversary('adversary:river-hound'),changed={...p,template:{...p.template,desc:'changed'}};
 changed.sourceHash=hash(changed.template);
 assert.throws(()=>adversaryTaxonomyProof(proof(changed),changed),/taxonomy source changed/);
 assert.throws(()=>adversaryTaxonomyProof({...proof(p),profileSourceRef:'forged'},p),/Exact adversary taxonomy source/);
});
test('Veiled City Disruptive accepts exact catalog acquisition and omitted declarations, rejects forged structured source',()=>{
 const item={...inventoryExchangeCatalog('Choirbreaker Rifle'),id:'rifle',equipped:true},data=inventory=>({level:5,inventory});
 const eligible=inventory=>{const sheet=data(inventory),w=sheetWeapons(sheet).find(v=>v.name===item.name);return !!w&&weaponUseEligible(sheet,w);};
 assert.ok(acquiredWeaponEquipQualified(item));assert.ok(eligible([item]));
 const {feature,features,...omitted}=item;assert.ok(eligible([omitted]));
 for(const invalid of [{...item,features:['Fake']},{...item,hands:1},{...item,category:'item'},{...item,storage:'vault'},{...item,disposition:'thrown'},{...item,damage_modifier:5}])assert.equal(eligible([invalid]),false);
 assert.equal(eligible([item,{...item,id:'second',name:'Another weapon'}]),false);
 assert.equal(sourceWeaponDamageRule(sheetWeapons(data([item]))[0]).severityStress.minimumSeverity,3);
});
