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
 {name:'Fear second receipt interruption',primary:'pc2',order:['pc2','pc3'],faces:[[12,6],[12,12],[10,8]],hit:['pc2','pc3'],fear:true}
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
 if(entry.fault){
  const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
  try{
   db.exec("CREATE TRIGGER fixture_abort_second_child BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_pc_attack_peer_child' AND json_extract(NEW.data,'$.targetIndex')=1 BEGIN SELECT RAISE(ABORT,'Fixture second child insertion failed'); END");
   try{root.client.emit('interactionCreate',roll);await root.root.drain();}finally{db.exec('DROP TRIGGER fixture_abort_second_child');}
   const raw=key=>{const v=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key);return v?JSON.parse(v.data):null;};
   const claim=raw('pc-attack-damage-claim:'+hash(q));assert.equal(claim.status,'claimed');assert.equal(claim.childPlan.length,2);assert.equal(raw('pc-attack:'+hash(q)),null);
   assert.equal(db.prepare("SELECT COUNT(*) AS n FROM vk3_action_events WHERE campaign='c' AND json_extract(data,'$.kind')='native_pc_attack_peer_child'").get().n,0);
   assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.deepEqual(draws,faces);
   assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,4);
   for(const id of ['pc2','pc3'])assert.deepEqual(f.rules.readPcLife('c',id),before[id]);
   assert.equal(f.rules.readPcLife('c','pc').hope.hope,3);assert.equal(f.rules.fear.readPool('c').amount,fear.amount);
   const saved={attacker:f.rules.readPcLife('c','pc'),claim,action:f.rules.read('c',q),dice:f.rules.rolls.readResultForRequest('c',q)},sent=root.sent.length,calls=packets.length;
   root.errors.length=0;f.restart();root.client.emit('interactionCreate',roll);await root.root.drain();
   assert.deepEqual({attacker:f.rules.readPcLife('c','pc'),claim:raw('pc-attack-damage-claim:'+hash(q)),action:f.rules.read('c',q),dice:f.rules.rolls.readResultForRequest('c',q)},saved);
   assert.equal(raw('pc-attack:'+hash(q)),null);assert.equal(f.rules.readPeerHits('c',q).length,0);assert.deepEqual(draws,faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
   console.log('NC2_AGGREGATE_ROLLBACK',JSON.stringify({claim:claim.status,children:0,draws:draws.length,status:saved.action.status}));return;
  }finally{db.close();}
 }
 root.client.emit('interactionCreate',roll);await root.root.drain();assert.deepEqual(root.errors,[]);
 const attack=f.rules.readPcAttack('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),settlement=f.rules.readActionRollSettlement('c',q),children=f.rules.readPeerHits('c',q);
 assert.equal(settlement.playerGainsSuppressed,true);assert.equal(settlement.effects.hopeGain,0);assert.equal(settlement.effects.stressCleared,0);assert.equal(settlement.effects.fearGain,Number(!!entry.fear));assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,4);
 assert.equal(f.rules.readPeerHit('c',q),null);assert.deepEqual(children.map(h=>h.npcId),[primary,secondary].filter(id=>entry.hit.includes(id)));
 assert.equal(Boolean(attack),entry.hit.length>0);assert.equal(draws.length,entry.hit.length?3:2);
 if(attack){assert.equal(attack.peerChildRefs.length,children.length);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readPeerHitCompletion('c',q),null);assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,0);}
 for(const id of ['pc2','pc3'])assert.deepEqual(f.rules.readPcLife('c',id),before[id]);
 const controls=[],user=id=>id==='pc2'?'u2':'u3';
 const find=(id,label)=>root.sent.findLast(m=>m.channelId==='private-'+id&&m.components?.some(r=>r.components.some(b=>b.label===label||b.custom_id?.endsWith(':'+label))));
 const event=(id,label,key,as=id)=>{const m=find(id,label);assert.ok(m,'Missing '+id+' '+label);const button=m.components.flatMap(r=>r.components).find(b=>b.label===label||b.custom_id?.endsWith(':'+label));return {...roll,id:key,channelId:'private-'+id,user:{id:user(as),bot:false},message:m,customId:button.custom_id,createdTimestamp:26000};};
 const press=async e=>{controls.push(e);root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);};
 if(children.length===2){const wrong=event(entry.order[0],'noarmor','wrong-child-owner',entry.order[1]);root.client.emit('interactionCreate',wrong);await root.root.drain();assert.equal(f.rules.readIncomingDamage('c',children.find(h=>h.npcId===entry.order[0]).id),null);assert.equal(draws.length,3);root.errors.length=0;}
 for(const [index,id] of entry.order.entries()){
  const child=children.find(h=>h.npcId===id);assert.equal(f.rules.readPeerHitByAttackRef('c',child.id).id,child.id);assert.equal(child.peerTarget.ownerUserId,user(id));
  assert.equal(f.rules.readOwnerSpotlightBusy('c',id),true);
  if(entry.parry&&id==='pc3'){await press(event(id,'dice','parry-'+id));assert.equal(f.rules.readPeerDamageDiceDefense('c',child.id).damage.total,13);assert.deepEqual(f.rules.readPcLife('c',id),before[id]);}
  const armor=find(id,'noarmor');assert.ok(armor);assert.doesNotMatch(armor.content,/Hope die|Fear die|PRIVATE_NPC_CANARY|termsHash/);
  if(index===1){
   const firstChild=children.find(h=>h.npcId===entry.order[0]),e=event(id,'noarmor','defend-'+id);
   const saved=()=>({first:f.rules.readIncomingDamage('c',firstChild.id),firstLife:f.rules.readPcLife('c',firstChild.npcId),second:f.rules.readIncomingDamage('c',child.id),secondLife:f.rules.readPcLife('c',id),attacker:f.rules.readPcLife('c','pc'),action:f.rules.read('c',q),attack:f.rules.readPcAttack('c',q),fear:f.rules.fear.readPool('c')});
   const prior=saved(),count=packets.length,entropy=draws.slice();
   assert.ok(prior.first);assert.equal(prior.second,null);assert.equal(prior.action.status,'awaiting_consequence');
   const db=new DatabaseSync(join(root.directory,'interactions.sqlite'));
   const row=()=>JSON.parse(db.prepare('SELECT data FROM vk3_native_interactions WHERE id=?').get(e.id).data);
   let committed;
   try{
    db.exec("CREATE TRIGGER fixture_abort_second_receipt BEFORE UPDATE ON vk3_native_interactions WHEN NEW.id='"+e.id+"' AND json_extract(NEW.data,'$.processing')='committed' BEGIN SELECT RAISE(ABORT,'Fixture second interaction receipt failed'); END");
    try{root.client.emit('interactionCreate',e);await root.root.drain();}finally{db.exec('DROP TRIGGER fixture_abort_second_receipt');}
    assert.ok(root.errors.length>0,'Expected injected receipt transaction error');
    committed=saved();assert.ok(committed.second);assert.equal(committed.second.ownerChoice.id,e.id);
    assert.deepEqual(committed.first,prior.first);assert.deepEqual(committed.firstLife,prior.firstLife);
    assert.deepEqual(committed.attacker,prior.attacker);assert.deepEqual(committed.attack,prior.attack);assert.deepEqual(committed.fear,prior.fear);
    assert.notDeepEqual(committed.secondLife,prior.secondLife);assert.equal(committed.action.status,'awaiting_consequence');
    assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);assert.equal(f.rules.readGmRollConsequence('c',q),null);
    assert.equal(row().processing,'held');assert.equal(row().receipt,null);assert.equal(row().ack,'deferred');
    assert.deepEqual(draws,entropy);assert.equal(packets.length,count);
    root.errors.length=0;f.restart();
    // Reconcile only the saved outcome against the same observed control.
    await press(e);
    assert.equal(row().processing,'committed');assert.equal(row().receipt.hash,hash(committed.second));
    assert.equal(row().reconciliation.kind,'native_incoming_interaction_receipt');
    assert.deepEqual(f.rules.readIncomingDamage('c',firstChild.id),committed.first);
    assert.deepEqual(f.rules.readIncomingDamage('c',child.id),committed.second);
    assert.deepEqual(f.rules.readPcLife('c',firstChild.npcId),committed.firstLife);
    assert.deepEqual(f.rules.readPcLife('c',id),committed.secondLife);
    assert.deepEqual(draws,entropy);
   }finally{db.close();}
  }else await press(event(id,entry.parry&&id==='pc3'?'armor':'noarmor','defend-'+id));
  const receipt=f.rules.readIncomingDamage('c',child.id);assert.ok(receipt);assert.equal(receipt.attack.actorId,id);
  if(entry.lethal&&id==='pc2'){
   assert.equal(receipt.outcome.deathChoiceRequired,true);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
   if(!entry.deathLast){await press(event(id,'I reviewed these risks','review-'+id));await press(event(id,'Avoid Death','death-'+id));assert.equal(f.rules.readIncomingDeathOutcome('c',child.id).status,'resolved');}
  }
  const hope=f.rules.readPcLife('c',id).hope;assert.equal(hope.hope,before[id].hope.hope);assert.equal(hope.cap,before[id].hope.cap);if(!entry.lethal||id!=='pc2'||entry.deathLast)assert.deepEqual(hope,before[id].hope);
  if(index<entry.order.length-1){assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readPeerHitCompletion('c',q),null);assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,0);assert.deepEqual(f.rules.readPcLife('c',entry.order[index+1]),before[entry.order[index+1]]);f.restart();}
 }
 if(entry.deathLast){
  const child=children.find(h=>h.npcId==='pc2');assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,true);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,0);
  f.restart();await press(event('pc2','I reviewed these risks','review-last'));await press(event('pc2','Avoid Death','death-last'));assert.equal(f.rules.readIncomingDeathOutcome('c',child.id).status,'resolved');
 }
 for(const id of ['pc2','pc3'].filter(id=>!entry.hit.includes(id))){assert.deepEqual(f.rules.readPcLife('c',id),before[id]);assert.equal(find(id,'noarmor'),undefined);}
 assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(Boolean(f.rules.readGmRollConsequence('c',q)),!!entry.fear);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,entry.fear?5:4);assert.equal(f.rules.fear.readPool('c').amount,fear.amount+Number(!!entry.fear));
 assert.equal(f.rules.readPcLife('c','pc').hope.hope,3);assert.deepEqual(draws,faces);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,1);
 assert.doesNotMatch(JSON.stringify(root.replies),/undefined HP/);
 const state=()=>({attack:f.rules.readPcAttack('c',q),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),settlement:f.rules.readActionRollSettlement('c',q),children:f.rules.readPeerHits('c',q),completion:f.rules.readPeerHitCompletion('c',q),damage:children.map(h=>f.rules.readIncomingDamage('c',h.id)),death:children.map(h=>f.rules.readIncomingDeathOutcome('c',h.id)),life:['pc','pc2','pc3'].map(id=>f.rules.readPcLife('c',id)),gm:f.rules.readGmRollConsequence('c',q),fear:f.rules.fear.readPool('c')});
 const saved=state(),sent=root.sent.length,calls=packets.length;f.restart();root.client.emit('interactionCreate',roll);for(const e of controls)root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),saved);assert.deepEqual(draws,faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
 if(entry.parry){
  // Mutate only isolated fixture journal rows, restore every original byte
  // before the next probe. Parent and child readers must fail closed.
  const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
  try{
   const first=children[0],second=children[1],get=id=>db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',id).data;
   const update=(id,data)=>db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(data,'c',id);
   const remove=id=>db.prepare('DELETE FROM vk3_action_events WHERE campaign=? AND source=?').run('c',id);
   const insert=(id,data)=>db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',id,data);
   const original=get(first.id);remove(first.id);
   try{assert.throws(()=>f.rules.readPeerHits('c',q),/aggregate child receipt count/);}finally{insert(first.id,original);}
   update(first.id,get(second.id));try{assert.throws(()=>f.rules.readPeerHitByAttackRef('c',first.id),/Exact nonretaliating aggregate defense terms required/);}finally{update(first.id,original);}
   const extra=attack.id+':peer:'+hash('forged');insert(extra,original);try{assert.throws(()=>f.rules.readPeerHitCompletion('c',q),/aggregate child receipt count/);}finally{remove(extra);}
   const damageId='incoming-damage:'+first.id,raw=get(damageId),changed=JSON.parse(raw);changed.attack.damage++;
   update(damageId,JSON.stringify(changed));try{assert.throws(()=>f.rules.readPeerHitCompletion('c',q),/aggregate incoming damage ancestry/);}finally{update(damageId,raw);}
   remove(damageId);try{assert.throws(()=>f.rules.readPeerHitCompletion('c',q),/Resolved aggregate parent lacks/);}finally{insert(damageId,raw);}
   assert.deepEqual(state(),saved);
  }finally{db.close();}
 }
 console.log('NC2_AGGREGATE_REGISTERED',JSON.stringify({name:entry.name,children:children.length,draws:draws.length,status:f.rules.read('c',q).status}));
});
