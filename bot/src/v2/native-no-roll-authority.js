// Rule reference (native audit):
// SRD 2.0 pp. 47-48, 86-89: when to roll, trait, Difficulty, stakes
// pp. 51-52: movement and conditions. Veiled City content/ENGINE/DAGGERHEART_MULTIPLAYER_CORE.md: Action-roll adjudication
// ENGINE/MULTIPLAYER_GM_RULES.md section 1.
import {createHash} from 'node:crypto';
import {availableSheetExperiences,followupExperienceReceiptPrefix} from './pending-experience-offers.js';
import {helpInvitationPrefix} from './native-help-offers.js';
import {RANGE_BANDS} from './rules/encounter-state.js';
import {armorWallWalking,armorActionTravelBands,armorConditionImmunity} from './rules/srd-armor-profiles.js';
import {weaponForcedMovementRule,areaWeaponMovementSources,validForcedMovementContext,rootedMovementSource} from './rules/forced-movement-rules.js';
import {derivePostHitCostOption} from './rules/owner-rolled-effect.js';
import {equipmentContextualRollOptions} from './rules/narrative-equipment-use.js';
import {goldHandfuls} from './rules/gold-wallet.js';
import {createBlazeFinalAction,pendingBlaze,blazeActionRef} from './native-blaze-final-action.js';
import {paidWeaponTraitOptions,weaponAttackTraitOptions,weaponAttackActivationOptions,attackPreRollPayment,compileWeaponThrow,extraTargetWeaponRule,hasAimed,aimedAttackTerms,readAimedAllies,hasDevastating,hasExtending,pairedWeaponRule,sheetWeapons,weaponUseEligible,weaponRangeTerms,passiveWeaponReach,peerWeaponSupported,paidWeaponCondition,paidWeaponProficiency,sourceWeaponDamageRule} from './rules/pc-attack.js';
import {alternateWeaponProfile} from './rules/srd-alternate-weapon-profiles.js';
import {supportsDeliveredAggregateArmorReview} from './rules/armor-attack-defense.js';
import {successfulAttackRiderStakes,criticalConversionStakes} from './rules/equipment-attack-trigger.js';
import {sourcedThrowProfile} from './rules/srd-throw-profiles.js';
import {sharedOwnerRollKinds} from './rules/shared-owner-audience.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const ordinaryReason='For any explicit current attempt by this character whose outcome is uncertain and meaningful, when no more specific listed option fits it. Call for the roll when failure or success with a cost would be interesting; decide none when no roll is needed. When an attack or movement option fits the attempt, use that option instead. An improvised action against a creature or object (shoving, grappling, tripping, throwing sand, intimidating mid-fight) may use this roll when no listed attack option fits. Its consequences are narrated only: it never applies HP damage, conditions or movement to a target natively, so state the stakes accordingly. Choose roll with the relevant trait, a Difficulty and concrete success and failure stakes; distance:null and bands:[]. Offer a relevant listed Experience only through experience_offer. The owner rolls through the native notice; never ask for a player-reported total.';
const prefix='pc-no-roll:',move='movement.resolve_no_roll',clear='condition.clear_no_roll',blazeKind='blaze.final_action',attackKind='attack.npc',projectKind='downtime.roll_project',equipmentRollKind='equipment.roll_context',ordinaryRollKind='action.roll_ordinary',areaMoveKind='weapon.area_movement';
/** One generic no-roll family using existing owner/GM adjudication and native
 * consequences. Model selects fictional terms, never raw actor or range IDs. */
