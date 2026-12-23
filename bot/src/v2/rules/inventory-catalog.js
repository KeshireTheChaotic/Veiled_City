// SRD 2.0 pp. 55-84; Veiled City content/PLAYER/MODERN_EQUIPMENT.md.
// Shared exact source catalog for acquisition and equipment attachments.
import {readFileSync} from 'node:fs';
const normalize=name=>typeof name==='string'?name.replace(/[\u2018\u2019]/g,"'").trim():null;
const catalog=new Map(JSON.parse(readFileSync(new URL('./srd-inventory-catalog.json',import.meta.url),'utf8')).map(entry=>[entry.name,entry]));
// SRD pp. 75-77: the three printed recipe materials are actual objects,
// not automatic conversions of abstract gold. The GM establishes availability and price.
for(const entry of [{name:'Creature Bone',category:'mundane',page:75},{name:'Vial of Blood',category:'mundane',page:76},{name:'Handful of Fine Gold Dust',category:'mundane',page:77}])if(!catalog.has(entry.name))catalog.set(entry.name,entry);
// Veiled City MODERN_EQUIPMENT.md, Consumables and field gear: exact acquisition
// names. Only explicitly broken, one-use, or ingested items are classified as
// consumable here; other gear retains ordinary item identity. Acquisition does
// not grant an unqualified activation, device effect, or fixed scrip value.
for(const [name,category] of [
 ['Black Salt Ampoule','consumable'],['Silver Nitrate Spray','consumable'],
 ['Cold-Iron Nails','item'],['Emergency Ward Strip','item'],['Ghost Battery','item'],
 ['Burner Phone','mundane'],['Red Thread Kit','item'],["Mourner's Candle",'item'],
 ['Veil Chalk','item'],['Glass Market Scrip','item'],['Mnemonic Gum','consumable'],
 ['Static Coin','item']
])if(!catalog.has(name))catalog.set(name,{name,category,house:'content/PLAYER/MODERN_EQUIPMENT.md'});
export const inventoryExchangeCatalog=name=>{const row=catalog.get(normalize(name));return row?structuredClone(row):null;};

// SRD pp. 55-69, 76-77; Veiled City MODERN_EQUIPMENT.md: the printed
// weapon supplies its base feature even when an import omitted the text.
// A serialized declaration can corroborate, not add an unprinted feature.
// Qualified stones/gems/charms are separate source-bound attachments.
export function printedWeaponFeatureDeclarationsMatch(item,entry=inventoryExchangeCatalog(item?.name)){
 if(!item||entry?.category!=='weapon')return false;
 const features=entry.features??[],declared=item.features;
 if(declared!==undefined&&(!Array.isArray(declared)||new Set(declared).size!==declared.length||declared.some(f=>!features.includes(f))))return false;
 const text=item.feature;
 if(text===undefined||text===null||text===''||['None','-','?'].includes(text))return true;
 return typeof text==='string'&&(text===entry.feature||features.includes(text));
}
