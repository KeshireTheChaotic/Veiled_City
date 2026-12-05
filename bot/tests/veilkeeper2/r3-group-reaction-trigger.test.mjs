import {createDiscordGroupReactionOutcomes} from '../../src/v2/discord-group-reaction-outcomes.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {LANES,FLASH} from '../../src/v2/rules/group-feature-rules.js';
import {createDiscordGroupReactionAnnouncements} from '../../src/v2/discord-group-reaction-announcements.js';
import {createDiscordGroupReactionRolls} from '../../src/v2/discord-group-reaction-rolls.js';
import {groupReactionChoiceText} from '../../src/v2/rules/group-reaction-effects.js';
import {createNativeAttackContext} from '../../src/v2/rules/native-attack-context.js';
import {advanceNativeSpotlight} from '../../src/v2/rules/action-roll-settlement.js';
import {DatabaseSync} from 'node:sqlite';
import {createRollStore} from '../../src/v2/rules/roll-store.js';
import {createHash} from 'node:crypto';
import {createSceneSpotlightContext} from '../../src/v2/scene-spotlight-context.js';
async function fixture(t,faces=[1,2],feature=LANES,over={}){
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{...over,extraPc,additionalNpcs:[{actorId:'saint',profileRef:feature.slice(0,feature.lastIndexOf(':'))}],pairwiseRanges:[{first:'pc',second:'saint',band:'Close'},{first:'pc2',second:'saint',band:'Far'},{first:'pc2',second:'npc',band:'Close'}]});
 const r=f.prepare({atomic:true});await f.publish(r.request);let draws=0;
 const roll=f.rules.rolls.generateOwnerRoll('c',r.request.id,{interactionId:'trigger-cast',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){return faces[draws++];}});
 f.lifecycle.ownerRolled(f.source,r.request.id,roll.id);
 const opts=()=>f.options;
 f.rules.commitActionRoll({campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}});
 const intrinsic=f.rules.commitFeatureCondition(f.source,{campaignId:'c',requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:5},f.options);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['saint']}));
 for(const actorId of ['pc','pc2'])f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'access-'+actorId,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',actorId,availability:'available',expectedRevision:0},f.options);
 const plan={campaignId:'c',id:'reaction',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',feature,targetActorIds:feature===LANES?['pc','pc2']:['pc']};
 f.rules.prepareGroupReactionPlan(plan,f.options);
 const input={campaignId:'c',planRef:plan.id,requestRef:r.request.id,rollRef:roll.id,expectedActionRevision:intrinsic.actionAfter.revision};
 return {f,opts,plan,input,roll,draws,file:join(f.f.directory,'actions.sqlite')};
}
test('actual unresolved owner roll binds one exact two-owner reaction trigger without another cost or die',async t=>{
 const {f,input,opts,draws}=await fixture(t),pool=f.rules.fear.readPool('c'),before=f.rules.readPcLife('c','pc2'),r=f.rules.bindGroupReactionTrigger(input,opts());
 assert.equal(draws,2);assert.equal(r.status,'awaiting_activation');assert.equal(r.actionAfter.status,'awaiting_consequence');assert.deepEqual(r.actionAfter,r.actionBefore);assert.equal(r.effectsCommitted,false);assert.equal(r.publicationAuthority,false);
 assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.deepEqual(f.rules.readPcLife('c','pc2'),before);assert.deepEqual(f.rules.read('c',input.requestRef),r.actionAfter);
 assert.equal(f.rules.pendingRollMetadata('c','u','s','pc')[0].status,'awaiting_group_reactions');assert.deepEqual(f.rules.pendingRollMetadata('c','u2','s','pc2'),[]);
 assert.deepEqual(f.rules.bindGroupReactionTrigger(input,opts()),r);f.restart();assert.deepEqual(f.rules.readGroupReactionTrigger('c',input.requestRef),r);assert.deepEqual(f.rules.bindGroupReactionTrigger(input,opts()),r);
 const world=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const move={campaignId:'c',requestRef:input.requestRef,rollRef:input.rollRef,expectedActionRevision:input.expectedActionRevision,expectedLifeRevision:f.rules.readPcLife('c','pc').life.revision};
 assert.throws(()=>f.rules.commitGmStressConsequence(world,move,f.options),/group reaction already owns/);
});
test('no forged roll, revision, or second plan can take the same GM move; final revocation rolls back',async t=>{
 const {f,input,plan,file}=await fixture(t),before=readFileSync(file);
 for(const patch of [{rollRef:'fake'},{requestRef:'fake'},{expectedActionRevision:1},{planRef:'fake'},{success:false}])assert.throws(()=>f.rules.bindGroupReactionTrigger({...input,...patch},f.options));
 assert.deepEqual(readFileSync(file),before);
 assert.throws(()=>f.rules.bindGroupReactionTrigger(input,{...f.options,check(){if(f.rules.readGroupReactionTrigger('c',input.requestRef))throw new Error('revoked');}}),/revoked/);assert.deepEqual(readFileSync(file),before);
 const prior=f.rules.bindGroupReactionTrigger(input,f.options);f.rules.prepareGroupReactionPlan({...plan,id:'second'},f.options);
 assert.throws(()=>f.rules.bindGroupReactionTrigger({...input,planRef:'second'},f.options));assert.deepEqual(f.rules.readGroupReactionTrigger('c',input.requestRef),prior);
});
test('a success with Hope does not yield a GM reaction opportunity',async t=>{
 const {f,input,file}=await fixture(t,[12,1]),before=readFileSync(file);
 assert.throws(()=>f.rules.bindGroupReactionTrigger(input,f.options),/unresolved native GM reaction opportunity/);assert.deepEqual(readFileSync(file),before);
});

test('unactivated stale reaction claim can retire without a cost and return the unresolved move to native arbitration',async t=>{
 const {f,input,file}=await fixture(t),claim=f.rules.bindGroupReactionTrigger(input,f.options),pool=f.rules.fear.readPool('c');
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const retire={campaignId:'c',requestRef:input.requestRef,triggerRef:claim.id};
 const before=readFileSync(file);
 assert.throws(()=>f.rules.retireGroupReactionTrigger(gm,{...retire,triggerRef:'fake'},f.options));assert.deepEqual(readFileSync(file),before);
 const retired=f.rules.retireGroupReactionTrigger(gm,retire,f.options);
 assert.equal(retired.status,'retired_before_activation');assert.equal(f.rules.readActiveGroupReactionTrigger('c',input.requestRef),null);assert.deepEqual(f.rules.readGroupReactionTrigger('c',input.requestRef),claim);
 assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.equal(f.rules.pendingRollMetadata('c','u','s','pc')[0].status,'awaiting_consequence');
 assert.throws(()=>f.rules.bindGroupReactionTrigger(input,f.options));f.restart();assert.deepEqual(f.rules.readGroupReactionRetirement('c',input.requestRef),retired);assert.deepEqual(f.rules.retireGroupReactionTrigger(gm,retire,f.options),retired);
 const move={campaignId:'c',requestRef:input.requestRef,rollRef:input.rollRef,expectedActionRevision:input.expectedActionRevision,expectedLifeRevision:f.rules.readPcLife('c','pc').life.revision};
 const done=f.rules.commitGmStressConsequence(gm,move,f.options);assert.equal(done.stressMarked,1);assert.equal(done.actionAfter.status,'resolved');assert.deepEqual(f.rules.retireGroupReactionTrigger(gm,retire,f.options),retired);
});

