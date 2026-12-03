import test from 'node:test';
import assert from 'node:assert/strict';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {createComponentChoiceSources} from '../../src/v2/component-choice-sources.js';
import {restChoiceText} from '../../src/v2/rules/party-rest.js';
function fixture(t){const store=openSceneStore();t.after(()=>store.close());const channel={id:'ch',campaignId:'c',sceneId:'s',kind:'private',ownerUserId:'u',permissionsVerified:true,recipientIds:['u'],writerIds:['u']};store.commitSnapshot({campaignId:'c',principal:'admin',sourceRef:'setup',records:[{kind:'channel',data:channel},{kind:'session',data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',data:{id:'s',campaignId:'c',sessionId:'session',status:'active',participants:[{actorId:'pc',userId:'u',presence:'present'}]}},{kind:'actor',data:{id:'pc',campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:'u',controllerUserId:'u',controlRole:'owner'}}].map(r=>({...r,expectedRevision:null}))},{check:()=>{}});
  const decision={interactionId:'i',principal:'u',campaignId:'c',sceneId:'s',channelId:'ch',actorId:'pc',actionRef:'a',termsRevision:'1',amount:2,costSlot:'base',decision:'accept'},authority=createSourceAuthority(store.readers),bridge=createComponentChoiceSources({decisionReader:{readNative:()=>decision},sceneStore:store,sourceAuthority:authority,audienceReader:{read:async()=>({channelRecord:channel,fingerprint:'fixture-audience'})}});return {store,channel,decision,bridge};}
test('verified component becomes labelled native source and maps to exact consent fields',async t=>{const f=fixture(t),source=await f.bridge.ingest('i');assert.equal(f.store.readers.readMessage('c','i').origin,'discord_component');const d=f.bridge.readDecision(source.id);assert.equal(d.sourceRef,source.id);assert.equal(d.actionRef,'a');assert.deepEqual(await f.bridge.ingest('i'),source);});
test('wrong owner cannot provision a component source',async t=>{const f=fixture(t);f.decision.principal='other';await assert.rejects(f.bridge.ingest('i'));assert.equal(f.store.readers.readMessage('c','i'),null);});

test('rest component source binds the precise choices, recipient permission and rest kind',async t=>{
 const f=fixture(t),moves=['hp',{kind:'prepare',group:'group'}];
 Object.assign(f.decision,{purpose:'party_rest',decision:'confirm',restRef:'rest',requested:'short',moves,acceptHelp:true});
 await assert.rejects(f.bridge.ingest('i'),/private owner rest component/);
 f.decision.audienceFingerprint='other-audience';
 await assert.rejects(f.bridge.ingest('i'),/audience changed/);
 f.decision.audienceFingerprint='fixture-audience';
 const source=await f.bridge.ingest('i');
 assert.equal(source.text,restChoiceText(f.decision,moves,true));
 assert.deepEqual(source.recipients,['u']);
 assert.deepEqual(await f.bridge.ingest('i'),source);
 f.decision.acceptHelp=false;
 await assert.rejects(f.bridge.ingest('i'),/source identity conflict/);
});
