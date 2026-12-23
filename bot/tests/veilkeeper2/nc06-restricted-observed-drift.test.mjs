import test from 'node:test';
import assert from 'node:assert/strict';
import {Client,ChannelType,PermissionsBitField,PermissionFlagsBits as P,Routes} from 'discord.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {restrictedQualificationOptions,installRestrictedDiscordQualification} from '../../src/v2/restricted-discord-qualification.js';
import {startNative} from '../../src/v2/native-start.js';

const G='10001',C='10002',B='10003',A='10004',R='10005',OTHER='10006',ID='10007';
const env={VK2_QUALIFICATION_CHANNEL_ID:C,VK2_QUALIFICATION_BOT_ID:B,VK2_QUALIFICATION_READER_IDS:A+','+R,VK2_QUALIFICATION_ACTOR_IDS:A};
function sdk(t){
 const raw=[],client=new Client({intents:[],rest:{async makeRequest(url,o){
  const u=new URL(url);raw.push({path:u.pathname,method:o.method,body:typeof o.body==='string'?JSON.parse(o.body):o.body?.get?.('payload_json')?JSON.parse(o.body.get('payload_json')):null,attachment:o.body?.has?.('files[0]')===true});
  if(fail&&o.method!=='GET')throw Error('fixture delivery response lost');
  return new Response(JSON.stringify({id:ID,channel_id:C}),{status:200,headers:{'content-type':'application/json'}});
 }}});
 client.rest.setToken('fixture-not-live');
 client.user={id:B,bot:true};
 let name='gm-log',type=ChannelType.GuildText,extra=false,read=true,write=true,fail=false,memberReads=0;
 const channel={id:C,guildId:G,get name(){return name;},get type(){return type;},permissionsFor(m){return new PermissionsBitField((m.id!==A||read)?[P.ViewChannel,...(m.id!==A||write?[P.SendMessages]:[])]:[]);}};
 const member=mid=>({id:mid,permissions:new PermissionsBitField(),roles:{cache:new Map()},user:{id:mid,bot:mid===B}});
 const guild={id:G,get memberCount(){return extra?4:3;},channels:{async fetch(id){assert.equal(id,C);return channel;}},roles:{async fetch(){return new Map();}},members:{async list(){memberReads++;return new Map([B,A,R,...(extra?[OTHER]:[])].map(id=>[id,member(id)]));}}};
 client.guilds.fetch=async req=>{assert.equal(req.guild,G);return guild;};
 t.after(()=>{client.rest.clearHashSweeper();client.rest.clearHandlerSweeper();});
 const event=(over={})=>({client,id:ID,guildId:G,channelId:C,channel,user:{id:A,bot:false},applicationId:B,token:'fixture-interaction-token',isButton:()=>true,isChatInputCommand:()=>false,...over});
 const message=(over={})=>({client,id:ID,guildId:G,channelId:C,channel,author:{id:A,bot:false},...over});
 return {client,raw,event,message,channel,mutate(v){if('name'in v)name=v.name;if('type'in v)type=v.type;if('extra'in v)extra=v.extra;if('read'in v)read=v.read;if('write'in v)write=v.write;if('fail'in v)fail=v.fail;},reads:()=>memberReads};
}
async function fixture(t){
 const f=sdk(t),errors=[],guard=installRestrictedDiscordQualification({client:f.client,scope:restrictedQualificationOptions(env,G),onError:e=>errors.push(e.message)});
 let kind='party',recipients=[A,R];
 guard.bindSceneStore({readers:{readChannel:()=>({id:C,campaignId:G,kind,permissionsVerified:true,recipientIds:recipients,writerIds:[A,R]})}});
 await guard.activate();t.after(()=>guard.close());
 return {...f,guard,errors,setKind:v=>kind=v,setRecipients:v=>recipients=v};
}
async function run(f,name,event,fn){
 let work=null;const listener=e=>{work=Promise.resolve().then(()=>fn(e));work.catch(()=>{});};
 f.client.on(name,listener);try{f.client.emit(name,event);await f.guard.drain();return work?await work:null;}finally{f.client.off(name,listener);}
}
for(const mode of ['member-remove','channel-update'])test('NC6 observed '+mode+' invalidates final restricted dispatch refresh',async t=>{
 const f=await fixture(t),guild=await f.client.guilds.fetch({guild:G}),list=guild.members.list,fetchChannel=guild.channels.fetch,fetchRoles=guild.roles.fetch;
 let revoked=false,armed=false,observed=0,snapshot;
 f.client.on(mode==='member-remove'?'guildMemberRemove':'channelUpdate',()=>observed++);
 guild.members.list=async (...args)=>{const rows=await list(...args);if(revoked&&mode==='member-remove')rows.delete(A);snapshot=rows;return rows;};
 guild.channels.fetch=async(...args)=>revoked&&mode==='channel-update'?{...f.channel,name:'changed-route'}:fetchChannel(...args);
 guild.roles.fetch=async(...args)=>{
  const roles=await fetchRoles(...args);
  if(armed&&!revoked){
   // The final refresh has obtained its old member and channel snapshots.
   // Deliver a newer gateway event before that refresh resolves.
   assert.ok(snapshot?.has(A));revoked=true;
   if(mode==='member-remove')f.client.emit('guildMemberRemove',{...snapshot.get(A),guild});
   else f.client.emit('channelUpdate',f.channel,{...f.channel,name:'changed-route'});
  }
  return roles;
 };
 let failure;try{await run(f,'messageCreate',f.message(),async()=>{armed=true;await f.client.rest.post(Routes.channelMessages(C),{body:{content:'Synthetic stale-scope canary'}});});}catch(e){failure=e.message;}
 assert.equal(revoked,true);assert.equal(observed,1);
 console.log('NC6_RESTRICTED_OBSERVED_DRIFT',JSON.stringify({mode,observed,rawWrites:f.raw.filter(r=>r.method==='POST').length,guard:f.guard.status(),failure:failure??null}));
 assert.equal(f.raw.length,0,'An observed route or membership revocation must invalidate an in-flight stale audience refresh');
 assert.equal(f.guard.status(),'stopped');
});
