import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {createDomainCardCatalog} from '../../src/v2/rules/domain-card-catalog.js';
import {featureRollSource,spellcastTraitSource,passiveSpellcastTraitSource} from '../../src/v2/rules/feature-roll-source.js';
import {CLASS_DOMAINS} from '../../src/character-system.js';
import {domainFeatureConditionPolicy} from '../../src/v2/rules/domain-feature-rules.js';
import {assertDeathEligibility} from '../../src/v2/rules/pc-death-eligibility.js';
import test from 'node:test';
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from '../../src/v2/rules/inventory-catalog.js';
import {hasQuick} from '../../src/v2/rules/srd-quick-weapon-profiles.js';
import {compileNativeFeatures,compileNativeActors,compileNativeFeatureRuleContexts,inspectNativeFeatureOccurrence,nativeFeatureRuleContextsForTemplate,executableNativeFeatures} from '../../src/frameworks/daggerheart/native-feature-catalog.js';
import {alternateWeaponProfile} from '../../src/v2/rules/srd-alternate-weapon-profiles.js';
import {sourcedThrowProfile} from '../../src/v2/rules/srd-throw-profiles.js';
import {armorProfile,armorAttackDefense} from '../../src/v2/rules/srd-armor-profiles.js';
import {weaponForcedMovementRule,areaWeaponMovementRule,areaWeaponMovementSources,rootedMovementSource} from '../../src/v2/rules/forced-movement-rules.js';
import {damageDiceDefenseSources,applyDamageDiceDefense} from '../../src/v2/rules/weapon-damage-dice-defense.js';
import {restEquipmentSelectionProfile,planRestEquipmentSelection} from '../../src/v2/rules/rest-equipment-selection.js';
import {attachmentProfile,planEquipmentAttachment,equipmentAttachment,equipmentAttackTraits,equipmentRangeAttachments} from '../../src/v2/rules/equipment-attachment.js';
import {weaponStaticProfile,weaponStaticAttributes} from '../../src/v2/rules/weapon-static-attributes.js';
import {pcWeaponDamage,weaponTargetRiders,sourceWeaponDamageRule,hasDevastating,extraTargetWeaponRule,weaponTargetCondition,attackPreRollPayment,paidWeaponTraitOptions,paidWeaponProficiency,paidWeaponCondition,sheetWeapons,hasAimed,aimedAttackTerms,hasExtending,weaponRangeTerms,weaponUseEligible,acquiredWeaponEquipQualified} from '../../src/v2/rules/pc-attack.js';
import {weaponMajorThreshold,addSevereHp} from '../../src/v2/rules/damage-severity.js';
import {availableRestItems,planRestRecipes,countRestMoves,effectiveRestMoves,availableRestRecipes} from '../../src/v2/rules/rest-item-recipes.js';
import {levelupEquipmentOptions,planNativeLevelup} from '../../src/v2/rules/party-advancement.js';
import {ownedItemEffect,ownedItemActivationOptions,ownedItemAttributeDeltas,planOwnedItemSelection,ownedItemExperienceDeltas} from '../../src/v2/rules/owned-item-effects.js';
import {narrativeEquipmentProfile,planNarrativeEquipmentUse,equipmentAttributeBonuses,contextualWeaponRollProfile,narrativeWeaponProfile} from '../../src/v2/rules/narrative-equipment-use.js';
import {equipmentFictionPermission} from '../../src/frameworks/daggerheart/feature-operation-descriptors.js';
import {planConsumable,consumableChoices,consumableTraitBonus,consumableRestBonus,consumableDamageCoating,transmutationConsumable} from '../../src/v2/rules/srd-consumable-effects.js';

