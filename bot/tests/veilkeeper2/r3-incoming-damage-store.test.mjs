import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {createHash} from 'node:crypto';
function fixture(t,{marked=0,damage=16,useArmor=true,armorMarked=0}={}){
  const dir=mkdtempSync(join(tmpdir(),'vk3-incoming-effect-')),path=join(dir,'actions.sqlite');let store=openActionStore(path);const check=()=>{};
  t.after(()=>{store.close();assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));rmSync(dir,{recursive:true,force:true});});
  store.initializePcDefenses({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'control:1',hp:{current:marked,max:6},armorSlots:{current:armorMarked,max:3}},{check});
  const attack={id:'attack',campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'control:1',resultRef:'roll',resultHash:'roll-hash',termsHash:'offer-hash',sourceRef:'attack-source',sourceRevision:'1',damage,major:8,severe:16,defenses:{resistance:'none',armorReduction:1,armorAllowed:true}};
  const choice={id:'armor-choice',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:'attack',actorId:'pc',ownerUserId:'u',controlRevision:'control:1',resultRef:'roll',resultHash:'roll-hash',termsHash:'offer-hash',sourceRef:'owner-choice-source',sourceRevision:'1',useArmor};
  return {path,get store(){return store;},reopen(){store.close();store=openActionStore(path);},attack,choice,input:{campaignId:'c',attackRef:'attack',expectedRevision:1},options:{check,readAttack:()=>attack,readArmorChoice:()=>choice}};
}
test('native damage and owner Armor choice commit once with an immutable receipt across reopen',t=>{
  const f=fixture(t),result=f.store.commitIncomingDamage(f.input,f.options);f.reopen();
  assert.equal(result.after.hp.current,2);assert.equal(result.after.armorSlots.current,1);assert.equal(result.after.revision,2);assert.equal(result.outcome.effectsCommitted,true);assert.equal(f.store.readIncomingDeath('c','attack'),null);
  assert.deepEqual(f.store.commitIncomingDamage(f.input,f.options),result);assert.equal(f.store.readPcDefenses('c','pc').hp.current,2);
  assert.throws(()=>f.store.commitIncomingDamage(f.input,{...f.options,readArmorChoice:()=>({...f.choice,useArmor:false})}),/replay conflict/);
});
test('last marked HP atomically creates owner death eligibility without choosing a fate',t=>{
  const f=fixture(t,{marked:5,damage:8,useArmor:false}),result=f.store.commitIncomingDamage(f.input,f.options);f.reopen();
  assert.equal(result.outcome.hpMarks,1);assert.equal(result.after.hp.current,6);assert.equal(result.after.armorSlots.current,0);
  const eligible=f.store.readIncomingDeath('c','attack');assert.equal(eligible.status,'awaiting_owner');assert.equal(eligible.causeRef,result.id);assert.equal(eligible.ownerUserId,'u');assert.equal(eligible.move,undefined);
  assert.deepEqual(f.store.commitIncomingDamage(f.input,f.options),result);assert.deepEqual(f.store.readIncomingDeath('c','attack'),eligible);
});
test('wrong owner, result identity, stale revision and repeated bootstrap cannot patch defenses',t=>{
  const f=fixture(t);
  for(const patch of [{ownerUserId:'other'},{resultRef:'other'},{resultHash:'other'},{termsHash:'other'},{useArmor:'yes'}])assert.throws(()=>f.store.commitIncomingDamage(f.input,{...f.options,readArmorChoice:()=>({...f.choice,...patch})}));
  assert.throws(()=>f.store.commitIncomingDamage({...f.input,expectedRevision:2},f.options),/defense revision/);
  assert.throws(()=>f.store.commitIncomingDamage(f.input,{...f.options,readAttack:()=>({...f.attack,statePatch:{hp:0}})}),/Exact native hit/);
  assert.throws(()=>f.store.initializePcDefenses({...f.store.readPcDefenses('c','pc'),hp:{current:0,max:12}},{check:()=>{}}));
  assert.equal(f.store.readPcDefenses('c','pc').revision,1);assert.equal(f.store.readIncomingDamage('c','attack'),null);
});
test('changing native evidence or final authorization failure rolls back resources, receipt and death eligibility together',t=>{
  const f=fixture(t,{marked:5,useArmor:false});let reads=0;
  assert.throws(()=>f.store.commitIncomingDamage(f.input,{...f.options,readArmorChoice:()=>({...f.choice,sourceRevision:++reads===1?'1':'2'})}),/authority changed/);
  let checks=0;assert.throws(()=>f.store.commitIncomingDamage(f.input,{...f.options,check(){if(++checks===2)throw new Error('Owner source revoked');}}),/Owner source revoked/);f.reopen();
  assert.equal(f.store.readPcDefenses('c','pc').hp.current,5);assert.equal(f.store.readPcDefenses('c','pc').revision,1);assert.equal(f.store.readIncomingDamage('c','attack'),null);assert.equal(f.store.readIncomingDeath('c','attack'),null);
});

