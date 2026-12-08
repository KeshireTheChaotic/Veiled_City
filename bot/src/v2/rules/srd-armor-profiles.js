// Rule reference (native audit):
// SRD 2.0 p. 50: thresholds/Evasion
// pp. 72-74: Armor tables and reducing incoming damage.
// Daggerheart SRD 2.0, Armor tables. Each entry is [major, severe, score].
// Source-qualified Armor profiles. Each supported effect uses its own shared controller.
import {createHash} from 'node:crypto';
import {passiveSpellcastTraitSource} from './feature-roll-source.js';
import {equipmentAttachment} from './equipment-attachment.js';
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from './inventory-catalog.js';
import {weaponStaticAttributes} from './weapon-static-attributes.js';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const sameThresholds=(a,b)=>a?.major===b?.major&&a?.severe===b?.severe;
const tiers=['','Improved ','Advanced ','Legendary '];
// SRD 2.0 p. 72: Mnemonic waives one Recall Cost per scene.
const enchantersRobes=Object.freeze({tier:2,major:9,severe:20,score:4,evasion:0,recallWaiver:1});
const profiles=new Map([
 // SRD 2.0 p. 73: Stellar is an elected pre-roll cost, not passive advantage.
 ['Astral Raiment',Object.freeze({tier:3,major:11,severe:27,score:5,evasion:0,paidSpellcastOdds:true})],
 // SRD 2.0 p. 74: Accursed rolls once after actual attack HP marks.
 ['Circle-Forged Dreadplate',Object.freeze({tier:4,major:14,severe:38,score:6,evasion:0,hpMarkStress:true})],
 // SRD 2.0 p. 74: Burning is an adversary attack trigger, even on a miss.
 ['Emberwoven Armor',Object.freeze({tier:4,major:13,severe:36,score:6,evasion:0,attackStress:1})],
 // SRD 2.0 pp. 73-74: voluntary Armor costs modify the incoming attack roll,
 // not damage severity. Both use the same private pre-attack defense option.
 ['Runetan Floating Armor',Object.freeze({tier:2,major:9,severe:20,score:4,evasion:0,attackDefense:'attack_disadvantage'})],
 ['Dunamis Silkchain',Object.freeze({tier:4,major:13,severe:36,score:7,evasion:0,attackDefense:'evasion_die'})],
 // SRD pp. 53,74: Blessed adds Hope spent to the Risk It All Hope Die.
 ['Hallowed Heroplate',Object.freeze({tier:4,major:13,severe:35,score:7,evasion:0,riskHopeSpend:true})],
 // SRD 2.0 pp. 51,72: Wall-Crawling retains ordinary movement rules; +1 Evasion.
 ['Spidersilk Tunic',Object.freeze({tier:2,major:9,severe:20,score:4,evasion:1,wallWalking:true})],
 // SRD pp. 51-52,73: Quick-Striding increases bundled travel to Far and prevents Restrained.
 ['Wyrdwood Splint Armor',Object.freeze({tier:2,major:10,severe:21,score:5,evasion:0,actionMoveRange:'Far',conditionImmunity:'Restrained'})],
 // SRD 2.0 p. 74: Attuned reduces loadout capacity by one and adds tier to thresholds.
 ['Rune-Forged Exosuit',Object.freeze({tier:4,major:12,severe:39,score:7,evasion:0,loadoutReduction:1,thresholdTierBonus:true})],
 // SRD 2.0 p. 73: Warded, Physical, Magic. Typed static defenses.
 ['Elundrian Chain Armor',Object.freeze({tier:2,major:9,severe:21,score:4,evasion:0,wardedType:'magic'})],
 // SRD 2.0 p. 73: Self-Healing, one Armor Slot cleared when taking a rest.
 ['Trollhide Cuirass',Object.freeze({tier:2,major:11,severe:23,score:5,evasion:0,restRecovery:1})],
 // SRD 2.0 p. 73 Resilient; Veiled City MODERN_EQUIPMENT.md Armor: Last-Light.
 // Both use the same last-slot conditional waiver in incoming damage settlement.
 ['Harrowbone Armor',Object.freeze({tier:2,major:9,severe:21,score:4,evasion:0,lastSlotWaiver:true})],
 ['Lantern Response Armor',Object.freeze({tier:3,major:13,severe:32,score:5,evasion:0,lastSlotWaiver:true})],
 // SRD 2.0 p. 73: Reinforced, +2 to both thresholds while the last Armor Slot is marked.
 ['Irontree Breastplate Armor',Object.freeze({tier:2,major:9,severe:20,score:4,evasion:0,fullArmorThresholdBonus:2})],
 ["Enchanter's Robes",enchantersRobes],
 ['Enchanter’s Robes',enchantersRobes],
 // SRD 2.0 p. 74 and Veiled City MODERN_EQUIPMENT.md (Armor): Channeling.
 ['Channeling Armor',Object.freeze({tier:4,major:13,severe:36,score:5,evasion:0,spellcastBonus:1})],
 ['Sigil-Lined Vest',Object.freeze({tier:2,major:9,severe:21,score:4,evasion:0,spellcastBonus:1})],
 // SRD 2.0 p. 73 and Veiled City MODERN_EQUIPMENT.md (Armor): Quiet.
 ['Tyris Soft Armor',Object.freeze({tier:2,major:8,severe:18,score:5,evasion:0,silentMovementBonus:2})],
 ['Veilweave Coat',Object.freeze({tier:2,major:8,severe:18,score:4,evasion:0,silentMovementBonus:2})],
 // SRD p. 73: Painful marks one Stress for each Armor Slot actually marked.
 // SRD p. 73: Absorbing clears a marked Armor Slot once per scene on magic damage.
 ['Stormthread Habit',Object.freeze({tier:2,major:9,severe:20,score:4,evasion:0,absorbing:true})],
 // SRD p. 74: Divine grants one Hope on each actual Armor Slot mark.
 ['Godbound Laminar',Object.freeze({tier:4,major:13,severe:36,score:6,evasion:0,armorMarkHope:true})],
 // SRD p. 73: Bloodthirsty clears one HP on a critical Melee weapon attack.
 // SRD p. 73: Sharp adds a d4 to successful attacks against Melee targets.
 // SRD pp. 72-73: Magnificent adds the current Presence to Armor Score.
 ["Granminster's Finery",Object.freeze({tier:3,major:11,severe:27,score:2,evasion:0,scoreTrait:'Presence'})],
 ['Spiked Plate Armor',Object.freeze({tier:3,major:10,severe:25,score:5,evasion:0,meleeDamageDie:4})],
 ['Bloodstone Plate Armor',Object.freeze({tier:3,major:13,severe:35,score:6,evasion:0,criticalMeleeHpRecovery:1})],
 ['Runes of Fortification',Object.freeze({tier:3,major:17,severe:43,score:6,evasion:0,armorMarkStress:true})],
 ['Bladefare Armor',Object.freeze({tier:3,major:16,severe:39,score:6,evasion:0,armorAllowedType:'physical'})],
 ["Monett's Cloak",Object.freeze({tier:3,major:16,severe:39,score:6,evasion:0,armorAllowedType:'magic'})],
 // SRD 2.0 p. 74 and Veiled City MODERN_EQUIPMENT.md: Fortified.
 ['Full Fortified Armor',Object.freeze({tier:4,major:15,severe:40,score:4,evasion:0,armorReduction:2})],
 ['Covenant Mantle',Object.freeze({tier:4,major:14,severe:39,score:6,evasion:0,armorReduction:2})],
 // SRD pp. 72-74: Lined, mark a Stress to negate Minor damage.
 // SRD pp. 72-74: Enchanted adds the verified Spellcast trait to both thresholds.
 ...armorFamily('Mage Robes',0,[[4,10,2],[6,15,3],[8,22,4],[10,31,5]],null,{thresholdSpellcastBonus:true}),
 ...armorFamily('Brigandine Armor',0,[[6,12,3],[9,19,4],[11,26,5],[13,35,6]],null,{minorStressNegation:true}),
 ...armorFamily('Leather Armor',0,[[6,13,3],[9,20,4],[11,27,5],[13,36,6]]),
 ...armorFamily('Gambeson Armor',1,[[5,11,3],[7,16,4],[9,23,5],[11,32,6]]),
 ...armorFamily('Chainmail Armor',-1,[[7,15,4],[11,24,5],[13,31,6],[15,40,7]]),
 // SRD 2.0 pp. 72-74: Cumbersome (Scale Mail), Very Heavy (Full Plate).
 ...armorFamily('Scale Mail Armor',0,[[7,14,3],[11,23,4],[13,30,5],[15,39,6]],{Finesse:-1}),
 ...armorFamily('Full Plate Armor',-2,[[8,17,4],[13,28,5],[15,35,6],[17,44,7]],{Agility:-1}),
 // SRD pp. 72-74, Bulky: -1 Evasion; mark Stress when taking Severe damage.
 ...armorFamily('Banded Armor',-1,[[8,16,4],[13,27,5],[15,34,6],[17,43,7]],null,{severeStress:true}),
 // SRD 2.0 p. 73: Gilded and Vigilant; p. 74: Difficult.
 ["Bellamoi Fine Armor",Object.freeze({tier:3,major:11,severe:27,score:5,evasion:0,traits:Object.freeze({Presence:1})})],
 ["Skywarden's Lamellar",Object.freeze({tier:3,major:11,severe:27,score:5,evasion:2})],
 ["Savior Chainmail",Object.freeze({tier:4,major:18,severe:48,score:8,evasion:-1,traits:Object.freeze({Agility:-1,Strength:-1,Finesse:-1,Instinct:-1,Presence:-1,Knowledge:-1})})],
 // Veiled City House Rules: content/PLAYER/MODERN_EQUIPMENT.md, Armor table.
 // Consensus Harness (Very Heavy): -2 Evasion, -1 Agility.
 ['Consensus Harness',Object.freeze({tier:4,major:16,severe:43,score:7,evasion:-2,traits:Object.freeze({Agility:-1})})],
 // SRD 2.0 pp. 72-74 and MODERN_EQUIPMENT.md Armor table: printed base
 // thresholds and score. Each feature is an optional owner choice, a
 // contextual bonus or fiction with no mandatory penalty, so it is held
 // (heldFeature) and nothing executes it; the base Armor is still usable.
 ...[
  ['Warded Coat',1,5,12,3,'Insulated'],['Ghostglass Coat',3,11,29,5,'Phase-Lined'],
  ["Hawkguard's Mantle",2,9,20,4,'Gliding'],['Rosewild Armor',2,11,23,5,'Hopeful'],['Gilded Sunplate',2,12,26,5,'Resplendent'],
  ['Cloverweave Cloak',3,11,27,5,'Fortune-Favored'],['Dragonscale Armor',3,11,27,5,'Impenetrable'],['Deep-Forged Coral Armor',3,13,35,6,'Aquatic'],
  ['Darkweave Shroud',4,13,36,5,'Ghostwalker'],['Veritas Opal Armor',4,13,36,6,'Truthseeking'],['Resonant Harness',4,15,40,7,'Vitreous']
 ].map(([name,tier,major,severe,score,heldFeature])=>[name,Object.freeze({tier,major,severe,score,evasion:0,heldFeature})]),
 // Only profiles whose entire feature is a static Evasion adjustment (or none).
 ...[
  ['Reinforced Streetwear',1,5,11,3,1],
  ['Concealable Vest',1,6,13,3,0],
  ['Tactical Vest',1,7,15,4,-1],
  ['Professional Body Armor',2,9,20,4,0],
  ['Riot Armor',2,11,24,5,-1],
  ['Court Aegis Suit',3,15,36,6,-1]
 ].map(([name,tier,major,severe,score,evasion])=>[name,Object.freeze({tier,major,severe,score,evasion})])
]);

