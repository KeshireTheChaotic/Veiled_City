import test from 'node:test';
import assert from 'node:assert/strict';
import {incomingDamageOutcome} from '../../src/v2/rules/incoming-damage.js';
import {armorSlotMarkPlan} from '../../src/v2/rules/native-resource-plan.js';
import {incomingAttackRollTerms,armorAttackDefenseDecision} from '../../src/v2/rules/armor-attack-defense.js';
test('SRD pp. 73-74 shared Armor marking counts each actual paid slot and rejects overpayment',()=>{
 const balance={current:1,max:3};
 assert.deepEqual(armorSlotMarkPlan(balance,2,{stressPerMark:1}),{armor:{before:1,after:3,delta:2},stressBatches:[1,1],hopeAward:0});
 assert.deepEqual(armorSlotMarkPlan(balance,2,{hopePerMark:1}),{armor:{before:1,after:3,delta:2},stressBatches:[],hopeAward:2});
 assert.equal(armorSlotMarkPlan(balance,0,{hopePerMark:1}).hopeAward,0);
 assert.deepEqual(armorSlotMarkPlan(balance,0,{stressPerMark:1}).stressBatches,[]);
 assert.throws(()=>armorSlotMarkPlan(balance,3));assert.throws(()=>armorSlotMarkPlan(balance,-1));assert.throws(()=>armorSlotMarkPlan(balance,1,{stressPerMark:1,hopePerMark:1}));
 assert.deepEqual(balance,{current:1,max:3});
});
test('SRD pp. 53,73-74 pre-attack modifier uses a qualified source and cancels advantage',()=>{
 const source={itemId:'armor',itemHash:'a'.repeat(64),kind:'attack_disadvantage',cost:1,slots:{current:0,max:4}};
 const terms={attackBonus:2,evasion:12,advantage:true,disadvantage:false,preAttackDefense:source};
 assert.deepEqual(incomingAttackRollTerms(terms,armorAttackDefenseDecision),{kind:'attack',modifier:2,difficulty:12,advantage:false,disadvantage:false});
 assert.equal(incomingAttackRollTerms({...terms,advantage:false},armorAttackDefenseDecision).disadvantage,true);
 assert.throws(()=>incomingAttackRollTerms(terms,armorAttackDefenseDecision,3));
 const d4={...terms,preAttackDefense:{...source,kind:'evasion_die',sides:4}};
 assert.equal(incomingAttackRollTerms(d4,armorAttackDefenseDecision,4).difficulty,16);assert.throws(()=>incomingAttackRollTerms(d4,armorAttackDefenseDecision,5));
 assert.throws(()=>incomingAttackRollTerms({...terms,preAttackDefense:{...source,cost:0}},armorAttackDefenseDecision));
});
// SRD pp. 50, 74, 93: a mandatory Stress mark over capacity is HP instead.
import {npcImposedStressOutcome,settleNpcAttackStress,verifyNpcAttackStress} from '../../src/v2/rules/npc-attack-stress.js';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
test('source-qualified attack Stress receipt uses remaining NPC HP, marked Stress and exact resource revision',()=>{
 const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
  const before={kind:'native_npc_resources',campaignId:'c',actorId:'npc',profileHash:'b'.repeat(64),revision:1,status:'active',hp:{current:1,max:1},stress:{current:0,max:0}};
  const ref='npc-resources:'+hash('npc');
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',ref,JSON.stringify(before));
  const terms={npcId:'npc',statblockRevision:before.profileHash,attackStress:{itemId:'armor',itemHash:'a'.repeat(64),amount:1,resourceRevision:1}};
  const receipt=settleNpcAttackStress(db,'c',terms);
  assert.equal(receipt.hpMarked,1);assert.equal(receipt.stressMarked,0);assert.equal(receipt.after.hp.current,0);
  assert.equal(receipt.after.revision,2);assert.deepEqual(JSON.parse(db.prepare('SELECT data FROM vk3_action_events').get().data),receipt.after);
  verifyNpcAttackStress('c',terms,{attackStress:receipt});
  assert.throws(()=>verifyNpcAttackStress('c',terms,{attackStress:{...receipt,hpMarked:0}}));
  assert.throws(()=>verifyNpcAttackStress('c',terms,{}));assert.throws(()=>settleNpcAttackStress(db,'c',terms));
  assert.deepEqual(npcImposedStressOutcome({hp:{current:2,max:3},stress:{current:0,max:3}},2),{hp:{current:2,max:3},stress:{current:2,max:3},hpMarked:0,stressMarked:2});
 }finally{db.close();}
});
const input={damage:8,major:8,severe:16,hp:{current:0,max:6},armorSlots:{current:0,max:3},defenses:{resistance:'none',armorReduction:1,armorAllowed:true},useArmor:false};
test('PC damage boundaries, resistance rounding and both reviewed Armor reductions preserve marked-resource semantics',()=>{
  const cases=[
    [0,'none',false,1,0,0,0],[1,'none',false,1,1,1,1],[7,'none',false,1,7,1,1],
    [8,'none',false,1,8,2,2],[15,'none',false,1,15,2,2],[16,'none',false,1,16,3,3],
    [15,'half',false,1,8,2,2],[16,'half',false,1,8,2,2],[31,'half',false,1,16,3,3],
    [99,'immune',false,1,0,0,0],[8,'none',true,1,8,2,1],[16,'none',true,1,16,3,2],
    [8,'none',true,2,8,2,0],[16,'none',true,2,16,3,1],[1,'none',true,1,1,1,0]
  ];
  for(const [damage,resistance,useArmor,armorReduction,after,base,marks] of cases){
    const value={...input,damage,useArmor,defenses:{...input.defenses,resistance,armorReduction}},snapshot=structuredClone(value),result=incomingDamageOutcome(value);
    assert.equal(result.damageAfterResistance,after);assert.equal(result.baseMarks,base);assert.equal(result.hpMarks,marks);assert.equal(result.hp.current,marks);assert.equal(result.armorSlots.current,useArmor?1:0);assert.equal(result.effectsCommitted,false);assert.equal(result.deathChoiceRequired,false);assert.deepEqual(value,snapshot);
  }
});
test('HP saturation requests an owner death choice without choosing death, including Armor prevention at the boundary',()=>{
  const capped=incomingDamageOutcome({...input,damage:16,hp:{current:5,max:6}});assert.equal(capped.hpMarks,1);assert.equal(capped.hp.current,6);assert.equal(capped.deathChoiceRequired,true);
  const prevented=incomingDamageOutcome({...input,hp:{current:5,max:6},useArmor:true,defenses:{...input.defenses,armorReduction:2}});assert.equal(prevented.hpMarks,0);assert.equal(prevented.deathChoiceRequired,false);assert.equal(prevented.armorSlots.current,1);
});
test('missing native numeric terms, unavailable/inapplicable Armor and immune/zero damage cannot fabricate resource effects',()=>{
  for(const patch of [{damage:-1},{damage:NaN},{major:0},{severe:7},{hp:{current:7,max:6}},{hp:{current:0,max:13}},{armorSlots:{current:4,max:3}},{useArmor:'yes'},{defenses:{...input.defenses,armorReduction:3}}])assert.throws(()=>incomingDamageOutcome({...input,...patch}));
  assert.throws(()=>incomingDamageOutcome({...input,useArmor:true,armorSlots:{current:3,max:3}}),/Available applicable/);
  assert.throws(()=>incomingDamageOutcome({...input,useArmor:true,defenses:{...input.defenses,armorAllowed:false}}),/Available applicable/);
  for(const patch of [{damage:0},{defenses:{...input.defenses,resistance:'immune'}}])assert.throws(()=>incomingDamageOutcome({...input,...patch,useArmor:true}),/No positive damage/);
});

