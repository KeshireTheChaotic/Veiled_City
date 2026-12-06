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
test('NC4 terminal Blaze readback requires exact historical source and does not restore live dispatch',async t=>{
 const {createNativeNoRollAuthority}=await import('../../src/v2/native-no-roll-authority.js');
 const {createNativeActionDispatcher}=await import('../../src/v2/native-action-dispatcher.js');
 const {openTurnStore}=await import('../../src/v2/turn-store.js');
 const {f,source}=await blazePending(t);
 const readActor=(c,a)=>({...f.scenes.readers.readActor(c,a),status:f.actions.readPcLife(c,a).life.status});
 const make=()=>createNativeNoRollAuthority({actionStore:f.actions,authorities:{sourceAuthority:f.sources,gmSourceAuthority:null,readMessage:f.scenes.readers.readMessage,readActor,readActorSnapshot:f.snapshot,check:()=>{}}});
 let authority=make();
 const dispatcher=createNativeActionDispatcher({sourceAuthority:f.sources,authorities:[{authority,receiptPrefix:'pc-no-roll:'}]});
 const option=structuredClone(dispatcher.context(source).operations[0]);option.action.parameters.declaration=source.text;
 assert.throws(()=>dispatcher.propose(source,option),/Native action dispatch source changed/);
 assert.equal(f.actions.readPcLife('c','pc').life.status,'dead');
 const final=f.actions.readIncomingDeathOutcome('c','attack').blazeFinal;
 assert.equal(final.effectsCommitted,true);
 const ref='pc-no-roll:blaze:'+createHash('sha256').update(JSON.stringify([source.campaign,source.id,source.revision])).digest('hex');
 const read=()=>authority.inspect(source,ref);
 const saved=read();
 const scope={campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u'};
 assert.deepEqual(f.sources.inspectReceiptSource(source.id,source.revision,scope).recipientIds,['u']);
 assert.equal(f.sources.revalidate(source),false);
 assert.throws(()=>dispatcher.context(source),/source changed/);
 assert.throws(()=>dispatcher.inspect(source,ref),/source changed/);
 const turn=openTurnStore();t.after(()=>turn.close());
 turn.claim({campaignId:'c',sourceRef:'original-attack',sourceRevision:'1',sceneId:'s'});
 turn.claim({campaignId:'c',sourceRef:source.id,sourceRevision:source.revision,sceneId:'s'});
 assert.equal(turn.isLatestTurn('c','original-attack','s'),false);
 assert.equal(turn.isLatestTurn('c',source.id,'s'),true);
 f.reopen();authority=make();assert.deepEqual(read(),saved);
 assert.deepEqual(f.actions.readIncomingDeathOutcome('c','attack').blazeFinal,final);
 const violations=[];
 for(const [label,attempt] of [['wrong-scene',()=>authority.inspect({...source,scene:'foreign'},ref)],['wrong-owner',()=>authority.inspect({...source,principal:'intruder',recipients:['intruder']},ref)],['widened-audience',()=>authority.inspect({...source,recipients:['u','intruder']},ref)]]){
  try{attempt();violations.push(label);}catch{}
 }
 const msg=f.scenes.readers.readMessage('c','final');
 f.scenes.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'edited-final',records:[{kind:'message',data:{id:'final',campaignId:'c',userId:'u',channelId:'private',deleted:false,text:'A different final action.'},expectedRevision:Number(msg.revision)}]},{check:()=>{}});
 assert.throws(()=>f.sources.inspectReceiptSource(source.id,source.revision,scope),/source required/i);
 try{read();violations.push('edited-source');}catch{}
 assert.deepEqual(f.actions.readIncomingDeathOutcome('c','attack').blazeFinal,final);
 console.log('NC4_BLAZE_BOUNDARY '+JSON.stringify({violations,liveSource:false,originalAttackLatest:false,finalDeclarationLatest:true}));
 assert.deepEqual(violations,[]);
});
