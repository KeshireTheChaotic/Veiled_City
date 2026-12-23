// SRD 2.0 pp. 75-77: item recipes use one downtime move and the printed
// ingredient or Stress cost. SRD pp. 52, 80: rest moves and consumable capacity.
import {createHash} from 'node:crypto';
import {isRestEquipmentSelection,planRestEquipmentSelection} from './rest-equipment-selection.js';
import {inventoryExchangeCatalog} from './inventory-catalog.js';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
const recipes=new Map([
 ['Minor Stamina Potion Recipe',{page:75,output:'Minor Stamina Potion',materials:['bone','creature bone','bone of a creature']}],
 ['Minor Health Potion Recipe',{page:76,output:'Minor Health Potion',materials:['vial of blood']}],
 ['Vial of Darksmoke Recipe',{page:76,output:'Vial of Darksmoke',stress:1}],
 ['Mythic Dust Recipe',{page:77,output:'Mythic Dust',materials:['handful of fine gold dust','fine gold dust']}]
]);
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const carried=v=>v&&typeof v==='object'&&id(v.id)&&!v.storage&&!v.disposition&&Number.isSafeInteger(v.quantity??1)&&(v.quantity??1)>0;
const material=(item,recipe)=>carried(item)&&item.category==='mundane'&&recipe.materials?.includes(item.name?.trim().toLowerCase());
export const isCraftMove=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')==='ingredientItemId,kind,recipeItemId'&&v.kind==='craft'&&id(v.recipeItemId)&&(v.ingredientItemId===null||id(v.ingredientItemId));
export function availableRestRecipes(inventory=[]){
 return inventory.filter(v=>carried(v)&&v.category==='item'&&recipes.has(v.name)).map(v=>{
  const r=recipes.get(v.name);
  return {recipeItemId:v.id,name:v.name,output:r.output,stress:r.stress??0,ingredients:r.materials?inventory.filter(i=>material(i,r)).map(i=>({id:i.id,name:i.name,quantity:i.quantity??1})):[]};
 });
}
// SRD pp. 81-82: Sweet Moss is consumed during a rest; Pipeweed
// accompanies Clear Stress during a short rest. Neither spends a downtime move.
const supplements=new Map([
 // SRD pp. 52,81: full-night sleep is the owner's long-rest supplement,
 // with Stress cleared on waking, not on selecting the item.
 ['Sleeping Sap',{page:81,resources:['stress'],requiredRest:'long',clearOnCompletion:true,completion:'full_nights_sleep'}],
 ['Sweet Moss',{page:81,resources:['hp','stress'],sides:10}],['Pipeweed',{page:82,resources:['stress'],shortOnly:true,partyClear:1}],
 // Veiled City Modern Equipment / Mnemonic Gum: chew during a rest;
 // SRD pp. 52, 81-82: a rest consumable is not a downtime move.
 ['Mnemonic Gum',{house:'content/PLAYER/MODERN_EQUIPMENT.md#consumables-and-field-gear',resources:['conversation'],retainNext:'short_conversation',until:'long_rest'}]]);
