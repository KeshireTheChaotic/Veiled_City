import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
const hashState=(f)=>JSON.stringify(f.rules.readPcLife('c','pc'));
function activate(f,provider){
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,k)&&k!=='close')f.f.repository[k]=v;
 f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.provider=provider;f.restart();
}
async function emit(f,source){
 const e=f.options.sourceAuthority.eventForReference(source.id);
 f.f.client.emit('messageCreate',{id:e.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await f.f.root.drain();
}
test('default root resolves owner movement through separate intent adjudication and reviewed receipt',async t=>{
 const f=await nativeFeatureUseFixture(t),source=await f.authoredSource('pc','I move a few feet away from the figure along the clear floor.'),before=hashState(f);
 const calls=[];let proposal,projection;
 const option=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options}).context(source).operations[0];
 activate(f,{async generate(p){
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  calls.push(p);
  if(p.context.purpose==='native_intent_adjudication'){
   assert.ok(!p.tools?.length);assert.doesNotMatch(JSON.stringify(p.context),/PRIVATE_NPC_CANARY/);
   proposal=structuredClone(option);proposal.action.parameters.distance='Very Close';proposal.action.parameters.updates[0].band='Far';
   return {text:JSON.stringify({decision:'resolve',option:0,declaration:source.text,distance:'Very Close',bands:['Far']})};
  }
  projection=p.context.native_intent_resolution.receipt;assert.equal(projection.effects_committed,true);
  const text='The short move puts more space between you and the figure.';
  return {text,materialClaims:[{segment:0,kind:'mechanical_result',excerpt:text,receipt:{ref:projection.receipt_ref,effect:'movement_resolved',resource:'position',amount:1}}]};
 }});
 await emit(f,source);
 assert.deepEqual(f.f.errors,[]);assert.equal(calls.length,2);
 const row=f.rules.readNativePcNoRoll('c',source.id);assert.equal(row.kind,'native_pc_movement');assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');assert.equal(hashState(f),before);
 const turn=f.turns.inspectNative('c',source.id);assert.equal(turn.status,'published');assert.equal(turn.data.authorization.kind,'narrative');assert.equal(turn.data.draft.receiptDependencies[0].receiptRef,row.id);
 assert.ok(f.f.sent.some(m=>m.content.includes('more space')&&m.channelId==='private'));
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 assert.deepEqual(authority.propose(source,proposal),projection);
 assert.throws(()=>authority.propose(source,{...proposal,action:{...proposal.action,parameters:{...proposal.action.parameters,distance:'Far'}}}),/already resolved/);
 assert.throws(()=>f.rules.create({id:'conflict',kind:'ordinary_roll',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',sourceRef:source.id,sourceRevision:source.revision},{check(){}}),/already resolved/);
 const sent=f.f.sent.length;f.restart();await emit(f,source);assert.equal(calls.length,2);assert.equal(f.f.sent.length,sent);assert.deepEqual(f.rules.readNativePcNoRoll('c',source.id),row);
});
test('movement discovery withholds incomplete hidden roster and rejects forged range references',async t=>{
 const f=await nativeFeatureUseFixture(t,{additionalNpcs:[{actorId:'hidden',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc',second:'hidden',band:'Far'}]}),source=await f.authoredSource('pc','I move away from the figure.'),authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const context=authority.context(source),target=f.rules.describeTargets(source,f.options).targets[0].target_ref;
 // Owner ruling: only the targetless ordinary Action Roll remains; movement and attacks stay withheld.
 assert.deepEqual(context.operations.map(v=>v.action.kind),['action.roll_ordinary']);assert.doesNotMatch(JSON.stringify(context),/hidden|PRIVATE_NPC/);
 assert.throws(()=>authority.propose(source,{source_ref:source.id,actor_ref:'pc',action:{kind:'movement.resolve_no_roll',parameters:{distance:'Very Close',updates:[{target_ref:target,band:'Far'},{target_ref:'hidden',band:'Far'}]}}}),/entitled movement terms/);
 assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);
});

test('complete provider failure produces an operational notice without narrating or changing state',async t=>{
 const f=await nativeFeatureUseFixture(t),source=await f.authoredSource('pc','I take two steps back.'),before=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 let calls=0;activate(f,{async generate(p){calls++;if(calls===1)assert.equal(p.context.purpose,'native_intent_adjudication');else{assert.equal(calls,2);assert.equal(p.context.native_intent_resolution.status,'unresolved');assert.equal(p.tools,undefined);}throw Error('Injected provider incomplete');}});
 await emit(f,source);
 assert.equal(calls,2);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);
 const turn=f.turns.inspectNative('c',source.id);assert.equal(turn.status,'published');assert.equal(turn.data.authorization.kind,'system_notice');
 assert.deepEqual(f.f.errors,[]);
});
test('narration cannot bypass a non-action GM decision through action_propose',async t=>{
 const f=await nativeFeatureUseFixture(t),source=await f.authoredSource('pc','Could I step away?'),authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const proposal=authority.context(source).operations[0];proposal.action.parameters.distance='Very Close';let calls=0;
 activate(f,{async generate(p){
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  calls++;
  if(p.context.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  assert.equal(p.context.native_intent_resolution.status,'not_applicable');
  if(!p.history.length)return {toolCalls:[{id:'unapproved-movement',name:'action_propose',arguments:proposal}]};
  assert.equal(p.history[0].toolResults[0].result.status,'blocked');
  return {text:'The floor is clear; a short step is possible.',materialClaims:[]};
 }});
 await emit(f,source);assert.equal(calls,3);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);assert.equal(f.turns.inspectNative('c',source.id).data.authorization.kind,'narrative');assert.deepEqual(f.f.errors,[]);
});

// SRD pp. 51, 92: the existing movement family covers explicit peer ranges.
test('conversational movement discovers entitled peer ranges and invalidates stale sight without moving the peer',async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
 const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc}),source=await f.authoredSource('pc','I move a few feet away from the figure.');
 let authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const options=authority.context(source).operations,move=options.find(v=>v.action.kind==='movement.resolve_no_roll');
 assert.ok(move);assert.deepEqual(move.action.parameters.updates,[{target_ref:f.contact.targetRef,band:'Close'}]);
 // SRD pp. 51,92: a Close approach may qualify an otherwise out-of-reach attack; a direct attack must not.
 const approaches=options.filter(v=>v.action.kind==='attack.npc');
 assert.ok(approaches.length>0);assert.ok(approaches.every(v=>v.action.parameters.requires_movement===true&&v.action.parameters.target_ref===f.contact.targetRef));
 const before=f.rules.readPcLife('c','pc2'),proposal=structuredClone(move);
 proposal.action.parameters.distance='Very Close';proposal.action.parameters.updates[0].band='Far';
 const projection=authority.propose(source,proposal);
 assert.equal(projection.effects_committed,true);assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,'Far');
 assert.deepEqual(f.rules.readPcLife('c','pc2'),before);
 assert.equal(f.rules.describePcTargets(source,f.options).targets.length,0);
 assert.deepEqual(authority.propose(source,proposal),projection);
 const fresh=await f.authoredSource('pc','I move again.');
 assert.deepEqual(authority.context(fresh).operations.map(v=>v.action.kind),['action.roll_ordinary']); // owner ruling: targetless catch-all only
 f.restart();authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 assert.deepEqual(authority.propose(source,proposal),projection);
 assert.throws(()=>authority.propose(source,{...proposal,action:{...proposal.action,parameters:{...proposal.action.parameters,updates:[{target_ref:'target:forged',band:'Far'}]}}}),/already resolved/);
});

// SRD pp. 51, 92: independent world adjudication establishes directional PC sight.
test('default director opens an explicitly described PC-only conflict without reciprocal contact',async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
 const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,deferEncounter:true}),before=f.rules.readPcLife('c','pc2');let adjudications=0;
 activate(f,{async generate(p){const c=p.context;
  if(c.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(c.purpose==='encounter_adjudication'){adjudications++;assert.equal(c.peerConflictSetup,true);assert.deepEqual(c.candidatePeers,[{actorId:'pc2',name:'Peer'}]);return {text:JSON.stringify({npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'}],contacts:[{actorId:'pc2',label:'Peer is within arm?s reach'}],attackAccess:[]})};}
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  return {text:'Peer is within arm?s reach, the confrontation visibly hostile.',materialClaims:[]};
 }});
 const source=await f.authoredSource('pc','I look at the person threatening me.');await emit(f,source);
 assert.deepEqual(f.f.errors,[]);assert.equal(adjudications,1);assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,'Melee');
 const head=f.rules.readTargetingHead('c','s','1','pc','pc2');assert.equal(head.label.text,'Peer is within arm?s reach');assert.equal(f.rules.readTargetingHead('c','s','1','pc2','pc'),null);assert.deepEqual(f.rules.readPcLife('c','pc2'),before);
 const fresh=await f.authoredSource('pc','I strike with my fist.');const options=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options}).context(fresh).operations;
 assert.ok(options.some(v=>v.action.kind==='attack.npc'&&v.action.parameters.target_ref===head.targetRef));
});

