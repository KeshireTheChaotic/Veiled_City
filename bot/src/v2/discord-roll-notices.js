import {experienceOfferLabel} from './rules/equipment-trigger-history.js';
import {helpDisadvantageNotice} from './rules/help-disadvantage-policy.js';
import {helperDiceFromTerms} from './rules/owner-help-terms.js';
import {createHash} from 'node:crypto';
import {ownerRollComponents,hasOwnerRollControl,ownerRollReviewComponents} from './discord-roll-control.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createDiscordMessageReader,matchesDeliveredBotMessage} from './discord-message-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {deathPromptPayload} from './death-prompts.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const normalize=request=>({...request,status:'awaiting_notice'});
const odds=r=>({modifier:r.modifier,experience:r.experience,advantage:r.advantage,disadvantage:r.disadvantage});

/** Fixed native terms and already committed Experience cost only; never announces an unrolled outcome. */
export function ownerRollNoticeContent(request,{legacy=false,previous=false,withoutOptions=false,commandOptions=false,offer=null}={}){
  const trait=request?.termProof?.trait?.name;
  if(typeof trait!=='string'||!trait||!Number.isSafeInteger(request.difficulty)||request.difficulty<0||typeof request.stakes!=='string'||!request.stakes.trim()||!Object.values(odds(request)).every(Number.isSafeInteger))throw new Error('Qualified native roll notice terms required');
  const contextual=request.advantage>request.disadvantage?' Advantage applies.':request.disadvantage>request.advantage?' Disadvantage applies.':'';
  const experiences=request.termProof?.modifiers?.filter(m=>m.kind==='experience'&&m.id.startsWith('owner-action-experience:'))??[];
  const waived=experiences.filter(m=>m.revision.startsWith('waived:')).length,paidCount=experiences.length-waived;
  const paid=(paidCount>1?' '+paidCount+' Hope spent for the approved Experiences.':paidCount===1?' 1 Hope spent for the approved Experience.':'')+(waived?' '+waived+' Experience'+(waived===1?'':'s')+' utilized without Hope using equipment.':'');
  const help=helperDiceFromTerms(request),helpText=help.length>1?' '+help.length+' allies each spent 1 Hope for Help and rolled '+help.join(', ')+'; use the highest applicable Advantage die.':help.length?' An ally spent 1 Hope and rolled a '+help[0]+' for Help; use the highest applicable Advantage die.':'';
  const content=`${trait} roll, Difficulty ${request.difficulty}. Modifier ${request.modifier>=0?'+':''}${request.modifier}${request.experience?`, Experience +${request.experience}`:''}.${contextual}${paid}${helpText}${help.length&&request.disadvantage>request.advantage?' '+helpDisadvantageNotice:''}\nStakes: ${request.stakes}\nAwaiting your choice to roll; nothing has been resolved.`;
  const options=commandOptions&&!withoutOptions&&!legacy&&!previous&&request.adjudicationRef?.startsWith('owner-action-plan:')?'\nRequest: '+request.id+(!request.experience?'\nOptional: /vc-roll experience (request, name, reason; costs 1 Hope if approved).':''):'';
  const offered=!legacy&&!previous&&!withoutOptions&&!commandOptions&&offer?'\nOptional: '+offer.name+' (+'+offer.amount+', '+experienceOfferLabel(offer)+'). Select its button if you want to use it.':'';
  const text=legacy?content:previous?content+'\nUse /vc-roll resolve with request: '+request.id:content+'\nSelect the Roll button when ready.'+options+offered;
  if(text.length>1900&&options)return ownerRollNoticeContent(request,{legacy,previous,withoutOptions:true});if(text.length>1900)throw new Error('Native roll stakes need a shorter reviewed notice');return text;
}

/** Single-attempt Discord delivery for already approved source-qualified requests.
 * This does not adjudicate, roll, spend, create Fear opportunities or commit effects.
 */
