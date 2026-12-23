// Rule reference (native audit):
// SRD 2.0 p. 53: Blaze of Glory, Avoid Death, Risk It All
// p. 50: final HP. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md section 9: owner-private choice and lifecycle.
import {createHash} from 'node:crypto';
import {d} from './dice.js';
import {planHpClearRider,recordHpClearRider} from './equipment-recovery-trigger.js';
import {riskItAllOutcome,avoidDeathOutcome,riskItAllRoll,riskRecoveryBudget} from './pc-death-outcomes.js';
import {assertDeathEligibility} from './pc-death-eligibility.js';
import {armorRiskHopeSpend} from './srd-armor-profiles.js';
import {createLimitedEquipmentUse} from './limited-equipment-use.js';
import {nativeResourcePlan} from './native-resource-plan.js';
import {createBlazeOfGlory} from './blaze-of-glory.js';
import {inspectOwnerReceiptSource} from './owner-receipt-source.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),decode=r=>r?JSON.parse(r.data):null;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
/** Fixed native lifecycle operations sharing the action-store transaction.
 * HP/Armor and Hope stay in their existing authoritative tables, never copied.
 */
export function createPcLifeState({db,tx,readPcDefenses,readHope,damageEvent,deathEvent,peerDeathReady=()=>true,afterDeathResolved=()=>{}}){
  const profile=(c,a)=>decode(db.prepare('SELECT data FROM vk3_pc_life WHERE campaign=? AND actor=?').get(c,a));
  function read(c,a){const life=profile(c,a),defenses=readPcDefenses(c,a),hope=readHope(c,a);return life&&defenses&&hope?{life,defenses,hope}:null;}
  function initialize(input,{check}){
    if(!input||Object.keys(input).sort().join(',')!=='actorId,campaignId,controlRevision,level,ownerUserId,sourceRef,sourceRevision,stress'||!['campaignId','actorId','ownerUserId','controlRevision','sourceRef','sourceRevision'].every(k=>id(input[k]))||!Number.isSafeInteger(input.level)||input.level<1||input.level>10||!input.stress||Object.keys(input.stress).sort().join(',')!=='current,max'||![input.stress.current,input.stress.max].every(Number.isSafeInteger)||input.stress.max<1||input.stress.current<0||input.stress.current>input.stress.max)throw new Error('Closed native PC lifecycle bootstrap required');
    return tx(check,()=>{
      const defenses=readPcDefenses(input.campaignId,input.actorId),hope=readHope(input.campaignId,input.actorId);
      if(defenses?.ownerUserId!==input.ownerUserId||defenses.controlRevision!==input.controlRevision||hope?.ownerUserId!==input.ownerUserId)throw new Error('Existing native PC defense and Hope ownership required');
      const row={...structuredClone(input),status:'active',deathState:null,revision:1},old=profile(input.campaignId,input.actorId);
      if(old){if(JSON.stringify(old)!==JSON.stringify(row))throw new Error('PC lifecycle already initialized');return old;}
      db.prepare('INSERT INTO vk3_pc_life VALUES(?,?,?)').run(input.campaignId,input.actorId,JSON.stringify(row));return row;
    });
  }
  // SRD pp. 52-53,74: same durable activation history as limited roll equipment.
  const limited=createLimitedEquipmentUse(db),deathUse=a=>'death:'+a;
  function readDeathHopeSpend(c,actor){
    const source=armorRiskHopeSpend(actor.data);
    if(!source)return null;
    try{return limited.inspect(c,actor.actorId,actor.ownerUserId,source);}
    catch(error){if(error.message==='Equipment activation limit reached until next rest')return null;throw error;}
  }
  const rawOutcome=(c,a)=>deathEvent(c,a,'outcome');
  function outcome(c,a){
    const initial=rawOutcome(c,a),allocation=deathEvent(c,a,'allocation'),blazeFinal=deathEvent(c,a,'blaze-final');
    if(initial?.hopeSpent){
      const use=limited.read(c,deathUse(a)),choice=deathEvent(c,a,'choice');
      if(!use||use.requestHash!==hash(choice)||use.attemptId!==deathDraw(c,a)?.id||use.actorId!==initial.actorBefore?.actorId||use.ownerUserId!==initial.actorBefore?.ownerUserId||initial.hopeSpent!==choice?.evidence?.hopeSpent||initial.before.hope.hope-initial.after.hope.hope!==initial.hopeSpent||initial.hopeSpendUseHash!==hash(use))throw Error('Exact saved death Hope payment required');
    }
    if(allocation&&(!initial||allocation.id!==`incoming-death-allocation:${a}`||allocation.outcomeHash!==hash(initial)||allocation.effectsCommitted!==true||!allocation.evidence||!allocation.after||!allocation.actorAfter))throw new Error('Exact saved native recovery receipt required');
    if(blazeFinal){if(!initial||initial.move!=='blaze_of_glory'||blazeFinal.id!==`incoming-death-blaze-final:${a}`||blazeFinal.outcomeHash!==hash(initial)||blazeFinal.effectsCommitted!==true||!blazeFinal.after||!blazeFinal.actorAfter)throw new Error('Exact saved native Blaze completion required');return {...initial,status:'resolved',after:blazeFinal.after,actorAfter:blazeFinal.actorAfter,blazeFinal};}
    return initial&&allocation?{...initial,status:'resolved',after:allocation.after,actorAfter:allocation.actorAfter,allocation}:initial;
  }
  const actorAfter=(actor,state)=>({...actor,status:state.life.status,data:{...actor.data,death_state:state.life.deathState,resources:{...actor.data.resources,hp:state.defenses.hp,armor:state.defenses.armorSlots,stress:state.life.stress,hope:state.hope.hope,hope_max:state.hope.cap}}});
  const deathDraw=(c,a)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'incoming-death-draw:'+a));
  function resolveTransaction(c,a,{check,sourceAuthority,readActorSnapshot,rng=d},{preflight=false,claim=null}={}){return tx(check,()=>{
    const choice=deathEvent(c,a,'choice'),review=deathEvent(c,a,'review'),cause=damageEvent(c,a),e=choice?.evidence;
    if(!choice||!review||choice.status!=='choice_saved'||choice.causeRef!==cause?.id||e.reviewRef!==review.evidence.id||typeof sourceAuthority?.inspectReference!=='function'||typeof readActorSnapshot!=='function'||typeof rng!=='function')throw new Error('Saved privately reviewed native owner death choice required');
    const prior=outcome(c,a);
    if(!prior&&!peerDeathReady(c,a))throw Error('Pending peer damage must settle before attacker death move');
    const inspect=()=>{
      if(prior){const scope={campaignId:c,sceneId:e.sceneId,actorId:e.actorId,ownerUserId:e.ownerUserId};inspectOwnerReceiptSource(sourceAuthority,cause.attack,scope);for(const source of [review.evidence,e])inspectOwnerReceiptSource(sourceAuthority,source,scope,{privateAudience:true});return;}
      if(cause.kind==='reaction_stress_overflow')inspectOwnerReceiptSource(sourceAuthority,cause.attack,{campaignId:c,sceneId:e.sceneId,actorId:e.actorId,ownerUserId:e.ownerUserId},{privateAudience:true});
      else{
        const original=sourceAuthority.inspectReference(cause.attack.sourceRef,cause.attack.sourceRevision);
        if(original.campaign!==c||original.scene!==e.sceneId||original.principal!==e.ownerUserId||!original.actors.includes(e.actorId))throw new Error('Current native final-HP cause ancestry required');
      }
      for(const evidence of [review.evidence,e]){const p=sourceAuthority.inspectReference(evidence.sourceRef,evidence.sourceRevision);if(p.campaign!==c||p.scene!==e.sceneId||p.principal!==e.ownerUserId||!p.actors.includes(e.actorId)||p.recipients?.length!==1||p.recipients[0]!==e.ownerUserId)throw new Error('Current private owner death source required');}
    };inspect();
    const actor=structuredClone(readActorSnapshot(c,e.actorId));
    if(actor?.actorId!==e.actorId||actor.ownerUserId!==e.ownerUserId||actor.controlRevision!==e.controlRevision)throw new Error('Current affected-owner death actor required');
    if(prior){if(prior.choiceRef!==choice.id||prior.choiceHash!==hash(choice))throw new Error('Immutable death outcome choice conflict');return prior;}
    const before=read(c,e.actorId),r=actor.data?.resources;
    if(!before||before.life.status!=='active'||before.life.ownerUserId!==e.ownerUserId||before.life.controlRevision!==e.controlRevision||before.defenses.ownerUserId!==e.ownerUserId||before.hope.ownerUserId!==e.ownerUserId||before.defenses.controlRevision!==e.controlRevision||JSON.stringify(before.defenses)!==JSON.stringify(cause.after)||cause.outcome?.deathChoiceRequired!==true||actor.status!==before.life.status||actor.data?.level!==before.life.level||hash(actor)!==e.actorSnapshotHash
      ||JSON.stringify(actor.data?.death_state)!==JSON.stringify(before.life.deathState)||JSON.stringify(r?.hp)!==JSON.stringify(before.defenses.hp)||JSON.stringify(r?.armor)!==JSON.stringify(before.defenses.armorSlots)||JSON.stringify(r?.stress)!==JSON.stringify(before.life.stress)||r?.hope!==before.hope.hope||r?.hope_max!==before.hope.cap)throw new Error('Current canonical native death snapshot required');
    assertDeathEligibility(actor,e.move);
    // SRD p.74: validate the owner's payment and availability before claiming dice.
    const spent=e.hopeSpent??0,paid=spent?readDeathHopeSpend(c,actor):null;
    if(spent&&(e.move!=='risk_it_all'||!paid))throw Error('Available equipped Risk It All Hope payment required');
    const payment=spent?nativeResourcePlan({current:before.hope.hope,max:before.hope.cap},-spent):null;
    const binding={kind:'native_death_preflight',move:e.move,actorId:e.actorId,ownerUserId:e.ownerUserId,sourceRef:e.sourceRef,sourceRevision:e.sourceRevision,bindingHash:hash([choice,review,cause,before,actor])};
    if(preflight)return binding;
    if(e.move!=='blaze_of_glory'&&(!claim||claim.bindingHash!==binding.bindingHash||deathDraw(c,a)?.id!==claim.id||deathDraw(c,a)?.status!=='claimed'))throw new Error('Native death dice attempt requires reconciliation; no reroll');
    const paidHope=payment?{...before.hope,hope:payment.after,revision:before.hope.revision+1}:before.hope;
    let use=null;
    if(payment){
      use=limited.claim(c,e.actorId,e.ownerUserId,deathUse(a),claim.id,paid,choice);
      // Before the first die, debit the existing Hope pool in this same transaction.
      db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(paidHope),c,e.actorId);
    }
    let roll=null,result,status='resolved',scar=false,avoid=null;
    if(e.move==='risk_it_all'){roll=riskItAllRoll(actor.data,rng,spent);result=riskItAllOutcome(roll.duality);if(result==='allocate_recovery')status='awaiting_allocation';}
    else if(e.move==='avoid_death'){const hope=rng(12);if(!Number.isSafeInteger(hope)||hope<1||hope>12)throw new Error('Native death Hope die out of range');roll={hope};avoid=avoidDeathOutcome(actor.data,hope,before.life.level);result=avoid.result;scar=avoid.scar;}
    else if(e.move==='blaze_of_glory'){result='blaze_pending';status='awaiting_final_action';}
    else throw new Error('Supported explicit owner death move required');
    if(hash(readActorSnapshot(c,e.actorId))!==hash(payment?actorAfter(actor,{...before,hope:paidHope}):actor))throw new Error('Native death snapshot changed');inspect();
    const life={...before.life,status:['dead','journey_ended'].includes(result)?'dead':before.life.status,deathState:{request:choice.requestRef,status:result},stress:result==='recovered'?{...before.life.stress,current:0}:before.life.stress,revision:before.life.revision+1};
    const defenses=result==='recovered'?{...before.defenses,hp:{...before.defenses.hp,current:0},revision:before.defenses.revision+1}:before.defenses;
    const hope=avoid?{...before.hope,cap:avoid.hope_max,hope:Math.min(before.hope.hope,avoid.hope_max),revision:before.hope.revision+1}:paidHope;
    const hpClearRider=planHpClearRider(db,c,before.defenses,before.defenses.hp.current-defenses.hp.current);
    const after={life,defenses,hope},receipt={...(hpClearRider?{hpClearRider}:{}),id:`incoming-death-outcome:${a}`,requestRef:choice.requestRef,causeRef:cause.id,choiceRef:choice.id,choiceHash:hash(choice),move:e.move,status,result,scar,roll,...(payment?{hopeSpent:spent,hopeSpendUseHash:hash(use)}:{}),...(avoid?.scarRoll?{scarRoll:avoid.scarRoll}:{}),before,after,actorBefore:actor,actorAfter:actorAfter(actor,after),effectsCommitted:true};
    db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(life),c,e.actorId);
    if(defenses!==before.defenses)db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(defenses),c,e.actorId);
    if(avoid)db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(hope),c,e.actorId);
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));
    // SRD pp. 53,83: the death move itself expires its source-defined
    // attribute overlays. Freeze the true post-move canonical snapshot
    // within the same transaction for Risk allocation and Blaze ancestry.
    if(actor.data.nativeEquipmentTraitBonuses?.some(v=>v.until==='rest_or_death_move')){
      const projected=readActorSnapshot(c,e.actorId);
      if(projected.actorId!==e.actorId||projected.ownerUserId!==e.ownerUserId||projected.controlRevision!==e.controlRevision||projected.status!==life.status||projected.data.nativeEquipmentTraitBonuses?.some(v=>v.until==='rest_or_death_move')||hash(projected.data.death_state)!==hash(life.deathState)||hash(projected.data.resources.hp)!==hash(defenses.hp)||hash(projected.data.resources.stress)!==hash(life.stress)||projected.data.resources.hope!==hope.hope||projected.data.resources.hope_max!==hope.cap)throw Error('Exact post-death equipment attribute expiry required');
      receipt.actorAfter=projected;
      db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(receipt),c,receipt.id);
    }
    recordHpClearRider(db,c,before.defenses,receipt,hpClearRider);if(receipt.status==='resolved')afterDeathResolved(c,a);return receipt;
  });}
  function resolve(c,a,options){
    const plan=resolveTransaction(c,a,options,{preflight:true});
    // Existing receipts replay without entropy; Blaze does not roll dice.
    if(plan.kind!=='native_death_preflight')return plan;
    if(plan.move==='blaze_of_glory')return resolveTransaction(c,a,options);
    const claim=tx(options.check,()=>{
      if(deathDraw(c,a))throw new Error('Native death dice attempt requires reconciliation; no reroll');
      const choice=deathEvent(c,a,'choice'),review=deathEvent(c,a,'review'),cause=damageEvent(c,a),state=read(c,plan.actorId),actor=options.readActorSnapshot(c,plan.actorId);
      if(hash([choice,review,cause,state,actor])!==plan.bindingHash)throw new Error('Native death preflight changed before dice claim');
      const row={...plan,id:'incoming-death-draw:'+a,campaignId:c,attackRef:a,status:'claimed',faces:[],effectsCommitted:false};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));return row;
    });
    const faces=[],rng=options.rng??d;
    function save(status){if(deathDraw(c,a)?.status==='claimed')db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...claim,status,faces:[...faces]}),c,claim.id);}
    try{return resolveTransaction(c,a,{...options,rng:sides=>{const face={sides,value:null};faces.push(face);const value=rng(sides);face.value=Number.isSafeInteger(value)?value:null;return value;}},{claim});}
    catch(error){try{tx(()=>{},()=>save('held'));}catch{}throw error;}
    finally{if(rawOutcome(c,a))try{tx(()=>{},()=>save('recorded'));}catch{}}
  }
  function allocate(c,a,{check,sourceAuthority,readActorSnapshot,readEvidence}){return tx(check,()=>{
    const initial=rawOutcome(c,a),choice=deathEvent(c,a,'choice'),review=deathEvent(c,a,'review'),cause=damageEvent(c,a);
    if(initial?.move!=='risk_it_all'||initial.result!=='allocate_recovery'||initial.status!=='awaiting_allocation'||!choice||initial.choiceHash!==hash(choice)||typeof sourceAuthority?.inspectReference!=='function'||typeof readActorSnapshot!=='function'||typeof readEvidence!=='function')throw new Error('Saved native Hope recovery outcome required');
    if(!initial.actorAfter)throw new Error('Saved native recovery frame requires reviewed migration');
    const e=structuredClone(readEvidence(c,a)),owner=choice.evidence;
    if(!e||Object.keys(e).sort().join(',')!=='actorId,campaignId,controlRevision,hp,id,kind,outcomeHash,ownerUserId,requestRef,sceneId,sequence,sourceRef,sourceRevision,stress'||e.kind!=='incoming_death_allocation'||e.campaignId!==c||e.sceneId!==owner.sceneId||e.actorId!==owner.actorId||e.ownerUserId!==owner.ownerUserId||e.controlRevision!==owner.controlRevision||e.requestRef!==initial.requestRef||e.outcomeHash!==hash(initial)||!['id','sourceRef','sourceRevision'].every(k=>id(e[k]))||!Number.isSafeInteger(e.sequence)||e.sequence<=owner.sequence)throw new Error('Exact native affected-owner recovery allocation required');
    const inspect=()=>{
      const scope={campaignId:c,sceneId:e.sceneId,actorId:e.actorId,ownerUserId:e.ownerUserId};
      inspectOwnerReceiptSource(sourceAuthority,cause.attack,scope);
      for(const source of [review?.evidence,owner]){if(!source)throw new Error('Saved private death review required');inspectOwnerReceiptSource(sourceAuthority,source,scope,{privateAudience:true});}
      if(deathEvent(c,a,'allocation'))inspectOwnerReceiptSource(sourceAuthority,e,scope,{privateAudience:true});
      else{const p=sourceAuthority.inspectReference(e.sourceRef,e.sourceRevision);if(p.campaign!==c||p.scene!==e.sceneId||p.principal!==e.ownerUserId||!p.actors.includes(e.actorId)||p.recipients?.length!==1||p.recipients[0]!==e.ownerUserId)throw new Error('Current private owner recovery source required');}
    };inspect();
    const actor=structuredClone(readActorSnapshot(c,e.actorId));if(actor?.actorId!==e.actorId||actor.ownerUserId!==e.ownerUserId||actor.controlRevision!==e.controlRevision)throw new Error('Current recovery owner required');
    const prior=deathEvent(c,a,'allocation');if(prior){if(JSON.stringify(prior.evidence)!==JSON.stringify(e))throw new Error('Immutable recovery allocation replay conflict');return outcome(c,a);}
    const before=read(c,e.actorId),hp=initial.after.defenses.hp.current,stress=initial.after.life.stress.current,budget=riskRecoveryBudget(initial);
    if(![e.hp,e.stress].every(n=>Number.isSafeInteger(n)&&n>=0)||e.hp>hp||e.stress>stress||e.hp+e.stress!==budget)throw new Error('Exact owner allocation of native Hope across marked HP and Stress required');
    if(hash(before)!==hash(initial.after)||hash(actor)!==hash(initial.actorAfter))throw new Error('Recovery compare-and-set is stale; native review required');
    const hpClearRider=planHpClearRider(db,c,before.defenses,e.hp);
    const life={...before.life,stress:{...before.life.stress,current:stress-e.stress},deathState:{...before.life.deathState,status:'recovered'},revision:before.life.revision+1},defenses={...before.defenses,hp:{...before.defenses.hp,current:hp-e.hp-(hpClearRider?.extraCleared??0)},revision:before.defenses.revision+1},after={life,defenses,hope:before.hope};
    const receipt={...(hpClearRider?{hpClearRider}:{}),id:`incoming-death-allocation:${a}`,outcomeHash:hash(initial),evidence:e,budget,before,after,actorAfter:actorAfter(actor,after),effectsCommitted:true};
    if(hash(readActorSnapshot(c,e.actorId))!==hash(actor)||JSON.stringify(readEvidence(c,a))!==JSON.stringify(e))throw new Error('Owner recovery evidence changed');inspect();
    db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(life),c,e.actorId);db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(defenses),c,e.actorId);db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));recordHpClearRider(db,c,before.defenses,receipt,hpClearRider);afterDeathResolved(c,a);return outcome(c,a);
  });}
  const blaze=createBlazeOfGlory({db,tx,readPcLife:read,rawOutcome,deathEvent,damageEvent,afterDeathResolved});
  return Object.freeze({...blaze,readDeathHopeSpend,initializePcLife:initialize,readPcLife:read,readIncomingDeathDraw:deathDraw,resolveIncomingDeath:resolve,readIncomingDeathOutcome:outcome,allocateIncomingDeathRecovery:allocate});
}
