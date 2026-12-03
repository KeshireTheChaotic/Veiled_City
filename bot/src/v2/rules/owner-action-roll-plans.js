import {helpCostKey,helpDrawKey,helperDiceFromTerms,captureHelpAuthorization,verifyPaidHelp} from './owner-help-terms.js';
import {secondaryWeaponBonus} from './srd-secondary-weapon-profiles.js';
import {helpRulingStackKey} from './help-disadvantage-policy.js';
import {pcEffectResource} from './pc-resources.js';
import {ownerContextualTermReader} from './owner-contextual-odds.js';
import {verifyOwnerRolledEffect,verifyInterruptedActionReAdjudication,verifyPaidModifierTransition,inheritedHelpRefs,paidOwnerModifierRefs as paidRefs} from './owner-rolled-effect.js';
import {createOwnerRollEvidence} from './owner-roll-evidence.js';
import {createHash} from 'node:crypto';
import {createRollTermsReader} from './roll-terms.js';
import {createOrdinaryRollPreparation} from './ordinary-roll-preparation.js';
import {attackStressFeature} from './pc-attack.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
/** Non-executable, immutable GM intent and prospective success effect.
 * Reuse native no-effect previews and the ordinary sheet/terms compiler.
 * Activation is a separate native operation; no model-callable permission. */
