import {createHash} from 'node:crypto';
import {diceSpec,parseDice} from './dice.js';
import {RANGE_BANDS} from './encounter-state.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const decode=r=>r?JSON.parse(r.data):null;
const TRAITS=['Agility','Strength','Finesse','Instinct','Presence','Knowledge'];
const WEAPON=/^(.+?)\s*[—–]\s*(Agility|Strength|Finesse|Instinct|Presence|Knowledge),\s*(Melee|Very Close|Close|Far|Very Far),\s*(d\d+(?:[+-]\d+)?|\d+d\d+(?:[+-]\d+)?)\s+(physical|magic)\b/u;

/** Weapons listed on the sheet inventory as "Name — Trait, Range, dN+M type, ...". */
export function sheetWeapons(sheet){
 return (Array.isArray(sheet?.inventory)?sheet.inventory:[]).flatMap(item=>{
  const m=typeof item==='string'?WEAPON.exec(item):null;if(!m)return [];
  const die=m[4].startsWith('d')?m[4]:m[4].replace(/^\d+/,'');
  return [{name:m[1].trim(),trait:m[2],range:m[3],damage:die,damageType:m[5]}];
 });
}
/** SRD: weapon damage dice equal Proficiency; a critical adds the dice maximum. */
export function pcWeaponDamage(weapon,proficiency,critical,rng){
 if(!Number.isSafeInteger(proficiency)||proficiency<1||proficiency>6)throw Error('Native Proficiency required');
 const m=/^d(\d+)([+-]\d+)?$/.exec(weapon.damage);if(!m)throw Error('Native weapon damage die required');
 const expression=proficiency+'d'+m[1]+(m[2]??''),spec=diceSpec(expression),roll=parseDice(expression,rng);
 const bonus=critical?spec.count*spec.sides:0;
 return {expression,dice:roll.dice,modifier:roll.modifier,criticalBonus:bonus,total:roll.total+bonus};
}
/** SRD: Major/Severe thresholds mark 1-3 HP; a Minion (no thresholds) is defeated by any damage. */
export function npcHpMarks(thresholds,damage,hpRemaining){
 if(damage<=0)return 0;
 const t=/^(\d+)\s*\/\s*(\d+)$/.exec(String(thresholds??'').trim());
 if(!t)return hpRemaining;
 return damage>=Number(t[2])?3:damage>=Number(t[1])?2:1;
}

/** P0-02-M.01: a PC attack on an independent encounter NPC. Target, range,
 * weapon, trait and Difficulty come from native records; damage dice are
 * claimed before they are drawn and are never redrawn. */
export function createPcAttack({db,tx,encounter}){
 const effectKey=q=>'pc-attack:'+hash(q),claimKey=q=>'pc-attack-damage-claim:'+hash(q),resourceKey=a=>'npc-resources:'+hash(a);
 const read=(c,k)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,k));
 function qualify(r,o){
  if(!exact(r,'actorId,campaignId,expectedRangeHash,gmSourceRef,gmSourceRevision,npcId,resolution,sceneId,sourceRef,sourceRevision,weapon')||r.resolution!=='requires_roll'||!['actorId','campaignId','npcId','sceneId','sourceRef','sourceRevision'].every(k=>id(r[k]))||!exact(r.weapon,'damage,damageType,name,range,trait')||!TRAITS.includes(r.weapon.trait)||!RANGE_BANDS.includes(r.weapon.range))throw Error('Closed native PC attack terms required');
  const c=r.campaignId,s=r.sceneId,sheet=o.readActorSnapshot(c,r.actorId);
  if(!sheetWeapons(sheet?.data).some(w=>hash(w)===hash(r.weapon)))throw Error('Exact sheet weapon required');
  const npc=encounter.inspectEncounterNpc(c,s,r.npcId,o),range=encounter.inspectEncounterRange(c,s,r.actorId,r.npcId,o),profile=o.catalog.findAdversary(npc.profileRef);
  if(npc.hp.current<=0)throw Error('Living NPC target required');
  if(hash(range)!==r.expectedRangeHash||RANGE_BANDS.indexOf(range.band)>RANGE_BANDS.indexOf(r.weapon.range))throw Error('Target within current weapon range required');
  if(!profile||profile.template.difficulty!==npc.difficulty)throw Error('Exact adversary Difficulty required');
  return {npc,range,profile,proficiency:sheet.data.proficiency};
 }
 function preview(r,o){const q=qualify(r,o);return {status:'preview',effectsCommitted:false,npcId:r.npcId,difficulty:q.npc.difficulty,trait:r.weapon.trait,rangeHash:hash(q.range)};}
 // A separate committed claim precedes the damage draw. An existing claim
 // without a saved attack means an earlier attempt may have drawn: never redraw.
 function claim(c,q,{check}){return tx(check,()=>{if(read(c,claimKey(q)))throw Error('Damage claim requires reconciliation; no redraw');const row={id:claimKey(q),kind:'native_pc_attack_damage_claim',campaignId:c,requestRef:q,status:'claimed'};db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));return row;});}
 // Runs inside the owner settlement transaction.
 function commit(r,o,{requestRef:q,proof,critical}){
  const c=r.campaignId,prior=read(c,effectKey(q));if(prior)return prior;
  const k=read(c,claimKey(q));if(k?.status!=='claimed')throw Error('Damage claim requires reconciliation; no redraw');
  if(typeof o.rng!=='function')throw Error('Native RNG authority required');
  const {npc,profile,proficiency}=qualify(r,o),damage=pcWeaponDamage(r.weapon,proficiency,critical,o.rng);
  const pool=read(c,resourceKey(r.npcId));
  if(!pool||pool.revision!==npc.resourceRevision||hash(pool.hp)!==hash(npc.hp))throw Error('Current NPC resources required');
  const marks=Math.min(pool.hp.current,npcHpMarks(profile.template.thresholds,damage.total,pool.hp.current)),hp={...pool.hp,current:pool.hp.current-marks};
  db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,resourceKey(r.npcId),JSON.stringify({...pool,hp,revision:pool.revision+1}));
  const row={id:effectKey(q),kind:'native_pc_attack',campaignId:c,sceneId:r.sceneId,actorId:r.actorId,npcId:r.npcId,requestRef:q,request:r,requestHash:hash(r),rollProof:proof,weapon:r.weapon,damage,damageType:r.weapon.damageType,thresholds:profile.template.thresholds,hpBefore:pool.hp,hpAfter:hp,marks,defeated:hp.current===0,effectsCommitted:true,publicationAuthority:false};
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
  db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...k,status:'recorded',effectRef:row.id}),c,claimKey(q));
  return row;
 }
 return Object.freeze({previewPcAttack:preview,claimPcAttackDamage:claim,readPcAttackDamageClaim:(c,q)=>read(c,claimKey(q)),commitPcAttack:commit,readPcAttack:(c,q)=>read(c,effectKey(q))});
}