function armorFamily(name,evasion,values,traits=null,effects={}){
 return values.map(([major,severe,score],index)=>[
  tiers[index]+name,Object.freeze({major,severe,score,evasion,tier:index+1,...effects,...(traits?{traits:Object.freeze({...traits})}:{})})
 ]);
}

export function armorProfile(item){
 let profile=profiles.get(item?.name);
 // Explicit provenance corroborates the canonical catalog; native loot keeps
 // page/House source on its receipt, so omission on the owned row is valid.
 if(profile){
  const printed=inventoryExchangeCatalog(item.name);
  if(printed?.category!=='armor'||printed.tier!==profile.tier||['page','house'].some(k=>Object.hasOwn(item,k)&&(!Object.hasOwn(printed,k)||item[k]!==printed[k])))return null;
 }
 // SRD p. 75: Valorstone grants the existing Resilient feature to featureless Armor.
 if(item?.attachment){const attachment=equipmentAttachment(item);if(attachment.target!=='armor'||!profile)throw Error('Exact attached Armor required');profile={...profile,lastSlotWaiver:true};}
 return profile&&item.category==='armor'&&item.tier===profile.tier&&item.active!==true&&
  !item.resistance_types?.length&&!item.immunity_types?.length&&
  (item.armor_severity_reduction===undefined||item.armor_severity_reduction===(profile.armorReduction??1))?profile:null;
}

