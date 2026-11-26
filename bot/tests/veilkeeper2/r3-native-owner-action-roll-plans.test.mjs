import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {deliveredReactionConditionFixture} from './helpers/delivered-reaction-condition-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function terms(f,s,actorId='pc'){
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 return {campaignId:'c',sceneId:'s',actorId,sourceRef:s.id,sourceRevision:s.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll'};
}
const plan=(s,kind,request)=>({declaration:s.text,difficulty:14,trait:'Instinct',stakes:'On success, complete the declared attempt. Otherwise, it remains unresolved and the GM determines the consequence.',effect:{kind,request}});
test('rolled movement plan uses canonical trait and exact prospective range, persists no executable request',async t=>{
 const f=await nativeFeatureUseFixture(t),s=await f.authoredSource('pc','I try to step across the unstable ledge.'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),request={...terms(f,s),distance:'Very Close',updates:[{npcId:'npc',band:'Far',expectedRangeHash:hash(range)}]},input=plan(s,'movement',request);
 const file=join(f.f.directory,'actions.sqlite'),before=readFileSync(file),life=f.rules.readPcLife('c','pc');
 assert.throws(()=>f.rules.commitNativePcMovement(request,f.options),/no-roll adjudication/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,declaration:'I succeed'},f.options),/declaration evidence/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,trait:'Agility'},f.options),/sheet trait/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,effect:{kind:'movement',request:{...request,updates:[{...request.updates[0],expectedRangeHash:'b'.repeat(64)}]}}},f.options),/range revision/);
 assert.deepEqual(readFileSync(file),before);
 const preview=f.rules.previewNativeOwnerActionRollPlan(input,f.options);assert.equal(preview.status,'preview');assert.equal(preview.executionAuthority,false);assert.equal(preview.effectsCommitted,false);assert.deepEqual(readFileSync(file),before);
 const row=f.rules.prepareNativeOwnerActionRollPlan(input,f.options);assert.equal(row.status,'planned');assert.equal(row.prospectiveRequest.modifier,2);assert.equal(row.prospectiveRequest.difficulty,14);assert.equal(row.prospectiveRequest.termProof.trait.name,'Instinct');assert.deepEqual(row.prospectiveRequest.termProof.modifiers,[]);
 assert.equal(f.rules.rolls.readRequest('c',row.prospectiveRequest.id),null);assert.equal(f.rules.read('c',row.prospectiveRequest.id),null);
 assert.throws(()=>f.rules.prepareOwnerRollAction(row.prospectiveRequest,{check(){}}),/no executable consequence route/);
 assert.throws(()=>f.rules.rolls.createRequest(row.prospectiveRequest,{check(){}}),/no executable consequence route/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,difficulty:15},f.options),/Immutable/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),range);
 f.restart();assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',s.id),row);assert.deepEqual(f.rules.inspectNativeOwnerActionRollPlan('c',s.id,f.options),row);
 const later=await f.authoredSource('pc','I step to the safe ledge.'),move={...terms(f,later),resolution:'resolved_no_roll',distance:'Very Close',updates:request.updates};
 f.rules.commitNativePcMovement(move,f.options);assert.throws(()=>f.rules.inspectNativeOwnerActionRollPlan('c',s.id,f.options),/range revision/);
 assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',s.id),row);
});
test('rolled condition recovery plan requires delivered owned active condition and does not clear it',async t=>{
 const {f,conditionRef}=await deliveredReactionConditionFixture(t),s=await f.authoredSource('pc','I try to recover my bearings amid the confusion.'),input=plan(s,'condition_recovery',{...terms(f,s),conditionRef}),file=join(f.f.directory,'actions.sqlite'),before=readFileSync(file);
 const peer=await f.authoredSource('pc2','I try to recover their condition.');
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan(plan(peer,'condition_recovery',{...terms(f,peer,'pc2'),conditionRef}),f.options),/owned clearable/);
 assert.throws(()=>f.rules.commitNativePcConditionClear(input.effect.request,f.options),/no-roll adjudication/);
 const preview=f.rules.previewNativeOwnerActionRollPlan(input,f.options);assert.equal(preview.status,'preview');assert.deepEqual(readFileSync(file),before);
 const row=f.rules.prepareNativeOwnerActionRollPlan(input,f.options);assert.equal(row.prospectiveRequest.modifier,2);assert.equal(row.executionAuthority,false);assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions[0].status,'active');
 const later=await f.authoredSource('pc','I steady myself in the safe alcove.'),clear={...terms(f,later),resolution:'resolved_no_roll',conditionRef};
 f.rules.commitNativePcConditionClear(clear,f.options);assert.throws(()=>f.rules.inspectNativeOwnerActionRollPlan('c',s.id,f.options),/already cleared/);assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',s.id),row);
});
