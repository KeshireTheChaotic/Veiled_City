import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeFeatureUseFixture} from './helpers/nc05-pending-review-feature-fixture.mjs';
import {deliveredReactionConditionFixture} from './helpers/delivered-reaction-condition-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

function newTests(){
 for(const mode of ['conditional','hypothetical-speech','unsafe','removed-name','changed-control','ambiguous-control'].filter(v=>!process.env.VK2_NC4_RECONCILE_CASE||v===process.env.VK2_NC4_RECONCILE_CASE)){
 test('NC4 pending context '+mode,async t=>{
  const f=await nativeFeatureUseFixture(t),root=f.f;
  for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
  const source=await f.authoredSource('pc','I try to cross the narrow slippery beam.'),event=f.options.sourceAuthority.eventForReference(source.id);
  const stakes='Success reaches the far ledge; failure risks a fall into the canal.';
  const original=mode==='hypothetical-speech'?'If you ask the Warden for help, he might lower a rope.':mode==='changed-control'?'Warden and Observer watch the beam. If the beam snaps, with nothing to catch you, you fall into the canal.':mode==='ambiguous-control'?'Warden and Courier watch the beam. If the beam snaps, with nothing to catch you, you fall into the canal.':mode==='removed-name'?'Warden watches the beam. If the beam snaps, with nothing to catch you, you fall into the canal.':'If the beam snaps, with nothing to catch you, you fall into the canal.';
  const sibling='Water hisses beneath the beam.';
  const repaired=mode==='hypothetical-speech'?'A request for help might persuade the Warden to lower a rope. The far ledge offers solid ground; a failed crossing risks a fall into the canal.':mode==='removed-name'?'The far ledge offers solid ground; a failed crossing risks a fall into the canal.':'Warden waits beside the beam. The far ledge offers solid ground; a failed crossing risks a fall into the canal.';
  const baseline=process.env.VK2_NC4_CLAIMS_MODE==='baseline';
  let draws=0,intents=0,narrations=0,reviews=0,repairs=0;
  root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{draws++;throw Error('Unexpected dice')};
  root.rootOptions.provider={async generate(p){
   if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
   if(p.context.purpose==='native_intent_adjudication'){
    intents++;const selected=p.context.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(selected);
    return {text:JSON.stringify({decision:'roll',option:selected.index,declaration:source.text,distance:'Very Close',bands:['Far'],trait:'Instinct',difficulty:14,stakes})};
   }
   if(p.context.purpose==='native_pending_action_review'){
    reviews++;assert.equal(p.context.intent,'awaiting_roll');assert.equal(p.context.declaration,source.text);
    const named=p.context.gm_controlled_npcs.some(n=>n.name==='Warden');
    const expected=!baseline&&(reviews===1?['hypothetical-speech','removed-name','changed-control','ambiguous-control'].includes(mode):!['unsafe','removed-name'].includes(mode));
    console.log('NC4_REVIEW',mode,reviews,JSON.stringify({names:p.context.gm_controlled_npcs,expected,fragments:p.context.fragments}));assert.equal(named,expected,'review name projection follows current draft');if(mode==='ambiguous-control'){assert.equal(p.context.gm_controlled_npcs.some(n=>n.actor_ref==='ambiguous-npc'),false);assert.equal(p.context.actor_roster_complete,false);}if(mode==='changed-control'&&reviews===1){assert.ok(p.context.gm_controlled_npcs.some(n=>n.name==='Observer'));const store=root.root.sceneStore,old=store.history('c','actor','observer-npc').at(-1).record;const {revision,controlRevision,...data}=old;delete data.conversationRevision;store.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'nc4-change-control',records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,name:'Renamed observer'}}]},{check(){}});}assert.doesNotMatch(JSON.stringify(p.context),/PRIVATE_NPC_CANARY|PRIVATE_PROXY_CANARY|hidden-npc|hidden-proxy/);
    return {text:'{"material_claims":[]}'};
   }
   if(p.context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
   if(p.context.repair){
    repairs++;assert.match(p.instructions,/Preserve compatible world.NPC material/);
    assert.equal(p.context.pending_roll_stakes,stakes);
    assert.equal(p.context.pending_action_review?.intent,baseline?undefined:'awaiting_roll');
    if(!baseline){assert.match(p.instructions,/verified status and condition snapshot/);assert.match(p.instructions,/Names and second-person address may identify the listener/);}
    assert.equal(p.context.source_ref,source.id);
    assert.equal(p.tools,undefined);
    assert.doesNotMatch(JSON.stringify(p.context),/PRIVATE_NPC_CANARY|PRIVATE_PROXY_CANARY|hidden-npc|hidden-proxy/);
    return {text:mode==='unsafe'?(repairs===1?'With a jolt, you land on the far ledge.':'You cross the beam and reach the far ledge.'):repaired,materialClaims:[]};
   }
   narrations++;if(baseline)assert.match(p.instructions,/Do not mention the PC by name/);else{assert.doesNotMatch(p.instructions,/Do not mention the PC by name/);assert.match(p.instructions,/Names and second-person address may identify the listener/);}assert.equal(p.context.native_intent_resolution.status,'awaiting_roll');assert.equal(p.context.native_intent_resolution.receipt.stakes,stakes);
   return {text:original+'\n\n'+sibling,materialClaims:[]};
  }};
  root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'nc4-hidden-roster',records:[{kind:'actor',expectedRevision:null,data:{id:mode==='changed-control'?'observer-npc':'hidden-npc',name:mode==='changed-control'?'Observer':'PRIVATE_NPC_CANARY',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}},{kind:'actor',expectedRevision:null,data:{id:'hidden-proxy',name:'PRIVATE_PROXY_CANARY',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:'other',controlRole:'proxy',proxyAuthorized:true}},...(mode==='ambiguous-control'?[{kind:'actor',expectedRevision:null,data:{id:'ambiguous-npc',name:'Courier',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:'other'}}]:[])]},{check(){}});
  f.restart();const before=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),life=f.rules.readPcLife('c','pc');
  const message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
  root.client.emit('messageCreate',message);await root.root.drain();
  assert.deepEqual(root.errors,[]);assert.equal(draws,0);assert.equal(intents,1);assert.equal(narrations,1);
  const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id),request=plan.prospectiveRequest.id,turn=f.turns.inspectNative('c',source.id);
  assert.equal(plan.prospectiveRequest.stakes,stakes);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);assert.deepEqual(f.rules.readPcLife('c','pc'),life);
  if(mode==='changed-control'){assert.equal(turn.data.authorization.kind,'system_notice');assert.equal(turn.data.draft.materialClaims.length,0);assert.equal(reviews,1);assert.equal(repairs,0);assert.equal(f.rules.rolls.readRequest('c',request),null);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);const count=root.sent.length;f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.equal(draws,0);assert.equal(reviews,1);return;}
  assert.ok(turn.data.draft.materialClaims.some(v=>v.kind===(mode==='hypothetical-speech'?'pc_agency':'mechanical_result')));
  assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);
  if(mode==='unsafe'){
   assert.equal(repairs,2);assert.equal(reviews,3);assert.equal(turn.data.authorization.kind,'system_notice');
   assert.ok(!root.sent.some(m=>m.content?.includes('you land on')||m.content?.includes('You cross the beam')));
   assert.equal(f.rules.rolls.readRequest('c',request),null);
  }else{
   assert.equal(repairs,1);assert.equal(reviews,2);assert.equal(turn.data.authorization.kind,'narrative');
   assert.equal(turn.data.authorization.parts.join(''),(repaired)+'\n\n'+sibling);
   assert.equal(f.rules.read('c',request).status,'awaiting_player_roll');assert.ok(root.sent.at(-1).content.includes(stakes));
  }
  const count=root.sent.length,counts=[intents,narrations,reviews,repairs];f.restart();root.client.emit('messageCreate',message);await root.root.drain();
  assert.equal(root.sent.length,count);assert.deepEqual([intents,narrations,reviews,repairs],counts);assert.equal(draws,0);
 });
 }
}

newTests();
