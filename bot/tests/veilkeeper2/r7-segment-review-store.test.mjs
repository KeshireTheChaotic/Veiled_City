import {claim as materialClaim,narrative} from './helpers/mock-semantic-provider.mjs';
import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {openTurnStore} from '../../src/v2/turn-store.js';
import {createProseMaterialReview} from '../../src/v2/prose-material-review.js';
import {createOfflinePublicationQueue} from '../../src/v2/publication-queue.js';
function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'vk2-review-store-')),path=join(directory,'turn.sqlite'),store=openTurnStore(path);
  t.after(()=>{store.close();assert.ok(resolve(directory).startsWith(resolve(tmpdir())+sep));rmSync(directory,{recursive:true,force:true});});
  const audience={campaign:'c',scene:'s',source_ref:'source',revision:'1',recipients:['u']},text='Rain taps the glass.\n\nYou agree to pay.';
  const queue=createOfflinePublicationQueue({gateway:{inspect:()=>({grant:{},text,traceId:'t',materialClaims:[materialClaim('You agree to pay.','pc_agency',1)]})},contextAuthority:{audience:()=>audience,dependencyManifest:()=>({version:1,campaignId:audience.campaign,sceneId:audience.scene,sourceRef:audience.source_ref,sourceRevision:audience.revision,recipientIds:audience.recipients,actorId:null,actorRevision:null,records:[]})}}),id=queue.queue({}).id;
  const claim=store.claim({campaignId:'c',sourceRef:'source',sourceRevision:'1'}),draft={...queue.inspect(id),delivery:{channelId:'ch',mode:'party',messageId:'m'}};
  store.saveDraft(claim,draft,{check:()=>{}});
  return {store,path,claim,queue,id,review:queue.review(id),check:()=>{}};
}
test('restart preserves private review, original raw draft and no publication grant',t=>{
  const f=fixture(t),before=f.store.inspectNative('c','source').data.fingerprint;
  assert.deepEqual(f.store.saveReview(f.claim,f.review,{check:f.check}),{sequence:1,fingerprint:f.store.inspectNative('c','source').data.review.fingerprint,created:true});
  const cold=openTurnStore(f.path);try{
    const row=cold.inspectNative('c','source');assert.equal(row.status,'draft_saved');assert.equal(row.data.fingerprint,before);assert.deepEqual(row.data.review.value,f.review);assert.equal(row.data.review.value.sent,false);assert.equal(row.data.review.value.status,'requires_semantic_review');assert.match(row.data.draft.text,/You agree/);assert.doesNotMatch(row.data.review.value.candidateText,/You agree/);assert.equal(cold.claim({campaignId:'c',sourceRef:'source',sourceRevision:'1'}).status,'awaiting_revalidation');
  }finally{cold.close();}
});
test('identical review replay is idempotent and changed reviews use compare-and-swap with immutable history',t=>{
  const f=fixture(t);f.store.saveReview(f.claim,f.review,{check:f.check});assert.equal(f.store.saveReview(f.claim,f.review,{check:f.check}).created,false);
  const changed=f.queue.repair(f.id,f.review.segments[1].id,narrative('The clerk offers an alternative.')),peer=openTurnStore(f.path);
  try{
    assert.throws(()=>peer.saveReview(f.claim,changed,{check:f.check,repairFrom:f.review,expectedSequence:0}),/sequence conflict/);
    assert.equal(peer.saveReview(f.claim,changed,{check:f.check,repairFrom:f.review,expectedSequence:1}).sequence,2);
    const row=f.store.inspectNative('c','source');assert.equal(row.data.review.value.heldCount,0);assert.deepEqual(row.data.reviewHistory[0].value,f.review);assert.equal(row.data.review.value.sent,false);
  }finally{peer.close();}
});
test('forged dispositions, source substitution and final authorization failure cannot overwrite reviews',t=>{
  const f=fixture(t);
  for(const review of [{...f.review,sent:true},{...f.review,candidateText:'You agree to pay.'},{...f.review,heldCount:0},{...f.review,id:'other'},{...f.review,segments:[]}])assert.throws(()=>f.store.saveReview(f.claim,review,{check:f.check}));
  assert.throws(()=>f.store.saveReview({...f.claim,token:'forged'},f.review,{check:f.check}),/source-bound/);
  let checks=0;assert.throws(()=>f.store.saveReview(f.claim,f.review,{check:()=>{if(++checks===2)throw new Error('source revoked');}}),/source revoked/);assert.equal(f.store.inspectNative('c','source').data.review,undefined);
  f.store.saveReview(f.claim,f.review,{check:f.check});const row=f.store.inspectNative('c','source');
  f.store.beginPublication('c','source',{expectedFingerprint:row.data.fingerprint,authorization:{authority:'native_ai_gm',kind:'system_notice',sourceRef:'source',sourceRevision:'1',traceId:'t',reviewHash:row.data.review.fingerprint,textHash:createHash('sha256').update(JSON.stringify("I couldn't finish that narration. Any confirmed dice or resource results still stand.")).digest('hex'),parts:["I couldn't finish that narration. Any confirmed dice or resource results still stand."]},check:f.check});assert.throws(()=>f.store.saveReview(f.claim,f.review,{check:f.check}),/source-bound/);assert.equal(f.store.inspectNative('c','source').status,'publishing');
});

test('text edits require one held-segment repair with exact ancestry, never an ordinary review update',t=>{
  const f=fixture(t),after=f.queue.repair(f.id,f.review.segments[1].id,narrative('The clerk offers an alternative.'));
  assert.throws(()=>f.store.saveReview(f.claim,after,{check:f.check}),/repair provenance/);assert.equal(f.store.inspectNative('c','source').data.review,undefined);
  const saved=f.store.saveReview(f.claim,after,{check:f.check,repairFrom:f.review}),row=f.store.inspectNative('c','source');assert.equal(saved.sequence,1);assert.deepEqual(row.data.reviewHistory[0].value,f.review);assert.equal(row.data.review.repair.fromSegmentId,f.review.segments[1].id);
  assert.equal(f.store.saveReview(f.claim,after,{check:f.check,repairFrom:f.review}).created,false);assert.equal(f.store.inspectNative('c','source').data.reviewHistory.length,1);
  assert.throws(()=>f.store.saveReview(f.claim,after,{check:f.check,repairFrom:{...f.review,retiredCount:1}}),/replay conflict/);
});

test('a repair cannot silently rewrite an independent sibling even with well-formed segment hashes',t=>{
  const f=fixture(t),draft=f.store.inspectNative('c','source').data.draft,segments=createProseMaterialReview().review('Thunder shakes the glass.\n\nThe clerk offers an alternative.',draft.audience,{materialClaims:[]}),candidate={...f.review,segments,candidateText:segments.map(s=>s.text).join('\n\n'),heldCount:0,retiredCount:1};
  assert.throws(()=>f.store.saveReview(f.claim,candidate,{check:f.check,repairFrom:f.review}),/One withheld local repair/);assert.equal(f.store.inspectNative('c','source').data.review,undefined);
});
