import {createHash} from 'node:crypto';
import {escapeMarkdown,MessageFlags} from 'discord.js';
import {rollInteractionRoute} from './discord-roll-control.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;

/** The existing exclusive router owns SDK observation. This adapter only
 * acknowledges and projects committed owner-safe receipts; no independent dice. */
export function createDiscordRollCommands({client,sceneStore,rollStore,controller,interactionReceipts,wasObserved,sceneQueue,narration=null,gmConsequences=null,defense=null,onError=()=>{}}){
 if(typeof wasObserved!=='function'||typeof sceneStore?.readers?.readChannel!=='function'||typeof rollStore?.readRequest!=='function'||typeof controller?.resolve!=='function'||typeof sceneQueue?.enqueue!=='function'||['claim','read','acknowledge','complete','hold','claimReply','finishReply'].some(k=>typeof interactionReceipts?.[k]!=='function'))throw new TypeError('Complete native roll command dependencies required');
 let closed=false;
 function claimsRoute(e){try{return !!rollInteractionRoute(e);}catch{return false;}}
 function scope(e){
  if(closed||!wasObserved(e)||e.client!==client||e.user?.bot!==false||!claimsRoute(e)||![e.id,e.guildId,e.channelId,e.user.id].every(id))throw new Error('Observed native roll command required');
  const route=rollInteractionRoute(e),q=route.ref;
  if(!id(q))throw new Error('Native request reference required');
  const r=rollStore.readRequest(e.guildId,q),ch=sceneStore.readers.readChannel(e.guildId,e.channelId),actor=r&&sceneStore.readers.readActor(e.guildId,r.actorId);
  if(!r||r.ownerUserId!==e.user.id||r.campaignId!==e.guildId||actor?.kind!=='pc'||actor.status!=='active'||actor.sceneId!==r.sceneId||actor.ownerUserId!==e.user.id||actor.controllerUserId!==e.user.id||actor.controlRole!=='owner'||actor.controlRevision!==r.controlRevision||ch?.kind!=='private'||ch.permissionsVerified!==true||ch.sceneId!==r.sceneId||ch.ownerUserId!==e.user.id||ch.recipientIds.length!==1||ch.recipientIds[0]!==e.user.id||!ch.writerIds.includes(e.user.id))throw new Error('Current private native roll owner required');
  const messageId=route.review?rollStore.readReviewNotice?.(e.guildId,q)?.messageId:
   route.followup?controller.readFollowupExperienceDelivery?.(e.guildId,q)?.messageId:rollStore.readNoticePublication(e.guildId,q)?.response?.messageId;
  if(route.button&&(!messageId||messageId!==e.message?.id))throw new Error('Exact native roll notice button required');
  return {id:e.id,kind:'discord_command',campaignId:r.campaignId,sceneId:r.sceneId,actorId:r.actorId,principal:r.ownerUserId,channelId:ch.id,requestRef:q,commandHash:hash(route.button?['button',route.identity[2],q,e.createdTimestamp,...(route.followup||route.review?[e.message.id]:[]),...(route.review?[route.review]:[])]:[e.commandName,route.identity[2],q,e.createdTimestamp,...(route.experience?[route.experience.name,route.experience.reason]:[])])};
 }
 function report(error,event,stage){try{onError(error,{interactionId:event.id,stage:'native_roll_'+stage});}catch{}}
 // Recover the original transport identity, not the new reconciliation command.
 async function recover(b,current,signal){
  const row=interactionReceipts.read(b.id);
  if(!row||row.ack!=='deferred'||!['held','pending','committed'].includes(row.processing)||hash(row.binding)!==hash(b))return null;
  current();
  let proof=controller.recoverCommitted(b);
  if(!proof&&typeof controller.resumeRecorded==='function'&&rollStore.readResultForRequest(b.campaignId,b.requestRef)?.interactionId===b.id){
   const resumed=await controller.resumeRecorded(b,{signal});current();
   if(resumed?.status==='awaiting_owner_roll_review')return {reviewPending:true};
   proof=controller.recoverCommitted(b);
  }
  if(!proof)return null;
  const {result,...receiptProof}=proof;
  if(row.processing!=='committed'){
   interactionReceipts.reconcile(b.id,{check:current,readEvidence:()=>{const next=controller.recoverCommitted(b);if(!next)throw new Error('Native recovery evidence unavailable');const {result:ignored,...evidence}=next;return evidence;}});
  }else if(row.receipt?.id!==receiptProof.receipt.id||row.receipt?.hash!==receiptProof.receipt.hash)throw new Error('Committed native roll receipt conflict');
  let gmConsequence=gmConsequences?await gmConsequences.settle(b.campaignId,b.requestRef,b.id,result,{signal,recoverOnly:true}):null;
  const narrative=narration?await narration.narrate(b.campaignId,b.requestRef,b.id,{signal,recoverOnly:true}):null;
  // Fiction-only completion commits after confirmed publication. Read the
  // newly committed receipt without reopening the already claimed GM move.
  if(!gmConsequence&&gmConsequences&&['published','fiction_reconciled'].includes(narrative?.status))gmConsequence=await gmConsequences.settle(b.campaignId,b.requestRef,b.id,result,{signal,recoverOnly:true});
  return {result,gmConsequence,narrative};
 }
 function originalBinding(b){
  const dice=rollStore.readResultForRequest(b.campaignId,b.requestRef),old=dice&&interactionReceipts.read(dice.interactionId)?.binding;
  if(!old||old.kind!=='discord_command'||['campaignId','sceneId','actorId','principal','channelId','requestRef'].some(k=>old[k]!==b[k]))return null;
  return old;
 }
 async function handle(event,{signal}={}){
  if(!claimsRoute(event))return false;
  const binding=scope(event),signature=hash(binding),current=()=>{signal?.throwIfAborted();if(hash(scope(event))!==signature)throw new Error('Owner roll command scope changed');};
  const route=rollInteractionRoute(event),operation=route.identity[2],reconciliation=operation!=='resolve'&&!route.review;
  const claim=interactionReceipts.claim(binding,{check:current});
  if(!claim.created){
   if(!reconciliation&&narration&&typeof controller.recoverCommitted==='function')try{
    await sceneQueue.enqueue(JSON.stringify([binding.campaignId,binding.sceneId]),async()=>{current();const original=route.review?originalBinding(binding):binding;return original&&recover(original,current,signal);});
   }catch(error){report(error,event,'consequence_recovery');}
   else if(!reconciliation&&narration&&claim.row.processing==='committed')try{
    await sceneQueue.enqueue(JSON.stringify([binding.campaignId,binding.sceneId]),async()=>{current();return narration.narrate(binding.campaignId,binding.requestRef,event.id,{signal,recoverOnly:true});});
   }catch(error){report(error,event,'consequence_recovery');}
   return {handled:true,status:'already_claimed'};
  }
  let stage='defer';
  async function reply(content){
   interactionReceipts.claimReply(event.id,{check:()=>{}});
   try{await event.editReply({content,allowedMentions:{parse:[]}});interactionReceipts.finishReply(event.id,'delivered',{check:()=>{}});}
   catch(error){interactionReceipts.finishReply(event.id,'uncertain',{check:()=>{}});report(error,event,'reply');}
  }
  try{
   if(event.deferred||event.replied||typeof event.deferReply!=='function'||typeof event.editReply!=='function')throw new Error('Unclaimed private roll acknowledgement required');
   await event.deferReply({flags:MessageFlags.Ephemeral});interactionReceipts.acknowledge(event.id,'deferred',{check:()=>{}});
   stage='effects';
   return await sceneQueue.enqueue(JSON.stringify([binding.campaignId,binding.sceneId]),async()=>{current();
   if(operation==='withdraw'){
    if(typeof controller.withdraw!=='function')throw new Error('Native roll withdrawal unavailable');
    const result=await controller.withdraw(binding,{signal});current();
    stage='receipt';interactionReceipts.complete(event.id,{id:result.id,hash:hash(result)},{check:current});
    await reply('Your unrolled action is withdrawn. Any committed Fear, damage and other consequences remain. Declare a fresh action if you wish.');return {handled:true,status:'committed'};
   }
   if(operation==='defense-reconcile'){
    if(typeof defense?.recoverProgress!=='function')throw new Error('Native incoming recovery unavailable');
    const result=await defense.recoverProgress(binding,{signal});current();
    stage='receipt';interactionReceipts.complete(event.id,{id:'native-defense-reconcile:'+event.id,hash:hash(result)},{check:current});
    await reply(result.content);return {handled:true,status:'committed'};
   }
   if(typeof controller.renewStale==='function'&&(operation==='resolve'||operation==='reconcile'||operation==='experience')){
    const renewed=await controller.renewStale(binding,{signal,event,recoveryOnly:operation==='reconcile'});current();
    if(renewed){
     stage='receipt';interactionReceipts.complete(event.id,{id:renewed.receiptRef,hash:hash(renewed)},{check:current});
     await reply(renewed.content);return {handled:true,status:'committed'};
    }
   }
   if(operation==='experience')throw Error('Current qualified generic Experience request required');
   if(reconciliation){
    if(typeof controller.refreshRecovery!=='function'||typeof controller.recoverCommitted!=='function')throw new Error('Native roll recovery unavailable');
    await controller.refreshRecovery(binding,{signal});current();
    const original=originalBinding(binding),recovered=original?await recover(original,current,signal):null;await controller.refreshRecovery(binding,{signal});
    current();
    const result=recovered?.result,r=result?.roll,gm=recovered?.gmConsequence;
    const receipt={id:'native-roll-reconcile:'+event.id,hash:hash(recovered??{status:'no_recorded_outcome'})};
    stage='receipt';interactionReceipts.complete(event.id,receipt,{check:current});
    await reply(r?'Saved roll: Hope die '+r.hope+' | Fear die '+r.fear+'\nTotal '+r.total+' vs Difficulty '+r.difficulty+' — '+(r.duality==='Critical'?'Critical success':(r.success?'Success':'Failure')+' with '+r.duality)+'.\nNo dice were redrawn. '+(result.status==='resolved'||gm?.allActionConsequencesCommitted?'Native action resolved.':'Intrinsic effects settled; GM consequences may remain open.')+(gm?.deathRequestRef?'\nDeath move pending. Use /vc-player death-review request:'+gm.deathRequestRef+'.':''):recovered?.reviewPending?'Choose whether to keep the missed roll or reroll using the private controls.':'No recoverable recorded roll. No dice or effects were generated.');
    return {handled:true,status:'committed'};
   }
   const outcomeBinding=route.review?originalBinding(binding):binding;
   if(!outcomeBinding)throw Error('Exact original roll interaction required');
   const result=route.review?await controller.resolveReview(event,binding,{signal,decision:route.review,check(){
    current();const observed=interactionReceipts.read(binding.id);
    if(observed?.ack!=='deferred'||observed.bindingHash!==signature||observed.processing!=='pending')throw Error('Exact acknowledged roll review choice required');
   }}):await controller.resolve(event,{signal});
   if(result?.status==='awaiting_owner_roll_review'&&result.requestRef===binding.requestRef&&!route.review){
    interactionReceipts.hold(event.id,'decision',{check:current});
    await reply('Your attack missed. Choose whether to keep that result or reroll using the private controls.');
    return {handled:true,status:'awaiting_owner_roll_review'};
   }
   stage='receipt';
   if(result.requestRef!==binding.requestRef||!id(result.rollRef)||!id(result.consequenceRef)||!['resolved','awaiting_consequence'].includes(result.status))throw new Error('Exact native roll outcome required');
   interactionReceipts.complete(event.id,{id:result.consequenceRef,hash:hash(result)},{check:()=>{}});
   if(route.review){
    const proof=controller.recoverCommitted(outcomeBinding);
    if(!proof||proof.receipt.id!==result.consequenceRef||proof.receipt.hash!==hash(result))throw Error('Exact committed reviewed roll required');
    interactionReceipts.reconcile(outcomeBinding.id,{check:current,readEvidence:()=>{const {result:ignored,...evidence}=controller.recoverCommitted(outcomeBinding);return evidence;}});
   }
   current();
   let gmConsequence=null,gmFailed=false;
   if(gmConsequences)try{gmConsequence=await gmConsequences.settle(binding.campaignId,binding.requestRef,outcomeBinding.id,result,{signal});}catch(error){gmFailed=true;report(error,event,'gm_consequence');}
   current();
   const r=result.roll,changes=[result.resources.hopeGain?'Hope +'+result.resources.hopeGain:null,result.resources.fearGain?'Fear +'+result.resources.fearGain:null,result.resources.stressCleared?'Stress cleared '+result.resources.stressCleared:null,gmConsequence?.stressMarked?'Stress marked '+gmConsequence.stressMarked:null,gmConsequence?.hpMarked?'HP marked '+gmConsequence.hpMarked+' (Stress overflow)':null,gmConsequence?.stressVulnerable?'Vulnerable while Stress is full':null].filter(Boolean);
   // Name what the successful action achieved, so it is reported even when a group reaction owns the narration.
   let effect=null;try{effect=narration?.committedOwnerActionEffect?.(binding.campaignId,binding.requestRef)??null;}catch(error){report(error,event,'committed_effect');}
   if(effect?.attack)changes.unshift('Hit: '+effect.attack.damage+' '+effect.attack.damageType+' damage, target marks '+effect.attack.hpMarked+' HP'+(effect.attack.defeated?' and is defeated':''));
   if(effect?.attacks)changes.unshift(...effect.attacks.map(target=>escapeMarkdown(target.label.replace(/\s+/g,' ').slice(0,100))+
    (target.hit?': '+target.damage+' '+target.damageType+' damage, '+target.hpMarked+' HP marked'+(target.defeated?' and defeated':''):': missed')));
   if(effect?.minionOverflow)changes.push(...effect.minionOverflow.map(target=>escapeMarkdown(target.label.replace(/\s+/g,' ').slice(0,100))+': defeated by the same attack'));
   if(effect?.movement){
    if(effect.movementTiming==='after')changes.push('Then moved '+effect.movement);
    else changes.unshift('Moved '+effect.movement);
   }else if(effect?.cleared)changes.unshift(effect.condition+' cleared');
   if(effect?.weaponThrown)changes.push(effect.weaponRetention==='returned'?'Thrown weapon returned':
    effect.weaponRetention==='stockpiled'?'Stockpiled weapon remains ready':'Thrown weapon unequipped');
   await reply('Hope die '+r.hope+' | Fear die '+r.fear+'\nTotal '+r.total+' vs Difficulty '+r.difficulty+' — '+(r.duality==='Critical'?'Critical success':(r.success?'Success':'Failure')+' with '+r.duality)+'.'+(changes.length?'\n'+changes.join(' · '):'')+'\n'+(result.status==='resolved'||gmConsequence?.allActionConsequencesCommitted?'Native action resolved.':'Intrinsic effects settled; GM consequences remain open.')+(gmConsequence?.deathRequestRef?'\nDeath move pending. Use /vc-player death-review request:'+gmConsequence.deathRequestRef+'.':''));
   // Mechanical reply is already durable. A prose failure must not relabel
   // a committed roll as failed or encourage another dice attempt.
   if(narration&&!gmFailed)try{await narration.narrate(binding.campaignId,binding.requestRef,outcomeBinding.id,{signal});}catch(error){report(error,event,'consequence_narration');}
   return {handled:true,status:'committed'};
   });
  }catch(error){
   report(error,event,stage);
   try{
    const row=interactionReceipts.read(event.id);
    if(row.ack==='claimed')interactionReceipts.acknowledge(event.id,'uncertain',{check:()=>{}});
    const held=interactionReceipts.hold(event.id,stage,{check:()=>{}});
    if(!closed&&!signal?.aborted&&held.ack==='deferred'&&held.reply==='not_started')await reply('This roll is held or needs reconciliation. Any confirmed dice and effects remain recorded; nothing was retried. Use /vc-roll '+(rollStore.readFearHold?.(binding.campaignId,binding.requestRef)?.status==='held'?'defense-reconcile':'reconcile')+' request:'+binding.requestRef+'. If no owner dice were claimed and any incoming attack is complete, /vc-roll withdraw request:'+binding.requestRef+' can retire the obsolete action.');
   }catch(replyError){report(replyError,event,'reply');}
   return {handled:true,status:'native_review_required'};
  }
 }
 return Object.freeze({claimsRoute,handle,close(){closed=true;}});
}
