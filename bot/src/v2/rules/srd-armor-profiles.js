// Daggerheart SRD 2.0, Armor tables. Each entry is [major, severe, score].
// These families have either no feature or a constant Evasion modifier.
import {createHash} from 'node:crypto';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const tiers=['','Improved ','Advanced ','Legendary '];
const profiles=new Map([
 // SRD 2.0 p. 73: Self-Healing, one Armor Slot cleared when taking a rest.
 ['Trollhide Cuirass',Object.freeze({tier:2,major:11,severe:23,score:5,evasion:0,restRecovery:1})],
 // SRD 2.0 p. 74 and Veiled City MODERN_EQUIPMENT.md (Armor): Channeling.
 ['Channeling Armor',Object.freeze({tier:4,major:13,severe:36,score:5,evasion:0,spellcastBonus:1})],
 ['Sigil-Lined Vest',Object.freeze({tier:2,major:9,severe:21,score:4,evasion:0,spellcastBonus:1})],
 ['Bladefare Armor',Object.freeze({tier:3,major:16,severe:39,score:6,evasion:0,armorAllowedType:'physical'})],
 ["Monett's Cloak",Object.freeze({tier:3,major:16,severe:39,score:6,evasion:0,armorAllowedType:'magic'})],
 ...armorFamily('Leather Armor',0,[[6,13,3],[9,20,4],[11,27,5],[13,36,6]]),
 ...armorFamily('Gambeson Armor',1,[[5,11,3],[7,16,4],[9,23,5],[11,32,6]]),
 ...armorFamily('Chainmail Armor',-1,[[7,15,4],[11,24,5],[13,31,6],[15,40,7]])
]);

function armorFamily(name,evasion,values){
 return values.map(([major,severe,score],index)=>[
  tiers[index]+name,Object.freeze({major,severe,score,evasion,tier:index+1})
 ]);
}

export function armorProfile(item){
 const profile=profiles.get(item?.name);
 return profile&&item.category==='armor'&&item.tier===profile.tier&&item.active!==true&&
  !item.resistance_types?.length&&!item.immunity_types?.length&&
  (item.armor_severity_reduction===undefined||item.armor_severity_reduction===1)?profile:null;
}

export function armorStats(profile,level){
 return profile
  ?{thresholds:{major:profile.major+level,severe:profile.severe+level},slots:profile.score}
  :{thresholds:{major:level,severe:2*level},slots:0};
}

function equippedArmorEffect(data,slots,effect){
 const inventory=Array.isArray(data?.inventory)?data.inventory:[];
 const equipped=inventory.filter(item=>item?.category==='armor'&&item.equipped===true);
 const item=equipped.find(item=>profiles.get(item.name)?.[effect]);
 if(!item)return null;
 const profile=armorProfile(item),level=data.level;
 if(equipped.length!==1||!profile||!Number.isSafeInteger(level)||level<1||level>10||
  profile.tier>tierForLevel(level)||typeof item.id!=='string'||!item.id||
  inventory.filter(other=>other?.id===item.id).length!==1)throw Error('Exact equipped Armor effect required');
 const stats=armorStats(profile,level);
 if(stats.slots!==slots?.max||data.thresholds?.major!==stats.thresholds.major||
  data.thresholds?.severe!==stats.thresholds.severe)throw Error('Equipped Armor effect baseline requires reconciliation');
 return {itemId:item.id,itemHash:hash(item),amount:profile[effect]};
}

// SRD 2.0 pp. 52, 73: independent of either owner-selected downtime move.
export const armorRestRecovery=(data,slots)=>equippedArmorEffect(data,slots,'restRecovery');

// SRD 2.0 pp. 48, 74 and Veiled City MODERN_EQUIPMENT.md (Armor): apply
// Channeling only through the closed Spellcast modifier reader.
export const armorSpellcastBonus=data=>equippedArmorEffect(data,data.resources?.armor,'spellcastBonus');

export function projectArmorDefense(data,inventory,slots){
 const active=items=>Array.isArray(items)?items.find(item=>item?.category==='armor'&&item.equipped===true):null;
 const original=active(data.inventory),equipped=active(inventory);
 if(original?.id===equipped?.id)return {};
 const from=armorProfile(original),to=armorProfile(equipped);
 const stats=armorStats(to,data.level);
 if(original&&!from||equipped&&!to||stats.slots!==slots.max||!Number.isSafeInteger(data.evasion))
  throw Error('Native Armor defense requires reconciliation');
 return {thresholds:stats.thresholds,evasion:data.evasion-(from?.evasion??0)+(to?.evasion??0)};
}
