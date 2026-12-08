import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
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
for(const mode of ['success'])test('NC2 registered Timeslowing attack miss '+mode,async t=>{
 const decision='prearmor';
 const pc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Defender',data:{level:8,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:2,max:7},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:21,severe:44},inventory:[{...inventoryExchangeCatalog('Dunamis Silkchain'),id:'canonical-timeslowing',equipped:true}]}};
 const f=await nativeFeatureUseFixture(t,{extraPc:pc,pcOnly:true,level:8,initialRange:'Melee'}),root=f.f;
 const old=root.repository.getCharacter,item={...inventoryExchangeCatalog('Arc Wand'),id:'canonical-wand',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Presence:2},proficiency:1};return c;};
 const source=await f.authoredSource('pc','I strike the figure with my Arc Wand.');
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const weapon=sheetWeapons(f.options.readActorSnapshot('c','pc').data).find(w=>w.name==='Arc Wand');
 const request={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll',npcId:'pc2',peerTargetRef:f.contact.targetRef,expectedRangeHash:hash(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options)),weapon};
 const before=()=>({attacker:f.rules.readPcLife('c','pc'),defender:f.rules.readPcLife('c','pc2'),fear:f.rules.fear.readPool('c'),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)});
 const initial=before(),sent=root.sent.length,draws=[];
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{draws.push(sides);throw Error('No pre-attack choice entropy permitted');};
 f.restart();
 const defense=()=>root.root.fearDefense;
 const offered=await defense().presentPeerPreAttack(request);
 assert.equal(offered.status,'presented');assert.equal(offered.phase,'peer_pre_attack');
 const q=offered.requestRef,notice=root.sent.find(v=>v.id===offered.messageId);
 assert.equal(notice.channelId,'private-pc2');assert.equal(root.sent.length,sent+1);
 assert.match(notice.content,/No attack dice or resources have been committed/);
 assert.equal(notice.components[0].components.length,2);
 assert.equal(await defense().readPeerPreAttackChoice('c',q),null);
 assert.deepEqual(await defense().presentPeerPreAttack(request),offered);
 assert.equal(root.sent.length,sent+1);
 const token=which=>notice.components[0].components.find(b=>b.custom_id.endsWith(':'+which)).custom_id;
 const click=(id,user,which)=>({id,client:root.client,guildId:'c',channelId:'private-pc2',user:{id:user,bot:false},message:notice,customId:token(which),isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 const denied=click('nc2-preattack-wrong','u',decision);
 root.client.emit('interactionCreate',denied);await root.root.drain();
 assert.equal(await defense().readPeerPreAttackChoice('c',q),null);
 assert.deepEqual(before(),initial);assert.deepEqual(draws,[]);root.errors.length=0;
 const accepted=click('nc2-preattack-choice','u2',decision);
 // Actual registered root router, not direct calls to handle or synthetic choices.
 root.client.emit('interactionCreate',accepted);await root.root.drain();
 assert.deepEqual(root.errors,[]);
 const saved=await defense().readPeerPreAttackChoice('c',q);
 assert.equal(saved.id,accepted.id);assert.equal(saved.ownerUserId,'u2');assert.equal(saved.actorId,'pc2');
 assert.equal(saved.decision,decision==='confirm'?'confirm_base_defenses':'mark_armor_attack_defense');
 assert.equal(saved.effectsCommitted,false);assert.equal(saved.executionAuthority,false);
 assert.match(root.replies.at(-1).content,/choice is recorded.*no dice or resources were changed/i);
 assert.deepEqual(before(),initial);assert.deepEqual(draws,[]);
 const d=openComponentDecisionStore(join(root.directory,'decisions.sqlite')),r=openInteractionReceipts(join(root.directory,'interactions.sqlite'));
 try{assert.equal(d.get(denied.id),null);assert.equal(d.get(accepted.id).record.principal,'u2');assert.equal(r.read(accepted.id).processing,'committed');assert.equal(r.read(accepted.id).receipt.hash,hash(saved));}finally{d.close();r.close();}
 f.restart();
 assert.deepEqual(await defense().readPeerPreAttackChoice('c',q),saved);
 assert.equal((await defense().presentPeerPreAttack(request)).status,'choice_recorded_or_held');
 root.client.emit('interactionCreate',accepted);await root.root.drain();assert.deepEqual(root.errors,[]);
 const other=click('nc2-preattack-replacement','u2',decision==='confirm'?'prearmor':'confirm');
 root.client.emit('interactionCreate',other);await root.root.drain();
 assert.deepEqual(await defense().readPeerPreAttackChoice('c',q),saved);
 const check=openComponentDecisionStore(join(root.directory,'decisions.sqlite'));
 try{assert.equal(check.get(other.id),null);}finally{check.close();}
 assert.deepEqual(before(),initial);assert.deepEqual(draws,[]);assert.equal(root.sent.length,sent+1);
 assert.throws(()=>f.rules.previewPcAttack(request,f.options),/Peer pre-attack Armor defense review requires native qualification/);


 const input={declaration:source.text,trait:'Presence',difficulty:12,stakes:'Strike the figure.',effect:{kind:'attack',request}};
 const key='peer-pre-attack-draw:'+hash(['c',source.id]);
 const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
 try{
 const readDraw=()=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key);return row?JSON.parse(row.data):null;};
 await assert.rejects(()=>defense().preparePeerPreAttackPlan({...input,trait:'Agility'}),/original peer Action Roll terms/);
 assert.equal(readDraw(),null);assert.deepEqual(before(),initial);assert.deepEqual(draws,[]);
 root.rootOptions.rng=sides=>{
  assert.equal(sides,4);assert.equal(readDraw().status,'claimed');
  assert.equal(readDraw().choiceHash,hash(saved));assert.equal(readDraw().inputHash,hash(input));
  // A separate connection sees the durable claim but not the uncommitted mark.
  draws.push(sides);if(mode==='rng_fault')throw Error('Injected Timeslowing entropy failure');
  return 4;
 };
 f.restart();
 if(mode==='plan_fault')db.exec("CREATE TRIGGER nc2_timeslowing_abort BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'owner-action-plan:%' BEGIN SELECT RAISE(ABORT,'nc2 Timeslowing plan insertion fault'); END");
 if(mode!=='success'){
  await assert.rejects(()=>defense().preparePeerPreAttackPlan(input),mode==='rng_fault'?/Injected Timeslowing entropy failure/:/nc2 Timeslowing plan insertion fault/);
  if(mode==='plan_fault')db.exec('DROP TRIGGER nc2_timeslowing_abort');
  const claim=readDraw();assert.equal(claim.status,'claimed');assert.equal(claim.effectsCommitted,false);assert.equal(Object.hasOwn(claim,'face'),false);
  assert.equal(f.rules.readPeerPreAttackPayment(request),null);assert.deepEqual(before(),initial);assert.deepEqual(draws,[4]);
  f.restart();
  await assert.rejects(()=>defense().preparePeerPreAttackPlan(input),/requires reconciliation; no redraw/);
  assert.deepEqual(readDraw(),claim);assert.deepEqual(before(),initial);assert.deepEqual(draws,[4]);assert.equal(root.sent.length,sent+1);
  return;
 }
 const {receipt,plan}=await defense().preparePeerPreAttackPlan(input),draw=readDraw();
 assert.equal(draw.status,'recorded');assert.equal(draw.face,4);assert.equal(draw.effectsCommitted,true);
 assert.equal(receipt.drawRef,key);assert.equal(receipt.drawHash,hash(draw));assert.equal(receipt.drawInputHash,hash(input));
 assert.equal(receipt.modifier.difficulty,16);assert.equal(plan.prospectiveRequest.difficulty,16);
 assert.equal(plan.prospectiveRequest.disadvantage,0);assert.equal(plan.prospectiveRequest.advantage,0);
 assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,3);
 assert.deepEqual(f.rules.readPcLife('c','pc'),initial.attacker);assert.deepEqual(f.rules.fear.readPool('c'),initial.fear);
 assert.deepEqual(draws,[4]);assert.equal(root.sent.length,sent+1);
 const after=before();f.restart();
 assert.deepEqual(f.rules.readPeerPreAttackPayment(request),receipt);
 assert.deepEqual(f.rules.inspectNativeOwnerActionRollPlan('c',source.id,f.options),plan);
 await assert.rejects(()=>defense().preparePeerPreAttackPlan(input),/already has a native action/);
 assert.deepEqual(before(),after);assert.deepEqual(draws,[4]);
 // Corruption of recorded face (even a valid d4 face) cannot be used to rebind.
 db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...draw,face:1}),'c',key);
 assert.throws(()=>f.rules.readPeerPreAttackPayment(request),/Exact recorded peer pre-attack die required/);
 db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(draw),'c',key);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(request),receipt);


 const rollId=plan.prospectiveRequest.id,packets=[];
 root.rootOptions.rng=sides=>{assert.equal(sides,12);assert.ok(draws.length===1||draws.length===2);draws.push(sides);return draws.length===2?9:4;};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move'){assert.ok(c.options.includes('fiction_only'));return {text:'{"move":"fiction_only"}'};}
  if(c.purpose==='post_roll_consequence')return {text:'The wand strike passes harmlessly.',materialClaims:[]};
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims": []}'};
  return {text:'The figures stand near the doorway.',materialClaims:[]};
 }};
 f.restart();
 const activated=f.rules.activateNativeOwnerActionRoll('c',source.id,f.options);assert.equal(activated.request.id,rollId);
 await root.root.rolls.publish('c',rollId);
 const rollNotice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+rollId)));
 assert.ok(rollNotice);rollNotice.createdTimestamp=10000;assert.equal(rollNotice.channelId,'private');
 assert.doesNotMatch(rollNotice.content,/Dunamis|Timeslowing|peer-pre-attack-payment|reviewHash|frameHash|drawHash/);
 const pass=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 f.rules.recordGmRollPass(pass,{campaignId:'c',requestRef:rollId},f.options);
 const roll={id:'nc2-timeslowing-original-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:rollNotice,customId:'vk2roll:'+rollId,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
 root.errors.length=0;root.client.emit('interactionCreate',roll);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.deepEqual(draws,[4,12,12]);
 const settlement=f.rules.readActionRollSettlement('c',rollId),dice=f.rules.rolls.readResultForRequest('c',rollId);
 assert.equal(settlement.evidence.result.total,15);assert.equal(dice.hope,9);assert.equal(dice.fear,4);assert.equal(settlement.evidence.result.success,false);assert.equal(settlement.playerGainsSuppressed,true);assert.equal(settlement.effects.hopeGain,0);
 assert.equal(f.rules.readPcAttack('c',rollId),null);assert.equal(f.rules.readPeerHit('c',rollId),null);
 assert.deepEqual(f.rules.readPcLife('c','pc2'),after.defender);
 assert.deepEqual(f.rules.readPcLife('c','pc'),initial.attacker);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(request),receipt);
 // Native host initiation deliberately lacks the delivered preparation turn.
 // The GM consequence reader must not infer or publish past that guard.
 assert.notEqual(f.turns.inspectNative('c',source.id)?.status,'published');
 assert.equal(packets.filter(p=>p.purpose==='post_roll_gm_move').length,0);
 assert.equal(f.rules.readGmRollConsequence('c',rollId),null);
 assert.equal(f.rules.read('c',rollId).status,'awaiting_consequence');
 const final=before(),count=root.sent.length,calls=packets.length;f.restart();
 root.client.emit('interactionCreate',roll);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.deepEqual(before(),final);assert.deepEqual(draws,[4,12,12]);
 assert.deepEqual(f.rules.readPeerPreAttackPayment(request),receipt);assert.deepEqual(f.rules.readActionRollSettlement('c',rollId),settlement);
 assert.equal(root.sent.length,count);assert.equal(packets.length,calls);

 }finally{db.close();}
});
