// Rule reference (native audit):
// SRD 2.0 p. 48: reaction rolls
// pp. 50-52: Stress, range, conditions
// p. 94: adversary features. Veiled City content/GM_PRIVATE/ADVERSARIES/ADVERSARY_COMPENDIUM.md: All Lanes Stop, Flashbang, Command the Blood, Null Foam
// errata (native-house-errata.json) HR06 v1, HR07 v1, HR17 v2 (interpretation, not blanket support).
/** Pure existing consequences for a verified group-feature reaction and exact owner choice. */
const nativeArbitrationFailure=code=>new Error(code);
import {groupNeedsChoice,groupFeatureEffects} from './group-feature-rules.js';

export function groupFeatureOutcome(feature,{success,critical=false,choice=null}={}){
  if(!Object.hasOwn(groupFeatureEffects,feature)||typeof success!=='boolean'||typeof critical!=='boolean')
    throw nativeArbitrationFailure('group_feature_outcome_evidence');
  const requiredChoice=groupNeedsChoice(feature,success,critical),policy=groupFeatureEffects[feature],
    branch=requiredChoice&&choice&&Object.hasOwn(policy.choices||{},choice)?policy.choices[choice]:success?policy.success:policy.failure,
    stress=critical?0:branch.stress,hope=critical?0:branch.hope,condition=!critical&&branch.condition;
  return {required_choice:requiredChoice,stress,hope,condition};
}
