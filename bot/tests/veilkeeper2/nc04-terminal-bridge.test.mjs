import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {createDeathDecisionIngress} from '../../src/v2/rules/death-decision-ingress.js';
import {openDeathPromptStore,deathPromptPayload} from '../../src/v2/death-prompts.js';
import {openComponentDecisionStore} from '../../src/v2/component-decision-store.js';
import {createDiscordDeathDecisions} from '../../src/v2/discord-death-decisions.js';
import {createComponentChoiceSources} from '../../src/v2/component-choice-sources.js';
import {createDiscordDeathDispatcher} from '../../src/v2/discord-death-dispatcher.js';
import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
import {MessageFlags,ChannelType,PermissionsBitField,PermissionFlagsBits as P} from 'discord.js';

import {createDeathInteractionReconciliation} from '../../src/v2/death-interaction-reconciliation.js';
import {createDiscordDeathCommands} from '../../src/v2/discord-death-commands.js';
import {createDiscordInteractionRouter} from '../../src/v2/discord-interaction-router.js';

import {createBlazeFinalAction,pendingBlaze} from '../../src/v2/native-blaze-final-action.js';

// Fixture copied from r3-discord-death-decisions: real scene, source and action stores.
function fixture(t,{features=[]}={}){
  const dir=mkdtempSync(join(tmpdir(),'vk3-death-ingress-')),client=new EventEmitter();client.user={id:'bot'};
  let now=1000,scenes,registry,actions,prompts,decisions,reader,bridge,ingress,sources;
  const check=()=>{},channel={id:'private',campaignId:'c',sceneId:'s',kind:'private',ownerUserId:'u',permissionsVerified:true,recipientIds:['u'],writerIds:['u']};
  let fingerprint='a'.repeat(64),beforeAudience=()=>{};
  const audienceReader={read:async()=>{beforeAudience();return {channelRecord:channel,fingerprint};}};
  const snapshot=()=>{const {life,defenses,hope}=actions.readPcLife('c','pc');return {actorId:'pc',ownerUserId:life.ownerUserId,controlRevision:life.controlRevision,status:life.status,data:{level:life.level,death_state:life.deathState,resources:{hp:defenses.hp,armor:defenses.armorSlots,stress:life.stress,hope:hope.hope,hope_max:hope.cap},features}};};
  function open(){
    scenes=openSceneStore(join(dir,'scenes.sqlite'));registry=openSourceRegistry(join(dir,'sources.sqlite'));actions=openActionStore(join(dir,'actions.sqlite'));prompts=openDeathPromptStore(join(dir,'prompts.sqlite'),{clock:()=>now});decisions=openComponentDecisionStore(join(dir,'decisions.sqlite'));
    sources=createSourceAuthority({...scenes.readers,sourceRegistry:registry,readActor:(c,a)=>{const base=scenes.readers.readActor(c,a);return base?{...base,status:actions.readPcLife(c,a)?.life.status??base.status}:null;}});
    ingress=createDeathDecisionIngress({actionStore:actions,sourceAuthority:sources,readActorSnapshot:snapshot,readDecision:ref=>bridge.readDecision(ref)});
    reader=createDiscordDeathDecisions({client,promptStore:prompts,readTerms:ingress.readTerms,audienceReader,decisionStore:decisions});
    bridge=createComponentChoiceSources({decisionReader:reader,sceneStore:scenes,sourceAuthority:sources,audienceReader});
  }
  function close(){reader.close();decisions.close();prompts.close();actions.close();registry.close();scenes.close();}
  open();t.after(()=>{close();assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));rmSync(dir,{recursive:true,force:true});});
  scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'setup',records:[{kind:'channel',data:channel},{kind:'session',data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',data:{id:'s',campaignId:'c',sessionId:'session',status:'active',participants:[{actorId:'pc',userId:'u',presence:'present'}]}},{kind:'actor',data:{id:'pc',campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:'u',controllerUserId:'u',controlRole:'owner'}},{kind:'message',data:{id:'attempt',campaignId:'c',userId:'u',channelId:'private',deleted:false,text:'My actual attempted action.'}}].map(r=>({...r,expectedRevision:null}))},{check});
  actions.initializePcDefenses({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'1',hp:{current:5,max:6},armorSlots:{current:0,max:3}},{check});actions.initializeHope({campaignId:'c',actorId:'pc',ownerUserId:'u',hope:3,cap:6},{check});actions.initializePcLife({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'1',sourceRef:'profile',sourceRevision:'1',level:2,stress:{current:3,max:6}},{check});
  const original=sources.authenticate({campaignId:'c',actorId:'pc',messageId:'attempt',userId:'u'}),attack={id:'attack',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:'roll',resultHash:'native-hit',termsHash:'native-terms',sourceRef:original.id,sourceRevision:original.revision,damage:10,major:8,severe:16,defenses:{resistance:'none',armorReduction:1,armorAllowed:true}},armor={id:'armor',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:'attack',actorId:'pc',ownerUserId:'u',controlRevision:'1',resultRef:'roll',resultHash:'native-hit',termsHash:'native-terms',sourceRef:original.id,sourceRevision:original.revision,useArmor:false};
  actions.commitIncomingDamage({campaignId:'c',attackRef:'attack',expectedRevision:1},{check,readAttack:()=>attack,readArmorChoice:()=>armor});
  function issue(purpose='death_review',decision='reviewed',deliver=true){
    const terms=ingress.readTerms('c','incoming-death:attack',purpose),p=prompts.issue({terms,channelId:'private',expiresAt:now+60000},{check:()=>assert.deepEqual(ingress.readTerms('c','incoming-death:attack',purpose),terms)});
    if(deliver)prompts.acknowledge(p.id,{check,readDelivery:()=>({status:'delivered',campaignId:'c',channelId:'private',messageId:`notice-${p.id}`,payloadHash:p.payloadHash,recipientIds:['u']})});
    const option=p.options.find(o=>o.decision===decision),interaction={id:`click-${p.id}`,client,isButton:()=>true,user:{id:'u',bot:false},guildId:'c',channelId:'private',message:{id:`notice-${p.id}`,author:{id:'bot',bot:true},...structuredClone(p.payload)},customId:option.customId};
    return {p,interaction,observe:()=>client.emit('interactionCreate',interaction)};
  }
  async function accept(event){event.observe();return reader.accept(event.interaction);}
  async function stage(event){await accept(event);const source=await bridge.ingest(event.interaction.id);return ingress.record(source);}
  return {client,channel,features,snapshot,issue,accept,stage,clock:()=>now,get scenes(){return scenes;},get actions(){return actions;},get reader(){return reader;},get prompts(){return prompts;},get bridge(){return bridge;},get ingress(){return ingress;},get sources(){return sources;},get decisions(){return decisions;},reopen(){close();open();},expire(){now+=60001;},setFingerprint(v){fingerprint=v;},beforeAudience(fn){beforeAudience=fn;}};
}

// P0-02-L: Blaze of Glory final action through the native lifecycle.
async function blazePending(t,{text='I hurl the lantern into the powder kegs.'}={}){
  const f=fixture(t);await f.stage(f.issue());await f.stage(f.issue('death_choice','blaze_of_glory'));
  f.actions.resolveIncomingDeath('c','attack',{check:()=>{},sourceAuthority:f.sources,readActorSnapshot:f.snapshot});
  assert.equal(f.actions.readIncomingDeathOutcome('c','attack').status,'awaiting_final_action');
  f.scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'final-message',records:[{kind:'message',data:{id:'final',campaignId:'c',userId:'u',channelId:'private',deleted:false,text}}].map(r=>({...r,expectedRevision:null}))},{check:()=>{}});
  const source=f.sources.authenticate({campaignId:'c',actorId:'pc',messageId:'final',userId:'u'});
  return {f,source,blaze:createBlazeFinalAction({actionStore:f.actions,sourceAuthority:f.sources,readActorSnapshot:f.snapshot})};
}


