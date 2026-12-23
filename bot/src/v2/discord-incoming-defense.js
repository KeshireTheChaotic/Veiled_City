import {readDeliveredNarrative} from './publication-memory.js';
import {deliveredPeerPreparation} from './native-feature-preparation-authority.js';
import {peerHitDefenses} from './rules/pc-attack.js';
import {postAttackMovementText} from './rules/post-hit-reaction.js';
import {createHash} from 'node:crypto';
import {MessageFlags} from 'discord.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createDiscordMessageReader,matchesDeliveredBotMessage} from './discord-message-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {createComponentChoiceSources} from './component-choice-sources.js';
import {deathPromptPayload} from './death-prompts.js';
import {createDiscordFearAnnouncements} from './discord-fear-announcements.js';
import {createIncomingDamageAuthority} from './rules/incoming-damage-authority.js';
import {mitigatedIncomingDamage,lastSlotWaiverSource,minorStressSource,minorStressDefenseAvailable,severeStressSource,armorMarkStressSource,armorMarkHopeSource,absorbingArmorSource,incomingDamageOutcome} from './rules/incoming-damage.js';
import {RANGE_BANDS} from './rules/encounter-state.js';
import {rollMoveAttackRef} from './rules/gm-attack-decision.js';
import {actingOwnerAudience} from './rules/shared-owner-audience.js';
import {armorAttackDefenseDecision,confirmsIncomingDefense,armorScoreEvasionBonus,armorAttackCost,supportsDeliveredAggregateArmorReview} from './rules/armor-attack-defense.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
export const incomingDefensePrefix='vk2def:';
const parse=e=>/^vk2def:([a-f0-9]{64}):(review|confirm|hold|prearmor|armor|noarmor|stress|armor_recover|noarmor_recover|dice)$/.exec(e?.customId??'');
const promptKey=(c,q,stage,revision=1)=>hash(revision===1?[c,q,stage]:[c,q,stage,revision]);
const choices={damage_dice:[['dice','Roll defense dice']],review:[['review','Review incoming attack']],defense:[['confirm','Confirm base defenses'],['hold','Hold for another defense']],armor:[['armor','Mark 1 Armor Slot'],['noarmor','Take damage without Armor'],['stress','Mark 1 Stress to negate Minor damage']]};

const SPOTLIGHT_ENDED='That enemy can no longer make this attack. No dice were rolled and no Fear was spent. You are free to act.';
/** Exclusive-router component adapter. Native terms, not model prose, define
 * every control. Existing decision and interaction stores own observation;
 * immutable private journal records bind each prompt to its exact delivery. */
