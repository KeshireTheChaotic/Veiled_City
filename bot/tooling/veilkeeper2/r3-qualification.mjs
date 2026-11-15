import assert from 'node:assert/strict';
import {R3_FAMILIES,r3Family} from '../../src/v2/rules/r3-family-contracts.js';
/** Finite, fixture-owned RNG stream; never installed as a production RNG. */
export function fixedNativeRng(faces){
 if(!Array.isArray(faces)||faces.some(face=>!Number.isSafeInteger(face)||face<1))throw new TypeError('Explicit native die faces required');
 const values=[...faces];let count=0;
 return Object.freeze({draw(sides){if(!Number.isSafeInteger(sides)||sides<2||count>=values.length||values[count]>sides)throw new Error('Fixed native RNG exhausted or invalid for die');return values[count++];},count:()=>count});
}
const refusalModes=new Set(['source_revocation','transaction_rollback','crash_recovery','adoption_reject']);
const modes=new Set(['preview','fixed_rng','replay','restart','concurrent_replay',...refusalModes,'adopt_rollback']);
/** Generic native fixture harness. Expected outputs come from source-linked
 * rule fixtures, not execution of deprecated runtime or model outcome flags.
 * Drivers own real isolated stores/transport and native authority composition.
 * A harness pass alone is neither rule parity nor live Discord qualification. */
export async function runR3Case(spec,createDriver){
 spec=structuredClone(spec);
 r3Family(spec?.family);
 if(typeof spec.id!=='string'||!spec.id||!modes.has(spec.mode)||!Array.isArray(spec.sourceRefs)||!spec.sourceRefs.length||spec.sourceRefs.some(ref=>typeof ref!=='string'||!ref)||typeof createDriver!=='function')throw new TypeError('Source-linked native qualification case required');
 if(!refusalModes.has(spec.mode)&&!Object.hasOwn(spec,'expected'))throw new Error('Source-owned expected native outcome required');
 const driver=await createDriver(structuredClone(spec));
 const capture=async()=>{const draws=driver.drawCount();assert.ok(Number.isSafeInteger(draws)&&draws>=0);return {state:structuredClone(await driver.snapshot()),draws};};
 try{
  if(['invoke','snapshot','drawCount','close'].some(key=>typeof driver?.[key]!=='function'))throw new TypeError('Complete isolated native qualification driver required');
  if(refusalModes.has(spec.mode)){
   if(typeof spec.expectedError!=='string'||!spec.expectedError)throw new Error('Exact expected native refusal required');
   if(spec.mode==='source_revocation'){assert.equal(typeof driver.revoke,'function');await driver.revoke();}
   if(spec.mode==='transaction_rollback'){assert.equal(typeof driver.injectWriteFailure,'function');await driver.injectWriteFailure();}
   if(spec.mode==='crash_recovery'){
    assert.equal(typeof driver.crashAndRestart,'function');await driver.crashAndRestart();
    assert.ok(Object.hasOwn(spec,'expectedState'),'Crash recovery requires a durable-claim state oracle');
    assert.deepEqual(await driver.snapshot(),spec.expectedState);
   }
   const before=await capture();
   await assert.rejects(async()=>driver.invoke(),error=>error?.code===spec.expectedError||error?.message===spec.expectedError);
   assert.deepEqual(await capture(),before,'Refused operation changed native state or entropy');
  }else if(spec.mode==='adopt_rollback'){
   assert.equal(typeof driver.rollback,'function');
   if(!Object.hasOwn(spec,'expectedRollbackState'))throw new Error('Explicit rollback state including preserved ancestry/entropy required');
   assert.deepEqual(await driver.invoke(),spec.expected);
   const draws=driver.drawCount();await driver.rollback();
   assert.deepEqual(await driver.snapshot(),spec.expectedRollbackState);assert.equal(driver.drawCount(),draws,'Rollback consumed or replaced entropy');
  }else{
   const before=await capture();
   const first=spec.mode==='concurrent_replay'?await Promise.all([driver.invoke(),driver.invoke()]):[await driver.invoke()];
   first.forEach(value=>assert.deepEqual(value,spec.expected));const result=first[0];
   const after=await capture();
   if(Object.hasOwn(spec,'expectedState'))assert.deepEqual(after.state,spec.expectedState);
   if(spec.mode==='concurrent_replay'){
    assert.ok(Object.hasOwn(spec,'expectedState'),'Concurrent claims need a source-owned single-effect state oracle');
    assert.ok(Number.isSafeInteger(spec.expectedDraws)&&spec.expectedDraws>=0);
    assert.equal(after.draws-before.draws,spec.expectedDraws);
   }
   if(spec.mode==='preview')assert.deepEqual(after,before,'Preview changed native state or entropy');
   else if(spec.mode==='fixed_rng'){
    assert.ok(Number.isSafeInteger(spec.expectedDraws)&&spec.expectedDraws>=0);
    assert.equal(after.draws-before.draws,spec.expectedDraws);
   }else{
    if(spec.mode==='restart'){assert.equal(typeof driver.restart,'function');await driver.restart();}
    const outputs=spec.mode==='concurrent_replay'?await Promise.all([driver.invoke(),driver.invoke()]):[await driver.invoke()];
    outputs.forEach(value=>assert.deepEqual(value,result));
    assert.deepEqual(await capture(),after,'Replay/restart changed native state or redrew dice');
   }
  }
  return Object.freeze({id:spec.id,family:spec.family,mode:spec.mode,sourceRefs:[...spec.sourceRefs],status:'passed',qualification:'native_fixture_only'});
 }finally{if(typeof driver?.close==='function')await driver.close();}
}
/** Missing scenario classes remain explicit even when a focused slice is green. */
export function r3Coverage(results){
 if(!Array.isArray(results)||new Set(results.map(row=>row.id)).size!==results.length)throw new Error('Unique observed native case results required');
 for(const row of results){r3Family(row.family);if(row.status!=='passed'||!modes.has(row.mode)||row.qualification!=='native_fixture_only')throw new Error('Observed native fixture result required');}
 return {phase:'R3',phaseClosed:false,families:R3_FAMILIES.map(row=>{const passed=new Set(results.filter(result=>result.family===row.id).map(result=>result.mode));return {id:row.id,missing:row.scenarios.filter(mode=>!passed.has(mode)),scenarioClassesCovered:row.scenarios.every(mode=>passed.has(mode)),parityQualified:false};})};
}
