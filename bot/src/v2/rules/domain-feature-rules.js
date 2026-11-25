import {createHash} from 'node:crypto';
import {featureRollSource} from './feature-roll-source.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Source-verified definitions for the single-target Spellcast rule family.
// Only native code can register definitions; unsupported mechanics still hold.
const definitions=new Map([['domain:hex:jinx',freeze({
 sourceHash:'237ac94aa6cbf6d23f72e954fdc0c958947d33dca427664295985b2a1b2829bd',
 target:{kind:'adversary',maximumRange:'Close'},
 limit:{scope:'actor_target_scene',uses:1,perTarget:true,perScene:true},
 printedActivationCosts:[],recallCost:1,
 // All intrinsic consequences of an uncomplicated success are known; Fear and
 // failed rolls may require an independent GM consequence and stay open.
 completion:{success:true,duality:['Hope','Critical'],effects:['condition']},
 success:{condition:'Vulnerable',duration:{until:'target_action_success_against_caster_or_ally'}},failure:{condition:null},
 stakes:'On success, the target is Vulnerable until they succeed on an action against you or an ally. On failure, this feature applies no condition. This use is once per target per scene.'
})]]);
/** Immutable native rule data for historical validation; never model registration. */
export function domainFeatureConditionPolicy(feature,sourceHash){
 const policy=definitions.get(feature);
 if(!policy||policy.sourceHash!==sourceHash)throw new Error('Implemented source-owned feature condition policy required');
 return policy;
}
/** Only source-implemented, currently active owned cards are discoverable. */
export function domainFeatureLocators(catalog,pc){
 const result=[];
 for(const [feature,policy] of definitions)for(const slot of ['base','multiclass']){
  const locator={feature,slot,source_hash:policy.sourceHash};
  try{domainFeatureRule(catalog,pc,locator);result.push(locator);}catch{}
 }
 return result;
}
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}

/** Source-owned baseline rules, not a permissive prose interpreter or activation authority.
 * More card definitions must be added from their actual rules; unknown cards hold.
 */
export function domainFeatureRule(catalog,pc,locator){
  const identity=featureRollSource(catalog,pc,locator),source=catalog.findDomainCard(locator.feature),card=source?.card;
  const policy=definitions.get(identity.feature);
  if(!policy||policy.sourceHash!==identity.source_hash||source.feature!==identity.feature||source.source_hash!==identity.source_hash||hash(card)!==identity.source_hash)throw new Error('Native domain feature rule source unavailable or changed');
  const rule={version:1,kind:'domain_spellcast',feature:identity.feature,sourceRef:source.source_ref,sourceHash:source.source_hash,
    roll:{family:'duality',classification:'spellcast',trait:identity.trait,difficultyFrom:'target_adversary'},
    target:policy.target,limit:policy.limit,
    printedActivationCosts:policy.printedActivationCosts,recallCost:policy.recallCost,
    success:policy.success,failure:policy.failure,
    requires:['current_owner_control','current_owned_active_card','current_target_identity_presence_range','current_target_difficulty','native_target_scene_usage','applicable_house_rules','complete_action_terms_owner_confirmation','current_native_execution_readiness']};
  return freeze({identity,rule,ruleHash:hash(rule),baselineOnly:true,activationAuthorized:false,effectsCommitted:false});
}

/** Pure consequence plan for a separately verified result. No target, roll or state is trusted here. */
export function domainFeatureOutcome(catalog,pc,locator,{success}={}){
  if(typeof success!=='boolean')throw new Error('Verified native feature success/failure required');
  const definition=domainFeatureRule(catalog,pc,locator),branch=success?definition.rule.success:definition.rule.failure;
  return freeze({feature:definition.rule.feature,ruleHash:definition.ruleHash,condition:branch.condition,duration:branch.duration??null,
    activationAuthorized:false,effectsCommitted:false});
}

/** Exact intrinsic feature stakes, without unrelated GM consequences or PC choices. */
export function domainFeatureStakes(catalog,pc,locator){
 const {rule}=domainFeatureRule(catalog,pc,locator);
 return definitions.get(rule.feature).stakes;
}

/** Closed source-owned completion contract for this generic effect family.
 * Missing policy, failure, or Fear is not proof that the action is complete. */
export function domainFeatureCompletionPlan(feature,sourceHash,result){
 const policy=domainFeatureConditionPolicy(feature,sourceHash),contract=policy.completion;
 if(!contract||result?.success!==contract.success||!contract.duality.includes(result.duality)||JSON.stringify(contract.effects)!=='["condition"]')throw new Error('Source-owned complete consequence plan unavailable; GM consequence may remain');
 return freeze({version:1,feature,sourceHash,success:result.success,duality:result.duality,effects:[...contract.effects]});
}
