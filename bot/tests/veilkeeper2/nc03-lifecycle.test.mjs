import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {latestEquipmentExpiryEvents} from '../../src/v2/rules/equipment-expiry-events.js';

const campaign = 'campaign';
const attacker = 'attacker';
const defender = 'defender';
const attackerOwner = 'attacker-owner';
const defenderOwner = 'defender-owner';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const identity = (actorId, ownerUserId) => ({campaignId: campaign, actorId, ownerUserId});
const defenses = (actorId, ownerUserId, current) => ({
  ...identity(actorId, ownerUserId), hp: {current, max: 6},
});
const attackerState = current => ({
  life: {...identity(attacker, attackerOwner), stress: {current: 6, max: 6}}, defenses: defenses(attacker, attackerOwner, current),
});

function journal(db) {
  db.exec('CREATE TABLE IF NOT EXISTS vk3_action_events (campaign TEXT, source TEXT, data TEXT, UNIQUE(campaign, source))');
  return {
    add(event) {
      return Number(db.prepare('INSERT INTO vk3_action_events VALUES (?, ?, ?)').run(campaign, event.id, JSON.stringify(event)).lastInsertRowid);
    },
    latest(actor = attacker, owner = attackerOwner) {
      return latestEquipmentExpiryEvents(db, campaign, actor, owner).hpMark;
    },
  };
}

function pcRetaliation({face = 4, hpMarked = 1, actorDamage = 1} = {}) {
  const source = {itemId: 'armor', itemHash: hash('equipped armor'), amount: true};
  const target = {...identity(defender, defenderOwner), hpMarkStress: source};
  const parent = {
    id: 'pc-attack:' + hash('request'), kind: 'native_pc_attack', campaignId: campaign,
    actorId: attacker, requestRef: 'request', peerTarget: target, effectsCommitted: true,
  };
  const attack = {
    id: parent.id, ...identity(defender, defenderOwner), resultRef: parent.id,
    resultHash: hash(parent), termsHash: hash(target),
    retaliation: {requestRef: parent.requestRef, source},
  };
  const receipt = {
    id: 'incoming-damage:' + parent.id, kind: 'incoming_damage',
    request: {campaignId: campaign, attackRef: parent.id}, attack, ownerChoice: {useArmor: false},
    before: defenses(defender, defenderOwner, 0), after: defenses(defender, defenderOwner, actorDamage),
    outcome: {
      effectsCommitted: true, hpMarks: actorDamage,
      retaliationRoll: {
        source, face, sides: 4, hpMarks: actorDamage, hpMarked, stressMarked: 0,
        before: attackerState(2), after: attackerState(2 + hpMarked),
      },
    },
  };
  function claim() {
    return {
      id: 'incoming-armor-draw:' + hash(parent.id), kind: 'native_incoming_armor_draw',
      campaignId: campaign, attackRef: parent.id, status: 'recorded', sides: 4, face,
      attackerHash: hash(receipt.outcome.retaliationRoll.before), receiptHash: hash(receipt),
      fingerprint: hash([receipt.request, attack, receipt.ownerChoice, receipt.before]),
    };
  }
  return {parent, receipt, claim};
}

test('committed peer retaliation expires only the qualifying attacker and defender effects', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const events = journal(db);
  const {parent, receipt, claim} = pcRetaliation();
  const earlier = events.add({
    id: 'earlier-stress-overflow', kind: 'native_action_success_stress', ...identity(attacker, attackerOwner),
    effectsCommitted: true, before: attackerState(1), after: attackerState(2),
  });
  events.add(parent);
  events.add(claim());
  assert.equal(events.latest(), earlier);
  const hit = events.add(receipt);
  assert.equal(events.latest(), hit);
  assert.equal(events.latest(defender, defenderOwner), hit);
  assert.equal(events.latest(attacker, defenderOwner), 0);
  assert.equal(events.latest('other-actor', attackerOwner), 0);
  const later = events.add({
    id: 'later-stress-overflow', kind: 'native_action_success_stress', ...identity(attacker, attackerOwner),
    effectsCommitted: true, before: attackerState(3), after: attackerState(4),
  });
  assert.equal(events.latest(), later);
});

test('a retaliation with no committed attacker HP mark leaves their expiry unchanged', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const events = journal(db);
  const {parent, receipt, claim} = pcRetaliation({face: 1, hpMarked: 0});
  events.add(parent);
  events.add(claim());
  const hit = events.add(receipt);
  assert.equal(events.latest(), 0);
  assert.equal(events.latest(defender, defenderOwner), hit);
});

test('nested HP expiry requires the recorded draw and the exact hit and owner ancestry', async t => {
  for (const [label, changeReceipt, changeDraw] of [
    ['changed draw hash', null, draw => { draw.receiptHash = hash('different receipt'); }],
    ['unrecorded draw', null, draw => { draw.status = 'claimed'; }],
    ['wrong committed attacker', ({parent}) => { parent.actorId = 'other-actor'; }],
    ['changed owner on the after frame', ({receipt}) => {
      receipt.outcome.retaliationRoll.after.defenses.ownerUserId = defenderOwner;
    }],
    ['no attacker HP delta', ({receipt}) => { receipt.outcome.retaliationRoll.after = attackerState(2); }],
    ['available Stress cannot overflow', ({receipt}) => {
      receipt.outcome.retaliationRoll.before.life.stress.current = 0;
      receipt.outcome.retaliationRoll.after.life.stress.current = 0;
    }],
    ['overflow cannot also mark Stress', ({receipt}) => {
      receipt.outcome.retaliationRoll.stressMarked = 1;
    }],
    ['forged HP capacity', ({receipt}) => {
      receipt.outcome.retaliationRoll.after.defenses.hp.max = 7;
    }],
  ]) {
    await t.test(label, () => {
      const db = new DatabaseSync(':memory:');
      try {
        const events = journal(db);
        const record = pcRetaliation();
        changeReceipt?.(record);
        const draw = record.claim();
        changeDraw?.(draw);
        events.add(record.parent);
        events.add(draw);
        events.add(record.receipt);
        assert.throws(() => events.latest(), /Exact committed owner HP-mark event required/);
        assert.ok(events.latest(defender, defenderOwner) > 0);
      } finally {
        db.close();
      }
    });
  }
});

test('rollbacks leave the mark absent and cold readers reuse committed receipt ordering', t => {
  const directory = mkdtempSync(join(tmpdir(), 'nc3-expiry-'));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  const file = join(directory, 'journal.sqlite');
  const first = new DatabaseSync(file);
  let mark;
  try {
    const events = journal(first);
    const {parent, receipt, claim} = pcRetaliation();
    events.add(parent);
    first.exec('BEGIN');
    events.add(claim());
    events.add(receipt);
    first.exec('ROLLBACK');
    assert.equal(events.latest(), 0);
    events.add(claim());
    mark = events.add(receipt);
    assert.equal(events.latest(), mark);
  } finally {
    first.close();
  }
  const reopened = new DatabaseSync(file);
  try {
    assert.equal(journal(reopened).latest(), mark);
  } finally {
    reopened.close();
  }
});

 async function registeredAttack(t,f,inventory,{targetId='npc',peer=false,faces=[12,1,5],requestExtras={},reviewDecision=null,inspectReview=null,travel=null,pull=false,rollbackActivation=null,retryAfterRollback=false}={}){
 const root=f.f;
 const {sheetWeapons}=await import('../../src/v2/rules/pc-attack.js');
 const {createOwnerRollController}=await import('../../src/v2/rules/owner-roll-controller.js');
 const {createRollActionLifecycle}=await import('../../src/v2/rules/roll-action-lifecycle.js');
 const {createDiscordRollNotices}=await import('../../src/v2/discord-roll-notices.js');
 const {createDiscordOwnerRollChoices}=await import('../../src/v2/discord-owner-roll-choices.js');
 const {openComponentDecisionStore}=await import('../../src/v2/component-decision-store.js');
  const s=await f.authoredSource('pc',travel?(travel.after?'I attack the figure, then step back.':'I close to the figure, then attack.'):'I attack the figure.'),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
  const range=f.rules.inspectEncounterRange('c','s','pc',targetId,f.options),request={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:s.id,sourceRevision:s.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll',npcId:targetId,expectedRangeHash:hash(range),weapon:sheetWeapons({inventory})[0],...(peer?{peerTargetRef:f.contact.targetRef}:{}),...requestExtras};
  if(pull)request.forcedMovement={updates:[{actorId:'pc',band:'Melee',expectedRangeHash:hash(range)}]};
  let movement=null,projected;
  if(travel){
   const {campaignId,sceneId,actorId,sourceRef,sourceRevision,gmSourceRef,gmSourceRevision,resolution}=request;
   movement={campaignId,sceneId,actorId,sourceRef,sourceRevision,gmSourceRef,gmSourceRevision,resolution,distance:'Very Close',updates:[{npcId:targetId,band:travel.band,expectedRangeHash:hash(range)}]};
   if(!travel.after){projected=f.rules.previewNativePcMovement(movement,f.options).after;request.expectedRangeHash=hash(projected[0]);if(pull)request.forcedMovement.updates[0].expectedRangeHash=hash(projected[0]);}
  }
  const preview=f.rules.previewPcAttack(request,f.options,undefined,projected),input={declaration:s.text,difficulty:preview.difficulty,trait:preview.trait,stakes:'On success, resolve the attack. On failure, the attempt remains unresolved.',effect:{kind:'attack',request,...(movement?{movement,...(travel.after?{movementAfter:true,...(travel.hitBand?{movementHitBands:[travel.hitBand]}:{})}:{})}:{})}};
  const p=f.rules.prepareNativeOwnerActionRollPlan(input,f.options),q=p.prospectiveRequest.id;let draws=0,choices,reviewInteraction=null;
  const decisions=openComponentDecisionStore(),seen=new WeakSet();t.after(()=>{choices?.close();decisions.close();});
  const options=()=>({...f.options,readOwnerRollChoice:id=>choices?.readRecorded(id),rng:()=>faces[draws++]});
  f.rules.activateNativeOwnerActionRoll('c',s.id,options());
  const ports=f.rules.nativeOwnerActionRollPorts('c',q,options()),notices=createDiscordRollNotices({client:root.client,sceneStore:root.root.sceneStore,sourceAuthority:f.options.sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation});
  choices=createDiscordOwnerRollChoices({client:root.client,sceneStore:root.root.sceneStore,sourceAuthority:f.options.sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation,notices,decisionStore:decisions,clock:()=>30000,wasObserved:e=>seen.has(e),rebindRequest:()=>f.rules.inspectNativeOwnerActionRollBinding('c',q,options())});
  const lifecycle=createRollActionLifecycle({sourceAuthority:f.options.sourceAuthority,preparation:ports.preparation,rollStore:f.rules.rolls,actionStore:f.rules,ownerInspector:ports.ownerInspector});
  const controller=createOwnerRollController({actionStore:f.rules,sourceAuthority:f.options.sourceAuthority,preparation:ports.preparation,lifecycle,ownerInspector:ports.ownerInspector,notices,choices,featureOptions:{...f.options,readRollReviewInteraction:id=>reviewInteraction?.binding.id===id?reviewInteraction:null},rng:options().rng});
  await controller.publish('c',q);root.sent.at(-1).createdTimestamp=10000;
  const e={id:'registered-lifecycle-attack',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:20000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'resolve',getString:()=>q}};
  seen.add(e);await assert.rejects(controller.resolve(e),/GM roll arbitration/);
  f.rules.recordGmRollPass(gm,{campaignId:'c',requestRef:q},f.options);
  const recorded=choices.readRecorded(e.id);
  if(rollbackActivation){
   const snapshot=()=>({life:f.rules.readPcLife('c','pc'),fear:f.rules.fear.readPool('c'),action:f.rules.read('c',q),request:f.rules.rolls.readRequest('c',q),range:f.rules.inspectEncounterRange('c','s','pc',targetId,f.options),activation:f.rules.inspectWeaponActivation('c','pc',request.weapon,rollbackActivation,f.options),attempt:f.rules.rolls.readDiceAttempt('c',q),result:f.rules.rolls.readResultForRequest('c',q),attack:f.rules.readPcAttack('c',q),cost:f.rules.readPcAttackCost('c',q),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),movement:f.rules.readNativePcNoRoll('c',s.id),notice:f.rules.rolls.readReviewNotice('c',q,'success_cost'),sent:root.sent.length});
   const before=snapshot();assert.equal(before.attempt,null);assert.equal(before.activation.used,0);let faults=0;
   const faultOptions={...options(),check(){
    f.options.check();
    const attempt=f.rules.rolls.readDiceAttempt('c',q);
    if(attempt?.status==='claimed'){
     faults++;assert.equal(draws,0);assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',request.weapon,rollbackActivation,f.options),/limit reached/);
     throw Error('NC3 injected post-claim authority failure');
    }
   }};
   assert.throws(()=>f.rules.drawNativeOwnerActionRoll('c',q,recorded,faultOptions),/NC3 injected post-claim authority failure/);
   assert.equal(faults,1);assert.equal(draws,0);assert.deepEqual(snapshot(),before);
   if(!retryAfterRollback){f.restart();assert.deepEqual(snapshot(),before);return q;}
  }
  f.rules.drawNativeOwnerActionRoll('c',q,recorded,options());
  const recoveryBinding={id:e.id,campaignId:'c',sceneId:'s',requestRef:q,actorId:'pc',principal:'u',channelId:'private'};
  let projection=await controller.resumeRecorded(recoveryBinding);
  if(reviewDecision!==null){
   assert.equal(projection.status,'awaiting_owner_roll_review');
   const review=f.rules.rolls.readReviewNotice('c',q,'success_cost'),message=root.sent.find(m=>m.id===review?.messageId);
   assert.ok(message);assert.equal(f.rules.readPcAttack('c',q),null);
   inspectReview?.({q,review,message,draws});
   message.createdTimestamp=25000;
   const event={id:'registered-lifecycle-review',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId:'vk2rr:'+reviewDecision+':'+q,isButton:()=>true,createdTimestamp:26000};
   const binding={id:event.id,kind:'discord_command',campaignId:'c',sceneId:'s',actorId:'pc',principal:'u',channelId:'private',requestRef:q,commandHash:hash(['button','review',q,event.createdTimestamp,message.id,reviewDecision])};
   reviewInteraction={ack:'deferred',processing:'pending',binding,bindingHash:hash(binding)};
   projection=await controller.resolveReview(event,binding,{decision:reviewDecision,check(){}});
   assert.deepEqual(controller.recoverCommitted(recoveryBinding).result,projection);
  }

 assert.equal(draws,faces.length);return q;
}

// SRD 2.0 pp. 50, 74, 83: registered peer retaliation must expire a
 // previously activated Vigilance dose only on a committed HP mark.
test('registered owner potion and peer retaliation share the committed HP expiry boundary', async t => {
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 for(const [stressMarked,face] of [[6,4],[6,1],[0,4]]) await t.test('Stress '+stressMarked+', d4 '+face,async t=>{
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:8,traits:{Instinct:2},inventory:[{id:'retaliation-armor',name:'Circle-Forged Dreadplate',category:'armor',tier:4,equipped:true}],resources:{hp:{current:0,max:6},armor:{current:0,max:6},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:22,severe:46}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked,hpMarked:2,hope:3}),root=f.f;
  const inventory=[{id:'peer-pistol',name:'Test Pistol',equipped:true,trait:'Instinct',range:'Close',damage_die:8,damage_modifier:3,damage_type:'physical',hands:1,weapon_slot:'primary'},{id:'vigilance',name:'Potion of Vigilance',category:'consumable',quantity:1}];
  const old=root.repository.getCharacter;
  root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,evasion:10};return pc;};
  for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
  const potion=await f.authoredSource('pc','I drink my Potion of Vigilance.');
  root.rootOptions.nativeFeatureRollsEnabled=true;
  root.rootOptions.provider={async generate({context,history}){
   if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
   if(context.purpose==='native_environmental_equipment')return {text:'{"events":[],"applications":[]}'};
   if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
   if(history.length===1){const {reason,...proposal}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item==='vigilance');proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:potion.text};return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};}
   return {text:'The potion is ready.',materialClaims:[]};
  }};
  f.restart();
  const origin=f.options.sourceAuthority.eventForReference(potion.id),start=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:potion.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
  const notice=root.sent.slice(start).find(m=>m.content?.startsWith('Use one Potion of Vigilance?'));assert.ok(notice);
  const choice={id:'vigilance-confirm',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
  const snapshot=()=>f.options.readActorSnapshot('c','pc').data;
  const current=()=>f.rules.readEquipmentUseHistory('c','pc','s','u','1').find(v=>v.name==='Potion of Vigilance').status;
  assert.equal(snapshot().evasion,11);assert.equal(current(),'active_fictional_permission');
  const q=await registeredAttack(t,f,inventory,{targetId:'pc2',peer:true,faces:[12,1,4]});
  const hit=f.rules.readPeerHit('c',q);assert.ok(hit.peerTarget.hpMarkStress);assert.equal(snapshot().evasion,11);
  let retaliationDraws=0;root.rootOptions.rng=sides=>{assert.equal(sides,4);retaliationDraws++;return face;};f.restart();
  const defense=await root.root.fearDefense.presentPeer('c',q),message=root.sent.find(m=>m.id===defense.messageId),button=message.components[0].components.find(b=>b.custom_id.endsWith(':noarmor'));
  const event={id:'vigilance-defense',client:root.client,guildId:'c',channelId:'private-pc2',user:{id:'u2',bot:false},message,customId:button.custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async body=>root.replies.push(body),reply:async body=>root.replies.push(body)};
  root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);
  const receipt=f.rules.readIncomingDamage('c',hit.id),marked=stressMarked===6&&face===4;
  assert.equal(receipt.outcome.retaliationRoll.hpMarked,Number(marked));assert.equal(retaliationDraws,1);
  assert.equal(snapshot().evasion,marked?10:11);assert.equal(current(),marked?'use_recorded_not_current_effect':'active_fictional_permission');
  f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(retaliationDraws,1);
  assert.equal(snapshot().evasion,marked?10:11);assert.equal(current(),marked?'use_recorded_not_current_effect':'active_fictional_permission');
 });
});

 // M.03.18: House ADVERSARY_COMPENDIUM.md, Executioner / No Appeal.
 // Actual temporary clearance can trigger the reaction even in a bundled
 // spotlight. Existing current geometry must still qualify the reaction.
