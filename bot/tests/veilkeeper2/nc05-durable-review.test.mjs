import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeFeatureUseFixture} from './helpers/nc05-pending-review-feature-fixture.mjs';
import {deliveredReactionConditionFixture} from './helpers/delivered-reaction-condition-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

for(const mode of ['stable','warm-drift','cold-drift','after-send','repair','condition-drift'].filter(v=>!process.env.VK2_NC4_DURABLE_CASE||v===process.env.VK2_NC4_DURABLE_CASE))test('NC4 durable review '+mode,async t=>{
 const f=mode==='condition-drift'?(await deliveredReactionConditionFixture(t)).f:await nativeFeatureUseFixture(t),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc','I try to cross the narrow slippery beam.'),event=f.options.sourceAuthority.eventForReference(source.id);
 const stakes='Success reaches the far ledge; failure risks a fall into the canal.',text='Warden watches the beam. Water hisses below.',hidden='PRIVATE_ROSTER_CANARY';
 let draws=0,intents=0,narrations=0,reviews=0,repairs=0;
 root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'nc4-private-roster',records:[{kind:'actor',expectedRevision:null,data:{id:'hidden-npc',name:hidden,campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}]},{check(){}});
 const drift=()=>{const store=root.root.sceneStore,old=store.history('c','actor','hidden-npc').at(-1).record,{revision,controlRevision,...data}=old;delete data.conversationRevision;store.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'nc4-drift',records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,name:'PRIVATE_CHANGED_CANARY'}}]},{check(){}});};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{draws++;throw Error('Unexpected dice')};
 root.rootOptions.provider={async generate(p){
  assert.doesNotMatch(JSON.stringify(p.context),/PRIVATE_ROSTER_CANARY|PRIVATE_CHANGED_CANARY|hidden-npc|pendingReviewDependency|rosterHash|conditionHash/);
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='native_intent_adjudication'){intents++;if(mode==='condition-drift')return {text:JSON.stringify({decision:'unresolved',option:null,declaration:source.text,distance:null,bands:[]})};const selected=p.context.options.find(v=>v.kind==='movement.resolve_no_roll');return {text:JSON.stringify({decision:'roll',option:selected.index,declaration:source.text,distance:'Very Close',bands:['Far'],trait:'Instinct',difficulty:14,stakes})};}
  if(p.context.purpose==='native_pending_action_review'){reviews++;return {text:'{"material_claims":[]}'};}
  if(p.context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(p.context.repair){repairs++;return {text,materialClaims:[]};}
  narrations++;return {text:mode==='repair'?'If the beam snaps, you fall into the canal.':text,materialClaims:[]};
 }};
 f.restart();
 const before=f.rules.readPcLife('c','pc'),req={guildId:'c',channelId:'private',sceneId:'s',messageId:event.messageId,userId:'u',actorId:'pc',mode:'private',ownerUserId:'u',gmRoleId:'gm'};
 const turn=await root.root.turns.respond(req),id=turn.publication.id;
 const row=()=>f.turns.inspectNative('c',source.id),manifest=row().data.draft.pendingReviewDependency;
 assert.equal(manifest.kind,'pending_action_review_v1');assert.equal(manifest.sourceRef,source.id);assert.equal(manifest.sourceRevision,source.revision);assert.equal(manifest.intent,mode==='condition-drift'?'unresolved':'awaiting_roll');assert.match(manifest.rosterHash,/^[a-f0-9]{64}$/);if(mode==='condition-drift')assert.notEqual(manifest.conditionHash,hash(null));else assert.equal(manifest.conditionHash,hash(null));assert.doesNotMatch(JSON.stringify(manifest),/hidden-npc|CANARY/);
 assert.equal(root.sent.some(m=>m.content===text),false);
 if(mode==='condition-drift'){const {createNativeNoRollAuthority}=await import('../../src/v2/native-no-roll-authority.js'),a=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});const before=a.conditionState(source);assert.equal(before.conditions[0].status,'active');assert.equal(manifest.conditionHash,hash(before));const clearSource=await f.authoredSource('pc','I recover my bearings in safety.'),option=a.context(clearSource).operations.find(v=>v.action.kind==='condition.clear_no_roll');assert.ok(option);const clear=a.propose(clearSource,option);assert.equal(clear.effects_committed,true);const after=a.conditionState(source);assert.equal(after.conditions[0].status,'cleared');assert.notEqual(hash(after),manifest.conditionHash);await assert.rejects(root.root.publisher.publish(id),/pending review dependency changed|receipt dependency changed/i);assert.equal(row().status,'draft_saved');f.restart();await assert.rejects(root.root.turns.resumePublication('c',source.id),/pending review dependency changed|receipt dependency changed/i);assert.equal(root.sent.some(m=>m.content===text),false);assert.equal(draws,0);assert.equal(intents,1);assert.equal(narrations,1);assert.equal(reviews,1);console.log('NC4_DURABLE condition-drift confirmed actual condition clearance');return;}
 else if(mode==='warm-drift'){drift();await assert.rejects(root.root.publisher.publish(id),/pending review dependency changed/);assert.equal(row().status,'draft_saved');}
 else if(mode==='cold-drift'){drift();f.restart();await assert.rejects(root.root.turns.resumePublication('c',source.id),/pending review dependency changed/);assert.equal(row().status,'draft_saved');}
 else if(mode==='after-send'){const send=root.channel.send;root.channel.send=async body=>{const m=await send(body);drift();return m;};const result=await root.root.publisher.publish(id);assert.equal(result.status,'publication_uncertain');assert.equal(row().data.uncertain.observedParts.length,1);f.restart();await assert.rejects(root.root.publisher.reconcile('c',source.id),/pending review dependency changed/);}
 else{if(mode==='stable'){f.restart();const resumed=await root.root.turns.resumePublication('c',source.id);assert.equal(resumed.metrics.modelCalls,0);}const result=await root.root.publisher.publish(id);assert.equal(result.status,'published');assert.equal(row().status,'published');assert.equal(row().data.authorization.parts.join(''),text);if(mode==='repair')assert.equal(repairs,1);}
 assert.equal(draws,0);assert.equal(intents,1);assert.equal(narrations,1);assert.equal(reviews,mode==='repair'?2:1);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);
 console.log('NC4_DURABLE',JSON.stringify({mode,status:row().status,reviews,repairs}));
});
