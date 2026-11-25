import test from 'node:test';
import assert from 'node:assert/strict';
import {createFearOpportunityReader} from '../../src/v2/rules/fear-opportunity-reader.js';
import {createPreRollFearCoordinator} from '../../src/v2/rules/pre-roll-fear-coordinator.js';
import {createStandardAttackCandidateReader} from '../../src/v2/rules/standard-attack-candidate.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

test('shared compiler supplies real stat block and range to the native Fear coordinator', async t => {
  const f = await nativeFeatureUseFixture(t);
  const prepared = f.prepare({atomic:true});
  const q = prepared.request.id;
  const check = () => assert.equal(f.options.sourceAuthority.revalidate(f.source), true);
  const gmAuthority = f.options.gmSourceAuthority;
  const gm = gmAuthority.authenticate(gmAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
  const decisionOptions = () => ({...f.options,check});
  const refs = {campaignId:'c',requestRef:q,npcId:'npc'};
  assert.throws(()=>f.rules.recordGmAttackDecision(gm,refs,decisionOptions()),/Delivered pending owner action/);
  await f.publish(prepared.request);
  assert.throws(()=>f.rules.recordGmAttackDecision(f.source,refs,decisionOptions()),/GM-private/);
  assert.throws(()=>f.rules.recordGmAttackDecision(gm,{...refs,targetActorId:'pc'},decisionOptions()),/references/);
  let checks=0;
  assert.throws(()=>f.rules.recordGmAttackDecision(gm,refs,{...decisionOptions(),check(){if(++checks===2)throw new Error('Decision revoked before commit');}}),/Decision revoked/);
  assert.throws(()=>f.rules.inspectGmAttackDecision('c',q,decisionOptions()),/Saved native/);
  const decision=f.rules.recordGmAttackDecision(gm,refs,decisionOptions());
  f.restart();
  assert.deepEqual(f.rules.recordGmAttackDecision(gm,refs,decisionOptions()),decision);
  const {rolls, fear} = f.rules;
  const {sourceAuthority, readActor} = f.options;
  const opportunityReader = createFearOpportunityReader({sourceAuthority,rollStore:rolls,readActor,
    inspectGmDecision:(campaign,request)=>f.rules.inspectGmAttackDecision(campaign,request,decisionOptions())});
  const coordinator = createPreRollFearCoordinator({rollStore:rolls,fearStore:fear,opportunityReader,sourceAuthority});
  const reserved = coordinator.reserve('c',q,{check});
  const attempt = coordinator.claimAnnouncement('c',q,{check});
  coordinator.acknowledgeAnnouncement('c',q,{check,readNotice:()=>({attemptId:attempt.attemptId,status:'delivered',kind:'pre_roll_fear',requestRef:q,bindingHash:reserved.bindingHash,baseCost:1,printedFearCost:0,npcId:'npc',actorId:'pc',recipientIds:['u'],messageId:q+':fear-notice'})});

  let accessible = false,deathState=null;
  const readCandidate = createStandardAttackCandidateReader({opportunityReader,encounter:f.rules,encounterOptions:f.options,readActorSnapshot(...args){
    const actor = f.options.readActorSnapshot(...args);
    return {...actor,data:{...actor.data,evasion:12,thresholds:{major:5,severe:10},death_state:deathState}};
  },readAttackContext(){
    return {complete:true,targetAccessible:accessible,evidenceHash:'c'.repeat(64),bonus:0,advantage:false,disadvantage:false,defenses:{sourceRef:'base',resistance:'none',armorReduction:1,armorAllowed:true}};
  }});
  assert.throws(()=>coordinator.prepareIncoming('c',q,{check,readCandidate}),/attack access/);
  assert.equal(fear.read('c',q).incoming,undefined);
  accessible = true;
  // The compiler must distinguish historical recovery from pending death.
  deathState={request:'previous-death',status:'recovered'};
  assert.equal(readCandidate('c',q).actorId,'pc');
  for(const status of ['unconscious','blaze_pending','dead','allocate_recovery']){
    deathState={request:'previous-death',status};assert.throws(()=>readCandidate('c',q),/attackable PC/);
  }
  deathState=null;
  const offer = coordinator.prepareIncoming('c',q,{check,readCandidate});
  assert.equal(offer.terms.attackBonus,2);
  assert.equal(offer.terms.damageExpression,'1d6+2');
  assert.equal(offer.terms.damageType,'physical');
  assert.equal(offer.terms.statblockRevision,f.catalog.findAdversary('adversary:pale-court-thrall').sourceHash);
  const review = {id:q+':review',kind:'incoming_defense_review',campaignId:'c',sceneId:'s',attackRef:offer.terms.id,termsHash:offer.termsHash,ownerUserId:'u',actorId:'pc',controlRevision:'1',sourceRef:f.source.id,sourceRevision:f.source.revision,sequence:1};
  const choice = {...review,id:q+':choice',kind:'incoming_defense_choice',sequence:2,reviewRef:review.id,decision:'confirm_base_defenses'};
  coordinator.reviewIncoming('c',q,{check,readCandidate,readEvidence:()=>review});
  coordinator.recordIncomingDefense('c',q,{check,readCandidate,readEvidence:()=>choice});
  let draws = 0;
  const options = {check,readCandidate,readReview:()=>review,readChoice:()=>choice,rng:sides=>{draws++;return sides===20?12:4;}};
  accessible = false;
  assert.throws(()=>coordinator.rollIncoming('c',q,options),/attack access/);
  assert.equal(draws,0);
  assert.equal(fear.read('c',q).incoming.drawAttempt,undefined);
  accessible = true;
  const result = coordinator.rollIncoming('c',q,options);
  assert.equal(result.roll.total,14);
  assert.equal(result.damage.total,6);
  assert.equal(result.fear.amount,1);
  assert.equal(draws,2);
  assert.deepEqual(coordinator.rollIncoming('c',q,options),result);
  assert.equal(draws,2);
  assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);
});
