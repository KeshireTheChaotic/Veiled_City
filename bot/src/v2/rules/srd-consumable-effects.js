// Rule reference (native audit):
// SRD 2.0 pp. 80-84: consumables
// pp. 47-50: rolls and resources
// p. 53: spending/stacking.
import {nativeResourcePlan} from './native-resource-plan.js';
import {parseDice} from './dice.js';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';

// Daggerheart SRD 2.0, Consumables. Only immediate owner-pool effects here.
const effects=new Map([
 // SRD 2.0 p. 80: Varik Leaves
 ['Varik Leaves',{hope:2}],
 // SRD 2.0 p. 80: Snap Powder
 ['Snap Powder',{stress:1,hp:-1}],
 // SRD 2.0 p. 80: Armor Stitcher
 ['Armor Stitcher',{selectHope:true}],
 // SRD 2.0 p. 80: Minor Health Potion
 ['Minor Health Potion',{clear:'hp',dice:'1d4'}],
 // SRD 2.0 p. 80: Health Potion
 ['Health Potion',{clear:'hp',dice:'1d4+1'}],
 // SRD 2.0 p. 81: Major Health Potion
 ['Major Health Potion',{clear:'hp',dice:'1d4+2'}],
 // SRD 2.0 p. 80: Minor Stamina Potion
 ['Minor Stamina Potion',{clear:'stress',dice:'1d4'}],
 // SRD 2.0 p. 80: Stamina Potion
 ['Stamina Potion',{clear:'stress',dice:'1d4+1'}],
 // SRD 2.0 p. 81: Major Stamina Potion
 ['Major Stamina Potion',{clear:'stress',dice:'1d4+2'}],
 // SRD 2.0 p. 81: Feast of Xuria
 ['Feast of Xuria',{clearAll:['hp','stress'],gainHope:true,dice:'1d4'}],
 // SRD 2.0 p. 83: Godling's Pomelo
 ["Godling's Pomelo",{clearAll:['hp','stress']}],
 // SRD 2.0 p. 80: Stride Potion
 ['Stride Potion',{trait:'agility'}],
 // SRD 2.0 p. 80: Bolster Potion
 ['Bolster Potion',{trait:'strength'}],
 // SRD 2.0 p. 80: Control Potion
 ['Control Potion',{trait:'finesse'}],
 // SRD 2.0 p. 80: Attune Potion
 ['Attune Potion',{trait:'instinct'}],
 // SRD 2.0 p. 80: Charm Potion
 ['Charm Potion',{trait:'presence'}],
 // SRD 2.0 p. 80: Enlighten Potion
 ['Enlighten Potion',{trait:'knowledge'}],
 // SRD 2.0 p. 80: Major trait potions change the trait until the next rest.
 ...[['Stride','agility'],['Bolster','strength'],['Control','finesse'],
  ['Attune','instinct'],['Charm','presence'],['Enlighten','knowledge']]
  .map(([name,trait])=>['Major '+name+' Potion',{restTrait:trait}]),
 // SRD 2.0 p. 84: Featherstep Potion grants Evasion equal to tier until rest.
 ['Featherstep Potion',{restEvasion:true}],
 // SRD 2.0 p. 80: Grindletooth Venom
 ['Grindletooth Venom',{coating:{damageType:'physical',sides:6}}],
 // SRD 2.0 p. 80: Improved Grindletooth Venom
 ['Improved Grindletooth Venom',{coating:{damageType:'physical',sides:8}}],
 // SRD 2.0 p. 81: Redthorn Saliva
 ['Redthorn Saliva',{coating:{damageType:'physical',sides:12}}],
 // SRD 2.0 p. 81: Mythic Dust
 ['Mythic Dust',{coating:{damageType:'magic',sides:12}}],
 // SRD 2.0 p. 83: Midas Flask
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

export function consumableRestBonus(name,level){
 const effect=effectFor(name);
 if(effect?.restTrait)return {attribute:effect.restTrait,amount:1};
 if(!effect?.restEvasion)return null;
 if(!Number.isSafeInteger(level)||level<1||level>10)throw Error('Exact level required for tier-based consumable');
 return {attribute:'evasion',amount:tierForLevel(level),level};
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
 // SRD 2.0 pp. 53, 80–81: a character can wake from Avoid Death after a
 // long rest without clearing HP. An already recovered character can use
 // an owned consumable, including the printed healing effects.
 const hp=defenses.hp,stoodUp=life.status==='active'&&life.deathState?.status==='recovered';
 if(hope.cap<1||hope.cap>6||![hp.current,hp.max].every(Number.isSafeInteger)||
  hp.max<1||hp.max>12||hp.current<0||hp.current>hp.max||hp.current===hp.max&&!stoodUp)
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
 const restBonus=consumableRestBonus(name,life.level);
 const coating=consumableDamageCoating(name);
 return {plans,after:{life:lifeAfter,defenses:defensesAfter,hope:hopeAfter},...(roll?{roll}:{}),...(traitBonus?{traitBonus}:{}),...(restBonus?{restBonus}:{}),...(coating?{coating}:{}),...(effect.transmute?{transmute:true}:{})};
}
