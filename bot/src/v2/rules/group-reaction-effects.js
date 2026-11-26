import {verifyOwnerRolledEffect} from './owner-rolled-effect.js';
import {inspectOwnerNoRoll} from './owner-no-roll-adjudication.js';
import {createHash} from 'node:crypto';
import {groupFeatureOutcome} from './group-feature-outcomes.js';
import {groupReactionOptions,groupFeaturePolicies} from './group-feature-rules.js';
import {imposedStressOutcome} from './pc-resources.js';
import {inspectOwnerReceiptSource} from './owner-receipt-source.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const decode=r=>r?JSON.parse(r.data):null;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,k)=>v&&Object.keys(v).sort().join(',')===k;
const childKey=(q,a)=>'group-reaction-roll:'+hash([q,a]);
const effectKey=ref=>'group-reaction-effect:'+hash(ref);
const terminalKey=q=>'group-reaction-terminal:'+hash(q);
export const groupReactionChoiceText=(ref,resultRef,choice)=>'Reaction '+ref+' '+resultRef+': '+choice;
// Source-owned consequence arithmetic; choice, dice and life are verified
// separately. A final HP needs a qualified victim-owned death cause, not a
// fabricated origin copied from the triggering PC.
function outcome(feature,result,choice,before){
 const plan=groupFeatureOutcome(feature,{success:result.success,critical:result.critical,choice});
 if(plan.required_choice&&!groupReactionOptions(feature).includes(choice)||!plan.required_choice&&choice!==null)throw new Error('Exact owner reaction consequence choice required');
 if(plan.hope||plan.stress>1||choice==='command')throw new Error('Reaction consequence family requires native implementation');
 const stress=plan.stress?imposedStressOutcome({stress:before.life.stress,hp:before.defenses.hp}):null;

 const after={...before,life:stress?.stressMarked?{...before.life,stress:stress.stress,revision:before.life.revision+1}:before.life,defenses:stress?.hpMarked?{...before.defenses,hp:stress.hp,revision:before.defenses.revision+1}:before.defenses};
 return {plan,stress,after};
}
export function createGroupReactionEffects({db,tx,readPcLife,readAction,readPlan,readActiveTrigger,readActivation,reactions,actionRolls,recordFinalHpEligibility,readDeathOutcome}){
 const event=(c,k)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,k));
 const put=(c,r)=>db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,r.id,JSON.stringify(r));
 const read=(c,ref)=>event(c,effectKey(ref));
 const terminal=(c,q)=>event(c,terminalKey(q));
 function ancestry(c,q){
  const trigger=readActiveTrigger(c,q),plan=trigger&&readPlan(c,trigger.request.planRef),paid=readActivation(c,q);
  if(!trigger||!plan||paid?.status!=='committed'||paid.triggerHash!==hash(trigger)||paid.planHash!==hash(plan)||trigger.planHash!==hash(plan)||paid.effectsCommitted!==true||hash(paid.cost)!==hash(plan.frame.cost)||paid.spotlight?.actorId!==trigger.npcId||paid.spotlight.encounterId!==trigger.encounterId||!Number.isSafeInteger(paid.spotlight.count)||paid.spotlight.count<1)throw new Error('Exact committed native reaction activation required');
  return {trigger,plan,paid};
 }
 function choiceProof(c,r,result,source,o){
  if(!source||!o.sourceAuthority.revalidate(source)||source.campaign!==c||source.scene!==r.sceneId||source.principal!==r.ownerUserId||hash(source.actors)!==hash([r.actorId])||hash(source.recipients)!==hash([r.ownerUserId]))throw new Error('Current private affected-owner reaction choice required');
  const control=o.sourceAuthority.inspectControl(source),origin=o.sourceAuthority.eventForReference(source.id),message=o.readMessage(c,origin.messageId),channel=o.readChannel(c,r.channelId);
  const {plan}=ancestry(c,r.parentRef),options=groupReactionOptions(plan.request.feature),choice=options.find(v=>source.text===groupReactionChoiceText(r.id,result.id,v));
  if(control.role!=='owner'||control.kind!=='pc'||control.actorId!==r.actorId||!choice||message?.channelId!==r.channelId||channel?.ownerUserId!==r.ownerUserId||message.text!==source.text)throw new Error('Exact authored reaction consequence choice required');
  return {choice,sourceRef:source.id,sourceRevision:source.revision,resultHash:hash(result)};
 }
 function conditionFor(c,r,base,plan){
  if(!plan.condition)return null;
  const policy=groupFeaturePolicies[base.plan.request.feature];
  if(!policy.condition||!['next_spotlight','until_cleared'].includes(policy.expiry))throw new Error('Qualified reaction condition duration required');
  return {id:'pc-reaction-condition:'+hash(r.id),kind:'native_pc_reaction_condition',campaignId:c,sceneId:r.sceneId,actorId:r.actorId,ownerUserId:r.ownerUserId,npcId:base.trigger.npcId,encounterId:base.trigger.encounterId,condition:policy.condition,expiry:policy.expiry,...(policy.maxMovement?{maxMovement:policy.maxMovement}:{}),castSpotlight:base.paid.spotlight.count,effectRef:effectKey(r.id),requestRef:r.id};
 }
 function deathCause(c,r,receipt,owner){
  if(!receipt.stress?.deathChoiceRequired)return null;
  if(!owner||owner.requestRef!==r.id||owner.choice.actorId!==r.actorId||owner.choice.ownerUserId!==r.ownerUserId)throw new Error('Reaction final HP requires qualified owner death cause; no effect committed');
  const ref=receipt.id;
  return {id:'incoming-damage:'+ref,kind:'reaction_stress_overflow',requestRef:r.id,reactionEffectRef:ref,reactionEffectHash:hash(receipt),ownerSourceHash:hash(owner),attack:{id:ref,campaignId:c,sceneId:r.sceneId,actorId:r.actorId,ownerUserId:r.ownerUserId,controlRevision:r.controlRevision,sourceRef:owner.sourceRef,sourceRevision:owner.sourceRevision},before:receipt.before.defenses,after:receipt.after.defenses,outcome:{hpMarks:1,deathChoiceRequired:true,effectsCommitted:true}};
 }
 function verifyDeathCause(c,r,receipt){
  const cause=deathCause(c,r,receipt,reactions.readGroupReactionOwnerSource(c,r.id));
  if(!cause)return null;
  const eligible=event(c,'incoming-death:'+receipt.id),a=cause.attack,expected={id:'incoming-death:'+receipt.id,status:'awaiting_owner',campaignId:c,sceneId:a.sceneId,actorId:a.actorId,ownerUserId:a.ownerUserId,controlRevision:a.controlRevision,causeRef:cause.id,sourceRef:a.sourceRef,sourceRevision:a.sourceRevision};
  if(receipt.deathRequestRef!==expected.id||hash(event(c,cause.id))!==hash(cause)||hash(eligible)!==hash(expected))throw new Error('Native reaction final-HP ancestry requires reconciliation');
  return cause;
 }
 function readDeathCause(c,ref){
  const raw=event(c,'incoming-damage:'+ref);
  if(!raw)return null;
  const receipt=inspectHistorical(c,raw.requestRef),r=reactions.readGroupReactionRollRequest(c,raw.requestRef);
  if(!receipt||receipt.id!==ref||!r||!receipt.stress?.deathChoiceRequired)throw new Error('Native reaction final-HP ancestry requires reconciliation');
  return verifyDeathCause(c,r,receipt);
 }
 function inspectHistorical(c,ref){
  const receipt=read(c,ref);
  if(!receipt)return null;
  const r=reactions.readGroupReactionRollRequest(c,ref),result=reactions.readGroupReactionRollResult(c,ref),base=r&&ancestry(c,r.parentRef);
  if(!r||!result||!base||receipt.kind!=='native_group_reaction_effect'||receipt.id!==effectKey(ref)||receipt.campaignId!==c||receipt.requestRef!==ref||receipt.parentRef!==r.parentRef||receipt.actorId!==r.actorId||receipt.ownerUserId!==r.ownerUserId||r.termProof.activationHash!==hash(base.paid)||r.termProof.targetHash!==hash(base.plan.frame.targets.find(t=>t.actorId===r.actorId))||receipt.originHash!==hash([base,r,result])||receipt.effectsCommitted!==true||receipt.publicationAuthority!==false||receipt.before?.life?.actorId!==r.actorId||receipt.before.life.ownerUserId!==r.ownerUserId||receipt.before.life.controlRevision!==r.controlRevision||hash(receipt.before)!==base.plan.frame.targets.find(t=>t.actorId===r.actorId)?.lifeHash)throw new Error('Native reaction consequence ancestry requires reconciliation');
  const derived=outcome(base.plan.request.feature,result,receipt.choice?.choice??null,receipt.before);
  if(receipt.choice&&(!id(receipt.choice.sourceRef)||!id(receipt.choice.sourceRevision)||receipt.choice.resultHash!==hash(result))||hash(derived.after)!==hash(receipt.after)||hash(derived.plan)!==hash(receipt.plan)||hash(derived.stress)!==hash(receipt.stress)||hash(conditionFor(c,r,base,derived.plan))!==hash(receipt.condition)||receipt.condition&&hash(event(c,receipt.condition.id))!==hash(receipt.condition))throw new Error('Native reaction consequence history changed');
  verifyDeathCause(c,r,receipt);
  return receipt;
 }
 // Release a native until-cleared condition only on its own resolved owner
 // interaction. The original imposition receipt remains immutable.
 const noRollKey=(c,source)=>'pc-no-roll:'+hash([c,source]);
 const clearKey=ref=>'pc-reaction-clear:'+hash(ref);
 function readClear(c,condition){
  const pointer=event(c,clearKey(condition.id));if(!pointer)return null;
  const row=event(c,pointer.receiptRef),r=row?.request;
  if(!row||row.kind!=='native_pc_condition_clear'||row.id!==noRollKey(c,r?.sourceRef)||row.campaignId!==c||row.actorId!==condition.actorId||row.ownerUserId!==condition.ownerUserId||row.sceneId!==condition.sceneId||condition.expiry!=='until_cleared'||r?.conditionRef!==condition.id||r.campaignId!==c||r.actorId!==condition.actorId||r.sceneId!==condition.sceneId||!verifyOwnerRolledEffect(db,row)||row.requestHash!==hash(r)||row.conditionHash!==hash(condition)||row.effectsCommitted!==true||hash(pointer)!==hash({receiptRef:row.id,receiptHash:hash(row)}))throw new Error('Native condition release ancestry requires reconciliation');
  return row;
 }
 function clearCondition(input,o,preview=false,rollContext=null){
  if(!exact(input,'actorId,campaignId,conditionRef,gmSourceRef,gmSourceRevision,resolution,sceneId,sourceRef,sourceRevision')||!Object.values(input).every(id)||typeof o?.check!=='function')throw new Error('Closed native condition recovery adjudication required');
  const r=structuredClone(input),signature=hash(r),c=r.campaignId,a=r.actorId,ref=noRollKey(c,r.sourceRef);let before,saved;
  function authorize(){if(hash(input)!==signature)throw new Error('Native condition recovery changed');return inspectOwnerNoRoll(r,o,readPcLife,{preview,rolled:!!rollContext?.proof});}
  function capture(){
   const auth=authorize(),condition=event(c,r.conditionRef),effect=condition&&inspectHistorical(c,condition.requestRef);
   if(condition?.kind!=='native_pc_reaction_condition'||condition.actorId!==a||condition.ownerUserId!==auth.source.principal||condition.sceneId!==r.sceneId||condition.expiry!=='until_cleared'||hash(effect?.condition)!==hash(condition)||!inspectCompletion(c,effect.parentRef)||effect.before.life.controlRevision!==auth.actor.controlRevision)throw new Error('Current owned clearable reaction condition required');
   const old=readClear(c,condition);if(old)throw new Error('Native condition already cleared');
   if(db.prepare("SELECT 1 FROM vk3_actions WHERE campaign=? AND json_extract(data,'$.actorId')=? AND id<>? AND ((json_extract(data,'$.sourceRef')=? AND (json_extract(data,'$.status')<>'cancelled' OR ?=0 OR NOT EXISTS (SELECT 1 FROM vk3_action_events e WHERE e.campaign=vk3_actions.campaign AND json_extract(e.data,'$.kind')='native_owner_roll_withdrawal' AND json_extract(e.data,'$.requestRef')=vk3_actions.id) OR NOT EXISTS (SELECT 1 FROM vk3_action_events e WHERE e.campaign=vk3_actions.campaign AND json_extract(e.data,'$.kind')='native_owner_action_roll_binding' AND json_extract(e.data,'$.requestRef')=vk3_actions.id))) OR json_extract(data,'$.status') IN ('pending','awaiting_notice','awaiting_player_roll','ready_to_resolve','awaiting_consequence')) LIMIT 1").get(c,a,rollContext?.requestRef??"",r.sourceRef,Number(r.resolution==="requires_roll")))throw new Error('Native owner action requires settlement before condition recovery');
   return {auth,condition,effect};
  }
  const check=()=>{
   o.check();
   if(saved){if(hash(authorize())!==hash(before.auth)||hash(inspectHistorical(c,before.condition.requestRef))!==hash(before.effect)||hash(readClear(c,before.condition))!==hash(saved))throw new Error('Native condition recovery authority changed');}
   else if(before&&hash(capture())!==hash(before))throw new Error('Native condition recovery frame changed');
  };
  return tx(check,()=>{
   authorize();const prior=event(c,ref);
   if(prior){if(r.resolution==='requires_roll')throw Error('Owner declaration already resolved');const condition=event(c,r.conditionRef);if(prior.kind!=='native_pc_condition_clear'||prior.requestHash!==signature||hash(prior.request)!==signature||!condition||hash(readClear(c,condition))!==hash(prior))throw new Error('Native no-roll declaration already resolved');return prior;}
   before=capture();
   saved={id:ref,kind:'native_pc_condition_clear',campaignId:c,sceneId:r.sceneId,actorId:a,ownerUserId:before.auth.source.principal,request:r,requestHash:signature,conditionHash:hash(before.condition),...(rollContext?.proof?{rollProof:rollContext.proof}:{}),effectsCommitted:true,publicationAuthority:false};
   if(preview){const result={...saved,status:'preview',effectsCommitted:false};saved=null;return result;}
   if(!verifyOwnerRolledEffect(db,saved))throw Error('Exact successful native rolled condition evidence required');
   put(c,saved);db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,clearKey(r.conditionRef),JSON.stringify({receiptRef:ref,receiptHash:hash(saved)}));return saved;
  });
 }
 function window(c,a){
  if(!id(c)||!id(a))throw new Error('Native PC reaction condition actor required');
  const rows=db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_pc_reaction_condition' AND json_extract(data,'$.actorId')=? ORDER BY source LIMIT 257").all(c,a).map(decode);
  if(rows.length>256)throw new Error('Native reaction condition window requires reconciliation');
  return {family:'native_pc_reaction_condition',complete:true,conditions:rows.map(row=>{
   const receipt=inspectHistorical(c,row.requestRef);
   if(!receipt||hash(receipt.condition)!==hash(row))throw new Error('Exact native PC reaction condition ancestry required');
   let status='active';
   if(row.expiry==='next_spotlight'){
    const count=actionRolls.readSpotlightCount(c,row.encounterId,row.npcId);
    if(count?.kind!=='spotlight_count'||count.campaignId!==c||count.sceneId!==row.sceneId||count.actorId!==row.npcId||count.encounterId!==row.encounterId||!Number.isSafeInteger(count.count)||count.count<row.castSpotlight)throw new Error('Native reaction condition spotlight ancestry required');
    if(count.count>row.castSpotlight)status='expired';
   }
   const cleared=readClear(c,row);if(cleared)status='cleared';
   return {...row,status,...(cleared?{clearRef:cleared.id}:{})};
  })};
 }
 function settle(input,o){
  if(!exact(input,'campaignId,choiceSourceRef,choiceSourceRevision,requestRef')||![input.campaignId,input.requestRef].every(id)||!(input.choiceSourceRef===null&&input.choiceSourceRevision===null||id(input.choiceSourceRef)&&id(input.choiceSourceRevision))||typeof o?.check!=='function')throw new Error('Closed native reaction consequence request required');
  const {campaignId:c,requestRef:ref}=input,signature=hash(input);
  let saved,before,choice,material;
  function inspect(){
   o.check();
   if(hash(input)!==signature)throw new Error('Reaction settlement input changed');
   const r=reactions.inspectGroupReactionRollRequest(c,ref,o),result=reactions.readGroupReactionRollResult(c,ref),base=ancestry(c,r.parentRef);
   if(!result)throw new Error('Actual owner reaction dice required; silence is pending');
   const state=readPcLife(c,r.actorId);
   const ownerChoice=input.choiceSourceRef===null?null:choiceProof(c,r,result,o.sourceAuthority.inspectReference(input.choiceSourceRef,input.choiceSourceRevision),o);
   return {r,result,base,state,ownerChoice};
  }
  const check=()=>{
   o.check();if(hash(input)!==signature)throw new Error('Reaction settlement changed');
   if(saved){
    if(hash(inspectHistorical(c,ref))!==hash(saved)||hash(readPcLife(c,saved.actorId))!==hash(saved.after))throw new Error('Reaction effect changed during commit');
    if(saved.deathRequestRef){const owner=reactions.readGroupReactionOwnerSource(c,ref);inspectOwnerReceiptSource(o.sourceAuthority,owner,{campaignId:c,sceneId:material.r.sceneId,actorId:saved.actorId,ownerUserId:saved.ownerUserId},{privateAudience:true});}
    if(choice&&hash(choiceProof(c,material.r,material.result,o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision),o))!==hash(choice))throw new Error('Reaction owner choice changed');
    // Recheck current authority without comparing pre-effect resource snapshots.
    const actor=o.readActor(c,saved.actorId),scene=o.readScene(c,material.r.sceneId),channel=o.readChannel(c,material.r.channelId),target=material.base.plan.frame.targets.find(t=>t.actorId===saved.actorId);
    if(actor?.kind!=='pc'||actor.status!=='active'||actor.controlRole!=='owner'||actor.sceneId!==material.r.sceneId||actor.ownerUserId!==saved.ownerUserId||actor.controllerUserId!==saved.ownerUserId||actor.controlRevision!==target.controlRevision||scene?.status!=='active'||(scene.authorityRevision??scene.revision)!==material.base.plan.frame.openingRevision||(scene.participantRevisions?.[actor.id]??scene.revision)!==target.attendanceRevision||!scene.participants.some(p=>p.actorId===saved.actorId&&p.userId===saved.ownerUserId&&['present','late','guest'].includes(p.presence))||hash(channel)!==material.base.paid.notices.find(n=>n.actorId===saved.actorId)?.channelHash||channel?.kind!=='private'||channel.ownerUserId!==saved.ownerUserId||channel.permissionsVerified!==true||hash(channel.recipientIds)!==hash([saved.ownerUserId]))throw new Error('Reaction owner authority changed during commit');
   }else if(material&&hash(inspect())!==hash(material))throw new Error('Reaction consequence evidence changed');
  };
  return tx(check,()=>{
   const prior=inspectHistorical(c,ref);
   if(prior){if((prior.choice?.sourceRef??null)!==input.choiceSourceRef||(prior.choice?.sourceRevision??null)!==input.choiceSourceRevision)throw new Error('Immutable reaction consequence replay conflict');return prior;}
   material=inspect();const {r,result,base,state,ownerChoice}=material;
   before=state;choice=ownerChoice;
   const candidate=groupFeatureOutcome(base.plan.request.feature,{success:result.success,critical:result.critical});
   if(candidate.required_choice&&!choice)return {status:'awaiting_owner_choice',requestRef:ref,options:groupReactionOptions(base.plan.request.feature),effectsCommitted:false,publicationAuthority:false};
   const derived=outcome(base.plan.request.feature,result,choice?.choice??null,before),condition=conditionFor(c,r,base,derived.plan);
   const owner=derived.stress?.deathChoiceRequired?reactions.readGroupReactionOwnerSource(c,ref):null;
   if(derived.stress?.deathChoiceRequired){if(!owner)throw new Error('Reaction final HP requires qualified owner death cause; no effect committed');inspectOwnerReceiptSource(o.sourceAuthority,owner,{campaignId:c,sceneId:r.sceneId,actorId:r.actorId,ownerUserId:r.ownerUserId},{privateAudience:true});}
   check();
   saved={id:effectKey(ref),kind:'native_group_reaction_effect',campaignId:c,requestRef:ref,parentRef:r.parentRef,actorId:r.actorId,ownerUserId:r.ownerUserId,originHash:hash([base,r,result]),choice,plan:derived.plan,stress:derived.stress,before,after:derived.after,condition,...(derived.stress?.deathChoiceRequired?{deathRequestRef:'incoming-death:'+effectKey(ref)}:{}),effectsCommitted:true,publicationAuthority:false};
   if(derived.stress?.stressMarked)db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(saved.after.life),c,r.actorId);
   if(derived.stress?.hpMarked)db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(saved.after.defenses),c,r.actorId);
   if(condition)put(c,condition);put(c,saved);
   if(derived.stress?.deathChoiceRequired){
    const cause=deathCause(c,r,saved,owner);put(c,cause);recordFinalHpEligibility(c,saved.id,cause);
   }
   return saved;
  });
 }
 function capture(c,q){
   const base=ancestry(c,q);
   const children=base.plan.frame.targets.map(t=>{
    const ref=childKey(q,t.actorId),effect=inspectHistorical(c,ref);
    if(!effect)return {ref,status:'pending'};
    if(effect.deathRequestRef){
     const death=readDeathOutcome(c,effect.id);
     if(!death||death.status!=='resolved')return {ref,status:'awaiting_death'};
     if(death.requestRef!==effect.deathRequestRef||death.causeRef!=='incoming-damage:'+effect.id||death.effectsCommitted!==true||death.after?.life?.actorId!==effect.actorId||death.after.life.ownerUserId!==effect.ownerUserId||death.after.life.controlRevision!==effect.before.life.controlRevision)throw new Error('Exact resolved reaction death dependency required');
     return {ref,status:'settled',effectHash:hash(effect),deathHash:hash(death)};
    }
    return {ref,status:'settled',effectHash:hash(effect)};
   });
   return {base,children};
  }
 // Only announced owner-specific dependencies may enter conversational context.
 // No parent locator, peer count, hidden feature identity, dice or GM source.
 function pending(c,owner,s,a,channelId,controlRevision,channelHash){
  if(![c,owner,s,a,channelId,controlRevision].every(id)||typeof channelHash!=='string'||!/^[a-f0-9]{64}$/.test(channelHash))throw new Error('Exact native reaction owner scope required');
  const rows=db.prepare("SELECT e.data FROM vk3_action_events e JOIN vk3_actions p ON p.campaign=e.campaign AND p.id=json_extract(e.data,'$.requestRef') WHERE e.campaign=? AND json_extract(e.data,'$.kind')='native_group_reaction_activation' AND json_extract(e.data,'$.sceneId')=? AND json_extract(e.data,'$.status') IN ('reserved','committed') AND json_extract(p.data,'$.status')='awaiting_consequence' AND EXISTS (SELECT 1 FROM json_each(e.data,'$.notices') n WHERE json_extract(n.value,'$.actorId')=? AND json_extract(n.value,'$.ownerUserId')=? AND json_extract(n.value,'$.channelId')=? AND json_extract(n.value,'$.status')='delivered') ORDER BY e.source LIMIT 33").all(c,s,a,owner,channelId).map(decode);
  if(rows.length>32)throw new Error('Native owner reaction dependency window requires reconciliation');
  const result=[];
  for(const row of rows){
   const q=row.requestRef,t=readActiveTrigger(c,q),plan=t&&readPlan(c,t.request.planRef),target=plan?.frame.targets.find(v=>v.actorId===a&&v.ownerUserId===owner),notices=row.notices.filter(n=>n.actorId===a&&n.ownerUserId===owner);
   if(!target||notices.length!==1||row.id!=='group-reaction-activation:'+hash(q)||row.triggerHash!==hash(t)||row.planHash!==hash(plan)||t.planHash!==hash(plan)||hash(readAction(c,q))!==hash(t.actionBefore))throw new Error('Exact native owner reaction dependency ancestry required');
   const n=notices[0];
   if(target.controlRevision!==controlRevision||n.channelHash!==channelHash)continue;
   const announcement={campaignId:c,requestRef:q,actorId:a,attemptId:n.attemptId,channelId,ownerUserId:owner,messageId:n.response?.messageId,content:n.content,audienceFingerprint:n.audienceFingerprint};
   if(!id(n.attemptId)||!id(n.response?.messageId)||n.status!=='delivered'||hash(announcement)!==n.noticeHash)throw new Error('Exact private reaction announcement history required');
   const ref=childKey(q,a);
   let status='awaiting_activation',entropyStatus='not_claimed',deathRequestRef=null;
   if(row.status==='committed'){
    ancestry(c,q);
    const r=reactions.readGroupReactionRollRequest(c,ref),effect=inspectHistorical(c,ref);
    if(effect){
     if(!effect.deathRequestRef||readDeathOutcome(c,effect.id)?.status==='resolved')continue;
     status='awaiting_death';entropyStatus='recorded';deathRequestRef=effect.deathRequestRef;
    }else if(!r)status='awaiting_terms';
    else{
     if(r.actorId!==a||r.ownerUserId!==owner||r.sceneId!==s||r.channelId!==channelId||r.controlRevision!==controlRevision||r.termProof.activationHash!==hash(row)||r.termProof.targetHash!==hash(target))throw new Error('Exact private reaction request ancestry required');
     const dice=reactions.readGroupReactionRollResult(c,ref),attempt=reactions.readGroupReactionRollAttempt(c,ref),delivery=reactions.readGroupReactionRollDelivery(c,r.noticeRef),publication=reactions.readGroupReactionRollPublication(c,ref);
     entropyStatus=dice?'recorded':attempt?.status??'not_claimed';
     if(dice){const outcome=groupFeatureOutcome(plan.request.feature,{success:dice.success,critical:dice.critical});status=outcome.required_choice?'awaiting_owner_choice':'awaiting_effect';}
     else if(attempt)status='entropy_held';
     else if(delivery)status='awaiting_player_roll';
     else status=publication?'awaiting_notice_reconciliation':'awaiting_notice';
    }
   }
   result.push({requestRef:ref,status,entropyStatus,...(deathRequestRef?{deathRequestRef}:{})});
  }
  return result;
 }
 function inspectCompletion(c,q){
  const saved=terminal(c,q);if(!saved)return null;
  const frame=capture(c,q),a=frame.base.trigger.actionBefore,expected={id:terminalKey(q),kind:'native_group_reaction_terminal',campaignId:c,requestRef:q,originHash:hash(frame),children:frame.children,actionBefore:a,actionAfter:{...a,status:'resolved',revision:a.revision+1,groupReactionConsequenceRef:terminalKey(q)},effectsCommitted:true,allActionConsequencesCommitted:true,publicationAuthority:false};
  if(frame.children.some(ch=>ch.status!=='settled')||hash(saved)!==hash(expected)||hash(readAction(c,q))!==hash(expected.actionAfter))throw new Error('Exact native group completion history required');
  return saved;
 }
 function complete(input,o){
  if(!exact(input,'campaignId,requestRef')||!Object.values(input).every(id)||typeof o?.check!=='function')throw new Error('Closed native group completion required');
  const {campaignId:c,requestRef:q}=input;let saved,frame;
  const check=()=>{o.check();if(frame&&hash(capture(c,q))!==hash(frame))throw new Error('Group terminal dependencies changed');if(saved&&(hash(terminal(c,q))!==hash(saved)||hash(readAction(c,q))!==hash(saved.actionAfter)))throw new Error('Group completion changed');};
  return tx(check,()=>{
   frame=capture(c,q);const prior=terminal(c,q);
   if(prior)return inspectCompletion(c,q);
   if(frame.children.some(ch=>ch.status!=='settled'))return {status:'awaiting_reactions',effectsCommitted:false,publicationAuthority:false};
   const a=readAction(c,q);
   if(hash(a)!==hash(frame.base.trigger.actionBefore))throw new Error('Exact unresolved parent action required');
   saved={id:terminalKey(q),kind:'native_group_reaction_terminal',campaignId:c,requestRef:q,originHash:hash(frame),children:frame.children,actionBefore:a,actionAfter:{...a,status:'resolved',revision:a.revision+1,groupReactionConsequenceRef:terminalKey(q)},effectsCommitted:true,allActionConsequencesCommitted:true,publicationAuthority:false};
   put(c,saved);db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(saved.actionAfter),c,q);return saved;
  });
 }
 return Object.freeze({settleGroupReactionEffect:settle,readGroupReactionEffect:inspectHistorical,readGroupReactionDeathCause:readDeathCause,readNativePcReactionConditionWindow:window,commitNativePcConditionClear:(r,o)=>clearCondition(r,o),previewNativePcConditionClear:(r,o)=>clearCondition(r,o,true),resolvePlannedCondition:clearCondition,completeGroupReaction:complete,readGroupReactionCompletion:inspectCompletion,pendingGroupReactionMetadata:pending});
}
