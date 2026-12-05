import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
async function cast(t,faces=[12,1]){
 const f=await nativeFeatureUseFixture(t),r=f.prepare({atomic:true});await f.publish(r.request);let draws=0;
 const roll=f.rules.rolls.generateOwnerRoll('c',r.request.id,{interactionId:'condition-cast',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){return faces[draws++];}});
 f.lifecycle.ownerRolled(f.source,r.request.id,roll.id);
 f.rules.commitActionRoll({campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}});
 return {f,r,roll,draws,input:{campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:5}};
}
test('a committed successful native Jinx creates one durable source-bound condition and replay cannot spend or apply twice',async t=>{
 const {f,r,input,draws}=await cast(t),file=join(f.f.directory,'actions.sqlite'),before=readFileSync(file),preview=f.rules.previewFeatureCondition(f.source,input,f.options);
 assert.equal(draws,2);assert.equal(preview.conditionApplied,true);assert.deepEqual(readFileSync(file),before);assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,0);
 const result=f.rules.commitFeatureCondition(f.source,input,f.options),window=f.rules.readNativeNpcConditionWindow('c','npc');
 assert.equal(result.featureEffectsCommitted,true);assert.equal(result.allActionConsequencesCommitted,false);assert.equal(result.publicationAuthority,false);assert.equal(window.conditions.length,1);assert.equal(window.conditions[0].condition,'Vulnerable');assert.equal(window.conditions[0].duration.until,'target_action_success_against_caster_or_ally');assert.equal(window.conditions[0].casterActorId,'pc');
 assert.equal(f.rules.read('c',r.request.id).status,'awaiting_consequence');assert.equal(f.rules.readHope('c','pc').hope,4);
 assert.deepEqual(f.rules.commitFeatureCondition(f.source,input,f.options),result);assert.equal(f.rules.readHope('c','pc').hope,4);
 f.setActive(false);assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),window);f.setActive(true);f.restart();assert.deepEqual(f.rules.readNativeNpcConditionWindow('c','npc'),window);assert.deepEqual(f.rules.commitFeatureCondition(f.source,input,f.options),result);
});
test('native failure applies no condition and supplied outcome fields or another source cannot override the dice',async t=>{
 const {f,input}=await cast(t,[1,2]);
 for(const changed of [{...input,success:true},{...input,condition:'Vulnerable'},{...input,rollRef:'invented'}])assert.throws(()=>f.rules.commitFeatureCondition(f.source,changed,f.options));
 assert.throws(()=>f.rules.commitFeatureCondition({...f.source,principal:'other'},input,f.options));
 const result=f.rules.commitFeatureCondition(f.source,input,f.options);assert.equal(result.condition,null);assert.equal(result.plan.condition,null);assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,0);assert.equal(f.rules.readHope('c','pc').hope,3);
});
test('actual native target condition becomes compulsory advantage and corrupted condition ancestry is held',async t=>{
 const {f,input}=await cast(t);assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,0);f.rules.commitFeatureCondition(f.source,input,f.options);
 // A new read-only plan is not another permitted use of this once-per-target
 // feature. It qualifies the condition-odds reader before any new dice/effect.
 const a={id:'odds-preview',revision:'1',campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:f.source.id,sourceRevision:f.source.revision,status:'accepted',difficulty:10,stakes:'Read-only odds',trait:'Instinct',modifierRefs:[]},targetRef=f.rules.describeTargets(f.source,f.options).targets[0].target_ref;
 a.modifierRefs=f.modifiers.previewMandatoryRefs(f.source,a,f.locator,{targetRef});assert.equal(a.modifierRefs.length,1);
 f.adjudications.save(f.source,a,{check(){},spellcast:f.locator,targetRef});const actor=f.options.readActorSnapshot('c','pc'),modifier=f.modifiers.inspectModifier(f.source,a,a.modifierRefs[0],actor);assert.equal(modifier.kind,'advantage');assert.equal(modifier.amount,1);
 assert.deepEqual(f.modifiers.readMandatoryRefs(f.source,a,actor),a.modifierRefs);assert.equal(JSON.stringify(modifier).includes('Vulnerable'),false);
 const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'));try{const row=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign='c' AND json_extract(data,'$.kind')='native_npc_condition'").get(),data=JSON.parse(row.data);data.condition='Invented';db.prepare("UPDATE vk3_action_events SET data=? WHERE campaign='c' AND source=?").run(JSON.stringify(data),row.source);}finally{db.close();}
 assert.throws(()=>f.modifiers.readMandatoryRefs(f.source,a,actor),/ancestry/);assert.throws(()=>f.rules.readNativeNpcConditionWindow('c','npc'),/ancestry/);
});

