import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
async function exercise(t,hit,revoked=false,renewal=false){
 const f=await nativeFeatureUseFixture(t,{armorMarked:0}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10},...(renewal==='paid_hold'?{experiences:[{name:'Acrobat',modifier:3}]}:{})};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'generic-fear-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 const source=await f.authoredSource('pc','I try to cross the unstable walkway.'),origin=f.options.sourceAuthority.eventForReference(source.id);
 let draws=[],arbitrations=0,narrations=0,renewals=0,relevance=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws.push(sides);return sides===20?(hit?12:1):sides===6?4:draws.filter(v=>v===12).length===1?12:1;};
 root.rootOptions.provider={async generate(p){
  const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:'Very Close',bands:['Far'],trait:'Instinct',difficulty:14,stakes:'Success crosses; failure remains on this side.',...(renewal==='paid_hold'?{experience_offer:0}:{})})};}
  if(c.purpose==='native_experience_eligibility'){relevance++;return {text:'{"decision":"approve"}'};}
  if(c.purpose==='native_interrupted_action_adjudication'){renewals++;assert.equal(c.visibility,'gm_private');assert.equal(c.originalDeclaration,source.text);assert.equal(c.originalDifficulty,14);assert.equal(c.interruption.attackHit,true);assert.equal(c.interruption.hpAfter,2);assert.equal(c.currentCharacter.hp.current,2);if(renewal==='invalid'&&renewals===1)return {text:JSON.stringify({decision:'continue',difficulty:50,stakes:'Inflated.'})};return {text:JSON.stringify(renewal==='fresh'?{decision:'fresh_declaration'}:{decision:'continue',difficulty:12,stakes:'Success crosses the slick walkway despite the injury; failure leaves the character exposed on this side.'})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration'){arbitrations++;assert.deepEqual(c.candidates.map(v=>v.npcId),['npc']);return {text:'{"npcId":"npc"}'};}
  if(c.purpose==='post_roll_consequence'){narrations++;assert.equal(c.outcome.success,true);assert.deepEqual(c.committedIntrinsicEffect,{movement:'Very Close'});return {text:'The walkway steadies beyond the gap.',materialClaims:[]};}
  assert.equal(c.native_intent_resolution.status,'awaiting_roll');return {text:'The broken stones sway in the rain.',materialClaims:[]};
 }};
 f.restart();
 const message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(arbitrations,1);assert.deepEqual(draws,[]);
 const q=f.rules.readNativeOwnerActionRollPlan('c',source.id).prospectiveRequest.id,rollNotice=root.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(rollNotice);
 assert.equal(f.rules.fear.read('c',q).status,'announced');assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');assert.equal(f.rules.fear.readPool('c').reserved,1);assert.equal(f.rules.fear.readPool('c').amount,5);
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 function component(message,customId,id){message.createdTimestamp=10000;return {id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body),reply:async body=>root.replies.push(body)};}
 const press=async(decision,id)=>{const m=root.sent.at(-1),button=m.components[0].components.find(b=>b.custom_id.endsWith(':'+decision));assert.ok(button);await emit(component(m,button.custom_id,id));};
 const ownerRoll=id=>component(rollNotice,'vk2roll:'+q,id);
 if(renewal==='paid_hold'){
  // A paid modifier cannot be added while a pre-roll Fear hold exists, so no paid roll can later reach interrupted re-adjudication.
  assert.ok(rollNotice.components[0].components.some(b=>b.custom_id==='vk2exp:'+q));const hope=f.rules.readPcLife('c','pc').hope;
  await emit(component(rollNotice,'vk2exp:'+q,'experience-during-hold'));root.errors.length=0;
  assert.equal(relevance,0);assert.deepEqual(f.rules.readPcLife('c','pc').hope,hope);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');assert.deepEqual(draws,[]);assert.equal(f.rules.fear.readPool('c').reserved,1);return;
 }
 await emit(ownerRoll('before-defense'));assert.deepEqual(draws,[]);assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);root.errors.length=0;
 if(revoked){
  const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
  f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'generic-fear-revoked',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'unavailable',expectedRevision:1},f.options);
  const reconcile={id:'generic-revoke-reconcile',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'defense-reconcile',getString:()=>q},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
  f.restart();await emit(reconcile);assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[]);assert.equal(f.rules.fear.read('c',q).status,'cancelled');assert.equal(f.rules.rolls.readFearHold('c',q).status,'cancelled');assert.equal(f.rules.fear.readPool('c').amount,5);assert.equal(f.rules.fear.readPool('c').reserved,0);
  f.restart();await emit(ownerRoll('generic-after-revocation'));assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[12,12]);assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');assert.equal(arbitrations,1);return;
 }
 await press('review','generic-review');assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[]);
 await press('confirm','generic-confirm');
 if(hit){
  assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[20,6]);assert.equal(f.rules.fear.read('c',q).status,'executing');
  await press('noarmor','generic-no-armor');assert.ok(root.errors.some(e=>e.stage==='native_incoming_continuation'));root.errors.length=0;
  assert.equal(f.rules.fear.read('c',q).status,'completed');assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');assert.equal(f.rules.readPcDefenses('c','pc').hp.current,2);
  assert.match(root.replies.at(-1).content,/current GM adjudication/);
  f.restart();await emit(ownerRoll(renewal?'reassess-after-hit':'stale-original'));
  assert.deepEqual(draws,[20,6]);assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);root.errors.length=0;
  if(renewal==='fresh'){assert.equal(renewals,1);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');assert.equal(f.rules.readPcDefenses('c','pc').hp.current,2);assert.equal(f.rules.fear.readPool('c').amount,4);assert.deepEqual(draws,[20,6]);assert.match(root.replies.at(-1).content,/Withdraw the held action/);return;}
  if(renewal==='invalid'){assert.equal(renewals,1);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');assert.equal(f.rules.fear.readPool('c').amount,4);assert.match(root.replies.at(-1).content,/could not validate/);f.restart();await emit(ownerRoll('reassess-retry'));assert.deepEqual(draws,[20,6]);root.errors.length=0;}
  if(renewal){
   assert.equal(renewals,renewal==='invalid'?2:1);const replacement=f.rules.readNativeOwnerActionReplacement('c',q);assert.ok(replacement);const next=replacement.newRequestRef,plan=f.rules.readNativeOwnerActionPlanForRequest('c',next);assert.equal(plan.input.difficulty,12);assert.equal(plan.input.stakes,'Success crosses the slick walkway despite the injury; failure leaves the character exposed on this side.');assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(f.rules.rolls.readFearHold('c',q).status,'terminated');assert.equal(f.rules.readPcDefenses('c','pc').hp.current,2);assert.equal(f.rules.fear.readPool('c').amount,4);assert.equal(f.rules.fear.readPool('c').reserved,0);assert.equal(f.rules.read('c',next).status,'awaiting_player_roll');assert.equal(f.rules.rolls.readFearHold('c',next),null);
   const updated=root.sent.find(m=>m.components?.some(row=>row.components.some(button=>button.custom_id==='vk2roll:'+next)));assert.ok(updated);assert.match(updated.content,/Success crosses the slick walkway despite the injury/);f.restart();await emit(component(updated,'vk2roll:'+next,'renewed-owner-choice'));assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[20,6,12,12]);assert.equal(f.rules.read('c',next).status,'resolved');const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',next);assert.ok(intrinsic);assert.equal(intrinsic.effectsCommitted,true);assert.equal(arbitrations,1);assert.equal(renewals,renewal==='invalid'?2:1);assert.equal(narrations,1);assert.ok(f.rules.readNativeOwnerActionIntrinsic('c',next));return;
  }
  const withdrawal={id:'generic-withdraw-stale',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'withdraw',getString:()=>q},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
  await emit(withdrawal);assert.deepEqual(root.errors,[]);assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(f.rules.rolls.readFearHold('c',q).status,'terminated');assert.equal(f.rules.readPcDefenses('c','pc').hp.current,2);assert.equal(f.rules.fear.readPool('c').amount,4);assert.equal(narrations,0);assert.equal(arbitrations,1);assert.deepEqual(draws,[20,6]);return;
 }
 assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[20]);assert.equal(f.rules.fear.read('c',q).status,'completed');assert.equal(f.rules.rolls.readFearHold('c',q).status,'completed');assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);assert.equal(f.rules.fear.readPool('c').amount,4);
 assert.match(root.replies.at(-1).content,/original roll is available/);f.restart();
 const choice=ownerRoll('generic-after-miss');await emit(choice);assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[20,12,12]);assert.equal(narrations,1);assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');
 const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),count=root.sent.length;f.restart();await emit(choice);assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[20,12,12]);assert.equal(root.sent.length,count);assert.equal(arbitrations,1);assert.equal(narrations,1);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
}
test('generic Action Roll accepts one announced Fear interruption and resumes unchanged terms after a miss',t=>exercise(t,false));
test('generic Action Roll cannot reuse changed life terms after an incoming hit; owner can withdraw without undoing damage',t=>exercise(t,true));
test('revoked generic interruption releases unspent Fear and resumes unchanged original stakes',t=>exercise(t,false,true));

test('generic Action Roll is freshly re-adjudicated after a completed nonlethal Fear hit and requires a new owner Roll choice',t=>exercise(t,true,false,true));
test('generic Action Roll preserves the hold when a completed hit requires a fresh PC declaration',t=>exercise(t,true,false,'fresh'));
test('invalid interrupted reassessment holds without dice or mutation and a fresh owner Roll press re-adjudicates',t=>exercise(t,true,false,'invalid'));

test('paid Experience cannot be added while a pre-roll Fear hold exists, so interrupted re-adjudication never meets paid modifiers',t=>exercise(t,true,false,'paid_hold'));
