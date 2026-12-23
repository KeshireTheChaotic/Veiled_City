import test from 'node:test';
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-typed-defense-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
for(const entry of [{name:'mixed aggregate damage rollback and Resilient face recovery',weapon:'Arc Wand',trait:'Presence',cost:3,order:['npc','pc2','pc4','pc3'],defend:['pc4','pc2','pc3'],faces:[[12,12],[12,6],[8,8],[6,6]]}])test('NC2 '+entry.name,async t=>{
 const pc=(id,user,name,tier,level,major,severe,slots,marked)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id+' figure',data:{level,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:marked,max:slots},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major,severe},inventory:[{...inventoryExchangeCatalog(name),id:'armor-'+id,name,category:'armor',tier,equipped:true}]}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2','Elundrian Chain Armor',2,2,11,23,4,0),extraPcs:[pc('pc3','u3','Harrowbone Armor',2,2,11,23,4,3),pc('pc4','u4','Bladefare Armor',3,5,21,44,6,0)],stressMarked:2,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:['pc2','pc3','pc4'].map(id=>({first:'npc',second:id,band:'Melee'}))});
 const root=f.f,old=root.repository.getCharacter,item={...inventoryExchangeCatalog(entry.weapon),id:'canonical-bouncing',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{[entry.trait]:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-variable-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:['pc2','pc3','pc4'].map(id=>({first:'pc',second:id,band:'Melee'}))},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const peerContact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-variable-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const contacts={npc:f.contact,pc2:peerContact('pc2'),pc3:peerContact('pc3'),pc4:peerContact('pc4')},first=contacts[entry.order[0]].targetRef,additional=entry.order.slice(1).map(id=>contacts[id].targetRef);
 const source=await f.authoredSource('pc','I mark '+entry.cost+' Stress to strike the guard and all three figures with my '+entry.weapon+' using Bouncing.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const before=Object.fromEntries(['pc','pc2','pc3','pc4'].map(id=>[id,f.rules.readPcLife('c',id)])),fear=f.rules.fear.readPool('c'),npcBefore=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 const matches=p=>Array.isArray(p.targets)?p.secondary==='subset'&&p.targets.some(t=>t.target_ref===first&&additional.every(ref=>t.additional_targets?.includes(ref))):p.target_ref===first&&additional.every(ref=>p.additional_targets?.includes(ref));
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
   assert.ok(option,JSON.stringify(c.options));return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:entry.trait,difficulty:12,stakes:'Strike the four declared targets.',additional_targets:additional,...(option.parameters.secondary?{target_ref:first}:{})})};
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
 const faultDb=new DatabaseSync(join(root.directory,'actions.sqlite'));
 try{
 const raw=key=>{const v=faultDb.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key);return v?JSON.parse(v.data):null;};
 const claimId='pc-attack-damage-claim:'+hash(q);
 const unresolved=()=>({attack:f.rules.readPcAttack('c',q),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),settlement:f.rules.readActionRollSettlement('c',q),children:f.rules.readPeerHits('c',q),npc:f.rules.inspectEncounterNpc('c','s','npc',f.options),pc:['pc2','pc3','pc4'].map(a=>f.rules.readPcLife('c',a)),fear:f.rules.fear.readPool('c')});
 faultDb.exec("CREATE TRIGGER nc2_mixed_second_child_fault BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_pc_attack_peer_child' AND json_extract(NEW.data,'$.targetIndex')=2 BEGIN SELECT RAISE(ABORT,'NC2 mixed second child fault'); END");
 try{root.client.emit('interactionCreate',roll);await root.root.drain();}finally{faultDb.exec('DROP TRIGGER nc2_mixed_second_child_fault');}
 assert.ok(root.errors.length>0,'Expected atomic child failure');
 const held=unresolved(),claim=raw(claimId),attackerPaid=f.rules.readPcLife('c','pc'),cost=f.rules.readPcAttackCost('c',q),dice=f.rules.rolls.readResultForRequest('c',q);
 assert.equal(held.attack,null);assert.equal(held.intrinsic,null);assert.equal(held.settlement,null);assert.deepEqual(held.children,[]);assert.deepEqual(held.npc,npcBefore);assert.deepEqual(held.pc,['pc2','pc3','pc4'].map(a=>before[a]));assert.deepEqual(held.fear,fear);
 assert.equal(claim.status,'claimed');assert.equal(claim.childPlan.length,3);assert.deepEqual(claim.recordedDamage.faces,[{sides:8,value:8}]);assert.deepEqual(draws,entry.faces.slice(0,3));assert.equal(cost.stressAfter.current,5);
 const sentBefore=root.sent.length,providerBefore=packets.length;
 const command=(id,user='u',channel='private')=>({id,client:root.client,guildId:'c',channelId:channel,user:{id:user,bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'reconcile',getString:()=>q},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 const checkHeld=()=>{assert.deepEqual(unresolved(),held);assert.deepEqual(f.rules.readPcLife('c','pc'),attackerPaid);assert.deepEqual(f.rules.readPcAttackCost('c',q),cost);assert.deepEqual(f.rules.rolls.readResultForRequest('c',q),dice);assert.deepEqual(draws,entry.faces.slice(0,3));assert.deepEqual(raw(claimId),claim);assert.equal(root.sent.length,sentBefore);assert.equal(packets.length,providerBefore);};
 root.errors.length=0;f.restart();root.client.emit('interactionCreate',command('nc2-mixed-damage-foreign','u2','private-pc2'));await root.root.drain();checkHeld();
 root.errors.length=0;f.restart();root.client.emit('interactionCreate',command('nc2-mixed-damage-recover'));await root.root.drain();assert.deepEqual(root.errors,[],JSON.stringify(root.replies));
 assert.deepEqual(f.rules.readPcLife('c','pc'),attackerPaid);assert.deepEqual(f.rules.readPcAttackCost('c',q),cost);assert.deepEqual(f.rules.rolls.readResultForRequest('c',q),dice);assert.deepEqual(draws,entry.faces.slice(0,3));
 assert.equal(raw(claimId).status,'recorded');assert.deepEqual(raw(claimId).recordedDamage,claim.recordedDamage);
 const attack=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),children=f.rules.readPeerHits('c',q);
 assert.equal(settlement.playerGainsSuppressed,true);assert.equal(settlement.effects.hopeGain,0);assert.equal(settlement.effects.stressCleared,0);assert.equal(settlement.effects.fearGain,Number(!!entry.fear));
 assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,2+entry.cost);
 assert.deepEqual(attack.targets.map(v=>[v.npcId,v.hit]),entry.order.map(id=>[id,true]));assert.deepEqual(children.map(h=>h.npcId),entry.order.filter(id=>id!=='npc'));
 assert.ok(attack.targets.find(v=>v.npcId==='npc').marks>0);assert.ok(f.rules.inspectEncounterNpc('c','s','npc',f.options).hp.current<npcBefore.hp.current);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readPeerHitCompletion('c',q),null);
 assert.deepEqual(draws,entry.faces.slice(0,3));for(const id of ['pc2','pc3','pc4'])assert.deepEqual(f.rules.readPcLife('c',id),before[id]);

 assert.equal(attack.damageType,'magic');assert.equal(attack.damage.total,14);assert.equal(attack.recordedDamageHash,hash(claim.recordedDamage));const npcOutcome=attack.targets.find(v=>v.npcId==='npc');assert.equal(npcOutcome.hpBefore.current-npcOutcome.hpAfter.current,npcOutcome.marks);assert.deepEqual(f.rules.inspectEncounterNpc('c','s','npc',f.options).hp,npcOutcome.hpAfter);
 const ward=children.find(h=>h.npcId==='pc2'),resilient=children.find(h=>h.npcId==='pc3'),physical=children.find(h=>h.npcId==='pc4');
 assert.equal(ward.peerTarget.defenses.flatReduction,4);assert.match(ward.peerTarget.defenses.sourceRef,/^armor:warded:/);
 assert.match(resilient.peerTarget.defenses.sourceRef,/^armor:last-slot:/);assert.equal(resilient.peerTarget.defenses.armorAllowed,true);
 assert.match(physical.peerTarget.defenses.sourceRef,/^armor:typed:/);assert.equal(physical.peerTarget.defenses.armorAllowed,false);
 const controls=[],user=id=>'u'+id.slice(2);
 const prompt=id=>root.sent.findLast(m=>m.channelId==='private-'+id&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':noarmor'))));
 const buttonFor=(id,choice)=>prompt(id)?.components.flatMap(r=>r.components).find(b=>b.custom_id?.endsWith(':'+choice));
 for(const id of ['pc2','pc3','pc4']){assert.ok(prompt(id));assert.doesNotMatch(prompt(id).content,/Hope die|Fear die|PRIVATE_NPC_CANARY|termsHash/);}
 assert.match(prompt('pc2').content,/reduces incoming magic damage by 4/);assert.match(prompt('pc3').content,/last Armor Slot, roll a d6/);assert.match(prompt('pc4').content,/cannot reduce this damage type/);
 assert.equal(buttonFor('pc4','armor'),undefined);assert.ok(buttonFor('pc2','armor'));assert.ok(buttonFor('pc3','armor'));
 const event=(id,choice,as=id)=>({...roll,id:'typed-defense-'+id+'-'+as,channelId:'private-'+id,user:{id:user(as),bot:false},message:prompt(id),customId:buttonFor(id,choice).custom_id,createdTimestamp:26000});
 root.client.emit('interactionCreate',event('pc3','armor','pc2'));await root.root.drain();assert.equal(f.rules.readIncomingDamage('c',resilient.id),null);assert.equal(draws.length,3);root.errors.length=0;
 const savedReceipts=[];
 for(const [i,id] of entry.defend.entries()){
  const child=children.find(h=>h.npcId===id),e=event(id,id==='pc3'?'armor':'noarmor');controls.push(e);
  if(id==='pc3'){
   const armorKey='incoming-armor-draw:'+hash(child.id),frame=()=>({life:['pc','pc2','pc3','pc4'].map(a=>f.rules.readPcLife('c',a)),npc:f.rules.inspectEncounterNpc('c','s','npc',f.options),parent:f.rules.read('c',q),completion:f.rules.readPeerHitCompletion('c',q),damage:f.rules.readIncomingDamage('c',child.id),prior:savedReceipts.map(([ref])=>f.rules.readIncomingDamage('c',ref)),attack:f.rules.readPcAttack('c',q),fear:f.rules.fear.readPool('c')});
   const prior=frame();
   faultDb.exec("CREATE TRIGGER nc2_last_slot_fault BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='incoming_damage' BEGIN SELECT RAISE(ABORT,'NC2 last slot settlement fault'); END");
   try{root.client.emit('interactionCreate',e);await root.root.drain();}finally{faultDb.exec('DROP TRIGGER nc2_last_slot_fault');}
   assert.ok(root.errors.length>0);assert.deepEqual(frame(),prior);assert.deepEqual(draws,entry.faces);
   const saved=raw(armorKey);assert.equal(saved.status,'claimed');assert.equal(saved.recordedFace.face,6);assert.equal(saved.recordedFace.sides,6);
   root.errors.length=0;f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[],JSON.stringify(root.replies));
   assert.equal(raw(armorKey).status,'recorded');assert.deepEqual(raw(armorKey).recordedFace,saved.recordedFace);assert.equal(f.rules.readIncomingDamage('c',child.id).armorDrawHash,hash(saved.recordedFace));assert.deepEqual(draws,entry.faces);
  }else{root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);}
  const receipt=f.rules.readIncomingDamage('c',child.id);assert.ok(receipt);assert.equal(receipt.attack.actorId,id);assert.equal(receipt.outcome.damageAfterResistance,14);assert.equal(receipt.outcome.hpMarks,1);
  assert.equal(receipt.after.hp.current,1);assert.equal(receipt.outcome.deathChoiceRequired,false);assert.equal(f.rules.readPcLife('c',id).hope.hope,3);
  if(id==='pc2'){assert.equal(receipt.outcome.damageAfterFlatReduction,10);assert.equal(receipt.outcome.baseMarks,1);assert.equal(receipt.after.armorSlots.current,0);}
  if(id==='pc4'){assert.equal(receipt.attack.defenses.armorAllowed,false);assert.equal(receipt.outcome.baseMarks,1);assert.equal(receipt.after.armorSlots.current,0);}
  if(id==='pc3'){assert.equal(receipt.outcome.baseMarks,2);assert.deepEqual(receipt.outcome.lastSlotRoll,{sourceRef:resilient.peerTarget.defenses.sourceRef,face:6,sides:6,waived:true});assert.equal(receipt.after.armorSlots.current,3);}
  savedReceipts.push([child.id,receipt]);assert.equal(draws.length,id==='pc3'?4:3);
  for(const [ref,prior] of savedReceipts)assert.deepEqual(f.rules.readIncomingDamage('c',ref),prior);
  if(i<entry.defend.length-1){assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readPeerHitCompletion('c',q),null);assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,0);for(const pending of entry.defend.slice(i+1))assert.deepEqual(f.rules.readPcLife('c',pending),before[pending]);f.restart();}
 }
 assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);assert.equal(f.rules.readPeerHitCompletion('c',q).children.length,3);assert.equal(f.rules.readGmRollConsequence('c',q),null);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,5);assert.equal(f.rules.readPcLife('c','pc').hope.hope,3);assert.deepEqual(f.rules.fear.readPool('c'),fear);assert.deepEqual(draws,entry.faces);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,1);
 const db=new DatabaseSync(join(root.directory,'actions.sqlite'),{readOnly:true});try{const claims=db.prepare("SELECT data FROM vk3_action_events WHERE campaign='c' AND source LIKE 'incoming-armor-draw:%'").all().map(r=>JSON.parse(r.data));assert.equal(claims.length,1);assert.equal(claims[0].status,'recorded');assert.equal(claims[0].face,6);assert.equal(claims[0].sides,6);}finally{db.close();}
 const state=()=>({attack:f.rules.readPcAttack('c',q),children:f.rules.readPeerHits('c',q),completion:f.rules.readPeerHitCompletion('c',q),damage:children.map(h=>f.rules.readIncomingDamage('c',h.id)),life:['pc','pc2','pc3','pc4'].map(id=>f.rules.readPcLife('c',id)),npc:f.rules.inspectEncounterNpc('c','s','npc',f.options),gm:f.rules.readGmRollConsequence('c',q),fear:f.rules.fear.readPool('c')});
 const saved=state(),sent=root.sent.length,calls=packets.length;f.restart();root.client.emit('interactionCreate',roll);for(const e of controls)root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),saved);assert.deepEqual(draws,entry.faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
 console.log('NC2_MIXED_DOUBLE_RECOVERY',JSON.stringify({children:children.length,damage:attack.damage.total,warded:10,physicalArmorBlocked:true,lastSlotFace:6,draws:draws.length,status:f.rules.read('c',q).status}));
 }finally{faultDb.close();}
});
