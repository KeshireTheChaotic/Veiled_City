import test from 'node:test';
import assert from 'node:assert/strict';
import {openComponentDecisionStore} from '../../src/v2/component-decision-store.js';
import {createDiscordOwnerRollChoices} from '../../src/v2/discord-owner-roll-choices.js';
import {createOwnerRollController} from '../../src/v2/rules/owner-roll-controller.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {LANES} from '../../src/v2/rules/group-feature-rules.js';
import {createDiscordGroupReactionAnnouncements} from '../../src/v2/discord-group-reaction-announcements.js';
import {createDiscordGroupReactionRolls} from '../../src/v2/discord-group-reaction-rolls.js';
import {createNativeGmRollConsequence} from '../../src/v2/native-gm-roll-consequence.js';
async function fixture(t,faces=[12,1],over={}){
 const f=await nativeFeatureUseFixture(t,over),r=f.prepare({atomic:true}),decisions=openComponentDecisionStore(),seen=new WeakSet();t.after(()=>decisions.close());
 let draws=0,choices;
 function compose(){
  const options=f.options,notices=f.notices;
  choices=createDiscordOwnerRollChoices({client:f.f.client,sceneStore:f.f.root.sceneStore,sourceAuthority:options.sourceAuthority,rollStore:f.rules.rolls,preparation:f.preparation,notices,decisionStore:decisions,clock:()=>30000,wasObserved:e=>seen.has(e),rebindRequest:(source,request)=>f.rules.inspectFeatureUseBinding(source.campaign,request.id,options)});
  return createOwnerRollController({actionStore:f.rules,sourceAuthority:options.sourceAuthority,preparation:f.preparation,lifecycle:f.lifecycle,ownerInspector:f.ownerInspector,notices,choices,featureOptions:options,rng:()=>faces[draws++]});
 }
 let controller=compose();await controller.publish('c',r.request.id);f.f.sent.at(-1).createdTimestamp=10000;
 const event={id:'owner-choice',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:20000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'resolve',getString:()=>r.request.id}};
 seen.add(event);
 function pass(){const options=f.options,gm=options.gmSourceAuthority,source=gm.authenticate(gm.issueWorldFrame({campaignId:'c',sceneId:'s'}));return f.rules.recordGmRollPass(source,{campaignId:'c',requestRef:r.request.id},options);}
 return {f,r,event,get controller(){return controller;},get draws(){return draws;},pass,restart(){choices.close();f.restart();controller=compose();}};
}
test('observed owner choice drives the same native lifecycle through atomic successful consequence and cold replay',async t=>{
 const x=await fixture(t),{f,r}=x;
 assert.equal(f.f.client.listenerCount('interactionCreate')>0,true);
 const pass=x.pass();x.restart();assert.deepEqual(x.f.rules.inspectGmRollPass("c",r.request.id,x.f.options),pass);const result=await x.controller.resolve(x.event);
 assert.equal(result.status,'resolved');assert.equal(result.roll.hope,12);assert.equal(result.roll.fear,1);
 assert.equal(x.draws,2);assert.equal(f.rules.readHope('c','pc').hope,4);assert.equal(f.rules.read('c',r.request.id).status,'resolved');
 assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);
 x.restart();assert.deepEqual(await x.controller.resolve(x.event),result);assert.equal(x.draws,2);assert.equal(f.rules.readHope('c','pc').hope,4);
});
test('missing pre-roll GM arbitration and active Fear holds block entropy',async t=>{
 const x=await fixture(t);
 await assert.rejects(x.controller.resolve(x.event),/GM roll arbitration/);assert.equal(x.draws,0);
 x.f.rules.rolls.holdForFear('c',x.r.request.id,'fixture-interruption',{check(){}});
 await assert.rejects(x.controller.resolve(x.event),/Fear interruption/);assert.equal(x.draws,0);
 assert.equal(x.f.rules.readHope('c','pc').hope,3);
});
test('success with Fear applies the intrinsic effect but leaves GM consequence unresolved',async t=>{
 const x=await fixture(t,[5,12]);x.pass();const result=await x.controller.resolve(x.event);
 assert.equal(result.status,'awaiting_consequence');assert.equal(result.roll.duality,'Fear');assert.equal(result.resources.fearGain,1);
 assert.equal(x.f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);assert.equal(x.draws,2);
});

