import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-mixed-terminal-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
for(const entry of [
 {name:'shared damage draw recovery',primary:'pc2',order:['pc2','pc3'],faces:[[12,12],[12,6],[10,8]],hit:['pc2','pc3'],fear:false}
])test('NC2 aggregate registered '+entry.name,async t=>{
 const pc=(id,user,evasion,hp=0)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id==='pc2'?'First figure':'Second figure',data:{level:2,proficiency:1,resources:{hp:{current:hp,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion,thresholds:{major:8,severe:16}}});
 const a=pc('pc2','u2',12,entry.lethal?5:0),b=pc('pc3','u3',17);
 if(entry.parry)b.data.inventory=[{...inventoryExchangeCatalog('Bladed Fan'),id:'canonical-parry',equipped:true}];
 const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc:a,extraPcs:[b],stressMarked:3,hope:3,initialRange:'Melee',pairwiseRanges:[{first:'pc',second:'pc3',band:'Melee'}]});
 const root=f.f,old=root.repository.getCharacter,item={...inventoryExchangeCatalog('Katana'),id:'canonical-katana',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Agility:2},proficiency:1};return c;};
 const other=f.observeTarget('pc3'),primary=entry.primary,secondary=primary==='pc2'?'pc3':'pc2',first=primary==='pc2'?f.contact:other,second=primary==='pc2'?other:f.contact;
 const source=await f.authoredSource('pc','I mark one Stress to strike both figures with my Katana.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const before=Object.fromEntries(['pc','pc2','pc3'].map(id=>[id,f.rules.readPcLife('c',id)])),fear=f.rules.fear.readPool('c');
 const rows=authority.context(source).operations.filter(v=>v.action.kind==='attack.npc'&&v.action.parameters.weapon==='Katana').flatMap(v=>{const p=v.action.parameters;return p.targets??[{target_ref:p.target_ref,additional_targets:p.additional_target?[p.additional_target]:p.additional_targets??[]}];});
 for(const [x,y] of [[first,second],[second,first]])assert.ok(rows.some(r=>r.target_ref===x.targetRef&&r.additional_targets?.includes(y.targetRef)),'Qualified two-PC pair missing');
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const draws=[],faces=entry.faces,packets=[];
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next,'unexpected entropy '+sides);assert.equal(sides,next[0]);draws.push([sides,next[1]]);return next[1];};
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
  if(c.purpose==='post_roll_gm_move'){assert.ok(entry.fear);return {text:'{"move":"mark_stress"}'};}
  if(c.purpose==='post_roll_consequence'){assert.ok(!JSON.stringify(c).includes('peerChildRefs'));assert.ok(!JSON.stringify(c).includes('termsHash'));return {text:'The blade flashes at the doorway.',materialClaims:[]};}
  return {text:'The figures stand near the doorway.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);const q=plan.prospectiveRequest.id;
 assert.deepEqual(plan.hostileCohort.targets.map(v=>v.actorId),[primary,secondary]);assert.equal(plan.hostileCohort.peerDefenders.length,2);assert.ok(plan.hostileCohort.peerDefenders.every(d=>!d.terms));assert.match(plan.input.stakes,/no player resource gains/);
 const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const roll={id:'nc2-aggregate-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
 const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
 const raw=key=>{const v=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key);return v?JSON.parse(v.data):null;};
 const claimId='pc-attack-damage-claim:'+hash(q),effectId='pc-attack:'+hash(q);
 const command=(id,as='u',channel='private')=>({id,client:root.client,guildId:'c',channelId:channel,user:{id:as,bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'reconcile',getString:()=>q},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 try{
  db.exec("CREATE TRIGGER fixture_abort_second_child BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_pc_attack_peer_child' AND json_extract(NEW.data,'$.targetIndex')=1 BEGIN SELECT RAISE(ABORT,'Fixture second child insertion failed'); END");
  try{root.client.emit('interactionCreate',roll);await root.root.drain();}finally{db.exec('DROP TRIGGER fixture_abort_second_child');}
  assert.ok(root.errors.length>0, 'Expected injected child failure');
  const claim=raw(claimId),dice=f.rules.rolls.readResultForRequest('c',q),attempt=f.rules.rolls.readDiceAttempt('c',q),cost=f.rules.readPcAttackCost('c',q);
  assert.equal(claim.status,'claimed');assert.equal(claim.childPlan.length,2);assert.deepEqual(claim.recordedDamage.faces,[{sides:10,value:8}]);assert.equal(raw(effectId),null);
  assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);assert.equal(f.rules.readPeerHits('c',q).length,0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM vk3_action_events WHERE campaign='c' AND json_extract(data,'$.kind')='native_pc_attack_peer_child'").get().n,0);
  assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.equal(cost.stressAfter.current,4);assert.equal(attempt.status,'recorded');assert.deepEqual(draws,faces);
  const paid=f.rules.readPcLife('c','pc'),assertHeld=()=>{assert.equal(raw(effectId),null);assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);assert.equal(f.rules.readPeerHits('c',q).length,0);assert.deepEqual(f.rules.readPcLife('c','pc'),paid);for(const id of ['pc2','pc3'])assert.deepEqual(f.rules.readPcLife('c',id),before[id]);assert.deepEqual(draws,faces);assert.deepEqual(f.rules.readPcAttackCost('c',q),cost);assert.deepEqual(f.rules.rolls.readResultForRequest('c',q),dice);assert.deepEqual(f.rules.rolls.readDiceAttempt('c',q),attempt);};
  root.errors.length=0;f.restart();root.client.emit('interactionCreate',command('nc2-aggregate-foreign','u2','private-pc2'));await root.root.drain();assertHeld();assert.deepEqual(raw(claimId),claim);
  // Isolated exact-row tamper: missing record or wrong face cannot become a second draw.
  const write=v=>db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(v),'c',claimId);
  const {recordedDamage,...incomplete}=claim;
  for(const [suffix,changed] of [['incomplete',incomplete],['wrong-side',{...claim,recordedDamage:{...recordedDamage,faces:[{sides:8,value:8}]}}]]){
   write(changed);try{root.errors.length=0;f.restart();root.client.emit('interactionCreate',command('nc2-aggregate-'+suffix));await root.root.drain();assert.ok(root.errors.length>0);assertHeld();assert.deepEqual(raw(claimId),changed);}finally{write(claim);}
  }
  root.errors.length=0;f.restart();root.client.emit('interactionCreate',command('nc2-aggregate-recover'));await root.root.drain();
  assert.deepEqual(root.errors,[],JSON.stringify(root.replies));
  const attack=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),children=f.rules.readPeerHits('c',q);
  assert.ok(attack&&settlement&&intrinsic);assert.equal(settlement.playerGainsSuppressed,true);assert.equal(settlement.effects.hopeGain,0);assert.equal(settlement.effects.stressCleared,0);
  assert.equal(attack.damage.total,11);assert.deepEqual(attack.damage.dice,[8]);assert.equal(attack.recordedDamageHash,hash(recordedDamage));assert.equal(raw(claimId).status,'recorded');assert.deepEqual(raw(claimId).recordedDamage,recordedDamage);
  assert.deepEqual(children.map(h=>h.npcId),['pc2','pc3']);for(const child of children)assert.deepEqual(child.damage,attack.damage);
  assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readPeerHitCompletion('c',q),null);
  assert.deepEqual(f.rules.readPcLife('c','pc'),paid);for(const id of ['pc2','pc3'])assert.deepEqual(f.rules.readPcLife('c',id),before[id]);
  const controls=[];
  for(const [i,id] of ['pc3','pc2'].entries()){
   const m=root.sent.findLast(m=>m.channelId==='private-'+id&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':noarmor'))));assert.ok(m,'Missing private damage choice '+id);
   const e={...roll,id:'nc2-aggregate-recovered-defense-'+id,channelId:'private-'+id,user:{id:id==='pc2'?'u2':'u3',bot:false},message:m,customId:m.components.flatMap(r=>r.components).find(b=>b.custom_id.endsWith(':noarmor')).custom_id,createdTimestamp:36000};controls.push(e);
   root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[],JSON.stringify(root.replies));
   assert.equal(f.rules.readPcLife('c',id).defenses.hp.current,2);assert.equal(f.rules.read('c',q).status,i?'resolved':'awaiting_consequence');
   if(!i){assert.equal(f.rules.readPeerHitCompletion('c',q),null);assert.deepEqual(f.rules.readPcLife('c','pc2'),before.pc2);f.restart();}
  }
  assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);
  assert.deepEqual(f.rules.readPcLife('c','pc'),paid);assert.deepEqual(draws,faces);assert.deepEqual(f.rules.fear.readPool('c'),fear);
  const terminal=()=>({attack:f.rules.readPcAttack('c',q),completion:f.rules.readPeerHitCompletion('c',q),life:['pc','pc2','pc3'].map(a=>f.rules.readPcLife('c',a)),action:f.rules.read('c',q),claim:raw(claimId)});
  const final=terminal(),sent=root.sent.length,calls=packets.length;f.restart();root.client.emit('interactionCreate',roll);for(const e of controls)root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(terminal(),final);assert.deepEqual(draws,faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
  console.log('NC2_AGGREGATE_DAMAGE_RECOVERY',JSON.stringify({children:children.length,damage:attack.damage.total,draws,status:f.rules.read('c',q).status,claim:raw(claimId).status}));
 }finally{db.close();}
});