// SRD pp. 50-53, 92; Veiled City PvP override. Exercise the real default route.
test('default conversational peer attack holds narration for the private defense and resumes once',async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
 const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3}),root=f.f,old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,proficiency:1,inventory:[{id:'peer-pistol',name:'Test Pistol',equipped:true,trait:'Instinct',range:'Close',damage_die:8,damage_modifier:3,damage_type:'physical',hands:1,weapon_slot:'primary'}]};return pc;};
 const source=await f.authoredSource('pc','I fire my Test Pistol at the tall figure.');let draws=0,narrations=0;
 root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>[12,1,8][draws++];
 activate(f,{async generate({context:c}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Test Pistol'&&v.parameters.target_ref===f.contact.targetRef);assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Instinct',difficulty:12,stakes:'The attack may hit or miss.'})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='post_roll_consequence'){narrations++;return {text:'The shot echoes through the room.',materialClaims:[]};}
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  return {text:'The shot is not yet resolved.',materialClaims:[]};
 }});
 await emit(f,source);assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);assert.equal(plan.input.effect.request.peerTargetRef,f.contact.targetRef);
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const choice={id:'peer-conversational-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,3);assert.equal(narrations,0);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,0);
 const hit=f.rules.readPeerHit('c',q);assert.ok(hit);const defense=root.sent.find(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':armor'))));assert.ok(defense);assert.doesNotMatch(JSON.stringify(root.replies),/undefined HP/);
 const use={...choice,id:'peer-conversational-defense',channelId:'private-pc2',user:{id:'u2',bot:false},message:defense,customId:defense.components[0].components.find(b=>b.custom_id.endsWith(':armor')).custom_id};
 root.client.emit('interactionCreate',use);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,3);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,1);assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(narrations,1);
 f.restart();root.client.emit('interactionCreate',choice);root.client.emit('interactionCreate',use);await root.root.drain();assert.equal(draws,3);assert.equal(narrations,1);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,1);
});

// SRD pp. 51-52, 92: existing encounter extension adds a missing peer pair.
test('mixed encounter admits a missing peer range without replacing NPC ranges or granting reciprocal sight',async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
 const f=await nativeFeatureUseFixture(t,{extraPc,pairwiseRanges:[{first:'npc',second:'pc2',band:'Far'}]}),before=f.rules.readPcLife('c','pc2'),npc=f.rules.inspectEncounterNpc('c','s','npc',f.options),range=f.rules.inspectEncounterRange('c','s','npc','pc',f.options);
 let calls=0;
 activate(f,{async generate({context:c}){
  if(c.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(c.purpose==='encounter_adjudication'){calls++;assert.deepEqual(c.freshPeerRanges,['pc2']);assert.ok(c.existingEncounter);return {text:JSON.stringify({npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'}],contacts:[{actorId:'pc2',label:'Peer is within arm?s reach'}],attackAccess:[]})};}
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  return {text:'Peer is within arm?s reach, the confrontation visibly hostile.',materialClaims:[]};
 }});
 const source=await f.authoredSource('pc','I look at the person threatening me.');await emit(f,source);
 assert.deepEqual(f.f.errors,[]);assert.equal(calls,1);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,'Melee');
 assert.deepEqual(f.rules.inspectEncounterRange('c','s','npc','pc',f.options),range);assert.deepEqual(f.rules.inspectEncounterNpc('c','s','npc',f.options),npc);
 assert.deepEqual(f.rules.readPcLife('c','pc2'),before);assert.equal(f.rules.readTargetingHead('c','s','1','pc2','pc'),null);
 const head=f.rules.readTargetingHead('c','s','1','pc','pc2');assert.equal(head.label.text,'Peer is within arm?s reach');
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1'),bad={campaignId:'c',sceneId:'s',id:'overwrite',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Far'}]};
 assert.throws(()=>f.rules.extendEncounter(bad,{...f.options,sourceAuthority:f.options.gmSourceAuthority}),/fresh explicit encounter ranges/);
 f.restart();assert.deepEqual(f.rules.readEncounterRoster('c','s','1'),roster);assert.deepEqual(f.rules.readTargetingHead('c','s','1','pc','pc2'),head);
});

