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
for(const entry of [
 {name:'nonlethal overflow',primary:'npc',faces:[[12,3],[12,12],[10,8],[4,4],[12,2],[12,1]],move:'Risk It All',status:'recovered',stress:true,allocation:2}
])test('NC2 recovered GM overflow '+entry.name,async t=>{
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
  if(c.purpose==='post_roll_gm_move'){assert.deepEqual(c.options,entry.status==='recovered'?['mark_stress','fiction_only','defer']:['fiction_only','defer']);assert.equal(c.attackerDeathState,entry.status);return {text:JSON.stringify({move:entry.stress||entry.invalid?'mark_stress':entry.hold==='defer'?'defer':'fiction_only'})};}
  if(c.purpose==='post_roll_consequence'){assert.equal(c.attackerDeathState,entry.status);assert.equal(Boolean(c.fictionOnlyGmMove),!entry.stress);if(entry.stress){assert.equal(c.committedGmConsequence.stressMarked,0);assert.equal(c.committedGmConsequence.hpMarked,1);assert.equal(c.committedGmConsequence.deathChoiceRequired,false);}assert.ok(!JSON.stringify(c).includes('PRIVATE_NPC_CANARY'));return {text:'A brass alarm bell begins ringing somewhere beyond the doorway.',materialClaims:[]};}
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
 const alarm='A brass alarm bell begins ringing somewhere beyond the doorway.';
 const originalSend=root.channel.send,originalFetch=root.channel.messages.fetch,originalPermissions=root.channel.permissionsFor;
 if(entry.hold==='uncertain'||entry.hold==='audience')root.channel.send=async body=>{
  const message=await originalSend(body);
  if(body.content===alarm){
   if(entry.hold==='uncertain')throw Error('Fixture response lost after historical fiction send');
   root.channel.permissionsFor=who=>originalPermissions((typeof who==='string'?who:who?.id)==='u2'?'u':who);
  }
  return message;
 };
 if(entry.hold==='readback')root.channel.messages.fetch=async request=>{
  const m=await originalFetch(request);return m?.content===alarm?{...m,content:'Altered historical narrative'}:m;
 };
 const move=lastControl(entry.move);assert.ok(move);await press(move,move.components.flatMap(r=>r.components).find(b=>b.label===entry.move),'nc2-attacker-death','u','private');
 assert.equal(f.rules.readIncomingDeathOutcome('c',pending.attackerDeathRef).status,'awaiting_allocation');assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(packets.filter(v=>v.purpose==='post_roll_gm_move').length,0);
 const allocationLabel='Clear 2 HP, 0 Stress',allocation=lastControl(allocationLabel);assert.ok(allocation);await press(allocation,allocation.components.flatMap(r=>r.components).find(b=>b.label===allocationLabel),'nc2-attacker-allocation','u','private');
 const death=f.rules.readIncomingDeathOutcome('c',pending.attackerDeathRef);assert.equal(death.status,'resolved');assert.equal(death.after.life.deathState.status,entry.status);assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);
 assert.deepEqual(draws,faces);assert.equal(f.rules.fear.readPool('c').amount,fear.amount+1);
 const errors=root.errors.map(e=>String(e?.error?.message??e?.message??JSON.stringify(e)));
 console.log('NC2_INCAPACITATION_DIAGNOSTIC',JSON.stringify({name:entry.name,parent:f.rules.read('c',q).status,gm:f.rules.readGmRollConsequence('c',q)?.kind??null,errors,gmSelections:packets.filter(v=>v.purpose==='post_roll_gm_move').map(v=>v.options),death:death.after.life.deathState.status}));
 assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,5);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,6);
 if(entry.hold){
  const gmRef='gm-stress-selection:'+hash(['c',q]),choice=f.f.root.knowledgeStore.proposal('c',gmRef+':decision'),sourceRef='source:'+hash(['c',roll.id,'pc']),row=f.turns.inspectNative('c',sourceRef);
  assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readGmRollConsequence('c',q),null);
  assert.equal(choice.move,entry.hold==='defer'?'defer':'fiction_only');
  assert.equal(packets.filter(v=>v.purpose==='post_roll_gm_move').length,1);
  assert.equal(packets.filter(v=>v.purpose==='post_roll_consequence').length,entry.hold==='defer'?0:1);
  assert.equal(root.sent.filter(m=>m.content===alarm).length,entry.hold==='defer'?0:1);
  if(entry.hold==='defer')assert.equal(row,null);
  else if(entry.hold==='uncertain'){assert.equal(row.status,'publication_uncertain');assert.equal(row.data.deliveredParts.length,0);}
  else if(entry.hold==='readback'){assert.equal(row.status,'published');assert.ok(errors.some(v=>v.includes('Exact historical fiction delivery readback required')),JSON.stringify(errors));}
  else {assert.ok(['published','publication_uncertain'].includes(row.status));assert.ok(errors.length||row.status==='publication_uncertain');}
  root.channel.send=originalSend;root.channel.messages.fetch=originalFetch;root.channel.permissionsFor=originalPermissions;
  const beforeReplay={action:f.rules.read('c',q),attacker:f.rules.readPcLife('c','pc'),defender:f.rules.readPcLife('c','pc2'),death,hit:f.rules.readPeerHit('c',q),completion:f.rules.readPeerHitCompletion('c',q),fear:f.rules.fear.readPool('c'),choice,row},calls=packets.length,sent=root.sent.length;
  root.errors.length=0;root.restart();for(const e of controls)root.client.emit('interactionCreate',e);await root.root.drain();
  assert.deepEqual(draws,faces);assert.equal(packets.length,calls);assert.equal(root.sent.length,sent);assert.equal(f.rules.readGmRollConsequence('c',q),null);
  assert.deepEqual({action:f.rules.read('c',q),attacker:f.rules.readPcLife('c','pc'),defender:f.rules.readPcLife('c','pc2'),death:f.rules.readIncomingDeathOutcome('c',pending.attackerDeathRef),hit:f.rules.readPeerHit('c',q),completion:f.rules.readPeerHitCompletion('c',q),fear:f.rules.fear.readPool('c'),choice:root.root.knowledgeStore.proposal('c',gmRef+':decision'),row:f.turns.inspectNative('c',sourceRef)},beforeReplay);
  console.log('NC2_HISTORICAL_HOLD',JSON.stringify({name:entry.name,hold:entry.hold,status:row?.status??null,errors,draws:draws.length}));return;
 }
 assert.deepEqual(errors,[]);
 const gmReceipt=f.rules.readGmRollConsequence('c',q);
 assert.ok(gmReceipt);assert.equal(gmReceipt.kind,entry.stress?'native_gm_roll_stress':'native_gm_roll_fiction');if(entry.stress){assert.equal(gmReceipt.deathRecoveryRef,death.id);assert.equal(gmReceipt.deathRecoveryHash,hash(death));assert.deepEqual(gmReceipt.after,{...death.after,defenses:{...death.after.defenses,hp:{...death.after.defenses.hp,current:5},revision:death.after.defenses.revision+1}});assert.equal(gmReceipt.hpMarked,1);assert.equal(gmReceipt.deathChoiceRequired,false);const cause=f.rules.readIncomingDamage('c',gmReceipt.id);assert.equal(cause.kind,'imposed_stress_overflow');assert.equal(cause.outcome.deathChoiceRequired,false);}else assert.deepEqual(gmReceipt.before,gmReceipt.after);assert.equal(gmReceipt.stressMarked,0);assert.equal(f.rules.read('c',q).status,'resolved');assert.deepEqual(gmReceipt.before,death.after);assert.equal(packets.filter(v=>v.purpose==='post_roll_gm_move').length,1);assert.equal(packets.filter(v=>v.purpose==='post_roll_consequence').length,1);
 const narrative=root.sent.filter(m=>m.content==='A brass alarm bell begins ringing somewhere beyond the doorway.');assert.equal(narrative.length,1);assert.equal(narrative[0].channelId,'private');
 const published=f.turns.inspectNative('c',entry.stress?'source:'+hash(['c',roll.id,'pc']):gmReceipt.delivery.sourceRef);assert.equal(published.status,'published');assert.equal(published.data.authorization.kind,'narrative');assert.equal(published.data.draft.receiptDependencies.some(d=>d.receiptRef==='gm-fiction:'+q),!entry.stress);
 const state=()=>({parent:f.rules.read('c',q),death:f.rules.readIncomingDeathOutcome('c',pending.attackerDeathRef),completion:f.rules.readPeerHitCompletion('c',q),attacker:f.rules.readPcLife('c','pc'),defender:f.rules.readPcLife('c','pc2'),attack:f.rules.readPcAttack('c',q),gm:f.rules.readGmRollConsequence('c',q),fear:f.rules.fear.readPool('c')});
 function historicalProof(){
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
   if(entry.status==='recovered'){
    const corrupt=createOwnerRollController({actionStore:f.rules,sourceAuthority:authority,preparation:f.preparation,lifecycle:f.lifecycle,ownerInspector:f.ownerInspector,notices:f.notices,choices,featureOptions:{check(){}},readCommittedInteraction:id=>{const row=receipts.read(id);return row?{...row,receipt:{...row.receipt,hash:'0'.repeat(64)}}:row;},rng:()=>{throw Error('Historical read cannot draw');}});
    assert.throws(()=>corrupt.recoverCommitted(b,{peerDeathRef:ref}),/Native recovery source changed/);
   }
   const proof=controller.recoverCommitted(b,{peerDeathRef:ref});
   assert.deepEqual(proof.receipt,transport.receipt);assert.equal(proof.bindingHash,transport.bindingHash);assert.equal(proof.result.publicationAuthority,false);
   assert.equal(proof.result.status,'awaiting_consequence');assert.equal(proof.result.consequenceRef,intrinsic.id);
   assert.deepEqual(proof,controller.recoverCommitted(b,{peerDeathRef:ref}));
   // Change only native reader output; never mutate the saved campaign.
   for(const [key,override,expected] of [
    ['readGmRollConsequence',(...args)=>({...f.rules.readGmRollConsequence(...args),originHash:'0'.repeat(64)}),/Exact historical mixed GM transition required/],
    ['readPcLife',(...args)=>{const v=f.rules.readPcLife(...args);return args[1]==='pc'?{...v,defenses:{...v.defenses,hp:{...v.defenses.hp,current:4}}}:v;},/Exact historical mixed peer death required/],
    ['readIncomingDamage',(...args)=>args[1]===gmReceipt.id?null:f.rules.readIncomingDamage(...args),/Exact historical mixed peer death required/]
   ]){
    const bad=createOwnerRollController({actionStore:{...f.rules,[key]:override},sourceAuthority:authority,preparation:f.preparation,lifecycle:f.lifecycle,ownerInspector:f.ownerInspector,notices:f.notices,choices,featureOptions:{check(){}},readCommittedInteraction:receipts.read,rng:()=>{throw Error('Historical read cannot draw');}});
    assert.throws(()=>bad.recoverCommitted(b,{peerDeathRef:ref}),expected);
   }
   return proof;
  }finally{choices.close();decisions.close();receipts.close();registry.close();}
 }
 const proof=historicalProof(),saved=state(),sent=root.sent.length,calls=packets.length;root.errors.length=0;root.restart();assert.deepEqual(historicalProof(),proof);for(const e of controls)root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(draws,faces);assert.deepEqual(state(),saved);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
 // Diagnostic only: preserve observed terminal status; do not equate a hold with complete parity.
});