// SRD pp. 73-74: exact equipped profile determines the typed static defense;
// no model-selected resistance, damage reduction or resource cost.
export function nativeStaticArmorDefense(data,damageType){
 if(!['physical','magic'].includes(damageType))throw Error('Exact damage type required');
 const items=Array.isArray(data?.inventory)?data.inventory:[];
 const equipped=items.filter(v=>v?.category==='armor'&&v.equipped===true);
 const candidates=items.filter(v=>{const p=v?.attachment&&v.category==='armor'?armorProfile(v):profiles.get(v?.name);return v?.equipped===true&&(p?.armorReduction===2||p?.wardedType||p?.armorAllowedType||p?.lastSlotWaiver||p?.minorStressNegation||p?.severeStress||p?.armorMarkStress||p?.armorMarkHope||p?.absorbing&&damageType==='magic');});
 if(!candidates.length)return null;
 const item=candidates[0],profile=armorProfile(item);
 if(candidates.length!==1||equipped.length!==1||equipped[0]!==item||!profile||typeof item.id!=='string'||!item.id||items.filter(v=>v?.id===item.id).length!==1||!Number.isSafeInteger(data.level)||data.level<({1:1,2:2,3:5,4:8}[profile.tier])||data.level>10)throw Error('Exact equipped static Armor required');
 const stats=armorStats(profile,data.level,data);
 // SRD pp. 83-84: canonical temporary threshold bonuses do not invalidate
 // the exact equipped Armor profile. Incoming damage uses the full totals.
 const temporary=data.nativeEquipmentThresholdBonus??0;
 if(!Number.isSafeInteger(temporary)||temporary<0||data.thresholds?.major!==stats.thresholds.major+temporary||data.thresholds?.severe!==stats.thresholds.severe+temporary||data.resources?.armor?.max!==stats.slots)throw Error('Static Armor baseline requires reconciliation');
 const ordinary={...data,inventory:items.map(v=>v===item?{...v,armor_severity_reduction:1}:v)};
 const armorAllowed=!profile.armorAllowedType||profile.armorAllowedType===damageType;
 const reduction=profile.wardedType===damageType?stats.slots:0;
 const source=profile.armorReduction===2?'fortified':profile.wardedType?'warded':profile.lastSlotWaiver?'last-slot':profile.minorStressNegation?'minor-stress':profile.severeStress?'severe-stress':profile.armorMarkStress?'armor-mark-stress':profile.armorMarkHope?'armor-mark-hope':profile.absorbing?'absorbing':'typed';
 return {ordinary,defenses:{sourceRef:'armor:'+source+':'+hash(item),resistance:'none',armorReduction:profile.armorReduction??1,armorAllowed,...(reduction?{flatReduction:reduction}:{})}};
}
// Compatibility for existing internal callers/tests of the Fortified source reader.
export function nativeFortifiedArmor(data){
 if(!Array.isArray(data?.inventory)||!data.inventory.some(v=>v?.equipped===true&&profiles.get(v.name)?.armorReduction===2))return null;
 return nativeStaticArmorDefense(data,'physical');
}