// SRD 2.0 pp. 73-74: Warded, Physical, Magic and Fortified.
import {nativeStaticArmorDefense} from '../../src/v2/rules/srd-armor-profiles.js';
import {qualifiedStaticDefense,incomingDefenseTermsValid,mitigatedIncomingDamage} from '../../src/v2/rules/incoming-damage.js';
function staticArmor(name,tier,level,major,severe,score,marked=0){
 return {level,inventory:[{name,category:'armor',tier,id:'armor',equipped:true}],thresholds:{major:major+level,severe:severe+level},resources:{armor:{current:marked,max:score}}};
}
test('Warded reduces magic damage by Armor Score before thresholds, including fully marked Armor',()=>{
 for(const marked of [0,4]){
  const data=staticArmor('Elundrian Chain Armor',2,2,9,21,4,marked);
  const {defenses}=nativeStaticArmorDefense(data,'magic');
  assert.equal(qualifiedStaticDefense(defenses),true);assert.equal(defenses.flatReduction,4);
  const terms={...data.thresholds,hp:{current:0,max:6},armorSlots:data.resources.armor,defenses,useArmor:false};
  for(const [damage,expected] of [[4,0],[14,1],[15,2],[26,2],[27,3]]){
   const out=incomingDamageOutcome({...terms,damage});assert.equal(out.hpMarks,expected);assert.equal(out.damageAfterFlatReduction,Math.max(0,damage-4));assert.equal(out.armorSlots.current,marked);
  }
  assert.equal(mitigatedIncomingDamage(4,defenses),0);
  assert.throws(()=>incomingDamageOutcome({...terms,damage:4,useArmor:true}),/Armor/);
  assert.equal(nativeStaticArmorDefense(data,'physical').defenses.flatReduction,undefined);
 }
});
test('Physical and Magic Armor restrict only incompatible Armor slot expenditure',()=>{
 for(const [name,allowed] of [['Bladefare Armor','physical'],["Monett's Cloak",'magic']]){
  const data=staticArmor(name,3,5,16,39,6);
  for(const type of ['physical','magic']){
   const {defenses}=nativeStaticArmorDefense(data,type);
   assert.equal(qualifiedStaticDefense(defenses),true);
   assert.equal(defenses.armorAllowed,type===allowed);
   const terms={...data.thresholds,hp:{current:0,max:6},armorSlots:data.resources.armor,defenses,damage:44};
   assert.equal(incomingDamageOutcome({...terms,useArmor:false}).hpMarks,3);
   if(type===allowed)assert.equal(incomingDamageOutcome({...terms,useArmor:true}).hpMarks,2);
   else assert.throws(()=>incomingDamageOutcome({...terms,useArmor:true}),/Armor Slot/);
  }
 }
});
test('static Armor proof rejects mismatched equipped profile and unqualified flat mitigation',()=>{
 const data=staticArmor('Elundrian Chain Armor',2,2,9,21,4);
 const {defenses}=nativeStaticArmorDefense(data,'magic');
 assert.throws(()=>nativeStaticArmorDefense({...data,level:1},'magic'),/Exact equipped/);
 assert.throws(()=>nativeStaticArmorDefense({...data,thresholds:{major:4,severe:5}},'magic'),/baseline/);
 assert.throws(()=>nativeStaticArmorDefense({...data,inventory:[...data.inventory,{...data.inventory[0],id:'other'}]},'magic'),/Exact equipped/);
 for(const patch of [{sourceRef:'base'},{flatReduction:-1},{flatReduction:13},{armorReduction:2},{resistance:'half'}])assert.equal(incomingDefenseTermsValid({...defenses,...patch}),false);
});