test('source-complete successful action settles condition and final action state atomically and survives cold replay',async t=>{
 const {f,r,input}=await cast(t),file=join(f.f.directory,'actions.sqlite'),before=readFileSync(file);
 const plan=f.rules.previewFeatureActionResolution(f.source,input,f.options);
 assert.deepEqual(plan.completionPlan.effects,['condition']);assert.equal(plan.allActionConsequencesCommitted,false);assert.deepEqual(readFileSync(file),before);
 const result=f.rules.resolveFeatureAction(f.source,input,f.options);
 assert.equal(result.allActionConsequencesCommitted,true);assert.equal(result.actionAfter.status,'resolved');assert.equal(result.publicationAuthority,false);
 assert.equal(f.rules.read('c',r.request.id).status,'resolved');assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);
 assert.equal(f.rules.readHope('c','pc').hope,4);assert.deepEqual(f.rules.resolveFeatureAction(f.source,input,f.options),result);
 f.restart();assert.deepEqual(f.rules.resolveFeatureAction(f.source,input,f.options),result);assert.equal(f.rules.readHope('c','pc').hope,4);
});

test('success with Fear cannot self-certify a complete action, but native partial condition remains available',async t=>{
 const {f,r,input}=await cast(t,[5,12]),file=join(f.f.directory,'actions.sqlite'),before=readFileSync(file);
 assert.throws(()=>f.rules.resolveFeatureAction(f.source,input,f.options),/complete consequence plan unavailable/);
 assert.deepEqual(readFileSync(file),before);assert.equal(f.rules.read('c',r.request.id).status,'awaiting_consequence');
 const partial=f.rules.commitFeatureCondition(f.source,input,f.options);assert.equal(partial.condition.condition,'Vulnerable');assert.equal(partial.allActionConsequencesCommitted,false);
});

test('failure with Hope remains unresolved and a partial receipt cannot be promoted to complete',async t=>{
 const {f,r,input}=await cast(t,[2,1]);assert.throws(()=>f.rules.resolveFeatureAction(f.source,input,f.options),/complete consequence plan unavailable/);
 assert.equal(f.rules.read('c',r.request.id).status,'awaiting_consequence');
 const success=await cast(t);success.f.rules.commitFeatureCondition(success.f.source,success.input,success.f.options);
 assert.throws(()=>success.f.rules.resolveFeatureAction(success.f.source,success.input,success.f.options),/partial consequence cannot be promoted/);
});

test('finalization revocation rolls back condition and resolved state while retaining prior native roll settlement',async t=>{
 const {f,r,input}=await cast(t),before=f.rules.read('c',r.request.id),hope=f.rules.readHope('c','pc');
 assert.throws(()=>f.rules.resolveFeatureAction(f.source,input,{...f.options,check(){if(f.rules.read('c',r.request.id).status==='resolved')throw new Error('revoked finalization');}}),/revoked finalization/);
 assert.deepEqual(f.rules.read('c',r.request.id),before);assert.deepEqual(f.rules.readHope('c','pc'),hope);
 assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,0);assert.equal(f.rules.readFeatureConditionConsequence('c',r.request.id),null);
});

