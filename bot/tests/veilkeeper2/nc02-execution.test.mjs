import assert from 'node:assert/strict';
import test from 'node:test';
import {imposedStressBatchPlan,voluntaryRollCostPlan} from '../../src/v2/rules/native-resource-plan.js';
import {weaponStressBatches} from '../../src/v2/rules/damage-severity.js';

test('SRD pp. 50, 93: compulsory Stress resolves each source batch in order',()=>{
 const start=Object.freeze({current:1,max:3});
 const batches=Object.freeze([3,1,2,1]);
 assert.deepEqual(imposedStressBatchPlan(start,batches,2),{before:1,after:3,delta:2,hpMarked:2});
 assert.deepEqual(imposedStressBatchPlan(start,[1,3,2,1],1),{before:1,after:3,delta:2,hpMarked:1});
 assert.deepEqual(imposedStressBatchPlan(start,[3,1],0),{before:1,after:2,delta:1,hpMarked:0});
 assert.deepEqual(imposedStressBatchPlan(start,[],2),{before:1,after:1,delta:0,hpMarked:0});
});

test('SRD pp. 58–60, 67, 69: individual on-hit marks and substituted damage keep their batch boundaries',()=>{
 const start={current:0,max:3};
 const separate=weaponStressBatches({stressOnHit:2,nonlethal:true,poisonous:false},2,0);
 const poison=weaponStressBatches({stressOnHit:0,nonlethal:false,poisonous:true},0,3);
 assert.deepEqual(separate,[1,1,2]);
 assert.deepEqual(imposedStressBatchPlan(start,separate,3),{before:0,after:2,delta:2,hpMarked:1});
 assert.deepEqual(poison,[3]);
 assert.deepEqual(imposedStressBatchPlan({current:1,max:3},poison,3),{before:1,after:1,delta:0,hpMarked:1});
});

test('invalid batches fail without changing the supplied state and voluntary costs cannot overflow',()=>{
 const stress=Object.freeze({current:1,max:2});
 for(const [batches,hp] of [[null,1],[[1,0],1],[[1,1.5],1],[Array(1),1],[[1],-1],[[1],Infinity]]){
  assert.throws(()=>imposedStressBatchPlan(stress,batches,hp));
 }
 assert.throws(()=>imposedStressBatchPlan({current:3,max:2},[],0));
 assert.throws(()=>voluntaryRollCostPlan({life:{stress}},'stress',2));
 assert.deepEqual(stress,{current:1,max:2});
});

// Compare the proposed pure consolidation to the exact existing NPC and PC
// post-damage loops. PC HP are marked slots; NPC HP are remaining slots.
// Do not combine the pre-damage Draining step with these later batches.
import {imposedStressPlan} from '../../src/v2/rules/native-resource-plan.js';

test('ordered batch plan matches both existing settlement loops for every bounded probe',()=>{
 const sequences=[[],[1],[2],[3],[1,1],[2,1],[1,2],[3,1,2],[1,3,2,1]];
 let probes=0;
 for(let max=0;max<=12;max++)for(let current=0;current<=max;current++)for(let remaining=0;remaining<=12;remaining++)for(const batches of sequences){
  const balance={current,max};
  let npcHp=remaining,pcHp=12-remaining,npcStress=balance,pcStress=balance,npcDelta=0,pcOverflow=0;
  for(const amount of batches){
   const n=imposedStressPlan(npcStress,amount);
   npcStress={...npcStress,current:n.after};npcDelta+=n.delta;
   if(n.hpMarked&&npcHp>0)npcHp--;
   const p=imposedStressPlan(pcStress,amount);
   pcStress={...pcStress,current:p.after};
   if(p.hpMarked&&pcHp<12){pcHp++;pcOverflow++;}
  }
  const proposed=imposedStressBatchPlan(balance,batches,remaining);
  assert.deepEqual(proposed,{before:current,after:npcStress.current,delta:npcDelta,hpMarked:remaining-npcHp});
  assert.equal(proposed.after,pcStress.current);
  assert.equal(proposed.hpMarked,pcOverflow);
  assert.equal(12-remaining+proposed.hpMarked,pcHp);
  assert.deepEqual(balance,{current,max});
  probes++;
 }
 assert.equal(probes,10647);
});

import {markedSlotRecoveryPlan,conditionalRecoveryPlan,nativeResourcePlan,hopeCapacityPlan} from '../../src/v2/rules/native-resource-plan.js';
import {planConsumable} from '../../src/v2/rules/srd-consumable-effects.js';
import {pcEffectResource} from '../../src/v2/rules/pc-resources.js';

