// Rule reference (native audit):
// SRD 2.0 pp. 55-65: primary weapon tables (printed alternate/Quick/throw profiles)
// pp. 66-69: secondary weapons where applicable.
// Daggerheart SRD 2.0 weapon tables. Each row binds a throw rule to the printed
// item's name, attack trait, reach, damage and type. Mechanics read the rule
// fields rather than dispatching on the item identity.
// SRD pp. 57, 59, 62, 65, 67: Returning uses the printed weapon range.
const returning={feature:'Returning',throwTrait:'Finesse',retention:'returned'};
// SRD pp. 57, 59, 62, 65: Ricochet returns on a throw; ordinary throws retain Very Close reach.
const ricochet={...returning,throwRange:'Very Close',feature:'Ricochet',secondTargetRange:'Very Close'};
const stockpiledKnives={feature:'Stockpiled',throwTrait:'Finesse',throwRange:'Close',retention:'stockpiled'};
const stockpiledJavelins={feature:'Stockpiled',throwTrait:'Agility',throwRange:'Far',retention:'stockpiled'};
// SRD 2.0 pp. 57-59, 61-62, 65-69: Returning, Ricochet, Rebounding and Stockpiled profiles.
const profiles=new Map([
 ['Returning Blade',['Finesse','Close','d8','magic',returning]],
 ['Improved Returning Blade',['Finesse','Close','d8+3','magic',returning]],
 ['Advanced Returning Blade',['Finesse','Close','d8+6','magic',returning]],
 ['Legendary Returning Blade',['Finesse','Close','d8+9','magic',returning]],
 ['Returning Axe',['Agility','Close','d6+4','physical',returning]],
 ['Bladed Star',['Knowledge','Close','d8+7','physical',{...returning,throwRange:'Very Close',feature:'Rebounding',rerollOnMiss:true}]],
 ['Enchanted Chakram',['Finesse','Close','d6+1','magic',ricochet]],
 ['Improved Enchanted Chakram',['Finesse','Close','d6+4','magic',ricochet]],
 ['Advanced Enchanted Chakram',['Finesse','Close','d6+7','magic',ricochet]],
 ['Legendary Enchanted Chakram',['Finesse','Close','d6+10','magic',ricochet]],
 ['Throwing Knives',['Finesse','Melee','d8','physical',stockpiledKnives]],
 ['Improved Throwing Knives',['Finesse','Melee','d8+2','physical',stockpiledKnives]],
 ['Advanced Throwing Knives',['Finesse','Melee','d8+4','physical',stockpiledKnives]],
 ['Legendary Throwing Knives',['Finesse','Melee','d8+6','physical',stockpiledKnives]],
 ['Javelins',['Agility','Very Close','d6+6','physical',stockpiledJavelins]]
]);

/** Null means an ordinary item. False means a known but mismatched profile. */
export function sourcedThrowProfile(weapon){
 const row=profiles.get(weapon.name);
 if(!row)return null;
 const [trait,range,damage,type,rule]=row;
 return weapon.trait===trait&&weapon.range===range&&weapon.damage===damage&&weapon.damageType===type?{...rule,throwRange:rule.throwRange??range}:false;
}
