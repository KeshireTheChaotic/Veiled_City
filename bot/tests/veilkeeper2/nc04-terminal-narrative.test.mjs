import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createHash} from 'node:crypto';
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

// The fixture uses the actual source, action, turn and scene stores, not a
// simulated final receipt. Fault injection wraps read-only store results.
test('NC4 committed terminal projection is private, current, read-only, and restart stable',async t=>{
 const {inspectCommittedBlazeNarrative}=await import('../../src/v2/native-blaze-final-action.js');
 const {openTurnStore}=await import('../../src/v2/turn-store.js');
 const {f,source,blaze}=await blazePending(t);
 const scope={campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u'},dir=mkdtempSync(join(tmpdir(),'nc4-terminal-turn-'));
 let turns=openTurnStore(join(dir,'turns.sqlite'));
 t.after(()=>{turns.close();rmSync(dir,{recursive:true,force:true});});
 const deps=()=>({actionStore:f.actions,sourceAuthority:f.sources,sceneStore:f.scenes,turnStore:turns});
 const inspect=(d=deps(),s=scope,m='final')=>inspectCommittedBlazeNarrative(d,s,m);
 const denied=fn=>assert.throws(fn);
 denied(()=>inspect());
 const final=blaze.execute(source,'pc','attack',{check:()=>{},declaration:source.text});
 denied(()=>inspect()); // no claimed turn
 turns.claim({campaignId:'c',sourceRef:source.id,sourceRevision:source.revision,sceneId:'s'});
 const projection=inspect();
 assert.deepEqual(projection.facts,{purpose:'terminal_blaze_consequence',visibility:'recipients',originalDeclaration:source.text,outcome:'Critical',automatic:true,deathCommitted:true});
 assert.deepEqual(projection.recipientIds,['u']);assert.equal(projection.channelId,'private');
 assert.equal(projection.sourceRef,source.id);assert.equal(projection.sourceRevision,source.revision);
 assert.equal(projection.dependency.receiptRef,final.id);
 assert.deepEqual(Object.keys(projection).sort(),['channelId','dependency','facts','recipientIds','sourceRef','sourceRevision','turnStatus']);
 assert.equal(f.sources.revalidate(source),false);
 denied(()=>f.sources.authenticate({campaignId:'c',actorId:'pc',messageId:'final',userId:'u'}));
 for(const [field,value] of [['sceneId','other'],['ownerUserId','intruder'],['actorId','other'],['campaignId','other']])denied(()=>inspect(deps(),{...scope,[field]:value}));
 denied(()=>inspect(deps(),scope,'attempt'));
 for(const [method,mutate] of [
 ['readIncomingBlazeCritical',v=>({...v,total:24})],
 ['readIncomingBlazeCritical',v=>({...v,faces:[12,12]})],
 ['readIncomingBlazeApproval',v=>({...v,status:'approved'})],
 ['readIncomingBlazeApproval',v=>({...v,binding:{...v.binding,ownerUserId:'intruder'}})],
 ['inspectIncomingBlazeAdjudication',v=>({...v,sourceRevision:'wrong'})],
 ['readIncomingDeathOutcome',v=>({...v,blazeFinal:{...v.blazeFinal,proof:{...v.blazeFinal.proof,effectRef:'invented'}}})]
 ]){const d=deps(),read=d.actionStore[method];denied(()=>inspect({...d,actionStore:{...d.actionStore,[method]:(...a)=>mutate(read(...a))}}));}
 f.reopen();turns.close();turns=openTurnStore(join(dir,'turns.sqlite'));
 assert.deepEqual(inspect(),projection);assert.deepEqual(f.actions.readIncomingDeathOutcome('c','attack').blazeFinal,final);
 const msg=f.scenes.readers.readMessage('c','final');
 f.scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'edited-final',records:[{kind:'message',data:{id:'final',campaignId:'c',userId:'u',channelId:'private',deleted:false,text:'A different final action.'},expectedRevision:Number(msg.revision)}]},{check:()=>{}});
 denied(()=>inspect());
 assert.deepEqual(f.actions.readIncomingDeathOutcome('c','attack').blazeFinal,final);
});
test('NC4 terminal continuation does not bypass a later unrelated scene turn or audience drift',async t=>{
 const {inspectCommittedBlazeNarrative}=await import('../../src/v2/native-blaze-final-action.js');
 const {openTurnStore}=await import('../../src/v2/turn-store.js');
 const {f,source,blaze}=await blazePending(t),turns=openTurnStore();
 t.after(()=>turns.close());
 const scope={campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u'},inspect=()=>inspectCommittedBlazeNarrative({actionStore:f.actions,sourceAuthority:f.sources,sceneStore:f.scenes,turnStore:turns},scope,'final');
 turns.claim({campaignId:'c',sourceRef:'original-attack',sourceRevision:'1',sceneId:'s'});
 turns.claim({campaignId:'c',sourceRef:source.id,sourceRevision:source.revision,sceneId:'s'});
 blaze.execute(source,'pc','attack',{check:()=>{},declaration:source.text});
 assert.equal(turns.isLatestTurn('c','original-attack','s'),false);assert.ok(inspect());
 turns.claim({campaignId:'c',sourceRef:'other-scene',sourceRevision:'1',sceneId:'other'});
 assert.ok(inspect());
 turns.claim({campaignId:'c',sourceRef:'new-turn',sourceRevision:'1',sceneId:'s'});
 assert.throws(inspect);
});
test('NC4 terminal projection denies changed private audience and absent owner',async t=>{
 const {inspectCommittedBlazeNarrative}=await import('../../src/v2/native-blaze-final-action.js');
 const {openTurnStore}=await import('../../src/v2/turn-store.js');
 for(const kind of ['channel','scene']){
  const {f,source,blaze}=await blazePending(t),turns=openTurnStore();t.after(()=>turns.close());
  const scope={campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u'},inspect=()=>inspectCommittedBlazeNarrative({actionStore:f.actions,sourceAuthority:f.sources,sceneStore:f.scenes,turnStore:turns},scope,'final');
  turns.claim({campaignId:'c',sourceRef:source.id,sourceRevision:source.revision,sceneId:'s'});blaze.execute(source,'pc','attack',{check:()=>{},declaration:source.text});assert.ok(inspect());
  const prior=kind==='channel'?f.scenes.readers.readChannel('c','private'):f.scenes.readers.readScene('c','s');
  const data=kind==='channel'?{...f.channel,permissionsVerified:false}:{id:'s',campaignId:'c',sessionId:'session',status:'active',participants:[{actorId:'pc',userId:'u',presence:'absent'}]};
  f.scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'changed-'+kind,records:[{kind,data,expectedRevision:Number(prior.revision)}]},{check:()=>{}});
  assert.throws(inspect);
 }
});