test('group activation reserves shared Fear, delivers exact private notices, and commits only once after all owners',async t=>{
 const {f,input,draws}=await fixture(t),q=input.requestRef,trigger=f.rules.bindGroupReactionTrigger(input,f.options),before=f.rules.fear.readPool('c'),base={campaignId:'c',requestRef:q,triggerRef:trigger.id};
 const state=f.rules.reserveGroupReactionActivation(base,f.options);
 assert.equal(state.status,'reserved');assert.equal(state.cost.fear,1);assert.deepEqual(f.rules.fear.readPool('c'),{amount:before.amount,reserved:before.reserved+1,available:before.available-1});
 assert.deepEqual(f.rules.reserveGroupReactionActivation(base,f.options),state);
 const commit={campaignId:'c',requestRef:q,activationRef:state.id},transport=()=>createDiscordGroupReactionAnnouncements({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'});
 assert.throws(()=>f.rules.commitGroupReactionActivation(commit,f.options),/all exact owner reaction announcements/i);
 const sentBefore=f.f.sent.length;
 const first=await transport().publish('c',q,'pc',f.options);assert.equal(first.status,'delivered');assert.equal(first.ownerUserId,'u');
 assert.equal(f.f.sent.length,sentBefore+1);assert.equal(f.f.sent.at(-1).channelId,'private');
 assert.throws(()=>f.rules.commitGroupReactionActivation(commit,f.options),/all exact owner reaction announcements/i);
 await assert.rejects(transport().publish('c',q,'pc',f.options),/no resend/);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 assert.throws(()=>f.rules.retireGroupReactionTrigger(gm,base,f.options),/reviewed recovery/);
 f.restart();assert.deepEqual(await transport().reconcile('c',q,'pc',f.options),first);assert.equal(f.f.sent.length,sentBefore+1);
 const second=await transport().publish('c',q,'pc2',f.options);assert.equal(second.status,'delivered');assert.equal(second.ownerUserId,'u2');assert.equal(f.f.sent.at(-1).channelId,'private-pc2');
 assert.equal(f.f.sent.length,sentBefore+2);assert.equal(f.f.sent.at(-1).content,first.content);assert.ok(!first.content.includes('pc2'));assert.ok(!first.content.includes('u2'));
 const life=f.rules.readPcLife('c','pc2'),file=join(f.f.directory,'actions.sqlite'),bytes=readFileSync(file);
 assert.throws(()=>f.rules.commitGroupReactionActivation(commit,{...f.options,check(){if(f.rules.readGroupReactionActivation('c',q).status==='committed')throw new Error('revoked');}}),/revoked/);
 assert.deepEqual(readFileSync(file),bytes);
 const paid=f.rules.commitGroupReactionActivation(commit,f.options);
 assert.equal(paid.status,'committed');assert.equal(paid.effectsCommitted,true);assert.equal(paid.reactionsCommitted,false);assert.equal(paid.spotlight.count,1);
 assert.deepEqual(f.rules.fear.readPool('c'),{amount:before.amount-1,reserved:before.reserved,available:before.available-1});assert.deepEqual(f.rules.readPcLife('c','pc2'),life);assert.equal(draws,2);
 assert.deepEqual(f.rules.commitGroupReactionActivation(commit,f.options),paid);f.restart();assert.deepEqual(f.rules.commitGroupReactionActivation(commit,f.options),paid);assert.equal(f.rules.fear.readPool('c').amount,before.amount-1);assert.deepEqual(f.rules.readSpotlightCount('c',trigger.encounterId,'saint'),paid.spotlight);
 assert.throws(()=>f.rules.retireGroupReactionTrigger(gm,base,f.options),/reviewed recovery/);
});
test('an unattempted feature reservation retires atomically and restores shared available Fear',async t=>{
 const {f,input}=await fixture(t),q=input.requestRef,trigger=f.rules.bindGroupReactionTrigger(input,f.options),before=f.rules.fear.readPool('c'),base={campaignId:'c',requestRef:q,triggerRef:trigger.id};
 f.rules.reserveGroupReactionActivation(base,f.options);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const retired=f.rules.retireGroupReactionTrigger(gm,base,f.options);assert.equal(retired.status,'retired_before_activation');assert.equal(f.rules.readGroupReactionActivation('c',q).status,'cancelled');assert.deepEqual(f.rules.fear.readPool('c'),before);
 assert.throws(()=>f.rules.reserveGroupReactionActivation(base,f.options));f.restart();assert.deepEqual(f.rules.fear.readPool('c'),before);
});
test('Flashbang uses the same announced activation, marking source-defined NPC Stress but not Fear',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH),q=input.requestRef,trigger=f.rules.bindGroupReactionTrigger(input,f.options),pool=f.rules.fear.readPool('c'),base={campaignId:'c',requestRef:q,triggerRef:trigger.id},npc=f.rules.inspectEncounterNpc('c','s','saint',f.options);
 const state=f.rules.reserveGroupReactionActivation(base,f.options);assert.equal(state.cost.fear,0);assert.equal(state.cost.npc_stress,1);
 const transport=createDiscordGroupReactionAnnouncements({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'});
 await transport.publish('c',q,'pc',f.options);
 const commit={campaignId:'c',requestRef:q,activationRef:state.id},paid=f.rules.commitGroupReactionActivation(commit,f.options);
 assert.equal(paid.costReceipt.stressAfter.current,npc.stress.current+1);assert.equal(f.rules.inspectEncounterNpc('c','s','saint',f.options).stress.current,npc.stress.current+1);assert.deepEqual(f.rules.fear.readPool('c'),pool);
 assert.deepEqual(f.rules.commitGroupReactionActivation(commit,f.options),paid);f.restart();assert.deepEqual(f.rules.commitGroupReactionActivation(commit,f.options),paid);assert.equal(f.rules.inspectEncounterNpc('c','s','saint',f.options).stress.current,npc.stress.current+1);
});

test('a shared group Fear hold competes with ordinary interruption reservations in the same database',async t=>{
 const {f,input}=await fixture(t),q=input.requestRef,trigger=f.rules.bindGroupReactionTrigger(input,f.options),before=f.rules.fear.readPool('c');
 // These are trusted synthetic opportunity-reader fixtures at the existing
 // reservation boundary, not new player commands or additional dice.
 const opts={check(){},readOpportunity:(_c,ref)=>({campaignId:'c',sceneId:'s',owner:{id:'pc',kind:'pc',status:'active',campaignId:'c',sceneId:'s',ownerUserId:'u',controllerUserId:'u',controlRole:'owner',controlRevision:'1'},request:{id:ref,campaignId:'c',sceneId:'s',actorId:'pc',ownerUserId:'u',controlRevision:'1',status:'awaiting_player_roll',rollRef:null},npc:{id:'npc',kind:'npc',status:'active',campaignId:'c',sceneId:'s',controllerUserId:null},decision:{id:'d',status:'gm_action_ready',issuer:'native_gm_decision',campaignId:'c',sceneId:'s',requestRef:ref,npcId:'npc',targetActorId:'pc',operation:'commit_adversary_attack',feature:'standard_attack',advantage:false,disadvantage:false,experienceRef:null,printedFearCost:0}})};
 const ordinary=Array.from({length:before.available-1},(_,i)=>'ordinary-hold-'+i);
 for(const ref of ordinary)f.rules.fear.reserve('c',ref,opts);
 const base={campaignId:'c',requestRef:q,triggerRef:trigger.id};
 const reserved=f.rules.reserveGroupReactionActivation(base,f.options);
 assert.equal(f.rules.fear.readPool('c').available,0);
 assert.throws(()=>f.rules.fear.reserve('c','overspend',opts),/unreserved campaign Fear/);
 assert.deepEqual(f.rules.reserveGroupReactionActivation(base,f.options),reserved);
 const transport=createDiscordGroupReactionAnnouncements({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'});
 const paid=await transport.activate(base,f.options);
 assert.equal(paid.status,'committed');assert.equal(f.rules.fear.readPool('c').available,0);assert.equal(f.rules.fear.readPool('c').reserved,ordinary.length);assert.equal(paid.spotlight.count,1);
 assert.deepEqual(await transport.activate(base,f.options),paid);
 assert.equal(f.rules.readSpotlightCount('c',trigger.encounterId,'saint').count,1);
});
test('lost send response holds the cost without blind resend or unsafe retirement after restart',async t=>{
 const {f,input}=await fixture(t),q=input.requestRef,trigger=f.rules.bindGroupReactionTrigger(input,f.options),pool=f.rules.fear.readPool('c'),base={campaignId:'c',requestRef:q,triggerRef:trigger.id};
 const channel=f.f.channel,send=channel.send,sendCount=f.f.sent.length;
 channel.send=async body=>{await send(body);return {};};
 const transport=()=>createDiscordGroupReactionAnnouncements({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'});
 await assert.rejects(transport().activate(base,f.options),/delivery ID unavailable/);channel.send=send;
 const saved=f.rules.readGroupReactionActivation('c',q);assert.equal(saved.status,'reserved');assert.equal(saved.notices[0].status,'delivering');assert.equal(saved.notices[0].response,null);assert.equal(saved.notices[1].status,'not_started');
 assert.equal(f.f.sent.length,sendCount+1);assert.deepEqual(f.rules.fear.readPool('c'),{amount:pool.amount,reserved:pool.reserved+1,available:pool.available-1});
 f.restart();await assert.rejects(transport().activate(base,f.options),/no resend/);assert.equal(f.f.sent.length,sendCount+1);assert.deepEqual(f.rules.readGroupReactionActivation('c',q),saved);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 assert.throws(()=>f.rules.retireGroupReactionTrigger(gm,base,f.options),/reviewed recovery/);
 assert.throws(()=>f.rules.commitGroupReactionActivation({campaignId:'c',requestRef:q,activationRef:saved.id},f.options),/all exact owner reaction announcements/i);
 assert.equal(f.rules.readSpotlightCount('c',trigger.encounterId,'saint'),null);
});

test('paid group feature delivers independent private reaction terms and observed owners roll without metacurrency',async t=>{
 const {f,input}=await fixture(t),q=input.requestRef,trigger=f.rules.bindGroupReactionTrigger(input,f.options);
 const activationTransport=createDiscordGroupReactionAnnouncements({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'});
 const prep=a=>f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:a},f.options);
 assert.throws(()=>prep('pc'),/paid native reaction/);
 const paid=await activationTransport.activate({campaignId:'c',requestRef:q,triggerRef:trigger.id},f.options);
 const first=prep('pc'),second=prep('pc2');assert.equal(first.modifier,2);assert.equal(first.difficulty,14);assert.equal(first.kind,'group_reaction_roll');assert.notEqual(first.id,second.id);
 assert.equal(first.ownerUserId,'u');assert.equal(second.ownerUserId,'u2');assert.equal(first.channelId,'private');assert.equal(second.channelId,'private-pc2');
 assert.deepEqual(prep('pc'),first);assert.throws(()=>prep('npc'),/affected owner/);
 assert.equal(f.rules.rolls.readRequest('c',first.id),null);
 assert.throws(()=>f.rules.rolls.createRequest(first,{check(){}}),/roll family conflict/);
 assert.throws(()=>f.rules.rolls.recordOwnerRoll('c',first.id,{id:'forged',ownerUserId:'u',hope:12,fear:12},{check(){}}),/native entropy/);
 assert.throws(()=>f.rules.rolls.holdForFear('c',first.id,'fake',{check(){}}),/not an ordinary Fear/);
 const observed=new WeakSet();let transport=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:e=>observed.has(e)});
 t.after(()=>transport.close());
 const start=f.f.sent.length,now=Date.now(),a=await transport.publish('c',first.id,f.options),b=await transport.publish('c',second.id,f.options);
 assert.equal(f.f.sent.length,start+2);
 for(const m of f.f.sent.slice(start)){m.createdTimestamp=now-1000;m.editedTimestamp=null;assert.match(m.content,/Reaction Roll, Difficulty 14/);assert.match(m.content,/No Hope, Fear or Critical Stress/);assert.ok(!m.content.includes('pc2'));assert.ok(!m.content.includes('u2'));}
 assert.deepEqual(a.recipientIds,['u']);assert.deepEqual(b.recipientIds,['u2']);
 const event=(r,n,user,id)=>({id,client:f.f.client,guildId:'c',channelId:r.channelId,user:{id:user,bot:false},createdTimestamp:now,customId:'vk2react:'+r.id,message:{id:n.messageId},isButton:()=>true});
 const e1=event(first,a,'u','reaction-one'),e2=event(second,b,'u2','reaction-two'),bad=event(first,a,'u2','wrong-owner');
 const pool=f.rules.fear.readPool('c'),life1=f.rules.readPcLife('c','pc'),life2=f.rules.readPcLife('c','pc2');let draws=0;
 const opts={...f.options,rng(){draws++;return 12;}};
 await assert.rejects(transport.resolve(e1,opts),/observed human/);
 observed.add(bad);f.f.client.emit('interactionCreate',bad);await assert.rejects(transport.resolve(bad,opts),/Exact owner reaction/);assert.equal(draws,0);
 observed.add(e2);f.f.client.emit('interactionCreate',e2);const crit=await transport.resolve(e2,opts);assert.equal(crit.critical,true);assert.equal(crit.success,true);assert.equal(draws,2);
 assert.equal(f.rules.readGroupReactionRollResult('c',first.id),null);assert.equal(f.rules.rolls.readResultForRequest('c',second.id),null);
 observed.add(e1);f.f.client.emit('interactionCreate',e1);const fail=await transport.resolve(e1,{...f.options,rng(){draws++;return draws===3?1:2;}});
 assert.equal(fail.critical,false);assert.equal(fail.success,false);assert.equal(fail.total,5);assert.equal(draws,4);
 assert.deepEqual(await transport.resolve(e1,opts),fail);assert.equal(draws,4);
 assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.deepEqual(f.rules.readPcLife('c','pc'),life1);assert.deepEqual(f.rules.readPcLife('c','pc2'),life2);assert.equal(f.rules.readSpotlightCount('c',trigger.encounterId,'saint').count,1);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(paid.reactionsCommitted,false);
 assert.throws(()=>f.rules.commitActionRoll({campaignId:'c',requestRef:first.id,rollRef:fail.id,expectedActionRevision:1,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}}),/owner action-roll evidence/);
 transport.close();f.restart();transport=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:e=>observed.has(e)});
 assert.deepEqual(f.rules.readGroupReactionRollResult('c',first.id),fail);assert.deepEqual(f.rules.readGroupReactionRollResult('c',second.id),crit);
 const retry={...e1,client:f.f.client};observed.add(retry);f.f.client.emit('interactionCreate',retry);assert.deepEqual(await transport.resolve(retry,{...f.options,rng(){throw new Error('must not redraw');}}),fail);
});
test('reaction entropy failure remains held across restart and cannot turn silence into failure',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH),{q}=await activateReactions(f,input),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options);
 const observed=new WeakSet(),make=()=>createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:e=>observed.has(e)});
 let transport=make();t.after(()=>transport.close());
 const notice=await transport.publish('c',r.id,f.options),e=reactionEvent(f,r,notice,'reaction-entropy');
 observed.add(e);
 const pool=f.rules.fear.readPool('c'),life=f.rules.readPcLife('c','pc');let draws=0;
 assert.equal(f.rules.readGroupReactionRollResult('c',r.id),null);
 const choice={interactionId:e.id,campaignId:'c',requestRef:r.id,actorId:r.actorId,ownerUserId:r.ownerUserId,channelId:r.channelId,noticeMessageId:notice.messageId};
 assert.throws(()=>f.rules.generateGroupReactionRoll({campaignId:'c',requestRef:r.id,interactionId:e.id},{...f.options,readChoice:()=>choice,rng(){draws++;return 12;}}),/component source required before entropy/);
 assert.equal(draws,0);assert.equal(f.rules.readGroupReactionRollAttempt('c',r.id),null);
 await assert.rejects(transport.resolve(e,{...f.options,rng(){draws++;return 99;}}),/die out of range/);
 assert.equal(draws,1);assert.equal(f.rules.readGroupReactionRollAttempt('c',r.id).status,'held');
 assert.ok(f.rules.readGroupReactionOwnerSource('c',r.id));
 transport.close();f.restart();transport=make();
 await assert.rejects(transport.resolve(e,{...f.options,rng(){draws++;return 12;}}),/no reroll/);
 assert.equal(draws,1);assert.equal(f.rules.readGroupReactionRollResult('c',r.id),null);assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.deepEqual(f.rules.readPcLife('c','pc'),life);
});