test('durable pre-roll pass requires native GM provenance and excludes a competing attack',async t=>{
 const x=await fixture(t),{f,r}=x,options=f.options,gm=options.gmSourceAuthority,c='c',q=r.request.id;
 assert.throws(()=>f.rules.recordGmRollPass(f.source,{campaignId:c,requestRef:q},options),/GM-private/);
 const attack=gm.authenticate(gm.issueFrame({campaignId:c,sceneId:'s',actorIds:['npc']}));
 const pass=x.pass();assert.equal(pass.kind,'native_gm_roll_pass');assert.deepEqual(x.pass(),pass);
 assert.throws(()=>f.rules.recordGmAttackDecision(attack,{campaignId:c,requestRef:q,npcId:'npc'},options),/already passed/);
 assert.equal(x.draws,0);assert.equal(f.rules.rolls.readDiceAttempt(c,q),null);
 const y=await fixture(t),other=y.f.options,g=other.gmSourceAuthority,attacker=g.authenticate(g.issueFrame({campaignId:c,sceneId:'s',actorIds:['npc']}));
 y.f.rules.recordGmAttackDecision(attacker,{campaignId:c,requestRef:y.r.request.id,npcId:'npc'},other);
 assert.throws(()=>y.pass(),/Pending native Fear arbitration/);assert.equal(y.draws,0);
});

test('native root routes the contextual roll button through private durable transport receipts exactly once',async t=>{
 const f=await nativeFeatureUseFixture(t),r=f.prepare({atomic:true});let draws=0;
 const event={id:'route-choice',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:20000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'resolve',getString:()=>r.request.id},deferReply:async body=>f.f.replies.push({defer:body}),editReply:async body=>f.f.replies.push(body)};
 const listeners=f.f.client.listenerCount('interactionCreate');
 let release,started;const hold=new Promise(resolve=>release=resolve),publicationStarted=new Promise(resolve=>started=resolve);t.after(()=>release());
 f.f.rootOptions.onDraft=async(_result,request)=>{if(request.messageId==='queued-narration'){started();await hold;}};
 f.f.rootOptions.nativeRollFactory=({wasObserved,decisionStore})=>{
  // The qualification fixture's canonical ports are rebound by restart.
  // Lazy construction also allows the SDK client to log in before notices.
  let choices,controller;
  function service(){if(!controller){
   const options=f.options,notices=f.notices;
   choices=createDiscordOwnerRollChoices({client:f.f.client,sceneStore:f.f.root.sceneStore,sourceAuthority:options.sourceAuthority,rollStore:f.rules.rolls,preparation:f.preparation,notices,decisionStore,clock:()=>30000,wasObserved,rebindRequest:(source,request)=>f.rules.inspectFeatureUseBinding(source.campaign,request.id,options)});
   controller=createOwnerRollController({actionStore:f.rules,sourceAuthority:options.sourceAuthority,preparation:f.preparation,lifecycle:f.lifecycle,ownerInspector:f.ownerInspector,notices,choices,featureOptions:options,rng:()=>[12,1][draws++]});
  }return controller;}
  return {controller:{publish:(...args)=>service().publish(...args),resolve:(...args)=>service().resolve(...args)},close(){choices?.close();}};
 };
 f.restart();assert.equal(f.f.client.listenerCount('interactionCreate'),listeners);
 await f.f.root.rolls.publish('c',r.request.id);f.f.sent.at(-1).createdTimestamp=10000;
 Object.assign(event,{isChatInputCommand:()=>false,isButton:()=>true,customId:'vk2roll:'+r.request.id,message:{id:f.f.sent.at(-1).id},options:undefined});
 const gm=f.options.gmSourceAuthority,source=gm.authenticate(gm.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 f.rules.recordGmRollPass(source,{campaignId:'c',requestRef:r.request.id},f.options);
 const message={id:'queued-narration',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'I watch the door.',webhookId:null,system:false},fetch=f.f.channel.messages.fetch;
 f.f.channel.messages.fetch=async q=>q.message===message.id?message:fetch(q);
 f.f.client.emit('messageCreate',message);await publicationStarted;
 f.f.client.emit('interactionCreate',event);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(draws,0);assert.equal(f.f.replies.length,1);assert.equal(f.f.replies[0].defer.flags,64);
 release();await f.f.root.drain();
 assert.deepEqual(f.f.errors,[]);assert.equal(draws,2);assert.equal(f.rules.readHope('c','pc').hope,4);
 assert.equal(f.f.replies.length,2);assert.equal(f.f.replies[0].defer.flags,64);assert.match(f.f.replies[1].content,/Hope die 12 \| Fear die 1/);assert.match(f.f.replies[1].content,/Native action resolved/);
 f.restart();f.f.client.emit('interactionCreate',event);await f.f.root.drain();
 assert.equal(f.f.replies.length,2);assert.equal(draws,2);assert.equal(f.rules.readHope('c','pc').hope,4);
 const foreign={...event,id:'foreign',user:{id:'other',bot:false},reply:async body=>f.f.replies.push(body)};
 f.f.client.emit('interactionCreate',foreign);await f.f.root.drain();
 assert.equal(draws,2);assert.equal(f.f.replies.length,3);assert.doesNotMatch(f.f.replies[2].content,/Hope die|Difficulty/);
});

