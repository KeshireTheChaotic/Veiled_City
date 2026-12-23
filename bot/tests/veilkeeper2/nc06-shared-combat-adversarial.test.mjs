// NC6 independent check of shared party-channel combat (NC7 d5ca64c2, 8e214de7, 190d7cbb).
// Every playability case runs in the owner's private channel (control) and in a shared party channel.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PermissionsBitField} from 'discord.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {installInventory} from './helpers/nc06-source-fixtures.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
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
 root.rootOptions.provider={async generate({context:c}){
  if(c.purpose==='encounter_adjudication'){state.encounter.push(c);return {text:JSON.stringify(state.encounterPlan?.(c)??{npcs:[],ranges:[],contacts:[]})};}
  if(c.purpose==='npc_spotlight'){state.spotlight.push(c);return {text:JSON.stringify(state.spotlightMove?.(c)??{move:'pass'})};}
  if(c.purpose==='native_intent_adjudication'){state.options=c.options;return {text:JSON.stringify(choose&&state.choose!==false?choose(c):{decision:'none',option:null,declaration:null,distance:null,bands:[]})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:JSON.stringify({npcId:state.fearPick??null})};
  if(c.purpose==='post_roll_gm_move'){(state.gmMoves??=[]).push(c);if(state.gmMove&&c.options.includes(state.gmMove))return {text:JSON.stringify({move:state.gmMove})};}
  if(c.purpose==='post_roll_consequence'){(state.rollFacts??=[]).push(c);if(state.rollNarration)return {text:JSON.stringify({narration:state.rollNarration,material_claims:[]})};}
  if(c.purpose==='post_roll_gm_move')return {text:JSON.stringify({move:c.options.includes('fiction_only')?'fiction_only':c.options[0]})};
  if(c.purpose==='post_hit_movement_reaction'){state.postHit=(state.postHit??0)+1;return {text:'{"decision":"pass"}'};}
  if(c.purpose)return {text:'{}'};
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
const rapier=c=>c.options.find(v=>v.kind==='attack.npc'&&Object.keys(v.parameters).sort().join(',')==='target_ref,weapon'&&(v.parameters.weapon==='Rapier'||v.parameters.weapon==='Shadowblade'));
const attackChoice=c=>{const option=rapier(c);assert.ok(option,JSON.stringify(c.options.map(v=>v.kind)));return {decision:'roll',option:option.index,declaration:c.utterance,distance:null,bands:[],trait:'Presence',difficulty:10,stakes:'Hit the thrall or leave an opening.'};};
const sighting='A pale thrall lurches from the stacks, hissing.',label='A pale thrall lurches from the stacks';
const begin=(profileRef='adversary:pale-court-thrall')=>c=>c.existingEncounter?{npcs:[],ranges:[],contacts:[]}:{npcs:[{actorId:'npc',profileRef}],ranges:[{first:'pc',second:'npc',band:'Melee'}],contacts:[{actorId:'npc',label}],attackAccess:[{actorId:'npc',availability:'available'}]};
const nia={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Nia',data:{level:2,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
const groupPlan=c=>{const plan=begin()(c);if(c.existingEncounter)return plan;return {...plan,ranges:[...plan.ranges,{first:'pc2',second:'npc',band:'Melee'}],contacts:[...plan.contacts,{observer:'pc2',actorId:'npc',label}],attackAccess:[...plan.attackAccess,{observer:'pc2',actorId:'npc',availability:'available'}]};};
async function sighted(t,options={},plan=begin(options.fixture?.hound?'adversary:river-hound':undefined)){
 const x=await sharedCombat(t,options);x.state.encounterPlan=plan;x.state.narration=sighting;x.state.choose=false;
 await x.declare('look-1','I step between the shelves toward the hissing.');assert.deepEqual(x.root.errors,[]);assert.ok(x.f.rules.readEncounter('c','s',x.f.options));
 x.state.narration=null;x.state.choose=true;return x;
}
const press=async(x,decision,id,user='u',message=null)=>{const m=message??x.root.sent.filter(v=>v.components?.[0]?.components.some(b=>b.custom_id.endsWith(':'+decision))).at(-1);assert.ok(m,decision);m.createdTimestamp=10000;await x.emit(x.click(id,m.components[0].components.find(b=>b.custom_id.endsWith(':'+decision)).custom_id,user,m));};
const command=(x,op,q,id,user='u')=>({id,client:x.root.client,guildId:'c',channelId:'private',user:{id:user,bot:false},commandName:'vc-roll',options:{getSubcommand:()=>op,getSubcommandGroup:()=>null,getString:()=>q},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async o=>{(x.state.defers??=[]).push([user,o]);},editReply:async b=>x.root.replies.push(b),reply:async b=>(x.state.told??=[]).push(b.content)});
const attack=async(x,id='attack-1',user='u')=>{await x.declare(id,'I lunge at the thrall with my blade.',user);assert.deepEqual(x.root.errors,[]);const q=x.f.rules.readNativeOwnerActionRollPlan('c',sourceRef(id))?.prospectiveRequest.id;assert.ok(q);const notice=x.root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;return {q,notice};};
const setAccess=(x,availability)=>{const o=x.f.options,gm=o.gmSourceAuthority.authenticate(o.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']})),old=x.f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc');x.f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'nc6-'+availability,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability,expectedRevision:old?.revision??0},o);};
const messages=x=>JSON.stringify(x.root.errors.map(e=>[e.stage,e.message??e.error?.message??e.code]));

for(const party of [false,'shared']){
 const where=party?'shared channel':'private control';
 test(where+': an NPC movement spotlight tells its audience about the Fear it spent',async t=>{
  const x=await sighted(t,{party}),before=x.f.rules.fear.readPool('c').amount;
  x.state.spotlightMove=()=>({move:'move:npc:Very Close'});
  await x.declare('wait-1','I hold my ground.');
  const spent=before-x.f.rules.fear.readPool('c').amount,notice=x.root.sent.find(m=>/The GM spends 1 Fear\. "/.test(m.content??''));
  assert.equal(spent,1);assert.equal(x.f.rules.inspectEncounterRange('c','s','pc','npc',x.f.options).band,'Very Close');
  assert.ok(notice,'Fear and range changed without a notice: '+messages(x));assert.deepEqual(x.root.errors,[]);
 });
 test(where+': a hit with a damage-type weapon offers the choice and settles damage',async t=>{
  const x=await sharedCombat(t,{party,choose:attackChoice}),get=x.root.repository.getCharacter;
  x.root.repository.getCharacter=id=>{const pc=get(id);return id==='pc'?{...pc,data:{...pc.data,proficiency:1,inventory:[{id:'primary',name:'Shadowblade',equipped:true,trait:'Presence',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical/magic',features:['Otherworldly'],hands:1,weapon_slot:'primary'}]}}:pc;};
  x.state.encounterPlan=begin();x.state.narration=sighting;x.state.choose=false;await x.declare('look-1','I step between the shelves toward the hissing.');assert.deepEqual(x.root.errors,[]);x.state.narration=null;x.state.choose=true;
  const {q,notice}=await attack(x);await x.emit(x.click('roll-1','vk2roll:'+q,'u',notice));
  const choice=x.root.sent.find(m=>m.components?.[0]?.components.some(b=>b.custom_id==='vk2rr:physical:'+q));
  if(!choice){
   // Show that neither recovery command nor a new declaration gets this player going again.
   const first=messages(x),later=[];for(const op of ['reconcile','withdraw']){x.root.errors.length=0;await x.emit(command(x,op,q,'type-'+op));later.push([op,messages(x)]);}
   x.root.errors.length=0;x.state.options=null;x.state.choose=false;await x.declare('attack-2','I strike the thrall again.');
   assert.fail('dice drawn: '+x.state.draws+', no damage choice: '+first+'; recovery: '+JSON.stringify(later)+'; next turn options: '+JSON.stringify(x.state.options?.map(v=>v.kind)??null));
  }
  choice.createdTimestamp=10000;await x.emit(x.click('type-1','vk2rr:physical:'+q,'u',choice));assert.deepEqual(x.root.errors,[]);assert.ok(x.f.rules.readNativeOwnerActionIntrinsic('c',q));
 });
 test(where+': the owner can withdraw an unrolled attack where it was offered',async t=>{
  const x=await sighted(t,{party,choose:attackChoice}),{q}=await attack(x);
  await x.emit(command(x,'withdraw',q,'withdraw-other','u2'));assert.ok(x.root.errors.length);x.root.errors.length=0;assert.notEqual(x.f.rules.read('c',q).status,'cancelled');
  await x.emit(command(x,'withdraw',q,'withdraw-owner'));
  const status=x.f.rules.read('c',q).status,why=messages(x);x.root.errors.length=0;x.state.options=null;x.state.choose=false;
  await x.declare('attack-2','I lunge at the thrall with my blade again.');
  assert.equal(status,'cancelled',why+' next turn options: '+JSON.stringify(x.state.options?.map(v=>v.kind)??null));
 });
 for(const revoked of [false,true])test(where+': a Fear interruption '+(revoked?'whose attacker loses access is released':'that misses resumes the original roll after a restart'),async t=>{
  const x=await sighted(t,{party,choose:attackChoice,faces:revoked?[9,4,5]:[1,9,4,5]});x.state.fearPick='npc';
  const {q,notice}=await attack(x);assert.equal(x.f.rules.rolls.readFearHold('c',q)?.status,'held');
  if(revoked){setAccess(x,'unavailable');x.root.restart();await x.emit(command(x,'defense-reconcile',q,'reconcile-1'));}
  else{await press(x,'review','fear-review');x.root.restart();await press(x,'confirm','fear-confirm');}
  assert.deepEqual(x.root.errors.length?messages(x):'','');assert.notEqual(x.f.rules.rolls.readFearHold('c',q).status,'held');
  x.root.restart();await x.emit(x.click('roll-after','vk2roll:'+q,'u',notice));assert.deepEqual(x.root.errors.length?messages(x):'','');assert.ok(x.f.rules.readNativeOwnerActionIntrinsic('c',q));
 });
 test(where+': an interrupting hit by an NPC with a printed post-hit reaction does not hold the original roll forever',async t=>{
  const x=await sighted(t,{party,choose:attackChoice,faces:[15,2],fixture:{deferEncounter:true,armorMarked:0,hound:true}});x.state.fearPick='npc';
  const {q}=await attack(x);await press(x,'review','hit-review');await press(x,'confirm','hit-confirm');await press(x,'noarmor','hit-armor');
  const why=messages(x);assert.equal(x.f.rules.fear.read('c',q).status,'completed');assert.equal(x.state.postHit,1);
  assert.ok(x.f.rules.readNpcPostAttackReactionHold('c',q));
  x.root.errors.length=0;await x.emit(command(x,'defense-reconcile',q,'hit-reconcile'));
  assert.doesNotMatch(x.root.replies.at(-1).content,/until the immediate reaction is resolved|needs reconciliation/,why+' then '+messages(x));
 });
}
for(const admin of [false,true])test('shared channel: the acting owner can defend when the other player '+(admin?'is a server administrator':'has ordinary permissions'),async t=>{
 const x=await sharedCombat(t,{faces:[1],fixture:{deferEncounter:true,armorMarked:0,extraPc:structuredClone(nia)}});
 if(admin){
  // The channel is already bound with this player as a participant; only then is an administrator a reader and not an observer.
  const store=x.root.root.sceneStore,{revision,ownerUserId,...ch}=store.readers.readChannel('c','private');store.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'party-admin',records:[{kind:'channel',expectedRevision:Number(revision),data:{...ch,recipientIds:['u','u2'],writerIds:['u','u2']}}]},{check(){}});
  x.root.members.get('u2').permissions=new PermissionsBitField([PermissionsBitField.Flags.Administrator]);
 }
 x.state.encounterPlan=groupPlan;x.state.narration=sighting;await x.declare('look-1','I step between the shelves toward the hissing.');
 assert.deepEqual(x.root.errors,[],'recipients '+JSON.stringify(x.root.root.sceneStore.readers.readChannel('c','private').recipientIds)+' adjudication '+JSON.stringify(x.state.encounter.at(-1)).slice(0,1500));
 assert.deepEqual(x.root.root.sceneStore.readers.readChannel('c','private').recipientIds,['u','u2']);
 x.state.narration=null;x.state.spotlightMove=()=>({move:'attack:npc'});const pool=x.f.rules.fear.readPool('c');
 await x.declare('wait-1','I hold my ground.');
 assert.ok(x.root.sent.some(m=>m.components?.[0]?.components.some(b=>b.custom_id.endsWith(':review'))),'no defense prompt: '+messages(x)+' readers now '+JSON.stringify(x.root.root.sceneStore.readers.readChannel('c','private').recipientIds)+' Fear before '+JSON.stringify(pool)+' after '+JSON.stringify(x.f.rules.fear.readPool('c')));
 await press(x,'review','admin-review');await press(x,'confirm','admin-confirm');assert.deepEqual(x.root.errors,[]);
});
// Known limit: a person gaining channel access for the first time mid-attack changes the declaration's audience proof.
test('shared channel: a reader who joins during an NPC attack does not strand the defense',{todo:'Fear stays reserved until the audience proof matches again'},async t=>{
 const x=await sighted(t,{faces:[1]});x.state.spotlightMove=()=>({move:'attack:npc'});await x.declare('wait-1','I hold my ground.');assert.deepEqual(x.root.errors,[]);
 x.root.members.set('u3',{id:'u3',permissions:new PermissionsBitField([]),roles:{cache:new Map()}});x.root.guild.memberCount=x.root.members.size;
 await press(x,'review','join-review');const first=messages(x);x.root.errors.length=0;x.state.spotlightMove=null;
 await x.declare('wait-2','I raise my guard.');let second=messages(x);const q=x.f.rules.fear.readPool('c');x.root.errors.length=0;
 const old=x.root.sent.find(m=>m.components?.[0]?.components.some(b=>b.custom_id.endsWith(':review')));await press(x,'review','join-review-2','u',old);second+=' second press: '+messages(x)+' options: '+JSON.stringify(x.state.options?.map(v=>v.kind)??null)+' busy: '+x.f.rules.readOwnerSpotlightBusy('c','pc');
 assert.equal(q.reserved,0,'review: '+first+' next turn: '+second+' pool: '+JSON.stringify(q));
});
test('shared channel: recorded sight without attack access still lets the GM establish access on that player\'s own turn',async t=>{
 const x=await sighted(t,{fixture:{deferEncounter:true,armorMarked:0,extraPc:structuredClone(nia)}},c=>{const p=groupPlan(c);return c.existingEncounter?p:{...p,attackAccess:p.attackAccess.filter(a=>!a.observer)};});
 const n=x.state.encounter.length;x.state.choose=false;x.state.narration='The pale thrall turns its hollow eyes on Nia and reaches for her.';
 await x.declare('nia-1','I wave my lantern at it.','u2');assert.deepEqual(x.root.errors,[]);
 assert.ok(x.state.encounter.length>n,'no adjudication ran for pc2; access head: '+JSON.stringify(x.f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc2')));
});
test('shared channel: adversarial encounter plans are refused before any write',async t=>{
 const x=await sharedCombat(t,{fixture:{deferEncounter:true,armorMarked:0,extraPc:structuredClone(nia)}}),{f,root,state}=x;state.narration=sighting;
 const other={observer:'pc2',actorId:'npc',label},bad={
  'unknown observer':p=>p.contacts.push({...other,observer:'pc9'}),'npc as observer':p=>p.contacts.push({...other,observer:'npc'}),'null observer':p=>p.contacts.push({...other,observer:null}),
  'acting PC twice':p=>p.contacts.push({observer:'pc',actorId:'npc',label}),'duplicate pair':p=>p.contacts.push({...other}),'unavailable sight':p=>{p.contacts[1].availability='unavailable';},
  'unknown NPC':p=>p.contacts.push({...other,actorId:'ghost'}),'peer as target':p=>p.contacts.push({...other,actorId:'pc'}),'null contact':p=>p.contacts.push(null),'invented label':p=>{p.contacts[1].label='A second thrall';},
  'access without range':p=>{p.ranges=p.ranges.filter(r=>r.first!=='pc2');},'access duplicate':p=>p.attackAccess.push({observer:'pc2',actorId:'npc',availability:'unavailable'}),'access unknown observer':p=>p.attackAccess.push({observer:'pc9',actorId:'npc',availability:'available'}),
  'access null':p=>p.attackAccess.push(null),'access not a list':p=>{p.attackAccess={};},'access null value':p=>{p.attackAccess=null;},'extra key':p=>{p.contacts[1].sense='sight';}};
 let n=0;for(const [name,change] of Object.entries(bad)){
  state.encounterPlan=c=>{const p=structuredClone(groupPlan(c));change(p);return p;};root.errors.length=0;const calls=state.encounter.length;
  await x.declare('bad-'+(++n),'I step between the shelves toward the hissing.');
  assert.equal(state.encounter.length,calls+1,name);assert.ok(root.errors.length,name);
  assert.equal(f.rules.readEncounterOpening('c','s','1'),null,name);assert.equal(f.rules.readTargetingHead('c','s','1','pc2','npc'),null,name);assert.equal(f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc2'),null,name);
 }
});
// 190d7cbb: an encounter may begin while something is pending, and unresolved turns are remembered.
const demand=c=>{const option=c.options.find(v=>v.kind==='action.roll_ordinary');assert.ok(option);return {decision:'roll',option:option.index,declaration:c.utterance,distance:null,bands:[],trait:'Presence',difficulty:10,stakes:'It backs off or it lunges.',...(c.experiences?.length?{experience_offer:0}:{})};};
const pending=(x,id,actor='pc')=>{const ref='source:'+createHash('sha256').update(JSON.stringify(['c',id,actor])).digest('hex'),q=x.f.rules.readNativeOwnerActionRollPlan('c',ref)?.prospectiveRequest.id;assert.ok(q,'no roll plan: '+JSON.stringify(x.state.drafts?.at(-1)?.metrics?.intent));const notice=x.root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;return {q,notice};};
test('mid-scene encounter: an Experience offered before it began is paid once and the renewed roll settles once',async t=>{
 const x=await sharedCombat(t,{choose:demand}),get=x.root.repository.getCharacter;x.root.repository.getCharacter=id=>{const pc=get(id);return id==='pc'?{...pc,data:{...pc.data,experiences:[{name:'Archivist',modifier:2}]}}:pc;};
 x.state.encounterPlan=begin();x.state.narration=sighting;await x.declare('exp-1','I shout at whatever is in the stacks to come out.');assert.deepEqual(x.root.errors,[]);assert.ok(x.f.rules.readEncounter('c','s',x.f.options));
 const {q,notice}=pending(x,'exp-1'),hope=x.f.rules.readPcLife('c','pc').hope.hope;await x.emit(x.click('exp-use','vk2exp:'+q,'u',notice));assert.deepEqual(x.root.errors,[]);
 const next=x.f.rules.readNativeOwnerActionReplacement('c',q).newRequestRef,revised=x.root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+next)));revised.createdTimestamp=10000;
 const roll=x.click('exp-roll','vk2roll:'+next,'u',revised);await x.emit(roll);assert.deepEqual(x.root.errors,[]);const after=x.f.rules.readPcLife('c','pc'),fear=x.f.rules.fear.readPool('c');assert.equal(after.hope.hope,hope); // -1 paid, +1 for the roll with Hope
 x.root.restart();await x.emit(roll);assert.equal(x.state.draws,2);assert.deepEqual(x.f.rules.readPcLife('c','pc'),after);assert.deepEqual(x.f.rules.fear.readPool('c'),fear);
});
test('mid-scene encounter: another player\'s pending roll still settles when the fight starts around someone else',async t=>{
 const x=await sharedCombat(t,{choose:demand,fixture:{deferEncounter:true,armorMarked:0,extraPc:structuredClone(nia)}});
 await x.declare('nia-roll','I force the jammed door.','u2');assert.deepEqual(x.root.errors,[]);const {q,notice}=pending(x,'nia-roll','pc2');
 x.state.encounterPlan=begin();x.state.narration=sighting;x.state.choose=false;await x.declare('look-1','I step between the shelves toward the hissing.');assert.deepEqual(x.root.errors,[]);
 const row=x.f.rules.readEncounter('c','s',x.f.options);assert.ok(row);
 await x.emit(x.click('nia-click','vk2roll:'+q,'u2',notice));assert.deepEqual(messages(x),'[]','encounter actors '+JSON.stringify(row.actorIds)+' draws '+x.state.draws);assert.ok(x.f.rules.readNativeOwnerActionIntrinsic('c',q));
});
test('mid-scene encounter: a GM consequence left pending settles once after the fight starts',async t=>{
 const x=await sharedCombat(t,{choose:demand,faces:[1,4]}),provider=x.root.rootOptions.provider,generate=provider.generate;let fail=true;
 provider.generate=async p=>{if(fail&&['post_roll_gm_move','post_roll_consequence'].includes(p.context.purpose))throw Error('provider outage');return generate(p);};x.root.restart();
 await x.declare('fear-1','I force the jammed door.');assert.deepEqual(x.root.errors,[]);const {q,notice}=pending(x,'fear-1'),pool=x.f.rules.fear.readPool('c').amount;
 await x.emit(x.click('fear-roll','vk2roll:'+q,'u',notice));const outage=messages(x);assert.ok(x.f.rules.readNativeOwnerActionIntrinsic('c',q));x.root.errors.length=0;fail=false;
 x.state.encounterPlan=begin();x.state.narration=sighting;x.state.choose=false;await x.declare('look-1','I step between the shelves toward the hissing.');const later=messages(x);x.root.errors.length=0;
 const started=!!x.f.rules.readEncounterOpening('c','s','1');await x.emit(command(x,'reconcile',q,'fear-reconcile'));const life=x.f.rules.readPcLife('c','pc');
 assert.deepEqual([started,messages(x)],[true,'[]'],'outage '+outage+' next turn '+later+' reply '+x.root.replies.at(-1)?.content);
 await x.emit(command(x,'reconcile',q,'fear-reconcile-2'));assert.equal(x.state.draws,2);assert.equal(x.f.rules.fear.readPool('c').amount,pool+1);assert.deepEqual(x.f.rules.readPcLife('c','pc'),life);
});
for(const unresolved of [false,true])test('contextual advantage cited from a remembered '+(unresolved?'unresolved':'ordinary')+' turn still produces a roll',async t=>{
 const x=await sharedCombat(t,{choose:c=>unresolved?{...demand(c),decision:'resolve'}:{decision:'none',option:null,declaration:null,distance:null,bands:[]}});
 x.state.narration='The door hinge is rusted through.';await x.declare('first-1','I look the door over.');assert.deepEqual(x.root.errors,[]);
 let cited=null;const provider=x.root.rootOptions.provider,generate=provider.generate;provider.generate=async p=>{const c=p.context;if(c.purpose!=='native_intent_adjudication')return generate(p);
  const record=(c.records??[]).find(r=>r.authorship?.kind===(unresolved?'gm_unresolved_statement':'gm_statement')&&r.text.includes('rusted through'));cited=!!record&&(c.contextual_odds===true)===!unresolved;return {text:JSON.stringify({...demand(c),...(record?{odds:{kind:'advantage',record_ref:record.ref,excerpt:'rusted through'}}:{})})};};x.root.restart();
 x.state.narration='The door waits.';await x.declare('second-1','I shoulder the rusted door.');assert.deepEqual(x.root.errors,[]);assert.equal(cited,true);
 const {q}=pending(x,'second-1');assert.ok(q);
});
// NC6 review of 190d7cbb..8246627b: an enemy that is down or cannot reach its target makes no attack, and nobody waits for it.
const enemyAnswers=x=>{x.state.gmMove='adversary_spotlight';x.state.rollNarration='The thrall turns toward the reader, jaw working.';x.state.spotlightMove=c=>({move:c.options.find(v=>v.startsWith('attack:'))??'pass'});x.state.spotlight.length=0;};
const missed=c=>({...attackChoice(c),difficulty:25});
const answerRef=q=>'npc-spotlight-attack:'+createHash('sha256').update(JSON.stringify(['roll-move','c',q])).digest('hex');
const rollId=(x,q)=>x.root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));
async function pairSighted(t,faces){
 const x=await sharedCombat(t,{faces,choose:attackChoice,fixture:{deferEncounter:true,armorMarked:0,extraPc:structuredClone(nia)}});
 const get=x.root.repository.getCharacter;x.root.repository.getCharacter=id=>{const pc=get(id);return id==='pc2'?{...pc,data:{...pc.data,inventory:[{...inventoryExchangeCatalog('Rapier'),id:'primary',equipped:true}]}}:pc;};
 x.state.encounterPlan=groupPlan;x.state.narration=sighting;x.state.choose=false;await x.declare('look-1','I step between the shelves toward the hissing.');assert.deepEqual(x.root.errors,[]);
 x.state.narration=null;return x;
}
async function teammateKills(x){
 x.state.spotlightMove=()=>({move:'pass'});x.state.gmMove='fiction_only';x.state.fearPick=null;x.state.choose=true;
 await x.declare('nia-attack','I lunge at the thrall with my blade.','u2');
 const q=x.f.rules.readNativeOwnerActionRollPlan('c','source:'+createHash('sha256').update(JSON.stringify(['c','nia-attack','pc2'])).digest('hex'))?.prospectiveRequest.id;assert.ok(q,messages(x));
 const notice=rollId(x,q);notice.createdTimestamp=10000;await x.emit(x.click('nia-roll','vk2roll:'+q,'u2',notice));assert.deepEqual(x.root.errors,[]);
 assert.equal(x.f.rules.inspectEncounterNpc('c','s','npc',x.f.options).hp.current,0);
}
for(const [cost,how] of [['paid','defense button'],['free','recovery command']])test('a '+cost+' enemy attack ends when a teammate drops the enemy first ('+how+')',async t=>{
 const x=await pairSighted(t,cost==='paid'?[9,4,6]:[2,1,9,4,6]),pool=x.f.rules.fear.readPool('c');let ref;
 if(cost==='paid'){x.state.spotlightMove=c=>({move:c.options.find(v=>v.startsWith('attack:'))??'pass'});await x.declare('wait-1','I hold my ground.');assert.equal(x.f.rules.fear.readPool('c').reserved,1);}
 else{x.state.choose=true;enemyAnswers(x);const {q,notice}=await attack(x);await x.emit(x.click('roll-1','vk2roll:'+q,'u',notice));ref=answerRef(q);assert.ok(x.f.rules.readNpcSpotlightAnchor('c',ref));}
 assert.deepEqual(x.root.errors,[]);assert.ok(x.f.rules.readOwnerSpotlightBusy('c','pc'));
 const prompt=x.root.sent.findLast(v=>v.components?.[0]?.components.some(b=>b.custom_id.endsWith(':review')));assert.ok(prompt);
 await teammateKills(x);const draws=x.state.draws,fear=x.f.rules.fear.readPool('c').amount;
 if(ref){await x.emit(command(x,'defense-reconcile',ref,'other-player','u2'));assert.ok(x.f.rules.readOwnerSpotlightBusy('c','pc'),'another player ended the attack');x.root.errors.length=0;await x.emit(command(x,'defense-reconcile',ref,'recover-1'));}
 else await press(x,'review','late-review','u',prompt);
 assert.deepEqual(x.root.errors,[]);assert.match(x.root.replies.at(-1).content,/can no longer make this attack/);
 assert.ok(!x.f.rules.readOwnerSpotlightBusy('c','pc'));assert.deepEqual(x.f.rules.fear.readPool('c'),{amount:fear,reserved:0,available:fear});assert.ok(fear>=pool.amount);assert.equal(x.state.draws,draws);
});
test('a roll interrupted by an enemy is released when a teammate drops that enemy first',async t=>{
 const x=await pairSighted(t,[9,4,6]);x.state.choose=true;x.state.fearPick='npc';const {q}=await attack(x);assert.equal(x.f.rules.fear.readPool('c').reserved,1);
 const prompt=x.root.sent.findLast(v=>v.components?.[0]?.components.some(b=>b.custom_id.endsWith(':review')));assert.ok(prompt);
 await teammateKills(x);const draws=x.state.draws;await press(x,'review','late-review','u',prompt);
 assert.equal(x.f.rules.fear.readPool('c').reserved,0);assert.equal(x.f.rules.fear.read('c',q).status,'cancelled');assert.equal(x.state.draws,draws);assert.match(x.root.replies.at(-1).content,/No Fear was spent|released without spending/);
});
for(const how of ['defeated','out of reach'])test('an enemy that is '+how+' is not offered as the answer to a roll',async t=>{
 const down=how==='defeated',x=await sighted(t,{faces:down?[4,9,6]:[2,1],choose:down?attackChoice:missed});enemyAnswers(x);if(!down)setAccess(x,'unavailable');
 const {q,notice}=await attack(x);await x.emit(x.click('roll-1','vk2roll:'+q,'u',notice));assert.deepEqual(x.root.errors,[]);
 assert.ok(x.state.gmMoves.length);assert.ok(!x.state.gmMoves.at(-1).options.includes('adversary_spotlight'));assert.equal(x.state.spotlight.length,0);
});
for(const mode of ['attack:','after_attack:'])test('a River Hound answering a roll keeps its printed follow-up ('+mode+')',async t=>{
 const x=await sighted(t,{faces:[2,1,15,2],choose:missed,fixture:{deferEncounter:true,armorMarked:0,hound:true}});enemyAnswers(x);
 x.state.spotlightMove=c=>{const move=c.options.find(v=>v.startsWith(mode));return mode==='attack:'?{move}:{move,distance:'Very Close',bands:[]};};
 const {q,notice}=await attack(x);await x.emit(x.click('roll-1','vk2roll:'+q,'u',notice));
 await press(x,'review','d-review');await press(x,'confirm','d-confirm');if(x.root.sent.at(-1).components?.[0]?.components.some(b=>b.custom_id.endsWith(':noarmor')))await press(x,'noarmor','d-armor');
 assert.deepEqual(x.root.errors,[]);assert.equal(x.f.rules.fear.read('c',answerRef(q)).status,'completed');assert.equal(x.state.postHit,1);
 assert.equal(x.f.rules.inspectEncounterRange('c','s','pc','npc',x.f.options).band,mode==='attack:'?'Melee':'Very Close');assert.ok(!x.f.rules.readOwnerSpotlightBusy('c','pc'));
});
test('an enemy answer recorded just before a stop is offered again by reconciling the roll',async t=>{
 const x=await sighted(t,{faces:[2,1,15,4],choose:missed});enemyAnswers(x);x.state.spotlightMove=()=>({move:'pass'});
 const {q,notice}=await attack(x);await x.emit(x.click('roll-1','vk2roll:'+q,'u',notice));assert.deepEqual(x.root.errors,[]);
 const o=x.f.options,gm=o.gmSourceAuthority.authenticate(o.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']})),r=x.f.rules.rolls.readRequest('c',q),told=x.f.turns.inspectNative('c',sourceRef('roll-1'));
 const input={campaignId:'c',requestRef:answerRef(q),npcId:'npc',actorId:'pc',sourceRef:r.sourceRef,sourceRevision:r.sourceRevision,rollMoveRef:q,narrationRef:sourceRef('roll-1'),narrationRevision:told.revision};
 for(const bad of [{...input,actorId:'npc'},{...input,rollMoveRef:'other'},{...input,narrationRevision:'other'}])assert.throws(()=>x.f.rules.recordNpcSpotlightAttack(gm,bad,{...o,check(){}}));
 x.f.rules.recordNpcSpotlightAttack(gm,input,{...o,check(){}});
 x.root.restart();await x.emit(command(x,'reconcile',q,'recover-1'));
 assert.ok(x.root.sent.at(-1).components?.[0]?.components.some(b=>b.custom_id.endsWith(':review')),messages(x)+JSON.stringify(x.root.replies.at(-1)));
 await press(x,'review','d-review');await press(x,'confirm','d-confirm');if(x.root.sent.at(-1).components?.[0]?.components.some(b=>b.custom_id.endsWith(':noarmor')))await press(x,'noarmor','d-armor');
 assert.deepEqual(x.root.errors,[]);assert.equal(x.f.rules.fear.read('c',input.requestRef).status,'completed');assert.ok(!x.f.rules.readOwnerSpotlightBusy('c','pc'));
});
test('an enemy movement saved just before a stop resumes in the shared channel',async t=>{
 const frost=c=>{const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Rime Scepter'&&JSON.stringify(v).includes(label));assert.ok(option,JSON.stringify(c.options.map(v=>v.parameters.weapon??v.kind)));return {decision:'roll',option:option.index,declaration:c.utterance,distance:null,bands:[],trait:'Knowledge',difficulty:15,stakes:'Freeze the enforcer or leave an opening.'};};
 // A second enemy that may react to the recovery makes the bot save the movement before it happens.
 const executioner={actorId:'executioner',profileRef:'adversary:pale-court-executioner'},x=await sharedCombat(t,{faces:[12,1,5],choose:frost,fixture:{deferEncounter:true,armorMarked:0,additionalNpcs:[executioner]}}),get=x.root.repository.getCharacter;
 x.root.repository.getCharacter=id=>{const pc=get(id);return id==='pc'?{...pc,data:{...pc.data,proficiency:1,traits:{...pc.data.traits,Knowledge:2},inventory:[{id:'primary',name:'Rime Scepter',trait:'Knowledge',range:'Close',damage_die:8,damage_modifier:6,damage_type:'magic',equipped:true,tier:3,hands:1,weapon_slot:'primary'}]}}:pc;};
 x.state.encounterPlan=c=>{const plan=begin('adversary:ritual-enforcement-team')(c);return c.existingEncounter?plan:{...plan,npcs:[...plan.npcs,executioner],ranges:[...plan.ranges,{first:'pc',second:'executioner',band:'Close'},{first:'npc',second:'executioner',band:'Close'}],contacts:[...plan.contacts,{actorId:'executioner',label:'hissing'}]};};x.state.narration=sighting;x.state.choose=false;await x.declare('look-1','I step between the shelves toward the hissing.');assert.deepEqual(x.root.errors,[]);x.state.narration=null;x.state.choose=true;
 const {q,notice}=await attack(x);await x.emit(x.click('roll-1','vk2roll:'+q,'u',notice));assert.deepEqual(x.root.errors,[]);
 assert.equal(x.f.rules.readNativeNpcConditionWindow('c','npc').conditions[0]?.status,'active');
 const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path'),sql=text=>{const db=new DatabaseSync(join(x.root.directory,'actions.sqlite'));try{db.exec(text);}finally{db.close();}};
 sql("CREATE TRIGGER stop_before_move BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'npc-post-clear-terminal:%' BEGIN SELECT RAISE(ABORT,'simulated stop'); END;");
 x.state.choose=false;x.state.spotlightMove=c=>{const move=c.options.find(v=>v.startsWith('after_clear:npc:')&&v.endsWith(':Very Close'));return move?{move,distance:'Very Close',bands:[{actorId:'executioner',band:'Close'}]}:{move:'pass'};};
 const band=()=>x.f.rules.inspectEncounterRange('c','s','pc','npc',x.f.options).band,told=()=>x.root.sent.filter(m=>m.content?.includes('moves to Very Close range.')).length;
 await x.declare('watch-1','I watch the frozen figure.');assert.match(messages(x),/simulated stop/);assert.equal(band(),'Melee');assert.equal(told(),0);
 const fear=x.f.rules.fear.readPool('c').amount;
 sql('DROP TRIGGER stop_before_move');x.root.errors.length=0;x.root.restart();await x.declare('watch-1','I watch the frozen figure.');
 const db=new DatabaseSync(join(x.root.directory,'actions.sqlite'),{readOnly:true}),saved=db.prepare("SELECT data FROM vk3_action_events WHERE source LIKE 'npc-post-clear-terminal:%'").all().map(v=>JSON.parse(v.data));db.close();
 assert.deepEqual(x.root.errors,[]);assert.deepEqual(saved.map(v=>[v.band,v.effectsCommitted]),[['Very Close',true]]);assert.equal(told(),1);assert.equal(x.f.rules.fear.readPool('c').amount,fear);
});
test('an enemy can leave a shared fight through an exit the GM has described',async t=>{
 const x=await sighted(t),claim='The hissing thrall eyes the clear road leading beyond the conflict.',generate=x.root.rootOptions.provider.generate;
 x.root.rootOptions.provider={generate:async p=>p.context.purpose?generate(p):p.history?.length?{text:claim,materialClaims:[]}:{toolCalls:[{id:'exit-opportunity',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'observation',claim}}]}};
 x.state.choose=false;x.state.spotlightMove=c=>c.options.includes('withdraw:npc')?{move:'withdraw:npc',distance:'Very Far',bands:[]}:{move:'pass'};
 const fear=x.f.rules.fear.readPool('c').amount;x.root.restart();await x.declare('watch-1','I keep my eyes on the thrall.');
 assert.deepEqual(x.root.errors,[]);assert.deepEqual(x.f.rules.readEncounterRoster('c','s','1').withdrawn,['npc'],JSON.stringify(x.state.spotlight.at(-1)?.options));
 assert.equal(x.f.rules.fear.readPool('c').amount,fear-1);assert.equal(x.root.sent.filter(m=>/withdraws beyond the bounds of the conflict/.test(m.content??'')).length,1);
});