// SRD pp. 50, 58-60, 67, 69, 72: shared severity and compulsory Stress.
test('weapon riders use actual post-Armor severity and shared Stress overflow',()=>{
 const stress={current:3,max:6},riders={deadly:false,nonlethal:false,poisonous:false,stressOnHit:0};
 const resolve=(terms={},effect={})=>incomingDamageOutcome({...input,stress,...terms,riders:{...riders,...effect}});
 assert.equal(resolve({damage:16},{deadly:true}).hpMarks,4);
 assert.equal(resolve({damage:16,useArmor:true},{deadly:true}).hpMarks,2);
 let result=resolve({damage:16,useArmor:true},{nonlethal:true});
 assert.equal(result.hpMarks,0);assert.equal(result.stressMarked,2);assert.equal(result.armorSlots.current,1);
 result=resolve({damage:16,stress:{current:5,max:6},hp:{current:5,max:6}},{nonlethal:true});
 assert.equal(result.stress.current,5);assert.equal(result.hpMarks,1);assert.equal(result.stressOverflowHp,1);assert.equal(result.deathChoiceRequired,true);
 result=resolve({damage:0,defenses:{...input.defenses,resistance:'immune'}},{stressOnHit:2});
 assert.equal(result.hpMarks,0);assert.equal(result.stress.current,5);
 result=resolve({damage:16,hp:{current:4,max:6}},{poisonous:true});
 assert.equal(result.hpMarks,2);assert.equal(result.stressMarked,2);
 assert.equal(result.deathChoiceRequired,true);
 assert.throws(()=>resolve({},{stressOnHit:-1}),/weapon riders/);
});

