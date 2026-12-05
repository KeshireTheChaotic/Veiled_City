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
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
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
test('rolled movement plan uses canonical trait and exact prospective range, persists no executable request',async t=>{
 const f=await nativeFeatureUseFixture(t),s=await f.authoredSource('pc','I try to step across the unstable ledge.'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),request={...terms(f,s),distance:'Very Close',updates:[{npcId:'npc',band:'Far',expectedRangeHash:hash(range)}]},input=plan(s,'movement',request);
 const file=join(f.f.directory,'actions.sqlite'),before=readFileSync(file),life=f.rules.readPcLife('c','pc');
 assert.throws(()=>f.rules.commitNativePcMovement(request,f.options),/no-roll adjudication/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,declaration:'I succeed'},f.options),/declaration evidence/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,trait:'Agility'},f.options),/sheet trait/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,difficulty:4},f.options),/Closed owner Action Roll plan/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,difficulty:31},f.options),/Closed owner Action Roll plan/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,effect:{kind:'movement',request:{...request,updates:[{...request.updates[0],expectedRangeHash:'b'.repeat(64)}]}}},f.options),/range revision/);
 assert.deepEqual(readFileSync(file),before);
 const preview=f.rules.previewNativeOwnerActionRollPlan(input,f.options);assert.equal(preview.status,'preview');assert.equal(preview.executionAuthority,false);assert.equal(preview.effectsCommitted,false);assert.deepEqual(readFileSync(file),before);
 // SRD p. 73 and Modern Equipment: only an exact roll for silent travel
 // gains the Armor's flat modifier; a normal roll with the same trait does not.
 for(const [name,max] of [['Tyris Soft Armor',5],['Veilweave Coat',4]]){
  const opts={...f.options,readActorSnapshot:(c,a)=>{
   const actor=f.options.readActorSnapshot(c,a);
   Object.assign(actor.data,{thresholds:{major:10,severe:20},
    inventory:[{id:'quiet-armor',name,category:'armor',tier:2,equipped:true}]});
   actor.data.resources.armor={...actor.data.resources.armor,max};
   return actor;
  }};
  const silent={...input,effect:{...input.effect,moveSilently:true}};
  assert.equal(f.rules.previewNativeOwnerActionRollPlan(input,opts).prospectiveRequest.modifier,2);
  const terms=f.rules.previewNativeOwnerActionRollPlan(silent,opts).prospectiveRequest;
  assert.equal(terms.modifier,4);
  assert.equal(terms.termProof.modifiers.length,1);
 }
 const row=f.rules.prepareNativeOwnerActionRollPlan(input,f.options);assert.equal(row.status,'planned');assert.equal(row.prospectiveRequest.modifier,2);assert.equal(row.prospectiveRequest.difficulty,14);assert.equal(row.prospectiveRequest.termProof.trait.name,'Instinct');assert.deepEqual(row.prospectiveRequest.termProof.modifiers,[]);
 assert.equal(f.rules.rolls.readRequest('c',row.prospectiveRequest.id),null);assert.equal(f.rules.read('c',row.prospectiveRequest.id),null);
 assert.throws(()=>f.rules.prepareOwnerRollAction(row.prospectiveRequest,{check(){}}),/no executable consequence route/);
 assert.throws(()=>f.rules.rolls.createRequest(row.prospectiveRequest,{check(){}}),/no executable consequence route/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,difficulty:15},f.options),/Immutable/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),range);
 f.restart();assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',s.id),row);assert.deepEqual(f.rules.inspectNativeOwnerActionRollPlan('c',s.id,f.options),row);
 const later=await f.authoredSource('pc','I step to the safe ledge.'),move={...terms(f,later),resolution:'resolved_no_roll',distance:'Very Close',updates:request.updates};
 f.rules.commitNativePcMovement(move,f.options);assert.throws(()=>f.rules.inspectNativeOwnerActionRollPlan('c',s.id,f.options),/range revision/);
 assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',s.id),row);
});
test('rolled condition recovery plan requires delivered owned active condition and does not clear it',async t=>{
 const {f,conditionRef}=await deliveredReactionConditionFixture(t),s=await f.authoredSource('pc','I try to recover my bearings amid the confusion.'),input=plan(s,'condition_recovery',{...terms(f,s),conditionRef}),file=join(f.f.directory,'actions.sqlite'),before=readFileSync(file);
 const peer=await f.authoredSource('pc2','I try to recover their condition.');
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan(plan(peer,'condition_recovery',{...terms(f,peer,'pc2'),conditionRef}),f.options),/owned clearable/);
 assert.throws(()=>f.rules.commitNativePcConditionClear(input.effect.request,f.options),/no-roll adjudication/);
 const preview=f.rules.previewNativeOwnerActionRollPlan(input,f.options);assert.equal(preview.status,'preview');assert.deepEqual(readFileSync(file),before);
 const row=f.rules.prepareNativeOwnerActionRollPlan(input,f.options);assert.equal(row.prospectiveRequest.modifier,2);assert.equal(row.executionAuthority,false);assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions[0].status,'active');
 const later=await f.authoredSource('pc','I steady myself in the safe alcove.'),clear={...terms(f,later),resolution:'resolved_no_roll',conditionRef};
 f.rules.commitNativePcConditionClear(clear,f.options);assert.throws(()=>f.rules.inspectNativeOwnerActionRollPlan('c',s.id,f.options),/already cleared/);assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',s.id),row);
});

