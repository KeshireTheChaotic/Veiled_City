import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from './publication-memory.js';
/** Advisory opportunity context only. No control grant, initiative, resource
 * effect, or disclosure of another owner's private mechanical activity. */
export function createSceneSpotlightContext({sourceAuthority,sceneStore,actionStore,turnStore,sourceRegistry}){
 const {readScene,readActor,readChannel,readMessage}=sceneStore.readers;
 const same=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
 function read(source,request){
  if(!sourceAuthority.revalidate(source))throw new Error('Current spotlight source required');
  const scene=readScene(source.campaign,source.scene),channel=readChannel(source.campaign,request.channelId),origin=sourceAuthority.eventForReference(source.id);
  if(!scene||!channel||origin.messageId!==request.messageId||readMessage(source.campaign,origin.messageId)?.channelId!==channel.id||channel.sceneId!==source.scene||channel.kind!==request.mode||!same(channel.recipientIds,source.recipients))throw new Error('Exact spotlight audience required');
  const actorRef=source.actors[0];
  if(channel.kind==='private'){
   if(sourceAuthority.inspectControl(source).role!=='owner'||source.recipients.length!==1||source.recipients[0]!==source.principal)return null;
   // Do not read any other actor's actions, even for an aggregate count.
   const pending=actionStore.pendingRollMetadata(source.campaign,source.principal,source.scene,actorRef).map(row=>{
    let current=false;try{const p=sourceAuthority.inspectReference(row.sourceRef,row.sourceRevision);current=p.principal===source.principal&&p.scene===source.scene&&p.actors.includes(actorRef)&&same(p.recipients,source.recipients);}catch{}
    return {request_ref:row.id,status:row.status,interruption:row.holdStatus,entropy_status:row.entropyStatus,source_current:current};
   });
   const actor=readActor(source.campaign,actorRef),reactions=actionStore.pendingGroupReactionMetadata?.(source.campaign,source.principal,source.scene,actorRef,channel.id,actor.controlRevision,createHash('sha256').update(JSON.stringify(channel)).digest('hex'))??[];
   if(!sourceAuthority.revalidate(source))throw new Error('Spotlight source changed');
   return pending.length||reactions.length?{current_actor_ref:actorRef,own_pending_rolls:pending,...(reactions.length?{own_pending_reactions:reactions.map(r=>({request_ref:r.requestRef,status:r.status,entropy_status:r.entropyStatus,...(r.deathRequestRef?{death_request_ref:r.deathRequestRef}:{})}))}:{}),advisory_only:true}:null;
  }
  const participants=scene.participants.filter(p=>['present','late','guest'].includes(p.presence)&&source.recipients.includes(p.userId));
  if(participants.length>64)throw new Error('Bounded spotlight roster required');
  const actors=new Map();
  for(const p of participants){
   const a=readActor(source.campaign,p.actorId);
   if(a?.kind!=='pc'||a.status!=='active'||a.controlRole!=='owner'||a.ownerUserId!==p.userId||a.controllerUserId!==p.userId||a.sceneId!==source.scene||!channel.writerIds.includes(p.userId))continue;
   actors.set(a.id,{actor_ref:a.id,recent_addressed_turns:0,turns_since_addressed:null});
  }
  if(actors.size<2)return null;
  let index=0;
  for(const ref of turnStore.recentPartySources(source.campaign,source.scene,channel.id)){
   // Spotlight counts who was addressed; a read-only fallback turn still addressed its player.
   const proof=readDeliveredNarrative(turnStore,source.campaign,ref,{allowReadOnly:true}),event=sourceRegistry.get(ref)?.event;
   if(proof.audience.campaign!==source.campaign||proof.audience.scene!==source.scene||proof.delivery.channelId!==channel.id||proof.delivery.mode!=='party'||!same(proof.audience.recipients,source.recipients)||event?.campaignId!==source.campaign||event.messageId!==proof.delivery.messageId||!source.recipients.includes(event.userId))continue;
   const a=actors.get(event.actorId);
   if(a&&readActor(source.campaign,event.actorId)?.ownerUserId===event.userId){a.recent_addressed_turns++;a.turns_since_addressed??=index;}
   index++;
  }
  const candidates=[...actors.values()].filter(a=>a.actor_ref!==actorRef).sort((a,b)=>a.recent_addressed_turns-b.recent_addressed_turns||(b.turns_since_addressed??25)-(a.turns_since_addressed??25)||a.actor_ref.localeCompare(b.actor_ref));
  if(!sourceAuthority.revalidate(source))throw new Error('Spotlight source changed');
  return {current_actor_ref:actorRef,visible_history_turns:index,participants:[...actors.values()],underrepresented_actor_refs:candidates.filter(a=>a.recent_addressed_turns===candidates[0]?.recent_addressed_turns).map(a=>a.actor_ref),advisory_only:true};
 }
 return Object.freeze({read});
}