// SRD pp. 50, 72-74: Bulky triggers only on actual Severe damage.
test('all four printed Bulky profiles qualify and use compulsory Stress overflow',()=>{
 for(const [name,tier,level,major,severe,score] of [['Banded Armor',1,1,8,16,4],['Improved Banded Armor',2,2,13,27,5],['Advanced Banded Armor',3,5,15,34,6],['Legendary Banded Armor',4,8,17,43,7]]){
  const data=staticArmor(name,tier,level,major,severe,score),{defenses}=nativeStaticArmorDefense(data,'physical');
  assert.equal(qualifiedStaticDefense(defenses),true);
  const terms={...input,...data.thresholds,damage:data.thresholds.severe,armorSlots:data.resources.armor,defenses:{...defenses,severeStress:defenses.sourceRef},stress:{current:5,max:6}};
  assert.equal(incomingDamageOutcome(terms).stressMarked,1);
  assert.equal(incomingDamageOutcome({...terms,useArmor:true}).stressMarked,0);
  assert.equal(incomingDamageOutcome({...terms,damage:terms.damage-1}).stressMarked,0);
  const full=incomingDamageOutcome({...terms,stress:{current:6,max:6},hp:{current:2,max:6}});
  assert.equal(full.hpMarks,4);assert.equal(full.stressOverflowHp,1);assert.equal(full.deathChoiceRequired,true);
  assert.throws(()=>incomingDamageOutcome({...terms,defenses:{...terms.defenses,severeStress:'unverified'}}),/printed Severe Stress/);
 }
});

// SRD pp. 50,68,73: hit-triggered Stress precedes damage and voluntary Lined mitigation.
test('paid compulsory pre-damage Stress preserves overflow attribution and Lined capacity',()=>{
 const riders={deadly:false,nonlethal:false,poisonous:false,preDamageStress:1,stressOnHit:0};
 const full=incomingDamageOutcome({...input,damage:16,hp:{current:5,max:6},stress:{current:6,max:6},riders});
 assert.equal(full.hpMarks,1);assert.equal(full.stressOverflowHp,1);assert.equal(full.deathChoiceRequired,true);
 const lined={...input.defenses,minorStressNegation:'armor:minor-stress:'+'a'.repeat(64)};
 assert.throws(()=>incomingDamageOutcome({...input,damage:1,defenses:lined,useStress:true,stress:{current:5,max:6},riders}),/Available Stress/);
 const paid=incomingDamageOutcome({...input,damage:1,defenses:lined,useStress:true,stress:{current:4,max:6},riders});
 assert.equal(paid.stress.current,6);assert.equal(paid.hpMarks,0);
});

import {hpMarkStressPlan} from '../../src/v2/rules/npc-attack-stress.js';
test('SRD p.74 HP-mark retaliation imposes equal Stress as a batch only on d4 face 4',()=>{
 const before={kind:'native_npc_resources',campaignId:'c',actorId:'npc',profileHash:'b'.repeat(64),revision:1,status:'active',hp:{current:3,max:3},stress:{current:0,max:3}};
 const terms={npcId:'npc',statblockRevision:before.profileHash,hpMarkStress:{itemId:'armor',itemHash:'a'.repeat(64),resourceRevision:1}};
 const two=hpMarkStressPlan('c',terms,before,2,4);assert.equal(two.stressMarked,2);assert.equal(two.after.stress.current,2);assert.equal(two.hpMarked,0);
 for(const face of [1,2,3])assert.deepEqual(hpMarkStressPlan('c',terms,before,2,face).after,before);
 const overflow=hpMarkStressPlan('c',terms,{...before,stress:{current:2,max:3}},2,4);assert.equal(overflow.stressMarked,0);assert.equal(overflow.hpMarked,1);assert.equal(overflow.after.hp.current,2);
 for(const marks of [0,-1,13])assert.throws(()=>hpMarkStressPlan('c',terms,before,marks,4));
 assert.throws(()=>hpMarkStressPlan('c',terms,before,1,5));assert.throws(()=>hpMarkStressPlan('c',terms,{...before,revision:2},1,4));
});
