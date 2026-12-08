import {experienceOfferCost,experienceOfferLabel} from './rules/equipment-trigger-history.js';
import {helperDiceFromTerms} from './rules/owner-help-terms.js';
import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from './publication-memory.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageReader} from './discord-message-reader.js';
import {followupExperienceComponents,hasFollowupExperienceControl} from './discord-roll-control.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const followupExperienceReceiptPrefix='pc-no-roll:experience-followup:';
const receiptRef=s=>followupExperienceReceiptPrefix+hash([s.campaign,s.id]);
const deliveryKey=q=>'native-followup-experience-delivery:'+hash(q);
export function availableSheetExperiences(actor,life,waiver=null){
 if(!(life?.hope?.hope>=1||waiver)||!Array.isArray(actor?.data?.experiences))return [];
 const sheet=actor.data.experiences;
 return sheet.filter(v=>typeof v?.name==='string'&&v.name.trim()&&v.name.length<=100&&Number.isSafeInteger(v.modifier)&&v.modifier>0&&v.modifier<=20&&sheet.filter(x=>x?.name===v.name).length===1).slice(0,16).map((v,index)=>({index,name:v.name,amount:v.modifier,...(waiver?{waiver}:{})}));
}
/** Non-executable owner-private GM offer for an already delivered owner roll.
 * One separately published offer per request; no edits to original notice. */
