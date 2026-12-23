// Stopping, crashing and restarting the current native runtime. Backups: nc05-fresh-native-runtime.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync,mkdirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fixture,joinGame,openHopeExpense,campaign} from './helpers/native-startup-fixture.mjs';
const quiet={VK2_DIRECTOR:'0'};
const hope=f=>f.app.root.actionStore.readHope(campaign,f.repository.listCampaignPartyCharacters(campaign)[0].id).hope;

test('a normal restart keeps a paid Hope cost and never charges it again',async t=>{
 const f=fixture(t),app=await f.start(quiet),actor=await joinGame(f),before=hope(f);
 const first=openHopeExpense(f,actor),receipt=first.commit();first.close();assert.equal(hope(f),before-1);
 const life=app.root.actionStore.readPcLife(campaign,actor.id);await f.close();
 assert.equal((await f.start(quiet)).runId,app.runId);
 assert.deepEqual(f.app.root.sceneStore.readers.readActor(campaign,actor.id),actor);assert.deepEqual(f.app.root.actionStore.readPcLife(campaign,actor.id),life);
 const again=openHopeExpense(f,actor);try{assert.deepEqual(again.commit(),receipt);}finally{again.close();}
 assert.equal(hope(f),before-1);
});

test('killing the bot right after a Hope cost loses nothing and frees the game folder',async t=>{
 const f=fixture(t),app=await f.start(quiet),actor=await joinGame(f),before=hope(f);await f.close();
 const helper=new URL('./helpers/native-startup-fixture.mjs',import.meta.url).href;
 const script=`import {openFixture,openHopeExpense,campaign} from ${JSON.stringify(helper)};const f=openFixture(${JSON.stringify(f.base)});await f.start(${JSON.stringify(quiet)});
  const receipt=openHopeExpense(f,f.app.root.sceneStore.readers.readActor(campaign,${JSON.stringify(actor.id)})).commit();
  f.app.root.actionStore.create({id:'unfinished',campaignId:campaign,sceneId:${JSON.stringify(actor.sceneId)},actorId:${JSON.stringify(actor.id)},ownerUserId:${JSON.stringify(actor.ownerUserId)},sourceRef:'saved-source',sourceRevision:'1',kind:'hope_cost'},{check(){}});
  process.stdout.write(JSON.stringify(receipt)+'\\n');process.stdin.resume();`;
 const child=spawn(process.execPath,['--input-type=module','-e',script],{stdio:['pipe','pipe','pipe'],windowsHide:true}),exited=once(child,'exit');let out='',problem='';
 t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});
 child.stderr.on('data',c=>{problem+=c;});
 await Promise.race([exited,new Promise(done=>child.stdout.on('data',c=>{out+=c;if(out.includes('\n'))done();}))]);
 assert.ok(out.includes('\n'),'the child bot stopped early: '+problem);
 await assert.rejects(f.start(quiet),/locked/);
 child.kill('SIGKILL');await exited;
 assert.equal((await f.start(quiet)).runId,app.runId);assert.equal(hope(f),before-1);
 assert.equal(f.app.root.actionStore.read(campaign,'unfinished').status,'pending');
 const again=openHopeExpense(f,actor);try{assert.deepEqual(again.commit(),JSON.parse(out));}finally{again.close();}
 assert.equal(hope(f),before-1);
});

test('a first start that fails to reach ChatGPT can simply be started again',async t=>{
 const f=fixture(t),working=f.options.createProvider;f.options.createProvider=async()=>{throw Error('provider unavailable');};
 await assert.rejects(f.start(quiet),/provider unavailable/);assert.equal(f.clientCount,0);
 f.options.createProvider=working;await f.start(quiet);assert.equal(f.logins,1);assert.ok(await joinGame(f));
});

test('a restart refuses a game folder that is incomplete, unknown or from another version',async t=>{
 const f=fixture(t);await f.start(quiet);await f.close();
 const held=async expected=>{await assert.rejects(f.start(quiet),expected);assert.equal(f.clientCount,1);};
 const actions=join(f.directory,'actions.sqlite'),aside=join(f.base,'actions.sqlite');renameSync(actions,aside);
 await held(/store identity\/schema changed/);assert.equal(existsSync(actions),false);renameSync(aside,actions);
 const stray=join(f.directory,'unmapped.sqlite');writeFileSync(stray,'unmapped');await held(/requires review/);rmSync(stray);
 const manifest=new DatabaseSync(join(f.directory,'runtime.sqlite')),saved=manifest.prepare("SELECT data FROM vk2_runtime_manifest WHERE id='runtime'").get().data;
 const write=data=>manifest.prepare("UPDATE vk2_runtime_manifest SET data=? WHERE id='runtime'").run(data);
 write(JSON.stringify({...JSON.parse(saved),format:'unsupported-future-version'}));await held(/version mismatch/);write(saved);manifest.close();
 await f.start(quiet);assert.equal(f.clientCount,2);
});

test('a folder with game files but no record of its run is never treated as a new game',async t=>{
 const f=fixture(t);mkdirSync(f.directory);writeFileSync(join(f.directory,'scenes.sqlite'),'unmarked');
 await assert.rejects(f.start(),/new or empty directory/);await assert.rejects(f.start({VK2_RESUME:'1'}),/manifest is missing/);
 assert.equal(f.clientCount,0);assert.equal(existsSync(join(f.directory,'runtime.sqlite')),false);
});

test('turning inference, rules and imports off and on again keeps the same game',async t=>{
 const f=fixture(t),app=await f.start(quiet),actor=await joinGame(f),before=hope(f);await f.close();
 await f.start({...quiet,VK2_INFERENCE:'0',VK2_PRIVATE_IMPORTS:'0',VK2_RULES:'0'});assert.equal(f.app.root.turns,null);assert.equal(f.app.root.rolls,null);assert.equal(f.app.root.privateHookStore,null);assert.equal(hope(f),before);await f.close();
 await f.start(quiet);assert.equal(f.app.runId,app.runId);assert.ok(f.app.root.turns&&f.app.root.rolls&&f.app.root.privateHookStore);assert.deepEqual(f.app.root.sceneStore.readers.readActor(campaign,actor.id),actor);
});

test('private imports cannot be switched on for a game that was started without them',async t=>{
 const f=fixture(t);await f.start({...quiet,VK2_PRIVATE_IMPORTS:'0'});await f.close();
 await assert.rejects(f.start(quiet),/lacks its required private import store/);assert.equal(f.logins,1);assert.equal(existsSync(join(f.directory,'private-hooks.sqlite')),false);
});
