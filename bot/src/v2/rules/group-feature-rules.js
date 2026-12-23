// Rule reference (native audit):
// SRD 2.0 p. 48: reaction rolls
// pp. 50-52: Stress, range, conditions
// p. 94: adversary features. Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: All Lanes Stop, Flashbang, Command the Blood, Null Foam
// errata (native-house-errata.json) HR06 v1, HR07 v1, HR17 v2 (interpretation, not blanket support).
/** Existing source-keyed Daggerheart group-feature rules; no source evidence or effects are produced here. */
const nativeArbitrationFailure=code=>new Error(code);
import {featureCostPlan} from './feature-cost-plan.js';
import {DRAG_DOWN} from './post-hit-reaction.js';

// Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: Traffic Saint / All Lanes Stop.
export const LANES='adversary:traffic-saint:all-lanes-stop';
// Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: Aster Vale Contractor / Flashbang; HR06 v1.
export const FLASH='adversary:aster-vale-contractor:flashbang';
// Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: Pale Regent / Command the Blood; HR07 v1.
export const REGENT='adversary:pale-regent:command-the-blood';
// Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: Ritual Enforcement Team / Null Foam; HR17 v2.
export const FOAM='adversary:ritual-enforcement-team:null-foam';
// Source-owned outcome descriptors. Callers must still prove each owner's actual roll and choice.
export const groupFeatureEffects=Object.freeze({
  // SRD pp. 48, 51-52, 94; Veiled City River Hound / Drag Down.
  // The separate source-owned movement is settled by the range authority.
  [DRAG_DOWN]:Object.freeze({choice_on:null,failure:Object.freeze({stress:0,hope:0,condition:true}),success:Object.freeze({stress:0,hope:0,condition:false})}),
  [LANES]:Object.freeze({choice_on:null,failure:Object.freeze({stress:0,hope:0,condition:true}),success:Object.freeze({stress:0,hope:0,condition:false})}),
  [FLASH]:Object.freeze({choice_on:'success',failure:Object.freeze({stress:1,hope:0,condition:true}),success:Object.freeze({stress:0,hope:0,condition:false}),
    choices:Object.freeze({vulnerable:Object.freeze({stress:0,hope:0,condition:true}),stress:Object.freeze({stress:1,hope:0,condition:false})})}),
  [REGENT]:Object.freeze({choice_on:'failure',failure:Object.freeze({stress:0,hope:0,condition:false}),success:Object.freeze({stress:0,hope:0,condition:false}),
    choices:Object.freeze({hope:Object.freeze({stress:0,hope:2,condition:false}),stress:Object.freeze({stress:2,hope:0,condition:false}),command:Object.freeze({stress:0,hope:0,condition:false})})})
});
export const groupFeaturePolicies=Object.freeze({
  [DRAG_DOWN]:Object.freeze({trait:'Strength',difficulty:12,condition:'Vulnerable',expiry:'until_cleared',recovery:'regain footing',postHit:true}),
  [FOAM]:Object.freeze({trait:'Agility',difficulty:14,range:'Close',all:true,area:true,condition:'Restrained',expiry:'until_freed',spellcast_disadvantage:true}),
  // Veiled City ADVERSARY_COMPENDIUM.md: the road-and-signal spirit's All Lanes Stop is supernatural influence.
  [LANES]:Object.freeze({trait:'Instinct',difficulty:14,range:'Far',all:true,reactionContext:'supernatural_influence',condition:'Movement limited',expiry:'next_spotlight',maxMovement:'Very Close'}),
  [FLASH]:Object.freeze({trait:'Instinct',difficulty:12,range:'Close',all:false,condition:'Vulnerable',expiry:'until_cleared'}),
  // Veiled City ADVERSARY_COMPENDIUM.md: Command the Blood imposes supernatural influence.
  [REGENT]:Object.freeze({trait:'Presence',difficulty:20,range:'Melee',all:false,reactionContext:'supernatural_influence',condition:null,expiry:null})
});
export const isGroupFeature=key=>Object.hasOwn(groupFeaturePolicies,key);
/** One source-owned cost policy for both preflight and authoritative commitment. */
export function groupFeatureCostPlan(feature,combatant,options){
  if(!isGroupFeature(feature?.feature_key))throw nativeArbitrationFailure('group_feature_cost_source');
  const source=feature;
  return featureCostPlan(source,{...options,stress:combatant?.stress_current,stressMax:combatant?.stress_max});
}
export function groupReactionRules(key){
  const policy=groupFeaturePolicies[key];if(!policy)throw nativeArbitrationFailure('group_feature_fixed_rules');
  return Object.freeze({trait:policy.trait,difficulty:policy.difficulty});
}
export function validateGroupFeatureProposal(entry,p,feature){
  const policy=groupFeaturePolicies[feature?.feature_key];
  if(!policy||entry.actor.type!=='npc'||entry.operation!=='feature'||p.disposition!=='native_feature_resolution'||p.stakes_kind!=='native_feature'
    ||p.trait!==policy.trait||p.difficulty!==policy.difficulty||p.proposal_version===2||p.experience_ref||p.advantage||p.disadvantage
    ||!p.rule_basis_refs.includes('srd:reaction-rolls'))throw nativeArbitrationFailure('group_feature_fixed_rules');
  return policy;
}
export const groupNeedsChoice=(feature,success,critical=false)=>!critical&&groupFeatureEffects[feature]?.choice_on===(success?'success':'failure');
export const groupReactionOptions=feature=>Object.keys(groupFeatureEffects[feature]?.choices||{});
export function groupFeatureStakes(key){
  if(key===DRAG_DOWN)return 'Strength Reaction Roll (12). Failure moves you Very Close toward the nearest significant water and makes you Vulnerable until you regain footing. Success avoids these effects. Silence is pending.';
  if(key===FOAM)return 'Choose a point within Close range; everyone within Very Close of it, including allies and the caster, makes a Reaction Roll (14). PCs use Agility; NPCs use the normal GM reaction procedure. Failure causes Restrained and disadvantage on Spellcast Rolls until freed. Each PC owner controls their reaction; silence is pending.';
  if(key===LANES)return 'On failure you cannot move beyond Very Close until after the Saint next takes the spotlight. On success no restriction applies. No roll or failed response is assumed.';
  if(key===FLASH)return 'On failure become Vulnerable and mark 1 Stress. On ordinary success YOU choose Vulnerable or 1 Stress. A native Critical ignores both effects, without Hope/Fear or Stress recovery. Silence/withdrawal is not a failed reaction.';
  if(key===REGENT)return 'On failure YOU choose lose 2 Hope, mark 2 Stress, or one immediate non-suicidal command. Command compliance needs an exact communicated command and supported owner declaration; it is never invented. Success applies no consequence. Silence/withdrawal is not failure.';
  throw nativeArbitrationFailure('group_feature_stakes');
}