test('NC4 native intent retains only the exact approved final-action excerpt from a compound declaration',async t=>{
 const {inspectCommittedBlazeNarrative}=await import('../../src/v2/native-blaze-final-action.js');
 const {createNativeNoRollAuthority}=await import('../../src/v2/native-no-roll-authority.js');
 const {adjudicateNativeIntent}=await import('../../src/v2/native-intent-adjudication.js');
 const {openTurnStore}=await import('../../src/v2/turn-store.js');
 const excerpt='I strike the emergency bell with my fist.',hypothetical='If I survive, I tell them everything.';
 const {f,source,blaze}=await blazePending(t,{text:excerpt+' '+hypothetical}),turns=openTurnStore();
 t.after(()=>turns.close());
 const readActor=(c,a)=>({...f.scenes.readers.readActor(c,a),status:f.actions.readPcLife(c,a).life.status});
 const authority=createNativeNoRollAuthority({actionStore:f.actions,authorities:{sourceAuthority:f.sources,gmSourceAuthority:null,readMessage:f.scenes.readers.readMessage,readActor,readActorSnapshot:f.snapshot,check:()=>{}}});
 const option=structuredClone(authority.context(source).operations[0]);
 assert.throws(()=>authority.propose(source,option),/Exact selected Blaze declaration/);
 option.action.parameters.declaration='I pull a lever.';
 assert.throws(()=>authority.propose(source,option),/Exact selected Blaze declaration/);
 assert.equal(f.actions.readIncomingBlazeApproval('c','attack'),null);
 assert.equal(f.actions.readIncomingBlazeCritical('c','attack'),null);
 turns.claim({campaignId:'c',sourceRef:source.id,sourceRevision:source.revision,sceneId:'s'});
 const result=await adjudicateNativeIntent({source,packet:{visibility:'recipients',records:[]},authority,refresh:async()=>{},validate:()=>assert.ok(f.sources.revalidate(source)),generate:async input=>{
  assert.equal(input.context.utterance,source.text);
  const candidate=input.context.options.find(v=>v.kind==='blaze.final_action');
  return {text:JSON.stringify({decision:'resolve',option:candidate.index,declaration:excerpt,distance:null,bands:[]})};
 },commit:(proposal,decision)=>{assert.equal(proposal.action.parameters.declaration,excerpt);assert.equal(decision.declaration,excerpt);return authority.propose(source,proposal);}});
 assert.equal(result.status,'committed');assert.equal(result.receipt.operation,'blaze_final_action');
 assert.equal(f.actions.readIncomingBlazeApproval('c','attack').binding.action.declaration,excerpt);
 const read=()=>inspectCommittedBlazeNarrative({actionStore:f.actions,sourceAuthority:f.sources,sceneStore:f.scenes,turnStore:turns},{campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u'},'final');
 const facts=read().facts;assert.equal(facts.originalDeclaration,excerpt);assert.ok(!JSON.stringify(facts).includes(hypothetical));
 const final=f.actions.readIncomingDeathOutcome('c','attack').blazeFinal;
 option.action.parameters.declaration=hypothetical;assert.throws(()=>authority.propose(source,option),/Exact saved Blaze declaration/);
 assert.throws(()=>blaze.execute(source,'pc','attack',{check:()=>{},declaration:hypothetical}),/Exact saved Blaze declaration/);
 f.reopen();assert.deepEqual(read().facts,facts);assert.deepEqual(f.actions.readIncomingDeathOutcome('c','attack').blazeFinal,final);
});

test('NC4 saved terminal draft binds exactly to the private final receipt and retains journal status',async t=>{
 const {inspectCommittedBlazeNarrative}=await import('../../src/v2/native-blaze-final-action.js');
 const {openTurnStore}=await import('../../src/v2/turn-store.js');
 for(const mode of ['exact','wrong_receipt','wrong_recipient','ordinary_context']){
  const {f,source,blaze}=await blazePending(t),turns=openTurnStore();t.after(()=>turns.close());
  const scope={campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u'},inspect=()=>inspectCommittedBlazeNarrative({actionStore:f.actions,sourceAuthority:f.sources,sceneStore:f.scenes,turnStore:turns},scope,'final');
  const claim=turns.claim({campaignId:'c',sourceRef:source.id,sourceRevision:source.revision,sceneId:'s'});
  const final=blaze.execute(source,'pc','attack',{check:()=>{},declaration:source.text}),initial=inspect(),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
  assert.equal(initial.turnStatus,'in_progress');
  const audience={campaign:'c',scene:'s',source_ref:source.id,revision:source.revision,recipients:mode==='wrong_recipient'?['u','intruder']:['u']};
  const draft={id:'publication:'+hash([source.id,source.revision]),status:'awaiting_review',sent:false,knowledgeAcknowledged:false,text:'The bell rings.',materialClaims:[],audience,traceId:source.id,contextDependencies:mode==='ordinary_context'?[{records:[]}]:[],receiptDependencies:[mode==='wrong_receipt'?{...initial.dependency,receiptHash:'f'.repeat(64)}:initial.dependency],delivery:{channelId:'private',messageId:'final',mode:'private'}};
  turns.saveDraft(claim,draft,{check:()=>{}});
  if(mode!=='exact'){assert.throws(inspect);continue;}
  const saved=inspect();assert.equal(saved.turnStatus,'draft_saved');assert.deepEqual(saved.dependency,initial.dependency);
  const review={id:draft.id,status:'requires_semantic_review',sent:false,knowledgeAcknowledged:false,candidateText:draft.text,segments:[{id:'segment:'+hash([audience,draft.text,0]),index:0,text:draft.text,status:'screened',issues:[]}],heldCount:0,retiredCount:0};
  const reviewResult=turns.saveReview(claim,review,{check:()=>inspect()});
  turns.beginPublication('c',source.id,{expectedFingerprint:hash(draft),authorization:{authority:'native_ai_gm',kind:'narrative',sourceRef:source.id,sourceRevision:source.revision,traceId:source.id,reviewHash:reviewResult.fingerprint,textHash:hash(draft.text),parts:[draft.text]},check:()=>inspect()});
  assert.equal(inspect().turnStatus,'publishing');turns.recordPublicationPart('c',source.id,{index:0,messageId:'synthetic-delivery'},{check:()=>inspect()});
  turns.finishPublication('c',source.id,{check:()=>inspect()});
  assert.equal(inspect().turnStatus,'published');assert.deepEqual(inspect().dependency,initial.dependency);
  assert.deepEqual(f.actions.readIncomingDeathOutcome('c','attack').blazeFinal,final);
 }
});
