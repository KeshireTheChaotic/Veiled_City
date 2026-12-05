import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {deliveredReactionConditionFixture} from './helpers/delivered-reaction-condition-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

// P0-02-J.12: a successful generic condition recovery keeps range-bound access
// current, so a success with Fear may lead to a source-owned group reaction.
// Success with Hope gives the GM no move.
async function exercise(t,duality,claim=null){
 const {f}=await deliveredReactionConditionFixture(t),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc','I try to recover my bearings amid the confusion.'),event=f.options.sourceAuthority.eventForReference(source.id);
 // Owner roll: Hope/Fear d12 pair; group Reaction Roll [1,2] fails.
 const faces=duality==='Fear'?[5,12,1,2]:[12,5];let draws=0,gmCalls=0,reactionNarrations=0,narrations=0,repairs=0,gmOptions=null,receipt=null;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[draws++];
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication'){const s=c.options.find(v=>v.kind==='condition.clear_no_roll');assert.ok(s);return {text:JSON.stringify({decision:'roll',option:s.index,declaration:source.text,distance:null,bands:[],trait:'Instinct',difficulty:14,stakes:'Success clears the condition; failure leaves it in place.'})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move'){gmCalls++;gmOptions=c;assert.equal(c.visibility,'gm_private');return {text:JSON.stringify({move:c.options.find(o=>o.startsWith('group_reaction:'))})};}
  if(c.purpose==='post_roll_consequence'&&c.repair){repairs++;assert.equal(p.thinking,false,'repair is a constrained rewrite without thinking');return {text:'The hall comes back into focus.',materialClaims:[]};}
  if(c.purpose==='post_roll_consequence'&&claim){narrations++;receipt=c.committedReceipt;assert.deepEqual(Object.keys(receipt).sort(),['amount','effect','ref','resource']);assert.equal(receipt.effect,'condition_cleared');return {text:'You steady yourself and the daze is gone.',materialClaims:[{segment:0,kind:'mechanical_result',excerpt:'the daze is gone.',receipt:claim==='cited'?receipt:{...receipt,amount:2}}]};}
  if(c.purpose==='post_roll_consequence'){narrations++;assert.equal(c.outcome.success,true);assert.doesNotMatch(JSON.stringify(c),/PRIVATE_NPC_CANARY|setup-hidden-saint/);return {text:'The ringing in your ears fades and the hall comes back into focus.',materialClaims:[]};}
  if(c.purpose==='post_reaction_consequence'){reactionNarrations++;assert.equal(c.visibility,'recipients');assert.doesNotMatch(JSON.stringify(c),/PRIVATE_NPC_CANARY|group-reaction-roll:/);return {text:'A second burst of light washes over you.',materialClaims:[]};}
  return {text:'The confusion presses in; the outcome is not yet determined.',materialClaims:[]};
 }};
 const conditionsBefore=f.rules.readNativePcReactionConditionWindow('c','pc').conditions,original=conditionsBefore.find(v=>v.status==='active');assert.ok(original);
 f.restart();
 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 const q=f.rules.readNativeOwnerActionRollPlan('c',source.id).prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);assert.equal(draws,0);
 notice.createdTimestamp=10000;const fearBefore=f.rules.fear.readPool('c').amount;
 const choice={id:'recovery-group-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);
 const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);assert.equal(intrinsic.result.success,true);assert.equal(intrinsic.result.duality,duality);assert.equal(intrinsic.effectsCommitted,true);
 const cleared=()=>f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===original.id);
 assert.equal(cleared().status,'cleared','the recovered condition is cleared by the owner roll');
 assert.match(root.replies.find(v=>v.content?.includes('Success with '+duality))?.content??'',new RegExp(original.condition+' cleared'),'owner result names the committed recovery');
 if(duality==='Hope'){
  assert.equal(gmCalls,0);assert.equal(f.rules.readActiveGroupReactionTrigger('c',q),null);assert.equal(f.rules.readGroupReactionActivation('c',q),null);
  assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.fear.readPool('c').amount,fearBefore);assert.equal(narrations,1);
  if(claim){const published=root.sent.at(-1).content;assert.equal(repairs,claim==='cited'?0:1);assert.equal(published.includes('the daze is gone.'),claim==='cited');assert.ok(!/couldn't finish/.test(published));}
  return;
 }
 assert.equal(gmCalls,1);assert.equal(gmOptions.group_reactions.length,1);assert.equal(gmOptions.group_reactions[0].npcId,'saint');assert.equal(gmOptions.group_reactions[0].targetCount,1);
 const trigger=f.rules.readActiveGroupReactionTrigger('c',q),paid=f.rules.readGroupReactionActivation('c',q);assert.ok(trigger);assert.equal(paid.status,'committed');assert.deepEqual(trigger.actionBefore,intrinsic.actionAfter);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.fear.readPool('c').amount,fearBefore+1,'success with Fear gains one Fear; this feature costs NPC Stress, not Fear');
 const ref='group-reaction-roll:'+hash([q,'pc']),r=f.rules.readGroupReactionRollRequest('c',ref),delivery=f.rules.readGroupReactionRollDelivery('c',r.noticeRef),m=root.sent.find(v=>v.id===delivery.messageId);assert.ok(m);
 const now=25000;m.createdTimestamp=now-1000;m.editedTimestamp=null;f.restart();
 root.client.emit('interactionCreate',{id:'recovery-group-reaction',client:root.client,guildId:'c',channelId:r.channelId,user:{id:r.ownerUserId,bot:false},createdTimestamp:now,customId:'vk2react:'+ref,message:m,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,4);assert.equal(gmCalls,1);
 const terminal=f.rules.readGroupReactionCompletion('c',q);assert.ok(terminal);assert.deepEqual(terminal.actionBefore,intrinsic.actionAfter);assert.equal(terminal.actionAfter.status,'resolved');assert.equal(f.rules.read('c',q).status,'resolved');
 assert.equal(cleared().status,'cleared','the reaction does not undo the owner recovery');
 const active=f.rules.readNativePcReactionConditionWindow('c','pc').conditions.filter(v=>v.status==='active');assert.equal(active.length,1);assert.notEqual(active[0].id,original.id);
 // Existing handoff: a bound group trigger owns narration, so the parent success has no separate post-roll narration.
 assert.equal(reactionNarrations,1);assert.equal(narrations,0);assert.match(root.replies.find(v=>v.content?.includes('Success with Fear'))?.content??'',/GM consequences remain open/);
 const sent=root.sent.length;f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(draws,4);assert.equal(gmCalls,1);assert.equal(root.sent.length,sent);assert.deepEqual(f.rules.readGroupReactionCompletion('c',q),terminal);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
}
test('generic recovery success with Fear keeps access current and completes one source-owned group reaction without undoing the recovery',t=>exercise(t,'Fear'));
test('generic recovery success with Hope gives the GM no move and no group reaction',t=>exercise(t,'Hope'));
test('narration citing the exact committed recovery receipt publishes without repair',t=>exercise(t,'Hope','cited'));
test('narration with a forged committed receipt is withheld and repaired without thinking',t=>exercise(t,'Hope','forged'));