async function activateReactions(f,input){
 const q=input.requestRef,trigger=f.rules.bindGroupReactionTrigger(input,f.options);
 const paid=await createDiscordGroupReactionAnnouncements({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'}).activate({campaignId:'c',requestRef:q,triggerRef:trigger.id},f.options);
 return {q,trigger,paid};
}
function reactionEvent(f,r,n,interactionId){
 const message=f.f.sent.find(m=>m.id===n.messageId),now=Date.now();
 message.createdTimestamp=now-1000;message.editedTimestamp=null;
 return {id:interactionId,client:f.f.client,guildId:'c',channelId:r.channelId,user:{id:r.ownerUserId,bot:false},createdTimestamp:now,customId:'vk2react:'+r.id,message,isButton:()=>true};
}
async function rollReaction(f,q,actor,faces,{historical=false}={}){
 const observed=new WeakSet(),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:actor},f.options),transport=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:e=>observed.has(e)});
 try{
  const n=await transport.publish('c',r.id,f.options),e=reactionEvent(f,r,n,'reaction-'+r.id);let draws=0;
  const rng=()=>faces[draws++];
  if(historical){
   // Fixture for a previously recorded pre-component-source roll only.
   // No production reaction generation path is allowed to create this record.
   const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'));
   try{
    const old=createRollStore({db,family:'reaction',transact(check,fn){db.exec('BEGIN IMMEDIATE');try{check();const result=fn();check();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}}});
    const choice={interactionId:e.id,campaignId:'c',requestRef:r.id,actorId:actor,ownerUserId:r.ownerUserId,channelId:r.channelId,noticeMessageId:n.messageId},bindingHash=createHash('sha256').update(JSON.stringify([choice,{...r,status:'awaiting_notice'},n])).digest('hex');
    old.generateOwnerRoll('c',r.id,{interactionId:e.id,ownerUserId:r.ownerUserId,bindingHash},{check(){},rng});
   }finally{db.close();}
   return {r,result:f.rules.readGroupReactionRollResult('c',r.id),event:e};
  }
  observed.add(e);const result=await transport.resolve(e,{...f.options,rng});
  assert.equal(draws,2);return {r,result};
 }finally{transport.close();}
}
const effectInput=(r,source=null)=>({campaignId:'c',requestRef:r.id,choiceSourceRef:source?.id??null,choiceSourceRevision:source?.revision??null});
test('group effects settle independently and only the complete exact cohort resolves the parent',async t=>{
 const {f,input}=await fixture(t),{q,trigger}=await activateReactions(f,input),done={campaignId:'c',requestRef:q},pool=f.rules.fear.readPool('c');
 const pending=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options);
 assert.throws(()=>f.rules.settleGroupReactionEffect(effectInput(pending),f.options),/silence is pending/);
 const peer=await rollReaction(f,q,'pc2',[1,2]),before=f.rules.readPcLife('c','pc2'),bytes=readFileSync(join(f.f.directory,'actions.sqlite'));
 assert.throws(()=>f.rules.settleGroupReactionEffect(effectInput(peer.r),{...f.options,check(){if(f.rules.readGroupReactionEffect('c',peer.r.id))throw new Error('revoked');}}),/revoked/);
 assert.deepEqual(readFileSync(join(f.f.directory,'actions.sqlite')),bytes);
 const effect=f.rules.settleGroupReactionEffect(effectInput(peer.r),f.options);
 assert.deepEqual(effect.before,before);assert.deepEqual(effect.after,before);assert.equal(effect.condition.condition,'Movement limited');assert.equal(effect.condition.maxMovement,'Very Close');
 assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc2').conditions[0].status,'active');assert.deepEqual(f.rules.readNativePcReactionConditionWindow('c','pc').conditions,[]);
 assert.deepEqual(f.rules.completeGroupReaction(done,f.options),{status:'awaiting_reactions',effectsCommitted:false,publicationAuthority:false});assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 const first=await rollReaction(f,q,'pc',[1,1]);assert.equal(first.result.critical,true);assert.ok(first.result.total<first.result.difficulty);
 const critical=f.rules.settleGroupReactionEffect(effectInput(first.r),f.options);assert.equal(critical.condition,null);assert.deepEqual(critical.after,critical.before);
 assert.throws(()=>f.rules.completeGroupReaction(done,{...f.options,check(){if(f.rules.readGroupReactionCompletion('c',q))throw new Error('revoked');}}),/revoked/);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 const terminal=f.rules.completeGroupReaction(done,f.options);assert.equal(terminal.actionAfter.status,'resolved');assert.equal(terminal.children.length,2);assert.equal(terminal.publicationAuthority,false);assert.deepEqual(f.rules.fear.readPool('c'),pool);
 f.restart();assert.deepEqual(f.rules.completeGroupReaction(done,f.options),terminal);assert.deepEqual(f.rules.settleGroupReactionEffect(effectInput(peer.r),f.options),effect);assert.equal(f.rules.readSpotlightCount('c',trigger.encounterId,'saint').count,1);
 assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc2').conditions[0].status,'active');
 // Exercise the same shared native spotlight primitive used by qualified
 // activations. This fixture is not a claim of a second live NPC action.
 const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'));try{advanceNativeSpotlight(db,'c','s',trigger.encounterId,'npc');assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc2').conditions[0].status,'active');advanceNativeSpotlight(db,'c','s',trigger.encounterId,'saint');}finally{db.close();}
 assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc2').conditions[0].status,'expired');assert.deepEqual(f.rules.readGroupReactionEffect('c',peer.r.id),effect);
});
test('ordinary successful reaction requires the exact affected owner choice and produces native attack advantage',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH),{q}=await activateReactions(f,input),{r,result}=await rollReaction(f,q,'pc',[9,5]),before=f.rules.readPcLife('c','pc');
 assert.equal(result.success,true);assert.equal(result.critical,false);
 assert.deepEqual(f.rules.settleGroupReactionEffect(effectInput(r),f.options),{status:'awaiting_owner_choice',requestRef:r.id,options:['vulnerable','stress'],effectsCommitted:false,publicationAuthority:false});
 const bad=await f.authoredSource('pc2',groupReactionChoiceText(r.id,result.id,'vulnerable'));
 assert.throws(()=>f.rules.settleGroupReactionEffect(effectInput(r,bad),f.options),/private affected-owner/);
 const unrelated=await f.authoredSource('pc','I choose Vulnerable.');
 assert.throws(()=>f.rules.settleGroupReactionEffect(effectInput(r,unrelated),f.options),/authored reaction consequence choice/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.equal(f.rules.readGroupReactionEffect('c',r.id),null);
 const source=await f.authoredSource('pc',groupReactionChoiceText(r.id,result.id,'vulnerable'));
 const receipt=f.rules.settleGroupReactionEffect(effectInput(r,source),f.options);
 assert.equal(receipt.condition.condition,'Vulnerable');assert.deepEqual(receipt.before,receipt.after);assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions[0].status,'active');
 const original=f.f.repository.getCharacter;f.f.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10}};return pc;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'npc-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 const read=createNativeAttackContext({actionStore:f.rules,authorities:f.options,repository:f.conditions});
 const context=read({campaignId:'c',sceneId:'s',requestRef:'reaction-test-attack',attacker:f.rules.inspectEncounterNpc('c','s','npc',f.options),target:f.options.readActorSnapshot('c','pc'),range:f.rules.inspectEncounterRange('c','s','npc','pc',f.options),damageType:'physical'});
 assert.equal(context.advantage,true);
 const terminal=f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options);assert.equal(terminal.actionAfter.status,'resolved');
 f.restart();assert.deepEqual(f.rules.settleGroupReactionEffect(effectInput(r,source),f.options),receipt);
 const other=await f.authoredSource('pc',groupReactionChoiceText(r.id,result.id,'stress'));
 assert.throws(()=>f.rules.settleGroupReactionEffect(effectInput(r,other),f.options),/replay conflict/);
});
test('failed reaction at full Stress marks nonlethal HP and Vulnerable atomically',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH,{stressMarked:6,hpMarked:2}),{q}=await activateReactions(f,input),{r,result}=await rollReaction(f,q,'pc',[1,2]),before=f.rules.readPcLife('c','pc');
 assert.equal(result.success,false);assert.equal(before.life.stress.current,6);
 const receipt=f.rules.settleGroupReactionEffect(effectInput(r),f.options);
 assert.equal(receipt.stress.hpMarked,1);assert.equal(receipt.stress.stressMarked,0);assert.equal(receipt.after.defenses.hp.current,3);assert.equal(receipt.condition.condition,'Vulnerable');assert.deepEqual(f.rules.readPcLife('c','pc'),receipt.after);
 assert.deepEqual(f.rules.settleGroupReactionEffect(effectInput(r),f.options),receipt);
});
test('historical reaction without an affected-owner source cannot apply final HP or a condition',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH,{stressMarked:6,hpMarked:5}),{q}=await activateReactions(f,input),{r,result,event}=await rollReaction(f,q,'pc',[1,2],{historical:true}),before=f.rules.readPcLife('c','pc');
 assert.equal(result.success,false);assert.equal(f.rules.readGroupReactionOwnerSource('c',r.id),null);
 const transport=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:e=>e===event});
 t.after(()=>transport.close());
 await assert.rejects(transport.resolve(event,{...f.options,rng(){throw new Error('No redraw');}}),/Historical reaction cannot acquire a new owner source/);
 assert.equal(f.rules.readGroupReactionOwnerSource('c',r.id),null);
 assert.throws(()=>f.rules.settleGroupReactionEffect(effectInput(r),f.options),/final HP requires qualified owner death cause/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.readNativePcReactionConditionWindow('c','pc').conditions,[]);assert.equal(f.rules.readGroupReactionEffect('c',r.id),null);assert.equal(f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options).status,'awaiting_reactions');
});