test('SRD pp. 50, 52-53, 60, 80-84: capped marked-slot recovery is bounded and pure',()=>{
 for(let max=0;max<=12;max++)for(let current=0;current<=max;current++)for(const amount of [0,1,2,3,4,5,6,12,Number.MAX_SAFE_INTEGER]){
  const pool=Object.freeze({current,max});
  const expected=nativeResourcePlan(pool,-Math.min(current,amount));
  assert.deepEqual(markedSlotRecoveryPlan(pool,amount),expected);
  assert.ok(Object.isFrozen(markedSlotRecoveryPlan(pool,amount)));
 }
 for(const bad of [-1,0.5,NaN,Infinity,undefined,'2',Number.MAX_SAFE_INTEGER+1])assert.throws(()=>markedSlotRecoveryPlan({current:1,max:6},bad));
 for(const bad of [null,{}, {current:3,max:2},{current:-1,max:6},{current:1,max:6,untrusted:true}])assert.throws(()=>markedSlotRecoveryPlan(bad,1));
 assert.throws(()=>nativeResourcePlan({current:1,max:6},-2)); // payment cannot silently clamp
 assert.deepEqual(hopeCapacityPlan(1,-1),{before:1,after:0,delta:-1}); // distinct scar semantics
});

test('SRD p. 60 conditional recovery retains all faces and no extra draws',()=>{
 for(let marked=0;marked<=6;marked++)for(const resource of ['hp','stress'])for(let face=1;face<=6;face++){
  const pool={current:marked,max:6},rule={resource,amount:2,face:6,sides:6};
  assert.deepEqual(conditionalRecoveryPlan(pool,rule,face),markedSlotRecoveryPlan(pool,face===6?2:0));
 }
 assert.throws(()=>conditionalRecoveryPlan({current:1,max:6},{resource:'hope',amount:1,face:6,sides:6},6));
 assert.throws(()=>conditionalRecoveryPlan({current:1,max:6},{resource:'hp',amount:1,face:6,sides:6},7));
});

test('SRD pp. 80-83: existing consumable plans match shared capped recovery, with paid recovery distinct',()=>{
 const pc=marked=>({hope:{hope:2,cap:4,revision:1},life:{status:'active',stress:{current:marked,max:6},revision:1},defenses:{hp:{current:marked,max:6},armorSlots:{current:marked,max:6},revision:1}});
 for(let marked=0;marked<6;marked++){
  const state=pc(marked),pool={current:marked,max:6};
  for(const [name,resource,bonus] of [['Minor Health Potion','hp',0],['Health Potion','hp',1],['Major Health Potion','hp',2],['Minor Stamina Potion','stress',0],['Stamina Potion','stress',1],['Major Stamina Potion','stress',2]]){
   assert.deepEqual(planConsumable(name,null,state).draw,{expression:'1d4'+(bonus?`+${bonus}`:''),clear:resource});
   for(let face=1;face<=4;face++){
    let calls=0;const result=planConsumable(name,null,state,sides=>{assert.equal(sides,4);calls++;return face;});
    assert.equal(calls,1);assert.deepEqual(result.plans[resource],markedSlotRecoveryPlan(pool,face+bonus));
   }
  }
  for(const [choice,resource,amount] of [[1,'hp',1],[2,'armor',2]])assert.deepEqual(planConsumable('Self-Sewing Thread',choice,state).plans[resource],markedSlotRecoveryPlan(pool,amount));
  for(let face=1;face<=6;face++){
   let calls=0;const result=planConsumable('Sun Tree Sap',null,state,sides=>{assert.equal(sides,6);calls++;return face;});assert.equal(calls,1);
   if(face===1)assert.deepEqual(result.plans.hopeCap,hopeCapacityPlan(4,-1));
   else assert.deepEqual(result.plans[face<=4?'stress':'hp'],markedSlotRecoveryPlan(pool,face<=4?3:2));
  }
  assert.deepEqual(planConsumable('Snap Powder',null,state).plans.hp,markedSlotRecoveryPlan(pool,1));
  for(const resource of ['hp','stress'])assert.deepEqual(planConsumable("Godling's Pomelo",null,state).plans[resource],markedSlotRecoveryPlan(pool,marked));
  for(let n=1;n<=Math.min(2,marked);n++)assert.deepEqual(planConsumable('Armor Stitcher',n,state).plans,{hope:nativeResourcePlan({current:2,max:4},-n),armor:nativeResourcePlan(pool,-n)});
  assert.throws(()=>planConsumable('Armor Stitcher',Math.min(2,marked)+1,state));
 }
});

