// Rule reference (native audit):
// SRD 2.0 p. 48: reaction rolls
// pp. 50-52: Stress, range, conditions
// p. 94: adversary features. Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: All Lanes Stop, Flashbang, Command the Blood, Null Foam
// errata (native-house-errata.json) HR06 v1, HR07 v1, HR17 v2 (interpretation, not blanket support).
import {createHash} from 'node:crypto';
import {createRollStore} from './roll-store.js';
import {dualityRoll,d} from './dice.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {secondaryReactionBonus} from './srd-secondary-weapon-profiles.js';
import {groupFeaturePolicies,groupReactionRules,groupFeatureStakes} from './group-feature-rules.js';
import {inspectNativeFeatureOccurrence} from '../../frameworks/daggerheart/native-feature-catalog.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,k)=>v&&Object.keys(v).sort().join(',')===k;
const key=(q,a)=>'group-reaction-roll:'+hash([q,a]);
const normal=r=>({...r,status:'awaiting_notice'});
const odds=r=>({modifier:r.modifier,experience:r.experience,advantage:r.advantage,disadvantage:r.disadvantage});
// SRD 2.0 p. 48; Veiled City MODERN_EQUIPMENT.md, Spiritguard.
// Compulsory contextual flat modifiers use the same saved term-proof list as
// one-roll potion bonuses. The caller already verified the exact NPC feature.
export function groupReactionModifiers(sheet,feature,ref,potion=null){
 const context=groupFeaturePolicies[feature]?.reactionContext,passive=secondaryReactionBonus(sheet,context);
 const rows=potion?[potion]:[];
 if(passive)rows.push({id:'secondary-reaction:'+hash([ref,passive.feature]),revision:'1',stackKey:'secondary:'+passive.feature,kind:'flat',amount:passive.amount,evidenceHash:hash([passive,feature])});
 return rows;
}
export function groupReactionRollContent(r){
 return r.termProof.trait.name+' Reaction Roll, Difficulty '+r.difficulty+'. Modifier '+(r.modifier>=0?'+':'')+r.modifier+'.\nStakes: '+r.stakes+'\nSelect Roll when ready. No Hope, Fear or Critical Stress recovery is awarded for a Reaction Roll.';
}
// Same durable native notice/entropy engine, separate namespace. No ordinary
// action row, Fear interruption, manual faces, or metacurrency settlement.
export function createGroupReactionRolls({db,tx,encounter,readPcLife,readAction,readPlan,readActiveTrigger,readActivation,traitConsumables}){
 const rolls=createRollStore({db,transact:tx,family:'reaction',beforeNativeDraw:(c,_q,r,attempt)=>traitConsumables?.claim(c,r,attempt)});
 const sourceKey=ref=>'group-reaction-owner-source:'+hash(ref);
 const sourceRow=(c,ref)=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,sourceKey(ref));return row?JSON.parse(row.data):null;};
 function ownerSource(c,ref){
  const row=sourceRow(c,ref);if(!row)return null;
  const r=rolls.readRequest(c,ref),notice=r&&rolls.readDelivery(c,r.noticeRef),dice=rolls.readResultForRequest(c,ref),attempt=rolls.readDiceAttempt(c,ref),choice=row.choice;
  if(!r||!notice||row.id!==sourceKey(ref)||row.kind!=='native_reaction_owner_source'||row.campaignId!==c||row.requestRef!==ref||!exact(choice,'actorId,campaignId,channelId,interactionId,noticeMessageId,ownerUserId,requestRef')||choice.campaignId!==c||choice.requestRef!==ref||choice.actorId!==r.actorId||choice.ownerUserId!==r.ownerUserId||choice.channelId!==r.channelId||choice.noticeMessageId!==notice.messageId||row.sourceRef!=='source:'+hash([c,choice.interactionId,r.actorId])||!id(row.sourceRevision)||row.bindingHash!==hash([choice,normal(r),notice,{sourceRef:row.sourceRef,sourceRevision:row.sourceRevision}])||attempt&&(attempt.interactionId!==choice.interactionId||attempt.interactionBindingHash!==row.bindingHash)||dice&&(dice.interactionId!==choice.interactionId||dice.interactionBindingHash!==row.bindingHash))throw new Error('Native reaction owner source ancestry requires reconciliation');
  return row;
 }
 function currentOwnerSource(c,r,choice,o){
  const source=o.readChoiceSource(choice.interactionId),proof=o.sourceAuthority.inspectReference(source?.id,source?.revision),origin=o.sourceAuthority.eventForReference(proof.id),message=o.readMessage(c,origin.messageId),control=o.sourceAuthority.inspectControl(proof);
  if(hash(proof)!==hash(source)||!o.sourceAuthority.revalidate(proof)||proof.campaign!==c||proof.scene!==r.sceneId||proof.principal!==r.ownerUserId||hash(proof.actors)!==hash([r.actorId])||hash(proof.recipients)!==hash([r.ownerUserId])||origin.messageId!==choice.interactionId||origin.userId!==r.ownerUserId||origin.actorId!==r.actorId||message?.origin!=='discord_component'||message.channelId!==r.channelId||message.text!=='Native owner reaction roll decision: roll'||proof.text!==message.text||control.role!=='owner'||control.kind!=='pc'||control.actorId!==r.actorId)throw new Error('Exact native affected-owner reaction component source required');
  return {sourceRef:proof.id,sourceRevision:proof.revision};
 }
 function terms(c,q,a,o){
  o.check();
  const trigger=readActiveTrigger(c,q),plan=trigger&&readPlan(c,trigger.request.planRef),paid=readActivation(c,q);
  if(!trigger||!plan||paid?.status!=='committed'||paid.effectsCommitted!==true||paid.triggerHash!==hash(trigger)||paid.planHash!==hash(plan)||trigger.planHash!==hash(plan)||hash(paid.cost)!==hash(plan.frame.cost)||paid.costReceipt?.fearBefore-paid.costReceipt?.fearAfter!==paid.cost.fear||paid.costReceipt?.stressAfter?.current-paid.costReceipt?.stressBefore?.current!==paid.cost.npc_stress||hash(readAction(c,q))!==hash(trigger.postHit?trigger.parentBefore:trigger.actionBefore))throw new Error('Current paid native reaction activation required');
  const t=plan.frame.targets.find(v=>v.actorId===a),notice=paid.notices.find(v=>v.actorId===a),s=plan.sceneId;
  if(!t||notice?.status!=='delivered'||notice.ownerUserId!==t.ownerUserId||!notice.response?.messageId)throw new Error('Exact affected owner reaction required');
  const actor=o.readActor(c,a),scene=o.readScene(c,s),life=readPcLife(c,a),sheet=o.readActorSnapshot(c,a),scope=encounter.readEncounter(c,s,o),npc=encounter.inspectEncounterNpc(c,s,trigger.npcId,o);
  const attendance=scene?.participants.filter(p=>p.actorId===a&&p.userId===t.ownerUserId);
  const source=o.gmSourceAuthority.inspectRecordedOrigin(plan.request.sourceRef,plan.request.sourceRevision),feature=inspectNativeFeatureOccurrence(plan.request.feature),rules=groupReactionRules(plan.request.feature);
  if(source.campaignId!==c||source.sceneId!==s||!source.actorIds.includes(npc.actorId)||feature.status!=='verified_source'||feature.feature.source_hash!==plan.frame.sourceHash||npc.profileHash!==plan.frame.profileHash||npc.hp.current<=0||scope?.id!==trigger.encounterId||!scope.actorIds.includes(a)||scene?.status!=='active'||(scene.authorityRevision??scene.revision)!==plan.frame.openingRevision||attendance?.length!==1||!['present','late','guest'].includes(attendance[0].presence)||(scene.participantRevisions?.[a]??scene.revision)!==t.attendanceRevision||actor?.kind!=='pc'||actor.status!=='active'||actor.ownerUserId!==t.ownerUserId||actor.controllerUserId!==t.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==t.controlRevision||!ordinaryPcLifeReady(life?.life)||hash(life)!==t.lifeHash||hash(sheet)!==t.sheetHash||hash(encounter.inspectEncounterRange(c,s,npc.actorId,a,o))!==hash(t.range)||hash(encounter.inspectEncounterAttackAccess(c,s,npc.actorId,a,o))!==hash(t.access))throw new Error('Current individual reaction evidence changed');
  const channel=o.readChannel(c,notice.channelId);
  if(channel?.id!==notice.channelId||channel.kind!=='private'||channel.sceneId!==s||channel.ownerUserId!==t.ownerUserId||channel.permissionsVerified!==true||hash(channel.recipientIds)!==hash([t.ownerUserId])||hash(channel)!==notice.channelHash)throw new Error('Current exact owner reaction channel required');
  if(trigger.postHit){
   const p=plan.frame.postHit,m=encounter.previewEffectMovement({campaignId:c,sceneId:s,moverId:a,anchorId:trigger.npcId,forcedMovement:plan.request.postHit.forcedMovement},p.rule.movement,o,q,[],'group-reaction-effect:'+hash(key(q,a)),{attackRef:trigger.request.attackRef,feature:plan.request.feature});
   if(hash(m)!==hash(p.movement))throw Error('Current post-hit reaction movement geometry required');
  }
  const ref=key(q,a);
  const bonus=traitConsumables?.modifier(c,a,t.ownerUserId,t.controlRevision,rules.trait,ref,ref);
  const modifiers=groupReactionModifiers(sheet.data,plan.request.feature,ref,bonus);
  const material={version:1,actorId:a,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision,trait:{name:rules.trait,value:t.baseTrait},mandatoryRefs:modifiers.map(v=>v.id),modifiers,activationHash:hash(paid),targetHash:hash(t),sourceHash:plan.frame.sourceHash};
  return {id:ref,kind:'group_reaction_roll',campaignId:c,sceneId:s,actorId:a,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision,sourceRef:plan.request.sourceRef,sourceRevision:plan.request.sourceRevision,parentRef:q,channelId:channel.id,noticeRef:'reaction-notice:'+hash(ref),difficulty:rules.difficulty,stakes:groupFeatureStakes(plan.request.feature),modifier:t.baseTrait+modifiers.reduce((sum,v)=>sum+v.amount,0),experience:0,advantage:0,disadvantage:0,termProof:{...material,hash:hash(material)},status:'awaiting_notice'};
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
  ownerSource(c,ref); // Validate any saved component ancestry; older dice remain readable without acquiring new authority.
  const faces=[dice.hope,dice.fear];let i=0;const rolled=dualityRoll(odds(r),()=>faces[i++]),critical=rolled.duality==='Critical',success=critical||rolled.total>=r.difficulty;
  return {id:dice.id,kind:'group_reaction_result',requestRef:ref,actorId:r.actorId,ownerUserId:r.ownerUserId,hope:rolled.hope,fear:rolled.fear,total:rolled.total,difficulty:r.difficulty,critical,success,metacurrencyCommitted:false,effectsCommitted:false,publicationAuthority:false};
 }
 function generate(input,o){
  if(!exact(input,'campaignId,interactionId,requestRef')||!Object.values(input).every(id)||typeof o?.readChoice!=='function'||typeof o?.check!=='function')throw new Error('Closed native owner reaction choice required');
  const {campaignId:c,requestRef:ref,interactionId}=input,r=inspect(c,ref,o),notice=rolls.readDelivery(c,r.noticeRef),choice=o.readChoice(interactionId);
  if(!notice||!exact(choice,'actorId,campaignId,channelId,interactionId,noticeMessageId,ownerUserId,requestRef')||choice.interactionId!==interactionId||choice.campaignId!==c||choice.requestRef!==ref||choice.actorId!==r.actorId||choice.ownerUserId!==r.ownerUserId||choice.channelId!==r.channelId||choice.noticeMessageId!==notice.messageId)throw new Error('Exact observed private owner reaction choice required');
  if(typeof o.readChoiceSource!=='function')throw new Error('Authenticated native reaction component source required before entropy');
  const source=currentOwnerSource(c,r,choice,o);
  const bindingHash=hash([choice,normal(r),notice,source]);
  const old=ownerSource(c,ref);
  if(old&&old.bindingHash!==bindingHash)throw new Error('Immutable reaction owner source conflict');
  if(!old){
   if(rolls.readDiceAttempt(c,ref)||rolls.readResultForRequest(c,ref))throw new Error('Historical reaction cannot acquire a new owner source');
   const row={id:sourceKey(ref),kind:'native_reaction_owner_source',campaignId:c,requestRef:ref,choice,...source,bindingHash};
   tx(()=>{o.check();if(hash(normal(inspect(c,ref,o)))!==hash(normal(r))||hash(o.readChoice(interactionId))!==hash(choice)||hash(currentOwnerSource(c,r,choice,o))!==hash(source))throw new Error('Reaction owner component source changed');},()=>{
    const prior=ownerSource(c,ref);
    if(prior){if(hash(prior)!==hash(row))throw new Error('Immutable reaction owner source conflict');return;}
    if(rolls.readDiceAttempt(c,ref))throw new Error('Historical reaction cannot acquire a new owner source');
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
   });
  }
  rolls.generateOwnerRoll(c,ref,{interactionId,ownerUserId:r.ownerUserId,bindingHash},{rng:o.rng??d,check(){if(hash(normal(inspect(c,ref,o)))!==hash(normal(r))||hash(o.readChoice(interactionId))!==hash(choice)||hash(rolls.readDelivery(c,r.noticeRef))!==hash(notice)||hash(currentOwnerSource(c,r,choice,o))!==hash(source)||ownerSource(c,ref)?.bindingHash!==bindingHash)throw new Error('Native reaction choice changed');}});
  return result(c,ref);
 }
 return Object.freeze({prepareGroupReactionRollRequest:prepare,inspectGroupReactionRollRequest:inspect,readGroupReactionRollRequest:rolls.readRequest,readGroupReactionRollPublication:rolls.readNoticePublication,readGroupReactionRollDelivery:rolls.readDelivery,readGroupReactionRollAttempt:rolls.readDiceAttempt,readGroupReactionRollResult:result,readGroupReactionOwnerSource:ownerSource,claimGroupReactionRollNotice:claim,recordGroupReactionRollResponse:(c,ref,attempt,response,o)=>checked(c,ref,o,(_r,opts)=>rolls.recordNoticeResponse(c,ref,attempt,response,opts)),acknowledgeGroupReactionRollNotice:acknowledge,generateGroupReactionRoll:generate});
}