// SRD pp. 51-52, 94; Veiled City Executioner / No Appeal. A real
// delivered condition clearance triggers paid reaction movement, not a
// Fear-funded spotlight. The GM may pass; neither roll nor choice is forged.
for(const mode of ['no-roll','Hope','Fear']){
 const rolled=mode!=='no-roll';
 test('condition-triggered movement uses actual '+mode+' clearance, Stress and no spotlight',async t=>{
  const {f,conditionRef}=await deliveredReactionConditionFixture(t,{
   additionalNpcs:[{actorId:'saint',profileRef:'adversary:aster-vale-contractor'},{actorId:'executioner',profileRef:'adversary:pale-court-executioner'}],
   pairwiseRanges:[{first:'pc',second:'saint',band:'Close'},{first:'pc2',second:'saint',band:'Far'},{first:'pc2',second:'npc',band:'Close'},{first:'pc',second:'executioner',band:'Close'},{first:'pc2',second:'executioner',band:'Close'}]
  }),root=f.f;
  f.observeTarget('executioner');
  for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
  const source=await f.authoredSource('pc','I steady myself and regain my bearings.'),origin=f.options.sourceAuthority.eventForReference(source.id);
  let draws=0,reactions=0,groupCalls=0;
  root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=> (mode==='Fear'?[5,12,1,2]:[12,5])[draws++];
  root.rootOptions.provider={async generate(p){
   const c=p.context;
   if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
   if(c.purpose==='native_intent_adjudication'){const v=c.options.find(v=>v.kind==='condition.clear_no_roll');assert.ok(v);return {text:JSON.stringify({decision:rolled?'roll':'resolve',option:v.index,declaration:source.text,distance:null,bands:[],...(rolled?{trait:'Instinct',difficulty:14,stakes:'Success clears the condition; failure leaves it in place.'}:{})})};}
   if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
   if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
   if(c.purpose==='post_roll_gm_move'){
    groupCalls++;assert.equal(mode,'Fear');assert.equal(reactions,1,'source-triggered reaction precedes discretionary GM move');
    const move=c.options.find(v=>v.startsWith('group_reaction:'));assert.ok(move);
    return {text:JSON.stringify({move})};
   }
   if(c.purpose==='npc_spotlight'){
    const move=c.options.find(v=>v.startsWith('condition_reaction:'));
    if(!move)return {text:'{"move":"pass"}'};
    reactions++;return {text:JSON.stringify({move,distance:'Very Close',bands:[{actorId:'pc2',band:'Close'}]})};
   }
   return {text:'The hall comes back into focus.',materialClaims:[]};
  }};
  const before=f.rules.inspectEncounterNpc('c','s','executioner',f.options),fear=f.rules.fear.readPool('c').amount,spotlight=f.rules.readSpotlightCount('c','encounter','executioner');
  f.restart();
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
  let choice;
  if(rolled){
   const q=f.rules.readNativeOwnerActionRollPlan('c',source.id).prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);
   notice.createdTimestamp=10000;
   choice={id:'clear-reaction-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
   root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
  }
  const clear=f.rules.readNativePcNoRoll('c',source.id);
  assert.equal(clear?.kind,'native_pc_condition_clear');
  const key='npc-condition-reaction:'+hash([clear.id,'executioner','adversary:pale-court-executioner:no-appeal']),receipt=f.rules.readNpcSpotlightMovement('c',key);
  assert.equal(reactions,1);assert.ok(receipt);assert.equal(receipt.reactionProof.condition,'Vulnerable');assert.equal(receipt.cost.npcStress,1);assert.equal(receipt.cost.fear,0);
  assert.equal(f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,before.stress.current+1);
  assert.equal(f.rules.fear.readPool('c').amount,fear+Number(mode==='Fear'));assert.deepEqual(f.rules.readSpotlightCount('c','encounter','executioner'),spotlight);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Very Close');assert.equal(f.rules.inspectEncounterRange('c','s','pc2','executioner',f.options).band,'Close');
  assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===conditionRef).status,'cleared');
  assert.equal(draws,rolled?2:0);assert.ok(root.sent.some(v=>/reacts to your recovery, marking 1 Stress/.test(v.content??'')));
  assert.equal(groupCalls,Number(mode==='Fear'));
  if(mode==='Fear'){
   const q=clear.rollProof.requestRef,trigger=f.rules.readActiveGroupReactionTrigger('c',q);
   assert.ok(trigger);assert.equal(f.rules.readGroupReactionActivation('c',q).status,'committed');
   const ref='group-reaction-roll:'+hash([q,'pc']),r=f.rules.readGroupReactionRollRequest('c',ref),delivery=f.rules.readGroupReactionRollDelivery('c',r.noticeRef),m=root.sent.find(v=>v.id===delivery.messageId);assert.ok(m);
   m.createdTimestamp=24000;m.editedTimestamp=null;f.restart();
   root.client.emit('interactionCreate',{id:'clear-reaction-group-roll',client:root.client,guildId:'c',channelId:r.channelId,user:{id:r.ownerUserId,bot:false},createdTimestamp:25000,customId:'vk2react:'+ref,message:m,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
   await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,4);assert.equal(f.rules.read('c',q).status,'resolved');
  }
  f.restart();assert.deepEqual(f.rules.readNpcSpotlightMovement('c',key),receipt);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Very Close');
  assert.equal(f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,before.stress.current+1);
 });
}


