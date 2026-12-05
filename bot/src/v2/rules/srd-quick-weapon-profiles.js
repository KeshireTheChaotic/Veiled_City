// Rule reference (native audit):
// SRD 2.0 pp. 55-65: primary weapon tables (printed alternate/Quick/throw profiles)
// pp. 66-69: secondary weapons where applicable.
// SRD 2.0 primary weapon tables. Each row binds Quick to its printed profile.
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

export function hasQuick(weapon){
 const printed=profiles.get(weapon?.name);
 return !!printed&&weapon.damageType==='physical'&&
  printed[0]===weapon.trait&&printed[1]===weapon.range&&printed[2]===weapon.damage;
}
