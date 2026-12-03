// Daggerheart SRD 2.0 weapon tables. Each row binds a throw rule to the printed
// item's name, attack trait, reach, damage and type. Mechanics read the rule
// fields rather than dispatching on the item identity.
const returning={feature:'Returning',throwTrait:'Finesse',throwRange:'Very Close',retention:'returned'};
const ricochet={...returning,feature:'Ricochet',secondTargetRange:'Very Close'};
const stockpiledKnives={feature:'Stockpiled',throwTrait:'Finesse',throwRange:'Close',retention:'stockpiled'};
const stockpiledJavelins={feature:'Stockpiled',throwTrait:'Agility',throwRange:'Far',retention:'stockpiled'};
const profiles=new Map([
 ['Returning Blade',['Finesse','Close','d8','magic',returning]],
 ['Improved Returning Blade',['Finesse','Close','d8+3','magic',returning]],
 ['Advanced Returning Blade',['Finesse','Close','d8+6','magic',returning]],
 ['Legendary Returning Blade',['Finesse','Close','d8+9','magic',returning]],
 ['Returning Axe',['Agility','Close','d6+4','physical',returning]],
 ['Bladed Star',['Knowledge','Close','d8+7','physical',{...returning,feature:'Rebounding',rerollOnMiss:true}]],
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
 return weapon.trait===trait&&weapon.range===range&&weapon.damage===damage&&weapon.damageType===type?{...rule}:false;
}
