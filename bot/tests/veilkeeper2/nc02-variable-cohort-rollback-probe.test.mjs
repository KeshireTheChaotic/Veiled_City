import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-mixed-terminal-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

test('NC2 mixed Bouncing rolls back direct NPC and overflow with second PC child',async t=>{
 const pc=(id,user)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id==='pc2'?'First figure':'Second figure',data:{level:2,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2'),extraPcs:[pc('pc3','u3')],stressMarked:2,hope:3,level:8,profileRef:'adversary:pale-court-thrall',initialRange:'Melee',additionalNpcs:[{actorId:'overflow',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'npc',second:'pc2',band:'Melee'},{first:'npc',second:'pc3',band:'Melee'},{first:'pc',second:'overflow',band:'Melee'}]});
 const root=f.f,old=root.repository.getCharacter,item={...inventoryExchangeCatalog('Arc Wand'),id:'canonical-bouncing',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Presence:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-rollback-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'},{first:'pc',second:'pc3',band:'Melee'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const contact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-rollback-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const pc2=contact('pc2'),pc3=contact('pc3');f.observeTarget('overflow');
 const first=pc2.targetRef,additional=[f.contact.targetRef,pc3.targetRef],order=['pc2','npc','pc3'];
 const source=await f.authoredSource('pc','I mark two Stress for Bouncing with my Arc Wand against the first figure, the guard, and the second figure.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const matches=p=>Array.isArray(p.targets)?p.secondary==='subset'&&p.targets.some(t=>t.target_ref===first&&Array.isArray(t.additional_targets)&&additional.every(ref=>t.additional_targets.includes(ref))):p.target_ref===first&&Array.isArray(p.additional_targets)&&additional.every(ref=>p.additional_targets.includes(ref));
 assert.ok(authority.context(source).operations.some(v=>v.action.kind==='attack.npc'&&v.action.parameters.weapon==='Arc Wand'&&matches(v.action.parameters)));
 const life=()=>Object.fromEntries(['pc','pc2','pc3'].map(id=>[id,f.rules.readPcLife('c',id)])),npc=()=>Object.fromEntries(['npc','overflow'].map(id=>[id,f.rules.inspectEncounterNpc('c','s',id,f.options)]));
 const before=life(),npcBefore=npc(),fear=f.rules.fear.readPool('c');
 assert.equal(npcBefore.npc.hp.current,1);assert.equal(npcBefore.overflow.hp.current,1);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const draws=[],packets=[],faces=[[12,12],[12,6],[8,5]];
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next,'unexpected entropy');assert.equal(sides,next[0]);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,4);draws.push([sides,next[1]]);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Arc Wand'&&matches(v.parameters));
   assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Presence',difficulty:10,stakes:'Strike the three declared targets.',additional_targets:additional,...(option.parameters.secondary?{target_ref:first}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move'||c.purpose==='post_roll_consequence')throw Error('Unexpected consequence before commit');
  return {text:'The figures stand near the doorway.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);const q=plan.prospectiveRequest.id;
 assert.deepEqual(plan.hostileCohort.targets.map(v=>v.actorId),order);assert.deepEqual(plan.hostileCohort.peerDefenders.map(v=>[v.actorId,v.targetIndex]),[['pc2',0],['pc3',2]]);
 assert.deepEqual(plan.hostileCohort.payment,{feature:'Bouncing',resource:'stress',amount:2});
 assert.match(plan.input.stakes,/minion/i);
 const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const roll={id:'nc2-mixed-rollback-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
 const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
 try{
  const raw=key=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key);return row?JSON.parse(row.data):null;};
  const effect='pc-attack:'+hash(q),claimKey='pc-attack-damage-claim:'+hash(q),firstChild=effect+':peer:'+hash('pc2'),secondChild=effect+':peer:'+hash('pc3');
  const npcKeys=['npc','overflow'].map(id=>'npc-resources:'+hash(id)),poolsBefore=npcKeys.map(raw);assert.ok(poolsBefore.every(v=>v?.hp.current===1));
  // Check the exact in-transaction side effects before raising the fault.
  // A wrong fault boundary has a different error and must not count as a pass.
  db.exec(`CREATE TRIGGER fixture_mixed_abort_second_child BEFORE INSERT ON vk3_action_events WHEN NEW.campaign='c' AND NEW.source='${secondChild}' BEGIN
   SELECT CASE WHEN (SELECT json_extract(data,'$.hp.current') FROM vk3_action_events WHERE campaign='c' AND source='${npcKeys[0]}') IS NOT 0 THEN RAISE(ABORT,'fixture direct NPC not yet damaged') END;
   SELECT CASE WHEN (SELECT json_extract(data,'$.hp.current') FROM vk3_action_events WHERE campaign='c' AND source='${npcKeys[1]}') IS NOT 0 THEN RAISE(ABORT,'fixture overflow NPC not yet damaged') END;
   SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM vk3_action_events WHERE campaign='c' AND source='${firstChild}' AND json_extract(data,'$.kind')='native_pc_attack_peer_child') THEN RAISE(ABORT,'fixture first child not yet written') END;
   SELECT RAISE(ABORT,'fixture mixed rollback after NPC overflow and first child'); END`);
  try{root.client.emit('interactionCreate',roll);await root.root.drain();}finally{db.exec('DROP TRIGGER fixture_mixed_abort_second_child');}
  assert.match(JSON.stringify(root.errors),/fixture mixed rollback after NPC overflow and first child/);
  const claim=raw(claimKey);assert.equal(claim.status,'claimed');assert.deepEqual(claim.mixedRoll.hits,[true,true,true]);assert.deepEqual(claim.childPlan.map(d=>[d.actorId,d.targetIndex]),[['pc2',0],['pc3',2]]);
  assert.equal(raw(effect),null);assert.equal(raw(firstChild),null);assert.equal(raw(secondChild),null);assert.deepEqual(npcKeys.map(raw),poolsBefore);assert.deepEqual(npc(),npcBefore);
  assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');
  assert.deepEqual(draws,faces);assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,4);assert.equal(life().pc.hope.hope,before.pc.hope.hope);assert.deepEqual(life().pc2,before.pc2);assert.deepEqual(life().pc3,before.pc3);assert.deepEqual(f.rules.fear.readPool('c'),fear);
  assert.ok(!root.sent.some(m=>m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':noarmor')))));
  assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence'||p.purpose==='post_roll_gm_move').length,0);
  const state=()=>({life:life(),npc:npc(),pools:npcKeys.map(raw),claim:raw(claimKey),action:f.rules.read('c',q),dice:f.rules.rolls.readResultForRequest('c',q),cost:f.rules.readPcAttackCost('c',q),fear:f.rules.fear.readPool('c')});
  const saved=state(),sent=root.sent.length,calls=packets.length;assert.ok(saved.dice);root.errors.length=0;f.restart();root.client.emit('interactionCreate',roll);await root.root.drain();
  assert.deepEqual(state(),saved);assert.equal(raw(effect),null);assert.equal(raw(firstChild),null);assert.equal(raw(secondChild),null);assert.equal(f.rules.readPeerHits('c',q).length,0);assert.deepEqual(draws,faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
  console.log('NC2_MIXED_ROLLBACK',JSON.stringify({fault:'after both NPC writes and first child',claim:claim.status,npcPools:npcKeys.map(key=>raw(key).hp.current),children:0,draws:draws.length,stress:life().pc.life.stress.current,status:saved.action.status}));
 }finally{db.close();}
});
