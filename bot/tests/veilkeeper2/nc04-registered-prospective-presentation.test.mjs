import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/nc05-pending-review-feature-fixture.mjs';
import {pendingNarrationPresentation} from '../../src/v2/conversation-instructions.js';
const modes=['direct-risk','direct-offer','unresolved-offer','mixed-repair','mixed-unsafe'];
const risk='The far ledge offers solid ground; a failed crossing risks a fall into the canal.';
const offer='A request for aid might persuade the Warden to lower a rope.';
const repeated='If the beam snaps, you fall into the canal. You fall into the canal.';
const sibling='Water hisses beneath the beam.';
test('presentation guidance is scoped to native pending status, not a semantic exemption',()=>{
 assert.equal(pendingNarrationPresentation(null),'');assert.equal(pendingNarrationPresentation('committed'),'');assert.equal(pendingNarrationPresentation('not_applicable',{repair:true}),'');
 assert.match(pendingNarrationPresentation('awaiting_roll'),/separate native roll notice/);
 assert.match(pendingNarrationPresentation('unresolved'),/No roll is established/);
 assert.match(pendingNarrationPresentation('awaiting_roll',{repair:true}),/Do not merely relabel an asserted event/);
});
for(const mode of modes.filter(v=>!process.env.VK2_NC4_PROSPECTIVE_CASE||v===process.env.VK2_NC4_PROSPECTIVE_CASE))test('NC4 registered prospective '+mode,async t=>{
 const f=await nativeFeatureUseFixture(t,{currentConditions:false}),root=f.f;
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const source=await f.authoredSource('pc','I try to cross the narrow slippery beam.'),event=f.options.sourceAuthority.eventForReference(source.id);
 const stakes='Success reaches the far ledge; failure risks a fall into the canal.',unresolved=mode==='unresolved-offer',mixed=mode.startsWith('mixed'),unsafe=mode==='mixed-unsafe';
 const first=mixed?repeated:mode==='direct-risk'?risk:offer,final=mixed?risk:first;
 let draws=0,intents=0,narrations=0,reviews=0,repairs=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{draws++;throw Error('Unexpected dice')};
 root.rootOptions.provider={async generate(p){
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='native_intent_adjudication'){
   intents++;if(unresolved)return {text:JSON.stringify({decision:'unresolved',option:null,declaration:source.text,distance:null,bands:[]})};
   const selected=p.context.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(selected);
   return {text:JSON.stringify({decision:'roll',option:selected.index,declaration:source.text,distance:'Very Close',bands:['Far'],trait:'Instinct',difficulty:14,stakes})};
  }
  if(p.context.purpose==='native_pending_action_review'){reviews++;assert.equal(p.context.intent,unresolved?'unresolved':'awaiting_roll');assert.doesNotMatch(p.instructions,/nonasserted_candidates/);return {text:'{"material_claims":[]}'};}
  if(p.context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  assert.match(p.instructions,/Present unresolved possibilities as clearly prospective/);
  assert.match(p.instructions,/not prescribed wording or permission to evade review/);
  if(unresolved)assert.match(p.instructions,/No roll is established by unresolved status alone/);else assert.match(p.instructions,/separate native roll notice presents the exact approved stakes/);
  if(p.context.repair){
   repairs++;assert.match(p.instructions,/Do not merely relabel an asserted event as hypothetical/);assert.equal(p.context.pending_roll_stakes,stakes);assert.equal(p.context.pending_action_review.intent,'awaiting_roll');
   assert.equal(p.context.repair.issues.some(i=>i.excerpt===p.context.repair.fragment),true,'repeated excerpt retains exact containing paragraph');
   return {text:unsafe?(repairs===1?'You land on the far ledge. You land on the far ledge.':'You cross the beam. You cross the beam.'):risk,materialClaims:[]};
  }
  narrations++;assert.equal(p.context.native_intent_resolution.status,unresolved?'unresolved':'awaiting_roll');
  if(unresolved)assert.equal(p.context.native_intent_resolution.receipt,undefined);else assert.equal(p.context.native_intent_resolution.receipt.stakes,stakes);
  return {text:first+'\n\n'+sibling,materialClaims:[]};
 }};
 f.restart();const before=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),life=f.rules.readPcLife('c','pc');
 const message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.client.emit('messageCreate',message);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(draws,0);assert.equal(intents,1);assert.equal(narrations,1);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id),turn=f.turns.inspectNative('c',source.id);
 assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);
 if(unsafe){assert.equal(repairs,2);assert.equal(reviews,3);assert.equal(turn.data.authorization.kind,'system_notice');assert.equal(f.rules.rolls.readRequest('c',plan.prospectiveRequest.id),null);assert.ok(!root.sent.some(m=>m.content?.includes(repeated)||m.content?.includes('You land on')));}
 else{
  assert.equal(repairs,mixed?1:0);assert.equal(reviews,mixed?2:1);assert.equal(turn.data.authorization.kind,'narrative');assert.equal(turn.data.authorization.parts.join(''),final+'\n\n'+sibling);
  if(unresolved){assert.equal(plan,null);assert.equal(root.sent.at(-1).content,final+'\n\n'+sibling);}
  else{assert.equal(plan.prospectiveRequest.stakes,stakes);assert.equal(f.rules.read('c',plan.prospectiveRequest.id).status,'awaiting_player_roll');assert.ok(root.sent.at(-1).content.includes(stakes));}
 }
 const count=root.sent.length,counts=[intents,narrations,reviews,repairs];f.restart();root.client.emit('messageCreate',message);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.deepEqual([intents,narrations,reviews,repairs],counts);assert.equal(draws,0);
 console.log('NC4_PROSPECTIVE '+JSON.stringify({mode,intents,narrations,reviews,repairs,kind:turn.data.authorization.kind}));
});
