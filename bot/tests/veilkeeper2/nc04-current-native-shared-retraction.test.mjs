import {createDiscordGroupReactionOutcomes} from '../../src/v2/discord-group-reaction-outcomes.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc04-current-native-export-feature-fixture.mjs';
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
 const extraPc={id:"pc:ffa9cb593cf9d8031de41753e81de018c8ec6b24b4365020156e04a335f4f371",guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{level:1,hope:2,generate:()=>({text:'A tall figure waits beside the door. Mira2 stands by the pillar.'}),...over,extraPc,additionalNpcs:[{actorId:'saint',profileRef:feature.slice(0,feature.lastIndexOf(':'))}],pairwiseRanges:[{first:"pc:22d524134b35430a6e29046b61ab497cf132e28db15a24fdbe989b017a9e4016",second:'saint',band:'Close'},{first:"pc:ffa9cb593cf9d8031de41753e81de018c8ec6b24b4365020156e04a335f4f371",second:'saint',band:'Far'},{first:"pc:ffa9cb593cf9d8031de41753e81de018c8ec6b24b4365020156e04a335f4f371",second:'npc',band:'Close'}]});
 const world=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),scene=f.options.readScene('c','s'),roster=f.rules.readEncounterRoster('c','s',scene.authorityRevision??scene.revision);
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'event-peer-range',sourceRef:world.id,sourceRevision:world.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:"pc:22d524134b35430a6e29046b61ab497cf132e28db15a24fdbe989b017a9e4016",second:"pc:ffa9cb593cf9d8031de41753e81de018c8ec6b24b4365020156e04a335f4f371",band:'Close'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const r=f.prepare({atomic:true});await f.publish(r.request);let draws=0;
 const roll=f.rules.rolls.generateOwnerRoll('c',r.request.id,{interactionId:'trigger-cast',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){return faces[draws++];}});
 f.lifecycle.ownerRolled(f.source,r.request.id,roll.id);
 const opts=()=>f.options;
 f.rules.commitActionRoll({campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}});
 const intrinsic=f.rules.commitFeatureCondition(f.source,{campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:5},f.options);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['saint']}));
 for(const actorId of ["pc:22d524134b35430a6e29046b61ab497cf132e28db15a24fdbe989b017a9e4016","pc:ffa9cb593cf9d8031de41753e81de018c8ec6b24b4365020156e04a335f4f371"])f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'access-'+actorId,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',actorId,availability:'available',expectedRevision:0},f.options);
 const plan={campaignId:'c',id:'reaction',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',feature,targetActorIds:feature===LANES?["pc:22d524134b35430a6e29046b61ab497cf132e28db15a24fdbe989b017a9e4016","pc:ffa9cb593cf9d8031de41753e81de018c8ec6b24b4365020156e04a335f4f371"]:["pc:22d524134b35430a6e29046b61ab497cf132e28db15a24fdbe989b017a9e4016"]};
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

for(const retractionMode of ["warm-owner","warm-gm","cold-owner","cold-gm","cold-inflight-owner"].filter(v=>!process.env.VK2_NC4_RETRACTION_CASE||v===process.env.VK2_NC4_RETRACTION_CASE))test('NC4 shared testimony retraction '+retractionMode,async t=>{
 const mode='positive';
 const {ChannelType,PermissionFlagsBits:P,PermissionsBitField}=await import('discord.js');
 const quote='Mira stands directly in your line of sight.',visible='Mira is caught in the wall of pressure.',privateText='The pressure surrounds you.',packets=[],recallPackets=[];let peerLook=false,inferenceCalls=0;
 const {f,input}=await fixture(t,[1,2],LANES,{generate:async p=>{inferenceCalls++;
  if(p.context.purpose==='post_reaction_consequence')return {text:privateText+'\n\n'+visible,materialClaims:[]};
  if(p.context.purpose==='native_reaction_manifestation'){packets.push(p);return {text:JSON.stringify({decision:'propose',manifestation:mode==='unmatched-text'?'A new unobserved ripple.':visible,observers:[0]})};}if(p.context.purpose==='native_reaction_manifestation_review'){packets.push(p);assert.equal(p.context.candidate,mode==='unmatched-text'?'A new unobserved ripple.':visible);assert.equal(p.context.eventDepictionEstablished,mode==='unmatched-text'?undefined:true);return {text:JSON.stringify({decision:'approve',...(mode==='unmatched-text'?{}:{witnessed:mode==='no-witness'?[]:mode==='forged-witness'?[1]:[0]})})};}
  if(p.context?.purpose==='encounter_adjudication')return {text:JSON.stringify({npcs:[],ranges:[],contacts:[]})};if(p.context?.purpose==='npc_spotlight')return {text:JSON.stringify({move:'pass'})};if(p.context?.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};if(p.context?.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};if(p.context?.utterance==='What was visible at the reaction?'||p.context?.utterance==='What happened before?')recallPackets.push(p);return {text:'A tall figure waits beside the door.'+(peerLook?'\n\n'+quote:'')};
 }});
 peerLook=true;const observed=await f.observeExtraPc();peerLook=false;const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),offset='A tall figure waits beside the door.\n\n'.length;f.rules.recordTargeting({campaignId:'c',id:'peer-event-sight',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,observerActorId:"pc:ffa9cb593cf9d8031de41753e81de018c8ec6b24b4365020156e04a335f4f371",targetActorId:"pc:22d524134b35430a6e29046b61ab497cf132e28db15a24fdbe989b017a9e4016",sense:'sight',availability:'available',expectedRevision:0,description:{sourceRef:observed.source.id,sourceRevision:observed.source.revision,start:offset,end:offset+quote.length}},f.options);
 const party={id:'party',guildId:'c',type:ChannelType.GuildText,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages]),messages:{fetch:async({message})=>f.f.sent.find(m=>m.id===message&&m.channelId==='party')},send:async body=>{const m={...structuredClone(body),id:'notice-'+(f.f.sent.length+1),guildId:'c',channelId:'party',author:{id:'bot',bot:true},webhookId:null,system:false};f.f.sent.push(m);return m;}};
 const fetch=f.f.guild.channels.fetch;f.f.guild.channels.fetch=async(id,...args)=>id==='party'?party:fetch(id,...args);
   if(mode==='extra-recipient'){f.f.members.set('spectator',{id:'spectator',permissions:new PermissionsBitField([]),roles:{cache:new Map()}});f.f.guild.memberCount=f.f.members.size;}
 f.f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'party-setup-N',records:[{kind:'channel',expectedRevision:null,data:{id:'party',campaignId:'c',sceneId:'s',kind:'party',permissionsVerified:true,recipientIds:['u','u2'],writerIds:['u','u2']}}]},{check(){}});
 const {q}=await activateReactions(f,input),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:"pc:22d524134b35430a6e29046b61ab497cf132e28db15a24fdbe989b017a9e4016"},f.options),temp=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false}),n=await temp.publish('c',r.id,f.options);temp.close();
 const sharedRef='reaction-shared-source:'+createHash('sha256').update(JSON.stringify(['c',r.id])).digest('hex');let pause=true;const sendParty=party.send,permissions=party.permissionsFor,fetchParty=f.f.guild.channels.fetch;
 party.send=async body=>{const m=await sendParty(body);if(mode==='lost-response')throw Error('fixture lost send response');if(mode==='ack-revoked')party.permissionsFor=who=>who.id==='u2'?new PermissionsBitField([]):permissions(who);return m;};
 f.f.guild.channels.fetch=async(id,...args)=>{if(mode==='before-send'&&pause&&id==='party'&&f.turns.inspectNative('c',sharedRef)?.status==='draft_saved')throw Error('fixture route unavailable before send');return fetchParty(id,...args);};
 assert.equal(f.conditions,f.f.repository);
 let draws=0;f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>[1,2][draws++];f.restart();
 const e=reactionEvent(f,r,n,'root-witness-N');e.user={id:'u',bot:false};e.isChatInputCommand=()=>false;e.deferReply=async()=>{e.deferred=true;e.ephemeral=true;};e.editReply=async body=>{e.replied=true;f.f.replies.push(body);};e.reply=async body=>f.f.replies.push(body);
 f.f.client.emit('interactionCreate',e);await f.f.root.drain();
 assert.deepEqual(f.f.errors,[]);assert.equal(draws,2);assert.equal(packets.length,2);
 assert.deepEqual(f.f.sent.filter(m=>m.channelId==='party').map(m=>m.content),['positive','lost-response','ack-revoked'].includes(mode)?[visible]:[]);const proposalId='reaction-manifestation:'+createHash('sha256').update(JSON.stringify(r.id)).digest('hex'),proposal=f.f.root.knowledgeStore.proposal('c',proposalId);assert.ok(proposal);assert.equal(proposal.value.manifestation,mode==='unmatched-text'?'A new unobserved ripple.':visible);assert.equal(proposal.reactionWitnessed,false);assert.equal(proposal.publicationAuthority,false);const review=f.f.root.knowledgeStore.proposal('c',proposalId+':review');if(mode==='forged-witness')assert.equal(review,null);else{assert.equal(review.decision,'approve');assert.equal(review.publicationAuthority,false);assert.equal(review.reactionWitnessed,false);}const candidate=f.f.root.knowledgeStore.proposal('c',proposalId+':shared-candidate');if(['positive','lost-response','ack-revoked','before-send'].includes(mode)){assert.ok(candidate);assert.equal(candidate.channelId,'party');assert.deepEqual(candidate.recipientIds,['u','u2']);assert.equal(candidate.textHash,createHash('sha256').update(JSON.stringify(visible)).digest('hex'));assert.equal(candidate.publicationAuthority,false);assert.equal(candidate.knowledgeAuthority,false);assert.equal(candidate.reactionWitnessed,false);assert.doesNotMatch(JSON.stringify(candidate),/The pressure surrounds you/);}else assert.equal(candidate,null);assert.ok(f.f.sent.some(m=>m.channelId==='private'&&m.content.includes(privateText)));assert.equal(f.rules.read('c',q).status,'awaiting_consequence');

 const {openNativeCampaignRepository}=await import('../../src/v2/native-campaign-repository.js'),{MessageFlags}=await import('discord.js'),{openInteractionReceipts}=await import('../../src/v2/interaction-receipts.js');
 const root=f.f,repo=root.repository,subject=repo.listCharacters('c','u')[0].id,observer=repo.findExportCharacter('c','Mira2').id,alternate=repo.findExportCharacter('c','Alternate').id,outsider=repo.findExportCharacter('c','Outsider').id;
 const rows=root.root.knowledgeStore.candidateRefs('c','s').map(ref=>root.root.knowledgeStore.metadata('c',ref)).filter(v=>v.origin?.kind==='native_shared_reaction_statement');assert.equal(rows.length,1);
 const record=rows[0];assert.deepEqual(record.viewActorIds,[subject,observer].sort());assert.deepEqual(record.recipientIds,['u','u2']);assert.equal(root.root.knowledgeStore.readText('c',record.id,record.revision).text,visible);
 const life=[subject,observer].map(id=>f.rules.readPcLife('c',id)),committedCalls=inferenceCalls,sentBefore=root.sent.length;
 const {guild,members,client}=root;
 for(const [id,member] of members){member.guild=guild;member.user={id,bot:id==='bot'};}
 for(const id of ['gm-user','u3'])members.set(id,{id,guild,user:{id,bot:false},roles:{cache:new Map(id==='gm-user'?[['gm',{}]]:[])},permissions:new PermissionsBitField([])});
 guild.memberCount=members.size;guild.members.fetch=async({user})=>members.get(user)??null;
 const exportChannel={id:'exports',guildId:'c',type:ChannelType.GuildText,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages])};
 const fetchChannel=guild.channels.fetch;guild.channels.fetch=async id=>id==='exports'?exportChannel:fetchChannel(id);
 const attachments=new Map(),deferred=new Map(),responses=new Map(),receiptStore=openInteractionReceipts(join(root.directory,'interactions.sqlite'));root.exportCleanup.push(()=>receiptStore.close());
 async function issue(id,user,character,{sub='export',format='all',privateDefer=true,lost=false,onUpload=null}={}){
  const event={id,client,guildId:'c',channelId:'exports',user:{id:user,bot:false},createdTimestamp:Date.now(),commandName:'vc-character',deferred:false,replied:false,ephemeral:false,isChatInputCommand:()=>true,isButton:()=>false,options:{getSubcommand:()=>sub,getSubcommandGroup:()=>null,getString:k=>k==='character'?character:k==='format'?format:null},deferReply:async body=>{assert.equal(body.flags,MessageFlags.Ephemeral);event.deferred=true;event.ephemeral=privateDefer;deferred.set(id,(deferred.get(id)??0)+1);},editReply:async body=>{responses.set(id,[...(responses.get(id)??[]),body]);assert.deepEqual(body.allowedMentions,{parse:[]});if(body.files?.length){assert.equal(event.ephemeral,true);assert.ok(!attachments.has(id),'duplicate file response');attachments.set(id,body.files);onUpload?.();}if(lost)throw Error('Synthetic lost export upload');},reply:async body=>{assert.ok(!body.files?.length);}};
  client.emit('interactionCreate',event);await root.root.drain();return attachments.get(id)??[];
 }
 const xml=buf=>{let off=0;while(off+30<buf.length&&buf.readUInt32LE(off)===0x04034b50){assert.equal(buf.readUInt16LE(off+8),0);const size=buf.readUInt32LE(off+18),n=buf.readUInt16LE(off+26),extra=buf.readUInt16LE(off+28),name=buf.subarray(off+30,off+30+n).toString(),start=off+30+n+extra;if(name==='word/document.xml')return buf.subarray(start,start+size).toString('utf8');off=start+size;}throw Error('Missing DOCX document part');};
 const textOf=file=>file.name.endsWith('.docx')?xml(file.attachment):file.attachment.toString('utf8');
 function checkOwner(files,actor,expected,privateExpected=false){
  assert.equal(files.length,3,JSON.stringify(root.errors));assert.equal(new Set(files.map(v=>v.name.split('.').at(-1))).size,3);
  const payload=JSON.parse(textOf(files.find(v=>v.name.endsWith('.json')))),facts=payload.campaign_knowledge.filter(v=>v.key===record.id);assert.equal(facts.length,expected?1:0);
  if(expected){assert.equal(facts[0].content,visible);assert.equal(facts[0].source,'gm_reaction_statement');assert.equal(facts[0].category,'testimony');assert.equal(facts[0].visibility,'character');}
  assert.equal(payload.export_meta.character_id,actor);
  // The affected owner also received a distinct private narration containing the same external words.
  // Retracting shared testimony must not erase independently entitled private history.
  if(privateExpected)assert.ok(payload.campaign_knowledge.some(v=>v.key!==record.id&&v.source==='gm_statement'&&v.content.includes(visible)&&v.content.includes(privateText)),JSON.stringify(payload.campaign_knowledge));
  for(const file of files){const text=textOf(file);assert.equal(text.includes(visible),expected||privateExpected,file.name);if(!privateExpected)assert.ok(!text.includes(privateText),file.name);else if(!expected)assert.equal(text.split(visible).length-1,1,file.name);assert.doesNotMatch(text,/reaction-manifestation:|native_reaction_shared_candidate/);}
  return payload;
 }
 function checkGm(files,expected){assert.equal(files.length,9,JSON.stringify(root.errors));for(const file of files){const text=textOf(file);if(file.name.startsWith('GM_PRIVATE_'))assert.equal(text.includes(visible),expected,file.name);else if(file.name.startsWith('GM_CANON_'))assert.ok(!text.includes(visible));assert.doesNotMatch(text,/reaction-manifestation:|native_reaction_shared_candidate/);}}
 const {openKnowledgeStore}=await import('../../src/v2/knowledge-store.js');
 const writer=openKnowledgeStore(join(root.directory,'knowledge.sqlite'));root.exportCleanup.push(()=>writer.close());
 const cold=retractionMode.startsWith('cold'),gmExport=retractionMode.endsWith('gm'),inflight=retractionMode==='cold-inflight-owner';
 const principal=gmExport?'gm-user':'u2',opts=gmExport?{sub:'export-gm'}:{};
 function coldStart(){
  root.root.close();repo.close();const coldRepo=openNativeCampaignRepository(join(root.directory,'registered-native.sqlite'),{campaignId:'c'});root.exportCleanup.push(()=>coldRepo.close());
  Object.assign(root.rootOptions,{characterRepository:coldRepo,campaignRepository:coldRepo,provider:null,nativeFeatureRollsEnabled:false,directorEnabled:false,privateImportsEnabled:false});
  root.restart();assert.equal(root.root.knowledgeStore,null);assert.equal(root.root.turns,null);assert.equal(root.root.privateHookStore,null);
 }
 if(cold)coldStart();
 const checkFiles=(files,expected)=>gmExport?checkGm(files,expected):checkOwner(files,observer,expected);
 checkFiles(await issue('before-retraction',principal,observer,opts),true);
 assert.equal(receiptStore.read('before-retraction').reply,'delivered');
 let retractions=0;
 function retract(){
  assert.equal(retractions++,0);
  const row=writer.metadata('c',record.id);assert.equal(row.status,'active');assert.equal(row.revision,record.revision);
  const body=writer.readText('c',row.id,row.revision).text;assert.equal(body,visible);
  const result=writer.append({campaignId:'c',id:row.id,expectedRevision:row.revision,evidenceRef:'nc04-export-retraction',metadata:{...row,status:'retracted'},body},{check(){}});
  assert.equal(result.status,'retracted');assert.equal(result.previousRevision,record.revision);
  for(const [user,actor] of [['u',subject],['u2',observer],['u2',alternate],['u3',outsider]])assert.ok(!writer.exportDeliveredRefs('c',user,actor).includes(record.id));
 }
 const fetchMember=guild.members.fetch;let reads=0;
 if(!inflight)guild.members.fetch=async args=>{if(args.user===principal&&++reads===2)retract();return fetchMember(args);};
 const files=await issue('racing-export',principal,observer,{...opts,...(inflight?{lost:true,onUpload:retract}:{})});
 guild.members.fetch=fetchMember;assert.equal(retractions,1);assert.equal(writer.metadata('c',record.id).status,'retracted');
 const receipt=receiptStore.read('racing-export');
 if(inflight){checkFiles(files,true);assert.equal(receipt.processing,'committed');assert.equal(receipt.reply,'uncertain');}
 else{
  assert.equal(reads,2);assert.equal(files.length,0);assert.equal(receipt.processing,'held');assert.equal(receipt.hold,'source');assert.equal(receipt.reply,'delivered');assert.match(root.errors.map(v=>v.message).join('|'),gmExport?/GM export source changed/:/Character export inputs changed/);
  assert.ok(responses.get('racing-export').every(v=>!v.files?.length&&!v.content?.includes(visible)));assert.match(responses.get('racing-export').at(-1).content,/No file was sent/);
 }
 root.errors.length=0;
 if(!cold)coldStart();else root.restart();
 assert.equal(writer.metadata('c',record.id).status,'retracted');assert.equal(root.root.knowledgeStore,null);
 const beforeDuplicate=attachments.size;
 await issue('racing-export',principal,observer,opts);assert.equal(deferred.get('racing-export'),1);assert.equal(attachments.size,beforeDuplicate);assert.deepEqual(receiptStore.read('racing-export'),receipt);
 for(const [id,user,actor] of [['fresh-subject','u',subject],['fresh-observer','u2',observer],['fresh-alternate','u2',alternate],['fresh-outsider','u3',outsider]])checkOwner(await issue(id,user,actor),actor,false,actor===subject);
 checkGm(await issue('fresh-gm','gm-user',observer,{sub:'export-gm'}),false);
 assert.equal((await issue('wrong-owner','u3',observer)).length,0);assert.equal((await issue('wrong-gm','u2',observer,{sub:'export-gm'})).length,0);
 assert.equal(inferenceCalls,committedCalls);assert.equal(root.sent.length,sentBefore);assert.deepEqual([subject,observer].map(id=>root.root.actionStore.readPcLife('c',id)),life);
 assert.equal(writer.metadata('c',record.id).status,'retracted');assert.equal(writer.history('c',record.id).length,2);
 console.log('NC4_RETRACTION '+JSON.stringify({retractionMode,reads,retractions,racingFiles:files.length,receipt:receipt.reply,inferenceDuringExports:inferenceCalls-committedCalls,dice:draws}));
});