const read=path=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
const load=path=>JSON.parse(read(path));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const inventory=load('bot/src/v2/rules/srd-inventory-catalog.json');
const data=load('bot/src/frameworks/daggerheart/native-feature-operations.json');
const holds=load('bot/src/frameworks/daggerheart/native-feature-holds.json');
const features=load('bot/src/frameworks/daggerheart/native-feature-definitions.json');
const ranges=['Melee','Very Close','Close','Far','Very Far'];
const traits=['Agility','Strength','Finesse','Instinct','Presence','Knowledge','Spellcast'];
const keys=(value,expected)=>assert.deepEqual(Object.keys(value).sort(),expected.split(' ').sort());
const oneOf=(value,values)=>assert.ok(values.includes(value),String(value));
const number=(value,min,max)=>assert.ok(Number.isSafeInteger(value)&&value>=min&&value<=max,String(value));
const normalize=name=>name.replace(/<br>/g,' ').replace(/\*/g,'').replace(/[‘’]/g,"'").replace(/\s+/g,' ').trim();
const idFor=(name,category)=>'equipment:'+category+':'+normalize(name).normalize('NFKD').replace(/\p{Diacritic}/gu,'')
 .toLowerCase().replaceAll("'",'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

function verifySource(def,row){
 assert.equal(def.name,row.name);
 assert.equal(def.category,row.category);
 assert.equal(def.itemHash,hash(row));
 keys(def.source,'edition ref hash');
 const [path,locator]=def.source.ref.split('#');
 const text=read(path);
 const page=locator.match(/^page=(\d+)$/)?.[1];
 assert.equal(def.source.edition,page?'Daggerheart SRD 2.0 (2026-08-25)':'Veiled City House Rules');
 if(page){
  assert.equal(Number(page),row.page);
  assert.ok(path.startsWith('content/SRD/'));
 }else assert.equal(path,row.house);
 const block=page?text.split('<!-- SRD page '+page+' -->')[1]?.split('<!-- SRD page ')[0]
  :text.split('## '+locator)[1]?.split('\n## ')[0];
 assert.ok(block,def.source.ref);
 const matching=block.split(/\r?\n/).map(line=>line.trim()).filter(line=>{
  const name=line.match(/^- \*\*(.+?):\*\* /)?.[1];
  return name?normalize(name)===normalize(row.name):line.split('|').slice(1,3).some(cell=>normalize(cell)===normalize(row.name));
 });
 // A source transcription can split a printed table row across two lines.
 if(matching.length===0&&page){
  const lines=block.split(/\r?\n/).map(line=>line.trim());
  for(let i=0;i<lines.length-1;i++){
   const a=lines[i].split('|'),b=lines[i+1].split('|');
   if(/^\d+$/.test(a[1]??'')&&b[1]===''&&normalize((a[2]??'')+' '+(b[2]??''))===normalize(row.name))
    matching.push(lines[i]+'\n'+lines[i+1]);
  }
 }
 assert.equal(matching.length,1,def.name);
 assert.equal(def.source.hash,hash(matching[0]),def.name);
 return matching[0];
}

const armorFlags=['severeStress','minorStressNegation','thresholdSpellcastBonus','paidSpellcastOdds','hpMarkStress',
 'armorMarkHope','riskHopeSpend','lastSlotWaiver','thresholdTierBonus','armorMarkStress','wallWalking','absorbing'];
const armorNumbers=['criticalMeleeHpRecovery','spellcastBonus','armorReduction','attackStress','recallWaiver',
 'fullArmorThresholdBonus','loadoutReduction','meleeDamageDie','restRecovery','silentMovementBonus'];
const armorEnums={armorAllowedType:['physical','magic'],attackDefense:['evasion_die','attack_disadvantage'],
 wardedType:['magic'],scoreTrait:['Presence'],actionMoveRange:['Far'],conditionImmunity:['Restrained']};

function verifyDescriptor(spec,row,printed){
 if('feature' in spec)assert.ok(row.features?.includes(spec.feature),row.name);
 switch(spec.kind){
 case 'additional_attack_target':
  keys(spec,spec.feature==='Quick'?'kind feature cost maximumExtraTargets range':'kind feature cost maximumExtraTargets range origin');
  keys(spec.cost,'resource amount');
  assert.deepEqual(spec.cost,{resource:'stress',amount:1});
  assert.equal(spec.maximumExtraTargets,1);
  assert.match(printed,/mark\s*(?:<br>)?\s*a\s*(?:<br>)?\s*Stress/i);
  if(spec.feature==='Quick')assert.equal(spec.range,'weapon');
  else assert.deepEqual([spec.feature,spec.range,spec.origin],['Ricochet','Very Close','first_target']);
  break;
 case 'alternate_attack':
  keys(spec,'kind feature trait range damage damageType');
  assert.equal(spec.feature,'Versatile');
  oneOf(spec.trait,traits);oneOf(spec.range,ranges);oneOf(spec.damageType,['physical','magic']);
  assert.match(spec.damage,/^d(?:4|6|8|10|12)(?:\+\d{1,2})?$/);
  assert.ok(printed.replaceAll('<br>',' ').includes(spec.damage));
  break;
 case 'throw_profile':
  keys(spec,'kind feature trait range retention');
  oneOf(spec.feature,['Returning','Ricochet','Rebounding','Stockpiled']);
  oneOf(spec.trait,['Agility','Finesse']);oneOf(spec.range,ranges);oneOf(spec.retention,['returned','stockpiled']);
  break;
 case 'failed_attack_reroll':
  keys(spec,'kind feature disadvantage');
  assert.deepEqual([spec.feature,spec.disadvantage],['Rebounding',1]);
  break;
 case 'secondary_damage':
  keys(spec,'kind feature amount within');oneOf(spec.feature,['Paired','Focused','Double Duty']);
  assert.equal(row.weapon_slot,'secondary');number(spec.amount,1,5);oneOf(spec.within,ranges);
  break;
 case 'secondary_attack':
  keys(spec,'kind feature amount');assert.equal(row.weapon_slot,'secondary');
  assert.deepEqual([spec.feature,spec.amount],['Trusty',1]);
  break;
 case 'secondary_reaction':
  keys(spec,'kind feature context amount');assert.equal(row.weapon_slot,'secondary');
  assert.deepEqual([spec.feature,spec.context,spec.amount],['Spiritguard','supernatural_influence',1]);
  break;
 case 'armor_profile':
  assert.equal(row.category,'armor');number(spec.major,1,30);number(spec.severe,spec.major+1,60);
  number(spec.score,1,12);number(spec.evasion,-2,2);
  for(const [key,value] of Object.entries(spec)){
   if(['kind','major','severe','score','evasion'].includes(key))continue;
   if(armorFlags.includes(key))assert.equal(value,true);
   else if(armorNumbers.includes(key))number(value,1,12);
   else if(Object.hasOwn(armorEnums,key))oneOf(value,armorEnums[key]);
   else if(key==='traits'){
    assert.ok(Object.keys(value).length>=1&&Object.keys(value).length<=6);
    for(const [trait,delta] of Object.entries(value)){oneOf(trait,traits.slice(0,6));oneOf(delta,[-1,1]);}
   }else assert.fail('Unsupported armor field '+key);
  }
  break;
 case 'consumable_recovery':
  keys(spec,'kind resource dice');assert.equal(row.category,'consumable');
  oneOf(spec.resource,['hp','stress']);oneOf(spec.dice,['1d4','1d4+1','1d4+2']);
  assert.ok(printed.includes(spec.dice+' '+(spec.resource==='hp'?'HP':'Stress')));
  break;
 case 'consumable_resource_delta':
  keys(spec,'kind resource amount');assert.equal(row.category,'consumable');
  assert.ok(spec.resource==='hope'&&spec.amount===2||spec.resource==='stress'&&spec.amount===1);
  assert.match(printed,spec.resource==='hope'?/gain 2 Hope/:/Mark a Stress/);break;
 case 'consumable_recovery_fixed':
  keys(spec,'kind resource amount');assert.equal(row.category,'consumable');
  assert.deepEqual([spec.resource,spec.amount],['hp',1]);assert.match(printed,/clear a HP/i);break;
 case 'consumable_paid_recovery':
  keys(spec,'kind costResource clearResource ratio');assert.equal(row.category,'consumable');
  assert.deepEqual([spec.costResource,spec.clearResource,spec.ratio],['hope','armor',1]);
  assert.match(printed.replaceAll('<br>',' '),/spend any number of Hope and clear that many Armor Slots/);break;
 case 'consumable_recovery_choice':
  keys(spec,'kind options');assert.equal(row.category,'consumable');
  assert.deepEqual(spec.options,[{choice:1,resource:'hp',amount:1},{choice:2,resource:'armor',amount:2}]);
  assert.match(printed.replaceAll('<br>',' '),/clear either a Hit Point or 2 Armor Slots/);break;
 case 'consumable_clear_all':
  keys(spec,'kind resources');assert.equal(row.category,'consumable');
  assert.deepEqual(spec.resources,['hp','stress']);
  assert.match(printed.replaceAll('<br>',' '),/clear all (HP|Hit Points) and Stress/);break;
 case 'consumable_gain_roll':
  keys(spec,'kind resource dice');assert.equal(row.category,'consumable');
  assert.deepEqual([spec.resource,spec.dice],['hope','1d4']);assert.match(printed,/gain 1d4 Hope/);break;
 case 'consumable_die_outcome':
  keys(spec,'kind dice outcomes');assert.equal(row.category,'consumable');assert.equal(spec.dice,'1d6');
  assert.deepEqual(spec.outcomes,[{faces:[1],scar:1},{faces:[2,3,4],clear:'stress',amount:3},{faces:[5,6],clear:'hp',amount:2}]);
  assert.match(printed,/roll a d6/);assert.match(printed,/clear 2 HP/);assert.match(printed,/clear 3 Stress/);assert.match(printed,/gaining one scar/);break;
 case 'consumable_next_trait_roll':
  keys(spec,'kind trait amount');assert.equal(row.category,'consumable');
  oneOf(spec.trait,traits.slice(0,6).map(t=>t.toLowerCase()));assert.equal(spec.amount,1);
  assert.ok(printed.replaceAll('<br>',' ').toLowerCase().includes('+1 bonus to your next '+spec.trait+' roll'));break;
 case 'consumable_rest_bonus':
  keys(spec,'kind attribute amount');assert.equal(row.category,'consumable');
  if(spec.attribute==='downtime_moves'){assert.equal(spec.amount,1);assert.match(printed,/one additional downtime move/);}
  else if(spec.attribute==='evasion'){assert.equal(spec.amount,'tier');assert.match(printed.replaceAll('<br>',' '),/Evasion equal to your tier until your next rest/);}
  else {oneOf(spec.attribute,traits.slice(0,6).map(t=>t.toLowerCase()));assert.equal(spec.amount,1);
   assert.ok(printed.replaceAll('<br>',' ').toLowerCase().includes('+1 bonus to your '+spec.attribute+' until your next rest'));}
  break;
 case 'consumable_weapon_coating':
  assert.equal(row.category,'consumable');
  if('sides' in spec){keys(spec,'kind damageType sides');oneOf(spec.damageType,['physical','magic']);oneOf(spec.sides,[6,8,12]);
   const plain=printed.replaceAll('<br>',' ');
   assert.ok(plain.includes(spec.damageType+' damage'));assert.ok(plain.includes('d'+spec.sides));assert.match(plain,/next damage roll/);}
  else {keys(spec,'kind damageType replacementDamageType until');assert.deepEqual([spec.damageType,spec.replacementDamageType,spec.until],['physical','magic','rest']);
   assert.match(printed.replaceAll('<br>',' '),/physical damage to change its damage type to magic until your next rest/);}
  break;
 case 'consumable_transmutation':
  keys(spec,'kind targetCategory goldHandfuls');assert.equal(row.category,'consumable');
  assert.deepEqual([spec.targetCategory,spec.goldHandfuls],['mundane',1]);
  assert.match(printed.replaceAll('<br>',' '),/mundane item to instantly transmute it into a handful of gold/);break;
 case 'consumable_scar_recovery':
  keys(spec,'kind amount');assert.equal(row.category,'consumable');assert.equal(spec.amount,1);assert.match(printed.replaceAll('<br>',' '),/heal a scar/);break;
 case 'consumable_contextual_use':{
  assert.equal(row.category,'consumable');
  const {kind,effect,until,ownerDismissible,scaledTrait,minimumScale,traitDeltas,thresholdBonus,proficiencyBonus,evasionBonus,hopeCost,successCritical,hpClearBonus,experienceWaiver,successProficiencyBonus,featureRefresh,...unknown}=spec;
  assert.deepEqual(unknown,{});
  assert.equal(typeof effect,'string');assert.ok(effect.trim());
  const plain=printed.replaceAll('<br>',' ').replaceAll('_','').replaceAll(String.fromCodePoint(0x2212),'-').replace(/\s+/g,' ');
  if(until!==undefined)oneOf(until,['rest','long_rest','scene','successful_attack_critical','hp_clear','experience_waiver','rest_or_death_move','successful_attack','hp_mark','fear_roll']);
  if(hopeCost!==undefined){assert.equal(hopeCost,1);assert.match(plain,/spend a Hope/);assert.equal(until,'rest');}
  if(successCritical!==undefined){assert.equal(successCritical,1);assert.equal(until,'successful_attack_critical');assert.match(plain,/successful attack you make critically succeeds/);}
  if(hpClearBonus!==undefined){assert.equal(hpClearBonus,1);assert.equal(until,'hp_clear');assert.match(plain,/clear an additional Hit Point/);}
  if(experienceWaiver!==undefined){assert.equal(experienceWaiver,1);assert.equal(until,'experience_waiver');assert.match(plain,/Experience without spending a Hope/);}
  if(successProficiencyBonus!==undefined){assert.equal(successProficiencyBonus,1);assert.equal(until,'successful_attack');assert.match(plain,/\+1 bonus to your Proficiency for your next successful attack roll/);}
  if(featureRefresh!==undefined){assert.equal(featureRefresh,'long');assert.equal(until,undefined);assert.match(plain,/refresh your features as if you had taken a long rest/);}
  if(evasionBonus!==undefined){assert.equal(evasionBonus,1);assert.equal(until,'hp_mark');assert.match(plain,/\+1 bonus to your Evasion until you mark a Hit Point/);}
  if(thresholdBonus!==undefined){oneOf(thresholdBonus,[5,'tier']);assert.equal(until,'scene');assert.match(plain,thresholdBonus==='tier'?/damage thresholds equal to your tier/:/\+5 bonus to your damage thresholds/);}
  if(proficiencyBonus!==undefined){oneOf(proficiencyBonus,[-1,1]);assert.match(plain,proficiencyBonus===-1?/-1 penalty to your Proficiency/:/\+1 bonus to your Proficiency/);}
  if(scaledTrait!==undefined){
   assert.equal(scaledTrait,'instinct');assert.equal(minimumScale,1);assert.equal(until,'rest_or_death_move');
   assert.deepEqual(traitDeltas,{strength:1,finesse:-1,knowledge:-1});assert.match(plain,/equal to your Instinct \(minimum 1\)/);
  }else{
   assert.equal(minimumScale,undefined);
   if(traitDeltas!==undefined){assert.equal(ownerDismissible,true);assert.equal(until,'rest');assert.deepEqual(traitDeltas,proficiencyBonus===-1?{agility:2}:{strength:2});assert.match(plain,/choose to drop this form/);}
  }
  if(ownerDismissible!==undefined){assert.equal(ownerDismissible,true);assert.ok(traitDeltas);assert.equal(until,'rest');}
  if(until==='long_rest')assert.match(plain,/next long rest/);
  if(until==='rest')assert.match(plain,/next rest/);
  if(until==='scene')assert.match(plain,/end of the scene/);
  if(until==='fear_roll')assert.match(plain,/until you roll with Fear/);
  // Preserve exact old receipt fields and terms until the coordinator approves migration.
  assert.deepEqual(narrativeEquipmentProfile(row.name),{category:'consumable',consume:true,page:row.page,...Object.fromEntries(Object.entries(spec).filter(([k])=>k!=='kind'))});
  break;}
 case 'rest_consumable':{
  assert.equal(row.category,'consumable');
  const plain=printed.replaceAll('<br>',' ');
  if('sides' in spec){
   keys(spec,'kind resources sides');assert.deepEqual(spec.resources,['hp','stress']);assert.equal(spec.sides,10);
   assert.match(plain,/during a rest to clear 1d10 HP or 1d10 Stress/);
  }else if('shortOnly' in spec){
   assert.deepEqual(spec,{kind:'rest_consumable',resources:['stress'],shortOnly:true,partyClear:1});
   assert.match(plain,/Clear Stress downtime move during a short rest/);assert.match(plain,/other PCs who chose the Clear Stress/);
  }else{
   assert.deepEqual(spec,{kind:'rest_consumable',resources:['stress'],requiredRest:'long',clearOnCompletion:true,completion:'full_nights_sleep'});
   assert.match(plain,/full night/);assert.match(plain,/clear all Stress upon waking/);
  }
  break;}
 case 'levelup_consumable':
  assert.equal(row.category,'consumable');assert.deepEqual(spec,{kind:'levelup_consumable',traitPermutation:true,permanentFace:true});
  assert.match(printed.replaceAll('<br>',' '),/next level up to swap the values of any of your traits/);
  assert.match(printed.replaceAll('<br>',' '),/becomes your permanent face/);break;
 case 'weapon_static_modifier':{
  assert.equal(row.category,'weapon');
  const {kind,feature,...modifiers}=spec;
  assert.deepEqual(weaponStaticProfile(row),{feature,...modifiers});
  assert.ok(Object.keys(modifiers).length>=1);
  const plain=row.feature.replaceAll(String.fromCodePoint(0x2212),'-');
  for(const [key,amount] of Object.entries(modifiers)){
   if(key==='traits'){assert.equal(Object.keys(amount).length,1);for(const [trait,value] of Object.entries(amount)){assert.equal(value,-1);assert.ok(plain.includes('-1 to '+trait));}}
   else {oneOf(key,['armor','major','severe','evasion']);number(amount,-1,5);
    assert.ok(plain.includes(amount<0?String(amount):'+'+amount));}
  }
  break;}
 case 'weapon_contextual_advantage':
  keys(spec,'kind feature amount task');assert.equal(row.category,'weapon');assert.equal(spec.amount,1);
  oneOf(spec.feature,['Breaching','Concealable']);assert.match(printed,/advantage/);
  assert.deepEqual(contextualWeaponRollProfile(row.name),{category:'weapon',feature:spec.feature,task:spec.task,source:row});break;
 case 'weapon_fiction_permission':{
  const {kind,feature,...terms}=spec;assert.equal(row.category,'weapon');oneOf(feature,['Retractable','Hot','Ethereal']);
  assert.equal(terms.effect,row.feature);
  if(feature==='Ethereal'){keys(spec,'kind feature effect stressCost until manifestWeapon');assert.deepEqual([terms.stressCost,terms.until,terms.manifestWeapon],[1,'scene',true]);}
  else keys(spec,'kind feature effect');
  assert.deepEqual(narrativeWeaponProfile(row.name),{category:'weapon',consume:false,page:row.page,...terms});break;}
 case 'weapon_attack_modifier':
  assert.deepEqual(spec,{kind:'weapon_attack_modifier',amount:1,feature:'Reliable'});assert.match(row.feature,/\+1 to attack rolls/);break;
 case 'weapon_damage_keep':
  keys(spec,'kind feature extraDice discard');oneOf(spec.feature,['Massive','Powerful']);assert.deepEqual([spec.extraDice,spec.discard],[1,'lowest']);assert.match(row.feature,/additional damage die and discard the lowest/);break;
 case 'weapon_maximum_die':
  keys(spec,'kind feature extraDice recursive');oneOf(spec.feature,['Brutal','Recursive']);assert.equal(spec.extraDice,1);assert.equal(spec.recursive,spec.feature==='Recursive');assert.match(row.feature,/maximum value on a damage die, roll an additional damage die/);if(spec.recursive)assert.match(row.feature,/trigger repeatedly/);break;
 case 'weapon_damage_face':
  assert.deepEqual(spec,{kind:'weapon_damage_face',face:1,value:8,feature:'Serrated'});assert.match(row.feature,/roll a 1 on a damage die, it deals 8 damage/);break;
 case 'weapon_threshold_modifier':
  assert.deepEqual(spec,{kind:'weapon_threshold_modifier',threshold:'major',amount:-2,feature:'Piercing'});assert.match(row.feature.replaceAll(String.fromCodePoint(0x2212),'-'),/Major threshold as having a -2 penalty/);break;
 case 'weapon_severe_hp':
  assert.deepEqual(spec,{kind:'weapon_severe_hp',amount:1,feature:'Deadly'});assert.match(row.feature,/Severe damage, the target must mark an additional HP/);break;
 case 'weapon_hit_stress':
  assert.deepEqual(spec,{kind:'weapon_hit_stress',amount:1,feature:'Scary'});assert.match(row.feature,/successful attack, the target must mark a Stress/);break;
 case 'weapon_damage_attribute':
  keys(spec,'kind feature attribute');assert.ok(spec.feature==='Sharpwing'&&spec.attribute==='agility'||spec.feature==='Bonded'&&spec.attribute==='level');assert.match(row.feature,spec.attribute==='level'?/equal to your level/:/equal to your Agility/);break;
 case 'equipment_attachment':{
  assert.equal(row.category,'item');
  const {kind,grantedFeature,...terms}=spec;
  assert.deepEqual(attachmentProfile(row.name),{feature:grantedFeature,page:row.page,...terms});
  if('trait' in terms){
   keys(spec,'kind grantedFeature target trait');assert.equal(terms.target,'weapon');oneOf(terms.trait,traits.slice(0,6));
   assert.equal(grantedFeature,'Attack with '+terms.trait);assert.ok(printed.includes('your '+terms.trait+' when making an attack'));
  }else if('reach' in terms){
   assert.deepEqual(terms,{target:'weapon',reach:'Close',baseRange:'Melee',limit:3});
   assert.equal(grantedFeature,'Airblade');assert.match(printed,/Three times per rest/);assert.match(printed,/Melee range/);assert.match(printed,/Close range/);
  }else{
   keys(spec,'kind grantedFeature target');oneOf(grantedFeature,['Resilient','Brutal','Powerful']);
   assert.equal(terms.target,grantedFeature==='Resilient'?'armor':'weapon');assert.match(printed.replaceAll('<br>',' ').replace(/[\u2018\u2019]/g,"'").replace(/\s+/g," "),/doesn't already have a feature/);
   assert.ok(printed.includes(grantedFeature));
  }
  break;}
 case 'weapon_conditional_rider':{
  const {kind,feature,...terms}=spec;
  const w={...weaponProjection(row),features:row.features};
  assert.deepEqual(sourceWeaponDamageRule(w),{feature,...terms});
  assert.equal(sourceWeaponDamageRule({...w,damage:'d2'}),null);
  const expected={
   Otherworldly:{damageTypeChoices:['physical','magic']},
   Eruptive:{areaReaction:{trigger:'hit',targetBand:'Melee',within:'Very Close',difficulty:14,damageMode:'half'}},
   Burning:{stressPerMaximum:1},
   Invigorating:{successRecovery:{resource:'stress',sides:4,face:4,amount:1}},
   Freezing:{targetCondition:{name:'Restrained',minimumHp:2}},
   Destructive:{areaStress:{trigger:'hit',within:'Very Close'}},
   Incendiary:{areaHp:{trigger:'hit',within:'Very Close',amount:1}},
   Venomous:{targetCondition:{name:'Vulnerable',minimumSeverity:2}},
   Disturbing:{areaStress:{trigger:'defeat',within:'Close'}},
   Lifestealing:{successRecoveryChoice:{resources:['hp','stress'],sides:6,face:6,amount:1}},
   Painful:{successStress:1},
   Nonlethal:{replaceHpWithStress:true},
   Draining:{successDrain:{targetResource:'stress',recovery:'stress',amount:1,hopeCost:1}},
   Inverted:{fearHope:1},
   Poisonous:{stressOnFearDamage:true},
   Disruptive:{severityStress:{minimumSeverity:3,taxonomy:['signal','spirit'],amount:1}}
  };
  assert.ok(Object.hasOwn(expected,feature));assert.deepEqual(terms,expected[feature]);
  break;}
 case 'weapon_group_attack':{
  keys(spec,'kind feature includesPrimary resource costMode halfDamage');
  const w={...weaponProjection(row),features:row.features},legacy=extraTargetWeaponRule(w);
  assert.ok(legacy);assert.equal(spec.feature,legacy.feature);assert.equal(spec.includesPrimary,legacy.includesPrimary);
  if(spec.feature==='Volleyed'){assert.deepEqual([spec.resource,spec.costMode,spec.halfDamage],['hope','flat',true]);assert.match(row.feature,/Spend a Hope.*half damage/);}
  else {assert.equal(spec.feature,'Bouncing');assert.deepEqual([spec.resource,spec.costMode,spec.halfDamage],['stress','per_target',false]);assert.match(row.feature,/Stress/);}
  break;}
 case 'weapon_paid_damage_die':
  assert.deepEqual(spec,{kind:'weapon_paid_damage_die',feature:'Devastating',resource:'stress',amount:1,sides:20,trigger:'before_attack_roll'});
  assert.ok(hasDevastating({...weaponProjection(row),features:row.features}));assert.match(row.feature,/Before you make an attack roll.*mark a Stress.*d20/);break;
 case 'weapon_paid_modifier':{
  const {kind,feature,...terms}=spec;
  const expected={
   Greedy:{resource:'gold',amount:1,proficiency:1,scope:'damage',trigger:'damage_roll'},
   'Follow-Up':{resource:'stress',amount:1,proficiency:1,scope:'primary_damage',trigger:'hit',within:'Melee'},
   Charged:{resource:'stress',amount:1,proficiency:1,scope:'primary_damage',trigger:'primary_attack'},
   Entangling:{resource:'hope',amount:1,condition:'Vulnerable',scope:'primary_attack',trigger:'hit',within:'Very Close'},
   Persuasive:{resource:'stress',amount:1,trait:'Presence',modifier:2,trigger:'before_roll'}
  };
  assert.ok(Object.hasOwn(expected,feature));assert.deepEqual(terms,expected[feature]);
    const text=normalize(printed).replace(/_/g,'');
    const printedRules={
     Greedy:/Spend a handful of gold to gain a \+1 bonus to your Proficiency on a damage roll/,
     'Follow-Up':/On a successful attack with your primary weapon within Melee range, you can mark a Stress to gain a \+1 bonus to your Proficiency for this attack/,
     Charged:/Mark a Stress to gain a \+1 bonus to your Proficiency on a primary weapon attack/,
     Entangling:/On a successful attack with your primary weapon against a target within Very Close range, you can spend a Hope to make the target temporarily\s*Vulnerable/,
     Persuasive:/Before you make a Presence Roll, you can mark a Stress to gain a \+2 bonus to the result/
    };
    assert.match(text,printedRules[feature]);break;}
 case 'weapon_forced_movement':{
  const {kind,alternativeCondition,...terms}=spec;
  assert.deepEqual(weaponForcedMovementRule({...weaponProjection(row),features:row.features}),terms);
  assert.equal(weaponForcedMovementRule({...weaponProjection(row),features:row.features,damage:'d2'}),null);
  if(spec.feature==='Grappling'){assert.equal(alternativeCondition,'Restrained');assert.match(row.feature,/Restrain/);}
  else assert.equal(alternativeCondition,undefined);
  break;}
 case 'weapon_area_movement':{
  const {kind,...terms}=spec;assert.deepEqual(areaWeaponMovementRule(row.name),terms);assert.match(row.feature,/all adversaries within Melee range back to Close range/);break;}
 case 'weapon_positional_odds':
  if(spec.feature==='Aimed'){
   assert.deepEqual(spec,{kind:'weapon_positional_odds',feature:'Aimed',odds:'disadvantage',targetWithin:'Very Close',allyWithinTarget:'Melee',ignoreCost:{resource:'stress',amount:1}});
   assert.ok(hasAimed({...weaponProjection(row),features:row.features}));assert.match(row.feature,/Very Close range.*Melee range of one of your allies/);
  }else {assert.deepEqual(spec,{kind:'weapon_positional_odds',feature:'Dueling',odds:'advantage',isolatedWithin:'Close'});assert.match(row.feature,/no other creatures within Close range/);}
  break;
 case 'weapon_range_modifier':
  if(spec.feature==='Extending'){
   assert.deepEqual(spec,{kind:'weapon_range_modifier',feature:'Extending',maximumRange:'Very Far',perStep:-1});
   assert.ok(hasExtending({...weaponProjection(row),features:row.features}));
  }else assert.deepEqual(spec,{kind:'weapon_range_modifier',feature:'Omnipresent',maximumRange:'Very Far',odds:'disadvantage'});
  assert.match(row.feature,/Very Far/);break;
 case 'weapon_trait_limit':
  assert.deepEqual(spec,{kind:'weapon_trait_limit',feature:'Pompous',trait:'Presence',maximum:0});assert.match(row.feature,/Presence of 0 or lower/);break;
 case 'weapon_dice_defense':
  assert.deepEqual(spec,{kind:'weapon_dice_defense',feature:'Parry',count:'proficiency',sides:row.damage_die,discard:'matching_natural_faces'});
  assert.match(row.feature,/matching results are discarded/);break;
 case 'weapon_paid_defense':
  assert.deepEqual(spec,{kind:'weapon_paid_defense',feature:'Deflecting',cost:{resource:'armor',amount:1},basis:row.feature.includes('available Armor Score')?'available':'total'});
  assert.match(row.feature,/mark an Armor Slot/);break;
 case 'weapon_movement_prevention':
  assert.deepEqual(spec,{kind:'weapon_movement_prevention',feature:'Rooted',ground:'natural',ownerOverride:true});assert.match(row.feature,/natural ground/);break;
 case 'weapon_rest_selection':{
  const {kind,selectionKind,...terms}=spec;assert.deepEqual(restEquipmentSelectionProfile(row.name),{kind:selectionKind,...terms});assert.deepEqual(spec.choices,['radiant','cold-iron','silver','mundane']);assert.match(row.feature,/after a long rest/);break;}
 case 'loot_passive':{
  assert.equal(row.category,'item');assert.equal(spec.amount,1);
  if(spec.trigger.startsWith('attribute:')){
   keys(spec,'kind trigger amount relic');assert.equal(spec.relic,true);
   oneOf(spec.trigger.slice(10),['agility','strength','finesse','instinct','presence','knowledge']);
   assert.match(printed,/only carry one relic/);assert.ok(printed.toLowerCase().includes(spec.trigger.slice(10)));
  }else{
   oneOf(spec.trigger,['completed_rest','scar_roll','risk_hope_die','physical_melee_reach','downtime_moves']);
   if(spec.trigger==='completed_rest'){keys(spec,'kind trigger amount resource');assert.equal(spec.resource,'stress');assert.match(printed,/automatically clear a Stress/);}
   else if(['scar_roll','physical_melee_reach'].includes(spec.trigger)){keys(spec,'kind trigger amount nonstacking');assert.equal(spec.nonstacking,true);assert.match(printed,spec.trigger==='scar_roll'?/at least one/:/Very Close range/);}
   else {keys(spec,'kind trigger amount');assert.match(printed,spec.trigger==='risk_hope_die'?/Risk It All/:/additional downtime move/);}
  }
  break;}
 case 'loot_rest_recipe':{
  assert.equal(row.category,'item');assert.equal(spec.moves,1);
  assert.equal(inventoryExchangeCatalog(spec.output)?.category,'consumable');
  assert.match(printed,/As a downtime move/);assert.ok(printed.includes('craft a '+spec.output)||printed.includes('craft '+spec.output));
  if(spec.stress){keys(spec,'kind moves output stress');assert.equal(spec.stress,1);assert.match(printed,/mark a Stress/);}
  else {keys(spec,'kind moves output materials');assert.ok([['bone','creature bone','bone of a creature'],['vial of blood'],['handful of fine gold dust','fine gold dust']].some(a=>JSON.stringify(a)===JSON.stringify(spec.materials)));assert.ok(spec.materials.some(m=>printed.toLowerCase().includes(m)));}
  break;}
 case 'loot_limited_advantage':
  assert.deepEqual(spec,{kind:'loot_limited_advantage',trigger:'attack',advantage:1,limit:1,refresh:'short_rest'});assert.match(printed.replaceAll('<br>',' '),/Once per short\s+rest.*advantage on an attack roll/);break;
 case 'loot_selectable_bonus':
  assert.deepEqual(spec,{kind:'loot_selectable_bonus',selection:'experience',amount:1,relic:true});assert.match(printed,/Experience of your choice/);assert.match(printed,/only carry one relic/);break;
 case 'fiction_permission':
  keys(spec,'kind text');
  // House bullets end with the text; SRD loot table rows (pp.75-79) carry it as the whole description cell.
  assert.ok(spec.text&&(printed.endsWith(spec.text)||printed.startsWith('|')&&normalize(printed.split('|')[3]).replace(/_/g,'')===spec.text));break;
 case 'consumable_use':
  keys(spec,'kind quantity');assert.equal(row.category,'consumable');assert.equal(spec.quantity,1);break;
 case 'contextual_advantage':
  assert.deepEqual(spec,{kind:'contextual_advantage',amount:1,scope:'one_roll',eligibility:'gm_adjudicated'});break;
 case 'conversation_retention':
  assert.deepEqual(spec,{kind:'conversation_retention',activate:'rest',capture:'next_short_conversation',until:'long_rest'});break;
 case 'field_condition':
  assert.deepEqual(spec,{kind:'field_condition',placement:'doorway',trigger:'first_hostile_supernatural_crossing',condition:'Vulnerable',until:'next_spotlight'});break;
 default: assert.fail('Unsupported descriptor '+spec.kind);
 }
}

test('equipment descriptors are bounded and pin exact catalog rows and printed source',()=>{
 assert.equal(data.equipment.version,1);
 const entries=Object.entries(data.equipment.definitions);
 assert.equal(entries.length,462);
 assert.equal(entries.reduce((sum,[,def])=>sum+def.descriptors.length,0),484);
 for(const [id,def] of entries){
  keys(def,'name category itemHash source descriptors');
  assert.equal(id,idFor(def.name,def.category));
  const row=inventoryExchangeCatalog(def.name);
  assert.ok(row,def.name);
  const printed=verifySource(def,row);
  assert.equal(new Set(def.descriptors.map(r=>r.kind)).size,def.descriptors.length);
  for(const spec of def.descriptors)verifyDescriptor(spec,row,printed);
 }
 assert.equal(holds.equipment.version,1);
 assert.equal(holds.equipment.entries.length,11);
 for(const def of holds.equipment.entries){
  keys(def,'id name category itemHash source missing');
  assert.equal(def.id,idFor(def.name,def.category));
  assert.ok(def.missing&&data.equipment.definitions[def.id]);
  const row=inventoryExchangeCatalog(def.name);
  const printed=verifySource(def,row),profile=armorProfile(row);
  const {heldFeature,...base}=profile,match=printed.match(/(\d+)\s*\/\s*(\d+)\s*\|\s*(\d+)/);
  assert.ok(heldFeature&&printed.includes(heldFeature+':')&&match,def.name);
  const [major,severe,score]=match.slice(1).map(Number);
  assert.deepEqual(base,{tier:row.tier,major,severe,score,evasion:0});
  assert.deepEqual(data.equipment.definitions[def.id],{name:def.name,category:def.category,itemHash:def.itemHash,source:def.source,descriptors:[{kind:'armor_profile',major,severe,score,evasion:0}]});
  for(const forged of [{...row,tier:row.tier===4?3:4},{...row,page:(row.page??72)+1},{...row,house:'contradictory'}])assert.equal(armorProfile(forged),null);
 }
 assert.equal(inventory.filter(row=>row.category==='armor').length,82);
 assert.equal(entries.filter(([,d])=>d.category==='armor').length,82);
});

test('actor operations and holds still bind exact registered occurrences',()=>{
 const defs=new Map(features.features.map(f=>[f.feature_key,f]));
 for(const registry of [data,holds]){
  assert.equal(registry.version,1);
  assert.equal(new Set(registry.entries.map(r=>r.feature)).size,registry.entries.length);
  for(const entry of registry.entries){
   const feature=defs.get(entry.feature);
   assert.deepEqual([feature.source_hash,feature.template_hash],[entry.source_hash,entry.template_hash]);
   if(registry===data)assert.equal(feature.native_handler,entry.native_handler);
  }
 }
});

const weaponProjection=row=>({name:row.name,trait:row.trait,range:row.range,damageType:row.damage_type,
 damage:'d'+row.damage_die+(row.damage_modifier>0?'+'+row.damage_modifier:row.damage_modifier||'')});

test('candidate descriptors match current attack, armor and recovery adapter outputs',()=>{
 const pc={hope:{hope:2,cap:6,revision:1},life:{status:'active',stress:{current:5,max:6},revision:1},
  defenses:{hp:{current:5,max:6},armorSlots:{current:0,max:3},revision:1}};
 for(const def of Object.values(data.equipment.definitions)){
  const row=inventoryExchangeCatalog(def.name);
  for(const {kind,...spec} of def.descriptors){
   if(kind==='additional_attack_target'&&spec.feature==='Quick'){
    // Adopted descriptor-driven hasQuick (coordinator 5b08ccb5) resolves every catalog Quick row, wheelchairs included.
    assert.equal(hasQuick(weaponProjection(row)),true);
   }else if(kind==='alternate_attack'){
    const {feature,...fields}=spec;
    const base=weaponProjection(row);
    assert.deepEqual(alternateWeaponProfile(base),{...base,...fields});
   }else if(kind==='throw_profile'){
    const current=sourcedThrowProfile(weaponProjection(row));
    assert.deepEqual([current.feature,current.throwTrait,current.throwRange,current.retention],
     [spec.feature,spec.trait,spec.range,spec.retention]);
   }else if(kind==='armor_profile'){
    const {heldFeature,...base}=armorProfile(row);
    assert.equal(Boolean(heldFeature),holds.equipment.entries.some(h=>h.name===row.name));
    assert.deepEqual(base,{tier:row.tier,...spec});
   }else if(kind==='consumable_recovery'){
    assert.deepEqual(planConsumable(row.name,null,pc).draw,{expression:spec.dice,clear:spec.resource});
    for(let face=1;face<=4;face++){
     const result=planConsumable(row.name,null,pc,sides=>{assert.equal(sides,4);return face;});
     assert.equal(result.plans[spec.resource].after,Math.max(0,5-result.roll.total));
    }
   }
  }
 }
});

// Candidate admission only. The coordinator owns the shared runtime lookup and activation gates.
function candidateQuick(rows,definitions,id,owned){
 const {itemId,inventory:items}=owned;
 const matches=items.filter(item=>item.id===itemId);
 const row=rows.get(id),def=definitions[id],item=matches[0];
 if(!row||!def||matches.length!==1||typeof itemId!=='string'||!itemId||!item.equipped||
   item.active===false||item.disposition||item.storage||hash(row)!==def.itemHash||
   def.name!==row.name||!printedWeaponFeatureDeclarationsMatch(item,row))return null;
 if(['name','category','tier','hands','weapon_slot','trait','range','damage_die','damage_modifier','damage_type']
  .some(key=>item[key]!==row[key]))return null;
 const spec=def.descriptors.find(r=>r.kind==='additional_attack_target'&&r.feature==='Quick');
 if(!spec||!row.features.includes('Quick'))return null;
 try{verifyDescriptor(spec,row,verifySource(def,row));}catch{return null;}
 return spec;
}

test('isolated candidate Quick lookup supports a printed source outside the legacy name allowlist',()=>{
 const id='equipment:weapon:light-frame-wheelchair';
 const row=inventoryExchangeCatalog('Light-Frame Wheelchair');
 assert.equal(row.page,70);
 const printed=read('content/SRD/21-combat-wheelchair.md').split(/\r?\n/)
  .find(line=>line.startsWith('|**Light-Frame**<br>**Wheelchair**|1|'));
 const spec={kind:'additional_attack_target',feature:'Quick',cost:{resource:'stress',amount:1},maximumExtraTargets:1,range:'weapon'};
 const def={name:row.name,category:row.category,itemHash:hash(row),source:{edition:'Daggerheart SRD 2.0 (2026-08-25)',
  ref:'content/SRD/21-combat-wheelchair.md#page=70',hash:hash(printed)},descriptors:[spec]};
 const rows=new Map([[id,row]]),defs={[id]:def},item={...row,id:'owned-fixture',equipped:true};
 const resolve=(entries=defs,items=[item],itemId=item.id)=>candidateQuick(rows,entries,id,{itemId,inventory:items});
 assert.deepEqual(data.equipment.definitions[id],def);
 // Content independence: Light-Frame Wheelchair is absent from the legacy Quick allowlist yet resolves from this data row alone.
 assert.equal(hasQuick(weaponProjection(row)),true);
 assert.deepEqual(resolve(),spec);
 assert.equal(resolve({},[item]),null);
 for(const patch of [{hands:2},{features:['Unprinted']},{weapon_slot:'secondary'},{storage:'stowed'},{name:'Katana'}]){
  assert.equal(resolve(defs,[{...item,...patch}]),null);
 }
 assert.equal(resolve(defs,[item,item]),null);
 assert.equal(resolve(defs,[item],'different-owner-instance'),null);
 assert.equal(resolve({[id]:{...def,source:{...def.source,hash:'0'.repeat(64)}}}),null);
 assert.equal(resolve({[id]:{...def,descriptors:[{...spec,cost:{resource:'hope',amount:1}}]}}),null);
});

test('remaining immediate consumable descriptors match current planner terms and fixed-input outcomes',()=>{
 const pc={hope:{hope:3,cap:5,revision:1},life:{status:'active',level:5,stress:{current:4,max:6},revision:1},
  defenses:{hp:{current:5,max:6},armorSlots:{current:3,max:4},revision:1}};
 const defs=Object.values(data.equipment.definitions).filter(d=>d.category==='consumable'&&d.source.ref.includes('24-consumables')&&!d.descriptors.some(s=>['consumable_contextual_use','rest_consumable','levelup_consumable'].includes(s.kind)));
 assert.equal(defs.length,34);
 for(const {name,descriptors} of defs){
  if(descriptors[0].kind==='consumable_recovery')continue; // covered above
  const choices=consumableChoices(name,3);
  for(const spec of descriptors){
   switch(spec.kind){
   case 'consumable_resource_delta':{
    assert.equal(planConsumable(name,null,pc).plans[spec.resource].delta,spec.amount);break;}
   case 'consumable_recovery_fixed':{
    assert.equal(planConsumable(name,null,pc).plans[spec.resource].delta,-spec.amount);break;}
   case 'consumable_paid_recovery':{
    assert.deepEqual(choices,[1,2,3]);for(const n of choices){const {plans}=planConsumable(name,n,pc);
     assert.equal(plans[spec.costResource].delta,-n);assert.equal(plans[spec.clearResource].delta,-n*spec.ratio);}
    assert.throws(()=>planConsumable(name,4,pc));break;}
   case 'consumable_recovery_choice':{
    assert.deepEqual(choices,spec.options.map(o=>o.choice));
    for(const option of spec.options){const {plans}=planConsumable(name,option.choice,pc);
     assert.equal(plans[option.resource].delta,-option.amount);assert.equal(Object.keys(plans).length,1);}
    assert.throws(()=>planConsumable(name,3,pc));break;}
   case 'consumable_clear_all':{
    const {plans}=planConsumable(name,null,pc);
    for(const resource of spec.resources)assert.equal(plans[resource].after,0);break;}
   case 'consumable_gain_roll':{
    const {draw}=planConsumable(name,null,pc);assert.equal(draw.expression,spec.dice);assert.equal(draw.gain,spec.resource);
    for(let face=1;face<=4;face++){let calls=0;const result=planConsumable(name,null,pc,sides=>{calls++;assert.equal(sides,4);return face;});
     assert.equal(calls,1);assert.equal(result.plans.hope.after,Math.min(5,3+face));assert.equal(result.plans.hp.after,0);assert.equal(result.plans.stress.after,0);}break;}
   case 'consumable_die_outcome':{
    const {draw}=planConsumable(name,null,pc);assert.deepEqual(draw,{expression:spec.dice,outcomes:spec.outcomes});
    for(const outcome of spec.outcomes)for(const face of outcome.faces){let calls=0;const result=planConsumable(name,null,pc,sides=>{calls++;assert.equal(sides,6);return face;});
     assert.equal(calls,1);
     if(outcome.scar)assert.equal(result.plans.hopeCap.after,4);
     else assert.equal(result.plans[outcome.clear].delta,-outcome.amount);
     assert.equal(Object.keys(result.plans).length,1);}break;}
   case 'consumable_next_trait_roll':
    assert.deepEqual(consumableTraitBonus(name),{trait:spec.trait,amount:spec.amount});break;
   case 'consumable_rest_bonus':
    if(spec.amount==='tier'){
     for(const [level,amount] of [[1,1],[2,2],[4,2],[5,3],[7,3],[8,4],[10,4]])assert.deepEqual(consumableRestBonus(name,level),{attribute:spec.attribute,amount,level});
     assert.throws(()=>consumableRestBonus(name,0));
    }else assert.deepEqual(consumableRestBonus(name,5),{attribute:spec.attribute,amount:spec.amount});break;
   case 'consumable_weapon_coating':{
    const {kind,...coating}=spec;assert.deepEqual(consumableDamageCoating(name),coating);break;}
   case 'consumable_transmutation':
    assert.equal(transmutationConsumable(name),true);assert.equal(planConsumable(name,null,pc).transmute,true);break;
   case 'consumable_scar_recovery':{
    const {plans}=planConsumable(name,null,pc);assert.equal(plans.hopeCap.after,pc.hope.cap+spec.amount);assert.equal(plans.hope,undefined);break;}
   default:assert.fail('Unqualified immediate consumable '+spec.kind);
   }
  }
 }
});

test('contextual consumables retain exact receipt terms and owner inventory boundaries',()=>{
 const defs=Object.values(data.equipment.definitions).filter(d=>d.descriptors.some(s=>s.kind==='consumable_contextual_use'));
 assert.equal(defs.length,43);
 for(const def of defs){
  const row=inventoryExchangeCatalog(def.name);
  const {kind,...profile}=def.descriptors[0];
  const item={name:def.name,category:'consumable',id:'owned-contextual-item',quantity:2};
  const other={name:'Health Potion',category:'consumable',id:'unrelated',quantity:1};
  const declaration='I use '+def.name;
  const result=planNarrativeEquipmentUse([item,other],item.id,declaration);
  assert.deepEqual(result.inventoryAfter,[{...item,quantity:1},other]);
  assert.deepEqual(result.fieldUse,{itemId:item.id,name:item.name,category:'consumable',consume:true,page:row.page,...profile,remaining:1,declaration});
  assert.deepEqual(planNarrativeEquipmentUse([{...item,quantity:1},other],item.id,declaration).inventoryAfter,[other]);
  for(const patch of [{storage:'stowed'},{disposition:'deployed'},{active:false},{quantity:0},{category:'item'},{quantity:6}]){
   assert.throws(()=>planNarrativeEquipmentUse([{...item,...patch}],item.id,declaration));
  }
  assert.throws(()=>planNarrativeEquipmentUse([item,item],item.id,declaration));
  assert.throws(()=>planNarrativeEquipmentUse([item],'other-owner-instance',declaration));
  // Exact owned instance selected by the GM; semantic relevance is checked upstream.
  assert.throws(()=>planNarrativeEquipmentUse([item],item.id,'   '));
  const paraphrase='I apply the selected dose.';
  assert.deepEqual(planNarrativeEquipmentUse([item,other],item.id,paraphrase),{...result,fieldUse:{...result.fieldUse,declaration:paraphrase}});
  const printed=verifySource(def,row);
  for(const patch of [{unrestrictedStatePatch:{hp:0}},{hopeCost:2},{until:'arbitrary_event'},{traitDeltas:{agility:99}}]){
   assert.throws(()=>verifyDescriptor({...def.descriptors[0],...patch},row,printed));
  }
  assert.throws(()=>verifySource({...def,source:{...def.source,hash:'0'.repeat(64)}},row));
 }
 const profile=name=>Object.fromEntries(Object.entries(data.equipment.definitions[idFor(name,'consumable')].descriptors[0]).filter(([k])=>k!=='kind'));
 assert.deepEqual(equipmentAttributeBonuses(profile('Shrinking Potion'),1),[{attribute:'proficiency',amount:-1},{attribute:'agility',amount:2}]);
 assert.deepEqual(equipmentAttributeBonuses(profile('Growing Potion'),1),[{attribute:'proficiency',amount:1},{attribute:'strength',amount:2}]);
 for(const basis of [-2,0,1,3]){
  const n=Math.max(1,basis);
  assert.deepEqual(equipmentAttributeBonuses(profile("Berserker's Brew"),5,basis),[{attribute:'strength',amount:n},{attribute:'finesse',amount:-n},{attribute:'knowledge',amount:-n}]);
 }
 for(const [level,amount] of [[1,1],[2,2],[5,3],[8,4]])assert.deepEqual(equipmentAttributeBonuses(profile('Steelskin Salve'),level),[{attribute:'thresholds',amount}]);
 assert.deepEqual(equipmentAttributeBonuses(profile('Drakemantle'),8),[{attribute:'thresholds',amount:5},{attribute:'proficiency',amount:1}]);
 assert.deepEqual(equipmentAttributeBonuses(profile('Potion of Vigilance'),5),[{attribute:'evasion',amount:1}]);
 assert.deepEqual(equipmentAttributeBonuses(profile('Lionheart Tonic'),5),[{attribute:'proficiency',amount:1}]);
});

test('rest and level-up consumable descriptors preserve existing admission and consumption',()=>{
 const defs=Object.values(data.equipment.definitions).filter(d=>d.descriptors.some(s=>['rest_consumable','levelup_consumable'].includes(s.kind)));
 assert.equal(defs.length,4);
 for(const def of defs){
  const row=inventoryExchangeCatalog(def.name),{kind,...terms}=def.descriptors[0];
  const item={id:'owned',name:def.name,category:'consumable',quantity:2};
  if(kind==='levelup_consumable'){
   assert.deepEqual(levelupEquipmentOptions([item]),[{id:item.id,name:item.name,page:row.page}]);
   for(const patch of [{storage:'stowed'},{disposition:'deployed'},{active:false},{category:'item'},{quantity:6},{quantity:0}])assert.deepEqual(levelupEquipmentOptions([{...item,...patch}]),[]);
   assert.deepEqual(levelupEquipmentOptions([item,item]),[]);
   continue;
  }
  assert.deepEqual(availableRestItems([item]),[{itemId:item.id,name:item.name,quantity:2,page:row.page,...terms}]);
  const restKind=terms.requiredRest??'short';
  const move=resource=>({kind:'rest_item',itemId:item.id,resource});
  const args={campaignId:'campaign',actorId:'owner',restRef:'rest',inventory:[item],stress:{current:4,max:6},level:2,restKind};
  for(const resource of terms.resources){
   const moves=[...(terms.shortOnly?['stress']:[]),move(resource)];
   assert.equal(countRestMoves(moves),terms.shortOnly?1:0);
   const planned=planRestRecipes({...args,moves});
   assert.deepEqual(planned.inventoryAfter,[{...item,quantity:1}]);
   assert.deepEqual(planned.uses,[{moveIndex:moves.length-1,itemId:item.id,name:item.name,resource,page:row.page,...terms}]);
   assert.throws(()=>planRestRecipes({...args,moves,inventory:[item,item]}));
   assert.throws(()=>planRestRecipes({...args,moves:moves.map(m=>typeof m==='object'?{...m,itemId:'wrong'}:m)}));
   assert.throws(()=>planRestRecipes({...args,moves,inventory:[{...item,storage:'stowed'}]}));
   if(terms.shortOnly){
    assert.throws(()=>planRestRecipes({...args,moves:[move(resource)]}));
    assert.throws(()=>planRestRecipes({...args,moves,restKind:'long'}));
   }
   if(terms.requiredRest){
    assert.deepEqual(availableRestItems([item],'short'),[]);
    assert.deepEqual(effectiveRestMoves(moves,[item],'short'),[]);
    assert.throws(()=>planRestRecipes({...args,moves,restKind:'short'}));
   }
  }
 }
});
test('all printed SRD consumables have a descriptor or source-pinned qualification disposition',()=>{
 const gaps=holds.equipment.pendingQualification;
 assert.equal(gaps.length,40);
 const ids=new Set(gaps.map(g=>g.id));assert.equal(ids.size,40);
 const oldIds=new Set(gaps.map(g=>g.originalId));assert.equal(oldIds.size,40);
 const ledger=load('docs/veilkeeper2/NC_TRANSFER_LEDGER.json');
 const transfers=new Map(ledger.transfers.map(t=>[t.originalId,t]));
 for(const g of gaps){
  keys(g,'id name category itemHash source classification originalId missing disposition');
  const row=inventoryExchangeCatalog(g.name);
  assert.equal(g.category,'consumable');assert.equal(g.id,idFor(g.name,g.category));verifySource(g,row);
  assert.equal(g.disposition,'qualification_outstanding');
  assert.ok(g.missing.trim());
  assert.ok(g.classification.split('/').every(c=>['D','G','F','E','H'].includes(c)));
  assert.equal(transfers.get(g.originalId)?.requirement,g.name+' (Consumable)');
 }
 const srd=inventory.filter(r=>r.category==='consumable');
 assert.equal(srd.length,120);
 const covered=srd.filter(r=>data.equipment.definitions[idFor(r.name,r.category)]);
 assert.equal(covered.length,81);
 const pending=srd.filter(r=>ids.has(idFor(r.name,r.category)));
 assert.equal(pending.length,40);
 assert.deepEqual(covered.filter(r=>ids.has(idFor(r.name,r.category))).map(r=>r.name),['Sleeping Sap']);
 assert.ok(srd.every(r=>data.equipment.definitions[idFor(r.name,r.category)]||ids.has(idFor(r.name,r.category))));
});

test('weapon descriptor projections preserve static and fixed-input native arithmetic',()=>{
 const defs=Object.values(data.equipment.definitions).filter(d=>d.category==='weapon');
 assert.equal(defs.length,223);
 let count=0;
 for(const def of defs){
  const row=inventoryExchangeCatalog(def.name),weapon={...weaponProjection(row),features:row.features};
  for(const spec of def.descriptors){
   if(!['weapon_static_modifier','weapon_contextual_advantage','weapon_fiction_permission','weapon_attack_modifier','weapon_damage_keep','weapon_maximum_die','weapon_damage_face','weapon_threshold_modifier','weapon_severe_hp','weapon_hit_stress','weapon_damage_attribute'].includes(spec.kind))continue;
   count++;
   const {kind,feature,...terms}=spec;
   if(kind==='weapon_static_modifier'){
    const projected=weaponStaticAttributes([{...row,id:'owned',equipped:true}],10);
    assert.deepEqual(projected,{armor:0,major:0,severe:0,evasion:0,traits:{},...terms});
    assert.throws(()=>weaponStaticAttributes([{...row,id:'owned',hands:row.hands===1?2:1,equipped:true}],10));
    assert.throws(()=>weaponStaticAttributes([{...row,id:'owned',equipped:true},{...row,id:'duplicate',equipped:true}],10));
    assert.deepEqual(weaponStaticAttributes([{...row,id:'owned',equipped:false}],10),{armor:0,major:0,severe:0,evasion:0,traits:{}});
   }else if(kind==='weapon_damage_keep'){
    const faces=[1,3,2];const result=pcWeaponDamage(weapon,2,false,()=>faces.shift());
    assert.deepEqual(result.dice,[3,2]);assert.equal(faces.length,0);
   }else if(kind==='weapon_maximum_die'){
    const faces=spec.recursive?[row.damage_die,row.damage_die,2]:[row.damage_die,row.damage_die];
    const result=pcWeaponDamage(weapon,1,false,()=>faces.shift());assert.equal(faces.length,0);
    assert.deepEqual(result.dice,spec.recursive?[row.damage_die,row.damage_die,2]:[row.damage_die,row.damage_die]);
   }else if(kind==='weapon_damage_face'){
    assert.deepEqual(pcWeaponDamage(weapon,1,false,()=>1).dice,[8]);
   }else if(kind==='weapon_threshold_modifier'){
    assert.equal(weaponMajorThreshold(8,[feature]),6);assert.equal(weaponMajorThreshold(1,[feature]),1);
   }else if(kind==='weapon_severe_hp'){
    assert.equal(addSevereHp(3,weaponTargetRiders(weapon,{},'Hope').deadly),4);
    assert.equal(addSevereHp(2,true),2);
   }else if(kind==='weapon_hit_stress'){
    assert.equal(weaponTargetRiders(weapon,{},'Hope').stressOnHit,1);
   }else if(kind==='weapon_damage_attribute'){
    const result=pcWeaponDamage(weapon,1,false,()=>2,{agility:3,level:5});
    assert.equal(result.featureBonus,spec.attribute==='agility'?3:5);
   }
  }
 }
 assert.equal(count,98);
});

test('attachment source identities retain separate ownership, receipt and target eligibility',()=>{
 const defs=Object.values(data.equipment.definitions).filter(d=>d.descriptors.some(s=>s.kind==='equipment_attachment'));
 assert.equal(defs.length,10);
 const featureless=inventory.find(r=>r.category==='weapon'&&r.tier===1&&r.range==='Melee'&&!r.features?.length);
 const featured=inventory.find(r=>r.category==='weapon'&&r.tier===1&&r.range==='Melee'&&r.features?.length);
 const ranged=inventory.find(r=>r.category==='weapon'&&r.tier===1&&r.range==='Far');
 const leather=inventoryExchangeCatalog('Leather Armor');
 assert.ok(featureless&&featured&&ranged&&leather);
 for(const def of defs){
  const spec=def.descriptors[0],row=inventoryExchangeCatalog(def.name);
  const source={id:'owned-stone',name:def.name,category:'item',quantity:1};
  const target={...(spec.target==='armor'?leather:spec.trait||spec.reach?featured:featureless),id:'owned-target',equipped:true};
  const result=planEquipmentAttachment([source,target],source.id,target.id);
  assert.equal(result.inventoryAfter.length,1);
  const expected={name:def.name,feature:spec.grantedFeature,page:row.page,sourceItemId:source.id};
  assert.deepEqual(result.attachment,expected);
  const installed=result.inventoryAfter[0];
  if(spec.trait)assert.deepEqual(equipmentAttackTraits(installed),[{...expected,trait:spec.trait}]);
  else if(spec.reach)assert.deepEqual(equipmentRangeAttachments(installed),[{...expected,index:0,range:spec.reach,limit:spec.limit}]);
  else assert.deepEqual(equipmentAttachment(installed),{...expected,target:spec.target});
  assert.throws(()=>planEquipmentAttachment([source,target],source.id,'wrong-target'));
  assert.throws(()=>planEquipmentAttachment([source,source,target],source.id,target.id));
  assert.throws(()=>planEquipmentAttachment([{...source,storage:'stowed'},target],source.id,target.id));
  if(spec.target==='weapon'){
   assert.throws(()=>planEquipmentAttachment([source,{...target,hands:target.hands===1?2:1}],source.id,target.id));
   if(!spec.trait&&!spec.reach)assert.throws(()=>planEquipmentAttachment([source,{...featured,id:target.id,equipped:true}],source.id,target.id));
   if(spec.reach)assert.throws(()=>planEquipmentAttachment([source,{...ranged,id:target.id,equipped:true}],source.id,target.id));
  }
 }
});

test('conditional and paid weapon descriptors preserve source-bound rules and distinct payment/target paths',()=>{
 const defs=Object.values(data.equipment.definitions).filter(d=>d.category==='weapon');
 let count=0;
 const owned=r=>({...r,id:'owned-'+r.name,equipped:true});
 const main=inventory.find(r=>r.category==='weapon'&&r.weapon_slot==='primary'&&r.hands===1&&r.range==='Melee'&&r.tier===1&&!r.features?.length);
 assert.ok(main);
 for(const def of defs){
  const row=inventoryExchangeCatalog(def.name),w={...weaponProjection(row),features:row.features};
  for(const spec of def.descriptors){
   if(!['weapon_conditional_rider','weapon_group_attack','weapon_paid_modifier','weapon_paid_damage_die'].includes(spec.kind))continue;
   count++;
   if(spec.kind==='weapon_conditional_rider'){
    const rule=sourceWeaponDamageRule(w);
    if(rule.stressPerMaximum){
     const damage=pcWeaponDamage(w,2,false,()=>row.damage_die);
     assert.equal(damage.imposedStress,2);assert.equal(weaponTargetRiders(w,damage,'Hope').stressOnHit,2);
    }
    if(rule.replaceHpWithStress)assert.equal(weaponTargetRiders(w,{},'Hope').nonlethal,true);
    if(rule.stressOnFearDamage){
     assert.equal(weaponTargetRiders(w,{},'Fear').poisonous,true);
     assert.equal(weaponTargetRiders(w,{},'Hope'),null);
    }
    if(rule.successDrain){assert.equal(weaponTargetRiders(w,{},'Hope',{paidDrain:true}).preDamageStress,1);assert.equal(weaponTargetRiders(w,{},'Hope'),null);}
    if(rule.targetCondition){
     const hit={marks:2,appliedDamage:8,finalSeverity:2,defeated:false};
     assert.equal(weaponTargetCondition(w,hit),rule.targetCondition.name);
     assert.equal(weaponTargetCondition(w,{...hit,marks:1,finalSeverity:1}),null);
     assert.equal(weaponTargetCondition(w,{...hit,defeated:true}),null);
    }
   }else if(spec.kind==='weapon_group_attack'){
    const payment=attackPreRollPayment({weapon:w,additionalTargets:['a','b']});
    assert.deepEqual(payment,{feature:spec.feature,resource:spec.resource,amount:spec.costMode==='flat'?1:2+Number(spec.includesPrimary)});
   }else if(spec.kind==='weapon_paid_damage_die'){
    assert.deepEqual(attackPreRollPayment({weapon:w,devastating:true}),{feature:spec.feature,resource:'stress',amount:1});
    const damage=pcWeaponDamage(w,1,false,sides=>{assert.equal(sides,20);return 20;},{devastating:true});
    assert.deepEqual(damage.dice,[20]);
   }else if(spec.feature==='Persuasive'){
    const opts=paidWeaponTraitOptions({inventory:[owned(row)]},'Presence');
    assert.equal(opts.length,1);assert.deepEqual([opts[0].feature,opts[0].resource,opts[0].cost,opts[0].amount],[spec.feature,spec.resource,spec.amount,spec.modifier]);
    assert.deepEqual(paidWeaponTraitOptions({inventory:[owned(row)]},'Strength'),[]);
   }else if(spec.feature==='Greedy'){
    const p=paidWeaponProficiency({},w,'Melee');
    assert.deepEqual([p.feature,p.resource,p.amount,p.proficiency],[spec.feature,spec.resource,spec.amount,spec.proficiency]);
   }else{
    const sheet={inventory:[owned(main),owned(row)]};
    const primary=sheetWeapons(sheet).find(v=>v.name===main.name);
    assert.ok(primary?.itemHash);
    if(spec.feature==='Entangling'){
     const p=paidWeaponCondition(sheet,primary,'Very Close');assert.deepEqual([p.feature,p.name,p.amount],[spec.feature,spec.condition,spec.amount]);
     assert.equal(paidWeaponCondition(sheet,primary,'Close'),null);
    }else{
     const p=paidWeaponProficiency(sheet,primary,'Melee');assert.deepEqual([p.feature,p.amount,p.proficiency],[spec.feature,spec.amount,spec.proficiency]);
     if(spec.feature==='Follow-Up')assert.equal(paidWeaponProficiency(sheet,primary,'Close'),null);
    }
   }
  }
 }
 assert.equal(count,37);
});

test('weapon movement, range and defense descriptors project existing bounded paths',()=>{
 const kinds=['weapon_forced_movement','weapon_area_movement','weapon_positional_odds','weapon_range_modifier','weapon_trait_limit','weapon_dice_defense','weapon_paid_defense','weapon_movement_prevention','weapon_rest_selection'];
 let count=0;
 for(const def of Object.values(data.equipment.definitions).filter(d=>d.category==='weapon')){
  const row=inventoryExchangeCatalog(def.name),w={...weaponProjection(row),features:row.features},item={...row,id:'owned',equipped:true},sheet={inventory:[item],level:10,proficiency:2,resources:{armor:{current:1,max:4}}};
  for(const spec of def.descriptors.filter(s=>kinds.includes(s.kind))){
   count++;
   switch(spec.kind){
   case 'weapon_area_movement':
    assert.deepEqual(areaWeaponMovementSources(sheet),[{item,rule:areaWeaponMovementRule(row.name)}]);
    assert.deepEqual(areaWeaponMovementSources({...sheet,inventory:[{...item,equipped:false}]}),[]);break;
   case 'weapon_positional_odds':
    if(spec.feature==='Aimed'){assert.equal(aimedAttackTerms(w,'Melee').disadvantage,true);assert.equal(hasAimed({...w,damage:'d2'}),false);}break;
   case 'weapon_range_modifier':
    assert.deepEqual(weaponRangeTerms(w,'Very Far'),spec.feature==='Extending'?{reachable:true,extending:-4}:{reachable:true,odds:'disadvantage'});break;
   case 'weapon_trait_limit':
    assert.equal(weaponUseEligible({traits:{Presence:0}},w),true);assert.equal(weaponUseEligible({traits:{Presence:1}},w),false);break;
   case 'weapon_dice_defense':{
    const sources=damageDiceDefenseSources(sheet);assert.equal(sources.length,1);assert.equal(sources[0].count,2);assert.equal(sources[0].sides,spec.sides);
    const result=applyDamageDiceDefense({dice:[2,2,3],total:12},sources,()=>2);assert.equal(result.total,8);assert.deepEqual(result.damageDiceDefense.discarded,[2,2]);
    assert.deepEqual(damageDiceDefenseSources({...sheet,proficiency:0}),[]);break;}
   case 'weapon_paid_defense':{
    const p=armorAttackDefense(sheet);assert.equal(p.basis,spec.basis);assert.equal(p.cost,1);
    assert.equal(armorAttackDefense({...sheet,resources:{armor:{current:4,max:4}}}),null);break;}
   case 'weapon_movement_prevention':
    assert.deepEqual(rootedMovementSource(sheet),item);assert.equal(rootedMovementSource({inventory:[{...item,equipped:false}]}),null);break;
   case 'weapon_rest_selection':
    for(const selection of spec.choices){
     const p=planRestEquipmentSelection([item],{kind:'rest_selection',itemId:item.id,selection},10,'long',new Set());
     assert.deepEqual(p.inventoryAfter[0].restSelection,{kind:spec.selectionKind,name:selection});
    }
    assert.throws(()=>planRestEquipmentSelection([item],{kind:'rest_selection',itemId:item.id,selection:'silver'},10,'short',new Set()));break;
   }
  }
 }
 assert.equal(count,27);
});
test('every catalog weapon feature has a candidate descriptor or explicit source disposition',()=>{
 const ledger=load('docs/veilkeeper2/NC_TRANSFER_LEDGER.json');
 const transfers=new Map(ledger.transfers.map(t=>[t.originalId,t]));
 const rows=inventory.filter(r=>r.category==='weapon'&&r.features?.length);
 const dispositions=holds.equipment.weaponDispositions;
 assert.equal(rows.length,252);assert.equal(dispositions.length,62);
 assert.equal(new Set(dispositions.map(d=>d.id+'|'+d.feature)).size,62);
 for(const d of dispositions){
  const row=inventoryExchangeCatalog(d.name);verifySource(d,row);assert.equal(d.id,idFor(d.name,d.category));assert.ok(row.features.includes(d.feature));
  if(d.disposition==='owner_excluded'){
   keys(d,'id name category itemHash source feature classification disposition override');assert.equal(d.feature,'Reloading');assert.equal(d.classification,'X');
   assert.equal(d.override.ref,'content/PLAYER/MODERN_EQUIPMENT.md');
   const line=read(d.override.ref).split(/\r?\n/).map(l=>l.trim()).find(l=>l.includes('does not mechanically track ammunition')&&l.includes('Reloading'));
   assert.equal(d.override.hash,hash(line));assert.ok(!data.equipment.definitions[d.id]);
  }else{
   keys(d,'id name category itemHash source feature classification disposition originalId missing');
   assert.equal(d.disposition,'qualification_outstanding');assert.equal(transfers.get(d.originalId)?.requirement,d.feature);assert.ok(d.missing);
  }
 }
 for(const row of rows)for(const feature of row.features){
  const id=idFor(row.name,row.category),def=data.equipment.definitions[id];
  assert.ok(def?.descriptors.some(s=>s.feature===feature)||dispositions.some(d=>d.id===id&&d.feature===feature),row.name+' '+feature);
 }
 assert.equal(dispositions.filter(d=>d.disposition==='owner_excluded').length,9);
 assert.equal(dispositions.filter(d=>!data.equipment.definitions[d.id]).length,29);
});

test('all twelve combat wheelchair rows preserve printed identity and explicit activation gaps',()=>{
 const source='content/SRD/21-combat-wheelchair.md';
 const rows=inventory.filter(r=>r.category==='weapon'&&r.name.endsWith('Wheelchair'));
 assert.equal(rows.length,12);
 assert.equal(inventory.filter(r=>r.category==='weapon').length,338);
 const gaps=holds.equipment.sourceImportQualification;
 assert.equal(gaps.length,4);
 for(const row of rows){
  const id=idFor(row.name,row.category),def=data.equipment.definitions[id],printed=verifySource(def,row);
  assert.equal(def.source.ref,source+'#page='+row.page);
  const clean=v=>v.replaceAll('<br>',' ').replace(/[\*_]/g,'').replace(/\s+/g,' ').trim();
  const [name,tier,trait,range,damage,burden,feature]=printed.split('|').slice(1,-1).map(clean);
  assert.deepEqual([row.name,row.tier,row.trait,row.range,row.weapon_slot,row.hands,row.feature],[name,Number(tier),trait,range,'primary',burden==='One-Handed'?1:2,feature]);
  assert.equal(damage,'d'+row.damage_die+(row.damage_modifier?'+'+row.damage_modifier:'')+' '+(row.damage_type==='physical'?'phy':'mag'));
  assert.deepEqual(row.features,[feature.split(':')[0]]);
  assert.deepEqual(inventoryExchangeCatalog(name),row);
  const item={...row,id:'acquired:wheelchair-fixture',equipped:true};
  assert.equal(printedWeaponFeatureDeclarationsMatch({...item,features:['Unprinted']},row),false);
  if(row.features[0]==='Quick'){
   assert.equal(hasQuick(weaponProjection(row)),true);
   assert.equal(acquiredWeaponEquipQualified(item),true); // descriptor-only admission on adopted runtime
   assert.equal(holds.equipment.weaponDispositions.find(d=>d.id===id)?.originalId,'P0-02-M.02.66');
   const catalog=new Map([[id,row]]);
   assert.deepEqual(candidateQuick(catalog,{[id]:def},id,{itemId:item.id,inventory:[item]}),def.descriptors[0]);
   for(const patch of [{hands:2},{trait:'Finesse'},{damage_die:10},{features:['Reliable']}])assert.equal(candidateQuick(catalog,{[id]:def},id,{itemId:item.id,inventory:[{...item,...patch}]}),null);
  }else if(row.features[0]==='Heavy'){
   assert.equal(acquiredWeaponEquipQualified(item),true);
   assert.deepEqual(weaponStaticProfile(item),{feature:'Heavy',evasion:-1});
  }else{
   assert.equal(row.trait,'Spellcast');
   assert.equal(acquiredWeaponEquipQualified(item),false);
   assert.equal(sheetWeapons({inventory:[item],traits:{Knowledge:3}}).some(w=>w.name===name),false);
   const gap=gaps.find(d=>d.id===id);assert.ok(gap);
   keys(gap,'id name category itemHash source feature classification disposition missing');
   verifySource(gap,row);assert.equal(gap.feature,'Reliable');assert.equal(gap.disposition,'qualification_outstanding');
  }
 }
});

test('loot passive, activation and crafting descriptors preserve existing planner semantics',()=>{
 const kinds=['loot_passive','loot_rest_recipe','loot_limited_advantage','loot_selectable_bonus'];
 const defs=Object.values(data.equipment.definitions).filter(d=>d.descriptors.some(s=>kinds.includes(s.kind)));
 assert.equal(defs.length,17);
 for(const def of defs){
  const row=inventoryExchangeCatalog(def.name),spec=def.descriptors[0],item={...row,id:'owned',quantity:1};
  if(spec.kind==='loot_passive'){
   const effect=ownedItemEffect({inventory:[item]},spec.trigger);assert.equal(effect.amount,spec.amount);
   assert.equal(ownedItemEffect({inventory:[{...item,storage:'stowed'}]},spec.trigger),null);
   assert.equal(ownedItemEffect({inventory:[{...item,quantity:2}]},spec.trigger).amount,spec.nonstacking?1:2);
   assert.throws(()=>ownedItemEffect({inventory:[item,item]},spec.trigger));
   if(spec.relic){
    assert.deepEqual(ownedItemAttributeDeltas([],[item]),[{attribute:spec.trigger.slice(10),amount:1}]);
    assert.deepEqual(ownedItemAttributeDeltas([item],[]),[{attribute:spec.trigger.slice(10),amount:-1}]);
    assert.throws(()=>ownedItemAttributeDeltas([],[{...item,quantity:2}]));
   }
  }else if(spec.kind==='loot_limited_advantage'){
   const [option]=ownedItemActivationOptions({inventory:[item]},'attack');assert.equal(option.advantage,spec.advantage);assert.equal(option.limit,spec.limit);
   assert.equal(ownedItemActivationOptions({inventory:[{...item,quantity:2}]},'attack')[0].limit,2);
   assert.deepEqual(ownedItemActivationOptions({inventory:[item]},'reaction'),[]);
   assert.deepEqual(ownedItemActivationOptions({inventory:[{...item,storage:'stowed'}]},'attack'),[]);
   assert.throws(()=>ownedItemActivationOptions({inventory:[item,item]},'attack'));
  }else if(spec.kind==='loot_selectable_bonus'){
   const sheet={experiences:[{name:'Scout',modifier:2}]};
   const plan=planOwnedItemSelection([item],item.id,'Scout',sheet);
   assert.deepEqual(plan.selection,{kind:'experience',name:'Scout'});
   assert.deepEqual(ownedItemExperienceDeltas([item],plan.inventoryAfter),[{name:'Scout',amount:1}]);
   assert.throws(()=>planOwnedItemSelection([item],item.id,'Unknown',sheet));
   assert.throws(()=>planOwnedItemSelection(plan.inventoryAfter,item.id,'Scout',sheet));
  }else{
   const ingredient=spec.materials?{id:'ingredient',name:spec.materials[0],category:'mundane',quantity:2}:null;
   const items=[item,...(ingredient?[ingredient]:[])],move={kind:'craft',recipeItemId:item.id,ingredientItemId:ingredient?.id??null};
   const args={campaignId:'c',actorId:'a',restRef:'rest',moves:[move],inventory:items,stress:{current:2,max:6},level:1,restKind:'short'};
   const [option]=availableRestRecipes(items);assert.equal(option.output,spec.output);assert.equal(option.stress,spec.stress??0);
   assert.equal(countRestMoves([move]),1);
   const plan=planRestRecipes(args),[craft]=plan.crafts;
   assert.equal(craft.output,spec.output);assert.equal(craft.stress,spec.stress??0);assert.equal(craft.page,row.page);
   assert.deepEqual(plan.inventoryAfter.find(i=>i.id===item.id),item);
   assert.deepEqual(plan.inventoryAfter.find(i=>i.id===craft.outputId),{id:craft.outputId,name:spec.output,category:'consumable',quantity:1});
   assert.deepEqual(planRestRecipes(args),plan);
   if(ingredient){assert.equal(plan.inventoryAfter.find(i=>i.id===ingredient.id).quantity,1);assert.throws(()=>planRestRecipes({...args,inventory:[item,{...ingredient,category:'item'}]}));}
   else assert.throws(()=>planRestRecipes({...args,stress:{current:6,max:6}}));
   assert.throws(()=>planRestRecipes({...args,inventory:[...items,{id:'full',name:spec.output,category:'consumable',quantity:5}]}));
   assert.throws(()=>planRestRecipes({...args,moves:[{...move,recipeItemId:'wrong'}]}));
  }
 }
});
test('all 120 printed loot items retain exact source, transfer or excluded disposition',()=>{
 const rows=inventory.filter(r=>r.category==='item'),dispositions=holds.equipment.lootDispositions;
 const ledger=load('docs/veilkeeper2/NC_TRANSFER_LEDGER.json'),transfers=ledger.transfers.filter(t=>t.originalId.startsWith('P0-02-M.04.')&&t.requirement.endsWith('(Loot)'));
 assert.equal(rows.length,120);assert.equal(dispositions.length,106);assert.equal(transfers.length,105);
 assert.equal(new Set(dispositions.map(d=>d.id)).size,106);assert.equal(new Set(dispositions.map(d=>d.originalId)).size,106);
 for(const d of dispositions){
  const row=inventoryExchangeCatalog(d.name),printed=verifySource(d,row);assert.equal(d.id,idFor(d.name,row.category));
  if(d.disposition==='owner_excluded'){
   keys(d,'id name category itemHash source classification disposition originalId override');assert.equal(d.name,'Gloves of Alacrity');assert.equal(d.classification,'X');
   assert.ok(ledger.retained.some(t=>t.originalId===d.originalId&&t.status==='Excluded'));
   const override=read(d.override.ref).split(/\r?\n/).map(l=>l.trim()).find(l=>l.includes('does not mechanically track ammunition')&&l.includes('Reloading'));assert.equal(d.override.hash,hash(override));
  }else{
   keys(d,'id name category itemHash source classification disposition originalId sourceRequirement missing');
   assert.equal(d.disposition,'qualification_outstanding');assert.equal(transfers.find(t=>t.originalId===d.originalId)?.requirement,d.name+' (Loot)');
   assert.equal(d.sourceRequirement,normalize(printed.split('|')[3]).replace(/_/g,''));assert.ok(d.missing);
   oneOf(d.classification,['D/G','F','F/H','H']);
   const def=data.equipment.definitions[d.id];
   if(['F','F/H'].includes(d.classification))assert.deepEqual(def.descriptors,[{kind:'fiction_permission',text:d.sourceRequirement}]);
   else assert.equal(Boolean(def),d.classification==='D/G',d.name);
  }
 }
 const represented=rows.filter(r=>data.equipment.definitions[idFor(r.name,r.category)]);
 assert.equal(represented.length,64);
 assert.equal(dispositions.filter(d=>data.equipment.definitions[d.id]).length,50);
 assert.ok(rows.every(r=>data.equipment.definitions[idFor(r.name,r.category)]||dispositions.some(d=>d.id===idFor(r.name,r.category))));
 assert.ok(transfers.every(t=>dispositions.some(d=>d.originalId===t.originalId)));
});

test('actor coverage partitions exact source occurrences without granting execution or disclosure',()=>{
 const audit=holds.actorCoverage,rows=compileNativeFeatures(),actors=compileNativeActors(),contexts=compileNativeFeatureRuleContexts();
 assert.equal(audit.version,1);assert.equal(audit.authority,'audit_only_no_execution_or_publication_grant');
 assert.equal(audit.rulesEdition,features.rules_edition);
 assert.equal(rows.length,157);assert.equal(actors.length,57);
 assert.equal(actors.filter(a=>a.actor_kind==='adversary').length,41);
 assert.equal(actors.filter(a=>a.actor_kind==='environment').length,16);
 assert.deepEqual(Object.values(audit.groups).map(g=>g.length),[23,10,49,69,5,1]);
 const index=new Map(rows.map(f=>[f.feature_key,f])),occurrences=new Set();
 for(const [group,entries] of Object.entries(audit.groups))for(const entry of entries){
  assert.ok(!occurrences.has(entry.feature));occurrences.add(entry.feature);
  const f=index.get(entry.feature),c=contexts.find(c=>c.feature===entry.feature);
  assert.ok(f&&c);assert.equal(hash(f),entry.definitionHash);
  assert.equal(c.execution_authorized,false);assert.equal(c.capability.execution_authorized,false);assert.equal(c.capability.publication_authorized,false);
  assert.equal(hash(c.printed_rule),f.source_hash);
  const [path]=f.source_ref.split('#'),sources=load(path),template=sources.find(s=>s.name===f.actor_name);
  assert.equal(hash(template),f.template_hash);assert.equal(template.features[f.index],c.printed_rule);
  const op=data.entries.find(e=>e.feature===entry.feature),hold=holds.entries.find(e=>e.feature===entry.feature);
  if(group==='declarative'){
   keys(entry,'feature definitionHash operationHash');assert.equal(hash(op),entry.operationHash);assert.equal(c.capability.capability,'native_bounded');
  }else if(group==='held'||group==='fictionOnly'){
   keys(entry,'feature definitionHash holdHash');assert.equal(hash(hold),entry.holdHash);assert.equal(hold.fiction_only,group==='fictionOnly');
   assert.equal(c.capability.capability,group==='held'?'held':'fiction_only');assert.equal(f.native_handler,null);
  }else if(group==='sharedAttack'){
   keys(entry,'feature definitionHash consumer ruleRef overflowStep');
   assert.equal(f.feature_key,'adversary:pale-court-thrall:minion-5');assert.equal(entry.overflowStep,5);
   assert.match(c.printed_rule,/For every 5 damage/);assert.equal(f.status,'review_only');assert.equal(f.native_handler,null);
   assert.ok(!op&&!hold);
  }else{
   keys(entry,'feature definitionHash');assert.ok(!op&&!hold);
   assert.equal(c.capability.capability,group==='specialized'?'native_bounded':'rule_context_only');
  }
  const altered=structuredClone(template);altered.features[f.index]+=' changed';
  const inputs=f.actor_kind==='adversary'?{adversaries:[altered]}:{environments:[altered]};
  assert.equal(inspectNativeFeatureOccurrence(f.feature_key,inputs).status,'held_source');
  assert.deepEqual(nativeFeatureRuleContextsForTemplate(f.actor_kind,altered,inputs),[]);
  const gm=nativeFeatureRuleContextsForTemplate(f.actor_kind,template).find(r=>r.feature===entry.feature);
  assert.equal(gm.visibility,'gm');assert.equal(gm.execution_authorized,false);assert.equal(gm.publication_authorized,false);
 }
 assert.equal(occurrences.size,157);
 assert.equal(executableNativeFeatures().length,82); // Includes context-only descriptors, not proof of settlement.
 assert.ok(executableNativeFeatures().every(f=>f.status==='supported'));
 const rulings=load('bot/src/frameworks/daggerheart/native-house-errata.json');
 const expected=rulings.entries.flatMap(r=>r.sources.filter(s=>s.kind==='feature').map(s=>{
  const f=index.get(s.key);assert.equal(s.source_hash,f.source_hash);assert.equal(s.template_hash,f.template_hash);
  return {feature:s.key,id:r.id,version:r.version,hash:hash(r),status:r.status};
 }));
 assert.equal(expected.length,16);assert.deepEqual(audit.houseRulings,expected);
 const ledger=load('docs/veilkeeper2/NC_TRANSFER_LEDGER.json');
 assert.equal(audit.transferLinks.length,4);
 for(const {feature,obligations} of audit.transferLinks){
  assert.ok(index.has(feature));for(const {originalId,gap} of obligations){const t=ledger.transfers.find(t=>t.originalId===originalId);assert.ok(t);assert.ok(gap);}
 }
});

test('domain coverage distinguishes all printed recall entries from reviewed roll identity and effect authority',()=>{
 const audit=holds.domainCoverage,groups=audit.groups,metadata=load('bot/src/v2/rules/srd-domain-card-metadata.json').entries,cards=load('content/CARDS/domain_cards.json');
 assert.equal(audit.version,1);assert.equal(audit.authority,'audit_only_no_execution_or_publication_grant');
 assert.deepEqual(Object.values(groups).map(g=>g.length),[210,48,34,2]);
 const ids=new Set(Object.values(groups).flat().map(e=>e.feature));assert.equal(ids.size,294);
 const key=s=>s.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 const catalog=createDomainCardCatalog(new URL('../../../content/CARDS/domain_cards.json',import.meta.url));
 const printed=new Map();
 for(const file of readdirSync(new URL('../../../content/SRD/',import.meta.url)).filter(n=>n.startsWith('71-domain-'))){
  const path='content/SRD/'+file,lines=read(path).replace(/\r\n/g,'\n').split('\n');let page,name,start=0;
  for(const [i,line] of lines.entries()){
   const marker=line.match(/^<!-- SRD page (\d+) -->$/);if(marker)page=+marker[1];
   const heading=line.match(/^#### (.+)$/);if(heading){name=heading[1];start=i;}
   const m=line.match(/^\*\*Level (\d+) (.+?) (Spell|Ability|Grimoire) Recall Cost: (\d+)/i);if(!m)continue;
   const feature='domain:'+key(m[2])+':'+key(name);
   let end=lines.findIndex((s,j)=>j>i&&/^#{3,4} /.test(s));if(end<0)end=lines.length;
   assert.ok(!printed.has(feature));printed.set(feature,{name,level:+m[1],domain:m[2],type:m[3],recallCost:+m[4],sourceRef:path+'#page='+page,section:lines.slice(start,end).join('\n').trim()});
  }
 }
 assert.equal(printed.size,210);
 for(const entry of groups.srdRecallOnly){
  keys(entry,'feature metadataHash printedSectionHash');
  const row=metadata[entry.feature],{section,...source}=printed.get(entry.feature);
  assert.deepEqual(Object.fromEntries(Object.keys(source).map(k=>[k,row[k]])),source);
  assert.equal(hash(row),entry.metadataHash);assert.equal(hash(section),entry.printedSectionHash);
  assert.deepEqual(catalog.findRecallCard(row.domain,row.name),row);
  assert.equal(catalog.findDomainCard(entry.feature),null);
  assert.throws(()=>domainFeatureConditionPolicy(entry.feature,row.sourceHash));
 }
 const custom=new Map(Object.entries(cards).flatMap(([domain,rows])=>rows.map(card=>['domain:'+key(domain)+':'+key(card.name),{domain,card}])));
 assert.equal(custom.size,84);
 for(const group of ['customRecallOnly','rollIdentityOnly','boundedPolicy'])for(const entry of groups[group]){
  const {domain,card}=custom.get(entry.feature),source=catalog.findDomainCard(entry.feature),recall=catalog.findRecallCard(domain,card.name);
  assert.equal(source.source_hash,hash(card));assert.equal(entry.sourceHash,source.source_hash);
  assert.deepEqual([recall.level,recall.type,recall.recallCost],[card.level,card.type,card.recall_cost]);
  const text=read('content/CARDS/DOMAINS/'+domain+'.md').replace(/\r\n/g,'\n'),start=text.indexOf('### '+card.name+'\n'),end=text.indexOf('\n### ',start+1);
  assert.ok(start>=0);const section=text.slice(start,end<0?text.length:end).split('\n## Level')[0].trim();
  assert.equal(hash(section),entry.printedSectionHash);assert.equal(section.split('\n').slice(2).join('\n').trim(),card.text);
  const pc={data:{class:'Witch',subclass:'Hedge',level:10,domains:[domain],domain_cards:[{name:card.name,active:true}]}},locator={feature:entry.feature,slot:'base',source_hash:entry.sourceHash};
  if(group==='customRecallOnly'){keys(entry,'feature sourceHash printedSectionHash');assert.throws(()=>featureRollSource(catalog,pc,locator),/explicit_spellcast/);}
  else{
   const proof=featureRollSource(catalog,pc,locator);assert.equal(proof.execution_authorized,false);assert.deepEqual(entry.rollClause,proof.clause);
   assert.equal(proof.clause.hash,hash(card.text.slice(proof.clause.start,proof.clause.end)));
   for(const data of [{...pc.data,domain_cards:[]},{...pc.data,domain_cards:[{name:card.name,active:false}]},{...pc.data,domains:[]}])assert.throws(()=>featureRollSource(catalog,{data},locator));
   assert.throws(()=>featureRollSource(catalog,pc,{...locator,source_hash:'0'.repeat(64)}));
  }
  if(group==='boundedPolicy'){
   keys(entry,'feature sourceHash printedSectionHash rollClause policyHash');
   const policy=domainFeatureConditionPolicy(entry.feature,entry.sourceHash);assert.equal(hash(policy),entry.policyHash);
   assert.deepEqual(policy.printedActivationCosts,[]);assert.equal(policy.recallCost,recall.recallCost);
   assert.throws(()=>domainFeatureConditionPolicy(entry.feature,'0'.repeat(64)));
  }else assert.throws(()=>domainFeatureConditionPolicy(entry.feature,entry.sourceHash));
 }
 assert.deepEqual(groups.boundedPolicy.map(e=>e.feature).sort(),['domain:hex:jinx','domain:signal:static-arc']);
 const rules=load('bot/src/frameworks/daggerheart/native-house-errata.json');
 const expected=rules.entries.flatMap(r=>r.sources.filter(s=>s.kind==='signal_card').map(s=>({feature:'domain:signal:'+key(s.key),id:r.id,version:r.version,hash:hash(r),status:r.status,printedSectionHash:s.source_hash})));
 assert.deepEqual(audit.houseRulings,expected);assert.equal(expected.length,2);
 for(const r of expected){assert.equal(r.status,'review_only');assert.equal(Object.values(groups).flat().find(e=>e.feature===r.feature).printedSectionHash,r.printedSectionHash);}
});

test('all class and subclass feature groups retain their printed scope, trait and source without granting effects',()=>{
 const audit=holds.classCoverage;
 assert.equal(audit.authority,'audit_only_no_execution_or_publication_grant');
 assert.equal(audit.version,1);assert.equal(audit.classes.length,13);
 const occurrences=new Set(),counts={},casting=[],noncasting=[];
 const slug=s=>s.toLowerCase().replace(/[\u2019']/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 for(const cls of audit.classes){
  const text=read(cls.sourceRef).replace(/\r\n/g,'\n').trim();
  assert.equal(hash(text),cls.sourceHash);
  const lines=text.split('\n');
  const field=name=>lines.find(l=>l.startsWith('#### '+name+' ')).split(/\s+[-\u2013\u2014]\s+/)[1];
  assert.deepEqual(cls.domains,field('DOMAINS').split(' & '));
  assert.deepEqual([...cls.domains].sort(),[...CLASS_DOMAINS[cls.class]].sort());
  assert.equal(cls.startingHp,Number(field('STARTING HIT POINTS')));
  assert.equal(cls.startingEvasion,Number(field('STARTING EVASION')));
  const groups=(owner,sourceLines,initialPage)=>{
   const isSub=owner!==cls;
   assert.deepEqual(owner.features.map(g=>g.rank),isSub?['foundation','specialization','mastery']:['hope','class']);
   for(const g of owner.features){
    const index=sourceLines.findIndex(l=>g.rank==='hope'?/^#### .*HOPE FEATURE$/.test(l):new RegExp('^#### '+g.rank.toUpperCase()+' FEATURES?$').test(l));
    assert.ok(index>=0);
    let end=sourceLines.findIndex((l,i)=>i>index&&/^#{3,4} /.test(l));if(end<0)end=sourceLines.length;
    const section=sourceLines.slice(index,end);
    assert.equal(hash(section.join('\n').trim()),g.sourceHash);
    const pageBefore=sourceLines.slice(0,index).reverse().find(l=>/^<!-- SRD page /.test(l));
    let page=pageBefore?Number(pageBefore.match(/\d+/)[0]):initialPage;
    assert.equal(g.page,page);
    const expected=[];
    for(const line of section){
     const marker=line.match(/^<!-- SRD page (\d+) -->$/);if(marker)page=+marker[1];
     const m=line.match(/^\*\*(.+?)(?::|\.)/);
     if(m&&!/^(Tip|Note|SPHERE OF INFLUENCE EXAMPLES)$/i.test(m[1]))expected.push({id:(isSub?'subclass:'+slug(cls.class)+':'+slug(owner.name):'class:'+slug(cls.class))+':'+g.rank+':'+slug(m[1]),name:m[1],page});
    }
    assert.deepEqual(g.occurrences,expected);
    for(const o of expected){assert.ok(!occurrences.has(o.id));occurrences.add(o.id);counts[g.rank]=(counts[g.rank]??0)+1;}
   }
  };
  const boundary=lines.findIndex(l=>l==='### '+cls.class.toUpperCase()+' SUBCLASSES');
  assert.ok(boundary>=0);
  groups(cls,lines.slice(0,boundary+1),0);
  assert.equal(cls.subclasses.length,2);
  for(const sub of cls.subclasses){
   const start=lines.indexOf('### '+sub.name);assert.ok(start>boundary);
   let end=lines.findIndex((l,i)=>i>start&&/^### /.test(l));if(end<0)end=lines.length;
   const before=lines.slice(0,start).reverse().find(l=>/^<!-- SRD page /.test(l)),page=Number(before.match(/\d+/)[0]);
   const sourceLines=lines.slice(start,end+Number(end<lines.length));
   groups(sub,sourceLines,page);
   const traitIndex=sourceLines.indexOf('#### SPELLCAST TRAIT'),role={class:cls.class,subclass:sub.name};
   if(traitIndex<0){
    assert.equal(sub.spellcastTrait,null);assert.equal(sub.traitSource,null);assert.equal(passiveSpellcastTraitSource(role),null);assert.throws(()=>spellcastTraitSource(role));noncasting.push(role);
   }else{
    const trait=sourceLines.slice(traitIndex+1).find(l=>l.trim()).trim(),proof=spellcastTraitSource(role);
    assert.equal(sub.spellcastTrait,trait);assert.equal(proof.trait,trait);
    assert.deepEqual(passiveSpellcastTraitSource(role),proof);
    assert.equal(sub.traitSource.sourceHash,hash(['#### SPELLCAST TRAIT',trait]));assert.equal(sub.traitSource.proofHash,hash(proof));
    const marker=sourceLines.slice(0,traitIndex).reverse().find(l=>/^<!-- SRD page /.test(l));
    assert.equal(sub.traitSource.page,marker?Number(marker.match(/\d+/)[0]):page);
    casting.push(role);
   }
  }
  if(cls.supplement){const start=lines.indexOf('### '+cls.supplement.heading);assert.ok(start>0);assert.equal(hash(lines.slice(start).join('\n').trim()),cls.supplement.sourceHash);assert.equal(cls.supplement.disposition,'qualification_outstanding');}
 }
 assert.equal(occurrences.size,152);assert.deepEqual(counts,{hope:13,class:23,foundation:40,specialization:39,mastery:37});
 assert.equal(casting.length,20);assert.equal(noncasting.length,6);
 for(const role of noncasting)for(const multiclass of casting){
  assert.equal(passiveSpellcastTraitSource({...role,multiclass}).trait,spellcastTraitSource(multiclass).trait);
  assert.equal(spellcastTraitSource({...role,multiclass},{slot:'multiclass'}).slot,'multiclass');
 }
 assert.deepEqual(audit.classes.filter(c=>c.supplement).map(c=>c.supplement.heading),['MARTIAL STANCES','BEASTFORM OPTIONS','RANGER COMPANION']);
 const ledger=load('docs/veilkeeper2/NC_TRANSFER_LEDGER.json');
 assert.equal(audit.advancement.originalId,'P0-02-M.05');assert.ok(ledger.transfers.some(t=>t.originalId===audit.advancement.originalId));assert.equal(audit.advancement.disposition,'qualification_outstanding');
 assert.equal(hash(read(audit.advancement.sourceRef).replace(/\r\n/g,'\n').trim()),audit.advancement.sourceHash);
});

test('unqualified subclass and multiclass grants remain held without changing the character baseline',()=>{
 const catalog=createDomainCardCatalog(new URL('../../../content/CARDS/domain_cards.json',import.meta.url));
 const data={level:4,class:'Warrior',subclass:'Call of the Brave',domains:['Blade','Hex'],proficiency:2,evasion:10,
 traits:{Agility:1,Strength:2,Finesse:0,Instinct:1,Presence:-1,Knowledge:0},experiences:[{name:'Watchman',modifier:2}],thresholds:{major:10,severe:17},
 resources:{hp:{current:2,max:6},stress:{current:3,max:6},armor:{current:1,max:3}},domain_cards:[{name:'Jinx',domain:'Hex',level:1,active:true}],inventory:[]};
 const before=structuredClone(data);
 const choice={advancementOne:'subclass',advancementTwo:'hp',detailOne:'',detailTwo:'',tierExperience:'Old Streets',domain:'Hex',domainCard:'Salt Circle',cardLevel:1,loadout:['Jinx','Salt Circle'],exchange:null};
 assert.throws(()=>planNativeLevelup(data,choice,catalog,5),/Subclass and multiclass feature grants require native source qualification/);
 assert.throws(()=>planNativeLevelup(data,{...choice,advancementOne:'multiclass',advancementTwo:'multiclass',detailOne:'Witch|Dread|Hedge',detailTwo:'Witch|Dread|Hedge'},catalog,5),/Subclass and multiclass feature grants require native source qualification/);
 assert.deepEqual(data,before);
});

test('heritage and transformation audit binds exact ordered features and separate source categories',()=>{
 const audit=holds.heritageCoverage;assert.equal(audit.version,1);assert.equal(audit.authority,'audit_only_no_execution_or_publication_grant');
 assert.deepEqual(Object.values(audit.groups).map(g=>g.length),[24,15,6,6,8,6]);
 assert.deepEqual(Object.values(audit.groups).map(g=>g.reduce((n,o)=>n+o.features.length,0)),[48,15,12,12,8,12]);
 const ids=new Set(),slug=s=>s.toLowerCase().replace(/[\u2019']/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 for(const s of Object.values(audit.sourceFiles))assert.equal(hash(read(s.ref).replace(/\r\n/g,'\n').trim()),s.hash);
 for(const [kind,rows] of Object.entries(audit.groups))for(const row of rows){
  const [path,ref]=row.sourceRef.split('#'),lines=read(path).replace(/\r\n/g,'\n').trim().split('\n'),official=['ancestry','community','transformation'].includes(kind);
  const heading=(kind==='occultScar'?'## ':'### ')+row.name,start=lines.indexOf(heading);
  assert.ok(start>=0);
  let end=lines.findIndex((l,i)=>i>start&&/^#{2,3} /.test(l));if(end<0)end=lines.length;
  let section=lines.slice(start,end),expected=[];
  if(official){
   const before=lines.slice(0,start).reverse().find(l=>/^<!-- SRD page /.test(l));let page=Number(before.match(/\d+/)[0]);assert.equal(ref,'page='+page);
   const index=section.findIndex(l=>new RegExp('^#### '+kind.toUpperCase()+' FEATURES?$').test(l));assert.ok(index>=0);
   for(const line of section.slice(0,index)){const m=line.match(/^<!-- SRD page (\d+) -->$/);if(m)page=+m[1];}
   assert.equal(row.featurePage,page);
   const stop=section.findIndex((l,i)=>i>index&&/^#### /.test(l));section=section.slice(index,stop<0?section.length:stop);
   for(const line of section){const marker=line.match(/^<!-- SRD page (\d+) -->$/);if(marker)page=+marker[1];const m=line.match(/^\*\*(.+?):/);if(m)expected.push({id:kind+':'+slug(row.name)+':'+slug(m[1]),name:m[1],page,sourceHash:hash(line.trim())});}
  }else{
   assert.equal(ref,row.name);
   for(const line of section){const m=line.match(/^- \*\*(.+?):\*\*/);if(m)expected.push({id:kind+':'+slug(row.name)+':'+slug(m[1]),name:m[1],sourceHash:hash(line.trim())});}
  }
  assert.equal(row.featureSectionHash,hash(section.join('\n').trim()));assert.deepEqual(row.features,expected);
  for(const e of expected){assert.ok(!ids.has(e.id));ids.add(e.id);}
 }
 assert.equal(ids.size,107);
 assert.deepEqual(audit.context.map(c=>c.heading),['ANCESTRY FEATURES','ELEMENTAL KIN','MIXED ANCESTRY','GRANTING TRANSFORMATIONS']);
 for(const c of audit.context){
  const [path,ref]=c.sourceRef.split('#'),lines=read(path).replace(/\r\n/g,'\n').trim().split('\n'),start=lines.indexOf('### '+c.heading);
  assert.ok(start>=0);let end=lines.findIndex((l,i)=>i>start&&/^#{2,3} /.test(l));if(end<0)end=lines.length;
  assert.equal(hash(lines.slice(start,end).join('\n').trim()),c.sourceHash);
  assert.equal(ref,'page='+Number(lines.slice(0,start).reverse().find(l=>/^<!-- SRD page /.test(l)).match(/\d+/)[0]));
 }
});
test('Reanimated Risk It All is held before entropy; the audit is not a death-move grant',()=>{
 const a=holds.heritageCoverage.existingGuard;
 assert.equal(a.feature,'transformation:reanimated:wont-stay-dead');assert.equal(a.disposition,'held_before_risk_it_all_entropy');
 const data={level:1,resources:{hp:{current:6,max:6},stress:{current:0,max:6},hope:3,hope_max:6},inventory:[]};
 assert.doesNotThrow(()=>assertDeathEligibility({data},'risk_it_all'));
 for(const name of ['Reanimated',"Won't Stay Dead",'Won\u2019t Stay Dead']){
  const snapshot={data:{...data,transformations:[{name,active:true}]}},before=structuredClone(snapshot);
  assert.throws(()=>assertDeathEligibility(snapshot,'risk_it_all'),/supported native mapping/);
  assert.deepEqual(snapshot,before);
 }
 assert.doesNotThrow(()=>assertDeathEligibility({data:{...data,transformations:[{name:'Reanimated',active:false}]}},'risk_it_all'));
});

test('supplemental class options preserve exact source sections and distinct acquisition boundaries',()=>{
 const audit=holds.classSupplementCoverage;
 assert.equal(audit.authority,'audit_only_no_execution_or_publication_grant');assert.equal(audit.version,1);
 const slug=s=>s.toLowerCase().replace(/[\u2019']/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 const source=cls=>{const c=holds.classCoverage.classes.find(c=>c.class===cls),lines=read(c.sourceRef).replace(/\r\n/g,'\n').trim().split('\n'),start=lines.indexOf('### '+c.supplement.heading);assert.equal(hash(lines.slice(start).join('\n').trim()),c.supplement.sourceHash);return {lines,start,path:c.sourceRef,page:c.supplement.page};};
 const check=(ch,entry,i,end)=>{
  assert.ok(i>=ch.start&&end>i);
  let page=ch.page;for(const line of ch.lines.slice(ch.start,i+1)){const m=line.match(/^<!-- SRD page (\d+) -->$/);if(m)page=+m[1];}
  assert.equal(entry.sourceRef,ch.path+'#page='+page);assert.equal(entry.sourceHash,hash(ch.lines.slice(i,end).join('\n').trim()));
 };
 const b=source('Brawler'),d=source('Druid'),r=source('Ranger'),endAt=(ch,i,pattern)=>{const end=ch.lines.findIndex((l,j)=>j>i&&pattern.test(l));return end<0?ch.lines.length:end;};
 const seen=new Set(),remember=id=>{assert.ok(!seen.has(id));seen.add(id);};
 const stances=audit.martialStances.options;assert.equal(stances.length,16);
 assert.deepEqual(stances.map(o=>o.tier),[1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4]);
 let tier=0;const stanceLines=[];
 for(const [i,line] of b.lines.entries()){if(i<b.start)continue;const marker=line.match(/^TIER (\d)$/);if(marker)tier=+marker[1];const m=line.match(/^\*\*(.+?):/);if(m&&tier)stanceLines.push({i,name:m[1],tier});}
 assert.equal(stanceLines.length,stances.length);
 for(const [j,o] of stances.entries()){const s=stanceLines[j];assert.deepEqual([o.name,o.tier],[s.name,s.tier]);assert.equal(o.id,'stance:'+slug(o.name));remember(o.id);check(b,o,s.i,s.i+1);assert.equal(o.disposition,'qualification_outstanding');assert.ok(o.reuseCandidates.length);}
 assert.deepEqual(stances.find(o=>o.name==='Quick').reuseCandidates,['additional_attack_target','alternative_owner_cost']);
 assert.deepEqual(audit.martialStances.sections.map(s=>s.heading),['STANCES','FOCUS','SHIFTING INTO STANCES','DROPPING OUT OF STANCES']);
 for(const s of audit.martialStances.sections){const i=b.lines.indexOf('#### '+s.heading,b.start);check(b,s,i,endAt(b,i,/^#### /));}
 const beasts=audit.beastform.options;assert.equal(beasts.length,24);assert.equal(beasts.filter(o=>o.profile).length,22);
 assert.deepEqual(beasts.map(o=>o.tier),Array.from({length:24},(_,i)=>Math.floor(i/6)+1));
 const headings=d.lines.slice(d.start).filter(l=>l.startsWith('#### ')).map(l=>l.slice(5));assert.deepEqual(beasts.map(o=>o.name),headings);
 let featureCount=0;
 for(const o of beasts){
  const i=d.lines.indexOf('#### '+o.name,d.start),end=endAt(d,i,/^#{3,4} /),lines=d.lines.slice(i,end);
  check(d,o,i,end);remember(o.id);assert.equal(o.id,'beastform:'+slug(o.name));assert.equal(o.disposition,'qualification_outstanding');
  const stats=lines.find(l=>/^_[A-Za-z]+ \+\d+ \| Evasion/.test(l));
  if(o.formKind==='evolved'){assert.equal(stats,undefined);assert.equal(o.profile,null);assert.match(lines.join(' '),/retain all traits and features/);}
  else{
   const p=o.profile;const damage='d'+p.damageDie+(p.damageModifier?'+'+p.damageModifier:'')+' '+(p.damageType==='physical'?'phy':'mag');
   const pair=o.name==='MYTHIC HYBRID'?p.attackTrait+' '+p.range:p.range+' '+p.attackTrait;
   assert.equal(stats,'_'+p.trait+' +'+p.traitBonus+' | Evasion +'+p.evasionBonus+' '+pair+' '+damage+'_');
  }
  const advantage=lines.find(l=>l.startsWith('**Gain advantage on:**'));assert.deepEqual(o.advantages,advantage?advantage.slice('**Gain advantage on:**'.length).trim().split(', '):[]);
  const expected=lines.flatMap((l,j)=>{const f=l.match(/^\*\*(.+?):/);return f&&f[1]!=='Gain advantage on'?[{name:f[1],i:i+j}]:[];});
  assert.deepEqual(o.features.map(f=>f.name),expected.map(f=>f.name));
  for(const [j,f] of o.features.entries()){check(d,f,expected[j].i,expected[j].i+1);assert.equal(f.id,o.id+':'+slug(f.name));remember(f.id);featureCount++;}
 }
 assert.equal(featureCount,45);
 assert.equal(beasts.find(o=>o.name==='MYTHIC HYBRID').profile.range,'Melee');
 assert.equal(beasts.find(o=>o.name==='MYTHIC HYBRID').profile.attackTrait,'Strength');
 const upgrades=audit.rangerCompanion.options,upgradeLines=r.lines.flatMap((l,i)=>{const m=i>=r.start&&l.match(/^- \*\*(.+?):\*\*/);return m?[{i,name:m[1]}]:[];});
 assert.equal(upgrades.length,8);assert.deepEqual(upgrades.map(o=>o.name),upgradeLines.map(o=>o.name));
 for(const [j,o] of upgrades.entries()){remember(o.id);assert.equal(o.id,'companion-upgrade:'+slug(o.name));check(r,o,upgradeLines[j].i,upgradeLines[j].i+1);assert.equal(o.disposition,'qualification_outstanding');}
 assert.deepEqual(audit.rangerCompanion.sections.map(s=>s.heading),['RANGER COMPANION','WORKING WITH YOUR COMPANION','LEVELING UP YOUR COMPANION']);
 for(const s of audit.rangerCompanion.sections){const i=r.lines.indexOf('### '+s.heading,r.start);check(r,s,i,endAt(r,i,/^### /));}
 assert.equal(seen.size,93);
});

test('all transferred obligations retain a source link or explicit shared qualification gate',()=>{
 const audit=holds.transferReconciliation,ledger=load('docs/veilkeeper2/NC_TRANSFER_LEDGER.json'),transfers=new Map(ledger.transfers.map(t=>[t.originalId,t]));
 assert.equal(audit.version,1);assert.equal(audit.authority,'audit_only_no_execution_or_publication_grant');
 assert.equal(audit.ledger.transferCount,223);assert.equal(transfers.size,223);
 assert.match(audit.ledger.commit,/^[0-9a-f]{40}$/);assert.match(audit.ledger.hash,/^[0-9a-f]{64}$/);
 assert.equal(audit.ledger.path,'docs/veilkeeper2/NC_TRANSFER_LEDGER.json');
 const linked=new Set();
 for(const row of Object.values(holds.equipment).filter(Array.isArray).flat()){
  if(!row.originalId||row.disposition==='owner_excluded')continue;
  assert.ok(transfers.has(row.originalId));linked.add(row.originalId);
 }
 for(const row of holds.actorCoverage.transferLinks)for(const entry of row.obligations){assert.ok(transfers.has(entry.originalId));linked.add(entry.originalId);}
 linked.add(holds.classCoverage.advancement.originalId);assert.equal(linked.size,180);
 assert.equal(audit.additionalSourceLinks.length,27);
 const counts={};
 for(const entry of audit.additionalSourceLinks){
  keys(entry,'originalId sourceId kind');assert.ok(!linked.has(entry.originalId));
  const transfer=transfers.get(entry.originalId);assert.ok(transfer);
  const def=data.equipment.definitions[entry.sourceId],held=holds.equipment.entries.find(e=>e.id===entry.sourceId);
  assert.equal(Boolean(def),entry.kind==='candidate_descriptor');
  if(held){assert.equal(entry.kind,'candidate_descriptor');assert.equal(def.category,'armor');assert.deepEqual(def.descriptors.map(d=>d.kind),['armor_profile']);}
  const row=def??held;assert.ok(row);const category=row.category==='armor'?'Armor':'Consumable';
  assert.equal(transfer.requirement,row.name+' ('+category+')');
  verifySource(row,inventoryExchangeCatalog(row.name));
  linked.add(entry.originalId);counts[entry.kind]=(counts[entry.kind]??0)+1;
 }
 assert.deepEqual(counts,{candidate_descriptor:27});
 assert.equal(linked.size,207);
 assert.equal(audit.sharedQualificationIds.length,16);
 for(const id of audit.sharedQualificationIds){assert.ok(transfers.has(id)&&!linked.has(id));linked.add(id);}
 assert.deepEqual([...linked].sort(),[...transfers.keys()].sort());
 assert.match(holds.equipment.pendingQualification.find(r=>r.name==="Night Hag's Dust").missing,/using PC's next long rest/);
 assert.match(holds.equipment.pendingQualification.find(r=>r.name==='Tears of the Undying Hero').missing,/would mark their last HP/);
});

// NC1 ledger catalog map: every P0-02-M.02.xx / M.04.xxx row -> catalog ID, exact source, classification, existing family.
const ledgerMap=load('docs/veilkeeper2/NC01_LEDGER_CATALOG_MAP.json');
const runtimeText=(()=>{const out=[];const walk=dir=>{for(const e of readdirSync(new URL('../../../'+dir,import.meta.url),{withFileTypes:true})){
 const p=dir+'/'+e.name;if(e.isDirectory())walk(p);else if(p.endsWith('.js'))out.push(read(p));}};walk('bot/src');return out.join('\n');})();
// Contract: descriptor kind -> existing native family that projects it today (proven by the equivalence tests above).
const kindFamilies={armor_profile:['armor_profile'],throw_profile:['weapon_throw'],weapon_group_attack:['weapon_attack','targeting'],
 weapon_paid_defense:['armor_profile'],weapon_static_modifier:['weapon_static'],weapon_conditional_rider:['weapon_attack'],
 weapon_paid_modifier:['weapon_attack','resource_plan'],consumable_contextual_use:['narrative_equipment'],consumable_weapon_coating:['consumable_effects'],
 rest_consumable:['rest_recipes'],loot_rest_recipe:['rest_recipes'],loot_limited_advantage:['owned_item_effects'],
 loot_selectable_bonus:['owned_item_effects'],equipment_attachment:['equipment_attachment'],fiction_permission:['narrative_equipment']};
const familiesForKind=(kind,feature)=>kind==='additional_attack_target'?[feature==='Quick'?'weapon_quick':'weapon_throw']:kindFamilies[kind];
const holdRecords=()=>Object.values(holds.equipment).filter(Array.isArray).flat();
const sourceLabel=ref=>{const loc=ref.split('#')[1];return loc.startsWith('page=')?'SRD 2.0 p.'+loc.slice(5):'Modern Equipment House Rules §'+loc;};

function validateMapRow(row,transfer){
 keys(row,'originalId requirement ledgerOwner status classification catalog descriptorKinds runtimeReadsDescriptor families nc2 hold');
 assert.ok(transfer,row.originalId);
 assert.deepEqual([row.requirement,row.ledgerOwner],[transfer.requirement,transfer.owner]);
 oneOf(row.status,['descriptor','partial','hold','shared_gate']);
 for(const f of row.families)assert.ok(ledgerMap.families[f],f);
 assert.equal(new Set(row.families).size,row.families.length);
 if(row.status==='shared_gate'){
  assert.ok(holds.transferReconciliation.sharedQualificationIds.includes(row.originalId));
  assert.deepEqual([row.classification,row.catalog,row.descriptorKinds,row.families,row.nc2,row.runtimeReadsDescriptor],[null,[],[],[],null,false]);
  return;
 }
 assert.match(row.classification,/^[GDFEHX](\/[GDFEHX])*$/);
 assert.ok(row.catalog.length>0);
 const weapons=row.originalId.startsWith('P0-02-M.02.')?inventory.filter(r=>r.category==='weapon'&&r.features?.includes(row.requirement)):null;
 if(weapons)assert.deepEqual(row.catalog.map(c=>c.id),weapons.map(r=>idFor(r.name,r.category)));
 const kinds=new Set();
 for(const entry of row.catalog){
  keys(entry,'id source ref hash');
  const def=data.equipment.definitions[entry.id],record=def??holdRecords().find(h=>h.id===entry.id);
  assert.ok(record,entry.id);
  const catalogRow=inventoryExchangeCatalog(record.name);
  assert.equal(entry.id,idFor(catalogRow.name,catalogRow.category));
  verifySource(record,catalogRow);
  assert.deepEqual([entry.ref,entry.hash,entry.source],[record.source.ref,record.source.hash,sourceLabel(record.source.ref)]);
  if(!weapons)assert.ok(transfer.requirement.startsWith(catalogRow.name+' ('),entry.id);
  for(const spec of def?.descriptors??[])if(!weapons||spec.feature===row.requirement)kinds.add(spec.feature&&weapons?spec.kind+'|'+spec.feature:spec.kind);
 }
 assert.deepEqual([...kinds].sort(),[...row.descriptorKinds].sort());
 const partialLoot=holds.equipment.lootDispositions.find(p=>p.originalId===row.originalId&&p.classification==='F/H');
 const partialArmor=holds.equipment.entries.find(p=>row.catalog.some(c=>c.id===p.id));
 const pending=holds.equipment.pendingQualification.some(p=>p.originalId===row.originalId)||!!partialLoot||!!partialArmor;
 if(partialArmor){assert.equal(row.classification,'D/H');assert.equal(row.nc2,partialArmor.missing);assert.deepEqual(row.descriptorKinds,['armor_profile']);}
 if(partialLoot){assert.equal(row.classification,'F/H');assert.ok(row.nc2&&partialLoot.missing.endsWith(row.nc2));}
 assert.equal(row.status,!kinds.size?'hold':pending?'partial':'descriptor');
 assert.equal(row.runtimeReadsDescriptor,kinds.size>0&&[...kinds].every(k=>runtimeText.includes("'"+k.split('|')[0]+"'")));
 const projected=[...kinds].flatMap(k=>familiesForKind(...k.split('|')));
 if(row.status==='descriptor')assert.deepEqual([...row.families].sort(),[...new Set(projected)].sort());
 else{
  for(const f of projected)assert.ok(row.families.includes(f),f);
  assert.ok(row.hold,row.originalId);
  // A hold names either the existing families that would execute it or the concrete missing mechanic.
  assert.ok(row.families.length>0||row.nc2,row.originalId);
  assert.ok(row.nc2===null||typeof row.nc2==='string'&&row.nc2.length>20);
 }
}

test('ledger catalog map covers every M.02/M.04 transfer with exact source, classification and existing family',()=>{
 const ledger=load('docs/veilkeeper2/NC_TRANSFER_LEDGER.json');
 const transfers=new Map(ledger.transfers.filter(t=>/^P0-02-M\.0[24]\./.test(t.originalId)).map(t=>[t.originalId,t]));
 keys(ledgerMap,'version authority description ledger families rows');
 assert.deepEqual([ledgerMap.version,ledgerMap.authority],[1,'audit_only_no_execution_or_publication_grant']);
 assert.equal(transfers.size,211);assert.equal(ledgerMap.ledger.rowCount,211);
 assert.deepEqual(ledgerMap.rows.map(r=>r.originalId),[...transfers.keys()]);
 for(const [name,family] of Object.entries(ledgerMap.families)){
  keys(family,'modules scope');assert.ok(family.modules.length&&family.scope,name);
  for(const m of family.modules)assert.ok(read(m).length>0,m);
 }
 for(const row of ledgerMap.rows)validateMapRow(row,transfers.get(row.originalId));
 const count=status=>ledgerMap.rows.filter(r=>r.status===status).length;
 assert.deepEqual([count('descriptor'),count('partial'),count('hold'),count('shared_gate')],[71,18,113,9]);
 assert.equal(ledgerMap.rows.filter(r=>r.status==='hold'&&!r.families.length).length,2);
 assert.deepEqual(ledgerMap.rows.filter(r=>r.runtimeReadsDescriptor&&r.descriptorKinds[0]!=='fiction_permission').map(r=>r.originalId),['P0-02-M.02.59','P0-02-M.02.66']);
 assert.equal(ledgerMap.rows.filter(r=>r.runtimeReadsDescriptor).length,39);
 const partialLoot=ledgerMap.rows.filter(r=>r.status==='partial'&&r.descriptorKinds.includes('fiction_permission'));
 assert.deepEqual(partialLoot.map(r=>r.originalId),['106','107','140','164','179','183'].map(v=>'P0-02-M.04.'+v));
 for(const r of partialLoot){assert.equal(r.classification,'F/H');assert.equal(r.runtimeReadsDescriptor,true);assert.equal(transfers.get(r.originalId).disposition,'Transferred; qualification outstanding');}
});

test('ledger catalog map rejects forged source, identity, classification, family and descriptor claims for every row',()=>{
 const ledger=load('docs/veilkeeper2/NC_TRANSFER_LEDGER.json');
 const transfers=new Map(ledger.transfers.map(t=>[t.originalId,t]));
 const clone=value=>JSON.parse(JSON.stringify(value));
 let checked=0;
 for(const row of ledgerMap.rows.filter(r=>r.status!=='shared_gate')){
  const forged=[
   r=>{r.catalog[0].hash='0'.repeat(64);},
   r=>{r.catalog[0].ref=r.catalog[0].ref.replace(/#.*/,m=>m.startsWith('#page=')?'#page='+(Number(m.slice(6))+1):m==='#Armor'?'#Consumables':'#Armor');},
   r=>{r.catalog[0].id=r.catalog[0].id+'-alias';},
   r=>{r.catalog[0].source='SRD 2.0 p.1';},
   r=>{r.classification='Z';},
   r=>{r.families=[...r.families,'scripted_executor'];},
   r=>{r.descriptorKinds=[...r.descriptorKinds,'unprinted_effect'];},
   r=>{r.status=r.status==='hold'?'descriptor':'hold';},
   r=>{r.runtimeReadsDescriptor=!r.runtimeReadsDescriptor;},
   r=>{r.requirement=r.requirement+' (renamed)';},
   r=>{r.catalog=r.catalog.slice(1);}
  ];
  if(row.status==='hold')forged.push(r=>{r.families=[];r.nc2=null;});
  else forged.push(r=>{r.families=r.families.slice(1);});
  for(const mutate of forged){
   const copy=clone(row);mutate(copy);
   assert.throws(()=>validateMapRow(copy,transfers.get(copy.originalId)),undefined,row.originalId+' '+mutate);
   checked++;
  }
 }
 assert.equal(checked,202*12);
});

test('SRD loot fiction permission is admitted from its catalog descriptor, not a name list',()=>{
 const defs=Object.entries(data.equipment.definitions).filter(([,d])=>d.category==='item'&&d.descriptors.length===1&&d.descriptors[0].kind==='fiction_permission'&&d.source.ref.startsWith('content/SRD/'));
 assert.equal(defs.length,37);
 for(const [id,def] of defs){
  const row=inventoryExchangeCatalog(def.name),text=def.descriptors[0].text;
  assert.deepEqual(narrativeEquipmentProfile(def.name),{category:'item',consume:false,page:row.page,effect:text});
  const item={...row,id:'owned:'+id,quantity:1},inventory=[item];
  const plan=planNarrativeEquipmentUse(inventory,item.id,'I use the '+def.name+' here.');
  assert.equal(plan.inventoryAfter,inventory);assert.equal(plan.fieldUse.effect,text);assert.equal(plan.fieldUse.consume,false);
  assert.throws(()=>planNarrativeEquipmentUse([{...item,storage:'stowed'}],item.id,'I use the '+def.name+'.'));
  assert.throws(()=>planNarrativeEquipmentUse([item,item],item.id,'I use the '+def.name+'.'));
  for(const forged of [{...row,page:row.page+1},{...row,name:row.name+' Replica'},{...row,category:'consumable'}])assert.equal(equipmentFictionPermission(forged),null);
 }
 // Mixed-mechanic or held loot is never admitted as a bare fictional permission.
 for(const name of ['Honing Relic','Charging Quiver','Gem of Might','Minor Health Potion Recipe'])assert.equal(equipmentFictionPermission(inventoryExchangeCatalog(name)),null,name);
 assert.equal(narrativeEquipmentProfile('Charging Quiver'),null);
});
