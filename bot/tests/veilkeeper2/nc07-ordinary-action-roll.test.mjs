import test from 'node:test';
import {createHash} from 'node:crypto';
import {PermissionsBitField} from 'discord.js';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {installInventory} from './helpers/nc06-source-fixtures.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
// Live run nc07-cc-live-07, turn 4: an archive scene with no encounter and no field gear offered no
// native option, so the GM asked for a player-reported Knowledge roll. SRD 2.0 pp. 47-48: an Action
// Roll is Duality Dice + trait vs the GM's Difficulty; p. 49: an Experience costs 1 Hope when used.
const declaration='I lift the brass weight and read the filing marks before the attendant turns back. I\'ll roll Knowledge for it and use my Archivist experience.';
const stakes='Success: you read the night-request filing marks unseen. Failure: the attendant turns while the weight is raised.';
async function archiveScene(t,{faces=[3,9],party=false}={}){
 const f=await nativeFeatureUseFixture(t,{deferEncounter:true}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);return id==='pc'?{...pc,data:{...pc.data,traits:{...pc.data.traits,Knowledge:1},experiences:[{name:'Archivist',modifier:2}]}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 assert.equal(f.rules.readEncounter('c','s',f.options),null);
 const source=party?null:await f.authoredSource('pc',declaration),event=party?{messageId:'party-declaration'}:f.options.sourceAuthority.eventForReference(source.id);
 const state={draws:0,intents:0,outcome:null,narrations:[],intentInstructions:[],drafts:[]};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[state.draws++];
 root.rootOptions.onDraft=turn=>{state.drafts.push(turn);};
 root.rootOptions.provider={async generate(p){
  const purpose=p.context.purpose;
  if(purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(purpose==='native_intent_adjudication'){
   state.intents++;state.intentInstructions.push(p.instructions);
   const kinds=p.context.options.map(v=>v.kind),option=p.context.options.find(v=>v.kind==='action.roll_ordinary');
   assert.deepEqual(kinds,['action.roll_ordinary']);assert.deepEqual(option.parameters,{});
   const experience=p.context.experiences.findIndex(v=>v.name==='Archivist');assert.ok(experience>=0);
   const gm=state.oddsNext&&p.context.contextual_odds?(p.context.records??[]).find(r=>r.authorship?.kind==='gm_statement'&&r.text.startsWith('The attendant')):null;
   if(state.oddsNext)state.oddsOffered=Boolean(gm);
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:p.context.utterance,distance:null,bands:[],trait:'Knowledge',difficulty:12,stakes,experience_offer:experience,...(gm?{odds:{kind:'advantage',record_ref:gm.ref,excerpt:gm.text.slice(0,20)}}:{})})};
  }
  if(purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(purpose==='post_roll_consequence'){state.outcome=p.context.outcome;return {text:'The marks resolve into a date and a shelf number.',materialClaims:[]};}
  if(purpose)return {text:'{}'};
  if(party!=='shared')assert.equal(p.context.native_intent_resolution.status,'awaiting_roll');state.narrations.push(p);
  return {text:'The attendant\'s scanner hums; the tray sits within reach.',materialClaims:[]};
 }};
 f.restart();
 // Live run nc07-cc-live-08b: the restricted qualification binds one party channel whose only reader is the owner.
 if(party==='shared'){root.members.set('u2',{id:'u2',permissions:new PermissionsBitField([]),roles:{cache:new Map()}});root.guild.memberCount=3;}
 if(party){const message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:declaration,webhookId:null,system:false},fetch=root.channel.messages.fetch;root.channel.messages.fetch=async q=>q.message===message.id?message:fetch(q);
  const {revision,ownerUserId,...ch}=root.root.sceneStore.readers.readChannel('c','private');root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'party-channel',records:[{kind:'channel',expectedRevision:Number(revision),data:{...ch,kind:'party'}}]},{check(){}});}
 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:declaration,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 if(party==='shared')return {f,root,state,sourceRef:'source:'+createHash('sha256').update(JSON.stringify(['c',event.messageId,'pc'])).digest('hex')};
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source?.id??'source:'+createHash('sha256').update(JSON.stringify(['c',event.messageId,'pc'])).digest('hex'));assert.ok(plan,'native owner roll plan');
 const q=plan.prospectiveRequest.id,notice=root.sent.at(-1);notice.createdTimestamp=10000;
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 const click=(id,customId,user='u',message=notice)=>({id,client:root.client,guildId:'c',channelId:'private',user:{id:user,bot:false},message,customId,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async body=>root.replies.push(body)});
 return {f,root,source,plan,q,notice,state,emit,click};
}
test('archive scene with no encounter gets a private native Knowledge offer, Experience Hope is paid once, replay is inert',async t=>{
 const {f,root,plan,q,notice,state,emit,click}=await archiveScene(t);
 assert.equal(state.intents,1);assert.equal(state.draws,0);
 assert.equal(plan.input.effect.kind,'ordinary');assert.equal(plan.input.trait,'Knowledge');assert.equal(plan.prospectiveRequest.difficulty,12);
 assert.equal(plan.prospectiveRequest.ownerUserId,'u');assert.equal(notice.channelId,'private');
 assert.doesNotMatch(notice.content,/total|\/vc-roll/i);
 const control=notice.components[0].components.find(v=>v.custom_id==='vk2exp:'+q);assert.ok(control);assert.match(control.label,/Archivist.*1 Hope/);
 const life=f.rules.readPcLife('c','pc'),count=root.sent.length;
 // Wrong user: refused, nothing paid or rolled.
 await emit(click('archive-foreign','vk2exp:'+q,'outsider'));
 assert.ok(root.errors.length);root.errors.length=0;assert.equal(state.draws,0);assert.equal(root.sent.length,count);
 assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);
 // Owner uses Archivist: exactly 1 Hope, a revised private notice, still no dice.
 await emit(click('archive-experience','vk2exp:'+q));assert.deepEqual(root.errors,[]);
 const next=f.rules.readNativeOwnerActionReplacement('c',q).newRequestRef,paid=f.rules.readNativeOwnerActionExperience('c',next),revised=root.sent.at(-1);
 assert.equal(paid.hopeSpent,1);assert.equal(paid.experience.amount,2);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);assert.equal(state.draws,0);
 f.restart();await emit(click('archive-experience-repeat','vk2exp:'+q));assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);assert.equal(root.sent.length,count+1);
 // Native roll: 3 (Hope) + 9 (Fear) + Knowledge 1 + Archivist 2 = 15 vs 12, success with Fear.
 revised.createdTimestamp=10000;const roll=click('archive-roll','vk2roll:'+next,'u',revised);
 await emit(roll);assert.deepEqual(root.errors,[]);assert.equal(state.draws,2);
 assert.equal(state.outcome.total,15);assert.equal(state.outcome.success,true);
 const result=f.rules.readNativeOwnerActionIntrinsic('c',next);assert.equal(result.effectRef,null);assert.equal(result.result.success,true);
 assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);
 // Replay of the roll control is inert: no new dice, Hope or result.
 f.restart();await emit(roll);assert.deepEqual(root.errors,[]);assert.equal(state.draws,2);
 assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',next),result);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);
});
test('outside an encounter, declining the ordinary offer by withdrawing it changes no Hope, dice or effects',async t=>{
 const {f,root,q,state,emit}=await archiveScene(t);
 const life=f.rules.readPcLife('c','pc'),fear=f.rules.fear.read('c');
 const command=(id,user='u')=>({id,client:root.client,guildId:'c',channelId:'private',user:{id:user,bot:false},commandName:'vc-roll',options:{getSubcommand:()=>'withdraw',getSubcommandGroup:()=>null,getString:()=>q},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
 await emit(command('archive-withdraw'));assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/withdrawn/);
 assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(state.draws,0);
 assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.fear.read('c'),fear);assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q),null);
});
// In an encounter the ordinary roll sits beside the attack and movement options; it carries no target,
// weapon or movement, so attacks keep the attack path and a misrouted attack could deal no damage.
async function guardScene(t,declaration,choose,{faces=[8,4],weapon=true}={}){
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee'}),root=f.f;installInventory(f,weapon?[{...inventoryExchangeCatalog('Rapier'),id:'primary',equipped:true}]:[]);
 const get=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=get(id);return id==='pc'?{...pc,data:{...pc.data,traits:{...pc.data.traits,Strength:1,Presence:2}}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 assert.ok(f.rules.readEncounter('c','s',f.options));
 const source=await f.authoredSource('pc',declaration),state={draws:0,options:null};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[state.draws++];
 root.rootOptions.provider={async generate({context:c}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){state.options=c.options;return {text:JSON.stringify(choose(c.options,source))};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move')return {text:JSON.stringify({move:c.options.includes('fiction_only')?'fiction_only':c.options[0]})};
  if(c.purpose)return {text:'{}'};
  return {text:'The thrall lurches closer across the flagstones.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 return {f,root,source,state,plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)};
}
test('in an encounter, forcing a jammed door is an ordinary native Strength roll beside the attack and movement options',async t=>{
 const {f,root,state,plan}=await guardScene(t,'I throw my shoulder against the jammed door to force it before the thrall reaches me.',(options,source)=>{
  const option=options.find(v=>v.kind==='action.roll_ordinary');assert.ok(option);
  return {decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Strength',difficulty:13,stakes:'Success: the door gives way. Failure: it holds and the thrall closes in.'};
 });
 const kinds=new Set(state.options.map(v=>v.kind));assert.ok(kinds.has('attack.npc'));assert.ok(kinds.has('movement.resolve_no_roll'));
 assert.equal(state.options.filter(v=>v.kind==='action.roll_ordinary').length,1);
 assert.ok(plan);assert.equal(plan.input.effect.kind,'ordinary');assert.equal(plan.input.trait,'Strength');assert.equal(plan.input.effect.request.npcId,undefined);
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);assert.equal(notice.channelId,'private');notice.createdTimestamp=10000;
 const npc=f.rules.inspectTarget(f.source,f.contact.targetRef,f.options);
 root.client.emit('interactionCreate',{id:'door-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)});
 await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(state.draws,2);
 const result=f.rules.readNativeOwnerActionIntrinsic('c',q);assert.equal(result.effectRef,null);assert.equal(result.result.success,true);
 assert.deepEqual(f.rules.inspectTarget(f.source,f.contact.targetRef,f.options),npc);
});
test('in an encounter, an attack declaration still prepares the weapon attack, not the ordinary roll',async t=>{
 const {f,plan}=await guardScene(t,'I lunge at the thrall with my Rapier.',(options,source)=>{
  const option=options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Rapier'&&Object.keys(v.parameters).sort().join(',')==='target_ref,weapon');assert.ok(option,JSON.stringify(options.map(v=>v.kind)));
  return {decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Presence',difficulty:10,stakes:'Hit the thrall or leave an opening.'};
 });
 assert.ok(plan);assert.equal(plan.input.effect.kind,'attack');assert.equal(plan.input.effect.request.npcId,'npc');assert.equal(plan.input.effect.request.weapon.name,'Rapier');
});
// Owner ruling: the ordinary roll is the arbitrator's guaranteed catch-all. It has no target and reveals
// no roster, so it stays listed when the roster is withheld and is appended after the 16-option cap.
test('the ordinary roll survives a full 16-option window and an incomplete hidden roster',async t=>{
 const f=await nativeFeatureUseFixture(t,{deferEncounter:true}),source=await f.authoredSource('pc','I try to finish all of my projects at once.');
 const projects=n=>Array.from({length:n},(_,i)=>({id:'project-'+i,title:'Project '+i,remaining:2}));
 const authority=n=>createNativeNoRollAuthority({actionStore:{...f.rules,readPendingProjectRolls:()=>projects(n)},authorities:f.options});
 const kinds=authority(16).context(source).operations.map(v=>v.action.kind);
 assert.equal(kinds.length,17);assert.equal(kinds.filter(k=>k==='downtime.roll_project').length,16);assert.equal(kinds.at(-1),'action.roll_ordinary');
 assert.throws(()=>authority(17).context(source),/requires curation/);
 const hidden=await nativeFeatureUseFixture(t,{additionalNpcs:[{actorId:'hidden',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc',second:'hidden',band:'Far'}]});
 const context=createNativeNoRollAuthority({actionStore:hidden.rules,authorities:hidden.options}).context(await hidden.authoredSource('pc','I scramble up the collapsing wall.'));
 assert.deepEqual(context.operations.map(v=>v.action.kind),['action.roll_ordinary']);assert.deepEqual(context.operations[0].action.parameters,{});
 assert.doesNotMatch(JSON.stringify(context),/hidden|PRIVATE_NPC/);
});
test('an improvised shove with only unarmed strikes listed is a private ordinary roll that never moves or harms the NPC',async t=>{
 const declaration='I shove the thrall back into the shelving to make room.';
 let before=null;
 const {f,root,state,plan}=await guardScene(t,declaration,(options,source)=>{
  const attacks=options.filter(v=>v.kind==='attack.npc');assert.ok(attacks.length&&attacks.every(v=>v.parameters.weapon.startsWith('Unarmed')),'only unarmed strikes, no weapon attack');
  const option=options.at(-1);assert.equal(option.kind,'action.roll_ordinary');
  return {decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Strength',difficulty:12,stakes:'Success: the thrall staggers into the shelving in the fiction. Failure: it holds its ground. No native damage, condition or movement.'};
 },{weapon:false});
 assert.ok(plan);assert.equal(plan.input.effect.kind,'ordinary');assert.equal(plan.input.trait,'Strength');
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);assert.equal(notice.channelId,'private');notice.createdTimestamp=10000;
 before={target:f.rules.inspectTarget(f.source,f.contact.targetRef,f.options),range:f.rules.inspectEncounterRange('c','s','pc','npc',f.options)};
 root.client.emit('interactionCreate',{id:'shove-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)});
 await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(state.draws,2);
 const result=f.rules.readNativeOwnerActionIntrinsic('c',q);assert.equal(result.effectRef,null);assert.equal(result.result.success,true);
 assert.deepEqual({target:f.rules.inspectTarget(f.source,f.contact.targetRef,f.options),range:f.rules.inspectEncounterRange('c','s','pc','npc',f.options)},before);
});
// A PC alone in an encounter: the roster record is complete but holds no other eligible actor (the only NPC
// is human-controlled, so it is no GM target). A risky environmental action still gets the private roll.
test('a PC alone in a complete encounter roster gets the private ordinary roll',async t=>{
 const f=await nativeFeatureUseFixture(t),declaration='I scramble up the collapsing wall before it gives way.',source=await f.authoredSource('pc',declaration);
 const readActor=(c,id)=>{const a=f.options.readActor(c,id);return id==='npc'&&a?{...a,controllerUserId:'u2'}:a;};
 const authorities=new Proxy(f.options,{get:(o,k)=>k==='readActor'?readActor:o[k]});
 assert.ok(f.rules.readEncounter('c','s',f.options).actorIds.includes('pc'));
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities}),operations=authority.context(source).operations;
 assert.deepEqual(operations.map(v=>v.action.kind),['action.roll_ordinary']);
 const offer=authority.prepareRolled(source,structuredClone(operations[0]),{decision:'roll',option:0,declaration,distance:null,bands:[],trait:'Instinct',difficulty:14,stakes:'Success: you reach the top. Failure: the wall drops you back with it.'});
 assert.equal(offer.operation,'owner_action_roll_preparation');assert.equal(offer.effects_committed,false);assert.deepEqual(offer.disclosure.recipient_ids,['u']);
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id).input.effect.kind,'ordinary');
});
test('in a party channel, the owner uses Archivist and rolls through the published notice buttons; another member is refused',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true});
 assert.equal(root.root.sceneStore.readers.readChannel('c','private').kind,'party');assert.equal(notice.channelId,'private');
 const life=f.rules.readPcLife('c','pc'),count=root.sent.length;
 await emit(click('party-foreign','vk2roll:'+q,'outsider'));
 assert.ok(root.errors.length);root.errors.length=0;assert.equal(state.draws,0);assert.equal(root.sent.length,count);
 await emit(click('party-experience','vk2exp:'+q));assert.deepEqual(root.errors,[]);
 const next=f.rules.readNativeOwnerActionReplacement('c',q).newRequestRef,revised=root.sent.at(-1);
 assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);assert.equal(state.draws,0);assert.equal(revised.channelId,'private');
 revised.createdTimestamp=10000;await emit(click('party-roll','vk2roll:'+next,'u',revised));assert.deepEqual(root.errors,[]);
 assert.equal(state.draws,2);assert.equal(state.outcome.total,15);assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',next).result.success,true);
});
test('in a party channel, a failed ordinary roll with Fear settles and narrates without a private channel',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true,faces:[1,2]});
 await emit(click('party-fail-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.equal(state.draws,2);assert.equal(state.outcome.success,false);assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success,false);
});
// native-no-roll-authority.js:46 offers owner-roll options only for a source whose sole reader is its
// owner, so in a shared party channel no ordinary roll is prepared and no roll notice or button is sent.
test('in a shared party channel with two players, no owner roll is offered and no roll button is published',async t=>{
 const {f,root,state,sourceRef}=await archiveScene(t,{party:'shared'});
 assert.deepEqual(root.root.sceneStore.readers.readChannel('c','private').recipientIds,['u','u2']);
 assert.equal(state.intents,0);assert.equal(f.rules.readNativeOwnerActionRollPlan('c',sourceRef),null);
 assert.ok(root.sent.length>0);assert.ok(root.sent.every(m=>!m.components?.length));assert.equal(state.draws,0);
});
// Live run nc07-cc-live-09: after a Success with Fear in the sole-owner party channel the GM consequence
// never settled, the request stayed awaiting_consequence, and every later attempt got no roll offer.
test('in a party channel, a second risky attempt after a settled Success with Fear still gets the ordinary roll offer',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true});
 await emit(click('second-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.equal(state.outcome.duality??(state.outcome.fear>state.outcome.hope?'Fear':'Hope'),'Fear');assert.equal(state.outcome.success,true);
 assert.deepEqual(f.rules.pendingRollMetadata('c','u','s','pc'),[]);
 const second={id:'second-declaration',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'I tear the leaf free along the stitching in one quick pull before the attendant reaches the desk.',webhookId:null,system:false},fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async m=>m.message===second.id?second:fetch(m);
 root.client.emit('messageCreate',second);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(state.intents,2);
 assert.ok(f.rules.readNativeOwnerActionRollPlan('c','source:'+createHash('sha256').update(JSON.stringify(['c',second.id,'pc'])).digest('hex')));
});
// Live run nc07-cc-live-10b: the stored state offers action.roll_ordinary for the follow-up attempt (offline replay),
// so the stall was the arbitrator's own choice. The instruction now limits unresolved to ambiguity, and the turn
// metrics carry the intent status (no text) so a live run can tell a skipped call from a decision.
test('the intent instruction reserves unresolved for ambiguity and each turn reports its intent status',async t=>{
 const {root,q,notice,state,emit,click}=await archiveScene(t,{party:true});
 assert.match(state.intentInstructions[0],/never because the outcome is uncertain, opposed or risky/);
 assert.match(state.intentInstructions[0],/also contains speech is still an attempt/);
 assert.deepEqual(state.drafts.map(d=>d.metrics?.intent),[{status:'awaiting_roll'}]);
 await emit(click('status-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 const second={id:'status-declaration',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'"A reporter," I murmur, and I try to slip the ledger page out from under her finger.',webhookId:null,system:false},fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async m=>m.message===second.id?second:fetch(m);
 root.client.emit('messageCreate',second);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.deepEqual(state.drafts.at(-1).metrics.intent,{status:'awaiting_roll'});assert.equal(state.intents,2);
});
// Live run nc07-cc-live-11, turn 3: after a settled Failure with Hope the arbitrator chose the ordinary roll with
// contextual odds citing a delivered GM statement, but native-feature-rolls no longer passed publicationMemory
// (dropped in d16f892b), so every contextual odds term was refused and the turn was blocked.
test('in a party channel, after a settled Failure with Hope the next attempt with contextual odds gets a roll plan',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:true,faces:[4,1]});
 await emit(click('fail-hope-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.equal(state.outcome.success,false);assert.ok(state.outcome.hope>state.outcome.fear);
 assert.deepEqual(f.rules.pendingRollMetadata('c','u','s','pc'),[]);
 state.oddsNext=true;
 const next={id:'odds-declaration',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'"The clerk\'s last sign-out," I say, and I try to talk her into reading me the destination.',webhookId:null,system:false},fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async m=>m.message===next.id?next:fetch(m);
 root.client.emit('messageCreate',next);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(state.oddsOffered,true);assert.deepEqual(state.drafts.at(-1).metrics.intent,{status:'awaiting_roll'});
 const plan=f.rules.readNativeOwnerActionRollPlan('c','source:'+createHash('sha256').update(JSON.stringify(['c',next.id,'pc'])).digest('hex'));
 assert.ok(plan);assert.ok(plan.prospectiveRequest.termProof.modifiers.some(m=>m.kind==='advantage'));
});
