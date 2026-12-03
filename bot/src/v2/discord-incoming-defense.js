import {createHash} from 'node:crypto';
import {MessageFlags} from 'discord.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createDiscordMessageReader,matchesDeliveredBotMessage} from './discord-message-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {createComponentChoiceSources} from './component-choice-sources.js';
import {deathPromptPayload} from './death-prompts.js';
import {createDiscordFearAnnouncements} from './discord-fear-announcements.js';
import {createIncomingDamageAuthority} from './rules/incoming-damage-authority.js';
import {RANGE_BANDS} from './rules/encounter-state.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
export const incomingDefensePrefix='vk2def:';
const parse=e=>/^vk2def:([a-f0-9]{64}):(review|confirm|hold|armor|noarmor)$/.exec(e?.customId??'');
const promptKey=(c,q,stage,revision=1)=>hash(revision===1?[c,q,stage]:[c,q,stage,revision]);
const choices={review:[['review','Review incoming attack']],defense:[['confirm','Confirm base defenses'],['hold','Hold for another defense']],armor:[['armor','Mark 1 Armor Slot'],['noarmor','Take damage without Armor']]};

/** Exclusive-router component adapter. Native terms, not model prose, define
 * every control. Existing decision and interaction stores own observation;
 * immutable private journal records bind each prompt to its exact delivery. */