test('PC resource adapter can reuse arithmetic without changing recovery versus cost semantics',()=>{
 for(let max=0;max<=12;max++)for(let current=0;current<=max;current++)for(const amount of [-Number.MAX_SAFE_INTEGER,-13,-2,-1,0,1,2,13,Number.MAX_SAFE_INTEGER]){
  const pool={current,max};
  for(const resource of ['hp','stress','armor']){
   const data={resources:{[resource]:pool}};
   const candidate=()=>amount<0?markedSlotRecoveryPlan(pool,-amount):nativeResourcePlan(pool,amount);
   if(amount>max-current){assert.throws(()=>candidate());assert.throws(()=>pcEffectResource(data,resource,amount),{code:'PC_EFFECT_AUTHORITY'});}
   else{const result=candidate();assert.deepEqual(pcEffectResource(data,resource,amount),{before:result.before,after:result.after,max});}
  }
 }
 for(let max=0;max<=6;max++)for(let current=0;current<=max;current++)for(const amount of [-7,-2,-1,0,1,2,7]){
  const data={resources:{hope:current,hope_max:max}};
  if(amount < -current || amount > max-current)assert.throws(()=>pcEffectResource(data,'hope',amount),{code:'PC_EFFECT_AUTHORITY'});
  else{const result=nativeResourcePlan({current,max},amount);assert.deepEqual(pcEffectResource(data,'hope',amount),{before:result.before,after:result.after,max});}
 }
});

import {postSeverityDamagePlan,damageSeverityMarks,addSevereHp,weaponMajorThreshold} from '../../src/v2/rules/damage-severity.js';
import {damageAfterMitigation,profileDamageMitigation} from '../../src/v2/rules/damage-mitigation.js';
import {incomingDamageOutcome} from '../../src/v2/rules/incoming-damage.js';

test('ordinary post-severity composition preserves PC marked HP and NPC remaining HP',()=>{
 let probes=0;
 for(let marks=0;marks<=4;marks++)for(let remaining=0;remaining<=12;remaining++)for(const nonlethal of [false,true])for(const poisonous of [false,true])for(const stressOnHit of [0,1,2,3]){
  const riders=Object.freeze({nonlethal,poisonous,stressOnHit});
  const expectedHp=nonlethal?0:Math.min(remaining,marks);
  const expectedBatches=Array(stressOnHit).fill(1);
  if(nonlethal&&marks)expectedBatches.push(marks);
  if(poisonous&&expectedHp)expectedBatches.push(expectedHp);
  const p=postSeverityDamagePlan(marks,remaining,riders);
  assert.deepEqual(p,{hpMarks:expectedHp,substitutedMarks:nonlethal?marks:0,stressBatches:expectedBatches});
  assert.equal(remaining-p.hpMarks,12-(12-remaining+p.hpMarks));
  assert.ok(Object.isFrozen(p)&&Object.isFrozen(p.stressBatches));probes++;
 }
 assert.equal(probes,1040);
 assert.deepEqual(postSeverityDamagePlan(3,1),{hpMarks:1,substitutedMarks:0,stressBatches:[]});
 for(const [marks,hp,riders] of [[5,6,null],[-1,6,null],[1,-1,null],[1,6,{nonlethal:1,poisonous:false,stressOnHit:0}],[1,6,{nonlethal:false,poisonous:false,stressOnHit:0,preDamageStress:1}],[1,6,{nonlethal:false,poisonous:false,stressOnHit:-1}]])assert.throws(()=>postSeverityDamagePlan(marks,hp,riders));
});

test('SRD damage order: typed mitigation then thresholds and Armor then riders, with actual HP caps',()=>{
 let probes=0;
 for(const damage of [0,1,7,8,15,16,32])for(const resistance of ['none','half','immune'])for(const reduction of [1,2])for(const useArmor of [false,true])for(const deadly of [false,true])for(const nonlethal of [false,true])for(const poisonous of [false,true])for(const hp of [0,5,6]){
  const major=8,severe=16,applied=damageAfterMitigation(damage,resistance),base=damageSeverityMarks(applied,major,severe);
  if(useArmor&&!base)continue;
  const stress={current:2,max:6},severity=Math.max(0,base-(useArmor?reduction:0)),marks=addSevereHp(severity,deadly),stressOnHit=1;
  const riders={deadly,nonlethal,poisonous,stressOnHit},p=postSeverityDamagePlan(marks,6-hp,{nonlethal,poisonous,stressOnHit});
  const batch=imposedStressBatchPlan(stress,p.stressBatches,6-hp-p.hpMarks);
  const actual=incomingDamageOutcome({damage,major,severe,hp:{current:hp,max:6},armorSlots:{current:0,max:3},defenses:{resistance,armorReduction:reduction,armorAllowed:true},useArmor,stress,riders});
  assert.equal(actual.baseMarks,base);assert.equal(actual.hp.current,hp+p.hpMarks+batch.hpMarked);assert.equal(actual.hpMarks,p.hpMarks+batch.hpMarked);
  assert.equal(actual.stress.current,batch.after);assert.equal(actual.stressOverflowHp??0,batch.hpMarked);assert.equal(actual.armorSlots.current,Number(useArmor));
  assert.equal(actual.deathChoiceRequired,actual.hp.current===6&&((!nonlethal&&marks>0)||batch.hpMarked>0));probes++;
 }
 assert.equal(probes,1584);
 assert.equal(profileDamageMitigation({physical:'immune',magic:'half'},['physical','magic']),'half');
 assert.equal(profileDamageMitigation({physical:'immune'},['physical','magic']),'none');
 assert.equal(damageSeverityMarks(6,weaponMajorThreshold(8,['Piercing']),16),2);
});

