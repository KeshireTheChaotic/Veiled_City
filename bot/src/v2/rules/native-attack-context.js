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
 ['adversary:pale-court-executioner',{sourceHash:'ec35d5f7a7f19a5c41df6a53b3e54511dc2b2e84a856051d6bce00e1e1a6c7c7',vulnerableDamage:'adversary:pale-court-executioner:sentence-carried-out'}],
 // Veiled City ADVERSARY_COMPENDIUM.md, reviewed 2026-12-23: no feature of these profiles changes the roll or
 // damage of the printed standard attack. Their own actions, reactions and other passives keep their timing.
 // Catastrophic Echo (Pattern Hunger) and Debt Reaper (Standing Debt) do change it and are not tracked yet.
 ...Object.entries({
  'aster-vale-contractor':'9178fd7805fde2832bf2e7fd91a202152eb478d5c6f0a073dde3b9f3d5531457',
  'aster-vale-occult-analyst':'e215752211a9503b2e643616c55d396b2511dff9bd4556c4e3b0e609ae4e61c5',
  'static-wraith':'df4233402bab5e0b353a19ad0fa0b9617e4c9b88c943cd5dc0d4ee9f116f3fc1',
  'veil-burned-stalker':'0ae33d49879a2139badd60f4c571e12313bbe135be7d0b5c679e51be489e8945',
  'hexbound-familiar':'0a5f3ad656065cd58170d87898c31d2b67baa4929d63796fadd97c82a510878a',
  'memory-leech':'a906b9fd4344bc9506b68079108ad467733de538e46547897f221dbc01ff4b1e',
  'choir-relay':'8d96b1f9606e8910602b63021d03b23d7e564daf015b062db86ffa66d4e7e364',
  'glass-market-knife':'8d3926fd1e93855408d2f6afd334c698114cd92a8772972f7bab5b546ed61e07',
  'morrowline-echo':'0f13e7907d40b5379c238c4c26f73702acbf8b46c1d476e4ebc7f69cfc58c27f',
  'cicada-runner':'9759b3c37f837a063c0c013eaff57ab1e9c63045b34d3b46e657a63cc9cbdebc',
  'pale-court-knight':'9a8b967e26660e29f8070f8490d7a9515f63b294b875b181ff716a8b95fda305',
  'clause-eater':'c2923812a24566e4ca25120a7dd760ff9af2b409a47346cfc8ea6eca1ae59297',
  'traffic-saint':'7e899508db8331d30664201d226ce4f2ff2c19b7837bab3255a4ce820a358140',
  'skin-thief':'6747a8ed3ea6a819f2dd5f22aa8ea69e90660d9255a2c7574f820732233a6bcd',
  'aster-vale-forecast-engine':'5d3f99c2a04191cb1ff37adc473af4d11ae0598ae85c844569c3a47fec9857cc',
  'pale-court-elder':'b1397efced004a3099bf6f85aac637dbdbd39bce91cf1427413abb2d8f8c85fb',
  'choir-junction-intelligence':'5c43d1e56113bec4f5aa07f311d79497fe6b5e7e5f8289aabef031ec6c28b85b',
  'old-green-warden':'63b0c285b5c94bfb6777b6056f35c692c7b4373a4692fa18cea06bb63d202fa1',
  'name-eater':'c11aa7f59ac0f6647b1f7ca2a9c3e1659fb5c30cb1a515616bfeb82bab58cc61',
  'morrowline-matured':'ac82c9eb16bc13d7294fccf9c8cb6f71796cce992c030a7f77c81c16263bccad',
  'pale-regent':'348a469ebb20423c79bf7a24666a93185f3c996cb7ad0412ceef274bd8045232',
  'citywide-choir':'54e14f252028372412bb36247086bd664f38867b07c3b571cd6d330cec19a4d1',
  'veil-engine-custodian':'d1b823311b7081bbfbeab45ec3fa87ac1809f61f0b7351a3e1a4e745a85874e1',
  'hunger-behind-glass':'aea1e4cb55d0a45281ae76d2db7c5dbe70cd3c2b98bd9ae634386c7fc126ee3d',
  'sovereign-of-the-green':'9d7aa23df6b20928aa382ee32e338136712a48115aff566eb471820db9b8b2c2',
  'choir-storm-node':'633f044799981991e3a3f94078a9484a46a8566a25cc201df7698c1ac4e341af',
  'civic-null-operative':'177b10e71c46edf4477a7ee3566350ee16a857d69180ef7db8adbd419a99f4ec',
  'aster-vale-catastrophe-analyst':'7058e2c3115d9b2e0efad7aa9964532b2c16f9fd268e89210e6398384ea2d906',
  'veil-engine-knifewalker':'031e5dfd8db7ed6122309b60fa1d1c6f10fbf4a84111f0db43239458f594ce0d'
 }).map(([slug,sourceHash])=>['adversary:'+slug,{sourceHash}])
]);
/** Whether this packaged adversary's printed standard attack can be carried out. */
export const canMakeStandardAttack=p=>!!p&&standardPolicies.get(p.profileRef)?.sourceHash===p.sourceHash;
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
