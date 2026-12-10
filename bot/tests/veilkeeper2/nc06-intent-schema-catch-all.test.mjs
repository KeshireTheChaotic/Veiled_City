// NC6 independent check of NC7 9b8e8a17: with 16 specific options from the real no-roll
// authority plus the ordinary Action Roll catch-all, the provider response schema stays
// closed and lets the arbitrator select the catch-all (index 16) as a roll.
import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {adjudicateNativeIntent} from '../../src/v2/native-intent-adjudication.js';
import {nativeResponseSchema} from '../../src/v2/native-response-schema.js';
const equippedPistol={id:'owned-pistol',name:'Compact Pistol',equipped:true,trait:'Finesse',range:'Close',damage_die:8,damage_modifier:0,damage_type:'physical'};

test('16 specific options plus the catch-all produce a closed schema that admits the catch-all roll',async t=>{
 const each=Array.from({length:4},(_,i)=>'crowd-'+i);
 const f=await nativeFeatureUseFixture(t,{additionalNpcs:each.map(actorId=>({actorId,profileRef:'adversary:pale-court-thrall'})),pairwiseRanges:each.map(second=>({first:'pc',second,band:'Close'}))});
 each.forEach(id=>f.observeTarget(id));
 const original=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,inventory:[equippedPistol],proficiency:1,traits:{Finesse:2}};return pc;};
 const source=await f.authoredSource('pc','I try to topple the brazier onto the rug.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const ops=authority.context(source).operations;
 assert.equal(ops.length,17);
 assert.equal(ops.filter(v=>v.action.kind==='action.roll_ordinary').length,1);
 assert.equal(ops.at(-1).action.kind,'action.roll_ordinary');
 let schema,committed=0;
 const intent=await adjudicateNativeIntent({source,authority,packet:{visibility:'recipients'},
  generate:async input=>{
   assert.equal(input.context.options.length,17);
   assert.equal(input.context.options[16].kind,'action.roll_ordinary');
   schema=nativeResponseSchema(input.context,false);
   return {text:JSON.stringify({decision:'roll',option:16,declaration:source.text,distance:null,bands:[],trait:'Finesse',difficulty:12,stakes:'The brazier may tip, or the fire may catch you.'})};
  },refresh:async()=>{},validate(){},commit(proposal,decision){committed++;assert.equal(proposal.action.kind,'action.roll_ordinary');return authority.prepareRolled(source,proposal,decision);}});
 assert.ok(schema,'closed schema for 17 options');
 const enums=schema.anyOf.filter(v=>v.properties?.decision?.enum?.includes('roll')).map(v=>v.properties.option.enum);
 assert.ok(enums.some(e=>e.includes(16)),'catch-all index in a roll variant');
 assert.ok(schema.anyOf.every(v=>!v.properties?.option?.enum?.some(i=>i<0||i>16)),'no index outside the window');
 assert.equal(committed,1);
 assert.equal(intent.status,'awaiting_roll');
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id).input.trait,'Finesse');
});