// SRD pp. 48,54,72-74: source-derived threshold formula, using the
// current verified trait (including qualifying temporary changes).
export function armorSpellcastSource(data){
 const source=passiveSpellcastTraitSource(data);
 if(!source)return {source:null,value:0};
 const keys=Object.keys(data?.traits??{}).filter(k=>k.toLowerCase()===source.trait.toLowerCase());
 if(keys.length!==1||!Number.isSafeInteger(data.traits[keys[0]]))throw Error('Exact Spellcast trait required for Enchanted Armor');
 return {source,value:data.traits[keys[0]]};
}
// SRD p. 72: the active Armor's printed base (zero while unarmored).
const activeArmor=items=>(Array.isArray(items)?items:[]).filter(v=>v?.category==='armor'&&v.equipped===true);
export function dynamicArmorProfile(inventory){
 const items=activeArmor(inventory),item=items.find(v=>profiles.get(v.name)?.scoreTrait);
 if(!item)return null;
 const p=armorProfile(item);if(items.length!==1||!p||typeof item.id!=='string'||inventory.filter(v=>v?.id===item.id).length!==1)throw Error('Exact trait-derived Armor required');
 return p;
}
function armorTraitValue(data,trait){const keys=Object.keys(data?.traits??{}).filter(k=>k.toLowerCase()===trait.toLowerCase());if(keys.length!==1||!Number.isSafeInteger(data.traits[keys[0]]))throw Error('Exact Armor Score trait required');return data.traits[keys[0]];}
function baseArmorScore(profile,data){return Math.max(0,(profile?.score??0)+(profile?.scoreTrait?armorTraitValue(data,profile.scoreTrait):0));}
export function equippedBaseArmorScore(inventory,data){
 const items=(inventory??[]).filter(v=>v?.category==='armor'&&v.equipped===true);
 if(!items.length)return 0;
 const profile=items.length===1&&armorProfile(items[0]);if(!profile)throw Error('Exact base Armor Score required');
 return baseArmorScore(profile,data);
}
export function armorStats(profile,level,data){
 const bonus=(profile?.thresholdTierBonus?tierForLevel(level):0)+(profile?.thresholdSpellcastBonus?armorSpellcastSource(data).value:0),weapon=weaponStaticAttributes(data?.inventory,level);
 return {thresholds:{major:(profile?profile.major+level+bonus:level)+weapon.major,severe:(profile?profile.severe+level+bonus:2*level)+weapon.severe},slots:Math.min(12,baseArmorScore(profile,data)+weapon.armor)};
}

