// Rule reference (native audit):
// SRD 2.0 pp. 48, 52-53: Spellcast, conditions, stacking/duration. Veiled City content/CARDS/DOMAINS/HEX.md: Jinx
// GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: Null Foam and All Lanes Stop where applicable. Historical records preserve source-specific durations.
import {createHash} from 'node:crypto';
import {featureRollSource} from './feature-roll-source.js';
import {armorSpellcastBonus,armorPaidSpellcastOdds} from './srd-armor-profiles.js';
import {createConditionSourceReader,npcVulnerabilitySources} from './condition-history.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** Compulsory Spellcast modifiers. Condition inspection must validate committed ancestry;
 * this adapter never treats sheet strings or model classifications as native evidence.
 */
export function createSpellcastConditionModifiers({catalog,readRollIdentity,readConditionRefs,inspectCondition,readConditionWindow=null}){
 if(typeof catalog?.findDomainCard!=='function'||typeof readRollIdentity!=='function'||(readConditionWindow===null?[readConditionRefs,inspectCondition].some(f=>typeof f!=='function'):typeof readConditionWindow!=='function'))throw new TypeError('Native card, roll identity and complete condition authorities required');
 function capture(source,a,actor,previewBinding=null){
  if(a.campaignId!==source.campaign||a.sceneId!==source.scene||a.sourceRef!==source.id||a.sourceRevision!==source.revision||a.actorId!==actor.actorId||actor.ownerUserId!==source.principal||!source.actors.includes(a.actorId))throw new Error('Native Spellcast actor/source scope required');
  const binding=previewBinding??readRollIdentity(source.campaign,a.id);
  if(!binding||Object.keys(binding).sort().join(',')!=='adjudicationHash,feature,slot,source_hash'||binding.adjudicationHash!==hash(a))throw new Error('Exact reviewed native Spellcast locator required');
  const {adjudicationHash,...locator}=binding,identity=featureRollSource(catalog,{id:actor.actorId,data:actor.data},locator);
  if(identity.trait.toLowerCase()!==a.trait.toLowerCase())throw new Error('Actual Spellcast subclass trait required');
  const window=readConditionWindow?.(source.campaign,actor.actorId),listing=readConditionWindow?window:readConditionRefs(source.campaign,actor.actorId);
  if(readConditionWindow&&(window?.family!=='pc_native_condition'||!Array.isArray(window.conditions)||window.conditions.length!==window.refs?.length))throw new Error('Complete native condition snapshot required');
  if(listing?.complete!==true||!Array.isArray(listing.refs)||listing.refs.length>256||listing.refs.some(r=>typeof r!=='string'||!r||r.length>256)||new Set(listing.refs).size!==listing.refs.length)throw new Error('Complete unique native condition discovery required');
  const conditions=listing.refs.map((ref,index)=>{
   const row=window?window.conditions[index]:inspectCondition(source.campaign,ref);
   if(!row||row.record_key!==ref||row.subject_key!==actor.actorId||!['active','expired','cleared'].includes(row.status)||!row.data)throw new Error('Ancestry-qualified native actor condition required');
   if(row.status!=='active'||row.data.cause?.spellcast_disadvantage!==true)return null;
   if(row.data.cause.condition!=='Restrained'||row.data.cause.expiry!=='until_freed')throw new Error('Native compulsory Spellcast condition required');
   return {ref,fingerprint:hash(row.data)};
  }).filter(Boolean).sort((x,y)=>x.ref.localeCompare(y.ref));
  const material={adjudicationHash,identityHash:identity.identity_hash,conditions},fingerprint=hash(material),ref=`spellcast-condition-odds:${hash([source.campaign,a.id,a.revision,actor.actorId])}`;
  const modifiers=conditions.length?[{id:ref,revision:fingerprint,stackKey:`spellcast-condition:${a.id}`,kind:'disadvantage',amount:1,evidenceHash:fingerprint}]:[];
  // SRD 2.0 p. 74 and Veiled City MODERN_EQUIPMENT.md (Armor), Channeling:
  // the already verified Spellcast identity supplies eligibility.
  const armor=armorSpellcastBonus(actor.data);
  if(armor){
   const evidenceHash=hash([adjudicationHash,identity.identity_hash,armor]);
   const id='spellcast-armor:'+hash([source.campaign,a.id,a.revision,actor.actorId]);
   modifiers.push({id,revision:evidenceHash,stackKey:'spellcast-armor:'+a.id,kind:'flat',amount:armor.amount,evidenceHash});
  }
  // SRD p. 73: opt-in paid odds, only after verified Spellcast identity.
  const paidRefs=a.modifierRefs.filter(ref=>ref.startsWith('spellcast-paid-odds:'));
  if(paidRefs.length){
   const paid=armorPaidSpellcastOdds(actor.data);
   if(paidRefs.length!==1||paid?.ref!==paidRefs[0])throw Error('Exact equipped paid Spellcast modifier required');
   const evidenceHash=hash([adjudicationHash,identity.identity_hash,paid]);
   modifiers.push({id:paid.ref,revision:evidenceHash,stackKey:'spellcast-paid-odds:'+a.id,kind:paid.kind,amount:paid.amount,evidenceHash});
  }
  return modifiers;
 }
 function current(source,a,actor,binding=null){const first=capture(source,a,actor,binding);if(hash(capture(source,a,actor,binding))!==hash(first))throw new Error('Native Spellcast condition evidence changed');return first;}
 return Object.freeze({readMandatoryRefs:(s,a,actor)=>current(s,a,actor).map(row=>row.id),inspectModifier(s,a,ref,actor){const row=current(s,a,actor).find(value=>value.id===ref);if(!row)throw new Error('Current compulsory Spellcast modifier reference required');return row;},
  // Native preflight only: current roll terms still require the persisted identity.
  previewMandatoryRefs(source,a,actor,locator){if(!locator||Object.keys(locator).sort().join(',')!=='feature,slot,source_hash')throw new Error('Exact native Spellcast locator required');return current(source,a,actor,{adjudicationHash:hash(a),...structuredClone(locator)}).map(row=>row.id);}
 });
}

