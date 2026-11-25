import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {createDiscordMessageObserver} from '../../src/v2/discord-message-observer.js';
function fixture(t,{route={campaignId:'c',ownerUserId:'u',actorId:'pc',sceneId:'s',sessionId:'session',gmRoleId:'gm'}}={}){
  const store=openSceneStore(),client=new EventEmitter(),calls=[],errors=[];
  store.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'setup',records:[{kind:'channel',data:{id:'ch',campaignId:'c',sceneId:'s',kind:'party',permissionsVerified:true,recipientIds:['u','v'],writerIds:['u','v']}},{kind:'channel',data:{id:'priv',campaignId:'c',sceneId:'s',kind:'private',permissionsVerified:true,recipientIds:['u'],writerIds:['u'],ownerUserId:'u'}}].map(r=>({...r,expectedRevision:null}))},{check:()=>{}});
  const observer=createDiscordMessageObserver({client,sceneStore:store,intake:{ingest:async(req,{signal})=>{assert.equal(signal.aborted,false);calls.push(req);if(req.messageId==='boom')throw new Error('intake failed');return req;}},readOwnerSession:(c,u)=>u==='u'?route:null,onError:e=>errors.push(e.message)});
  t.after(()=>{observer.close();store.close();});
  const msg=(o={})=>({id:'m1',guildId:'c',channelId:'ch',author:{id:'u',bot:false},webhookId:null,system:false,...o});
  return {client,calls,errors,observer,msg,emit:async m=>{client.emit('messageCreate',m);await observer.drain();}};
}
test('a registered owner message in a registered channel becomes a native intake request',async t=>{
  const f=fixture(t);await f.emit(f.msg());await f.emit(f.msg({id:'m2',channelId:'priv'}));
  assert.deepEqual(f.calls[0],{guildId:'c',channelId:'ch',messageId:'m1',userId:'u',actorId:'pc',sceneId:'s',mode:'party',ownerUserId:null,gmRoleId:'gm',participantIds:['u','v']});
  assert.deepEqual(f.calls[1],{guildId:'c',channelId:'priv',messageId:'m2',userId:'u',actorId:'pc',sceneId:'s',mode:'private',ownerUserId:'u',gmRoleId:'gm',participantIds:[]});
});
test('bots, webhooks, system, unknown channels, non-owners and other scenes are ignored without replies',async t=>{
  const f=fixture(t);for(const m of [f.msg({author:{id:'u',bot:true}}),f.msg({webhookId:'w'}),f.msg({system:true}),f.msg({channelId:'unknown'}),f.msg({author:{id:'stranger',bot:false}}),f.msg({guildId:'other'})])await f.emit(m);
  assert.deepEqual(f.calls,[]);assert.deepEqual(f.errors,[]);
  const g=fixture(t,{route:{campaignId:'c',ownerUserId:'u',actorId:'pc',sceneId:'elsewhere',sessionId:'session',gmRoleId:null}});await g.emit(g.msg());assert.deepEqual(g.calls,[]);
});
test('an allowed-guild list ignores every other guild',async t=>{
  const f=fixture(t);f.observer.close();const g=(()=>{const store=openSceneStore(),client=new EventEmitter(),calls=[];t.after(()=>store.close());store.commitSnapshot({campaignId:'c',principal:'a',sourceRef:'s',records:[{kind:'channel',expectedRevision:null,data:{id:'ch',campaignId:'c',sceneId:'s',kind:'party',permissionsVerified:true,recipientIds:['u'],writerIds:['u']}}]},{check:()=>{}});const o=createDiscordMessageObserver({client,sceneStore:store,allowedGuildIds:new Set(['elsewhere']),intake:{ingest:async r=>calls.push(r)},readOwnerSession:()=>({campaignId:'c',ownerUserId:'u',actorId:'pc',sceneId:'s',sessionId:'x',gmRoleId:null})});t.after(()=>o.close());return {client,calls,o};})();
  g.client.emit('messageCreate',{id:'m',guildId:'c',channelId:'ch',author:{id:'u',bot:false},webhookId:null,system:false});await g.o.drain();assert.deepEqual(g.calls,[]);
});
test('intake failures are reported, not thrown, and close detaches the observer',async t=>{
  const f=fixture(t);await f.emit(f.msg({id:'boom'}));assert.deepEqual(f.errors,['intake failed']);f.observer.close();assert.equal(f.client.listenerCount('messageCreate'),0);await f.emit(f.msg({id:'late'}));assert.equal(f.calls.length,1);
});
test('with a turn runner the observer produces a withheld draft through it and reports failures',async t=>{
  const store=openSceneStore(),client=new EventEmitter(),drafts=[],errors=[];t.after(()=>store.close());
  store.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'setup',records:[{kind:'channel',expectedRevision:null,data:{id:'ch',campaignId:'c',sceneId:'s',kind:'party',permissionsVerified:true,recipientIds:['u'],writerIds:['u']}}]},{check:()=>{}});
  const observer=createDiscordMessageObserver({client,sceneStore:store,intake:{ingest:async()=>assert.fail('intake alone must not run')},turns:{respond:async(req,{signal})=>{assert.equal(signal.aborted,false);if(req.messageId==='boom')throw new Error('provider budget exhausted');return {publication:{id:`draft-${req.messageId}`}};}},onDraft:(result,req)=>drafts.push([result.publication.id,req.actorId]),readOwnerSession:()=>({campaignId:'c',ownerUserId:'u',actorId:'pc',sceneId:'s',sessionId:'session',gmRoleId:null}),onError:e=>errors.push(e.message)});t.after(()=>observer.close());
  for(const id of ['m1','boom']){client.emit('messageCreate',{id,guildId:'c',channelId:'ch',author:{id:'u',bot:false},webhookId:null,system:false});await observer.drain();}
  assert.deepEqual(drafts,[['draft-m1','pc']]);assert.deepEqual(errors,['provider budget exhausted']);
});

