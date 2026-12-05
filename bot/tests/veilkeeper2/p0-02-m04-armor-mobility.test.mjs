import test from 'node:test';
import assert from 'node:assert/strict';
import {armorProfile,armorStats,projectArmorDefense,armorWallWalking} from '../../src/v2/rules/srd-armor-profiles.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

const tunic={id:'tunic',name:'Spidersilk Tunic',category:'armor',tier:2,equipped:true};
const sheet={level:2,evasion:11,thresholds:{major:11,severe:22},resources:{armor:{current:0,max:4}},inventory:[tunic]};

// SRD pp. 51,72: the normal static Evasion projection and passive
// walking permission are independent; neither provides extra movement.
test('Wall-Crawling is source qualified and projects Evasion without stacking',()=>{
 const profile=armorProfile(tunic);
 assert.deepEqual(armorStats(profile,2,sheet),{thresholds:{major:11,severe:22},slots:4});
 assert.equal(profile.evasion,1);
 assert.equal(armorWallWalking(sheet).itemId,'tunic');
 assert.equal(armorWallWalking({...sheet,inventory:[{...tunic,equipped:false}]}),null);
 assert.equal(armorWallWalking({...sheet,inventory:[{...tunic,name:'Leather Armor',wallWalking:true}]}),null);
 assert.throws(()=>armorWallWalking({...sheet,inventory:[{...tunic,tier:1}]}),/Exact equipped Armor effect/);
 assert.throws(()=>armorWallWalking({...sheet,resources:{armor:{current:0,max:3}}}),/baseline/);
 assert.deepEqual(projectArmorDefense({level:2,evasion:10,inventory:[]},[tunic],{max:4}),{thresholds:{major:11,severe:22},evasion:11});
 assert.deepEqual(projectArmorDefense(sheet,[tunic],{max:4}),{});
 assert.deepEqual(projectArmorDefense(sheet,[],{max:0}),{thresholds:{major:2,severe:4},evasion:10});
});

test('Wall-Crawling reaches owner movement adjudication without inventing a move or a roll',async t=>{
 const f=await nativeFeatureUseFixture(t,{level:2,armorMax:4,armorMarked:0});
 const old=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[tunic],thresholds:sheet.thresholds,evasion:11};return pc;};
 const source=await f.authoredSource('pc','I walk a few feet up the wall away from the figure.');
 let authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const before=f.rules.readPcLife('c','pc'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 const move=authority.context(source).operations.find(v=>v.action.kind==='movement.resolve_no_roll');
 assert.match(move.reason,/Wall-Crawling allows walking on walls as easily as on the ground/);
 assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),range);
 const proposal=structuredClone(move);
 proposal.action.parameters.distance='Very Close';proposal.action.parameters.updates[0].band='Far';
 const receipt=authority.propose(source,proposal);
 assert.equal(receipt.effects_committed,true);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 f.restart();authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 assert.deepEqual(authority.propose(source,proposal),receipt);
});

import {createHash} from 'node:crypto';
import {armorActionTravelBands,armorConditionImmunity} from '../../src/v2/rules/srd-armor-profiles.js';
import {adjudicateNativeIntent} from '../../src/v2/native-intent-adjudication.js';
import {nativeResponseSchema} from '../../src/v2/native-response-schema.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const wyrdwood={id:'wyrdwood',name:'Wyrdwood Splint Armor',category:'armor',tier:2,equipped:true};
const quickSheet={level:2,evasion:10,thresholds:{major:12,severe:23},resources:{armor:{current:0,max:5}},inventory:[wyrdwood]};

test('Quick-Striding grants only the printed action travel and condition immunity',()=>{
 assert.deepEqual(armorActionTravelBands(quickSheet),['Melee','Very Close','Close','Far']);
 assert.equal(armorConditionImmunity(quickSheet,'Restrained').itemId,'wyrdwood');
 for(const condition of ['Vulnerable','Movement Limited','Hidden'])assert.equal(armorConditionImmunity(quickSheet,condition),null);
 const stowed={...quickSheet,inventory:[{...wyrdwood,equipped:false}]};
 assert.deepEqual(armorActionTravelBands(stowed),['Melee','Very Close','Close']);
 assert.equal(armorConditionImmunity(stowed,'Restrained'),null);
 assert.throws(()=>armorActionTravelBands({...quickSheet,level:1}),/Exact equipped Armor effect/);
});

test('Quick-Striding extends native ordinary and Spellcast bundled travel, without committing the movement',async t=>{
 const f=await nativeFeatureUseFixture(t,{level:2,armorMax:5,armorMarked:0});
 const old=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[wyrdwood],thresholds:quickSheet.thresholds,evasion:10};return pc;};
 const s=await f.authoredSource('pc','I run to Far range and try to distract the guard.'),o=f.options,authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:o});
 const range=f.rules.inspectEncounterRange('c','s','pc','npc',o);
 const gm=o.gmSourceAuthority.authenticate(o.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const request={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:s.id,sourceRevision:s.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll',distance:'Far',updates:[{npcId:'npc',band:'Far',expectedRangeHash:hash(range)}]};
 const input={declaration:s.text,difficulty:10,trait:'Instinct',stakes:'The guard might be distracted.',effect:{kind:'movement',request,incidental:true}};
 const preview=f.rules.previewNativeOwnerActionRollPlan(input,o);assert.equal(preview.effectsCommitted,false);
 const without={...o,readActorSnapshot:(c,a)=>{const actor=o.readActorSnapshot(c,a);return {...actor,data:{...actor.data,inventory:[]}};}};
 assert.throws(()=>f.rules.previewNativeOwnerActionRollPlan(input,without),/Incidental travel exceeds/);
 assert.throws(()=>f.rules.previewNativeOwnerActionRollPlan({...input,effect:{...input.effect,request:{...request,distance:'Very Far'}}},o),/Closed owner Action Roll plan/);
 const contacts=authority.featureMovementTargets(s);
 const feature=authority.compileFeatureMovement(s,{declaration:s.text,distance:'Far',timing:'before',updates:contacts.map(v=>({...v,band:'Far'}))},gm);
 assert.equal(feature.request.distance,'Far');
 const normalAuthority=createNativeNoRollAuthority({actionStore:f.rules,authorities:without});
 assert.throws(()=>normalAuthority.compileFeatureMovement(s,{declaration:s.text,distance:'Far',timing:'before',updates:contacts},gm),/Close feature movement/);
 const result=await adjudicateNativeIntent({source:s,authority,packet:{visibility:'recipients'},refresh:async()=>{},validate(){},
  generate:async ({context})=>{assert.equal(context.action_movement_range,'Far');
   const move=context.options.find(v=>v.kind==='movement.resolve_no_roll');
   const schema=nativeResponseSchema(context,false);assert.ok(schema.anyOf.some(v=>v.properties.incidental_movement&&v.properties.distance.enum.includes('Far')));
   return {text:JSON.stringify({decision:'roll',option:move.index,declaration:s.text,distance:'Far',bands:['Far'],trait:'Instinct',difficulty:10,stakes:'The guard might be distracted.',incidental_movement:true})};},
  commit:(p,d)=>authority.prepareRolled(s,p,d)});
 assert.equal(result.status,'awaiting_roll');
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',s.id).input.effect.request.distance,'Far');
 assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',o),range);
});
