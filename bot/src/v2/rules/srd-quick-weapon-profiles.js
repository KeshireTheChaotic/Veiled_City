// Rule reference (native audit):
// SRD 2.0 pp. 55-65: primary weapon tables (printed alternate/Quick/throw profiles)
// pp. 66-69: secondary weapons where applicable.
// SRD 2.0 primary weapon tables. Each row binds Quick to its printed profile.
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from './inventory-catalog.js';
import {equipmentOperationDescriptor} from '../../frameworks/daggerheart/feature-operation-descriptors.js';
import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const tiers=['','Improved ','Advanced ','Legendary '];
// SRD 2.0 pp. 56-58, 60-61, 63-64: printed Quick profiles.
const profiles=new Map([
 ...tiers.map((prefix,i)=>[prefix+'Katana',['Agility','Melee','d10+'+(3+3*i)]]),
 ...tiers.map((prefix,i)=>[prefix+'Rapier',['Presence','Melee',i?'d8+'+3*i:'d8']]),
 ['Bladed Whip',['Agility','Very Close','d8+3']],
 ['Chained Scythe',['Instinct','Very Close','d10+5']],
 ['Dual-Ended Sword',['Agility','Melee','d10+9']],
 ['Clockwork Crossbow',['Finesse','Far','d6+11']]
]);

function historicalQuick(weapon){
 const printed=profiles.get(weapon?.name);
 return !!printed&&weapon.damageType==='physical'&&
  printed[0]===weapon.trait&&printed[1]===weapon.range&&printed[2]===weapon.damage;
}


// SRD pp.56-65,70: Quick is the same optional one-Stress additional-target
// operation for every source-qualified weapon. No new dice or receipt shape.
export function hasQuick(weapon,sheet){
 const row=inventoryExchangeCatalog(weapon?.name);
 if(row?.category!=='weapon'||row.name!==weapon.name)return false;
 const damage='d'+row.damage_die+(row.damage_modifier>0?'+'+row.damage_modifier:row.damage_modifier<0?String(row.damage_modifier):'');
 if(row.trait!==weapon.trait||row.range!==weapon.range||damage!==weapon.damage||row.damage_type!==weapon.damageType)return false;
 const spec=equipmentOperationDescriptor(row,'additional_attack_target','Quick');
 if(!spec||Object.keys(spec).sort().join()!=='cost,feature,kind,maximumExtraTargets,range'||
  Object.keys(spec.cost??{}).sort().join()!=='amount,resource'||spec.cost.resource!=='stress'||spec.cost.amount!==1||
  spec.maximumExtraTargets!==1||spec.range!=='weapon')return false;
 // Pure request projection is used for persisted payment/receipt compatibility.
 // Live discovery/preparation/settlement additionally supply the actor sheet.
 if(sheet===undefined)return true;
 const inventory=Array.isArray(sheet?.inventory)?sheet.inventory:[];
 if(!weapon.itemHash)return historicalQuick(weapon); // historical text projection; caller validates exact sheet weapon.
 const matching=inventory.filter(item=>item?.equipped===true&&hash(item)===weapon.itemHash);
 const item=matching[0];
 if(matching.length!==1||typeof item.id!=='string'||!item.id||item.id.length>256||
  inventory.filter(v=>v?.id===item.id).length!==1||item.active===false||item.storage||item.disposition||
  !printedWeaponFeatureDeclarationsMatch(item,row))return false;
 const fields=['name','category','tier','hands','weapon_slot','trait','range','damage_die','damage_modifier','damage_type'];
 // SRD pp. 56-65,70: explicitly contradictory provenance is not a
 // historical omission. Reuse the same page/house admission policy as
 // recovery and secondary paid-condition sources.
 const sourceFields=['page','house'];
 if([...fields,...sourceFields].some(k=>Object.hasOwn(item,k)&&item[k]!==row[k]))return false;
 // Only historically qualified profiles may use the pre-existing omission
 // compatibility. New source identities require complete printed metadata.
 return [...fields,...sourceFields.filter(k=>Object.hasOwn(row,k))].every(k=>Object.hasOwn(item,k))||historicalQuick(weapon);
}
