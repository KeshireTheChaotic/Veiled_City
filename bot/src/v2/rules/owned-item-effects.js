// SRD 2.0 pp. 75-76: carried reusable loot effects (Premium Bedroll,
// Phoenix Feather). SRD pp. 52-53: downtime and Avoid Death.
// Exact printed item names select fixed descriptors. No model-supplied
// effects, arbitrary bonuses, equipment mutations or extra dice.
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const profiles=new Map([
 // SRD p. 79: Timekeeper's Pendant, one additional downtime move each rest.
 ["Timekeeper's Pendant",{trigger:'downtime_moves',amount:1}],
 ['Premium Bedroll',{trigger:'completed_rest',resource:'stress',amount:1}],
 ['Phoenix Feather',{trigger:'scar_roll',amount:1,nonstacking:true}],
 // SRD 2.0 p. 78: Reliquary adds +1 to the Hope Die for Risk It All.
 // p. 53: effects stack unless stated otherwise.
 ['Reliquary of the Sightless Saint',{trigger:'risk_hope_die',amount:1}],
 // SRD p. 77: Flickerfly Pendant grants fixed Very Close reach to physical Melee weapons.
 // Several pendants grant the same permission, not successively longer reach.
 ['Flickerfly Pendant',{trigger:'physical_melee_reach',amount:1,nonstacking:true}],
 // SRD pp. 76-77: the six carried trait relics grant +1 to their printed trait.
 ...[['Stride','agility'],['Bolster','strength'],['Control','finesse'],['Attune','instinct'],['Charm','presence'],['Enlighten','knowledge']].map(([name,attribute])=>[name+' Relic',{trigger:'attribute:'+attribute,amount:1,relic:true}])
]);
// SRD p. 76: Corrector Sprite offers one explicit attack advantage
// per short rest (long rests refresh per-rest effects too, p. 52).
const activationProfiles=new Map([['Corrector Sprite',{trigger:'attack',feature:'Corrector Sprite',advantage:1,limit:1,page:76}]]);
// SRD pp. 52, 75-76: derive storage and roll ancestry from the same printed
// activation descriptor; splitting an item stack does not refresh its uses.
export function ownedItemStackActivation(item){
 const p=activationProfiles.get(item?.name);
 return p?ownedItemActivationOptions({inventory:[item]},p.trigger)[0]??null:null;
}
export const qualifiedPassiveItemStack=item=>item?.category==='item'&&profiles.has(item.name)&&!profiles.get(item.name).relic;
export function ownedItemActivationOptions(data,trigger){
 const inventory=Array.isArray(data?.inventory)?data.inventory:[];
 const result=[];
 for(const item of inventory){
  const p=activationProfiles.get(item?.name);
  if(!p||p.trigger!==trigger||item.storage||item.disposition||item.active===false)continue;
  if(item.category!=='item'||typeof item.id!=='string'||!item.id||inventory.filter(v=>v?.id===item.id).length!==1||!Number.isSafeInteger(item.quantity??1)||(item.quantity??1)<1)throw Error('Exact carried activation item required');
  // Use the item stack identity, not a transient inventory hash, for the
  // rest limit. Exact current quantity and identity still bind the roll.
  result.push({ref:'owned-activation:'+hash([item.id,p.feature]),feature:p.feature,name:item.name,advantage:p.advantage,limit:(item.quantity??1)*p.limit,itemHash:hash(item)});
 }
 return result;
}
export function ownedItemEffect(data,trigger){
 const inventory=Array.isArray(data?.inventory)?data.inventory:[];
 const sources=[];
 for(const item of inventory){
  const name=(typeof item==='string'?item:item?.name)?.replace?.(/\u2019/g,"'"),profile=profiles.get(name);
  if(!profile||profile.trigger!==trigger)continue;
  if(typeof item!=='string'){
   if(item.disposition||item.storage||item.active===false||item.category==='consumable'&&name==='Premium Bedroll')continue;
   if((profile.relic||trigger==='downtime_moves'||trigger==='physical_melee_reach')&&item.category!=='item')throw Error('Exact carried reusable item category required');
   if(typeof item.id!=='string'||!item.id||inventory.filter(v=>v?.id===item.id).length!==1)throw Error('Exact owned item identity required');
   if(item.quantity!==undefined&&(!Number.isSafeInteger(item.quantity)||item.quantity<1))throw Error('Exact owned item quantity required');
  }
  sources.push({name,itemHash:hash(item),quantity:typeof item==='string'?1:item.quantity??1});
 }
 if(!sources.length)return null;
 // Phoenix Feather explicitly says at least one; no bonus per feather.
 const amount=sources.some(v=>profiles.get(v.name).nonstacking)?Math.max(...sources.map(v=>profiles.get(v.name).amount)):sources.reduce((sum,v)=>sum+v.quantity*profiles.get(v.name).amount,0);
 if(!Number.isSafeInteger(amount))throw Error('Owned item effect exceeds supported capacity');
 return {trigger,amount,sources};
}