// SRD pp. 56-65,72,92; Veiled City Modern Equipment Otherworldly and PvP override.
for(const [armor,selection] of [['ordinary','physical'],['ordinary','magic'],['warded','physical'],['warded','magic'],['physical','physical'],['physical','magic']])test('Otherworldly peer hit preserves private selected damage and defender settlement: '+armor+' '+selection,async t=>{
 const warded=armor==='warded',typed=armor==='physical',armorMax=warded?4:typed?6:3,level=typed?5:2;
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level,resources:{hp:{current:0,max:6},armor:{current:0,max:armorMax},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:warded?{major:11,severe:23}:typed?{major:21,severe:44}:{major:8,severe:16},...(warded||typed?{inventory:[{id:'typed-armor',name:warded?'Elundrian Chain Armor':'Bladefare Armor',category:'armor',tier:warded?2:3,equipped:true}]}:{})}};
 const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3}),root=f.f,old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,proficiency:1,traits:{Agility:2},inventory:[{id:'peer-pistol',name:'Warded Carbine',equipped:true,trait:'Agility',range:'Far',damage_die:10,damage_modifier:4,damage_type:'physical/magic',features:['Otherworldly'],hands:2,weapon_slot:'primary'}]};return pc;};
 const source=await f.authoredSource('pc','I fire my Warded Carbine at the tall figure.');let draws=0,narrations=0;
 root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>[12,1,8][draws++];
 activate(f,{async generate({context:c}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Warded Carbine'&&v.parameters.target_ref===f.contact.targetRef);assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Agility',difficulty:12,stakes:'The attack may hit or miss.'})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='post_roll_consequence'){narrations++;return {text:'The shot echoes through the room.',materialClaims:[]};}
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  return {text:'The shot is not yet resolved.',materialClaims:[]};
 }});
 await emit(f,source);assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);assert.equal(plan.input.effect.request.peerTargetRef,f.contact.targetRef);
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const choice={id:'peer-conversational-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(f.rules.readPeerHit('c',q),null);
 const review=f.rules.rolls.readReviewNotice('c',q),message=root.sent.find(m=>m.id===review.messageId);assert.equal(review.reviewKind,'damage_type');message.createdTimestamp=25000;
 const select={...choice,id:'peer-type-'+selection,message,customId:'vk2rr:'+selection+':'+q,createdTimestamp:30000};
 f.restart();root.client.emit('interactionCreate',select);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,3);assert.equal(narrations,0);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,0);
 const hit=f.rules.readPeerHit('c',q);assert.ok(hit);assert.equal(hit.damageType,selection);assert.deepEqual(Object.keys(hit.peerTarget.defensesByType).sort(),['magic','physical']);if(warded){assert.equal(hit.peerTarget.defensesByType.magic.flatReduction,4);assert.equal(hit.peerTarget.defensesByType.physical.flatReduction,undefined);}if(typed){assert.equal(hit.peerTarget.defensesByType.physical.armorAllowed,true);assert.equal(hit.peerTarget.defensesByType.magic.armorAllowed,false);}assert.equal(f.rules.readActionRollSettlement('c',q).playerGainsSuppressed,true);assert.equal(f.rules.readPcLife('c','pc').hope.hope,3);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,3);const allowed=!(typed&&selection==='magic'),choiceSuffix=allowed?':armor':':noarmor',expectedHp=warded&&selection==='magic'||typed&&selection==='physical'?0:1;const defense=root.sent.find(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(choiceSuffix))));assert.ok(defense);assert.equal(defense.components[0].components.some(b=>b.custom_id.endsWith(':armor')),allowed);assert.match(defense.content,new RegExp('Damage 12 '+selection));assert.doesNotMatch(JSON.stringify(root.replies),/undefined HP/);
 const use={...choice,id:'peer-conversational-defense',channelId:'private-pc2',user:{id:'u2',bot:false},message:defense,customId:defense.components[0].components.find(b=>b.custom_id.endsWith(choiceSuffix)).custom_id};
 root.client.emit('interactionCreate',use);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,3);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,expectedHp);assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,Number(allowed));assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(narrations,1);
 f.restart();root.client.emit('interactionCreate',choice);root.client.emit('interactionCreate',use);await root.root.drain();assert.equal(draws,3);assert.equal(narrations,1);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,expectedHp);
});

 // SRD pp. 50,52,64-69,84,92; Veiled City PvP override.
 const peerWeapon=(name,trait,range,damage_die,damage_modifier,damage_type,features,weapon_slot='primary')=>({id:name,equipped:true,name,trait,range,damage_die,damage_modifier,damage_type,features,weapon_slot,hands:1});
 const dagger=peerWeapon('Dagger','Finesse','Melee',8,2,'physical',[]);
 for(const row of [
  {name:'Corrector Sprite plus Follow-Up',items:[dagger,peerWeapon('Hatchet','Agility','Melee',8,0,'physical',['Follow-Up'],'secondary')],option:{},activation:true,faces:[8,1,4,2,3],stress:4,hope:3,damage:7},
  {name:'Corrector Sprite plus Follow-Up decline',items:[dagger,peerWeapon('Hatchet','Agility','Melee',8,0,'physical',['Follow-Up'],'secondary')],option:{},activation:true,faces:[8,1,4,2],stress:3,hope:3,damage:4,decline:true},
  {name:'Corrector Sprite plus Greedy',items:[peerWeapon('Midas Scythe','Knowledge','Melee',10,9,'magic',['Greedy'])],option:{},activation:true,faces:[8,1,4,2,3],stress:3,hope:3,damage:14,gold:9},
  ...['activate','decline'].map(election=>({name:'Airblade and Corrector plus Greedy '+election,items:[{...peerWeapon('Midas Scythe','Knowledge','Melee',10,9,'magic',['Greedy']),hands:2,tier:4}],option:{},groupedActivation:true,initialRange:'Close',election,faces:[8,1,4,2,...(election==='activate'?[3]:[])],stress:3,hope:3,damage:election==='activate'?14:11,gold:election==='activate'?9:undefined})),
  {name:'Corrector Sprite plus Draining',items:[peerWeapon('Soul Chain','Presence','Very Close',6,5,'magic',['Draining'],'secondary')],option:{},activation:true,faces:[8,1,4,3],stress:3,hope:2,damage:8,targetStress:1},
  ...['before','after'].flatMap(travel=>['activate','decline'].map(election=>({name:'bundled travel Follow-Up '+travel+' '+election,items:[dagger,peerWeapon('Hatchet','Agility','Melee',8,0,'physical',['Follow-Up'],'secondary')],option:{},travel,initialRange:travel==='before'?'Close':'Melee',election,faces:[12,1,2,...(election==='activate'?[3]:[])],stress:election==='activate'?4:3,hope:3,damage:election==='activate'?7:4}))),
  {name:'Follow-Up',items:[dagger,peerWeapon('Hatchet','Agility','Melee',8,0,'physical',['Follow-Up'],'secondary')],option:{success_proficiency:'Follow-Up'},faces:[12,1,2,3],stress:4,hope:3,damage:7},
  {name:'Follow-Up decline',items:[dagger,peerWeapon('Hatchet','Agility','Melee',8,0,'physical',['Follow-Up'],'secondary')],option:{success_proficiency:'Follow-Up'},faces:[12,1,2],stress:3,hope:3,damage:4,decline:true},
  {name:'Greedy',items:[peerWeapon('Midas Scythe','Knowledge','Melee',10,9,'magic',['Greedy'])],option:{success_proficiency:'Greedy'},faces:[12,1,2,3],stress:3,hope:3,damage:14,gold:9},
  {name:'Draining',items:[peerWeapon('Soul Chain','Presence','Very Close',6,5,'magic',['Draining'],'secondary')],option:{success_drain:true},faces:[12,1,3],stress:3,hope:2,damage:8,targetStress:1},
  {name:'Entangling',items:[dagger,peerWeapon('Razor Wire','Finesse','Very Close',6,3,'physical',['Entangling'],'secondary')],option:{success_condition:'Vulnerable'},faces:[12,1,3],stress:3,hope:2,damage:5,condition:'Vulnerable'},
  {name:'Grappling',items:[peerWeapon('Swinging Ropeblade','Presence','Close',8,9,'physical',['Grappling'])],option:{success_condition:'Restrained'},faces:[12,1,3],stress:3,hope:2,damage:12,condition:'Restrained'},
  ...['condition','relocate','decline'].map(election=>({name:'Grappling alternative '+election,items:[peerWeapon('Swinging Ropeblade','Presence','Close',8,9,'physical',['Grappling'])],option:{success_condition:'Restrained'},alternatives:true,election,initialRange:'Close',faces:[12,1,3],stress:3,hope:election==='decline'?3:2,damage:12,...(election==='condition'?{condition:'Restrained'}:{})})),
  ...['hope_only','stress_only','both','decline'].map(election=>({name:'independent hit payments '+election,items:[peerWeapon('Impact Gauntlet','Strength','Melee',10,11,'physical',['Concussive']),peerWeapon('Hatchet','Agility','Melee',8,0,'physical',['Follow-Up'],'secondary')],option:{success_proficiency:'Follow-Up'},independent:true,election,faces:[12,1,2,...(['stress_only','both'].includes(election)?[3]:[])],stress:['stress_only','both'].includes(election)?4:3,hope:['hope_only','both'].includes(election)?2:3,damage:['stress_only','both'].includes(election)?16:13})),
  ...['condition','relocate','both','decline'].map(election=>({name:'same-resource hit payments '+election,items:[peerWeapon('Impact Gauntlet','Strength','Melee',10,11,'physical',['Concussive']),peerWeapon('Razor Wire','Finesse','Very Close',6,3,'physical',['Entangling'],'secondary')],option:{success_condition:'Vulnerable'},sameResource:true,election,faces:[12,1,2],stress:3,hope:3-Number(election==='condition'||election==='both')-Number(election==='relocate'||election==='both'),damage:13,...(['condition','both'].includes(election)?{condition:'Vulnerable'}:{})})),
  ...['activate','decline'].map(election=>({name:'fixed recovery suppressed plus Follow-Up '+election,items:[peerWeapon('Scepter of Elias','Presence','Far',6,3,'magic',['Invigorating']),peerWeapon('Hatchet','Agility','Melee',8,0,'physical',['Follow-Up'],'secondary')],option:{success_proficiency:'Follow-Up'},election,faces:[12,1,2,...(election==='activate'?[3]:[])],stress:election==='activate'?4:3,hope:3,damage:election==='activate'?8:5,suppressedRecovery:true})),
  {name:'fixed recovery suppressed plus Entangling',items:[peerWeapon('Scepter of Elias','Presence','Far',6,3,'magic',['Invigorating']),peerWeapon('Razor Wire','Finesse','Very Close',6,3,'physical',['Entangling'],'secondary')],option:{success_condition:'Vulnerable'},faces:[12,1,2],stress:3,hope:2,damage:5,condition:'Vulnerable',suppressedRecovery:true},
  {name:'Grappling against Quick-Striding',items:[peerWeapon('Swinging Ropeblade','Presence','Close',8,9,'physical',['Grappling'])],option:{success_condition:'Restrained'},faces:[12,1,3],stress:3,hope:2,damage:12,quickStriding:true},
  {name:'Aimed waiver',items:[peerWeapon('Hunting Rifle','Agility','Very Far',8,3,'physical',['Aimed'])],option:{ignore_aimed:true},faces:[12,1,3],stress:4,hope:3,damage:6},
  {name:'Devastating',items:[peerWeapon('Hammer of Wrath','Strength','Melee',10,7,'physical',['Devastating'])],option:{devastating:true},faces:[12,1,20],stress:4,hope:3,damage:27},
  {name:'Throw',items:[dagger],option:{thrown:true},faces:[12,1,3],stress:3,hope:3,damage:5,thrown:true},
  {name:'Returning throw',items:[peerWeapon('Returning Blade','Finesse','Close',8,0,'magic',['Returning'])],option:{thrown:true},faces:[12,1,3],stress:3,hope:3,damage:3,returned:true},
  {name:'Persuasive',items:[{...peerWeapon('Wand of Enthrallment','Presence','Far',6,4,'magic',['Persuasive']),tier:2}],option:{},traitBoost:true,faces:[12,1,3],stress:4,hope:3,damage:7},
  ...['activate','decline','capacity'].map(election=>({name:'Persuasive plus Follow-Up '+election,items:[{...peerWeapon('Wand of Enthrallment','Presence','Far',6,4,'magic',['Persuasive']),tier:2},peerWeapon('Hatchet','Agility','Melee',8,0,'physical',['Follow-Up'],'secondary')],option:{},traitBoost:true,paidTraitHit:true,initialStress:election==='capacity'?5:3,election:election==='activate'?'activate':'decline',faces:[12,1,2,...(election==='activate'?[3]:[])],stress:election==='capacity'?6:election==='activate'?5:4,hope:3,damage:election==='activate'?9:6})),
  {name:'Persuasive plus Corrector Sprite',items:[{...peerWeapon('Wand of Enthrallment','Presence','Far',6,4,'magic',['Persuasive']),tier:2}],option:{},traitBoost:true,activation:true,faces:[8,1,4,3],stress:4,hope:3,damage:7},
  {name:'Versatile Gunblade',items:[peerWeapon('Gunblade','Agility','Far',6,6,'magic',['Versatile'])],option:{alternate:true},faces:[12,1,8],stress:3,hope:3,damage:14,damageType:'physical'},
  {name:'Lifestealing',items:[peerWeapon('Siphoning Gauntlets','Presence','Melee',10,9,'magic',['Lifestealing'])],option:{},faces:[12,1,3],stress:3,hope:3,damage:12}
 ])test('Peer paid rider and no-player-gain policy: '+row.name,async t=>{
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  if(row.quickStriding)Object.assign(extraPc.data,{inventory:[{id:'wyrdwood',name:'Wyrdwood Splint Armor',category:'armor',tier:2,equipped:true}],thresholds:{major:12,severe:23},resources:{...extraPc.data.resources,armor:{current:0,max:5}}});
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:row.initialStress??3,hope:3,initialRange:row.initialRange??'Melee',level:8,hpMarked:2}),root=f.f,old=root.repository.getCharacter;
  const w=row.items[0],gold={handfuls:0,bags:1,chests:0};
  let inventory=[...row.items,...(row.activation||row.groupedActivation?[{id:'sprite',name:'Corrector Sprite',category:'item',quantity:1}]:[])];
  if(row.groupedActivation){const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js'),{planEquipmentAttachment}=await import('../../src/v2/rules/equipment-attachment.js');inventory=planEquipmentAttachment([{...inventoryExchangeCatalog(w.name),id:w.id,equipped:true},inventory[1],{id:'charm',name:'Airblade Charm',category:'item',quantity:1}],'charm',w.id).inventoryAfter;}
  root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,proficiency:1,traits:{[w.trait]:2},inventory,resources:{...pc.data.resources,gold}};return pc;};
  const source=await f.authoredSource('pc',row.travel==='before'?'I move Close toward my opponent and stab with my dagger at Melee range.':row.travel==='after'?'I stab my opponent at Melee range then move Close away.':'I attack with '+w.name+' and invoke '+row.name+'.');let draws=0;
  root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{assert.ok(draws<row.faces.length,'unexpected RNG');if(row.traitBoost&&draws<2)assert.equal(f.rules.readPcLife('c','pc').life.stress.current,(row.initialStress??3)+1);return row.faces[draws++];};
  activate(f,{async generate({context:c}){
   if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
   if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
   if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
   if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===w.name&&v.parameters.target_ref===f.contact.targetRef&&Object.entries(row.option).every(([k,val])=>v.parameters[k]===val)&&Boolean(v.parameters.trait_boost)===Boolean(row.traitBoost)&&Boolean(v.parameters.attack_activation)===Boolean(row.activation)&&Boolean(v.parameters.attack_activations)===Boolean(row.groupedActivation)&&Boolean(v.parameters.forced_updates)===Boolean(row.alternatives||row.independent||row.sameResource)&&(!row.travel||Boolean(v.parameters.requires_movement)===(row.travel==='before')&&!v.parameters.success_condition&&!v.parameters.success_proficiency&&!v.parameters.success_drain));assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:row.travel?'Close':null,bands:row.travel?[row.travel==='before'?'Melee':'Close']:option.parameters.forced_updates?.map(v=>v.band)??[],...(row.travel==='after'?{movement_timing:'after'}:{}),trait:w.trait,difficulty:12,stakes:'The attack may hit or miss.'})};}
   if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
   if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
   return {text:'The attack echoes through the room.',materialClaims:[]};
  }});
  await emit(f,source);assert.deepEqual(root.errors,[]);
  const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);assert.equal(plan.input.effect.request.peerTargetRef,f.contact.targetRef);
  if(row.activation){assert.equal(plan.equipmentActivation?.name,'Corrector Sprite');if(!row.traitBoost)assert.ok(plan.successCostReview);else assert.equal(plan.successCostReview,undefined);assert.equal(plan.prospectiveRequest.termProof.modifiers.filter(v=>v.kind==='advantage').length,1);}
  if(row.paidTraitHit)assert.equal(plan.successCostReview?.feature,'Follow-Up');
  const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
  if(row.groupedActivation){assert.equal(plan.equipmentActivations.length,2);assert.equal(plan.successCostReview.feature,'Greedy');assert.equal(plan.prospectiveRequest.termProof.modifiers.filter(v=>v.kind==='advantage').length,1);}
  if(row.traitBoost){assert.equal(plan.prospectiveRequest.modifier,4);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,row.initialStress??3);}
  const choice={id:'peer-paid-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
  const review=f.rules.rolls.readReviewNotice('c',q);
  if(plan.successCostReview){
   assert.equal(review.reviewKind,'success_cost');assert.equal(draws,2+Number(Boolean(row.activation||row.groupedActivation)));assert.equal(f.rules.readPeerHit('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);
   const prompt=root.sent.find(m=>m.id===review.messageId),decision=row.election??(row.decline?'decline':'activate');prompt.createdTimestamp=25000;
   f.restart();root.client.emit('interactionCreate',{...choice,id:'peer-cost-review',message:prompt,createdTimestamp:26000,customId:'vk2rr:'+decision+':'+q});await root.root.drain();assert.deepEqual(root.errors,[]);
  }else assert.equal(review,null);
  assert.equal(draws,row.faces.length);
  const hit=f.rules.readPeerHit('c',q);assert.ok(hit);assert.equal(hit.damage.total,row.damage);if(row.damageType)assert.equal(hit.damageType,row.damageType);assert.equal(f.rules.rolls.readReviewNotice('c',q)?.reviewKind,plan.successCostReview?'success_cost':undefined);assert.equal(f.rules.readPcLife('c','pc').hope.hope,row.hope);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,row.stress);assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,2);
  assert.equal(f.rules.readActionRollSettlement('c',q).playerGainsSuppressed,true);
  if(row.travel){
   assert.ok(plan.input.effect.movement);assert.equal(Boolean(plan.input.effect.movementAfter),row.travel==='after');
   assert.equal(plan.successCostReview.feature,'Follow-Up');
   assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,row.travel==='before'?'Melee':'Close');
   assert.equal(f.rules.readActionRollSettlement('c',q).effects.stressSpent,row.election==='activate'?1:undefined);
  }
  if(row.suppressedRecovery){
   assert.equal(f.rules.readActionRollSettlement('c',q).successRecovery,undefined);
   assert.equal(f.rules.readActionRollSettlement('c',q).effects.stressCleared,0);
   assert.ok(plan.successCostReview);
  }
  if(row.sameResource){
   const useCondition=['condition','both'].includes(row.election),useRelocate=['relocate','both'].includes(row.election),settlement=f.rules.readActionRollSettlement('c',q);
   assert.equal(plan.successCostReview.payments.length,2);assert.equal(settlement.effects.hopeSpent,(Number(useCondition)+Number(useRelocate))||undefined);
   assert.equal(Object.hasOwn(hit.request,'forcedMovement'),useRelocate);assert.equal(Object.hasOwn(hit.request,'successCondition'),useCondition);
   assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,useRelocate?'Far':'Melee');
  }
  if(row.independent){
   const useHope=['hope_only','both'].includes(row.election),useStress=['stress_only','both'].includes(row.election),settlement=f.rules.readActionRollSettlement('c',q);
   assert.equal(plan.successCostReview.payments.length,2);assert.equal(settlement.effects.hopeSpent,useHope?1:undefined);assert.equal(settlement.effects.stressSpent,useStress?1:undefined);
   assert.equal(Object.hasOwn(hit.request,'forcedMovement'),useHope);assert.equal(Object.hasOwn(hit.request,'successProficiency'),useStress);
   assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,useHope?'Far':'Melee');
  }
  if(row.alternatives){
   assert.equal(plan.successCostReview.alternatives.length,2);
   assert.equal(f.rules.readActionRollSettlement('c',q).effects.hopeSpent,row.election==='decline'?undefined:1);
   assert.equal(Object.hasOwn(hit.request,'forcedMovement'),row.election==='relocate');
   assert.equal(Object.hasOwn(hit.request,'successCondition'),row.election==='condition');
   assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,row.election==='relocate'?'Melee':'Close');
  }
  if(row.thrown||row.returned){const receipt=f.rules.readThrow('c',q);assert.ok(receipt);assert.equal(receipt.input.thrown,true);}
  assert.deepEqual(f.rules.projectGoldBalance('c','pc','u',gold),row.gold?{handfuls:9,bags:0,chests:0}:gold);
  const defense=root.sent.find(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':noarmor'))));assert.ok(defense);
  const use={...choice,id:'peer-paid-defense',channelId:'private-pc2',user:{id:'u2',bot:false},message:defense,customId:defense.components[0].components.find(b=>b.custom_id.endsWith(':noarmor')).custom_id};
  root.client.emit('interactionCreate',use);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,row.faces.length);assert.equal(f.rules.readPcLife('c','pc2').life.stress.current,row.targetStress??0);
  const conditions=f.rules.readNativePcReactionConditionWindow('c','pc2').conditions;if(row.condition)assert.ok(conditions.some(v=>v.status==='active'&&v.condition===row.condition));
  if(row.quickStriding){assert.equal(hit.peerTarget.conditionImmunity.amount,'Restrained');assert.equal(conditions.some(v=>v.status==='active'&&v.condition==='Restrained'),false);assert.ok(f.rules.readIncomingDamage('c',hit.id).outcome.hpMarks>0);}
  assert.equal(f.rules.read('c',q).status,'resolved');
  f.restart();assert.deepEqual(f.rules.readPeerHit('c',q),hit);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,row.stress);
  if(row.groupedActivation){const [reach,odds]=plan.equipmentActivations;assert.equal(f.rules.inspectWeaponActivation('c','pc',plan.input.effect.request.weapon,reach.ref,f.options).used,1);assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',plan.input.effect.request.weapon,odds.ref,f.options),/limit reached/);assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,'Close');}
  if(row.activation){assert.deepEqual(f.rules.rolls.readResultForRequest('c',q).advDice,[4]);assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',plan.input.effect.request.weapon,plan.equipmentActivation.ref,f.options),/limit reached/);}
 });

