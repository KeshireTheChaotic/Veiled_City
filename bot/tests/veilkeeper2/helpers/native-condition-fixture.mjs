import {createHash} from 'node:crypto';
import {nativeFeatureUseFixture} from './native-feature-use-fixture.mjs';
import {createFearOpportunityReader} from '../../../src/v2/rules/fear-opportunity-reader.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export async function nativeConditionFixture(t,{apply=true,fixtureOptions={}}={}){
 const f=await nativeFeatureUseFixture(t,fixtureOptions),r=f.prepare({atomic:true});await f.publish(r.request);let draws=0;
 const roll=f.rules.rolls.generateOwnerRoll('c',r.request.id,{interactionId:'condition-source',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){return [12,1][draws++];}});f.lifecycle.ownerRolled(f.source,r.request.id,roll.id);
 f.rules.commitActionRoll({campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}});
 const input={campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:5};const commit=()=>f.rules.commitFeatureCondition(f.source,input,f.options);if(apply)commit();return {f,r,roll,input,commit};
}
/** Actual Fear/entropy/d20 engine with controlled native candidate and owner
 * defense evidence. This qualifies outcome/expiry atomicity, not the unfinished
 * full NPC attack compiler, actual Discord choices or damage controller. */
export function incomingAgainstCaster(f,q='expiry-attack',{source=f.source}={}){
 const actorId=source.actors[0],user=source.principal,check=()=>{if(!f.options.sourceAuthority.revalidate(source))throw new Error('Owner source revoked');};
 f.rules.rolls.createRequest({id:q,campaignId:'c',sceneId:'s',actorId,ownerUserId:user,controlRevision:'1',noticeRef:q+':notice',stakes:'The guard notices the search.',difficulty:12,modifier:0,experience:0,advantage:0,disadvantage:0,sourceRef:source.id,sourceRevision:source.revision},{check});f.rules.rolls.acknowledgeDelivery('c',q,{messageId:q+':message',recipientIds:[user]},{check});
 const gm=f.options.gmSourceAuthority,gmSource=gm.authenticate(gm.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 const decision={id:q+':decision',status:'gm_action_ready',issuer:'native_gm_decision',campaignId:'c',sceneId:'s',requestRef:q,npcId:'npc',targetActorId:actorId,operation:'commit_adversary_attack',feature:'standard_attack',advantage:false,disadvantage:false,experienceRef:null,printedFearCost:0};
 const reader=createFearOpportunityReader({sourceAuthority:f.options.sourceAuthority,rollStore:f.rules.rolls,readActor:f.options.readActor,inspectGmDecision(){if(!gm.revalidate(gmSource))throw new Error('GM source revoked');return decision;}}),options={check,readOpportunity:reader.read};
 const row=f.rules.fear.reserve('c',q,options),attempt=f.rules.fear.claimAnnouncement('c',q,options);f.rules.fear.acknowledge('c',q,{...options,readNotice:()=>({attemptId:attempt.attemptId,status:'delivered',kind:'pre_roll_fear',requestRef:q,bindingHash:row.bindingHash,baseCost:1,printedFearCost:0,npcId:'npc',actorId,recipientIds:[user],messageId:q+':fear-notice'})});
 const npc=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 const candidate={id:q+':attack',campaignId:'c',sceneId:'s',requestRef:q,decisionRef:decision.id,actorId,ownerUserId:user,controlRevision:'1',npcId:'npc',sourceRef:source.id,sourceRevision:source.revision,targetRevision:'fixture-pc-defenses-v1',encounterRevision:npc.encounterId,statblockRevision:npc.profileHash,ruleFingerprint:hash({npc,baseDefenseFixture:'v1'}),damageExpression:'1d6+2',damageType:'physical',attackBonus:2,evasion:12,major:5,severe:10,advantage:false,disadvantage:false,defenses:{sourceRef:'base',resistance:'none',armorReduction:1,armorAllowed:true}};
 const readCandidate=()=>{check();if(!gm.revalidate(gmSource)||hash(f.rules.inspectEncounterNpc('c','s','npc',f.options))!==hash(npc))throw new Error('NPC source changed');return candidate;};
 const offer=f.rules.fear.prepareIncoming('c',q,{check,readCandidate});
 const review={id:q+':review',kind:'incoming_defense_review',campaignId:'c',sceneId:'s',attackRef:candidate.id,termsHash:offer.termsHash,ownerUserId:user,actorId,controlRevision:'1',sourceRef:source.id,sourceRevision:source.revision,sequence:1},choice={...review,id:q+':choice',kind:'incoming_defense_choice',sequence:2,reviewRef:review.id,decision:'confirm_base_defenses'};
 f.rules.fear.reviewIncoming('c',q,{check,readCandidate,readEvidence:()=>review});f.rules.fear.recordIncomingDefense('c',q,{check,readCandidate,readEvidence:()=>choice});
 return {q,check,readCandidate,readDefense:()=>({review,choice}),roll(rng,readAlliedActors){return f.rules.fear.rollIncoming('c',q,{check,readCandidate,readDefense:()=>({review,choice}),rng,readAlliedActors});}};
}
