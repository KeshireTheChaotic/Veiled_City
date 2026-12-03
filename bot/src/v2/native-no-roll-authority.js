import {createHash} from 'node:crypto';
import {availableSheetExperiences,followupExperienceReceiptPrefix} from './pending-experience-offers.js';
import {helpInvitationPrefix} from './native-help-offers.js';
import {RANGE_BANDS} from './rules/encounter-state.js';
import {createBlazeFinalAction,pendingBlaze,blazeActionRef} from './native-blaze-final-action.js';
import {attackStressCost,compileWeaponThrow,extraTargetWeaponRule,hasDevastating,hasExtending,pairedWeaponRule,sheetWeapons} from './rules/pc-attack.js';
import {alternateWeaponProfile} from './rules/srd-alternate-weapon-profiles.js';
import {sourcedThrowProfile} from './rules/srd-throw-profiles.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const prefix='pc-no-roll:',move='movement.resolve_no_roll',clear='condition.clear_no_roll',blazeKind='blaze.final_action',attackKind='attack.npc';
/** One generic no-roll family using existing owner/GM adjudication and native
 * consequences. Model selects fictional terms, never raw actor or range IDs. */
/** Stable read-only preparation projection, never an executed action. */
export function ownerRollPlanProjection(plan){
 const t=plan.prospectiveRequest,value={receipt_ref:'pc-no-roll:roll-plan:'+t.id,operation:'owner_action_roll_preparation',status:'awaiting_notice',source_ref:t.sourceRef,source_revision:t.sourceRevision,actor_ref:t.actorId,request_ref:t.id,trait:plan.input.trait,difficulty:t.difficulty,modifier:t.modifier,...(plan.input.contextual?{advantage:t.advantage,disadvantage:t.disadvantage}:{}),stakes:t.stakes,plan_hash:hash(plan),effects_committed:false,activation_authorized:false,disclosure:{recipient_ids:[t.ownerUserId],npc_knowledge:false}};
 return Object.freeze({...value,receipt_hash:hash(value)});
}
export function createNativeNoRollAuthority({actionStore,authorities:o,followup=null,help=null}){
 const {sourceAuthority:sa,gmSourceAuthority:ga}=o;
 // A dead owner may only read back their own completed Blaze final action:
 // its exact authenticated source names them, and live control has ended.
 function owner(source,allowDead=false){
  if(allowDead){
   o.check();const a=source.actors?.length===1&&o.readActor(source.campaign,source.actors[0]);
   if(a?.kind==='pc'&&actionStore.readPcLife(source.campaign,a.id)?.life?.status==='dead'&&a.ownerUserId===source.principal&&source.recipients?.length===1&&source.recipients[0]===source.principal)return a;
  }
  o.check();if(!sa.revalidate(source)||source.recipients?.length!==1||source.recipients[0]!==source.principal)return null;
  const control=sa.inspectControl(source);if(control.role!=='owner'||control.kind!=='pc')return null;
  const event=sa.eventForReference(source.id),message=o.readMessage(source.campaign,event.messageId),a=o.readActor(source.campaign,control.actorId);
  if(control.role!=='owner'||control.kind!=='pc'||a?.status!=='active'||a.ownerUserId!==source.principal||a.controllerUserId!==source.principal||a.sceneId!==source.scene||message?.origin==='discord_component'||message?.deleted!==false)return null;
  return a;
 }
 const ref=s=>prefix+hash([s.campaign,s.id]);
 const blaze=createBlazeFinalAction({actionStore,sourceAuthority:sa,readActorSnapshot:o.readActorSnapshot}),blazeRef=s=>prefix+'blaze:'+hash([s.campaign,s.id,s.revision]);
 // A completed Blaze final action from this exact owner declaration, if any.
 function blazeReceipt(s,a){
  const request=actionStore.readPcLife(s.campaign,a.id)?.life?.deathState?.request;
  if(typeof request!=='string'||!request.startsWith('incoming-death:'))return null;
  const final=actionStore.readIncomingDeathOutcome(s.campaign,request.slice('incoming-death:'.length))?.blazeFinal;
  return final?.proof?.actionRef===blazeActionRef(s.campaign,s)?final:null;
 }
 function terms(s,a){const gm=ga.authenticate(ga.issueWorldFrame({campaignId:s.campaign,sceneId:s.scene}));return {campaignId:s.campaign,sceneId:s.scene,actorId:a.id,sourceRef:s.id,sourceRevision:s.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'resolved_no_roll'};}
 function ranges(s,a,{complete=true}={}){
  const encounter=actionStore.readEncounter(s.campaign,s.scene,o);
  if(!encounter?.actorIds.includes(a.id))return [];
  const npcs=encounter.actorIds.filter(id=>o.readActor(s.campaign,id)?.kind==='npc'&&o.readActor(s.campaign,id)?.controllerUserId===null);
  const contacts=actionStore.describeTargets(s,o).targets.map(t=>actionStore.inspectTarget(s,t.target_ref,o));
  const eligible=complete?npcs:npcs.filter(npcId=>contacts.some(t=>t.targetActorId===npcId));
  if(!eligible.length||complete&&eligible.length>16)return [];
  const rows=[];
  for(const npcId of eligible){
   const matches=contacts.filter(t=>t.targetActorId===npcId);
   if(matches.length!==1){if(complete)return [];continue;}
   const target=matches[0];let range;
   try{range=actionStore.inspectEncounterRange(s.campaign,s.scene,a.id,npcId,o);}catch(error){if(complete)throw error;continue;}
   rows.push({npcId,targetRef:target.targetRef,label:target.label,range});
  }
  return rows.sort((a,b)=>a.targetRef.localeCompare(b.targetRef));
 }
 function deliveredConditions(s,a){
  const c=s.campaign,window=actionStore.readNativePcReactionConditionWindow(c,a.id);
  if(window.complete!==true||window.family!=='native_pc_reaction_condition')return [];
  return window.conditions.filter(condition=>{
   if(condition.ownerUserId!==s.principal||condition.sceneId!==s.scene)return false;
   const effect=actionStore.readGroupReactionEffect(c,condition.requestRef),r=actionStore.readGroupReactionRollRequest(c,condition.requestRef);
   if(!effect||!r)return false;
   const {row}=actionStore.inspectGroupReactionOwnerPublication(c,r.id,'outcome',o);
   return row?.status==='delivered'&&r.ownerUserId===s.principal&&r.actorId===a.id;
  });
 }
 function clearable(s,a){
  return deliveredConditions(s,a).filter(v=>v.status==='active'&&v.expiry==='until_cleared'&&actionStore.readGroupReactionCompletion(s.campaign,actionStore.readGroupReactionEffect(s.campaign,v.requestRef).parentRef));
 }
 // Owner-private current condition state is read-only evidence, not a new
 // effect. Bind it to the same source and publication dependency machinery.
 const conditionRef=s=>prefix+'condition-window:'+hash([s.campaign,s.id]);
 function conditionState(s){
  const a=owner(s);if(!a)return null;
  const rows=deliveredConditions(s,a);
  if(!rows.length)return null;
  if(rows.length>32)throw Error('Native delivered condition window requires curation');
  const value={receipt_ref:conditionRef(s),operation:'condition_state',source_ref:s.id,source_revision:s.revision,actor_ref:a.id,status:'available',conditions:rows.map(v=>({condition:v.condition,status:v.status,expiry:v.expiry,...(v.maxMovement?{max_movement:v.maxMovement}:{})})),effects_committed:false,disclosure:{recipient_ids:[s.principal],npc_knowledge:false}};
  if(!owner(s))throw Error('Condition owner changed');
  return Object.freeze({...value,receipt_hash:hash([value,rows])});
 }
 function experienceOptions(s){
  const a=owner(s);return a?availableSheetExperiences(o.readActorSnapshot(s.campaign,a.id),actionStore.readPcLife(s.campaign,a.id)):[];
 }
 function rolledMovement(s,a,base,distance,updates){
  if(!RANGE_BANDS.includes(distance)||!Array.isArray(updates)||updates.some(v=>!exact(v,'band,target_ref')||!RANGE_BANDS.includes(v.band))||new Set(updates.map(v=>v.target_ref)).size!==updates.length)
   throw Error('Closed movement terms required');
  const rows=ranges(s,a);
  if(!rows.length||rows.length!==updates.length||rows.some(v=>!updates.some(u=>u.target_ref===v.targetRef)))throw Error('Complete entitled movement terms required');
  return {...base,distance,updates:rows.map(v=>({npcId:v.npcId,band:updates.find(u=>u.target_ref===v.targetRef).band,expectedRangeHash:hash(v.range)}))};
 }
 function prepareRolled(s,input,decision){
  const a=owner(s),{movement,...p}=input.action?.parameters??{},kind=input.action?.kind;
  if(!a||input.source_ref!==s.id||input.actor_ref!==a.id||input.expected_revision!==s.revision||!decision||decision.decision!=='roll')throw Error('Current owner rolled action required');
  const base={...terms(s,a),resolution:'requires_roll'};let effect;
  if(kind===move){
   if(movement!==undefined||!exact(p,'distance,updates'))throw Error('Closed movement terms required');
   effect={kind:'movement',request:rolledMovement(s,a,base,p.distance,p.updates)};
  }else if(kind===clear){
   if(movement!==undefined||!exact(p,'condition_ref')||!clearable(s,a).some(v=>v.id===p.condition_ref))throw Error('Current delivered owner condition required');
   effect={kind:'condition_recovery',request:{...base,conditionRef:p.condition_ref}};
  }else if(kind===attackKind){
   // SRD attack roll: the weapon trait against the target Difficulty, both native.
   if(!(exact(p,'target_ref,weapon')||exact(p,'alternate,target_ref,weapon')&&p.alternate===true||exact(p,'target_ref,thrown,weapon')&&p.thrown===true||exact(p,'devastating,target_ref,weapon')&&p.devastating===true||
    exact(p,'additional_target,target_ref,weapon')||exact(p,'additional_target,target_ref,thrown,weapon')&&p.thrown===true||
    exact(p,'additional_targets,target_ref,weapon')&&Array.isArray(p.additional_targets)&&p.additional_targets.length<=12))throw Error('Closed attack terms required');
   const targets=ranges(s,a,{complete:false}),row=targets.find(v=>v.targetRef===p.target_ref),weapon=sheetWeapons(o.readActorSnapshot(s.campaign,a.id)?.data).find(w=>w.name===p.weapon);
   if(!row||!weapon)throw Error('Current visible target and sheet weapon required');
   let bundledMove,destination;
   const movementAfter=movement?.after===true;
   if(movement!==undefined){
    if(!(exact(movement,'distance,updates')||exact(movement,'after,distance,updates')&&movementAfter)||
      !['Melee','Very Close','Close'].includes(movement.distance))throw Error('Movement with an attack must be within Close range');
    bundledMove=rolledMovement(s,a,base,movement.distance,movement.updates);
    destination=actionStore.previewNativePcMovement(bundledMove,o).after;
   }
   const projected=movementAfter?undefined:destination;
   const attackRange=target=>projected?.find(range=>[range.first,range.second].includes(target.npcId))??target.range;
   const describeTarget=ref=>{
    const target=targets.find(v=>v.targetRef===ref);
    if(!target||target.npcId===row.npcId)throw Error('Distinct visible paid attack target required');
    return {npcId:target.npcId,expectedRangeHash:hash(attackRange(target)),primaryRef:row.targetRef,targetRef:target.targetRef};
   };
   let additionalTarget,additionalTargets,paidTargetFeature,primaryTargetRef;
   if(Object.hasOwn(p,'additional_target')){
    paidTargetFeature=pairedWeaponRule(weapon);
    if(!paidTargetFeature)throw Error('Printed paid attack feature required');
    additionalTarget=describeTarget(p.additional_target);
    if(paidTargetFeature.secondTargetRange)additionalTarget.pairHash=hash(actionStore.inspectEncounterRange(s.campaign,s.scene,row.npcId,additionalTarget.npcId,o));
   }else if(p.additional_targets){
    paidTargetFeature=extraTargetWeaponRule(weapon);
    if(!paidTargetFeature||(!p.additional_targets.length&&!paidTargetFeature.includesPrimary))throw Error('Exact printed multi-target terms required');
    additionalTargets=p.additional_targets.map(describeTarget);
    if(!additionalTargets.length)primaryTargetRef=row.targetRef;
   }
   const rerollOnMiss=sourcedThrowProfile(weapon)?.rerollOnMiss===true;
   const request={...base,npcId:row.npcId,weapon,expectedRangeHash:hash(attackRange(row)),...(p.thrown?{thrown:true}:{}),...(p.devastating?{devastating:true}:{}),...(p.alternate?{alternate:true}:{}),...(rerollOnMiss?{rerollOnMiss}:{}),
    ...(additionalTarget?{additionalTarget}:{}),...(additionalTargets?{additionalTargets}:{}),...(primaryTargetRef?{primaryTargetRef}:{})},preview=actionStore.previewPcAttack(request,o,undefined,projected);
   effect={kind:'attack',request,...(bundledMove?{movement:bundledMove}:{}),...(movementAfter?{movementAfter:true}:{})};decision={...decision,trait:preview.trait,difficulty:preview.difficulty};
   if(bundledMove)decision.stakes+=' Move '+bundledMove.distance+(movementAfter?' after':' before')+' the attack, ending '+destination.find(range=>[range.first,range.second].includes(row.npcId)).band+' from '+row.label+'. This movement happens whether the attack hits or misses.';
   if(p.devastating)decision.stakes+=' Rolling marks 1 Stress (Devastating): the damage die is a d20, whether the attack hits or misses.';
   if(rerollOnMiss)decision.stakes+=' On a miss, you can keep the result or reroll with disadvantage.';
   if(preview.alternate)decision.stakes+=' Alternate '+weapon.name+' attack ('+preview.alternate.trait+', '+preview.alternate.range+', '+preview.alternate.damage+' '+weapon.damageType+').';
   if(preview.extending)decision.stakes+=' Extending applies '+preview.extending+' to the attack roll at the selected range.';
   if(paidTargetFeature)decision.stakes+=' Rolling marks '+attackStressCost(request)+' Stress ('+paidTargetFeature.feature+'). One attack roll is compared separately for '+preview.targets.map(target=>target.label+' (Difficulty '+target.difficulty+')').join(' and ')+'.';
   if(preview.minionOverflow?.eligibleCount)decision.stakes+=' Enough damage to a Minion can defeat additional Minions that this roll would also hit, starting with the closest.';
   if(p.thrown)decision.stakes+=preview.weaponRetention==='returned'?' The weapon returns to your hand on a hit or miss.':
    preview.weaponRetention==='stockpiled'?' Another weapon from the stock remains ready on a hit or miss.':
    ' The thrown weapon is unequipped whether the attack hits or misses.';
  }else throw Error('Unknown rolled owner operation');
  const exp=decision.experience_offer==null?null:experienceOptions(s)[decision.experience_offer];if(decision.experience_offer!=null&&!exp)throw Error("Current GM-approved sheet Experience required");
  const plan=actionStore.prepareNativeOwnerActionRollPlan({declaration:decision.declaration,trait:decision.trait,difficulty:decision.difficulty,stakes:decision.stakes,effect,...(decision.odds?{contextual:decision.odds}:{}),...(exp?{experienceOffer:{name:exp.name,amount:exp.amount}}:{})},o);
  return ownerRollPlanProjection(plan);
 }
 function inspect(s,receiptRef){
  if(receiptRef.startsWith(helpInvitationPrefix)&&help)return help.inspect(s,receiptRef);
  if(receiptRef.startsWith(followupExperienceReceiptPrefix)&&followup)return followup.inspect(s,receiptRef);
  if(receiptRef.startsWith(prefix+'roll-plan:')){const a=owner(s),plan=a&&actionStore.readNativeOwnerActionRollPlan(s.campaign,s.id);if(!plan||plan.prospectiveRequest.sourceRevision!==s.revision||plan.actorId!==a.id||plan.ownerUserId!==s.principal||receiptRef!==ownerRollPlanProjection(plan).receipt_ref)throw Error('Exact owner roll plan receipt required');const q=plan.prospectiveRequest.id;if(actionStore.readNativeOwnerActionRollBinding(s.campaign,q))actionStore.inspectNativeOwnerActionRollBinding(s.campaign,q,o);else actionStore.inspectNativeOwnerActionRollPlan(s.campaign,s.id,o);return ownerRollPlanProjection(plan);}
  if(receiptRef===blazeRef(s)){
   const a=owner(s,true),final=a&&blazeReceipt(s,a);if(!final)throw Error('Exact completed Blaze final action required');
   const value={receipt_ref:receiptRef,status:'resolved_no_roll',source_ref:s.id,source_revision:s.revision,actor_ref:a.id,operation:'blaze_final_action',final_action:'automatic critical success',after:'the character dies',effects:[{kind:'critical_success',resource:'final_action',amount:1},{kind:'death',resource:'life',amount:1}],effects_committed:true,disclosure:{recipient_ids:[s.principal],npc_knowledge:false}};
   return Object.freeze({...value,receipt_hash:hash([value,final.id,hash(final)])});
  }
  if(receiptRef===conditionRef(s)){const state=conditionState(s);if(!state)throw Error('Current delivered condition state required');return state;}
  const a=owner(s);if(!a||receiptRef!==ref(s))throw Error('Exact private no-roll source required');
  const row=actionStore.readNativePcNoRoll(s.campaign,s.id),r=row?.request;
  if(!row||row.id!==receiptRef||row.ownerUserId!==s.principal||row.actorId!==a.id||row.sceneId!==s.scene||r.sourceRef!==s.id||r.sourceRevision!==s.revision||r.actorId!==a.id||r.resolution!=='resolved_no_roll'||row.effectsCommitted!==true||row.publicationAuthority!==false)throw Error('Exact committed no-roll receipt required');
  const gm=ga.inspectRecordedOrigin(r.gmSourceRef,r.gmSourceRevision);
  if(gm.role!=='ai_gm'||gm.campaignId!==s.campaign||gm.sceneId!==s.scene||gm.actorIds.length!==0)throw Error('Native no-roll GM origin changed');
  let result;
  if(row.kind==='native_pc_movement'){
   if(!RANGE_BANDS.includes(r.distance)||!Array.isArray(row.before)||!Array.isArray(row.after)||row.before.length!==r.updates.length||row.after.length!==row.before.length||row.before.some((v,i)=>{const u=r.updates.find(x=>x.npcId===(v.first===a.id?v.second:v.first));return !u||![v.first,v.second].includes(a.id)||u.expectedRangeHash!==hash(v)||hash(row.after[i])!==hash({...v,band:u.band,authority:'native_owner_movement',movementRef:row.id});}))throw Error('Native movement receipt ancestry changed');
   result={operation:'movement_resolution',distance:r.distance,effects:[{kind:'movement_resolved',resource:'position',amount:1}]};
  }else if(row.kind==='native_pc_condition_clear'){
   const condition=actionStore.readNativePcReactionConditionWindow(s.campaign,a.id).conditions.find(v=>v.id===r.conditionRef);
   if(condition?.status!=='cleared'||condition.clearRef!==row.id||condition.ownerUserId!==s.principal)throw Error('Exact native condition release required');
   result={operation:'condition_recovery',condition:condition.condition,effects:[{kind:'condition_cleared',resource:condition.condition,amount:1}]};
  }else throw Error('Unknown native no-roll receipt');
  const value={receipt_ref:row.id,status:'resolved_no_roll',source_ref:s.id,source_revision:s.revision,actor_ref:a.id,...result,effects_committed:true,disclosure:{recipient_ids:[s.principal],npc_knowledge:false}};
  if(!owner(s))throw Error('No-roll owner changed');
  return Object.freeze({...value,receipt_hash:hash(value)});
 }
 function propose(s,input){
  const a=owner(s),p=input.action?.parameters,kind=input.action?.kind;
  if(kind===blazeKind){
   // A completed Blaze is replayed for its dead owner; otherwise the owner must be current.
   const b=owner(s,true);if(!b||input.source_ref!==s.id||input.actor_ref!==b.id)throw Error('Current private declared action required');
   if(!exact(p,''))throw Error('Closed Blaze final action required');
   if(!blazeReceipt(s,b)){if(!owner(s))throw Error('Current private declared action required');const pending=pendingBlaze(actionStore,s.campaign,b.id);if(!pending)throw Error('Pending Blaze of Glory final action required');blaze.execute(s,b.id,pending.attackRef,{check:o.check});}
   return inspect(s,blazeRef(s));
  }
  if(!a||input.source_ref!==s.id||input.actor_ref!==a.id||actionStore.readNativeOwnerActionRollPlan?.(s.campaign,s.id))throw Error('Current private declared action required');
  // Replay the exact submitted decision, not a second movement using new ranges.
  const prior=actionStore.readNativePcNoRoll(s.campaign,s.id);
  if(prior){
   const projection=inspect(s,ref(s));
   if(kind===move&&prior.kind==='native_pc_movement'&&exact(p,'distance,updates')&&p.distance===prior.request.distance&&Array.isArray(p.updates)&&p.updates.length===prior.request.updates.length){
    const rows=ranges(s,a);if(rows.length===p.updates.length&&new Set(p.updates.map(v=>v.target_ref)).size===p.updates.length&&p.updates.every(v=>exact(v,'band,target_ref')&&prior.request.updates.some(u=>u.npcId===rows.find(x=>x.targetRef===v.target_ref)?.npcId&&u.band===v.band)))return projection;
   }
   if(kind===clear&&prior.kind==='native_pc_condition_clear'&&exact(p,'condition_ref')&&p.condition_ref===prior.request.conditionRef)return projection;
   throw Error('Native no-roll declaration already resolved');
  }
  if(kind===move){
   if(!exact(p,'distance,updates')||!RANGE_BANDS.includes(p.distance)||!Array.isArray(p.updates)||p.updates.some(v=>!exact(v,'band,target_ref')||!RANGE_BANDS.includes(v.band))||new Set(p.updates.map(v=>v.target_ref)).size!==p.updates.length)throw Error('Closed movement terms required');
   const rows=ranges(s,a);if(!rows.length||rows.length!==p.updates.length||rows.some(v=>!p.updates.some(u=>u.target_ref===v.targetRef)))throw Error('Complete entitled movement terms required');
   const request={...terms(s,a),distance:p.distance,updates:rows.map(v=>({npcId:v.npcId,band:p.updates.find(u=>u.target_ref===v.targetRef).band,expectedRangeHash:hash(v.range)}))};
   actionStore.commitNativePcMovement(request,o);
  }else if(kind===clear){
   if(!exact(p,'condition_ref')||!clearable(s,a).some(v=>v.id===p.condition_ref))throw Error('Current delivered owner condition required');
   actionStore.commitNativePcConditionClear({...terms(s,a),conditionRef:p.condition_ref},o);
  }else throw Error('Unknown native no-roll operation');
  return inspect(s,ref(s));
 }
 function context(s){
  const result={status:'available',operations:[],effects_committed:false},a=owner(s);
  if(!a)return result;
  // While a Blaze final action is pending, it is the only action offered.
  if(pendingBlaze(actionStore,s.campaign,a.id)){result.operations.push({source_ref:s.id,actor_ref:a.id,expected_revision:s.revision,action:{kind:blazeKind,parameters:{}},reason:'This character chose Blaze of Glory and has exactly one final action. Select resolve only when the current message explicitly declares one concrete final action by this character: it automatically critically succeeds, and then the character dies. Use none for questions, OOC, speech without an action or hypothetical plans; use unresolved for several actions or for an outcome that is not an action of this character.'});return result;}
  if(actionStore.readNativePcNoRoll(s.campaign,s.id)||actionStore.pendingRollMetadata(s.campaign,s.principal,s.scene,a.id).length)return result;
  const base={source_ref:s.id,actor_ref:a.id,expected_revision:s.revision};
  let rows=[];try{rows=ranges(s,a);}catch{}
  if(rows.length)result.operations.push({...base,action:{kind:move,parameters:{distance:null,updates:rows.map(v=>({target_ref:v.targetRef,band:v.range.band}))}},reason:'Only for the current explicit owner movement declaration when the GM adjudicates whether it needs a roll. Set distance to the actual travel band and update every listed target range based on the established fiction. Current targets: '+rows.map(v=>v.targetRef+' = '+v.label+' ('+v.range.band+')').join('; ')});
  // Attacks are offered for each visible target within reach of a sheet weapon.
  try{
   const sheet=o.readActorSnapshot(s.campaign,a.id)?.data,weapons=sheetWeapons(sheet),visible=ranges(s,a,{complete:false}),paired=[],approaches=[];
   const stress=actionStore.readPcLife(s.campaign,a.id)?.life?.stress;
   for(const v of visible)for(const w of weapons){
    const thrown=compileWeaponThrow(sheet,w),pairedRule=pairedWeaponRule(w),variableTargets=extraTargetWeaponRule(w),alternate=alternateWeaponProfile(w);
    const singleTarget=pairedRule||variableTargets?' Only use this option for a single target.':'';
    const extending=hasExtending(w),reach=extending||RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(w.range);
    if(reach)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name}},reason:'Only for an explicit current attack on '+v.label+' ('+v.range.band+') with '+w.name+' ('+w.trait+', '+w.range+', '+w.damage+' '+w.damageType+(w.features.length?'; '+w.features.join(', '):'')+'). An attack always rolls: choose roll and write the stakes; the trait and Difficulty are set by the weapon and the target.'+singleTarget+(extending?' This weapon can extend to the target at a native attack penalty.':'')});
    else if(rows.length&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf('Close'))
     approaches.push({...base,action:{kind:attackKind,parameters:{requires_movement:true,target_ref:v.targetRef,weapon:w.name}},
      reason:'Use only when the player declares moving before attacking '+v.label+' ('+v.range.band+') with '+w.name+' and the established path reaches '+w.range+' within Close travel. Supply the actual distance and all resulting range bands. Use unresolved if the path or destination is uncertain.'});
    if(alternate&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(alternate.range))result.operations.push({...base,action:{kind:attackKind,parameters:{alternate:true,target_ref:v.targetRef,weapon:w.name}},
     reason:'Only for a current attack with the alternate form of '+w.name+' against '+v.label+' ('+v.range.band+'). Use when the owner declares the alternate form or the described use fits only that form. Alternate attack: '+alternate.trait+', '+alternate.range+', '+alternate.damage+' '+alternate.damageType+'. The roll control confirms this form.'});
    // Devastating is the owner's paid choice before the roll: offered only with an unmarked Stress slot.
    if(hasDevastating(w)&&stress&&stress.current<stress.max&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(w.range))result.operations.push({...base,action:{kind:attackKind,parameters:{devastating:true,target_ref:v.targetRef,weapon:w.name}},reason:'Only when the owner explicitly marks a Stress to use Devastating while attacking '+v.label+' with '+w.name+': the damage die becomes a d20. Otherwise use the ordinary attack option.'});
    if(thrown&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(thrown.range))result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,thrown:true,weapon:w.name}},reason:'Only when the owner explicitly throws '+w.name+' at '+v.label+'. Use '+thrown.trait+'.'+singleTarget});
    if(!stress||stress.current>=stress.max)continue;
    if(variableTargets&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(w.range)){
     const eligible=visible.filter(other=>other.npcId!==v.npcId&&RANGE_BANDS.indexOf(other.range.band)<=RANGE_BANDS.indexOf(w.range));
     const includesPrimary=variableTargets.includesPrimary,max=Math.min(stress.max-stress.current-Number(includesPrimary),eligible.length);
     if(includesPrimary||max>0)paired.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,additional_targets:eligible.map(t=>t.targetRef),...(includesPrimary?{includes_primary:true}:{}),weapon:w.name}},
      reason:'Only when the owner explicitly invokes Bouncing or marks Stress with '+w.name+' against '+v.label+' and chosen targets. Include only chosen additional refs, at most '+max+'. '+(includesPrimary?'Each target, including '+v.label+', costs 1 Stress. Use an empty additional_targets array if the owner chose only '+v.label+'.':'Each additional target costs 1 Stress.')+' Eligible: '+eligible.map(t=>t.label+' ('+t.targetRef+')').join(', ')+'.'});
    }
    if(!pairedRule||pairedRule.secondTargetRange&&thrown?.feature!==pairedRule.feature)continue;
    for(const second of visible){
     if(second.npcId===v.npcId)continue;
     if(pairedRule.secondTargetRange){
      let pair;
      try{pair=actionStore.inspectEncounterRange(s.campaign,s.scene,v.npcId,second.npcId,o);}catch{continue;}
      if(RANGE_BANDS.indexOf(pair.band)>RANGE_BANDS.indexOf(pairedRule.secondTargetRange))continue;
     }
     for(const isThrow of [false,true]){
      const reach=isThrow?thrown?.range:w.range;
      if(!reach||RANGE_BANDS.indexOf(v.range.band)>RANGE_BANDS.indexOf(reach)||
       !pairedRule.secondTargetRange&&RANGE_BANDS.indexOf(second.range.band)>RANGE_BANDS.indexOf(reach))continue;
      paired.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,additional_target:second.targetRef,weapon:w.name,...(isThrow?{thrown:true}:{})}},
       reason:'Use this only when the owner invokes '+pairedRule.feature+' or chooses to mark 1 Stress to attack both '+v.label+' and '+second.label+' with '+w.name+' by '+(isThrow?'throwing it.':'using its normal attack.')+' The owner confirms the cost on Roll.'});
     }
    }
   }
   const direct=[...result.operations,...approaches];
   if(direct.length+paired.length<=16){
    result.operations.push(...paired,...approaches);
   }else{
    // Group by weapon mode and retain exact primary-to-secondary choices.
    const grouped=new Map(),contacts=new Map(visible.map(v=>[v.targetRef,v]));
    result.operations=direct.filter(v=>v.action.kind!==attackKind);
    for(const v of [...direct.filter(v=>v.action.kind===attackKind),...paired]){
     const {target_ref:ref,additional_target,additional_targets,...mode}=v.action.parameters;
     const secondary=additional_target?'single':additional_targets?'subset':null;
     const key=JSON.stringify([mode,secondary]);
     const contact=contacts.get(ref);
     if(!grouped.has(key))grouped.set(key,{...v,action:{kind:attackKind,parameters:{...mode,...(secondary?{secondary}:{}),targets:[]}},
      reason:'Use for the declared attack with '+mode.weapon+'. Choose one listed primary target.'+
       (mode.requires_movement?' This mode requires declared movement before the attack.':mode.alternate?' Use the alternate weapon form.':mode.thrown?' The owner throws this weapon.':mode.devastating?' The owner explicitly chooses to mark Stress for Devastating.':'')+
       (secondary?' Only when the owner explicitly chooses the paid attack. Select '+(secondary==='single'?'one':'the declared')+' additional target from the primary target’s additional_targets list.'+(mode.includes_primary?' Each chosen target, including the primary, costs 1 Stress.':' Each additional target costs 1 Stress.'):'')});
     const targets=grouped.get(key).action.parameters.targets;
     const known=targets.find(t=>t.target_ref===ref);
     if(known&&additional_target)known.additional_targets.push(additional_target);
     else targets.push({target_ref:ref,label:contact.label,range:contact.range.band,...(secondary?{additional_targets:additional_targets??[additional_target]}:{})});
    }
    for(const offer of grouped.values()){
     const p=offer.action.parameters;
     const primary=new Set(p.targets.map(t=>t.target_ref));
     const secondaryOnly=[...new Set(p.targets.flatMap(t=>t.additional_targets??[]))].filter(ref=>!primary.has(ref));
     if(secondaryOnly.length)p.secondary_contacts=secondaryOnly.map(ref=>({target_ref:ref,label:contacts.get(ref).label}));
     result.operations.push(offer);
    }
   }
  }catch{}
  try{for(const v of clearable(s,a))result.operations.push({...base,action:{kind:clear,parameters:{condition_ref:v.id}},reason:'Only for an explicit owner attempt to recover from '+v.condition+' when the GM adjudicates whether it needs a roll.'});}catch{}
  result.operations=result.operations.filter(v=>v.reason.length<=2000);
  if(result.operations.length>16)throw Error('Native no-roll opportunity window requires curation');
  return result;
 }
 function authorizeMaterial(candidate){
  try{
   const {audience,receiptDependencies,receipt:claim}=candidate;
   if(candidate.kind!=='mechanical_result'||!claim||!Array.isArray(receiptDependencies))return false;
   const source=sa.inspectReference(audience.source_ref,audience.revision),value=inspect(source,claim.ref);
   return source.campaign===audience.campaign&&source.scene===audience.scene&&hash(source.recipients)===hash(audience.recipients)&&receiptDependencies.filter(d=>d.receiptRef===claim.ref&&d.receiptHash===value.receipt_hash).length===1&&value.effects.some(e=>e.kind===claim.effect&&e.resource===claim.resource&&e.amount===claim.amount);
  }catch{return false;}
 }
 return Object.freeze({supports:k=>k===move||k===clear||k===blazeKind||k===attackKind,describe:()=>[move,clear,blazeKind,attackKind].map(kind=>({kind,version:'1'})),context,propose,inspect,authorizeMaterial,conditionState,prepareRolled,experienceOptions,helpContext:s=>help?.context(s)??null,prepareHelp:(s,d,scope)=>help.prepare(s,d,scope),followupContext:s=>followup?.context(s)??null,prepareFollowup:(s,index,scope)=>followup.prepare(s,index,scope),readRollPlan:s=>owner(s)?actionStore.readNativeOwnerActionRollPlan(s.campaign,s.id):null,readNoRollReceipt:s=>owner(s)?actionStore.readNativePcNoRoll(s.campaign,s.id):null});
}
