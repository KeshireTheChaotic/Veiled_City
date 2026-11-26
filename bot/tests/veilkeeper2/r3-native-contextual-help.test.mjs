import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function exercise(t,mode='success'){
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Sable',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6},gm_private:'PEER_PRIVATE_CANARY'}};
 const f=await nativeFeatureUseFixture(t,{extraPc,pairwiseRanges:[{first:'pc2',second:'npc',band:'Far'}]}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const recipient=await f.authoredSource('pc','I try to cross the unstable walkway. RECIPIENT_PRIVATE_CANARY.'),helper=await f.authoredSource('pc2','I steady the plank to help Mira cross. HELPER_PRIVATE_CANARY.');
 const source=helper.text.split(' HELPER_PRIVATE_CANARY')[0],events=[recipient,helper].map(s=>{const e=f.options.sourceAuthority.eventForReference(s.id);return {id:e.messageId,guildId:'c',channelId:s===recipient?'private':'private-pc2',author:{id:s.principal,bot:false},content:s.text,webhookId:null,system:false};});
 let draws=[],intents=0,eligibility=0,helperPacket,outcome;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws.push(sides);return sides===6?4:draws.filter(s=>s===12).length===1?8:3;};
 root.rootOptions.provider={async generate(p){
  const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication'){
   intents++;
   if(c.utterance===helper.text){helperPacket=c;assert.equal(c.help_offer,true);assert.doesNotMatch(JSON.stringify(c),/RECIPIENT_PRIVATE_CANARY|PEER_PRIVATE_CANARY/);return {text:JSON.stringify(mode==='invalid_intent'?{decision:'help',option:null,declaration:'I cast a spell.',target:'Mira',distance:null,bands:[]}:{decision:'help',option:null,declaration:source,target:'Mira',distance:null,bands:[]})};}
   const option=c.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:recipient.text,distance:'Very Close',bands:['Far'],trait:'Instinct',difficulty:14,stakes:'Success crosses; failure remains unresolved.'})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='native_help_eligibility'){
   eligibility++;assert.equal(c.visibility,'gm_private');assert.equal(c.attempt,recipient.text);assert.equal(c.assistance,source);assert.doesNotMatch(JSON.stringify(c),/HELPER_PRIVATE_CANARY|PEER_PRIVATE_CANARY/);
   return {text:JSON.stringify({decision:mode==='rejected'?'reject':'approve'})};
  }
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(c.purpose==='post_roll_consequence'){outcome=c;return {text:'The rain lets up.',materialClaims:[]};}
  assert.equal(c.native_intent_resolution.status,'awaiting_roll');
  if(c.native_intent_resolution.receipt.operation==='owner_help_invitation'){assert.doesNotMatch(JSON.stringify(c),/RECIPIENT_PRIVATE_CANARY|PEER_PRIVATE_CANARY/);return {text:'You can offer your assistance; the other player can decide whether to accept.',materialClaims:[]};}
  return {text:'The walkway shifts in the rain.',materialClaims:[]};
 }};
 f.restart();const start=root.sent.length;
 const before=f.rules.readPcLife('c','pc'),helperBefore=f.rules.readPcLife('c','pc2');
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 function event(id,notice,user=notice.channelId==='private'?'u':'u2'){
  notice.createdTimestamp=10000;notice.editedTimestamp=null;
  const e={id,client:root.client,guildId:'c',channelId:notice.channelId,user:{id:user,bot:false},createdTimestamp:20000,customId:notice.components[0].components[0].custom_id,message:notice,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{e.deferred=true;e.ephemeral=true;},editReply:async body=>{e.replied=true;root.replies.push(body);},reply:async body=>root.replies.push(body)};return e;
 }
 if(mode!=='no_target'&&mode!=='future_target'){ root.client.emit('messageCreate',events[0]);await root.root.drain();assert.deepEqual(root.errors,[]);}
 const p=f.rules.readNativeOwnerActionRollPlan('c',recipient.id),q=p?.prospectiveRequest.id,original=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id==='vk2roll:'+q);if(original)original.createdTimestamp=10000;
 root.client.emit('messageCreate',events[1]);await root.root.drain();
 const helperNotice=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:h:'));
 assert.ok(helperPacket);assert.equal(eligibility,0);assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);
 if(mode==='invalid_intent'){assert.equal(helperNotice,undefined);return;}
 assert.deepEqual(root.errors,[]);assert.ok(helperNotice,JSON.stringify(root.sent.slice(start)));assert.equal(helperNotice.channelId,'private-pc2');assert.match(helperNotice.content,/Offer Help to Mira.*1 Hope/);assert.doesNotMatch(helperNotice.content,/RECIPIENT_PRIVATE_CANARY|HELPER_PRIVATE_CANARY|Difficulty|roll-request:|\/vc-roll/);
 const h=event('help-share',helperNotice,mode==='foreign_helper'?'u':'u2');
 if(mode==='tampered_helper')helperNotice.components[0].components[0].label='Free';
 if(mode==='helper_skip'){assert.equal(eligibility,0);assert.equal(root.sent.filter(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:r:')).length,0);return;}
 let restore=()=>{};
 if(mode==='lost_offer'){const send=root.channel.send;root.channel.send=async body=>{const m=await send(body);if(body.components?.[0]?.components?.[0]?.custom_id?.startsWith('vk2help:r:'))throw Error('Lost recipient offer response');return m;};restore=()=>{root.channel.send=send;};}
 if(mode==='known_offer'){const fetch=root.channel.messages.fetch;root.channel.messages.fetch=async q=>{const m=await fetch(q);if(m.components?.[0]?.components?.[0]?.custom_id?.startsWith('vk2help:r:'))throw Error('Failed recipient offer readback');return m;};restore=()=>{root.channel.messages.fetch=fetch;};}
 await emit(h);restore();
 assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);
 const offer=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:r:'));
 if(['foreign_helper','tampered_helper'].includes(mode)){assert.ok(root.errors.length);assert.equal(eligibility,0);assert.equal(offer,undefined);return;}
 if(mode==='lost_offer'||mode==='known_offer'){assert.ok(root.errors.length);root.errors.length=0;}else assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/Your offer is recorded. No Hope has been spent yet/);
 assert.doesNotMatch(root.replies.at(-1).content,/RECIPIENT_PRIVATE_CANARY|Difficulty|Mira|roll-request:/);
 if(mode==='future_target'){assert.equal(offer,undefined);assert.equal(eligibility,0);root.client.emit('messageCreate',events[0]);await root.root.drain();assert.deepEqual(root.errors,[]);const count=root.sent.length;f.restart();await emit(h);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.equal(eligibility,0);assert.deepEqual(draws,[]);return;}
 if(mode==='no_target'||mode==='rejected'){assert.equal(offer,undefined);assert.equal(eligibility,mode==='no_target'?0:1);return;}
 if(mode==='lost_offer'){assert.ok(offer);const count=root.sent.length;f.restart();await emit(h);assert.ok(root.errors.length);assert.equal(root.sent.length,count);assert.equal(eligibility,1);root.errors.length=0;await emit(event('lost-offer-click',offer));assert.ok(root.errors.length);assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);return;}
 assert.equal(eligibility,1);assert.ok(offer);assert.equal(offer.channelId,'private');assert.match(offer.content,/Sable offers Help:.*I steady the plank to help Mira cross/);assert.doesNotMatch(offer.content,/HELPER_PRIVATE_CANARY|PEER_PRIVATE_CANARY|RECIPIENT_PRIVATE_CANARY|\/vc-roll/);
 const count=root.sent.length;
 f.restart();await emit(h);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.equal(eligibility,1);
 const r=event('help-accept',offer,mode==='foreign_recipient'?'u2':'u');
 if(mode==='tampered_recipient')offer.components[0].components[0].label='Free';
 if(mode==='recipient_skip'){await emit(event('original-roll',original));assert.deepEqual(root.errors,[]);const after=f.rules.readPcLife('c','pc');await emit(r);assert.deepEqual(draws,[12,12]);assert.deepEqual(f.rules.readPcLife('c','pc'),after);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);return;}
 if(mode==='known_roll_notice'){const fetch=root.channel.messages.fetch;root.channel.messages.fetch=async q=>{const m=await fetch(q);if(m.components?.[0]?.components?.[0]?.custom_id?.startsWith('vk2roll:')&&m.id!==original.id)throw Error('Failed revised notice readback');return m;};restore=()=>{root.channel.messages.fetch=fetch;};}else restore=()=>{};
 await emit(r);restore();
 if(mode==='known_roll_notice'){assert.ok(root.errors.length);root.errors.length=0;assert.deepEqual(draws,[6]);const count=root.sent.length;f.restart();await emit(r);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+1);assert.deepEqual(draws,[6]);}
 if(['foreign_recipient','tampered_recipient'].includes(mode)){assert.ok(root.errors.length);assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);return;}
 assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[6]);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,helperBefore.hope.hope-1);
 const replacement=f.rules.readNativeOwnerActionReplacement('c',q),next=replacement.newRequestRef,paid=f.rules.readNativeOwnerActionHelp('c',next);
 assert.equal(paid.face,4);assert.equal(paid.authorization.invitation.declaration,source);assert.equal(paid.authorization.choices[0].choice.ownerUserId,'u2');assert.equal(paid.authorization.choices[1].choice.ownerUserId,'u');
 const updated=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id==='vk2roll:'+next);assert.ok(updated);assert.match(updated.content,/ally spent 1 Hope and rolled a 4/);
 const receiptNotice=root.sent.find(m=>m.channelId==='private-pc2'&&m.content.includes('Your Help was accepted: you spent 1 Hope'));assert.ok(receiptNotice);assert.match(receiptNotice.content,/rolled 4/);assert.doesNotMatch(receiptNotice.content,/RECIPIENT_PRIVATE_CANARY|Difficulty|roll-request:/);
 const afterCount=root.sent.length;f.restart();await emit(r);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,afterCount);assert.deepEqual(draws,[6]);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,helperBefore.hope.hope-1);
 await emit(event('helped-roll',updated));assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[6,12,12]);assert.equal(outcome.outcome.total,17);assert.equal(outcome.outcome.success,true);assert.equal(f.rules.read('c',next).status,'resolved');
 assert.equal(f.rules.readPcLife('c','pc').hope.hope,before.hope.hope+1);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,helperBefore.hope.hope-1);
}
test('natural-language Help uses two contextual controls and recipient Roll without slash commands',t=>exercise(t));
test('Help offer without a target roll gives the same private helper acknowledgement',t=>exercise(t,'no_target'));
test('GM rejects irrelevant Help without disclosure or cost',t=>exercise(t,'rejected'));
test('forged declaration cannot publish a helper invitation',t=>exercise(t,'invalid_intent'));
test('foreign helper cannot authorize sharing',t=>exercise(t,'foreign_helper'));
test('tampered helper control cannot authorize sharing',t=>exercise(t,'tampered_helper'));
test('foreign recipient cannot accept or spend helper Hope',t=>exercise(t,'foreign_recipient'));
test('tampered recipient control cannot spend helper Hope',t=>exercise(t,'tampered_recipient'));
test('recipient can decline Help by rolling normally',t=>exercise(t,'recipient_skip'));
test('helper can decline sharing by not using the offer',t=>exercise(t,'helper_skip'));
test('a Help offer with no eligible target cannot attach to a later roll',t=>exercise(t,'future_target'));
test('lost recipient Help send acknowledgement cannot resend or authorize cost',t=>exercise(t,'lost_offer'));
test('known recipient Help send response recovers readback without resending',t=>exercise(t,'known_offer'));
test('committed Help recovers known revised roll notice without another cost or die',t=>exercise(t,'known_roll_notice'));
