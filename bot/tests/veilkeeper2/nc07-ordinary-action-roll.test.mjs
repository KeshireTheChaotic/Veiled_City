import test from 'node:test';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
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
const clue='The attendant turns and snaps, "Leave shelf seven alone!" Her hand drops to the index cover.';
async function archiveScene(t,{faces=[3,9],party=false,privateOdds=false}={}){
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
   // Owner ruling 2026-12-18: Experiences are offered on shared party channel rolls too.
   const experience=p.context.experiences.findIndex(v=>v.name==='Archivist');assert.ok(experience>=0);
   if(state.forceOdds){state.records=p.context.records??[];state.contextual=Boolean(p.context.contextual_odds);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:p.context.utterance,distance:null,bands:[],trait:'Knowledge',difficulty:12,stakes,odds:state.forceOdds})};}
   const gm=state.oddsNext&&p.context.contextual_odds?(p.context.records??[]).find(r=>r.authorship?.kind==='gm_statement'&&(party==='shared'?r.text===clue:r.text.startsWith('The attendant'))):null;
   if(state.oddsNext)state.oddsOffered=Boolean(gm);
   const currentStakes=state.oddsNext&&party==='shared'?'Success: the entry is legible. Failure: the attendant closes the index first.':stakes;
   const odds=gm?{kind:'advantage',record_ref:gm.ref,excerpt:party==='shared'?'Leave shelf seven alone!':gm.text.slice(0,20)}:null;
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:p.context.utterance,distance:null,bands:[],trait:'Knowledge',difficulty:12,stakes:currentStakes,experience_offer:experience,...(odds?{odds}:{})})};
  }
  if(purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(purpose==='post_roll_consequence'){state.outcome=p.context.outcome;return {text:party==='shared'&&!p.context.outcome.success?clue:'The marks resolve into a date and a shelf number.',materialClaims:[]};}
  if(purpose)return {text:'{}'};
  if(!state.forceOdds)assert.equal(p.context.native_intent_resolution.status,'awaiting_roll');state.narrations.push(p);
  return {text:'The attendant\'s scanner hums; the tray sits within reach.',materialClaims:[]};
 }};
 f.restart();
 // Live run nc07-cc-live-08b: the restricted qualification binds one party channel whose only reader is the owner.
 if(party==='shared'){root.members.set('u2',{id:'u2',permissions:new PermissionsBitField([]),roles:{cache:new Map()}});root.guild.memberCount=3;}
 if(party){const message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:declaration,webhookId:null,system:false},fetch=root.channel.messages.fetch;root.channel.messages.fetch=async q=>q.message===message.id?message:fetch(q);
  const {revision,ownerUserId,...ch}=root.root.sceneStore.readers.readChannel('c','private');root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'party-channel',records:[{kind:'channel',expectedRevision:Number(revision),data:{...ch,kind:'party'}}]},{check(){}});}
 if(privateOdds){const db=new DatabaseSync(join(root.directory,'knowledge.sqlite'),{readOnly:true});
  const row=db.prepare('SELECT h.data FROM vk2_knowledge_history h JOIN vk2_knowledge_heads USING(campaign,id,revision)').all().map(r=>JSON.parse(r.data)).find(d=>d.origin?.kind==='native_gm_statement'&&JSON.stringify(d.recipientIds)===JSON.stringify(['u']));db.close();
  assert.ok(row,'privately delivered GM statement');state.forceOdds={kind:'advantage',record_ref:row.id,excerpt:'A tall figure'};}
 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:declaration,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 if(privateOdds){state.plan=f.rules.readNativeOwnerActionRollPlan('c','source:'+createHash('sha256').update(JSON.stringify(['c',event.messageId,'pc'])).digest('hex'));return {f,root,state};}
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
async function guardScene(t,declaration,choose,{faces=[8,4],weapon=true,fixture={}}={}){
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',...fixture}),root=f.f;installInventory(f,weapon?[{...inventoryExchangeCatalog('Rapier'),id:'primary',equipped:true}]:[]);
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
for(const [label,terms] of [
 ['movement bands',{distance:'Close',bands:[{actorId:'pc',band:'Close'}]}],
 ['direct resolution',{decision:'resolve'}],
 ['no action',{decision:'none',option:null,declaration:null,distance:null,bands:[]}]
])test('ordinary roll creates no plan, button or dice for '+label,async t=>{
 const {root,state,plan}=await guardScene(t,label==='no action'?'I glance at the clock.':'I force the jammed door.',(options,source)=>{
  const option=options.find(v=>v.kind==='action.roll_ordinary');
  if(terms.decision==='none')return terms;
  return {decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Strength',difficulty:12,stakes:'Success: it opens. Failure: it holds.',...terms};
 });
 assert.ok(state.options.some(v=>v.kind==='action.roll_ordinary'));
 assert.equal(plan,null);assert.equal(state.draws,0);
 assert.ok(!root.sent.some(m=>m.components?.some(row=>row.components.some(b=>b.custom_id?.startsWith('vk2roll:')))));
});
test('ordinary roll keeps an unobserved opponent out of the option and private notice',async t=>{
 const {root,state,plan}=await guardScene(t,'I force the jammed door.',(options,source)=>({
  decision:'roll',option:options.find(v=>v.kind==='action.roll_ordinary').index,declaration:source.text,
  distance:null,bands:[],trait:'Strength',difficulty:12,stakes:'Success: it opens. Failure: it holds.'
 }),{fixture:{additionalNpcs:[{actorId:'npc2',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc',second:'npc2',band:'Far'}]}});
 assert.ok(state.options.some(v=>v.kind==='attack.npc'));
 assert.ok(!state.options.some(v=>v.kind==='movement.resolve_no_roll'));
 const option=state.options.at(-1);
 assert.equal(option.kind,'action.roll_ordinary');
 assert.equal(plan.input.effect.kind,'ordinary');assert.equal(plan.input.effect.request.npcId,undefined);
 const notice=root.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2roll:'+plan.prospectiveRequest.id)));
 assert.equal(notice.channelId,'private');
 assert.doesNotMatch(JSON.stringify([option,notice]),/npc2|thrall|far range|roster|unobserved/i);
});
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
// Owner ruling 2026-12-10: rolls are allowed in a multi-player shared party channel. Notice, dice and
// narration are visible to the whole channel; only the acting owner's clicks are accepted.
test('in a shared party channel with two readers, the notice is published, the other reader is refused, the owner rolls and the GM consequence settles',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:'shared'});
 assert.deepEqual(root.root.sceneStore.readers.readChannel('c','private').recipientIds,['u','u2']);
 assert.equal(notice.channelId,'private');assert.ok(notice.components[0].components.some(b=>b.custom_id==='vk2roll:'+q));
 const count=root.sent.length;
 const told=[];await emit({...click('shared-other','vk2roll:'+q,'u2',notice),reply:async b=>told.push(b.content)});assert.ok(root.errors.length);root.errors.length=0;
 assert.deepEqual(told,['Only the player who made this attempt can roll it. Nothing was rolled.']);
 assert.equal(state.draws,0);assert.equal(root.sent.length,count);
 await emit(click('shared-owner','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.equal(state.draws,2);assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success,true);
 assert.deepEqual(f.rules.pendingRollMetadata('c','u','s','pc'),[]);assert.equal(f.rules.read('c',q).status,'resolved');
 assert.ok(root.sent.slice(count).some(m=>m.channelId==='private'&&m.content.includes('The marks resolve')));
});
// publication-memory.js entitled(): a record is listed only when every reader of the source channel received it,
// so the owner's privately delivered GM statement is withheld, no contextual odds are offered, and a forced citation
// is refused before any plan, notice or dice.
test('in a shared party channel, a GM statement delivered only to the owner cannot set contextual odds',async t=>{
 const {state}=await archiveScene(t,{party:'shared',privateOdds:true});
 assert.ok(state.forceOdds);assert.equal(state.contextual,false);assert.ok(!state.records.some(r=>r.ref===state.forceOdds.record_ref));
 assert.equal(state.plan,null);assert.equal(state.drafts.at(-1).metrics.intent.status,'unresolved');assert.equal(state.draws,0);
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

// Owner ruling 2026-12-18: a shared party channel roll offers the owner's Experiences; only the owner may use them.
test('in a shared party channel the owner uses an Experience once, the other reader is refused, and the renewed roll settles',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:'shared'});
 assert.deepEqual(root.root.sceneStore.readers.readChannel('c','private').recipientIds,['u','u2']);
 const life=f.rules.readPcLife('c','pc'),count=root.sent.length;
 const told=[];await emit({...click('shared-exp-other','vk2exp:'+q,'u2',notice),reply:async b=>told.push(b.content)});
 assert.ok(root.errors.length);root.errors.length=0;assert.equal(root.sent.length,count);assert.deepEqual(f.rules.readPcLife('c','pc'),life);
 assert.deepEqual(told,['Only the player who made this attempt can roll it. Nothing was rolled.']);
 await emit(click('shared-exp-owner','vk2exp:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 const next=f.rules.readNativeOwnerActionReplacement('c',q).newRequestRef,revised=root.sent.at(-1);
 assert.equal(f.rules.readNativeOwnerActionExperience('c',next).hopeSpent,1);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);
 assert.equal(revised.channelId,'private');assert.equal(state.draws,0);
 revised.createdTimestamp=10000;await emit(click('shared-exp-roll','vk2roll:'+next,'u',revised));assert.deepEqual(root.errors,[]);
 assert.equal(state.draws,2);assert.equal(f.rules.read('c',next).status,'resolved');assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);
});
test('an extra reader joining after the ordinary roll notice blocks the choice before any cost or dice',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:'shared'});
 assert.deepEqual(root.root.sceneStore.readers.readChannel('c','private').recipientIds,['u','u2']);
 const before=structuredClone(f.rules.readPcLife('c','pc')),count=root.sent.length;
 assert.equal(state.draws,0);
 assert.ok(notice.components[0].components.some(b=>b.custom_id==='vk2roll:'+q));
 assert.ok(notice.components.flatMap(row=>row.components).some(b=>b.custom_id==='vk2exp:'+q));
 root.members.set('u3',{id:'u3',permissions:new PermissionsBitField([]),roles:{cache:new Map()}});
 root.guild.memberCount=4;
 await emit(click('nc0-changed-audience','vk2roll:'+q));
 assert.ok(root.errors.length,'changed audience must be denied');
 assert.equal(state.draws,0);
 assert.equal(root.sent.length,count);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q),null);
});

