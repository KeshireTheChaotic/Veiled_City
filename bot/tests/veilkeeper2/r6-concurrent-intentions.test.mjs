import test from 'node:test';
import assert from 'node:assert/strict';
import {PermissionsBitField,PermissionFlagsBits as P,ChannelType} from 'discord.js';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {openTurnStore} from '../../src/v2/turn-store.js';
import {join} from 'node:path';
async function fixture(t,{editDuring=false}={}){
 let turns;t.after(()=>turns?.close());
 const packets=[],messages=new Map(),other={id:'pc2',guild_id:'c',owner_user_id:'v',status:'active',name:'Sable',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',extraCharacters:[other],provider:{generate:async p=>{
  packets.push(p);
  if(editDuring&&p.context.queued_player_statement_refs?.length)messages.get('peer').content='I wait rather than attempt the latch.';
  return {text:'The latch rattles. Beyond it, a faint voice answers.'};
 }}});
 const list=f.repository.listCharacters;f.repository.listCharacters=(c,u)=>list().filter(ch=>ch.guild_id===c&&(!u||ch.owner_user_id===u));
 f.members.set('v',{id:'v',permissions:new PermissionsBitField([]),roles:{cache:new Map()}});f.guild.memberCount=f.members.size;
 f.channel.permissionsFor=who=>new PermissionsBitField(['bot','u'].includes(who.id??who)?[P.ViewChannel,P.SendMessages]:[]);
 const party={id:'party',guildId:'c',type:ChannelType.GuildText,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages]),messages:{fetch:async({message})=>{const row=messages.get(message)??f.sent.find(m=>m.id===message);if(!row)throw new Error('Unknown party message');return row;}},send:async body=>{const m={...structuredClone(body),id:'party-'+(f.sent.length+1),guildId:'c',channelId:'party',author:{id:'bot',bot:true},webhookId:null,system:false};f.sent.push(m);return m;}};
 const priv={...party,id:'priv-v',permissionsFor:who=>new PermissionsBitField(['bot','v'].includes(who.id??who)?[P.ViewChannel,P.SendMessages]:[]),send:async body=>{const m={...structuredClone(body),id:'private-v-'+(f.sent.length+1),guildId:'c',channelId:'priv-v',author:{id:'bot',bot:true},webhookId:null,system:false};f.sent.push(m);return m;}};
 f.guild.channels.fetch=async id=>id==='party'?party:id==='priv-v'?priv:f.channel;
 const {revision,authorityRevision,participantRevisions,...scene}=f.root.sceneStore.readers.readScene('c','s');
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'party-setup',records:[
 {kind:'scene',expectedRevision:Number(revision),data:{...scene,participants:[...scene.participants,{actorId:'pc2',userId:'v',presence:'present'}]}},
 {kind:'actor',expectedRevision:null,data:{id:'pc2',campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:'v',controllerUserId:'v',controlRole:'owner'}},
 {kind:'channel',expectedRevision:null,data:{id:'party',campaignId:'c',sceneId:'s',kind:'party',permissionsVerified:true,recipientIds:['u','v'],writerIds:['u','v']}},
 {kind:'channel',expectedRevision:null,data:{id:'priv-v',campaignId:'c',sceneId:'s',kind:'private',ownerUserId:'v',permissionsVerified:true,recipientIds:['v'],writerIds:['v']}}]},{check(){}});
 f.root.actionStore.initializeHope({campaignId:'c',actorId:'pc2',ownerUserId:'v',hope:3,cap:6},{check(){}});
 f.root.actionStore.initializePcDefenses({campaignId:'c',actorId:'pc2',ownerUserId:'v',controlRevision:'1',hp:{current:0,max:6},armorSlots:{current:0,max:3}},{check(){}});
 f.root.actionStore.initializePcLife({campaignId:'c',actorId:'pc2',ownerUserId:'v',controlRevision:'1',sourceRef:'extra-profile',sourceRevision:'1',level:2,stress:{current:0,max:6}},{check(){}});
 turns=openTurnStore(join(f.directory,'turns.sqlite'));
 function emit(id,channelId,user,content){const message={id,guildId:'c',channelId,author:{id:user,bot:false},content,webhookId:null,system:false};messages.set(id,message);f.client.emit('messageCreate',message);}
 return {f,packets,turns,emit};
}
test('same-audience queued party declarations enter scoped context but each retains its own turn; private peers never leak',async t=>{
 const {f,packets,turns,emit}=await fixture(t);
 emit('first','party','u','I listen at the door.');
 emit('peer','party','v','I attempt the latch.');
 emit('secret','priv-v','v','PRIVATE-INTENTION-CANARY');
 await f.root.drain();assert.deepEqual(f.errors,[]);assert.equal(packets.length,3);
 const first=packets[0].context,ref=first.queued_player_statement_refs[0];
 assert.equal(first.utterance,'I listen at the door.');assert.equal(first.queued_player_statement_refs.length,1);
 assert.equal(first.records.find(r=>r.ref===ref).text,'I attempt the latch.');
 assert.equal(first.records.find(r=>r.ref===ref).authorship.same_controller_view,false);
 assert.ok(!JSON.stringify(packets.slice(0,2)).includes('PRIVATE-INTENTION-CANARY'));
 assert.equal(packets[1].context.utterance,'I attempt the latch.');assert.equal(packets[2].context.utterance,'PRIVATE-INTENTION-CANARY');
 assert.deepEqual(f.sent.map(m=>m.channelId),['party','party','priv-v']);
 const draft=turns.inspectNative('c',first.source_ref).data.draft;
 assert.ok(draft.contextDependencies.some(m=>m.records.some(r=>r.ref===ref)));
 assert.equal(f.root.actionStore.readHope('c','pc2').hope,3);
});
test('edited queued statement revokes the dependent earlier publication rather than silently resolving it',async t=>{
 const {f,packets,turns,emit}=await fixture(t,{editDuring:true});
 emit('first','party','u','I listen at the door.');
 emit('peer','party','v','I attempt the latch.');
 await f.root.drain();
 assert.ok(packets[0].context.queued_player_statement_refs.length);
 assert.notEqual(turns.inspectNative('c',packets[0].context.source_ref).status,'published');
 assert.ok(f.errors.length);
});

