import {mockSemanticProvider,claim,narrative} from './helpers/mock-semantic-provider.mjs';
const createNativeRoot=opts=>native_createNativeRoot({...opts,provider:mockSemanticProvider(opts.provider)});
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createNativeRoot as native_createNativeRoot} from '../../src/v2/native-root.js';
import {createR3Scaffold} from '../../src/v2/r3-scaffold.js';
import {R3_FAMILIES} from '../../src/v2/rules/r3-family-contracts.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
import {createNativeFeaturePreparationAuthority} from '../../src/v2/native-feature-preparation-authority.js';
import {createKernel,createMemoryJournal,TOOL_NAMES} from '../../src/v2/kernel.js';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

test('default native root reserves all mechanic areas without advertising unfinished actions or changing store bytes',async t=>{
 const f=await nativeCostFixture(t,{initialCost:false}),file=join(f.directory,'actions.sqlite'),before=readFileSync(file),r=f.root.r3.readiness();
 assert.equal(r.families.length,20);assert.deepEqual(r.families.map(row=>row.id),R3_FAMILIES.map(row=>row.id));assert.equal(r.phaseClosed,false);assert.equal(r.executionGrant,false);
 assert.ok(r.families.every(row=>!row.registered&&row.qualification==='pending'));assert.deepEqual(r.families.find(row=>row.id==='world_facts').missingPorts,['worldFacts.readCurrentScope']);
 assert.equal(f.root.r3.actions.supports('feature.prepare'),false);assert.equal(f.root.r3.actions.supports('hope_cost.commit'),true);
 r.families[0].remaining.length=0;assert.ok(f.root.r3.readiness().families[0].remaining.length>0);assert.deepEqual(readFileSync(file),before);
});

test('existing source-bound feature controller composes through four capabilities and private action inspection stays read-only',async t=>{
 const f=await nativeFeatureUseFixture(t),actorReaders=createCanonicalActorReaders({sceneStore:f.f.root.sceneStore,actionStore:f.rules,characterRepository:f.f.repository}),services={actionStore:f.rules,actorReaders,sceneReaders:f.f.root.sceneStore.readers},compiler=createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,...f.options});
 const factories={rolls:()=>({authority:createNativeFeaturePreparationAuthority({sourceAuthority:f.options.sourceAuthority,compiler}),receiptPrefix:'feature-preparation:'})},r3=createR3Scaffold({sourceAuthority:f.options.sourceAuthority,services,baseActions:f.f.root.r3.actions,factories});
 const kernel=createKernel({authority:{authenticate:()=>f.source,revalidate:f.options.sourceAuthority.revalidate},journal:createMemoryJournal(),actionAuthority:r3.actions}),cap=kernel.bind(kernel.intake({}));assert.deepEqual(Object.keys(cap).sort(),[...TOOL_NAMES].sort());
 const target=f.rules.describeTargets(f.source,f.options).targets[0],proposal={source_ref:f.source.id,actor_ref:'pc',expected_revision:f.source.revision,action:{kind:'feature.prepare',parameters:{...f.locator,target_ref:target.target_ref}}},receipt=cap.action_propose(proposal);
 assert.equal(receipt.status,'awaiting_notice');assert.equal(receipt.effects_committed,false);assert.deepEqual(cap.state_inspect({receipt_ref:receipt.receipt_ref}),receipt);
 const file=join(f.f.directory,'actions.sqlite'),before=readFileSync(file),view=r3.inspectAction(f.source,{action_ref:receipt.request_ref});assert.equal(view.state,'awaiting_notice');assert.equal(view.completion_authority,false);assert.equal(view.effects_committed,false);assert.equal(JSON.stringify(view).includes('PRIVATE_NPC_CANARY'),false);
 assert.throws(()=>r3.inspectAction({...f.source,principal:'other',recipients:['other']},{action_ref:receipt.request_ref}));assert.throws(()=>r3.inspectAction(f.source,{action_ref:receipt.request_ref,complete:true}));assert.deepEqual(readFileSync(file),before);assert.equal(f.rules.rolls.readDiceAttempt('c',receipt.request_ref),null);assert.equal(f.rules.readFeatureUseClaim('c',receipt.request_ref),null);
 delete factories.rolls;assert.equal(r3.readiness().families.find(row=>row.id==='rolls').registered,true);assert.deepEqual(cap.action_propose(proposal),receipt);
});

