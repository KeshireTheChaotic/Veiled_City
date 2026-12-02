// Daggerheart SRD 2.0, Armor tables. Each entry is [major, severe, score].
// These families have either no feature or a constant Evasion modifier.
const tiers=['','Improved ','Advanced ','Legendary '];
const profiles=new Map([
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
