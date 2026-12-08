import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const check=()=>{};
const binding=(id,campaignId='synthetic')=>({id,campaignId,actorId:'human-gm:gm',channelId:'private',commandHash:'a'.repeat(64),kind:'discord_command',principal:'gm',requestRef:'gm-hook-import',sceneId:'scene'});
const receipt={id:'receipt:synthetic',hash:hash('receipt')};
const params=b=>({campaignId:b.campaignId,principal:b.principal,sourceRef:'discord-gm:'+hash([b.campaignId,b.id]),requestRef:b.requestRef,receiptId:receipt.id,actorId:b.actorId,receiptHash:receipt.hash});
const register=(store,b)=>{store.claim(b,{check});store.acknowledge(b.id,'deferred',{check});store.complete(b.id,receipt,{check});};
const index='vk3_native_interaction_receipt_lookup';
const query="SELECT id,data FROM vk3_native_interactions WHERE json_extract(data,'$.receipt.id')=? LIMIT 2";
test('fresh native receipt index preserves exact source verification and globally duplicate refusal',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nc5-receipt-index-')),file=join(dir,'receipts.sqlite');let store,db;
 try{
  store=openInteractionReceipts(file);db=new DatabaseSync(file);
  const ix=db.prepare('PRAGMA index_list(vk3_native_interactions)').all().find(v=>v.name===index);
  assert.ok(ix);assert.equal(ix.unique,0);assert.equal(ix.partial,0);
  assert.match(db.prepare('EXPLAIN QUERY PLAN '+query).all(receipt.id).map(v=>v.detail).join(' '),new RegExp('SEARCH.*'+index));
  const b=binding('one'),good=params(b);store.claim(b,{check});assert.equal(store.verifyPrivateExportSource(good),false);
  store.acknowledge(b.id,'deferred',{check});assert.equal(store.verifyPrivateExportSource(good),false);
  let checks=0;assert.throws(()=>store.complete(b.id,receipt,{check:()=>{if(++checks===2)throw Error('revoked');}}),/revoked/);
  assert.equal(store.read(b.id).processing,'pending');assert.equal(store.verifyPrivateExportSource(good),false);
  store.complete(b.id,receipt,{check});assert.equal(store.verifyPrivateExportSource(good),true);
  for(const key of ['campaignId','principal','sourceRef','requestRef','receiptId','actorId','receiptHash'])assert.equal(store.verifyPrivateExportSource({...good,[key]:'wrong'}),false,key);
  store.claimReply(b.id,{check});store.finishReply(b.id,'uncertain',{check});assert.equal(store.verifyPrivateExportSource(good),true);
  for(const dupe of [binding('same'),binding('other','other-campaign')]){
   register(store,dupe);assert.equal(store.verifyPrivateExportSource(good),false);assert.equal(store.verifyPrivateExportSource(params(dupe)),false);
   db.prepare('DELETE FROM vk3_native_interactions WHERE id=?').run(dupe.id);assert.equal(store.verifyPrivateExportSource(good),true);
  }
  assert.throws(()=>db.prepare('INSERT INTO vk3_native_interactions VALUES(?,?)').run('bad','{'),/malformed JSON/i);
  store.close();store=openInteractionReceipts(file);assert.equal(store.verifyPrivateExportSource(good),true);
  assert.equal(store.read(b.id).reply,'uncertain');assert.equal(store.claim(b,{check}).created,false);
 }finally{store?.close();db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('malformed existing native journal fails index opening without silent skipping or repair',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nc5-receipt-corruption-')),file=join(dir,'receipts.sqlite');let db,store;
 try{
  store=openInteractionReceipts(file);store.close();store=null;db=new DatabaseSync(file);
  db.exec('DROP INDEX '+index);db.prepare('INSERT INTO vk3_native_interactions VALUES(?,?)').run('bad','{');
  assert.throws(()=>openInteractionReceipts(file),/malformed JSON/i);
  assert.equal(db.prepare('SELECT data FROM vk3_native_interactions WHERE id=?').get('bad').data,'{');
  assert.equal(db.prepare('PRAGMA index_list(vk3_native_interactions)').all().some(v=>v.name===index),false);
 }finally{store?.close();db?.close();rmSync(dir,{recursive:true,force:true});}
});