for(const choice of [null,'stress'])test(choice===null?'failed Flashbang reaction marks Stress and Vulnerable once':'ordinary successful reaction can explicitly choose Stress without Vulnerable',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH),{q}=await activateReactions(f,input),{r,result}=await rollReaction(f,q,'pc',choice===null?[1,2]:[9,5]),before=f.rules.readPcLife('c','pc'),pool=f.rules.fear.readPool('c');
 const source=choice===null?null:await f.authoredSource('pc',groupReactionChoiceText(r.id,result.id,choice));
 const args=effectInput(r,source),receipt=f.rules.settleGroupReactionEffect(args,f.options);
 assert.equal(receipt.stress.stressMarked,1);assert.equal(receipt.stress.hpMarked,0);assert.equal(receipt.after.life.stress.current,before.life.stress.current+1);assert.equal(receipt.after.life.revision,before.life.revision+1);
 assert.deepEqual(receipt.after.defenses,before.defenses);assert.deepEqual(receipt.after.hope,before.hope);
 assert.equal(receipt.condition?.condition??null,choice===null?'Vulnerable':null);
 assert.deepEqual(f.rules.readPcLife('c','pc'),receipt.after);assert.deepEqual(f.rules.fear.readPool('c'),pool);
 assert.deepEqual(f.rules.settleGroupReactionEffect(args,f.options),receipt);
 f.restart();assert.deepEqual(f.rules.settleGroupReactionEffect(args,f.options),receipt);assert.deepEqual(f.rules.readPcLife('c','pc'),receipt.after);
});

test('observed affected-owner reaction final HP enters the existing private death controls and group completion waits for recovery',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH,{stressMarked:6,hpMarked:5}),{q}=await activateReactions(f,input);
 const r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),observed=new WeakSet(),transport=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:e=>observed.has(e)});
 t.after(()=>transport.close());
 const notice=await transport.publish('c',r.id,f.options),message=f.f.sent.find(m=>m.id===notice.messageId),now=Date.now();
 message.createdTimestamp=now-1000;message.editedTimestamp=null;
 const click={id:'final-hp-reaction',client:f.f.client,guildId:'c',channelId:r.channelId,user:{id:'u',bot:false},createdTimestamp:now,customId:'vk2react:'+r.id,message,isButton:()=>true};
 observed.add(click);let draws=0;
 const rolled=await transport.resolve(click,{...f.options,rng(){return [1,2][draws++];}});
 assert.equal(draws,2);assert.equal(rolled.success,false);
 const owner=f.rules.readGroupReactionOwnerSource('c',r.id),source=f.options.sourceAuthority.inspectReference(owner.sourceRef,owner.sourceRevision);
 assert.equal(source.principal,'u');assert.equal(source.text,'Native owner reaction roll decision: roll');assert.notEqual(owner.sourceRef,r.sourceRef);
 const args=effectInput(r),before=f.rules.readPcLife('c','pc');
 assert.throws(()=>f.rules.settleGroupReactionEffect(args,{...f.options,check(){if(f.rules.readGroupReactionEffect('c',r.id))throw new Error('revoked');}}),/revoked/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.equal(f.rules.readGroupReactionEffect('c',r.id),null);
 const effect=f.rules.settleGroupReactionEffect(args,f.options),attackRef=effect.id,cause=f.rules.readIncomingDamage('c',attackRef),eligibility=f.rules.readIncomingDeath('c',attackRef);
 assert.equal(effect.after.defenses.hp.current,6);assert.equal(effect.stress.deathChoiceRequired,true);assert.equal(effect.condition.condition,'Vulnerable');
 assert.equal(cause.kind,'reaction_stress_overflow');assert.equal(cause.attack.sourceRef,owner.sourceRef);assert.equal(cause.attack.ownerUserId,'u');assert.equal(eligibility.id,effect.deathRequestRef);assert.equal(eligibility.actorId,'pc');assert.equal(f.rules.readIncomingDeathChoice('c',attackRef),null);
 assert.equal(f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options).status,'awaiting_reactions');
 const pool=f.rules.fear.readPool('c');transport.close();
 let deathDraws=0;f.f.rootOptions.rng=()=>[10,2][deathDraws++];f.restart();
 assert.deepEqual(f.rules.readIncomingDamage('c',attackRef),cause);
 const replies=[];let seq=0;
 function event({user='u',channelId='private',button=null,msg=null}={}){
  return {id:'reaction-death-'+(++seq),client:f.f.client,guildId:'c',channelId,user:{id:user,bot:false},commandName:'vc-player',isChatInputCommand:()=>!button,isButton:()=>!!button,customId:button,message:msg,options:{getSubcommand:()=> 'death-review',getString:n=>n==='request'?effect.deathRequestRef:null},deferred:false,replied:false,ephemeral:false,async deferReply(){this.deferred=true;this.ephemeral=true;},async editReply(body){replies.push(body.content);this.replied=true;},async reply(body){replies.push(body.content);this.replied=true;this.ephemeral=true;}};
 }
 async function emit(e){f.f.client.emit('interactionCreate',e);await f.f.root.drain();}
 async function choose(label){const msg=f.f.sent.at(-1),button=msg.components.flatMap(row=>row.components).find(b=>b.label===label);assert.ok(button,label);assert.equal(msg.channelId,'private');const e=event({button:button.custom_id,msg});await emit(e);return e;}
 const start=f.f.sent.length;
 await emit(event({user:'u2',channelId:'private-pc2'}));assert.equal(f.f.sent.length,start);assert.equal(f.rules.readIncomingDeathReview('c',attackRef),null);
 await emit(event());assert.equal(f.f.sent.length,start+1);assert.match(f.f.sent.at(-1).content,/Your death move is your choice/);
 await choose('I reviewed these risks');assert.equal(f.rules.readIncomingDeathReview('c',attackRef).status,'reviewed');
 await choose('Risk It All');const pending=f.rules.readIncomingDeathOutcome('c',attackRef);assert.equal(pending.status,'awaiting_allocation');assert.equal(deathDraws,2);
 assert.equal(f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options).status,'awaiting_reactions');
 await choose('Clear 6 HP, 4 Stress');const recovered=f.rules.readIncomingDeathOutcome('c',attackRef);assert.equal(recovered.status,'resolved');assert.equal(recovered.after.defenses.hp.current,0);assert.equal(recovered.after.life.stress.current,2);assert.equal(deathDraws,2);
 const terminal=f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options);assert.equal(terminal.actionAfter.status,'resolved');assert.ok(terminal.children[0].deathHash);
 assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.deepEqual(f.rules.settleGroupReactionEffect(args,f.options),effect);
 f.restart();assert.deepEqual(f.rules.readIncomingDamage('c',attackRef),cause);assert.deepEqual(f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options),terminal);
 assert.deepEqual(f.rules.resolveIncomingDeath('c',attackRef,{...f.options,rng(){throw new Error('No redraw');}}),recovered);
});

