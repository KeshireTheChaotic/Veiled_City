import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
import {nativeModifierPlan,nativeFeatureModifierPlan} from '../../src/v2/rules/native-modifier-plan.js';
const catalog=createAdversaryCatalog(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url));
const profile=ref=>catalog.findAdversary('adversary:'+ref);
test('existing closed modifier operators retain bounded arithmetic and reject ambiguous or excessive facts',()=>{
 assert.equal(nativeModifierPlan({kind:'capped_count',per:1,cap:2},{count:10}),2);
 assert.equal(nativeModifierPlan({kind:'conditional',value:2,otherwise:0},{eligible:false}),0);
 assert.equal(nativeModifierPlan({kind:'threshold',threshold:4,above:1,below:0},{value:4}),1);
 for(const [op,facts] of [
  [{kind:'capped_count',per:Number.MAX_SAFE_INTEGER,cap:2},{count:2}],
  [{kind:'threshold',threshold:4,above:1,below:0},{value:4,trusted:true}],
  [{kind:'bands',bands:[{min:0,max:2,value:1},{min:2,max:6,value:0}]},{value:2}],
  [{kind:'bands',bands:[{min:0,max:2,value:1}]},{value:3}],
  [{kind:'patch',hp:99},{value:1}]
 ])assert.throws(()=>nativeModifierPlan(op,facts));
});
test('actual packaged source descriptors supply thresholds, intervals and nonstacking aura caps',()=>{
 const cases=[['ritual-enforcement-team','stack-formation',[0,0,0,0,1,1,1]],['veil-anchor-sentinel','plausible-denial',[1,1,1,0,0,0,0]],['veil-engine-custodian','consensus-pressure',[2,2,2,0,0,-1,-1]]];
 for(const [actor,feature,values] of cases)for(let value=0;value<values.length;value++){
  const p=profile(actor),r=nativeFeatureModifierPlan(p,p.profileRef+':'+feature,{value});assert.equal(r.value,values[value]);assert.equal(r.evidence.profileHash,p.sourceHash);assert.ok(Object.isFrozen(r));assert.ok(Object.isFrozen(r.evidence));assert.equal(Object.hasOwn(r,'effectsCommitted'),false);
 }
 const relay=profile('choir-relay');for(const count of [0,1,2,10])assert.equal(nativeFeatureModifierPlan(relay,relay.profileRef+':local-mesh',{count}).value,count?1:0);
});
test('source changes, refreshed self hashes and unknown content cannot inherit a native modifier definition',()=>{
 const p=profile('ritual-enforcement-team'),key=p.profileRef+':stack-formation';
 assert.throws(()=>nativeFeatureModifierPlan(p,p.profileRef+':invented',{value:4}));
 const changed=structuredClone(p);changed.template.features[0]='Invented mechanic';assert.throws(()=>nativeFeatureModifierPlan(changed,key,{value:4}));
 changed.sourceHash=createHash('sha256').update(JSON.stringify(changed.template)).digest('hex');assert.throws(()=>nativeFeatureModifierPlan(changed,key,{value:4}));
 assert.throws(()=>nativeFeatureModifierPlan(p,key,{value:4,eligible:true}));
});