// SRD pp. 51-52, 94; No Appeal is optional, requires a genuine
// clearance and the printed Close range. A failed roll is not a clearance.
for(const mode of ['failed','out-of-range','pass']){
 test('condition-triggered reaction does not execute on '+mode,async t=>{
  const {f,conditionRef}=await deliveredReactionConditionFixture(t,{
   additionalNpcs:[{actorId:'saint',profileRef:'adversary:aster-vale-contractor'},{actorId:'executioner',profileRef:'adversary:pale-court-executioner'}],
   pairwiseRanges:[{first:'pc',second:'saint',band:'Close'},{first:'pc2',second:'saint',band:'Far'},{first:'pc2',second:'npc',band:'Close'},{first:'pc',second:'executioner',band:mode==='out-of-range'?'Far':'Close'},{first:'pc2',second:'executioner',band:'Close'}]
  }),root=f.f;
  f.observeTarget('executioner');
  for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
  const source=await f.authoredSource('pc','I steady myself and regain my bearings.'),origin=f.options.sourceAuthority.eventForReference(source.id);
  let draws=0,offered=0;
  root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>[1,2][draws++];
  root.rootOptions.provider={async generate(p){
   const c=p.context;
   if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
   if(c.purpose==='native_intent_adjudication'){const v=c.options.find(v=>v.kind==='condition.clear_no_roll');assert.ok(v);return {text:JSON.stringify({decision:mode==='failed'?'roll':'resolve',option:v.index,declaration:source.text,distance:null,bands:[],...(mode==='failed'?{trait:'Instinct',difficulty:14,stakes:'Success clears the condition; failure leaves it in place.'}:{})})};}
   if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
   if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
   if(c.purpose==='post_roll_gm_move')return {text:'{"move":"mark_stress"}'};
   if(c.purpose==='npc_spotlight'){if(c.options.some(v=>v.startsWith('condition_reaction:')))offered++;return {text:'{"move":"pass"}'};}
   return {text:'The hall remains hazy.',materialClaims:[]};
  }};
  const before=f.rules.inspectEncounterNpc('c','s','executioner',f.options),range=f.rules.inspectEncounterRange('c','s','pc','executioner',f.options),fear=f.rules.fear.readPool('c').amount;
  f.restart();root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
  if(mode==='failed'){
   const q=f.rules.readNativeOwnerActionRollPlan('c',source.id).prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
   root.client.emit('interactionCreate',{id:'failed-clear-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)});await root.root.drain();assert.deepEqual(root.errors,[]);
  }
  assert.equal(offered,Number(mode==='pass'));assert.equal(draws,mode==='failed'?2:0);
  assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===conditionRef).status,mode==='failed'?'active':'cleared');
  assert.deepEqual(f.rules.inspectEncounterNpc('c','s','executioner',f.options),before);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options),range);
  assert.equal(f.rules.fear.readPool('c').amount,fear+Number(mode==='failed'));
  assert.ok(!root.sent.some(v=>/reacts to your recovery, marking/.test(v.content??'')));
 });
}
