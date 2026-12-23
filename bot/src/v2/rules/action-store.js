// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
import {createOwnerActionRollPlans} from './owner-action-roll-plans.js';
import {verifyCompletedOwnerMovement} from './owner-clearance-continuation.js';
import {readDeliveredNarrative} from '../publication-memory.js';
import {armorSlotMarkPlan,imposedStressPlan} from './native-resource-plan.js';
import {peerArmorAttackCost,peerArmorDeathPayment,peerAttackDefenseRollTerms,armorAttackDefenseDecision,aggregatePeerArmorDiceClaim,aggregatePeerArmorDiceFaces,recordAggregatePeerArmorDice} from './armor-attack-defense.js';
import {validHpMarkStress,hpMarkStressPlan,settleHpMarkStress,readNpcAttackStressPool} from './npc-attack-stress.js';
import {ACTION_BASE_SCHEMA,ACTION_RULES_SCHEMA,actionTableSql} from './action-schema.js';
import {DatabaseSync} from 'node:sqlite';
import {pcEffectResource,imposedStressOutcome,ordinaryPcLifeReady} from './pc-resources.js';
import {hostileAttackPlan,verifyOwnerRolledEffect,postHitCostOption,postHitAttackRequest,postHitCostSelected,selectedHitResourceCost,paidOwnerModifierRefs,verifyPaidModifierTransition} from './owner-rolled-effect.js';
import {inspectOwnerReceiptSource} from './owner-receipt-source.js';
import {incomingDamageOutcome,lastSlotArmorRollRequired,lastSlotWaiverSource,minorStressSource,severeStressSource,armorMarkStressSource,armorMarkHopeSource} from './incoming-damage.js';
import {parseDice,d} from './dice.js';
import {applyDamageDiceDefense,peerDamageContributions,damageDiceDefenseSources,validDamageDiceDefenseSources} from './weapon-damage-dice-defense.js';
import {createHash} from 'node:crypto';
import {pendingExperienceWaivers} from './equipment-trigger-history.js';
import {experienceCostKey,inspectPaidExperienceModifier,commitOwnerExperiencePayment} from './owner-experience-payment.js';
import {ordinaryRollRequestId} from './ordinary-roll-preparation.js';
import {pendingSuccessfulAttackRider,pendingCriticalConversion,projectAttackResult} from './equipment-attack-trigger.js';
import {createFeatureUsage} from './feature-usage.js';
import {createFeatureConditions} from './feature-conditions.js';
import {createDomainDamage} from './domain-damage.js';
import {createTargetingState} from './targeting-state.js';
import {createEncounterState} from './encounter-state.js';
import {createRollStore} from './roll-store.js';
import {createFearReservations} from './fear-reservations.js';
import {isCurrentNativeCampaignRepository} from '../native-campaign-repository.js';
import {isCurrentNativeSceneStore} from '../scene-store.js';
import {captureCampaignRoster,validRosterMembers,digest,campaignRosterRule} from '../campaign-roster.js';
import {createActionRollSettlement} from './action-roll-settlement.js';
import {createGmRollConsequences} from './gm-roll-consequences.js';
import {createPcLifeState} from './pc-life-state.js';
import {createPcBootstrap} from './pc-bootstrap.js';
import {createGmAttackDecisions} from './gm-attack-decision.js';
import {createPcAttack,sourceWeaponDamageRule,weaponTargetRiders,peerHitDefenses} from './pc-attack.js';
import {createSuccessStressSettlement} from './action-success-stress.js';
import {createDomainLoadout} from './domain-loadout.js';
import {createPartyRest} from './party-rest.js';
import {createPartyAdvancement} from './party-advancement.js';
import {createWeaponInventory} from './weapon-inventory.js';
import {createWeaponConsumableDamage} from './weapon-consumable-damage.js';
import {createGoldWallet} from './gold-wallet.js';
import {createGoldTransfer} from './gold-transfer.js';
import {createTraitConsumableBonuses} from './trait-consumable-bonuses.js';
import {createFearContinuationReviews} from './fear-continuation-review.js';
import {createGroupReactionPlans} from './group-reaction-plan.js';
import {postHitReactionRules,postHitReactionKey,readCompletedHit,hitNarrative} from './post-hit-reaction.js';
import {groupReactionReservedFear} from './group-reaction-activation.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const graphs={ordinary_roll:{pending:['awaiting_notice','cancelled'],awaiting_notice:['awaiting_player_roll','cancelled'],awaiting_player_roll:['ready_to_resolve','cancelled'],ready_to_resolve:['cancelled']},hope_cost:{pending:['awaiting_consent','cancelled'],awaiting_consent:['ready_to_commit','cancelled'],ready_to_commit:['cancelled']}};
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const decode=r=>r?JSON.parse(r.data):null;
/** Native control state only: cannot mark effects resolved or patch actor state. */
export function openActionStore(filename=':memory:',{rulesEnabled=false,checkEffect=null}={}){
  if(typeof rulesEnabled!=='boolean')throw new TypeError('Explicit native rules-store opt-in required');
  const db=new DatabaseSync(filename);
  try{db.exec('PRAGMA busy_timeout=5000;');
    const present=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r=>r.name);
    if(rulesEnabled&&present.length&&['vk3_fear_pool','vk3_fear_reservations','vk3_requests','vk3_roll_events','vk3_roll_fear_holds'].some(name=>!present.includes(name)))throw new Error('Existing action store requires explicit rules-store migration before DDL');
    if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().some(r=>!['vk3_actions','vk3_action_events','vk3_action_hope','vk3_cost_terms','vk3_cost_consents','vk3_pc_defenses','vk3_pc_life',...['vk3_fear_pool','vk3_fear_reservations','vk3_requests','vk3_roll_events','vk3_roll_fear_holds']].includes(r.name)))throw new Error('Dedicated action database required');
    for(const name of [...Object.keys(ACTION_BASE_SCHEMA),...(rulesEnabled?Object.keys(ACTION_RULES_SCHEMA):[])])db.exec(actionTableSql(name,{ifNotExists:true}));
  }catch(e){db.close();throw e;}
  const read=(c,a)=>decode(db.prepare('SELECT data FROM vk3_actions WHERE campaign=? AND id=?').get(c,a));
  // Metadata-only discovery, filtered in SQL before returning rows. No terms/outcomes/sheets.
  function readyActionMetadata(campaignId,ownerUserId,sceneId){
    if(![campaignId,ownerUserId,sceneId].every(id))throw new Error('Native owner action scope required');
    return db.prepare("SELECT data FROM vk3_actions WHERE campaign=? AND json_extract(data,'$.ownerUserId')=? AND json_extract(data,'$.sceneId')=? AND json_extract(data,'$.kind')='hope_cost' AND json_extract(data,'$.status')='ready_to_commit' ORDER BY id LIMIT 17").all(campaignId,ownerUserId,sceneId).map(decode);
  }
  function pendingRollMetadata(campaignId,ownerUserId,sceneId,actorId){
    if(![campaignId,ownerUserId,sceneId,actorId].every(id))throw new Error('Native owner roll scope required');
    const rows=db.prepare("SELECT data FROM vk3_actions WHERE campaign=? AND json_extract(data,'$.ownerUserId')=? AND json_extract(data,'$.sceneId')=? AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.kind')='ordinary_roll' AND json_extract(data,'$.status') IN ('pending','awaiting_notice','awaiting_player_roll','ready_to_resolve','awaiting_consequence') ORDER BY id LIMIT 33").all(campaignId,ownerUserId,sceneId,actorId).map(decode);
    if(rows.length>32)throw new Error('Native pending roll window requires curation');
    return rows.map(r=>({id:r.id,sourceRef:r.sourceRef,sourceRevision:r.sourceRevision,status:r.status==='awaiting_consequence'&&groupReactions?.readActiveGroupReactionTrigger(campaignId,r.id)?'awaiting_group_reactions':r.status,holdStatus:nativeRolls?.readFearHold(campaignId,r.id)?.status??null,entropyStatus:nativeRolls?.readResultForRequest(campaignId,r.id)?'recorded':nativeRolls?.readDiceAttempt(campaignId,r.id)?.status??'not_claimed'}));
  }
  function pendingCostMetadata(campaignId,ownerUserId,sceneId){
    if(![campaignId,ownerUserId,sceneId].every(id))throw new Error('Native owner cost scope required');
    return db.prepare("SELECT data FROM vk3_actions WHERE campaign=? AND json_extract(data,'$.ownerUserId')=? AND json_extract(data,'$.sceneId')=? AND json_extract(data,'$.kind')='hope_cost' AND json_extract(data,'$.status') IN ('pending','awaiting_consent') ORDER BY id LIMIT 17").all(campaignId,ownerUserId,sceneId).map(decode);
  }
  function acceptedConsentRefs(campaignId,actionId){
    if(![campaignId,actionId].every(id))throw new Error('Native action consent scope required');
    return db.prepare("SELECT id FROM vk3_cost_consents WHERE campaign=? AND json_extract(data,'$.actionRef')=? AND json_extract(data,'$.status')='accepted' ORDER BY id LIMIT 17").all(campaignId,actionId).map(row=>row.id);
  }
  let transactionDepth=0;
  // Native preparation composes existing operations under one outer transaction.
  // Savepoints preserve each inner operation's rollback contract if it throws.
  function tx(check,fn){
    if(typeof check!=='function')throw new Error('Native action authority required');
    const depth=transactionDepth,savepoint=`vk3_native_${depth}`;
    db.exec(depth?`SAVEPOINT ${savepoint}`:'BEGIN IMMEDIATE');transactionDepth++;
    try{checkEffect?.();check();checkEffect?.();const result=fn();check();checkEffect?.();db.exec(depth?`RELEASE ${savepoint}`:'COMMIT');return result;}
    catch(error){if(depth){db.exec(`ROLLBACK TO ${savepoint}`);db.exec(`RELEASE ${savepoint}`);}else db.exec('ROLLBACK');throw error;}
    finally{transactionDepth--;}
  }
  function readNativePcNoRoll(c,source,sideEffect=false){
    if(![c,source].every(id))throw new Error('Exact native no-roll source required');
    const ref=(sideEffect?'pc-roll-movement:':'pc-no-roll:')+hash([c,source]),row=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
    if(row&&(!['native_pc_movement','native_pc_condition_clear','native_pc_area_movement'].includes(row.kind)||sideEffect&&(row.kind!=='native_pc_movement'||row.sideEffect!==true)||row.id!==ref||row.campaignId!==c||row.request?.campaignId!==c||row.request?.sourceRef!==source||row.requestHash!==hash(row.request)||row.effectsCommitted!==true||row.kind==='native_pc_movement'&&!verifyCompletedOwnerMovement(db,row)))throw new Error('Native no-roll receipt ancestry requires reconciliation');
    return row;
  }
  function create(input,{check}){
    if(!input||Object.keys(input).sort().join(',')!=='actorId,campaignId,id,kind,ownerUserId,sceneId,sourceRef,sourceRevision'||!Object.hasOwn(graphs,input.kind)||!Object.values(input).every(id))throw new Error('Closed native action identity required');
    const row={...input,status:'pending',revision:1,effectsCommitted:false};return tx(check,()=>{const old=read(input.campaignId,input.id);if(old){if(!Object.keys(input).every(key=>JSON.stringify(old[key])===JSON.stringify(input[key])))throw new Error('Action identity conflict');return old;}if(rulesEnabled&&readNativePcNoRoll(input.campaignId,input.sourceRef))throw new Error('Native no-roll declaration already resolved');db.prepare('INSERT INTO vk3_actions VALUES(?,?,?)').run(input.campaignId,input.id,JSON.stringify(row));return row;});
  }
  function transition(input,{check}){
    if(!input||Object.keys(input).sort().join(',')!=='actionId,campaignId,expectedRevision,sourceRef,to'||![input.actionId,input.campaignId,input.sourceRef,input.to].every(id)||!Number.isSafeInteger(input.expectedRevision))throw new Error('Closed native action transition required');
    return tx(check,()=>{const prior=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(input.campaignId,input.sourceRef));
      if(prior){if(JSON.stringify(prior.request)!==JSON.stringify(input))throw new Error('Action event replay conflict');return prior;}
      const before=read(input.campaignId,input.actionId);if(!before||before.revision!==input.expectedRevision)throw new Error('Action revision conflict');
      if(!graphs[before.kind][before.status]?.includes(input.to))throw new Error('Unsupported native action transition');
      const after={...before,status:input.to,revision:before.revision+1},receipt={request:input,before,after,effectsCommitted:false};
      db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(after),input.campaignId,input.actionId);db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(input.campaignId,input.sourceRef,JSON.stringify(receipt));return receipt;});
  }
  const readHope=(c,a)=>decode(db.prepare('SELECT data FROM vk3_action_hope WHERE campaign=? AND actor=?').get(c,a));
  function initializeHope(input,{check}){
    if(![input.campaignId,input.actorId,input.ownerUserId].every(id)||!Number.isSafeInteger(input.hope)||!Number.isSafeInteger(input.cap)||input.cap<0||input.cap>6||input.hope<0||input.hope>input.cap)throw new Error('Native Hope bootstrap required');
    return tx(check,()=>{const row={...input,revision:1},old=readHope(input.campaignId,input.actorId);if(old){if(JSON.stringify(old)!==JSON.stringify(row))throw new Error('Hope already initialized');return old;}db.prepare('INSERT INTO vk3_action_hope VALUES(?,?,?)').run(input.campaignId,input.actorId,JSON.stringify(row));return row;});
  }
  function commitHopeCost(input,{readCost,check,inspectBlazeCost}){
    if(typeof readCost!=='function'||![input.campaignId,input.actionId,input.costRef].every(id)||![input.expectedActionRevision,input.expectedHopeRevision].every(Number.isSafeInteger))throw new Error('Native action-cost commit required');
    return tx(check,()=>{
      const action=read(input.campaignId,input.actionId),cost=structuredClone(readCost(input.campaignId,input.costRef)),hope=readHope(input.campaignId,action?.actorId);
      if(!action||action.kind!=='hope_cost'||!cost||cost.id!==input.costRef||cost.actionRef!==action.id||cost.campaignId!==input.campaignId||cost.actorId!==action.actorId||cost.ownerUserId!==action.ownerUserId
        ||cost.sourceRef!==action.sourceRef||cost.sourceRevision!==action.sourceRevision||cost.status!=='accepted'||cost.ownerConfirmed!==true||!Number.isSafeInteger(cost.amount)||cost.amount<1||hope?.ownerUserId!==action.ownerUserId)throw new Error('Native owner action cost required');
      const eventKey=`${action.id}:hope-committed`,previous=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(input.campaignId,eventKey));
      if(previous){if(JSON.stringify(previous.request)!==JSON.stringify(input)||JSON.stringify(previous.cost)!==JSON.stringify(cost))throw new Error('Action outcome replay conflict');return previous;}
      const life=decode(db.prepare('SELECT data FROM vk3_pc_life WHERE campaign=? AND actor=?').get(input.campaignId,action.actorId));
      const registeredTerms=readActionTerms(input.campaignId,action.id);
      if(registeredTerms?.blaze!==undefined&&(life?.status!=='active'||life.deathState?.status!=='blaze_pending'))throw new Error('Blaze-linked cost requires its pending native final action');
      let blazeAuthorization=null;
      if(life&&(life.status!=='active'||life.deathState&&life.deathState.status!=='recovered'||readPcDefenses(input.campaignId,action.actorId)?.hp.current>=readPcDefenses(input.campaignId,action.actorId)?.hp.max&&!standingFullHpReady(input.campaignId,action.actorId))){
        if(life.status!=='active'||life.deathState?.status!=='blaze_pending'||typeof inspectBlazeCost!=='function')throw new Error('PC lifecycle requires native recovery before an ordinary Hope action');
        const terms=registeredTerms,proof=structuredClone(inspectBlazeCost(input.campaignId,action.id));
        const plan=proof&&decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(input.campaignId,proof.planRef));
        const approval=proof&&decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(input.campaignId,proof.approvalRef));
        const critical=proof&&decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(input.campaignId,proof.criticalRef));
        const slot=plan?.plan?.costs?.find(slot=>slot.actionRef===action.id);
        if(!proof||proof.campaignId!==input.campaignId||proof.requestRef!==life.deathState.request||proof.actorId!==action.actorId||proof.ownerUserId!==action.ownerUserId||proof.controlRevision!==life.controlRevision||proof.costActionRef!==action.id||proof.costSlot!==cost.costSlot||proof.amount!==cost.amount||proof.sourceRef!==action.sourceRef||proof.sourceRevision!==action.sourceRevision||!terms?.blaze||terms.blaze.attackRef!==proof.attackRef||terms.blaze.approvalRef!==proof.approvalRef||terms.blaze.planRef!==proof.planRef||terms.blaze.parentActionRef!==proof.parentActionRef||!plan||hash(plan)!==proof.planHash||!approval||hash(approval)!==proof.approvalHash||!critical||hash(critical)!==proof.criticalHash||approval.binding.action.id!==proof.parentActionRef||hash(approval.binding.action)!==proof.parentActionHash||!slot||slot.slot!==cost.costSlot||slot.amount!==cost.amount)throw new Error('Exact stored approved Blaze cost authorization required');
        blazeAuthorization=proof;
      }
      if(action.status!=='ready_to_commit'||action.revision!==input.expectedActionRevision||hope.revision!==input.expectedHopeRevision)throw new Error('Action or Hope revision conflict');
      const change=pcEffectResource({resources:{hope:hope.hope,hope_max:hope.cap}},'hope',-cost.amount),afterHope={...hope,hope:change.after,revision:hope.revision+1},afterAction={...action,status:'resolved',revision:action.revision+1,effectsCommitted:true};
      const receipt={request:input,cost,beforeAction:action,afterAction,beforeHope:hope,afterHope,effectsCommitted:true,...(blazeAuthorization?{blazeAuthorization}:{})};
      db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(afterHope),input.campaignId,action.actorId);db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(afterAction),input.campaignId,action.id);db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(input.campaignId,eventKey,JSON.stringify(receipt));
      if(JSON.stringify(readCost(input.campaignId,input.costRef))!==JSON.stringify(cost)||blazeAuthorization&&hash(inspectBlazeCost(input.campaignId,action.id))!==hash(blazeAuthorization))throw new Error('Cost evidence changed');return receipt;
    });
  }
  const readActionTerms=(c,a)=>decode(db.prepare('SELECT data FROM vk3_cost_terms WHERE campaign=? AND action=?').get(c,a));
  const readConsent=(c,id)=>decode(db.prepare('SELECT data FROM vk3_cost_consents WHERE campaign=? AND id=?').get(c,id));
  function registerHopeTerms(input,{check}){return tx(check,()=>{
    const action=read(input.campaignId,input.id);
    if(!action||action.kind!=='hope_cost'||['id','campaignId','actorId','ownerUserId','sceneId','sourceRef','sourceRevision'].some(k=>action[k]!==input[k])
      ||!id(input.revision)||!id(input.controlRevision)||input.cost?.resource!=='hope'||!id(input.cost.slot)||!Number.isSafeInteger(input.cost.amount)||input.cost.amount<1)throw new Error('Native immutable Hope action terms required');
    const old=readActionTerms(input.campaignId,input.id);if(old){if(JSON.stringify(old)!==JSON.stringify(input))throw new Error('Immutable action terms conflict');return old;}
    if(!['pending','awaiting_consent'].includes(action.status))throw new Error('Action terms window closed');
    db.prepare('INSERT INTO vk3_cost_terms VALUES(?,?,?)').run(input.campaignId,input.id,JSON.stringify(input));return input;
  });}
  function recordHopeConsent(input,{check}){return tx(check,()=>{
    const terms=readActionTerms(input.campaignId,input.actionRef),action=read(input.campaignId,input.actionRef),old=readConsent(input.campaignId,input.id);
    if(old){if(JSON.stringify(old)!==JSON.stringify(input))throw new Error('Immutable owner consent conflict');return old;}
    if(!terms||action?.status!=='awaiting_consent'||!id(input.id)||!id(input.revision)||!['accepted','rejected'].includes(input.status)
      ||['campaignId','sceneId','actorId','ownerUserId','sourceRef','sourceRevision'].some(k=>input[k]!==terms[k])||input.actionRevision!==terms.revision||input.amount!==terms.cost.amount||input.costSlot!==terms.cost.slot)throw new Error('Exact native owner action consent required');
    db.prepare('INSERT INTO vk3_cost_consents VALUES(?,?,?)').run(input.campaignId,input.id,JSON.stringify(input));
    const after={...action,status:input.status==='accepted'?'ready_to_commit':'cancelled',revision:action.revision+1};db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(after),input.campaignId,input.actionRef);return input;
  });}
  const readPcDefenses=(c,a)=>decode(db.prepare('SELECT data FROM vk3_pc_defenses WHERE campaign=? AND actor=?').get(c,a));
  // SRD pp. 50,73-74,92: the affected-owner choice and exact native
  // damage frame own the Armor die. The existing claim may retain its
  // face before settlement; a historical unrecorded draw never redraws.
  function incomingArmorFace(claim){
    const {recordedFace,face,receiptHash,...base}=claim??{};
    if(!recordedFace||Object.keys(recordedFace).sort().join(',')!=='claimHash,face,sides'||
       !/^[a-f0-9]{64}$/.test(base.drawTermsHash??'')||![4,6].includes(base.sides)||
       recordedFace.sides!==base.sides||!Number.isSafeInteger(recordedFace.face)||recordedFace.face<1||recordedFace.face>base.sides||
       recordedFace.claimHash!==hash({...base,status:'claimed'})||
       (base.status==='claimed'?(face!==undefined||receiptHash!==undefined):base.status!=='recorded'||face!==recordedFace.face||!id(receiptHash)))throw Error('Exact recorded incoming Armor face required; no redraw');
    return recordedFace.face;
  }
  const damageEvent=(c,a)=>{
    const raw=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,`incoming-damage:${a}`));
    if(raw?.kind==='reaction_stress_overflow'||raw&&a.startsWith('group-reaction-effect:')){
      if(!groupReactions)throw new Error('Native reaction death cause requires rules store');
      return groupReactions.readGroupReactionDeathCause(c,a);
    }
    if(raw?.kind==='incoming_damage'){
      const claim=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'incoming-armor-draw:'+hash(a)));
      if(raw.armorDrawHash||claim?.drawTermsHash||claim?.recordedFace){
        if(!claim||claim.id!=='incoming-armor-draw:'+hash(a)||claim.kind!=='native_incoming_armor_draw'||claim.campaignId!==c||claim.attackRef!==a||claim.status!=='recorded'||
           raw.armorDrawHash!==hash(claim.recordedFace??null)||claim.receiptHash!==hash(raw)||claim.fingerprint!==hash([raw.request,raw.attack,raw.ownerChoice,raw.before])||
           incomingArmorFace(claim)!==(raw.outcome.lastSlotRoll??raw.outcome.retaliationRoll)?.face||
           claim.sides!==(raw.outcome.lastSlotRoll??raw.outcome.retaliationRoll)?.sides)throw Error('Exact committed incoming Armor face ancestry required');
      }
    }
    return raw;
  };
  function initializePcDefenses(input,{check}){
    if(!input||Object.keys(input).sort().join(',')!=='actorId,armorSlots,campaignId,controlRevision,hp,ownerUserId'||!['campaignId','actorId','ownerUserId','controlRevision'].every(k=>id(input[k])))throw new Error('Closed native PC defense bootstrap required');
    if([input.hp,input.armorSlots].some(r=>!r||Object.keys(r).sort().join(',')!=='current,max'))throw new Error('Closed native marked resource values required');
    incomingDamageOutcome({damage:0,major:1,severe:2,hp:input.hp,armorSlots:input.armorSlots,defenses:{resistance:'none',armorReduction:1,armorAllowed:true},useArmor:false});
    return tx(check,()=>{const row={...structuredClone(input),revision:1},old=readPcDefenses(input.campaignId,input.actorId);if(old){if(JSON.stringify(old)!==JSON.stringify(row))throw new Error('PC defenses already initialized');return old;}
      db.prepare('INSERT INTO vk3_pc_defenses VALUES(?,?,?)').run(input.campaignId,input.actorId,JSON.stringify(row));return row;});
  }
  // Common final-HP cause registration; caller owns the enclosing transaction.
  function recordFinalHpEligibility(c,ref,cause){
    const a=cause.attack,state=readPcDefenses(c,a.actorId);
    if(cause.outcome?.deathChoiceRequired!==true||cause.outcome.effectsCommitted!==true||a.campaignId!==c||!state||state.hp.current!==state.hp.max||hash(state)!==hash(cause.after))throw new Error('Committed native final-HP cause required');
    const eligibility={id:'incoming-death:'+ref,status:'awaiting_owner',campaignId:c,sceneId:a.sceneId,actorId:a.actorId,ownerUserId:a.ownerUserId,controlRevision:a.controlRevision,causeRef:cause.id,sourceRef:a.sourceRef,sourceRevision:a.sourceRevision};
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,eligibility.id,JSON.stringify(eligibility));return eligibility;
  }
  // SRD p. 73: scene-scoped optional Armor recovery shares the damage receipt.
  // A scene limit belongs to the actor, not the item ID (swapping does not refresh it).
  const armorRecoveryKey=(a,s)=>'incoming-armor-recovery:'+hash([a,s]);
  function readArmorRecovery(c,a,s){
    const row=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,armorRecoveryKey(a,s)));
    if(!row)return null;
    const receipt=damageEvent(c,row.attackRef);
    if(!receipt||receipt.attack.actorId!==a||receipt.attack.sceneId!==s||receipt.ownerChoice.recoverArmor!==true||receipt.outcome.armorRecovery?.cleared!==1||hash(receipt)!==row.receiptHash)throw Error('Armor recovery history requires reconciliation');
    return row;
  }
  // SRD pp. 50,74,92: retaliation imposes Stress on the attacker, with ordinary HP overflow.
  // PvP suppresses gains, not compulsory costs (AGENTS.md, 2026-12-03).
  // SRD pp. 50,53,65,74: a compound successful attack can already have
  // marked final HP through a mandatory self effect. Keep that exact cause
  // while settling remaining compulsory attack effects; never mark HP beyond
  // capacity or open a second death move for the same final HP.
  function peerOriginalDeathRef(c,hit,before){
    const intrinsic=ownerActionPlans.readNativeOwnerActionIntrinsic(c,hit.requestRef),ref=intrinsic.deathRequestRef;
    if(before.defenses.hp.current!==before.defenses.hp.max){if(ref)throw Error('Unexpected peer attacker final HP ancestry');return null;}
    if(!ref?.startsWith('incoming-death:')||hash(intrinsic.resourceAfter)!==hash(before))throw Error('Exact existing peer attacker final HP required');
    const causeRef=ref.slice('incoming-death:'.length),cause=damageEvent(c,causeRef),eligible=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
    if(cause?.requestRef!==hit.requestRef||cause.attack?.actorId!==hit.actorId||cause.attack.ownerUserId!==before.life.ownerUserId||cause.attack.controlRevision!==before.life.controlRevision||hash(cause.after)!==hash(before.defenses)||cause.outcome?.deathChoiceRequired!==true||cause.outcome.effectsCommitted!==true||eligible?.id!==ref||eligible.causeRef!==cause.id||eligible.actorId!==hit.actorId||eligible.ownerUserId!==before.life.ownerUserId)throw Error('Exact existing peer attacker death cause required');
    return causeRef;
  }
  function peerRetaliationPlan(c,hit,before,hpMarks,face){
    const source=hit.peerTarget.hpMarkStress;
    if(!source||Object.keys(source).sort().join(',')!=='amount,itemHash,itemId'||source.amount!==true||!id(source.itemId)||!/^[a-f0-9]{64}$/.test(source.itemHash)||!Number.isSafeInteger(hpMarks)||hpMarks<1||hpMarks>12||!Number.isSafeInteger(face)||face<1||face>4||before?.life.actorId!==hit.actorId||before.defenses.actorId!==hit.actorId||!ordinaryPcLifeReady(before.life))throw Error('Exact living peer retaliation source required');
    const existingDeathRef=peerOriginalDeathRef(c,hit,before);
    const capped=existingDeathRef&&face===4?imposedStressPlan(before.life.stress,hpMarks):null;
    const plan=face!==4?null:capped?{stress:{...before.life.stress,current:capped.after},hp:before.defenses.hp,stressMarked:capped.delta,hpMarked:0,deathChoiceRequired:false}:imposedStressOutcome({stress:before.life.stress,hp:before.defenses.hp},hpMarks);
    const after={...before,life:plan?.stressMarked?{...before.life,stress:plan.stress,revision:before.life.revision+1}:before.life,defenses:plan?.hpMarked?{...before.defenses,hp:plan.hp,revision:before.defenses.revision+1}:before.defenses};
    return {source,face,sides:4,hpMarks,before,after,stressMarked:plan?.stressMarked??0,hpMarked:plan?.hpMarked??0,...(existingDeathRef?{existingDeathRef}:plan?.deathChoiceRequired?{deathRef:hit.id+':retaliation'}:{})};
  }
  function peerRetaliationBefore(c,hit){
    const intrinsic=ownerActionPlans.readNativeOwnerActionIntrinsic(c,hit.requestRef),settlement=actionRolls.readActionRollSettlement(c,hit.requestRef),before=intrinsic.resourceAfter??settlement.after;
    if(hash(pcLife.readPcLife(c,hit.actorId))!==hash(before)||intrinsic.actorId!==hit.actorId||before.life.ownerUserId!==intrinsic.actionAfter.ownerUserId)throw Error('Current committed peer attacker resource frame required');
    return before;
  }
  function settlePeerRetaliation(c,hit,before,hpMarks,face){
    const roll=peerRetaliationPlan(c,hit,before,hpMarks,face);
    if(roll.stressMarked)db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(roll.after.life),c,hit.actorId);
    if(roll.hpMarked)db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(roll.after.defenses),c,hit.actorId);
    if(roll.deathRef){const ref=roll.deathRef,cause={id:'incoming-damage:'+ref,kind:'imposed_stress_overflow',requestRef:hit.requestRef,retaliationAttackRef:hit.id,attack:{id:ref,campaignId:c,sceneId:hit.sceneId,actorId:hit.actorId,ownerUserId:before.life.ownerUserId,controlRevision:before.life.controlRevision,sourceRef:hit.request.sourceRef,sourceRevision:hit.request.sourceRevision},before:before.defenses,after:roll.after.defenses,outcome:{hpMarks:1,deathChoiceRequired:true,effectsCommitted:true}};db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,cause.id,JSON.stringify(cause));recordFinalHpEligibility(c,ref,cause);}
    return roll;
  }
  function executeIncomingDamage(input,{check,readAttack,readArmorChoice,rng=d},preview=false,finalize=null){
    if(!input||Object.keys(input).sort().join(',')!=='attackRef,campaignId,expectedRevision'||![input.campaignId,input.attackRef].every(id)||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<1||typeof readAttack!=='function'||typeof readArmorChoice!=='function')throw new Error('Closed native incoming damage operation required');
    const c=input.campaignId,claimRef='incoming-armor-draw:'+hash(input.attackRef);
    const readClaim=()=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,claimRef));
    function phase(claim=null,face=undefined,recordOnly=false){return tx(check,()=>{
      const attack=structuredClone(readAttack(input.campaignId,input.attackRef)),choice=structuredClone(readArmorChoice(input.campaignId,input.attackRef));
      // Agency-Preserving section 4 / multiplayer rules section 7 (Option A):
      // the committed hostile hit owns the defense route and gain policy,
      // not a caller-provided attack shape or a finalizer callback.
      const savedAttack=rulesEnabled&&decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,input.attackRef));
      const nativePeer=['native_pc_attack','native_pc_attack_peer_child'].includes(savedAttack?.kind),peer=nativePeer&&readPeerHitByAttackRef(c,input.attackRef);
      if(Boolean(peer)!==Boolean(finalize)||nativePeer&&!peer)throw Error('Native peer damage route required');
      if(attack?.id!==input.attackRef||!['actorId,campaignId,controlRevision,damage,defenses,id,major,ownerUserId,resultHash,resultRef,sceneId,severe,sourceRef,sourceRevision,termsHash','actorId,campaignId,controlRevision,damage,defenses,id,major,ownerUserId,resultHash,resultRef,riders,sceneId,severe,sourceRef,sourceRevision,termsHash'].includes(Object.keys(attack).filter(k=>k!=='retaliation').sort().join(','))||attack.campaignId!==input.campaignId||!['actorId','ownerUserId','controlRevision','sceneId','resultRef','resultHash','termsHash','sourceRef','sourceRevision'].every(k=>id(attack[k]))
        ||choice?.kind!=='incoming_armor_choice'||!['actorId,attackRef,campaignId,controlRevision,id,kind,ownerUserId,resultHash,resultRef,sceneId,sourceRef,sourceRevision,termsHash,useArmor','actorId,attackRef,campaignId,controlRevision,id,kind,ownerUserId,resultHash,resultRef,sceneId,sourceRef,sourceRevision,termsHash,useArmor,useStress','actorId,attackRef,campaignId,controlRevision,id,kind,ownerUserId,recoverArmor,resultHash,resultRef,sceneId,sourceRef,sourceRevision,termsHash,useArmor'].includes(Object.keys(choice).sort().join(','))||Object.hasOwn(choice,'useStress')&&(choice.useStress!==true||choice.useArmor)||Object.hasOwn(choice,'recoverArmor')&&(choice.recoverArmor!==true||peer)||choice.campaignId!==input.campaignId||choice.attackRef!==input.attackRef||choice.actorId!==attack.actorId||choice.ownerUserId!==attack.ownerUserId||choice.controlRevision!==attack.controlRevision||choice.sceneId!==attack.sceneId||choice.resultRef!==attack.resultRef||choice.resultHash!==attack.resultHash||choice.termsHash!==attack.termsHash||typeof choice.useArmor!=='boolean'||!['id','sourceRef','sourceRevision'].every(k=>id(choice[k])))throw new Error('Exact native hit and affected-owner Armor choice required');
      // SRD pp. 50, 58-60, 67, 69: only a committed source attack may supply weapon riders.
      if(attack.riders){const hit=rulesEnabled&&readPeerHitByAttackRef(c,input.attackRef);if(!hit||hit.peerTarget.actorId!==attack.actorId||hit.peerTarget.ownerUserId!==attack.ownerUserId||hash(hit)!==attack.resultHash||hash(hit.peerTarget)!==attack.termsHash||hash(hit.riders)!==hash(attack.riders)||!finalize)throw Error('Committed peer weapon rider authority required');}
      // SRD p. 74: retaliation is bound to the existing saved NPC hit, not a supplied attacker or die.
      const retaliation=attack.retaliation,peerRetaliation=retaliation&&finalize?readPeerHitByAttackRef(c,attack.id):null,retaliationTerms=retaliation&&!finalize?nativeFear?.read(c,retaliation.requestRef)?.incoming:null;
      if(retaliation&&(Object.keys(retaliation).sort().join(',')!=='requestRef,source'||!id(retaliation.requestRef)||(finalize?(!peerRetaliation||peerRetaliation.requestRef!==retaliation.requestRef||hash(peerRetaliation)!==attack.resultHash||hash(peerRetaliation.peerTarget)!==attack.termsHash||peerRetaliation.peerTarget.actorId!==attack.actorId||peerRetaliation.peerTarget.ownerUserId!==attack.ownerUserId||peerRetaliation.peerTarget.controlRevision!==attack.controlRevision||!peerRetaliation.peerTarget.hpMarkStress||hash(peerRetaliation.peerTarget.hpMarkStress)!==hash(retaliation.source)):(!validHpMarkStress(retaliation.source)||retaliationTerms?.terms.id!==attack.id||retaliationTerms.termsHash!==attack.termsHash||hash(retaliationTerms.terms)!==attack.termsHash||hash(retaliationTerms.result)!==attack.resultHash||retaliationTerms.result?.roll?.success!==true||retaliationTerms.terms.actorId!==attack.actorId||retaliationTerms.terms.ownerUserId!==attack.ownerUserId||retaliationTerms.terms.controlRevision!==attack.controlRevision||hash(retaliationTerms.terms.hpMarkStress)!==hash(retaliation.source)))))throw Error('Exact saved attack retaliation authority required');
      const prior=damageEvent(input.campaignId,input.attackRef);if(prior){if(prior.kind!=='incoming_damage'||JSON.stringify(prior.request)!==JSON.stringify(input)||JSON.stringify(prior.attack)!==JSON.stringify(attack)||JSON.stringify(prior.ownerChoice)!==JSON.stringify(choice))throw new Error('Incoming damage replay conflict');if(prior.outcome?.lastSlotRoll||prior.outcome?.retaliationRoll||readClaim()){ const saved=readClaim();if(saved?.status!=='recorded'||saved.face!==(prior.outcome.lastSlotRoll??prior.outcome.retaliationRoll)?.face||prior.outcome.retaliationRoll&&(saved.sides!==4||saved.attackerHash!==hash(prior.outcome.retaliationRoll.before))||saved.receiptHash!==hash(prior)||saved.fingerprint!==hash([prior.request,prior.attack,prior.ownerChoice,prior.before]))throw Error('Native Armor dice receipt requires reconciliation');}if(retaliation){const roll=prior.outcome.retaliationRoll;if(prior.outcome.hpMarks>0?(!roll||hash(roll)!==hash(peerRetaliation?peerRetaliationPlan(c,peerRetaliation,roll.before,prior.outcome.hpMarks,roll.face):hpMarkStressPlan(c,retaliationTerms.terms,roll.before,prior.outcome.hpMarks,roll.face))):!!roll)throw Error('Retaliation receipt requires reconciliation');}if(prior.ownerChoice.recoverArmor&&readArmorRecovery(c,attack.actorId,attack.sceneId)?.receiptHash!==hash(prior))throw Error('Armor recovery history requires reconciliation');return preview?{status:'already_committed',receiptRef:prior.id,effectsCommitted:false,publicationAuthority:false}:prior;}
      if(choice.recoverArmor&&readArmorRecovery(c,attack.actorId,attack.sceneId))throw Error('Absorbing already used this scene');
      const before=readPcDefenses(input.campaignId,attack.actorId);
      if(!before||before.revision!==input.expectedRevision||before.ownerUserId!==attack.ownerUserId||before.controlRevision!==attack.controlRevision)throw new Error('Current native PC defense revision required');
      // SRD pp. 50, 72-74: Lined is a voluntary cost, never imposed Stress overflow.
      const life=choice.useStress||attack.riders||attack.defenses.severeStress||attack.defenses.armorMarkStress?pcLife.readPcLife(c,attack.actorId)?.life:null;
      if((choice.useStress||attack.riders||attack.defenses.severeStress||attack.defenses.armorMarkStress)&&(!life||life.status!=='active'||life.ownerUserId!==attack.ownerUserId||life.controlRevision!==attack.controlRevision||life.deathState!==null&&life.deathState?.status!=='recovered'))throw Error('Current affected owner Stress required');
      const terms={damage:attack.damage,major:attack.major,severe:attack.severe,hp:before.hp,armorSlots:before.armorSlots,defenses:attack.defenses,useArmor:choice.useArmor,...(choice.recoverArmor?{recoverArmor:true}:{}),...(life?{useStress:choice.useStress===true,stress:life.stress}:{}),...(attack.riders?{riders:attack.riders}:{})};
      const required=lastSlotArmorRollRequired(terms);
      // SRD 2.0 p. 73 Resilient; Veiled City MODERN_EQUIPMENT.md Armor: Last-Light.
      // Validate ordinary damage first. Preview never consumes entropy or chooses a face.
      const baseline=incomingDamageOutcome({...terms,...(required?{lastSlotFace:1}:{})});
      const retaliate=!!retaliation&&baseline.hpMarks>0;
      if(retaliate&&required)throw Error('Combined incoming Armor dice require qualification');
      const needsDraw=required||retaliate,sides=required?6:4;
      const attackerBefore=retaliate?(peerRetaliation?peerRetaliationBefore(c,peerRetaliation):readNpcAttackStressPool(db,c,retaliationTerms.terms.npcId)):null;
      if(retaliate){if(peerRetaliation)peerRetaliationPlan(c,peerRetaliation,attackerBefore,baseline.hpMarks,1);else hpMarkStressPlan(c,retaliationTerms.terms,attackerBefore,baseline.hpMarks,1);}
      const fingerprint=hash([input,attack,choice,before]);
      if(JSON.stringify(readAttack(c,input.attackRef))!==JSON.stringify(attack)||JSON.stringify(readArmorChoice(c,input.attackRef))!==JSON.stringify(choice))throw Error('Incoming damage authority changed');
      if(required&&preview){
        if(readClaim())throw Error('Native Armor dice require reconciliation; no redraw');
        const waived=incomingDamageOutcome({...terms,lastSlotFace:6});
        const branch=outcome=>({after:{...before,hp:outcome.hp,armorSlots:outcome.armorSlots,revision:before.revision+1},outcome});
        return {status:'preview',attackRef:input.attackRef,actorId:attack.actorId,before,pendingArmorRoll:{sides:6,waiveOn:6},outcomes:{marked:branch(baseline),waived:branch(waived)},effectsCommitted:false,publicationAuthority:false};
      }
      if(retaliate&&preview){if(readClaim())throw Error('Native Armor dice require reconciliation; no redraw');return {status:'preview',attackRef:input.attackRef,actorId:attack.actorId,before,pendingArmorRoll:{sides:4,triggerOn:4},outcome:baseline,effectsCommitted:false,publicationAuthority:false};}
      const drawTermsHash=peer&&needsDraw?hash([terms,life,attackerBefore]):null;
      const exactClaim=old=>old?.id===claimRef&&old.kind==='native_incoming_armor_draw'&&old.campaignId===c&&old.attackRef===input.attackRef&&old.status==='claimed'&&old.sides===sides&&old.fingerprint===fingerprint&&(!retaliate||old.attackerHash===hash(attackerBefore))&&(!peer||old.drawTermsHash===drawTermsHash);
      if(needsDraw&&!claim){
        if(transactionDepth!==1||typeof rng!=='function')throw Error('Independent native Armor entropy transaction required');
        const existing=readClaim();
        if(existing){
          if(!peer||!exactClaim(existing))throw Error('Native Armor dice require reconciliation; no redraw');
          incomingArmorFace(existing);
          return {armorDrawClaim:existing};
        }
        const row={id:claimRef,kind:'native_incoming_armor_draw',campaignId:c,attackRef:input.attackRef,fingerprint,status:'claimed',sides,...(retaliate?{attackerHash:hash(attackerBefore)}:{}),...(peer?{drawTermsHash}:{})};
        db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,claimRef,JSON.stringify(row));
        return {armorDrawClaim:row};
      }
      if(needsDraw?!exactClaim(claim)||hash(readClaim())!==hash(claim):claim||readClaim())throw Error('Native Armor draw evidence changed; reconciliation required');
      if(recordOnly){
        if(!peer||!needsDraw||claim.recordedFace||face!==undefined||transactionDepth!==1||typeof rng!=='function')throw Error('Exact new peer Armor entropy claim required');
        const value=parseDice('1d'+sides,rng).dice[0],recordedFace={claimHash:hash(claim),sides,face:value};
        const row={...claim,recordedFace};
        incomingArmorFace(row);
        if(hash(readClaim())!==hash(claim))throw Error('Native Armor claim changed');
        db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(row),c,claimRef);
        return {armorDrawClaim:row};
      }
      if(peer&&needsDraw&&incomingArmorFace(claim)!==face)throw Error('Exact recorded incoming Armor face required');
      const outcome=required?incomingDamageOutcome({...terms,lastSlotFace:face}):baseline,after={...before,hp:outcome.hp,armorSlots:outcome.armorSlots,revision:before.revision+1};
      const lifeAfter=life?{...life,stress:outcome.stress,revision:life.revision+1}:null;
      // SRD pp. 49, 74: Divine uses the ordinary capped Hope pool in this
      // damage transaction. Veiled City AGENTS.md 2026-12-03: suppress PvP gains.
      const hopeBefore=attack.defenses.armorMarkHope&&!peer?readHope(c,attack.actorId):null;
      if(attack.defenses.armorMarkHope&&!peer&&(!hopeBefore||hopeBefore.ownerUserId!==attack.ownerUserId||!Number.isSafeInteger(hopeBefore.hope)||!Number.isSafeInteger(hopeBefore.cap)||hopeBefore.hope<0||hopeBefore.hope>hopeBefore.cap||hopeBefore.cap<1||hopeBefore.cap>6))throw Error('Exact affected owner Hope required');
      const hopeGain=hopeBefore?Math.min(armorSlotMarkPlan(before.armorSlots,outcome.armorSlots.current-before.armorSlots.current,{hopePerMark:1}).hopeAward,hopeBefore.cap-hopeBefore.hope):0;
      const hopeAfter=hopeBefore?{...hopeBefore,hope:hopeBefore.hope+hopeGain,revision:hopeBefore.revision+Number(hopeGain>0)}:null;
      const retaliationRoll=retaliate?(peerRetaliation?settlePeerRetaliation(c,peerRetaliation,attackerBefore,outcome.hpMarks,face):settleHpMarkStress(db,c,retaliationTerms.terms,outcome.hpMarks,face)):null;
      const receipt={kind:'incoming_damage',id:`incoming-damage:${input.attackRef}`,request:input,attack,ownerChoice:choice,before,after,...(claim?.recordedFace?{armorDrawHash:hash(claim.recordedFace)}:{}),...(life?{stressBefore:life.stress,stressAfter:lifeAfter.stress,lifeRevisionBefore:life.revision,lifeRevisionAfter:lifeAfter.revision}:{}),...(hopeBefore?{hopeBefore,hopeAfter}:{}),outcome:{...outcome,...(retaliationRoll?{retaliationRoll}:{}),...(hopeBefore?{hopeGain}:{}),effectsCommitted:true}};
      if(JSON.stringify(readAttack(input.campaignId,input.attackRef))!==JSON.stringify(attack)||JSON.stringify(readArmorChoice(input.campaignId,input.attackRef))!==JSON.stringify(choice))throw new Error('Incoming damage authority changed');
      if(preview)return {status:'preview',attackRef:input.attackRef,actorId:attack.actorId,before:structuredClone(before),after:structuredClone(after),...(hopeBefore?{hopeBefore,hopeAfter}:{}),outcome:{...outcome,...(hopeBefore?{hopeGain}:{}),effectsCommitted:false},effectsCommitted:false,publicationAuthority:false};
      if(hopeBefore){if(hash(readHope(c,attack.actorId))!==hash(hopeBefore))throw Error('Affected owner Hope changed');if(hopeGain)db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(hopeAfter),c,attack.actorId);}
      if(life){if(hash(pcLife.readPcLife(c,attack.actorId)?.life)!==hash(life))throw Error('Affected owner Stress changed');db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(lifeAfter),c,attack.actorId);}
      db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after),input.campaignId,attack.actorId);
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(input.campaignId,receipt.id,JSON.stringify(receipt));
      if(outcome.armorRecovery)db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,armorRecoveryKey(attack.actorId,attack.sceneId),JSON.stringify({attackRef:input.attackRef,receiptHash:hash(receipt)}));
      if(outcome.deathChoiceRequired)recordFinalHpEligibility(input.campaignId,input.attackRef,receipt);
      if(needsDraw)db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...claim,status:'recorded',face,receiptHash:hash(receipt)}),c,claimRef);
      finalize?.(receipt);
      if(retaliationRoll&&hash(peerRetaliation?pcLife.readPcLife(c,peerRetaliation.actorId):readNpcAttackStressPool(db,c,retaliationTerms.terms.npcId))!==hash(retaliationRoll.after))throw Error('Committed retaliation resource frame changed');
      return receipt;
    });}
    const first=phase();
    if(!first.armorDrawClaim)return first;
    // A new peer claim records its face in a separate transaction before
    // effects. A cold retry can only consume an already recorded face.
    if(first.armorDrawClaim.drawTermsHash){
      const saved=first.armorDrawClaim.recordedFace?first.armorDrawClaim:phase(first.armorDrawClaim,undefined,true).armorDrawClaim;
      return phase(saved,incomingArmorFace(saved));
    }
    // Existing non-peer behavior: a crash after claiming must not redraw.
    const face=parseDice('1d'+first.armorDrawClaim.sides,rng).dice[0];
    return phase(first.armorDrawClaim,face);
  }
  const deathEvent=(c,a,kind)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,`incoming-death-${kind}:${a}`));
  function recordDeathEvidence(c,a,kind,{check,readEvidence,sourceAuthority}){return tx(check,()=>{
    if(typeof readEvidence!=='function'||typeof sourceAuthority?.inspectReference!=='function')throw new Error('Native private death evidence readers required');
    const cause=damageEvent(c,a),eligibility=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,`incoming-death:${a}`)),state=readPcDefenses(c,cause?.attack?.actorId);
    if(eligibility?.status!=='awaiting_owner'||cause?.outcome?.deathChoiceRequired!==true||cause.outcome.effectsCommitted!==true||eligibility.causeRef!==cause.id||!state||state.hp.current!==state.hp.max||JSON.stringify(state)!==JSON.stringify(cause.after))throw new Error('Current native final-HP death cause required');
    if(!peerDeathReady(c,a))throw Error('Pending peer damage must settle before attacker death move');
    const e=structuredClone(readEvidence(c,a));
    if(e?.kind!==`incoming_death_${kind}`||e.campaignId!==c||e.sceneId!==eligibility.sceneId||e.actorId!==eligibility.actorId||e.ownerUserId!==eligibility.ownerUserId||e.controlRevision!==eligibility.controlRevision||e.requestRef!==eligibility.id||e.eligibilityHash!==hash(eligibility)||e.resourceRevision!==state.revision
      ||!['id','sourceRef','sourceRevision'].every(k=>id(e[k]))||typeof e.actorSnapshotHash!=='string'||!/^[a-f0-9]{64}$/.test(e.actorSnapshotHash)||!Number.isSafeInteger(e.sequence)||e.sequence<1)throw new Error('Exact current affected-owner death evidence required');
    const inspect=()=>{const p=sourceAuthority.inspectReference(e.sourceRef,e.sourceRevision);if(p.campaign!==c||p.scene!==e.sceneId||p.principal!==e.ownerUserId||!p.actors.includes(e.actorId)||!Array.isArray(p.recipients)||p.recipients.length!==1||p.recipients[0]!==e.ownerUserId)throw new Error('Private affected-owner death source required');};inspect();
    if(Object.hasOwn(e,'hopeSpent')&&(kind!=='choice'||e.move!=='risk_it_all'||!Number.isSafeInteger(e.hopeSpent)||e.hopeSpent<1||e.hopeSpent>6))throw Error('Exact owner-selected death Hope expenditure required');
    if(kind==='choice'){
      const review=deathEvent(c,a,'review');
      if(!review||e.reviewRef!==review.evidence.id||e.sequence<=review.evidence.sequence||e.actorSnapshotHash!==review.evidence.actorSnapshotHash||!['risk_it_all','avoid_death','blaze_of_glory'].includes(e.move))throw new Error('Privately reviewed ordered owner death choice required');
      const p=sourceAuthority.inspectReference(review.evidence.sourceRef,review.evidence.sourceRevision);if(p.campaign!==c||p.scene!==e.sceneId||p.principal!==e.ownerUserId||!p.actors.includes(e.actorId)||p.recipients?.length!==1||p.recipients[0]!==e.ownerUserId)throw new Error('Current private death review source required');
    }
    const old=deathEvent(c,a,kind);if(old){if(JSON.stringify(old.evidence)!==JSON.stringify(e))throw new Error('Immutable owner death evidence conflict');return old;}
    const receipt={id:`incoming-death-${kind}:${a}`,status:kind==='review'?'reviewed':'choice_saved',requestRef:eligibility.id,causeRef:cause.id,evidence:e,effectsCommitted:false};
    if(JSON.stringify(readEvidence(c,a))!==JSON.stringify(e))throw new Error('Owner death evidence changed');inspect();
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));return receipt;
  });}
  const pcLife=createPcLifeState({db,tx,readPcDefenses,readHope,damageEvent,deathEvent,peerDeathReady,afterDeathResolved:completeMixedPeerDeath});
  // SRD p. 53: recovery can restore standing without clearing HP (Avoid
  // Death long rest, or Risk It All allocation to Stress). A previous
  // recovered marker alone does not resolve a newer final-HP cause.
  function standingFullHpReady(c,a){
    const state=pcLife.readPcLife(c,a),life=state?.life,request=life?.deathState?.request;
    if(!ordinaryPcLifeReady(life)||life.deathState?.status!=='recovered'||!id(request)||!request.startsWith('incoming-death:')||state.defenses.hp.current!==state.defenses.hp.max)return false;
    const eligible=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND source LIKE 'incoming-death:%' AND json_extract(data,'$.actorId')=?").all(c,a);
    // A surviving final-HP cause must not disappear from the eligibility
    // scan when its corresponding owner-decision record is missing.
    const causes=db.prepare("SELECT source FROM vk3_action_events WHERE campaign=? AND source LIKE 'incoming-damage:%' AND json_extract(data,'$.attack.actorId')=? AND json_extract(data,'$.outcome.deathChoiceRequired')=1").all(c,a);
    const refs=new Set(eligible.map(row=>row.source.slice('incoming-death:'.length)));
    if(causes.length!==eligible.length||causes.some(row=>!refs.has(row.source.slice('incoming-damage:'.length))))return false;
    let recovered=false;
    for(const row of eligible){
      const e=JSON.parse(row.data),ref=row.source.slice('incoming-death:'.length),cause=damageEvent(c,ref),outcome=pcLife.readIncomingDeathOutcome(c,ref);
      const attack=cause?.attack;
      if(cause?.id!=='incoming-damage:'+ref||cause.id!==e.causeRef||cause.outcome?.deathChoiceRequired!==true||cause.outcome.effectsCommitted!==true||attack?.campaignId!==c||attack.actorId!==a||['sceneId','ownerUserId','controlRevision','sourceRef','sourceRevision'].some(k=>attack[k]!==e[k]))return false;
      if(e.id!==row.source||e.campaignId!==c||e.actorId!==a||e.status!=='awaiting_owner'||outcome?.status!=='resolved'||outcome.effectsCommitted!==true||outcome.requestRef!==e.id||outcome.causeRef!==e.causeRef||outcome.after?.life?.actorId!==a||outcome.after.life.ownerUserId!==e.ownerUserId||outcome.after.life.controlRevision!==e.controlRevision)return false;
      if(e.id===request){
        // Current lifecycle is canonical, written by native recovery, not a
        // character import or caller flag. Match its original death ancestry.
        recovered=e.ownerUserId===life.ownerUserId&&e.controlRevision===life.controlRevision&&outcome.after.life.status==='active'&&outcome.after.life.deathState?.request===request&&['unconscious','recovered'].includes(outcome.after.life.deathState.status);
      }
    }
    return recovered;
  }
  const encounters=rulesEnabled?createEncounterState({db,tx,standingFullHpReady,readReactionEffect:(c,ref)=>groupReactions.readGroupReactionEffect(c,ref)}):null;
  const targeting=rulesEnabled?createTargetingState({db,tx,encounter:encounters}):null;
  const domainDamage=rulesEnabled?createDomainDamage({db,tx,encounter:encounters,targeting}):null;
  const featureUsage=rulesEnabled?createFeatureUsage({db,tx,encounter:encounters,targeting,readPcLife:pcLife.readPcLife,standingFullHpReady,readAction:read,previewDamage:domainDamage.capture,previewMovement:(r,o,q,projectedRanges)=>internalMovement(r,moveOptions(o),true,{requestRef:q,sideEffect:true,projectedRanges,replacedRequests:featureMovementPredecessors(r.campaignId,q)})}):null;
  const traitConsumables=rulesEnabled?createTraitConsumableBonuses(db):null;
  // SRD p. 53: a prior recovery does not resolve a later final-HP
  // decision. Check before a new ordinary entropy claim, not on saved replay.
  function checkRecoveredOwnerDraw(c,r){
    const pc=pcLife.readPcLife(c,r.actorId);
    if(pc?.life?.deathState?.status==='recovered'&&pc.defenses.hp.current===pc.defenses.hp.max&&!standingFullHpReady(c,r.actorId))throw Error('Current owner roll lifecycle requires native recovery');
  }
  const nativeRolls=rulesEnabled?createRollStore({db,transact:tx,...featureUsage.hooks,allowProspectiveRequest:r=>ownerActionPlans?.allowRequest(r)===true,authorizeReview:(c,q,choice)=>ownerActionPlans?.authorizeReview(c,q,choice)===true,checkNativeFeature:(c,q)=>{featureUsage.hooks.checkNativeFeature(c,q);ownerActionPlans?.validateCurrent(c,q);},beforeNativeDraw:(c,q,r,a,b)=>{checkRecoveredOwnerDraw(c,r);featureUsage.hooks.beforeNativeDraw(c,q,r,a,b);ownerActionPlans?.beforeDraw(c,q,r,a,b);traitConsumables.claim(c,r,a);},beforeManualRoll:(c,q)=>{featureUsage.hooks.beforeManualRoll(c,q);if(ownerActionPlans?.readBinding(c,q))throw Error('Planned owner actions require native claimed entropy');traitConsumables.requireNative(nativeRolls.readRequest(c,q));},checkUncancelled:(c,q)=>{if(read(c,q)?.status==='cancelled')throw new Error('Native action is cancelled; no roll or notice permitted');}}):null;
  // SRD 2.0 p. 60: success recovery is bound to the exact native attack plan
  // and its durable damage entropy claim, not an arbitrary action proposal.
  const plannedAuthority=Symbol('planned-action-settlement');
  const readSuccessRecovery=(c,q)=>{
   const p=ownerActionPlans?.readNativeOwnerActionPlanForRequest(c,q),request=p?.input?.effect?.kind==='attack'?p.input.effect.request:null;
   const effective=request&&postHitCostOption(p)?postHitAttackRequest(p,nativeRolls.readReviewNotice(c,q,'success_cost'),nativeRolls.readReviewChoice(c,q,'success_cost'),nativeRolls.readOriginalRoll(c,q)):request;
   const recovery=effective?pcAttack.successRecoveryTerms(c,q,effective):null;
   if(!recovery)return null;
   const claim=pcAttack.readPcAttackDamageClaim(c,q);
   return {...recovery,claimed:claim?.status==='claimed'&&claim.requestHash===hash(effective)&&hash(claim.successRecovery)===hash(recovery.rule)&&hash(claim.recoveryTrigger??null)===hash(recovery.trigger??null)&&hash(claim.recoveryReview??null)===hash(recovery.review??null),claimRef:claim?.id??null};
  };
  // SRD 2.0 p. 69: reuse the exact equipped, bound attack plan even on a miss.
    const readFearHope=(c,q)=>{
      const p=ownerActionPlans?.readNativeOwnerActionPlanForRequest(c,q),request=p?.input?.effect?.kind==='attack'?p.input.effect.request:null;
      const rule=p?.fearHope;
      return request&&rule?{amount:rule.amount,planHash:hash(p),weaponHash:rule.weaponHash}:null;
    };
    // SRD pp. 62-64: conditional Hope costs use the exact owner plan and
    // already-claimed damage event, never a model-selected resource patch.
    const readSuccessHopeCost=(c,q)=>{
      const p=ownerActionPlans?.readNativeOwnerActionPlanForRequest(c,q),request=p?.input?.effect?.kind==='attack'?p.input.effect.request:null;
      if(!request||!p.successHopeCost)return null;
      const effective=postHitCostOption(p)?postHitAttackRequest(p,nativeRolls.readReviewNotice(c,q,'success_cost'),nativeRolls.readReviewChoice(c,q,'success_cost'),nativeRolls.readOriginalRoll(c,q)):request;
      if(!postHitCostSelected(p,effective,'hope'))return null;
      const claim=pcAttack.readPcAttackDamageClaim(c,q);
      const rule=selectedHitResourceCost(p,effective,'hope');return {rule,claimed:claim?.status==='claimed'&&claim.requestHash===hash(effective)&&hash(claim.successHopeCost)===hash(rule),claimRef:claim?.id??null};
    };
    // SRD pp. 66-69: voluntary damage modifiers use the same claimed cost authority.
    const readSuccessStressCost=(c,q)=>{
      const p=ownerActionPlans?.readNativeOwnerActionPlanForRequest(c,q),request=p?.input?.effect?.kind==='attack'?p.input.effect.request:null;
      if(!request||!p.successStressCost)return null;
      const effective=postHitCostOption(p)?postHitAttackRequest(p,nativeRolls.readReviewNotice(c,q,'success_cost'),nativeRolls.readReviewChoice(c,q,'success_cost'),nativeRolls.readOriginalRoll(c,q)):request;
      if(!postHitCostSelected(p,effective,'stress'))return null;
      const claim=pcAttack.readPcAttackDamageClaim(c,q);
      return {rule:p.successStressCost,claimed:claim?.status==='claimed'&&claim.requestHash===hash(effective)&&hash(claim.successStressCost)===hash(p.successStressCost),claimRef:claim?.id??null};
    };
    // SRD p. 73: Bloodthirsty shares the ordinary critical settlement, with
    // the exact equipped source and actual Melee target bound by the attack plan.
    const readCriticalHpRecovery=(c,q)=>{
      const p=ownerActionPlans?.readNativeOwnerActionPlanForRequest(c,q);
      if(!p?.criticalHpRecovery)return null;
      const request=postHitCostOption(p)?postHitAttackRequest(p,nativeRolls.readReviewNotice(c,q,'success_cost'),nativeRolls.readReviewChoice(c,q,'success_cost'),nativeRolls.readOriginalRoll(c,q)):p.input.effect.request;
      if(!request||request.peerTargetRef)return null;
      const claim=pcAttack.readPcAttackDamageClaim(c,q);
      return {rule:p.criticalHpRecovery,claimed:claim?.status==='claimed'&&claim.requestHash===hash(request)&&hash(claim.criticalHpRecovery)===hash(p.criticalHpRecovery),claimRef:claim?.id??null};
    };
    const actionRolls=rulesEnabled?createActionRollSettlement({db,tx,readPcLife:pcLife.readPcLife,standingFullHpReady,rollStore:nativeRolls,readSuccessRecovery,readCriticalHpRecovery,readFearHope,readSuccessHopeCost,readSuccessStressCost,readSuppressPlayerGains:(c,q)=>hostileAttackPlan(ownerActionPlans?.readNativeOwnerActionPlanForRequest(c,q)),plannedAuthority}):null;
  const featureConditions=rulesEnabled?createFeatureConditions({db,tx,featureUsage,rollStore:nativeRolls,actionRolls,readAction:read,domainDamage,commitMovement:(r,o,ctx)=>internalMovement(r,moveOptions(o),false,{...ctx,replacedRequests:featureMovementPredecessors(r.campaignId,ctx.requestRef)})}):null;
  const nativeFear=rulesEnabled?createFearReservations({db,tx,...featureConditions.hooks,readFeatureReserved:c=>groupReactionReservedFear(db,c)}):null;
  // SRD 2.0 USING FEAR: one Fear per PC in the reviewed campaign roster, cap 12.
  // A fixed authenticated setup receipt defines membership. Later sessions,
  // attendance, character admissions and rest cannot refill this pool.
  const rosterFearSource=(c,reviewed)=>{
    const r=reviewed?.record;if(r?.campaignId!==c||!validRosterMembers(r.members)||!digest(r.campaignRevision)||!digest(reviewed.receiptHash))throw Error('Complete GM-reviewed native campaign roster required for Fear');
    return {campaignId:c,campaignRevision:r.campaignRevision,rule:campaignRosterRule,members:r.members,amount:Math.min(12,r.members.length),campaignRosterReceiptHash:reviewed.receiptHash};
  };
  function ensureCampaignFear(c,{readCampaign,campaignRepository=null,campaignRosterStore=null,check}){
    const native=campaignRepository!==null||campaignRosterStore!==null;
    if(!nativeFear||!id(c)||typeof check!=='function'||native&&(!isCurrentNativeCampaignRepository(campaignRepository)||!isCurrentNativeSceneStore(campaignRosterStore))||!native&&typeof readCampaign!=='function')throw new Error('Current native campaign Fear source required');
    check();
    const existing=db.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get(c);
    const committed=()=>rosterFearSource(c,campaignRosterStore.readCampaignRoster(c));
    if(existing){
      if(native){
        const receipt=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'campaign-fear-bootstrap')),source=committed();
        if(receipt?.kind!=='native_campaign_fear_bootstrap'||receipt.effectsCommitted!==true||receipt.sourceHash!==hash(source)||hash(receipt.source)!==hash(source))throw Error('Exact native campaign Fear initialization receipt required');
      }
      return nativeFear.readPool(c);
    }
    const capture=()=>{
      if(native){
        const source=committed(),review=captureCampaignRoster(campaignRepository,c,source.members.map(p=>p.actorId));
        if(review.campaignRevision!==source.campaignRevision||hash(review.members)!==hash(source.members))throw Error('Reviewed campaign roster source changed');
        return source;
      }
      const r=readCampaign(c);if(r?.guild_id!==c||!Number.isSafeInteger(r.fear)||r.fear<0||r.fear>12)throw new Error('Saved campaign Fear balance required; no default balance');return {campaignId:c,amount:r.fear};
    };
    const source=capture(),fingerprint=hash(source),current=()=>{check();if(hash(capture())!==fingerprint)throw new Error('Saved campaign Fear balance changed');};
    return tx(current,()=>{
      if(db.prepare('SELECT 1 FROM vk3_fear_pool WHERE campaign=?').get(c))throw new Error('Native Fear initialization changed');
      if(db.prepare('SELECT 1 FROM vk3_fear_reservations WHERE campaign=? LIMIT 1').get(c)||db.prepare("SELECT 1 FROM vk3_roll_events WHERE campaign=? AND kind IN ('native_draw','roll') LIMIT 1").get(c)||db.prepare("SELECT 1 FROM vk3_action_events WHERE campaign=? AND (source='campaign-fear-bootstrap' OR json_extract(data,'$.kind')='action_roll_metacurrency') LIMIT 1").get(c))throw new Error('Missing existing native Fear pool requires reconciliation');
      nativeFear.initialize(c,source.amount,{check:current});
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,'campaign-fear-bootstrap',JSON.stringify({kind:'native_campaign_fear_bootstrap',source,sourceHash:fingerprint,effectsCommitted:true}));
      return nativeFear.readPool(c);
    });
  }
  const groupReactions=rulesEnabled?createGroupReactionPlans({db,tx,encounter:encounters,targeting,readPcLife:pcLife.readPcLife,readFearPool:nativeFear.readPool,readAction:read,rollStore:nativeRolls,actionRolls,featureConditions:featureConditions.api,readOwnerActionIntrinsic:(c,q)=>ownerActionPlans.readNativeOwnerActionIntrinsic(c,q),recordFinalHpEligibility,readDeathOutcome:pcLife.readIncomingDeathOutcome,traitConsumables}):null;
  const {resolveMovement:internalMovement,resolveAreaMovement:internalAreaMovement,resolveNpcAttackMovement,resolveNpcClearMovement,previewEffectMovement:internalEffectMovement,recordEffectMovement:internalRecordEffectMovement,...encounterApi}=encounters??{};
  const {resolvePlannedCondition:internalClear,recordIncomingWeaponCondition:internalWeaponCondition,...groupApi}=groupReactions??{};
  const domainLoadout=rulesEnabled?createDomainLoadout({db}):null;
  const weaponCoatings=rulesEnabled?createWeaponConsumableDamage(db):null;
  const goldWallet=rulesEnabled?createGoldWallet(db):null;
  const goldTransfer=rulesEnabled?createGoldTransfer({db,tx,wallet:goldWallet,readPcLife:pcLife.readPcLife,ownerBusy:encounters.readOwnerSpotlightBusy}):{};
  const {settleThrow,previewRestInventory,settleRestInventory,...equipment}=rulesEnabled?createWeaponInventory({db,tx,readPcLife:pcLife.readPcLife,standingFullHpReady,ownerBusy:encounters.readOwnerSpotlightBusy,traitConsumables,weaponCoatings,goldWallet,domainLoadout}):{};
  const recoveredPlanAuthority=Symbol('recovered plan preparation');let recoveredPlanDraft=null;
  const pcAttack=rulesEnabled?createPcAttack({db,tx,readRecoveredPlanModifier,encounter:encounters,weaponCoatings,goldWallet,readPcLife:pcLife.readPcLife,inspectAttackTarget:targeting.inspectTarget,inspectPcTarget:targeting.inspectPcTarget,inspectPcTargetAfterApproach:targeting.inspectPcTargetAfterApproach,readNativePcReactionConditionWindow:groupReactions.readNativePcReactionConditionWindow,describeAttackTargets:targeting.describeTargets,readNativeNpcConditionWindow:featureConditions.api.readNativeNpcConditionWindow,recordAttackConditions:featureConditions.hooks.recordAttackConditions,verifyAttackConditions:featureConditions.hooks.verifyAttackConditions,readReviewChoice:nativeRolls.readReviewChoice,readReviewNotice:nativeRolls.readReviewNotice,readOriginalRoll:nativeRolls.readOriginalRoll}):null;
  const partyAdvancement=rulesEnabled?createPartyAdvancement({db,tx,readPcLife:pcLife.readPcLife,ownerBusy:encounters.readOwnerSpotlightBusy,readEncounter:encounters.readEncounter,domainLoadout,projectInventory:equipment.projectWeaponInventory,previewAdvancementInventory:equipment.previewAdvancementInventory,settleAdvancementInventory:equipment.settleAdvancementInventory}):{};
  const {projectRolls,...partyRest}=rulesEnabled?createPartyRest({db,tx,readPcLife:pcLife.readPcLife,readFearPool:nativeFear.readPool,ownerBusy:encounters.readOwnerSpotlightBusy,readEncounter:encounters.readEncounter,readDeathOutcome:pcLife.readIncomingDeathOutcome,domainLoadout,previewRestInventory,settleRestInventory,readRestTimedBonuses:traitConsumables.restTimedBonuses}):{};
  const moveOptions=o=>({...o,readPcLife:pcLife.readPcLife,readNativePcReactionConditionWindow:groupReactions.readNativePcReactionConditionWindow});
  const ownerActionPlans=rulesEnabled?createOwnerActionRollPlans({db,tx,verifyRecoveredEntropy,rollStore:nativeRolls,standingFullHpReady,readAction:read,transition,prepareRequest:prepareOwnerRollAction,withdrawOwnerRoll,commitActionRoll:(input,options)=>actionRolls.commitActionRoll(input,{...options,authority:plannedAuthority}),readEncounter:encounters.readEncounter,inspectPass:(c,q,o)=>rules.inspectGmRollPass(c,q,o),readPcLife:pcLife.readPcLife,inspectPostHitInterruption,readNativeWindow:groupReactions.readNativePcReactionConditionWindow,inspectDeliveredCondition:inspectPcConditionDelivery,previewMovement:(r,o,q,clear,projectedRanges)=>internalMovement(r,moveOptions(o),true,q||clear||projectedRanges?{requestRef:q,projectedClear:clear,projectedRanges}:null),previewClear:(r,o,q)=>internalClear(r,o,true,q?{requestRef:q}:null),commitMovement:(r,o,ctx)=>internalMovement(r,moveOptions(o),false,ctx),commitClear:(r,o,ctx)=>internalClear(r,o,false,ctx),pcAttack,projectRolls,successStress:createSuccessStressSettlement({db,readPcLife:pcLife.readPcLife,recordFinalHpEligibility}),settleThrow,readThrow:equipment.readThrow,readTraitConsumableModifier:traitConsumables.modifier}):null;
  const {allowRequest,validateCurrent,beforeDraw,authorizeReview,readBinding:readOwnerActionBinding,...ownerActionApi}=ownerActionPlans??{};
  const npcMoveOptions=o=>({...o,readFearPool:nativeFear.readPool,readNativeNpcConditionWindow:featureConditions.api.readNativeNpcConditionWindow});
  // SRD 2.0 pp. 48, 51: an adversary can move within Close in its
  // existing action; retain the plan across private defense and damage choices.
  const postAttackKey=q=>'npc-post-attack-plan:'+hash(q);
  const readPostAttackPlan=(c,q)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,postAttackKey(q)));
  function stageNpcAttackMovement(gm,attack,movement,options,{compile,reserve,expectedCandidateHash=null,timing='before'}){
    if(!['before','after'].includes(timing))throw Error('Exact combined NPC movement timing required');
    const {campaignId:c,requestRef:q,npcId,actorId}=attack;
    const s=gm.scene,check=options.check;
    if(movement.id!==q||movement.campaignId!==c||movement.sceneId!==s||movement.npcId!==npcId||movement.actorId!==actorId||movement.gmSourceRef!==gm.id||movement.gmSourceRevision!==gm.revision)throw Error('Exact movement and attack binding required');
    // Run the same authority and candidate readers for preview and execution.
    // Preview rolls back the local writes before returning any terms.
    const preview={};
    let candidate;
    try{
      return tx(check,()=>{
        const existing=rules.readNpcSpotlightAnchor(c,q);
        if(existing){
          const receipt=timing==='after'?readPostAttackPlan(c,q):encounters.readNpcSpotlightMovement(c,q);
          if(!reserve||receipt?.attackRef!==q||receipt.requestHash!==hash(movement)||!nativeFear.read(c,q))throw Error('Combined NPC attack requires reconciliation');
          return null;
        }
        const access=encounters.inspectEncounterAttackAccess(c,s,npcId,actorId,options);
        if(access.availability!=='available')throw Error('Current NPC attack access required before approach');
        if(timing==='after'){
          // Same movement validator in preview, before the attack reserves Fear.
          resolveNpcAttackMovement(movement,npcMoveOptions(options),q,'before',true);
          const plan={id:postAttackKey(q),kind:'native_npc_post_attack_plan',campaignId:c,attackRef:q,request:structuredClone(movement),requestHash:hash(movement),effectsCommitted:false};
          db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,plan.id,JSON.stringify(plan));
        }else{
          resolveNpcAttackMovement(movement,{...npcMoveOptions(options),freeGmMove:!!attack.rollMoveRef},q);
          encounters.recordEncounterAttackAccess({id:q,campaignId:c,sceneId:s,npcId,actorId,availability:'available',expectedRevision:access.revision,sourceRef:gm.id,sourceRevision:gm.revision},options);
        }
        rules.recordNpcSpotlightAttack(gm,attack,options);
        candidate=compile(c,q);
        if(!reserve){check();throw preview;}
        if(hash(candidate)!==expectedCandidateHash)throw Error('Selected moving NPC attack changed');
        reserve(c,q,{check});
        return candidate;
      });
    }catch(error){if(error===preview)return candidate;throw error;}
  }
  // SRD 2.0 p. 51; Veiled City MULTIPLAYER_GM_RULES.md sections 2, 5:
  // no relocation until the attack's actual terminal owner choices are saved.
  // House ADVERSARY_COMPENDIUM.md / Drag Down; SRD pp. 48-49,51-52,90,94.
  // Retain a successful attack's actual geometry until its source-owned
  // immediate reaction opportunity has an exact terminal decision.
  const attackReactionHoldKey=q=>'npc-post-attack-reaction-hold:'+hash(q);
  const attackReactionResolutionKey=q=>'npc-post-attack-reaction-resolution:'+hash(q);
  const attackEvent=(c,ref)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
  const readNpcPostAttackReactionHold=(c,q)=>attackEvent(c,attackReactionHoldKey(q));
  // An ordinary interruption must not release, replace or withdraw the
  // owner's unrolled action before its source-triggered hit reactions end.
  // Read the same terminal ancestry used by the post-attack travel slice.
  const interruptedRequestHash=r=>r?hash({...r,status:'awaiting_notice'}):null;
  function capturePostHitResolution(c,q,hold,hit,knowledgeStore){
      const rules=postHitReactionRules(hold.profileRef,hold.profileHash),decisions=[];
      for(const item of hold.rules){
        const rule=rules.find(v=>v.feature===item.feature);
        if(!rule||item.ruleHash!==hash(rule))throw Error('Held post-hit rule changed');
        const parent=postHitReactionKey({attackRef:q,feature:item.feature}),ref=parent+':selection',claim=knowledgeStore?.proposal(c,ref+':claim'),decision=knowledgeStore?.proposal(c,ref);
        if(!claim||!decision)return null;
        if(claim.kind!=='native_post_hit_opportunity'||claim.requestRef!==q||claim.sourceRef!==hitNarrative(hit).sourceRef||claim.sourceRevision!==hitNarrative(hit).sourceRevision||decision.kind!=='native_post_hit_selection'||decision.requestRef!==q||decision.evidenceHash!==claim.evidenceHash)throw Error('Exact recorded post-hit decision required');
        const trigger=groupReactions.readGroupReactionTrigger(c,parent);
        if(decision.decision==='pass'){
          if(decision.input!==null||decision.previewHash!==null||trigger)throw Error('Exact unspent post-hit decline required');
          decisions.push({feature:item.feature,decisionHash:hash(decision),terminalRef:null,terminalHash:null});
        }else{
          if(decision.decision!=='activate'||decision.input?.attackRef!==q||decision.input.feature!==item.feature||!trigger)return null;
          const groupPlan=groupReactions.readGroupReactionPlan(c,parent),terminal=groupReactions.readGroupReactionCompletion(c,parent);
          if(!terminal)return null;
          if(!trigger.postHit||trigger.request.attackRef!==q||hash(groupPlan?.request.postHit)!==hash(decision.input)||trigger.planHash!==hash(groupPlan)||terminal.postHit!==true||hash(terminal.parentBefore)!==hash(hit)||terminal.allActionConsequencesCommitted!==true)throw Error('Exact completed post-hit reaction required');
          decisions.push({feature:item.feature,decisionHash:hash(decision),terminalRef:terminal.id,terminalHash:hash(terminal)});
        }
      }
      return {id:attackReactionResolutionKey(q),kind:'native_npc_post_attack_reaction_resolution',campaignId:c,requestRef:q,holdHash:hash(hold),decisions};
  }
  function inspectPostHitInterruption(c,q,knowledgeStore){
    const hold=readNpcPostAttackReactionHold(c,q),r=nativeRolls.readRequest(c,q);
    const resolution=attackEvent(c,attackReactionResolutionKey(q));
    if(!hold||!r){
      // Absence of a reaction is valid for historical ordinary actions.
      // Orphaned native receipts are not evidence of an explicit decline.
      const orphanTrigger=r&&db.prepare("SELECT 1 FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_group_reaction_trigger' AND json_extract(data,'$.postHit')=1 AND json_extract(data,'$.request.attackRef')=? LIMIT 1").get(c,q);
      if(hold||resolution||orphanTrigger)throw Error('Exact interrupted post-hit ancestry required');
      return null;
    }
    const hit=readCompletedHit(db,c,q),t=hit.reservation.incoming.terms,position=ref=>db.prepare('SELECT rowid FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref)?.rowid;
    if(hold.interruptedOwnerRoll!==true||hold.kind!=='native_npc_post_attack_reaction_hold'||hold.id!==attackReactionHoldKey(q)||hold.campaignId!==c||hold.requestRef!==q||hold.planHash!==hash(null)||hold.hitHash!==hash(hit)||hold.completionHash!==hash(hit.reservation.completion)||hold.profileHash!==t.statblockRevision||hold.ownerRequestHash!==interruptedRequestHash(r)||!Array.isArray(hold.rules)||!hold.rules.length||r.actorId!==t.actorId||r.ownerUserId!==t.ownerUserId||r.controlRevision!==t.controlRevision||r.sceneId!==t.sceneId)throw Error('Exact held interrupted reaction opportunity required');
    if(!resolution)throw Error('Immediate post-hit reaction remains unresolved');
    const expected=capturePostHitResolution(c,q,hold,hit,knowledgeStore);
    if(!expected||hash(resolution)!==hash(expected)||!(position(hold.id)<position(resolution.id))||resolution.decisions.some(v=>v.terminalRef&&!(position(hold.id)<position(v.terminalRef)&&position(v.terminalRef)<position(resolution.id))))throw Error('Exact interrupted post-hit terminal required');
    return resolution;
  }
  function postAttackTravelTerminalReceipt(c,q,plan,completion,resolution,move){
    return {id:'npc-post-attack-terminal:'+hash(q),kind:'native_npc_post_attack_terminal',campaignId:c,requestRef:q,planHash:hash(plan),completionHash:hash(completion),...(resolution?{reactionResolutionRef:resolution.id,reactionResolutionHash:hash(resolution)}:{}),movementRef:move?.id??null,movementHash:move?hash(move):null,band:move?plan.request.band:null,reason:move?null:completion.deathOutcomeRef?'death_outcome_requires_fresh_adjudication':'current_movement_authority_changed',effectsCommitted:!!move};
  }
  function settleNpcPostAttackMovement(c,q,o,staleNarrative=false){
    const plan=readPostAttackPlan(c,q);
    if(!plan)return null;
    const check=o.check,terminalKey='npc-post-attack-terminal:'+hash(q);
    return tx(check,()=>{
      const prior=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,terminalKey));
      const reservation=nativeFear.read(c,q),completion=reservation?.completion;
      if(plan.kind!=='native_npc_post_attack_plan'||plan.attackRef!==q||plan.campaignId!==c||plan.requestHash!==hash(plan.request)||reservation?.status!=='completed'||!completion)throw Error('Exact terminal NPC attack plan required');
      const hold=readNpcPostAttackReactionHold(c,q),resolution=attackEvent(c,attackReactionResolutionKey(q));
      if(hold&&(hold.kind!=='native_npc_post_attack_reaction_hold'||hold.campaignId!==c||hold.requestRef!==q||hold.planHash!==hash(plan)||hold.completionHash!==hash(completion)||resolution?.kind!=='native_npc_post_attack_reaction_resolution'||resolution.campaignId!==c||resolution.requestRef!==q||resolution.holdHash!==hash(hold)))throw Error('Exact terminal post-hit reaction decision required');
      if(prior){
        const move=encounters.readNpcSpotlightMovement(c,q),position=ref=>db.prepare('SELECT rowid FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref)?.rowid;
        if(plan.id!==postAttackKey(q)||!hold&&resolution||
         !(position(plan.id)<position(terminalKey))||
         hold&&(!(position(plan.id)<position(hold.id)&&position(hold.id)<position(resolution.id)&&position(resolution.id)<position(terminalKey))||!Array.isArray(resolution.decisions)||resolution.decisions.some(v=>v.terminalRef&&(hash(attackEvent(c,v.terminalRef))!==v.terminalHash||!(position(hold.id)<position(v.terminalRef)&&position(v.terminalRef)<position(resolution.id)))))||
         move&&(completion.deathOutcomeRef||move.kind!=='native_npc_spotlight_movement'||move.campaignId!==c||move.attackRef!==q||move.timing!=='after'||move.effectsCommitted!==true||move.requestHash!==plan.requestHash||hash(move.request)!==plan.requestHash||move.completion?.planRef!==plan.id||move.completion.planHash!==hash(plan)||move.completion.completionHash!==hash(completion)||(hold?move.completion.reactionResolutionRef!==resolution.id||move.completion.reactionResolutionHash!==hash(resolution):!!move.completion.reactionResolutionRef)||!(position(hold?resolution.id:plan.id)<position(move.id)&&position(move.id)<position(terminalKey)))||
         hash(prior)!==hash(postAttackTravelTerminalReceipt(c,q,plan,completion,resolution,move)))throw Error('Post-attack movement terminal receipt changed');
        return prior;
      }
      let move=null,reason=null;
      if(completion.deathOutcomeRef)reason='death_outcome_requires_fresh_adjudication';
      else if(staleNarrative)reason='current_movement_authority_changed';
      else{
        try{resolveNpcAttackMovement(plan.request,npcMoveOptions(o),q,'after',true);}
        catch{reason='current_movement_authority_changed';}
        if(!reason)move=resolveNpcAttackMovement(plan.request,npcMoveOptions(o),q,'after');
      }
      const receipt=postAttackTravelTerminalReceipt(c,q,plan,completion,resolution,move);
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,terminalKey,JSON.stringify(receipt));
      return receipt;
    });
  }
  // Complete the incoming action and its staged movement in one outer
  // transaction. Existing damage receipts are never rolled back or repeated.
  function completeNpcPostAttack(c,q,o,complete){
    return tx(o.check,()=>{
      const spot=rules.readNpcSpotlightAnchor(c,q),request=nativeRolls.readRequest(c,q),before=nativeFear.read(c,q),interrupted=!spot&&request&&nativeRolls.readFearHold(c,q);
      if(!spot&&(!interrupted||!['held','completed'].includes(interrupted.status)||interrupted.decisionRef!==before?.terms?.decisionRef))throw Error('Exact NPC spotlight or interrupted owner roll required');
      const completion=complete(),plan=readPostAttackPlan(c,q),terminal=attackEvent(c,'npc-post-attack-terminal:'+hash(q)),row=nativeFear.read(c,q),t=row?.incoming?.terms;
      if((plan||interrupted)&&!terminal&&row?.incoming?.result?.roll?.success===true&&!completion.deathOutcomeRef){
        let hold=readNpcPostAttackReactionHold(c,q);
        if(!hold&&(!interrupted||before.status!=='completed')){
          const npc=encounters.inspectEncounterNpc(c,t.sceneId,t.npcId,o),available=nativeFear.readPool(c).available;
          const candidates=npc.hp.current>0?postHitReactionRules(npc.profileRef,npc.profileHash).filter(rule=>rule.costs.every(cost=>cost.resource==='fear'&&available>=cost.amount)):[];
          if(candidates.length){
            const hit=readCompletedHit(db,c,q);
            hold={id:attackReactionHoldKey(q),kind:'native_npc_post_attack_reaction_hold',campaignId:c,requestRef:q,planHash:hash(plan),completionHash:hash(completion),hitHash:hash(hit),profileRef:npc.profileRef,profileHash:npc.profileHash,...(interrupted?{interruptedOwnerRoll:true,ownerRequestHash:interruptedRequestHash(request)}:{}),rules:candidates.map(rule=>({feature:rule.feature,ruleHash:hash(rule)})),effectsCommitted:false};
            db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,hold.id,JSON.stringify(hold));
          }
        }
        if(hold){
          if(interrupted&&attackEvent(c,attackReactionResolutionKey(q))){inspectPostHitInterruption(c,q,o.knowledgeStore);return {completion,follow:null};}
          return {completion,follow:{pendingReaction:true,effectsCommitted:false}};
        }
      }
      const follow=terminal&&readNpcPostAttackReactionHold(c,q)?settleNpcPostAttackAfterReactions(c,q,o):settleNpcPostAttackMovement(c,q,o);
      if(terminal&&!follow)throw Error('Exact terminal post-hit reaction decision required');
      return {completion,follow};
    });
  }
  // Compose the existing group-reaction terminal with the existing travel
  // terminal. No new owner roll, Fear payment or movement executor.
  function settleNpcPostAttackAfterReactions(c,q,o){
    const hold=readNpcPostAttackReactionHold(c,q);if(!hold)return null;
    return tx(o.check,()=>{
      const plan=readPostAttackPlan(c,q),hit=readCompletedHit(db,c,q),t=hit.reservation.incoming.terms;
      if(hold.kind!=='native_npc_post_attack_reaction_hold'||hold.id!==attackReactionHoldKey(q)||hold.campaignId!==c||hold.requestRef!==q||hold.planHash!==hash(plan)||hold.completionHash!==hash(hit.reservation.completion)||hold.hitHash!==hash(hit)||hold.profileHash!==t.statblockRevision||!Array.isArray(hold.rules)||!hold.rules.length)throw Error('Exact held post-hit opportunity required');
      const resolution=capturePostHitResolution(c,q,hold,hit,o.knowledgeStore);if(!resolution)return null;
      const prior=attackEvent(c,resolution.id);
      if(prior&&hash(prior)!==hash(resolution))throw Error('Post-hit reaction resolution changed');
      let staleNarrative=false;
      if(!prior){
        const told=hitNarrative(hit),source=o.sourceAuthority.inspectReference(told.sourceRef,told.sourceRevision),transport=o.readIncomingInteraction?.(hit.damage.ownerChoice.id);
        const latest=o.narrativeStore?.isLatestTurn(c,told.sourceRef,t.sceneId);
        // A later conversation cannot undo an exact completed reaction.
        // It also cannot authorize travel from obsolete fictional terms.
        // Only close a fully settled staged-travel parent without travel;
        // a stale unactivated/pass or ordinary interrupted action stays held.
        staleNarrative=latest===false&&!!plan&&hold.interruptedOwnerRoll!==true&&resolution.decisions.length>0&&resolution.decisions.every(v=>v.terminalRef&&v.terminalHash);
        if(!o.sourceAuthority.revalidate(source)||latest!==true&&!staleNarrative||source.campaign!==c||source.scene!==t.sceneId||source.principal!==t.ownerUserId||hash(source.actors)!==hash([t.actorId])||!source.recipients.includes(t.ownerUserId)||transport?.processing!=='committed'||transport.receipt?.hash!==hash(hit.damage))throw Error('Current private post-hit continuation source required');
        if(staleNarrative){
          const proof=readDeliveredNarrative(o.narrativeStore,c,told.sourceRef);
          if(proof.revision!==told.sourceRevision||proof.audience.scene!==t.sceneId||hash([...proof.audience.recipients].sort())!==hash([...source.recipients].sort()))throw Error('Exact delivered post-hit continuation source required');
        }
        db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,resolution.id,JSON.stringify(resolution));
      }
      if(hold.interruptedOwnerRoll===true){if(plan)throw Error('Ordinary interruption cannot own NPC travel');inspectPostHitInterruption(c,q,o.knowledgeStore);return {interruptionReactionResolved:true};}
      return settleNpcPostAttackMovement(c,q,o,staleNarrative);
    });
  }
  // SRD 2.0 pp. 51-52, 94; Veiled City ADVERSARY_COMPENDIUM.md:
  // immediate condition-cleared reactions precede accompanying travel.
  const clearTravelKey=q=>'npc-post-clear-plan:'+hash(q);
  const clearTravelTerminalKey=q=>'npc-post-clear-terminal:'+hash(q);
  const readClearTravel=(c,q)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,clearTravelKey(q)));
  const readClearTravelTerminal=(c,q)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,clearTravelTerminalKey(q)));
  function stageNpcClearMovement(clear,movement,o,preview=false,defer=false){
    const c=clear.campaignId,q=clear.id,check=o.check;
    if(['campaignId','sceneId','npcId','id','gmSourceRef','gmSourceRevision'].some(k=>clear[k]!==movement[k]))throw Error('Exact NPC clearance and movement binding required');
    const rollback={};let result;
    try{return tx(check,()=>{
      const previous=featureConditions.api.readNpcTemporaryConditionClear(c,q),plan=readClearTravel(c,q),moved=encounters.readNpcSpotlightMovement(c,q);
      if(plan){
        if(!previous||plan.kind!=='native_npc_post_clear_plan'||plan.campaignId!==c||plan.id!==clearTravelKey(q)||hash(clear)!==previous.requestHash||plan.clearRef!==previous.id||plan.clearHash!==hash(previous)||plan.requestHash!==hash(movement)||hash(plan.request)!==plan.requestHash)throw Error('Exact pending clearance travel required');
        return {clearance:previous,plan,movement:moved,terminal:readClearTravelTerminal(c,q)};
      }
      if(previous&&!moved)throw Error('A completed standalone clearance cannot acquire new movement');
      const cleared=rules.commitNpcTemporaryConditionClear(clear,o);
      if(preview||!defer||moved){
        result={clearance:cleared,movement:resolveNpcClearMovement(movement,npcMoveOptions(o),cleared.id)};
        if(preview)throw rollback;
        return result;
      }
      resolveNpcClearMovement(movement,npcMoveOptions(o),cleared.id,true);
      const staged={id:clearTravelKey(q),kind:'native_npc_post_clear_plan',campaignId:c,clearRef:cleared.id,clearHash:hash(cleared),request:structuredClone(movement),requestHash:hash(movement),effectsCommitted:false};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,staged.id,JSON.stringify(staged));
      return {clearance:cleared,plan:staged,movement:null,terminal:null};
    });}catch(error){if(error===rollback)return result;throw error;}
  }
  // The publication fields are a projection of the committed movement,
  // never independent authority carried by the saved terminal.
  function clearTravelTerminalReceipt(c,q,plan,clear,resolution,move){
    return {id:clearTravelTerminalKey(q),kind:'native_npc_post_clear_terminal',campaignId:c,requestRef:q,planHash:hash(plan),clearHash:hash(clear),resolutionRef:resolution.id,resolutionHash:hash(resolution),decisionHash:resolution.decisionHash,reactionRef:resolution.reactionRef,reactionHash:resolution.reactionHash,movementRef:move?.id??null,movementHash:move?hash(move):null,band:move?plan.request.band:null,reason:move?null:'current_movement_authority_changed',effectsCommitted:!!move};
  }
  function settleNpcClearMovement(c,q,source,o){
    return tx(o.check,()=>{
      const plan=readClearTravel(c,q),clear=featureConditions.api.readNpcTemporaryConditionClear(c,q),prior=readClearTravelTerminal(c,q);
      if(!plan||plan.kind!=='native_npc_post_clear_plan'||plan.campaignId!==c||plan.clearRef!==clear?.id||plan.clearHash!==hash(clear)||plan.requestHash!==hash(plan.request))throw Error('Exact staged clearance required');
      const move=encounters.readNpcSpotlightMovement(c,q);
      if(prior){
        const resolutionRef='npc-post-clear-resolution:'+hash(q),resolution=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,resolutionRef));
        const reaction=resolution?.reactionRef?decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,resolution.reactionRef)):null;
        const position=ref=>db.prepare('SELECT rowid FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref)?.rowid;
        if(plan.id!==clearTravelKey(q)||resolution?.kind!=='native_npc_post_clear_resolution'||resolution.campaignId!==c||resolution.requestRef!==q||resolution.id!==resolutionRef||resolution.planRef!==plan.id||resolution.planHash!==hash(plan)||resolution.clearHash!==hash(clear)||
         !(position(clear.id)<position(plan.id)&&position(plan.id)<position(resolution.id)&&position(resolution.id)<position(clearTravelTerminalKey(q)))||
         (resolution.reactionRef?reaction?.id!==resolution.reactionRef||hash(reaction)!==resolution.reactionHash||typeof resolution.move!=='string'||!resolution.move.startsWith('condition_reaction:')||reaction.reactionProof?.clearRef!==clear.id||reaction.reactionProof?.clearHash!==hash(clear)||reaction.reactionProof?.planRef!==plan.id||reaction.reactionProof?.planHash!==hash(plan)||!(position(plan.id)<position(reaction.id)&&position(reaction.id)<position(resolution.id)):resolution.reactionRef!==null||resolution.reactionHash!==null||resolution.move!=='pass')||
         (move&&(resolution.move!=='pass'||move.kind!=='native_npc_spotlight_movement'||move.campaignId!==c||move.clearRef!==clear.id||move.timing!=='after'||move.effectsCommitted!==true||move.requestHash!==plan.requestHash||hash(move.request)!==plan.requestHash||move.request.band!==plan.request.band||move.completion?.planRef!==plan.id||move.completion.planHash!==hash(plan)||move.completion.resolutionRef!==resolution.id||move.completion.resolutionHash!==hash(resolution)||!(position(resolution.id)<position(move.id)&&position(move.id)<position(clearTravelTerminalKey(q)))))||
         hash(prior)!==hash(clearTravelTerminalReceipt(c,q,plan,clear,resolution,move)))throw Error('Clearance continuation receipt changed');
        return prior;
      }
      if(move)throw Error('Clearance movement already settled without continuation');
      const origin='npc-spotlight:'+hash([c,source.id,source.revision]),attempt='npc-spotlight:'+hash([c,source.id,source.revision,clear.id]),store=o.knowledgeStore;
      const opening=store?.proposal(c,origin),original=store?.proposal(c,origin+':decision'),notice=store?.proposal(c,origin+':notice'),delivered=store?.proposal(c,origin+':notice:response'),op=store?.proposal(c,attempt),choice=store?.proposal(c,attempt+':decision');
      if(opening?.sourceRef!==source.id||opening.sourceRevision!==source.revision||opening.gmSourceRef!==clear.request.gmSourceRef||opening.gmSourceRevision!==clear.request.gmSourceRevision||original?.move!=='after_clear:'+clear.npcId+':'+clear.conditionRef+':'+plan.request.band||hash(original.input?.clearance)!==clear.requestHash||hash(Object.fromEntries(Object.entries(original.input).filter(([k])=>k!=='clearance')))!==plan.requestHash||notice?.receiptRef!==clear.id||notice.receiptHash!==hash(clear)||notice.planRef!==plan.id||notice.planHash!==hash(plan)||!delivered?.messageId||delivered.audienceFingerprint!==notice.audienceFingerprint||op?.sourceRef!==source.id||op.sourceRevision!==source.revision||choice?.sourceRef!==source.id)throw Error('Exact delivered clearance and reaction decision required');
      let reaction=null;
      if(choice.move==='pass'){
        // SRD pp. 51-52, 94: prove the current immediate-reaction opportunity
        // inside the dependent movement transaction, as for owner clearance.
        if(typeof o.verifyClearancePass!=='function')throw Error('Current immediate reaction discovery proof required');
        o.verifyClearancePass();
      }else{
        reaction=encounters.readNpcSpotlightMovement(c,choice.input?.id);
        const n=store.proposal(c,attempt+':notice'),d=store.proposal(c,attempt+':notice:response');
        if(!choice.move.startsWith('condition_reaction:')||reaction?.reactionProof?.clearRef!==clear.id||reaction.requestHash!==hash(choice.input)||n?.receiptRef!==reaction.id||n.receiptHash!==hash(reaction)||!d?.messageId||d.audienceFingerprint!==n.audienceFingerprint)throw Error('Exact completed immediate reaction required');
      }
      const resolution={id:'npc-post-clear-resolution:'+hash(q),kind:'native_npc_post_clear_resolution',campaignId:c,requestRef:q,planRef:plan.id,planHash:hash(plan),clearHash:hash(clear),decisionHash:hash(choice),move:choice.move,reactionRef:reaction?.id??null,reactionHash:reaction?hash(reaction):null};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,resolution.id,JSON.stringify(resolution));
      let next=null,reason=null;
      try{resolveNpcClearMovement(plan.request,npcMoveOptions(o),clear.id,true);}catch{reason='current_movement_authority_changed';}
      // The current condition reaction must change the tracked target pair.
      // Do not authorize a move over stale pre-reaction geometry.
      if(reaction&&!reason)throw Error('Immediate reaction did not invalidate staged clearance geometry');
      if(!reason)next=resolveNpcClearMovement(plan.request,npcMoveOptions(o),clear.id);
      const terminal=clearTravelTerminalReceipt(c,q,plan,clear,resolution,next);
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,terminal.id,JSON.stringify(terminal));return terminal;
    });
  }
  // Veiled City MULTIPLAYER_GM_RULES.md sections 6-7: check the
  // condition's actual source publication, not a synthetic delivery.
  function inspectPcConditionDelivery(c,condition,o){
    if(condition.origin==='incoming_weapon')return groupReactions.inspectIncomingWeaponConditionDelivery(c,condition.id,o)===true;
    return groupReactions.inspectGroupReactionOwnerPublication(c,condition.requestRef,'outcome',o)?.row?.status==='delivered';
  }
  const rules=rulesEnabled?{...ownerActionApi,readDomainDamage:domainDamage.readDamage,inspectPcConditionDelivery,readPeerHit,readPeerHits,readPeerHitCompletion,readPeerHitByAttackRef,readPeerHitForDeathCause,peerDeathReady,readPeerDamageDiceDefense,commitPeerDamageDiceDefense,previewPeerHitDamage:(c,q,ref,o)=>settlePeerHit(c,q,ref,o,true),commitPeerHitDamage:(c,q,ref,o)=>settlePeerHit(c,q,ref,o),readPcAttack:pcAttack.readPcAttack,readPcAttackCost:pcAttack.readPcAttackCost,previewPcAttack:pcAttack.previewPcAttack,inspectPeerPreAttackDefense:pcAttack.inspectPeerPreAttackDefense,inspectAggregatePeerPreAttackDefense:pcAttack.inspectAggregatePeerPreAttackDefense,readAggregatePeerPreAttackPayment:pcAttack.readAggregatePeerPreAttackPayment,prepareAggregatePeerPreAttackPlan,preparePeerPreAttackPlan,readPeerPreAttackPayment:pcAttack.readPeerPreAttackPayment,readLethalPeerWithdrawal,inspectLethalPeerWithdrawal,withdrawLethalPeerPreparation,readLethalPeerClosure,closeLethalPeerPreparation,inspectRecoveredLethalPeerPreparation,prepareRecoveredLethalPeerPlan,activateRecoveredLethalPeerPlan,inspectWeaponActivation:pcAttack.inspectWeaponActivation,readNativeOwnerActionRollBinding:readOwnerActionBinding,...encounterApi,previewNpcSpotlightMovement:(r,o)=>encounters.previewNpcSpotlightMovement(r,npcMoveOptions(o)),commitNpcSpotlightMovement:(r,o)=>encounters.commitNpcSpotlightMovement(r,npcMoveOptions(o)),readNativePcNoRoll,previewNativePcMovement:(r,o)=>internalMovement(r,{...o,readPcLife:pcLife.readPcLife,readNativePcReactionConditionWindow:groupReactions.readNativePcReactionConditionWindow},true),commitNativePcAreaMovement:(r,o)=>internalAreaMovement(r,{...o,readPcLife:pcLife.readPcLife,readTargetingHead:targeting.readTargetingHead}),previewNativePcAreaMovement:(r,o)=>internalAreaMovement(r,{...o,readPcLife:pcLife.readPcLife,readTargetingHead:targeting.readTargetingHead},true),commitNativePcMovement:(r,o)=>internalMovement(r,{...o,readPcLife:pcLife.readPcLife,readNativePcReactionConditionWindow:groupReactions.readNativePcReactionConditionWindow}),...targeting,...groupApi,...featureUsage.api,...featureConditions.api,previewNpcTemporaryConditionClear:(r,o)=>featureConditions.api.previewNpcTemporaryConditionClear(r,{...o,readEncounter:(c,s)=>encounters.readEncounter(c,s,o),inspectEncounterNpc:(c,s,a)=>encounters.inspectEncounterNpc(c,s,a,o),readFearPool:nativeFear.readPool}),commitNpcTemporaryConditionClear:(r,o)=>featureConditions.api.commitNpcTemporaryConditionClear(r,{...o,readEncounter:(c,s)=>encounters.readEncounter(c,s,o),inspectEncounterNpc:(c,s,a)=>encounters.inspectEncounterNpc(c,s,a,o),readFearPool:nativeFear.readPool}),rolls:nativeRolls,fear:nativeFear,ensureCampaignFear,...actionRolls,...createGmRollConsequences({db,tx,rollStore:nativeRolls,readAction:read,readPcLife:pcLife.readPcLife,actionRolls,featureConditions:featureConditions.api,recordFinalHpEligibility,readGroupReactionTrigger:groupReactions.readActiveGroupReactionTrigger,readOwnerActionIntrinsic:ownerActionApi.readNativeOwnerActionIntrinsic,readPeerHitCompletion,readDeathOutcome:pcLife.readIncomingDeathOutcome,readOwnerActionPlan:(c,s)=>ownerActionPlans.readNativeOwnerActionRollPlan(c,s),readOwnerActionPredecessor:(c,q)=>ownerActionPlans.readNativeOwnerActionPredecessor(c,q)}),...createGmAttackDecisions({db,tx,rollStore:nativeRolls,readAction:read,readOwnerActionPlan:(c,s)=>ownerActionPlans.readNativeOwnerActionRollPlan(c,s),readOwnerActionPredecessor:(c,q)=>ownerActionPlans.readNativeOwnerActionPredecessor(c,q),readFeatureUseBinding:(c,q)=>featureUsage.api.readFeatureUseBinding(c,q)??readOwnerActionBinding(c,q)}),...createFearContinuationReviews({db,tx,rollStore:nativeRolls,fearStore:nativeFear,inspectPostHitInterruption})}:{};
  // A resolved death move changes the original action's fictional and native
  // lifecycle. Retire its old stakes, never roll on revoked authorization.
  // The original fear spend and damage remain committed.
  // SRD 2.0 pp. 50-53, 72, 92; Veiled City AGENTS.md 2026-12-03 PvP:
  // A committed PC weapon hit uses the same incoming damage/Armor/death
  // transaction as an NPC hit, with no GM d20, Fear debit or target consent.
  function readPeerHits(c,q){
    const parent=pcAttack?.readPcAttack(c,q);
    if(!parent?.peerChildRefs)return [];
    const intrinsic=ownerActionPlans.readNativeOwnerActionIntrinsic(c,q),settlement=actionRolls.readActionRollSettlement(c,q);
    if(!intrinsic||intrinsic.effectRef!==parent.id||intrinsic.effectHash!==hash(parent)||intrinsic.result.success!==true||!verifyOwnerRolledEffect(db,parent)||settlement?.playerGainsSuppressed!==true||settlement.effects.hopeGain!==0||settlement.effects.stressCleared!==0)throw Error('Exact committed aggregate peer parent required');
    return parent.peerChildRefs.map(ref=>{
     const child=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref.id));
     if(!child||hash(child)!==ref.childHash||child.parentRef!==parent.id||child.requestRef!==q||child.peerTarget.actorId===parent.actorId||!Number.isSafeInteger(child.damage.total))throw Error('Exact committed aggregate peer child required');
     return child;
    });
  }
  function readPeerHit(c,q){
    // A child reference is not a second owner-roll request. Never pick the
    // first child when a caller supplies an aggregate parent request.
    if(/^pc-attack:[a-f0-9]{64}:peer:[a-f0-9]{64}$/.test(q))return readPeerHitByAttackRef(c,q);
    const hit=pcAttack?.readPcAttack(c,q);
    if(!hit?.peerTarget)return null;
    const intrinsic=ownerActionPlans.readNativeOwnerActionIntrinsic(c,q),settlement=actionRolls.readActionRollSettlement(c,q),claim=pcAttack.readPcAttackDamageClaim(c,q);
    if(!intrinsic||intrinsic.effectRef!==hit.id||intrinsic.effectHash!==hash(hit)||intrinsic.result.success!==true||!verifyOwnerRolledEffect(db,hit)||settlement?.playerGainsSuppressed!==true||settlement.effects.hopeGain!==0||settlement.effects.stressCleared!==0||claim?.effectRef!==hit.id||claim.status!=='recorded'||claim.peerTargetHash!==hash(hit.peerTarget)||claim.requestHash!==hash(hit.request)||hit.peerTarget.actorId!==(hit.hostileCohort?.targets.find(t=>t.kind==='pc')?.actorId??hit.npcId)||hit.actorId===hit.peerTarget.actorId||!Number.isSafeInteger(hit.damage.total))throw Error('Exact committed peer hit ancestry required');
    return hit;
  }
  // SRD pp. 50, 72, 92 and Veiled City AGENTS.md PvP: later damage settlement
  // must not rewrite the original attack interaction or expose defender pools.
  function peerArmorDefenses(hit){
    const {sourceRef:armorSource,...defenses}=peerHitDefenses(hit);
    if(lastSlotWaiverSource(armorSource))defenses.lastSlotWaiver=armorSource;
    if(minorStressSource(armorSource))defenses.minorStressNegation=armorSource;
    if(severeStressSource(armorSource))defenses.severeStress=armorSource;
    if(armorMarkStressSource(armorSource))defenses.armorMarkStress=armorSource;
    if(armorMarkHopeSource(armorSource))defenses.armorMarkHope=armorSource;
    return defenses;
  }
  // Reconstruct the existing native damage operation, including the
  // saved owner dice and Armor claim, rather than trusting a child's
  // terminal flag. SRD pp. 50,58,67,72-74,92.
  function verifyAggregatePeerDamage(c,hit,receipt){
    const t=hit.peerTarget,a=receipt.attack,choice=receipt.ownerChoice,before=receipt.before,defenses=peerArmorDefenses(hit);
    const dice=t.damageDiceDefense?readPeerDamageDiceDefense(c,hit.id):null;
    if(t.damageDiceDefense&&!dice)throw Error('Exact aggregate Parry receipt required');
    const damage=Math.max(0,(dice?.damage??hit.damage).total);
    const expectedAttack={id:hit.id,campaignId:c,sceneId:hit.sceneId,actorId:t.actorId,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision,resultRef:hit.id,resultHash:hash(hit),termsHash:hash(t),sourceRef:choice.sourceRef,sourceRevision:choice.sourceRevision,damage,major:t.major,severe:t.severe,...(t.hpMarkStress?{retaliation:{requestRef:hit.requestRef,source:t.hpMarkStress}}:{}),defenses};
    if(hash(a)!==hash(expectedAttack)||hash(receipt.request)!==hash({campaignId:c,attackRef:hit.id,expectedRevision:t.defenseRevision})||
       choice.kind!=='incoming_armor_choice'||choice.attackRef!==hit.id||choice.resultRef!==hit.id||choice.resultHash!==hash(hit)||choice.termsHash!==hash(t)||choice.controlRevision!==t.controlRevision||choice.campaignId!==c||choice.sceneId!==hit.sceneId||before.actorId!==t.actorId||before.ownerUserId!==t.ownerUserId||before.controlRevision!==t.controlRevision||before.campaignId!==c)throw Error('Exact aggregate incoming damage ancestry required');
    const expected=incomingDamageOutcome({damage,major:t.major,severe:t.severe,hp:before.hp,armorSlots:before.armorSlots,defenses,useArmor:choice.useArmor,...(receipt.stressBefore?{stress:receipt.stressBefore,useStress:choice.useStress===true}:{}),...(receipt.outcome.lastSlotRoll?{lastSlotFace:receipt.outcome.lastSlotRoll.face}:{})});
    const after={...before,hp:expected.hp,armorSlots:expected.armorSlots,revision:before.revision+1};
    // The same source-bound single-peer retaliation verifier below authenticates
    // this optional roll, including the original attacker frame and dice claim.
    const retaliation=receipt.outcome.retaliationRoll;
    if(Boolean(retaliation)!==Boolean(t.hpMarkStress&&expected.hpMarks>0)||hash(receipt.outcome)!==hash({...expected,...(retaliation?{retaliationRoll:retaliation}:{}),effectsCommitted:true})||hash(receipt.after)!==hash(after)||receipt.stressBefore&&(hash(receipt.stressAfter)!==hash(expected.stress)||receipt.lifeRevisionAfter!==receipt.lifeRevisionBefore+1))throw Error('Exact aggregate native damage result required');
    const claim=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'incoming-armor-draw:'+hash(hit.id)));
    if(expected.lastSlotRoll?claim?.status!=='recorded'||claim.sides!==6||claim.face!==expected.lastSlotRoll.face||claim.receiptHash!==hash(receipt)||claim.fingerprint!==hash([receipt.request,a,choice,before]):retaliation?claim?.status!=='recorded'||claim.sides!==4||claim.face!==retaliation.face||claim.attackerHash!==hash(retaliation.before)||claim.receiptHash!==hash(receipt)||claim.fingerprint!==hash([receipt.request,a,choice,before]):!!claim)throw Error('Exact aggregate Armor claim required');
    if(!expected.deathChoiceRequired&&(pcLife.readIncomingDeathOutcome(c,hit.id)||decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'incoming-death:'+hit.id))))throw Error('Unexpected aggregate death ancestry');
  }
  function inspectPeerHitCompletion(c,ref){
    const hit=readPeerHit(c,ref),q=hit?.requestRef,receipt=hit&&damageEvent(c,hit.id);
    if(!receipt)return null;
    const t=hit.peerTarget,a=receipt.attack,intrinsic=ownerActionPlans.readNativeOwnerActionIntrinsic(c,q);
    if(receipt.kind!=='incoming_damage'||receipt.id!=='incoming-damage:'+hit.id||receipt.outcome?.effectsCommitted!==true||
      a?.id!==hit.id||a.campaignId!==c||a.sceneId!==hit.sceneId||a.actorId!==t.actorId||a.ownerUserId!==t.ownerUserId||a.controlRevision!==t.controlRevision||
      a.resultRef!==hit.id||a.resultHash!==hash(hit)||a.termsHash!==hash(t)||receipt.before?.revision!==t.defenseRevision||
      receipt.after?.revision!==t.defenseRevision+1||receipt.ownerChoice?.actorId!==t.actorId||receipt.ownerChoice?.ownerUserId!==t.ownerUserId)
      throw Error('Exact committed peer damage completion required');
    if((hit.hostileCohort||hit.parentRef)&&(receipt.hopeBefore||receipt.hopeAfter||receipt.outcome.hopeGain||receipt.ownerChoice.recoverArmor||receipt.outcome.armorRecovery||receipt.after.armorSlots.current<receipt.before.armorSlots.current||receipt.after.hp.current<receipt.before.hp.current||receipt.stressBefore&&receipt.stressAfter?.current<receipt.stressBefore.current))throw Error('Exact suppressed mixed defender gain settlement required');
    // SRD pp. 58,67: final damage must descend from the defender's saved dice.
    if(t.damageDiceDefense&&a.damage!==readPeerDamageDiceDefense(c,ref)?.damage.total)throw Error('Peer damage dice settlement ancestry changed');
    if(hit.parentRef)verifyAggregatePeerDamage(c,hit,receipt);
    const death=receipt.outcome.deathChoiceRequired?pcLife.readIncomingDeathOutcome(c,hit.id):null;
    const retaliation=receipt.outcome.retaliationRoll,settlement=actionRolls.readActionRollSettlement(c,q),original=intrinsic.resourceAfter??settlement.after;
    const originalDeathRef=peerOriginalDeathRef(c,hit,original),attackerDeathRef=retaliation?.deathRef??originalDeathRef,attackerDeath=attackerDeathRef?pcLife.readIncomingDeathOutcome(c,attackerDeathRef):null;
    if(t.hpMarkStress){
      if(receipt.outcome.hpMarks>0?(!retaliation||hash(retaliation)!==hash(peerRetaliationPlan(c,hit,retaliation.before,receipt.outcome.hpMarks,retaliation.face))):!!retaliation)throw Error('Exact peer retaliation completion required');
      if(retaliation){const claim=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'incoming-armor-draw:'+hash(hit.id))),settlement=actionRolls.readActionRollSettlement(c,q);if(claim?.status!=='recorded'||claim.sides!==4||claim.face!==retaliation.face||claim.attackerHash!==hash(retaliation.before)||claim.receiptHash!==hash(receipt)||claim.fingerprint!==hash([receipt.request,receipt.attack,receipt.ownerChoice,receipt.before])||hash(retaliation.before)!==hash(intrinsic.resourceAfter??settlement.after))throw Error('Exact peer retaliation dice and attacker ancestry required');
       if(retaliation.deathRef){const cause=damageEvent(c,retaliation.deathRef);if(cause?.retaliationAttackRef!==hit.id||cause.attack.actorId!==hit.actorId||cause.attack.ownerUserId!==retaliation.before.life.ownerUserId||hash(cause.before)!==hash(retaliation.before.defenses)||hash(cause.after)!==hash(retaliation.after.defenses)||cause.outcome.deathChoiceRequired!==true||attackerDeath&&(hash(attackerDeath.before)!==hash(retaliation.after)||attackerDeath.causeRef!==cause.id))throw Error('Exact peer retaliation death cause required');}
      }
    }
    else if(retaliation)throw Error('Unexpected peer retaliation');
    if(originalDeathRef&&attackerDeath&&(attackerDeath.causeRef!=='incoming-damage:'+originalDeathRef||hash(attackerDeath.before)!==hash(retaliation?.after??original)))throw Error('Exact compound peer attacker death ancestry required');
    const deathPending=receipt.outcome.deathChoiceRequired&&death?.status!=='resolved'||!!attackerDeathRef&&attackerDeath?.status!=='resolved';
    if(hit.hostileCohort||hit.parentRef){
      // SRD p. 53: only the exact final-HP cause and the affected owner's
      // actual death outcome can release the mixed parent. An allocation or
      // Blaze still awaiting its final action is not terminal.
      if(receipt.outcome.deathChoiceRequired)verifyMixedDeathAncestry(c,hit.id,receipt,death);
      if(attackerDeathRef)verifyMixedDeathAncestry(c,attackerDeathRef,damageEvent(c,attackerDeathRef),attackerDeath);
    }
    const actionAfter=hit.parentRef||intrinsic.result.duality==='Fear'||hit.hostileCohort&&deathPending?intrinsic.actionAfter:{...intrinsic.actionAfter,status:'resolved',revision:intrinsic.actionAfter.revision+1};
    return {hitRef:hit.id,receiptRef:receipt.id,receiptHash:hash(receipt),actionAfter,deathPending,...(retaliation?{attackerRetaliation:retaliation}:{}),...(attackerDeathRef?{attackerDeathRef}:{}),...(retaliation||attackerDeathRef?{attackerAfter:attackerDeath?.status==='resolved'?attackerDeath.after:retaliation?.after??original}:{})};
  }
  function verifyMixedDeathAncestry(c,ref,cause,death){
    const a=cause?.attack,eligible=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'incoming-death:'+ref));
    if(!a||cause.id!=='incoming-damage:'+ref||a.id!==ref||a.campaignId!==c||cause.outcome?.deathChoiceRequired!==true||cause.outcome.effectsCommitted!==true||
       eligible?.id!=='incoming-death:'+ref||eligible.status!=='awaiting_owner'||eligible.causeRef!==cause.id||eligible.campaignId!==c||eligible.sceneId!==a.sceneId||eligible.actorId!==a.actorId||eligible.ownerUserId!==a.ownerUserId||eligible.controlRevision!==a.controlRevision||eligible.sourceRef!==a.sourceRef||eligible.sourceRevision!==a.sourceRevision||
       death&&(death.id!=='incoming-death-outcome:'+ref||death.requestRef!==eligible.id||death.causeRef!==cause.id||death.effectsCommitted!==true||death.actorBefore?.actorId!==a.actorId||death.actorBefore.ownerUserId!==a.ownerUserId||death.actorBefore.controlRevision!==a.controlRevision||hash(death.before?.defenses)!==hash(cause.after)||!['resolved','awaiting_allocation','awaiting_final_action'].includes(death.status)))throw Error('Exact mixed final-HP death ancestry required');
  }
  function inspectAggregatePeerCompletion(c,q){
    const hits=readPeerHits(c,q);
    if(!hits.length)return null;
    const completions=hits.map(hit=>inspectPeerHitCompletion(c,hit.id));
    if(completions.some(v=>!v))return null;
    const retaliations=completions.filter(v=>v.attackerRetaliation);
    if(hits.filter(v=>v.peerTarget.hpMarkStress).length>1||retaliations.length>1||completions.some(v=>v.attackerDeathRef&&(!v.attackerRetaliation||v.attackerDeathRef!==v.attackerRetaliation.deathRef)))throw Error('Aggregate retaliation requires native ordering');
    const retaliation=retaliations[0];
    const intrinsic=ownerActionPlans.readNativeOwnerActionIntrinsic(c,q),deathPending=completions.some(v=>v.deathPending);
    const actionAfter=deathPending||intrinsic.result.duality==='Fear'?intrinsic.actionAfter:{...intrinsic.actionAfter,status:'resolved',revision:intrinsic.actionAfter.revision+1};
    return {hitRef:hits[0].parentRef,children:completions.map((v,i)=>({hitRef:v.hitRef,receiptRef:v.receiptRef,receiptHash:v.receiptHash,deathPending:v.deathPending,...(pcLife.readIncomingDeathOutcome(c,hits[i].id)?{deathHash:hash(pcLife.readIncomingDeathOutcome(c,hits[i].id))}:{})})),actionAfter,deathPending,...(retaliation?{attackerRetaliation:retaliation.attackerRetaliation,attackerAfter:retaliation.attackerAfter,...(retaliation.attackerDeathRef?{attackerDeathRef:retaliation.attackerDeathRef}:{})}:{})};
  }
  function readPeerHitCompletion(c,q){
    const aggregate=readPeerHits(c,q);
    if(aggregate.length){
     const completion=inspectAggregatePeerCompletion(c,q);
     if((!completion||completion.deathPending)&&read(c,q)?.status==='resolved')throw Error('Resolved aggregate parent lacks required defense completion');
     if(completion&&ownerActionPlans.readNativeOwnerActionIntrinsic(c,q).result.duality!=='Fear'&&hash(read(c,q))!==hash(completion.actionAfter))throw Error('Aggregate peer parent terminal state requires reconciliation');
     return completion;
    }
    const completion=inspectPeerHitCompletion(c,q),hit=completion&&readPeerHit(c,q);
    if(hit?.hostileCohort&&ownerActionPlans.readNativeOwnerActionIntrinsic(c,q).result.duality!=='Fear'&&hash(read(c,q))!==hash(completion.actionAfter))throw Error('Mixed parent terminal state requires reconciliation');
    return completion;
  }
  // SRD pp. 50,53,92: the original native attack transaction owns NPC
  // damage, the affected-owner damage transaction owns its defense, and
  // the last resolved death move owns the terminal parent transition.
  // This is not a new action or source of entropy.
  function completeMixedPeerParent(c,hit){
    if(!hit?.hostileCohort&&!hit?.parentRef)return;
    if(!transactionDepth)throw Error('Mixed parent completion requires native transaction');
    const q=hit.requestRef,completion=hit.parentRef?inspectAggregatePeerCompletion(c,q):inspectPeerHitCompletion(c,q),intrinsic=ownerActionPlans.readNativeOwnerActionIntrinsic(c,q);
    if(!completion&&hit.parentRef)return; // another exact child still owes its private defense
    if(!completion)throw Error('Exact mixed defender damage receipt required');
    const current=read(c,q);
    if(hash(current)===hash(completion.actionAfter))return;
    if(completion.deathPending||intrinsic.result.duality==='Fear'||hash(current)!==hash(intrinsic.actionAfter)||completion.actionAfter.status!=='resolved')throw Error('Exact pending mixed parent required');
    db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify(completion.actionAfter),c,q);
  }
  function completeMixedPeerDeath(c,ref){
    if(!rulesEnabled)return;
    const cause=damageEvent(c,ref);
    const hit=readPeerHitByAttackRef(c,ref)??(cause?.retaliationAttackRef?readPeerHitByAttackRef(c,cause.retaliationAttackRef):null)??readPeerHitForDeathCause(c,ref);
    if(!hit?.hostileCohort&&!hit?.parentRef)return;
    const completion=inspectPeerHitCompletion(c,hit.parentRef?hit.id:hit.requestRef);
    if(!completion||ref!==hit.id&&ref!==completion.attackerDeathRef||pcLife.readIncomingDeathOutcome(c,ref)?.status!=='resolved')throw Error('Exact resolved mixed death continuation required');
    completeMixedPeerParent(c,hit);
  }
  function readPeerHitForDeathCause(c,ref){
    if(!rulesEnabled)return null;
    const cause=damageEvent(c,ref),q=cause?.requestRef;
    if(!q)return null;
    const hit=readPeerHit(c,q);if(!hit)return null;
    const intrinsic=ownerActionPlans.readNativeOwnerActionIntrinsic(c,q);
    if(intrinsic.deathRequestRef==='incoming-death:'+ref&&cause.attack.actorId===hit.actorId)return hit;
    return null;
  }
  function peerDeathReady(c,ref){const hit=readPeerHitForDeathCause(c,ref);return !hit||!!damageEvent(c,hit.id);}
  function readPeerHitByAttackRef(c,ref){
    const hit=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
    if(hit?.kind==='native_pc_attack_peer_child'){const exact=readPeerHits(c,hit.requestRef).find(v=>v.id===ref);if(!exact||hash(exact)!==hash(hit))throw Error('Exact aggregate child parent required');return exact;}
    return hit?.kind==='native_pc_attack'&&hit.peerTarget&&hash(readPeerHit(c,hit.requestRef))===hash(hit)?hit:null;
  }
  // SRD pp. 50,58,67,92: Parry is a separate affected-owner damage dice
  // roll, never a second attack or a resource expenditure. Reuse the same
  // action event journal and claim-before-entropy pattern as Armor.
  const peerDiceKey=ref=>'incoming-damage-dice:'+hash(ref);
  function readPeerDamageDiceDefense(c,q){
    const hit=readPeerHit(c,q);if(!hit)return null;
    const row=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,peerDiceKey(hit.id)));
    if(!row)return null;
    const t=hit.peerTarget;
    if(row.kind!=='native_incoming_damage_dice'||row.id!==peerDiceKey(hit.id)||row.campaignId!==c||row.requestRef!==hit.requestRef||(hit.parentRef&&row.attackRef!==hit.id)||row.hitHash!==hash(hit)||row.termsHash!==hash(t)||!validDamageDiceDefenseSources(t.damageDiceDefense))throw Error('Exact committed damage dice defense required');
    if(row.status==='claimed')throw Error('Incoming defense entropy requires reconciliation; no redraw');
    if(row.status!=='recorded'||row.choice?.actorId!==t.actorId||row.choice.ownerUserId!==t.ownerUserId||hit.parentRef&&(row.choice.attackRef!==hit.id||row.choice.resultRef!==hit.id||row.choice.controlRevision!==t.controlRevision||row.choice.campaignId!==c||row.choice.sceneId!==hit.sceneId)||row.choice.resultHash!==hash(hit)||row.choice.termsHash!==hash(t)||!Array.isArray(row.faces))throw Error('Exact recorded damage dice defense required');
    let i=0;
    const expected=applyDamageDiceDefense(hit.damage,t.damageDiceDefense,sides=>{const v=row.faces[i++];if(v?.sides!==sides)throw Error('Damage dice defense entropy mismatch');return v.value;},peerDamageContributions(hit.damage));
    if(i!==row.faces.length||hash(expected)!==hash(row.damage))throw Error('Damage dice defense receipt mismatch');
    return row;
  }
  function commitPeerDamageDiceDefense(c,q,ref,o){
    if(![c,q,ref].every(id)||typeof o?.check!=='function'||typeof o.readDiceChoice!=='function'||typeof o.readActorSnapshot!=='function')throw Error('Exact affected owner damage dice choice required');
    function capture(){
      o.check();const hit=readPeerHit(c,q),t=hit?.peerTarget,choice=o.readDiceChoice(c,ref);
      if(!t||!validDamageDiceDefenseSources(t.damageDiceDefense)||choice?.id!==ref||choice.kind!=='incoming_damage_dice_choice'||choice.attackRef!==hit.id||choice.campaignId!==c||choice.sceneId!==hit.sceneId||choice.actorId!==t.actorId||choice.ownerUserId!==t.ownerUserId||choice.controlRevision!==t.controlRevision||choice.resultRef!==hit.id||choice.resultHash!==hash(hit)||choice.termsHash!==hash(t))throw Error('Exact private damage dice defense choice required');
      inspectOwnerReceiptSource(o.sourceAuthority,choice,{campaignId:c,sceneId:hit.sceneId,actorId:t.actorId,ownerUserId:t.ownerUserId},{privateAudience:true});
      return {hit,t,choice};
    }
    const {hit,t,choice}=capture(),key=peerDiceKey(hit.id),readRaw=()=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));
    const check=()=>{if(hash(capture())!==hash({hit,t,choice}))throw Error('Damage dice defense authority changed');};
    const prior=readRaw();
    if(prior){const recorded=readPeerDamageDiceDefense(c,q);if(hash(recorded.choice)!==hash(choice))throw Error('Damage dice defense already resolved');return recorded;}
    function live(){
      check();const target=o.readActorSnapshot(c,t.actorId),life=pcLife.readPcLife(c,t.actorId),source=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision),control=o.sourceAuthority.inspectControl(source),event=o.sourceAuthority.eventForReference(source.id);
      if(damageEvent(c,hit.id)||hash(target)!==t.sheetHash||hash(life)!==t.lifeHash||hash(damageDiceDefenseSources(target.data))!==hash(t.damageDiceDefense)||!o.sourceAuthority.revalidate(source)||control.kind!=='pc'||control.role!=='owner'||control.actorId!==t.actorId||o.readMessage(c,event.messageId)?.origin!=='discord_component')throw Error('Current affected owner damage dice defense required');
    }
    const claim={id:key,kind:'native_incoming_damage_dice',campaignId:c,requestRef:hit.requestRef,...(hit.parentRef?{attackRef:hit.id}:{}),hitHash:hash(hit),termsHash:hash(t),choice,status:'claimed'};
    tx(live,()=>{if(transactionDepth!==1||readRaw())throw Error('Independent damage dice defense claim required');db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,key,JSON.stringify(claim));});
    const faces=[],rng=o.rng??d,damage=applyDamageDiceDefense(hit.damage,t.damageDiceDefense,sides=>{const value=rng(sides);faces.push({sides,value});return value;},peerDamageContributions(hit.damage));
    return tx(live,()=>{if(hash(readRaw())!==hash(claim))throw Error('Damage dice defense claim changed');const row={...claim,status:'recorded',faces,damage};db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(row),c,key);return row;});
  }
  // SRD pp. 49-50,73-74,92: optional defense and original
  // prospective roll plan commit together, or final-HP cause and eligibility
  // commit instead. No ordinary standalone paid Armor receipt.
  // The native transport supplies the current observed choice, not model input.
  // SRD pp.49-50,67-68,73-74: independent deterministic Evasion
  // payments, with one prospective shared attack. Reuse the ordinary
  // Armor cost/mandatory mark and roll-plan transaction. Independently
  // chosen d4s have durable claim/face evidence; lethal interruption stays held.
  function prepareAggregatePeerPreAttackPlan(input,o){
    const r=input?.effect?.request,c=r?.campaignId;
    if(!input||Object.keys(input).sort().join(',')!=='declaration,difficulty,effect,stakes,trait'||input.effect?.kind!=='attack'||Object.keys(input.effect).sort().join(',')!=='kind,request'||!id(c)||typeof o?.readAggregateChoices!=='function'||typeof o?.checkAggregateChoiceJournal!=='function')throw Error('Exact aggregate peer defense roll plan required');
    const key='peer-pre-attack-payment:'+hash([c,r.sourceRef]);
    function capture(){
      o.check();
      if(ownerActionPlans.readNativeOwnerActionRollPlan(c,r.sourceRef)||readNativePcNoRoll(c,r.sourceRef)||pcAttack.readAggregatePeerPreAttackPayment(r)||pcAttack.readPeerPreAttackPayment(r))throw Error('Original peer declaration already resolved');
      const review=pcAttack.inspectAggregatePeerPreAttackDefense(r,o),choices=o.readAggregateChoices();
      if(!review||!Array.isArray(choices)||choices.length!==review.reviews.length||new Set(choices.map(v=>v?.id)).size!==choices.length||input.difficulty!==Math.min(...review.cohort.targets.map(v=>v.difficulty)))throw Error('Complete current aggregate defender choices required');
      const entries=review.reviews.map((v,i)=>{
        const t=v.terms,choice=choices[i],before=pcLife.readPcLife(c,t.actorId);
        if(choice?.kind!=='native_peer_preattack_choice'||choice.requestRef!=='peer-pre-attack:'+v.scopeHash||choice.reviewHash!==hash(v)||choice.termsHash!==v.termsHash||choice.campaignId!==c||choice.sceneId!==r.sceneId||choice.actorId!==t.actorId||choice.ownerUserId!==t.ownerUserId||choice.controlRevision!==t.controlRevision||choice.effectsCommitted!==false||choice.executionAuthority!==false||hash(before)!==v.frameHash)throw Error('Exact current aggregate affected owner choice required');
        const proof=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision),event=o.sourceAuthority.eventForReference(proof.id),message=o.readMessage(c,event.messageId);
        if(!o.sourceAuthority.revalidate(proof)||proof.campaign!==c||proof.scene!==r.sceneId||proof.principal!==choice.ownerUserId||hash(proof.actors)!==hash([t.actorId])||hash(proof.recipients)!==hash([choice.ownerUserId])||event.messageId!==choice.id||message?.origin!=='discord_component'||message.text!=='Native owner incoming defense decision: '+(choice.decision==='confirm_base_defenses'?'confirm':'prearmor'))throw Error('Exact observed aggregate affected owner component required');
        const paid=choice.decision===armorAttackDefenseDecision;
        const lethal=paid&&v.paymentHold==='final_hp_requires_death_interruption';
        if(paid&&(!['evasion_armor_score','evasion_die'].includes(t.preAttackDefense.kind)||v.paymentHold&&!lethal))throw Error('Aggregate paid defense requires native die or death qualification');
        const draw=paid&&!lethal&&t.preAttackDefense.kind==='evasion_die';
        const payment=paid?(lethal?peerArmorDeathPayment(t,before):peerArmorAttackCost(t,before)):null,modifier=draw||lethal?null:peerAttackDefenseRollTerms({evasion:t.evasion,advantage:0,disadvantage:0,preAttackDefense:t.preAttackDefense},choice.decision);
        if(payment&&!lethal&&hash(payment)!==v.paymentHash)throw Error('Current aggregate peer defense payment changed');
        return {review:v,choice,before,payment,modifier,after:payment?.markEffects?.after??(payment?{...before,defenses:payment.after}:before)};
      });
      const dice=entries.filter(e=>e.modifier===null&&!e.payment?.deathChoiceRequired);
      if(dice.length){
        const origin=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision);
        if(!o.sourceAuthority.revalidate(origin)||input.trait!==r.weapon.trait||typeof input.declaration!=='string'||!input.declaration.trim()||origin.text.indexOf(input.declaration)<0||origin.text.indexOf(input.declaration)!==origin.text.lastIndexOf(input.declaration)||typeof input.stakes!=='string'||!input.stakes.trim()||input.stakes.length>2000||dice.some(e=>e.review.terms.evasion<5||e.review.terms.evasion+4>30))throw Error('Exact supported original aggregate Action Roll terms required before entropy');
      }
      const preparation=o.readAggregatePreparation?.()??null;
      if(preparation&&(Object.keys(preparation).sort().join(',')!=='deliveryHash,offerHash,receiptHash,receiptRef'||preparation.receiptRef!=='pc-no-roll:peer-preattack:'+hash([c,r.sourceRef])||[preparation.deliveryHash,preparation.offerHash,preparation.receiptHash].some(v=>typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))))throw Error('Exact delivered aggregate preparation lineage required');
      const lethal=entries.filter(e=>e.payment?.deathChoiceRequired);
      if(lethal.length>1||lethal.length&&(!preparation||dice.length||entries.some(e=>e.review.terms.preAttackDefense.kind!=='evasion_armor_score')))throw Error('Exact delivered deterministic aggregate death interruption required');
      return {review,entries,preparation,lethal:lethal.length===1};
    }
    const first=capture();let applied=null;
    const check=()=>{
      o.check();o.checkAggregateChoiceJournal();
      if(!applied){if(hash(capture())!==hash(first))throw Error('Aggregate defense preparation changed');return;}
      if(hash(pcAttack.readAggregatePeerPreAttackPayment(r))!==hash(applied.receipt)||first.entries.some(e=>hash(pcLife.readPcLife(c,e.review.terms.actorId))!==hash(e.after))||(first.lethal?ownerActionPlans.readNativeOwnerActionRollPlan(c,r.sourceRef)!==null:hash(ownerActionPlans.inspectNativeOwnerActionRollPlan(c,r.sourceRef,o))!==hash(applied.plan)))throw Error('Committed aggregate defense plan changed');
    };
    // Claim and record the exact source-scoped d4 batch separately from the
    // payment/plan transaction. An old claim without a face is never drawn.
    const drawKey='peer-pre-attack-draw:'+hash([c,r.sourceRef]),readDraw=()=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,drawKey));
    const selected=first.entries.filter(e=>e.modifier===null&&!e.payment?.deathChoiceRequired),expected=selected.length?aggregatePeerArmorDiceClaim(r,hash(input),first.review,selected,first.preparation):null;
    let savedDraw=readDraw(),faces=[];
    if(expected){
      if(savedDraw)faces=aggregatePeerArmorDiceFaces(savedDraw,expected);
      else{
        if(typeof o.rng!=='function')throw Error('Native aggregate peer defense RNG required');
        tx(check,()=>{if(transactionDepth!==1||readDraw())throw Error('Independent aggregate pre-attack entropy claim required');db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,drawKey,JSON.stringify(expected));});
        savedDraw=tx(check,()=>{
          if(transactionDepth!==1||hash(readDraw())!==hash(expected))throw Error('Exact new aggregate peer pre-attack entropy claim required');
          const row=recordAggregatePeerArmorDice(expected,(expected.claims??[expected]).map(claim=>parseDice('1d'+claim.sides,o.rng).dice[0]));
          aggregatePeerArmorDiceFaces(row,expected);
          if(hash(readDraw())!==hash(expected))throw Error('Aggregate pre-attack entropy claim changed');
          db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(row),c,drawKey);
          return row;
        });
        faces=aggregatePeerArmorDiceFaces(savedDraw,expected);
      }
    }else if(savedDraw)throw Error('Unexpected aggregate pre-attack entropy; no redraw');
    return tx(check,()=>{
      if(hash(readDraw())!==hash(savedDraw))throw Error('Aggregate pre-attack entropy changed; no redraw');
      const entropy=savedDraw?{...savedDraw,status:'recorded',effectsCommitted:true}:null;
      if(entropy)db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(entropy),c,drawKey);
      const deathRef=first.lethal?'peer-pre-attack-death:'+hash([c,r.sourceRef]):null;
      const entries=first.entries.map(e=>{
        const a=e.review.terms.actorId;
        if(e.payment){
          db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(e.after.defenses),c,a);
          if(hash(e.after.life)!==hash(e.before.life))db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(e.after.life),c,a);
        }
        const t=e.review.terms,dieIndex=selected.indexOf(e),lethal=e.payment?.deathChoiceRequired===true,modifier=lethal?null:e.modifier??peerAttackDefenseRollTerms({evasion:t.evasion,advantage:0,disadvantage:0,preAttackDefense:t.preAttackDefense},e.choice.decision,faces[dieIndex]);
        const cause=lethal?{id:'incoming-damage:'+deathRef,kind:'imposed_stress_overflow',peerPreparationRef:key,attack:{id:deathRef,campaignId:c,sceneId:r.sceneId,actorId:a,ownerUserId:e.choice.ownerUserId,controlRevision:e.choice.controlRevision,sourceRef:e.choice.sourceRef,sourceRevision:e.choice.sourceRevision},before:e.before.defenses,after:e.after.defenses,outcome:{hpMarks:1,deathChoiceRequired:true,effectsCommitted:true}}:null;
        if(cause){db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,cause.id,JSON.stringify(cause));recordFinalHpEligibility(c,deathRef,cause);}
        return {...e,modifier,...(cause?{deathRef,causeHash:hash(cause)}:{}),...(dieIndex>=0?{drawRef:drawKey,drawHash:hash(entropy)}:{}),afterSheetHash:hash(o.readActorSnapshot(c,a))};
      });
      const receipt={...(deathRef?{deathRef}:{}),id:key,kind:'native_peer_preattack_cohort_payment',campaignId:c,requestHash:hash(r),capture:first.review,captureHash:hash(first.review),inputHash:hash(input),entries,...(first.preparation?{preparation:first.preparation}:{}),effectsCommitted:true,publicationAuthority:false};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,key,JSON.stringify(receipt));
      const difficulty=Math.min(...first.review.cohort.targets.map((t,i)=>entries.find(e=>e.review.targetIndex===i)?.modifier?.difficulty??t.difficulty));
      const plan=first.lethal?null:ownerActionPlans.prepareNativeOwnerActionRollPlan({...input,difficulty},o);
      applied={receipt,plan};return applied;
    });
  }
  function preparePeerPreAttackPlan(input,o){
    const r=input?.effect?.request,c=r?.campaignId;
    if(!input||Object.keys(input).sort().join(',')!=='declaration,difficulty,effect,stakes,trait'||input.effect?.kind!=='attack'||Object.keys(input.effect).sort().join(',')!=='kind,request'||!id(c)||typeof o?.readPeerPreAttackChoice!=='function')throw Error('Exact singular peer defense roll plan required');
    function capture(){
      o.check();
      if(ownerActionPlans.readNativeOwnerActionRollPlan(c,r.sourceRef)||readNativePcNoRoll(c,r.sourceRef)||pcAttack.readPeerPreAttackPayment(r))throw Error('Original peer declaration already resolved');
      const review=pcAttack.inspectPeerPreAttackDefense(r,o),choice=o.readPeerPreAttackChoice(),t=review?.terms,before=t&&pcLife.readPcLife(c,t.actorId);
      if(!review||!choice||choice.kind!=='native_peer_preattack_choice'||choice.requestRef!=='peer-pre-attack:'+hash([c,r.sourceRef])||choice.reviewHash!==hash(review)||choice.termsHash!==review.termsHash||choice.campaignId!==c||choice.sceneId!==r.sceneId||choice.actorId!==t.actorId||choice.ownerUserId!==t.ownerUserId||choice.controlRevision!==t.controlRevision||choice.effectsCommitted!==false||choice.executionAuthority!==false||hash(before)!==review.frameHash||input.difficulty!==t.evasion)throw Error('Exact current observed peer defense choice required');
      const proof=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision),event=o.sourceAuthority.eventForReference(proof.id),message=o.readMessage(c,event.messageId);
      if(!o.sourceAuthority.revalidate(proof)||proof.campaign!==c||proof.scene!==r.sceneId||proof.principal!==choice.ownerUserId||hash(proof.actors)!==hash([t.actorId])||hash(proof.recipients)!==hash([choice.ownerUserId])||event.messageId!==choice.id||message?.origin!=='discord_component'||message.text!=='Native owner incoming defense decision: '+(choice.decision==='confirm_base_defenses'?'confirm':'prearmor'))throw Error('Exact observed affected owner component source required');
      const paid=choice.decision===armorAttackDefenseDecision;
      const lethal=paid&&review.paymentHold==='final_hp_requires_death_interruption';
      if(paid&&review.paymentHold&&!lethal)throw Error('Peer defense payment requires death qualification');
      const payment=paid?(lethal?peerArmorDeathPayment(t,before):peerArmorAttackCost(t,before)):null,draw=paid&&!lethal&&t.preAttackDefense.kind==='evasion_die',modifier=draw||lethal?null:peerAttackDefenseRollTerms({evasion:t.evasion,advantage:0,disadvantage:0,preAttackDefense:t.preAttackDefense},choice.decision);
      if(payment&&!lethal&&hash(payment)!==review.paymentHash)throw Error('Current peer defense payment changed');
      if(draw){
        const origin=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision);
        if(input.trait!==r.weapon.trait||typeof input.declaration!=='string'||!input.declaration.trim()||origin.text.indexOf(input.declaration)<0||origin.text.indexOf(input.declaration)!==origin.text.lastIndexOf(input.declaration)||typeof input.stakes!=='string'||!input.stakes.trim()||input.stakes.length>2000||t.evasion<5||t.evasion+4>30)throw Error('Exact supported original peer Action Roll terms required before entropy');
      }
      const preparation=o.readPeerPreparation?.()??null;
      if(preparation&&(Object.keys(preparation).sort().join(',')!=='deliveryHash,offerHash,receiptHash,receiptRef'||preparation.receiptRef!=='pc-no-roll:peer-preattack:'+hash([c,r.sourceRef])||[preparation.deliveryHash,preparation.offerHash,preparation.receiptHash].some(v=>typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))))throw Error('Exact delivered peer preparation lineage required');
      if(lethal&&!preparation)throw Error('Delivered conversational death interruption required');
      return {review,choice,before,payment,modifier,draw,preparation,lethal,after:payment?.markEffects?.after??(payment?{...before,defenses:payment.after}:before)};
    }
    const first=capture();let applied=null;
    const check=()=>{
      o.check();
      if(!applied){if(hash(capture())!==hash(first))throw Error('Peer defense preparation changed');return;}
      if(hash(pcAttack.readPeerPreAttackPayment(r))!==hash(applied.receipt)||hash(pcLife.readPcLife(c,r.npcId))!==hash(first.after)||(first.lethal?ownerActionPlans.readNativeOwnerActionRollPlan(c,r.sourceRef)!==null:hash(ownerActionPlans.inspectNativeOwnerActionRollPlan(c,r.sourceRef,o))!==hash(applied.plan)))throw Error('Committed peer defense plan changed');
    };
    // SRD p. 74 Timeslowing: independently claim the single defender d4
    // before drawing, and retain the claim on any failed payment/plan write.
    const drawKey='peer-pre-attack-draw:'+hash([c,r.sourceRef]),readDraw=()=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,drawKey));
    let claim=null;
    if(readDraw())throw Error('Peer pre-attack entropy requires reconciliation; no redraw');
    if(first.draw){
      if(typeof o.rng!=='function')throw Error('Native peer defense RNG required');
      claim={id:drawKey,kind:'native_peer_preattack_draw',campaignId:c,requestHash:hash(r),inputHash:hash(input),reviewHash:hash(first.review),choiceHash:hash(first.choice),paymentHash:hash(first.payment),sides:4,status:'claimed',effectsCommitted:false};
      tx(check,()=>{if(transactionDepth!==1||readDraw())throw Error('Independent peer pre-attack entropy claim required');db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,drawKey,JSON.stringify(claim));});
    }
    return tx(check,()=>{
      const {review,choice,before,payment,after,preparation}=first;
      let modifier=first.modifier,entropy=null;
      if(payment){
        db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.defenses),c,r.npcId);
        if(hash(after.life)!==hash(before.life))db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.life),c,r.npcId);
      }
      if(claim){
        if(hash(readDraw())!==hash(claim))throw Error('Peer pre-attack entropy claim changed');
        const face=o.rng(4),t=review.terms;
        modifier=peerAttackDefenseRollTerms({evasion:t.evasion,advantage:0,disadvantage:0,preAttackDefense:t.preAttackDefense},choice.decision,face);
        entropy={...claim,status:'recorded',face,effectsCommitted:true};
        db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(entropy),c,drawKey);
      }
      const deathRef=first.lethal?'peer-pre-attack-death:'+hash([c,r.sourceRef]):null;
      const cause=deathRef?{id:'incoming-damage:'+deathRef,kind:'imposed_stress_overflow',peerPreparationRef:'peer-pre-attack-payment:'+hash([c,r.sourceRef]),attack:{id:deathRef,campaignId:c,sceneId:r.sceneId,actorId:r.npcId,ownerUserId:choice.ownerUserId,controlRevision:choice.controlRevision,sourceRef:choice.sourceRef,sourceRevision:choice.sourceRevision},before:before.defenses,after:after.defenses,outcome:{hpMarks:1,deathChoiceRequired:true,effectsCommitted:true}}:null;
      if(cause){db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,cause.id,JSON.stringify(cause));recordFinalHpEligibility(c,deathRef,cause);}
      const receipt={...(deathRef?{deathRef,causeHash:hash(cause)}:{}),id:'peer-pre-attack-payment:'+hash([c,r.sourceRef]),kind:'native_peer_preattack_payment',campaignId:c,requestHash:hash(r),review,reviewHash:hash(review),choice,before,after,payment,modifier,...(preparation?{preparation}:{}),...(entropy?{drawRef:drawKey,drawHash:hash(entropy),drawInputHash:entropy.inputHash}:{}),afterSheetHash:hash(o.readActorSnapshot(c,r.npcId)),effectsCommitted:true,publicationAuthority:false};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));
      const plan=first.lethal?null:ownerActionPlans.prepareNativeOwnerActionRollPlan({...input,difficulty:modifier.difficulty},o);
      applied={receipt,plan};return applied;
    });
  }

  // The lethal payment deliberately creates no prospective roll. Retire only
  // its exact delivered original declaration using the existing withdrawal
  // event namespace. This cannot settle or interrupt the affected PC's death.
  const lethalWithdrawalKey=r=>'owner-roll-withdrawal:'+hash([r.campaignId,r.sourceRef]);
  const readLethalPayment=r=>pcAttack.readAggregatePeerPreAttackPayment(r)??pcAttack.readPeerPreAttackPayment(r);
  const lethalEntry=paid=>paid?.entries?paid.entries.find(e=>e.deathRef===paid.deathRef):paid;
  const matchesLethalOffer=(offer,paid)=>paid?.entries?offer.kind==='native_peer_preattack_cohort_offer'&&offer.captureHash===paid.captureHash&&hash(offer.capture)===paid.captureHash&&offer.planInputHash===paid.inputHash:offer.kind==='native_peer_preattack_offer'&&offer.reviewHash===paid.reviewHash&&hash(offer.review)===paid.reviewHash;
  function readLethalPeerWithdrawal(r){
    const c=r.campaignId,key=lethalWithdrawalKey(r),row=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));
    if(!row)return null;
    const paid=readLethalPayment(r),owner=row.owner;
    if(!paid?.deathRef||row.kind!=='native_owner_lethal_preparation_withdrawal'||row.id!==key||row.campaignId!==c||row.sourceRef!==r.sourceRef||row.sourceRevision!==r.sourceRevision||row.paymentRef!==paid.id||row.paymentHash!==hash(paid)||row.effectsCommitted!==false||!owner||Object.keys(owner).sort().join(',')!=='actorId,controlRevision,interactionId,ownerUserId,sceneId'||!Object.values(owner).every(id)||owner.actorId!==r.actorId||owner.sceneId!==r.sceneId||ownerActionPlans.readNativeOwnerActionRollPlan(c,r.sourceRef)||readNativePcNoRoll(c,r.sourceRef))throw Error('Exact withdrawn lethal preparation required');
    return row;
  }
  function inspectLethalPeerWithdrawal(c,sourceRef,o,allowPlan=false){
    const key='peer-pre-attack:'+hash([c,sourceRef]),offer=o.knowledgeStore.proposal(c,key),r=offer?.request;
    if(!r)return null;
    const paid=readLethalPayment(r);
    if(!paid?.deathRef)return null;
    const lineage=paid.preparation,s=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),a=o.readActorSnapshot(c,r.actorId),proof=readDeliveredNarrative(o.turnStore,c,sourceRef),turn=o.turnStore.inspectNative(c,sourceRef);
    const value={receipt_ref:'pc-no-roll:peer-preattack:'+hash([c,sourceRef]),operation:'owner_attack_preparation_pending',status:'awaiting_defense',source_ref:sourceRef,source_revision:r.sourceRevision,actor_ref:r.actorId,offer_hash:hash(offer),effects_committed:false,activation_authorized:false,disclosure:{recipient_ids:[s.principal],npc_knowledge:false}};
    if(!matchesLethalOffer(offer,paid)||offer.id!==key||offer.campaignId!==c||r.campaignId!==c||r.sourceRef!==sourceRef||offer.planInputHash!==hash(offer.planInput)||hash(offer.planInput?.effect?.request)!==hash(r)||offer.executionAuthority!==false||offer.effectsCommitted!==false||offer.publicationAuthority!==false||lineage?.offerHash!==hash(offer)||lineage.receiptRef!==value.receipt_ref||lineage.receiptHash!==hash(value)||lineage.deliveryHash!==proof.receiptHash||proof.revision!==r.sourceRevision||proof.audience.source_ref!==sourceRef||proof.audience.campaign!==c||proof.audience.scene!==r.sceneId||hash(proof.audience.recipients)!==hash([s.principal])||proof.delivery.mode!=='private'||!turn.data.draft.receiptDependencies.some(d=>d.receiptRef===lineage.receiptRef&&d.receiptHash===lineage.receiptHash)||!o.sourceAuthority.revalidate(s)||s.campaign!==c||s.scene!==r.sceneId||hash(s.actors)!==hash([r.actorId])||hash(s.recipients)!==hash([s.principal])||!a||a.status!=='active'||a.ownerUserId!==s.principal||!id(a.controlRevision)||(!allowPlan&&ownerActionPlans.readNativeOwnerActionRollPlan(c,sourceRef))||readNativePcNoRoll(c,sourceRef))throw Error('Exact original lethal preparation withdrawal required');
    if(readLethalPeerClosure(r))return null;
    const prior=readLethalPeerWithdrawal(r);
    if(prior&&(prior.owner.ownerUserId!==s.principal||prior.owner.controlRevision!==a.controlRevision))throw Error('Lethal preparation withdrawal owner changed');
    return {campaignId:c,sceneId:r.sceneId,actorId:r.actorId,ownerUserId:s.principal,controlRevision:a.controlRevision,sourceRef,sourceRevision:r.sourceRevision,channelId:proof.delivery.channelId,lethal:true};
  }
  function withdrawLethalPeerPreparation(c,sourceRef,owner,o){
    const scope=inspectLethalPeerWithdrawal(c,sourceRef,o);
    if(!scope||!owner||Object.keys(owner).sort().join(',')!=='actorId,controlRevision,interactionId,ownerUserId,sceneId'||!Object.values(owner).every(id)||['actorId','controlRevision','ownerUserId','sceneId'].some(k=>owner[k]!==scope[k]))throw Error('Exact owned lethal preparation required');
    const r=o.knowledgeStore.proposal(c,'peer-pre-attack:'+hash([c,sourceRef])).request,paid=readLethalPayment(r);
    const check=()=>{o.check();if(hash(inspectLethalPeerWithdrawal(c,sourceRef,o))!==hash(scope)||hash(readLethalPayment(r))!==hash(paid))throw Error('Current lethal preparation withdrawal changed');};
    return tx(check,()=>{
      const prior=readLethalPeerWithdrawal(r);if(prior)return prior;
      const row={id:lethalWithdrawalKey(r),kind:'native_owner_lethal_preparation_withdrawal',campaignId:c,sourceRef,sourceRevision:r.sourceRevision,paymentRef:paid.id,paymentHash:hash(paid),owner:structuredClone(owner),effectsCommitted:false};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));return row;
    });
  }

  // SRD p.53: unconscious/dead targets cannot be attacked. Close the exact
  // unrolled source, not the defender's death workflow or its paid cost.
  const lethalClosureKey=r=>'death-interrupted-action:'+hash([r.campaignId,r.sourceRef]);
  function lethalTerminalEvidence(r){
    const c=r.campaignId,paid=readLethalPayment(r);
    if(!paid?.deathRef)return null;
    const entry=lethalEntry(paid),ref=paid.deathRef,death=pcLife.readIncomingDeathOutcome(c,ref),life=death?.after?.life;
    if(death?.status!=='resolved')return null;
    if(death.id!=='incoming-death-outcome:'+ref||death.requestRef!=='incoming-death:'+ref||death.causeRef!=='incoming-damage:'+ref||death.effectsCommitted!==true||life?.actorId!==entry.choice.actorId||life.ownerUserId!==entry.choice.ownerUserId||life.controlRevision!==entry.choice.controlRevision||life.deathState?.request!==death.requestRef)throw Error('Exact resolved lethal peer death ancestry required');
    const status=life.deathState.status;
    if(!['unconscious','dead','journey_ended'].includes(status))return null;
    if(status==='unconscious'?life.status!=='active':life.status!=='dead')throw Error('Exact untargetable peer death state required');
    if(ownerActionPlans.readNativeOwnerActionRollPlan(c,r.sourceRef)||readNativePcNoRoll(c,r.sourceRef))throw Error('Original lethal preparation already activated');
    return {id:lethalClosureKey(r),kind:'native_lethal_peer_preparation_closure',campaignId:c,sourceRef:r.sourceRef,sourceRevision:r.sourceRevision,paymentRef:paid.id,paymentHash:hash(paid),deathRef:ref,deathHash:hash(death),reason:'original_target_untargetable',effectsCommitted:false,requiresFreshDeclaration:true};
  }
  function readLethalPeerClosure(r){
    const row=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(r.campaignId,lethalClosureKey(r)));
    if(row&&hash(row)!==hash(lethalTerminalEvidence(r)))throw Error('Exact lethal preparation closure required');
    return row;
  }
  function closeLethalPeerPreparation(c,ref,{check,knowledgeStore,turnStore}){
    check();
    const cause=damageEvent(c,ref);
    if(!cause?.peerPreparationRef)return null;
    const raw=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,cause.peerPreparationRef)),source=raw?.capture?.sourceRef??raw?.review?.sourceRef;
    if(!id(source)||raw?.deathRef!==ref)throw Error('Exact original lethal preparation required');
    const offer=knowledgeStore.proposal(c,'peer-pre-attack:'+hash([c,source])),r=offer?.request;
    if(!r||r.campaignId!==c||r.sourceRef!==source)throw Error('Exact saved lethal offer required');
    const paid=readLethalPayment(r),entry=lethalEntry(paid),proof=readDeliveredNarrative(turnStore,c,source),lineage=paid?.preparation,turn=turnStore.inspectNative(c,source);
    if(paid?.deathRef!==ref||paid.id!==cause.peerPreparationRef||entry?.causeHash!==hash(cause)||!matchesLethalOffer(offer,paid)||offer.id!=='peer-pre-attack:'+hash([c,source])||offer.planInputHash!==hash(offer.planInput)||hash(offer.planInput?.effect?.request)!==hash(r)||lineage?.offerHash!==hash(offer)||lineage.deliveryHash!==proof.receiptHash||proof.revision!==r.sourceRevision||proof.audience.source_ref!==source||proof.audience.campaign!==c||proof.audience.scene!==r.sceneId||proof.delivery.mode!=='private'||!turn.data.draft.receiptDependencies.some(d=>d.receiptRef===lineage.receiptRef&&d.receiptHash===lineage.receiptHash))throw Error('Exact original lethal delivery ancestry required');
    // Explicit withdrawal is already terminal, and wins over later death.
    if(readLethalPeerWithdrawal(r))return null;
    const expected=lethalTerminalEvidence(r);if(!expected)return null;
    const current=()=>{check();if(readLethalPeerWithdrawal(r)||hash(lethalTerminalEvidence(r))!==hash(expected)||hash(knowledgeStore.proposal(c,offer.id))!==hash(offer)||hash(readDeliveredNarrative(turnStore,c,source))!==hash(proof))throw Error('Original lethal closure changed');};
    return tx(current,()=>{const prior=readLethalPeerClosure(r);if(prior)return prior;db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,expected.id,JSON.stringify(expected));return expected;});
  }

  // SRD pp.53,67-68,73-74: Risk It All may restore a living target, but
  // the paid Deflecting contribution belongs to the original attack.
  // This is read-only private evidence, never an activation or GM grant.
  function inspectRecoveredLethalPeerPreparation(c,sourceRef,o,allowPlan=false){
    function capture(){
      o.check();
      const scope=inspectLethalPeerWithdrawal(c,sourceRef,o,allowPlan);
      if(!scope)return null;
      const offer=o.knowledgeStore.proposal(c,'peer-pre-attack:'+hash([c,sourceRef])),r=offer.request,paid=readLethalPayment(r);
      if(!paid?.deathRef||readLethalPeerWithdrawal(r)||readLethalPeerClosure(r)||ownerActionPlans.readNativeOwnerPreparationWithdrawal(c,sourceRef))return null;
      const death=pcLife.readIncomingDeathOutcome(c,paid.deathRef);
      if(death?.status!=='resolved'||death.after?.life?.deathState?.status!=='recovered')return null;
      const entry=lethalEntry(paid),t=entry.review.terms,a=t.actorId,life=pcLife.readPcLife(c,a),sheet=o.readActorSnapshot(c,a),choice=deathEvent(c,paid.deathRef,'choice');
      const contactRef=a===r.npcId?r.peerTargetRef:(r.additionalTargets??[r.additionalTarget]).find(v=>v?.npcId===a)?.targetRef;
      if(death.move!=='risk_it_all'||death.id!=='incoming-death-outcome:'+paid.deathRef||death.requestRef!=='incoming-death:'+paid.deathRef||death.causeRef!=='incoming-damage:'+paid.deathRef||death.choiceRef!==choice?.id||death.choiceHash!==hash(choice)||death.effectsCommitted!==true||death.after.life.deathState.request!==death.requestRef||death.after.life.actorId!==t.actorId||death.after.life.ownerUserId!==t.ownerUserId||death.after.life.controlRevision!==t.controlRevision||hash(death.before)!==hash(entry.after)||hash(death.actorBefore)!==entry.afterSheetHash||hash(life)!==hash(death.after)||hash(sheet)!==hash(death.actorAfter)||!ordinaryPcLifeReady(life.life)||life.defenses.hp.current>=life.defenses.hp.max||hash(life.defenses.armorSlots)!==hash(entry.after.defenses.armorSlots))throw Error('Exact current recovered lethal target required');
      // Do not derive a bonus from the newly depleted available slots or
      // perform another election. The original paid source fixes its basis.
      if(t.preAttackDefense.kind!=='evasion_armor_score')throw Error('Recovered lethal defense contribution requires native qualification');
      const modifier=peerAttackDefenseRollTerms({evasion:sheet.data.evasion,advantage:0,disadvantage:0,preAttackDefense:t.preAttackDefense},entry.choice.decision);
      if(modifier.difficulty<5||modifier.difficulty>30)throw Error('Recovered peer Difficulty outside native roll bounds');
      const s=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),gm=o.gmSourceAuthority.inspectReference(r.gmSourceRef,r.gmSourceRevision);
      // A resolved death changes the conversation epoch, not the original
      // paid choice. Receipt-only inspection retains exact current control,
      // message, channel and attendance while reconstructing that old epoch.
      let defender;
      try{defender=o.sourceAuthority.inspectReference(entry.choice.sourceRef,entry.choice.sourceRevision);}
      catch{defender=null;}
      const defenderVerified=defender?o.sourceAuthority.revalidate(defender)&&defender.principal===t.ownerUserId&&hash(defender.actors)===hash([t.actorId])&&hash(defender.recipients)===hash([t.ownerUserId]):(()=>{const proof=o.sourceAuthority.inspectReceiptSource(entry.choice.sourceRef,entry.choice.sourceRevision,{campaignId:c,sceneId:r.sceneId,actorId:t.actorId,ownerUserId:t.ownerUserId});return proof.purpose==='owner_receipt_read'&&proof.sourceRef===entry.choice.sourceRef&&proof.sourceRevision===entry.choice.sourceRevision&&hash(proof.recipientIds)===hash([t.ownerUserId]);})();
      const contact=targeting.inspectPcTarget(s,contactRef,o),range=encounters.inspectEncounterRange(c,r.sceneId,r.actorId,a,o),scene=o.readScene(c,r.sceneId),actor=o.readActor(c,a);
      if(hash(o.readActorSnapshot(c,r.actorId))!==entry.review.attackerSheetHash||hash(pcLife.readPcLife(c,r.actorId))!==entry.review.attackerLifeHash||!o.gmSourceAuthority.revalidate(gm)||gm.campaign!==c||gm.scene!==r.sceneId||o.gmSourceAuthority.inspectControl(gm).kind!=='world'||!defenderVerified||hash(contact)!==entry.review.contactHash||hash(range)!==entry.review.rangeHash||scene?.status!=='active'||(scene.authorityRevision??scene.revision)!==entry.review.sceneRevision||(scene.participantRevisions?.[a]??scene.revision)!==entry.review.attendanceRevision||actor?.controllerUserId!==t.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==t.controlRevision||!scene.participants.some(p=>p.actorId===t.actorId&&p.userId===t.ownerUserId&&p.presence==='present')||encounters.readOwnerSpotlightBusy(c,a))throw Error('Current original recovered peer frame required');
      const evidence={kind:'native_recovered_peer_preparation_review',campaignId:c,sceneId:r.sceneId,sourceRef,sourceRevision:r.sourceRevision,paymentRef:paid.id,paymentHash:hash(paid),deathRef:paid.deathRef,deathHash:hash(death),offerHash:hash(offer),currentTargetHash:hash(sheet),currentLifeHash:hash(life),modifier,requiresCurrentGmAdjudication:true,requiresLiveAudienceVerification:true,effectsCommitted:false,executionAuthority:false,publicationAuthority:false};
      if(!paid.entries)return evidence;
      // A recovered target does not authorize the original attack. Recheck
      // every original target and paid sibling with the native cohort reader.
      const cohort=pcAttack.inspectRecoveredAggregatePeerCohort(r,o,{...evidence,actorId:a});
      return {...evidence,kind:'native_recovered_aggregate_peer_preparation_review',actorId:a,cohort,sharedDifficulty:Math.min(...cohort.targets.map(v=>v.difficulty))};
    }
    const first=capture();o.check();if(hash(capture())!==hash(first))throw Error('Recovered lethal peer review changed');o.check();return first;
  }

  // Compile the original attempt using the existing owner-plan transaction.
  // The temporary internal qualifier cannot authorize activation or entropy.
  function recoveredSelection(c,sourceRef,verified,o){
    if(typeof o?.check!=='function'||!verified||Object.keys(verified).sort().join(',')!=='attackerAudienceFingerprint,attackerDeliveryHash,defenderAudienceFingerprint,defenderDeliveryHash,evidence')throw Error('Exact verified recovered plan evidence required');
    const key='peer-pre-attack:'+hash([c,sourceRef]),offer=o.knowledgeStore.proposal(c,key),r=offer?.request,ref='gm-roll-arbitration:'+hash([c,key]);
    function capture(){
      o.check();
      const evidence=inspectRecoveredLethalPeerPreparation(c,sourceRef,{...o,turnStore:o.turnStore??o.narrativeStore},true),claim=o.knowledgeStore.proposal(c,ref),selection=o.knowledgeStore.proposal(c,ref+':selection');
      if(!evidence||evidence.kind!=='native_recovered_peer_preparation_review'||hash(evidence)!==hash(verified.evidence)||!claim||claim.id!==ref||claim.kind!=='native_gm_recovered_peer_adjudication'||claim.campaignId!==c||claim.requestRef!==key||claim.sourceRef!==sourceRef||claim.sourceRevision!==r.sourceRevision||claim.evidenceHash!==hash(verified)||claim.status!=='claimed'||claim.executionAuthority!==false||claim.publicationAuthority!==false||hash(selection)!==hash({...claim,id:ref+':selection',kind:'native_gm_recovered_peer_selection',claimHash:hash(claim),decision:'retain',status:'recorded',effectsCommitted:false}))throw Error('Exact retained recovered GM selection required');
      const gm=o.gmSourceAuthority.inspectReference(claim.gmSourceRef,claim.gmSourceRevision);
      if(!o.gmSourceAuthority.revalidate(gm)||gm.campaign!==c||gm.scene!==r.sceneId||o.gmSourceAuthority.inspectControl(gm).kind!=='world'||hash(o.knowledgeStore.proposal(c,key))!==hash(offer))throw Error('Current recovered GM selection required');
      return {evidence,claim,selection};
    }
    const first=capture(),input={...offer.planInput,difficulty:first.evidence.modifier.difficulty};
    const check=()=>{if(hash(capture())!==hash(first))throw Error('Recovered plan authority changed');};
    return {first,input,check};
  }
  function withRecoveredPlan(c,sourceRef,verified,o,fn){
    if(recoveredPlanDraft)throw Error('Recovered peer preparation already active');
    const {first,input,check}=recoveredSelection(c,sourceRef,verified,o),token=Object.freeze({});
    recoveredPlanDraft={token,requestHash:hash(input.effect.request),modifier:first.evidence.modifier,verified:structuredClone(verified)};
    try{return fn(input,{...o,[recoveredPlanAuthority]:token,check});}finally{recoveredPlanDraft=null;}
  }
  function prepareRecoveredLethalPeerPlan(c,sourceRef,verified,o){
    return withRecoveredPlan(c,sourceRef,verified,o,(input,qualified)=>{
      return tx(qualified.check,()=>{
        const plan=ownerActionPlans.prepareNativeOwnerActionRollPlan(input,qualified);
        if(hash(plan.input)!==hash(input)||hash(plan.recoveredPeerEvidence)!==hash(verified)||read(c,plan.prospectiveRequest.id)||nativeRolls.readRequest(c,plan.prospectiveRequest.id)||readOwnerActionBinding(c,plan.prospectiveRequest.id))throw Error('Exact unactivated recovered roll plan required');
        return plan;
      });
    });
  }
  function activateRecoveredLethalPeerPlan(c,sourceRef,verified,o){
    return withRecoveredPlan(c,sourceRef,verified,o,(input,qualified)=>{
      const plan=ownerActionPlans.readNativeOwnerActionRollPlan(c,sourceRef);
      if(!plan||hash(plan.input)!==hash(input)||hash(plan.recoveredPeerEvidence)!==hash(verified))throw Error('Exact saved recovered roll plan required');
      qualified.check();
      const result=ownerActionPlans.activateNativeOwnerActionRoll(c,sourceRef,qualified);
      qualified.check();return result;
    });
  }
  // Only the synchronous native activation path can bridge an unbound plan.
  // Ordinary read/rebind/settlement may subsequently use the exact bound plan
  // and revalidated immutable GM evidence, never a new defender election.
  function readRecoveredPlanModifier(r,o){
    if(recoveredPlanDraft&&o[recoveredPlanAuthority]===recoveredPlanDraft.token&&hash(r)===recoveredPlanDraft.requestHash)return recoveredPlanDraft;
    const c=r.campaignId,plan=ownerActionPlans.readNativeOwnerActionRollPlan(c,r.sourceRef),verified=plan?.recoveredPeerEvidence,q=plan?.prospectiveRequest.id;
    if(!verified||hash(plan.input.effect.request)!==hash(r)||!readOwnerActionBinding(c,q)||read(c,q)?.status==='cancelled')return null;
    const {first,input}=recoveredSelection(c,r.sourceRef,verified,{...o,check:()=>{}});
    if(hash(input)!==hash(plan.input))throw Error('Exact bound recovered plan changed');
    return {modifier:first.evidence.modifier,verified};
  }
  function verifyRecoveredEntropy(c,q,o){
    const plan=ownerActionPlans.readNativeOwnerActionPlanForRequest(c,q),verified=plan?.recoveredPeerEvidence;
    if(!verified)return;
    const live=o.recoveredVerification;
    if(typeof live?.validate!=='function')throw Error('Live recovered peer roll authority required');
    const {validate,...proof}=live;
    validate();
    if(hash(proof)!==hash(verified)||!readRecoveredPlanModifier(plan.input.effect.request,o))throw Error('Exact live recovered peer roll authority required');
  }
  function settlePeerHit(c,q,choiceRef,o,preview=false){
    if(![c,q,choiceRef].every(id)||typeof o?.check!=='function'||typeof o.readArmorChoice!=='function'||typeof o.readActorSnapshot!=='function')throw Error('Exact affected-owner peer damage choice required');
    function evidence(){
      o.check();const hit=readPeerHit(c,q);
      if(!hit)throw Error('Committed peer hit required');
      const t=hit.peerTarget,ref=hit.id,prior=damageEvent(c,ref),choice=o.readArmorChoice(c,choiceRef),scope={campaignId:c,sceneId:hit.sceneId,actorId:t.actorId,ownerUserId:t.ownerUserId};
      if(choice?.id!==choiceRef||choice.kind!=='incoming_armor_choice'||choice.attackRef!==ref||choice.actorId!==t.actorId||choice.ownerUserId!==t.ownerUserId||choice.controlRevision!==t.controlRevision||choice.campaignId!==c||choice.sceneId!==hit.sceneId||choice.resultRef!==hit.id||choice.resultHash!==hash(hit)||choice.termsHash!==hash(t)||typeof choice.useArmor!=='boolean')throw Error('Exact private peer Armor choice required');
      inspectOwnerReceiptSource(o.sourceAuthority,choice,scope,{privateAudience:true});
      if(!prior){
        const target=o.readActorSnapshot(c,t.actorId),life=pcLife.readPcLife(c,t.actorId),source=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision),control=o.sourceAuthority.inspectControl(source),event=o.sourceAuthority.eventForReference(source.id);
        if(hash(target)!==t.sheetHash||hash(life)!==t.lifeHash||!o.sourceAuthority.revalidate(source)||control.kind!=='pc'||control.role!=='owner'||control.actorId!==t.actorId||o.readMessage(c,event.messageId)?.origin!=='discord_component')throw Error('Current affected-owner peer damage state and observed private choice required');
      }
      const diceDefense=t.damageDiceDefense?readPeerDamageDiceDefense(c,q):null;
      if(t.damageDiceDefense&&!diceDefense)throw Error('Affected owner damage dice defense must resolve first');
      const defenses=peerArmorDefenses(hit);
      // SRD pp. 50, 58-60, 67, 69, 72: derive incoming riders from the
      // committed source attack, never from the defender choice or a model.
      const riders=weaponTargetRiders(hit.weapon,hit.damage,ownerActionPlans.readNativeOwnerActionIntrinsic(c,hit.requestRef).result.duality,{paidDrain:hit.request.successDrain===true});
      if(hash(riders)!==hash(hit.riders??null))throw Error('Exact saved peer weapon riders required');
      const attack={id:ref,campaignId:c,sceneId:hit.sceneId,actorId:t.actorId,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision,resultRef:hit.id,resultHash:hash(hit),termsHash:hash(t),sourceRef:choice.sourceRef,sourceRevision:choice.sourceRevision,damage:Math.max(0,(diceDefense?.damage??hit.damage).total),major:t.major,severe:t.severe,...(t.hpMarkStress?{retaliation:{requestRef:hit.requestRef,source:t.hpMarkStress}}:{}),defenses,...(riders?{riders}:{})};
      return {hit,attack,choice};
    }
    const first=evidence(),fingerprint=hash(first),check=()=>{if(hash(evidence())!==fingerprint)throw Error('Peer damage evidence changed');};
    const parent=first.hit.requestRef,prior=damageEvent(c,first.attack.id),intrinsic=ownerActionPlans.readNativeOwnerActionIntrinsic(c,parent);
    const current=()=>{check();if(!damageEvent(c,first.attack.id)&&hash(read(c,parent))!==hash(intrinsic.actionAfter))throw Error('Peer attack lifecycle requires settlement before GM continuation');};
    return executeIncomingDamage({campaignId:c,attackRef:first.attack.id,expectedRevision:first.hit.peerTarget.defenseRevision},{check:current,readAttack:()=>evidence().attack,readArmorChoice:()=>evidence().choice,rng:o.rng??d},preview,receipt=>{
      const action=read(c,parent);
      if(prior||hash(action)!==hash(intrinsic.actionAfter))throw Error('Peer attack lifecycle changed');
      if(sourceWeaponDamageRule(first.hit.weapon)?.targetCondition||first.hit.request.successCondition)internalWeaponCondition(c,receipt);
      if(first.hit.hostileCohort||first.hit.parentRef)completeMixedPeerParent(c,first.hit);
      else if(intrinsic.result.duality!=='Fear')db.prepare('UPDATE vk3_actions SET data=? WHERE campaign=? AND id=?').run(JSON.stringify({...action,status:'resolved',revision:action.revision+1}),c,q);
    });
  }
  function closeDeathInterruptedAction(c,attackRef,{check}){
    if(!rulesEnabled||![c,attackRef].every(id)||typeof check!=='function')throw new Error('Native death interruption authority required');
    return tx(check,()=>{
      const rows=db.prepare("SELECT request FROM vk3_fear_reservations WHERE campaign=? AND json_extract(data,'$.incoming.terms.id')=? LIMIT 2").all(c,attackRef);
      if(!rows.length)return null;
      if(rows.length!==1)throw new Error('Ambiguous interrupted death cause');
      const q=rows[0].request;
      // A spotlight attack interrupted no owner action; only complete it.
      if(rules.readNpcSpotlightAnchor(c,q)){const death=pcLife.readIncomingDeathOutcome(c,attackRef);if(death?.status==='resolved')nativeFear.completeIncoming(c,q,{check,readDamage:damageEvent,readDeathEligibility:(campaign,ref)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaign,'incoming-death:'+ref)),readDeathOutcome:pcLife.readIncomingDeathOutcome});if(death?.status==='resolved')settleNpcPostAttackMovement(c,q,{check});return null;}
      const row=nativeFear.read(c,q),r=nativeRolls.readRequest(c,q),a=read(c,q),hold=nativeRolls.readFearHold(c,q),death=pcLife.readIncomingDeathOutcome(c,attackRef);
      if(!death||death.status!=='resolved')return null;
      const key='death-interrupted-action:'+hash([c,q]),prior=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));
      const t=row?.incoming?.terms;
      if(!r||!a||!t||!hold||hold.decisionRef!==t.decisionRef||t.id!==attackRef||t.campaignId!==c||t.actorId!==a.actorId||t.ownerUserId!==a.ownerUserId||t.sceneId!==a.sceneId||r.actorId!==a.actorId||r.ownerUserId!==a.ownerUserId||r.sceneId!==a.sceneId||r.sourceRef!==a.sourceRef||r.sourceRevision!==a.sourceRevision||r.controlRevision!==t.controlRevision||death.after?.life?.actorId!==a.actorId||death.after.life.ownerUserId!==a.ownerUserId||death.after.life.controlRevision!==t.controlRevision||nativeRolls.readDiceAttempt(c,q)||nativeRolls.readResultForRequest(c,q))throw new Error('Exact unrolled death-interrupted action required');
      if(prior){
        if(prior.deathHash!==hash(death)||hash(prior.actionAfter)!==hash(a)||hold.status!=='terminated'||hold.terminationRef!==key||hash(row.completion)!==prior.completionHash)throw new Error('Immutable death interruption closure conflict');
        return prior;
      }
      if(a.kind!=='ordinary_roll'||a.status!=='awaiting_player_roll'||a.effectsCommitted!==false||hold.status!=='held')throw new Error('Current held unrolled action required');
      const completion=nativeFear.completeIncoming(c,q,{check,readDamage:damageEvent,readDeathEligibility:(campaign,ref)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaign,'incoming-death:'+ref)),readDeathOutcome:pcLife.readIncomingDeathOutcome});
      if(completion.deathOutcomeRef!==death.id||completion.deathOutcomeHash!==hash(death))throw new Error('Exact resolved death completion required');
      const transitionReceipt=transition({campaignId:c,actionId:q,expectedRevision:a.revision,sourceRef:key+':cancel',to:'cancelled'},{check});
      const receipt={id:key,kind:'native_death_interrupted_action_closure',campaignId:c,requestRef:q,attackRef,actorId:a.actorId,ownerUserId:a.ownerUserId,sceneId:a.sceneId,deathHash:hash(death),completionHash:hash(completion),deathStatus:death.after.life.deathState.status,actionAfter:transitionReceipt.after,requiresFreshDeclaration:completion.originalActionBlocked===false,effectsCommitted:false};
      db.prepare('UPDATE vk3_roll_fear_holds SET data=? WHERE campaign=? AND request=?').run(JSON.stringify({...hold,status:'terminated',completion,terminationRef:key}),c,q);
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,key,JSON.stringify(receipt));return receipt;
    });
  }
  // Withdrawal is a new owner decision, not permission to rewrite the
  // old declaration or undo any committed incoming attack.
  // Native GM revocation of an attack that is no longer accessible. This is
  // not owner cancellation of a valid threat or a refund of spent Fear.
  function cancelRevokedFearAttack(gm,c,q,options){
    if(!rulesEnabled||![c,q].every(id)||typeof options?.check!=='function')throw new Error('Native GM revoked attack recovery required');
    const {gmSourceAuthority,readActor,readScene}=options,key='gm-revoked-fear:'+hash([c,q]);
    function capture(){
      options.check();
      if(!gmSourceAuthority.revalidate(gm)||gm.campaign!==c||gmSourceAuthority.inspectControl(gm).kind!=='world')throw new Error('Current independent GM recovery frame required');
      const r=nativeRolls.readRequest(c,q),a=read(c,q),actor=r&&readActor(c,r.actorId),scene=readScene(c,gm.scene),row=nativeFear.read(c,q),hold=nativeRolls.readFearHold(c,q),t=row?.terms;
      if(!r||!a||a.kind!=='ordinary_roll'||a.status!=='awaiting_player_roll'||a.effectsCommitted!==false||a.actorId!==r.actorId||a.ownerUserId!==r.ownerUserId||a.sceneId!==gm.scene||r.sceneId!==gm.scene||a.sourceRef!==r.sourceRef||a.sourceRevision!==r.sourceRevision||actor?.kind!=='pc'||actor.status!=='active'||actor.ownerUserId!==r.ownerUserId||actor.controllerUserId!==r.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==r.controlRevision||actor.sceneId!==r.sceneId||scene?.status!=='active'||!scene.participants.some(p=>p.actorId===r.actorId&&p.userId===r.ownerUserId&&['present','late','guest'].includes(p.presence))||!t||t.campaignId!==c||t.requestRef!==q||t.sceneId!==r.sceneId||t.actorId!==r.actorId||t.ownerUserId!==r.ownerUserId||t.controlRevision!==r.controlRevision||t.baseCost!==1||t.printedFearCost!==0||hash(t)!==row.bindingHash||hold?.decisionRef!==t.decisionRef||hold.campaignId!==c||hold.requestRef!==q||nativeRolls.readDiceAttempt(c,q)||nativeRolls.readResultForRequest(c,q)||featureUsage.api.readFeatureUseClaim(c,q)||actionRolls.readActionRollSettlement(c,q))throw new Error('Exact current unrolled affected owner and Fear ancestry required');
      return {r,a,row,hold,t};
    }
    let initial,receipt;
    const current=()=>{
      const now=capture();
      if(receipt){
        if(hash(decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key)))!==hash(receipt)||hash(now.row)!==hash(receipt.reservationAfter)||hash(now.hold)!==hash(receipt.holdAfter)||hash(now.a)!==hash(receipt.action)||hash(nativeFear.readPool(c))!==hash(receipt.poolAfter))throw new Error('Revoked attack closure changed');
      }else if(initial&&hash(now)!==hash(initial))throw new Error('Revoked attack recovery evidence changed');
      if(initial){
        const access=encounters.inspectEncounterAttackAccess(c,now.r.sceneId,now.t.npcId,now.r.actorId,options);
        if(hash(access)!==hash(initialAccess))throw new Error('Attack access changed during recovery');
      }
    };
    let initialAccess;
    return tx(current,()=>{
      const before=capture(),{r,a,row,hold,t}=before,prior=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));
      if(prior){
        if(prior.kind!=='native_gm_revoked_fear_attack'||hash(row)!==hash(prior.reservationAfter)||hash(hold)!==hash(prior.holdAfter)||hash(a)!==hash(prior.action))throw new Error('Immutable revoked attack recovery conflict');
        return prior;
      }
      if(row.status!=='announced'||hold.status!=='held'||row.publication?.status!=='delivered'||row.publication.attemptCount!==1||row.notice?.status!=='delivered'||row.notice.bindingHash!==row.bindingHash||row.notice.attemptId!==row.publication.attemptId||row.notice.messageId!==row.publication.messageId||row.notice.actorId!==r.actorId||row.notice.npcId!==t.npcId||hash(row.notice.recipientIds)!==hash([r.ownerUserId])||row.incoming?.drawAttempt||row.incoming?.result||row.incoming?.effectsCommitted!==undefined&&row.incoming.effectsCommitted!==false||row.completion||row.incoming&&(hash(row.incoming.terms)!==row.incoming.termsHash||row.incoming.terms.requestRef!==q||row.incoming.terms.actorId!==r.actorId||row.incoming.terms.npcId!==t.npcId||row.incoming.terms.decisionRef!==t.decisionRef||row.incoming.terms.campaignId!==c||row.incoming.terms.sceneId!==r.sceneId||row.incoming.terms.sourceRef!==r.sourceRef||row.incoming.terms.sourceRevision!==r.sourceRevision||damageEvent(c,row.incoming.terms.id)||db.prepare('SELECT 1 FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'incoming-death:'+row.incoming.terms.id)))throw new Error('Only delivered unexecuted GM interruption may be revoked');
      initialAccess=encounters.inspectEncounterAttackAccess(c,r.sceneId,t.npcId,r.actorId,options);
      if(!npcCannotAttack(c,r.sceneId,t.npcId,r.actorId,options))throw new Error('Explicit current GM attack access revocation required');
      initial=before;current();
      const poolBefore=nativeFear.readPool(c),reservationAfter={...row,status:'cancelled',recoveryKind:'revoked_attack_access',revocationRef:key,history:[...row.history,{status:'cancelled',revocationRef:key}]},holdAfter={...hold,status:'cancelled'};
      db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify(reservationAfter),c,q);
      db.prepare('UPDATE vk3_roll_fear_holds SET data=? WHERE campaign=? AND request=?').run(JSON.stringify(holdAfter),c,q);
      const poolAfter=nativeFear.readPool(c);
      if(poolBefore.amount!==poolAfter.amount||poolBefore.reserved-poolAfter.reserved!==1)throw new Error('Revocation may release only unspent Fear');
      receipt={id:key,kind:'native_gm_revoked_fear_attack',campaignId:c,requestRef:q,gmSourceRef:gm.id,gmSourceRevision:gm.revision,access:initialAccess,action:a,reservationBefore:row,reservationAfter,holdBefore:hold,holdAfter,poolBefore,poolAfter,effectsCommitted:false};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,key,JSON.stringify(receipt));
      return receipt;
    });
  }

  // SRD 2.0 pp. 48-51: a defeated adversary, or one that can no longer reach its target, makes no attack.
  function npcCannotAttack(c,s,npc,pc,o){
    if(encounters.inspectEncounterNpc(c,s,npc,o).hp.current<=0)return true;
    try{return encounters.inspectEncounterAttackAccess(c,s,npc,pc,o).availability==='unavailable';}catch{return false;}
  }
  // Release an enemy spotlight attack that never rolled, with any Fear it reserved, so its target can act.
  function cancelEndedSpotlightAttack(gm,c,q,options){
    if(!rulesEnabled||![c,q].every(id)||typeof options?.check!=='function')throw new Error('Native GM spotlight release required');
    const {gmSourceAuthority}=options;
    const current=()=>{options.check();if(!gmSourceAuthority.revalidate(gm)||gm.campaign!==c||gmSourceAuthority.inspectControl(gm).kind!=='world')throw new Error('Current independent GM recovery frame required');};
    return tx(current,()=>{
      const anchor=rules.readNpcSpotlightAnchor(c,q),row=nativeFear.read(c,q);
      if(!anchor||anchor.sceneId!==gm.scene)throw new Error('Exact enemy spotlight attack required');
      if(row?.status==='cancelled')return row;
      if(row&&(!['awaiting_announcement','announced'].includes(row.status)||row.incoming?.drawAttempt||row.incoming?.result||row.completion))throw new Error('Unrolled enemy attack required');
      if(!npcCannotAttack(c,anchor.sceneId,anchor.npcId,anchor.actorId,options))throw new Error('Enemy can still make this attack');
      const terms=row?.terms??{campaignId:c,requestRef:q,sceneId:anchor.sceneId,npcId:anchor.npcId,actorId:anchor.actorId,ownerUserId:anchor.ownerUserId,baseCost:0};
      const after={...(row??{terms,bindingHash:hash(terms),fingerprint:null}),status:'cancelled',recoveryKind:'attack_ended',history:[...(row?.history??[]),{status:'cancelled'}]};
      db.prepare('INSERT OR REPLACE INTO vk3_fear_reservations VALUES(?,?,?)').run(c,q,JSON.stringify(after));
      return after;
    });
  }

  // SRD pp. 47-50,53,92; Agency-Preserving section 4. Receipt-only
  // projection of the exact cancelled recovered owner roll. Never re-arm
  // the original plan, authorize a new choice, or call the withdrawal writer.
  function readOwnerRollWithdrawal(c,q){
    if(![c,q].every(id))throw Error('Exact native withdrawal reference required');
    const a=read(c,q);
    if(a?.status!=='cancelled')return null;
    const b=ownerActionPlans.readBinding(c,q),p=b&&ownerActionPlans.readNativeOwnerActionPlanForRequest(c,q),r=nativeRolls.readRequest(c,q);
    if(!p?.recoveredPeerEvidence||b.planRef||ownerActionPlans.readNativeOwnerActionReplacement(c,q))return null;
    const key='owner-roll-withdrawal:'+hash([c,q]),v=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));
    if(!v)return null;
    const owner=v.owner,request=p.input.effect.request,paid=pcAttack.readPeerPreAttackPayment(request),e=p.recoveredPeerEvidence.evidence;
    if(v.id!==key||v.kind!=='native_owner_roll_withdrawal'||v.campaignId!==c||v.requestRef!==q||v.effectsCommitted!==false||a.effectsCommitted!==false||hash(v.actionAfter)!==hash(a)||
       a.kind!=='ordinary_roll'||a.id!==q||a.campaignId!==c||a.actorId!==b.actorId||a.ownerUserId!==b.ownerUserId||a.sceneId!==b.sceneId||a.sourceRef!==b.sourceRef||a.sourceRevision!==b.sourceRevision||
       !r||hash({...r,status:'awaiting_notice'})!==hash({...p.prospectiveRequest,status:'awaiting_notice'})||
       !owner||Object.keys(owner).sort().join(',')!=='actorId,controlRevision,interactionId,ownerUserId,sceneId'||!Object.values(owner).every(id)||owner.actorId!==a.actorId||owner.ownerUserId!==a.ownerUserId||owner.sceneId!==a.sceneId||owner.controlRevision!==r.controlRevision||
       !paid?.deathRef||paid.id!==e?.paymentRef||hash(paid)!==e.paymentHash||paid.deathRef!==e.deathRef||hash(pcLife.readIncomingDeathOutcome(c,paid.deathRef))!==e.deathHash||
       hash(v.holdAfter)!==hash(nativeRolls.readFearHold(c,q))||hash(v.reservation)!==hash(nativeFear.read(c,q))||
       pcAttack.readPcAttackDamageClaim(c,q)||nativeRolls.readDiceAttempt(c,q)||nativeRolls.readResultForRequest(c,q)||featureUsage.api.readFeatureUseClaim(c,q)||actionRolls.readActionRollSettlement(c,q)||ownerActionPlans.readNativeOwnerActionIntrinsic(c,q))throw Error('Exact withdrawn recovered owner roll required');
    return v;
  }
  function withdrawOwnerRoll(c,q,owner,{check,knowledgeStore}){
    if(!rulesEnabled||![c,q,owner.actorId,owner.ownerUserId,owner.sceneId,owner.controlRevision,owner.interactionId].every(id)||typeof check!=='function')throw new Error('Observed native owner withdrawal required');
    return tx(check,()=>{
      const a=read(c,q),r=nativeRolls.readRequest(c,q),hold=nativeRolls.readFearHold(c,q),reservation=nativeFear.read(c,q),key='owner-roll-withdrawal:'+hash([c,q]);
      if(!a||!r||a.kind!=='ordinary_roll'||a.actorId!==owner.actorId||a.ownerUserId!==owner.ownerUserId||a.sceneId!==owner.sceneId||r.actorId!==a.actorId||r.ownerUserId!==a.ownerUserId||r.sceneId!==a.sceneId||r.controlRevision!==owner.controlRevision||r.sourceRef!==a.sourceRef||r.sourceRevision!==a.sourceRevision)throw new Error('Exact native owned roll required');
      const prior=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));
      if(prior){
        if(hash(prior.actionAfter)!==hash(a)||hash(prior.holdAfter)!==hash(hold)||hash(prior.reservation)!==hash(reservation))throw new Error('Immutable withdrawal conflict');
        return prior;
      }
      if(!['pending','awaiting_notice','awaiting_player_roll'].includes(a.status)||a.effectsCommitted!==false||nativeRolls.readDiceAttempt(c,q)||nativeRolls.readResultForRequest(c,q)||featureUsage.api.readFeatureUseClaim(c,q)||actionRolls.readActionRollSettlement(c,q))throw new Error('Only an unrolled action without a claimed outcome can be withdrawn');
      // An announced, executing or ambiguous Fear interruption is independent
      // GM authority. The owner cannot cancel its consequences by withdrawal.
      if(reservation&&!['completed','cancelled'].includes(reservation.status))throw new Error('Incoming interruption must resolve before withdrawal');
      if(hold&&(!reservation||!['held','completed','cancelled'].includes(hold.status)||reservation.terms?.decisionRef!==hold.decisionRef))throw new Error('Exact terminal interruption required before withdrawal');
      if(reservation&&!hold)throw new Error('Native interruption hold missing');
      if(reservation?.status==='completed'&&(!reservation.completion||reservation.completion.originalActionBlocked!==false))throw new Error('Death or interruption closure requires its native workflow');
      inspectPostHitInterruption(c,q,knowledgeStore);
      const after=transition({campaignId:c,actionId:q,expectedRevision:a.revision,sourceRef:key+':cancel',to:'cancelled'},{check}).after;
      const holdAfter=hold?{...hold,status:'terminated',terminationRef:key}:null;
      if(holdAfter)db.prepare('UPDATE vk3_roll_fear_holds SET data=? WHERE campaign=? AND request=?').run(JSON.stringify(holdAfter),c,q);
      const receipt={id:key,kind:'native_owner_roll_withdrawal',campaignId:c,requestRef:q,owner:structuredClone(owner),actionAfter:after,holdAfter,reservation,effectsCommitted:false};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,key,JSON.stringify(receipt));return receipt;
    });
  }
  // Changed printed terms are a new preparation, not an edit of the old
  // owner notice or authorization to roll. Retire and create atomically.
  const replacementKey=q=>'feature-roll-replacement:'+hash(q),predecessorKey=q=>'feature-roll-predecessor:'+hash(q);
  const actionEvent=(c,key)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key));
  function readFeatureRollPredecessor(c,q){
    const row=actionEvent(c,predecessorKey(q));
    if(!row)return null;
    const pointer=actionEvent(c,replacementKey(row.oldRequestRef));
    if(row.kind!=='native_feature_roll_replacement'||row.campaignId!==c||row.newRequestRef!==q||pointer?.receiptRef!==row.id||pointer.receiptHash!==hash(row)||pointer.newRequestRef!==q||row.id!==predecessorKey(q)||hash(featureUsage.api.readFeatureUseBinding(c,q))!==row.newBindingHash||hash(featureUsage.api.readFeatureUseBinding(c,row.oldRequestRef))!==row.oldBindingHash||hash(read(c,row.oldRequestRef))!==hash(row.oldActionAfter))throw new Error('Exact native replacement history required');
    if(row.experienceRef){
      const old=nativeRolls.readRequest(c,row.oldRequestRef),next=nativeRolls.readRequest(c,q);
      if(!old||!next||!verifyPaidModifierTransition(actionEvent,c,old,next,row,next.adjudicationRef))throw Error('Exact feature Experience replacement ancestry required');
    }
    return row;
  }
  function readFeatureRollReplacement(c,q){
    const pointer=actionEvent(c,replacementKey(q));
    if(!pointer)return null;
    const row=readFeatureRollPredecessor(c,pointer.newRequestRef);
    if(row?.oldRequestRef!==q)throw new Error('Exact native replacement pointer required');
    return row;
  }
  // SRD pp. 48, 51: an unrolled replacement inherits the same legal travel.
  // Only verified cancelled predecessors of this exact request are exempt
  // from the movement busy guard, including the in-transaction predecessor
  // before the replacement receipt can be written.
  let pendingFeatureReplacement=null;
  function readFeatureRollExperience(c,q){
    const prior=readFeatureRollPredecessor(c,q);
    return prior?.experienceRef?actionEvent(c,prior.experienceRef):null;
  }
  // SRD pp.49,83. A paid feature term must belong to the actual native
  // replacement or its in-transaction predecessor, not an arbitrary ref.
  function readFeatureExperienceModifiers(source,a,actor){
    const c=source.campaign,q=ordinaryRollRequestId(source,a),paid=actionEvent(c,experienceCostKey(a.id)),refs=a.modifierRefs.filter(v=>v.startsWith('owner-action-experience:'));
    if(!paid&&!refs.length)return [];
    const pending=pendingFeatureReplacement?.campaignId===c&&pendingFeatureReplacement.newRequestRef===q?pendingFeatureReplacement:null;
    const prior=pending??readFeatureRollPredecessor(c,q),old=prior&&nativeRolls.readRequest(c,prior.oldRequestRef),b=old&&featureUsage.api.readFeatureUseBinding(c,old.id);
    if(!paid||!prior||!old||!b||prior.experienceRef!==paid.id||prior.experienceHash!==hash(paid)||paid.approval?.requestRef!==old.id||paid.approval.requestHash!==hash(old)||paid.approval.bindingHash!==hash(b)||paid.approval.interactionId!==prior.interactionId||read(c,old.id)?.status!=='cancelled'||hash(paid.inherited??[])!==hash(paidOwnerModifierRefs(old,'experience'))||paidOwnerModifierRefs(old,'helper').length||paid.inheritedHelp||paid.inheritedHelps)throw Error('Exact feature Experience payment ancestry required');
    const inherited=(paid.inherited??[]).map(v=>{const row=actionEvent(c,v.id);if(!row||hash(row)!==v.hash)throw Error('Exact inherited paid modifier receipt required');return row;});
    const rows=[...inherited,paid].map(row=>inspectPaidExperienceModifier(db,c,row,source,actor,row===paid?a.id:null));
    if(hash(refs)!==hash(rows.map(v=>v.id)))throw Error('Complete paid feature Experience terms required');
    return rows;
  }
  function featureMovementPredecessors(c,q){
    let ref=q,ids=[];
    if(pendingFeatureReplacement?.campaignId===c&&pendingFeatureReplacement.newRequestRef===q){
      ref=pendingFeatureReplacement.oldRequestRef;
      if(read(c,ref)?.status!=='cancelled')throw Error('Exact retired feature movement predecessor required');
      ids.push(ref);
    }
    for(let i=0;i<16;i++){
      const row=readFeatureRollPredecessor(c,ref);
      if(!row)return ids;
      if(ids.includes(row.oldRequestRef))throw Error('Cyclic feature movement predecessor');
      ids.push(row.oldRequestRef);ref=row.oldRequestRef;
    }
    if(readFeatureRollPredecessor(c,ref))throw Error('Feature movement replacement history requires curation');
    return ids;
  }
  function replaceFeatureOwnerRollAction(renewal,request,useInput,options){
    const experience=renewal?.experience;
    if(!rulesEnabled||!renewal||Object.keys(renewal).sort().join(',')!==(experience?'experience,interactionId,oldRequestRef':'interactionId,oldRequestRef')||![renewal.interactionId,renewal.oldRequestRef].every(id)||experience&&(typeof experience!=='object'||Array.isArray(experience)||Object.keys(experience).sort().join(',')!=='approvalHash,name'||!id(experience.name)||!/^[a-f0-9]{64}$/.test(experience.approvalHash))||typeof options?.check!=='function')throw new Error('Exact native roll replacement required');
    const c=request.campaignId,q=renewal.oldRequestRef;
    let receipt=null,initial=null;
    function capture(){
      const old=nativeRolls.readRequest(c,q),a=read(c,q),b=featureUsage.api.readFeatureUseBinding(c,q),notice=old&&nativeRolls.readDelivery(c,old.noticeRef);
      if(!old||!a||!b||q===request.id||a.kind!=='ordinary_roll'||a.effectsCommitted!==false||!['actorId','ownerUserId','sceneId','sourceRef','sourceRevision'].every(k=>old[k]===request[k]&&a[k]===old[k]&&b[k]===old[k])||old.controlRevision!==request.controlRevision||b.controlRevision!==old.controlRevision||b.requestHash!==hash({...old,status:'awaiting_notice'})||hash(b.input.locator)!==hash(useInput.locator)||b.input.targetRef!==useInput.targetRef||hash(b.input.movement??null)!==hash(useInput.movement??null)||hash(b.input.forced??null)!==hash(useInput.forced??null)||notice?.status!=='delivered'||notice.termHash!==old.termProof?.hash||nativeRolls.readDiceAttempt(c,q)||nativeRolls.readResultForRequest(c,q)||featureUsage.api.readFeatureUseClaim(c,q)||actionRolls.readActionRollSettlement(c,q)||nativeRolls.readFearHold(c,q)||nativeFear.read(c,q))throw new Error('Current exact unrolled feature without interruption required');
      if(!experience&&(old.experience||!['difficulty','stakes','modifier','experience','advantage','disadvantage'].some(k=>old[k]!==request[k])))throw new Error('No changed printed roll terms to replace, or paid Experience requires fresh owner declaration');
      return {old,a,b,notice};
    }
    const current=()=>{
      options.check();
      const now=capture();
      if(receipt){
        if(hash(now.a)!==hash(receipt.oldActionAfter)||hash(read(c,request.id))!==hash(receipt.newAction)||hash(featureUsage.api.readFeatureUseBinding(c,request.id))!==receipt.newBindingHash||hash(readFeatureRollReplacement(c,q))!==hash(receipt))throw new Error('Native replacement changed during commit');
      }else if(initial&&(hash(now)!==hash(initial)||now.a.status!=='awaiting_player_roll'))throw new Error('Native original roll changed');
    };
    return tx(current,()=>{
      initial=capture();
      if(initial.a.status!=='awaiting_player_roll'||initial.old.status!=='awaiting_player_roll'||readFeatureRollReplacement(c,q)||read(c,request.id)||nativeRolls.readRequest(c,request.id))throw new Error('Only a current delivered unrolled request may be replaced');
      const pass=rules.inspectGmRollPass(c,q,options),previous=readFeatureRollPredecessor(c,q),depth=(previous?.depth??0)+1;
      if(depth>16)throw new Error('Native roll replacement history requires curation');
      if(experience)featureUsage.api.inspectFeatureUseBinding(c,q,options);
      const oldActionAfter=transition({campaignId:c,actionId:q,expectedRevision:initial.a.revision,sourceRef:replacementKey(q)+':cancel',to:'cancelled'},{check:options.check}).after;
      let saved,paid=null;
      if(pendingFeatureReplacement)throw Error('Nested feature replacement unavailable');
      pendingFeatureReplacement={campaignId:c,newRequestRef:request.id,oldRequestRef:q,interactionId:renewal.interactionId};
      try{
        if(experience){
          const {old,b}=initial,source=options.sourceAuthority.inspectReference(old.sourceRef,old.sourceRevision),actor=options.readActorSnapshot(c,old.actorId),owner={interactionId:renewal.interactionId},approval=options.knowledgeStore?.proposal(c,'native-experience-approval:'+hash([c,owner.interactionId])),ref=request.adjudicationRef;
          paid=commitOwnerExperiencePayment(db,{c,q,ref,old:b,r:old,owner,source,actor,experience,approval,inherited:paidOwnerModifierRefs(old,'experience'),inheritedHelps:[],readPcLife:pcLife.readPcLife});
          Object.assign(pendingFeatureReplacement,{experienceRef:paid.id,experienceHash:hash(paid)});
          const next=options.preparation.previewRequest(source,old.actorId,{adjudication_ref:ref});
          if(next.id!==request.id||next.experience!==old.experience+paid.experience.amount||['difficulty','stakes','modifier','advantage','disadvantage','controlRevision'].some(k=>next[k]!==old[k])||!verifyPaidModifierTransition(actionEvent,c,old,next,{oldRequestRef:q,interactionId:renewal.interactionId,experienceRef:paid.id,experienceHash:hash(paid)},ref))throw Error('Exact paid feature Experience replacement terms required');
          request=next;
        }
        saved=prepareFeatureOwnerRollAction(request,useInput,options);
      }finally{pendingFeatureReplacement=null;}
      if(saved.binding.targetActorId!==initial.b.targetActorId||saved.binding.feature!==initial.b.feature||saved.binding.ruleHash!==initial.b.ruleHash||saved.binding.identityHash!==initial.b.identityHash||hash(saved.binding.paidRollModifier??null)!==hash(initial.b.paidRollModifier??null))throw new Error('Replacement cannot change feature or target');
      receipt={id:predecessorKey(request.id),kind:'native_feature_roll_replacement',campaignId:c,sceneId:request.sceneId,actorId:request.actorId,ownerUserId:request.ownerUserId,sourceRef:request.sourceRef,sourceRevision:request.sourceRevision,interactionId:renewal.interactionId,oldRequestRef:q,newRequestRef:request.id,rootRequestRef:previous?.rootRequestRef??q,depth,oldBindingHash:hash(initial.b),newBindingHash:hash(saved.binding),priorPass:pass,oldActionAfter,newAction:read(c,request.id),...(paid?{experienceRef:paid.id,experienceHash:hash(paid)}:{}),effectsCommitted:false};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,replacementKey(q),JSON.stringify({receiptRef:receipt.id,receiptHash:hash(receipt),newRequestRef:request.id}));
      return saved;
    });
  }
  function prepareOwnerRollAction(input,{check}){
    if(!rulesEnabled)throw new Error('Integrated native rules store required');
    return tx(check,()=>{
      // SRD 2.0 pp. 50, 72, 92: an affected owner must resolve pending damage first.
      if(encounters.readPeerDefenseBusy(input.campaignId,input.actorId))throw Error('Pending incoming damage blocks a new owner roll');
      const request=rules.rolls.createRequest(input,{check});
      create({id:request.id,campaignId:request.campaignId,actorId:request.actorId,ownerUserId:request.ownerUserId,sceneId:request.sceneId,sourceRef:request.sourceRef,sourceRevision:request.sourceRevision,kind:'ordinary_roll'},{check});
      transition({campaignId:request.campaignId,actionId:request.id,expectedRevision:1,sourceRef:`${request.id}:prepared`,to:'awaiting_notice'},{check});
      return request;
    });
  }
  function prepareFeatureOwnerRollAction(request,useInput,options){
    if(!rulesEnabled||typeof options?.check!=='function'||typeof options.preparation?.previewRequest!=='function'||typeof options.sourceAuthority?.inspectReference!=='function'||request?.id!==useInput?.requestRef||request.campaignId!==useInput.campaignId)throw new Error('Integrated source-qualified feature preparation required');
    const signature=hash([request,useInput]);
    const check=()=>{options.check();if(hash([request,useInput])!==signature)throw new Error('Feature preparation changed');const source=options.sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision),preview=options.preparation.previewRequest(source,request.actorId,{adjudication_ref:request.adjudicationRef});if(hash({...preview,status:'awaiting_notice'})!==hash({...request,status:'awaiting_notice'}))throw new Error('Current native feature preparation terms required');};
    return tx(check,()=>{const saved=prepareOwnerRollAction(request,{check}),binding=featureUsage.api.bindFeatureUse(useInput,options);return {request:saved,binding};});
  }
  // SRD pp. 48-49, 86-87; Veiled City FACTION_DOSSIERS.md: use committed
  // native Fear consequences as private causal evidence, not a new spend.
  function readFearPressureCauses(c){
    const rows=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind') IN ('native_npc_spotlight_movement','native_npc_temporary_condition_clear') AND json_extract(data,'$.cost.fear')=1 ORDER BY rowid LIMIT 4097").all(c);
    if(rows.length>4096)throw Error('Fear consequence history requires curation');
    const direct=rows.map(({source,data})=>{
      const r=JSON.parse(data),q=r.request,k=r.kind==='native_npc_spotlight_movement'?'npc-spotlight-move:':'npc-condition-clear:';
      if(r.id!==source||r.id!==k+hash([c,q?.id])||r.campaignId!==c||q?.campaignId!==c||q.sceneId!==r.sceneId||q.npcId!==r.npcId||r.requestHash!==hash(q)||r.effectsCommitted!==true||r.publicationAuthority!==false||r.spotlight?.actorId!==r.npcId||r.cost.fear!==1||!Number.isSafeInteger(r.cost.fearBefore)||r.cost.fearBefore<1||r.cost.fearBefore>12||r.cost.fearAfter!==r.cost.fearBefore-1)throw Error('Exact committed Fear consequence required');
      return {kind:'fear',id:r.id,campaignId:c,sceneId:r.sceneId,receiptHash:hash(r),consequence:r.kind==='native_npc_spotlight_movement'?{kind:'npc_movement',npcId:r.npcId,withdrawal:r.withdrawal===true,before:r.before,after:r.after}:{kind:'npc_condition_clear',npcId:r.npcId,condition:r.condition}};
    });
    // Completed paid attacks use their immutable result and completion, never
    // reservations, announced but unspent costs, or unresolved owner damage.
    // SRD pp. 48-49, 86-87, 93-96; FACTION_DOSSIERS.md.
    const attacks=db.prepare("SELECT request,data FROM vk3_fear_reservations WHERE campaign=? AND json_extract(data,'$.status')='completed' AND json_extract(data,'$.incoming.result.fearCommitted')=1 ORDER BY rowid LIMIT 4097").all(c);
    if(attacks.length>4096)throw Error('Fear attack history requires curation');
    return [...direct,...attacks.map(({request,data})=>{
      const row=JSON.parse(data),i=row.incoming,r=i?.result,t=i?.terms,done=row.completion;
      if(!t||!r||!done||t.campaignId!==c||t.requestRef!==request||r.id!==t.id+':roll'||r.campaignId!==c||r.requestRef!==request||r.attackRef!==t.id||r.decisionRef!==t.decisionRef||r.termsHash!==i.termsHash||i.termsHash!==hash(t)||row.bindingHash!==hash(row.terms)||row.publication?.status!=='delivered'||row.notice?.requestRef!==request||row.notice?.status!=='delivered'||r.fearCommitted!==true||r.fear?.amount!==row.terms.baseCost||!Number.isSafeInteger(r.fear.before)||r.fear.before<row.terms.baseCost||r.fear.before>12||r.fear.after!==r.fear.before-row.terms.baseCost||done.campaignId!==c||done.requestRef!==request||done.decisionRef!==t.decisionRef||done.resultRef!==r.id||typeof r.roll?.success!=='boolean'||i.status!==(r.roll.success?'resolved':'missed'))throw Error('Exact terminal Fear attack required');
      if(r.roll.success){const d=actionEvent(c,done.damageRef);if(!d||d.id!=='incoming-damage:'+t.id||d.outcome?.effectsCommitted!==true||hash(d)!==done.damageHash||d.attack?.resultRef!==r.id||d.attack?.resultHash!==hash(r))throw Error('Exact committed Fear attack damage required');if(done.deathOutcomeRef){const death=actionEvent(c,done.deathOutcomeRef);if(!death||hash(death)!==done.deathOutcomeHash||death.status!=='resolved')throw Error('Exact committed Fear death consequence required');}}
      else if(done.damageRef!==null||done.deathOutcomeRef!==null||r.damage!==null)throw Error('Exact completed Fear miss required');
      return {kind:'fear_attack',id:r.id,campaignId:c,sceneId:t.sceneId,receiptHash:hash([t,r,done]),consequence:{kind:'npc_attack',npcId:t.npcId,actorId:t.actorId,hit:r.roll.success,damageRef:done.damageRef,deathOutcomeRef:done.deathOutcomeRef}};
    })];
  }
  return Object.freeze({...rules,...equipment,...goldTransfer,...partyRest,...partyAdvancement,...(rulesEnabled?{npcCannotAttack,cancelEndedSpotlightAttack,standingFullHpReady,readFearPressureCauses,stageNpcAttackMovement,completeNpcPostAttack,readNpcPostAttackReactionHold,settleNpcPostAttackAfterReactions,inspectPostHitInterruption,stageNpcClearMovement,readNpcClearMovementPlan:readClearTravel,settleNpcClearMovement,readPendingSuccessfulAttackRider:(c,a,u,q)=>pendingSuccessfulAttackRider(db,c,a,u,q),readPendingCriticalConversion:(c,a,u,q)=>pendingCriticalConversion(db,c,a,u,q),readPendingExperienceWaivers:(c,a,u)=>pendingExperienceWaivers(db,c,a,u),projectAttackResult:(request,result)=>projectAttackResult(db,request,result),readTraitConsumableModifier:traitConsumables.modifier,readRestTimedConsumableBonuses:traitConsumables.restTimedBonuses,readActiveConsumableEffectSources:(c,actor,inventory)=>[...traitConsumables.activeEffectSources(c,actor.actorId,actor.ownerUserId,actor.controlRevision),...weaponCoatings.activeEffectSources(c,actor,inventory)],prepareOwnerRollAction,prepareFeatureOwnerRollAction,replaceFeatureOwnerRollAction,readFeatureRollReplacement,readFeatureRollPredecessor,readFeatureRollExperience,readFeatureExperienceModifiers,closeDeathInterruptedAction,withdrawOwnerRoll,readOwnerRollWithdrawal,cancelRevokedFearAttack}:{}),...pcLife,...createPcBootstrap({db,tx}),create,transition,read,readyActionMetadata,pendingRollMetadata,pendingCostMetadata,acceptedConsentRefs,initializeHope,readHope,commitHopeCost,registerHopeTerms,recordHopeConsent,readActionTerms,readConsent,readConsentsForAction:(c,ref)=>db.prepare("SELECT data FROM vk3_cost_consents WHERE campaign=? AND json_extract(data,'$.actionRef')=? LIMIT 2").all(c,ref).map(decode),initializePcDefenses,readPcDefenses,commitIncomingDamage:(input,options)=>executeIncomingDamage(input,options),previewIncomingDamage:(input,options)=>executeIncomingDamage(input,options,true),readIncomingDamage:damageEvent,incomingArmorRecoveryAvailable:(c,a,s)=>!readArmorRecovery(c,a,s),
    recordIncomingDeathReview:(c,a,options)=>recordDeathEvidence(c,a,'review',options),recordIncomingDeathChoice:(c,a,options)=>recordDeathEvidence(c,a,'choice',options),
    readIncomingDeathReview:(c,a)=>deathEvent(c,a,'review'),readIncomingDeathChoice:(c,a)=>deathEvent(c,a,'choice'),
    readIncomingDeath:(c,a)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,`incoming-death:${a}`)),
    readOutcome:(c,a)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,`${a}:hope-committed`)),close:()=>db.close()});
}
