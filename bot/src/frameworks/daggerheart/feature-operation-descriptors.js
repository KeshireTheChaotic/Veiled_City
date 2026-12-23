/** Source-pinned declarative operations, beneath existing actor/trigger/owner/receipt gates. */
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {nativeArbitrationFailure as fail} from './native-failure.js';
import {nativeModifierPlan,nativeResourcePlan} from './feature-operation-plans.js';
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const data=freeze(JSON.parse(fs.readFileSync(new URL('./native-feature-operations.json',import.meta.url),'utf8')));
if(data.version!==1||new Set(data.entries.map(e=>e.feature)).size!==data.entries.length)throw fail('feature_operation_registry_shape');
export function featureOperationDescriptor(key){return data.entries.find(entry=>entry.feature===key)||null;}
export function requireFeatureOperation(feature,kind){
  const spec=featureOperationDescriptor(feature?.feature_key);
  if(!spec||feature.status!=='supported'||spec.native_handler!==feature.native_handler||spec.source_hash!==feature.source_hash
    ||spec.template_hash!==feature.template_hash||spec.operation.kind!==kind)throw fail('feature_operation_source_changed');
  return spec.operation;
}
export function planFeatureModifier(feature,facts){
  const operation=requireFeatureOperation(feature,'modifier');return nativeModifierPlan(operation.operator,facts);
}
export function planFeatureRecovery(feature,balance,{eligible=true}={}){
  const operation=requireFeatureOperation(feature,'resource_recovery');
  if(operation.resource!=='npc_stress'||!Number.isSafeInteger(operation.amount)||operation.amount<0||typeof eligible!=='boolean')throw fail('feature_recovery_operation_shape');
  return nativeResourcePlan(balance,eligible?-Math.min(balance.current,operation.amount):0);
}


// SRD 2.0 pp.56-65,70-71. The reviewed equipment extension shares the
// packaged operation registry; a descriptor is not an ownership grant.
const equipmentHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const equipmentDefinitions=Object.entries(data.equipment?.definitions??{});
const sourceCache=new Map();
const sourceName=value=>value.replace(/<br>/g,' ').replace(/\*/g,'').replace(/[\u2018\u2019]/g,"'").replace(/\s+/g,' ').trim();
function equipmentSourceMatches(def,row){
 const source=def.source,locator=/^(content\/SRD\/[\w-]+\.md)#page=(\d+)$/.exec(source?.ref??'');
 if(!locator||source.edition!=='Daggerheart SRD 2.0 (2026-08-25)'||Number(locator[2])!==row.page)return false;
 if(!sourceCache.has(locator[1])){
  sourceCache.set(locator[1],fs.readFileSync(new URL('../../../../'+locator[1],import.meta.url),'utf8'));
 }
 const block=sourceCache.get(locator[1]).split('<!-- SRD page '+locator[2]+' -->')[1]?.split('<!-- SRD page ')[0];
 if(!block)return false;
 const matches=block.split(/\r?\n/).map(line=>line.trim()).filter(line=>line.split('|').slice(1,3).some(cell=>sourceName(cell)===sourceName(row.name)));
 return matches.length===1&&equipmentHash(matches[0])===source.hash;
}
export function equipmentOperationSource(row,kind,feature){
 if(data.equipment?.version!==1||!row)return null;
 // SRD 2.0 pp. 80-81: recovery dice belong to the consumable row itself.
 if(kind==='consumable_recovery'){
  if(row.category!=='consumable'||feature!==undefined)return null;
 }else if(typeof feature!=='string'||!Array.isArray(row.features)||!row.features.includes(feature))return null;
 const matching=equipmentDefinitions.filter(([,def])=>def.name===row.name&&def.category===row.category);
 if(matching.length!==1)return null;
 const [id,def]=matching[0];
 if(def.itemHash!==equipmentHash(row))return null;
 // A separately packaged identity may reuse an exact printed source, not
 // redefine its terms. The origin comes only from the trusted registry,
 // never from an imported item, declaration or model-supplied alias.
 let origin=def,originRow=row;
 if(Object.hasOwn(def,'origin')){
  if(Object.keys(def).sort().join()!=='category,itemHash,name,origin'||typeof def.origin!=='string'||def.origin===id)return null;
  const match=equipmentDefinitions.find(([key])=>key===def.origin);
  origin=match?.[1];
  if(!origin||Object.hasOwn(origin,'origin')||origin.category!==def.category||origin.name===def.name||equipmentDefinitions.filter(([,entry])=>entry.name===origin.name&&entry.category===origin.category).length!==1)return null;
  originRow={...row,name:origin.name};
 }
 if(origin.itemHash!==equipmentHash(originRow)||!equipmentSourceMatches(origin,originRow)||!Array.isArray(origin.descriptors))return null;
 const specs=origin.descriptors.filter(spec=>spec.kind===kind&&spec.feature===feature);
 if(specs.length!==1)return null;
 const sourceRevision=equipmentHash(origin===def?[def.source,specs[0]]:[def.origin,origin.source,specs[0],id,def.itemHash]);
 return {id,itemHash:def.itemHash,sourceRevision,descriptor:specs[0]};
}
// SRD 2.0 pp. 75-79: loot whose only catalog descriptor is the exact printed
// fictional permission. Name alone is not admission: the row hash and printed
// source must match; origin aliases and mixed-mechanic items are refused.
export function equipmentFictionPermission(row){
 if(data.equipment?.version!==1||row?.category!=='item')return null;
 const matching=equipmentDefinitions.filter(([,def])=>def.name===row.name&&def.category==='item');
 if(matching.length!==1)return null;
 const def=matching[0][1];
 if(Object.hasOwn(def,'origin')||def.itemHash!==equipmentHash(row)||!equipmentSourceMatches(def,row))return null;
 return def.descriptors.length===1&&def.descriptors[0].kind==='fiction_permission'?def.descriptors[0]:null;
}
export function equipmentOperationDescriptor(row,kind,feature){
 return equipmentOperationSource(row,kind,feature)?.descriptor??null;
}
