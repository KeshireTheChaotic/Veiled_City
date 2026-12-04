import {createOwnerActionRollPlans} from './owner-action-roll-plans.js';
import {ACTION_BASE_SCHEMA,ACTION_RULES_SCHEMA,actionTableSql} from './action-schema.js';
import {DatabaseSync} from 'node:sqlite';
import {pcEffectResource} from './pc-resources.js';
import {incomingDamageOutcome} from './incoming-damage.js';
import {createHash} from 'node:crypto';
import {createFeatureUsage} from './feature-usage.js';
import {createFeatureConditions} from './feature-conditions.js';
import {createTargetingState} from './targeting-state.js';
import {createEncounterState} from './encounter-state.js';
import {createRollStore} from './roll-store.js';
import {createFearReservations} from './fear-reservations.js';
import {createActionRollSettlement} from './action-roll-settlement.js';
import {createGmRollConsequences} from './gm-roll-consequences.js';
import {createPcLifeState} from './pc-life-state.js';
import {createPcBootstrap} from './pc-bootstrap.js';
import {createGmAttackDecisions} from './gm-attack-decision.js';
import {createPcAttack} from './pc-attack.js';
import {createPartyRest} from './party-rest.js';
import {createWeaponInventory} from './weapon-inventory.js';
import {createWeaponConsumableDamage} from './weapon-consumable-damage.js';
import {createGoldWallet} from './gold-wallet.js';
import {createGoldTransfer} from './gold-transfer.js';
import {createTraitConsumableBonuses} from './trait-consumable-bonuses.js';
import {createFearContinuationReviews} from './fear-continuation-review.js';
import {createGroupReactionPlans} from './group-reaction-plan.js';
import {groupReactionReservedFear} from './group-reaction-activation.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const graphs={ordinary_roll:{pending:['awaiting_notice','cancelled'],awaiting_notice:['awaiting_player_roll','cancelled'],awaiting_player_roll:['ready_to_resolve','cancelled'],ready_to_resolve:['cancelled']},hope_cost:{pending:['awaiting_consent','cancelled'],awaiting_consent:['ready_to_commit','cancelled'],ready_to_commit:['cancelled']}};
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const decode=r=>r?JSON.parse(r.data):null;
/** Native control state only: cannot mark effects resolved or patch actor state. */
export function openActionStore(filename=':memory:',{rulesEnabled=false}={}){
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
    try{check();const result=fn();check();db.exec(depth?`RELEASE ${savepoint}`:'COMMIT');return result;}
    catch(error){if(depth){db.exec(`ROLLBACK TO ${savepoint}`);db.exec(`RELEASE ${savepoint}`);}else db.exec('ROLLBACK');throw error;}
    finally{transactionDepth--;}
  }
  function readNativePcNoRoll(c,source){
    if(![c,source].every(id))throw new Error('Exact native no-roll source required');
    const ref='pc-no-roll:'+hash([c,source]),row=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,ref));
    if(row&&(!['native_pc_movement','native_pc_condition_clear'].includes(row.kind)||row.id!==ref||row.campaignId!==c||row.request?.campaignId!==c||row.request?.sourceRef!==source||row.requestHash!==hash(row.request)||row.effectsCommitted!==true))throw new Error('Native no-roll receipt ancestry requires reconciliation');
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
      if(life&&(life.status!=='active'||life.deathState&&life.deathState.status!=='recovered'||readPcDefenses(input.campaignId,action.actorId)?.hp.current>=readPcDefenses(input.campaignId,action.actorId)?.hp.max)){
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
  const damageEvent=(c,a)=>{
    const raw=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,`incoming-damage:${a}`));
    if(raw?.kind==='reaction_stress_overflow'||raw&&a.startsWith('group-reaction-effect:')){
      if(!groupReactions)throw new Error('Native reaction death cause requires rules store');
      return groupReactions.readGroupReactionDeathCause(c,a);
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
  function executeIncomingDamage(input,{check,readAttack,readArmorChoice},preview=false){
    if(!input||Object.keys(input).sort().join(',')!=='attackRef,campaignId,expectedRevision'||![input.campaignId,input.attackRef].every(id)||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<1||typeof readAttack!=='function'||typeof readArmorChoice!=='function')throw new Error('Closed native incoming damage operation required');
    return tx(check,()=>{
      const attack=structuredClone(readAttack(input.campaignId,input.attackRef)),choice=structuredClone(readArmorChoice(input.campaignId,input.attackRef));
      if(attack?.id!==input.attackRef||Object.keys(attack).sort().join(',')!=='actorId,campaignId,controlRevision,damage,defenses,id,major,ownerUserId,resultHash,resultRef,sceneId,severe,sourceRef,sourceRevision,termsHash'||attack.campaignId!==input.campaignId||!['actorId','ownerUserId','controlRevision','sceneId','resultRef','resultHash','termsHash','sourceRef','sourceRevision'].every(k=>id(attack[k]))
        ||choice?.kind!=='incoming_armor_choice'||Object.keys(choice).sort().join(',')!=='actorId,attackRef,campaignId,controlRevision,id,kind,ownerUserId,resultHash,resultRef,sceneId,sourceRef,sourceRevision,termsHash,useArmor'||choice.campaignId!==input.campaignId||choice.attackRef!==input.attackRef||choice.actorId!==attack.actorId||choice.ownerUserId!==attack.ownerUserId||choice.controlRevision!==attack.controlRevision||choice.sceneId!==attack.sceneId||choice.resultRef!==attack.resultRef||choice.resultHash!==attack.resultHash||choice.termsHash!==attack.termsHash||typeof choice.useArmor!=='boolean'||!['id','sourceRef','sourceRevision'].every(k=>id(choice[k])))throw new Error('Exact native hit and affected-owner Armor choice required');
      const prior=damageEvent(input.campaignId,input.attackRef);if(prior){if(prior.kind!=='incoming_damage'||JSON.stringify(prior.request)!==JSON.stringify(input)||JSON.stringify(prior.attack)!==JSON.stringify(attack)||JSON.stringify(prior.ownerChoice)!==JSON.stringify(choice))throw new Error('Incoming damage replay conflict');return preview?{status:'already_committed',receiptRef:prior.id,effectsCommitted:false,publicationAuthority:false}:prior;}
      const before=readPcDefenses(input.campaignId,attack.actorId);
      if(!before||before.revision!==input.expectedRevision||before.ownerUserId!==attack.ownerUserId||before.controlRevision!==attack.controlRevision)throw new Error('Current native PC defense revision required');
      const outcome=incomingDamageOutcome({damage:attack.damage,major:attack.major,severe:attack.severe,hp:before.hp,armorSlots:before.armorSlots,defenses:attack.defenses,useArmor:choice.useArmor}),after={...before,hp:outcome.hp,armorSlots:outcome.armorSlots,revision:before.revision+1};
      const receipt={kind:'incoming_damage',id:`incoming-damage:${input.attackRef}`,request:input,attack,ownerChoice:choice,before,after,outcome:{...outcome,effectsCommitted:true}};
      if(JSON.stringify(readAttack(input.campaignId,input.attackRef))!==JSON.stringify(attack)||JSON.stringify(readArmorChoice(input.campaignId,input.attackRef))!==JSON.stringify(choice))throw new Error('Incoming damage authority changed');
      if(preview)return {status:'preview',attackRef:input.attackRef,actorId:attack.actorId,before:structuredClone(before),after:structuredClone(after),outcome:{...outcome,effectsCommitted:false},effectsCommitted:false,publicationAuthority:false};
      db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after),input.campaignId,attack.actorId);
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(input.campaignId,receipt.id,JSON.stringify(receipt));
      if(outcome.deathChoiceRequired)recordFinalHpEligibility(input.campaignId,input.attackRef,receipt);
      return receipt;
    });
  }
  const deathEvent=(c,a,kind)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,`incoming-death-${kind}:${a}`));
  function recordDeathEvidence(c,a,kind,{check,readEvidence,sourceAuthority}){return tx(check,()=>{
    if(typeof readEvidence!=='function'||typeof sourceAuthority?.inspectReference!=='function')throw new Error('Native private death evidence readers required');
    const cause=damageEvent(c,a),eligibility=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,`incoming-death:${a}`)),state=readPcDefenses(c,cause?.attack?.actorId);
    if(eligibility?.status!=='awaiting_owner'||cause?.outcome?.deathChoiceRequired!==true||cause.outcome.effectsCommitted!==true||eligibility.causeRef!==cause.id||!state||state.hp.current!==state.hp.max||JSON.stringify(state)!==JSON.stringify(cause.after))throw new Error('Current native final-HP death cause required');
    const e=structuredClone(readEvidence(c,a));
    if(e?.kind!==`incoming_death_${kind}`||e.campaignId!==c||e.sceneId!==eligibility.sceneId||e.actorId!==eligibility.actorId||e.ownerUserId!==eligibility.ownerUserId||e.controlRevision!==eligibility.controlRevision||e.requestRef!==eligibility.id||e.eligibilityHash!==hash(eligibility)||e.resourceRevision!==state.revision
      ||!['id','sourceRef','sourceRevision'].every(k=>id(e[k]))||typeof e.actorSnapshotHash!=='string'||!/^[a-f0-9]{64}$/.test(e.actorSnapshotHash)||!Number.isSafeInteger(e.sequence)||e.sequence<1)throw new Error('Exact current affected-owner death evidence required');
    const inspect=()=>{const p=sourceAuthority.inspectReference(e.sourceRef,e.sourceRevision);if(p.campaign!==c||p.scene!==e.sceneId||p.principal!==e.ownerUserId||!p.actors.includes(e.actorId)||!Array.isArray(p.recipients)||p.recipients.length!==1||p.recipients[0]!==e.ownerUserId)throw new Error('Private affected-owner death source required');};inspect();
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
  const pcLife=createPcLifeState({db,tx,readPcDefenses,readHope,damageEvent,deathEvent});
  const encounters=rulesEnabled?createEncounterState({db,tx}):null;
  const targeting=rulesEnabled?createTargetingState({db,tx,encounter:encounters}):null;
  const featureUsage=rulesEnabled?createFeatureUsage({db,tx,encounter:encounters,targeting,readPcLife:pcLife.readPcLife,readAction:read}):null;
  const traitConsumables=rulesEnabled?createTraitConsumableBonuses(db):null;
  const nativeRolls=rulesEnabled?createRollStore({db,transact:tx,...featureUsage.hooks,allowProspectiveRequest:r=>ownerActionPlans?.allowRequest(r)===true,authorizeReview:(c,q,choice)=>ownerActionPlans?.authorizeReview(c,q,choice)===true,checkNativeFeature:(c,q)=>{featureUsage.hooks.checkNativeFeature(c,q);ownerActionPlans?.validateCurrent(c,q);},beforeNativeDraw:(c,q,r,a,b)=>{featureUsage.hooks.beforeNativeDraw(c,q,r,a);ownerActionPlans?.beforeDraw(c,q,r,a,b);traitConsumables.claim(c,r,a);},beforeManualRoll:(c,q)=>{featureUsage.hooks.beforeManualRoll(c,q);if(ownerActionPlans?.readBinding(c,q))throw Error('Planned owner actions require native claimed entropy');traitConsumables.requireNative(nativeRolls.readRequest(c,q));},checkUncancelled:(c,q)=>{if(read(c,q)?.status==='cancelled')throw new Error('Native action is cancelled; no roll or notice permitted');}}):null;
  const actionRolls=rulesEnabled?createActionRollSettlement({db,tx,readPcLife:pcLife.readPcLife,rollStore:nativeRolls}):null;
  const featureConditions=rulesEnabled?createFeatureConditions({db,tx,featureUsage,rollStore:nativeRolls,actionRolls,readAction:read}):null;
  const nativeFear=rulesEnabled?createFearReservations({db,tx,...featureConditions.hooks,readFeatureReserved:c=>groupReactionReservedFear(db,c)}):null;
  // Import the actual saved campaign balance only once. Never replace an
  // existing native pool or infer zero from a missing legacy row.
  function ensureCampaignFear(c,{readCampaign,check}){
    if(!nativeFear||!id(c)||typeof readCampaign!=='function'||typeof check!=='function')throw new Error('Current native campaign Fear source required');
    check();
    const existing=db.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get(c);
    if(existing)return nativeFear.readPool(c);
    const capture=()=>{const r=readCampaign(c);if(r?.guild_id!==c||!Number.isSafeInteger(r.fear)||r.fear<0||r.fear>12)throw new Error('Saved campaign Fear balance required; no default balance');return {campaignId:c,amount:r.fear};};
    const source=capture(),fingerprint=hash(source),current=()=>{check();if(hash(capture())!==fingerprint)throw new Error('Saved campaign Fear balance changed');};
    return tx(current,()=>{
      if(db.prepare('SELECT 1 FROM vk3_fear_pool WHERE campaign=?').get(c))throw new Error('Native Fear initialization changed');
      if(db.prepare('SELECT 1 FROM vk3_fear_reservations WHERE campaign=? LIMIT 1').get(c)||db.prepare("SELECT 1 FROM vk3_roll_events WHERE campaign=? AND kind IN ('native_draw','roll') LIMIT 1").get(c)||db.prepare("SELECT 1 FROM vk3_action_events WHERE campaign=? AND (source='campaign-fear-bootstrap' OR json_extract(data,'$.kind')='action_roll_metacurrency') LIMIT 1").get(c))throw new Error('Missing existing native Fear pool requires reconciliation');
      nativeFear.initialize(c,source.amount,{check:current});
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,'campaign-fear-bootstrap',JSON.stringify({kind:'native_campaign_fear_bootstrap',source,sourceHash:fingerprint,effectsCommitted:true}));
      return nativeFear.readPool(c);
    });
  }
  const groupReactions=rulesEnabled?createGroupReactionPlans({db,tx,encounter:encounters,readPcLife:pcLife.readPcLife,readFearPool:nativeFear.readPool,readAction:read,rollStore:nativeRolls,actionRolls,featureConditions:featureConditions.api,readOwnerActionIntrinsic:(c,q)=>ownerActionPlans.readNativeOwnerActionIntrinsic(c,q),recordFinalHpEligibility,readDeathOutcome:pcLife.readIncomingDeathOutcome,traitConsumables}):null;
  const {resolveMovement:internalMovement,resolveNpcAttackMovement,...encounterApi}=encounters??{};
  const {resolvePlannedCondition:internalClear,...groupApi}=groupReactions??{};
  const weaponCoatings=rulesEnabled?createWeaponConsumableDamage(db):null;
  const goldWallet=rulesEnabled?createGoldWallet(db):null;
  const goldTransfer=rulesEnabled?createGoldTransfer({db,tx,wallet:goldWallet,readPcLife:pcLife.readPcLife,ownerBusy:encounters.readOwnerSpotlightBusy}):{};
  const {settleThrow,...equipment}=rulesEnabled?createWeaponInventory({db,tx,readPcLife:pcLife.readPcLife,ownerBusy:encounters.readOwnerSpotlightBusy,traitConsumables,weaponCoatings,goldWallet}):{};
  const pcAttack=rulesEnabled?createPcAttack({db,tx,encounter:encounters,weaponCoatings,readPcLife:pcLife.readPcLife,inspectAttackTarget:targeting.inspectTarget,describeAttackTargets:targeting.describeTargets}):null;
  const partyRest=rulesEnabled?createPartyRest({db,tx,readPcLife:pcLife.readPcLife,readFearPool:nativeFear.readPool,ownerBusy:encounters.readOwnerSpotlightBusy,readEncounter:encounters.readEncounter}):{};
  const moveOptions=o=>({...o,readPcLife:pcLife.readPcLife,readNativePcReactionConditionWindow:groupReactions.readNativePcReactionConditionWindow});
  const ownerActionPlans=rulesEnabled?createOwnerActionRollPlans({db,tx,rollStore:nativeRolls,readAction:read,transition,prepareRequest:prepareOwnerRollAction,withdrawOwnerRoll,commitActionRoll:actionRolls.commitActionRoll,readEncounter:encounters.readEncounter,inspectPass:(c,q,o)=>rules.inspectGmRollPass(c,q,o),readPcLife:pcLife.readPcLife,readNativeWindow:groupReactions.readNativePcReactionConditionWindow,inspectDeliveredCondition:groupReactions.inspectGroupReactionOwnerPublication,previewMovement:(r,o,q)=>internalMovement(r,moveOptions(o),true,q?{requestRef:q}:null),previewClear:(r,o,q)=>internalClear(r,o,true,q?{requestRef:q}:null),commitMovement:(r,o,ctx)=>internalMovement(r,moveOptions(o),false,ctx),commitClear:(r,o,ctx)=>internalClear(r,o,false,ctx),pcAttack,settleThrow,readThrow:equipment.readThrow,readTraitConsumableModifier:traitConsumables.modifier}):null;
  const {allowRequest,validateCurrent,beforeDraw,authorizeReview,readBinding:readOwnerActionBinding,...ownerActionApi}=ownerActionPlans??{};
  const npcMoveOptions=o=>({...o,readFearPool:nativeFear.readPool,readNativeNpcConditionWindow:featureConditions.api.readNativeNpcConditionWindow});
  function stageNpcAttackMovement(gm,attack,movement,options,{compile,reserve,expectedCandidateHash=null}){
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
          const receipt=encounters.readNpcSpotlightMovement(c,q);
          if(!reserve||receipt?.attackRef!==q||receipt.requestHash!==hash(movement)||!nativeFear.read(c,q))throw Error('Combined NPC attack requires reconciliation');
          return null;
        }
        const access=encounters.inspectEncounterAttackAccess(c,s,npcId,actorId,options);
        if(access.availability!=='available')throw Error('Current NPC attack access required before approach');
        resolveNpcAttackMovement(movement,npcMoveOptions(options),q);
        encounters.recordEncounterAttackAccess({id:q,campaignId:c,sceneId:s,npcId,actorId,availability:'available',expectedRevision:access.revision,sourceRef:gm.id,sourceRevision:gm.revision},options);
        rules.recordNpcSpotlightAttack(gm,attack,options);
        candidate=compile(c,q);
        if(!reserve){check();throw preview;}
        if(hash(candidate)!==expectedCandidateHash)throw Error('Selected moving NPC attack changed');
        reserve(c,q,{check});
        return candidate;
      });
    }catch(error){if(error===preview)return candidate;throw error;}
  }
  const rules=rulesEnabled?{...ownerActionApi,readPcAttack:pcAttack.readPcAttack,readPcAttackCost:pcAttack.readPcAttackCost,previewPcAttack:pcAttack.previewPcAttack,readNativeOwnerActionRollBinding:readOwnerActionBinding,...encounterApi,previewNpcSpotlightMovement:(r,o)=>encounters.previewNpcSpotlightMovement(r,npcMoveOptions(o)),commitNpcSpotlightMovement:(r,o)=>encounters.commitNpcSpotlightMovement(r,npcMoveOptions(o)),readNativePcNoRoll,previewNativePcMovement:(r,o)=>internalMovement(r,{...o,readPcLife:pcLife.readPcLife,readNativePcReactionConditionWindow:groupReactions.readNativePcReactionConditionWindow},true),commitNativePcMovement:(r,o)=>internalMovement(r,{...o,readPcLife:pcLife.readPcLife,readNativePcReactionConditionWindow:groupReactions.readNativePcReactionConditionWindow}),...targeting,...groupApi,...featureUsage.api,...featureConditions.api,rolls:nativeRolls,fear:nativeFear,ensureCampaignFear,...actionRolls,...createGmRollConsequences({db,tx,rollStore:nativeRolls,readAction:read,readPcLife:pcLife.readPcLife,actionRolls,featureConditions:featureConditions.api,recordFinalHpEligibility,readGroupReactionTrigger:groupReactions.readActiveGroupReactionTrigger,readOwnerActionIntrinsic:ownerActionApi.readNativeOwnerActionIntrinsic}),...createGmAttackDecisions({db,tx,rollStore:nativeRolls,readAction:read,readFeatureUseBinding:(c,q)=>featureUsage.api.readFeatureUseBinding(c,q)??readOwnerActionBinding(c,q)}),...createFearContinuationReviews({db,tx,rollStore:nativeRolls,fearStore:nativeFear})}:{};
  // A resolved death move changes the original action's fictional and native
  // lifecycle. Retire its old stakes, never roll on revoked authorization.
  // The original fear spend and damage remain committed.
  function closeDeathInterruptedAction(c,attackRef,{check}){
    if(!rulesEnabled||![c,attackRef].every(id)||typeof check!=='function')throw new Error('Native death interruption authority required');
    return tx(check,()=>{
      const rows=db.prepare("SELECT request FROM vk3_fear_reservations WHERE campaign=? AND json_extract(data,'$.incoming.terms.id')=? LIMIT 2").all(c,attackRef);
      if(!rows.length)return null;
      if(rows.length!==1)throw new Error('Ambiguous interrupted death cause');
      const q=rows[0].request;
      // A spotlight attack interrupted no owner action; only complete it.
      if(rules.readNpcSpotlightAnchor(c,q)){const death=pcLife.readIncomingDeathOutcome(c,attackRef);if(death?.status==='resolved')nativeFear.completeIncoming(c,q,{check,readDamage:damageEvent,readDeathEligibility:(campaign,ref)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaign,'incoming-death:'+ref)),readDeathOutcome:pcLife.readIncomingDeathOutcome});return null;}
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
      if(initialAccess.availability!=='unavailable')throw new Error('Explicit current GM attack access revocation required');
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

  function withdrawOwnerRoll(c,q,owner,{check}){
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
    return row;
  }
  function readFeatureRollReplacement(c,q){
    const pointer=actionEvent(c,replacementKey(q));
    if(!pointer)return null;
    const row=readFeatureRollPredecessor(c,pointer.newRequestRef);
    if(row?.oldRequestRef!==q)throw new Error('Exact native replacement pointer required');
    return row;
  }
  function replaceFeatureOwnerRollAction(renewal,request,useInput,options){
    if(!rulesEnabled||!renewal||Object.keys(renewal).sort().join(',')!=='interactionId,oldRequestRef'||!Object.values(renewal).every(id)||typeof options?.check!=='function')throw new Error('Exact native roll replacement required');
    const c=request.campaignId,q=renewal.oldRequestRef;
    let receipt=null,initial=null;
    function capture(){
      const old=nativeRolls.readRequest(c,q),a=read(c,q),b=featureUsage.api.readFeatureUseBinding(c,q),notice=old&&nativeRolls.readDelivery(c,old.noticeRef);
      if(!old||!a||!b||q===request.id||a.kind!=='ordinary_roll'||a.effectsCommitted!==false||!['actorId','ownerUserId','sceneId','sourceRef','sourceRevision'].every(k=>old[k]===request[k]&&a[k]===old[k]&&b[k]===old[k])||old.controlRevision!==request.controlRevision||b.controlRevision!==old.controlRevision||b.requestHash!==hash({...old,status:'awaiting_notice'})||hash(b.input.locator)!==hash(useInput.locator)||b.input.targetRef!==useInput.targetRef||notice?.status!=='delivered'||notice.termHash!==old.termProof?.hash||nativeRolls.readDiceAttempt(c,q)||nativeRolls.readResultForRequest(c,q)||featureUsage.api.readFeatureUseClaim(c,q)||actionRolls.readActionRollSettlement(c,q)||nativeRolls.readFearHold(c,q)||nativeFear.read(c,q))throw new Error('Current exact unrolled feature without interruption required');
      if(!['difficulty','stakes','modifier','experience','advantage','disadvantage'].some(k=>old[k]!==request[k]))throw new Error('No changed printed roll terms to replace');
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
      const saved=prepareFeatureOwnerRollAction(request,useInput,options);
      if(saved.binding.targetActorId!==initial.b.targetActorId||saved.binding.feature!==initial.b.feature||saved.binding.ruleHash!==initial.b.ruleHash||saved.binding.identityHash!==initial.b.identityHash)throw new Error('Replacement cannot change feature or target');
      const oldActionAfter=transition({campaignId:c,actionId:q,expectedRevision:initial.a.revision,sourceRef:replacementKey(q)+':cancel',to:'cancelled'},{check:options.check}).after;
      receipt={id:predecessorKey(request.id),kind:'native_feature_roll_replacement',campaignId:c,sceneId:request.sceneId,actorId:request.actorId,ownerUserId:request.ownerUserId,sourceRef:request.sourceRef,sourceRevision:request.sourceRevision,interactionId:renewal.interactionId,oldRequestRef:q,newRequestRef:request.id,rootRequestRef:previous?.rootRequestRef??q,depth,oldBindingHash:hash(initial.b),newBindingHash:hash(saved.binding),priorPass:pass,oldActionAfter,newAction:read(c,request.id),effectsCommitted:false};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,replacementKey(q),JSON.stringify({receiptRef:receipt.id,receiptHash:hash(receipt),newRequestRef:request.id}));
      return saved;
    });
  }
  function prepareOwnerRollAction(input,{check}){
    if(!rulesEnabled)throw new Error('Integrated native rules store required');
    return tx(check,()=>{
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
      if(!t||!r||!done||t.campaignId!==c||t.requestRef!==request||r.id!==t.id+':roll'||r.campaignId!==c||r.requestRef!==request||r.attackRef!==t.id||r.decisionRef!==t.decisionRef||r.termsHash!==i.termsHash||i.termsHash!==hash(t)||row.bindingHash!==hash(row.terms)||row.publication?.status!=='delivered'||row.notice?.requestRef!==request||row.notice?.status!=='delivered'||r.fearCommitted!==true||r.fear?.amount!==1||!Number.isSafeInteger(r.fear.before)||r.fear.before<1||r.fear.before>12||r.fear.after!==r.fear.before-1||done.campaignId!==c||done.requestRef!==request||done.decisionRef!==t.decisionRef||done.resultRef!==r.id||typeof r.roll?.success!=='boolean'||i.status!==(r.roll.success?'resolved':'missed'))throw Error('Exact terminal Fear attack required');
      if(r.roll.success){const d=actionEvent(c,done.damageRef);if(!d||d.id!=='incoming-damage:'+t.id||d.outcome?.effectsCommitted!==true||hash(d)!==done.damageHash||d.attack?.resultRef!==r.id||d.attack?.resultHash!==hash(r))throw Error('Exact committed Fear attack damage required');if(done.deathOutcomeRef){const death=actionEvent(c,done.deathOutcomeRef);if(!death||hash(death)!==done.deathOutcomeHash||death.status!=='resolved')throw Error('Exact committed Fear death consequence required');}}
      else if(done.damageRef!==null||done.deathOutcomeRef!==null||r.damage!==null)throw Error('Exact completed Fear miss required');
      return {kind:'fear_attack',id:r.id,campaignId:c,sceneId:t.sceneId,receiptHash:hash([t,r,done]),consequence:{kind:'npc_attack',npcId:t.npcId,actorId:t.actorId,hit:r.roll.success,damageRef:done.damageRef,deathOutcomeRef:done.deathOutcomeRef}};
    })];
  }
  return Object.freeze({...rules,...equipment,...goldTransfer,...partyRest,...(rulesEnabled?{readFearPressureCauses,stageNpcAttackMovement,readTraitConsumableModifier:traitConsumables.modifier,readRestTimedConsumableBonuses:traitConsumables.restTimedBonuses,prepareOwnerRollAction,prepareFeatureOwnerRollAction,replaceFeatureOwnerRollAction,readFeatureRollReplacement,readFeatureRollPredecessor,closeDeathInterruptedAction,withdrawOwnerRoll,cancelRevokedFearAttack}:{}),...pcLife,...createPcBootstrap({db,tx}),create,transition,read,readyActionMetadata,pendingRollMetadata,pendingCostMetadata,acceptedConsentRefs,initializeHope,readHope,commitHopeCost,registerHopeTerms,recordHopeConsent,readActionTerms,readConsent,readConsentsForAction:(c,ref)=>db.prepare("SELECT data FROM vk3_cost_consents WHERE campaign=? AND json_extract(data,'$.actionRef')=? LIMIT 2").all(c,ref).map(decode),initializePcDefenses,readPcDefenses,commitIncomingDamage:(input,options)=>executeIncomingDamage(input,options),previewIncomingDamage:(input,options)=>executeIncomingDamage(input,options,true),readIncomingDamage:damageEvent,
    recordIncomingDeathReview:(c,a,options)=>recordDeathEvidence(c,a,'review',options),recordIncomingDeathChoice:(c,a,options)=>recordDeathEvidence(c,a,'choice',options),
    readIncomingDeathReview:(c,a)=>deathEvent(c,a,'review'),readIncomingDeathChoice:(c,a)=>deathEvent(c,a,'choice'),
    readIncomingDeath:(c,a)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,`incoming-death:${a}`)),
    readOutcome:(c,a)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,`${a}:hope-committed`)),close:()=>db.close()});
}
