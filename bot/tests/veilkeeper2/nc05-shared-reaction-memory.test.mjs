import {createDiscordGroupReactionOutcomes} from '../../src/v2/discord-group-reaction-outcomes.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {LANES,FLASH} from '../../src/v2/rules/group-feature-rules.js';
import {createDiscordGroupReactionAnnouncements} from '../../src/v2/discord-group-reaction-announcements.js';
import {createDiscordGroupReactionRolls} from '../../src/v2/discord-group-reaction-rolls.js';
import {groupReactionChoiceText} from '../../src/v2/rules/group-reaction-effects.js';
import {createNativeAttackContext} from '../../src/v2/rules/native-attack-context.js';
import {advanceNativeSpotlight} from '../../src/v2/rules/action-roll-settlement.js';
import {DatabaseSync} from 'node:sqlite';
import {createRollStore} from '../../src/v2/rules/roll-store.js';
import {createHash} from 'node:crypto';
import {createSceneSpotlightContext} from '../../src/v2/scene-spotlight-context.js';
async function fixture(t,faces=[1,2],feature=LANES,over={}){
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{generate:()=>({text:'A tall figure waits beside the door. Mira2 stands by the pillar.'}),...over,extraPc,additionalNpcs:[{actorId:'saint',profileRef:feature.slice(0,feature.lastIndexOf(':'))}],pairwiseRanges:[{first:'pc',second:'saint',band:'Close'},{first:'pc2',second:'saint',band:'Far'},{first:'pc2',second:'npc',band:'Close'}]});
 const world=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),scene=f.options.readScene('c','s'),roster=f.rules.readEncounterRoster('c','s',scene.authorityRevision??scene.revision);
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'event-peer-range',sourceRef:world.id,sourceRevision:world.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Close'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const r=f.prepare({atomic:true});await f.publish(r.request);let draws=0;
 const roll=f.rules.rolls.generateOwnerRoll('c',r.request.id,{interactionId:'trigger-cast',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){return faces[draws++];}});
 f.lifecycle.ownerRolled(f.source,r.request.id,roll.id);
 const opts=()=>f.options;
 f.rules.commitActionRoll({campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}});
 const intrinsic=f.rules.commitFeatureCondition(f.source,{campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:5},f.options);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['saint']}));
 for(const actorId of ['pc','pc2'])f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'access-'+actorId,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',actorId,availability:'available',expectedRevision:0},f.options);
 const plan={campaignId:'c',id:'reaction',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',feature,targetActorIds:feature===LANES?['pc','pc2']:['pc']};
 f.rules.prepareGroupReactionPlan(plan,f.options);
 const input={campaignId:'c',planRef:plan.id,requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:intrinsic.actionAfter.revision};
 return {f,opts,plan,input,roll,draws,file:join(f.f.directory,'actions.sqlite')};
}
async function activateReactions(f,input){
 const q=input.requestRef,trigger=f.rules.bindGroupReactionTrigger(input,f.options);
 const paid=await createDiscordGroupReactionAnnouncements({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'}).activate({campaignId:'c',requestRef:q,triggerRef:trigger.id},f.options);
 return {q,trigger,paid};
}
function reactionEvent(f,r,n,interactionId){
 const message=f.f.sent.find(m=>m.id===n.messageId),now=Date.now();
 message.createdTimestamp=now-1000;message.editedTimestamp=null;
 return {id:interactionId,client:f.f.client,guildId:'c',channelId:r.channelId,user:{id:r.ownerUserId,bot:false},createdTimestamp:now,customId:'vk2react:'+r.id,message,isButton:()=>true};
}
async function rollReaction(f,q,actor,faces,{historical=false}={}){
 const observed=new WeakSet(),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:actor},f.options),transport=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:e=>observed.has(e)});
 try{
  const n=await transport.publish('c',r.id,f.options),e=reactionEvent(f,r,n,'reaction-'+r.id);let draws=0;
  const rng=()=>faces[draws++];
  if(historical){
   // Fixture for a previously recorded pre-component-source roll only.
   // No production reaction generation path is allowed to create this record.
   const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'));
   try{
    const old=createRollStore({db,family:'reaction',transact(check,fn){db.exec('BEGIN IMMEDIATE');try{check();const result=fn();check();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}}});
    const choice={interactionId:e.id,campaignId:'c',requestRef:r.id,actorId:actor,ownerUserId:r.ownerUserId,channelId:r.channelId,noticeMessageId:n.messageId},bindingHash=createHash('sha256').update(JSON.stringify([choice,{...r,status:'awaiting_notice'},n])).digest('hex');
    old.generateOwnerRoll('c',r.id,{interactionId:e.id,ownerUserId:r.ownerUserId,bindingHash},{check(){},rng});
   }finally{db.close();}
   return {r,result:f.rules.readGroupReactionRollResult('c',r.id),event:e};
  }
  observed.add(e);const result=await transport.resolve(e,{...f.options,rng});
  assert.equal(draws,2);return {r,result};
 }finally{transport.close();}
}
const effectInput=(r,source=null)=>({campaignId:'c',requestRef:r.id,choiceSourceRef:source?.id??null,choiceSourceRevision:source?.revision??null});