function deathEvidence(f,kind='review',patch={}){const eligible=f.store.readIncomingDeath('c','attack');return {id:kind,kind:`incoming_death_${kind}`,campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'control:1',requestRef:eligible.id,eligibilityHash:createHash('sha256').update(JSON.stringify(eligible)).digest('hex'),resourceRevision:2,actorSnapshotHash:'a'.repeat(64),sourceRef:'private-source',sourceRevision:'1',sequence:kind==='review'?1:2,...(kind==='choice'?{reviewRef:'review',move:'risk_it_all'}:{}),...patch};}
const deathSource={inspectReference:ref=>({campaign:'c',scene:'s',principal:ref==='other'?'other':'u',actors:['pc'],recipients:ref==='public'?['u','other']:['u']})};
test('all three owner death choices require private review and persist immutably without dice or fate',t=>{
  for(const move of ['risk_it_all','avoid_death','blaze_of_glory']){
    const f=fixture(t,{marked:5,useArmor:false});f.store.commitIncomingDamage(f.input,f.options);const review=deathEvidence(f),choice=deathEvidence(f,'choice',{move}),options={check:()=>{},sourceAuthority:deathSource};
    assert.throws(()=>f.store.recordIncomingDeathChoice('c','attack',{...options,readEvidence:()=>choice}),/reviewed ordered/);
    f.store.recordIncomingDeathReview('c','attack',{...options,readEvidence:()=>review});const receipt=f.store.recordIncomingDeathChoice('c','attack',{...options,readEvidence:()=>choice});f.reopen();
    assert.equal(receipt.status,'choice_saved');assert.equal(receipt.effectsCommitted,false);assert.equal(receipt.evidence.move,move);assert.deepEqual(f.store.recordIncomingDeathChoice('c','attack',{...options,readEvidence:()=>choice}),receipt);assert.equal(f.store.readPcDefenses('c','pc').hp.current,6);
    assert.throws(()=>f.store.recordIncomingDeathChoice('c','attack',{...options,readEvidence:()=>({...choice,move:move==='risk_it_all'?'avoid_death':'risk_it_all'})}),/Immutable/);
  }
});
test('public, other-owner, stale or pre-review death evidence cannot select a move',t=>{
  const f=fixture(t,{marked:5,useArmor:false});f.store.commitIncomingDamage(f.input,f.options);const options={check:()=>{},sourceAuthority:deathSource};
  for(const patch of [{sourceRef:'public'},{sourceRef:'other'},{resourceRevision:1},{eligibilityHash:'wrong'}])assert.throws(()=>f.store.recordIncomingDeathReview('c','attack',{...options,readEvidence:()=>deathEvidence(f,'review',patch)}));
  f.store.recordIncomingDeathReview('c','attack',{...options,readEvidence:()=>deathEvidence(f)});
  for(const patch of [{sequence:1},{reviewRef:'other'},{move:'automatic_death'},{actorSnapshotHash:'b'.repeat(64)}])assert.throws(()=>f.store.recordIncomingDeathChoice('c','attack',{...options,readEvidence:()=>deathEvidence(f,'choice',patch)}));
  assert.equal(f.store.readIncomingDeathChoice('c','attack'),null);
});