async function exercise(t,kind,faces,attack=null,movementTiming=null,incidental=false,movementSetup=null){
 const setup=attack??movementSetup??(kind==='condition_recovery'?await deliveredReactionConditionFixture(t):{f:await nativeFeatureUseFixture(t)}),f=setup.f,s=await f.authoredSource('pc',attack?'I fire at the spider in front.':'I attempt the difficult recovery or movement.');
 const rulesOptions=()=>attack?.successProficiency?.resource==='gold'?{...f.options,readCharacter:f.f.repository.getCharacter}:f.options;
 const targetId=attack?.targetId??'npc',range=f.rules.inspectEncounterRange('c','s','pc',targetId,rulesOptions()),request=attack?{...terms(f,s),npcId:targetId,expectedRangeHash:hash(range),weapon:attack.weapon,...(attack.attackTrait?{attackTrait:attack.attackTrait}:{}),...(attack.paidTraitBonus?{paidTraitBonus:attack.paidTraitBonus}:{}),...(attack.attackActivation?{attackActivation:attack.attackActivation}:{}),...(attack.attackActivations?{attackActivations:attack.attackActivations}:{}),...(attack.successProficiency?{successProficiency:attack.successProficiency}:{}),...(attack.peerTargetRef?{peerTargetRef:attack.peerTargetRef}:{}),...(attack.forced?{forcedMovement:{...(attack.forcedContext?{context:attack.forcedContext}:{}),updates:[{actorId:'pc',band:'Melee',expectedRangeHash:hash(range)},...(attack.forcedOther??[])]}}:{})}:kind==='movement'?{...terms(f,s),distance:movementSetup?.distance??'Very Close',updates:[{npcId:'npc',band:'Far',expectedRangeHash:hash(range)}]}:{...terms(f,s),conditionRef:setup.conditionRef};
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
 if(attack){
  const preview=f.rules.previewPcAttack(request,rulesOptions(),undefined,attack.moveBefore?f.rules.previewNativePcMovement(input.effect.movement,rulesOptions()).after:undefined);
  if(attack.expectedOverflow!==null)assert.equal(preview.minionOverflow?.eligibleCount,attack.expectedOverflow??3);
  input.difficulty=preview.difficulty;input.trait=preview.trait;
 }
 const p=f.rules.prepareNativeOwnerActionRollPlan(input,rulesOptions()),q=p.prospectiveRequest.id;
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
 const success=faces[0]===faces[1]||faces[0]+faces[1]+2+(attack?.paidTraitBonus?.amount??0)+(attack?.advantage?faces[2]:0)>=input.difficulty,duality=faces[0]===faces[1]?'Critical':faces[0]>faces[1]?'Hope':'Fear';
 assert.equal(receipt.result.success,success);assert.equal(receipt.result.duality,duality);
 if(attack?.recovery===false)assert.equal(f.rules.readActionRollSettlement('c',q).successRecovery,undefined);
 if(attack?.recovery){
  const settlement=f.rules.readActionRollSettlement('c',q);
  assert.equal(settlement.successRecovery?.face,attack.recovery.face);
  assert.equal(settlement.successRecovery?.cleared,attack.recovery.cleared);
  assert.equal(settlement.after.life.stress.current,beforeLife.life.stress.current-Number(duality==='Critical')-attack.recovery.cleared);
  assert.equal(projection.resources.stressCleared,Number(duality==='Critical')+attack.recovery.cleared);
 }
 if(attack?.selfStress){
  const expected=attack.selfStress,settlement=f.rules.readActionRollSettlement('c',q);
  assert.equal(receipt.resourceAfter.life.stress.current,expected.stress);
  assert.equal(receipt.resourceAfter.defenses.hp.current,expected.hp);
  assert.equal(receipt.resourceAfter.life.stress.current-settlement.after.life.stress.current,expected.marked);
  assert.equal(Boolean(receipt.deathRequestRef),expected.lethal===true);
  if(expected.lethal){
   const ref=receipt.deathRequestRef.slice('incoming-death:'.length),cause=f.rules.readIncomingDamage('c',ref),eligible=f.rules.readIncomingDeath('c',ref);
   assert.equal(cause.outcome.deathChoiceRequired,true);assert.equal(eligible.causeRef,cause.id);assert.equal(eligible.status,'awaiting_owner');
   assert.equal(f.rules.readPcLife('c','pc').life.deathState,null);
   const ingress=createDeathDecisionIngress({actionStore:f.rules,sourceAuthority:rulesOptions().sourceAuthority,readActorSnapshot:rulesOptions().readActorSnapshot,readDecision:()=>null});
   const deathTerms=ingress.readTerms('c',receipt.deathRequestRef,'death_review');
   assert.equal(deathTerms.actorId,'pc');assert.deepEqual(deathTerms.allowedMoves,['risk_it_all','avoid_death','blaze_of_glory']);
   assert.equal(projection.deathRequestRef,receipt.deathRequestRef);
   if(duality==='Fear'){
    const life=f.rules.readPcLife('c','pc'),gm=rulesOptions().gmSourceAuthority.authenticate(rulesOptions().gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),input={campaignId:'c',requestRef:q,rollRef:dice.id,expectedActionRevision:receipt.actionAfter.revision,expectedLifeRevision:life.life.revision};
    assert.throws(()=>f.rules.previewGmStressConsequence(gm,input,rulesOptions()),/Current affected owner/);
    assert.equal(f.rules.previewGmFictionConsequence(gm,input,rulesOptions()).kind,'fiction_only');
    assert.deepEqual(f.rules.readPcLife('c','pc'),life);
   }
  }
 }else if(attack?.selfStress===false)assert.equal(receipt.successStressRef,undefined);
 assert.equal(receipt.allActionConsequencesCommitted,success&&duality!=='Fear'&&!attack?.peerTargetRef);
 assert.equal(f.rules.read('c',q).status,receipt.allActionConsequencesCommitted?'resolved':'awaiting_consequence');
 assert.equal(f.rules.readHope('c','pc').hope,Math.min(beforeLife.hope.cap,beforeLife.hope.hope+Number((duality!=='Fear'||attack?.fearHope===true)&&!attack?.peerTargetRef)));
 assert.equal(f.rules.fear.readPool('c').amount,Math.min(12,beforeFear.amount+Number(duality==='Fear')));
 const moved=!!movementTiming&&(movementTiming!=='after_success'||success);
 const expectedRange=attack?.moveAfter&&attack?.forced?(success&&!attack.prevented&&!attack.declineForced?attack.moveHitBand:'Far'):attack?.forced&&success&&!attack.prevented&&!attack.declineForced?'Melee':attack?.moveBefore?(typeof attack.moveBefore==='string'?attack.moveBefore:'Melee'):moved||attack?.moveAfter||kind==='movement'&&(success||incidental)?'Far':range.band;
 assert.equal(f.rules.inspectEncounterRange('c','s','pc',targetId,rulesOptions()).band,expectedRange);
 if(moved){
  const movement=f.rules.readNativePcNoRoll('c',s.id,true);
  assert.equal(movement.id,receipt.movementRef);
  assert.equal(movement.rollProof.rollRef,dice.id);
  assert.equal(f.rules.readNativePcNoRoll('c',s.id)?.kind,success?'native_pc_condition_clear':undefined);
 }
 if(attack?.moveAfter||attack?.moveBefore){const move=f.rules.readNativePcNoRoll('c',s.id);assert.equal(move.id,receipt.movementRef);assert.equal(move.rollProof.rollRef,dice.id);}
 if(movementTiming==='after_success'&&!success){assert.equal(receipt.movementRef,undefined);assert.equal(f.rules.readNativePcNoRoll('c',s.id,true),null);}
 if(kind==='condition_recovery')assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===setup.conditionRef).status,success?'cleared':'active');
 if(!receipt.allActionConsequencesCommitted&&!receipt.deathRequestRef&&!attack?.peerTargetRef){
  const life=f.rules.readPcLife('c','pc'),gm=rulesOptions().gmSourceAuthority.authenticate(rulesOptions().gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),input={campaignId:'c',requestRef:q,rollRef:dice.id,expectedActionRevision:receipt.actionAfter.revision,expectedLifeRevision:life.life.revision};
  const preview=f.rules.previewGmStressConsequence(gm,input,rulesOptions());assert.equal(preview.effectsCommitted,false);assert.deepEqual(f.rules.readPcLife('c','pc'),life);
  const result=f.rules.commitGmStressConsequence(gm,input,rulesOptions());assert.equal(result.allActionConsequencesCommitted,true);assert.equal(result.stressMarked,1);assert.equal(f.rules.read('c',q).status,'resolved');
  assert.equal(f.rules.readPcLife('c','pc').life.stress.current,life.life.stress.current+1);
  assert.deepEqual(f.rules.commitGmStressConsequence(gm,input,rulesOptions()),result);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc',targetId,rulesOptions()).band,expectedRange);
 }
 assert.deepEqual(controller.recoverCommitted(recoveryBinding).result,projection);
 choices.close();f.restart();assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),receipt);
 assert.deepEqual(f.rules.settleNativeOwnerActionRoll('c',q,choice,{...options(),readOwnerRollChoice:decisionsRead}),receipt);assert.equal(draws,faces.length);
 function decisionsRead(id){const envelope=decisions.readCommand(id);return {...envelope.record,commandHash:envelope.commandHash,bindingHash:hash(envelope),sequence:decisions.sequenceFor(id),purpose:'owner_roll_choice_evidence',executionAuthority:false,effectsCommitted:false};}
 return {f,q};
}
test('printed Minion overflow reuses the attack dice and defeats only eligible visible Minions',async t=>{
 // Daggerheart SRD 2.0 p. 99. Use the source rule only in the temporary catalog.
 const crawler={name:'Darkweave Crawler',type:'Minion',tier:1,difficulty:10,thresholds:'—',hp:1,stress:1,attack:'-2',standard:'Bite — Melee — 2 physical',features:['Minion (3) - Passive: Defeat another Minion within attack range per 3 damage if this roll also hits it.']};
 const bramble={...crawler,name:'Tangle Bramble',difficulty:11,attack:'-1',standard:'Thorns — Melee — 2 physical',features:[]};
 const profileRef='adversary:darkweave-crawler',actorIds=['near','spare','hard','far','unseen'];
 const f=await nativeFeatureUseFixture(t,{profileRef,adversaryFixtures:[crawler,bramble],additionalNpcs:actorIds.map(actorId=>({actorId,profileRef:actorId==='hard'?'adversary:tangle-bramble':profileRef})),
  pairwiseRanges:actorIds.map(second=>({first:'pc',second,band:second==='far'?'Far':'Close'}))});
 for(const id of actorIds.filter(v=>v!=='unseen'))f.observeTarget(id);
 const original=f.f.repository.getCharacter,inventory=['Test Pistol — Instinct, Close, d8 physical'];
 f.f.repository.getCharacter=id=>{const sheet=original(id);sheet.data={...sheet.data,proficiency:1,inventory};return sheet;};
 const {q}=await exercise(t,'attack',[7,1,4],{f,weapon:sheetWeapons({inventory})[0]});
 const hit=f.rules.readPcAttack('c',q),hp=id=>f.rules.inspectEncounterNpc('c','s',id,f.options).hp.current;
 assert.equal(hit.damage.total,4);
 assert.equal(hit.marks,1);
 assert.equal(hit.minionOverflow.length,1);
 assert.ok(['near','spare'].includes(hit.minionOverflow[0].npcId));
 assert.equal(hp('near')+hp('spare'),1);
 for(const id of ['hard','far','unseen'])assert.equal(hp(id),1);
 assert.equal(hp('npc'),0);
});
// SRD 2.0 p. 60: Invigorating, using the same native action/attack fixtures.
test('Invigorating uses the claimed success die and commits capped recovery with attack damage',async t=>{
 for(const [name,range,die,faces,cleared] of [
  ['Enchanted Lute','Close',8,[6,6,4,5],1],
  ['Scepter of Elias','Far',6,[6,6,2,5],0],
  ['Enchanted Lute','Close',8,[1,2],null]
 ]){
  const f=await nativeFeatureUseFixture(t,{stressMarked:3});
  const original=f.f.repository.getCharacter;
  const inventory=[{id:'invigorating',name,equipped:true,trait:'Presence',range,damage_die:die,damage_modifier:3,damage_type:'magic'}];
  f.f.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Presence:2}};return pc;};
  const {q}=await exercise(t,'attack',faces,{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null,recovery:cleared===null?false:{face:faces[2],cleared}});
  const settlement=f.rules.readActionRollSettlement('c',q),damage=f.rules.readPcAttack('c',q);
  if(cleared===null){assert.equal(settlement.successRecovery,undefined);assert.equal(damage,null);continue;}
  assert.equal(settlement.successRecovery.claimRef,'pc-attack-damage-claim:'+hash(q));
  assert.equal(damage.damage.dice[0],faces[3]);
  assert.equal(f.rules.readPcLife('c','pc').life.stress.current,2-cleared);
 }
});
// SRD pp. 50, 65: Painful triggers only on success and cannot spend unmarked HP as Armor.
test('Painful uses compulsory Stress, overflow, and final HP with no extra entropy',async t=>{
 for(const entry of [
  {stressMarked:2,hpMarked:0,faces:[12,1,7],selfStress:{stress:3,hp:0,marked:1}},
  {stressMarked:6,hpMarked:0,faces:[12,1,7],selfStress:{stress:6,hp:1,marked:0}},
  {stressMarked:6,hpMarked:5,faces:[12,1,7],selfStress:{stress:6,hp:6,marked:0,lethal:true}},
  {stressMarked:2,hpMarked:0,faces:[4,9,7],selfStress:{stress:3,hp:0,marked:1}},
  {stressMarked:6,hpMarked:5,faces:[4,9,7],selfStress:{stress:6,hp:6,marked:0,lethal:true}},
  {stressMarked:6,hpMarked:0,faces:[6,6,7],selfStress:{stress:6,hp:0,marked:1}},
  {stressMarked:2,hpMarked:0,faces:[1,2],selfStress:false}
 ]){
  const f=await nativeFeatureUseFixture(t,{stressMarked:entry.stressMarked,hpMarked:entry.hpMarked,level:8});
  const original=f.f.repository.getCharacter;
  const inventory=[{id:'bloodstaff',name:'Bloodstaff',equipped:true,trait:'Instinct',range:'Far',damage_die:20,damage_modifier:7,damage_type:'magic',tier:4,hands:2,weapon_slot:'primary'}];
  f.f.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Instinct:2}};return pc;};
  const {q}=await exercise(t,'attack',entry.faces,{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null,selfStress:entry.selfStress});
  if(entry.selfStress){
   const damage=f.rules.readPcAttack('c',q);assert.equal(damage.damage.total,entry.faces[0]===entry.faces[1]?34:14);
   const saved=f.rules.readNativeOwnerActionIntrinsic('c',q);assert.deepEqual(saved.resourceAfter.defenses.armorSlots,f.rules.readActionRollSettlement('c',q).after.defenses.armorSlots);
  }
 }
});
test('actual native owner dice settle successful movement and replay without entropy',t=>exercise(t,'movement',[12,1]));
test('failed movement records intrinsic failure without changing range',t=>exercise(t,'movement',[1,2]));
test('critical recovery clears only the delivered condition',t=>exercise(t,'condition_recovery',[2,2]));
test('SRD p. 51: bundled movement and successful condition recovery each save a receipt',t=>exercise(t,'condition_recovery',[2,2],null,'before'));
test('SRD p. 51: already legal movement after a failed condition recovery still settles',t=>exercise(t,'condition_recovery',[1,2],null,'after'));
 test('SRD pp. 51-52: explicitly recovery-dependent movement settles after success',t=>exercise(t,'condition_recovery',[2,2],null,'after_success'));
 test('SRD pp. 51-52: explicitly recovery-dependent movement never settles on failure',t=>exercise(t,'condition_recovery',[1,2],null,'after_success'));
test('successful movement with Fear applies effect and retains unresolved GM consequence',t=>exercise(t,'movement',[5,12]));

// SRD pp. 52, 62, 65: damage-triggered temporary conditions and paid NPC spotlight recovery.
test('weapon conditions use shared native conditions and one paid spotlight to clear',async t=>{
 for(const entry of [{name:'Rime Scepter',trait:'Knowledge',range:'Close',damage_modifier:6,condition:'Restrained',initialRange:'Close'},{name:"Adder's Fang",trait:'Finesse',range:'Melee',damage_modifier:9,condition:'Vulnerable',initialRange:'Melee'}]){
  const template={name:'Condition Fixture',type:'Standard',tier:2,difficulty:10,thresholds:'8 / 20',hp:6,stress:4,attack:'+1',standard:'Strike - Melee - 1d8 physical',features:[]};
  const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:condition-fixture',adversaryFixtures:[template],initialRange:entry.initialRange});
  const old=f.f.repository.getCharacter;
  const inventory=[{id:'condition-weapon',name:entry.name,trait:entry.trait,range:entry.range,damage_die:8,damage_modifier:entry.damage_modifier,damage_type:'magic',equipped:true,tier:2,hands:1,weapon_slot:'primary'}];
  f.f.repository.getCharacter=id=>{const pc=old(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,[entry.trait]:2}};return pc;};
  const {q}=await exercise(t,'attack',[12,1,5],{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null});
  const attack=f.rules.readPcAttack('c',q),window=f.rules.readNativeNpcConditionWindow('c','npc');
  assert.equal(attack.appliedCondition,entry.condition);assert.equal(window.conditions.length,1);const condition=window.conditions[0];assert.equal(condition.condition,entry.condition);assert.equal(condition.status,'active');
  const ga=f.options.gmSourceAuthority,gm=ga.authenticate(ga.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
  const clear={campaignId:'c',sceneId:'s',npcId:'npc',id:'clear-weapon-condition',conditionRef:condition.id,expectedConditionHash:hash(condition),gmSourceRef:gm.id,gmSourceRevision:gm.revision};
  if(entry.condition==='Restrained'){
   const range=f.rules.inspectEncounterRange('c','s','npc','pc',f.options);
   const move={campaignId:'c',sceneId:'s',npcId:'npc',actorId:'pc',id:'blocked-by-restrained',band:'Very Close',expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision};
   assert.throws(()=>f.rules.previewNpcSpotlightMovement(move,f.options),/Restrained/i);
   const repeat=await exercise(t,'attack',[12,1,5],{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null,interactionId:'repeat-condition-owner-choice'});
   assert.equal(f.rules.readPcAttack('c',repeat.q).conditionAlreadyPresent,'Restrained');assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);
  }else {
   const s=await f.authoredSource('pc','I attack the vulnerable target again.');
   const currentRange=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
   const next=f.rules.previewPcAttack({...terms(f,s),npcId:'npc',expectedRangeHash:hash(currentRange),weapon:sheetWeapons({inventory})[0]},f.options);
   assert.ok(next.vulnerableTargetHash);
  }
  const before=f.rules.fear.readPool('c'),spot=f.rules.readSpotlightCount('c',f.rules.readEncounter('c','s',f.options).id,'npc');
  assert.throws(()=>f.rules.previewNpcTemporaryConditionClear({...clear,expectedConditionHash:'0'.repeat(64)},f.options),/temporary condition/);
  assert.throws(()=>f.rules.previewNpcTemporaryConditionClear({...clear,npcId:'pc'},f.options),/independent NPC/);
  assert.equal(f.rules.previewNpcTemporaryConditionClear(clear,f.options).effectsCommitted,false);assert.deepEqual(f.rules.fear.readPool('c'),before);
  const saved=f.rules.commitNpcTemporaryConditionClear(clear,f.options);assert.equal(saved.spotlight.count,(spot?.count??0)+1);assert.equal(f.rules.fear.readPool('c').amount,before.amount-1);
  assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions[0].status,'cleared');assert.deepEqual(f.rules.readPcAttack('c',q),attack);
  f.restart();assert.deepEqual(f.rules.commitNpcTemporaryConditionClear(clear,f.options),saved);assert.equal(f.rules.fear.readPool('c').amount,before.amount-1);
  assert.throws(()=>f.rules.commitNpcTemporaryConditionClear({...clear,id:'new-clear'},f.options),/temporary condition/);
 }
});

