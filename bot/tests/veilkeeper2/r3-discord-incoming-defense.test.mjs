import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

async function fixture(t,{hit=true,armorMarked=0,hpMarked=0,deathDice=null,failAttackDraw=false,lastSlotFace=null,lined=false,painful=false,absorbing=false,stressMarked=0,parry=null,preDefense=null,deflecting=null,burning=false,burningRange='Melee',burningProfile=null,retaliationFace=null,markRider=null,hope=3}={}){
 const f=await nativeFeatureUseFixture(t,{armorMarked,hpMarked,stressMarked,hope,...(markRider?{armorMax:6,level:markRider==='hope'?8:5}:retaliationFace!==null?{armorMax:6,level:8,initialRange:'Melee',profileRef:'adversary:pale-court-fixer'}:burning?{armorMax:6,level:8,initialRange:burningRange,profileRef:burningProfile??(burningRange==='Melee'?'adversary:pale-court-fixer':'adversary:pale-court-thrall')}:deflecting?{armorMax:4,level:5}:preDefense==='evasion_die'?{armorMax:7,level:8}:preDefense==='attack_disadvantage'?{armorMax:4,level:2}:absorbing?{profileRef:'adversary:wraith-pack',initialRange:'Close',armorMax:4,level:2}:painful?{armorMax:6,level:5}:lastSlotFace!==null?{armorMax:4,level:2}:{})}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:markRider==='hope'?{major:21,severe:44}:markRider==='stress'?{major:22,severe:48}:retaliationFace!==null?{major:22,severe:46}:burning?{major:21,severe:44}:deflecting?{major:14,severe:24}:preDefense==='evasion_die'?{major:21,severe:44}:preDefense==='attack_disadvantage'?{major:11,severe:22}:absorbing?{major:11,severe:22}:painful?{major:22,severe:48}:lined?{major:8,severe:14}:lastSlotFace!==null?{major:11,severe:23}:{major:5,severe:10},...(retaliationFace!==null?{inventory:[{id:'retaliation-armor',name:'Circle-Forged Dreadplate',category:'armor',tier:4,equipped:true},...(deflecting?[{...inventoryExchangeCatalog(deflecting),id:'deflecting',equipped:true}]:[])]}:{}),...(burning?{inventory:[{id:'burning-armor',name:'Emberwoven Armor',category:'armor',tier:4,equipped:true}]}:{}),...(deflecting&&retaliationFace===null?{inventory:[markRider?{id:'mark-armor',name:markRider==='hope'?'Godbound Laminar':'Runes of Fortification',category:'armor',tier:markRider==='hope'?4:3,equipped:true}:{id:'leather',name:'Improved Leather Armor',category:'armor',tier:2,equipped:true},{...inventoryExchangeCatalog(deflecting),id:'deflecting',equipped:true}]}:{}),...(preDefense?{inventory:[{id:'pre-defense-armor',name:preDefense==='evasion_die'?'Dunamis Silkchain':'Runetan Floating Armor',category:'armor',tier:preDefense==='evasion_die'?4:2,equipped:true}]}:{}),...(parry?{inventory:[{...inventoryExchangeCatalog(parry),id:'parry',equipped:true}],proficiency:2}:{}),...(absorbing?{inventory:[{id:'stormthread',name:'Stormthread Habit',category:'armor',tier:2,equipped:true}]}:{}),...(painful?{inventory:[{id:'runes',name:'Runes of Fortification',category:'armor',tier:3,equipped:true}]}:{}),...(lined?{inventory:[{id:'brigandine',name:'Brigandine Armor',category:'armor',tier:1,equipped:true}]}:{}),...(lastSlotFace!==null?{inventory:[{id:'harrowbone',name:'Harrowbone Armor',category:'armor',tier:2,equipped:true}]}:{})};return pc;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const prepared=f.prepare({atomic:true,...(retaliationFace!==null?{difficulty:15}:burning?{difficulty:f.catalog.findAdversary(burningProfile??(burningRange==='Melee'?'adversary:pale-court-fixer':'adversary:pale-court-thrall')).template.difficulty}:absorbing?{difficulty:14}:{})}),q=prepared.request.id;

 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'incoming-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);

 let draws=0;root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws++;if(failAttackDraw&&draws===1)throw new Error("Injected attack entropy fault");if(retaliationFace!==null&&sides===4)return retaliationFace;if(preDefense&&sides===4)return 4;if((preDefense||deflecting)&&sides===20)return hit?18:1;if(parry&&draws>2)return 4;if(deathDice&&draws>2)return deathDice[draws-3];if(lastSlotFace!==null&&draws===3){assert.equal(sides,6);return lastSlotFace;}return sides===20?(hit?12:1):absorbing?2:sides===6?4:draws%2===0?1:12;};
 f.restart();f.rules.inspectFeatureUseBinding('c',q,f.options);await root.root.rolls.publish('c',q);const rollNotice=root.sent.at(-1);rollNotice.createdTimestamp=10000;
 const currentGm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));f.rules.recordGmAttackDecision(currentGm,{campaignId:'c',requestRef:q,npcId:'npc'},f.options);
 function event(message,decision,id,over={}){
  const button=message.components[0].components.find(b=>b.custom_id.endsWith(':'+decision));
  return {id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId:button.custom_id,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({id,defer:body}),editReply:async body=>root.replies.push({id,...body}),reply:async body=>root.replies.push({id,...body}),...over};
 }
 async function press(message,decision,id,over){const e=event(message,decision,id,over);root.client.emit('interactionCreate',e);await root.root.drain();return e;}
 return {f,root,q,rollNotice,press,get draws(){return draws;},get row(){return f.rules.fear.read('c',q);},get last(){return root.sent.at(-1);}};
}
test('native incoming defense buttons bind observed owner choices, commit one attack and Armor, and release the original roll across restart',async t=>{
 const x=await fixture(t),{f,root,q}=x;
 const start=await root.root.fearDefense.begin('c',q);assert.equal(start.phase,'review');
 assert.equal(x.draws,0);assert.equal(x.row.status,'announced');assert.equal(f.rules.fear.readPool('c').amount,5);
 const review=x.last;
 await x.press(review,'review','forged',{user:{id:'other',bot:false}});
 assert.equal(x.row.incoming.review,undefined);assert.equal(x.draws,0);
 root.errors.length=0;
 const e=await x.press(review,'review','review');
 assert.deepEqual(root.errors,[]);assert.equal(x.row.incoming.review.id,'review');
 assert.equal(root.root.sceneStore.readers.readMessage('c','review').origin,'discord_component');
 assert.equal(x.draws,0);const defense=x.last;
 f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.equal(x.draws,0);assert.equal(x.last.id,defense.id);
 await x.press(defense,'hold','hold');assert.equal(x.row.incoming.status,'hold_for_owner');assert.equal(x.draws,0);
 const chosen=await x.press(defense,'confirm','confirm');assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);
 assert.equal(x.row.incoming.drawAttempt.status,'recorded');assert.deepEqual(x.row.incoming.drawAttempt.faces,[{sides:20,value:12},{sides:6,value:4}]);assert.equal(x.row.incoming.result.damage.total,6);assert.equal(f.rules.fear.readPool('c').amount,4);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);
 const armor=x.last;assert.match(armor.content,/Damage 6 physical/);
 f.restart();root.client.emit('interactionCreate',chosen);await root.root.drain();assert.equal(x.draws,2);assert.equal(x.last.id,armor.id);
 const used=await x.press(armor,'armor','armor');assert.deepEqual(root.errors,[]);
 const resources=f.rules.readPcDefenses('c','pc');assert.equal(resources.hp.current,1);assert.equal(resources.armorSlots.current,1);
 assert.equal(x.row.status,'completed');assert.equal(f.rules.rolls.readFearHold('c',q).status,'completed');assert.equal(x.draws,2);
 assert.match(root.replies.at(-1).content,/original roll is available/);
 f.restart();root.client.emit('interactionCreate',used);await root.root.drain();assert.equal(x.draws,2);assert.deepEqual(f.rules.readPcDefenses('c','pc'),resources);
 const original={id:'original-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:x.rollNotice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
 root.client.emit('interactionCreate',original);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(x.draws,4);
 assert.equal(f.rules.read('c',q).status,'resolved');
});
test('native miss spends only the one announced Fear, offers no Armor choice and releases the original roll',async t=>{
 const x=await fixture(t,{hit:false}),{f,root,q}=x;await root.root.fearDefense.begin('c',q);
 await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,1);assert.equal(f.rules.fear.readPool('c').amount,4);
 assert.equal(x.row.status,'completed');assert.equal(f.rules.rolls.readFearHold('c',q).status,'completed');
 assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);assert.match(root.replies.at(-1).content,/misses/);
});

