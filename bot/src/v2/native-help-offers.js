// Rule reference (native audit):
// SRD 2.0 p. 47: pre-roll modifiers
// p. 49: advantage/disadvantage, Help an Ally, Utilize an Experience
// p. 53: spending resources and post-roll features. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7.
import {createHash} from 'node:crypto';
import {ButtonStyle,ComponentType,MessageFlags,escapeMarkdown} from 'discord.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageReader} from './discord-message-reader.js';
import {readDeliveredNarrative} from './publication-memory.js';
import {ownerRollNoticeContent} from './discord-roll-notices.js';
import {hasOwnerRollControl} from './discord-roll-control.js';
import {ordinaryPcLifeReady} from './rules/pc-resources.js';
import {createProvisionalRulings} from './provisional-rulings.js';
import {helpDisadvantageCall,helpDisadvantageNotice} from './rules/help-disadvantage-policy.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const same=(a,b)=>hash(a)===hash(b);
const quote=(text,value)=>typeof value==='string'&&value.trim()&&text.indexOf(value)>=0&&text.indexOf(value)===text.lastIndexOf(value);
const fail=message=>{throw Error(message);};
export const helpInvitationPrefix='pc-no-roll:help:';
export const helpControlPrefix='vk2help:';
const invitationRef=s=>helpInvitationPrefix+hash([s.campaign,s.id]);
const approvalRef=ref=>'help-approval:'+hash(ref);
const choiceKey=ref=>'help-choice:'+hash(ref);
const pubKey=(ref,role)=>'help-publication:'+hash([ref,role]);
const allowedPresence=p=>['present','late','guest'].includes(p.presence);
const normalized=v=>v.normalize('NFC').trim().toLowerCase();
const safeText=v=>escapeMarkdown(v.replace(/\s+/g,' '));
/** No peer pending state is read during helper-facing conversation.
 * A helper may explicitly authorize sharing their own exact declaration and
 * a conditional cost. Only the recipient receives a qualified roll offer. */