// SRD pp. 48-49, 52: the default GM spotlight selects the same paid condition clearance as the rule store.
for(const moveAfter of [false,true])test('default NPC spotlight can clear a weapon condition '+(moveAfter?'then move in the same spotlight':'without rolling or moving'),async t=>{
 const template={name:'Condition Fixture',type:'Standard',tier:2,difficulty:10,thresholds:'8 / 20',hp:6,stress:4,attack:'+1',standard:'Strike - Melee - 1d8 physical',features:[]};
 const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:ritual-enforcement-team'}),root=f.f,original=root.repository.getCharacter;
 const inventory=[{id:'condition-weapon',name:'Rime Scepter',trait:'Knowledge',range:'Close',damage_die:8,damage_modifier:6,damage_type:'magic',equipped:true,tier:3,hands:1,weapon_slot:'primary'}];
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Knowledge:2},evasion:12,thresholds:{major:5,severe:10}};return pc;};
 await exercise(t,'attack',[12,1,5],{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null});
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const condition=f.rules.readNativeNpcConditionWindow('c','npc').conditions[0],move=moveAfter?'after_clear:npc:'+condition.id+':Very Close':'clear_condition:npc:'+condition.id;
 const before=f.rules.fear.readPool('c').amount,range=f.rules.inspectEncounterRange('c','s','npc','pc',f.options),sentBefore=root.sent.length;
 let calls=0,draws=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{draws++;throw Error('temporary condition clearance must not roll');};
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(c.purpose==='npc_spotlight'){calls++;assert.ok(c.options.includes(move));assert.ok(!c.options.some(v=>v.startsWith('move:npc:')||v.startsWith('approach:npc:')));return {text:JSON.stringify(moveAfter?{move,distance:'Very Close',bands:[]}:{move})};}
  return {text:'The tall figure struggles against the ice.',materialClaims:[]};
 }};
 f.restart();const source=await f.authoredSource('pc','I watch the frozen figure.'),origin=f.options.sourceAuthority.eventForReference(source.id);
 const message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(calls,1);assert.equal(draws,0);assert.equal(f.rules.fear.readPool('c').amount,before-1);assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions[0].status,'cleared');if(moveAfter){const after=f.rules.inspectEncounterRange('c','s','npc','pc',f.options);assert.equal(after.band,'Very Close');const spotlight=f.rules.readSpotlightCount('c',f.rules.readEncounter('c','s',f.options).id,'npc');assert.equal(spotlight.count,1);assert.ok(after.movementRef);}else assert.deepEqual(f.rules.inspectEncounterRange('c','s','npc','pc',f.options),range);
 const notice=root.sent.slice(sentBefore).find(v=>/overcomes the temporary Restrained condition/.test(v.content??''));assert.ok(notice);assert.doesNotMatch(notice.content,/PRIVATE_NPC_CANARY/);if(moveAfter)assert.match(notice.content,/It moves to Very Close range/);
 const sent=root.sent.length;f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.equal(calls,1);assert.equal(draws,0);assert.equal(f.rules.fear.readPool('c').amount,before-1);assert.equal(root.sent.length,sent);
});

test('peer attacks reuse owner rolls and incoming damage without player gains or consent',async t=>{
 for(const entry of [{faces:[12,1,8],useArmor:true,hp:0,expected:1},{faces:[6,6,8],useArmor:false,hp:5,expected:6},{faces:[1,12,8],useArmor:false,hp:0,expected:2},{faces:[1,12,8],useArmor:false,hp:5,expected:6},{faces:[1,2],hp:0,expected:0}]){
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:entry.hp,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3});
  const original=f.f.repository.getCharacter,inventory=[{id:'peer-pistol',name:'Test Pistol',equipped:true,trait:'Instinct',range:'Close',damage_die:8,damage_modifier:3,damage_type:'physical',hands:1,weapon_slot:'primary'}];
  f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Instinct:2}};return pc;};
  const {q}=await exercise(t,'attack',entry.faces,{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null});
  const settlement=f.rules.readActionRollSettlement('c',q);
  assert.equal(settlement.playerGainsSuppressed,true);assert.equal(settlement.effects.hopeGain,0);assert.equal(settlement.effects.stressCleared,0);assert.equal(settlement.successRecovery,undefined);
  assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,entry.hp);
  const hit=f.rules.readPeerHit('c',q);
  if(entry.faces.length===2){assert.equal(hit,null);continue;}
  assert.equal(hit.peerTarget.actorId,'pc2');assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),true);
  const defender=await f.authoredSource('pc2','I move away.'),range=f.rules.inspectEncounterRange('c','s','pc2','pc',f.options);
  assert.throws(()=>f.rules.previewNativePcMovement({...terms(f,defender,'pc2'),distance:'Very Close',updates:[{npcId:'pc',band:'Far',expectedRangeHash:hash(range)}]},f.options),/Pending incoming damage/);
  if(entry.faces[0]<entry.faces[1]){
   const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),receipt=f.rules.readNativeOwnerActionIntrinsic('c',q),life=f.rules.readPcLife('c','pc');
   assert.throws(()=>f.rules.previewGmStressConsequence(gm,{campaignId:'c',requestRef:q,rollRef:settlement.evidence.result.id,expectedActionRevision:receipt.actionAfter.revision,expectedLifeRevision:life.life.revision},f.options),/Pending peer damage/);
  }
  const scene=f.f.root.sceneStore;
  scene.commitSnapshot({campaignId:'c',principal:'u2',sourceRef:'fixture-peer-armor',records:[{kind:'message',expectedRevision:null,data:{id:'peer-choice',campaignId:'c',channelId:'private-pc2',userId:'u2',deleted:false,origin:'discord_component',text:entry.useArmor?'Use Armor':'Take damage'}}]},{check(){}});
  const source=f.options.sourceAuthority.authenticate({campaignId:'c',messageId:'peer-choice',userId:'u2',actorId:'pc2'});
  const choice={id:'peer-choice',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:hit.id,actorId:'pc2',ownerUserId:'u2',controlRevision:hit.peerTarget.controlRevision,resultRef:hit.id,resultHash:hash(hit),termsHash:hash(hit.peerTarget),sourceRef:source.id,sourceRevision:source.revision,useArmor:entry.useArmor};
  const opts={...f.options,readArmorChoice:()=>choice};
  assert.throws(()=>f.rules.commitPeerHitDamage('c',q,choice.id,{...opts,readArmorChoice:()=>({...choice,ownerUserId:'u'})}),/peer Armor choice/);
  const before=f.rules.readPcLife('c','pc2'),preview=f.rules.previewPeerHitDamage('c',q,choice.id,opts);
  assert.equal(preview.effectsCommitted,false);assert.deepEqual(f.rules.readPcLife('c','pc2'),before);
  const receipt=f.rules.commitPeerHitDamage('c',q,choice.id,opts);
  assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,entry.expected);assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),false);
  assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,Number(entry.useArmor));
  if(entry.expected===6){assert.equal(receipt.outcome.deathChoiceRequired,true);const ingress=createDeathDecisionIngress({actionStore:f.rules,sourceAuthority:f.options.sourceAuthority,readActorSnapshot:f.options.readActorSnapshot,readDecision:()=>null});assert.equal(ingress.readTerms('c','incoming-death:'+hit.id,'death_review').actorId,'pc2');}
  if(entry.faces[0]<entry.faces[1]){
   const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),life=f.rules.readPcLife('c','pc');
   const input={campaignId:'c',requestRef:q,rollRef:settlement.evidence.result.id,expectedActionRevision:intrinsic.actionAfter.revision,expectedLifeRevision:life.life.revision};
   if(entry.expected===6){
    assert.throws(()=>f.rules.previewGmStressConsequence(gm,input,f.options),/Pending peer damage or death move/);
    assert.throws(()=>f.rules.previewGmFictionConsequence(gm,input,f.options),/Pending peer damage or death move/);
    const eligible=f.rules.readIncomingDeath('c',hit.id),reviewSource=await f.authoredSource('pc2','I review my death move.'),choiceSource=await f.authoredSource('pc2','I choose Avoid Death.');
    const common={campaignId:'c',sceneId:'s',actorId:'pc2',ownerUserId:'u2',controlRevision:eligible.controlRevision,requestRef:eligible.id,eligibilityHash:hash(eligible),resourceRevision:receipt.after.revision,actorSnapshotHash:hash(f.options.readActorSnapshot('c','pc2'))};
    const reviewed={...common,id:'peer-death-review',kind:'incoming_death_review',sequence:1,sourceRef:reviewSource.id,sourceRevision:reviewSource.revision};
    const chosen={...common,id:'peer-death-choice',kind:'incoming_death_choice',sequence:2,reviewRef:reviewed.id,move:'avoid_death',sourceRef:choiceSource.id,sourceRevision:choiceSource.revision};
    f.rules.recordIncomingDeathReview('c',hit.id,{...f.options,readEvidence:()=>reviewed});
    f.rules.recordIncomingDeathChoice('c',hit.id,{...f.options,readEvidence:()=>chosen});
    const death=f.rules.resolveIncomingDeath('c',hit.id,{...f.options,rng:()=>12});assert.equal(death.status,'resolved');assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);
    assert.equal(f.rules.previewGmStressConsequence(gm,input,f.options).kind,'mark_stress');
    assert.deepEqual(f.rules.readPcLife('c','pc'),life);
   }else assert.equal(f.rules.previewGmStressConsequence(gm,input,f.options).kind,'mark_stress');
  }
  f.restart();assert.deepEqual(f.rules.commitPeerHitDamage('c',q,choice.id,{...f.options,readArmorChoice:()=>choice}),receipt);
 }
});

// SRD pp. 50, 53, 72, 92; Veiled City AGENTS.md PvP. Existing incoming
// defense buttons settle the verified peer hit; the attacker cannot click.
test('peer hits reuse the private incoming-defense control and owner death ingress',async t=>{
 for(const lethal of [false,true]){
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:lethal?5:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3}),root=f.f;
  const original=root.repository.getCharacter,inventory=[{id:'peer-pistol',name:'Test Pistol',equipped:true,trait:'Instinct',range:'Close',damage_die:8,damage_modifier:3,damage_type:'physical',hands:1,weapon_slot:'primary'}];
  root.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Instinct:2}};return pc;};
  const {q}=await exercise(t,'attack',[12,1,8],{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null});
  for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
  root.rootOptions.nativeFeatureRollsEnabled=true;
  root.rootOptions.rng=()=>{throw Error('Ordinary peer mitigation must not draw');};
  f.restart();
  const hit=f.rules.readPeerHit('c',q),before=f.rules.readPcLife('c','pc2'),attacker=f.rules.readPcLife('c','pc'),fear=f.rules.fear.readPool('c');
  const notice=await root.root.fearDefense.presentPeer('c',q),message=root.sent.find(m=>m.id===notice.messageId);
  assert.equal(notice.phase,'armor');assert.equal(message.channelId,'private-pc2');assert.match(message.content,/Damage 11 physical/);assert.doesNotMatch(message.content,/Hope die|Fear die|pc2|Test Pistol/);
  const count=root.sent.length;await root.root.fearDefense.presentPeer('c',q);assert.equal(root.sent.length,count);
  const button=message.components[0].components.find(b=>b.custom_id.endsWith(lethal?':noarmor':':armor'));
  function event(id,user='u2',channel='private-pc2'){return {id,client:root.client,guildId:'c',channelId:channel,user:{id:user,bot:false},message,customId:button.custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async body=>root.replies.push(body),reply:async body=>root.replies.push(body)};}
  root.client.emit('interactionCreate',event('wrong-peer-owner','u'));await root.root.drain();assert.deepEqual(f.rules.readPcLife('c','pc2'),before);assert.equal(f.rules.readIncomingDamage('c',hit.id),null);
  root.errors.length=0;
  const used=event('peer-owner-defense');root.client.emit('interactionCreate',used);await root.root.drain();
  assert.deepEqual(root.errors,[]);const receipt=f.rules.readIncomingDamage('c',hit.id),completion=f.rules.readPeerHitCompletion('c',q);
  assert.equal(receipt.outcome.hpMarks,1);assert.equal(receipt.after.hp.current,lethal?6:1);assert.equal(receipt.after.armorSlots.current,lethal?0:1);assert.equal(completion.deathPending,lethal);
  assert.deepEqual(f.rules.readPcLife('c','pc'),attacker);assert.deepEqual(f.rules.fear.readPool('c'),fear);
  assert.equal(f.rules.read('c',q).status,'resolved');
  if(lethal){assert.equal(f.rules.readIncomingDeath('c',hit.id).ownerUserId,'u2');assert.ok(root.sent.some(m=>m.channelId==='private-pc2'&&m.components?.some(row=>row.components.some(b=>b.custom_id?.startsWith('vk2death:')))));}
  f.restart();root.client.emit('interactionCreate',used);await root.root.drain();assert.deepEqual(f.rules.readIncomingDamage('c',hit.id),receipt);assert.equal((await root.root.fearDefense.presentPeer('c',q)).status,lethal?'peer_death_pending':'peer_settled');
 }
});

