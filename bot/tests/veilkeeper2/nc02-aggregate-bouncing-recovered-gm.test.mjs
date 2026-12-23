import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-typed-defense-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const equipped=(name,id)=>({...inventoryExchangeCatalog(name),id,equipped:true});
for(const mode of ['retain','drift','defer'])test('NC2 recovered aggregate GM selection '+mode,async t=>{
 const pc=(id,user,armor,level,major,severe,max,marked,weapon)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id+' figure',data:{level,proficiency:1,resources:{hp:{current:id==='pc3'?5:0,max:6},armor:{current:marked,max},stress:{current:id==='pc3'?6:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major,severe},inventory:[equipped(armor,'armor-'+id),...(weapon?[equipped(weapon,'secondary-'+id)]:[])]}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2','Godbound Laminar',8,21,44,6,2,'Eldritch Vambrace'),extraPcs:[pc('pc3','u3','Runes of Fortification',5,22,48,6,4,'Buckler')],stressMarked:2,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:['pc2','pc3'].map(id=>({first:'npc',second:id,band:'Melee'}))});
 const root=f.f,old=root.repository.getCharacter,item=equipped('Arc Wand','canonical-bouncing');
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Presence:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-bouncing-d4-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:['pc2','pc3'].map(id=>({first:'pc',second:id,band:'Melee'}))},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const peerContact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-bouncing-d4-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const first=f.contact.targetRef,additional=['pc2','pc3'].map(id=>peerContact(id).targetRef);
 const source=await f.authoredSource('pc','I mark two Stress to strike the guard and both figures with my Arc Wand using Bouncing.');
 const origin=f.options.sourceAuthority.eventForReference(source.id),message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 const snapshot=()=>({pc:['pc','pc2','pc3'].map(a=>f.rules.readPcLife('c',a)),npc:f.rules.inspectEncounterNpc('c','s','npc',f.options),fear:f.rules.fear.readPool('c'),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)});
 const initial=snapshot(),sent=root.sent.length,draws=[],packets=[],faces=[[12,6],[12,6]];
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next,'unexpected entropy');assert.equal(next[0],sides);draws.push(next);return next[1];};
 let driftChannel=null;
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='native_recovered_peer_adjudication'){
   assert.equal(c.visibility,'gm_private');assert.equal(c.declaration,source.text);assert.equal(c.weapon,'Arc Wand');
   assert.deepEqual(c.qualifiedModifier,{difficulty:13});
   assert.deepEqual(c.qualifiedCohort,[{kind:'npc',difficulty:15,recovered:false},{kind:'pc',difficulty:18,recovered:false},{kind:'pc',difficulty:13,recovered:true}]);
   assert.doesNotMatch(JSON.stringify(c),/ownerUserId|armorSlots|scopeHash|deathRef|paymentHash|private-pc[23]/);
   if(mode==='drift')driftChannel.permissionsFor=()=>({has:()=>false});
   return {text:mode==='defer'?'{"decision":"defer"}':'{"decision":"retain"}'};
  }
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
  const ref='peer-pre-attack-death:'+hash(['c',source.id]);
  root.client.emit('interactionCreate',a);await root.root.drain();assert.deepEqual(root.errors,[]);
  const receipt=f.rules.readAggregatePeerPreAttackPayment(parent.request);
  assert.ok(receipt);assert.equal(receipt.deathRef,ref);
  const opts=()=>({...f.options,knowledgeStore:root.root.knowledgeStore,turnStore:f.turns});
  const inspect=(o=opts())=>f.rules.inspectRecoveredLethalPeerPreparation('c',source.id,o);
  assert.equal(inspect(),null);
  const deathNotice=root.sent.findLast(m=>m.channelId==='private-pc3'&&m.components?.flatMap(r=>r.components).some(v=>v.label==='I reviewed these risks'));assert.ok(deathNotice);
  const press=async(msg,label,id,user='u3')=>{const button=msg.components.flatMap(r=>r.components).find(v=>v.label===label);assert.ok(button,label);const e=event(id,user,msg,button.custom_id);e.createdTimestamp=22000;root.client.emit('interactionCreate',e);await root.root.drain();return e;};
  await press(deathNotice,'I reviewed these risks','aggregate-risk-review');assert.deepEqual(root.errors,[]);
  const choices=root.sent.findLast(m=>m.channelId==='private-pc3'&&m.components?.flatMap(r=>r.components).some(v=>v.label==='Risk It All'));assert.ok(choices);
  const chosen=await press(choices,'Risk It All','aggregate-risk-choice');assert.deepEqual(root.errors,[]);
  const death=f.rules.readIncomingDeathOutcome('c',ref);
  assert.equal(death.status,'resolved');assert.equal(death.result,'recovered');
  assert.equal(f.rules.readPcLife('c','pc3').defenses.hp.current,0);assert.equal(f.rules.readPcLife('c','pc3').life.stress.current,0);assert.equal(f.rules.readPcLife('c','pc3').defenses.armorSlots.current,5);
  assert.equal(f.rules.readLethalPeerClosure(parent.request),null);assert.deepEqual(draws,faces);
  const recovered=snapshot(),count=root.sent.length,calls=packets.length;
  f.restart();const evidence=inspect();
  assert.ok(evidence);assert.equal(evidence.kind,'native_recovered_aggregate_peer_preparation_review');assert.equal(evidence.actorId,'pc3');assert.equal(evidence.paymentHash,hash(receipt));assert.equal(evidence.deathHash,hash(death));
  assert.equal(evidence.executionAuthority,false);assert.equal(evidence.publicationAuthority,false);assert.equal(evidence.effectsCommitted,false);assert.equal(evidence.requiresCurrentGmAdjudication,true);assert.equal(evidence.requiresLiveAudienceVerification,true);
  assert.deepEqual(evidence.modifier,{difficulty:13,advantage:0,disadvantage:0});
  assert.deepEqual(evidence.cohort.targets.map(v=>[v.actorId,v.difficulty]),[['npc',15],['pc2',18],['pc3',13]]);assert.equal(evidence.sharedDifficulty,13);
  assert.deepEqual(inspect(),evidence);
  assert.deepEqual(snapshot(),recovered);assert.deepEqual(draws,faces);assert.equal(root.sent.length,count);assert.equal(packets.length,calls);
  assert.throws(()=>f.rules.previewPcAttack(parent.request,{...opts(),recovery:evidence}),/death interruption requires fresh adjudication/);
  assert.throws(()=>f.rules.previewPcAttack({...parent.request,additionalTargets:parent.request.additionalTargets.slice(0,1)},opts()));
  const q=receipt.entries[1].choice.requestRef,sibling=receipt.entries[0].choice.requestRef,arb='gm-roll-arbitration:'+hash(['c',parent.id]);
  const read=()=>root.root.knowledgeStore.proposal('c',arb),selection=()=>root.root.knowledgeStore.proposal('c',arb+':selection');
  const command=(id,user='u3',channel='private-pc3',request=q)=>({id,client:root.client,guildId:'c',channelId:channel,user:{id:user,bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'defense-reconcile',getString:()=>request},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
  const unchanged=(extra=0)=>{assert.deepEqual(snapshot(),recovered);assert.deepEqual(draws,faces);assert.equal(root.sent.length,count);assert.equal(packets.length,calls+extra);assert.deepEqual(f.rules.readAggregatePeerPreAttackPayment(parent.request),receipt);assert.deepEqual(f.rules.readIncomingDeathOutcome('c',ref),death);};
  const other=await root.guild.channels.fetch('private-pc2'),perms=other.permissionsFor;driftChannel=other;
  // Another owner cannot trigger the recovered target's private review.
  root.client.emit('interactionCreate',command('aggregate-recovered-gm-wrong','u2','private-pc2'));await root.root.drain();unchanged();assert.equal(read(),null);assert.equal(selection(),null);
  root.errors.length=0;
  root.client.emit('interactionCreate',command('aggregate-recovered-gm-sibling','u2','private-pc2',sibling));await root.root.drain();assert.deepEqual(root.errors,[]);unchanged();assert.equal(read(),null);assert.doesNotMatch(root.replies.at(-1).content,/Risk It All|pc3|u3|Difficulty|13|deathRef/);
  if(mode==='retain'){
   other.permissionsFor=()=>({has:()=>false});
   try{root.client.emit('interactionCreate',command('aggregate-recovered-gm-route-denied'));await root.root.drain();assert.ok(root.errors.length);unchanged();assert.equal(read(),null);assert.equal(selection(),null);}finally{other.permissionsFor=perms;}
   root.errors.length=0;
   const part=turn.data.deliveredParts[0],fetch=root.channel.messages.fetch;
   root.channel.messages.fetch=async args=>{const m=await fetch(args);return args.message===part.messageId?{...m,content:'Changed delivered narrative'}:m;};
   try{root.client.emit('interactionCreate',command('aggregate-recovered-gm-delivery-denied'));await root.root.drain();assert.ok(root.errors.length);unchanged();assert.equal(read(),null);assert.equal(selection(),null);}finally{root.channel.messages.fetch=fetch;}
   root.errors.length=0;
  }
  const recovery=command('aggregate-recovered-gm-original');
  try{root.client.emit('interactionCreate',recovery);await root.root.drain();}finally{other.permissionsFor=perms;}
  const claim=read(),decision=selection();assert.ok(claim,JSON.stringify(root.errors));
  assert.equal(claim.kind,'native_gm_recovered_peer_adjudication');assert.equal(claim.status,'claimed');assert.equal(claim.requestRef,parent.id);assert.equal(claim.sourceRef,source.id);assert.equal(claim.executionAuthority,false);assert.equal(claim.publicationAuthority,false);
  assert.equal(packets.filter(v=>v.purpose==='native_recovered_peer_adjudication').length,1);
  if(mode==='drift'){assert.equal(decision,null);assert.ok(root.errors.length);}
  else{assert.deepEqual(root.errors,[]);assert.ok(decision);assert.equal(decision.kind,'native_gm_recovered_peer_selection');assert.equal(decision.decision,mode==='defer'?'defer':'retain');if(mode==='defer')assert.match(root.replies.at(-1).content,/GM has deferred the original attempt/);assert.equal(decision.claimHash,hash(claim));assert.equal(decision.evidenceHash,claim.evidenceHash);assert.equal(decision.effectsCommitted,false);assert.equal(decision.executionAuthority,false);assert.doesNotMatch(root.replies.at(-1).content,/Difficulty|13|pc2|u2|deathRef/);}
  unchanged(1);
  assert.throws(()=>f.rules.previewPcAttack(parent.request,opts()),/death interruption requires fresh adjudication/);
  assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
  f.restart();root.errors.length=0;
  const replies=root.replies.length;root.client.emit('interactionCreate',recovery);await root.root.drain();assert.equal(root.replies.length,replies);unchanged(1);
  root.client.emit('interactionCreate',command('aggregate-recovered-gm-repeat'));await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(read(),claim);assert.deepEqual(selection(),decision);unchanged(1);
  console.log('NC2_AGGREGATE_RECOVERED_GM',JSON.stringify({mode,targets:evidence.cohort.targets.map(t=>t.difficulty),shared:evidence.sharedDifficulty,claim:claim.status,decision:decision?.decision??null,gmCalls:1,draws:draws.length,attackActivated:false}));
 }finally{db.close();}
});