async function exerciseNpcClearTravel(t,{terminalFault=false,passOnly=false}={}){
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:ritual-enforcement-team',additionalNpcs:[{actorId:'executioner',profileRef:'adversary:pale-court-executioner'}],pairwiseRanges:[{first:'pc',second:'executioner',band:'Close'},{first:'npc',second:'executioner',band:'Close'}]}),root=f.f;
 f.observeTarget('executioner');
 const inventory=[{id:'condition-weapon',name:'Rime Scepter',trait:'Knowledge',range:'Close',damage_die:8,damage_modifier:6,damage_type:'magic',equipped:true,tier:3,hands:1,weapon_slot:'primary'}],old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Knowledge:2},evasion:12,thresholds:{major:5,severe:10}};return pc;};
 await registeredAttack(t,f,inventory);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const condition=f.rules.readNativeNpcConditionWindow('c','npc').conditions[0],move='after_clear:npc:'+condition.id+':Very Close';
 const fear=f.rules.fear.readPool('c').amount,stress=f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,spot=f.rules.readSpotlightCount('c','encounter','executioner');
 let draws=0,reactions=0,clearSelections=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{draws++;throw Error('No dice for clearance or No Appeal');};
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(c.purpose==='npc_spotlight'){
   if(c.options.includes(move)){clearSelections++;return {text:JSON.stringify({move,distance:'Very Close',bands:[{actorId:'executioner',band:'Close'}]})};}
   const reaction=c.options.find(v=>v.startsWith('condition_reaction:executioner:'));
   if(!reaction)return {text:'{"move":"pass"}'};
   reactions++;
   assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions[0].status,'cleared');
   assert.equal(f.rules.inspectEncounterRange('c','s','npc','pc',f.options).band,'Close','immediate reaction precedes voluntary travel');
   if(terminalFault){
    const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path'),db=new DatabaseSync(join(root.directory,'actions.sqlite'));
    try{db.exec("CREATE TRIGGER nc3_npc_clear_terminal_fault BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'npc-post-clear-terminal:%' BEGIN SELECT RAISE(ABORT,'NC3 NPC staged terminal write fault'); END;");}finally{db.close();}
    return {text:'{"move":"pass"}'};
   }
   if(passOnly)return {text:'{"move":"pass"}'};
   return {text:JSON.stringify({move:reaction,distance:'Very Close',bands:[{actorId:'pc',band:'Close'}]})};
  }
  return {text:'The tall figure struggles against the ice.',materialClaims:[]};
 }};
 f.restart();const source=await f.authoredSource('pc','I watch the frozen figure.'),origin=f.options.sourceAuthority.eventForReference(source.id);
 const message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.client.emit('messageCreate',message);await root.root.drain();if(!terminalFault)assert.deepEqual(root.errors,[]);
 const cleared=f.rules.readNativeNpcConditionWindow('c','npc').conditions[0];
 assert.equal(cleared.status,'cleared');
 assert.equal(draws,0);assert.equal(f.rules.fear.readPool('c').amount,fear-1);
 assert.equal(reactions,1,'bundled clearance must not suppress an otherwise eligible immediate reaction');
 const ref='npc-condition-reaction:'+hash([cleared.clearRef,'executioner','adversary:pale-court-executioner:no-appeal']),receipt=f.rules.readNpcSpotlightMovement('c',ref);
 if(terminalFault||passOnly){
  const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path');
  const q='npc-clear:'+hash(['c',source.id,source.revision,condition.id]),clear=f.rules.readNpcTemporaryConditionClear('c',q),stage=f.rules.readNpcClearMovementPlan('c',q),attempt='npc-spotlight:'+hash(['c',source.id,source.revision,clear.id]),originAttempt='npc-spotlight:'+hash(['c',source.id,source.revision]);
  assert.ok(clear);assert.equal(cleared.clearRef,clear.id);assert.ok(stage);assert.equal(stage.clearRef,clear.id);assert.equal(stage.clearHash,hash(clear));assert.equal(stage.effectsCommitted,false);
  const journal=()=>{const db=new DatabaseSync(join(root.directory,'actions.sqlite'),{readOnly:true});try{return db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND source IN (?,?) ORDER BY rowid").all('c','npc-post-clear-resolution:'+hash(q),'npc-post-clear-terminal:'+hash(q));}finally{db.close();}};
  const snapshot=()=>({clear:f.rules.readNpcTemporaryConditionClear('c',q),stage:f.rules.readNpcClearMovementPlan('c',q),journal:journal(),move:f.rules.readNpcSpotlightMovement('c',q),reaction:f.rules.readNpcSpotlightMovement('c',ref),condition:f.rules.readNativeNpcConditionWindow('c','npc'),ranges:[['npc','pc'],['npc','executioner'],['pc','executioner']].map(([a,b])=>f.rules.inspectEncounterRange('c','s',a,b,f.options)),life:f.rules.readPcLife('c','pc'),fear:f.rules.fear.readPool('c'),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),spot:f.rules.readSpotlightCount('c','encounter','executioner'),clearingSpot:f.rules.readSpotlightCount('c','encounter','npc'),op:root.root.knowledgeStore.proposal('c',attempt),pass:root.root.knowledgeStore.proposal('c',attempt+':decision'),notice:root.root.knowledgeStore.proposal('c',originAttempt+':notice'),delivery:root.root.knowledgeStore.proposal('c',originAttempt+':notice:response')});
  const held=snapshot();
  if(passOnly){
   assert.equal(held.journal.length,2);const [resolution,terminal]=held.journal.map(v=>JSON.parse(v.data));
   assert.equal(held.pass.move,'pass');assert.equal(resolution.move,'pass');assert.equal(resolution.planHash,hash(stage));assert.equal(resolution.decisionHash,hash(held.pass));assert.equal(resolution.reactionRef,null);
   assert.ok(held.move);assert.equal(terminal.effectsCommitted,true);assert.equal(terminal.resolutionHash,hash(resolution));assert.equal(terminal.movementRef,held.move.id);assert.equal(terminal.movementHash,hash(held.move));assert.equal(terminal.band,'Very Close');assert.equal(terminal.reason,null);
   assert.equal(held.reaction,null);assert.equal(held.ranges[0].band,'Very Close');assert.equal(held.ranges[1].band,'Close');assert.equal(held.ranges[2].band,'Close');assert.equal(held.npc.stress.current,stress);assert.deepEqual(held.spot,spot);assert.equal(held.clearingSpot.count,1);assert.equal(clearSelections,1);assert.equal(reactions,1);assert.equal(draws,0);
   const notices=root.sent.filter(m=>m.content?.includes('overcomes the temporary Restrained condition'));assert.equal(notices.length,1);assert.doesNotMatch(notices[0].content,/It moves|Very Close/);
   assert.equal(root.sent.filter(m=>m.content?.includes('moves to Very Close range.')).length,1);
   const sent=root.sent.length,replies=root.replies.length;f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snapshot(),held);assert.equal(clearSelections,1);assert.equal(reactions,1);assert.equal(draws,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies);
   return;
  }
  assert.match(root.errors.map(v=>v.message).join(' '),/NC3 NPC staged terminal write fault/);assert.deepEqual(held.journal,[]);assert.equal(held.move,null);assert.equal(held.reaction,null);assert.ok(held.op);assert.equal(held.pass.move,'pass');assert.equal(held.notice.receiptRef,clear.id);assert.equal(held.notice.planHash,hash(stage));assert.ok(held.delivery.messageId);
  assert.equal(held.npc.stress.current,stress);assert.deepEqual(held.spot,spot);assert.equal(held.clearingSpot.count,1);assert.ok(held.ranges.every(r=>r.band==='Close'));assert.equal(clearSelections,1);assert.equal(reactions,1);assert.equal(draws,0);
  const notices=()=>root.sent.filter(m=>m.content?.includes('overcomes the temporary Restrained condition'));assert.equal(notices().length,1);assert.doesNotMatch(notices()[0].content,/It moves|Very Close/);
  const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{db.exec('DROP TRIGGER nc3_npc_clear_terminal_fault');}finally{db.close();}
  const sent=root.sent.length,replies=root.replies.length;root.errors.length=0;
  f.restart();assert.deepEqual(snapshot(),held);root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
  // Adopted runtime (NC5 saved-pass recovery): once the fault is removed, a
  // cold duplicate completes the exact recorded pass exactly once, with no
  // new inference, reaction, dice, Stress or second clearance notice.
  const recovered=snapshot(),[resolution,terminal]=recovered.journal.map(v=>JSON.parse(v.data));
  assert.equal(recovered.journal.length,2);assert.equal(resolution.move,'pass');assert.equal(resolution.decisionHash,hash(held.pass));assert.equal(resolution.reactionRef,null);
  assert.ok(recovered.move);assert.equal(terminal.effectsCommitted,true);assert.equal(terminal.movementRef,recovered.move.id);assert.equal(terminal.band,'Very Close');
  for(const k of ['clear','stage','reaction','condition','life','fear','npc','spot','clearingSpot','op','pass','notice','delivery'])assert.deepEqual(recovered[k],held[k],k);
  assert.equal(recovered.ranges[0].band,'Very Close');assert.equal(root.sent.length,sent+1);assert.match(root.sent.at(-1).content,/moves to Very Close range/);assert.equal(clearSelections,1);assert.equal(reactions,1);assert.equal(draws,0);assert.equal(notices().length,1);
  f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snapshot(),recovered);assert.equal(root.sent.length,sent+1);assert.equal(clearSelections,1);assert.equal(reactions,1);assert.equal(draws,0);assert.equal(notices().length,1);
  console.log('NC3 NPC clearance recovered after cold duplicate '+JSON.stringify({stage:held.stage.id,pass:held.pass.move,terminal:recovered.journal.length,range:recovered.ranges[0].band,sentDelta:root.sent.length-sent,repliesDelta:root.replies.length-replies}));
  return;
 }
 assert.ok(receipt);assert.equal(receipt.cost.npcStress,1);assert.equal(receipt.cost.fear,0);
 assert.equal(f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,stress+1);
 assert.deepEqual(f.rules.readSpotlightCount('c','encounter','executioner'),spot);
 f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(reactions,1);assert.equal(draws,0);assert.deepEqual(f.rules.readNpcSpotlightMovement('c',ref),receipt);
}
test('No Appeal considers a committed bundled clearance and travel',t=>exerciseNpcClearTravel(t));
test('NPC clearance pass preserves paid clearance after terminal write fault and cold duplicate',t=>exerciseNpcClearTravel(t,{terminalFault:true}));
test('NPC clearance explicit pass commits original staged movement exactly once',t=>exerciseNpcClearTravel(t,{passOnly:true}));

// M.03.16: House ADVERSARY_COMPENDIUM.md, River Hound / Drag Down.
 // A selected post-attack voluntary move cannot consume the hit geometry
 // before the separate Fear-funded affected-owner reaction settles.
async function exerciseBundledDragDown(t,{mnemonic=false,conversation=false,critical=false,rejectExperience=false,approvalFault=null,recovery=false,reactionPaid=false,reactionRollback=false}={}){
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const {readDeliveredNarrative}=await import('../../src/v2/publication-memory.js');
 const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:river-hound',initialRange:'Melee',armorMarked:0,...(critical?{stressMarked:2}:{}),...(mnemonic?{hope:reactionPaid?1:0}:{})}),root=f.f,old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10},traits:{...pc.data.traits,Strength:1},...(mnemonic?{inventory:reactionPaid?[]:[{id:'reaction-mnemonic',name:'Mnemonic Potion',category:'consumable',quantity:1}],experiences:[{name:'River Rescue',modifier:3}]}:{})};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'drag-bundled-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 const text='The River Hound snarls beside the deep river. The nearest significant water is the river, a short distance behind you.';
 const faces=critical?[15,5,12,12]:[15,5,1,2];let draws=0,selections=0,observedRange=null,offered=false,dose=null,dosePhase=false,relevance=0,followupCalls=0,followupPhase=false,changedNotice=null;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{assert.ok(draws<faces.length);return faces[draws++];};
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='native_experience_followup'){
   followupCalls++;assert.ok(conversation);assert.deepEqual(c.experiences,[{index:0,name:'River Rescue',amount:3,hopeCost:0}]);assert.doesNotMatch(JSON.stringify(c),/PRIVATE_NPC_CANARY/);
   return {text:'{"experience_offer":0}'};
  }
  if(c.purpose==='native_experience_eligibility'){
   relevance++;assert.equal(c.experience.name,'River Rescue');
   if(approvalFault==='malformed')return {text:'{"decision":"approve","hopeCost":0}'};
   if(approvalFault==='notice'){
    const notice=root.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id.startsWith('vk2react:'))));assert.ok(notice);
    changedNotice={notice,content:notice.content};notice.content+='\nChanged stakes without owner confirmation.';
   }
   return {text:JSON.stringify({decision:rejectExperience?'reject':'approve'})};
  }
  if(c.purpose==='npc_spotlight'&&(dosePhase||followupPhase))return {text:'{"move":"pass"}'};
  if(c.purpose==='npc_spotlight'){const move='after_attack:npc:Very Close';offered=c.options.includes(move);return {text:JSON.stringify({move,distance:'Very Close',bands:[]})};}
  if(c.purpose==='post_hit_movement_reaction'){selections++;observedRange=c.ranges.find(x=>x.actorId==='npc')?.band;return {text:JSON.stringify({decision:'activate',quote:text,bands:c.ranges.map(x=>({actorId:x.actorId,band:'Very Close'})),context:{ground:'other',routeTravel:'other'}})};}
  if(dosePhase){
   if(!p.history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
   if(p.history.length===1){const {reason,...proposal}=p.history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item==='reaction-mnemonic');proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:dose.text};return {toolCalls:[{id:'dose',name:'action_propose',arguments:proposal}]};}
   return {text:'The potion is ready.',materialClaims:[]};
  }
  return {text,materialClaims:[]};
 }};
 f.restart();
 if(mnemonic&&!reactionPaid){
  dosePhase=true;dose=await f.authoredSource('pc','I drink my Mnemonic Potion.');const d=f.options.sourceAuthority.eventForReference(dose.id);
  root.client.emit('messageCreate',{id:d.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:dose.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
  const notice=root.sent.find(m=>m.content?.startsWith('Use one Mnemonic Potion?'));assert.ok(notice);
  root.client.emit('interactionCreate',{id:'reaction-dose-confirm',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async b=>root.replies.push(b)});await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,1);assert.deepEqual(f.options.readActorSnapshot('c','pc').data.inventory,[]);assert.equal(draws,0);dosePhase=false;
 }
 const source=await f.authoredSource('pc','I keep my eyes on the figure.'),origin=f.options.sourceAuthority.eventForReference(source.id),fear=f.rules.fear.readPool('c').amount;
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);assert.ok(offered);
 const proof=readDeliveredNarrative(f.turns,'c',source.id),q='npc-spotlight-attack:'+hash(['c',source.id,proof.revision,'npc']),parent='post-hit-reaction:'+hash([q,'adversary:river-hound:drag-down']);
 // Replay the original observed component identity, including timestamps.
 const interactions=new Map();
 const click=async(m,customId,id)=>{
  let event=interactions.get(id);
  if(!event){
   m.createdTimestamp=Date.now()-1000;
   event={id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:m,customId,isButton:()=>true,isChatInputCommand:()=>false,createdTimestamp:Date.now(),deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
   interactions.set(id,event);
  }else{assert.equal(event.message,m);assert.equal(event.customId,customId);}
  root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);
 };
 const press=async(decision,id)=>{const m=root.sent.at(-1),button=m.components?.[0].components.find(b=>b.custom_id.endsWith(':'+decision));assert.ok(button,decision);await click(m,button.custom_id,id);};
 await press('review','drag-bundled-review');await press('confirm','drag-bundled-confirm');assert.equal(selections,0);assert.equal(f.rules.readNpcSpotlightMovement('c',q),null);assert.equal(draws,2);
 f.restart();await press('noarmor','drag-bundled-armor');
 assert.equal(f.rules.fear.read('c',q).status,'completed');assert.equal(draws,2);
 assert.equal(selections,1,'completed hit must be considered before subsequent travel');
 assert.equal(observedRange,'Melee','post-hit choice must use actual hit geometry');
 assert.equal(f.rules.readNpcSpotlightMovement('c',q),null,'voluntary travel must wait for the affected owner');
 assert.ok(f.rules.readActiveGroupReactionTrigger('c',parent));assert.equal(f.rules.fear.readPool('c').amount,fear-2);
 const msg=root.sent.find(m=>m.components?.[0]?.components.some(b=>b.custom_id.startsWith('vk2react:')));assert.ok(msg);
 const customId=msg.components[0].components.find(b=>b.custom_id.startsWith('vk2react:')).custom_id,ref=customId.slice('vk2react:'.length);
 if(mnemonic){
  const before=f.rules.readPcLife('c','pc'),activation=f.rules.readGroupReactionActivation('c',parent),waivers=f.rules.readPendingExperienceWaivers('c','pc','u'),originalRequest=f.rules.readGroupReactionRollRequest('c',ref);
  assert.equal(before.hope.hope,reactionPaid?1:0);assert.equal(waivers.length,reactionPaid?0:1);assert.equal(draws,2);
  msg.createdTimestamp=Date.now()-1000;f.restart();
  const sentBeforeChoice=root.sent.length;let choice;
  if(conversation){
   followupPhase=true;
   const original=f.rules.readGroupReactionRollRequest('c',ref),count=root.sent.length,follow=await f.authoredSource('pc','Can I use my River Rescue Experience to resist being dragged into the water?'),origin=f.options.sourceAuthority.eventForReference(follow.id),message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:follow.text,webhookId:null,system:false};
   root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
   assert.equal(draws,2);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.readPendingExperienceWaivers('c','pc','u'),waivers);assert.deepEqual(f.rules.readGroupReactionActivation('c',parent),activation);assert.deepEqual(f.rules.readGroupReactionRollRequest('c',ref),original);assert.equal(f.rules.readNpcSpotlightMovement('c',q),null);
   const offer=root.sent.slice(count).find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2ef:'+ref)));
   assert.ok(offer,'affected owner conversational Reaction Roll needs an optional private Experience control: '+JSON.stringify({followupCalls,draws,waivers:f.rules.readPendingExperienceWaivers('c','pc','u').length}));
   assert.equal(followupCalls,1);assert.equal(offer.channelId,'private');assert.match(offer.content,/River Rescue.*0 Hope/);assert.doesNotMatch(offer.content,/\/vc-roll/);
   const countAfter=root.sent.length;f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,countAfter);assert.equal(followupCalls,1);assert.equal(draws,2);assert.deepEqual(f.rules.readPendingExperienceWaivers('c','pc','u'),waivers);
   await click(offer,'vk2ef:'+ref,'reaction-experience-followup');choice=interactions.get('reaction-experience-followup');
  }else{
   choice={id:'reaction-experience-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'experience',getString:n=>({request:ref,name:'River Rescue',reason:'My training in rescuing people from rivers helps me resist being dragged into the water.'})[n]},isChatInputCommand:()=>true,createdTimestamp:Date.now(),deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
   if(reactionRollback){
    // Registered rollback: abort the Reaction replacement write inside the
    // payment transaction. Dose, Hope and the original owner Roll survive.
    const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path'),file=join(root.directory,'actions.sqlite');
    let db=new DatabaseSync(file);try{db.exec("CREATE TRIGGER nc3_reaction_replacement_fault BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'reaction-experience-replacement:%' BEGIN SELECT RAISE(ABORT,'NC3 Reaction replacement write fault'); END;");}finally{db.close();}
    root.client.emit('interactionCreate',choice);await root.root.drain();
    assert.match(root.errors.map(v=>v.message).join(' '),/NC3 Reaction replacement write fault/);root.errors.length=0;
    assert.equal(draws,2);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.readPendingExperienceWaivers('c','pc','u'),waivers);assert.deepEqual(f.rules.readGroupReactionActivation('c',parent),activation);
    assert.equal(f.rules.readCurrentGroupReactionRollRef('c',ref),ref);assert.deepEqual(f.rules.readGroupReactionRollRequest('c',ref),originalRequest);assert.equal(f.rules.readGroupReactionRollAttempt('c',ref),null);assert.equal(f.rules.readNpcSpotlightMovement('c',q),null);
    db=new DatabaseSync(file);try{db.exec('DROP TRIGGER nc3_reaction_replacement_fault');}finally{db.close();}
    f.restart();choice={...choice,id:'reaction-experience-choice-retry'};
   }
   root.client.emit('interactionCreate',choice);await root.root.drain();
  }
  if(rejectExperience||approvalFault){
   assert.equal(relevance,1);assert.equal(draws,2);
   if(approvalFault){
    assert.equal(root.errors.length,1);assert.equal(root.errors[0].interactionId,choice.id);assert.match(root.errors[0].message,approvalFault==='notice'?/Exact delivered reaction roll control required/:/Closed native Experience relevance decision required/);
    assert.match(root.replies.at(-1).content,/Reaction progression is held/);
    if(approvalFault==='notice'){assert.ok(changedNotice);assert.notEqual(changedNotice.notice.content,changedNotice.content);changedNotice.notice.content=changedNotice.content;}
    root.errors.length=0;
   }else{assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/not approved.*Nothing was spent or rolled/);}

   const snapshot=()=>({life:f.rules.readPcLife('c','pc'),waivers:f.rules.readPendingExperienceWaivers('c','pc','u'),activation:f.rules.readGroupReactionActivation('c',parent),request:f.rules.readGroupReactionRollRequest('c',ref),replacement:f.rules.readGroupReactionExperienceReplacement('c',ref),current:f.rules.readCurrentGroupReactionRollRef('c',ref),attempt:f.rules.readGroupReactionRollAttempt('c',ref),result:f.rules.readGroupReactionRollResult('c',ref),movement:f.rules.readNpcSpotlightMovement('c',q),pool:f.rules.fear.readPool('c'),sent:root.sent.length});
   const rejected=snapshot();assert.deepEqual(rejected.life,before);assert.deepEqual(rejected.waivers,waivers);assert.deepEqual(rejected.activation,activation);assert.deepEqual(rejected.request,originalRequest);assert.equal(rejected.replacement,null);assert.equal(rejected.current,ref);assert.equal(rejected.attempt,null);assert.equal(rejected.result,null);assert.equal(rejected.movement,null);assert.equal(rejected.pool.amount,fear-2);assert.equal(rejected.sent,sentBeforeChoice);
   f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(relevance,1);assert.equal(draws,2);assert.deepEqual(snapshot(),rejected);
   await click(msg,customId,'drag-bundled-rejected-experience-owner');assert.equal(draws,4);
   const result=f.rules.readGroupReactionRollResult('c',ref),effect=f.rules.readGroupReactionEffect('c',ref),terminal=f.rules.readGroupReactionCompletion('c',parent);
   assert.equal(result.total,4);assert.equal(result.success,false);assert.equal(result.metacurrencyCommitted,false);assert.equal(effect.condition.condition,'Vulnerable');assert.ok(effect.forcedMovement);assert.equal(effect.id,'group-reaction-effect:'+hash(ref));assert.equal(terminal.children[0].ref,ref);
   const settled=snapshot();assert.deepEqual(settled.waivers,waivers);assert.deepEqual(settled.life,before);assert.deepEqual(settled.activation,activation);assert.deepEqual(settled.pool,rejected.pool);assert.equal(settled.replacement,null);
   f.restart();await click(msg,customId,'drag-bundled-rejected-experience-owner');assert.equal(draws,4);assert.equal(relevance,1);assert.equal(selections,1);assert.deepEqual(snapshot(),settled);assert.deepEqual(f.rules.readGroupReactionEffect('c',ref),effect);assert.deepEqual(f.rules.readGroupReactionCompletion('c',parent),terminal);
   return;
  }
  const paidHope=f.rules.readPcLife('c','pc').hope;assert.equal(draws,2);assert.equal(paidHope.hope,before.hope.hope-(reactionPaid?1:0),JSON.stringify(root.errors));if(!reactionPaid)assert.deepEqual(paidHope,before.hope);assert.deepEqual(f.rules.readGroupReactionActivation('c',parent),activation);
  assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,0,'owner-approved relevant Reaction Roll Experience must consume the exact waiver, not Hope: '+JSON.stringify(root.errors));
  assert.deepEqual(root.errors,[]);assert.equal(relevance,conversation?0:reactionRollback?2:1);
  const nextRef=f.rules.readCurrentGroupReactionRollRef('c',ref),next=f.rules.readGroupReactionRollRequest('c',nextRef);
  assert.notEqual(nextRef,ref);assert.ok(next);assert.equal(next.experience,3);
  for(const key of ['campaignId','sceneId','actorId','ownerUserId','controlRevision','sourceRef','sourceRevision','parentRef','channelId','difficulty','stakes','modifier','advantage','disadvantage'])assert.deepEqual(next[key],originalRequest[key],key);
  assert.deepEqual(f.rules.readGroupReactionRollRequest('c',ref),originalRequest);
  const paid=next.termProof.modifiers.filter(v=>v.kind==='experience');assert.equal(paid.length,1);assert.equal(paid[0].stackKey,'owner-experience:River Rescue');assert.equal(paid[0].amount,3);if(reactionPaid)assert.doesNotMatch(String(paid[0].revision),/^waived:/);else assert.match(paid[0].revision,/^waived:/);
  const {hash:termHash,...material}=next.termProof;assert.equal(termHash,hash(material));
  assert.equal(f.rules.readGroupReactionRollAttempt('c',ref),null);assert.equal(f.rules.readGroupReactionRollAttempt('c',nextRef),null);
  const revised=root.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2react:'+nextRef)));
  assert.ok(revised,'replacement must deliver a fresh affected-owner Roll control');assert.equal(revised.channelId,'private');assert.match(revised.content,/Experience \+3/);assert.doesNotMatch(revised.content,/PRIVATE_NPC_CANARY/);
  const delivery=f.rules.readGroupReactionRollDelivery('c',next.noticeRef);assert.equal(delivery.messageId,revised.id);assert.deepEqual(delivery.recipientIds,['u']);assert.equal(delivery.termHash,termHash);
  const countAfterPayment=root.sent.length;
  f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(relevance,conversation?0:reactionRollback?2:1);assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,0);assert.deepEqual(f.rules.readPcLife('c','pc').hope,paidHope);assert.deepEqual(f.rules.readGroupReactionActivation('c',parent),activation);
  assert.equal(root.sent.length,countAfterPayment);assert.equal(f.rules.readCurrentGroupReactionRollRef('c',ref),nextRef);assert.deepEqual(f.rules.readGroupReactionRollRequest('c',nextRef),next);
  if(reactionPaid||reactionRollback){
   // Repeat claim on the replacement Roll: the dose or the single Hope is
   // spent, so no second Experience is paid, rolled or delivered.
   const life=f.rules.readPcLife('c','pc'),sent=root.sent.length;
   root.client.emit('interactionCreate',{...choice,id:'reaction-experience-repeat',options:{getSubcommand:()=> 'experience',getString:n=>({request:nextRef,name:'River Rescue',reason:'My training in rescuing people from rivers helps me resist being dragged into the water.'})[n]}});await root.root.drain();root.errors.length=0;
   assert.equal(draws,2);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.equal(life.hope.hope,0);assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,0);
   assert.equal(f.rules.readCurrentGroupReactionRollRef('c',ref),nextRef);assert.deepEqual(f.rules.readGroupReactionRollRequest('c',nextRef),next);assert.equal(f.rules.readGroupReactionRollAttempt('c',nextRef),null);assert.equal(root.sent.length,sent);
  }
  await click(revised,'vk2react:'+nextRef,'drag-bundled-revised-owner');assert.equal(draws,4);
  const result=f.rules.readGroupReactionRollResult('c',nextRef),effect=f.rules.readGroupReactionEffect('c',nextRef),terminal=f.rules.readGroupReactionCompletion('c',parent),movement=f.rules.readNpcSpotlightMovement('c',q);
  assert.equal(result.total,critical?28:7);assert.equal(result.critical,critical);assert.equal(result.success,critical);assert.equal(result.metacurrencyCommitted,false);
  assert.equal(effect.id,'group-reaction-effect:'+hash(ref));assert.equal(effect.requestRef,nextRef);assert.ok(terminal);assert.equal(terminal.children.length,1);assert.equal(terminal.children[0].ref,nextRef);
  if(critical){assert.equal(effect.condition??null,null);assert.equal(effect.forcedMovement??null,null);assert.equal(before.life.stress.current,2);assert.deepEqual(effect.before,before);assert.deepEqual(effect.after,before);if(conversation){assert.equal(movement,null);assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Melee');assert.match(root.replies.at(-1).content,/Planned movement requires fresh GM adjudication/);}else{assert.ok(movement);assert.equal(movement.cost.fear,0);assert.equal(movement.timing,'after');assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Very Close');}}
  else{assert.equal(effect.condition.condition,'Vulnerable');assert.ok(effect.forcedMovement);}
  const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path');
  const readTravel=()=>{const db=new DatabaseSync(join(root.directory,'actions.sqlite'),{readOnly:true});try{return JSON.parse(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c','npc-post-attack-terminal:'+hash(q)).data);}finally{db.close();}};
  const travelTerminal=readTravel();assert.equal(travelTerminal.effectsCommitted,!!movement);assert.equal(travelTerminal.reason,movement?null:'current_movement_authority_changed');
  const finalLife=f.rules.readPcLife('c','pc'),pool=f.rules.fear.readPool('c'),sent=root.sent.length;
  assert.deepEqual(finalLife.hope,paidHope);assert.equal(finalLife.life.stress.current,before.life.stress.current);assert.equal(pool.amount,fear-2);
  assert.deepEqual(f.rules.readGroupReactionActivation('c',parent),activation);assert.equal(f.rules.readGroupReactionRollAttempt('c',ref),null);assert.equal(f.rules.readGroupReactionRollResult('c',ref),null);
  f.restart();await click(revised,'vk2react:'+nextRef,'drag-bundled-revised-owner');assert.equal(draws,4);assert.equal(selections,1);assert.equal(root.sent.length,sent);
  assert.deepEqual(readTravel(),travelTerminal);assert.deepEqual(f.rules.readGroupReactionRollResult('c',nextRef),result);assert.deepEqual(f.rules.readGroupReactionEffect('c',nextRef),effect);assert.deepEqual(f.rules.readGroupReactionCompletion('c',parent),terminal);assert.deepEqual(f.rules.readNpcSpotlightMovement('c',q),movement);assert.deepEqual(f.rules.readPcLife('c','pc'),finalLife);assert.deepEqual(f.rules.fear.readPool('c'),pool);
  return;
 }
 f.restart();
 if(recovery){
  const state=()=>({draws,selections,life:f.rules.readPcLife('c','pc'),pool:f.rules.fear.readPool('c'),result:f.rules.readGroupReactionRollResult('c',ref),effect:f.rules.readGroupReactionEffect('c',ref),terminal:f.rules.readGroupReactionCompletion('c',parent),movement:f.rules.readNpcSpotlightMovement('c',q),range:f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band});
  msg.createdTimestamp=Date.now()-1000;
  await intrudeOwnerControl(root,{id:'drag-bundled-owner',client:root.client,guildId:'c',channelId:'private',message:msg,customId,isButton:()=>true,isChatInputCommand:()=>false,createdTimestamp:Date.now()},state,/PRIVATE_NPC_CANARY/);
  // Interrupted owner Reaction: abort the terminal completion write. The
  // affected-owner roll must not redraw and the effect must settle once.
  const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path'),file=join(root.directory,'actions.sqlite');
  let db=new DatabaseSync(file);try{db.exec("CREATE TRIGGER nc3_drag_terminal_fault BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'group-reaction-terminal:%' BEGIN SELECT RAISE(ABORT,'NC3 Drag Down terminal write fault'); END;");}finally{db.close();}
  const held=state();
  const fault={id:'drag-bundled-owner',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:msg,customId,isButton:()=>true,isChatInputCommand:()=>false,createdTimestamp:Date.now(),deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
  root.client.emit('interactionCreate',fault);await root.root.drain();
  assert.match(root.errors.map(v=>v.message).join(' '),/NC3 Drag Down terminal write fault/);root.errors.length=0;
  const faulted=state();assert.equal(faulted.terminal,null);assert.equal(faulted.movement,null);assert.deepEqual(faulted.pool,held.pool);
  console.log('NC3 Drag Down terminal fault state '+JSON.stringify({draws:faulted.draws,result:!!faulted.result,effect:!!faulted.effect,range:faulted.range}));
  db=new DatabaseSync(file);try{db.exec('DROP TRIGGER nc3_drag_terminal_fault');}finally{db.close();}
  f.restart();root.client.emit('interactionCreate',fault);await root.root.drain();assert.deepEqual(root.errors,[]);
  const done=state();assert.equal(done.draws,4);assert.ok(done.terminal);assert.equal(done.effect.condition.condition,'Vulnerable');assert.ok(done.effect.forcedMovement);assert.equal(done.selections,1);assert.equal(done.pool.amount,fear-2);
  if(faulted.result)assert.deepEqual(done.result,faulted.result);
  f.restart();root.client.emit('interactionCreate',fault);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),done);
  return;
 }
 await click(msg,customId,'drag-bundled-owner');assert.equal(draws,4);
 const effect=f.rules.readGroupReactionEffect('c',ref),terminal=f.rules.readGroupReactionCompletion('c',parent);
 assert.equal(effect.condition.condition,'Vulnerable');assert.ok(effect.forcedMovement);assert.ok(terminal);
 assert.equal(f.rules.fear.readPool('c').amount,fear-2);
 f.restart();await click(msg,customId,'drag-bundled-owner');assert.equal(draws,4);assert.equal(selections,1);assert.deepEqual(f.rules.readGroupReactionCompletion('c',parent),terminal);
}
test('Drag Down precedes bundled post-attack travel and waits for the affected owner',t=>exerciseBundledDragDown(t));
test('Drag Down owner Reaction denies another user and recovers an interrupted terminal write without redraw',t=>exerciseBundledDragDown(t,{recovery:true}));
// SRD pp.49,83 and reaction procedure: relevant Experience may waive Hope,
// but may not generate metacurrency, trigger another GM move or grant Help.
test('Mnemonic Potion authorizes an affected owner Reaction Roll Experience at zero Hope',t=>exerciseBundledDragDown(t,{mnemonic:true}));
test('Mnemonic Potion offers an affected owner conversational Reaction Roll Experience before payment',t=>exerciseBundledDragDown(t,{mnemonic:true,conversation:true,critical:true}));
// SRD pp. 49,83: without an eligible dose the Reaction Experience costs one Hope.
test('Reaction Roll Experience without a dose pays one Hope and refuses a repeat claim',t=>exerciseBundledDragDown(t,{mnemonic:true,reactionPaid:true}));
test('Mnemonic Reaction Experience payment rolls back on write fault, then spends the dose once',t=>exerciseBundledDragDown(t,{mnemonic:true,reactionRollback:true}));
test('rejected Reaction Experience preserves exact waiver and original owner Roll',t=>exerciseBundledDragDown(t,{mnemonic:true,rejectExperience:true}));
test('malformed Reaction Experience approval preserves exact waiver and original owner Roll',t=>exerciseBundledDragDown(t,{mnemonic:true,approvalFault:'malformed'}));
test('changed Reaction notice during relevance preserves exact waiver and original owner Roll',t=>exerciseBundledDragDown(t,{mnemonic:true,approvalFault:'notice'}));
 // M.02.98, SRD pp. 53,60,64,76: one paid pre-roll trait modifier,
 // independent once-per-rest odds, and optional hit-only proficiency.
 // Existing pairwise coverage is not a substitute for the combined receipt.
