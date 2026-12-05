import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from '../../src/v2/rules/inventory-catalog.js';
import {hasQuick} from '../../src/v2/rules/srd-quick-weapon-profiles.js';
import {alternateWeaponProfile} from '../../src/v2/rules/srd-alternate-weapon-profiles.js';
import {sourcedThrowProfile} from '../../src/v2/rules/srd-throw-profiles.js';
import {armorProfile} from '../../src/v2/rules/srd-armor-profiles.js';
import {planConsumable} from '../../src/v2/rules/srd-consumable-effects.js';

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
 case 'fiction_permission':
  keys(spec,'kind text');
  assert.ok(spec.text&&printed.endsWith(spec.text));break;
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
 assert.equal(entries.length,155);
 assert.equal(entries.reduce((sum,[,def])=>sum+def.descriptors.length,0),166);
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
  assert.ok(def.missing&&!data.equipment.definitions[def.id]);
  const row=inventoryExchangeCatalog(def.name);
  verifySource(def,row);
  assert.equal(armorProfile(row),null);
 }
 assert.equal(inventory.filter(row=>row.category==='armor').length,71+holds.equipment.entries.length);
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
    assert.deepEqual(armorProfile(row),{tier:row.tier,...spec});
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

test('test-only printed Quick fixture needs only a definition in the candidate lookup',()=>{
 const id='equipment:weapon:light-frame-wheelchair';
 const row={name:'Light-Frame Wheelchair',category:'weapon',tier:1,hands:1,weapon_slot:'primary',
  trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',page:70,features:['Quick']};
 const printed=read('content/SRD/21-combat-wheelchair.md').split(/\r?\n/)
  .find(line=>line.startsWith('|**Light-Frame**<br>**Wheelchair**|1|'));
 const spec={kind:'additional_attack_target',feature:'Quick',cost:{resource:'stress',amount:1},maximumExtraTargets:1,range:'weapon'};
 const def={name:row.name,category:row.category,itemHash:hash(row),source:{edition:'Daggerheart SRD 2.0 (2026-08-25)',
  ref:'content/SRD/21-combat-wheelchair.md#page=70',hash:hash(printed)},descriptors:[spec]};
 const rows=new Map([[id,row]]),defs={[id]:def},item={...row,id:'owned-fixture',equipped:true};
 const resolve=(entries=defs,items=[item],itemId=item.id)=>candidateQuick(rows,entries,id,{itemId,inventory:items});
 assert.equal(inventoryExchangeCatalog(row.name),null);
 assert.equal(hasQuick(weaponProjection(row)),false);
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
