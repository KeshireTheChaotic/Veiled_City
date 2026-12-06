import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
import {createDeathDecisionIngress} from '../../src/v2/rules/death-decision-ingress.js';
import {createOwnerRollController} from '../../src/v2/rules/owner-roll-controller.js';
import {createRollActionLifecycle} from '../../src/v2/rules/roll-action-lifecycle.js';
import {openComponentDecisionStore} from '../../src/v2/component-decision-store.js';
import {createDiscordRollNotices} from '../../src/v2/discord-roll-notices.js';
import {createDiscordOwnerRollChoices} from '../../src/v2/discord-owner-roll-choices.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc06-mixed-lethal-fixture.mjs';
import {deliveredReactionConditionFixture} from './helpers/delivered-reaction-condition-fixture.mjs';
import {sheetWeapons,weaponAttackActivationOptions,paidWeaponProficiency,paidWeaponTraitOptions,paidWeaponCondition} from '../../src/v2/rules/pc-attack.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {planEquipmentAttachment} from '../../src/v2/rules/equipment-attachment.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function terms(f,s,actorId='pc'){
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 return {campaignId:'c',sceneId:'s',actorId,sourceRef:s.id,sourceRevision:s.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll'};
}
const plan=(s,kind,request)=>({declaration:s.text,difficulty:14,trait:'Instinct',stakes:'On success, complete the declared attempt. Otherwise, it remains unresolved and the GM determines the consequence.',effect:{kind,request}});
async function exercise(t,kind,faces,attack=null,movementTiming=null,incidental=false,movementSetup=null){
 const setup=attack??movementSetup??(kind==='condition_recovery'?await deliveredReactionConditionFixture(t):{f:await nativeFeatureUseFixture(t)}),f=setup.f,s=await f.authoredSource('pc',attack?'I mark one Stress to strike both foes with my Katana.':'I attempt the difficult recovery or movement.');
 const rulesOptions=()=>attack?.successProficiency?.resource==='gold'?{...f.options,readCharacter:f.f.repository.getCharacter}:f.options;
 const targetId=attack?.targetId??'npc',range=f.rules.inspectEncounterRange('c','s','pc',targetId,rulesOptions()),request=attack?{...terms(f,s),npcId:targetId,expectedRangeHash:hash(range),weapon:attack.weapon,...(attack.attackTrait?{attackTrait:attack.attackTrait}:{}),...(attack.paidTraitBonus?{paidTraitBonus:attack.paidTraitBonus}:{}),...(attack.attackActivation?{attackActivation:attack.attackActivation}:{}),...(attack.attackActivations?{attackActivations:attack.attackActivations}:{}),...(attack.successProficiency?{successProficiency:attack.successProficiency}:{}),...(attack.peerTargetRef?{peerTargetRef:attack.peerTargetRef}:{}),...(attack.forced?{forcedMovement:{...(attack.forcedContext?{context:attack.forcedContext}:{}),updates:[{actorId:'pc',band:'Melee',expectedRangeHash:hash(range)},...(attack.forcedOther??[])]}}:{})}:kind==='movement'?{...terms(f,s),distance:movementSetup?.distance??'Very Close',updates:[{npcId:'npc',band:'Far',expectedRangeHash:hash(range)}]}:{...terms(f,s),conditionRef:setup.conditionRef};
 Object.assign(request,{additionalTarget:attack.additionalTarget});
 const input=plan(s,kind,request);
 if(incidental)input.effect.incidental=true;
 if(attack?.moveAfter||attack?.moveBefore){
  input.effect.movement={...terms(f,s),distance:'Very Close',updates:[{npcId:targetId,band:typeof attack.moveBefore==='string'?attack.moveBefore:attack.moveBefore?'Melee':'Far',expectedRangeHash:hash(range)}]};
  // A single action shares the exact immutable source and GM adjudication.
  Object.assign(input.effect.movement,{gmSourceRef:request.gmSourceRef,gmSourceRevision:request.gmSourceRevision});
  if(attack.moveAfter){input.effect.movementAfter=true;if(attack.moveHitBand)input.effect.movementHitBands=[attack.moveHitBand];}
  else {
   const projected=f.rules.previewNativePcMovement(input.effect.movement,rulesOptions()).after;
   request.expectedRangeHash=hash(projected[0]);
   if(attack.forced)request.forcedMovement.updates[0].expectedRangeHash=hash(projected[0]);
  }
 }
 if(movementTiming){
  const other=f.rules.inspectEncounterRange('c','s','pc','saint',rulesOptions());
  const {conditionRef,...origin}=request;
  input.effect.movement={...origin,distance:'Very Close',updates:[
   {npcId:'npc',band:'Far',expectedRangeHash:hash(range)},
   {npcId:'saint',band:other.band,expectedRangeHash:hash(other)}
  ]};
  if(movementTiming==='after'||movementTiming==='after_success')input.effect.movementAfter=true;
  if(movementTiming==='after_success')input.effect.movementOnSuccess=true;
 }
 input.difficulty=attack.difficulty;input.trait='Agility';
 const p=f.rules.prepareNativeOwnerActionRollPlan(input,rulesOptions()),q=p.prospectiveRequest.id;assert.equal(p.hostileCohort.status,'qualified');assert.equal(p.executionAuthority,false);
 let choices,controller,draws=0,reviewInteraction=null;const decisions=openComponentDecisionStore(),seen=new WeakSet();t.after(()=>{choices?.close();decisions.close();});
 const options=()=>({...rulesOptions(),readOwnerRollChoice:id=>choices?.readRecorded(id),rng:()=>faces[draws++]});
 const prepared=f.rules.activateNativeOwnerActionRoll('c',s.id,options());assert.equal(prepared.request.id,q);
 function compose(){
  const ports=f.rules.nativeOwnerActionRollPorts('c',q,options()),notices=createDiscordRollNotices({client:f.f.client,sceneStore:f.f.root.sceneStore,sourceAuthority:rulesOptions().sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation});
  choices=createDiscordOwnerRollChoices({client:f.f.client,sceneStore:f.f.root.sceneStore,sourceAuthority:rulesOptions().sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation,notices,decisionStore:decisions,clock:()=>30000,wasObserved:e=>seen.has(e),rebindRequest:()=>f.rules.inspectNativeOwnerActionRollBinding('c',q,options())});
  const lifecycle=createRollActionLifecycle({sourceAuthority:rulesOptions().sourceAuthority,preparation:ports.preparation,rollStore:f.rules.rolls,actionStore:f.rules,ownerInspector:ports.ownerInspector});
  controller=createOwnerRollController({actionStore:f.rules,sourceAuthority:rulesOptions().sourceAuthority,preparation:ports.preparation,lifecycle,ownerInspector:ports.ownerInspector,notices,choices,featureOptions:{...rulesOptions(),readRollReviewInteraction:id=>reviewInteraction?.binding.id===id?reviewInteraction:null},rng:options().rng});return notices;
 }
 compose();await controller.publish('c',q);f.f.sent.at(-1).createdTimestamp=10000;
 const event={id:attack?.interactionId??'planned-owner-choice',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:20000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'resolve',getString:()=>q}};
 seen.add(event);await assert.rejects(controller.resolve(event),/GM roll arbitration/);const choice=choices.readRecorded(event.id);assert.equal(draws,0);
 const gm=rulesOptions().gmSourceAuthority.authenticate(rulesOptions().gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));f.rules.recordGmRollPass(gm,{campaignId:'c',requestRef:q},rulesOptions());
 assert.throws(()=>f.rules.rolls.generateOwnerRoll('c',q,{interactionId:choice.interactionId,ownerUserId:'u',bindingHash:choice.bindingHash},{check(){},rng:()=>{draws++;return 12;}}),/observed owner Action Roll choice/);assert.equal(draws,0);
 assert.throws(()=>f.rules.settleNativeOwnerActionRoll('c',q,choice,options()),/recorded owner Action Roll dice/);
 const dice=f.rules.drawNativeOwnerActionRoll('c',q,choice,options());assert.equal(draws,2+Number(attack?.advantage===true));assert.equal(dice.hope,faces[0]);assert.equal(dice.fear,faces[1]);
 const beforeLife=f.rules.readPcLife('c','pc'),beforeFear=f.rules.fear.readPool('c');
 choices.close();f.restart();compose();const recoveryBinding={id:event.id,campaignId:'c',sceneId:'s',requestRef:q,actorId:'pc',principal:'u',channelId:'private'};
 let projection=await controller.resumeRecorded(recoveryBinding);
 if(projection.status==='awaiting_owner_roll_review'){
  const review=f.rules.rolls.readReviewNotice('c',q),message=f.f.sent.find(m=>m.id===review.messageId),decision=attack?.declineForced?'decline':'activate';
  assert.equal(review.reviewKind,'success_cost');assert.ok(message);assert.equal(f.rules.readPcAttack('c',q),null);
  message.createdTimestamp=25000;
  const e={id:'planned-owner-feature-review',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId:'vk2rr:'+decision+':'+q,isButton:()=>true,createdTimestamp:26000};
  const binding={id:e.id,kind:'discord_command',campaignId:'c',sceneId:'s',actorId:'pc',principal:'u',channelId:'private',requestRef:q,commandHash:hash(['button','review',q,e.createdTimestamp,message.id,decision])};
  reviewInteraction={ack:'deferred',processing:'pending',binding,bindingHash:hash(binding)};
  projection=await controller.resolveReview(e,binding,{decision,check(){}});
 }
 const receipt=f.rules.readNativeOwnerActionIntrinsic('c',q);assert.equal(projection.consequenceRef,receipt.id);assert.equal(projection.rollRef,dice.id);
 assert.deepEqual(controller.recoverCommitted(recoveryBinding).result,projection);
 const settlement=f.rules.readActionRollSettlement('c',q),success=faces[0]===faces[1]||faces[0]+faces[1]+2>=input.difficulty;
 assert.equal(receipt.result.success,success);assert.equal(settlement.playerGainsSuppressed,true);
 assert.equal(settlement.effects.hopeGain,0);assert.equal(settlement.effects.stressCleared,0);
 assert.equal(settlement.effects.fearGain,Number(faces[0]<faces[1]));
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,attack.initialStress+1);
 assert.equal(f.rules.readPcLife('c','pc').hope.hope,attack.initialHope);
 assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,attack.initialStress+1);
 assert.equal(draws,faces.length);
 const hit=f.rules.readPcAttack('c',q),peerHit=f.rules.readPeerHit('c',q);
 const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'),{readOnly:true});
 try{
  const raw=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c','pc-attack-damage-claim:'+hash(q));
  if(!success)assert.equal(raw,undefined);
  else{
   const claim=JSON.parse(raw.data);
   assert.equal(claim.status,'recorded');assert.equal(claim.effectRef,hit.id);
   assert.equal(claim.hostileCohortHash,hash(p.hostileCohort));
   assert.equal(claim.mixedRoll.rollRef,dice.id);assert.equal(claim.mixedRoll.rollHash,hash(f.rules.rolls.readOriginalRoll('c',q)));
   assert.equal(claim.mixedRoll.resultHash,hash(settlement.evidence.result));
   assert.deepEqual(claim.mixedRoll.hits,hit.targets.map(v=>v.hit));
  }
 }finally{db.close();}

 if(!success){assert.equal(hit,null);assert.equal(peerHit,null);assert.equal(receipt.effectRef,null);}
 if(success){
  assert.equal(hit.rollProof.rollRef,dice.id);assert.deepEqual(hit.hostileCohort,p.hostileCohort);
  const expected=p.hostileCohort.targets.map(v=>[v.actorId,faces[0]===faces[1]||faces[0]+faces[1]+2>=v.difficulty]);
  assert.deepEqual(hit.targets.map(v=>[v.npcId,v.hit]),expected);
  assert.equal(Boolean(peerHit),expected.find(v=>v[0]==='pc2')[1]);
  if(peerHit){assert.equal(peerHit.peerTarget.actorId,'pc2');assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),true);}
 }
 choices.close();f.restart();
 assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),receipt);
 assert.deepEqual(f.rules.settleNativeOwnerActionRoll('c',q,choice,{...options(),readOwnerRollChoice:decisionsRead}),receipt);assert.equal(draws,faces.length);
 assert.deepEqual(f.rules.readPcAttack('c',q),hit);
 function decisionsRead(id){const envelope=decisions.readCommand(id);return {...envelope.record,commandHash:envelope.commandHash,bindingHash:hash(envelope),sequence:decisions.sequenceFor(id),purpose:'owner_roll_choice_evidence',executionAuthority:false,effectsCommitted:false};}
 return {q,hit,peerHit,receipt};
}