test('chosen Stress can mark final HP without Vulnerable; edited cause and eligibility cannot authorize death',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH,{stressMarked:6,hpMarked:5}),{q}=await activateReactions(f,input),{r,result}=await rollReaction(f,q,'pc',[9,5]),before=f.rules.readPcLife('c','pc');
 assert.equal(result.success,true);assert.equal(f.rules.settleGroupReactionEffect(effectInput(r),f.options).status,'awaiting_owner_choice');
 const wrong=await f.authoredSource('pc2',groupReactionChoiceText(r.id,result.id,'stress'));
 assert.throws(()=>f.rules.settleGroupReactionEffect(effectInput(r,wrong),f.options),/private affected-owner/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 const source=await f.authoredSource('pc',groupReactionChoiceText(r.id,result.id,'stress')),effect=f.rules.settleGroupReactionEffect(effectInput(r,source),f.options);
 assert.equal(effect.condition,null);assert.equal(effect.stress.deathChoiceRequired,true);assert.equal(effect.after.defenses.hp.current,6);
 const cause=f.rules.readIncomingDamage('c',effect.id),eligibility=f.rules.readIncomingDeath('c',effect.id),owner=f.rules.readGroupReactionOwnerSource('c',r.id);
 assert.equal(cause.attack.sourceRef,owner.sourceRef);assert.notEqual(cause.attack.sourceRef,source.id);
 const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'));
 try{
  const update=(row)=>db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(row),'c',row.id);
  update({...cause,kind:'incoming_damage',attack:{...cause.attack,ownerUserId:'u2'}});
  assert.throws(()=>f.rules.readIncomingDamage('c',effect.id),/reaction final-HP ancestry/);
  update(cause);
  update({...eligibility,sourceRef:wrong.id,ownerUserId:'u2'});
  assert.throws(()=>f.rules.readIncomingDamage('c',effect.id),/reaction final-HP ancestry/);
  update(eligibility);
 }finally{db.close();}
 assert.deepEqual(f.rules.readIncomingDamage('c',effect.id),cause);
 assert.equal(f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options).status,'awaiting_reactions');
 assert.equal(f.rules.readIncomingDeathChoice('c',effect.id),null);assert.equal(f.rules.readIncomingDeathDraw('c',effect.id),null);
});
test('announced reaction dependencies enter only the affected owner private context and disappear after independent settlement',async t=>{
 const {f,input}=await fixture(t),q=input.requestRef,trigger=f.rules.bindGroupReactionTrigger(input,f.options),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const owners={pc:['u','private'],pc2:['u2','private-pc2']};
 function pending(a){const [owner,channel]=owners[a],actor=f.options.readActor('c',a);return f.rules.pendingGroupReactionMetadata('c',owner,'s',a,channel,actor.controlRevision,hash(f.options.readChannel('c',channel)));}
 async function context(a){const [owner,channelId]=owners[a],source=await f.authoredSource(a,'What is unresolved?'),messageId=f.options.sourceAuthority.eventForReference(source.id).messageId;return createSceneSpotlightContext({sourceAuthority:f.options.sourceAuthority,sceneStore:f.f.root.sceneStore,actionStore:f.rules,turnStore:f.turns,sourceRegistry:f.registry}).read(source,{messageId,channelId,mode:'private'});}
 assert.deepEqual(pending('pc'),[]);assert.deepEqual(pending('pc2'),[]);
 const transport=createDiscordGroupReactionAnnouncements({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'}),args={campaignId:'c',requestRef:q,triggerRef:trigger.id};
 f.rules.reserveGroupReactionActivation(args,f.options);
 assert.deepEqual(pending('pc'),[]);assert.deepEqual(pending('pc2'),[]);
 await transport.publish('c',q,'pc2',f.options);
 assert.deepEqual(pending('pc'),[]);assert.equal(pending('pc2')[0].status,'awaiting_activation');
 assert.equal((await context('pc2')).own_pending_reactions[0].status,'awaiting_activation');
 await transport.activate(args,f.options);
 assert.equal(pending('pc')[0].status,'awaiting_terms');assert.equal(pending('pc2')[0].status,'awaiting_terms');
 const r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc2'},f.options),ref=r.id;
 assert.deepEqual(pending('pc2'),[{requestRef:ref,status:'awaiting_notice',entropyStatus:'not_claimed'}]);
 const seen=new WeakSet(),rolls=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:e=>seen.has(e)});
 t.after(()=>rolls.close());
 const n=await rolls.publish('c',ref,f.options),event=reactionEvent(f,r,n,'metadata-reaction');
 assert.equal(pending('pc2')[0].status,'awaiting_player_roll');
 const peer=await context('pc2');assert.deepEqual(peer.own_pending_reactions,[{request_ref:ref,status:'awaiting_player_roll',entropy_status:'not_claimed'}]);assert.deepEqual(peer.own_pending_rolls,[]);assert.ok(!JSON.stringify(peer).includes(q));assert.ok(!JSON.stringify(peer).includes('saint'));
 assert.ok(!JSON.stringify(await context('pc')).includes(ref));
 const channel=f.options.readChannel('c','private-pc2');
 assert.deepEqual(f.rules.pendingGroupReactionMetadata('c','u','s','pc2',channel.id,'1',hash(channel)),[]);
 assert.deepEqual(f.rules.pendingGroupReactionMetadata('c','u2','other','pc2',channel.id,'1',hash(channel)),[]);
 assert.deepEqual(f.rules.pendingGroupReactionMetadata('c','u2','s','pc2',channel.id,'2',hash(channel)),[]);
 assert.deepEqual(f.rules.pendingGroupReactionMetadata('c','u2','s','pc2',channel.id,'1','0'.repeat(64)),[]);
 seen.add(event);let i=0;await rolls.resolve(event,{...f.options,rng:()=>[1,2][i++]});
 assert.deepEqual(pending('pc2'),[{requestRef:ref,status:'awaiting_effect',entropyStatus:'recorded'}]);
 f.rules.settleGroupReactionEffect(effectInput(r),f.options);
 assert.deepEqual(pending('pc2'),[]);assert.equal(await context('pc2'),null);assert.equal(pending('pc')[0].status,'awaiting_terms');
 const first=await rollReaction(f,q,'pc',[1,1]);f.rules.settleGroupReactionEffect(effectInput(first.r),f.options);
 const terminal=f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options);
 f.restart();assert.deepEqual(f.rules.readGroupReactionCompletion('c',q),terminal);assert.deepEqual(pending('pc'),[]);assert.deepEqual(pending('pc2'),[]);
 const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'));
 try{
  db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...terminal,children:[]}), 'c',terminal.id);
  assert.throws(()=>f.rules.readGroupReactionCompletion('c',q),/completion history/);
  assert.throws(()=>f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options),/completion history/);
  db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(terminal),'c',terminal.id);
 }finally{db.close();}
 assert.deepEqual(f.rules.readGroupReactionCompletion('c',q),terminal);
});