export function createPendingExperienceOffers({client,sceneStore,actionStore,sourceAuthority:sa,turnStore,knowledgeStore:store,authorities:o,readGmRoleId}){
 const rolls=actionStore.rolls,audiences=createDiscordAudienceReader({client}),intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
 const read=(c,id)=>store.proposal(c,id);
 function candidate(s,ownClaim=false){
  if(!sa.revalidate(s)||s.recipients.length!==1||s.recipients[0]!==s.principal)return null;
  const control=sa.inspectControl(s);if(control.role!=='owner'||control.kind!=='pc')return null;
  const actor=o.readActor(s.campaign,control.actorId),event=sa.eventForReference(s.id),message=o.readMessage(s.campaign,event.messageId),c=s.campaign;
  if(actor?.status!=='active'||actor.sceneId!==s.scene||actor.ownerUserId!==s.principal||actor.controllerUserId!==s.principal||message?.deleted!==false||message.origin==='discord_component')return null;
  const pending=actionStore.pendingRollMetadata(c,s.principal,s.scene,actor.id);
  const channel=o.readChannel(c,message.channelId);
  const reactions=channel?.kind==='private'&&channel.ownerUserId===s.principal? actionStore.pendingGroupReactionMetadata?.(c,s.principal,s.scene,actor.id,channel.id,actor.controlRevision,hash(channel))??[]:[];
  if(reactions.length){
   // A reaction can interrupt the original owner action; that held parent
   // is not a second available Experience target.
   if(reactions.length!==1||pending.some(v=>v.status==='awaiting_player_roll'&&!v.holdStatus&&v.entropyStatus==='not_claimed'))return null;
   const {requestRef:q,status,entropyStatus}=reactions[0],r=actionStore.readGroupReactionRollRequest(c,q);
   if(status!=='awaiting_player_roll'||entropyStatus!=='not_claimed'||!r||r.channelId!==message.channelId||read(c,deliveryKey(q))&&(!ownClaim||read(c,deliveryKey(q)).offerRef!==receiptRef(s)))return null;
   const b=actionStore.inspectGroupReactionExperienceBinding(c,q,o),notice=actionStore.readGroupReactionRollDelivery(c,r.noticeRef),publication=actionStore.readGroupReactionRollPublication(c,q);
   const experiences=availableSheetExperiences(o.readActorSnapshot(c,actor.id),actionStore.readPcLife(c,actor.id),actionStore.readPendingExperienceWaivers(c,actor.id,s.principal)[0]).filter(v=>!r.termProof.modifiers.some(m=>m.stackKey==='owner-experience:'+v.name)).map((v,index)=>({...v,index}));
   if(!experiences.length)return null;
   return {reaction:true,requestRef:q,requestHash:hash(r),bindingHash:hash(b),noticeHash:hash(notice),publicationHash:hash(publication),originalSource:r.sourceRef,originalRevision:r.sourceRevision,actorId:actor.id,ownerUserId:s.principal,channelId:message.channelId,sceneId:s.scene,declaration:'Your pending '+r.termProof.trait.name+' Reaction Roll: '+r.stakes,stakes:r.stakes,...(r.experience?{additional:true,paidExperiences:r.termProof.modifiers.filter(m=>m.kind==='experience').map(m=>({name:m.stackKey.slice('owner-experience:'.length),amount:m.amount}))}:{}),experiences};
  }
  if(pending.length!==1)return null;
  const {id:q,status,holdStatus,entropyStatus}=pending[0],r=rolls.readRequest(c,q),plan=actionStore.readNativeOwnerActionPlanForRequest(c,q);
  if(status!=='awaiting_player_roll'||holdStatus||entropyStatus!=='not_claimed'||!r||!plan&&!actionStore.readFeatureUseBinding?.(c,q)||r.sourceRef===s.id||actionStore.fear.read(c,q)||read(c,deliveryKey(q))&&(!ownClaim||read(c,deliveryKey(q)).offerRef!==receiptRef(s)))return null;
  const b=plan?actionStore.inspectNativeOwnerActionRollBinding(c,q,o).b:actionStore.inspectFeatureUseBinding(c,q,o),initialOffer=plan?.input.experienceOffer;actionStore.inspectGmRollPass(c,q,o);
  const notice=rolls.readDelivery(c,r.noticeRef),publication=rolls.readNoticePublication(c,q),prior=readDeliveredNarrative(turnStore,c,r.sourceRef);
  if(notice?.status!=='delivered'||publication?.status!=='delivered'||notice.messageId!==publication.response?.messageId||notice.termHash!==r.termProof.hash||notice.channelId!==message.channelId||prior.delivery.mode!=='private'||prior.delivery.channelId!==message.channelId||hash(prior.audience.recipients)!==hash([s.principal]))return null;
  // An initial delivered option is not an exclusive decision: the owner may
  // request one distinct alternative before choosing either. Reuse the exact
  // pending-roll publication and single atomic payment path.
  const experiences=availableSheetExperiences(o.readActorSnapshot(c,actor.id),actionStore.readPcLife(c,actor.id),actionStore.readPendingExperienceWaivers?.(c,actor.id,s.principal)?.[0]).filter(v=>(r.experience||v.name!==initialOffer?.name)&&!r.termProof.modifiers.some(m=>m.stackKey==='owner-experience:'+v.name)).map((v,index)=>({...v,index}));
  if(!experiences.length)return null;
  return {requestRef:q,requestHash:hash(r),bindingHash:hash(b),noticeHash:hash(notice),publicationHash:hash(publication),originalSource:r.sourceRef,originalRevision:r.sourceRevision,actorId:actor.id,ownerUserId:s.principal,channelId:message.channelId,sceneId:s.scene,declaration:plan?.input.declaration??sa.inspectReference(r.sourceRef,r.sourceRevision).text,stakes:r.stakes,...(!r.experience&&initialOffer?{alternativeTo:initialOffer.name,stacking:true}:{}),...(helperDiceFromTerms(r).length?{paidHelp:true}:{}),...(r.experience?{additional:true,paidExperiences:r.termProof.modifiers.filter(m=>m.kind==='experience'&&m.stackKey.startsWith('owner-experience:')).map(m=>({name:m.stackKey.slice('owner-experience:'.length),amount:m.amount}))}:{}),experiences};
 }
 function context(s){try{return candidate(s);}catch{return null;}}
 function projection(row){
  const value={receipt_ref:row.id,operation:'owner_experience_offer',status:'awaiting_notice',source_ref:row.sourceRef,source_revision:row.sourceRevision,actor_ref:row.actorId,request_ref:row.requestRef,experience:{name:row.experience.name,amount:row.experience.amount},hope_cost:experienceOfferCost(row.experience),effects_committed:false,disclosure:{recipient_ids:[row.ownerUserId],npc_knowledge:false}};
  return {...value,receipt_hash:hash([value,row])};
 }
 function prepare(s,index,expected){
  const current=()=>{if(hash(candidate(s))!==hash(expected))throw Error('Current pending Experience options changed');};
  current();const exp=expected.experiences[index];if(!exp)throw Error('Known current Experience required');
  const {index:_,...experience}=exp,{experiences,...scope}=expected;
  const row=store.propose({id:receiptRef(s),campaignId:s.campaign,kind:'native_pending_experience_offer',sourceRef:s.id,sourceRevision:s.revision,...scope,experience,hopeCost:experienceOfferCost(experience),effectsCommitted:false,executionAuthority:false},{check:current});
  return projection(row);
 }
 function inspect(s,ref){
  const row=read(s.campaign,ref);
  if(!row||ref!==receiptRef(s)||row.kind!=='native_pending_experience_offer'||row.sourceRef!==s.id||row.sourceRevision!==s.revision||row.ownerUserId!==s.principal||!s.actors.includes(row.actorId)||!sa.revalidate(s)||row.effectsCommitted!==false)throw Error('Exact conversational Experience offer required');
  const {experiences,...scope}=candidate(s,true)??{};
  if(!experiences?.some(v=>v.name===row.experience.name&&v.amount===row.experience.amount&&hash(v.waiver??null)===hash(row.experience.waiver??null))||Object.entries(scope).some(([k,v])=>k!=='stacking'&&hash(row[k])!==hash(v)||k==='stacking'&&row[k]!==undefined&&hash(row[k])!==hash(v)))throw Error('Pending Experience offer terms changed');
  return projection(row);
 }
 function content(row){return 'Optional: '+row.experience.name+' (+'+row.experience.amount+', '+experienceOfferLabel(row.experience)+'). '+(row.alternativeTo?'Choose this instead of '+row.alternativeTo+', or choose the original Experience. '+(row.stacking?(row.experience.waiver?'Each additional Experience requires a separate approved choice and payment. ':'Each additional Experience requires a separate approved choice and 1 Hope. '):'Only one can be applied to this roll. '):row.additional?'Select its button to add it to the already paid Experiences. ':'Select its button to use it for your pending roll. ')+(row.paidHelp?'Otherwise the current Roll button is still available. No additional Hope has been spent and your Action Roll has not been made.':row.additional?'Otherwise the current Roll button is still available. No additional Hope has been spent and no roll has been made.':'Otherwise the original Roll button is still available. Nothing has been spent or rolled.');}
 function route(row){return {guildId:row.campaignId,sceneId:row.sceneId,channelId:row.channelId,mode:'private',ownerUserId:row.ownerUserId,gmRoleId:readGmRoleId(row.campaignId)};}
 async function channelFor(row){const g=await client.guilds.fetch({guild:row.campaignId,force:true}),ch=await g.channels.fetch(row.channelId,{force:true});if(g.id!==row.campaignId||ch?.guildId!==row.campaignId||ch.id!==row.channelId||typeof ch.send!=='function'||typeof ch.messages?.fetch!=='function')throw Error('Exact Experience offer channel required');return ch;}
 function historical(c,q){
  const key=deliveryKey(q),claim=read(c,key),response=read(c,key+':response'),delivery=read(c,key+':delivered');
  if(!claim||!response||!delivery)return null;
  const row=read(c,claim.offerRef);
  if(!row||row.kind!=='native_pending_experience_offer'||row.requestRef!==q||row.campaignId!==c||claim.kind!=='native_pending_experience_publication'||claim.requestRef!==q||claim.offerHash!==hash(row)||response.claimHash!==hash(claim)||delivery.responseHash!==hash(response)||delivery.claimHash!==hash(claim)||response.messageId!==delivery.messageId||typeof response.messageId!=='string'||!response.messageId||claim.payloadHash!==hash([content(row),followupExperienceComponents(q,row.experience)]))throw Error('Exact historical Experience offer delivery required');
  return {row,claim,response,delivery};
 }
 function verifyMessage(message,row,response){
  if(message?.id!==response.messageId||message.guildId!==row.campaignId||message.channelId!==row.channelId||message.author?.id!==client.user.id||message.author.bot!==true||message.webhookId||message.system||message.content!==content(row)||!hasFollowupExperienceControl(message,row.requestRef,row.experience))throw Error('Exact delivered conversational Experience control required');
 }
 async function refresh(s,row,signal){const e=sa.eventForReference(s.id);await intake.ingest({...route(row),messageId:e.messageId,userId:e.userId,actorId:e.actorId},{signal});signal?.throwIfAborted();if(!sa.revalidate(s))throw Error('Conversational Experience source changed');}
 async function publish(s,dep,{signal}={}){
  const c=s.campaign,row=read(c,dep.receiptRef);if(!row)throw Error('Saved conversational Experience offer required');
  const q=row.requestRef,key=deliveryKey(q),existing=read(c,key);
  if(existing&&existing.offerRef!==row.id)throw Error('Pending roll already has a conversational offer');if(existing&&historical(c,q))return;
  const proof=readDeliveredNarrative(turnStore,c,s.id);
  const current=()=>{signal?.throwIfAborted();if(inspect(s,row.id).receipt_hash!==dep.receiptHash||hash(readDeliveredNarrative(turnStore,c,s.id))!==hash(proof)||proof.delivery.mode!=='private'||proof.delivery.channelId!==row.channelId||hash(proof.audience.recipients)!==hash([row.ownerUserId]))throw Error('Conversational Experience narrative changed');const saved=read(c,key);if(saved&&saved.offerRef!==row.id)throw Error('Conflicting conversational offer');};
  await refresh(s,row,signal);
  if(inspect(s,row.id).receipt_hash!==dep.receiptHash)throw Error('Published conversational Experience receipt changed');
  const before=await audiences.read(route(row),{signal}),channel=await channelFor(row);
  const ready=await audiences.read(route(row),{signal});current();if(before.fingerprint!==ready.fingerprint||inspect(s,row.id).receipt_hash!==dep.receiptHash)throw Error('Conversational Experience audience changed before send');
  const claim={id:key,campaignId:c,kind:'native_pending_experience_publication',requestRef:q,offerRef:row.id,offerHash:hash(row),narrativeHash:proof.receiptHash,audienceFingerprint:before.fingerprint,payloadHash:hash([content(row),followupExperienceComponents(q,row.experience)])};
  let response=read(c,key+':response');
  if(existing){
   if(hash(existing)!==hash(claim)||!response||response.claimHash!==hash(claim))throw Error('Uncertain Experience offer delivery held; no resend');
  }else{
   if(!store.propose(claim,{check:current,claim:true}).created)throw Error('Conversational Experience send already claimed');
  const sent=await channel.send({content:content(row),components:followupExperienceComponents(q,row.experience),allowedMentions:{parse:[]},nonce:hash(key).slice(0,24),enforceNonce:true});
  if(typeof sent?.id!=='string'||!sent.id)throw Error('Missing Experience offer response identity; no resend');
   response=store.propose({id:key+':response',campaignId:c,claimHash:hash(claim),messageId:sent.id},{check(){if(hash(read(c,key))!==hash(claim))throw Error('Offer claim changed');}});
  }
  const message=await channel.messages.fetch({message:response.messageId,force:true}),after=await audiences.read(route(row),{signal});
  await refresh(s,row,signal);current();if(before.fingerprint!==after.fingerprint)throw Error('Conversational Experience audience changed after send');verifyMessage(message,row,response);
  store.propose({id:key+':delivered',campaignId:c,claimHash:hash(claim),responseHash:hash(response),messageId:response.messageId},{check:current});
 }
 function readDelivery(c,q){return historical(c,q)?.delivery??null;}
 async function confirm(c,q,event,{signal}={}){
  const h=historical(c,q);if(!h||h.delivery.messageId!==event.message?.id||event.user.id!==h.row.ownerUserId||event.channelId!==h.row.channelId)throw Error('Exact observed delivered conversational offer required');
  const {row,claim,response}=h,s=sa.inspectReference(row.sourceRef,row.sourceRevision);
  await refresh(s,row,signal);
  const proof=readDeliveredNarrative(turnStore,c,row.sourceRef),deps=turnStore.inspectNative(c,row.sourceRef)?.data?.draft?.receiptDependencies;
  if(proof.receiptHash!==claim.narrativeHash||!deps?.some(d=>d.receiptRef===row.id&&d.receiptHash===projection(row).receipt_hash))throw Error('Exact published conversational offer ancestry required');
  const before=await audiences.read(route(row),{signal}),ch=await channelFor(row),message=await ch.messages.fetch({message:response.messageId,force:true}),after=await audiences.read(route(row),{signal});
  verifyMessage(message,row,response);
  const revision=message.editedTimestamp??message.createdTimestamp;
  if(!Number.isSafeInteger(message.createdTimestamp)||!Number.isSafeInteger(revision)||revision<message.createdTimestamp||event.createdTimestamp<revision||before.fingerprint!==claim.audienceFingerprint||after.fingerprint!==claim.audienceFingerprint||!sa.revalidate(s))throw Error('Conversational Experience control changed');
  return {experience:row.experience,offerRef:row.id,offerHash:hash(row),deliveryHash:hash(h.delivery),requestHash:row.requestHash,bindingHash:row.bindingHash,noticeHash:row.noticeHash,publicationHash:row.publicationHash};
 }
 return Object.freeze({context,prepare,inspect,publish,readDelivery,confirm});
}
