import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {fixtureDefinitions,inventoryInstance,installInventory} from './helpers/nc06-source-fixtures.mjs';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';

async function discover(t,items){
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',
  additionalNpcs:[{actorId:'second',profileRef:'adversary:pale-court-fixer'}],
  pairwiseRanges:[{first:'pc',second:'second',band:'Melee'}]});
 const second=f.observeTarget('second');
 installInventory(f,items);
 const source=await f.authoredSource('pc','I attack both figures if my equipment permits it.');
 const before=f.rules.readPcLife('c','pc');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const options=authority.context(source).operations;
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 assert.doesNotMatch(JSON.stringify(options),/PRIVATE_NPC_CANARY|PRIVATE_NPC_second/);
 return {f,source,second,options};
}
function extraTargetOptions(options,name){
 return options.filter(({action:a})=>a.kind==='attack.npc'&&a.parameters.weapon===name&&
  (a.parameters.additional_target||a.parameters.additional_targets?.length||a.parameters.secondary==='subset'));
}


test('NC5 Quick printed provenance contradictions fail before native plan creation',async t=>{
 const [quick]=fixtureDefinitions(),printed=inventoryInstance(quick,{id:'imported:katana'});
 const items=[printed],{f,source,options}=await discover(t,items);
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const proposal=extraTargetOptions(options,printed.name).find(v=>v.action.parameters.additional_target&&!v.action.parameters.thrown);
 assert.ok(proposal);const {reason,...input}=proposal;
 const decision={decision:'roll',declaration:source.text,trait:'Agility',difficulty:10,stakes:'Resolve both attacks.'};
 const snapshot=()=>({life:f.rules.readPcLife('c','pc'),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)});
 const before=structuredClone(snapshot());
 for(const id of ['imported:katana','acquired:katana'])for(const change of [{page:57},{house:'forged'},{page:null}]){
  items[0]={...printed,id,...change};
  assert.equal(extraTargetOptions(authority.context(source).operations,printed.name).length,0,JSON.stringify(change));
  assert.throws(()=>authority.prepareRolled(source,structuredClone(input),decision),/Printed paid attack feature required|Current visible target and sheet weapon required|Exact sheet weapon required/);
  assert.deepEqual(snapshot(),before);
 }
 items[0]={...printed};delete items[0].page;
 assert.ok(extraTargetOptions(authority.context(source).operations,printed.name).length,'Legacy absence, not contradiction');
 assert.ok(authority.prepareRolled(source,structuredClone(input),decision));
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);
 assert.equal(f.rules.rolls.readRequest('c',plan.prospectiveRequest.id),null);
 items[0]={...printed,page:57};
 assert.throws(()=>f.rules.previewPcAttack(plan.input.effect.request,f.options),/Exact sheet weapon required/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before.life);
});
