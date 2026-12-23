import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {nativeConditionFixture} from './helpers/native-condition-fixture.mjs';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
import {createNativeAttackContext} from '../../src/v2/rules/native-attack-context.js';
import {createNativeFearInterruption} from '../../src/v2/rules/native-fear-interruption.js';

const profileRef='adversary:pale-court-thrall';
function setup(f){
 const original=f.f.repository.getCharacter;
 let special=false;
 f.f.repository.getCharacter=id=>{
  const pc=original(id);
  pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10},...(special?{inventory:[{name:'Special ward',equipped:true,resistance_types:['physical']}]}:{})};
  return pc;
 };
 const options=()=>f.options,gm=()=>f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:f.f.root.sceneStore.sceneNpcRefs('c','s')}));
 const record=(npcId,availability='available',expectedRevision=0)=>{
  const source=gm();
  return f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:npcId+':'+expectedRevision,sourceRef:source.id,sourceRevision:source.revision,npcId,actorId:'pc',availability,expectedRevision},options());
 };
 const input=(requestRef='preview')=>({campaignId:'c',sceneId:'s',requestRef,attacker:f.rules.inspectEncounterNpc('c','s','npc',options()),target:options().readActorSnapshot('c','pc'),range:f.rules.inspectEncounterRange('c','s','npc','pc',options()),damageType:'physical'});
 const read=()=>createNativeAttackContext({actionStore:f.rules,authorities:options(),repository:f.conditions});
 return {record,input,read,gm,setSpecial(value){special=value;}};
}
test('directional native attack access is independent of PC sight, and revocation prevents a Fear hold',async t=>{
 const f=await nativeFeatureUseFixture(t),x=setup(f);
 assert.equal(f.rules.describeTargets(f.source,f.options).targets.length,1);
 assert.throws(()=>x.read()(x.input()),/directional native attack access/);
 const access=x.record('npc');assert.equal(access.availability,'available');
 assert.deepEqual(x.record('npc'),access);
 assert.equal(x.read()(x.input()).bonus,0);
 const {request}=f.prepare({atomic:true});await f.publish(request);
 const q=request.id;f.rules.recordGmAttackDecision(x.gm(),{campaignId:'c',requestRef:q,npcId:'npc'},f.options);
 const controller=()=>createNativeFearInterruption({actionStore:f.rules,authorities:f.options,readAttackContext:x.read(),termReader:f.termReader,readAdjudication:f.adjudications.read});
 x.record('npc','unavailable',1);
 assert.throws(()=>controller().reserve('c',q,{check(){}}),/access unavailable/);
 assert.equal(f.rules.rolls.readFearHold('c',q),null);assert.equal(f.rules.fear.readPool('c').amount,5);
 x.record('npc','available',2);
 f.restart();f.rules.inspectFeatureUseBinding('c',q,f.options);
 const reserved=controller().reserve('c',q,{check(){}});
 assert.equal(reserved.terms.npcId,'npc');assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');
 assert.equal(f.rules.fear.readPool('c').reserved,1);
});
test('source-pinned capped passive counts only living same-profile nearby accessible NPCs; special defenses do not fall back to base',async t=>{
 const ids=['ally-a','ally-b','ally-c'];
 const f=await nativeFeatureUseFixture(t,{additionalNpcs:ids.map(actorId=>({actorId,profileRef})),pairwiseRanges:ids.map(actorId=>({first:actorId,second:'pc',band:'Very Close'}))}),x=setup(f);
 x.record('npc');x.record('ally-a');x.record('ally-b','unavailable');
 assert.throws(()=>x.read()(x.input()),/directional native attack access/);
 x.record('ally-c');assert.equal(x.read()(x.input()).bonus,2);
 x.record('ally-b','available',1);assert.equal(x.read()(x.input()).bonus,2);
 x.record('ally-a','unavailable',1);x.record('ally-c','unavailable',1);
 const context=x.read()(x.input());assert.equal(context.bonus,1);assert.equal(context.advantage,false);assert.deepEqual(context.defenses,{sourceRef:'base',resistance:'none',armorReduction:1,armorAllowed:true});
 x.setSpecial(true);assert.throws(()=>x.read()(x.input()),/special defenses/);
 assert.equal(f.rules.fear.readPool('c').amount,5);
});

test('authoritative full Stress supplies attack advantage; clearing Stress removes only that source',async t=>{
 const f=await nativeFeatureUseFixture(t,{stressMarked:6}),x=setup(f);
 x.record('npc');
 assert.equal(x.read()(x.input()).advantage,true);
 // A current canonical resource snapshot, not a sheet condition label, is
 // the input used by the attack context. Pure threshold tested separately.
 assert.equal(x.input().target.data.resources.stress.current,6);
});

