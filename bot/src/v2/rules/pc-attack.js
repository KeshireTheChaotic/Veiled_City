// Rule reference (native audit):
// SRD 2.0 pp. 47-51: attacks, damage, criticals and range
// p. 53: rerolls, stacking, costs
// pp. 55-69: weapon features
// pp. 93-94: adversaries/Minions. Veiled City content/PLAYER/MODERN_EQUIPMENT.md: printed weapon profiles.
import {createHash} from 'node:crypto';
import {postHitAttackRequest} from './owner-rolled-effect.js';
import {pendingSuccessfulAttackRider,verifySuccessfulAttackRider,pendingCriticalConversion} from './equipment-attack-trigger.js';
import {equipmentAttachment,equipmentAttackTraits,equipmentRangeAttachments,equipmentRangeActivationOptions} from './equipment-attachment.js';
import {ownedItemActivationOptions,ownedItemEffect} from './owned-item-effects.js';
import {createLimitedEquipmentUse} from './limited-equipment-use.js';
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from './inventory-catalog.js';
import {damageDiceDefenseSources} from './weapon-damage-dice-defense.js';
import {peerArmorAttackCost,peerArmorDeathPayment,verifyPeerArmorAttackPayment,peerAttackDefenseRollTerms,armorAttackDefenseDecision,aggregatePeerArmorDiceClaim,aggregatePeerArmorDiceFaces} from './armor-attack-defense.js';
import {staticWeaponFeature} from './weapon-static-attributes.js';
import {planGoldChange} from './gold-wallet.js';
import {diceSpec,parseDice} from './dice.js';
import {nativeResourcePlan,imposedStressPlan,aggregateHitPayments,voluntaryRollCostPlan,imposedStressBatchPlan,additionalTargetPaymentPlan} from './native-resource-plan.js';
import {weaponStressBatches,postSeverityDamagePlan,attackCohortHitPlan,attackCohortDefenderPlan} from './damage-severity.js';
import {RANGE_BANDS} from './encounter-state.js';
import {weaponForcedMovementRule,hasPrintedForcedMovementProfile,rootedMovementSource,areaWeaponMovementRule} from './forced-movement-rules.js';
import {adversaryTaxonomyProof} from './adversary-taxonomy.js';
import {readTargetDefenseDifficulty} from './intrinsic-defense-difficulty.js';
import {damageAfterMitigation,profileDamageMitigation} from './damage-mitigation.js';
import {damageSeverityMarks,weaponMajorThreshold,addSevereHp} from './damage-severity.js';
import {rollEncounterNpcReaction,inspectNativeNpcReaction} from './npc-reaction-proof.js';
import {sourcedThrowProfile} from './srd-throw-profiles.js';
import {secondaryWeaponBonus} from './srd-secondary-weapon-profiles.js';
import {hasQuick} from './srd-quick-weapon-profiles.js';
import {alternateWeaponProfile} from './srd-alternate-weapon-profiles.js';
import {npcVulnerabilitySources} from './condition-history.js';
import {verifyConditionWindowPair} from './condition-window-proof.js';
import {ordinaryPcLifeReady,stressVulnerable,pcEffectResource} from './pc-resources.js';
import {nativeStaticArmorDefense,armorCriticalMeleeRecovery,armorMeleeDamageDie,armorConditionImmunity,armorAttackDefense,armorHpMarkStress} from './srd-armor-profiles.js';
import {equipmentOperationDescriptor} from '../../frameworks/daggerheart/feature-operation-descriptors.js';
import {createPvpDamageDefense} from '../../frameworks/daggerheart/pvp-damage-defense.js';
const validateBaseDefense=createPvpDamageDefense({fail:message=>{throw Error(message);}}).validatePvpDamageDefense;
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const decode=r=>r?JSON.parse(r.data):null;
const TRAITS=['Agility','Strength','Finesse','Instinct','Presence','Knowledge'];
const WEAPON=/^(.+?)\s*[—–]\s*(Agility|Strength|Finesse|Instinct|Presence|Knowledge),\s*(Melee|Very Close|Close|Far|Very Far),\s*(d\d+(?:[+-]\d+)?|\d+d\d+(?:[+-]\d+)?)\s+(physical\/magic|phy\/mag|physical|magic)\b(.*)$/u;
// SRD weapon features applied without a player choice. Features that cost
// Stress or Hope, or depend on primary/secondary slots, are not applied here.
const AUTOMATIC=['Reliable','Powerful','Massive','Brutal','Serrated','Piercing','Deadly','Scary','Sharpwing'];
// SRD weapon features the owner chooses to pay for before the attack roll.
const CHOSEN=['Devastating'];
const KNOWN=[...AUTOMATIC,...CHOSEN,'Bouncing','Extending','Aimed','Hooked'];
// SRD pp. 55-69: a printed weapon retains its printed attack features even
// when an imported sheet omits feature text. Preserve explicit custom sheet
// modifiers and qualified attachments; never infer a profile from name alone.
function printedAttackFeatures(name,trait,range,damage,damageType){
 const printed=sourceWeaponEntry(name);
 return printed&&sourceWeaponMatches(printed,{trait,range,damage,damageType})?(printed.features??[]):[];
}
// SRD 2.0 p. 64. Only a matching printed profile can extend its reach.
export const hasExtending=weapon=>weapon?.features?.includes('Extending')===true&&
 hash([weapon.name,weapon.trait,weapon.range,weapon.damage,weapon.damageType])===hash(['Infinite Staff','Presence','Melee','d10+9','physical']);
