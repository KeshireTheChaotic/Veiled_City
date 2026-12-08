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
for(const mode of ['prompt_fault'])test('NC2 lethal Armor replay identity '+mode,async t=>{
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
 const faces=[[12,8],[12,8]];root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next);assert.equal(sides,next[0]);draws.push(sides);return next[1];};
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
 const db=new DatabaseSync(join(root.directory,'prompts.sqlite'));
 try{db.exec("CREATE TRIGGER nc6_death_prompt_abort BEFORE INSERT ON vk3_death_prompts BEGIN SELECT RAISE(ABORT,'NC6 death prompt fault'); END");}finally{db.close();}
 root.client.emit('interactionCreate',click);await root.root.drain();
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
 assert.ok(root.errors.some(e=>e.message.includes('NC6 death prompt fault')),JSON.stringify(root.errors));
 assert.ok(root.replies.some(r=>r.content?.includes('Your private death controls need recovery')&&r.content.includes('The original attack remains held.')),JSON.stringify(root.replies));
 assert.equal(root.sent.some(m=>m.channelId==='private-pc2'&&m.components?.flatMap(r=>r.components).some(b=>b.label==='I reviewed these risks')),false);
 assert.equal(receipt.deathRef,ref);assert.equal(receipt.modifier,null);assert.equal(receipt.payment.deathChoiceRequired,true);
 assert.equal(receipt.choice.id,click.id);assert.equal(receipt.payment.markEffects.hopeGain,0);
 const life=f.rules.readPcLife('c','pc2'),cause=f.rules.readIncomingDamage('c',ref),eligible=f.rules.readIncomingDeath('c',ref);
 assert.equal(life.defenses.armorSlots.current,6);assert.equal(life.defenses.hp.current,6);assert.equal(life.life.stress.current,6);assert.equal(life.hope.hope,3);
 assert.equal(cause.attack.sourceRef,receipt.choice.sourceRef);assert.equal(cause.attack.ownerUserId,'u2');assert.equal(cause.outcome.hpMarks,1);assert.equal(eligible.id,'incoming-death:'+ref);assert.equal(eligible.actorId,'pc2');assert.equal(eligible.status,'awaiting_owner');
 const held=before(),heldCount=root.sent.length,heldCalls=packets.length,heldReplies=root.replies.length;
 const clearDb=new DatabaseSync(join(root.directory,'prompts.sqlite'));
 try{clearDb.exec('DROP TRIGGER nc6_death_prompt_abort');}finally{clearDb.close();}
 root.errors.length=0;f.restart();root.client.emit('interactionCreate',click);await root.root.drain();
 assert.deepEqual(before(),held);assert.deepEqual(draws,[]);assert.equal(root.sent.length,heldCount);assert.equal(packets.length,heldCalls);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);
 const replayReplies=root.replies.length, replayErrors=structuredClone(root.errors);console.log("NC6_LETHAL_REPLAY",JSON.stringify({before:heldReplies,after:replayReplies,errors:replayErrors}));root.errors.length=0;
 const recover={id:'nc6-lethal-recover-command',client:root.client,guildId:'c',channelId:'private-pc2',user:{id:'u2',bot:false},commandName:'vc-player',options:{getSubcommand:()=> 'death-review',getString:()=> 'incoming-death:'+ref},isChatInputCommand:()=>true,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',recover);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,heldCount+1);assert.equal(packets.length,heldCalls);assert.deepEqual(draws,[]);assert.deepEqual(before(),held);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);assert.ok(root.replies.some(r=>r.content==='Your private death controls are available.'));
 const deathNotice=root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.flatMap(r=>r.components).some(b=>b.label==='I reviewed these risks'));
 assert.ok(deathNotice,JSON.stringify(root.sent.slice(sent)));
 assert.equal(root.sent.slice(sent).filter(m=>m.channelId==='private').length,1);
 const deathCount=root.sent.length,callCount=packets.length;f.restart();
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);
 assert.throws(()=>f.rules.previewPcAttack(saved.request,f.options),/death interruption requires fresh adjudication/);
 assert.throws(()=>f.rules.previewPcAttack({...saved.request,npcId:'other'},f.options),/death interruption requires fresh adjudication/);
 root.client.emit('interactionCreate',click);await root.root.drain();
 assert.deepEqual(f.rules.readPcLife('c','pc2'),life);assert.deepEqual(draws,[]);assert.equal(root.sent.length,deathCount);assert.equal(packets.length,callCount);
 const press=async(msg,label,id,user='u2')=>{const b=msg.components.flatMap(r=>r.components).find(b=>b.label===label);assert.ok(b,label);const e={...click,id,user:{id:user,bot:false},message:msg,customId:b.custom_id,createdTimestamp:22000};root.client.emit('interactionCreate',e);await root.root.drain();return e;};
 await press(deathNotice,'I reviewed these risks','nc2-lethal-wrong','u');assert.equal(f.rules.readIncomingDeathReview('c',ref),null);
 root.errors.length=0;
 await press(deathNotice,'I reviewed these risks','nc2-lethal-review');assert.deepEqual(root.errors,[]);
 const choices=root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.flatMap(r=>r.components).some(b=>b.label==='Risk It All'));assert.ok(choices);
 const chosen=await press(choices,'Risk It All','nc2-lethal-choice');assert.deepEqual(root.errors,[]);
 assert.deepEqual(draws,[12,12]);const death=f.rules.readIncomingDeathOutcome('c',ref);
 assert.equal(death.status,'resolved');assert.equal(death.result,'recovered');assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,0);assert.equal(f.rules.readPcLife('c','pc2').life.stress.current,0);assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,6);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 assert.throws(()=>f.rules.previewPcAttack(saved.request,f.options),/death interruption requires fresh adjudication/);
 const final=before(),finalCount=root.sent.length,finalCalls=packets.length;f.restart();root.client.emit('interactionCreate',chosen);await root.root.drain();
 assert.deepEqual(before(),final);assert.deepEqual(draws,[12,12]);assert.deepEqual(f.rules.readIncomingDeathOutcome('c',ref),death);assert.equal(root.sent.length,finalCount);assert.equal(packets.length,finalCalls);console.log("NC6_DEATH_PROMPT_RECOVERED",JSON.stringify({status:death.status,result:death.result,draws,replyDelta:replayReplies-heldReplies}));assert.equal(replayReplies,heldReplies,"Committed lethal Armor replay must not attempt another reply");assert.deepEqual(replayErrors,[]);

 // A different identity, token, or interaction must not be mistaken for
 // a committed historical delivery. No stale choice authorizes a new effect.
 const snapshots=()=>{
  const db=new DatabaseSync(join(root.directory,'interactions.sqlite')),ds=new DatabaseSync(join(root.directory,'decisions.sqlite'));
  try{return {transport:db.prepare('SELECT data FROM vk3_native_interactions WHERE id=?').get(click.id),decision:ds.prepare('SELECT data FROM vk3_component_decisions WHERE id=?').get(click.id)};}finally{db.close();ds.close();}
 };
 const original=snapshots(),replyCount=root.replies.length;
 const other=notice.components.flatMap(r=>r.components).find(b=>b.custom_id.endsWith(':confirm'));assert.ok(other);
 for(const changed of [{...click,user:{id:'u',bot:false},channelId:'private'},{...click,customId:other.custom_id},{...click,id:'nc2-lethal-new-stale-choice'}]){
  f.restart();root.errors.length=0;root.client.emit('interactionCreate',changed);await root.root.drain();
  assert.ok(root.errors.length>0);
  assert.deepEqual(snapshots(),original);assert.deepEqual(before(),final);assert.deepEqual(draws,[12,12]);
  assert.deepEqual(f.rules.readPeerPreAttackPayment(saved.request),receipt);assert.deepEqual(f.rules.readIncomingDeathOutcome('c',ref),death);
  assert.equal(root.sent.length,finalCount);assert.equal(packets.length,finalCalls);
 }
 assert.ok(root.replies.length>replyCount);
 const db2=new DatabaseSync(join(root.directory,'interactions.sqlite')),ds2=new DatabaseSync(join(root.directory,'decisions.sqlite'));
 try{assert.equal(db2.prepare('SELECT data FROM vk3_native_interactions WHERE id=?').get('nc2-lethal-new-stale-choice'),undefined);assert.equal(ds2.prepare('SELECT data FROM vk3_component_decisions WHERE id=?').get('nc2-lethal-new-stale-choice'),undefined);}finally{db2.close();ds2.close();}
 f.restart();root.errors.length=0;const replyAfter=root.replies.length;root.client.emit('interactionCreate',click);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(root.replies.length,replyAfter);assert.deepEqual(snapshots(),original);

});
