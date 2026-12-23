import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openSharedTable} from './helpers/shared-table.mjs';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {LANES} from '../../src/v2/rules/group-feature-rules.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Owner ruling 2026-12-18: the triggering action may be taken in a shared party channel. Each affected player still
// rolls the reaction in their own private channel.
async function exercise(t,faces,shared=false){
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Other Owner',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6},gm_private:'PEER_PRIVATE_CANARY'}};
 const f=await nativeFeatureUseFixture(t,{profileRef:LANES.slice(0,LANES.lastIndexOf(':')),extraPc,pairwiseRanges:[{first:'pc2',second:'npc',band:'Far'}]}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 for(const actorId of ['pc','pc2'])f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'generic-group-access-'+actorId,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId,availability:'available',expectedRevision:0},f.options);
 const text='I try to cross the unstable walkway toward the figure.',table=shared?openSharedTable(f):null,place=shared?'table':'private';
 const source=shared?table.statement('table-1',text):await f.authoredSource('pc',text),origin=shared?null:f.options.sourceAuthority.eventForReference(source.id);
 let draws=0,gmCalls=0,reactionNarrations=0,intents=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>[...faces,1,1,1,2][draws++];
 root.rootOptions.provider={async generate(p){
  const {context:c}=p;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication'){intents++;if(shared)return {text:JSON.stringify({decision:'roll',option:c.options.at(-1).index,declaration:text,distance:null,bands:[],trait:'Instinct',difficulty:14,stakes:'Success crosses the walkway; failure leaves the attempt unresolved.'})};const option=c.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:'Very Close',bands:['Very Close'],trait:'Instinct',difficulty:14,stakes:'Success crosses the walkway; failure leaves the attempt unresolved.'})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move'){
   gmCalls++;assert.equal(c.visibility,'gm_private');if(faces[0]+faces[1]+2>=14){assert.equal(c.group_reactions,undefined);assert.deepEqual(c.options,['mark_stress','fiction_only','defer']);return {text:'{"move":"mark_stress"}'};}assert.equal(c.group_reactions.length,1);assert.equal(c.group_reactions[0].feature,LANES);assert.equal(c.group_reactions[0].targetCount,2);assert.ok(!JSON.stringify(c).includes('PEER_PRIVATE_CANARY'));
   return {text:JSON.stringify({move:c.group_reactions[0].move})};
  }
  if(c.purpose==='post_roll_consequence'){assert.ok(faces[0]+faces[1]+2>=14);assert.deepEqual(c.committedIntrinsicEffect,{movement:'Very Close'});return {text:'The rain intensifies as the walkway settles.',materialClaims:[]};}
  if(c.purpose==='post_reaction_consequence'){reactionNarrations++;assert.equal(c.visibility,'recipients');assert.doesNotMatch(JSON.stringify(c),/PEER_PRIVATE_CANARY|PRIVATE_NPC_CANARY|group-reaction-roll:/);return {text:'The pressure hangs in the air.',materialClaims:[]};}
  assert.equal(c.native_intent_resolution.status,'awaiting_roll');return {text:'The unstable stones shift in the rain.',materialClaims:[]};
 }};
 f.restart();
 if(shared)await table.say(source);
 else{root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();}
 assert.deepEqual(root.errors,[]);assert.equal(intents,1);assert.equal(draws,0);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id),q=plan.prospectiveRequest.id,rollNotice=root.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(rollNotice);
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 function event(id,customId,message,user='u',channelId='private'){
  const now=Date.now();message.createdTimestamp=now-1000;message.editedTimestamp=null;
  const e={id,client:root.client,guildId:'c',channelId,user:{id:user,bot:false},createdTimestamp:now,customId,message,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{e.deferred=true;e.ephemeral=true;},editReply:async body=>{e.replied=true;root.replies.push(body);},reply:async body=>root.replies.push(body)};return e;
 }
 const original=event('generic-group-trigger','vk2roll:'+q,rollNotice,'u',place);
 const poolBefore=f.rules.fear.readPool('c').amount;
 await emit(original);assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(gmCalls,1);
 const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),trigger=f.rules.readActiveGroupReactionTrigger('c',q),paid=f.rules.readGroupReactionActivation('c',q);
 const success=faces[0]+faces[1]+2>=14;
 assert.equal(intrinsic.result.success,success);assert.equal(intrinsic.result.duality,'Fear');assert.equal(intrinsic.allActionConsequencesCommitted,false);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,success?'Very Close':'Close');
 assert.equal(!!f.rules.readNativePcNoRoll('c',source.id),success);
 if(success){assert.equal(trigger,null);assert.equal(paid,null);assert.throws(()=>f.rules.inspectEncounterAttackAccess('c','s','npc','pc',f.options),/Current directional native attack access/);assert.equal(f.rules.readGmRollConsequence('c',q).stressMarked,1);assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.fear.readPool('c').amount,poolBefore+1);f.restart();const count=root.sent.length;await emit(original);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.equal(draws,2);assert.equal(gmCalls,1);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);return;}
 assert.ok(trigger);assert.equal(paid.status,'committed');assert.deepEqual(trigger.actionBefore,intrinsic.actionAfter);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 assert.deepEqual(f.rules.readGroupReactionPlan('c',trigger.request.planRef).request.targetActorIds,['pc','pc2']);
 const pool=f.rules.fear.readPool('c');assert.equal(pool.amount,poolBefore); // +1 from Fear outcome, -1 group feature
 const refs=['pc','pc2'].map(a=>'group-reaction-roll:'+hash([q,a]));
 f.restart();
 const first=f.rules.readGroupReactionRollRequest('c',refs[0]),firstDelivery=f.rules.readGroupReactionRollDelivery('c',first.noticeRef),firstMessage=root.sent.find(m=>m.id===firstDelivery.messageId);
 await emit(event('generic-group-foreign','vk2react:'+first.id,firstMessage,'u2','private'));assert.equal(draws,2);assert.equal(f.rules.readGroupReactionRollResult('c',first.id),null);root.errors.length=0;
 for(const [i,ref] of refs.entries()){
  const r=f.rules.readGroupReactionRollRequest('c',ref),n=f.rules.readGroupReactionRollDelivery('c',r.noticeRef),m=root.sent.find(v=>v.id===n.messageId);
  await emit(event('generic-group-child-'+i,'vk2react:'+ref,m,r.ownerUserId,r.channelId));assert.deepEqual(root.errors,[]);assert.equal(draws,4+i*2);assert.equal(gmCalls,1);
  if(i===0)assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 }
 const terminal=f.rules.readGroupReactionCompletion('c',q);assert.deepEqual(terminal.actionBefore,intrinsic.actionAfter);assert.equal(terminal.actionAfter.status,'resolved');assert.equal(reactionNarrations,2);assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.equal(f.rules.readSpotlightCount('c',trigger.encounterId,'npc').count,1);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,success?'Very Close':'Close');
 assert.ok(root.replies.every(v=>!v.content?.includes('PEER_PRIVATE_CANARY')));assert.ok(!root.replies.find(v=>v.content?.includes(refs[0]))?.content.includes(refs[1]));
 f.restart();const sent=root.sent.length;await emit(original);assert.deepEqual(root.errors,[]);assert.equal(draws,6);assert.equal(gmCalls,1);assert.equal(reactionNarrations,2);assert.equal(root.sent.length,sent);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readGroupReactionCompletion('c',q),terminal);
}
test('generic movement failure can bind and resolve one independent two-owner group reaction',t=>exercise(t,[1,2]));
test('generic success with Fear preserves committed movement and blocks stale group attack access',t=>exercise(t,[5,12]));
test('a failed roll in the shared channel can trigger one group reaction, rolled by each player in private',t=>exercise(t,[1,2],true));
