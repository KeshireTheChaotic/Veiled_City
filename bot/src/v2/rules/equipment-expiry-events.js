// SRD 2.0 pp. 49-50,83-84: event-expiring equipment effects use committed
// native outcomes, not an attempted roll, attack, Armor mark or current HP.
// The action receipt sequence is shared with equipment activation. No new
// gameplay authority, dice, mutation, or separate expiry counter.
import {createHash} from 'node:crypto';
import {imposedStressOutcome} from './pc-resources.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const hpMarkError=()=>Error('Exact committed owner HP-mark event required');
const ownerHpFrame=(v,c,a,u)=>v?.campaignId===c&&v.actorId===a&&v.ownerUserId===u&&
 Number.isSafeInteger(v.hp?.current)&&Number.isSafeInteger(v.hp?.max)&&v.hp.current>=0&&v.hp.current<=v.hp.max;

// SRD 2.0 pp. 49,74,83: Accursed Stress can mark the peer attacker's
// HP. Its recorded damage receipt also owns the defender's separate mark.
function verifyPeerRetaliationMark(db,c,a,u,event,r){
 const attack=r.attack,roll=r.outcome.retaliationRoll;
 const read=db.prepare('SELECT rowid,data FROM vk3_action_events WHERE campaign=? AND source=?');
 const parentRow=read.get(c,attack.id),parent=parentRow&&JSON.parse(parentRow.data);
 const claimKey='incoming-armor-draw:'+hash(attack.id),claimRow=read.get(c,claimKey);
 const claim=claimRow&&JSON.parse(claimRow.data);
 // An aggregate child is not a second attack. Authenticate it against the
 // original parent, immutable cohort, recorded damage claim and intrinsic.
 if(parent?.kind==='native_pc_attack_peer_child'){
  const q=parent.requestRef,rootRow=read.get(c,parent.parentRef),root=rootRow&&JSON.parse(rootRow.data),
   intrinsicRow=read.get(c,'owner-action-intrinsic:'+hash(q)),intrinsic=intrinsicRow&&JSON.parse(intrinsicRow.data),
   damageRow=read.get(c,'pc-attack-damage-claim:'+hash(q)),damage=damageRow&&JSON.parse(damageRow.data);
  const refs=root?.peerChildRefs?.filter(v=>v.id===parent.id)??[],ref=refs[0],capture=root?.hostileCohort?.peerDefenders?.find(v=>v.targetIndex===parent.targetIndex),target=root?.targets?.[parent.targetIndex];
  if(root?.kind!=='native_pc_attack'||root.id!=='pc-attack:'+hash(q)||root.id!==parent.parentRef||root.campaignId!==c||root.sceneId!==parent.sceneId||root.actorId!==a||root.requestRef!==q||root.effectsCommitted!==true||
   rootRow.rowid<=parentRow.rowid||rootRow.rowid>=event.rowid||refs.length!==1||parent.id!==root.id+':peer:'+hash(parent.npcId)||ref.childHash!==hash(parent)||ref.actorId!==parent.npcId||ref.targetIndex!==parent.targetIndex||ref.evidenceHash!==parent.evidenceHash||ref.termsHash!==parent.termsHash||parent.termsHash!==hash(parent.peerTarget)||
   capture?.actorId!==parent.npcId||capture.evidenceHash!==parent.evidenceHash||capture.termsHash!==parent.termsHash||target?.npcId!==parent.npcId||target.peer!==true||target.hit!==true||
   hash(root.request)!==hash(parent.request)||root.requestHash!==parent.requestHash||hash(root.rollProof)!==hash(parent.rollProof)||hash(root.weapon)!==hash(parent.weapon)||hash(root.damage)!==hash(parent.damage)||root.damageType!==parent.damageType||
   damage?.status!=='recorded'||damage.effectRef!==root.id||damage.hostileCohortHash!==hash(root.hostileCohort)||damage.requestHash!==root.requestHash||!damage.childPlan?.some(v=>hash({...v,childHash:ref.childHash})===hash(ref))||
   intrinsic?.kind!=='native_owner_action_intrinsic'||intrinsic.campaignId!==c||intrinsic.actorId!==a||intrinsic.requestRef!==q||intrinsic.effectRef!==root.id||intrinsic.effectHash!==hash(root)||intrinsic.effectsCommitted!==true||intrinsic.result?.success!==true||intrinsicRow.rowid<=rootRow.rowid||intrinsicRow.rowid>=event.rowid||
   claimRow?.rowid<=intrinsicRow.rowid)throw hpMarkError();
 }
 if(r.id!==event.source||r.id!=='incoming-damage:'+attack.id||r.request?.attackRef!==attack.id||
  r.request.campaignId!==c||attack.campaignId!==c||attack.actorId===a||attack.resultRef!==attack.id||
  !['native_pc_attack','native_pc_attack_peer_child'].includes(parent?.kind)||parent.id!==attack.id||parent.campaignId!==c||parent.actorId!==a||
  parent.requestRef!==attack.retaliation?.requestRef||parent.effectsCommitted!==true||parentRow.rowid>=event.rowid||
  !parent.peerTarget||parent.peerTarget.actorId!==attack.actorId||parent.peerTarget.ownerUserId!==attack.ownerUserId||
  hash(parent)!==attack.resultHash||hash(parent.peerTarget)!==attack.termsHash||
  !attack.retaliation?.source||hash(roll.source??null)!==hash(attack.retaliation.source)||
  hash(parent.peerTarget.hpMarkStress??null)!==hash(attack.retaliation.source)||
  roll.face!==4||roll.sides!==4||roll.hpMarked!==1||roll.hpMarks!==r.outcome.hpMarks||
  !Number.isSafeInteger(roll.hpMarks)||roll.hpMarks<1||roll.hpMarks>12||roll.existingDeathRef||
  ![roll.before,roll.after].every(v=>ownerHpFrame(v?.defenses,c,a,u)&&
   v.life?.campaignId===c&&v.life.actorId===a&&v.life.ownerUserId===u)||
  ![r.before,r.after].every(v=>ownerHpFrame(v,c,attack.actorId,attack.ownerUserId))||
  r.after.hp.current-r.before.hp.current!==roll.hpMarks||
  claim?.id!==claimKey||claim.kind!=='native_incoming_armor_draw'||claim.campaignId!==c||
  claim.attackRef!==attack.id||claim.status!=='recorded'||claim.sides!==4||claim.face!==roll.face||
  claimRow.rowid<=parentRow.rowid||claimRow.rowid>=event.rowid||claim.receiptHash!==hash(r)||
  claim.attackerHash!==hash(roll.before)||claim.fingerprint!==hash([r.request,attack,r.ownerChoice,r.before]))
  throw hpMarkError();
 // SRD p. 50: reuse the same mandatory Stress arithmetic as settlement.
 // An internally rehashed receipt still cannot substitute a different outcome.
 let plan;
 try{plan=imposedStressOutcome({stress:roll.before.life.stress,hp:roll.before.defenses.hp},roll.hpMarks);}
 catch{throw hpMarkError();}
 if(plan.hpMarked!==roll.hpMarked||plan.stressMarked!==roll.stressMarked||
  hash(plan.stress)!==hash(roll.after.life.stress)||hash(plan.hp)!==hash(roll.after.defenses.hp))throw hpMarkError();
}

