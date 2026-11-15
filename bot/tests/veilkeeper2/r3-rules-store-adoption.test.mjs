import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync,appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectRulesStore,previewRulesStoreAdoption,adoptRulesStore,rollbackRulesStore} from '../../src/v2/rules/rules-store-adoption.js';
import {actionTableSql} from '../../src/v2/rules/action-schema.js';
import {createFearReservations} from '../../src/v2/rules/fear-reservations.js';
import {runRulesAdoption} from '../../tooling/veilkeeper2/adopt-rules-store.mjs';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
const paths=f=>({file:join(f.directory,'actions.sqlite'),backupPath:join(f.directory,'actions.backup.sqlite'),receiptPath:join(f.directory,'adoption.json')});
const options=p=>({backupPath:p.backupPath,receiptPath:p.receiptPath,expectedFingerprint:inspectRulesStore(p.file).fingerprint});

test('populated seven-table dry run is byte-identical and creates no backup or receipt',async t=>{
 const f=await nativeCostFixture(t),p=paths(f);f.root.close();const before=readFileSync(p.file),plan=previewRulesStoreAdoption(p.file);
 assert.equal(plan.before.version,'native7');assert.equal(plan.before.tables.vk3_actions.rows,1);assert.equal(plan.before.tables.vk3_cost_terms.rows,1);assert.equal(plan.addTables.length,5);assert.equal(plan.writes,false);assert.deepEqual(readFileSync(p.file),before);assert.equal(existsSync(p.backupPath),false);assert.equal(existsSync(p.receiptPath),false);
 assert.throws(()=>runRulesAdoption(['--db',p.file,'--apply','--backup',p.backupPath,'--receipt',p.receiptPath]),/offline/);assert.deepEqual(readFileSync(p.file),before);
});

test('adoption preserves pending native owner state and rollback restores the seven-table logical snapshot',async t=>{
 const f=await nativeCostFixture(t),p=paths(f),pending=f.root.actionStore.read('c','cost'),hope=f.root.actionStore.readHope('c','pc');f.root.close();const before=inspectRulesStore(p.file),receipt=adoptRulesStore(p.file,options(p));
 assert.equal(receipt.status,'adopted');assert.equal(inspectRulesStore(p.file).version,'native12');assert.equal(inspectRulesStore(p.backupPath).fingerprint,before.fingerprint);assert.equal(JSON.parse(readFileSync(p.receiptPath,'utf8')).after.fingerprint,receipt.receipt.after.fingerprint);
 f.rootOptions.nativeRulesStoreEnabled=true;f.restart();assert.deepEqual(f.root.actionStore.read('c','cost'),pending);assert.deepEqual(f.root.actionStore.readHope('c','pc'),hope);assert.equal(f.root.r3.readiness().families.find(row=>row.id==='rolls').missingPorts.length,0);assert.equal(f.root.actionStore.fear.read('c','unknown'),null);f.root.close();
 assert.equal(rollbackRulesStore(p.file,{receiptPath:p.receiptPath}).status,'rolled_back');assert.equal(inspectRulesStore(p.file).fingerprint,before.fingerprint);assert.equal(rollbackRulesStore(p.file,{receiptPath:p.receiptPath}).status,'already_rolled_back');
 f.rootOptions.nativeRulesStoreEnabled=false;f.restart();assert.deepEqual(f.root.actionStore.read('c','cost'),pending);assert.equal(f.root.actionStore.rolls,undefined);
});

test('actual delivered owner consent and spent Hope retain replay protection after adoption and root restart',async t=>{
 const f=await nativeCostFixture(t);await f.root.costs.present(f.source,'cost');const event=f.event('observed-owner');event.client.emit('interactionCreate',event);await f.root.drain();assert.equal(f.root.actionStore.readHope('c','pc').hope,1);
 const p=paths(f),action=f.root.actionStore.read('c','cost'),consents=f.root.actionStore.readConsentsForAction('c','cost'),outcome=f.root.actionStore.readOutcome('c','cost');assert.equal(consents.length,1);f.root.close();adoptRulesStore(p.file,options(p));
 f.rootOptions.nativeRulesStoreEnabled=true;f.restart();const before=inspectRulesStore(p.file);event.client.emit('interactionCreate',event);await f.root.drain();assert.equal(f.root.actionStore.readHope('c','pc').hope,1);assert.deepEqual(f.root.actionStore.read('c','cost'),action);assert.deepEqual(f.root.actionStore.readConsentsForAction('c','cost'),consents);assert.deepEqual(f.root.actionStore.readOutcome('c','cost'),outcome);assert.equal(inspectRulesStore(p.file).fingerprint,before.fingerprint);
});

