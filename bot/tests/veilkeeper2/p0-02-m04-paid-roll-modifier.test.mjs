import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
import {armorPaidSpellcastOdds,armorProfile} from '../../src/v2/rules/srd-armor-profiles.js';
import {createDiscordOwnerRollChoices} from '../../src/v2/discord-owner-roll-choices.js';
import {openComponentDecisionStore} from '../../src/v2/component-decision-store.js';
import {createOwnerRollController} from '../../src/v2/rules/owner-roll-controller.js';
const armor={id:'stellar-armor',name:'Astral Raiment',category:'armor',tier:3,equipped:true};
async function fixture(t,stressMarked=2){
 const f=await nativeFeatureUseFixture(t,{level:5,armorMax:5,armorMarked:0,stressMarked}),old=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[armor],thresholds:{major:16,severe:32}};return pc;};
 const source=await f.authoredSource('pc','I cast Jinx on the figure and invoke Stellar.');
 const paid=armorPaidSpellcastOdds(f.options.readActorSnapshot('c','pc').data);
 const compiler=createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,...f.options});
 return {f,source,paid,compiler,parameters:{...f.locator,target_ref:f.contact.targetRef,paid_odds:paid.ref}};
}
test('SRD p.73 elected Spellcast modifier is source-pinned, optional and cannot overflow Stress',async t=>{
 const {f,source,paid,compiler,parameters}=await fixture(t,6);
 assert.equal(armorProfile(armor).score,5);
 assert.throws(()=>compiler.preview(source,'pc',parameters),/resource_operation_capacity/);
 assert.throws(()=>compiler.preview(source,'pc',{...parameters,paid_odds:'forged'}),/Exact equipped/);
 const {paid_odds,...ordinary}=parameters;
 const p=compiler.prepare(source,'pc',ordinary),r=f.rules.rolls.readRequest('c',p.requestRef);
 assert.equal(r.advantage,0);assert.equal(f.rules.readFeatureUseBinding('c',r.id).paidRollModifier,undefined);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,6);
 assert.equal(f.rules.readFeatureUseClaim('c',r.id),null);
});
for(const [name,faces,start,end] of [['success',[8,4,3],5,6],['miss',[1,2,1],2,3],['critical',[5,5,3],2,2]])test('SRD p.73 paid Spellcast '+name+' commits once before actual dice',async t=>{
 const {f,source,paid,compiler,parameters}=await fixture(t,start),p=compiler.prepare(source,'pc',parameters),q=p.requestRef,r=f.rules.rolls.readRequest('c',q);
 assert.equal(r.advantage,1);assert.match(r.stakes,/mark 1 Stress \(Stellar\)/);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,start);
 await f.publish(r,source);const message=f.f.sent.at(-1);message.createdTimestamp=Date.now()-1000;message.editedTimestamp=null;
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));f.rules.recordGmRollPass(gm,{campaignId:'c',requestRef:q},f.options);
 let draws=0;assert.throws(()=>f.rules.rolls.generateOwnerRoll('c',q,{interactionId:'forged',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){draws++;return 1;}}),/observed owner choice/);
 assert.equal(draws,0);assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,start);
 f.f.root.router.close();const decisions=openComponentDecisionStore(join(f.f.directory,'stellar-choice.sqlite')),choices=createDiscordOwnerRollChoices({client:f.f.client,sceneStore:f.f.root.sceneStore,sourceAuthority:f.options.sourceAuthority,rollStore:f.rules.rolls,preparation:f.preparation,notices:f.notices,decisionStore:decisions});try{
 const controller=createOwnerRollController({actionStore:f.rules,sourceAuthority:f.options.sourceAuthority,preparation:f.preparation,lifecycle:f.lifecycle,ownerInspector:f.ownerInspector,notices:f.notices,choices,featureOptions:f.options,rng:sides=>{assert.equal(f.rules.readPcLife('c','pc').life.stress.current,start+1);assert.equal(sides,draws<2?12:6);return faces[draws++];}});
 const event={id:'stellar-button',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,createdTimestamp:Date.now(),customId:'vk2roll:'+q,isButton:()=>true};
 f.f.client.emit('interactionCreate',event);const result=await controller.resolve(event);
 assert.equal(draws,3);assert.equal(result.resources.preRollStressSpent,1);assert.equal(result.roll.success,name!=='miss');assert.equal(f.rules.readPcLife('c','pc').life.stress.current,end);
 const use=f.rules.readFeatureUseClaim('c',q);assert.equal(use.payment.rule.feature,'Stellar');assert.equal(use.payment.before.life.stress.current,start);assert.equal(use.attemptRef,f.rules.rolls.readDiceAttempt('c',q).id);
 assert.deepEqual(await controller.resolve(event),result);assert.equal(draws,3);assert.deepEqual(f.rules.readFeatureUseClaim('c',q),use);
 choices.close();decisions.close();f.restart();assert.deepEqual(f.rules.readFeatureUseClaim('c',q),use);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,end);
 }finally{choices.close();try{decisions.close();}catch{}}
});