import {npcHpMarks} from '../../src/v2/rules/pc-attack.js';

test('NPC threshold and Draining boundaries preserve existing order; Minion defeat stays separate',()=>{
 let probes=0;
 for(const damage of [0,1,5,6,7,8,15,16,32])for(const resistance of ['none','half','immune'])for(const features of [[],['Piercing'],['Deadly'],['Piercing','Deadly']])for(const remaining of [1,2,6])for(const stress of [{current:0,max:2},{current:2,max:2}]){
  const applied=damageAfterMitigation(damage,resistance),marks=npcHpMarks('8 / 16',applied,remaining,features);
  assert.equal(marks,addSevereHp(damageSeverityMarks(applied,weaponMajorThreshold(8,features),16),features.includes('Deadly')));
  const pre=imposedStressPlan(stress,1),hpAfterDrain=remaining-pre.hpMarked;
  for(const nonlethal of [false,true]){
   const riders={nonlethal,poisonous:true,stressOnHit:1};
   const hpMarks=nonlethal?0:Math.min(hpAfterDrain,marks),batches=weaponStressBatches(riders,nonlethal?marks:0,hpMarks);
   const candidate=postSeverityDamagePlan(marks,hpAfterDrain,riders);
   assert.equal(candidate.hpMarks,hpMarks);assert.deepEqual(candidate.stressBatches,batches);
   const post=imposedStressBatchPlan({current:pre.after,max:stress.max},candidate.stressBatches,hpAfterDrain-candidate.hpMarks);
   assert.ok(remaining-pre.hpMarked-candidate.hpMarks-post.hpMarked>=0);
   probes++;
  }
 }
 assert.equal(probes,1296);
 assert.equal(npcHpMarks('\u2014',1,5,['Deadly']),5);
 assert.equal(npcHpMarks('\u2014',0,5,['Deadly']),0);
 assert.throws(()=>postSeverityDamagePlan(5,5)); // never route Minion overflow through ordinary severity
});

import {additionalTargetPaymentPlan} from '../../src/v2/rules/native-resource-plan.js';
import {attackCohortHitPlan,attackCohortDefenderPlan} from '../../src/v2/rules/damage-severity.js';
import {attackPreRollPayment,pairedWeaponRule,extraTargetWeaponRule} from '../../src/v2/rules/pc-attack.js';

test('printed additional-target payment variants reuse count arithmetic without selecting a target',()=>{
 const paired=[
  {name:'Katana',trait:'Agility',range:'Melee',damage:'d10+3',damageType:'physical',features:['Quick']},
  {name:'Enchanted Chakram',trait:'Finesse',range:'Close',damage:'d6+1',damageType:'magic',features:['Ricochet']}
 ];
 for(const weapon of paired){
  const rule=pairedWeaponRule(weapon);assert.ok(rule);
  const payment=attackPreRollPayment({weapon,additionalTarget:{}});
  assert.deepEqual(payment,{feature:rule.feature,...additionalTargetPaymentPlan(1,{resource:'stress',includesPrimary:false})});
 }
 const group=[
  {name:'Arc Wand',trait:'Presence',range:'Close',damage:'d8+6',damageType:'magic',features:['Bouncing']},
  {name:"Storm God's Greataxe",trait:'Strength',range:'Very Close',damage:'d10+9',damageType:'magic',features:['Bouncing']},
  {name:'Ricochet Axes',trait:'Agility',range:'Far',damage:'d6+11',damageType:'physical',features:['Bouncing']},
  {name:'Splintershaft Bow',trait:'Agility',range:'Far',damage:'d6+6',damageType:'magic',features:['Volleyed']}
 ];
 for(const weapon of group){
  const rule=extraTargetWeaponRule(weapon);assert.ok(rule,weapon.name);
  const projection={resource:rule.resource??'stress',includesPrimary:rule.includesPrimary};
  for(let count=Number(!rule.includesPrimary);count<=12;count++){
   const plan=additionalTargetPaymentPlan(count,projection);
   assert.deepEqual(attackPreRollPayment({weapon,additionalTargets:Array.from({length:count},()=>({}))}),{feature:rule.feature,...plan});
   for(let available=0;available<=12;available++){
    const balance={current:projection.resource==='stress'?12-available:Math.min(available,6),max:projection.resource==='stress'?12:6};
    const affordable=projection.resource==='stress'?available>=plan.amount:balance.current>=plan.amount;
    const pay=()=>nativeResourcePlan(balance,projection.resource==='stress'?plan.amount:-plan.amount);
    if(affordable)assert.equal(pay().delta,projection.resource==='stress'?plan.amount:-plan.amount);
    else assert.throws(pay);
   }
  }
 }
 assert.deepEqual(additionalTargetPaymentPlan(0,{resource:'stress',includesPrimary:true}),{resource:'stress',amount:1});
 for(const [count,rule] of [[0,{resource:'stress',includesPrimary:false}],[0,{resource:'hope',includesPrimary:false}],[1,{resource:'hope',includesPrimary:true}],[13,{resource:'stress',includesPrimary:false}],[-1,{resource:'stress',includesPrimary:true}],[1.5,{resource:'stress',includesPrimary:false}],[1,{resource:'gold',includesPrimary:false}],[1,{resource:'stress',includesPrimary:false,feature:'forged'}],[1,null]])assert.throws(()=>additionalTargetPaymentPlan(count,rule));
});

