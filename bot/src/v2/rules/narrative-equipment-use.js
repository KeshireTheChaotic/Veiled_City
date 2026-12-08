// Veiled City House Rules: content/PLAYER/MODERN_EQUIPMENT.md,
// Consumables and field gear. SRD 2.0 pp. 80, 86-89: use a
// consumable once; the GM adjudicates whether the fiction requires a roll.
// A use receipt is not proof of a discovery, contact, target or world change.
import {createHash} from 'node:crypto';
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from './inventory-catalog.js';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
import {equipmentFictionPermission} from '../../frameworks/daggerheart/feature-operation-descriptors.js';
// SRD pp. 58, 61 (Retractable), 65 (Hot): fictional permissions, not
// automatic success or additional dice modifiers. Reuse the field-use receipt.
const narrativeWeaponFeatures=new Set(['Retractable','Hot','Ethereal']);
export function narrativeWeaponProfile(name){
 const source=inventoryExchangeCatalog(name);
 if(source?.category!=='weapon'||source.features?.length!==1||!narrativeWeaponFeatures.has(source.features[0])||typeof source.feature!=='string')return null;
 // SRD p. 65: a paid, scene-expiring manifestation of the exact owned weapon.
 return {category:'weapon',consume:false,effect:source.feature,page:source.page,...(source.features[0]==='Ethereal'?{stressCost:1,until:'scene',manifestWeapon:true}:{})};
}
const profiles = new Map([
 ['Black Salt Ampoule',{category:'consumable',consume:true,effect:'Reveal invisible footprints or crossings through a Very Close area for a few minutes.'}],
 // Veiled City Modern Equipment, field gear: the treatment is object-scoped, not a PC buff.
 ['Silver Nitrate Spray',{category:'consumable',consume:true,contextUntil:'scene',effect:'Narrative silver treatment for a small object or Melee weapon for a scene.'}],
 // Veiled City MODERN_EQUIPMENT.md, Emergency Ward Strip; SRD pp. 48,52.
 ['Emergency Ward Strip',{category:'item',consume:false,deploy:true,trigger:'first_hostile_supernatural_crossing',condition:'Vulnerable',conditionExpiry:'next_spotlight',effect:'Apply to a doorway; the first hostile supernatural creature crossing it becomes Vulnerable until its next spotlight.'}],
 ['Cold-Iron Nails',{category:'item',consume:false,effect:'Establish a crude Very Close anti-fae boundary during a moment of preparation; it inconveniences rather than absolutely bars powerful entities.'}],
 // Veiled City Modern Equipment, field gear: device-scoped scene permission; no battery charges.
 ['Ghost Battery',{category:'item',consume:false,contextUntil:'scene',effect:'Power one supernatural or Signal device for a scene without ordinary electricity.'}],
 ['Burner Phone',{category:'mundane',consume:false,effect:'Clean mundane handset with no established connection to the PC until used.'}],
 ["Mourner's Candle",{category:'item',consume:false,effect:'While lit, nearby ghosts can manifest visibly if they choose.'}],
 ['Static Coin',{category:'item',consume:false,effect:'When flipped near hidden electronics, lands edge-up when an active concealed transmitter is within Very Close range.'}]
]);
// SRD 2.0 pp. 80-84: fictional permissions use the same exact owned-item
// receipt as field gear. Only self-contained permissions with a native
// expiry boundary are projected as active; the rest are use evidence only.
// No target, discovery, physical relocation or damage is committed here.
const srdProfiles=new Map([
 // SRD p. 80.
 ['Vial of Moondrip',{page:80,until:'rest',effect:'See in total darkness until your next rest.'}],
 ['Morphing Clay',{page:80,until:'rest',hopeCost:1,effect:'Alter your face enough to become unrecognizable until your next rest.'}],
 ['Gill Salve',{page:80,effect:'Breathe underwater for a number of fictional minutes equal to your level.'}],
 // SRD p. 81.
 // SRD pp. 48-50,81: the next successful attack becomes Critical;
 // raw Duality faces remain the actual owner dice.
 ["Homet's Secret Potion",{page:81,until:'successful_attack_critical',successCritical:1,effect:'Your next successful attack critically succeeds.'}],
 ['Acidpaste',{page:81,effect:'Eat away walls and other surfaces in bright flashes.'}],
 ['Featherbone',{page:81,effect:'Control your falling speed for a number of fictional minutes equal to your level.'}],
 ['Ogre Musk',{page:81,until:'rest',effect:'Prevent mundane or magical tracking of yourself until your next rest.'}],
 ['Wingsprout',{page:81,effect:'Gain magic wings allowing flight for a number of fictional minutes equal to your level.'}],
 // SRD p. 81: the owner may drop the form, or it expires at the next rest.
 ['Shrinking Potion',{page:81,until:'rest',ownerDismissible:true,traitDeltas:{agility:2},proficiencyBonus:-1,effect:'Halve your size, gain +2 Agility and -1 Proficiency until you choose to drop this form or your next rest.'}],
 ['Growing Potion',{page:81,until:'rest',ownerDismissible:true,traitDeltas:{strength:2},proficiencyBonus:1,effect:'Double your size, gain +2 Strength and +1 Proficiency until you choose to drop this form or your next rest.'}],
 ['Bridge Seed',{page:81,effect:'Grow climbable vines from your location to a chosen point within Far range; they dissipate on your next short rest.'}],
 ['Bonding Honey',{page:81,effect:'Permanently glue two objects together.'}],
 // SRD p. 82.
 ['Warding Candle',{page:82,effect:'A halo of light within Close range bars entry by creatures outside it with ill intent toward a creature inside; burns for one fictional hour.'}],
 ['Verglasian Seed',{page:82,effect:'Instantly freeze an area of water up to Close range.'}],
 // SRD p. 82: poison immunity lasts through short rests. It is not blanket magic immunity.
 ["Cupbearer's Bezoar",{page:82,until:'long_rest',effect:'Become immune to poisons until your next long rest.'}],
 ['Mossmantle Potion',{page:82,until:'rest',effect:'Perfectly blend into natural environments until your next rest.'}],
 ['Lyrebird Lozenge',{page:82,until:'scene',effect:'Perfectly mimic any voice you have heard until the end of the scene.'}],
 ['Packet of Space Dust',{page:82,effect:'Covered objects become lighter than air for one fictional hour; one packet covers the contents of a picnic basket.'}],
 ["Deathseer's Powder",{page:82,effect:'Conjure a spectral reprise of the final minute of a recently deceased corpse.'}],
 ["Slayer's Salt",{page:82,effect:'A line along a windowsill or threshold creates a magical barrier undead cannot cross until the line is broken.'}],
 // SRD p. 82: the next actual HP clear gains one additional clear.
 ['Yakamel Milk',{page:82,until:'hp_clear',hpClearBonus:1,effect:'The next time you clear one or more Hit Points, clear one additional Hit Point.'}],
 ['Glowmoss Mushroom',{page:82,effect:'Break into pieces that glow bright blue until your next long rest.'}],
 ['Instant Camp',{page:82,effect:'Unfold a tent that safely houses six people; collapses at the end of your next long rest.'}],
 ['Bundle of Spiderlegs',{page:82,until:'rest',effect:'Walk on walls until your next rest.'}],
 ['Gossip Flower',{page:82,effect:'Plant in soil; records what it hears for up to one week, then when plucked recites its recording in real time and withers.'}],
 ["Stonemason's Fortune",{page:82,effect:'Throw on the ground to grow a solid stone wall, 6 feet tall, 10 feet wide, 2 feet deep.'}],
 // SRD p. 83.
 // SRD pp. 49,83: one approved Experience can be utilized without Hope.
 ['Mnemonic Potion',{page:83,until:'experience_waiver',experienceWaiver:1,effect:'Utilize one relevant Experience without spending a Hope.'}],
 ['Sunlight Orb',{page:83,effect:'Make the area within Very Far range appear as sunlit daytime for 24 fictional hours.'}],
 ['Moonlight Orb',{page:83,effect:'Make the area within Very Far range appear as moonlit nighttime for 24 fictional hours.'}],
 ["Psychopomp's Shroud",{page:83,effect:'Place over a recently deceased corpse; its spirit becomes your spectral assistant until next sunrise, then departs with the shroud.'}],
 ['Phial of Deep Ink',{page:83,effect:'Transform into a cephalopod of roughly your size with rubbery skin, soft bones, underwater breathing and eight total limbs for one fictional hour.'}],
 ["Mesmer's Tonic",{page:83,until:'rest',effect:'Until your next rest, hear only the surface thoughts of creatures within Very Close range.'}],
 ['Formoid Serum',{page:83,until:'scene',effect:'Become a swarm of 16 million ants until the end of the scene; retain access to equipment, loot and features.'}],
 // SRD p. 83: a tier bonus applies to both damage thresholds until scene end.
 ['Steelskin Salve',{page:83,until:'scene',thresholdBonus:'tier',effect:'Gain a bonus to both damage thresholds equal to your tier until the end of the scene.'}],
 // SRD p. 83: heat immunity is a fictional permission, not blanket magic immunity.
 ['Salamander Salve',{page:83,until:'rest',effect:'Become immune to heat until your next rest.'}],
 // SRD p. 83: expire on a real HP mark, not an attack or Armor mark.
 // SRD pp. 48,50,83: a successful attack consumes the Proficiency bonus.
 ["Demiurge's Draught",{page:83,until:'successful_attack',successProficiencyBonus:1,effect:'Gain +1 Proficiency for your next successful attack roll.'}],
 // SRD p. 83: refresh rest-limited features, not the rest itself.
 // SRD pp. 53,83: capture the effective Instinct at ingestion, with
 // the printed minimum, and apply signed trait changes until rest/death.
 ["Berserker's Brew",{page:83,until:'rest_or_death_move',scaledTrait:'instinct',minimumScale:1,traitDeltas:{strength:1,finesse:-1,knowledge:-1},effect:'Gain a bonus to Strength and a penalty to Finesse and Knowledge equal to your Instinct (minimum 1) until you make a death move or your next rest.'}],
 ['Cockerel Claw Tea',{page:83,featureRefresh:'long',effect:'Refresh your features as if you had taken a long rest; no actual rest occurs.'}],
 ['Potion of Vigilance',{page:83,until:'hp_mark',evasionBonus:1,effect:'Gain +1 Evasion until you mark a Hit Point.'}],
 // SRD p. 84: flight and two independent numerical bonuses share scene expiry.
 ['Drakemantle',{page:84,until:'scene',thresholdBonus:5,proficiencyBonus:1,effect:'Gain draconic characteristics, flight, +5 to both damage thresholds and +1 Proficiency until the end of the scene.'}],
 // SRD p. 84: a final Fear action roll ends the Proficiency bonus.
 ['Lionheart Tonic',{page:84,until:'fear_roll',proficiencyBonus:1,effect:'Gain +1 Proficiency until you roll with Fear.'}],
 ['Quintessential Severant',{page:84,effect:'Cut one magical or metaphysical bond, then the blade shatters.'}],
 ["Necroprancer's Bell",{page:84,effect:'Break against the ground to summon a skeletal steed that serves you until next sunrise.'}]
]);
// Veiled City Modern Equipment, Consumables and field gear:
// Red Thread Kit and Veil Chalk grant advantage on a single relevant roll.
// SRD p. 49: ordinary advantage; no extra die family, charge, or resource cost.
// The GM adjudicates whether the declared task is the printed use.
const contextualRollProfiles=new Map([
 ['Red Thread Kit',{category:'item',task:'Construct or identify a sympathetic link during a ritual.'}],
 ['Veil Chalk',{category:'item',task:'Create a temporary threshold, circle, or occult boundary.'}]
]);
// Veiled City content/PLAYER/MODERN_EQUIPMENT.md, Modern Weapons:
// Breaching (Fire Axe) and Concealable (Compact Pistol). SRD p. 49:
// these are ordinary Advantage on a specific task, not attack bonuses.
// The item must be carried; hiding a weapon does not require wielding it.
// The GM qualifies actual use of the axe, without granting a combat equip.
const contextualWeaponTasks=new Map([
 ['Breaching','use it against a mundane door or barrier (not a magical barrier or creature attack).'],
 ['Concealable','hide this weapon during a routine search (not evade all detection or make an attack).']
]);
export function contextualWeaponRollProfile(name){
 const source=inventoryExchangeCatalog(name);
 if(source?.category!=='weapon'||source.house!=='content/PLAYER/MODERN_EQUIPMENT.md'||source.features?.length!==1||!contextualWeaponTasks.has(source.features[0]))return null;
 return {category:'weapon',task:contextualWeaponTasks.get(source.features[0]),feature:source.features[0],source};
}
// The GM selects the exact carried instance from the declaration's meaning;
// a display-name mention is neither required nor authority.
export function equipmentContextualRollOptions(inventory){
 if(!Array.isArray(inventory))return [];
 return inventory.flatMap(item=>{
  const profile=contextualRollProfiles.get(normalize(item?.name))??contextualWeaponRollProfile(item?.name);
  if(!profile||item.category!==profile.category||typeof item.id!=='string'||!item.id||inventory.filter(v=>v?.id===item.id).length!==1||item.storage||item.disposition||item.active===false||!Number.isSafeInteger(item.quantity??1)||(item.quantity??1)<1)return [];
  if(profile.category==='weapon'&&(!printedWeaponFeatureDeclarationsMatch(item,profile.source)||['tier','weapon_slot','hands','trait','range','damage_die','damage_modifier','damage_type'].some(k=>item[k]!==profile.source[k])))return [];
  return [{itemId:item.id,name:normalize(item.name),task:profile.task,advantage:1,...(profile.feature?{feature:profile.feature}:{}),house:profile.category==='weapon'?'content/PLAYER/MODERN_EQUIPMENT.md':'content/PLAYER/MODERN_EQUIPMENT.md#consumables-and-field-gear'}];
 });
}
const normalize=v=>typeof v==='string'?v.replace(/[\u2018\u2019]/g,"'").trim():null;
export const narrativeEquipmentProfile=name=>{
 const normalized=normalize(name),p=profiles.get(normalized);
 if(p)return {...p,house:'content/PLAYER/MODERN_EQUIPMENT.md#consumables-and-field-gear'};
 const srd=srdProfiles.get(normalized);
 if(srd){
  const source=inventoryExchangeCatalog(normalized);
  if(source?.category!=='consumable'||source.page!==srd.page)throw Error('Exact printed consumable source required');
  return {category:'consumable',consume:true,...structuredClone(srd)};
 }
 // SRD 2.0 pp. 75-79: reusable fiction-only loot reads the catalog
 // fiction_permission descriptor; nothing is consumed and the GM adjudicates.
 const loot=inventoryExchangeCatalog(normalized),permission=equipmentFictionPermission(loot);
 if(permission)return {category:'item',consume:false,page:loot.page,effect:permission.text};
 return narrativeWeaponProfile(name);
};
// SRD pp. 50,53,83-84: capture the printed amount using the level at use.
export function equipmentAttributeBonuses(profile,level,traitBasis){
 if(!profile?.thresholdBonus&&!profile?.proficiencyBonus&&!profile?.evasionBonus&&!profile?.traitDeltas)return [];
 // SRD p. 83: source-defined signed trait multipliers use the verified
 // effective attribute captured at activation; no ongoing model calculation.
 let traits=[];
 if(profile.traitDeltas){
  if(profile.scaledTrait&&(!Number.isSafeInteger(traitBasis)||!Number.isSafeInteger(profile.minimumScale)))throw Error('Exact scaled equipment attribute required');
  const scale=profile.scaledTrait?Math.max(traitBasis,profile.minimumScale):1;
  traits=Object.entries(profile.traitDeltas).map(([attribute,multiplier])=>{
   const amount=multiplier*scale;
   if(!Number.isSafeInteger(multiplier)||!Number.isSafeInteger(amount))throw Error('Exact scaled equipment trait amount required');
   return {attribute,amount};
  });
 }

 if(!Number.isSafeInteger(level)||level<1||level>10)throw Error('Exact level required for equipment attribute bonus');
 return [...(profile.thresholdBonus?[{attribute:'thresholds',amount:profile.thresholdBonus==='tier'?tierForLevel(level):profile.thresholdBonus}]:[]),
  ...(profile.proficiencyBonus?[{attribute:'proficiency',amount:profile.proficiencyBonus}]:[]),
  ...(profile.evasionBonus?[{attribute:'evasion',amount:profile.evasionBonus}]:[]),...traits];
}
export const mentionsEquipment=(text,name)=>typeof text==='string'&&typeof name==='string'&&normalize(text).toLowerCase().includes(normalize(name).toLowerCase());
export function planNarrativeEquipmentUse(inventory,itemId,declaration,sourceRef=null){
 const rows=inventory.filter(v=>v?.id===itemId),item=rows[0],profile=narrativeEquipmentProfile(item?.name);
 if(rows.length!==1||!profile||item.category!==profile.category||item.storage||item.disposition||item.active===false||typeof declaration!=='string'||!declaration.trim()||!Number.isSafeInteger(item.quantity??1)||(item.quantity??1)<1)throw Error('Exact carried narrative equipment and declaration required');
 // SRD pp. 55,58,61,65: use only the actual carried, equipped printed weapon.
 if(profile.category==='weapon'){
  const source=inventoryExchangeCatalog(item.name);
  if(item.equipped!==true||['tier','weapon_slot','hands','trait','range','damage_die','damage_modifier','damage_type'].some(k=>item[k]!==source[k])||(!printedWeaponFeatureDeclarationsMatch(item,source)||!profile.manifestWeapon&&JSON.stringify(item.features??[])!==JSON.stringify(source.features)))throw Error('Exact equipped narrative weapon required');
 }
 const quantity=item.quantity??1;
 if(profile.consume){
  const stacks=inventory.filter(v=>normalize(typeof v==='string'?v:v?.name)===normalize(item.name)&&!v?.storage&&!v?.disposition);
  if(stacks.some(v=>v?.category!=='consumable'||typeof v.id!=='string'||!Number.isSafeInteger(v.quantity)||v.quantity<1||inventory.filter(other=>other?.id===v.id).length!==1)||stacks.reduce((sum,v)=>sum+v.quantity,0)>5)throw Error('Verified carried consumable quantity required');
 }
 // Deployment is not destruction: the applied unit is no longer carried.
 if(profile.deploy&&typeof sourceRef!=='string')throw Error('Exact deployment source required');
 const deploymentId=profile.deploy?'deployed:'+createHash('sha256').update(JSON.stringify([itemId,sourceRef])).digest('hex'):null;
 if(deploymentId&&inventory.some(v=>v?.id===deploymentId))throw Error('Deployment already recorded');
 const remaining=quantity-Number(Boolean(profile.consume||profile.deploy));
 const inventoryAfter=profile.consume||profile.deploy?inventory.flatMap(v=>v!==item?[v]:[...(remaining?[{...v,quantity:remaining}]:[]),...(deploymentId?[{...v,id:deploymentId,quantity:1,disposition:'deployed'}]:[])]):inventory;
 return {inventoryAfter,fieldUse:{itemId,name:item.name,...profile,remaining,declaration,...(deploymentId?{deploymentId}:{})}};
}