test('paid trait and limited odds retain independent hit election and actual Stress capacity',async t=>{
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const {sheetWeapons,paidWeaponTraitOptions,paidWeaponProficiency,weaponAttackActivationOptions}=await import('../../src/v2/rules/pc-attack.js');
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 for(const [label,stressMarked,decision,faces] of [
  ['accept',2,'activate',[12,1,4,2,3]],
  ['decline',2,'decline',[12,1,4,2]],
  ['capacity',5,'decline',[12,1,4,2]],
  ['miss',2,null,[1,2,1]]
 ])await t.test(label,async t=>{
  const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',stressMarked,level:8}),root=f.f,old=root.repository.getCharacter;
  const printed=inventoryExchangeCatalog('Wand of Enthrallment'),inventory=[{...printed,id:'wand',equipped:true},{...inventoryExchangeCatalog('Hatchet'),id:'hatchet',equipped:true},{id:'sprite',name:'Corrector Sprite',category:'item',quantity:1}];
  root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Presence:2}};return pc;};
  const weapon=sheetWeapons({inventory})[0],boost=paidWeaponTraitOptions({inventory},'Presence')[0],activation=weaponAttackActivationOptions({inventory},weapon)[0],rider=paidWeaponProficiency({inventory},weapon,'Melee');
  assert.equal(boost.feature,'Persuasive');assert.equal(activation.name,'Corrector Sprite');assert.equal(rider.feature,'Follow-Up');
  const q=await registeredAttack(t,f,inventory,{faces,requestExtras:{paidTraitBonus:boost,attackActivation:activation.ref,successProficiency:rider},reviewDecision:decision,inspectReview:({message,draws})=>{
   assert.equal(draws,3);const controls=message.components.flatMap(row=>row.components).map(b=>b.custom_id);
   assert.ok(controls.some(v=>v.includes(':decline:')));assert.equal(controls.some(v=>v.includes(':activate:')),stressMarked!==5);
  }});
  const cost=f.rules.readPcAttackCost('c',q),settlement=f.rules.readActionRollSettlement('c',q),hit=f.rules.readPcAttack('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
  assert.equal(cost.feature,'Persuasive');assert.equal(cost.stressAfter.current,stressMarked+1);assert.equal(intrinsic.weaponCostRef,cost.id);
  assert.deepEqual(f.rules.rolls.readResultForRequest('c',q).advDice,[faces[2]]);
  assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',weapon,activation.ref,f.options),/limit reached/);
  assert.equal(settlement.effects.stressSpent??0,decision==='activate'?1:0);assert.equal(settlement.after.life.stress.current,stressMarked+1+Number(decision==='activate'));
  assert.equal(hit?.damage.total??null,label==='miss'?null:printed.damage_modifier+(decision==='activate'?5:2));
  assert.equal(f.rules.rolls.readReviewChoice('c',q,'success_cost')?.choice.decision??null,decision);
  f.restart();assert.deepEqual(f.rules.readPcAttackCost('c',q),cost);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
  assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',weapon,activation.ref,f.options),/limit reached/);
 });
});

// SRD pp. 51,60,64,76: actual attack geometry, not the final position,
// determines the optional Follow-Up payment alongside independent paid odds.
test('compound pre-roll payment and Follow-Up retain actual attack geometry across bundled travel',async t=>{
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const {sheetWeapons,paidWeaponTraitOptions,paidWeaponProficiency,weaponAttackActivationOptions}=await import('../../src/v2/rules/pc-attack.js');
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 for(const [label,initialRange,travel,decision,faces] of [
  ['approach','Very Close',{after:false,band:'Melee'},'activate',[12,1,4,2,3]],
  ['retreat','Melee',{after:true,band:'Very Close'},'activate',[12,1,4,2,3]]
 ])await t.test(label,async t=>{
  const f=await nativeFeatureUseFixture(t,{initialRange,stressMarked:2,level:8}),root=f.f,old=root.repository.getCharacter;
  const printed=inventoryExchangeCatalog('Wand of Enthrallment'),inventory=[{...printed,id:'wand',equipped:true},{...inventoryExchangeCatalog('Hatchet'),id:'hatchet',equipped:true},{id:'sprite',name:'Corrector Sprite',category:'item',quantity:1}];
  root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Presence:2}};return pc;};
  const weapon=sheetWeapons({inventory})[0],boost=paidWeaponTraitOptions({inventory},'Presence')[0],activation=weaponAttackActivationOptions({inventory},weapon)[0],rider=paidWeaponProficiency({inventory},weapon,'Melee');
  assert.ok(rider);assert.equal(paidWeaponProficiency({inventory},weapon,'Very Close'),null);
  const q=await registeredAttack(t,f,inventory,{faces,travel,requestExtras:{paidTraitBonus:boost,attackActivation:activation.ref,successProficiency:rider},reviewDecision:decision,inspectReview:({message,draws})=>{
   assert.equal(draws,3);assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,initialRange);
   assert.equal(f.rules.readPcLife('c','pc').life.stress.current,3);
   assert.ok(message.components.flatMap(row=>row.components).some(b=>b.custom_id.includes(':activate:')));
  }});
  const cost=f.rules.readPcAttackCost('c',q),settlement=f.rules.readActionRollSettlement('c',q),hit=f.rules.readPcAttack('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),move=f.rules.readNativePcNoRoll('c',intrinsic.sourceRef);
  assert.equal(cost.feature,'Persuasive');assert.equal(cost.stressAfter.current,3);
  assert.equal(settlement.effects.stressSpent,1);assert.equal(settlement.after.life.stress.current,4);assert.equal(hit.damage.total,printed.damage_modifier+5);
  assert.equal(move.id,intrinsic.movementRef);assert.equal(hash(move),intrinsic.movementHash);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,travel.band);
  assert.deepEqual(f.rules.rolls.readResultForRequest('c',q).advDice,[4]);
  assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',weapon,activation.ref,f.options),/limit reached/);
  f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readNativePcNoRoll('c',intrinsic.sourceRef),move);assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,travel.band);
 });
});
// SRD pp. 51, 66-69, 76; House MODERN_EQUIPMENT.md Spirit Chain.
// The free on-hit pull is an election, independent of already consumed odds;
// the declared subsequent travel has separate hit/pull and no-pull branches.
async function exerciseHookedTravel(t,{label,decision,faces,finalBand,rollback=false,retry=false}){
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const {sheetWeapons,weaponAttackActivationOptions}=await import('../../src/v2/rules/pc-attack.js');
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');

  const f=await nativeFeatureUseFixture(t,{initialRange:'Very Close',stressMarked:2,hope:3,level:8}),root=f.f,old=root.repository.getCharacter;
  const printed=inventoryExchangeCatalog('Spirit Chain'),inventory=[{...printed,id:'chain',equipped:true},{id:'sprite',name:'Corrector Sprite',category:'item',quantity:1}];
  root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Presence:2}};return pc;};
  const weapon=sheetWeapons({inventory})[0],activation=weaponAttackActivationOptions({inventory},weapon)[0];
  assert.equal(activation.name,'Corrector Sprite');
  const before=f.rules.readPcLife('c','pc');
  const q=await registeredAttack(t,f,inventory,{faces,pull:true,travel:{after:true,band:'Close',hitBand:'Very Close'},requestExtras:{attackActivation:activation.ref},rollbackActivation:rollback||retry?activation.ref:null,retryAfterRollback:retry,reviewDecision:decision,inspectReview:({message,draws})=>{
   assert.equal(draws,3);assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Very Close');
   assert.equal(f.rules.readPcLife('c','pc').life.stress.current,before.life.stress.current);
   const controls=message.components.flatMap(row=>row.components).map(b=>b.custom_id);assert.ok(controls.some(v=>v.includes(':activate:')));assert.ok(controls.some(v=>v.includes(':decline:')));
  }});
  if(rollback)return;
  const settlement=f.rules.readActionRollSettlement('c',q),hit=f.rules.readPcAttack('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),move=f.rules.readNativePcNoRoll('c',intrinsic.sourceRef);
  assert.equal(settlement.effects.stressSpent??0,0);assert.equal(settlement.effects.hopeSpent??0,0);
  assert.equal(settlement.after.life.stress.current,before.life.stress.current);
  assert.equal(intrinsic.result.success,label!=='miss');assert.equal(hit?.damage.total??null,label==='miss'?null:printed.damage_modifier+3);
  assert.equal(Boolean(hit?.forcedMovement),decision==='activate');assert.equal(f.rules.rolls.readReviewChoice('c',q,'success_cost')?.choice.decision??null,decision);
  assert.equal(move.id,intrinsic.movementRef);assert.equal(hash(move),intrinsic.movementHash);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,finalBand);
  assert.deepEqual(f.rules.rolls.readResultForRequest('c',q).advDice,[faces[2]]);
  assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',weapon,activation.ref,f.options),/limit reached/);
  const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path'),{createLimitedEquipmentUse}=await import('../../src/v2/rules/limited-equipment-use.js');
  const readActivation=()=>{const db=new DatabaseSync(join(root.directory,'actions.sqlite'),{readOnly:true});try{return createLimitedEquipmentUse(db).read('c',q);}finally{db.close();}};
  const activationReceipt=readActivation();assert.ok(activationReceipt);assert.equal(activationReceipt.requestRef,q);assert.equal(activationReceipt.source.ref,activation.ref);assert.equal(activationReceipt.source.used,0);assert.equal(activationReceipt.attemptId,f.rules.rolls.readDiceAttempt('c',q).id);
  f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readNativePcNoRoll('c',intrinsic.sourceRef),move);assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,finalBand);
  assert.deepEqual(readActivation(),activationReceipt);
  if(retry){
   const life=f.rules.readPcLife('c','pc'),fear=f.rules.fear.readPool('c'),sent=root.sent.length;
   await assert.rejects(registeredAttack(t,f,inventory,{faces:[],pull:true,travel:{after:true,band:'Close',hitBand:'Very Close'},requestExtras:{attackActivation:activation.ref}}),/limit reached/);
   assert.deepEqual(readActivation(),activationReceipt);assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.fear.readPool('c'),fear);assert.equal(root.sent.length,sent);
  }
}
test('limited odds preserve optional free Hooked relocation and subsequent travel',async t=>{
 for(const [label,decision,faces,finalBand] of [
  ['accept','activate',[12,1,4,3],'Very Close'],
  ['decline','decline',[12,1,4,3],'Close'],
  ['miss',null,[1,2,1],'Close']
 ])await t.test(label,t=>exerciseHookedTravel(t,{label,decision,faces,finalBand}));
});
test('Hooked activation and entropy claim roll back atomically on post-claim authority failure',t=>exerciseHookedTravel(t,{label:'rollback',decision:null,faces:[12,1,4,3],finalBand:'Very Close',rollback:true}));
test('Hooked activation retries exact rolled-back request and rejects fresh reuse',t=>exerciseHookedTravel(t,{label:'retry',decision:'activate',faces:[12,1,4,3],finalBand:'Very Close',retry:true}));
 // M.02.99, SRD pp. 50,53,65,86-87: Painful marks Stress on hit;
 // full Stress marks final HP. Owner recovery does not erase the independent
 // Fear consequence, and an earlier deferred choice is not a settled move.