/** Actual legacy family binding. Native snapshots never leave this adapter as model context. */
export function createLegacySpellcastConditionModifiers({repository,catalog,adjudications,sourceAuthority,readActorSnapshot,actionStore}){
 if(typeof adjudications?.readRollIdentity!=='function'||typeof sourceAuthority?.revalidate!=='function'||typeof readActorSnapshot!=='function')throw new TypeError('Native persisted roll identity, source and actor authorities required');
 const history=createConditionSourceReader(repository,actionStore),modifiers=createSpellcastConditionModifiers({catalog,readRollIdentity:adjudications.readRollIdentity,readConditionWindow:history.inspectPcConditionWindow});
 function run(source,a,actor,inspect){
  if(!sourceAuthority.revalidate(source))throw new Error('Current native roll source required');
  const current=readActorSnapshot(source.campaign,a.actorId);
  if(actor&&hash(actor)!==hash(current))throw new Error('Exact current native roll actor required');
  const result=inspect(current);
  if(!sourceAuthority.revalidate(source)||hash(readActorSnapshot(source.campaign,a.actorId))!==hash(current))throw new Error('Native roll source or actor changed');
  return result;
 }
 return Object.freeze({
  readMandatoryRefs:(s,a,actor)=>run(s,a,actor,current=>modifiers.readMandatoryRefs(s,a,current)),
  inspectModifier:(s,a,ref,actor)=>run(s,a,actor,current=>modifiers.inspectModifier(s,a,ref,current)),
  previewMandatoryRefs:(s,a,locator)=>run(s,a,null,current=>modifiers.previewMandatoryRefs(s,a,current,locator))
 });
}

/** Shared current target-odds adapter. Actual native target identity and both
 * ancestry-qualified condition stores supply the facts; no sheet string, model
 * classification or unscoped target body can become an advantage source. */
