// Rule reference: SRD 2.0 pp. 48, 50-51, 93-94: damaging Spellcast,
// Proficiency, critical damage, mitigation, adversary HP, Minions and range.
// Veiled City CARDS/DOMAINS/SIGNAL.md / Static Arc; existing owner:signal-taxonomy:v1
// pinned adversary classification. No weapon identity, added cost or per-scene limit.
import {createHash} from 'node:crypto';
import {parseDice} from './dice.js';
import {npcHpMarks,attackMinionOverflowCandidates,selectMinionOverflow} from './pc-attack.js';
import {RANGE_BANDS} from './encounter-state.js';
import {damageAfterMitigation,profileDamageMitigation} from './damage-mitigation.js';
import {nativeActorTaxonomy} from '../../frameworks/daggerheart/native-feature-catalog.js';
import {domainFeatureConditionPolicy} from './domain-feature-rules.js';
import {verifyOwnerRolledEffect} from './owner-rolled-effect.js';
import {pendingSuccessfulAttackRider,verifySuccessfulAttackRider,pendingCriticalConversion} from './equipment-attack-trigger.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const read=(db,c,k)=>{const r=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,k);return r?JSON.parse(r.data):null;};
const claimKey=q=>'domain-damage-claim:'+hash(q);
export const domainDamageKey=q=>'domain-damage:'+hash(q);
const resourceKey=a=>'npc-resources:'+hash(a);
// SRD pp. 48,50,84: damage is rolled after the action result. Preserve
// the pre-roll binding, but remove the exact Fear-expiring Proficiency
// contribution when deriving damage on the committed Fear result.
function damageProficiency(frame,result){
 const {proficiency,fearExpiryProficiency=0}=frame;
 if(!Number.isSafeInteger(fearExpiryProficiency)||fearExpiryProficiency<0||fearExpiryProficiency>proficiency)throw Error('Exact native event-limited Proficiency required');
 return proficiency-(result.duality==='Fear'?fearExpiryProficiency:0)+(result.success?frame.attackRider?.amount??0:0);
}
function damageFromFaces(frame,critical,faces){
 const {rule,proficiency,bonus}=frame,n=rule.proficiency?proficiency:1;
 if(!Number.isSafeInteger(n)||n<0||n>50||faces.length!==n+Number(!!bonus)||faces.some((v,i)=>!Number.isSafeInteger(v)||v<1||v>(i<n?rule.sides:bonus.sides)))throw Error('Exact native domain damage dice required');
 const dice=faces.slice(0,n),extra=bonus?faces[n]:null,criticalBonus=critical?n*rule.sides+(bonus?.sides??0):0;
 return {...(frame.attackRider?{successfulAttackProficiency:frame.attackRider.amount}:{}),expression:n+'d'+rule.sides+(rule.modifier>=0?'+':'')+rule.modifier,dice,modifier:rule.modifier,...(bonus?{bonus:{sides:bonus.sides,die:extra}}:{}),criticalBonus,total:faces.reduce((a,b)=>a+b,rule.modifier)+criticalBonus};
}
function outcome(frame,critical,faces,total){
 const damage=damageFromFaces(frame,critical,faces),appliedDamage=damageAfterMitigation(Math.max(0,damage.total),frame.mitigation);
 const marks=Math.min(frame.hp.current,npcHpMarks(frame.thresholds,appliedDamage,frame.hp.current));
 const extras=frame.overflow?selectMinionOverflow(frame.overflow.candidates,{step:frame.overflow.steps[0],damage:appliedDamage,critical,total}).map(v=>({npcId:v.npcId,label:v.label,difficulty:v.defense.difficulty,hpBefore:v.npc.hp,hpAfter:{...v.npc.hp,current:0},marks:1,defeated:true})):[];
 return {damage,appliedDamage,marks,hpBefore:frame.hp,hpAfter:{...frame.hp,current:frame.hp.current-marks},defeated:frame.hp.current===marks,...(extras.length?{minionOverflow:extras}:{})};
}
export function verifyDomainDamageReceipt(db,row){
 const c=row.campaignId,q=row.requestRef,b=read(db,c,'feature-use-binding:'+hash(q)),claim=read(db,c,claimKey(q)),settlement=read(db,c,'action-roll:'+q);
 if(!b?.damageFrame||!claim||!settlement||row.kind!=='native_domain_damage'||row.id!==domainDamageKey(q)||row.effectsCommitted!==true||row.requestHash!==hash(row.request)||row.frameHash!==hash(b.damageFrame)||row.feature!==b.feature||row.sourceHash!==b.input.locator.source_hash||row.actorId!==b.actorId||row.npcId!==b.targetActorId||row.sceneId!==b.sceneId||row.ownerUserId!==b.ownerUserId||claim.status!=='recorded'||claim.effectRef!==row.id||claim.receiptHash!==hash(row)||claim.frameHash!==row.frameHash||hash(claim.proof)!==hash(row.rollProof)||!verifyOwnerRolledEffect(db,row))return false;
 const policy=domainFeatureConditionPolicy(row.feature,row.sourceHash),frame=b.damageFrame;
 if(hash(frame.rule)!==hash(policy.success.damage)||hash(row.forcedMovement)!==hash(frame.forcedMovement)||hash(frame.forcedMovement.rule)!==hash(policy.success.forcedMovement)||hash(frame.request)!==hash(row.request))return false;
 if(hash(row.attackRider??null)!==hash(frame.attackRider??null))return false;
 verifySuccessfulAttackRider(db,c,row);
 const expected=outcome({...frame,proficiency:damageProficiency(frame,settlement.evidence.result)},settlement.evidence.result.duality==='Critical',row.faces,settlement.evidence.result.total);
 if(Boolean(row.minionOverflow)!==Boolean(expected.minionOverflow))return false;
 return Object.entries(expected).every(([k,v])=>hash(row[k])===hash(v));
}
export function createDomainDamage({db,tx,encounter,targeting}){
 const put=(c,k,v)=>db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,k,JSON.stringify(v));
 function capture({source,actor,npc,definition,forced,requestRef,projectedRanges=[]},o){
  const rule=definition.rule.success.damage,forceRule=definition.rule.success.forcedMovement,profile=o.catalog.findAdversary(npc.profileRef),proficiency=actor.data.proficiency,fearExpiryProficiency=actor.data.nativeEquipmentFearProficiencyBonus??0;
  if(!rule||!forceRule||!forced||!Number.isSafeInteger(proficiency)||proficiency<0||proficiency>50||!Number.isSafeInteger(fearExpiryProficiency)||fearExpiryProficiency<0||fearExpiryProficiency>proficiency||!profile||hash(profile.template)!==npc.profileHash||npc.hp.current<=0)throw Error('Current source-owned domain damage required');
  const taxonomy=rule.bonus?nativeActorTaxonomy('adversary',profile.template):null;
  const bonus=rule.bonus&&taxonomy?.[rule.bonus.taxonomy]===true?{sides:rule.bonus.sides,taxonomyHash:hash(taxonomy)}:null;
  // SRD p. 51: approach changes only the exact pairs in the voluntary
  // movement receipt; source-declared forced bands remain unchanged.
  const qualifiedForced={...forced,updates:forced.updates.map(u=>{
   const [first,second]=[npc.actorId,u.actorId].sort(),projected=projectedRanges.find(v=>v.first===first&&v.second===second);
   if(!projected)return u;
   if(hash(encounter.inspectEncounterRange(source.campaign,source.scene,npc.actorId,u.actorId,o))!==u.expectedRangeHash)throw Error('Exact pre-approach forced range required');
   return {...u,expectedRangeHash:hash(projected)};
  })};
  const request={campaignId:source.campaign,sceneId:source.scene,actorId:actor.actorId,npcId:npc.actorId,sourceRef:source.id,sourceRevision:source.revision,resolution:'requires_roll',forcedMovement:qualifiedForced};
  const forcedMovement=encounter.previewEffectMovement(request,forceRule,o,requestRef,projectedRanges,domainDamageKey(requestRef));
  const range=encounter.inspectEncounterRange(source.campaign,source.scene,actor.actorId,npc.actorId,o);
  const overflow=attackMinionOverflowCandidates(request,o,{npcId:npc.actorId,npc,profile,range},{encounter,describeAttackTargets:targeting.describeTargets,inspectAttackTarget:targeting.inspectTarget,projectedRanges,reachable:(_t,band)=>RANGE_BANDS.indexOf(band)<=RANGE_BANDS.indexOf(definition.rule.target.maximumRange)});
  const attackRider=pendingSuccessfulAttackRider(db,source.campaign,actor.actorId,actor.ownerUserId,requestRef);
  const criticalConversion=pendingCriticalConversion(db,source.campaign,actor.actorId,actor.ownerUserId,requestRef);
  return {request,rule,profileHash:npc.profileHash,proficiency,...(criticalConversion?{criticalConversion}:{}),...(attackRider?{attackRider}:{}),...(fearExpiryProficiency?{fearExpiryProficiency}:{}),bonus,...(overflow?{overflow}:{}),mitigation:profileDamageMitigation(profile.template.damageDefenses,[rule.type]),thresholds:profile.template.thresholds,hp:npc.hp,stress:npc.stress,resourceRevision:npc.resourceRevision,forcedMovement};
 }
 function claim(c,q,b,proof,check){
  return tx(check,()=>{
   if(read(db,c,claimKey(q)))throw Error('Domain damage entropy already claimed; reconciliation required, no redraw');
   const attackRider=pendingSuccessfulAttackRider(db,c,b.actorId,b.ownerUserId,q);
   if(hash(attackRider??null)!==hash(b.damageFrame.attackRider??null))throw Error('Exact bound successful attack bonus required');
   const row={...(attackRider?{attackRider}:{}),id:claimKey(q),kind:'native_domain_damage_claim',campaignId:c,requestRef:q,status:'claimed',frameHash:hash(b.damageFrame),proof};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));return row;
  });
 }
 function commit(c,q,b,proof,result,o){
  const frame=b.damageFrame,k=read(db,c,claimKey(q)),pool=read(db,c,resourceKey(b.targetActorId));
  if(!frame||k?.status!=='claimed'||k.frameHash!==hash(frame)||hash(k.proof)!==hash(proof)||result.success!==true||typeof o.rng!=='function'||pool?.revision!==frame.resourceRevision||hash(pool.hp)!==hash(frame.hp)||hash(pool.stress)!==hash(frame.stress))throw Error('Exact claimed current native domain damage required');
  const attackRider=pendingSuccessfulAttackRider(db,c,b.actorId,b.ownerUserId,q);
  if(hash(attackRider??null)!==hash(k.attackRider??null)||hash(attackRider??null)!==hash(frame.attackRider??null))throw Error('Exact claimed domain attack bonus required');
  const draw=sides=>{o.check();const face=o.rng(sides);o.check();return face;};
  const effective={...frame,proficiency:damageProficiency(frame,result)};
  // SRD pp. 50,81: zero Proficiency rolls no base dice, preserving the flat modifier.
  const count=frame.rule.proficiency?effective.proficiency:1;
  const rolled=count===0?[]:parseDice(count+'d'+frame.rule.sides,draw).dice;
  const faces=[...rolled,...(frame.bonus?parseDice('1d'+frame.bonus.sides,draw).dice:[])],effect=outcome(effective,result.duality==='Critical',faces,result.total);
  const row={id:domainDamageKey(q),kind:'native_domain_damage',campaignId:c,sceneId:b.sceneId,actorId:b.actorId,ownerUserId:b.ownerUserId,npcId:b.targetActorId,feature:b.feature,sourceHash:b.input.locator.source_hash,requestRef:q,request:frame.request,requestHash:hash(frame.request),frameHash:hash(frame),rollProof:proof,faces,...(attackRider?{attackRider}:{}),...effect,forcedMovement:frame.forcedMovement,effectsCommitted:true,publicationAuthority:false};
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
  put(c,k.id,{...k,status:'recorded',effectRef:row.id,receiptHash:hash(row)});
  if(effect.marks)put(c,resourceKey(b.targetActorId),{...pool,hp:effect.hpAfter,revision:pool.revision+1});
  for(const extra of effect.minionOverflow??[]){
   const expected=frame.overflow.candidates.find(v=>v.npcId===extra.npcId),resource=read(db,c,resourceKey(extra.npcId));
   if(resource?.revision!==expected.npc.resourceRevision||hash(resource.hp)!==hash(extra.hpBefore))throw Error('Exact current Minion overflow resource required');
   put(c,resourceKey(extra.npcId),{...resource,hp:extra.hpAfter,revision:resource.revision+1});
  }
  encounter.recordEffectMovement(row,o);
  if(!verifyDomainDamageReceipt(db,row))throw Error('Exact domain damage result required');
  return row;
 }
 function readDamage(c,q){const row=read(db,c,domainDamageKey(q));if(row&&!verifyDomainDamageReceipt(db,row))throw Error('Native domain damage ancestry requires reconciliation');return row;}
 return Object.freeze({capture,claim,commit,readDamage});
}