// Veiled City MULTIPLAYER_GM_RULES.md sections 4-6: another Discord user
// replaying an owner's private control is denied with no entropy, spend or
// state change, and receives no private stakes.
async function intrudeOwnerControl(root,e,read,privateText,userId='intruder'){
 const before=read(),replies=[],sent=root.sent.length;
 root.client.emit('interactionCreate',{...e,id:e.id+':'+userId,user:{id:userId,bot:false},deferReply:async()=>{},editReply:async b=>replies.push(b),reply:async b=>replies.push(b)});
 await root.root.drain();root.errors.length=0;
 assert.deepEqual(read(),before);assert.equal(root.sent.length,sent);
 for(const r of replies)assert.doesNotMatch(JSON.stringify(r),privateText);
 return replies;
}
async function exerciseSelfLethalFear(t,{avoidDeath=false,terminalDeath=false,fictionOnly=false,intruder=false}={}){
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const f=await nativeFeatureUseFixture(t,{stressMarked:6,hpMarked:5,level:8}),root=f.f,old=root.repository.getCharacter;
 const inventory=[{...inventoryExchangeCatalog('Bloodstaff'),id:'bloodstaff',equipped:true}];
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Instinct:2}};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc','I attack the figure with my Bloodstaff.'),origin=f.options.sourceAuthority.eventForReference(source.id);
 const faces=avoidDeath?[4,9,7,12]:terminalDeath?[4,9,7,3,8]:[4,9,7,8,8];let draws=0,gmCalls=0,recoveredCalls=0,fictionCalls=0;const complication="The figure cries out in alarm, its shout echoing through the chamber.";
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{assert.ok(draws<faces.length,'no additional entropy');return faces[draws++];};
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Bloodstaff'&&v.parameters.target_ref===f.contact.targetRef&&!v.parameters.requires_movement);
   assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Instinct',difficulty:12,stakes:'The strike may hit or miss.'})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move'){
   gmCalls++;
   if(f.rules.readPcLife('c','pc').life.deathState?.status==='recovered'){
    recoveredCalls++;assert.ok(c.options.includes('mark_stress'));assert.equal(c.stressCapacity.marked,0);assert.equal(c.hpCapacity.marked,0);
    return {text:'{"move":"mark_stress"}'};
   }
   assert.ok(!c.options.includes('mark_stress'));if(fictionOnly){assert.ok(c.options.includes('fiction_only'));return {text:'{"move":"fiction_only"}'};}return {text:'{"move":"defer"}'};
  }
  if(fictionOnly&&c.purpose==='post_roll_consequence'){fictionCalls++;assert.equal(c.fictionOnlyGmMove,true);return {text:complication,materialClaims:[]};}
  return {text:'The figure reels as the room shudders.',materialClaims:[]};
 }};
 f.restart();const message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
 const q=f.rules.readNativeOwnerActionRollPlan('c',source.id).prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);};
 const event=(message,customId,id)=>{message.createdTimestamp=10000;return {id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};};
 const ownerRoll=event(notice,'vk2roll:'+q,'lethal-fear-roll');
 const lethalState=()=>({draws,gmCalls,life:f.rules.readPcLife('c','pc'),fear:f.rules.fear.readPool('c'),action:f.rules.read('c',q),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q)});
 if(intruder){await intrudeOwnerControl(root,ownerRoll,lethalState,/Bloodstaff|Risk It All|Avoid Death/);assert.equal(draws,0);}
 await emit(ownerRoll);
 const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),attack=f.rules.readPcAttack('c',q),ref=intrinsic.deathRequestRef.slice('incoming-death:'.length);
 assert.equal(intrinsic.result.duality,'Fear');assert.equal(intrinsic.result.success,true);assert.equal(draws,3);assert.equal(gmCalls,1);assert.equal(recoveredCalls,0);
 const initialFiction=f.rules.readGmRollConsequence('c',q);
 if(fictionOnly){
  assert.ok(initialFiction,'selected independent fictional setback must settle through exact private delivered narration');
  assert.equal(initialFiction.kind,'native_gm_roll_fiction');assert.deepEqual(initialFiction.before,initialFiction.after);assert.equal(initialFiction.stressMarked,0);assert.equal(initialFiction.effectsCommitted,true);
  assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(fictionCalls,1);
  const publication=root.sent.find(m=>m.content?.includes(complication));assert.ok(publication);assert.equal(publication.channelId,'private');
  assert.equal(initialFiction.delivery.sourceRef,'source:'+hash(['c',ownerRoll.id,'pc']));assert.equal(f.rules.readActiveGroupReactionTrigger('c',q),null);
 }else{assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(initialFiction,null);}
 assert.equal(f.rules.readIncomingDeathChoice('c',ref),null);
 const clickDeath=async(label,id)=>{const m=root.sent.at(-1),button=m.components?.flatMap(row=>row.components).find(b=>b.label===label);assert.ok(button,label);const e=event(m,button.custom_id,id);await emit(e);return e;};
 await clickDeath('I reviewed these risks','lethal-fear-reviewed');
 f.restart();
 if(intruder){
  const m=root.sent.at(-1),button=m.components?.flatMap(row=>row.components).find(b=>b.label==='Risk It All');assert.ok(button);
  await intrudeOwnerControl(root,event(m,button.custom_id,'lethal-fear-chosen'),()=>({...lethalState(),death:f.rules.readIncomingDeathOutcome('c',ref),choice:f.rules.readIncomingDeathChoice('c',ref)}),/Risk It All|Avoid Death|Hope Die|Fear Die/);
  assert.equal(f.rules.readIncomingDeathOutcome('c',ref),null);
 }
 const chosen=await clickDeath(avoidDeath?'Avoid Death':'Risk It All','lethal-fear-chosen');
 const death=f.rules.readIncomingDeathOutcome('c',ref);
 assert.equal(death.status,'resolved');assert.equal(draws,faces.length);
 if(avoidDeath){
  assert.equal(death.after.life.deathState.status,'unconscious');
  assert.equal(death.scar,false);
  assert.equal(death.after.defenses.hp.current,death.after.defenses.hp.max);
  assert.equal(recoveredCalls,0);assert.equal(gmCalls,1);
  assert.equal(f.rules.readGmRollConsequence('c',q),null);
  assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 }else if(terminalDeath){
  assert.equal(death.after.life.status,'dead');
  assert.equal(death.after.life.deathState.status,'dead');
  assert.equal(death.roll.hope,3);assert.equal(death.roll.fear,8);assert.equal(death.roll.duality,'Fear');
  assert.equal(death.after.defenses.hp.current,death.after.defenses.hp.max);
  assert.equal(recoveredCalls,0);assert.equal(gmCalls,1);
  assert.deepEqual(f.rules.readGmRollConsequence('c',q),initialFiction);
  assert.equal(f.rules.readActiveGroupReactionTrigger('c',q),null);
  // The independent deferred world opportunity is not a new acting-PC move.
  // Do not require a terminal-world settlement rule not yet integrated.
 }else{
  assert.equal(death.after.life.deathState.status,'recovered');
  assert.equal(recoveredCalls,1,'resolved self-death must resume the deferred independent GM opportunity');
  const gm=f.rules.readGmRollConsequence('c',q);
  assert.equal(gm.deathRecoveryHash,hash(death));assert.equal(gm.stressMarked,1);
  assert.equal(f.rules.read('c',q).status,'resolved');
 }
 const sentBeforeReplay=root.sent.length,consequence=f.rules.readGmRollConsequence('c',q),callsBeforeReplay=gmCalls,lifeAfter=f.rules.readPcLife('c','pc'),fearAfter=f.rules.fear.readPool('c'),originalActionAfter=f.rules.read('c',q);
 assert.deepEqual(f.rules.readPcAttack('c',q),attack);
 if(terminalDeath)root.restart();else f.restart();await emit(chosen);
 assert.equal(draws,faces.length);assert.equal(gmCalls,callsBeforeReplay);
 assert.deepEqual(f.rules.readGmRollConsequence('c',q),consequence);
 assert.deepEqual(f.rules.readIncomingDeathOutcome('c',ref),death);
 assert.deepEqual(f.rules.readPcAttack('c',q),attack);
 assert.deepEqual(f.rules.readPcLife('c','pc'),lifeAfter);
 assert.deepEqual(f.rules.fear.readPool('c'),fearAfter);
 assert.deepEqual(f.rules.read('c',q),originalActionAfter);
 if(terminalDeath){
  // Explicit fresh owner review may report saved state, but must not
  // resume a dead actor or draw/spend again. Reuse existing review route.
  const review={id:'terminal-self-death-review',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},commandName:'vc-player',options:{getSubcommand:()=> 'death-review',getString:()=> 'incoming-death:'+ref},isChatInputCommand:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
  await emit(review);
  assert.equal(draws,faces.length);assert.equal(gmCalls,callsBeforeReplay);
  assert.deepEqual(f.rules.readPcLife('c','pc'),lifeAfter);
  assert.deepEqual(f.rules.fear.readPool('c'),fearAfter);
  assert.deepEqual(f.rules.readIncomingDeathOutcome('c',ref),death);
  assert.deepEqual(f.rules.readPcAttack('c',q),attack);
  assert.deepEqual(f.rules.readGmRollConsequence('c',q),initialFiction);
  assert.equal(f.rules.readActiveGroupReactionTrigger('c',q),null);
  root.restart();await emit(review);
  assert.equal(draws,faces.length);assert.equal(gmCalls,callsBeforeReplay);
  assert.deepEqual(f.rules.readPcLife('c','pc'),lifeAfter);
  assert.deepEqual(f.rules.readIncomingDeathOutcome('c',ref),death);
  if(fictionOnly){assert.equal(fictionCalls,1);assert.deepEqual(f.rules.readGmRollConsequence('c',q),initialFiction);assert.equal(root.sent.length,sentBeforeReplay);}
 }
}

test('self-lethal Fear attack resumes deferred GM consequence after private Risk It All recovery',t=>exerciseSelfLethalFear(t));
test('self-lethal Fear roll and death choice deny another user without entropy or state change',t=>exerciseSelfLethalFear(t,{intruder:true}));

test('self-lethal Fear attack cannot apply deferred Stress while Avoid Death leaves its owner unconscious',t=>exerciseSelfLethalFear(t,{avoidDeath:true}));
test('self-lethal Fear attack cannot resume acting-PC consequences after terminal Risk It All',t=>exerciseSelfLethalFear(t,{terminalDeath:true}));
test('self-lethal Fear attack preserves delivered independent fictional consequence through terminal Risk It All',t=>exerciseSelfLethalFear(t,{terminalDeath:true,fictionOnly:true}));

 // M.04.387: SRD pp.49,83; Mnemonic Potion waives one relevant
 // Experience utilization, not a whole roll or a new Hope gain.
async function exerciseSpellcastExperience(t,{conversation=false,paid=false,rollback=false}={}){
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const f=await nativeFeatureUseFixture(t,{hope:paid?1:0}),root=f.f,old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:paid?[]:[{id:'mnemonic',name:'Mnemonic Potion',category:'consumable',quantity:1}],experiences:[{name:'Hexcraft',modifier:3}]};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const dose=await f.authoredSource('pc','I drink my Mnemonic Potion.');
 let phase='dose',proposal=null,proposed=false,draws=0,relevance=0,followupCalls=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=()=>{assert.ok(draws<2);return [8,3][draws++];};
 root.rootOptions.provider={async generate({context:c,history}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='native_experience_followup'){
   followupCalls++;assert.ok(conversation);assert.equal(c.declaration,'I cast Jinx on the figure.');assert.deepEqual(c.experiences,[{index:0,name:'Hexcraft',amount:3,hopeCost:paid?1:0}]);assert.doesNotMatch(JSON.stringify(c),/PRIVATE_NPC_CANARY/);
   return {text:'{"experience_offer":0}'};
  }
  if(c.purpose==='native_experience_eligibility'){relevance++;assert.equal(c.experience.name,'Hexcraft');assert.equal(c.experience.amount,3);return {text:'{"decision":"approve"}'};}
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"defer"}'};
  if(c.purpose==='post_roll_consequence')return {text:'The figure wavers beneath the hex.',materialClaims:[]};
  if(phase==='dose'){
   if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
   if(history.length===1){const {reason,...offer}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item==='mnemonic');offer.action.parameters={...offer.action.parameters,pressure:'calm',declaration:dose.text};return {toolCalls:[{id:'offer',name:'action_propose',arguments:offer}]};}
   return {text:'The potion is ready.',materialClaims:[]};
  }
  if(proposal&&!proposed){proposed=true;return {toolCalls:[{id:'prepare',name:'action_propose',arguments:proposal}]};}
  return {text:'The figure watches as the hex gathers.',materialClaims:[]};
 }};
 const say=async source=>{const origin=f.options.sourceAuthority.eventForReference(source.id);root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);};
 const click=async(message,customId,id)=>{message.createdTimestamp=10000;const e={id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};root.client.emit('interactionCreate',e);await root.root.drain();return e;};
 f.restart();
 if(!paid){await say(dose);const notice=root.sent.find(m=>m.content?.startsWith('Use one Mnemonic Potion?'));assert.ok(notice);
 await click(notice,notice.components[0].components[0].custom_id,'mnemonic-spellcast-dose');assert.deepEqual(root.errors,[]);}
 const waivers=f.rules.readPendingExperienceWaivers('c','pc','u');assert.equal(waivers.length,paid?0:1);assert.equal(f.options.readActorSnapshot('c','pc').data.inventory.length,0);assert.equal(draws,0);
 phase='cast';const source=await f.authoredSource('pc','I cast Jinx on the figure.'),target=f.rules.describeTargets(source,f.options).targets[0];
 proposal={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'feature.prepare',parameters:{...f.locator,target_ref:target.target_ref}}};
 await say(source);const dep=f.turns.inspectNative('c',source.id).data.draft.receiptDependencies.find(d=>d.receiptRef.startsWith('feature-preparation:'));assert.ok(dep);
 const q=dep.receiptRef.slice('feature-preparation:'.length),rollNotice=root.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(rollNotice);rollNotice.createdTimestamp=10000;
 const before=f.rules.readPcLife('c','pc'),r=f.rules.rolls.readRequest('c',q);assert.equal(before.hope.hope,paid?1:0);assert.equal(r.experience,0);assert.ok(f.rules.readFeatureUseBinding('c',q));assert.equal(f.rules.readNativeOwnerActionRollBinding('c',q),null);
 let e;
 f.restart();
 if(conversation){
  const initial=f.rules.read('c',q),count=root.sent.length,follow=await f.authoredSource('pc','Can I use my Hexcraft Experience for that hex?'),origin=f.options.sourceAuthority.eventForReference(follow.id),message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:follow.text,webhookId:null,system:false};
  root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.equal(draws,0);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.readPendingExperienceWaivers('c','pc','u'),waivers);assert.deepEqual(f.rules.read('c',q),initial);assert.equal(f.rules.readFeatureRollReplacement('c',q),null);
  const offered=root.sent.slice(count).find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2ef:'+q)));
  assert.ok(offered,'conversational dedicated Spellcast must deliver an optional owner Experience control: '+JSON.stringify({followupCalls,draws,waivers:f.rules.readPendingExperienceWaivers('c','pc','u').length}));
  assert.equal(followupCalls,1);assert.equal(offered.channelId,'private');assert.match(offered.content,/Hexcraft.*0 Hope/);assert.doesNotMatch(offered.content,/\/vc-roll/);
  const sentCount=root.sent.length;f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,sentCount);assert.equal(followupCalls,1);assert.equal(draws,0);assert.deepEqual(f.rules.readPendingExperienceWaivers('c','pc','u'),waivers);
  e=await click(offered,'vk2ef:'+q,'mnemonic-spellcast-followup');
 }else{
  e={id:'mnemonic-spellcast-experience',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'experience',getString:name=>({request:q,name:'Hexcraft',reason:'My training is in casting hexes.'})[name]},isChatInputCommand:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
  if(rollback){
   // Registered rollback: abort the replacement pointer write inside the
   // payment transaction; the dose, Hope and original request must survive.
   const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path'),file=join(root.directory,'actions.sqlite'),initial=f.rules.read('c',q);
   let db=new DatabaseSync(file);try{db.exec("CREATE TRIGGER nc3_replacement_fault BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'feature-roll-replacement:%' BEGIN SELECT RAISE(ABORT,'NC3 replacement write fault'); END;");}finally{db.close();}
   root.client.emit('interactionCreate',e);await root.root.drain();
   assert.match(root.errors.map(v=>v.message).join(' '),/NC3 replacement write fault/);root.errors.length=0;
   assert.equal(f.rules.readFeatureRollReplacement('c',q),null);assert.deepEqual(f.rules.readPendingExperienceWaivers('c','pc','u'),waivers);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.read('c',q),initial);assert.equal(draws,0);
   db=new DatabaseSync(file);try{db.exec('DROP TRIGGER nc3_replacement_fault');}finally{db.close();}
   f.restart();
   // The failed interaction stays recorded; replaying it is inert. The owner
   // issues a fresh Experience command, which spends the same dose once.
   const replies=root.replies.length;root.client.emit('interactionCreate',e);await root.root.drain();
   console.log('NC3 Spellcast replay after fault '+JSON.stringify({errors:root.errors.map(v=>v.message),replies:root.replies.slice(replies).map(r=>r.content??r)}));
   assert.equal(f.rules.readFeatureRollReplacement('c',q),null);assert.deepEqual(f.rules.readPendingExperienceWaivers('c','pc','u'),waivers);root.errors.length=0;
   e={...e,id:'mnemonic-spellcast-experience-retry'};
  }
  root.client.emit('interactionCreate',e);await root.root.drain();
 }
 const replacement=f.rules.readFeatureRollReplacement('c',q);
 assert.ok(replacement,'dedicated Spellcast must support the relevant owner-approved Experience without Hope: '+JSON.stringify(root.errors));
 assert.deepEqual(root.errors,[]);assert.equal(relevance,conversation?0:rollback?2:1);assert.equal(draws,0);assert.equal(f.rules.readPcLife('c','pc').hope.hope,0);assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,0);
 const next=f.rules.rolls.readRequest('c',replacement.newRequestRef);assert.equal(next.experience,3);assert.equal(f.rules.read('c',q).status,'cancelled');
 if(paid||rollback){
  // Repeat claim: the dose (or the single Hope) is spent; a second Experience
  // on the replacement request is not eligible for the waiver and is unpaid.
  const life=f.rules.readPcLife('c','pc'),sent=root.sent.length;
  const again={...e,id:'mnemonic-spellcast-repeat',options:{getSubcommand:()=> 'experience',getString:name=>({request:next.id,name:'Hexcraft',reason:'My training is in casting hexes.'})[name]},editReply:async b=>root.replies.push(b)};
  root.client.emit('interactionCreate',again);await root.root.drain();root.errors.length=0;
  assert.equal(f.rules.readFeatureRollReplacement('c',next.id),null);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,0);assert.equal(draws,0);assert.deepEqual(f.rules.rolls.readRequest('c',next.id),next);assert.equal(root.sent.length,sent);
 }
 f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.equal(draws,0);assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,0);assert.deepEqual(f.rules.readFeatureRollReplacement('c',q),replacement);
 const revised=root.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2roll:'+next.id)));assert.ok(revised);
 await click(revised,'vk2roll:'+next.id,'mnemonic-spellcast-roll');assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(f.rules.rolls.readResultForRequest('c',next.id).hope,8);
 assert.equal(f.rules.readActionRollSettlement('c',next.id).evidence.result.total,16);
}
test('Mnemonic Potion authorizes a private dedicated Spellcast Experience at zero Hope',t=>exerciseSpellcastExperience(t));
test('Mnemonic Potion offers a private conversational dedicated Spellcast Experience before payment',t=>exerciseSpellcastExperience(t,{conversation:true}));
// SRD pp. 49,83: without an eligible dose the Experience costs the normal Hope.
test('dedicated Spellcast Experience without a dose pays one Hope and refuses a repeat claim',t=>exerciseSpellcastExperience(t,{paid:true}));
test('Mnemonic Spellcast Experience payment rolls back on write fault, then spends the dose once',t=>exerciseSpellcastExperience(t,{rollback:true}));
 // M.04.608, Modern Equipment / Consumables and field gear:
 // Black Salt Ampoule reveals actual invisible footprints/crossings in
 // Very Close for a few fictional minutes. Confirmation is not discovery.
// Paraphrased selection uses the read-only owned_items GM context (NC4 e9e20731).
test('owned field gear accepts a paraphrased request without disclosing another owner application',async t=>{
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const name='Black Salt Ampoule',item={id:'owner-salt',name,category:'consumable',quantity:2},peerItem={id:'peer-salt',name,category:'consumable',quantity:1};
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Other Owner',data:{level:2,inventory:[peerItem],resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc}),root=f.f,old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[item]};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 let source,phase='printed',offered=null,observations=0,peerChecks=0;
 const subject='blue-tiled vestibule',excerpt='Invisible footprints appear across the blue-tiled vestibule, leading to the stair.';
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{throw Error('No dice for narrative field use');};
 root.rootOptions.provider={async generate({context:c,history}){
  if(c.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='native_environmental_equipment'){
   const candidate=phase==='observe'?c.fieldApplications.find(v=>v.itemRef===item.id):null;
   if(candidate)observations++;
   return {text:JSON.stringify({events:[],applications:candidate?[{useRef:candidate.ref,subject,excerpt,state:'observed'}]:[]})};
  }
  if(phase==='observe')return {text:excerpt,materialClaims:[]};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const packet=history[0].toolResults[0].result,opts=packet.operations.filter(v=>v.action.kind==='equipment.offer_use');
   if(phase==='peer'){
    peerChecks++;assert.doesNotMatch(JSON.stringify(packet),/blue-tiled vestibule|owner-salt/);
    assert.ok(opts.every(v=>v.action.parameters.item!==item.id));
    return {text:'The other part of the room is quiet.',materialClaims:[]};
   }
   assert.ok(opts.every(v=>v.action.parameters.item!==peerItem.id));
   offered=opts.find(v=>v.action.parameters.item===item.id)??null;
   // A paraphrase need not name the item: read the owner's read-only
   // owned_items context (NC4 e9e20731) and select the exact instance.
   const owned=packet.owned_items?.items?.find(v=>v.item_ref===item.id);
   assert.ok(!packet.owned_items?.items?.some(v=>v.item_ref===peerItem.id));
   if(!offered&&phase==='paraphrase'&&owned?.field_use_action)offered={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:structuredClone(owned.field_use_action)};
   if(!offered)return {text:'The vial is within reach.',materialClaims:[]};
   const {reason,...proposal}=structuredClone(offered);proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'use',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The equipment is ready.',materialClaims:[]};
 }};
 f.restart();
 const say=async(actor,text)=>{source=await f.authoredSource(actor,text);const origin=f.options.sourceAuthority.eventForReference(source.id),peer=actor==='pc2',start=root.sent.length;offered=null;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:peer?'private-pc2':'private',author:{id:peer?'u2':'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);return root.sent.slice(start).find(m=>m.content?.startsWith('Use one '+name+'?'));
 };
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 const click=(notice,id)=>({id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async b=>root.replies.push(b)});
 const inv=()=>f.options.readActorSnapshot('c','pc').data.inventory;
 const before=f.rules.readPcLife('c','pc'),printed=await say('pc','I break my Black Salt Ampoule in the vestibule.');
 assert.ok(printed);assert.equal(inv()[0].quantity,2);const choice=click(printed,'salt-printed');
 await emit(choice);assert.deepEqual(root.errors,[]);assert.equal(inv()[0].quantity,1);
 const scene=root.root.sceneStore.readers.readScene('c','s'),epoch=scene.authorityRevision??scene.revision;
 const first=f.rules.readEquipmentUseHistory('c','pc','s','u',epoch)[0];assert.equal(first.name,name);assert.equal(first.status,'use_recorded_not_current_effect');
 assert.deepEqual(f.rules.readFieldApplications('c','pc','u','s',epoch,f.turns),[]);
 phase='observe';await say('pc','What footprints are visible around the vestibule?');assert.equal(observations,1);
 const app=f.rules.readFieldApplications('c','pc','u','s',epoch,f.turns)[0];assert.equal(app.receipt_ref,first.receipt_ref);assert.deepEqual(app.observations,[excerpt]);
 phase='peer';await say('pc2','What equipment can I use?');assert.equal(peerChecks,1);assert.deepEqual(f.rules.readFieldApplications('c','pc2','u2','s',epoch,f.turns),[]);
 f.restart();await emit(choice);assert.deepEqual(root.errors,[]);assert.equal(inv()[0].quantity,1);assert.deepEqual(f.rules.readFieldApplications('c','pc','u','s',epoch,f.turns),[app]);
 phase='paraphrase';const next=await say('pc','I crack my remaining little vial of black salt to reveal unseen footprints in the vestibule.');
 assert.ok(offered,'exact owned field gear must be discoverable for an unambiguous paraphrase');
 assert.ok(next);assert.equal(inv()[0].quantity,1);
 // Another owner, or an unrelated user, cannot confirm this owner's offer.
 const offerState=()=>({inv:inv(),peer:f.options.readActorSnapshot('c','pc2').data.inventory,uses:f.rules.readEquipmentUseHistory('c','pc','s','u',epoch),peerUses:f.rules.readEquipmentUseHistory('c','pc2','s','u2',epoch),life:f.rules.readPcLife('c','pc')});
 for(const user of ['u2','intruder'])await intrudeOwnerControl(root,click(next,'salt-paraphrase'),offerState,/blue-tiled vestibule|owner-salt|footprints|Black Salt/,user);
 await emit(click(next,'salt-paraphrase'));assert.deepEqual(root.errors,[]);assert.equal(inv().length,0);
 const uses=f.rules.readEquipmentUseHistory('c','pc','s','u',epoch);assert.equal(uses.length,2);assert.notEqual(uses[0].receipt_ref,first.receipt_ref);assert.equal(uses[1].receipt_hash,first.receipt_hash);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.readFieldApplications('c','pc','u','s',epoch,f.turns),[app]);assert.equal(f.options.readActorSnapshot('c','pc2').data.inventory[0].quantity,1);
});

// M.04.608 negatives: an ambiguous paraphrase is never resolved by the
// runtime. A display name, another owner's instance or a missing instance
// produces no offer and no receipt; only an exact owned item_ref can.
test('ambiguous owned field gear paraphrase is never resolved by display name or another owner instance',async t=>{
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const name='Black Salt Ampoule',items=[{id:'salt-a',name,category:'consumable',quantity:1},{id:'salt-b',name,category:'consumable',quantity:1}],peerItem={id:'peer-salt',name,category:'consumable',quantity:1};
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Other Owner',data:{level:2,inventory:[peerItem],resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc}),root=f.f,old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:items};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 let source,variant=null,seen=null;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{throw Error('No dice for narrative field use');};
 root.rootOptions.provider={async generate({context:c,history}){
  if(c.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='native_environmental_equipment')return {text:'{"events":[],"applications":[]}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const packet=history[0].toolResults[0].result,owned=packet.owned_items?.items??[];seen=owned.map(v=>v.item_ref).sort();
   assert.doesNotMatch(JSON.stringify(packet),/peer-salt/);
   if(variant==='clarify')return {text:'Which of your two vials do you mean?',materialClaims:[]};
   const kind=owned[0].field_use_action.kind,item=variant==='display'?name:variant==='peer'?'peer-salt':variant==='missing'?null:'salt-b';
   return {toolCalls:[{id:'use',name:'action_propose',arguments:{source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind,parameters:{item,pressure:'calm',declaration:source.text}}}}]};
  }
  return {text:'The vials stay in your pocket.',materialClaims:[]};
 }};
 f.restart();
 const say=async text=>{source=await f.authoredSource('pc',text);const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();root.errors.length=0;
  return root.sent.slice(start).find(m=>m.content?.startsWith('Use one '));};
 const scene=root.root.sceneStore.readers.readScene('c','s'),epoch=scene.authorityRevision??scene.revision;
 const state=()=>({inv:f.options.readActorSnapshot('c','pc').data.inventory,peer:f.options.readActorSnapshot('c','pc2').data.inventory,uses:f.rules.readEquipmentUseHistory('c','pc','s','u',epoch),life:f.rules.readPcLife('c','pc')});
 const initial=state();
 for(const v of ['clarify','display','peer','missing']){
  variant=v;const notice=await say('I crack one of my little vials of black salt to look for unseen footprints.');
  assert.deepEqual(seen,['salt-a','salt-b'],v);assert.equal(notice,undefined,v);assert.deepEqual(state(),initial,v);
 }
 variant='exact';const notice=await say('I crack the second little vial of black salt to look for unseen footprints.');
 assert.ok(notice);assert.deepEqual(state(),initial);
});

