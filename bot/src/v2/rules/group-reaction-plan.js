// Rule reference (native audit):
// SRD 2.0 p. 48: reaction rolls
// pp. 50-52: Stress, range, conditions
// p. 94: adversary features. Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: All Lanes Stop, Flashbang, Command the Blood, Null Foam
// errata (native-house-errata.json) HR06 v1, HR07 v1, HR17 v2 (interpretation, not blanket support).
import {createGroupReactionPublications} from './group-reaction-publications.js';
import {createHash} from 'node:crypto';
import {RANGE_BANDS} from './encounter-state.js';
import {groupFeaturePolicies,groupFeatureCostPlan,groupFeatureStakes} from './group-feature-rules.js';
import {inspectNativeFeatureOccurrence} from '../../frameworks/daggerheart/native-feature-catalog.js';
import {assertExactGroupCohort} from '../../frameworks/daggerheart/group-target-rules.js';
import {postHitReactionRule,postHitReactionKey,readCompletedHit,inspectPostHitTerrain} from './post-hit-reaction.js';
import {featureCostPlan} from './feature-cost-plan.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {armorConditionImmunity} from './srd-armor-profiles.js';
import {createGroupReactionActivation} from './group-reaction-activation.js';
import {createGroupReactionRolls} from './group-reaction-rolls.js';
import {createGroupReactionEffects} from './group-reaction-effects.js';
import {actingOwnerAudience} from './shared-owner-audience.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const decode=r=>r?JSON.parse(r.data):null;
// Native-private preparation only. A saved plan is neither an announced
// opportunity nor permission to spend, draw, apply effects or publish.
export function createGroupReactionPlans({db,tx,encounter,targeting,readPcLife,readFearPool,readAction,rollStore,actionRolls,featureConditions,readOwnerActionIntrinsic=()=>null,recordFinalHpEligibility,readDeathOutcome,traitConsumables}){
 const key=ref=>'group-reaction-plan:'+hash(ref);
 const read=(c,ref)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key(ref)));
 function capture(r,o,{credit=0,paidNpc=null,discover=false}={}){
  if(r.postHit){
   const p=previewPostHitMovementReaction(r.postHit,o,{credit,paidNpc}),t=p.target;
   if(r.id!==postHitKey(r.postHit)||r.campaignId!==p.request.campaignId||r.sceneId!==p.sceneId||r.sourceRef!==r.postHit.gmSourceRef||r.sourceRevision!==r.postHit.gmSourceRevision||r.npcId!==p.npcId||r.feature!==p.rule.feature||hash(r.targetActorIds)!==hash([p.actorId]))throw Error('Exact source-triggered reaction plan binding required');
   return {encounterId:p.encounterId,openingRevision:p.openingRevision,sourceHash:p.rule.sourceHash,profileHash:p.rule.profileHash,npcHash:p.npcHash,candidates:[t],targets:[t],trait:p.rule.trait,difficulty:p.rule.difficulty,stakes:groupFeatureStakes(r.feature),cost:p.cost,postHit:p};
  }
  const authority=o.gmSourceAuthority,source=authority.inspectReference(r.sourceRef,r.sourceRevision),control=authority.inspectControl(source);
  if(!authority.revalidate(source)||source.campaign!==r.campaignId||source.scene!==r.sceneId||control.role!=='ai_gm'||control.kind!=='independent_npc'||!control.actorIds.includes(r.npcId))throw new Error('Current independent GM reaction source required');
  const c=r.campaignId,s=r.sceneId,currentNpc=encounter.inspectEncounterNpc(c,s,r.npcId,o),npc=paidNpc??currentNpc,profile=o.catalog.findAdversary(npc.profileRef),policy=groupFeaturePolicies[r.feature];
  const inspected=inspectNativeFeatureOccurrence(r.feature),feature=inspected.feature;
  // Area footprint and same-zone authority are not available from symmetric range.
  if(!policy||policy.postHit||policy.area||feature?.target_policy==='single_visible_same_zone'||inspected.status!=='verified_source'||feature.status!=='supported'||feature.roll_protocol!=='pc_reaction_each'||feature.trigger_kind!=='spotlight_action'||!r.feature.startsWith(npc.profileRef+':')||npc.hp.current<=0||profile?.sourceHash!==npc.profileHash||hash(profile.template)!==npc.profileHash||feature.template_hash!==npc.profileHash||hash(profile.template.features[feature.index])!==feature.source_hash)throw new Error('Qualified native range-based reaction feature required');
  const scene=o.readScene(c,s),scope=encounter.readEncounter(c,s,o);
  if(!scope||scope.id!==npc.encounterId||!Array.isArray(scene.participants)||scene.participants.length>64)throw new Error('Complete current reaction encounter required');
  const candidates=scene.participants.filter(p=>['present','late','guest'].includes(p.presence)).map(p=>{
   const actor=o.readActor(c,p.actorId);
   if(actor?.kind==='npc'&&actor.controlRole==='proxy')return null;
   if(actor?.kind!=='pc'||actor.ownerUserId!==p.userId||actor.controllerUserId!==p.userId||actor.controlRole!=='owner'||actor.sceneId!==s)throw new Error('Current reaction participant ownership required');
   if(actor.status==='dead')return null;
   if(actor.status!=='active'||!scope.actorIds.includes(actor.id))throw new Error('Unresolved reaction participant encounter membership');
   if(!policy.all&&!r.targetActorIds.includes(actor.id))return null;
   const range=encounter.inspectEncounterRange(c,s,npc.actorId,actor.id,o);
   if(RANGE_BANDS.indexOf(range.band)>RANGE_BANDS.indexOf(policy.range))return {actorId:actor.id,eligible:false,range};
   const access=encounter.inspectEncounterAttackAccess(c,s,npc.actorId,actor.id,o);
   if(access.availability!=='available')return {actorId:actor.id,eligible:false,range,access};
   const life=readPcLife(c,actor.id),snapshot=o.readActorSnapshot(c,actor.id),traits=snapshot?.data?.traits??{},names=Object.keys(traits).filter(k=>k.toLowerCase()===policy.trait.toLowerCase());
   if(!ordinaryPcLifeReady(life?.life)||life.life.ownerUserId!==p.userId||life.life.controlRevision!==actor.controlRevision||life.defenses.hp.current>=life.defenses.hp.max||snapshot?.actorId!==actor.id||snapshot.ownerUserId!==p.userId||snapshot.controlRevision!==actor.controlRevision||snapshot.status!=='active'||names.length!==1||!Number.isSafeInteger(traits[names[0]]))throw new Error('Current living owner reaction sheet required');
   // SRD pp. 52,73: condition immunity is captured in the target plan.
   const conditionImmunity=armorConditionImmunity(snapshot.data,policy.condition);
   return {...(conditionImmunity?{conditionImmunity}:{}),actorId:actor.id,ownerUserId:p.userId,controlRevision:actor.controlRevision,attendanceRevision:scene.participantRevisions?.[actor.id]??scene.revision,eligible:true,range,access,baseTrait:traits[names[0]],lifeHash:hash(life),sheetHash:hash(snapshot)};
  }).filter(Boolean).sort((a,b)=>a.actorId.localeCompare(b.actorId));
  if(!discover)assertExactGroupCohort(r.targetActorIds,candidates.filter(t=>t.eligible).map(t=>t.actorId),{all:policy.all});
  const pool=readFearPool(c),cost=groupFeatureCostPlan(feature,{stress_current:npc.stress.current,stress_max:npc.stress.max},{timing:'spotlight_action',fear:pool.available+credit});
  return {encounterId:scope.id,openingRevision:scene.authorityRevision??scene.revision,sourceHash:feature.source_hash,profileHash:npc.profileHash,npcHash:hash(npc),candidates,targets:candidates.filter(t=>t.eligible),trait:policy.trait,difficulty:policy.difficulty,stakes:groupFeatureStakes(r.feature),cost};
 }
 // Enumerate only source-owned policies on current independent encounter NPCs.
 // No model-supplied cohort, cost, difficulty or target; no plan is saved here.
 // SRD pp. 48-49, 51-52, 90, 94: private post-hit preflight for an
 // exact completed attack, not an unresolved-PC-roll GM consequence.
 function previewPostHitMovementReaction(input,o,{credit=0,paidNpc=null}={}){
  if(!input||Object.keys(input).sort().join(',')!=='attackRef,campaignId,feature,forcedMovement,gmSourceRef,gmSourceRevision,terrain'||!['attackRef','campaignId','feature','gmSourceRef','gmSourceRevision'].every(k=>id(input[k]))||typeof o?.check!=='function')throw Error('Closed post-hit movement reaction preflight required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId;
  function inspect(){
   o.check();if(hash(input)!==signature)throw Error('Post-hit reaction input changed');
   const hit=readCompletedHit(db,c,r.attackRef),t=hit.reservation.incoming.terms,s=t.sceneId;
   const gm=o.gmSourceAuthority.inspectReference(r.gmSourceRef,r.gmSourceRevision),control=o.gmSourceAuthority.inspectControl(gm);
   if(!o.gmSourceAuthority.revalidate(gm)||gm.campaign!==c||gm.scene!==s||control.role!=='ai_gm'||control.kind!=='independent_npc'||!control.actorIds.includes(t.npcId))throw Error('Current independent post-hit GM source required');
   const currentNpc=encounter.inspectEncounterNpc(c,s,t.npcId,o),npc=paidNpc??currentNpc,profile=o.catalog.findAdversary(npc.profileRef),rule=postHitReactionRule(r.feature,npc.profileHash);
   if(!rule||!r.feature.startsWith(npc.profileRef+':')||npc.hp.current<=0||profile?.sourceHash!==npc.profileHash||hash(profile.template)!==npc.profileHash||t.statblockRevision!==npc.profileHash||t.encounterRevision!==npc.encounterId)throw Error('Exact printed post-hit reaction source required');
   const actor=o.readActor(c,t.actorId),life=readPcLife(c,t.actorId),sheet=o.readActorSnapshot(c,t.actorId),scene=o.readScene(c,s);
   const traits=Object.entries(sheet?.data?.traits??{}).filter(([k])=>k.toLowerCase()===rule.trait.toLowerCase());
   if(actor?.kind!=='pc'||actor.status!=='active'||actor.controlRole!=='owner'||actor.ownerUserId!==t.ownerUserId||actor.controllerUserId!==t.ownerUserId||actor.controlRevision!==t.controlRevision||actor.sceneId!==s||!ordinaryPcLifeReady(life?.life)||life.life.controlRevision!==t.controlRevision||life.defenses.hp.current>=life.defenses.hp.max||hash(life.defenses)!==hash(hit.damage.after)||sheet?.actorId!==t.actorId||sheet.ownerUserId!==t.ownerUserId||sheet.controlRevision!==t.controlRevision||traits.length!==1||!Number.isSafeInteger(traits[0][1])||!scene?.participants.some(p=>p.actorId===t.actorId&&p.userId===t.ownerUserId&&['present','late','guest'].includes(p.presence)))throw Error('Current living affected owner and reaction trait required');
   // A subsequent voluntary move may not retroactively supply the hit geometry.
   const event=ref=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
   const plan=event('npc-post-attack-plan:'+hash(r.attackRef)),hold=event('npc-post-attack-reaction-hold:'+hash(r.attackRef));
   if(rollStore.readRequest(c,r.attackRef)&&(hold?.interruptedOwnerRoll!==true||hold.ownerRequestHash!==hash({...rollStore.readRequest(c,r.attackRef),status:'awaiting_notice'})||rollStore.readFearHold(c,r.attackRef)?.status!=='held'))throw Error('Exact held interrupted owner reaction required');
   if(encounter.readNpcSpotlightMovement(c,r.attackRef)?.timing==='after'||event('npc-post-attack-terminal:'+hash(r.attackRef))||(plan||hold?.interruptedOwnerRoll===true)&&
    (hold?.kind!=='native_npc_post_attack_reaction_hold'||hold.campaignId!==c||hold.requestRef!==r.attackRef||hold.planHash!==hash(plan)||hold.hitHash!==hash(hit)||hold.completionHash!==hash(hit.reservation.completion)||!hold.rules?.some(v=>v.feature===rule.feature&&v.ruleHash===hash(rule))||event('npc-post-attack-reaction-resolution:'+hash(r.attackRef))))throw Error('Post-hit reaction must precede subsequent voluntary movement');
   const terrain=inspectPostHitTerrain(hit,r.terrain,o),cost=featureCostPlan(rule,{timing:'spotlight_action',fear:readFearPool(c).available+credit,stress:npc.stress.current,stressMax:npc.stress.max});
   const parentRef=postHitKey(r),childRef='group-reaction-roll:'+hash([parentRef,t.actorId]);
   const movement=encounter.previewEffectMovement({campaignId:c,sceneId:s,moverId:t.actorId,anchorId:t.npcId,forcedMovement:r.forcedMovement},rule.movement,o,parentRef,[],'group-reaction-effect:'+hash(childRef),{attackRef:r.attackRef,feature:r.feature});
   const range=encounter.inspectEncounterRange(c,s,t.npcId,t.actorId,o),access=encounter.inspectEncounterAttackAccess(c,s,t.npcId,t.actorId,o);
   if(access.availability!=='available')throw Error('Current incoming hit range and access required');
   const conditionImmunity=armorConditionImmunity(sheet.data,rule.condition);
   const target={...(conditionImmunity?{conditionImmunity}:{}),actorId:t.actorId,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision,attendanceRevision:scene.participantRevisions?.[t.actorId]??scene.revision,eligible:true,range,access,baseTrait:traits[0][1],lifeHash:hash(life),sheetHash:hash(sheet)};
   return {openingRevision:scene.authorityRevision??scene.revision,npcHash:hash(npc),target,kind:'native_post_hit_movement_reaction_preview',request:r,requestHash:signature,attackHash:hash(hit.reservation),damageHash:hash(hit.damage),sceneId:s,encounterId:npc.encounterId,npcId:t.npcId,actorId:t.actorId,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision,rule,terrain,cost,baseTrait:traits[0][1],lifeHash:hash(life),sheetHash:hash(sheet),movement,status:'preview',effectsCommitted:false,executionAuthority:false,publicationAuthority:false};
  }
  const value=inspect();if(hash(inspect())!==hash(value))throw Error('Post-hit movement reaction evidence changed');return value;
 }
 function discover(input,o){
  if(!input||Object.keys(input).sort().join(',')!=='actorId,campaignId,npcIds,requestRef,sceneId'||!['actorId','campaignId','requestRef','sceneId'].every(k=>id(input[k]))||!Array.isArray(input.npcIds)||input.npcIds.length>32||!input.npcIds.every(id)||new Set(input.npcIds).size!==input.npcIds.length)throw new Error('Bounded native reaction candidate scope required');
  const {campaignId:c,sceneId:s,actorId:a,requestRef:q}=input,output=[];
  for(const npcId of [...input.npcIds].sort()){
   o.check();
   let npc,gm;try{npc=encounter.inspectEncounterNpc(c,s,npcId,o);gm=o.gmSourceAuthority.authenticate(o.gmSourceAuthority.issueFrame({campaignId:c,sceneId:s,actorIds:[npcId]}));}catch{continue;}
   for(const feature of Object.keys(groupFeaturePolicies).filter(k=>!groupFeaturePolicies[k].postHit&&k.startsWith(npc.profileRef+':')).sort()){
    try{
     const request={campaignId:c,id:'auto-reaction:'+hash([c,q,npcId,feature]),sceneId:s,sourceRef:gm.id,sourceRevision:gm.revision,npcId,feature,targetActorIds:[a]},frame=capture(request,o,{discover:true});
     request.targetActorIds=frame.targets.map(t=>t.actorId);
     if(!request.targetActorIds.includes(a))continue;
     const plan=execute(request,o,true),signature=hash([plan.request,plan.frame]);
     output.push({move:'group_reaction:'+hash([q,npcId,feature]),request:plan.request,signature,feature,npcId,stakes:plan.frame.stakes,cost:plan.frame.cost,targetCount:plan.frame.targets.length});
    }catch{ /* Unqualified native features are not executable options. */ }
   }
  }
  if(output.length>16)throw new Error('Native group reaction candidate window requires curation');
  o.check();return output;
 }
 function execute(input,o,preview=false){
  if(!input||Object.keys(input).sort().join(',')!=='campaignId,feature,id,npcId,sceneId,sourceRef,sourceRevision,targetActorIds'||!['campaignId','feature','id','npcId','sceneId','sourceRef','sourceRevision'].every(k=>id(input[k]))||!Array.isArray(input.targetActorIds)||!input.targetActorIds.length||input.targetActorIds.length>64||!input.targetActorIds.every(id)||new Set(input.targetActorIds).size!==input.targetActorIds.length||typeof o?.check!=='function')throw new Error('Closed native reaction plan required');
  const request=structuredClone(input),signature=hash(request);let frame;
  const check=()=>{o.check();if(hash(input)!==signature)throw new Error('Reaction plan changed');const now=capture(request,o);if(frame&&hash(now)!==hash(frame))throw new Error('Native reaction plan evidence changed');};
  return tx(check,()=>{
   frame=capture(request,o);
   const plan={id:key(request.id),kind:'native_group_reaction_plan',version:1,campaignId:request.campaignId,sceneId:request.sceneId,request,frame,status:'prepared',effectsCommitted:false,executionAuthorized:false,publicationAuthority:false};
   const prior=read(request.campaignId,request.id);
   if(prior){if(hash(prior)!==hash(plan))throw new Error('Immutable native reaction plan conflict');return preview?{...prior,status:'already_prepared'}:prior;}
   if(preview)return {...plan,status:'preview'};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(request.campaignId,plan.id,JSON.stringify(plan));return plan;
  });
 }
 // Bind a prepared plan to one actual unresolved post-roll GM move. This
 // is not an additional spotlight or a pre-roll Fear interruption.
 const triggerKey=q=>'group-reaction-trigger:'+hash(q);
 const readTrigger=(c,q)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,triggerKey(q)));
 function bindTrigger(input,o){
  if(!input||Object.keys(input).sort().join(',')!=='campaignId,expectedActionRevision,planRef,requestRef,rollRef'||!['campaignId','planRef','requestRef','rollRef'].every(k=>id(input[k]))||!Number.isSafeInteger(input.expectedActionRevision)||input.expectedActionRevision<1||typeof o?.check!=='function')throw new Error('Closed native group reaction trigger required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,q=r.requestRef;
  let bound;
  function ancestry(){
   o.check();if(hash(input)!==signature)throw new Error('Reaction trigger changed');
   const plan=read(c,r.planRef);
   if(plan?.kind!=='native_group_reaction_plan'||plan.request.postHit||plan.campaignId!==c||plan.status!=='prepared'||plan.id!==key(r.planRef)||plan.request.id!==r.planRef)throw new Error('Saved native reaction plan required');
   // No model-provided result or caller-supplied roll reader.
   if(hash(capture(plan.request,o))!==hash(plan.frame))throw new Error('Prepared reaction cohort changed');
   const a=readAction(c,q),request=rollStore.readRequest(c,q),dice=rollStore.readResultForRequest(c,q),settlement=actionRolls.readActionRollSettlement(c,q),intrinsic=featureConditions.readFeatureConditionConsequence(c,q)??readOwnerActionIntrinsic(c,q),hold=rollStore.readFearHold(c,q);
   const source=request&&o.sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision),result=settlement?.evidence?.result;
   if(!source||!o.sourceAuthority.revalidate(source)||source.campaign!==c||source.scene!==plan.sceneId||source.principal!==request.ownerUserId||!actingOwnerAudience(source.recipients,source.principal)||!source.actors.includes(request.actorId)||o.sourceAuthority.inspectControl(source).role!=='owner'||request.sceneId!==plan.sceneId||!dice||dice.id!==r.rollRef||settlement?.request.rollRef!==dice.id||settlement.effectsCommitted!==true||settlement.consequencesCommitted!==false||intrinsic?.request.rollRef!==dice.id||(intrinsic.kind==="native_owner_action_intrinsic"?intrinsic.effectsCommitted!==true:intrinsic.featureEffectsCommitted!==true)||intrinsic.allActionConsequencesCommitted!==false||intrinsic.sourceRef!==source.id||intrinsic.sourceRevision!==source.revision||intrinsic.actionAfter.status!=='awaiting_consequence'||intrinsic.actionAfter.revision!==r.expectedActionRevision||result?.id!==dice.id||typeof result.success!=='boolean'||!['Hope','Fear'].includes(result.duality)||result.success&&result.duality!=='Fear'||hold&&!['completed','cancelled'].includes(hold.status)||settlement.spotlight?.encounterId!==plan.frame.encounterId||!plan.frame.targets.some(t=>t.actorId===request.actorId))throw new Error('Current unresolved native GM reaction opportunity required');
   const originHash=hash([plan,request,dice,settlement,intrinsic,source,hold]);
   return {plan,a,intrinsic,originHash};
  }
  const check=()=>{const e=ancestry();if(bound&&(e.originHash!==bound.originHash||hash(e.a)!==hash(bound.actionAfter)||hash(readTrigger(c,q))!==hash(bound)))throw new Error('Native reaction trigger evidence changed');};
  return tx(check,()=>{
   const e=ancestry(),prior=readTrigger(c,q);
   if(prior){if(readRetirement(c,q)||hash(prior.request)!==signature||prior.originHash!==e.originHash||hash(e.a)!==hash(prior.actionAfter))throw new Error('Immutable native reaction trigger conflict');bound=prior;return prior;}
   if(hash(e.a)!==hash(e.intrinsic.actionAfter))throw new Error('GM consequence opportunity already consumed');
   if(db.prepare("SELECT 1 FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_group_reaction_trigger' AND json_extract(data,'$.request.planRef')=? LIMIT 1").get(c,r.planRef))throw new Error('Reaction plan already bound to a GM move');
   // Preserve the settled roll lifecycle for existing owner receipt recovery. The exclusive claim lives in the reaction event.
   bound={id:triggerKey(q),kind:'native_group_reaction_trigger',campaignId:c,sceneId:e.plan.sceneId,request:r,originHash:e.originHash,planHash:hash(e.plan),encounterId:e.plan.frame.encounterId,npcId:e.plan.request.npcId,actionBefore:e.a,actionAfter:e.a,status:'awaiting_activation',effectsCommitted:false,publicationAuthority:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,bound.id,JSON.stringify(bound));return bound;
  });
 }

 // SRD pp. 48-49, 90, 94: the actual committed attack is the parent,
 // not a fabricated Action Roll. The child uses the existing reaction
 // announcement, entropy, effect and completion stores.
 const postHitKey=postHitReactionKey;
 const parentBefore=t=>t.postHit?t.parentBefore:t.actionBefore;
 function readParent(c,q){
  const t=readTrigger(c,q);
  return t?.postHit?readCompletedHit(db,c,t.request.attackRef):readAction(c,q);
 }
 function inspectPostHitParent(c,q,plan,o){
  const hit=readCompletedHit(db,c,plan.request.postHit.attackRef),t=hit.reservation.incoming.terms;
  if(q!==postHitKey(plan.request.postHit)||t.actorId!==plan.frame.targets[0].actorId||t.npcId!==plan.request.npcId||hash(hit.reservation)!==plan.frame.postHit.attackHash||hash(hit.damage)!==plan.frame.postHit.damageHash)throw Error('Exact incoming reaction parent changed');
  return {parent:hit,originHash:hash([plan,hit])};
 }
 function bindPostHit(input,o){
  const c=input?.campaignId,q=input&&postHitKey(input),old=q&&readTrigger(c,q);
  if(old){o.check();const plan=read(c,q);if(readRetirement(c,q)||!old.postHit||hash(plan?.request.postHit)!==hash(input)||old.planHash!==hash(plan)||hash(readParent(c,q))!==hash(old.parentBefore))throw Error('Immutable post-hit reaction trigger conflict');return old;}
  const p=previewPostHitMovementReaction(input,o),r={campaignId:c,id:q,sceneId:p.sceneId,sourceRef:input.gmSourceRef,sourceRevision:input.gmSourceRevision,npcId:p.npcId,feature:input.feature,targetActorIds:[p.actorId],postHit:structuredClone(input)};
  let saved,plan;
  const check=()=>{o.check();if(saved&&(hash(readTrigger(c,q))!==hash(saved)||hash(read(c,q))!==hash(plan)||hash(readParent(c,q))!==hash(saved.parentBefore)))throw Error('Post-hit reaction trigger changed');};
  return tx(check,()=>{
   const prior=readTrigger(c,q);
   if(prior){if(readRetirement(c,q)||!prior.postHit||hash(read(c,q)?.request)!==hash(r)||hash(readParent(c,q))!==hash(prior.parentBefore))throw Error('Immutable post-hit reaction trigger conflict');return prior;}
   const frame=capture(r,o);
   plan={id:key(q),kind:'native_group_reaction_plan',version:1,campaignId:c,sceneId:r.sceneId,request:r,frame,status:'prepared',effectsCommitted:false,executionAuthorized:false,publicationAuthority:false};
   const origin=inspectPostHitParent(c,q,plan,o);
   saved={id:triggerKey(q),kind:'native_group_reaction_trigger',campaignId:c,sceneId:r.sceneId,request:{campaignId:c,requestRef:q,planRef:q,attackRef:input.attackRef},originHash:origin.originHash,planHash:hash(plan),encounterId:frame.encounterId,npcId:r.npcId,postHit:true,parentBefore:origin.parent,status:'awaiting_activation',effectsCommitted:false,publicationAuthority:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,plan.id,JSON.stringify(plan));
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,saved.id,JSON.stringify(saved));return saved;
  });
 }
 const retirementKey=q=>'group-reaction-retirement:'+hash(q);
 const readRetirement=(c,q)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,retirementKey(q)));
 function activeTrigger(c,q){
  const trigger=readTrigger(c,q),retirement=readRetirement(c,q);
  if(retirement&&(!trigger||retirement.kind!=='native_group_reaction_retirement'||retirement.id!==retirementKey(q)||retirement.campaignId!==c||retirement.requestRef!==q||retirement.triggerHash!==hash(trigger)||retirement.effectsCommitted!==false))throw new Error('Native group reaction retirement history requires reconciliation');
  return retirement?null:trigger;
 }
 // A stale unactivated plan can be abandoned by the current independent GM
 // without pretending the old roll failed or rolling it again.
 function retireTrigger(gm,input,o){
  if(!input||Object.keys(input).sort().join(',')!=='campaignId,requestRef,triggerRef'||!Object.values(input).every(id)||typeof o?.check!=='function')throw new Error('Closed native group reaction retirement required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,q=r.requestRef;let saved;
  function inspect(){
   o.check();const authority=o.gmSourceAuthority;
   if(hash(input)!==signature||!authority.revalidate(gm)||gm.campaign!==c)throw new Error('Current GM retirement authority required');
   const control=authority.inspectControl(gm),trigger=readTrigger(c,q);
   if(control.role!=='ai_gm'||!trigger||trigger.id!==r.triggerRef||trigger.kind!=='native_group_reaction_trigger'||trigger.status!=='awaiting_activation'||trigger.effectsCommitted!==false||trigger.sceneId!==gm.scene||control.kind!=='world'&&(control.kind!=='independent_npc'||!control.actorIds.includes(trigger.npcId)))throw new Error('Current unactivated native reaction trigger required');
   const cost=activation.readGroupReactionActivation(c,q);if(cost&&cost.status!=='cancelled'&&(cost.status!=='reserved'||cost.notices.some(n=>n.status!=='not_started')))throw new Error('Attempted or committed group reaction activation requires reviewed recovery');
   const prior=readRetirement(c,q);
   if(prior){activeTrigger(c,q);if(prior.gmSourceRef!==gm.id||prior.gmSourceRevision!==gm.revision)throw new Error('Immutable native reaction retirement conflict');return prior;}
   if(hash(readParent(c,q))!==hash(parentBefore(trigger)))throw new Error('Original unresolved GM move required');
   return {id:retirementKey(q),kind:'native_group_reaction_retirement',campaignId:c,sceneId:trigger.sceneId,requestRef:q,triggerHash:hash(trigger),gmSourceRef:gm.id,gmSourceRevision:gm.revision,status:'retired_before_activation',effectsCommitted:false,publicationAuthority:false};
  }
  const check=()=>{const current=inspect();if(saved&&hash(current)!==hash(saved))throw new Error('Native reaction retirement changed');};
  return tx(check,()=>{saved=inspect();if(!readRetirement(c,q)){activation.cancelUnannounced(c,q);db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,saved.id,JSON.stringify(saved));}return saved;});
 }

 const activation=createGroupReactionActivation({db,tx,readPlan:read,readActiveTrigger:activeTrigger,inspectPlan:capture,readAction:readParent,inspectPostHitParent,readFearPool,encounter,rollStore,actionRolls,featureConditions,readOwnerActionIntrinsic});
 const {cancelUnannounced,...activationApi}=activation;
 const reactions=createGroupReactionRolls({db,tx,encounter,readPcLife,readAction:readParent,readPlan:read,readActiveTrigger:activeTrigger,readActivation:activation.readGroupReactionActivation,traitConsumables});
 const effects=createGroupReactionEffects({db,tx,encounter,targeting,readPcLife,readAction:readParent,readPlan:read,readActiveTrigger:activeTrigger,readActivation:activation.readGroupReactionActivation,reactions,actionRolls,recordFinalHpEligibility,readDeathOutcome});
 const publications=createGroupReactionPublications({db,tx,reactions,effects,readPlan:read,readActiveTrigger:activeTrigger,readActivation:activation.readGroupReactionActivation});
 return Object.freeze({...activationApi,...reactions,...effects,...publications,previewPostHitMovementReaction,bindPostHitMovementReaction:bindPostHit,discoverGroupReactionPlans:discover,previewGroupReactionPlan:(r,o)=>execute(r,o,true),prepareGroupReactionPlan:(r,o)=>execute(r,o),readGroupReactionPlan:read,bindGroupReactionTrigger:bindTrigger,readGroupReactionTrigger:readTrigger,readActiveGroupReactionTrigger:activeTrigger,retireGroupReactionTrigger:retireTrigger,readGroupReactionRetirement:readRetirement});
}