test('incoming damage preview uses identical rules without changing bytes, Armor, HP, receipts or death eligibility',t=>{
 for(const settings of [{marked:0,damage:16,useArmor:true},{marked:5,damage:8,useArmor:false}]){
  const f=fixture(t,settings),before=readFileSync(f.path),state=f.store.readPcDefenses('c','pc'),preview=f.store.previewIncomingDamage(f.input,f.options);
  assert.equal(preview.status,'preview');assert.equal(preview.effectsCommitted,false);assert.equal(preview.publicationAuthority,false);assert.equal(preview.outcome.effectsCommitted,false);assert.deepEqual(readFileSync(f.path),before);assert.deepEqual(f.store.readPcDefenses('c','pc'),state);assert.equal(f.store.readIncomingDamage('c','attack'),null);assert.equal(f.store.readIncomingDeath('c','attack'),null);
  f.reopen();assert.deepEqual(f.store.readPcDefenses('c','pc'),state);const committed=f.store.commitIncomingDamage(f.input,f.options);assert.deepEqual(committed.after,preview.after);assert.deepEqual({...committed.outcome,effectsCommitted:false},preview.outcome);
  const after=readFileSync(f.path),replay=f.store.previewIncomingDamage(f.input,f.options);assert.deepEqual(replay,{status:'already_committed',receiptRef:committed.id,effectsCommitted:false,publicationAuthority:false});assert.deepEqual(readFileSync(f.path),after);
 }
});

test('preview rejects foreign, changing or stale native owner evidence without writing defenses',t=>{
 const f=fixture(t),before=readFileSync(f.path);let reads=0;
 assert.throws(()=>f.store.previewIncomingDamage(f.input,{...f.options,readArmorChoice:()=>({...f.choice,ownerUserId:'other'})}));
 assert.throws(()=>f.store.previewIncomingDamage({...f.input,expectedRevision:2},f.options));
 assert.throws(()=>f.store.previewIncomingDamage(f.input,{...f.options,readArmorChoice:()=>({...f.choice,sourceRevision:++reads===1?'1':'2'})}),/authority changed/);
 assert.deepEqual(readFileSync(f.path),before);assert.equal(f.store.readIncomingDamage('c','attack'),null);
});

// SRD 2.0 p. 73: same Warded damage terms survive preview, settlement and replay.
test('flat damage mitigation persists through native damage settlement and replay',t=>{
 const f=fixture(t,{damage:16,useArmor:true});f.attack.defenses.flatReduction=4;
 const preview=f.store.previewIncomingDamage(f.input,f.options);assert.equal(preview.outcome.damageAfterFlatReduction,12);assert.equal(preview.outcome.hpMarks,1);assert.equal(f.store.readPcDefenses('c','pc').hp.current,0);
 const result=f.store.commitIncomingDamage(f.input,f.options);assert.equal(result.after.hp.current,1);assert.equal(result.after.armorSlots.current,1);f.reopen();assert.deepEqual(f.store.commitIncomingDamage(f.input,f.options),result);
});

