// Rule reference (native audit):
// SRD 2.0 pp. 47-51: attacks, damage, criticals and range
// p. 53: rerolls, stacking, costs
// pp. 55-69: weapon features
// pp. 93-94: adversaries/Minions. Veiled City content/PLAYER/MODERN_EQUIPMENT.md: printed weapon profiles.
import {createHash} from 'node:crypto';
import {createConditionSourceReader} from './condition-history.js';
import {verifyConditionWindowPair} from './condition-window-proof.js';
import {nativeFeatureModifierPlan} from './native-modifier-plan.js';
import {RANGE_BANDS} from './encounter-state.js';
import {nativeStaticArmorDefense} from './srd-armor-profiles.js';
import {stressVulnerable} from './pc-resources.js';
import {createPvpDamageDefense} from '../../frameworks/daggerheart/pvp-damage-defense.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=message=>{throw new Error(message);};
const base={sourceRef:'base',resistance:'none',armorReduction:1,armorAllowed:true};
// Only qualified standard-attack families. Other content requires a real
// source implementation, not default zero modifiers.
const standardPolicies=new Map([
 ['adversary:pale-court-thrall',{sourceHash:'71920cc3614a90a757a63f681d8a0679760c1acf530364e632d2680c78bfe54c',nearbySameProfile:'adversary:pale-court-thrall:pack-pressure'}],
 // These source versions have no compulsory outgoing standard-attack
 // modifier. Their distinct actions and defensive passives keep their own timing.
 // Veiled City ADVERSARY_COMPENDIUM.md, River Hound: Flow Around It
 // permits traversal; Drag Down is a separate optional post-hit cost and
 // reaction. Neither changes the printed standard attack (SRD pp. 90, 94).
 ['adversary:river-hound',{sourceHash:'3f7e7cc1ce17c16b7e50d3e1b86822d11f57c60ac97ff49f066df2cae91da9cd'}],
 ['adversary:pale-court-fixer',{sourceHash:'af98ed2fad3b9caa86fc9353a5409779ce9df91b38597b4f8ce6795837ebc325'}],
 ['adversary:thorn-hound-of-the-green',{sourceHash:'635605d21fb6678134b9c6c825a216849d8ca4b8ec854ad719ccb1207103e861'}],
 ['adversary:ritual-enforcement-team',{sourceHash:'5e42810c26eed17445d9c426e757f72920994b02d9be28c42179a460744a55f0'}],
 ['adversary:blacksite-null-team',{sourceHash:'1e7daab3b4a715ab22b876f37916014d28d4685db0791b9fa4aefc12341ad110'}],
 // Veiled City ADVERSARY_COMPENDIUM.md: Green Root Host / Horde (3d8+8).
 // Standard attack damage is compiled by the shared Horde damage operation.
 ['adversary:green-root-host',{sourceHash:'f0253cf92dc720c4be3b8b977a137ceec03ffaf1036076dbc446843cef10185d'}],
 // Veiled City ADVERSARY_COMPENDIUM.md, Wraith Pack / Many Deaths (HR01):
 // a related, completed PC action roll with Fear is required for the hit rider.
 // The existing Horde damage operation still applies outside that opportunity.
 ['adversary:wraith-pack',{sourceHash:'29443b5656d82edc36bc6ab63a9fdc734fa77d985ba59249da5a5027be50ec3c',outsideResolvedRollOnly:true}],
 ['adversary:veil-anchor-sentinel',{sourceHash:'8a9352c6cabf6c9cdf2dbdb5e3c2c84f66a66cf22c8ce95a8bde600f806a729a'}],
 ['adversary:pale-court-executioner',{sourceHash:'ec35d5f7a7f19a5c41df6a53b3e54511dc2b2e84a856051d6bce00e1e1a6c7c7',vulnerableDamage:'adversary:pale-court-executioner:sentence-carried-out'}]
]);
const baseDefense=createPvpDamageDefense({fail}).validatePvpDamageDefense;
/** Current directional access, ancestry-qualified conditions, and packaged
 * passive arithmetic. Native-only; no decision, resource or dice authority. */