test('one verified attack result resolves ordered defenses individually including all misses and criticals',()=>{
 let probes=0;
 for(let size=1;size<=13;size++)for(let total=-10;total<=40;total++)for(const critical of [false,true]){
  const difficulties=Object.freeze(Array.from({length:size},(_,i)=>i*2));
  const plan=attackCohortHitPlan(total,critical,difficulties);
  assert.deepEqual(plan.hits,difficulties.map(d=>critical||total>=d));
  assert.equal(plan.anyHit,critical||total>=Math.min(...difficulties));
  assert.ok(Object.isFrozen(plan)&&Object.isFrozen(plan.hits));probes++;
 }
 assert.equal(probes,1326);
 assert.deepEqual(attackCohortHitPlan(12,false,[12,15,8]),{hits:[true,false,true],anyHit:true});
 assert.deepEqual(attackCohortHitPlan(1,false,[12,15,8]),{hits:[false,false,false],anyHit:false});
 assert.deepEqual(attackCohortHitPlan(1,true,[12,15,8]),{hits:[true,true,true],anyHit:true});
 for(const [total,critical,ds] of [[NaN,false,[1]],[1,'true',[1]],[1,false,[]],[1,false,Array(14).fill(1)],[1,true,[1,undefined]],[1,true,Array(2)],[1,false,[-1]],[1,false,[1.5]]])assert.throws(()=>attackCohortHitPlan(total,critical,ds));
});

test('NC2 aggregate defender projection preserves ordered independent PC hits',()=>{
 const targets=Object.freeze([
  Object.freeze({actorId:'a',kind:'pc',difficulty:12}),
  Object.freeze({actorId:'b',kind:'npc',difficulty:9}),
  Object.freeze({actorId:'c',kind:'pc',difficulty:17})
 ]);
 const expected=(hits,requiredDefenders)=>({hits,anyHit:hits.some(Boolean),requiredDefenders});
 assert.deepEqual(attackCohortDefenderPlan(19,false,targets),expected([true,true,true],[{actorId:'a',targetIndex:0},{actorId:'c',targetIndex:2}]));
 assert.deepEqual(attackCohortDefenderPlan(12,false,targets),expected([true,true,false],[{actorId:'a',targetIndex:0}]));
 assert.deepEqual(attackCohortDefenderPlan(9,false,targets),expected([false,true,false],[]));
 assert.deepEqual(attackCohortDefenderPlan(1,false,targets),expected([false,false,false],[]));
 assert.deepEqual(attackCohortDefenderPlan(1,true,targets),expected([true,true,true],[{actorId:'a',targetIndex:0},{actorId:'c',targetIndex:2}]));
 const reversed=[targets[2],targets[0]],p=attackCohortDefenderPlan(12,false,reversed);
 assert.deepEqual(p,expected([false,true],[{actorId:'a',targetIndex:1}]));
 assert.ok(Object.isFrozen(p)&&Object.isFrozen(p.hits)&&Object.isFrozen(p.requiredDefenders)&&Object.isFrozen(p.requiredDefenders[0]));
});

test('NC2 aggregate defender projection rejects malformed or duplicate targets before projection',()=>{
 const target={actorId:'a',kind:'pc',difficulty:12};
 for(const targets of [null,[],[target,target],[target,{...target,kind:'npc'}],[{...target,actorId:''}],[{...target,kind:'unknown'}],[{...target,difficulty:-1}],Array(2),Array.from({length:14},(_,i)=>({...target,actorId:String(i)}))])
  assert.throws(()=>attackCohortDefenderPlan(12,false,targets));
 assert.throws(()=>attackCohortDefenderPlan(Infinity,false,[target]));
 assert.throws(()=>attackCohortDefenderPlan(12,'critical',[target]));
});

