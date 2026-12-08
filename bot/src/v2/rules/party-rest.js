// Rule reference (native audit):
// SRD 2.0 p. 52: rests, recovery, Prepare, interruption and Fear
// p. 53: Avoid Death recovery. Veiled City content/ENGINE/DAGGERHEART_MULTIPLAYER_CORE.md: Downtime and projects.
import {isRestEquipmentSelection} from './rest-equipment-selection.js';
import {isCraftMove,isRestItem,isRestInventoryChoice,countRestMoves,effectiveRestMoves} from './rest-item-recipes.js';
import {createHash} from 'node:crypto';
import {nativeResourcePlan,markedSlotRecoveryPlan} from './native-resource-plan.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {wakeAfterAvoidDeath} from './pc-death-outcomes.js';
import {d} from './dice.js';
import {tierForLevel} from '../../frameworks/daggerheart/encounter-budget.js';
import {createPartyRestOffers} from './party-rest-offers.js';
import {createDowntimeProjects,isProjectMove} from './downtime-projects.js';
import {armorRestRecovery,dynamicArmorProfile,dynamicArmorSlotChange} from './srd-armor-profiles.js';
import {ownedItemEffect} from './owned-item-effects.js';
import {createRestHistory,restReceiptKey} from './rest-history.js';
import {planHpClearRider,recordHpClearRider} from './equipment-recovery-trigger.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===keys;
const recoveryMoves=['hp','stress','armor','prepare'];
export function restChoiceText({campaignId,sceneId,restRef,requested},moves,acceptHelp=false,loadout=undefined){
 if(![campaignId,sceneId,restRef].every(id)||!['short','long'].includes(requested)||typeof acceptHelp!=='boolean'||
  !Array.isArray(moves)||moves.some(v=>
   !recoveryMoves.includes(v)&&!(exact(v,'kind,targetActorId')&&['hp','armor'].includes(v.kind)&&id(v.targetActorId))&&
   !(exact(v,'group,kind')&&v.kind==='prepare'&&id(v.group))&&!isRestInventoryChoice(v)&&!(requested==='long'&&isProjectMove(v))))throw Error('Exact supported rest moves per owner required');
 const terms=[campaignId,sceneId,restRef,requested,moves];
 if(acceptHelp)terms.push(acceptHelp);
 if(loadout!==undefined){
  if(!Array.isArray(loadout)||loadout.length>5||loadout.some(v=>!id(v))||new Set(loadout).size!==loadout.length)throw Error('Up to five unique owned domain cards required');
  terms.push({loadout});
 }
 return 'Native owner rest decision: '+hash(terms);
}

/** SRD 2.0 downtime. Native resource settlement for privately confirmed
 * recovery and Prepare. The transport owns the party offer and choices. */