export function createNativeAttackContext({actionStore,authorities,repository}){
 const history=createConditionSourceReader(repository,actionStore),catalog=authorities.catalog;
 function capture({campaignId:c,sceneId:s,requestRef,attacker,target,range,damageType,opportunityStatus}){
  const npc=actionStore.inspectEncounterNpc(c,s,attacker.actorId,authorities),pc=authorities.readActorSnapshot(c,target.actorId),currentRange=actionStore.inspectEncounterRange(c,s,npc.actorId,pc.actorId,authorities);
  if(hash(npc)!==hash(attacker)||hash(pc)!==hash(target)||hash(currentRange)!==hash(range)||!['physical','magic'].includes(damageType))fail('Current native attack context inputs required');
  const profile=catalog.findAdversary(npc.profileRef),policy=standardPolicies.get(npc.profileRef);
  if(!policy||profile?.sourceHash!==policy.sourceHash||hash(profile.template)!==policy.sourceHash)fail('Standard attack feature context requires source qualification');
  if(policy.outsideResolvedRollOnly&&!['awaiting_player_roll','npc_spotlight'].includes(opportunityStatus))
   fail('Standard attack requires native causal hit feature review');
  const access=actionStore.inspectEncounterAttackAccess(c,s,npc.actorId,pc.actorId,authorities);
  if(access.availability!=='available')fail('Current directional native attack access unavailable');
  const conditions=history.inspectPcConditionWindow(c,pc.actorId),historicalNpc=history.inspectNpcConditionWindow(c,npc.actorId),nativeNpc=actionStore.readNativeNpcConditionWindow(c,npc.actorId);
  if(conditions.complete!==true||historicalNpc.complete!==true||nativeNpc.complete!==true)fail('Complete native attack condition windows required');
  verifyConditionWindowPair(nativeNpc,historicalNpc);
  if(historicalNpc.conditions.some(r=>r.status==='active'))fail('Historical NPC attack conditions require native execution review');
  if(nativeNpc.conditions.some(r=>r.status==='active'&&r.condition!=='Vulnerable'))fail('Unmapped native attacker conditions require review');
  // Only explicit, source-qualified PC ally declarations may supply expiry context.
  // Reuse the real expiry preflight rather than reserve Fear for an
  // attack whose outcome cannot be settled. Never infer allies from presence.
  if(typeof actionStore.previewIncomingConditionContext!=='function')fail('Native condition expiry preflight unavailable');
  const expiry=actionStore.previewIncomingConditionContext(c,requestRef,{sceneId:s,npcId:npc.actorId,actorId:pc.actorId},authorities.readAlliedActors);
  const active=conditions.conditions.filter(r=>r.status==='active'),reactionConditions=actionStore.readNativePcReactionConditionWindow(c,pc.actorId);
  if(reactionConditions?.complete!==true||reactionConditions.family!=='native_pc_reaction_condition')fail('Complete native reaction condition window required');
  verifyConditionWindowPair(reactionConditions,conditions);
  if(active.some(r=>!['Vulnerable','Restrained'].includes(r.data.cause.condition)))fail('Unmapped active PC attack conditions require review');
  // Existing pure baseline defense guard refuses owned resistance, immunity,
  // two-threshold Armor and unreviewed sheet conditions.
  const staticArmor=nativeStaticArmorDefense(pc.data,damageType);
  baseDefense({data:staticArmor?.ordinary??pc.data},{source:'base',resistance:'none',armor_reduction:1,armor_allowed:true},null,[damageType],{native:true});
  const encounter=actionStore.readEncounter(c,s,authorities),scene=authorities.readScene(c,s),opening=(actionStore.readEncounterRoster??actionStore.readEncounterOpening)(c,s,scene.authorityRevision??scene.revision);
  if(!encounter||encounter.id!==npc.encounterId||!opening)fail('Complete native encounter roster required');
  const allies=[];
  for(const binding of policy.nearbySameProfile?opening.npcs.filter(n=>n.actorId!==npc.actorId&&n.profileRef===npc.profileRef&&encounter.actorIds.includes(n.actorId)):[]){
   const ally=actionStore.inspectEncounterNpc(c,s,binding.actorId,authorities);
   if(ally.hp.current<=0)continue;
   const distance=actionStore.inspectEncounterRange(c,s,ally.actorId,pc.actorId,authorities);
   if(RANGE_BANDS.indexOf(distance.band)>RANGE_BANDS.indexOf('Very Close')){allies.push({ally,distance,eligible:false});continue;}
   const sight=actionStore.inspectEncounterAttackAccess(c,s,ally.actorId,pc.actorId,authorities);
   allies.push({ally,distance,sight,eligible:sight.availability==='available'});
  }
  const modifier=policy.nearbySameProfile?nativeFeatureModifierPlan(profile,policy.nearbySameProfile,{count:allies.filter(a=>a.eligible).length}):null;
  const vulnerable=stressVulnerable(pc.data.resources.stress)||active.some(r=>r.data.cause.condition==='Vulnerable')||reactionConditions.conditions.some(r=>r.status==='active'&&r.condition==='Vulnerable');
  const damageModifier=policy.vulnerableDamage?nativeFeatureModifierPlan(profile,policy.vulnerableDamage,{eligible:vulnerable}):null;
  return {complete:true,targetAccessible:true,bonus:modifier?.value??0,advantage:vulnerable,disadvantage:false,defenses:staticArmor?.defenses??{...base},...(damageModifier?{damageBonus:damageModifier.value}:{}),evidenceHash:hash({c,s,requestRef,npc,pc,range,access,conditions,historicalNpc,nativeNpc,...(reactionConditions.conditions.length?{reactionConditions}:{}),...(expiry?.conditions.some(edge=>edge.allyProof)?{expiry}:{}),allies,modifier,...(damageModifier?{damageModifier}:{})})};
 }
 return input=>{
  const result=capture(input);
  if(hash(capture(input))!==hash(result))fail('Native attack context changed');
  return Object.freeze(result);
 };
}