test('exhausted Armor is not offered; explicit no-Armor commits damage without a slot expenditure',async t=>{
 const x=await fixture(t,{armorMarked:3}),{f,root,q}=x;await root.root.fearDefense.begin('c',q);
 await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');
 assert.deepEqual(x.last.components[0].components.map(b=>b.label),['Take damage without Armor']);
 await x.press(x.last,'noarmor','no-armor');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,2);
 assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,3);assert.equal(x.row.status,'completed');
});
test('final HP preserves the owner death choice and does not release the interrupted roll',async t=>{
 const x=await fixture(t,{hpMarked:5}),{f,root,q}=x;await root.root.fearDefense.begin('c',q);
 await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');
 await x.press(x.last,'noarmor','fatal');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,6);
 assert.ok(f.rules.readIncomingDeath('c',x.row.incoming.terms.id));assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');
 assert.match(root.replies.at(-1).content,/death move is pending/);
});

test('altered prompt readback cannot authorize defense; fresh exact owner choice can proceed',async t=>{
 const x=await fixture(t),{f,root}=x;await root.root.fearDefense.begin('c',x.q);
 const prompt=x.last,original=prompt.content;prompt.content='An unrelated attack.';
 await x.press(prompt,'review','tampered');
 assert.equal(x.row.incoming.review,undefined);assert.equal(x.draws,0);assert.equal(f.rules.fear.readPool('c').amount,5);
 assert.match(root.errors.at(-1).message,/exact native incoming prompt readback/i);
 prompt.content=original;root.errors.length=0;
 await x.press(prompt,'review','valid-review');assert.deepEqual(root.errors,[]);
 assert.equal(x.row.incoming.review.id,'valid-review');assert.equal(x.draws,0);
});
test('lost incoming prompt response retains the interruption without resending or drawing dice after restart',async t=>{
 const x=await fixture(t),{f,root}=x,send=root.channel.send;
 root.channel.send=async body=>{const msg=await send(body);if(body.content.startsWith('An NPC is making'))throw new Error('Response lost');return msg;};
 await assert.rejects(root.root.fearDefense.begin('c',x.q),/Response lost/);
 assert.equal(x.row.status,'announced');assert.equal(x.draws,0);assert.equal(f.rules.fear.readPool('c').reserved,1);
 const count=root.sent.length;f.restart();
 await assert.rejects(root.root.fearDefense.begin('c',x.q),/no resend/);
 assert.equal(root.sent.length,count);assert.equal(x.draws,0);
});

async function fatalReview(x,id='death-request'){
 const {root,q}=x;
 const ref=x.row.incoming.terms.id;
 const e={id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},commandName:'vc-player',options:{getSubcommand:()=> 'death-review',getString:()=> 'incoming-death:'+ref},isChatInputCommand:()=>true,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
 root.client.emit('interactionCreate',e);await root.root.drain();return e;
}
async function deathClick(x,label,id){
 const {root}=x,message=x.last,button=message.components.flatMap(r=>r.components).find(b=>b.label===label);
 assert.ok(button,'Expected '+label);
 const e={id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId:button.custom_id,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
 root.client.emit('interactionCreate',e);await root.root.drain();return e;
}
async function fatal(t,deathDice){
 const x=await fixture(t,{hpMarked:5,deathDice});await x.root.root.fearDefense.begin('c',x.q);
 await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');await x.press(x.last,'noarmor','fatal');
 assert.deepEqual(x.root.errors,[]);assert.equal(x.draws,2);
 await fatalReview(x);assert.deepEqual(x.root.errors,[]);
 await deathClick(x,'I reviewed these risks','death-reviewed');assert.deepEqual(x.root.errors,[]);return x;
}
for(const [move,dice,status] of [['Risk It All',[8,8],'recovered'],['Risk It All',[1,12],'dead'],['Avoid Death',[12],'unconscious']])test('resolved '+status+' death closes the obsolete action and Fear hold without owner entropy',async t=>{
 const x=await fatal(t,dice),{f,root,q}=x;
 const event=await deathClick(x,move,'death-chosen');assert.deepEqual(root.errors,[]);
 const ref=x.row.incoming.terms.id,outcome=f.rules.readIncomingDeathOutcome('c',ref);
 assert.equal(outcome.after.life.deathState.status,status);assert.equal(outcome.status,'resolved');
 assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(x.row.status,'completed');assert.equal(f.rules.rolls.readFearHold('c',q).status,'terminated');
 assert.equal(f.rules.rolls.readResultForRequest('c',q),null);assert.equal(f.rules.fear.readPool('c').amount,4);assert.equal(f.rules.fear.readPool('c').reserved,0);
 assert.equal(x.draws,2+dice.length);assert.match(root.replies.at(-1).content,/original roll is no longer valid|interrupted action is closed/);
 const state=f.rules.readPcLife('c','pc'),count=root.sent.length;
 root.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.equal(x.draws,2+dice.length);assert.deepEqual(f.rules.readPcLife('c','pc'),state);
 assert.equal(root.sent.length,count);assert.equal(f.rules.closeDeathInterruptedAction('c',ref,{check(){}}).deathStatus,status);
});
test('death closure rolls back on storage failure and explicit owner review repairs it after restart',async t=>{
 const x=await fatal(t,[8,8]),{f,root,q}=x,ref=x.row.incoming.terms.id;
 const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
 db.exec("CREATE TRIGGER fixture_death_closure BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_death_interrupted_action_closure' BEGIN SELECT RAISE(ABORT,'Injected closure fault'); END");
 try{await deathClick(x,'Risk It All','death-chosen');}finally{db.exec('DROP TRIGGER fixture_death_closure');db.close();}
 assert.equal(x.draws,4);assert.equal(f.rules.readIncomingDeathOutcome('c',ref).status,'resolved');assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');assert.equal(x.row.status,'executing');
 assert.match(root.errors.at(-1).message,/Injected closure fault/);
 const count=root.sent.length;root.errors.length=0;f.restart();await fatalReview(x,'reconcile-death');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,4);assert.equal(root.sent.length,count);
 assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(x.row.status,'completed');assert.equal(f.rules.rolls.readFearHold('c',q).status,'terminated');
});

test('Hope death recovery allocation remains owner-controlled and only then retires the interrupted action',async t=>{
 const x=await fatal(t,[5,1]),{f,root,q}=x,ref=x.row.incoming.terms.id;
 await deathClick(x,'Risk It All','death-hope');assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.readIncomingDeathOutcome('c',ref).status,'awaiting_allocation');assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.equal(x.row.status,'executing');
 await deathClick(x,'Clear 5 HP, 0 Stress','death-allocation');assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.readIncomingDeathOutcome('c',ref).after.life.deathState.status,'recovered');assert.equal(f.rules.read('c',q).status,'cancelled');
 assert.equal(f.rules.rolls.readFearHold('c',q).status,'terminated');assert.equal(x.draws,4);
});

