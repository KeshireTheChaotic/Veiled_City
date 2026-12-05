// SRD 2.0 p. 75 (Valorstone), p. 76 (Bloodstone, Greatstone):
// attach to equipment that does not already have a feature.
// Reuse the existing Resilient, Brutal and Powerful mechanics; this planner
// only moves a stone from the owner's carried inventory onto the target.
import {createHash} from 'node:crypto';
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from './inventory-catalog.js';
const profiles=new Map([
 ['Valorstone',{target:'armor',feature:'Resilient',page:75}],
 ['Bloodstone',{target:'weapon',feature:'Brutal',page:76}],
 ['Greatstone',{target:'weapon',feature:'Powerful',page:76}],
 // SRD p. 76: Airblade Charm extends an attached Melee weapon to Close,
 // three explicitly activated uses per effective rest.
 ['Airblade Charm',{target:'weapon',feature:'Airblade',page:76,reach:'Close',baseRange:'Melee',limit:3}],
 // SRD p. 77: trait gems grant an additional attack trait, not a replacement
 // weapon feature. Unlike the three stones they do not require featureless gear.
 ...[['Alacrity','Agility'],['Might','Strength'],['Precision','Finesse'],['Insight','Instinct'],['Audacity','Presence'],['Sagacity','Knowledge']].map(([name,trait])=>['Gem of '+name,{target:'weapon',feature:'Attack with '+trait,trait,page:77}])
]);
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const noFeature=v=>(v.feature===undefined||v.feature===null||v.feature===''||['None','-','?'].includes(v.feature))&&(!Object.hasOwn(v,'features')||Array.isArray(v.features)&&v.features.length===0);
const featurelessArmor=new Set(['Leather Armor','Improved Leather Armor','Advanced Leather Armor','Legendary Leather Armor','Concealable Vest','Professional Body Armor']);
export const attachmentProfile=name=>{const p=profiles.get(name);return p?{...p}:null;};
function printedTarget(item,profile){
 const printed=inventoryExchangeCatalog(item?.name);
 if(!printed||printed.category!==profile.target||printed.tier!==item.tier)return false;
 if(profile.target==='armor')return item.category==='armor'&&featurelessArmor.has(printed.name);
 return printedWeaponFeatureDeclarationsMatch(item,printed)&&(profile.trait||profile.reach&&printed.range===profile.baseRange||!profile.reach&&!printed.features?.length)&&['weapon_slot','hands','trait','range','damage_die','damage_modifier','damage_type'].every(k=>item[k]===printed[k]);
}
// The permanent source descriptor is read by the ordinary combat calculators.
// It confers no authority to modify other item stats or install arbitrary rules.
export function equipmentAttachment(item){
 if(item?.attachment===undefined)return null;
 const a=item.attachment,p=profiles.get(a?.name);
 if(!exact(a,'feature,name,page,sourceItemId')||!p||p.trait||p.reach||a.feature!==p.feature||a.page!==p.page||!id(a.sourceItemId)||
  !printedTarget(item,p)||!noFeature(item))throw Error('Exact printed equipment attachment requires reconciliation');
 return {...a,target:p.target};
}
// SRD p. 77: each attached gem adds a source-verified option to the
// ordinary attack trait selection. Do not change the printed weapon profile.
export function equipmentAttackTraits(item){
 if(item?.traitAttachments===undefined)return [];
 if(!Array.isArray(item.traitAttachments))throw Error('Exact printed trait attachments required');
 return item.traitAttachments.map(a=>{const p=profiles.get(a?.name);if(!exact(a,'feature,name,page,sourceItemId')||!p?.trait||a.feature!==p.feature||a.page!==p.page||!id(a.sourceItemId)||!printedTarget(item,p))throw Error('Exact printed trait attachment requires reconciliation');return {...a,trait:p.trait};});
}
// SRD p. 76: keep limited reach separate from printed weapon features.
export function equipmentRangeAttachments(item){
 if(item?.rangeAttachments===undefined)return [];
 if(!Array.isArray(item.rangeAttachments))throw Error('Exact printed range attachments required');
 return item.rangeAttachments.map((a,index)=>{const p=profiles.get(a?.name);if(!exact(a,'feature,name,page,sourceItemId')||!p?.reach||a.feature!==p.feature||a.page!==p.page||!id(a.sourceItemId)||!printedTarget(item,p))throw Error('Exact printed range attachment required');return {...a,index,range:p.reach,limit:p.limit};});
}
// SRD p. 76: stable limited-use identity is independent of equipped/stowed
// state and item hash. The same descriptor serves attack and migration.
const activationHash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function equipmentRangeActivationOptions(item,itemHash=activationHash(item)){
 if(!id(item?.id))return [];
 return equipmentRangeAttachments(item).map(v=>({ref:'range-attachment:'+activationHash([item.id,v.index,v.sourceItemId]),feature:v.feature,name:v.name,range:v.range,limit:v.limit,itemHash}));
}
export function planEquipmentAttachment(inventory,sourceItemId,targetItemId){
 if(!Array.isArray(inventory)||!id(sourceItemId)||!id(targetItemId)||sourceItemId===targetItemId)throw Error('Exact owned attachment and target required');
 const sources=inventory.filter(v=>v?.id===sourceItemId),targets=inventory.filter(v=>v?.id===targetItemId),stone=sources[0],target=targets[0],p=profiles.get(stone?.name);
 if(sources.length!==1||targets.length!==1||!p||stone.category!=='item'||stone.active===false||stone.storage||stone.disposition||
  !Number.isSafeInteger(stone.quantity??1)||(stone.quantity??1)<1||target.active===false||target.disposition||
  target.storage&&!(target.category==='armor'&&target.storage==='stowed')||typeof target.equipped!=='boolean'||
  (!p.trait&&!p.reach&&(target.attachment!==undefined||!noFeature(target)))||!printedTarget(target,p))throw Error('Exact carried stone and printed featureless equipment required');
 const attachment={name:stone.name,feature:p.feature,page:p.page,sourceItemId};
 const updated=p.reach?{...target,rangeAttachments:[...(target.rangeAttachments??[]),attachment]}:p.trait?{...target,traitAttachments:[...(target.traitAttachments??[]),attachment]}:{...target,attachment};
 equipmentAttachment(updated);equipmentAttackTraits(updated);equipmentRangeAttachments(updated);
 const inventoryAfter=inventory.flatMap(v=>v===stone?(stone.quantity??1)>1?[{...stone,quantity:stone.quantity-1}]:[]:v===target?[updated]:[v]);
 return {inventoryAfter,attachment,target:{id:target.id,name:target.name}};
}
