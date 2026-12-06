import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createSourceFixturePackage} from './helpers/nc05-source-overlay.mjs';
test('NC5 registered renamed Quick source provenance settlement and revocation',{timeout:240000},async t=>{
 const {path}=createSourceFixturePackage(t,{registered:true});
 const env={...process.env};delete env.NODE_TEST_CONTEXT;
 const args=['--test','--test-timeout=120000','--test-name-pattern=^NC5 renamed Quick import (settles exact owner cost|rejects contradictory page)',join(path,'bot/tests/veilkeeper2/nc05-source-origin-registered-cases.mjs')];
 const code=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,args,{cwd:path,stdio:'inherit',env});
  child.once('error',reject);child.once('exit',(code,signal)=>resolve(code??signal));
 });
 assert.equal(code,0);
});