for(const entry of [
 {name:'Hope nonlethal',primary:'npc',faces:[12,3,8],npcHit:true,peerHit:true},
 {name:'Hope lethal Avoid Death',primary:'npc',faces:[12,3,8],npcHit:true,peerHit:true,lethal:true,deathMove:'avoid_death'},
 {name:'Critical lethal Risk allocation and atomic rollback',primary:'npc',faces:[3,3,8],npcHit:true,peerHit:true,lethal:true,deathMove:'risk_it_all'},
 {name:'Fear lethal Avoid Death',primary:'pc2',faces:[3,12,8],npcHit:true,peerHit:true,lethal:true,deathMove:'avoid_death'}
])test('NC5 mixed terminal '+entry.name,async t=>{
 const peer={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:entry.lethal?5:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:entry.evasion??12,thresholds:{major:8,severe:16}}};
 const f=await nativeFeatureUseFixture(t,{extraPc:peer,stressMarked:3,hope:3,initialRange:'Melee',profileRef:'adversary:pale-court-fixer',additionalNpcs:[{actorId:'npc2',profileRef:'adversary:pale-court-fixer'}],pairwiseRanges:[{first:'npc',second:'pc2',band:'Melee'},{first:'pc',second:'npc2',band:'Melee'}]});
 const root=f.f,original=root.repository.getCharacter;
 const inventory=[{id:'nc2-katana',name:'Katana',category:'weapon',equipped:true,tier:1,hands:2,weapon_slot:'primary',trait:'Agility',range:'Melee',damage_die:10,damage_modifier:3,damage_type:'physical',features:['Quick']}];
 root.repository.getCharacter=id=>{const c=original(id);if(id==='pc')c.data={...c.data,inventory,traits:{Agility:2},proficiency:1};return c;};
 const other=f.observeTarget('npc2');
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-mixed-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const contact=f.rules.recordTargeting({...f.contact.request,id:'nc2-mixed-peer',targetActorId:'pc2',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);

 const weapon=sheetWeapons(f.options.readActorSnapshot('c','pc').data).find(w=>w.name==='Katana'),first=entry.primary==='npc'?f.contact:contact,second=entry.primary==='npc'?contact:f.contact,secondary=entry.primary==='npc'?'pc2':'npc';
 const range=a=>hash(f.rules.inspectEncounterRange('c','s','pc',a,f.options));
 const before=f.rules.readPcLife('c','pc'),defenderBefore=f.rules.readPcLife('c','pc2'),npcBefore=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 assert.equal(defenderBefore.defenses.hp.current,entry.lethal?5:0);
 const {q,hit,peerHit,receipt}=await exercise(t,'attack',entry.faces,{f,weapon,targetId:entry.primary,...(entry.primary==='pc2'?{peerTargetRef:first.targetRef}:{}),additionalTarget:{npcId:secondary,expectedRangeHash:range(secondary),primaryRef:first.targetRef,targetRef:second.targetRef},difficulty:Math.min(15,entry.evasion??12),initialStress:before.life.stress.current,initialHope:before.hope.hope});
 const npcAfter=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 assert.equal(npcAfter.hp.current<npcBefore.hp.current,entry.npcHit);
 assert.deepEqual(f.rules.readPcLife('c','pc2'),defenderBefore);
 assert.equal(Boolean(peerHit),entry.peerHit);
 if(peerHit){
  assert.equal(hit.damage.total,entry.faces[2]+3+(entry.faces[0]===entry.faces[1]?10:0));
  assert.equal(receipt.allActionConsequencesCommitted,false);
  const scene=f.f.root.sceneStore;
  scene.commitSnapshot({campaignId:'c',principal:'u2',sourceRef:'fixture-peer-armor',records:[{kind:'message',expectedRevision:null,data:{id:'mixed-peer-choice',campaignId:'c',channelId:'private-pc2',userId:'u2',deleted:false,origin:'discord_component',text:'Take damage'}}]},{check(){}});
  const source=f.options.sourceAuthority.authenticate({campaignId:'c',messageId:'mixed-peer-choice',userId:'u2',actorId:'pc2'});
  const choice={id:'mixed-peer-choice',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:hit.id,actorId:'pc2',ownerUserId:'u2',controlRevision:hit.peerTarget.controlRevision,resultRef:hit.id,resultHash:hash(hit),termsHash:hash(hit.peerTarget),sourceRef:source.id,sourceRevision:source.revision,useArmor:false};
  const opts={...f.options,readArmorChoice:()=>choice,rng:()=>{throw Error('No second damage draw permitted');}};
  assert.throws(()=>f.rules.commitPeerHitDamage('c',q,choice.id,{...opts,readArmorChoice:()=>({...choice,ownerUserId:'u'})}),/peer Armor choice/);
  const damage=f.rules.commitPeerHitDamage('c',q,choice.id,opts);
  assert.equal(damage.outcome.hpMarks,entry.lethal?1:entry.faces[0]===entry.faces[1]?3:2);if(entry.lethal)assert.equal(damage.after.hp.current,damage.after.hp.max);
  assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),false);
  const pending=f.rules.readPeerHitCompletion('c',q);
  assert.equal(pending.deathPending,!!entry.lethal);
  const parentBefore=receipt.actionAfter;
  assert.deepEqual(f.rules.read('c',q),entry.lethal?parentBefore:pending.actionAfter);
  if(entry.lethal){
   assert.equal(damage.outcome.deathChoiceRequired,true);assert.notEqual(parentBefore.status,'resolved');
   assert.deepEqual(pending.actionAfter,parentBefore);
   f.restart();assert.deepEqual(f.rules.read('c',q),parentBefore);assert.deepEqual(f.rules.readPeerHitCompletion('c',q),pending);
   const eligible=f.rules.readIncomingDeath('c',hit.id),reviewSource=await f.authoredSource('pc2','I review my death move.'),choiceSource=await f.authoredSource('pc2',entry.deathMove==='risk_it_all'?'I choose Risk It All.':'I choose Avoid Death.');
   const common={campaignId:'c',sceneId:'s',actorId:'pc2',ownerUserId:'u2',controlRevision:eligible.controlRevision,requestRef:eligible.id,eligibilityHash:hash(eligible),resourceRevision:damage.after.revision,actorSnapshotHash:hash(f.options.readActorSnapshot('c','pc2'))};
   const reviewed={...common,id:'mixed-death-review',kind:'incoming_death_review',sequence:1,sourceRef:reviewSource.id,sourceRevision:reviewSource.revision};
   const chosen={...common,id:'mixed-death-choice',kind:'incoming_death_choice',sequence:2,reviewRef:reviewed.id,move:entry.deathMove,sourceRef:choiceSource.id,sourceRevision:choiceSource.revision};
   f.rules.recordIncomingDeathReview('c',hit.id,{...f.options,readEvidence:()=>reviewed});
   f.rules.recordIncomingDeathChoice('c',hit.id,{...f.options,readEvidence:()=>chosen});
   const stream=entry.deathMove==='risk_it_all'?[5,2]:[12];let deathDraws=0;
   let death=f.rules.resolveIncomingDeath('c',hit.id,{...f.options,rng:sides=>{assert.equal(sides,12);deathDraws++;assert.ok(stream.length);return stream.shift();}});
   if(entry.deathMove==='risk_it_all'){
    assert.equal(death.status,'awaiting_allocation');assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,true);assert.deepEqual(f.rules.read('c',q),parentBefore);
    const allocationSource=await f.authoredSource('pc2','I clear five HP.');
    const allocation={id:'mixed-death-allocation',kind:'incoming_death_allocation',campaignId:'c',sceneId:'s',actorId:'pc2',ownerUserId:'u2',controlRevision:eligible.controlRevision,sourceRef:allocationSource.id,sourceRevision:allocationSource.revision,requestRef:death.requestRef,outcomeHash:hash(death),sequence:3,hp:5,stress:0};
    const options={...f.options,readEvidence:()=>allocation},preAllocation=structuredClone(f.rules.readPcLife('c','pc2'));
    // Inject a failure into this disposable fixture only, after the recovery
    // resource writes but before the parent update. Entire allocation rolls back.
    const fault=new DatabaseSync(join(f.f.directory,'actions.sqlite'));
    try{
     fault.exec("CREATE TRIGGER nc5_mixed_terminal_fault BEFORE UPDATE ON vk3_actions WHEN json_extract(NEW.data,'$.status')='resolved' BEGIN SELECT RAISE(ABORT,'NC5 mixed terminal fault'); END;");
     assert.throws(()=>f.rules.allocateIncomingDeathRecovery('c',hit.id,options),/NC5 mixed terminal fault/);
     assert.deepEqual(f.rules.readPcLife('c','pc2'),preAllocation);
     assert.deepEqual(f.rules.readIncomingDeathOutcome('c',hit.id),death);
     assert.deepEqual(f.rules.read('c',q),parentBefore);
    }finally{fault.exec('DROP TRIGGER IF EXISTS nc5_mixed_terminal_fault');fault.close();}
    f.restart();death=f.rules.allocateIncomingDeathRecovery('c',hit.id,{...f.options,readEvidence:()=>allocation});assert.equal(death.after.defenses.hp.current,1);
    assert.deepEqual(f.rules.allocateIncomingDeathRecovery('c',hit.id,{...f.options,readEvidence:()=>allocation}),death);
   }
   assert.equal(death.status,'resolved');assert.equal(deathDraws,entry.deathMove==='risk_it_all'?2:1);
   const completed=f.rules.readPeerHitCompletion('c',q);assert.equal(completed.deathPending,false);
   assert.deepEqual(f.rules.read('c',q),completed.actionAfter);
   if(entry.faces[0]<entry.faces[1]){
    assert.deepEqual(completed.actionAfter,parentBefore);
    const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),life=f.rules.readPcLife('c','pc'),settlement=f.rules.readActionRollSettlement('c',q);
    assert.equal(f.rules.previewGmStressConsequence(gm,{campaignId:'c',requestRef:q,rollRef:settlement.evidence.result.id,expectedActionRevision:parentBefore.revision,expectedLifeRevision:life.life.revision},f.options).kind,'mark_stress');
   }else assert.deepEqual(completed.actionAfter,{...parentBefore,status:'resolved',revision:parentBefore.revision+1});
   f.restart();assert.deepEqual(f.rules.readPeerHitCompletion('c',q),completed);
   assert.deepEqual(f.rules.resolveIncomingDeath('c',hit.id,{...f.options,rng(){throw Error('No death redraw');}}),death);
   assert.deepEqual(f.rules.read('c',q),completed.actionAfter);
  }
  f.restart();assert.deepEqual(f.rules.commitPeerHitDamage('c',q,choice.id,{...f.options,readArmorChoice:()=>choice,rng:opts.rng}),damage);
  assert.deepEqual(f.rules.inspectEncounterNpc('c','s','npc',f.options),npcAfter);
 }else assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),false);
 console.log('NC2_MIXED_PARENT',JSON.stringify({name:entry.name,npcHit:entry.npcHit,peerHit:entry.peerHit,damage:hit?.damage.total??null}));
});
