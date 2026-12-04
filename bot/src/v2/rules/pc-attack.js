import {createHash} from 'node:crypto';
import {diceSpec,parseDice} from './dice.js';
import {nativeResourcePlan} from './native-resource-plan.js';
import {RANGE_BANDS} from './encounter-state.js';
import {readTargetDefenseDifficulty} from './intrinsic-defense-difficulty.js';
import {damageAfterMitigation,profileDamageMitigation} from './damage-mitigation.js';
import {sourcedThrowProfile} from './srd-throw-profiles.js';
import {secondaryWeaponBonus} from './srd-secondary-weapon-profiles.js';
import {hasQuick} from './srd-quick-weapon-profiles.js';
import {alternateWeaponProfile} from './srd-alternate-weapon-profiles.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const decode=r=>r?JSON.parse(r.data):null;
const TRAITS=['Agility','Strength','Finesse','Instinct','Presence','Knowledge'];
const WEAPON=/^(.+?)\s*[—–]\s*(Agility|Strength|Finesse|Instinct|Presence|Knowledge),\s*(Melee|Very Close|Close|Far|Very Far),\s*(d\d+(?:[+-]\d+)?|\d+d\d+(?:[+-]\d+)?)\s+(physical|magic)\b(.*)$/u;
// SRD weapon features applied without a player choice. Features that cost
// Stress or Hope, or depend on primary/secondary slots, are not applied here.
const AUTOMATIC=['Reliable','Powerful','Massive','Brutal','Serrated','Piercing','Deadly','Scary','Sharpwing'];
// SRD weapon features the owner chooses to pay for before the attack roll.
const CHOSEN=['Devastating'];
const KNOWN=[...AUTOMATIC,...CHOSEN,'Bouncing','Extending'];
// SRD 2.0 p. 64. Only a matching printed profile can extend its reach.
export const hasExtending=weapon=>weapon?.features?.includes('Extending')===true&&
 hash([weapon.name,weapon.trait,weapon.range,weapon.damage,weapon.damageType])===hash(['Infinite Staff','Presence','Melee','d10+9','physical']);