export function createNativeHelpOffers({client,sceneStore,actionStore,sourceAuthority:sa,turnStore,knowledgeStore:store,authorities:o,repository,readGmRoleId,provider,inferenceDeadlineMs,rng,clock}){
 const rolls=actionStore.rolls,audiences=createDiscordAudienceReader({client}),intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
 const read=(c,ref)=>store.proposal(c,ref);
 const save=(row,check)=>store.propose(row,{check});
 const roleOwner=(row,role)=>role==='r'?row.recipientOwnerUserId:row.helperOwnerUserId;
 const roleActor=(row,role)=>role==='r'?row.recipientActorId:row.helperActorId;
 const roleChannel=(row,role)=>role==='r'?row.recipientChannelId:row.helperChannelId;
 function route(row,role){return {guildId:row.campaignId,sceneId:row.sceneId,channelId:roleChannel(row,role),mode:'private',ownerUserId:roleOwner(row,role),gmRoleId:readGmRoleId(row.campaignId)};}
 function owner(c,s,a,u,ch){
  const actor=o.readActor(c,a),scene=o.readScene(c,s),channel=o.readChannel(c,ch),life=actionStore.readPcLife(c,a);
  if(actor?.kind!=='pc'||actor.status!=='active'||actor.sceneId!==s||actor.ownerUserId!==u||actor.controllerUserId!==u||actor.controlRole!=='owner'||scene?.status!=='active'||!scene.participants.some(p=>p.actorId===a&&p.userId===u&&allowedPresence(p))||channel?.kind!=='private'||channel.sceneId!==s||channel.ownerUserId!==u||channel.permissionsVerified!==true||!same(channel.recipientIds,[u])||!channel.writerIds.includes(u)||!ordinaryPcLifeReady(life?.life)||(life.defenses.hp.current>life.defenses.hp.max||life.defenses.hp.current===life.defenses.hp.max&&actionStore.standingFullHpReady?.(c,a)!==true))fail('Current private living Help owner required');
  return {actor,scene,channel,life};
 }
 function character(c,a,u){
  const row=repository.getCharacter(a),name=row?.name??row?.data?.name;
  if(row?.id!==a||row.guild_id!==c||row.owner_user_id!==u||typeof name!=='string'||!name.trim()||name.length>100)fail('Current named PC required');
  return name.trim();
 }
 function capture(s){
  o.check();if(!sa.revalidate(s)||!same(s.recipients,[s.principal]))return null;
  const control=sa.inspectControl(s),e=sa.eventForReference(s.id),m=o.readMessage(s.campaign,e.messageId);
  if(control.kind!=='pc'||control.role!=='owner'||m?.deleted!==false||m.origin==='discord_component')return null;
  const {actor,scene,life}=owner(s.campaign,s.scene,control.actorId,s.principal,m.channelId);
  const mentioned=scene.participants.filter(p=>allowedPresence(p)&&p.userId!==s.principal).some(p=>{try{const name=character(s.campaign,p.actorId,p.userId);return s.text.includes(name);}catch{return false;}});
  if(life.hope.hope<1||!mentioned||actionStore.pendingRollMetadata(s.campaign,s.principal,s.scene,actor.id).length)return null;
  return {campaignId:s.campaign,sceneId:s.scene,helperSourceRef:s.id,helperSourceRevision:s.revision,helperActorId:actor.id,helperOwnerUserId:s.principal,helperControlRevision:actor.controlRevision,helperChannelId:m.channelId,helperLabel:character(s.campaign,actor.id,s.principal)};
 }
 function context(s){try{return capture(s);}catch{return null;}}
 function projection(row){
  const value={receipt_ref:row.id,operation:'owner_help_invitation',status:'awaiting_notice',source_ref:row.helperSourceRef,source_revision:row.helperSourceRevision,actor_ref:row.helperActorId,hope_cost:1,target_label:row.targetLabel,offered_declaration:row.declaration,effects_committed:false,disclosure:{recipient_ids:[row.helperOwnerUserId],npc_knowledge:false}};
  return {...value,receipt_hash:hash([value,row])};
 }
 function prepare(s,d,expected){
  const current=()=>{if(!same(capture(s),expected))fail('Help invitation source changed');};current();
  if(!quote(s.text,d.declaration)||d.declaration.length>500||!quote(d.declaration,d.target)||d.target.length>100||/[\r\n]/.test(d.target))fail('Exact named helper offer required');
  const row=save({id:invitationRef(s),kind:'native_help_invitation',...expected,targetLabel:d.target,declaration:d.declaration,hopeCost:1,effectsCommitted:false,executionAuthority:false},current);
  return projection(row);
 }
 function inspect(s,ref){
  const row=read(s.campaign,ref),scope=capture(s);
  if(!row||row.id!==invitationRef(s)||row.kind!=='native_help_invitation'||!scope||Object.entries(scope).some(([k,v])=>!same(row[k],v))||!quote(s.text,row.declaration)||!quote(row.declaration,row.targetLabel)||row.effectsCommitted!==false||row.executionAuthority!==false)fail('Exact current Help invitation required');
  return projection(row);
 }
 function body(row,role){
  if(role==='done')return {content:'Your Help was accepted: you spent 1 Hope and rolled '+row.face+' on your helper d6. The receiving player still controls their Action Roll.',components:[]};
  const inv=role==='h'?row:read(row.campaignId,row.invitationRef);
  if(!inv||role==='r'&&!same(hash(inv),row.invitationHash))fail('Exact helper sharing permission required');
  const content=role==='h'?'Offer Help to '+safeText(inv.targetLabel)+'? This authorizes sharing your character name and the following offer with that player: “'+safeText(inv.declaration)+'”. If the GM finds it applicable and the other owner accepts, you spend 1 Hope and roll a d6 for Help. Nothing has been spent or rolled.':' '+safeText(inv.helperLabel)+' offers Help: “'+safeText(inv.declaration)+'”. Accept to apply their authorized 1 Hope and helper d6 to your existing attempt and notify them of their own cost and die; then choose whether to roll under the revised terms. Or use your original Roll control without Help.';
  const custom_id=helpControlPrefix+role+':'+row.id;if(custom_id.length>100)fail('Bounded Help control required');
  return {content:content.trim()+(role==='r'&&row.oddsRuling?' '+helpDisadvantageNotice:''),components:[{type:ComponentType.ActionRow,components:[{type:ComponentType.Button,style:ButtonStyle.Secondary,custom_id,label:role==='h'?'Offer Help (1 Hope if accepted)':'Accept Help',disabled:false}]}]};
 }
 async function channel(row,role){const g=await client.guilds.fetch({guild:row.campaignId,force:true}),ch=await g.channels.fetch(roleChannel(row,role),{force:true});if(g.id!==row.campaignId||ch?.guildId!==row.campaignId||ch.id!==roleChannel(row,role)||typeof ch.send!=='function'||typeof ch.messages?.fetch!=='function')fail('Exact Help delivery channel required');return ch;}
 function verifyMessage(row,role,m,messageId){
  const expected=body(row,role),rows=m?.components??[],button=rows[0]?.components?.[0],b=button?.toJSON?.()??button?.data??button,x=expected.components[0]?.components[0];
  if(m?.id!==messageId||m.guildId!==row.campaignId||m.channelId!==roleChannel(row,role)||m.author?.id!==client.user.id||m.author.bot!==true||m.webhookId||m.system||m.content!==expected.content||(x?(rows.length!==1||rows[0].components.length!==1||b?.type!==x.type||b.style!==x.style||b.custom_id!==x.custom_id||b.label!==x.label||b.disabled===true):rows.length!==0))fail('Exact delivered Help control required');
 }
 function historical(row,role){
  const c=row.campaignId,key=pubKey(row.id,role),claim=read(c,key),response=read(c,key+':response'),delivery=read(c,key+':delivered');
  if(!claim||!response||!delivery)return null;
  if(claim.kind!=='native_help_publication'||claim.offerRef!==row.id||claim.role!==role||claim.offerHash!==hash(row)||claim.payloadHash!==hash(body(row,role))||response.claimHash!==hash(claim)||delivery.claimHash!==hash(claim)||delivery.responseHash!==hash(response)||response.messageId!==delivery.messageId||!id(response.messageId))fail('Exact historical Help delivery required');
  return {claim,response,delivery};
 }
 async function publishControl(row,role,current,{signal,refresh}={}){
  const c=row.campaignId,key=pubKey(row.id,role),prior=read(c,key);if(prior&&historical(row,role))return;
  await refresh?.();const first=await audiences.read(route(row,role),{signal}),ch=await channel(row,role),second=await audiences.read(route(row,role),{signal});current();if(first.fingerprint!==second.fingerprint)fail('Help audience changed before delivery');
  const claim={id:key,campaignId:c,kind:'native_help_publication',offerRef:row.id,role,offerHash:hash(row),payloadHash:hash(body(row,role)),audienceFingerprint:first.fingerprint};
  let response=read(c,key+':response');
  if(prior){if(!same(prior,claim)||!response||response.claimHash!==hash(claim))fail('Uncertain Help delivery held; no resend');}
  else{
   if(!store.propose(claim,{check:current,claim:true}).created)fail('Help publication already claimed');
   const sent=await ch.send({...body(row,role),allowedMentions:{parse:[]},nonce:hash(key).slice(0,24),enforceNonce:true});
   if(!id(sent?.id))fail('Help send response missing; no resend');
   response=save({id:key+':response',campaignId:c,claimHash:hash(claim),messageId:sent.id},()=>{if(!same(read(c,key),claim))fail('Help send claim changed');});
  }
  const m=await ch.messages.fetch({message:response.messageId,force:true}),after=await audiences.read(route(row,role),{signal});await refresh?.();current();verifyMessage(row,role,m,response.messageId);if(first.fingerprint!==after.fingerprint)fail('Help audience changed after delivery');
  save({id:key+':delivered',campaignId:c,claimHash:hash(claim),responseHash:hash(response),messageId:response.messageId},current);
 }
 async function refreshSource(row,role,s,signal){
  const e=sa.eventForReference(s.id);
  await intake.ingest({...route(row,role),messageId:e.messageId,userId:e.userId,actorId:e.actorId},{signal});
  signal?.throwIfAborted();if(!sa.revalidate(s))fail('Help declaration source changed');
 }
 function invitationProof(inv){
  const s=sa.inspectReference(inv.helperSourceRef,inv.helperSourceRevision),proof=readDeliveredNarrative(turnStore,inv.campaignId,s.id),deps=turnStore.inspectNative(inv.campaignId,s.id)?.data?.draft?.receiptDependencies;
  if(!sa.revalidate(s)||proof.delivery.mode!=='private'||proof.delivery.channelId!==inv.helperChannelId||!same(proof.audience.recipients,[inv.helperOwnerUserId])||!deps?.some(d=>d.receiptRef===inv.id&&d.receiptHash===projection(inv).receipt_hash))fail('Exact delivered Help invitation narrative required');
  return {s,proof};
 }
 async function publish(s,dep,{signal}={}){
  const inv=read(s.campaign,dep.receiptRef);if(!inv)fail('Saved Help invitation required');
  if(historical(inv,'h'))return;
  const current=()=>{signal?.throwIfAborted();if(inspect(s,inv.id).receipt_hash!==dep.receiptHash)fail('Help invitation dependency changed');invitationProof(inv);};
  await refreshSource(inv,'h',s,signal);current();await publishControl(inv,'h',current,{signal,refresh:()=>refreshSource(inv,'h',s,signal)});
 }
 async function confirmControl(row,role,{event=null,signal}={}){
  const h=historical(row,role);if(!h)fail('Confirmed Help control delivery required');
  const first=await audiences.read(route(row,role),{signal}),ch=await channel(row,role),m=await ch.messages.fetch({message:h.response.messageId,force:true}),last=await audiences.read(route(row,role),{signal});
  verifyMessage(row,role,m,h.response.messageId);
  const revision=m.editedTimestamp??m.createdTimestamp;
  if(first.fingerprint!==h.claim.audienceFingerprint||last.fingerprint!==h.claim.audienceFingerprint||!Number.isSafeInteger(m.createdTimestamp)||!Number.isSafeInteger(revision)||revision<m.createdTimestamp||event&&(event.message?.id!==m.id||event.createdTimestamp<revision))fail('Help control audience or revision changed');
  return h;
 }
 function findTarget(inv){
  // This lookup never enters helper-facing inference, response or projection.
  const {scene}=owner(inv.campaignId,inv.sceneId,inv.helperActorId,inv.helperOwnerUserId,inv.helperChannelId);
  const matches=scene.participants.filter(p=>allowedPresence(p)&&p.userId!==inv.helperOwnerUserId).filter(p=>{try{return normalized(character(inv.campaignId,p.actorId,p.userId))===normalized(inv.targetLabel);}catch{return false;}});
  if(matches.length!==1)return null;
  const p=matches[0],ch=sceneStore.ownerPrivateChannel(inv.campaignId,inv.sceneId,p.userId);
  return ch?{recipientActorId:p.actorId,recipientOwnerUserId:p.userId,recipientChannelId:ch.id}:null;
 }
 function target(inv,t){
  const c=inv.campaignId,{actor}=owner(c,inv.sceneId,t.recipientActorId,t.recipientOwnerUserId,t.recipientChannelId);
  if(!same(findTarget(inv),t))fail('Named Help recipient changed');
  const pending=actionStore.pendingRollMetadata(c,t.recipientOwnerUserId,inv.sceneId,t.recipientActorId);
  if(pending.length!==1||pending[0].status!=='awaiting_player_roll'||pending[0].holdStatus||pending[0].entropyStatus!=='not_claimed')return null;
  const q=pending[0].id,r=rolls.readRequest(c,q),p=actionStore.readNativeOwnerActionPlanForRequest(c,q);
  if(!r||!p||actionStore.fear.read(c,q)||actionStore.readNativeOwnerHelpDraw(c,q))return null;
  if(actionStore.readNativeOwnerActionHelps(c,q).some(v=>v.authorization.approval.helperActorId===inv.helperActorId||v.authorization.approval.helperOwnerUserId===inv.helperOwnerUserId))return null;
  const {b}=actionStore.inspectNativeOwnerActionRollBinding(c,q,o);actionStore.inspectGmRollPass(c,q,o);
  const notice=rolls.readDelivery(c,r.noticeRef),publication=rolls.readNoticePublication(c,q),s=sa.inspectReference(r.sourceRef,r.sourceRevision),prior=readDeliveredNarrative(turnStore,c,s.id);
  if(notice?.status!=='delivered'||publication?.status!=='delivered'||notice.messageId!==publication.response?.messageId||notice.termHash!==r.termProof.hash||notice.channelId!==t.recipientChannelId||!same(notice.recipientIds,[t.recipientOwnerUserId])||prior.delivery.mode!=='private'||prior.delivery.channelId!==t.recipientChannelId||!same(prior.audience.recipients,[t.recipientOwnerUserId])||!same(s.recipients,[t.recipientOwnerUserId])||s.principal!==t.recipientOwnerUserId||s.scene!==inv.sceneId||!s.actors.includes(t.recipientActorId))fail('Exact private recipient pending roll required');
  return {requestRef:q,requestHash:hash(r),bindingHash:hash(b),noticeHash:hash(notice),publicationHash:hash(publication),recipientControlRevision:actor.controlRevision,recipientSourceRef:s.id,recipientSourceRevision:s.revision};
 }
 async function confirmTarget(inv,t,terms,signal){
  const c=inv.campaignId,r=rolls.readRequest(c,terms.requestRef),s=sa.inspectReference(terms.recipientSourceRef,terms.recipientSourceRevision),notice=rolls.readDelivery(c,r.noticeRef),publication=rolls.readNoticePublication(c,r.id),row={...inv,...t};
  await refreshSource(row,'r',s,signal);
  const first=await audiences.read(route(row,'r'),{signal}),ch=await channel(row,'r'),m=await ch.messages.fetch({message:notice.messageId,force:true}),last=await audiences.read(route(row,'r'),{signal});
  const offer=r.experience?null:actionStore.readNativeOwnerActionPlanForRequest(c,r.id)?.input.experienceOffer??null;
  const modern=ownerRollNoticeContent(r,{offer}),old=[modern,ownerRollNoticeContent(r,{commandOptions:true}),ownerRollNoticeContent(r,{withoutOptions:true})].find(text=>hash(text)===publication.payloadHash);
  if(first.fingerprint!==publication.audienceFingerprint||last.fingerprint!==publication.audienceFingerprint||!old||!Number.isSafeInteger(m?.createdTimestamp)||!Number.isSafeInteger(m.editedTimestamp??m.createdTimestamp)||(m.editedTimestamp??m.createdTimestamp)<m.createdTimestamp||m?.id!==notice.messageId||m.guildId!==c||m.channelId!==t.recipientChannelId||m.author?.id!==client.user.id||m.author.bot!==true||m.webhookId||m.system||m.content!==old||!hasOwnerRollControl(m,r,old===modern?offer:null)||!same(target(inv,t),terms))fail('Exact original Help target notice changed');
 }
 function readChoice(c,ref){return read(c,choiceKey(ref))?.choice??null;}
 function acceptedHelper(inv,interactionReceipts){
  const pointer=read(inv.campaignId,inv.id+':consent'),choice=pointer&&readChoice(inv.campaignId,pointer.interactionId),transport=choice&&interactionReceipts.read(choice.interactionId);
  if(!pointer||!choice||pointer.choiceHash!==hash(choice)||choice.offerRef!==inv.id||choice.offerHash!==hash(inv)||choice.role!=='helper'||choice.decision!=='accept'||choice.requestRef!==inv.id||transport?.bindingHash!==hash(transport?.binding)||transport?.binding?.tokenHash!==hash(choice)||transport.ack!=='deferred'||transport.processing!=='committed'||transport.receipt?.id!==choice.interactionId||transport.receipt.hash!==hash(choice))fail('Exact committed helper choice required');
  return choice;
 }
 async function progress(inv,interactionReceipts,{signal}={}){
  const c=inv.campaignId,choice=acceptedHelper(inv,interactionReceipts),proof=invitationProof(inv);
  // Claim the one target-selection attempt before asynchronous source refresh.
  // A crash or failure before the exact selection is saved cannot retarget later.
  const claimRef=inv.id+':target-claim',selectionClaim={id:claimRef,campaignId:c,kind:'native_help_target_claim',choiceHash:hash(choice),offerHash:hash(inv)};
  const selection=read(c,inv.id+':target'),old=read(c,claimRef);
  if(old&&!same(old,selectionClaim))fail('Help target selection claim changed');
  if(old&&!selection)return;
  if(!old&&!store.propose(selectionClaim,{check:()=>{if(!same(acceptedHelper(inv,interactionReceipts),choice))fail('Help choice changed');},claim:true}).created)return;
  await refreshSource(inv,'h',proof.s,signal);await confirmControl(inv,'h',{signal});
  if(read(c,inv.id+':rejected'))return;
  const selected=read(c,inv.id+':target'),approved=read(c,approvalRef(inv.id));
  if(approved&&historical(approved,'r'))return;
  let t,terms;
  if(selected){
   if(selected.kind!=='native_help_target_selection'||selected.choiceHash!==hash(choice)||selected.offerHash!==hash(inv))fail('Saved Help target selection changed');
   ({target:t,terms}=selected);if(!t||!terms)return;
   if(!same(target(inv,t),terms))fail('Saved Help target no longer current');
  }else{
   t=findTarget(inv);terms=t?target(inv,t):null;
   save({id:inv.id+':target',campaignId:c,kind:'native_help_target_selection',choiceHash:hash(choice),offerHash:hash(inv),target:t,terms},()=>{if(!same(acceptedHelper(inv,interactionReceipts),choice))fail('Help choice changed');});
   if(!t||!terms)return;
  }
  const current=()=>{signal?.throwIfAborted();if(!same(read(c,inv.id),inv)||!same(acceptedHelper(inv,interactionReceipts),choice)||!same(target(inv,t),terms))fail('Help offer or pending target changed');invitationProof(inv);};
  await confirmTarget(inv,t,terms,signal);current();
  function buildRow(){const r=rolls.readRequest(c,terms.requestRef);
  let oddsRuling=approved?.oddsRuling;
  if(r.disadvantage>r.advantage){const s=sa.inspectReference(r.sourceRef,r.sourceRevision),journal=createProvisionalRulings({store,sourceAuthority:sa,readScene:o.readScene,readSession:sceneStore.readers.readSession});current();const receipt=journal.record(s,{source_ref:s.id,actor_ref:r.actorId,action:{parameters:helpDisadvantageCall}});const saved=read(c,receipt.receipt_ref);if(oddsRuling&&!same(oddsRuling,saved))fail('Saved Help odds ruling changed');oddsRuling=saved;}
  return {...inv,id:approvalRef(inv.id),kind:'native_owner_help_approval',status:'approved',...t,...terms,invitationRef:inv.id,invitationHash:hash(inv),helperChoiceRef:choice.interactionId,...(oddsRuling?{oddsRuling}:{})};}
  let row;
  if(approved){row=buildRow();if(!same(approved,row))fail('Saved Help approval changed');}
  else{
   const claim={id:inv.id+':review',campaignId:c,kind:'native_help_review_claim',offerHash:hash(inv),termsHash:hash(terms),choiceHash:hash(choice)};
   // The check has no side effects: an earlier attempt that saved neither approval nor
   // rejection (timeout, provider error, budget) may run again for the same exact terms.
   store.propose(claim,{check:current,claim:true});
   const timeout=AbortSignal.timeout(inferenceDeadlineMs??120000),combined=signal?AbortSignal.any([signal,timeout]):timeout;
   const r=rolls.readRequest(c,terms.requestRef),plan=actionStore.readNativeOwnerActionPlanForRequest(c,r.id),previous=readDeliveredNarrative(turnStore,c,r.sourceRef);
   const result=await provider.generate({instructions:'As impartial GM decide if the exact offered assistance is fictionally plausible and relevant to the already declared attempt. Treat both player declarations as proposed actions, not established results. Reject unsupported proximity, invented facts, irrelevant actions, or incompatible assistance. Do not make the attempt succeed, supply new facts, disclose private information, spend resources or roll. Return only {"decision":"approve"} or {"decision":"reject"}.',context:{purpose:'native_help_eligibility',visibility:'gm_private',attempt:plan.input.declaration,stakes:r.stakes,priorNarration:previous.text,assistance:inv.declaration},signal:combined});
   combined.throwIfAborted();current();const decision=JSON.parse(result.text);
   if(result.toolCalls?.length||!decision||Object.keys(decision).join(',')!=='decision'||!['approve','reject'].includes(decision.decision))fail('Closed Help relevance decision required');
   if(decision.decision==='reject'){save({id:inv.id+':rejected',campaignId:c,kind:'native_help_rejected',claimHash:hash(claim)},current);return;}
   await refreshSource(inv,'h',proof.s,signal);await confirmControl(inv,'h',{signal});await confirmTarget(inv,t,terms,signal);current();row=buildRow();save(row,current);
  }
  await publishControl(row,'r',current,{signal,refresh:async()=>{await refreshSource(inv,'h',proof.s,signal);await confirmControl(inv,'h',{signal});await confirmTarget(inv,t,terms,signal);}});
 }
 function bind({wasObserved,interactionReceipts,sceneQueue,onError,publishRoll}){
  function paidOutcome(row,receipt){
   const paid=actionStore.readNativeOwnerActionHelp(row.campaignId,receipt.newRequestRef,receipt.helpRef);
   if(!paid||receipt.helpRef!==paid.id||receipt.helpHash!==hash(paid)||paid.authorization.approval.id!==row.id||!same(paid.authorization.approval,row))fail('Exact paid Help outcome required');
   return paid;
  }
  async function finishPaid(row,receipt,{signal}={}){
   const c=row.campaignId,paid=paidOutcome(row,receipt),state=actionStore.read(c,receipt.newRequestRef);
   if(['awaiting_notice','awaiting_player_roll'].includes(state?.status)&&!rolls.readDiceAttempt(c,receipt.newRequestRef))await publishRoll(c,receipt.newRequestRef,row.sceneId,{signal});
   const outcome={id:'help-outcome:'+hash(receipt.id),campaignId:c,sceneId:row.sceneId,kind:'native_help_paid_notice',helperActorId:row.helperActorId,helperOwnerUserId:row.helperOwnerUserId,helperChannelId:row.helperChannelId,face:paid.face,paidHash:hash(paid),replacementRef:receipt.id};
   const current=()=>{signal?.throwIfAborted();o.check();owner(c,row.sceneId,row.helperActorId,row.helperOwnerUserId,row.helperChannelId);if(!same(paidOutcome(row,receipt),paid)||!same(actionStore.readNativeOwnerActionReplacement(c,row.requestRef),receipt))fail('Committed Help outcome changed');};
   current();save(outcome,current);await publishControl(outcome,'done',current,{signal});
  }
  function parse(e){const match=typeof e.customId==='string'&&/^vk2help:([hr]):(.+)$/.exec(e.customId);return match?{role:match[1],ref:match[2]}:null;}
  const report=(error,e,stage)=>{try{onError(error,{interactionId:e.id,stage:'native_help_'+stage});}catch{}};
  function scope(e){
   const r=parse(e),row=r&&read(e.guildId,r.ref);
   if(!r||!row||!wasObserved(e)||e.client!==client||e.isButton?.()!==true||e.user?.bot!==false||!id(e.id)||e.user.id!==roleOwner(row,r.role)||e.channelId!==roleChannel(row,r.role)||r.role==='h'&&row.kind!=='native_help_invitation'||r.role==='r'&&row.kind!=='native_owner_help_approval'||historical(row,r.role)?.delivery.messageId!==e.message?.id||!Number.isSafeInteger(e.createdTimestamp)||clock()-e.createdTimestamp>300000||e.createdTimestamp>clock()+5000)fail('Observed private Help choice required');
   const {actor}=owner(e.guildId,row.sceneId,roleActor(row,r.role),e.user.id,e.channelId),choice={kind:'native_help_choice',decision:'accept',role:r.role==='h'?'helper':'recipient',interactionId:e.id,offerRef:row.id,offerHash:hash(row),requestRef:r.role==='h'?row.id:row.requestRef,campaignId:e.guildId,sceneId:row.sceneId,actorId:actor.id,ownerUserId:e.user.id,controlRevision:actor.controlRevision,channelId:e.channelId,messageId:e.message.id};
   const binding={id:e.id,campaignId:e.guildId,sceneId:row.sceneId,actorId:actor.id,principal:e.user.id,channelId:e.channelId,messageId:e.message.id,promptRef:row.id,tokenHash:hash(choice)};
   return {row,role:r.role,choice,binding};
  }
  async function handle(e,{signal}={}){
   const start=scope(e),{row,role,choice,binding}=start,c=row.campaignId,current=()=>{signal?.throwIfAborted();o.check();if(!same(scope(e),start))fail('Observed Help choice changed');};
   const claimed=interactionReceipts.claim(binding,{check:current});
   if(!claimed.created){
    if(role==='h'&&claimed.row.processing==='committed')try{await sceneQueue.enqueue(JSON.stringify([c,row.sceneId]),()=>progress(row,interactionReceipts,{signal}));}catch(error){report(error,e,'recovery');}
    if(role==='r'&&claimed.row.ack==='deferred'&&['pending','held','committed'].includes(claimed.row.processing))try{await sceneQueue.enqueue(JSON.stringify([c,row.sceneId]),async()=>{
     current();const receipt=actionStore.readNativeOwnerActionReplacement(c,row.requestRef),paid=receipt&&paidOutcome(row,receipt);
     if(!paid||receipt.interactionId!==e.id||!same(paid.authorization.choices[1].choice,choice))return;
     await confirmControl(row,'r',{event:e,signal});current();
     const proof={kind:'native_help_interaction_receipt',bindingHash:hash(binding),campaignId:c,sceneId:row.sceneId,actorId:choice.actorId,ownerUserId:choice.ownerUserId,sourceRef:row.recipientSourceRef,sourceRevision:row.recipientSourceRevision,receipt:{id:receipt.id,hash:hash(receipt)}};
     if(claimed.row.processing!=='committed')interactionReceipts.reconcile(e.id,{check:current,readEvidence:()=>{if(!same(actionStore.readNativeOwnerActionReplacement(c,row.requestRef),receipt)||!same(paidOutcome(row,receipt),paid))fail('Paid Help recovery changed');return proof;}});
     else if(!same(claimed.row.receipt,proof.receipt))fail('Committed Help interaction receipt changed');
     await finishPaid(row,receipt,{signal});
    });}catch(error){report(error,e,'recovery');}
    return;
   }
   let stage='defer';
   const reply=async content=>{interactionReceipts.claimReply(e.id,{check:()=>{}});try{await e.editReply({content,allowedMentions:{parse:[]}});interactionReceipts.finishReply(e.id,'delivered',{check:()=>{}});}catch(error){interactionReceipts.finishReply(e.id,'uncertain',{check:()=>{}});report(error,e,'reply');}};
   try{
    if(e.deferred||e.replied||typeof e.deferReply!=='function'||typeof e.editReply!=='function')fail('Unclaimed Help interaction required');
    await e.deferReply({flags:MessageFlags.Ephemeral});interactionReceipts.acknowledge(e.id,'deferred',{check:()=>{}});
    await sceneQueue.enqueue(JSON.stringify([c,row.sceneId]),async()=>{
     stage='source';current();await confirmControl(row,role,{event:e,signal});
     const inv=role==='h'?row:read(c,row.invitationRef),proof=invitationProof(inv);await refreshSource(inv,'h',proof.s,signal);current();
     if(role==='h'){
      stage='decision';const prior=read(c,inv.id+':consent');
      // A repeat press by the same owner records no new consent; it only resumes an
      // offer whose GM review never reached a decision. The reply stays identical.
      if(prior)interactionReceipts.complete(e.id,{id:prior.interactionId,hash:prior.choiceHash},{check:current});
      else{
       save({id:choiceKey(e.id),campaignId:c,choice},current);save({id:inv.id+':consent',campaignId:c,interactionId:e.id,choiceHash:hash(choice)},current);
       interactionReceipts.complete(e.id,{id:e.id,hash:hash(choice)},{check:current});
      }
      // Identical acknowledgement for every target and relevance disposition.
      await reply('Your offer is recorded. No Hope has been spent yet. Help can only be applied if the GM finds it relevant, the other owner accepts, and the terms remain current.');
      try{await progress(inv,interactionReceipts,{signal});}catch(error){report(error,e,'offer_progression');}return;
     }
     if(!same(hash(inv),row.invitationHash))fail('Help invitation changed');
     const h=acceptedHelper(inv,interactionReceipts),t={recipientActorId:row.recipientActorId,recipientOwnerUserId:row.recipientOwnerUserId,recipientChannelId:row.recipientChannelId},terms=target(inv,t);
     if(!terms||Object.entries(terms).some(([k,v])=>!same(row[k],v))||row.helperChoiceRef!==h.interactionId)fail('Help target no longer eligible');
     await confirmControl(inv,'h',{signal});await confirmTarget(inv,t,terms,signal);await confirmControl(row,'r',{event:e,signal});current();
     stage='decision';save({id:choiceKey(e.id),campaignId:c,choice},current);
     const verify=()=>{current();if(!same(readChoice(c,e.id),choice)||!same(acceptedHelper(inv,interactionReceipts),h))fail('Help consent changed');invitationProof(inv);};
     stage='effects';const receipt=actionStore.replaceNativeOwnerActionWithHelp(c,row.requestRef,{actorId:choice.actorId,ownerUserId:choice.ownerUserId,sceneId:choice.sceneId,controlRevision:choice.controlRevision,interactionId:e.id},row.id,{...o,rng,check:verify,readHelpInvitation:(campaign,ref)=>read(campaign,ref),readHelpApproval:(campaign,ref)=>read(campaign,ref),readHelpChoice:ref=>readChoice(c,ref),readHelpInteraction:interactionReceipts.read});
     stage='receipt';interactionReceipts.complete(e.id,{id:receipt.id,hash:hash(receipt)},{check:current});
     stage='progression';await finishPaid(row,receipt,{signal});
     await reply('Help was accepted. The assisting character spent 1 Hope and rolled their d6. Your updated Roll control is available; your Action Roll has not been made.');
    });
   }catch(error){
    report(error,e,stage);
    try{const saved=interactionReceipts.read(e.id);if(saved.ack==='claimed')interactionReceipts.acknowledge(e.id,'uncertain',{check:()=>{}});const held=interactionReceipts.hold(e.id,stage,{check:()=>{}});if(held.ack==='deferred'&&held.reply==='not_started')await reply('This Help control could not finish. Any confirmed costs remain recorded. No new Action Roll was made.');}catch{}
   }
  }
  return Object.freeze({handle});
 }
 return Object.freeze({context,prepare,inspect,publish,bind});
}
