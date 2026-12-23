// SRD 2.0 pp. 50,58,67: Parry rolls the equipped weapon's damage dice
// (Proficiency dice, not its flat damage modifier). Every matching actual
// attacker damage face is discarded; the flat modifier and critical bonus
// are not rolled faces. This is a damage-dice transform, not Armor mitigation.
import {createHash} from 'node:crypto';
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from './inventory-catalog.js';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function damageDiceDefenseSources(data){
 const inventory=data?.inventory??[],sources=[];
 for(const item of inventory){
  if(item?.equipped!==true||item.active===false)continue;
  const printed=inventoryExchangeCatalog(item.name);
  if(!printed?.features?.includes('Parry'))continue;
  if(!printedWeaponFeatureDeclarationsMatch(item,printed)||typeof item.id!=='string'||!item.id||inventory.filter(v=>v?.id===item.id).length!==1||inventory.filter(v=>v?.equipped===true&&v.active!==false&&v.weapon_slot===item.weapon_slot).length!==1||
   ['tier','weapon_slot','hands','trait','range','damage_die','damage_modifier','damage_type'].some(k=>item[k]!==printed[k])||!Number.isSafeInteger(data.level)||data.level<1||data.level>10||item.tier>tierForLevel(data.level)||
   !Number.isSafeInteger(data.proficiency)||data.proficiency<0||data.proficiency>50)throw Error('Exact equipped damage-dice defense source required');
  // SRD pp. 50,58,67,81: zero Proficiency rolls no Parry dice.
  if(data.proficiency===0)continue;
  sources.push({feature:'Parry',sourceHash:hash(item),count:data.proficiency,sides:printed.damage_die});
 }
 return sources;
}
export function validDamageDiceDefenseSources(sources){
 return Array.isArray(sources)&&sources.length>0&&sources.length<=2&&new Set(sources.map(s=>s.sourceHash)).size===sources.length&&sources.every(s=>s&&Object.keys(s).sort().join(',')==='count,feature,sides,sourceHash'&&s.feature==='Parry'&&/^[a-f0-9]{64}$/.test(s.sourceHash)&&Number.isSafeInteger(s.count)&&s.count>=1&&s.count<=50&&[6,8].includes(s.sides));
}
export function applyDamageDiceDefense(damage,sources,rng,contributions=damage?.dice?.map(face=>({face,value:face}))){
 if(!validDamageDiceDefenseSources(sources)||!Array.isArray(damage?.dice)||!damage.dice.every(v=>Number.isSafeInteger(v)&&v>0)||!Number.isSafeInteger(damage.total)||typeof rng!=='function')throw Error('Verified incoming damage dice and defense sources required');
 if(!Array.isArray(contributions)||contributions.some(v=>!Number.isSafeInteger(v.face)||v.face<1||!Number.isSafeInteger(v.value)||v.value<1))throw Error('Exact rolled damage contributions required');
 const rolls=sources.map(source=>({source,faces:Array.from({length:source.count},()=>{const face=rng(source.sides);if(!Number.isSafeInteger(face)||face<1||face>source.sides)throw Error('Native defense die out of range');return face;})}));
 const matches=new Set(rolls.flatMap(r=>r.faces)),removed=contributions.filter(v=>matches.has(v.face)),discarded=removed.map(v=>v.face);
 return {...damage,total:Math.max(0,damage.total-removed.reduce((a,b)=>a+b.value,0)),damageDiceDefense:{rolls,discarded}};
}

// SRD pp. 50,58,67 and printed damage features pp. 56-69: match natural
// faces that contribute to damage, including actual bonus dice. A discarded
// lowest Powerful die never contributes; Serrated converts a 1 to 8 damage.
export function peerDamageContributions(damage){
 const kept=damage.dice;
 if(!Array.isArray(kept))throw Error('Exact committed peer damage dice required');
 const raw=damage.rolled?[...damage.rolled]:[...kept];
 if(raw.length===kept.length+1){
  const n=Number(/^([0-9]+)d/.exec(damage.expression)?.[1]);
  if(!Number.isSafeInteger(n)||n<1||n>raw.length)throw Error('Exact extra damage die required');
  raw.splice(raw.indexOf(Math.min(...raw.slice(0,n))),1);
 }
 if(raw.length!==kept.length||raw.some((face,i)=>face!==kept[i]&&!(face===1&&kept[i]===8)))throw Error('Exact retained natural damage dice required');
 const contributions=raw.map((face,i)=>({face,value:kept[i]}));
 for(const bonus of [...(damage.coatings??(damage.coating?[damage.coating]:[])),...(damage.conditionalBonus?[damage.conditionalBonus]:[])]){
  contributions.push({face:bonus.die,value:bonus.die});
 }
 return contributions;
}