// M.04.608 printed context beyond field use: a paraphrased contextual-roll
// request (Veiled City MODERN_EQUIPMENT.md, Veil Chalk; SRD p. 49 advantage)
// is selected by exact owned instance, offered privately, refused to other
// users, and its receipt stays with the owner. Ambiguity selects nothing.
test('paraphrased contextual-roll gear uses the exact owned instance through private confirmation',async t=>{
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const chalk={id:'own-chalk',name:'Veil Chalk',category:'item',quantity:1},thread={id:'own-thread',name:'Red Thread Kit',category:'item',quantity:1},peerChalk={id:'peer-chalk',name:'Veil Chalk',category:'item',quantity:1};
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Other Owner',data:{level:2,inventory:[peerChalk],resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc}),root=f.f,old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[chalk,thread]};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 let draws=0,pick=null,declaration=null,offered=null;const faces=[10,2,5],stakes='Success completes the declared task; failure leaves it incomplete.';
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[draws++];
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication'){
   offered=c.options.filter(v=>v.kind==='equipment.roll_context').map(v=>v.parameters.item).sort();
   assert.doesNotMatch(JSON.stringify(c),/peer-chalk/);
   const option=c.options.find(v=>v.kind==='equipment.roll_context'&&v.parameters.item===pick);
   if(!option)return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration,distance:null,bands:[],trait:'Instinct',difficulty:15,stakes})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(c.purpose==='post_roll_consequence')return {text:'The circle holds.',materialClaims:[]};
  return {text:'The outcome is uncertain.',materialClaims:[]};
 }};
 f.restart();
 const say=async text=>{declaration=text;const source=await f.authoredSource('pc',text),e=f.options.sourceAuthority.eventForReference(source.id);
  root.client.emit('messageCreate',{id:e.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);return source;};
 // Ambiguous: two eligible owned items, the GM clarifies; nothing is planned.
 pick=null;const vague=await say('I reach for my occult supplies to mark out some protection.');
 assert.deepEqual(offered,['own-chalk','own-thread']);assert.equal(f.rules.readNativeOwnerActionRollPlan('c',vague.id),null);assert.equal(draws,0);
 // Paraphrase without the printed name, exact instance selected by the GM.
 pick='own-chalk';const source=await say('I sketch a pale powder ring on the floor as a temporary occult boundary.');
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);const q=plan.prospectiveRequest.id;
 assert.equal(plan.prospectiveRequest.advantage,1);assert.equal(plan.prospectiveRequest.termProof.modifiers.filter(m=>m.stackKey==='equipment:context-odds').length,1);assert.equal(draws,0);
 const notice=root.sent.at(-1);assert.equal(notice.channelId,'private');assert.match(notice.content,/Advantage applies/);notice.createdTimestamp=10000;
 const choice={id:'chalk-roll-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
 const rollState=()=>({draws,plan:f.rules.readNativeOwnerActionRollPlan('c',source.id),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),life:f.rules.readPcLife('c','pc'),peer:f.options.readActorSnapshot('c','pc2').data.inventory});
 for(const user of ['u2','intruder'])await intrudeOwnerControl(root,choice,rollState,/pale powder|own-chalk|Advantage/,user);
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,3);
 const result=f.rules.readNativeOwnerActionIntrinsic('c',q);assert.equal(result.actorId,'pc');assert.equal(result.result.success,true);
 assert.deepEqual(f.options.readActorSnapshot('c','pc').data.inventory,[chalk,thread]);
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,3);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),result);
});

