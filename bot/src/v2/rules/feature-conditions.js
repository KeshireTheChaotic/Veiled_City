import {createHash} from 'node:crypto';
import {domainFeatureOutcome,domainFeatureConditionPolicy,domainFeatureCompletionPlan} from './domain-feature-rules.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const decode=r=>r?JSON.parse(r.data):null;
const expiresOnIncomingSuccess=r=>r.duration?.until==='target_action_success_against_caster_or_ally';
const consequenceKey=q=>'feature-condition:'+hash(q);
/** Closed native feature consequences, not a state-patch port. The same native
 * connection owns use/entropy, roll settlement and condition history. */
export function createFeatureConditions({db,tx,featureUsage,rollStore,actionRolls,readAction}){
 const event=(c,key)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));
 const put=(c,key,data)=>db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,key,JSON.stringify(data));
 const consequence=(c,q)=>event(c,consequenceKey(q));
 function allyProof(value,c,scene,actor){
  if(!value||value.complete!==true||value.campaignId!==c||value.sceneId!==scene||value.actorId!==actor||![value.revision,value.sourceRef,value.sourceRevision].every(id)||!Array.isArray(value.actorRefs)||!Array.isArray(value.evidenceRefs)||value.actorRefs.length>256||value.evidenceRefs.length>256||[...value.actorRefs,...value.evidenceRefs].some(v=>!id(v))||new Set(value.actorRefs).size!==value.actorRefs.length||new Set(value.evidenceRefs).size!==value.evidenceRefs.length||value.actorRefs.length&&!value.evidenceRefs.length)throw new Error('Complete source-qualified caster ally context required');
  return {campaignId:c,sceneId:scene,actorId:actor,revision:value.revision,sourceRef:value.sourceRef,sourceRevision:value.sourceRevision,complete:true,actorRefs:[...value.actorRefs].sort(),evidenceRefs:[...value.evidenceRefs].sort()};
 }
 function original(c,q){
  return {binding:featureUsage.api.readFeatureUseBinding(c,q),use:featureUsage.api.readFeatureUseClaim(c,q),settlement:actionRolls.readActionRollSettlement(c,q),request:rollStore.readRequest(c,q),roll:rollStore.readResultForRequest(c,q),attempt:rollStore.readDiceAttempt(c,q)};
 }
 function inspectCondition(c,ref){
  const row=event(c,ref),r=row&&event(c,row.consequenceRef),o=r&&original(c,r.requestRef);
  const policy=o?.binding&&domainFeatureConditionPolicy(o.binding.feature,o.binding.input.locator.source_hash),branch=policy&&(o.settlement?.evidence.result.success?policy.success:policy.failure);
  if(!row||row.kind!=='native_npc_condition'||row.campaignId!==c||row.id!==ref||!r||r.kind!=='native_feature_condition'||r.id!==consequenceKey(r.requestRef)||r.feature!==o?.binding?.feature||r.sourceHash!==policy?.sourceHash||r.condition?.id!==ref||!o?.binding||!o.use||!o.settlement||!o.roll||!o.attempt||r.originHash!==hash(o)||o.binding.targetActorId!==row.targetActorId||o.binding.actorId!==row.casterActorId||o.use.requestRef!==r.requestRef||o.use.attemptRef!==o.attempt.id||o.attempt.status!=='recorded'||typeof o.settlement.evidence.result.success!=='boolean'||!branch?.condition||r.plan.feature!==o.binding.feature||r.plan.condition!==branch.condition||hash(r.plan.duration)!==hash(branch.duration??null)||r.plan.ruleHash!==o.binding.ruleHash||row.condition!==branch.condition||hash(row.duration)!==hash(branch.duration??null))throw new Error('Native condition consequence ancestry requires reconciliation');
  if(row.status==='active'){
   if(hash(row)!==hash(r.condition))throw new Error('Native active condition differs from committed consequence');
  }else if(row.status==='cleared'){
   const clear=event(c,row.clearRef),fear=clear&&decode(db.prepare('SELECT data FROM vk3_fear_reservations WHERE campaign=? AND request=?').get(c,clear.requestRef));
   const expected={...r.condition,status:'cleared',revision:2,clearRef:row.clearRef};
   const edge=fear?.incoming?.drawAttempt?.conditionContext?.conditions?.find(v=>v.ref===ref),terms=fear?.incoming?.terms;
   if(!expiresOnIncomingSuccess(row)||hash(row)!==hash(expected)||clear?.kind!=='native_condition_expiry'||clear.conditionRef!==ref||clear.conditionHash!==hash(r.condition)||!fear?.incoming?.result||clear.resultHash!==hash(fear.incoming.result)||fear.incoming.result.roll.success!==true||terms.npcId!==row.targetActorId||edge?.fingerprint!==hash(r.condition)||edge.eligible!==true)throw new Error('Native condition expiry ancestry requires reconciliation');
   if(terms.actorId!==row.casterActorId&&!allyProof(edge.allyProof,c,terms.sceneId,row.casterActorId).actorRefs.includes(terms.actorId))throw new Error('Native condition expiry ally source missing');
  }else throw new Error('Unknown native condition state');
  return structuredClone(row);
 }
 function window(c,actor){
  if(!id(c)||!id(actor))throw new Error('Native condition actor required');
  const rows=db.prepare("SELECT source FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_npc_condition' AND json_extract(data,'$.targetActorId')=? ORDER BY source LIMIT 257").all(c,actor);
  if(rows.length>256)throw new Error('Complete native condition window requires reconciliation');
  return {family:'native_npc_condition',complete:true,conditions:rows.map(r=>inspectCondition(c,r.source))};
 }
 function sourceCheck(source,input,options){
  if(typeof options?.check!=='function'||options.sourceAuthority?.revalidate(source)!==true||source.campaign!==input.campaignId||source.recipients.length!==1||source.recipients[0]!==source.principal)throw new Error('Current private feature owner source required');
  const control=options.sourceAuthority.inspectControl(source);
  if(control.role!=='owner'||control.kind!=='pc'||!source.actors.includes(control.actorId))throw new Error('Native feature PC owner required');
  options.check();return control;
 }
 function externalWindow(c,actor,options){
  if(typeof options.readHistoricalNpcConditionWindow!=='function')throw new Error('Complete historical NPC condition authority required');
  const w=options.readHistoricalNpcConditionWindow(c,actor);
  if(w?.family!=='native_mixed_condition'||w.complete!==true||!Array.isArray(w.conditions)||w.conditions.length!==w.refs?.length||w.conditions.some(r=>r.actor_key!==actor||r.data?.target?.kind!=='npc'||r.data.target.key!==actor))throw new Error('Complete ancestry-qualified historical NPC conditions required');
  return w;
 }
 function execute(source,input,options,preview=false,complete=false){
  if(!input||Object.keys(input).sort().join(',')!=='campaignId,expectedActionRevision,requestRef,rollRef'||![input.campaignId,input.requestRef,input.rollRef].every(id)||!Number.isSafeInteger(input.expectedActionRevision)||input.expectedActionRevision<1)throw new Error('Closed native feature consequence request required');
  const request=structuredClone(input),signature=hash(request);sourceCheck(source,request,options);
  let evidence,applied=false,committedReceipt=null;
  function inspect(){
   sourceCheck(source,request,options);if(hash(input)!==signature)throw new Error('Feature consequence input changed');
   const o=original(request.campaignId,request.requestRef),b=featureUsage.api.inspectFeatureUseBinding(request.campaignId,request.requestRef,{...options,check:()=>sourceCheck(source,request,options)}),a=readAction(request.campaignId,request.requestRef);
   if(!o.roll||o.roll.id!==request.rollRef||!o.attempt||o.attempt.status!=='recorded'||o.use?.attemptRef!==o.attempt.id||o.use.requestRef!==request.requestRef||o.settlement?.kind!=='action_roll_metacurrency'||o.settlement.request.rollRef!==request.rollRef||o.settlement.effectsCommitted!==true||o.settlement.consequencesCommitted!==false||a?.status!=='awaiting_consequence'||a.revision!==request.expectedActionRevision||a.featureConsequenceRef||a.sourceRef!==source.id||a.sourceRevision!==source.revision||a.actorId!==b.actorId||a.ownerUserId!==source.principal)throw new Error('Committed native owner roll, use and metacurrency before feature consequences required');
   const actor=options.readActorSnapshot(request.campaignId,b.actorId),result=options.ownerInspector.inspect(source,{requestRef:request.requestRef,rollRef:request.rollRef});
   if(hash(result)!==hash(o.settlement.evidence.result)||hash(b)!==hash(o.binding))throw new Error('Exact committed native feature outcome required');
   const plan=domainFeatureOutcome(options.catalog,{id:b.actorId,data:actor.data},b.input.locator,{success:result.success}),historical=externalWindow(request.campaignId,b.targetActorId,options),native=window(request.campaignId,b.targetActorId),target=options.adjudications.readTargetIdentity(request.campaignId,o.request.adjudicationRef);
   if(plan.ruleHash!==b.ruleHash||target?.targetActorId!==b.targetActorId)throw new Error('Implemented source-owned feature condition policy required');
   const already=historical.conditions.some(r=>r.status==='active'&&r.data.cause.condition===plan.condition)||native.conditions.some(r=>r.status==='active'&&r.condition===plan.condition);
   const hold=rollStore.readFearHold(request.campaignId,request.requestRef);
   let completion=null;
   if(complete){
    if(hold?.status==='held')throw new Error('Pending Fear interruption prevents action completion');
    completion=domainFeatureCompletionPlan(b.feature,b.input.locator.source_hash,result);
   }
   return {o,b,a,actor,target,plan,historical,native,already,hold,completion};
  }
  function current(){
   sourceCheck(source,request,options);if(hash(input)!==signature)throw new Error('Feature consequence input changed');
   if(!evidence)return;
   if(!applied){if(hash(inspect())!==hash(evidence))throw new Error('Native feature consequence evidence changed');}
   else if(hash(rollStore.readFearHold(request.campaignId,request.requestRef))!==hash(evidence.hold)||hash(original(request.campaignId,request.requestRef))!==hash(evidence.o)||hash(options.readActorSnapshot(request.campaignId,evidence.b.actorId))!==hash(evidence.actor)||hash(options.adjudications.readTargetIdentity(request.campaignId,evidence.o.request.adjudicationRef))!==hash(evidence.target)||hash(externalWindow(request.campaignId,evidence.b.targetActorId,options))!==hash(evidence.historical)||hash(consequence(request.campaignId,request.requestRef))!==hash(committedReceipt)||hash(readAction(request.campaignId,request.requestRef))!==hash(committedReceipt.actionAfter)||committedReceipt.condition&&hash(event(request.campaignId,committedReceipt.condition.id))!==hash(committedReceipt.condition))throw new Error('Native feature source changed during effect');
  }
  return tx(current,()=>{
   const prior=consequence(request.campaignId,request.requestRef);
   if(prior){if(hash(prior.request)!==signature||prior.sourceRef!==source.id||prior.sourceRevision!==source.revision||prior.originHash!==hash(original(request.campaignId,request.requestRef)))throw new Error('Immutable feature consequence replay conflict');if(prior.condition)inspectCondition(request.campaignId,prior.condition.id);
    if(complete){
     const o=original(request.campaignId,request.requestRef),expected=domainFeatureCompletionPlan(prior.feature,prior.sourceHash,o.settlement.evidence.result);
     if(prior.allActionConsequencesCommitted!==true||hash(prior.completionPlan)!==hash(expected)||prior.actionAfter?.status!=='resolved'||hash(readAction(request.campaignId,request.requestRef))!==hash(prior.actionAfter))throw new Error('Complete native action receipt required; partial consequence cannot be promoted');
    }
    return preview?{status:'already_committed',receiptRef:prior.id,effectsCommitted:false}:prior;}
   evidence=inspect();const {b,a,plan,already,completion}=evidence,receiptRef=consequenceKey(request.requestRef);
   const condition=plan.condition&&!already?{id:'npc-condition:'+hash([request.campaignId,request.requestRef,b.targetActorId,plan.condition]),kind:'native_npc_condition',campaignId:request.campaignId,originSceneId:b.sceneId,targetActorId:b.targetActorId,casterActorId:b.actorId,condition:plan.condition,duration:plan.duration,status:'active',revision:1,consequenceRef:receiptRef}:null;
   if(preview)return {status:'preview',requestRef:request.requestRef,plan,conditionApplied:!!condition,alreadyPresent:already,...(complete?{completionPlan:completion,allActionConsequencesCommitted:false}:{}),effectsCommitted:false,publicationAuthority:false};
   current();const after={...a,revision:a.revision+1,featureConsequenceRef:receiptRef,...(complete?{status:'resolved'}:{})};
   const r={id:receiptRef,kind:'native_feature_condition',campaignId:request.campaignId,requestRef:request.requestRef,sourceRef:source.id,sourceRevision:source.revision,feature:b.feature,sourceHash:b.input.locator.source_hash,request,originHash:hash(evidence.o),plan,condition,alreadyPresent:already,actionAfter:after,featureEffectsCommitted:true,allActionConsequencesCommitted:complete,...(complete?{completionPlan:completion}:{}),publicationAuthority:false};
   if(condition)put(request.campaignId,condition.id,condition);put(request.campaignId,receiptRef,r);db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(after),request.campaignId,request.requestRef);committedReceipt=r;applied=true;return r;
  });
 }
 function captureIncomingConditions(c,q,terms,readAlliedActors){
  const active=window(c,terms.npcId).conditions.filter(r=>r.status==='active'&&expiresOnIncomingSuccess(r));if(!active.length)return null;
  const conditions=active.map(r=>{
   let proof=null,eligible=terms.actorId===r.casterActorId;
   if(!eligible){if(typeof readAlliedActors!=='function')throw new Error('Native caster ally context before incoming dice required');proof=allyProof(readAlliedActors(c,terms.sceneId,r.casterActorId),c,terms.sceneId,r.casterActorId);if(hash(allyProof(readAlliedActors(c,terms.sceneId,r.casterActorId),c,terms.sceneId,r.casterActorId))!==hash(proof))throw new Error('Caster ally source changed');eligible=proof.actorRefs.includes(terms.actorId);}
   return {ref:r.id,fingerprint:hash(r),eligible,allyProof:proof};
  });
  return {family:'native_condition_expiry',campaignId:c,sceneId:terms.sceneId,npcId:terms.npcId,requestRef:q,conditions};
 }
 function verifyIncomingConditionOutcome(c,q,terms,result,context){
  if(context===null)return;
  if(context.requestRef!==q||context.npcId!==terms.npcId||context.sceneId!==terms.sceneId||context.campaignId!==c)throw new Error('Exact incoming condition outcome context required');
  for(const edge of context.conditions){
   const row=inspectCondition(c,edge.ref);
   if(result.roll.success&&edge.eligible){
    const clear=event(c,row.clearRef);
    if(row.status!=='cleared'||clear?.requestRef!==q||clear.conditionHash!==edge.fingerprint||clear.resultHash!==hash(result))throw new Error('Exact committed native condition expiry required');
   }else if(hash(row)!==edge.fingerprint)throw new Error('Unexpired native condition changed during attack');
  }
 }
 function revalidateIncomingConditions(c,terms,context,readAlliedActors){
  if(context===null)return;
  const proofs=new Map();
  for(const {allyProof:claimed} of context.conditions){
   if(!claimed)continue;
   if(typeof readAlliedActors!=='function')throw new Error('Native caster ally context before incoming commit required');
   const actor=claimed.actorId;
   if(!proofs.has(actor))proofs.set(actor,allyProof(readAlliedActors(c,terms.sceneId,actor),c,terms.sceneId,actor));
   if(hash(proofs.get(actor))!==hash(claimed))throw new Error('Caster ally source changed during incoming execution');
  }
 }
 // Called only inside the actual native incoming-roll transaction. The durable
 // pre-draw context names eligible existing conditions, so replay or an attack
 // claimed before a later curse cannot clear that later condition.
 function onIncomingRolled(c,q,terms,result,context){
  if(context===null)return;
  if(context?.family!=='native_condition_expiry'||context.campaignId!==c||context.sceneId!==terms.sceneId||context.npcId!==terms.npcId||context.requestRef!==q||result.campaignId!==c||result.requestRef!==q||result.roll?.kind!=='attack'||typeof result.roll.success!=='boolean')throw new Error('Native incoming condition context changed');
  if(!result.roll.success)return;
  for(const edge of context.conditions.filter(e=>e.eligible)){
   const row=inspectCondition(c,edge.ref);if(row.status==='cleared')continue;
   if(!expiresOnIncomingSuccess(row)||hash(row)!==edge.fingerprint||row.targetActorId!==terms.npcId)throw new Error('Claimed native condition changed');
   const ref='condition-expiry:'+hash([row.id,result.id]),clear={id:ref,kind:'native_condition_expiry',campaignId:c,requestRef:q,resultHash:hash(result),conditionRef:row.id,conditionHash:hash(row),publicationAuthority:false};
   put(c,ref,clear);db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...row,status:'cleared',revision:2,clearRef:ref}),c,row.id);
  }
 }
 return Object.freeze({api:Object.freeze({commitFeatureCondition:(s,i,o)=>execute(s,i,o),previewFeatureCondition:(s,i,o)=>execute(s,i,o,true),resolveFeatureAction:(s,i,o)=>execute(s,i,o,false,true),previewFeatureActionResolution:(s,i,o)=>execute(s,i,o,true,true),readFeatureConditionConsequence:consequence,readNativeNpcConditionWindow:window,previewIncomingConditionContext:captureIncomingConditions}),hooks:Object.freeze({captureIncomingConditions,revalidateIncomingConditions,onIncomingRolled,verifyIncomingConditionOutcome})});
}
