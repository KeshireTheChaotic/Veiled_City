import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {consumableDamageCoating} from '../../src/v2/rules/srd-consumable-effects.js';
import {createWeaponConsumableDamage} from '../../src/v2/rules/weapon-consumable-damage.js';

test('each printed coating specifies its own damage type and die',()=>{
 const rules=[
  ['Grindletooth Venom','physical',6],['Improved Grindletooth Venom','physical',8],
  ['Redthorn Saliva','physical',12],['Mythic Dust','magic',12]
 ];
 for(const [name,damageType,sides] of rules)assert.deepEqual(consumableDamageCoating(name),{damageType,sides});
 assert.equal(consumableDamageCoating('Unknown Dust'),null);
});

test('a claimed coating stays on that exact owned weapon until its damage settlement',t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const coatings=createWeaponConsumableDamage(db),actor={actorId:'pc',ownerUserId:'u',controlRevision:'1'};
 const weapon={id:'weapon',name:'Arcane Wand',damage_type:'magic'};
 const receipt={id:'use',campaignId:'c',actorId:'pc',ownerUserId:'u',kind:'native_consumable_use',effectsCommitted:true,
  consumable:{name:'Mythic Dust',controlRevision:'1',coating:{damageType:'magic',sides:12,itemId:weapon.id,name:weapon.name}}};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',receipt.id,JSON.stringify(receipt));
 coatings.activate(receipt);
 assert.equal(coatings.available('c','pc','weapon'),false);
 assert.equal(coatings.inspect('c',actor,{...weapon,id:'identical-spare'}),null);
 assert.throws(()=>coatings.inspect('c',actor,{...weapon,damage_type:'physical'}),/reconciliation/);
 const coating=coatings.inspect('c',actor,weapon);
 coatings.reserve('c','pc',coating,'damage-request');
 assert.deepEqual(coatings.inspect('c',actor,weapon,'damage-request'),coating);
 assert.throws(()=>coatings.inspect('c',actor,weapon,'different-request'),/held/);
 assert.throws(()=>coatings.consume('c','pc',coating,'different-request'),/claimed/);
 coatings.consume('c','pc',coating,'damage-request');
 assert.equal(coatings.inspect('c',actor,weapon),null);
 assert.equal(coatings.available('c','pc','weapon'),true);
});

test('SRD pp.53,80-81 stacked coatings share one exact weapon damage claim',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 let store=createWeaponConsumableDamage(db);
 const actor={actorId:'pc',ownerUserId:'u',controlRevision:'1'},weapon={id:'weapon',name:'Sword',damage_type:'physical'};
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const dose=(id,name,sides)=>{const receipt={id,campaignId:'c',actorId:'pc',ownerUserId:'u',kind:'native_consumable_use',effectsCommitted:true,consumable:{name,controlRevision:'1',coating:{damageType:'physical',sides,itemId:weapon.id,name:weapon.name}}};insert.run('c',id,JSON.stringify(receipt));store.activate(receipt);return receipt;};
 const first=dose('one','Grindletooth Venom',6);dose('two','Improved Grindletooth Venom',8);dose('three','Redthorn Saliva',12);
 assert.throws(()=>store.activate(first),/already pending/);
 const stack=store.inspect('c',actor,weapon);assert.deepEqual(stack.doses.map(v=>v.sides),[6,8,12]);assert.deepEqual(store.activeEffectSources('c',actor,[weapon]).map(v=>[v.kind,v.sourceRef,v.terms.sides]),[['next_weapon_damage','one',6],['next_weapon_damage','two',8],['next_weapon_damage','three',12]]);assert.equal(store.inspect('c',actor,{...weapon,id:'other'}),null);
 store.reserve('c','pc',stack,'q');store=createWeaponConsumableDamage(db);
 assert.deepEqual(store.inspect('c',actor,weapon,'q'),stack);assert.throws(()=>store.inspect('c',actor,weapon),/held/);assert.throws(()=>store.activeEffectSources('c',actor,[weapon]),/held/);
 assert.throws(()=>store.consume('c','pc',{...stack,doses:stack.doses.slice(1)},'q'),/claimed/);
 store.consume('c','pc',stack,'q');assert.equal(store.inspect('c',actor,weapon),null);assert.deepEqual(store.activeEffectSources('c',actor,[weapon]),[]);
});