// SRD pp. 50, 56, 58-60, 67, 69, 72: fixed-face peer attacks use the same
// damage and compulsory Stress plans, with defender-owned Armor selection.
test('source weapon riders settle peer HP and Stress through native incoming damage',async t=>{
 const cases=[
  {name:'Twisted Dagger',trait:'Knowledge',range:'Melee',die:8,modifier:0,type:'physical',features:['Piercing'],faces:[12,1,6],armor:false,hp:2,stress:0},
  {name:'War Pick',trait:'Strength',range:'Melee',die:8,modifier:3,type:'physical',features:['Deadly'],faces:[6,6,8],armor:false,hp:4,stress:0},
  {name:'War Pick',trait:'Strength',range:'Melee',die:8,modifier:3,type:'physical',features:['Deadly'],faces:[6,6,8],armor:true,hp:2,stress:0},
  {name:"Cyrurgien's Scalpel",trait:'Knowledge',range:'Melee',die:8,modifier:3,type:'physical',features:['Scary'],faces:[12,1,5],armor:true,hp:1,stress:1},
  {name:'Collapsible Baton',trait:'Strength',range:'Melee',die:8,modifier:0,type:'physical',faces:[12,1,8],armor:true,hp:0,stress:1},
  {name:'Fury Gem',trait:'Instinct',range:'Close',die:8,modifier:3,type:'magic',faces:[12,1,8],armor:false,hp:2,stress:1},
  {name:'Blackblood Tendril',trait:'Instinct',range:'Close',die:6,modifier:8,type:'magic',faces:[1,12,6],armor:true,hp:1,stress:1}
 ];
 for(const entry of cases){
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,initialRange:'Melee'});
  const original=f.f.repository.getCharacter,inventory=[{id:'weapon',name:entry.name,equipped:true,trait:entry.trait,range:entry.range,damage_die:entry.die,damage_modifier:entry.modifier,damage_type:entry.type,features:entry.features??[],hands:1,weapon_slot:'primary'}];
  f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,[entry.trait]:2}};return pc;};
  const {q}=await exercise(t,'attack',entry.faces,{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null});
  const hit=f.rules.readPeerHit('c',q),scene=f.f.root.sceneStore;
  scene.commitSnapshot({campaignId:'c',principal:'u2',sourceRef:'peer-rider-choice',records:[{kind:'message',expectedRevision:null,data:{id:'peer-rider-choice',campaignId:'c',channelId:'private-pc2',userId:'u2',deleted:false,origin:'discord_component',text:entry.armor?'Use Armor':'Take damage'}}]},{check(){}});
  const source=f.options.sourceAuthority.authenticate({campaignId:'c',messageId:'peer-rider-choice',userId:'u2',actorId:'pc2'});
  const choice={id:'peer-rider-choice',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:hit.id,actorId:'pc2',ownerUserId:'u2',controlRevision:hit.peerTarget.controlRevision,resultRef:hit.id,resultHash:hash(hit),termsHash:hash(hit.peerTarget),sourceRef:source.id,sourceRevision:source.revision,useArmor:entry.armor};
  const opts={...f.options,readArmorChoice:()=>choice,rng(){throw Error('Weapon riders do not add damage entropy');}};
  const preview=f.rules.previewPeerHitDamage('c',q,choice.id,opts);assert.equal(preview.outcome.hpMarks,entry.hp,entry.name);assert.equal(preview.outcome.stressMarked??0,entry.stress,entry.name);
  const receipt=f.rules.commitPeerHitDamage('c',q,choice.id,opts);
  assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,entry.hp,entry.name);assert.equal(f.rules.readPcLife('c','pc2').life.stress.current,entry.stress,entry.name);
  assert.equal(f.rules.readPcLife('c','pc2').defenses.armorSlots.current,Number(entry.armor));
  f.restart();assert.deepEqual(f.rules.commitPeerHitDamage('c',q,choice.id,{...f.options,readArmorChoice:()=>choice}),receipt);
 }
});

 // SRD 2.0 p. 69: Inverted uses the bound weapon attack, not damage success.
 // Veiled City AGENTS.md PvP override: suppress every player gain.
test('Inverted grants capped Hope on Fear hit or miss and never on PvP',async t=>{
 for(const entry of [{faces:[1,12,4],hope:3,expected:1},{faces:[1,2],hope:3,expected:1},{faces:[12,1,4],hope:3,expected:1},{faces:[1,2],hope:6,expected:0},{faces:[1,2],hope:3,expected:0,peer:true},{faces:[1,12,4],hope:3,expected:1,primary:true}]){
  const extraPc=entry.peer?{id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}}:undefined;
  const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',hope:entry.hope,...(entry.peer?{pcOnly:true,extraPc}:{profileRef:'adversary:ritual-enforcement-team'})});
  const original=f.f.repository.getCharacter,inventory=[{id:'needle',name:'Void Needle',equipped:true,trait:'Finesse',range:'Melee',damage_die:4,damage_modifier:6,damage_type:'physical',hands:1,weapon_slot:'secondary',features:['Inverted']}];
  if(entry.primary)inventory.unshift({id:'blade',name:'Dagger',equipped:true,trait:'Finesse',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',hands:1,weapon_slot:'primary'});
  f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Finesse:2}};return pc;};
  const {q}=await exercise(t,'attack',entry.faces,{f,weapon:sheetWeapons({inventory})[0],fearHope:true,expectedOverflow:null,...(entry.peer?{targetId:'pc2',peerTargetRef:f.contact.targetRef}:{})});
  const settlement=f.rules.readActionRollSettlement('c',q);
  assert.equal(settlement.effects.hopeGain,entry.expected);
  assert.equal(Boolean(settlement.fearHope),!entry.peer&&entry.faces[0]<entry.faces[1]);
  assert.equal(settlement.effects.fearGain,entry.faces[0]<entry.faces[1]?1:0);
  assert.equal(settlement.playerGainsSuppressed,entry.peer?true:undefined);
 }
});


// SRD 2.0 p. 51, 92; Veiled City PvP: voluntary travel belongs to the
// attacking owner and does not displace or select mitigation for the defender.
test('peer attack with explicitly declared Close travel afterward reuses owner movement',async t=>{
 for(const faces of [[12,1,8],[1,2]]){
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3});
  const original=f.f.repository.getCharacter,inventory=[{id:'peer-pistol',name:'Test Pistol',equipped:true,trait:'Instinct',range:'Close',damage_die:8,damage_modifier:3,damage_type:'physical',hands:1,weapon_slot:'primary'}];
  f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Instinct:2}};return pc;};
  const before=f.rules.readPcLife('c','pc2');
  const {q}=await exercise(t,'attack',faces,{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null,moveAfter:true});
  assert.deepEqual(f.rules.readPcLife('c','pc2'),before);
  assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),faces.length===3);
  assert.equal(f.rules.readActionRollSettlement('c',q).playerGainsSuppressed,true);
  const next=await f.authoredSource('pc','I look for the other combatant.');
  assert.throws(()=>f.rules.inspectPcTarget(next,f.contact.targetRef,f.options),/sight range or attendance changed/);
 }
});


// SRD pp. 66-69, 92: successful Hooked attack moves a PC without
// deciding their damage mitigation or granting the attacking PC resources.
test('peer Hooked attack relocates only on hit, preserving defender choices',async t=>{
 for(const moveBefore of [false,'Very Close'])for(const faces of [[12,1,4],[1,2]]){
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3});
  const original=f.f.repository.getCharacter,inventory=[{id:'grappler',name:'Grappler',equipped:true,trait:'Finesse',range:'Close',damage_die:6,damage_modifier:0,damage_type:'physical',hands:1,weapon_slot:'secondary',features:['Hooked']}];
  f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Finesse:2}};return pc;};
  const before=f.rules.readPcLife('c','pc2');
  const {q}=await exercise(t,'attack',faces,{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null,forced:true,moveBefore});
  assert.deepEqual(f.rules.readPcLife('c','pc2'),before);
  assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),faces.length===3);
  assert.equal(f.rules.readActionRollSettlement('c',q).playerGainsSuppressed,true);
  if(faces.length===3){
   const hit=f.rules.readPeerHit('c',q);assert.equal(hit.forcedMovement.prevented,false);
   assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,'Melee');
   const next=await f.authoredSource('pc','I look at the other combatant.');
   assert.throws(()=>f.rules.inspectPcTarget(next,f.contact.targetRef,f.options),/sight range or attendance changed/);
   f.restart();assert.deepEqual(f.rules.readPeerHit('c',q),hit);
  }else assert.equal(f.rules.readPeerHit('c',q),null);
 }
});

test('SRD p. 73 Bloodthirsty uses actual Melee critical and ordinary HP recovery settlement',async t=>{
 for(const [range,faces,hpMarked,expected] of [['Melee',[6,6,4],3,2],['Close',[6,6,4],3,3],['Melee',[12,1,4],3,3],['Melee',[6,6,4],0,0]]){
  const f=await nativeFeatureUseFixture(t,{level:5,armorMax:6,hpMarked,initialRange:range});
  const original=f.f.repository.getCharacter,inventory=[{id:'armor',name:'Bloodstone Plate Armor',category:'armor',tier:3,equipped:true},{id:'bow',name:'Compact Pistol',equipped:true,trait:'Finesse',range:'Close',damage_die:8,damage_modifier:0,damage_type:'physical'}];
  f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,thresholds:{major:18,severe:40},proficiency:1,traits:{...pc.data.traits,Finesse:2}};return pc;};
  const {q}=await exercise(t,'attack',faces,{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null});
  const settlement=f.rules.readActionRollSettlement('c',q);assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,expected);
  if(range==='Melee'&&faces[0]===faces[1])assert.equal(settlement.criticalHpRecovery.cleared,hpMarked-expected);else assert.equal(settlement.criticalHpRecovery,undefined);
 }
});


test('peer attack after Close approach uses exact current projected range and invalidates general sight',async t=>{
 for(const faces of [[12,1,4],[1,2]]){
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3});
  const original=f.f.repository.getCharacter,inventory=[{id:'peer-blade',name:'Test Blade',equipped:true,trait:'Instinct',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',hands:1,weapon_slot:'primary'}];
  f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Instinct:2}};return pc;};
  const before=f.rules.readPcLife('c','pc2');
  const {q}=await exercise(t,'attack',faces,{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null,moveBefore:true});
  assert.deepEqual(f.rules.readPcLife('c','pc2'),before);
  assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),faces.length===3);
  assert.equal(f.rules.readActionRollSettlement('c',q).playerGainsSuppressed,true);
  const next=await f.authoredSource('pc','I look at the other combatant.');
  assert.throws(()=>f.rules.inspectPcTarget(next,f.contact.targetRef,f.options),/sight range or attendance changed/);
 }
});


// SRD 2.0 pp. 51-52, 62, 72: actual HP marked after Armor determines
// Freezing. The existing owner recovery roll gates the ensuing movement.
test('Rime Scepter imposes actual PC Restrained only after mitigation; recovery permits movement only on success',async t=>{
 for(const spec of [{armor:true,faces:null},{armor:false,faces:[12,1]},{armor:false,faces:[1,2]}]){
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,traits:{Instinct:2},resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3}),root=f.f;
  const original=root.repository.getCharacter,inventory=[{id:'rime',name:'Rime Scepter',equipped:true,trait:'Knowledge',range:'Close',damage_die:8,damage_modifier:6,damage_type:'magic',hands:1,weapon_slot:'primary'}];
  root.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Knowledge:2}};return pc;};
  const {q}=await exercise(t,'attack',[12,1,4],{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null});
  const hit=f.rules.readPeerHit('c',q);assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc2').conditions.length,0);
  for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
  root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('ordinary mitigation must not draw');};
  f.restart();
  const notice=await root.root.fearDefense.presentPeer('c',q),message=root.sent.find(m=>m.id===notice.messageId),button=message.components[0].components.find(b=>b.custom_id.endsWith(spec.armor?':armor':':noarmor'));
  root.client.emit('interactionCreate',{id:'freeze-defense',client:root.client,guildId:'c',channelId:'private-pc2',user:{id:'u2',bot:false},message,customId:button.custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async body=>root.replies.push(body),reply:async body=>root.replies.push(body)});
  await root.root.drain();assert.deepEqual(root.errors,[]);
  const damage=f.rules.readIncomingDamage('c',hit.id);assert.equal(damage.outcome.hpMarks,spec.armor?1:2);
  const conditions=f.rules.readNativePcReactionConditionWindow('c','pc2').conditions;
  if(spec.armor){assert.deepEqual(conditions,[]);continue;}
  const condition=conditions[0];assert.equal(condition.condition,'Restrained');assert.equal(condition.status,'active');assert.match(root.replies.at(-1).content,/Condition applied: Restrained/);
  const readIncomingInteraction=id=>{const interactions=openInteractionReceipts(join(root.directory,'interactions.sqlite'));try{return interactions.read(id);}finally{interactions.close();}};
  assert.equal(f.rules.inspectPcConditionDelivery('c',condition,{...f.options,readIncomingInteraction}),true);
  assert.equal(f.rules.inspectPcConditionDelivery('c',condition,{...f.options,readIncomingInteraction:()=>null}),false);
  const source=await f.authoredSource('pc2','I break the ice and move away only if I am free.'),range=f.rules.inspectEncounterRange('c','s','pc2','pc',f.options),base=terms(f,source,'pc2'),movement={...base,distance:'Very Close',updates:[{npcId:'pc',band:'Far',expectedRangeHash:hash(range)}]};
  assert.throws(()=>f.rules.previewNativePcMovement(movement,f.options),/Restrained/i);
  const input=plan(source,'condition_recovery',{...base,conditionRef:condition.id});
  input.effect={...input.effect,movement,movementAfter:true,movementOnSuccess:true};
  let choices,controller,draws=0;const decisions=openComponentDecisionStore(),seen=new WeakSet();t.after(()=>{choices?.close();decisions.close();});
  const options=()=>({...f.options,readIncomingInteraction,readOwnerRollChoice:id=>choices?.readRecorded(id),rng:()=>spec.faces[draws++]});
  const prepared=f.rules.prepareNativeOwnerActionRollPlan(input,options()),ref=prepared.prospectiveRequest.id;
  f.rules.activateNativeOwnerActionRoll('c',source.id,options());
  const ports=f.rules.nativeOwnerActionRollPorts('c',ref,options()),notices=createDiscordRollNotices({client:root.client,sceneStore:root.root.sceneStore,sourceAuthority:f.options.sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation});
  choices=createDiscordOwnerRollChoices({client:root.client,sceneStore:root.root.sceneStore,sourceAuthority:f.options.sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation,notices,decisionStore:decisions,clock:()=>30000,wasObserved:e=>seen.has(e),rebindRequest:()=>f.rules.inspectNativeOwnerActionRollBinding('c',ref,options())});
  const lifecycle=createRollActionLifecycle({sourceAuthority:f.options.sourceAuthority,preparation:ports.preparation,rollStore:f.rules.rolls,actionStore:f.rules,ownerInspector:ports.ownerInspector});
  controller=createOwnerRollController({actionStore:f.rules,sourceAuthority:f.options.sourceAuthority,preparation:ports.preparation,lifecycle,ownerInspector:ports.ownerInspector,notices,choices,featureOptions:options(),rng:options().rng});
  await controller.publish('c',ref);root.sent.at(-1).createdTimestamp=10000;
  const event={id:'recover-ice',client:root.client,guildId:'c',channelId:'private-pc2',user:{id:'u2',bot:false},createdTimestamp:20000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'resolve',getString:()=>ref}};
  seen.add(event);await assert.rejects(controller.resolve(event),/GM roll arbitration/);
  const choice=choices.readRecorded(event.id),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
  f.rules.recordGmRollPass(gm,{campaignId:'c',requestRef:ref},options());
  f.rules.drawNativeOwnerActionRoll('c',ref,choice,options());
  const intrinsic=f.rules.settleNativeOwnerActionRoll('c',ref,choice,options()),success=spec.faces[0]===12;
  assert.equal(intrinsic.result.success,success);assert.equal(draws,2);
  assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc2').conditions[0].status,success?'cleared':'active');
  assert.equal(f.rules.inspectEncounterRange('c','s','pc2','pc',f.options).band,success?'Far':'Close');
  assert.equal(!!intrinsic.movementRef,success);
  f.restart();assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',ref),intrinsic);
 }
});


