// SRD 2.0 pp. 48-49, 51-52, 90, 94: a printed effect triggered
// by a successful adversary attack uses that actual hit and its printed
// additional cost, not an invented PC Action Roll or a second spotlight.
// Veiled City ADVERSARY_COMPENDIUM.md, River Hound / Drag Down.
import {createHash} from 'node:crypto';
import {inspectNativeFeatureOccurrence} from '../../frameworks/daggerheart/native-feature-catalog.js';
import {gmD20Roll,gmAttackDamage} from './dice.js';
import {readDeliveredNarrative} from '../publication-memory.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,k)=>v&&Object.keys(v).sort().join(',')===k;
const decode=v=>v?JSON.parse(v.data):null;
const fail=()=>{throw Error('Exact completed incoming hit required for source-triggered reaction');};
export const postHitReactionKey=r=>'post-hit-reaction:'+hash([r.attackRef,r.feature]);
export const postAttackMovementText=follow=>follow?.continuationContent?' '+follow.continuationContent:follow?.effectsCommitted?' The NPC moves to '+follow.band+' range.':follow?.reason?' Planned movement requires fresh GM adjudication.':'';
export const DRAG_DOWN='adversary:river-hound:drag-down';
const rules=Object.freeze({
 [DRAG_DOWN]:Object.freeze({sourceHash:'ab4fd58eea112dcd07cd4a890d85c0b70a0a80edb42e791b3fa60815635bdba2',type:'Action',trait:'Strength',difficulty:12,condition:'Vulnerable',expiry:'until_cleared',recovery:'regain footing',movement:Object.freeze({trigger:'failed_reaction',travelDistance:'Very Close',terrain:'nearest significant water',mandatory:true,moverKind:'pc'}),costs:Object.freeze([Object.freeze({resource:'fear',amount:1})])})
});
export function postHitReactionRule(feature,profileHash){
 const policy=rules[feature],source=inspectNativeFeatureOccurrence(feature);
 if(!policy||source.status!=='verified_source'||source.feature.source_hash!==policy.sourceHash||source.feature.template_hash!==profileHash||source.feature.type!==policy.type||hash(source.feature.costs)!==hash(policy.costs))return null;
 return {...policy,feature,profileHash};
}
export function postHitReactionRules(profileRef,profileHash){return Object.keys(rules).filter(k=>k.startsWith(profileRef+':')).map(k=>postHitReactionRule(k,profileHash)).filter(Boolean);}
// The existing incoming attack and damage receipts are the causal parent.
// Recompute the saved dice arithmetic, never draw, and never infer a hit from prose.
export function readCompletedHit(db,c,q){
 const row=decode(db.prepare('SELECT data FROM vk3_fear_reservations WHERE campaign=? AND request=?').get(c,q)),i=row?.incoming,t=i?.terms,r=i?.result,z=row?.completion;
 if(row?.status!=='completed'||i?.status!=='resolved'||row.bindingHash!==hash(row.terms)||!t||!r||!z||t.campaignId!==c||t.requestRef!==q||row.terms.campaignId!==c||row.terms.requestRef!==q||row.terms.actorId!==t.actorId||row.terms.npcId!==t.npcId||row.terms.ownerUserId!==t.ownerUserId||row.terms.controlRevision!==t.controlRevision||row.terms.sceneId!==t.sceneId||hash(t)!==i.termsHash||r.id!==t.id+':roll'||r.campaignId!==c||r.requestRef!==q||r.attackRef!==t.id||r.decisionRef!==t.decisionRef||r.termsHash!==i.termsHash||r.reviewRef!==i.review?.id||r.choiceRef!==i.choices?.at(-1)?.id||r.roll?.success!==true||r.fearCommitted!==true||r.fear?.amount!==row.terms.baseCost||r.fear.before-r.fear.after!==row.terms.baseCost||i.drawAttempt?.status!=='recorded'||i.drawAttempt.termsHash!==i.termsHash||z.campaignId!==c||z.requestRef!==q||z.decisionRef!==t.decisionRef||z.resultRef!==r.id||z.originalActionBlocked!==false||z.deathOutcomeRef!==null)fail();
 const d=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'incoming-damage:'+t.id)),a=d?.attack;
 if(!d||d.kind!=='incoming_damage'||d.id!==z.damageRef||hash(d)!==z.damageHash||d.outcome?.effectsCommitted!==true||d.outcome.deathChoiceRequired!==false||a?.id!==t.id||a.campaignId!==c||a.sceneId!==t.sceneId||a.actorId!==t.actorId||a.ownerUserId!==t.ownerUserId||a.controlRevision!==t.controlRevision||a.resultRef!==r.id||a.resultHash!==hash(r)||a.termsHash!==i.termsHash||d.ownerChoice?.actorId!==t.actorId||d.ownerChoice.ownerUserId!==t.ownerUserId)fail();
 let n=0;const faces=i.drawAttempt.faces,draw=sides=>{const f=faces?.[n++];if(f?.sides!==sides)fail();return f.value;};
 const roll=gmD20Roll({kind:'attack',modifier:t.attackBonus,difficulty:t.evasion,advantage:t.advantage,disadvantage:t.disadvantage},draw),damage=gmAttackDamage(roll,t.damageExpression,draw,t.damageDiceDefense);
 if(n!==faces.length||hash(roll)!==hash(r.roll)||hash(damage)!==hash(r.damage)||damage.total!==a.damage)fail();
 // An enemy answering a player roll is bound to that player's declaration; the fiction it followed is the roll's narration.
 const anchor=decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'npc-spotlight-anchor:'+hash(q)));
 return {reservation:row,damage:d,...(anchor?.narrationRef?{narrative:{sourceRef:anchor.narrationRef,sourceRevision:anchor.narrationRevision}}:{})};
}
export const hitNarrative=hit=>hit.narrative??hit.reservation.incoming.terms;
// Exact scene evidence supplies the terrain fact. The GM, not an arbitrary
// keyword search, adjudicates which established water is significant/nearest
// and the resulting theater-of-the-mind geometry (SRD p. 51).
export function inspectPostHitTerrain(hit,e,o){
 const t=hit.reservation.incoming.terms;
 if(!exact(e,'end,sourceRef,sourceRevision,start')||!id(e.sourceRef)||!id(e.sourceRevision)||!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||e.start<0||e.end<=e.start||e.end-e.start>1000||e.sourceRef!==hitNarrative(hit).sourceRef||e.sourceRevision!==hitNarrative(hit).sourceRevision)throw Error('Exact current delivered terrain evidence required');
 const authority=o.narrativeSourceAuthority??o.sourceAuthority,source=authority.inspectReference(e.sourceRef,e.sourceRevision),proof=readDeliveredNarrative(o.narrativeStore,t.campaignId,e.sourceRef),excerpt=proof.text.slice(e.start,e.end);
 if(!authority.revalidate(source)||source.campaign!==t.campaignId||source.scene!==t.sceneId||source.principal!==t.ownerUserId||hash(source.actors)!==hash([t.actorId])||!source.recipients.includes(t.ownerUserId)||proof.revision!==e.sourceRevision||hash([...proof.audience.recipients].sort())!==hash([...source.recipients].sort())||!o.narrativeStore.isLatestTurn(t.campaignId,e.sourceRef,t.sceneId)||e.end>proof.text.length||!excerpt.trim()||proof.text.indexOf(excerpt)!==e.start||proof.text.lastIndexOf(excerpt)!==e.start)throw Error('Exact current delivered terrain evidence required');
 return {sourceRef:e.sourceRef,sourceRevision:e.sourceRevision,receiptHash:proof.receiptHash,excerptHash:hash(excerpt),excerpt};
}
