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
test('NC2 aggregate deterministic pre-attack payments and prospective plan are atomic',async t=>{
 const pc=(id,user,armor,level,major,severe,max,marked,weapon)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id+' figure',data:{level,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:marked,max},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major,severe},inventory:[equipped(armor,'armor-'+id),...(weapon?[equipped(weapon,'secondary-'+id)]:[])]}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2','Runes of Fortification',5,22,48,6,4,'Buckler'),extraPcs:[pc('pc3','u3','Godbound Laminar',8,21,44,6,2,'Eldritch Vambrace')],stressMarked:2,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:['pc2','pc3'].map(id=>({first:'npc',second:id,band:'Melee'}))});
 const root=f.f,old=root.repository.getCharacter,item=equipped('Arc Wand','canonical-bouncing');
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Presence:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-cohort-preattack-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:['pc2','pc3'].map(id=>({first:'pc',second:id,band:'Melee'}))},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const peerContact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-cohort-preattack-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const contacts={npc:f.contact,pc2:peerContact('pc2'),pc3:peerContact('pc3')},source=await f.authoredSource('pc','I mark two Stress to strike the guard and both figures with my Arc Wand using Bouncing.');
 const range=id=>hash(f.rules.inspectEncounterRange('c','s','pc',id,f.options)),weapon=sheetWeapons(f.options.readActorSnapshot('c','pc').data).find(w=>w.name==='Arc Wand');
 const request={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll',npcId:'npc',expectedRangeHash:range('npc'),weapon,additionalTargets:['pc2','pc3'].map(id=>({npcId:id,expectedRangeHash:range(id),primaryRef:contacts.npc.targetRef,targetRef:contacts[id].targetRef}))};
 const snapshot=()=>({pc:['pc','pc2','pc3'].map(a=>f.rules.readPcLife('c',a)),npc:f.rules.inspectEncounterNpc('c','s','npc',f.options),fear:f.rules.fear.readPool('c'),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)});
 const initial=snapshot(),sent=root.sent.length,dbPath=join(root.directory,'actions.sqlite'),bytes=readFileSync(dbPath);
 const capture=f.rules.inspectAggregatePeerPreAttackDefense(request,f.options);
 assert.equal(capture.kind,'native_peer_preattack_cohort_review');assert.equal(capture.requestHash,hash(request));assert.equal(capture.executionAuthority,false);assert.equal(capture.effectsCommitted,false);assert.equal(capture.publicationAuthority,false);
 assert.equal(capture.cohort.status,'held');assert.deepEqual(capture.cohort.targets.map(v=>v.actorId),['npc','pc2','pc3']);assert.equal(capture.cohort.payment.amount,2);
 const [buckler,silk]=capture.reviews;assert.deepEqual(capture.reviews.map(r=>[r.targetIndex,r.terms.actorId,r.terms.ownerUserId,r.terms.preAttackDefense.kind]),[[1,'pc2','u2','evasion_armor_score'],[2,'pc3','u3','evasion_armor_score']]);
 assert.equal(buckler.terms.preAttackDefense.basis,'available');assert.equal(silk.terms.preAttackDefense.basis,'total');assert.notEqual(buckler.scopeHash,silk.scopeHash);
 for(const r of capture.reviews){assert.equal(r.parentRequestHash,hash(request));assert.equal(r.cohortHash,hash(capture.cohort));assert.equal(r.scopeHash,hash(['c',source.id,hash(request),r.targetIndex,r.terms.actorId,r.terms.preAttackDefense.itemId,r.terms.preAttackDefense.itemHash]));assert.equal(r.executionAuthority,false);}
 assert.deepEqual(f.rules.inspectAggregatePeerPreAttackDefense(request,f.options),capture);
 assert.throws(()=>f.rules.previewPcAttack(request,{...f.options,reviews:capture.reviews}),/Peer pre-attack Armor defense review requires native qualification/);
 for(const bad of [{...request,additionalTargets:[request.additionalTargets[0],request.additionalTargets[0]]},{...request,additionalTargets:[{...request.additionalTargets[0],expectedRangeHash:'f'.repeat(64)},request.additionalTargets[1]]},{...request,weapon:{...weapon,itemHash:'f'.repeat(64)}},{...request,sourceRevision:'forged'}])assert.throws(()=>f.rules.inspectAggregatePeerPreAttackDefense(bad,f.options));
 assert.deepEqual(snapshot(),initial);assert.deepEqual(readFileSync(dbPath),bytes);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const draws=[];root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws.push(sides);throw Error('No entropy during aggregate capture');};
 f.restart();const defense=()=>root.root.fearDefense;
 const offer=await defense().presentAggregatePeerPreAttack(request);
 assert.equal(offer.status,'awaiting_aggregate_defense');assert.equal(offer.offers.length,2);assert.equal(root.sent.length,sent+2);
 const [a,b]=offer.offers;assert.equal(a.requestRef,'peer-pre-attack:'+buckler.scopeHash);assert.equal(b.requestRef,'peer-pre-attack:'+silk.scopeHash);
 const messages=offer.offers.map(v=>root.sent.find(m=>m.id===v.messageId));
 assert.deepEqual(messages.map(m=>m.channelId),['private-pc2','private-pc3']);assert.match(messages[0].components[0].components[1].label,/\+1 Evasion/);assert.match(messages[1].components[0].components[1].label,/[+]6 Evasion/);
 for(const m of messages){assert.doesNotMatch(m.content,/termsHash|PRIVATE_NPC_CANARY|other defender/);assert.equal(m.components[0].components.length,2);}
 assert.deepEqual(await defense().presentAggregatePeerPreAttack(request),offer);assert.equal(root.sent.length,sent+2);
 const swapped={...request,additionalTargets:[...request.additionalTargets].reverse()};
 assert.notEqual(hash(f.rules.inspectAggregatePeerPreAttackDefense(swapped,f.options)),hash(capture));
 await assert.rejects(()=>defense().presentAggregatePeerPreAttack(swapped),/Original aggregate peer declaration already has a defense offer/);
 const click=(i,id,user,which)=>({id,client:root.client,guildId:'c',channelId:messages[i].channelId,user:{id:user,bot:false},message:messages[i],customId:messages[i].components[0].components.find(b=>b.custom_id.endsWith(':'+which)).custom_id,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 root.client.emit('interactionCreate',click(0,'cohort-wrong-owner','u3','prearmor'));await root.root.drain();assert.equal(await defense().readPeerPreAttackChoice('c',a.requestRef),null);root.errors.length=0;
 const second=click(1,'cohort-silk-choice','u3','prearmor'),first=click(0,'cohort-buckler-choice','u2','prearmor');
 root.client.emit('interactionCreate',second);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(await defense().readPeerPreAttackChoice('c',a.requestRef),null);
 const sb=await defense().readPeerPreAttackChoice('c',b.requestRef);assert.equal(sb.actorId,'pc3');assert.equal(sb.decision,'mark_armor_attack_defense');assert.equal(sb.reviewHash,hash(silk));assert.equal(sb.executionAuthority,false);
 f.restart();root.client.emit('interactionCreate',first);await root.root.drain();assert.deepEqual(root.errors,[]);
 const sa=await defense().readPeerPreAttackChoice('c',a.requestRef);assert.equal(sa.actorId,'pc2');assert.equal(sa.decision,'mark_armor_attack_defense');assert.equal(sa.reviewHash,hash(buckler));assert.equal(sa.executionAuthority,false);
 assert.deepEqual(await defense().readPeerPreAttackChoice('c',b.requestRef),sb);
 assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);assert.equal(root.sent.length,sent+2);
 const decisions=openComponentDecisionStore(join(root.directory,'decisions.sqlite')),receipts=openInteractionReceipts(join(root.directory,'interactions.sqlite'));
 try{assert.equal(decisions.get('cohort-wrong-owner'),null);for(const s of [sa,sb]){assert.equal(decisions.get(s.id).record.actorId,s.actorId);assert.equal(receipts.read(s.id).receipt.hash,hash(s));}}finally{decisions.close();receipts.close();}
 f.restart();for(const e of [second,first])root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.deepEqual(await defense().readPeerPreAttackChoice('c',a.requestRef),sa);assert.deepEqual(await defense().readPeerPreAttackChoice('c',b.requestRef),sb);
 root.client.emit('interactionCreate',click(0,'cohort-replacement','u2','confirm'));await root.root.drain();assert.deepEqual(await defense().readPeerPreAttackChoice('c',a.requestRef),sa);root.errors.length=0;
 const input={declaration:source.text,trait:'Presence',difficulty:Math.min(...capture.cohort.targets.map(t=>t.difficulty)),stakes:'Strike the figures.',effect:{kind:'attack',request}};
 // Both affected owners' live private routes and the exact parent are required.
 const ch=await root.guild.channels.fetch('private-pc3'),permissions=ch.permissionsFor;ch.permissionsFor=()=>({has:()=>false});
 try{await assert.rejects(()=>defense().preparePeerPreAttackPlan(input));}finally{ch.permissionsFor=permissions;}
 assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);assert.equal(f.rules.readAggregatePeerPreAttackPayment(request),null);
 const db=new DatabaseSync(dbPath);
 try{
  const key='peer-pre-attack-payment:'+hash(['c',source.id]);
  const readRaw=()=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key);return row?JSON.parse(row.data):null;};
  db.exec("CREATE TRIGGER nc2_cohort_payment_fault BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'owner-action-plan:%' BEGIN SELECT RAISE(ABORT,'NC2 aggregate plan insertion fault'); END");
  try{await assert.rejects(()=>defense().preparePeerPreAttackPlan(input),/NC2 aggregate plan insertion fault/);}finally{db.exec('DROP TRIGGER nc2_cohort_payment_fault');}
  assert.deepEqual(snapshot(),initial);assert.equal(readRaw(),null);assert.deepEqual(draws,[]);assert.equal(root.sent.length,sent+2);
  assert.deepEqual(await defense().readPeerPreAttackChoice('c',a.requestRef),sa);assert.deepEqual(await defense().readPeerPreAttackChoice('c',b.requestRef),sb);
  f.restart();
  const {receipt,plan}=await defense().preparePeerPreAttackPlan(input);
  assert.equal(receipt.kind,'native_peer_preattack_cohort_payment');assert.equal(receipt.requestHash,hash(request));assert.equal(receipt.inputHash,hash(input));assert.equal(receipt.captureHash,hash(capture));
  assert.equal(receipt.entries.length,2);assert.deepEqual(receipt.entries.map(v=>[v.review.terms.actorId,v.choice.id,v.modifier.difficulty]),[['pc2',sa.id,13],['pc3',sb.id,18]]);
  assert.deepEqual(receipt.entries.map(v=>v.after.defenses.armorSlots.current),[5,3]);
  assert.equal(receipt.entries[0].payment.markEffects.stressMarked,1);assert.equal(receipt.entries[1].payment.markEffects.hopeGain,0);
  assert.equal(receipt.entries[1].payment.playerGainsSuppressed,true);
  assert.equal(plan.aggregateDefensePaymentHash,hash(receipt));assert.equal(plan.executionAuthority,false);assert.deepEqual(plan.hostileCohort.targets.map(v=>[v.actorId,v.difficulty]),[['npc',capture.cohort.targets[0].difficulty],['pc2',13],['pc3',18]]);
  assert.equal(plan.prospectiveRequest.difficulty,Math.min(...plan.hostileCohort.targets.map(v=>v.difficulty)));
  assert.deepEqual(f.rules.readPcLife('c','pc'),initial.pc[0]);assert.deepEqual(f.rules.readPcLife('c','pc2'),receipt.entries[0].after);assert.deepEqual(f.rules.readPcLife('c','pc3'),receipt.entries[1].after);
  assert.deepEqual(f.rules.inspectEncounterNpc('c','s','npc',f.options),initial.npc);assert.deepEqual(f.rules.fear.readPool('c'),initial.fear);assert.deepEqual(draws,[]);
  assert.deepEqual(readRaw(),receipt);assert.deepEqual(f.rules.readAggregatePeerPreAttackPayment(request),receipt);
  const paid=snapshot();f.restart();
  assert.deepEqual(f.rules.readAggregatePeerPreAttackPayment(request),receipt);assert.deepEqual(f.rules.inspectNativeOwnerActionRollPlan('c',source.id,f.options),plan);
  await assert.rejects(()=>defense().preparePeerPreAttackPlan(input),/already has a native action/);
  assert.throws(()=>f.rules.activateNativeOwnerActionRoll('c',source.id,f.options),/Aggregate peer defense requires delivered preparation qualification/);
  assert.equal(f.rules.rolls.readRequest('c',plan.prospectiveRequest.id),null);
  assert.throws(()=>f.rules.previewPcAttack(swapped,f.options),/Exact committed aggregate peer defense required/);
  const {additionalTargets,...primary}=request;
  assert.throws(()=>f.rules.previewPcAttack(primary,f.options),/Exact paid aggregate attack required/);
  const write=v=>db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(v),'c',key);
  for(const bad of [{...receipt,entries:[receipt.entries[1],receipt.entries[0]]},{...receipt,entries:receipt.entries.map((e,i)=>i===0?{...e,modifier:{...e.modifier,difficulty:14}}:e)}]){
   write(bad);try{assert.throws(()=>f.rules.readAggregatePeerPreAttackPayment(request),/Exact committed aggregate peer defense required/);assert.throws(()=>f.rules.inspectNativeOwnerActionRollPlan('c',source.id,f.options));}finally{write(receipt);}
  }
  write({...receipt,inputHash:'f'.repeat(64)});
  try{assert.throws(()=>f.rules.readNativeOwnerActionRollPlan('c',source.id),/Exact aggregate defense payment and roll-plan ancestry required/);}finally{write(receipt);}
  db.prepare('DELETE FROM vk3_action_events WHERE campaign=? AND source=?').run('c',key);
  try{assert.throws(()=>f.rules.readNativeOwnerActionRollPlan('c',source.id),/Exact aggregate defense payment and roll-plan ancestry required/);}finally{db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',key,JSON.stringify(receipt));}
  root.errors.length=0;for(const e of [second,first])root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.deepEqual(snapshot(),paid);assert.deepEqual(draws,[]);assert.equal(root.sent.length,sent+2);
  console.log('NC2_AGGREGATE_PREATTACK_PAYMENT',JSON.stringify({targets:plan.hostileCohort.targets.length,owners:receipt.entries.length,difficulties:plan.hostileCohort.targets.map(v=>v.difficulty),armor:receipt.entries.map(v=>v.after.defenses.armorSlots.current),stress:receipt.entries[0].payment.markEffects.stressMarked,hopeGain:receipt.entries[1].payment.markEffects.hopeGain,draws:draws.length,activation:false}));
 }finally{db.close();}
});