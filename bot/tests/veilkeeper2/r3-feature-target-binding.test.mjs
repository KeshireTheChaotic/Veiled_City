import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {openRollAdjudications} from '../../src/v2/rules/roll-adjudications.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
test('a different visible adversary with identical Difficulty and stakes cannot replace the adjudicated target',async t=>{
 const f=await nativeFeatureUseFixture(t,{additionalNpcs:[{actorId:'other',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc',second:'other',band:'Close'}]}),other=f.observeTarget('other'),r=f.prepare();
 assert.equal(other.label.text,f.rules.inspectTarget(f.source,r.input.targetRef,f.options).label);
 assert.throws(()=>f.rules.bindFeatureUse({...r.input,targetRef:other.targetRef},f.options));
 assert.equal(f.rules.readFeatureUseBinding('c',r.request.id),null);assert.equal(f.rules.readFeatureUseClaim('c',r.request.id),null);assert.equal(f.rules.rolls.readResultForRequest('c',r.request.id),null);
});
test('target identity survives store reopen and root restart, exposes metadata only and revokes with the actual contact',async t=>{
 const extra=[];t.after(()=>{for(const s of extra.reverse())s.close();});
 const f=await nativeFeatureUseFixture(t),r=f.prepare(),expected=f.adjudications.readTargetIdentity('c',r.request.adjudicationRef),file=join(f.f.directory,'feature-adjudications.sqlite');
 assert.equal(expected.targetRef,r.input.targetRef);assert.equal(expected.targetActorId,'npc');assert.equal(expected.observerActorId,'pc');assert.equal(JSON.stringify(expected).includes('PRIVATE_NPC_CANARY'),false);assert.equal(Object.hasOwn(expected,'label'),false);
 const before=readFileSync(file),reopened=openRollAdjudications(file,{catalog:f.catalog,readActorSnapshot:(...args)=>f.options.readActorSnapshot(...args),inspectTarget:(a,ref)=>f.rules.inspectTarget(f.options.sourceAuthority.inspectReference(a.sourceRef,a.sourceRevision),ref,f.options)});extra.push(reopened);
 f.restart();assert.deepEqual(reopened.readTargetIdentity('c',r.request.adjudicationRef),expected);assert.deepEqual(readFileSync(file),before);
 const clone=reopened.readTargetIdentity('c',r.request.adjudicationRef);clone.targetActorId='forged';assert.deepEqual(reopened.readTargetIdentity('c',r.request.adjudicationRef),expected);
 f.rotateContact();assert.throws(()=>reopened.readTargetIdentity('c',r.request.adjudicationRef));assert.equal(reopened.read('c',r.request.adjudicationRef).id,r.request.adjudicationRef);
});
test('targeted identity cannot fall back to an unconfigured reader or silently rewrite old untargeted terms',async t=>{
 const extra=[];t.after(()=>{for(const s of extra.reverse())s.close();});
 const f=await nativeFeatureUseFixture(t),r=f.prepare(),file=join(f.f.directory,'feature-adjudications.sqlite'),withoutTarget=openRollAdjudications(file,{catalog:f.catalog,readActorSnapshot:f.options.readActorSnapshot});extra.push(withoutTarget);
 assert.equal(withoutTarget.readRollIdentity('c',r.request.adjudicationRef).feature,f.locator.feature);assert.throws(()=>withoutTarget.readTargetIdentity('c',r.request.adjudicationRef),/target reader/);
 const db=new DatabaseSync(file);try{const row=db.prepare('SELECT roll_identity FROM vk3_roll_adjudications WHERE campaign=? AND id=?').get('c',r.request.adjudicationRef),data=JSON.parse(row.roll_identity);delete data.target;data.version=1;db.prepare('UPDATE vk3_roll_adjudications SET roll_identity=? WHERE campaign=? AND id=?').run(JSON.stringify(data),'c',r.request.adjudicationRef);}finally{db.close();}
 const before=readFileSync(file);assert.equal(f.adjudications.readTargetIdentity('c',r.request.adjudicationRef),null);assert.equal(f.adjudications.readRollIdentity('c',r.request.adjudicationRef).feature,f.locator.feature);
 assert.throws(()=>f.rules.bindFeatureUse(r.input,f.options),/Source-owned target before condition inspection required/);assert.deepEqual(readFileSync(file),before);assert.equal(f.rules.readFeatureUseBinding('c',r.request.id),null);
});
test('a changed stored target cannot inherit an otherwise valid card and trait identity',async t=>{
 const f=await nativeFeatureUseFixture(t),r=f.prepare(),db=new DatabaseSync(join(f.f.directory,'feature-adjudications.sqlite'));
 try{const row=db.prepare('SELECT roll_identity FROM vk3_roll_adjudications WHERE campaign=? AND id=?').get('c',r.request.adjudicationRef),data=JSON.parse(row.roll_identity);data.target.targetActorId='forged';db.prepare('UPDATE vk3_roll_adjudications SET roll_identity=? WHERE campaign=? AND id=?').run(JSON.stringify(data),'c',r.request.adjudicationRef);}finally{db.close();}
 assert.throws(()=>f.adjudications.readTargetIdentity('c',r.request.adjudicationRef),/identity changed/);assert.throws(()=>f.rules.bindFeatureUse(r.input,f.options));assert.equal(f.rules.readFeatureUseClaim('c',r.request.id),null);
});