test('invalid family or persistence configuration is rejected before creating stores or invoking factories',async t=>{
 const f=await nativeCostFixture(t,{initialCost:false}),directory=join(f.directory,'must-not-exist');let calls=0;
 for(const r3FamilyFactories of [{jinx:()=>{calls++;}},{parity:()=>{calls++;}},{costs:()=>{calls++;}}])assert.throws(()=>createNativeRoot({...f.rootOptions,directory,r3FamilyFactories}));
 assert.equal(calls,0);assert.equal(existsSync(directory),false);
 const actorReaders=createCanonicalActorReaders({sceneStore:f.root.sceneStore,actionStore:f.root.actionStore,characterRepository:f.repository});
 assert.throws(()=>createR3Scaffold({sourceAuthority:{revalidate:()=>true},services:{actionStore:f.root.actionStore,actorReaders},baseActions:f.root.r3.actions,factories:{rolls:()=>{calls++;}}}),/dependencies unavailable/);assert.equal(calls,0);
});

test('native root discovers only entitled target labels through the four tools and retains their receipt lineage',async t=>{
 let discover=false,packet;
 const f=await nativeFeatureUseFixture(t,{generate:p=>{
   if(!discover)return {text:'A tall figure waits beside the door.'};
   if(!p.history.length)return {toolCalls:[{id:'targets',name:'context_read',arguments:{topic:'targets'}}]};
   packet=p.history[0].toolResults[0].result;return {text:'The figure remains beside the door.'};
 }});
 discover=true;
 const request={guildId:'c',channelId:'private',sceneId:'s',messageId:'attempt',userId:'u',actorId:'pc',mode:'private',ownerUserId:'u',gmRoleId:'gm'};
 const turn=await f.f.root.turns.respond(request);
 assert.equal(packet.status,'available');assert.equal(packet.targets.length,1);assert.equal(packet.targets[0].label,'A tall figure waits beside the door.');
 assert.equal(JSON.stringify(packet).includes('PRIVATE_NPC_CANARY'),false);
 assert.equal(f.f.root.r3.actions.supports('feature.prepare'),false);
 const draft=await f.f.root.turns.inspectPublication(turn.publication.id);
 assert.equal(draft.receiptDependencies.length,1);assert.equal(draft.receiptDependencies[0].receiptRef,packet.targets[0].target_ref);
 f.rotateContact();
 await assert.rejects(f.f.root.turns.inspectPublication(turn.publication.id),/target|receipt|authority/i);
 assert.equal(f.rules.rolls.readDiceAttempt('c',packet.targets[0].target_ref),null);
});

test('equipment and economy overrides replace only their own native operations',async t=>{
 const f=await nativeFeatureUseFixture(t);
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,key)&&key!=='close')f.f.repository[key]=value;
 const custom=kind=>()=>({
  authority:{describe:()=>[{kind,version:'1'}],supports:value=>value===kind,inspect(){},propose(){}},
  receiptPrefix:`${kind}:`,
 });
 f.f.rootOptions.nativeFeatureRollsEnabled=true;
 f.f.rootOptions.r3FamilyFactories={equipment:custom('equipment.custom')};
 f.restart();
 assert.equal(f.f.root.r3.actions.supports('equipment.custom'),true);
 assert.equal(f.f.root.r3.actions.supports('economy.offer_gold_transfer'),true);
 assert.equal(f.f.root.r3.actions.supports('equipment.offer_swap'),false);

 f.f.rootOptions.r3FamilyFactories={economy:custom('economy.custom')};
 f.restart();
 assert.equal(f.f.root.r3.actions.supports('economy.custom'),true);
 assert.equal(f.f.root.r3.actions.supports('economy.offer_gold_transfer'),false);
 assert.equal(f.f.root.r3.actions.supports('equipment.offer_swap'),true);
});

test('target lookup revocation during inference prevents publication even when the original source is unchanged',async t=>{
 let discover=false,f;
 f=await nativeFeatureUseFixture(t,{generate:p=>{
   if(!discover)return {text:'A tall figure waits beside the door.'};
   if(!p.history.length)return {toolCalls:[{id:'targets',name:'context_read',arguments:{topic:'targets'}}]};
   assert.equal(p.history[0].toolResults[0].result.targets.length,1);f.rotateContact();
   return {text:'The figure waits.'};
 }});
 discover=true;
 await assert.rejects(f.f.root.turns.respond({guildId:'c',channelId:'private',sceneId:'s',messageId:'attempt',userId:'u',actorId:'pc',mode:'private',ownerUserId:'u',gmRoleId:'gm'}));
 assert.equal(f.f.sent.length,1);
});
