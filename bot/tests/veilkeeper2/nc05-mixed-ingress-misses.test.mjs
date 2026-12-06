import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/nc02-mixed-terminal-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
for(const entry of [
 {name:'NPC-only hit',primary:'npc',evasion:20,faces:[[12,12],[12,3],[10,8]],npcHit:true,peerHit:false},
 {name:'PC-only hit',primary:'pc2',evasion:12,faces:[[12,8],[12,3],[10,8]],npcHit:false,peerHit:true},
 {name:'all miss',primary:'npc',evasion:12,faces:[[12,5],[12,1]],npcHit:false,peerHit:false}
])test('NC5 registered mixed '+entry.name,async t=>{
 const {primary,faces,npcHit,peerHit}=entry;
 const item={...inventoryExchangeCatalog('Katana'),id:'canonical-katana',equipped:true};
 const peer={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:entry.evasion,thresholds:{major:8,severe:16}}};
 const f=await nativeFeatureUseFixture(t,{extraPc:peer,stressMarked:3,hope:3,initialRange:'Melee',profileRef:'adversary:pale-court-fixer',additionalNpcs:[{actorId:'npc2',profileRef:'adversary:pale-court-fixer'}],pairwiseRanges:[{first:'npc',second:'pc2',band:'Melee'},{first:'pc',second:'npc2',band:'Melee'}]});
 const root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const c=original(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Agility:2},proficiency:1};return c;};
 const other=f.observeTarget('npc2'),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-registered-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const contact=f.rules.recordTargeting({...f.contact.request,id:'nc2-registered-peer',targetActorId:'pc2',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const first=primary==='npc'?f.contact:contact,second=primary==='npc'?contact:f.contact,secondary=primary==='npc'?'pc2':'npc';
 const source=await f.authoredSource('pc','I mark one Stress to strike both the guard and Peer with my Katana.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const before=f.rules.readPcLife('c','pc'),defender=f.rules.readPcLife('c','pc2'),npc=f.rules.inspectEncounterNpc('c','s','npc',f.options),fear=f.rules.fear.readPool('c');
 const operations=authority.context(source).operations,rows=operations.filter(v=>v.action.kind==='attack.npc'&&v.action.parameters.weapon==='Katana').flatMap(v=>{const p=v.action.parameters;return p.targets??[{target_ref:p.target_ref,additional_targets:p.additional_target?[p.additional_target]:p.additional_targets??[]}];});
 for(const [a,b] of [[f.contact,contact],[contact,f.contact],[f.contact,other]])assert.ok(rows.some(r=>r.target_ref===a.targetRef&&r.additional_targets?.includes(b.targetRef)),'Expected current source-qualified pair');
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 const request={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'attack.npc',parameters:{target_ref:first.targetRef,additional_target:second.targetRef,weapon:'Katana'}}},decision={decision:'roll',trait:'Agility',difficulty:12,stakes:'Strike the two targets.',declaration:source.text};
 assert.throws(()=>authority.prepareRolled(source,{...request,action:{...request.action,parameters:{...request.action.parameters,additional_target:first.targetRef}}},decision),/mixed|distinct/i);
 assert.throws(()=>authority.prepareRolled(source,{...request,action:{...request.action,parameters:{...request.action.parameters,additional_target:'target:forged'}}},decision),/mixed|distinct/i);
 assert.throws(()=>authority.prepareRolled(source,{...request,action:{...request.action,parameters:{...request.action.parameters,success_condition:'Vulnerable'}}},decision),/mixed/i);
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const draws=[],packets=[];
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next,'unexpected entropy');assert.equal(sides,next[0]);draws.push([sides,next[1]]);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Katana'&&(v.parameters.additional_target===second.targetRef&&v.parameters.target_ref===first.targetRef||v.parameters.secondary==='single'&&v.parameters.targets.some(t=>t.target_ref===first.targetRef&&t.additional_targets?.includes(second.targetRef))));
   assert.ok(option,JSON.stringify(c.options));return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Agility',difficulty:12,stakes:'Strike both targets.',...(option.parameters.secondary?{target_ref:first.targetRef,additional_targets:[second.targetRef]}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move')return {text:JSON.stringify({move:c.options.includes('fiction_only')?'fiction_only':c.options[0]})};
  return {text:'The blade flashes at the doorway.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);const q=plan.prospectiveRequest.id;
 assert.deepEqual(plan.hostileCohort.targets.map(v=>v.actorId),[primary,secondary]);assert.match(plan.input.stakes,/no player resource gains/);assert.equal(draws.length,0);assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);assert.equal(notice.channelId,'private');notice.createdTimestamp=10000;
 const roll={id:'nc2-registered-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',roll);await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q),peerHitReceipt=f.rules.readPeerHit('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),settlement=f.rules.readActionRollSettlement('c',q);
 assert.equal(Boolean(hit),npcHit||peerHit);assert.equal(Boolean(peerHitReceipt),peerHit);
 assert.equal(intrinsic.result.success,npcHit||peerHit);assert.equal(settlement.playerGainsSuppressed,true);assert.equal(settlement.effects.hopeGain,0);assert.equal(settlement.effects.stressCleared,0);assert.equal(settlement.effects.fearGain,0);
 assert.deepEqual(draws,faces);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,4);assert.equal(f.rules.readPcLife('c','pc').hope.hope,3);
 assert.deepEqual(f.rules.readPcLife('c','pc2'),defender);
 if(hit){assert.deepEqual(hit.targets.map(t=>[t.npcId,t.hit]),plan.hostileCohort.targets.map(t=>[t.actorId,t.actorId==='npc'?npcHit:peerHit]));assert.equal(hit.damage.total,11);}
 else assert.equal(intrinsic.effectRef,null);
 const npcAfter=f.rules.inspectEncounterNpc('c','s','npc',f.options);assert.equal(npcAfter.hp.current<npc.hp.current,npcHit);
 const armor=root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.[0]?.components.some(b=>b.custom_id.endsWith(':noarmor')));
 assert.equal(Boolean(armor),peerHit);assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),peerHit);
 let choose=null;
 if(peerHit){
  assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.doesNotMatch(armor.content,/PRIVATE_NPC_CANARY|Hope die|Fear die|pc2/);
  const button=armor.components[0].components.find(b=>b.custom_id.endsWith(':noarmor'));
  choose={...roll,id:'nc5-registered-defense',channelId:'private-pc2',user:{id:'u2',bot:false},message:armor,customId:button.custom_id,createdTimestamp:26000};
  root.client.emit('interactionCreate',choose);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.ok(f.rules.readIncomingDamage('c',peerHitReceipt.id));assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);
  assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,2);
 }else assert.deepEqual(f.rules.readPcLife('c','pc2'),defender);
 assert.equal(f.rules.read('c',q).status,'resolved');assert.deepEqual(f.rules.fear.readPool('c'),fear);
 const snapshot=()=>({hit:f.rules.readPcAttack('c',q),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),settlement:f.rules.readActionRollSettlement('c',q),action:f.rules.read('c',q),attacker:f.rules.readPcLife('c','pc'),defender:f.rules.readPcLife('c','pc2'),npc:f.rules.inspectEncounterNpc('c','s','npc',f.options),...(peerHit?{completion:f.rules.readPeerHitCompletion('c',q),damage:f.rules.readIncomingDamage('c',peerHitReceipt.id)}:{})});
 const saved=structuredClone(snapshot()),sent=root.sent.length;
 f.restart();root.client.emit('interactionCreate',roll);if(choose)root.client.emit('interactionCreate',choose);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(draws,faces);assert.deepEqual(snapshot(),saved);assert.equal(root.sent.length,sent);
 console.log('NC5_REGISTERED_MIXED_MISS',JSON.stringify({name:entry.name,damage:hit?.damage.total??null,draws:draws.length,npcHit,peerHit}));
});
