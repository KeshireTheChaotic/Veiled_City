// Rule reference (native audit):
// SRD 2.0 pp. 48-49: adversary spotlight, additive Fear costs and cap
// pp. 86-87: GM moves and Fear
// p. 90: adversary attacks. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 5, 7. Reservation, announcement and replay are native safeguards.
import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from './publication-memory.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {RANGE_BANDS} from './rules/encounter-state.js';
import {movementReactionRules} from './rules/movement-reaction-rules.js';
import {rollMoveAttackRef} from './rules/gm-attack-decision.js';
import {standardAttackRange} from './rules/standard-attack-candidate.js';
import {actingOwnerAudience} from './rules/shared-owner-audience.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const independent=a=>a?.kind==='npc'&&a.status==='active'&&a.controllerUserId===null&&a.ownerUserId==null&&a.controlRole==null&&a.delegationRef==null&&a.proxyAuthorized!==true;
const INSTRUCTIONS='You are the independent Daggerheart GM deciding whether to spend Fear to make a GM move outside any player roll, after the delivered narration. Spending Fear lets an adversary take the spotlight. Fear is scarce: choose pass unless the established fiction gives a listed NPC a clear reason to act now. Ordinary listed moves are independent NPC spotlight actions costing 1 Fear; separately listed source-triggered reactions pay their printed cost instead. Native code owns costs, legality and effects. move:<npcId>:<band> moves that NPC one range band, closer to or farther from this PC. reposition:<npcId>:<band> moves the NPC to the listed resulting range and always requires explicit travel terms. Either movement does nothing else. attack:<npcId> makes the standard attack of that NPC (listed with each NPC) against this PC; the player then reviews defenses, and native dice, Armor and damage follow. Never choose a move to settle the player\'s own action, move the PC, or invent damage, conditions or other effects. Return only JSON with one key move and a listed value. For reposition or a move by an NPC with otherRanges, also return distance, the actual band travelled, and bands, an array of {actorId,band} containing exactly one resulting band for each listed actor, including unchanged bands. If there are no other ranges return bands:[]. Use the established positions and direction of travel. If you cannot adjudicate all ranges, choose pass.';

// SRD p. 52: clearing a temporary condition uses one NPC spotlight, no dice.
// SRD pp. 48-49, 86-87: the GM move after a failed roll or a roll with Fear.
const ROLL_MOVE_INSTRUCTIONS=' EXCEPTION: this spotlight is the GM move granted by the player roll just narrated. The listed attacks cost NO Fear, so do not hold back to save Fear. The GM has already decided that an adversary answers this roll: choose the attack that best continues the narration, and pass only if no listed attack is possible in the fiction.';
const CLEAR_MOVE_INSTRUCTIONS=' An after_clear:<npcId>:<conditionRef>:<band> clears the listed temporary condition, then moves within Close travel in the same spotlight. Supply the exact distance and complete resulting bands; no movement before the condition is cleared.';
// SRD pp. 51-52, 94; Veiled City No Appeal. A source-triggered
// reaction pays its printed Stress and does not buy a spotlight.
const REACTION_INSTRUCTIONS=' A condition_reaction:<npcId>:<feature> option is an immediate source-qualified response to the actual condition clearance. It pays the listed printed cost and moves the NPC to the listed destination relative to the recovering target, without buying a new spotlight. Choose only when its motive and route are established. Supply distance and complete bands as for reposition. Pass when the reaction is not appropriate.';
const CLEAR_INSTRUCTIONS=' A clear_condition:<npcId>:<conditionRef> lets that NPC spend its spotlight overcoming that exact temporary condition. Choose only if the fiction supports it. Return only move, without movement terms.';
// SRD 2.0 p. 51: Close travel can also follow the attack in the same spotlight.
const AFTER_INSTRUCTIONS=' An after_attack:<npcId>:<band> makes the listed attack from its current range, then moves that NPC within Close travel once the attack and owner defenses are settled. Provide the same exact distance and complete bands as for approach. Choose only when both steps are supported by established fiction.';
const APPROACH_INSTRUCTIONS=' An approach:<npcId>:<band> lets that NPC reposition closer or farther within Close travel and make its listed standard attack in the same spotlight. Choose it only when the established fiction supports both the move and a clear attack at the resulting range. Return explicit distance and bands as for reposition. That distance cannot exceed Close.';

// SRD 2.0 pp. 48-49, 51: withdrawal is an existing separate movement
// spotlight, not a new action economy or forced automatic escape.
const WITHDRAW_INSTRUCTIONS=' A withdraw:<npcId> option is a separate adversary movement spotlight leaving the conflict. Choose ONLY if the exact supplied exitExcerpt and current fiction establish an unobstructed path, motive, and actual travel within Very Far that puts the adversary Out of Range of every current participant. Never assume an exit, evade a pending player choice, move a PC, or escape just because sight is lost. Return explicit distance and bands, every other range band Out of Range. If unsure choose another move or pass.';
function movementTerms(candidate,selection){
 const input=candidate.input;
 if(!input.rangeUpdates)return Object.keys(selection).join(',')==='move'?input:null;
 if(Object.keys(selection).sort().join(',')!=='bands,distance,move'||!RANGE_BANDS.includes(selection.distance)||!Array.isArray(selection.bands)||selection.bands.length!==input.rangeUpdates.length)return null;
 const bands=new Map();
 for(const update of selection.bands){
  if(!update||Object.keys(update).sort().join(',')!=='actorId,band'||bands.has(update.actorId)||!(input.band==='Out of Range'?update.band==='Out of Range':RANGE_BANDS.includes(update.band)))return null;
  bands.set(update.actorId,update.band);
 }
 if(!input.rangeUpdates.every(update=>bands.has(update.actorId)))return null;
 return {...input,distance:selection.distance,rangeUpdates:input.rangeUpdates.map(update=>({...update,band:bands.get(update.actorId)}))};
}

