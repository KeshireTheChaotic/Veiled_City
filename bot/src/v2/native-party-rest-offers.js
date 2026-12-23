// SRD 2.0 p. 52: rests and owner-selected downtime moves.
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 6, 7.
// Reuse the ordinary action proposal dispatcher, private delivery and component
// choice source bridge; all resource effects belong to party-rest.js.
import {createHash} from 'node:crypto';
import {escapeMarkdown,MessageFlags} from 'discord.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageReader} from './discord-message-reader.js';
import {createComponentChoiceSources} from './component-choice-sources.js';
import {createPrivateOfferDelivery} from './native-private-offer-delivery.js';
import {deathPromptPayload} from './death-prompts.js';
import {readDeliveredNarrative} from './publication-memory.js';
import {restChoiceText} from './rules/party-rest.js';
import {planDomainLoadout} from './rules/domain-loadout.js';
import {domainLoadoutCapacity} from './rules/srd-armor-profiles.js';
import {availableRestEquipmentSelections,isRestEquipmentSelection} from './rules/rest-equipment-selection.js';
import {availableRestRecipes,isCraftMove,isRestItem,countRestMoves,availableRestItems} from './rules/rest-item-recipes.js';
import {isProjectMove} from './rules/downtime-projects.js';

const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const begin='downtime.offer_rest',choose='downtime.offer_rest_moves',interrupt='downtime.interrupt_rest';
export const partyRestReceiptPrefix='rest-workflow:';
export const partyRestControlPrefix='vk2rest:';
const workflowKey=s=>partyRestReceiptPrefix+hash([s.id,s.revision]);
const controlKey=(row,a)=>'rest-control:'+hash([row.id,a]);
const decisionKey=id=>'rest-component-choice:'+hash(id);
const safeName=v=>escapeMarkdown(String(v??'ally').replace(/\s+/g,' ').slice(0,100));
const moveNames={hp:'Tend to Wounds',stress:'Clear Stress',armor:'Repair Armor',prepare:'Prepare',joint_prepare:'Prepare together'};
const button=(ref,decision,label)=>({type:2,style:decision==='confirm'?1:2,label,custom_id:partyRestControlPrefix+ref.slice('rest-control:'.length)+':'+decision});
function quote(source,text){return typeof text==='string'&&text.trim()&&source.text.indexOf(text)>=0&&source.text.indexOf(text)===source.text.lastIndexOf(text);}