async function defenseReconcile(x,id,over={}){
 const {root,q}=x,e={id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'defense-reconcile',getString:()=>q},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body),...over};
 root.client.emit('interactionCreate',e);await root.root.drain();return e;
}
async function fault(x,table,when,operation,verb='UPDATE'){
 const db=new DatabaseSync(join(x.root.directory,'actions.sqlite'));
 db.exec("CREATE TRIGGER fixture_defense_recovery BEFORE "+verb+" ON "+table+" WHEN "+when+" BEGIN SELECT RAISE(ABORT,'Injected defense progression fault'); END");
 try{await operation();}finally{db.exec('DROP TRIGGER fixture_defense_recovery');db.close();}
}
test('private defense recovery restores a missing next prompt from the saved review',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);
 const fetch=root.guild.channels.fetch,review=x.last;
 root.guild.channels.fetch=async(...args)=>{if(x.row.incoming.review)throw new Error('Injected route fault before defense prompt');return fetch(...args);};
 try{await x.press(review,'review','review');}finally{root.guild.channels.fetch=fetch;}
 assert.ok(root.errors.length);assert.equal(x.row.incoming.review.id,'review');assert.equal(x.draws,0);
 const count=root.sent.length;root.errors.length=0;f.restart();
 await defenseReconcile(x,'foreign-recovery',{user:{id:'other',bot:false}});assert.ok(root.errors.length);assert.equal(root.sent.length,count);
 root.errors.length=0;await defenseReconcile(x,'restore-prompt');assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+1);
 assert.match(x.last.content,/Confirm ordinary defenses/);assert.equal(x.draws,0);assert.equal(f.rules.fear.readPool('c').reserved,1);
 await defenseReconcile(x,'repeat-restore');assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+1);assert.equal(x.draws,0);
});
test('private defense recovery commits the exact saved review when its transaction was interrupted',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);
 await fault(x,'vk3_fear_reservations',"json_extract(NEW.data,'$.incoming.review.id')='review'",()=>x.press(x.last,'review','review'));
 assert.ok(root.errors.length);assert.equal(x.row.incoming.review,undefined);assert.equal(x.draws,0);
 const count=root.sent.length;root.errors.length=0;f.restart();await defenseReconcile(x,'resume-review');
 assert.deepEqual(root.errors,[]);assert.equal(x.row.incoming.review.id,'review');assert.equal(root.sent.length,count+1);assert.equal(x.draws,0);
});
test('recorded defense confirmation resumes only its first GM draw after pre-claim failure',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','review');
 await fault(x,'vk3_fear_reservations',"json_extract(NEW.data,'$.incoming.drawAttempt.status')='claimed'",()=>x.press(x.last,'confirm','confirm'));
 assert.ok(root.errors.length);assert.equal(x.row.incoming.status,'ready');assert.equal(x.row.incoming.drawAttempt,undefined);assert.equal(x.draws,0);
 root.errors.length=0;f.restart();await defenseReconcile(x,'resume-confirm');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(f.rules.fear.readPool('c').amount,4);assert.match(x.last.content,/Choose whether to mark/);
 const count=root.sent.length;await defenseReconcile(x,'repeat-confirm-recovery');assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.equal(x.draws,2);
});
test('uncertain claimed GM entropy stays held on private recovery',async t=>{
 const x=await fixture(t,{failAttackDraw:true}),{f,root,q}=x;await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','review');
 await x.press(x.last,'confirm','confirm');assert.ok(root.errors.length);assert.equal(x.draws,1);assert.equal(x.row.incoming.drawAttempt.status,'held');
 root.errors.length=0;const count=root.sent.length;f.restart();await defenseReconcile(x,'held-entropy');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,1);assert.equal(root.sent.length,count);assert.match(root.replies.at(-1).content,/uncertain outcome/);assert.equal(f.rules.fear.readPool('c').amount,5);
});
for(const [mode,table,when,verb] of [['damage','vk3_action_events',"json_extract(NEW.data,'$.kind')='incoming_damage'",'INSERT'],['completion','vk3_fear_reservations',"json_extract(NEW.data,'$.status')='completed'",'UPDATE'],['pass','vk3_action_events',"json_extract(NEW.data,'$.kind')='native_gm_roll_pass'",'INSERT']])test('private recovery repairs interrupted Armor '+mode+' without repeating damage or Fear',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');
 await fault(x,table,when,()=>x.press(x.last,'armor','armor'),verb);
 assert.ok(root.errors.length);assert.equal(x.draws,2);assert.equal(f.rules.fear.readPool('c').amount,4);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,mode==='damage'?0:1);
 root.errors.length=0;const count=root.sent.length;f.restart();await defenseReconcile(x,'resume-armor');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(f.rules.fear.readPool('c').amount,4);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,1);assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,1);
 assert.equal(x.row.status,'completed');assert.equal(f.rules.rolls.readFearHold('c',q).status,'completed');assert.ok(f.rules.inspectGmRollPass('c',q,f.options));assert.equal(root.sent.length,count);
 assert.match(root.replies.at(-1).content,/original roll is available/);
 await defenseReconcile(x,'repeat-armor');assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,1);assert.equal(root.sent.length,count);
});

test('private defense recovery restores the exact orphaned Fear hold after reservation failure',async t=>{
 const x=await fixture(t),{f,root,q}=x;
 await fault(x,'vk3_fear_reservations','1',async()=>assert.rejects(root.root.fearDefense.begin('c',q),/Injected defense progression fault/),'INSERT');
 assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');assert.equal(x.row,null);assert.equal(x.draws,0);assert.equal(f.rules.fear.readPool('c').reserved,0);
 const count=root.sent.length;f.restart();await defenseReconcile(x,'resume-reservation');
 assert.deepEqual(root.errors,[]);assert.equal(x.row.status,'announced');assert.equal(f.rules.fear.readPool('c').reserved,1);assert.equal(f.rules.fear.readPool('c').amount,5);
 assert.equal(x.draws,0);assert.equal(root.sent.length,count+2);
 await defenseReconcile(x,'repeat-reservation');assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+2);
});
test('private defense recovery repairs a recorded hold receipt without replacing the owner decision',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','review');
 const db=new DatabaseSync(join(root.directory,'interactions.sqlite'));
 db.exec("CREATE TRIGGER fixture_hold_receipt BEFORE UPDATE ON vk3_native_interactions WHEN NEW.id='owner-hold' AND json_extract(NEW.data,'$.processing')='committed' BEGIN SELECT RAISE(ABORT,'Injected hold receipt fault'); END");
 try{await x.press(x.last,'hold','owner-hold');}finally{db.exec('DROP TRIGGER fixture_hold_receipt');db.close();}
 assert.ok(root.errors.length);assert.equal(x.row.incoming.status,'hold_for_owner');assert.equal(x.draws,0);
 root.errors.length=0;const count=root.sent.length;f.restart();await defenseReconcile(x,'resume-hold-receipt');
 assert.deepEqual(root.errors,[]);assert.equal(x.row.incoming.status,'hold_for_owner');assert.equal(x.row.incoming.choices.length,1);assert.equal(x.draws,0);assert.equal(root.sent.length,count);
 const receipts=new DatabaseSync(join(root.directory,'interactions.sqlite'));try{const r=JSON.parse(receipts.prepare("SELECT data FROM vk3_native_interactions WHERE id='owner-hold'").get().data);assert.equal(r.processing,'committed');assert.equal(r.reconciliation.kind,'native_incoming_interaction_receipt');}finally{receipts.close();}
});

