// SRD 2.0 pp. 49-50,83-84: event-expiring equipment effects use committed
// native outcomes, not an attempted roll, attack, Armor mark or current HP.
// The action receipt sequence is shared with equipment activation. No new
// gameplay authority, dice, mutation, or separate expiry counter.
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function latestEquipmentExpiryEvents(db,c,a,u){
 const hp=db.prepare(`SELECT rowid,source,data FROM vk3_action_events
 WHERE campaign=? AND (
 (json_extract(data,'$.kind')='incoming_damage'
 AND json_extract(data,'$.attack.actorId')=?
 AND json_extract(data,'$.attack.ownerUserId')=?
 AND json_extract(data,'$.outcome.effectsCommitted')=1
 AND json_extract(data,'$.after.hp.current')>json_extract(data,'$.before.hp.current'))
 OR (json_extract(data,'$.kind') IN ('native_gm_roll_stress','native_action_success_stress','native_group_reaction_effect')
 AND json_extract(data,'$.actorId')=?
 AND json_extract(data,'$.ownerUserId')=?
 AND json_extract(data,'$.effectsCommitted')=1
 AND json_extract(data,'$.after.defenses.hp.current')>json_extract(data,'$.before.defenses.hp.current')))
 ORDER BY rowid DESC LIMIT 1`).get(c,a,u,a,u);
 const fear=db.prepare(`SELECT rowid,source,data FROM vk3_action_events
 WHERE campaign=? AND json_extract(data,'$.kind')='action_roll_metacurrency'
 AND json_extract(data,'$.actionAfter.actorId')=?
 AND json_extract(data,'$.actionAfter.ownerUserId')=?
 AND json_extract(data,'$.effectsCommitted')=1
 AND json_extract(data,'$.evidence.result.duality')='Fear'
 ORDER BY rowid DESC LIMIT 1`).get(c,a,u);
 if(hp){
  const r=JSON.parse(hp.data),incoming=r.kind==='incoming_damage';
  const before=incoming?r.before:r.before?.defenses,after=incoming?r.after:r.after?.defenses;
  if(r.id!==hp.source||(incoming?r.outcome?.effectsCommitted:r.effectsCommitted)!==true||
   [before,after].some(v=>v?.campaignId!==c||v.actorId!==a||v.ownerUserId!==u||
    !Number.isSafeInteger(v.hp?.current)||!Number.isSafeInteger(v.hp?.max)||v.hp.current<0||v.hp.current>v.hp.max)||
   after.hp.current<=before.hp.current)throw Error('Exact committed owner HP-mark event required');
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
