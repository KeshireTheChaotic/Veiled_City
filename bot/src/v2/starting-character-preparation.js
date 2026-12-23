// Source-backed creation preparation; no automatic owner selection or gameplay.
import {startingCharacterTerms,startingInventoryChoice} from './starting-character-terms.js';
import {prepareNativeCharacterSheet} from './native-campaign-repository.js';
import {armorProfile,armorStats} from './rules/srd-armor-profiles.js';
import {weaponStaticAttributes} from './rules/weapon-static-attributes.js';
import {TRAITS} from '../character-system.js';
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
export function prepareStartingCharacter(packet){
 if(!exact(packet,'character,schema')||packet.schema!=='veilkeeper-native-starting-character-v1'||!packet.character||typeof packet.character!=='object'||Array.isArray(packet.character))throw Error('Current native starting-character packet required');
 const d=structuredClone(packet.character);
 if(['resources','evasion','thresholds','proficiency','level','advancement_state','multiclass','subclass_rank'].some(k=>Object.hasOwn(d,k)))throw Error('Starting mechanics are source-derived, not packet overrides');
 if(!Array.isArray(d.inventory)||!Array.isArray(d.domain_cards)||!d.traits||Object.keys(d.traits).length!==6||TRAITS.some(k=>!Number.isSafeInteger(d.traits[k])))throw Error('Explicit starting choices required');
 const terms=startingCharacterTerms(d);
 const inventory=d.inventory.map(startingInventoryChoice);
 // SRD p.5: basic supplies and one handful of gold are fixed starting grants,
 // not a discretionary award. Modern substitutions remain explicit choices.
 for(const name of ['Torch','50 feet of rope','Basic supplies'])if(!inventory.some(i=>i.name===name))inventory.push(startingInventoryChoice({name,quantity:1,equipped:false},inventory.length));
 const armor=inventory.filter(i=>i.category==='armor'&&i.equipped===true);
 const profile=armor.length===1&&armorProfile(armor[0]);
 if(!profile)throw Error('Exact supported starting Armor choice required');
 const mods=weaponStaticAttributes(inventory,1),traits=Object.fromEntries(TRAITS.map(k=>[k,d.traits[k]+(profile.traits?.[k]??0)+(mods.traits[k]??0)]));
 const defense=armorStats(profile,1,{...d,level:1,traits,inventory});
 const cards=d.domain_cards.map(v=>{if(!exact(v,'domain,name'))throw Error('Explicit domain card choice required');return {...v,active:true};});
 const sheet={...d,level:1,traits,inventory,domain_cards:cards,proficiency:1,evasion:terms.evasion+profile.evasion+mods.evasion,thresholds:defense.thresholds,resources:{hp:{current:0,max:terms.hp},stress:{current:0,max:terms.stress},hope:2,hope_max:6,armor:{current:0,max:defense.slots},gold:{handfuls:1,bags:0,chests:0}}};
 const prepared=prepareNativeCharacterSheet(sheet);
 return Object.freeze({...prepared,packetHash:hash(packet)});
}