export function createDiscordRollNotices({client,sceneStore,sourceAuthority,rollStore,preparation,readGmRoleId=()=>null,readOffer=()=>null}){
  if(typeof client?.guilds?.fetch!=='function'||typeof client.user?.id!=='string'||typeof sceneStore?.readers?.readChannel!=='function'||typeof sceneStore?.commitSnapshot!=='function'||['revalidate','eventForReference'].some(k=>typeof sourceAuthority?.[k]!=='function')||['claimNotice','readNoticePublication','recordNoticeResponse','markNoticeUncertain','acknowledgeDelivery','readRequest','readResultForRequest'].some(k=>typeof rollStore?.[k]!=='function')||typeof preparation?.inspectRequest!=='function')throw new TypeError('Native qualified roll publication dependencies required');
  const audiences=createDiscordAudienceReader({client}),intake=createDiscordIntake({sceneStore,messageReader:createDiscordMessageReader({client})});
  function inspect(source,ref,allowRolled=false){
    if(!sourceAuthority.revalidate(source))throw new Error('Current native roll source required');
    const r=preparation.inspectRequest(source,ref);rollStore.validateCurrentRequest?.(source.campaign,ref);
    if(!allowRolled&&rollStore.readResultForRequest(source.campaign,ref))throw new Error('Current unrolled owner request required');
    const event=sourceAuthority.eventForReference(source.id),message=sceneStore.readers.readMessage(source.campaign,event.messageId),channel=message&&sceneStore.readers.readChannel(source.campaign,message.channelId);
    if(event.userId!==source.principal||event.actorId!==r.actorId||!message||!['discord_message',undefined].includes(message.origin)||channel?.campaignId!==source.campaign||channel.sceneId!==source.scene||channel.permissionsVerified!==true||!equal([...channel.recipientIds].sort(),[...source.recipients].sort()))throw new Error('Original authored roll audience required');
    const route={guildId:source.campaign,channelId:channel.id,sceneId:source.scene,mode:channel.kind,ownerUserId:channel.ownerUserId??null,gmRoleId:readGmRoleId(source.campaign),participantIds:channel.kind==='party'?[...channel.recipientIds]:[]};
    const saved=rollStore.readNoticePublication(source.campaign,ref),offer=readOffer(r),modern=ownerRollNoticeContent(r,{offer});
    const prior=[ownerRollNoticeContent(r,{commandOptions:true}),ownerRollNoticeContent(r,{withoutOptions:true}),ownerRollNoticeContent(r,{legacy:true}),ownerRollNoticeContent(r,{previous:true})].find(text=>saved?.payloadHash===hash(text));
    const content=saved?.payloadHash===hash(modern)?modern:prior??modern;
    return {request:normalize(r),event,route,content,offer:content===modern?offer:null};
  }
  async function refresh(source,ref,signal,allowRolled=false){
    const before=inspect(source,ref,allowRolled);
    await intake.ingest({...before.route,messageId:before.event.messageId,userId:before.event.userId,actorId:before.event.actorId},{signal});signal?.throwIfAborted();return inspect(source,ref,allowRolled);
  }
  async function live(source,state,signal){
    const audience=await audiences.read(state.route,{signal});
    if(!equal([...audience.channelRecord.recipientIds].sort(),[...source.recipients].sort()))throw new Error('Live roll audience changed');return audience;
  }
  async function channelFor(state){const guild=await client.guilds.fetch({guild:state.route.guildId,force:true}),channel=await guild.channels.fetch(state.route.channelId,{force:true});if(guild.id!==state.route.guildId||channel?.guildId!==state.route.guildId||channel.id!==state.route.channelId||typeof channel.send!=='function'||typeof channel.messages?.fetch!=='function')throw new Error('Native roll notice channel unavailable');return channel;}
  function confirmMessage(message,state,response){if(message?.id!==response.messageId||message.guildId!==state.route.guildId||message.channelId!==state.route.channelId||message.author?.id!==client.user.id||message.author.bot!==true||message.webhookId||message.system||message.content!==state.content||([ownerRollNoticeContent(state.request,{offer:state.offer}),ownerRollNoticeContent(state.request,{commandOptions:true}),ownerRollNoticeContent(state.request,{withoutOptions:true})].includes(state.content)&&!hasOwnerRollControl(message,state.request,state.offer)))throw new Error('Exact native roll notice readback required');}
  function acknowledge(source,ref,state,publication,current){
    return rollStore.acknowledgeDelivery(source.campaign,ref,{messageId:publication.response.messageId,recipientIds:publication.recipientIds,publicationRef:publication.id,termHash:state.request.termProof.hash,odds:odds(state.request)},{check:current});
  }
  async function publish(source,ref,{signal}={}){
    signal?.throwIfAborted();const c=source.campaign;if(rollStore.readNoticePublication(c,ref))throw new Error('Native roll notice already attempted; reconcile without resending');
    const state=await refresh(source,ref,signal),fingerprint=hash(state),current=()=>{signal?.throwIfAborted();if(hash(inspect(source,ref))!==fingerprint)throw new Error('Native roll publication source changed');};current();
    if(rollStore.readRequest(c,ref).status!=='awaiting_notice')throw new Error('Unpublished native roll notice required');
    const before=await live(source,state,signal);current();
    const publication=rollStore.claimNotice(c,ref,{channelId:state.route.channelId,recipientIds:source.recipients,payloadHash:hash(state.content),audienceFingerprint:before.fingerprint},{check:current});
    try{
      const channel=await channelFor(state),ready=await live(source,state,signal);current();if(ready.fingerprint!==before.fingerprint)throw new Error('Native roll audience changed before send');
      const sent=await channel.send({content:state.content,components:ownerRollComponents(state.request,state.offer),allowedMentions:{parse:[]},nonce:hash(publication.id).slice(0,24),enforceNonce:true});
      // Transport bookkeeping retains the response even if scope changed during send.
      const response={attemptId:publication.id,campaignId:c,requestRef:ref,channelId:state.route.channelId,messageId:sent?.id};
      rollStore.recordNoticeResponse(c,ref,publication.id,response,{check(){if(rollStore.readNoticePublication(c,ref)?.id!==publication.id)throw new Error('Native roll attempt changed');}});
      const message=await channel.messages.fetch({message:response.messageId,force:true}),after=await live(source,state,signal);await refresh(source,ref,signal);current();
      if(after.fingerprint!==before.fingerprint)throw new Error('Native roll audience changed after send');confirmMessage(message,state,response);
      return acknowledge(source,ref,state,rollStore.readNoticePublication(c,ref),current);
    }catch(error){try{rollStore.markNoticeUncertain(c,ref,publication.id,{check(){}});}catch{}throw error;}
  }
  async function reconcile(source,ref,{signal}={}){
    signal?.throwIfAborted();const state=await refresh(source,ref,signal),fingerprint=hash(state),p=rollStore.readNoticePublication(source.campaign,ref);
    if(!p?.response||p.channelId!==state.route.channelId||p.payloadHash!==hash(state.content)||!equal(p.recipientIds,[...source.recipients].sort()))throw new Error('Saved native roll send response required; no resend permitted');
    const current=()=>{signal?.throwIfAborted();if(hash(inspect(source,ref))!==fingerprint||hash(rollStore.readNoticePublication(source.campaign,ref)?.response)!==hash(p.response))throw new Error('Native roll reconciliation source changed');};current();
    const before=await live(source,state,signal),channel=await channelFor(state),message=await channel.messages.fetch({message:p.response.messageId,force:true}),after=await live(source,state,signal);await refresh(source,ref,signal);current();
    if(before.fingerprint!==p.audienceFingerprint||after.fingerprint!==p.audienceFingerprint)throw new Error('Native roll reconciliation audience changed');confirmMessage(message,state,p.response);
    return acknowledge(source,ref,state,p,current);
  }
  async function review(source,ref,roll,{signal,event=null,check=()=>{},kind,trigger,cost}={}){
    const c=source.campaign,state=await refresh(source,ref,signal,true),fingerprint=hash(state);
    const original=rollStore.readOriginalRoll(c,ref),firstPublication=rollStore.readNoticePublication(c,ref);
    if(!source.recipients.includes(source.principal)||state.route.mode==='private'&&source.recipients.length!==1||
      original?.id!==roll.id||roll.success!==['damage_type','recovery_resource','success_cost'].includes(kind)||firstPublication?.status!=='delivered'||kind!==undefined&&!['damage_type','recovery_resource','success_cost'].includes(kind)||kind==='success_cost'&&(!cost||!['hope','stress','gold','none','multiple'].includes(cost.resource)||typeof cost.feature!=='string'||(cost.resource==='multiple'?(!Array.isArray(cost.payments)||cost.payments.length!==2||!Array.isArray(cost.availableDecisions)):(!Number.isSafeInteger(cost.amount)||(cost.resource==='none'?cost.amount!==0:cost.amount<1)||typeof cost.benefit!=='string')))||kind==='recovery_resource'&&(trigger?.status!=='recorded'||trigger.face!==trigger.rule.face||trigger.originalRollId!==roll.id))throw Error('Current private roll review required');
    const current=()=>{
      signal?.throwIfAborted();check();
      if(hash(inspect(source,ref,true))!==fingerprint||hash(rollStore.readOriginalRoll(c,ref))!==hash(original))throw Error('Native roll review source changed');
    };
    // SRD pp. 56,59,62,64; Veiled City Otherworldly: post-hit owner damage type.
    const payload={content:kind==='success_cost'?((cost.fixedRecovery?'Recovery d'+cost.fixedRecovery.rule.sides+': '+cost.fixedRecovery.face+'. '+(cost.fixedRecovery.face===cost.fixedRecovery.rule.face?'Clear up to '+cost.fixedRecovery.rule.amount+' Stress. ':'No conditional recovery. '):'')+(cost.payments?('The attack succeeded. Choose independent optional effects before damage: '+cost.payments.map(v=>v.feature+' ('+v.amount+' '+(v.resource==='hope'?'Hope':'Stress')+'): '+v.benefit+(cost.availableDecisions.includes(v.decision??v.resource+'_only')?'':' (unavailable)')).join('; ')+'.'):cost.targetMissed?'The attack hit another target, but '+cost.target.label+' was missed. Continue without '+cost.feature+'.':cost.unavailable?'The attack succeeded, but '+cost.feature+' is not affordable after the recorded roll. Continue without the feature.':'The attack succeeded. Use '+cost.feature+(cost.resource==='none'?' (no resource cost)':' for '+cost.amount+' '+(cost.resource==='gold'?'handful of gold':cost.resource==='hope'?'Hope':'Stress'))+' to '+cost.benefit+' before damage is rolled, or continue without it?')):kind==='recovery_resource'?`The attack succeeded. Recovery d${trigger.rule.sides}: ${trigger.face}. Choose to clear 1 HP or 1 Stress.`:kind==='damage_type'?`The attack succeeded. Hope ${roll.hope}, Fear ${roll.fear}, total ${roll.total} vs Difficulty ${roll.difficulty}. Choose physical or magic damage before damage is rolled.`:`The attack missed. Hope ${roll.hope}, Fear ${roll.fear}, total ${roll.total} vs Difficulty ${roll.difficulty}. Keep this result or reroll with disadvantage.`,
      components:ownerRollReviewComponents(ref,kind,{unavailable:cost?.unavailable===true,alternatives:cost?.payments?[...cost.payments.filter(v=>cost.availableDecisions.includes(v.decision??v.resource+'_only')).map(v=>({decision:v.decision??v.resource+'_only',benefit:v.feature+' only'})),...(cost.availableDecisions.includes('both')?[{decision:'both',benefit:'Use both features'}]:[])]:cost?.alternatives??null})};
    const payloadHash=hash(deathPromptPayload(payload)),before=await live(source,state,signal),channel=await channelFor(state);
    current();
    if(before.fingerprint!==firstPublication.audienceFingerprint)throw Error('Native roll review audience changed');
    let row=rollStore.readReviewNotice(c,ref,kind??null);
    if(!row&&!event){
      row=rollStore.claimReviewNotice(c,ref,{audienceFingerprint:before.fingerprint,payloadHash,reviewKind:kind},{check:current});
      const ready=await live(source,state,signal);current();
      if(ready.fingerprint!==before.fingerprint)throw Error('Native roll review audience changed before send');
      const sent=await channel.send({...payload,allowedMentions:{parse:[]},nonce:hash(row.id).slice(0,24),enforceNonce:true});
      row=rollStore.recordReviewResponse(c,ref,row.id,sent?.id,{check:()=>{}});
    }
    if(!row?.messageId||row.channelId!==state.route.channelId||row.payloadHash!==payloadHash||
       row.audienceFingerprint!==before.fingerprint||row.originalRollId!==roll.id||row.reviewKind!==kind)throw Error('Exact native roll review response required');
    const verify=message=>{
      if(!matchesDeliveredBotMessage(message,state.route,row.messageId,client.user.id)||hash(deathPromptPayload(message))!==row.payloadHash)
        throw Error('Exact delivered owner roll review required');
    };
    const message=await channel.messages.fetch({message:row.messageId,force:true});
    verify(message);
    if(event){
      verify(event.message);
      const revision=message.editedTimestamp??message.createdTimestamp;
      if(!Number.isSafeInteger(revision)||!Number.isSafeInteger(message.createdTimestamp)||revision<message.createdTimestamp||
        !Number.isSafeInteger(event.createdTimestamp)||event.createdTimestamp<revision)throw Error('Owner roll review choice must follow the delivered controls');
    }
    const after=await live(source,state,signal);await refresh(source,ref,signal,true);current();
    if(after.fingerprint!==before.fingerprint||hash(rollStore.readReviewNotice(c,ref,kind??null))!==hash(row))throw Error('Native roll review delivery changed');
    return row;
  }
  return Object.freeze({publish,reconcile,review});
}
