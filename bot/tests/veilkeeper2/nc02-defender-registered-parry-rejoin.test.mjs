import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-mixed-terminal-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
for(const entry of [{name:'Ricochet Axes registered attendance with saved Parry',weapon:'Ricochet Axes',trait:'Agility',cost:3,order:['npc','pc3','pc2'],defend:['pc2','pc3'],faces:[[12,6],[12,12],[6,5],[6,5]],fear:true}])test('NC2 variable '+entry.name,async t=>{
 const pc=(id,user,evasion)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id==='pc2'?'First figure':'Second figure',data:{level:2,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion,thresholds:{major:8,severe:16}}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2',12),extraPcs:[{...pc('pc3','u3',17),data:{...pc('pc3','u3',17).data,inventory:[{...inventoryExchangeCatalog('Parrying Dagger'),id:'canonical-parry',equipped:true}]}}],stressMarked:2,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:[{first:'npc',second:'pc2',band:'Melee'},{first:'npc',second:'pc3',band:'Melee'}]});
 const root=f.f,old=root.repository.getCharacter,item={...inventoryExchangeCatalog(entry.weapon),id:'canonical-bouncing',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{[entry.trait]:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-variable-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'},{first:'pc',second:'pc3',band:'Melee'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const peerContact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-variable-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const contacts={npc:f.contact,pc2:peerContact('pc2'),pc3:peerContact('pc3')},first=contacts[entry.order[0]].targetRef,additional=entry.order.slice(1).map(id=>contacts[id].targetRef);
 const source=await f.authoredSource('pc','I mark '+entry.cost+' Stress to strike the guard and both figures with my '+entry.weapon+' using Bouncing.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const before=Object.fromEntries(['pc','pc2','pc3'].map(id=>[id,f.rules.readPcLife('c',id)])),fear=f.rules.fear.readPool('c'),npcBefore=f.rules.inspectEncounterNpc('c','s','npc',f.options);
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
 assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,2+entry.cost);
 assert.deepEqual(attack.targets.map(v=>[v.npcId,v.hit]),entry.order.map(id=>[id,true]));assert.deepEqual(children.map(h=>h.npcId),entry.order.filter(id=>id!=='npc'));
 assert.ok(attack.targets.find(v=>v.npcId==='npc').marks>0);assert.ok(f.rules.inspectEncounterNpc('c','s','npc',f.options).hp.current<npcBefore.hp.current);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readPeerHitCompletion('c',q),null);
 assert.deepEqual(draws,entry.faces.slice(0,3));for(const id of ['pc2','pc3'])assert.deepEqual(f.rules.readPcLife('c',id),before[id]);
 const controls=[],user=id=>id==='pc2'?'u2':'u3';
 const event=(id,as=id)=>{const m=root.sent.findLast(m=>m.channelId==='private-'+id&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':noarmor'))));assert.ok(m,'Missing defense '+id);assert.doesNotMatch(m.content,/Hope die|Fear die|PRIVATE_NPC_CANARY|termsHash/);const button=m.components.flatMap(r=>r.components).find(b=>b.custom_id?.endsWith(':noarmor'));return {...roll,id:'defense-'+id+'-'+as,channelId:'private-'+id,user:{id:user(as),bot:false},message:m,customId:button.custom_id,createdTimestamp:26000};};

 const firstId=entry.defend[0],secondId=entry.defend[1],firstChild=children.find(h=>h.npcId===firstId),secondChild=children.find(h=>h.npcId===secondId);

 const firstEvent=event(firstId);
 root.client.emit('interactionCreate',firstEvent);await root.root.drain();assert.deepEqual(root.errors,[]);
 const firstReceipt=f.rules.readIncomingDamage('c',firstChild.id);assert.ok(firstReceipt);assert.equal(firstReceipt.attack.actorId,firstId);
 assert.ok(secondChild.peerTarget.damageDiceDefense?.length);
 const parryMessage=root.sent.findLast(m=>m.channelId==='private-'+secondId&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':dice'))));assert.ok(parryMessage);
 const parryEvent={...roll,id:'fixture-original-parry',channelId:'private-'+secondId,user:{id:user(secondId),bot:false},message:parryMessage,customId:parryMessage.components.flatMap(r=>r.components).find(b=>b.custom_id.endsWith(':dice')).custom_id,createdTimestamp:26000};
 root.client.emit('interactionCreate',parryEvent);await root.root.drain();assert.deepEqual(root.errors,[]);
 const parry=f.rules.readPeerDamageDiceDefense('c',secondChild.id);assert.ok(parry);assert.equal(parry.damage.total,11);assert.deepEqual(parry.damage.damageDiceDefense.discarded,[5]);assert.deepEqual(draws,entry.faces);
 assert.deepEqual(f.rules.readPcLife('c',secondId),before[secondId]);
 const secondEvent=event(secondId);
 assert.equal(f.rules.readIncomingDamage('c',secondChild.id),null);assert.equal(f.rules.readPeerHitCompletion('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readGmRollConsequence('c',q),null);
 const readNpcReceipt=()=>{const db=new DatabaseSync(join(root.directory,'actions.sqlite'),{readOnly:true});try{const key='npc-resources:'+createHash('sha256').update(JSON.stringify('npc')).digest('hex');const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key);assert.ok(row);return JSON.parse(row.data);}finally{db.close();}};
 const state=()=>({attack:f.rules.readPcAttack('c',q),children:f.rules.readPeerHits('c',q),parry:f.rules.readPeerDamageDiceDefense('c',secondChild.id),completion:f.rules.readPeerHitCompletion('c',q),action:f.rules.read('c',q),damage:children.map(h=>f.rules.readIncomingDamage('c',h.id)),life:['pc','pc2','pc3'].map(id=>f.rules.readPcLife('c',id)),npc:readNpcReceipt(),cost:f.rules.readPcAttackCost('c',q),roll:f.rules.rolls.readResultForRequest('c',q),gm:f.rules.readGmRollConsequence('c',q),fear:f.rules.fear.readPool('c')});
 const saved=state(),sent=root.sent.length,calls=packets.length;
 assert.equal(saved.life[0].life.stress.current,2+entry.cost);assert.equal(saved.life[0].hope.hope,3);assert.equal(saved.fear.amount,fear.amount+1);
 assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence'||p.purpose==='post_roll_gm_move').length,0);

 let attendanceSequence=0;
 const attendance=async presence=>{
  const sub=presence==='absent'?'leave':'present';
  const command={id:'nc2-attendance-'+(++attendanceSequence),client:root.client,guildId:'c',channelId:'private-'+secondId,user:{id:user(secondId),bot:false},commandName:'vc-session',isChatInputCommand:()=>true,options:{getSubcommandGroup:()=> 'session',getSubcommand:()=>sub,getString:name=>name==='character'?secondId:name==='mode'?'offscreen':null},deferred:false,replied:false,async deferReply(){this.deferred=true;},async editReply(body){root.replies.push(body);this.replied=true;}};
  root.client.emit('interactionCreate',command);await root.root.drain();assert.deepEqual(root.errors,[]);
  const store=root.root.sceneStore,receipt=store.readReceipt('c','discord-attendance:'+command.id);assert.ok(receipt,JSON.stringify(root.replies.at(-1)));assert.equal(receipt.principal,user(secondId));assert.equal(receipt.status,'recorded');assert.equal(receipt.records.length,1);assert.equal(receipt.records[0].kind,'scene');
  assert.match(root.replies.at(-1).content,presence==='absent'?/absence is saved/:/attendance is saved/);
  return store.readers.readScene('c','s');
 };
 const stable=()=>{assert.deepEqual(state(),saved);assert.deepEqual(draws,entry.faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);};
 const reject=async(id)=>{root.errors.length=0;root.client.emit('interactionCreate',{...secondEvent,id});await root.root.drain();assert.match(JSON.stringify(root.errors),id==="fixture-absent-defense"?/Current private affected peer owner required/:/Canonical owner actor migration or identity review required; no healthy defaults/);stable();};

 const originalScene=root.root.sceneStore.readers.readScene('c','s'),originalControl=root.root.sceneStore.readers.readActor('c',secondId);
 const originalPrompt=root.root.knowledgeStore.incomingDefensePrompts('c',secondChild.id,'armor');assert.equal(originalPrompt.length,1);assert.equal(originalPrompt[0].peerAuthority.attendanceRevision,originalScene.participantRevisions[secondId]);
 const absent=await attendance('absent');assert.equal(absent.participants.find(p=>p.actorId===secondId).presence,'absent');assert.notDeepEqual(absent.participantRevisions,originalScene.participantRevisions);
 f.restart();await reject('fixture-absent-defense');
 root.errors.length=0;const present=await attendance('present');assert.equal(present.participants.find(p=>p.actorId===secondId).presence,'present');assert.equal(present.authorityRevision,originalScene.authorityRevision);assert.notEqual(present.participantRevisions[secondId],originalScene.participantRevisions[secondId]);assert.equal(root.root.sceneStore.readers.readActor('c',secondId).controlRevision,originalControl.controlRevision);
 f.restart();root.errors.length=0;root.client.emit('interactionCreate',{...secondEvent,id:'fixture-wrong-returning-owner',user:{id:user(firstId),bot:false}});await root.root.drain();stable();
 root.errors.length=0;const refreshEvent={...secondEvent,id:'fixture-returning-owner-refresh'};root.client.emit('interactionCreate',refreshEvent);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),saved);assert.deepEqual(draws,entry.faces);assert.equal(packets.length,calls);assert.equal(root.sent.length,sent+1);assert.match(root.replies.at(-1).content,/attendance changed.*fresh private defense controls/i);
 const history=root.root.knowledgeStore.incomingDefensePrompts('c',secondChild.id,'armor');assert.equal(history.length,2);const fresh=history.find(p=>p.key!==originalPrompt[0].key);assert.equal(fresh.peerAuthority.attendanceRevision,present.participantRevisions[secondId]);assert.equal(fresh.termsHash,originalPrompt[0].termsHash);assert.equal(fresh.resultHash,originalPrompt[0].resultHash);assert.equal(fresh.controlRevision,originalPrompt[0].controlRevision);
 const freshEvent={...event(secondId),id:'fixture-fresh-owner-choice'};assert.notEqual(freshEvent.customId,secondEvent.customId);assert.notEqual(freshEvent.message.id,secondEvent.message.id);
 f.restart();root.client.emit('interactionCreate',refreshEvent);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),saved);assert.equal(root.sent.length,sent+1);
 root.client.emit('interactionCreate',{...secondEvent,id:'fixture-old-control-again'});await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),saved);assert.equal(root.sent.length,sent+1);assert.deepEqual(draws,entry.faces);assert.equal(packets.length,calls);
 root.client.emit('interactionCreate',freshEvent);await root.root.drain();assert.deepEqual(root.errors,[]);const secondReceipt=f.rules.readIncomingDamage('c',secondChild.id);assert.ok(secondReceipt);assert.equal(secondReceipt.ownerChoice.id,freshEvent.id);assert.equal(secondReceipt.outcome.hpMarks,2);assert.equal(secondReceipt.attack.damage,11);assert.deepEqual(f.rules.readPeerDamageDiceDefense('c',secondChild.id),parry);assert.deepEqual(f.rules.readIncomingDamage('c',firstChild.id),firstReceipt);assert.equal(f.rules.read('c',q).status,'resolved');assert.ok(f.rules.readGmRollConsequence('c',q));assert.deepEqual(draws,entry.faces);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,1);assert.equal(packets.filter(p=>p.purpose==='post_roll_gm_move').length,1);
 const finished=state(),finalSent=root.sent.length,finalCalls=packets.length;f.restart();for(const e of [roll,firstEvent,parryEvent,refreshEvent,freshEvent])root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),finished);assert.equal(root.sent.length,finalSent);assert.equal(packets.length,finalCalls);assert.deepEqual(draws,entry.faces);
 console.log('NC2_REGISTERED_PARRY_RETURN',JSON.stringify({first:firstId,second:secondId,priorAttendance:originalPrompt[0].peerAuthority.attendanceRevision,freshAttendance:fresh.peerAuthority.attendanceRevision,draws:draws.length,status:f.rules.read('c',q).status}));
});