test('private reaction choice buttons require delivered exact owner evidence and publish the committed outcome once',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH),{q}=await activateReactions(f,input),{r,result}=await rollReaction(f,q,'pc',[9,5]),before=f.rules.readPcLife('c','pc');
 const seen=new WeakSet(),make=()=>createDiscordGroupReactionOutcomes({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:e=>seen.has(e)});
 let transport=make();t.after(()=>transport.close());const start=f.f.sent.length;
 await assert.rejects(transport.publish('c',r.id,'outcome',f.options),/publication stage/);
 const choice=await transport.advance('c',r.id,f.options),message=f.f.sent.at(-1);
 assert.equal(choice.status,'delivered');assert.equal(message.channelId,'private');assert.match(message.content,/Hope die 9 \| Fear die 5/);assert.match(message.content,/Choose your consequence/);
 assert.equal(message.components[0].components.length,2);assert.ok(message.components[0].components.every(b=>b.custom_id.length<=100));assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 assert.ok(!message.content.includes(q));assert.ok(!message.content.includes('saint'));assert.ok(!message.content.includes('pc2'));
 const now=Date.now();message.createdTimestamp=now-1000;message.editedTimestamp=null;
 const e={id:'choice-native-vulnerable',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:now,customId:message.components[0].components[0].custom_id,message,isButton:()=>true};
 await assert.rejects(transport.resolve(e,f.options),/observed human/);
 const wrong={...e,id:'wrong-native-owner',user:{id:'u2',bot:false}};seen.add(wrong);await assert.rejects(transport.resolve(wrong,f.options),/private reaction consequence/);
 const bad={...e,id:'wrong-message',message:{id:'fake'}};seen.add(bad);await assert.rejects(transport.resolve(bad,f.options),/private reaction consequence/);
 const originalLabel=message.components[0].components[0].label;message.components[0].components[0].label='Edited control';seen.add(e);
 await assert.rejects(transport.resolve(e,f.options),/Exact delivered reaction outcome/);
 message.components[0].components[0].label=originalLabel;
 assert.equal(f.rules.readGroupReactionEffect('c',r.id),null);
 transport.close();f.restart();transport=make();seen.add(e);
 assert.deepEqual(await transport.reconcile('c',r.id,'choice',f.options),choice);
 const effect=await transport.resolve(e,f.options);assert.equal(effect.condition.condition,'Vulnerable');assert.deepEqual(effect.after,before);
 assert.deepEqual(await transport.resolve(e,f.options),effect);
 const other={...e,id:'choice-native-stress',customId:message.components[0].components[1].custom_id};seen.add(other);await assert.rejects(transport.resolve(other,f.options),/already chosen/);assert.equal(f.options.readMessage('c',other.id),null);
 assert.equal(f.rules.readGroupReactionEffect('c',r.id).choice.resultHash,createHash('sha256').update(JSON.stringify(result)).digest('hex'));
 const terminal=f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options);assert.equal(terminal.actionAfter.status,'resolved');
 const outcome=await transport.advance('c',r.id,f.options),sent=f.f.sent.at(-1);
 assert.equal(outcome.status,'delivered');assert.equal(sent.channelId,'private');assert.match(sent.content,/Condition applied: Vulnerable/);assert.deepEqual(sent.components,[]);
 assert.equal(f.f.sent.length,start+2);transport.close();f.restart();transport=make();
 assert.deepEqual(await transport.advance('c',r.id,f.options),outcome);
 await assert.rejects(transport.publish('c',r.id,'outcome',f.options),/no resend/);assert.equal(f.f.sent.length,start+2);
});
test('known reaction outcome response is reconciled without resend; unknown response remains held',async t=>{
 const {f,input}=await fixture(t),{q}=await activateReactions(f,input),first=await rollReaction(f,q,'pc',[1,1]),peer=await rollReaction(f,q,'pc2',[1,2]);
 const make=()=>createDiscordGroupReactionOutcomes({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false});
 let transport=make();t.after(()=>transport.close());const start=f.f.sent.length,channel=f.f.channel,fetch=channel.messages.fetch;
 channel.messages.fetch=async args=>{if(f.f.sent.slice(start).some(m=>m.id===args.message))throw new Error('Readback unavailable');return fetch(args);};
 await assert.rejects(transport.advance('c',first.r.id,f.options),/Readback unavailable/);
 const row=f.rules.inspectGroupReactionOwnerPublication('c',first.r.id,'outcome',f.options).row;assert.equal(row.status,'delivering');assert.ok(row.response.messageId);
 channel.messages.fetch=fetch;transport.close();f.restart();transport=make();
 assert.equal((await transport.reconcile('c',first.r.id,'outcome',f.options)).status,'delivered');assert.equal(f.f.sent.length,start+1);
 const extra=await f.f.guild.channels.fetch('private-pc2'),send=extra.send;extra.send=async body=>{await send(body);throw new Error('Lost response');};
 await assert.rejects(transport.advance('c',peer.r.id,f.options),/Lost response/);extra.send=send;
 assert.ok(f.rules.readGroupReactionEffect('c',peer.r.id));const held=f.rules.inspectGroupReactionOwnerPublication('c',peer.r.id,'outcome',f.options).row;assert.equal(held.status,'delivering');assert.equal(held.response,null);
 transport.close();f.restart();transport=make();
 await assert.rejects(transport.reconcile('c',peer.r.id,'outcome',f.options),/no resend/);await assert.rejects(transport.publish('c',peer.r.id,'outcome',f.options),/no resend/);assert.equal(f.f.sent.length,start+2);
 assert.deepEqual(f.rules.inspectGroupReactionOwnerPublication('c',peer.r.id,'outcome',f.options).row,held);
});
test('default native root routes independent reaction buttons through the shared scene queue and completes the bound cohort',async t=>{
 const packets=[],failureText='The air presses in like a wall of stalled traffic.',successText='The pressure breaks around you like water around a stone.';
 const {f,input}=await fixture(t,[1,2],LANES,{generate:async p=>{
  if(p.context.purpose==='post_reaction_consequence'){packets.push(p);return {text:p.context.outcome.success?successText:failureText,materialClaims:[]};}
  return {text:'A tall figure waits beside the door.'};
 }}),{q,trigger}=await activateReactions(f,input),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),temp=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false});
 const n=await temp.publish('c',r.id,f.options);temp.close();
 const listeners=f.f.client.listenerCount('interactionCreate'),pool=f.rules.fear.readPool('c');
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,key)&&key!=='close')f.f.repository[key]=value;
 let draws=0;f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>[1,2,1,1][draws++];f.restart();
 assert.equal(f.f.client.listenerCount('interactionCreate'),listeners);
 function event(r,n,id,user=r.ownerUserId){
  const e=reactionEvent(f,r,n,id);e.user={id:user,bot:false};e.isChatInputCommand=()=>false;e.deferReply=async body=>{e.deferred=true;e.ephemeral=true;f.f.replies.push({defer:body});};e.editReply=async body=>{e.replied=true;f.f.replies.push(body);};e.reply=async body=>f.f.replies.push(body);return e;
 }
 const emit=async e=>{f.f.client.emit('interactionCreate',e);await f.f.root.drain();};
 const foreign=event(r,n,'foreign-group-click','u2');await emit(foreign);
 assert.equal(draws,0);assert.equal(f.rules.readGroupReactionRollResult('c',r.id),null);assert.doesNotMatch(f.f.replies.at(-1).content,/Hope die|Difficulty/);
 f.f.errors.length=0;
 const first=event(r,n,'root-group-first');await emit(first);assert.deepEqual(f.f.errors,[]);
 assert.equal(draws,2);assert.equal(f.rules.readGroupReactionEffect('c',r.id).condition.condition,'Movement limited');
 const peerRef='group-reaction-roll:'+createHash('sha256').update(JSON.stringify([q,'pc2'])).digest('hex'),peer=f.rules.readGroupReactionRollRequest('c',peerRef),delivery=f.rules.readGroupReactionRollDelivery('c',peer.noticeRef);
 assert.equal(f.rules.readGroupReactionRollResult('c',peerRef),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 assert.equal(packets.length,1);assert.equal(packets[0].context.committedEffect.condition.name,'Movement limited');assert.equal(f.f.sent.filter(m=>m.content===failureText&&m.channelId==='private').length,1);assert.equal(f.f.sent.filter(m=>m.content===failureText&&m.channelId==='private-pc2').length,0);
 const sent=f.f.sent.length;await emit(first);assert.equal(draws,2);assert.equal(f.f.sent.length,sent);
 const second=event(peer,delivery,'root-group-second');await emit(second);
 assert.deepEqual(f.f.errors,[]);assert.equal(draws,4);assert.equal(f.rules.readGroupReactionRollResult('c',peerRef).critical,true);assert.equal(f.rules.readGroupReactionCompletion('c',q).actionAfter.status,'resolved');
 assert.equal(packets.length,2);assert.equal(packets[1].context.committedEffect.condition,null);assert.equal(f.f.sent.filter(m=>m.content===successText&&m.channelId==='private-pc2').length,1);
 for(const p of packets){assert.equal(p.context.visibility,'recipients');assert.ok(!p.tools?.length);assert.ok(p.materialProtocol);assert.doesNotMatch(JSON.stringify(p.context),/PRIVATE_NPC|group-reaction-roll:|gm-source:|pc2|u2/);}
 for(const ref of [r.id,peerRef]){const source=f.rules.readGroupReactionOwnerSource('c',ref).sourceRef,turn=f.turns.inspectNative('c',source);assert.equal(turn.status,'published');assert.equal(turn.data.draft.audience.recipients.length,1);assert.equal(turn.data.draft.receiptDependencies[0].receiptRef,'reaction-narration:'+ref);}
 assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.equal(f.rules.readSpotlightCount('c',trigger.encounterId,'saint').count,1);
 assert.ok(f.f.sent.some(m=>m.channelId==='private'&&m.content.includes('movement limit')));assert.ok(f.f.sent.some(m=>m.channelId==='private-pc2'&&m.content.includes('Critical success')));
 assert.ok(f.f.replies.filter(r=>r.content).every(r=>!r.content.includes(q)));assert.ok(!f.f.replies.find(v=>v.content?.includes(r.id))?.content.includes(peerRef));
 f.restart();const count=f.f.sent.length;await emit(second);assert.equal(draws,4);assert.equal(f.f.sent.length,count);assert.equal(packets.length,2);
});
test('autonomous post-roll GM selects only a qualified native group move, then private owner controls finish it',async t=>{
 let proposal,generated=0,gmCalls=0,draws=0,preCalls=0,selected;
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Other Owner',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6},gm_private:'PEER_PRIVATE_CANARY'}};
 const f=await nativeFeatureUseFixture(t,{extraPc,additionalNpcs:[{actorId:'saint',profileRef:LANES.slice(0,LANES.lastIndexOf(':'))}],pairwiseRanges:[{first:'pc',second:'saint',band:'Close'},{first:'pc2',second:'saint',band:'Far'},{first:'pc2',second:'npc',band:'Close'}],generate:async p=>{
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='fear_arbitration'){preCalls++;return {text:'{"npcId":null}'};}
  if(p.context.purpose==='post_roll_gm_move'){
   gmCalls++;assert.equal(p.context.visibility,'gm_private');assert.equal(p.context.group_reactions?.length,1);assert.equal(p.context.group_reactions[0].feature,LANES);assert.equal(p.context.group_reactions[0].targetCount,2);assert.ok(!JSON.stringify(p.context).includes('PEER_PRIVATE_CANARY'));
   selected=p.context.group_reactions[0].move;assert.ok(p.context.options.includes(selected));return {text:JSON.stringify({move:selected})};
  }
  if(p.context.purpose==='post_roll_consequence')throw new Error('Group result cannot use ordinary narration');
  if(p.context.purpose==='post_reaction_consequence')return {text:'The pressure hangs in the air.',materialClaims:[]};
  if(!proposal)return {text:'A tall figure waits beside the door.'};
  if(!generated++)return {toolCalls:[{id:'prepare',name:'action_propose',arguments:proposal}]};
  return {text:'The figure turns toward you. The attempt remains unresolved.'};
 }});
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,key)&&key!=='close')f.f.repository[key]=value;
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['saint']}));
 for(const actorId of ['pc','pc2'])f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'auto-access-'+actorId,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',actorId,availability:'available',expectedRevision:0},f.options);
 const source=await f.authoredSource('pc','I cast Jinx on the figure.'),origin=f.options.sourceAuthority.eventForReference(source.id),msg={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>[1,2,1,1,1,2][draws++];f.restart();
 proposal={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'feature.prepare',parameters:{...f.locator,target_ref:f.rules.describeTargets(source,f.options).targets[0].target_ref}}};
 f.f.client.emit('messageCreate',msg);await f.f.root.drain();assert.deepEqual(f.f.errors,[]);
 const q=f.turns.inspectNative('c',source.id).data.draft.receiptDependencies.find(d=>d.receiptRef.startsWith('feature-preparation:')).receiptRef.slice('feature-preparation:'.length);
 const emit=async e=>{f.f.client.emit('interactionCreate',e);await f.f.root.drain();};
 function event(id,customId,message,user='u',channelId='private'){
  const now=Date.now();message.createdTimestamp=now-1000;message.editedTimestamp=null;
  const e={id,client:f.f.client,guildId:'c',channelId,user:{id:user,bot:false},createdTimestamp:now,customId,message,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{e.deferred=true;e.ephemeral=true;},editReply:async body=>{e.replied=true;f.f.replies.push(body);},reply:async body=>f.f.replies.push(body)};return e;
 }
 const rollNotice=f.f.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2roll:'+q))),original=event('auto-group-trigger','vk2roll:'+q,rollNotice);
 await emit(original);assert.deepEqual(f.f.errors,[]);assert.equal(draws,2);assert.equal(gmCalls,1);assert.ok(preCalls<=1);
 const trigger=f.rules.readActiveGroupReactionTrigger('c',q),paid=f.rules.readGroupReactionActivation('c',q);
 assert.ok(trigger);assert.equal(paid.status,'committed');assert.equal(paid.notices.length,2);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 const plan=f.rules.readGroupReactionPlan('c',trigger.request.planRef);assert.equal(plan.request.feature,LANES);assert.deepEqual(plan.request.targetActorIds,['pc','pc2']);
 const before=f.rules.fear.readPool('c');
 const refs=['pc','pc2'].map(a=>'group-reaction-roll:'+createHash('sha256').update(JSON.stringify([q,a])).digest('hex'));
 f.restart();
 for(const [index,ref] of refs.entries()){
  const r=f.rules.readGroupReactionRollRequest('c',ref),n=f.rules.readGroupReactionRollDelivery('c',r.noticeRef),m=f.f.sent.find(v=>v.id===n.messageId);
  await emit(event('auto-child-'+index,'vk2react:'+ref,m,r.ownerUserId,r.channelId));assert.deepEqual(f.f.errors,[]);
  assert.equal(draws,4+index*2);assert.equal(gmCalls,1);
 }
 assert.equal(f.rules.readGroupReactionCompletion('c',q).actionAfter.status,'resolved');assert.deepEqual(f.rules.fear.readPool('c'),before);assert.equal(f.rules.readSpotlightCount('c',trigger.encounterId,'saint').count,1);
 assert.ok(f.f.replies.every(v=>!v.content?.includes('PEER_PRIVATE_CANARY')));assert.ok(!f.f.replies.find(v=>v.content?.includes(refs[0]))?.content.includes(refs[1]));
});
test('root reaction recovery resumes a known result send without dice or peer disclosure and completes parent',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH),{q}=await activateReactions(f,input),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),transport=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false}),n=await transport.publish('c',r.id,f.options);transport.close();
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,key)&&key!=='close')f.f.repository[key]=value;
 let draws=0;f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>[1,2][draws++];f.restart();
 const make=e=>{e.deferReply=async()=>{e.deferred=true;e.ephemeral=true;};e.editReply=async body=>{e.replied=true;f.f.replies.push(body);};e.reply=async body=>f.f.replies.push(body);return e;},emit=async e=>{f.f.client.emit('interactionCreate',e);await f.f.root.drain();};
 const fetch=f.f.channel.messages.fetch;
 f.f.channel.messages.fetch=async args=>{if(f.f.sent.some(m=>m.id===args.message&&m.content.startsWith('Reaction Roll: Hope die')))throw new Error('Outcome readback interrupted');return fetch(args);};
 const e=make(reactionEvent(f,r,n,'root-interrupted-outcome'));await emit(e);assert.equal(draws,2);
 const effect=f.rules.readGroupReactionEffect('c',r.id),row=f.rules.inspectGroupReactionOwnerPublication('c',r.id,'outcome',f.options).row;
 assert.equal(row.status,'delivering');assert.ok(row.response.messageId);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.ok(f.f.errors.some(v=>v.message==='Outcome readback interrupted'));
 f.f.channel.messages.fetch=fetch;f.f.errors.length=0;f.restart();
 const recover=user=>make({id:'root-reaction-recover-'+user,client:f.f.client,guildId:'c',channelId:user==='u'?'private':'private-pc2',user:{id:user,bot:false},createdTimestamp:Date.now(),commandName:'vc-roll',isButton:()=>false,isChatInputCommand:()=>true,options:{getSubcommand:()=> 'reconcile',getString:()=>r.id}});
 const sent=f.f.sent.length;await emit(recover('u2'));assert.equal(f.f.sent.length,sent);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.doesNotMatch(f.f.replies.at(-1).content,/Hope die|Difficulty/);
 f.f.errors.length=0;await emit(recover('u'));assert.deepEqual(f.f.errors,[]);
 assert.equal(draws,2);assert.equal(f.f.sent.length,sent);assert.deepEqual(f.rules.readGroupReactionEffect('c',r.id),effect);assert.equal(f.rules.readGroupReactionCompletion('c',q).actionAfter.status,'resolved');assert.match(f.f.replies.at(-1).content,/No dice were redrawn/);
});