export function latestEquipmentExpiryEvents(db,c,a,u){
 const hp=db.prepare(`SELECT rowid,source,data FROM vk3_action_events
 WHERE campaign=? AND (
 (json_extract(data,'$.kind')='incoming_damage'
 AND json_extract(data,'$.attack.actorId')=?
 AND json_extract(data,'$.attack.ownerUserId')=?
 AND json_extract(data,'$.outcome.effectsCommitted')=1
 AND json_extract(data,'$.after.hp.current')>json_extract(data,'$.before.hp.current'))
 OR (json_extract(data,'$.kind')='incoming_damage'
 AND json_extract(data,'$.outcome.effectsCommitted')=1
 AND json_extract(data,'$.outcome.retaliationRoll.before.defenses.actorId')=?
 AND json_extract(data,'$.outcome.retaliationRoll.before.defenses.ownerUserId')=?
 AND json_extract(data,'$.outcome.retaliationRoll.hpMarked')>0)
 OR (json_extract(data,'$.kind') IN ('native_gm_roll_stress','native_action_success_stress','native_group_reaction_effect')
 AND json_extract(data,'$.actorId')=?
 AND json_extract(data,'$.ownerUserId')=?
 AND json_extract(data,'$.effectsCommitted')=1
 AND json_extract(data,'$.after.defenses.hp.current')>json_extract(data,'$.before.defenses.hp.current')))
 ORDER BY rowid DESC LIMIT 1`).get(c,a,u,a,u,a,u);
 const fear=db.prepare(`SELECT rowid,source,data FROM vk3_action_events
 WHERE campaign=? AND json_extract(data,'$.kind')='action_roll_metacurrency'
 AND json_extract(data,'$.actionAfter.actorId')=?
 AND json_extract(data,'$.actionAfter.ownerUserId')=?
 AND json_extract(data,'$.effectsCommitted')=1
 AND json_extract(data,'$.evidence.result.duality')='Fear'
 ORDER BY rowid DESC LIMIT 1`).get(c,a,u);
 if(hp){
  const r=JSON.parse(hp.data),incoming=r.kind==='incoming_damage';
  if(incoming&&r.attack?.actorId!==a)verifyPeerRetaliationMark(db,c,a,u,hp,r);
  else{
   const before=incoming?r.before:r.before?.defenses,after=incoming?r.after:r.after?.defenses;
   if(r.id!==hp.source||(incoming?r.outcome?.effectsCommitted:r.effectsCommitted)!==true||
    ![before,after].every(v=>ownerHpFrame(v,c,a,u))||after.hp.current<=before.hp.current)
    throw hpMarkError();
  }
 }
 if(fear){
  const r=JSON.parse(fear.data),e=r.evidence;
  if(r.id!==fear.source||r.id!=='action-roll:'+r.request?.requestRef||r.request?.campaignId!==c||
   r.actionAfter?.actorId!==a||r.actionAfter?.ownerUserId!==u||r.effectsCommitted!==true||
   e?.r?.actorId!==a||e.r.ownerUserId!==u||e.r.campaignId!==c||e.result?.duality!=='Fear'||
   e.result.requestRef!==r.request.requestRef)throw Error('Exact committed owner Fear-roll event required');
 }
 // SRD pp. 53,83: only an actually committed death move ends these
 // effects. Eligibility and the private choice alone are not outcomes.
 const death=db.prepare("SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND source LIKE 'incoming-death-outcome:%' AND json_extract(data,'$.actorBefore.actorId')=? AND json_extract(data,'$.actorBefore.ownerUserId')=? AND json_extract(data,'$.effectsCommitted')=1 ORDER BY rowid DESC LIMIT 1").get(c,a,u);
 if(death){
  const r=JSON.parse(death.data),attack=r.id?.slice('incoming-death-outcome:'.length),choiceRow=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,r.choiceRef),choice=choiceRow&&JSON.parse(choiceRow.data);
  if(!attack||r.id!==death.source||r.requestRef!=='incoming-death:'+attack||r.choiceRef!=='incoming-death-choice:'+attack||!choice||hash(choice)!==r.choiceHash||choice.evidence?.move!==r.move||choice.evidence?.actorId!==a||choice.evidence?.ownerUserId!==u||choice.evidence?.campaignId!==c||!['risk_it_all','avoid_death','blaze_of_glory'].includes(r.move)||r.effectsCommitted!==true||[r.before?.life,r.after?.life].some(v=>v?.campaignId!==c||v.actorId!==a||v.ownerUserId!==u)||r.after.life.deathState?.request!==r.requestRef)throw Error('Exact committed owner death move required');
 }
 return {hpMark:hp?.rowid??0,fearRoll:fear?.rowid??0,deathMove:death?.rowid??0};
}

