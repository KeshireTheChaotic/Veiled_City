import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createComponentChoiceSources} from '../../src/v2/component-choice-sources.js';
import {createDiscordAudienceReader} from '../../src/v2/discord-audience-reader.js';

test('native gold transfer settles two exact private owners atomically and cannot spend either acceptance twice',async t=>{
 const second={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Ivo',
  data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc:second}),root=f.f;
 const getCharacter=root.repository.getCharacter;
 const before={handfuls:9,bags:0,chests:0};
 root.repository.getCharacter=id=>{
  const character=getCharacter(id);
  return character?{...character,data:{...character.data,resources:{...character.data.resources,gold:before}}}:character;
 };
 const input={campaignId:'c',sceneId:'s',fromActorId:'pc',toActorId:'pc2',handfuls:2};
 const records=new Map(),proofs=new Map();
 const o=()=>({...f.options,readCharacter:root.repository.getCharacter,readGoldTransferChoice:id=>{
  const proof=proofs.get(id),record=records.get(id);
  return record&&{decision:record.decision,sourceRef:proof.id,sourceRevision:proof.revision,termsHash:record.termsHash};
 }});
 const gold=actor=>f.options.readActorSnapshot('c',actor).data.resources.gold;
 const decisionSources=createComponentChoiceSources({sceneStore:root.root.sceneStore,sourceAuthority:f.options.sourceAuthority,
  audienceReader:createDiscordAudienceReader({client:root.client}),decisionReader:{readNative:id=>records.get(id)}});
 async function accept(id,actorId,principal,channelId,termsHash){
  records.set(id,{campaignId:'c',sceneId:'s',actorId,principal,channelId,termsHash,purpose:'gold_transfer',decision:'accept',audienceGmRoleId:'gm'});
  proofs.set(id,await decisionSources.ingest(id));
 }
 const {termsHash}=f.rules.previewGoldTransfer(input,o());
 const choices={fromInteractionId:'pay-gold',toInteractionId:'receive-gold'};
 await accept(choices.fromInteractionId,'pc','u','private',termsHash);
 assert.throws(()=>f.rules.commitGoldTransfer(input,choices,o()),/accepted gold transfer/);
 assert.deepEqual(gold('pc'),before);
 await accept(choices.toInteractionId,'pc2','u2','private-pc2',termsHash);
 assert.throws(()=>f.rules.commitGoldTransfer({...input,handfuls:3},choices,o()),/unconsumed gold transfer terms/);
 assert.throws(()=>f.rules.commitGoldTransfer(input,choices,{...o(),check(){
  if(gold('pc2').bags===1)throw Error('Revoked before commit');
 }}),/Revoked before commit/);
 assert.deepEqual(gold('pc'),before);
 assert.deepEqual(gold('pc2'),before);
 const receipt=f.rules.commitGoldTransfer(input,choices,o());
 assert.equal(receipt.effectsCommitted,true);
 assert.deepEqual(gold('pc'),{handfuls:7,bags:0,chests:0});
 assert.deepEqual(gold('pc2'),{handfuls:1,bags:1,chests:0});
 f.restart();
 assert.deepEqual(f.rules.commitGoldTransfer(input,choices,o()),receipt);
 assert.deepEqual(gold('pc'),{handfuls:7,bags:0,chests:0});
 assert.deepEqual(gold('pc2'),{handfuls:1,bags:1,chests:0});
 assert.throws(()=>f.rules.commitGoldTransfer(input,{fromInteractionId:choices.toInteractionId,toInteractionId:choices.fromInteractionId},o()),/private gold transfer acceptance/);
});