test('critical action resolution applies the source-defined condition exactly once, not attack damage',async t=>{
 const {f,r,input}=await cast(t,[6,6]),receipt=f.rules.resolveFeatureAction(f.source,input,f.options);
 assert.equal(receipt.completionPlan.duality,'Critical');assert.equal(receipt.actionAfter.status,'resolved');
 assert.deepEqual(receipt.completionPlan.effects,['condition']);assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);
 assert.equal(f.rules.readHope('c','pc').hope,4);assert.deepEqual(f.rules.resolveFeatureAction(f.source,input,f.options),receipt);
});


// SRD pp. 48, 51; Veiled City Hex/Jinx: ordinary Close movement is
// independent of Spellcast success, but card use and condition stay native.
test('feature-bound Close or Quick-Striding Far movement before or after Spellcast uses one roll and survives restart',async t=>{
 for(const distance of ['Close','Far'])for(const timing of ['before','after'])for(const faces of [[12,1],[1,2]]){
  const f=await nativeFeatureUseFixture(t,{initialRange:timing==='before'?'Far':'Close',...(distance==='Far'?{level:2,armorMax:5,armorMarked:0}:{})});
  if(distance==='Far'){const old=f.f.repository.getCharacter;f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[{id:'wyrdwood',name:'Wyrdwood Splint Armor',category:'armor',tier:2,equipped:true}],thresholds:{major:12,severe:23},evasion:10};return pc;};}
  const source=await f.authoredSource('pc',timing==='before'?'I step closer and cast Jinx at the figure.':'I cast Jinx at the figure then step back.');
  const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options}),compiler=createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,movementAuthority:authority,...f.options});
  const targets=authority.featureMovementTargets(source);assert.equal(targets.length,1);
  const parameters={...f.locator,target_ref:f.contact.targetRef,movement:{declaration:source.text,distance,timing,updates:[{target_ref:targets[0].target_ref,band:timing==='before'?'Close':'Far'}]}};
  const before=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
  assert.throws(()=>compiler.preview(source,'pc',{...parameters,movement:{...parameters.movement,distance:distance==='Far'?'Very Far':'Far'}}),/Close feature movement/);
  const preview=compiler.preview(source,'pc',parameters);assert.match(preview.adjudication.stakes,/This movement occurs on either roll result/);
  assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);
  const prepared=compiler.prepare(source,'pc',parameters),q=prepared.requestRef,r=f.rules.rolls.readRequest('c',q);
  assert.equal(f.rules.readFeatureUseClaim('c',q),null);
  await f.publish(r,source);let draws=0;
  const roll=f.rules.rolls.generateOwnerRoll('c',q,{interactionId:'feature-movement',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){return faces[draws++];}});
  f.lifecycle.ownerRolled(source,q,roll.id);
  f.rules.commitActionRoll({campaignId:'c',requestRef:q,rollRef:roll.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}});
  const input={campaignId:'c',requestRef:q,rollRef:roll.id,expectedActionRevision:5};
  const success=faces[0]===12;
  assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);
  const receipt=success?f.rules.resolveFeatureAction(source,input,f.options):f.rules.commitFeatureCondition(source,input,f.options);
  assert.equal(draws,2);assert.equal(!!receipt.condition,success);assert.equal(receipt.movementTiming,timing);
  const movement=f.rules.readNativePcNoRoll('c',source.id,true);assert.equal(movement.id,receipt.movementRef);assert.equal(movement.rollProof.rollRef,roll.id);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,timing==='before'?'Close':'Far');
  assert.equal(f.rules.readActionRollSettlement('c',q).spotlight.count,1);
  f.restart();const savedSource=f.options.sourceAuthority.inspectReference(source.id,source.revision);
  assert.deepEqual(f.rules.readNativePcNoRoll('c',source.id,true),movement);
  assert.deepEqual(success?f.rules.resolveFeatureAction(savedSource,input,f.options):f.rules.commitFeatureCondition(savedSource,input,f.options),receipt);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,timing==='before'?'Close':'Far');
 }
});