export function createDiscordIncomingDefense({client,sceneStore,actionStore,authorities,coordinator,knowledgeStore,decisionStore,interactionReceipts,wasObserved,sceneQueue,readGmRoleId,rng,clock=()=>Date.now(),onError=()=>{},presentDeath=null,onPeerSettled=null,onNpcHitSettled=null,turnStore=null,onPeerPrepared=null,onRecoveredPeerAdjudication=null}){
 const fear=actionStore.fear,rolls=actionStore.rolls,{sourceAuthority,gmSourceAuthority,readActor}=authorities;
 const audiences=createDiscordAudienceReader({client}),intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
 let closed=false;
 const check=()=>{authorities.check();if(closed)throw new Error('Native incoming defense closed');};
 const report=(error,event,stage)=>{try{onError(error,{interactionId:event?.id??null,stage:'native_incoming_'+stage});}catch{}};
 const journal=(c,key)=>knowledgeStore.proposal(c,'incoming-prompt:'+key);
 const save=(row,options)=>knowledgeStore.propose(row,options);
 // SRD 2.0 pp. 50, 72, 92; Veiled City AGENTS.md 2026-12-03 PvP.
 // The committed hit is the incoming attack authority. Only the affected
 // owner's private route can select mitigation; no new attack dice, Fear
 // reservation or consent workflow. Reuse the ordinary prompt journal.
 function peerScope(c,q,hit){
  const t=hit.peerTarget,a=readActor(c,t.actorId),scene=sceneStore.readers.readScene(c,hit.sceneId),ch=sceneStore.ownerPrivateChannel(c,hit.sceneId,t.ownerUserId);
  if(a?.kind!=='pc'||a.status!=='active'||a.sceneId!==hit.sceneId||a.ownerUserId!==t.ownerUserId||a.controllerUserId!==t.ownerUserId||a.controlRole!=='owner'||a.controlRevision!==t.controlRevision||
   scene?.status!=='active'||!scene.participants.some(p=>p.actorId===a.id&&p.userId===t.ownerUserId&&p.presence==='present')||
   ch?.kind!=='private'||ch.permissionsVerified!==true||hash(ch.recipientIds)!==hash([t.ownerUserId])||!ch.writerIds.includes(t.ownerUserId))throw Error('Current private affected peer owner required');
  const r={id:q,campaignId:c,sceneId:hit.sceneId,actorId:a.id,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision};
  const route={guildId:c,sceneId:hit.sceneId,channelId:ch.id,ownerUserId:t.ownerUserId,gmRoleId:readGmRoleId(c),mode:'private'};
  const row={status:'executing',incoming:{status:'awaiting_armor',terms:t,termsHash:hash(t),result:hit}};
  const peerAuthority={sceneRevision:scene.authorityRevision??scene.revision,attendanceRevision:scene.participantRevisions?.[a.id]??scene.revision};
  if(!Object.values(peerAuthority).every(id))throw Error('Exact peer attendance authority required');
  return {r,row,route,actor:a,peer:hit,peerAuthority};
 }
 // The pre-roll review is a native-only, non-executable offer. The same
 // immutable prompt and component journals record the affected owner's choice.
 // No payment, dice, consent to attack, or attacker roll activation occurs here.
 const preAttackKey=r=>'peer-pre-attack:'+hash([r.campaignId,r.sourceRef]);
 const isPreAttack=q=>typeof q==='string'&&/^peer-pre-attack:[a-f0-9]{64}$/.test(q);
 // The same private offer/prompt journals carry one child per exact actor
 // and equipped source. Parent capture has no execution authority.
 const cohortChildKey=review=>'peer-pre-attack:'+review.scopeHash;
 function cohortOffer(request,capture,input=null){
  return {id:preAttackKey(request),campaignId:request.campaignId,kind:'native_peer_preattack_cohort_offer',request:structuredClone(request),capture,captureHash:hash(capture),executionAuthority:false,effectsCommitted:false,publicationAuthority:false,...(input?{planInput:structuredClone(input),planInputHash:hash(input)}:{})};
 }
 function cohortChild(parent,review){
  return {id:cohortChildKey(review),campaignId:parent.campaignId,kind:'native_peer_preattack_offer',request:parent.request,review,reviewHash:hash(review),cohortRef:parent.id,cohortOfferHash:hash(parent),executionAuthority:false,effectsCommitted:false,publicationAuthority:false};
 }
 function currentCohort(parent){
  if(parent?.kind!=='native_peer_preattack_cohort_offer'||parent.id!==preAttackKey(parent.request)||parent.campaignId!==parent.request.campaignId)throw Error('Exact native aggregate defense offer required');
  unpreparedPeerAttack(parent.request);
  const capture=actionStore.inspectAggregatePeerPreAttackDefense(parent.request,authorities);
  if(!capture||hash(cohortOffer(parent.request,capture,parent.planInput))!==hash(parent)||hash(knowledgeStore.proposal(parent.campaignId,parent.id))!==hash(parent))throw Error('Current native aggregate defense offer changed');
  return capture;
 }
 // The originating private conversation sees only an unresolved action
 // receipt. The raw defender offer and resource frame never leave this port.
 const offerRef=s=>'pc-no-roll:peer-preattack:'+hash([s.campaign,s.id]);
 function offerProjection(s,saved){
  const value={receipt_ref:offerRef(s),operation:'owner_attack_preparation_pending',status:'awaiting_defense',source_ref:s.id,source_revision:s.revision,actor_ref:s.actors[0],offer_hash:hash(saved),effects_committed:false,activation_authorized:false,disclosure:{recipient_ids:[s.principal],npc_knowledge:false}};
  return Object.freeze({...value,receipt_hash:hash(value)});
 }
 function readStagedOffer(s){
  check();
  const q=preAttackKey({campaignId:s.campaign,sourceRef:s.id}),saved=knowledgeStore.proposal(s.campaign,q);
  if(saved?.kind==='native_peer_preattack_cohort_offer'){
   if(!sourceAuthority.revalidate(s)||hash(s.actors)!==hash([saved.request.actorId])||hash(s.recipients)!==hash([s.principal])||saved.request.sourceRevision!==s.revision)throw Error('Exact private aggregate declaration required');
   if(saved.planInput&&(saved.planInputHash!==hash(saved.planInput)||hash(saved.planInput.effect.request)!==hash(saved.request)))throw Error('Exact original aggregate plan required');
   const paid=actionStore.readAggregatePeerPreAttackPayment(saved.request);
   if(paid){
    if(!saved.planInput||paid.preparation?.offerHash!==hash(saved)||hash(cohortOffer(saved.request,paid.capture,saved.planInput))!==hash(saved))throw Error('Exact committed aggregate preparation required');
   }else currentCohort(saved);
   return saved;
  }
  if(!saved?.planInput)return null;
  if(!sourceAuthority.revalidate(s)||s.actors.length!==1||s.recipients.length!==1||s.recipients[0]!==s.principal||saved.request.sourceRevision!==s.revision||saved.request.actorId!==s.actors[0]||saved.planInputHash!==hash(saved.planInput)||hash(saved.planInput.effect.request)!==hash(saved.request))throw Error('Exact private original peer attack offer required');
  return saved;
 }
 function inspectStagedOffer(s,ref){
  const saved=readStagedOffer(s);
  if(!saved?.planInput||ref!==offerRef(s))throw Error('Exact pending peer attack preparation required');
  if(saved.kind==='native_peer_preattack_cohort_offer'){
   if(!actionStore.readAggregatePeerPreAttackPayment(saved.request))for(const review of currentCohort(saved).reviews)peerPreAttackScope(s.campaign,cohortChildKey(review));
  }else peerPreAttackScope(s.campaign,saved.id);
  return offerProjection(s,saved);
 }
 function stagePeerPreAttackOffer(s,input){
  check();const request=input?.effect?.request;
  if(!turnStore||!sourceAuthority.revalidate(s)||request?.sourceRef!==s.id||request.sourceRevision!==s.revision||request.campaignId!==s.campaign||request.sceneId!==s.scene||s.actors.length!==1||request.actorId!==s.actors[0]||s.recipients.length!==1||s.recipients[0]!==s.principal||input.effect.kind!=='attack'||Object.keys(input.effect).sort().join(',')!=='kind,request'||Object.keys(input).sort().join(',')!=='declaration,difficulty,effect,stakes,trait'||input.trait!==request.weapon.trait||typeof input.declaration!=='string'||!input.declaration.trim()||s.text.indexOf(input.declaration)<0||s.text.indexOf(input.declaration)!==s.text.lastIndexOf(input.declaration)||typeof input.stakes!=='string'||!input.stakes.trim()||input.stakes.length>2000)throw Error('Exact original peer attack preparation required');
  unpreparedPeerAttack(request);
  if(request.additionalTarget||request.additionalTargets?.length){
   const capture=actionStore.inspectAggregatePeerPreAttackDefense(request,authorities);
   if(!supportsDeliveredAggregateArmorReview(capture)||request.additionalTarget&&(capture.cohort.targets.length!==2||!capture.cohort.targets.every(t=>t.kind==='pc'))||input.difficulty!==Math.min(...capture.cohort.targets.map(t=>t.difficulty)))throw Error('Exact supported aggregate Evasion preparation required');
   const parent=cohortOffer(request,capture,input),current=()=>{unpreparedPeerAttack(request);if(!sourceAuthority.revalidate(s)||hash(actionStore.inspectAggregatePeerPreAttackDefense(request,authorities))!==parent.captureHash)throw Error('Aggregate peer pre-attack review changed');};
   save(parent,{check:current});
   for(const review of capture.reviews)save(cohortChild(parent,review),{check:current});
   current();return inspectStagedOffer(s,offerRef(s));
  }
  const review=actionStore.inspectPeerPreAttackDefense(request,authorities);
  if(!review)return null;
  if(input.difficulty!==review.terms.evasion)throw Error('Exact original base Evasion required');
  const q=preAttackKey(request),saved={id:q,campaignId:s.campaign,kind:'native_peer_preattack_offer',request:structuredClone(request),review,reviewHash:hash(review),planInput:structuredClone(input),planInputHash:hash(input),executionAuthority:false,effectsCommitted:false,publicationAuthority:false};
  const current=()=>{unpreparedPeerAttack(request);if(!sourceAuthority.revalidate(s)||hash(actionStore.inspectPeerPreAttackDefense(request,authorities))!==saved.reviewHash)throw Error('Peer pre-attack review changed');};
  save(saved,{check:current});current();
  return inspectStagedOffer(s,offerRef(s));
 }
 function deliveredStagedOffer(saved){
  if(!saved.planInput)return null;
  const r=saved.request,s=sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),projection=inspectStagedOffer(s,offerRef(s));
  const proof=readDeliveredNarrative(turnStore,r.campaignId,r.sourceRef),row=turnStore.inspectNative(r.campaignId,r.sourceRef),ch=sceneStore.ownerPrivateChannel(r.campaignId,r.sceneId,s.principal);
  if(!turnStore.isLatestTurn(r.campaignId,r.sourceRef,r.sceneId)||proof.revision!==s.revision||proof.audience.source_ref!==s.id||proof.audience.campaign!==s.campaign||proof.audience.scene!==s.scene||hash(proof.audience.recipients)!==hash([s.principal])||proof.delivery.mode!=='private'||ch?.kind!=='private'||ch.permissionsVerified!==true||proof.delivery.channelId!==ch.id||hash(ch.recipientIds)!==hash([s.principal])||!ch.writerIds.includes(s.principal)||!row.data.draft.receiptDependencies.some(d=>d.receiptRef===projection.receipt_ref&&d.receiptHash===projection.receipt_hash))throw Error('Current delivered original peer preparation required');
  return {s,projection,proof,route:{guildId:s.campaign,sceneId:s.scene,channelId:ch.id,ownerUserId:s.principal,gmRoleId:readGmRoleId(s.campaign),mode:'private'}};
 }
 async function refreshStagedOffer(saved,signal){
  if(saved?.cohortRef)saved=knowledgeStore.proposal(saved.campaignId,saved.cohortRef);
  if(!saved?.planInput)return;
  const first=deliveredStagedOffer(saved),event=sourceAuthority.eventForReference(first.s.id);
  await intake.ingest({...first.route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});
  signal?.throwIfAborted();
  if(hash(deliveredStagedOffer(saved))!==hash(first))throw Error('Original peer preparation changed');
 }
 async function publishStagedOffer(s,dep,{signal}={}){
  const saved=readStagedOffer(s);
  // Publication replay is receipt-only after the exact paid plan commits.
  // Do not reopen the spent defense or infer execution from a plan alone.
  const plan=saved&&actionStore.readNativeOwnerActionRollPlan(s.campaign,s.id),paid=saved&&(saved.kind==='native_peer_preattack_cohort_offer'?actionStore.readAggregatePeerPreAttackPayment(saved.request):actionStore.readPeerPreAttackPayment(saved.request));
  if(plan||paid?.deathRef){
   const lineage=paid?.preparation;
   if(actionStore.readNativePcNoRoll(s.campaign,s.id)||!lineage||lineage.offerHash!==hash(saved)||lineage.receiptRef!==dep.receiptRef||lineage.receiptHash!==dep.receiptHash)throw Error('Exact committed peer preparation replay required');
   if(plan){
    if(!deliveredPeerPreparation(actionStore,turnStore,s.campaign,plan))throw Error('Exact committed peer preparation replay required');
   }else{
    // A lethal payment can precede or outlive GM selection without a plan.
    // Authenticate the historical delivered preparation, not the spent live review.
    const projection=offerProjection(s,saved),proof=readDeliveredNarrative(turnStore,s.campaign,s.id),turn=turnStore.inspectNative(s.campaign,s.id);
    if(lineage.receiptRef!==projection.receipt_ref||lineage.receiptHash!==projection.receipt_hash||lineage.deliveryHash!==proof.receiptHash||proof.revision!==s.revision||proof.audience.campaign!==s.campaign||proof.audience.scene!==s.scene||proof.audience.source_ref!==s.id||hash(proof.audience.recipients)!==hash([s.principal])||proof.delivery.mode!=='private'||!turn.data.draft.receiptDependencies.some(d=>d.receiptRef===lineage.receiptRef&&d.receiptHash===lineage.receiptHash))throw Error('Exact committed lethal preparation replay required');
   }
   signal?.throwIfAborted();return {status:plan?'already_prepared':'already_paid'};
  }
  const projection=saved&&inspectStagedOffer(s,offerRef(s));
  if(!projection||dep.receiptRef!==projection.receipt_ref||dep.receiptHash!==projection.receipt_hash)throw Error('Exact published peer preparation dependency required');
  await refreshStagedOffer(saved,signal);
  if(saved.kind==='native_peer_preattack_cohort_offer'){
   const offers=[];
   for(const review of currentCohort(saved).reviews)offers.push(await present(s.campaign,cohortChildKey(review),{signal}));
   return {status:'awaiting_aggregate_defense',offers};
  }
  return present(s.campaign,saved.id,{signal});
 }
 function unpreparedPeerAttack(request){
  check();
  if(actionStore.readNativeOwnerActionRollPlan(request.campaignId,request.sourceRef)||actionStore.readNativePcNoRoll(request.campaignId,request.sourceRef))throw Error('Original peer declaration already has a native action');
  const anchor=knowledgeStore.proposal(request.campaignId,preAttackKey(request));
  if(anchor?.kind==='native_peer_preattack_cohort_offer'&&hash(anchor.request)!==hash(request))throw Error('Original aggregate peer declaration already has a defense offer');
 }
 function peerPreAttackScope(c,q){
  const saved=knowledgeStore.proposal(c,q);
  if(saved?.cohortRef){
   const parent=knowledgeStore.proposal(c,saved.cohortRef),capture=currentCohort(parent);
   const review=capture.reviews.find(t=>cohortChildKey(t)===q);
   if(!review||hash(cohortChild(parent,review))!==hash(saved))throw Error('Exact current aggregate affected-owner review required');
   return peerOfferOwner(c,q,saved,review);
  }
  if(saved?.kind!=='native_peer_preattack_offer'||saved.id!==q||saved.campaignId!==c||preAttackKey(saved.request)!==q||saved.reviewHash!==hash(saved.review)||saved.executionAuthority!==false||saved.effectsCommitted!==false||saved.publicationAuthority!==false)throw Error('Exact native peer pre-attack offer required');
  unpreparedPeerAttack(saved.request);
  const review=actionStore.inspectPeerPreAttackDefense(saved.request,authorities);
  if(!review||hash(review)!==saved.reviewHash)throw Error('Current native peer pre-attack offer changed');
  return peerOfferOwner(c,q,saved,review);
 }
 function peerOfferOwner(c,q,saved,review){
  const t=review.terms,a=readActor(c,t.actorId),ch=sceneStore.ownerPrivateChannel(c,review.sceneId,t.ownerUserId);
  if(a?.kind!=='pc'||a.status!=='active'||a.ownerUserId!==t.ownerUserId||a.controllerUserId!==t.ownerUserId||a.controlRole!=='owner'||a.controlRevision!==t.controlRevision||ch?.kind!=='private'||ch.permissionsVerified!==true||hash(ch.recipientIds)!==hash([t.ownerUserId])||!ch.writerIds.includes(t.ownerUserId))throw Error('Current private affected peer owner required');
  const r={id:q,campaignId:c,sceneId:review.sceneId,actorId:t.actorId,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision};
  const route={guildId:c,sceneId:r.sceneId,channelId:ch.id,ownerUserId:t.ownerUserId,gmRoleId:readGmRoleId(c),mode:'private'};
  return {r,route,actor:a,preAttack:saved,row:{status:'peer_pre_attack',incoming:{terms:t,termsHash:review.termsHash,review:{id:q},result:null}}};
 }
 // Host-only preparation slice, like the existing singular capture port.
 // No ordinary conversational offer or payment/roll activation until the
 // complete aggregate settlement contract is integrated.
 async function presentAggregatePeerPreAttack(request,{signal}={}){
  check();signal?.throwIfAborted();unpreparedPeerAttack(request);
  const capture=actionStore.inspectAggregatePeerPreAttackDefense(request,authorities);
  if(!capture)return {status:'no_pending_defense',offers:[]};
  const parent=cohortOffer(request,capture),current=()=>{check();signal?.throwIfAborted();unpreparedPeerAttack(request);if(hash(actionStore.inspectAggregatePeerPreAttackDefense(request,authorities))!==parent.captureHash)throw Error('Aggregate peer pre-attack review changed');};
  save(parent,{check:current});currentCohort(parent);
  // Persist every source-bound child before publication. Each send keeps
  // its own native audience/response/receipt checks and uncertainty hold.
  for(const review of capture.reviews)save(cohortChild(parent,review),{check:()=>{current();currentCohort(parent);}});
  const offers=[];
  for(const review of capture.reviews){
   const q=cohortChildKey(review),result=await present(request.campaignId,q,{signal});
   offers.push({requestRef:q,...result});
  }
  return {status:'awaiting_aggregate_defense',offers};
 }
 async function presentPeerPreAttack(request,{signal}={}){
  check();signal?.throwIfAborted();unpreparedPeerAttack(request);
  const review=actionStore.inspectPeerPreAttackDefense(request,authorities);
  if(!review)return {status:'no_pending_defense'};
  const q=preAttackKey(request),saved={id:q,campaignId:request.campaignId,kind:'native_peer_preattack_offer',request:structuredClone(request),review,reviewHash:hash(review),executionAuthority:false,effectsCommitted:false,publicationAuthority:false};
  const current=()=>{unpreparedPeerAttack(request);signal?.throwIfAborted();if(hash(actionStore.inspectPeerPreAttackDefense(request,authorities))!==saved.reviewHash)throw Error('Peer pre-attack review changed');};
  save(saved,{check:current});current();
  const result=await present(request.campaignId,q,{signal});
  return {requestRef:q,...result};
 }
 // Owner ruling 2026-12-18 (pop-up combat): an NPC attack on the acting PC after a shared party channel
 // declaration is defended in that channel; only the attacked PC's owner can use the controls. The channel
 // must be the exact verified party channel of the source, with the same readers. Otherwise the owner's
 // private channel is the route, as before. PvP (peer) defenses keep the private route.
 function ownerChannel(c,sceneId,ownerUserId,source){
  const event=source&&sourceAuthority.eventForReference(source.id),message=event&&sceneStore.readers.readMessage(c,event.messageId),ch=message&&sceneStore.readers.readChannel(c,message.channelId);
  if(ch?.kind==='party'&&ch.permissionsVerified===true&&ch.sceneId===sceneId&&ch.recipientIds.includes(ownerUserId)&&ch.writerIds.includes(ownerUserId)&&hash([...ch.recipientIds].sort())===hash([...source.recipients].sort()))return ch;
  return sceneStore.ownerPrivateChannel(c,sceneId,ownerUserId);
 }
 function scope(c,q){
  check();if(isPreAttack(q)){const state=peerPreAttackScope(c,q);deliveredStagedOffer(state.preAttack);return state;}const hit=actionStore.readPeerHit?.(c,q);if(hit)return peerScope(c,q,hit);
  const spot=actionStore.readNpcSpotlightAnchor?.(c,q)??null,r=spot??rolls.readRequest(c,q),row=fear.read(c,q),actor=r&&readActor(c,r.actorId),source=r&&sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),channel=r&&ownerChannel(c,r.sceneId,r.ownerUserId,source);
  if(!r||!row||!source||source.campaign!==c||source.scene!==r.sceneId||source.principal!==r.ownerUserId||!actingOwnerAudience(source.recipients,r.ownerUserId)||!source.actors.includes(r.actorId)||actor?.kind!=='pc'||actor.status!=='active'||actor.ownerUserId!==r.ownerUserId||actor.controllerUserId!==r.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==r.controlRevision||!channel||channel.permissionsVerified!==true||!(channel.kind==='party'||channel.recipientIds.length===1&&channel.recipientIds[0]===r.ownerUserId)||!channel.writerIds.includes(r.ownerUserId)||!spot&&rolls.readDelivery(c,r.noticeRef)?.channelId!==channel.id)throw new Error('Current private affected owner and interrupted action required');
  const route={guildId:c,sceneId:r.sceneId,channelId:channel.id,ownerUserId:r.ownerUserId,gmRoleId:readGmRoleId(c),mode:channel.kind==='party'?'party':'private',...(channel.kind==='party'?{participantIds:channel.recipientIds}:{})};
  return {r,row,source,route,actor};
 }
 async function refresh(state,signal){
  if(state.peer||state.preAttack){await refreshStagedOffer(state.preAttack,signal);await audiences.read(state.route,{signal});signal?.throwIfAborted();return scope(state.r.campaignId,state.r.id);}
  const event=sourceAuthority.eventForReference(state.source.id);
  await intake.ingest({...state.route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});
  signal?.throwIfAborted();return scope(state.r.campaignId,state.r.id);
 }
 const route=(c,q)=>scope(c,q).route;
 function readApproachBand(c,q){
  const move=actionStore.readNpcSpotlightMovement?.(c,q);
  if(!move||move.timing==='after')return null;
  const {row}=scope(c,q),{campaignId,sceneId,npcId,actorId}=row.terms;
  const band=move.after?.find(r=>[r.first,r.second].includes(actorId)&&[r.first,r.second].includes(npcId))?.band;
  if(move.kind!=='native_npc_spotlight_movement'||move.attackRef!==q||move.effectsCommitted!==true||move.campaignId!==campaignId||move.sceneId!==sceneId||move.actorId!==actorId||move.npcId!==npcId||!RANGE_BANDS.includes(band))throw Error('Exact owner-scoped NPC approach receipt required');
  return band;
 }
 const announcements=createDiscordFearAnnouncements({client,coordinator,fearStore:fear,readRoute:route,readApproachBand});
 function stage(state){
  const i=state.row.incoming;
  if(state.preAttack)return 'peer_pre_attack';
  if(state.peer)return actionStore.readIncomingDamage(state.r.campaignId,state.peer.id)?null:state.peer.peerTarget.damageDiceDefense&&!actionStore.readPeerDamageDiceDefense(state.r.campaignId,state.r.id)?'damage_dice':'armor';
  if(state.row.status==='announced'&&i&&!i.result)return i.review?'defense':'review';
  if(state.row.status==='executing'&&i?.status==='awaiting_armor'&&!actionStore.readIncomingDamage(state.r.campaignId,i.terms.id))return 'armor';
  return null;
 }
 const deliveredDefenseInput=offer=>offer.planInput??(offer.cohortRef?knowledgeStore.proposal(offer.campaignId,offer.cohortRef)?.planInput:null);
 function promptFor(state,phase,peerAuthority=state.peerAuthority){
  const {r,row,route,peer}=state,i=row.incoming,key=peer?hash([r.campaignId,r.id,phase,peerAuthority]):promptKey(r.campaignId,r.id,phase,i?.offerRevision);
  if(!i||hash(i.terms)!==i.termsHash||stage(state)!==phase)throw new Error('Current native incoming defense phase required');
  if(state.preAttack){
   const review=state.preAttack.review,source=i.terms.preAttackDefense;
   const label=source.kind==='attack_disadvantage'?'Mark Armor: attack disadvantage':source.kind==='evasion_die'?'Mark Armor: add d4 to Evasion':'Mark Armor: +'+armorScoreEvasionBonus(source)+' Evasion';
   const options=[['confirm','Keep base defenses'],...(review.paymentHold&&!deliveredDefenseInput(state.preAttack)?[]:[['prearmor',label]])];
   const text='An incoming attack targets you. Choose whether to use your optional pre-attack defense. This is not permission for the attack itself. No attack dice or resources have been committed.'+(review.paymentHold?(deliveredDefenseInput(state.preAttack)?' Marking Armor also imposes Stress. Your Stress is full; marking Armor will mark your final HP and require a death move before any attack dice.':' Marking Armor would require a death interruption; that option remains held.'):armorMarkStressSource(i.terms.defenses.sourceRef)?' Marking Armor also imposes one Stress.':'');
   const payload={content:text,components:[{type:1,components:options.map(([v,label])=>({type:2,style:v==='confirm'?2:1,label,custom_id:incomingDefensePrefix+key+':'+v}))}]};
   return {id:'incoming-prompt:'+key,key,campaignId:r.campaignId,kind:'native_incoming_prompt',requestRef:r.id,sceneId:r.sceneId,actorId:r.actorId,ownerUserId:r.ownerUserId,controlRevision:r.controlRevision,channelId:route.channelId,gmRoleId:route.gmRoleId,phase,termsHash:i.termsHash,resultHash:null,reviewHash:state.preAttack.reviewHash,armorRevision:review.peerTarget.defenseRevision,payload,payloadHash:hash(deathPromptPayload(payload)),publicationAuthority:false};
  }
  // SRD pp. 50,72,92: use the hit's committed damage-type defense; retain the full terms hash.
  const defenses=peer?peerHitDefenses(peer):i.terms.defenses;
  const peerDice=peer&&phase==='armor'&&i.terms.damageDiceDefense?actionStore.readPeerDamageDiceDefense(r.campaignId,r.id):null;
  const damageTotal=peerDice?.damage.total??i.result?.damage?.total;
  const armor=phase==='armor'?actionStore.readPcDefenses(r.campaignId,r.actorId):null;
  const lined=phase==='armor'&&minorStressSource(defenses.sourceRef)?actionStore.readPcLife(r.campaignId,r.actorId)?.life:null;
  const allowed=phase==='armor'?choices.armor.filter(([v])=>v==='stress'?minorStressDefenseAvailable({damage:damageTotal,major:i.terms.major,defenses:defenses,stress:lined?.stress,riders:peer?.riders}):v!=='armor'||defenses.armorAllowed&&armor.armorSlots.current<armor.armorSlots.max&&mitigatedIncomingDamage(damageTotal,defenses)>0):phase==='defense'&&defenses.armorReduction===2?choices.defense.map(([v,label])=>[v,v==='confirm'?'Confirm Fortified defense':label]):choices[phase];
  // SRD pp. 73-74: an explicit affected-owner choice spends one slot before
  // attack dice. Do not mutate the shared default choice array.
  let preDefense=phase==='defense'?i.terms.preAttackDefense:null,blockedPayment=false;
  if(preDefense&&(armorMarkStressSource(defenses.sourceRef)||armorMarkHopeSource(defenses.sourceRef))){
   const frame=actionStore.readPcLife(r.campaignId,r.actorId);
   try{armorAttackCost(i.terms,frame.defenses,frame);}catch(error){if(error.message!=='Final HP from pre-attack Armor payment requires death interruption')throw error;preDefense=null;blockedPayment=true;}
  }
  const preLabel=preDefense?.kind==='attack_disadvantage'?'Mark Armor: attack disadvantage':preDefense?.kind==='evasion_die'?'Mark Armor: add d4 to Evasion':preDefense?.kind==='evasion_armor_score'?'Mark Armor: +'+armorScoreEvasionBonus(preDefense)+' Evasion':null;
  const defenseChoices=preLabel?[...allowed,['prearmor',preLabel]]:allowed;
  // SRD pp. 50,72-73: offer Absorbing only on legal damage outcomes and
  // only to the affected owner. Veiled City AGENTS.md: no PvP recovery gains.
  const absorbing=!peer&&i.terms.damageType==='magic'&&absorbingArmorSource(defenses.sourceRef)&&actionStore.incomingArmorRecoveryAvailable(r.campaignId,r.actorId,r.sceneId);
  if(phase==='armor'&&absorbing){
   for(const useArmor of [false,true]){
    if(useArmor&&!allowed.some(([v])=>v==='armor'))continue;
    try{incomingDamageOutcome({damage:damageTotal,major:i.terms.major,severe:i.terms.severe,hp:armor.hp,armorSlots:armor.armorSlots,defenses:{resistance:defenses.resistance,armorReduction:defenses.armorReduction,armorAllowed:defenses.armorAllowed,absorbing:defenses.sourceRef},useArmor,recoverArmor:true});}catch{continue;}
    allowed.push(useArmor?['armor_recover','Mark Armor, then clear 1 slot']:['noarmor_recover','Take damage, clear 1 Armor Slot']);
   }
  }
  const defenseText=absorbing?'Absorbing: once per scene, when you take magic damage, you may clear one marked Armor Slot. ':armorMarkHopeSource(defenses.sourceRef)&&!peer?'Divine: marking an Armor Slot grants 1 Hope, up to your cap. ':armorMarkStressSource(defenses.sourceRef)?'Painful: marking an Armor Slot also marks 1 Stress. ':severeStressSource(defenses.sourceRef)?'Bulky: taking Severe damage also marks 1 Stress. ':minorStressSource(defenses.sourceRef)?'Lined: you can mark 1 Stress to negate Minor damage. ':lastSlotWaiverSource(defenses.sourceRef)?'When you would mark your last Armor Slot, roll a d6; on a 6, reduce severity without marking it. ':defenses.flatReduction?'Warded Armor reduces incoming magic damage by '+defenses.flatReduction+' before thresholds. ':!defenses.armorAllowed?'Your Armor cannot reduce this damage type. ':'';
  // SRD pp. 58-60, 67, 69: reveal only the incoming mechanical effects to the affected owner.
  const riders=peer?.riders,riderText=riders?[riders.deadly?'Severe damage marks one additional HP. ':null,riders.nonlethal?'Damage HP marks become Stress instead. ':null,riders.poisonous?'Mark Stress equal to damage HP marked. ':null,riders.preDamageStress?'Mark '+riders.preDamageStress+' Stress before damage. ':null,riders.stressOnHit?'Mark '+riders.stressOnHit+' additional Stress (one at a time). ':null].filter(Boolean).join(''):'';
  const content=phase==='damage_dice'?'Incoming attack has hit. Your equipped Parry weapon grants defense dice before damage is totaled. Roll your defense dice; this does not spend resources.':peer?'Incoming attack has hit. Damage '+Math.max(0,damageTotal)+' ' +peer.damageType+'. '+(peer.forcedMovement?(peer.forcedMovement.prevented?'Forced movement was prevented. ':'The attack moves you to '+peer.forcedMovement.rule.anchorBand+' range of the attacker. '):'')+riderText+defenseText+(allowed.some(([v])=>v==='armor')?'Choose your damage mitigation.':'Choose an available defense or confirm damage settlement.'):phase==='review'?(i.offerRevision?'Incoming attack terms changed. Review the new terms. ':'')+'An NPC is making an incoming '+i.terms.damageType+' attack. Your Evasion is '+i.terms.evasion+'. Review your defensive options before the GM rolls.':
    phase==='defense'?(defenses.armorReduction===2?'Fortified Armor reduces severity by two thresholds when you mark one slot. Confirm this defense, or hold for another applicable defense. No attack dice or Fear have been spent yet.':(defenseText?defenseText+'Confirm defenses, or hold if you have another applicable defense. No attack dice or Fear have been spent yet.':'Confirm ordinary defenses, or hold if you have another applicable defense. No attack dice or Fear have been spent yet.')):
    'Incoming attack: '+i.result.roll.total+' vs Evasion '+i.result.roll.difficulty+'. Damage '+i.result.damage.total+' '+i.terms.damageType+'. '+(defenseText||'')+(allowed.some(([v])=>v==='armor')?'Choose whether to mark one available Armor Slot to reduce severity'+(defenses.armorReduction===2?' by two thresholds.':'.'):(allowed.some(([v])=>v==='stress')?'No Armor Slot can reduce this hit. Choose whether to mark Stress instead.':'No Armor Slot can reduce this hit. Confirm damage settlement.'));
  const parryText=peerDice?' Parry discarded damage faces: '+(peerDice.damage.damageDiceDefense.discarded.join(', ')||'none')+'.':!peer&&i.terms.damageDiceDefense?(phase==='defense'?' Parry: confirming authorizes your printed defense dice if the attack hits.':phase==='armor'?' Parry discarded damage faces: '+(i.result.damage.damageDiceDefense?.discarded.join(', ')||'none')+'.':''):'';
  const preText=preLabel?' You may instead mark one Armor Slot before the attack to '+(preDefense.kind==='attack_disadvantage'?'give the attack disadvantage.':preDefense.kind==='evasion_armor_score'?'add '+armorScoreEvasionBonus(preDefense)+' to your Evasion for this attack.':'roll a d4 and add it to your Evasion for this attack.'):'';
  const retaliationText=phase==='defense'&&i.terms.attackStress?' Your Armor causes the attacking adversary to mark Stress on this Melee attack.':'';
  const payload={content:content+parryText+preText+retaliationText+(blockedPayment?' Pre-attack Armor payment would mark your final HP; this death-interruption combination requires adjudication. You can hold the defense.':''),components:[{type:1,components:defenseChoices.map(([v,label])=>({type:2,style:v==='hold'||v==='noarmor'?2:1,label,custom_id:incomingDefensePrefix+key+':'+v}))}]};
  return {id:'incoming-prompt:'+key,key,campaignId:r.campaignId,kind:'native_incoming_prompt',requestRef:r.id,sceneId:r.sceneId,actorId:r.actorId,ownerUserId:r.ownerUserId,controlRevision:r.controlRevision,channelId:route.channelId,gmRoleId:route.gmRoleId,phase,...(peer?{peerAuthority}:{}),termsHash:i.termsHash,resultHash:i.result?hash(i.result):null,armorRevision:armor?.revision??null,...(lined?{stressRevision:lined.revision}:{}),payload,payloadHash:hash(deathPromptPayload(payload)),publicationAuthority:false};
 }
 async function channelFor(route){
  const guild=await client.guilds.fetch({guild:route.guildId,force:true}),channel=await guild.channels.fetch(route.channelId,{force:true});
  if(guild.id!==route.guildId||channel?.id!==route.channelId||channel.guildId!==route.guildId||typeof channel.messages?.fetch!=='function')throw new Error('Native incoming private channel unavailable');return channel;
 }
 function readDelivered(c,key){
  const p=journal(c,key),response=journal(c,key+':response'),delivery=journal(c,key+':delivered');
  if(!p||!response||!delivery||response.promptHash!==hash(p)||delivery.responseHash!==hash(response)||!id(response.messageId)||response.audienceFingerprint!==p.audienceFingerprint)throw new Error('Exact delivered native incoming prompt required');
  return {p,response,delivery};
 }
 async function verify(p,response,state,signal){
  await refreshStagedOffer(state.preAttack,signal);
  const channel=await channelFor(state.route),m=await channel.messages.fetch({message:response.messageId,force:true}),audience=await audiences.read(state.route,{signal});
  if(audience.fingerprint!==p.audienceFingerprint||!matchesDeliveredBotMessage(m,{guildId:p.campaignId,channelId:p.channelId},response.messageId,client.user?.id)||
   hash(deathPromptPayload(m))!==p.payloadHash)throw new Error('Exact native incoming prompt readback required');
  return m;
 }
 // A return to the same scene does not revive an old private owner choice.
 // SRD pp.50,72,92 and Agency-Preserving: retain the exact committed hit,
 // require fresh owner choice of mitigation, never replay another choice.
 function peerRefreshReady(state,phase,expected,from){
  const {r,peer,peerAuthority}=state,c=r.campaignId,q=r.id;
  const history=knowledgeStore.incomingDefensePrompts(c,q,phase).filter(p=>p.key!==expected.key);
  if(!history.length){if(from)throw Error('Exact prior peer defense prompt required');return;}
  if(!from||!history.some(p=>hash(p)===hash(from)))throw Error('Current peer attendance requires fresh owner defense controls');
  const t=peer.peerTarget;
  if(hash(actionStore.readPcLife(c,t.actorId))!==t.lifeHash||hash(authorities.readActorSnapshot(c,t.actorId))!==t.sheetHash)throw Error('Unchanged committed peer defense resources required');
  for(const prior of history){
   if(!prior.peerAuthority||prior.peerAuthority.sceneRevision!==peerAuthority.sceneRevision||prior.peerAuthority.attendanceRevision===peerAuthority.attendanceRevision||
      hash({...promptFor(state,phase,prior.peerAuthority),audienceFingerprint:prior.audienceFingerprint})!==hash(prior)||
      prior.audienceFingerprint!==from.audienceFingerprint||
      hash(readDelivered(c,prior.key).p)!==hash(prior)||decisionStore.incomingChoiceRefs(c,q,prior.id).length)throw Error('Prior peer defense choice or delivery requires reconciliation');
  }
 }
 async function present(c,q,{signal,refreshFrom=null}={}){
  let state=scope(c,q);const phase=stage(state);
  if(!phase)return {status:'no_pending_defense'};
  state=await refresh(state,signal);
  const expected=promptFor(state,phase),current=()=>{signal?.throwIfAborted();if(hash(promptFor(scope(c,q),phase))!==hash(expected))throw new Error('Incoming prompt terms changed');};
  const audience=await audiences.read(state.route,{signal});current();
  const row={...expected,audienceFingerprint:audience.fingerprint},old=journal(c,row.key);
  if(state.preAttack&&decisionStore.incomingChoiceRefs(c,q,row.id).length){
   if(!old||hash(old)!==hash(row))throw Error('Exact recorded peer pre-attack choice requires reconciliation');
   return {status:'choice_recorded_or_held',phase};
  }
  // Already delivered current controls are reused, never republished. A new
  // epoch requires an explicit observed old-button refresh and no prior choice.
  if(state.peer&&!old){peerRefreshReady(state,phase,expected,refreshFrom);if(refreshFrom&&audience.fingerprint!==refreshFrom.audienceFingerprint)throw Error('Peer defense refresh audience changed');}
  if(old){
   if(hash(old)!==hash(row))throw new Error('Native incoming prompt changed; reconciliation required');
   const response=journal(c,row.key+':response');
   if(!response)throw new Error('Uncertain native incoming prompt send; no resend');
   await verify(row,response,state,signal);current();
   save({id:row.id+':delivered',campaignId:c,kind:'native_incoming_prompt_delivery',responseHash:hash(response)},{check:current});
   return {status:'presented',phase,messageId:response.messageId};
  }

  const channel=await channelFor(state.route),fresh=await audiences.read(state.route,{signal});current();
  if(fresh.fingerprint!==audience.fingerprint||typeof channel.send!=='function')throw new Error('Incoming prompt audience changed before send');
  const claimCurrent=()=>{current();if(state.peer)peerRefreshReady(scope(c,q),phase,expected,refreshFrom);};
  if(!save(row,{check:claimCurrent,claim:true}).created)throw new Error('Native incoming prompt already claimed');
  const sent=await channel.send({...row.payload,allowedMentions:{parse:[]},nonce:hash(row.id).slice(0,24),enforceNonce:true});
  if(!id(sent?.id))throw new Error('Incoming prompt response unavailable');
  const response={id:row.id+':response',campaignId:c,kind:'native_incoming_prompt_response',messageId:sent.id,promptHash:hash(row),audienceFingerprint:audience.fingerprint};
  save(response,{check});await verify(row,response,state,signal);current();
  save({id:row.id+':delivered',campaignId:c,kind:'native_incoming_prompt_delivery',responseHash:hash(response)},{check:current});
  return {status:'presented',phase,messageId:sent.id};
 }
 // Host entrypoint requires an existing authoritative GM attack decision.
 // Autonomous selection is intentionally separate from this transport.
 async function begin(c,q,{signal,expectedCandidateHash=null}={}){
  const r=actionStore.readNpcSpotlightAnchor?.(c,q)??rolls.readRequest(c,q);if(!r)throw new Error('Native interrupted request required');
  const current=()=>{check();signal?.throwIfAborted();sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision);if(expectedCandidateHash!==null&&hash(coordinator.readCandidate(c,q))!==expectedCandidateHash)throw new Error("Selected native attack changed before defense dispatch");};
  const source=sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),ch=ownerChannel(c,r.sceneId,r.ownerUserId,source),event=sourceAuthority.eventForReference(source.id);
  if(!ch)throw new Error('Native incoming owner route required');
  await intake.ingest({guildId:c,channelId:ch.id,sceneId:r.sceneId,ownerUserId:r.ownerUserId,gmRoleId:readGmRoleId(c),mode:ch.kind==='party'?'party':'private',...(ch.kind==='party'?{participantIds:ch.recipientIds}:{}),messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});current();
  if(!fear.read(c,q))coordinator.reserve(c,q,{check:current});
  const row=fear.read(c,q);
  if(row.status==='awaiting_announcement'){
   if(row.publication.status==='not_started')await announcements.publish(c,q,{check:current,signal});
   else await announcements.reconcile(c,q,{check:current,signal});
  }
  if(fear.read(c,q).status==='announced'&&!fear.read(c,q).incoming)coordinator.prepareIncoming(c,q,{check:current});
  return present(c,q,{signal});
 }
 function readNative(ref){
  const env=decisionStore.get(ref),r=env?.record,m=/^vk2def:([a-f0-9]{64}):(review|confirm|hold|prearmor|armor|noarmor|stress|armor_recover|noarmor_recover|dice)$/.exec(env?.customId??'');
  if(!m||r?.interactionId!==ref||r.kind!=='native_incoming_owner_choice')return null;
  const {p,response}=readDelivered(r.campaignId,m[1]),button=p.payload.components[0].components.find(b=>b.custom_id===env.customId);
  if(!button||r.promptRef!==p.id||r.messageId!==response.messageId||r.channelId!==p.channelId||r.sceneId!==p.sceneId||r.actorId!==p.actorId||r.principal!==p.ownerUserId||r.requestRef!==p.requestRef||r.termsHash!==p.termsHash||r.resultHash!==p.resultHash||r.decision!==m[2]||r.audienceFingerprint!==p.audienceFingerprint||r.audienceGmRoleId!==p.gmRoleId||r.purpose!==({'review':'incoming_defense_review','defense':'incoming_defense_choice','peer_pre_attack':'incoming_defense_choice','armor':'incoming_armor_choice','damage_dice':'incoming_damage_dice_choice'}[p.phase]))throw new Error('Persisted native incoming choice requires reconciliation');
  return r;
 }
 const sources=createComponentChoiceSources({decisionReader:{readNative},sceneStore,sourceAuthority,audienceReader:audiences});
 function evidence(ref){
  const r=readNative(ref),event=r&&sceneStore.readers.readMessage(r.campaignId,ref);
  if(!r||event?.origin!=='discord_component')throw new Error('Authenticated incoming component source required');
  const proof=sourceAuthority.authenticate({campaignId:r.campaignId,messageId:ref,userId:r.principal,actorId:r.actorId}),hit=actionStore.readPeerHit?.(r.campaignId,r.requestRef),i=hit||isPreAttack(r.requestRef)?scope(r.campaignId,r.requestRef).row.incoming:fear.read(r.campaignId,r.requestRef)?.incoming;
  if(!i||i.termsHash!==r.termsHash||i.terms.ownerUserId!==r.principal||(hit||isPreAttack(r.requestRef)?proof.recipients.length!==1||proof.recipients[0]!==r.principal:!actingOwnerAudience(proof.recipients,r.principal))||r.resultHash!==null&&hash(i.result)!==r.resultHash)throw new Error('Incoming choice source changed');
  if(isPreAttack(r.requestRef)){
   const state=peerPreAttackScope(r.campaignId,r.requestRef);
   if(r.purpose!=='incoming_defense_choice'||!['confirm','prearmor'].includes(r.decision)||r.decision==='prearmor'&&state.preAttack.review.paymentHold&&!deliveredDefenseInput(state.preAttack))throw Error('Exact observed peer pre-attack defense choice required');
   return {id:ref,kind:'native_peer_preattack_choice',campaignId:r.campaignId,sceneId:r.sceneId,requestRef:r.requestRef,reviewHash:state.preAttack.reviewHash,termsHash:r.termsHash,ownerUserId:r.principal,actorId:r.actorId,controlRevision:i.terms.controlRevision,sourceRef:proof.id,sourceRevision:proof.revision,decision:r.decision==='confirm'?'confirm_base_defenses':armorAttackDefenseDecision,effectsCommitted:false,executionAuthority:false};
  }
  return {id:ref,kind:r.purpose,campaignId:r.campaignId,sceneId:r.sceneId,attackRef:hit?.id??i.terms.id,termsHash:i.termsHash,ownerUserId:r.principal,actorId:r.actorId,controlRevision:i.terms.controlRevision,sourceRef:proof.id,sourceRevision:proof.revision,...(hit?{}:{sequence:decisionStore.sequenceFor(ref)}),...(r.purpose==='incoming_defense_choice'?{reviewRef:i.review.id,decision:r.decision==='confirm'?'confirm_base_defenses':r.decision==='prearmor'?armorAttackDefenseDecision:'withhold_defense'}:r.purpose==='incoming_damage_dice_choice'?{resultRef:i.result.id,resultHash:hash(i.result)}:r.purpose==='incoming_armor_choice'?{resultRef:i.result.id,resultHash:hash(i.result),useArmor:['armor','armor_recover'].includes(r.decision),...(['armor_recover','noarmor_recover'].includes(r.decision)?{recoverArmor:true}:{}),...(r.decision==='stress'?{useStress:true}:{})}:{})};
 }
 const damage=createIncomingDamageAuthority({fearStore:fear,actionStore,sourceAuthority,readActor,rng,readArmorChoice:(c,ref)=>evidence(ref)});
 // Read the exact committed transport choice for later atomic payment and
 // roll binding. A pending/uncertain decision is not permission to retry.
 async function readPeerPreAttackChoice(c,q,{signal}={}){
  const state=scope(c,q);await refreshStagedOffer(state.preAttack,signal);
  const expected=promptFor(scope(c,q),'peer_pre_attack'),refs=decisionStore.incomingChoiceRefs(c,q,expected.id);
  if(!refs.length)return null;
  if(refs.length!==1)throw Error('Peer pre-attack choice requires reconciliation');
  const ref=refs[0],{p,response}=readDelivered(c,expected.key),t=interactionReceipts.read(ref),b=t?.binding;
  const current=()=>{
   signal?.throwIfAborted();
   if(hash({...promptFor(peerPreAttackScope(c,q),'peer_pre_attack'),audienceFingerprint:p.audienceFingerprint})!==hash(p))throw Error('Peer pre-attack prompt changed');
   const proof=evidence(ref);
   if(t?.processing!=='committed'||t.ack!=='deferred'||b?.id!==ref||b.campaignId!==c||b.sceneId!==p.sceneId||b.actorId!==p.actorId||b.principal!==p.ownerUserId||b.channelId!==p.channelId||b.messageId!==response.messageId||b.promptRef!==p.id||b.tokenHash!==hash(decisionStore.get(ref).customId)||t.bindingHash!==hash(b)||hash(t.receipt)!==hash({id:'incoming-choice:'+hash(ref),hash:hash(proof)})||hash(interactionReceipts.read(ref))!==hash(t))throw Error('Exact recorded peer pre-attack choice requires reconciliation');
   return proof;
  };
  const first=current();await verify(p,response,state,signal);
  if(hash(current())!==hash(first))throw Error('Peer pre-attack choice changed');
  return first;
 }
 // Only the native host may supply the original adjudicated roll plan.
 // Readback must succeed before entering the synchronous resource transaction.
 async function preparePeerPreAttackPlan(input,{signal}={}){
  const request=input?.effect?.request,q=preAttackKey(request),c=request.campaignId;
  return sceneQueue.enqueue(JSON.stringify([c,request.sceneId]),()=>knowledgeStore.proposal(c,q)?.kind==='native_peer_preattack_cohort_offer'?commitAggregatePeerPreparation(input,{signal}):commitPeerPreparation(input,{signal}));
 }
 // This host-only slice uses the original native prompt journals. A
 // complete delivered conversational lineage is still required for activation.
 async function commitAggregatePeerPreparation(input,{signal}={}){
  const r=input.effect.request,c=r.campaignId,q=preAttackKey(r),parent=knowledgeStore.proposal(c,q),capture=currentCohort(parent);
  if(hash(parent.request)!==hash(r)||parent.planInput&&hash(input)!==parent.planInputHash)throw Error('Exact original aggregate defense request required');
  await refreshStagedOffer(parent,signal);
  const readPreparation=()=>{if(!parent.planInput)return null;const {projection,proof}=deliveredStagedOffer(parent);return {receiptRef:projection.receipt_ref,receiptHash:projection.receipt_hash,offerHash:hash(parent),deliveryHash:proof.receiptHash};};
  const origin=sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),channel=sceneStore.ownerPrivateChannel(c,r.sceneId,origin.principal);
  if(channel?.kind!=='private'||channel.permissionsVerified!==true||hash(channel.recipientIds)!==hash([origin.principal])||!channel.writerIds.includes(origin.principal)||!sourceAuthority.revalidate(origin))throw Error('Current private aggregate attacker required');
  const route={guildId:c,sceneId:r.sceneId,channelId:channel.id,ownerUserId:origin.principal,gmRoleId:readGmRoleId(c),mode:'private'};
  const audience=await audiences.read(route,{signal}),choices=[];
  for(const review of capture.reviews){
   const choice=await readPeerPreAttackChoice(c,cohortChildKey(review),{signal});
   if(!choice)throw Error('Complete current aggregate defender choices required');
   choices.push(choice);
  }
  const journals=choices.map(choice=>({choice,receipt:interactionReceipts.read(choice.id),decision:decisionStore.get(choice.id),child:knowledgeStore.proposal(c,choice.requestRef)}));
  const checkJournal=()=>{
   check();signal?.throwIfAborted();
   if(hash(knowledgeStore.proposal(c,q))!==hash(parent)||!sourceAuthority.revalidate(origin)||journals.some(v=>hash(interactionReceipts.read(v.choice.id))!==hash(v.receipt)||hash(decisionStore.get(v.choice.id))!==hash(v.decision)||hash(knowledgeStore.proposal(c,v.choice.requestRef))!==hash(v.child)||hash(readNative(v.choice.id))!==hash(v.decision.record)))throw Error('Recorded aggregate defense choice changed');
  };
  const readChoices=()=>{checkJournal();currentCohort(parent);const current=choices.map(v=>evidence(v.id));if(hash(current)!==hash(choices))throw Error('Recorded aggregate defense choice changed');return current;};
  for(const choice of choices)if(hash(await readPeerPreAttackChoice(c,choice.requestRef,{signal}))!==hash(choice))throw Error('Current aggregate defense audience changed');
  if((await audiences.read(route,{signal})).fingerprint!==audience.fingerprint)throw Error('Current private aggregate attacker changed');
  readChoices();
  return actionStore.prepareAggregatePeerPreAttackPlan(input,{...authorities,check:()=>{check();signal?.throwIfAborted();},readAggregateChoices:readChoices,checkAggregateChoiceJournal:checkJournal,readAggregatePreparation:readPreparation,rng});
 }
 // Called inside the existing scene queue; never recursively enqueue it.
 async function commitPeerPreparation(input,{signal}={}){
  const request=input.effect.request,q=preAttackKey(request),c=request.campaignId,state=scope(c,q),offer=state.preAttack;
  if(offer.planInput&&hash(input)!==offer.planInputHash)throw Error('Exact staged original peer plan required');
  const choice=await readPeerPreAttackChoice(c,q,{signal});
  if(!choice)throw Error('Observed affected owner choice required before peer roll preparation');
  const saved=interactionReceipts.read(choice.id);
  const readChoice=()=>{signal?.throwIfAborted();if(hash(interactionReceipts.read(choice.id))!==hash(saved)||hash(evidence(choice.id))!==hash(choice))throw Error('Recorded peer pre-attack choice changed');return choice;};
  const readPeerPreparation=()=>{if(!offer.planInput)return null;const {projection,proof}=deliveredStagedOffer(offer);return {receiptRef:projection.receipt_ref,receiptHash:projection.receipt_hash,offerHash:hash(offer),deliveryHash:proof.receiptHash};};
  return actionStore.preparePeerPreAttackPlan(input,{...authorities,check:()=>{check();signal?.throwIfAborted();},readPeerPreAttackChoice:readChoice,readPeerPreparation,rng});
 }
 // Receipt-only recovery for a committed defense. Never invoke the payment
 // transaction or draw again. Reconstruct the exact observed choice from the
 // existing prompt, decision, source and transport journals.
 function historicalPaidPeerScope(c,q,{recovered=false}={}){
  check();
  const offer=knowledgeStore.proposal(c,q),r=offer?.request;
  if(!isPreAttack(q)||offer?.kind!=='native_peer_preattack_offer'||offer.id!==q||offer.campaignId!==c||offer.reviewHash!==hash(offer.review))throw Error('Exact saved conversational peer offer required');
  const plan=actionStore.readNativeOwnerActionRollPlan(c,r.sourceRef);
  let paid;
  if(offer.cohortRef){
   const parent=knowledgeStore.proposal(c,offer.cohortRef),aggregate=actionStore.readAggregatePeerPreAttackPayment(r);
   if(recovered||!aggregate?.preparation||!parent?.planInput||aggregate.preparation.offerHash!==hash(parent)||hash(cohortOffer(r,aggregate.capture,parent.planInput))!==hash(parent)||hash(cohortChild(parent,offer.review))!==hash(offer))throw Error('Exact committed aggregate peer preparation required');
   if(aggregate.deathRef){
    const lineage=aggregate.preparation,proof=readDeliveredNarrative(turnStore,c,r.sourceRef),turn=turnStore.inspectNative(c,r.sourceRef),value={receipt_ref:'pc-no-roll:peer-preattack:'+hash([c,r.sourceRef]),operation:'owner_attack_preparation_pending',status:'awaiting_defense',source_ref:r.sourceRef,source_revision:r.sourceRevision,actor_ref:r.actorId,offer_hash:hash(parent),effects_committed:false,activation_authorized:false,disclosure:{recipient_ids:proof.audience.recipients,npc_knowledge:false}};
    if(plan||lineage.receiptRef!==value.receipt_ref||lineage.receiptHash!==hash(value)||lineage.deliveryHash!==proof.receiptHash||proof.revision!==r.sourceRevision||proof.audience.campaign!==c||proof.audience.scene!==r.sceneId||proof.audience.source_ref!==r.sourceRef||proof.delivery.mode!=='private'||proof.audience.recipients.length!==1||!turn.data.draft.receiptDependencies.some(d=>d.receiptRef===lineage.receiptRef&&d.receiptHash===lineage.receiptHash))throw Error('Exact delivered lethal aggregate preparation required');
   }else if(plan?.aggregateDefensePaymentHash!==hash(aggregate)||!deliveredPeerPreparation(actionStore,turnStore,c,plan))throw Error('Exact committed aggregate peer preparation required');
   paid=aggregate.entries.find(v=>v.review.scopeHash===offer.review.scopeHash);
  }else{
   if(!offer.planInput||preAttackKey(r)!==q||offer.planInputHash!==hash(offer.planInput)||hash(offer.planInput.effect.request)!==hash(r))throw Error('Exact saved conversational peer offer required');
   paid=actionStore.readPeerPreAttackPayment(r);
   if(paid?.preparation?.offerHash!==hash(offer))throw Error('Exact committed peer preparation required');
  }
  if(!paid||hash(paid.review)!==hash(offer.review))throw Error('Exact committed peer preparation required');
  const state=peerOfferOwner(c,q,offer,offer.review),expected=promptFor(state,'peer_pre_attack'),{p,response}=readDelivered(c,expected.key),choice=paid.choice,ref=choice.id,decision=decisionStore.get(ref),record=decision?.record,t=interactionReceipts.read(ref),b=t?.binding;
  const historicalDeath=!!paid.deathRef&&(recovered||!!offer.cohortRef);
  const source=historicalDeath?sourceAuthority.inspectReceiptSource(choice.sourceRef,choice.sourceRevision,{campaignId:c,sceneId:p.sceneId,actorId:p.actorId,ownerUserId:p.ownerUserId}):sourceAuthority.authenticate({campaignId:c,messageId:ref,userId:p.ownerUserId,actorId:p.actorId});
  const sourceVerified=historicalDeath?source.purpose==='owner_receipt_read'&&source.sourceRef===choice.sourceRef&&source.sourceRevision===choice.sourceRevision&&hash(source.recipientIds)===hash([p.ownerUserId]):source.id===choice.sourceRef&&source.revision===choice.sourceRevision&&sourceAuthority.revalidate(source)&&hash(source.recipients)===hash([p.ownerUserId]);
  const token=choice.decision===armorAttackDefenseDecision?'prearmor':'confirm';
  if(hash({...expected,audienceFingerprint:p.audienceFingerprint})!==hash(p)||hash(decisionStore.incomingChoiceRefs(c,q,p.id))!==hash([ref])||
     record?.kind!=='native_incoming_owner_choice'||record.interactionId!==ref||record.campaignId!==c||record.sceneId!==p.sceneId||record.actorId!==p.actorId||record.principal!==p.ownerUserId||record.channelId!==p.channelId||record.messageId!==response.messageId||record.promptRef!==p.id||record.requestRef!==q||record.termsHash!==p.termsHash||record.resultHash!==null||record.decision!==token||record.purpose!=='incoming_defense_choice'||record.audienceFingerprint!==p.audienceFingerprint||record.audienceGmRoleId!==p.gmRoleId||decision.customId!==incomingDefensePrefix+p.key+':'+token||
     !sourceVerified||
     t?.processing!=='committed'||t.ack!=='deferred'||b?.id!==ref||b.campaignId!==c||b.sceneId!==p.sceneId||b.actorId!==p.actorId||b.principal!==p.ownerUserId||b.channelId!==p.channelId||b.messageId!==response.messageId||b.promptRef!==p.id||b.tokenHash!==hash(decision.customId)||t.bindingHash!==hash(b)||hash(t.receipt)!==hash({id:'incoming-choice:'+hash(ref),hash:hash(choice)}))throw Error('Exact committed peer choice transport required');
  return {offer,paid,plan,state,p,response};
 }
 function paidPeerScope(c,q){
  const first=historicalPaidPeerScope(c,q);
  if(!first.plan||!deliveredPeerPreparation(actionStore,turnStore,c,first.plan))throw Error('Exact committed peer preparation required');
  return first;
 }
 // The recovered death receipt is historical evidence only. Use the same
 // observed component proof as a paid roll, before any new plan exists.
 function recoveredPeerScope(c,q,{activationTransition=false}={}){
  const first=historicalPaidPeerScope(c,q,{recovered:true});
  if(!first.paid.deathRef)throw Error('Exact recovered peer preparation required');
  if(first.plan){
   const ref=first.plan.prospectiveRequest.id,a=actionStore.read(c,ref),r=rolls.readRequest(c,ref),b=actionStore.readNativeOwnerActionRollBinding(c,ref);
   const consistent=(!a&&!r&&!b)||(a&&r&&b&&['awaiting_notice','awaiting_player_roll','ready_to_resolve','awaiting_consequence'].includes(a.status)&&!actionStore.readNativeOwnerActionIntrinsic(c,ref));
   const expected=first.plan.prospectiveRequest,transition=activationTransition&&!b&&r&&hash({...r,status:'awaiting_notice'})===hash({...expected,status:'awaiting_notice'})&&(!a||a.id===ref&&a.kind==='ordinary_roll'&&a.sourceRef===expected.sourceRef&&a.sourceRevision===expected.sourceRevision&&a.actorId===expected.actorId&&a.ownerUserId===expected.ownerUserId&&a.sceneId===expected.sceneId&&['pending','awaiting_notice'].includes(a.status));
   if(!deliveredPeerPreparation(actionStore,turnStore,c,first.plan)||!first.plan.recoveredPeerEvidence||!consistent&&!transition)throw Error('Exact pending recovered peer preparation required');
  }
  const evidence=actionStore.inspectRecoveredLethalPeerPreparation(c,first.offer.request.sourceRef,{...authorities,knowledgeStore,turnStore},true);
  if(!evidence||evidence.paymentHash!==hash(first.paid)||evidence.offerHash!==hash(first.offer))throw Error('Current recovered peer preparation required');
  const r=first.offer.request,s=sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),proof=readDeliveredNarrative(turnStore,c,s.id),row=turnStore.inspectNative(c,s.id),ch=sceneStore.ownerPrivateChannel(c,s.scene,s.principal);
  if(!sourceAuthority.revalidate(s)||!turnStore.isLatestTurn(c,s.id,s.scene)||ch?.kind!=='private'||ch.permissionsVerified!==true||hash(ch.recipientIds)!==hash([s.principal])||!ch.writerIds.includes(s.principal)||proof.delivery.channelId!==ch.id||proof.receiptHash!==first.paid.preparation.deliveryHash)throw Error('Current original recovered peer delivery required');
  return {...first,evidence,s,proof,row,route:{guildId:c,sceneId:s.scene,channelId:ch.id,ownerUserId:s.principal,gmRoleId:readGmRoleId(c),mode:'private'}};
 }
 function isLethalPreparation(c,q){
  const r=knowledgeStore.proposal(c,q)?.request;
  return !!r&&!!actionStore.readPeerPreAttackPayment(r)?.deathRef;
 }
 const recoveredScopeEvidence=({plan,...rest})=>rest;
 // SRD pp.49-50,53: recovered life is not a grant to roll. Reuse the
 // original paid cohort, historical private prompts and current world frame.
 // No new plan, resource write or attack entropy belongs in this inspection.
 function recoveredAggregateScope(c,q){
  check();
  const offer=knowledgeStore.proposal(c,q),r=offer?.request;
  if(offer?.kind!=='native_peer_preattack_cohort_offer'||offer.id!==q||offer.campaignId!==c||preAttackKey(r)!==q)throw Error('Exact original recovered aggregate offer required');
  const paid=actionStore.readAggregatePeerPreAttackPayment(r),evidence=actionStore.inspectRecoveredLethalPeerPreparation(c,r.sourceRef,{...authorities,knowledgeStore,turnStore});
  if(!paid?.deathRef||!paid.preparation||evidence?.kind!=='native_recovered_aggregate_peer_preparation_review'||evidence.paymentHash!==hash(paid)||evidence.offerHash!==hash(offer)||actionStore.readNativeOwnerActionRollPlan(c,r.sourceRef))throw Error('Current recovered aggregate preparation required');
  const s=sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),proof=readDeliveredNarrative(turnStore,c,s.id),row=turnStore.inspectNative(c,s.id),ch=sceneStore.ownerPrivateChannel(c,s.scene,s.principal);
  if(!sourceAuthority.revalidate(s)||!turnStore.isLatestTurn(c,s.id,s.scene)||hash(s.actors)!==hash([r.actorId])||hash(s.recipients)!==hash([s.principal])||ch?.kind!=='private'||ch.permissionsVerified!==true||hash(ch.recipientIds)!==hash([s.principal])||!ch.writerIds.includes(s.principal)||proof.delivery.channelId!==ch.id||proof.receiptHash!==paid.preparation.deliveryHash||hash(proof.audience.recipients)!==hash([s.principal]))throw Error('Current original recovered aggregate delivery required');
  const states=paid.entries.map(e=>historicalPaidPeerScope(c,e.choice.requestRef));
  if(states.some((v,i)=>hash(v.paid)!==hash(paid.entries[i])||v.offer.cohortRef!==q||v.plan))throw Error('Exact recovered aggregate owner choices required');
  return {offer,paid,evidence,s,proof,row,states,route:{guildId:c,sceneId:s.scene,channelId:ch.id,ownerUserId:s.principal,gmRoleId:readGmRoleId(c),mode:'private'}};
 }
 async function verifyRecoveredAggregate(c,q,{signal}={}){
  const first=recoveredAggregateScope(c,q),{s,route,row,states}=first,event=sourceAuthority.eventForReference(s.id);
  await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});
  const channel=await channelFor(route);
  for(const [i,part] of row.data.deliveredParts.entries()){
   const m=await channel.messages.fetch({message:part.messageId,force:true});
   if(!matchesDeliveredBotMessage(m,route,part.messageId,client.user?.id)||m.content!==row.data.authorization.parts[i].trim()||m.components?.length)throw Error('Exact original recovered aggregate narrative readback required');
  }
  const attacker=await audiences.read(route,{signal});
  for(const v of states)await verify(v.p,v.response,{route:v.state.route},signal);
  const defenderAudiences=[];
  for(const v of states){
   const audience=await audiences.read(v.state.route,{signal});
   if(audience.fingerprint!==v.p.audienceFingerprint)throw Error('Recovered aggregate defender audience changed');
   defenderAudiences.push({requestRef:v.paid.choice.requestRef,deliveryHash:hash(v.response),audienceFingerprint:audience.fingerprint});
  }
  const attackerAfter=await audiences.read(route,{signal});
  const validate=()=>{check();signal?.throwIfAborted();if(attackerAfter.fingerprint!==attacker.fingerprint||hash(recoveredAggregateScope(c,q))!==hash(first))throw Error('Recovered aggregate authority changed');};
  validate();
  return {evidence:first.evidence,attackerDeliveryHash:first.proof.receiptHash,attackerAudienceFingerprint:attackerAfter.fingerprint,defenderAudiences,validate};
 }
 async function verifyRecoveredPeer(c,q,{signal}={}){
  if(knowledgeStore.proposal(c,q)?.kind==='native_peer_preattack_cohort_offer')return verifyRecoveredAggregate(c,q,{signal});
  const first=recoveredPeerScope(c,q),{s,route,row,p,response,state}=first,event=sourceAuthority.eventForReference(s.id);
  await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});
  const channel=await channelFor(route);
  for(const [i,part] of row.data.deliveredParts.entries()){
   const m=await channel.messages.fetch({message:part.messageId,force:true});
   if(!matchesDeliveredBotMessage(m,route,part.messageId,client.user?.id)||m.content!==row.data.authorization.parts[i].trim()||m.components?.length)throw Error('Exact original recovered peer narrative readback required');
  }
  const attacker=await audiences.read(route,{signal});
  await verify(p,response,{route:state.route},signal);
  const attackerAfter=await audiences.read(route,{signal});
  const defenderAfter=await audiences.read(state.route,{signal});
  const unbound=first.plan&&!actionStore.read(c,first.plan.prospectiveRequest.id)&&!rolls.readRequest(c,first.plan.prospectiveRequest.id);
  const validate=({activationTransition=false}={})=>{check();signal?.throwIfAborted();const now=recoveredPeerScope(c,q,{activationTransition:activationTransition&&!!unbound});if(attackerAfter.fingerprint!==attacker.fingerprint||defenderAfter.fingerprint!==p.audienceFingerprint||hash(recoveredScopeEvidence(now))!==hash(recoveredScopeEvidence(first))||first.plan&&hash(now.plan)!==hash(first.plan))throw Error('Recovered peer authority changed');};
  validate();
  return {evidence:first.evidence,attackerDeliveryHash:first.proof.receiptHash,attackerAudienceFingerprint:attackerAfter.fingerprint,defenderDeliveryHash:hash(response),defenderAudienceFingerprint:defenderAfter.fingerprint,validate};
 }

 // Reuse the native GM opportunity journal: one claim and one bounded
 // selection for the exact verified recovered preparation. No roll grant.
 async function adjudicateRecoveredPeer(c,q,first,verified,{signal}={}){
  if(typeof onRecoveredPeerAdjudication!=='function')return 'awaiting_gm_adjudication';
  const {validate,...evidence}=verified,signature=hash(evidence),ref='gm-roll-arbitration:'+hash([c,q]),selectionRef=ref+':selection';
  const gm=gmSourceAuthority.authenticate(gmSourceAuthority.issueWorldFrame({campaignId:c,sceneId:first.s.scene}));
  const current=()=>{validate();if(!gmSourceAuthority.revalidate(gm))throw Error('Current recovered GM frame required');};
  const opportunity={id:ref,campaignId:c,kind:'native_gm_recovered_peer_adjudication',requestRef:q,sourceRef:first.s.id,sourceRevision:first.s.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,evidenceHash:signature,status:'claimed',executionAuthority:false,publicationAuthority:false};
  current();
  const prior=knowledgeStore.proposal(c,ref),saved=knowledgeStore.proposal(c,selectionRef);
  const selection=decision=>({...opportunity,id:selectionRef,kind:'native_gm_recovered_peer_selection',claimHash:hash(opportunity),decision,status:'recorded',effectsCommitted:false});
  if(prior&&hash(prior)!==hash(opportunity))throw Error('Recovered GM opportunity changed');
  if(saved){
   if(!prior||!['retain','defer'].includes(saved.decision)||hash(saved)!==hash(selection(saved.decision)))throw Error('Exact recovered GM selection required');
   return saved.decision==='retain'?'gm_adjudicated':'gm_deferred';
  }
  if(prior)return 'awaiting_gm_reconciliation';
  if(!save(opportunity,{check:current,claim:true}).created)throw Error('Recovered GM opportunity already claimed');
  const aggregate=evidence.evidence.kind==='native_recovered_aggregate_peer_preparation_review';
  const decision=await onRecoveredPeerAdjudication({source:first.s,originalNarrative:first.proof.text,declaration:first.offer.planInput.declaration,stakes:first.offer.planInput.stakes,weapon:first.offer.request.weapon.name,modifier:aggregate?{difficulty:evidence.evidence.sharedDifficulty}:evidence.evidence.modifier,...(aggregate?{cohort:evidence.evidence.cohort.targets.map(t=>({kind:t.kind,difficulty:t.difficulty,recovered:t.actorId===evidence.evidence.actorId}))}:{})},{signal});
  if(!['retain','defer'].includes(decision))throw Error('Closed recovered GM decision required');
  const again=await verifyRecoveredPeer(c,q,{signal}),{validate:revalidate,...after}=again;
  const checkSelection=()=>{current();revalidate();if(hash(after)!==signature||hash(knowledgeStore.proposal(c,ref))!==hash(opportunity))throw Error('Recovered GM adjudication evidence changed');};
  checkSelection();save(selection(decision),{check:checkSelection});checkSelection();
  return decision==='retain'?'gm_adjudicated':'gm_deferred';
 }
 // Exact paid parent and all recorded private prompts are rechecked
 // before activation, before entropy, and before uncommitted settlement.
 async function verifyAggregatePaid(c,parent,{signal}={}){
  const r=parent.request,source=sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision);
  const capture=()=>{
   check();signal?.throwIfAborted();
   const paid=actionStore.readAggregatePeerPreAttackPayment(r),plan=actionStore.readNativeOwnerActionRollPlan(c,r.sourceRef);
   if(!paid?.preparation||!plan?.aggregateDefensePaymentHash||hash(parent)!==hash(readStagedOffer(source))||!deliveredPeerPreparation(actionStore,turnStore,c,plan)||!turnStore.isLatestTurn(c,r.sourceRef,r.sceneId)||!sourceAuthority.revalidate(source)||actionStore.readNativeOwnerPreparationWithdrawal(c,r.sourceRef)||actionStore.read(c,plan.prospectiveRequest.id)?.status==='cancelled')throw Error('Exact current delivered aggregate preparation required');
   const ch=sceneStore.ownerPrivateChannel(c,r.sceneId,source.principal),proof=readDeliveredNarrative(turnStore,c,r.sourceRef);
   if(ch?.kind!=='private'||ch.permissionsVerified!==true||hash(ch.recipientIds)!==hash([source.principal])||!ch.writerIds.includes(source.principal)||ch.id!==proof.delivery.channelId)throw Error('Current private aggregate attacker required');
   const states=paid.entries.map(e=>historicalPaidPeerScope(c,e.choice.requestRef));
   return {paid,plan,states,route:{guildId:c,sceneId:r.sceneId,channelId:ch.id,ownerUserId:source.principal,gmRoleId:readGmRoleId(c),mode:'private'}};
  };
  const first=capture(),event=sourceAuthority.eventForReference(source.id);
  await intake.ingest({...first.route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});
  const audience=await audiences.read(first.route,{signal});
  for(const row of first.states)await verify(row.p,row.response,{route:row.state.route},signal);
  if((await audiences.read(first.route,{signal})).fingerprint!==audience.fingerprint)throw Error('Current private aggregate attacker changed');
  const validate=()=>{
   const ref=first.plan.prospectiveRequest.id,bound=actionStore.readNativeOwnerActionRollBinding(c,ref);
   const current=bound?actionStore.inspectNativeOwnerActionRollBinding(c,ref,authorities).p:actionStore.inspectNativeOwnerActionRollPlan(c,r.sourceRef,authorities);
   if(hash(capture())!==hash(first)||hash(current)!==hash(first.plan))throw Error('Current paid aggregate preparation changed');
  };
  validate();
  return {planHash:hash(first.plan),paymentHash:hash(first.paid),requestRef:first.plan.prospectiveRequest.id,validate};
 }
 async function continueStagedAggregate(parent,{signal}={}){
  const {s}=deliveredStagedOffer(parent);
  for(const review of currentCohort(parent).reviews)if(!await readPeerPreAttackChoice(s.campaign,cohortChildKey(review),{signal}))return null;
  const result=await commitAggregatePeerPreparation(parent.planInput,{signal});
  if(result.receipt.deathRef){
   try{await presentDeath?.(s.campaign,result.receipt.deathRef,{check,signal});}catch(error){report(error,null,'aggregate_peer_preattack_death_presentation');}
   return result;
  }
  const refresh=()=>verifyAggregatePaid(s.campaign,parent,{signal});
  await refresh();await onPeerPrepared(s,result.plan,{signal,refreshSource:refresh});
  return result;
 }
 // SRD pp.47-50; the saved defense is not a grant to accept new
 // entropy after its affected-owner audience or authority changes.
 async function refreshPaidPeerRoll(c,ref,{signal}={}){
  const request=rolls.readRequest(c,ref),plan=request&&actionStore.readNativeOwnerActionRollPlan(c,request.sourceRef),r=plan?.input?.effect?.request;
  if(plan?.input?.effect?.kind!=='attack')return;
  if(plan.aggregateDefensePaymentHash){
   if(ref!==plan.prospectiveRequest.id||!actionStore.readNativeOwnerActionRollBinding(c,ref))throw Error('Exact original paid aggregate roll required');
   return verifyAggregatePaid(c,knowledgeStore.proposal(c,preAttackKey(r)),{signal});
  }
  if(!r?.peerTargetRef)return;
  const paid=actionStore.readPeerPreAttackPayment(r);
  if(!paid?.preparation)return; // Existing host-only plans have no conversational offer.
  if(ref!==plan.prospectiveRequest.id||!actionStore.readNativeOwnerActionRollBinding(c,ref))throw Error('Exact original paid peer roll required');
  const key=preAttackKey(r);
  if(paid.deathRef){const verified=await verifyRecoveredPeer(c,key,{signal});verified.validate();const {validate,...proof}=verified;if(hash(proof)!==hash(plan.recoveredPeerEvidence))throw Error('Exact recovered roll evidence changed');return verified;}
  const first=paidPeerScope(c,key);
  await verify(first.p,first.response,{route:first.state.route},signal);
  signal?.throwIfAborted();
  const next=paidPeerScope(c,key);
  if(hash(next)!==hash(first)||hash(next.plan)!==hash(plan))throw Error('Current paid peer roll defense changed');
 }
 // Terminal readback is distinct from recovered execution qualification.
 function cancelledRecoveredPeerScope(c,q){
  const r=knowledgeStore.proposal(c,q)?.request,plan=r&&actionStore.readNativeOwnerActionRollPlan(c,r.sourceRef);
  if(!plan?.recoveredPeerEvidence||actionStore.read(c,plan.prospectiveRequest.id)?.status!=='cancelled')return null;
  const first=historicalPaidPeerScope(c,q,{recovered:true}),ref=plan.prospectiveRequest.id,withdrawal=actionStore.readOwnerRollWithdrawal(c,ref),binding=actionStore.readNativeOwnerActionRollBinding(c,ref);
  if(!first.paid.deathRef||!withdrawal||hash(first.plan)!==hash(plan)||binding?.planHash!==hash(plan)||!deliveredPeerPreparation(actionStore,turnStore,c,plan)||plan.recoveredPeerEvidence.evidence.paymentHash!==hash(first.paid)||plan.recoveredPeerEvidence.defenderDeliveryHash!==hash(first.response)||plan.recoveredPeerEvidence.defenderAudienceFingerprint!==first.p.audienceFingerprint)throw Error('Exact withdrawn recovered peer preparation required');
  return {...first,withdrawal};
 }
 function readPaidPeerRecoveryOwner(c,q){
  if(!isPreAttack(q))return null;
  if(knowledgeStore.proposal(c,q)?.cohortRef){const offer=knowledgeStore.proposal(c,q);return actionStore.readAggregatePeerPreAttackPayment(offer.request)?historicalPaidPeerScope(c,q).state.r:peerPreAttackScope(c,q).r;}
  return (isLethalPreparation(c,q)?cancelledRecoveredPeerScope(c,q)??recoveredPeerScope(c,q):paidPeerScope(c,q)).state.r;
 }
 async function recoverPaidPeer(binding,{signal}={}){
  const c=binding.campaignId,q=binding.requestRef,first=paidPeerScope(c,q),{offer,paid,plan,state,p,response}=first,r=offer.request,ref=plan.prospectiveRequest.id;
  if(binding.principal!==state.r.ownerUserId||binding.actorId!==state.r.actorId||binding.sceneId!==state.r.sceneId||binding.channelId!==state.route.channelId)throw Error('Current private paid peer recovery owner required');
  const s=sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),ch=sceneStore.ownerPrivateChannel(c,r.sceneId,s.principal),proof=readDeliveredNarrative(turnStore,c,r.sourceRef);
  const route={guildId:c,sceneId:r.sceneId,channelId:ch?.id,ownerUserId:s.principal,gmRoleId:readGmRoleId(c),mode:'private'};
  const refresh=async()=>{
   check();signal?.throwIfAborted();
   const event=sourceAuthority.eventForReference(s.id);
   if(ch?.kind!=='private'||ch.permissionsVerified!==true||hash(ch.recipientIds)!==hash([s.principal])||!ch.writerIds.includes(s.principal)||proof.delivery.channelId!==ch.id)throw Error('Current original private owner required');
   await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});
   await verify(p,response,{route:state.route},signal);
   const next=paidPeerScope(c,q);
   if(hash(next.paid)!==hash(paid)||hash(next.plan)!==hash(plan)||hash(next.state.route)!==hash(state.route)||!sourceAuthority.revalidate(s)||!turnStore.isLatestTurn(c,s.id,s.scene)||hash(actionStore.inspectNativeOwnerActionRollPlan(c,s.id,authorities))!==hash(plan))throw Error('Current paid peer preparation changed');
  };
  const withdrawn=actionStore.readNativeOwnerPreparationWithdrawal(c,r.sourceRef);
  if(withdrawn){
   await verify(p,response,{route:state.route},signal);
   signal?.throwIfAborted();
   if(hash(paidPeerScope(c,q))!==hash(first)||hash(actionStore.readNativeOwnerPreparationWithdrawal(c,r.sourceRef))!==hash(withdrawn))throw Error('Withdrawn peer preparation changed');
   return {status:'withdrawn',content:'The original preparation is withdrawn. Recorded consequences remain; no new dice or effects were generated.'};
  }
  const a=actionStore.read(c,ref);
  if(a&&!['awaiting_notice','awaiting_player_roll'].includes(a.status)||rolls.readDiceAttempt(c,ref)||rolls.readResultForRequest(c,ref))throw Error('Paid peer action no longer awaits original roll');
  await refresh();
  const publication=rolls.readNoticePublication(c,ref);
  if(publication&&!publication.response)return {status:'publication_uncertain',content:'Your recorded defense remains applied. The original roll notice has no verified send response; no resend or new dice is permitted.'};
  await onPeerPrepared(s,plan,{signal,refreshSource:refresh});
  return {status:'continued',content:'Your recorded defense is verified. The original attacker roll controls are available. No defense payment or dice were repeated.'};
 }
 async function continueStagedPeer(offer,{signal}={}){
  const {s,route}=deliveredStagedOffer(offer),state=scope(s.campaign,offer.id),expected=promptFor(state,'peer_pre_attack'),{p,response}=readDelivered(s.campaign,expected.key);
  const result=await commitPeerPreparation(offer.planInput,{signal});
  if(result.receipt.deathRef){
   // A failed private prompt is not a failed payment. Recover using the
   // existing death-review command, never re-enter the Armor transaction.
   let presented=false;
   try{presented=(await presentDeath?.(s.campaign,result.receipt.deathRef,{check,signal}))?.status==='presented';}catch(error){report(error,null,'peer_preattack_death_presentation');}
   return {...result,deathPresented:presented};
  }
  const refresh=async()=>{
   check();signal?.throwIfAborted();
   const event=sourceAuthority.eventForReference(s.id);
   await intake.ingest({...route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});
   // Check the original defender prompt readback without replaying prepayment state.
   await verify(p,response,{route:state.route},signal);
   if(!sourceAuthority.revalidate(s)||!turnStore.isLatestTurn(s.campaign,s.id,s.scene)||hash(actionStore.inspectNativeOwnerActionRollPlan(s.campaign,s.id,authorities))!==hash(result.plan))throw Error('Current paid peer preparation changed');
  };
  await refresh();
  await onPeerPrepared(s,result.plan,{signal,refreshSource:refresh});
  return result;
 }
 function finish(c,q,current){
  const hit=actionStore.readPeerHit?.(c,q);
  if(hit){
   const receipt=actionStore.readIncomingDamage(c,hit.id);
   if(!receipt)throw Error('Committed peer damage required');
   const condition=actionStore.readNativePcReactionConditionWindow(c,hit.peerTarget.actorId).conditions.find(v=>v.origin==='incoming_weapon'&&v.effectRef===receipt.id);
   return {status:receipt.outcome.deathChoiceRequired?'death_pending':'completed',content:(receipt.outcome.deathChoiceRequired?'Damage committed. Choose your private death move.':'Damage settlement complete.')+(condition?' Condition applied: '+condition.condition+'.':'')};
  }
  const row=fear.read(c,q),i=row.incoming;
  if(i.result.roll.success&&actionStore.readIncomingDamage(c,i.terms.id)?.outcome.deathChoiceRequired)return {status:'death_pending',content:'Damage committed. Your death move is pending. Use /vc-player death-review request:incoming-death:'+i.terms.id+'. Your original action remains held.'};
  const complete=()=>row.status==='completed'?row.completion:coordinator.completeIncoming(c,q,{check:current,readDamage:actionStore.readIncomingDamage,readDeathEligibility:actionStore.readIncomingDeath,readDeathOutcome:actionStore.readIncomingDeathOutcome});
  if(actionStore.readNpcSpotlightAnchor?.(c,q)){
   // SRD p. 51: this is the same adversary action, after owner defense.
   const {completion,follow}=actionStore.completeNpcPostAttack? actionStore.completeNpcPostAttack(c,q,{...authorities,check:current},complete):{completion:complete(),follow:null};
   return {status:'completed',completion,...(follow?.pendingReaction?{followPending:true}:{}),content:(i.result.roll.success?'The attack is resolved.':'The attack misses. It is resolved.')+postAttackMovementText(follow)};
  }
  const {completion,follow}=actionStore.completeNpcPostAttack? actionStore.completeNpcPostAttack(c,q,{...authorities,check:current},complete):{completion:complete(),follow:null};
  if(follow?.pendingReaction)return {status:'reaction_pending',completion,followPending:true,content:'The attack damage is recorded. Your original roll remains held until the immediate reaction is resolved.'};
  try{
   const gm=gmSourceAuthority.authenticate(gmSourceAuthority.issueWorldFrame({campaignId:c,sceneId:i.terms.sceneId}));
   if(actionStore.readNativeOwnerActionRollBinding?.(c,q))actionStore.inspectNativeOwnerActionRollBinding(c,q,authorities);else actionStore.inspectFeatureUseBinding(c,q,authorities);
   try{coordinator.inspectContinuation(c,q);}catch(error){
    if(error.message!=='Saved native continuation review required')throw error;
    coordinator.recordContinuationReview(gm,c,q);
   }
   coordinator.resumeOriginalRoll(c,q,{check:current});
   try{actionStore.inspectGmRollPass(c,q,authorities);}catch(error){
    if(error.message!=='Saved native GM roll arbitration required')throw error;
    actionStore.recordGmRollPass(gm,{campaignId:c,requestRef:q},{...authorities,check:current});
   }
   return {status:'completed',completion,content:'Interruption resolved. Your original roll is available; use its Roll button when ready.'};
  }catch(error){report(error,null,'continuation');return {status:'continuation_held',completion,content:'Interruption resolved. The original roll needs current GM adjudication before it can continue. Use /vc-roll defense-reconcile request:'+q+' to check recorded progression, or /vc-roll withdraw request:'+q+' to abandon the unrolled action and declare anew.'};}
 }
 async function resumePostHit(c,q,{signal}={}){
  const hold=actionStore.readNpcPostAttackReactionHold?.(c,q);
  if(hold?.interruptedOwnerRoll!==true||rolls.readDiceAttempt(c,q)||rolls.readResultForRequest(c,q)||actionStore.read(c,q)?.status==='cancelled')return null;
  const initial=await refresh(scope(c,q),signal),identity=s=>hash([s.r.campaignId,s.r.id,s.r.sceneId,s.r.actorId,s.r.ownerUserId,s.source.id,s.source.revision,s.route]),expected=identity(initial);
  await audiences.read(initial.route,{signal});
  const current=()=>{signal?.throwIfAborted();if(identity(scope(c,q))!==expected)throw Error('Current interrupted reaction owner required');};
  current();actionStore.inspectPostHitInterruption(c,q,knowledgeStore);
  if(rolls.readDiceAttempt(c,q)||rolls.readResultForRequest(c,q)||actionStore.read(c,q)?.status==='cancelled')return null;
  return finish(c,q,current);
 }
 async function recoverChoice(c,q,ref,{signal,current}){
  const decision=readNative(ref),state=scope(c,q),transport=interactionReceipts.read(ref),b=transport?.binding;
  if(!decision||decision.requestRef!==q||decision.campaignId!==c||decision.sceneId!==state.r.sceneId||decision.actorId!==state.r.actorId||decision.principal!==state.r.ownerUserId||decision.channelId!==state.route.channelId||transport?.ack!=='deferred'||!['pending','held','committed'].includes(transport.processing)||b?.id!==ref||b.campaignId!==c||b.sceneId!==decision.sceneId||b.actorId!==decision.actorId||b.principal!==decision.principal||b.channelId!==decision.channelId||b.messageId!==decision.messageId||b.promptRef!==decision.promptRef||b.tokenHash!==hash(decisionStore.get(ref).customId)||transport.bindingHash!==hash(b))throw new Error('Exact recorded incoming owner choice required');
  const {p,response}=readDelivered(c,decision.promptRef.slice('incoming-prompt:'.length));
  await verify(p,response,state,signal);await sources.ingest(ref,{signal});await verify(p,response,scope(c,q),signal);current();
  const proof=evidence(ref);
  const recheck=()=>{current();if(hash(evidence(ref))!==hash(proof)||hash(interactionReceipts.read(ref)?.binding)!==hash(b))throw new Error('Recorded incoming choice changed');};
  return {decision,p,proof,recheck,transport};
 }
 function reconcileChoice(c,q,ref,outcome,current){
  const t=interactionReceipts.read(ref);
  if(t?.processing==='committed')return;
  const readProof=()=>{
   const p=evidence(ref),row=fear.read(c,q),i=row?.incoming,d=actionStore.readIncomingDamage(c,p.attackRef);
   const canonical=p.kind==='incoming_damage_dice_choice'?actionStore.readPeerDamageDiceDefense(c,q):p.kind==='incoming_armor_choice'?d?.ownerChoice.id===ref?d:null:p.kind==='incoming_defense_choice'&&confirmsIncomingDefense(p.decision)?i?.result?.choiceRef===ref?i.result:null:p.kind==='incoming_defense_choice'?i?.choices.at(-1)?.id===ref?i:null:i?.review?.id===ref&&!i.choices.length?i:null;
   if(!canonical||hash(canonical)!==hash(outcome))throw new Error('Exact saved native incoming outcome required');
   return {kind:'native_incoming_interaction_receipt',bindingHash:t.bindingHash,campaignId:c,sceneId:p.sceneId,actorId:p.actorId,ownerUserId:p.ownerUserId,sourceRef:p.sourceRef,sourceRevision:p.sourceRevision,receipt:{id:'incoming-choice:'+hash(ref),hash:hash(canonical)}};
  };
  interactionReceipts.reconcile(ref,{check:current,readEvidence:readProof});
 }
 // Called from the private, serialized owner reconciliation command.
 // SRD 2.0 pp. 48-51: an enemy defeated or out of reach before its dice are rolled makes no attack.
 function attackOver(c,t,row,spotlight=false){
  if(!t||row&&(row.status!=='announced'&&!(spotlight&&row.status==='awaiting_announcement')||row.incoming?.drawAttempt||row.incoming?.result))return false;
  try{return actionStore.npcCannotAttack(c,t.sceneId,t.npcId,t.actorId,authorities);}catch{return false;}
 }
 // The attacked player and the channel that carries the attack, for /vc-roll defense-reconcile.
 function readSpotlightAttack(c,q){
  const spot=actionStore.readNpcSpotlightAnchor?.(c,q);
  return spot?{...spot,channelId:ownerChannel(c,spot.sceneId,spot.ownerUserId,sourceAuthority.inspectReference(spot.sourceRef,spot.sourceRevision))?.id}:null;
 }
 // A stop can leave an enemy's answer to a roll recorded but never offered. Reconciling that roll offers it.
 async function resumeRollAnswer(binding,{signal}={}){
  const c=binding.campaignId,q=rollMoveAttackRef(c,binding.requestRef);
  if(!actionStore.readNpcSpotlightAnchor?.(c,q)||['completed','cancelled'].includes(fear.read(c,q)?.status))return null;
  return recoverProgress({...binding,requestRef:q},{signal});
 }
 // Resume recorded choices, never invent a new one or repeat an RNG claim.
 async function recoverProgress(binding,{signal,staleOnly=false}={}){
  const c=binding.campaignId,q=binding.requestRef;
  if(isPreAttack(q)){
   if(knowledgeStore.proposal(c,q)?.cohortRef){
    const child=knowledgeStore.proposal(c,q),parent=knowledgeStore.proposal(c,child.cohortRef),paid=actionStore.readAggregatePeerPreAttackPayment(child.request),history=paid&&historicalPaidPeerScope(c,q),state=history?.state??peerPreAttackScope(c,q);
    if(binding.principal!==state.r.ownerUserId||binding.actorId!==state.r.actorId||binding.sceneId!==state.r.sceneId||binding.channelId!==state.route.channelId)throw Error('Current private aggregate affected owner required');
    if(paid){
     if(paid.deathRef){
      await verify(history.p,history.response,{route:state.route},signal);
      // Only the affected owner can recover their own death prompt. Never
      // expose a sibling's death state or authorize an attack roll here.
      if(history.paid.deathRef){
       if(!actionStore.readIncomingDeathOutcome(c,paid.deathRef))await presentDeath?.(c,paid.deathRef,{check,signal});
       else if(actionStore.inspectRecoveredLethalPeerPreparation(c,parent.request.sourceRef,{...authorities,knowledgeStore,turnStore})){
        const first=recoveredAggregateScope(c,parent.id),verified=await verifyRecoveredAggregate(c,parent.id,{signal});
        verified.validate();if(hash(first.evidence)!==hash(verified.evidence)||hash(recoveredAggregateScope(c,parent.id))!==hash(first))throw Error('Current recovered aggregate adjudication changed');
        const status=await adjudicateRecoveredPeer(c,parent.id,first,verified,{signal});
        return {status,content:status==='gm_deferred'?'Your recorded defense remains applied. The GM has deferred the original attempt. No payment or dice were repeated.':'Your recorded defense remains applied. The original attack remains held for reconciliation. No payment or dice were repeated.'};
       }
      }
      return {status:'held',content:'Your recorded defense remains applied. The original attack requires reconciliation. No payment or dice were repeated.'};
     }
     const {plan,p,response}=history,ref=plan.prospectiveRequest.id,action=actionStore.read(c,ref);
     await verify(p,response,{route:state.route},signal);
     if(action?.status==='cancelled'||actionStore.readNativeOwnerPreparationWithdrawal(c,child.request.sourceRef))return {status:'withdrawn',content:'The original attack is withdrawn. Recorded consequences remain.'};
     if(rolls.readDiceAttempt(c,ref)||action&&!['awaiting_notice','awaiting_player_roll'].includes(action.status))return {status:'aggregate_choice_recorded',content:'Your defense is recorded and applied. No new effects were generated.'};
     const refresh=()=>verifyAggregatePaid(c,parent,{signal});
     await refresh();
     const publication=rolls.readNoticePublication(c,ref);
     if(publication&&!publication.response)return {status:'publication_uncertain',content:'The original roll notice has no verified send response. No resend or new dice is permitted.'};
     await onPeerPrepared(sourceAuthority.inspectReference(child.request.sourceRef,child.request.sourceRevision),plan,{signal,refreshSource:refresh});
     return {status:'continued',content:'Your recorded defense is verified. No defense payments or dice were repeated.'};
    }
    const choice=await readPeerPreAttackChoice(c,q,{signal});
    if(choice){
     if(parent.planInput&&onPeerPrepared){const result=await continueStagedAggregate(parent,{signal});if(result)return result.receipt.deathRef?{status:'held',content:'Your recorded defense is applied. The original attack remains held.'}:{status:'continued',content:'Your recorded defense is applied. The original attacker has the roll controls.'};}
     return {status:'aggregate_choice_recorded',content:'Your defense choice is recorded. The original attack remains held; no dice or resources were changed.'};
    }
    await present(c,q,{signal});return {status:'aggregate_choice_pending',content:'Your original private defense controls are available. No dice or resources were changed.'};
   }
   if(isLethalPreparation(c,q)){
    const terminal=cancelledRecoveredPeerScope(c,q);
    if(terminal){
     const {state,p,response}=terminal;
     if(binding.principal!==state.r.ownerUserId||binding.actorId!==state.r.actorId||binding.sceneId!==state.r.sceneId||binding.channelId!==state.route.channelId)throw Error('Current private recovered peer owner required');
     await verify(p,response,{route:state.route},signal);signal?.throwIfAborted();check();
     if(hash(cancelledRecoveredPeerScope(c,q))!==hash(terminal))throw Error('Withdrawn recovered peer preparation changed');
     return {status:'withdrawn',content:'The original attack is withdrawn. Your recorded defense and its consequences remain. No new dice or effects were generated.'};
    }
    const first=recoveredPeerScope(c,q);
    if(binding.principal!==first.state.r.ownerUserId||binding.actorId!==first.state.r.actorId||binding.sceneId!==first.state.r.sceneId||binding.channelId!==first.state.route.channelId)throw Error('Current private recovered peer owner required');
    const verified=await verifyRecoveredPeer(c,q,{signal});verified.validate();
    let status=await adjudicateRecoveredPeer(c,q,first,verified,{signal});
    if(status==='gm_adjudicated'){
     const fresh=await verifyRecoveredPeer(c,q,{signal}),{validate,...proof}=fresh;
     const plan=first.plan??actionStore.prepareRecoveredLethalPeerPlan(c,first.s.id,proof,{...authorities,knowledgeStore,turnStore,check:validate});
     if(hash(plan.recoveredPeerEvidence)!==hash(proof))throw Error('Exact recovered roll plan changed');
     const ref=plan.prospectiveRequest.id,publication=rolls.readNoticePublication(c,ref);
     if(publication&&!publication.response)return {status:'publication_uncertain',content:'Your recorded defense remains applied. The original roll notice has no verified send response; no resend or new dice is permitted.'};
     await onPeerPrepared(first.s,plan,{signal,refreshSource:()=>verifyRecoveredPeer(c,q,{signal}),recovered:true});
     status='recovered_plan_ready';
    }
    return {status,content:status==='recovered_plan_ready'?'Your recorded defense is verified. The original attacker roll controls are available. No payment or dice were repeated.':status==='gm_deferred'?'Your recorded defense is verified. The GM has deferred the original attempt. No payment or dice were repeated.':'Your recorded defense is verified. The original action still requires fresh GM adjudication or reconciliation. No payment or dice were repeated.'};
   }
   return recoverPaidPeer(binding,{signal});
  }
  if(actionStore.read(c,q)?.status==='cancelled')return {status:'cancelled',content:'Your original action is closed. No new roll or interruption will be generated.'};
  const spot=actionStore.readNpcSpotlightAnchor?.(c,q);
  if(spot&&(spot.actorId!==binding.actorId||spot.sceneId!==binding.sceneId||spot.ownerUserId!==binding.principal))throw new Error('Exact private spotlight attack owner required');
  if(spot&&fear.read(c,q)?.status==='cancelled')return {status:'attack_ended',content:SPOTLIGHT_ENDED};
  const over=attackOver(c,spot??fear.read(c,q)?.terms,fear.read(c,q),!!spot);
  if(spot&&!fear.read(c,q)&&!over){const next=await begin(c,q,{signal});return {...next,content:'The saved spotlight attack is restored. No dice were redrawn.'};}
  if(!spot&&!fear.read(c,q)){
   const hold=rolls.readFearHold(c,q),r=rolls.readRequest(c,q);
   if(hold?.status!=='held')return {status:'no_interruption',content:'No recorded incoming interruption to recover.'};
   const ch=r&&ownerChannel(c,r.sceneId,r.ownerUserId,sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision));
   if(!r||r.actorId!==binding.actorId||r.sceneId!==binding.sceneId||r.ownerUserId!==binding.principal||ch?.id!==binding.channelId||rolls.readDiceAttempt(c,q)||rolls.readResultForRequest(c,q))throw new Error('Exact private unreserved Fear hold required');
   const decision=actionStore.inspectGmAttackDecision(c,q,authorities);
   if(decision.id!==hold.decisionRef)throw new Error('Saved Fear hold and GM decision differ');
   const next=await begin(c,q,{signal});return {...next,content:'The saved incoming interruption is restored. No dice were redrawn.'};
  }
  if(rolls.readResultForRequest(c,q))return {status:'owner_rolled',content:'Your original roll is already recorded. Use /vc-roll reconcile for that result.'};
  // Revocation is GM authority over an unexecuted attack, not renewed
  // authority over the historical declaration. Use current owner scope and
  // explicit access evidence even if that old declaration is no longer valid.
  const saved=fear.read(c,q);
  const revoked=saved?.status==='cancelled'&&saved.recoveryKind==='revoked_attack_access';
  if(revoked||over){
   const ownerScope=()=>{
    check();signal?.throwIfAborted();
    const r=spot??rolls.readRequest(c,q),a=r&&readActor(c,r.actorId),s=r&&sceneStore.readers.readScene(c,r.sceneId),ch=r&&ownerChannel(c,r.sceneId,r.ownerUserId,sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision));
    if(!r||r.actorId!==binding.actorId||r.sceneId!==binding.sceneId||r.ownerUserId!==binding.principal||a?.kind!=='pc'||a.status!=='active'||a.ownerUserId!==r.ownerUserId||a.controllerUserId!==r.ownerUserId||a.controlRole!=='owner'||a.controlRevision!==r.controlRevision||a.sceneId!==r.sceneId||s?.status!=='active'||!s.participants.some(p=>p.actorId===r.actorId&&p.userId===r.ownerUserId&&['present','late','guest'].includes(p.presence))||ch?.id!==binding.channelId||ch.permissionsVerified!==true||!(ch.kind==='party'||ch.recipientIds.length===1&&ch.recipientIds[0]===r.ownerUserId)||!ch.writerIds.includes(r.ownerUserId)||!spot&&rolls.readDelivery(c,r.noticeRef)?.channelId!==ch.id)throw new Error('Current affected owner recovery required');
    return hash([r,a,s,ch]);
   };
   const expected=ownerScope(),ch=sceneStore.readers.readChannel(c,binding.channelId),route={guildId:c,sceneId:binding.sceneId,channelId:binding.channelId,ownerUserId:binding.principal,gmRoleId:readGmRoleId(c),mode:ch.kind==='party'?'party':'private',...(ch.kind==='party'?{participantIds:ch.recipientIds}:{})};
   const first=await audiences.read(route,{signal}),second=await audiences.read(route,{signal});
   const current=()=>{if(ownerScope()!==expected||first.fingerprint!==second.fingerprint)throw new Error('Revoked attack recovery owner or audience changed');};
   current();
   const gm=gmSourceAuthority.authenticate(gmSourceAuthority.issueWorldFrame({campaignId:c,sceneId:binding.sceneId}));
   if(spot){actionStore.cancelEndedSpotlightAttack(gm,c,q,{...authorities,check:current});return {status:'attack_ended',content:SPOTLIGHT_ENDED};}
   actionStore.cancelRevokedFearAttack(gm,c,q,{...authorities,check:current});
   try{
    await refresh(scope(c,q),signal);current();
    if(actionStore.readNativeOwnerActionRollBinding?.(c,q))actionStore.inspectNativeOwnerActionRollBinding(c,q,authorities);else actionStore.inspectFeatureUseBinding(c,q,authorities);
    try{actionStore.inspectGmRollPass(c,q,authorities);}catch(error){
     if(error.message!=='Saved native GM roll arbitration required')throw error;
     actionStore.recordGmRollPass(gm,{campaignId:c,requestRef:q},{...authorities,check:current});
    }
    return {status:'revoked_attack_recovered',content:'The GM attack can no longer reach you. The interruption is cancelled; reserved Fear was released without spending or rolling. Your original roll is available.'};
   }catch(error){report(error,null,'revoked_continuation');return {status:'revoked_attack_stale_action',content:'The GM attack can no longer reach you. No Fear was spent or dice rolled. The original terms need fresh adjudication. Use /vc-roll withdraw request:'+q+' and declare anew.'};}
  }
  let state=await refresh(scope(c,q),signal);
  const identity=s=>[s.r.campaignId,s.r.sceneId,s.r.actorId,s.r.ownerUserId,s.route.channelId,s.source.id,s.source.revision];
  if(hash(identity(state).slice(0,5))!==hash([c,binding.sceneId,binding.actorId,binding.principal,binding.channelId]))throw new Error('Current private incoming recovery owner required');
  const expected=hash(identity(state)),current=()=>{signal?.throwIfAborted();if(hash(identity(scope(c,q)))!==expected)throw new Error('Incoming recovery scope changed');};
  await audiences.read(state.route,{signal});current();

  if(state.row.status==='awaiting_announcement'||state.row.status==='announced'&&!state.row.incoming){
   const next=await begin(c,q,{signal});return {...next,content:'Incoming interruption controls restored or verified. No dice redrawn.'};
  }
  let i=state.row.incoming;
  if(state.row.status==='announced'&&i&&!i.drawAttempt&&!i.result){
   const candidate=coordinator.readCandidate(c,q);current();
   if(hash(candidate)!==i.termsHash){
    coordinator.refreshIncoming(c,q,{check:current});
    const next=await present(c,q,{signal});return {...next,content:'The GM attack terms changed. Review the new private defense controls before any dice. Prior defense choices remain recorded but do not authorize these new terms. No additional Fear was reserved.'};
   }
  }
  if(!i)return {status:'no_interruption',content:'No pending incoming interruption.'};
  if(staleOnly)return {status:'current_terms',content:'The attack terms changed during recovery. Review the current controls again. No defense choice was made and no dice were rolled.'};
  if(i.result){
   const confirmation=interactionReceipts.read(i.result.choiceRef);
   if(confirmation&&confirmation.processing!=='committed'){
    await recoverChoice(c,q,i.result.choiceRef,{signal,current});
    reconcileChoice(c,q,i.result.choiceRef,i.result,current);
   }
   if(!i.result.roll.success||actionStore.readIncomingDamage(c,i.terms.id)){
    const receipt=actionStore.readIncomingDamage(c,i.terms.id);
    // Repair exact original component bookkeeping where available.
    const ref=receipt?.ownerChoice?.id??i.result.choiceRef,outcome=receipt??i.result;
    const saved=interactionReceipts.read(ref);
    if(saved&&saved.processing!=='committed'){
     await recoverChoice(c,q,ref,{signal,current});
     reconcileChoice(c,q,ref,outcome,current);
    }
    const done=finish(c,q,current);
    if(['completed','reaction_pending'].includes(done.status)&&i.result.roll.success){const follow=await onNpcHitSettled?.(c,q,{signal});if(follow&&done.followPending)return {...done,content:done.content+postAttackMovementText(follow)};}
    return done;
   }
  }
  if(i.status==='ready'&&!i.result){
   if(i.drawAttempt)return {status:'held_entropy',content:'The recorded GM dice attempt has an uncertain outcome. It remains held; no dice were redrawn.'};
   const ref=i.choices.at(-1)?.id,accepted=await recoverChoice(c,q,ref,{signal,current});
   if(!confirmsIncomingDefense(accepted.proof.decision)||hash(accepted.proof)!==hash(i.choices.at(-1)))throw new Error('Exact recorded defense confirmation required');
   const result=coordinator.rollIncoming(c,q,{check:accepted.recheck,readReview:()=>evidence(i.review.id),readChoice:()=>evidence(ref),rng});
   reconcileChoice(c,q,ref,result,current);
   if(!result.roll.success)return finish(c,q,current);
   const next=await present(c,q,{signal});return {...next,content:'Your recorded defense confirmation was applied. The first GM attack roll is saved; choose Armor using the private controls.'};
  }
  const phase=stage(state);
  if(!phase)return {status:'no_pending_defense',content:'No pending incoming defense controls.'};
  // If the owner already clicked before an interrupted commit, that exact
  // observed decision is the only eligible recovery. Multiple unresolved
  // choices are intentionally held rather than choosing one for the owner.
  const promptRef='incoming-prompt:'+promptKey(c,q,phase,i.offerRevision),refs=decisionStore.incomingChoiceRefs(c,q,promptRef).filter(ref=>ref!==i.review?.id&&!i.choices?.some(choice=>choice.id===ref));
  if(refs.length>1)throw new Error('Multiple uncommitted incoming owner choices require reconciliation');
  if(refs.length){
   const ref=refs[0],accepted=await recoverChoice(c,q,ref,{signal,current});
   if(hash({...promptFor(scope(c,q),phase),audienceFingerprint:accepted.p.audienceFingerprint})!==hash(accepted.p))throw new Error('Recorded incoming choice stakes changed');
   let outcome;
   if(phase==='review')outcome=coordinator.reviewIncoming(c,q,{check:accepted.recheck,readEvidence:()=>evidence(ref)});
   else if(phase==='defense'){
    outcome=coordinator.recordIncomingDefense(c,q,{check:accepted.recheck,readEvidence:()=>evidence(ref)});
    if(confirmsIncomingDefense(accepted.proof.decision)){
     outcome=coordinator.rollIncoming(c,q,{check:accepted.recheck,readReview:()=>evidence(i.review.id),readChoice:()=>evidence(ref),rng});
     reconcileChoice(c,q,ref,outcome,current);
     if(!outcome.roll.success)return finish(c,q,current);
     const next=await present(c,q,{signal});return {...next,content:'Your recorded defense confirmation was applied. The first GM attack roll is saved; choose Armor using the private controls.'};
    }
   }else{outcome=damage.commit(c,q,ref);reconcileChoice(c,q,ref,outcome,current);const done=finish(c,q,current);if(['completed','reaction_pending'].includes(done.status)){const follow=await onNpcHitSettled?.(c,q,{signal});if(follow&&done.followPending)return {...done,content:done.content+postAttackMovementText(follow)};}return done;}
   reconcileChoice(c,q,ref,outcome,current);
  }else if(phase==='defense'&&i.review){
   const last=i.choices.at(-1),ref=last?.decision==='withhold_defense'?last.id:!last?i.review.id:null;
   if(ref&&interactionReceipts.read(ref)?.processing!=='committed'){
    await recoverChoice(c,q,ref,{signal,current});reconcileChoice(c,q,ref,i,current);
   }
  }
  const next=await present(c,q,{signal});
  return {...next,content:'Your current incoming defense controls are available. No dice were redrawn and no new choice was made.'};
 }
 function observedBinding(e){
  if(closed||!wasObserved(e)||e.client!==client||e.user?.bot!==false||e.isButton?.()!==true||![e.id,e.guildId,e.channelId,e.user.id,e.message?.id].every(id))throw new Error('Observed native incoming owner control required');
  const m=parse(e);if(!m)throw new Error('Native incoming button required');
  const {p,response}=readDelivered(e.guildId,m[1]);
  if(e.user.id!==p.ownerUserId||e.channelId!==p.channelId||e.message.id!==response.messageId||!p.payload.components[0].components.some(b=>b.custom_id===e.customId))throw new Error('Exact private affected-owner incoming control required');
  const binding={id:e.id,campaignId:e.guildId,sceneId:p.sceneId,actorId:p.actorId,principal:e.user.id,channelId:e.channelId,messageId:e.message.id,promptRef:p.id,tokenHash:hash(e.customId)};
  return {binding,p,response,m};
 }
 function bindingFor(e){
  const {binding,p}=observedBinding(e),state=scope(e.guildId,p.requestRef);
  if(state.route.channelId!==p.channelId)throw Error('Exact private affected-owner incoming control required');
  return binding;
 }
 // A paid preparation is historical evidence, not live targeting authority.
 // An exact committed replay is a no-op even after the final HP interruption.
 function committedPaidReplay(e){
  const t=interactionReceipts.read(e.id);
  if(t?.processing!=='committed'||t.ack!=='deferred')return false;
  const {binding,p,response,m}=observedBinding(e);
  if(p.phase!=='peer_pre_attack')return false;
  if(t.bindingHash!==hash(binding)||hash(t.binding)!==hash(binding))throw Error('Native interaction identity conflict');
  const offer=knowledgeStore.proposal(e.guildId,p.requestRef);
  if(!offer?.request)return false;
  let paid;
  if(offer.cohortRef){
   const parent=knowledgeStore.proposal(e.guildId,offer.cohortRef),aggregate=actionStore.readAggregatePeerPreAttackPayment(offer.request);
   if(!aggregate)return false;
   if(aggregate.deathRef?actionStore.readNativeOwnerActionRollPlan(e.guildId,offer.request.sourceRef)!==null:actionStore.readNativeOwnerActionRollPlan(e.guildId,offer.request.sourceRef)?.aggregateDefensePaymentHash!==hash(aggregate))throw Error('Exact committed aggregate defense plan required');
   const review=aggregate.capture.reviews.find(v=>cohortChildKey(v)===p.requestRef);
   if(!review||hash(parent)!==hash(cohortOffer(offer.request,aggregate.capture,parent?.planInput))||hash(cohortChild(parent,review))!==hash(offer))throw Error('Exact committed aggregate defense offer required');
   paid=aggregate.entries.find(v=>v.review.scopeHash===review.scopeHash);
   if(!paid)throw Error('Exact committed aggregate defense choice required');
  }else{
   if(preAttackKey(offer.request)!==p.requestRef)return false;
   paid=actionStore.readPeerPreAttackPayment(offer.request);
  }
  if(!paid)return false;
  const choice=paid.choice,decision=decisionStore.get(e.id);
  const record={kind:'native_incoming_owner_choice',interactionId:e.id,campaignId:e.guildId,sceneId:p.sceneId,actorId:p.actorId,principal:p.ownerUserId,channelId:p.channelId,messageId:response.messageId,promptRef:p.id,requestRef:p.requestRef,termsHash:p.termsHash,resultHash:p.resultHash,decision:m[2],purpose:'incoming_defense_choice',audienceFingerprint:p.audienceFingerprint,audienceGmRoleId:p.gmRoleId};
  if(choice.id!==e.id||choice.actorId!==p.actorId||choice.ownerUserId!==p.ownerUserId||choice.sceneId!==p.sceneId||choice.termsHash!==p.termsHash||choice.reviewHash!==offer.reviewHash||choice.decision!==(m[2]==='prearmor'?armorAttackDefenseDecision:'confirm_base_defenses')||!['prearmor','confirm'].includes(m[2])||hash(decision)!==hash({record,customId:e.customId})||hash(t.receipt)!==hash({id:'incoming-choice:'+hash(e.id),hash:hash(choice)}))throw Error('Exact committed paid peer interaction required');
  return true;
 }
 async function handle(e,{signal}={}){
  check();signal?.throwIfAborted();
  if(committedPaidReplay(e))return {handled:true,status:'already_claimed'};
  const binding=bindingFor(e),signature=hash(binding),current=()=>{signal?.throwIfAborted();if(hash(bindingFor(e))!==signature)throw new Error('Incoming owner control changed');};
  const claim=interactionReceipts.claim(binding,{check:current});
  if(!claim.created){
   // A committed hit survives an interrupted transport. Reconcile only the
   // already observed defender choice, never infer one or repeat dice.
   const {p}=readDelivered(e.guildId,parse(e)[1]),q=p.requestRef,c=e.guildId,hit=actionStore.readPeerHit?.(c,q);
   if(hit&&claim.row.processing!=='committed'&&claim.row.ack==='deferred')try{
    await sceneQueue.enqueue(JSON.stringify([binding.campaignId,binding.sceneId]),async()=>{
     const accepted=await recoverChoice(c,q,e.id,{signal,current});
     if(p.phase==='damage_dice'){
      const saved=actionStore.readPeerDamageDiceDefense(c,q);
      if(!saved&&hash({...promptFor(scope(c,q),'damage_dice'),audienceFingerprint:accepted.p.audienceFingerprint})!==hash(accepted.p))throw Error('Recorded defense dice stakes changed');
      const outcome=actionStore.commitPeerDamageDiceDefense(c,q,e.id,{...authorities,check:accepted.recheck,readDiceChoice:()=>evidence(e.id),rng});
      reconcileChoice(c,q,e.id,outcome,current);await present(c,q,{signal});return;
     }
     if(!actionStore.readIncomingDamage(c,hit.id)&&hash({...promptFor(scope(c,q),'armor'),audienceFingerprint:accepted.p.audienceFingerprint})!==hash(accepted.p))throw Error('Recorded peer defense stakes changed');
     const outcome=actionStore.commitPeerHitDamage(c,q,e.id,{...authorities,check:accepted.recheck,readArmorChoice:()=>evidence(e.id),rng});
     reconcileChoice(c,q,e.id,outcome,current);
     await presentPeerDeaths(c,q,{check,signal});
     if(!actionStore.readPeerHitCompletion(c,q).deathPending)await onPeerSettled?.(c,actionStore.readPeerHit(c,q).requestRef,{signal});
    });
   }catch(error){report(error,e,'peer_recovery');}
   return {handled:true,status:'already_claimed'};
  }
  let step='defer';
  async function reply(content){
   interactionReceipts.claimReply(e.id,{check:()=>{}});
   try{await e.editReply({content,allowedMentions:{parse:[]}});interactionReceipts.finishReply(e.id,'delivered',{check:()=>{}});}
   catch(error){interactionReceipts.finishReply(e.id,'uncertain',{check:()=>{}});report(error,e,'reply');}
  }
  try{
   if(e.deferred||e.replied||typeof e.deferReply!=='function'||typeof e.editReply!=='function')throw new Error('Fresh native incoming acknowledgement required');
   // Owner ruling 2026-12-18: in a shared party channel the defense dice and results are visible to the table.
   const ch=sceneStore.readers.readChannel(e.guildId,e.channelId),table=ch?.kind==='party'&&ch.recipientIds?.length>1;
   await e.deferReply(table?{}:{flags:MessageFlags.Ephemeral});interactionReceipts.acknowledge(e.id,'deferred',{check:()=>{}});step='effects';
   return await sceneQueue.enqueue(JSON.stringify([binding.campaignId,binding.sceneId]),async()=>{
    current();const m=parse(e),c=e.guildId,{p,response}=readDelivered(c,m[1]),q=p.requestRef;
    const state=await refresh(scope(c,q),signal),expected=promptFor(state,p.phase);
    if(state.peer&&p.peerAuthority&&hash(p.peerAuthority)!==hash(state.peerAuthority)){
     // An observed stale button is only a refresh request. It cannot choose
     // mitigation or claim entropy, even when the new terms are identical.
     if(p.peerAuthority.sceneRevision!==state.peerAuthority.sceneRevision||hash({...promptFor(state,p.phase,p.peerAuthority),audienceFingerprint:p.audienceFingerprint})!==hash(p))throw Error('Exact prior peer defense prompt required');
     await verify(p,response,state,signal);current();
     const next=await present(c,q,{signal,refreshFrom:p});current();
     interactionReceipts.complete(e.id,{id:'incoming-stale-control:'+hash(e.id),hash:hash(next)},{check:current});step='receipt';
     await reply('Your attendance changed. Use the fresh private defense controls to make your choice. No dice or resources were changed.');return {handled:true,status:'committed'};
    }
    if(hash({...expected,audienceFingerprint:p.audienceFingerprint})!==hash(p))throw new Error('Incoming control no longer current');
    await verify(p,response,state,signal);current();
    // A click against current but mechanically stale terms is a recovery
    // opportunity, not acceptance of a revised attack. Do not store it as a
    // defense choice or execute dice. Only affirmative revocation or an
    // independently compiled different candidate can supersede the offer.
    if(state.row.status==='announced'&&!state.row.incoming?.drawAttempt&&!state.row.incoming?.result){
     let changed=false;
     try{changed=hash(coordinator.readCandidate(c,q))!==state.row.incoming.termsHash;}catch(error){
      if(!attackOver(c,state.row.terms,state.row))throw error;
      changed=true;
     }
     if(changed){
      const recovery=await recoverProgress({...binding,requestRef:q},{signal,staleOnly:true});current();
      interactionReceipts.complete(e.id,{id:'incoming-stale-control:'+hash(e.id),hash:hash(recovery)},{check:current});step='receipt';
      await reply(recovery.content);return {handled:true,status:'committed'};
     }
    }
    if(state.preAttack&&decisionStore.incomingChoiceRefs(c,q,p.id).length)throw Error('Peer pre-attack choice already recorded; no replacement');
    const record={kind:'native_incoming_owner_choice',interactionId:e.id,campaignId:c,sceneId:p.sceneId,actorId:p.actorId,principal:p.ownerUserId,channelId:p.channelId,messageId:response.messageId,promptRef:p.id,requestRef:q,termsHash:p.termsHash,resultHash:p.resultHash,decision:m[2],purpose:({review:'incoming_defense_review',defense:'incoming_defense_choice',peer_pre_attack:'incoming_defense_choice',armor:'incoming_armor_choice',damage_dice:'incoming_damage_dice_choice'})[p.phase],audienceFingerprint:p.audienceFingerprint,audienceGmRoleId:p.gmRoleId};
    decisionStore.put({record,customId:e.customId});await sources.ingest(e.id,{signal});await verify(p,response,scope(c,q),signal);current();
    if(hash({...promptFor(scope(c,q),p.phase),audienceFingerprint:p.audienceFingerprint})!==hash(p))throw new Error('Incoming prompt changed before commit');
    let outcome,content,advance=false;
    const readEvidence=()=>evidence(e.id);
    if(state.preAttack){
     outcome=readEvidence();
     interactionReceipts.complete(e.id,{id:'incoming-choice:'+hash(e.id),hash:hash(outcome)},{check:current});step='receipt';
     if(state.preAttack.cohortRef&&onPeerPrepared&&knowledgeStore.proposal(c,state.preAttack.cohortRef)?.planInput){
      try{const result=await continueStagedAggregate(knowledgeStore.proposal(c,state.preAttack.cohortRef),{signal});await reply(result?.receipt.deathRef?'Your pre-attack defense choice is recorded. The original attack remains held.':result?'Your pre-attack defense is recorded and applied. The original attacker has the roll controls.':'Your pre-attack choice is recorded. The attack remains held while other defenses are resolved.');}
      catch(error){report(error,e,'aggregate_peer_preparation');await reply('Your defense choice is recorded. Continuation needs reconciliation. Do not choose again. Use /vc-roll defense-reconcile request:'+q);}
     }else if(state.preAttack.planInput&&onPeerPrepared){
      try{const result=await continueStagedPeer(state.preAttack,{signal});await reply(result.receipt.deathRef?'Your Armor payment and final HP mark are recorded. '+(result.deathPresented?'Choose your private death move.':'Your private death controls need recovery. Use /vc-player death-review request:incoming-death:'+result.receipt.deathRef+'.')+' The original attack remains held.':'Your pre-attack defense is recorded and applied. The original attacker has the roll controls.');}
      catch(error){report(error,e,'peer_preparation');await reply('Your pre-attack defense choice is recorded. Continuation needs reconciliation; any committed payment and dice remain recorded. Do not choose again. Use /vc-roll defense-reconcile request:'+q);}
     }else await reply('Your pre-attack defense choice is recorded. The attack remains held; no dice or resources were changed.');
     return {handled:true,status:'committed'};
    }
    if(p.phase==='damage_dice'){outcome=actionStore.commitPeerDamageDiceDefense(c,q,e.id,{...authorities,check:current,readDiceChoice:readEvidence,rng});content='Defense dice recorded. Choose damage mitigation.';advance=true;}
    else if(p.phase==='review'){outcome=coordinator.reviewIncoming(c,q,{check:current,readEvidence});content='Attack reviewed. Choose your defense.';advance=true;}
    else if(p.phase==='defense'){
     outcome=coordinator.recordIncomingDefense(c,q,{check:current,readEvidence});
     content='Defense held. The GM has not rolled.';
     if(m[2]==='confirm'||m[2]==='prearmor'){
      outcome=coordinator.rollIncoming(c,q,{check:current,readReview:()=>evidence(outcome.review.id),readChoice:readEvidence,rng});
      const retaliation=outcome.attackStress?' Attacker Stress marked: '+outcome.attackStress.stressMarked+'.'+(outcome.attackStress.hpMarked?' Attacker HP marked from Stress overflow: '+outcome.attackStress.hpMarked+'.':'')+' ':'';
      const mark=outcome.preAttackDefense?.markEffects;
      const payment=outcome.preAttackDefense?'Armor marked: 1. '+(mark?.stressMarked?'Stress marked: '+mark.stressMarked+'. ':'')+(mark?.hpMarked?'HP marked from Stress overflow: '+mark.hpMarked+'. ':'')+(mark?.hopeGain?'Hope gained: '+mark.hopeGain+'. ':'')+(mark?.newVulnerable?'You are now Vulnerable. ':'')+(outcome.preAttackDefense.face===undefined?(state.row.incoming.terms.preAttackDefense?.kind==='evasion_armor_score'?'Evasion for this attack: '+outcome.roll.difficulty+'. ':'Attack disadvantage applied (cancels existing advantage). '):'Evasion die: '+outcome.preAttackDefense.face+'. Evasion for this attack: '+outcome.roll.difficulty+'. '):'';
      const fearSpent=fear.read(c,q).terms.baseCost?'Fear spent: 1. ':'';
      if(outcome.roll.success){content=retaliation+payment+'The attack hits. '+fearSpent+'Choose whether to mark Armor.';advance=true;}
      else{const done=finish(c,q,current);content=retaliation+payment+'The attack misses ('+outcome.roll.total+'). '+fearSpent+done.content;}
     }
    }else{
     outcome=state.peer?actionStore.commitPeerHitDamage(c,q,e.id,{...authorities,check:current,readArmorChoice:readEvidence,rng}):damage.commit(c,q,e.id);const done=finish(c,q,current);
     content='HP marked: '+outcome.outcome.hpMarks+'. Armor marked: '+(outcome.after.armorSlots.current-outcome.before.armorSlots.current+(outcome.outcome.armorRecovery?.cleared??0))+'. '+(outcome.outcome.armorRecovery?'Armor cleared: 1 (Absorbing). ':'')+(outcome.outcome.stressMarked?'Stress marked: '+outcome.outcome.stressMarked+'. ':'')+(outcome.outcome.hopeGain?'Hope gained: '+outcome.outcome.hopeGain+'. ':'')+(outcome.outcome.retaliationRoll?'Armor retaliation d4: '+outcome.outcome.retaliationRoll.face+'. '+(state.peer?(outcome.outcome.retaliationRoll.face===4?'Retaliation triggered. ':''):'Attacker Stress marked: '+outcome.outcome.retaliationRoll.stressMarked+'. '+(outcome.outcome.retaliationRoll.hpMarked?'Attacker HP from Stress overflow: '+outcome.outcome.retaliationRoll.hpMarked+'. ':'')):'')+(outcome.outcome.lastSlotRoll?'Last-slot Armor d6: '+outcome.outcome.lastSlotRoll.face+(outcome.outcome.lastSlotRoll.waived?' (slot preserved). ':'. '):'')+done.content;
    }
    interactionReceipts.complete(e.id,{id:'incoming-choice:'+hash(e.id),hash:hash(outcome)},{check:()=>{}});step='receipt';
    // The damage interaction is already durably recorded. A staged
    // post-hit decision may finish travel on an explicit pass, or retain
    // the pending plan while the owner reacts. Report only committed travel.
    const deferredPostHit=!state.peer&&p.phase==='armor'&&!outcome.outcome.deathChoiceRequired&&Boolean(actionStore.readNpcPostAttackReactionHold?.(c,q));
    if(deferredPostHit)try{const follow=await onNpcHitSettled?.(c,q,{signal});content+=postAttackMovementText(follow);}catch(error){report(error,e,'post_hit_reaction');}
    await reply(content);if(advance)await present(c,q,{signal});
    if(state.peer&&p.phase==='armor')try{await presentPeerDeaths(c,q,{check,signal});if(!actionStore.readPeerHitCompletion(c,q).deathPending)await onPeerSettled?.(c,actionStore.readPeerHit(c,q).requestRef,{signal});}catch(error){report(error,e,'peer_continuation');}
    if(!deferredPostHit&&!state.peer&&p.phase==='armor'&&!outcome.outcome.deathChoiceRequired)try{await onNpcHitSettled?.(c,q,{signal});}catch(error){report(error,e,'post_hit_reaction');}
    return {handled:true,status:'committed'};
   });
  }catch(error){
   report(error,e,step);try{
    const row=interactionReceipts.read(e.id);if(row.ack==='claimed')interactionReceipts.acknowledge(e.id,'uncertain',{check:()=>{}});
    const held=interactionReceipts.hold(e.id,step,{check:()=>{}});if(!closed&&!signal?.aborted&&held.ack==='deferred'&&held.reply==='not_started'){const q=readDelivered(e.guildId,parse(e)[1]).p.requestRef;await reply(isPreAttack(q)?'Your pre-attack defense needs reconciliation. No attack has rolled; do not make another defense choice.':actionStore.readPeerHit?.(e.guildId,q)?'This incoming action needs GM reconciliation. Confirmed dice and resources remain recorded; do not make a different defense choice.':'This incoming action needs reconciliation. Confirmed dice and resources remain recorded; nothing was retried. Use /vc-roll defense-reconcile request:'+q);}
   }catch(error){report(error,e,'receipt');}
   return {handled:true,status:'native_review_required'};
  }
 }
 // SRD pp. 50,53,74: publish each unresolved owner death window only
 // after the compound hit has settled. Reuse this on transport recovery.
 async function presentPeerDeaths(c,q,{check=()=>{},signal}={}){
  const completion=actionStore.readPeerHitCompletion(c,q);if(!completion?.deathPending)return;
  const refs=[completion.hitRef,completion.attackerDeathRef].filter(Boolean);
  for(const ref of refs)if(actionStore.readIncomingDeath(c,ref)&&actionStore.readIncomingDeathOutcome(c,ref)?.status!=='resolved')await presentDeath?.(c,ref,{check,signal});
 }
 return Object.freeze({readSpotlightAttack,resumeRollAnswer,begin,present,presentPeerPreAttack,presentAggregatePeerPreAttack,stagePeerPreAttackOffer,readStagedOffer,inspectStagedOffer,publishStagedOffer,readPeerPreAttackChoice,preparePeerPreAttackPlan,readPaidPeerRecoveryOwner,refreshPaidPeerRoll,resumePostHit,presentPeer:async(c,q,opts)=>{
  const children=actionStore.readPeerHits?.(c,q)??[];
  if(children.length){
   // Each prompt is independently private and bound to its child reference.
   for(const child of children){const completion=actionStore.readPeerHitCompletion(c,child.id);if(!completion)await present(c,child.id,opts);else if(completion.deathPending)await presentPeerDeaths(c,child.id,opts);}
   const aggregate=actionStore.readPeerHitCompletion(c,q);return {status:!aggregate?'peer_pending':aggregate.deathPending?'peer_death_pending':'peer_settled'};
  }
  const hit=actionStore.readPeerHit?.(c,q);if(!hit)return null;const completion=actionStore.readPeerHitCompletion(c,q);if(completion?.deathPending)await presentPeerDeaths(c,q,opts);return completion?{status:actionStore.readPeerHitCompletion(c,q).deathPending?'peer_death_pending':'peer_settled'}:present(c,q,opts);},recoverProgress,handle,claimsRoute:e=>!!parse(e),close(){closed=true;}});
}