test('root reaction choice automatically presents death controls and resolved allocation finishes the parent',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH,{stressMarked:6,hpMarked:5}),{q}=await activateReactions(f,input),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),temp=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false}),n=await temp.publish('c',r.id,f.options);temp.close();
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,key)&&key!=='close')f.f.repository[key]=value;
 let draws=0;f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>[9,5,10,2][draws++];f.restart();
 let seq=0;
 function event(customId,msg){const now=Date.now();msg.createdTimestamp=now-1000;msg.editedTimestamp=null;
  const e={id:'root-reaction-death-'+(++seq),client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:now,customId,message:msg,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{e.deferred=true;e.ephemeral=true;},editReply:async body=>{e.replied=true;f.f.replies.push(body);},reply:async body=>f.f.replies.push(body)};return e;}
 async function emit(e){f.f.client.emit('interactionCreate',e);await f.f.root.drain();assert.deepEqual(f.f.errors,[]);}
 async function choose(label){const msg=f.f.sent.at(-1),button=msg.components.flatMap(row=>row.components).find(b=>b.label===label);assert.ok(button,label);assert.equal(msg.channelId,'private');await emit(event(button.custom_id,msg));}
 await emit(event('vk2react:'+r.id,f.f.sent.find(m=>m.id===n.messageId)));assert.equal(draws,2);assert.equal(f.rules.readGroupReactionEffect('c',r.id),null);
 await choose('Mark 1 Stress');const effect=f.rules.readGroupReactionEffect('c',r.id);assert.equal(effect.after.defenses.hp.current,6);assert.equal(effect.condition,null);assert.ok(effect.deathRequestRef);
 assert.match(f.f.sent.at(-1).content,/Your death move is your choice/);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(draws,2);
 await choose('I reviewed these risks');await choose('Risk It All');assert.equal(draws,4);assert.equal(f.rules.readIncomingDeathOutcome('c',effect.id).status,'awaiting_allocation');assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 await choose('Clear 6 HP, 4 Stress');assert.equal(draws,4);assert.equal(f.rules.readIncomingDeathOutcome('c',effect.id).status,'resolved');assert.equal(f.rules.readGroupReactionCompletion('c',q).actionAfter.status,'resolved');assert.ok(f.rules.readGroupReactionCompletion('c',q).children[0].deathHash);
});
// P0-02-K: a lethal reaction is narrated once when it lands; the death move stays the owner's.
test('lethal reaction narration shows the brink without deciding the death move',async t=>{
 const packets=[];
 const {f,input}=await fixture(t,[1,2],FLASH,{stressMarked:6,hpMarked:5,generate:async p=>{if(p.context.purpose==='post_reaction_consequence'){packets.push(p);const d=p.context.committedReceipts.find(v=>v.effect==='hp_marked');return {text:'The flash takes your last strength; the floor rushes up.',materialClaims:[{segment:0,kind:'mechanical_result',excerpt:'The flash takes your last strength;',receipt:d}]};}return {text:'A tall figure waits beside the door.'};}}),{q}=await activateReactions(f,input),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),temp=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false}),n=await temp.publish('c',r.id,f.options);temp.close();
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,key)&&key!=='close')f.f.repository[key]=value;
 let draws=0;f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>[9,5,10,2][draws++];f.restart();
 let seq=0;
 function event(customId,msg){const now=Date.now();msg.createdTimestamp=now-1000;msg.editedTimestamp=null;
  const e={id:'root-reaction-death-'+(++seq),client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:now,customId,message:msg,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{e.deferred=true;e.ephemeral=true;},editReply:async body=>{e.replied=true;f.f.replies.push(body);},reply:async body=>f.f.replies.push(body)};return e;}
 async function emit(e){f.f.client.emit('interactionCreate',e);await f.f.root.drain();assert.deepEqual(f.f.errors,[]);}
 async function choose(label){const msg=f.f.sent.at(-1),button=msg.components.flatMap(row=>row.components).find(b=>b.label===label);assert.ok(button,label);assert.equal(msg.channelId,'private');await emit(event(button.custom_id,msg));}
 await emit(event('vk2react:'+r.id,f.f.sent.find(m=>m.id===n.messageId)));assert.equal(draws,2);assert.equal(f.rules.readGroupReactionEffect('c',r.id),null);
 await choose('Mark 1 Stress');const effect=f.rules.readGroupReactionEffect('c',r.id);assert.equal(effect.after.defenses.hp.current,6);assert.equal(effect.condition,null);assert.ok(effect.deathRequestRef);
 assert.match(f.f.sent.at(-1).content,/Your death move is your choice/);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(draws,2);
 await choose('I reviewed these risks');await choose('Risk It All');assert.equal(draws,4);assert.equal(f.rules.readIncomingDeathOutcome('c',effect.id).status,'awaiting_allocation');assert.equal(packets.length,1,'narrated once, when the lethal reaction landed');assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 await choose('Clear 6 HP, 4 Stress');assert.equal(draws,4);assert.equal(f.rules.readIncomingDeathOutcome('c',effect.id).status,'resolved');assert.equal(f.rules.readGroupReactionCompletion('c',q).actionAfter.status,'resolved');assert.ok(f.rules.readGroupReactionCompletion('c',q).children[0].deathHash);
 assert.equal(packets.length,1,'no second narration after the death move');const c=packets[0].context;assert.equal(c.deathChoicePending,true);assert.equal(c.visibility,'recipients');assert.match(packets[0].instructions,/never decide whether they die/);
 assert.ok(c.committedReceipts.some(v=>v.effect==='hp_marked'&&v.resource==='hp'));
 assert.equal(f.f.sent.filter(m=>m.channelId==='private'&&m.content==='The flash takes your last strength; the floor rushes up.').length,1,'cited lethal HP mark publishes without repair');
});
for(const mode of ['fresh repair','cold valid','cold invalid'])test('reaction narration '+mode+' preserves native results and private publication',async t=>{
 const calls=[],bad='You choose to surrender.',good='A white flash bleaches the edges of the room.';
 const {f,input}=await fixture(t,[1,2],FLASH,{generate:async p=>{
  if(p.context.purpose==='post_reaction_consequence'){
   calls.push(p);
   return mode==='cold valid'||p.context.repair?{text:good,materialClaims:[]}:{text:bad,materialClaims:[{segment:0,kind:'pc_agency',excerpt:bad,receipt:null}]};
  }
  return {text:'A tall figure waits beside the door.'};
 }}),{q}=await activateReactions(f,input),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),transport=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false}),n=await transport.publish('c',r.id,f.options);transport.close();
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,key)&&key!=='close')f.f.repository[key]=value;
 let draws=0;f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>[1,2][draws++];f.restart();
 const make=e=>{e.deferReply=async()=>{e.deferred=true;e.ephemeral=true;};e.editReply=async body=>{e.replied=true;f.f.replies.push(body);};e.reply=async body=>f.f.replies.push(body);return e;},emit=async e=>{f.f.client.emit('interactionCreate',e);await f.f.root.drain();};
 const first=make(reactionEvent(f,r,n,'root-reaction-prose-fault')),sourceRef='source:'+createHash('sha256').update(JSON.stringify(['c',first.id,'pc'])).digest('hex'),fetch=f.f.guild.channels.fetch;
 if(mode!=='fresh repair')f.f.guild.channels.fetch=async (...args)=>{if(f.turns.inspectNative('c',sourceRef)?.status==='draft_saved'&&!f.turns.inspectNative('c',sourceRef)?.data.review)throw new Error('Narration route interrupted');return fetch(...args);};
 await emit(first);assert.equal(draws,2);assert.equal(f.rules.readGroupReactionCompletion('c',q).actionAfter.status,'resolved');
 if(mode==='fresh repair'){assert.deepEqual(f.f.errors,[]);assert.equal(calls.length,2);assert.ok(calls[1].context.repair);assert.equal(f.turns.inspectNative('c',sourceRef).status,'published');assert.equal(f.f.sent.filter(m=>m.content===good&&m.channelId==='private').length,1);assert.ok(!f.f.sent.some(m=>m.content===bad));return;}
 assert.equal(calls.length,1);
 assert.equal(f.turns.inspectNative('c',sourceRef).status,'draft_saved');assert.ok(f.f.errors.some(v=>v.stage==='native_group_reaction_narration'));assert.ok(!f.f.sent.some(m=>m.content===bad));
 f.f.guild.channels.fetch=fetch;f.f.errors.length=0;f.restart();
 const recover=make({id:'root-prose-reconcile',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:Date.now(),commandName:'vc-roll',isButton:()=>false,isChatInputCommand:()=>true,options:{getSubcommand:()=> 'reconcile',getString:()=>r.id}});
 await emit(recover);assert.deepEqual(f.f.errors,[]);assert.equal(draws,2);
 // Cold recovery revalidates the saved material, never repeats inference or starts a repair call.
 assert.equal(calls.length,1);const turn=f.turns.inspectNative('c',sourceRef);assert.equal(turn.status,'published');
 assert.equal(turn.data.authorization.kind,mode==='cold valid'?'narrative':'system_notice');
 assert.equal(f.f.sent.filter(m=>m.content===good&&m.channelId==='private').length,mode==='cold valid'?1:0);assert.ok(!f.f.sent.some(m=>m.content===bad));
 const sent=f.f.sent.length;f.restart();await emit({...recover,id:'root-prose-reconcile-again',deferred:false,replied:false});assert.equal(draws,2);assert.equal(calls.length,1);assert.equal(f.f.sent.length,sent);
});