import {readFileSync} from 'node:fs';
import {inspectNativeFeatureOccurrence} from '../../src/frameworks/daggerheart/native-feature-catalog.js';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
import {featureCostPlan} from '../../src/v2/rules/feature-cost-plan.js';
import {gmD20Roll,gmAttackDamage} from '../../src/v2/rules/dice.js';

// Qualification of reusable primitives only: the printed source stays review-only.
// HR16 and the actual attack/affected-controller receipt must be admitted by NC5.
test('Break the Line source and HR16 pin distinct activation, hit, and affected-ally branches',()=>{
 const key='adversary:pale-court-executioner:break-the-line',source=inspectNativeFeatureOccurrence(key);
 const catalog=createAdversaryCatalog(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url));
 const profile=catalog.findAdversary('adversary:pale-court-executioner');
 const errata=JSON.parse(readFileSync(new URL('../../src/frameworks/daggerheart/native-house-errata.json',import.meta.url),'utf8')).entries.find(e=>e.id==='HR16');
 assert.equal(source.status,'verified_source');assert.equal(source.execution_authorized,false);assert.equal(source.feature.status,'review_only');assert.equal(source.feature.costs,null);
 assert.equal(errata.version,1);assert.deepEqual(errata.sources,[{kind:'feature',key,source_hash:source.feature.source_hash,template_hash:profile.sourceHash}]);
 assert.match(source.printed_rule,/Mark a Stress to attack a target within Very Close range/);
 assert.match(source.printed_rule,/On a success, deal standard damage and push the target to Close range/);
 assert.deepEqual(errata.interpretation.secondary_choice,['mark_1_Stress','native_forced_push']);
 assert.equal(errata.interpretation.secondary_actor,'ally_of_primary_target');assert.equal(errata.interpretation.secondary_range_origin,'primary_target');assert.equal(errata.interpretation.secondary_range,'Very Close');assert.equal(errata.interpretation.secondary_choice_owner,'affected_actor_controller');assert.equal(errata.interpretation.silence,'pending');
 // Test-only projection of the printed cost, not production descriptor admission.
 const feature={costs:[{resource:'npc_stress',amount:1}]};
 const stressMax=profile.template.stress;
 for(let stress=0;stress<=stressMax;stress++)for(let fear=0;fear<=12;fear++)for(const additionalSpotlight of [false,true]){
  const terms={timing:'spotlight_action',additionalSpotlight,experience:false,fear,stress,stressMax};
  if(stress===stressMax||fear<Number(additionalSpotlight))assert.throws(()=>featureCostPlan(feature,terms),/insufficient_feature/);
  else assert.deepEqual(featureCostPlan(feature,terms),{fear:Number(additionalSpotlight),npc_stress:1,expenses:{additional_spotlight:Number(additionalSpotlight),feature:0,experience:0}});
 }
 assert.equal(profile.template.standard.split(' \u2014 ')[2],'4d12+12 physical');
 for(const [face,expected] of [[1,false],[10,true],[20,true]]){
  let draws=0;const roll=gmD20Roll({kind:'attack',modifier:Number(profile.template.attack),difficulty:15},s=>{assert.equal(s,20);draws++;return face;});
  assert.equal(roll.success,expected);
  const damage=gmAttackDamage(roll,'4d12+12',s=>{assert.equal(s,12);draws++;return 3;});
  assert.equal(draws,expected?5:1);assert.equal(damage?.total??null,expected?(face===20?72:24):null);
 }
 // The actual ally choice is independently authored, never derived from attack dice.
 // A selected voluntary Stress debit is exact; unavailable payment is not HP overflow.
 for(let current=0;current<=6;current++){
  const before={life:{stress:{current,max:6},revision:1},hope:{hope:2,cap:6,revision:1}};
  const snapshot=structuredClone(before);
  if(current===6)assert.throws(()=>voluntaryRollCostPlan(before,'stress',1));
  else assert.deepEqual(voluntaryRollCostPlan(before,'stress',1),{...before,life:{stress:{current:current+1,max:6},revision:2}});
  assert.deepEqual(before,snapshot);
 }
});

import {wakeAfterAvoidDeath} from '../../src/v2/rules/pc-death-outcomes.js';
import {ordinaryPcLifeReady} from '../../src/v2/rules/pc-resources.js';
import {planRestRecipes,effectiveRestMoves,countRestMoves} from '../../src/v2/rules/rest-item-recipes.js';
import {tierForLevel} from '../../src/frameworks/daggerheart/encounter-budget.js';

