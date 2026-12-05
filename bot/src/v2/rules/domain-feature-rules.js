// Rule reference (native audit):
// SRD 2.0 p. 8: domain loadout, vault, usage
// p. 48: Spellcast Rolls
// pp. 52-53: condition, duration and spending. Veiled City content/CARDS/DOMAINS/HEX.md: Jinx
// CARDS/DOMAIN_ACCESS.md. Only source-pinned implemented effects are supported.
import {createHash} from 'node:crypto';
import {featureRollSource} from './feature-roll-source.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// SRD pp. 48, 53: unlimited features still have one entropy claim per
// owner declaration, without acquiring a fictional once-per-scene limit.
export const featureUseKey=b=>b.limit.scope==='declaration'?'feature-use-declaration:'+hash([b.sceneId,b.actorId,b.sourceRef,b.sourceRevision,b.feature]):'feature-use:'+hash([b.sceneId,b.actorId,b.targetActorId,b.feature]);
// Source-verified definitions for the single-target Spellcast rule family.
// Only native code can register definitions; unsupported mechanics still hold.
// Veiled City content/CARDS/DOMAINS/HEX.md, Level 1 / Jinx: Close, Vulnerable until qualifying success, once per target per scene.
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
})],
 // Veiled City content/CARDS/DOMAINS/SIGNAL.md, Level 3 / Static Arc.
 // SRD pp. 48, 50-51: a damaging Spellcast uses Proficiency, critical
 // damage and the printed forced destination. No printed use limit or cost.
 ['domain:signal:static-arc',freeze({
  sourceHash:'0949bc46932ea31fca8734203848d0c69e3132e662a8c9a419b81e8f689826f0',
  target:{kind:'adversary',maximumRange:'Close'},limit:null,printedActivationCosts:[],recallCost:1,
  completion:{success:true,duality:['Hope','Critical'],effects:['damage','forced_movement']},
  success:{condition:null,damage:{sides:8,modifier:3,type:'magic',proficiency:true,bonus:{taxonomy:'signal_based',sides:6}},forcedMovement:{feature:'Static Arc',trigger:'hit',anchorBand:'Very Close',mandatory:true}},
  failure:{condition:null},
  stakes:'On success, deal d8+3 magic damage using Proficiency, plus one d6 against an electronic or machine-spirit target, and move the target to Very Close. On failure, neither damage nor forced movement occurs.'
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
    requires:['current_owner_control','current_owned_active_card','current_target_identity_presence_range','current_target_difficulty',policy.limit===null?'native_declaration_entropy':'native_target_scene_usage','applicable_house_rules','complete_action_terms_owner_confirmation','current_native_execution_readiness']};
  return freeze({identity,rule,ruleHash:hash(rule),baselineOnly:true,activationAuthorized:false,effectsCommitted:false});
}

/** Pure consequence plan for a separately verified result. No target, roll or state is trusted here. */
export function domainFeatureOutcome(catalog,pc,locator,{success}={}){
  if(typeof success!=='boolean')throw new Error('Verified native feature success/failure required');
  const definition=domainFeatureRule(catalog,pc,locator),branch=success?definition.rule.success:definition.rule.failure;
  return freeze({feature:definition.rule.feature,ruleHash:definition.ruleHash,condition:branch.condition,duration:branch.duration??null,...(branch.damage?{damage:branch.damage,forcedMovement:branch.forcedMovement}:{}),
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
 if(!contract||result?.success!==contract.success||!contract.duality.includes(result.duality)||!['["condition"]','["damage","forced_movement"]'].includes(JSON.stringify(contract.effects)))throw new Error('Source-owned complete consequence plan unavailable; GM consequence may remain');
 return freeze({version:1,feature,sourceHash,success:result.success,duality:result.duality,effects:[...contract.effects]});
}