// SRD 2.0. Bouncing either pays for additional targets or for every target.
const extraTargetProfiles=new Map([
 ['Arc Wand',{stats:['Presence','Close','d8+6','magic'],includesPrimary:false}],
 ['Storm God’s Greataxe',{stats:['Strength','Very Close','d10+9','magic'],includesPrimary:false}],
 ['Ricochet Axes',{stats:['Agility','Far','d6+11','physical'],includesPrimary:true}]
]);
const devastatingProfiles=new Map([
 ['Hammer of Wrath',['Strength','Melee','d10+7']],
 ['Bec de Corbin',['Agility','Very Close','d10+9']]
]);
export function hasDevastating(weapon){
 const printed=devastatingProfiles.get(weapon?.name);
 return !!printed&&weapon.damageType==='physical'&&weapon.features?.includes('Devastating')===true&&
  hash([weapon.trait,weapon.range,weapon.damage])===hash(printed);
}
export function pairedWeaponRule(weapon){
 if(!weapon)return null;
 const printed=sourcedThrowProfile(weapon);
 if(printed?.secondTargetRange)return {feature:printed.feature,secondTargetRange:printed.secondTargetRange};
 return hasQuick(weapon)?{feature:'Quick'}:null;
}
export function extraTargetWeaponRule(weapon){
 const printed=extraTargetProfiles.get(weapon?.name?.replace(/'/g,'’'));
 if(!printed||!weapon.features?.includes('Bouncing')||
   hash([weapon.trait,weapon.range,weapon.damage,weapon.damageType])!==hash(printed.stats))return null;
 return {feature:'Bouncing',includesPrimary:printed.includesPrimary};
}
export const attackStressFeature=request=>request?.devastating?'Devastating':
 request?.additionalTargets?'Bouncing':request?.additionalTarget?pairedWeaponRule(request.weapon)?.feature??null:null;
export const attackStressCost=request=>request.additionalTargets
 ?request.additionalTargets.length+Number(extraTargetWeaponRule(request.weapon)?.includesPrimary===true):1;
// SRD: unarmed attacks use Strength or Finesse (the GM's choice) and deal Proficiency d4.
const UNARMED=['Strength','Finesse'].map(trait=>({name:'Unarmed ('+trait+')',trait,range:'Melee',damage:'d4',damageType:'physical',features:[]}));

/** Reads current equipped records and the older sheet format. Structured
 * records supersede matching text so an old description cannot equip a weapon. */
export function sheetWeapons(sheet){
 const inventory=Array.isArray(sheet?.inventory)?sheet.inventory:[];
 const recorded=new Set(inventory.filter(item=>item&&typeof item==='object'&&Object.hasOwn(item,'equipped')).map(item=>item.name));
 const weapons=inventory.flatMap(item=>{
  if(typeof item==='string'){
   const m=WEAPON.exec(item),name=m?.[1].trim();if(!m||recorded.has(name))return [];
   const damage=m[4].replace(/^\d+(?=d)/,''),features=KNOWN.filter(f=>m[6].split(/[;,]/).some(part=>part.trim().split(/[\s:]/)[0]===f));
   return [{name,trait:m[2],range:m[3],damage,damageType:m[5],features}];
  }
  if(item?.equipped!==true||item.active===false||!id(item.name)||item.name!==item.name.trim()||!TRAITS.includes(item.trait)||!RANGE_BANDS.includes(item.range)||!['physical','magic'].includes(item.damage_type)||!Number.isSafeInteger(item.damage_die)||item.damage_die<2||item.damage_die>1000||!Number.isSafeInteger(item.damage_modifier)||Math.abs(item.damage_modifier)>100)return [];
  const modifier=item.damage_modifier;
  const damage='d'+item.damage_die+(modifier>0?'+'+modifier:modifier<0?String(modifier):'');
  const features=KNOWN.filter(feature=>Array.isArray(item.features)&&item.features.includes(feature));
  return [{name:item.name,trait:item.trait,range:item.range,damage,damageType:item.damage_type,features,itemHash:hash(item)}];
 });
 const counts=new Map();
 for(const weapon of [...weapons,...UNARMED])counts.set(weapon.name,(counts.get(weapon.name)??0)+1);
 return [...weapons.filter(w=>counts.get(w.name)===1),...UNARMED];
}
/** Closed ordinary and source-qualified special throw terms. */
export function compileWeaponThrow(sheet,weapon){
 if(!weapon?.itemHash||!Array.isArray(sheet?.inventory))return null;
 const item=sheet.inventory.find(item=>item?.equipped===true&&hash(item)===weapon.itemHash);
 if(!id(item?.id)||sheet.inventory.filter(entry=>entry?.id===item.id).length!==1||item.disposition||
    item.features!==undefined&&!Array.isArray(item.features)||item.feature&&typeof item.feature!=='string')return null;
 const profile=sourcedThrowProfile(weapon);
 if(profile===false)return null;
 const declared=[...(item.features??[]),...(item.feature?[item.feature.split(':',1)[0].trim()]:[])];
 if(profile){
  if(declared.some(feature=>feature!==profile.feature))return null;
  return {item,trait:profile.throwTrait,range:profile.throwRange,retention:profile.retention,feature:profile.feature};
 }
 const quick=hasQuick(weapon);
 if(item.feature&&(!quick||item.feature.split(':',1)[0].trim()!=='Quick')||
    declared.some(feature=>!AUTOMATIC.includes(feature)&&(feature!=='Quick'||!quick)))return null;
 return {item,trait:'Finesse',range:'Very Close',retention:'dropped'};
}
/** SRD: weapon damage dice equal Proficiency; a critical adds the dice maximum.
 * Powerful/Massive roll one extra die and drop the lowest; Brutal adds a die
 * per maximum die; Serrated counts a 1 as 8; Sharpwing adds Agility.
 * Devastating (paid before the roll) uses a d20 as the damage die. */
export function pcWeaponDamage(weapon,proficiency,critical,rng,{agility=0,devastating=false}={}){
 if(!Number.isSafeInteger(proficiency)||proficiency<1||proficiency>6)throw Error('Native Proficiency required');
 const printed=/^d(\d+)([+-]\d+)?$/.exec(weapon.damage);if(!printed)throw Error('Native weapon damage die required');
 const m=devastating?[printed[0],'20',printed[2]]:printed;
 const has=f=>(weapon.features??[]).includes(f),extra=has('Powerful')||has('Massive')?1:0;
 const expression=(proficiency+extra)+'d'+m[1]+(m[2]??''),spec=diceSpec(expression),roll=parseDice(expression,rng);
 let dice=[...roll.dice];if(extra)dice.splice(dice.indexOf(Math.min(...dice)),1);
 const brutalDice=has('Brutal')?dice.filter(v=>v===spec.sides).map(()=>parseDice('1d'+spec.sides,rng).dice[0]):[];
 dice=[...dice,...brutalDice];
 const counted=has('Serrated')?dice.map(v=>v===1?8:v):dice,sharpwing=has('Sharpwing')?agility:0;
 const bonus=critical?proficiency*spec.sides:0;
 const audit=extra||has('Brutal')||has('Serrated')?{rolled:[...roll.dice,...brutalDice]}:{};
 return {expression,...audit,dice:counted,modifier:roll.modifier,...(sharpwing?{featureBonus:sharpwing}:{}),criticalBonus:bonus,total:counted.reduce((a,b)=>a+b,0)+roll.modifier+sharpwing+bonus};
}
function damageThresholds(value) {
 const text=typeof value==='string'?value.trim():'';
 if(text==='—')return null;
 const match=/^(\d+)\s*\/\s*(\d+)$/.exec(text);
 const [major,severe]=match?match.slice(1).map(Number):[];
 if(![major,severe].every(Number.isSafeInteger)||major<1||severe<major)throw Error('Verified native adversary damage thresholds required');
 return {major,severe};
}

/** SRD: Major/Severe thresholds mark 1-3 HP. The explicit Minion threshold
 * marker is separate from absent or malformed thresholds. */
export function npcHpMarks(thresholds,damage,hpRemaining,features=[]){
 if(!Number.isSafeInteger(damage)||!Number.isSafeInteger(hpRemaining)||hpRemaining<0)throw Error('Verified native NPC damage and remaining HP required');
 const t=damageThresholds(thresholds);
 if(damage<=0)return 0;
 if(!t)return hpRemaining;
 const major=t.major-(features.includes('Piercing')?2:0),severe=damage>=t.severe;
 return severe?3+(features.includes('Deadly')?1:0):damage>=major?2:1;
}

function minionOverflowStep(profile){
 if(profile.template.type!=='Minion')return 0;
 const values=(profile.template.features??[]).flatMap(line=>{
  const match=/^(?:\*\*)?Minion \(([1-9]\d*)\)\s*[—–-]\s*Passive\s*:/.exec(line);
  return match?[Number(match[1])]:[];
 });
 if(values.length>1||values.some(v=>!Number.isSafeInteger(v)))throw Error('Exact printed Minion overflow value required');
 return values[0]??0;
}

/** A PC attack uses native target, range, weapon and Difficulty evidence.
 * Its damage draw is claimed once before settlement. */
export function createPcAttack({db,tx,encounter,weaponCoatings,readPcLife,inspectAttackTarget,describeAttackTargets}){
 const effectKey=q=>'pc-attack:'+hash(q),claimKey=q=>'pc-attack-damage-claim:'+hash(q),resourceKey=a=>'npc-resources:'+hash(a);
 const read=(c,k)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,k));
 function qualify(r,o,q=null,reachFromFirstTarget=false,projectedRanges=[]){
  const legacyWeapon=exact(r?.weapon,'damage,damageType,name,range,trait');
  const equipped=exact(r?.weapon,'damage,damageType,features,itemHash,name,range,trait')&&/^[a-f0-9]{64}$/.test(r.weapon.itemHash);
  const keys='campaignId,expectedRangeHash,gmSourceRef,gmSourceRevision,npcId,resolution,sceneId,sourceRef,sourceRevision,';
  const variable=!!r&&Object.hasOwn(r,'additionalTargets');
  if(variable||r&&Object.hasOwn(r,'additionalTarget')){
   const {additionalTarget,additionalTargets,primaryTargetRef,...primary}=r,c=r.campaignId,s=r.sceneId;
   const targets=variable?additionalTargets:[additionalTarget],rule=variable?extraTargetWeaponRule(r.weapon):pairedWeaponRule(r.weapon);
   const secondTargetRange=rule?.secondTargetRange;
   if(!rule||Object.hasOwn(r,'devastating')||Object.hasOwn(r,'alternate')||
    (variable?(Object.hasOwn(r,'additionalTarget')||r.thrown):secondTargetRange&&!equipped)||
    !Array.isArray(targets)||targets.length>12||
    (targets.length?Object.hasOwn(r,'primaryTargetRef'):!rule.includesPrimary||!id(primaryTargetRef)))throw Error('Exact printed paid attack terms required');
   const targetKeys=secondTargetRange?'expectedRangeHash,npcId,pairHash,primaryRef,targetRef':'expectedRangeHash,npcId,primaryRef,targetRef';
   if(targets.some(t=>!exact(t,targetKeys)||!id(t.npcId)||t.npcId===r.npcId||t.primaryRef!==targets[0].primaryRef)||
    new Set(targets.map(t=>t.npcId)).size!==targets.length)throw Error('Exact printed weapon and distinct additional target required');
   const source=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision);
   const first=inspectAttackTarget(source,targets[0]?.primaryRef??primaryTargetRef,o);
   if(!o.sourceAuthority.revalidate(source)||first.targetActorId!==r.npcId)throw Error('Primary attack target must remain known and targetable');
   if(!readCost(c,q))nativeResourcePlan(readPcLife(c,r.actorId)?.life?.stress,attackStressCost(r));
   const original=qualify(primary,o,q,false,projectedRanges);
   const others=targets.map(t=>{
    const target=inspectAttackTarget(source,t.targetRef,o);
    if(target.targetActorId!==t.npcId)throw Error('Additional attack target must remain known and targetable');
    if(secondTargetRange){
     const pair=encounter.inspectEncounterRange(c,s,r.npcId,t.npcId,o);
     if(hash(pair)!==t.pairHash||RANGE_BANDS.indexOf(pair.band)>RANGE_BANDS.indexOf(secondTargetRange))
      throw Error('Second target must remain within '+secondTargetRange+' of the first');
    }
    return {...qualify({...primary,npcId:t.npcId,expectedRangeHash:t.expectedRangeHash},o,q,!!secondTargetRange,projectedRanges),label:target.label};
   });
   return {...original,targets:[{...original,label:first.label},...others]};
  }
  if(r&&Object.hasOwn(r,'devastating')){
   if(r.devastating!==true||r.thrown||Object.hasOwn(r,'alternate')||!hasDevastating(r.weapon))throw Error('Exact printed Devastating weapon required');
   const {devastating,...rest}=r;
   if(!readCost(r.campaignId,q))nativeResourcePlan(readPcLife(r.campaignId,r.actorId)?.life?.stress,1);
   return qualify(rest,o,q,false,projectedRanges);
  }
  if(r&&Object.hasOwn(r,'rerollOnMiss')){
   if(r.rerollOnMiss!==true||Object.hasOwn(r,'alternate')||!sourcedThrowProfile(r.weapon)?.rerollOnMiss)
    throw Error('Exact printed owner reroll policy required');
   const {rerollOnMiss,...rest}=r;
   return qualify(rest,o,q,false,projectedRanges);
  }
  if(!(exact(r,'actorId,'+keys+'weapon')||exact(r,'actorId,alternate,'+keys+'weapon')&&r.alternate===true||
   exact(r,'actorId,'+keys+'thrown,weapon')&&r.thrown===true&&equipped)||r.resolution!=='requires_roll'||!['actorId','campaignId','npcId','sceneId','sourceRef','sourceRevision'].every(k=>id(r[k]))||!legacyWeapon&&(!(equipped||exact(r.weapon,'damage,damageType,features,name,range,trait'))||!Array.isArray(r.weapon.features))||!TRAITS.includes(r.weapon.trait)||!RANGE_BANDS.includes(r.weapon.range))throw Error('Closed native PC attack terms required');
  const c=r.campaignId,s=r.sceneId,sheet=o.readActorSnapshot(c,r.actorId);
  if(!sheetWeapons(sheet?.data).some(w=>{
   if(!legacyWeapon)return hash(w)===hash(r.weapon);
   const {features,...old}=w;
   return features.length===0&&hash(old)===hash(r.weapon);
  }))throw Error('Exact sheet weapon required');
  const thrown=r.thrown?compileWeaponThrow(sheet.data,r.weapon):null;
  if(r.thrown&&!thrown)throw Error('Current structured weapon and supported throw required');
  const weapon=r.alternate?alternateWeaponProfile(r.weapon):r.weapon;
  if(!weapon)throw Error('Exact printed alternate weapon profile required');
  const npc=encounter.inspectEncounterNpc(c,s,r.npcId,o),profile=o.catalog.findAdversary(npc.profileRef);
  const range=projectedRanges.find(v=>[v.first,v.second].includes(r.actorId)&&[v.first,v.second].includes(r.npcId))??
   encounter.inspectEncounterRange(c,s,r.actorId,r.npcId,o);
  if(npc.hp.current<=0)throw Error('Living NPC target required');
  const rangeGap=RANGE_BANDS.indexOf(range.band)-RANGE_BANDS.indexOf(thrown?.range??weapon.range);
  const extending=rangeGap>0&&!thrown&&hasExtending(weapon)?-rangeGap:0;
  if(hash(range)!==r.expectedRangeHash||!reachFromFirstTarget&&rangeGap>0&&!extending)throw Error('Target within current weapon range required');
  const defense=readTargetDefenseDifficulty(npc,{...o,encounter});
  if(!profile||profile.sourceHash!==npc.profileHash||hash(profile.template)!==npc.profileHash||
    (damageThresholds(profile.template.thresholds)===null)!==(profile.template.type==='Minion'))throw Error('Exact adversary defense profile required');
  const mitigation=profileDamageMitigation(profile.template.damageDefenses,[r.weapon.damageType]);
  const item=equipped?sheet.data.inventory.find(item=>item?.equipped===true&&hash(item)===r.weapon.itemHash):null;
  const coating=weaponCoatings?.inspect(c,sheet,item,q);
  // An equipped secondary weapon may add printed damage to primary weapon attacks (Paired, Focused, Double Duty); not to throws.
  const slot=thrown?null:secondaryWeaponBonus(sheet.data,r.weapon,range.band);
  return {npcId:r.npcId,npc,range,profile,defense,mitigation,weapon,thrown,coating,extending,slotDamage:slot?.damage?slot:null,proficiency:sheet.data.proficiency,agility:sheet.data.traits?.Agility??0};
 }
 const costKey=q=>'pc-attack-cost:'+hash(q);
 const readCost=(c,q)=>q?read(c,costKey(q)):null;
 // The owner entropy transaction calls this before the first die is drawn.
 function payCost(r,q,attemptId,planLifeHash){
  const feature=attackStressFeature(r);
  if(!feature)return null;
  const c=r.campaignId,k=costKey(q),before=readPcLife(c,r.actorId);
  if(readCost(c,q)||hash(before)!==planLifeHash||r.devastating&&!hasDevastating(r.weapon))
   throw Error('Exact unspent weapon attack cost required');
  const life=before.life,stress=nativeResourcePlan(life.stress,attackStressCost(r));
  const after={...life,stress:{...life.stress,current:stress.after},revision:life.revision+1};
  const row={id:k,kind:'native_pc_attack_cost',campaignId:c,requestRef:q,actorId:r.actorId,feature,
   attemptId,requestHash:hash(r),before,afterHash:hash({...before,life:after}),stressBefore:life.stress,stressAfter:after.stress,effectsCommitted:true};
  db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after),c,r.actorId);
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,k,JSON.stringify(row));return row;
 }
 function overflowCandidates(r,o,main,projectedRanges=[]){
  const direct=main.targets??[main];
  const steps=direct.map(v=>minionOverflowStep(v.profile));
  if(!steps.some(Boolean))return null;
  const c=r.campaignId,s=r.sceneId,source=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision);
  const candidates=[],observed=new Set();
  for(const {target_ref:ref} of describeAttackTargets(source,o).targets){
   const contact=inspectAttackTarget(source,ref,o),npcId=contact.targetActorId;
   if(observed.has(npcId))throw Error('Unique current attack contacts required');
   observed.add(npcId);
   if(direct.some(v=>v.npcId===npcId))continue;
   const npc=encounter.inspectEncounterNpc(c,s,npcId,o),profile=o.catalog.findAdversary(npc.profileRef);
   if(profile?.template.type!=='Minion'||npc.hp.current<=0)continue;
   let range=projectedRanges.find(v=>[v.first,v.second].includes(r.actorId)&&[v.first,v.second].includes(npcId));
   if(!range)try{range=encounter.inspectEncounterRange(c,s,r.actorId,npcId,o);}catch{continue;}
   if(RANGE_BANDS.indexOf(range.band)>RANGE_BANDS.indexOf(main.thrown?.range??main.weapon.range))continue;
   const defense=readTargetDefenseDifficulty(npc,{...o,encounter});
   if(npc.hp.max!==1||damageThresholds(profile.template.thresholds)!==null)throw Error('Exact Minion defenses required');
   candidates.push({npcId,npc,profile,range,defense,contact,label:contact.label});
  }
  if(direct.some(v=>!observed.has(v.npcId)))throw Error('Current observed Minion attack targets required');
  candidates.sort((first,second)=>RANGE_BANDS.indexOf(first.range.band)-RANGE_BANDS.indexOf(second.range.band));
  return {steps,candidates};
 }
 function preview(r,o,requestRef,projectedRanges){
  const q=qualify(r,o,requestRef,false,projectedRanges),defense=q.defense;
  const overflow=overflowCandidates(r,o,q,projectedRanges);
  const targets=q.targets?.map(t=>({npcId:t.npcId,label:t.label,difficulty:t.defense.difficulty,
   evidenceHash:hash([t.npc,t.range,t.defense,t.mitigation,t.slotDamage])}));
  return {status:'preview',effectsCommitted:false,npcId:r.npcId,difficulty:targets?Math.min(...targets.map(t=>t.difficulty)):defense.difficulty,
   trait:q.thrown?.trait??q.weapon.trait,rangeHash:hash(q.range),...(targets?{targets}:{}),
   ...(q.extending?{extending:q.extending}:{}),
   ...(overflow?{minionOverflow:{eligibleCount:overflow.candidates.length,evidenceHash:hash(overflow)}}:{}),
   ...(r.alternate?{alternate:{trait:q.weapon.trait,range:q.weapon.range,damage:q.weapon.damage}}:{}),
   ...(q.thrown?.feature?{throwFeature:q.thrown.feature,weaponRetention:q.thrown.retention}:{}),
   ...(q.coating?{coating:q.coating}:{}),...(q.slotDamage?{secondaryDamage:{feature:q.slotDamage.feature,amount:q.slotDamage.damage}}:{}),
   ...(defense.evidence||defense.auraEvidence||q.mitigation!=='none'?{defenseHash:hash([defense,q.mitigation,q.profile.sourceHash])}:{})};
 }
 // A separate committed claim precedes the damage draw. An existing claim
 // without a saved attack means an earlier attempt may have drawn: never redraw.
 function claim(c,q,{check,request,options,projectedRanges}){return tx(check,()=>{
  if(read(c,claimKey(q)))throw Error('Damage claim requires reconciliation; no redraw');
  const coating=request?qualify(request,options,q,false,projectedRanges).coating:null;
  if(coating)weaponCoatings.reserve(c,request.actorId,coating,q);
  const row={id:claimKey(q),kind:'native_pc_attack_damage_claim',campaignId:c,requestRef:q,status:'claimed',...(coating?{coating}:{})};
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
  return row;
 });}
 // Runs inside the owner settlement transaction.
 function commit(r,o,{requestRef:q,proof,critical,total}){
  const c=r.campaignId,prior=read(c,effectKey(q));if(prior)return prior;
  const k=read(c,claimKey(q));if(k?.status!=='claimed')throw Error('Damage claim requires reconciliation; no redraw');
  if(typeof o.rng!=='function')throw Error('Native RNG authority required');
  if(attackStressFeature(r)&&readCost(c,q)?.requestHash!==hash(r))throw Error('Exact paid weapon attack receipt required');
  const main=qualify(r,o,q),{proficiency,agility,coating,slotDamage,targets}=main;
  const overflow=overflowCandidates(r,o,main);
  const successes=targets?.map(t=>critical||total>=t.defense.difficulty);
  if(targets&&(!Number.isSafeInteger(total)||!successes.some(Boolean)))throw Error('Exact successful multi-target attack roll required');
  if(hash(coating??null)!==hash(k.coating??null))throw Error('Claimed weapon damage coating changed');
  const damage=pcWeaponDamage(main.weapon,proficiency,critical,o.rng,{agility,devastating:r.devastating===true});
  if(coating){
   const die=parseDice('1d'+coating.sides,o.rng).dice[0],criticalBonus=critical?coating.sides:0;
   damage.coating={...coating,die,criticalBonus};
   damage.criticalBonus+=criticalBonus;
   damage.total+=die+criticalBonus;
   weaponCoatings.consume(c,r.actorId,coating,q);
  }
  if(!targets&&slotDamage){damage.secondary={feature:slotDamage.feature,amount:slotDamage.damage,itemHash:slotDamage.itemHash};damage.total+=slotDamage.damage;}
  function applyDamage(target,hit,extra=false){
   const {npc,npcId,profile,mitigation}=target,pool=read(c,resourceKey(npcId));
   if(!pool||pool.revision!==npc.resourceRevision||hash(pool.hp)!==hash(npc.hp))throw Error('Current NPC resources required');
   const raw=damage.total+(targets?target.slotDamage?.damage??0:0);
   const appliedDamage=hit&&!extra?damageAfterMitigation(Math.max(0,raw),mitigation):0;
   const marks=extra?1:Math.min(pool.hp.current,npcHpMarks(profile.template.thresholds,appliedDamage,pool.hp.current,r.weapon.features)),hp={...pool.hp,current:pool.hp.current-marks};
   const scared=hit&&!extra&&r.weapon.features?.includes('Scary')&&pool.stress.current<pool.stress.max,stress=scared?{...pool.stress,current:pool.stress.current+1}:pool.stress;
   if(marks||scared)db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,resourceKey(npcId),JSON.stringify({...pool,hp,stress,revision:pool.revision+1}));
   return {...(targets||appliedDamage!==damage.total?{appliedDamage,mitigation}:{}),thresholds:profile.template.thresholds,
    hpBefore:pool.hp,hpAfter:hp,marks,defeated:hp.current===0,stressMarked:scared?1:0};
  }
  const applied=targets?.map((target,index)=>applyDamage(target,successes[index]));
  const outcomes=targets?.map((t,i)=>({npcId:t.npcId,label:t.label,hit:successes[i],difficulty:t.defense.difficulty,
   ...(t.slotDamage?{secondary:t.slotDamage}:{}),...applied[i]}));
  const primary=applied?.[0]??applyDamage(main,true);
  const overflowLimit=overflow?.steps.reduce((sum,step,i)=>sum+(step?Math.floor((applied?.[i]?.appliedDamage??primary.appliedDamage??damage.total)/step):0),0)??0;
  const extra=overflowLimit?overflow.candidates.filter(v=>critical||total>=v.defense.difficulty).slice(0,overflowLimit).map(v=>({
   npcId:v.npcId,label:v.label,difficulty:v.defense.difficulty,...applyDamage(v,true,true)
  })):[];
  const row={id:effectKey(q),kind:'native_pc_attack',campaignId:c,sceneId:r.sceneId,actorId:r.actorId,npcId:r.npcId,requestRef:q,request:r,requestHash:hash(r),rollProof:proof,weapon:r.weapon,damage,damageType:r.weapon.damageType,
   // SRD pp. 47-49, 93-96; Veiled City Weighted Lore: bind resolved contact to the actual target control revision.
   targetBindings:(targets??[main]).filter((_,i)=>!targets||successes[i]).map(t=>({actorId:t.npcId,controlRevision:t.npc.controlRevision})),
   ...primary,...(outcomes?{targets:outcomes}:{}),...(extra.length?{minionOverflow:extra}:{}),effectsCommitted:true,publicationAuthority:false};
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
  db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...k,status:'recorded',effectRef:row.id}),c,claimKey(q));
  return row;
 }
 return Object.freeze({payPcAttackCost:payCost,readPcAttackCost:readCost,previewPcAttack:preview,claimPcAttackDamage:claim,readPcAttackDamageClaim:(c,q)=>read(c,claimKey(q)),commitPcAttack:commit,readPcAttack:(c,q)=>read(c,effectKey(q))});
}