// SRD p. 72: added slots exist only while the effect applies. Reuse the
// same capacity/marked-slot convention as equipped Protective weapons.
// Input is the current canonical snapshot, not a model-provided stat.
export function dynamicArmorSlotChange(data,before,inventory=data.inventory,deltas=[],level=data.level){
 const old=dynamicArmorProfile(data.inventory),next=dynamicArmorProfile(inventory);
 if(!old&&!next)return before;
 const from=armorProfile(activeArmor(data.inventory)[0]),to=armorProfile(activeArmor(inventory)[0]);
 if(armorStats(from,data.level,data).slots!==before.max||!Number.isSafeInteger(before.current)||before.current<0||before.current>before.max)throw Error('Trait-derived Armor Score requires reconciliation');
 const projected={...data,inventory,level,traits:{...data.traits}};
 if(next){const trait=next.scoreTrait,key=Object.keys(projected.traits).find(k=>k.toLowerCase()===trait.toLowerCase());
  const oldWeapon=weaponStaticAttributes(data.inventory,data.level),newWeapon=weaponStaticAttributes(inventory,level);
  projected.traits[key]=armorTraitValue(data,trait)-(from?.traits?.[trait]??0)+(to?.traits?.[trait]??0)-(oldWeapon.traits[trait]??0)+(newWeapon.traits[trait]??0)+deltas.filter(v=>v.attribute.toLowerCase()===trait.toLowerCase()).reduce((sum,v)=>sum+v.amount,0);
 }
 const max=armorStats(to,level,projected).slots;
 return max===before.max?before:{current:Math.min(before.current,max),max};
}
export function verifyDynamicArmorScore(data){const p=dynamicArmorProfile(data.inventory);if(p&&(p.tier>tierForLevel(data.level)||armorStats(p,data.level,data).slots!==data.resources?.armor?.max))throw Error('Trait-derived Armor Score requires reconciliation');}

function equippedArmorEffect(data,slots,effect){
 const inventory=Array.isArray(data?.inventory)?data.inventory:[];
 const equipped=inventory.filter(item=>item?.category==='armor'&&item.equipped===true);
 const item=equipped.find(item=>profiles.get(item.name)?.[effect]);
 if(!item)return null;
 const profile=armorProfile(item),level=data.level;
 if(equipped.length!==1||!profile||!Number.isSafeInteger(level)||level<1||level>10||
  profile.tier>tierForLevel(level)||typeof item.id!=='string'||!item.id||
  inventory.filter(other=>other?.id===item.id).length!==1)throw Error('Exact equipped Armor effect required');
 const stats=armorStats(profile,level,data);
 const temporary=data.nativeEquipmentThresholdBonus??0;
 if(!Number.isSafeInteger(temporary)||temporary<0||stats.slots!==slots?.max||data.thresholds?.major!==stats.thresholds.major+temporary||
  data.thresholds?.severe!==stats.thresholds.severe+temporary)throw Error('Equipped Armor effect baseline requires reconciliation');
 return {itemId:item.id,itemHash:hash(item),amount:profile[effect]};
}

