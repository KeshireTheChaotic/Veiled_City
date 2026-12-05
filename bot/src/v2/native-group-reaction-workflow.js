// Rule reference (native audit):
// SRD 2.0 p. 48: reaction rolls
// pp. 50-52: Stress, range, conditions
// p. 94: adversary features. Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: All Lanes Stop, Flashbang, Command the Blood, Null Foam
// errata (native-house-errata.json) HR06 v1, HR07 v1, HR17 v2 (interpretation, not blanket support).
import {rollInteractionRoute} from './discord-roll-control.js';
import {postAttackMovementText} from './rules/post-hit-reaction.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createHash} from 'node:crypto';
import {MessageFlags} from 'discord.js';
import {createDiscordGroupReactionAnnouncements} from './discord-group-reaction-announcements.js';
import {createDiscordGroupReactionRolls} from './discord-group-reaction-rolls.js';
import {createDiscordGroupReactionOutcomes} from './discord-group-reaction-outcomes.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const child=(q,a)=>'group-reaction-roll:'+hash([q,a]);
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const parse=e=>/^vk2react:(group-reaction-roll:[a-f0-9]{64})$/.exec(e.customId??'')?.[1]??/^vk2rc:[vs]:(group-reaction-roll:[a-f0-9]{64})$/.exec(e.customId??'')?.[1];
/** Native orchestration of an already selected and bound GM reaction.
 * The caller of continueGroup is already inside the shared scene queue.
 * The SDK route below acquires that queue; no second listener is installed. */