// Controlled transport; real source/scene/action/turn SQLite and real runner,
// dispatcher, rehearsal, semantic review and publisher.
for(const mode of ['fresh','never-sent','lost-response','recorded-response','material-hold','provider-failure','edited-source','audience-drift','undrafted','undrafted-edited','undrafted-audience','undrafted-stale','undrafted-lost','undrafted-recorded','undrafted-live'])test('NC4 terminal publication bridge '+mode,async t=>{
 const {createTerminalNarrativeVerifier}=await import('../../src/v2/native-blaze-final-action.js');
 const {createNativeNoRollAuthority}=await import('../../src/v2/native-no-roll-authority.js');
 const {createNativeActionDispatcher}=await import('../../src/v2/native-action-dispatcher.js');
 const {createDiscordTurnRunner}=await import('../../src/v2/discord-turn-runner.js');
 const {createAutonomousPublication}=await import('../../src/v2/autonomous-publication.js');
 const {openTurnStore}=await import('../../src/v2/turn-store.js');
 const {readDeliveredNarrative}=await import('../../src/v2/publication-memory.js');
 const excerpt='I strike the emergency bell with my fist.',remainder='If I survive, I tell them everything.';
 const {f,source}=await blazePending(t,{text:excerpt+' '+remainder}),dir=mkdtempSync(join(tmpdir(),'nc4-terminal-bridge-'));
 let turnStore=openTurnStore(join(dir,'turns.sqlite')),runner,publisher,dispatch,reads=0,intakes=0,model=[],sent=[],changed=false,failedFinish=false;
 const request={guildId:'c',sceneId:'s',actorId:'pc',userId:'u',ownerUserId:'u',channelId:'private',messageId:'final',mode:'private',participantIds:[],gmRoleId:null};
 const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),strip=v=>{const {revision,...data}=v;return data;};
 const audience=()=>({channelRecord:changed&&['audience-drift','undrafted-audience'].includes(mode)?{...f.channel,recipientIds:['u','intruder']}:f.channel,fingerprint:changed&&['audience-drift','undrafted-audience'].includes(mode)?'b'.repeat(64):'a'.repeat(64)});
 const messageReader={read:async()=>{reads++;const a=audience(),messageRecord=strip(f.scenes.readers.readMessage('c','final'));if(changed&&['edited-source','undrafted-edited'].includes(mode))messageRecord.text='A different act.';return {messageRecord,audience:a,fingerprint:hash([messageRecord,a.fingerprint])};}};
 const channel={id:'private',guildId:'c',async send({content}){const m={id:'sent-'+(sent.length+1),guildId:'c',channelId:'private',author:{id:'bot',bot:true},content};sent.push(m);if(['lost-response','undrafted-lost'].includes(mode))throw Error('response lost');return m;},messages:{fetch:async({message})=>sent.find(m=>m.id===message)}};
 const provider={async generate(input){
  model.push(input.context.purpose);
  if(input.context.purpose==='native_intent_adjudication'){
   assert.equal(input.context.utterance,source.text);const option=input.context.options.find(v=>v.kind==='blaze.final_action');assert.ok(option);
   return {text:JSON.stringify({decision:'resolve',option:option.index,declaration:excerpt,distance:null,bands:[]})};
  }
  assert.equal(input.context.purpose,'terminal_blaze_consequence');assert.equal(input.context.originalDeclaration,excerpt);assert.equal(input.context.outcome,'Critical');assert.equal(input.context.deathCommitted,true);assert.equal(input.tools,undefined);assert.ok(!JSON.stringify(input.context).includes(remainder));assert.ok(!f.sources.revalidate(source));
  if(mode==='provider-failure')throw Error('transport unavailable');
  if(['edited-source','audience-drift'].includes(mode))changed=true;
  if(mode==='material-hold')return {text:'You decide to escape.',materialClaims:[{segment:0,kind:'pc_agency',excerpt:'You decide to escape.',receipt:null}]};
  const text='The bell rings. Your character dies.';
  return {text,materialClaims:[{segment:0,kind:'mechanical_result',excerpt:'Your character dies.',receipt:input.context.committedReceipts.find(r=>r.effect==='death')}]};
 }};
 function open(){
  const readActor=(c,a)=>{const base=f.scenes.readers.readActor(c,a);return base?{...base,status:f.actions.readPcLife(c,a)?.life.status??base.status}:null;};
  const authority=createNativeNoRollAuthority({actionStore:f.actions,authorities:{sourceAuthority:f.sources,gmSourceAuthority:null,readMessage:f.scenes.readers.readMessage,readActor,readActorSnapshot:f.snapshot,check:()=>{}}});
  dispatch=createNativeActionDispatcher({sourceAuthority:f.sources,authorities:[{authority,receiptPrefix:'pc-no-roll:'}]});
  const verify=createTerminalNarrativeVerifier({actionStore:f.actions,sourceAuthority:f.sources,sceneStore:f.scenes,turnStore,messageReader,readGmRoleId:()=>null});
  runner=createDiscordTurnRunner({intake:{ingest:async()=>{intakes++;assert.ok(f.sources.revalidate(source),'dead source used for intake');return {campaignId:'c',messageId:'final',actorId:'pc',userId:'u'};}},provider,turnStore,noRollAuthority:authority,terminalReceiptPublication:verify,operationalNotices:true,createAuthority:()=>f.sources,applicationOptions:{readers:{...f.scenes.readers,readActor:(c,a)=>f.scenes.readers.readActor(c,a)},records:{metadata:()=>null,readText:()=>null},actionAuthority:dispatch}});
  publisher=createAutonomousPublication({turns:['recorded-response','undrafted-recorded'].includes(mode)&&!failedFinish?{...runner,finishPublication(){failedFinish=true;throw Error('journal finish interrupted');}}:runner,sceneStore:f.scenes,audiences:{read:async()=>audience()},resolveChannel:async()=>channel,readBotUserId:()=> 'bot'});
 }
 function reopen(){publisher.close();turnStore.close();f.reopen();turnStore=openTurnStore(join(dir,'turns.sqlite'));open();}
 open();t.after(()=>{publisher.close();turnStore.close();rmSync(dir,{recursive:true,force:true});});
 const row=()=>turnStore.inspectNative('c',source.id),life=()=>f.actions.readPcLife('c','pc');
 const actionBefore=life();
 if(['edited-source','audience-drift'].includes(mode)){
  await assert.rejects(()=>runner.respond(request),/Terminal declaration or audience changed/);
  assert.equal(row().status,'in_progress');assert.equal(life().life.status,'dead');assert.equal(sent.length,0);assert.equal(model.length,2);
  reopen();await assert.rejects(()=>runner.respond(request));assert.equal(model.length,2);assert.equal(sent.length,0);return;
 }
 if(mode==='undrafted-live'){
  const existing=turnStore.claim({campaignId:'c',sourceRef:source.id,sourceRevision:source.revision,sceneId:'s'}),saved=row();assert.equal(existing.status,'claimed');
  const response=await runner.respond(request);assert.equal(response.status,'requires_reconciliation');assert.equal(Object.hasOwn(response,'token'),false);assert.deepEqual(row(),saved);assert.deepEqual(life(),actionBefore);assert.equal(model.length,0);assert.equal(sent.length,0);return;
 }
 if(mode.startsWith('undrafted')){
  const journal=new DatabaseSync(join(dir,'turns.sqlite'));
  journal.exec("CREATE TRIGGER nc4_interrupt BEFORE UPDATE ON vk2_turns WHEN NEW.status='draft_saved' BEGIN SELECT RAISE(ABORT,'NC4 interrupted terminal draft'); END");
  try{await assert.rejects(()=>runner.respond(request),/NC4 interrupted terminal draft/);}
  finally{journal.exec('DROP TRIGGER nc4_interrupt');journal.close();}
  const interrupted=row(),committed=life(),death=f.actions.readIncomingDeathOutcome('c','attack'),critical=f.actions.readIncomingBlazeCritical('c','attack'),approval=f.actions.readIncomingBlazeApproval('c','attack'),beforeIntake=intakes;
  assert.equal(interrupted.status,'in_progress');assert.deepEqual(interrupted.data,{sceneId:'s'});assert.equal(committed.life.status,'dead');assert.equal(death.blazeFinal.effectsCommitted,true);assert.equal(critical.total,null);assert.equal(approval.status,'consumed');assert.equal(sent.length,0);assert.equal(model.length,2);assert.equal(f.sources.revalidate(source),false);
  const unchanged=()=>{assert.deepEqual(life(),committed);assert.deepEqual(f.actions.readIncomingDeathOutcome('c','attack'),death);assert.deepEqual(f.actions.readIncomingBlazeCritical('c','attack'),critical);assert.deepEqual(f.actions.readIncomingBlazeApproval('c','attack'),approval);assert.equal(model.length,2);assert.equal(intakes,beforeIntake);};
  reopen();
  if(mode==='undrafted-stale'){
   const newer=turnStore.claim({campaignId:'c',sceneId:'s',sourceRef:'source:competing-native-claim',sourceRevision:'1'});assert.equal(newer.status,'claimed');assert.equal(turnStore.isLatestTurn('c',source.id,'s'),false);
   await assert.rejects(()=>runner.respond(request),/terminal Blaze narrative evidence/);assert.deepEqual(row(),interrupted);assert.equal(sent.length,0);unchanged();return;
  }
  if(['undrafted-edited','undrafted-audience'].includes(mode)){
   changed=true;await assert.rejects(()=>runner.respond(request),/Terminal declaration or audience changed/);assert.deepEqual(row(),interrupted);assert.equal(sent.length,0);unchanged();changed=false;
  }
  const recovered=await runner.respond(request);assert.equal(recovered.terminalReceiptOnly,true);assert.equal(recovered.status,'resumed_never_sent');assert.equal(recovered.metrics.modelCalls,0);assert.equal(row().status,'draft_saved');assert.equal(row().data.draft.operationalNotice,true);assert.equal(row().data.draft.terminalDraftInterrupted,true);assert.equal(row().data.draft.text,"I couldn't finish that narration. Any confirmed dice or resource results still stand.");assert.equal(row().data.draft.nativeTerminalReceipt.actorId,'pc');assert.equal(row().data.draft.receiptDependencies.length,1);assert.deepEqual(row().data.draft.contextDependencies,[]);assert.equal(sent.length,0);unchanged();
  // A second cold restart before sending must reuse this exact saved notice.
  const saved=row();reopen();const resumed=await runner.respond(request);assert.equal(resumed.status,'resumed_never_sent');assert.deepEqual(row(),saved);
  const delivery=await publisher.publish(resumed.publication.id);
  assert.equal(sent.length,1);assert.equal(sent[0].channelId,'private');assert.equal(sent[0].content,saved.data.draft.text);unchanged();
  if(['undrafted-lost','undrafted-recorded'].includes(mode)){
   assert.equal(delivery.status,'publication_uncertain');assert.equal(row().status,'publication_uncertain');reopen();
   const replay=await runner.respond(request);assert.equal(replay.status,'awaiting_revalidation');assert.equal(replay.terminalReceiptOnly,true);
   const outcome=await publisher.reconcile('c',source.id);
   if(mode==='undrafted-lost'){assert.equal(outcome,null);assert.equal(row().status,'publication_uncertain');}
   else{assert.equal(outcome.status,'published_notice');assert.equal(outcome.reconciled,true);assert.equal(row().status,'published');assert.equal(row().data.authorization.kind,'system_notice');}
  }else{assert.equal(delivery.status,'published_notice');assert.equal(row().status,'published');assert.equal(row().data.authorization.kind,'system_notice');}
  const end=row();reopen();const finalReplay=await runner.respond(request);assert.equal(finalReplay.status,end.status==='published'?'published':'awaiting_revalidation');assert.equal(finalReplay.terminalReceiptOnly,true);assert.equal(Boolean(finalReplay.publication),false);assert.deepEqual(row(),end);assert.equal(sent.length,1);unchanged();return;
 }
 const draft=await runner.respond(request);assert.equal(draft.terminalReceiptOnly,true);assert.equal(row().status,'draft_saved');assert.equal(model.length,2);assert.equal(life().life.status,'dead');assert.equal(f.sources.revalidate(source),false);
 assert.equal(Object.hasOwn(row().data.draft,'terminalDraftInterrupted'),false);
 const exact=f.actions.readIncomingDeathOutcome('c','attack').blazeFinal;
 assert.equal(exact.effectsCommitted,true);assert.deepEqual(life().hope,actionBefore.hope);assert.deepEqual(life().defenses,actionBefore.defenses);
 assert.throws(()=>dispatch.context(source),/source changed/);assert.throws(()=>dispatch.commitTerminal(source,{}),/source changed/);
 let id=draft.publication.id;
 if(mode==='never-sent'){const before=intakes;reopen();const resumed=await runner.respond(request);assert.equal(resumed.status,'resumed_never_sent');assert.equal(resumed.terminalReceiptOnly,true);assert.equal(intakes,before);assert.equal(model.length,2);id=resumed.publication.id;}
 const delivery=await publisher.publish(id);
 if(['lost-response','recorded-response'].includes(mode)){
  assert.equal(delivery.status,'publication_uncertain');assert.equal(row().status,'publication_uncertain');assert.equal(sent.length,1);const before=intakes;reopen();
  const retry=await runner.respond(request);assert.equal(retry.status,'awaiting_revalidation');assert.equal(retry.terminalReceiptOnly,true);assert.equal(intakes,before);const result=await publisher.reconcile('c',source.id);
  if(mode==='lost-response'){assert.equal(result,null);assert.equal(row().status,'publication_uncertain');}else{assert.equal(result.status,'published');assert.equal(result.reconciled,true);assert.equal(row().status,'published');}
  assert.equal(model.length,2);assert.equal(sent.length,1);
 }else{
  assert.equal(delivery.status,['material-hold','provider-failure'].includes(mode)?'published_notice':'published');assert.equal(sent.length,1);
  assert.equal(sent[0].content,['material-hold','provider-failure'].includes(mode)?"I couldn't finish that narration. Any confirmed dice or resource results still stand.":'The bell rings. Your character dies.');
  if(delivery.status==='published'){assert.throws(()=>readDeliveredNarrative(turnStore,'c',source.id),/delivery history/);assert.equal(readDeliveredNarrative(turnStore,'c',source.id,{allowReadOnly:true}).terminalReceiptOnly,true);}
  const before=intakes;reopen();const replay=await runner.respond(request);assert.equal(replay.status,'published');assert.equal(replay.terminalReceiptOnly,true);assert.equal(intakes,before);assert.equal(model.length,2);assert.equal(sent.length,1);
 }
 assert.deepEqual(f.actions.readIncomingDeathOutcome('c','attack').blazeFinal,exact);assert.ok(reads>0);
});