function noRollTerms(f,source,actorId){
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 return {campaignId:'c',sceneId:'s',actorId,sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'resolved_no_roll'};
}
test('native movement requires complete current range adjudication and honors reaction movement limits',async t=>{
 const {f,input,file}=await fixture(t),{q,trigger}=await activateReactions(f,input);
 const first=await rollReaction(f,q,'pc',[1,1]),peer=await rollReaction(f,q,'pc2',[1,2]);
 f.rules.settleGroupReactionEffect(effectInput(first.r),f.options);
 f.rules.settleGroupReactionEffect(effectInput(peer.r),f.options);
 f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options);
 const source=await f.authoredSource('pc2','I move a short distance to the nearby cover.'),base=noRollTerms(f,source,'pc2');
 const ranges=['npc','saint'].map(npcId=>({npcId,band:'Close',expectedRangeHash:createHash('sha256').update(JSON.stringify(f.rules.inspectEncounterRange('c','s','pc2',npcId,f.options))).digest('hex')}));
 const request={...base,distance:'Very Close',updates:ranges};
 const before=readFileSync(file),life=f.rules.readPcLife('c','pc2'),other=f.rules.inspectEncounterRange('c','s','pc','saint',f.options);
 assert.throws(()=>f.rules.commitNativePcMovement({...request,distance:'Close'},f.options),/NATIVE_MOVEMENT_LIMIT_VERY_CLOSE/);
 assert.throws(()=>f.rules.commitNativePcMovement({...request,updates:ranges.slice(0,1)},f.options),/complete current NPC-relative/);
 assert.throws(()=>f.rules.commitNativePcMovement({...request,updates:ranges.map(u=>({...u,expectedRangeHash:'b'.repeat(64)}))},f.options),/range revision changed/);
 assert.throws(()=>f.rules.commitNativePcMovement({...request,actorId:'pc'},f.options),/owner declaration/);
 assert.throws(()=>f.rules.commitNativePcMovement({...request,resolution:'success'},f.options),/no-roll adjudication/);
 assert.deepEqual(readFileSync(file),before);
 const preview=f.rules.previewNativePcMovement(request,f.options);
 assert.equal(preview.effectsCommitted,false);assert.deepEqual(readFileSync(file),before);
 assert.throws(()=>f.rules.commitNativePcMovement(request,{...f.options,check(){if(f.rules.inspectEncounterRange('c','s','pc2','saint',f.options).movementRef)throw Error('revoked');}}),/revoked/);
 assert.deepEqual(readFileSync(file),before);
 const receipt=f.rules.commitNativePcMovement(request,f.options);
 assert.equal(receipt.effectsCommitted,true);assert.equal(receipt.after.length,2);assert.equal(receipt.publicationAuthority,false);
 assert.deepEqual(f.rules.readPcLife('c','pc2'),life);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','saint',f.options),other);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc2','saint',f.options).band,'Close');
 assert.throws(()=>f.rules.inspectEncounterAttackAccess('c','s','saint','pc2',f.options),/directional native attack access/);
 f.restart();assert.deepEqual(f.rules.commitNativePcMovement(request,f.options),receipt);
 const afterSource=await f.authoredSource('pc2','I run farther down the corridor.'),later=noRollTerms(f,afterSource,'pc2');
 const longMove={...later,distance:'Close',updates:ranges.map(u=>({...u,expectedRangeHash:createHash('sha256').update(JSON.stringify(f.rules.inspectEncounterRange('c','s','pc2',u.npcId,f.options))).digest('hex')}))};
 assert.throws(()=>f.rules.commitNativePcMovement(longMove,f.options),/NATIVE_MOVEMENT_LIMIT_VERY_CLOSE/);
 const db=new DatabaseSync(file);try{advanceNativeSpotlight(db,'c','s',trigger.encounterId,'saint');}finally{db.close();}
 assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc2').conditions[0].status,'expired');
 assert.equal(f.rules.commitNativePcMovement(longMove,f.options).effectsCommitted,true);
 assert.deepEqual(f.rules.commitNativePcMovement(request,f.options),receipt);
});
test('native no-roll condition recovery clears only the qualified owner condition after parent settlement',async t=>{
 const {f,input,file}=await fixture(t,[1,2],FLASH),{q}=await activateReactions(f,input),{r}=await rollReaction(f,q,'pc',[1,2]);
 const effect=f.rules.settleGroupReactionEffect(effectInput(r),f.options);
 const source=await f.authoredSource('pc','I steady myself behind the wall and recover my bearings.'),request={...noRollTerms(f,source,'pc'),conditionRef:effect.condition.id};
 assert.throws(()=>f.rules.commitNativePcConditionClear(request,f.options),/clearable reaction condition/);
 f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options);
 const bad=await f.authoredSource('pc2','I recover my bearings.'),other={...noRollTerms(f,bad,'pc2'),conditionRef:effect.condition.id};
 const before=readFileSync(file),life=f.rules.readPcLife('c','pc');
 assert.throws(()=>f.rules.commitNativePcConditionClear(other,f.options),/clearable reaction condition/);
 assert.throws(()=>f.rules.commitNativePcConditionClear({...request,conditionRef:'fake'},f.options),/clearable reaction condition/);
 assert.throws(()=>f.rules.commitNativePcConditionClear(request,{...f.options,check(){if(f.rules.readNativePcReactionConditionWindow('c','pc').conditions[0].status==='cleared')throw Error('revoked');}}),/revoked/);
 assert.deepEqual(readFileSync(file),before);
 const receipt=f.rules.commitNativePcConditionClear(request,f.options);
 assert.equal(receipt.effectsCommitted,true);assert.equal(receipt.publicationAuthority,false);
 const cleared=f.rules.readNativePcReactionConditionWindow('c','pc').conditions[0];assert.equal(cleared.status,'cleared');assert.equal(cleared.clearRef,receipt.id);
 assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.readGroupReactionEffect('c',r.id),effect);
 f.restart();assert.deepEqual(f.rules.commitNativePcConditionClear(request,f.options),receipt);
 const second=await f.authoredSource('pc','I recover again.'),next={...noRollTerms(f,second,'pc'),conditionRef:effect.condition.id};
 assert.throws(()=>f.rules.commitNativePcConditionClear(next,f.options),/already cleared/);
 assert.deepEqual(f.rules.readNativePcReactionConditionWindow('c','pc').conditions[0],cleared);
});

test('default root resolves delivered owner condition recovery via generic action and receipt-bound narration',async t=>{
 const {f,input}=await fixture(t,[1,2],FLASH),{q}=await activateReactions(f,input),{r}=await rollReaction(f,q,'pc',[1,2]);
 const effect=f.rules.settleGroupReactionEffect(effectInput(r),f.options);
 f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options);
 const source=await f.authoredSource('pc','I recover my bearings and steady myself in safety.');
 const {createNativeNoRollAuthority}=await import('../../src/v2/native-no-roll-authority.js');
 const native=()=>createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 assert.equal(native().context(source).operations.some(v=>v.action.kind==='condition.clear_no_roll'),false);
 const delivery=createDiscordGroupReactionOutcomes({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false});
 try{await delivery.advance('c',r.id,f.options);}finally{delivery.close();}
 const option=native().context(source).operations.find(v=>v.action.kind==='condition.clear_no_roll');assert.ok(option);assert.equal(option.action.parameters.condition_ref,effect.condition.id);
 const calls=[];let receipt;const before=f.rules.readPcLife('c','pc');
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,key)&&key!=='close')f.f.repository[key]=value;
 f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.provider={async generate(p){
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  calls.push(p);
  if(p.context.purpose==='native_intent_adjudication'){
   const selected=p.context.options.find(v=>v.kind==='condition.clear_no_roll');assert.ok(selected);
   assert.doesNotMatch(JSON.stringify(selected),/PRIVATE_NPC|group-reaction-roll:/);
   return {text:JSON.stringify({decision:'resolve',option:selected.index,declaration:source.text,distance:null,bands:[]})};
  }
  receipt=p.context.native_intent_resolution.receipt;assert.equal(receipt.operation,'condition_recovery');assert.equal(receipt.condition,'Vulnerable');
  const text='The blinding disorientation subsides; you are no longer Vulnerable.';
  return {text,materialClaims:[{segment:0,kind:'mechanical_result',excerpt:text,receipt:{ref:receipt.receipt_ref,effect:'condition_cleared',resource:'Vulnerable',amount:1}}]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id),message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 f.f.client.emit('messageCreate',message);await f.f.root.drain();assert.deepEqual(f.f.errors,[]);assert.equal(calls.length,2);
 const turn=f.turns.inspectNative('c',source.id),cleared=f.rules.readNativePcReactionConditionWindow('c','pc').conditions[0];
 assert.equal(cleared.status,'cleared');assert.equal(cleared.clearRef,receipt.receipt_ref);assert.equal(turn.data.authorization.kind,'narrative');assert.equal(turn.data.draft.receiptDependencies[0].receiptRef,receipt.receipt_ref);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.readGroupReactionEffect('c',r.id),effect);
 const sent=f.f.sent.length;f.restart();f.f.client.emit('messageCreate',message);await f.f.root.drain();assert.equal(calls.length,2);assert.equal(f.f.sent.length,sent);
 assert.deepEqual(native().propose(source,option),receipt);
});

test('P0-02-N default reaction runtime publishes a witnessed paragraph without private outcome leakage',async t=>{
 const {ChannelType,PermissionFlagsBits:P,PermissionsBitField}=await import('discord.js');
 const quote='Mira stands directly in your line of sight.',visible='Mira is caught in the wall of pressure.',privateText='The pressure surrounds you.',packets=[];let peerLook=false;
 const {f,input}=await fixture(t,[1,2],LANES,{generate:async p=>{
  if(p.context.purpose==='post_reaction_consequence')return {text:privateText+'\n\n'+visible,materialClaims:[]};
  if(p.context.purpose==='native_witnessed_narration'){packets.push(p);return {text:JSON.stringify({paragraph:1,witnesses:[{observerActorId:'pc2',sourceRef:p.context.observers[0].sourceRef,quote}]})};}
  return {text:'A tall figure waits beside the door.'+(peerLook?'\n\n'+quote:'')};
 }});
 peerLook=true;await f.observeExtraPc();peerLook=false;
 const party={id:'party',guildId:'c',type:ChannelType.GuildText,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages]),messages:{fetch:async({message})=>f.f.sent.find(m=>m.id===message&&m.channelId==='party')},send:async body=>{const m={...structuredClone(body),id:'notice-'+(f.f.sent.length+1),guildId:'c',channelId:'party',author:{id:'bot',bot:true},webhookId:null,system:false};f.f.sent.push(m);return m;}};
 const fetch=f.f.guild.channels.fetch;f.f.guild.channels.fetch=async(id,...args)=>id==='party'?party:fetch(id,...args);
 f.f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'party-setup-N',records:[{kind:'channel',expectedRevision:null,data:{id:'party',campaignId:'c',sceneId:'s',kind:'party',permissionsVerified:true,recipientIds:['u','u2'],writerIds:['u','u2']}}]},{check(){}});
 const {q}=await activateReactions(f,input),r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),temp=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false}),n=await temp.publish('c',r.id,f.options);temp.close();
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,key)&&key!=='close')f.f.repository[key]=value;
 let draws=0;f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>[1,2][draws++];f.restart();
 const e=reactionEvent(f,r,n,'root-witness-N');e.user={id:'u',bot:false};e.isChatInputCommand=()=>false;e.deferReply=async()=>{e.deferred=true;e.ephemeral=true;};e.editReply=async body=>{e.replied=true;f.f.replies.push(body);};e.reply=async body=>f.f.replies.push(body);
 f.f.client.emit('interactionCreate',e);await f.f.root.drain();
 assert.deepEqual(f.f.errors,[]);assert.equal(draws,2);assert.equal(packets.length,1);
 assert.deepEqual(f.f.sent.filter(m=>m.channelId==='party').map(m=>m.content),[visible]);assert.ok(f.f.sent.some(m=>m.channelId==='private'&&m.content.includes(privateText)));assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 const count=f.f.sent.length;f.f.client.emit('interactionCreate',e);await f.f.root.drain();assert.equal(f.f.sent.length,count);assert.equal(draws,2);
});
