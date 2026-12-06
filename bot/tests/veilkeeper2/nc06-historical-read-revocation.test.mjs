import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/nc02-mixed-terminal-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {openComponentDecisionStore} from '../../src/v2/component-decision-store.js';
import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {createDiscordOwnerRollChoices} from '../../src/v2/discord-owner-roll-choices.js';
import {createOwnerRollController} from '../../src/v2/rules/owner-roll-controller.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
([
 {name:'Fear unconscious attacker',primary:'npc',faces:[[12,3],[12,12],[10,8],[4,4],[12,12]],move:'Avoid Death',status:'unconscious'},
 {name:'Fear dead attacker',primary:'pc2',faces:[[12,3],[12,12],[10,8],[4,4],[12,1],[12,12]],move:'Risk It All',status:'dead'},
 {name:'Fear recovered attacker',primary:'npc',faces:[[12,3],[12,12],[10,8],[4,4],[12,6],[12,6]],move:'Risk It All',status:'recovered'}
]).filter(entry=>entry.status==='recovered').forEach(entry=>test('NC6 historical read revocation '+entry.name,async t=>{
 const primary=entry.primary,expectedFear=!entry.lethal;
 const item={...inventoryExchangeCatalog('Katana'),id:'canonical-katana',equipped:true};
 const peer={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:8,proficiency:1,inventory:[{...inventoryExchangeCatalog('Circle-Forged Dreadplate'),id:'retaliation-armor',equipped:true}],resources:{hp:{current:0,max:6},armor:{current:0,max:6},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:22,severe:46}}};
 const f=await nativeFeatureUseFixture(t,{extraPc:peer,stressMarked:5,hpMarked:5,hope:3,initialRange:'Melee',profileRef:'adversary:pale-court-fixer',additionalNpcs:[{actorId:'npc2',profileRef:'adversary:pale-court-fixer'}],pairwiseRanges:[{first:'npc',second:'pc2',band:'Melee'},{first:'pc',second:'npc2',band:'Melee'}]});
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
 const draws=[],faces=entry.faces,packets=[];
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
  if(c.purpose==='post_roll_gm_move'){assert.deepEqual(c.options,entry.status==='recovered'?['mark_stress','fiction_only','defer']:['fiction_only','defer']);return {text:JSON.stringify({move:'defer'})};}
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


 const hit=f.rules.readPeerHit('c',q),settlement=f.rules.readActionRollSettlement('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
 assert.ok(hit);assert.equal(settlement.effects.fearGain,1);assert.equal(settlement.effects.hopeGain,0);assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,6);
 assert.equal(f.rules.readGmRollConsequence('c',q),null);
 const controls=[],press=async (msg,button,id,user='u2',channel='private-pc2')=>{assert.ok(msg,id);assert.ok(button,id);const e={...roll,id,channelId:channel,user:{id:user,bot:false},message:msg,customId:button.custom_id,createdTimestamp:26000};controls.push(e);root.client.emit('interactionCreate',e);await root.root.drain();};
 const armor=root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.[0]?.components.some(b=>b.custom_id.endsWith(':noarmor')));
 await press(armor,armor.components[0].components.find(b=>b.custom_id.endsWith(':noarmor')),'nc2-retaliation-defense');
 assert.deepEqual(root.errors,[]);
 const pending=f.rules.readPeerHitCompletion('c',q);assert.equal(pending.deathPending,true);assert.ok(pending.attackerDeathRef);assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,6);assert.equal(draws.length,4);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,1);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 const lastControl=label=>root.sent.findLast(m=>m.channelId==='private'&&m.components?.some(r=>r.components.some(b=>b.label===label)));
 const review=lastControl('I reviewed these risks');assert.ok(review);await press(review,review.components.flatMap(r=>r.components).find(b=>b.label==='I reviewed these risks'),'nc2-attacker-review','u','private');assert.deepEqual(root.errors,[]);
 const move=lastControl(entry.move);assert.ok(move);await press(move,move.components.flatMap(r=>r.components).find(b=>b.label===entry.move),'nc2-attacker-death','u','private');
 const death=f.rules.readIncomingDeathOutcome('c',pending.attackerDeathRef);assert.equal(death.status,'resolved');assert.equal(death.after.life.deathState.status,entry.status);assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);
 assert.deepEqual(draws,faces);assert.equal(f.rules.fear.readPool('c').amount,fear.amount+1);
 const errors=root.errors.map(e=>String(e?.error?.message??e?.message??JSON.stringify(e)));
 console.log('NC2_INCAPACITATION_DIAGNOSTIC',JSON.stringify({name:entry.name,parent:f.rules.read('c',q).status,gm:f.rules.readGmRollConsequence('c',q)?.kind??null,errors,gmSelections:packets.filter(v=>v.purpose==='post_roll_gm_move').map(v=>v.options),death:death.after.life.deathState.status}));
 assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,entry.status==='recovered'?0:6);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,entry.status==='recovered'?0:6);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.deepEqual(errors,[]);assert.equal(packets.filter(v=>v.purpose==='post_roll_gm_move').length,1);assert.deepEqual(packets.find(v=>v.purpose==='post_roll_gm_move').options,entry.status==='recovered'?['mark_stress','fiction_only','defer']:['fiction_only','defer']);
 const state=()=>({parent:f.rules.read('c',q),death:f.rules.readIncomingDeathOutcome('c',pending.attackerDeathRef),completion:f.rules.readPeerHitCompletion('c',q),attacker:f.rules.readPcLife('c','pc'),defender:f.rules.readPcLife('c','pc2'),attack:f.rules.readPcAttack('c',q),gm:f.rules.readGmRollConsequence('c',q),fear:f.rules.fear.readPool('c')});
 function historicalProof({revoked=false,race=false}={}){
  const decisions=openComponentDecisionStore(join(root.directory,'decisions.sqlite')),receipts=openInteractionReceipts(join(root.directory,'interactions.sqlite')),registry=openSourceRegistry(join(root.directory,'sources.sqlite'));
  const canonical=createCanonicalActorReaders({sceneStore:root.root.sceneStore,actionStore:f.rules,characterRepository:root.repository});
  const authority=createSourceAuthority({...canonical.readers,readActor:canonical.readConversationActor,sourceRegistry:registry});
  const choices=createDiscordOwnerRollChoices({client:root.client,sceneStore:root.root.sceneStore,sourceAuthority:authority,rollStore:f.rules.rolls,preparation:f.preparation,notices:f.notices,decisionStore:decisions,wasObserved:()=>false});
  try{
   const controller=createOwnerRollController({actionStore:f.rules,sourceAuthority:authority,preparation:f.preparation,lifecycle:f.lifecycle,ownerInspector:f.ownerInspector,notices:f.notices,choices,featureOptions:{check(){}},readCommittedInteraction:receipts.read,rng:()=>{throw Error('Historical read cannot draw');}});
   const transport=receipts.read(roll.id),b=transport.binding,ref=pending.attackerDeathRef;
   assert.throws(()=>controller.recoverCommitted(b),/Current authenticated scene source required/);
   assert.throws(()=>controller.recoverCommitted(b,{peerDeathRef:hit.id}),/Exact historical mixed peer death required/);
   assert.throws(()=>controller.recoverCommitted({...b,channelId:'private-pc2'},{peerDeathRef:ref}),/Exact historical mixed peer death required/);
   assert.throws(()=>controller.recoverCommitted(b,{peerDeathRef:ref,recoveryDeathRef:ref}),/Exact self-caused recovered owner receipt required|Exact historical mixed peer death required/);
   // Use the actual registered binding, then reject an altered committed
   // transport receipt even when every mechanical row remains unchanged.
   if(entry.status==='recovered'&&!revoked){
    const corrupt=createOwnerRollController({actionStore:f.rules,sourceAuthority:authority,preparation:f.preparation,lifecycle:f.lifecycle,ownerInspector:f.ownerInspector,notices:f.notices,choices,featureOptions:{check(){}},readCommittedInteraction:id=>{const row=receipts.read(id);return row?{...row,receipt:{...row.receipt,hash:'0'.repeat(64)}}:row;},rng:()=>{throw Error('Historical read cannot draw');}});
    assert.throws(()=>corrupt.recoverCommitted(b,{peerDeathRef:ref}),/Native recovery source changed/);
   }
      if(revoked){assert.throws(()=>controller.recoverCommitted(b,{peerDeathRef:ref}),/Current authenticated scene source required/);return null;}
   if(race){
    let count=0;
    const changing=createOwnerRollController({actionStore:f.rules,sourceAuthority:authority,preparation:f.preparation,lifecycle:f.lifecycle,ownerInspector:f.ownerInspector,notices:f.notices,choices,featureOptions:{check(){}},readCommittedInteraction:id=>{const row=receipts.read(id);return ++count===1?row:{...row,receipt:{...row.receipt,hash:'1'.repeat(64)}};},rng:()=>{throw Error('Historical read cannot draw');}});
    assert.throws(()=>changing.recoverCommitted(b,{peerDeathRef:ref}),/Native recovery source changed/);
    assert.ok(count>=2);
   }
   const proof=controller.recoverCommitted(b,{peerDeathRef:ref});
   assert.deepEqual(proof.receipt,transport.receipt);assert.equal(proof.bindingHash,transport.bindingHash);assert.equal(proof.result.publicationAuthority,false);
   assert.equal(proof.result.status,'awaiting_consequence');assert.equal(proof.result.consequenceRef,intrinsic.id);
   assert.deepEqual(proof,controller.recoverCommitted(b,{peerDeathRef:ref}));
   return proof;
  }finally{choices.close();decisions.close();receipts.close();registry.close();}
 }
 const proof=historicalProof({race:true}),saved=state();root.errors.length=0;root.restart();assert.deepEqual(historicalProof(),proof);for(const e of controls)root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(draws,faces);assert.deepEqual(state(),saved);
  // A historical epoch is not permission to use a subsequently deleted declaration.
 const scenes=root.root.sceneStore,old=scenes.readers.readMessage('c',origin.messageId),{revision,...data}=old;
 scenes.commitSnapshot({campaignId:'c',principal:'transport',sourceRef:'nc6-revoke-historical-origin',records:[{kind:'message',expectedRevision:Number(revision),data:{...data,deleted:true}}]},{check(){}});
 assert.equal(historicalProof({revoked:true}),null);root.restart();assert.equal(historicalProof({revoked:true}),null);
 assert.deepEqual(state(),saved);assert.deepEqual(draws,faces);
 console.log('NC6_HISTORICAL_AUTHORITY',JSON.stringify({raceRejected:true,deletedSourceRejected:true,coldRejected:true,terminal:saved.parent.status}));
}));
