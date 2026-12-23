import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {nativeFeatureUseFixture} from './helpers/nc02-typed-defense-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {sheetWeapons} from '../../src/v2/rules/pc-attack.js';
import {openComponentDecisionStore} from '../../src/v2/component-decision-store.js';
import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const equipped=(name,id)=>({...inventoryExchangeCatalog(name),id,equipped:true});
for(const mode of ['plan_write','face_write'])test('NC2 aggregate paid d4 recovery '+mode,async t=>{
 const pc=(id,user,armor,level,major,severe,max,marked,weapon)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id+' figure',data:{level,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:marked,max},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major,severe},inventory:[equipped(armor,'armor-'+id),...(weapon?[equipped(weapon,'secondary-'+id)]:[])]}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2','Runes of Fortification',5,22,48,6,4,'Buckler'),extraPcs:[pc('pc3','u3','Dunamis Silkchain',8,21,44,7,2)],stressMarked:2,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:['pc2','pc3'].map(id=>({first:'npc',second:id,band:'Melee'}))});
 const root=f.f,old=root.repository.getCharacter,item=equipped('Arc Wand','canonical-bouncing');
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Presence:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-cohort-preattack-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:['pc2','pc3'].map(id=>({first:'pc',second:id,band:'Melee'}))},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const peerContact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-cohort-preattack-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const contacts={npc:f.contact,pc2:peerContact('pc2'),pc3:peerContact('pc3')},source=await f.authoredSource('pc','I mark two Stress to strike the guard and both figures with my Arc Wand using Bouncing.');
 const range=id=>hash(f.rules.inspectEncounterRange('c','s','pc',id,f.options)),weapon=sheetWeapons(f.options.readActorSnapshot('c','pc').data).find(w=>w.name==='Arc Wand');
 const request={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll',npcId:'npc',expectedRangeHash:range('npc'),weapon,additionalTargets:['pc2','pc3'].map(id=>({npcId:id,expectedRangeHash:range(id),primaryRef:contacts.npc.targetRef,targetRef:contacts[id].targetRef}))};
 const snapshot=()=>({pc:['pc','pc2','pc3'].map(a=>f.rules.readPcLife('c',a)),npc:f.rules.inspectEncounterNpc('c','s','npc',f.options),fear:f.rules.fear.readPool('c'),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)});
 const initial=snapshot(),sent=root.sent.length,dbPath=join(root.directory,'actions.sqlite');
 const capture=f.rules.inspectAggregatePeerPreAttackDefense(request,f.options),[buckler,silk]=capture.reviews;
 assert.deepEqual(capture.reviews.map(r=>[r.targetIndex,r.terms.actorId,r.terms.ownerUserId,r.terms.preAttackDefense.kind]),[[1,'pc2','u2','evasion_armor_score'],[2,'pc3','u3','evasion_die']]);
 const swapped={...request,additionalTargets:[...request.additionalTargets].reverse()};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const draws=[];root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{assert.equal(sides,4);assert.deepEqual(draws,[]);draws.push(sides);return 4;};
 f.restart();const defense=()=>root.root.fearDefense;
 const offer=await defense().presentAggregatePeerPreAttack(request);
 assert.equal(offer.status,'awaiting_aggregate_defense');assert.equal(offer.offers.length,2);assert.equal(root.sent.length,sent+2);
 const [a,b]=offer.offers;assert.equal(a.requestRef,'peer-pre-attack:'+buckler.scopeHash);assert.equal(b.requestRef,'peer-pre-attack:'+silk.scopeHash);
 const messages=offer.offers.map(v=>root.sent.find(m=>m.id===v.messageId));
 assert.deepEqual(messages.map(m=>m.channelId),['private-pc2','private-pc3']);assert.match(messages[0].components[0].components[1].label,/\+1 Evasion/);assert.match(messages[1].components[0].components[1].label,/d4 to Evasion/);
 for(const m of messages){assert.doesNotMatch(m.content,/termsHash|PRIVATE_NPC_CANARY|other defender/);assert.equal(m.components[0].components.length,2);}
 const click=(i,id,user,which)=>({id,client:root.client,guildId:'c',channelId:messages[i].channelId,user:{id:user,bot:false},message:messages[i],customId:messages[i].components[0].components.find(b=>b.custom_id.endsWith(':'+which)).custom_id,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 root.client.emit('interactionCreate',click(0,'cohort-wrong-owner','u3','prearmor'));await root.root.drain();assert.equal(await defense().readPeerPreAttackChoice('c',a.requestRef),null);root.errors.length=0;
 const second=click(1,'cohort-silk-choice','u3','prearmor'),first=click(0,'cohort-buckler-choice','u2','prearmor');
 root.client.emit('interactionCreate',second);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(await defense().readPeerPreAttackChoice('c',a.requestRef),null);
 const sb=await defense().readPeerPreAttackChoice('c',b.requestRef);assert.equal(sb.actorId,'pc3');assert.equal(sb.decision,'mark_armor_attack_defense');assert.equal(sb.reviewHash,hash(silk));assert.equal(sb.executionAuthority,false);
 f.restart();root.client.emit('interactionCreate',first);await root.root.drain();assert.deepEqual(root.errors,[]);
 const sa=await defense().readPeerPreAttackChoice('c',a.requestRef);assert.equal(sa.actorId,'pc2');assert.equal(sa.decision,'mark_armor_attack_defense');assert.equal(sa.reviewHash,hash(buckler));assert.equal(sa.executionAuthority,false);
 assert.deepEqual(await defense().readPeerPreAttackChoice('c',b.requestRef),sb);
 assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);assert.equal(root.sent.length,sent+2);
 const input={declaration:source.text,trait:'Presence',difficulty:Math.min(...capture.cohort.targets.map(t=>t.difficulty)),stakes:'Strike the figures.',effect:{kind:'attack',request}};
 // Both affected owners' live private routes and the exact parent are required.
 const ch=await root.guild.channels.fetch('private-pc3'),permissions=ch.permissionsFor;ch.permissionsFor=()=>({has:()=>false});
 try{await assert.rejects(()=>defense().preparePeerPreAttackPlan(input));}finally{ch.permissionsFor=permissions;}
 assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);assert.equal(f.rules.readAggregatePeerPreAttackPayment(request),null);
 const db=new DatabaseSync(dbPath);
 try{
  const key='peer-pre-attack-payment:'+hash(['c',source.id]),drawKey='peer-pre-attack-draw:'+hash(['c',source.id]);
  const raw=k=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',k);return row?JSON.parse(row.data):null;};
  const write=(k,v)=>db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(v),'c',k);
  const fault=mode==='plan_write'?"CREATE TRIGGER nc2_preattack_fault BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'owner-action-plan:%' BEGIN SELECT RAISE(ABORT,'NC2 aggregate plan fault'); END":"CREATE TRIGGER nc2_preattack_fault BEFORE UPDATE ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_peer_preattack_cohort_draw' AND json_extract(NEW.data,'$.recordedFace.face') IS NOT NULL BEGIN SELECT RAISE(ABORT,'NC2 aggregate face fault'); END";
  db.exec(fault);
  try{await assert.rejects(()=>defense().preparePeerPreAttackPlan(input),/NC2 aggregate (plan|face) fault/);}finally{db.exec('DROP TRIGGER nc2_preattack_fault');}
  const claim=raw(drawKey);assert.ok(claim);assert.equal(claim.status,'claimed');assert.equal(claim.scopeHash,silk.scopeHash);assert.equal(claim.choiceHash,hash(sb));assert.equal(claim.inputHash,hash(input));assert.equal(claim.captureHash,hash(capture));assert.equal(claim.effectsCommitted,false);
  assert.deepEqual(draws,[4]);assert.deepEqual(snapshot(),initial);assert.equal(raw(key),null);assert.equal(root.sent.length,sent+2);
  f.restart();
  assert.throws(()=>f.rules.previewPcAttack(request,f.options),/entropy requires reconciliation/);
  assert.throws(()=>f.rules.inspectAggregatePeerPreAttackDefense(swapped,f.options),/Exact unpaid stationary aggregate defense review/);
  if(mode==='face_write'){
   assert.equal(claim.recordedFace,undefined);
   for(let i=0;i<2;i++)await assert.rejects(()=>defense().preparePeerPreAttackPlan(input),/Exact recorded aggregate peer pre-attack die required; no redraw/);
   assert.deepEqual(raw(drawKey),claim);assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[4]);assert.equal(raw(key),null);
   console.log('NC2_AGGREGATE_PREATTACK_D4_HOLD',JSON.stringify({draws:draws.length,claim:claim.status,face:null,payment:false}));return;
  }
  assert.equal(claim.recordedFace.face,4);assert.equal(claim.recordedFace.sides,4);
  const {recordedFace,...base}=claim;assert.equal(recordedFace.claimHash,hash(base));
  // A malformed face or changed plan may not recover the recorded entropy.
  write(drawKey,{...claim,recordedFace:{...recordedFace,face:5}});
  try{await assert.rejects(()=>defense().preparePeerPreAttackPlan(input),/Exact recorded aggregate peer pre-attack die required; no redraw/);}finally{write(drawKey,claim);}
  await assert.rejects(()=>defense().preparePeerPreAttackPlan({...input,stakes:'Changed stakes.'}),/Exact recorded aggregate peer pre-attack die required; no redraw/);
  assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[4]);assert.equal(raw(key),null);
  const {receipt,plan}=await defense().preparePeerPreAttackPlan(input),committed=raw(drawKey);
  assert.equal(committed.status,'recorded');assert.equal(committed.effectsCommitted,true);assert.deepEqual(committed.recordedFace,recordedFace);
  assert.deepEqual(receipt.entries.map(v=>[v.review.terms.actorId,v.choice.id,v.modifier.difficulty]),[['pc2',sa.id,13],['pc3',sb.id,16]]);
  assert.deepEqual(receipt.entries.map(v=>v.after.defenses.armorSlots.current),[5,3]);
  assert.equal(receipt.entries[0].payment.markEffects.stressMarked,1);assert.equal(receipt.entries[0].drawRef,undefined);
  assert.equal(receipt.entries[1].drawRef,drawKey);assert.equal(receipt.entries[1].drawHash,hash(committed));
  assert.equal(plan.aggregateDefensePaymentHash,hash(receipt));assert.deepEqual(plan.hostileCohort.targets.map(v=>[v.actorId,v.difficulty]),[['npc',capture.cohort.targets[0].difficulty],['pc2',13],['pc3',16]]);
  assert.equal(plan.prospectiveRequest.difficulty,13);assert.deepEqual(f.rules.readPcLife('c','pc'),initial.pc[0]);assert.deepEqual(f.rules.readPcLife('c','pc2'),receipt.entries[0].after);assert.deepEqual(f.rules.readPcLife('c','pc3'),receipt.entries[1].after);
  assert.deepEqual(f.rules.inspectEncounterNpc('c','s','npc',f.options),initial.npc);assert.deepEqual(f.rules.fear.readPool('c'),initial.fear);assert.deepEqual(draws,[4]);
  const paid=snapshot();f.restart();assert.deepEqual(f.rules.readAggregatePeerPreAttackPayment(request),receipt);assert.deepEqual(f.rules.inspectNativeOwnerActionRollPlan('c',source.id,f.options),plan);
  assert.throws(()=>f.rules.activateNativeOwnerActionRoll('c',source.id,f.options),/Aggregate peer defense requires delivered preparation qualification/);
  assert.equal(f.rules.rolls.readRequest('c',plan.prospectiveRequest.id),null);
  write(drawKey,{...committed,recordedFace:{...recordedFace,face:3}});
  try{assert.throws(()=>f.rules.readAggregatePeerPreAttackPayment(request));assert.throws(()=>f.rules.readNativeOwnerActionRollPlan('c',source.id));}finally{write(drawKey,committed);}
  db.prepare('DELETE FROM vk3_action_events WHERE campaign=? AND source=?').run('c',drawKey);
  try{assert.throws(()=>f.rules.readAggregatePeerPreAttackPayment(request));assert.throws(()=>f.rules.readNativeOwnerActionRollPlan('c',source.id));}finally{db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',drawKey,JSON.stringify(committed));}
  await assert.rejects(()=>defense().preparePeerPreAttackPlan(input),/already has a native action/);
  root.errors.length=0;for(const e of [second,first])root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.deepEqual(snapshot(),paid);assert.deepEqual(draws,[4]);assert.equal(root.sent.length,sent+2);
  console.log('NC2_AGGREGATE_PREATTACK_D4_RECOVERY',JSON.stringify({targets:plan.hostileCohort.targets.map(v=>v.difficulty),armor:receipt.entries.map(v=>v.after.defenses.armorSlots.current),draws:draws.length,face:recordedFace.face,activation:false}));
 }finally{db.close();}
});