// SRD p. 73 Resilient and Veiled City Modern Equipment Last-Light.
test('last-slot Armor waives the slot only on six, reduces severity in either branch, and never redraws',t=>{
 const source='armor:last-slot:'+'a'.repeat(64);
 for(const {face,marked,useArmor,expectedArmor,expectedHp,draws:expectedDraws} of [
  {face:6,marked:2,useArmor:true,expectedArmor:2,expectedHp:2,draws:1},
  {face:1,marked:2,useArmor:true,expectedArmor:3,expectedHp:2,draws:1},
  {face:6,marked:1,useArmor:true,expectedArmor:2,expectedHp:2,draws:0},
  {face:6,marked:2,useArmor:false,expectedArmor:2,expectedHp:3,draws:0}
 ]){
  const f=fixture(t,{armorMarked:marked,useArmor});f.attack.defenses.lastSlotWaiver=source;
  let draws=0;const opts={...f.options,rng:sides=>{assert.equal(sides,6);draws++;return face;}};
  const bytes=readFileSync(f.path),preview=f.store.previewIncomingDamage(f.input,opts);
  assert.equal(draws,0);assert.deepEqual(readFileSync(f.path),bytes);
  if(expectedDraws){assert.deepEqual(preview.pendingArmorRoll,{sides:6,waiveOn:6});assert.equal(preview.outcomes.marked.after.armorSlots.current,3);assert.equal(preview.outcomes.waived.after.armorSlots.current,2);}
  const result=f.store.commitIncomingDamage(f.input,opts);
  assert.equal(result.after.armorSlots.current,expectedArmor);assert.equal(result.after.hp.current,expectedHp);assert.equal(draws,expectedDraws);
  if(expectedDraws)assert.deepEqual(result.outcome.lastSlotRoll,{sourceRef:source,face,sides:6,waived:face===6});else assert.equal(result.outcome.lastSlotRoll,undefined);
  f.reopen();assert.deepEqual(f.store.commitIncomingDamage(f.input,opts),result);assert.equal(draws,expectedDraws);
 }
});
test('last-slot Armor invalid evidence or interrupted dice holds instead of drawing again',t=>{
 const f=fixture(t,{armorMarked:2});f.attack.defenses.lastSlotWaiver='not-a-qualified-source';
 assert.throws(()=>f.store.commitIncomingDamage(f.input,{...f.options,rng:()=>{throw Error('must not draw');}}),/printed last-slot/);
 f.attack.defenses.lastSlotWaiver='armor:last-slot:'+'b'.repeat(64);
 let calls=0;assert.throws(()=>f.store.commitIncomingDamage(f.input,{...f.options,rng:()=>{calls++;throw Error('interrupted entropy');}}),/interrupted entropy/);
 f.reopen();assert.throws(()=>f.store.commitIncomingDamage(f.input,{...f.options,rng:()=>{calls++;return 6;}}),/reconciliation; no redraw/);assert.equal(calls,1);
 assert.equal(f.store.readIncomingDamage('c','attack'),null);assert.equal(f.store.readPcDefenses('c','pc').armorSlots.current,2);assert.equal(f.store.readPcDefenses('c','pc').hp.current,0);
});

// SRD 2.0 pp. 72-74, Lined.
test('source-qualified Minor damage Stress defense is optional, atomic and replay-safe',t=>{
 const f=fixture(t,{damage:4,useArmor:false});
 f.store.initializeHope({campaignId:'c',actorId:'pc',ownerUserId:'u',hope:3,cap:6},{check(){}});
 f.store.initializePcLife({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'control:1',level:2,stress:{current:5,max:6},sourceRef:'bootstrap',sourceRevision:'1'},{check(){}});
 f.attack.defenses.minorStressNegation='armor:minor-stress:'+'b'.repeat(64);
 f.choice.useStress=true;
 const opts={...f.options,rng:()=>{throw Error('Lined is not a dice roll');}};
 assert.throws(()=>f.store.commitIncomingDamage(f.input,{...opts,readArmorChoice:()=>({...f.choice,useArmor:true})}),/Exact native hit/);
 assert.throws(()=>f.store.commitIncomingDamage(f.input,{...opts,readAttack:()=>({...f.attack,damage:8})}),/Minor damage/);
 assert.throws(()=>f.store.commitIncomingDamage(f.input,{...opts,readAttack:()=>({...f.attack,defenses:{...f.attack.defenses,minorStressNegation:'unknown'}})}),/printed Minor Stress/);
 const before=readFileSync(f.path),preview=f.store.previewIncomingDamage(f.input,opts);
 assert.equal(preview.outcome.hpMarks,0);assert.equal(preview.outcome.stressMarked,1);assert.deepEqual(readFileSync(f.path),before);
 const r=f.store.commitIncomingDamage(f.input,opts);
 assert.equal(r.outcome.hpMarks,0);assert.equal(r.after.hp.current,0);assert.equal(r.after.armorSlots.current,0);assert.equal(r.stressAfter.current,6);
 assert.equal(f.store.readPcLife('c','pc').life.stress.current,6);assert.equal(f.store.readIncomingDeath('c','attack'),null);
 f.reopen();assert.deepEqual(f.store.commitIncomingDamage(f.input,opts),r);assert.equal(f.store.readPcLife('c','pc').life.stress.current,6);
 const second={...f.input,attackRef:'attack2',expectedRevision:2};
 assert.throws(()=>f.store.commitIncomingDamage(second,{...opts,readAttack:()=>({...f.attack,id:'attack2'}),readArmorChoice:()=>({...f.choice,attackRef:'attack2',id:'new-choice'})}),/Available Stress and Minor damage/);
 assert.equal(f.store.readIncomingDamage('c','attack2'),null);
});

