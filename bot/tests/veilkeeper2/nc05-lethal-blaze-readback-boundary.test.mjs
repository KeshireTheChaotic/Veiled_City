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
for(const mode of ['blaze'])test('NC5 registered lethal Blaze terminal readback and audience recovery '+mode,async t=>{
 const avoid=mode!=='risk',closureFault=mode==='avoid-closure-fault',priorWithdrawal=mode==='avoid-withdrawn';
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
 const faces=[];root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next);assert.equal(sides,next[0]);draws.push(sides);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='terminal_blaze_consequence'){assert.equal(c.originalDeclaration,'I strike the emergency bell with my fist.');assert.equal(c.deathCommitted,true);assert.equal(c.automatic,true);return {text:'The emergency bell rings. Your character dies.',materialClaims:[{segment:0,kind:'mechanical_result',excerpt:'Your character dies.',receipt:c.committedReceipts.find(r=>r.effect==='death')}]};}
  if(c.purpose==='native_intent_adjudication'){
   if(c.options.some(v=>v.kind==='blaze.final_action')){assert.deepEqual(c.options.map(v=>v.kind),['blaze.final_action']);return {text:JSON.stringify({decision:'resolve',option:c.options[0].index,declaration:c.utterance,distance:null,bands:[]})};}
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
 assert.equal(life.defenses.armorSlots.current,6);assert.equal(life.defenses.hp.current,6);assert.equal(life.life.stress.current,6);assert.equal(life.hope.hope,3);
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
 assert.equal(f.rules.readLethalPeerClosure(saved.request),null);
 const press=async(msg,label,id,user='u2')=>{const b=msg.components.flatMap(r=>r.components).find(b=>b.label===label);assert.ok(b,label);const e={...click,id,user:{id:user,bot:false},message:msg,customId:b.custom_id,createdTimestamp:22000};root.client.emit('interactionCreate',e);await root.root.drain();return e;};
 await press(deathNotice,'I reviewed these risks','nc2-lethal-wrong','u');assert.equal(f.rules.readIncomingDeathReview('c',ref),null);
 root.errors.length=0;
 await press(deathNotice,'I reviewed these risks','nc2-lethal-review');assert.deepEqual(root.errors,[]);
 const choices=root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.flatMap(r=>r.components).some(b=>b.label==='Avoid Death'));assert.ok(choices);
 const chosen=await press(choices,'Blaze of Glory','nc6-lethal-blaze-choice');
 assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[]);
 const pending=f.rules.readIncomingDeathOutcome('c',ref);
 assert.equal(pending.status,'awaiting_final_action');assert.equal(pending.after.life.deathState.status,'blaze_pending');
 assert.equal(f.rules.readLethalPeerClosure(saved.request),null);assert.equal(f.rules.readIncomingBlazeCritical('c',ref),null);
 const declaration={id:'nc6-lethal-blaze-final',guildId:'c',channelId:'private-pc2',author:{id:'u2',bot:false},content:'I strike the emergency bell with my fist.',webhookId:null,system:false};
 const channel=await root.guild.channels.fetch('private-pc2'),fetch=channel.messages.fetch;
 channel.messages.fetch=async args=>args.message===declaration.id?declaration:fetch(args);
 f.restart();const closureDb=new DatabaseSync(join(root.directory,'actions.sqlite'));try{closureDb.exec("CREATE TRIGGER nc5_blaze_closure_fault BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_lethal_peer_preparation_closure' BEGIN SELECT RAISE(ABORT,'nc5 Blaze closure fault'); END");}finally{closureDb.close();}
 root.client.emit('messageCreate',declaration);await root.root.drain();
 const finalRef='source:'+hash(['c',declaration.id,'pc2']);
 const death=f.rules.readIncomingDeathOutcome('c',ref),critical=f.rules.readIncomingBlazeCritical('c',ref),approval=f.rules.readIncomingBlazeApproval('c',ref),closure=f.rules.readLethalPeerClosure(saved.request);
 const journal=f.turns.inspectNative('c',finalRef);
 console.log('NC6_LETHAL_BLAZE',JSON.stringify({status:death?.status,life:death?.after?.life?.deathState?.status,closure:!!closure,errors:root.errors,journal:journal?.status,authorization:journal?.data?.authorization?.kind,terminalPackets:packets.filter(p=>p.purpose==='terminal_blaze_consequence').length,draws}));
 assert.equal(death.status,'resolved');assert.equal(death.after.life.deathState.status,'dead');assert.equal(death.blazeFinal.effectsCommitted,true);assert.equal(critical.duality,'Critical');assert.equal(critical.total,null);assert.equal(approval.status,'consumed');
 assert.deepEqual(draws,[]);assert.equal(root.errors.length,1);assert.match(JSON.stringify(root.errors),/nc5 Blaze closure fault/);assert.equal(closure,null);root.errors.length=0;assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,6);assert.deepEqual(f.rules.readPcLife('c','pc'),initial.attacker);assert.deepEqual(f.rules.fear.readPool('c'),initial.fear);
 assert.equal(packets.filter(p=>p.purpose==='terminal_blaze_consequence').length,1);
 assert.equal(journal.status,'published');assert.equal(journal.data.authorization.kind,'narrative');
 assert.ok(root.sent.some(m=>m.channelId==='private-pc2'&&m.content==='The emergency bell rings. Your character dies.'));
 assert.equal(root.sent.slice(sent).filter(m=>m.channelId==='private').length,1);
 assert.throws(()=>f.rules.previewPcAttack(saved.request,f.options),/death interruption requires fresh adjudication/);
 const final=before(),finalSends=root.sent.length,finalCalls=packets.length,finalReplies=root.replies.length;
 const closureRecoveryDb=new DatabaseSync(join(root.directory,'actions.sqlite'));try{closureRecoveryDb.exec('DROP TRIGGER nc5_blaze_closure_fault');}finally{closureRecoveryDb.close();}
 const terminalMessage=root.sent.find(m=>m.channelId==='private-pc2'&&m.content==='The emergency bell rings. Your character dies.');assert.ok(terminalMessage);
 const correctFetch=channel.messages.fetch;channel.messages.fetch=async args=>{const m=await correctFetch(args);return args.message===terminalMessage.id?{...m,content:'Altered terminal message.'}:m;};
 f.restart();root.client.emit('messageCreate',declaration);await root.root.drain();
 assert.equal(f.rules.readLethalPeerClosure(saved.request),null);assert.match(JSON.stringify(root.errors),/Exact lethal Blaze terminal delivery required/);root.errors.length=0;
 assert.deepEqual(before(),final);assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readIncomingDeathOutcome('c',ref),death);assert.equal(root.sent.length,finalSends);assert.equal(packets.length,finalCalls);assert.equal(root.replies.length,finalReplies);channel.messages.fetch=correctFetch;
 const correctPermissions=channel.permissionsFor;channel.permissionsFor=who=>correctPermissions((typeof who==='string'?who:who?.id)==='u'?'u2':who);
 f.restart();root.client.emit('messageCreate',declaration);await root.root.drain();
 assert.equal(f.rules.readLethalPeerClosure(saved.request),null);assert.ok(root.errors.length);root.errors.length=0;assert.deepEqual(before(),final);assert.deepEqual(draws,[]);assert.equal(root.sent.length,finalSends);assert.equal(packets.length,finalCalls);assert.equal(root.replies.length,finalReplies);channel.permissionsFor=correctPermissions;
 f.restart();root.client.emit('messageCreate',declaration);root.client.emit('interactionCreate',chosen);await root.root.drain();
 assert.deepEqual(before(),final);assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readIncomingDeathOutcome('c',ref),death);assert.equal(root.sent.length,finalSends);assert.equal(packets.length,finalCalls);assert.equal(root.replies.length,finalReplies);
 const recovered=f.rules.readLethalPeerClosure(saved.request);assert.ok(recovered,'Exact final declaration replay must recover missing terminal closure');assert.deepEqual(root.errors,[]);
 assert.equal(recovered.deathHash,hash(death));assert.equal(recovered.paymentHash,hash(receipt));assert.equal(recovered.reason,'original_target_untargetable');assert.equal(recovered.requiresFreshDeclaration,true);
 f.restart();root.client.emit('messageCreate',declaration);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(f.rules.readLethalPeerClosure(saved.request),recovered);assert.deepEqual(before(),final);assert.deepEqual(draws,[]);assert.equal(root.sent.length,finalSends);assert.equal(packets.length,finalCalls);assert.equal(root.replies.length,finalReplies);
});