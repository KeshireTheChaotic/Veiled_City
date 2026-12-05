// Rule reference (native audit):
// SRD 2.0 pp. 80-84: consumables
// pp. 47-50: rolls and resources
// p. 53: spending/stacking.
import {nativeResourcePlan,hopeCapacityPlan,markedSlotRecoveryPlan} from './native-resource-plan.js';
import {parseDice} from './dice.js';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
import {equipmentOperationSource} from '../../frameworks/daggerheart/feature-operation-descriptors.js';
import {inventoryExchangeCatalog} from './inventory-catalog.js';

// Daggerheart SRD 2.0, Consumables. Only immediate owner-pool effects here.
const effects=new Map([
 // SRD 2.0 p. 80: Varik Leaves
 ['Varik Leaves',{hope:2}],
 // SRD 2.0 p. 80: Snap Powder
 ['Snap Powder',{stress:1,hp:-1}],
 // SRD 2.0 p. 80: Armor Stitcher
 ['Armor Stitcher',{selectHope:true}],
 // SRD p. 80: Potion of Stability grants one additional downtime move.
 ['Potion of Stability',{restMoves:1}],
 // SRD 2.0 p. 82: Self-Sewing Thread clears either 1 HP or 2 Armor Slots.
 // Closed selectable recovery descriptors share the ordinary consumable settlement.
 ['Self-Sewing Thread',{selectRecovery:[{choice:1,resource:'hp',amount:1},{choice:2,resource:'armor',amount:2}]}],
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
 // SRD p. 81: the same owner-claimed die can select one of several
 // source-defined outcomes. No independent roll for the scar.
 ['Sun Tree Sap',{dice:'1d6',outcomes:[{faces:[1],scar:1},{faces:[2,3,4],clear:'stress',amount:3},{faces:[5,6],clear:'hp',amount:2}]}],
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
 // SRD p. 82: physical weapon changes type until the owner's next rest.
 ['Chimeric Saliva',{coating:{damageType:'physical',replacementDamageType:'magic',until:'rest'}}],
 // SRD 2.0 p. 83: Midas Flask
 ['Midas Flask',{transmute:true}],
 // SRD 2.0 pp. 53, 83: healing a scar restores a crossed-out Hope slot,
 // not a point of Hope. Use the existing canonical Hope pool.
 ['Snakeskin Spirit',{healScars:1}]
]);
function effectFor(name){
 if(typeof name!=='string')return undefined;
 const normalized=name.replaceAll('’',"'"),previous=effects.get(normalized);
 const row=inventoryExchangeCatalog(normalized);
 const source=row?.name===normalized?equipmentOperationSource(row,'consumable_recovery'):null;
 const descriptor=source?.descriptor;
 // SRD 2.0 pp. 80-81: preserve the projected dice and clear terms of
 // existing requests. Keep the six historical values as compatibility checks.
 if(!descriptor)return previous?.dice&&previous.clear?undefined:previous;
 if(Object.keys(descriptor).length!==3||!['hp','stress'].includes(descriptor.resource)||
  !['1d4','1d4+1','1d4+2'].includes(descriptor.dice)||
  previous&&(previous.clear!==descriptor.resource||previous.dice!==descriptor.dice))throw Error('Exact printed consumable recovery required');
 const {id,itemHash,sourceRevision}=source;
 return {clear:descriptor.resource,dice:descriptor.dice,recoverySource:{id,itemHash,sourceRevision}};
}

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
 if(effect?.restMoves)return {attribute:'downtime_moves',amount:effect.restMoves};
 if(effect?.restTrait)return {attribute:effect.restTrait,amount:1};
 if(!effect?.restEvasion)return null;
 if(!Number.isSafeInteger(level)||level<1||level>10)throw Error('Exact level required for tier-based consumable');
 return {attribute:'evasion',amount:tierForLevel(level),level};
}

export function consumableChoices(name,maxSpend){
 const effect=effectFor(name);
 if(!effect)return [];
 if(effect.selectRecovery)return effect.selectRecovery.map(option=>option.choice);
 return effect.selectHope?Array.from({length:Math.max(0,Math.min(6,maxSpend))},(_,i)=>i+1):[null];
}

