import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

async function fixture(t,{hit=true,armorMarked=0,hpMarked=0}={}){
 const f=await nativeFeatureUseFixture(t,{armorMarked,hpMarked}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10}};return pc;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const prepared=f.prepare({atomic:true}),q=prepared.request.id;

 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'incoming-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);

 let draws=0;root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws++;return sides===20?(hit?12:1):sides===6?4:draws%2===0?1:12;};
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
 assert.equal(x.row.incoming.result.damage.total,6);assert.equal(f.rules.fear.readPool('c').amount,4);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);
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