test('SRD pp. 52, 73, 75, 81-82: rest recovery and paid crafting remain distinct across ordered pools',()=>{
 let probes=0;
 for(const level of [1,2,5,8])for(let current=0;current<=12;current++)for(const face of [1,2,3,4]){
  const pool={current,max:12},amount=face+tierForLevel(level);
  const candidate=markedSlotRecoveryPlan(pool,amount);
  assert.deepEqual(candidate,nativeResourcePlan(pool,-Math.min(current,amount),{overflow:'cap'}));
  assert.deepEqual(markedSlotRecoveryPlan(pool,current),nativeResourcePlan(pool,-current));
  // Existing preflight uses the guaranteed minimum; final settlement uses actual face.
  const inventory=[{id:'recipe',name:'Vial of Darksmoke Recipe',category:'item',quantity:1}];
  const moves=['stress',{kind:'craft',recipeItemId:'recipe',ingredientItemId:null}];
  const plan=planRestRecipes({campaignId:'c',actorId:'pc',restRef:'rest',moves,inventory,stress:pool,level,restKind:'short'});
  assert.equal(plan.crafts[0].stress,1);assert.equal(plan.inventoryAfter.at(-1).name,'Vial of Darksmoke');
  assert.equal(nativeResourcePlan({current:candidate.after,max:12},1).after,candidate.after+1);
  assert.equal(inventory.length,1);probes++;
 }
 assert.equal(probes,208);
 const inventory=[{id:'sap',name:'Sleeping Sap',category:'consumable',quantity:1}];
 const moves=[{kind:'rest_item',itemId:'sap',resource:'stress'}];
 assert.equal(countRestMoves(moves),0);assert.deepEqual(effectiveRestMoves(moves,inventory,'short'),[]);
 const plan=planRestRecipes({campaignId:'c',actorId:'pc',restRef:'rest',moves,inventory,stress:{current:6,max:6},level:1,restKind:'long'});
 assert.equal(plan.uses[0].clearOnCompletion,true);assert.equal(plan.uses[0].completion,'full_nights_sleep');assert.deepEqual(plan.inventoryAfter,[]);
 assert.throws(()=>planRestRecipes({campaignId:'c',actorId:'pc',restRef:'rest',moves,inventory,stress:{current:6,max:6},level:1,restKind:'short'}));
});

test('SRD p. 53 Avoid Death wake preserves full marked HP and existing consumable recovery eligibility',()=>{
 const before={status:'active',deathState:{status:'unconscious',request:'death:fixture'},stress:{current:4,max:6},revision:1};
 const hp=Object.freeze({current:6,max:6});
 assert.equal(wakeAfterAvoidDeath(before),before.deathState);
 assert.equal(ordinaryPcLifeReady(before),false);
 const recovered={...before,deathState:wakeAfterAvoidDeath(before,{completedLongRest:true})};
 assert.deepEqual(recovered.deathState,{status:'recovered',request:'death:fixture'});
 assert.equal(ordinaryPcLifeReady(recovered),true);assert.equal(hp.current,6);
 assert.equal(wakeAfterAvoidDeath(before,{allyHpCleared:1}).status,'recovered');
 assert.equal(wakeAfterAvoidDeath({...before,status:'dead'},{completedLongRest:true}).status,'unconscious');
 const pc={hope:{hope:2,cap:6,revision:1},life:recovered,defenses:{hp,armorSlots:{current:0,max:3},revision:1}};
 let draws=0;
 const result=planConsumable('Minor Health Potion',null,pc,sides=>{assert.equal(sides,4);draws++;return 1;});
 assert.deepEqual(result.plans.hp,markedSlotRecoveryPlan(hp,1));assert.equal(draws,1);
 for(const deathState of [null,{status:'unconscious'},{status:'awaiting_owner'},{status:'blaze_pending'}])assert.throws(()=>planConsumable('Minor Health Potion',null,{...pc,life:{...before,deathState}},()=>{throw Error('must not draw');}),/living PC/);
 assert.equal(hp.current,6);assert.equal(before.deathState.status,'unconscious');
});

import {actionRollPlayerGains,postHitPaymentAvailable} from '../../src/v2/rules/native-resource-plan.js';
import {peerHitDefenses,weaponTargetRiders} from '../../src/v2/rules/pc-attack.js';
import {dualityRoll} from '../../src/v2/rules/dice.js';

test('Veiled City hostile-PC gain suppression preserves exact voluntary hit affordability across resource states',()=>{
 let states=0,probes=0;
 for(let cap=1;cap<=6;cap++)for(let hope=0;hope<=cap;hope++)for(let stress=0;stress<=6;stress++)for(const duality of ['Hope','Fear','Critical'])for(const suppress of [false,true])for(const fearHope of [0,1])for(const successStressClear of [0,2]){
  const before={hope:{hope,cap},life:{stress:{current:stress,max:6}}},snapshot=structuredClone(before);
  const expectedHope=suppress?0:Math.min(cap-hope,duality==='Fear'?fearHope:1);
  const expectedClear=suppress?0:Number(duality==='Critical'&&stress>0);
  const afterStress=stress-expectedClear-(suppress?0:Math.min(stress-expectedClear,successStressClear));
  const options={suppress,fearHope,successStressClear};
  assert.deepEqual(actionRollPlayerGains(before,duality,options),{hopeGain:expectedHope,criticalClear:expectedClear});
  for(let amount=1;amount<=6;amount++){
   assert.equal(postHitPaymentAvailable(before,'hope',amount,duality,options),hope+expectedHope>=amount);
   assert.equal(postHitPaymentAvailable(before,'stress',amount,duality,options),6-afterStress>=amount);
   if(suppress){
    if(hope>=amount)assert.equal(nativeResourcePlan({current:hope,max:cap},-amount).delta,-amount);
    else assert.throws(()=>nativeResourcePlan({current:hope,max:cap},-amount));
    if(6-stress>=amount)assert.equal(nativeResourcePlan({current:stress,max:6},amount).delta,amount);
    else assert.throws(()=>nativeResourcePlan({current:stress,max:6},amount));
   }
   probes+=2;
  }
  assert.deepEqual(before,snapshot);states++;
 }
 assert.equal(states,4536);assert.equal(probes,54432);
});

