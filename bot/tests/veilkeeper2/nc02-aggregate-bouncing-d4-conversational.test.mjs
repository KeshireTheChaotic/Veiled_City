import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-typed-defense-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {readDeliveredNarrative} from '../../src/v2/publication-memory.js';
import {deliveredPeerPreparation,deliveredFeaturePreparation} from '../../src/v2/native-feature-preparation-authority.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const equipped=(name,id)=>({...inventoryExchangeCatalog(name),id,equipped:true});
test('NC2 conversational Bouncing with paid Timeslowing restores recorded d4 and resolves exact mixed targets',async t=>{
 const pc=(id,user,armor,level,major,severe,max,marked,weapon)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id+' figure',data:{level,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:marked,max},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major,severe},inventory:[equipped(armor,'armor-'+id),...(weapon?[equipped(weapon,'secondary-'+id)]:[])]}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2','Runes of Fortification',5,22,48,6,4,'Buckler'),extraPcs:[pc('pc3','u3','Dunamis Silkchain',8,21,44,7,2)],stressMarked:2,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:['pc2','pc3'].map(id=>({first:'npc',second:id,band:'Melee'}))});
 const root=f.f,old=root.repository.getCharacter,item=equipped('Arc Wand','canonical-bouncing');
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Presence:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-bouncing-d4-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:['pc2','pc3'].map(id=>({first:'pc',second:id,band:'Melee'}))},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const peerContact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-bouncing-d4-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const first=f.contact.targetRef,additional=['pc2','pc3'].map(id=>peerContact(id).targetRef);
 const source=await f.authoredSource('pc','I mark two Stress to strike the guard and both figures with my Arc Wand using Bouncing.');
 const origin=f.options.sourceAuthority.eventForReference(source.id),message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 const snapshot=()=>({pc:['pc','pc2','pc3'].map(a=>f.rules.readPcLife('c',a)),npc:f.rules.inspectEncounterNpc('c','s','npc',f.options),fear:f.rules.fear.readPool('c'),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)});
 const initial=snapshot(),sent=root.sent.length,draws=[],packets=[],faces=[[4,4],[12,8],[12,5],[8,8]];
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
 assert.ok(notices.every(Boolean));assert.equal(delivered[0].channelId,'private');assert.equal(delivered.length,3);assert.match(notices[1].components[0].components[1].label,/d4 to Evasion/);
 const refs=parent.capture.reviews.map(v=>'peer-pre-attack:'+v.scopeHash);
 assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);
 const event=(id,user,notice,token)=>({id,client:root.client,guildId:'c',channelId:notice.channelId,user:{id:user,bot:false},message:notice,customId:token,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 const choose=(i,id,user)=>event(id,user,notices[i],notices[i].components[0].components.find(b=>b.custom_id.endsWith(':prearmor')).custom_id);
 const a=choose(0,'bouncing-defender-a','u2'),b=choose(1,'bouncing-defender-b','u3');
 root.client.emit('interactionCreate',b);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);
 f.restart();
 const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
 try{
  const drawKey='peer-pre-attack-draw:'+hash(['c',source.id]),raw=()=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',drawKey);return row?JSON.parse(row.data):null;};
  db.exec("CREATE TRIGGER nc2_bouncing_plan_fault BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'owner-action-plan:%' BEGIN SELECT RAISE(ABORT,'NC2 Bouncing plan fault'); END");
  try{root.client.emit('interactionCreate',a);await root.root.drain();}finally{db.exec('DROP TRIGGER nc2_bouncing_plan_fault');}
  const claim=raw();assert.ok(claim,JSON.stringify({errors:root.errors,replies:root.replies}));assert.equal(claim.status,'claimed');assert.equal(claim.recordedFace.face,4);assert.equal(claim.scopeHash,parent.capture.reviews[1].scopeHash);assert.equal(claim.preparationHash,hash({receiptRef:dep.receiptRef,receiptHash:dep.receiptHash,offerHash:hash(parent),deliveryHash:claimDeliveryHash()}));
  function claimDeliveryHash(){return readDeliveredNarrative(f.turns,'c',source.id).receiptHash;}
  assert.deepEqual(draws,faces.slice(0,1));assert.deepEqual(snapshot(),initial);assert.equal(f.rules.readAggregatePeerPreAttackPayment(parent.request),null);assert.equal(root.sent.length,sent+3);assert.match(root.replies.at(-1).content,/defense-reconcile request:/);
  const cmd=(id)=>({id,client:root.client,guildId:'c',channelId:'private-pc2',user:{id:'u2',bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'defense-reconcile',getString:()=>refs[0]},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
  f.restart();root.errors.length=0;
  const other=await root.guild.channels.fetch('private-pc3'),perms=other.permissionsFor;
  other.permissionsFor=()=>({has:()=>false});
  try{root.client.emit('interactionCreate',cmd('bouncing-recovery-denied'));await root.root.drain();assert.deepEqual(snapshot(),initial);assert.deepEqual(raw(),claim);assert.deepEqual(draws,faces.slice(0,1));assert.equal(root.sent.length,sent+3);}finally{other.permissionsFor=perms;}
  root.errors.length=0;root.client.emit('interactionCreate',cmd('bouncing-recovery-original'));await root.root.drain();assert.deepEqual(root.errors,[]);
  const receipt=f.rules.readAggregatePeerPreAttackPayment(parent.request),plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(receipt);assert.ok(plan);const q=plan.prospectiveRequest.id;
  assert.equal(plan.aggregateDefensePaymentHash,hash(receipt));assert.equal(receipt.preparation.offerHash,hash(parent));assert.equal(receipt.preparation.receiptHash,dep.receiptHash);assert.equal(deliveredPeerPreparation(f.rules,f.turns,'c',plan),true);
  assert.equal(raw().status,'recorded');assert.deepEqual(raw().recordedFace,claim.recordedFace);assert.equal(receipt.entries[1].drawHash,hash(raw()));assert.equal(receipt.entries[1].drawRef,drawKey);
  assert.deepEqual(plan.hostileCohort.targets.map(v=>v.difficulty),[15,13,16]);assert.equal(plan.prospectiveRequest.difficulty,13);assert.match(plan.input.stakes,/Rolling marks 2 Stress \(Bouncing\)/);
  assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.equal(deliveredFeaturePreparation(f.rules,f.turns,'c',q),true);
  const paid=snapshot();assert.deepEqual(paid.pc[0],initial.pc[0]);assert.deepEqual(paid.pc.slice(1),receipt.entries.map(v=>v.after));assert.deepEqual(paid.npc,initial.npc);assert.deepEqual(draws,faces.slice(0,1));
  const notice=root.sent.findLast(m=>m.channelId==='private'&&m.components?.flatMap(r=>r.components).some(b=>b.custom_id==='vk2roll:'+q));assert.ok(notice);notice.createdTimestamp=10000;
  const roll=event('bouncing-original-roll','u',notice,'vk2roll:'+q);
  f.restart();root.client.emit('interactionCreate',roll);await root.root.drain();assert.deepEqual(root.errors,[]);
  const attack=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),children=f.rules.readPeerHits('c',q);
  assert.ok(attack);assert.equal(settlement.playerGainsSuppressed,true);assert.deepEqual(attack.targets.map(v=>[v.npcId,v.hit]),[['npc',true],['pc2',true],['pc3',false]]);assert.deepEqual(children.map(v=>v.npcId),['pc2']);assert.equal(attack.damage.total,14);assert.deepEqual(draws,faces);assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,4);
  assert.ok(f.rules.inspectEncounterNpc('c','s','npc',f.options).hp.current<initial.npc.hp.current);assert.deepEqual(f.rules.readPcLife('c','pc3'),paid.pc[2]);assert.deepEqual(f.rules.readPcLife('c','pc2'),paid.pc[1]);
  const damageNotice=root.sent.findLast(m=>m.channelId==='private-pc2'&&m.components?.flatMap(r=>r.components).some(b=>b.custom_id.endsWith(':noarmor')));assert.ok(damageNotice);
  const mitigation=event('bouncing-hit-mitigation','u2',damageNotice,damageNotice.components.flatMap(r=>r.components).find(b=>b.custom_id.endsWith(':noarmor')).custom_id);
  root.client.emit('interactionCreate',mitigation);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.readIncomingDamage('c',children[0].id).outcome.hpMarks,1);assert.deepEqual(f.rules.readPcLife('c','pc3'),paid.pc[2]);assert.deepEqual(draws,faces);
  const terminal={snapshot:snapshot(),attack,settlement,completion:f.rules.readPeerHitCompletion('c',q),draws:draws.slice(),sent:root.sent.length,calls:packets.length};
  f.restart();for(const e of [a,b,roll,mitigation])root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.deepEqual({snapshot:snapshot(),attack:f.rules.readPcAttack('c',q),settlement:f.rules.readActionRollSettlement('c',q),completion:f.rules.readPeerHitCompletion('c',q),draws,sent:root.sent.length,calls:packets.length},terminal);
  console.log('NC2_CONVERSATIONAL_BOUNCING_D4',JSON.stringify({difficulty:plan.prospectiveRequest.difficulty,targets:plan.hostileCohort.targets.map(v=>v.difficulty),hits:attack.targets.filter(v=>v.hit).map(v=>v.npcId),draws:draws.length,face:claim.recordedFace.face,status:f.rules.read('c',q).status}));
 }finally{db.close();}
});