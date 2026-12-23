// Rule reference (native audit):
// SRD 2.0 pp. 50, 93-94: target Difficulty and adversary passives. Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: Stack Formation, Plausible Denial, Consensus Pressure, Local Mesh
// ENGINE/DAGGERHEART_MULTIPLAYER_CORE.md: The Veil
// errata (native-house-errata.json) HR03 v2.
/** Migrated closed modifier arithmetic from the existing Daggerheart operation
 * planner. Pure plans confer no source, actor, choice, dice or write authority. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const fail=code=>new Error(code);
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join()===keys;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function nativeModifierPlan(operation,facts){
  if(!operation||!facts||typeof facts!=='object')throw fail('native_modifier_operation_shape');
  if(operation.kind==='capped_count'&&exact(operation,'cap,kind,per')&&exact(facts,'count')
    &&[operation.cap,operation.per,facts.count].every(Number.isSafeInteger)&&operation.cap>=0&&operation.per>=0&&facts.count>=0){
    const value=operation.per*facts.count;if(!Number.isSafeInteger(value))throw fail('native_modifier_operation_capacity');
    return Math.min(operation.cap,value);
  }
  if(operation.kind==='threshold'&&exact(operation,'above,below,kind,threshold')&&exact(facts,'value')
    &&[operation.above,operation.below,operation.threshold,facts.value].every(Number.isSafeInteger))
    return facts.value>=operation.threshold?operation.above:operation.below;
  if(operation.kind==='bands'&&exact(operation,'bands,kind')&&exact(facts,'value')&&Number.isSafeInteger(facts.value)
    &&Array.isArray(operation.bands)&&operation.bands.length>0&&operation.bands.length<=12){
    let last=-Infinity;
    for(const band of operation.bands){
      if(!exact(band,'max,min,value')||![band.min,band.max,band.value].every(Number.isSafeInteger)||band.min>band.max||band.min<=last)
        throw fail('native_modifier_operation_bands');
      last=band.max;
    }
    const band=operation.bands.find(b=>facts.value>=b.min&&facts.value<=b.max);
    if(!band)throw fail('native_modifier_operation_unproved_range');
    return band.value;
  }
  if(operation.kind==='conditional'&&exact(operation,'kind,otherwise,value')&&exact(facts,'eligible')
    &&typeof facts.eligible==='boolean'&&[operation.value,operation.otherwise].every(Number.isSafeInteger))
    return facts.eligible?operation.value:operation.otherwise;
  throw fail('native_modifier_operation_shape');
}

/** Reuse packaged source-bound operation data, without legacy dispatch/runtime.
 * Native callers still own all current-state, control and execution authority. */
export function nativeFeatureModifierPlan(profile,feature,facts){
 const data=JSON.parse(readFileSync(new URL('../../frameworks/daggerheart/native-feature-operations.json',import.meta.url),'utf8'));
 if(data.version!==1||data.authority!=='native_source_pinned_operations'||!Array.isArray(data.entries)||typeof feature!=='string'||typeof profile?.profileRef!=='string'||!feature.startsWith(profile.profileRef+':')||!Array.isArray(profile.template?.features)||hash(profile.template)!==profile.sourceHash)throw fail('native_modifier_profile_source');
 const entries=data.entries.filter(e=>e.feature===feature),entry=entries[0];
 if(entries.length!==1||entry.template_hash!==profile.sourceHash||profile.template.features.filter(text=>hash(text)===entry.source_hash).length!==1||!exact(entry.operation,'kind,operator')||entry.operation.kind!=='modifier')throw fail('native_modifier_definition_source');
 return Object.freeze({value:nativeModifierPlan(entry.operation.operator,facts),evidence:Object.freeze({feature,sourceHash:entry.source_hash,profileHash:profile.sourceHash,operationHash:hash(entry.operation)})});
}