test('same-scene public/private requests wait for publication, unrelated scenes remain independent, and failures release the queue',async t=>{
  const client=new EventEmitter(),events=[],errors=[];
  const channels={party:{id:'party',sceneId:'s',kind:'party',recipientIds:['u','v']},priv:{id:'priv',sceneId:'s',kind:'private',ownerUserId:'v'},other:{id:'other',sceneId:'elsewhere',kind:'party',recipientIds:['w']}};
  const routes={u:{actorId:'pc',sceneId:'s',ownerUserId:'u'},v:{actorId:'pc2',sceneId:'s',ownerUserId:'v'},w:{actorId:'pc3',sceneId:'elsewhere',ownerUserId:'w'}};
  let release,publicationStarted;const hold=new Promise(resolve=>release=resolve),started=new Promise(resolve=>publicationStarted=resolve);
  const observer=createDiscordMessageObserver({client,sceneStore:{readers:{readChannel:(_,id)=>channels[id]}},readOwnerSession:(_,user)=>routes[user],
    intake:{ingest:async()=>assert.fail('turn runner owns intake')},
    turns:{respond:async req=>{events.push('respond:'+req.messageId);if(req.messageId==='bad')throw new Error('failed turn');return req;}},
    onDraft:async (_,req)=>{events.push('publish:'+req.messageId);if(req.messageId==='first'){publicationStarted();await hold;}events.push('done:'+req.messageId);},onError:e=>errors.push(e.message)});
  t.after(()=>{release();observer.close();});
  const emit=(id,channelId,user)=>client.emit('messageCreate',{id,guildId:'c',channelId,author:{id:user,bot:false}});
  emit('first','party','u');await started;
  emit('bad','priv','v');emit('next','party','u');emit('independent','other','w');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(events,['respond:first','publish:first','respond:independent','publish:independent','done:independent']);
  release();await observer.drain();
  assert.deepEqual(events,['respond:first','publish:first','respond:independent','publish:independent','done:independent','done:first','respond:bad','respond:next','publish:next','done:next']);
  assert.deepEqual(errors,['failed turn']);
});

test('queued turns recheck the original scope without reassigning the player',async t=>{
  const client=new EventEmitter(),calls=[],errors=[];
  let route={sceneId:'s',actorId:'pc',ownerUserId:'u'},release,start;
  const hold=new Promise(resolve=>release=resolve),started=new Promise(resolve=>start=resolve);
  const observer=createDiscordMessageObserver({client,sceneStore:{readers:{readChannel:()=>({sceneId:'s',kind:'party',recipientIds:['u']})}},readOwnerSession:()=>route,
    intake:{ingest:async req=>{calls.push(req.actorId);if(req.messageId==='first'){start();await hold;}}},onError:e=>errors.push(e.message)});
  t.after(()=>{release();observer.close();});
  const emit=id=>client.emit('messageCreate',{id,guildId:'c',channelId:'ch',author:{id:'u',bot:false}});
  emit('first');await started;emit('queued');route={...route,actorId:'replacement'};release();await observer.drain();
  assert.deepEqual(calls,['pc']);assert.deepEqual(errors,['Queued message scope changed']);
});