// Veiled City Modern Equipment / Greenheart Maul: Rooted applies only on
// natural ground. Unknown context is not permission to relocate the holder.
test('Rooted uses equipped printed source and current GM ground adjudication',async t=>{
 for(const ground of ['natural','other']){
  const maul={id:'maul',name:'Greenheart Maul',equipped:true,trait:'Strength',range:'Melee',damage_die:12,damage_modifier:8,damage_type:'magic',hands:2,weapon_slot:'primary'};
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,inventory:[maul],resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3});
  const original=f.f.repository.getCharacter,inventory=[{id:'grappler',name:'Grappler',equipped:true,trait:'Finesse',range:'Close',damage_die:6,damage_modifier:0,damage_type:'physical',hands:1,weapon_slot:'secondary',features:['Hooked']}];
  f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Finesse:2}};return pc;};
  const source=await f.authoredSource('pc','I pull the target with Grappler.'),range=f.rules.inspectEncounterRange('c','s','pc','pc2',f.options),request={...terms(f,source),npcId:'pc2',peerTargetRef:f.contact.targetRef,weapon:sheetWeapons({inventory})[0],expectedRangeHash:hash(range),forcedMovement:{updates:[{actorId:'pc',band:'Melee',expectedRangeHash:hash(range)}]}};
  assert.throws(()=>f.rules.previewPcAttack(request,f.options),/ground adjudication/);
  const {q}=await exercise(t,'attack',[12,1,4],{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null,forced:true,forcedContext:{ground,routeTravel:'unknown'},prevented:ground==='natural'});
  const effect=f.rules.readPeerHit('c',q).forcedMovement;
  assert.equal(effect.prevented,ground==='natural');
  if(ground==='natural')assert.equal(effect.prevention.feature,'Rooted');
  f.restart();assert.deepEqual(f.rules.readPeerHit('c',q).forcedMovement,effect);
 }
});


// Veiled City Adversary Compendium / Traffic Saint: source, alliance,
// marked-route travel and Close range must all qualify.
test('Right of Way needs an established alliance and marked-route travel within Close',async t=>{
 let allied=true;
 const f=await nativeFeatureUseFixture(t,{additionalNpcs:[{actorId:'saint',profileRef:'adversary:traffic-saint'}],pairwiseRanges:[{first:'pc',second:'saint',band:'Close'},{first:'npc',second:'saint',band:'Close'}],readWorldSnapshot:(c,s)=>({complete:true,campaignId:c,sceneId:s,records:allied?[{kind:'relationship',status:'active',subjectRef:'npc',attributes:{type:'ally',target_ref:'saint'}}]:[]})});
 const original=f.f.repository.getCharacter,inventory=[{id:'grappler',name:'Grappler',equipped:true,trait:'Finesse',range:'Close',damage_die:6,damage_modifier:0,damage_type:'physical',hands:1,weapon_slot:'secondary',features:['Hooked']}];
 f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Finesse:2}};return pc;};
 const source=await f.authoredSource('pc','I pull the target with Grappler.'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),other=f.rules.inspectEncounterRange('c','s','npc','saint',f.options);
 const request={...terms(f,source),npcId:'npc',weapon:sheetWeapons({inventory})[0],expectedRangeHash:hash(range),forcedMovement:{updates:[{actorId:'pc',band:'Melee',expectedRangeHash:hash(range)},{actorId:'saint',band:'Close',expectedRangeHash:hash(other)}]}};
 assert.throws(()=>f.rules.previewPcAttack(request,f.options),/marked-route travel adjudication/);
 const preview=routeTravel=>f.rules.previewPcAttack({...request,forcedMovement:{...request.forcedMovement,context:{ground:'unknown',routeTravel}}},f.options);
 const marked=preview('marked'),otherRoute=preview('other');assert.notEqual(marked.forcedMovementHash,otherRoute.forcedMovementHash);
 allied=false;const nonAlly=preview('marked');assert.notEqual(marked.forcedMovementHash,nonAlly.forcedMovementHash);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
 allied=true;
 const {q}=await exercise(t,'attack',[12,1,4],{f,weapon:sheetWeapons({inventory})[0],forced:true,forcedOther:[{actorId:'saint',band:'Close',expectedRangeHash:hash(other)}],forcedContext:{ground:'unknown',routeTravel:'marked'},expectedOverflow:null,prevented:true});
 const hit=f.rules.readPcAttack('c',q);
 assert.equal(hit.forcedMovement.prevented,true);
 assert.equal(hit.forcedMovement.prevention.feature,'Right of Way');
 assert.deepEqual(hit.forcedMovement.before,hit.forcedMovement.after);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
 assert.equal(f.rules.inspectEncounterRange('c','s','npc','saint',f.options).band,'Close');
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
});


// SRD p. 51: the risk is in the other ordinary action, not legal Close travel.
test('ordinary action roll retains incidental Close movement on success and failure',async t=>{
 for(const faces of [[12,1],[1,2]])await exercise(t,'movement',faces,null,null,true);
});

// SRD pp. 51,73: Quick-Striding extends incidental travel, not success.
test('Quick-Striding Far travel settles exactly once on success and failure',async t=>{
 for(const faces of [[12,1],[1,2]]){
  const f=await nativeFeatureUseFixture(t,{level:2,armorMax:5,armorMarked:0}),old=f.f.repository.getCharacter;
  f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[{id:'wyrdwood',name:'Wyrdwood Splint Armor',category:'armor',tier:2,equipped:true}],thresholds:{major:12,severe:23},evasion:10};return pc;};
  const {q}=await exercise(t,'movement',faces,null,null,true,{f,distance:'Far'});
  assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success,faces[0]===12);
 }
});
// SRD p. 51 and pp. 66-69: two adjudicated endpoints from the same
// declared travel; the actual hit/miss/prevention selects the starting geometry.
test('post-Hooked travel selects the actual relocation branch and survives restart',async t=>{
 for(const [faces,rooted,declineForced=false] of [[[12,1,4],false],[[1,2],false],[[12,1,4],true],[[12,1,4],false,true]]){
  const maul={id:'maul',name:'Greenheart Maul',equipped:true,trait:'Strength',range:'Melee',damage_die:12,damage_modifier:8,damage_type:'magic',hands:2,weapon_slot:'primary'};
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,...(rooted?{inventory:[maul]}:{}),resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:3,hope:3});
  const original=f.f.repository.getCharacter,inventory=[{id:'grappler',name:'Grappler',equipped:true,trait:'Finesse',range:'Close',damage_die:6,damage_modifier:0,damage_type:'physical',hands:1,weapon_slot:'secondary',features:['Hooked']}];
  f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Finesse:2}};return pc;};
  const before=f.rules.readPcLife('c','pc2'),{q}=await exercise(t,'attack',faces,{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null,forced:true,moveAfter:true,moveHitBand:'Very Close',prevented:rooted,declineForced,...(rooted?{forcedContext:{ground:'natural',routeTravel:'unknown'}}:{})});
  const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),hit=f.rules.readPeerHit('c',q);
  assert.deepEqual(f.rules.readPcLife('c','pc2'),before);
  assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),faces.length===3);
  f.restart();assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readPeerHit('c',q),hit);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,faces.length===3&&!rooted&&!declineForced?'Very Close':'Far');
 }
});

test('SRD pp. 50,73 Sharp adds one qualified damage die only on successful Melee attacks',async t=>{
 for(const [range,faces,expected,bonus] of [
  ['Melee',[12,1,4,3],7,3],
  ['Melee',[6,6,4,3],19,7],
  ['Close',[6,6,4],12,0],
  ['Melee',[1,2],null,0]
 ]){
  const f=await nativeFeatureUseFixture(t,{level:5,armorMax:5,initialRange:range});
  const original=f.f.repository.getCharacter,inventory=[{id:'armor',name:'Spiked Plate Armor',category:'armor',tier:3,equipped:true},{id:'bow',name:'Compact Pistol',equipped:true,trait:'Finesse',range:'Close',damage_die:8,damage_modifier:0,damage_type:'physical'}];
  f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,thresholds:{major:15,severe:30},proficiency:1,traits:{...pc.data.traits,Finesse:2}};return pc;};
  const {q}=await exercise(t,'attack',faces,{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null});
  const result=f.rules.readPcAttack('c',q);
  if(expected===null){assert.equal(result,null);continue;}
  assert.equal(result.damage.total,expected);
  const extra=result.damage.conditionalBonus;
  assert.equal(extra?extra.die+extra.criticalBonus:0,bonus);
  if(extra)assert.equal(extra.sources[0].targetId,'npc');
 }
});

test('SRD p. 77 chosen attack trait uses owner roll and keeps printed damage',async t=>{
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee'});
 const {page,house,...printed}=inventoryExchangeCatalog('Longsword');
 const weaponItem={...printed,id:'blade',equipped:true};
 const inventory=planEquipmentAttachment([weaponItem,{id:'gem',name:'Gem of Precision',category:'item',quantity:1}],'gem','blade').inventoryAfter;
 const original=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Strength:0,Finesse:2}};return pc;};
 const w=sheetWeapons({inventory}).find(v=>v.name==='Longsword');
 const s=await f.authoredSource('pc','I attack with Knowledge.'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 const request={...terms(f,s),npcId:'npc',expectedRangeHash:hash(range),weapon:w,attackTrait:'Knowledge'};
 assert.throws(()=>f.rules.previewPcAttack(request,f.options),/Exact attached attack trait/);
 const {q}=await exercise(t,'attack',[12,1,4],{f,weapon:w,attackTrait:'Finesse',expectedOverflow:null});
 const hit=f.rules.readPcAttack('c',q);
 assert.equal(hit.request.attackTrait,'Finesse');assert.equal(hit.weapon.trait,w.trait);assert.equal(hit.damage.total,4+printed.damage_modifier);
});


 // SRD pp. 50-51,64: compulsory self direct HP shares the native
 // successful-action resource and final-HP workflow, not Armor or Stress.
 test('Incendiary self direct HP marks once and opens owner death eligibility on the last HP',async t=>{
  for(const hpMarked of [0,5]){
   const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:aster-vale-contractor',level:8,initialRange:'Very Close',hpMarked,stressMarked:2});
   const inventory=[{...inventoryExchangeCatalog('Black Powder Serpentine'),id:'serpentine',equipped:true}],original=f.f.repository.getCharacter;
   f.f.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Strength:2,Agility:-1}};return pc;};
   const {q}=await exercise(t,'attack',[12,1,2],{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null,selfStress:{stress:2,hp:hpMarked+1,marked:0,lethal:hpMarked===5}});
   const hit=f.rules.readPcAttack('c',q);assert.equal(hit.selfDirectHp,1);
   const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
   assert.deepEqual(intrinsic.resourceAfter.defenses.armorSlots,f.rules.readActionRollSettlement('c',q).after.defenses.armorSlots);
   if(hpMarked===5)assert.equal(f.rules.readIncomingDamage('c',intrinsic.deathRequestRef.slice('incoming-death:'.length)).kind,'direct_hp_mark');
  }
 });

