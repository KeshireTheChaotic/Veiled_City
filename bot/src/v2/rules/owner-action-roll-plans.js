import {pcEffectResource} from './pc-resources.js';
import {ownerContextualTermReader} from './owner-contextual-odds.js';
import {verifyOwnerRolledEffect} from './owner-rolled-effect.js';
import {createOwnerRollEvidence} from './owner-roll-evidence.js';
import {createHash} from 'node:crypto';
import {createRollTermsReader} from './roll-terms.js';
import {createOrdinaryRollPreparation} from './ordinary-roll-preparation.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
/** Non-executable, immutable GM intent and prospective success effect.
 * Reuse native no-effect previews and the ordinary sheet/terms compiler.
 * Activation is a separate native operation; no model-callable permission. */
export function createOwnerActionRollPlans({db,tx,rollStore,readPcLife,readNativeWindow,inspectDeliveredCondition,previewMovement,previewClear,commitMovement,commitClear,prepareRequest,withdrawOwnerRoll,readAction,transition,commitActionRoll,readEncounter,inspectPass}){
 const read=(c,key)=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key);return row?JSON.parse(row.data):null;};
 const key=(c,s)=>'owner-action-plan:'+hash([c,s]);
 const costKey=ref=>'owner-action-experience:'+hash(ref);
 function sheetExperience(actor,name){
  const matches=(Array.isArray(actor?.data?.experiences)?actor.data.experiences:[]).filter(v=>v?.name===name);
  if(matches.length!==1||typeof name!=='string'||!name.trim()||name.length>100||!Number.isSafeInteger(matches[0].modifier)||matches[0].modifier<1||matches[0].modifier>20)throw Error('Exact current positive sheet Experience required');
  return {name,amount:matches[0].modifier};
 }
 function modifiers(input,o,ref){
  const contextual=ownerContextualTermReader(input,o,ref),c=input.effect.request.campaignId,paid=read(c,costKey(ref));
  if(!paid)return contextual;
  const id=costKey(ref);
  const inspect=(s,a,actor)=>{
   const exp=sheetExperience(actor,paid.experience.name),before=paid.beforeHope,after=paid.afterHope;
   if(paid.kind!=='native_owner_action_experience'||paid.id!==id||paid.planRef!==ref||paid.campaignId!==c||paid.sourceRef!==s.id||paid.sourceRevision!==s.revision||paid.actorId!==actor.actorId||paid.ownerUserId!==s.principal||paid.controlRevision!==actor.controlRevision||hash(exp)!==hash(paid.experience)||paid.effectsCommitted!==true||paid.hopeSpent!==1||after.hope!==before.hope-1||after.revision!==before.revision+1||hash(read(c,id))!==hash(paid))throw Error('Exact paid owner Experience required');
   return {id,revision:hash(paid),stackKey:'owner-experience:'+exp.name,kind:'experience',amount:exp.amount,evidenceHash:hash(paid)};
  };
  return {refs:[...contextual.refs,id],readMandatoryRefs:(s,a,actor)=>[...contextual.readMandatoryRefs(s,a,actor),inspect(s,a,actor).id],inspectModifier:(s,a,r,actor)=>r===id?inspect(s,a,actor):contextual.inspectModifier(s,a,r,actor)};
 }
 function capture(input,o,qRef=null,planId=null){
  o.check();
  if(!(exact(input,'declaration,difficulty,effect,stakes,trait')||exact(input,'contextual,declaration,difficulty,effect,stakes,trait')&&input.contextual||exact(input,'declaration,difficulty,effect,experienceOffer,stakes,trait')&&input.experienceOffer||exact(input,'contextual,declaration,difficulty,effect,experienceOffer,stakes,trait')&&input.contextual&&input.experienceOffer)||typeof input.declaration!=='string'||!input.declaration.trim()||!Number.isSafeInteger(input.difficulty)||input.difficulty<1||input.difficulty>100||typeof input.stakes!=='string'||!input.stakes.trim()||input.stakes.length>2000||!['Agility','Strength','Finesse','Instinct','Presence','Knowledge'].includes(input.trait)||!exact(input.effect,'kind,request')||!['movement','condition_recovery'].includes(input.effect.kind))throw Error('Closed owner Action Roll plan required');
  const r=input.effect.request;
  if(r?.resolution!=='requires_roll'||![r.campaignId,r.actorId,r.sourceRef,r.sourceRevision].every(id))throw Error('Exact prospective rolled owner effect required');
  const c=r.campaignId,a=r.actorId,source=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),q=input.declaration;
  if(source.text.indexOf(q)<0||source.text.indexOf(q)!==source.text.lastIndexOf(q))throw Error('Exact current declaration evidence required');
  const preview=(input.effect.kind==='movement'?previewMovement:previewClear)(r,o,qRef);
  if(preview?.status!=='preview'||preview.effectsCommitted!==false)throw Error('Uncommitted prospective effect required');
  const legacy=o.readHistoricalPcConditionWindow(c,a),native=readNativeWindow(c,a);
  if(legacy?.complete!==true||legacy.family!=='pc_native_condition'||!Array.isArray(legacy.conditions)||native?.complete!==true||native.family!=='native_pc_reaction_condition'||!Array.isArray(native.conditions))throw Error('Complete owner condition terms required');
  // Current scoped untargeted trait actions have no compulsory odds
  // from Vulnerable or a movement cap. Unknown active legacy/native
  // conditions remain unqualified, not ignored. Paid Experience is compiled from its native receipt.
  if(legacy.conditions.some(v=>v.status==='active')||native.conditions.some(v=>v.status==='active'&&!['Vulnerable','Movement Limited'].includes(v.condition)&&!v.maxMovement))throw Error('Unsupported active condition for base-trait action plan');
  if(input.effect.kind==='condition_recovery'){const condition=native.conditions.find(v=>v.id===r.conditionRef);if(!condition||inspectDeliveredCondition(c,condition.requestRef,"outcome",o)?.row?.status!=='delivered')throw Error('Delivered owner condition required before a recovery roll plan');}
  if(input.experienceOffer&&hash(sheetExperience(o.readActorSnapshot(c,a),input.experienceOffer.name))!==hash(input.experienceOffer))throw Error("Exact GM-approved sheet Experience offer required");
  const life=readPcLife(c,a),planRef=planId??key(c,source.id),odds=modifiers(input,o,planRef);
  const adjudication={id:planRef,revision:'1',campaignId:c,sceneId:r.sceneId,actorId:a,sourceRef:source.id,sourceRevision:source.revision,status:'accepted',difficulty:input.difficulty,stakes:input.stakes,trait:input.trait,modifierRefs:odds.refs};
  const termReader=createRollTermsReader({readActorSnapshot:o.readActorSnapshot,...odds});
  const preparation=createOrdinaryRollPreparation({sourceAuthority:o.sourceAuthority,readAdjudication:(campaign,ref)=>campaign===c&&ref===planRef?adjudication:null,readActor:o.readActor,rollStore,termReader});
  const terms=preparation.previewRequest(source,a,{adjudication_ref:planRef});
  return {id:planRef,kind:'native_owner_action_roll_plan',campaignId:c,sceneId:r.sceneId,actorId:a,ownerUserId:source.principal,input:structuredClone(input),inputHash:hash(input),adjudication,prospectiveRequest:terms,effectPreviewHash:hash(preview),conditionHash:hash([legacy,native]),lifeHash:hash(life),status:'planned',executionAuthority:false,effectsCommitted:false,publicationAuthority:false};
 }
 function inspect(input,o,qRef=null,planId=null){
  const first=capture(input,o,qRef,planId);
  if(hash(capture(input,o,qRef,planId))!==hash(first))throw Error('Owner Action Roll plan terms changed');
  return first;
 }
 function execute(input,o,preview=false){
  const first=inspect(input,o),signature=hash(first),check=()=>{if(hash(inspect(input,o))!==signature)throw Error('Owner Action Roll plan changed');};
  return tx(check,()=>{
   const previous=read(first.campaignId,first.id);
   if(previous&&hash(previous)!==signature)throw Error('Immutable owner Action Roll plan conflict');
   if(preview)return {...first,status:'preview'};
   if(!previous)db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(first.campaignId,first.id,JSON.stringify(first));
   return previous??first;
  });
 }
 function readPlanAt(c,source,ref){
  if(![c,source,ref].every(id))throw Error('Exact owner Action Roll plan source required');
  const row=read(c,ref);
  if(row&&(row.id!==ref||row.kind!=='native_owner_action_roll_plan'||row.campaignId!==c||row.input?.effect?.request?.sourceRef!==source||row.inputHash!==hash(row.input)||row.status!=='planned'||row.executionAuthority!==false||row.effectsCommitted!==false||row.publicationAuthority!==false))throw Error('Owner Action Roll plan history requires reconciliation');
  return row;
 }
 function readPlan(c,source){
  return readPlanAt(c,source,key(c,source));
 }
 const bindingKey=q=>'owner-action-binding:'+hash(q),resultKey=q=>'owner-action-intrinsic:'+hash(q);
 const armed=new Map(),creating=new Map(),drawing=new Map();
 function readBinding(c,q){
  const b=read(c,bindingKey(q));if(!b)return null;
  const p=readPlanAt(c,b.sourceRef,b.planRef??key(c,b.sourceRef));
  if(b.kind!=='native_owner_action_roll_binding'||b.id!==bindingKey(q)||b.campaignId!==c||b.requestRef!==q||!p||p.prospectiveRequest.id!==q||hash(p)!==b.planHash||b.sourceRevision!==p.adjudication.sourceRevision||b.actorId!==p.actorId||b.ownerUserId!==p.ownerUserId)throw Error('Native owner Action Roll binding ancestry requires reconciliation');
  if(b.planRef&&!creating.has(hash([c,q]))){const v=read(c,predecessorKey(q));if(v?.newRequestRef!==q||v.newBindingHash!==hash(b)||v.sourceRef!==b.sourceRef)throw Error("Native replacement binding requires its immutable predecessor");}
  return b;
 }
 const successorKey=q=>'owner-action-replacement:'+hash(q),predecessorKey=q=>'owner-action-predecessor:'+hash(q);
 function planForRequest(c,q){
  const b=readBinding(c,q);
  return b?readPlanAt(c,b.sourceRef,b.planRef??key(c,b.sourceRef)):null;
 }
 function readPredecessor(c,q){
  const v=read(c,predecessorKey(q));if(!v)return null;
  const pointer=read(c,successorKey(v.oldRequestRef)),old=readBinding(c,v.oldRequestRef),next=readBinding(c,q),withdrawal=read(c,"owner-roll-withdrawal:"+hash([c,v.oldRequestRef]));
  if(v.kind!=='native_owner_action_replacement'||v.id!==predecessorKey(q)||v.campaignId!==c||v.newRequestRef!==q||!old||!next||pointer?.receiptRef!==v.id||pointer.receiptHash!==hash(v)||pointer.newRequestRef!==q||hash(old)!==v.oldBindingHash||hash(next)!==v.newBindingHash||hash(readAction(c,v.oldRequestRef))!==hash(v.oldActionAfter)||old.sourceRef!==next.sourceRef||old.sourceRevision!==next.sourceRevision||old.ownerUserId!==next.ownerUserId||v.sourceRef!==old.sourceRef||v.rootRequestRef!==readPlan(c,old.sourceRef)?.prospectiveRequest.id||v.effectsCommitted!==false||withdrawal?.kind!=="native_owner_roll_withdrawal"||hash(withdrawal)!==v.withdrawalHash||hash(withdrawal.actionAfter)!==hash(v.oldActionAfter)||v.oldActionAfter.status!=="cancelled"||!Number.isSafeInteger(v.depth)||v.depth<1||v.depth>16)throw Error('Exact native owner Action Roll replacement history required');
  if(!!v.experienceRef!==!!planForRequest(c,q)?.prospectiveRequest.experience)throw Error("Exact paid Experience ancestry required");if(v.experienceRef){const paid=read(c,v.experienceRef);if(!paid||hash(paid)!==v.experienceHash||paid.planRef!==next.planRef||paid.approval.requestRef!==v.oldRequestRef||paid.approval.interactionId!==v.interactionId||paid.hopeSpent!==1||paid.effectsCommitted!==true)throw Error('Exact paid Experience replacement ancestry required');}
  return v;
 }
 function readReplacement(c,q){
  const pointer=read(c,successorKey(q));if(!pointer)return null;
  const v=readPredecessor(c,pointer.newRequestRef);if(v?.oldRequestRef!==q)throw Error('Exact native owner replacement pointer required');return v;
 }
 // Recompile changed printed terms or one explicitly authorized paid Experience. The accepted fiction, trait,
 // Difficulty, stakes and effect are unchanged. No interruption or entropy.
 function replace(c,q,owner,o,experience=null){
  const old=readBinding(c,q),p=planForRequest(c,q),r=rollStore.readRequest(c,q);
  if(!old||!p||!r||owner.actorId!==old.actorId||owner.ownerUserId!==old.ownerUserId||owner.sceneId!==old.sceneId||owner.controlRevision!==r.controlRevision||!id(owner.interactionId))throw Error('Exact current private owner replacement required');
  const prior=readReplacement(c,q);if(prior)return prior;if(p.prospectiveRequest.experience)throw Error("Paid Experience replacement requires separate adjudication");
  const root=readPlan(c,old.sourceRef),previous=readPredecessor(c,q),depth=(previous?.depth??0)+1;
  if(depth>16)throw Error('Native owner Action Roll replacement history requires curation');
  const ref='owner-action-plan:'+hash([c,old.sourceRef,q]);
  let receipt=null,initial=null;
  const check=()=>{o.check();if(receipt){if(hash(readReplacement(c,q))!==hash(receipt))throw Error('Native replacement changed');currentBinding(c,receipt.newRequestRef,o);}else if(initial&&(hash(readAction(c,q))!==hash(initial)||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||rollStore.readFearHold(c,q)||readReplacement(c,q)))throw Error('Original owner Action Roll changed');};
  return tx(check,()=>{
   const a=readAction(c,q),notice=rollStore.readDelivery(c,r.noticeRef);
   if(a?.status!=='awaiting_player_roll'||a.effectsCommitted!==false||r.status!=='awaiting_player_roll'||notice?.status!=='delivered'||notice.termHash!==r.termProof.hash||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||rollStore.readFearHold(c,q)||readReplacement(c,q))throw Error('Only delivered unrolled owner Action Roll without interruption may be replaced');
   initial=a;
   let fresh=inspect(p.input,o,q,ref),next=fresh.prospectiveRequest;
   // Resource/condition/range drift needs a fresh GM adjudication. Only
   // changed printed sheet odds are covered by this deterministic route.
   if(fresh.lifeHash!==p.lifeHash||fresh.conditionHash!==p.conditionHash||fresh.effectPreviewHash!==p.effectPreviewHash||next.controlRevision!==r.controlRevision||!experience&&!['modifier','experience','advantage','disadvantage'].some(k=>next[k]!==r[k])||experience&&['modifier','experience','advantage','disadvantage'].some(k=>next[k]!==r[k]))throw Error('Changed printed roll terms without changed fictional stakes required');
   const pass=inspectPass(c,q,o);check();
   const withdrawal=withdrawOwnerRoll(c,q,owner,{check:o.check});
   initial=null;
   let paid=null;
   if(experience){
    const source=o.sourceAuthority.inspectReference(old.sourceRef,old.sourceRevision),actor=o.readActorSnapshot(c,old.actorId),exp=sheetExperience(actor,experience.name),approval=o.readExperienceApproval?.(owner.interactionId);
    if(!approval||approval.kind!=='native_owner_experience_approval'||approval.status!=='approved'||approval.interactionId!==owner.interactionId||approval.requestRef!==q||approval.requestHash!==hash(r)||approval.bindingHash!==hash(old)||approval.sourceRef!==source.id||approval.sourceRevision!==source.revision||approval.actorId!==old.actorId||approval.ownerUserId!==old.ownerUserId||approval.hopeCost!==1||hash(approval.experience)!==hash(exp)||hash(approval)!==experience.approvalHash)throw Error('Exact GM relevance and explicit owner Experience approval required');
    const before=readPcLife(c,old.actorId).hope,change=pcEffectResource({resources:{hope:before.hope,hope_max:before.cap}},'hope',-1),after={...before,hope:change.after,revision:before.revision+1};
    paid={id:costKey(ref),kind:'native_owner_action_experience',campaignId:c,planRef:ref,sourceRef:source.id,sourceRevision:source.revision,actorId:old.actorId,ownerUserId:old.ownerUserId,controlRevision:r.controlRevision,experience:exp,approval,hopeSpent:1,beforeHope:before,afterHope:after,effectsCommitted:true};
    db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after),c,old.actorId);
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,paid.id,JSON.stringify(paid));
    fresh=inspect(p.input,o,q,ref);next=fresh.prospectiveRequest;
    if(fresh.conditionHash!==p.conditionHash||fresh.effectPreviewHash!==p.effectPreviewHash||next.experience!==exp.amount||hash(readPcLife(c,old.actorId).hope)!==hash(after))throw Error('Exact paid Experience replacement terms required');
   }
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,ref,JSON.stringify(fresh));
   const prepared=activatePlan(fresh,o);
   receipt={id:predecessorKey(next.id),kind:'native_owner_action_replacement',campaignId:c,sourceRef:old.sourceRef,sourceRevision:old.sourceRevision,sceneId:old.sceneId,actorId:old.actorId,ownerUserId:old.ownerUserId,interactionId:owner.interactionId,oldRequestRef:q,newRequestRef:next.id,rootRequestRef:root.prospectiveRequest.id,depth,oldBindingHash:hash(old),newBindingHash:hash(prepared.binding),oldActionAfter:withdrawal.actionAfter,withdrawalHash:hash(withdrawal),priorPass:pass,...(paid?{experienceRef:paid.id,experienceHash:hash(paid)}:{}),effectsCommitted:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,successorKey(q),JSON.stringify({receiptRef:receipt.id,receiptHash:hash(receipt),newRequestRef:next.id}));
   return receipt;
  });
 }
 function checkReplacementChain(c,q,b){
  if(!b.planRef||creating.has(hash([c,q])))return;
  const root=readPlan(c,b.sourceRef)?.prospectiveRequest.id;let ref=q,depth=null;
  for(let i=0;i<16&&ref!==root;i++){
   const row=readPredecessor(c,ref),before=row&&planForRequest(c,row.oldRequestRef),after=planForRequest(c,ref);
   if(!row||row.rootRequestRef!==root||depth!==null&&row.depth!==depth||hash(before?.input)!==hash(after?.input))throw Error('Exact bounded owner Action Roll replacement chain required');
   depth=row.depth-1;ref=row.oldRequestRef;
  }
  if(ref!==root||depth!==0)throw Error('Native replacement root requires reconciliation');
 }
 function currentBinding(c,q,o){
  const b=readBinding(c,q),p=b&&readPlanAt(c,b.sourceRef,b.planRef??key(c,b.sourceRef));
  if(!p||hash(inspect(p.input,o,q,p.id))!==hash(p))throw Error('Current native owner Action Roll binding required');
  checkReplacementChain(c,q,b);const r=rollStore.readRequest(c,q),a=readAction(c,q);
  if(!r||hash({...r,status:'awaiting_notice'})!==hash({...p.prospectiveRequest,status:'awaiting_notice'})||a?.kind!=='ordinary_roll'||a.sourceRef!==b.sourceRef||a.actorId!==b.actorId||!['awaiting_notice','awaiting_player_roll','ready_to_resolve','awaiting_consequence'].includes(a.status))throw Error('Exact active native owner Action Roll required');
  return {b,p,r,a};
 }
 function arm(c,q,o){const value=currentBinding(c,q,o);armed.set(hash([c,q]),o);return value;}
 function activate(c,sourceRef,o){
  const p=readPlan(c,sourceRef);if(!p)throw Error('Saved owner Action Roll plan required');
  return activatePlan(p,o);
 }
 function activatePlan(p,o){
  const c=p.campaignId,sourceRef=p.adjudication.sourceRef;
  const q=p.prospectiveRequest.id,old=readBinding(c,q);
  if(old){arm(c,q,o);return {binding:old,request:rollStore.readRequest(c,q)};}
  const check=()=>{o.check();if(hash(inspect(p.input,o,q,p.id))!==hash(p))throw Error('Owner Action Roll activation terms changed');};
  const b={id:bindingKey(q),kind:'native_owner_action_roll_binding',campaignId:c,sceneId:p.sceneId,actorId:p.actorId,ownerUserId:p.ownerUserId,sourceRef:p.adjudication.sourceRef,sourceRevision:p.adjudication.sourceRevision,requestRef:q,planHash:hash(p),...(p.id!==key(c,sourceRef)?{planRef:p.id}:{}),effectsCommitted:false};
  const k=hash([c,q]);if(creating.has(k))throw Error('Owner Action Roll activation already in progress');
  try{
   const result=tx(check,()=>{creating.set(k,p.id);const request=prepareRequest(p.prospectiveRequest,{check});db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,b.id,JSON.stringify(b));return {binding:b,request};});
   arm(c,q,o);return result;
  }finally{creating.delete(k);}
 }
 const isPlan=r=>typeof r?.adjudicationRef==='string'&&r.adjudicationRef.startsWith('owner-action-plan:');
 function allowRequest(r){if(!isPlan(r)||!creating.has(hash([r.campaignId,r.id])))return false;const p=readPlanAt(r.campaignId,r.sourceRef,creating.get(hash([r.campaignId,r.id])));return !!p&&hash(p.prospectiveRequest)===hash(r);}
 function validateCurrent(c,q){if(!isPlan(rollStore.readRequest(c,q)))return;const o=armed.get(hash([c,q]));if(!o)throw Error('Owner Action Roll requires current native rebinding');currentBinding(c,q,o);}
 function beforeDraw(c,q,r,attemptRef,choiceBinding){
  if(!isPlan(r))return;
  const d=drawing.get(hash([c,q]));if(!d||hash(d.binding)!==hash(choiceBinding))throw Error('Exact observed owner Action Roll choice required before entropy');
  d.check();
 }
 function ports(c,q,o){
  const {p}=arm(c,q,o),a=p.adjudication;
  const termReader=createRollTermsReader({readActorSnapshot:o.readActorSnapshot,...modifiers(p.input,o,p.id)});
  const readAdjudication=(campaign,ref)=>campaign===c&&ref===a.id?a:null;
  return {termReader,preparation:createOrdinaryRollPreparation({sourceAuthority:o.sourceAuthority,readAdjudication,readActor:o.readActor,rollStore,termReader}),ownerInspector:createOwnerRollEvidence({sourceAuthority:o.sourceAuthority,readAdjudication,readActor:o.readActor,readRequest:rollStore.readRequest,readRoll:rollStore.readRoll,readDelivery:rollStore.readDelivery,termReader})};
 }
 function observed(c,q,choice,o){
  o.check();const b=readBinding(c,q),r=rollStore.readRequest(c,q),notice=r&&rollStore.readDelivery(c,r.noticeRef),source=b&&o.sourceAuthority.inspectReference(b.sourceRef,b.sourceRevision);
  if(!source||!o.sourceAuthority.revalidate(source)||source.principal!==b.ownerUserId||source.recipients.length!==1||source.recipients[0]!==b.ownerUserId||source.scene!==b.sceneId||!source.actors.includes(b.actorId))throw Error('Current private owner Action Roll choice source required');
  if(!b||!r||typeof o.readOwnerRollChoice!=='function'||!choice||hash(o.readOwnerRollChoice(choice.interactionId))!==hash(choice)||choice.purpose!=='owner_roll_choice_evidence'||choice.decision!=='roll'||choice.executionAuthority!==false||choice.campaignId!==c||choice.requestRef!==q||choice.actorId!==b.actorId||choice.ownerUserId!==b.ownerUserId||choice.sourceRef!==b.sourceRef||choice.sourceRevision!==b.sourceRevision||choice.sceneId!==b.sceneId||choice.noticeRef!==notice?.id||choice.noticeMessageId!==notice.messageId||choice.channelId!==notice.channelId||choice.termHash!==r.termProof.hash||choice.requestHash!==hash({...r,status:'awaiting_notice'})||choice.deliveryHash!==hash(notice))throw Error('Exact observed owner Action Roll choice required');
  return {interactionId:choice.interactionId,ownerUserId:choice.ownerUserId,bindingHash:choice.bindingHash};
 }
 function draw(c,q,choice,o){
  if(typeof o.rng!=='function')throw Error('Native RNG authority required');
  const binding=observed(c,q,choice,o),k=hash([c,q]);arm(c,q,o);
  const check=()=>{o.check();currentBinding(c,q,o);const hold=rollStore.readFearHold(c,q);if(hash(observed(c,q,choice,o))!==hash(binding)||hold&&!["cancelled","completed"].includes(hold.status)||hold?.status==="completed"&&typeof o.readContinuation!=="function")throw Error('Owner Action Roll choice or arbitration changed');const pass=inspectPass(c,q,o),b=readBinding(c,q);if(pass.bindingHash!==hash(b))throw Error('Exact owner Action Roll GM pass required');};
  check();if(drawing.has(k))throw Error('Owner Action Roll draw already active');
  try{drawing.set(k,{binding,check});return rollStore.generateOwnerRoll(c,q,binding,{check,rng:o.rng,readContinuation:o.readContinuation});}finally{drawing.delete(k);}
 }
 function readIntrinsic(c,q){
  const row=read(c,resultKey(q));if(!row)return null;
  const b=readBinding(c,q),settlement=read(c,'action-roll:'+q),dice=rollStore.readResultForRequest(c,q),effect=row.effectRef?read(c,row.effectRef):null;
  if(!b||!settlement||!dice||row.kind!=='native_owner_action_intrinsic'||row.id!==resultKey(q)||row.campaignId!==c||row.requestRef!==q||row.sourceRef!==b.sourceRef||row.sourceRevision!==b.sourceRevision||row.actorId!==b.actorId||row.bindingHash!==hash(b)||row.settlementHash!==hash(settlement)||row.request.rollRef!==dice.id||row.result.success!==settlement.evidence.result.success||row.result.duality!==settlement.evidence.result.duality||row.effectsCommitted!==true||row.allActionConsequencesCommitted!==(row.result.success&&['Hope','Critical'].includes(row.result.duality))||row.result.success!==!!effect||effect&&(hash(effect)!==row.effectHash||!verifyOwnerRolledEffect(db,effect)))throw Error('Native owner Action Roll intrinsic ancestry requires reconciliation');
  const expected={...settlement.actionAfter,revision:settlement.actionAfter.revision+1,ownerActionConsequenceRef:row.id,...(row.allActionConsequencesCommitted?{status:'resolved'}:{})};
  if(hash(row.actionAfter)!==hash(expected)||row.publicationAuthority!==false)throw Error('Native owner Action Roll intrinsic lifecycle changed');
  return row;
 }
 function settle(c,q,choice,o){
  const binding=observed(c,q,choice,o),old=readIntrinsic(c,q);
  const dice=rollStore.readResultForRequest(c,q),attempt=rollStore.readDiceAttempt(c,q);
  if(!dice||attempt?.status!=='recorded'||dice.interactionId!==binding.interactionId||dice.interactionBindingHash!==binding.bindingHash)throw Error('Exact recorded owner Action Roll dice required; recovery cannot draw');
  if(old)return old;
  const {p,r,b}=arm(c,q,o),source=o.sourceAuthority.inspectReference(b.sourceRef,b.sourceRevision),{ownerInspector}=ports(c,q,o);
  const result=ownerInspector.inspect(source,{requestRef:q,rollRef:dice.id});let saved;
  const check=()=>{o.check();if(!o.sourceAuthority.revalidate(source)||hash(observed(c,q,choice,o))!==hash(binding)||hash(rollStore.readResultForRequest(c,q))!==hash(dice))throw Error('Owner Action Roll settlement authority changed');if(saved){if(hash(readIntrinsic(c,q))!==hash(saved)||hash(readAction(c,q))!==hash(saved.actionAfter))throw Error('Owner Action Roll settlement changed');}else currentBinding(c,q,o);};
  return tx(check,()=>{
   const action=readAction(c,q);
   if(action.status==='awaiting_player_roll')transition({campaignId:c,actionId:q,expectedRevision:action.revision,sourceRef:q+':roll:'+dice.id,to:'ready_to_resolve'},{check:()=>{o.check();ownerInspector.inspect(source,{requestRef:q,rollRef:dice.id});}});
   const prior=readAction(c,q),life=readPcLife(c,b.actorId),settlement=commitActionRoll({campaignId:c,requestRef:q,rollRef:dice.id,expectedActionRevision:prior.revision,expectedHopeRevision:life.hope.revision,expectedLifeRevision:life.life.revision},{sourceAuthority:o.sourceAuthority,ownerInspector,rollStore,readEncounter:(c,s)=>readEncounter(c,s,o),check:o.check});
   if(hash(settlement.before)!==p.lifeHash||hash(settlement.evidence.result)!==hash(result))throw Error('Exact planned owner Action Roll settlement required');
   const proof={requestRef:q,rollRef:dice.id,planHash:hash(p),settlementHash:hash(settlement),choiceHash:binding.bindingHash};
   const effect=result.success?(p.input.effect.kind==='movement'?commitMovement:commitClear)(p.input.effect.request,o,{requestRef:q,proof}):null;
   const complete=result.success&&['Hope','Critical'].includes(result.duality),a=readAction(c,q),after={...a,revision:a.revision+1,ownerActionConsequenceRef:resultKey(q),...(complete?{status:'resolved'}:{})};
   saved={id:resultKey(q),kind:'native_owner_action_intrinsic',campaignId:c,requestRef:q,sourceRef:b.sourceRef,sourceRevision:b.sourceRevision,actorId:b.actorId,request:{campaignId:c,requestRef:q,rollRef:dice.id},bindingHash:hash(b),settlementHash:hash(settlement),effectRef:effect?.id??null,effectHash:effect?hash(effect):null,result:{success:result.success,duality:result.duality},actionAfter:after,effectsCommitted:true,allActionConsequencesCommitted:complete,publicationAuthority:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,saved.id,JSON.stringify(saved));db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(after),c,q);return saved;
  });
 }
 return Object.freeze({allowRequest,validateCurrent,beforeDraw,readBinding,activateNativeOwnerActionRoll:activate,inspectNativeOwnerActionRollBinding:arm,nativeOwnerActionRollPorts:ports,drawNativeOwnerActionRoll:draw,settleNativeOwnerActionRoll:settle,readNativeOwnerActionIntrinsic:readIntrinsic,previewNativeOwnerActionRollPlan:(r,o)=>execute(r,o,true),prepareNativeOwnerActionRollPlan:(r,o)=>execute(r,o),readNativeOwnerActionRollPlan:readPlan,readNativeOwnerActionPlanForRequest:planForRequest,readNativeOwnerActionReplacement:readReplacement,readNativeOwnerActionPredecessor:readPredecessor,replaceNativeOwnerActionRoll:replace,readNativeOwnerActionExperience(c,q){const p=planForRequest(c,q);return p?read(c,costKey(p.id)):null;},inspectNativeOwnerActionRollPlan(c,source,o){const row=readPlan(c,source);if(!row||hash(inspect(row.input,o))!==hash(row))throw Error('Current native owner Action Roll plan required');return row;}});
}