test('recovered owner can declare fresh feature stakes and resolve a new native roll after death',async t=>{
 const x=await fatal(t,[8,8,8,4]),{f,root,q}=x;
 await deathClick(x,'Risk It All','death-recovered');assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(x.draws,4);
 let proposal=null,proposed=false;
 root.rootOptions.provider={generate:async p=>{
  if(p.context.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[{"actorId":"npc","label":"A tall figure"}]}'};
  if(p.context.purpose==='post_roll_consequence')return {text:'The figure staggers as the hex takes hold.',materialClaims:[]};
  if(proposal&&!proposed){proposed=true;return {toolCalls:[{id:'fresh-feature',name:'action_propose',arguments:proposal}]};}
  return {text:'A tall figure waits beside the door.',materialClaims:[]};
 }};
 f.restart();
 const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const canonical=createCanonicalActorReaders({sceneStore:root.root.sceneStore,actionStore:f.rules,characterRepository:root.repository}),authority=createSourceAuthority({...canonical.readers,readActor:canonical.readConversationActor,sourceRegistry:f.registry});
 async function observe(id,content){
  const m={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content,webhookId:null,system:false},fetch=root.channel.messages.fetch;
  root.channel.messages.fetch=async args=>args.message===id?m:fetch(args);
  root.client.emit('messageCreate',m);await root.root.drain();assert.deepEqual(root.errors,[]);
  const ref='source:'+hash(['c',id,'pc']),row=f.turns.inspectNative('c',ref);assert.equal(row.status,'published');
  return authority.inspectReference(ref,row.revision);
 }
 const look=await observe('fresh-look','I look toward the door again.');
 const contact=f.rules.readTargetingHead('c','s','1','pc','npc');
 assert.equal(contact.revision,2);assert.equal(contact.label.reference.sourceRef,look.id);
 // Ingest the new owner declaration before constructing exact proposal scope.
 const m={id:'fresh-jinx',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'I cast Jinx at the figure.',webhookId:null,system:false},fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async args=>args.message===m.id?m:fetch(args);
 // The provider receives the authenticated source revision, not a player-supplied one.
 root.rootOptions.provider.generate=async p=>{
  if(p.context.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(p.context.purpose==='post_roll_consequence')return {text:'The figure staggers as the hex takes hold.',materialClaims:[]};
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(!proposed){proposed=true;return {toolCalls:[{id:'fresh-feature',name:'action_propose',arguments:{source_ref:p.context.source_ref,actor_ref:'pc',expected_revision:authority.authenticate({campaignId:'c',messageId:m.id,userId:'u',actorId:'pc'}).revision,action:{kind:'feature.prepare',parameters:{...f.locator,target_ref:contact.targetRef}}}}]};}
  return {text:'The figure turns toward you. The attempt remains unresolved.',materialClaims:[]};
 };
 root.client.emit('messageCreate',m);await root.root.drain();assert.deepEqual(root.errors,[]);
 const ref='source:'+hash(['c',m.id,'pc']),draft=f.turns.inspectNative('c',ref).data.draft,dep=draft.receiptDependencies.find(d=>d.receiptRef.startsWith('feature-preparation:'));
 assert.ok(dep,'Fresh action must be prepared');const next=dep.receiptRef.slice('feature-preparation:'.length);assert.notEqual(next,q);assert.equal(f.rules.read('c',next).status,'awaiting_player_roll');
 const notice=root.sent.at(-1);notice.createdTimestamp=10000;
 root.client.emit('interactionCreate',{id:'fresh-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+next,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)});
 await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(x.draws,6);assert.equal(f.rules.read('c',next).status,'resolved');assert.equal(f.rules.read('c',q).status,'cancelled');
 assert.equal(f.rules.readPcLife('c','pc').life.deathState.status,'recovered');assert.equal(f.rules.readFeatureConditionConsequence('c',next).allActionConsequencesCommitted,true);
});

async function withdrawRoll(x,id,over={}){
 const {root,q}=x,e={id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'withdraw',getString:()=>q},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body),...over};
 root.client.emit('interactionCreate',e);await root.root.drain();return e;
}
test('private owner can withdraw obsolete unrolled feature after card revocation and old control cannot roll',async t=>{
 const x=await fixture(t),{f,root,q}=x;
 f.setActive(false);
 await withdrawRoll(x,'wrong-withdraw',{user:{id:'v',bot:false}});assert.ok(root.errors.length);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');
 root.errors.length=0;const count=root.sent.length;const choice=await withdrawRoll(x,'withdraw-stale');
 assert.deepEqual(root.errors,[]);assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(f.rules.readFeatureUseClaim('c',q),null);assert.equal(x.draws,0);assert.equal(root.sent.length,count);
 assert.match(root.replies.at(-1).content,/unrolled action is withdrawn/);
 f.setActive(true);f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.throws(()=>f.rules.rolls.generateOwnerRoll('c',q,{interactionId:'old',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){throw new Error('Unexpected entropy');}}),/cancelled/);
 await withdrawRoll(x,'withdraw-again');assert.deepEqual(root.errors,[]);assert.equal(x.draws,0);assert.equal(root.sent.length,count);
});
test('withdrawal never bypasses an unresolved incoming attack and preserves completed damage and Fear',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);
 await withdrawRoll(x,'withdraw-before-review');assert.ok(root.errors.length);assert.equal(x.row.status,'announced');assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');
 root.errors.length=0;await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');assert.equal(x.draws,2);
 await withdrawRoll(x,'withdraw-before-armor');assert.ok(root.errors.length);assert.equal(x.row.status,'executing');assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);
 root.errors.length=0;await x.press(x.last,'armor','armor');assert.deepEqual(root.errors,[]);assert.equal(x.row.status,'completed');
 const resources=f.rules.readPcLife('c','pc'),fear=f.rules.fear.readPool('c'),completion=x.row.completion,count=root.sent.length;
 // Changed feature eligibility must not prevent retirement.
 f.setActive(false);await withdrawRoll(x,'withdraw-after-armor');assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(f.rules.rolls.readFearHold('c',q).status,'terminated');assert.deepEqual(x.row.completion,completion);
 assert.deepEqual(f.rules.readPcLife('c','pc'),resources);assert.deepEqual(f.rules.fear.readPool('c'),fear);assert.equal(fear.amount,4);assert.equal(x.draws,2);
 f.restart();await withdrawRoll(x,'withdraw-after-restart');assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);
});
test('owner withdrawal respects current live audience and rolls back on closure receipt failure',async t=>{
 const x=await fixture(t),{f,root,q}=x;
 root.members.set('v',{...root.members.get('u'),id:'v'});root.guild.memberCount=root.members.size;
 const perm=root.channel.permissionsFor;root.channel.permissionsFor=()=>perm('u');
 await withdrawRoll(x,'widened-withdraw');assert.ok(root.errors.length);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');
 root.members.delete('v');root.guild.memberCount=root.members.size;root.channel.permissionsFor=perm;root.errors.length=0;
 await fault(x,'vk3_action_events',"json_extract(NEW.data,'$.kind')='native_owner_roll_withdrawal'",()=>withdrawRoll(x,'fault-withdraw'),'INSERT');
 assert.ok(root.errors.length);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.equal(x.draws,0);
 root.errors.length=0;f.restart();await withdrawRoll(x,'retry-withdraw');assert.deepEqual(root.errors,[]);assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(x.draws,0);
});

test('private withdrawal refuses claimed or recorded owner entropy without discarding the result',async t=>{
 for(const fail of [true,false]){
  const x=await fixture(t),{f,root,q}=x;
  let draws=0;
  const generate=()=>f.rules.rolls.generateOwnerRoll('c',q,{interactionId:'old-owner',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){f.rules.inspectFeatureUseBinding('c',q,f.options);},rng(){draws++;if(fail)throw new Error('Ambiguous owner entropy');return 8;}});
  if(fail)assert.throws(generate,/Ambiguous owner entropy/);else generate();
  const attempt=f.rules.rolls.readDiceAttempt('c',q),result=f.rules.rolls.readResultForRequest('c',q),claim=f.rules.readFeatureUseClaim('c',q);
  assert.ok(attempt);assert.ok(claim);assert.equal(draws,fail?1:2);
  await withdrawRoll(x,'withdraw-claimed-'+fail);assert.ok(root.errors.length);
  assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.deepEqual(f.rules.rolls.readDiceAttempt('c',q),attempt);assert.deepEqual(f.rules.rolls.readResultForRequest('c',q),result);assert.deepEqual(f.rules.readFeatureUseClaim('c',q),claim);
 }
});

