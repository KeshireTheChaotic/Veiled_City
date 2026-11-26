import {createHash} from 'node:crypto';
import {createRollStore} from './roll-store.js';
import {dualityRoll,d} from './dice.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {groupReactionRules,groupFeatureStakes} from './group-feature-rules.js';
import {inspectNativeFeatureOccurrence} from '../../frameworks/daggerheart/native-feature-catalog.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,k)=>v&&Object.keys(v).sort().join(',')===k;
const key=(q,a)=>'group-reaction-roll:'+hash([q,a]);
const normal=r=>({...r,status:'awaiting_notice'});
const odds=r=>({modifier:r.modifier,experience:r.experience,advantage:r.advantage,disadvantage:r.disadvantage});
export function groupReactionRollContent(r){
 return r.termProof.trait.name+' Reaction Roll, Difficulty '+r.difficulty+'. Modifier '+(r.modifier>=0?'+':'')+r.modifier+'.\nStakes: '+r.stakes+'\nSelect Roll when ready. No Hope, Fear or Critical Stress recovery is awarded for a Reaction Roll.';
}
// Same durable native notice/entropy engine, separate namespace. No ordinary
// action row, Fear interruption, manual faces, or metacurrency settlement.
export function createGroupReactionRolls({db,tx,encounter,readPcLife,readAction,readPlan,readActiveTrigger,readActivation}){
 const rolls=createRollStore({db,transact:tx,family:'reaction'});
 function terms(c,q,a,o){
  o.check();
  const trigger=readActiveTrigger(c,q),plan=trigger&&readPlan(c,trigger.request.planRef),paid=readActivation(c,q);
  if(!trigger||!plan||paid?.status!=='committed'||paid.effectsCommitted!==true||paid.triggerHash!==hash(trigger)||paid.planHash!==hash(plan)||trigger.planHash!==hash(plan)||hash(paid.cost)!==hash(plan.frame.cost)||paid.costReceipt?.fearBefore-paid.costReceipt?.fearAfter!==paid.cost.fear||paid.costReceipt?.stressAfter?.current-paid.costReceipt?.stressBefore?.current!==paid.cost.npc_stress||hash(readAction(c,q))!==hash(trigger.actionBefore))throw new Error('Current paid native reaction activation required');
  const t=plan.frame.targets.find(v=>v.actorId===a),notice=paid.notices.find(v=>v.actorId===a),s=plan.sceneId;
  if(!t||notice?.status!=='delivered'||notice.ownerUserId!==t.ownerUserId||!notice.response?.messageId)throw new Error('Exact affected owner reaction required');
  const actor=o.readActor(c,a),scene=o.readScene(c,s),life=readPcLife(c,a),sheet=o.readActorSnapshot(c,a),scope=encounter.readEncounter(c,s,o),npc=encounter.inspectEncounterNpc(c,s,trigger.npcId,o);
  const attendance=scene?.participants.filter(p=>p.actorId===a&&p.userId===t.ownerUserId);
  const source=o.gmSourceAuthority.inspectRecordedOrigin(plan.request.sourceRef,plan.request.sourceRevision),feature=inspectNativeFeatureOccurrence(plan.request.feature),rules=groupReactionRules(plan.request.feature);
  if(source.campaignId!==c||source.sceneId!==s||!source.actorIds.includes(npc.actorId)||feature.status!=='verified_source'||feature.feature.source_hash!==plan.frame.sourceHash||npc.profileHash!==plan.frame.profileHash||npc.hp.current<=0||scope?.id!==trigger.encounterId||!scope.actorIds.includes(a)||scene?.status!=='active'||(scene.authorityRevision??scene.revision)!==plan.frame.openingRevision||attendance?.length!==1||!['present','late','guest'].includes(attendance[0].presence)||(scene.participantRevisions?.[a]??scene.revision)!==t.attendanceRevision||actor?.kind!=='pc'||actor.status!=='active'||actor.ownerUserId!==t.ownerUserId||actor.controllerUserId!==t.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==t.controlRevision||!ordinaryPcLifeReady(life?.life)||hash(life)!==t.lifeHash||hash(sheet)!==t.sheetHash||hash(encounter.inspectEncounterRange(c,s,npc.actorId,a,o))!==hash(t.range)||hash(encounter.inspectEncounterAttackAccess(c,s,npc.actorId,a,o))!==hash(t.access))throw new Error('Current individual reaction evidence changed');
  const channel=o.readChannel(c,notice.channelId);
  if(channel?.id!==notice.channelId||channel.kind!=='private'||channel.sceneId!==s||channel.ownerUserId!==t.ownerUserId||channel.permissionsVerified!==true||hash(channel.recipientIds)!==hash([t.ownerUserId])||hash(channel)!==notice.channelHash)throw new Error('Current exact owner reaction channel required');
  const material={version:1,actorId:a,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision,trait:{name:rules.trait,value:t.baseTrait},mandatoryRefs:[],modifiers:[],activationHash:hash(paid),targetHash:hash(t),sourceHash:plan.frame.sourceHash};
  const ref=key(q,a);
  return {id:ref,kind:'group_reaction_roll',campaignId:c,sceneId:s,actorId:a,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision,sourceRef:plan.request.sourceRef,sourceRevision:plan.request.sourceRevision,parentRef:q,channelId:channel.id,noticeRef:'reaction-notice:'+hash(ref),difficulty:rules.difficulty,stakes:groupFeatureStakes(plan.request.feature),modifier:t.baseTrait,experience:0,advantage:0,disadvantage:0,termProof:{...material,hash:hash(material)},status:'awaiting_notice'};
 }
 function inspect(c,ref,o){
  const r=rolls.readRequest(c,ref);
  if(!r||hash(normal(r))!==hash(terms(c,r.parentRef,r.actorId,o)))throw new Error('Exact current native reaction terms required');
  return r;
 }
 function prepare(input,o){
  if(!exact(input,'actorId,campaignId,requestRef')||!Object.values(input).every(id)||typeof o?.check!=='function')throw new Error('Closed native reaction request required');
  const r=terms(input.campaignId,input.requestRef,input.actorId,o);
  return rolls.createRequest(r,{check(){if(hash(terms(r.campaignId,r.parentRef,r.actorId,o))!==hash(r))throw new Error('Reaction request terms changed');}});
 }
 function checked(c,ref,o,fn){
  const r=inspect(c,ref,o),fingerprint=hash(normal(r));
  return fn(r,{check(){if(hash(normal(inspect(c,ref,o)))!==fingerprint)throw new Error('Reaction request terms changed');}});
 }
 function claim(c,ref,input,o){
  return checked(c,ref,o,(r,opts)=>{
   if(input.channelId!==r.channelId||hash(input.recipientIds)!==hash([r.ownerUserId])||input.payloadHash!==hash(groupReactionRollContent(r)))throw new Error('Exact owner-private reaction notice required');
   return rolls.claimNotice(c,ref,input,opts);
  });
 }
 function acknowledge(c,ref,o){
  return checked(c,ref,o,(r,opts)=>{
   const p=rolls.readNoticePublication(c,ref),proof=o.readNotice(c,ref);
   if(!p?.response||!exact(proof,'audienceFingerprint,campaignId,channelId,content,messageId,requestRef')||proof.campaignId!==c||proof.requestRef!==ref||proof.channelId!==r.channelId||proof.messageId!==p.response.messageId||proof.content!==groupReactionRollContent(r)||proof.audienceFingerprint!==p.audienceFingerprint)throw new Error('Exact delivered reaction notice required');
   return rolls.acknowledgeDelivery(c,ref,{messageId:proof.messageId,recipientIds:[r.ownerUserId],publicationRef:p.id,termHash:r.termProof.hash,odds:odds(r)},{check(){opts.check();if(hash(o.readNotice(c,ref))!==hash(proof))throw new Error('Reaction notice evidence changed');}});
  });
 }
 function result(c,ref){
  const r=rolls.readRequest(c,ref),dice=rolls.readResultForRequest(c,ref);
  if(!dice)return null;
  const notice=rolls.readDelivery(c,r?.noticeRef),attempt=rolls.readDiceAttempt(c,ref),p=rolls.readNoticePublication(c,ref);
  const {hash:termHash,...material}=r?.termProof??{};
  if(!r||r.id!==key(r.parentRef,r.actorId)||termHash!==hash(material)||!notice||p?.status!=='delivered'||p.id!==notice.publicationRef||p.response?.messageId!==notice.messageId||p.requestHash!==hash(normal(r))||p.payloadHash!==hash(groupReactionRollContent(r))||hash(notice.recipientIds)!==hash([r.ownerUserId])||notice.termHash!==termHash||hash(notice.odds)!==hash(odds(r))||dice.sourceRef!==r.sourceRef||dice.sourceRevision!==r.sourceRevision||dice.campaignId!==c||dice.sceneId!==r.sceneId||dice.id!=='owner-roll:'+dice.interactionId||dice.sequence<=notice.sequence||attempt?.sequence<=notice.sequence||dice.sequence<=attempt?.sequence||dice.requestHash!==hash(normal(r))||dice.deliveryHash!==hash(notice)||dice.termHash!==r.termProof.hash||dice.ownerUserId!==r.ownerUserId||dice.actorId!==r.actorId||dice.requestRef!==ref||dice.origin!=='owner_roll'||dice.authenticated!==true||!attempt||attempt.interactionId!==dice.interactionId||attempt.interactionBindingHash!==dice.interactionBindingHash||!['claimed','recorded'].includes(attempt.status)||attempt.requestHash!==dice.requestHash||attempt.deliveryHash!==dice.deliveryHash||attempt.status==='recorded'&&hash(attempt.faces)!==hash([{sides:12,value:dice.hope},{sides:12,value:dice.fear}])||!Array.isArray(dice.advDice)||dice.advDice.length!==0)throw new Error('Exact native reaction dice history required');
  const faces=[dice.hope,dice.fear];let i=0;const rolled=dualityRoll(odds(r),()=>faces[i++]),critical=rolled.duality==='Critical',success=critical||rolled.total>=r.difficulty;
  return {id:dice.id,kind:'group_reaction_result',requestRef:ref,actorId:r.actorId,ownerUserId:r.ownerUserId,hope:rolled.hope,fear:rolled.fear,total:rolled.total,difficulty:r.difficulty,critical,success,metacurrencyCommitted:false,effectsCommitted:false,publicationAuthority:false};
 }
 function generate(input,o){
  if(!exact(input,'campaignId,interactionId,requestRef')||!Object.values(input).every(id)||typeof o?.readChoice!=='function'||typeof o?.check!=='function')throw new Error('Closed native owner reaction choice required');
  const {campaignId:c,requestRef:ref,interactionId}=input,r=inspect(c,ref,o),notice=rolls.readDelivery(c,r.noticeRef),choice=o.readChoice(interactionId);
  if(!notice||!exact(choice,'actorId,campaignId,channelId,interactionId,noticeMessageId,ownerUserId,requestRef')||choice.interactionId!==interactionId||choice.campaignId!==c||choice.requestRef!==ref||choice.actorId!==r.actorId||choice.ownerUserId!==r.ownerUserId||choice.channelId!==r.channelId||choice.noticeMessageId!==notice.messageId)throw new Error('Exact observed private owner reaction choice required');
  const bindingHash=hash([choice,normal(r),notice]);
  rolls.generateOwnerRoll(c,ref,{interactionId,ownerUserId:r.ownerUserId,bindingHash},{rng:o.rng??d,check(){if(hash(normal(inspect(c,ref,o)))!==hash(normal(r))||hash(o.readChoice(interactionId))!==hash(choice)||hash(rolls.readDelivery(c,r.noticeRef))!==hash(notice))throw new Error('Native reaction choice changed');}});
  return result(c,ref);
 }
 return Object.freeze({prepareGroupReactionRollRequest:prepare,inspectGroupReactionRollRequest:inspect,readGroupReactionRollRequest:rolls.readRequest,readGroupReactionRollPublication:rolls.readNoticePublication,readGroupReactionRollDelivery:rolls.readDelivery,readGroupReactionRollAttempt:rolls.readDiceAttempt,readGroupReactionRollResult:result,claimGroupReactionRollNotice:claim,recordGroupReactionRollResponse:(c,ref,attempt,response,o)=>checked(c,ref,o,(_r,opts)=>rolls.recordNoticeResponse(c,ref,attempt,response,opts)),acknowledgeGroupReactionRollNotice:acknowledge,generateGroupReactionRoll:generate});
}