// M.03.18: House ADVERSARY_COMPENDIUM.md / No Appeal; SRD pp.51-52,94.
// A PC's successful clearance is the trigger, not the geometry after their
// subsequent declared travel. The already qualified NPC staged path is not
// sufficient for this distinct owner Action Roll path.
async function exercisePcClearanceTravel(t,{failed=false,beforeTravel=null,afterApproach=false,passReaction=false,freshTravel=false,heldTravel=false,rollbackTravel=false,incompleteDiscovery=false,changedPass=false,commitDrift=false,reconcileTravel=false,persistentFault=false,newlyEligible=false,selectedRollback=false,missingHead=false,zeroVisible=false,shared=false}={}){
 const {deliveredReactionConditionFixture}=await import('./helpers/delivered-reaction-condition-fixture.mjs');
 const {f,conditionRef}=await deliveredReactionConditionFixture(t,{visibleSaint:true,
  additionalNpcs:[{actorId:'saint',profileRef:'adversary:aster-vale-contractor'},{actorId:'executioner',profileRef:'adversary:pale-court-executioner'}],
  pairwiseRanges:[{first:'pc',second:'saint',band:'Close'},{first:'pc2',second:'saint',band:'Far'},{first:'pc2',second:'npc',band:'Close'},{first:'pc',second:'executioner',band:beforeTravel==='approach'||afterApproach?'Far':'Close'},{first:'pc2',second:'executioner',band:'Close'}]
 }),root=f.f;
 const executionerContact=f.observeTarget('executioner');
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 // Owner ruling 2026-12-18: the same recovery and travel at a table both players read, with the enemies described there.
 const table=shared?(await import('./helpers/shared-table.mjs')).openSharedTable(f):null,place=shared?'table':'private';
 if(shared){
  const label='The hall comes back into focus.';
  root.rootOptions.provider={generate:async({context:c})=>({text:c.purpose==='native_intent_adjudication'?'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}':c.purpose==='npc_spotlight'?'{"move":"pass"}':c.purpose==='encounter_adjudication'?'{"npcs":[],"ranges":[],"contacts":[]}':c.purpose?'{}':label,...(c.purpose?{}:{materialClaims:[]})})};
  f.restart();const look=await table.say(table.statement('table-look','I look around the hall.'));assert.deepEqual(root.errors,[]);
  const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc','saint','executioner']}));
  for(const [i,id] of ['npc','saint','executioner'].entries()){const old=f.rules.readTargetingHead('c','s','1','pc',id);f.rules.recordTargeting({...old.request,id:'table-contact-'+id,sourceRef:gm.id,sourceRevision:gm.revision,description:{sourceRef:look.id,sourceRevision:look.revision,start:[0,4,9][i],end:label.length},expectedRevision:old.revision},f.options);}
 }
 const statement=beforeTravel==='approach'?'I step toward the Executioner, then try to steady myself and regain my bearings.':beforeTravel==='retreat'?'I step away from the Executioner, then try to steady myself and regain my bearings.':afterApproach?'I try to steady myself and regain my bearings, then step toward the Executioner if I recover.':'I try to steady myself and regain my bearings, then step away if I recover.',source=shared?table.statement('table-recover',statement):await f.authoredSource('pc',statement),origin=shared?null:f.options.sourceAuthority.eventForReference(source.id);
 let draws=0,reactions=0,atReaction=null,gmCalls=0,freshSource=null,freshIntents=0,freshProjections=0;
 const before=f.rules.inspectEncounterNpc('c','s','executioner',f.options),fear=f.rules.fear.readPool('c').amount,spot=f.rules.readSpotlightCount('c','encounter','executioner');
 const ranges=()=>['npc','saint','executioner'].map(id=>f.rules.inspectEncounterRange('c','s','pc',id,f.options));
 const priorRanges=ranges(),conditionBefore=f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===conditionRef);
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{assert.ok(draws<2,'no extra entropy');return (failed?[1,2]:[12,5])[draws++];};
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication'&&freshSource&&c.utterance===freshSource.text){
   freshIntents++;const move=c.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(move,'fresh movement requires actual entitled geometry');assert.ok(move.parameters.updates.length);
   assert.equal(c.options.some(v=>v.kind==='condition.clear_no_roll'),false);
   assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Very Close');
   const updates=move.parameters.updates.map(v=>({actor:f.rules.inspectTarget(freshSource,v.target_ref,f.options).targetActorId,band:v.band}));
   assert.ok(updates.some(v=>v.actor==='executioner'&&v.band==='Very Close'));
   return {text:JSON.stringify({decision:'resolve',option:move.index,declaration:freshSource.text,distance:'Very Close',bands:updates.map(v=>v.actor==='executioner'?'Close':v.band)})};
  }
  if(c.purpose==='native_intent_adjudication'){
   const clear=c.options.find(v=>v.kind==='condition.clear_no_roll'),move=c.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(clear);assert.ok(move?.parameters.updates.length);
   return {text:JSON.stringify({decision:'roll',option:clear.index,declaration:source.text,distance:'Very Close',bands:move.parameters.updates.map(v=>beforeTravel||afterApproach?(f.rules.inspectTarget(source,v.target_ref,f.options).targetActorId==='executioner'?(beforeTravel==='approach'||afterApproach?'Close':'Far'):v.band):'Far'),...(!beforeTravel?{movement_timing:'after_success'}:{}),trait:'Instinct',difficulty:14,stakes:'Success clears the condition; failure leaves it in place.'})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move'){gmCalls++;return {text:'{"move":"defer"}'};}
  if(c.purpose==='npc_spotlight'){
   const move=c.options.find(v=>v.startsWith('condition_reaction:'));
   if(!move)return {text:'{"move":"pass"}'};
   reactions++;atReaction=f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band;
   if(!beforeTravel){
    const staged=f.rules.readPcClearMovementPlan('c',q),saved=f.rules.readNativeOwnerActionIntrinsic('c',q);
    assert.ok(staged);assert.equal(saved.stagedMovementRef,staged.id);assert.equal(saved.stagedMovementHash,hash(staged));
    assert.equal(f.rules.readPcClearMovementTerminal('c',q),null);assert.equal(f.rules.readNativePcNoRoll('c',source.id,true),null);
    assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===conditionRef).status,'cleared');
   }
   if(rollbackTravel){
    const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path'),db=new DatabaseSync(join(root.directory,'actions.sqlite'));
    try{db.exec("CREATE TRIGGER nc3_clear_terminal_fault BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'pc-post-clear-terminal:%' BEGIN SELECT RAISE(ABORT,'NC3 staged terminal write fault'); END;");}finally{db.close();}
    if(selectedRollback)return {text:JSON.stringify({move,distance:'Very Close',bands:[{actorId:'pc2',band:'Close'}]})};
    return {text:'{"move":"pass"}'};
   }
   if(passReaction||commitDrift)return {text:'{"move":"pass"}'};
   return {text:JSON.stringify({move,distance:'Very Close',bands:[{actorId:'pc2',band:'Close'}]})};
  }
  if(freshSource&&c.native_intent_resolution?.receipt?.effects_committed===true){
   freshProjections++;const projection=c.native_intent_resolution.receipt,text='The short step opens a little more space.';
   return {text,materialClaims:[{segment:0,kind:'mechanical_result',excerpt:text,receipt:{ref:projection.receipt_ref,effect:'movement_resolved',resource:'position',amount:1}}]};
  }
  return {text:'The hall comes back into focus.',materialClaims:[]};
 }};
 f.restart();if(shared)await table.say(source);else{root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();}assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);assert.equal(plan.input.effect.kind,'condition_recovery');assert.equal(plan.input.effect.movementAfter??false,!beforeTravel);assert.equal(plan.input.effect.movementOnSuccess??false,!beforeTravel);assert.ok(plan.input.effect.movement);assert.equal(draws,0);assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,beforeTravel==='approach'||afterApproach?'Far':'Close');
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const choice={id:'bundled-pc-clear-roll',client:root.client,guildId:'c',channelId:place,user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)};
 let removedContact=null;
 if(incompleteDiscovery){
  const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path'),db=new DatabaseSync(join(root.directory,'actions.sqlite'));
  try{
   const key=missingHead?'target-head:'+hash(['s',executionerContact.openingRevision,'pc','executioner']):'target-adjudication:'+hash(['c','contact-executioner']);if(!missingHead)assert.equal(executionerContact.id,key);assert.equal(f.rules.inspectTarget(source,executionerContact.targetRef,f.options).targetActorId,'executioner');
   removedContact=db.prepare('SELECT rowid,campaign,source,data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key);assert.ok(removedContact);assert.deepEqual(JSON.parse(removedContact.data),executionerContact);
   // Simulate a missing immutable targeting receipt only after recovery is committed.
   db.exec("CREATE TRIGGER nc3_clear_contact_fault AFTER INSERT ON vk3_action_events WHEN NEW.campaign='c' AND NEW.source='owner-action-intrinsic:"+hash(q)+"' BEGIN DELETE FROM vk3_action_events WHERE campaign='c' AND source='"+key+"'; END;");
  }finally{db.close();}
 }
 let commitDriftCount=0,passAtDrift=null,opAtDrift=null,withdrawnAtDrift=null;
 const originalFetch=root.channel.messages.fetch;
 const attempt='npc-spotlight:'+hash(['c',source.id,source.revision,choice.id]);
 if(commitDrift)root.channel.messages.fetch=async request=>{
  const message=await originalFetch(request);
  if(!commitDriftCount&&request.message===origin.messageId){
   const saved=root.root.knowledgeStore.proposal('c',attempt+':decision');
   if(saved?.move==='pass'){
    passAtDrift=saved;opAtDrift=root.root.knowledgeStore.proposal('c',attempt);
    assert.ok(opAtDrift);if(newlyEligible)assert.equal(opAtDrift.evidenceHash,hash([]));else assert.notEqual(opAtDrift.evidenceHash,hash([]));assert.equal(f.rules.readPcClearMovementTerminal('c',q),null);assert.equal(f.rules.readNativePcNoRoll('c',source.id,true),null);
    if(newlyEligible){
     assert.equal(reactions,0);assert.equal(f.rules.inspectTarget(source,executionerContact.targetRef,f.options).targetActorId,'executioner');
     const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['executioner']})),range=f.rules.inspectEncounterRange('c','s','pc','executioner',f.options);assert.equal(range.band,'Far');
     const rangeUpdates=f.rules.inspectNpcMovementRanges('c','s','executioner',f.options).filter(v=>v.actorId!=='pc').map(({actorId,range})=>({actorId,band:range.band,expectedRangeHash:hash(range)}));
     withdrawnAtDrift=f.rules.commitNpcSpotlightMovement({campaignId:'c',id:'nc3-independent-range-drift',sceneId:'s',npcId:'executioner',actorId:'pc',band:'Close',distance:'Close',expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision,rangeUpdates},f.options);
    }else{
    const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['executioner']}));
    withdrawnAtDrift=f.rules.recordTargeting({...executionerContact.request,id:'nc3-withdraw-executioner-before-movement-commit',sourceRef:gm.id,sourceRevision:gm.revision,availability:'unavailable',description:null,expectedRevision:executionerContact.revision},f.options);
    }
    commitDriftCount++;
   }
  }
  return message;
 };
 let lostNotice=0;
 const deliver=root.channel.send;
 if(heldTravel)root.channel.send=async payload=>{
  const sent=await deliver(payload);
  if(payload.content?.includes('reacts to your recovery, marking')){lostNotice++;throw Error('NC3 lost immediate clearance reaction acknowledgement');}
  return sent;
 };
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();
 if(!heldTravel&&!rollbackTravel&&!incompleteDiscovery&&!commitDrift)assert.deepEqual(root.errors,[]);
 const clear=f.rules.readNativePcNoRoll('c',source.id),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
 if(commitDrift){
  root.channel.messages.fetch=originalFetch;
  assert.equal(commitDriftCount,1);if(newlyEligible){assert.equal(withdrawnAtDrift.cost.fear,1);assert.equal(withdrawnAtDrift.spotlight.actorId,'executioner');assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Close');}else{assert.equal(withdrawnAtDrift.availability,'unavailable');assert.equal(withdrawnAtDrift.revision,executionerContact.revision+1);}
  assert.equal(f.options.sourceAuthority.revalidate(source),true);
  const scope=f.rules.describeImmediateReactionTargets(source,f.options);assert.ok(scope.targets.length);
  if(newlyEligible){
   assert.equal(f.rules.inspectTarget(source,executionerContact.targetRef,f.options).targetActorId,'executioner');assert.ok(scope.targets.some(v=>v.target_ref===executionerContact.targetRef));
   assert.match(root.errors.map(v=>v.message).join(' '),/Immediate reaction eligibility requires reconciliation|Current independently controlled|GM source|GM authority|NPC spotlight/);
  }else{
   assert.throws(()=>f.rules.inspectTarget(source,executionerContact.targetRef,f.options),/Current entitled target adjudication required/);
   assert.ok(!scope.targets.some(v=>v.target_ref===executionerContact.targetRef));
   assert.match(root.errors.map(v=>v.message).join(' '),/Immediate reaction eligibility requires reconciliation/);
  }
  assert.ok(root.replies.some(v=>v.content?.includes('Dependent movement awaits immediate reaction reconciliation.')));assert.ok(!root.replies.some(v=>v.content?.includes('Then moved')));if(newlyEligible)assert.ok(root.replies.some(v=>v.content?.includes('dependent movement remains pending.')));
  const stage=f.rules.readPcClearMovementPlan('c',q);assert.equal(stage.clearHash,hash(clear));assert.equal(intrinsic.stagedMovementHash,hash(stage));assert.equal(intrinsic.result.success,true);
  const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path');
  const resolution=()=>{const db=new DatabaseSync(join(root.directory,'actions.sqlite'),{readOnly:true});try{return db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c','pc-post-clear-resolution:'+hash(q))??null;}finally{db.close();}};
  const snapshot=()=>({clear:f.rules.readNativePcNoRoll('c',source.id),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),stage:f.rules.readPcClearMovementPlan('c',q),terminal:f.rules.readPcClearMovementTerminal('c',q),move:f.rules.readNativePcNoRoll('c',source.id,true),resolution:resolution(),op:root.root.knowledgeStore.proposal('c',attempt),pass:root.root.knowledgeStore.proposal('c',attempt+':decision'),life:f.rules.readPcLife('c','pc'),pool:f.rules.fear.readPool('c'),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),spot:f.rules.readSpotlightCount('c','encounter','executioner'),ranges:ranges(),condition:f.rules.readNativePcReactionConditionWindow('c','pc')});
  const held=snapshot();assert.deepEqual(held.op,opAtDrift);assert.deepEqual(held.pass,passAtDrift);assert.equal(held.terminal,null);assert.equal(held.move,null);assert.equal(held.resolution,null);if(newlyEligible){assert.deepEqual(held.ranges.slice(0,2),priorRanges.slice(0,2));assert.equal(held.ranges[2].band,'Close');assert.equal(held.pool.amount,fear-1);assert.deepEqual(held.spot,withdrawnAtDrift.spotlight);assert.deepEqual(f.rules.readNpcSpotlightMovement('c','nc3-independent-range-drift'),withdrawnAtDrift);}else{assert.deepEqual(held.ranges,priorRanges);assert.equal(held.pool.amount,fear);assert.deepEqual(held.spot,spot);}assert.deepEqual(held.npc,before);assert.equal(held.condition.conditions.find(v=>v.id===conditionRef).status,'cleared');assert.equal(draws,2);assert.equal(reactions,Number(!newlyEligible));assert.equal(gmCalls,0);
  const sent=root.sent.length,replies=root.replies.length;
  f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(snapshot(),held);assert.equal(draws,2);assert.equal(reactions,Number(!newlyEligible));assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies);
  return;
 }
 if(incompleteDiscovery){
  const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path');
  const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
  let observed;
  try{
   assert.ok(clear);assert.equal(clear.kind,'native_pc_condition_clear');assert.equal(intrinsic.result.success,true);assert.equal(draws,2);
   const stage=f.rules.readPcClearMovementPlan('c',q);assert.equal(stage.clearHash,hash(clear));assert.equal(intrinsic.stagedMovementHash,hash(stage));
   assert.equal(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',removedContact.source),undefined);
   if(missingHead){
    assert.deepEqual(f.rules.readTargetingAdjudication('c',executionerContact.id),executionerContact);
    assert.equal(f.rules.readTargetingHead('c','s',executionerContact.openingRevision,'pc','executioner'),null);
    assert.throws(()=>f.rules.describeImmediateReactionTargets(source,f.options),/Immediate reaction contact ancestry requires reconciliation/);
   }
   assert.throws(()=>f.rules.inspectTarget(source,executionerContact.targetRef,f.options),/Current entitled target adjudication required/);
   const visible=f.rules.describeTargets(source,f.options);assert.ok(visible.targets.length);assert.ok(!visible.targets.some(v=>v.target_ref===executionerContact.targetRef));
   const attempt='npc-spotlight:'+hash(['c',source.id,source.revision,choice.id]);
   observed={opportunity:root.root.knowledgeStore.proposal('c',attempt),decision:root.root.knowledgeStore.proposal('c',attempt+':decision'),terminal:f.rules.readPcClearMovementTerminal('c',q),move:f.rules.readNativePcNoRoll('c',source.id,true),ranges:ranges(),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),fear:f.rules.fear.readPool('c'),spot:f.rules.readSpotlightCount('c','encounter','executioner'),errors:root.errors,replies:root.replies.map(v=>v.content)};
   console.log('NC3 incomplete discovery '+JSON.stringify({visible:visible.targets.length,opportunity:observed.opportunity?.evidenceHash??null,decision:observed.decision?.move??null,terminal:observed.terminal?.reason??null,effectsCommitted:observed.terminal?.effectsCommitted??null,move:observed.move?.id??null,ranges:observed.ranges.map(v=>v.band),errors:observed.errors.map(v=>v.message),replies:observed.replies}));
   assert.equal(reactions,0);assert.deepEqual(observed.npc,before);assert.equal(observed.fear.amount,fear);assert.deepEqual(observed.spot,spot);
   assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===conditionRef).status,'cleared');
  }finally{
   db.exec('DROP TRIGGER nc3_clear_contact_fault');
   if(!db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',removedContact.source))db.prepare('INSERT INTO vk3_action_events(rowid,campaign,source,data) VALUES(?,?,?,?)').run(removedContact.rowid,removedContact.campaign,removedContact.source,removedContact.data);
   db.close();
  }
  assert.equal(observed.decision,null,'unreconciled known contact must not be treated as verified empty reaction scope');
  assert.equal(observed.terminal,null);assert.equal(observed.move,null);assert.deepEqual(observed.ranges,priorRanges);
  assert.ok(observed.replies.some(v=>v?.includes('Dependent movement awaits immediate reaction reconciliation.')));
  if(missingHead){
   assert.equal(observed.opportunity,null);assert.ok(observed.replies.some(v=>v?.includes('dependent movement remains pending.')));assert.ok(!observed.replies.some(v=>v?.includes('Native action resolved.')||v?.includes('Then moved')));
   const stage=f.rules.readPcClearMovementPlan('c',q),life=f.rules.readPcLife('c','pc'),action=f.rules.read('c',q),ref='npc-condition-reaction:'+hash([clear.id,'executioner','adversary:pale-court-executioner:no-appeal']);
   assert.equal(f.rules.readNpcSpotlightMovement('c',ref),null);assert.deepEqual(f.rules.readTargetingHead('c','s',executionerContact.openingRevision,'pc','executioner'),executionerContact);
   root.errors.length=0;f.restart();assert.equal(f.rules.inspectTarget(source,executionerContact.targetRef,f.options).targetActorId,'executioner');
   if(zeroVisible){
    const heads=['npc','saint','executioner'].map(id=>f.rules.readTargetingHead('c','s',executionerContact.openingRevision,'pc',id));
    assert.equal(heads.length,3);assert.ok(heads.every(h=>h.availability==='available'));
    const withdrawn=heads.map(h=>{
     const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:[h.targetActorId]}));
     return f.rules.recordTargeting({...h.request,id:'nc3-zero-visible-'+h.targetActorId,sourceRef:gm.id,sourceRevision:gm.revision,availability:'unavailable',description:null,expectedRevision:h.revision},f.options);
    });
    assert.equal(f.options.sourceAuthority.revalidate(source),true);
    for(let i=0;i<heads.length;i++){
     const h=heads[i],w=withdrawn[i];assert.equal(w.availability,'unavailable');assert.equal(w.revision,h.revision+1);
     assert.deepEqual(f.rules.readTargetingHead('c','s',h.openingRevision,'pc',h.targetActorId),w);
     assert.deepEqual(f.rules.readTargetingAdjudication('c',h.id),h);assert.throws(()=>f.rules.inspectTarget(source,h.targetRef,f.options),/Current entitled target adjudication required/);
    }
    const strict=()=>f.rules.describeImmediateReactionTargets(source,f.options);
    assert.deepEqual(strict(),{status:'available',targets:[],effects_committed:false});
    assert.deepEqual(f.rules.describeTargets(source,f.options),strict());
    const snapshot=()=>({clear:f.rules.readNativePcNoRoll('c',source.id),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),stage:f.rules.readPcClearMovementPlan('c',q),terminal:f.rules.readPcClearMovementTerminal('c',q),move:f.rules.readNativePcNoRoll('c',source.id,true),reaction:f.rules.readNpcSpotlightMovement('c',ref),op:root.root.knowledgeStore.proposal('c',attempt),selection:root.root.knowledgeStore.proposal('c',attempt+':decision'),life:f.rules.readPcLife('c','pc'),action:f.rules.read('c',q),pool:f.rules.fear.readPool('c'),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),spot:f.rules.readSpotlightCount('c','encounter','executioner'),ranges:ranges(),condition:f.rules.readNativePcReactionConditionWindow('c','pc')});
    const held=snapshot();assert.equal(held.op,null);assert.equal(held.selection,null);assert.equal(held.terminal,null);assert.equal(held.move,null);assert.equal(held.reaction,null);assert.deepEqual(held.ranges,priorRanges);assert.deepEqual(held.life,life);assert.deepEqual(held.action,action);assert.deepEqual(held.stage,stage);assert.deepEqual(held.clear,clear);assert.deepEqual(held.intrinsic,intrinsic);
    const retry={id:'nc3-zero-visible-reconcile',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:30000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'reconcile',getString:()=>q},deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
    const sent=root.sent.length,replies=root.replies.length;
    f.restart();assert.deepEqual(strict(),{status:'available',targets:[],effects_committed:false});root.client.emit('interactionCreate',retry);await root.root.drain();
    assert.deepEqual(snapshot(),held);assert.equal(draws,2);assert.equal(reactions,0);assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies+2);
    assert.match(root.errors.map(v=>v.message).join(' '),/Dependent owner travel awaits immediate clearance reaction reconciliation/);
    const reply=root.replies.at(-1).content;assert.match(reply,/held or needs reconciliation|dependent movement remains pending/);assert.doesNotMatch(reply,/Native action resolved\.|Then moved|Executioner|target:/i);
    const finalReplies=root.replies.length;
    for(const e of [retry,choice]){f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(snapshot(),held);assert.deepEqual(strict(),{status:'available',targets:[],effects_committed:false});assert.equal(draws,2);assert.equal(reactions,0);assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,finalReplies);}
    return;
   }
   const retry={id:'nc3-head-restore-reconcile',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:30000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'reconcile',getString:()=>q},deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
   root.client.emit('interactionCreate',retry);await root.root.drain();assert.deepEqual(root.errors,[]);
   const reaction=f.rules.readNpcSpotlightMovement('c',ref),terminal=f.rules.readPcClearMovementTerminal('c',q),op=root.root.knowledgeStore.proposal('c',attempt),selection=root.root.knowledgeStore.proposal('c',attempt+':decision');
   assert.ok(op);assert.notEqual(op.evidenceHash,hash([]));assert.match(selection.move,/^condition_reaction:/);assert.equal(selection.input.id,ref);
   assert.ok(reaction);assert.equal(reaction.cost.npcStress,1);assert.ok(terminal);assert.equal(terminal.reason,'current_movement_authority_changed');assert.equal(terminal.effectsCommitted,false);assert.equal(terminal.reactionRef,reaction.id);assert.equal(terminal.reactionHash,hash(reaction));assert.equal(terminal.movementRef,null);assert.equal(f.rules.readNativePcNoRoll('c',source.id,true),null);
   assert.equal(atReaction,'Close');assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Very Close');assert.equal(f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,before.stress.current+1);
   assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.read('c',q),action);assert.deepEqual(f.rules.readPcClearMovementPlan('c',q),stage);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readNativePcNoRoll('c',source.id),clear);
   assert.equal(f.rules.fear.readPool('c').amount,fear);assert.deepEqual(f.rules.readSpotlightCount('c','encounter','executioner'),spot);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);
   assert.match(root.replies.at(-1).content,/No dice were redrawn\. Roll effects recorded\. Planned movement requires fresh GM adjudication\./);
   const notices=()=>root.sent.filter(m=>m.content?.includes('reacts to your recovery, marking'));assert.equal(notices().length,1);
   const snapshot=()=>({clear:f.rules.readNativePcNoRoll('c',source.id),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),stage:f.rules.readPcClearMovementPlan('c',q),terminal:f.rules.readPcClearMovementTerminal('c',q),move:f.rules.readNativePcNoRoll('c',source.id,true),reaction:f.rules.readNpcSpotlightMovement('c',ref),op:root.root.knowledgeStore.proposal('c',attempt),selection:root.root.knowledgeStore.proposal('c',attempt+':decision'),life:f.rules.readPcLife('c','pc'),action:f.rules.read('c',q),pool:f.rules.fear.readPool('c'),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),spot:f.rules.readSpotlightCount('c','encounter','executioner'),ranges:ranges(),condition:f.rules.readNativePcReactionConditionWindow('c','pc')});
   const settled=snapshot(),sent=root.sent.length,replies=root.replies.length;
   for(const e of [retry,choice]){f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snapshot(),settled);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies);assert.equal(notices().length,1);}
  }
  return;
 }
 if(rollbackTravel){
  const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path');
  const stage=f.rules.readPcClearMovementPlan('c',q),ref='npc-condition-reaction:'+hash([clear.id,'executioner','adversary:pale-court-executioner:no-appeal']);
  const readDecision=()=>{const db=new DatabaseSync(join(root.directory,'actions.sqlite'),{readOnly:true});try{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c','pc-post-clear-resolution:'+hash(q));return row?JSON.parse(row.data):null;}finally{db.close();}};
  const history=()=>({clear:f.rules.readNativePcNoRoll('c',source.id),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),stage:f.rules.readPcClearMovementPlan('c',q),action:f.rules.read('c',q),life:f.rules.readPcLife('c','pc'),pool:f.rules.fear.readPool('c'),condition:f.rules.readNativePcReactionConditionWindow('c','pc'),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),spot:f.rules.readSpotlightCount('c','encounter','executioner'),reaction:f.rules.readNpcSpotlightMovement('c',ref)});
  const state=()=>({history:history(),decision:readDecision(),terminal:f.rules.readPcClearMovementTerminal('c',q),move:f.rules.readNativePcNoRoll('c',source.id,true),ranges:ranges()});
  const held=state();assert.ok(stage);assert.equal(stage.clearHash,hash(clear));assert.equal(intrinsic.stagedMovementHash,hash(stage));
  assert.match(root.errors.map(e=>e.message).join(' '),/NC3 staged terminal write fault/);
  if(selectedRollback){
   const attempt='npc-spotlight:'+hash(['c',source.id,source.revision,choice.id]),op=root.root.knowledgeStore.proposal('c',attempt),selection=root.root.knowledgeStore.proposal('c',attempt+':decision');
   assert.ok(op);assert.match(selection.move,/^condition_reaction:/);assert.equal(selection.input.id,ref);assert.ok(held.history.reaction);assert.equal(held.history.reaction.cost.npcStress,1);
   assert.equal(held.history.npc.stress.current,before.stress.current+1);assert.equal(held.history.pool.amount,fear);assert.deepEqual(held.history.spot,spot);assert.equal(held.history.condition.conditions.find(v=>v.id===conditionRef).status,'cleared');assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Very Close');
   assert.equal(held.decision,null);assert.equal(held.terminal,null);assert.equal(held.move,null);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);
   const reply=root.replies.at(-1).content;assert.match(reply,/Vulnerable cleared/);assert.match(reply,/dependent movement remains pending\./);assert.doesNotMatch(reply,/Native action resolved\.|Then moved/);
   const notices=()=>root.sent.filter(m=>m.content?.includes('reacts to your recovery, marking'));assert.equal(notices().length,1);
   const sent=root.sent.length,originalNotice=notices()[0];
   const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{db.exec('DROP TRIGGER nc3_clear_terminal_fault');}finally{db.close();}
   root.errors.length=0;f.restart();assert.deepEqual(state(),held);
   const reconcile={id:'nc3-selected-clearance-reconcile',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:30000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'reconcile',getString:()=>q},deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
   root.client.emit('interactionCreate',reconcile);await root.root.drain();assert.deepEqual(root.errors,[]);
   const retired=state();assert.deepEqual(retired.history,held.history);assert.deepEqual(retired.ranges,held.ranges);assert.equal(retired.move,null);assert.ok(retired.decision);assert.ok(retired.terminal);
   assert.equal(retired.decision.move,selection.move);assert.equal(retired.decision.planHash,hash(stage));assert.equal(retired.terminal.decisionHash,hash(retired.decision));assert.equal(retired.terminal.reactionRef,held.history.reaction.id);assert.equal(retired.terminal.reactionHash,hash(held.history.reaction));assert.equal(retired.terminal.reason,'current_movement_authority_changed');assert.equal(retired.terminal.effectsCommitted,false);assert.equal(retired.terminal.movementRef,null);
   const recoveredReply=root.replies.at(-1).content;assert.match(recoveredReply,/Saved roll: Hope die 12 \| Fear die 5/);assert.match(recoveredReply,/No dice were redrawn\. Roll effects recorded\. Planned movement requires fresh GM adjudication\./);assert.doesNotMatch(recoveredReply,/Native action resolved\.|Then moved|dependent movement remains pending/);
   assert.equal(notices().length,1);assert.deepEqual(notices()[0],originalNotice);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);
   assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt),op);assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt+':decision'),selection);
   const finalSent=root.sent.length,replies=root.replies.length;
   for(const e of [reconcile,choice]){f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),retired);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);assert.equal(root.sent.length,finalSent);assert.equal(root.replies.length,replies);assert.equal(notices().length,1);}
   return;
  }
  assert.equal(held.decision,null);assert.equal(held.terminal,null);assert.equal(held.move,null);assert.equal(held.history.reaction,null);assert.deepEqual(held.ranges,priorRanges);assert.deepEqual(held.history.npc,before);assert.equal(held.history.pool.amount,fear);assert.deepEqual(held.history.spot,spot);assert.equal(held.history.condition.conditions.find(v=>v.id===conditionRef).status,'cleared');
  assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);
  assert.ok(root.replies.some(v=>v.content?.includes('Dependent movement awaits immediate reaction reconciliation.')));
  assert.equal(root.replies.some(v=>v.content?.includes('Then moved')),false);
  if(reconcileTravel){
   const reply=root.replies.at(-1).content;
   assert.match(reply,/Vulnerable cleared/);assert.match(reply,/Roll effects recorded; dependent movement remains pending\./);assert.doesNotMatch(reply,/Native action resolved\.|Then moved/);
  }
  if(persistentFault){
   const attempt='npc-spotlight:'+hash(['c',source.id,source.revision,choice.id]),op=root.root.knowledgeStore.proposal('c',attempt),pass=root.root.knowledgeStore.proposal('c',attempt+':decision');
   assert.ok(op);assert.equal(pass.move,'pass');
   root.errors.length=0;f.restart();assert.deepEqual(state(),held);
   const retry={id:'nc3-clearance-persistent-reconcile',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:30000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'reconcile',getString:()=>q},deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
   const sent=root.sent.length,replyCount=root.replies.length;
   root.client.emit('interactionCreate',retry);await root.root.drain();
   assert.deepEqual(state(),held);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);
   assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt),op);assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt+':decision'),pass);
   assert.match(root.errors.map(v=>v.message).join(' '),/NC3 staged terminal write fault/);
   assert.equal(root.replies.length,replyCount+2);
   const reply=root.replies.at(-1).content;
   assert.match(reply,/held or needs reconciliation|dependent movement remains pending/);assert.doesNotMatch(reply,/Native action resolved\.|Then moved|Planned movement requires fresh GM adjudication/);
   const replies=root.replies.length;
   f.restart();root.client.emit('interactionCreate',retry);await root.root.drain();
   assert.deepEqual(state(),held);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies);
   assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt),op);assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt+':decision'),pass);
  }
  const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{db.exec('DROP TRIGGER nc3_clear_terminal_fault');}finally{db.close();}
  root.errors.length=0;f.restart();assert.deepEqual(state(),held);
  if(changedPass){
   const attempt='npc-spotlight:'+hash(['c',source.id,source.revision,choice.id]),op=root.root.knowledgeStore.proposal('c',attempt),pass=root.root.knowledgeStore.proposal('c',attempt+':decision');
   assert.ok(op);assert.notEqual(op.evidenceHash,hash([]));assert.equal(pass.move,'pass');
   const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['executioner']}));
   const withdrawn=f.rules.recordTargeting({...executionerContact.request,id:'nc3-withdraw-executioner-after-saved-pass',sourceRef:gm.id,sourceRevision:gm.revision,availability:'unavailable',description:null,expectedRevision:executionerContact.revision},f.options);
   assert.equal(withdrawn.availability,'unavailable');assert.equal(withdrawn.revision,executionerContact.revision+1);
   assert.equal(f.options.sourceAuthority.revalidate(source),true);
   assert.throws(()=>f.rules.inspectTarget(source,executionerContact.targetRef,f.options),/Current entitled target adjudication required/);
   const scope=f.rules.describeImmediateReactionTargets(source,f.options);assert.ok(scope.targets.length);assert.ok(!scope.targets.some(v=>v.target_ref===executionerContact.targetRef));
   assert.deepEqual(state(),held);
   const sent=root.sent.length,replies=root.replies.length;
   f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();
   assert.deepEqual(state(),held);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies);
   assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt),op);assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt+':decision'),pass);
   assert.match(root.errors.map(v=>v.message).join(' '),/Dependent owner travel awaits immediate clearance reaction reconciliation|Immediate reaction eligibility requires reconciliation/);
   if(reconcileTravel){
    const retry={id:'nc3-clearance-stale-reconcile',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:30000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'reconcile',getString:()=>q},deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
    root.errors.length=0;f.restart();root.client.emit('interactionCreate',retry);await root.root.drain();
    assert.deepEqual(state(),held);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies+2);
    assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt),op);assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt+':decision'),pass);
    assert.match(root.errors.map(v=>v.message).join(' '),/Dependent owner travel awaits immediate clearance reaction reconciliation|Immediate reaction eligibility requires reconciliation/);
    const reply=root.replies.at(-1).content;assert.match(reply,/held or needs reconciliation|dependent movement remains pending/);assert.doesNotMatch(reply,/Native action resolved\.|Then moved|Planned movement requires fresh GM adjudication/);
    const replyCount=root.replies.length;
    f.restart();root.client.emit('interactionCreate',retry);await root.root.drain();assert.deepEqual(state(),held);assert.equal(root.replies.length,replyCount);assert.equal(root.sent.length,sent);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);
    f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(state(),held);assert.equal(root.replies.length,replyCount);assert.equal(root.sent.length,sent);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);
    assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt),op);assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt+':decision'),pass);
    return;
   }
   const errors=root.errors.length;
   f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();
   assert.deepEqual(state(),held);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies);
   assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt),op);assert.deepEqual(root.root.knowledgeStore.proposal('c',attempt+':decision'),pass);assert.ok(root.errors.length>=errors);
   return;
  }
  const reconciliation={id:'nc3-clearance-travel-reconcile',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:30000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'reconcile',getString:()=>q},deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
  root.client.emit('interactionCreate',reconcileTravel?reconciliation:choice);await root.root.drain();assert.deepEqual(root.errors,[]);
  if(reconcileTravel){
   const reply=root.replies.at(-1).content;
   assert.match(reply,/Saved roll: Hope die 12 \| Fear die 5/);assert.match(reply,/No dice were redrawn\. Native action resolved\./);assert.doesNotMatch(reply,/dependent movement remains pending|requires fresh GM adjudication|further effects require reconciliation/);
  }
  const recovered=state();assert.deepEqual(recovered.history,held.history);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);
  assert.ok(recovered.decision,'recorded pass must recover the movement transaction');assert.equal(recovered.decision.move,'pass');assert.equal(recovered.decision.planHash,hash(stage));
  assert.ok(recovered.move);assert.equal(recovered.terminal.effectsCommitted,true);assert.equal(recovered.terminal.decisionHash,hash(recovered.decision));assert.equal(recovered.terminal.movementRef,recovered.move.id);assert.equal(recovered.terminal.movementHash,hash(recovered.move));assert.deepEqual(recovered.move.rollProof,stage.proof);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Far');
  const sent=root.sent.length,replies=root.replies.length;
  f.restart();root.client.emit('interactionCreate',reconcileTravel?reconciliation:choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),recovered);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies);
  if(reconcileTravel){
   f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),recovered);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies);
  }
  return;
 }
 if(heldTravel){
  assert.equal(lostNotice,1);assert.match(root.errors.map(e=>e.message).join(' '),/NC3 lost immediate clearance reaction acknowledgement/);
  const ref='npc-condition-reaction:'+hash([clear.id,'executioner','adversary:pale-court-executioner:no-appeal']),reaction=f.rules.readNpcSpotlightMovement('c',ref),stage=f.rules.readPcClearMovementPlan('c',q);
  assert.ok(reaction);assert.equal(reaction.cost.npcStress,1);assert.equal(stage.clearHash,hash(clear));assert.equal(intrinsic.stagedMovementHash,hash(stage));
  assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Very Close');
  assert.ok(root.replies.some(v=>v.content?.includes('Dependent movement awaits immediate reaction reconciliation.')),'owner must receive truthful held movement status');
  assert.equal(root.replies.some(v=>v.content?.includes('Then moved')),false);
  const historical=()=>({clear:f.rules.readNativePcNoRoll('c',source.id),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),stage:f.rules.readPcClearMovementPlan('c',q),terminal:f.rules.readPcClearMovementTerminal('c',q),move:f.rules.readNativePcNoRoll('c',source.id,true),reaction:f.rules.readNpcSpotlightMovement('c',ref),life:f.rules.readPcLife('c','pc'),pool:f.rules.fear.readPool('c'),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),condition:f.rules.readNativePcReactionConditionWindow('c','pc'),spot:f.rules.readSpotlightCount('c','encounter','executioner')});
  const held=historical();assert.equal(held.terminal,null);assert.equal(held.move,null);assert.equal(held.condition.conditions.find(v=>v.id===conditionRef).status,'cleared');assert.equal(held.npc.stress.current,before.stress.current+1);assert.equal(held.pool.amount,fear);
  root.errors.length=0;root.channel.send=deliver;
  f.restart();
  freshSource=await f.authoredSource('pc','I abandon the earlier retreat. Instead I take a short step away from the Executioner along the clear floor.');
  const e=f.options.sourceAuthority.eventForReference(freshSource.id),message={id:e.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:freshSource.text,webhookId:null,system:false};
  root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.equal(freshIntents,1);assert.equal(freshProjections,1);
  const move=f.rules.readNativePcNoRoll('c',freshSource.id);assert.ok(move,'later explicit owner movement must have its own receipt');assert.equal(move.kind,'native_pc_movement');assert.equal(move.request.sourceRef,freshSource.id);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Close');assert.deepEqual(historical(),held);
  const turn=f.turns.inspectNative('c',freshSource.id);assert.equal(turn.status,'published');assert.ok(turn.data.draft.receiptDependencies.some(v=>v.receiptRef===move.id));
  const sent=root.sent.length,finalRanges=ranges();
  f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(historical(),held);assert.deepEqual(f.rules.readNativePcNoRoll('c',freshSource.id),move);assert.deepEqual(ranges(),finalRanges);assert.equal(root.sent.length,sent);
  // Re-delivery of the original Roll must not resurrect the obsolete travel.
  f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(historical(),held);assert.deepEqual(ranges(),finalRanges);assert.equal(root.sent.length,sent);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(freshIntents,1);assert.equal(freshProjections,1);assert.equal(gmCalls,0);assert.equal(lostNotice,1);
  return;
 }
 if(failed||beforeTravel){assert.equal(f.rules.readPcClearMovementPlan('c',q),null);assert.equal(f.rules.readPcClearMovementTerminal('c',q),null);}
 if(failed){
  assert.equal(draws,2);assert.equal(intrinsic.result.success,false);assert.equal(intrinsic.result.duality,'Fear');assert.equal(intrinsic.effectRef,null);assert.equal(intrinsic.movementRef,undefined);assert.equal(clear,null);assert.equal(f.rules.readNativePcNoRoll('c',source.id,true),null);
  assert.deepEqual(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===conditionRef),conditionBefore);assert.equal(conditionBefore.status,'active');assert.deepEqual(ranges(),priorRanges);
  assert.equal(reactions,0);assert.deepEqual(f.rules.inspectEncounterNpc('c','s','executioner',f.options),before);assert.deepEqual(f.rules.readSpotlightCount('c','encounter','executioner'),spot);assert.equal(f.rules.fear.readPool('c').amount,Math.min(12,fear+1));
  const snapshot=()=>({life:f.rules.readPcLife('c','pc'),fear:f.rules.fear.readPool('c'),action:f.rules.read('c',q),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),settlement:f.rules.readActionRollSettlement('c',q),ranges:ranges(),condition:f.rules.readNativePcReactionConditionWindow('c','pc'),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),spotlight:f.rules.readSpotlightCount('c','encounter','executioner'),sent:root.sent.length});
  const saved=snapshot(),calls=gmCalls;
  f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(reactions,0);assert.equal(gmCalls,calls);assert.deepEqual(snapshot(),saved);
  return;
 }
 assert.equal(clear?.kind,'native_pc_condition_clear');assert.equal(intrinsic.result.success,true);assert.equal(intrinsic.result.duality,'Hope');assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===conditionRef).status,'cleared');assert.equal(draws,2);
 const reactionRef='npc-condition-reaction:'+hash([clear.id,'executioner','adversary:pale-court-executioner:no-appeal']);
 if(!beforeTravel){
  const stage=f.rules.readPcClearMovementPlan('c',q),terminal=f.rules.readPcClearMovementTerminal('c',q),move=f.rules.readNativePcNoRoll('c',source.id,true),reaction=f.rules.readNpcSpotlightMovement('c',reactionRef);
  assert.ok(stage);assert.ok(terminal);assert.equal(stage.id,'pc-post-clear-plan:'+hash(q));assert.equal(stage.kind,'native_pc_post_clear_plan');assert.equal(stage.requestRef,q);assert.equal(stage.planHash,hash(f.rules.readNativeOwnerActionPlanForRequest('c',q)));assert.equal(stage.clearRef,clear.id);assert.equal(stage.clearHash,hash(clear));assert.deepEqual(stage.proof,clear.rollProof);assert.deepEqual(stage.request,plan.input.effect.movement);assert.equal(stage.requestHash,hash(stage.request));
  assert.equal(intrinsic.stagedMovementRef,stage.id);assert.equal(intrinsic.stagedMovementHash,hash(stage));assert.equal(intrinsic.movementRef,undefined);assert.equal(intrinsic.movementHash,undefined);
  assert.equal(terminal.id,'pc-post-clear-terminal:'+hash(q));assert.equal(terminal.planRef,stage.id);assert.equal(terminal.planHash,hash(stage));assert.equal(terminal.intrinsicRef,intrinsic.id);assert.equal(terminal.intrinsicHash,hash(intrinsic));
  const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path');
  const readJournal=()=>{const db=new DatabaseSync(join(root.directory,'actions.sqlite'),{readOnly:true});try{return [clear.id,stage.id,intrinsic.id,...(reaction?[reaction.id]:[]),terminal.decisionRef,...(move?[move.id]:[]),terminal.id].map(id=>db.prepare('SELECT rowid,data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',id));}finally{db.close();}};
  const journal=readJournal();assert.ok(journal.every(Boolean));assert.ok(journal.every((v,i)=>!i||v.rowid>journal[i-1].rowid));const decision=JSON.parse(journal[reaction?4:3].data);
  assert.equal(decision.id,terminal.decisionRef);assert.equal(hash(decision),terminal.decisionHash);assert.equal(decision.planHash,hash(stage));
  if(afterApproach||passReaction){assert.equal(decision.move,'pass');assert.equal(reaction,null);assert.equal(terminal.reactionRef,null);assert.equal(terminal.reactionHash,null);assert.ok(move);assert.equal(terminal.movementRef,move.id);assert.equal(terminal.movementHash,hash(move));assert.deepEqual(move.rollProof,stage.proof);assert.equal(terminal.reason,null);assert.equal(terminal.effectsCommitted,true);}
  else{assert.match(decision.move,/^condition_reaction:/);assert.ok(reaction);assert.equal(terminal.reactionRef,reaction.id);assert.equal(terminal.reactionHash,hash(reaction));assert.equal(move,null);assert.equal(terminal.movementRef,null);assert.equal(terminal.movementHash,null);assert.equal(terminal.reason,'current_movement_authority_changed');assert.equal(terminal.effectsCommitted,false);}
  const snapshot=()=>({stage:f.rules.readPcClearMovementPlan('c',q),terminal:f.rules.readPcClearMovementTerminal('c',q),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),clear:f.rules.readNativePcNoRoll('c',source.id),move:f.rules.readNativePcNoRoll('c',source.id,true),reaction:f.rules.readNpcSpotlightMovement('c',reactionRef),life:f.rules.readPcLife('c','pc'),pool:f.rules.fear.readPool('c'),ranges:ranges(),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),spot:f.rules.readSpotlightCount('c','encounter','executioner'),sent:root.sent.length,journal:readJournal()});
  const saved=snapshot(),count=reactions;
  f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(reactions,count);assert.deepEqual(snapshot(),saved);
 }
 if(afterApproach||passReaction){
  assert.equal(reactions,Number(passReaction),'only eligible clearance offers No Appeal');if(passReaction)assert.equal(atReaction,'Close');
  const movement=f.rules.readNativePcNoRoll('c',source.id,true);assert.ok(movement);assert.equal(f.rules.readPcClearMovementTerminal('c',q).movementRef,movement.id);
  const reactionRef='npc-condition-reaction:'+hash([clear.id,'executioner','adversary:pale-court-executioner:no-appeal']);
  assert.equal(f.rules.readNpcSpotlightMovement('c',reactionRef),null);assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,passReaction?'Far':'Close');
  assert.deepEqual(f.rules.inspectEncounterNpc('c','s','executioner',f.options),before);assert.equal(f.rules.fear.readPool('c').amount,fear);assert.deepEqual(f.rules.readSpotlightCount('c','encounter','executioner'),spot);assert.equal(gmCalls,0);
  const snapshot=()=>({life:f.rules.readPcLife('c','pc'),pool:f.rules.fear.readPool('c'),clear:f.rules.readNativePcNoRoll('c',source.id),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),movement:f.rules.readNativePcNoRoll('c',source.id,true),reaction:f.rules.readNpcSpotlightMovement('c',reactionRef),ranges:ranges(),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),condition:f.rules.readNativePcReactionConditionWindow('c','pc'),sent:root.sent.length});
  const saved=snapshot();f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(reactions,Number(passReaction));assert.equal(gmCalls,0);assert.deepEqual(snapshot(),saved);
  return;
 }
 if(beforeTravel){
  const movement=f.rules.readNativePcNoRoll('c',source.id,true);assert.ok(movement);assert.equal(intrinsic.movementRef,movement.id);assert.equal(intrinsic.movementHash,hash(movement));
  const range=f.rules.inspectEncounterRange('c','s','pc','executioner',f.options);assert.equal(range.band,beforeTravel==='approach'?'Very Close':'Far');
  const reactionRef='npc-condition-reaction:'+hash([clear.id,'executioner','adversary:pale-court-executioner:no-appeal']),receipt=f.rules.readNpcSpotlightMovement('c',reactionRef);
  if(beforeTravel==='approach'){assert.equal(reactions,1);assert.equal(atReaction,'Close');assert.ok(receipt);assert.equal(receipt.cost.npcStress,1);assert.equal(receipt.cost.fear,0);}
  else{assert.equal(reactions,0);assert.equal(receipt,null);}
  assert.equal(f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,before.stress.current+Number(beforeTravel==='approach'));
  assert.equal(f.rules.fear.readPool('c').amount,fear);assert.deepEqual(f.rules.readSpotlightCount('c','encounter','executioner'),spot);assert.equal(gmCalls,0);
  const snapshot=()=>({life:f.rules.readPcLife('c','pc'),fear:f.rules.fear.readPool('c'),clear:f.rules.readNativePcNoRoll('c',source.id),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),movement:f.rules.readNativePcNoRoll('c',source.id,true),reaction:f.rules.readNpcSpotlightMovement('c',reactionRef),ranges:ranges(),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),sent:root.sent.length});
  const saved=snapshot(),reactionCount=reactions;
  f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(reactions,reactionCount);assert.deepEqual(snapshot(),saved);
  return;
 }
 assert.equal(reactions,1,'a qualifying successful PC clearance must be considered before the bundled travel');
 assert.equal(atReaction,'Close');const ref='npc-condition-reaction:'+hash([clear.id,'executioner','adversary:pale-court-executioner:no-appeal']),receipt=f.rules.readNpcSpotlightMovement('c',ref);assert.ok(receipt);assert.equal(receipt.cost.npcStress,1);assert.equal(receipt.cost.fear,0);
 assert.equal(f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,before.stress.current+1);assert.equal(f.rules.fear.readPool('c').amount,fear);assert.deepEqual(f.rules.readSpotlightCount('c','encounter','executioner'),spot);assert.equal(gmCalls,0);
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(reactions,1);assert.deepEqual(f.rules.readNpcSpotlightMovement('c',ref),receipt);
 if(freshTravel){
  const stage=f.rules.readPcClearMovementPlan('c',q),terminal=f.rules.readPcClearMovementTerminal('c',q),life=f.rules.readPcLife('c','pc'),pool=f.rules.fear.readPool('c'),npc=f.rules.inspectEncounterNpc('c','s','executioner',f.options),priorAction=f.rules.read('c',q);
  assert.ok(root.replies.some(v=>v.content?.includes('Planned movement requires fresh GM adjudication.')),'owner must be told old travel did not execute');
  assert.equal(terminal.effectsCommitted,false);assert.equal(f.rules.readNativePcNoRoll('c',source.id,true),null);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Very Close');
  freshSource=await f.authoredSource('pc','I still want to get some distance. I take a short step away from the Executioner along the clear floor.');
  const event=f.options.sourceAuthority.eventForReference(freshSource.id),message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:freshSource.text,webhookId:null,system:false};
  assert.equal(f.rules.readNativePcNoRoll('c',freshSource.id),null);
  root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
  assert.equal(freshIntents,1);assert.equal(freshProjections,1);
  const move=f.rules.readNativePcNoRoll('c',freshSource.id);assert.ok(move,'fresh declared travel needs a new committed native movement receipt');
  assert.equal(move.kind,'native_pc_movement');assert.equal(move.request.sourceRef,freshSource.id);assert.equal(move.request.resolution,'resolved_no_roll');assert.equal(move.request.distance,'Very Close');assert.equal(move.sideEffect??false,false);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Close');
  const turn=f.turns.inspectNative('c',freshSource.id);assert.equal(turn.status,'published');assert.equal(turn.data.authorization.kind,'narrative');assert.ok(turn.data.draft.receiptDependencies.some(v=>v.receiptRef===move.id));assert.ok(root.sent.some(m=>m.channelId==='private'&&m.content?.includes('short step opens')));
  const verify=()=>{assert.deepEqual(f.rules.readPcClearMovementPlan('c',q),stage);assert.deepEqual(f.rules.readPcClearMovementTerminal('c',q),terminal);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readNativePcNoRoll('c',source.id),clear);assert.equal(f.rules.readNativePcNoRoll('c',source.id,true),null);assert.deepEqual(f.rules.readNpcSpotlightMovement('c',ref),receipt);assert.deepEqual(f.rules.read('c',q),priorAction);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.deepEqual(f.rules.inspectEncounterNpc('c','s','executioner',f.options),npc);assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===conditionRef).status,'cleared');assert.deepEqual(f.rules.readNativePcNoRoll('c',freshSource.id),move);assert.equal(draws,2);assert.equal(reactions,1);assert.equal(gmCalls,0);};
  verify();const sent=root.sent.length,finalRanges=ranges();
  f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);verify();assert.deepEqual(ranges(),finalRanges);assert.equal(root.sent.length,sent);assert.equal(freshIntents,1);assert.equal(freshProjections,1);
 }
}
test('No Appeal considers successful PC clearance before dependent voluntary travel',t=>exercisePcClearanceTravel(t));
test('failed bundled PC clearance cannot trigger No Appeal or dependent voluntary travel',t=>exercisePcClearanceTravel(t,{failed:true}));
test('No Appeal answers a recovery in a shared party channel before the dependent travel settles',t=>exercisePcClearanceTravel(t,{shared:true}));
test('No Appeal uses actual geometry after movement before successful PC clearance',async t=>{for(const beforeTravel of ['approach','retreat'])await t.test(beforeTravel,t=>exercisePcClearanceTravel(t,{beforeTravel}));});
test('No Appeal cannot retroactively trigger after successful clearance outside Close and dependent approach',t=>exercisePcClearanceTravel(t,{afterApproach:true}));
test('eligible No Appeal pass preserves recovery-dependent voluntary travel',t=>exercisePcClearanceTravel(t,{passReaction:true}));
test('No Appeal retired dependent travel permits fresh owner movement adjudication',t=>exercisePcClearanceTravel(t,{freshTravel:true}));
test('held No Appeal notice permits explicit later owner movement without reviving earlier travel',t=>exercisePcClearanceTravel(t,{heldTravel:true}));
test('staged PC clearance travel rolls back terminal write and recovers exact recorded pass',t=>exercisePcClearanceTravel(t,{rollbackTravel:true}));
test('staged clearance does not treat unreconciled known contact as verified empty reaction scope',t=>exercisePcClearanceTravel(t,{incompleteDiscovery:true}));
test('staged clearance saved pass cannot authorize travel after verified contact withdrawal',t=>exercisePcClearanceTravel(t,{rollbackTravel:true,changedPass:true}));
test('staged clearance rechecks saved pass after final transport refresh before movement commit',t=>exercisePcClearanceTravel(t,{commitDrift:true}));
test('explicit reconciliation reports pending clearance travel then completed saved movement',t=>exercisePcClearanceTravel(t,{rollbackTravel:true,reconcileTravel:true}));
test('explicit clearance reconciliation preserves pending travel under persistent terminal fault then recovers',t=>exercisePcClearanceTravel(t,{rollbackTravel:true,reconcileTravel:true,persistentFault:true}));
test('explicit clearance reconciliation rejects stale reaction authority without false completion',t=>exercisePcClearanceTravel(t,{rollbackTravel:true,changedPass:true,reconcileTravel:true}));
test('newly in-range reaction cannot reuse an empty clearance pass',t=>exercisePcClearanceTravel(t,{commitDrift:true,newlyEligible:true,afterApproach:true}));
test('selected No Appeal survives terminal rollback and explicit reconciliation retires obsolete travel',t=>exercisePcClearanceTravel(t,{rollbackTravel:true,selectedRollback:true}));
test('missing eligible contact head holds clearance then exact restoration permits selected reaction',t=>exercisePcClearanceTravel(t,{incompleteDiscovery:true,missingHead:true}));
test('verified zero-visible contacts remain distinct from missing heads during clearance reconciliation',t=>exercisePcClearanceTravel(t,{incompleteDiscovery:true,missingHead:true,zeroVisible:true}));