function revokeIncomingAccess(x,availability='unavailable',expectedRevision=1){
 const {f}=x,gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 return f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'recovery-access-'+expectedRevision,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability,expectedRevision},f.options);
}
test('explicitly revoked announced attack releases unspent Fear and resumes the unchanged original owner roll once',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','review');
 const old=x.last,before=f.rules.readPcLife('c','pc');revokeIncomingAccess(x);
 await defenseReconcile(x,'revoked-recovery');assert.deepEqual(root.errors,[]);assert.equal(x.draws,0);
 assert.equal(x.row.status,'cancelled');assert.equal(x.row.recoveryKind,'revoked_attack_access');assert.equal(x.row.notice.status,'delivered');
 assert.equal(f.rules.rolls.readFearHold('c',q).status,'cancelled');assert.deepEqual(f.rules.fear.readPool('c'),{amount:5,reserved:0,available:5});
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');
 assert.equal(f.rules.inspectGmRollPass('c',q,f.options).status,'ready');assert.match(root.replies.at(-1).content,/original roll is available/);
 const cancelled=x.row,count=root.sent.length;f.restart();await defenseReconcile(x,'revoked-recovery-again');
 assert.deepEqual(root.errors,[]);assert.deepEqual(x.row,cancelled);assert.equal(root.sent.length,count);
 await x.press(old,'confirm','obsolete-defense');assert.equal(x.draws,0);assert.deepEqual(x.row,cancelled);
 root.errors.length=0;
 root.client.emit('interactionCreate',{id:'owner-after-revocation',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:x.rollNotice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)});
 await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(f.rules.read('c',q).status,'resolved');
 assert.equal(f.rules.fear.readPool('c').amount,5);
});
test('revoked attack recovery is atomic and does not authorize a stale original feature',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);
 const before=x.row,hold=f.rules.rolls.readFearHold('c',q);revokeIncomingAccess(x);
 await fault(x,'vk3_action_events',"json_extract(NEW.data,'$.kind')='native_gm_revoked_fear_attack'",()=>defenseReconcile(x,'revocation-fault'),'INSERT');
 assert.ok(root.errors.length);assert.deepEqual(x.row,before);assert.deepEqual(f.rules.rolls.readFearHold('c',q),hold);assert.equal(f.rules.fear.readPool('c').reserved,1);assert.equal(x.draws,0);
 f.setActive(false);root.errors.length=0;f.restart();await defenseReconcile(x,'revocation-stale');
 assert.equal(x.row.status,'cancelled');assert.equal(x.draws,0);assert.equal(f.rules.fear.readPool('c').reserved,0);assert.match(root.replies.at(-1).content,/fresh adjudication/);
 assert.throws(()=>f.rules.inspectGmRollPass('c',q,f.options),/Saved native/);
 root.errors.length=0;await withdrawRoll(x,'withdraw-after-revocation');assert.deepEqual(root.errors,[]);assert.equal(f.rules.read('c',q).status,'cancelled');
});
test('revoked access cannot abandon an ambiguous claimed GM draw or a committed hit',async t=>{
 for(const failAttackDraw of [true,false]){
  const x=await fixture(t,{failAttackDraw}),{f,root,q}=x;await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');
  const before=x.row,pool=f.rules.fear.readPool('c'),hold=f.rules.rolls.readFearHold('c',q),draws=x.draws;revokeIncomingAccess(x);root.errors.length=0;
  await defenseReconcile(x,'revocation-after-draw-'+failAttackDraw);
  assert.deepEqual(x.row,before);assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.deepEqual(f.rules.rolls.readFearHold('c',q),hold);assert.equal(x.draws,draws);
  if(failAttackDraw)assert.match(root.replies.at(-1).content,/uncertain outcome/);
  else {assert.equal(x.row.status,'executing');await x.press(x.last,'armor','armor-after-revocation');assert.deepEqual(root.errors,[]);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,1);assert.equal(x.draws,draws);}
 }
});

test('revoked announced attack can close after actual owner source edit without restoring obsolete stakes',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);revokeIncomingAccess(x);
 const request=f.rules.rolls.readRequest('c',q),original=f.options.sourceAuthority.eventForReference(request.sourceRef),fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async args=>{const m=await fetch(args);return args.message===original.messageId?{...m,content:'I reconsider the original attempt.',editedTimestamp:31000}:m;};
 await defenseReconcile(x,'revocation-edited-source');assert.equal(x.row.status,'cancelled');assert.equal(x.draws,0);assert.equal(f.rules.fear.readPool('c').reserved,0);
 assert.match(root.replies.at(-1).content,/fresh adjudication/);assert.throws(()=>f.options.sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision),/authenticated/);
 root.errors.length=0;await withdrawRoll(x,'withdraw-edited-source');assert.deepEqual(root.errors,[]);assert.equal(f.rules.read('c',q).status,'cancelled');
});

test('changed valid incoming attack terms supersede old review and require a new private defense choice',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);
 await x.press(x.last,'review','old-reviewed');const oldControl=x.last,oldOffer=x.row.incoming,notice=x.row.notice,pool=f.rules.fear.readPool('c');
 const original=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:13};return pc;};
 await defenseReconcile(x,'refresh-attack');assert.deepEqual(root.errors,[]);assert.equal(x.draws,0);
 assert.equal(x.row.incoming.offerRevision,2);assert.equal(x.row.incoming.terms.evasion,13);assert.equal(x.row.incoming.review,undefined);
 assert.deepEqual(x.row.supersededOffers[0].offer,oldOffer);assert.deepEqual(x.row.notice,notice);assert.deepEqual(f.rules.fear.readPool('c'),pool);
 const newReview=x.last;assert.match(newReview.content,/terms changed.*Evasion is 13/);assert.notEqual(newReview.id,oldControl.id);
 await x.press(oldControl,'confirm','old-confirm');assert.equal(x.draws,0);assert.equal(x.row.incoming.review,undefined);root.errors.length=0;
 const count=root.sent.length;f.restart();await defenseReconcile(x,'refresh-after-restart');
 assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.equal(x.last.id,newReview.id);
 await x.press(newReview,'review','new-reviewed');await x.press(x.last,'confirm','new-confirm');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(x.row.incoming.result.roll.difficulty,13);assert.equal(x.row.incoming.result.reviewRef,'new-reviewed');
 assert.equal(f.rules.fear.readPool('c').amount,4);await x.press(x.last,'armor','new-armor');
 assert.deepEqual(root.errors,[]);assert.equal(x.row.status,'completed');assert.equal(f.rules.readPcDefenses('c','pc').hp.current,1);
});
test('changed incoming terms never reuse a previously confirmed defense when first draw was not claimed',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','old-review');
 await fault(x,'vk3_fear_reservations',"json_extract(NEW.data,'$.incoming.drawAttempt.status')='claimed'",()=>x.press(x.last,'confirm','old-confirm'));
 assert.ok(root.errors.length);assert.equal(x.row.incoming.status,'ready');assert.equal(x.draws,0);const old=x.row.incoming;
 revokeIncomingAccess(x,'available');root.errors.length=0;
 await defenseReconcile(x,'refresh-confirmed');assert.deepEqual(root.errors,[]);assert.equal(x.draws,0);assert.equal(x.row.incoming.status,'awaiting_defense');
 assert.deepEqual(x.row.supersededOffers[0].offer,old);assert.equal(x.row.incoming.review,undefined);
 assert.equal(f.rules.fear.readPool('c').reserved,1);
 const before=root.sent.length;f.restart();await defenseReconcile(x,'resume-refreshed');
 assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,before);assert.equal(x.draws,0);
});

