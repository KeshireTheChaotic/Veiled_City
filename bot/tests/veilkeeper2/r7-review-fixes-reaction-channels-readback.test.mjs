import test from 'node:test';
import assert from 'node:assert/strict';
import {createDiscordGroupReactionAnnouncements} from '../../src/v2/discord-group-reaction-announcements.js';
import {createAutonomousPublication} from '../../src/v2/autonomous-publication.js';

test('reaction notices are not started when any affected owner lacks a verified private channel',async()=>{
 const input={campaignId:'c',requestRef:'q',triggerRef:'t'},calls=[];
 const row={id:'act',status:'reserved',sceneId:'s',request:input,notices:[{actorId:'a',ownerUserId:'u1',status:'not_started'},{actorId:'b',ownerUserId:'u2',status:'not_started'}]};
 const actionStore={readGroupReactionActivation:()=>row,claimGroupReactionAnnouncement:()=>{calls.push('claim');},commitGroupReactionActivation:()=>{calls.push('commit');}};
 const sceneStore={ownerPrivateChannel:(c,s,u)=>u==='u1'?{id:'ch1'}:null};
 const client={guilds:{fetch:async()=>{calls.push('fetch');throw new Error('no Discord access expected');}}};
 const announcements=createDiscordGroupReactionAnnouncements({client,sceneStore,actionStore,readGmRoleId:()=>null});
 await assert.rejects(announcements.activate(input,{check(){}}),/verified private channel/);
 assert.deepEqual(calls,[],'no notice claimed, sent or committed, so the reservation can still be retired');
});

test('narration readback accepts Discord-trimmed content for later split parts',async()=>{
 const parts=[{index:0,messageId:'m1',text:'First part.'},{index:1,messageId:'m2',text:'\nSecond part.'}];let committed=false;
 const recovery=()=>({request:{guildId:'c',channelId:'ch',sceneId:'s',mode:'party'},parts,source:{recipients:['u']},rowHash:'h',kind:'narrative',commit(){committed=true;}});
 const fn=()=>{throw new Error('unused');};
 const turns={preparePublication:fn,refreshPublication:fn,inspectSend:fn,beginPublication:fn,recordPublicationPart:fn,finishPublication:fn,uncertainPublication:fn,inspectRecovery:async()=>recovery()};
 const messages=new Map(parts.map(p=>[p.messageId,{id:p.messageId,guildId:'c',channelId:'ch',author:{id:'bot',bot:true},content:p.text.trim()}]));
 const channel={id:'ch',guildId:'c',messages:{fetch:async({message})=>messages.get(message)}};
 const publisher=createAutonomousPublication({turns,sceneStore:{readers:{readChannel:()=>null}},audiences:{read:async()=>({channelRecord:{recipientIds:['u']},fingerprint:'f'})},resolveChannel:async()=>channel,readBotUserId:()=>'bot'});
 const result=await publisher.reconcile('c','src');
 assert.equal(result.status,'published');assert.equal(committed,true);
 messages.get('m2').content='Edited.';committed=false;
 await assert.rejects(publisher.reconcile('c','src'),/Exact recorded native narrative readback/);assert.equal(committed,false,'different text still fails readback');
});
