import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {LANES,FLASH} from '../../src/v2/rules/group-feature-rules.js';
import {createDiscordGroupReactionAnnouncements} from '../../src/v2/discord-group-reaction-announcements.js';
import {createDiscordGroupReactionRolls} from '../../src/v2/discord-group-reaction-rolls.js';
async function fixture(t,faces=[1,2],feature=LANES){
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc,additionalNpcs:[{actorId:'saint',profileRef:feature.slice(0,feature.lastIndexOf(':'))}],pairwiseRanges:[{first:'pc',second:'saint',band:'Close'},{first:'pc2',second:'saint',band:'Far'},{first:'pc2',second:'npc',band:'Close'}]});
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
 const {f,input}=await fixture(t,[1,2],FLASH),q=input.requestRef,trigger=f.rules.bindGroupReactionTrigger(input,f.options);
 await createDiscordGroupReactionAnnouncements({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'}).activate({campaignId:'c',requestRef:q,triggerRef:trigger.id},f.options);
 const r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),transport=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:()=>false});
 t.after(()=>transport.close());
 const notice=await transport.publish('c',r.id,f.options),choice={interactionId:'reaction-entropy',campaignId:'c',requestRef:r.id,actorId:'pc',ownerUserId:'u',channelId:'private',noticeMessageId:notice.messageId},args={campaignId:'c',requestRef:r.id,interactionId:choice.interactionId};
 const pool=f.rules.fear.readPool('c'),life=f.rules.readPcLife('c','pc');let draws=0;
 assert.equal(f.rules.readGroupReactionRollResult('c',r.id),null);
 assert.throws(()=>f.rules.generateGroupReactionRoll(args,{...f.options,readChoice:()=>choice,rng(){draws++;return 99;}}),/die out of range/);
 assert.equal(draws,1);assert.equal(f.rules.readGroupReactionRollAttempt('c',r.id).status,'held');
 f.restart();assert.throws(()=>f.rules.generateGroupReactionRoll(args,{...f.options,readChoice:()=>choice,rng(){draws++;return 12;}}),/no reroll/);
 assert.equal(draws,1);assert.equal(f.rules.readGroupReactionRollResult('c',r.id),null);assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.deepEqual(f.rules.readPcLife('c','pc'),life);
});
