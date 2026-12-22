// Rule reference (native audit):
// SRD 2.0 pp. 48-49: adversary spotlight, additive Fear costs and cap
// pp. 86-87: GM moves and Fear
// p. 90: adversary attacks. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 5, 7. Reservation, announcement and replay are native safeguards.
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {qualifiedStaticDefense,incomingDefenseTermsValid} from './incoming-damage.js';
import {preRollFearTerms} from './pre-roll-fear.js';
import {diceSpec,d,gmD20Roll,gmAttackDamage} from './dice.js';
import {validDamageDiceDefenseSources} from './weapon-damage-dice-defense.js';
import {armorAttackDefenseDecision,confirmsIncomingDefense,validArmorAttackDefense,armorAttackCost,armorAttackPostPayment,verifyArmorAttackPayment,incomingAttackRollTerms} from './armor-attack-defense.js';
import {validHpMarkStress,validAttackStress,settleNpcAttackStress,readNpcAttackStressPool,verifyNpcAttackStress} from './npc-attack-stress.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const decode=r=>r?JSON.parse(r.data):null;
/** Native reservation/notice state only. Funds remain unspent until an eventual
 * atomic validated attack transaction; draws require a durable entropy claim.
 */
export function openFearReservations(filename=':memory:'){
  const db=new DatabaseSync(filename);try{if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().some(r=>!['vk3_fear_pool','vk3_fear_reservations'].includes(r.name)))throw new Error('Dedicated Fear reservation database required');db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS vk3_fear_pool(campaign TEXT PRIMARY KEY,amount INTEGER); CREATE TABLE IF NOT EXISTS vk3_fear_reservations(campaign TEXT,request TEXT,data TEXT,PRIMARY KEY(campaign,request));');}catch(e){db.close();throw e;}
  const tx=(check,fn)=>{if(typeof check!=='function')throw new Error('Native Fear authority required');db.exec('BEGIN IMMEDIATE');try{check();const value=fn();check();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}};
  return Object.freeze({...createFearReservations({db,tx}),close:()=>db.close()});
}
/** Same native Fear rules can share the authoritative action transaction. The
 * application owns schema/connection; this factory neither opens nor closes it. */
