// SRD 2.0 pp. 51,66-69,92; Veiled City MULTIPLAYER_GM_RULES.md
// sections 1,6,7. An affected PC receives only their own committed position
// change. No new action, roll, decision, resource or targeting permission.
import {createHash} from 'node:crypto';
import {createNativeAudienceDelivery} from './native-private-offer-delivery.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function createNativeAreaMovementDelivery({client,sceneStore,actionStore,knowledgeStore,readGmRoleId,authorities:o}){
 const read=(c,id)=>knowledgeStore.proposal(c,id),record=(row,check,claim=false)=>knowledgeStore.propose(row,{check,claim});
 const delivery=createNativeAudienceDelivery({client,sceneStore,audiences:createDiscordAudienceReader({client}),readGmRoleId,read,record,label:'affected position'});
 async function publish(source,{signal}={}){
  const c=source.campaign,row=actionStore.readNativePcNoRoll(c,source.id);
  if(row?.kind!=='native_pc_area_movement')return [];
  if(row.request.sourceRevision!==source.revision||row.actorId!==source.actors[0]||row.ownerUserId!==source.principal||row.sceneId!==source.scene||row.effectsCommitted!==true||!Array.isArray(row.affectedOwners))throw Error('Exact committed area movement required');
  const results=[];
  for(const binding of row.affectedOwners){
   signal?.throwIfAborted();
   const {actorId,ownerUserId,controlRevision,band}=binding,effect=row.effects.find(e=>e.moverId===actorId);
   const moved=effect?.after?.find(v=>v.movementRef===row.id&&[v.first,v.second].includes(row.actorId)&&[v.first,v.second].includes(actorId));
   if(!moved||effect.prevented||moved.band!==band||!['Melee','Very Close','Close','Far','Very Far'].includes(band))throw Error('Exact affected position ancestry required');
   const ref='area-movement-delivery:'+hash([c,row.id,actorId]),route=delivery.route(c,row.sceneId,ownerUserId);
   const check=()=>{o.check();signal?.throwIfAborted();const a=o.readActor(c,actorId);
    if(hash(actionStore.readNativePcNoRoll(c,source.id))!==hash(row)||a?.kind!=='pc'||a.status!=='active'||a.controlRole!=='owner'||a.ownerUserId!==ownerUserId||a.controllerUserId!==ownerUserId||a.controlRevision!==controlRevision||a.sceneId!==row.sceneId||hash(delivery.route(c,row.sceneId,ownerUserId))!==hash(route))throw Error('Affected position authority changed');
   };
   const content='You are forced back. Your range from the source of the effect is now '+band+'.';
   results.push(await delivery.send(route,ref,{content,components:[]},{kind:'native_affected_position_delivery',sourceRef:source.id,sourceRevision:source.revision,receiptRef:row.id,receiptHash:hash(row),actorId,ownerUserId,controlRevision,band,executionAuthority:false,publicationAuthority:false},{check,signal,expectedRecipientIds:[ownerUserId]}));
  }
  return results;
 }
 return Object.freeze({publish});
}