test('SRD p.76 qualified Airblade and Corrector modes appear for the actual target range',async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js'),{planEquipmentAttachment}=await import('../../src/v2/rules/equipment-attachment.js');
 for(const [range,item,expected] of [['Close','Airblade Charm','Airblade Charm'],['Melee','Corrector Sprite','Corrector Sprite']]){
  const f=await nativeFeatureUseFixture(t,{initialRange:range}),original=f.f.repository.getCharacter,{page,house,...printed}=inventoryExchangeCatalog('Longsword');
  const base=[{...printed,id:'blade',equipped:true},{id:'item',name:item,category:'item',quantity:1}];
  const inventory=item==='Airblade Charm'?planEquipmentAttachment(base,'item','blade').inventoryAfter:base;
  f.f.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,[printed.trait]:2}};return pc;};
  const source=await f.authoredSource('pc','I explicitly use '+item+' to attack with my Longsword.'),options=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options}).context(source).operations;
  assert.ok(options.some(v=>v.action.kind==='attack.npc'&&v.action.parameters.attack_activation&&v.action.parameters.weapon==='Longsword'&&v.reason.includes(expected)),JSON.stringify(options));
 }
});

 // SRD p. 61,92; Veiled City AGENTS.md: review the failed attack once,
 // settle only the selected roll and suppress all PvP player gains.
 for(const decision of ['keep','reroll'])test('Rebounding peer private review: '+decision,async t=>{
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3,initialRange:'Very Close',level:5}),root=f.f,old=root.repository.getCharacter;
  const weapon={id:'star',equipped:true,name:'Bladed Star',trait:'Knowledge',range:'Close',damage_die:8,damage_modifier:7,damage_type:'physical',features:['Rebounding'],weapon_slot:'primary',hands:1,tier:3};
  root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,proficiency:1,traits:{Finesse:2,Knowledge:2},inventory:[weapon]};return pc;};
  const source=await f.authoredSource('pc','I throw the Bladed Star at the figure.');
  const faces=decision==='reroll'?[3,1,12,4,2,5]:[3,1];let draws=0;
  root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{assert.ok(draws<faces.length,'unexpected RNG');assert.ok(faces[draws]<=sides);return faces[draws++];};
  activate(f,{async generate({context:c}){
   if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
   if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
   if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
   if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===weapon.name&&v.parameters.target_ref===f.contact.targetRef&&v.parameters.thrown===true);assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Finesse',difficulty:12,stakes:'The throw may hit or miss.'})};}
   if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
   if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
   return {text:'The star arcs through the room.',materialClaims:[]};
  }});
  await emit(f,source);assert.deepEqual(root.errors,[]);
  const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);assert.equal(plan.input.effect.request.rerollOnMiss,true);
  const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
  const choice={id:'peer-star-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(f.rules.readActionRollSettlement('c',q),null);assert.equal(f.rules.readThrow('c',q),null);
  const review=f.rules.rolls.readReviewNotice('c',q),message=root.sent.find(m=>m.id===review.messageId);assert.ok(message);message.createdTimestamp=25000;
  const select={...choice,id:'peer-star-'+decision,message,customId:'vk2rr:'+decision+':'+q,createdTimestamp:30000};
  f.restart();root.client.emit('interactionCreate',select);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,faces.length);
  const settlement=f.rules.readActionRollSettlement('c',q);assert.equal(settlement.playerGainsSuppressed,true);assert.equal(f.rules.readPcLife('c','pc').hope.hope,3);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,3);assert.equal(f.rules.readThrow('c',q).retention,'returned');
  if(decision==='reroll'){
   const hit=f.rules.readPeerHit('c',q);assert.ok(hit);assert.equal(hit.damage.total,12);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,0);
   const defense=root.sent.find(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':noarmor'))));assert.ok(defense);
   const use={...choice,id:'peer-star-defense',channelId:'private-pc2',user:{id:'u2',bot:false},message:defense,customId:defense.components[0].components.find(b=>b.custom_id.endsWith(':noarmor')).custom_id};
   root.client.emit('interactionCreate',use);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,2);assert.equal(f.rules.read('c',q).status,'resolved');
  }else{assert.equal(f.rules.readPeerHit('c',q),null);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,0);}
  f.restart();root.client.emit('interactionCreate',select);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,faces.length);assert.deepEqual(f.rules.readActionRollSettlement('c',q),settlement);
 });

 // SRD pp. 51, 60: the same paid trait modifier can support a non-attack
 // Presence Action Roll accompanying already-legal Close travel.
 test('Persuasive non-attack Presence action uses shared pre-entropy receipt',async t=>{
  const f=await nativeFeatureUseFixture(t,{stressMarked:2,hope:3,initialRange:'Close',level:2}),root=f.f,old=root.repository.getCharacter;
  const item={id:'wand',name:'Wand of Enthrallment',category:'weapon',equipped:true,trait:'Presence',range:'Far',damage_die:6,damage_modifier:4,damage_type:'magic',weapon_slot:'primary',hands:1,tier:2,features:['Persuasive']};
  root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,traits:{...pc.data.traits,Presence:2},inventory:[item]};return pc;};
  const source=await f.authoredSource('pc','I step a few feet to the side and try to persuade the guard to listen. I mark a Stress for Persuasive.');
  let draws=0;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{assert.equal(f.rules.readPcLife('c','pc').life.stress.current,3);assert.ok(draws<2);return [12,1][draws++];};
  activate(f,{async generate({context:c}){
   if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
   if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
   if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
   if(c.purpose==='native_intent_adjudication'){
    const option=c.options.find(v=>v.kind==='movement.resolve_no_roll'&&v.parameters.trait_boost);
    assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:'Very Close',bands:option.parameters.updates.map(v=>v.band),incidental_movement:true,trait:'Presence',difficulty:12,stakes:'On success the guard listens. Otherwise he refuses.'})};
   }
   if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
   if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
   return {text:'The guard turns his attention toward the voice.',materialClaims:[]};
  }});
  await emit(f,source);assert.deepEqual(root.errors,[]);
  const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);assert.equal(plan.input.effect.kind,'movement');assert.equal(plan.input.paidTraitBonus.feature,'Persuasive');assert.equal(plan.prospectiveRequest.modifier,4);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,2);
  const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
  const choice={id:'paid-presence-nonattack',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);
  const cost=f.rules.readPcAttackCost('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);assert.equal(cost.feature,'Persuasive');assert.equal(intrinsic.weaponCostRef,cost.id);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,3);assert.equal(f.rules.readPcAttack('c',q),null);
  f.restart();assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);
 });