// NC3 cross-category lifecycle contract: compare the existing SQL and
// projection against a single bounded event window. These are synthetic
// history candidates, not new content definitions or trusted receipts.
test('shared equipment event window matches existing selection and projection across duration families',async t=>{
 const {equipmentEventExpiryWindow}=await import('../../src/v2/rules/equipment-expiry-events.js');
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events (campaign TEXT, source TEXT, data TEXT, UNIQUE(campaign,source))');
 const scope="campaign=? AND json_extract(data,'$.kind')='native_equipment_use' AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=?";
 const keys=['rest','long_rest','rest_or_death_move','hp_mark','fear_roll','hp_clear','successful_attack','successful_attack_critical'];
 const legacy=keys.map(k=>"(json_extract(data,'$.fieldUse.until')='"+k+"' AND rowid>?)").join(' OR ');
 const select=(sql,params)=>db.prepare("SELECT rowid,source,data FROM vk3_action_events WHERE "+scope+" AND ("+sql+") ORDER BY rowid DESC").all('c','a','u',...params);
 const insert=db.prepare('INSERT INTO vk3_action_events(rowid,campaign,source,data) VALUES(?,?,?,?)');
 const durations=[...keys,'scene','experience_waiver','__proto__','constructor','unknown',null];
 for(let i=0;i<durations.length;i++){
  for(let j=0;j<6;j++){
   const sequence=1+i*6+j,until=durations[i];
   insert.run(sequence,'c','use-'+sequence,JSON.stringify({kind:'native_equipment_use',actorId:'a',ownerUserId:'u',fieldUse:{until}}));
  }
 }
 for(const [i,overrides] of [{campaign:'other'},{actorId:'other'},{ownerUserId:'other'},{kind:'native_equipment_end'}].entries()){
  const {campaign:c='c',...rest}=overrides;
  insert.run(100+i,c,'foreign-'+i,JSON.stringify({kind:'native_equipment_use',actorId:'a',ownerUserId:'u',fieldUse:{until:'rest'},...rest}));
 }
 const profiles=[
  {rest:0,longRest:0,deathMove:0,hpMark:0,fearRoll:0,hpClear:0,successfulAttack:0,criticalAttack:0},
  {rest:4,longRest:9,deathMove:16,hpMark:22,fearRoll:27,hpClear:34,successfulAttack:40,criticalAttack:45},
  {rest:17,longRest:8,deathMove:2,hpMark:20,fearRoll:30,hpClear:32,successfulAttack:38,criticalAttack:48},
  {rest:96,longRest:96,deathMove:96,hpMark:96,fearRoll:96,hpClear:96,successfulAttack:96,criticalAttack:96}
 ];
 const all=db.prepare('SELECT rowid,source,data FROM vk3_action_events WHERE '+scope+" ORDER BY rowid DESC").all('c','a','u');
 for(const v of profiles){
  const boundaries=[v.rest,v.longRest,Math.max(v.rest,v.deathMove),v.hpMark,v.fearRoll,v.hpClear,v.successfulAttack,v.criticalAttack];
  const window=equipmentEventExpiryWindow(v);
  const expected=select(legacy,boundaries),selected=select(window.sql,window.params);
  assert.deepEqual(selected,expected);
  assert.deepEqual(all.filter(r=>window.isCurrent(JSON.parse(r.data).fieldUse.until,r.rowid)),expected);
  for(let i=0;i<keys.length;i++){
   const k=keys[i],b=boundaries[i];
   if(b>0){assert.equal(window.isCurrent(k,b),false);if(b>1)assert.equal(window.isCurrent(k,b-1),false);}
   assert.equal(window.isCurrent(k,b+1),true);
  }
  for(const k of durations.slice(keys.length))assert.equal(window.isCurrent(k,1000),false);
  assert.equal(Object.isFrozen(window),true);assert.equal(Object.isFrozen(window.params),true);
 }
 for(const bad of [-1,0.5,NaN,Infinity,'1',null,undefined]){
  assert.throws(()=>equipmentEventExpiryWindow({...profiles[0],hpMark:bad}),/Exact committed equipment expiry boundaries required/);
 }
 for(const bad of [0,-1,0.5,'1',undefined])assert.throws(()=>equipmentEventExpiryWindow(profiles[0]).isCurrent('rest',bad),/Exact committed equipment use sequence required/);
 assert.equal(db.prepare('SELECT count(*) AS n FROM vk3_action_events').get().n,durations.length*6+4);
});

// NC3 shared duration contract: historical cutoffs must not use future
// recovery events. Test-only journal fixtures, not source admission.
test('shared rest history separates participant duration, refresh and retrospective boundaries',async t=>{
 const {createRestHistory,restReceiptKey}=await import('../../src/v2/rules/rest-history.js');
 const {narrativeEquipmentProfile}=await import('../../src/v2/rules/narrative-equipment-use.js');
 const dir=mkdtempSync(join(tmpdir(),'nc3-rest-history-')),file=join(dir,'actions.sqlite');
 let db=new DatabaseSync(file);t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
 db.exec('CREATE TABLE vk3_action_events (campaign TEXT, source TEXT, data TEXT, UNIQUE(campaign,source))');
 const add=r=>Number(db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(r.campaignId,r.id,JSON.stringify(r)).lastInsertRowid);
 const participant=(actorId,ownerUserId)=>({actorId,before:{life:{actorId,ownerUserId}},after:{life:{actorId,ownerUserId}}});
 function rest(ref,requested,interrupted,result,actors,c='c'){
  const input={campaignId:c,sceneId:'s',restRef:ref,requested,interrupted};
  return add({id:restReceiptKey(ref),kind:'native_party_rest',campaignId:c,input,inputHash:hash(input),result,actors,effectsCommitted:true});
 }
 const a=participant('a','u'),b=participant('b','v');
 const interrupted=rest('interrupted-short','short',true,'none',[a,b]);
 const short=rest('short','short',false,'short',[a]);
 const long=rest('long','long',false,'long',[a,b]);
 const degraded=rest('interrupted-long','long',true,'short',[b]);
 const name='Cockerel Claw Tea',profile=narrativeEquipmentProfile(name);
 const refresh=add({id:'test-feature-refresh',kind:'native_equipment_use',campaignId:'c',actorId:'a',ownerUserId:'u',input:{campaignId:'c',actorId:'a',useItemId:'dose',declaration:'Use dose.'},fieldUse:{...profile,name,itemId:'dose',declaration:'Use dose.',remaining:0},inventoryAfter:[],termsHash:hash('test-terms'),effectsCommitted:true,publicationAuthority:false});
 const foreign=rest('foreign','long',false,'long',[a],'other');
 const latest=rest('later-short','short',false,'short',[a]);
 function verify(){
  const history=createRestHistory(db);
  const rows=[
   ['a','u',null,interrupted,0],['a','u',null,short,0],
   ['a','u',null,long,short],['a','u','long',long,0],
   ['a','u',null,refresh,long],['a','u','short',refresh,short],
   ['a','u',null,latest,long],['a','u',null,null,latest],
   ['a','u','long',null,long],['b','v',null,long,0],
   ['b','v',null,degraded,long],['b','v',null,null,degraded],
   ['b','v','long',null,long],['a','v',null,null,0],['absent','u',null,null,0]
  ];
  for(const [actor,owner,kind,before,expected] of rows)assert.equal(history.latestForOwner('c',actor,owner,kind,before),expected,JSON.stringify({actor,owner,kind,before}));
  assert.equal(history.latestForOwner('other','a','u'),foreign);
  assert.equal(history.latestFeatureRefreshForOwner('c','a','u'),latest);
  assert.equal(history.latestFeatureRefreshForOwner('c','a','u','long'),refresh);
  assert.equal(history.latestFeatureRefreshForOwner('c','b','v','long'),long);
  assert.equal(history.latestFeatureRefreshForOwner('c','a','v'),0);
  assert.deepEqual(history.completedCycles('c').map(r=>r.result),['short','long','short','short']);
  assert.equal(db.prepare('SELECT count(*) AS n FROM vk3_action_events').get().n,7);
 }
 verify();db.close();db=new DatabaseSync(file);verify();
});

