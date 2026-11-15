import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const kind='targeting.adjudicate';
/** Separate GM adjudication and owner-private discovery behind generic tools.
 * A contact is not an identity, action, hit, modifier, cost waiver or consent. */
export function createNativeTargetingAuthority({gmSourceAuthority,sourceAuthority,actionStore,narrativeSourceAuthority,narrativeStore,readScene,readSession,readActor}){
 if(['inspectControl','revalidate'].some(k=>typeof gmSourceAuthority?.[k]!=='function'||typeof sourceAuthority?.[k]!=='function')||['recordTargeting','inspectTarget','describeTargets','readTargetingAdjudication'].some(k=>typeof actionStore?.[k]!=='function'))throw new TypeError('Native GM, owner and targeting authorities required');
 const options={gmSourceAuthority,sourceAuthority,narrativeSourceAuthority,narrativeStore,readScene,readSession,readActor};
 function gm(source){if(gmSourceAuthority.revalidate(source)!==true||gmSourceAuthority.inspectControl(source).role!=='ai_gm')throw new Error('Current native GM targeting authority required');}
 function inspect(source,ref){
  if(typeof ref==='string'&&ref.startsWith('target:')){
   const target=actionStore.inspectTarget(source,ref,options),projection={receipt_ref:ref,operation:'target_contact',status:'available',source_ref:source.id,label:target.label,effects_committed:false,action_opportunity:false,disclosure:{recipient_ids:[source.principal],npc_knowledge:false}};
   return Object.freeze({...projection,receipt_hash:hash(projection)});
  }
  gm(source);const receipt=actionStore.readTargetingAdjudication(source.campaign,ref);
  if(receipt?.kind!=='native_targeting_adjudication'||receipt.campaignId!==source.campaign||receipt.sceneId!==source.scene||!source.actors.includes(receipt.targetActorId)||receipt.actionOpportunity!==false||receipt.publicationAuthority!==false||receipt.canonAuthority!==false||receipt.npcKnowledge!==false)throw new Error('Current scoped native targeting receipt required');
  gm(source);return Object.freeze({receipt_ref:ref,receipt_hash:hash(receipt),operation:'targeting_adjudication',status:'committed',source_ref:receipt.request.sourceRef,effects_committed:true,action_opportunity:false,publication_authority:false,disclosure:{recipient_ids:[source.principal],npc_knowledge:false}});
 }
 function propose(source,input){
  gm(source);const p=input?.action?.parameters,n=p?.targeting_revision;
  if(input?.source_ref!==source.id||!source.actors.includes(input.actor_ref)||input.action?.kind!==kind||!p||Object.keys(p).sort().join(',')!=='adjudication_ref,availability,description,observer_ref,sense,targeting_revision'||typeof p.adjudication_ref!=='string'||!p.adjudication_ref||p.adjudication_ref.length>256||!Number.isSafeInteger(n)||n<0)throw new Error('Closed versioned native targeting proposal required');
  const receipt=actionStore.recordTargeting({id:'targeting:'+hash([source.id,p.adjudication_ref]),campaignId:source.campaign,sceneId:source.scene,sourceRef:source.id,sourceRevision:source.revision,observerActorId:p.observer_ref,targetActorId:input.actor_ref,sense:p.sense,availability:p.availability,expectedRevision:n,description:p.description},{...options,check:()=>gm(source)});
  return inspect(source,receipt.id);
 }
 return Object.freeze({supports:name=>name===kind,describe:()=>[{kind,version:'1'}],propose,inspect,targets:source=>actionStore.describeTargets(source,options),context(source){if(sourceAuthority.revalidate(source)!==true)gm(source);return {status:'available',operations:[],effects_committed:false};}});
}
