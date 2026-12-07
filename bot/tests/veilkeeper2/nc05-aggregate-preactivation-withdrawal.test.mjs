import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeFeatureUseFixture} from './helpers/nc02-mixed-terminal-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {deliveredPeerPreparation,deliveredFeaturePreparation} from '../../src/v2/native-feature-preparation-authority.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const equipped=(name,id)=>({...inventoryExchangeCatalog(name),id,equipped:true});
test('NC5 aggregate paid preparation withdrawal prevents later activation',async t=>{
 const pc=(id,user,armor,weapon,max,marked)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id+' figure',data:{level:id==='pc2'?5:8,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:marked,max},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:id==='pc2'?{major:22,severe:48}:{major:21,severe:44},inventory:[equipped(armor,'armor-'+id),equipped(weapon,'secondary-'+id)]}});
 const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc:pc('pc2','u2','Runes of Fortification','Buckler',6,4),extraPcs:[pc('pc3','u3','Godbound Laminar','Eldritch Vambrace',6,2)],stressMarked:3,hope:3,level:8,initialRange:'Melee',pairwiseRanges:[{first:'pc',second:'pc3',band:'Melee'}]});
 const root=f.f,old=root.repository.getCharacter,item=equipped('Katana','canonical-katana');
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Agility:2},proficiency:1};return c;};
 const first=f.contact,second=f.observeTarget('pc3'),source=await f.authoredSource('pc','I mark one Stress to strike both figures with my Katana using Quick.');
 const origin=f.options.sourceAuthority.eventForReference(source.id),message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 const snapshot=()=>({pc:['pc','pc2','pc3'].map(a=>f.rules.readPcLife('c',a)),fear:f.rules.fear.readPool('c'),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)});
 const initial=snapshot(),sent=root.sent.length,draws=[],packets=[],faces=[[12,9],[12,5],[10,8]];
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next,'unexpected entropy');assert.equal(next[0],sides);draws.push(next);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   if(c.utterance!==source.text)return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Katana'&&(v.parameters.additional_target===second.targetRef&&v.parameters.target_ref===first.targetRef||v.parameters.secondary==='single'&&v.parameters.targets.some(t=>t.target_ref===first.targetRef&&t.additional_targets?.includes(second.targetRef))));
   if(!option)console.log('NC2_DISCOVERY_OPTIONS',JSON.stringify(c.options));assert.ok(option,'Missing exact aggregate Quick choice '+JSON.stringify(c.options));
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Agility',difficulty:12,stakes:'Strike the two figures.',...(option.parameters.secondary?{target_ref:first.targetRef,additional_targets:[second.targetRef]}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_consequence')return {text:'The blade flashes at the doorway.',materialClaims:[]};
  if(c.native_intent_resolution&&c.native_intent_resolution.status!=='not_applicable'){
   assert.equal(c.native_intent_resolution.status,'unresolved');
   const p=c.native_intent_resolution.receipt;
   assert.equal(p.operation,'owner_attack_preparation_pending');assert.equal(p.activation_authorized,false);assert.equal(p.effects_committed,false);assert.deepEqual(p.disclosure.recipient_ids,['u']);
   assert.doesNotMatch(JSON.stringify(p),/Buckler|Vambrace|armorSlots|ownerUserId|reviewHash|pc2|pc3|u2|u3/);
   assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);
  }
  return {text:'Both figures have room to react before the blade falls.',materialClaims:[]};
 }};
 f.restart();root.client.emit('messageCreate',message);await root.root.drain();
 const parentKey='peer-pre-attack:'+hash(['c',source.id]),parent=root.root.knowledgeStore.proposal('c',parentKey),turn=f.turns.inspectNative('c',source.id);
 assert.ok(parent,JSON.stringify({errors:root.errors,turn,purposes:packets.map(p=>p.purpose)}));
 assert.deepEqual(root.errors,[]);assert.equal(parent.kind,'native_peer_preattack_cohort_offer');assert.equal(parent.planInputHash,hash(parent.planInput));assert.equal(turn.status,'published');assert.equal(turn.data.authorization.kind,'narrative');
 const dep=turn.data.draft.receiptDependencies.find(d=>d.receiptRef.startsWith('pc-no-roll:peer-preattack:'));assert.ok(dep);
 const delivered=root.sent.slice(sent),notices=['pc2','pc3'].map(id=>delivered.find(m=>m.channelId==='private-'+id&&m.components?.flatMap(r=>r.components).some(b=>b.custom_id.endsWith(':prearmor'))));
 assert.ok(notices.every(Boolean));assert.equal(delivered[0].channelId,'private');assert.equal(delivered[0].id,turn.data.published.messageIds[0]);assert.equal(delivered.length,3);
 const refs=parent.capture.reviews.map(v=>'peer-pre-attack:'+v.scopeHash);
 assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);
 const event=(id,user,notice,token)=>({id,client:root.client,guildId:'c',channelId:notice.channelId,user:{id:user,bot:false},message:notice,customId:token,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 const choose=(i,id,user)=>event(id,user,notices[i],notices[i].components[0].components.find(b=>b.custom_id.endsWith(':prearmor')).custom_id);
 const a=choose(0,'aggregate-defender-a','u2'),b=choose(1,'aggregate-defender-b','u3');
 root.client.emit('interactionCreate',choose(0,'aggregate-wrong-owner','u3'));await root.root.drain();assert.deepEqual(snapshot(),initial);root.errors.length=0;
 root.client.emit('interactionCreate',b);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snapshot(),initial);assert.deepEqual(draws,[]);assert.equal(f.rules.readAggregatePeerPreAttackPayment(parent.request),null);
 f.restart();
 // A real post-payment readback failure must leave the original plan and
 // both choices durable without activating a request or publishing a notice.
 const fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async opts=>{if(opts.message===message.id&&f.rules.readAggregatePeerPreAttackPayment(parent.request))throw Error('Injected aggregate paid original source outage');return fetch(opts);};
 try{root.client.emit('interactionCreate',a);await root.root.drain();}finally{root.channel.messages.fetch=fetch;}
 const receipt=f.rules.readAggregatePeerPreAttackPayment(parent.request),plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);
 assert.ok(receipt,JSON.stringify({errors:root.errors,replies:root.replies}));assert.ok(plan);const q=plan.prospectiveRequest.id;
 assert.equal(plan.aggregateDefensePaymentHash,hash(receipt));assert.equal(receipt.preparation.offerHash,hash(parent));assert.equal(receipt.preparation.receiptHash,dep.receiptHash);assert.equal(deliveredPeerPreparation(f.rules,f.turns,'c',plan),true);
 assert.deepEqual(plan.hostileCohort.targets.map(v=>v.difficulty),[13,18]);assert.equal(plan.prospectiveRequest.difficulty,13);
 assert.equal(f.rules.rolls.readRequest('c',q),null);assert.equal(f.rules.readNativeOwnerActionRollBinding('c',q),null);assert.equal(f.rules.rolls.readNoticePublication('c',q),null);
 const paid=snapshot(),count=root.sent.length,calls=packets.length;
 assert.deepEqual(paid.pc[0],initial.pc[0]);assert.deepEqual(paid.pc.slice(1),receipt.entries.map(v=>v.after));assert.deepEqual(draws,[]);
 assert.match(root.replies.at(-1).content,/defense-reconcile request:/);
 const cmd=(id,user='u2',channel='private-pc2',ref=refs[0])=>({id,client:root.client,guildId:'c',channelId:channel,user:{id:user,bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'defense-reconcile',getString:()=>ref},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 const withdraw=(id,user='u',channel='private')=>({...cmd(id,user,channel,message.id),options:{getSubcommand:()=> 'withdraw',getString:()=>message.id}});
 const cancelled=()=>f.rules.readNativeOwnerPreparationWithdrawal('c',source.id);
 const held=()=>{assert.deepEqual(snapshot(),paid);assert.equal(f.rules.rolls.readRequest('c',q),null);assert.equal(f.rules.readNativeOwnerActionRollBinding('c',q),null);assert.equal(f.rules.rolls.readNoticePublication('c',q),null);assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);assert.deepEqual(draws,[]);assert.equal(root.sent.length,count);assert.equal(packets.length,calls);};
 f.restart();root.errors.length=0;root.client.emit('interactionCreate',withdraw('aggregate-foreign-withdraw','u2','private-pc2'));await root.root.drain();assert.equal(cancelled(),null);held();
 root.errors.length=0;const w=withdraw('aggregate-owner-withdraw');root.client.emit('interactionCreate',w);await root.root.drain();assert.deepEqual(root.errors,[]);const saved=cancelled();assert.ok(saved);assert.equal(saved.planHash,hash(plan));assert.equal(saved.paymentHash,hash(receipt));assert.equal(saved.owner.ownerUserId,'u');assert.equal(saved.effectsCommitted,false);assert.match(root.replies.at(-1).content,/withdrawn/i);held();
 f.restart();root.errors.length=0;root.client.emit('interactionCreate',cmd('aggregate-withdrawn-recover'));await root.root.drain();assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/original attack is withdrawn/i);held();
 root.client.emit('interactionCreate',cmd('aggregate-withdrawn-recover-other','u3','private-pc3',refs[1]));await root.root.drain();assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/original attack is withdrawn/i);held();
 const n=root.replies.length;f.restart();for(const e of [a,b,w])root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.replies.length,n);assert.deepEqual(cancelled(),saved);held();
 root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(cancelled(),saved);held();
 console.log('NC5_AGGREGATE_WITHDRAWAL',JSON.stringify({difficulty:plan.prospectiveRequest.difficulty,armor:paid.pc.slice(1).map(v=>v.defenses.armorSlots.current),withdrawalHash:hash(saved),draws:draws.length,status:'withdrawn_before_activation'}));
});
