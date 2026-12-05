import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from './inventory-catalog.js';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
// SRD 2.0 pp. 66-69 (Hooked); Veiled City content/PLAYER/MODERN_EQUIPMENT.md (Spirit Chain).
// Source descriptors only. A printed optional successful-hit pull has no extra
// roll or cost. Encounter settlement owns the moved actor's complete pair ranges.
const profiles=new Map([
 ['Grappler',['Finesse','Close','d6','physical']],
 ['Improved Grappler',['Finesse','Close','d6+2','physical']],
 ['Advanced Grappler',['Finesse','Close','d6+4','physical']],
 ['Legendary Grappler',['Finesse','Close','d6+6','physical']],
 ['Spirit Chain',['Presence','Very Close','d8+1','magic']]
]);
// SRD pp. 62-64: Concussive (Far) and Grappling (Melee) are optional
// successful-hit effects costing one Hope; reuse the same range authority.
const paidProfiles=new Map([
 ['Rocket Maul',{stats:['Strength','Melee','d10+7','magic'],feature:'Concussive',anchorBand:'Far'}],
 ['Impact Gauntlet',{stats:['Strength','Melee','d10+11','physical'],feature:'Concussive',anchorBand:'Far'}],
 ['Swinging Ropeblade',{stats:['Presence','Close','d8+9','physical'],feature:'Grappling',anchorBand:'Melee'}]
]);
export function weaponForcedMovementRule(weapon){
 const paid=paidProfiles.get(weapon?.name);
 if(paid)return JSON.stringify(paid.stats)===JSON.stringify([weapon.trait,weapon.range,weapon.damage,weapon.damageType])?{feature:paid.feature,trigger:'hit',anchorBand:paid.anchorBand,hopeCost:1}:null;
 const stats=profiles.get(weapon?.name);
 return stats&&weapon.features?.includes('Hooked')&&JSON.stringify(stats)===JSON.stringify([weapon.trait,weapon.range,weapon.damage,weapon.damageType])
  ?{feature:'Hooked',trigger:'hit',anchorBand:'Melee'}:null;
}
export const hasPrintedForcedMovementProfile=weapon=>profiles.has(weapon?.name)||paidProfiles.has(weapon?.name);
// Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md,
// Pale Court Knight / Predatory Grace: ignores the first forced movement each scene.
// Match the complete printed feature in the pinned adversary template.
export function forcedMovementPrevention(profile){
 const text='**Predatory Grace — Passive:** The Knight ignores the first instance of forced movement each scene.';
 return profile?.profileRef==='adversary:pale-court-knight'&&profile.template?.features?.filter(v=>v===text).length===1
  ?{feature:'Predatory Grace',frequency:'first_per_scene',profileHash:profile.sourceHash}:null;
}

// Veiled City content/PLAYER/MODERN_EQUIPMENT.md / Greenheart Maul, Rooted:
// ignore forced movement on natural ground unless the holder chooses to move.
// Only the equipped printed item grants this passive. Voluntary movement is
// independently owner-authorized and never invokes this forced-movement gate.
export function rootedMovementSource(sheet){
 const matches=(sheet?.inventory??[]).filter(item=>item?.equipped===true&&item.active!==false&&item.name==='Greenheart Maul'&&item.trait==='Strength'&&item.range==='Melee'&&item.damage_die===12&&item.damage_modifier===8&&item.damage_type==='magic'&&item.hands===2);
 if(matches.length>1)throw Error('Unique equipped Rooted source required');
 return matches.length?matches[0]:null;
}
// Veiled City ADVERSARY_COMPENDIUM.md / Traffic Saint, Right of Way.
// The aura protects allies actively moving along a marked route within Close.
export function rightOfWaySource(profile){
 const text='**Right of Way \u2014 Passive:** Allies moving along marked roads, tracks, or corridors within Close range ignore difficult terrain and forced movement.';
 return profile?.profileRef==='adversary:traffic-saint'&&profile.template?.features?.filter(v=>v===text).length===1
  ?{feature:'Right of Way',profileHash:profile.sourceHash}:null;
}
// SRD p. 51: GM establishes relative position in theater of the mind.
// These are situational findings, not new terrain categories or game rules.
export function validForcedMovementContext(context){
 return context&&Object.keys(context).sort().join(',')==='ground,routeTravel'&&['natural','other','unknown'].includes(context.ground)&&['marked','other','unknown'].includes(context.routeTravel);
}

// SRD pp. 66-69: Startling, voluntary mark 1 Stress, no attack or roll.
// All adversaries within Melee are moved back to Close.
export function areaWeaponMovementRule(name){
 const p=inventoryExchangeCatalog(name);
 if(p?.category!=='weapon'||!p.features?.includes('Startling')||![66,67,68,69].includes(p.page))return null;
 return {feature:'Startling',trigger:'owner_action',within:'Melee',anchorBand:'Close',stressCost:1,mandatory:true};
}
export function areaWeaponMovementSources(data){
 if(!Array.isArray(data?.inventory))return [];
 return data.inventory.flatMap(item=>{
  const rule=areaWeaponMovementRule(item?.name),p=rule&&inventoryExchangeCatalog(item.name);
  if(!rule||item.equipped!==true||item.active===false||item.storage||item.disposition||typeof item.id!=='string'||!item.id||data.inventory.filter(v=>v?.id===item.id).length!==1||
   data.inventory.filter(v=>v?.equipped===true&&v.active!==false&&v.weapon_slot===item.weapon_slot).length!==1||
   !Number.isSafeInteger(data.level)||data.level<1||data.level>10||item.tier>tierForLevel(data.level)||
   !printedWeaponFeatureDeclarationsMatch(item,p)||['tier','weapon_slot','hands','trait','range','damage_die','damage_modifier','damage_type'].some(k=>item[k]!==p[k]))return [];
  return [{item,rule}];
 });
}