// Shared payment contract, run on a candidate containing owner-experience-payment.
// Approvals below are synthetic inputs to the existing transaction boundary,
// not proof that both approvals can originate in a legal registered scene.
test('shared choice payment rejects stale competing claims and restores availability on rollback',async t=>{
 const {commitOwnerExperiencePayment,inspectPaidExperienceModifier}=await import('../../src/v2/rules/owner-experience-payment.js');
 const {pendingExperienceWaivers,verifyExperiencePayment}=await import('../../src/v2/rules/equipment-trigger-history.js');
 const dir=mkdtempSync(join(tmpdir(),'nc3-shared-choice-')),file=join(dir,'actions.sqlite');
 let db=new DatabaseSync(file),other=new DatabaseSync(file);
 t.after(()=>{db.close();other.close();rmSync(dir,{recursive:true,force:true});});
 db.exec('CREATE TABLE vk3_action_events (campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source)); CREATE TABLE vk3_action_hope (campaign TEXT,actor TEXT,data TEXT,PRIMARY KEY(campaign,actor))');
 const hope={campaignId:'c',actorId:'a',ownerUserId:'u',cap:6,hope:2,revision:1};
 db.prepare('INSERT INTO vk3_action_hope VALUES(?,?,?)').run('c','a',JSON.stringify(hope));
 const dose={id:'dose',kind:'native_equipment_use',campaignId:'c',actorId:'a',ownerUserId:'u',effectsCommitted:true,input:{actorId:'a',useItemId:'dose'},fieldUse:{name:'Mnemonic Potion',itemId:'dose',until:'experience_waiver',experienceWaiver:1}};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',dose.id,JSON.stringify(dose));
 const waiver={ref:dose.id,hash:hash(dose)},actor={actorId:'a',controlRevision:'1',data:{experiences:[{name:'Training',modifier:2}]}};
 const life=d=>({hope:JSON.parse(d.prepare('SELECT data FROM vk3_action_hope WHERE campaign=? AND actor=?').get('c','a').data)});
 const pending=d=>pendingExperienceWaivers(d,'c','a','u');
 const rows=d=>d.prepare('SELECT source,data FROM vk3_action_events ORDER BY rowid').all();
 const args=(d,key,choice=0,status='approved')=>{
  const q='request-'+key,ref='replacement-'+key,source={id:'source-'+key,revision:'1',principal:'u'},owner={interactionId:'choice-'+key};
  const old={actorId:'a',ownerUserId:'u',requestRef:q},r={id:q,controlRevision:'1',termProof:{modifiers:[]}};
  const exp={name:'Training',amount:2};
  const approval={kind:'native_owner_experience_approval',status,interactionId:owner.interactionId,requestRef:q,requestHash:hash(r),bindingHash:hash(old),sourceRef:source.id,sourceRevision:source.revision,actorId:'a',ownerUserId:'u',experience:exp,hopeCost:choice,...(choice===0?{waiver}:{})};
  return {c:'c',q,ref,old,r,owner,source,actor,experience:{name:exp.name,approvalHash:hash(approval)},approval,inherited:[],inheritedHelps:[],readPcLife:()=>life(d)};
 };
 const tx=(d,fn)=>{d.exec('BEGIN IMMEDIATE');try{const r=fn();d.exec('COMMIT');return r;}catch(e){d.exec('ROLLBACK');throw e;}};
 const first=args(db,'first'),second=args(other,'second');
 const initial=rows(db);
 assert.deepEqual(pending(db),[waiver]);assert.deepEqual(pending(other),[waiver]);
 assert.throws(()=>commitOwnerExperiencePayment(db,first),/enclosing action transaction/);
 assert.throws(()=>tx(db,()=>commitOwnerExperiencePayment(db,args(db,'refused',0,'rejected'))),/explicit owner Experience approval/);
 assert.deepEqual(rows(db),initial);assert.deepEqual(life(db).hope,hope);
 assert.throws(()=>tx(db,()=>{commitOwnerExperiencePayment(db,first);assert.deepEqual(pending(db),[]);throw Error('synthetic successor write fault');}),/synthetic successor write fault/);
 assert.deepEqual(rows(other),initial);assert.deepEqual(pending(other),[waiver]);assert.deepEqual(life(other).hope,hope);
 const winner=tx(other,()=>commitOwnerExperiencePayment(other,second));
 assert.equal(verifyExperiencePayment(db,'c',winner),true);assert.deepEqual(pending(db),[]);assert.deepEqual(life(db).hope,hope);
 assert.equal(inspectPaidExperienceModifier(db,'c',winner,second.source,actor,second.ref).amount,2);
 const committed=rows(db);
 assert.throws(()=>tx(db,()=>commitOwnerExperiencePayment(db,first)),/Exact available Experience payment required/);
 assert.deepEqual(rows(db),committed);assert.deepEqual(life(db).hope,hope);
 db.close();other.close();db=new DatabaseSync(file);other=new DatabaseSync(file);
 assert.deepEqual(rows(db),committed);assert.deepEqual(pending(db),[]);
 assert.throws(()=>tx(db,()=>commitOwnerExperiencePayment(db,args(db,'first'))),/Exact available Experience payment required/);
 assert.deepEqual(life(db).hope,hope);
 const paid=args(db,'fresh-paid',1),receipt=tx(db,()=>commitOwnerExperiencePayment(db,paid));
 assert.equal(receipt.hopeSpent,1);assert.equal(receipt.waiver,undefined);assert.equal(life(other).hope.hope,1);
 assert.equal(verifyExperiencePayment(other,'c',receipt),true);assert.equal(verifyExperiencePayment(other,'c',winner),true);
 assert.deepEqual(pending(other),[]);assert.equal(rows(db).length,3);
});

// NC3 timing-group map for NC2-owned P0-02-M.02/M.04 printed effects.
// Each row is grouped by the timing clause printed in its source text and
// mapped to the existing lifecycle helper that governs that clause. Groups
// with no correct existing mechanism are listed as gaps, with the closest
// helper shown not to model the clause. Test-only fixtures; no content
// wiring, no new primitive and no closure of the NC2 rows themselves.
const timingSources=['SRD/20-equipment-and-weapons.md','SRD/22-armor.md','SRD/23-loot-and-items.md','SRD/24-consumables-and-gold.md','PLAYER/MODERN_EQUIPMENT.md'];
async function printedEffects(){
 const {readFileSync}=await import('node:fs');
 const lines=timingSources.flatMap(f=>readFileSync(new URL('../../../content/'+f,import.meta.url),'utf8').split('\n')
  .filter(l=>l.startsWith('|')).map(l=>l.replace(/<br>/g,' ').replace(/[*_]/g,'').replace(/[\u2018\u2019]/g,"'").replace(/\s+/g,' ')));
 const ledger=JSON.parse(readFileSync(new URL('../../../docs/veilkeeper2/NC_TRANSFER_LEDGER.json',import.meta.url),'utf8')).transfers;
 return {ledger,text(name,feature){
  const n=name.replace(/[\u2018\u2019]/g,"'");
  return lines.filter(l=>feature?l.includes(n+':'):l.split('|').some(c=>c.trim()===n)).join(' || ');
 }};
}
// SRD 2.0 p. 52: short rest refreshes per-rest uses and expires next-rest
// effects; long rest also refreshes per-long-rest uses and expires
// next-long-rest effects; an interrupted long rest is a short rest.
const NC2_TIMING_GROUPS=[
 {group:'limited uses per rest',helper:'limited-equipment-use.js createLimitedEquipmentUse + rest-history latestFeatureRefreshForOwner(kind null)',restKind:null,
  rows:[['P0-02-M.04.056','Dragonscale Armor',/Once per short rest/,1],['P0-02-M.04.073','Darkweave Shroud',/Once per rest/,1],['P0-02-M.04.114','Piercing Arrows',/Three times per rest/,3],
   ['P0-02-M.04.121','Corrector Sprite',/Once per short rest/,1],['P0-02-M.04.135','Airblade Charm',/Three times per rest/,3],['P0-02-M.04.184','Furball Bag',/Once per rest/,1],
   ['P0-02-M.04.193',"Gadiman's Backpack",/Once per rest/,1],['P0-02-M.04.194','Eclipse Coin',/Once per rest/,1],['P0-02-M.04.195',"Sorcerer's Hat",/Once per rest/,1],
   ['P0-02-M.04.202','Crucible Frames',/Three times per rest/,3],['P0-02-M.04.203','Two-Faced Aegis Brooch',/Once per rest/,1],['P0-02-M.04.217','Warp Pendant',/Once per rest/,1],
   ['P0-02-M.04.219','Communion Relic',/Once per rest/,1],['P0-02-M.04.011','Ghostglass Coat',/once per rest/,1],['P0-02-M.02.18','Consecrated',/Once per rest/,1,true],['P0-02-M.02.52','Null',/once per rest/,1,true]]},
 {group:'limited uses per long rest',helper:"limited-equipment-use.js createLimitedEquipmentUse + rest-history latestFeatureRefreshForOwner(kind 'long')",restKind:'long',
  rows:[['P0-02-M.04.132','Ring of Resistance',/Once per long rest/,1],['P0-02-M.04.134','Box of Many Goods',/Once per long rest/,1],['P0-02-M.04.137',"Paragon's Chain",/Once per long rest/,1],
   ['P0-02-M.04.138','Elusive Amulet',/Once per long rest/,1],['P0-02-M.04.152','Shard of Memory',/Once per long rest/,1],['P0-02-M.04.176',"Traveler's Bell",/Once per long rest/,1],
   ['P0-02-M.04.181',"Kingfisher's Net",/Once per long rest/,1],['P0-02-M.04.187',"Escher's Mirrorball",/Once per long rest/,1],['P0-02-M.04.208','Iron Dagger Pendant',/Once per long rest/,1],
   ['P0-02-M.04.220',"Augur's Relic",/Once per long rest/,1],['P0-02-M.04.109','Fire Jar',/regenerate when you take a long rest/,1],['P0-02-M.04.117','Arcane Prism',/can't be activated again until your next long rest/,1]]},
 {group:'lasts until next rest',helper:"equipment-expiry-events.js equipmentEventExpiryWindow until 'rest' (rest-history latestForOwner)",until:'rest',
  rows:[['P0-02-M.04.128','Ring of Silence',/until your next rest/],['P0-02-M.04.353','Shrinking Potion',/until you choose to drop this form or your next rest/],['P0-02-M.04.388','Salamander Salve',/until your next rest/],
   ['P0-02-M.04.368','Chimeric Saliva',/until your next rest/],['P0-02-M.04.403','Stake of Abjuration',/until your next rest/],['P0-02-M.04.198',"Insomniac's Periapt",/until your next rest/],
   ['P0-02-M.04.383','Displacement Token',/until it takes damage or until your next rest/],['P0-02-M.04.407','Invisibility Potion',/until you deal damage to another creature or until your next rest/]]},
 {group:'lasts until next long rest',helper:"equipment-expiry-events.js equipmentEventExpiryWindow until 'long_rest' (rest-history latestForOwner kind 'long')",until:'long_rest',
  rows:[['P0-02-M.04.364',"Cupbearer's Bezoar",/until your next long rest/],['P0-02-M.04.419','Tears of the Undying Hero',/until your next long rest/],
   ['P0-02-M.04.187',"Escher's Mirrorball",/lasts until your next long rest/],['P0-02-M.04.208','Iron Dagger Pendant',/until your next long rest/]]},
 {group:'lasts until end of scene',helper:"weapon-inventory.js readEquipmentUseHistory scene epoch (fieldUse.sceneEpoch), not the event window",until:'scene',
  rows:[['P0-02-M.04.165',"Nighthawker's Ring",/until the end of the scene/],['P0-02-M.04.337','Hopehold Flare',/until the end of the scene/]]},
 {group:'until next successful attack',helper:"equipment-expiry-events.js equipmentEventExpiryWindow until 'successful_attack' (equipment-attack-trigger latestSuccessfulAttackTrigger)",until:'successful_attack',
  rows:[['P0-02-M.04.375','Red Ooze Oil',/next successful attack you make with this weapon/],['P0-02-M.04.389','Green Ooze Oil',/next successful attack you make with this weapon/],
   ['P0-02-M.04.194','Eclipse Coin',/until your next successful attack/]]},
 {group:'fictional duration or until ended (GM-adjudicated, no clock)',helper:'field-application-history.js fieldApplicationDuration / delivered application ledger',fiction:true,
  rows:[['P0-02-M.04.206','Molepaw Mittens',/next 10 minutes/],['P0-02-M.04.367','Vial of Featherfall',/next 10 minutes/],['P0-02-M.04.347','Jar of Lost Voices',/minutes equal to your Instinct/],
   ['P0-02-M.04.401','Cacophonous Concoction',/next hour/],['P0-02-M.04.176',"Traveler's Bell",/for 1 hour/],['P0-02-M.04.136','Portal Seed',/24 hours/],
   ['P0-02-M.04.404',"Psychopomp's Shroud",/until the next sunrise/],['P0-02-M.04.415',"Necroprancer's Bell",/until the next sunrise/],['P0-02-M.04.372',"Slayer's Salt",/until the line is broken/],
   ['P0-02-M.04.110','Suspended Rod',/Until the rod is deactivated/],['P0-02-M.04.179',"Zephyr's Jar",/until unleashed/]]},
 {group:'temporary condition on targets',helper:"feature-conditions.js native_npc_condition duration until 'temporary' + npc-condition-clear-history",
  rows:[['P0-02-M.04.379','Snapthorn Seed',/temporarily Restrains/],['P0-02-M.04.396','Arcticite Shard',/temporarily ?Restrained/],['P0-02-M.04.395','Emberite Shard',/temporarily ?Ablaze/],
   ['P0-02-M.04.375','Red Ooze Oil',/temporarily Ignites/],['P0-02-M.04.389','Green Ooze Oil',/temporarily Corrodes/]]},
 {group:'rest-triggered effects',helper:'party-rest.js + owned-item-effects.js triggers downtime_moves/completed_rest',
  rows:[['P0-02-M.04.210','Temporal Sanctuary',/takes a rest .* additional downtime move/],['P0-02-M.04.350','Sleeping Sap',/full night's rest/],['P0-02-M.04.198',"Insomniac's Periapt",/When you take a rest without clearing/]]}
];
// Clauses with no correct existing mechanism (closest helper cited).
const NC2_TIMING_GAPS=[
 {group:'limited uses per scene',closest:'limited-equipment-use.js count() keys only on rest epoch; scene once-per exists only per feature (domain-loadout.js sceneRecallWaiver, incoming-damage.js Absorbing) and feature-usage.js actor_target_scene for domain cards',
  rows:[['P0-02-M.02.01','Accelerator',/Once per scene/,true],['P0-02-M.04.042','Gilded Sunplate',/Once per scene/],['P0-02-M.04.055','Cloverweave Cloak',/Once per scene/],['P0-02-M.04.182',"Titan's Girdle",/Once per scene/],['P0-02-M.04.215',"Phobophage's Circlet",/Once per scene/]]},
 {group:'limited uses per session',closest:'no session-scoped usage history; encounter-state.js reads scene.sessionId as identity only',
  rows:[['P0-02-M.04.159','Ring of Unbreakable Resolve',/Once per session/],['P0-02-M.04.160','Belt of Unity',/Once per session/],['P0-02-M.04.201',"Namer's Oracle",/Once per session/],['P0-02-M.04.214','Rings of Alliance',/Once per session/]]},
 {group:'next attack attempt (not next hit)',closest:"equipmentEventExpiryWindow has successful_attack/successful_attack_critical only",
  rows:[['P0-02-M.02.47','Locked On',/your next attack against the same target/,true],['P0-02-M.02.85','Targeted',/succeed on your next weapon attack/,true],['P0-02-M.04.182',"Titan's Girdle",/for your next attack/],['P0-02-M.02.13','Catalytic',/their next attack roll/,true]]},
 {group:'next damage taken / until target marks HP',closest:'latestEquipmentExpiryEvents hpMark is owner-PC HP increase only; zero-HP (immune or fully armored) damage and NPC HP marks are not boundaries',
  rows:[['P0-02-M.04.203','Two-Faced Aegis Brooch',/next (physical|magic) damage you take/],['P0-02-M.04.383','Displacement Token',/until it takes damage/],['P0-02-M.04.357','Blinding Orb',/Vulnerable until they mark HP/],['P0-02-M.04.407','Invisibility Potion',/until you deal damage/]]},
 {group:'until an attack fails against you',closest:'no incoming-miss boundary in equipmentEventExpiryWindow',rows:[['P0-02-M.04.194','Eclipse Coin',/until an attack fails against you/]]},
 {group:"until target's next spotlight (feature suppression / per-spotlight damage)",closest:"next_spotlight exists only for conditions (condition-expiry-history.js, group-feature-rules.js LANES)",
  rows:[['P0-02-M.02.52','Null',/until its next spotlight/,true],['P0-02-M.04.375','Red Ooze Oil',/when they take the spotlight/]]},
 {group:'until next long rest on another creature / deadline consequence',closest:'equipmentEventExpiryWindow is owner-scoped; no deadline-with-consequence boundary',
  rows:[['P0-02-M.04.384',"Night Hag's Dust",/prevent them from clearing Stress until your next long rest/],['P0-02-M.04.358','Death Tea',/before your next long rest, you die/]]},
 {group:'recharge by condition (re-imbue / repair downtime move)',closest:'no single-charge state; limited-equipment-use counts uses per rest only',
  rows:[['P0-02-M.04.139','Hopekeeper Locket',/must be re-imbued/],['P0-02-M.04.081','Resonant Harness',/until you choose to repair your armor as a downtime move/]]}
];
test('NC2 timing rows cite their printed timing clause and owner',async t=>{
 const {ledger,text}=await printedEffects();
 for(const {group,rows} of [...NC2_TIMING_GROUPS,...NC2_TIMING_GAPS])for(const [id,name,phrase,,feature] of rows){
  await t.test(group+' '+id,()=>{
   const row=ledger.filter(r=>r.originalId===id);
   assert.equal(row.length,1,id);assert.equal(row[0].owner,'NC2');
   assert.ok(row[0].requirement.replace(/[\u2018\u2019]/g,"'").startsWith(name),id+' '+row[0].requirement);
   const printed=text(name,feature===true||(typeof feature!=='number'&&/^P0-02-M\.02\./.test(id)));
   assert.match(printed,phrase,id+' '+name);
  });
 }
});
function restFixture(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE vk3_action_events (campaign TEXT, source TEXT, data TEXT, UNIQUE(campaign,source))');
 const add=r=>Number(db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',r.id,JSON.stringify(r)).lastInsertRowid);
 let n=0;
 return {db,add,rest:async(requested,result,interrupted=false)=>{
  const {restReceiptKey}=await import('../../src/v2/rules/rest-history.js');
  const input={campaignId:'c',sceneId:'s',restRef:'rest-'+(++n),requested,interrupted};
  const actor={actorId:'a',before:{life:{actorId:'a',ownerUserId:'u'}},after:{life:{actorId:'a',ownerUserId:'u'}}};
  return add({id:restReceiptKey(input.restRef),kind:'native_party_rest',campaignId:'c',input,inputHash:hash(input),result,actors:[actor],effectsCommitted:true});
 }};
}
test('per-rest and per-long-rest NC2 rows share the existing limited-use refresh epochs',async t=>{
 const {createLimitedEquipmentUse}=await import('../../src/v2/rules/limited-equipment-use.js');
 for(const {group,restKind,rows} of NC2_TIMING_GROUPS.filter(g=>g.restKind!==undefined))for(const [id,name,,limit] of rows){
  await t.test(group+' '+id,async()=>{
   const {db,rest}=restFixture(),use=createLimitedEquipmentUse(db);
   const descriptor={ref:'nc3-timing:'+id,feature:name,name,limit,itemHash:hash(id),...(restKind?{restKind}:{})};
   let q=0;
   const spend=()=>{const s=use.inspect('c','a','u',descriptor);return use.claim('c','a','u','q-'+id+'-'+(++q),'attempt',s,{id});};
   const exhaust=()=>{for(let i=0;i<limit;i++)spend();assert.throws(()=>use.inspect('c','a','u',descriptor),/limit reached until next rest/);};
   exhaust();
   assert.throws(()=>spend(),/limit reached until next rest/);
   await rest('short','none',true);// interrupted short rest: no refresh
   assert.throws(()=>use.inspect('c','a','u',descriptor),/limit reached/);
   await rest('short','short');
   if(restKind==='long'){
    assert.throws(()=>use.inspect('c','a','u',descriptor),/limit reached/);
    await rest('long','short',true);// interrupted long rest settles as short
    assert.throws(()=>use.inspect('c','a','u',descriptor),/limit reached/);
    await rest('long','long');
   }
   assert.equal(use.inspect('c','a','u',descriptor).used,0);
   exhaust();
   db.close();
  });
 }
});
test('next-rest, next-long-rest and next-successful-attack NC2 rows use the shared event window',async t=>{
 const {equipmentEventExpiryWindow}=await import('../../src/v2/rules/equipment-expiry-events.js');
 const {createRestHistory}=await import('../../src/v2/rules/rest-history.js');
 const zero={rest:0,longRest:0,deathMove:0,hpMark:0,fearRoll:0,hpClear:0,successfulAttack:0,criticalAttack:0};
 for(const {group,until,rows} of NC2_TIMING_GROUPS.filter(g=>['rest','long_rest','successful_attack','scene'].includes(g.until)))for(const [id] of rows){
  await t.test(group+' '+id,async()=>{
   const {db,add,rest}=restFixture(),history=createRestHistory(db);
   const used=add({id:'use-'+id,kind:'native_equipment_use',actorId:'a',ownerUserId:'u',fieldUse:{until}});
   const window=extra=>equipmentEventExpiryWindow({...zero,rest:history.latestForOwner('c','a','u'),longRest:history.latestForOwner('c','a','u','long'),...extra});
   if(until==='scene'){assert.equal(window().isCurrent('scene',used),false);db.close();return;}// scene epoch is outside the event window
   assert.equal(window().isCurrent(until,used),true);
   if(until==='successful_attack'){
    assert.equal(window({hpMark:used+5,fearRoll:used+5,criticalAttack:used+5}).isCurrent(until,used),true);
    assert.equal(window({successfulAttack:used+1}).isCurrent(until,used),false);
    db.close();return;
   }
   await rest('short','none',true);
   assert.equal(window().isCurrent(until,used),true);
   await rest('long','short',true);
   assert.equal(window().isCurrent(until,used),until==='long_rest');
   await rest('long','long');
   assert.equal(window().isCurrent(until,used),false);
   db.close();
  });
 }
});
test('NC2 timing gaps are not modelled by the closest existing helper',async t=>{
 const {equipmentEventExpiryWindow,latestEquipmentExpiryEvents}=await import('../../src/v2/rules/equipment-expiry-events.js');
 const {createLimitedEquipmentUse}=await import('../../src/v2/rules/limited-equipment-use.js');
 const zero={rest:0,longRest:0,deathMove:0,hpMark:0,fearRoll:0,hpClear:0,successfulAttack:0,criticalAttack:0};
 await t.test('scene once-per uses carry over scenes until a rest',async()=>{
  const {db}=restFixture(),use=createLimitedEquipmentUse(db),d={ref:'nc3-timing:scene',feature:'Accelerator',name:'Accelerator',limit:1,itemHash:hash('x'),sceneId:'next-scene'};
  use.claim('c','a','u','q1','attempt',use.inspect('c','a','u',d),{});
  assert.throws(()=>use.inspect('c','a','u',{...d,sceneId:'other-scene'}),/limit reached until next rest/);db.close();
 });
 await t.test('next attack attempt, incoming miss and spotlight are not window boundaries',()=>{
  for(const k of ['next_attack','attack','incoming_miss','next_spotlight','session','scene'])assert.equal(equipmentEventExpiryWindow(zero).isCurrent(k,1),false,k);
 });
 await t.test('zero-HP damage is not an HP-mark boundary',()=>{
  const {db,add}=restFixture();
  const frame=hp=>({campaignId:'c',actorId:'a',ownerUserId:'u',hp:{current:hp,max:6}});
  add({id:'absorbed',kind:'incoming_damage',attack:{actorId:'a',ownerUserId:'u'},before:frame(1),after:frame(1),outcome:{effectsCommitted:true}});
  assert.equal(latestEquipmentExpiryEvents(db,'c','a','u').hpMark,0);
  const marked=add({id:'marked',kind:'incoming_damage',attack:{actorId:'a',ownerUserId:'u'},before:frame(1),after:frame(2),outcome:{effectsCommitted:true}});
  assert.equal(latestEquipmentExpiryEvents(db,'c','a','u').hpMark,marked);
  assert.equal(latestEquipmentExpiryEvents(db,'c','npc','gm').hpMark,0);db.close();
 });
});
