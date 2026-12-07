import test from 'node:test';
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
for(const mode of ['shifting','timeslowing'])test('NC2 conversational peer execution '+mode,async t=>{
 const pc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Defender',data:{level:mode==='timeslowing'?8:2,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:mode==='timeslowing'?7:4},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:mode==='timeslowing'?{major:21,severe:44}:{major:11,severe:22},inventory:[{...inventoryExchangeCatalog(mode==='timeslowing'?'Dunamis Silkchain':'Runetan Floating Armor'),id:'canonical-shifting',equipped:true}]}};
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
 const faces=mode==='timeslowing'?[[4,4],[12,9],[12,4]]:[[12,12],[12,6],[6,4],[8,5]];root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next);assert.equal(sides,next[0]);draws.push(sides);return next[1];};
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



 root.client.emit('interactionCreate',click);await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id),receipt=f.rules.readPeerPreAttackPayment(saved.request);
 assert.ok(plan);assert.ok(receipt);assert.equal(receipt.choice.id,click.id);assert.equal(receipt.preparation.receiptRef,dep.receiptRef);assert.equal(receipt.preparation.receiptHash,dep.receiptHash);assert.equal(receipt.preparation.offerHash,hash(saved));
 assert.equal(plan.prospectiveRequest.difficulty,mode==='timeslowing'?16:12);assert.equal(plan.prospectiveRequest.disadvantage,mode==='timeslowing'?0:1);
 assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,1);assert.deepEqual(f.rules.readPcLife('c','pc'),initial.attacker);
 assert.equal(f.rules.read('c',plan.prospectiveRequest.id).status,'awaiting_player_roll');
 assert.equal(deliveredFeaturePreparation(f.rules,f.turns,'c',plan.prospectiveRequest.id),true);
 assert.deepEqual(f.turns.inspectNative('c',source.id),turn);
 const rollId=plan.prospectiveRequest.id,rollNotice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+rollId)));
 assert.ok(rollNotice);rollNotice.createdTimestamp=10000;assert.equal(rollNotice.channelId,'private');assert.doesNotMatch(rollNotice.content,/Runetan|Dunamis|canonical-shifting|reviewHash|drawHash|ownerUserId/);
 assert.deepEqual(draws,mode==='timeslowing'?[4]:[]);
 const paid=before(),paidCount=root.sent.length,paidCalls=packets.length;
 f.restart();
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);assert.equal(deliveredFeaturePreparation(f.rules,f.turns,'c',rollId),true);
 root.client.emit('messageCreate',message);await root.root.drain();assert.equal(root.sent.length,paidCount);assert.equal(packets.length,paidCalls);assert.deepEqual(before(),paid);
 root.errors.length=0;
 const roll={...click,id:'nc2-conversation-original-roll',channelId:'private',user:{id:'u',bot:false},message:rollNotice,customId:'vk2roll:'+rollId};
 root.client.emit('interactionCreate',roll);await root.root.drain();assert.deepEqual(root.errors,[]);
 const result=f.rules.readActionRollSettlement('c',rollId);
 assert.equal(result.playerGainsSuppressed,true);assert.equal(result.effects.hopeGain,0);
 if(mode==='timeslowing'){
  assert.equal(result.evidence.result.total,15);assert.equal(result.evidence.result.success,false);
  assert.deepEqual(draws,[4,12,12]);assert.equal(f.rules.readPeerHit('c',rollId),null);
  assert.equal(f.rules.read('c',rollId).status,'resolved');assert.ok(f.rules.readGmRollConsequence('c',rollId));
  assert.equal(packets.filter(p=>p.purpose==='post_roll_gm_move').length,1);
  assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,1);
 }else{
  assert.equal(result.evidence.result.success,true);assert.deepEqual(draws,[12,12,6,8]);assert.ok(f.rules.readPeerHit('c',rollId));
  const damageNotice=root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id.endsWith(':noarmor'))));
  assert.ok(damageNotice);const damage={...click,id:'nc2-conversation-damage',message:damageNotice,customId:damageNotice.components.flatMap(r=>r.components).find(b=>b.custom_id.endsWith(':noarmor')).custom_id,createdTimestamp:26000};
  root.client.emit('interactionCreate',damage);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.equal(f.rules.read('c',rollId).status,'resolved');assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,2);
 }
 assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,1);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);
 const final=before(),finalCount=root.sent.length,finalCalls=packets.length,finalDraws=[...draws];f.restart();
 root.client.emit('interactionCreate',roll);await root.root.drain();
 assert.deepEqual(before(),final);assert.deepEqual(draws,finalDraws);assert.equal(root.sent.length,finalCount);assert.equal(packets.length,finalCalls);

});
