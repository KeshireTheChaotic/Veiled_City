// Veiled City content/PLAYER/MODERN_EQUIPMENT.md, Lantern Office Sidearm:
// Authorized Load selects narrative ammunition material after a long rest.
// SRD p. 52: completed long rest only; selection is not a downtime move.
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from './inventory-catalog.js';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const profiles=new Map([['Lantern Office Sidearm',{feature:'Authorized Load',kind:'attack_material',restKind:'long',choices:['radiant','cold-iron','silver','mundane']}]]);
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
export const restEquipmentSelectionProfile=name=>profiles.get(name)??null;
export const isRestEquipmentSelection=v=>!!v&&Object.keys(v).sort().join(',')==='itemId,kind,selection'&&v.kind==='rest_selection'&&id(v.itemId)&&id(v.selection);
function qualify(inventory,item,level){
 const p=profiles.get(item?.name),source=inventoryExchangeCatalog(item?.name);
 if(!p||source?.house!=='content/PLAYER/MODERN_EQUIPMENT.md'||!source.features.includes(p.feature)||item.category!==source.category||!id(item.id)||inventory.filter(v=>v?.id===item.id).length!==1||item.storage||item.disposition||item.active===false||!Number.isSafeInteger(item.quantity??1)||(item.quantity??1)!==1||!Number.isSafeInteger(level)||level<1||level>10||source.tier>tierForLevel(level)||!printedWeaponFeatureDeclarationsMatch(item,source)||['tier','weapon_slot','hands','trait','range','damage_die','damage_modifier','damage_type'].some(k=>item[k]!==source[k]))throw Error('Exact carried rest-selection equipment required');
 return p;
}
export function availableRestEquipmentSelections(inventory=[],level,restKind){
 return inventory.flatMap(item=>{if(!profiles.has(item?.name))return [];try{const p=qualify(inventory,item,level);return p.restKind===restKind?[{itemId:item.id,name:item.name,...p}]:[];}catch{return [];}});
}
export function planRestEquipmentSelection(inventory,move,level,restKind,seen){
 if(!isRestEquipmentSelection(move)||seen.has(move.itemId))throw Error('One exact rest equipment selection per item required');
 const item=inventory.find(v=>v?.id===move.itemId),p=qualify(inventory,item,level);
 if(p.restKind!==restKind||!p.choices.includes(move.selection))throw Error('Printed rest equipment selection and completed rest required');
 seen.add(move.itemId);
 const selection={kind:p.kind,name:move.selection},before=item.restSelection??null;
 return {inventoryAfter:inventory.map(v=>v===item?{...v,restSelection:selection}:v),selection:{itemId:item.id,name:item.name,feature:p.feature,before,after:selection}};
}
// Narrative material only: no alteration of physical/magic damage, dice,
// ammunition quantity, or an invented weakness.
export function validateRestEquipmentSelection(item){
 const selected=item?.restSelection;if(selected===undefined)return null;
 const p=profiles.get(item.name);
 if(!p||!selected||Object.keys(selected).sort().join(',')!=='kind,name'||selected.kind!==p.kind||!p.choices.includes(selected.name))throw Error('Exact printed selected attack material required');
 return selected;
}
export function attackMaterial(data,weapon){
 const inventory=data?.inventory??[],item=inventory.find(v=>v?.equipped===true&&hash(v)===weapon?.itemHash);
 if(!item||!profiles.has(item.name))return null;
 const p=qualify(inventory,item,data.level),selected=validateRestEquipmentSelection(item);
 if(!selected)return null;
 return {feature:p.feature,itemId:item.id,itemHash:hash(item),material:selected.name};
}
