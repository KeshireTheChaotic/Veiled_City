import {tierForLevel} from '../../src/frameworks/daggerheart/encounter-budget.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PermissionsBitField} from 'discord.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {installInventory} from './helpers/nc06-source-fixtures.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {nativeResponseSchema} from '../../src/v2/native-response-schema.js';
// Owner rulings 2026-12-18 (pop-up combat): in a shared party channel players may attack, move and use
// combat items. Dice and results are visible to every reader; only the acting owner can click its controls.
const sourceRef=id=>'source:'+createHash('sha256').update(JSON.stringify(['c',id,'pc'])).digest('hex');
async function sharedCombat(t,{faces=[9,4],choose,fixture={deferEncounter:true,armorMarked:0},party='shared'}={}){
 const f=await nativeFeatureUseFixture(t,fixture),root=f.f;installInventory(f,[{...inventoryExchangeCatalog('Rapier'),id:'primary',equipped:true}]);
 const get=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=get(id);return id==='pc'||id==='pc2'?{...pc,data:{...pc.data,evasion:12,thresholds:{major:5,severe:10},traits:{...pc.data.traits,Presence:2,Strength:1}}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const state={draws:0,options:null,encounter:[],spotlight:[],narrations:[]};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[state.draws++]??3;
 root.rootOptions.onDraft=turn=>{(state.drafts??=[]).push(turn);};
 root.rootOptions.onGenerationFailure=e=>(state.failures??=[]).push(e.category);
 root.rootOptions.provider={async generate({context:c}){
  if(c.purpose==='encounter_adjudication'){state.encounter.push(c);return {text:JSON.stringify(state.encounterPlan?.(c)??{npcs:[],ranges:[],contacts:[]})};}
  if(c.purpose==='npc_spotlight'){state.spotlight.push(c);return {text:JSON.stringify(state.spotlightMove?.(c)??{move:'pass'})};}
  if(c.purpose==='native_intent_adjudication'){state.options=c.options;return {text:JSON.stringify(choose&&state.choose!==false?choose(c):{decision:'none',option:null,declaration:null,distance:null,bands:[]})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move'){(state.gmMoves??=[]).push(c);if(state.gmMove)return {text:JSON.stringify({move:state.gmMove})};}
  if(c.purpose==='post_roll_gm_move')return {text:JSON.stringify({move:c.options.includes('fiction_only')?'fiction_only':c.options[0]})};
  if(c.purpose==='post_roll_consequence'&&state.rollNarration)return {text:JSON.stringify({narration:state.rollNarration,material_claims:[]})};
  if(c.purpose)return {text:'{}'};
  state.narrations.push(c);
  return {text:state.narration??'The thrall lurches closer across the flagstones.',materialClaims:[]};
 }};
 f.restart();
 if(party==='shared'){root.members.set('u2',{id:'u2',permissions:new PermissionsBitField([]),roles:{cache:new Map()}});root.guild.memberCount=3;}
 if(party){const {revision,ownerUserId,...ch}=root.root.sceneStore.readers.readChannel('c','private');root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'party-channel',records:[{kind:'channel',expectedRevision:Number(revision),data:{...ch,kind:'party'}}]},{check(){}});}
 if(fixture.extraPc){const only=root.channel.permissionsFor;root.channel.permissionsFor=who=>only((typeof who==='string'?who:who?.id)==='u2'?'u':who);}
 const fetch=root.channel.messages.fetch,messages=new Map();root.channel.messages.fetch=async q=>messages.get(q.message)??fetch(q);
 async function declare(id,content,user='u'){const m={id,guildId:'c',channelId:'private',author:{id:user,bot:false},content,webhookId:null,system:false};messages.set(id,m);root.client.emit('messageCreate',m);await root.root.drain();}
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 const click=(id,customId,user,message)=>({id,client:root.client,guildId:'c',channelId:'private',user:{id:user,bot:false},message,customId,isButton:()=>true,createdTimestamp:20000,deferReply:async o=>{(state.defers??=[]).push([user,o]);},editReply:async b=>root.replies.push(b),reply:async b=>(state.told??=[]).push(b.content)});
 return {f,root,state,declare,emit,click};
}
const attackChoice=c=>{const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Rapier'&&Object.keys(v.parameters).sort().join(',')==='target_ref,weapon');assert.ok(option,JSON.stringify(c.options.map(v=>v.kind)));return {decision:'roll',option:option.index,declaration:c.utterance,distance:null,bands:[],trait:'Presence',difficulty:10,stakes:'Hit the thrall or leave an opening.'};};

const sighting='A pale thrall lurches from the stacks, hissing.';
// Part 2: hostile fiction in the shared channel begins the encounter with the acting PC as the observer.
const beginEncounter=c=>c.existingEncounter?{npcs:[],ranges:[],contacts:[]}:{npcs:[{actorId:'npc',profileRef:'adversary:pale-court-thrall'}],ranges:[{first:'pc',second:'npc',band:'Melee'}],contacts:[{actorId:'npc',label:'A pale thrall lurches from the stacks'}],attackAccess:[{actorId:'npc',availability:'available'}]};
async function hostileSighting(t,options={}){
 const x=await sharedCombat(t,options);
 x.state.encounterPlan=c=>{const plan=beginEncounter(c);if(options.profile)for(const n of plan.npcs??[])n.profileRef=options.profile;return plan;};x.state.narration=sighting;x.state.choose=false;
 await x.declare('shared-look','I step between the shelves toward the hissing.');assert.deepEqual(x.root.errors,[]);
 x.state.narration=null;x.state.choose=true;
 return x;
}
test('shared channel: hostile narration begins an encounter for the acting PC; no Fear is spent',async t=>{
 const fear=[];const x=await sharedCombat(t);fear.push(x.f.rules.fear.read('c'));
 x.state.encounterPlan=beginEncounter;x.state.narration=sighting;
 await x.declare('shared-look','I step between the shelves toward the hissing.');assert.deepEqual(x.root.errors,[]);
 assert.deepEqual(x.root.root.sceneStore.readers.readChannel('c','private').recipientIds,['u','u2']);
 assert.equal(x.state.encounter.length,1);assert.equal(x.state.encounter[0].observer_ref,'pc');assert.equal(x.state.encounter[0].deliveredNarration,sighting);
 assert.equal(x.state.encounter[0].partyTier,tierForLevel(x.f.rules.readPcLife('c','pc').life.level));
 const offered=x.state.encounter[0].profiles.map(v=>v.profileRef);assert.equal(offered.length,39);assert.ok(!offered.includes('adversary:catastrophic-echo'));
 const encounter=x.f.rules.readEncounter('c','s',x.f.options);assert.ok(encounter);assert.deepEqual([...encounter.actorIds].sort(),['npc','pc']);
 assert.deepEqual(x.f.rules.fear.read('c'),fear[0]);
});
test('shared channel: the owner gets attack and movement options; the attack resolves with table-visible dice; the other reader is refused',async t=>{
 const {f,root,state,declare,emit,click}=await hostileSighting(t,{choose:attackChoice});
 await declare('shared-attack','I lunge at the thrall with my Rapier.');assert.deepEqual(root.errors,[]);
 const kinds=new Set(state.options.map(v=>v.kind));
 assert.ok(kinds.has('attack.npc'),JSON.stringify([...kinds]));assert.ok(kinds.has('movement.resolve_no_roll'));assert.equal(state.options.at(-1).kind,'action.roll_ordinary');
 const plan=f.rules.readNativeOwnerActionRollPlan('c',sourceRef('shared-attack'));assert.ok(plan);assert.equal(plan.input.effect.kind,'attack');assert.equal(plan.input.effect.request.npcId,'npc');
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);assert.equal(notice.channelId,'private');notice.createdTimestamp=10000;
 const before={life:structuredClone(f.rules.readPcLife('c','pc')),fear:f.rules.fear.read('c'),sent:root.sent.length};
 await emit(click('shared-attack-other','vk2roll:'+q,'u2',notice));
 assert.ok(root.errors.length);root.errors.length=0;assert.equal(state.draws,0);assert.equal(root.sent.length,before.sent);
 assert.deepEqual(state.told,['Only the player who made this attempt can roll it. Nothing was rolled.']);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before.life);assert.deepEqual(f.rules.fear.read('c'),before.fear);assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q),null);
 await emit(click('shared-attack-owner','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.ok(state.draws>=2);assert.deepEqual(state.defers,[['u',{}]]);
 const reply=root.replies.at(-1).content;assert.match(reply,/^Hope die 9 \| Fear die 4\nTotal \d+ vs Difficulty \d+ /);assert.match(reply,/Hit: /);
 assert.ok(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success);
});
// Part 4: an NPC turn after shared narration may attack the acting PC; only that PC's owner can defend.
test('shared channel: an NPC attack on the acting PC posts its defense controls to the table and only the owner can use them',async t=>{
 const x=await hostileSighting(t,{faces:[18,4]}),{f,root,state}=x;
 state.spotlightMove=c=>c.npcs?.[0]?.standardAttack?{move:'attack:npc'}:{move:'pass'};
 await x.declare('shared-wait','I keep my blade up and watch the thrall.');assert.deepEqual(root.errors,[]);
 const prompt=root.sent.at(-1),review=prompt.components?.[0]?.components.find(b=>b.custom_id.endsWith(':review'));
 assert.equal(prompt.channelId,'private');assert.ok(review,JSON.stringify(root.sent.slice(-3).map(m=>m.content)));
 assert.ok(root.sent.some(m=>m.channelId==='private'&&/The GM spends 1 Fear: an NPC takes the spotlight/.test(m.content)));
 const press=(message,decision,id,user)=>x.emit({id,client:root.client,guildId:'c',channelId:'private',user:{id:user,bot:false},message,customId:message.components[0].components.find(b=>b.custom_id.endsWith(':'+decision)).custom_id,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({id,defer:body}),editReply:async body=>root.replies.push({id,...body}),reply:async body=>root.replies.push({id,...body})});
 const before={defenses:structuredClone(f.rules.readPcDefenses('c','pc')),pool:f.rules.fear.readPool('c'),sent:root.sent.length};
 // The other reader is refused and nothing changes.
 await press(prompt,'review','shared-defense-other','u2');
 assert.ok(root.errors.length);root.errors.length=0;assert.equal(state.draws,0);assert.equal(root.sent.length,before.sent);
 assert.deepEqual(f.rules.readPcDefenses('c','pc'),before.defenses);assert.deepEqual(f.rules.fear.readPool('c'),before.pool);
 // The owner reviews and confirms; the attack is rolled and the result posts in the shared channel.
 await press(prompt,'review','shared-defense-review','u');assert.deepEqual(root.errors,[]);
 const defense=root.sent.at(-1);assert.equal(defense.channelId,'private');assert.ok(defense.components[0].components.some(b=>b.custom_id.endsWith(':confirm')));
 await press(defense,'confirm','shared-defense-other-confirm','u2');assert.ok(root.errors.length);root.errors.length=0;assert.equal(state.draws,0);
 await press(defense,'confirm','shared-defense-confirm','u');assert.deepEqual(root.errors,[]);
 // Hit: d20 18 vs Evasion 12; damage 1d6+2 = 6 meets the Major threshold (5). The result is table-visible.
 assert.equal(state.draws,2);assert.deepEqual(root.replies.find(r=>r.id==='shared-defense-confirm'&&r.defer)?.defer,{});
 const armor=root.sent.at(-1);assert.equal(armor.channelId,'private');assert.match(armor.content,/Damage 6 physical/);
 const hit=structuredClone(f.rules.readPcDefenses('c','pc'));
 await press(armor,'armor','shared-armor-other','u2');assert.ok(root.errors.length);root.errors.length=0;
 assert.deepEqual(f.rules.readPcDefenses('c','pc'),hit);assert.equal(state.draws,2);
 await press(armor,'armor','shared-armor','u');assert.deepEqual(root.errors,[]);
 // Armor reduces Major to Minor: 1 HP and 1 Armor Slot marked.
 const after=f.rules.readPcDefenses('c','pc');assert.equal(after.hp.current,1);assert.equal(after.armorSlots.current,1);assert.equal(state.draws,2);
});
// The acting PC is the observer: an NPC that PC has no current sight of is neither offered nor revealed.
test('shared channel: an unseen NPC in the encounter is not offered as a target or revealed to the table',async t=>{
 const x=await sharedCombat(t,{choose:attackChoice,fixture:{deferEncounter:true,armorMarked:0,additionalNpcs:[{actorId:'hidden',profileRef:'adversary:pale-court-thrall'}]}}),{f,root,state}=x;
 state.encounterPlan=c=>c.existingEncounter?{npcs:[],ranges:[],contacts:[]}:{npcs:[{actorId:'npc',profileRef:'adversary:pale-court-thrall'},{actorId:'hidden',profileRef:'adversary:pale-court-thrall'}],ranges:[{first:'pc',second:'npc',band:'Melee'},{first:'pc',second:'hidden',band:'Far'},{first:'npc',second:'hidden',band:'Close'}],contacts:[{actorId:'npc',label:'A pale thrall lurches from the stacks'}],attackAccess:[{actorId:'npc',availability:'available'}]};
 state.narration=sighting;state.choose=false;
 await x.declare('shared-look','I step between the shelves toward the hissing.');assert.deepEqual(root.errors,[]);
 assert.deepEqual([...f.rules.readEncounter('c','s',f.options).actorIds].sort(),['hidden','npc','pc']);
 state.narration=null;state.choose=true;
 await x.declare('shared-attack','I lunge at the thrall with my Rapier.');assert.deepEqual(root.errors,[]);
 const attacks=state.options.filter(v=>v.kind==='attack.npc');assert.ok(attacks.length);
 const refs=new Set(attacks.map(v=>v.parameters.target_ref));assert.equal(refs.size,1);
 assert.doesNotMatch(JSON.stringify(state.options),/hidden/i);
 assert.ok(state.spotlight.length);assert.ok(state.spotlight.every(c=>c.npcs.every(n=>n.npcId==='npc')));
 assert.ok(root.sent.every(m=>!/PRIVATE_NPC_hidden/.test(JSON.stringify(m))));
});
// Private owner channels keep the existing behaviour: encounter, attack notice and an ephemeral dice reply.
test('private channel: encounter, attack options and an owner-only dice reply are unchanged',async t=>{
 const {f,root,state,declare,emit,click}=await hostileSighting(t,{choose:attackChoice,party:false});
 assert.equal(root.root.sceneStore.readers.readChannel('c','private').kind,'private');
 assert.ok(f.rules.readEncounter('c','s',f.options));
 await declare('private-attack','I lunge at the thrall with my Rapier.');assert.deepEqual(root.errors,[]);
 assert.ok(state.options.some(v=>v.kind==='attack.npc'));
 const plan=f.rules.readNativeOwnerActionRollPlan('c',sourceRef('private-attack')),q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));notice.createdTimestamp=10000;
 await emit(click('private-attack-owner','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.equal(state.defers.length,1);assert.equal(state.defers[0][0],'u');assert.ok(state.defers[0][1].flags>0);
 assert.ok(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success);
});
// Movement is part of shared combat: the owner's declared retreat commits the new range.
test('shared channel: the owner\'s declared movement commits the new encounter range',async t=>{
 const move=c=>{const option=c.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(option,JSON.stringify(c.options.map(v=>v.kind)));return {decision:'resolve',option:option.index,declaration:c.utterance,distance:'Close',bands:['Close']};};
 const {f,root,declare}=await hostileSighting(t,{choose:move});
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Melee');
 await declare('shared-move','I back away from the thrall toward the reading desks.');assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
});