export function createFearReservations({db,tx,captureIncomingConditions=()=>null,revalidateIncomingConditions=()=>{},onIncomingRolled=()=>{},verifyIncomingConditionOutcome=()=>{},readFeatureReserved=()=>0}){
  if(typeof db?.prepare!=='function'||typeof tx!=='function'||[captureIncomingConditions,revalidateIncomingConditions,onIncomingRolled,verifyIncomingConditionOutcome,readFeatureReserved].some(hook=>typeof hook!=='function'))throw new TypeError('Native Fear connection, transaction and outcome hooks required');
  const read=(c,q)=>decode(db.prepare('SELECT data FROM vk3_fear_reservations WHERE campaign=? AND request=?').get(c,q));
  const reserved=c=>db.prepare('SELECT data FROM vk3_fear_reservations WHERE campaign=?').all(c).map(decode).filter(r=>['awaiting_announcement','announced'].includes(r.status)).reduce((n,r)=>n+r.terms.baseCost,0)+readFeatureReserved(c);
  function readPool(campaign){
    const amount=db.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get(campaign)?.amount,held=reserved(campaign);
    if(!Number.isSafeInteger(amount)||amount<0||amount>12||!Number.isSafeInteger(held)||held<0||held>amount)throw new Error('Current initialized native Fear pool required');
    return Object.freeze({amount,reserved:held,available:amount-held});
  }
  function initialize(campaign,amount,{check}){if(typeof campaign!=='string'||!campaign||!Number.isSafeInteger(amount)||amount<0||amount>12)throw new Error('Native Fear pool required');return tx(check,()=>{const old=db.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get(campaign);if(old&&old.amount!==amount)throw new Error('Fear already initialized');if(!old)db.prepare('INSERT INTO vk3_fear_pool VALUES(?,?)').run(campaign,amount);return amount;});}
  function reserve(campaign,requestRef,{readOpportunity,check}){return tx(check,()=>{
    const opportunity=structuredClone(readOpportunity(campaign,requestRef));if(opportunity?.campaignId!==campaign||opportunity.request?.id!==requestRef)throw new Error('Exact native Fear opportunity required');
    const old=read(campaign,requestRef),fingerprint=hash(opportunity);if(old){if(old.fingerprint!==fingerprint)throw new Error('Immutable Fear reservation conflict');return old;}
    const pool=db.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get(campaign);if(!pool)throw new Error('Campaign Fear unavailable');
    const terms=preRollFearTerms({...opportunity,fear:pool.amount,reservedFear:reserved(campaign)}),row={terms,bindingHash:hash(terms),fingerprint,status:'awaiting_announcement',publication:{campaignId:campaign,requestRef,bindingHash:hash(terms),status:'not_started',attemptCount:0},history:[{status:'awaiting_announcement'}]};
    if(hash(readOpportunity(campaign,requestRef))!==fingerprint)throw new Error('Fear opportunity changed');db.prepare('INSERT INTO vk3_fear_reservations VALUES(?,?,?)').run(campaign,requestRef,JSON.stringify(row));return row;
  });}
  function claimAnnouncement(c,q,{check,readOpportunity}){return tx(check,()=>{
    const row=read(c,q);if(!row||row.status!=='awaiting_announcement'||row.publication?.status!=='not_started'||row.publication.attemptCount!==0)throw new Error('Fear publication already attempted or unavailable');
    if(typeof readOpportunity!=='function'||hash(readOpportunity(c,q))!==row.fingerprint)throw new Error('Pending pre-roll opportunity changed');
    const publication={...row.publication,status:'delivering',attemptCount:1,attemptId:randomUUID()},after={...row,publication};
    if(hash(readOpportunity(c,q))!==row.fingerprint)throw new Error('Fear opportunity changed before publication');
    db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify(after),c,q);return publication;
  });}
  function markAnnouncementUncertain(c,q,attemptId,{check}){return tx(check,()=>{
    const row=read(c,q);if(!row||row.status!=='awaiting_announcement'||!['delivering','uncertain'].includes(row.publication?.status)||row.publication.attemptId!==attemptId)throw new Error('Exact pending Fear publication attempt required');
    const publication={...row.publication,status:'uncertain'};db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify({...row,publication}),c,q);return publication;
  });}
  function recordAnnouncementResponse(c,q,attemptId,{check,readResponse}){return tx(check,()=>{
    const row=read(c,q);if(!row||!['delivering','uncertain','delivered'].includes(row.publication?.status)||row.publication.attemptId!==attemptId||typeof readResponse!=='function')throw new Error('Exact saved Fear publication attempt required');
    const response=structuredClone(readResponse(c,q));
    if(response?.campaignId!==c||response.requestRef!==q||response.attemptId!==attemptId||typeof response.channelId!=='string'||!response.channelId||typeof response.messageId!=='string'||!response.messageId||typeof response.audienceFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(response.audienceFingerprint))throw new Error('Exact native Fear send response required');
    if(row.publication.response){if(JSON.stringify(row.publication.response)!==JSON.stringify(response))throw new Error('Immutable Fear send response conflict');return row.publication;}
    if(JSON.stringify(readResponse(c,q))!==JSON.stringify(response))throw new Error('Fear send response changed');
    const publication={...row.publication,response};db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify({...row,publication}),c,q);return publication;
  });}
  function acknowledge(campaign,requestRef,{readNotice,readOpportunity,check}){return tx(check,()=>{
    const row=read(campaign,requestRef),notice=structuredClone(readNotice(campaign,requestRef));
    if(typeof readOpportunity!=='function'||!row||hash(readOpportunity(campaign,requestRef))!==row.fingerprint)throw new Error('Pending pre-roll opportunity changed');
    if(!['delivering','uncertain','delivered'].includes(row.publication?.status)||notice?.attemptId!==row.publication.attemptId)throw new Error('Exact saved Fear publication attempt required');
    if(row.publication.response&&notice?.messageId!==row.publication.response.messageId)throw new Error('Fear notice must match saved native send response');
    if(!row||!['awaiting_announcement','announced'].includes(row.status)||notice?.status!=='delivered'||notice.kind!=='pre_roll_fear'||notice.requestRef!==requestRef||notice.bindingHash!==row.bindingHash
      ||notice.baseCost!==row.terms.baseCost||notice.printedFearCost!==0||notice.npcId!==row.terms.npcId||notice.actorId!==row.terms.actorId||!Array.isArray(notice.recipientIds)||notice.recipientIds.length!==1||notice.recipientIds[0]!==row.terms.ownerUserId||typeof notice.messageId!=='string'||!notice.messageId)throw new Error('Exact delivered owner Fear announcement required');
    if(row.notice){if(JSON.stringify(row.notice)!==JSON.stringify(notice))throw new Error('Fear notice replay conflict');return row;}
    const after={...row,status:'announced',notice,publication:{...row.publication,status:'delivered',messageId:notice.messageId},history:[...row.history,{status:'announced',messageId:notice.messageId}]};if(JSON.stringify(readNotice(campaign,requestRef))!==JSON.stringify(notice)||hash(readOpportunity(campaign,requestRef))!==row.fingerprint)throw new Error('Fear notice or opportunity changed');db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify(after),campaign,requestRef);return after;
  });}
  function cancel(c,q,{check,readPublication}){return tx(check,()=>{
    const row=read(c,q);if(!row)throw new Error('Native Fear reservation required');if(row.status==='cancelled')return row;
    if(row.status!=='awaiting_announcement'||row.notice)throw new Error('Acknowledged Fear interruption requires reviewed recovery');
    if(row.publication?.status!=='not_started'||row.publication.attemptCount!==0)throw new Error('Attempted or uncertain Fear publication requires reviewed recovery');
    if(typeof readPublication!=='function')throw new Error('Native unattempted Fear publication proof required');
    const publication=structuredClone(readPublication(c,q));
    if(publication?.campaignId!==c||publication.requestRef!==q||publication.bindingHash!==row.bindingHash||publication.status!=='not_started'||publication.attemptCount!==0)throw new Error('Attempted or uncertain Fear publication requires reviewed recovery');
    const after={...row,status:'cancelled',history:[...row.history,{status:'cancelled'}]};
    if(JSON.stringify(readPublication(c,q))!==JSON.stringify(publication))throw new Error('Fear publication changed during cancellation');
    db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify(after),c,q);return after;
  });}
  function recoverUnreserved(c,q,{check,readHold,readReview,readPublication}){return tx(check,()=>{
    if([readHold,readReview,readPublication].some(f=>typeof f!=='function'))throw new Error('Native orphan hold recovery evidence required');
    const hold=structuredClone(readHold(c,q)),review=structuredClone(readReview(c,q)),publication=structuredClone(readPublication(c,q));
    if(hold?.campaignId!==c||hold.requestRef!==q||!['held','cancelled'].includes(hold.status)||typeof hold.decisionRef!=='string'||!hold.decisionRef)throw new Error('Exact native orphan hold required');
    if(review?.campaignId!==c||review.requestRef!==q||review.decisionRef!==hold.decisionRef||review.status!=='approved'||review.operation!=='cancel_unreserved_fear_hold'||typeof review.id!=='string'||!review.id||typeof review.reviewerUserId!=='string'||!review.reviewerUserId)throw new Error('Inspected approved native recovery review required');
    const old=read(c,q);if(old){if(old.recoveryKind!=='unreserved_hold'||JSON.stringify(old.review)!==JSON.stringify(review))throw new Error('Existing Fear reservation cannot use orphan recovery');return old;}
    if(hold.status!=='held'||publication?.campaignId!==c||publication.requestRef!==q||publication.decisionRef!==hold.decisionRef||publication.status!=='not_started'||publication.attemptCount!==0)throw new Error('Unattempted orphan Fear publication required');
    const terms={campaignId:c,requestRef:q,decisionRef:hold.decisionRef},row={terms,bindingHash:hash(terms),fingerprint:null,status:'cancelled',recoveryKind:'unreserved_hold',review,publication,history:[{status:'cancelled',reviewRef:review.id}]};
    if(JSON.stringify(readHold(c,q))!==JSON.stringify(hold)||JSON.stringify(readReview(c,q))!==JSON.stringify(review)||JSON.stringify(readPublication(c,q))!==JSON.stringify(publication))throw new Error('Orphan recovery evidence changed');
    db.prepare('INSERT INTO vk3_fear_reservations VALUES(?,?,?)').run(c,q,JSON.stringify(row));return row;
  });}
  function prepareIncoming(c,q,{check,readCandidate},refresh=false){return tx(check,()=>{
    const row=read(c,q);if(row?.status!=='announced'||row.publication?.status!=='delivered'||typeof readCandidate!=='function')throw new Error('Acknowledged native Fear announcement required before incoming offer');
    const candidate=structuredClone(readCandidate(c,q)),t=row.terms;
    const strings=['id','campaignId','sceneId','requestRef','decisionRef','actorId','ownerUserId','controlRevision','npcId','sourceRef','sourceRevision','targetRevision','encounterRevision','statblockRevision','ruleFingerprint','damageExpression','damageType'];
    if(!candidate||Object.keys(candidate).length!==strings.length+7+Number(Object.hasOwn(candidate,'hpMarkStress'))+Number(Object.hasOwn(candidate,'attackStress'))+Number(Object.hasOwn(candidate,'preAttackDefense'))+Number(Object.hasOwn(candidate,'damageDiceDefense'))||Object.hasOwn(candidate,'hpMarkStress')&&(!validHpMarkStress(candidate.hpMarkStress)||candidate.attackStress)||Object.hasOwn(candidate,'attackStress')&&!validAttackStress(candidate.attackStress)||Object.hasOwn(candidate,'preAttackDefense')&&!validArmorAttackDefense(candidate.preAttackDefense)||Object.hasOwn(candidate,'damageDiceDefense')&&!validDamageDiceDefenseSources(candidate.damageDiceDefense)||strings.some(k=>typeof candidate[k]!=='string'||!candidate[k]||candidate[k].length>256)
      ||candidate.campaignId!==c||candidate.sceneId!==t.sceneId||candidate.requestRef!==q||candidate.decisionRef!==t.decisionRef||candidate.actorId!==t.actorId||candidate.ownerUserId!==t.ownerUserId||candidate.controlRevision!==t.controlRevision||candidate.npcId!==t.npcId
      ||!/^[a-f0-9]{64}$/.test(candidate.ruleFingerprint)||!['physical','magic'].includes(candidate.damageType)||![candidate.attackBonus,candidate.evasion,candidate.major,candidate.severe].every(Number.isSafeInteger)||candidate.evasion<1||candidate.major<1||candidate.severe<candidate.major
      ||typeof candidate.advantage!=='boolean'||typeof candidate.disadvantage!=='boolean'||candidate.advantage&&candidate.disadvantage
      ||!incomingDefenseTermsValid(candidate.defenses))throw new Error('Exact inspected native incoming attack candidate required');
    diceSpec(candidate.damageExpression);
    const fingerprint=hash(candidate),old=row.incoming;
    if(old?.termsHash===fingerprint)return old;
    let superseded=row.supersededOffers??[],revision=1;
    if(old){
      if(!refresh)throw new Error('Immutable incoming offer conflict');
      if(!['awaiting_defense','hold_for_owner','ready'].includes(old.status)||old.drawAttempt||old.result||old.effectsCommitted!==false||row.completion||hash(old.terms)!==old.termsHash||!['id','campaignId','sceneId','requestRef','decisionRef','actorId','ownerUserId','controlRevision','npcId','sourceRef','sourceRevision'].every(k=>old.terms[k]===candidate[k])||!Array.isArray(superseded)||superseded.length>=16||old.offerRevision!==undefined&&old.offerRevision!==superseded.length+1)throw new Error('Only an unexecuted exact incoming offer can be superseded');
      revision=superseded.length+2;
      superseded=[...superseded,{offer:old,offerHash:hash(old),replacedBy:fingerprint}];
    }else if(refresh)throw new Error('Existing native incoming offer required');
    const incoming={terms:candidate,termsHash:fingerprint,status:'awaiting_defense',effectsCommitted:false,...(old?{offerRevision:revision}:{})};
    if(hash(readCandidate(c,q))!==fingerprint)throw new Error('Incoming candidate changed');
    db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify({...row,incoming,...(old?{supersededOffers:superseded,history:[...row.history,{status:'offer_superseded',offerRevision:revision,priorTermsHash:old.termsHash,termsHash:fingerprint}]}:{})}),c,q);return incoming;
  });}
  function incomingDefense(c,q,mode,{check,readCandidate,readEvidence}){return tx(check,()=>{
    const row=read(c,q),incoming=row?.incoming;
    if(row?.status!=='announced'||!incoming||!['awaiting_defense','hold_for_owner','ready'].includes(incoming.status)||typeof readCandidate!=='function'||typeof readEvidence!=='function'||hash(readCandidate(c,q))!==incoming.termsHash)throw new Error('Current native incoming offer required');
    const evidence=structuredClone(readEvidence(c,q)),t=incoming.terms;
    if(evidence?.campaignId!==c||evidence.sceneId!==t.sceneId||evidence.attackRef!==t.id||evidence.termsHash!==incoming.termsHash||evidence.ownerUserId!==t.ownerUserId||evidence.actorId!==t.actorId||evidence.controlRevision!==t.controlRevision
      ||!['id','sourceRef','sourceRevision'].every(k=>typeof evidence[k]==='string'&&evidence[k])||!Number.isSafeInteger(evidence.sequence)||evidence.sequence<1)throw new Error('Exact affected owner defense evidence required');
    let after;
    if(mode==='review'){
      if(evidence.kind!=='incoming_defense_review')throw new Error('Native owner defense review required');
      if(incoming.review){if(JSON.stringify(incoming.review)!==JSON.stringify(evidence))throw new Error('Immutable owner review conflict');return incoming;}
      after={...incoming,review:evidence,choices:[]};
    }else{
      if(evidence.kind!=='incoming_defense_choice'||!incoming.review||evidence.reviewRef!==incoming.review.id||evidence.sequence<=incoming.review.sequence||!['confirm_base_defenses','withhold_defense',armorAttackDefenseDecision].includes(evidence.decision)||evidence.decision===armorAttackDefenseDecision&&!validArmorAttackDefense(t.preAttackDefense))throw new Error('Ordered reviewed explicit owner defense choice required');
      if(confirmsIncomingDefense(evidence.decision)&&!qualifiedStaticDefense(t.defenses))throw new Error('Feature defenses require their separate native reviewed route');
      const prior=incoming.choices.find(e=>e.id===evidence.id);if(prior){if(JSON.stringify(prior)!==JSON.stringify(evidence))throw new Error('Owner defense choice replay conflict');return incoming;}
      if(incoming.status==='ready')throw new Error('Owner defense already confirmed');
      const last=incoming.choices.at(-1);if(last&&evidence.sequence<=last.sequence)throw new Error('Owner defense choice sequence changed');
      after={...incoming,status:confirmsIncomingDefense(evidence.decision)?'ready':'hold_for_owner',choices:[...incoming.choices,evidence]};
    }
    if(hash(readCandidate(c,q))!==incoming.termsHash||JSON.stringify(readEvidence(c,q))!==JSON.stringify(evidence))throw new Error('Incoming defense authority changed');
    db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify({...row,incoming:after}),c,q);return after;
  });}
  function rollIncoming(c,q,{check,readCandidate,readDefense,rng=d,readAlliedActors}){
    if(typeof check!=='function'||typeof readDefense!=='function'||typeof rng!=='function')throw new Error('Native reviewed incoming attack required');
    // The claim is committed separately from spending and dice. A killed or
    // revoked execution cannot become a fresh attack roll on the next retry.
    const readArmorFrame=(t)=>decode(db.prepare('SELECT data FROM vk3_pc_defenses WHERE campaign=? AND actor=?').get(c,t.actorId));
    const readMarkFrame=t=>({life:decode(db.prepare('SELECT data FROM vk3_pc_life WHERE campaign=? AND actor=?').get(c,t.actorId)),defenses:readArmorFrame(t),hope:decode(db.prepare('SELECT data FROM vk3_action_hope WHERE campaign=? AND actor=?').get(c,t.actorId))});
    const markFrame=t=>/^armor:armor-mark-(stress|hope):/.test(t.defenses.sourceRef)?readMarkFrame(t):null;
    const plan=tx(check,()=>{
      const row=read(c,q),incoming=row?.incoming;
      if(!incoming)throw new Error('Native reviewed incoming attack required');
      const defense=structuredClone(readDefense(c,q)),choice=incoming.choices?.at(-1);
      if(!incoming.review||!confirmsIncomingDefense(choice?.decision)||JSON.stringify(defense)!==JSON.stringify({review:incoming.review,choice}))throw new Error('Current exact native owner defense proofs required');
      if(incoming.result){verifyNpcAttackStress(c,incoming.terms,incoming.result);if(incoming.result.preAttackDefense)verifyArmorAttackPayment(incoming.terms,incoming.result.preAttackDefense);return {prior:incoming.result};}
      if(incoming.drawAttempt)throw new Error('Native GM dice attempt requires reconciliation; no reroll');
      if(row.status!=='announced'||row.publication?.status!=='delivered'||incoming.status!=='ready'||typeof readCandidate!=='function'||hash(readCandidate(c,q))!==incoming.termsHash)throw new Error('Current ready native incoming attack required');
      const pool=db.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get(c);
      if(!pool||!Number.isSafeInteger(pool.amount)||pool.amount<reserved(c)||pool.amount<row.terms.baseCost||pool.amount>12||![0,1].includes(row.terms.baseCost)||row.terms.printedFearCost!==0)throw new Error('Exact reserved campaign Fear required');
      // Check all mandatory payment riders before claiming any attack entropy.
      if(choice.decision===armorAttackDefenseDecision)armorAttackCost(incoming.terms,readArmorFrame(incoming.terms),markFrame(incoming.terms));
      const conditionContext=captureIncomingConditions(c,q,incoming.terms,readAlliedActors);
      const drawAttempt={id:'gm-draw:'+hash([c,q,incoming.termsHash,incoming.review.id,choice.id]),status:'claimed',termsHash:incoming.termsHash,defenseHash:hash(defense),faces:[],effectsCommitted:false,...(conditionContext===null?{}:{conditionContext})},after={...row,incoming:{...incoming,drawAttempt}};
      if(hash(readCandidate(c,q))!==incoming.termsHash||hash(readDefense(c,q))!==hash(defense))throw new Error('Incoming execution authority changed');
      db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify(after),c,q);
      return {row:after,defense};
    });
    if(plan.prior)return plan.prior;
    const faces=[],proof=plan.row.incoming;let applied=null;
    const readArmor=()=>decode(db.prepare('SELECT data FROM vk3_pc_defenses WHERE campaign=? AND actor=?').get(c,proof.terms.actorId));
    const current=()=>{
      check();
      const r=read(c,q),a=r?.incoming?.drawAttempt;
      if(applied){
        if(hash(r)!==hash(applied.row)||db.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get(c)?.amount!==applied.result.fear.after||hash(readDefense(c,q))!==hash(plan.defense))throw new Error('Committed incoming execution changed');
        revalidateIncomingConditions(c,proof.terms,proof.drawAttempt.conditionContext??null,readAlliedActors);
        verifyIncomingConditionOutcome(c,q,proof.terms,applied.result,proof.drawAttempt.conditionContext??null);
        // The exact pre-mutation candidate was checked immediately before
        // applying native expiry. A successful expiry intentionally changes
        // the condition fingerprint, so validate its receipt instead.
        if(applied.result.preAttackDefense&&hash(readArmor())!==hash(applied.result.preAttackDefense.after))throw Error('Committed pre-attack Armor cost changed');
        if(applied.result.preAttackDefense?.markEffects&&hash(readMarkFrame(proof.terms))!==hash(applied.result.preAttackDefense.markEffects.after))throw Error('Committed pre-attack Armor mark riders changed');
        if(applied.result.attackStress&&hash(readNpcAttackStressPool(db,c,proof.terms.npcId))!==hash(applied.result.attackStress.after))throw Error('Committed attacker Stress changed');
        if(!applied.expired&&!applied.result.attackStress&&hash(readCandidate(c,q))!==applied.candidateHash)throw new Error('Incoming candidate changed during execution');
        return;
      }
      if(r?.incoming?.termsHash!==proof.termsHash||a?.id!==proof.drawAttempt.id||a.status!=='claimed'||hash(a.conditionContext??null)!==hash(proof.drawAttempt.conditionContext??null)||hash(readCandidate(c,q))!==proof.termsHash||hash(readDefense(c,q))!==hash(plan.defense))throw new Error('Incoming execution authority changed');
      revalidateIncomingConditions(c,proof.terms,proof.drawAttempt.conditionContext??null,readAlliedActors);
    };
    function saveAttempt(status){const row=read(c,q);if(row?.incoming?.drawAttempt?.id===proof.drawAttempt.id&&row.incoming.drawAttempt.status==='claimed')db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify({...row,incoming:{...row.incoming,drawAttempt:{...proof.drawAttempt,status,faces:[...faces]}}}),c,q);}
    try{return tx(current,()=>{
      const row=read(c,q),incoming=row.incoming,pool=db.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get(c);
      if(row.status!=='announced'||incoming.status!=='ready'||!pool||!Number.isSafeInteger(pool.amount)||pool.amount<reserved(c)||pool.amount<row.terms.baseCost||pool.amount>12)throw new Error('Exact reserved campaign Fear required');
      db.prepare('UPDATE vk3_fear_pool SET amount=? WHERE campaign=?').run(pool.amount-row.terms.baseCost,c);
      const draw=sides=>{const face={sides,value:null};faces.push(face);const value=rng(sides);face.value=Number.isSafeInteger(value)?value:null;return value;};
      const t=incoming.terms,choice=incoming.choices.at(-1);
      let defenseCost=null,candidateHash=incoming.termsHash,face,effective=t,postPayment=null;
      // SRD pp. 73-74: the slot is paid before attack entropy, regardless of hit.
      // The claim, slot, Fear and resulting faces are one validated transaction.
      if(choice.decision===armorAttackDefenseDecision){
        defenseCost=armorAttackCost(t,readArmor(),markFrame(t));
        db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(defenseCost.after),c,t.actorId);
        const riders=defenseCost.markEffects;
        if(riders?.stressMarked)db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(riders.after.life),c,t.actorId);
        if(riders?.hopeGain)db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(riders.after.hope),c,t.actorId);
        const next=readCandidate(c,q);
        postPayment=armorAttackPostPayment(t,defenseCost,next);
        // Keep the original paid option (including original available slots).
        effective=postPayment?{...t,...postPayment}:t;
        candidateHash=hash(next);
        if(t.preAttackDefense.kind==='evasion_die')face=draw(t.preAttackDefense.sides);
      }
      const roll=gmD20Roll(incomingAttackRollTerms(effective,choice.decision,face),draw),damage=gmAttackDamage(roll,effective.damageExpression,draw,t.damageDiceDefense);
      const result={id:t.id+':roll',campaignId:c,requestRef:q,attackRef:t.id,decisionRef:t.decisionRef,termsHash:incoming.termsHash,reviewRef:incoming.review.id,choiceRef:incoming.choices.at(-1).id,fear:{before:pool.amount,after:pool.amount-row.terms.baseCost,amount:row.terms.baseCost},roll,damage,damageType:t.damageType,...(defenseCost?{preAttackDefense:{...defenseCost,...(face===undefined?{}:{face}),...(postPayment?{postPayment}:{})}}:{}),fearCommitted:true,hpEffectsCommitted:false};
      if(hash(readCandidate(c,q))!==candidateHash||hash(readDefense(c,q))!==hash(plan.defense))throw new Error('Incoming execution authority changed');
      // SRD p. 74: a completed attack, hit or miss, triggers compulsory Stress.
      // Apply in the same transaction after the attack dice, before hit mitigation.
      if(t.attackStress)result.attackStress=settleNpcAttackStress(db,c,t);
      onIncomingRolled(c,q,t,result,proof.drawAttempt.conditionContext??null);
      const after={...row,status:'executing',incoming:{...incoming,status:roll.success?'awaiting_armor':'missed',result,drawAttempt:{...proof.drawAttempt,status:'recorded',faces:[...faces]}},history:[...row.history,{status:'executing',resultRef:result.id}]};
      db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify(after),c,q);
      applied={row:after,result,candidateHash,expired:roll.success&&proof.drawAttempt.conditionContext?.conditions?.some(e=>e.eligible)===true};
      return result;
    });}catch(error){try{tx(()=>{},()=>saveAttempt('held'));}catch{}throw error;}

  }
  function completeIncoming(c,q,{check,readDamage,readDeathEligibility,readDeathOutcome}){return tx(check,()=>{
    const row=read(c,q),incoming=row?.incoming,r=incoming?.result,t=incoming?.terms;
    if(row?.status==='completed'){verifyNpcAttackStress(c,t,r);if(r.preAttackDefense)verifyArmorAttackPayment(t,r.preAttackDefense);return row.completion;}
    if(row?.status!=='executing'||!r||!t||!['missed','awaiting_armor'].includes(incoming.status))throw new Error('Saved terminal native incoming outcome required');
    verifyNpcAttackStress(c,t,r);if(r.preAttackDefense)verifyArmorAttackPayment(t,r.preAttackDefense);
    let damage=null,death=null,originalActionBlocked=false;
    if(r.roll.success){
      if(typeof readDamage!=='function'||typeof readDeathEligibility!=='function')throw new Error('Native damage and death eligibility readers required');
      damage=structuredClone(readDamage(c,t.id));const a=damage?.attack;
      if(damage?.kind!=='incoming_damage'||damage.id!==`incoming-damage:${t.id}`||damage.outcome?.effectsCommitted!==true||a?.campaignId!==c||a.id!==t.id||a.resultRef!==r.id||a.resultHash!==hash(r)||a.termsHash!==incoming.termsHash||a.actorId!==t.actorId||a.ownerUserId!==t.ownerUserId||a.controlRevision!==t.controlRevision||a.sceneId!==t.sceneId)throw new Error('Exact committed incoming damage receipt required');
      const eligibility=structuredClone(readDeathEligibility(c,t.id));
      if(damage.outcome.deathChoiceRequired){
        if(!eligibility||typeof readDeathOutcome!=='function')throw new Error('Affected owner death choice remains pending; interruption stays held');
        death=structuredClone(readDeathOutcome(c,t.id));if(death?.status!=='resolved')throw new Error('Affected owner death choice remains pending; interruption stays held');
        const life=death.after?.life,hp=death.after?.defenses?.hp;
        const expected=death.move==='risk_it_all'?death.result==='dead'?'dead':death.result==='recovered'||death.result==='allocate_recovery'?'recovered':null:death.move==='avoid_death'?['unconscious','journey_ended'].includes(death.result)?death.result:null:death.move==='blaze_of_glory'&&death.result==='blaze_pending'?'dead':null;
        if(eligibility.id!==`incoming-death:${t.id}`||eligibility.causeRef!==damage.id||eligibility.campaignId!==c||eligibility.actorId!==t.actorId||eligibility.ownerUserId!==t.ownerUserId||eligibility.controlRevision!==t.controlRevision||eligibility.sceneId!==t.sceneId||death.id!==`incoming-death-outcome:${t.id}`||death.causeRef!==damage.id||death.requestRef!==eligibility.id||death.effectsCommitted!==true||death.choiceRef!==`incoming-death-choice:${t.id}`||typeof death.choiceHash!=='string'||!/^[a-f0-9]{64}$/.test(death.choiceHash)||!death.before?.defenses||hash(death.before.defenses)!==hash(damage.after)||!expected
          ||life?.campaignId!==c||life.actorId!==t.actorId||life.ownerUserId!==t.ownerUserId||life.controlRevision!==t.controlRevision||life.deathState?.request!==eligibility.id||life.deathState.status!==expected||life.status!==(['dead','journey_ended'].includes(expected)?'dead':'active')||![hp?.current,hp?.max].every(Number.isSafeInteger)||hp.max<1||hp.max>12||hp.current<0||hp.current>hp.max
          ||death.result==='allocate_recovery'&&death.allocation?.effectsCommitted!==true||death.move==='blaze_of_glory'&&death.blazeFinal?.effectsCommitted!==true)throw new Error('Exact resolved native owner death outcome required');
        if(death.after.defenses.campaignId!==c||death.after.defenses.actorId!==t.actorId||death.after.defenses.ownerUserId!==t.ownerUserId||death.after.defenses.controlRevision!==t.controlRevision)throw new Error('Exact native death resource owner required');
        originalActionBlocked=expected!=='recovered'||life.status!=='active'||hp.current>=hp.max;
        if(hash(readDeathOutcome(c,t.id))!==hash(death))throw new Error('Native death outcome changed during completion');
      }else if(eligibility)throw new Error('Unexpected incoming death eligibility requires native review');
      if(hash(readDamage(c,t.id))!==hash(damage)||hash(readDeathEligibility(c,t.id))!==hash(eligibility))throw new Error('Incoming terminal damage evidence changed');
    }else if(incoming.status!=='missed'||r.damage!==null)throw new Error('Exact saved native miss required');
    const completion={campaignId:c,requestRef:q,decisionRef:t.decisionRef,resultRef:r.id,damageRef:damage?.id??null,damageHash:damage?hash(damage):null,deathOutcomeRef:death?.id??null,deathOutcomeHash:death?hash(death):null,originalActionBlocked,requiresOriginalActionReview:true};
    db.prepare('UPDATE vk3_fear_reservations SET data=? WHERE campaign=? AND request=?').run(JSON.stringify({...row,status:'completed',incoming:{...incoming,status:r.roll.success?'resolved':'missed'},completion,history:[...row.history,{status:'completed',resultRef:r.id}]}),c,q);return completion;
  });}
  return Object.freeze({initialize,reserve,claimAnnouncement,markAnnouncementUncertain,recordAnnouncementResponse,acknowledge,cancel,recoverUnreserved,prepareIncoming,refreshIncoming:(c,q,options)=>prepareIncoming(c,q,options,true),rollIncoming,completeIncoming,
    reviewIncoming:(c,q,options)=>incomingDefense(c,q,'review',options),recordIncomingDefense:(c,q,options)=>incomingDefense(c,q,'choice',options),
    read,readPublication:(c,q)=>read(c,q)?.publication??null,reserved,readPool});
}
