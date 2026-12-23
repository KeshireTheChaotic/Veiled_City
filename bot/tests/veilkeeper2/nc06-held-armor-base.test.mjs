// NC6 independent check: NC2 859fb1db held-feature Armor base profile
// through the registered incoming-damage path. Thrall hit: d20 12, 1d6+2 face 4 = 6 physical.
import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {armorProfile,nativeStaticArmorDefense} from '../../src/v2/rules/srd-armor-profiles.js';
const rows=[['Warded Coat',1,1,5,12,3,'Insulated'],['Ghostglass Coat',3,5,11,29,5,'Phase-Lined'],["Hawkguard's Mantle",2,2,9,20,4,'Gliding'],['Rosewild Armor',2,2,11,23,5,'Hopeful'],['Gilded Sunplate',2,2,12,26,5,'Resplendent'],['Cloverweave Cloak',3,5,11,27,5,'Fortune-Favored'],['Dragonscale Armor',3,5,11,27,5,'Impenetrable'],['Deep-Forged Coral Armor',3,5,13,35,6,'Aquatic'],['Darkweave Shroud',4,8,13,36,5,'Ghostwalker'],['Veritas Opal Armor',4,8,13,36,6,'Truthseeking'],['Resonant Harness',4,8,15,40,7,'Vitreous']];
const sev=(d,ma,se)=>d>=se?3:d>=ma?2:d>0?1:0;
for(const [name,tier,level,major,severe,score,held] of rows)test('held '+name+' settles base Armor only',async t=>{
 const item={id:'armor',name,category:'armor',tier,equipped:true};
 const p=armorProfile(item);assert.deepEqual([p.major,p.severe,p.score,p.heldFeature],[major,severe,score,held]);
 const th={major:major+level,severe:severe+level};
 assert.equal(nativeStaticArmorDefense({inventory:[item],level,thresholds:th,resources:{armor:{max:score,current:0}}},'physical'),null,'no special defense source');
 const f=await nativeFeatureUseFixture(t,{armorMax:score,armorMarked:0,level,hope:3}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:th,inventory:[item]};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const q=f.prepare({atomic:true}).request.id;
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'incoming-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 let draws=0;root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws++;return sides===20?12:sides===6?4:1;};
 f.restart();f.rules.inspectFeatureUseBinding('c',q,f.options);await root.root.rolls.publish('c',q);
 const cur=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));f.rules.recordGmAttackDecision(cur,{campaignId:'c',requestRef:q,npcId:'npc'},f.options);
 const press=async(message,decision,id)=>{const b=message.components[0].components.find(b=>b.custom_id.endsWith(':'+decision));root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId:b.custom_id,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async()=>{},reply:async()=>{}});await root.root.drain();};
 const before=f.rules.readPcLife('c','pc');
 await root.root.fearDefense.begin('c',q);await press(root.sent.at(-1),'review','review');await press(root.sent.at(-1),'confirm','confirm');
 assert.deepEqual(root.errors,[]);
 const prompt=root.sent.at(-1);
 assert.match(prompt.content,/Damage 6 physical/);
 const labels=prompt.components.flatMap(r=>r.components.map(b=>b.custom_id.split(':').at(-1)));
 assert.deepEqual(labels.sort(),['armor','noarmor'],'only ordinary Armor choice; held feature offers nothing');
 await press(prompt,'armor','armor');assert.deepEqual(root.errors,[]);
 const d=f.rules.readPcDefenses('c','pc');
 assert.equal(d.hp.current,Math.max(0,sev(6,th.major,th.severe)-1),'base thresholds, one-step Armor reduction');
 assert.equal(d.armorSlots.current,1);assert.equal(d.armorSlots.max,score);assert.equal(draws,2);
 const after=f.rules.readPcLife('c','pc');assert.deepEqual(after.hope,before.hope);assert.equal(after.life.stress.current,before.life.stress.current,'no held-feature Stress/Hope effect');
});