// Everyone at the table received the sighting, so the same adjudication may let another present PC see the NPC.
test('encounter reply schema: another observer is offered only for its own unseen NPCs, and only in shared narration',()=>{
 const base={purpose:'encounter_adjudication',independentNpcs:[{actorId:'npc'}],candidateContacts:['npc'],profiles:[{profileRef:'adversary:x'}]};
 assert.doesNotMatch(JSON.stringify(nativeResponseSchema(base)),/observer/);
 const shared=nativeResponseSchema({...base,otherObservers:[{actorId:'pc2',unseenNpcs:['npc']}]}).properties;
 for(const key of ['contacts','attackAccess']){const row=shared[key].items.anyOf.find(v=>v.properties.observer);assert.deepEqual(row.properties.observer.enum,['pc2']);assert.deepEqual(row.properties.actorId.enum,['npc']);}
});
// A group fight: the first player's turn begins the encounter; the second player's very next message is an attack.
const nia={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Nia',data:{level:2,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
const groupPlan=c=>{const plan=beginEncounter(c);if(c.existingEncounter)return plan;return {...plan,ranges:[...plan.ranges,{first:'pc2',second:'npc',band:'Melee'}],contacts:[...plan.contacts,{observer:'pc2',actorId:'npc',label:'A pale thrall lurches from the stacks'}],attackAccess:[...plan.attackAccess,{observer:'pc2',actorId:'npc',availability:'available'}]};};
test('shared channel: another present player can attack on their first turn after the encounter begins',async t=>{
 const punch=c=>({...attackChoice({...c,options:c.options.map(v=>v.parameters?.weapon==='Unarmed (Strength)'?{...v,parameters:{...v.parameters,weapon:'Rapier'}}:v)}),trait:'Strength'});
 const x=await sharedCombat(t,{choose:punch,fixture:{deferEncounter:true,armorMarked:0,extraPc:structuredClone(nia)}}),{f,root,state,declare,emit,click}=x;
 state.encounterPlan=groupPlan;state.narration=sighting;state.choose=false;
 await declare('group-look','I step between the shelves toward the hissing.');assert.deepEqual(root.errors,[]);
 assert.deepEqual(state.encounter[0].otherObservers.map(o=>[o.actorId,o.unseenNpcs]),[['pc2',['npc']]]);
 assert.equal(f.rules.readTargetingHead('c','s','1','pc2','npc').availability,'available');
 assert.equal(f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc2').availability,'available');
 state.narration=null;state.choose=true;
 await declare('group-attack','I punch the thrall in the jaw.','u2');assert.deepEqual(root.errors,[]);
 const event=root.sent.flatMap(m=>m.components??[]).flatMap(v=>v.components).filter(b=>b.custom_id?.startsWith('vk2roll:')).at(-1);assert.ok(event);
 const q=event.custom_id.slice(8),notice=root.sent.find(m=>m.components?.some(v=>v.components.some(b=>b.custom_id==='vk2roll:'+q)));notice.createdTimestamp=10000;
 await emit(click('group-other','vk2roll:'+q,'u',notice));assert.ok(root.errors.length);root.errors.length=0;assert.equal(state.draws,0);
 await emit(click('group-owner','vk2roll:'+q,'u2',notice));assert.deepEqual(root.errors,[]);
 assert.ok(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success);assert.match(root.replies.at(-1).content,/Hit: /);
});
test('shared channel: sight for a character outside the listed observers is refused with no encounter',async t=>{
 const x=await sharedCombat(t,{fixture:{deferEncounter:true,armorMarked:0,extraPc:structuredClone(nia)}}),{f,root,state,declare}=x;
 state.encounterPlan=c=>({...groupPlan(c),contacts:[{actorId:'npc',label:'A pale thrall lurches from the stacks'},{observer:'pc3',actorId:'npc',label:'A pale thrall lurches from the stacks'}]});state.narration=sighting;
 await declare('group-bad','I step between the shelves toward the hissing.');
 assert.equal(root.errors.length,1);assert.equal(f.rules.readEncounterOpening('c','s','1'),null);
});
// Live playtest 19: the enemy appeared in the same turn as a player's roll, and the fight could never start.
const demand=c=>{const option=c.options.find(v=>v.kind==='action.roll_ordinary');assert.ok(option);return {decision:'roll',option:option.index,declaration:c.utterance,distance:null,bands:[],trait:'Presence',difficulty:10,stakes:'It backs off or it lunges.'};};
test('an enemy that appears while a roll is pending starts the encounter, and that roll still resolves',async t=>{
 const {f,root,state,declare,emit,click}=await sharedCombat(t,{choose:demand});
 state.encounterPlan=beginEncounter;state.narration=sighting;
 await declare('pending-demand','I shout at whatever is in the stacks to come out.');assert.deepEqual(root.errors,[]);
 assert.ok(f.rules.readEncounter('c','s',f.options));
 const q=f.rules.readNativeOwnerActionRollPlan('c',sourceRef('pending-demand')).prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(v=>v.components.some(b=>b.custom_id==='vk2roll:'+q)));notice.createdTimestamp=10000;
 await emit(click('pending-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);assert.equal(state.draws,2);
 assert.match(root.replies.at(-1).content,/^Hope die 9 \| Fear die 4/);
});
test('an enemy can start an encounter in a scene that already had a settled roll',async t=>{
 const {f,root,state,declare,emit,click}=await sharedCombat(t,{choose:demand});
 await declare('early-demand','I force the jammed door.');assert.deepEqual(root.errors,[]);assert.equal(f.rules.readEncounter('c','s',f.options),null);
 const q=f.rules.readNativeOwnerActionRollPlan('c',sourceRef('early-demand')).prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(v=>v.components.some(b=>b.custom_id==='vk2roll:'+q)));notice.createdTimestamp=10000;
 await emit(click('early-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 state.encounterPlan=beginEncounter;state.narration=sighting;state.choose=false;
 await declare('later-look','I look into the stacks.');assert.deepEqual(root.errors,[]);
 assert.ok(f.rules.readEncounter('c','s',f.options));
});
test('a turn left unresolved is remembered as conversation by the next narration',async t=>{
 const {root,state,declare}=await sharedCombat(t,{choose:c=>({...demand(c),decision:'resolve'})});
 state.narration='A woman in a transit jacket holds a kitchen knife.';
 await declare('unresolved-look','I turn to face whoever is following me.');assert.deepEqual(root.errors,[]);
 state.choose=false;state.narration='She does not move.';
 await declare('after-unresolved','What is she holding?');assert.deepEqual(root.errors,[]);
 assert.match(JSON.stringify(state.narrations.at(-1)),/transit jacket holds a kitchen knife/);
});
test('intent reply schema: options that always roll never offer a no-roll resolution',()=>{
 const option=(index,kind)=>({index,kind,parameters:{}});
 const schema=nativeResponseSchema({purpose:'native_intent_adjudication',rolled_actions:true,options:[option(0,'condition.clear_no_roll'),option(1,'attack.npc'),option(2,'action.roll_ordinary')]});
 const resolve=schema.anyOf.filter(v=>v.properties.decision.enum.includes('resolve'));
 assert.deepEqual(resolve.map(v=>v.properties.option.enum),[[0]]);
});
// SRD 2.0 pp. 48-49, 86-87: a failed roll gives the GM a move; an enemy attack then costs no Fear.
// Live playtest 20: the enemy never attacked, because only story, Stress or defer could follow a failure.
// Live run nc07-cc-live-13: a Pale Court Knight could never attack, so the GM's chosen answer silently vanished.
for(const profile of ['adversary:pale-court-thrall','adversary:pale-court-knight'])test('after a failed attack the enemy may answer with an attack that costs no Fear, once per roll: '+profile,async t=>{
 const {f,root,state,declare,emit,click}=await hostileSighting(t,{profile,faces:[2,1,15,4],choose:c=>({...attackChoice(c),difficulty:25})});
 const pool=f.rules.fear.readPool('c');
 state.gmMove='adversary_spotlight';state.rollNarration='The thrall turns toward the reader, jaw working.';state.spotlightMove=c=>({move:c.options.find(v=>v.startsWith('attack:'))??'pass'});
 await declare('miss-attack','I lunge at the thrall with my Rapier.');assert.deepEqual(root.errors,[]);state.spotlight.length=0;
 const q=f.rules.readNativeOwnerActionRollPlan('c',sourceRef('miss-attack')).prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(v=>v.components.some(b=>b.custom_id==='vk2roll:'+q)));notice.createdTimestamp=10000;
 await emit(click('miss-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.ok(state.gmMoves.at(-1).options.includes('adversary_spotlight'));
 assert.equal(state.spotlight.length,1);assert.ok(state.spotlight[0].options.every(v=>v==='pass'||/^(attack|approach|after_attack):/.test(v)));
 const prompt=root.sent.findLast(m=>/The GM answers your roll/.test(m.content??''));assert.ok(prompt,JSON.stringify(root.sent.map(m=>m.content)));
 const press=async(message,action,id)=>{const b=message.components.flatMap(v=>v.components).find(v=>v.custom_id.endsWith(':'+action));assert.ok(b,action);message.createdTimestamp=10000;await emit(click(id,b.custom_id,'u',message));assert.deepEqual(root.errors,[]);};
 const review=root.sent.findLast(m=>m.components?.some(v=>v.components.some(b=>b.custom_id.endsWith(':review'))));
 await press(review,'review','free-review');await press(root.sent.at(-1),'confirm','free-confirm');
 assert.equal(state.draws>2,true);
 assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.ok(root.replies.some(r=>/The attack (hits|misses)/.test(r.content??'')));assert.ok(!root.replies.some(r=>/Fear spent/.test(r.content??'')));
});
// Live playtest 21: three explicit attacks on a downed gunman were ruled a roll by the GM and then silently rejected.
test('an attack on a defeated enemy is offered as the ordinary roll and stays playable',async t=>{
 let fallen=false;const ordinary=c=>({decision:'roll',option:c.options.find(v=>v.kind==='action.roll_ordinary').index,declaration:c.utterance,distance:null,bands:[],trait:'Finesse',difficulty:10,stakes:'End the fallen thrall, or leave it breathing.'});
 const {f,root,state,declare,emit,click}=await hostileSighting(t,{faces:[9,4,6],choose:c=>fallen?ordinary(c):attackChoice(c)});
 const roll=async(id,interaction)=>{const q=f.rules.readNativeOwnerActionRollPlan('c',sourceRef(id))?.prospectiveRequest.id;assert.ok(q,'no roll for '+id);const notice=root.sent.find(m=>m.components?.some(v=>v.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;await emit(click(interaction,'vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);return q;};
 await declare('down-1','I lunge at the thrall with my Rapier.');assert.deepEqual(root.errors,[]);await roll('down-1','down-roll-1');
 const npc=()=>f.rules.inspectEncounterNpc('c','s','npc',f.options);assert.equal(npc().hp.current,0);
 fallen=true;
 await declare('down-2','I drive my Rapier into the fallen thrall.');assert.deepEqual(root.errors,[]);
 assert.ok(!state.options.some(v=>v.kind==='attack.npc'));assert.ok(state.options.some(v=>v.kind==='movement.resolve_no_roll'));
 const q=await roll('down-2','down-roll-2');assert.ok(f.rules.readNativeOwnerActionIntrinsic('c',q));assert.equal(npc().hp.current,0);
});
// Live run nc07-cc-live-12: the enemy was named by a whole sentence, a swing at an adjacent enemy announced
// "Move Melee", and a narration that failed after the roll logged no reason.
test('a first contact may be named by a short phrase that recurs in the narration',async t=>{
 const x=await sharedCombat(t,{choose:attackChoice});
 x.state.encounterPlan=c=>({...beginEncounter(c),contacts:c.existingEncounter?[]:[{actorId:'npc',label:'pale thrall'}]});x.state.narration='A pale thrall lurches from the stacks. The pale thrall hisses.';x.state.choose=false;
 await x.declare('named-look','I step between the shelves toward the hissing.');assert.deepEqual(x.root.errors,[]);
 assert.ok(x.f.rules.readEncounter('c','s',x.f.options));
 x.state.narration=null;x.state.choose=true;await x.declare('named-attack','I lunge at the thrall with my Rapier.');assert.deepEqual(x.root.errors,[]);
 assert.ok(x.state.options.some(v=>v.kind==='attack.npc'&&/attack on pale thrall \(Melee\)/.test(v.reason??JSON.stringify(v))),JSON.stringify(x.state.options));
});
test('a declared step that changes no range is left out of the attack, and a failed roll narration reports its category',async t=>{
 const {f,root,state,declare,emit,click}=await hostileSighting(t,{choose:c=>({...attackChoice(c),distance:'Melee',bands:['Melee']})});
 await declare('step-attack','I press in and lunge at the thrall with my Rapier.');assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',sourceRef('step-attack'));assert.ok(plan);assert.doesNotMatch(plan.prospectiveRequest.stakes,/Move Melee/);
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(v=>v.components.some(b=>b.custom_id==='vk2roll:'+q)));notice.createdTimestamp=10000;state.failures=[];
 await emit(click('step-roll','vk2roll:'+q,'u',notice));assert.deepEqual(root.errors,[]);
 assert.ok(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success);assert.equal(state.failures.length,1);
});
