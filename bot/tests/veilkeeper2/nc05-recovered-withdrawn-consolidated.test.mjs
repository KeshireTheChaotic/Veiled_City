import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {deliveredPeerPreparation} from '../../src/v2/native-feature-preparation-authority.js';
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
for(const mode of ['miss'])test('NC7 recovered activated attack owner withdrawal',async t=>{
 const pc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Defender',data:{level:5,proficiency:1,resources:{hp:{current:5,max:6},armor:{current:4,max:6},stress:{current:6,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:22,severe:48},inventory:[{...inventoryExchangeCatalog('Runes of Fortification'),id:'canonical-armor',equipped:true},{...inventoryExchangeCatalog('Buckler'),id:'canonical-buckler',equipped:true}]}};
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
 const faces=[[12,8],[12,8],...(mode==='hit'?[[12,9],[12,6],[8,5]]:[[12,5],[12,4]])];root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next);assert.equal(sides,next[0]);draws.push(sides);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));

  if(c.purpose==='native_recovered_peer_adjudication'){
   assert.equal(c.visibility,'gm_private');assert.equal(c.declaration,source.text);assert.equal(c.weapon,'Arc Wand');assert.deepEqual(c.qualifiedModifier,{difficulty:13,advantage:0,disadvantage:0});
   if(mode==='drift')root.channel.permissionsFor=()=>({has:()=>false});
   return {text:JSON.stringify({decision:mode==='defer'?'defer':'retain'})};
  }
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
  if(c.native_intent_resolution&&c.native_intent_resolution.status!=='not_applicable'&&c.native_intent_resolution.receipt?.source_ref===source.id){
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
 const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
 try{
  if(mode==='fault')db.exec("CREATE TRIGGER nc2_lethal_abort BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'incoming-death:peer-pre-attack-death:%' BEGIN SELECT RAISE(ABORT,'nc2 death eligibility fault'); END");
  root.client.emit('interactionCreate',click);await root.root.drain();
 }finally{db.close();}
 const ref='peer-pre-attack-death:'+hash(['c',source.id]),receipt=f.rules.readPeerPreAttackPayment(saved.request);
 assert.deepEqual(draws,[]);
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 assert.deepEqual(f.rules.readPcLife('c','pc'),initial.attacker);
 assert.deepEqual(f.rules.fear.readPool('c'),initial.fear);
 assert.equal(root.sent.some(m=>m.components?.flatMap(r=>r.components).some(b=>b.custom_id.startsWith('vk2roll:'))),false);
 if(mode==='fault'){
  assert.equal(receipt,null);assert.equal(f.rules.readIncomingDamage('c',ref),null);assert.equal(f.rules.readIncomingDeath('c',ref),null);
  assert.deepEqual(before(),initial);assert.ok(root.errors.length>0);
  const count=root.sent.length;f.restart();root.client.emit('interactionCreate',click);await root.root.drain();
  assert.deepEqual(before(),initial);assert.deepEqual(draws,[]);assert.equal(root.sent.length,count);return;
 }
 assert.deepEqual(root.errors,[]);
 assert.equal(receipt.deathRef,ref);assert.equal(receipt.modifier,null);assert.equal(receipt.payment.deathChoiceRequired,true);
 assert.equal(receipt.choice.id,click.id);assert.equal(receipt.payment.markEffects.hopeGain,0);
 const life=f.rules.readPcLife('c','pc2'),cause=f.rules.readIncomingDamage('c',ref),eligible=f.rules.readIncomingDeath('c',ref);
 assert.equal(life.defenses.armorSlots.current,5);assert.equal(life.defenses.hp.current,6);assert.equal(life.life.stress.current,6);assert.equal(life.hope.hope,3);
 assert.equal(cause.attack.sourceRef,receipt.choice.sourceRef);assert.equal(cause.attack.ownerUserId,'u2');assert.equal(cause.outcome.hpMarks,1);assert.equal(eligible.id,'incoming-death:'+ref);assert.equal(eligible.actorId,'pc2');assert.equal(eligible.status,'awaiting_owner');
 const deathNotice=root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.flatMap(r=>r.components).some(b=>b.label==='I reviewed these risks'));
 assert.ok(deathNotice,JSON.stringify(root.sent.slice(sent)));
 assert.equal(root.sent.slice(sent).filter(m=>m.channelId==='private').length,1);
 const deathCount=root.sent.length,callCount=packets.length;f.restart();
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);
 assert.throws(()=>f.rules.previewPcAttack(saved.request,f.options),/death interruption requires fresh adjudication/);
 assert.throws(()=>f.rules.previewPcAttack({...saved.request,npcId:'other'},f.options),/death interruption requires fresh adjudication/);
 root.client.emit('interactionCreate',click);await root.root.drain();
 assert.deepEqual(f.rules.readPcLife('c','pc2'),life);assert.deepEqual(draws,[]);assert.equal(root.sent.length,deathCount);assert.equal(packets.length,callCount);
 assert.equal(f.rules.inspectRecoveredLethalPeerPreparation('c',source.id,{...f.options,knowledgeStore:root.root.knowledgeStore,turnStore:f.turns}),null);
 const press=async(msg,label,id,user='u2')=>{const b=msg.components.flatMap(r=>r.components).find(b=>b.label===label);assert.ok(b,label);const e={...click,id,user:{id:user,bot:false},message:msg,customId:b.custom_id,createdTimestamp:22000};root.client.emit('interactionCreate',e);await root.root.drain();return e;};
 await press(deathNotice,'I reviewed these risks','nc2-lethal-wrong','u');assert.equal(f.rules.readIncomingDeathReview('c',ref),null);
 root.errors.length=0;
 await press(deathNotice,'I reviewed these risks','nc2-lethal-review');assert.deepEqual(root.errors,[]);
 const choices=root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.flatMap(r=>r.components).some(b=>b.label==='Avoid Death'));assert.ok(choices);
 const chosen=await press(choices,'Risk It All','nc2-lethal-choice');assert.deepEqual(root.errors,[]);
 assert.deepEqual(draws,[12,12]);const death=f.rules.readIncomingDeathOutcome('c',ref);
 assert.equal(death.status,'resolved');assert.equal(death.result,'recovered');assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,0);assert.equal(f.rules.readPcLife('c','pc2').life.stress.current,0);assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,5);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 assert.throws(()=>f.rules.previewPcAttack(saved.request,f.options),/death interruption requires fresh adjudication/);
 const final=before(),finalCount=root.sent.length,finalCalls=packets.length;f.restart();root.client.emit('interactionCreate',chosen);await root.root.drain();
 assert.deepEqual(before(),final);assert.deepEqual(draws,[12,12]);assert.deepEqual(f.rules.readIncomingDeathOutcome('c',ref),death);assert.equal(root.sent.length,finalCount);assert.equal(packets.length,finalCalls);



 const state=before(),liveSends=root.sent.length,liveCalls=packets.length;
 const opts={...f.options,knowledgeStore:root.root.knowledgeStore,turnStore:f.turns};
 const evidence=f.rules.inspectRecoveredLethalPeerPreparation('c',source.id,opts);
 assert.equal(evidence.modifier.difficulty,13);
 const command=(id,user='u2',channel='private-pc2')=>({id,client:root.client,guildId:'c',channelId:channel,user:{id:user,bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'defense-reconcile',getString:()=>q},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 const unchanged=()=>{assert.deepEqual(before(),state);assert.deepEqual(draws,[12,12]);assert.equal(root.sent.length,liveSends);assert.equal(packets.length,liveCalls);assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);assert.deepEqual(f.rules.readIncomingDeathOutcome('c',ref),death);};
 f.restart();root.client.emit('interactionCreate',command('nc2-recovered-foreign','u','private'));await root.root.drain();unchanged();
 for(const channel of [root.channel,await root.guild.channels.fetch('private-pc2')]){
  const permissions=channel.permissionsFor;
  channel.permissionsFor=()=>({has:()=>false});
  root.errors.length=0;
  try{root.client.emit('interactionCreate',command('nc2-recovered-live-denied-'+channel.id));await root.root.drain();assert.ok(root.errors.length>0);assert.doesNotMatch(root.replies.at(-1).content,/Your recorded defense is verified/);unchanged();}
  finally{channel.permissionsFor=permissions;}
 }
 const row=f.turns.inspectNative('c',source.id),part=row.data.deliveredParts[0],fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async args=>{const m=await fetch(args);return args.message===part.messageId?{...m,content:'Changed delivered text'}:m;};
 root.errors.length=0;
 try{root.client.emit('interactionCreate',command('nc2-recovered-delivery-denied'));await root.root.drain();assert.ok(root.errors.length>0);unchanged();}
 finally{root.channel.messages.fetch=fetch;}
 root.errors.length=0;



 const arb='gm-roll-arbitration:'+hash(['c',q]),read=()=>root.root.knowledgeStore.proposal('c',arb),selection=()=>root.root.knowledgeStore.proposal('c',arb+':selection');
 const recovery=command('nc2-recovered-activation-first');
 root.client.emit('interactionCreate',recovery);await root.root.drain();
 assert.deepEqual(root.errors,[],JSON.stringify(root.replies));
 const claim=read(),decision=selection(),plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);
 assert.ok(claim);assert.equal(decision.decision,'retain');assert.ok(plan);assert.ok(plan.recoveredPeerEvidence);
 assert.equal(hash(plan.recoveredPeerEvidence),claim.evidenceHash);
 assert.equal(plan.prospectiveRequest.difficulty,13);assert.deepEqual(plan.input,{...saved.planInput,difficulty:13});
 const rollId=plan.prospectiveRequest.id,binding=f.rules.readNativeOwnerActionRollBinding('c',rollId);
 assert.equal(binding.planHash,hash(plan));assert.equal(f.rules.read('c',rollId).status,'awaiting_player_roll');
 assert.ok(deliveredPeerPreparation(f.rules,f.turns,'c',plan));
 const rollNotice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+rollId)));
 assert.ok(rollNotice);rollNotice.createdTimestamp=10000;assert.equal(rollNotice.channelId,'private');
 assert.doesNotMatch(rollNotice.content,/Runes of Fortification|Buckler|reviewHash|deathRef|ownerUserId|pc2|u2/);
 assert.deepEqual(draws,[12,12]);assert.deepEqual(f.rules.readPcLife('c','pc'),state.attacker);assert.deepEqual(f.rules.readPcLife('c','pc2'),state.defender);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);
 assert.throws(()=>f.rules.drawNativeOwnerActionRoll('c',rollId,{}, {...f.options,rng:()=>{throw Error('unexpected entropy');}}),/Live recovered peer roll authority required/);
 const paid=before(),paidCount=root.sent.length,paidCalls=packets.length;
 f.restart();root.client.emit('interactionCreate',command('nc2-recovered-activation-repeat'));await root.root.drain();
 assert.deepEqual(root.errors,[],JSON.stringify(root.replies));assert.deepEqual(before(),paid);
 assert.equal(root.sent.length,paidCount);assert.equal(packets.length,paidCalls);assert.deepEqual(draws,[12,12]);
 const roll={...click,id:'nc2-recovered-owner-roll',channelId:'private',user:{id:'u',bot:false},message:rollNotice,customId:'vk2roll:'+rollId};

 const withdraw=(id,user='u',channelId='private')=>({...command(id,user,channelId),options:{getSubcommand:()=> 'withdraw',getString:()=>rollId}});
 const all=()=>({life:before(),action:f.rules.read('c',rollId),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id),binding:f.rules.readNativeOwnerActionRollBinding('c',rollId),payment:f.rules.readPeerPreAttackPayment(saved.request),death:f.rules.readIncomingDeathOutcome('c',ref),dice:f.rules.rolls.readDiceAttempt('c',rollId),settlement:f.rules.readActionRollSettlement('c',rollId)});
 const active=all(),sentBefore=root.sent.length,callsBefore=packets.length;
 root.client.emit('interactionCreate',withdraw('nc7-foreign-withdraw','u2','private-pc2'));await root.root.drain();
 assert.deepEqual(all(),active);assert.deepEqual(draws,[12,12]);assert.equal(root.sent.length,sentBefore);assert.equal(packets.length,callsBefore);
 console.log('NC7_CHECK foreign_withdraw_no_effect');
 root.errors.length=0;
 const w=withdraw('nc7-owner-withdraw');
 root.client.emit('interactionCreate',w);await root.root.drain();
 assert.deepEqual(root.errors,[],JSON.stringify(root.replies));
 const terminal=all();
 assert.equal(terminal.action.status,'cancelled');assert.equal(terminal.action.effectsCommitted,false);
 assert.deepEqual(terminal.life,active.life);assert.deepEqual(terminal.plan,active.plan);assert.deepEqual(terminal.binding,active.binding);
 assert.deepEqual(terminal.payment,receipt);assert.deepEqual(terminal.death,death);assert.equal(terminal.dice,null);assert.equal(terminal.settlement,null);
 assert.deepEqual(draws,[12,12]);assert.equal(root.sent.length,sentBefore);assert.equal(packets.length,callsBefore);
 console.log('NC7_CHECK owner_withdraw_preserves_paid_consequences');
 const ir=openInteractionReceipts(join(root.directory,'interactions.sqlite'));let wReceipt;try{wReceipt=ir.read(w.id);assert.equal(wReceipt.processing,'committed');assert.equal(wReceipt.reply,'delivered');}finally{ir.close();}
 const deliveryCount=root.sent.length,providerCount=packets.length,terminalHash=hash(terminal);
 f.restart();assert.deepEqual(all(),terminal);
 root.client.emit('interactionCreate',w);await root.root.drain();
 assert.deepEqual(all(),terminal);assert.equal(root.sent.length,deliveryCount);assert.equal(packets.length,providerCount);assert.deepEqual(draws,[12,12]);
 const ir2=openInteractionReceipts(join(root.directory,'interactions.sqlite'));try{assert.deepEqual(ir2.read(w.id),wReceipt);}finally{ir2.close();}
 console.log('NC7_CHECK withdrawal_cold_replay_exact');
 root.errors.length=0;
 root.client.emit('interactionCreate',roll);await root.root.drain();
 assert.deepEqual(all(),terminal);assert.equal(root.sent.length,deliveryCount);assert.equal(packets.length,providerCount);assert.deepEqual(draws,[12,12]);
 assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/original action is withdrawn/i);assert.doesNotMatch(root.replies.at(-1).content,/reconciliation|fresh adjudication|Buckler|pc2|u2/);
 console.log('NC7_CHECK stale_roll_inert',JSON.stringify(root.errors.map(e=>({stage:e.stage,error:e.error??e.message??null}))));
 root.errors.length=0;
 root.client.emit('interactionCreate',command('nc7-defender-reconcile-after-withdrawal'));await root.root.drain();
 assert.deepEqual(all(),terminal);assert.equal(root.sent.length,deliveryCount);assert.equal(packets.length,providerCount);assert.deepEqual(draws,[12,12]);
 assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/original attack is withdrawn/i);assert.doesNotMatch(root.replies.at(-1).content,/reconciliation|fresh adjudication|Arc Wand|pc2|u2/);
 console.log('NC7_CHECK defender_reconcile_cannot_reactivate',JSON.stringify(root.errors.map(e=>({stage:e.stage,error:e.error??e.message??null}))));
 const finalReplyCount=root.replies.length;
 f.restart();root.client.emit('interactionCreate',roll);await root.root.drain();
 assert.equal(root.replies.length,finalReplyCount);
 assert.deepEqual(root.errors,[]);
 const channel=await root.guild.channels.fetch('private-pc2'),permissions=channel.permissionsFor;
 channel.permissionsFor=()=>({has:()=>false});
 try{
  root.client.emit('interactionCreate',command('nc2-terminal-defender-denied'));await root.root.drain();
  assert.ok(root.errors.length>0);assert.doesNotMatch(root.replies.at(-1).content,/original attack is withdrawn/i);
 }finally{channel.permissionsFor=permissions;}
 root.errors.length=0;
 const deniedAttacker=root.channel.permissionsFor;root.channel.permissionsFor=()=>({has:()=>false});
 try{
  root.client.emit('interactionCreate',{...roll,id:'nc2-terminal-attacker-denied'});await root.root.drain();
  assert.ok(root.errors.length>0);assert.doesNotMatch(root.replies.at(-1).content,/original action is withdrawn/i);
 }finally{root.channel.permissionsFor=deniedAttacker;}
 root.errors.length=0;
 f.restart();const terminalRecovery=command('nc2-terminal-defender-recovery');
 root.client.emit('interactionCreate',terminalRecovery);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/original attack is withdrawn/i);
 const replyCount=root.replies.length;
 f.restart();root.client.emit('interactionCreate',terminalRecovery);await root.root.drain();
 assert.equal(root.replies.length,replyCount);
 assert.deepEqual(root.errors,[]);
 assert.deepEqual(draws,[12,12]);assert.equal(root.sent.length,deliveryCount);assert.equal(packets.length,providerCount);
 const replayReplies=root.replies.length;f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.replies.length,replayReplies);assert.deepEqual(draws,[12,12]);assert.equal(root.sent.length,deliveryCount);assert.equal(packets.length,providerCount);
 assert.equal(hash(all()),terminalHash);
 console.log('NC7_WITHDRAWAL_RESULT',JSON.stringify({status:terminal.action.status,paidArmor:terminal.life.defender.defenses.armorSlots.current,death:terminal.death.result,drawSides:draws,newAttackDice:0,newSends:0,newProviderCalls:0,withdrawalReceiptHash:hash(wReceipt),terminalHash,actualRequests:0,actualProviderCalls:0}));
});