// SRD pp. 50, 72-74: Bulky marks compulsory Stress atomically with damage.
test('Bulky Severe damage commits compulsory Stress and overflow once',t=>{
 for(const [stress,useArmor,marked,hp,expectedStress] of [[5,false,0,3,6],[6,false,2,6,6],[5,true,0,2,5]]){
  const f=fixture(t,{damage:16,useArmor,marked});
  f.store.initializeHope({campaignId:'c',actorId:'pc',ownerUserId:'u',hope:3,cap:6},{check(){}});
  f.store.initializePcLife({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'control:1',level:2,stress:{current:stress,max:6},sourceRef:'bootstrap',sourceRevision:'1'},{check(){}});
  f.attack.defenses.severeStress='armor:severe-stress:'+'b'.repeat(64);
  const before=readFileSync(f.path),preview=f.store.previewIncomingDamage(f.input,f.options);
  assert.equal(preview.outcome.hp.current,hp);assert.equal(preview.outcome.stress.current,expectedStress);assert.deepEqual(readFileSync(f.path),before);
  const result=f.store.commitIncomingDamage(f.input,f.options);
  assert.equal(result.after.hp.current,hp);assert.equal(f.store.readPcLife('c','pc').life.stress.current,expectedStress);
  assert.equal(!!f.store.readIncomingDeath('c','attack'),hp===6);
  f.reopen();assert.deepEqual(f.store.commitIncomingDamage(f.input,f.options),result);
 }
});
test('a supplied weapon rider without the committed peer attack cannot alter HP or Stress',t=>{
 const f=fixture(t),before=readFileSync(f.path);
 f.attack.riders={deadly:true,nonlethal:false,poisonous:false,stressOnHit:1};
 assert.throws(()=>f.store.commitIncomingDamage(f.input,f.options),/Committed peer weapon rider authority/);
 assert.deepEqual(readFileSync(f.path),before);
});

test('SRD p. 73 Painful mandatory Armor mark Stress overflows HP and persists atomically',t=>{
 for(const [stress,useArmor,marked,expectedHp,expectedStress] of [[5,true,0,2,6],[6,true,3,6,6],[5,false,0,3,5]]){
  const f=fixture(t,{damage:16,useArmor,marked});
  f.store.initializeHope({campaignId:'c',actorId:'pc',ownerUserId:'u',hope:3,cap:6},{check(){}});
  f.store.initializePcLife({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'control:1',level:5,stress:{current:stress,max:6},sourceRef:'bootstrap',sourceRevision:'1'},{check(){}});
  f.attack.defenses.armorMarkStress='armor:armor-mark-stress:'+'a'.repeat(64);
  const before=readFileSync(f.path),preview=f.store.previewIncomingDamage(f.input,f.options);assert.deepEqual(readFileSync(f.path),before);
  assert.equal(preview.outcome.hp.current,expectedHp);assert.equal(preview.outcome.stress.current,expectedStress);
  const result=f.store.commitIncomingDamage(f.input,f.options);assert.equal(result.after.hp.current,expectedHp);assert.equal(result.after.armorSlots.current,Number(useArmor));assert.equal(f.store.readPcLife('c','pc').life.stress.current,expectedStress);
  assert.equal(!!f.store.readIncomingDeath('c','attack'),expectedHp===6);
  f.reopen();assert.deepEqual(f.store.commitIncomingDamage(f.input,f.options),result);
 }
});