test('SRD p. 76 Airblade activation extends exact Melee weapon and claims use on miss',async t=>{
 const f=await nativeFeatureUseFixture(t,{initialRange:'Close'});
 const {page,house,...printed}=inventoryExchangeCatalog('Longsword');
 const weaponItem={...printed,id:'blade',equipped:true};
 const inventory=planEquipmentAttachment([weaponItem,{id:'charm',name:'Airblade Charm',category:'item',quantity:1}],'charm','blade').inventoryAfter;
 const original=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,[printed.trait]:2}};return pc;};
 const w=sheetWeapons({inventory}).find(v=>v.name==='Longsword'),activation=weaponAttackActivationOptions({inventory},w)[0];
 assert.equal(w.range,'Melee');assert.equal(activation.range,'Close');
 const src=await f.authoredSource('pc','I attack without activating the charm.'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 assert.throws(()=>f.rules.previewPcAttack({...terms(f,src),npcId:'npc',expectedRangeHash:hash(range),weapon:w},f.options),/within current weapon range/);
 assert.equal(f.rules.inspectWeaponActivation('c','pc',w,activation.ref,f.options).used,0);
 const {q}=await exercise(t,'attack',[1,2],{f,weapon:w,attackActivation:activation.ref,expectedOverflow:null});
 assert.equal(f.rules.readPcAttack('c',q),null);
 assert.equal(f.rules.inspectWeaponActivation('c','pc',w,activation.ref,f.options).used,1);
 f.restart();assert.equal(f.rules.inspectWeaponActivation('c','pc',w,activation.ref,f.options).used,1);
});

test('SRD p. 76 Corrector Sprite grants ordinary advantage and spends one rest-limited use',async t=>{
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee'}),printed=inventoryExchangeCatalog('Longsword');
 const inventory=[{...printed,id:'blade',equipped:true},{id:'sprite',name:'Corrector Sprite',category:'item',quantity:1}];
 const original=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,[printed.trait]:2}};return pc;};
 const w=sheetWeapons({inventory})[0],activation=weaponAttackActivationOptions({inventory},w)[0];
 assert.equal(activation.advantage,1);
 const {q}=await exercise(t,'attack',[12,1,4,3],{f,weapon:w,attackActivation:activation.ref,advantage:true,expectedOverflow:null});
 const roll=f.rules.rolls.readResultForRequest('c',q);
 assert.deepEqual(roll.advDice,[4]);
 assert.equal(f.rules.readPcAttack('c',q).damage.total,3+printed.damage_modifier);
 assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',w,activation.ref,f.options),/limit reached/);
 f.restart();assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',w,activation.ref,f.options),/limit reached/);
});

// SRD pp. 51, 60, 90: one attack's damage, individual GM reaction rolls.
test('Eruptive native owner action settles NPC reactions and replays without dice',async t=>{
 const profile={name:'Eruptive Fixture',type:'Standard',tier:2,difficulty:10,thresholds:'5 / 9',hp:5,stress:3,attack:'0',standard:'Strike - Melee - 2 physical',features:[]},profileRef='adversary:eruptive-fixture';
 const f=await nativeFeatureUseFixture(t,{profileRef,adversaryFixtures:[profile],additionalNpcs:[{actorId:'near',profileRef},{actorId:'far',profileRef}],pairwiseRanges:[{first:'pc',second:'near',band:'Very Close'},{first:'pc',second:'far',band:'Far'}],initialRange:'Melee',level:2});
 const inventory=[{...inventoryExchangeCatalog('Hammer of Exota'),id:'hammer',equipped:true}],original=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Instinct:2}};return pc;};
 const {q}=await exercise(t,'attack',[12,1,8,1],{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null});
 const hit=f.rules.readPcAttack('c',q);assert.equal(hit.damage.total,14);assert.equal(hit.marks,3);
 assert.equal(hit.areaReaction.outcomes.length,1);const o=hit.areaReaction.outcomes[0];assert.equal(o.actorId,'near');assert.equal(o.rawDamage,7);assert.equal(o.marks,2);assert.equal(o.hpAfter.current,3);
});


// SRD pp. 51-52, 94; Veiled City Executioner / No Appeal. The
// printed trigger can be another independent creature's actual clearance.
test('NPC clearance triggers a separate Stress-funded movement reaction without a second spotlight',async t=>{
 const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:ritual-enforcement-team',additionalNpcs:[{actorId:'executioner',profileRef:'adversary:pale-court-executioner'}],pairwiseRanges:[{first:'pc',second:'executioner',band:'Close'},{first:'npc',second:'executioner',band:'Close'}]}),root=f.f,original=root.repository.getCharacter;
 f.observeTarget('executioner');
 const inventory=[{id:'condition-weapon',name:'Rime Scepter',trait:'Knowledge',range:'Close',damage_die:8,damage_modifier:6,damage_type:'magic',equipped:true,tier:3,hands:1,weapon_slot:'primary'}];
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Knowledge:2},evasion:12,thresholds:{major:5,severe:10}};return pc;};
 await exercise(t,'attack',[12,1,5],{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null});
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const condition=f.rules.readNativeNpcConditionWindow('c','npc').conditions[0],move='clear_condition:npc:'+condition.id;
 const before=f.rules.fear.readPool('c').amount,encounter=f.rules.readEncounter('c','s',f.options),stress=f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,spotlight=f.rules.readSpotlightCount('c',encounter.id,'executioner');
 let calls=0,draws=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{draws++;throw Error('temporary condition clearance must not roll');};
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(c.purpose==='npc_spotlight'){
   calls++;
   if(c.options.includes(move))return {text:JSON.stringify({move})};
   const reaction=c.npcs.find(v=>v.npcId==='executioner')?.movementReactions?.[0];
   assert.equal(reaction?.targetActorId,'npc');assert.ok(c.options.includes(reaction.move));
   return {text:JSON.stringify({move:reaction.move,distance:'Very Close',bands:[{actorId:'pc',band:'Close'}]})};
  }
  return {text:'The tall figure struggles against the ice.',materialClaims:[]};
 }};
 f.restart();const source=await f.authoredSource('pc','I watch the frozen figure.'),origin=f.options.sourceAuthority.eventForReference(source.id);
 const message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(calls,2);assert.equal(draws,0);assert.equal(f.rules.fear.readPool('c').amount,before-1);
 const cleared=f.rules.readNativeNpcConditionWindow('c','npc').conditions[0];assert.equal(cleared.status,'cleared');
 const receipt=f.rules.readNpcSpotlightMovement('c','npc-condition-reaction:'+hash([cleared.clearRef,'executioner','adversary:pale-court-executioner:no-appeal']));
 assert.ok(receipt);assert.equal(receipt.reactionProof.targetKind,'npc');assert.equal(receipt.cost.npcStress,1);assert.equal(receipt.cost.fear,0);
 assert.equal(f.rules.readSpotlightCount('c',encounter.id,'npc').count,1);assert.deepEqual(f.rules.readSpotlightCount('c',encounter.id,'executioner'),spotlight);
 assert.equal(f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,stress+1);
 assert.equal(f.rules.inspectEncounterRange('c','s','npc','executioner',f.options).band,'Very Close');assert.equal(f.rules.inspectEncounterRange('c','s','pc','executioner',f.options).band,'Close');
 assert.ok(root.sent.some(v=>v.content?.includes('marking 1 Stress and moving toward that figure.')));assert.doesNotMatch(JSON.stringify(root.sent),/PRIVATE_NPC_/);
 const sent=root.sent.length;f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(calls,2);assert.equal(draws,0);assert.equal(root.sent.length,sent);assert.equal(f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,stress+1);
 assert.equal(f.rules.inspectEncounterRange('c','s','npc','executioner',f.options).band,'Very Close');
});

// SRD pp. 55-56,76-77: the source-qualified acquired weapon uses its ordinary
// attack, attached alternate trait, limited reach and Powerful damage together.
test('acquired attached weapon executes one native attack with all qualified attachment sources',async t=>{
 const f=await nativeFeatureUseFixture(t,{initialRange:'Close'});
 const {page,house,...printed}=inventoryExchangeCatalog('Longsword');
 const blade={...printed,id:'acquired:qualified-blade',equipped:true};
 let inventory=[blade,...[['stone','Greatstone'],['gem','Gem of Precision'],['charm','Airblade Charm']].map(([id,name])=>({id,name,category:'item',quantity:1}))];
 for(const id of ['stone','gem','charm'])inventory=planEquipmentAttachment(inventory,id,blade.id).inventoryAfter;
 const original=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Finesse:2}};return pc;};
 const w=sheetWeapons({inventory}).find(v=>v.itemHash),activation=weaponAttackActivationOptions({inventory},w)[0];
 const {q}=await exercise(t,'attack',[12,1,2,7],{f,weapon:w,attackTrait:'Finesse',attackActivation:activation.ref,expectedOverflow:null});
 const hit=f.rules.readPcAttack('c',q);assert.equal(hit.damage.total,10);assert.equal(hit.request.attackTrait,'Finesse');assert.equal(hit.weapon.trait,'Agility');
 assert.equal(f.rules.inspectWeaponActivation('c','pc',w,activation.ref,f.options).used,1);
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.equal(f.rules.inspectWeaponActivation('c','pc',w,activation.ref,f.options).used,1);
});

// SRD pp. 50,53,65,86-87: a successful Fear attack can impose its own
// final HP; Risk It All recovery does not erase the original GM opportunity.
test('lethal Fear attack resumes after exact owner recovery without redrawing the attack',async t=>{
 for(const deathFaces of [[6,6],[8,2]]){
 const f=await nativeFeatureUseFixture(t,{stressMarked:6,hpMarked:5,level:8});
 const original=f.f.repository.getCharacter,inventory=[{id:'bloodstaff',name:'Bloodstaff',equipped:true,trait:'Instinct',range:'Far',damage_die:20,damage_modifier:7,damage_type:'magic',tier:4,hands:2,weapon_slot:'primary'}];
 f.f.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Instinct:2}};return pc;};
 const {q}=await exercise(t,'attack',[4,9,7],{f,weapon:sheetWeapons({inventory})[0],expectedOverflow:null,selfStress:{stress:6,hp:6,marked:0,lethal:true}});
 const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),hit=f.rules.readPcAttack('c',q),ref=intrinsic.deathRequestRef.slice('incoming-death:'.length),eligible=f.rules.readIncomingDeath('c',ref),cause=f.rules.readIncomingDamage('c',ref);
 const reviewSource=await f.authoredSource('pc','I review my death move.'),choiceSource=await f.authoredSource('pc','I choose Risk It All.');
 const common={campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:eligible.controlRevision,requestRef:eligible.id,eligibilityHash:hash(eligible),resourceRevision:cause.after.revision,actorSnapshotHash:hash(f.options.readActorSnapshot('c','pc'))};
 const reviewed={...common,id:'self-death-review',kind:'incoming_death_review',sequence:1,sourceRef:reviewSource.id,sourceRevision:reviewSource.revision};
 const chosen={...common,id:'self-death-choice',kind:'incoming_death_choice',sequence:2,reviewRef:reviewed.id,move:'risk_it_all',sourceRef:choiceSource.id,sourceRevision:choiceSource.revision};
 f.rules.recordIncomingDeathReview('c',ref,{...f.options,readEvidence:()=>reviewed});
 f.rules.recordIncomingDeathChoice('c',ref,{...f.options,readEvidence:()=>chosen});
 let draws=0;let death=f.rules.resolveIncomingDeath('c',ref,{...f.options,rng:()=>deathFaces[draws++]});
 assert.equal(draws,2);
 if(deathFaces[0]!==deathFaces[1]){
  assert.equal(death.status,'awaiting_allocation');
  const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
  assert.throws(()=>f.rules.previewGmStressConsequence(gm,{campaignId:'c',requestRef:q,rollRef:intrinsic.request.rollRef,expectedActionRevision:intrinsic.actionAfter.revision,expectedLifeRevision:death.after.life.revision},f.options),/Current affected owner/);
  const allocationSource=await f.authoredSource('pc','I allocate 4 HP and 4 Stress recovery.');
  const allocation={id:'self-death-allocation',kind:'incoming_death_allocation',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:eligible.controlRevision,sourceRef:allocationSource.id,sourceRevision:allocationSource.revision,requestRef:eligible.id,outcomeHash:hash(death),sequence:3,hp:4,stress:4};
  death=f.rules.allocateIncomingDeathRecovery('c',ref,{...f.options,readEvidence:()=>allocation});
  assert.equal(death.after.defenses.hp.current,2);assert.equal(death.after.life.stress.current,2);
 }
 assert.equal(death.status,'resolved');assert.equal(death.after.life.deathState.status,'recovered');
 f.restart();
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),life=f.rules.readPcLife('c','pc');
 const input={campaignId:'c',requestRef:q,rollRef:intrinsic.request.rollRef,expectedActionRevision:intrinsic.actionAfter.revision,expectedLifeRevision:life.life.revision};
 assert.deepEqual(life,death.after);assert.throws(()=>f.rules.previewGmStressConsequence(gm,{...input,expectedLifeRevision:input.expectedLifeRevision-1},f.options),/Current affected owner/);
 assert.equal(f.rules.previewGmFictionConsequence(gm,input,f.options).kind,'fiction_only');
 assert.equal(f.rules.previewGmStressConsequence(gm,input,f.options).kind,'mark_stress');
 const receipt=f.rules.commitGmStressConsequence(gm,input,{...f.options,rng(){throw Error('No additional dice');}});
 assert.equal(receipt.deathRecoveryHash,hash(death));assert.equal(receipt.deathRecoveryRef,death.id);assert.equal(receipt.stressMarked,1);assert.equal(f.rules.read('c',q).status,'resolved');assert.deepEqual(f.rules.readPcAttack('c',q),hit);
 f.restart();assert.deepEqual(f.rules.commitGmStressConsequence(gm,input,f.options),receipt);
 }
});