for(const mode of ['positive','ack-revoked','lost-response','before-send','no-witness'])test('NC4 shared reaction candidate '+mode,async t=>{
 const {ChannelType,PermissionFlagsBits:P,PermissionsBitField}=await import('discord.js');
 const quote='Mira stands directly in your line of sight.',visible='Mira is caught in the wall of pressure.',privateText='The pressure surrounds you.',packets=[],recallPackets=[];let peerLook=false;
 const {f,input}=await fixture(t,[1,2],LANES,{generate:async p=>{
  if(p.context.purpose==='post_reaction_consequence')return {text:privateText+'\n\n'+visible,materialClaims:[]};
  if(p.context.purpose==='native_reaction_manifestation'){packets.push(p);return {text:JSON.stringify({decision:'propose',manifestation:mode==='unmatched-text'?'A new unobserved ripple.':visible,observers:[0]})};}if(p.context.purpose==='native_reaction_manifestation_review'){packets.push(p);assert.equal(p.context.candidate,mode==='unmatched-text'?'A new unobserved ripple.':visible);assert.equal(p.context.eventDepictionEstablished,mode==='unmatched-text'?undefined:true);return {text:JSON.stringify({decision:'approve',...(mode==='unmatched-text'?{}:{witnessed:mode==='no-witness'?[]:mode==='forged-witness'?[1]:[0]})})};}
  if(p.context?.purpose==='encounter_adjudication')return {text:JSON.stringify({npcs:[],ranges:[],contacts:[]})};if(p.context?.purpose==='npc_spotlight')return {text:JSON.stringify({move:'pass'})};if(p.context?.utterance==='What was visible at the reaction?')recallPackets.push(p);return {text:'A tall figure waits beside the door.'+(peerLook?'\n\n'+quote:'')};
 }});
 peerLook=true;const observed=await f.observeExtraPc();peerLook=false;const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),offset='A tall figure waits beside the door.\n\n'.length;f.rules.recordTargeting({campaignId:'c',id:'peer-event-sight',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,observerActorId:'pc2',targetActorId:'pc',sense:'sight',availability:'available',expectedRevision:0,description:{sourceRef:observed.source.id,sourceRevision:observed.source.revision,start:offset,end:offset+quote.length}},f.options);
 const party={id:'party',guildId:'c',type:ChannelType.GuildText,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages]),messages:{fetch:async({message})=>f.f.sent.find(m=>m.id===message&&m.channelId==='party')},send:async body=>{const m={...structuredClone(body),id:'notice-'+(f.f.sent.length+1),guildId:'c',channelId:'party',author:{id:'bot',bot:true},webhookId:null,system:false};f.f.sent.push(m);return m;}};
 const fetch=f.f.guild.channels.fetch;f.f.guild.channels.fetch=async(id,...args)=>id==='party'?party:fetch(id,...args);
   if(mode==='extra-recipient'){f.f.members.set('spectator',{id:'spectator',permissions:new PermissionsBitField([]),roles:{cache:new Map()}});f.f.guild.memberCount=f.f.members.size;}
 f.f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'party-setup-N',records:[{kind:'channel',expectedRevision:null,data:{id:'party',campaignId:'c',sceneId:'s',kind:'party',permissionsVerified:true,recipientIds:['u','u2'],writerIds:['u','u2']}}]},{check(){}});
 const {q}=await activateReactions(f,input),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),temp=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false}),n=await temp.publish('c',r.id,f.options);temp.close();
 const sharedRef='reaction-shared-source:'+createHash('sha256').update(JSON.stringify(['c',r.id])).digest('hex');let pause=true;const sendParty=party.send,permissions=party.permissionsFor,fetchParty=f.f.guild.channels.fetch;
 party.send=async body=>{const m=await sendParty(body);if(mode==='lost-response')throw Error('fixture lost send response');if(mode==='ack-revoked')party.permissionsFor=who=>who.id==='u2'?new PermissionsBitField([]):permissions(who);return m;};
 f.f.guild.channels.fetch=async(id,...args)=>{if(mode==='before-send'&&pause&&id==='party'&&f.turns.inspectNative('c',sharedRef)?.status==='draft_saved')throw Error('fixture route unavailable before send');return fetchParty(id,...args);};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,key)&&key!=='close')f.f.repository[key]=value;
 let draws=0;f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>[1,2][draws++];f.restart();
 const e=reactionEvent(f,r,n,'root-witness-N');e.user={id:'u',bot:false};e.isChatInputCommand=()=>false;e.deferReply=async()=>{e.deferred=true;e.ephemeral=true;};e.editReply=async body=>{e.replied=true;f.f.replies.push(body);};e.reply=async body=>f.f.replies.push(body);
 f.f.client.emit('interactionCreate',e);await f.f.root.drain();
 assert.deepEqual(f.f.errors,[]);assert.equal(draws,2);assert.equal(packets.length,2);
 assert.deepEqual(f.f.sent.filter(m=>m.channelId==='party').map(m=>m.content),['positive','lost-response','ack-revoked'].includes(mode)?[visible]:[]);const proposalId='reaction-manifestation:'+createHash('sha256').update(JSON.stringify(r.id)).digest('hex'),proposal=f.f.root.knowledgeStore.proposal('c',proposalId);assert.ok(proposal);assert.equal(proposal.value.manifestation,mode==='unmatched-text'?'A new unobserved ripple.':visible);assert.equal(proposal.reactionWitnessed,false);assert.equal(proposal.publicationAuthority,false);const review=f.f.root.knowledgeStore.proposal('c',proposalId+':review');if(mode==='forged-witness')assert.equal(review,null);else{assert.equal(review.decision,'approve');assert.equal(review.publicationAuthority,false);assert.equal(review.reactionWitnessed,false);}const candidate=f.f.root.knowledgeStore.proposal('c',proposalId+':shared-candidate');if(['positive','lost-response','ack-revoked','before-send'].includes(mode)){assert.ok(candidate);assert.equal(candidate.channelId,'party');assert.deepEqual(candidate.recipientIds,['u','u2']);assert.equal(candidate.textHash,createHash('sha256').update(JSON.stringify(visible)).digest('hex'));assert.equal(candidate.publicationAuthority,false);assert.equal(candidate.knowledgeAuthority,false);assert.equal(candidate.reactionWitnessed,false);assert.doesNotMatch(JSON.stringify(candidate),/The pressure surrounds you/);}else assert.equal(candidate,null);assert.ok(f.f.sent.some(m=>m.channelId==='private'&&m.content.includes(privateText)));assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 const read=()=>f.turns.inspectNative('c',sharedRef);const expected=['positive','lost-response','ack-revoked','before-send'].includes(mode);if(expected){assert.equal(read().status,mode==='positive'?'published':mode==='before-send'?'draft_saved':'publication_uncertain');assert.equal(read().data.draft.text,visible);assert.equal(read().data.draft.audience.source_ref,sharedRef);assert.equal(read().data.draft.delivery.messageId,undefined);assert.equal(f.registry.get(sharedRef),null);assert.throws(()=>f.options.sourceAuthority.inspectReference(sharedRef,read().revision));assert.equal(read().data.draft.nativeReactionReceipt.requestRef,r.id);assert.equal(read().data.draft.receiptDependencies[0].receiptHash,read().revision);}else assert.equal(read(),null);
 if(mode==='no-witness'){
  // Directional sight and a proposed observer do not establish who saw this event.
  assert.deepEqual(proposal.value.observers,[0]);
  assert.deepEqual(review.witnessed,[]);
  const peer=await f.authoredSource('pc2','What was visible at the reaction?');
  f.restart();
  const count=f.f.sent.length;
  f.f.client.emit('interactionCreate',e);
  await f.f.root.drain();
  assert.equal(f.f.sent.length,count);
  assert.equal(draws,2);
  assert.equal(packets.length,2);
  const ev=f.registry.get(peer.id).event;
  f.f.client.emit('messageCreate',{id:ev.messageId,guildId:'c',channelId:'private-pc2',author:{id:'u2',bot:false},content:'What was visible at the reaction?',webhookId:null,system:false});
  await f.f.root.drain();
  assert.deepEqual(f.f.errors,[]);
  assert.equal(read(),null);
  assert.equal(f.f.root.knowledgeStore.proposal('c',proposalId+':shared-candidate'),null);
  assert.equal(f.f.sent.some(m=>m.channelId==='party'),false);
  const store=f.f.root.knowledgeStore;
  assert.equal(store.candidateRefs('c','s').some(id=>store.metadata('c',id).origin?.kind==='native_shared_reaction_statement'),false);
  assert.ok(recallPackets.length);
  const records=recallPackets.at(-1).context.records;
  assert.ok(Array.isArray(records));
  assert.equal(records.some(v=>v.authorship?.kind==='gm_reaction_statement'),false);
  for(const text of [privateText,visible])assert.equal(JSON.stringify(records).includes(text),false);
  return;
 }
 const {createReactionManifestationPlanner}=await import('../../src/v2/native-roll-narration.js'),{createDiscordTurnRunner}=await import('../../src/v2/discord-turn-runner.js'),{createAutonomousPublication}=await import('../../src/v2/autonomous-publication.js'),{createDiscordAudienceReader}=await import('../../src/v2/discord-audience-reader.js'),{readDeliveredNarrative}=await import('../../src/v2/publication-memory.js');
 const sharedRows=()=>f.f.root.knowledgeStore.candidateRefs('c','s').map(id=>f.f.root.knowledgeStore.metadata('c',id)).filter(row=>row.origin?.kind==='native_shared_reaction_statement');assert.equal(sharedRows().length,mode==='positive'?1:0);if(mode==='positive')assert.equal(read().data.sharedMemoryRef,sharedRows()[0].id);pause=false;party.permissionsFor=permissions;const oldPartyCount=f.f.sent.filter(m=>m.channelId==='party').length;f.restart();const audiences=createDiscordAudienceReader({client:f.f.client}),provider={generate(){throw Error('No inference permitted on shared receipt delivery');}},planner=createReactionManifestationPlanner({actionStore:f.rules,knowledgeStore:f.f.root.knowledgeStore,provider,authorities:f.options,witnessContext:{turnStore:f.turns,sceneStore:f.f.root.sceneStore,audiences,readGmRoleId:()=> 'gm'}}),turns=createDiscordTurnRunner({intake:{ingest(){throw Error('No player source may be fabricated');}},provider,turnStore:f.turns,readGmRoleId:()=> 'gm',applicationOptions:{readers:f.f.root.sceneStore.readers,records:f.f.root.knowledgeStore},nativeReceiptPublication:(c,ref,o)=>planner.inspectSharedPublication(c,ref,o)}),publisher=createAutonomousPublication({turns,sceneStore:f.f.root.sceneStore,audiences,readGmRoleId:()=> 'gm',readBotUserId:()=> 'bot',resolveChannel:async(c,id)=>f.f.guild.channels.fetch(id)});
 try{const prepared=await turns.registerReactionPublication('c',r.id);if(mode==='before-send'){assert.ok(prepared.publication);assert.equal((await publisher.publish(prepared.publication.id)).status,'published');}else if(mode==='ack-revoked'){assert.equal(prepared.status,'publication_uncertain');assert.equal(read().data.uncertain.observedParts.length,1);const fetch=party.messages.fetch;party.messages.fetch=async q=>({...await fetch(q),content:'tampered'});await assert.rejects(publisher.reconcile('c',sharedRef),/Exact recorded native narrative readback/);assert.equal(read().status,'publication_uncertain');party.messages.fetch=fetch;assert.equal((await publisher.reconcile('c',sharedRef)).status,'published');}else if(mode==='lost-response'){assert.equal(prepared.status,'publication_uncertain');assert.equal(read().data.uncertain.observedParts.length,0);assert.equal(await publisher.reconcile('c',sharedRef),null);assert.equal(read().status,'publication_uncertain');}else assert.equal(prepared.status,mode==='positive'?'published':'held');assert.equal(f.f.sent.filter(m=>m.channelId==='party').length,oldPartyCount+(mode==='before-send'?1:0));if(['positive','before-send','ack-revoked'].includes(mode)){const proof=readDeliveredNarrative(f.turns,'c',sharedRef);assert.equal(proof.text,visible);assert.deepEqual(proof.audience.recipients,['u','u2']);assert.equal((await turns.registerReactionPublication('c',r.id,{fresh:true})).status,'published');}if(mode==='lost-response')assert.equal((await turns.registerReactionPublication('c',r.id,{fresh:true})).status,'publication_uncertain');}finally{publisher.close();}
 if(mode==='lost-response'){assert.deepEqual(sharedRows(),[]);assert.throws(()=>f.f.root.publicationMemory.capture('c',sharedRef),/Complete native delivered/);}else{const current=f.f.root.publicationMemory;const refs=sharedRows();if(mode==='positive'){assert.equal(refs.length,1);const db=new DatabaseSync(join(f.f.directory,'turns.sqlite'));try{const row=read();delete row.data.sharedMemoryRef;db.prepare('UPDATE vk2_turns SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(row.data),'c',sharedRef);}finally{db.close();}}else assert.equal(refs.length,0);const peer=await f.authoredSource('pc2','What was visible at the reaction?');f.restart();const ev=f.registry.get(peer.id).event;f.f.client.emit('messageCreate',{id:ev.messageId,guildId:'c',channelId:'private-pc2',author:{id:'u2',bot:false},content:'What was visible at the reaction?',webhookId:null,system:false});await f.f.root.drain();assert.deepEqual(f.f.errors,[]);const rows=sharedRows();assert.equal(rows.length,1);const row=rows[0],memory=f.f.root.publicationMemory;assert.equal(read().data.sharedMemoryRef,row.id);assert.equal(memory.validate(row),true);assert.deepEqual(row.recipientIds,['u','u2']);assert.deepEqual(row.knownBy,[]);assert.deepEqual(row.sourceRefs,[]);assert.equal(row.kind,'testimony');assert.equal(f.f.root.knowledgeStore.readText('c',row.id,row.revision).text,visible);assert.deepEqual(memory.capture('c',sharedRef),[row.id]);assert.equal(f.f.root.knowledgeStore.history('c',row.id).length,1);assert.equal(memory.entitled(row,{campaign:'c',recipients:['u3'],actors:['pc3']}),false);assert.equal(memory.entitled(row,{campaign:'c',recipients:['u','u2','u3'],actors:['pc']}),false);for(const patch of [{visibility:'public'},{knownBy:['npc']},{kind:'fact'},{recipientIds:['u','u2','u3']},{contentHash:'0'.repeat(64)},{origin:{...row.origin,candidateRef:'forged'}}])assert.equal(memory.validate({...row,...patch}),false);assert.equal(f.f.root.knowledgeStore.npcKnownRefs('c','s','npc').includes(row.id),false);assert.equal(f.f.root.knowledgeStore.worldRecordRefs('c').includes(row.id),false);const packet=recallPackets.at(-1);assert.ok(packet);const recalled=packet.context.records.find(v=>v.ref===row.id);assert.ok(recalled);assert.equal(recalled.text,visible);assert.deepEqual(recalled.authorship,{kind:'gm_reaction_statement'});assert.doesNotMatch(JSON.stringify(packet.context.records),/The pressure surrounds you/);if(mode==='positive'){const db=new DatabaseSync(join(f.f.directory,'knowledge.sqlite'));try{const p=db.prepare('SELECT data FROM vk2_knowledge_proposals WHERE campaign=? AND id=?').get('c',candidate.id);db.prepare('DELETE FROM vk2_knowledge_proposals WHERE campaign=? AND id=?').run('c',candidate.id);assert.equal(memory.validate(row),false);db.prepare('INSERT INTO vk2_knowledge_proposals VALUES(?,?,?)').run('c',candidate.id,p.data);assert.equal(memory.validate(row),true);}finally{db.close();}}}
 const count=f.f.sent.length;f.f.client.emit('interactionCreate',e);await f.f.root.drain();assert.equal(f.f.sent.length,count);assert.equal(draws,2);assert.equal(packets.length,2);
});