/** P1-02-D: after a delivered private owner turn in an active encounter, the
 * GM may spend Fear so that an independent NPC takes the spotlight. The model
 * selects only among native-qualified moves; native code commits the cost and
 * effect atomically and publishes a fixed owner-private notice. A claimed
 * inference or an uncertain send is never repeated. */
export function createNativeNpcSpotlight({client,sceneStore,actionStore,sourceAuthority,gmSourceAuthority,turnStore,knowledgeStore,readActor,readHistoricalNpcConditionWindow,readIncomingInteraction,catalog,provider,readGmRoleId,inferenceDeadlineMs=120000,previewAttack,movingAttack,beginAttack}){
 const readers={...sceneStore.readers,readActor};
 const options={...readers,sourceAuthority,gmSourceAuthority,narrativeSourceAuthority:sourceAuthority,narrativeStore:turnStore,knowledgeStore,catalog,readHistoricalNpcConditionWindow,readIncomingInteraction,readNativeOwnerActionIntrinsic:actionStore.readNativeOwnerActionIntrinsic};
 const audiences=createDiscordAudienceReader({client});
 function scope(c,ref,proof,source,observer,clear=null,requireComplete=false,rollMoveRef=null){
  if(!sourceAuthority.revalidate(source)||hash(readDeliveredNarrative(turnStore,c,ref))!==hash(proof)||!turnStore.isLatestTurn(c,ref,source.scene))throw new Error('Delivered spotlight source changed');
  const encounter=actionStore.readEncounter(c,source.scene,options);
  // A campaign whose native Fear pool is not yet initialized has no Fear to spend.
  let fear=null;try{fear=actionStore.fear.readPool(c);}catch{}
  if(!encounter?.actorIds.includes(observer)||!clear&&!(fear?.available>=(rollMoveRef?0:1)))return null;
  // Only NPCs this PC currently perceives may act visibly; the notice names
  // them by the delivered description, never by private identity.
  // Only current observer-scoped known available heads are inspected.
  // Public target discovery remains a best-effort audience-safe projection;
  // staged reaction authority must never mistake a rejected head for absence.
  const visible=(requireComplete?actionStore.describeImmediateReactionTargets(source,options):actionStore.describeTargets(source,options)).targets.map(t=>actionStore.inspectTarget(source,t.target_ref,options)).filter(t=>encounter.actorIds.includes(t.targetActorId)&&independent(readActor(c,t.targetActorId)));
  return visible.length?visible:null;
 }
 function candidates(c,ref,proof,source,observer,gm,clear=null,reactionOnly=false,rollInteractionId=null,rollMoveRef=null){
  // A staged continuation needs a complete qualified opportunity, not a
  // best-effort list that silently discards native authority failures.
  const stagedNpc=clear?.kind==='native_npc_temporary_condition_clear'&&actionStore.readNpcClearMovementPlan(c,clear.request.id);
  const stagedClear=stagedNpc||clear?.kind==='native_pc_condition_clear'&&clear.rollProof&&actionStore.readPcClearMovementPlan(c,clear.rollProof.requestRef);
  const observed=scope(c,ref,proof,source,observer,clear,!!stagedClear,rollMoveRef),visible=observed??[],rows=[];
  if(stagedClear&&!observed)throw Error('Current staged reaction discovery requires reconciliation');
  if(stagedNpc){
   const condition=actionStore.readNativeNpcConditionWindow(c,clear.npcId).conditions.find(v=>v.id===clear.conditionRef);
   if(!visible.some(v=>v.targetActorId===clear.npcId)||condition?.status!=='cleared'||condition.clearRef!==clear.id||condition.condition!==clear.condition)throw Error('Current staged clearance reaction scope required');
  }
  let clearedName=clear?.condition;
  if(stagedClear&&!stagedNpc){
   const condition=actionStore.readNativePcReactionConditionWindow(c,observer).conditions.find(v=>v.id===clear.request.conditionRef);
   if(clear.actorId!==observer||condition?.status!=='cleared'||condition.clearRef!==clear.id)throw Error('Current staged owner clearance reaction scope required');
   clearedName=condition.condition;
  }
  const ordinary=!reactionOnly&&actionStore.fear.readPool(c).available>=(rollMoveRef?0:1);
  for(const t of visible){
   const range=actionStore.inspectEncounterRange(c,source.scene,t.targetActorId,observer,options),i=RANGE_BANDS.indexOf(range.band);
   const others=actionStore.inspectNpcMovementRanges(c,source.scene,t.targetActorId,options).filter(v=>v.actorId!==observer);
   const rangeUpdates=others.map(({actorId,range})=>({actorId,band:range.band,expectedRangeHash:hash(range)}));
   const anchor=clear?.kind==='native_pc_condition_clear'&&clear.actorId===observer?observer:clear?.kind==='native_npc_temporary_condition_clear'&&visible.some(v=>v.targetActorId===clear.npcId)?clear.npcId:null;
   if(anchor&&anchor!==t.targetActorId){
    const npc=actionStore.inspectEncounterNpc(c,source.scene,t.targetActorId,options);
    for(const rule of movementReactionRules(npc.profileRef,npc.profileHash)){
     const all=actionStore.inspectNpcMovementRanges(c,source.scene,t.targetActorId,options),anchorRange=all.find(v=>v.actorId===anchor)?.range;
     if(stagedClear){
      if(!rule.conditions.includes(clearedName)||npc.hp.current<=0)continue;
      if(!anchorRange)throw Error('Current clearance reaction anchor range required');
      const current=RANGE_BANDS.indexOf(anchorRange.band),limit=RANGE_BANDS.indexOf(rule.maximumRange),destination=RANGE_BANDS.indexOf(rule.destination);
      if([current,limit,destination].some(v=>v<0))throw Error('Exact clearance reaction range required');
      if(current>limit||current===destination)continue;
      // Only source-qualified, positively known unavailable costs are
      // exclusions. Other preview failures remain unresolved.
      if(!Array.isArray(rule.costs)||rule.costs.some(v=>!['npc_stress','fear'].includes(v.resource)||!Number.isSafeInteger(v.amount)||v.amount<0))throw Error('Exact clearance reaction cost required');
      const stress=rule.costs.filter(v=>v.resource==='npc_stress').reduce((sum,v)=>sum+v.amount,0),fear=rule.costs.filter(v=>v.resource==='fear').reduce((sum,v)=>sum+v.amount,0),available=actionStore.fear.readPool(c).available;
      if(!Number.isSafeInteger(available)||available<0)throw Error('Exact current Fear balance required');
      if(stress>npc.stress.max-npc.stress.current||fear>available)continue;
     }else if(!anchorRange)continue;
     const updates=all.filter(v=>v.actorId!==anchor).map(({actorId,range})=>({actorId,band:range.band,expectedRangeHash:hash(range)}));
     const input={campaignId:c,id:'npc-condition-reaction:'+hash([clear.id,t.targetActorId,rule.feature]),sceneId:source.scene,npcId:t.targetActorId,actorId:anchor,band:rule.destination,expectedRangeHash:hash(anchorRange),gmSourceRef:gm.id,gmSourceRevision:gm.revision,distance:'Very Close',rangeUpdates:updates,reaction:{feature:rule.feature,clearRef:clear.id,clearHash:hash(clear),triggerSourceRef:ref,triggerSourceRevision:proof.revision,...(rollInteractionId?{rollInteractionId}:{})}};
     if(actionStore.readNpcSpotlightMovement(c,input.id))continue;
     try{actionStore.previewNpcSpotlightMovement(input,{...options,check:()=>{}});rows.push({move:'condition_reaction:'+t.targetActorId+':'+rule.feature,input,reactionRule:rule,label:t.label,from:anchorRange.band,closer:RANGE_BANDS.indexOf(rule.destination)<i});}catch(error){if(stagedClear)throw error;}
    }
   }
   if(!ordinary)continue;
   for(const condition of actionStore.readNativeNpcConditionWindow(c,t.targetActorId).conditions.filter(v=>v.status==='active'&&v.duration?.until==='temporary')){
    const input={campaignId:c,id:'npc-clear:'+hash([c,ref,proof.revision,condition.id]),sceneId:source.scene,npcId:t.targetActorId,conditionRef:condition.id,expectedConditionHash:hash(condition),gmSourceRef:gm.id,gmSourceRevision:gm.revision};
    try{actionStore.previewNpcTemporaryConditionClear(input,{...options,check:()=>{}});rows.push({move:'clear_condition:'+t.targetActorId+':'+condition.id,input,label:t.label,condition:condition.condition,from:range.band});}catch{continue;}
    if(actionStore.stageNpcClearMovement)for(const j of [i-1,i+1].filter(j=>j>=0&&j<RANGE_BANDS.length))try{
     const band=RANGE_BANDS[j],movement={campaignId:c,id:input.id,sceneId:source.scene,npcId:t.targetActorId,actorId:observer,band,expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision,distance:'Close',rangeUpdates};
     actionStore.stageNpcClearMovement(input,movement,{...options,check:()=>{}},true);
     rows.push({move:'after_clear:'+t.targetActorId+':'+condition.id+':'+band,input:{...movement,clearance:input},label:t.label,condition:condition.condition,from:range.band});
    }catch{}
   }
   for(const band of RANGE_BANDS.filter(band=>band!==range.band)){
    const resultIndex=RANGE_BANDS.indexOf(band),wide=Math.abs(resultIndex-i)>1;
    const input={campaignId:c,id:'npc-spotlight:'+hash([c,ref,proof.revision,t.targetActorId,band]),sceneId:source.scene,npcId:t.targetActorId,actorId:observer,band,expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision,...(wide||rangeUpdates.length?{distance:'Very Close',rangeUpdates}:{})};
    try{actionStore.previewNpcSpotlightMovement(input,{...options,check:()=>{}});}catch{continue;}
    rows.push({move:(wide?'reposition:':'move:')+t.targetActorId+':'+band,input,label:t.label,from:range.band,closer:resultIndex<i});
   }
   // Nominate only exact current delivered ordinary observations. The
   // independent GM decides whether the quotation really establishes an exit.
   const exits=knowledgeStore.worldCandidates(c,ref,proof.revision).filter(v=>v.kind==='observation'&&(v.subjectRef===null||v.subjectRef===t.targetActorId||v.subjectRef===t.targetRef)&&typeof v.claim==='string'&&v.claim.trim()&&v.claim.length<=1000&&proof.text.indexOf(v.claim)>=0&&proof.text.indexOf(v.claim)===proof.text.lastIndexOf(v.claim));
   for(const exit of exits.slice(0,1)){
    const start=proof.text.indexOf(exit.claim),input={campaignId:c,id:'npc-spotlight:'+hash([c,ref,proof.revision,t.targetActorId,'withdraw']),sceneId:source.scene,npcId:t.targetActorId,actorId:observer,band:'Out of Range',distance:'Very Close',expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision,rangeUpdates:rangeUpdates.map(v=>({...v,band:'Out of Range'})),exitEvidence:{sourceRef:ref,sourceRevision:proof.revision,start,end:start+exit.claim.length}};
    try{actionStore.previewNpcSpotlightMovement(input,{...options,check:()=>{}});rows.push({move:'withdraw:'+t.targetActorId,input,label:t.label,from:range.band,exitExcerpt:exit.claim});}catch{}
   }
  }
  // Use the same compiler as execution before offering the move.
  if(ordinary&&!actionStore.readOwnerSpotlightBusy(c,observer))for(const t of visible)try{
   const npcId=t.targetActorId,requestRef=rollMoveRef?rollMoveAttackRef(c,rollMoveRef):'npc-spotlight-attack:'+hash([c,ref,proof.revision,npcId]);
   const attack={campaignId:c,requestRef,npcId,actorId:observer,...attackSource(c,source,rollMoveRef)};
   const npc=actionStore.inspectEncounterNpc(c,source.scene,npcId,options),standard=catalog.findAdversary(npc.profileRef).template.standard;
   const range=actionStore.inspectEncounterRange(c,source.scene,npcId,observer,options);
   const start=RANGE_BANDS.indexOf(range.band),limit=RANGE_BANDS.indexOf(standardAttackRange(standard));
   if(start<=limit){
    const terms=previewAttack(gm,attack);
    rows.push({move:'attack:'+npcId,attack:standard,input:{requestRef,npcId,candidateHash:hash(terms)},label:t.label,from:range.band});
   }
   if(limit>=0&&movingAttack){
    const rangeUpdates=actionStore.inspectNpcMovementRanges(c,source.scene,npcId,options)
     .filter(v=>v.actorId!==observer).map(({actorId,range})=>({actorId,band:range.band,expectedRangeHash:hash(range)}));
    const destinations=start>limit?[limit]:[start-1,start+1].filter(i=>i>=0&&i<=limit);
    for(const i of destinations)try{
     const band=RANGE_BANDS[i];
     const input={campaignId:c,id:requestRef,sceneId:source.scene,npcId,actorId:observer,band,expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision,distance:'Close',rangeUpdates};
     const terms=movingAttack(gm,attack,input,{check:()=>authoritiesCurrent(source)});
     rows.push({move:'approach:'+npcId+':'+band,attack:standard,approach:attack,input:{...input,candidateHash:hash(terms)},label:t.label,from:range.band});
    }catch{}
    if(start<=limit)for(const i of [start-1,start+1].filter(i=>i>=0&&i<RANGE_BANDS.length))try{
     const band=RANGE_BANDS[i],input={campaignId:c,id:requestRef,sceneId:source.scene,npcId,actorId:observer,band,expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision,distance:'Close',rangeUpdates};
     const terms=movingAttack(gm,attack,input,{check:()=>authoritiesCurrent(source),timing:'after'});
     rows.push({move:'after_attack:'+npcId+':'+band,attack:standard,approach:attack,timing:'after',input:{...input,candidateHash:hash(terms)},label:t.label,from:range.band});
    }catch{}
   }
  }catch{}
  // Plain movement always costs Fear; the free move is an attack, with or without its own approach.
  return rollMoveRef?rows.filter(v=>v.attack):rows;
 }
 async function consider(c,ref,{signal,refreshSource,reactionSourceRef=ref,reactionOnly=false,npcClear=null,rollInteractionId=null,rollMoveRef=null}={}){
  signal?.throwIfAborted();
  let proof,source;
  try{proof=readDeliveredNarrative(turnStore,c,ref);source=sourceAuthority.inspectReference(ref,proof.revision);}catch{return {status:'source_not_current'};}
  // Owner ruling 2026-12-18 (pop-up combat): an NPC turn may follow shared party narration. The acting
  // owner's PC is the observer; only NPCs that PC currently sees are candidates.
  if(source.campaign!==c||!actingOwnerAudience(source.recipients,source.principal))return {status:'not_reader'};
  // An edited or revoked source is already reported by the turn; no GM move follows it.
  try{if(!sourceAuthority.revalidate(source)||!turnStore.isLatestTurn(c,ref,source.scene))return {status:'source_not_current'};}catch{return {status:'source_not_current'};}
  const control=sourceAuthority.inspectControl(source);
  if(control.role!=='owner'||control.kind!=='pc')return {status:'not_owner'};
  const observer=control.actorId,attempt='npc-spotlight:'+hash([c,ref,proof.revision,...(npcClear?[npcClear.id]:rollInteractionId?[rollInteractionId]:[])]);
  const clear=npcClear??actionStore.readNativePcNoRoll(c,reactionSourceRef);
  const eligibleClear=['native_pc_condition_clear','native_npc_temporary_condition_clear'].includes(clear?.kind)?clear:null;
  if(reactionOnly&&!eligibleClear)return {status:'no_reaction'};
  const pendingClear=npcClear&&actionStore.readNpcClearMovementPlan(c,npcClear.request.id)||eligibleClear?.kind==='native_pc_condition_clear'&&eligibleClear.rollProof&&actionStore.readPcClearMovementPlan(c,eligibleClear.rollProof.requestRef);
  const prior=knowledgeStore.proposal(c,attempt);
  if(prior){
   if(pendingClear&&knowledgeStore.proposal(c,attempt+':decision')?.move==='pass')try{verifyStagedPass(c,ref,rollInteractionId,npcClear);}catch{return {status:'reaction_unresolved'};}
   return resume(c,attempt,{signal,refreshSource});
  }
  let gm,initial;
  try{
   const visible=scope(c,ref,proof,source,observer,eligibleClear,!!pendingClear,rollMoveRef);
   if(!visible)return {status:pendingClear?'reaction_unresolved':'no_spotlight_move'};
   gm=gmSourceAuthority.authenticate(gmSourceAuthority.issueFrame({campaignId:c,sceneId:source.scene,actorIds:visible.map(t=>t.targetActorId).sort()}));
   initial=candidates(c,ref,proof,source,observer,gm,eligibleClear,reactionOnly,rollInteractionId,rollMoveRef);
  }catch(error){signal?.throwIfAborted();if(pendingClear)return {status:'reaction_unresolved'};throw error;}
  if(!initial.length){
   if(!pendingClear)return {status:'no_spotlight_move'};
   const check=()=>{signal?.throwIfAborted();authoritiesCurrent(source);if(candidates(c,ref,proof,source,observer,gm,eligibleClear,reactionOnly,rollInteractionId,rollMoveRef).length)throw Error('Immediate reaction eligibility changed');};
   if(!knowledgeStore.propose({id:attempt,campaignId:c,kind:'native_npc_spotlight_opportunity',sourceRef:ref,sourceRevision:proof.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,evidenceHash:hash([]),executionAuthority:false},{check,claim:true}).created)return resume(c,attempt,{signal,refreshSource});
   knowledgeStore.propose({id:attempt+':decision',campaignId:c,kind:'native_npc_spotlight_selection',sourceRef:ref,move:'pass',executionAuthority:false},{check});
   return {status:'passed'};
  }
  const fear=actionStore.fear.readPool(c),evidence=hash(initial.map(v=>v.input)),current=()=>{signal?.throwIfAborted();if(hash(candidates(c,ref,proof,source,observer,gm,eligibleClear,reactionOnly,rollInteractionId,rollMoveRef).map(v=>v.input))!==evidence)throw new Error('Spotlight evidence changed');};
  if(!knowledgeStore.propose({id:attempt,campaignId:c,kind:'native_npc_spotlight_opportunity',sourceRef:ref,sourceRevision:proof.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,evidenceHash:evidence,...(rollMoveRef?{rollMoveRef}:{}),executionAuthority:false},{check:current,claim:true}).created)return {status:'already_considered'};
  const moves=['pass',...initial.map(v=>v.move)],deadline=AbortSignal.timeout(inferenceDeadlineMs),combined=signal?AbortSignal.any([signal,deadline]):deadline;
  let selection=pendingClear?null:{move:'pass'};
  try{
   const npcs=[...new Set(initial.map(v=>v.input.npcId))].map(npcId=>{
    const candidate=initial.find(v=>v.input.npcId===npcId&&v.input.rangeUpdates)??initial.find(v=>v.input.npcId===npcId),attack=initial.find(v=>v.input.npcId===npcId&&v.attack);
    return {npcId,description:candidate.label,range:candidate.from,name:readActor(c,npcId)?.name??null,standardAttack:attack?.attack??null,temporaryConditions:initial.filter(v=>v.input.npcId===npcId&&v.condition).map(v=>({name:v.condition,move:v.move})),...(initial.some(v=>v.input.npcId===npcId&&v.reactionRule)?{movementReactions:initial.filter(v=>v.input.npcId===npcId&&v.reactionRule).map(v=>({move:v.move,feature:v.reactionRule.feature,costs:v.reactionRule.costs,destination:v.reactionRule.destination,trigger:v.reactionRule.trigger,targetActorId:v.input.actorId}))}:{}),...(candidate.input.rangeUpdates?.length?{otherRanges:candidate.input.rangeUpdates.map(({actorId,band})=>({actorId,band}))}:{}),...(initial.find(v=>v.input.npcId===npcId&&v.exitExcerpt)?{exitExcerpt:initial.find(v=>v.input.npcId===npcId&&v.exitExcerpt).exitExcerpt}: {})};
   });
   const result=await provider.generate({instructions:INSTRUCTIONS+(rollMoveRef?ROLL_MOVE_INSTRUCTIONS:'')+(initial.some(v=>v.input.reaction)?REACTION_INSTRUCTIONS:'')+(initial.some(v=>v.approach)?APPROACH_INSTRUCTIONS:'')+(initial.some(v=>v.timing==='after')?AFTER_INSTRUCTIONS:'')+(initial.some(v=>v.condition)?CLEAR_INSTRUCTIONS:'')+(initial.some(v=>v.input.clearance)?CLEAR_MOVE_INSTRUCTIONS:'')+(initial.some(v=>v.exitExcerpt)?WITHDRAW_INSTRUCTIONS:''),context:{visibility:'gm_private',purpose:'npc_spotlight',deliveredNarration:proof.text,playerDeclaration:source.text,fear:{available:fear.available},npcs,options:moves},signal:combined});
   combined.throwIfAborted();const value=JSON.parse(result.text);
   if(!result.toolCalls?.length&&moves.includes(value?.move))selection=value;
  }catch{signal?.throwIfAborted();}
  if(typeof refreshSource!=='function')throw new Error('Native spotlight transport refresh required');
  await refreshSource({signal});
  if(!selection)return {status:'reaction_unresolved'};
  if(pendingClear)try{current();}catch{return {status:'reaction_unresolved'};}
  const chosen=candidates(c,ref,proof,source,observer,gm,eligibleClear,reactionOnly,rollInteractionId,rollMoveRef).find(v=>v.move===selection.move&&hash(v.input)===hash(initial.find(x=>x.move===selection.move)?.input));
  let input=chosen?movementTerms(chosen,selection):null;
  if(input&&chosen.approach)try{
   const {candidateHash:_,...movement}=input;
   const terms=movingAttack(gm,chosen.approach,movement,{check:()=>authoritiesCurrent(source),timing:chosen.timing??'before'});
   input={...movement,candidateHash:hash(terms)};
  }catch{input=null;}
  if(input&&!chosen.attack)try{
   const o={...options,check:()=>authoritiesCurrent(source)};
   if(input.clearance){const {clearance,...movement}=input;actionStore.stageNpcClearMovement(clearance,movement,o,true);}
   else (chosen.condition?actionStore.previewNpcTemporaryConditionClear:actionStore.previewNpcSpotlightMovement)(input,o);
  }catch{input=null;}
  if(pendingClear&&!input&&(selection.move!=='pass'||Object.keys(selection).length!==1))return {status:'reaction_unresolved'};
  knowledgeStore.propose({id:attempt+':decision',campaignId:c,kind:'native_npc_spotlight_selection',sourceRef:ref,move:input?chosen.move:'pass',...(input?{input,label:chosen.label,closer:chosen.closer}:{}),executionAuthority:false},{check:pendingClear?current:()=>{signal?.throwIfAborted();authoritiesCurrent(source);}});
  return resume(c,attempt,{signal,refreshSource});
 }
 // Reuse the recorded opportunity, never select a new reaction on retry.
 // Recheck the exact available-contact scope and candidate evidence before
 // allowing a saved pass to authorize dependent movement.
 function verifyStagedPass(c,ref,rollInteractionId,npcClear=null){
  const proof=readDeliveredNarrative(turnStore,c,ref),source=sourceAuthority.inspectReference(ref,proof.revision),observer=sourceAuthority.inspectControl(source).actorId;
  const attempt='npc-spotlight:'+hash([c,ref,proof.revision,...(npcClear?[npcClear.id]:rollInteractionId?[rollInteractionId]:[])]),op=knowledgeStore.proposal(c,attempt),choice=knowledgeStore.proposal(c,attempt+':decision');
  const clear=npcClear??actionStore.readNativePcNoRoll(c,ref),stage=npcClear?actionStore.readNpcClearMovementPlan(c,npcClear.request.id):clear?.rollProof&&actionStore.readPcClearMovementPlan(c,clear.rollProof.requestRef);
  if(!stage||op?.sourceRef!==ref||op.sourceRevision!==proof.revision||choice?.move!=='pass'||choice.sourceRef!==ref)throw Error('Exact recorded immediate reaction pass required');
  const gm=gmSourceAuthority.inspectReference(op.gmSourceRef,op.gmSourceRevision);
  if(hash(candidates(c,ref,proof,source,observer,gm,clear,true,rollInteractionId).map(v=>v.input))!==op.evidenceHash)throw Error('Immediate reaction eligibility requires reconciliation');
 }
 function authoritiesCurrent(source){if(!sourceAuthority.revalidate(source))throw new Error('Spotlight source revoked');}
 // The shared channel that heard the narration also hears what its NPC does next; otherwise the owner's private channel.
 // A roll is a button click, not a Discord message: its enemy answer is bound to the player's own declaration.
 function attackSource(c,source,rollMoveRef){
  if(!rollMoveRef)return {sourceRef:source.id,sourceRevision:source.revision};
  const r=actionStore.rolls.readRequest(c,rollMoveRef);
  return {sourceRef:r.sourceRef,sourceRevision:r.sourceRevision,rollMoveRef,narrationRef:source.id,narrationRevision:source.revision};
 }
 function noticeChannel(c,source){
  const {delivery}=readDeliveredNarrative(turnStore,c,source.id),party=delivery.mode==='party'?sceneStore.readers.readChannel(c,delivery.channelId):null;
  if(party?.kind==='party'&&party.permissionsVerified===true&&party.sceneId===source.scene&&hash([...party.recipientIds].sort())===hash([...source.recipients].sort()))return party;
  const own=sceneStore.ownerPrivateChannel(c,source.scene,source.principal);
  if(own?.permissionsVerified!==true||own.recipientIds.length!==1||own.recipientIds[0]!==source.principal)throw new Error('Spotlight notice route required');
  return own;
 }
 // Commit and deliver an already saved selection. The commit is idempotent;
 // a claimed notice without a recorded send response stays uncertain.
 async function resume(c,attempt,{signal,refreshSource}={}){
  const op=knowledgeStore.proposal(c,attempt),saved=knowledgeStore.proposal(c,attempt+':decision');
  if(!saved)return {status:'already_considered'};
  if(saved.move==='pass')return {status:'passed'};
  const source=sourceAuthority.inspectReference(op.sourceRef,op.sourceRevision),check=()=>{signal?.throwIfAborted();authoritiesCurrent(source);};
  const after=saved.move.startsWith('after_attack:'),approach=saved.move.startsWith('approach:')||after;
  if(approach||saved.move.startsWith('attack:')){
   // The existing incoming-attack flow owns Fear, announcement, owner
   // defense and Armor controls, dice, damage and death from here.
   const q=approach?saved.input.id:saved.input.requestRef;
   if(approach||!actionStore.readNpcSpotlightAnchor(c,q)){
    const gm=gmSourceAuthority.inspectReference(op.gmSourceRef,op.gmSourceRevision);
    const input={campaignId:c,requestRef:q,npcId:saved.input.npcId,actorId:sourceAuthority.inspectControl(source).actorId,...attackSource(c,source,op.rollMoveRef)};
    if(approach){
     const {candidateHash,...movement}=saved.input;
     movingAttack(gm,input,movement,{check,expectedCandidateHash:candidateHash,timing:after?'after':'before'});
    }else{
     if(saved.input.candidateHash&&hash(previewAttack(gm,input))!==saved.input.candidateHash)throw new Error('Selected spotlight attack changed before recording');
     actionStore.recordNpcSpotlightAttack(gm,input,{...options,check});
    }
   }
   const started=await beginAttack(c,q,{signal,expectedCandidateHash:actionStore.fear.read(c,q)?null:saved.input.candidateHash??null});
   return {status:'attack_started',move:saved.move,requestRef:q,presented:started?.status??null};
  }
  const owner=source.principal,channel=noticeChannel(c,source),shared=channel.kind==='party',whom=shared?readActor(c,sourceAuthority.inspectControl(source).actorId)?.name??'the acting character':'you';
  const clearMoving=saved.move.startsWith('after_clear:'),clearing=saved.move.startsWith('clear_condition:')||clearMoving;
  let combined=null;
  if(clearMoving){
   const {clearance,...movement}=saved.input,existing=actionStore.readNpcClearMovementPlan(c,clearance.id);
   const condition=actionStore.readNativeNpcConditionWindow(c,clearance.npcId).conditions.find(v=>v.id===clearance.conditionRef);
   const visible=existing?null:scope(c,source.id,readDeliveredNarrative(turnStore,c,source.id),source,sourceAuthority.inspectControl(source).actorId,clearance,true);
   if(!existing&&(!condition||!visible?.some(t=>t.targetActorId===clearance.npcId)))throw Error('Current combined clearance scope required');
   const defer=!!existing||Boolean(visible?.some(t=>{
    if(t.targetActorId===clearance.npcId)return false;
    const npc=actionStore.inspectEncounterNpc(c,source.scene,t.targetActorId,options);
    return movementReactionRules(npc.profileRef,npc.profileHash).some(rule=>rule.conditions.includes(condition?.condition));
   }));
   combined=actionStore.stageNpcClearMovement(clearance,movement,{...options,check},false,defer);
  }
  const row=combined?.clearance??(clearing?(actionStore.readNpcTemporaryConditionClear(c,saved.input.id)??actionStore.commitNpcTemporaryConditionClear(saved.input,{...options,check})):(actionStore.readNpcSpotlightMovement(c,saved.input.id)??actionStore.commitNpcSpotlightMovement(saved.input,{...options,check})));
  const reactionTargetNpc=row.reactionProof?.targetKind==='npc';
  const content=row.reactionProof?'"'+saved.label+'" reacts to '+(reactionTargetNpc?'the other figure\u2019s recovery':shared?'the recovery of '+whom:'your recovery')+', marking '+row.cost.npcStress+' Stress and moving '+(reactionTargetNpc?'toward that figure.':'to '+saved.input.band+' range.'): row.withdrawal?'The GM spends 1 Fear. "'+saved.label+'" withdraws beyond the bounds of the conflict.':clearing?'The GM spends 1 Fear. "'+saved.label+'" overcomes the temporary '+row.condition+' condition.'+(combined?.movement&&!combined.plan?' It moves to '+saved.input.band+' range.':''):'The GM spends 1 Fear. "'+saved.label+'" moves '+(saved.closer?'closer to ':'away from ')+whom+', now at '+saved.input.band+' range.';
  const key=attempt+':notice',route={guildId:c,sceneId:source.scene,channelId:channel.id,ownerUserId:owner,gmRoleId:readGmRoleId(c),mode:shared?'party':'private',...(shared?{participantIds:channel.recipientIds}:{})};
  const followClear=async()=>{
   if(!clearing||!refreshSource||combined&&!combined.plan)return;
   if(!combined?.plan){await consider(c,source.id,{signal,refreshSource,reactionOnly:true,npcClear:row});return;}
   if(!combined.terminal){
    const reaction=await consider(c,source.id,{signal,refreshSource,reactionOnly:true,npcClear:row});
    if(!['passed','delivered'].includes(reaction.status))return;
   }
   const terminal=actionStore.settleNpcClearMovement(c,row.request.id,source,{...options,check,verifyClearancePass:()=>verifyStagedPass(c,source.id,null,row)});
   if(!terminal.effectsCommitted)return;
   // Publish only the actual committed continuation, using the same private
   // claim and acknowledgement path as an ordinary spotlight notice.
   await deliverNotice(c,attempt+':movement-notice',terminal.movementRef,terminal.movementHash,'"'+saved.label+'" moves to '+terminal.band+' range.',route,check,signal);
  };
  const extra=combined?.plan?{planRef:combined.plan.id,planHash:hash(combined.plan)}:combined?{movementRef:combined.movement.id,movementHash:hash(combined.movement)}:{};
  const delivery=await deliverNotice(c,key,row.id,hash(row),content,route,check,signal,extra);
  if(delivery.status==='delivered')await followClear();
  return {...delivery,move:saved.move,receiptRef:row.id};
 }
 async function deliverNotice(c,key,receiptRef,receiptHash,content,route,check,signal,extra={}){
  const claim=knowledgeStore.proposal(c,key),response=knowledgeStore.proposal(c,key+':response');
  if(response){
   if(!claim||claim.receiptRef!==receiptRef||claim.receiptHash!==receiptHash||response.audienceFingerprint!==claim.audienceFingerprint||!Object.entries(extra).every(([k,v])=>claim[k]===v))throw Error('Spotlight notice ancestry changed');
   return {status:'delivered',messageId:response.messageId};
  }
  if(claim)return {status:'notice_uncertain'};
  const audience=await audiences.read(route,{signal});check();
  if(!knowledgeStore.propose({id:key,campaignId:c,kind:'native_npc_spotlight_notice',receiptRef,receiptHash,...extra,channelId:route.channelId,content,audienceFingerprint:audience.fingerprint,publicationAuthority:false},{check,claim:true}).created)return {status:'notice_uncertain'};
  const guild=await client.guilds.fetch({guild:c,force:true}),target=await guild.channels.fetch(route.channelId,{force:true});
  if(target?.id!==route.channelId||typeof target.send!=='function')throw new Error('Owner-private spotlight channel unavailable');
  const sent=await target.send({content,allowedMentions:{parse:[]},nonce:hash(key).slice(0,24),enforceNonce:true});
  if(typeof sent?.id!=='string'||!sent.id)throw new Error('Spotlight notice send acknowledgement missing');
  knowledgeStore.propose({id:key+':response',campaignId:c,kind:'native_npc_spotlight_notice_response',messageId:sent.id,audienceFingerprint:audience.fingerprint},{check:()=>{}});
  return {status:'delivered',messageId:sent.id};
 }
 // SRD pp. 51-52,94: resume only the exact already-paid clearance with
 // a saved pass and acknowledged private notice. A duplicate owner message
 // is not a new spotlight or permission to reconsider a stale reaction.
 async function resumeSavedClearance(c,ref,{signal,refreshSource}={}){
  signal?.throwIfAborted();
  const proof=readDeliveredNarrative(turnStore,c,ref),attempt='npc-spotlight:'+hash([c,ref,proof.revision]);
  const op=knowledgeStore.proposal(c,attempt),saved=knowledgeStore.proposal(c,attempt+':decision');
  if(!saved?.move?.startsWith('after_clear:'))return {status:'no_saved_clearance'};
  const q=saved.input?.clearance?.id,stage=q&&actionStore.readNpcClearMovementPlan(c,q),clear=stage&&actionStore.readNpcTemporaryConditionClear(c,q);
  if(!stage||!clear||actionStore.readNpcSpotlightMovement(c,q))return {status:'no_pending_clearance'};
  const reactionAttempt='npc-spotlight:'+hash([c,ref,proof.revision,clear.id]),pass=knowledgeStore.proposal(c,reactionAttempt+':decision');
  const notice=knowledgeStore.proposal(c,attempt+':notice'),delivery=knowledgeStore.proposal(c,attempt+':notice:response');
  if(pass?.move!=='pass'||!delivery?.messageId||!notice||notice.receiptRef!==clear.id||notice.receiptHash!==hash(clear)||notice.planRef!==stage.id||notice.planHash!==hash(stage)||delivery.audienceFingerprint!==notice.audienceFingerprint||op?.sourceRef!==ref||op.sourceRevision!==proof.revision||typeof refreshSource!=='function')return {status:'reaction_unresolved'};
  await refreshSource({signal});
  const source=sourceAuthority.inspectReference(ref,proof.revision),control=sourceAuthority.inspectControl(source);
  if(source.campaign!==c||!actingOwnerAudience(source.recipients,source.principal)||control.kind!=='pc'||control.role!=='owner'||!turnStore.isLatestTurn(c,ref,source.scene))return {status:'source_not_current'};
  let channel=null;try{channel=noticeChannel(c,source);}catch{}
  if(channel?.id!==notice.channelId)return {status:'reaction_unresolved'};
  const route={guildId:c,sceneId:source.scene,channelId:channel.id,ownerUserId:source.principal,gmRoleId:readGmRoleId(c),...(channel.kind==='party'?{mode:'party',participantIds:channel.recipientIds}:{mode:'private'})};
  const audience=await audiences.read(route,{signal});
  if(audience.fingerprint!==notice.audienceFingerprint)return {status:'reaction_unresolved'};
  try{verifyStagedPass(c,ref,null,clear);}catch{return {status:'reaction_unresolved'};}
  return resume(c,attempt,{signal,refreshSource});
 }
 return Object.freeze({consider,resumeSavedClearance,verifyClearancePass:(c,ref,interactionId)=>verifyStagedPass(c,ref,interactionId)});
}
