import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

async function fixture(t,{hit=true,armorMarked=0,hpMarked=0,deathDice=null,failAttackDraw=false}={}){
 const f=await nativeFeatureUseFixture(t,{armorMarked,hpMarked}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10}};return pc;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const prepared=f.prepare({atomic:true}),q=prepared.request.id;

 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'incoming-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);

 let draws=0;root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws++;if(failAttackDraw&&draws===1)throw new Error("Injected attack entropy fault");if(deathDice&&draws>2)return deathDice[draws-3];return sides===20?(hit?12:1):sides===6?4:draws%2===0?1:12;};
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