// Pure closed selection compiler. Target IDs may only come from explicitly
// owner-declared current allies; collective Prepare requires an explicit choice.
export function compileRestMoves(terms,moves,acceptHelp,allies,limit=2){
 // SRD pp. 52, 79, 80: the rest roster supplies the verified move entitlement.
 if(!Array.isArray(moves)||!Number.isSafeInteger(limit)||limit<0||countRestMoves(moves)>limit||typeof acceptHelp!=='boolean')throw Error('Exact owner rest moves within current entitlement required');
 const normalized=moves.map(move=>{
  if(typeof move==='string'&&['hp','stress','armor','prepare'].includes(move))return move;
  if(move==='joint_prepare')return {kind:'prepare',group:terms.restRef};
  if(exact(move,'kind,targetActorId')&&['hp','armor'].includes(move.kind)&&allies.includes(move.targetActorId))return structuredClone(move);
  if(isCraftMove(move)||isRestItem(move)||terms.requested==='long'&&isRestEquipmentSelection(move))return structuredClone(move);
  if(terms.requested==='long'&&isProjectMove(move))return structuredClone(move);
  throw Error('Exact source-qualified rest move required');
 });
 if(normalized.filter(m=>m?.group).length>1)throw Error('Only one choice to Prepare together in this group');
 restChoiceText(terms,normalized,acceptHelp);
 return normalized;
}
export function createNativePartyRestOffers({client,sceneStore,actionStore,sourceAuthority,turnStore,knowledgeStore,authorities,repository,readGmRoleId,rng,onRestCommitted=null}){
 const audiences=createDiscordAudienceReader({client}),intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
 const read=(c,ref)=>knowledgeStore.proposal(c,ref),record=(row,check,claim=false)=>knowledgeStore.propose(row,{check,claim});
 const {route,channelFor,verify,send}=createPrivateOfferDelivery({client,sceneStore,audiences,readGmRoleId,read,record,label:'rest'});
 const ga=authorities.gmSourceAuthority,options=check=>({...authorities,check,rng});
 function owner(s){
  if(!sourceAuthority.revalidate(s)||s.recipients?.length!==1||s.recipients[0]!==s.principal)return null;
  const control=sourceAuthority.inspectControl(s),event=sourceAuthority.eventForReference(s.id);
  if(control.role!=='owner'||control.kind!=='pc'||sceneStore.readers.readMessage(s.campaign,event.messageId)?.origin==='discord_component')return null;
  return control.actorId;
 }
 function gmTerms(s,requested){
  const gm=ga.authenticate(ga.issueWorldFrame({campaignId:s.campaign,sceneId:s.scene}));
  return {campaignId:s.campaign,sceneId:s.scene,requested,gmSourceRef:gm.id,gmSourceRevision:gm.revision};
 }
 function active(c,s){
  const result=actionStore.readPartyRestOffer(c,s);
  if(result?.status!=='pending')return null;
  const row=result.row,origin=sourceAuthority.inspectReference(row.sourceRef,row.sourceRevision);
  if(!sourceAuthority.revalidate(origin)||hash(actionStore.previewPartyRestWindow(row.terms,options(authorities.check)).actors)!==hash(row.actors))throw Error('Rest offer no longer current');
  return result;
 }
 function allies(s,a,row){
  let refs=[];try{const proof=authorities.readAlliedActors?.(s.campaign,s.scene,a);if(proof?.complete===true)refs=proof.actorRefs;}catch{}
  return row.actors.filter(v=>v.actorId!==a&&refs.includes(v.actorId)).map(v=>({actorId:v.actorId,name:repository.getCharacter(v.actorId)?.name??v.actorId}));
 }
 function project(row){
  return {receipt_ref:row.id,receipt_hash:hash(row),operation:row.kind==='native_rest_interruption'?'party_rest_interrupted':row.kind==='native_rest_invitation'?'party_rest_offer':'party_rest_moves_offer',requested:row.requested,status:row.kind==='native_rest_interruption'?'interruption_recorded':'awaiting_owner_confirmation',effects_committed:false};
 }
 function inspect(s,ref){
  const row=read(s.campaign,ref);
  if(ref!==workflowKey(s)||!row||!['native_rest_invitation','native_rest_moves_offer','native_rest_interruption'].includes(row.kind)||row.sourceRef!==s.id||row.sourceRevision!==s.revision||row.actorId!==owner(s))throw Error('Exact private rest offer required');
  return project(row);
 }
 function context(s){
  const operations=[],a=owner(s),result={status:'available',effects_committed:false,operations};
  if(!a)return result;
  let pending;try{pending=active(s.campaign,s.scene);}catch{/* stale offer may be replaced by a current new rest declaration */}
  const base={source_ref:s.id,expected_revision:s.revision,actor_ref:a};
  // SRD p. 52: an independent GM can record an interruption on a later
  // turn, including when a new encounter makes the quiet-rest window invalid.
  const saved=actionStore.readPartyRestOffer(s.campaign,s.scene);
  if(saved?.status==='pending'&&!saved.row.interrupted&&!saved.interruption&&saved.row.actors.some(v=>v.actorId===a&&v.ownerUserId===s.principal)){
   operations.push({...base,action:{kind:interrupt,parameters:{rest_ref:saved.row.restRef}},reason:'Only if YOU, the independent GM, have established an actual fictional interruption of this pending rest since it was proposed. A short rest grants no rest benefits; a long rest grants only short-rest benefits. Do not invent an interruption, treat a player assertion as world truth, or use this to select or change any owner downtime moves. Recording the interruption does not itself settle resources.'});
  }
  if(pending){
   if(!pending.row.actors.some(v=>v.actorId===a&&v.ownerUserId===s.principal) )return result;
   const member=pending.row.actors.find(v=>v.actorId===a),eligible=member.canMove?allies(s,a,pending.row):[];
   const data=member.canMove?authorities.readActorSnapshot(s.campaign,a).data:null,cards=data?.domain_cards??[],capacity=domainLoadoutCapacity(data?.inventory,data?.level);
   const projects=member.canMove&&pending.row.terms.requested==='long'?actionStore.readDowntimeProjects(s.campaign,a,s.principal):[];
   operations.push({...base,action:{kind:choose,parameters:{rest_ref:pending.row.restRef,moves:null,accept_help:null,loadout:null,declaration:null}},
    reason:(member.canMove?'':'This character is unconscious and cannot choose any downtime moves: moves must be empty. ')+ 'Only for this owner explicitly choosing or correcting up to '+(member.canMove?(member.moveEntitlement?.limit??2):0)+' downtime moves for the pending '+pending.row.terms.requested+' rest'+(pending.interruption?' (interrupted; only '+(pending.row.terms.requested==='long'?'short-rest benefits':'no rest benefits')+' remain)':'')+'. moves is an array of hp, stress, armor, prepare, or joint_prepare (only if explicitly agreeing to Prepare together with other participating characters who choose it). Repeated ordinary moves are legal. An explicitly chosen assisted hp or armor move may be {kind,targetActorId} for an eligible declared ally: '+JSON.stringify(eligible)+'. For an explicitly chosen owned recipe, one move can be {kind:"craft",recipeItemId,ingredientItemId}; use null ingredientItemId for a printed Stress cost. Current owned recipes and ingredients: '+JSON.stringify(availableRestRecipes(data?.inventory??[]))+'. An expressly chosen owned rest consumable uses {kind:"rest_item",itemId,resource} and costs no downtime move. Sweet Moss chooses hp or stress; Pipeweed requires a short-rest Clear Stress move. Sleeping Sap uses resource:"stress" only when the GM qualifies this long rest as the owner\'s declared full night\'s sleep; clear all Stress on waking, without a downtime move. If interrupted before settlement it remains unconsumed and grants no full-night recovery. Mnemonic Gum uses resource:"conversation" and preserves the next short conversation heard until the next long rest; no recovery, roll or downtime move. Available: '+JSON.stringify(availableRestItems(data?.inventory??[],pending.row.terms.requested))+'. Veiled City Authorized Load: on a long rest, an explicitly selected material is {kind:"rest_selection",itemId,selection}; no downtime move. Current eligible equipment: '+JSON.stringify(availableRestEquipmentSelections(data?.inventory??[],data?.level,pending.row.terms.requested))+'. Never select for the owner. accept_help is true only if the owner expressly accepts assisted recovery. Empty moves require an explicit choice to forgo all moves. declaration must quote their current choice exactly. This creates a private confirmation, not recovery. Optional loadout: null leaves cards unchanged; otherwise array of up to '+capacity+' explicitly selected owned card names (including [] for empty). Current owned cards: '+JSON.stringify(cards.map(c=>({name:c.name,active:c.active===true})))+'.'+(member.canMove&&pending.row.terms.requested==='long'?' Work on a Project is one long-rest move. Only if the owner explicitly declares the project and the GM approves progress, choose {kind:"project",mode:"automatic",title,countdown} for a simple new project with GM-assigned positive starting countdown, or {kind:"project",mode:"automatic",projectRef} for existing owned work. For complex work requiring an Action Roll use the same shape with mode:"rolled"; this consumes one move and makes an owner roll available after the long rest. Never supply ticks or a roll result. Current private projects: '+JSON.stringify(projects.map(p=>({projectRef:p.projectRef,title:p.title,remaining:p.remaining})))+'.':'')});
   return result;
  }
  for(const requested of ['short','long']){
   try{const terms=gmTerms(s,requested),roster=actionStore.previewPartyRestWindow(terms,options(authorities.check)).actors;
    if(!roster.some(v=>v.actorId===a&&v.ownerUserId===s.principal))continue;
    for(const member of roster)route(s.campaign,s.scene,member.ownerUserId);
   }catch{continue;}
   operations.push({...base,action:{kind:begin,parameters:{requested,interrupted:null,declaration:null}},reason:'Use only when the current owner explicitly proposes a '+requested+' rest and the GM adjudicates that rest from the established fiction. Set interrupted to true only if the fiction establishes its interruption; otherwise false when the GM approves its completion. Quote the declaration exactly. Do not advance fictional time or narrate recovery until all participating owners confirm their moves.'});
  }
  return result;
 }
 function propose(s,input){
  const a=owner(s),p=input.action?.parameters,c=s.campaign,scene=s.scene;
  if(!a||input.source_ref!==s.id||input.actor_ref!==a||input.expected_revision!==s.revision||input.action.kind!==interrupt&&!quote(s,p?.declaration))throw Error('Exact current owner rest declaration required');
  let row;
  if(input.action.kind===interrupt){
   const pending=actionStore.readPartyRestOffer(c,scene);
   if(!exact(p,'rest_ref')||pending?.status!=='pending'||pending.row.restRef!==p.rest_ref||!pending.row.actors.some(v=>v.actorId===a&&v.ownerUserId===s.principal))throw Error('Current pending rest interruption required');
   const {gmSourceRef,gmSourceRevision}=gmTerms(s,pending.row.terms.requested),event=actionStore.recordPartyRestInterruption({campaignId:c,sceneId:scene,restRef:p.rest_ref,gmSourceRef,gmSourceRevision},options(authorities.check));
   row={id:workflowKey(s),kind:'native_rest_interruption',campaignId:c,sceneId:scene,actorId:a,ownerUserId:s.principal,sourceRef:s.id,sourceRevision:s.revision,restRef:p.rest_ref,offerHash:hash(pending.row),requested:pending.row.terms.requested,interruptionHash:hash(event)};
  }else if(input.action.kind===begin){
   if(!exact(p,'declaration,interrupted,requested')||typeof p.interrupted!=='boolean'||!['short','long'].includes(p.requested))throw Error('Closed approved rest terms required');
   const terms=gmTerms(s,p.requested);
   const offer=actionStore.openPartyRestOffer(s,{declaration:p.declaration,requested:p.requested,interrupted:p.interrupted,gmSourceRef:terms.gmSourceRef,gmSourceRevision:terms.gmSourceRevision},options(authorities.check));
   row={id:workflowKey(s),kind:'native_rest_invitation',campaignId:c,sceneId:scene,actorId:a,ownerUserId:s.principal,sourceRef:s.id,sourceRevision:s.revision,restRef:offer.restRef,offerHash:hash(offer),requested:p.requested};
  }else if(input.action.kind===choose){
   const pending=active(c,scene);
   if(!(exact(p,'accept_help,declaration,moves,rest_ref')||exact(p,'accept_help,declaration,loadout,moves,rest_ref'))||pending?.row.restRef!==p.rest_ref||!pending.row.actors.some(v=>v.actorId===a&&v.ownerUserId===s.principal))throw Error('Current rest participant required');
   const member=pending.row.actors.find(v=>v.actorId===a);
   if(!member.canMove&&(p.moves?.length||p.loadout!=null))throw Error('Unconscious PCs cannot take downtime moves');
   const terms={...pending.row.terms,restRef:p.rest_ref},eligible=member.canMove?allies(s,a,pending.row):[],moves=compileRestMoves(terms,p.moves,p.accept_help,eligible.map(v=>v.actorId),member.canMove?(member.moveEntitlement?.limit??2):0);
   if(p.loadout!=null){const data=authorities.readActorSnapshot(c,a).data;planDomainLoadout(data.domain_cards,p.loadout,domainLoadoutCapacity(data.inventory,data.level));}
   row={id:workflowKey(s),kind:'native_rest_moves_offer',campaignId:c,sceneId:scene,actorId:a,ownerUserId:s.principal,sourceRef:s.id,sourceRevision:s.revision,restRef:p.rest_ref,offerHash:hash(pending.row),requested:terms.requested,moves,acceptHelp:p.accept_help,...(p.loadout!=null?{loadout:p.loadout}:{}),declaration:p.declaration,expectedChoiceHash:pending.choices.some(v=>v.actorId===a)?hash(pending.choices.find(v=>v.actorId===a)):null};
  }else throw Error('Unknown rest proposal');
  record(row,()=>{authorities.check();if(!sourceAuthority.revalidate(s))throw Error('Rest declaration changed');});
  return project(row);
 }
 function checkPending(row){
  const p=row.kind==='native_rest_interruption'?actionStore.readPartyRestOffer(row.campaignId,row.sceneId):active(row.campaignId,row.sceneId);
  if(!p||p.status!=='pending'||p.row.restRef!==row.restRef||hash(p.row)!==row.offerHash||row.kind==='native_rest_interruption'&&hash(p.interruption)!==row.interruptionHash)throw Error('Current rest offer changed');
  return p;
 }
 function moveLabel(move,row){
  if(typeof move==='string')return moveNames[move];
  if(move.group)return moveNames.joint_prepare;
  if(isRestEquipmentSelection(move)){const data=authorities.readActorSnapshot(row.campaignId,row.actorId).data,item=availableRestEquipmentSelections(data.inventory,data.level,row.requested).find(v=>v.itemId===move.itemId);return 'Select '+safeName(move.selection)+' for '+safeName(item?.name??move.itemId)+' (completed long rest; no downtime move)';}
  if(isRestItem(move)){const data=authorities.readActorSnapshot(row.campaignId,row.actorId).data,item=availableRestItems(data.inventory??[]).find(v=>v.itemId===move.itemId);return 'Consume '+safeName(item?.name??move.itemId)+' ('+(item?.completion==='full_nights_sleep'?'full night of sleep; clear all Stress on waking':move.resource)+'; no downtime move)';}
  if(isCraftMove(move)){const data=authorities.readActorSnapshot(row.campaignId,row.actorId).data;const recipe=availableRestRecipes(data.inventory??[]).find(v=>v.recipeItemId===move.recipeItemId);return 'Craft '+safeName(recipe?.output??move.recipeItemId)+(recipe?.stress?' (mark '+recipe.stress+' Stress)':' (use '+safeName(recipe?.ingredients.find(v=>v.id===move.ingredientItemId)?.name??move.ingredientItemId)+')');}
  if(isProjectMove(move))return 'Work on '+safeName(move.title??actionStore.readDowntimeProjects(row.campaignId,row.actorId,row.ownerUserId).find(p=>p.projectRef===move.projectRef)?.title)+' ('+(move.mode==='rolled'?'Action Roll required':'automatic tick')+(move.countdown===undefined?'':'; starting countdown '+move.countdown)+')';
  return moveNames[move.kind]+' for '+safeName(repository.getCharacter(move.targetActorId)?.name);
 }
 function payload(row,a,member){
  const ref=controlKey(row,a);
  if(row.kind==='native_rest_interruption')return {content:row.requested==='short'?'The rest was interrupted. No short-rest recovery or refresh applies.':'The long rest was interrupted. Only short-rest benefits apply when the rest settles.',components:[]};
  if(row.kind==='native_rest_invitation')return {content:'The GM offers a '+row.requested+' rest. State up to '+(member.canMove?(member.moveEntitlement?.limit??2):0)+' downtime moves for your character here: Tend to Wounds, Clear Stress, Repair Armor or Prepare.'+(row.requested==='long'?' You may also Work on a Project with GM approval.':'')+' You may choose a move twice. You can freely select your owned domain-card loadout. You may also explicitly choose to Prepare together, assist an ally, accept assisted recovery, or forgo moves. Confirm the exact selection when offered. No resources change until all participating owners confirm.',components:[{type:1,components:[button(ref,'decline','Decline rest')]}]};
  return {content:'Confirm your '+row.requested+' rest moves: '+(row.moves.map(move=>moveLabel(move,row)).join('; ')||'No downtime moves')+'. '+(row.acceptHelp?'You accept assisted recovery.':'You have not accepted assisted recovery.')+(row.loadout===undefined?'':' Loadout: '+(row.loadout.map(safeName).join('; ')||'empty')+'.')+' This does not spend or recover anything until the party rest settles.',components:[{type:1,components:[button(ref,'confirm','Confirm rest moves'),button(ref,'decline','Decline rest')]}]};
 }
 async function publish(s,dependency,{signal}={}){
  if(inspect(s,dependency.receiptRef).receipt_hash!==dependency.receiptHash)throw Error('Rest offer receipt changed');
  const row=read(s.campaign,dependency.receiptRef),proof=readDeliveredNarrative(turnStore,s.campaign,s.id);
  if(proof.delivery.mode!=='private'||hash(proof.audience.recipients)!==hash([s.principal]))throw Error('Rest proposal audience changed');
  const check=()=>{signal?.throwIfAborted();authorities.check();if(!sourceAuthority.revalidate(s)||!turnStore.isLatestTurn(s.campaign,s.id,s.scene))throw Error('Rest proposal source changed');checkPending(row);};
  const pending=checkPending(row),members=['native_rest_invitation','native_rest_interruption'].includes(row.kind)?pending.row.actors:pending.row.actors.filter(a=>a.actorId===row.actorId);
  const out=[];
  for(const a of members){
   const d=route(row.campaignId,row.sceneId,a.ownerUserId);
   const delivery=await send(d,controlKey(row,a.actorId),payload(row,a.actorId,a),{workflowRef:row.id,workflowHash:hash(row),actorId:a.actorId,ownerUserId:a.ownerUserId},{check,responseCheck:authorities.check,signal});
   if(delivery)out.push(delivery);
  }
  return out;
 }
 async function refresh(row,signal){
  const source=sourceAuthority.inspectReference(row.sourceRef,row.sourceRevision),origin=sourceAuthority.eventForReference(source.id);
  await intake.ingest({...route(row.campaignId,row.sceneId,row.ownerUserId),messageId:origin.messageId,userId:row.ownerUserId,actorId:row.actorId},{signal});
  if(!sourceAuthority.revalidate(source)||!owner(source))throw Error('Rest declaration changed');
  return source;
 }
 function bind({wasObserved,interactionReceipts,sceneQueue}){
  async function handle(event,{signal}={}){
   const m=/^vk2rest:([a-f0-9]{64}):(confirm|decline)$/.exec(event.customId??''),c=event.guildId,decision=m?.[2],ref=m&&'rest-control:'+m[1],delivery=ref&&read(c,ref+':response'),row=delivery&&read(c,delivery.workflowRef);
   if(!wasObserved(event)||event.client!==client||event.isButton?.()!==true||event.user?.bot!==false||!row||delivery.workflowHash!==hash(row)||ref!==controlKey(row,delivery.actorId)||event.user.id!==delivery.ownerUserId||event.message?.id!==delivery.messageId||event.channelId!==delivery.channelId||hash(deathPromptPayload(event.message))!==delivery.payloadHash||decision==='confirm'&&row.kind!=='native_rest_moves_offer')throw Error('Observed exact private rest control required');
   const binding={id:event.id,campaignId:c,sceneId:row.sceneId,actorId:delivery.actorId,principal:delivery.ownerUserId,channelId:delivery.channelId,messageId:delivery.messageId,promptRef:row.id,tokenHash:hash(event.customId)};
   const check=()=>{signal?.throwIfAborted();authorities.check();if(event.id!==binding.id||event.user?.id!==binding.principal||event.message?.id!==binding.messageId||hash(deathPromptPayload(event.message))!==delivery.payloadHash)throw Error('Rest interaction changed');};
   if(!interactionReceipts.claim(binding,{check}).created)return;
   let stage='defer';
   try{
    await event.deferReply({flags:MessageFlags.Ephemeral});interactionReceipts.acknowledge(binding.id,'deferred',{check});stage='effects';
    await sceneQueue.enqueue(JSON.stringify([c,row.sceneId]),async()=>{
     const pending=checkPending(row),member=pending.row.actors.find(a=>a.actorId===binding.actorId&&a.ownerUserId===binding.principal);
     if(!member)throw Error('Current rest participant required');
     const d=route(c,row.sceneId,member.ownerUserId);await verify(d,delivery,await channelFor(d),signal);
     if(decision==='confirm'){
      await refresh(row,signal);
      const currentAllies=allies({campaign:c,scene:row.sceneId},member.actorId,pending.row).map(v=>v.actorId);
      if(row.moves.some(move=>move?.targetActorId&&!currentAllies.includes(move.targetActorId)))throw Error('Assisted recovery ally context changed');
     }
     const invitation={campaignId:c,sceneId:row.sceneId,ownerUserId:pending.row.actors.find(a=>a.actorId===pending.row.actorId).ownerUserId,actorId:pending.row.actorId,sourceRef:pending.row.sourceRef,sourceRevision:pending.row.sourceRevision};
     await refresh(invitation,signal);
     const choiceRow={id:decisionKey(binding.id),campaignId:c,sceneId:row.sceneId,actorId:member.actorId,principal:member.ownerUserId,channelId:d.channelId,purpose:'party_rest',decision,restRef:row.restRef,requested:row.requested,moves:decision==='confirm'?row.moves:[],acceptHelp:decision==='confirm'?row.acceptHelp:false,...(decision==='confirm'&&row.loadout!==undefined?{loadout:row.loadout}:{}),workflowRef:row.id,deliveryRef:ref,audienceFingerprint:delivery.audienceFingerprint,audienceGmRoleId:d.gmRoleId};
     record(choiceRow,check);
     const bridge=createComponentChoiceSources({sceneStore,sourceAuthority,audienceReader:audiences,decisionReader:{readNative:id=>read(c,decisionKey(id))}});
     const confirmed=await bridge.ingest(binding.id,{signal}),o=options(check);
     let receipt,content,result=null;
     if(decision==='decline'){
      receipt=actionStore.declinePartyRestOffer(c,row.sceneId,row.restRef,confirmed,o);content='You declined the rest. No recovery has been applied.';
     }else{
      receipt=actionStore.recordPartyRestOfferChoice(c,row.sceneId,row.restRef,{actorId:member.actorId,moves:row.moves,sourceRef:confirmed.id,sourceRevision:confirmed.revision,...(row.acceptHelp?{acceptHelp:true}:{}),...(row.loadout===undefined?{}:{loadout:row.loadout})},o,row.expectedChoiceHash??null);
      const latest=checkPending(row);
      if(latest.choices.length===latest.row.actors.length){
       // Re-read every earlier authored selection and its delivered private
       // control, not just the final owner's confirmation.
       for(const selected of latest.choices){
        const eventRef=sourceAuthority.eventForReference(selected.sourceRef).messageId,saved=read(c,decisionKey(eventRef)),workflow=saved&&read(c,saved.workflowRef),control=saved&&read(c,saved.deliveryRef+':response');
        if(!workflow||!control||saved.decision!=='confirm'||workflow.offerHash!==row.offerHash||control.workflowHash!==hash(workflow))throw Error('Exact prior rest confirmation required');
        await refresh(workflow,signal);
        const dest=route(c,row.sceneId,saved.principal);
        await verify(dest,control,await channelFor(dest),signal);
        const current=await bridge.ingest(eventRef,{signal});
        if(current.id!==selected.sourceRef||current.revision!==selected.sourceRevision)throw Error('Rest confirmation source changed');
       }
       result=actionStore.settlePartyRestOffer(c,row.sceneId,row.restRef,o);receipt=result;onRestCommitted?.(c);content='Your party rest has been resolved. Your recovery is recorded.';
      }else content='Your choices are confirmed. The rest has not yet resolved.';
     }
     interactionReceipts.complete(binding.id,{id:receipt.id??(receipt.sourceRef??row.restRef),hash:hash(receipt)},{check:authorities.check});stage='receipt';
     interactionReceipts.claimReply(binding.id,{check});
     try{await event.editReply({content,allowedMentions:{parse:[]}});interactionReceipts.finishReply(binding.id,'delivered',{check:authorities.check});}
     catch(error){interactionReceipts.finishReply(binding.id,'uncertain',{check:authorities.check});throw error;}
     if(result){
      // Only each owner's resource changes; Fear and other sheets remain private.
      for(const a of result.actors){
       const who=latestMember(pending.row,a.actorId),d=route(c,row.sceneId,who.ownerUserId);
       const before=a.before,after=a.after,summary=result.result==='none'?'The rest was interrupted; no rest benefits apply.':('Rest resolved ('+result.result+'). You cleared '+(before.defenses.hp.current-after.defenses.hp.current)+' HP, '+(before.life.stress.current-after.life.stress.current)+' Stress, '+(before.defenses.armorSlots.current-after.defenses.armorSlots.current)+' Armor Slots, and gained '+(after.hope.hope-before.hope.hope)+' Hope.');
       const currentActor=()=>{authorities.check();const live=authorities.readActor(c,a.actorId);if(live?.ownerUserId!==who.ownerUserId||live.controlRevision!==who.controlRevision||live.sceneId!==row.sceneId)throw Error('Rest result owner changed');};
       const loadout=result.loadouts?.find(v=>v.actorId===a.actorId),projects=result.projects?.filter(v=>v.actorId===a.actorId)??[];
       const detail=(a.armorCapacity?' Armor Slots (marked/max): '+a.after.defenses.armorSlots.current+'/'+a.after.defenses.armorSlots.max+'.':'')+(a.restItemEffects?.length?' Rest item effects: '+a.restItemEffects.map(v=>safeName(v.name)+' cleared '+v.cleared+' '+v.resource).join('; ')+'.':'')+(a.consumedRestItems?.some(v=>v.retainNext==='short_conversation')?' Mnemonic Gum consumed; the next short conversation you hear will be preserved until your next long rest.':'')+(a.restEquipmentSelections?.length?' Selected equipment: '+a.restEquipmentSelections.map(v=>safeName(v.name)+' — '+safeName(v.after.name)).join('; ')+'.':'')+(a.crafts?.length?' Crafted: '+a.crafts.map(v=>safeName(v.output)).join('; ')+'.':'')+(loadout?' Loadout: '+(loadout.after.filter(v=>v.active).map(v=>safeName(v.name)).join('; ')||'empty')+'.':'')+projects.map(v=>' '+safeName(v.after.title)+': '+v.after.remaining+' countdown remaining.'+(v.mode==='rolled'?' Declare the confirmed project work to receive its private Action Roll.':'')).join('');
       await send(d,'rest-result:'+hash([result.id,a.actorId]),{content:summary+detail,components:[]},{receiptHash:hash(result),actorId:a.actorId},{check:currentActor,signal});
      }
     }
    });
   }catch(error){
    const saved=interactionReceipts.read(binding.id);
    if(saved?.ack==='claimed')interactionReceipts.acknowledge(binding.id,'uncertain',{check:()=>{}});
    if(saved?.processing!=='committed')interactionReceipts.hold(binding.id,stage,{check:()=>{}});
    throw error;
   }
  }
  return {handle};
 }
 function latestMember(offer,id){const a=offer.actors.find(v=>v.actorId===id);if(!a)throw Error('Rest result has no owner');return a;}
 return {authority:{describe:()=>[begin,choose,interrupt].map(kind=>({kind,version:'1'})),supports:kind=>[begin,choose,interrupt].includes(kind),context,propose,inspect},publish,bind};
}