export function createNativeFeatureConditionModifiers({repository,catalog,adjudications,sourceAuthority,readActorSnapshot,actionStore,inspectTarget}){
 if(typeof adjudications?.readTargetIdentity!=='function'||typeof actionStore?.readNativeNpcConditionWindow!=='function'||typeof inspectTarget!=='function')throw new TypeError('Native target identity and condition authorities required');
 const legacy=createLegacySpellcastConditionModifiers({repository,catalog,adjudications,sourceAuthority,readActorSnapshot,actionStore}),history=createConditionSourceReader(repository,actionStore);
 function targetOdds(source,a,actor,previewTarget=null){
  if(sourceAuthority.revalidate(source)!==true||a.campaignId!==source.campaign||a.sceneId!==source.scene||a.sourceRef!==source.id||a.sourceRevision!==source.revision||!source.actors.includes(a.actorId))throw new Error('Current native target condition source required');
  const current=readActorSnapshot(source.campaign,a.actorId);
  if(current.actorId!==a.actorId||current.ownerUserId!==source.principal||current.status!=='active'||actor&&hash(actor)!==hash(current))throw new Error('Exact native target condition owner required');
  const target=previewTarget===null?adjudications.readTargetIdentity(source.campaign,a.id):inspectTarget(source,previewTarget);
  if(!target||target.campaignId!==source.campaign||target.sceneId!==source.scene||target.observerActorId!==a.actorId||typeof target.targetActorId!=='string')throw new Error('Source-owned target before condition inspection required');
  const native=actionStore.readNativeNpcConditionWindow(source.campaign,target.targetActorId),historical=history.inspectNpcConditionWindow(source.campaign,target.targetActorId);
  if(native?.complete!==true||native.family!=='native_npc_condition'||!Array.isArray(native.conditions)||native.conditions.some(r=>r.targetActorId!==target.targetActorId))throw new Error('Complete native target condition window required');
  const sources=npcVulnerabilitySources(target.targetActorId,native,historical);
  const fingerprint=hash({target:target.targetRef,targetRevision:target.revision,sources}),ref='target-condition-odds:'+hash([source.campaign,a.id,a.revision,target.targetActorId]);
  if(sourceAuthority.revalidate(source)!==true||hash(readActorSnapshot(source.campaign,a.actorId))!==hash(current))throw new Error('Target condition source/owner changed');
  return {refs:sources.length?[ref]:[],modifier:{id:ref,revision:fingerprint,stackKey:'target-vulnerable:'+a.id,kind:'advantage',amount:1,evidenceHash:fingerprint}};
 }
 return Object.freeze({
  readMandatoryRefs(s,a,actor){return [...legacy.readMandatoryRefs(s,a,actor),...targetOdds(s,a,actor).refs,...(actionStore.readFeatureExperienceModifiers?.(s,a,actor)??[]).map(v=>v.id)];},
  inspectModifier(s,a,ref,actor){if(ref.startsWith('owner-action-experience:')){const row=actionStore.readFeatureExperienceModifiers?.(s,a,actor).find(v=>v.id===ref);if(!row)throw Error('Exact paid feature Experience reference required');return row;}if(!ref.startsWith('target-condition-odds:'))return legacy.inspectModifier(s,a,ref,actor);const v=targetOdds(s,a,actor);if(v.refs.length!==1||v.refs[0]!==ref)throw new Error('Current mandatory target condition modifier required');return v.modifier;},
  previewMandatoryRefs(s,a,locator,{targetRef}={}){if(typeof targetRef!=='string')throw new Error('Native target reference for condition preview required');return [...legacy.previewMandatoryRefs(s,a,locator),...targetOdds(s,a,null,targetRef).refs];},
  readHistoricalPcConditionWindow:history.inspectPcConditionWindow,readHistoricalNpcConditionWindow:history.inspectNpcConditionWindow
 });
}