test('the shared notice cannot roll after the sheet owner changes between delivery and the click',async t=>{
 const {f,root,q,state,emit,click}=await archiveScene(t,{party:'shared'});
 const life=structuredClone(f.rules.readPcLife('c','pc')),fear=f.rules.fear.read('c'),sent=root.sent.length;
 const read=root.repository.getCharacter;
 root.repository.getCharacter=id=>id==='pc'?{...read(id),owner_user_id:'u2'}:read(id);
 await emit(click('shared-owner-changed','vk2roll:'+q));
 assert.ok(root.errors.length);
 assert.equal(state.draws,0);assert.equal(root.sent.length,sent);
 assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.fear.read('c'),fear);
 assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q),null);
});

test('a shared failure with Hope leaves the GM able to call and resolve a new roll using a witnessed clue',async t=>{
 const {f,root,q,notice,state,emit,click}=await archiveScene(t,{party:'shared',faces:[4,1,8,5,3]});
 await emit(click('shared-first','vk2roll:'+q));assert.deepEqual(root.errors,[]);
 assert.equal(state.outcome.success,false);assert.equal(state.outcome.duality,'Hope');
 assert.equal(state.draws,2);assert.equal(f.rules.read('c',q).status,'resolved');
 assert.ok(root.sent.some(m=>m.content===clue));
 state.oddsNext=true;
 const next={id:'shared-odds',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'I use the shelf number she blurted out to find the entry in the index before she closes it.',webhookId:null,system:false},fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async m=>m.message===next.id?next:fetch(m);
 root.client.emit('messageCreate',next);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(state.oddsOffered,true);assert.deepEqual(state.drafts.at(-1).metrics.intent,{status:'awaiting_roll'});
 const plan=f.rules.readNativeOwnerActionRollPlan('c','source:'+createHash('sha256').update(JSON.stringify(['c',next.id,'pc'])).digest('hex'));
 const request=plan.prospectiveRequest,second=root.sent.at(-1);
 assert.notEqual(request.id,q);assert.ok(request.termProof.modifiers.some(m=>m.kind==='advantage'));
 assert.equal(state.draws,2);assert.ok(second.components[0].components.some(b=>b.custom_id==='vk2roll:'+request.id));
 second.createdTimestamp=10000;
 const roll=click('shared-second','vk2roll:'+request.id,'u',second);
 await emit(roll);assert.deepEqual(root.errors,[]);
 assert.equal(state.draws,5);assert.equal(state.outcome.success,true);assert.equal(state.outcome.total,17);
 assert.equal(f.rules.read('c',request.id).status,'resolved');assert.deepEqual(f.rules.pendingRollMetadata('c','u','s','pc'),[]);
 assert.ok(root.sent.some(m=>m.content==='The marks resolve into a date and a shelf number.'));
 const count=root.sent.length;
 // Restart the registered root. The fixture wrapper also tries to authenticate its obsolete private setup message.
 root.restart();await emit(roll);assert.deepEqual(root.errors,[]);assert.equal(state.draws,5);assert.equal(root.sent.length,count);
});

