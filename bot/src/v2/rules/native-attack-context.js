import {createHash} from 'node:crypto';
import {createHistoricalConditionReader} from './condition-history.js';
import {nativeFeatureModifierPlan} from './native-modifier-plan.js';
import {RANGE_BANDS} from './encounter-state.js';
import {stressVulnerable} from './pc-resources.js';
import {createPvpDamageDefense} from '../../frameworks/daggerheart/pvp-damage-defense.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=message=>{throw new Error(message);};
const base={sourceRef:'base',resistance:'none',armorReduction:1,armorAllowed:true};
// Only qualified standard-attack families. Other content requires a real
// source implementation, not default zero modifiers.
const standardPolicies=new Map([
 ['adversary:pale-court-thrall',{sourceHash:'b84f4192e2c4632ac103115bac62461c08251eb6f61610ece4329e9421c29906',nearbySameProfile:'adversary:pale-court-thrall:pack-pressure'}]
]);
const baseDefense=createPvpDamageDefense({fail}).validatePvpDamageDefense;
/** Current directional access, ancestry-qualified conditions, and packaged
 * passive arithmetic. Native-only; no decision, resource or dice authority. */
export function createNativeAttackContext({actionStore,authorities,repository}){
 const history=createHistoricalConditionReader(repository),catalog=authorities.catalog;
 function capture({campaignId:c,sceneId:s,requestRef,attacker,target,range,damageType}){
  const npc=actionStore.inspectEncounterNpc(c,s,attacker.actorId,authorities),pc=authorities.readActorSnapshot(c,target.actorId),currentRange=actionStore.inspectEncounterRange(c,s,npc.actorId,pc.actorId,authorities);
  if(hash(npc)!==hash(attacker)||hash(pc)!==hash(target)||hash(currentRange)!==hash(range)||!['physical','magic'].includes(damageType))fail('Current native attack context inputs required');
  const profile=catalog.findAdversary(npc.profileRef),policy=standardPolicies.get(npc.profileRef);
  if(!policy||profile?.sourceHash!==policy.sourceHash||hash(profile.template)!==policy.sourceHash)fail('Standard attack feature context requires source qualification');
  const access=actionStore.inspectEncounterAttackAccess(c,s,npc.actorId,pc.actorId,authorities);
  if(access.availability!=='available')fail('Current directional native attack access unavailable');
  const conditions=history.inspectPcConditionWindow(c,pc.actorId),historicalNpc=history.inspectNpcConditionWindow(c,npc.actorId),nativeNpc=actionStore.readNativeNpcConditionWindow(c,npc.actorId);
  if(conditions.complete!==true||historicalNpc.complete!==true||nativeNpc.complete!==true)fail('Complete native attack condition windows required');
  if(historicalNpc.conditions.some(r=>r.status==='active'))fail('Historical NPC attack conditions require native execution review');
  if(nativeNpc.conditions.some(r=>r.status==='active'&&r.condition!=='Vulnerable'))fail('Unmapped native attacker conditions require review');
  // Only explicit, source-qualified PC ally declarations may supply expiry context.
  // Reuse the real expiry preflight rather than reserve Fear for an
  // attack whose outcome cannot be settled. Never infer allies from presence.
  if(typeof actionStore.previewIncomingConditionContext!=='function')fail('Native condition expiry preflight unavailable');
  const expiry=actionStore.previewIncomingConditionContext(c,requestRef,{sceneId:s,npcId:npc.actorId,actorId:pc.actorId},authorities.readAlliedActors);
  const active=conditions.conditions.filter(r=>r.status==='active'),reactionConditions=actionStore.readNativePcReactionConditionWindow(c,pc.actorId);
  if(reactionConditions?.complete!==true||reactionConditions.family!=='native_pc_reaction_condition')fail('Complete native reaction condition window required');
  if(active.some(r=>!['Vulnerable','Restrained'].includes(r.data.cause.condition)))fail('Unmapped active PC attack conditions require review');
  // Existing pure baseline defense guard refuses owned resistance, immunity,
  // two-threshold Armor and unreviewed sheet conditions.
  baseDefense({data:pc.data},{source:'base',resistance:'none',armor_reduction:1,armor_allowed:true},null,[damageType],{native:true});
  const encounter=actionStore.readEncounter(c,s,authorities),scene=authorities.readScene(c,s),opening=actionStore.readEncounterOpening(c,s,scene.authorityRevision??scene.revision);
  if(!encounter||encounter.id!==npc.encounterId||!opening)fail('Complete native encounter roster required');
  const allies=[];
  for(const binding of opening.npcs.filter(n=>n.actorId!==npc.actorId&&n.profileRef===npc.profileRef&&encounter.actorIds.includes(n.actorId))){
   const ally=actionStore.inspectEncounterNpc(c,s,binding.actorId,authorities);
   if(ally.hp.current<=0)continue;
   const distance=actionStore.inspectEncounterRange(c,s,ally.actorId,pc.actorId,authorities);
   if(RANGE_BANDS.indexOf(distance.band)>RANGE_BANDS.indexOf('Very Close')){allies.push({ally,distance,eligible:false});continue;}
   const sight=actionStore.inspectEncounterAttackAccess(c,s,ally.actorId,pc.actorId,authorities);
   allies.push({ally,distance,sight,eligible:sight.availability==='available'});
  }
  const modifier=nativeFeatureModifierPlan(profile,policy.nearbySameProfile,{count:allies.filter(a=>a.eligible).length});
  return {complete:true,targetAccessible:true,bonus:modifier.value,advantage:stressVulnerable(pc.data.resources.stress)||active.some(r=>r.data.cause.condition==='Vulnerable')||reactionConditions.conditions.some(r=>r.status==='active'&&r.condition==='Vulnerable'),disadvantage:false,defenses:{...base},evidenceHash:hash({c,s,requestRef,npc,pc,range,access,conditions,historicalNpc,nativeNpc,...(reactionConditions.conditions.length?{reactionConditions}:{}),...(expiry?.conditions.some(edge=>edge.allyProof)?{expiry}:{}),allies,modifier})};
 }
 return input=>{
  const result=capture(input);
  if(hash(capture(input))!==hash(result))fail('Native attack context changed');
  return Object.freeze(result);
 };
}
