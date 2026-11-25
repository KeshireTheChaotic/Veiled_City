import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openComponentDecisionStore} from '../../src/v2/component-decision-store.js';
import {createDiscordOwnerRollChoices} from '../../src/v2/discord-owner-roll-choices.js';
import {createOwnerRollController} from '../../src/v2/rules/owner-roll-controller.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function fixture(t,faces=[12,1]){
 const f=await nativeFeatureUseFixture(t),r=f.prepare({atomic:true}),decisions=openComponentDecisionStore(),seen=new WeakSet();t.after(()=>decisions.close());
 let draws=0,ready=true,choices;
 function compose(){
  const options=f.options,notices=f.notices;
  choices=createDiscordOwnerRollChoices({client:f.f.client,sceneStore:f.f.root.sceneStore,sourceAuthority:options.sourceAuthority,rollStore:f.rules.rolls,preparation:f.preparation,notices,decisionStore:decisions,clock:()=>30000,wasObserved:e=>seen.has(e),rebindRequest:(source,request)=>f.rules.inspectFeatureUseBinding(source.campaign,request.id,options)});
  return createOwnerRollController({actionStore:f.rules,sourceAuthority:options.sourceAuthority,preparation:f.preparation,lifecycle:f.lifecycle,ownerInspector:f.ownerInspector,notices,choices,featureOptions:options,rng:()=>faces[draws++],
   readPreRollDecision(c,q){if(!ready)return null;const req=f.rules.rolls.readRequest(c,q),binding=f.rules.readFeatureUseBinding(c,q);return {id:'fixture-gm-arbitration',campaignId:c,requestRef:q,sourceRef:req.sourceRef,sourceRevision:req.sourceRevision,termHash:req.termProof.hash,bindingHash:hash(binding),status:'ready'};}});
 }
 let controller=compose();await controller.publish('c',r.request.id);f.f.sent.at(-1).createdTimestamp=10000;
 const event={id:'owner-choice',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:20000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'resolve',getString:()=>r.request.id}};
 seen.add(event);
 return {f,r,event,get controller(){return controller;},get draws(){return draws;},setReady(v){ready=v;},restart(){choices.close();f.restart();controller=compose();}};
}
test('observed owner choice drives the same native lifecycle through atomic successful consequence and cold replay',async t=>{
 const x=await fixture(t),{f,r}=x;
 assert.equal(f.f.client.listenerCount('interactionCreate')>0,true);
 const result=await x.controller.resolve(x.event);
 assert.equal(result.status,'resolved');assert.equal(result.roll.hope,12);assert.equal(result.roll.fear,1);
 assert.equal(x.draws,2);assert.equal(f.rules.readHope('c','pc').hope,4);assert.equal(f.rules.read('c',r.request.id).status,'resolved');
 assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);
 x.restart();assert.deepEqual(await x.controller.resolve(x.event),result);assert.equal(x.draws,2);assert.equal(f.rules.readHope('c','pc').hope,4);
});
test('missing pre-roll GM arbitration and active Fear holds block entropy',async t=>{
 const x=await fixture(t);x.setReady(false);
 await assert.rejects(x.controller.resolve(x.event),/GM roll arbitration/);assert.equal(x.draws,0);
 x.setReady(true);x.f.rules.rolls.holdForFear('c',x.r.request.id,'fixture-interruption',{check(){}});
 await assert.rejects(x.controller.resolve(x.event),/Fear interruption/);assert.equal(x.draws,0);
 assert.equal(x.f.rules.readHope('c','pc').hope,3);
});
test('success with Fear applies the intrinsic effect but leaves GM consequence unresolved',async t=>{
 const x=await fixture(t,[5,12]),result=await x.controller.resolve(x.event);
 assert.equal(result.status,'awaiting_consequence');assert.equal(result.roll.duality,'Fear');assert.equal(result.resources.fearGain,1);
 assert.equal(x.f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);assert.equal(x.draws,2);
});