// Live playtest 18 / owner ruling 2026-12-18: in a shared party channel the owner's dice, total, outcome and
// resource changes post where the table sees them; a private owner channel keeps the ephemeral reply.
test('in a shared party channel the dice result reply is table-visible; the other reader\'s refusal stays private',async t=>{
 const {root,q,notice,state,emit,click}=await archiveScene(t,{party:'shared'});
 const defers=[],told=[];
 await emit({...click('shared-visible-other','vk2roll:'+q,'u2',notice),deferReply:async o=>defers.push(['u2',o]),reply:async b=>told.push(b)});
 assert.ok(root.errors.length);root.errors.length=0;assert.equal(defers.length,0);assert.equal(told.length,1);assert.equal(state.draws,0);
 await emit({...click('shared-visible-owner','vk2roll:'+q,'u',notice),deferReply:async o=>defers.push(['u',o])});assert.deepEqual(root.errors,[]);
 assert.equal(state.draws,2);assert.deepEqual(defers,[['u',{}]]);
 assert.match(root.replies.at(-1).content,/^Hope die \d+ \| Fear die \d+\nTotal \d+ vs Difficulty 12 /);
});
test('in a private owner channel the dice result reply stays ephemeral',async t=>{
 const {q,notice,state,emit,click,root}=await archiveScene(t);
 const defers=[];await emit({...click('private-ephemeral','vk2roll:'+q,'u',notice),deferReply:async o=>defers.push(o)});assert.deepEqual(root.errors,[]);
 assert.equal(state.draws,2);assert.equal(defers.length,1);assert.equal(typeof defers[0].flags,'number');assert.ok(defers[0].flags>0);
});