test('SRD p. 74 Divine grants capped Hope only on actual Armor marks, atomically and without entropy',t=>{
 for(const [hope,useArmor,expected] of [[3,true,4],[6,true,6],[3,false,3]]){
  const f=fixture(t,{useArmor});f.store.initializeHope({campaignId:'c',actorId:'pc',ownerUserId:'u',hope,cap:6},{check(){}});
  f.attack.defenses.armorMarkHope='armor:armor-mark-hope:'+'a'.repeat(64);
  const options={...f.options,rng(){throw Error('Divine needs no entropy');}};
  const before=readFileSync(f.path),preview=f.store.previewIncomingDamage(f.input,options);
  assert.equal(preview.outcome.hopeGain,expected-hope);assert.deepEqual(readFileSync(f.path),before);
  const result=f.store.commitIncomingDamage(f.input,options);assert.equal(result.hopeAfter.hope,expected);assert.equal(result.outcome.hopeGain,expected-hope);
  assert.equal(f.store.readHope('c','pc').hope,expected);f.reopen();assert.deepEqual(f.store.commitIncomingDamage(f.input,options),result);
  assert.equal(f.store.readHope('c','pc').hope,expected);
 }
});

test('SRD p.73 Absorbing recovery is optional, scene-limited and atomic across restart',t=>{
 const f=fixture(t,{armorMarked:1,damage:16,useArmor:true});f.attack.defenses.absorbing='armor:absorbing:'+'a'.repeat(64);f.choice.recoverArmor=true;
 const opts={...f.options,rng(){throw Error('Absorbing does not roll');}};
 const before=readFileSync(f.path);assert.equal(f.store.incomingArmorRecoveryAvailable('c','pc','s'),true);
 assert.equal(f.store.previewIncomingDamage(f.input,opts).after.armorSlots.current,1);assert.deepEqual(readFileSync(f.path),before);
 assert.throws(()=>f.store.commitIncomingDamage(f.input,{...opts,readAttack:()=>({...f.attack,damage:4})}),/Magic damage and a marked Armor Slot/);
 const r=f.store.commitIncomingDamage(f.input,opts);assert.equal(r.after.hp.current,2);assert.equal(r.after.armorSlots.current,1);assert.equal(r.outcome.armorRecovery.cleared,1);
 f.reopen();assert.deepEqual(f.store.commitIncomingDamage(f.input,opts),r);assert.equal(f.store.incomingArmorRecoveryAvailable('c','pc','s'),false);
 const input={...f.input,attackRef:'next',expectedRevision:2};
 const second={...opts,readAttack:()=>({...f.attack,id:'next'}),readArmorChoice:()=>({...f.choice,id:'next-choice',attackRef:'next'})};
 assert.throws(()=>f.store.commitIncomingDamage(input,second),/already used this scene/);
 const newScene={...second,readAttack:()=>({...second.readAttack(),sceneId:'s2'}),readArmorChoice:()=>({...second.readArmorChoice(),sceneId:'s2'})};
 assert.equal(f.store.commitIncomingDamage(input,newScene).outcome.armorRecovery.cleared,1);
});
test('SRD p.73 Absorbing cannot clear an unmarked slot without marking one or use a forged defense',t=>{
 const f=fixture(t,{useArmor:false});f.choice.recoverArmor=true;f.attack.defenses.absorbing='armor:absorbing:'+'a'.repeat(64);
 assert.throws(()=>f.store.commitIncomingDamage(f.input,f.options),/marked Armor Slot/);
 f.attack.defenses.absorbing='fake';assert.throws(()=>f.store.commitIncomingDamage(f.input,f.options),/printed Absorbing/);
 assert.equal(f.store.incomingArmorRecoveryAvailable('c','pc','s'),true);
});