for(const name of ['Bladed Fan','Parrying Dagger'])test('SRD pp. 58,67 peer Parry uses defender dice before Armor and resumes once: '+name,async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,proficiency:2,inventory:[{id:'parry',name,category:'weapon',tier:2,weapon_slot:name==='Bladed Fan'?'primary':'secondary',hands:1,trait:name==='Bladed Fan'?'Presence':'Finesse',range:'Melee',damage_die:name==='Bladed Fan'?8:6,damage_modifier:name==='Bladed Fan'?3:2,damage_type:'physical',features:['Parry'],equipped:true}],resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
 const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3}),root=f.f,old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,proficiency:1,inventory:[{id:'peer-pistol',name:'Test Pistol',equipped:true,trait:'Instinct',range:'Close',damage_die:8,damage_modifier:3,damage_type:'physical',hands:1,weapon_slot:'primary'}]};return pc;};
 const source=await f.authoredSource('pc','I fire my Test Pistol at the tall figure.');let draws=0,narrations=0;
 root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>[12,1,6,6,2][draws++];
 activate(f,{async generate({context:c}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Test Pistol'&&v.parameters.target_ref===f.contact.targetRef);assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Instinct',difficulty:12,stakes:'The attack may hit or miss.'})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='post_roll_consequence'){narrations++;return {text:'The shot echoes through the room.',materialClaims:[]};}
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  return {text:'The shot is not yet resolved.',materialClaims:[]};
 }});
 await emit(f,source);assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);assert.equal(plan.input.effect.request.peerTargetRef,f.contact.targetRef);
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const choice={id:'peer-conversational-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,3);assert.equal(narrations,0);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,0);
 const hit=f.rules.readPeerHit('c',q);assert.ok(hit);assert.equal(hit.damage.total,9);
 const diceNotice=root.sent.find(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':dice'))));assert.ok(diceNotice);
 const rollDefense={...choice,id:'peer-parry-dice',channelId:'private-pc2',user:{id:'u2',bot:false},message:diceNotice,customId:diceNotice.components[0].components[0].custom_id};
 root.client.emit('interactionCreate',{...rollDefense,id:'peer-parry-wrong-owner',user:{id:'u',bot:false}});await root.root.drain();assert.equal(draws,3);root.errors.length=0;
 root.client.emit('interactionCreate',rollDefense);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,5);assert.equal(f.rules.readPeerDamageDiceDefense('c',q).damage.total,3);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,0);
 f.restart();root.client.emit('interactionCreate',rollDefense);await root.root.drain();assert.equal(draws,5);
 const defense=root.sent.find(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':noarmor'))));assert.ok(defense);assert.doesNotMatch(JSON.stringify(root.replies),/undefined HP/);
 const use={...choice,id:'peer-conversational-defense',channelId:'private-pc2',user:{id:'u2',bot:false},message:defense,customId:defense.components[0].components.find(b=>b.custom_id.endsWith(':noarmor')).custom_id};
 root.client.emit('interactionCreate',use);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,5);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,1);assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(narrations,1);
 f.restart();root.client.emit('interactionCreate',choice);root.client.emit('interactionCreate',use);await root.root.drain();assert.equal(draws,5);assert.equal(narrations,1);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,1);
});

