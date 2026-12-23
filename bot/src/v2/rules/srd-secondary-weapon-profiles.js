// Rule reference (native audit):
// SRD 2.0 pp. 66-69: secondary weapon tables, Paired/Focused/Double Duty/Trusty. Veiled City content/PLAYER/MODERN_EQUIPMENT.md: Tier 1 secondary weapons.
import {createHash} from 'node:crypto';
import {RANGE_BANDS} from './encounter-state.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

// Daggerheart SRD 2.0 secondary weapon table (content/srd/20-equipment-and-weapons.md).
// Each row binds a slot feature to the printed name, trait, range, damage and type.
// Double Duty's +1 Armor Score belongs to the armor rules and is not applied here.
const paired=(amount,within='Melee')=>({feature:'Paired',kind:'damage',amount,within});
const focused={feature:'Focused',kind:'damage',amount:1,within:'Very Close'};
const doubleDuty={feature:'Double Duty',kind:'damage',amount:1,within:'Melee'};
const trusty={feature:'Trusty',kind:'attack',amount:1};
// Veiled City MODERN_EQUIPMENT.md, Tier 1 secondary weapons: Spiritguard.
const spiritguard={feature:'Spiritguard',kind:'reaction',context:'supernatural_influence',amount:1};
const rows=[
 // Veiled City House Rules: content/PLAYER/MODERN_EQUIPMENT.md, Tier 1 secondary weapons (Paired).
 ['Warding Talisman','Knowledge','Very Close',4,0,'magic',spiritguard],
 ['Backup Pistol','Finesse','Close',6,1,'physical',paired(2)],['Folding Knife','Finesse','Melee',8,0,'physical',paired(2)],
 ['Shortsword','Agility','Melee',8,0,'physical',paired(2)],['Offhand Brass Knuckles','Strength','Melee',8,0,'physical',paired(2)],['Small Dagger','Finesse','Melee',8,0,'physical',paired(2)],
 ['Improved Shortsword','Agility','Melee',8,2,'physical',paired(3)],['Improved Offhand Brass Knuckles','Strength','Melee',8,2,'physical',paired(3)],['Improved Small Dagger','Finesse','Melee',8,2,'physical',paired(3)],
 ['Advanced Shortsword','Agility','Melee',8,4,'physical',paired(4)],['Advanced Offhand Brass Knuckles','Strength','Melee',8,4,'physical',paired(4)],['Advanced Small Dagger','Finesse','Melee',8,4,'physical',paired(4)],
 ['Legendary Shortsword','Agility','Melee',8,6,'physical',paired(5)],['Legendary Offhand Brass Knuckles','Strength','Melee',8,6,'physical',paired(5)],['Legendary Small Dagger','Finesse','Melee',8,6,'physical',paired(5)],
 ['Focus Runes','Instinct','Very Close',6,0,'magic',focused],['Improved Focus Runes','Instinct','Very Close',6,2,'magic',focused],['Advanced Focus Runes','Instinct','Very Close',6,4,'magic',focused],['Legendary Focus Runes','Instinct','Very Close',6,6,'magic',focused],
 ['Spiked Shield','Strength','Melee',6,2,'physical',doubleDuty],['Segmented Staff','Agility','Very Close',6,4,'physical',doubleDuty],
 ['Tinker’s Hammer','Strength','Melee',8,4,'physical',trusty]
];
const profiles=new Map(rows.map(([name,trait,range,die,modifier,type,rule])=>[name,{trait,range,die,modifier,type,rule}]));

/** Shared exact equipped secondary profile for the supported passive families. */
function equippedSecondaryProfile(sheet){
 const inventory=Array.isArray(sheet?.inventory)?sheet.inventory:[];
 const secondaries=inventory.filter(item=>item?.equipped===true&&item.weapon_slot==='secondary'&&item.active!==false);
 if(secondaries.length!==1)return null;
 const item=secondaries[0],p=profiles.get(item.name);
 if(!p||item.trait!==p.trait||item.range!==p.range||item.damage_die!==p.die||item.damage_modifier!==p.modifier||item.damage_type!==p.type)return null;
 return {item,p};
}
/** The bonus an equipped secondary weapon grants an attack made with the
 * equipped primary weapon, only when the secondary matches its printed row. */
export function secondaryWeaponBonus(sheet,weapon,band=null){
 const inventory=Array.isArray(sheet?.inventory)?sheet.inventory:[];
 const primary=weapon?.itemHash&&inventory.find(item=>item?.equipped===true&&item.weapon_slot==='primary'&&hash(item)===weapon.itemHash);
 const secondary=equippedSecondaryProfile(sheet);
 if(!primary||!secondary)return null;
 const {item,p}=secondary;
 const r=p.rule;
 if(r.kind==='attack')return {feature:r.feature,attack:r.amount,itemHash:hash(item)};
 if(r.kind!=='damage'||band===null||!RANGE_BANDS.includes(band)||RANGE_BANDS.indexOf(band)>RANGE_BANDS.indexOf(r.within))return null;
 return {feature:r.feature,damage:r.amount,itemHash:hash(item)};
}

// SRD 2.0 p. 48 and Veiled City MODERN_EQUIPMENT.md (Spiritguard):
// contextual reaction modifiers are separate from primary-weapon modifiers.
export function secondaryReactionBonus(sheet,context){
 const selected=equippedSecondaryProfile(sheet);
 if(!selected)return null;
 const {item,p}=selected,r=p.rule;
 if(r.kind!=='reaction'||r.context!==context)return null;
 if(item.tier!==1||item.hands!==1||typeof item.id!=='string'||!item.id||
    sheet.inventory.filter(v=>v?.id===item.id).length!==1)throw Error('Exact equipped reaction modifier source required');
 return {feature:r.feature,amount:r.amount,itemHash:hash(item),context:r.context};
}
