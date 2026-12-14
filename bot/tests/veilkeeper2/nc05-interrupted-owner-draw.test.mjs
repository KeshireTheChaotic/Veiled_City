import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {openActionStore} from '../../src/v2/rules/action-store.js';

test('process loss at first owner draw leaves a durable claim and forbids retry',t=>{
 const dir=mkdtempSync(join(tmpdir(),'nc05-draw-')),file=join(dir,'actions.sqlite');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const initial=openActionStore(file,{rulesEnabled:true}),q='crossing';
 try{
  const rolls=initial.rolls,auth={check(){}},recipientIds=['u'],channelId='private',messageId='stakes';
  const terms={version:1,actorId:'pc',ownerUserId:'u',controlRevision:'1',modifiers:[]};
  const termHash=createHash('sha256').update(JSON.stringify(terms)).digest('hex');
  const odds={modifier:0,experience:0,advantage:0,disadvantage:0};
  rolls.createRequest({id:q,campaignId:'c',sceneId:'scene',actorId:'pc',ownerUserId:'u',controlRevision:'1',
   sourceRef:'attempt',sourceRevision:'1',noticeRef:'offer',difficulty:10,stakes:'Cross or stay here.',
   ...odds,termProof:{...terms,hash:termHash}},auth);
  const notice=rolls.claimNotice('c',q,{channelId,recipientIds,payloadHash:'b'.repeat(64),audienceFingerprint:'c'.repeat(64)},auth);
  rolls.recordNoticeResponse('c',q,notice.id,{attemptId:notice.id,campaignId:'c',requestRef:q,channelId,messageId},auth);
  rolls.acknowledgeDelivery('c',q,{messageId,recipientIds,publicationRef:notice.id,termHash,odds},auth);
 }finally{initial.close();}
 const binding={interactionId:'interrupted-owner',ownerUserId:'u',bindingHash:'a'.repeat(64)};
 const child=spawnSync(process.execPath,['--input-type=module','-e',`
  import {openActionStore} from './src/v2/rules/action-store.js';
  const store=openActionStore(process.argv[1],{rulesEnabled:true});
  store.rolls.generateOwnerRoll('c',process.argv[2],JSON.parse(process.argv[3]),{
   check(){},rng(){process.exit(73);}
  });
 `,file,q,JSON.stringify(binding)],{cwd:new URL('../../',import.meta.url),encoding:'utf8',timeout:30000,windowsHide:true});
 assert.ifError(child.error);
 assert.equal(child.status,73,child.stderr);
 const reopened=openActionStore(file,{rulesEnabled:true});
 try{
  const rolls=reopened.rolls,claim=rolls.readDiceAttempt('c',q);
  assert.equal(claim.status,'claimed');
  assert.equal(claim.interactionId,binding.interactionId);
  assert.deepEqual(claim.faces,[]);
  let draws=0;
  for(const interactionId of [binding.interactionId,'another-click']){
   assert.throws(()=>rolls.generateOwnerRoll('c',q,{...binding,interactionId},{check(){},rng(){draws++;return 1;}}),/requires reconciliation; no reroll/);
  }
  assert.equal(draws,0);
  assert.equal(rolls.readResultForRequest('c',q),null);
  assert.deepEqual(rolls.readDiceAttempt('c',q),claim);
 }finally{reopened.close();}
});