test('clicking current but mechanically stale defense control automatically presents new review instead of claiming dice',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','prior-review');
 const control=x.last,prior=x.row.incoming,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:13};return pc;};
 await x.press(control,'confirm','stale-click');assert.deepEqual(root.errors,[]);assert.equal(x.draws,0);
 assert.equal(x.row.incoming.offerRevision,2);assert.equal(x.row.incoming.terms.evasion,13);assert.equal(x.row.incoming.review,undefined);assert.deepEqual(x.row.supersededOffers[0].offer,prior);
 assert.match(root.replies.at(-1).content,/Review the new private defense controls/);
 assert.match(x.last.content,/Evasion is 13/);assert.equal(f.rules.fear.readPool('c').reserved,1);
});
test('clicking revoked attack review cancels the obsolete interruption without claiming a defense or rolling',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);
 const old=x.last;revokeIncomingAccess(x);await x.press(old,'review','revoked-click');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,0);assert.equal(x.row.status,'cancelled');assert.equal(x.row.incoming.review,undefined);
 assert.equal(f.rules.inspectGmRollPass('c',q,f.options).status,'ready');assert.equal(f.rules.fear.readPool('c').reserved,0);
 assert.match(root.replies.at(-1).content,/original roll is available/);
});
test('incoming result, Fear spend and completed entropy audit are one atomic write',async t=>{
 const x=await fixture(t),{f,root,q}=x;await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','review');
 await fault(x,'vk3_fear_reservations',"json_extract(NEW.data,'$.incoming.drawAttempt.status')='recorded'",()=>x.press(x.last,'confirm','audit-commit-fault'));
 assert.ok(root.errors.length);assert.equal(x.draws,2);assert.equal(x.row.incoming.result??null,null);assert.equal(x.row.incoming.drawAttempt.status,'held');assert.deepEqual(x.row.incoming.drawAttempt.faces,[{sides:20,value:12},{sides:6,value:4}]);assert.equal(f.rules.fear.readPool('c').amount,5);assert.equal(f.rules.fear.readPool('c').reserved,1);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);
 root.errors.length=0;const count=root.sent.length;f.restart();await defenseReconcile(x,'resume-audit-fault');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(root.sent.length,count);assert.match(root.replies.at(-1).content,/uncertain outcome/);assert.equal(f.rules.fear.readPool('c').amount,5);
});

// SRD p. 73 Resilient: the existing private owner defense flow generates
// and reports the actual last-slot die, after the GM hit and owner choice.
test('last-slot Armor uses existing private defense control and reports actual saved die',async t=>{
 for(const face of [6,1]){
  const x=await fixture(t,{armorMarked:3,lastSlotFace:face}),{f,root,q}=x;
  await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');
  assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.match(x.last.content,/last Armor Slot, roll a d6/);
  const used=await x.press(x.last,'armor','last-slot-choice');
  assert.deepEqual(root.errors,[]);assert.equal(x.draws,3);
  const receipt=f.rules.readIncomingDamage('c',x.row.incoming.terms.id);
  assert.equal(receipt.outcome.lastSlotRoll.face,face);assert.equal(receipt.outcome.lastSlotRoll.waived,face===6);
  assert.equal(receipt.after.hp.current,0);assert.equal(receipt.after.armorSlots.current,face===6?3:4);
  assert.match(root.replies.at(-1).content,new RegExp('Armor marked: '+(face===6?0:1)+'. Last-slot Armor d6: '+face));
  assert.equal(x.row.status,'completed');
  f.restart();root.client.emit('interactionCreate',used);await root.root.drain();assert.equal(x.draws,3);assert.deepEqual(f.rules.readIncomingDamage('c',x.row.incoming.terms.id),receipt);
 }
});

test('Lined Armor privately offers Stress negation only for payable Minor damage',async t=>{
 const x=await fixture(t,{lined:true,armorMarked:3,stressMarked:5}),{f,root,q}=x;
 await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);
 assert.deepEqual(x.last.components[0].components.map(b=>b.label),['Take damage without Armor','Mark 1 Stress to negate Minor damage']);
 const used=await x.press(x.last,'stress','lined-choice');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);
 const damage=f.rules.readIncomingDamage('c',x.row.incoming.terms.id);
 assert.equal(damage.outcome.hpMarks,0);assert.equal(damage.after.armorSlots.current,3);assert.equal(damage.outcome.stressMarked,1);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,6);assert.match(root.replies.at(-1).content,/Stress marked: 1/);
 assert.equal(x.row.status,'completed');f.restart();root.client.emit('interactionCreate',used);await root.root.drain();assert.equal(x.draws,2);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,6);
});

test('SRD p. 73 Painful Armor discloses compulsory Stress and settles the mark once through owner defense',async t=>{
 for(const [decision,expectedArmor,expectedStress,expectedHp] of [['armor',1,6,0],['noarmor',0,5,1]]){
  const x=await fixture(t,{painful:true,stressMarked:5}),{f,root,q}=x;
  await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');
  assert.deepEqual(root.errors,[]);assert.match(x.last.content,/Painful: marking an Armor Slot also marks 1 Stress/);
  const event=await x.press(x.last,decision,'painful-choice');assert.deepEqual(root.errors,[]);
  const r=f.rules.readIncomingDamage('c',x.row.incoming.terms.id);assert.equal(r.after.armorSlots.current,expectedArmor);assert.equal(r.after.hp.current,expectedHp);
  assert.equal(f.rules.readPcLife('c','pc').life.stress.current,expectedStress);assert.equal(x.draws,2);
  f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.equal(x.draws,2);assert.deepEqual(f.rules.readIncomingDamage('c',x.row.incoming.terms.id),r);
 }
});

test('SRD p.73 Absorbing uses the observed private incoming damage choice without extra dice',async t=>{
 const x=await fixture(t,{absorbing:true,armorMarked:2}),{f,root,q}=x;await root.root.fearDefense.begin('c',q);
 await x.press(x.last,'review','review');await x.press(x.last,'confirm','confirm');assert.deepEqual(root.errors,[]);
 assert.equal(x.row.incoming.terms.damageType,'magic');assert.match(x.last.content,/Absorbing/);
 const armor=x.last;assert.ok(armor.components[0].components.some(b=>b.custom_id.endsWith(':noarmor_recover')));
 assert.ok(!armor.components[0].components.some(b=>b.custom_id.endsWith(':armor_recover')));
 const used=await x.press(armor,'noarmor_recover','recover');assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,1);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,1);assert.equal(x.draws,3);
 assert.match(root.replies.at(-1).content,/Armor cleared: 1/);f.restart();root.client.emit('interactionCreate',used);await root.root.drain();assert.equal(x.draws,3);assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,1);
});

test('SRD pp. 50,58,67 Parry shares the confirmed NPC attack damage dice claim and replay',async t=>{
 for(const name of ['Bladed Fan','Parrying Dagger'])await t.test(name,async t=>{
  const x=await fixture(t,{parry:name}),{f,root,q}=x;
  await root.root.fearDefense.begin('c',q);
  assert.equal(x.draws,0);
  await x.press(x.last,'review','parry-review');
  assert.match(x.last.content,/Parry/);
  const confirm=await x.press(x.last,'confirm','parry-confirm');
  assert.deepEqual(root.errors,[]);
  assert.equal(x.draws,4);
  assert.equal(x.row.incoming.result.damage.total,2);
  assert.deepEqual(x.row.incoming.result.damage.damageDiceDefense.discarded,[4]);
  assert.match(x.last.content,/Parry discarded damage faces: 4/);
  f.restart();root.client.emit('interactionCreate',confirm);await root.root.drain();
  assert.equal(x.draws,4);
  const done=await x.press(x.last,'noarmor','parry-damage');
  assert.deepEqual(root.errors,[]);
  assert.equal(f.rules.readPcDefenses('c','pc').hp.current,1);
  assert.equal(x.row.status,'completed');
  f.restart();root.client.emit('interactionCreate',done);await root.root.drain();
  assert.equal(x.draws,4);
  assert.equal(f.rules.readPcDefenses('c','pc').hp.current,1);
 });
});
 // SRD pp. 73-74: pre-attack expenditure and damage mitigation are separate.
