import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-mixed-terminal-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';

for(const entry of [
 {name:'primary-only Ricochet Axes Critical',solo:true,weapon:'Ricochet Axes',trait:'Agility',cost:1,stress:5,order:['pc2'],faces:[[12,3],[12,3],[6,5]]},
 {name:'singular PC Greataxe and Minion overflow Hope',weapon:"Storm God's Greataxe",trait:'Strength',cost:2,stress:2,order:['npc','pc2','npc2'],faces:[[12,12],[12,6],[10,5]]}
])test('NC2 variable '+entry.name,async t=>{
 const peer={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer figure',data:{level:2,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
 const extra=entry.solo?[]:[{actorId:'npc2',profileRef:'adversary:pale-court-fixer'},{actorId:'overflow',profileRef:'adversary:pale-court-thrall'},{actorId:'far',profileRef:'adversary:pale-court-thrall'}];
 const f=await nativeFeatureUseFixture(t,{extraPc:peer,stressMarked:entry.stress,hope:3,level:8,profileRef:'adversary:pale-court-thrall',initialRange:'Melee',additionalNpcs:extra,pairwiseRanges:[{first:'npc',second:'pc2',band:'Melee'},...extra.map(n=>({first:'pc',second:n.actorId,band:n.actorId==='far'?'Far':'Melee'}))]});
 const root=f.f,old=root.repository.getCharacter,item={...inventoryExchangeCatalog(entry.weapon),id:'canonical-bouncing',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{[entry.trait]:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-single-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const pc2=f.rules.recordTargeting({...f.contact.request,id:'nc2-single-peer',targetActorId:'pc2',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const contacts={npc:f.contact,pc2,...Object.fromEntries(extra.map(n=>[n.actorId,f.observeTarget(n.actorId)]))};
 const first=contacts[entry.order[0]].targetRef,additional=entry.order.slice(1).map(id=>contacts[id].targetRef);
 const source=await f.authoredSource('pc',entry.solo?'I mark one Stress for Bouncing with my Ricochet Axes against the peer alone.':"I mark two Stress for Bouncing with my Storm God's Greataxe against the guard, the peer, and the second figure.");
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const before=Object.fromEntries(['pc','pc2'].map(id=>[id,f.rules.readPcLife('c',id)])),fear=f.rules.fear.readPool('c'),npcIds=['npc',...extra.map(n=>n.actorId)],npcState=()=>Object.fromEntries(npcIds.map(id=>[id,f.rules.inspectEncounterNpc('c','s',id,f.options)])),npcBefore=npcState();
 const matches=p=>Array.isArray(p.targets)?p.secondary==='subset'&&p.targets.some(t=>t.target_ref===first&&Array.isArray(t.additional_targets)&&additional.every(ref=>t.additional_targets.includes(ref))):p.target_ref===first&&Array.isArray(p.additional_targets)&&additional.every(ref=>p.additional_targets.includes(ref));
 const offers=authority.context(source).operations.filter(v=>v.action.kind==='attack.npc'&&v.action.parameters.weapon===entry.weapon&&matches(v.action.parameters));
 assert.ok(offers.length,'Qualified Bouncing subset missing');
 if(entry.solo)assert.ok(offers.some(v=>v.action.parameters.includes_primary===true),'Paid primary-only offer missing at one remaining Stress');
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const draws=[],packets=[];
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=entry.faces[draws.length];assert.ok(next,'unexpected entropy '+sides);assert.equal(sides,next[0]);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,entry.stress+entry.cost);draws.push([sides,next[1]]);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===entry.weapon&&matches(v.parameters));
   assert.ok(option,JSON.stringify(c.options));return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:entry.trait,difficulty:12,stakes:'Strike the declared targets.',additional_targets:additional,...(option.parameters.secondary?{target_ref:first}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move')throw Error('Unexpected GM consequence');
  if(c.purpose==='post_roll_consequence'){assert.ok(!JSON.stringify(c).includes('termsHash'));return {text:'The strike flashes at the doorway.',materialClaims:[]};}
  return {text:'The figures stand near the doorway.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan,JSON.stringify({errors:root.errors,replies:root.replies,sent:root.sent}));const q=plan.prospectiveRequest.id;
 assert.deepEqual(plan.hostileCohort.targets.map(v=>v.actorId),entry.order);assert.equal(plan.hostileCohort.peerDefenders,undefined);
 assert.deepEqual(plan.hostileCohort.payment,{feature:'Bouncing',resource:'stress',amount:entry.cost});
 assert.equal(plan.input.effect.request.additionalTargets.length,additional.length);
 if(entry.solo)assert.equal(plan.input.effect.request.primaryTargetRef,first);
 assert.match(plan.input.stakes,/no player resource gains/);assert.match(plan.input.stakes,new RegExp('Rolling marks '+entry.cost+' Stress'));
 const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const roll={id:'nc2-single-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',roll);await root.root.drain();assert.deepEqual(root.errors,[]);
 const attack=f.rules.readPcAttack('c',q),hit=f.rules.readPeerHit('c',q),settlement=f.rules.readActionRollSettlement('c',q);
 assert.ok(attack);assert.ok(hit);assert.deepEqual(hit,attack);assert.equal(hit.peerTarget.actorId,'pc2');assert.deepEqual(f.rules.readPeerHits('c',q),[]);assert.equal(hit.peerChildRefs,undefined);
 assert.deepEqual(attack.targets.map(v=>[v.npcId,v.hit]),entry.order.map(id=>[id,true]));
 assert.equal(settlement.playerGainsSuppressed,true);assert.equal(settlement.effects.hopeGain,0);assert.equal(settlement.effects.stressCleared,0);assert.equal(settlement.effects.fearGain,0);
 assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,entry.stress+entry.cost);
 if(entry.solo){assert.equal(attack.minionOverflow,undefined);assert.deepEqual(npcState(),npcBefore);}
 else{assert.deepEqual(attack.minionOverflow.map(v=>v.npcId),['overflow']);const n=npcState();assert.equal(n.npc.hp.current,0);assert.equal(n.overflow.hp.current,0);assert.ok(n.npc2.hp.current<npcBefore.npc2.hp.current);assert.deepEqual(n.far,npcBefore.far);}
 const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{
  const rows=db.prepare("SELECT data FROM vk3_action_events WHERE campaign='c' AND json_extract(data,'$.kind')='native_pc_attack_damage_claim'").all().map(r=>JSON.parse(r.data));assert.equal(rows.length,1);assert.equal(rows[0].status,'recorded');assert.deepEqual(rows[0].mixedRoll.hits,entry.order.map(()=>true));assert.equal(rows[0].childPlan,undefined);
 }finally{db.close();}
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readPeerHitCompletion('c',q),null);assert.deepEqual(f.rules.readPcLife('c','pc2'),before.pc2);assert.deepEqual(draws,entry.faces);
 const m=root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':noarmor'))));assert.ok(m);assert.doesNotMatch(m.content,/Hope die|Fear die|PRIVATE_NPC_CANARY|termsHash/);
 const button=m.components.flatMap(r=>r.components).find(b=>b.custom_id?.endsWith(':noarmor')),e={...roll,id:'nc2-single-defense',channelId:'private-pc2',user:{id:'u2',bot:false},message:m,customId:button.custom_id,createdTimestamp:26000};
 root.client.emit('interactionCreate',{...e,id:'nc2-single-wrong-owner',user:{id:'u',bot:false}});await root.root.drain();assert.equal(f.rules.readIncomingDamage('c',hit.id),null);root.errors.length=0;
 f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);
 const receipt=f.rules.readIncomingDamage('c',hit.id);assert.ok(receipt);assert.equal(receipt.attack.actorId,'pc2');assert.equal(receipt.outcome.deathChoiceRequired,false);assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);assert.equal(f.rules.read('c',q).status,'resolved');
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,entry.stress+entry.cost);assert.equal(f.rules.readPcLife('c','pc').hope.hope,3);assert.deepEqual(f.rules.fear.readPool('c'),fear);assert.deepEqual(draws,entry.faces);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,1);
 const state=()=>({attack:f.rules.readPcAttack('c',q),completion:f.rules.readPeerHitCompletion('c',q),damage:f.rules.readIncomingDamage('c',hit.id),life:['pc','pc2'].map(id=>f.rules.readPcLife('c',id)),npc:npcState(),gm:f.rules.readGmRollConsequence('c',q),fear:f.rules.fear.readPool('c')});
 const saved=state(),sent=root.sent.length,calls=packets.length;f.restart();root.client.emit('interactionCreate',roll);root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),saved);assert.deepEqual(draws,entry.faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
 console.log('NC2_SINGLE_VARIABLE',JSON.stringify({name:entry.name,targets:entry.order,cost:entry.cost,draws:draws.length,overflow:attack.minionOverflow?.map(v=>v.npcId)??[],status:f.rules.read('c',q).status}));
});
