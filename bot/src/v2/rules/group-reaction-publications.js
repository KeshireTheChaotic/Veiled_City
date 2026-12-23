// Rule reference (native audit):
// SRD 2.0 p. 48: reaction rolls
// pp. 50-52: Stress, range, conditions
// p. 94: adversary features. Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: All Lanes Stop, Flashbang, Command the Blood, Null Foam
// errata (native-house-errata.json) HR06 v1, HR07 v1, HR17 v2 (interpretation, not blanket support).
import {createHash,randomUUID} from 'node:crypto';
import {groupReactionOptions} from './group-feature-rules.js';
import {groupFeatureOutcome} from './group-feature-outcomes.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const exact=(v,k)=>v&&Object.keys(v).sort().join(',')===k;
const key=(ref,stage)=>'reaction-owner-publication:'+hash([ref,stage]);
const stages=['choice','outcome'];
export function groupReactionOwnerContent(result,effect,options){
 const lines=['Reaction Roll: Hope die '+result.hope+' | Fear die '+result.fear+'. Total '+result.total+' vs Difficulty '+result.difficulty+' - '+(result.critical?'Critical success':result.success?'Success':'Failure')+'.'];
 if(options.length)lines.push('Choose your consequence: become Vulnerable or mark 1 Stress. No choice is assumed.');
 else {
  if(effect.forcedMovement)lines.push(effect.forcedMovement.prevented?'Forced movement prevented.':'Forced movement: '+effect.forcedMovement.rule.travelDistance+' toward the '+effect.forcedMovement.rule.terrain+'.');
  if(effect.condition)lines.push(effect.condition.maxMovement?'This reaction applied a movement limit of '+effect.condition.maxMovement+' until the NPC next takes the spotlight.':'Condition applied: '+effect.condition.condition+'.'+(effect.condition.recovery?' Clear only when you '+effect.condition.recovery+'.':''));
  if(effect.stress?.stressMarked)lines.push('Stress marked: '+effect.stress.stressMarked+'.');
  if(effect.stress?.hpMarked)lines.push('HP marked: '+effect.stress.hpMarked+' (Stress overflow).');
  if(effect.stress?.stressVulnerable)lines.push('Stress was full after this reaction (Vulnerable).');
  if(!effect.condition&&!effect.stress?.stressMarked&&!effect.stress?.hpMarked)lines.push('No reaction consequence applied.');
  if(effect.deathRequestRef)lines.push('This reaction triggered a death move. If still pending, use /vc-player death-review request:'+effect.deathRequestRef+'.');
 }
 lines.push('No Hope or Fear awarded for this Reaction Roll.');
 return lines.join('\n');
}
// Native-only, fixed projection and durable send claim for either stage.
// Mechanical receipts do not by themselves authorize delivery.
export function createGroupReactionPublications({db,tx,reactions,effects,readPlan,readActiveTrigger,readActivation}){
 const read=(c,ref,stage)=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key(ref,stage));return row?JSON.parse(row.data):null;};
 const put=(c,row)=>db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
 function state(c,ref,stage,o){
  o.check();
  if(!id(c)||!id(ref)||!stages.includes(stage))throw new Error('Closed native reaction publication scope required');
  const r=reactions.readGroupReactionRollRequest(c,ref),result=reactions.readGroupReactionRollResult(c,ref),trigger=r&&readActiveTrigger(c,r.parentRef),plan=trigger&&readPlan(c,trigger.request.planRef),paid=r&&readActivation(c,r.parentRef);
  const t=plan?.frame.targets.find(v=>v.actorId===r.actorId),notice=paid?.notices.find(v=>v.actorId===r.actorId);
  if(!r||!result||!trigger||!t||paid?.status!=='committed'||paid.triggerHash!==hash(trigger)||paid.planHash!==hash(plan)||trigger.planHash!==hash(plan)||r.termProof.activationHash!==hash(paid)||r.termProof.targetHash!==hash(t)||notice?.status!=='delivered'||notice.ownerUserId!==r.ownerUserId)throw new Error('Exact recorded owner reaction required');
  const actor=o.readActor(c,r.actorId),scene=o.readScene(c,r.sceneId),channel=o.readChannel(c,r.channelId);
  if(actor?.kind!=='pc'||!['active','dead'].includes(actor.status)||actor.sceneId!==r.sceneId||actor.controlRole!=='owner'||actor.ownerUserId!==r.ownerUserId||actor.controllerUserId!==r.ownerUserId||actor.controlRevision!==r.controlRevision||scene?.status!=='active'||(scene.authorityRevision??scene.revision)!==plan.frame.openingRevision||(scene.participantRevisions?.[r.actorId]??scene.revision)!==t.attendanceRevision||!scene.participants.some(p=>p.actorId===r.actorId&&p.userId===r.ownerUserId&&['present','late','guest'].includes(p.presence))||channel?.kind!=='private'||channel.id!==r.channelId||channel.ownerUserId!==r.ownerUserId||channel.permissionsVerified!==true||hash(channel.recipientIds)!==hash([r.ownerUserId])||!channel.writerIds.includes(r.ownerUserId)||hash(channel)!==notice.channelHash)throw new Error('Current exact owner reaction publication route required');
  const effect=effects.readGroupReactionEffect(c,ref),candidate=groupFeatureOutcome(plan.request.feature,{success:result.success,critical:result.critical});
  const options=stage==='choice'&&candidate.required_choice?groupReactionOptions(plan.request.feature):[];
  if(stage==='choice'&&hash(options)!==hash(['vulnerable','stress'])||stage==='outcome'&&!effect)throw new Error('Exact reaction publication stage required');
  if(stage==='choice'&&!effect)reactions.inspectGroupReactionRollRequest(c,ref,o);
  const content=groupReactionOwnerContent(result,stage==='outcome'?effect:null,options);
  return {campaignId:c,requestRef:ref,stage,actorId:r.actorId,ownerUserId:r.ownerUserId,sceneId:r.sceneId,channelId:r.channelId,channelHash:hash(channel),resultRef:result.id,options,content,evidenceHash:hash([r,result,stage==='outcome'?effect:null]),settled:!!effect};
 }
 const material=s=>{const {settled,...rest}=s;return rest;};
 function verify(c,ref,stage,o){
  const s=state(c,ref,stage,o),row=read(c,ref,stage);
  if(row&&(row.id!==key(ref,stage)||row.kind!=='native_reaction_owner_publication'||hash(row.material)!==hash(material(s))||!id(row.attemptId)||!hex(row.audienceFingerprint)||!['delivering','delivered'].includes(row.status)||row.response&&!id(row.response.messageId)||row.status==='delivered'&&(!row.response||row.deliveryHash!==hash({campaignId:c,requestRef:ref,stage,channelId:s.channelId,messageId:row.response.messageId,content:s.content,options:s.options,audienceFingerprint:row.audienceFingerprint}))))throw new Error('Exact reaction publication ancestry required');
  return {s,row};
 }
 function claim(input,o){
  if(!exact(input,'audienceFingerprint,campaignId,requestRef,stage')||!hex(input.audienceFingerprint))throw new Error('Closed reaction publication claim required');
  const {campaignId:c,requestRef:ref,stage}=input;
  let saved;return tx(()=>{const {s,row}=verify(c,ref,stage,o);if(saved&&hash(saved)!==hash(row)||stage==='choice'&&s.settled)throw new Error('Reaction publication authority changed');},()=>{
   const {s,row}=verify(c,ref,stage,o);if(row||stage==='choice'&&s.settled)throw new Error('Reaction publication already attempted or settled; no resend');
   saved={id:key(ref,stage),kind:'native_reaction_owner_publication',material:material(s),attemptId:randomUUID(),audienceFingerprint:input.audienceFingerprint,status:'delivering',response:null};put(c,saved);return saved;
  });
 }
 // A known response ID is recorded even if current delivery authority was
 // revoked during send. It grants nothing until exact readback succeeds.
 function response(input,o){
  if(!exact(input,'attemptId,campaignId,messageId,requestRef,stage')||!Object.values(input).every(id)||!stages.includes(input.stage))throw new Error('Closed reaction publication response required');
  const {campaignId:c,requestRef:ref,stage}=input;
  return tx(o.check,()=>{const row=read(c,ref,stage);if(row?.id!==key(ref,stage)||row.kind!=='native_reaction_owner_publication'||row.material?.campaignId!==c||row.material.requestRef!==ref||row.material.stage!==stage||row.attemptId!==input.attemptId||!['delivering','delivered'].includes(row.status)||row.response&&row.response.messageId!==input.messageId)throw new Error('Exact reaction publication attempt required');
   if(row.response)return row;const next={...row,response:{messageId:input.messageId}};put(c,next);return next;
  });
 }
 function acknowledge(c,ref,stage,o){
  let saved;const inspect=()=>{const {s,row}=verify(c,ref,stage,o),proof=o.readNotice(c,ref,stage),expected={campaignId:c,requestRef:ref,stage,channelId:s.channelId,messageId:row?.response?.messageId,content:s.content,options:s.options,audienceFingerprint:row?.audienceFingerprint};if(!row?.response||hash(proof)!==hash(expected))throw new Error('Exact reaction publication readback required');return {row,proof};};
  return tx(()=>{const {row}=inspect();if(saved&&hash(saved)!==hash(row))throw new Error('Reaction publication changed');},()=>{const {row,proof}=inspect();saved={...row,status:'delivered',deliveryHash:hash(proof)};put(c,saved);return saved;});
 }
 return Object.freeze({inspectGroupReactionOwnerPublication:verify,claimGroupReactionOwnerPublication:claim,recordGroupReactionOwnerPublicationResponse:response,acknowledgeGroupReactionOwnerPublication:acknowledge});
}
