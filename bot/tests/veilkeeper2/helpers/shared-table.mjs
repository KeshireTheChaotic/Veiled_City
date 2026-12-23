import {createHash} from 'node:crypto';
import {ChannelType,PermissionsBitField} from 'discord.js';
/** Adds a party channel, 'table', that both players read and write, beside the fixture's private channels. */
export function openSharedTable(f){
 const root=f.f,readers=['u','u2'],said=[],P=PermissionsBitField.Flags,fetch=root.guild.channels.fetch;
 const channel={id:'table',guildId:'c',type:ChannelType.GuildText,
  permissionsFor:who=>new PermissionsBitField([...readers,'bot'].includes(typeof who==='string'?who:who?.id)?[P.ViewChannel,P.SendMessages]:[]),
  messages:{fetch:async({message})=>said.find(m=>m.id===message)??root.sent.find(m=>m.id===message)},
  send:async body=>{const m={...structuredClone(body),id:'notice-'+(root.sent.length+1),guildId:'c',channelId:'table',author:{id:'bot',bot:true},webhookId:null,system:false};root.sent.push(m);return m;}};
 root.guild.channels.fetch=async id=>id==='table'?channel:fetch(id);
 root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'table',records:[{kind:'channel',expectedRevision:null,data:{id:'table',campaignId:'c',sceneId:'s',kind:'party',permissionsVerified:true,recipientIds:readers,writerIds:readers}}]},{check(){}});
 return {
  // The acting player's statement at the table; its source exists once the bot has read the message.
  statement:(id,text)=>({id:'source:'+createHash('sha256').update(JSON.stringify(['c',id,'pc'])).digest('hex'),messageId:id,text}),
  async say(s){const m={id:s.messageId,guildId:'c',channelId:'table',author:{id:'u',bot:false},content:s.text,webhookId:null,system:false};said.push(m);root.client.emit('messageCreate',m);await root.root.drain();return Object.assign(s,f.options.sourceAuthority.inspectReference(s.id,f.turns.inspectNative('c',s.id).revision));}
 };
}
