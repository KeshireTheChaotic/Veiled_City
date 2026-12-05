// SRD 2.0 pp. 53-54: GM milestone, simultaneous party advancement,
// player-selected advancements and cards. Veiled City MULTIPLAYER_GM_RULES
// sections 1, 6, 7: owner-only choices and private sheets. Reuses existing
// private offer delivery, component evidence and party advancement controller.
import {createHash} from 'node:crypto';
import {escapeMarkdown,MessageFlags} from 'discord.js';
import {createPrivateOfferDelivery} from './native-private-offer-delivery.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageReader} from './discord-message-reader.js';
import {createComponentChoiceSources} from './component-choice-sources.js';
import {readDeliveredNarrative} from './publication-memory.js';
import {deathPromptPayload} from './death-prompts.js';
import {levelupEquipmentOptions} from './rules/party-advancement.js';
import {domainLoadoutCapacity} from './rules/srd-armor-profiles.js';
import {SLOT_LIMITS} from '../frameworks/daggerheart/advancement.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const safe=v=>escapeMarkdown(String(v??'').replace(/\s+/g,' ').slice(0,200));
const begin='advancement.offer_milestone',choose='advancement.offer_selection';
export const advancementReceiptPrefix='advancement-workflow:',advancementControlPrefix='vk2advance:';
const workflowKey=s=>advancementReceiptPrefix+hash([s.id,s.revision]);
const controlKey=row=>'advancement-control:'+hash(row.id),decisionKey=id=>'advancement-component:'+hash(id);
const names={traits:'Increase two unmarked traits',hp:'Add one HP slot',stress:'Add one Stress slot',experience:'Increase two Experiences',domain:'Acquire additional domain card',evasion:'Increase Evasion',proficiency:'Increase Proficiency'};
export function createNativePartyAdvancementOffers({client,sceneStore,actionStore,sourceAuthority,turnStore,knowledgeStore,authorities,readGmRoleId}){
 const audiences=createDiscordAudienceReader({client}),intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
 const read=(c,r)=>knowledgeStore.proposal(c,r),record=(row,check,claim=false)=>knowledgeStore.propose(row,{check,claim});
 const {route,channelFor,verify,send}=createPrivateOfferDelivery({client,sceneStore,audiences,readGmRoleId,read,record,label:'advancement'});
 const options=check=>({...authorities,check}),ga=authorities.gmSourceAuthority;
 function owner(s){
  if(!sourceAuthority.revalidate(s)||s.recipients?.length!==1||s.recipients[0]!==s.principal)return null;
  const a=sourceAuthority.inspectControl(s),m=sceneStore.readers.readMessage(s.campaign,sourceAuthority.eventForReference(s.id).messageId);
  return a.role==='owner'&&a.kind==='pc'&&m?.origin!=='discord_component'?a.actorId:null;
 }
 function terms(s){
  const gm=ga.authenticate(ga.issueWorldFrame({campaignId:s.campaign,sceneId:s.scene}));
  return {campaignId:s.campaign,sceneId:s.scene,milestoneRef:'milestone:'+hash([s.id,s.revision]),gmSourceRef:gm.id,gmSourceRevision:gm.revision};
 }
 function current(row,o){
  const p=actionStore.readPartyAdvancementOffer(row.terms.campaignId);
  if(p?.status!=='pending'||hash(p.row)!==hash(row)||hash(actionStore.previewPartyAdvancementRoster(row.terms,o))!==hash(row.actors))throw Error('Current pending party advancement required');
  return p;
 }
 function active(c,s){
  const p=actionStore.readPartyAdvancementOffer(c);if(p?.status!=='pending'||p.row.terms.sceneId!==s)return null;
  try{return current(p.row,options(authorities.check));}catch{return null;}
 }
 // Veiled City MULTIPLAYER_GM_RULES sections 1, 6: an owner must have received
 // their own invitation; a private milestone explanation is not party knowledge.
 function invitation(p,a){
  const c=p.row.terms.campaignId,r=read(c,advancementReceiptPrefix+p.row.terms.milestoneRef.slice('milestone:'.length));
  const d=r&&read(c,controlKey(r)+':'+hash(a.actorId)+':response');
  if(r?.kind!=='native_advancement_invitation'||r.offerHash!==hash(p.row)||!d||d.workflowHash!==hash(r)||d.actorId!==a.actorId||d.ownerUserId!==a.ownerUserId)throw Error('Delivered owner milestone invitation required');
  return d;
 }
 function project(row){return {receipt_ref:row.id,receipt_hash:hash(row),operation:row.kind==='native_advancement_invitation'?'party_advancement_offer':'advancement_selection_offer',target_level:row.targetLevel,status:'awaiting_owner_confirmation',effects_committed:false};}
 function inspect(s,ref){
  const row=read(s.campaign,ref);
  if(ref!==workflowKey(s)||!row||!['native_advancement_invitation','native_advancement_selection'].includes(row.kind)||row.sourceRef!==s.id||row.sourceRevision!==s.revision||row.actorId!==owner(s))throw Error('Exact current private advancement offer required');
  return project(row);
 }
 function context(s){
  const a=owner(s),operations=[],result={status:'available',effects_committed:false,operations};if(!a)return result;
  const base={source_ref:s.id,expected_revision:s.revision,actor_ref:a},pending=active(s.campaign,s.scene);
  if(pending){
   const member=pending.row.actors.find(v=>v.actorId===a&&v.ownerUserId===s.principal);if(!member)return result;
   try{invitation(pending,member);}catch{return result;}
   const d=authorities.readActorSnapshot(s.campaign,a).data,next=d.level+1,baseDomains=d.domains??[],cards=d.domain_cards??[],owned=new Set(cards.map(v=>norm(v.name)));
   const eligible=authorities.catalog.withDomainSnapshot(()=>[...baseDomains.flatMap(dom=>authorities.catalog.listRecallCards(dom,next)),...(d.multiclass?.domain&&!baseDomains.some(v=>norm(v)===norm(d.multiclass.domain))?authorities.catalog.listRecallCards(d.multiclass.domain,Math.ceil(next/2)):[])].filter(v=>!owned.has(norm(v.name))));
   operations.push({...base,action:{kind:choose,parameters:{milestone_ref:pending.row.terms.milestoneRef,selection:null,declaration:null}},
    reason:'Only for the current owner explicitly selecting their advancement choices for the approved party milestone, never choose on their behalf. Quote their declaration exactly. Selection object: {advancementOne,advancementTwo,detailOne,detailTwo,domainCard,domain,cardLevel,tierExperience,loadout,exchange}. Optional levelupEquipment only if the owner explicitly elects an eligible carried item: {itemId,traits}, with traits an object mapping each selected destination trait to the source trait whose value it receives (e.g. {Strength:"Presence",Presence:"Strength"}); the selected names must form a permutation. SRD p.84: this swaps the final permanent trait values, consumes one mask and makes it the permanent face, not an advancement slot. Eligible items: '+JSON.stringify(levelupEquipmentOptions(d.inventory))+'. Choose two options '+JSON.stringify(names)+'. For traits/experience details give two exact names separated by commas; for domain give Card Name|Domain|Level. Proficiency consumes both choices (level 5+ with available slots). Subclass/multiclass not yet natively qualified. Unused details are empty strings. Tier 2/5/8 entry needs a new owner-chosen tierExperience, otherwise empty. Required automatic domain card and optional additional card or exchange must come from these unowned printed options: '+JSON.stringify(eligible)+'. exchange is null or {outgoing,domain,name}, same or lower level than outgoing. loadout explicitly chosen list of active card names (max '+domainLoadoutCapacity(d.inventory,next)+'); previously vaulted cards cannot be freely recalled. Current owned cards: '+JSON.stringify(cards.map(v=>({name:v.name,level:v.level,active:v.active===true})))+'. Current Experiences: '+JSON.stringify(d.experiences)+'. Trait marks and slot usage: '+JSON.stringify({marks:d.advancement_state?.trait_marks??[],usage:d.advancement_state?.slot_usage??{},limits:SLOT_LIMITS})+'. This only offers a private confirmation.'});
   return result;
  }
  try{
   const t=terms(s),actors=actionStore.previewPartyAdvancementRoster(t,options(authorities.check));
   if(!actors.some(v=>v.actorId===a&&v.ownerUserId===s.principal))return result;
   for(const member of actors)route(s.campaign,s.scene,member.ownerUserId);
   operations.push({...base,action:{kind:begin,parameters:{milestone:null}},reason:'SRD p. 53: only if YOU, the independent GM, determine an actual earned narrative milestone has been reached by this entire party. A player request alone is not a milestone. Supply a short private GM explanation of the established milestone; no new story event or level gain. The party invitation does not reveal this explanation. This offers simultaneous advancement, requiring each owner to choose and confirm. Do not offer on ordinary turns or repeatedly for the same milestone.'});
  }catch{}
  return result;
 }
 function propose(s,input){
  const a=owner(s),c=s.campaign,p=input.action?.parameters;
  if(!a||input.source_ref!==s.id||input.expected_revision!==s.revision||input.actor_ref!==a)throw Error('Current private milestone proposal source required');
  let row;
  if(input.action.kind===begin){
   if(!exact(p,'milestone')||typeof p.milestone!=='string'||!p.milestone.trim()||p.milestone.length>300)throw Error('Bounded GM narrative milestone required');
   const t=terms(s),o=options(authorities.check),actors=actionStore.previewPartyAdvancementRoster(t,o);
   if(!actors.some(v=>v.actorId===a&&v.ownerUserId===s.principal))throw Error('Current milestone participant required');
   const offer=actionStore.openPartyAdvancementOffer(t,o);
   if(!offer.actors.some(v=>v.actorId===a&&v.ownerUserId===s.principal))throw Error('Current milestone participant required');
   row={id:workflowKey(s),kind:'native_advancement_invitation',campaignId:c,sceneId:s.scene,actorId:a,ownerUserId:s.principal,sourceRef:s.id,sourceRevision:s.revision,offerHash:hash(offer),terms:offer.terms,targetLevel:offer.actors[0].level+1,milestone:p.milestone};
  }else if(input.action.kind===choose){
   const pending=active(c,s.scene),decl=p?.declaration;
   if(!exact(p,'declaration,milestone_ref,selection')||pending?.row.terms.milestoneRef!==p.milestone_ref||!pending.row.actors.some(v=>v.actorId===a&&v.ownerUserId===s.principal)||typeof decl!=='string'||!decl.trim()||s.text.indexOf(decl)<0||s.text.indexOf(decl)!==s.text.lastIndexOf(decl))throw Error('Current explicit owner advancement declaration required');
   invitation(pending,pending.row.actors.find(v=>v.actorId===a));
   const plan=actionStore.previewPartyAdvancementMember(pending.row.terms,a,p.selection,options(authorities.check)),old=pending.choices.find(v=>v.choice.actorId===a);
   row={id:workflowKey(s),kind:'native_advancement_selection',campaignId:c,sceneId:s.scene,actorId:a,ownerUserId:s.principal,sourceRef:s.id,sourceRevision:s.revision,terms:pending.row.terms,targetLevel:plan.plan.to_level,offerHash:hash(pending.row),selection:p.selection,declaration:decl,plan,expectedChoiceHash:old?hash(old):null};
  }else throw Error('Unknown advancement proposal');
  record(row,()=>{authorities.check();if(!sourceAuthority.revalidate(s))throw Error('Advancement proposal source changed');});
  return project(row);
 }
 function checkPending(row){
  const p=active(row.campaignId,row.sceneId);
  if(!p||hash(p.row)!==row.offerHash||p.row.terms.milestoneRef!==row.terms.milestoneRef)throw Error('Advancement milestone changed');
  return p;
 }
 function payload(row){
  if(row.kind==='native_advancement_invitation')return {content:'The GM recognizes a narrative milestone. The party may advance to level '+row.targetLevel+' together. Privately declare your two advancements, automatic new domain card, any new tier Experience, and which cards will be active. Your GM will offer an exact confirmation; no level changes until all owners confirm.',components:[]};
  const p=row.plan.plan,changes=p.advancement_changes.map(ch=>safe(names[ch.type])+(ch.traits?' ('+ch.traits.map(safe).join(', ')+')':ch.experiences?' ('+ch.experiences.map(safe).join(', ')+')':ch.card?' ('+safe(ch.card.name)+')':''));
  const content='Confirm level '+row.targetLevel+': '+changes.join('; ')+'. New card: '+safe(p.automatic_domain_card.name)+'. '+(p.tier_achievement.new_experience?'New Experience (+2): '+safe(p.tier_experience)+'. ':'')+(row.plan.exchange?'Exchange '+safe(row.plan.exchange.outgoing)+' for '+safe(row.plan.exchange.source.name)+'. ':'')+(p.levelup_equipment?'Use '+safe(p.levelup_equipment.name)+' as your permanent face; swap final trait values: '+Object.keys(p.levelup_equipment.traits).map(k=>safe(k)+' '+p.levelup_equipment.before[Object.keys(p.levelup_equipment.before).find(v=>norm(v)===norm(k))]+' to '+p.levelup_equipment.after[Object.keys(p.levelup_equipment.after).find(v=>norm(v)===norm(k))]).join('; ')+'. ':'')+'Loadout: '+(row.plan.loadout.filter(v=>v.active).map(v=>safe(v.name)).join('; ')||'empty')+'. All party members must confirm before permanent changes apply.';
  if(content.length>1900)throw Error('Advancement confirmation requires curation');
  return {content,components:[{type:1,components:[{type:2,style:1,label:'Confirm advancement',custom_id:advancementControlPrefix+controlKey(row).slice('advancement-control:'.length)}]}]};
 }
 async function publish(s,dependency,{signal}={}){
  if(inspect(s,dependency.receiptRef).receipt_hash!==dependency.receiptHash)throw Error('Advancement offer receipt changed');
  const row=read(s.campaign,dependency.receiptRef),proof=readDeliveredNarrative(turnStore,s.campaign,s.id);
  if(proof.delivery.mode!=='private'||hash(proof.audience.recipients)!==hash([s.principal]))throw Error('Advancement offer audience changed');
  const check=()=>{signal?.throwIfAborted();authorities.check();if(!sourceAuthority.revalidate(s)||!turnStore.isLatestTurn(s.campaign,s.id,s.scene))throw Error('Advancement offer source changed');checkPending(row);};
  const pending=checkPending(row),members=row.kind==='native_advancement_invitation'?pending.row.actors:pending.row.actors.filter(v=>v.actorId===row.actorId),out=[];
  for(const a of members){
   const d=route(row.campaignId,row.sceneId,a.ownerUserId),ref=row.kind==='native_advancement_invitation'?controlKey(row)+':'+hash(a.actorId):controlKey(row);
   const delivery=await send(d,ref,payload(row),{workflowRef:row.id,workflowHash:hash(row),actorId:a.actorId,ownerUserId:a.ownerUserId},{check,responseCheck:authorities.check,signal});
   if(delivery)out.push(delivery);
  }
  return out;
 }
 async function refresh(row,signal){
  const src=sourceAuthority.inspectReference(row.sourceRef,row.sourceRevision),event=sourceAuthority.eventForReference(src.id);
  await intake.ingest({...route(row.campaignId,row.sceneId,row.ownerUserId),messageId:event.messageId,userId:row.ownerUserId,actorId:row.actorId},{signal});
  if(!sourceAuthority.revalidate(src)||owner(src)!==row.actorId)throw Error('Advancement declaration changed');
 }
 function bind({wasObserved,interactionReceipts,sceneQueue}){
  async function handle(e,{signal}={}){
   const m=/^vk2advance:([a-f0-9]{64})$/.exec(e.customId??''),c=e.guildId,ref=m&&'advancement-control:'+m[1],delivery=ref&&read(c,ref+':response'),row=delivery&&read(c,delivery.workflowRef);
   if(!wasObserved(e)||e.client!==client||e.isButton?.()!==true||e.user?.bot!==false||row?.kind!=='native_advancement_selection'||hash(row)!==delivery.workflowHash||ref!==controlKey(row)||e.user.id!==row.ownerUserId||e.message?.id!==delivery.messageId||e.channelId!==delivery.channelId||hash(deathPromptPayload(e.message))!==delivery.payloadHash)throw Error('Observed exact private advancement control required');
   const binding={id:e.id,campaignId:c,sceneId:row.sceneId,actorId:row.actorId,principal:row.ownerUserId,channelId:delivery.channelId,messageId:delivery.messageId,promptRef:row.id,tokenHash:hash(e.customId)};
   const check=()=>{signal?.throwIfAborted();authorities.check();if(e.id!==binding.id||e.user?.id!==binding.principal||e.message?.id!==binding.messageId||hash(deathPromptPayload(e.message))!==delivery.payloadHash)throw Error('Advancement interaction changed');};
   if(!interactionReceipts.claim(binding,{check}).created)return;
   let stage='defer';
   try{
    await e.deferReply({flags:MessageFlags.Ephemeral});interactionReceipts.acknowledge(binding.id,'deferred',{check});stage='effects';
    await sceneQueue.enqueue(JSON.stringify([c,row.sceneId]),async()=>{
     const pending=checkPending(row),d=route(c,row.sceneId,row.ownerUserId);
     await refresh(row,signal);const ch=await channelFor(d);await verify(d,invitation(pending,pending.row.actors.find(v=>v.actorId===row.actorId)),ch,signal);await verify(d,delivery,ch,signal);
     const recordRow={id:decisionKey(binding.id),purpose:'party_advancement',decision:'confirm',campaignId:c,sceneId:row.sceneId,actorId:row.actorId,principal:row.ownerUserId,channelId:d.channelId,terms:row.terms,selection:row.selection,workflowRef:row.id,deliveryRef:ref,audienceFingerprint:delivery.audienceFingerprint,audienceGmRoleId:d.gmRoleId};
     record(recordRow,check);
     const bridge=createComponentChoiceSources({sceneStore,sourceAuthority,audienceReader:audiences,decisionReader:{readNative:id=>read(c,decisionKey(id))}});
     const confirmed=await bridge.ingest(binding.id,{signal}),o=options(check),choice={actorId:row.actorId,selection:row.selection,sourceRef:confirmed.id,sourceRevision:confirmed.revision};
     let receipt=actionStore.recordPartyAdvancementChoice(c,row.terms.milestoneRef,choice,row.plan.planHash,o,row.expectedChoiceHash),result=null;
     const latest=checkPending(row);
     if(latest.choices.length===latest.row.actors.length){
      for(const selected of latest.choices){
       const eventId=sourceAuthority.eventForReference(selected.choice.sourceRef).messageId,saved=read(c,decisionKey(eventId)),workflow=saved&&read(c,saved.workflowRef),control=saved&&read(c,saved.deliveryRef+':response');
       if(!workflow||!control||workflow.offerHash!==row.offerHash||hash(workflow)!==control.workflowHash||workflow.plan.planHash!==selected.planHash)throw Error('Exact prior advancement confirmation required');
       await refresh(workflow,signal);const dest=route(c,row.sceneId,saved.principal),ch=await channelFor(dest);await verify(dest,invitation(latest,latest.row.actors.find(v=>v.actorId===saved.actorId)),ch,signal);await verify(dest,control,ch,signal);
       const source=await bridge.ingest(eventId,{signal});if(source.id!==selected.choice.sourceRef||source.revision!==selected.choice.sourceRevision)throw Error('Advancement confirmation source changed');
      }
      result=actionStore.settlePartyAdvancementOffer(c,row.terms.milestoneRef,o);receipt=result;
     }
     interactionReceipts.complete(binding.id,{id:receipt.id??confirmed.id,hash:hash(receipt)},{check:authorities.check});stage='receipt';
     interactionReceipts.claimReply(binding.id,{check});try{await e.editReply({content:result?'The whole party has advanced to level '+row.targetLevel+'.':'Your advancement is confirmed; the party is waiting for the remaining owner selections.',allowedMentions:{parse:[]}});interactionReceipts.finishReply(binding.id,'delivered',{check:authorities.check});}catch(err){interactionReceipts.finishReply(binding.id,'uncertain',{check:authorities.check});throw err;}
     if(result)for(const a of pending.row.actors){
      const dest=route(c,row.sceneId,a.ownerUserId),guard=()=>{authorities.check();const actor=authorities.readActor(c,a.actorId);if(actor?.ownerUserId!==a.ownerUserId||actor.controlRevision!==a.controlRevision||actor.sceneId!==row.sceneId)throw Error('Advancement result owner changed');};
      await send(dest,'advancement-result:'+hash([result.id,a.actorId]),{content:'Your character has advanced to level '+row.targetLevel+'. Your confirmed changes are recorded on your character sheet.',components:[]},{receiptHash:hash(result),actorId:a.actorId},{check:guard,signal});
     }
    });
   }catch(error){const saved=interactionReceipts.read(binding.id);if(saved?.ack==='claimed')interactionReceipts.acknowledge(binding.id,'uncertain',{check:()=>{}});if(saved?.processing!=='committed')interactionReceipts.hold(binding.id,stage,{check:()=>{}});throw error;}
  }
  return {handle};
 }
 return {authority:{describe:()=>[begin,choose].map(kind=>({kind,version:'1'})),supports:k=>[begin,choose].includes(k),context,propose,inspect},publish,bind};
}
