// Rule reference (native audit):
// SRD 2.0 p. 8: domain cards; pp. 93-94: adversary features; p. 159: environments. Veiled City content/CARDS/DOMAINS/ and content/GM_PRIVATE/ADVERSARIES/adversaries.json, ENVIRONMENTS/environments.json: source-specific definitions. Catalog validation is implementation policy.
/** Transitional immutable native source loader. Catalog rules are implemented in Daggerheart; old consumer integration remains recorded debt. */
import fs from 'node:fs';
import {createNativeFeatureCatalog} from './feature-catalog.js';
const read=relative=>JSON.parse(fs.readFileSync(new URL(relative,import.meta.url),'utf8'));
const catalog=createNativeFeatureCatalog({definitions:read('./native-feature-definitions.json'),authoredRules:read('./native-house-errata.json'),readAdversaries:()=>read('../../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json'),readEnvironments:()=>read('../../../../content/GM_PRIVATE/ENVIRONMENTS/environments.json')});
export function inspectNativeFeatureOccurrence(...args){return catalog.inspectNativeFeatureOccurrence(...args);}
export function compileNativeFeatures(...args){return catalog.compileNativeFeatures(...args);}
export function featureDisposition(...args){return catalog.featureDisposition(...args);}
export function executableNativeFeatures(...args){return catalog.executableNativeFeatures(...args);}
export function compileNativeFeatureRuleContexts(...args){return catalog.compileNativeFeatureRuleContexts(...args);}
export function nativeFeatureRuleContext(...args){return catalog.nativeFeatureRuleContext(...args);}
export function nativeFeatureRuleContextsForTemplate(...args){return catalog.nativeFeatureRuleContextsForTemplate(...args);}
export function nativeFeatureRuleContextsForTemplateHash(...args){return catalog.nativeFeatureRuleContextsForTemplateHash(...args);}
export function compileNativeActors(...args){return catalog.compileNativeActors(...args);}
export function nativeActorTaxonomy(...args){return catalog.nativeActorTaxonomy(...args);}
export function nativeSignalFeatureTarget(...args){return catalog.nativeSignalFeatureTarget(...args);}