// SRD 2.0 pp. 52, 73: independent of either owner-selected downtime move.
// SRD p. 73: a critical Melee weapon attack qualifies through the ordinary attack plan.
// SRD p. 73: range-qualified extra damage dice use the ordinary attack damage claim.
export const armorMeleeDamageDie=data=>equippedArmorEffect(data,data.resources?.armor,'meleeDamageDie');
export const armorCriticalMeleeRecovery=data=>equippedArmorEffect(data,data.resources?.armor,'criticalMeleeHpRecovery');

export const armorRestRecovery=(data,slots)=>equippedArmorEffect(data,slots,'restRecovery');

// SRD 2.0 pp. 48, 74 and Veiled City MODERN_EQUIPMENT.md (Armor): apply
// Channeling only through the closed Spellcast modifier reader.
export const armorSpellcastBonus=data=>equippedArmorEffect(data,data.resources?.armor,'spellcastBonus');
// SRD pp. 48,53,73: source-qualified voluntary roll modifier.
export function armorPaidSpellcastOdds(data){
 const proof=equippedArmorEffect(data,data?.resources?.armor,'paidSpellcastOdds');
 return proof?{ref:'spellcast-paid-odds:'+proof.itemHash,itemId:proof.itemId,itemHash:proof.itemHash,feature:'Stellar',resource:'stress',cost:1,kind:'advantage',amount:1}:null;
}

// SRD 2.0 pp. 8, 72: a selected Mnemonic waiver uses the normal owned-card recall.
export const armorRecallWaiver=data=>equippedArmorEffect(data,data.resources?.armor,'recallWaiver');

// SRD 2.0 p. 73 and Veiled City MODERN_EQUIPMENT.md (Armor), Quiet:
// the caller qualifies whether the roll is being made to move silently.
export const armorSilentMovementBonus=data=>equippedArmorEffect(data,data.resources?.armor,'silentMovementBonus');

// SRD pp. 51,72: walking on walls is a passive permission, not a free
// relocation or an automatic success on an uncertain obstacle.
// SRD pp. 52-53,74: feature-scoped once-per-long-rest activation.
export const armorRiskHopeSpendRef='armor:risk-hope-spend';
export function armorRiskHopeSpend(data){
 const proof=equippedArmorEffect(data,data?.resources?.armor,'riskHopeSpend');
 return proof?{ref:armorRiskHopeSpendRef,feature:'Blessed',limit:1,restKind:'long',itemId:proof.itemId,itemHash:proof.itemHash}:null;
}
// SRD pp. 67-68: the printed wording (not the page number) chooses the score basis.
const weaponArmorDefenseProfiles=new Map([['Eldritch Vambrace','total'],['Buckler','available']]);
// SRD pp. 67-68,73-74: source-qualified, payable pre-attack choice.
export function armorAttackDefense(data){
 const slots=data?.resources?.armor,proof=equippedArmorEffect(data,slots,'attackDefense');
 // SRD pp. 67-68: Deflecting has two printed variants. Derive the source
 // from the exact equipped secondary weapon, never from declared bonuses.
 const inventory=data?.inventory??[],weapons=inventory.filter(v=>v?.equipped===true&&v.active!==false&&inventoryExchangeCatalog(v.name)?.features?.includes('Deflecting'));
 if(weapons.length>1)throw Error('Multiple pre-attack defense sources require separate owner choices');
 let weapon=null;
 if(weapons.length){
  const item=weapons[0],printed=inventoryExchangeCatalog(item.name);
  if(item.category!=='weapon'||printed.category!=='weapon'||!weaponArmorDefenseProfiles.has(printed.name)||![67,68].includes(printed.page)||!printedWeaponFeatureDeclarationsMatch(item,printed)||typeof item.id!=='string'||!item.id||item.storage||item.disposition||inventory.filter(v=>v?.id===item.id).length!==1||inventory.filter(v=>v?.equipped===true&&v.active!==false&&v.weapon_slot===item.weapon_slot).length!==1||['tier','weapon_slot','hands','trait','range','damage_die','damage_modifier','damage_type'].some(k=>item[k]!==printed[k])||!Number.isSafeInteger(data.level)||data.level<1||data.level>10||printed.tier>tierForLevel(data.level))throw Error('Exact equipped pre-attack weapon defense required');
  weapon={itemId:item.id,itemHash:hash(item),kind:'evasion_armor_score',basis:weaponArmorDefenseProfiles.get(printed.name)};
 }
 if(!proof&&!weapon)return null;
 if(!Number.isSafeInteger(slots?.current)||!Number.isSafeInteger(slots?.max)||slots.max<0||slots.max>12||slots.current<0||slots.current>slots.max)throw Error('Exact available Armor Slots required');
 if(slots.current===slots.max)return null;
 if(proof&&weapon)throw Error('Multiple pre-attack defense sources require separate owner choices');
 // SRD pp. 73-74: the existing equipped static defense proof identifies
 // mandatory Armor-mark riders; the shared payment controller settles them.
 if(weapon){equippedArmorEffect(data,slots,'armorMarkStress');equippedArmorEffect(data,slots,'armorMarkHope');}
 if(weapon)return {...weapon,cost:1,slots:{current:slots.current,max:slots.max}};
 return {itemId:proof.itemId,itemHash:proof.itemHash,kind:proof.amount,cost:1,slots:{current:slots.current,max:slots.max},...(proof.amount==='evasion_die'?{sides:4}:{})};
}
// SRD p. 74: qualify actual attack range rather than the attack's maximum reach.
export function armorAttackStress(data,band){
 const proof=equippedArmorEffect(data,data?.resources?.armor,'attackStress');
 return proof&&band==='Melee'?{itemId:proof.itemId,itemHash:proof.itemHash,amount:proof.amount}:null;
}
// SRD p. 74: use the equipped source; no roll on a miss or fully mitigated hit.
export const armorHpMarkStress=data=>equippedArmorEffect(data,data?.resources?.armor,'hpMarkStress');
export const armorWallWalking=data=>equippedArmorEffect(data,data?.resources?.armor,'wallWalking');