// SRD 2.0 p. 59: Pompous (Ego Blade) and Omnipresent (Displacement Razor).
// Source profile data; no weapon-specific execution authority.
const useProfiles=new Map([
 ['Ego Blade',{stats:['Agility','Melee','d12+4','magic'],maximumTrait:{name:'Presence',value:0}}],
 ['Displacement Razor',{stats:['Finesse','Melee','d8+3','magic'],extendedRange:'Very Far',extendedOdds:'disadvantage'}],
 // SRD p. 61: Dueling grants advantage only against an isolated target.
 ['Meridian Cutlass',{stats:['Presence','Melee','d10+5','physical'],isolatedWithin:'Close'}]
]);
function weaponUseProfile(weapon){
 const p=useProfiles.get(weapon?.name);
 return p&&hash([weapon.trait,weapon.range,weapon.damage,weapon.damageType])===hash(p.stats)?p:null;
}
// SRD 2.0 pp. 57, 59, 62, 65; Veiled City Modern Equipment: Hunting Rifle.
const aimedProfiles=new Map([
 ['Hunting Rifle',['Agility','Very Far','d8+3','physical']],
 ['Arcane Rifle',['Agility','Very Far','d10+3','magic']],
 ['Improved Arcane Rifle',['Agility','Very Far','d10+6','magic']],
 ['Advanced Arcane Rifle',['Agility','Very Far','d10+9','magic']],
 ['Legendary Arcane Rifle',['Agility','Very Far','d10+12','magic']]
]);
export function hasAimed(weapon){
 const printed=aimedProfiles.get(weapon?.name);
 return !!printed&&hash([weapon.trait,weapon.range,weapon.damage,weapon.damageType])===hash(printed);
}
// Current private directional ally declaration and range evidence; no inference
// from party presence, NPC allegiance or a model's description.
// Complete native encounter membership establishes the empty-ally case without
// requiring a redundant owner declaration. For other PCs retain the private
// declared roster. NPC allies require the independently committed world scope.
export function readAimedAllies(c,s,a,target,encounter,o){
 const scope=encounter.readEncounter(c,s,o);
 if(scope?.status!=='active'||!scope.actorIds?.includes(a)||!scope.actorIds.includes(target)||new Set(scope.actorIds).size!==scope.actorIds.length)throw Error('Complete Aimed encounter required');
 const others=scope.actorIds.filter(ref=>ref!==a&&ref!==target).sort();
 const pcs=[],npcs=[];
 for(const ref of others){
  const actor=o.readActor(c,ref);
  if(!actor||actor.id!==ref||actor.sceneId!==s||actor.status!=='active')throw Error('Current Aimed actor identity required');
  if(actor.kind==='pc')pcs.push(ref);
  else if(actor.kind==='npc')npcs.push(ref);
  else throw Error('Unqualified Aimed actor kind');
 }
 const declared=pcs.length?o.readAlliedActors(c,s,a):null;
 if(pcs.length&&(!declared||declared.complete!==true||declared.campaignId!==c||declared.sceneId!==s||declared.actorId!==a||!Array.isArray(declared.actorRefs)||declared.actorRefs.some(ref=>!pcs.includes(ref))))throw Error('Current Aimed PC ally declaration required');
 let world=null,relations=[];
 if(npcs.length){
  world=o.readWorldSnapshot?.(c,s);
  if(world?.complete!==true||world.campaignId!==c||world.sceneId!==s||![world.sourceRef,world.sourceRevision,world.scopeRevision].every(id)||!Array.isArray(world.entities)||!Array.isArray(world.records))throw Error('Complete Aimed NPC ally context required');
  for(const ref of npcs){
   if(world.entities.filter(e=>e.id===ref&&e.type==='npc'&&e.status==='active'&&e.humanControlled===false).length!==1)throw Error('Exact Aimed NPC world identity required');
   const npc=encounter.inspectEncounterNpc(c,s,ref,o);
   if(npc.hp.current<=0)continue;
   const records=world.records.filter(r=>r.kind==='relationship'&&r.status==='active'&&(r.subjectRef===a&&r.attributes?.target_ref===ref||r.subjectRef===ref&&r.attributes?.target_ref===a));
   // An established alliance is sufficient, and never confers control or consent.
   relations.push({ref,npc,records,allied:records.some(r=>r.attributes?.type==='ally')});
  }
 }
 const actorRefs=[...new Set([...(declared?.actorRefs??[]),...relations.filter(r=>r.allied).map(r=>r.ref)])].sort();
 const revision=hash({scope,pcs,npcs,declared,world:world&&[world.sourceRef,world.sourceRevision,world.scopeRevision],relations});
 return {campaignId:c,sceneId:s,actorId:a,complete:true,revision,sourceRef:'aimed-ally-context:'+revision,sourceRevision:revision,actorRefs,evidenceRefs:[scope.id,...(declared?.evidenceRefs??[]),...(world?[world.sourceRef]:[])]};
}
export function aimedAttackTerms(weapon,band,{campaignId,sceneId,actorId,npcId,readAlliedActors,readRange}={}){
 if(!hasAimed(weapon))return null;
 if(!RANGE_BANDS.includes(band))throw Error('Current Aimed target range required');
 if(RANGE_BANDS.indexOf(band)<=RANGE_BANDS.indexOf('Very Close'))
  return {disadvantage:true,evidence:hash({band,reason:'target_proximity'})};
 if(typeof readAlliedActors!=='function'||typeof readRange!=='function')throw Error('Complete native Aimed ally context required');
 const proof=readAlliedActors(campaignId,sceneId,actorId);
 if(proof?.complete!==true||proof.campaignId!==campaignId||proof.sceneId!==sceneId||proof.actorId!==actorId||
    ![proof.revision,proof.sourceRef,proof.sourceRevision].every(id)||!Array.isArray(proof.actorRefs)||!Array.isArray(proof.evidenceRefs)||
    proof.actorRefs.length>256||proof.actorRefs.some(ref=>!id(ref)||ref===actorId||ref===npcId)||new Set(proof.actorRefs).size!==proof.actorRefs.length||
    proof.actorRefs.length&&!proof.evidenceRefs.length)throw Error('Complete native Aimed ally context required');
 const ranges=[...proof.actorRefs].sort().map(ref=>{
  const r=readRange(campaignId,sceneId,npcId,ref);
  if(!r||!RANGE_BANDS.includes(r.band)||![r.first,r.second].includes(npcId)||![r.first,r.second].includes(ref))
   throw Error('Current native Aimed target-to-ally range required');
  return r;
 });
 if(hash(readAlliedActors(campaignId,sceneId,actorId))!==hash(proof))throw Error('Aimed ally context changed');
 return {disadvantage:ranges.some(r=>r.band==='Melee'),evidence:hash({band,proof,ranges})};
}
// SRD pp. 51,61,63-65: reusable source-qualified encounter cohort reader.
function positionalCreatures({campaignId:c,sceneId:s,actorId:a,npcId:target},encounter,o,anchor,excludes,projectedRanges=[],npcOnly=false,includePeerCandidates=false){
 const scope=encounter.readEncounter(c,s,o);
 if(scope?.status!=='active'||!Array.isArray(scope.actorIds)||!scope.actorIds.includes(a)||!scope.actorIds.includes(target)||new Set(scope.actorIds).size!==scope.actorIds.length)throw Error('Complete positional encounter required');
 const world=o.readWorldSnapshot?.(c,s);
 if(world!==undefined&&world!==null){
  if(world.complete!==true||world.campaignId!==c||world.sceneId!==s||!Array.isArray(world.entities))throw Error('Complete positional world context required');
  for(const entity of world.entities){
   if(entity.type!=='npc'||entity.status!=='active')continue;
   const actor=o.readActor(c,entity.id);
   if(actor?.sceneId===s&&actor.status==='active'&&!scope.actorIds.includes(actor.id))throw Error('Present creature needs encounter binding');
  }
 }
 const others=[];
 for(const ref of scope.actorIds.filter(v=>!excludes.includes(v)).sort()){
  const actor=o.readActor(c,ref);
  if(!actor||actor.id!==ref||actor.sceneId!==s||actor.status!=='active'||!['npc','pc'].includes(actor.kind))throw Error('Current positional creature required');
  if(npcOnly&&actor.kind!=='npc'&&!includePeerCandidates)continue;
  // Veiled City ENGINE/DAGGERHEART_MULTIPLAYER_CORE.md: NPC relationships
  // remain authoritative narrative facts. An established allied NPC is not
  // an adversary for this compulsory area effect (same proof as Aimed).
  if(npcOnly&&actor.kind==='npc'&&world?.records?.some(v=>v.kind==='relationship'&&v.status==='active'&&v.attributes?.type==='ally'&&(v.subjectRef===a&&v.attributes.target_ref===ref||v.subjectRef===ref&&v.attributes.target_ref===a))&&ref!==target){others.push({ref,actor,allied:true,range:null});continue;}
  const npc=actor.kind==='npc'?encounter.inspectEncounterNpc(c,s,ref,o):null;
  if(npc&&npc.hp.current<=0){others.push({ref,npc,range:null});continue;}
  const range=projectedRanges.find(v=>[v.first,v.second].includes(ref)&&[v.first,v.second].includes(anchor))??encounter.inspectEncounterRange(c,s,anchor,ref,o);
  if(!RANGE_BANDS.includes(range?.band))throw Error('Exact positional range required');
  others.push({ref,actor,npc,range});
 }
 return {scope,world:world&&[world.sourceRef,world.sourceRevision,world.scopeRevision],others};
}
// SRD pp. 51, 60, 63-65: compulsory adversary cohorts must not silently omit
// other owners. Reuse the declared ally proof; this gate is not PvP consent.
// Until shared affected-owner settlement exists, hold a potentially affected
// non-allied PC before dice rather than treating that PC as an NPC or an ally.
export function qualifyNpcAreaCohort(area,within,{campaignId:c,sceneId:s,actorId:a,npcId:target},encounter,o,error){
 const cohort=area.others.filter(v=>v.range&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(within));
 const peers=cohort.filter(v=>v.actor.kind==='pc');
 const allies=peers.length?readAimedAllies(c,s,a,target,encounter,o):null;
 if(peers.some(v=>!allies.actorRefs.includes(v.ref)))throw Error(error);
 return {evidenceHash:hash(allies?{area,allies}:area),targets:cohort.filter(v=>v.npc)};
}
// SRD pp. 51,66-69,92: source-defined area centered on its user.
// Reuse complete positional and ally proof rather than treating PCs as allies.
export function areaMovementCohort(r,rule,encounter,o){
 const a=r.actorId,area=positionalCreatures({...r,npcId:a},encounter,o,a,[a],[],true,true);
 const candidates=area.others.filter(v=>v.range&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(rule.within));
 const allies=candidates.some(v=>v.actor.kind==='pc')?readAimedAllies(r.campaignId,r.sceneId,a,a,encounter,o):null;
 return {evidenceHash:hash({area,allies}),targets:candidates.filter(v=>v.actor.kind==='npc'||!allies.actorRefs.includes(v.ref)).map(v=>({actorId:v.ref,kind:v.actor.kind,range:v.range}))};
}
// SRD pp. 51, 61: reusable positional proof for an isolated target.
// The attacker and target are not "other creatures"; no distance inferred
// from visibility, NPC affiliation or player narration.
export function isolatedTargetTerms(weapon,{campaignId:c,sceneId:s,actorId:a,npcId:target},encounter,o,projectedRanges=[]){
 const within=weaponUseProfile(weapon)?.isolatedWithin;
 if(!within)return null;
 const cohort=positionalCreatures({campaignId:c,sceneId:s,actorId:a,npcId:target},encounter,o,target,[a,target],projectedRanges);
 return {advantage:!cohort.others.some(v=>v.range&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(within)),evidenceHash:hash(cohort)};
}
// Revised mandatory printed features must not silently settle as ordinary attacks.
// These entries describe missing reusable workflows, not item-specific handlers.
// SRD pp. 55-69; Veiled City MODERN_EQUIPMENT.md. The existing acquisition
// catalog is the source of printed feature identity, including imported
// sheets that omitted the feature text. These mandatory families still lack
// complete native settlement; fail closed rather than resolve a false hit.
const heldMandatoryFeatures=new Set(['Scattershot','Long','Bolstering','Consecrated','Silvered','Cold Iron']);
// SRD pp. 58,61,65: the printed fictional weapon permissions use the
// existing narrative equipment authority; ordinary attacks are unchanged.
import {attackMaterial,restEquipmentSelectionProfile} from './rest-equipment-selection.js';
import {narrativeWeaponProfile,contextualWeaponRollProfile} from './narrative-equipment-use.js';
function sourceWeaponEntry(name){
 const source=inventoryExchangeCatalog(name);
 return source?.category==='weapon'?source:null;
}
function heldWeapon(name){return sourceWeaponEntry(name)?.features?.some(f=>heldMandatoryFeatures.has(f))===true;}
function sourceWeaponMatches(entry,weapon){
 const damage='d'+entry.damage_die+(entry.damage_modifier>0?'+'+entry.damage_modifier:entry.damage_modifier<0?String(entry.damage_modifier):'');
 return hash([entry.trait,entry.range,damage,entry.damage_type])===hash([weapon.trait,weapon.range,weapon.damage,weapon.damageType]);
}
// SRD pp. 55-69; Veiled City Modern Equipment: acquiring a printed profile
// is not proof that all of its mechanics are implemented. Hold newly acquired
// weapons with unqualified features rather than silently ignoring their effects.
export function acquiredWeaponEquipQualified(item){
 const weapon=sheetWeapons({inventory:[{...item,equipped:true}]}).find(v=>v.itemHash);
 const entry=sourceWeaponEntry(item.name);
 if(!weapon||!entry||heldWeapon(item.name)||!sourceWeaponMatches(entry,weapon)||
   hash([item.tier,item.hands,item.weapon_slot])!==hash([entry.tier,entry.hands,entry.weapon_slot])||!printedWeaponFeatureDeclarationsMatch(item,entry))return false;
 // All qualifications come from the already-pinned printed catalog and
 // existing execution families; incomplete static/defensive effects stay held.
 return (entry.features??[]).every(f=>AUTOMATIC.includes(f)||CHOSEN.includes(f)||staticWeaponFeature(f)&&f!=='Destructive'||
  f==='Quick'&&hasQuick(weapon,{inventory:[{...item,equipped:true}]})||f==='Aimed'&&hasAimed(weapon)||
  f==='Extending'&&hasExtending(weapon)||['Bouncing','Volleyed'].includes(f)&&Boolean(extraTargetWeaponRule(weapon))||
  f==='Versatile'&&Boolean(alternateWeaponProfile(weapon))||
  ['Hooked','Concussive','Grappling'].includes(f)&&Boolean(weaponForcedMovementRule(weapon))||
  ['Entangling','Follow-Up','Charged','Paired','Focused','Trusty','Spiritguard','Greedy'].includes(f)||
  weaponUseProfile(weapon)&&['Pompous','Omnipresent','Dueling'].includes(f)||
  // Veiled City MODERN_EQUIPMENT.md / Rooted: acquisition reuses the
  // equipped ground-dependent forced-movement prevention source.
  f==='Rooted'&&!!rootedMovementSource({inventory:[{...item,equipped:true}]})||
  sourceWeaponDamageRule(weapon)?.feature===f||
  sourcedThrowProfile(weapon)?.feature===f||
  Boolean(narrativeWeaponProfile(entry.name))||
  // Veiled City MODERN_EQUIPMENT.md: printed non-attack contextual Advantage.
  contextualWeaponRollProfile(entry.name)?.feature===f||
  // Veiled City MODERN_EQUIPMENT.md: Authorized Load is a long-rest narrative material election.
  restEquipmentSelectionProfile(entry.name)?.feature===f||
  // SRD pp. 66-69: standalone area relocation is not an attack rider.
  areaWeaponMovementRule(entry.name)?.feature===f||
  // SRD pp. 58,67: exact printed Parry uses incoming damage dice authority.
  f==='Parry'||
  f==='Reloading'); // Veiled City owner-directed ammunition/reload exclusion.
}
// SRD p. 77: alternate attack trait is bound to the exact equipped item.
export function weaponAttackTraitOptions(sheet,weapon){
 const item=weapon?.itemHash&&sheet?.inventory?.find(v=>v?.equipped===true&&hash(v)===weapon.itemHash);
 if(!item)return [];
 return [...new Set(equipmentAttackTraits(item).map(v=>v.trait))];
}
// SRD p. 76: exact equipped item and attachment identity, stable across
// inventory revisions and re-equipping the same weapon.
export function weaponAttackActivationOptions(sheet,weapon){
 const item=weapon?.itemHash&&sheet?.inventory?.find(v=>v?.equipped===true&&hash(v)===weapon.itemHash);
 return [...(item&&id(item.id)?equipmentRangeActivationOptions(item,weapon.itemHash):[]),...ownedItemActivationOptions(sheet,'attack')];
}
// SRD p. 65: bind a scene-limited manifestation to the exact equipped
// inventory identity and authoritative canonical permission, not sheet prose.
export function weaponManifestationProof(sheet,weapon){
 if(!narrativeWeaponProfile(weapon?.name)?.manifestWeapon)return null;
 const inventory=sheet?.inventory??[],item=inventory.find(v=>v?.equipped===true&&hash(v)===weapon.itemHash),entry=sourceWeaponEntry(weapon.name);
 if(!item||!entry||item.category!=='weapon'||item.storage||item.disposition||!id(item.id)||inventory.filter(v=>v?.id===item.id).length!==1||inventory.filter(v=>v?.equipped===true&&v.active!==false&&v.weapon_slot===item.weapon_slot).length!==1||!sourceWeaponMatches(entry,weapon)||['tier','weapon_slot','hands'].some(k=>entry[k]!==item[k])||!printedWeaponFeatureDeclarationsMatch(item,entry)||!Number.isSafeInteger(sheet.level)||sheet.level<8||sheet.level>10)return null;
 const proofs=(sheet.nativeManifestedWeapons??[]).filter(v=>v.itemId===item.id&&v.name===item.name&&id(v.ref)&&/^[a-f0-9]{64}$/.test(v.hash));
 return proofs.length===1?proofs[0]:null;
}
export function weaponUseEligible(sheet,weapon){
 if(heldWeapon(weapon?.name))return false;
 // SRD p. 65: ownership/equipping alone cannot conjure a weapon. The
 // canonical actor reader supplies the exact paid scene permission.
 if(narrativeWeaponProfile(weapon?.name)?.manifestWeapon&&!weaponManifestationProof(sheet,weapon))return false;
 if((hasPrintedForcedMovementProfile(weapon)||weapon?.features?.includes('Hooked'))&&!weaponForcedMovementRule(weapon))return false;
 if(damageRules.has(weapon?.name)&&!sourceWeaponDamageRule(weapon))return false;
 // Veiled City MODERN_EQUIPMENT.md: a typed severity rider must bind the actual equipped printed source.
 if(sourceWeaponDamageRule(weapon)?.severityStress&&weapon.itemHash){const items=sheet?.inventory??[],item=items.find(v=>v?.equipped===true&&hash(v)===weapon.itemHash),entry=sourceWeaponEntry(weapon.name);if(!item||item.category!=='weapon'||item.storage||item.disposition||!id(item.id)||items.filter(v=>v?.id===item.id).length!==1||items.filter(v=>v?.equipped===true&&v.active!==false&&v.weapon_slot===item.weapon_slot).length!==1||['tier','hands','weapon_slot'].some(k=>item[k]!==entry[k])||!printedWeaponFeatureDeclarationsMatch(item,entry))return false;}
 if(useProfiles.has(weapon?.name)&&!weaponUseProfile(weapon)||sourcedThrowProfile(weapon)===false)return false;
 if((aimedProfiles.has(weapon?.name)||weapon?.features?.includes('Aimed'))&&!hasAimed(weapon))return false;
 const max=weaponUseProfile(weapon)?.maximumTrait;
 if(!max)return true;
 const entries=Object.entries(sheet?.traits??{}).filter(([k])=>k.toLowerCase()===max.name.toLowerCase());
 return entries.length===1&&Number.isSafeInteger(entries[0][1])&&entries[0][1]<=max.value;
}
// SRD p. 77: the carried reach permission changes eligible targets,
// not the printed weapon profile, actual range or thrown-weapon terms.
export function passiveWeaponReach(sheet,weapon){
 if(!weapon||weapon.name?.startsWith('Unarmed (')||weapon.range!=='Melee'||weapon.damageType!=='physical')return null;
 const proof=ownedItemEffect(sheet,'physical_melee_reach');
 return proof?{range:'Very Close',proof}:null;
}
export function weaponRangeTerms(weapon,band,{thrownRange=null,passiveReach=null}={}){
 const index=RANGE_BANDS.indexOf(band),base=RANGE_BANDS.indexOf(thrownRange??weapon.range);
 if(index<0||base<0)return {reachable:false};
 if(index<=base||!thrownRange&&passiveReach&&index<=RANGE_BANDS.indexOf(passiveReach.range))return {reachable:true};
 if(thrownRange)return {reachable:false};
 if(hasExtending(weapon))return {reachable:true,extending:base-index};
 const profile=weaponUseProfile(weapon);
 if(profile?.extendedRange&&index<=RANGE_BANDS.indexOf(profile.extendedRange))
  return {reachable:true,odds:profile.extendedOdds};
 return {reachable:false};
}
// SRD p. 60: Persuasive is an optional pre-roll Stress payment on a
// Presence Roll, not a damage modifier or a bonus limited to the wand attack.
// Source descriptors may be reused by ordinary, Spellcast and reaction rolls.
// The attack adapter binds the chosen source to the same native cost claim.
const paidTraitProfiles=new Map([['Persuasive',{trait:'Presence',resource:'stress',cost:1,amount:2,page:60}]]);
export function paidWeaponTraitOptions(sheet,trait){
 const inventory=Array.isArray(sheet?.inventory)?sheet.inventory:[],result=[];
 for(const weapon of sheetWeapons(sheet)){
  if(!weapon.itemHash)continue;
  const item=inventory.find(v=>v?.equipped===true&&hash(v)===weapon.itemHash),entry=sourceWeaponEntry(weapon.name);
  if(!id(item?.id)||inventory.filter(v=>v?.id===item.id).length!==1||!entry||!sourceWeaponMatches(entry,weapon)||entry.weapon_slot!==item.weapon_slot||entry.hands!==item.hands||entry.tier!==item.tier)continue;
  for(const feature of entry.features??[]){
   const rule=paidTraitProfiles.get(feature);
   if(rule?.trait===trait)result.push({ref:'weapon-trait-boost:'+hash([item.id,feature]),feature,itemHash:weapon.itemHash,...rule});
  }
 }
 return result;
}
// SRD 2.0. Bouncing either pays for additional targets or for every target.
// SRD 2.0 pp. 62, 64-65: Bouncing (Arc Wand, Ricochet Axes, Storm God's Greataxe).
const extraTargetProfiles=new Map([
 ['Arc Wand',{stats:['Presence','Close','d8+6','magic'],includesPrimary:false}],
 ['Storm God’s Greataxe',{stats:['Strength','Very Close','d10+9','magic'],includesPrimary:false}],
 ['Ricochet Axes',{stats:['Agility','Far','d6+11','physical'],includesPrimary:true}]
]);
// SRD 2.0 pp. 61, 64: Devastating (Hammer of Wrath, Bec de Corbin).
const devastatingProfiles=new Map([
 ['Hammer of Wrath',['Strength','Melee','d10+7']],
 ['Bec de Corbin',['Agility','Very Close','d10+9']]
]);
export function hasDevastating(weapon){
 const printed=devastatingProfiles.get(weapon?.name);
 return !!printed&&weapon.damageType==='physical'&&weapon.features?.includes('Devastating')===true&&
  hash([weapon.trait,weapon.range,weapon.damage])===hash(printed);
}
// SRD 2.0 pp. 56-58, 60-65: Quick and Ricochet; printed profile determines the option.
export function pairedWeaponRule(weapon,sheet){
 if(!weapon)return null;
 const printed=sourcedThrowProfile(weapon);
 if(printed?.secondTargetRange)return {feature:printed.feature,secondTargetRange:printed.secondTargetRange};
 return hasQuick(weapon,sheet)?{feature:'Quick'}:null;
}
export function extraTargetWeaponRule(weapon){
 // SRD pp. 50,53,60: Volleyed uses one attack against the selected group;
 // pay one Hope before the attack and halve the damage of every hit.
 const source=sourceWeaponEntry(weapon?.name);
 if(source?.features?.includes('Volleyed')&&sourceWeaponMatches(source,weapon))return {feature:'Volleyed',includesPrimary:false,resource:'hope',halfDamage:true};
 const printed=extraTargetProfiles.get(weapon?.name?.replace(/'/g,'’'));
 if(!printed||!weapon.features?.includes('Bouncing')||
   hash([weapon.trait,weapon.range,weapon.damage,weapon.damageType])!==hash(printed.stats))return null;
 return {feature:'Bouncing',includesPrimary:printed.includesPrimary};
}
const attackPaymentFeature=request=>request?.paidTraitBonus?.feature??(request?.ignoreAimed?'Aimed':request?.devastating?'Devastating':
 request?.additionalTargets?extraTargetWeaponRule(request.weapon)?.feature??null:request?.additionalTarget?pairedWeaponRule(request.weapon)?.feature??null:null);
// SRD pp. 50,53,60,61,64: all owner-selected pre-roll costs use one
// source-qualified, resource-aware payment descriptor.
export function attackPreRollPayment(request){
 const feature=attackPaymentFeature(request);if(!feature)return null;
 const boost=request.paidTraitBonus&&paidTraitProfiles.get(feature);
 if(boost)return {feature,resource:boost.resource,amount:boost.cost};
 // SRD pp. 56-58,60-65: reuse the existing exact profile projection.
 // This is historical payment arithmetic, not live owned-instance authority.
 if(request.additionalTargets){
  const rule=extraTargetWeaponRule(request.weapon);
  if(!rule||feature!==rule.feature||!Array.isArray(request.additionalTargets)||Object.hasOwn(request,'additionalTarget'))throw Error('Exact printed paid attack terms required');
  return {feature,...additionalTargetPaymentPlan(request.additionalTargets.length,{resource:rule.resource??'stress',includesPrimary:rule.includesPrimary})};
 }
 if(request.additionalTarget){
  const rule=pairedWeaponRule(request.weapon);
  if(!rule||feature!==rule.feature)throw Error('Exact printed paid attack terms required');
  return {feature,...additionalTargetPaymentPlan(1,{resource:'stress',includesPrimary:false})};
 }
 return {feature,resource:'stress',amount:1};
}
// SRD: unarmed attacks use Strength or Finesse (the GM's choice) and deal Proficiency d4.
// SRD p. 50: any added damage die contributes its maximum on a critical.
function rollBonusDamageDie(source,sides,critical,rng){return {...source,die:parseDice('1d'+sides,rng).dice[0],criticalBonus:critical?sides:0};}
const UNARMED=['Strength','Finesse'].map(trait=>({name:'Unarmed ('+trait+')',trait,range:'Melee',damage:'d4',damageType:'physical',features:[]}));

/** Reads current equipped records and the older sheet format. Structured
 * records supersede matching text so an old description cannot equip a weapon. */
function printedDamageType(name,trait,range,damage,type){
 const rule=damageRules.get(name);
 if(rule?.damageTypeChoices){
  if(!['physical','magic','physical/magic','phy/mag'].includes(type)||hash([trait,range,damage,'physical/magic'])!==hash(rule.stats))return null;
  return 'physical/magic';
 }
 return ['physical','magic'].includes(type)?type:null;
}
export function sheetWeapons(sheet){
 const inventory=Array.isArray(sheet?.inventory)?sheet.inventory:[];
 const recorded=new Set(inventory.filter(item=>item&&typeof item==='object'&&Object.hasOwn(item,'equipped')).map(item=>item.name));
 const weapons=inventory.flatMap(item=>{
  if(typeof item==='string'){
   const m=WEAPON.exec(item),name=m?.[1].trim();if(!m||recorded.has(name))return [];
   const damage=m[4].replace(/^\d+(?=d)/,'');
   const damageType=printedDamageType(name,m[2],m[3],damage,m[5]),printed=printedAttackFeatures(name,m[2],m[3],damage,damageType);
   const features=KNOWN.filter(f=>printed.includes(f)||m[6].split(/[;,]/).some(part=>part.trim().split(/[\s:]/)[0]===f));
   return damageType?[{name,trait:m[2],range:m[3],damage,damageType,features}]:[];
  }
  if(item?.equipped!==true||item.active===false||!id(item.name)||item.name!==item.name.trim()||!TRAITS.includes(item.trait)||!RANGE_BANDS.includes(item.range)||!['physical','magic','physical/magic','phy/mag'].includes(item.damage_type)||!Number.isSafeInteger(item.damage_die)||item.damage_die<2||item.damage_die>1000||!Number.isSafeInteger(item.damage_modifier)||Math.abs(item.damage_modifier)>100)return [];
  const modifier=item.damage_modifier;
  const damage='d'+item.damage_die+(modifier>0?'+'+modifier:modifier<0?String(modifier):'');
  // SRD p. 76: a source-qualified attached stone grants the existing damage feature.
  const attached=item.attachment?equipmentAttachment(item):null;
  equipmentAttackTraits(item);equipmentRangeAttachments(item);
  if(attached&&attached.target!=='weapon')return [];
  const damageType=printedDamageType(item.name,item.trait,item.range,damage,item.damage_type);
  // SRD pp. 55-69,76-77: an acquired equipped record must still match
  // the printed base source after reload/import; attachments are validated
  // independently above. A forged imported feature cannot grant attack dice.
  // SRD 2.0 pp. 55-69,76-77; Modern Equipment House Rules: reject explicit
  // imported contradictions before projecting printed mechanics. Missing
  // historical metadata is not a new source grant; retain receipt projection.
  const importedEntry=sourceWeaponEntry(item.name);
  if(importedEntry&&(!sourceWeaponMatches(importedEntry,{trait:item.trait,range:item.range,damage,damageType})||
    ['category','tier','hands','weapon_slot'].some(k=>Object.hasOwn(item,k)&&item[k]!==importedEntry[k])||
    !printedWeaponFeatureDeclarationsMatch(item,importedEntry)))return [];
  if(typeof item.id==='string'&&item.id.startsWith('acquired:')){
   const entry=sourceWeaponEntry(item.name);
   if(!entry||!sourceWeaponMatches(entry,{trait:item.trait,range:item.range,damage,damageType})||
     hash([item.tier,item.hands,item.weapon_slot])!==hash([entry.tier,entry.hands,entry.weapon_slot])||!printedWeaponFeatureDeclarationsMatch(item,entry))return [];
  }
  const printed=printedAttackFeatures(item.name,item.trait,item.range,damage,damageType);
  const features=KNOWN.filter(feature=>Array.isArray(item.features)&&item.features.includes(feature)||attached?.feature===feature||printed.includes(feature));
  return damageType?[{name:item.name,trait:item.trait,range:item.range,damage,damageType,features,itemHash:hash(item)}]:[];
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
 // SRD pp. 55-69: a throw deals damage as usual for its equipped weapon.
 // Omitted imported feature text must pass the same native eligibility gate
 // as acquired equipment with the full printed feature list.
 const printed=printedAttackFeatures(weapon.name,weapon.trait,weapon.range,weapon.damage,weapon.damageType);
 const declared=[...new Set([...(item.features??[]),...(item.feature?[item.feature.split(':',1)[0].trim()]:[]),...printed])];
 if(profile){
  if(declared.some(feature=>feature!==profile.feature))return null;
  return {item,trait:profile.throwTrait,range:profile.throwRange,retention:profile.retention,feature:profile.feature};
 }
 // Veiled City MODERN_EQUIPMENT.md: Reloading is excluded; Concealable
 // applies only when hiding the weapon during a routine search, not a throw.
 const quick=hasQuick(weapon,sheet),damageRule=sourceWeaponDamageRule(weapon);
 if(declared.some(feature=>!(AUTOMATIC.includes(feature)&&weapon.features?.includes(feature))&&(feature!=='Quick'||!quick)&&!(staticWeaponFeature(feature)&&sourceWeaponEntry(item.name)?.features?.includes(feature)&&sourceWeaponMatches(sourceWeaponEntry(item.name),weapon))&&feature!==damageRule?.feature&&!(['Reloading','Concealable'].includes(feature)&&printed.includes(feature))))return null;
 return {item,trait:'Finesse',range:'Very Close',retention:'dropped'};
}
// SRD 2.0 p. 60 (Burning), p. 66 (Bonded), p. 67 (Nonlethal), p. 69 (Recursive, Poisonous).
// Match printed profiles; shared damage calculation executes their terms.
const damageRules=new Map([
 // SRD 2.0 pp. 56, 59, 62, 64: Otherworldly. Veiled City MODERN_EQUIPMENT.md,
 // Higher-tier modern armaments: Warded Carbine. One owner damage-type choice
 // after the hit; both mitigation possibilities are bound at preparation.
 ...['','Improved ','Advanced ','Legendary '].map((prefix,i)=>[prefix+'Shadowblade',{stats:['Presence','Melee',i?'d8+'+3*i:'d8','physical/magic'],feature:'Otherworldly',damageTypeChoices:['physical','magic']}]),
 // Veiled City MODERN_EQUIPMENT.md: Disruptive imposes one Stress on actual Severe damage to a Signal or spirit adversary.
 ['Choirbreaker Rifle',{stats:['Knowledge','Very Far','d12+6','magic'],feature:'Disruptive',severityStress:{minimumSeverity:3,taxonomy:['signal','spirit'],amount:1}}],
 ['Warded Carbine',{stats:['Agility','Far','d10+4','physical/magic'],feature:'Otherworldly',damageTypeChoices:['physical','magic']}],
 // SRD pp. 51,60,90: Eruptive uses the same attack damage, halved on
 // each failed adversary Reaction Roll; the source of the effect is the
 // attacker (range convention p. 51). No additional attack or damage roll.
 ['Hammer of Exota',{stats:['Instinct','Melee','d8+6','magic'],feature:'Eruptive',areaReaction:{trigger:'hit',targetBand:'Melee',within:'Very Close',difficulty:14,damageMode:'half'}}],
 // SRD p. 64 (Incendiary); pp. 50-51: a printed compulsory HP mark
 // is not rolled damage. Center the area on the target, including the
 // target itself (all creatures, unlike Eruptive's 'other adversaries').
 ['Black Powder Serpentine',{stats:['Strength','Far','d8+12','physical'],feature:'Incendiary',areaHp:{trigger:'hit',within:'Very Close',amount:1}}],
 // SRD pp. 63-65: mandatory area Stress, at successful attack or defeat.
 ['Sledge Axe',{stats:['Strength','Melee','d12+13','physical'],feature:'Destructive',areaStress:{trigger:'hit',within:'Very Close'}}],
 ['Severed Dragon Claw',{stats:['Instinct','Melee','d10+11','physical'],feature:'Destructive',areaStress:{trigger:'hit',within:'Very Close'}}],
 ["Demon's Edge",{stats:['Presence','Melee','d8+10','magic'],feature:'Disturbing',areaStress:{trigger:'defeat',within:'Close'}}],
 // SRD 2.0 pp. 52, 62, 65: temporary condition riders, using actual damage.
 ['Rime Scepter',{stats:['Knowledge','Close','d8+6','magic'],feature:'Freezing',targetCondition:{name:'Restrained',minimumHp:2}}],
 ["Adder's Fang",{stats:['Finesse','Melee','d8+9','magic'],feature:'Venomous',targetCondition:{name:'Vulnerable',minimumSeverity:2}}],
 // SRD 2.0 pp. 50, 65: Painful, mandatory Stress after a successful attack.
 ['Bloodstaff',{stats:['Instinct','Far','d20+7','magic'],feature:'Painful',successStress:1}],
 // SRD 2.0 p. 69: Inverted grants Hope on a weapon attack rolled with Fear, even on a miss.
 // SRD pp. 50,68: Draining is a paid hit imposing Stress, with recovery only on an actual Stress mark.
 ['Soul Chain',{stats:['Presence','Very Close','d6+5','magic'],feature:'Draining',successDrain:{targetResource:'stress',recovery:'stress',amount:1,hopeCost:1}}],
 ['Void Needle',{stats:['Finesse','Melee','d4+6','physical'],feature:'Inverted',fearHope:1}],
 // SRD 2.0 p. 60: Invigorating on a successful attack rolls d4; a 4 clears one Stress.
 // SRD p. 65: Lifestealing rolls a d6 on success, then the owner chooses HP or Stress on a six.
 ['Siphoning Gauntlets',{stats:['Presence','Melee','d10+9','magic'],feature:'Lifestealing',successRecoveryChoice:{resources:['hp','stress'],sides:6,face:6,amount:1}}],
 ['Enchanted Lute',{stats:['Presence','Close','d8+3','magic'],feature:'Invigorating',successRecovery:{resource:'stress',sides:4,face:4,amount:1}}],
 ['Scepter of Elias',{stats:['Presence','Far','d6+3','magic'],feature:'Invigorating',successRecovery:{resource:'stress',sides:4,face:4,amount:1}}],
 ['Fury Gem',{stats:['Instinct','Close','d8+3','magic'],feature:'Burning',stressPerMaximum:1}],
 ['Fusion Gloves',{stats:['Knowledge','Very Far','d6+9','magic'],feature:'Bonded',addLevel:true}],
 ['M\u00f6bius Orb',{stats:['Knowledge','Melee','d8+6','magic'],feature:'Recursive',repeatMaximum:true}],
 ['Collapsible Baton',{stats:['Strength','Melee','d8','physical'],feature:'Nonlethal',replaceHpWithStress:true}],
 ['Tactical Baton',{stats:['Agility','Melee','d8','physical'],feature:'Nonlethal',replaceHpWithStress:true}],
 ['Breach Shotgun',{stats:['Strength','Close','d12+5','physical'],feature:'Powerful',extraDamageDie:true}],
 ['Blackblood Tendril',{stats:['Instinct','Close','d6+8','magic'],feature:'Poisonous',stressOnFearDamage:true}]
]);
export function sourceWeaponDamageRule(weapon){
 const rule=damageRules.get(weapon?.name);
 if(!rule||hash([weapon.trait,weapon.range,weapon.damage,weapon.damageType])!==hash(rule.stats))return null;
 const {stats,...terms}=rule;return structuredClone(terms);
}
// SRD pp. 55,69: an equipped Inverted weapon grants Hope on a weapon attack,
// including when the equipped secondary is not the weapon used. No stacking.
export function equippedFearHope(sheet,weapon){
 if(weapon.name.startsWith('Unarmed ('))return null;
 const sources=sheetWeapons(sheet).filter(w=>sourceWeaponDamageRule(w)?.fearHope);
 if(sources.length>1)throw Error('Unique equipped Fear-triggered Hope source required');
 return sources.length?{amount:sourceWeaponDamageRule(sources[0]).fearHope,weaponHash:hash(sources[0])}:null;
}
/** SRD 2.0 p. 50: weapon damage dice equal Proficiency; a critical adds the dice maximum.
 * Powerful/Massive roll one extra die and drop the lowest; Brutal adds a die
 * per maximum die; Serrated counts a 1 as 8; Sharpwing adds Agility.
 * Devastating (paid before the roll) uses a d20 as the damage die. */
// SRD 2.0 p. 50: Proficiency, critical damage; p. 51: damage sources. Printed weapon-specific modifiers: pp. 56-69.
// SRD pp. 50-51, 92; Veiled City AGENTS.md PvP: shared source-qualified
// damage arithmetic; hold target riders until their PC defense mapping exists.
export function peerWeaponSupported(weapon){
 const rule=sourceWeaponDamageRule(weapon);
 // SRD pp. 62, 65: conditions use the actual affected PC damage receipt.
 return !rule?.areaStress&&!rule?.areaHp&&!rule?.areaReaction;
}
// SRD pp. 50, 58-60, 67, 69; Modern Equipment: Tactical Baton.
// One shared rider descriptor and ordered compulsory Stress batches for PC
// and NPC targets. Values derive from the committed weapon damage, not prose.
// SRD pp. 50,56-65,72,92: select the already-bound defense, never the
// more favorable defense or a new owner/model-supplied defense value.
export function peerHitDefenses(hit){
 // SRD pp. 56-68,92: use the selected source-qualified alternate mode's damage type.
 const t=hit?.peerTarget,weapon=hit?.request?.alternate?alternateWeaponProfile(hit.weapon):hit?.weapon,choices=sourceWeaponDamageRule(weapon)?.damageTypeChoices;
 if(!t||!weapon)throw Error('Exact peer target required');
 if(!choices){if(!t.defenses||t.defensesByType||hit.damageType!==(hit.conversion?.damageType??weapon.damageType))throw Error('Exact single-type peer defense required');return t.defenses;}
 if(t.defenses||Object.keys(t.defensesByType??{}).sort().join(',')!==[...choices].sort().join(',')||!choices.includes(hit.damageType)||hit.damageTypeSelection?.damageType!==hit.damageType||!t.defensesByType[hit.damageType])throw Error('Exact selected peer damage defense required');
 return t.defensesByType[hit.damageType];
}
export function weaponTargetRiders(weapon,damage,duality,{paidDrain=false}={}){
 // SRD pp. 50,68; Veiled City PvP override: Draining still imposes Stress
 // when paid, but the attacker cannot recover resources from peer combat.
 const rule=sourceWeaponDamageRule(weapon),features=weapon.features??[];
 if(paidDrain&&!rule?.successDrain)throw Error('Exact paid target Stress source required');
 // SRD pp. 50,68,92: paid Draining occurs on hit before damage, not in the post-damage Stress batch.
 const preDamageStress=paidDrain?rule.successDrain.amount:0;
 const stressOnHit=Number(features.includes('Scary'))+(damage.imposedStress??0);
 if(!Number.isSafeInteger(stressOnHit)||stressOnHit<0||stressOnHit>1000||rule?.stressOnFearDamage&&!['Hope','Fear','Critical'].includes(duality))throw Error('Exact weapon rider roll required');
 const deadly=features.includes('Deadly'),nonlethal=rule?.replaceHpWithStress===true,poisonous=rule?.stressOnFearDamage===true&&duality==='Fear';
 return deadly||nonlethal||poisonous||stressOnHit||preDamageStress?{deadly,nonlethal,poisonous,stressOnHit,...(preDamageStress?{preDamageStress}:{})}:null;
}
export function pcWeaponDamage(weapon,proficiency,critical,rng,{agility=0,level,devastating=false}={}){
 // SRD pp. 50,53,84: temporary Proficiency can exceed permanent progression.
 // diceSpec enforces the existing native dice-processing bound, not a rules cap.
 if(!Number.isSafeInteger(proficiency)||proficiency<0||proficiency>50)throw Error('Native nonnegative damage dice count required');
 const printed=/^d(\d+)([+-]\d+)?$/.exec(weapon.damage);if(!printed)throw Error('Native weapon damage die required');
 const m=devastating?[printed[0],'20',printed[2]]:printed;
 const rule=sourceWeaponDamageRule(weapon);
 const has=f=>(weapon.features??[]).includes(f),extra=rule?.extraDamageDie||has('Powerful')||has('Massive')?1:0;
 // SRD pp. 50,81: at zero Proficiency the flat modifier is unchanged.
 const count=proficiency+extra,expression=count+'d'+m[1]+(m[2]??''),spec=diceSpec((count||1)+'d'+m[1]+(m[2]??'')),roll=count?parseDice(expression,rng):{dice:[],modifier:spec.mod};
 let dice=[...roll.dice];if(extra)dice.splice(dice.indexOf(Math.min(...dice)),1);
 const brutalDice=has('Brutal')?dice.filter(v=>v===spec.sides).map(()=>parseDice('1d'+spec.sides,rng).dice[0]):[];
 dice=[...dice,...brutalDice];
 const repeated=[];
 if(rule?.repeatMaximum){
  // Operational hold, not a rules cap; no automatic redraw after a claim.
  for(let i=0;i<dice.length;i++)if(dice[i]===spec.sides){
   if(repeated.length>=1000)throw Error('Recursive damage requires entropy reconciliation');
   const face=parseDice('1d'+spec.sides,rng).dice[0];repeated.push(face);dice.push(face);
  }
 }
 if(rule?.addLevel&&(!Number.isSafeInteger(level)||level<1||level>10))throw Error('Verified character level required for Bonded damage');
 const counted=has('Serrated')?dice.map(v=>v===1?8:v):dice,sharpwing=has('Sharpwing')?agility:0;
 const bonus=critical?proficiency*spec.sides:0;
 const audit=extra||has('Brutal')||has('Serrated')||rule?.repeatMaximum?{rolled:[...roll.dice,...brutalDice,...repeated]}:{};
 const featureBonus=sharpwing+(rule?.addLevel?level:0);
 const imposedStress=rule?.stressPerMaximum?dice.filter(v=>v===spec.sides).length*rule.stressPerMaximum:0;
 return {expression,...audit,dice:counted,modifier:roll.modifier,...(featureBonus?{featureBonus}:{}),...(imposedStress?{imposedStress}:{}),criticalBonus:bonus,total:counted.reduce((a,b)=>a+b,0)+roll.modifier+featureBonus+bonus};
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
// SRD 2.0 p. 50: damage thresholds; pp. 93-94: adversary HP and Minion defeat.
export function npcHpMarks(thresholds,damage,hpRemaining,features=[]){
 if(!Number.isSafeInteger(damage)||!Number.isSafeInteger(hpRemaining)||hpRemaining<0)throw Error('Verified native NPC damage and remaining HP required');
 const t=damageThresholds(thresholds);
 if(damage<=0)return 0;
 if(!t)return hpRemaining;
 return addSevereHp(damageSeverityMarks(damage,weaponMajorThreshold(t.major,features),t.severe),features.includes('Deadly'));
}

// SRD pp. 50, 52, 62, 65: condition triggers use the committed damage outcome,
// not the raw dice, and never substitute a condition for the damage.
// SRD pp. 64, 67: Grappling and Entangling reuse paid-hit temporary conditions.
// SRD pp. 50-51,66-69: Proficiency adds a damage die, not the flat
// modifier. Follow-Up explicitly follows success; Charged may be elected
// when resolving successful primary weapon damage (p. 51 Tusks example).
// The owner confirms one conditional payment. No extra action or roll.
export function paidWeaponProficiency(sheet,weapon,band){
 const inventory=sheet?.inventory??[];
 // SRD pp. 50-51,65,84: Greedy purchases +1 Proficiency for damage, not the attack roll.
 const entry=sourceWeaponEntry(weapon.name);
 if(entry?.features?.includes('Greedy')&&sourceWeaponMatches(entry,weapon))return {feature:'Greedy',resource:'gold',amount:1,proficiency:1,source:weapon};
 // SRD pp. 55-56,66-69: secondary bonuses require a free hand.
 if(entry?.hands===2||entry?.weapon_slot==='secondary')return null;
 if(!weapon.itemHash||!inventory.some(v=>v?.equipped===true&&v.weapon_slot==='primary'&&hash(v)===weapon.itemHash))return null;
 const profiles=sheetWeapons(sheet).filter(w=>{
  if(!w.itemHash||!inventory.some(v=>v?.equipped===true&&v.weapon_slot==='secondary'&&hash(v)===w.itemHash))return false;
  const prefixes=['','Improved ','Advanced ','Legendary '],index=prefixes.findIndex(prefix=>w.name===prefix+'Hatchet');
  return index>=0&&band==='Melee'&&hash([w.trait,w.range,w.damage,w.damageType])===hash(['Agility','Melee',index?'d8+'+index*2:'d8','physical'])||
    w.name==='Powered Gauntlet'&&hash([w.trait,w.range,w.damage,w.damageType])===hash(['Knowledge','Close','d6+4','physical']);
 });
 if(profiles.length!==1)return null;
 const source=profiles[0];
 return {feature:source.name==='Powered Gauntlet'?'Charged':'Follow-Up',amount:1,proficiency:1,source};
}
// SRD 2.0 p. 67: a printed secondary can add a temporary condition
// on the primary weapon's successful hit after the owner's Hope choice.
function entanglingDescriptor(entry,weapon){
 if(entry?.weapon_slot!=='secondary'||!sourceWeaponMatches(entry,weapon))return null;
 const rule=equipmentOperationDescriptor(entry,'weapon_paid_modifier','Entangling');
 if(!exact(rule,'amount,condition,feature,kind,resource,scope,trigger,within')||
  rule.resource!=='hope'||rule.amount!==1||rule.scope!=='primary_attack'||rule.trigger!=='hit'||
  rule.within!=='Very Close'||rule.condition!=='Vulnerable')return null;
 return rule;
}

export function paidWeaponCondition(sheet,weapon,band){
 const rope=weaponForcedMovementRule(weapon);
 if(rope?.feature==='Grappling')return {feature:'Grappling',name:'Restrained',amount:1,source:weapon};
 if(RANGE_BANDS.indexOf(band)<0||RANGE_BANDS.indexOf(band)>RANGE_BANDS.indexOf('Very Close'))return null;
 // SRD pp. 55-56,67: the secondary condition rider needs a free hand.
 const primary=sourceWeaponEntry(weapon.name);
 if(primary?.hands===2||primary?.weapon_slot==='secondary')return null;
 const inv=sheet?.inventory??[];
 if(!weapon.itemHash||!inv.some(v=>v?.equipped===true&&v.weapon_slot==='primary'&&hash(v)===weapon.itemHash))return null;
 const sources=sheetWeapons(sheet).flatMap(source=>{
  if(!source.itemHash)return [];
  const entry=sourceWeaponEntry(source.name),rule=entanglingDescriptor(entry,source);
  if(!rule)return [];
  const item=inv.find(v=>v?.equipped===true&&v.weapon_slot==='secondary'&&hash(v)===source.itemHash);
  if(!id(item?.id)||item.storage||item.disposition||inv.filter(v=>v?.id===item.id).length!==1||
   ['page','house'].some(key=>Object.hasOwn(item,key)&&item[key]!==entry[key]))return [];
  return [{feature:rule.feature,name:rule.condition,amount:rule.amount,source}];
 });
 return sources.length===1?sources[0]:null;
}
export function paidConditionSourceValid(request,rule){
 if(!rule||rule.amount!==1||hash(request.successCondition)!==hash(rule))return false;
 if(rule.feature==='Grappling')return rule.name==='Restrained'&&hash(rule.source)===hash(request.weapon)&&weaponForcedMovementRule(rule.source)?.feature==='Grappling';
 if(rule.feature!=='Entangling'||rule.name!=='Vulnerable'||!rule.source?.itemHash)return false;
 if(entanglingDescriptor(sourceWeaponEntry(rule.source.name),rule.source))return true;
 // Historical requests already bind this exact paid source in their
 // immutable request and claim. This check cannot admit a new offer.
 return rule.source.name==='Razor Wire'&&hash([rule.source.trait,rule.source.range,rule.source.damage,rule.source.damageType])===hash(['Finesse','Very Close','d6+3','physical']);
}
export function weaponTargetCondition(weapon,{marks,thresholds,appliedDamage,defeated,finalSeverity},paidCondition=null){
 if(paidCondition)return defeated?null:paidCondition.name;
 const rule=sourceWeaponDamageRule(weapon)?.targetCondition;
 if(!rule||defeated||!Number.isSafeInteger(marks)||marks<0||!Number.isSafeInteger(appliedDamage)||appliedDamage<=0)return null;
 if(rule.minimumHp!==undefined&&marks<rule.minimumHp)return null;
 if(rule.minimumSeverity!==undefined&&(Number.isSafeInteger(finalSeverity)?finalSeverity<rule.minimumSeverity:!damageThresholds(thresholds)||npcHpMarks(thresholds,appliedDamage,1,weapon.features)<rule.minimumSeverity))return null;
 return rule.name;
}
// SRD pp. 64,94; see Crawler/Rat/Lackey Minion (3), p. 95 onward.
// "within range the attack would succeed against": use the actual attack's
// selected reach and total, not a hypothetical second attack or second odds
// roll. An extension to Close includes Melee and Very Close. An ordinary
// Melee attack cannot silently extend to Very Far.
export function minionOverflowReach(weapon,attackBand,candidateBand,{thrownRange=null,passiveReach=null}={}){
 const chosen=weaponRangeTerms(weapon,attackBand,{thrownRange,passiveReach}),candidate=RANGE_BANDS.indexOf(candidateBand);
 if(!chosen.reachable||candidate<0)return false;
 const base=RANGE_BANDS.indexOf(thrownRange??weapon.range);
 const limit=chosen.extending?base-chosen.extending:chosen.odds==='disadvantage'?RANGE_BANDS.indexOf(weaponUseProfile(weapon).extendedRange):Math.max(base,thrownRange?-1:RANGE_BANDS.indexOf(passiveReach?.range));
 return candidate<=limit;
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

// SRD p. 94: Minion overflow uses the successful attack's reach and current
// entitled contacts, independent of whether the attack is a weapon or spell.
export function attackMinionOverflowCandidates(r,o,main,{encounter,describeAttackTargets,inspectAttackTarget,reachable,projectedRanges=[]}){
  if(main.peerTarget)return null;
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
   if(!direct.some(t=>minionOverflowStep(t.profile)&&reachable(t,range.band)))continue;
   const defense=readTargetDefenseDifficulty(npc,{...o,encounter});
   if(npc.hp.max!==1||damageThresholds(profile.template.thresholds)!==null)throw Error('Exact Minion defenses required');
   candidates.push({npcId,npc,profile,range,defense,contact,label:contact.label});
  }
  if(direct.some(v=>!observed.has(v.npcId)))throw Error('Current observed Minion attack targets required');
  candidates.sort((first,second)=>RANGE_BANDS.indexOf(first.range.band)-RANGE_BANDS.indexOf(second.range.band));
  return {steps,candidates};
 }
// SRD p. 94: only the original roll and damage determine extra defeats.
export function selectMinionOverflow(candidates,{step,damage,critical,total,reachable=()=>true,used=new Set()}){
 const count=step?Math.floor(damage/step):0;
 return candidates.filter(v=>!used.has(v.npcId)&&(critical||total>=v.defense.difficulty)&&reachable(v)).slice(0,count);
}
/** A PC attack uses native target, range, weapon and Difficulty evidence.
 * Its damage draw is claimed once before settlement. */
export function createPcAttack({db,tx,readRecoveredPlanModifier=()=>null,encounter,weaponCoatings,goldWallet,readPcLife,inspectAttackTarget,inspectPcTarget,inspectPcTargetAfterApproach,describeAttackTargets,readNativeNpcConditionWindow,readNativePcReactionConditionWindow,recordAttackConditions,verifyAttackConditions,readReviewChoice,readReviewNotice,readOriginalRoll}){
 const effectKey=q=>'pc-attack:'+hash(q),claimKey=q=>'pc-attack-damage-claim:'+hash(q),resourceKey=a=>'npc-resources:'+hash(a);
 const read=(c,k)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,k));
 const limited=createLimitedEquipmentUse(db);
 // SRD pp. 50,56-65,92: reuse the existing paid cohort and single-target
 // native defense capture. The allowPeer branch is inspection-only until
 // mixed parent settlement and independent defender children are implemented.
 function qualifyCohort(r,o,q,projectedRanges=[],allowPeer=false,reviews=null,recovery=null){
  const variable=Object.hasOwn(r,'additionalTargets');
  const equipped=exact(r.weapon,'damage,damageType,features,itemHash,name,range,trait')&&/^[a-f0-9]{64}$/.test(r.weapon.itemHash);
   const {additionalTarget,additionalTargets,primaryTargetRef,...primary}=r,c=r.campaignId,s=r.sceneId;
   const targets=variable?additionalTargets:[additionalTarget],rule=variable?extraTargetWeaponRule(r.weapon):pairedWeaponRule(r.weapon);
   const aggregatePayment=readAggregatePeerPreAttackPayment(r);
   if(aggregatePayment?.deathRef&&!recovery)throw Error('Aggregate peer pre-attack death interruption requires fresh adjudication');
   if(aggregatePayment&&(!allowPeer||reviews))throw Error('Exact paid aggregate attack required');
   // Preserve the exact sheet-weapon rejection for a stale or unowned Quick
   // request, before target checks or any voluntary resource payment.
   if(rule?.feature==='Quick'&&!hasQuick(r.weapon,o.readActorSnapshot(c,r.actorId)?.data??null))throw Error('Exact sheet weapon required');
   const secondTargetRange=rule?.secondTargetRange;
   if(!rule||Object.hasOwn(r,'devastating')||Object.hasOwn(r,'alternate')||
    (variable?(Object.hasOwn(r,'additionalTarget')||r.thrown):secondTargetRange&&!equipped)||
    !Array.isArray(targets)||targets.length>12||
    (targets.length?Object.hasOwn(r,'primaryTargetRef'):!rule.includesPrimary||!id(primaryTargetRef)))throw Error('Exact printed paid attack terms required');
   const targetKeys=secondTargetRange?'expectedRangeHash,npcId,pairHash,primaryRef,targetRef':'expectedRangeHash,npcId,primaryRef,targetRef';
   if(targets.some(t=>!exact(t,targetKeys)||!id(t.npcId)||t.npcId===r.npcId||t.primaryRef!==targets[0].primaryRef)||
    new Set(targets.map(t=>t.npcId)).size!==targets.length)throw Error('Exact printed weapon and distinct additional target required');
   const source=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision);
   // The source-qualified contact readers, not a caller's target type, decide
   // which defense family applies. Keep the existing NPC-only path intact.
   const inspectContact=(actorId,ref)=>{
    if(!allowPeer)return {contact:inspectAttackTarget(source,ref,o),peer:false};
    const actor=o.readActor(c,actorId);
    if(actor?.kind==='pc'){
     if(!inspectPcTarget||secondTargetRange)throw Error('Peer paired-range defense requires native qualification');
     return {contact:inspectPcTarget(source,ref,o),peer:true};
    }
    if(actor?.kind!=='npc')throw Error('Exact current cohort target type required');
    return {contact:inspectAttackTarget(source,ref,o),peer:false};
   };
   const primaryRef=targets[0]?.primaryRef??primaryTargetRef;
   const {contact:first,peer:firstPeer}=inspectContact(r.npcId,primaryRef);
   if(allowPeer&&(firstPeer?primary.peerTargetRef!==primaryRef:Object.hasOwn(primary,'peerTargetRef')))throw Error('Exact primary cohort contact type required');
   if(!o.sourceAuthority.revalidate(source)||first.targetActorId!==r.npcId)throw Error('Primary attack target must remain known and targetable');
   if(!readCost(c,q)){const state=readPcLife(c,r.actorId),payment=attackPreRollPayment(r);if(payment.resource==='hope')pcEffectResource({resources:{hope:state.hope.hope,hope_max:state.hope.cap}},'hope',-payment.amount);else nativeResourcePlan(state.life.stress,payment.amount);}
   // Only the native review reader supplies this collector. Execution
   // never bypasses an unpaid optional defense.
   const targetFrame=(request,index,fromFirst=false)=>{
    const frame=qualify(request,o,q,fromFirst,projectedRanges,null,reviews?aggregatePreAttackReview:null,aggregatePayment?{parent:aggregatePayment,index,recovery}:null);
    if(!reviews||!frame.preAttackReview)return frame;
    const {preAttackReview:review,...rest}=frame;
    reviews.push({...review,targetIndex:index,parentRequestHash:hash(r)});
    return rest;
   };
   const original=targetFrame(primary,0);
   const {peerTargetRef:ignoredPeer,...secondaryBase}=primary;
   const others=targets.map((t,index)=>{
    const {contact:target,peer}=inspectContact(t.npcId,t.targetRef);
    if(target.targetActorId!==t.npcId)throw Error('Additional attack target must remain known and targetable');
    if(secondTargetRange){
     const pair=encounter.inspectEncounterRange(c,s,r.npcId,t.npcId,o);
     if(hash(pair)!==t.pairHash||RANGE_BANDS.indexOf(pair.band)>RANGE_BANDS.indexOf(secondTargetRange))
      throw Error('Second target must remain within '+secondTargetRange+' of the first');
    }
    return {...targetFrame({...secondaryBase,npcId:t.npcId,expectedRangeHash:t.expectedRangeHash,...(peer?{peerTargetRef:t.targetRef}:{})},index+1,!!secondTargetRange),label:target.label,...(allowPeer?{contactHash:hash(target)}:{})};
   });
   return {...original,targets:[{...original,label:first.label,...(allowPeer?{contactHash:hash(first)}:{})},...others],...(rule.halfDamage?{groupDamageMode:'half'}:{})};
 }
 // Internal coordinator handoff; NOT exported through actionStore or registered
 // dispatch. This reports a held capture, never an executable preview.
 function inspectAttackCohort(r,o,qualified=null){
  if(!r||typeof r!=='object'||(!Object.hasOwn(r,'additionalTarget')&&!Object.hasOwn(r,'additionalTargets')))throw Error('Exact paid cohort inspection required');
  const allowed=new Set(['actorId','campaignId','expectedRangeHash','gmSourceRef','gmSourceRevision','npcId','resolution','sceneId','sourceRef','sourceRevision','weapon','peerTargetRef','additionalTarget','additionalTargets','primaryTargetRef','thrown']);
  if(Object.keys(r).some(k=>!allowed.has(k)))throw Error('Closed paid cohort inspection required');
  const frame=qualified??qualifyCohort(r,o,null,[],true),targets=frame.targets.map(t=>({
   actorId:t.npcId,kind:t.peerTarget?'pc':'npc',difficulty:t.defense.difficulty,
   rangeHash:hash(t.range),contactHash:t.contactHash,evidenceHash:hash(t)
  }));
  const requestHash=hash(r),payment=attackPreRollPayment(r);
  // Internal inspection only: retain each exact PC defense capture for a
  // multi-owner proposal. The target evidenceHash already binds the entire
  // qualified frame, including the defense terms. Do not expose these private
  // terms through the discovery or model-facing preview.
  const peers=frame.targets.flatMap((t,targetIndex)=>t.peerTarget?[Object.freeze({actorId:t.npcId,targetIndex,evidenceHash:targets[targetIndex].evidenceHash,termsHash:hash(t.peerTarget),terms:Object.freeze(structuredClone(t.peerTarget))})]:[]);
  const aggregate=peers.length>1?{peerDefenders:Object.freeze(peers),settlementHold:'aggregate_peer_defense'}:{};
  return Object.freeze({...aggregate,status:'held',effectsCommitted:false,executionAuthority:false,requestHash,cohortHash:hash([requestHash,targets,payment,frame.groupDamageMode??null]),containsPeer:targets.some(t=>t.kind==='pc'),targets:Object.freeze(targets.map(Object.freeze)),payment:Object.freeze(payment),...(frame.groupDamageMode?{groupDamageMode:frame.groupDamageMode}:{})});
 }
 // Owner ruling 2026-12-05 (Option A), Agency-Preserving section 4:
 // mixed target type is native contact authority, not a primary-target flag.
 // The first bounded parent uses one existing incoming defender receipt.
 function qualifyMixedCohort(r,o,q=null,reviews=null,recovery=null){
  const variable=Object.hasOwn(r??{},'additionalTargets'),paired=Object.hasOwn(r??{},'additionalTarget');
  if(!variable&&!paired)return null;
  const additional=variable?r.additionalTargets:[r.additionalTarget];
  if(!Array.isArray(additional)||!additional.every(t=>id(t?.npcId)))throw Error('Exact paid cohort targets required');
  if(![r.npcId,...additional.map(t=>t.npcId)].some(a=>o.readActor(r.campaignId,a)?.kind==='pc'))return null;
  // SRD pp. 56,62,64-65: Quick and Bouncing share the native attack,
  // but the printed Bouncing profile determines the exact Stress count.
  const rule=variable?extraTargetWeaponRule(r.weapon):pairedWeaponRule(r.weapon);
  if(r.thrown||variable&&paired||rule?.feature!==(variable?'Bouncing':'Quick'))throw Error('Mixed cohort awaits its native settlement family');
  const frame=qualifyCohort(r,o,q,[],true,reviews,recovery),captured=inspectAttackCohort(r,o,frame),{settlementHold,peerDefenders,...base}=captured;
  // Two-PC Quick uses the same immutable roster but never forwards private
  // defense terms in preview. One possible retaliator has no attacker-side ordering conflict;
  // multiple retaliators await explicit ordering authority.
  const aggregate=!!peerDefenders;
  if(!captured.containsPeer||captured.targets.length!==(variable?additional.length+1:2))throw Error('Exact hostile attack cohort required');
  if(aggregate){
   if(new Set(peerDefenders.map(d=>d.terms.ownerUserId)).size!==peerDefenders.length)throw Error('Independent aggregate owners required');
   const retaliators=peerDefenders.filter(d=>d.terms.hpMarkStress);
   if(retaliators.length>1)throw Error('Multiple aggregate retaliators require native ordering');
  }
  const proof={...base,status:'qualified',...(aggregate?{peerDefenders:peerDefenders.map(({terms,...d})=>d)}:{})};
  // Other damage compositions remain held rather than silently dropping a
  // per-target rider, conversion, or damage contribution.
  if(frame.targets.some(t=>sourceWeaponDamageRule(t.weapon)||t.coating||t.conversion||t.slotDamage||t.meleeDamageDie||t.attackMaterial||t.weaponManifestation))throw Error('Mixed target damage composition requires native qualification');
  return {frame,proof};
 }
 // Private, read-only recovery inspection. No execution options or ordinary
 // preview can supply the recovery context. The action-store caller proves
 // the exact death outcome and recovered frame before invoking this port.
 function inspectRecoveredAggregatePeerCohort(r,o,recovery){
  const paid=readAggregatePeerPreAttackPayment(r),entry=paid?.entries.find(e=>e.deathRef===paid.deathRef);
  if(!paid?.deathRef||!entry||recovery?.paymentHash!==hash(paid)||recovery.deathRef!==paid.deathRef||recovery.actorId!==entry.review.terms.actorId)throw Error('Exact recovered aggregate payment required');
  const v=qualifyMixedCohort(r,o,null,null,recovery);
  if(!v||v.proof.targets.length!==paid.capture.cohort.targets.length||hash(v.proof.payment)!==hash(paid.capture.cohort.payment))throw Error('Exact original recovered cohort required');
  for(const [i,t] of v.proof.targets.entries()){
   const old=paid.capture.cohort.targets[i],e=paid.entries.find(e=>e.review.targetIndex===i);
   if(t.actorId!==old.actorId||t.kind!==old.kind||t.rangeHash!==old.rangeHash||t.contactHash!==old.contactHash||(!e&&t.evidenceHash!==old.evidenceHash)||e&&t.difficulty!==(e.deathRef?recovery.modifier.difficulty:e.modifier.difficulty))throw Error('Current original recovered cohort target changed');
  }
  return v.proof;
 }
 function previewMixedCohort(r,o,q=null){
  const inspect=()=>{const v=qualifyMixedCohort(r,o,q);return v?previewQualified(r,o,q,[],v.frame,v.proof):null;};
  // Only read-only cohort inspection participates. Cost, entropy and commit
  // paths continue to read their own current authority.
  return o.withActorReadScope&& (Object.hasOwn(r??{},'additionalTarget')||Object.hasOwn(r??{},'additionalTargets'))?o.withActorReadScope(inspect):inspect();
 }
 function mixedFrameForRequest(c,q,r,o){
  const b=read(c,'owner-action-binding:'+hash(q)),p=b&&read(c,b.planRef??'owner-action-plan:'+hash([c,b.sourceRef]));
  if(!p?.hostileCohort)return null;
  const v=qualifyMixedCohort(r,o,q);
  if(!v||b.planHash!==hash(p)||p.inputHash!==hash(p.input)||hash(p.input.effect.request)!==hash(r)||p.prospectiveRequest.id!==q||hash(v.proof)!==hash(p.hostileCohort))throw Error('Exact current native mixed cohort binding required');
  return v;
 }
 // A closure-private review mode cannot be requested through ordinary attack options.
 // It returns only non-executable private capture evidence, never a qualified attack.
 const preAttackReview=Symbol('peer pre-attack review');
 const aggregatePreAttackReview=Symbol('aggregate peer pre-attack review');
 // SRD pp. 47-50,53,56,62,64-65,67-68,73-74: one paid attack,
 // separate affected owners and printed defense sources. Held capture
 // only: no plan preparation or resource authority.
 function inspectAggregatePeerPreAttackDefense(r,o){
  const inspect=()=>inspectAggregatePeerPreAttackDefenseCurrent(r,o);
  return o.withActorReadScope?o.withActorReadScope(inspect):inspect();
 }
 function inspectAggregatePeerPreAttackDefenseCurrent(r,o){
  const allowed=new Set(['actorId','campaignId','expectedRangeHash','gmSourceRef','gmSourceRevision','npcId','resolution','sceneId','sourceRef','sourceRevision','weapon','peerTargetRef','additionalTarget','additionalTargets','primaryTargetRef']);
  if(!r||Object.keys(r).some(k=>!allowed.has(k))||!exact(r.weapon,'damage,damageType,features,itemHash,name,range,trait')||o.bundledMovementReceipt||
     read(r.campaignId,preAttackPaymentKey(r)))throw Error('Exact unpaid stationary aggregate defense review required');
  const pending=read(r.campaignId,'peer-pre-attack-draw:'+hash([r.campaignId,r.sourceRef]));
  if(pending&&(pending.kind!=='native_peer_preattack_cohort_draw'||pending.requestHash!==hash(r)))throw Error('Exact unpaid stationary aggregate defense review required');
  const capture=()=>{
   o.check();const reviews=[],v=qualifyMixedCohort(r,o,null,reviews);
   if(!v?.proof.peerDefenders||reviews.length<1)return null;
   // Attack-wide odds, multiple sources per actor and lethal payment
   // remain held. Capture only independent Evasion contributions.
   if(reviews.some(t=>!['evasion_armor_score','evasion_die'].includes(t.terms.preAttackDefense.kind)||t.paymentHold&&t.paymentHold!=='final_hp_requires_death_interruption')||
      reviews.filter(t=>t.paymentHold).length>1||reviews.some(t=>t.paymentHold)&&reviews.some(t=>t.terms.preAttackDefense.kind!=='evasion_armor_score'))throw Error('Aggregate pre-attack defense requires native ordering or death qualification');
   const cohort={...v.proof,status:'held'},requestHash=hash(r);
   return {kind:'native_peer_preattack_cohort_review',campaignId:r.campaignId,sceneId:r.sceneId,sourceRef:r.sourceRef,sourceRevision:r.sourceRevision,requestHash,cohort,
    reviews:reviews.map(t=>({...t,cohortHash:hash(cohort),scopeHash:hash([r.campaignId,r.sourceRef,requestHash,t.targetIndex,t.terms.actorId,t.terms.preAttackDefense.itemId,t.terms.preAttackDefense.itemHash])})),executionAuthority:false,effectsCommitted:false,publicationAuthority:false};
  };
  const first=capture();if(hash(capture())!==hash(first))throw Error('Aggregate peer pre-attack review changed');o.check();return first;
 }
 const preAttackPaymentKey=r=>'peer-pre-attack-payment:'+hash([r.campaignId,r.sourceRef]);
 // SRD pp.49-50,67-68,73-74: atomic cohort receipt, reusing the
 // singular payment and Evasion arithmetic. No new entropy or odds family.
 function readAggregatePeerPreAttackPayment(r){
  const row=read(r.campaignId,preAttackPaymentKey(r));
  if(row?.kind!=='native_peer_preattack_cohort_payment')return null;
  const v=row.capture,entries=row.entries;
  const fail=()=>{throw Error('Exact committed aggregate peer defense required');};
  if(row.id!==preAttackPaymentKey(r)||row.campaignId!==r.campaignId||row.requestHash!==hash(r)||row.effectsCommitted!==true||row.publicationAuthority!==false||
   row.captureHash!==hash(v)||!/^[a-f0-9]{64}$/.test(row.inputHash??'')||v?.kind!=='native_peer_preattack_cohort_review'||v.requestHash!==row.requestHash||v.campaignId!==r.campaignId||v.sceneId!==r.sceneId||v.sourceRef!==r.sourceRef||v.sourceRevision!==r.sourceRevision||v.executionAuthority!==false||v.effectsCommitted!==false||v.publicationAuthority!==false||
   v.cohort?.requestHash!==row.requestHash||v.cohort.status!=='held'||!v.cohort.peerDefenders||!Array.isArray(v.reviews)||!Array.isArray(entries)||entries.length!==v.reviews.length||!entries.length||
   new Set(entries.map(e=>e.review?.terms?.actorId)).size!==entries.length||new Set(entries.map(e=>e.choice?.id)).size!==entries.length)fail();
  const drawKey='peer-pre-attack-draw:'+hash([r.campaignId,r.sourceRef]),draw=read(r.campaignId,drawKey);
  const lethal=entries.filter(e=>e.choice?.decision===armorAttackDefenseDecision&&e.review?.paymentHold==='final_hp_requires_death_interruption');
  if(lethal.length>1||lethal.length&&(row.deathRef!=='peer-pre-attack-death:'+hash([r.campaignId,r.sourceRef])||!row.preparation||draw||entries.some(e=>e.review?.terms?.preAttackDefense?.kind!=='evasion_armor_score'))||!lethal.length&&Object.hasOwn(row,'deathRef'))fail();
  const dice=entries.filter(e=>e.choice?.decision===armorAttackDefenseDecision&&e.review?.terms?.preAttackDefense?.kind==='evasion_die');
  if(Boolean(draw)!==Boolean(dice.length))fail();
  const faces=dice.length?aggregatePeerArmorDiceFaces(draw,aggregatePeerArmorDiceClaim(r,row.inputHash,v,dice,row.preparation),true):[];
  for(let i=0;i<entries.length;i++){
   const e=entries[i],{review,choice,before,after,payment,modifier}=e,t=review?.terms;
   if(!t||hash(review)!==hash(v.reviews[i])||review.parentRequestHash!==row.requestHash||review.cohortHash!==hash(v.cohort)||review.scopeHash!==hash([r.campaignId,r.sourceRef,row.requestHash,review.targetIndex,t.actorId,t.preAttackDefense.itemId,t.preAttackDefense.itemHash])||
    v.cohort.targets[review.targetIndex]?.actorId!==t.actorId||v.cohort.targets[review.targetIndex]?.kind!=='pc'||(review.paymentHold!==null&&review.paymentHold!=='final_hp_requires_death_interruption')||review.termsHash!==hash(t)||review.frameHash!==hash(before)||
    choice?.kind!=='native_peer_preattack_choice'||choice.requestRef!=='peer-pre-attack:'+review.scopeHash||choice.reviewHash!==hash(review)||choice.termsHash!==review.termsHash||choice.campaignId!==r.campaignId||choice.sceneId!==r.sceneId||choice.actorId!==t.actorId||choice.ownerUserId!==t.ownerUserId||choice.controlRevision!==t.controlRevision||choice.effectsCommitted!==false||choice.executionAuthority!==false||!id(choice.id)||!id(choice.sourceRef)||!id(choice.sourceRevision)||!/^[a-f0-9]{64}$/.test(e.afterSheetHash??''))fail();
   if(lethal.includes(e)){
    const expected=peerArmorDeathPayment(t,before),ref=row.deathRef,cause=read(r.campaignId,'incoming-damage:'+ref),eligible=read(r.campaignId,'incoming-death:'+ref);
    const expectedCause={id:'incoming-damage:'+ref,kind:'imposed_stress_overflow',peerPreparationRef:row.id,attack:{id:ref,campaignId:r.campaignId,sceneId:r.sceneId,actorId:t.actorId,ownerUserId:choice.ownerUserId,controlRevision:choice.controlRevision,sourceRef:choice.sourceRef,sourceRevision:choice.sourceRevision},before:before.defenses,after:after.defenses,outcome:{hpMarks:1,deathChoiceRequired:true,effectsCommitted:true}};
    if(review.paymentHash!==null||e.deathRef!==ref||e.causeHash!==hash(cause)||hash(cause)!==hash(expectedCause)||hash(payment)!==hash(expected)||hash(after)!==hash(expected.markEffects.after)||modifier!==null||Object.hasOwn(e,'drawRef')||Object.hasOwn(e,'drawHash')||eligible?.causeRef!==cause.id||eligible.actorId!==t.actorId||eligible.ownerUserId!==t.ownerUserId||eligible.controlRevision!==t.controlRevision||eligible.sourceRef!==choice.sourceRef||eligible.sourceRevision!==choice.sourceRevision)fail();
    continue;
   }
   if(Object.hasOwn(e,'deathRef')||Object.hasOwn(e,'causeHash'))fail();
   let face;
   if(choice.decision===armorAttackDefenseDecision){
    if(!['evasion_armor_score','evasion_die'].includes(t.preAttackDefense.kind))fail();
    if(t.preAttackDefense.kind==='evasion_die'){
     if(!draw||e.drawRef!==drawKey||e.drawHash!==hash(draw))fail();
     face=faces[dice.indexOf(e)];
    }
    verifyPeerArmorAttackPayment(t,before,payment);
    if(hash(payment)!==review.paymentHash||hash(after)!==hash(payment.markEffects?.after??{...before,defenses:payment.after}))fail();
   }else if(choice.decision!=='confirm_base_defenses'||payment!==null||hash(after)!==hash(before))fail();
   if(face===undefined&&(Object.hasOwn(e,'drawRef')||Object.hasOwn(e,'drawHash')))fail();
   if(hash(modifier)!==hash(peerAttackDefenseRollTerms({evasion:t.evasion,advantage:0,disadvantage:0,preAttackDefense:t.preAttackDefense},choice.decision,face)))fail();
  }
  return row;
 }
 function readPeerPreAttackPayment(r){
  const row=read(r.campaignId,preAttackPaymentKey(r));if(!row)return null;
  if(row.kind==='native_peer_preattack_cohort_payment'){readAggregatePeerPreAttackPayment(r);return null;}
  const {review,choice,before,after,payment,modifier}=row,t=review?.terms;
  if(row.kind!=='native_peer_preattack_payment'||row.id!==preAttackPaymentKey(r)||row.campaignId!==r.campaignId||row.requestHash!==hash(r)||review?.requestHash!==row.requestHash||row.reviewHash!==hash(review)||review.termsHash!==hash(t)||review.frameHash!==hash(before)||choice?.reviewHash!==row.reviewHash||choice.termsHash!==review.termsHash||choice.kind!=='native_peer_preattack_choice'||choice.campaignId!==r.campaignId||choice.sceneId!==r.sceneId||choice.actorId!==r.npcId||choice.ownerUserId!==t.ownerUserId||choice.controlRevision!==t.controlRevision||choice.effectsCommitted!==false||choice.executionAuthority!==false||row.effectsCommitted!==true||row.publicationAuthority!==false)throw Error('Exact peer pre-attack payment ancestry required');
  const paid=choice.decision===armorAttackDefenseDecision;
  if(row.deathRef){
   const expected=peerArmorDeathPayment(t,before),ref='peer-pre-attack-death:'+hash([r.campaignId,r.sourceRef]),cause=read(r.campaignId,'incoming-damage:'+ref),eligible=read(r.campaignId,'incoming-death:'+ref);
   if(!paid||review.paymentHold!=='final_hp_requires_death_interruption'||review.paymentHash!==null||row.deathRef!==ref||row.modifier!==null||!row.preparation||hash(payment)!==hash(expected)||hash(after)!==hash(expected.markEffects.after)||row.causeHash!==hash(cause)||cause?.kind!=='imposed_stress_overflow'||cause?.peerPreparationRef!==row.id||cause?.attack?.sourceRef!==choice.sourceRef||cause?.attack?.sourceRevision!==choice.sourceRevision||cause?.attack?.actorId!==t.actorId||cause?.attack?.ownerUserId!==t.ownerUserId||hash(cause.before)!==hash(before.defenses)||hash(cause.after)!==hash(after.defenses)||cause.outcome?.deathChoiceRequired!==true||cause.outcome?.hpMarks!==1||cause.outcome?.effectsCommitted!==true||eligible?.causeRef!==cause.id||eligible.actorId!==t.actorId||eligible.ownerUserId!==t.ownerUserId||eligible.controlRevision!==t.controlRevision||read(r.campaignId,'peer-pre-attack-draw:'+hash([r.campaignId,r.sourceRef])))throw Error('Exact committed lethal peer Armor payment required');
   return row;
  }
  if(!paid&&choice.decision!=='confirm_base_defenses'||paid&&review.paymentHold)throw Error('Exact peer defense required');
  if(paid){
   verifyPeerArmorAttackPayment(t,before,payment);
   if(hash(payment)!==review.paymentHash||hash(after)!==hash(payment.markEffects?.after??{...before,defenses:payment.after}))throw Error('Exact committed peer Armor frame required');
  }else if(payment!==null||hash(after)!==hash(before))throw Error('Declined peer defense cannot spend resources');
  let face;
  const drawKey='peer-pre-attack-draw:'+hash([r.campaignId,r.sourceRef]),draw=read(r.campaignId,drawKey);
  if(paid&&t.preAttackDefense.kind==='evasion_die'){
   if(row.drawRef!==drawKey||!draw||row.drawHash!==hash(draw)||draw.id!==drawKey||draw.kind!=='native_peer_preattack_draw'||draw.campaignId!==r.campaignId||draw.requestHash!==hash(r)||draw.reviewHash!==row.reviewHash||draw.choiceHash!==hash(choice)||draw.paymentHash!==hash(payment)||draw.sides!==4||draw.status!=='recorded'||draw.effectsCommitted!==true||row.drawInputHash!==draw.inputHash||!/^[a-f0-9]{64}$/.test(draw.inputHash))throw Error('Exact recorded peer pre-attack die required');
   face=draw.face;
  }else if(draw||Object.hasOwn(row,'drawRef')||Object.hasOwn(row,'drawHash')||Object.hasOwn(row,'drawInputHash'))throw Error('Unexpected peer pre-attack entropy');
  if(hash(modifier)!==hash(peerAttackDefenseRollTerms({evasion:t.evasion,advantage:0,disadvantage:0,preAttackDefense:t.preAttackDefense},choice.decision,face)))throw Error('Exact peer defense modifier required');
  return row;
 }
 function currentPeerPreAttackPayment(r,o,context,aggregateRow=undefined){
  const row=aggregateRow===undefined?readPeerPreAttackPayment(r):aggregateRow;if(!row)return null;
  if(row.review.requestHash!==hash(r))throw Error('Exact affected aggregate target request required');
  const {review,choice}=row,{target,life,contact,range}=context,scene=o.readScene(r.campaignId,r.sceneId),source=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision),event=o.sourceAuthority.eventForReference(source.id);
  if(hash(life)!==hash(row.after)||hash(target)!==row.afterSheetHash||hash(contact)!==review.contactHash||hash(range)!==review.rangeHash||scene?.status!=='active'||(scene.authorityRevision??scene.revision)!==review.sceneRevision||(scene.participantRevisions?.[r.npcId]??scene.revision)!==review.attendanceRevision||
     source.campaign!==r.campaignId||source.scene!==r.sceneId||source.principal!==choice.ownerUserId||source.actors.length!==1||source.actors[0]!==r.npcId||source.recipients.length!==1||source.recipients[0]!==choice.ownerUserId||!o.sourceAuthority.revalidate(source)||event.messageId!==choice.id||o.readMessage(r.campaignId,event.messageId)?.origin!=='discord_component')throw Error('Current committed peer pre-attack defense required');
  return row;
 }
 function inspectPeerPreAttackDefense(r,o){
  if(!exact(r,'actorId,campaignId,expectedRangeHash,gmSourceRef,gmSourceRevision,npcId,peerTargetRef,resolution,sceneId,sourceRef,sourceRevision,weapon')||!exact(r.weapon,'damage,damageType,features,itemHash,name,range,trait')||o.bundledMovementReceipt)
   throw Error('Exact stationary singular peer pre-attack review required');
  o.check();
  const first=qualify(r,o,null,false,[],null,preAttackReview);
  o.check();
  if(hash(qualify(r,o,null,false,[],null,preAttackReview))!==hash(first))throw Error('Peer pre-attack review changed');
  o.check();
  return first;
 }
 function qualify(r,o,q=null,reachFromFirstTarget=false,projectedRanges=[],rangeActivation=null,review=null,aggregateContext=null){
  const capturing=review===preAttackReview||review===aggregatePreAttackReview;
  const parentPayment=id(r?.campaignId)&&id(r?.sourceRef)&&read(r.campaignId,preAttackPaymentKey(r));
  if(parentPayment?.kind==='native_peer_preattack_cohort_payment'&&(!aggregateContext||hash(aggregateContext.parent)!==hash(parentPayment))){
   if(capturing||hash(r)!==parentPayment.requestHash||!Object.hasOwn(r,'additionalTarget')&&!Object.hasOwn(r,'additionalTargets'))throw Error('Exact paid aggregate attack required');
  }
  const lethal=parentPayment?.kind==='native_peer_preattack_payment'&&parentPayment.deathRef;
  const recovered=lethal&&readRecoveredPlanModifier(r,o),recoveredModifier=recovered?.modifier;
  if(lethal&&!recoveredModifier)throw Error('Peer pre-attack death interruption requires fresh adjudication');
  // A lost/failed defender draw cannot be bypassed by changing the target or weapon.
  if(!capturing&&id(r?.campaignId)&&id(r?.sourceRef)&&read(r.campaignId,'peer-pre-attack-draw:'+hash([r.campaignId,r.sourceRef]))&&!read(r.campaignId,preAttackPaymentKey(r)))throw Error('Peer pre-attack entropy requires reconciliation; no redraw');
  // SRD p. 64: Grappling costs one Hope for restraint OR relocation.
  // Only preview can represent both alternatives; execution must choose one.
  if(r?.forcedMovement&&r?.successCondition&&weaponForcedMovementRule(r.weapon)?.feature===r.successCondition.feature)throw Error('Mutually exclusive post-hit effects require an owner election');
  // SRD pp. 53,60,76: Persuasive's paid flat modifier and an independent
  // limited equipment activation stack. Reuse the same pre-entropy Stress
  // receipt and activation ledger; still allow only one paid pre-roll cost.
  if(Object.hasOwn(r??{},'paidTraitBonus')){
   const {paidTraitBonus,...base}=r;
   if(reachFromFirstTarget||attackPreRollPayment(base)||rangeActivation)throw Error('Exact single pre-roll payment required');
   const qualified=qualify(base,o,q,false,projectedRanges,rangeActivation),trait=qualified.attackTrait??qualified.thrown?.trait??qualified.weapon.trait;
   const rule=paidWeaponTraitOptions(o.readActorSnapshot(r.campaignId,r.actorId)?.data,trait).find(v=>hash(v)===hash(paidTraitBonus));
   if(!rule)throw Error('Exact equipped paid trait bonus required');
   if(!readCost(r.campaignId,q))nativeResourcePlan(readPcLife(r.campaignId,r.actorId)?.life?.stress,rule.cost);
   return {...qualified,paidTraitBonus:rule};
  }
  // SRD pp. 53,76: Airblade reach and Corrector advantage illustrate two
  // independent activation dimensions; no stacking of multiple odds dice.
  // SRD pp. 53,65,67: independent paid damage or condition riders retain
  // their actual-target range and printed burden checks under extended reach.
  if(Object.hasOwn(r??{},'attackActivations')){
   const {attackActivations,...base}=r,sheet=o.readActorSnapshot(r.campaignId,r.actorId);
   if(!Array.isArray(attackActivations)||attackActivations.length!==2||new Set(attackActivations).size!==2||reachFromFirstTarget||rangeActivation||['attackActivation','additionalTarget','additionalTargets','alternate','thrown','ignoreAimed','devastating','rerollOnMiss','forcedMovement'].some(k=>Object.hasOwn(base,k)))throw Error('Exact distinct range and odds activations required');
   const available=weaponAttackActivationOptions(sheet?.data,r.weapon),sources=attackActivations.map(ref=>available.find(v=>v.ref===ref));
   if(sources.some(v=>!v)||sources.filter(v=>v.range).length!==1||sources.filter(v=>v.advantage&&!v.range).length!==1)throw Error('Exact source-qualified range and odds activations required');
   const activations=sources.map(v=>limited.inspect(r.campaignId,r.actorId,sheet.ownerUserId,v,q));
   const reach=activations.find(v=>v.range);
   return {...qualify(base,o,q,false,projectedRanges,reach),activations,activation:reach};
  }
  // SRD pp. 53,76: independent attack advantage and successful-hit riders
  // compose. Range extensions still require their exact reach adjudication;
  // do not use an odds-only activation to bypass those spatial constraints.
  if(Object.hasOwn(r??{},'attackActivation')){
   const {attackActivation,...base}=r,sheet=o.readActorSnapshot(r.campaignId,r.actorId);
   const source=weaponAttackActivationOptions(sheet?.data,r.weapon).find(v=>v.ref===attackActivation);
   if(!source)throw Error('Exact carried or equipped attack activation required');
   if(reachFromFirstTarget||rangeActivation||['additionalTarget','additionalTargets','alternate','thrown','ignoreAimed','devastating','rerollOnMiss'].some(k=>Object.hasOwn(r,k))||source.range&&Object.hasOwn(r,'forcedMovement'))throw Error('Exact single-target range or odds activation required');
   const activation=limited.inspect(r.campaignId,r.actorId,sheet.ownerUserId,source,q);
   return {...qualify(base,o,q,false,projectedRanges,activation.range?activation:null),activation};
  }
  // SRD p. 77: an owner-selected trait changes only the Action Roll term.
  // All printed weapon effects, range and damage still use the original profile.
  if(Object.hasOwn(r??{},'attackTrait')){
   const {attackTrait,...base}=r,qualified=qualify(base,o,q,reachFromFirstTarget,projectedRanges,rangeActivation);
   if(!weaponAttackTraitOptions(o.readActorSnapshot(r.campaignId,r.actorId)?.data,r.weapon).includes(attackTrait))throw Error('Exact attached attack trait required');
   return {...qualified,attackTrait};
  }
  // SRD p. 92: PC targets use Evasion and ordinary weapon/marked-HP rules.
  // Veiled City AGENTS.md 2026-12-03: no bilateral consent or player resource gains.
  // Reuse the weapon/range/damage claim; unsupported target riders stay held.
  const peer=Object.hasOwn(r??{},'peerTargetRef');
  if(peer&&(!id(r.peerTargetRef)||!inspectPcTarget||reachFromFirstTarget||
    ['additionalTarget','additionalTargets'].some(k=>Object.hasOwn(r,k))))throw Error('Exact single-target native peer attack required');
  const legacyWeapon=exact(r?.weapon,'damage,damageType,name,range,trait');
  const equipped=exact(r?.weapon,'damage,damageType,features,itemHash,name,range,trait')&&/^[a-f0-9]{64}$/.test(r.weapon.itemHash);
  const keys='campaignId,expectedRangeHash,gmSourceRef,gmSourceRevision,npcId,resolution,sceneId,sourceRef,sourceRevision,';
  // SRD 2.0 pp. 66-69 and Modern Equipment / Spirit Chain: the owner
  // may declare the optional pull with the attack, only on a hit.
  if(Object.hasOwn(r??{},'forcedMovement')){
   const rule=weaponForcedMovementRule(r.weapon),{forcedMovement,...base}=r;
   if(!rule||reachFromFirstTarget||
    ['additionalTarget','additionalTargets','thrown','alternate','ignoreAimed','devastating','rerollOnMiss'].some(k=>Object.hasOwn(r,k)))throw Error('Exact printed single-target forced movement required');
   const target=qualify(base,o,q,false,projectedRanges);
   // SRD pp. 55-56,63,66: independent primary/secondary effects must
   // fit the printed two-hand burden. An imported slot cannot turn a
   // two-handed weapon into a legal one-handed combination.
   if(target.successProficiency||target.successCondition){
    const primary=sourceWeaponEntry(r.weapon.name),secondary=sourceWeaponEntry((target.successProficiency??target.successCondition).source.name);
    if(!primary||!secondary||primary.weapon_slot!=='primary'||secondary.weapon_slot!=='secondary'||primary.hands+secondary.hands>2||!sourceWeaponMatches(primary,r.weapon)||!sourceWeaponMatches(secondary,(target.successProficiency??target.successCondition).source))throw Error('Exact printed primary/secondary weapon burden required');
   }
   const effect=encounter.previewEffectMovement(r,rule,o,q,projectedRanges);
   // SRD pp. 62-64: owner confirms the conditional cost with the roll.
   // An already-recorded settlement may have spent the available Hope.
   const before=read(r.campaignId,'action-roll:'+q);
   if(rule.hopeCost&&!before&&!(o.allowProspectiveSuccessCost===true&&!r.peerTargetRef)&&readPcLife(r.campaignId,r.actorId)?.hope?.hope<rule.hopeCost)throw Error('Available Hope required for optional forced movement');
   return {...target,forcedMovement:effect};
  }
  if(Object.hasOwn(r??{},'successCondition')){
   const {successCondition,...base}=r;
   // SRD pp. 50,56,67: one Quick roll can hit two targets independently.
   // A separately elected secondary condition concerns only the declared
   // primary recipient, never every creature hit by the shared roll.
   const paired=Object.hasOwn(r,'additionalTarget');
   if(reachFromFirstTarget||paired&&(r.peerTargetRef||pairedWeaponRule(r.weapon,o.readActorSnapshot(r.campaignId,r.actorId)?.data)?.feature!=='Quick'||successCondition?.feature!=='Entangling')||['forcedMovement','additionalTargets','thrown','alternate','ignoreAimed','devastating','rerollOnMiss'].some(k=>Object.hasOwn(r,k)))throw Error('Exact single-target condition attack required');
   const target=qualify(base,o,q,false,projectedRanges,rangeActivation),rule=paidWeaponCondition(o.readActorSnapshot(r.campaignId,r.actorId)?.data,r.weapon,target.range.band);
   if(!rule||hash(successCondition)!==hash(rule)||!readNativeNpcConditionWindow||!recordAttackConditions||!verifyAttackConditions||!read(r.campaignId,'action-roll:'+q)&&!(o.allowProspectiveSuccessCost===true&&!r.peerTargetRef)&&!(readPcLife(r.campaignId,r.actorId)?.hope?.hope>=rule.amount))throw Error('Exact affordable printed condition option required');
   return {...target,successCondition:rule};
  }
  if(Object.hasOwn(r??{},'successDrain')){
   const {successDrain,...base}=r,rule=sourceWeaponDamageRule(r.weapon)?.successDrain;
   if(successDrain!==true||!rule||reachFromFirstTarget||['forcedMovement','successCondition','successProficiency','additionalTarget','additionalTargets','thrown','alternate','ignoreAimed','devastating','rerollOnMiss'].some(k=>Object.hasOwn(r,k)))throw Error('Exact printed single-target resource transfer required');
   const target=qualify(base,o,q,false,projectedRanges,rangeActivation);
   if(!read(r.campaignId,'action-roll:'+q)&&!(o.allowProspectiveSuccessCost===true&&!r.peerTargetRef)&&!(readPcLife(r.campaignId,r.actorId)?.hope?.hope>=rule.hopeCost))throw Error('Affordable optional resource transfer required');
   return {...target,successDrain:rule};
  }
  if(Object.hasOwn(r??{},'successProficiency')){
   const {successProficiency,...base}=r;
   if(reachFromFirstTarget||['forcedMovement','successCondition','additionalTarget','additionalTargets','thrown','alternate','ignoreAimed','devastating','rerollOnMiss'].some(k=>Object.hasOwn(r,k)))throw Error('Exact single-target paid Proficiency attack required');
   const target=qualify(base,o,q,false,projectedRanges,rangeActivation),rule=paidWeaponProficiency(o.readActorSnapshot(r.campaignId,r.actorId)?.data,r.weapon,target.range.band);
   if(!rule||hash(rule)!==hash(successProficiency))throw Error('Exact printed paid Proficiency option required');
   if(rule.resource==='gold'){
    const c=r.campaignId,a=r.actorId,sheet=o.readCharacter?.(a),life=readPcLife(c,a)?.life;
    if(!goldWallet||sheet?.id!==a||sheet.guild_id!==c||sheet.owner_user_id!==life?.ownerUserId)throw Error('Exact owner gold source required');
    const base=sheet.data.resources?.gold,before=goldWallet.project(c,a,life.ownerUserId,base);
    return {...target,successProficiency:rule,successGoldCost:{feature:rule.feature,amount:rule.amount,ownerUserId:life.ownerUserId,baseHash:hash([base]),before,after:planGoldChange(before,-rule.amount)}};
   }
   // SRD pp. 50,53,60,64: a previously paid trait cost may fill Stress.
   // Keep the immutable prospective option readable for the owner to decline;
   // the recorded post-hit election checks actual affordability before claim.
   if(!read(r.campaignId,'action-roll:'+q)&&!(o.allowProspectiveSuccessCost===true&&(!r.peerTargetRef||readCost(r.campaignId,q)?.stressAfter)))nativeResourcePlan(readPcLife(r.campaignId,r.actorId)?.life?.stress,rule.amount);
   return {...target,successProficiency:rule};
  }
  if(r&&(Object.hasOwn(r,'additionalTargets')||Object.hasOwn(r,'additionalTarget')))return qualifyCohort(r,o,q,projectedRanges);
  if(r&&Object.hasOwn(r,'ignoreAimed')){
   if(r.ignoreAimed!==true||r.thrown||Object.hasOwn(r,'alternate')||Object.hasOwn(r,'devastating')||!hasAimed(r.weapon))throw Error('Exact printed Aimed weapon required');
   const {ignoreAimed,...rest}=r;
   if(!readCost(r.campaignId,q))nativeResourcePlan(readPcLife(r.campaignId,r.actorId)?.life?.stress,1);
   const target=qualify(rest,o,q,false,projectedRanges);
   if(!target.aimed?.disadvantage)throw Error('Aimed Stress waiver requires an applicable proximity penalty');
   return {...target,rangeOdds:undefined,aimed:{...target.aimed,waived:true}};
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
  if(!(exact(r,'actorId,'+keys+'weapon')||peer&&exact(r,'actorId,'+keys.replace('resolution,','peerTargetRef,resolution,')+'weapon')||(exact(r,'actorId,alternate,'+keys+'weapon')||peer&&exact(r,'actorId,alternate,'+keys.replace('resolution,','peerTargetRef,resolution,')+'weapon'))&&r.alternate===true||
   (exact(r,'actorId,'+keys+'thrown,weapon')||peer&&exact(r,'actorId,'+keys.replace('resolution,','peerTargetRef,resolution,')+'thrown,weapon'))&&r.thrown===true&&equipped)||r.resolution!=='requires_roll'||!['actorId','campaignId','npcId','sceneId','sourceRef','sourceRevision'].every(k=>id(r[k]))||!legacyWeapon&&(!(equipped||exact(r.weapon,'damage,damageType,features,name,range,trait'))||!Array.isArray(r.weapon.features))||!TRAITS.includes(r.weapon.trait)||!RANGE_BANDS.includes(r.weapon.range))throw Error('Closed native PC attack terms required');
  const c=r.campaignId,s=r.sceneId,sheet=o.readActorSnapshot(c,r.actorId);
  if(!sheetWeapons(sheet?.data).some(w=>{
   if(!legacyWeapon)return hash(w)===hash(r.weapon);
   const {features,...old}=w;
   return features.length===0&&hash(old)===hash(r.weapon);
  }))throw Error('Exact sheet weapon required');
  // SRD pp. 50,81: negative effective Proficiency has no printed dice procedure.
  // Hold before entropy rather than invent a floor or negative dice.
  if(!Number.isSafeInteger(sheet.data.proficiency)||sheet.data.proficiency<0||sheet.data.proficiency>50)throw Error('Native damage dice count requires reconciliation');
  if(!weaponUseEligible(sheet.data,r.weapon))throw Error('Printed weapon trait requirement not met');
  const thrown=r.thrown?compileWeaponThrow(sheet.data,r.weapon):null;
  if(r.thrown&&!thrown)throw Error('Current structured weapon and supported throw required');
  const weapon=r.alternate?alternateWeaponProfile(r.weapon):r.weapon;
  if(!weapon)throw Error('Exact printed alternate weapon profile required');
  // SRD p. 82: retain printed feature identity while projecting the
  // committed rest-limited weapon damage type for defenses and damage.
  const coatingItem=equipped?sheet.data.inventory.find(item=>item?.equipped===true&&hash(item)===r.weapon.itemHash):null;
  const conversion=weaponCoatings?.inspectConversion(c,sheet,coatingItem)??null;
  if(conversion&&(sourceWeaponDamageRule(weapon)?.damageTypeChoices||weapon.damageType!=='physical'))throw Error('Alternate damage type conversion requires reconciliation');
  const effectiveDamageType=conversion?.damageType??weapon.damageType;
  const material=attackMaterial(sheet.data,r.weapon),manifestation=weaponManifestationProof(sheet.data,r.weapon);
  const range=projectedRanges.find(v=>[v.first,v.second].includes(r.actorId)&&[v.first,v.second].includes(r.npcId))??
   encounter.inspectEncounterRange(c,s,r.actorId,r.npcId,o);
  const passiveReach=thrown?null:passiveWeaponReach(sheet.data,weapon);
  const reach=weaponRangeTerms(weapon,range.band,{thrownRange:rangeActivation?.range??thrown?.range??null,passiveReach}),extending=reach.extending??0;
  if(hash(range)!==r.expectedRangeHash||!reachFromFirstTarget&&!reach.reachable)throw Error('Target within current weapon range required');
  const isolation=isolatedTargetTerms(weapon,r,encounter,o,projectedRanges),fearHope=equippedFearHope(sheet.data,r.weapon);
  const aimed=hasAimed(weapon)?aimedAttackTerms(weapon,range.band,{campaignId:c,sceneId:s,actorId:r.actorId,npcId:r.npcId,readAlliedActors:(c,s,a)=>readAimedAllies(c,s,a,r.npcId,encounter,o),readRange:(...args)=>encounter.inspectEncounterRange(...args,o)}):null;
  if(aimed&&thrown)throw Error('Aimed weapons require their printed attack profile');
  // SRD p. 73 Sharp qualifies by actual target range, including peer attacks.
  const meleeDamageDie=range.band==='Melee'?armorMeleeDamageDie(sheet.data):null;
  if(peer){
   const source=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),gm=o.gmSourceAuthority.inspectReference(r.gmSourceRef,r.gmSourceRevision);
   if(!o.gmSourceAuthority.revalidate(gm)||gm.campaign!==c||gm.scene!==s||o.gmSourceAuthority.inspectControl(gm).kind!=='world'||source.principal!==sheet.ownerUserId||source.actors.length!==1||source.actors[0]!==r.actorId)throw Error('Current owner declaration and GM peer attack adjudication required');
   const contact=o.bundledMovementReceipt?inspectPcTargetAfterApproach(source,r.peerTargetRef,o,o.bundledMovementReceipt):inspectPcTarget(source,r.peerTargetRef,o),target=o.readActorSnapshot(c,r.npcId),life=readPcLife(c,r.npcId),data=target?.data;
   if(contact.targetActorId!==r.npcId||r.npcId===r.actorId||target?.actorId!==r.npcId||target.status!=='active'||!ordinaryPcLifeReady(life?.life)||life.life.controlRevision!==target.controlRevision||life.life.ownerUserId!==target.ownerUserId||life.defenses.hp.current>=life.defenses.hp.max||encounter.readOwnerSpotlightBusy(c,r.npcId))throw Error('Current living peer target and unoccupied defense window required');
   // SRD pp. 73-74: the affected owner must be offered the printed pre-roll Armor defense.
   // Until the shared peer pre-entropy review exists, do not silently roll past it.
   const preAttackDefense=armorAttackDefense(data);
   const aggregateEntry=aggregateContext?.parent.entries.find(e=>e.review.targetIndex===aggregateContext.index),aggregateRecovery=aggregateContext?.recovery;
   let paidDefense;
   if(aggregateEntry?.deathRef){
    if(!aggregateRecovery||aggregateRecovery.actorId!==r.npcId||aggregateRecovery.paymentHash!==hash(aggregateContext.parent)||aggregateRecovery.deathRef!==aggregateEntry.deathRef||aggregateEntry.review.requestHash!==hash(r)||aggregateRecovery.currentLifeHash!==hash(life)||aggregateRecovery.currentTargetHash!==hash(target)||aggregateEntry.review.contactHash!==hash(contact)||aggregateEntry.review.rangeHash!==hash(range))throw Error('Exact current recovered aggregate target required');
    paidDefense={...aggregateEntry,modifier:aggregateRecovery.modifier};
   }else paidDefense=capturing?null:recoveredModifier?{...readPeerPreAttackPayment(r),modifier:recoveredModifier}:currentPeerPreAttackPayment(r,o,{target,life,contact,range},aggregateContext?aggregateEntry??null:undefined);
   if(preAttackDefense&&!paidDefense&&!capturing)throw Error('Peer pre-attack Armor defense review requires native qualification');
   // SRD p. 74: pin the defender's actual-HP-mark retaliation source in the saved hit.
   const hpMarkStress=armorHpMarkStress(data);
   if(!peerWeaponSupported(weapon))throw Error('Peer target rider needs its native defense mapping');
   const native=readNativePcReactionConditionWindow(c,r.npcId),legacy=o.readHistoricalPcConditionWindow(c,r.npcId);
   if(native?.complete!==true||native.family!=='native_pc_reaction_condition'||legacy?.complete!==true||legacy.family!=='pc_native_condition'||!Array.isArray(native.conditions)||!Array.isArray(legacy.conditions)||legacy.conditions.some(v=>v.status==='active'&&!armorConditionImmunity(data,v.data?.condition??v.data?.cause?.condition))||native.conditions.some(v=>v.status==='active'&&!['Vulnerable','Movement Limited','Restrained'].includes(v.condition)&&!v.maxMovement))throw Error('Complete supported peer condition window required');
   verifyConditionWindowPair(native,legacy);
   const vulnerable=stressVulnerable(life.life.stress)||native.conditions.some(v=>v.status==='active'&&v.condition==='Vulnerable');
   // SRD pp. 50,56,59,62,64,72,92; Modern Equipment Otherworldly. Bind
   // every printed type's defense before dice; only the owner-selected type applies.
   const choices=sourceWeaponDamageRule(weapon)?.damageTypeChoices;
   // SRD pp. 58,67: the defender's source is frozen with the hit, before
   // their own private damage-dice review and subsequent Armor choice.
   const damageDiceDefense=damageDiceDefenseSources(data);
   const defenseFor=type=>{const armor=nativeStaticArmorDefense(data,type);
    validateBaseDefense({data:armor?.ordinary??data},{source:'base',resistance:'none',armor_reduction:1,armor_allowed:true},null,[type],{native:true});
    return armor?.defenses??{sourceRef:'base',resistance:'none',armorReduction:1,armorAllowed:true};};
   const defenses=choices?Object.fromEntries(choices.map(type=>[type,defenseFor(type)])):defenseFor(effectiveDamageType);
   if(!Number.isSafeInteger(data.evasion)||data.evasion<1)throw Error('Verified peer Evasion required');
   // SRD pp. 52,73: pin the defender's printed condition immunity in
   // the private attack ancestry before the dice; no player assertion.
   const conditionImmunity=armorConditionImmunity(data,'Restrained');
   const peerTarget={...(hpMarkStress?{hpMarkStress}:{}),...(damageDiceDefense.length?{damageDiceDefense}:{}),...(conditionImmunity?{conditionImmunity}:{}),actorId:r.npcId,ownerUserId:target.ownerUserId,controlRevision:target.controlRevision,lifeHash:hash(life),sheetHash:hash(target),defenseRevision:life.defenses.revision,major:weaponMajorThreshold(data.thresholds.major,weapon.features),severe:data.thresholds.severe,...(choices?{defensesByType:defenses}:{defenses})};
   const item=equipped?sheet.data.inventory.find(item=>item?.equipped===true&&hash(item)===r.weapon.itemHash):null,coating=weaponCoatings?.inspect(c,sheet,item,q),slot=thrown?null:secondaryWeaponBonus(sheet.data,r.weapon,range.band);
   if(choices&&coating)throw Error('Dual-type weapon coating requires reconciliation');
   let capture=null;
   if(review===preAttackReview&&!preAttackDefense)return null;
   if(capturing&&preAttackDefense){
    if(choices)throw Error('Peer pre-attack review requires a single printed damage type');
    const scene=o.readScene(c,s),actor=o.readActor(c,r.npcId),attacker=o.readActor(c,r.actorId);
    const sceneRevision=scene?.authorityRevision??scene?.revision,attendanceRevision=scene?.participantRevisions?.[r.npcId]??scene?.revision;
    if(scene?.status!=='active'||scene.campaignId!==c||scene.id!==s||!id(sceneRevision)||!id(attendanceRevision)||
       actor?.kind!=='pc'||actor.status!=='active'||actor.sceneId!==s||actor.ownerUserId!==target.ownerUserId||actor.controllerUserId!==target.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==target.controlRevision||
       !scene.participants.some(p=>p.actorId===actor.id&&p.userId===target.ownerUserId&&p.presence==='present')||
       attacker?.ownerUserId!==source.principal||attacker.controlRole!=='owner'||!o.sourceAuthority.revalidate(source))
     throw Error('Current affected peer owner required');
    const terms={campaignId:c,actorId:r.npcId,ownerUserId:target.ownerUserId,controlRevision:target.controlRevision,evasion:data.evasion,defenses,preAttackDefense};
    let payment=null,paymentHold=null;
    try{payment=peerArmorAttackCost(terms,life);}
    catch(error){if(error.message!=='Final HP from pre-attack Armor payment requires death interruption')throw error;paymentHold='final_hp_requires_death_interruption';}
    capture={kind:'native_peer_preattack_review',campaignId:c,sceneId:s,sourceRef:r.sourceRef,sourceRevision:r.sourceRevision,attackerId:r.actorId,requestHash:hash(r),attackerSheetHash:hash(sheet),attackerLifeHash:hash(readPcLife(c,r.actorId)),contactHash:hash(contact),rangeHash:hash(range),sceneRevision,attendanceRevision,peerTarget,terms,termsHash:hash(terms),frameHash:hash(life),paymentHash:payment?hash(payment):null,paymentHold,executionAuthority:false,effectsCommitted:false,publicationAuthority:false};
   }
   if(review===preAttackReview)return capture;
   return {npcId:r.npcId,peerTarget,range,defense:{difficulty:paidDefense?.modifier.difficulty??data.evasion},...(capture?{preAttackReview:capture}:{}),...(paidDefense?{peerPreAttack:{receiptHash:hash(recoveredModifier?readPeerPreAttackPayment(r):paidDefense),disadvantage:paidDefense.modifier.disadvantage}}:{}),...(recovered?{recoveredPeerEvidence:recovered.verified}:{}),mitigation:'none',weapon,thrown,coating,...(material?{attackMaterial:material}:{}),...(manifestation?{weaponManifestation:manifestation}:{}),...(conversion?{conversion}:{}),...(passiveReach?{passiveReach}:{}),meleeDamageDie,extending,rangeOdds:aimed?.disadvantage?'disadvantage':reach.odds,aimed,isolation,fearHope,vulnerability:vulnerable?[{ref:'peer-vulnerable',fingerprint:hash([native,legacy,life.life.stress])}]:[],slotDamage:slot?.damage?slot:null,proficiency:sheet.data.proficiency,agility:sheet.data.traits?.Agility??0,level:sheet.data.level};
  }
  const npc=encounter.inspectEncounterNpc(c,s,r.npcId,o),profile=o.catalog.findAdversary(npc.profileRef);
  if(npc.hp.current<=0)throw Error('Living NPC target required');
  const defense=readTargetDefenseDifficulty(npc,{...o,encounter});
  if(!profile||profile.sourceHash!==npc.profileHash||hash(profile.template)!==npc.profileHash||
    (damageThresholds(profile.template.thresholds)===null)!==(profile.template.type==='Minion'))throw Error('Exact adversary defense profile required');
  const choices=sourceWeaponDamageRule(weapon)?.damageTypeChoices;
  const mitigation=choices?Object.fromEntries(choices.map(type=>[type,profileDamageMitigation(profile.template.damageDefenses,[type])])):profileDamageMitigation(profile.template.damageDefenses,[effectiveDamageType]);
  const vulnerability=readNativeNpcConditionWindow?npcVulnerabilitySources(r.npcId,readNativeNpcConditionWindow(c,r.npcId),o.readHistoricalNpcConditionWindow(c,r.npcId),npc.stress):[];
  const rule=sourceWeaponDamageRule(weapon);
  const taxonomy=rule?.severityStress?adversaryTaxonomyProof(npc,profile):null;
  const area=rule?.areaStress?positionalCreatures(r,encounter,o,r.actorId,[r.actorId],projectedRanges,true,true):null;
  const stressCohort=area?qualifyNpcAreaCohort(area,rule.areaStress.within,r,encounter,o,'Area Stress requires affected-PC resource authority'):null;
  const areaStress=stressCohort?{evidenceHash:stressCohort.evidenceHash,targets:stressCohort.targets.map(v=>v.npc)}:null;
  // SRD pp. 50-51,64: same positional cohort reader; unlike area Stress,
  // Incendiary includes allies and all creatures around the actual target.
  // Self marks reuse the existing owner post-success resource/death path.
  // Hold other-owner direct marks before dice until collateral authority exists.
  const hpArea=rule?.areaHp?positionalCreatures(r,encounter,o,r.npcId,[r.npcId],projectedRanges):null;
  const hpCohort=hpArea?.others.filter(v=>v.range&&RANGE_BANDS.indexOf(v.range.band)<=RANGE_BANDS.indexOf(rule.areaHp.within));
  if(hpCohort?.some(v=>!v.npc&&v.ref!==r.actorId))throw Error('Area direct HP requires affected-PC final-HP authority');
  const areaHp=hpArea?{evidenceHash:hash(hpArea),targets:[npc,...hpCohort.filter(v=>v.npc).map(v=>v.npc)],self:hpCohort.some(v=>v.ref===r.actorId)}:null;
  // SRD pp. 51,60,90: all other adversaries within the effect range.
  // The existing positional cohort and declared allies define membership;
  // do not infer PC hostility from attendance or roll their reactions.
  const reactionArea=rule?.areaReaction&&range.band===rule.areaReaction.targetBand?positionalCreatures(r,encounter,o,r.actorId,[r.actorId,r.npcId],projectedRanges,true,true):null;
  const reactionCohort=reactionArea?qualifyNpcAreaCohort(reactionArea,rule.areaReaction.within,r,encounter,o,'Area reaction requires affected-PC reaction authority'):null;
  const areaReaction=reactionCohort?{evidenceHash:reactionCohort.evidenceHash,targets:reactionCohort.targets.map(v=>{
   const profile=o.catalog.findAdversary(v.npc.profileRef);
   if(!profile||profile.sourceHash!==v.npc.profileHash||hash(profile.template)!==v.npc.profileHash||v.actor.controlRevision!==v.npc.controlRevision)throw Error('Exact area reaction target source required');
   return {npc:v.npc,npcId:v.ref,actor:v.actor,range:v.range,profile,mitigation:profileDamageMitigation(profile.template.damageDefenses,[effectiveDamageType])};
  })}:null;
  if(rule?.targetCondition&&(!readNativeNpcConditionWindow||!recordAttackConditions||!verifyAttackConditions))throw Error('Native temporary condition authority required');
  if(rule?.addLevel&&(!Number.isSafeInteger(sheet.data.level)||sheet.data.level<1||sheet.data.level>10))throw Error('Verified character level required for Bonded damage');
  const item=equipped?sheet.data.inventory.find(item=>item?.equipped===true&&hash(item)===r.weapon.itemHash):null;
  const coating=weaponCoatings?.inspect(c,sheet,item,q);
  // A damage-type-specific coating has no qualified mixed-type settlement.
  if(choices&&coating)throw Error('Dual-type weapon coating requires reconciliation');
  // An equipped secondary weapon may add printed damage to primary weapon attacks (Paired, Focused, Double Duty); not to throws.
  const slot=thrown?null:secondaryWeaponBonus(sheet.data,r.weapon,range.band);
  // SRD p. 73: actual Melee target, rather than printed weapon reach.
  const criticalHpRecovery=range.band==='Melee'&&!UNARMED.some(v=>v.name===r.weapon.name)?armorCriticalMeleeRecovery(sheet.data):null;
  return {npcId:r.npcId,npc,range,profile,defense,mitigation,weapon,thrown,coating,...(material?{attackMaterial:material}:{}),...(manifestation?{weaponManifestation:manifestation}:{}),...(conversion?{conversion}:{}),...(passiveReach?{passiveReach}:{}),criticalHpRecovery,meleeDamageDie,extending,rangeOdds:aimed?.disadvantage?'disadvantage':reach.odds,aimed,isolation,fearHope,areaStress,areaHp,areaReaction,...(taxonomy?{damageTaxonomy:taxonomy}:{}),vulnerability,slotDamage:slot?.damage?slot:null,proficiency:sheet.data.proficiency,agility:sheet.data.traits?.Agility??0,level:sheet.data.level};
 }
 const costKey=q=>'pc-attack-cost:'+hash(q);
 const readCost=(c,q)=>q?read(c,costKey(q)):null;
 // The owner entropy transaction calls this before the first die is drawn.
 function payCost(r,q,attemptId,planLifeHash){
  const payment=attackPreRollPayment(r);
  if(!payment)return null;
  const {feature,resource,amount}=payment;
  const c=r.campaignId,k=costKey(q),before=readPcLife(c,r.actorId);
  if(readCost(c,q)||hash(before)!==planLifeHash||r.devastating&&!hasDevastating(r.weapon)||r.ignoreAimed&&!hasAimed(r.weapon))
   throw Error('Exact unspent weapon attack cost required');
  if(resource==='hope'){
   const {hope}=voluntaryRollCostPlan(before,resource,amount);
   const row={id:k,kind:'native_pc_attack_cost',campaignId:c,requestRef:q,actorId:r.actorId,feature,resource,amount,attemptId,requestHash:hash(r),before,afterHash:hash({...before,hope}),hopeBefore:before.hope.hope,hopeAfter:hope.hope,effectsCommitted:true};
   db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(hope),c,r.actorId);
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,k,JSON.stringify(row));return row;
  }
  const life=before.life,after=voluntaryRollCostPlan(before,resource,amount).life;
  const row={id:k,kind:'native_pc_attack_cost',campaignId:c,requestRef:q,actorId:r.actorId,feature,
   attemptId,requestHash:hash(r),before,afterHash:hash({...before,life:after}),stressBefore:life.stress,stressAfter:after.stress,effectsCommitted:true};
  db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after),c,r.actorId);
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,k,JSON.stringify(row));return row;
 }
 function overflowCandidates(r,o,main,projectedRanges=[]){
  const direct=main.targets,hasPeer=direct?.some(t=>t.peerTarget),npcs=hasPeer?direct.filter(t=>!t.peerTarget):null;
  if(npcs&&!npcs.length)return null;
  const frame=npcs?{...npcs[0],targets:npcs}:main;
  const overflow=attackMinionOverflowCandidates(r,o,frame,{encounter,describeAttackTargets,inspectAttackTarget,projectedRanges,reachable:(t,band)=>minionOverflowReach(t.weapon,t.range.band,band,{thrownRange:t.activation?.range??t.thrown?.range??null,passiveReach:t.passiveReach})});
  return hasPeer&&overflow?{...overflow,steps:direct.map(t=>t.peerTarget?0:overflow.steps[npcs.indexOf(t)])}:overflow;
 }
 // SRD pp. 63,67: separately qualified primary relocation and secondary
 // condition retain both sources in one Hope debit.
 function successfulHopeCost(q){
  if(!q)return null;
  return aggregateHitPayments([
   ...(q.forcedMovement?.rule.hopeCost?[{key:'forcedMovement',feature:q.forcedMovement.rule.feature,amount:q.forcedMovement.rule.hopeCost}]:[]),
   ...(q.successCondition?[{key:'successCondition',feature:q.successCondition.feature,amount:q.successCondition.amount}]:[]),
   ...(q.successDrain?[{key:'successDrain',feature:sourceWeaponDamageRule(q.weapon).feature,amount:q.successDrain.hopeCost}]:[])
  ]);
 }
 function preview(r,o,requestRef,projectedRanges){
  // SRD p. 64: qualify each alternative using the existing native
  // condition and movement preview, then prove the base attack is identical.
  if(r?.forcedMovement&&r?.successCondition&&weaponForcedMovementRule(r.weapon)?.feature===r.successCondition.feature){
   const {forcedMovement,successCondition,...base}=r,rule=weaponForcedMovementRule(r.weapon);
   if(!rule?.hopeCost||rule.feature!==successCondition.feature||rule.feature!=='Grappling'||rule.hopeCost!==successCondition.amount||projectedRanges?.length)throw Error('Exact printed mutually exclusive hit effects required');
   const moved=preview({...base,forcedMovement},o,requestRef),conditioned=preview({...base,successCondition},o,requestRef);
   const {forcedMovementHash,...moveTerms}=moved,{successCondition:qualified,...conditionTerms}=conditioned;
   if(!forcedMovementHash||hash(moveTerms)!==hash(conditionTerms))throw Error('Alternative hit effects must share the original attack terms');
   return {...moved,successCondition:qualified};
  }
  // SRD p. 56 / Option A: reuse the exact native mixed cohort qualifier.
  const mixed=previewMixedCohort(r,o,requestRef);
  if(mixed){if(projectedRanges?.length)throw Error('Mixed attack movement requires native qualification');return mixed;}
  return previewQualified(r,o,requestRef,projectedRanges,qualify(r,o,requestRef,false,projectedRanges));
 }
 function previewQualified(r,o,requestRef,projectedRanges,q,hostileCohort=null){
  const defense=q.defense;
  const attackRider=pendingSuccessfulAttackRider(db,r.campaignId,r.actorId,readPcLife(r.campaignId,r.actorId).life.ownerUserId,requestRef);
  const criticalConversion=pendingCriticalConversion(db,r.campaignId,r.actorId,readPcLife(r.campaignId,r.actorId).life.ownerUserId,requestRef);
  const overflow=overflowCandidates(r,o,q,projectedRanges);
  // SRD p. 52: one attack roll targeting a Vulnerable creature has advantage.
  const vulnerable=(q.targets??[q]).filter(t=>t.vulnerability?.length).map(t=>({npcId:t.npcId,sources:t.vulnerability}));
  const targets=q.targets?.map(t=>({npcId:t.npcId,label:t.label,difficulty:t.defense.difficulty,
   evidenceHash:hostileCohort?hostileCohort.targets.find(v=>v.actorId===t.npcId).evidenceHash:hash([t.npc,t.range,t.defense,t.mitigation,t.slotDamage])}));
  const criticalHpRecovery=hostileCohort?null:(q.targets??[q]).find(v=>v.criticalHpRecovery)?.criticalHpRecovery;
  const conditionalDamageDice=(q.targets??[q]).filter(v=>v.meleeDamageDie).map(v=>({targetId:v.npcId,source:v.meleeDamageDie}));
  return {status:'preview',effectsCommitted:false,...(hostileCohort?{hostileCohort}:{}),...(criticalConversion?{criticalConversion}:{}),...(q.attackMaterial?{attackMaterial:q.attackMaterial}:{}),...(q.weaponManifestation?{weaponManifestation:q.weaponManifestation}:{}),...(attackRider?{attackRider}:{}),...(q.passiveReach?{passiveReach:q.passiveReach}:{}),...(q.activations?{equipmentActivations:q.activations}:q.activation?{equipmentActivation:q.activation}:{}),...(q.paidTraitBonus?{paidTraitBonus:q.paidTraitBonus}:{}),...(conditionalDamageDice.length?{conditionalDamageDice}:{}),...(criticalHpRecovery?{criticalHpRecovery}:{}),npcId:r.npcId,difficulty:targets?Math.min(...targets.map(t=>t.difficulty)):defense.difficulty,
   trait:q.attackTrait??q.thrown?.trait??q.weapon.trait,rangeHash:hash(q.range),...(targets?{targets}:{}),...(q.groupDamageMode?{groupDamageMode:q.groupDamageMode}:{}),
   ...(q.forcedMovement?{forcedMovementHash:hash({...q.forcedMovement,after:q.forcedMovement.after.map(({movementRef,...range})=>range)}),...(q.forcedMovement.rule.hopeCost?{successHopeCost:successfulHopeCost(q)}:{})}:{}),
   ...(q.successProficiency?{...(q.successGoldCost?{successGoldCost:q.successGoldCost}:{successStressCost:{feature:q.successProficiency.feature,amount:q.successProficiency.amount}}),successProficiency:q.successProficiency}:{}),...(q.successDrain?{successHopeCost:{feature:sourceWeaponDamageRule(q.weapon).feature,amount:q.successDrain.hopeCost},successDrain:q.successDrain}:{}),...(q.successCondition?{successHopeCost:successfulHopeCost(q),successCondition:q.successCondition,...(targets?{successConditionTarget:targets[0]}:{})}:{}),...(q.extending?{extending:q.extending}:{}),
   ...(q.rangeOdds?{rangeOdds:q.rangeOdds}:{}),...(q.aimed?{aimed:q.aimed}:{}),...(q.isolation?{isolation:q.isolation}:{}),...(!hostileCohort&&q.fearHope?{fearHope:q.fearHope}:{}),...(q.areaStress?{areaStressHash:hash(q.areaStress)}:{}),...(q.areaHp?{areaHpHash:hash(q.areaHp),...(q.areaHp.self?{selfDirectHp:sourceWeaponDamageRule(q.weapon).areaHp.amount}:{})}:{}),...(q.areaReaction?{areaReactionHash:hash(q.areaReaction)}:{}),
   ...(vulnerable.length?{vulnerableTargetHash:hash(vulnerable)}:{}),
   ...(overflow?{minionOverflow:{eligibleCount:overflow.candidates.length,evidenceHash:hash(overflow)}}:{}),
   ...(r.alternate?{alternate:{trait:q.weapon.trait,range:q.weapon.range,damage:q.weapon.damage,damageType:q.weapon.damageType}}:{}),
   ...(q.thrown?.feature?{throwFeature:q.thrown.feature,weaponRetention:q.thrown.retention}:{}),
   ...(q.damageTaxonomy?{damageTaxonomyHash:hash(q.damageTaxonomy)}:{}),
   ...(sourceWeaponDamageRule(q.weapon)?{weaponDamageRule:sourceWeaponDamageRule(q.weapon),...(sourceWeaponDamageRule(q.weapon).addLevel?{weaponDamageLevel:q.level}:{})}:{}),
   ...(q.coating?{coating:q.coating}:{}),...(q.conversion?{conversion:q.conversion}:{}),...(q.slotDamage?{secondaryDamage:{feature:q.slotDamage.feature,amount:q.slotDamage.damage}}:{}),
   ...(q.peerTarget?{peerTargetHash:hash(q.peerTarget)}:{}),...(q.peerPreAttack?{peerPreAttack:q.peerPreAttack}:{}),...(q.recoveredPeerEvidence?{recoveredPeerEvidence:q.recoveredPeerEvidence}:{}),
   ...(defense.evidence||defense.auraEvidence||q.mitigation!=='none'?{defenseHash:hash([defense,q.mitigation,q.profile.sourceHash])}:{})};
 }
 // SRD pp. 56, 59, 62, 64; Veiled City MODERN_EQUIPMENT.md (Otherworldly).
 // Reuse the delivered private owner review receipt, never choose mitigation
 // automatically or let the model select a damage type.
 function damageTypeSelection(c,q,weapon){
  const choices=sourceWeaponDamageRule(weapon)?.damageTypeChoices;if(!choices)return null;
  const verdict=readReviewChoice?.(c,q,'damage_type'),notice=readReviewNotice?.(c,q,'damage_type');
  if(verdict?.status!=='recorded'||notice?.reviewKind!=='damage_type'||verdict.noticeRef!==notice.id||verdict.originalRollId!==notice.originalRollId||verdict.choice.messageId!==notice.messageId||!choices.includes(verdict.choice.decision)||verdict.faces?.length!==0)throw Error('Exact recorded owner damage type choice required');
  return {damageType:verdict.choice.decision,reviewRef:verdict.id,reviewHash:hash(verdict)};
 }
 // SRD p. 65: one claimed success-trigger die, before any owner choice.
 // The recorded original roll and immutable plan bind the trigger. A claim
 // without a recorded face is held for reconciliation, never drawn again.
 const recoveryTriggerKey=q=>'attack-recovery-trigger:'+hash(q);
 function recoveryTriggerFrame(c,q,request){
  const source=sourceWeaponDamageRule(request?.weapon),original=readOriginalRoll?.(c,q),binding=read(c,'owner-action-binding:'+hash(q));
  if(!source||request.peerTargetRef||!original||!binding)throw Error('Exact successful attack recovery trigger required');
  const plan=read(c,binding.planRef??'owner-action-plan:'+hash([c,binding.sourceRef]));
  if(!plan||binding.planHash!==hash(plan)||hash(plan.input.effect.request)!==hash(request)||original.requestRef!==q)throw Error('Exact recovery trigger plan required');
  const rule=source.successRecoveryChoice??(plan.successCostReview?source.successRecovery:null);
  if(!rule)throw Error('Exact printed recovery trigger required');
  return {id:recoveryTriggerKey(q),kind:'native_attack_recovery_trigger',campaignId:c,requestRef:q,originalRollId:original.id,originalHash:hash(original),planHash:hash(plan),requestHash:hash(request),rule};
 }
 function readRecoveryTrigger(c,q,request){
  const row=read(c,recoveryTriggerKey(q));if(!row)return null;
  const frame=recoveryTriggerFrame(c,q,request);
  if(row.status!=='recorded'||!Number.isSafeInteger(row.face)||row.face<1||row.face>frame.rule.sides||hash(row)!==hash({...frame,status:'recorded',face:row.face}))throw Error('Attack recovery trigger needs reconciliation; no redraw');
  return row;
 }
 function prepareRecoveryTrigger(c,q,request,{check,rng}){
  check();const prior=readRecoveryTrigger(c,q,request);if(prior)return prior;
  if(typeof rng!=='function')throw Error('Native recovery RNG required');
  const frame=recoveryTriggerFrame(c,q,request),claim={...frame,status:'claimed'};
  const stable=()=>{check();if(hash(recoveryTriggerFrame(c,q,request))!==hash(frame))throw Error('Attack recovery trigger source changed');};
  tx(stable,()=>{if(read(c,frame.id))throw Error('Attack recovery trigger already claimed');db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,frame.id,JSON.stringify(claim));});
  return tx(stable,()=>{if(hash(read(c,frame.id))!==hash(claim))throw Error('Exact recovery trigger claim required');const face=parseDice('1d'+frame.rule.sides,rng).dice[0],row={...frame,status:'recorded',face};db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(row),c,frame.id);return row;});
 }
 function successRecoveryTerms(c,q,request){
  const source=sourceWeaponDamageRule(request?.weapon);
  if(!source||request.peerTargetRef)return null;
  if(source.successRecovery){
   // SRD pp. 60,66-68: when independent hit costs need the recovery
   // outcome, reuse the durable trigger bound to the original attack.
   // Legacy fixed recovery without a cost election retains its draw path.
   const binding=read(c,'owner-action-binding:'+hash(q)),plan=binding&&read(c,binding.planRef??'owner-action-plan:'+hash([c,binding.sourceRef]));
   if(plan?.successCostReview){
    const original=plan.input.effect.request,trigger=readRecoveryTrigger(c,q,original);
    if(!trigger||hash(trigger.rule)!==hash(source.successRecovery)||hash(request)!==hash(postHitAttackRequest(plan,readReviewNotice?.(c,q,'success_cost'),readReviewChoice?.(c,q,'success_cost'),readOriginalRoll?.(c,q))))throw Error('Exact fixed recovery trigger and elected attack required');
    return {rule:source.successRecovery,trigger:{ref:trigger.id,hash:hash(trigger),face:trigger.face}};
   }
   return {rule:source.successRecovery};
  }
  if(!source.successRecoveryChoice)return null;
  const trigger=readRecoveryTrigger(c,q,request);if(!trigger)throw Error('Recorded recovery trigger required');
  const {resources,sides,face,amount}=trigger.rule;
  let resource=null,review=null;
  if(trigger.face===face){
   const verdict=readReviewChoice?.(c,q),notice=readReviewNotice?.(c,q);
   if(verdict?.status!=='recorded'||notice?.reviewKind!=='recovery_resource'||verdict.noticeRef!==notice.id||verdict.originalRollId!==trigger.originalRollId||notice.originalRollId!==trigger.originalRollId||verdict.choice.messageId!==notice.messageId||!resources.includes(verdict.choice.decision)||verdict.faces?.length!==0)throw Error('Exact owner recovery choice required');
   resource=verdict.choice.decision;review={ref:verdict.id,hash:hash(verdict)};
  }else if(readReviewChoice?.(c,q)||readReviewNotice?.(c,q))throw Error('Unexpected unsuccessful recovery choice');
  return {rule:{resource,sides,face,amount},trigger:{ref:trigger.id,hash:hash(trigger),face:trigger.face},...(review?{review}:{})};
 }
 // A separate committed claim precedes the damage draw. An existing claim
 // without a saved attack means an earlier attempt may have drawn: never redraw.
 // SRD pp. 47,50,56,92: one parent damage claim, one child per hit PC.
 // These are bound defense receipts, not additional actions or entropy.
 function aggregateChildPlan(q,cohort,total,critical){
  const {requiredDefenders}=attackCohortDefenderPlan(total,critical,cohort.targets);
  const peers=cohort.targets.flatMap((t,targetIndex)=>t.kind==='pc'?[{...t,targetIndex}]:[]);
  if(peers.length<2||!Array.isArray(cohort.peerDefenders)||cohort.peerDefenders.length!==peers.length||
     cohort.peerDefenders.some((d,i)=>d.targetIndex!==peers[i].targetIndex||d.actorId!==peers[i].actorId||d.evidenceHash!==peers[i].evidenceHash))throw Error('Exact aggregate peer roster required');
  return requiredDefenders.map(d=>{
   const capture=cohort.peerDefenders.find(v=>v.targetIndex===d.targetIndex),target=cohort.targets[d.targetIndex];
   if(capture?.actorId!==d.actorId||capture.targetIndex!==d.targetIndex||capture.evidenceHash!==target.evidenceHash||!/^[a-f0-9]{64}$/.test(capture.termsHash))throw Error('Exact aggregate defender terms required');
   return {id:effectKey(q)+':peer:'+hash(d.actorId),...d,evidenceHash:capture.evidenceHash,termsHash:capture.termsHash};
  });
 }
 function aggregateChild(parent,d,terms){
  if(!terms||terms.actorId!==d.actorId||hash(terms)!==d.termsHash)throw Error('Exact nonretaliating aggregate defense terms required');
  return {id:d.id,kind:'native_pc_attack_peer_child',campaignId:parent.campaignId,sceneId:parent.sceneId,actorId:parent.actorId,npcId:d.actorId,parentRef:parent.id,requestRef:parent.requestRef,targetIndex:d.targetIndex,evidenceHash:d.evidenceHash,termsHash:d.termsHash,request:parent.request,requestHash:parent.requestHash,rollProof:parent.rollProof,weapon:parent.weapon,damage:parent.damage,damageType:parent.damageType,peerTarget:terms,effectsCommitted:true,publicationAuthority:false};
 }
 function claim(c,q,{check,request,options,projectedRanges,verifiedResult}){return tx(check,()=>{
  if(read(c,claimKey(q)))throw Error('Damage claim requires reconciliation; no redraw');
  const mixed=request?mixedFrameForRequest(c,q,request,options):null,qualified=mixed?.frame??(request?qualify(request,options,q,false,projectedRanges):null),coating=qualified?.coating??null;
  const aggregate=!!mixed?.proof.peerDefenders;
  const peer=aggregate?null:mixed?.frame.targets.find(t=>t.peerTarget)?.peerTarget??qualified?.peerTarget;
  if(qualified?.targets&&qualified.successCondition){
   const binding=read(c,'owner-action-binding:'+hash(q)),plan=binding&&read(c,binding.planRef??'owner-action-plan:'+hash([c,binding.sourceRef]));
   if(!plan||binding.planHash!==hash(plan)||!plan.successConditionTarget||plan.successConditionTarget.npcId!==request.npcId||plan.successConditionTarget.difficulty!==qualified.targets[0].defense.difficulty||hash(postHitAttackRequest(plan,readReviewNotice?.(c,q,'success_cost'),readReviewChoice?.(c,q,'success_cost'),readOriginalRoll?.(c,q)))!==hash(request))throw Error('Exact elected target condition required before damage claim');
  }
  // SRD pp. 47,50: the authenticated owner result, not a new set of
  // target rolls, determines each hit before the one damage claim.
  let mixedRoll=null,childPlan=null;
  if(mixed){
   const roll=readOriginalRoll?.(c,q),result=verifiedResult;
   if(!roll||roll.requestRef!==q||roll.actorId!==request.actorId||result?.id!==roll.id||
      result.requestRef!==q||result.success!==true||!['Hope','Fear','Critical'].includes(result.duality)||
      result.difficulty!==Math.min(...mixed.proof.targets.map(t=>t.difficulty)))throw Error('Exact recorded mixed owner roll required');
   const comparison=attackCohortHitPlan(result.total,result.duality==='Critical',mixed.proof.targets.map(t=>t.difficulty));
   if(!comparison.anyHit)throw Error('Exact successful mixed owner roll required');
   mixedRoll={rollRef:roll.id,rollHash:hash(roll),resultHash:hash(result),hits:comparison.hits};
   if(aggregate)childPlan=aggregateChildPlan(q,mixed.proof,result.total,result.duality==='Critical');
  }
  const recovery=qualified&&!mixed?successRecoveryTerms(c,q,request):null;
  const attackRider=qualified?pendingSuccessfulAttackRider(db,c,request.actorId,readPcLife(c,request.actorId).life.ownerUserId,q):null;
  const criticalHpRecovery=qualified&&!mixed&&!qualified.peerTarget?(qualified.targets??[qualified]).find(v=>v.criticalHpRecovery)?.criticalHpRecovery:null;
  const conditionalDamageDice=qualified?(qualified.targets??[qualified]).filter(v=>v.meleeDamageDie).map(v=>({targetId:v.npcId,source:v.meleeDamageDie})):[];
  const areaStressHash=qualified?.areaStress?hash(qualified.areaStress):null,areaHpHash=qualified?.areaHp?hash(qualified.areaHp):null,areaReactionHash=qualified?.areaReaction?hash(qualified.areaReaction):null;
  const successHopeCost=successfulHopeCost(qualified);
  const successStressCost=qualified?.successProficiency&&!qualified.successGoldCost?{feature:qualified.successProficiency.feature,amount:qualified.successProficiency.amount}:null;
  const selection=qualified&&damageTypeSelection(c,q,qualified.weapon);
  if(coating)weaponCoatings.reserve(c,request.actorId,coating,q);
  const row={id:claimKey(q),kind:'native_pc_attack_damage_claim',campaignId:c,requestRef:q,status:'claimed',...(attackRider?{attackRider,requestHash:hash(request)}:{}),...(peer?{peerTargetHash:hash(peer),requestHash:hash(request)}:{}),...(mixed?{hostileCohortHash:hash(mixed.proof),mixedRoll,...(aggregate?{requestHash:hash(request),childPlan}: {})}:{}),...(coating?{coating}:{}),...(qualified?.conversion?{conversion:qualified.conversion,requestHash:hash(request)}:{}),...(recovery?{successRecovery:recovery.rule,...(recovery.trigger?{recoveryTrigger:recovery.trigger}:{}),...(recovery.review?{recoveryReview:recovery.review}:{}),requestHash:hash(request)}:{}),...(criticalHpRecovery?{criticalHpRecovery,requestHash:hash(request)}:{}),...(conditionalDamageDice.length?{conditionalDamageDice,requestHash:hash(request)}:{}),...(selection?{damageTypeSelection:selection,requestHash:hash(request)}:{}),...(qualified?.damageTaxonomy?{damageTaxonomyHash:hash(qualified.damageTaxonomy),requestHash:hash(request)}:{}),...(areaStressHash?{areaStressHash,requestHash:hash(request)}:{}),...(areaHpHash?{areaHpHash,requestHash:hash(request),...(qualified.areaHp.self?{selfDirectHp:sourceWeaponDamageRule(qualified.weapon).areaHp.amount}:{})}:{}),...(areaReactionHash?{areaReactionHash,requestHash:hash(request)}:{}),...(successHopeCost?{successHopeCost,requestHash:hash(request)}:{}),...(qualified?.successCondition?{successCondition:qualified.successCondition}:{}),...(qualified?.successDrain?{successDrain:qualified.successDrain}:{}),...(successStressCost?{successStressCost,successProficiency:qualified.successProficiency,requestHash:hash(request)}:{}),...(qualified?.successGoldCost?{successGoldCost:qualified.successGoldCost,successProficiency:qualified.successProficiency,requestHash:hash(request)}:{})};
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
  return row;
 });}
 // SRD pp. 47-50,53: persist a complete native weapon draw before
 // settlement. Reuse the same claim for qualified stationary recovered
 // singular and aggregate attacks whose damage is one weapon roll.
 // Existing paid additional-target costs and independent child defenses
 // retain their native owners; incomplete claims never redraw.
 function baseDamageInputs(c,q,r,main,result,mixed=null){
  const binding=read(c,'owner-action-binding:'+hash(q)),plan=binding&&read(c,binding.planRef??'owner-action-plan:'+hash([c,binding.sourceRef])),roll=readOriginalRoll?.(c,q);
  const aggregate=!!mixed?.proof.peerDefenders&&mixed.proof.targets.every(t=>['pc','npc'].includes(t.kind));
  if(!plan||(!aggregate&&!plan.recoveredPeerEvidence)||(!aggregate&&(!main.peerTarget||main.targets))||main.coating||main.meleeDamageDie||main.slotDamage||main.successProficiency||main.successGoldCost||main.successCondition||main.successDrain||main.areaReaction||main.areaStress||main.areaHp||main.forcedMovement||main.conversion||r.thrown||(!aggregate&&attackPreRollPayment(r))||plan.input.effect.movement||plan.input.effect.movementAfter||plan.input.effect.movementOnSuccess||plan.successCostReview||readReviewChoice?.(c,q)||readReviewNotice?.(c,q)||pendingSuccessfulAttackRider(db,c,r.actorId,readPcLife(c,r.actorId).life.ownerUserId,q))return null;
  if(binding.planHash!==hash(plan)||binding.requestRef!==q||hash(plan.input.effect.request)!==hash(r)||!roll||roll.requestRef!==q||result?.id!==roll.id||result.requestRef!==q||result.success!==true||!['Hope','Fear','Critical'].includes(result.duality))throw Error('Exact owner damage draw source required');
  let targetProof;
  if(aggregate){
   // SRD pp. 93-94: ordinary NPC damage shares the atomic attack;
   // Minion overflow additionally selects a cohort and remains held.
   if(main.targets.some(t=>!t.peerTarget&&(!t.profile?.template||t.profile.template.type==='Minion')))return null;
   const payment=readCost(c,q);
   if(hash(plan.hostileCohort)!==hash(mixed.proof)||payment?.requestHash!==hash(r)||!attackPreRollPayment(r)||main.targets.some(t=>t.coating||t.meleeDamageDie||t.slotDamage||t.conversion||t.areaReaction||t.areaStress||t.areaHp||sourceWeaponDamageRule(t.weapon)))throw Error('Exact paid aggregate damage draw source required');
   targetProof={hostileCohortHash:hash(mixed.proof),paymentHash:hash(payment)};
  }else{
   if(!main.recoveredPeerEvidence||!main.peerPreAttack)throw Error('Exact recovered damage draw source required');
   targetProof={peerTargetHash:hash(main.peerTarget),rangeHash:hash(main.range),paymentHash:hash(main.peerPreAttack)};
  }
  return {campaignId:c,requestRef:q,requestHash:hash(r),bindingHash:hash(binding),planHash:hash(plan),rollRef:roll.id,rollHash:hash(roll),resultHash:hash(result),total:result.total,duality:result.duality,...targetProof,weapon:main.weapon,proficiency:main.proficiency,agility:main.agility,level:main.level,devastating:r.devastating===true};
 }
 function baseDamage(frame,rng){return pcWeaponDamage(frame.weapon,frame.proficiency,frame.duality==='Critical',rng,{agility:frame.agility,level:frame.level,devastating:frame.devastating});}
 function replayRecordedDamage(record,frame){
  if(!record||hash(record.frame)!==hash(frame)||!Array.isArray(record.faces))throw Error('Exact recorded attack damage required; no redraw');
  let i=0;const damage=baseDamage(frame,sides=>{const v=record.faces[i++];if(!exact(v,'sides,value')||v.sides!==sides||!Number.isSafeInteger(v.value)||v.value<1||v.value>sides)throw Error('Recorded attack damage sides changed');return v.value;});
  if(i!==record.faces.length||hash(damage)!==record.damageHash)throw Error('Recorded attack damage receipt mismatch');return damage;
 }
 function prepareDamage(c,q,args){
  const {request:r,options:o,verifiedResult:result,check}=args;
  const binding=read(c,'owner-action-binding:'+hash(q)),plan=binding&&read(c,binding.planRef??'owner-action-plan:'+hash([c,binding.sourceRef]));
  if((plan?.recoveredPeerEvidence||plan?.hostileCohort?.peerDefenders)&&args.recoveryOnly===true&&!read(c,claimKey(q)))throw Error('No recorded attack damage claim; recovery cannot draw');
  if(!plan||(!plan.recoveredPeerEvidence&&!plan.hostileCohort?.peerDefenders)||(!plan.hostileCohort?.peerDefenders&&!r?.peerTargetRef)||plan.input.effect.movement||plan.input.effect.movementAfter||plan.input.effect.movementOnSuccess)return claim(c,q,args);
  const capture=()=>{check();const mixed=mixedFrameForRequest(c,q,r,o);return baseDamageInputs(c,q,r,mixed?.frame??qualify(r,o,q),result,mixed);};
  const input=capture();if(!input)return claim(c,q,args);
  const prior=read(c,claimKey(q));
  if(prior){const {recordedDamage,...original}=prior;if(original.status!=='claimed'||original.requestHash!==hash(r)||original.peerTargetHash!==input.peerTargetHash||original.hostileCohortHash!==input.hostileCohortHash)throw Error('Damage claim requires reconciliation; no redraw');replayRecordedDamage(recordedDamage,{...input,claimHash:hash(original)});return prior;}
  const original=claim(c,q,args),frame={...input,claimHash:hash(original)};
  const stable=()=>{if(hash(capture())!==hash(input))throw Error('Attack damage authority changed');};
  stable();if(hash(read(c,original.id))!==hash(original)||typeof o.rng!=='function')throw Error('Exact new damage claim and RNG required');
  const faces=[],damage=baseDamage(frame,sides=>{stable();if(hash(read(c,original.id))!==hash(original))throw Error('Attack damage claim changed');const value=o.rng(sides);faces.push({sides,value});return value;}),recordedDamage={frame,faces,damageHash:hash(damage)};
  return tx(stable,()=>{if(hash(read(c,original.id))!==hash(original))throw Error('Attack damage claim changed');const row={...original,recordedDamage};db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(row),c,original.id);return row;});
 }
 // Runs inside the owner settlement transaction.
 function commit(r,o,{requestRef:q,proof,critical,total,duality,movementReceipt=null}){
  const c=r.campaignId,prior=read(c,effectKey(q));if(prior)return prior;
  const k=read(c,claimKey(q));if(k?.status!=='claimed')throw Error('Damage claim requires reconciliation; no redraw');
  if(typeof o.rng!=='function')throw Error('Native RNG authority required');
  // SRD pp. 53,60,64: declining a distinct hit cost does not alter the
  // original paid pre-roll declaration. Verify the immutable plan and exact
  // recorded election before comparing the payment's original request hash.
  if(attackPreRollPayment(r)){
   const cost=readCost(c,q);
   if(cost?.requestHash!==hash(r)){
    const binding=read(c,'owner-action-binding:'+hash(q)),plan=binding&&read(c,binding.planRef??'owner-action-plan:'+hash([c,binding.sourceRef]));
    if(!plan?.successCostReview||binding.planHash!==hash(plan)||binding.requestRef!==q||plan.actorId!==r.actorId||plan.input.effect.kind!=='attack'||cost?.requestHash!==hash(plan.input.effect.request)||hash(attackPreRollPayment(plan.input.effect.request))!==hash(attackPreRollPayment(r))||hash(postHitAttackRequest(plan,readReviewNotice?.(c,q,'success_cost'),readReviewChoice?.(c,q,'success_cost'),readOriginalRoll?.(c,q)))!==hash(r))throw Error('Exact paid weapon attack receipt required');
   }
  }
  // SRD p. 51: an approach is committed first; the exact movement receipt
  // bridges sight only for the planned attack, not for subsequent actions.
  if(movementReceipt&&r.peerTargetRef){
   if(movementReceipt.rollProof?.requestRef!==q||movementReceipt.request?.gmSourceRef!==r.gmSourceRef||movementReceipt.request?.gmSourceRevision!==r.gmSourceRevision)throw Error('Exact bundled attack approach required');
   o={...o,bundledMovementReceipt:movementReceipt};
  }
  const mixed=mixedFrameForRequest(c,q,r,o),main=mixed?.frame??qualify(r,o,q),{proficiency,agility,level,coating,slotDamage,targets}=main;
  const aggregate=!!mixed?.proof.peerDefenders;
  const peer=aggregate?null:mixed?.frame.targets.find(t=>t.peerTarget)?.peerTarget??main.peerTarget;
  if(mixed&&k.hostileCohortHash!==hash(mixed.proof)||!mixed&&k.hostileCohortHash)throw Error('Exact claimed mixed cohort required');
  const childPlan=aggregate?aggregateChildPlan(q,mixed.proof,total,critical):null;
  if(aggregate&&(hash(k.childPlan)!==hash(childPlan)||k.requestHash!==hash(r))||!aggregate&&k.childPlan)throw Error('Exact aggregate defender damage claim required');
  if(main.forcedMovement?.rule.hopeCost){const paid=read(c,'action-roll:'+q);if(hash(k.successHopeCost)!==hash(successfulHopeCost(main))||k.requestHash!==hash(r)||hash(paid)!==proof.settlementHash||paid.successHopeCost?.claimRef!==k.id||paid.effects.hopeSpent!==k.successHopeCost.amount)throw Error('Exact successful movement Hope payment required');}
  if(main.successCondition){const paid=read(c,'action-roll:'+q);if(!paidConditionSourceValid(r,main.successCondition)||hash(k.successCondition)!==hash(main.successCondition)||k.requestHash!==hash(r)||hash(paid)!==proof.settlementHash||paid.successHopeCost?.claimRef!==k.id||hash(k.successHopeCost)!==hash(successfulHopeCost(main))||paid.effects.hopeSpent!==k.successHopeCost.amount)throw Error('Exact successful condition Hope payment required');}
  if(main.successDrain){const paid=read(c,'action-roll:'+q);if(hash(k.successDrain)!==hash(main.successDrain)||k.requestHash!==hash(r)||hash(paid)!==proof.settlementHash||paid.successHopeCost?.claimRef!==k.id||paid.effects.hopeSpent!==main.successDrain.hopeCost)throw Error('Exact successful resource transfer Hope payment required');}
  if(main.successProficiency){const paid=read(c,'action-roll:'+q);if(hash(k.successProficiency)!==hash(main.successProficiency)||k.requestHash!==hash(r)||hash(paid)!==proof.settlementHash||paid.evidence.result.success!==true||(main.successGoldCost?hash(k.successGoldCost)!==hash(main.successGoldCost):paid.successStressCost?.claimRef!==k.id||paid.effects.stressSpent!==main.successProficiency.amount))throw Error('Exact successful Proficiency payment required');}
  const overflow=overflowCandidates(r,o,main);
  const group=targets?attackCohortHitPlan(total,critical,targets.map(t=>t.defense.difficulty)):null;
  const successes=group?.hits;
  if(group&&!group.anyHit)throw Error('Exact successful multi-target attack roll required');
  if(mixed){
   const settlement=read(c,'action-roll:'+q),result=settlement?.evidence?.result,roll=readOriginalRoll?.(c,q);
   if(!roll||!result||result.total!==total||result.duality!==duality||critical!==(duality==='Critical')||
      settlement.playerGainsSuppressed!==true||settlement.effects.hopeGain!==0||settlement.effects.stressCleared!==0||
      settlement.successRecovery||settlement.criticalHpRecovery||settlement.fearHope||
      hash(settlement)!==proof.settlementHash||hash(k.mixedRoll)!==hash({rollRef:roll.id,rollHash:hash(roll),resultHash:hash(result),hits:successes})||
      proof.rollRef!==roll.id)throw Error('Exact claimed mixed roll and suppressed settlement required');
  }
  if(group&&main.successCondition&&!successes[0])throw Error('Exact successful selected condition target required');
  if(hash(coating??null)!==hash(k.coating??null))throw Error('Claimed weapon damage coating changed');
  const damageRule=sourceWeaponDamageRule(main.weapon),selection=damageTypeSelection(c,q,main.weapon),damageType=selection?.damageType??main.conversion?.damageType??main.weapon.damageType;
  if(hash(main.conversion??null)!==hash(k.conversion??null)||main.conversion&&k.requestHash!==hash(r))throw Error('Exact claimed weapon damage type conversion required');
  if(main.damageTaxonomy&&(k.damageTaxonomyHash!==hash(main.damageTaxonomy)||k.requestHash!==hash(r)))throw Error('Exact claimed damage taxonomy required');
  if(main.areaStress&&(k.areaStressHash!==hash(main.areaStress)||k.requestHash!==hash(r)))throw Error('Exact claimed area Stress required');
  if(main.areaHp&&(k.areaHpHash!==hash(main.areaHp)||k.requestHash!==hash(r)))throw Error('Exact claimed area HP required');
  if(hash(main.areaReaction?hash(main.areaReaction):null)!==hash(k.areaReactionHash??null)||main.areaReaction&&k.requestHash!==hash(r))throw Error('Exact claimed area reaction required');
  if(selection&&(hash(selection)!==hash(k.damageTypeSelection)||k.requestHash!==hash(r)))throw Error('Exact claimed damage type selection required');
  if((damageRule?.successRecovery||damageRule?.successRecoveryChoice)&&!main.peerTarget){
   const settlement=read(c,'action-roll:'+q),recovery=successRecoveryTerms(c,q,r);
   if(hash(k.successRecovery)!==hash(recovery.rule)||hash(k.recoveryTrigger??null)!==hash(recovery.trigger??null)||hash(k.recoveryReview??null)!==hash(recovery.review??null)||k.requestHash!==hash(r)||!settlement?.successRecovery||hash(settlement)!==proof.settlementHash)throw Error('Exact claimed successful attack recovery settlement required');
  }
  if(damageRule?.stressOnFearDamage&&(!['Hope','Fear','Critical'].includes(duality)||critical!==(duality==='Critical')))throw Error('Exact recorded Duality required for Poisonous damage');
  if(peer&&(k.peerTargetHash!==hash(peer)||k.requestHash!==hash(r)||read(c,'action-roll:'+q)?.playerGainsSuppressed!==true))throw Error('Exact claimed peer attack and no-player-gain settlement required');
  // SRD pp. 50,73: claim the qualified target/source pair before drawing.
  const conditionalDamageDice=(targets??[main]).filter(v=>v.meleeDamageDie).map(v=>({targetId:v.npcId,source:v.meleeDamageDie}));
  if(hash(k.conditionalDamageDice??[])!==hash(conditionalDamageDice)||conditionalDamageDice.length&&k.requestHash!==hash(r))throw Error('Exact claimed conditional damage dice required');
  const attackRider=pendingSuccessfulAttackRider(db,c,r.actorId,readPcLife(c,r.actorId).life.ownerUserId,q);
  if(hash(attackRider??null)!==hash(k.attackRider??null)||attackRider&&k.requestHash!==hash(r))throw Error('Exact claimed successful attack bonus required');
  let damage;
  if(k.recordedDamage){
   const {recordedDamage,...original}=k,settled=read(c,'action-roll:'+q),result=settled?.evidence?.result,input=baseDamageInputs(c,q,r,main,result,mixed);
   if(!input||input.total!==total||input.duality!==duality||critical!==(duality==='Critical')||proof.rollRef!==input.rollRef||proof.planHash!==input.planHash||hash(settled)!==proof.settlementHash)throw Error('Exact recorded damage settlement required');
   damage=replayRecordedDamage(recordedDamage,{...input,claimHash:hash(original)});
  }else damage=pcWeaponDamage(main.weapon,proficiency+(main.successProficiency?.proficiency??0)+(attackRider?.amount??0),critical,o.rng,{agility,level,devastating:r.devastating===true});
  if(main.successProficiency)damage.proficiencyBonus=main.successProficiency.proficiency;
  if(attackRider)damage.successfulAttackProficiency=attackRider.amount;
  if(coating){
   // SRD pp. 50,53,80-81: each coating contributes its die and critical maximum.
   const rolled=(coating.doses??[coating]).map(dose=>rollBonusDamageDie(dose,dose.sides,critical,o.rng));
   if(rolled.length===1)damage.coating=rolled[0];else damage.coatings=rolled;
   for(const dose of rolled){damage.criticalBonus+=dose.criticalBonus;damage.total+=dose.die+dose.criticalBonus;}
   weaponCoatings.consume(c,r.actorId,coating,q);
  }
  // One damage roll for the attack; only successful, qualifying targets receive
  // the extra die, exactly as other target-qualified damage riders.
  const qualifiedDice=conditionalDamageDice.filter(v=>!targets||successes[targets.findIndex(t=>t.npcId===v.targetId)]);
  const meleeBonus=qualifiedDice.length?rollBonusDamageDie({sources:qualifiedDice},qualifiedDice[0].source.amount,critical,o.rng):null;
  if(meleeBonus){damage.conditionalBonus=meleeBonus;if(!targets){damage.total+=meleeBonus.die+meleeBonus.criticalBonus;damage.criticalBonus+=meleeBonus.criticalBonus;}}
  if(!targets&&slotDamage){damage.secondary={feature:slotDamage.feature,amount:slotDamage.damage,itemHash:slotDamage.itemHash};damage.total+=slotDamage.damage;}
  if(main.peerTarget&&!mixed){
   // The attack roll and damage dice are committed; defender HP is NOT.
   // The affected owner chooses Armor through the existing incoming damage path.
   const riders=weaponTargetRiders(main.weapon,damage,duality,{paidDrain:!!main.successDrain});
   const row={id:effectKey(q),kind:'native_pc_attack',campaignId:c,sceneId:r.sceneId,actorId:r.actorId,npcId:r.npcId,requestRef:q,request:r,requestHash:hash(r),rollProof:proof,weapon:r.weapon,damage,damageType,...(k.recordedDamage?{recordedDamageHash:hash(k.recordedDamage)}:{}),...(main.attackMaterial?{attackMaterial:main.attackMaterial}:{}),...(main.weaponManifestation?{weaponManifestation:main.weaponManifestation}:{}),...(main.conversion?{conversion:main.conversion}:{}),...(attackRider?{attackRider}:{}),peerTarget:main.peerTarget,...(selection?{damageTypeSelection:selection}:{}),...(main.successGoldCost?{goldCost:main.successGoldCost}:{}),...(main.forcedMovement?{forcedMovement:main.forcedMovement}:{}),...(riders?{riders}:{}),effectsCommitted:true,publicationAuthority:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
   db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...k,status:'recorded',effectRef:row.id,...(row.severityStress?{severityStressHash:hash(row.severityStress)}:{})}),c,claimKey(q));
   if(row.forcedMovement)encounter.recordEffectMovement(row,o);
   if(row.goldCost)goldWallet.settleAttackCost(row,o.readCharacter(r.actorId).data.resources?.gold);
   return row;
  }
  function applyDamage(target,hit,extra=false){
   const {npc,npcId,profile}=target,mitigation=selection?target.mitigation[damageType]:target.mitigation,pool=read(c,resourceKey(npcId));
   if(!pool||pool.revision!==npc.resourceRevision||hash(pool.hp)!==hash(npc.hp))throw Error('Current NPC resources required');
   const conditional=targets&&meleeBonus?.sources.some(v=>v.targetId===npcId)?meleeBonus.die+meleeBonus.criticalBonus:0;
   const full=damage.total+(targets?target.slotDamage?.damage??0:0)+conditional;
   const raw=main.groupDamageMode==='half'?damageAfterMitigation(Math.max(0,full),'half'):full;
   const appliedDamage=hit&&!extra?damageAfterMitigation(Math.max(0,raw),mitigation):0;
   const severityMarks=npcHpMarks(profile.template.thresholds,appliedDamage,pool.hp.current,r.weapon.features);
   // SRD 2.0 p. 67 Nonlethal substitutes Stress for HP marks.
   // SRD 2.0 p. 94 Minion defeat is a separate any-damage rule.
   const nonlethal=damageRule?.replaceHpWithStress&&profile.template.type!=='Minion';
   // SRD pp. 50,68: Draining triggers on attack success, before ordinary
   // damage settlement. A full target Stress pool causes HP instead; only
   // an actual Stress mark gives the attacker recovery.
   const drain=hit&&!extra&&main.successDrain?imposedStressPlan(pool.stress,main.successDrain.amount):null;
   const hpAfterDrain=pool.hp.current-(drain?.hpMarked??0);
   // SRD 2.0 pp. 50, 58 (Scary), 60 (Burning), 69 (Poisonous), 93 (adversary Stress).
   const riders=hit&&!extra?weaponTargetRiders(main.weapon,damage,duality):null;
   // SRD p. 94: Minion direct defeat and overflow retain their existing path.
   const post=!extra&&profile.template.type!=='Minion'?postSeverityDamagePlan(severityMarks,hpAfterDrain,riders?{nonlethal:!!nonlethal,poisonous:riders.poisonous,stressOnHit:riders.stressOnHit}:null):null;
   const damageMarks=post?post.hpMarks:extra?1:nonlethal?0:Math.min(hpAfterDrain,severityMarks);
   const triggers=post?[...post.stressBatches]:weaponStressBatches(riders,nonlethal?severityMarks:0,damageMarks);
   // Veiled City MODERN_EQUIPMENT.md Disruptive; SRD pp. 50,93:
   // actual Severe damage after resistance/mitigation, not remaining HP
   // or raw dice. Minions have no Severe threshold. One imposed Stress
   // batch; the existing overflow arithmetic governs an exhausted pool.
   const severityRule=damageRule?.severityStress,thresholds=severityRule?damageThresholds(profile.template.thresholds):null;
   const severityStress=!!(hit&&!extra&&severityRule&&thresholds&&severityRule.taxonomy.some(k=>target.damageTaxonomy?.[k]===true)&&damageSeverityMarks(appliedDamage,thresholds.major,thresholds.severe)>=severityRule.minimumSeverity);
   if(severityStress)triggers.push(severityRule.amount);
   let hp={...pool.hp,current:hpAfterDrain-damageMarks},stress=drain?{...pool.stress,current:drain.after}:pool.stress,stressMarked=drain?.delta??0,stressOverflowHp=drain?.hpMarked??0;
   if(triggers.length){
    const batch=imposedStressBatchPlan(stress,triggers,hp.current);
    stress={...stress,current:batch.after};stressMarked+=batch.delta;
    if(batch.hpMarked){hp={...hp,current:hp.current-batch.hpMarked};stressOverflowHp+=batch.hpMarked;}
   }
   const marks=damageMarks+stressOverflowHp;
   if(marks||stressMarked)db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,resourceKey(npcId),JSON.stringify({...pool,hp,stress,revision:pool.revision+1}));
   return {...(targets||appliedDamage!==damage.total?{appliedDamage,mitigation}:{}),thresholds:profile.template.thresholds,
    hpBefore:pool.hp,hpAfter:hp,marks,defeated:hp.current===0,stressMarked,...(target.damageTaxonomy?{severityStress:{proof:target.damageTaxonomy,triggered:severityStress}}:{}),...(drain?{resourceTransfer:{rule:main.successDrain,targetStressBefore:pool.stress,targetStressAfter:{...pool.stress,current:drain.after},marked:drain.delta,hpOverflow:drain.hpMarked}}:{}),...(stressOverflowHp?{stressOverflowHp}:{})};
  }
  function conditionOutcome(target,hit,outcome){
   if(!hit||!damageRule?.targetCondition&&!main.successCondition)return outcome;
   const name=weaponTargetCondition(main.weapon,{...outcome,appliedDamage:outcome.appliedDamage??damage.total},target.npcId===r.npcId?main.successCondition:null);
   if(!name)return outcome;
   const historical=o.readHistoricalNpcConditionWindow(c,target.npcId),native=readNativeNpcConditionWindow(c,target.npcId);
   // Existing reader validates both windows, regardless of condition type.
   npcVulnerabilitySources(target.npcId,native,historical);
   const already=native.conditions.some(v=>v.status==='active'&&v.condition===name)||historical.conditions.some(v=>v.status==='active'&&v.data.cause.condition===name);
   return {...outcome,...(already?{conditionAlreadyPresent:name}:{appliedCondition:name})};
  }
  // SRD pp. 51,60,90: the one committed damage claim also owns the
  // reaction dice. A failed/abandoned claim is never drawn again.
  const areaReactionRolls=(main.areaReaction?.targets??[]).map(target=>({target,reaction:rollEncounterNpcReaction({...target,difficulty:damageRule.areaReaction.difficulty,rng:o.rng})}));
  const applied=targets?.map((target,index)=>target.peerTarget?null:conditionOutcome(target,successes[index],applyDamage(target,successes[index])));
  const outcomes=targets?.map((t,i)=>({npcId:t.npcId,label:t.label,hit:successes[i],difficulty:t.defense.difficulty,
   ...(t.peerTarget?{peer:true}:{}),...(t.slotDamage?{secondary:t.slotDamage}:{}),...applied[i]}));
  const primary=mixed?applied.find(Boolean):applied?.[0]??conditionOutcome(main,true,applyDamage(main,true));
  // SRD p. 94: each *directly damaged* Minion supplies its own overflow.
  // A miss supplies none. One candidate may be defeated only once, and
  // each must be in that contributing attack's selected reach. Closest
  // is the deterministic GM tie-break, not a printed mandatory rule.
  const extra=[],used=new Set();
  for(const [i,step] of (overflow?.steps??[]).entries()){
   const target=(targets??[main])[i],outcome=applied?.[i]??primary;
   if(target.peerTarget)continue;
   const eligible=selectMinionOverflow(overflow.candidates,{step:(!successes||successes[i])?step:0,damage:outcome.appliedDamage??damage.total,critical,total,used,reachable:v=>minionOverflowReach(target.weapon,target.range.band,v.range.band,{thrownRange:target.activation?.range??target.thrown?.range??null,passiveReach:target.passiveReach})});
   for(const v of eligible){used.add(v.npcId);extra.push({npcId:v.npcId,label:v.label,difficulty:v.defense.difficulty,...applyDamage(v,true,true)});}
  }
  // SRD pp. 50-51,60: reaction damage is not another attack roll or Minion
  // overflow source. Each failed reaction applies its own typed mitigation.
  const areaReactionOutcomes=areaReactionRolls.map(({target,reaction})=>{
   const {npc,npcId,profile,mitigation}=target,pool=read(c,resourceKey(npcId));
   if(!pool)throw Error('Current area reaction resource pool required');
   const raw=reaction.result.success?0:damageAfterMitigation(Math.max(0,damage.total),'half'),appliedDamage=damageAfterMitigation(raw,mitigation),marks=Math.min(pool.hp.current,npcHpMarks(profile.template.thresholds,appliedDamage,pool.hp.current,r.weapon.features));
   const hp={...pool.hp,current:pool.hp.current-marks};
   if(marks)db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,resourceKey(npcId),JSON.stringify({...pool,hp,revision:pool.revision+1}));
   return {actorId:npcId,controlRevision:npc.controlRevision,reaction,rawDamage:raw,appliedDamage,mitigation,hpBefore:pool.hp,hpAfter:hp,marks,defeated:hp.current===0};
  });
  // SRD pp. 50,63-65,93: mandatory area Stress uses the same resource
  // plan as direct weapon riders. Apply after direct damage, never to an
  // already defeated adversary. Disturbing fires for each directly defeated
  // creature, including a Minion defeated by this weapon's overflow.
  const areaOutcomes=[],areaHpOutcomes=[];
  const areaTriggers=main.areaStress?(damageRule.areaStress.trigger==='hit'?1:Number(primary.defeated)+extra.filter(v=>v.defeated).length):0;
  for(let trigger=0;trigger<areaTriggers;trigger++){
   for(const npc of main.areaStress.targets){
    const pool=read(c,resourceKey(npc.actorId));
    if(!pool)throw Error('Current area Stress resource pool required');
    if(pool.hp.current<=0)continue;
    const plan=imposedStressPlan(pool.stress,1),hp={...pool.hp,current:pool.hp.current-plan.hpMarked},stress={...pool.stress,current:plan.after};
    db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,resourceKey(npc.actorId),JSON.stringify({...pool,hp,stress,revision:pool.revision+1}));
    areaOutcomes.push({trigger,actorId:npc.actorId,controlRevision:npc.controlRevision,hpBefore:pool.hp,hpAfter:hp,stressBefore:pool.stress,stressAfter:stress,stressMarked:plan.delta,stressOverflowHp:plan.hpMarked,defeated:hp.current===0});
   }
  }
  // SRD pp. 50-51,64: compulsory direct HP uses the same native marked
  // resource arithmetic (NPC HP is stored as remaining slots). No damage die,
  // resistance, threshold, armor, or additional Minion overflow for this mark.
  for(const npc of main.areaHp?.targets??[]){
   const pool=read(c,resourceKey(npc.actorId));if(!pool)throw Error('Current area HP resource pool required');
   if(pool.hp.current<=0)continue;
   const marked=nativeResourcePlan({current:pool.hp.max-pool.hp.current,max:pool.hp.max},damageRule.areaHp.amount,{overflow:'cap'}),hp={...pool.hp,current:pool.hp.max-marked.after};
   db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,resourceKey(npc.actorId),JSON.stringify({...pool,hp,revision:pool.revision+1}));
   areaHpOutcomes.push({actorId:npc.actorId,controlRevision:npc.controlRevision,hpBefore:pool.hp,hpAfter:hp,marks:marked.delta,defeated:hp.current===0});
  }
  // Preserve the directly observed target's complete actual result in the
  // ordinary attack summary, without projecting the private area cohort.
  const directArea=areaOutcomes.filter(v=>v.actorId===r.npcId);
  const stressSummary=directArea.length?{...primary,hpAfter:directArea.at(-1).hpAfter,marks:primary.marks+directArea.reduce((n,v)=>n+v.stressOverflowHp,0),defeated:directArea.at(-1).defeated,stressMarked:primary.stressMarked+directArea.reduce((n,v)=>n+v.stressMarked,0),...(directArea.some(v=>v.stressOverflowHp)?{stressOverflowHp:(primary.stressOverflowHp??0)+directArea.reduce((n,v)=>n+v.stressOverflowHp,0)}:{})}:primary;
  const directHp=areaHpOutcomes.find(v=>v.actorId===r.npcId),summarized=directHp?{...stressSummary,hpAfter:directHp.hpAfter,marks:stressSummary.marks+directHp.marks,defeated:directHp.defeated,directHpMarks:directHp.marks}:stressSummary;
  const row={id:effectKey(q),kind:'native_pc_attack',campaignId:c,sceneId:r.sceneId,actorId:r.actorId,npcId:r.npcId,requestRef:q,request:r,requestHash:hash(r),rollProof:proof,weapon:r.weapon,damage,damageType,...(k.recordedDamage?{recordedDamageHash:hash(k.recordedDamage)}:{}),...(main.attackMaterial?{attackMaterial:main.attackMaterial}:{}),...(main.weaponManifestation?{weaponManifestation:main.weaponManifestation}:{}),...(main.conversion?{conversion:main.conversion}:{}),...(attackRider?{attackRider}:{}),...(main.areaHp?{areaHp:{feature:damageRule.feature,evidenceHash:k.areaHpHash,outcomes:areaHpOutcomes},...(main.areaHp.self?{selfDirectHp:damageRule.areaHp.amount}:{})}:{}),...(main.areaReaction?{areaReaction:{feature:damageRule.feature,evidenceHash:k.areaReactionHash,outcomes:areaReactionOutcomes}}:{}),...(main.forcedMovement?{forcedMovement:main.forcedMovement}:{}),...(main.areaStress?{areaStress:{feature:damageRule.feature,evidenceHash:k.areaStressHash,triggers:areaTriggers,outcomes:areaOutcomes}}:{}),...(selection?{damageTypeSelection:selection}:{}),...(main.successGoldCost?{goldCost:main.successGoldCost}:{}),
   // SRD 2.0 pp. 47-49,93-96; Veiled City WEIGHTED_LORE_FRAMEWORK sections 4-5,7.
   // Preserve resolved target control ancestry for native interaction salience.
   // No extra marks, dice, action, knowledge or target authority.
   targetBindings:(targets??[main]).filter((t,i)=>!t.peerTarget&&(!targets||successes[i])).map(t=>({actorId:t.npcId,controlRevision:t.npc.controlRevision})),
   ...(mixed?{hostileCohort:mixed.proof,...(!aggregate&&successes[targets.findIndex(t=>t.peerTarget)]?{peerTarget:peer}:{})}:{}),
   ...(!mixed?summarized:{}),...(outcomes?{targets:outcomes}:{}),...(extra.length?{minionOverflow:extra}:{}),effectsCommitted:true,publicationAuthority:false};
  if(aggregate){
   const children=childPlan.map(d=>aggregateChild(row,d,targets[d.targetIndex].peerTarget));
   row.peerChildRefs=children.map((child,i)=>({...childPlan[i],childHash:hash(child)}));
   for(const child of children)db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,child.id,JSON.stringify(child));
  }
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));
  db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...k,status:'recorded',effectRef:row.id,...(row.severityStress?{severityStressHash:hash(row.severityStress)}:{})}),c,claimKey(q));
  if(row.forcedMovement)encounter.recordEffectMovement(row,o);
  if(row.goldCost)goldWallet.settleAttackCost(row,o.readCharacter(r.actorId).data.resources?.gold);
  if(damageRule?.targetCondition||main.successCondition)recordAttackConditions(row);
  return row;
 }
 return Object.freeze({inspectPeerPreAttackDefense,inspectAggregatePeerPreAttackDefense,inspectRecoveredAggregatePeerCohort,readAggregatePeerPreAttackPayment,readPeerPreAttackPayment,inspectAttackCohort:(r,o)=>inspectAttackCohort(r,o),previewMixedCohort,inspectWeaponActivation:(c,a,weapon,ref,o)=>{const actor=o.readActorSnapshot(c,a),source=weaponAttackActivationOptions(actor?.data,weapon).find(v=>v.ref===ref);if(!source||actor.ownerUserId!==readPcLife(c,a)?.life.ownerUserId)throw Error('Exact equipped range attachment required');return limited.inspect(c,a,actor.ownerUserId,source);},claimEquipmentActivation:(c,a,u,q,attempt,source,request)=>limited.claim(c,a,u,q,attempt,source,request),readEquipmentActivation:limited.read,readRecoveryTrigger,prepareRecoveryTrigger,successRecoveryTerms,payPcAttackCost:payCost,readPcAttackCost:readCost,previewPcAttack:preview,previewForcedMovement:(r,o,qRef=null)=>{
  const effect=qualify(r,o,qRef).forcedMovement;
  if(!effect||!qRef)return effect;
  // Prospective geometry retains its original uncommitted receipt identity.
  // Only the exact generated preview ref is normalized; actual committed
  // attack and movement receipts retain their native request identity.
  const previewRef='pc-attack:'+hash(qRef);
  return {...effect,after:effect.after.map((range,i)=>range.movementRef===previewRef&&hash(range)!==hash(effect.before[i])?{...range,movementRef:null}:range)};
 },claimPcAttackDamage:prepareDamage,readPcAttackDamageClaim:(c,q)=>read(c,claimKey(q)),commitPcAttack:commit,readPcAttack:(c,q)=>{const row=read(c,effectKey(q));if(row){verifySuccessfulAttackRider(db,c,row);const claim=read(c,claimKey(q));
 if(row.recordedDamageHash||claim?.recordedDamage){
  if(!claim?.recordedDamage||row.recordedDamageHash!==hash(claim.recordedDamage))throw Error('Exact committed attack damage record required');
  const {recordedDamage,effectRef,...rest}=claim,frame=recordedDamage.frame,b=read(c,'owner-action-binding:'+hash(q)),roll=readOriginalRoll?.(c,q),settled=read(c,'action-roll:'+q),result=settled?.evidence?.result;
  if(rest.status!=='recorded'||effectRef!==row.id||(row.hostileCohort?(!row.hostileCohort.peerDefenders||!row.hostileCohort.targets.every(t=>['pc','npc'].includes(t.kind))||row.minionOverflow||frame.hostileCohortHash!==hash(row.hostileCohort)||frame.hostileCohortHash!==rest.hostileCohortHash||frame.paymentHash!==hash(readCost(c,q))||frame.peerTargetHash!==undefined):(!row.peerTarget||frame.hostileCohortHash!==undefined||frame.peerTargetHash!==hash(row.peerTarget)))||frame.campaignId!==c||frame.requestRef!==q||frame.claimHash!==hash({...rest,status:'claimed'})||frame.requestHash!==hash(row.request)||frame.bindingHash!==hash(b)||frame.planHash!==row.rollProof?.planHash||frame.rollRef!==roll?.id||frame.rollHash!==hash(roll)||frame.resultHash!==hash(result)||frame.total!==result?.total||frame.duality!==result?.duality||hash(settled)!==row.rollProof?.settlementHash||hash(replayRecordedDamage(recordedDamage,frame))!==hash(row.damage))throw Error('Exact committed attack damage ancestry required');
 }
 if(row.hostileCohort||claim?.hostileCohortHash){
  const cohort=row.hostileCohort,b=read(c,'owner-action-binding:'+hash(q)),p=b&&read(c,b.planRef??'owner-action-plan:'+hash([c,b.sourceRef])),settled=read(c,'action-roll:'+q),result=settled?.evidence?.result;
  if(!cohort||!p||hash(p)!==b.planHash||hash(p.hostileCohort)!==hash(cohort)||claim?.status!=='recorded'||claim.effectRef!==row.id||claim.requestHash!==hash(row.request)||claim.hostileCohortHash!==hash(cohort)||settled?.playerGainsSuppressed!==true||!result?.success||hash(settled)!==row.rollProof?.settlementHash)throw Error('Exact committed mixed cohort ancestry required');
  const {hits,requiredDefenders}=attackCohortDefenderPlan(result.total,result.duality==='Critical',cohort.targets);
  const roll=readOriginalRoll?.(c,q);if(!roll||hash(claim.mixedRoll)!==hash({rollRef:roll.id,rollHash:hash(roll),resultHash:hash(result),hits})||row.rollProof.rollRef!==roll.id||settled.effects.hopeGain!==0||settled.effects.stressCleared!==0||settled.successRecovery||settled.criticalHpRecovery||settled.fearHope)throw Error('Exact saved mixed roll and gain suppression required');
  if(!Array.isArray(row.targets)||row.targets.length!==hits.length||row.targets.some((t,i)=>t.npcId!==cohort.targets[i].actorId||t.difficulty!==cohort.targets[i].difficulty||t.hit!==hits[i]||Boolean(t.peer)!==(cohort.targets[i].kind==='pc')))throw Error('Exact committed mixed target outcomes required');
  // The existing executable path still owns one affected defender only.
  // A complete aggregate child settlement must be integrated before widening.
  if(cohort.peerDefenders){
   const expected=aggregateChildPlan(q,cohort,result.total,result.duality==='Critical');
   if(row.peerTarget||claim.peerTargetHash||hash(claim.childPlan)!==hash(expected)||!Array.isArray(row.peerChildRefs)||row.peerChildRefs.length!==expected.length)throw Error('Exact aggregate child receipt set required');
   const saved=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND source LIKE ?").all(c,row.id+':peer:%');
   if(saved.length!==expected.length)throw Error('Exact aggregate child receipt count required');
   for(const [i,d] of expected.entries()){
    const child=read(c,d.id),ref=row.peerChildRefs[i];
    if(!child||hash(child)!==hash(aggregateChild(row,d,child.peerTarget))||hash(ref)!==hash({...d,childHash:hash(child)}))throw Error('Exact aggregate child receipt ancestry required');
   }
  }else if(row.peerChildRefs||claim.childPlan||requiredDefenders.length>1||Boolean(row.peerTarget)!==(requiredDefenders.length===1)||row.peerTarget&&(row.peerTarget.actorId!==requiredDefenders[0].actorId||claim.peerTargetHash!==hash(row.peerTarget)))throw Error('Exact mixed defender hit required');
 }if(row.severityStress||claim?.damageTaxonomyHash){if(!row.severityStress||claim?.status!=='recorded'||claim.effectRef!==row.id||claim.requestHash!==hash(row.request)||claim.damageTaxonomyHash!==hash(row.severityStress.proof)||claim.severityStressHash!==hash(row.severityStress))throw Error('Exact committed severity Stress taxonomy required');}
if(row.conversion||claim?.conversion){const settlement=read(c,'action-roll:'+q);if(hash(row.conversion??null)!==hash(claim?.conversion??null)||claim.requestHash!==hash(row.request)||row.damageType!==row.conversion.damageType||claim.status!=='recorded'||claim.effectRef!==row.id||settlement?.actionAfter?.actorId!==row.actorId||hash(settlement)!==row.rollProof?.settlementHash||!weaponCoatings.verifyConversion(c,row.actorId,settlement.actionAfter.ownerUserId,row.weapon,row.conversion))throw Error('Exact committed weapon type conversion required');}}if(row&&!row.peerTarget&&(sourceWeaponDamageRule(row.weapon)?.targetCondition||row.request.successCondition))verifyAttackConditions(row);if(row&&sourceWeaponDamageRule(row.weapon)?.damageTypeChoices){const choice=damageTypeSelection(c,q,row.weapon),claim=read(c,claimKey(q));if(row.damageType!==choice.damageType||hash(row.damageTypeSelection)!==hash(choice)||hash(claim?.damageTypeSelection)!==hash(choice)||claim?.requestHash!==hash(row.request))throw Error('Exact committed damage type ancestry required');}if(row?.areaReaction){const claim=read(c,claimKey(q));if(claim?.areaReactionHash!==row.areaReaction.evidenceHash||claim.requestHash!==hash(row.request)||row.areaReaction.outcomes.some(v=>inspectNativeNpcReaction(v.reaction).target.key!==v.actorId))throw Error('Exact committed area reaction ancestry required');}return row;}});
}