// SRD pp. 80, 82: private declaration must identify the printed choice,
// rather than describing all numeric choices as Hope expenditures.
export function consumableChoiceDescription(name,choice){
 const effect=effectFor(name);
 if(choice===null)return '';
 if(effect?.selectHope)return ' and chooses to spend '+choice+' Hope';
 const option=effect?.selectRecovery?.find(option=>option.choice===choice);
 if(!option)throw Error('Exact consumable choice required');
 return ' and chooses to clear '+option.amount+' '+(option.resource==='hp'?'HP':'Armor Slots');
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
 const pools={hp:defenses.hp,stress:life.stress,armor:defenses.armorSlots,hope:{current:hope.hope,max:hope.cap}};
 if(effect.selectRecovery){
  const option=effect.selectRecovery.find(option=>option.choice===amount),pool=pools[option.resource];
  plans[option.resource]=markedSlotRecoveryPlan(pool,option.amount);
 }
 for(const name of effect.clearAll??[])plans[name]=markedSlotRecoveryPlan(pools[name],pools[name].current);
 let roll;
 if(effect.outcomes){
  for(const resource of new Set(effect.outcomes.map(v=>v.clear).filter(Boolean)))nativeResourcePlan(pools[resource],0);
  nativeResourcePlan(pools.hope,0);
  if(rng===undefined)return {plans,draw:{expression:effect.dice,outcomes:structuredClone(effect.outcomes)}};
  roll=parseDice(effect.dice,rng);
  const outcome=effect.outcomes.find(v=>v.faces.includes(roll.total));
  if(!outcome)throw Error('Exact printed consumable die outcome required');
  if(outcome.scar)plans.hopeCap=hopeCapacityPlan(hope.cap,-outcome.scar);
  else plans[outcome.clear]=markedSlotRecoveryPlan(pools[outcome.clear],outcome.amount);
 }else if(effect.dice){
  const pool=pools[effect.gainHope?'hope':effect.clear];
  nativeResourcePlan(pool,0);
  if(rng===undefined)return {plans,draw:{expression:effect.dice,...(effect.gainHope?{gain:'hope',clearAll:effect.clearAll}:{clear:effect.clear})},...(effect.recoverySource?{recoverySource:effect.recoverySource}:{})};
  roll=parseDice(effect.dice,rng);
  if(effect.gainHope)plans.hope=nativeResourcePlan(pool,roll.total,{overflow:'cap'});
  else plans[effect.clear]=markedSlotRecoveryPlan(pool,roll.total);
 }
 if(effect.selectHope){
  plans.hope=nativeResourcePlan({current:hope.hope,max:hope.cap},-amount);
  plans.armor=nativeResourcePlan(defenses.armorSlots,-amount);
 }
 if(effect.hope)plans.hope=nativeResourcePlan({current:hope.hope,max:hope.cap},effect.hope,{overflow:'cap'});
 if(effect.stress)plans.stress=nativeResourcePlan(life.stress,effect.stress);
 if(effect.hp)plans.hp=markedSlotRecoveryPlan(defenses.hp,-effect.hp);

 // SRD pp. 49, 53, 83: six Hope slots, with scars represented by a reduced cap.
 if(effect.healScars){
  nativeResourcePlan(pools.hope,0);
  plans.hopeCap=hopeCapacityPlan(hope.cap,effect.healScars);
 }
 const hopeAfter=plans.hope?.delta||plans.hopeCap?.delta?{...hope,hope:Math.min(plans.hopeCap?.after??hope.cap,plans.hope?.after??hope.hope),...(plans.hopeCap?{cap:plans.hopeCap.after}:{}),revision:hope.revision+1}:hope;
 const lifeAfter=plans.stress?.delta?{...life,stress:{...life.stress,current:plans.stress.after},revision:life.revision+1}:life;
 const defensesAfter=plans.hp?.delta||plans.armor?.delta?{
  ...defenses,hp:plans.hp?{...defenses.hp,current:plans.hp.after}:defenses.hp,
  armorSlots:plans.armor?{...defenses.armorSlots,current:plans.armor.after}:defenses.armorSlots,revision:defenses.revision+1
 }:defenses;
 const traitBonus=consumableTraitBonus(name);
 const restBonus=consumableRestBonus(name,life.level);
 const coating=consumableDamageCoating(name);
 return {plans,after:{life:lifeAfter,defenses:defensesAfter,hope:hopeAfter},...(plans.hopeCap?.after===0?{journeyEnded:true}:{}),...(roll?{roll}:{}),...(traitBonus?{traitBonus}:{}),...(restBonus?{restBonus}:{}),...(coating?{coating}:{}),...(effect.transmute?{transmute:true}:{})};
}