for(const branch of ['activate','decline','miss'])test('SRD pp. 53, 64, 76 independent odds activation and post-hit cost: '+branch,async t=>{
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',stressMarked:2,level:8});
 const entry=inventoryExchangeCatalog('Dagger'),hatchet=inventoryExchangeCatalog('Hatchet');
 const inventory=[{...entry,id:'blade',equipped:true},{...hatchet,id:'secondary',equipped:true},{id:'sprite',name:'Corrector Sprite',category:'item',quantity:1}];
 const old=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,[entry.trait]:2}};return pc;};
 const w=sheetWeapons({inventory}).find(v=>v.name==='Dagger'),activation=weaponAttackActivationOptions({inventory},w)[0],rider=paidWeaponProficiency({inventory},w,'Melee');
 assert.equal(activation.name,'Corrector Sprite');assert.equal(rider.feature,'Follow-Up');
 const faces=branch==='miss'?[1,2,1]:branch==='decline'?[12,1,4,2]:[12,1,4,2,3];
 const {q}=await exercise(t,'attack',faces,{f,weapon:w,attackActivation:activation.ref,successProficiency:rider,advantage:true,expectedOverflow:null,declineForced:branch==='decline'});
 const hit=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q);
 assert.deepEqual(f.rules.rolls.readResultForRequest('c',q).advDice,[faces[2]]);
 assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',w,activation.ref,f.options),/limit reached/);
 if(branch==='miss'){assert.equal(hit,null);assert.equal(f.rules.rolls.readReviewNotice('c',q),null);}
 else{assert.equal(hit.damage.total,entry.damage_modifier+(branch==='activate'?5:2));assert.equal(settlement.effects.stressSpent??0,branch==='activate'?1:0);assert.equal(f.rules.rolls.readReviewChoice('c',q).choice.decision,branch);}
});

for(const branch of ['hit','miss'])test('SRD pp. 53,76 concurrent limited range and odds activations: '+branch,async t=>{
 const f=await nativeFeatureUseFixture(t,{initialRange:'Close'}),printed=inventoryExchangeCatalog('Longsword'),item={...printed,id:'blade',equipped:true};
 const inventory=planEquipmentAttachment([item,{id:'charm',name:'Airblade Charm',category:'item',quantity:1},{id:'sprite',name:'Corrector Sprite',category:'item',quantity:1}],'charm','blade').inventoryAfter;
 const old=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,[printed.trait]:2}};return pc;};
 const w=sheetWeapons({inventory})[0],activations=weaponAttackActivationOptions({inventory},w),refs=activations.map(v=>v.ref);
 assert.equal(activations.length,2);assert.equal(activations[0].range,'Close');assert.equal(activations[1].advantage,1);
 const src=await f.authoredSource('pc','I invoke both equipment effects.'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),request={...terms(f,src),npcId:'npc',expectedRangeHash:hash(range),weapon:w};
 assert.throws(()=>f.rules.previewPcAttack({...request,attackActivations:[refs[0],refs[0]]},f.options),/distinct/);
 assert.throws(()=>f.rules.previewPcAttack({...request,attackActivations:[refs[0],'made-up']},f.options),/source-qualified/);
 const faces=branch==='hit'?[12,1,4,3]:[1,2,1];
 const {q}=await exercise(t,'attack',faces,{f,weapon:w,attackActivations:refs,advantage:true,expectedOverflow:null});
 assert.equal(f.rules.readPcAttack('c',q)?.damage.total??null,branch==='hit'?3+printed.damage_modifier:null);
 assert.equal(f.rules.inspectWeaponActivation('c','pc',w,refs[0],f.options).used,1);
 assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',w,refs[1],f.options),/limit reached/);
 assert.deepEqual(f.rules.rolls.readResultForRequest('c',q).advDice,[faces[2]]);
});

test('SRD p.74 peer HP-mark retaliation preserves private owner resources and registers attacker final HP',async t=>{
 for(const [stressMarked,hpMarked,face] of [[0,0,4],[6,5,4],[0,0,1]])await t.test(stressMarked+' '+hpMarked+' '+face,async t=>{
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:8,traits:{Instinct:2},inventory:[{id:'retaliation-armor',name:'Circle-Forged Dreadplate',category:'armor',tier:4,equipped:true}],resources:{hp:{current:0,max:6},armor:{current:0,max:6},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:22,severe:46}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked,hpMarked,hope:3}),root=f.f;
  const original=root.repository.getCharacter,inventory=[{id:'peer-pistol',name:'Test Pistol',equipped:true,trait:'Instinct',range:'Close',damage_die:8,damage_modifier:3,damage_type:'physical',hands:1,weapon_slot:'primary'}];
  root.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1};return pc;};
  const {q}=await exercise(t,'attack',[1,12,4],{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null});
  const hit=f.rules.readPeerHit('c',q),before=f.rules.readPcLife('c','pc');assert.ok(hit.peerTarget.hpMarkStress);
  for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
  let draws=0;root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=sides=>{assert.equal(sides,4);draws++;return face;};f.restart();
  const notice=await root.root.fearDefense.presentPeer('c',q),message=root.sent.find(m=>m.id===notice.messageId),button=message.components[0].components.find(b=>b.custom_id.endsWith(':noarmor'));
  const event={id:'retaliation-defense',client:root.client,guildId:'c',channelId:'private-pc2',user:{id:'u2',bot:false},message,customId:button.custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async body=>root.replies.push(body),reply:async body=>root.replies.push(body)};
  root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);
  const damage=f.rules.readIncomingDamage('c',hit.id),after=f.rules.readPcLife('c','pc'),completion=f.rules.readPeerHitCompletion('c',q);
  assert.equal(draws,1);assert.equal(damage.outcome.hpMarks,1);assert.equal(damage.outcome.retaliationRoll.face,face);
  assert.equal(after.life.stress.current,stressMarked+Number(face===4&&stressMarked<6));
  assert.equal(after.defenses.hp.current,hpMarked+Number(face===4&&stressMarked===6));assert.deepEqual(after.hope,before.hope);
  assert.equal(completion.deathPending,stressMarked===6&&face===4);
  if(completion.deathPending){const eligible=f.rules.readIncomingDeath('c',completion.attackerDeathRef);assert.equal(eligible.actorId,'pc');assert.equal(eligible.ownerUserId,'u');assert.equal(eligible.status,'awaiting_owner');}
  assert.doesNotMatch(root.replies.find(r=>r.content?.includes('Armor retaliation d4')).content,/Attacker Stress marked|Attacker HP from/);
  f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.equal(draws,1);assert.deepEqual(f.rules.readPcLife('c','pc'),after);assert.deepEqual(f.rules.readPeerHitCompletion('c',q),completion);
  const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),gmInput={campaignId:'c',requestRef:q,rollRef:intrinsic.request.rollRef,expectedActionRevision:intrinsic.actionAfter.revision,expectedLifeRevision:after.life.revision};
  if(completion.deathPending){
   assert.throws(()=>f.rules.previewGmStressConsequence(gm,gmInput,f.options),/Pending peer damage or death move/);
   const ref=completion.attackerDeathRef,eligible=f.rules.readIncomingDeath('c',ref),reviewSource=await f.authoredSource('pc','I review my death move.'),choiceSource=await f.authoredSource('pc','I choose Risk It All.');
   const common={campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:eligible.controlRevision,requestRef:eligible.id,eligibilityHash:hash(eligible),resourceRevision:after.defenses.revision,actorSnapshotHash:hash(f.options.readActorSnapshot('c','pc'))};
   const reviewed={...common,id:'retaliation-death-review',kind:'incoming_death_review',sequence:1,sourceRef:reviewSource.id,sourceRevision:reviewSource.revision};
   const chosen={...common,id:'retaliation-death-choice',kind:'incoming_death_choice',sequence:2,reviewRef:reviewed.id,move:'risk_it_all',sourceRef:choiceSource.id,sourceRevision:choiceSource.revision};
   f.rules.recordIncomingDeathReview('c',ref,{...f.options,readEvidence:()=>reviewed});f.rules.recordIncomingDeathChoice('c',ref,{...f.options,readEvidence:()=>chosen});
   const death=f.rules.resolveIncomingDeath('c',ref,{...f.options,rng:()=>6});assert.equal(death.status,'resolved');assert.equal(death.after.life.deathState.status,'recovered');assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);gmInput.expectedLifeRevision=death.after.life.revision;
  }
  assert.equal(f.rules.previewGmStressConsequence(gm,gmInput,f.options).kind,'mark_stress');
  const gmReceipt=f.rules.commitGmStressConsequence(gm,gmInput,f.options);assert.equal(gmReceipt.effectsCommitted,true);if(completion.deathPending)assert.ok(gmReceipt.deathRecoveryHash);assert.equal(f.rules.read('c',q).status,'resolved');
 });
});

for(const branch of ['hit','miss'])test('SRD pp. 53,60,76: paid trait and limited odds compose on NPC '+branch,async t=>{
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',stressMarked:2,level:8}),printed=inventoryExchangeCatalog('Wand of Enthrallment');
 const inventory=[{...printed,id:'wand',equipped:true},{id:'sprite',name:'Corrector Sprite',category:'item',quantity:1}];
 const old=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Presence:2}};return pc;};
 const sheet=f.options.readActorSnapshot('c','pc').data,w=sheetWeapons(sheet).find(v=>v.name===printed.name),activation=weaponAttackActivationOptions(sheet,w)[0],boost=paidWeaponTraitOptions(sheet,'Presence')[0];
 assert.equal(boost.feature,'Persuasive');assert.equal(activation.name,'Corrector Sprite');
 const faces=branch==='hit'?[12,1,4,3]:[1,2,1];
 const src=await f.authoredSource('pc','I pay Stress for Persuasive and activate Corrector Sprite.'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),request={...terms(f,src),npcId:'npc',expectedRangeHash:hash(range),weapon:w,attackActivation:activation.ref,paidTraitBonus:boost};
 const before=f.rules.readPcLife('c','pc'),preview=f.rules.previewPcAttack(request,f.options);
 assert.equal(preview.paidTraitBonus.feature,'Persuasive');assert.equal(preview.equipmentActivation.ref,activation.ref);
 assert.throws(()=>f.rules.previewPcAttack({...request,paidTraitBonus:{...boost,amount:9}},f.options),/Exact equipped paid trait/);
 assert.throws(()=>f.rules.previewPcAttack({...request,attackActivation:'forged'},f.options),/Exact carried or equipped/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 const {q}=await exercise(t,'attack',faces,{f,weapon:w,attackActivation:activation.ref,paidTraitBonus:boost,advantage:true,expectedOverflow:null});
 const cost=f.rules.readPcAttackCost('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),roll=f.rules.rolls.readResultForRequest('c',q);
 assert.equal(cost.feature,'Persuasive');assert.equal(cost.stressBefore.current,2);assert.equal(cost.stressAfter.current,3);assert.equal(intrinsic.weaponCostRef,cost.id);
 assert.deepEqual(roll.advDice,[faces[2]]);assert.equal(f.rules.rolls.readRequest('c',q).modifier,4);
 assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',w,activation.ref,f.options),/limit reached/);
 assert.equal(f.rules.readPcAttack('c',q)?.damage.total??null,branch==='hit'?3+printed.damage_modifier:null);
 f.restart();assert.deepEqual(f.rules.readPcAttackCost('c',q),cost);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
});