test('code-owned native root completes default feature roll without an unavailable Fear interruption or extra inference',async t=>{
 let proposal=null,calls=0,arbitrations=0,draws=0;
 const f=await nativeFeatureUseFixture(t,{generate:async packet=>{
  if(packet.context.visibility==='gm_private'){arbitrations++;throw new Error('Unavailable interruption must not invoke inference');}
  if(!proposal)return {text:'A tall figure waits beside the door.'};
  // Default native intent adjudication runs first; a feature cast is not a movement/recovery operation.
  if(packet.context.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(calls++===0)return {toolCalls:[{id:'prepare',name:'action_propose',arguments:proposal}]};
  return {text:'The figure turns toward you. The attempt remains unresolved.'};
 }});
 // Historical validation uses the actual read-only legacy repository, rather
 // than empty condition arrays. The character fixture supplies identity only.
 const repository=f.f.repository;
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(repository,key)&&key!=='close')repository[key]=value;
 const source=await f.authoredSource('pc','I cast Jinx on the figure.');
 const event=f.options.sourceAuthority.eventForReference(source.id);
 const message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'I cast Jinx on the figure.',webhookId:null,system:false};
 f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>[12,1][draws++];f.f.rootOptions.clock=()=>30000;
 f.restart();
 assert.equal(f.f.root.r3.actions.supports('feature.prepare'),true);
 const currentTarget=f.rules.describeTargets(source,f.options).targets[0];
 proposal={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'feature.prepare',parameters:{...f.locator,target_ref:currentTarget.target_ref}}};
 const sentBefore=f.f.sent.length;
 f.f.client.emit('messageCreate',message);await f.f.root.drain();
 assert.deepEqual(f.f.errors,[]);
 assert.equal(f.f.sent.length,sentBefore+2);
 assert.match(f.f.sent.at(-1).content,/Difficulty/);
 assert.match(f.f.sent.at(-1).content,/Awaiting your choice/);
 const row=f.turns.inspectNative('c',source.id);
 const dep=row.data.draft.receiptDependencies.find(r=>r.receiptRef.startsWith('feature-preparation:'));
 const q=dep.receiptRef.slice('feature-preparation:'.length);
 assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');
 assert.equal(arbitrations,0);
 assert.equal(f.rules.inspectGmRollPass('c',q,f.options).status,'ready');assert.deepEqual(f.rules.fear.readPool('c'),{amount:5,reserved:0,available:5});
 const discovered=f.f.root.r3.actions.context(source).operations.find(o=>o.action.kind==='feature.prepare');
 assert.deepEqual(discovered.action.parameters,proposal.action.parameters);
 // Cold restart: original message replay neither republishes nor re-arbitrates.
 f.f.sent.at(-1).createdTimestamp=10000;
 f.restart();f.f.client.emit('messageCreate',message);await f.f.root.drain();
 assert.equal(arbitrations,0);assert.equal(f.f.sent.length,sentBefore+2);assert.equal(draws,0);
 assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);
 assert.equal(f.rules.readHope('c','pc').hope,3);
 const choice={id:'composed-choice',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:20000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'resolve',getString:()=>q},deferReply:async body=>f.f.replies.push({defer:body}),editReply:async body=>f.f.replies.push(body)};
 f.f.client.emit('interactionCreate',choice);await f.f.root.drain();
 assert.deepEqual(f.f.errors,[]);assert.equal(draws,2);
 assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.readHope('c','pc').hope,4);
 assert.match(f.f.replies.at(-1).content,/Hope die 12 \| Fear die 1/);
});
test('verified group completion recovers the original owner receipt without a new GM move, peer disclosure, or redrawn dice',async t=>{
 const x=await fixture(t,[1,2],{additionalNpcs:[{actorId:'saint',profileRef:LANES.slice(0,LANES.lastIndexOf(':'))}],pairwiseRanges:[{first:'pc',second:'saint',band:'Close'}]}),{f,r,event}=x,q=r.request.id;
 x.pass();const result=await x.controller.resolve(event);assert.equal(result.status,'awaiting_consequence');
 const b={id:event.id,campaignId:'c',requestRef:q,actorId:'pc',principal:'u',sceneId:'s',channelId:'private'},before=x.controller.recoverCommitted(b);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['saint']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'saint-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 const plan={campaignId:'c',id:'parent-recovery',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',feature:LANES,targetActorIds:['pc']};
 f.rules.prepareGroupReactionPlan(plan,f.options);
 const trigger=f.rules.bindGroupReactionTrigger({campaignId:'c',planRef:plan.id,requestRef:q,rollRef:result.rollRef,expectedActionRevision:f.rules.read('c',q).revision},f.options);
 const savedReceipt={processing:'committed',binding:b,receipt:before.receipt};
 const common={client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,authorities:f.options,turnStore:f.turns,sourceAuthority:f.options.sourceAuthority,decisionStore:{readCommand:()=>({record:{campaignId:'c',requestRef:q,interactionId:b.id}})},interactionReceipts:{read:()=>savedReceipt},provider:{generate(){throw new Error('No competing inference');}}};
 const arb=createNativeGmRollConsequence(common);
 assert.equal(await arb.settle('c',q,b.id,result),null);
 await createDiscordGroupReactionAnnouncements({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'}).activate({campaignId:'c',requestRef:q,triggerRef:trigger.id},f.options);
 const child=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),seen=new WeakSet(),transport=createDiscordGroupReactionRolls({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm',wasObserved:e=>seen.has(e)});
 t.after(()=>transport.close());const n=await transport.publish('c',child.id,f.options),message=f.f.sent.find(m=>m.id===n.messageId),now=Date.now();message.createdTimestamp=now-1000;message.editedTimestamp=null;
 const click={id:'reaction-terminal-parent',client:f.f.client,guildId:'c',channelId:child.channelId,user:{id:'u',bot:false},createdTimestamp:now,customId:'vk2react:'+child.id,message,isButton:()=>true};
 seen.add(click);let i=0;await transport.resolve(click,{...f.options,rng:()=>[1,1][i++]});
 f.rules.settleGroupReactionEffect({campaignId:'c',requestRef:child.id,choiceSourceRef:null,choiceSourceRevision:null},f.options);
 const terminal=f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options);
 assert.deepEqual(await arb.settle('c',q,b.id,result),{allActionConsequencesCommitted:true});
 assert.deepEqual(x.controller.recoverCommitted(b),before);
 assert.deepEqual(await x.controller.resolve(event),result);
 assert.equal(x.draws,2);assert.equal(i,2);
 x.restart();assert.deepEqual(f.rules.readGroupReactionCompletion('c',q),terminal);assert.deepEqual(x.controller.recoverCommitted(b),before);
 assert.throws(()=>x.controller.recoverCommitted({...b,principal:'other'}),/owner roll recovery/);
 assert.equal(f.rules.read('c',q).status,'resolved');
 assert.ok(!JSON.stringify(before).includes(child.id));assert.ok(!JSON.stringify(before).includes(terminal.id));
});
