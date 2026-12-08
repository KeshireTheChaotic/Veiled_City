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
async function blazePending(t){
  const f=fixture(t);await f.stage(f.issue());await f.stage(f.issue('death_choice','blaze_of_glory'));
  f.actions.resolveIncomingDeath('c','attack',{check:()=>{},sourceAuthority:f.sources,readActorSnapshot:f.snapshot});
  assert.equal(f.actions.readIncomingDeathOutcome('c','attack').status,'awaiting_final_action');
  f.scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'final-message',records:[{kind:'message',data:{id:'final',campaignId:'c',userId:'u',channelId:'private',deleted:false,text:'I hurl the lantern into the powder kegs.'}}].map(r=>({...r,expectedRevision:null}))},{check:()=>{}});
  const source=f.sources.authenticate({campaignId:'c',actorId:'pc',messageId:'final',userId:'u'});
  return {f,source,blaze:createBlazeFinalAction({actionStore:f.actions,sourceAuthority:f.sources,readActorSnapshot:f.snapshot})};
}
test('Blaze final action critically succeeds under autonomous AI-GM approval, then the PC dies',async t=>{
  const {f,source,blaze}=await blazePending(t);
  assert.deepEqual(pendingBlaze(f.actions,'c','pc'),{attackRef:'attack'});
  const receipt=blaze.execute(source,'pc','attack',{check:()=>{},declaration:source.text});
  assert.equal(receipt.effectsCommitted,true);assert.equal(receipt.proof.kind,'ordinary_action');assert.equal(receipt.proof.status,'resolved');
  const approval=f.actions.readIncomingBlazeApproval('c','attack'),critical=f.actions.readIncomingBlazeCritical('c','attack');
  assert.equal(approval.status,'consumed');assert.equal(approval.binding.gmApproval.kind,'native_ai_gm_blaze_approval');
  assert.equal(critical.duality,'Critical');assert.equal(critical.rule,'srd_blaze_of_glory');
  const life=f.actions.readPcLife('c','pc').life;assert.equal(life.status,'dead');assert.equal(life.deathState.status,'dead');
  assert.equal(f.actions.readIncomingDeathOutcome('c','attack').status,'resolved');assert.equal(pendingBlaze(f.actions,'c','pc'),null);
  assert.deepEqual(blaze.execute(source,'pc','attack',{check:()=>{},declaration:source.text}),receipt,'replay returns the saved completion without another death or Critical');
});
test('only a character awaiting a Blaze final action may take one',async t=>{
  const f=fixture(t),blaze=createBlazeFinalAction({actionStore:f.actions,sourceAuthority:f.sources,readActorSnapshot:f.snapshot});
  assert.equal(pendingBlaze(f.actions,'c','pc'),null);
  const source=f.sources.authenticate({campaignId:'c',actorId:'pc',messageId:'attempt',userId:'u'});
  assert.throws(()=>blaze.execute(source,'pc','attack',{check:()=>{},declaration:source.text}),/Pending Blaze of Glory final action required/);
  assert.equal(f.actions.readIncomingBlazeCritical('c','attack'),null);
});
test('the no-roll intent path offers only the Blaze final action, commits it once and returns a citable receipt',async t=>{
  const {createNativeNoRollAuthority}=await import('../../src/v2/native-no-roll-authority.js');
  const {f,source}=await blazePending(t);
  const o={sourceAuthority:f.sources,gmSourceAuthority:null,readMessage:f.scenes.readers.readMessage,readActor:(c,a)=>f.sources.readers?.readActor?.(c,a)??{...f.scenes.readers.readActor(c,a),status:f.actions.readPcLife(c,a).life.status},readActorSnapshot:f.snapshot,check:()=>{}};
  const authority=createNativeNoRollAuthority({actionStore:f.actions,authorities:o});
  const ops=authority.context(source).operations;
  assert.deepEqual(ops.map(v=>v.action.kind),['blaze.final_action']);
  const proposal=structuredClone(ops[0]);proposal.action.parameters.declaration=source.text;const receipt=authority.propose(source,proposal);
  assert.equal(receipt.operation,'blaze_final_action');assert.deepEqual(receipt.effects.map(e=>e.kind),['critical_success','death']);
  assert.equal(f.actions.readPcLife('c','pc').life.status,'dead');
  assert.deepEqual(authority.propose(source,proposal),receipt,'replay returns the same receipt');
  assert.deepEqual(authority.inspect(source,receipt.receipt_ref),receipt);
});
// P0-05-H: a crash at any point of the Blaze sequence resumes to exactly one
// approval, one Critical and one death; nothing is redone or doubled.
test('Blaze final action resumes after an interruption at any stage without doubling records',async t=>{
  for(let failAt=1;failAt<=12;failAt++){
    const {f,source,blaze}=await blazePending(t);let calls=0;
    const crash=()=>{if(++calls===failAt)throw new Error('Injected crash');};
    let crashed=false;try{blaze.execute(source,'pc','attack',{check:crash,declaration:source.text});}catch(e){crashed=e.message==='Injected crash';}
    const receipt=blaze.execute(source,'pc','attack',{check:()=>{},declaration:source.text});
    assert.equal(receipt.effectsCommitted,true,'stage '+failAt);assert.equal(f.actions.readPcLife('c','pc').life.status,'dead');
    assert.equal(f.actions.readIncomingBlazeCritical('c','attack').duality,'Critical');
    assert.deepEqual(blaze.execute(source,'pc','attack',{check:()=>{},declaration:source.text}),receipt);
    if(!crashed)break; // every lifecycle stage has been interrupted once
  }
});