test('nine-table adoption preserves an existing native Fear pool without inferring new balances',async t=>{
 const f=await nativeCostFixture(t),p=paths(f);f.root.close();const db=new DatabaseSync(p.file);db.exec(actionTableSql('vk3_fear_pool'));db.exec(actionTableSql('vk3_fear_reservations'));
 const tx=(check,fn)=>{db.exec('BEGIN IMMEDIATE');try{check();const r=fn();check();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 createFearReservations({db,tx}).initialize('c',7,{check(){}});db.close();const before=inspectRulesStore(p.file);assert.equal(before.version,'native9');const adopted=adoptRulesStore(p.file,options(p));assert.equal(adopted.receipt.addedTables.length,3);
 const read=new DatabaseSync(p.file,{readOnly:true});assert.equal(read.prepare('SELECT amount FROM vk3_fear_pool WHERE campaign=?').get('c').amount,7);assert.equal(read.prepare('SELECT COUNT(*) AS n FROM vk3_fear_pool').get().n,1);read.close();rollbackRulesStore(p.file,{receiptPath:p.receiptPath});assert.equal(inspectRulesStore(p.file).fingerprint,before.fingerprint);
});

test('stale plans, non-native schemas and existing output files refuse without overwriting state',async t=>{
 const f=await nativeCostFixture(t),p=paths(f);f.root.close();const before=readFileSync(p.file),o=options(p);assert.throws(()=>adoptRulesStore(p.file,{...o,expectedFingerprint:'0'.repeat(64)}),/SOURCE_CHANGED/);assert.equal(existsSync(p.backupPath),false);assert.deepEqual(readFileSync(p.file),before);
 const first=adoptRulesStore(p.file,o),after=readFileSync(p.file);assert.throws(()=>adoptRulesStore(p.file,o),/NEW_BACKUP/);assert.deepEqual(readFileSync(p.file),after);rollbackRulesStore(p.file,{receiptPath:first.receiptPath});
 const db=new DatabaseSync(p.file);db.exec('CREATE TABLE foreign_data(secret TEXT)');db.close();const unknown=readFileSync(p.file);assert.throws(()=>previewRulesStoreAdoption(p.file),/UNRECOGNIZED/);assert.deepEqual(readFileSync(p.file),unknown);
});

test('native post-write revocation rolls back DDL and preserves a verifiable precommit recovery receipt',async t=>{
 const f=await nativeCostFixture(t),p=paths(f);f.root.close();const before=readFileSync(p.file),state=inspectRulesStore(p.file);let checks=0;
 assert.throws(()=>adoptRulesStore(p.file,{...options(p),check(){if(++checks===4)throw new Error('Revoked before commit');}}),/Revoked/);
 assert.equal(checks,4);assert.deepEqual(readFileSync(p.file),before);assert.equal(inspectRulesStore(p.file).fingerprint,state.fingerprint);assert.equal(existsSync(p.receiptPath),true);assert.equal(rollbackRulesStore(p.file,{receiptPath:p.receiptPath}).status,'already_rolled_back');
});

test('rollback refuses native gameplay changes and altered backup artifacts',async t=>{
 const f=await nativeCostFixture(t),p=paths(f);f.root.close();adoptRulesStore(p.file,options(p));f.rootOptions.nativeRulesStoreEnabled=true;f.restart();
 const registry=openSourceRegistry(join(f.directory,'sources.sqlite'));try{const canonical=createCanonicalActorReaders({sceneStore:f.root.sceneStore,actionStore:f.root.actionStore,characterRepository:f.repository}),authority=createSourceAuthority({...canonical.readers,sourceRegistry:registry});
 f.root.actionStore.create({id:'new-pending',campaignId:'c',actorId:'pc',ownerUserId:'u',sceneId:'s',sourceRef:f.source.id,sourceRevision:f.source.revision,kind:'hope_cost'},{check(){if(!authority.revalidate(f.source))throw new Error('Stale owner');}});}finally{registry.close();}f.root.close();
 const changed=readFileSync(p.file);assert.throws(()=>rollbackRulesStore(p.file,{receiptPath:p.receiptPath}),/CHANGED_AFTER_ADOPTION/);assert.deepEqual(readFileSync(p.file),changed);
 appendFileSync(p.backupPath,'changed');assert.throws(()=>rollbackRulesStore(p.file,{receiptPath:p.receiptPath}),/BACKUP_CHANGED/);assert.deepEqual(readFileSync(p.file),changed);
});

test('concurrent offline attempts admit one schema adoption and preserve one native state',async t=>{
 const f=await nativeCostFixture(t),p=paths(f);f.root.close();const expected=inspectRulesStore(p.file).fingerprint,cli=fileURLToPath(new URL('../../tooling/veilkeeper2/adopt-rules-store.mjs',import.meta.url));
 const run=n=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,[cli,'--db',p.file,'--apply','--offline','--backup',join(f.directory,'backup-'+n+'.sqlite'),'--receipt',join(f.directory,'receipt-'+n+'.json'),'--expected',expected],{windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);child.on('error',reject);child.on('exit',code=>resolve({code,output}));});
 const results=await Promise.all([run(1),run(2)]);assert.equal(results.filter(r=>r.code===0).length,1,JSON.stringify(results));assert.equal(inspectRulesStore(p.file).version,'native12');
 const winner=results.findIndex(r=>r.code===0)+1;assert.equal(rollbackRulesStore(p.file,{receiptPath:join(f.directory,'receipt-'+winner+'.json')}).status,'rolled_back');assert.equal(inspectRulesStore(p.file).fingerprint,expected);
});
