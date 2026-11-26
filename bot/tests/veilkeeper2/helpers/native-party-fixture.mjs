import {PermissionsBitField,PermissionFlagsBits as P,ChannelType} from 'discord.js';
import {nativeCostFixture} from './native-cost-root-fixture.mjs';
import {openTurnStore} from '../../../src/v2/turn-store.js';
import {join} from 'node:path';
export async function nativePartyFixture(t,{editDuring=false,provider=null,actualModel=false}={}){
 let turns;t.after(()=>turns?.close());
 const packets=[],messages=new Map(),other={id:'pc2',guild_id:'c',owner_user_id:'v',status:'active',name:'Sable',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeCostFixture(t,{initialCost:false,characterName:'Mira',extraCharacters:[other],actualModel,provider:{generate:async p=>{
  packets.push(p);
  if(editDuring&&p.context.queued_player_statement_refs?.length)messages.get('peer').content='I wait rather than attempt the latch.';
  return provider?provider.generate(p):{text:'The latch rattles. Beyond it, a faint voice answers.'};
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
