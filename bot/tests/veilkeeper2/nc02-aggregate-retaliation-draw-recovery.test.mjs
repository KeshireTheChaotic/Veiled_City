import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-typed-defense-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
for(const entry of [
 {name:'recover recorded Accursed die after child settlement failure',hp:0}
])test('NC2 '+entry.name,async t=>{
 Object.assign(entry,{weapon:'Arc Wand',trait:'Presence',cost:2,order:['pc2','npc','pc3'],defend:['pc2','pc3'],faces:[[12,6],[12,12],[8,8],[4,4]],fear:true});
 const pc=(id,user,accursed)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id+' figure',data:{level:8,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:6},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:accursed?{major:22,severe:46}:{major:21,severe:44},inventory:[{...inventoryExchangeCatalog(accursed?'Circle-Forged Dreadplate':'Legendary Leather Armor'),id:'armor-'+id,category:'armor',tier:4,equipped:true}]}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2',true),extraPcs:[pc('pc3','u3',entry.secondAccursed)],stressMarked:4,hpMarked:entry.hp,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:['pc2','pc3'].map(id=>({first:'npc',second:id,band:'Melee'}))});
 const root=f.f,old=root.repository.getCharacter,item={...inventoryExchangeCatalog(entry.weapon),id:'canonical-bouncing',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{[entry.trait]:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-variable-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:['pc2','pc3'].map(id=>({first:'pc',second:id,band:'Melee'}))},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const peerContact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-variable-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const contacts={npc:f.contact,pc2:peerContact('pc2'),pc3:peerContact('pc3')},first=contacts[entry.order[0]].targetRef,additional=entry.order.slice(1).map(id=>contacts[id].targetRef);
 const source=await f.authoredSource('pc','I mark '+entry.cost+' Stress to strike the guard and both figures with my '+entry.weapon+' using Bouncing.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const before=Object.fromEntries(['pc','pc2','pc3'].map(id=>[id,f.rules.readPcLife('c',id)])),fear=f.rules.fear.readPool('c'),npcBefore=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 const matches=p=>Array.isArray(p.targets)?p.secondary==='subset'&&p.targets.some(t=>t.target_ref===first&&additional.every(ref=>t.additional_targets?.includes(ref))):p.target_ref===first&&additional.every(ref=>p.additional_targets?.includes(ref));
 if(entry.reject){
  const request={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'attack.npc',parameters:{target_ref:first,additional_targets:additional,weapon:entry.weapon}}},decision={decision:'roll',trait:entry.trait,difficulty:12,stakes:'Strike the declared targets.',declaration:source.text};
  const sent=root.sent.length;
  assert.throws(()=>authority.prepareRolled(source,request,structuredClone(decision)),entry.reject);
  assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
  for(const id of ['pc','pc2','pc3'])assert.deepEqual(f.rules.readPcLife('c',id),before[id]);
  assert.deepEqual(f.rules.inspectEncounterNpc('c','s','npc',f.options),npcBefore);assert.deepEqual(f.rules.fear.readPool('c'),fear);assert.equal(root.sent.length,sent);
  console.log('NC2_RETALIATION_HELD',entry.name);return;
 }
 assert.ok(authority.context(source).operations.some(v=>v.action.kind==='attack.npc'&&v.action.parameters.weapon===entry.weapon&&matches(v.action.parameters)), 'Qualified Bouncing subset missing');
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const draws=[],packets=[];
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=entry.faces[draws.length];assert.ok(next,'unexpected entropy '+sides);assert.equal(sides,next[0]);draws.push([sides,next[1]]);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===entry.weapon&&matches(v.parameters));
   assert.ok(option,JSON.stringify(c.options));return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:entry.trait,difficulty:12,stakes:'Strike the three declared targets.',additional_targets:additional,...(option.parameters.secondary?{target_ref:first}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move'){assert.ok(entry.fear);return {text:'{"move":"mark_stress"}'};}
  if(c.purpose==='post_roll_consequence'){assert.ok(!JSON.stringify(c).includes('peerChildRefs'));assert.ok(!JSON.stringify(c).includes('termsHash'));return {text:'The strike flashes at the doorway.',materialClaims:[]};}
  return {text:'The figures stand near the doorway.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan,JSON.stringify({errors:root.errors,replies:root.replies,sent:root.sent}));const q=plan.prospectiveRequest.id;
 assert.deepEqual(plan.hostileCohort.targets.map(v=>v.actorId),entry.order);
 assert.deepEqual(plan.hostileCohort.peerDefenders.map(v=>[v.actorId,v.targetIndex]),entry.order.flatMap((id,i)=>id==='npc'?[]:[[id,i]]));assert.ok(plan.hostileCohort.peerDefenders.every(d=>!d.terms));
 assert.match(plan.input.stakes,/no player resource gains/);assert.match(plan.input.stakes,new RegExp('Rolling marks '+entry.cost+' Stress'));
 const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const roll={id:'nc2-variable-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',roll);await root.root.drain();assert.deepEqual(root.errors,[]);
 const attack=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),children=f.rules.readPeerHits('c',q);
 assert.equal(settlement.playerGainsSuppressed,true);assert.equal(settlement.effects.hopeGain,0);assert.equal(settlement.effects.stressCleared,0);assert.equal(settlement.effects.fearGain,Number(!!entry.fear));
 assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,4+entry.cost);
 assert.deepEqual(attack.targets.map(v=>[v.npcId,v.hit]),entry.order.map(id=>[id,true]));assert.deepEqual(children.map(h=>h.npcId),entry.order.filter(id=>id!=='npc'));
 assert.ok(attack.targets.find(v=>v.npcId==='npc').marks>0);assert.ok(f.rules.inspectEncounterNpc('c','s','npc',f.options).hp.current<npcBefore.hp.current);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readPeerHitCompletion('c',q),null);
 assert.deepEqual(draws,entry.faces.slice(0,3));for(const id of ['pc2','pc3'])assert.deepEqual(f.rules.readPcLife('c',id),before[id]);


 const accursed=children.find(h=>h.npcId==='pc2'),ordinary=children.find(h=>h.npcId==='pc3');
 assert.ok(accursed.peerTarget.hpMarkStress);assert.equal(ordinary.peerTarget.hpMarkStress,undefined);assert.equal(attack.damage.total,14);
 const controls=[],user=id=>id==='pc2'?'u2':'u3';
 const event=(id,as=id)=>{const m=root.sent.findLast(m=>m.channelId==='private-'+id&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':noarmor'))));assert.ok(m);assert.doesNotMatch(m.content,/Hope die|Fear die|PRIVATE_NPC_CANARY|termsHash/);const button=m.components.flatMap(r=>r.components).find(b=>b.custom_id?.endsWith(':noarmor'));return {...roll,id:'retaliation-defense-'+id+'-'+as,channelId:'private-'+id,user:{id:user(as),bot:false},message:m,customId:button.custom_id,createdTimestamp:26000};};
 const attackerBefore=f.rules.readPcLife('c','pc');assert.equal(attackerBefore.life.stress.current,6);assert.equal(attackerBefore.defenses.hp.current,0);
 root.client.emit('interactionCreate',event('pc2','pc3'));await root.root.drain();assert.equal(f.rules.readIncomingDamage('c',accursed.id),null);assert.equal(draws.length,3);root.errors.length=0;
 const firstEvent=event('pc2');controls.push(firstEvent);
 const claimId='incoming-armor-draw:'+createHash('sha256').update(JSON.stringify(accursed.id)).digest('hex');
 const dbFault=new DatabaseSync(join(root.directory,'actions.sqlite'));
 const readClaim=()=>JSON.parse(dbFault.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',claimId).data);
 const stateBefore=()=>({attacker:f.rules.readPcLife('c','pc'),defender:f.rules.readPcLife('c','pc2'),sibling:f.rules.readPcLife('c','pc3'),parent:f.rules.read('c',q),fear:f.rules.fear.readPool('c'),damage:f.rules.readIncomingDamage('c',accursed.id),completion:f.rules.readPeerHitCompletion('c',q),gm:f.rules.readGmRollConsequence('c',q)});
 const initial=stateBefore(),transportCount=root.sent.length,providerCount=packets.length;
 try{
  dbFault.exec("CREATE TRIGGER nc2_peer_damage_fault BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='incoming_damage' BEGIN SELECT RAISE(ABORT,'NC2 peer incoming damage fault'); END");
  try{root.client.emit('interactionCreate',firstEvent);await root.root.drain();}finally{dbFault.exec('DROP TRIGGER nc2_peer_damage_fault');}
  assert.ok(root.errors.length>0,'Expected injected settlement failure');assert.deepEqual(stateBefore(),initial);assert.deepEqual(draws,entry.faces);
  assert.equal(root.sent.length,transportCount);assert.equal(packets.length,providerCount);
  const saved=readClaim();assert.equal(saved.status,'claimed');assert.equal(saved.recordedFace.face,4);assert.equal(saved.recordedFace.sides,4);assert.equal(saved.face,undefined);
  const write=v=>dbFault.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(v),'c',claimId);
  const {recordedFace,...incomplete}=saved;
  for(const changed of [incomplete,{...saved,recordedFace:{...recordedFace,face:5}}]){
   write(changed);
   try{root.errors.length=0;f.restart();root.client.emit('interactionCreate',firstEvent);await root.root.drain();assert.ok(root.errors.length>0);assert.deepEqual(stateBefore(),initial);assert.deepEqual(draws,entry.faces);assert.deepEqual(readClaim(),changed);}finally{write(saved);}
  }
  // A different observed control is not the original owner's saved choice.
  root.errors.length=0;f.restart();root.client.emit('interactionCreate',{...firstEvent,id:'nc2-retaliation-different-choice'});await root.root.drain();
  assert.ok(root.errors.length>0);assert.deepEqual(stateBefore(),initial);assert.deepEqual(draws,entry.faces);assert.deepEqual(readClaim(),saved);
  // Live private route loss also cannot consume the saved die.
  root.errors.length=0;f.restart();const ch=await root.guild.channels.fetch('private-pc2'),permissions=ch.permissionsFor;ch.permissionsFor=()=>({has:()=>false});
  try{root.client.emit('interactionCreate',firstEvent);await root.root.drain();assert.deepEqual(stateBefore(),initial);assert.deepEqual(draws,entry.faces);assert.deepEqual(readClaim(),saved);}finally{ch.permissionsFor=permissions;}
  root.errors.length=0;f.restart();root.client.emit('interactionCreate',firstEvent);await root.root.drain();assert.deepEqual(root.errors,[],JSON.stringify(root.replies));
  const committed=readClaim();assert.equal(committed.status,'recorded');assert.deepEqual(committed.recordedFace,recordedFace);assert.equal(committed.face,4);
  const receipt=f.rules.readIncomingDamage('c',accursed.id);assert.ok(receipt);assert.equal(receipt.armorDrawHash,createHash('sha256').update(JSON.stringify(recordedFace)).digest('hex'));
  assert.equal(root.sent.length,transportCount);assert.equal(packets.length,providerCount);assert.deepEqual(draws,entry.faces);
  const forged={...committed,recordedFace:{...recordedFace,face:3}};
  write(forged);try{assert.throws(()=>f.rules.readIncomingDamage('c',accursed.id),/Exact committed incoming Armor face ancestry required|Exact recorded incoming Armor face required/);}finally{write(committed);}
 }finally{dbFault.close();}
 const firstReceipt=f.rules.readIncomingDamage('c',accursed.id);assert.ok(firstReceipt);assert.equal(firstReceipt.outcome.hpMarks,1);const retaliation=firstReceipt.outcome.retaliationRoll;assert.equal(retaliation.face,4);assert.equal(retaliation.sides,4);assert.equal(retaliation.hpMarks,1);assert.equal(retaliation.stressMarked,0);assert.equal(retaliation.hpMarked,1);assert.equal(retaliation.deathRef,undefined);assert.deepEqual(retaliation.before,attackerBefore);assert.deepEqual(retaliation.after,f.rules.readPcLife('c','pc'));assert.equal(retaliation.after.defenses.hp.current,1);
 assert.equal(firstReceipt.attack.retaliation.requestRef,q);assert.equal(f.rules.readPeerHitCompletion('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.deepEqual(f.rules.readPcLife('c','pc3'),before.pc3);assert.deepEqual(draws,entry.faces);
 assert.doesNotMatch(JSON.stringify(root.replies),/Attacker Stress marked|Attacker HP from/);
 f.restart();root.client.emit('interactionCreate',firstEvent);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(f.rules.readIncomingDamage('c',accursed.id),firstReceipt);assert.deepEqual(f.rules.readPcLife('c','pc'),retaliation.after);assert.deepEqual(draws,entry.faces);
 const secondEvent=event('pc3');controls.push(secondEvent);root.client.emit('interactionCreate',secondEvent);await root.root.drain();assert.deepEqual(root.errors,[]);
 const secondReceipt=f.rules.readIncomingDamage('c',ordinary.id);assert.ok(secondReceipt);assert.equal(secondReceipt.outcome.hpMarks,1);assert.equal(secondReceipt.outcome.retaliationRoll,undefined);
 const completion=f.rules.readPeerHitCompletion('c',q);assert.equal(completion.deathPending,false);assert.equal(completion.children.length,2);assert.deepEqual(completion.attackerRetaliation,retaliation);assert.deepEqual(completion.attackerAfter,retaliation.after);
 assert.equal(f.rules.read('c',q).status,'resolved');assert.ok(f.rules.readGmRollConsequence('c',q));assert.equal(f.rules.readPcLife('c','pc').life.stress.current,6);assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,2);assert.equal(f.rules.readPcLife('c','pc').hope.hope,3);assert.equal(f.rules.fear.readPool('c').amount,fear.amount+1);assert.deepEqual(draws,entry.faces);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,1);assert.equal(packets.filter(p=>p.purpose==='post_roll_gm_move').length,1);
 const db=new DatabaseSync(join(root.directory,'actions.sqlite'),{readOnly:true});try{const claims=db.prepare("SELECT data FROM vk3_action_events WHERE campaign='c' AND source LIKE 'incoming-armor-draw:%'").all().map(r=>JSON.parse(r.data));assert.equal(claims.length,1);assert.equal(claims[0].status,'recorded');assert.equal(claims[0].face,4);assert.equal(claims[0].sides,4);}finally{db.close();}
 const state=()=>({attack:f.rules.readPcAttack('c',q),children:f.rules.readPeerHits('c',q),completion:f.rules.readPeerHitCompletion('c',q),damage:children.map(h=>f.rules.readIncomingDamage('c',h.id)),life:['pc','pc2','pc3'].map(id=>f.rules.readPcLife('c',id)),npc:f.rules.inspectEncounterNpc('c','s','npc',f.options),gm:f.rules.readGmRollConsequence('c',q),fear:f.rules.fear.readPool('c')});
 const saved=state(),sent=root.sent.length,calls=packets.length;f.restart();root.client.emit('interactionCreate',roll);for(const e of controls)root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),saved);assert.deepEqual(draws,entry.faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
 console.log('NC2_SINGLE_AGGREGATE_RETALIATION',JSON.stringify({children:children.length,retaliationFace:4,retaliationHp:1,gmHp:1,draws:draws.length,status:f.rules.read('c',q).status}));
});
