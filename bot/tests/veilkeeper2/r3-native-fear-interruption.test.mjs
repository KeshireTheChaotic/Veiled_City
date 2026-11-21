import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createNativeFearInterruption} from '../../src/v2/rules/native-fear-interruption.js';
import {createIncomingDamageAuthority} from '../../src/v2/rules/incoming-damage-authority.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

test('native interruption binds the saved GM decision and checks access before it holds the owner roll', async t => {
  const f = await nativeFeatureUseFixture(t);
  const {request} = f.prepare({atomic:true});
  await f.publish(request);
  const q = request.id;
  const {gmSourceAuthority, sourceAuthority} = f.options;
  const gm = gmSourceAuthority.authenticate(gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
  const check = () => assert.equal(sourceAuthority.revalidate(f.source),true);
  const authorities = {...f.options,check,readActorSnapshot(...args) {
    const actor=f.options.readActorSnapshot(...args);
    return {...actor,data:{...actor.data,evasion:12,thresholds:{major:5,severe:10}}};
  }};
  f.rules.recordGmAttackDecision(gm,{campaignId:'c',requestRef:q,npcId:'npc'},authorities);
  let accessible=false;
  const controller=createNativeFearInterruption({actionStore:f.rules,authorities,readAttackContext(){
    return {complete:true,targetAccessible:accessible,evidenceHash:'c'.repeat(64),bonus:0,advantage:false,disadvantage:false,defenses:{sourceRef:'base',resistance:'none',armorReduction:1,armorAllowed:true}};
  }});
  const substitute=()=>{throw new Error('The caller supplied an attack compiler');};
  assert.throws(()=>controller.reserve('c',q,{check,readCandidate:substitute}),/attack access/);
  assert.equal(f.rules.rolls.readFearHold('c',q),null);
  assert.equal(f.rules.fear.read('c',q),null);
  accessible=true;
  const reserved=controller.reserve('c',q,{check,readCandidate:substitute});
  assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');
  accessible=false;
  assert.throws(()=>controller.claimAnnouncement('c',q,{check}),/attack access/);
  accessible=true;
  const attempt=controller.claimAnnouncement('c',q,{check});
  controller.acknowledgeAnnouncement('c',q,{check,readNotice:()=>({attemptId:attempt.attemptId,status:'delivered',kind:'pre_roll_fear',requestRef:q,bindingHash:reserved.bindingHash,baseCost:1,printedFearCost:0,npcId:'npc',actorId:'pc',recipientIds:['u'],messageId:'native-fear-notice'})});
  accessible=false;
  assert.throws(()=>controller.prepareIncoming('c',q,{check,readCandidate:substitute}),/attack access/);
  assert.equal(f.rules.fear.read('c',q).incoming,undefined);
  accessible=true;
  const offer=controller.prepareIncoming('c',q,{check,readCandidate:substitute});
  assert.equal(offer.terms.attackBonus,2);
  assert.equal(offer.terms.damageExpression,'1d6+2');
  assert.equal(offer.status,'awaiting_defense');
  assert.equal(f.rules.fear.initialize('c',5,{check}),5);

  const review={id:'native-review',kind:'incoming_defense_review',campaignId:'c',sceneId:'s',attackRef:offer.terms.id,termsHash:offer.termsHash,ownerUserId:'u',actorId:'pc',controlRevision:'1',sourceRef:f.source.id,sourceRevision:f.source.revision,sequence:1};
  const choice={...review,id:'native-choice',kind:'incoming_defense_choice',sequence:2,reviewRef:review.id,decision:'confirm_base_defenses'};
  controller.reviewIncoming('c',q,{check,readEvidence:()=>review,readCandidate:substitute});
  controller.recordIncomingDefense('c',q,{check,readEvidence:()=>choice,readCandidate:substitute});
  let draws=0;
  const rollOptions={check,readReview:()=>review,readChoice:()=>choice,readCandidate:substitute,rng:sides=>{draws++;return sides===20?12:4;}};
  const hit=controller.rollIncoming('c',q,rollOptions);
  assert.equal(hit.damage.total,6);
  assert.equal(draws,2);
  assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);
  const damageAuthority=createIncomingDamageAuthority({fearStore:f.rules.fear,actionStore:f.rules,sourceAuthority,readActor:f.options.readActor,readArmorChoice:()=>({
    id:'owner-armor',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',attackRef:offer.terms.id,
    termsHash:offer.termsHash,resultRef:hit.id,resultHash:createHash('sha256').update(JSON.stringify(hit)).digest('hex'),sourceRef:f.source.id,sourceRevision:f.source.revision,useArmor:false
  })});
  const damage=damageAuthority.commit('c',q,'owner-armor');
  assert.equal(damage.after.hp.current,2);
  const completion=controller.completeIncoming('c',q,{check,readDamage:f.rules.readIncomingDamage,readDeathEligibility:f.rules.readIncomingDeath});
  assert.equal(completion.originalActionBlocked,false);
  assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');
  assert.equal(draws,2);
});
