import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeResponseSchema} from '../../src/v2/native-response-schema.js';
const p={purpose:'native_reaction_manifestation',visibility:'gm_private',deliveredParagraphs:['A flash washes over the doorway.','You hear a muffled voice.'],eligibleObservers:[{index:0,range:'Close',priorSight:'A hooded figure.'},{index:1,range:'Far',priorSight:'A silhouette.'}]};
test('NC4 fresh manifestation grammar restricts offered exact paragraphs and observer indices',()=>{
 const s=nativeResponseSchema(p,false);
 assert.equal(s.additionalProperties,false);assert.deepEqual(s.required,['decision','manifestation','observers']);assert.deepEqual(s.properties.decision.enum,['propose','none','uncertain']);assert.deepEqual(s.properties.manifestation.anyOf,[{type:'null'},{type:'string',enum:p.deliveredParagraphs}]);assert.deepEqual(s.properties.observers,{type:'array',items:{type:'integer',enum:[0,1]},maxItems:2});
});
test('NC4 malformed or oversized manifestation options fail closed before provider use',()=>{
 for(const paragraphs of [[],[''],[' a'],['a','a'],['a'.repeat(601)],Array.from({length:17},(_,i)=>String(i)),null,[1]])assert.throws(()=>nativeResponseSchema({...p,deliveredParagraphs:paragraphs},false),/Exact bounded manifestation options/);
 for(const eligibleObservers of [[],[{index:1}],[{index:0},{index:0}],Array.from({length:32},(_,index)=>({index})),null])assert.throws(()=>nativeResponseSchema({...p,eligibleObservers},false),/Exact bounded manifestation options/);
 const bounded=Array.from({length:16},(_,i)=>'Paragraph '+i);
 assert.deepEqual(nativeResponseSchema({...p,deliveredParagraphs:bounded},false).properties.manifestation.anyOf[1].enum,bounded);
});
test('NC4 existing private proposal and independent review grammar preserved',()=>{
 const {deliveredParagraphs,...legacy}=p;
 assert.equal(nativeResponseSchema(legacy,false),null);
 const review={...legacy,purpose:'native_reaction_manifestation_review',eventDepictionEstablished:true,eligibleObservers:[{index:1,range:'Far'}]};
 assert.deepEqual(nativeResponseSchema(review,false).properties.witnessed.items.enum,[1]);
 assert.deepEqual(nativeResponseSchema({...review,eventDepictionEstablished:false},false).required,['decision']);
});