export function createOwnerActionRollPlans({db,tx,rollStore,readPcLife,readNativeWindow,inspectDeliveredCondition,previewMovement,previewClear,commitMovement,commitClear,pcAttack=null,settleThrow,readThrow,prepareRequest,withdrawOwnerRoll,readAction,transition,commitActionRoll,readEncounter,inspectPass,readTraitConsumableModifier}){
 const read=(c,key)=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key);return row?JSON.parse(row.data):null;};
 const key=(c,s)=>'owner-action-plan:'+hash([c,s]);
 const costKey=ref=>'owner-action-experience:'+hash(ref);
 function sheetExperience(actor,name){
  const matches=(Array.isArray(actor?.data?.experiences)?actor.data.experiences:[]).filter(v=>v?.name===name);
  if(matches.length!==1||typeof name!=='string'||!name.trim()||name.length>100||!Number.isSafeInteger(matches[0].modifier)||matches[0].modifier<1||matches[0].modifier>20)throw Error('Exact current positive sheet Experience required');
  return {name,amount:matches[0].modifier};
 }
 function inheritedCost(c,v,prefix){if(!exact(v,'hash,id')||!id(v.id)||!v.id.startsWith(prefix))throw Error('Exact inherited paid modifier reference required');const row=read(c,v.id);if(!row||hash(row)!==v.hash)throw Error('Exact inherited paid modifier receipt required');return row;}
 // SRD Reliable: +1 to attack rolls with that weapon, as a native flat modifier.
 function modifiers(input,o,ref,extension=null){
  const base=baseModifiers(input,o,ref),weapon=input.effect.kind==='attack'?input.effect.request.weapon:null;
  if(!weapon||input.effect.request.thrown)return base;
  // SRD Trusty: an equipped secondary weapon adds +1 to primary weapon attack rolls.
  const slot=secondaryWeaponBonus(o.readActorSnapshot(input.effect.request.campaignId,input.effect.request.actorId)?.data,weapon),trusty=slot?.attack?slot:null;
  const rows=[...(weapon.features?.includes('Reliable')?[{id:'weapon-feature:reliable:'+hash(ref),revision:'1',stackKey:'weapon:reliable',kind:'flat',amount:1,evidenceHash:hash(weapon)}]:[]),
   ...(trusty?[{id:'weapon-feature:trusty:'+hash(ref),revision:'1',stackKey:'weapon:trusty',kind:'flat',amount:trusty.attack,evidenceHash:hash([weapon,trusty.itemHash])}]:[]),
   ...(extension?[extension]:[])];
  if(!rows.length)return base;
  const ids=rows.map(r=>r.id);
  return {refs:[...base.refs,...ids],readMandatoryRefs:(s,a,actor)=>[...base.readMandatoryRefs(s,a,actor),...ids],inspectModifier:(s,a,r,actor)=>{const row=rows.find(v=>v.id===r);return row?{...row}:base.inspectModifier(s,a,r,actor);}};
 }
 function baseModifiers(input,o,ref){
  const contextual=ownerContextualTermReader(input,o,ref),c=input.effect.request.campaignId,paid=read(c,costKey(ref));
  const directHelp=read(c,helpCostKey(ref));
  if(paid&&directHelp)throw Error('One new paid modifier per replacement required');
  if(!paid&&!directHelp)return contextual;
  const inherited=paid?.inherited??directHelp?.inherited??[];
  if(!Array.isArray(inherited)||inherited.length>(paid?15:16))throw Error('Bounded inherited paid Experiences required');
  const costs=[...inherited.map(v=>inheritedCost(c,v,'owner-action-experience:')),...(paid?[paid]:[])];
  const inheritedHelps=inheritedHelpRefs(paid??directHelp);if(inheritedHelps.length>15)throw Error('Bounded inherited Help receipts required');
  const helps=[...inheritedHelps.map(v=>inheritedCost(c,v,'owner-action-help:')),...(directHelp?[directHelp]:[])];
  if(new Set(helps.map(v=>v.authorization.approval.helperActorId)).size!==helps.length||new Set(helps.map(v=>v.authorization.approval.helperOwnerUserId)).size!==helps.length)throw Error('One paid Help per independent helper required');
  const inspectHelp=(help,s,a,actor)=>{
   if(!verifyPaidHelp(read,c,help.planRef,help)||help===directHelp&&help.planRef!==ref||help.authorization.approval.recipientActorId!==actor.actorId||help.authorization.approval.recipientOwnerUserId!==s.principal||help.sourceRef!==s.id||help.sourceRevision!==s.revision||help.controlRevision!==actor.controlRevision)throw Error('Exact paid native Help evidence required');
   return {id:help.id,revision:hash(help),stackKey:helpRulingStackKey(help.planRef,help.authorization.approval.oddsRuling),kind:'helper',amount:help.face,evidenceHash:hash(help)};
  };
  const inspect=(row,s,a,actor)=>{
   const exp=sheetExperience(actor,row.experience.name),before=row.beforeHope,after=row.afterHope;
   if(row.kind!=='native_owner_action_experience'||row.id!==costKey(row.planRef)||row===paid&&row.planRef!==ref||row.campaignId!==c||row.sourceRef!==s.id||row.sourceRevision!==s.revision||row.actorId!==actor.actorId||row.ownerUserId!==s.principal||row.controlRevision!==actor.controlRevision||hash(exp)!==hash(row.experience)||row.effectsCommitted!==true||row.hopeSpent!==1||after.hope!==before.hope-1||after.revision!==before.revision+1||hash(read(c,row.id))!==hash(row))throw Error('Exact paid owner Experience required');
   return {id:row.id,revision:hash(row),stackKey:'owner-experience:'+exp.name,kind:'experience',amount:exp.amount,evidenceHash:hash(row)};
  };
  return {refs:[...contextual.refs,...costs.map(row=>row.id),...helps.map(row=>row.id)],readMandatoryRefs:(s,a,actor)=>[...contextual.readMandatoryRefs(s,a,actor),...costs.map(row=>inspect(row,s,a,actor).id),...helps.map(row=>inspectHelp(row,s,a,actor).id)],inspectModifier:(s,a,r,actor)=>{const row=costs.find(v=>v.id===r);const help=helps.find(v=>v.id===r);return row?inspect(row,s,a,actor):help?inspectHelp(help,s,a,actor):contextual.inspectModifier(s,a,r,actor);}};
 }
 // This plan family is only untargeted movement/recovery; adversary-targeted rolls use their own stat-block authority.
 function capture(input,o,qRef=null,planId=null){
  o.check();
  if(!(exact(input,'declaration,difficulty,effect,stakes,trait')||exact(input,'contextual,declaration,difficulty,effect,stakes,trait')&&input.contextual||exact(input,'declaration,difficulty,effect,experienceOffer,stakes,trait')&&input.experienceOffer||exact(input,'contextual,declaration,difficulty,effect,experienceOffer,stakes,trait')&&input.contextual&&input.experienceOffer)||typeof input.declaration!=='string'||!input.declaration.trim()||!Number.isSafeInteger(input.difficulty)||input.difficulty<5||input.difficulty>30||typeof input.stakes!=='string'||!input.stakes.trim()||input.stakes.length>2000||!['Agility','Strength','Finesse','Instinct','Presence','Knowledge'].includes(input.trait)||!(exact(input.effect,'kind,request')||(exact(input.effect,'kind,movement,request')||exact(input.effect,'kind,movement,movementAfter,request')&&input.effect.movementAfter===true)&&input.effect.kind==='attack'&&input.effect.movement)||!['movement','condition_recovery','attack'].includes(input.effect.kind))throw Error('Closed owner Action Roll plan required');
  const {request:r,movement,movementAfter}=input.effect;
  if(r?.resolution!=='requires_roll'||![r.campaignId,r.actorId,r.sourceRef,r.sourceRevision].every(id))throw Error('Exact prospective rolled owner effect required');
  const c=r.campaignId,a=r.actorId,source=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),q=input.declaration;
  if(source.text.indexOf(q)<0||source.text.indexOf(q)!==source.text.lastIndexOf(q))throw Error('Exact current declaration evidence required');
  if(movement&&(!['Melee','Very Close','Close'].includes(movement.distance)||
    ['actorId','campaignId','sceneId','sourceRef','sourceRevision','gmSourceRef','gmSourceRevision','resolution'].some(k=>movement[k]!==r[k])))
   throw Error('Exact bundled movement from the same declaration required');
  const movementPreview=movement&&previewMovement(movement,o,qRef);
  const preview=input.effect.kind==='attack'?pcAttack.previewPcAttack(r,{...o,readPcLife},qRef,movementAfter?undefined:movementPreview?.after):(input.effect.kind==='movement'?previewMovement:previewClear)(r,o,qRef);
  if(preview?.status!=='preview'||preview.effectsCommitted!==false)throw Error('Uncommitted prospective effect required');
  // An attack rolls the weapon trait against the target Difficulty (SRD); neither is model-chosen.
  if(input.effect.kind==='attack'&&(input.trait!==preview.trait||input.difficulty!==preview.difficulty))throw Error('Attack trait and Difficulty must match the weapon and target');
  const legacy=o.readHistoricalPcConditionWindow(c,a),native=readNativeWindow(c,a);
  if(legacy?.complete!==true||legacy.family!=='pc_native_condition'||!Array.isArray(legacy.conditions)||native?.complete!==true||native.family!=='native_pc_reaction_condition'||!Array.isArray(native.conditions))throw Error('Complete owner condition terms required');
  // Current scoped untargeted trait actions have no compulsory odds
  // from Vulnerable or a movement cap. Unknown active legacy/native
  // conditions remain unqualified, not ignored. Paid Experience is compiled from its native receipt.
  if(legacy.conditions.some(v=>v.status==='active')||native.conditions.some(v=>v.status==='active'&&!['Vulnerable','Movement Limited'].includes(v.condition)&&!v.maxMovement))throw Error('Unsupported active condition for base-trait action plan');
  if(input.effect.kind==='condition_recovery'){const condition=native.conditions.find(v=>v.id===r.conditionRef);if(!condition||inspectDeliveredCondition(c,condition.requestRef,"outcome",o)?.row?.status!=='delivered')throw Error('Delivered owner condition required before a recovery roll plan');}
  if(input.experienceOffer&&hash(sheetExperience(o.readActorSnapshot(c,a),input.experienceOffer.name))!==hash(input.experienceOffer))throw Error("Exact GM-approved sheet Experience offer required");
  const current=readPcLife(c,a),cost=attackStressFeature(r)&&pcAttack.readPcAttackCost(c,qRef);
  if(cost&&(cost.attemptId!==rollStore.readDiceAttempt(c,qRef)?.id||cost.requestHash!==hash(r)||cost.afterHash!==hash(current)))
   throw Error('Exact pre-roll weapon cost state required');
  const life=cost?cost.before:current,planRef=planId??key(c,source.id);
  const extension=preview.extending?{id:'weapon-feature:extending:'+hash(planRef),revision:'1',stackKey:'weapon:extending',kind:'flat',
   amount:preview.extending,evidenceHash:hash([r.weapon,preview.rangeHash,preview.extending])}:null;
  const odds=modifiers(input,o,planRef,extension);
  const adjudication={id:planRef,revision:'1',campaignId:c,sceneId:r.sceneId,actorId:a,sourceRef:source.id,sourceRevision:source.revision,status:'accepted',difficulty:input.difficulty,stakes:input.stakes,trait:input.trait,modifierRefs:odds.refs};
  const termReader=createRollTermsReader({readActorSnapshot:o.readActorSnapshot,readTraitConsumableModifier,...odds});
  const preparation=createOrdinaryRollPreparation({sourceAuthority:o.sourceAuthority,readAdjudication:(campaign,ref)=>campaign===c&&ref===planRef?adjudication:null,readActor:o.readActor,rollStore,termReader});
  const terms=preparation.previewRequest(source,a,{adjudication_ref:planRef});
  return {id:planRef,kind:'native_owner_action_roll_plan',campaignId:c,sceneId:r.sceneId,actorId:a,ownerUserId:source.principal,input:structuredClone(input),inputHash:hash(input),adjudication,prospectiveRequest:terms,effectPreviewHash:hash(movementPreview?[movementPreview,preview]:preview),conditionHash:hash([legacy,native]),lifeHash:hash(life),status:'planned',executionAuthority:false,effectsCommitted:false,publicationAuthority:false};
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
  const before=planForRequest(c,v.oldRequestRef),after=planForRequest(c,q);if(!verifyPaidModifierTransition(read,c,before.prospectiveRequest,after.prospectiveRequest,v,next.planRef)||v.reAdjudication&&!verifyInterruptedActionReAdjudication(v,before,after)||hash(before.input)!==hash(after.input)&&!verifyInterruptedActionReAdjudication(v,before,after))throw Error('Exact paid Help/Experience modifier or interrupted re-adjudication ancestry required');
  return v;
 }
 function readReplacement(c,q){
  const pointer=read(c,successorKey(q));if(!pointer)return null;
  const v=readPredecessor(c,pointer.newRequestRef);if(v?.oldRequestRef!==q)throw Error('Exact native owner replacement pointer required');return v;
 }
 function interruptionCore(c,q,b,o){
  if(typeof o.readInterruption!=='function'||typeof o.readIncomingDamage!=='function')throw Error('Native completed interruption readers required');
  const row=o.readInterruption(c,q),incoming=row?.incoming,t=incoming?.terms,damage=t&&o.readIncomingDamage(c,t.id),life=readPcLife(c,b.actorId),request=rollStore.readRequest(c,q);
  if(!row||row.terms?.campaignId!==c||row.terms?.requestRef!==q||row.terms?.sceneId!==b.sceneId||row.terms?.actorId!==b.actorId||row.terms?.ownerUserId!==b.ownerUserId||row.publication?.status!=='delivered'||row.publication.messageId!==row.notice?.messageId||row.publication.response?.messageId!==row.notice?.messageId||row.publication.response?.channelId!==rollStore.readDelivery(c,request?.noticeRef)?.channelId||row.notice?.status!=='delivered'||row.notice.kind!=='pre_roll_fear'||row.notice.requestRef!==q||row.notice.bindingHash!==row.bindingHash||hash(row.notice.recipientIds)!==hash([b.ownerUserId])||row.status!=='completed'||!row.completion||row.completion.originalActionBlocked!==false||row.completion.requiresOriginalActionReview!==true||row.completion.deathOutcomeRef||!incoming||incoming.status!=='resolved'||incoming.result?.roll?.success!==true||incoming.result?.id!==t?.id+':roll'||incoming.result?.requestRef!==q||incoming.result?.attackRef!==t?.id||incoming.result?.decisionRef!==t?.decisionRef||incoming.result?.termsHash!==incoming.termsHash||incoming.termsHash!==hash(t)||!t||row.terms?.decisionRef!==t.decisionRef||row.terms?.npcId!==t.npcId||t.campaignId!==c||t.requestRef!==q||t.sceneId!==b.sceneId||t.actorId!==b.actorId||t.ownerUserId!==b.ownerUserId||t.sourceRef!==b.sourceRef||t.sourceRevision!==b.sourceRevision||!damage||damage.kind!=='incoming_damage'||damage.id!=='incoming-damage:'+t.id||damage.request?.campaignId!==c||damage.request?.attackRef!==t.id||damage.request?.expectedRevision!==damage.before?.revision||damage.after?.revision!==damage.before?.revision+1||damage.outcome?.effectsCommitted!==true||damage.outcome?.deathChoiceRequired===true||damage.attack?.id!==t.id||damage.attack?.resultRef!==incoming.result.id||damage.attack?.resultHash!==hash(incoming.result)||damage.attack?.termsHash!==incoming.termsHash||damage.attack?.actorId!==b.actorId||damage.attack?.ownerUserId!==b.ownerUserId||damage.attack?.controlRevision!==request?.controlRevision||damage.attack?.sceneId!==b.sceneId||damage.attack?.sourceRef!==b.sourceRef||damage.attack?.sourceRevision!==b.sourceRevision||damage.ownerChoice?.actorId!==b.actorId||damage.ownerChoice?.ownerUserId!==b.ownerUserId||damage.ownerChoice?.controlRevision!==request?.controlRevision||row.completion.damageRef!==damage.id||row.completion.damageHash!==hash(damage)||!life||life.life?.status!=='active'||life.defenses?.hp?.current<1||hash(life.defenses)!==hash(damage.after))throw Error('Exact completed nonlethal Fear hit and post-hit life evidence required');
  return {row,damage,life};
 }
 function interruptedSnapshot(c,q,o){
  const b=readBinding(c,q),p=b&&planForRequest(c,q),r=rollStore.readRequest(c,q),a=readAction(c,q),hold=rollStore.readFearHold(c,q);
  if(!b||!p||!r||!a||hold?.status!=='held'||hold.campaignId!==c||hold.requestRef!==q||hold.decisionRef!==o.readInterruption?.(c,q)?.terms?.decisionRef||a.status!=='awaiting_player_roll'||a.effectsCommitted!==false||a.campaignId!==c||a.actorId!==b.actorId||a.ownerUserId!==b.ownerUserId||a.sceneId!==b.sceneId||a.sourceRef!==b.sourceRef||a.sourceRevision!==b.sourceRevision||r.status!=='awaiting_player_roll'||r.actorId!==b.actorId||r.ownerUserId!==b.ownerUserId||r.sceneId!==b.sceneId||r.sourceRef!==b.sourceRef||r.sourceRevision!==b.sourceRevision||hash({...r,status:'awaiting_notice'})!==hash({...p.prospectiveRequest,status:'awaiting_notice'})||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||readReplacement(c,q)||r.experience!==0||helperDiceFromTerms(r).length)throw Error('Exact interrupted unrolled owner action without paid modifiers required');
  return {b,p,r,a,hold,core:interruptionCore(c,q,b,o),interruptionRef:o.readInterruption(c,q).incoming.terms.id};
 }
 // Recompile printed terms, one authorized paid modifier, or an exact completed-interruption re-adjudication.
 function replace(c,q,owner,o,experience=null,help=null,renewal=null){
  const old=readBinding(c,q),p=planForRequest(c,q),r=rollStore.readRequest(c,q);
  if(!old||!p||!r||owner.actorId!==old.actorId||owner.ownerUserId!==old.ownerUserId||owner.sceneId!==old.sceneId||owner.controlRevision!==r.controlRevision||!id(owner.interactionId))throw Error('Exact current private owner replacement required');
  const prior=readReplacement(c,q);if(prior)return prior;if(renewal&&(experience||help||r.experience||helperDiceFromTerms(r).length))throw Error('Interrupted re-adjudication cannot silently carry or change paid modifiers');if((p.prospectiveRequest.experience||helperDiceFromTerms(p.prospectiveRequest).length)&&!experience&&!help&&!renewal)throw Error("Paid modifier replacement requires separate adjudication");
  let interrupted=null,replacementInput=p.input;
  if(renewal){
   if(!exact(renewal,'decision,decisionHash,input,interruptionHash,interruptionRef')||!exact(renewal.decision,'decision,difficulty,stakes')||renewal.decision.decision!=='continue'||renewal.decisionHash!==hash(renewal.decision)||typeof renewal.interruptionRef!=='string'||!renewal.interruptionRef||typeof renewal.interruptionHash!=='string'||!/^[a-f0-9]{64}$/.test(renewal.interruptionHash))throw Error('Exact completed-interruption GM re-adjudication required');
   interrupted=interruptedSnapshot(c,q,o);if(renewal.interruptionRef!==interrupted.interruptionRef||renewal.interruptionHash!==hash(interrupted.core))throw Error('Current completed interruption evidence changed');
   const {difficulty:oldDifficulty,stakes:oldStakes,...oldRest}=p.input,{difficulty:newDifficulty,stakes:newStakes,...newRest}=renewal.input;
   if(hash(oldRest)!==hash(newRest)||renewal.decision.difficulty!==newDifficulty||renewal.decision.stakes!==newStakes||!Number.isSafeInteger(newDifficulty)||newDifficulty<5||newDifficulty>30||typeof newStakes!=='string'||!newStakes.trim()||newStakes.length>2000)throw Error('Re-adjudication may only change Difficulty and fictional stakes for the same attempt');
   replacementInput=renewal.input;
  }
  const root=readPlan(c,old.sourceRef),previous=readPredecessor(c,q),depth=(previous?.depth??0)+1;
  if(depth>16)throw Error('Native owner Action Roll replacement history requires curation');
  const ref='owner-action-plan:'+hash([c,old.sourceRef,q]);
  let receipt=null,initial=null;
  const check=()=>{o.check();help?.checkConsent();if(renewal&&hash(interruptionCore(c,q,old,o))!==hash(interrupted.core))throw Error('Completed interruption or post-hit life evidence changed');if(receipt){if(hash(readReplacement(c,q))!==hash(receipt))throw Error('Native replacement changed');currentBinding(c,receipt.newRequestRef,o);}else if(initial&&(hash(readAction(c,q))!==hash(initial)||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||(renewal?rollStore.readFearHold(c,q)?.status!=='held':rollStore.readFearHold(c,q)||readReplacement(c,q))))throw Error('Original owner Action Roll changed');};
  return tx(check,()=>{
   const a=readAction(c,q),notice=rollStore.readDelivery(c,r.noticeRef),hold=rollStore.readFearHold(c,q);
   if(a?.status!=='awaiting_player_roll'||a.effectsCommitted!==false||r.status!=='awaiting_player_roll'||notice?.status!=='delivered'||notice.termHash!==r.termProof.hash||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||(renewal?hold?.status!=='held'||hash(interruptionCore(c,q,old,o))!==hash(interrupted.core):hold)||readReplacement(c,q))throw Error('Only delivered unrolled owner Action Roll with exact replacement evidence may be replaced');
   initial=a;
   let fresh=inspect(replacementInput,o,q,renewal?ref:r.experience||helperDiceFromTerms(r).length?p.id:ref),next=fresh.prospectiveRequest;
   if(renewal){if(fresh.lifeHash!==hash(interrupted.core.life)||next.controlRevision!==r.controlRevision||next.modifier!==r.modifier||next.experience!==r.experience||next.advantage!==r.advantage||next.disadvantage!==r.disadvantage||hash(next.termProof.modifiers)!==hash(r.termProof.modifiers))throw Error('Exact current interrupted owner terms and modifiers required');}
   else if(fresh.lifeHash!==p.lifeHash||fresh.conditionHash!==p.conditionHash||fresh.effectPreviewHash!==p.effectPreviewHash||next.controlRevision!==r.controlRevision||!experience&&!help&&!['modifier','experience','advantage','disadvantage'].some(k=>next[k]!==r[k])||(experience||help)&&['modifier','experience','advantage','disadvantage'].some(k=>next[k]!==r[k]))throw Error('Changed printed roll terms without changed fictional stakes required');
   const pass=renewal?null:inspectPass(c,q,o);check();help?.current();
   const withdrawal=withdrawOwnerRoll(c,q,owner,{check:o.check});
   initial=null;
   let paid=null,helpPaid=null;
   if(experience){
    const source=o.sourceAuthority.inspectReference(old.sourceRef,old.sourceRevision),actor=o.readActorSnapshot(c,old.actorId),exp=sheetExperience(actor,experience.name),approval=o.readExperienceApproval?.(owner.interactionId);
    if(!approval||approval.kind!=='native_owner_experience_approval'||approval.status!=='approved'||approval.interactionId!==owner.interactionId||approval.requestRef!==q||approval.requestHash!==hash(r)||approval.bindingHash!==hash(old)||approval.sourceRef!==source.id||approval.sourceRevision!==source.revision||approval.actorId!==old.actorId||approval.ownerUserId!==old.ownerUserId||approval.hopeCost!==1||hash(approval.experience)!==hash(exp)||hash(approval)!==experience.approvalHash)throw Error('Exact GM relevance and explicit owner Experience approval required');
    const inherited=paidRefs(r,'experience'),inheritedHelps=paidRefs(r,'helper');
    if(r.termProof.modifiers.some(m=>m.stackKey==='owner-experience:'+exp.name)||inherited.length>=16)throw Error('Distinct paid owner Experience required');
    const before=readPcLife(c,old.actorId).hope,change=pcEffectResource({resources:{hope:before.hope,hope_max:before.cap}},'hope',-1),after={...before,hope:change.after,revision:before.revision+1};
    paid={id:costKey(ref),kind:'native_owner_action_experience',campaignId:c,planRef:ref,sourceRef:source.id,sourceRevision:source.revision,actorId:old.actorId,ownerUserId:old.ownerUserId,controlRevision:r.controlRevision,experience:exp,approval,hopeSpent:1,beforeHope:before,afterHope:after,effectsCommitted:true,...(inherited.length?{inherited}:{}),...(inheritedHelps.length===1?{inheritedHelp:inheritedHelps[0]}:inheritedHelps.length?{inheritedHelps}:{})};
    db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after),c,old.actorId);
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,paid.id,JSON.stringify(paid));
    fresh=inspect(p.input,o,q,ref);next=fresh.prospectiveRequest;
    if(fresh.conditionHash!==p.conditionHash||fresh.effectPreviewHash!==p.effectPreviewHash||next.experience!==r.experience+exp.amount||hash(helperDiceFromTerms(next))!==hash(helperDiceFromTerms(r))||hash(readPcLife(c,old.actorId).hope)!==hash(after))throw Error('Exact paid Experience replacement terms required');
   }
   if(help){
    const {authorization,face,claim}=help,drawRef=helpDrawKey(q),payer=authorization.approval.helperActorId;
    if(hash(read(c,drawRef))!==hash(claim)||claim.status!=='claimed'||claim.authorizationHash!==hash(authorization)||hash(readPcLife(c,payer))!==authorization.helperLifeHash||!Number.isSafeInteger(face)||face<1||face>6)throw Error('Exact claimed native Help die required');
    const inherited=paidRefs(r,'experience'),inheritedHelps=paidRefs(r,'helper');
    helpPaid={id:helpCostKey(ref),kind:'native_owner_action_help',campaignId:c,planRef:ref,sourceRef:old.sourceRef,sourceRevision:old.sourceRevision,controlRevision:r.controlRevision,drawRef,authorization,face,hopeSpent:1,beforeHope:authorization.beforeHope,afterHope:authorization.afterHope,effectsCommitted:true,...(inherited.length?{inherited}:{}),...(inheritedHelps.length?{inheritedHelps}:{})};
    db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(helpPaid.afterHope),c,payer);
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,helpPaid.id,JSON.stringify(helpPaid));
    db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...claim,status:'recorded',face,costRef:helpPaid.id}),c,drawRef);
    fresh=inspect(p.input,o,q,ref);next=fresh.prospectiveRequest;
    if(fresh.lifeHash!==p.lifeHash||fresh.conditionHash!==p.conditionHash||fresh.effectPreviewHash!==p.effectPreviewHash||next.experience!==r.experience||hash(helperDiceFromTerms(next))!==hash([...helperDiceFromTerms(r),face])||hash(readPcLife(c,payer).hope)!==hash(helpPaid.afterHope))throw Error('Exact paid Help replacement terms required');
   }
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,ref,JSON.stringify(fresh));
   const prepared=activatePlan(fresh,o);
   receipt={id:predecessorKey(next.id),kind:'native_owner_action_replacement',campaignId:c,sourceRef:old.sourceRef,sourceRevision:old.sourceRevision,sceneId:old.sceneId,actorId:old.actorId,ownerUserId:old.ownerUserId,interactionId:owner.interactionId,oldRequestRef:q,newRequestRef:next.id,rootRequestRef:root.prospectiveRequest.id,depth,oldBindingHash:hash(old),newBindingHash:hash(prepared.binding),oldActionAfter:withdrawal.actionAfter,withdrawalHash:hash(withdrawal),priorPass:pass,...(renewal?{reAdjudication:{kind:'completed_fear_hit',interruptionRef:renewal.interruptionRef,interruptionHash:renewal.interruptionHash,decisionHash:renewal.decisionHash,oldInputHash:hash(p.input),newInputHash:hash(fresh.input)}}:{}),...(paid?{experienceRef:paid.id,experienceHash:hash(paid)}:{}),...(helpPaid?{helpRef:helpPaid.id,helpHash:hash(helpPaid)}:{}),effectsCommitted:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,successorKey(q),JSON.stringify({receiptRef:receipt.id,receiptHash:hash(receipt),newRequestRef:next.id}));
   return receipt;
  });
 }
 // Native Help: transport must supply two independently observed
 // choices, qualified contextual delivery
 // and cross-audience consent.
 function replaceWithHelp(c,q,owner,offerRef,o){
  const b=readBinding(c,q),r=rollStore.readRequest(c,q),p=planForRequest(c,q),prior=readReplacement(c,q);
  if(!b||!r||!p||!id(offerRef)||owner.actorId!==b.actorId||owner.ownerUserId!==b.ownerUserId||owner.sceneId!==b.sceneId||owner.controlRevision!==r.controlRevision||!id(owner.interactionId)||typeof o.rng!=='function')throw Error('Exact native Help replacement owner required');
  if(prior){
   const paid=prior.helpRef&&read(c,prior.helpRef);
   if(!paid||prior.interactionId!==owner.interactionId||paid.authorization.approval.id!==offerRef)throw Error('Original action already replaced');
   return prior;
  }
  const drawRef=helpDrawKey(q);
  function capture(){
   const {a}=currentBinding(c,q,o),notice=rollStore.readDelivery(c,r.noticeRef),pub=rollStore.readNoticePublication(c,q);
   if(a.status!=='awaiting_player_roll'||a.effectsCommitted!==false||r.status!=='awaiting_player_roll'||notice?.status!=='delivered'||pub?.status!=='delivered'||notice.termHash!==r.termProof.hash||pub.response?.messageId!==notice.messageId||hash(notice.recipientIds)!==hash([b.ownerUserId])||rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q)||rollStore.readFearHold(c,q))throw Error('One eligible uninterrupted Help target required');
   inspectPass(c,q,o);
   const authorization=captureHelpAuthorization(c,r,b,owner,offerRef,o,readPcLife),priorHelps=readHelps(c,q);if(priorHelps.some(v=>v.authorization.approval.helperActorId===authorization.approval.helperActorId||v.authorization.approval.helperOwnerUserId===authorization.approval.helperOwnerUserId))throw Error('Distinct independent Help owner required');if(authorization.approval.noticeHash!==hash(notice)||authorization.approval.publicationHash!==hash(pub))throw Error('Exact delivered Help target evidence required');return authorization;
  }
  if((readPredecessor(c,q)?.depth??0)>=16)throw Error('Native owner Action Roll replacement history requires curation');
  const authorization=capture(),signature=hash(authorization),current=()=>{if(hash(capture())!==signature)throw Error('Native Help authorization changed');};
  const checkConsent=()=>{o.check();const a=authorization.approval,s=o.sourceAuthority.inspectReference(a.helperSourceRef,a.helperSourceRevision);if(!o.sourceAuthority.revalidate(s)||hash(o.readHelpApproval(c,offerRef))!==hash(a)||hash(o.readHelpInvitation(c,a.invitationRef))!==hash(authorization.invitation)||authorization.choices.some(v=>hash(o.readHelpChoice(v.choice.interactionId))!==hash(v.choice)||hash(o.readHelpInteraction(v.choice.interactionId))!==hash(v.transport)))throw Error('Native Help consent changed');};
  const claim={id:drawRef,kind:'native_owner_help_draw',campaignId:c,requestRef:q,authorizationHash:signature,status:'claimed',face:null,effectsCommitted:false};
  tx(current,()=>{if(read(c,drawRef))throw Error('Native Help entropy already claimed; no redraw');db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,drawRef,JSON.stringify(claim));});
  let face=null;
  try{
   current();face=o.rng(6);if(!Number.isSafeInteger(face)||face<1||face>6)throw Error('Native helper d6 out of range');
   current();
   return replace(c,q,owner,o,null,{authorization,face,claim,current,checkConsent});
  }catch(error){
   try{tx(()=>{},()=>{if(hash(read(c,drawRef))===hash(claim))db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...claim,status:'held',face:Number.isSafeInteger(face)?face:null}),c,drawRef);});}catch{}
   throw error;
  }
 }
 function checkReplacementChain(c,q,b){
  if(!b.planRef||creating.has(hash([c,q])))return;
  const root=readPlan(c,b.sourceRef)?.prospectiveRequest.id;let ref=q,depth=null;
  for(let i=0;i<16&&ref!==root;i++){
   const row=readPredecessor(c,ref),before=row&&planForRequest(c,row.oldRequestRef),after=planForRequest(c,ref);
   if(!row||row.rootRequestRef!==root||depth!==null&&row.depth!==depth||hash(before?.input)!==hash(after?.input)&&!verifyInterruptedActionReAdjudication(row,before,after))throw Error('Exact bounded owner Action Roll replacement chain required');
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
  const p=planForRequest(c,q);
  if(attackStressFeature(p.input.effect.request))pcAttack.payPcAttackCost(p.input.effect.request,q,attemptRef,p.lifeHash);
 }
 function ports(c,q,o){
  const {p}=arm(c,q,o),a=p.adjudication;
  const extension=p.prospectiveRequest.termProof.modifiers.find(v=>v.stackKey==='weapon:extending');
  const termReader=createRollTermsReader({readActorSnapshot:o.readActorSnapshot,readTraitConsumableModifier,...modifiers(p.input,o,p.id,extension)});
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
 function inspectReview(c,q,o){
  const initial=rollStore.readOriginalRoll(c,q),plan=planForRequest(c,q);
  if(!initial||plan?.input.effect.kind!=='attack'||read(c,resultKey(q)))return null;
  if(plan.input.effect.request.rerollOnMiss!==true)return null;
  const {b}=arm(c,q,o),source=o.sourceAuthority.inspectReference(b.sourceRef,b.sourceRevision);
  const original=o.readOwnerRollChoice(initial.interactionId),binding=observed(c,q,original,o);
  if(initial.interactionBindingHash!==binding.bindingHash)throw Error('Exact original owner roll review evidence required');
  const roll=ports(c,q,o).ownerInspector.inspect(source,{requestRef:q,rollRef:initial.id});
  return roll.success?null:{source,original,roll};
 }
 const reviewing=new Map();
 function chooseReview(c,q,choice,o){
  const k=hash([c,q]),choiceHash=hash(choice);
  const current=()=>{
   o.check();
   const review=inspectReview(c,q,o),receipt=o.readRollReviewInteraction?.(choice.interactionId),notice=rollStore.readReviewNotice(c,q);
   const binding=receipt?.binding;
   if(!review||receipt?.ack!=='deferred'||receipt.processing!=='pending'||binding?.kind!=='discord_command'||
     binding.id!==choice.interactionId||binding.campaignId!==c||binding.requestRef!==q||binding.principal!==review.source.principal||
     binding.actorId!==review.original.actorId||binding.sceneId!==review.source.scene||binding.channelId!==review.original.channelId||
     receipt.bindingHash!==choice.bindingHash||hash(binding)!==choice.bindingHash||notice?.messageId!==choice.messageId||
     binding.commandHash!==hash(['button','review',q,choice.createdTimestamp,choice.messageId,choice.decision])||hash(choice)!==choiceHash)
    throw Error('Exact observed owner roll review choice required');
  };
  if(reviewing.has(k))throw Error('Owner roll review already active');
  try{reviewing.set(k,choiceHash);return rollStore.resolveReview(c,q,choice,{check:current,rng:o.rng});}
  finally{reviewing.delete(k);}
 }
 const authorizeReview=(c,q,choice)=>reviewing.get(hash([c,q]))===hash(choice);
 function readIntrinsic(c,q){
  const row=read(c,resultKey(q));if(!row)return null;
  const b=readBinding(c,q),settlement=read(c,'action-roll:'+q),dice=rollStore.readResultForRequest(c,q),effect=row.effectRef?read(c,row.effectRef):null;
  if(!b||!settlement||!dice||row.kind!=='native_owner_action_intrinsic'||row.id!==resultKey(q)||row.campaignId!==c||row.requestRef!==q||row.sourceRef!==b.sourceRef||row.sourceRevision!==b.sourceRevision||row.actorId!==b.actorId||row.bindingHash!==hash(b)||row.settlementHash!==hash(settlement)||row.request.rollRef!==dice.id||row.result.success!==settlement.evidence.result.success||row.result.duality!==settlement.evidence.result.duality||row.effectsCommitted!==true||row.allActionConsequencesCommitted!==(row.result.success&&['Hope','Critical'].includes(row.result.duality))||row.result.success!==!!effect||effect&&(hash(effect)!==row.effectHash||!verifyOwnerRolledEffect(db,effect)))throw Error('Native owner Action Roll intrinsic ancestry requires reconciliation');
  checkReplacementChain(c,q,b);
  const plannedEffect=planForRequest(c,q)?.input.effect,planned=plannedEffect?.request;
  if(plannedEffect?.movement){
   const move=read(c,row.movementRef);
   if(!move||hash(move)!==row.movementHash||hash(move.request)!==hash(plannedEffect.movement)||!verifyOwnerRolledEffect(db,move))
    throw Error('Exact bundled movement ancestry required');
  }else if(row.movementRef||row.movementHash)throw Error('Unexpected bundled movement ancestry');
  if(attackStressFeature(planned)){
   const cost=pcAttack.readPcAttackCost(c,q);
   if(!cost||cost.feature!==attackStressFeature(planned)||(cost.attemptId
    ?row.weaponCostRef!==cost.id||row.weaponCostHash!==hash(cost)||cost.attemptId!==rollStore.readDiceAttempt(c,q)?.id||
     cost.requestHash!==hash(planned)||cost.afterHash!==hash(settlement.before)
    :row.weaponCostRef||row.weaponCostHash||cost.effectsCommitted!==true||cost.feature!=='Devastating'))
    throw Error('Native paid weapon cost ancestry requires reconciliation');
  }else if(row.weaponCostRef||row.weaponCostHash)throw Error('Unexpected paid weapon cost');
  if(planned?.thrown){
   const thrown=readThrow(c,q);
   if(!thrown||thrown.id!==row.weaponDispositionRef||hash(thrown)!==row.weaponDispositionHash||
    thrown.kind!=='native_weapon_throw'||hash(thrown.input)!==hash(planned)||
    hash(thrown.proof)!==hash({requestRef:q,rollRef:dice.id,planHash:b.planHash,settlementHash:hash(settlement),choiceHash:dice.interactionBindingHash}))
    throw Error('Native thrown weapon disposition requires reconciliation');
  }else if(row.weaponDispositionRef||row.weaponDispositionHash)throw Error('Unexpected weapon disposition');
  const expected={...settlement.actionAfter,revision:settlement.actionAfter.revision+1,ownerActionConsequenceRef:row.id,...(row.allActionConsequencesCommitted?{status:'resolved'}:{})};
  if(hash(row.actionAfter)!==hash(expected)||row.publicationAuthority!==false)throw Error('Native owner Action Roll intrinsic lifecycle changed');
  return row;
 }
 function settle(c,q,choice,o){
  const binding=observed(c,q,choice,o),old=readIntrinsic(c,q);
  const dice=rollStore.readResultForRequest(c,q),attempt=rollStore.readDiceAttempt(c,q);
  if(!dice||attempt?.status!=='recorded'||dice.interactionId!==binding.interactionId||dice.interactionBindingHash!==binding.bindingHash)throw Error('Exact recorded owner Action Roll dice required; recovery cannot draw');
  if(old)return old;
  if(inspectReview(c,q,o)&&rollStore.readReviewChoice(c,q)?.status!=='recorded')throw Error('Owner must resolve the failed roll review before settlement');
  const {p,r,b}=arm(c,q,o),source=o.sourceAuthority.inspectReference(b.sourceRef,b.sourceRevision),{ownerInspector}=ports(c,q,o);
  const result=ownerInspector.inspect(source,{requestRef:q,rollRef:dice.id});let saved;
  const attack=p.input.effect.kind==='attack';
  const cost=attack&&pcAttack.readPcAttackCost(c,q);
  if(attackStressFeature(p.input.effect.request)&&(!cost||cost.attemptId!==attempt.id||hash(cost.before)!==p.lifeHash))
   throw Error('Exact pre-roll weapon attack payment required');
  const {movement,movementAfter}=p.input.effect;
  const projectedRanges=movement&&!movementAfter?previewMovement(movement,o,q).after:undefined;
  if(attack&&result.success)pcAttack.claimPcAttackDamage(c,q,{check:()=>{o.check();currentBinding(c,q,o);},request:p.input.effect.request,options:o,projectedRanges});
  const check=()=>{o.check();if(!o.sourceAuthority.revalidate(source)||hash(observed(c,q,choice,o))!==hash(binding)||hash(rollStore.readResultForRequest(c,q))!==hash(dice))throw Error('Owner Action Roll settlement authority changed');if(saved){if(hash(readIntrinsic(c,q))!==hash(saved)||hash(readAction(c,q))!==hash(saved.actionAfter))throw Error('Owner Action Roll settlement changed');}else currentBinding(c,q,o);};
  return tx(check,()=>{
   const action=readAction(c,q);
   if(action.status==='awaiting_player_roll')transition({campaignId:c,actionId:q,expectedRevision:action.revision,sourceRef:q+':roll:'+dice.id,to:'ready_to_resolve'},{check:()=>{o.check();ownerInspector.inspect(source,{requestRef:q,rollRef:dice.id});}});
   const prior=readAction(c,q),life=readPcLife(c,b.actorId),settlement=commitActionRoll({campaignId:c,requestRef:q,rollRef:dice.id,expectedActionRevision:prior.revision,expectedHopeRevision:life.hope.revision,expectedLifeRevision:life.life.revision},{sourceAuthority:o.sourceAuthority,ownerInspector,rollStore,readEncounter:(c,s)=>readEncounter(c,s,o),check:o.check});
   if(hash(settlement.before)!==(cost?.afterHash??p.lifeHash)||hash(settlement.evidence.result)!==hash(result))throw Error('Exact planned owner Action Roll settlement required');
   const proof={requestRef:q,rollRef:dice.id,planHash:hash(p),settlementHash:hash(settlement),choiceHash:binding.bindingHash};
   let move=movement&&!movementAfter?commitMovement(movement,o,{requestRef:q,proof}):null;
   const effect=!result.success?null:attack?pcAttack.commitPcAttack(p.input.effect.request,{...o,readPcLife},{requestRef:q,proof,critical:result.duality==='Critical',total:result.total}):(p.input.effect.kind==='movement'?commitMovement:commitClear)(p.input.effect.request,o,{requestRef:q,proof});
   if(movementAfter)move=commitMovement(movement,o,{requestRef:q,proof});
   const thrown=attack&&p.input.effect.request.thrown?settleThrow(p.input.effect.request,proof,o):null;
   const complete=result.success&&['Hope','Critical'].includes(result.duality),a=readAction(c,q),after={...a,revision:a.revision+1,ownerActionConsequenceRef:resultKey(q),...(complete?{status:'resolved'}:{})};
   saved={id:resultKey(q),kind:'native_owner_action_intrinsic',campaignId:c,requestRef:q,sourceRef:b.sourceRef,sourceRevision:b.sourceRevision,actorId:b.actorId,request:{campaignId:c,requestRef:q,rollRef:dice.id},bindingHash:hash(b),settlementHash:hash(settlement),effectRef:effect?.id??null,effectHash:effect?hash(effect):null,...(move?{movementRef:move.id,movementHash:hash(move)}:{}),...(thrown?{weaponDispositionRef:thrown.id,weaponDispositionHash:hash(thrown)}:{}),...(cost?{weaponCostRef:cost.id,weaponCostHash:hash(cost)}:{}),result:{success:result.success,duality:result.duality},actionAfter:after,effectsCommitted:true,allActionConsequencesCommitted:complete,publicationAuthority:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,saved.id,JSON.stringify(saved));db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(after),c,q);return saved;
  });
 }
 function readHelps(c,q){const p=planForRequest(c,q);if(!p)return [];const refs=paidRefs(p.prospectiveRequest,'helper'),faces=helperDiceFromTerms(p.prospectiveRequest);if(refs.length!==faces.length)throw Error('Exact historical paid Help required');if(!refs.length)return [];checkReplacementChain(c,q,readBinding(c,q));return refs.map((ref,i)=>{const cost=inheritedCost(c,ref,'owner-action-help:');if(!verifyPaidHelp(read,c,cost.planRef,cost)||faces[i]!==cost.face)throw Error('Exact historical paid Help required');return cost;});}
 return Object.freeze({allowRequest,validateCurrent,beforeDraw,authorizeReview,readBinding,activateNativeOwnerActionRoll:activate,inspectNativeOwnerActionRollBinding:arm,nativeOwnerActionRollPorts:ports,drawNativeOwnerActionRoll:draw,settleNativeOwnerActionRoll:settle,inspectNativeOwnerRollReview:inspectReview,chooseNativeOwnerRollReview:chooseReview,readNativeOwnerActionIntrinsic:readIntrinsic,previewNativeOwnerActionRollPlan:(r,o)=>execute(r,o,true),prepareNativeOwnerActionRollPlan:(r,o)=>execute(r,o),readNativeOwnerActionRollPlan:readPlan,readNativeOwnerActionPlanForRequest:planForRequest,inspectNativeOwnerActionInterruptedRenewal:(c,q,o)=>interruptedSnapshot(c,q,o),readNativeOwnerActionReplacement:readReplacement,readNativeOwnerActionPredecessor:readPredecessor,replaceNativeOwnerActionRoll:(c,q,owner,o,experience)=>replace(c,q,owner,o,experience),replaceNativeOwnerActionAfterInterruption:(c,q,owner,o,renewal)=>replace(c,q,owner,o,null,null,renewal),replaceNativeOwnerActionWithHelp:replaceWithHelp,readNativeOwnerActionHelps:readHelps,readNativeOwnerActionHelp(c,q,ref=null){const rows=readHelps(c,q);return ref?rows.find(v=>v.id===ref)??null:rows.at(-1)??null;},readNativeOwnerHelpDraw:(c,q)=>read(c,helpDrawKey(q)),readNativeOwnerActionExperience(c,q){const p=planForRequest(c,q);return p?read(c,costKey(p.id)):null;},inspectNativeOwnerActionRollPlan(c,source,o){const row=readPlan(c,source);if(!row||hash(inspect(row.input,o))!==hash(row))throw Error('Current native owner Action Roll plan required');return row;}});
}