export const isRestItem=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')==='itemId,kind,resource'&&v.kind==='rest_item'&&id(v.itemId)&&['hp','stress','conversation'].includes(v.resource);
export const isRestInventoryChoice=v=>isCraftMove(v)||isRestItem(v)||isRestEquipmentSelection(v);
export const countRestMoves=moves=>moves.filter(v=>!isRestItem(v)&&!isRestEquipmentSelection(v)).length;
export function availableRestItems(inventory=[],restKind=null){return inventory.filter(v=>carried(v)&&v.category==='consumable'&&supplements.has(v.name)&&(!restKind||!supplements.get(v.name).requiredRest||supplements.get(v.name).requiredRest===restKind)).map(v=>({itemId:v.id,name:v.name,quantity:v.quantity??1,...supplements.get(v.name)}));}
// SRD pp. 52,81: a rest supplement not yet consumed at settlement
// cannot grant a full-night outcome when the long rest is interrupted.
export function effectiveRestMoves(moves,inventory,restKind){
 return moves.filter(move=>isRestEquipmentSelection(move)?restKind==='long':!isRestItem(move)||!supplements.get(inventory.find(v=>v?.id===move.itemId)?.name)?.requiredRest||supplements.get(inventory.find(v=>v?.id===move.itemId)?.name).requiredRest===restKind);
}
export function planRestRecipes({campaignId,actorId,restRef,moves,inventory,stress,level,restKind}){
 if(!moves.some(isRestInventoryChoice))return null;
 let current=structuredClone(inventory),remaining=stress.current;
 const crafts=[],uses=[],selections=[],seen=new Set();let pipeweed=0;
 for(const [index,move] of moves.entries()){
  // SRD p.52: short rest clears at least 1+tier, long rest clears all.
  // Preflight against guaranteed recovery before claiming the rest dice.
  if(move==='stress'){remaining=restKind==='long'?0:Math.max(0,remaining-1-tierForLevel(level));continue;}
  if(isRestEquipmentSelection(move)){const plan=planRestEquipmentSelection(current,move,level,restKind,seen);current=plan.inventoryAfter;selections.push(plan.selection);continue;}
  if(isRestItem(move)){
   const items=current.filter(v=>v?.id===move.itemId),item=items[0],effect=supplements.get(item?.name);
   if(items.length!==1||!carried(item)||item.category!=='consumable'||!effect?.resources.includes(move.resource))throw Error('Exact carried rest consumable required');
   // Every selected dose records its printed permission; SRD p. 53 stacking
   // remains unchanged. No recovery or dice are granted by conversation retention.
   if(effect.requiredRest&&effect.requiredRest!==restKind)throw Error('Rest consumable requires '+effect.requiredRest+' rest');
   if(effect.shortOnly&&(restKind!=='short'||++pipeweed>moves.filter(v=>v==='stress').length))throw Error('Pipeweed requires a chosen short-rest Clear Stress move per use');
   current=current.flatMap(v=>v===item?(v.quantity??1)>1?[{...v,quantity:v.quantity-1}]:[]:[v]);
   uses.push({moveIndex:index,itemId:item.id,name:item.name,resource:move.resource,...effect});
   if(effect.sides&&move.resource==='stress')remaining=Math.max(0,remaining-1);
   continue;
  }
  if(!isCraftMove(move))continue;
  const recipe=current.filter(v=>v?.id===move.recipeItemId),r=recipes.get(recipe[0]?.name);
  if(recipe.length!==1||!carried(recipe[0])||recipe[0].category!=='item'||!r)throw Error('Exact owned printed recipe required');
  if(r.stress){
   if(move.ingredientItemId!==null||remaining+r.stress>stress.max)throw Error('Printed crafting Stress cost must be affordable in move order');
   remaining+=r.stress;
  }else{
   const items=current.filter(v=>v?.id===move.ingredientItemId),ingredient=items[0];
   if(items.length!==1||!material(ingredient,r))throw Error('Exact owned recipe ingredient required');
   current=current.flatMap(v=>v===ingredient?(v.quantity??1)>1?[{...v,quantity:v.quantity-1}]:[]:[v]);
  }
  const source=inventoryExchangeCatalog(r.output);
  if(source?.category!=='consumable')throw Error('Printed crafted consumable missing from catalog');
  const count=current.filter(v=>carried(v)&&v.name===r.output).reduce((n,v)=>n+(v.quantity??1),0);
  if(count>=5)throw Error('Carried consumable limit reached');
  const outputId='crafted:'+createHash('sha256').update(JSON.stringify([campaignId,actorId,restRef,index])).digest('hex');
  if(current.some(v=>v?.id===outputId))throw Error('Crafted item identity conflict');
  current.push({id:outputId,name:r.output,category:'consumable',quantity:1});
  crafts.push({moveIndex:index,recipeItemId:move.recipeItemId,ingredientItemId:move.ingredientItemId,outputId,output:r.output,stress:r.stress??0,page:r.page});
 }
 return {inventoryAfter:current,crafts,...(uses.length?{uses}:{}),...(selections.length?{selections}:{})};
}
