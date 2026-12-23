import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {deliveredFeaturePreparation} from '../../src/v2/native-feature-preparation-authority.js';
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
for(const mode of ['readback','lost'])test('NC2 lethal Armor death prompt recovery '+mode,async t=>{
 const pc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Defender',data:{level:5,proficiency:1,resources:{hp:{current:5,max:6},armor:{current:5,max:6},stress:{current:6,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:22,severe:48},inventory:[{...inventoryExchangeCatalog('Runes of Fortification'),id:'canonical-armor',equipped:true},{...inventoryExchangeCatalog('Buckler'),id:'canonical-buckler',equipped:true}]}};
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
 const faces=[[12,12]];root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next);assert.equal(sides,next[0]);draws.push(sides);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='native_intent_adjudication'){
   if(c.utterance!==source.text)return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.target_ref===f.contact.targetRef&&v.parameters.weapon==='Arc Wand'&&Object.keys(v.parameters).length===2);
   assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Presence',difficulty:12,stakes:'On success the strike hits; on failure the strike misses.'})};
  }
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(c.purpose==='post_roll_consequence')return {text:'The immediate danger changes.',materialClaims:[]};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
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




 assert.equal(saved.review.paymentHold,'final_hp_requires_death_interruption');
 assert.match(notice.content,/final HP and require a death move/);

 const defender=await root.guild.channels.fetch('private-pc2',{force:true}),send=defender.send,fetch=defender.messages.fetch;
 let deathMessage=null;
 defender.send=async body=>{
  const m=await send(body);
  if(body.components?.flatMap(r=>r.components).some(b=>b.label==='I reviewed these risks')){
   deathMessage=m;if(mode==='lost')throw Error('Injected lost death prompt response');
  }
  return m;
 };
 defender.messages.fetch=async opts=>{
  if(mode==='readback'&&opts.message===deathMessage?.id)throw Error('Injected death prompt readback failure');
  return fetch(opts);
 };
 try{root.client.emit('interactionCreate',click);await root.root.drain();}
 finally{defender.send=send;defender.messages.fetch=fetch;}
 const ref='peer-pre-attack-death:'+hash(['c',source.id]),receipt=f.rules.readPeerPreAttackPayment(saved.request),eligible=f.rules.readIncomingDeath('c',ref);
 assert.ok(receipt);assert.ok(eligible);assert.ok(deathMessage);assert.equal(receipt.deathRef,ref);
 assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,6);
 assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,6);
 assert.deepEqual(draws,[]);assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 assert.match(root.replies.at(-1).content,/private death controls need recovery/);
 assert.ok(root.replies.at(-1).content.includes('request:incoming-death:'+ref));
 const prior=before(),sentCount=root.sent.length,callCount=packets.length;
 const cmd=(id,user='u2',channel='private-pc2')=>({id,client:root.client,guildId:'c',channelId:channel,user:{id:user,bot:false},commandName:'vc-player',options:{getSubcommand:()=> 'death-review',getString:()=> 'incoming-death:'+ref},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 f.restart();root.client.emit('interactionCreate',cmd('nc2-death-recovery-wrong','u','private'));await root.root.drain();
 assert.deepEqual(before(),prior);assert.deepEqual(draws,[]);assert.equal(root.sent.length,sentCount);assert.equal(packets.length,callCount);
 root.errors.length=0;
 const recovery=cmd('nc2-death-recovery-actual');root.client.emit('interactionCreate',recovery);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.deepEqual(before(),prior);assert.deepEqual(draws,[]);assert.equal(root.sent.length,sentCount);assert.equal(packets.length,callCount);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);assert.deepEqual(f.rules.readIncomingDeath('c',ref),eligible);
 assert.match(root.replies.at(-1).content,mode==='lost'?/Native review is required/:/private death controls are available/);
 const reviewButton=deathMessage.components.flatMap(r=>r.components).find(b=>b.label==='I reviewed these risks');
 const review={...click,id:'nc2-death-recovered-review',message:deathMessage,customId:reviewButton.custom_id,createdTimestamp:22000};
 f.restart();root.client.emit('interactionCreate',recovery);await root.root.drain();
 assert.deepEqual(before(),prior);assert.deepEqual(draws,[]);assert.equal(root.sent.length,sentCount);assert.equal(packets.length,callCount);
 root.client.emit('interactionCreate',review);await root.root.drain();
 if(mode==='lost'){
  assert.equal(f.rules.readIncomingDeathReview('c',ref),null);
  assert.equal(root.sent.length,sentCount);
 }else{
  assert.equal(f.rules.readIncomingDeathReview('c',ref).status,'reviewed');
  assert.ok(root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.flatMap(r=>r.components).some(b=>b.label==='Avoid Death')));
 }
 assert.deepEqual(before(),prior);assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);

});
