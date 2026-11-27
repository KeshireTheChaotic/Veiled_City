import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

// P0-02-J.11: successful movement makes range-bound directional attack access
// stale; only a later independent GM adjudication may reacquire it.
async function exercise(t,answer){
 const f=await nativeFeatureUseFixture(t),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'reacquire-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 const move=await f.authoredSource('pc','I try to cross the unstable walkway toward the figure.');
 let draws=0,encounterCalls=0,packet=null;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>[12,5,1,1][draws++];
 root.rootOptions.provider={async generate(p){
  const c=p.context;
  if(c.purpose==='encounter_adjudication'){encounterCalls++;packet=c;return {text:JSON.stringify({npcs:[],ranges:[],contacts:[],...(answer==='omit'?{}:{attackAccess:[{actorId:'npc',availability:answer}]})})};}
  if(c.purpose==='native_intent_adjudication'){
   if(c.utterance!==move.text)return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
   const option=c.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(option);
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:move.text,distance:'Very Close',bands:['Very Close'],trait:'Instinct',difficulty:14,stakes:'Success crosses the walkway; failure leaves the attempt unresolved.'})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move')return {text:JSON.stringify({move:c.options.includes('fiction_only')?'fiction_only':c.options[0]})};
  return {text:'Rain needles across the walkway; the tall figure turns to follow the movement.',materialClaims:[]};
 }};
 f.restart();
 const say=async source=>{const origin=f.options.sourceAuthority.eventForReference(source.id);root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();};
 await say(move);assert.deepEqual(root.errors,[]);assert.equal(encounterCalls,0,'fresh access and valid contact need no GM re-adjudication');
 const q=f.rules.readNativeOwnerActionRollPlan('c',move.id).prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);
 const now=Date.now();notice.createdTimestamp=now-1000;notice.editedTimestamp=null;
 const press={id:'reacquire-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:now,customId:'vk2roll:'+q,message:notice,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{},editReply:async body=>root.replies.push(body),reply:async body=>root.replies.push(body)};
 root.client.emit('interactionCreate',press);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,2);
 assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success,true);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Very Close');
 const stale=f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc');assert.equal(stale.revision,1);
 assert.throws(()=>f.rules.inspectEncounterAttackAccess('c','s','npc','pc',f.options),/Current directional native attack access/);
 const contact=f.rules.readTargetingHead('c','s','1','pc','npc');
 await say(await f.authoredSource('pc','I keep my eyes on the figure.'));assert.deepEqual(root.errors,[]);
 assert.equal(encounterCalls,1);assert.equal(packet.visibility,'gm_private');assert.deepEqual(packet.candidateContacts,[]);assert.deepEqual(packet.staleAttackAccess,[{actorId:'npc',band:'Very Close',standardAttack:'Compact Pistol — Close — 1d6+2 physical'}]);
 assert.deepEqual(f.rules.readTargetingHead('c','s','1','pc','npc'),contact,'contact is not rewritten by access reacquisition');
 assert.equal(draws,2);
 if(answer==='omit'){
  assert.deepEqual(f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc'),stale);
  assert.throws(()=>f.rules.inspectEncounterAttackAccess('c','s','npc','pc',f.options),/Current directional native attack access/);
  return;
 }
 const head=f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc');
 assert.equal(head.revision,2);assert.equal(head.availability,answer);assert.equal(head.frame.range.band,'Very Close');assert.equal(head.publicationAuthority,false);assert.equal(head.actionOpportunity,false);
 assert.deepEqual(f.rules.inspectEncounterAttackAccess('c','s','npc','pc',f.options),head);
 await say(await f.authoredSource('pc','I wait for the rain to ease.'));assert.deepEqual(root.errors,[]);assert.equal(encounterCalls,1,'current access is not re-adjudicated');
}
test('GM reacquires current directional attack access after successful movement without touching the contact',t=>exercise(t,'available'));
test('GM may record reacquired access as unavailable at the new range',t=>exercise(t,'unavailable'));
test('uncertain GM reassessment leaves stale access unusable and writes nothing',t=>exercise(t,'omit'));
