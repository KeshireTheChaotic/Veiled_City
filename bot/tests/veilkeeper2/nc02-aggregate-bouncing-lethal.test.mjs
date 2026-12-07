import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-typed-defense-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const equipped=(name,id)=>({...inventoryExchangeCatalog(name),id,equipped:true});
test('NC2 conversational Bouncing lethal Armor payment rolls back and resumes private death, closes untargetable cohort',async t=>{
 const pc=(id,user,armor,level,major,severe,max,marked,weapon)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id+' figure',data:{level,proficiency:1,resources:{hp:{current:id==='pc3'?5:0,max:6},armor:{current:marked,max},stress:{current:id==='pc3'?6:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major,severe},inventory:[equipped(armor,'armor-'+id),...(weapon?[equipped(weapon,'secondary-'+id)]:[])]}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2','Godbound Laminar',8,21,44,6,2,'Eldritch Vambrace'),extraPcs:[pc('pc3','u3','Runes of Fortification',5,22,48,6,5,'Buckler')],stressMarked:2,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:['pc2','pc3'].map(id=>({first:'npc',second:id,band:'Melee'}))});
 const root=f.f,old=root.repository.getCharacter,item=equipped('Arc Wand','canonical-bouncing');
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Presence:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-bouncing-d4-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:['pc2','pc3'].map(id=>({first:'pc',second:id,band:'Melee'}))},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const peerContact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-bouncing-d4-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const first=f.contact.targetRef,additional=['pc2','pc3'].map(id=>peerContact(id).targetRef);
 const source=await f.authoredSource('pc','I mark two Stress to strike the guard and both figures with my Arc Wand using Bouncing.');
 const origin=f.options.sourceAuthority.eventForReference(source.id),message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 const snapshot=()=>({pc:['pc','pc2','pc3'].map(a=>f.rules.readPcLife('c',a)),npc:f.rules.inspectEncounterNpc('c','s','npc',f.options),fear:f.rules.fear.readPool('c'),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)});
 const initial=snapshot(),sent=root.sent.length,draws=[],packets=[],faces=[[12,12]];
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next,'unexpected entropy');assert.equal(next[0],sides);draws.push(next);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   if(c.utterance!==source.text)return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
   const matches=p=>Array.isArray(p.targets)?p.secondary==='subset'&&p.targets.some(t=>t.target_ref===first&&additional.every(ref=>t.additional_targets?.includes(ref))):p.target_ref===first&&additional.every(ref=>p.additional_targets?.includes(ref));
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Arc Wand'&&matches(v.parameters));
   assert.ok(option,'Missing exact aggregate Bouncing option '+JSON.stringify(c.options));
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Presence',difficulty:12,stakes:'Strike the three figures.',additional_targets:additional,...(option.parameters.secondary?{target_ref:first}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_consequence')return {text:'The arc of light flashes through the doorway.',materialClaims:[]};
  if(c.native_intent_resolution&&c.native_intent_resolution.status!=='not_applicable'){
   const p=c.native_intent_resolution.receipt;
   assert.equal(c.native_intent_resolution.status,'unresolved');assert.equal(p.operation,'owner_attack_preparation_pending');assert.equal(p.activation_authorized,false);assert.equal(p.effects_committed,false);assert.deepEqual(p.disclosure.recipient_ids,['u']);
   assert.doesNotMatch(JSON.stringify(p),/Buckler|Silkchain|armorSlots|ownerUserId|reviewHash|pc2|pc3|u2|u3/);assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);
  }
  return {text:'The figures have room to react to the impending strike.',materialClaims:[]};
 }};
 f.restart();root.client.emit('messageCreate',message);await root.root.drain();
 const parentKey='peer-pre-attack:'+hash(['c',source.id]),parent=root.root.knowledgeStore.proposal('c',parentKey),turn=f.turns.inspectNative('c',source.id);
 assert.ok(parent,JSON.stringify({errors:root.errors,turn,purposes:packets.map(p=>p.purpose)}));assert.deepEqual(root.errors,[]);
 assert.equal(parent.kind,'native_peer_preattack_cohort_offer');assert.equal(parent.planInputHash,hash(parent.planInput));assert.equal(turn.status,'published');
 assert.deepEqual(parent.capture.cohort.targets.map(v=>v.actorId),['npc','pc2','pc3']);assert.equal(parent.capture.cohort.payment.amount,2);
 const dep=turn.data.draft.receiptDependencies.find(d=>d.receiptRef.startsWith('pc-no-roll:peer-preattack:'));assert.ok(dep);
 const delivered=root.sent.slice(sent),notices=['pc2','pc3'].map(id=>delivered.find(m=>m.channelId==='private-'+id&&m.components?.flatMap(r=>r.components).some(b=>b.custom_id.endsWith(':prearmor'))));
 assert.ok(notices.every(Boolean));assert.equal(delivered[0].channelId,'private');assert.equal(delivered.length,3);assert.match(notices[0].components[0].components[1].label,/\+6 Evasion/);assert.match(notices[1].content,/final HP and require a death move/);
 assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);
 const event=(id,user,notice,token)=>({id,client:root.client,guildId:'c',channelId:notice.channelId,user:{id:user,bot:false},message:notice,customId:token,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 const choose=(i,id,user)=>event(id,user,notices[i],notices[i].components[0].components.find(b=>b.custom_id.endsWith(':prearmor')).custom_id);
 const a=choose(0,'bouncing-defender-a','u2'),b=choose(1,'bouncing-defender-b','u3');
 root.client.emit('interactionCreate',b);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);
 f.restart();
 const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
 try{
  const ref='peer-pre-attack-death:'+hash(['c',source.id]),key='peer-pre-attack-payment:'+hash(['c',source.id]);
  assert.equal(parent.capture.reviews[1].paymentHold,'final_hp_requires_death_interruption');
  assert.equal(parent.capture.reviews[0].paymentHold,null);
  db.exec("CREATE TRIGGER nc2_aggregate_lethal_fault BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'incoming-death:peer-pre-attack-death:%' BEGIN SELECT RAISE(ABORT,'NC2 aggregate lethal eligibility fault'); END");
  try{root.client.emit('interactionCreate',a);await root.root.drain();}finally{db.exec('DROP TRIGGER nc2_aggregate_lethal_fault');}
  assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);assert.equal(f.rules.readAggregatePeerPreAttackPayment(parent.request),null);assert.equal(f.rules.readIncomingDamage('c',ref),null);assert.equal(f.rules.readIncomingDeath('c',ref),null);
  assert.match(root.replies.at(-1).content,/defense-reconcile request:/);assert.ok(root.errors.length);
  const cmd=(id,user='u2',channel='private-pc2',review=parent.capture.reviews[0])=>({id,client:root.client,guildId:'c',channelId:channel,user:{id:user,bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'defense-reconcile',getString:()=> 'peer-pre-attack:'+review.scopeHash},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
  f.restart();root.errors.length=0;
  root.client.emit('interactionCreate',cmd('aggregate-lethal-original-recovery'));await root.root.drain();assert.deepEqual(root.errors,[]);
  const receipt=f.rules.readAggregatePeerPreAttackPayment(parent.request),cause=f.rules.readIncomingDamage('c',ref),eligible=f.rules.readIncomingDeath('c',ref);
  assert.ok(receipt);assert.equal(receipt.deathRef,ref);assert.equal(receipt.preparation.offerHash,hash(parent));assert.equal(receipt.preparation.receiptHash,dep.receiptHash);
  assert.equal(receipt.entries[0].modifier.difficulty,18);assert.equal(receipt.entries[0].after.defenses.armorSlots.current,3);assert.equal(receipt.entries[0].after.hope.hope,3);
  assert.equal(receipt.entries[1].deathRef,ref);assert.equal(receipt.entries[1].modifier,null);assert.equal(receipt.entries[1].payment.deathChoiceRequired,true);assert.equal(receipt.entries[1].after.defenses.hp.current,6);assert.equal(receipt.entries[1].after.defenses.armorSlots.current,6);
  assert.equal(receipt.entries[1].causeHash,hash(cause));assert.equal(cause.attack.ownerUserId,'u3');assert.equal(cause.attack.actorId,'pc3');assert.equal(cause.attack.sourceRef,receipt.entries[1].choice.sourceRef);assert.equal(eligible.actorId,'pc3');assert.equal(eligible.status,'awaiting_owner');
  assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);assert.deepEqual(f.rules.readPcLife('c','pc'),initial.pc[0]);assert.deepEqual(f.rules.inspectEncounterNpc('c','s','npc',f.options),initial.npc);assert.deepEqual(f.rules.fear.readPool('c'),initial.fear);assert.deepEqual(draws,[]);
  assert.throws(()=>f.rules.previewPcAttack(parent.request,f.options),/death interruption requires fresh adjudication/);
  assert.throws(()=>f.rules.previewPcAttack({...parent.request,additionalTargets:parent.request.additionalTargets.slice(0,1)},f.options));
  const paid=snapshot(),deathNotice=root.sent.findLast(m=>m.channelId==='private-pc3'&&m.components?.flatMap(r=>r.components).some(b=>b.label==='I reviewed these risks'));assert.ok(deathNotice,JSON.stringify(root.sent.slice(sent)));assert.equal(root.sent.filter(m=>m.channelId==='private-pc2'&&m.components?.flatMap(r=>r.components).some(b=>b.label==='I reviewed these risks')).length,0);
  assert.equal(root.sent.some(m=>m.components?.flatMap(r=>r.components).some(b=>b.custom_id.startsWith('vk2roll:'))),false);
  const count=root.sent.length,calls=packets.length;
  f.restart();for(const e of [a,b])root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snapshot(),paid);assert.deepEqual(draws,[]);assert.equal(root.sent.length,count);assert.equal(packets.length,calls);
  const press=async(msg,label,id,user='u3')=>{const button=msg.components.flatMap(r=>r.components).find(v=>v.label===label);assert.ok(button,label);const e=event(id,user,msg,button.custom_id);e.createdTimestamp=22000;root.client.emit('interactionCreate',e);await root.root.drain();return e;};
  await press(deathNotice,'I reviewed these risks','aggregate-lethal-wrong','u2');assert.equal(f.rules.readIncomingDeathReview('c',ref),null);root.errors.length=0;
  const review=await press(deathNotice,'I reviewed these risks','aggregate-lethal-review');assert.deepEqual(root.errors,[]);
  const choices=root.sent.findLast(m=>m.channelId==='private-pc3'&&m.components?.flatMap(r=>r.components).some(v=>v.label==='Avoid Death'));assert.ok(choices);
  const chosen=await press(choices,'Avoid Death','aggregate-lethal-choice');assert.deepEqual(root.errors,[]);
  const death=f.rules.readIncomingDeathOutcome('c',ref),closure=f.rules.readLethalPeerClosure(parent.request);assert.equal(death.status,'resolved');assert.equal(death.result,'unconscious');assert.ok(closure);assert.equal(closure.reason,'original_target_untargetable');assert.equal(closure.paymentHash,hash(receipt));assert.equal(closure.deathHash,hash(death));assert.equal(closure.requiresFreshDeclaration,true);
  assert.deepEqual(draws,faces);assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);assert.deepEqual(f.rules.readPcLife('c','pc2'),paid.pc[1]);assert.deepEqual(f.rules.readPcLife('c','pc'),initial.pc[0]);assert.deepEqual(f.rules.inspectEncounterNpc('c','s','npc',f.options),initial.npc);assert.deepEqual(f.rules.readAggregatePeerPreAttackPayment(parent.request),receipt);
  assert.throws(()=>f.rules.previewPcAttack(parent.request,f.options),/death interruption requires fresh adjudication/);
  const final=snapshot(),finalCount=root.sent.length,finalCalls=packets.length;f.restart();for(const e of [a,b,review,chosen])root.client.emit('interactionCreate',e);await root.root.drain();
  assert.deepEqual(snapshot(),final);assert.deepEqual(draws,faces);assert.deepEqual(f.rules.readLethalPeerClosure(parent.request),closure);assert.equal(root.sent.length,finalCount);assert.equal(packets.length,finalCalls);
  console.log('NC2_AGGREGATE_LETHAL_AVOID',JSON.stringify({armor:receipt.entries.map(e=>e.after.defenses.armorSlots.current),hp:receipt.entries.map(e=>e.after.defenses.hp.current),death:death.result,draws:draws.length,closure:closure.reason,attackActivated:false}));
 }finally{db.close();}
});