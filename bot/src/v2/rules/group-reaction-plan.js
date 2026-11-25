import {createHash} from 'node:crypto';
import {RANGE_BANDS} from './encounter-state.js';
import {groupFeaturePolicies,groupFeatureCostPlan,groupFeatureStakes} from './group-feature-rules.js';
import {inspectNativeFeatureOccurrence} from '../../frameworks/daggerheart/native-feature-catalog.js';
import {assertExactGroupCohort} from '../../frameworks/daggerheart/group-target-rules.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const decode=r=>r?JSON.parse(r.data):null;
// Native-private preparation only. A saved plan is neither an announced
// opportunity nor permission to spend, draw, apply effects or publish.
export function createGroupReactionPlans({db,tx,encounter,readPcLife,readFearPool}){
 const key=ref=>'group-reaction-plan:'+hash(ref);
 const read=(c,ref)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key(ref)));
 function capture(r,o){
  const authority=o.gmSourceAuthority,source=authority.inspectReference(r.sourceRef,r.sourceRevision),control=authority.inspectControl(source);
  if(!authority.revalidate(source)||source.campaign!==r.campaignId||source.scene!==r.sceneId||control.role!=='ai_gm'||control.kind!=='independent_npc'||!control.actorIds.includes(r.npcId))throw new Error('Current independent GM reaction source required');
  const c=r.campaignId,s=r.sceneId,npc=encounter.inspectEncounterNpc(c,s,r.npcId,o),profile=o.catalog.findAdversary(npc.profileRef),policy=groupFeaturePolicies[r.feature];
  const inspected=inspectNativeFeatureOccurrence(r.feature),feature=inspected.feature;
  // Area footprint and same-zone authority are not available from symmetric range.
  if(!policy||policy.area||feature?.target_policy==='single_visible_same_zone'||inspected.status!=='verified_source'||feature.status!=='supported'||feature.roll_protocol!=='pc_reaction_each'||feature.trigger_kind!=='spotlight_action'||!r.feature.startsWith(npc.profileRef+':')||npc.hp.current<=0||profile?.sourceHash!==npc.profileHash||hash(profile.template)!==npc.profileHash||feature.template_hash!==npc.profileHash||hash(profile.template.features[feature.index])!==feature.source_hash)throw new Error('Qualified native range-based reaction feature required');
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
   return {actorId:actor.id,ownerUserId:p.userId,controlRevision:actor.controlRevision,attendanceRevision:scene.participantRevisions?.[actor.id]??scene.revision,eligible:true,range,access,baseTrait:traits[names[0]],lifeHash:hash(life),sheetHash:hash(snapshot)};
  }).filter(Boolean).sort((a,b)=>a.actorId.localeCompare(b.actorId));
  assertExactGroupCohort(r.targetActorIds,candidates.filter(t=>t.eligible).map(t=>t.actorId),{all:policy.all});
  const pool=readFearPool(c),cost=groupFeatureCostPlan(feature,{stress_current:npc.stress.current,stress_max:npc.stress.max},{timing:'spotlight_action',fear:pool.available});
  return {encounterId:scope.id,openingRevision:scene.authorityRevision??scene.revision,sourceHash:feature.source_hash,profileHash:npc.profileHash,npcHash:hash(npc),candidates,targets:candidates.filter(t=>t.eligible),trait:policy.trait,difficulty:policy.difficulty,stakes:groupFeatureStakes(r.feature),cost};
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
 return Object.freeze({previewGroupReactionPlan:(r,o)=>execute(r,o,true),prepareGroupReactionPlan:(r,o)=>execute(r,o),readGroupReactionPlan:read});
}