// SRD pp. 4-7, 76-77: sheet modifiers are recorded current totals, just
// as equipped Armor statistics are recorded totals (p. 72). The canonical
// export includes the projected modifiers; subtract the imported carried
// effect and add the current one without counting the same relic twice.
export const traitRelic=name=>profiles.get(name)?.relic===true;
// SRD pp. 76-79: the printed relics explicitly limit the owner to one carried relic.
const relicNames=new Set([...profiles].filter(([,p])=>p.relic).map(([name])=>name).concat(['Honing Relic','Communion Relic',"Augur's Relic"]));
const carried=v=>!v?.storage&&!v?.disposition;
const itemName=v=>(typeof v==='string'?v:v?.name)?.replace?.(/\u2019/g,"'");
function assertRelicLimit(inventory){
 const items=inventory.filter(v=>carried(v)&&relicNames.has(itemName(v)));
 if(items.length>1||items.some(v=>typeof v!=='string'&&(v.quantity??1)!==1))throw Error('Only one carried relic allowed');
}
// SRD p. 77: Honing Relic grants +1 to one owner-selected Experience.
const selectableProfiles=new Map([['Honing Relic',{kind:'experience',amount:1,page:77}]]);
export const selectableOwnedItem=name=>selectableProfiles.has(name);
function selectedItemEffect(inventory){
 assertRelicLimit(inventory);
 const item=inventory.find(v=>carried(v)&&v?.active!==false&&selectableProfiles.has(itemName(v)));
 if(!item||!item.effectSelection)return null;
 const p=selectableProfiles.get(itemName(item)),choice=item.effectSelection;
 if(item.category!=='item'||typeof item.id!=='string'||inventory.filter(v=>v?.id===item.id).length!==1||Object.keys(choice).sort().join(',')!=='kind,name'||choice.kind!==p.kind||typeof choice.name!=='string'||!choice.name.trim())throw Error('Exact owned selectable item effect required');
 return {...p,name:choice.name};
}
export function applyOwnedItemExperienceDeltas(data,bonuses){
 for(const {name,amount} of bonuses){
  const matches=(Array.isArray(data.experiences)?data.experiences:[]).filter(v=>v?.name===name);
  if(matches.length!==1||!Number.isSafeInteger(matches[0].modifier)||!Number.isSafeInteger(matches[0].modifier+amount))throw Error('Exact owned Experience required for selected item effect');
  matches[0].modifier+=amount;
 }
}
export function ownedItemExperienceDeltas(base,current){
 const before=selectedItemEffect(Array.isArray(base)?base:[]),after=selectedItemEffect(Array.isArray(current)?current:[]);
 if(before?.name===after?.name)return [];
 return [...(before?[{name:before.name,amount:-before.amount}]:[]),...(after?[{name:after.name,amount:after.amount}]:[])];
}
export function planOwnedItemSelection(inventory,itemId,selection,data){
 assertRelicLimit(inventory);
 const items=inventory.filter(v=>v?.id===itemId),item=items[0],p=selectableProfiles.get(itemName(item));
 if(items.length!==1||!p||item.category!=='item'||!carried(item)||item.active===false||item.effectSelection!==undefined||typeof selection!=='string'||!selection.trim()||selection.length>100)throw Error('Exact unconfigured owned item and printed selection required');
 const chosen={kind:p.kind,name:selection};
 const inventoryAfter=inventory.map(v=>v===item?{...item,effectSelection:chosen}:v);
 applyOwnedItemExperienceDeltas(structuredClone(data),[{name:selection,amount:p.amount}]);
 return {inventoryAfter,item:{id:item.id,name:item.name},selection:chosen,amount:p.amount,page:p.page};
}
export function ownedItemAttributeDeltas(base,current){
 const original=Array.isArray(base)?base:[],projected=Array.isArray(current)?current:[];
 assertRelicLimit(original);assertRelicLimit(projected);
 const attributes=['agility','strength','finesse','instinct','presence','knowledge'],bonuses=[];
 for(const attribute of attributes){
  const trigger='attribute:'+attribute,before=ownedItemEffect({inventory:original},trigger),after=ownedItemEffect({inventory:projected},trigger);
  if([before,after].some(v=>v&&(v.amount!==1||v.sources.length!==1)))throw Error('Only one carried relic allowed');
  const amount=(after?.amount??0)-(before?.amount??0);
  if(amount)bonuses.push({attribute,amount});
 }
 return bonuses;
}