// SRD pp. 51-52,73: the equipped source determines bundled Action Roll
// travel and condition immunity. Neither permits a model-selected bonus.
export const armorActionTravelPermission=data=>equippedArmorEffect(data,data?.resources?.armor,'actionMoveRange');
export function armorActionTravelBands(data){
 return armorActionTravelPermission(data)?.amount==='Far'?['Melee','Very Close','Close','Far']:['Melee','Very Close','Close'];
}
export function armorConditionImmunity(data,condition){
 const proof=equippedArmorEffect(data,data?.resources?.armor,'conditionImmunity');
 return proof?.amount===condition?proof:null;
}

// SRD pp. 8, 74. Shared capacity reader for rest, recall and equipment changes.
export function domainLoadoutCapacity(inventory,level){
 if(!Array.isArray(inventory))return 5;
 const equipped=inventory.filter(v=>v?.category==='armor'&&v.equipped===true);
 const special=equipped.filter(v=>profiles.get(v.name)?.loadoutReduction);
 if(!special.length)return 5;
 const profile=armorProfile(special[0]);
 if(equipped.length!==1||!profile||!Number.isSafeInteger(level)||level<1||level>10||profile.tier>tierForLevel(level)||
  typeof special[0].id!=='string'||!special[0].id||inventory.filter(v=>v?.id===special[0].id).length!==1)throw Error('Exact equipped loadout-limiting Armor required');
 return 5-profile.loadoutReduction;
}

// SRD p. 73: derive the equipped threshold modifier from current marked slots.
// Apply over the canonical, unmodified threshold baseline; the hit that marks
// the last slot still uses its pre-hit thresholds. No second effect counter.
export function currentArmorThresholds(data){
 const inventory=Array.isArray(data?.inventory)?data.inventory:[],equipped=inventory.filter(v=>v?.category==='armor'&&v.equipped===true);
 const enchanted=equipped.find(v=>profiles.get(v.name)?.thresholdSpellcastBonus);
 if(enchanted){
  const profile=armorProfile(enchanted);
  if(equipped.length!==1||!profile||typeof enchanted.id!=='string'||inventory.filter(v=>v?.id===enchanted.id).length!==1||!Number.isSafeInteger(data.level)||data.level<1||data.level>10||profile.tier>tierForLevel(data.level))throw Error('Exact equipped Enchanted Armor required');
  return armorStats(profile,data.level,data).thresholds;
 }
 const item=equipped.find(v=>profiles.get(v.name)?.fullArmorThresholdBonus);
 if(!item)return data.thresholds;
 const proof=equippedArmorEffect(data,data.resources?.armor,'fullArmorThresholdBonus'),slots=data.resources.armor;
 if(!proof||!Number.isSafeInteger(slots.current)||slots.current<0||slots.current>slots.max)throw Error('Exact equipped Armor threshold effect required');
 const bonus=slots.current===slots.max?proof.amount:0;
 return {major:data.thresholds.major+bonus,severe:data.thresholds.severe+bonus};
}

