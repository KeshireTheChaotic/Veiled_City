// SRD 2.0 pp. 51-52, 94; tier 2 Vassal's Loyalty and Blood in the
// Water: reaction movement pays only the printed cost, and spotlights only
// when the source expressly says so. Veiled City ADVERSARY_COMPENDIUM.md,
// Pale Court Executioner / No Appeal: clearance of Vulnerable or restraint.
import {inspectNativeFeatureOccurrence} from '../../frameworks/daggerheart/native-feature-catalog.js';
const policies=Object.freeze({
 'adversary:pale-court-executioner:no-appeal':Object.freeze({
  sourceHash:'8c0edbbf94d0b2e9c074e83cc4c88900883e96e67f32f4024070b98733184db0',
  trigger:'condition_cleared',conditions:Object.freeze(['Vulnerable','Restrained']),
  maximumRange:'Close',destination:'Very Close',costs:Object.freeze([Object.freeze({resource:'npc_stress',amount:1})])
 })
});
export function movementReactionRule(feature,profileHash){
 const rule=policies[feature],source=inspectNativeFeatureOccurrence(feature);
 if(!rule||source.status!=='verified_source'||source.feature.source_hash!==rule.sourceHash||source.feature.template_hash!==profileHash||source.feature.type!=='Reaction')return null;
 return {...rule,feature,profileHash};
}
export function movementReactionRules(profileRef,profileHash){
 return Object.keys(policies).filter(key=>key.startsWith(profileRef+':')).map(key=>movementReactionRule(key,profileHash)).filter(Boolean);
}