test('ally-dependent condition expiry is preflighted before a native GM decision reserves Fear',async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const {f}=await nativeConditionFixture(t,{fixtureOptions:{extraPc,pairwiseRanges:[{first:'pc2',second:'npc',band:'Close'}]}}),x=setup(f);
 const peer=await f.observeExtraPc();
 const gm=x.gm();
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'peer-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc2',availability:'available',expectedRevision:0},f.options);
 const prepared=createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,...f.options}).prepare(peer.source,'pc2',{...f.locator,target_ref:peer.contact.targetRef});
 const q=prepared.requestRef;await f.publish(f.rules.rolls.readRequest('c',q),peer.source);
 const coordinator=createNativeFearInterruption({actionStore:f.rules,authorities:f.options,readAttackContext:x.read(),termReader:f.termReader,readAdjudication:f.adjudications.read});
 const before=f.rules.fear.readPool('c');
 assert.throws(()=>coordinator.previewAttack(gm,'c',q,'npc'),/ally context/);
 assert.deepEqual(f.rules.fear.readPool('c'),before);assert.equal(f.rules.fear.read('c',q),null);assert.equal(f.rules.rolls.readFearHold('c',q),null);
 assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);
});
test('actual standard attack compiler commits a successful curse-expiring attack without invalidating its own preflight',async t=>{
 const {f}=await nativeConditionFixture(t,{fixtureOptions:{additionalNpcs:[{actorId:'npc2',profileRef}],pairwiseRanges:[{first:'pc',second:'npc2',band:'Close'}]}}),x=setup(f);
 const contact=f.observeTarget('npc2'),source=await f.authoredSource('pc','I cast Jinx on the other figure.');
 const prepared=createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,...f.options}).prepare(source,'pc',{...f.locator,target_ref:contact.targetRef});
 const q=prepared.requestRef;await f.publish(f.rules.rolls.readRequest('c',q),source);x.record('npc');
 const gm=x.gm(),coordinator=createNativeFearInterruption({actionStore:f.rules,authorities:f.options,readAttackContext:x.read(),termReader:f.termReader,readAdjudication:f.adjudications.read});
 const before=f.rules.readNativeNpcConditionWindow('c','npc');assert.equal(before.conditions[0].status,'active');
 coordinator.previewAttack(gm,'c',q,'npc');f.rules.recordGmAttackDecision(gm,{campaignId:'c',requestRef:q,npcId:'npc'},f.options);
 const check=()=>assert.ok(f.options.sourceAuthority.revalidate(source));
 const reservation=coordinator.reserve('c',q,{check}),attempt=coordinator.claimAnnouncement('c',q,{check});
 coordinator.acknowledgeAnnouncement('c',q,{check,readNotice:()=>({attemptId:attempt.attemptId,status:'delivered',kind:'pre_roll_fear',requestRef:q,bindingHash:reservation.bindingHash,baseCost:1,printedFearCost:0,npcId:'npc',actorId:'pc',recipientIds:['u'],messageId:'curse-fear-notice'})});
 const offer=coordinator.prepareIncoming('c',q,{check}),review={id:'curse-review',kind:'incoming_defense_review',campaignId:'c',sceneId:'s',attackRef:offer.terms.id,termsHash:offer.termsHash,ownerUserId:'u',actorId:'pc',controlRevision:'1',sourceRef:source.id,sourceRevision:source.revision,sequence:1},choice={...review,id:'curse-confirm',kind:'incoming_defense_choice',sequence:2,reviewRef:review.id,decision:'confirm_base_defenses'};
 coordinator.reviewIncoming('c',q,{check,readEvidence:()=>review});coordinator.recordIncomingDefense('c',q,{check,readEvidence:()=>choice});
 let draws=0;const options={check,readReview:()=>review,readChoice:()=>choice,rng:sides=>{draws++;return sides===20?20:4;}};
 const result=coordinator.rollIncoming('c',q,options);
 assert.equal(result.roll.success,true);assert.equal(draws,2);assert.equal(f.rules.fear.readPool('c').amount,4);
 const after=f.rules.readNativeNpcConditionWindow('c','npc');assert.equal(after.conditions[0].status,'cleared');assert.equal(after.conditions[0].id,before.conditions[0].id);
 assert.deepEqual(coordinator.rollIncoming('c',q,options),result);assert.equal(draws,2);assert.equal(f.rules.fear.readPool('c').amount,4);
});

test('SRD Resilient and Veiled City Last-Light share exact equipped defense source qualification',async t=>{
 for(const {name,level,tier,score,major,severe} of [
  {name:'Harrowbone Armor',level:2,tier:2,score:4,major:9,severe:21},
  {name:'Lantern Response Armor',level:5,tier:3,score:5,major:13,severe:32}
 ]){
  const f=await nativeFeatureUseFixture(t,{armorMax:score,armorMarked:score-1,level}),x=setup(f),base=f.f.repository.getCharacter;
  f.f.repository.getCharacter=id=>{const pc=base(id);pc.data={...pc.data,thresholds:{major:major+level,severe:severe+level},inventory:[{name,id:'last-slot',category:'armor',tier,equipped:true}]};return pc;};
  x.record('npc');const proof=x.read()(x.input());assert.match(proof.defenses.sourceRef,/^armor:last-slot:[a-f0-9]{64}$/);assert.equal(proof.defenses.armorReduction,1);assert.equal(proof.defenses.armorAllowed,true);
  const old=f.f.repository.getCharacter;f.f.repository.getCharacter=id=>{const pc=old(id);pc.data={...pc.data,thresholds:{major:major+level+1,severe:severe+level}};return pc;};assert.throws(()=>x.read()(x.input()),/Armor baseline/);
 }
});