test('Authorized Load material is bound into native attack terms and narrated from the committed receipt',async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const f=await nativeFeatureUseFixture(t,{level:5}),root=f.f,old=root.repository.getCharacter;
 const weapon={...inventoryExchangeCatalog('Lantern Office Sidearm'),id:'sidearm',equipped:true,restSelection:{kind:'attack_material',name:'silver'}};
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,proficiency:1,traits:{Finesse:2,Instinct:2},inventory:[weapon]};return pc;};
 const source=await f.authoredSource('pc','I fire my Lantern Office Sidearm at the figure.');
 let draws=0,narrations=0;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>[12,1,6][draws++];
 activate(f,{async generate({context:c}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===weapon.name&&v.parameters.target_ref===f.contact.targetRef);assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Finesse',difficulty:10,stakes:'The attack may hit or miss.'})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='post_roll_consequence'){narrations++;assert.equal(c.committedIntrinsicEffect.attackMaterial,'silver');assert.equal(c.committedIntrinsicEffect.attack.damageType,'magic');return {text:'The silver-loaded shot echoes through the room.',materialClaims:[]};}
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  return {text:'The shot is not yet resolved.',materialClaims:[]};
 }});
 await emit(f,source);assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);assert.match(plan.input.stakes,/counts as silver material/);
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const choice={id:'material-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q);assert.ok(hit);assert.equal(hit.attackMaterial.material,'silver');assert.equal(hit.damageType,'magic');assert.equal(hit.damage.total,13);
 assert.equal(draws,3);assert.equal(narrations,1);
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.equal(draws,3);assert.equal(narrations,1);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
});

