import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-typed-defense-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {sheetWeapons} from '../../src/v2/rules/pc-attack.js';
import {peerArmorAttackCost} from '../../src/v2/rules/armor-attack-defense.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

import {openComponentDecisionStore} from '../../src/v2/component-decision-store.js';
import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
for(const mode of ['success'])test('NC5 committed peer preparation replay authority '+mode,async t=>{
 const pc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Defender',data:{level:2,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:4},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:11,severe:22},inventory:[{...inventoryExchangeCatalog('Runetan Floating Armor'),id:'canonical-shifting',equipped:true}]}};
 const f=await nativeFeatureUseFixture(t,{extraPc:pc,pcOnly:true,level:8,initialRange:'Melee'}),root=f.f;
 const old=root.repository.getCharacter,item={...inventoryExchangeCatalog('Arc Wand'),id:'canonical-wand',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Presence:2},proficiency:1};return c;};
 const source=await f.authoredSource('pc','I strike the figure with my Arc Wand.');

 const origin=f.options.sourceAuthority.eventForReference(source.id);
 const message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 const before=()=>({attacker:f.rules.readPcLife('c','pc'),defender:f.rules.readPcLife('c','pc2'),fear:f.rules.fear.readPool('c'),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)});
 const initial=before(),sent=root.sent.length,draws=[],packets=[];
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{draws.push(sides);throw Error('No pre-attack entropy permitted');};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='native_intent_adjudication'){
   if(c.utterance!==source.text)return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.target_ref===f.contact.targetRef&&v.parameters.weapon==='Arc Wand'&&Object.keys(v.parameters).length===2);
   assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Presence',difficulty:12,stakes:'On success the strike hits; on failure the strike misses.'})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.native_intent_resolution&&c.native_intent_resolution.status!=='not_applicable'){
   assert.equal(c.native_intent_resolution.status,'unresolved');
   const projection=c.native_intent_resolution.receipt;
   assert.equal(projection.operation,'owner_attack_preparation_pending');
   assert.equal(projection.effects_committed,false);
   assert.equal(projection.activation_authorized,false);
   assert.deepEqual(projection.disclosure.recipient_ids,['u']);
   assert.doesNotMatch(JSON.stringify(projection),/Runetan|canonical-shifting|armorSlots|ownerUserId|reviewHash|pc2|u2/);
   assert.deepEqual(before(),initial);assert.equal(root.sent.length,sent);
   if(mode==='narration_fault')throw Error('Injected preparation narration failure');
  }
  return {text:'The doorway offers no shelter from the sudden threat. The outcome remains uncertain.',materialClaims:[]};
 }};
 f.restart();
 root.client.emit('messageCreate',message);await root.root.drain();
 const turn=f.turns.inspectNative('c',source.id),q='peer-pre-attack:'+hash(['c',source.id]),saved=root.root.knowledgeStore.proposal('c',q);
 assert.ok(saved,JSON.stringify({errors:root.errors,packets:packets.map(p=>p.purpose),turn}));
 assert.equal(saved.kind,'native_peer_preattack_offer');assert.equal(saved.planInputHash,hash(saved.planInput));assert.equal(saved.request.sourceRef,source.id);assert.equal(saved.review.terms.ownerUserId,'u2');
 assert.deepEqual(before(),initial);assert.deepEqual(draws,[]);
 assert.equal(packets.filter(p=>p.purpose==='native_intent_adjudication').length,1);
 if(mode==='narration_fault'){
  assert.equal(turn.data.authorization.kind,'system_notice');assert.equal(root.sent.slice(sent).filter(m=>m.channelId==='private-pc2').length,0);
  await assert.rejects(()=>root.root.fearDefense.readPeerPreAttackChoice('c',q));
  return;
 }
 assert.deepEqual(root.errors,[]);assert.equal(turn.status,'published');assert.equal(turn.data.authorization.kind,'narrative');
 const dep=turn.data.draft.receiptDependencies.find(d=>d.receiptRef.startsWith('pc-no-roll:peer-preattack:'));assert.ok(dep);
 const projection=packets.find(p=>p.native_intent_resolution).native_intent_resolution.receipt;assert.equal(dep.receiptHash,projection.receipt_hash);
 const delivered=root.sent.slice(sent),notice=delivered.find(m=>m.channelId==='private-pc2');assert.ok(notice,JSON.stringify(delivered));
 assert.equal(delivered.filter(m=>m.channelId==='private-pc2').length,1);
 assert.equal(delivered[0].channelId,'private');assert.equal(delivered[0].id,turn.data.published.messageIds[0]);
 assert.equal(delivered.some(m=>m.components?.some(r=>r.components.some(b=>b.custom_id.startsWith('vk2roll:')))),false);
 const count=root.sent.length,calls=packets.length;f.restart();root.client.emit('messageCreate',message);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.equal(packets.length,calls);
 const click={id:'nc2-conversational-defense',client:root.client,guildId:'c',channelId:'private-pc2',user:{id:'u2',bot:false},message:notice,customId:notice.components[0].components.find(b=>b.custom_id.endsWith(':prearmor')).custom_id,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};


 if(mode==='edited'){
  const fetch=root.channel.messages.fetch;
  root.channel.messages.fetch=async opts=>opts.message===message.id?{...message,content:'I withdraw the attack.'}:fetch(opts);
  try{
   await assert.rejects(()=>root.root.fearDefense.readPeerPreAttackChoice('c',q));
   root.client.emit('interactionCreate',click);await root.root.drain();
   const d=openComponentDecisionStore(join(root.directory,'decisions.sqlite'));
   try{assert.equal(d.get(click.id),null);}finally{d.close();}
   assert.deepEqual(before(),initial);assert.deepEqual(draws,[]);
   assert.equal(root.sent.slice(sent).filter(m=>m.channelId==='private-pc2').length,1);
  }finally{root.channel.messages.fetch=fetch;}
  return;
 }
 if(mode==='stale'){
  const later=await f.authoredSource('pc','I say, "Hold a moment."'),event=f.options.sourceAuthority.eventForReference(later.id);
  root.client.emit('messageCreate',{...message,id:event.messageId,content:later.text});await root.root.drain();
  assert.equal(f.turns.inspectNative('c',later.id).status,'published');
  assert.equal(f.turns.isLatestTurn('c',source.id,'s'),false);
  await assert.rejects(()=>root.root.fearDefense.readPeerPreAttackChoice('c',q),/Current delivered original peer preparation required/);
  root.client.emit('interactionCreate',click);await root.root.drain();
  const d=openComponentDecisionStore(join(root.directory,'decisions.sqlite')),r=openInteractionReceipts(join(root.directory,'interactions.sqlite'));
  try{assert.equal(d.get(click.id),null);assert.equal(r.read(click.id),null);}finally{d.close();r.close();}
  assert.deepEqual(before(),initial);assert.deepEqual(draws,[]);
  assert.equal(root.sent.slice(sent).filter(m=>m.channelId==='private-pc2').length,1);
  return;
 }
 root.client.emit('interactionCreate',click);await root.root.drain();assert.deepEqual(root.errors,[]);
 // The full continuation commits one paid plan after explicit owner election;
 // the unprepared-choice reader cannot grant fresh execution authority.
 const payment=f.rules.readPeerPreAttackPayment(saved.request),plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);
 assert.ok(payment);assert.ok(plan);assert.equal(payment.choice.id,click.id);assert.equal(payment.choice.effectsCommitted,false);assert.equal(payment.effectsCommitted,true);
 assert.equal(payment.preparation.receiptRef,dep.receiptRef);assert.equal(payment.preparation.receiptHash,dep.receiptHash);assert.equal(payment.preparation.offerHash,hash(saved));
 assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,initial.defender.defenses.armorSlots.current+1);
 assert.deepEqual(f.rules.readPcLife('c','pc'),initial.attacker);assert.deepEqual(f.rules.fear.readPool('c'),initial.fear);assert.deepEqual(draws,[]);
 assert.equal(plan.prospectiveRequest.disadvantage,1);assert.equal(f.rules.read('c',plan.prospectiveRequest.id).status,'awaiting_player_roll');
 await assert.rejects(()=>root.root.fearDefense.readPeerPreAttackChoice('c',q),/Original peer declaration already has a native action/);
 const after=before(),afterCount=root.sent.length,afterCalls=packets.length;f.restart();
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),payment);assert.deepEqual(before(),after);
 root.client.emit('interactionCreate',{...click,client:root.client});await root.root.drain();
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),payment);assert.deepEqual(before(),after);assert.deepEqual(draws,[]);assert.equal(root.sent.length,afterCount);assert.equal(packets.length,afterCalls);
 const replyCount=root.replies.length;assert.deepEqual(root.errors,[]);
 f.restart();root.client.emit('messageCreate',message);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.deepEqual(before(),after);assert.deepEqual(draws,[]);assert.equal(root.sent.length,afterCount);assert.equal(root.replies.length,replyCount);assert.equal(packets.length,afterCalls);
 // Changed author/channel cannot reopen the exact historical preparation.
 for(const invalid of [{...message,author:{id:'foreign',bot:false}},{...message,channelId:'private-pc2'},{...message,content:'I withdraw the attack.'}]){
  root.client.emit('messageCreate',invalid);await root.root.drain();assert.deepEqual(before(),after);assert.deepEqual(draws,[]);assert.equal(root.sent.length,afterCount);assert.equal(root.replies.length,replyCount);assert.equal(packets.length,afterCalls);
 }
 const exact=f.options.sourceAuthority.inspectReference(source.id,source.revision),defense=root.root.fearDefense;
 assert.deepEqual(await defense.publishStagedOffer(exact,dep),{status:'already_prepared'});
 for(const altered of [{...dep,receiptHash:'0'.repeat(64)},{...dep,receiptRef:dep.receiptRef+'-forged'}])await assert.rejects(()=>defense.publishStagedOffer(exact,altered),/Exact committed peer preparation replay required/);
 await assert.rejects(()=>defense.publishStagedOffer({...exact,principal:'foreign'},dep));
 const fetch=root.channel.messages.fetch,permissions=root.channel.permissionsFor;
 try{
  root.channel.messages.fetch=async opts=>opts.message===message.id?{...message,content:'Edited remote declaration.'}:fetch(opts);
  root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(before(),after);assert.equal(root.sent.length,afterCount);assert.equal(packets.length,afterCalls);
  root.channel.messages.fetch=fetch;root.channel.permissionsFor=who=>permissions((typeof who==='string'?who:who?.id)==='u2'?'u':who);
  root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(before(),after);assert.equal(root.sent.length,afterCount);assert.equal(packets.length,afterCalls);
 }finally{root.channel.messages.fetch=fetch;root.channel.permissionsFor=permissions;}
 // An actually edited captured source remains conflicted even after its body is restored.
 root.errors.length=0;f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.equal(root.errors.length,1);assert.equal(root.errors[0].message,'Native source replay conflict');assert.deepEqual(before(),after);assert.deepEqual(draws,[]);assert.equal(root.sent.length,afterCount);assert.equal(root.replies.length,replyCount);assert.equal(packets.length,afterCalls);
 // The original choice reader remains closed after plan commitment.
 await assert.rejects(()=>root.root.fearDefense.readPeerPreAttackChoice('c',q),/Original peer declaration already has a native action/);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),payment);assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',source.id),plan);

});
