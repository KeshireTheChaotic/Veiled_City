// SRD 2.0 pp. 55-64,66-69,72; Veiled City MODERN_EQUIPMENT.md: Riot Shield.
// Printed equipped-weapon modifiers; no separate resource pool or attack handler.
import {inventoryExchangeCatalog} from './inventory-catalog.js';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
const features=new Set(['Massive','Heavy','Cumbersome','Brave','Destructive','Incendiary','Protective','Double Duty','Barrier','Padded']);
export function staticWeaponFeature(feature){return features.has(feature);}
export function weaponStaticProfile(item){
 const source=inventoryExchangeCatalog(item?.name);
 const feature=source?.category==='weapon'&&source.features?.find(staticWeaponFeature);
 if(!feature)return null;
 if(['trait','range','damage_die','damage_modifier','damage_type','tier','weapon_slot','hands'].some(k=>item[k]!==source[k]))throw Error('Exact printed weapon attribute profile required');
 const tier=source.tier;
 switch(feature){
 case 'Massive': case 'Heavy': return {feature,evasion:-1};
 case 'Cumbersome': return {feature,traits:{Finesse:-1}};
 // SRD p. 64: Incendiary shares the equipped Agility penalty.
 case 'Destructive': case 'Incendiary': return {feature,traits:{Agility:-1}};
 case 'Brave': return {feature,evasion:-1,severe:3};
 case 'Protective': return {feature,armor:source.weapon_slot==='primary'?1:tier};
 case 'Double Duty': return {feature,armor:1};
 case 'Barrier': return {feature,armor:tier+1,evasion:-1};
 case 'Padded': return {feature,major:tier+1,severe:tier+1};
 }
}
export function weaponStaticAttributes(inventory,level){
 const result={armor:0,major:0,severe:0,evasion:0,traits:{}};
 if(!Array.isArray(inventory))return result;
 const active=inventory.filter(v=>v?.equipped===true&&v.active!==false);
 for(const item of active){
  const profile=weaponStaticProfile(item);if(!profile)continue;
  if(typeof item.id!=='string'||!item.id||inventory.filter(v=>v?.id===item.id).length!==1||active.filter(v=>v.weapon_slot===item.weapon_slot).length!==1||!Number.isSafeInteger(level)||item.tier>tierForLevel(level))throw Error('Exact equipped weapon attribute source required');
  for(const key of ['armor','major','severe','evasion'])result[key]+=profile[key]??0;
  for(const [key,amount] of Object.entries(profile.traits??{}))result.traits[key]=(result.traits[key]??0)+amount;
 }
 return result;
}
 // SRD p. 72: additional Armor Slots are available only while the source is
 // equipped. Preserve marked slots that still exist; cap total score at twelve.
export function weaponArmorSlotChange(before,oldBonus,newBonus,baseScore){
 if(oldBonus===newBonus)return before;
 if(!Number.isSafeInteger(baseScore)||baseScore<0||before.max!==Math.min(12,baseScore+oldBonus))throw Error('Weapon Armor Score baseline requires reconciliation');
 const max=Math.min(12,baseScore+newBonus);
 return before.max===max?before:{current:Math.min(before.current,max),max};
}