test('Armor pre-attack defense privately spends before dice and never replays cost',async t=>{
 for(const [kind,max] of [['attack_disadvantage',4],['evasion_die',7]])for(const hit of [true,false])await t.test(kind+' '+hit,async t=>{
  const x=await fixture(t,{preDefense:kind,armorMarked:max-1,hit}),{f,root,q}=x;
  await root.root.fearDefense.begin('c',q);
  await x.press(x.last,'review','pre-review');
  assert.equal(x.draws,0);assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,max-1);
  assert.ok(x.last.components[0].components.some(b=>b.custom_id.endsWith(':prearmor')));
  const event=await x.press(x.last,'prearmor','pre-choice');
  assert.deepEqual(root.errors,[]);
  const r=x.row.incoming.result;
  assert.equal(r.roll.success,hit);
  assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,max);
  assert.equal(r.preAttackDefense.after.armorSlots.current,max);
  assert.equal(r.preAttackDefense.before.armorSlots.current,max-1);
  assert.equal(f.rules.fear.readPool('c').amount,4);
  if(kind==='evasion_die'){assert.equal(r.preAttackDefense.face,4);assert.equal(r.roll.difficulty,16);assert.deepEqual(x.row.incoming.drawAttempt.faces[0],{sides:4,value:4});}
  else{assert.equal(r.roll.faces.length,2);assert.equal(r.roll.difficulty,12);}
  const draws=x.draws;
  f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.equal(x.draws,draws);
  if(hit){assert.ok(!x.last.components[0].components.some(b=>b.custom_id.endsWith(':armor')));await x.press(x.last,'noarmor','pre-no-armor');assert.deepEqual(root.errors,[]);}
  assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,max);assert.equal(x.row.status,'completed');
 });
});
test('Armor pre-attack defense is not offered with exhausted slots',async t=>{
 const x=await fixture(t,{preDefense:'attack_disadvantage',armorMarked:4});
 await x.root.root.fearDefense.begin('c',x.q);await x.press(x.last,'review','pre-review');
 assert.ok(!x.last.components[0].components.some(b=>b.custom_id.endsWith(':prearmor')));
 assert.equal(x.draws,0);
});

test('SRD p. 74 Burning triggers on a Melee hit or miss and never at Close',async t=>{
 for(const [range,hit] of [['Melee',true],['Melee',false],['Close',true]])await t.test(range+' '+hit,async t=>{
  const x=await fixture(t,{burning:true,burningRange:range,hit}),{f,root,q}=x;
  const read=()=>f.rules.inspectEncounterNpc('c','s','npc',f.options);
  const before=read();
  await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','burn-review');
  assert.equal(x.draws,0);assert.deepEqual(read(),before);
  const event=await x.press(x.last,'confirm','burn-confirm');
  assert.deepEqual(root.errors,[]);
  const result=x.row.incoming.result;
  assert.equal(result.roll.success,hit);
  assert.equal(read().stress.current,before.stress.current+Number(range==='Melee'));assert.equal(read().hp.current,before.hp.current);
  if(range==='Melee'){assert.equal(result.attackStress.stressMarked,1);assert.equal(result.attackStress.hpMarked,0);}
  else assert.equal(result.attackStress,undefined);
  const saved=read(),draws=x.draws;
  f.restart();root.client.emit('interactionCreate',event);await root.root.drain();
  assert.equal(x.draws,draws);assert.deepEqual(read(),saved);
  if(hit){await x.press(x.last,'noarmor','burn-noarmor');assert.deepEqual(root.errors,[]);}
  assert.equal(x.row.status,'completed');assert.deepEqual(read(),saved);
 });
});

test('SRD pp. 50,74,93 Burning overflow defeats a zero-Stress Minion without redrawing or cancelling the completed attack',async t=>{
 const x=await fixture(t,{burning:true,burningProfile:'adversary:pale-court-thrall',hit:false}),{f,root,q}=x;
 const read=()=>f.rules.inspectEncounterNpc('c','s','npc',f.options);
 const before=read();assert.equal(before.stress.max,0);assert.equal(before.hp.current,1);
 await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','burn-review');
 const event=await x.press(x.last,'confirm','burn-overflow');
 const result=x.row.incoming.result;
 assert.equal(result.roll.success,false);assert.equal(result.attackStress.hpMarked,1);assert.equal(result.attackStress.stressMarked,0);
 assert.equal(read().hp.current,0);assert.equal(x.row.status,'completed');
 // The interrupted Jinx targeted the now-defeated NPC. The existing continuation
 // review must hold it rather than authorize a roll against a dead target.
 assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');assert.match(root.replies.at(-1).content,/misses/);
 const saved=read(),draws=x.draws;
 f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.equal(x.draws,draws);assert.deepEqual(read(),saved);
});

test('Burning attacker Stress, Fear and attack result roll back together after failed result write',async t=>{
 const x=await fixture(t,{burning:true}),{f,root,q}=x;
 const read=()=>f.rules.inspectEncounterNpc('c','s','npc',f.options),before=read();
 await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','burn-review');
 await fault(x,'vk3_fear_reservations',"json_extract(NEW.data,'$.incoming.drawAttempt.status')='recorded'",()=>x.press(x.last,'confirm','burn-fault'));
 assert.ok(root.errors.length);assert.equal(x.row.incoming.drawAttempt.status,'held');assert.equal(x.row.incoming.result??null,null);
 assert.deepEqual(read(),before);assert.equal(f.rules.fear.readPool('c').amount,5);
 const draws=x.draws;root.errors.length=0;f.restart();await defenseReconcile(x,'burn-reconcile');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,draws);assert.deepEqual(read(),before);assert.match(root.replies.at(-1).content,/uncertain outcome/);
});

test('SRD p.74 HP-mark retaliation rolls only on actual marks and settles once',async t=>{
 for(const [face,choice,hit] of [[4,'noarmor',true],[1,'noarmor',true],[4,'armor',true],[4,'noarmor',false]])await t.test(face+' '+choice+' '+hit,async t=>{
  const x=await fixture(t,{retaliationFace:face,hit}),{f,root,q}=x;
  const read=()=>f.rules.inspectEncounterNpc('c','s','npc',f.options),before=read();
  await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','ret-review');await x.press(x.last,'confirm','ret-confirm');
  assert.deepEqual(root.errors,[]);assert.deepEqual(read(),before);
  if(!hit){assert.equal(x.row.status,'completed');assert.equal(x.draws,1);return;}
  const draws=x.draws,event=await x.press(x.last,choice,'ret-choice');
  assert.deepEqual(root.errors,[]);
  const r=f.rules.readIncomingDamage('c',x.row.incoming.terms.id),trigger=choice==='noarmor';
  assert.equal(r.outcome.hpMarks,Number(trigger));assert.equal(x.draws,draws+Number(trigger));
  assert.equal(read().stress.current,before.stress.current+Number(trigger&&face===4));
  if(trigger){assert.equal(r.outcome.retaliationRoll.face,face);assert.equal(r.outcome.retaliationRoll.hpMarks,1);}else assert.equal(r.outcome.retaliationRoll,undefined);
  const saved=read(),afterDraws=x.draws;f.restart();root.client.emit('interactionCreate',event);await root.root.drain();
  assert.deepEqual(read(),saved);assert.equal(x.draws,afterDraws);assert.equal(x.row.status,'completed');
 });
});

