// Rule reference (native audit):
// SRD 2.0 pp. 55-65: primary weapon tables (printed alternate/Quick/throw profiles)
// pp. 66-69: secondary weapons where applicable.
// SRD 2.0 equipment tables, pp. 56–68. Only the printed base profile
// qualifies an alternate. Alternate modes never alter the equipped item.
const tiers=['','Improved ','Advanced ','Legendary '];
const die=(sides,bonus)=>'d'+sides+(bonus?'+'+bonus:'');
// SRD 2.0 pp. 56-59, 61-63, 65, 68: printed Versatile profiles.
const profiles=new Map([
 ...tiers.map((prefix,i)=>[prefix+'Whipsword',['Finesse','Very Close',die(8,i*3),'physical','Finesse','Melee',die(10,i*3)]]),
 ...tiers.map((prefix,i)=>[prefix+'Casting Dagger',['Instinct','Close',die(6,i*3),'magic','Instinct','Melee',die(8,i*3)]]),
 ...tiers.map((prefix,i)=>[prefix+'Scepter',['Presence','Far',die(6,i*3),'magic','Presence','Melee',die(8,[0,3,4,6][i])]]),
 ['Casting Sword',['Strength','Melee','d10+4','magic','Knowledge','Far','d6+3']],
 ['Spiked Bow',['Agility','Very Far','d6+7','physical','Agility','Melee','d10+5']],
 // SRD p. 63: Gunblade explicitly changes magic ranged damage to physical melee damage.
 ['Gunblade',['Agility','Far','d6+6','magic','Agility','Melee','d8+6','physical']],
 ['War Dart',['Agility','Far','d6+5','physical','Agility','Melee','d8+5']],
 ['Hand Sling',['Finesse','Very Far','d6+4','physical','Finesse','Close','d8+4']],
]);

export function alternateWeaponProfile(weapon){
 const printed=profiles.get(weapon?.name);
 if(!printed)return null;
 const [baseTrait,baseRange,baseDamage,damageType,trait,range,damage,alternateType=damageType]=printed;
 if(weapon.trait!==baseTrait||weapon.range!==baseRange||weapon.damage!==baseDamage||weapon.damageType!==damageType)return null;
 return {...weapon,trait,range,damage,damageType:alternateType};
}