export function createDiscordIncomingDefense({client,sceneStore,actionStore,authorities,coordinator,knowledgeStore,decisionStore,interactionReceipts,wasObserved,sceneQueue,readGmRoleId,rng,clock=()=>Date.now(),onError=()=>{}}){
 const fear=actionStore.fear,rolls=actionStore.rolls,{sourceAuthority,gmSourceAuthority,readActor}=authorities;
 const audiences=createDiscordAudienceReader({client}),intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
 let closed=false;
 const check=()=>{authorities.check();if(closed)throw new Error('Native incoming defense closed');};
 const report=(error,event,stage)=>{try{onError(error,{interactionId:event?.id??null,stage:'native_incoming_'+stage});}catch{}};
 const journal=(c,key)=>knowledgeStore.proposal(c,'incoming-prompt:'+key);
 const save=(row,options)=>knowledgeStore.propose(row,options);
 function scope(c,q){
  check();const spot=actionStore.readNpcSpotlightAnchor?.(c,q)??null,r=spot??rolls.readRequest(c,q),row=fear.read(c,q),actor=r&&readActor(c,r.actorId),source=r&&sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),channel=r&&sceneStore.ownerPrivateChannel(c,r.sceneId,r.ownerUserId);
  if(!r||!row||!source||source.campaign!==c||source.scene!==r.sceneId||source.principal!==r.ownerUserId||source.recipients.length!==1||source.recipients[0]!==r.ownerUserId||!source.actors.includes(r.actorId)||actor?.kind!=='pc'||actor.status!=='active'||actor.ownerUserId!==r.ownerUserId||actor.controllerUserId!==r.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==r.controlRevision||!channel||channel.permissionsVerified!==true||channel.recipientIds.length!==1||channel.recipientIds[0]!==r.ownerUserId||!channel.writerIds.includes(r.ownerUserId)||!spot&&rolls.readDelivery(c,r.noticeRef)?.channelId!==channel.id)throw new Error('Current private affected owner and interrupted action required');
  const route={guildId:c,sceneId:r.sceneId,channelId:channel.id,ownerUserId:r.ownerUserId,gmRoleId:readGmRoleId(c),mode:'private'};
  return {r,row,source,route,actor};
 }
 async function refresh(state,signal){
  const event=sourceAuthority.eventForReference(state.source.id);
  await intake.ingest({...state.route,messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});
  signal?.throwIfAborted();return scope(state.r.campaignId,state.r.id);
 }
 const route=(c,q)=>scope(c,q).route;
 function readApproachBand(c,q){
  const move=actionStore.readNpcSpotlightMovement?.(c,q);
  if(!move)return null;
  const {row}=scope(c,q),{campaignId,sceneId,npcId,actorId}=row.terms;
  const band=move.after?.find(r=>[r.first,r.second].includes(actorId)&&[r.first,r.second].includes(npcId))?.band;
  if(move.kind!=='native_npc_spotlight_movement'||move.attackRef!==q||move.effectsCommitted!==true||move.campaignId!==campaignId||move.sceneId!==sceneId||move.actorId!==actorId||move.npcId!==npcId||!RANGE_BANDS.includes(band))throw Error('Exact owner-scoped NPC approach receipt required');
  return band;
 }
 const announcements=createDiscordFearAnnouncements({client,coordinator,fearStore:fear,readRoute:route,readApproachBand});
 function stage(state){
  const i=state.row.incoming;
  if(state.row.status==='announced'&&i&&!i.result)return i.review?'defense':'review';
  if(state.row.status==='executing'&&i?.status==='awaiting_armor'&&!actionStore.readIncomingDamage(state.r.campaignId,i.terms.id))return 'armor';
  return null;
 }
 function promptFor(state,phase){
  const {r,row,route}=state,i=row.incoming,key=promptKey(r.campaignId,r.id,phase,i?.offerRevision);
  if(!i||hash(i.terms)!==i.termsHash||stage(state)!==phase)throw new Error('Current native incoming defense phase required');
  const armor=phase==='armor'?actionStore.readPcDefenses(r.campaignId,r.actorId):null;
  const allowed=phase==='armor'?choices.armor.filter(([v])=>v!=='armor'||i.terms.defenses.armorAllowed&&armor.armorSlots.current<armor.armorSlots.max&&i.result.damage.total>0):choices[phase];
  const content=phase==='review'?(i.offerRevision?'Incoming attack terms changed. Review the new terms. ':'')+'An NPC is making an incoming '+i.terms.damageType+' attack. Your Evasion is '+i.terms.evasion+'. Review your defensive options before the GM rolls.':
    phase==='defense'?'Confirm ordinary defenses, or hold if you have another applicable defense. No attack dice or Fear have been spent yet.':
    'Incoming attack: '+i.result.roll.total+' vs Evasion '+i.terms.evasion+'. Damage '+i.result.damage.total+' '+i.terms.damageType+'. Choose whether to mark one available Armor Slot to reduce severity.';
  const payload={content,components:[{type:1,components:allowed.map(([v,label])=>({type:2,style:v==='hold'||v==='noarmor'?2:1,label,custom_id:incomingDefensePrefix+key+':'+v}))}]};
  return {id:'incoming-prompt:'+key,key,campaignId:r.campaignId,kind:'native_incoming_prompt',requestRef:r.id,sceneId:r.sceneId,actorId:r.actorId,ownerUserId:r.ownerUserId,controlRevision:r.controlRevision,channelId:route.channelId,gmRoleId:route.gmRoleId,phase,termsHash:i.termsHash,resultHash:i.result?hash(i.result):null,armorRevision:armor?.revision??null,payload,payloadHash:hash(deathPromptPayload(payload)),publicationAuthority:false};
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
  const channel=await channelFor(state.route),m=await channel.messages.fetch({message:response.messageId,force:true}),audience=await audiences.read(state.route,{signal});
  if(audience.fingerprint!==p.audienceFingerprint||!matchesDeliveredBotMessage(m,{guildId:p.campaignId,channelId:p.channelId},response.messageId,client.user?.id)||
   hash(deathPromptPayload(m))!==p.payloadHash)throw new Error('Exact native incoming prompt readback required');
  return m;
 }
 async function present(c,q,{signal}={}){
  let state=scope(c,q);const phase=stage(state);
  if(!phase)return {status:'no_pending_defense'};
  state=await refresh(state,signal);
  const expected=promptFor(state,phase),current=()=>{signal?.throwIfAborted();if(hash(promptFor(scope(c,q),phase))!==hash(expected))throw new Error('Incoming prompt terms changed');};
  const audience=await audiences.read(state.route,{signal});current();
  const row={...expected,audienceFingerprint:audience.fingerprint},old=journal(c,row.key);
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
  if(!save(row,{check:current,claim:true}).created)throw new Error('Native incoming prompt already claimed');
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
  const source=sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),ch=sceneStore.ownerPrivateChannel(c,r.sceneId,r.ownerUserId),event=sourceAuthority.eventForReference(source.id);
  if(!ch)throw new Error('Native incoming owner route required');
  await intake.ingest({guildId:c,channelId:ch.id,sceneId:r.sceneId,ownerUserId:r.ownerUserId,gmRoleId:readGmRoleId(c),mode:'private',messageId:event.messageId,userId:event.userId,actorId:event.actorId},{signal});current();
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
  const env=decisionStore.get(ref),r=env?.record,m=/^vk2def:([a-f0-9]{64}):(review|confirm|hold|armor|noarmor)$/.exec(env?.customId??'');
  if(!m||r?.interactionId!==ref||r.kind!=='native_incoming_owner_choice')return null;
  const {p,response}=readDelivered(r.campaignId,m[1]),button=p.payload.components[0].components.find(b=>b.custom_id===env.customId);
  if(!button||r.promptRef!==p.id||r.messageId!==response.messageId||r.channelId!==p.channelId||r.sceneId!==p.sceneId||r.actorId!==p.actorId||r.principal!==p.ownerUserId||r.requestRef!==p.requestRef||r.termsHash!==p.termsHash||r.resultHash!==p.resultHash||r.decision!==m[2]||r.audienceFingerprint!==p.audienceFingerprint||r.audienceGmRoleId!==p.gmRoleId||r.purpose!==({'review':'incoming_defense_review','defense':'incoming_defense_choice','armor':'incoming_armor_choice'}[p.phase]))throw new Error('Persisted native incoming choice requires reconciliation');
  return r;
 }
 const sources=createComponentChoiceSources({decisionReader:{readNative},sceneStore,sourceAuthority,audienceReader:audiences});
 function evidence(ref){
  const r=readNative(ref),event=r&&sceneStore.readers.readMessage(r.campaignId,ref);
  if(!r||event?.origin!=='discord_component')throw new Error('Authenticated incoming component source required');
  const proof=sourceAuthority.authenticate({campaignId:r.campaignId,messageId:ref,userId:r.principal,actorId:r.actorId}),i=fear.read(r.campaignId,r.requestRef)?.incoming;
  if(!i||i.termsHash!==r.termsHash||i.terms.ownerUserId!==r.principal||proof.recipients.length!==1||proof.recipients[0]!==r.principal||r.resultHash!==null&&hash(i.result)!==r.resultHash)throw new Error('Incoming choice source changed');
  return {id:ref,kind:r.purpose,campaignId:r.campaignId,sceneId:r.sceneId,attackRef:i.terms.id,termsHash:i.termsHash,ownerUserId:r.principal,actorId:r.actorId,controlRevision:i.terms.controlRevision,sourceRef:proof.id,sourceRevision:proof.revision,sequence:decisionStore.sequenceFor(ref),...(r.purpose==='incoming_defense_choice'?{reviewRef:i.review.id,decision:r.decision==='confirm'?'confirm_base_defenses':'withhold_defense'}:r.purpose==='incoming_armor_choice'?{resultRef:i.result.id,resultHash:hash(i.result),useArmor:r.decision==='armor'}:{})};
 }
 const damage=createIncomingDamageAuthority({fearStore:fear,actionStore,sourceAuthority,readActor,readArmorChoice:(c,ref)=>evidence(ref)});
 function finish(c,q,current){
  const row=fear.read(c,q),i=row.incoming;
  if(i.result.roll.success&&actionStore.readIncomingDamage(c,i.terms.id)?.outcome.deathChoiceRequired)return {status:'death_pending',content:'Damage committed. Your death move is pending. Use /vc-player death-review request:incoming-death:'+i.terms.id+'. Your original action remains held.'};
  const completion=row.status==='completed'?row.completion:coordinator.completeIncoming(c,q,{check:current,readDamage:actionStore.readIncomingDamage,readDeathEligibility:actionStore.readIncomingDeath,readDeathOutcome:actionStore.readIncomingDeathOutcome});
  if(actionStore.readNpcSpotlightAnchor?.(c,q))return {status:'completed',completion,content:i.result.roll.success?'The attack is resolved.':'The attack misses. It is resolved.'};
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
   const p=evidence(ref),row=fear.read(c,q),i=row?.incoming,d=actionStore.readIncomingDamage(c,i?.terms.id);
   const canonical=p.kind==='incoming_armor_choice'?d?.ownerChoice.id===ref?d:null:p.kind==='incoming_defense_choice'&&p.decision==='confirm_base_defenses'?i?.result?.choiceRef===ref?i.result:null:p.kind==='incoming_defense_choice'?i?.choices.at(-1)?.id===ref?i:null:i?.review?.id===ref&&!i.choices.length?i:null;
   if(!canonical||hash(canonical)!==hash(outcome))throw new Error('Exact saved native incoming outcome required');
   return {kind:'native_incoming_interaction_receipt',bindingHash:t.bindingHash,campaignId:c,sceneId:p.sceneId,actorId:p.actorId,ownerUserId:p.ownerUserId,sourceRef:p.sourceRef,sourceRevision:p.sourceRevision,receipt:{id:'incoming-choice:'+hash(ref),hash:hash(canonical)}};
  };
  interactionReceipts.reconcile(ref,{check:current,readEvidence:readProof});
 }
 // Called from the private, serialized owner reconciliation command.
 // Resume recorded choices, never invent a new one or repeat an RNG claim.
 async function recoverProgress(binding,{signal,staleOnly=false}={}){
  const c=binding.campaignId,q=binding.requestRef;
  if(actionStore.read(c,q)?.status==='cancelled')return {status:'cancelled',content:'Your original action is closed. No new roll or interruption will be generated.'};
  const spot=actionStore.readNpcSpotlightAnchor?.(c,q);
  if(spot&&(spot.actorId!==binding.actorId||spot.sceneId!==binding.sceneId||spot.ownerUserId!==binding.principal))throw new Error('Exact private spotlight attack owner required');
  if(spot&&!fear.read(c,q)){const next=await begin(c,q,{signal});return {...next,content:'The saved spotlight attack is restored. No dice were redrawn.'};}
  if(!fear.read(c,q)){
   const hold=rolls.readFearHold(c,q),r=rolls.readRequest(c,q);
   if(hold?.status!=='held')return {status:'no_interruption',content:'No recorded incoming interruption to recover.'};
   const ch=r&&sceneStore.ownerPrivateChannel(c,r.sceneId,r.ownerUserId);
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
  const revoked=saved.status==='cancelled'&&saved.recoveryKind==='revoked_attack_access';
  let access=null;
  if(saved.status==='announced'&&!saved.incoming?.drawAttempt&&!saved.incoming?.result){
   try{access=actionStore.inspectEncounterAttackAccess(c,saved.terms.sceneId,saved.terms.npcId,saved.terms.actorId,authorities);}catch{}
  }
  if(!spot&&(revoked||access?.availability==='unavailable')){
   const ownerScope=()=>{
    check();signal?.throwIfAborted();
    const r=rolls.readRequest(c,q),a=r&&readActor(c,r.actorId),s=r&&sceneStore.readers.readScene(c,r.sceneId),ch=r&&sceneStore.ownerPrivateChannel(c,r.sceneId,r.ownerUserId);
    if(!r||r.actorId!==binding.actorId||r.sceneId!==binding.sceneId||r.ownerUserId!==binding.principal||a?.kind!=='pc'||a.status!=='active'||a.ownerUserId!==r.ownerUserId||a.controllerUserId!==r.ownerUserId||a.controlRole!=='owner'||a.controlRevision!==r.controlRevision||a.sceneId!==r.sceneId||s?.status!=='active'||!s.participants.some(p=>p.actorId===r.actorId&&p.userId===r.ownerUserId&&['present','late','guest'].includes(p.presence))||ch?.id!==binding.channelId||ch.permissionsVerified!==true||ch.recipientIds.length!==1||ch.recipientIds[0]!==r.ownerUserId||!ch.writerIds.includes(r.ownerUserId)||rolls.readDelivery(c,r.noticeRef)?.channelId!==ch.id)throw new Error('Current private affected owner recovery required');
    return hash([r,a,s,ch]);
   };
   const expected=ownerScope(),route={guildId:c,sceneId:binding.sceneId,channelId:binding.channelId,ownerUserId:binding.principal,gmRoleId:readGmRoleId(c),mode:'private'};
   const first=await audiences.read(route,{signal}),second=await audiences.read(route,{signal});
   const current=()=>{if(ownerScope()!==expected||first.fingerprint!==second.fingerprint)throw new Error('Revoked attack recovery owner or audience changed');};
   current();
   const gm=gmSourceAuthority.authenticate(gmSourceAuthority.issueWorldFrame({campaignId:c,sceneId:binding.sceneId}));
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
    return finish(c,q,current);
   }
  }
  if(i.status==='ready'&&!i.result){
   if(i.drawAttempt)return {status:'held_entropy',content:'The recorded GM dice attempt has an uncertain outcome. It remains held; no dice were redrawn.'};
   const ref=i.choices.at(-1)?.id,accepted=await recoverChoice(c,q,ref,{signal,current});
   if(accepted.proof.decision!=='confirm_base_defenses'||hash(accepted.proof)!==hash(i.choices.at(-1)))throw new Error('Exact recorded defense confirmation required');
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
    if(accepted.proof.decision==='confirm_base_defenses'){
     outcome=coordinator.rollIncoming(c,q,{check:accepted.recheck,readReview:()=>evidence(i.review.id),readChoice:()=>evidence(ref),rng});
     reconcileChoice(c,q,ref,outcome,current);
     if(!outcome.roll.success)return finish(c,q,current);
     const next=await present(c,q,{signal});return {...next,content:'Your recorded defense confirmation was applied. The first GM attack roll is saved; choose Armor using the private controls.'};
    }
   }else{outcome=damage.commit(c,q,ref);reconcileChoice(c,q,ref,outcome,current);return finish(c,q,current);}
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
 function bindingFor(e){
  if(closed||!wasObserved(e)||e.client!==client||e.user?.bot!==false||e.isButton?.()!==true||![e.id,e.guildId,e.channelId,e.user.id,e.message?.id].every(id))throw new Error('Observed native incoming owner control required');
  const m=parse(e);if(!m)throw new Error('Native incoming button required');
  const {p,response}=readDelivered(e.guildId,m[1]),state=scope(e.guildId,p.requestRef);
  if(e.user.id!==p.ownerUserId||e.channelId!==p.channelId||e.message.id!==response.messageId||state.route.channelId!==p.channelId||!p.payload.components[0].components.some(b=>b.custom_id===e.customId))throw new Error('Exact private affected-owner incoming control required');
  return {id:e.id,campaignId:e.guildId,sceneId:p.sceneId,actorId:p.actorId,principal:e.user.id,channelId:e.channelId,messageId:e.message.id,promptRef:p.id,tokenHash:hash(e.customId)};
 }
 async function handle(e,{signal}={}){
  const binding=bindingFor(e),signature=hash(binding),current=()=>{signal?.throwIfAborted();if(hash(bindingFor(e))!==signature)throw new Error('Incoming owner control changed');};
  if(!interactionReceipts.claim(binding,{check:current}).created)return {handled:true,status:'already_claimed'};
  let step='defer';
  async function reply(content){
   interactionReceipts.claimReply(e.id,{check:()=>{}});
   try{await e.editReply({content,allowedMentions:{parse:[]}});interactionReceipts.finishReply(e.id,'delivered',{check:()=>{}});}
   catch(error){interactionReceipts.finishReply(e.id,'uncertain',{check:()=>{}});report(error,e,'reply');}
  }
  try{
   if(e.deferred||e.replied||typeof e.deferReply!=='function'||typeof e.editReply!=='function')throw new Error('Fresh native incoming acknowledgement required');
   await e.deferReply({flags:MessageFlags.Ephemeral});interactionReceipts.acknowledge(e.id,'deferred',{check:()=>{}});step='effects';
   return await sceneQueue.enqueue(JSON.stringify([binding.campaignId,binding.sceneId]),async()=>{
    current();const m=parse(e),c=e.guildId,{p,response}=readDelivered(c,m[1]),q=p.requestRef;
    const state=await refresh(scope(c,q),signal),expected=promptFor(state,p.phase);
    if(hash({...expected,audienceFingerprint:p.audienceFingerprint})!==hash(p))throw new Error('Incoming control no longer current');
    await verify(p,response,state,signal);current();
    // A click against current but mechanically stale terms is a recovery
    // opportunity, not acceptance of a revised attack. Do not store it as a
    // defense choice or execute dice. Only affirmative revocation or an
    // independently compiled different candidate can supersede the offer.
    if(state.row.status==='announced'&&!state.row.incoming?.drawAttempt&&!state.row.incoming?.result){
     let changed=false;
     try{changed=hash(coordinator.readCandidate(c,q))!==state.row.incoming.termsHash;}catch(error){
      const access=actionStore.inspectEncounterAttackAccess(c,state.r.sceneId,state.row.terms.npcId,state.r.actorId,authorities);
      if(access.availability!=='unavailable')throw error;
      changed=true;
     }
     if(changed){
      const recovery=await recoverProgress({...binding,requestRef:q},{signal,staleOnly:true});current();
      interactionReceipts.complete(e.id,{id:'incoming-stale-control:'+hash(e.id),hash:hash(recovery)},{check:current});step='receipt';
      await reply(recovery.content);return {handled:true,status:'committed'};
     }
    }
    const record={kind:'native_incoming_owner_choice',interactionId:e.id,campaignId:c,sceneId:p.sceneId,actorId:p.actorId,principal:p.ownerUserId,channelId:p.channelId,messageId:response.messageId,promptRef:p.id,requestRef:q,termsHash:p.termsHash,resultHash:p.resultHash,decision:m[2],purpose:({review:'incoming_defense_review',defense:'incoming_defense_choice',armor:'incoming_armor_choice'})[p.phase],audienceFingerprint:p.audienceFingerprint,audienceGmRoleId:p.gmRoleId};
    decisionStore.put({record,customId:e.customId});await sources.ingest(e.id,{signal});await verify(p,response,scope(c,q),signal);current();
    if(hash({...promptFor(scope(c,q),p.phase),audienceFingerprint:p.audienceFingerprint})!==hash(p))throw new Error('Incoming prompt changed before commit');
    let outcome,content,advance=false;
    const readEvidence=()=>evidence(e.id);
    if(p.phase==='review'){outcome=coordinator.reviewIncoming(c,q,{check:current,readEvidence});content='Attack reviewed. Choose your defense.';advance=true;}
    else if(p.phase==='defense'){
     outcome=coordinator.recordIncomingDefense(c,q,{check:current,readEvidence});
     content='Defense held. The GM has not rolled.';
     if(m[2]==='confirm'){
      outcome=coordinator.rollIncoming(c,q,{check:current,readReview:()=>evidence(outcome.review.id),readChoice:readEvidence,rng});
      if(outcome.roll.success){content='The attack hits. Fear spent: 1. Choose whether to mark Armor.';advance=true;}
      else{const done=finish(c,q,current);content='The attack misses ('+outcome.roll.total+'). Fear spent: 1. '+done.content;}
     }
    }else{
     outcome=damage.commit(c,q,e.id);const done=finish(c,q,current);
     content='HP marked: '+outcome.outcome.hpMarks+'. Armor marked: '+(m[2]==='armor'?1:0)+'. '+done.content;
    }
    interactionReceipts.complete(e.id,{id:'incoming-choice:'+hash(e.id),hash:hash(outcome)},{check:()=>{}});step='receipt';
    await reply(content);if(advance)await present(c,q,{signal});
    return {handled:true,status:'committed'};
   });
  }catch(error){
   report(error,e,step);try{
    const row=interactionReceipts.read(e.id);if(row.ack==='claimed')interactionReceipts.acknowledge(e.id,'uncertain',{check:()=>{}});
    const held=interactionReceipts.hold(e.id,step,{check:()=>{}});if(!closed&&!signal?.aborted&&held.ack==='deferred'&&held.reply==='not_started')await reply('This incoming action needs reconciliation. Confirmed dice and resources remain recorded; nothing was retried. Use /vc-roll defense-reconcile request:'+readDelivered(e.guildId,parse(e)[1]).p.requestRef);
   }catch(error){report(error,e,'receipt');}
   return {handled:true,status:'native_review_required'};
  }
 }
 return Object.freeze({begin,present,recoverProgress,handle,claimsRoute:e=>!!parse(e),close(){closed=true;}});
}
