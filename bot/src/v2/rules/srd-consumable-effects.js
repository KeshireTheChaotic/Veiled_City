import {nativeResourcePlan} from './native-resource-plan.js';
import {parseDice} from './dice.js';

// Daggerheart SRD 2.0, Consumables. Only immediate owner-pool effects here.
const effects=new Map([
 ['Varik Leaves',{hope:2}],
 ['Snap Powder',{stress:1,hp:-1}],
 ['Armor Stitcher',{selectHope:true}],
 ['Minor Health Potion',{clear:'hp',dice:'1d4'}],
 ['Health Potion',{clear:'hp',dice:'1d4+1'}],
 ['Major Health Potion',{clear:'hp',dice:'1d4+2'}],
 ['Minor Stamina Potion',{clear:'stress',dice:'1d4'}],
 ['Stamina Potion',{clear:'stress',dice:'1d4+1'}],
 ['Major Stamina Potion',{clear:'stress',dice:'1d4+2'}],
 ['Feast of Xuria',{clearAll:['hp','stress'],gainHope:true,dice:'1d4'}],
 ["Godling's Pomelo",{clearAll:['hp','stress']}],
 ['Stride Potion',{trait:'agility'}],
 ['Bolster Potion',{trait:'strength'}],
 ['Control Potion',{trait:'finesse'}],
 ['Attune Potion',{trait:'instinct'}],
 ['Charm Potion',{trait:'presence'}],
 ['Enlighten Potion',{trait:'knowledge'}],
 ['Grindletooth Venom',{coating:{damageType:'physical',sides:6}}],
 ['Improved Grindletooth Venom',{coating:{damageType:'physical',sides:8}}],
 ['Redthorn Saliva',{coating:{damageType:'physical',sides:12}}],
 ['Mythic Dust',{coating:{damageType:'magic',sides:12}}],
 ['Midas Flask',{transmute:true}]
]);
const effectFor=name=>typeof name==='string'?effects.get(name.replaceAll('’',"'")):undefined;

export const transmutationConsumable=name=>effectFor(name)?.transmute===true;

export function consumableDamageCoating(name){
 const coating=effectFor(name)?.coating;
 return coating?{...coating}:null;
}

export function consumableTraitBonus(name){
 const trait=effectFor(name)?.trait;
 return trait?{trait,amount:1}:null;
}

export function consumableChoices(name,maxSpend){
 const effect=effectFor(name);
 if(!effect)return [];
 return effect.selectHope?Array.from({length:Math.max(0,Math.min(6,maxSpend))},(_,i)=>i+1):[null];
}

export function planConsumable(name,amount,pc,rng){
 const effect=effectFor(name);
 if(!effect||!consumableChoices(name,Math.min(pc.hope.hope,pc.defenses.armorSlots.current)).includes(amount))
  throw Error('Exact supported consumable and owner amount required');
 const {hope,life,defenses}=pc;
 if(hope.cap<1||hope.cap>6||defenses.hp.max<1||defenses.hp.max>12||defenses.hp.current>=defenses.hp.max)
  throw Error('Current living PC and native resource capacities required');
 const plans={};
 const pools={hp:defenses.hp,stress:life.stress,hope:{current:hope.hope,max:hope.cap}};
 for(const name of effect.clearAll??[])plans[name]=nativeResourcePlan(pools[name],-pools[name].current);
 let roll;
 if(effect.dice){
  const pool=pools[effect.gainHope?'hope':effect.clear];
  nativeResourcePlan(pool,0);
  if(rng===undefined)return {plans,draw:{expression:effect.dice,...(effect.gainHope?{gain:'hope',clearAll:effect.clearAll}:{clear:effect.clear})}};
  roll=parseDice(effect.dice,rng);
  if(effect.gainHope)plans.hope=nativeResourcePlan(pool,roll.total,{overflow:'cap'});
  else plans[effect.clear]=nativeResourcePlan(pool,-Math.min(pool.current,roll.total));
 }
 if(effect.selectHope){
  plans.hope=nativeResourcePlan({current:hope.hope,max:hope.cap},-amount);
  plans.armor=nativeResourcePlan(defenses.armorSlots,-amount);
 }
 if(effect.hope)plans.hope=nativeResourcePlan({current:hope.hope,max:hope.cap},effect.hope,{overflow:'cap'});
 if(effect.stress)plans.stress=nativeResourcePlan(life.stress,effect.stress);
 if(effect.hp)plans.hp=nativeResourcePlan(defenses.hp,-Math.min(defenses.hp.current,-effect.hp));

 const hopeAfter=plans.hope?.delta?{...hope,hope:plans.hope.after,revision:hope.revision+1}:hope;
 const lifeAfter=plans.stress?.delta?{...life,stress:{...life.stress,current:plans.stress.after},revision:life.revision+1}:life;
 const defensesAfter=plans.hp?.delta||plans.armor?.delta?{
  ...defenses,hp:plans.hp?{...defenses.hp,current:plans.hp.after}:defenses.hp,
  armorSlots:plans.armor?{...defenses.armorSlots,current:plans.armor.after}:defenses.armorSlots,revision:defenses.revision+1
 }:defenses;
 const traitBonus=consumableTraitBonus(name);
 const coating=consumableDamageCoating(name);
 return {plans,after:{life:lifeAfter,defenses:defensesAfter,hope:hopeAfter},...(roll?{roll}:{}),...(traitBonus?{traitBonus}:{}),...(coating?{coating}:{}),...(effect.transmute?{transmute:true}:{})};
}
