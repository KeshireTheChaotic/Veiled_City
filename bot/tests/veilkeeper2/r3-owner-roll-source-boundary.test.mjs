import test from 'node:test';
import assert from 'node:assert/strict';
import {createOwnerRollEvidence} from '../../src/v2/rules/owner-roll-evidence.js';
function fixture(){
 const source={id:'attempt',revision:'source-v1',campaign:'c',scene:'scene',principal:'owner',actors:['pc'],recipients:['owner']};
 const request={id:'request',sourceRef:'attempt',sourceRevision:'source-v1',campaignId:'c',sceneId:'scene',status:'awaiting_player_roll',actorId:'pc',ownerUserId:'owner',controlRevision:'control-v1',noticeRef:'notice',difficulty:15,stakes:'Failure alerts the watch.',modifier:0,experience:0,advantage:0,disadvantage:0};
 const actor={id:'pc',kind:'pc',campaignId:'c',sceneId:'scene',ownerUserId:'owner',controllerUserId:'owner',controlRole:'owner',status:'active',controlRevision:'control-v1'};
 const delivery={id:'notice',status:'delivered',requestRef:'request',difficulty:15,stakes:request.stakes,recipientIds:['owner'],sequence:10};
 const roll={id:'roll',campaignId:'c',sceneId:'scene',requestRef:'request',actorId:'pc',ownerUserId:'owner',authenticated:true,origin:'owner_roll',sequence:11,hope:8,fear:7};
 let valid=true;const reader=createOwnerRollEvidence({sourceAuthority:{revalidate:()=>valid},readRequest:()=>request,readRoll:()=>roll,readDelivery:()=>delivery,readActor:()=>actor});
 return {source,request,actor,delivery,roll,read:()=>reader.inspect(source,{requestRef:'request',rollRef:'roll'}),revoke:()=>{valid=false;}};
}
test('ordinary owner evidence cannot be rebound to another utterance or source revision',()=>{for(const change of [f=>f.source.id='later-message',f=>f.source.revision='source-v2',f=>delete f.request.sourceRef,f=>delete f.request.sourceRevision]){const f=fixture();change(f);assert.throws(f.read,/source|request/i);}});
test('notice identity, exact recipients and strict event order bind the original request',()=>{for(const change of [f=>f.delivery.id='sibling-notice',f=>f.delivery.recipientIds.push('unentitled'),f=>f.delivery.recipientIds.push('owner'),f=>f.delivery.sequence=0,f=>f.roll.sequence=f.delivery.sequence]){const f=fixture();change(f);assert.throws(f.read,/stakes|dice|notice/i);}});
test('valid original request remains a read-only result; revocation preserves historical faces',()=>{const f=fixture(),r=f.read();assert.equal(r.total,15);assert.equal(r.success,true);assert.equal(r.effectsCommitted,false);f.revoke();assert.throws(f.read,/source/);assert.equal(f.roll.hope,8);assert.equal(f.roll.fear,7);});
