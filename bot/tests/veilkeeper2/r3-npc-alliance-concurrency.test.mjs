import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';
test('independent native GM connections commit one alliance revision without losing the winning receipt',async t=>{
 const directory=mkdtempSync(join(tmpdir(),'vk2-alliance-race-')),scenes=openSceneStore(join(directory,'scenes.sqlite')),registry=openSourceRegistry(join(directory,'sources.sqlite')),store=openActionStore(join(directory,'rules.sqlite'),{rulesEnabled:true});
 t.after(()=>{store.close();registry.close();scenes.close();assert.ok(resolve(directory).startsWith(resolve(tmpdir())+sep));rmSync(directory,{recursive:true,force:true});});
 const actorIds=['a','b'];scenes.commitSnapshot({campaignId:'c',principal:'setup',sourceRef:'setup',records:[{kind:'session',data:{id:'ss',campaignId:'c',status:'active'}},{kind:'scene',data:{id:'s',campaignId:'c',sessionId:'ss',status:'active',participants:[]}},...actorIds.map(id=>({kind:'actor',data:{id,campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}))].map(r=>({...r,expectedRevision:null}))},{check(){}});
 const profiles=fileURLToPath(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url)),catalog=createAdversaryCatalog(profiles),authority=createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),source=authority.authenticate(authority.issueFrame({campaignId:'c',sceneId:'s',actorIds})),profile=catalog.findAdversary('adversary:pale-court-thrall'),options={...scenes.readers,sourceAuthority:authority,catalog,check(){}};
 store.initializeEncounter({campaignId:'c',id:'enc',sceneId:'s',sourceRef:source.id,sourceRevision:source.revision,npcs:actorIds.map(actorId=>({actorId,profileRef:profile.profileRef,profileHash:profile.sourceHash})),ranges:[]},options);
 const input={campaignId:'c',sceneId:'s',sourceRef:source.id,sourceRevision:source.revision,firstActorId:'a',secondActorId:'b',allied:true,expectedRevision:0},root=new URL('../../src/v2/',import.meta.url).href;
 const code=`const {parentPort,workerData:d}=require('node:worker_threads');const {join}=require('node:path');Promise.all(['scene-store.js','source-registry.js','gm-source-authority.js','rules/action-store.js','rules/adversary-catalog.js'].map(f=>import(d.root+f))).then(([ss,sr,gm,as,ac])=>{const scenes=ss.openSceneStore(join(d.directory,'scenes.sqlite')),registry=sr.openSourceRegistry(join(d.directory,'sources.sqlite')),store=as.openActionStore(join(d.directory,'rules.sqlite'),{rulesEnabled:true}),authority=gm.createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),options={...scenes.readers,sourceAuthority:authority,catalog:ac.createAdversaryCatalog(d.profiles),check(){}};parentPort.postMessage({ready:true});parentPort.once('message',()=>{let result;try{result={receipt:store.recordNpcAlliance(d.input,options)};}catch(e){result={error:e.message};}finally{store.close();registry.close();scenes.close();}parentPort.postMessage(result);});}).catch(e=>{throw e;});`;
 const workers=[0,1].map(n=>new Worker(code,{eval:true,workerData:{directory,root,profiles,input:{...input,id:'race-'+n}}}));
 try{await Promise.all(workers.map(w=>new Promise((resolve,reject)=>{w.once('error',reject);w.once('message',r=>r.ready?resolve():reject(new Error('Worker readiness')));})));const done=workers.map(w=>new Promise((resolve,reject)=>{w.once('error',reject);w.once('message',resolve);}));workers.forEach(w=>w.postMessage('commit'));const results=await Promise.all(done);assert.equal(results.filter(r=>r.receipt).length,1);assert.equal(results.filter(r=>/alliance revision/.test(r.error)).length,1);const receipt=results.find(r=>r.receipt).receipt,current=store.inspectNpcAlliance('c','s','a','b',options);assert.equal(current.revision,1);assert.equal(current.receiptRef,receipt.id);assert.equal(current.allied,true);}finally{await Promise.all(workers.map(w=>w.terminate()));}
});