test('SRD pp. 67-68 Deflecting pays one Armor before the attack, uses the printed score basis and never redraws',async t=>{
 for(const [name,hit,marked,bonus] of [['Eldritch Vambrace',true,1,4],['Eldritch Vambrace',false,3,4],['Buckler',true,1,2],['Buckler',false,3,0]])await t.test(name+' '+hit+' '+marked,async t=>{
  const x=await fixture(t,{deflecting:name,hit,armorMarked:marked}),{f,root,q}=x;
  await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','deflect-review');
  assert.equal(x.draws,0);assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,marked);
  assert.ok(x.last.components[0].components.some(b=>b.label==='Mark Armor: +'+bonus+' Evasion'));
  const event=await x.press(x.last,'prearmor','deflect-choice');
  assert.deepEqual(root.errors,[]);
  const r=x.row.incoming.result;
  assert.equal(r.roll.success,hit);assert.equal(r.roll.difficulty,12+bonus);
  assert.equal(r.roll.faces.length,1);assert.equal(r.preAttackDefense.face,undefined);
  assert.equal(r.preAttackDefense.before.armorSlots.current,marked);
  assert.equal(r.preAttackDefense.after.armorSlots.current,marked+1);
  assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,marked+1);
  assert.equal(f.rules.fear.readPool('c').amount,4);
  assert.match(root.replies.at(-1).content,new RegExp('Evasion for this attack: '+(12+bonus)));
  const draws=x.draws;f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.equal(x.draws,draws);
  if(hit){await x.press(x.last,'noarmor','deflect-noarmor');assert.deepEqual(root.errors,[]);}
  assert.equal(x.row.status,'completed');assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,marked+1);
 });
});
test('Deflecting is optional and exhausted Armor has no paid pre-attack option',async t=>{
 for(const marked of [1,4])await t.test('marked '+marked,async t=>{
  const x=await fixture(t,{deflecting:'Buckler',armorMarked:marked,hit:false}),{f,root,q}=x;
  await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','deflect-review');
  assert.equal(x.last.components[0].components.some(b=>b.custom_id.endsWith(':prearmor')),marked<4);
  await x.press(x.last,'confirm','deflect-decline');assert.deepEqual(root.errors,[]);
  assert.equal(x.row.incoming.result.roll.difficulty,12);assert.equal(x.row.incoming.result.preAttackDefense,undefined);
  assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,marked);
  assert.equal(x.draws,1);
 });
});

test('HP-mark retaliation holds claimed entropy and rolls back both resource ledgers after a failed receipt write',async t=>{
 const x=await fixture(t,{retaliationFace:4}),{f,root,q}=x;
 const read=()=>f.rules.inspectEncounterNpc('c','s','npc',f.options),before=read();
 await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','ret-fault-review');await x.press(x.last,'confirm','ret-fault-confirm');
 const attack=x.row.incoming.terms.id,pc=f.rules.readPcDefenses('c','pc'),draws=x.draws;
 await fault(x,'vk3_action_events',"json_extract(NEW.data,'$.kind')='incoming_damage'",()=>x.press(x.last,'noarmor','ret-fault-choice'),'INSERT');
 assert.ok(root.errors.length);assert.equal(x.draws,draws+1);assert.deepEqual(read(),before);assert.deepEqual(f.rules.readPcDefenses('c','pc'),pc);assert.equal(f.rules.readIncomingDamage('c',attack),null);
 root.errors.length=0;f.restart();await defenseReconcile(x,'ret-fault-reconcile');
 assert.equal(x.draws,draws+1);assert.deepEqual(read(),before);assert.deepEqual(f.rules.readPcDefenses('c','pc'),pc);assert.equal(f.rules.readIncomingDamage('c',attack),null);
});

test('SRD pp.73-74 voluntary Armor payments settle mandatory mark effects before attack entropy',async t=>{
 for(const spec of [
  {markRider:'hope',hope:3,hit:true},{markRider:'hope',hope:6,hit:false},
  {markRider:'stress',stressMarked:2,hit:true},{markRider:'stress',stressMarked:5,hit:false},
  {markRider:'stress',stressMarked:6,hpMarked:2,hit:false},
  {markRider:'stress',stressMarked:6,hpMarked:5,hit:false}
 ])await t.test(JSON.stringify(spec),async t=>{
  const x=await fixture(t,{deflecting:'Buckler',...spec}),{f,root,q}=x;
  const read=()=>f.rules.readPcLife('c','pc'),before=read();
  await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','mark-review');
  const lethal=spec.hpMarked===5;
  assert.equal(x.last.components[0].components.some(b=>b.custom_id.endsWith(':prearmor')),!lethal);
  assert.equal(x.draws,0);assert.deepEqual(read(),before);
  if(lethal){assert.match(x.last.content,/final HP/);return;}
  const e=await x.press(x.last,'prearmor','mark-payment');assert.deepEqual(root.errors,[]);
  const r=x.row.incoming.result,after=read(),effects=r.preAttackDefense.markEffects;
  assert.equal(r.roll.success,spec.hit);assert.equal(after.defenses.armorSlots.current,before.defenses.armorSlots.current+1);
  assert.equal(after.hope.hope,before.hope.hope+Number(spec.markRider==='hope'&&before.hope.hope<before.hope.cap));
  assert.equal(after.life.stress.current,before.life.stress.current+Number(spec.markRider==='stress'&&before.life.stress.current<before.life.stress.max));
  assert.equal(after.defenses.hp.current,before.defenses.hp.current+Number(spec.markRider==='stress'&&before.life.stress.current===before.life.stress.max));
  assert.deepEqual(effects.before,before);assert.deepEqual(effects.after,after);
  if(spec.stressMarked===5){assert.equal(effects.newVulnerable,true);assert.equal(r.preAttackDefense.postPayment.advantage,true);assert.equal(r.roll.faces.length,2);}
  const draws=x.draws;f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(read(),after);assert.equal(x.draws,draws);
  if(spec.hit){await x.press(x.last,'noarmor','mark-noarmor');assert.deepEqual(root.errors,[]);}
  assert.equal(x.row.status,'completed');
 });
});

test('SRD pp.67-68,74 paid Deflecting and actual HP retaliation retain separate trigger timing',async t=>{
 const x=await fixture(t,{retaliationFace:4,deflecting:'Buckler',armorMarked:0,hit:true}),{f,root,q}=x;
 const read=()=>f.rules.inspectEncounterNpc('c','s','npc',f.options),before=read();
 await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','combined-review');
 assert.equal(x.draws,0);assert.ok(x.last.components[0].components.some(b=>b.custom_id.endsWith(':prearmor')));
 await x.press(x.last,'prearmor','combined-pay');assert.deepEqual(root.errors,[]);
 assert.equal(x.row.incoming.result.roll.success,true);assert.equal(f.rules.readPcDefenses('c','pc').armorSlots.current,1);assert.deepEqual(read(),before);
 const draws=x.draws,e=await x.press(x.last,'noarmor','combined-hit');assert.deepEqual(root.errors,[]);
 const r=f.rules.readIncomingDamage('c',x.row.incoming.terms.id);
 assert.equal(r.outcome.hpMarks,1);assert.equal(r.outcome.retaliationRoll.face,4);assert.equal(read().stress.current,before.stress.current+1);assert.equal(x.draws,draws+1);
 const saved=read();f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(read(),saved);assert.equal(x.draws,draws+1);
});
test('SRD pp.73-74 voluntary Armor mark riders roll back with a failed attack receipt',async t=>{
 const x=await fixture(t,{markRider:'hope',deflecting:'Buckler'}),{f,root,q}=x,before=f.rules.readPcLife('c','pc');
 await root.root.fearDefense.begin('c',q);await x.press(x.last,'review','mark-fault-review');
 await fault(x,'vk3_fear_reservations',"json_extract(NEW.data,'$.incoming.drawAttempt.status')='recorded'",()=>x.press(x.last,'prearmor','mark-fault'));
 assert.ok(root.errors.length);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.equal(f.rules.fear.readPool('c').amount,5);assert.equal(x.row.incoming.drawAttempt.status,'held');
 const draws=x.draws;root.errors.length=0;f.restart();await defenseReconcile(x,'mark-fault-reconcile');assert.equal(x.draws,draws);assert.deepEqual(f.rules.readPcLife('c','pc'),before);
});