/** Stable read-only preparation projection, never an executed action. */
export function ownerRollPlanProjection(plan){
 const t=plan.prospectiveRequest,value={receipt_ref:'pc-no-roll:roll-plan:'+t.id,operation:'owner_action_roll_preparation',status:'awaiting_notice',source_ref:t.sourceRef,source_revision:t.sourceRevision,actor_ref:t.actorId,request_ref:t.id,trait:plan.input.trait,difficulty:t.difficulty,modifier:t.modifier,...(plan.input.contextual||plan.input.effect.kind==='equipment_context'?{advantage:t.advantage,disadvantage:t.disadvantage}:{}),stakes:t.stakes,plan_hash:hash(plan),effects_committed:false,activation_authorized:false,disclosure:{recipient_ids:[t.ownerUserId],npc_knowledge:false}};
 return Object.freeze({...value,receipt_hash:hash(value)});
}
export function createNativeNoRollAuthority({actionStore,authorities:o,followup=null,help=null,peerPreAttack=null}){
 const {sourceAuthority:sa,gmSourceAuthority:ga}=o;
 // A dead owner may only read back their own completed Blaze final action:
 // its exact authenticated source names them, and live control has ended.
 function owner(source,allowDead=false,shared=true){
  if(allowDead){
   o.check();const a=source.actors?.length===1&&o.readActor(source.campaign,source.actors[0]);
   if(a?.kind==='pc'&&actionStore.readPcLife(source.campaign,a.id)?.life?.status==='dead'&&a.ownerUserId===source.principal&&source.recipients?.length===1&&source.recipients[0]===source.principal){
    // Historical readback is not live control. Reuse the exact issued owner
    // source proof, including current scene, attendance and private audience.
    const scope={campaignId:source.campaign,sceneId:source.scene,actorId:a.id,ownerUserId:source.principal};
    const proof=sa.inspectReceiptSource(source.id,source.revision,scope);
    if(proof?.purpose!=='owner_receipt_read'||proof.recipientIds?.length!==1||proof.recipientIds[0]!==source.principal)return null;
    return a;
   }
  }
  // Owner rulings 2026-12-10 and 2026-12-18 (pop-up combat): ordinary rolls, attacks, movement and combat
  // items may come from a multi-reader party channel source; only the owner may act on them. Blaze of Glory,
  // downtime projects and attacks on other PCs stay owner-private (shared=false).
  o.check();if(!sa.revalidate(source)||!source.recipients?.includes(source.principal)||!shared&&(source.recipients.length!==1||source.recipients[0]!==source.principal))return null;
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
 function terms(s,a,gm=ga.authenticate(ga.issueWorldFrame({campaignId:s.campaign,sceneId:s.scene}))){return {campaignId:s.campaign,sceneId:s.scene,actorId:a.id,sourceRef:s.id,sourceRevision:s.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'resolved_no_roll'};}
 function ranges(s,a,{complete=true}={}){
  const encounter=actionStore.readEncounter(s.campaign,s.scene,o);
  if(!encounter?.actorIds.includes(a.id))return [];
  const npcs=encounter.actorIds.filter(id=>o.readActor(s.campaign,id)?.kind==='npc'&&o.readActor(s.campaign,id)?.controllerUserId===null);
  const contacts=actionStore.describeTargets(s,o).targets.map(t=>actionStore.inspectTarget(s,t.target_ref,o));
  // SRD pp. 51, 92: movement updates explicit tracked range pairs, including PCs.
  // Never infer a peer contact from co-presence; use the existing directional
  // sight authority. This is the same completeness gate as settlement.
  const active=new Set(encounter.actorIds),scene=complete?o.readScene(s.campaign,s.scene):null;
  const roster=complete?actionStore.readEncounterRoster(s.campaign,s.scene,scene.authorityRevision??scene.revision):null;
  if(complete&&!roster)return [];
  const peers=complete?[...new Set(roster.ranges.flatMap(({first,second})=>first===a.id&&active.has(second)&&o.readActor(s.campaign,second)?.kind==='pc'?[second]:second===a.id&&active.has(first)&&o.readActor(s.campaign,first)?.kind==='pc'?[first]:[]))]:[];
  if(peers.length)contacts.push(...actionStore.describePcTargets(s,o).targets.map(t=>actionStore.inspectPcTarget(s,t.target_ref,o)));
  const eligible=complete?[...new Set([...npcs,...peers])]:npcs.filter(npcId=>contacts.some(t=>t.targetActorId===npcId));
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
 // SRD pp. 50, 51, 92 and Veiled City AGENTS.md PvP: peer attack discovery
 // uses the same opaque contact and range readers, not inferred co-presence.
 function peerAttackRanges(s,a){
  return actionStore.describePcTargets(s,o).targets.flatMap(v=>{
   const t=actionStore.inspectPcTarget(s,v.target_ref,o);
   if(actionStore.readOwnerSpotlightBusy(s.campaign,t.targetActorId))return [];
   const range=actionStore.inspectEncounterRange(s.campaign,s.scene,a.id,t.targetActorId,o);
   return [{npcId:t.targetActorId,targetRef:t.targetRef,label:t.label,range,peer:true}];
  });
 }
 function deliveredConditions(s,a){
  const c=s.campaign,window=actionStore.readNativePcReactionConditionWindow(c,a.id);
  if(window.complete!==true||window.family!=='native_pc_reaction_condition')return [];
  return window.conditions.filter(condition=>{
   if(condition.ownerUserId!==s.principal||condition.sceneId!==s.scene)return false;
   // SRD pp. 52,73: do not offer active clearance of an immune condition.
   if(condition.status==='active'&&armorConditionImmunity(o.readActorSnapshot(s.campaign,a.id)?.data,condition.condition))return false;
   return actionStore.inspectPcConditionDelivery(c,condition,o)===true;
  });
 }
 function clearable(s,a){
  return deliveredConditions(s,a).filter(v=>v.status==='active'&&v.expiry==='until_cleared'&&(v.origin==='incoming_weapon'||actionStore.readGroupReactionCompletion(s.campaign,actionStore.readGroupReactionEffect(s.campaign,v.requestRef).parentRef)));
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
  // An Experience is an option on the ordinary roll, so it follows that roll's shared-channel rule.
  const a=owner(s,false,true);return a?availableSheetExperiences(o.readActorSnapshot(s.campaign,a.id),actionStore.readPcLife(s.campaign,a.id),actionStore.readPendingExperienceWaivers?.(s.campaign,a.id,s.principal)?.[0]):[];
 }
 // SRD pp. 51,72-73: source-qualified movement permissions.
 function actionTravelBands(s){const a=owner(s);return armorActionTravelBands(a?o.readActorSnapshot?.(s.campaign,a.id)?.data:null);}
 function rolledMovement(s,a,base,distance,updates){
  if(!RANGE_BANDS.includes(distance)||!Array.isArray(updates)||updates.some(v=>!exact(v,'band,target_ref')||!RANGE_BANDS.includes(v.band))||new Set(updates.map(v=>v.target_ref)).size!==updates.length)
   throw Error('Closed movement terms required');
  const rows=ranges(s,a);
  if(!rows.length||rows.length!==updates.length||rows.some(v=>!updates.some(u=>u.target_ref===v.targetRef)))throw Error('Complete entitled movement terms required');
  return {...base,distance,updates:rows.map(v=>({npcId:v.npcId,band:updates.find(u=>u.target_ref===v.targetRef).band,expectedRangeHash:hash(v.range)}))};
 }
 // SRD 2.0 p. 51: share the same Close movement preflight for attacks
 // and other Action Rolls. Travel must already be legal in the scene.
 function compileBundledMovement(s,a,base,movement,recovery=null){
  if(movement===undefined)return {};
  const movementAfter=movement?.after===true,movementOnSuccess=movement?.on_success===true;
  if(!(exact(movement,'distance,updates')||exact(movement,'after,distance,updates')&&movementAfter||exact(movement,'after,distance,hit_updates,updates')&&movementAfter||exact(movement,'after,distance,on_success,updates')&&movementAfter&&movementOnSuccess&&recovery)||
   !actionTravelBands(s).includes(movement.distance))throw Error('Movement exceeds the current Action Roll movement range');
  const bundledMove=rolledMovement(s,a,base,movement.distance,movement.updates);
  // SRD 2.0 pp. 51-52: the native owner plan previews recovery-dependent travel.
  // No separate movement authority is granted and no clearance is committed here.
  const destination=movementOnSuccess?null:actionStore.previewNativePcMovement(bundledMove,o).after;
  const hitMove=movement.hit_updates&&rolledMovement(s,a,base,movement.distance,movement.hit_updates);
  // Travel that leaves every range band as it is changes nothing: resolve the action where the owner stands.
  if(!hitMove&&!movementOnSuccess&&ranges(s,a).every(v=>bundledMove.updates.find(u=>u.npcId===v.npcId).band===v.range.band))return {};
  return {bundledMove,destination,movementAfter,movementOnSuccess,...(hitMove?{movementHitBands:hitMove.updates.map(v=>v.band)}:{})};
 }
 // SRD 2.0 pp. 51, 66-69; Veiled City Modern Equipment / Spirit Chain.
 // Offer only complete, owner-entitled positional terms. The GM supplies the
 // resulting bands, never guesses geometry from the original relative band.
 function forcedContacts(s,a,target){
  const tracked=actionStore.inspectActorMovementRanges(s.campaign,s.scene,target.npcId,o);
  const known=[...ranges(s,a,{complete:false}),...peerAttackRanges(s,a)];
  const result=tracked.map(({actorId,range})=>{
   if(actorId===a.id)return {actorId,target_ref:'self',label:'you',range};
   const contact=known.find(v=>v.npcId===actorId);
   if(!contact)throw Error('Forced movement requires entitled range adjudication');
   return {actorId,target_ref:contact.targetRef,label:contact.label,range};
  });
  if(!result.some(v=>v.actorId===a.id)||result.length>16)throw Error('Complete bounded forced movement contacts required');
  return result;
 }
 function prepareRolled(s,input,decision){
  const kind=input.action?.kind,a=owner(s,false,kind!==projectKind),{movement,...p}=input.action?.parameters??{};
  // SRD p. 60: a non-attack Presence Roll may use the same paid modifier.
  const ordinaryBoostRef=kind!==attackKind?p.trait_boost:undefined;
  if(ordinaryBoostRef!==undefined)delete p.trait_boost;
  if(!a||input.source_ref!==s.id||input.actor_ref!==a.id||input.expected_revision!==s.revision||!decision||decision.decision!=='roll'||peerPreAttack?.read(s))throw Error('Current owner rolled action required');
  const base={...terms(s,a),resolution:'requires_roll'};let effect;
  if(kind===move){
   if(movement!==undefined||!exact(p,'distance,updates'))throw Error('Closed movement terms required');
   // SRD 2.0 p. 73, Quiet: preserve the adjudicated nature of the
   // declared movement roll for the reusable equipment modifier planner.
   effect={kind:'movement',request:rolledMovement(s,a,base,p.distance,p.updates),...(decision.move_silently===true?{moveSilently:true}:{}),...(decision.incidental_movement===true?{incidental:true}:{})};
   if(decision.incidental_movement===true)decision.stakes+=' The declared unobstructed '+p.distance+' movement occurs regardless of success; the roll resolves the other stated attempt.';
  }else if(kind===clear){
   if(!exact(p,'condition_ref')||!clearable(s,a).some(v=>v.id===p.condition_ref))throw Error('Current delivered owner condition required');
   const {bundledMove,movementAfter,movementOnSuccess}=compileBundledMovement(s,a,base,movement,p.condition_ref);
   effect={kind:'condition_recovery',request:{...base,conditionRef:p.condition_ref},...(bundledMove?{movement:bundledMove}:{}),...(movementAfter?{movementAfter:true}:{}),...(movementOnSuccess?{movementOnSuccess:true}:{})};
   if(bundledMove)decision={...decision,stakes:decision.stakes+' Move '+bundledMove.distance+(movementAfter?' after':' before')+' the recovery attempt. '+(movementOnSuccess?'Movement occurs only on successful recovery.':'This movement happens whether recovery succeeds or fails.')};
  }else if(kind===equipmentRollKind){
   // Veiled City Modern Equipment: a relevant field tool modifies one ordinary Action Roll.
   if(movement!==undefined||!exact(p,'item')||!equipmentContextualRollOptions(o.readActorSnapshot(s.campaign,a.id)?.data?.inventory).some(v=>v.itemId===p.item))throw Error('Exact owned contextual equipment roll required');
   effect={kind:'equipment_context',request:{...base,itemId:p.item}};
  }else if(kind===ordinaryRollKind){
   // SRD 2.0 pp. 47-48: Duality Dice plus the trait against the GM-set Difficulty; fiction-only stakes.
   // No target, weapon, damage or movement: attacks and movement keep their own options.
   if(movement!==undefined||!exact(p,''))throw Error('Closed ordinary Action Roll terms required');
   effect={kind:'ordinary',request:base};
  }else if(kind===projectKind){
   // SRD 2.0 pp. 52, 91, 184: a confirmed complex project uses a normal Action Roll.
   if(movement!==undefined||!exact(p,'project_roll_ref')||!actionStore.readPendingProjectRolls(s.campaign,a.id,s.principal).some(v=>v.id===p.project_roll_ref))throw Error('Exact pending project work required');
   effect={kind:'project',request:{...base,projectRollRef:p.project_roll_ref}};
  }else if(kind===attackKind){
   // SRD attack roll: the weapon trait against the target Difficulty, both native.
   if(!(exact(p,'target_ref,weapon')||exact(p,'target_ref,trait_boost,weapon')&&typeof p.trait_boost==='string'||exact(p,'attack_activation,target_ref,trait_boost,weapon')&&typeof p.trait_boost==='string'&&typeof p.attack_activation==='string'||exact(p,'attack_activations,target_ref,trait_boost,weapon')&&typeof p.trait_boost==='string'&&Array.isArray(p.attack_activations)&&p.attack_activations.length===2||exact(p,'attack_activation,target_ref,weapon')&&typeof p.attack_activation==='string'||exact(p,'attack_activations,target_ref,weapon')&&Array.isArray(p.attack_activations)&&p.attack_activations.length===2||exact(p,'alternate,target_ref,weapon')&&p.alternate===true||exact(p,'target_ref,thrown,weapon')&&p.thrown===true||exact(p,'devastating,target_ref,weapon')&&p.devastating===true||exact(p,'ignore_aimed,target_ref,weapon')&&p.ignore_aimed===true||
    (exact(p,'forced_updates,target_ref,weapon')||exact(p,'forced_context,forced_updates,target_ref,weapon')||exact(p,'forced_updates,success_condition,target_ref,weapon')||exact(p,'forced_context,forced_updates,success_condition,target_ref,weapon')||exact(p,'forced_updates,success_proficiency,target_ref,weapon')||exact(p,'forced_context,forced_updates,success_proficiency,target_ref,weapon'))&&Array.isArray(p.forced_updates)||exact(p,'success_condition,target_ref,weapon')&&typeof p.success_condition==='string'||exact(p,'success_proficiency,target_ref,weapon')&&typeof p.success_proficiency==='string'||exact(p,'success_drain,target_ref,weapon')&&p.success_drain===true||exact(p,'additional_target,target_ref,weapon')||exact(p,'additional_target,success_condition,target_ref,weapon')&&typeof p.success_condition==='string'||exact(p,'additional_target,target_ref,thrown,weapon')&&p.thrown===true||
    exact(p,'additional_targets,target_ref,weapon')&&Array.isArray(p.additional_targets)&&p.additional_targets.length<=12))throw Error('Closed attack terms required');
   const targets=[...ranges(s,a,{complete:false}),...peerAttackRanges(s,a)],row=targets.find(v=>v.targetRef===p.target_ref),weapon=sheetWeapons(o.readActorSnapshot(s.campaign,a.id)?.data).find(w=>w.name===p.weapon);
   if(!row||!weapon)throw Error('Current visible target and sheet weapon required');
   const extra=targets.find(v=>v.targetRef===p.additional_target),variable=Array.isArray(p.additional_targets);
   const mixed=variable?!!(row.peer||p.additional_targets.some(ref=>targets.find(v=>v.targetRef===ref)?.peer)):Object.hasOwn(p,'additional_target')&&!!(row.peer||extra?.peer);
   // SRD pp. 56,62,64-65: exact stationary Quick or Bouncing only.
   if(mixed&&(movement!==undefined||(variable?extraTargetWeaponRule(weapon)?.feature!=='Bouncing':!exact(p,'additional_target,target_ref,weapon')||!extra||pairedWeaponRule(weapon,o.readActorSnapshot(s.campaign,a.id)?.data)?.feature!=='Quick')))throw Error(variable?'Exact stationary hostile paid attack required':'Exact stationary mixed Quick attack required');
   if(row.peer&&!mixed&&(!(exact(p,'target_ref,weapon')||exact(p,'target_ref,trait_boost,weapon')&&typeof p.trait_boost==='string'||exact(p,'attack_activation,target_ref,trait_boost,weapon')&&typeof p.trait_boost==='string'&&typeof p.attack_activation==='string'||exact(p,'attack_activations,target_ref,trait_boost,weapon')&&typeof p.trait_boost==='string'&&Array.isArray(p.attack_activations)&&p.attack_activations.length===2||exact(p,'attack_activation,target_ref,weapon')&&typeof p.attack_activation==='string'||exact(p,'attack_activations,target_ref,weapon')&&Array.isArray(p.attack_activations)&&p.attack_activations.length===2||exact(p,'forced_updates,target_ref,weapon')||exact(p,'forced_context,forced_updates,target_ref,weapon')||exact(p,'forced_updates,success_condition,target_ref,weapon')||exact(p,'forced_context,forced_updates,success_condition,target_ref,weapon')||exact(p,'forced_updates,success_proficiency,target_ref,weapon')||exact(p,'forced_context,forced_updates,success_proficiency,target_ref,weapon')||exact(p,'success_proficiency,target_ref,weapon')||exact(p,'success_condition,target_ref,weapon')||exact(p,'success_drain,target_ref,weapon')||exact(p,'devastating,target_ref,weapon')&&p.devastating===true||exact(p,'ignore_aimed,target_ref,weapon')&&p.ignore_aimed===true||exact(p,'target_ref,thrown,weapon')&&p.thrown===true||exact(p,'alternate,target_ref,weapon')&&p.alternate===true)||!peerWeaponSupported(weapon)))throw Error('Exact supported peer attack required');
   const {bundledMove,destination,movementAfter,movementHitBands}=compileBundledMovement(s,a,base,movement);
   const projected=movementAfter?undefined:destination;
   // SRD pp. 51,66-69: qualify optional hit riders at the actual attack
   // position, not the pre-approach or post-retreat position.
   const attackBand=projected?.find(range=>[range.first,range.second].includes(row.npcId))?.band??row.range.band;
   let forcedMovement,successCondition,successProficiency;
   const paidTraitBonus=p.trait_boost?paidWeaponTraitOptions(o.readActorSnapshot(s.campaign,a.id)?.data,weapon.trait).find(v=>v.ref===p.trait_boost):null;
   if(p.trait_boost&&!paidTraitBonus)throw Error('Exact equipped paid trait bonus required');
   if(p.success_drain&&!sourceWeaponDamageRule(weapon)?.successDrain)throw Error('Exact printed resource transfer attack required');
   if(p.success_proficiency){successProficiency=paidWeaponProficiency(o.readActorSnapshot(s.campaign,a.id)?.data,weapon,attackBand);if(successProficiency?.feature!==p.success_proficiency)throw Error('Exact printed Proficiency attack required');}
   if(p.success_condition){successCondition=paidWeaponCondition(o.readActorSnapshot(s.campaign,a.id)?.data,weapon,attackBand);if(successCondition?.name!==p.success_condition)throw Error('Exact printed condition attack required');}
   if(Object.hasOwn(p,'forced_updates')){
    const rule=weaponForcedMovementRule(weapon),contacts=forcedContacts(s,a,row);
    if(!rule||movementAfter&&!movementHitBands||p.forced_updates.length!==contacts.length)throw Error('Exact printed forced movement required');
    forcedMovement={...(p.forced_context?{context:p.forced_context}:{}),updates:contacts.map((v,i)=>{
     const u=p.forced_updates[i];
     if(!exact(u,'band,target_ref')||u.target_ref!==v.target_ref||!RANGE_BANDS.includes(u.band)||v.actorId===a.id&&u.band!==rule.anchorBand)throw Error('Exact complete forced movement bands required');
     // SRD p. 51: only the attacker-target pair can change in the approach.
     const from=projected?.find(x=>x.first===v.range.first&&x.second===v.range.second)??v.range;
     return {actorId:v.actorId,band:u.band,expectedRangeHash:hash(from)};
    })};
   }
   const attackRange=target=>projected?.find(range=>[range.first,range.second].includes(target.npcId))??target.range;
   const describeTarget=ref=>{
    const target=targets.find(v=>v.targetRef===ref);
    if(!target||target.peer&&!mixed||target.npcId===row.npcId)throw Error('Distinct visible paid attack target required');
    return {npcId:target.npcId,expectedRangeHash:hash(attackRange(target)),primaryRef:row.targetRef,targetRef:target.targetRef};
   };
   let additionalTarget,additionalTargets,paidTargetFeature,primaryTargetRef;
   if(Object.hasOwn(p,'additional_target')){
    paidTargetFeature=pairedWeaponRule(weapon,o.readActorSnapshot(s.campaign,a.id)?.data??null);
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
   const request={...base,npcId:row.npcId,weapon,...(row.peer?{peerTargetRef:row.targetRef}:{}),expectedRangeHash:hash(attackRange(row)),...(paidTraitBonus?{paidTraitBonus}:{}),...(forcedMovement?{forcedMovement}:{}),...(successCondition?{successCondition}:{}),...(successProficiency?{successProficiency}:{}),...(p.success_drain?{successDrain:true}:{}),...(p.thrown?{thrown:true}:{}),...(p.devastating?{devastating:true}:{}),...(p.ignore_aimed?{ignoreAimed:true}:{}),...(p.alternate?{alternate:true}:{}),...(p.attack_activation?{attackActivation:p.attack_activation}:{}),...(p.attack_activations?{attackActivations:p.attack_activations}:{}),...(rerollOnMiss?{rerollOnMiss}:{}),
    ...(additionalTarget?{additionalTarget}:{}),...(additionalTargets?{additionalTargets}:{}),...(primaryTargetRef?{primaryTargetRef}:{})};
   // SRD p. 77: use the existing selected trait term and private roll confirmation.
   // Never mutate the weapon or accept an unqualified alternate trait.
   if(weaponAttackTraitOptions(o.readActorSnapshot(s.campaign,a.id)?.data,weapon).includes(decision.trait))request.attackTrait=decision.trait;
   let preview;
   try{preview=actionStore.previewPcAttack(request,{...o,allowProspectiveSuccessCost:true},undefined,projected);}
   catch(error){
    // Only the existing explicit defense hold may enter the bounded stage.
    // Ordinary attacks and unrelated qualification failures are unchanged.
    if(error.message!=='Peer pre-attack Armor defense review requires native qualification'||!peerPreAttack||movement!==undefined||request.attackTrait||rerollOnMiss||decision.odds||decision.experience_offer!=null)throw error;
    // SRD pp.56,62,64-65,67-68,74: the exact stationary Quick pair
    // or Bouncing subset uses the same delivered aggregate defense workflow.
    if(mixed){
     if(variable?(!p.additional_targets.length||!exact(p,'additional_targets,target_ref,weapon')):(!row.peer||!extra?.peer||!exact(p,'additional_target,target_ref,weapon')))throw error;
     const capture=actionStore.inspectAggregatePeerPreAttackDefense(request,o);
     if(!supportsDeliveredAggregateArmorReview(capture))throw error;
     const payment=attackPreRollPayment(request);
     const pending=peerPreAttack.stage(s,{declaration:decision.declaration,trait:weapon.trait,difficulty:Math.min(...capture.cohort.targets.map(t=>t.difficulty)),stakes:decision.stakes+' Rolling marks '+payment.amount+' Stress ('+paidTargetFeature.feature+'). One roll is compared to each target separately; no player resource gains. Affected PC defenses are private.',effect:{kind:'attack',request}});
     if(!pending)throw Error('Current aggregate peer pre-attack offer changed');
     return pending;
    }
    if(!row.peer||!exact(p,'target_ref,weapon'))throw error;
    const review=actionStore.inspectPeerPreAttackDefense(request,o);
    if(!review)throw error;
    const pending=peerPreAttack.stage(s,{declaration:decision.declaration,trait:weapon.trait,difficulty:review.terms.evasion,stakes:decision.stakes,effect:{kind:'attack',request}});
    if(!pending)throw Error('Current peer pre-attack offer changed');
    return pending;
   }
   // SRD pp. 50,53,62-69: an ordinary attack can offer a printed optional
   // success cost without the player pre-authorizing it. Reuse the same
   // exact prospective attack qualifiers; never elect a feature here.
   // Forced movement needs its own adjudicated geometry. Multiple options
   // need independent owner elections rather than an arbitrary tie-break.
   // SRD pp. 53,65,67,76: independently chosen reach/odds activations do
   // not preselect a hit cost. The same qualifier checks actual target range.
   // SRD pp. 53,60,64: strip only the already-qualified flat-cost selection
   // for discovery; never remove it from the actual attack request.
   const {trait_boost:chosenTraitBoost,...hitDiscovery}=p;
   if((exact(hitDiscovery,'target_ref,weapon')||exact(hitDiscovery,'attack_activation,target_ref,weapon')&&preview.equipmentActivation||exact(hitDiscovery,'attack_activations,target_ref,weapon')&&preview.equipmentActivations)&&(!bundledMove||!request.forcedMovement)){
    const sheet=o.readActorSnapshot(s.campaign,a.id)?.data,proficiency=paidWeaponProficiency(sheet,weapon,attackBand),condition=paidWeaponCondition(sheet,weapon,attackBand),drain=sourceWeaponDamageRule(weapon)?.successDrain;
    const variants=[...(proficiency?[{successProficiency:proficiency}]:[]),...(condition?[{successCondition:condition}]:[]),...(drain?[{successDrain:true}]:[])];
    const baseTerms=({successProficiency,successCondition,successDrain,successHopeCost,successStressCost,successGoldCost,...terms})=>terms;
    const eligible=[];
    for(const variant of variants){
     const candidate={...request,...variant};
     try{
      const terms=actionStore.previewPcAttack(candidate,{...o,allowProspectiveSuccessCost:true},undefined,projected);
      const election=derivePostHitCostOption({input:{effect:{kind:'attack',request:candidate}},...terms});
      if(election&&hash(baseTerms(preview))===hash(baseTerms(terms)))eligible.push({variant,terms});
     }catch{} // Unsupported or unaffordable prospective options are not offered.
    }
    if(eligible.length===1){
     Object.assign(request,eligible[0].variant);preview=eligible[0].terms;
     // SRD pp. 63-64: where only the attacker-target pair exists, the
     // printed anchor determines the optional relocation exactly.
     // Never infer other creatures' resulting ranges.
     const relocation=weaponForcedMovementRule(weapon);
     if(!bundledMove&&(request.successCondition&&relocation?.hopeCost||request.successProficiency&&relocation?.hopeCost)&&row.range.band!==relocation.anchorBand)try{
      const contacts=forcedContacts(s,a,row);
      if(contacts.length===1&&contacts[0].actorId===a.id){
       const variant={forcedMovement:{updates:[{actorId:a.id,band:relocation.anchorBand,expectedRangeHash:hash(contacts[0].range)}]}};
       const terms=actionStore.previewPcAttack({...request,...variant},{...o,allowProspectiveSuccessCost:true},undefined,projected);
       const election=derivePostHitCostOption({input:{effect:{kind:'attack',request:{...request,...variant}}},...terms});if(election?.alternatives||election?.payments){Object.assign(request,variant);preview=terms;}
      }
     }catch{} // No complete geometry: retain the independently qualified condition.
    }
   }
   effect={kind:'attack',request,...(bundledMove?{movement:bundledMove}:{}),...(movementAfter?{movementAfter:true}:{}),...(movementHitBands?{movementHitBands}:{})};decision={...decision,trait:preview.trait,difficulty:preview.difficulty};
   if(movementHitBands)decision.stakes+=' After the attack, move '+bundledMove.distance+' from the actual position, with separately adjudicated destinations for a relocation and for a miss or prevention. This travel occurs on either result.';
   else if(bundledMove)decision.stakes+=' Move '+bundledMove.distance+(movementAfter?' after':' before')+' the attack, ending '+destination.find(range=>[range.first,range.second].includes(row.npcId)).band+' from '+row.label+'. This movement happens whether the attack hits or misses.';
   const hitElection=derivePostHitCostOption({input:{effect},...preview});
   if(hitElection?.alternatives)decision.stakes+=' On a hit, you can spend 1 Hope to choose either '+hitElection.alternatives.map(v=>v.benefit).join(' or ')+', or decline both.';
   if(request.forcedMovement&&!hitElection?.alternatives){const rule=weaponForcedMovementRule(weapon),election=hitElection;decision.stakes+=' On a hit, '+(election?'you can choose to ':'')+(rule.hopeCost?'spend '+rule.hopeCost+' Hope to ':'')+(rule.anchorBand==='Melee'?'pull ':'knock back ')+row.label+' into '+rule.anchorBand+' range ('+rule.feature+'), unless prevented by a source-qualified effect.';}
   if(request.successProficiency)decision.stakes+=' On a hit, you can choose to '+(request.successProficiency.resource==='gold'?'spend 1 handful of gold':'mark 1 Stress')+' ('+request.successProficiency.feature+') to increase Proficiency by 1 for the damage roll only.';
   if(request.successDrain)decision.stakes+=' On a hit, you can choose to spend 1 Hope (Draining) to force the target to mark 1 Stress.'+(row.peer?' No player recovery under the PvP house rule.':' Clear 1 Stress only if the target actually marks Stress.');
   if(request.successCondition&&!hitElection?.alternatives)decision.stakes+=' On a hit against '+(hitElection?.target?.label??'the target')+', you can choose to spend 1 Hope ('+request.successCondition.feature+') to make that target temporarily '+request.successCondition.name+'.';
   if(paidTraitBonus)decision.stakes+=' Before rolling, mark '+paidTraitBonus.cost+' Stress ('+paidTraitBonus.feature+') for +'+paidTraitBonus.amount+' to this '+paidTraitBonus.trait+' Roll.';
   if(p.ignore_aimed)decision.stakes+=' Rolling marks 1 Stress to ignore the Aimed proximity penalty, whether the attack hits or misses.';
   if(p.devastating)decision.stakes+=' Rolling marks 1 Stress (Devastating): the damage die is a d20, whether the attack hits or misses.';
   // SRD pp. 50, 60, 65: disclose compulsory success riders before the owner rolls.
   decision.stakes+=successfulAttackRiderStakes(preview.attackRider)+criticalConversionStakes(preview.criticalConversion);
   if(preview.weaponDamageRule?.areaStress){const r=preview.weaponDamageRule.areaStress;decision.stakes+=' '+preview.weaponDamageRule.feature+': '+(r.trigger==='hit'?'on a successful attack':'when this weapon defeats a creature')+', adversaries within '+r.within+' mark one Stress.';}
   if(preview.weaponDamageRule?.areaReaction){const r=preview.weaponDamageRule.areaReaction;decision.stakes+=' '+preview.weaponDamageRule.feature+': on a hit in '+r.targetBand+', other adversaries within '+r.within+' make Reaction Rolls ('+r.difficulty+') or take half the attack damage.';}
   if(preview.weaponDamageRule?.areaHp){const r=preview.weaponDamageRule.areaHp;decision.stakes+=' '+preview.weaponDamageRule.feature+': on success all creatures within '+r.within+' of the target mark '+r.amount+' HP directly.';}
   if(preview.weaponDamageRule?.targetCondition){const r=preview.weaponDamageRule.targetCondition;decision.stakes+=' '+preview.weaponDamageRule.feature+': target becomes temporarily '+r.name+' if '+(r.minimumHp?'the attack causes '+r.minimumHp+' or more HP marks.':'the attack deals Major or greater damage.');}
   // SRD pp. 56,59,62,64; Veiled City Otherworldly: no damage type before the hit.
   if(preview.weaponDamageRule?.damageTypeChoices)decision.stakes+=' On success, choose physical or magic damage before damage is rolled.';
   // SRD p. 69: Inverted applies even on failure with Fear.
   if(preview.fearHope&&!row.peer)decision.stakes+=' On a roll with Fear, gain 1 Hope (Inverted, subject to your Hope cap); the GM still gains Fear.';
   if(preview.weaponDamageRule?.successStress)decision.stakes+=' On success, mark '+preview.weaponDamageRule.successStress+' Stress ('+preview.weaponDamageRule.feature+'); if unable to mark it, mark 1 HP instead.';
   if(!row.peer&&preview.weaponDamageRule?.successRecoveryChoice){const r=preview.weaponDamageRule.successRecoveryChoice;decision.stakes+=' On success, roll a d'+r.sides+'; on '+r.face+', choose to clear one HP or one Stress ('+preview.weaponDamageRule.feature+').';}
   if(!row.peer&&preview.weaponDamageRule?.successRecovery){const r=preview.weaponDamageRule.successRecovery;decision.stakes+=' On success, roll a d'+r.sides+'; on '+r.face+', clear '+r.amount+' '+r.resource+' ('+preview.weaponDamageRule.feature+').';}
   if(rerollOnMiss)decision.stakes+=' On a miss, you can keep the result or reroll with disadvantage.';
   if(preview.passiveReach)decision.stakes+=' Carried '+preview.passiveReach.proof.sources[0].name+' permits attacks within '+preview.passiveReach.range+' without changing the actual target range.';
   for(const activation of preview.equipmentActivations??(preview.equipmentActivation?[preview.equipmentActivation]:[]))decision.stakes+=' Activate '+activation.name+' for '+(activation.range?activation.range+' reach':'advantage')+' ('+(activation.limit-activation.used)+' of '+activation.limit+' uses remaining before this roll). One use is spent even on a miss.';
   // Veiled City MODERN_EQUIPMENT.md: the committed rest material is narrative, not a damage-type conversion.
   if(preview.attackMaterial)decision.stakes+=' Authorized Load: this attack counts as '+preview.attackMaterial.material+' material; its printed damage type is unchanged.';
   if(preview.alternate)decision.stakes+=' Alternate '+weapon.name+' attack ('+preview.alternate.trait+', '+preview.alternate.range+', '+preview.alternate.damage+' '+preview.alternate.damageType+').';
   if(preview.extending)decision.stakes+=' Extending applies '+preview.extending+' to the attack roll at the selected range.';
   if(preview.rangeOdds==='disadvantage')decision.stakes+=preview.aimed?' Aimed: this attack has disadvantage because of target proximity (SRD pp. 57, 59, 62, 65; Veiled City Hunting Rifle).':' Omnipresent: the extended attack has disadvantage (SRD p. 59).';
   if(preview.isolation?.advantage)decision.stakes+=' Dueling grants advantage against the isolated target (SRD p. 61).';
   if(preview.vulnerableTargetHash)decision.stakes+=' A Vulnerable target grants advantage on this attack (SRD p. 52).';
   if(mixed)decision.stakes+=' This hostile action grants no player resource gains, even if the PC is missed. Affected PC defenses are resolved privately.';
   if(paidTargetFeature){const payment=attackPreRollPayment(request);decision.stakes+=' Rolling '+(payment.resource==='hope'?'spends '+payment.amount+' Hope':'marks '+payment.amount+' Stress')+' ('+paidTargetFeature.feature+'). One attack roll is compared separately for '+preview.targets.map(target=>target.label+' (Difficulty '+target.difficulty+')').join(' and ')+'.'+(preview.groupDamageMode==='half'?' Each hit deals half damage, rounded up.':'');}
   if(preview.minionOverflow?.eligibleCount)decision.stakes+=' Enough damage to a Minion can defeat additional Minions within the same effective reach that this roll would also hit.';
   if(p.thrown)decision.stakes+=preview.weaponRetention==='returned'?' The weapon returns to your hand on a hit or miss.':
    preview.weaponRetention==='stockpiled'?' Another weapon from the stock remains ready on a hit or miss.':
    ' The thrown weapon is unequipped whether the attack hits or misses.';
  }else throw Error('Unknown rolled owner operation');
  const exp=decision.experience_offer==null?null:experienceOptions(s)[decision.experience_offer];if(decision.experience_offer!=null&&!exp)throw Error("Current GM-approved sheet Experience required");
  const ordinaryBoost=ordinaryBoostRef?paidWeaponTraitOptions(o.readActorSnapshot(s.campaign,a.id)?.data,decision.trait).find(v=>v.ref===ordinaryBoostRef):null;
  if(ordinaryBoostRef!==undefined&&!ordinaryBoost)throw Error('Exact equipped paid trait bonus required');
  if(ordinaryBoost)decision.stakes+=' Before rolling, mark '+ordinaryBoost.cost+' Stress ('+ordinaryBoost.feature+') for +'+ordinaryBoost.amount+' to this '+ordinaryBoost.trait+' Roll.';
  const plan=actionStore.prepareNativeOwnerActionRollPlan({...(ordinaryBoost?{paidTraitBonus:ordinaryBoost}:{}),declaration:decision.declaration,trait:decision.trait,difficulty:decision.difficulty,stakes:decision.stakes,effect,...(decision.odds?{contextual:decision.odds}:{}),...(exp?{experienceOffer:{name:exp.name,amount:exp.amount,...(exp.waiver?{waiver:exp.waiver}:{})}}:{})},o);
  return ownerRollPlanProjection(plan);
 }
 function inspect(s,receiptRef){
  if(receiptRef.startsWith(prefix+'peer-preattack:')&&peerPreAttack&&owner(s,false,false))return peerPreAttack.inspect(s,receiptRef);
  if(receiptRef.startsWith(helpInvitationPrefix)&&help)return help.inspect(s,receiptRef);
  if(receiptRef.startsWith(followupExperienceReceiptPrefix)&&followup)return followup.inspect(s,receiptRef);
  if(receiptRef.startsWith(prefix+'roll-plan:')){const a=owner(s,false,true),plan=a&&actionStore.readNativeOwnerActionRollPlan(s.campaign,s.id);if(!plan||s.recipients.length!==1&&!sharedOwnerRollKinds.includes(plan.input.effect.kind)||plan.prospectiveRequest.sourceRevision!==s.revision||plan.actorId!==a.id||plan.ownerUserId!==s.principal||receiptRef!==ownerRollPlanProjection(plan).receipt_ref)throw Error('Exact owner roll plan receipt required');const q=plan.prospectiveRequest.id;if(actionStore.readNativeOwnerActionRollBinding(s.campaign,q))actionStore.inspectNativeOwnerActionRollBinding(s.campaign,q,o);else actionStore.inspectNativeOwnerActionRollPlan(s.campaign,s.id,o);return ownerRollPlanProjection(plan);}
  if(receiptRef===blazeRef(s)){
   const a=owner(s,true,false),final=a&&blazeReceipt(s,a);if(!final)throw Error('Exact completed Blaze final action required');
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
  }else if(row.kind==='native_pc_area_movement'){
   if(!Array.isArray(row.effects)||!Array.isArray(row.after)||row.stressAfter?.current!==row.stressBefore?.current+row.rule?.stressCost||row.rule?.trigger!=='owner_action')throw Error('Native area movement receipt ancestry changed');
   // SRD pp. 51,66-69; Veiled City MULTIPLAYER_GM_RULES.md: hidden
   // forced movement is not player knowledge. Use the delivered contact head
   // and exact pre-effect pair, never reveal the private cohort or its size.
   const visibleMoved=Array.isArray(row.visibleMovement)&&row.visibleMovement.length>0;
   result={operation:'weapon_feature',feature:row.rule.feature,effects:[{kind:'stress_marked',resource:'stress',amount:row.rule.stressCost},...(visibleMoved?[{kind:'forced_movement',resource:'position',amount:1}]:[])]};
  }else throw Error('Unknown native no-roll receipt');
  const value={receipt_ref:row.id,status:'resolved_no_roll',source_ref:s.id,source_revision:s.revision,actor_ref:a.id,...result,effects_committed:true,disclosure:{recipient_ids:[s.principal],npc_knowledge:false}};
  if(!owner(s))throw Error('No-roll owner changed');
  return Object.freeze({...value,receipt_hash:hash(value)});
 }
 // SRD pp. 51,66-69: the mandatory anchor destination is printed.
 // Other tracked pairs require actual GM geometry; no hidden actor labels or
 // guessing ranges. The exact pair key never becomes an audience disclosure.
 function areaMoveOptions(s,a){
  const data=o.readActorSnapshot(s.campaign,a.id)?.data,life=actionStore.readPcLife(s.campaign,a.id)?.life;
  return areaWeaponMovementSources(data).flatMap(({item,rule})=>{
   if(!life||life.stress.max-life.stress.current<rule.stressCost)return [];
   try{
    const geometry=actionStore.inspectAreaMovement(s.campaign,s.scene,a.id,rule,o);
    if(!geometry.targets.length)return [];
    const variable=geometry.pairs.filter(p=>!p.anchor);
    return [{item,rule,geometry,variable}];
   }catch{return [];}
  });
 }
 // SRD pp. 51,66-69; Veiled City MULTIPLAYER_GM_RULES.md sections 2,6,7.
 // The independent GM may reason over the private encounter, but the first
 // intent prompt and player-facing receipt never receive that private frame.
 function privateAreaMovement(s,p){
  const a=owner(s),option=a&&areaMoveOptions(s,a).find(v=>v.item.id===p.item&&hash(v.geometry)===p.geometry_hash);
  if(!option)throw Error('Current area movement authority required');
  const c=s.campaign,scene=s.scene,world=o.readWorldSnapshot?.(c,scene);
  const roster=actionStore.readEncounterRoster(c,scene,option.geometry.openingRevision);
  const contextual=option.geometry.targets.some(t=>t.kind==='pc'&&rootedMovementSource(o.readActorSnapshot(c,t.actorId)?.data))||roster?.npcs?.some(v=>v.profileRef==='adversary:traffic-saint')||option.geometry.cohort.targets.some(t=>t.kind==='npc'&&actionStore.inspectEncounterNpc(c,scene,t.actorId,o).profileRef==='adversary:traffic-saint');
  if(!option.variable.length&&!contextual)return null;
  const refs=new Set([a.id,...option.geometry.pairs.flatMap(v=>[v.range.first,v.range.second])]);
  const actors=[...refs].sort().map(ref=>{const actor=o.readActor(c,ref),entity=world?.entities?.find(e=>e.id===ref);return {ref,name:entity?.name??actor?.name??ref,kind:actor?.kind};});
  return {geometry_hash:p.geometry_hash,anchor:a.id,destination:option.rule.anchorBand,actors,targets:option.geometry.targets.map(t=>({key:t.key,actor_ref:t.actorId,band:t.range.band})),pairs:option.variable.map(v=>({key:v.key,first:v.range.first,second:v.range.second,band:v.range.band})),records:(world?.records??[]).filter(r=>r.status==='active'&&(refs.has(r.subjectRef)||r.subjectRef===scene)).map(r=>({kind:r.kind,subjectRef:r.subjectRef,claim:r.claim,attributes:r.attributes}))};
 }
 function areaMoveRequest(s,a,p){
  if(!(exact(p,'geometry_hash,item,pairs')||exact(p,'contexts,geometry_hash,item,pairs'))||!Array.isArray(p.pairs))throw Error('Closed area movement decision required');
  const option=areaMoveOptions(s,a).find(v=>v.item.id===p.item);
  if(!option||p.geometry_hash!==hash(option.geometry)||p.pairs.length!==option.variable.length||new Set(p.pairs.map(v=>v.key)).size!==p.pairs.length||p.pairs.some(v=>!exact(v,'band,key')||!RANGE_BANDS.includes(v.band)||!option.variable.some(x=>x.key===v.key)))throw Error('Exact current area movement geometry required');
  if(p.contexts!==undefined&&(!Array.isArray(p.contexts)||new Set(p.contexts.map(v=>v.key)).size!==p.contexts.length||p.contexts.some(v=>!exact(v,'context,key')||!validForcedMovementContext(v.context)||!option.geometry.targets.some(t=>t.key===v.key))))throw Error('Exact current area movement context required');
  return {...terms(s,a),itemId:p.item,expectedGeometryHash:p.geometry_hash,...(p.contexts?.length?{contexts:p.contexts}:{}),pairs:option.geometry.pairs.map(x=>({key:x.key,band:x.anchor?option.rule.anchorBand:p.pairs.find(v=>v.key===x.key).band}))};
 }
 function propose(s,input){
  const a=owner(s),p=input.action?.parameters,kind=input.action?.kind;
  if(kind===blazeKind){
   // A completed Blaze is replayed for its dead owner; otherwise the owner must be current.
   const b=owner(s,true,false);if(!b||input.source_ref!==s.id||input.actor_ref!==b.id)throw Error('Current private declared action required');
   if(!exact(p,'declaration')||typeof p.declaration!=='string'||!p.declaration.trim()||typeof s.text!=='string'||!s.text.includes(p.declaration)||s.text.indexOf(p.declaration)!==s.text.lastIndexOf(p.declaration))throw Error('Exact selected Blaze declaration required');
   if(!blazeReceipt(s,b)){if(!owner(s,false,false))throw Error('Current private declared action required');const pending=pendingBlaze(actionStore,s.campaign,b.id);if(!pending)throw Error('Pending Blaze of Glory final action required');blaze.execute(s,b.id,pending.attackRef,{check:o.check,declaration:p.declaration});}
   else{const attackRef=actionStore.readPcLife(s.campaign,b.id).life.deathState.request.slice('incoming-death:'.length);if(actionStore.readIncomingBlazeApproval(s.campaign,attackRef)?.binding?.action?.declaration!==p.declaration)throw Error('Exact saved Blaze declaration required');}
   return inspect(s,blazeRef(s));
  }
  if(!a||input.source_ref!==s.id||input.actor_ref!==a.id||actionStore.readNativeOwnerActionRollPlan?.(s.campaign,s.id)||peerPreAttack?.read(s))throw Error('Current private declared action required');
  // Replay the exact submitted decision, not a second movement using new ranges.
  const prior=actionStore.readNativePcNoRoll(s.campaign,s.id);
  if(prior){
   const projection=inspect(s,ref(s));
   if(kind===move&&prior.kind==='native_pc_movement'&&exact(p,'distance,updates')&&p.distance===prior.request.distance&&Array.isArray(p.updates)&&p.updates.length===prior.request.updates.length){
    // SRD pp. 51, 92: moving invalidates a peer's sight-range binding.
    // For exact replay only, compare the prior movement's pre-range and its
    // owner-scoped historical contact head. Never reuse it for a fresh move.
    const rows=prior.before.flatMap(range=>{
     const other=range.first===a.id?range.second:range.first;
     const head=actionStore.readTargetingHead(s.campaign,s.scene,prior.openingRevision,a.id,other);
     if(!head||head.controllerUserId!==s.principal||head.observerControlRevision!==a.controlRevision||head.availability!=='available'||head.targetKind==='pc'&&head.rangeHash!==hash(range))return [];
     return [{npcId:other,targetRef:head.targetRef}];
    });
    if(rows.length===p.updates.length&&new Set(p.updates.map(v=>v.target_ref)).size===p.updates.length&&p.updates.every(v=>exact(v,'band,target_ref')&&prior.request.updates.some(u=>u.npcId===rows.find(x=>x.targetRef===v.target_ref)?.npcId&&u.band===v.band)))return projection;
   }
   if(kind===clear&&prior.kind==='native_pc_condition_clear'&&exact(p,'condition_ref')&&p.condition_ref===prior.request.conditionRef)return projection;
   if(kind===areaMoveKind&&prior.kind==='native_pc_area_movement'&&(exact(p,'geometry_hash,item,pairs')||exact(p,'contexts,geometry_hash,item,pairs'))&&hash(p.contexts??[])===hash(prior.request.contexts??[])&&p.geometry_hash===prior.request.expectedGeometryHash&&p.item===prior.request.itemId&&Array.isArray(p.pairs)&&new Set(p.pairs.map(v=>v.key)).size===p.pairs.length&&p.pairs.length===prior.request.pairs.filter(v=>prior.effects.some(e=>e.before.some(r=>![r.first,r.second].includes(a.id)&&hash([r.first,r.second])===v.key))).length&&p.pairs.every(v=>prior.request.pairs.some(u=>u.key===v.key&&u.band===v.band)))return projection;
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
  }else if(kind===areaMoveKind){
   actionStore.commitNativePcAreaMovement(areaMoveRequest(s,a,p),o);
  }else throw Error('Unknown native no-roll operation');
  return inspect(s,ref(s));
 }
 function context(s){
  const result={status:'available',operations:[],effects_committed:false},a=owner(s);
  if(!a)return result;
  const shared=s.recipients.length!==1;
  // While a Blaze final action is pending, it is the only action offered (owner-private only).
  if(shared&&pendingBlaze(actionStore,s.campaign,a.id))return result;
  if(pendingBlaze(actionStore,s.campaign,a.id)){result.operations.push({source_ref:s.id,actor_ref:a.id,expected_revision:s.revision,action:{kind:blazeKind,parameters:{}},reason:'This character chose Blaze of Glory and has exactly one final action. Select resolve only when the current message explicitly declares one concrete final action by this character: it automatically critically succeeds, and then the character dies. Use none for questions, OOC, speech without an action or hypothetical plans; use unresolved for several actions or for an outcome that is not an action of this character.'});return result;}
  if(peerPreAttack?.read(s)||actionStore.readNativePcNoRoll(s.campaign,s.id)||actionStore.pendingRollMetadata(s.campaign,s.principal,s.scene,a.id).length)return result;
  const base={source_ref:s.id,actor_ref:a.id,expected_revision:s.revision};
  // SRD pp. 66-69: only the owner's explicit crack of the equipped whip.
  for(const v of areaMoveOptions(s,a))result.operations.push({...base,action:{kind:areaMoveKind,parameters:{item:v.item.id,geometry_hash:hash(v.geometry),pairs:[],context_targets:[]}},reason:'Only for the explicit current use of '+v.item.name+' / '+v.rule.feature+', not an attack or hypothetical. Mark 1 Stress and force all adversaries at Melee back to Close. Select resolve, distance:null,bands:[]. The independent GM separately adjudicates any non-anchor pair geometry or terrain; no hidden identities are disclosed.'});
  // Veiled City Modern Equipment (field gear, Breaching, Concealable); SRD p. 49:
  // the GM qualifies the specific non-attack task; the owner rolls.
  // One discovery option per printed profile bounds capacity; any exact
  // eligible instance still validates at proposal, preparation and replay.
  for(const gear of equipmentContextualRollOptions(o.readActorSnapshot(s.campaign,a.id)?.data?.inventory).filter((v,i,all)=>all.findIndex(w=>w.name===v.name)===i))result.operations.push({...base,action:{kind:equipmentRollKind,parameters:{item:gear.itemId}},reason:'Only select roll for an explicit current attempt with '+gear.name+' to '+gear.task+' Do not offer for questions, irrelevant tasks, attacks, or another action. The printed advantage is applied natively; adjudicate trait, Difficulty and stakes. Do not duplicate this advantage as contextual odds.'});
  // SRD pp. 52, 184: offer only the owner's already-confirmed long-rest move.
  for(const p of shared?[]:actionStore.readPendingProjectRolls?.(s.campaign,a.id,s.principal)??[])result.operations.push({...base,action:{kind:projectKind,parameters:{project_roll_ref:p.id}},reason:'Only when the owner explicitly declares resolving their confirmed project work: '+p.title+' ('+p.remaining+' countdown remaining). Choose roll, relevant trait, Difficulty and stakes; no movement or additional downtime move. Native progress is calculated from the settled Duality roll.'});
  let rows=[];try{rows=ranges(s,a);}catch{}
  const travelMax=actionTravelBands(s).at(-1);
  if(rows.length)result.operations.push({...base,action:{kind:move,parameters:{distance:null,updates:rows.map(v=>({target_ref:v.targetRef,band:v.range.band}))}},reason:'Only for the current explicit owner movement declaration when the GM adjudicates whether it needs a roll. If the owner also explicitly declares a separate ordinary action with no printed feature mechanic, and that other action requires a roll but the travel up to '+travelMax+' is already legal, select roll with incidental_movement:true. Do not use this to bypass a printed feature or attack. Set distance to the actual travel band and update every listed target range based on the established fiction. Current targets: '+(armorWallWalking(o.readActorSnapshot(s.campaign,a.id)?.data)?'Equipped Wall-Crawling allows walking on walls as easily as on the ground. Use the ordinary movement adjudication and range terms. ':'')+rows.map(v=>v.targetRef+' = '+v.label+' ('+v.range.band+')').join('; ')});
  // Attacks are offered for each visible target within reach of a sheet weapon.
  try{
   // A defeated NPC has no HP left to mark, so a weapon attack on it cannot settle. The ordinary Action Roll covers it:
   // the player may still act on the fallen NPC and the GM rules on it in the story (Agency-Preserving section 4).
   const sheet=o.readActorSnapshot(s.campaign,a.id)?.data,weapons=sheetWeapons(sheet),visible=ranges(s,a,{complete:false}).filter(v=>actionStore.inspectEncounterNpc(s.campaign,s.scene,v.npcId,o).hp.current>0),paired=[],approaches=[];
   const stress=actionStore.readPcLife(s.campaign,a.id)?.life?.stress;
   for(const v of visible)for(const w of weapons){
    const thrown=compileWeaponThrow(sheet,w),pairedRule=pairedWeaponRule(w,sheet),variableTargets=extraTargetWeaponRule(w),alternate=alternateWeaponProfile(w);
    const singleTarget=pairedRule||variableTargets?' Only use this option for a single target.':'';
    if(!weaponUseEligible(sheet,w))continue;
    const terms=weaponRangeTerms(w,v.range.band,{passiveReach:passiveWeaponReach(sheet,w)}),extending=hasExtending(w),reach=terms.reachable;
    let aimed=null;
    if(hasAimed(w)){try{aimed=aimedAttackTerms(w,v.range.band,{campaignId:s.campaign,sceneId:s.scene,actorId:a.id,npcId:v.npcId,readAlliedActors:(c,s,a)=>readAimedAllies(c,s,a,v.npcId,actionStore,o),readRange:(...args)=>actionStore.inspectEncounterRange(...args,o)});}catch{continue;}}
    if(reach)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name}},reason:'Only for an explicit current attack on '+v.label+' ('+v.range.band+') with '+w.name+' ('+w.trait+', '+w.range+', '+w.damage+' '+w.damageType+(w.features.length?'; '+w.features.join(', '):'')+'). An attack always rolls: choose roll and write the stakes; the trait and Difficulty are set by the weapon and the target.'+singleTarget+(extending?' This weapon can extend to the target at a native attack penalty.':aimed?.disadvantage?' Aimed applies disadvantage; the owner may choose the separately offered Stress waiver.':terms.odds?' This extended attack has disadvantage.':'')});
    else if(rows.length&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(travelMax))
     approaches.push({...base,action:{kind:attackKind,parameters:{requires_movement:true,target_ref:v.targetRef,weapon:w.name}},
      reason:'Use only when the player declares moving before attacking '+v.label+' ('+v.range.band+') with '+w.name+' and the established path reaches '+w.range+' within '+travelMax+' travel. Supply the actual distance and all resulting range bands. Use unresolved if the path or destination is uncertain.'});
    const drain=reach?sourceWeaponDamageRule(w)?.successDrain:null;
    if(drain)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,success_drain:true}},reason:'Only when the owner explicitly invokes Draining: on a hit spend 1 Hope to force the target to mark Stress; clear a Stress only on an actual target Stress mark. No bundled movement.'});
    const proficiency=reach?paidWeaponProficiency(sheet,w,v.range.band):null;
    if(proficiency&&(proficiency.resource==='gold'?(()=>{try{return goldHandfuls(sheet.resources.gold)>=1;}catch{return false;}})():!!stress))result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,success_proficiency:proficiency.feature}},reason:'Only when the owner explicitly chooses '+proficiency.feature+' and '+(proficiency.resource==='gold'?'spends 1 handful of gold':'marks 1 Stress')+' to increase damage Proficiency on a successful attack. No bundled movement.'});
    const condition=reach?paidWeaponCondition(sheet,w,v.range.band):null;
    if(condition)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,success_condition:condition.name}},reason:'Only when the owner explicitly chooses '+condition.feature+' and spends 1 Hope on a successful attack to make '+v.label+' temporarily '+condition.name+'. Otherwise use the ordinary attack. No bundled movement.'});
    const forcedRule=weaponForcedMovementRule(w);
    if(reach&&forcedRule&&v.range.band!==forcedRule.anchorBand){
     try{
      const contacts=forcedContacts(s,a,v);
      // SRD pp. 62-64,66-69: qualify both independent paid hit effects.
      if(proficiency&&proficiency.resource!=='gold'&&forcedRule.hopeCost)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,success_proficiency:proficiency.feature,forced_updates:contacts.map(x=>({target_ref:x.target_ref,band:x.actorId===a.id?forcedRule.anchorBand:x.range.band}))}},reason:'Qualify both independent optional hit features on a stationary attack without electing either. Supply distance:null and complete forced target bands relative to '+contacts.map(x=>x.label+' ('+x.range.band+')').join('; ')+'. Self must be '+forcedRule.anchorBand+'. Never invent ranges.'});
      if(condition&&forcedRule.hopeCost)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,success_condition:condition.name,forced_updates:contacts.map(x=>({target_ref:x.target_ref,band:x.actorId===a.id?forcedRule.anchorBand:x.range.band}))}},reason:'For an ordinary stationary attack, qualify both printed optional hit effects without electing either; Grappling is either/or. Supply distance:null and complete forced target bands relative to '+contacts.map(x=>x.label+' ('+x.range.band+')').join('; ')+'. Self must be '+forcedRule.anchorBand+'. If geometry is uncertain, use ordinary attack; never invent ranges.'});
      result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,
       forced_updates:contacts.map(x=>({target_ref:x.target_ref,band:x.actorId===a.id?forcedRule.anchorBand:x.range.band}))}},
       reason:'Only when the owner explicitly invokes '+forcedRule.feature+' to move '+v.label+' to '+forcedRule.anchorBand+' on a hit. '+(forcedRule.hopeCost?'Spend '+forcedRule.hopeCost+' Hope only on success.':'No extra cost or roll.')+' Supply distance:null and bands for every forced_updates entry in order, or if the owner explicitly approaches first, distance and bands for the approach and forced_bands for the subsequent pull, including '+forcedRule.anchorBand+' for self. These bands describe the moved target relative to '+contacts.map(x=>x.label+' (currently '+x.range.band+')').join('; ')+'. Use unresolved if the path or any resulting band is uncertain. Otherwise choose ordinary attack.'});
     }catch{}
    }
    if(aimed?.disadvantage&&reach&&stress&&stress.current<stress.max)result.operations.push({...base,action:{kind:attackKind,parameters:{ignore_aimed:true,target_ref:v.targetRef,weapon:w.name}},reason:'Only when the owner explicitly chooses to mark 1 Stress to ignore the Aimed proximity disadvantage. Otherwise choose the ordinary attack option.'});
    if(alternate&&weaponRangeTerms(alternate,v.range.band,{passiveReach:passiveWeaponReach(sheet,alternate)}).reachable)result.operations.push({...base,action:{kind:attackKind,parameters:{alternate:true,target_ref:v.targetRef,weapon:w.name}},
     reason:'Only for a current attack with the alternate form of '+w.name+' against '+v.label+' ('+v.range.band+'). Use when the owner declares the alternate form or the described use fits only that form. Alternate attack: '+alternate.trait+', '+alternate.range+', '+alternate.damage+' '+alternate.damageType+'. The roll control confirms this form.'});
    // Devastating is the owner's paid choice before the roll: offered only with an unmarked Stress slot.
    if(hasDevastating(w)&&stress&&stress.current<stress.max&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(passiveWeaponReach(sheet,w)?.range??w.range))result.operations.push({...base,action:{kind:attackKind,parameters:{devastating:true,target_ref:v.targetRef,weapon:w.name}},reason:'Only when the owner explicitly marks a Stress to use Devastating while attacking '+v.label+' with '+w.name+': the damage die becomes a d20. Otherwise use the ordinary attack option.'});
    if(thrown&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(thrown.range))result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,thrown:true,weapon:w.name}},reason:'Only when the owner explicitly throws '+w.name+' at '+v.label+'. Use '+thrown.trait+'.'+singleTarget});
    const hasStress=stress&&stress.current<stress.max,hopeGroup=variableTargets?.resource==='hope';
    if(variableTargets&&(hopeGroup?actionStore.readPcLife(s.campaign,a.id)?.hope?.hope>=1:hasStress)&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(passiveWeaponReach(sheet,w)?.range??w.range)){
     const eligible=visible.filter(other=>other.npcId!==v.npcId&&RANGE_BANDS.indexOf(other.range.band)<=RANGE_BANDS.indexOf(passiveWeaponReach(sheet,w)?.range??w.range));
     const includesPrimary=variableTargets.includesPrimary,max=hopeGroup?Math.min(12,eligible.length):Math.min(12,stress.max-stress.current-Number(includesPrimary),eligible.length);
     if(includesPrimary||max>0)paired.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,additional_targets:eligible.map(t=>t.targetRef),...(includesPrimary?{includes_primary:true}:{}),weapon:w.name}},
      reason:'Only when the owner explicitly invokes '+variableTargets.feature+' with '+w.name+' against '+v.label+' and chosen targets. Include only chosen additional refs, at most '+max+'. '+(hopeGroup?'Spend 1 Hope for the whole group; successful targets take half damage.':includesPrimary?'Each target, including '+v.label+', costs 1 Stress. Use an empty additional_targets array if the owner chose only '+v.label+'.':'Each additional target costs 1 Stress.')+' Eligible: '+eligible.map(t=>t.label+' ('+t.targetRef+')').join(', ')+'.'});
    }
    if(!hasStress||!pairedRule||pairedRule.secondTargetRange&&thrown?.feature!==pairedRule.feature)continue;
    for(const second of visible){
     if(second.npcId===v.npcId)continue;
     if(pairedRule.secondTargetRange){
      let pair;
      try{pair=actionStore.inspectEncounterRange(s.campaign,s.scene,v.npcId,second.npcId,o);}catch{continue;}
      if(RANGE_BANDS.indexOf(pair.band)>RANGE_BANDS.indexOf(pairedRule.secondTargetRange))continue;
     }
     for(const isThrow of [false,true]){
      const reach=isThrow?thrown?.range:passiveWeaponReach(sheet,w)?.range??w.range;
      if(!reach||RANGE_BANDS.indexOf(v.range.band)>RANGE_BANDS.indexOf(reach)||
       !pairedRule.secondTargetRange&&RANGE_BANDS.indexOf(second.range.band)>RANGE_BANDS.indexOf(reach))continue;
      paired.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,additional_target:second.targetRef,weapon:w.name,...(isThrow?{thrown:true}:{})}},
       reason:'Use this only when the owner invokes '+pairedRule.feature+' or chooses to mark 1 Stress to attack both '+v.label+' and '+second.label+' with '+w.name+' by '+(isThrow?'throwing it.':'using its normal attack.')+' The owner confirms the cost on Roll.'});
      if(!isThrow&&pairedRule.feature==='Quick'&&condition?.feature==='Entangling')paired.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,additional_target:second.targetRef,weapon:w.name,success_condition:condition.name}},reason:'Only when the owner declares the paid Quick attack against both '+v.label+' and '+second.label+' and specifically invokes '+condition.feature+' against '+v.label+'. Mark 1 Stress for Quick; a separate private choice after a hit on '+v.label+' can spend 1 Hope for temporary '+condition.name+'. Never elect the cost or apply the condition to the second target.'});
     }
    }
   }
   // Peer attacks share the owner plan and private defense transport.
   // Only the qualified stationary Quick pair may mix NPC and peer targets.
   // Attacks on other PCs (PvP) keep the private defense transport: not offered in a shared channel.
   const peers=shared?[]:peerAttackRanges(s,a);
   if(stress&&stress.current<stress.max&&peers.length&&(visible.length||peers.length>1)){
    const attackBase={...terms(s,a),resolution:'requires_roll'};
    for(const w of weapons){
     if(!weaponUseEligible(sheet,w)||pairedWeaponRule(w,sheet)?.feature!=='Quick')continue;
     for(const first of [...visible,...peers])for(const second of [...visible,...peers]){
      if(first.npcId===second.npcId||!first.peer&&!second.peer)continue;
      const request={...attackBase,npcId:first.npcId,weapon:w,expectedRangeHash:hash(first.range),...(first.peer?{peerTargetRef:first.targetRef}:{}),additionalTarget:{npcId:second.npcId,expectedRangeHash:hash(second.range),primaryRef:first.targetRef,targetRef:second.targetRef}};
      try{if(!actionStore.previewPcAttack(request,o)?.hostileCohort)continue;}
      catch(error){
       if(!peerPreAttack||!first.peer||!second.peer||error.message!=='Peer pre-attack Armor defense review requires native qualification')continue;
       try{const capture=actionStore.inspectAggregatePeerPreAttackDefense(request,o);if(!supportsDeliveredAggregateArmorReview(capture))continue;}catch{continue;}
      }
      paired.push({...base,action:{kind:attackKind,parameters:{target_ref:first.targetRef,additional_target:second.targetRef,weapon:w.name}},reason:'Only for the owner-declared stationary Quick attack on '+first.label+' and '+second.label+' with '+w.name+'. Mark 1 Stress for one attack roll, compare each target separately; no player resource gains from this hostile action. Affected PC defenses are private.'});
     }
    }
   }
   // SRD pp. 62,64-65: expand the existing Bouncing subset offer to
   // entitled peers. The owner's actual subset is independently qualified.
   if(stress&&stress.current<stress.max&&peers.length){
    const attackBase={...terms(s,a),resolution:'requires_roll'},all=[...visible,...peers];
    for(const w of weapons){
     const rule=extraTargetWeaponRule(w);
     if(!weaponUseEligible(sheet,w)||rule?.feature!=='Bouncing')continue;
     const capacity=stress.max-stress.current-Number(rule.includesPrimary);
     for(const first of all){
      const req={...attackBase,npcId:first.npcId,weapon:w,expectedRangeHash:hash(first.range),...(first.peer?{peerTargetRef:first.targetRef}:{})};
      const existing=paired.find(v=>v.action.parameters.weapon===w.name&&v.action.parameters.target_ref===first.targetRef&&Array.isArray(v.action.parameters.additional_targets));
      const eligible=all.filter(second=>{
       if(second.npcId===first.npcId||capacity<1||!first.peer&&!second.peer)return false;
       const target=v=>({npcId:v.npcId,expectedRangeHash:hash(v.range),primaryRef:first.targetRef,targetRef:v.targetRef});
       const pair={...req,additionalTargets:[target(second)]};
       try{return !!actionStore.previewPcAttack(pair,o)?.hostileCohort;}
       catch(error){
        if(!peerPreAttack||error.message!=='Peer pre-attack Armor defense review requires native qualification')return false;
        const supported=request=>{try{return supportsDeliveredAggregateArmorReview(actionStore.inspectAggregatePeerPreAttackDefense(request,o));}catch{return false;}};
        if(supported(pair))return true;
        // A mixed NPC/PC pair is not yet an aggregate defense roster.
        // Offer a reference only if it can belong to a qualified two-peer
        // subset within the printed cost. The actual selection is checked
        // again as a whole; this is not admission of the pair by itself.
        if(capacity<2||first.peer&&second.peer)return false;
        return peers.some(third=>third.npcId!==first.npcId&&third.npcId!==second.npcId&&supported({...req,additionalTargets:[target(second),target(third)]}));
       }
      }).map(v=>v.targetRef);
      let solo=false;
      if(first.peer&&rule.includesPrimary)try{solo=!!actionStore.previewPcAttack({...req,additionalTargets:[],primaryTargetRef:first.targetRef},o)?.hostileCohort;}catch{}
      if(!eligible.length&&!solo)continue;
      const refs=[...new Set([...(existing?.action.parameters.additional_targets??[]),...eligible])],max=Math.min(12,capacity,refs.length);
      const offer={...base,action:{kind:attackKind,parameters:{target_ref:first.targetRef,additional_targets:refs,...(rule.includesPrimary?{includes_primary:true}:{}),weapon:w.name}},
       reason:'Only for the owner-declared Bouncing attack with '+w.name+' against '+first.label+' and their chosen additional targets. Select only declared refs, at most '+max+'. '+(rule.includesPrimary?'Each chosen target including the primary costs 1 Stress.':'Each additional target costs 1 Stress.')+' A hostile PC cohort grants no player resource gains; affected PC defenses are private. For an aggregate optional pre-attack defense, the exact selected subset must contain at least two independent PC targets; unsupported subsets remain held.'};
      if(existing)paired[paired.indexOf(existing)]=offer;else paired.push(offer);
     }
    }
   }
   for(const v of peers)for(const w of weapons){
    if(!weaponUseEligible(sheet,w)||!peerWeaponSupported(w))continue;
    // SRD pp. 51, 55-69, 92: same printed throw, reroll and pre-roll cost
    // families for a single peer; Veiled City AGENTS.md suppresses gains only.
    const thrown=compileWeaponThrow(sheet,w);
    // SRD pp. 56-68,92: offer the exact alternate profile even if the normal
    // mode cannot reach. Reuse the peer's private incoming-defense workflow.
    const alt=alternateWeaponProfile(w);
    const alternateOption=alt&&weaponRangeTerms(alt,v.range.band,{passiveReach:passiveWeaponReach(sheet,alt)}).reachable?{...base,action:{kind:attackKind,parameters:{alternate:true,target_ref:v.targetRef,weapon:w.name}},reason:'Use the declared alternate form of '+w.name+' against '+v.label+' ('+alt.trait+', '+alt.range+', '+alt.damage+' '+alt.damageType+'). The private roll confirms this form.'}:null;
    const throwOption=thrown&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(thrown.range)?{...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,thrown:true,weapon:w.name}},reason:'Only when the owner explicitly throws '+w.name+' at '+v.label+'. Use '+thrown.trait+'; ordinary throw disposition and private defense apply.'}:null;
    if(!weaponRangeTerms(w,v.range.band,{passiveReach:passiveWeaponReach(sheet,w)}).reachable){
     if(throwOption)result.operations.push(throwOption);
     if(alternateOption)result.operations.push(alternateOption);
     if(rows.length&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(travelMax))
      approaches.push({...base,action:{kind:attackKind,parameters:{requires_movement:true,target_ref:v.targetRef,weapon:w.name}},reason:'Only when the player declares an approach within '+travelMax+' then attack and the established path reaches weapon range with clear line of sight at the destination. Supply actual distance and all resulting bands; unresolved if uncertain.'});
     continue;
    }
    let aimed=null;
    if(hasAimed(w)){try{aimed=aimedAttackTerms(w,v.range.band,{campaignId:s.campaign,sceneId:s.scene,actorId:a.id,npcId:v.npcId,readAlliedActors:(c,s,a)=>readAimedAllies(c,s,a,v.npcId,actionStore,o),readRange:(...args)=>actionStore.inspectEncounterRange(...args,o)});}catch{continue;}}
    if(stress&&stress.current<stress.max){
     if(aimed?.disadvantage)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,ignore_aimed:true}},reason:'Explicit owner choice: mark 1 Stress before rolling to ignore Aimed disadvantage.'});
     if(hasDevastating(w))result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,devastating:true}},reason:'Explicit owner choice: mark 1 Stress before rolling to use d20 damage dice.'});
    }
    result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name}},reason:'Only for the owner?s explicit current attack on '+v.label+' ('+v.range.band+') with '+w.name+'. Use roll. The target Evasion and weapon trait are authoritative; the affected owner chooses applicable defenses. Do not assume consent or add other targets. For declared movement within the equipped action movement range before attacking, the GM must establish the path and clear line of sight at the destination; do not infer sight from range alone. Explicit legal movement within the equipped action movement range after the attack may use movement_timing:after. No player resource gains from this PvP roll.'});
    if(throwOption)result.operations.push(throwOption);
    if(alternateOption)result.operations.push(alternateOption);
    // SRD pp. 65,66-69,92; Veiled City PvP: paid costs and target effects
    // remain applicable while player resource awards are suppressed.
    const proficiency=paidWeaponProficiency(sheet,w,v.range.band),condition=paidWeaponCondition(sheet,w,v.range.band),drain=sourceWeaponDamageRule(w)?.successDrain,hope=actionStore.readPcLife(s.campaign,a.id)?.hope?.hope;
    if(proficiency&&(proficiency.resource==='gold'?(()=>{try{return goldHandfuls(sheet.resources.gold)>=1;}catch{return false;}})():stress&&stress.current<stress.max))result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,success_proficiency:proficiency.feature}},reason:'Explicit owner choice: pay '+(proficiency.resource==='gold'?'1 handful of gold':'1 Stress')+' on a hit for +1 damage Proficiency. No bundled movement or player resource awards.'});
    if(condition&&hope>=condition.amount)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,success_condition:condition.name}},reason:'Explicit owner choice: pay 1 Hope on a hit for the temporary '+condition.name+' condition. No bundled movement.'});
    if(drain&&hope>=drain.hopeCost)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,success_drain:true}},reason:'Explicit owner choice: pay 1 Hope on a hit to impose Stress on this target. No attacker recovery in PvP. No bundled movement.'});
    // SRD pp. 62-69, 92; Veiled City PvP: a printed successful-hit
    // relocation does not require bilateral consent or grant player resources.
    const rule=weaponForcedMovementRule(w);
    if(rule&&v.range.band!==rule.anchorBand&&(!rule.hopeCost||actionStore.readPcLife(s.campaign,a.id)?.hope?.hope>=rule.hopeCost))try{
     const contacts=forcedContacts(s,a,v);
     if(proficiency&&proficiency.resource!=='gold'&&stress&&stress.current<stress.max&&rule.hopeCost&&hope>=rule.hopeCost)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,success_proficiency:proficiency.feature,forced_updates:contacts.map(x=>({target_ref:x.target_ref,band:x.actorId===a.id?rule.anchorBand:x.range.band}))}},reason:'Qualify both independent optional hit features without electing either. Supply distance:null and complete forced target bands relative to '+contacts.map(x=>x.label+' ('+x.range.band+')').join('; ')+'. Self must be '+rule.anchorBand+'. No player gains in PvP.'});
     if(condition&&rule.hopeCost&&hope>=rule.hopeCost)result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,success_condition:condition.name,forced_updates:contacts.map(x=>({target_ref:x.target_ref,band:x.actorId===a.id?rule.anchorBand:x.range.band}))}},reason:'For an ordinary stationary attack, qualify both printed optional hit effects, never elect one; Grappling is either/or. Supply distance:null and complete forced target bands relative to '+contacts.map(x=>x.label+' ('+x.range.band+')').join('; ')+'. Self must be '+rule.anchorBand+'. No player resource gains in PvP.'});
     result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,forced_updates:contacts.map(x=>({target_ref:x.target_ref,band:x.actorId===a.id?rule.anchorBand:x.range.band}))}},
      reason:'Only for the explicit owner choice of '+rule.feature+' on a hit. Supply distance:null and complete resulting bands (or explicit approach distance and bands plus forced_bands) for the moved target relative to '+contacts.map(x=>x.label+' ('+x.range.band+')').join('; ')+'. Self must be '+rule.anchorBand+'. No extra roll or defender movement choice.'});
    }catch{}
   }
   // SRD p. 77: describe the permitted trait choices on the existing option;
   // this avoids a parallel action family or combinatorial mode expansion.
   const describeTraits=option=>{if(option.action.kind!==attackKind)return;const w=weapons.find(v=>v.name===option.action.parameters.weapon),traits=weaponAttackTraitOptions(sheet,w);if(traits.length)option.reason+=' Attached trait gems permit '+traits.join(', ')+' for this attack when the owner chooses that trait; otherwise use the ordinary printed trait. The roll confirmation binds the selected trait.';};
   // SRD p. 76: list only currently qualified attached range activations.
   for(const v of [...visible,...peers])for(const w of weapons){
    if(!weaponUseEligible(sheet,w)||v.peer&&!peerWeaponSupported(w))continue;
    const reachable=weaponRangeTerms(w,v.range.band,{passiveReach:passiveWeaponReach(sheet,w)}).reachable;
    const available=weaponAttackActivationOptions(sheet,w).filter(activation=>{try{actionStore.inspectWeaponActivation(s.campaign,a.id,w,activation.ref,o);return true;}catch{return false;}});
    for(const activation of available){
     if(activation.range?(RANGE_BANDS.indexOf(v.range.band)>RANGE_BANDS.indexOf(activation.range)||reachable):!reachable)continue;
     result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,attack_activation:activation.ref}},reason:'Only when the owner explicitly activates '+activation.name+' to attack '+v.label+' with '+(activation.range?activation.range+' reach':'advantage')+'. '+activation.limit+' use(s) per rest; one spent even on a miss.'});
     // SRD pp.53,76: one reach activation and one odds activation may be
     // chosen together for an otherwise out-of-reach attack.
     if(activation.range)for(const odds of available.filter(v=>v.advantage&&!v.range))result.operations.push({...base,action:{kind:attackKind,parameters:{target_ref:v.targetRef,weapon:w.name,attack_activations:[activation.ref,odds.ref]}},reason:'Only when the owner explicitly activates BOTH '+activation.name+' for '+activation.range+' reach and '+odds.name+' for advantage against '+v.label+'. Each spends one use even on a miss.'});
    }
   }
   for(const option of [...result.operations,...approaches,...paired])describeTraits(option);
   // SRD p. 60: offer the source-qualified optional modifier for ordinary
   // Presence attacks, including peers. The owner must explicitly elect it.
   if(stress&&stress.current<stress.max){
    // Non-attack options retain the original effect and require a rolled
    // Presence adjudication, never an automatic successful resolution.
    const ordinary=result.operations.filter(v=>[move,clear,projectKind].includes(v.action.kind));
    for(const option of ordinary)for(const boost of paidWeaponTraitOptions(sheet,'Presence'))result.operations.push({...option,action:{...option.action,parameters:{...option.action.parameters,trait_boost:boost.ref}},reason:'Only when the owner explicitly invokes '+boost.feature+' on a necessary Presence Roll. Mark '+boost.cost+' Stress for +'+boost.amount+'; choose roll and trait Presence, never resolve. '+option.reason});
    // SRD pp. 53,60,76: paid flat modifiers and explicitly chosen limited
    // activations use independent sources on the same ordinary Action Roll.
    const plain=result.operations.filter(v=>v.action.kind===attackKind&&['target_ref,weapon','attack_activation,target_ref,weapon','attack_activations,target_ref,weapon'].includes(Object.keys(v.action.parameters).sort().join(',')));
    for(const option of plain){const w=weapons.find(v=>v.name===option.action.parameters.weapon);for(const boost of paidWeaponTraitOptions(sheet,w?.trait))result.operations.push({...option,action:{...option.action,parameters:{...option.action.parameters,trait_boost:boost.ref}},reason:'Only when the owner explicitly invokes '+boost.feature+' or marks '+boost.cost+' Stress for its +'+boost.amount+' '+boost.trait+' Roll bonus. '+option.reason});}
   }
   const direct=[...result.operations,...approaches];
   if(direct.length+paired.length<=16){
    result.operations.push(...paired,...approaches);
   }else{
    // Group by weapon mode and retain exact primary-to-secondary choices.
    const grouped=new Map(),contacts=new Map([...visible,...peers].map(v=>[v.targetRef,v]));
    result.operations=direct.filter(v=>v.action.kind!==attackKind);
    for(const v of [...direct.filter(v=>v.action.kind===attackKind),...paired]){
     const {target_ref:ref,additional_target,additional_targets,...mode}=v.action.parameters;
     const secondary=additional_target?'single':additional_targets?'subset':null;
     const key=JSON.stringify([mode,secondary]);
     const contact=contacts.get(ref);
     if(!grouped.has(key))grouped.set(key,{...v,action:{kind:attackKind,parameters:{...mode,...(secondary?{secondary}:{}),targets:[]}},
      reason:'Use for the declared attack with '+mode.weapon+'. Choose one listed primary target.'+
       (mode.forced_updates&&mode.success_proficiency?' Qualify both independent optional hit features, distance:null and complete resulting bands; do not elect either.':mode.forced_updates&&mode.success_condition?' For a stationary attack qualify both printed optional hit effects; distance:null and complete resulting bands for the moved target; do not elect either.':mode.forced_updates?' Only when the owner explicitly invokes the printed forced movement feature; distance:null and complete resulting bands for the target relative to the forced_updates entries. Self must match the listed band.':mode.success_drain?' Only when the owner explicitly invokes Draining, spending 1 Hope on success.':mode.success_proficiency?' Only when the owner explicitly invokes '+mode.success_proficiency+' to '+(mode.success_proficiency==='Greedy'?'spend 1 handful of gold':'mark 1 Stress')+' on success for +1 damage Proficiency.':mode.success_condition?(secondary?' Only when the owner explicitly chooses the primary as the optional condition recipient; after that primary is hit, privately elect 1 Hope for temporary '+mode.success_condition+'.':' Only when the owner explicitly chooses to spend 1 Hope on success to apply '+mode.success_condition+'.'):mode.requires_movement?' This mode requires declared movement before the attack.':mode.alternate?' Use the alternate weapon form.':mode.thrown?' The owner throws this weapon.':mode.devastating?' The owner explicitly chooses to mark Stress for Devastating.':mode.ignore_aimed?' The owner explicitly chooses to mark Stress to ignore Aimed.':'')+
       (mode.trait_boost?' Only if the owner explicitly invokes '+(paidWeaponTraitOptions(sheet,weapons.find(w=>w.name===mode.weapon)?.trait).find(v=>v.ref===mode.trait_boost)?.feature??'the listed paid trait bonus')+'; mark 1 Stress before dice for +2 on the Presence Roll.':'')+
       (mode.attack_activations?' Only if the owner explicitly activates both '+mode.attack_activations.map(ref=>weaponAttackActivationOptions(sheet,weapons.find(w=>w.name===mode.weapon)).find(v=>v.ref===ref)?.name??'the listed item').join(' and ')+' for this roll; one use from each.':'')+
       (mode.attack_activation?' Only if the owner explicitly activates '+(weaponAttackActivationOptions(sheet,weapons.find(w=>w.name===mode.weapon)).find(v=>v.ref===mode.attack_activation)?.name??'the listed item')+' for this roll; one use per attack.':'')+
      (weaponAttackTraitOptions(sheet,weapons.find(w=>w.name===mode.weapon)).length?' Attached trait gems permit '+weaponAttackTraitOptions(sheet,weapons.find(w=>w.name===mode.weapon)).join(', ')+' when the owner chooses that trait; otherwise use the printed trait.':'')+
       (secondary?' Only when the owner explicitly chooses the paid attack. Select '+(secondary==='single'?'one':'the declared')+' additional target from the primary target’s additional_targets list.'+(extraTargetWeaponRule(weapons.find(w=>w.name===mode.weapon))?.resource==='hope'?' Spend 1 Hope for the entire group; each hit deals half damage.':mode.includes_primary?' Each chosen target, including the primary, costs 1 Stress.':' Each additional target costs 1 Stress.'):'')});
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
  try{for(const v of clearable(s,a))result.operations.push({...base,action:{kind:clear,parameters:{condition_ref:v.id}},reason:'Only for an explicit owner attempt to recover from '+v.condition+(v.recovery?' by meeting the printed requirement: '+v.recovery:'')+' when the GM adjudicates whether it needs a roll.'});}catch{}
  result.operations=result.operations.filter(v=>v.reason.length<=2000);
  if(result.operations.length>16)throw Error('Native no-roll opportunity window requires curation');
  // Owner ruling: the AI arbitrator decides whether any out-of-the-box attempt needs a roll, so the
  // ordinary Action Roll (SRD 2.0 pp. 47-48: Duality Dice + trait vs Difficulty, called when failure or
  // success with a cost is interesting; p. 49: an Experience costs 1 Hope) is always the catch-all.
  // It has no target and reveals no roster, so it is listed last even when the entitled roster is
  // withheld, and it is appended after the unchanged 16-option cap (up to 17 in all); its notice is
  // published to the declaring channel (in a shared party channel, the only option offered) and its dice are native.
  result.operations.push({...base,action:{kind:ordinaryRollKind,parameters:{}},reason:ordinaryReason});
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
 // SRD pp. 48, 51: Spellcast Actions can include the same declared legal
 // Close travel as weapon attacks. Expose only owner-entitled opaque terms
 // to the feature compiler, not a new model-callable movement operation.
 function featureMovementTargets(s){const a=owner(s);return a?ranges(s,a).map(v=>({target_ref:v.targetRef,band:v.range.band})):[];}
 function compileFeatureMovement(s,m,gm){
  const a=owner(s);
  if(!a||!(exact(m,'declaration,distance,timing,updates')||exact(m,'declaration,distance,hit_bands,timing,updates'))||!actionTravelBands(s).includes(m.distance)||!['before','after'].includes(m.timing)||
    typeof m.declaration!=='string'||!m.declaration.trim()||s.text.indexOf(m.declaration)<0||s.text.indexOf(m.declaration)!==s.text.lastIndexOf(m.declaration))throw Error('Exact declared Close feature movement required');
  const request=rolledMovement(s,a,{...terms(s,a,gm),resolution:'requires_roll'},m.distance,m.updates);
  let hitBands;if(m.hit_bands!==undefined){
   if(m.timing!=='after'||!Array.isArray(m.hit_bands)||m.hit_bands.length!==m.updates.length||m.hit_bands.some(v=>!RANGE_BANDS.includes(v)))throw Error('Exact post-forced hit bands required');
   const known=ranges(s,a);hitBands=request.updates.map(u=>{const v=known.find(x=>x.npcId===u.npcId),i=m.updates.findIndex(x=>x.target_ref===v?.targetRef);if(i<0)throw Error('Exact hit movement contact required');return m.hit_bands[i];});
  }
  return {request,timing:m.timing,declaration:m.declaration,...(hitBands?{hitBands}:{})};
 }
 // SRD pp. 48, 51: a forced relocation is not the affected creature's
 // voluntary move. Reuse the same complete entitled contact compiler.
 function featureForcedTargets(s,target){const a=owner(s);return a?forcedContacts(s,a,{npcId:target}).map(v=>({target_ref:v.target_ref,band:v.range.band})):[];}
 function compileFeatureForcedMovement(s,target,rule,terms){
  const a=owner(s);if(!a)throw Error('Current feature owner required');
  const contacts=forcedContacts(s,a,{npcId:target});
  if(terms===undefined&&contacts.length===1)terms={updates:[{target_ref:'self',band:rule.anchorBand}]};
  if(!(exact(terms,'updates')||exact(terms,'context,updates'))||!Array.isArray(terms.updates)||terms.updates.length!==contacts.length||new Set(terms.updates.map(u=>u.target_ref)).size!==contacts.length||terms.updates.some(u=>!exact(u,'band,target_ref')||!RANGE_BANDS.includes(u.band)))throw Error('Complete forced feature geometry required');
  return {...(terms.context?{context:terms.context}:{}),updates:contacts.map(v=>{const u=terms.updates.find(u=>u.target_ref===v.target_ref);if(!u)throw Error('Current entitled forced feature contact required');return {actorId:v.actorId,band:u.band,expectedRangeHash:hash(v.range)};})};
 }
 return Object.freeze({privateAreaMovement,actionTravelBands,featureMovementTargets,compileFeatureMovement,featureForcedTargets,compileFeatureForcedMovement,supports:k=>k===move||k===clear||k===blazeKind||k===attackKind||k===projectKind||k===equipmentRollKind||k===ordinaryRollKind||k===areaMoveKind,describe:()=>[move,clear,blazeKind,attackKind,projectKind,equipmentRollKind,ordinaryRollKind,areaMoveKind].map(kind=>({kind,version:'1'})),context,propose,inspect,authorizeMaterial,conditionState,prepareRolled,experienceOptions,helpContext:s=>help?.context(s)??null,prepareHelp:(s,d,scope)=>help.prepare(s,d,scope),followupContext:s=>followup?.context(s)??null,prepareFollowup:(s,index,scope)=>followup.prepare(s,index,scope),readPendingPeerAttack:s=>owner(s)&&peerPreAttack?!!peerPreAttack.read(s):false,readRollPlan:s=>owner(s)?actionStore.readNativeOwnerActionRollPlan(s.campaign,s.id):null,readNoRollReceipt:s=>owner(s)?actionStore.readNativePcNoRoll(s.campaign,s.id):null});
}