// SRD 2.0 pp. 52-53,81-84: the same committed event boundaries govern
// candidate discovery and current-effect projection. Only the existing
// bounded event durations belong here; scene identity, one-dose claims,
// dismissal and feature-only refresh retain their distinct authorities.
// All sequences are supplied by the existing source/owner-verified readers.
export function equipmentEventExpiryWindow({rest,longRest,deathMove,hpMark,fearRoll,hpClear,successfulAttack,criticalAttack}){
 const boundaries=Object.freeze({
  rest,long_rest:longRest,rest_or_death_move:Math.max(rest,deathMove),
  hp_mark:hpMark,fear_roll:fearRoll,hp_clear:hpClear,
  successful_attack:successfulAttack,successful_attack_critical:criticalAttack
 });
 if(![rest,longRest,deathMove,hpMark,fearRoll,hpClear,successfulAttack,criticalAttack].every(n=>Number.isSafeInteger(n)&&n>=0))
  throw Error('Exact committed equipment expiry boundaries required');
 const entries=Object.entries(boundaries);
 // Closed SQL predicate for vk3_action_events, with all values bound.
 // The caller retains the existing campaign/actor/owner/kind filter.
 return Object.freeze({
  sql:entries.map(()=>"(json_extract(data,'$.fieldUse.until')=? AND rowid>?)").join(' OR '),
  params:Object.freeze(entries.flat()),
  isCurrent(until,sequence){
   if(!Number.isSafeInteger(sequence)||sequence<1)throw Error('Exact committed equipment use sequence required');
   return Object.hasOwn(boundaries,until)&&sequence>boundaries[until];
  }
 });
}