export function projectArmorDefense(data,inventory,slots){
 const active=items=>Array.isArray(items)?items.find(item=>item?.category==='armor'&&item.equipped===true):null;
 const original=active(data.inventory),equipped=active(inventory);
 const from=armorProfile(original),to=armorProfile(equipped),oldWeapon=weaponStaticAttributes(data.inventory,data.level),newWeapon=weaponStaticAttributes(inventory,data.level),sameArmor=original?.id===equipped?.id;
 // SRD pp. 48,72-74: imported Enchanted totals may include the bonus or
 // just the printed threshold plus level. Normalize only those exact bases;
 // do not silently discard other unqualified modifiers.
 if(from?.thresholdSpellcastBonus){const expected=armorStats(from,data.level,data).thresholds,raw={major:from.major+data.level+oldWeapon.major,severe:from.severe+data.level+oldWeapon.severe};if(!sameThresholds(data.thresholds,expected)&&!sameThresholds(data.thresholds,raw))throw Error('Enchanted Armor baseline requires reconciliation');}
 if(sameArmor&&hash(oldWeapon)===hash(newWeapon)){if(!to?.scoreTrait&&newWeapon.armor&&slots.max!==Math.min(12,equippedBaseArmorScore(inventory)+newWeapon.armor))throw Error('Equipped weapon Armor Score baseline requires reconciliation');return {};}
 const stats=armorStats(to,data.level,{...data,inventory}),evasionDelta=(to?.evasion??0)-(from?.evasion??0)+newWeapon.evasion-oldWeapon.evasion;
 if(original&&!from||equipped&&!to||(!sameArmor||oldWeapon.armor!==newWeapon.armor)&&!to?.scoreTrait&&stats.slots!==slots.max||(!sameArmor||evasionDelta)&&!Number.isSafeInteger(data.evasion))
  throw Error('Native Armor defense requires reconciliation');
 // SRD 2.0 pp. 72-74; Veiled City Modern Equipment, Armor.
 // Remove the old printed adjustment and apply the new one to the canonical sheet.
 // Preserve the sheet's trait keys; never guess an absent or ambiguous trait.
 const keys=new Set([...Object.keys(from?.traits??{}),...Object.keys(to?.traits??{}),...Object.keys(oldWeapon.traits),...Object.keys(newWeapon.traits)]);
 let traits;
 if(keys.size){
  if(!data.traits||typeof data.traits!=='object'||Array.isArray(data.traits))throw Error('Verified Armor trait baseline required');
  traits={...data.traits};
  for(const trait of keys){
   const matches=Object.keys(traits).filter(key=>key.toLowerCase()===trait.toLowerCase());
   if(matches.length!==1||!Number.isSafeInteger(traits[matches[0]]))throw Error('Verified Armor trait baseline required');
   const key=matches[0],value=traits[key]-(from?.traits?.[trait]??0)+(to?.traits?.[trait]??0)-(oldWeapon.traits[trait]??0)+(newWeapon.traits[trait]??0);
   if(!Number.isSafeInteger(value))throw Error('Armor trait projection overflow');
   traits[key]=value;
  }
 }
 const thresholdDelta=oldWeapon.major!==newWeapon.major||oldWeapon.severe!==newWeapon.severe;
 if(sameArmor&&thresholdDelta&&![data.thresholds?.major,data.thresholds?.severe].every(Number.isSafeInteger))throw Error('Verified weapon threshold baseline required');
 const thresholds=!sameArmor?stats.thresholds:thresholdDelta?{major:data.thresholds.major-oldWeapon.major+newWeapon.major,severe:data.thresholds.severe-oldWeapon.severe+newWeapon.severe}:null;
 return {...(thresholds?{thresholds}:{}),...(!sameArmor||evasionDelta?{evasion:data.evasion+evasionDelta}:{}),...(traits?{traits}:{})};
}