export function createNativeGroupReactionWorkflow({client,sceneStore,actionStore,authorities,readGmRoleId,clock=()=>Date.now(),rng,wasObserved,sceneQueue,interactionReceipts,onError=()=>{},presentDeath=null,narrateReaction=null,onPostHitComplete=null}){
 if(typeof sceneQueue?.enqueue!=='function'||typeof wasObserved!=='function'||typeof interactionReceipts?.claim!=='function')throw new TypeError('Native reaction workflow dependencies required');
 const common={client,sceneStore,actionStore,readGmRoleId,clock,wasObserved},announcements=createDiscordGroupReactionAnnouncements(common),rolls=createDiscordGroupReactionRolls(common),outcomes=createDiscordGroupReactionOutcomes(common);
 const audiences=createDiscordAudienceReader({client});
 let closed=false;
 const options=signal=>({...authorities,check(){signal?.throwIfAborted();if(closed)throw new Error('Native reaction workflow closed');authorities.check();},...(rng?{rng}:{})});
 // Resume only exact existing activation/terms/dice. Never select a move here.
 async function continueGroup(c,q,{signal,recoverRef=null,freshRef=null}={}){
  const o=options(signal);o.check();
  const narrate=async(ref,fresh)=>{if(narrateReaction)try{await narrateReaction(c,ref,{signal,fresh});}catch(error){try{onError(error,{stage:'native_group_reaction_narration',campaignId:c});}catch{}}};
  const follow=async terminal=>{
   if(!terminal?.postHit||!onPostHitComplete)return null;
   const trigger=actionStore.readActiveGroupReactionTrigger(c,q);
   if(!trigger?.postHit||trigger.request.requestRef!==q||trigger.request.attackRef!==terminal.parentBefore?.reservation?.incoming?.terms?.requestRef)throw Error('Exact post-hit continuation parent required');
   return onPostHitComplete(c,trigger.request.attackRef,{signal});
  };
  const terminal=actionStore.readGroupReactionCompletion(c,q);if(terminal){const postHitFollow=await follow(terminal);if(recoverRef&&terminal.children.some(v=>v.ref===recoverRef))await narrate(recoverRef,false);return {allActionConsequencesCommitted:true,...(postHitFollow?{postHitFollow}:{})};}
  const trigger=actionStore.readActiveGroupReactionTrigger(c,q),plan=trigger&&actionStore.readGroupReactionPlan(c,trigger.request.planRef);
  if(!trigger||!plan||trigger.planHash!==hash(plan))throw new Error('Exact bound native group reaction required');
  await announcements.activate({campaignId:c,requestRef:q,triggerRef:trigger.id},o,{signal});
  let held=false;const narration=[];
  for(const target of plan.frame.targets){
   try{
   o.check();const ref=actionStore.readCurrentGroupReactionRollRef(c,child(q,target.actorId)),prior=actionStore.readGroupReactionRollRequest(c,ref),result=actionStore.readGroupReactionRollResult(c,ref);
   if(result){
    const effectBefore=actionStore.readGroupReactionEffect(c,ref),stage=effectBefore?'outcome':'choice';
    let delivered;try{delivered=actionStore.inspectGroupReactionOwnerPublication(c,ref,stage,o).row;}catch{ /* advance validates the actual stage */ }
    // Only a newly observed response can start new prose; recovery may replay an existing draft, not start an old scene moment.
    const fresh=!delivered&&freshRef===ref;
    if(delivered?.status!=='delivered')delivered=await outcomes.advance(c,ref,o,{signal});
    if(delivered.status!=='delivered')throw new Error('Reaction outcome delivery remains pending');
    const effect=actionStore.readGroupReactionEffect(c,ref);
    // A lethal reaction is narrated before the death controls; others after settlement.
    if(effect?.deathRequestRef&&(fresh||recoverRef===ref))await narrate(ref,fresh);
    else if(effect&&(fresh||recoverRef===ref))narration.push({ref,fresh});
    if(effect?.deathRequestRef&&presentDeath&&actionStore.readIncomingDeathOutcome(c,effect.id)?.status!=='resolved'){const next=await presentDeath(c,effect.id,{check:o.check,signal});if(next.status==='native_review_required')held=true;}
   }else{
    const r=prior??actionStore.prepareGroupReactionRollRequest({campaignId:c,requestRef:q,actorId:target.actorId},o),p=actionStore.readGroupReactionRollPublication(c,r.id);
    if(!p)await rolls.publish(c,r.id,o,{signal});
    else if(p.status!=='delivered')await rolls.reconcile(c,r.id,o,{signal});
   }
   }catch(error){o.check();held=true;try{onError(error,{stage:'native_group_reaction_owner_progression',campaignId:c,sceneId:plan.sceneId});}catch{}}
  }
  const result=held?null:actionStore.completeGroupReaction({campaignId:c,requestRef:q},o);
  const postHitFollow=await follow(result);
  for(const item of narration)await narrate(item.ref,item.fresh);
  return {allActionConsequencesCommitted:result?.allActionConsequencesCommitted===true,...(postHitFollow?{postHitFollow}:{})};
 }
 function recoveryRoute(e){
  try{const route=rollInteractionRoute(e);return !route?.button&&route?.identity[2]==='reconcile'&&/^group-reaction-roll:[a-f0-9]{64}$/.test(route.ref)?route:null;}catch{return null;}
 }
 function scope(e){
  const recovery=recoveryRoute(e),ref=recovery?.ref??parse(e);
  if(closed||!wasObserved(e)||e.client!==client||e.user?.bot!==false||!ref||!recovery&&e.isButton?.()!==true||![e.id,e.guildId,e.channelId,e.user.id,...(recovery?[]:[e.message?.id])].every(id)||!Number.isSafeInteger(e.createdTimestamp))throw new Error('Observed native reaction control required');
  const r=actionStore.readGroupReactionRollRequest(e.guildId,ref),ch=r&&sceneStore.ownerPrivateChannel(e.guildId,r.sceneId,e.user.id),a=r&&sceneStore.readers.readActor(e.guildId,r.actorId),scene=r&&sceneStore.readers.readScene(e.guildId,r.sceneId),session=scene&&sceneStore.readers.readSession(e.guildId,scene.sessionId);
  if(!r||r.ownerUserId!==e.user.id||r.channelId!==e.channelId||ch?.id!==e.channelId||a?.kind!=='pc'||a.controlRole!=='owner'||a.ownerUserId!==e.user.id||a.controllerUserId!==e.user.id||a.controlRevision!==r.controlRevision||a.sceneId!==r.sceneId||a.status!=='active'||scene?.status!=='active'||session?.status!=='active'||scene.participants?.filter(p=>p.actorId===a.id&&p.userId===e.user.id&&['present','late','guest'].includes(p.presence)).length!==1||!ch.writerIds.includes(e.user.id)||hash(ch.recipientIds)!==hash([e.user.id]))throw new Error('Current private reaction owner required');
  if(!recovery){
   const publication=e.customId.startsWith('vk2rc:')?actionStore.inspectGroupReactionOwnerPublication(e.guildId,ref,'choice',options()).row:actionStore.readGroupReactionRollPublication(e.guildId,ref);
   if(publication?.status!=='delivered'||publication.response?.messageId!==e.message.id)throw new Error('Exact delivered owner reaction control required');
  }
  return {id:e.id,kind:'discord_command',campaignId:r.campaignId,sceneId:r.sceneId,actorId:r.actorId,principal:r.ownerUserId,channelId:r.channelId,requestRef:ref,commandHash:hash(recovery?[...recovery.identity,e.createdTimestamp]:[e.customId,e.message.id,e.createdTimestamp])};
 }
 async function handle(e,{signal}={}){
  const b=scope(e),signature=hash(b),o=options(signal),current=()=>{o.check();if(hash(scope(e))!==signature)throw new Error('Reaction interaction scope changed');};
  const claimed=interactionReceipts.claim(b,{check:current});
  if(!claimed.created){
   // A duplicate observation may recover progression from a canonical result,
   // but cannot create a new draw or choice on an uncertain interaction.
   if(!recoveryRoute(e)&&claimed.row.ack==='deferred')await sceneQueue.enqueue(JSON.stringify([b.campaignId,b.sceneId]),async()=>{
    current();const r=actionStore.readGroupReactionRollRequest(b.campaignId,b.requestRef),result=actionStore.readGroupReactionRollResult(b.campaignId,b.requestRef),effect=actionStore.readGroupReactionEffect(b.campaignId,b.requestRef);
    const exact=e.customId.startsWith('vk2rc:')?effect?.choice&&authorities.sourceAuthority.eventForReference(effect.choice.sourceRef).messageId===e.id:result?.id==='owner-roll:'+e.id;
    if(exact)await continueGroup(b.campaignId,r.parentRef,{signal,recoverRef:b.requestRef});
   });
   return;
  }
  let stage='defer';
  const report=error=>{try{onError(error,{interactionId:e.id,stage:'native_group_reaction_'+stage});}catch{}};
  async function reply(content){
   interactionReceipts.claimReply(e.id,{check:()=>{}});
   try{await e.editReply({content,allowedMentions:{parse:[]}});interactionReceipts.finishReply(e.id,'delivered',{check:()=>{}});}
   catch(error){interactionReceipts.finishReply(e.id,'uncertain',{check:()=>{}});report(error);}
  }
  try{
   if(e.deferred||e.replied||typeof e.deferReply!=='function'||typeof e.editReply!=='function')throw new Error('Unclaimed private reaction acknowledgement required');
   await e.deferReply({flags:MessageFlags.Ephemeral});interactionReceipts.acknowledge(e.id,'deferred',{check:()=>{}});
   stage='effects';
   await sceneQueue.enqueue(JSON.stringify([b.campaignId,b.sceneId]),async()=>{
    current();const r=actionStore.readGroupReactionRollRequest(b.campaignId,b.requestRef);
    if(recoveryRoute(e)){
     const route={guildId:b.campaignId,sceneId:b.sceneId,channelId:b.channelId,mode:'private',ownerUserId:b.principal,gmRoleId:readGmRoleId(b.campaignId)},ch=sceneStore.ownerPrivateChannel(b.campaignId,b.sceneId,b.principal);
     const audience=await audiences.read(route,{signal}),{revision,...stored}=ch;
     const normalize=x=>JSON.stringify(Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,Array.isArray(v)?[...v].sort():v])));
     if(normalize(stored)!==normalize(audience.channelRecord))throw new Error('Native reaction recovery audience requires reconciliation');
     current();const progress=await continueGroup(b.campaignId,r.parentRef,{signal,recoverRef:b.requestRef});current();
     const result=actionStore.readGroupReactionRollResult(b.campaignId,b.requestRef),effect=actionStore.readGroupReactionEffect(b.campaignId,b.requestRef);
     stage='receipt';interactionReceipts.complete(e.id,{id:'native-reaction-reconcile:'+e.id,hash:hash([result,effect])},{check:()=>{}});
     await reply((result?'Your recorded reaction was checked. No dice were redrawn. Check your private channel for available outcomes or choices.':'No recorded reaction result. No dice were drawn. Any existing terms remain authoritative.')+postAttackMovementText(progress.postHitFollow));return;
    }
    const receipt=e.customId.startsWith('vk2rc:')?await outcomes.resolve(e,o,{signal}):await rolls.resolve(e,o,{signal});
    stage='receipt';interactionReceipts.complete(e.id,{id:receipt.id,hash:hash(receipt)},{check:()=>{}});
    stage='progression';const progress=await continueGroup(b.campaignId,r.parentRef,{signal,freshRef:b.requestRef});
    await reply('Your reaction response is recorded. Check your private channel for effects and required choices. If delivery is incomplete, use /vc-roll reconcile request:'+b.requestRef+'.'+postAttackMovementText(progress.postHitFollow));
   });
  }catch(error){
   report(error);
   const row=interactionReceipts.read(e.id);if(row.ack==='claimed')interactionReceipts.acknowledge(e.id,'uncertain',{check:()=>{}});
   const held=interactionReceipts.hold(e.id,stage,{check:()=>{}});
   if(!closed&&!signal?.aborted&&held.ack==='deferred'&&held.reply==='not_started')await reply('Reaction progression is held. Any confirmed dice or effects remain recorded; nothing was retried. Use /vc-roll reconcile request:'+b.requestRef+'.');
  }
 }
 async function resumeDeath(c,attackRef,{signal}={}){
  if(!attackRef.startsWith('group-reaction-effect:'))return null;
  const cause=actionStore.readIncomingDamage(c,attackRef),effect=cause&&actionStore.readGroupReactionEffect(c,cause.requestRef);
  if(cause?.kind!=='reaction_stress_overflow'||effect?.id!==attackRef||actionStore.readIncomingDeathOutcome(c,attackRef)?.status!=='resolved')throw new Error('Exact resolved reaction death cause required');
  return continueGroup(c,effect.parentRef,{signal});
 }
 return Object.freeze({continueGroup,resumeDeath,claimsRecovery:e=>!!recoveryRoute(e),handle,close(){closed=true;rolls.close();outcomes.close();}});
}