export function createPartyRest({db,tx,readPcLife,readFearPool,ownerBusy,readEncounter,readDeathOutcome,domainLoadout,readRestTimedBonuses,previewRestInventory,settleRestInventory}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const read=(c,key)=>{const row=select.get(c,key);return row?JSON.parse(row.data):null;};
 const resultKey=restReceiptKey;
 const projects=createDowntimeProjects({db,readPcLife,readEncounter});
 // SRD 2.0 p. 52 and Veiled City DAGGERHEART_MULTIPLAYER_CORE.md,
 // Downtime and projects: the party's rest limit survives attendance changes.
 // The campaign is the existing party scope; scene participants only determine
 // who can choose moves and receive the effects of this particular rest.
 const restHistory=createRestHistory(db);
 function window(input,o){
  o.check();
  if(!exact(input,'campaignId,gmSourceRef,gmSourceRevision,requested,sceneId')||
    ![input.campaignId,input.sceneId,input.gmSourceRef,input.gmSourceRevision].every(id)||
    !['short','long'].includes(input.requested))throw Error('Exact native rest window required');
  const {campaignId:c,sceneId:s}=input,scene=o.readScene(c,s),session=scene&&o.readSession(c,scene.sessionId);
  const gm=o.gmSourceAuthority.inspectReference(input.gmSourceRef,input.gmSourceRevision);
  const gmControl=o.gmSourceAuthority.inspectControl(gm);
  if(gm.id!==input.gmSourceRef||gm.revision!==input.gmSourceRevision||gm.campaign!==c||gm.scene!==s||
   !o.gmSourceAuthority.revalidate(gm)||gmControl.role!=='ai_gm'||gmControl.kind!=='world'||
   scene?.status!=='active'||session?.status!=='active'||readEncounter(c,s,o))throw Error('An active quiet scene and independent GM rest frame are required');
  const members=scene.participants.filter(v=>['present','late','guest'].includes(v.presence)).sort((a,b)=>a.actorId.localeCompare(b.actorId));
  if(!members.length||new Set(members.map(v=>v.actorId)).size!==members.length)throw Error('Unique present rest participants required');
  const actors=members.map(member=>{
   const a=member.actorId,actor=o.readActor(c,a),state=readPcLife(c,a);
   // SRD p. 53: an unconscious Avoid Death PC may receive recovery but cannot act.
   const unconscious=state?.life?.status==='active'&&state.life.deathState?.status==='unconscious';
   if(unconscious){
    const request=state.life.deathState.request,attack=typeof request==='string'&&request.startsWith('incoming-death:')?request.slice('incoming-death:'.length):null;
    const receipt=attack&&readDeathOutcome(c,attack);
    if(!receipt||receipt.requestRef!==request||receipt.move!=='avoid_death'||receipt.result!=='unconscious'||receipt.status!=='resolved'||receipt.effectsCommitted!==true||receipt.after.life.actorId!==a||receipt.after.life.ownerUserId!==member.userId||receipt.after.life.controlRevision!==actor?.controlRevision)throw Error('Committed Avoid Death ancestry required for rest recovery');
   }
   if(actor?.kind!=='pc'||actor.status!=='active'||actor.sceneId!==s||actor.controlRole!=='owner'||actor.ownerUserId!==member.userId||
    actor.controllerUserId!==member.userId||(!ordinaryPcLifeReady(state?.life)&&!unconscious)||state.life.controlRevision!==actor.controlRevision||
    state.life.ownerUserId!==member.userId||ownerBusy(c,a)||state.defenses.hp.current>=state.defenses.hp.max&&!unconscious&&state.life.deathState?.status!=='recovered')
    throw Error('Current owned PC ready to rest required');
   // SRD pp. 52, 53, 79, 80: extra moves stack from the exact carried item
   // and unexpired consumed doses; bind them to the roster before confirmation.
   const snapshot=o.readActorSnapshot(c,a);
   if(snapshot?.actorId!==a||snapshot.ownerUserId!==member.userId||snapshot.controlRevision!==actor.controlRevision)throw Error('Exact owner rest entitlement required');
   const item=unconscious?null:ownedItemEffect(snapshot.data,'downtime_moves');
   const doses=unconscious?[]:readRestTimedBonuses(c,a,member.userId).filter(b=>b.attribute==='downtime_moves');
   const extra=(item?.amount??0)+doses.reduce((sum,v)=>sum+v.amount,0);
   if(!Number.isSafeInteger(extra+2))throw Error('Exact supported downtime move entitlement required');
   return {actorId:a,ownerUserId:member.userId,controlRevision:actor.controlRevision,canMove:!unconscious,state,...(extra?{moveEntitlement:{limit:2+extra,item,doses}}:{})};
  });
  const history=restHistory.recent(c),lastLong=history.findIndex(rest=>rest.result==='long');
  const consecutive=lastLong<0?history.length:lastLong;
  if(input.requested==='short'&&consecutive>=3)throw Error('The party must choose a long rest after three short rests');
  return {actors,history,fear:readFearPool(c)};
 }
 // SRD p. 52: each PC chooses their own downtime moves. Reuse this
 // validation for the conversational offer and the final settlement.
 function inspectChoice(input,choice,{actorId:a,ownerUserId,canMove,moveEntitlement},o){
  const {campaignId:c,sceneId:s}=input;
   const keys=['actorId','moves','sourceRef','sourceRevision',...(Object.hasOwn(choice??{},'acceptHelp')?['acceptHelp']:[]),...(Object.hasOwn(choice??{},'loadout')?['loadout']:[])].sort().join(',');
   if(!exact(choice,keys)||Object.hasOwn(choice,'acceptHelp')&&choice.acceptHelp!==true||
    ![choice.sourceRef,choice.sourceRevision].every(id))throw Error('Exact private rest choice source required');
   // SRD pp. 52, 79, 80: the source-derived limit, never the component text, grants moves.
   if(!Array.isArray(choice.moves)||countRestMoves(choice.moves)>(moveEntitlement?.limit??2))throw Error('Rest moves exceed current owner entitlement');
   if(canMove===false&&(choice.moves?.length||choice.loadout!==undefined))throw Error('Unconscious PCs cannot take downtime moves');
   const source=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision);
   const control=o.sourceAuthority.inspectControl(source),event=o.sourceAuthority.eventForReference(source.id);
   if(source.id!==choice.sourceRef||source.revision!==choice.sourceRevision||source.campaign!==c||source.scene!==s||source.principal!==ownerUserId||source.recipients?.length!==1||source.recipients[0]!==ownerUserId||
    control.role!=='owner'||control.kind!=='pc'||control.actorId!==a||o.readMessage(c,event.messageId)?.origin!=='discord_component'||
    source.text!==restChoiceText(input,choice.moves,choice.acceptHelp,choice.loadout)||!o.sourceAuthority.revalidate(source))throw Error('Exact current private rest confirmation required');
   const loadout=choice.loadout===undefined?null:domainLoadout.preview(c,a,ownerUserId,choice.loadout,o);
   const projectPlans=projects.preview(c,a,ownerUserId,choice.moves);
   const inventoryPlan=choice.moves.some(isRestInventoryChoice)?previewRestInventory(c,a,ownerUserId,input.restRef,choice.moves,input.requested,o):null;
   return {loadout,projectPlans,inventoryPlan};
 }
 function capture(input,o){
  if(!(exact(input,'campaignId,choices,gmSourceRef,gmSourceRevision,interrupted,requested,restRef,sceneId')||exact(input,'campaignId,choices,gmSourceRef,gmSourceRevision,interrupted,interruptionRef,requested,restRef,sceneId'))||
   !id(input.restRef)||typeof input.interrupted!=='boolean'||!Array.isArray(input.choices))throw Error('Exact native rest terms required');
  const {choices,interrupted,restRef,interruptionRef,...terms}=input,{campaignId:c,sceneId:s}=input,eligible=window(terms,o);
  // SRD p. 52: a recorded later interruption is part of the exact settlement.
  const savedInterruption=read(c,'party-rest-interruption:'+hash(restRef));
  if(savedInterruption||interruptionRef!==undefined){
   const event=savedInterruption,offer=read(c,'party-rest-offer:'+hash(restRef));
   if(!interrupted||interruptionRef!=='party-rest-interruption:'+hash(restRef)||event?.kind!=='native_party_rest_interruption'||event.id!==interruptionRef||event.campaignId!==c||event.sceneId!==s||event.restRef!==restRef||event.offerHash!==hash(offer)||offer?.restRef!==restRef||hash(offer.terms)!==hash(terms))throw Error('Exact recorded GM rest interruption required');
  }
  const result=interrupted?(input.requested==='long'?'short':'none'):input.requested;
  if(eligible.actors.length!==choices.length)throw Error('Every present PC must confirm their own rest choices');
  const actors=eligible.actors.map(({actorId:a,ownerUserId,canMove,state,moveEntitlement})=>{
   const choice=choices.find(v=>v?.actorId===a);
   const {loadout,projectPlans,inventoryPlan}=inspectChoice(input,choice,{actorId:a,ownerUserId,canMove,moveEntitlement},o);
   const snapshot=result==='none'?null:o.readActorSnapshot(c,a);
   if(result!=='none'&&(snapshot?.actorId!==a||snapshot.ownerUserId!==ownerUserId||
    snapshot.controlRevision!==state.life.controlRevision))throw Error('Current owned rest equipment required');
   const armorRecovery=snapshot&&armorRestRecovery(snapshot.data,state.defenses.armorSlots);
   // SRD p. 75: automatic downtime Stress recovery uses the same rest pool.
   const itemRecovery=snapshot&&ownedItemEffect(snapshot.data,'completed_rest');
   // SRD pp. 72-73,80: the effective rest expires rest-timed trait bonuses.
   const expiring=snapshot&&dynamicArmorProfile(snapshot.data.inventory)?readRestTimedBonuses(c,a,ownerUserId).filter(v=>v.attribute!=='downtime_moves').map(v=>({...v,amount:-v.amount})):[];
   const capacity=expiring.length?dynamicArmorSlotChange(snapshot.data,state.defenses.armorSlots,snapshot.data.inventory,expiring):state.defenses.armorSlots;
   // SRD pp. 52,81: the confirmed declaration is unchanged, but only
   // supplements whose required rest completed can settle. The existing
   // rest transaction does not debit uncompleted consumable choices.
   const effectiveMoves=result==='none'?[]:result===input.requested?choice.moves:effectiveRestMoves(choice.moves,snapshot.data.inventory??[],result);
   const crafting=result==='none'?null:result===input.requested?inventoryPlan:effectiveMoves.some(isRestInventoryChoice)?previewRestInventory(c,a,ownerUserId,restRef,effectiveMoves,result,o):null;
   return {actorId:a,choice,state,...(effectiveMoves!==choice.moves?{effectiveMoves}:{}),...(capacity!==state.defenses.armorSlots?{armorCapacity:{before:state.defenses.armorSlots,after:capacity,expiring}}:{}),...(crafting?{crafting}:{}),...(moveEntitlement?{moveEntitlement}:{}),...(loadout?{loadout}:{}),...(projectPlans.length?{projectPlans}:{}),
    ...(armorRecovery?{armorRecovery}:{}),...(itemRecovery?{itemRecovery}:{})};
  });
  const helpers=new Set(actors.filter(a=>a.choice.acceptHelp).map(a=>a.actorId)),groups=new Map();
  for(const {actorId,choice} of actors)for(const move of choice.moves){
   if(move?.targetActorId&&move.targetActorId!==actorId&&!helpers.has(move.targetActorId))throw Error('The recipient must accept assisted rest recovery');
   if(!move?.group)continue;
   const members=groups.get(move.group)??new Set();
   if(members.has(actorId))throw Error('One Prepare move per PC in a joint group required');
   members.add(actorId);groups.set(move.group,members);
  }
  if([...groups.values()].some(group=>group.size<2))throw Error('Each joint Prepare group must have at least two confirmed PCs');
  return {...eligible,result,actors};
 }
 function settle(input,o){
  input=structuredClone(input);
  const c=input?.campaignId,key=resultKey(input?.restRef??null),claimKey=key+':draw';
  o.check();
  const prior=read(c,key);
  if(prior){
   if(prior.inputHash!==hash(input))throw Error('Immutable party rest replay conflict');
   return prior;
  }
  const before=capture(input,o),fingerprint=hash([input,before]);
  const current=()=>{if(hash([input,capture(input,o)])!==fingerprint)throw Error('Party rest evidence changed');};
  tx(current,()=>{
   if(read(c,claimKey))throw Error('Party rest dice require reconciliation');
   for(const {choice} of before.actors){
    const used='party-rest-choice:'+hash(choice.sourceRef);
    if(read(c,used))throw Error('Party rest confirmation has already been used');
    insert.run(c,used,JSON.stringify({restRef:input.restRef}));
   }
   insert.run(c,claimKey,JSON.stringify({fingerprint,status:'claimed'}));
  });
  const dice=[],rng=o.rng??d;
  function roll(sides=4){
   const face=rng(sides);
   if(!Number.isSafeInteger(face)||face<1||face>sides)throw Error('Native party rest d'+sides+' out of range');
   dice.push(face);return face;
  }
  return tx(o.check,()=>{
   current();
   const fearGain=before.result==='none'?0:roll()+(before.result==='long'?before.actors.length:0);
   const resources=new Map(before.actors.map(({actorId,state:{life,defenses,hope}})=>[actorId,{
    hp:defenses.hp,armor:defenses.armorSlots,stress:life.stress,hope:{current:hope.hope,max:hope.cap}
   }]));
   // SRD pp. 53,81-82: each explicitly consumed dose is bound to the
   // rest receipt. Sweet Moss draws only its printed d10. Pipeweed benefits
   // each PC who chose Clear Stress, once per consumed dose, not per move.
   const hpClearRiders=new Map();
   // SRD p. 82: the first positive HP clear consumes every pending dose;
   // later downtime moves see the updated marked pool.
   function recovery(actorId,type,pool,delta){
    const base=type==='hope'?nativeResourcePlan(pool,delta,{overflow:'cap'}):markedSlotRecoveryPlan(pool,-delta);
    if(type!=='hp'||base.delta>=0||hpClearRiders.has(actorId))return base;
    const state=before.actors.find(v=>v.actorId===actorId).state.defenses;
    const rider=planHpClearRider(db,c,{...state,hp:pool},-base.delta);
    if(!rider)return base;
    hpClearRiders.set(actorId,rider);
    return nativeResourcePlan(pool,base.delta-rider.extraCleared);
   }
   const restItemEffects=new Map(),pipeweed=before.actors.flatMap(a=>(a.crafting?.uses??[]).filter(v=>v.partyClear).map(v=>({...v,actorId:a.actorId})));
   if(before.result!=='none')for(const {actorId,choice,state,crafting,effectiveMoves} of before.actors){
    for(const [index,move] of (effectiveMoves??choice.moves).entries()){
     if(isRestEquipmentSelection(move))continue; // Veiled City Authorized Load: no downtime move or resource cost.
     if(isRestItem(move)){
      const use=crafting.uses.find(v=>v.moveIndex===index);
      if(use.sides){const pools=resources.get(actorId),pool=pools[use.resource],face=roll(use.sides),cleared=-recovery(actorId,use.resource,pool,-face).delta;pools[use.resource]={...pool,current:pool.current-cleared};const effects=restItemEffects.get(actorId)??[];effects.push({itemId:use.itemId,name:use.name,resource:use.resource,face,sides:use.sides,cleared});restItemEffects.set(actorId,effects);}
      continue;
     }
     if(isCraftMove(move)){const cost=crafting.crafts.find(v=>v.moveIndex===index).stress;if(cost){const pools=resources.get(actorId);pools.stress={...pools.stress,current:nativeResourcePlan(pools.stress,cost).after};}continue;}
     if(isProjectMove(move))continue; // only a completed long rest advances the project
     const kind=move.kind??move,type=kind==='prepare'?'hope':kind,pools=resources.get(move.targetActorId??actorId),pool=pools[type];
     const delta=kind==='prepare'?(move.group?2:1):before.result==='long'?-pool.current:
      -(roll()+tierForLevel(state.life.level));
     pools[type]={...pool,current:recovery(move.targetActorId??actorId,type,pool,delta).after};
    }
   }
   const actors=before.actors.map(({actorId,state,armorRecovery,itemRecovery,moveEntitlement,crafting,armorCapacity})=>{
    const {life,defenses,hope}=state,pools=resources.get(actorId);
    const choice=before.actors.find(a=>a.actorId===actorId).choice,eligible=choice.moves.includes('stress');
    if(eligible&&pipeweed.length){const plan=markedSlotRecoveryPlan(pools.stress,pipeweed.reduce((sum,v)=>sum+v.partyClear,0)),cleared=0-plan.delta;pools.stress={...pools.stress,current:plan.after};const effects=restItemEffects.get(actorId)??[];effects.push({name:'Pipeweed',resource:'stress',sources:pipeweed.map(v=>({actorId:v.actorId,itemId:v.itemId})),cleared});restItemEffects.set(actorId,effects);}
    // SRD 2.0 pp. 52, 73: Self-Healing uses the same active Armor pool
    // as Repair Armor and never clears more marks than remain.
    const armorPlan=pools.armor.current&&armorRecovery?.amount?markedSlotRecoveryPlan(pools.armor,armorRecovery.amount):null;
    const armorCleared=armorPlan?0-armorPlan.delta:0;
    if(armorCleared)pools.armor={...pools.armor,current:armorPlan.after};
    // SRD p. 75: automatic loot recovery is not a chosen downtime move.
    const stressPlan=pools.stress.current&&itemRecovery?.amount?markedSlotRecoveryPlan(pools.stress,itemRecovery.amount):null;
    const stressCleared=stressPlan?0-stressPlan.delta:0;
    if(stressCleared)pools.stress={...pools.stress,current:stressPlan.after};
    // SRD p. 81: a completed full-night supplement clears Stress on
    // waking, after the other downtime effects, without another die or move.
    for(const use of (crafting?.uses??[]).filter(v=>v.clearOnCompletion)){
     if(before.result!==use.requiredRest||use.resource!=='stress')throw Error('Exact completed rest recovery required');
     const plan=markedSlotRecoveryPlan(pools[use.resource],pools[use.resource].current),cleared=0-plan.delta;
     pools[use.resource]={...pools[use.resource],current:plan.after};
     const effects=restItemEffects.get(actorId)??[];
     effects.push({itemId:use.itemId,name:use.name,resource:use.resource,cleared,completion:use.completion});
     restItemEffects.set(actorId,effects);
    }
    // No unconscious PC can choose a move; any HP cleared is from an ally.
    if(armorCapacity)pools.armor={current:Math.min(pools.armor.current,armorCapacity.after.max),max:armorCapacity.after.max};
    const deathState=wakeAfterAvoidDeath(life,{allyHpCleared:defenses.hp.current-pools.hp.current,completedLongRest:before.result==='long'});
    const after={
     life:pools.stress.current===life.stress.current&&deathState===life.deathState?life:{...life,deathState,stress:pools.stress,revision:life.revision+1},
     defenses:pools.hp.current===defenses.hp.current&&pools.armor.current===defenses.armorSlots.current&&pools.armor.max===defenses.armorSlots.max?defenses:
      {...defenses,hp:pools.hp,armorSlots:pools.armor,revision:defenses.revision+1},
     hope:pools.hope.current===hope.hope?hope:{...hope,hope:pools.hope.current,revision:hope.revision+1}
    };
    return {actorId,before:state,after,...(hpClearRiders.has(actorId)?{hpClearRider:hpClearRiders.get(actorId)}:{}),...(armorCapacity?{armorCapacity}:{}),...(crafting?{crafts:crafting.crafts}:{}),...(crafting?.uses?{consumedRestItems:crafting.uses}:{}),...(crafting?.selections?{restEquipmentSelections:crafting.selections}:{}),...(restItemEffects.has(actorId)?{restItemEffects:restItemEffects.get(actorId)}:{}),...(moveEntitlement?{moveEntitlement}:{}),...(armorCleared?{armorRecovery:{...armorRecovery,cleared:armorCleared}}:{}),...(stressCleared?{itemRecovery:{...itemRecovery,cleared:stressCleared}}:{})};
   });
   current();
   if(read(c,claimKey)?.fingerprint!==fingerprint||read(c,key))throw Error('Exact claimed rest dice required');
   for(const {actorId,before:state,after} of actors){
    for(const [field,table] of [['life','vk3_pc_life'],['defenses','vk3_pc_defenses'],['hope','vk3_action_hope']]){
     if(after[field]!==state[field])db.prepare('UPDATE '+table+' SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after[field]),c,actorId);
    }
   }
   const fear=Math.min(12,before.fear.amount+fearGain);
   if(fear!==before.fear.amount)db.prepare('UPDATE vk3_fear_pool SET amount=? WHERE campaign=?').run(fear,c);
   const result={id:key,kind:'native_party_rest',campaignId:c,input,inputHash:hash(input),result:before.result,actors,dice,
    fear:{before:before.fear.amount,after:fear},...(before.actors.some(a=>a.loadout)?{loadouts:before.actors.filter(a=>a.loadout).map(a=>a.loadout)}:{}),...(before.result==='long'&&before.actors.some(a=>a.projectPlans)?{projects:before.actors.flatMap(a=>a.projectPlans??[])}:{}),effectsCommitted:true,publicationAuthority:false};
   insert.run(c,key,JSON.stringify(result));
   for(const a of actors)recordHpClearRider(db,c,a.before.defenses,result,a.hpClearRider);
   // SRD p. 8: swaps happen at rest start, even when recovery is interrupted.
   domainLoadout.settle(result);
   projects.settle(result);
   const inventoryPlans=before.actors.flatMap(a=>a.crafting?[a.crafting]:[]);
   if(inventoryPlans.length)settleRestInventory(result,inventoryPlans,o);
   return result;
  });
 }
 function previewPartyRestWindow(input,o){
  const first=window(input,o);
  if(hash(window(input,o))!==hash(first))throw Error('Party rest window changed');
  return {actors:first.actors.map(({state,...actor})=>actor),effectsCommitted:false,publicationAuthority:false};
 }
 const offers=createPartyRestOffers({db,tx,previewPartyRestWindow,settlePartyRest:settle,inspectChoice,readResult:(c,ref)=>read(c,resultKey(ref))});
 return Object.freeze({previewPartyRestWindow,settlePartyRest:settle,readCompletedRestCycles:restHistory.completedCycles,projectDomainLoadout:domainLoadout.project,readDowntimeProjects:projects.list,readPendingProjectRolls:projects.pending,readProjectRoll:projects.readRoll,projectRolls:{preview:projects.previewRoll,commit:projects.commitRoll,read:projects.readRoll},...offers});
}
