// Rule reference (native audit):
// SRD 2.0 pp. 48, 51-52: movement, range, conditions
// pp. 93-96: adversaries/encounters. Veiled City content/ENGINE/MULTIPLAYER_ENCOUNTER_GUIDE.md
// ENGINE/MULTIPLAYER_GM_RULES.md sections 2, 5, 16.
import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Read-only audience-scoped target context. Native world intake supplies the
 * contact evidence; the model cannot create perception through an action tool. */
export function createNativeTargetingAuthority({gmSourceAuthority,sourceAuthority,actionStore,narrativeSourceAuthority,narrativeStore,readScene,readSession,readActor}){
 if(typeof gmSourceAuthority?.inspectRecordedOrigin!=='function'||['inspectControl','revalidate'].some(k=>typeof sourceAuthority?.[k]!=='function')||['inspectTarget','describeTargets'].some(k=>typeof actionStore?.[k]!=='function'))throw new TypeError('Native owner and target-context readers required');
 const options={gmSourceAuthority,sourceAuthority,narrativeSourceAuthority,narrativeStore,readScene,readSession,readActor};
 function inspect(source,ref){
  if(typeof ref!=='string'||!ref.startsWith('target:'))throw new Error('Read-only native target reference required');
  const target=actionStore.inspectTarget(source,ref,options),projection={receipt_ref:ref,operation:'target_contact',status:'available',source_ref:source.id,label:target.label,effects_committed:false,action_opportunity:false,disclosure:{recipient_ids:[source.principal],npc_knowledge:false}};
  return Object.freeze({...projection,receipt_hash:hash(projection)});
 }
 return Object.freeze({describe:()=>[],inspect,targets:source=>actionStore.describeTargets(source,options)});
}
