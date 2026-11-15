import test from 'node:test';
import assert from 'node:assert/strict';
import {domainFeatureConditionPolicy,domainFeatureRule} from '../../src/v2/rules/domain-feature-rules.js';
import {createDomainCardCatalog} from '../../src/v2/rules/domain-card-catalog.js';
const catalog=createDomainCardCatalog(new URL('../../../content/CARDS/domain_cards.json',import.meta.url));
const feature='domain:hex:jinx',source=catalog.findDomainCard(feature);
test('current compilation and historical condition validation share immutable source-owned branches',()=>{
 const policy=domainFeatureConditionPolicy(feature,source.source_hash),pc={id:'pc',data:{class:'Witch',subclass:'Moon',level:1,domains:['Hex'],domain_cards:[{name:'Jinx',active:true}]}},definition=domainFeatureRule(catalog,pc,{feature,slot:'base',source_hash:source.source_hash});
 assert.equal(definition.rule.success,policy.success);assert.equal(definition.rule.failure,policy.failure);
 assert.throws(()=>{policy.success.condition='Restrained';},TypeError);
 assert.throws(()=>{policy.success.duration.until='forever';},TypeError);
 assert.equal(policy.failure.condition,null);
});
test('unknown identities and changed source hashes cannot register effects through condition policy lookup',()=>{
 for(const [key,digest] of [[feature,'f'.repeat(64)],['domain:hex:invented',source.source_hash],[feature,null]])assert.throws(()=>domainFeatureConditionPolicy(key,digest),/source-owned feature condition policy/);
});