test('Authorized Load peer attack retains material and private defense settlement',async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
 const f=await nativeFeatureUseFixture(t,{level:5,pcOnly:true,extraPc}),root=f.f,old=root.repository.getCharacter;
 const weapon={...inventoryExchangeCatalog('Lantern Office Sidearm'),id:'sidearm',equipped:true,restSelection:{kind:'attack_material',name:'silver'}};
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,proficiency:1,traits:{Finesse:2,Instinct:2},inventory:[weapon]};return pc;};
 const source=await f.authoredSource('pc','I fire my Lantern Office Sidearm at the figure.');
 let draws=0,narrations=0;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>[12,1,6][draws++];
 activate(f,{async generate({context:c}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===weapon.name&&v.parameters.target_ref===f.contact.targetRef);assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Finesse',difficulty:10,stakes:'The attack may hit or miss.'})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='post_roll_consequence'){narrations++;assert.equal(c.committedIntrinsicEffect.attackMaterial,'silver');assert.equal(c.committedIntrinsicEffect.attack.damageType,'magic');return {text:'The silver-loaded shot echoes through the room.',materialClaims:[]};}
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  return {text:'The shot is not yet resolved.',materialClaims:[]};
 }});
 await emit(f,source);assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);assert.match(plan.input.stakes,/counts as silver material/);
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const choice={id:'material-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPeerHit('c',q);assert.ok(hit);assert.equal(hit.attackMaterial.material,'silver');assert.equal(hit.damageType,'magic');assert.equal(hit.damage.total,13);
 assert.equal(draws,3);assert.equal(narrations,0);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,0);
 const defense=root.sent.find(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':armor'))));assert.ok(defense);
 const use={...choice,id:'material-peer-defense',channelId:'private-pc2',user:{id:'u2',bot:false},message:defense,customId:defense.components[0].components.find(b=>b.custom_id.endsWith(':armor')).custom_id};
 root.client.emit('interactionCreate',use);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,1);assert.equal(narrations,1);
 f.restart();root.client.emit('interactionCreate',choice);root.client.emit('interactionCreate',use);await root.root.drain();assert.equal(draws,3);assert.equal(narrations,1);assert.deepEqual(f.rules.readPeerHit('c',q),hit);
});