test('party spotlight uses only confirmed same-channel narration and invites less-addressed owners without imposing initiative',async t=>{
 const {f,packets,emit}=await fixture(t);
 emit('a','party','u','I listen.');await f.root.drain();
 emit('b','party','u','I ask about the noise.');await f.root.drain();
 emit('secret-count','priv-v','v','PRIVATE-FAIRNESS-CANARY');await f.root.drain();
 f.restart();
 emit('c','party','u','I wait for an answer.');await f.root.drain();
 assert.deepEqual(f.errors,[]);
 const context=packets.at(-1).context.spotlight_opportunities;
 assert.equal(context.current_actor_ref,'pc');assert.equal(context.visible_history_turns,2);assert.equal(context.advisory_only,true);
 assert.equal(context.participants.find(p=>p.actor_ref==='pc').recent_addressed_turns,2);
 assert.equal(context.participants.find(p=>p.actor_ref==='pc2').recent_addressed_turns,0);
 assert.deepEqual(context.underrepresented_actor_refs,['pc2']);
 assert.ok(!JSON.stringify(packets.at(-1)).includes('PRIVATE-FAIRNESS-CANARY'));
 assert.equal(f.sent.length,4);
 emit('d','party','v','I answer.');await f.root.drain();
 assert.deepEqual(f.errors,[]);assert.equal(packets.at(-1).context.utterance,'I answer.');assert.equal(packets.at(-1).context.spotlight_opportunities.current_actor_ref,'pc2');
});
test('pending mechanical choices are disclosed only to their exact owner private audience',async t=>{
 const {f,packets,emit}=await fixture(t);
 const pending='PRIVATE-PENDING-ROLL-CANARY';
 f.root.actionStore.create({id:pending,campaignId:'c',sceneId:'s',actorId:'pc2',ownerUserId:'v',sourceRef:'private-preparation',sourceRevision:'1',kind:'ordinary_roll'},{check(){}});
 emit('private-status','priv-v','v','What remains unresolved?');await f.root.drain();
 assert.deepEqual(f.errors,[]);
 const p=packets.at(-1).context.spotlight_opportunities.own_pending_rolls[0];
 assert.equal(p.request_ref,pending);assert.equal(p.status,'pending');assert.equal(p.source_current,false);assert.equal(p.entropy_status,'not_claimed');
 emit('public-status','party','v','I look around.');await f.root.drain();
 emit('other-owner','party','u','I look around too.');await f.root.drain();
 assert.deepEqual(f.errors,[]);
 assert.ok(!JSON.stringify(packets.slice(1)).includes(pending));
 assert.equal(f.root.actionStore.read('c',pending).status,'pending');
});
