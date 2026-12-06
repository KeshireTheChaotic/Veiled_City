import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createSourceFixturePackage} from './helpers/nc05-source-overlay.mjs';

// Run actual registered paths inside the disposable package. Do not activate
// test aliases in the parent process or change any production source file.
test('NC5 registered fixture-only source admission', {timeout:300000}, async t=>{
 const {path,fixtures}=createSourceFixturePackage(t,{registered:true});
 const dir=join(path,'bot/tests/veilkeeper2'),file=join(dir,'r3-native-pc-attack.test.mjs');
 const original=readFileSync(file,'utf8');
 const old="{id:'wire',name:'Razor Wire',equipped:true,weapon_slot:'secondary',trait:'Finesse',range:'Very Close',damage_die:6,damage_modifier:3,damage_type:'physical',features:['Entangling']}";
 assert.equal(original.split(old).length,2,'Exact retained Entangling fixture anchor');
 const wire=fixtures[2];
 writeFileSync(file,original.replace(old,"{...inventoryExchangeCatalog("+JSON.stringify(wire.name)+"),id:'wire',equipped:true}"));
 const args=['--test','--test-timeout=180000','--test-concurrency=2','--test-name-pattern=^NC5 renamed Health Potion|^NC5 renamed Quick import settles|^NC5 renamed Quick import rejects changed source|^Entangling uses paid temporary condition on (hit|miss)$',join(dir,'nc05-source-origin-registered-cases.mjs'),file];
 const exitCode=await new Promise((resolve,reject)=>{
  const env={...process.env};delete env.NODE_TEST_CONTEXT;
  const child=spawn(process.execPath,args,{cwd:path,stdio:'inherit',env});
  child.once('error',reject);child.once('exit',(code,signal)=>resolve(code??signal));
 });
 assert.equal(exitCode,0,'Registered fixture settlements must succeed');
});
