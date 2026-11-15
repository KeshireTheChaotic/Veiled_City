import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const kind='encounter.alliance';
/** Native mechanical relationship family behind the generic action capability.
 * It neither controls a PC nor publishes fiction or grants NPC knowledge. */
export function createNativeNpcAllianceAuthority({sourceAuthority,actionStore,...readers}){
 if(['revalidate','inspectControl'].some(k=>typeof sourceAuthority?.[k]!=='function')||['recordNpcAlliance','inspectNpcAllianceAdjudication'].some(k=>typeof actionStore?.[k]!=='function'))throw new TypeError('Native independent GM alliance authorities required');
 const options={...readers,sourceAuthority},current=source=>{if(sourceAuthority.revalidate(source)!==true||sourceAuthority.inspectControl(source).role!=='ai_gm')throw new Error('Current native independent GM source required');};
 function inspect(source,ref){current(source);const r=actionStore.inspectNpcAllianceAdjudication(source,ref,options);current(source);return Object.freeze({receipt_ref:r.receiptRef,receipt_hash:r.receiptHash,status:r.current?'committed':'superseded',operation:'npc_mechanical_alliance',source_ref:source.id,effects_committed:true,publication_authority:false,pc_choice:false,npc_knowledge:false,disclosure:{recipient_ids:[source.principal],npc_knowledge:false}});}
 function propose(source,input){current(source);const p=input?.action?.parameters;if(input?.source_ref!==source.id||input.action?.kind!==kind||!source.actors.includes(input.actor_ref)||!p||Object.keys(p).sort().join(',')!=='alliance_ref,alliance_revision,allied,other_actor_ref'||typeof p.alliance_ref!=='string'||!p.alliance_ref||p.alliance_ref.length>256||!source.actors.includes(p.other_actor_ref))throw new Error('Closed scoped native NPC alliance references required');
  const r=actionStore.recordNpcAlliance({id:hash([source.id,p.alliance_ref]),campaignId:source.campaign,sceneId:source.scene,sourceRef:source.id,sourceRevision:source.revision,firstActorId:input.actor_ref,secondActorId:p.other_actor_ref,allied:p.allied,expectedRevision:p.alliance_revision},{...options,check:()=>current(source)});return inspect(source,r.id);}
 return Object.freeze({supports:name=>name===kind,describe:()=>[{kind,version:'1'}],propose,inspect,context(source){current(source);return {status:'available',operations:[],effects_committed:false};}});
}