test('SRD pp.73-74 peer damage Armor marks impose mandatory Stress but suppress Hope gains',async t=>{
 for(const [name,level,major,severe,stress] of [['Runes of Fortification',5,22,48,1],['Godbound Laminar',8,21,44,0]])await t.test(name,async t=>{
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level,inventory:[{id:'mark-armor',name,category:'armor',tier:level===5?3:4,equipped:true}],resources:{hp:{current:0,max:6},armor:{current:0,max:6},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major,severe}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,hope:3}),root=f.f;
  const original=root.repository.getCharacter,inventory=[{id:'peer-pistol',name:'Test Pistol',equipped:true,trait:'Instinct',range:'Close',damage_die:8,damage_modifier:3,damage_type:'physical',hands:1,weapon_slot:'primary'}];
  root.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1};return pc;};
  const {q}=await exercise(t,'attack',[12,1,4],{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null});
  const hit=f.rules.readPeerHit('c',q),before=f.rules.readPcLife('c','pc2');
  for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
  root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('Armor mark riders need no dice');};f.restart();
  const notice=await root.root.fearDefense.presentPeer('c',q),message=root.sent.find(m=>m.id===notice.messageId),button=message.components[0].components.find(b=>b.custom_id.endsWith(':armor'));
  const e={id:'mark-rider-defense',client:root.client,guildId:'c',channelId:'private-pc2',user:{id:'u2',bot:false},message,customId:button.custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async body=>root.replies.push(body),reply:async body=>root.replies.push(body)};
  root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);
  const after=f.rules.readPcLife('c','pc2'),receipt=f.rules.readIncomingDamage('c',hit.id);
  assert.equal(after.defenses.armorSlots.current,1);assert.equal(after.defenses.hp.current,0);
  assert.equal(after.life.stress.current,stress);assert.deepEqual(after.hope,before.hope);assert.equal(receipt.outcome.hopeGain??0,0);
  f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(f.rules.readPcLife('c','pc2'),after);
 });
});

test('SRD pp.50,53,65,74 compound final HP and peer retaliation retain one death cause',async t=>{
 for(const face of [1,4])await t.test('retaliation '+face,async t=>{
  const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:8,inventory:[{id:'retaliation-armor',name:'Circle-Forged Dreadplate',category:'armor',tier:4,equipped:true}],resources:{hp:{current:0,max:6},armor:{current:0,max:6},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:22,severe:46}}};
  const f=await nativeFeatureUseFixture(t,{pcOnly:true,extraPc,stressMarked:6,hpMarked:5,level:8}),root=f.f;
  const original=root.repository.getCharacter,inventory=[{id:'bloodstaff',name:'Bloodstaff',equipped:true,trait:'Instinct',range:'Far',damage_die:20,damage_modifier:7,damage_type:'magic',tier:4,hands:2,weapon_slot:'primary'}];
  root.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Instinct:2}};return pc;};
  const {q}=await exercise(t,'attack',[1,12,4],{f,weapon:sheetWeapons({inventory})[0],targetId:'pc2',peerTargetRef:f.contact.targetRef,expectedOverflow:null});
  const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),hit=f.rules.readPeerHit('c',q),ref=intrinsic.deathRequestRef.slice('incoming-death:'.length),eligible=f.rules.readIncomingDeath('c',ref),before=f.rules.readPcLife('c','pc');
  assert.equal(before.defenses.hp.current,6);assert.equal(before.life.stress.current,6);assert.equal(f.rules.peerDeathReady('c',ref),false);
  const ingress=createDeathDecisionIngress({actionStore:f.rules,sourceAuthority:f.options.sourceAuthority,readActorSnapshot:f.options.readActorSnapshot,readDecision:()=>null});
  assert.throws(()=>ingress.readTerms('c',eligible.id,'death_review'),/Pending peer damage/);
  assert.throws(()=>f.rules.recordIncomingDeathReview('c',ref,{...f.options,readEvidence:()=>{throw Error('must not read choice');}}),/Pending peer damage/);
  for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
  let draws=0;root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=sides=>{assert.equal(sides,4);draws++;return face;};f.restart();
  const notice=await root.root.fearDefense.presentPeer('c',q),message=root.sent.find(m=>m.id===notice.messageId),button=message.components[0].components.find(b=>b.custom_id.endsWith(':noarmor'));
  const event={id:'compound-retaliation',client:root.client,guildId:'c',channelId:'private-pc2',user:{id:'u2',bot:false},message,customId:button.custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async body=>root.replies.push(body),reply:async body=>root.replies.push(body)};
  root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);
  const receipt=f.rules.readIncomingDamage('c',hit.id),completion=f.rules.readPeerHitCompletion('c',q);
  assert.equal(draws,1);assert.equal(receipt.outcome.hpMarks,1);assert.equal(receipt.outcome.retaliationRoll.face,face);assert.equal(receipt.outcome.retaliationRoll.existingDeathRef,ref);assert.equal(receipt.outcome.retaliationRoll.hpMarked,0);
  assert.equal(completion.attackerDeathRef,ref);assert.equal(completion.deathPending,true);assert.equal(f.rules.readIncomingDeath('c',hit.id+':retaliation'),null);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.readIncomingDeath('c',ref),eligible);
  assert.equal(f.rules.peerDeathReady('c',ref),true);assert.equal(createDeathDecisionIngress({actionStore:f.rules,sourceAuthority:f.options.sourceAuthority,readActorSnapshot:f.options.readActorSnapshot,readDecision:()=>null}).readTerms('c',eligible.id,'death_review').actorId,'pc');
  f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.equal(draws,1);assert.deepEqual(f.rules.readPeerHitCompletion('c',q),completion);
  const reviewSource=await f.authoredSource('pc','I review my death move.'),choiceSource=await f.authoredSource('pc','I choose Risk It All.');
  const common={campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:eligible.controlRevision,requestRef:eligible.id,eligibilityHash:hash(eligible),resourceRevision:before.defenses.revision,actorSnapshotHash:hash(f.options.readActorSnapshot('c','pc'))};
  const reviewed={...common,id:'compound-death-review',kind:'incoming_death_review',sequence:1,sourceRef:reviewSource.id,sourceRevision:reviewSource.revision};
  const chosen={...common,id:'compound-death-choice',kind:'incoming_death_choice',sequence:2,reviewRef:reviewed.id,move:'risk_it_all',sourceRef:choiceSource.id,sourceRevision:choiceSource.revision};
  f.rules.recordIncomingDeathReview('c',ref,{...f.options,readEvidence:()=>reviewed});f.rules.recordIncomingDeathChoice('c',ref,{...f.options,readEvidence:()=>chosen});
  const death=f.rules.resolveIncomingDeath('c',ref,{...f.options,rng:()=>6});assert.equal(death.after.life.deathState.status,'recovered');assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);
  const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),input={campaignId:'c',requestRef:q,rollRef:intrinsic.request.rollRef,expectedActionRevision:intrinsic.actionAfter.revision,expectedLifeRevision:death.after.life.revision};
  const consequence=f.rules.commitGmStressConsequence(gm,input,f.options);assert.equal(consequence.deathRecoveryHash,hash(death));assert.equal(f.rules.read('c',q).status,'resolved');
 });
});

for(const branch of ['activate','decline','miss'])test('SRD pp. 53,65,76: combined reach/odds and Greedy: '+branch,async t=>{
 const f=await nativeFeatureUseFixture(t,{initialRange:'Close',stressMarked:2,level:8}),printed=inventoryExchangeCatalog('Midas Scythe');
 const inventory=planEquipmentAttachment([{...printed,id:'blade',equipped:true},{id:'charm',name:'Airblade Charm',category:'item',quantity:1},{id:'sprite',name:'Corrector Sprite',category:'item',quantity:1}],'charm','blade').inventoryAfter;
 const gold={handfuls:2,bags:0,chests:0},old=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,[printed.trait]:2},resources:{...pc.data.resources,gold}};return pc;};
 const w=sheetWeapons({inventory})[0],sources=weaponAttackActivationOptions({inventory},w),refs=sources.map(v=>v.ref),rider=paidWeaponProficiency({inventory},w,'Close');
 assert.equal(rider.feature,'Greedy');assert.equal(sources.length,2);
 const faces=branch==='miss'?[1,2,1]:branch==='decline'?[12,1,4,2]:[12,1,4,2,3];
 const {q}=await exercise(t,'attack',faces,{f,weapon:w,attackActivations:refs,successProficiency:rider,advantage:true,expectedOverflow:null,declineForced:branch==='decline'});
 const hit=f.rules.readPcAttack('c',q);
 assert.equal(hit?.damage.total??null,branch==='miss'?null:printed.damage_modifier+(branch==='activate'?5:2));
 assert.equal(f.rules.inspectWeaponActivation('c','pc',w,refs[0],f.options).used,1);
 assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',w,refs[1],f.options),/limit reached/);
 assert.deepEqual(f.rules.projectGoldBalance('c','pc','u',gold),{...gold,handfuls:branch==='activate'?1:2});
 assert.equal(f.rules.rolls.readReviewChoice('c',q)?.choice.decision??null,branch==='miss'?null:branch);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
});

test('SRD pp. 64,67,76: extended reach does not alter actual secondary feature range',async t=>{
 for(const [band,secondary] of [['Very Close','Razor Wire'],['Close','Razor Wire'],['Very Close','Hatchet']])await t.test(band+' '+secondary,async t=>{
  const f=await nativeFeatureUseFixture(t,{initialRange:band,level:8}),primary=inventoryExchangeCatalog('Dagger'),second=inventoryExchangeCatalog(secondary);
  const inventory=planEquipmentAttachment([{...primary,id:'blade',equipped:true},{...second,id:'secondary',equipped:true},{id:'charm',name:'Airblade Charm',category:'item',quantity:1}],'charm','blade').inventoryAfter,old=f.f.repository.getCharacter;
  f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,[primary.trait]:2}};return pc;};
  const sheet={inventory},weapon=sheetWeapons(sheet).find(v=>v.name==='Dagger'),activation=weaponAttackActivationOptions(sheet,weapon)[0],source=await f.authoredSource('pc','I attack the figure with the reach charm.'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
  const base={...terms(f,source),npcId:'npc',expectedRangeHash:hash(range),weapon,attackActivation:activation.ref};
  assert.equal(f.rules.previewPcAttack(base,f.options).equipmentActivation.range,'Close');
  const state=f.rules.readPcLife('c','pc');
  if(secondary==='Razor Wire'){
   const valid=paidWeaponCondition(sheet,weapon,'Very Close');assert.ok(valid);
   if(band==='Very Close'){const preview=f.rules.previewPcAttack({...base,successCondition:valid},f.options);assert.equal(preview.successHopeCost.amount,1);}
   else assert.throws(()=>f.rules.previewPcAttack({...base,successCondition:valid},f.options),/printed condition option/);
  }else{
   const valid=paidWeaponProficiency(sheet,weapon,'Melee');assert.ok(valid);assert.equal(paidWeaponProficiency(sheet,weapon,band),null);
   assert.throws(()=>f.rules.previewPcAttack({...base,successProficiency:valid},f.options),/printed paid Proficiency option/);
  }
  assert.deepEqual(f.rules.readPcLife('c','pc'),state);assert.equal(f.rules.inspectWeaponActivation('c','pc',weapon,activation.ref,f.options).used,0);
 });
});

for(const branch of ['activate','decline','miss','capacity'])test('SRD pp. 53,60,64: paid trait plus optional damage '+branch,async t=>{
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',stressMarked:branch==='capacity'?5:2,level:8}),printed=inventoryExchangeCatalog('Wand of Enthrallment'),hatchet=inventoryExchangeCatalog('Hatchet');
 const inventory=[{...printed,id:'wand',equipped:true},{...hatchet,id:'hatchet',equipped:true}],old=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Presence:2}};return pc;};
 const w=sheetWeapons({inventory}).find(v=>v.name===printed.name),boost=paidWeaponTraitOptions({inventory},'Presence')[0],rider=paidWeaponProficiency({inventory},w,'Melee');
 const faces=branch==='miss'?[1,2]:branch==='activate'?[12,1,2,3]:[12,1,2];
 const {q}=await exercise(t,'attack',faces,{f,weapon:w,paidTraitBonus:boost,successProficiency:rider,expectedOverflow:null,declineForced:['decline','capacity'].includes(branch)});
 const cost=f.rules.readPcAttackCost('c',q),settlement=f.rules.readActionRollSettlement('c',q),hit=f.rules.readPcAttack('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
 assert.equal(cost.feature,'Persuasive');assert.equal(cost.stressAfter.current,branch==='capacity'?6:3);assert.equal(intrinsic.weaponCostRef,cost.id);
 assert.equal(settlement.effects.stressSpent??0,branch==='activate'?1:0);
 assert.equal(settlement.after.life.stress.current,branch==='capacity'?6:branch==='activate'?4:3);
 assert.equal(hit?.damage.total??null,branch==='miss'?null:printed.damage_modifier+(branch==='activate'?5:2));
 assert.equal(f.rules.rolls.readReviewChoice('c',q)?.choice.decision??null,branch==='miss'?null:branch==='activate'?'activate':'decline');
 f.restart();assert.deepEqual(f.rules.readPcAttackCost('c',q),cost);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
});