test('SRD pp. 50-51, 56, 68, 92: exact selected peer type and paid Draining retain defense and compulsory effects',()=>{
 const weapon={name:'Shadowblade',trait:'Presence',range:'Melee',damage:'d8',damageType:'physical/magic',features:['Otherworldly']};
 const physical={sourceRef:'fixture:physical',resistance:'half',armorReduction:1,armorAllowed:true};
 const magic={sourceRef:'fixture:magic',resistance:'immune',armorReduction:1,armorAllowed:true};
 const hit={weapon,request:{},peerTarget:{defensesByType:{physical,magic}},damageType:'physical',damageTypeSelection:{damageType:'physical'}};
 assert.equal(peerHitDefenses(hit),physical);
 assert.equal(peerHitDefenses({...hit,damageType:'magic',damageTypeSelection:{damageType:'magic'}}),magic);
 assert.throws(()=>peerHitDefenses({...hit,damageType:'magic'}),/selected peer damage defense/);
 assert.throws(()=>peerHitDefenses({...hit,peerTarget:{defensesByType:{physical}}}),/selected peer damage defense/);
 assert.throws(()=>peerHitDefenses({...hit,peerTarget:{defensesByType:{physical,magic},defenses:physical}}),/selected peer damage defense/);
 const soul={name:'Soul Chain',trait:'Presence',range:'Very Close',damage:'d6+5',damageType:'magic',features:['Draining']};
 assert.equal(weaponTargetRiders(soul,{total:1},'Hope'),null);
 const riders=weaponTargetRiders(soul,{total:1},'Hope',{paidDrain:true});
 assert.equal(riders.preDamageStress,1);
 const attacker={hope:{hope:1,cap:6,revision:1},life:{stress:{current:5,max:6},revision:1}};
 assert.deepEqual(actionRollPlayerGains(attacker,'Critical',{suppress:true}),{hopeGain:0,criticalClear:0});
 const paid=voluntaryRollCostPlan(attacker,'hope',1);assert.equal(paid.hope.hope,0);assert.equal(paid.life.stress.current,5);
 const terms={damage:1,major:4,severe:8,hp:{current:4,max:6},armorSlots:{current:0,max:3},defenses:{resistance:'none',armorReduction:1,armorAllowed:true},useArmor:true,riders};
 const marked=incomingDamageOutcome({...terms,stress:{current:5,max:6}});
 assert.equal(marked.stress.current,6);assert.equal(marked.hpMarks,0);assert.equal(marked.armorSlots.current,1);
 const overflow=incomingDamageOutcome({...terms,stress:{current:6,max:6},hp:{current:5,max:6}});
 assert.equal(overflow.stress.current,6);assert.equal(overflow.hpMarks,1);assert.equal(overflow.deathChoiceRequired,true);
 assert.equal(paid.life.stress.current,5);assert.equal(attacker.hope.hope,1);
});

test('SRD pp. 47-48, 92: independent opposed dice retain their totals and identities without deriving an owner choice',()=>{
 const aFaces=[8,4],bFaces=[6,6];let aDraws=0,bDraws=0;
 const instigator=dualityRoll({modifier:1},s=>{assert.equal(s,12);aDraws++;return aFaces.shift();});
 const defender=dualityRoll({modifier:2},s=>{assert.equal(s,12);bDraws++;return bFaces.shift();});
 assert.equal(instigator.total,13);assert.equal(defender.total,14);assert.equal(defender.duality,'Critical');
 assert.notEqual(instigator.id,defender.id);assert.equal(aDraws,2);assert.equal(bDraws,2);
 const faces=[1,2,6],negative=dualityRoll({modifier:-2,disadvantage:1},()=>faces.shift());
 assert.equal(negative.total,-5);assert.equal(negative.duality,'Fear');
 // Pure dice evidence only. No opposed outcome or reaction success inferred;
 // equality/critical treatment and native proof binding remain integration work.
});
