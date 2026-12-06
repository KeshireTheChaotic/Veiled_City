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
 let wireHook=null;const raw=[],client=new Client({intents:[],rest:{async makeRequest(url,o){
  const u=new URL(url);raw.push({path:u.pathname,method:o.method,body:typeof o.body==='string'?JSON.parse(o.body):o.body?.get?.('payload_json')?JSON.parse(o.body.get('payload_json')):null,attachment:o.body?.has?.('files[0]')===true});
  if(fail&&o.method!=='GET')throw Error('fixture delivery response lost');if(wireHook&&o.method!=='GET')wireHook();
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
 return {client,raw,event,message,channel,setWireHook:v=>wireHook=v,mutate(v){if('name'in v)name=v.name;if('type'in v)type=v.type;if('extra'in v)extra=v.extra;if('read'in v)read=v.read;if('write'in v)write=v.write;if('fail'in v)fail=v.fail;},reads:()=>memberReads};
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

test('foreign guild member event is ignored; relevant role update stops before another write',async t=>{
 const f=await fixture(t);let observed=0;
 f.client.on('guildMemberRemove',()=>observed++);f.client.emit('guildMemberRemove',{id:A,guild:{id:OTHER}});
 assert.equal(observed,0);assert.equal(f.guard.status(),'active');
 await assert.rejects(()=>run(f,'messageCreate',f.message(),async()=>{
  f.client.emit('roleUpdate',{id:'10008',guild:{id:G}},{id:'10008',guild:{id:G}});
  await f.client.rest.post(Routes.channelMessages(C),{body:{content:'must not send'}});
 }),/scope unavailable/);
 assert.equal(f.guard.status(),'stopped');assert.deepEqual(f.raw,[]);
});
test('a member addition or same-guild category change conservatively invalidates audience proof',async t=>{
 for(const name of ['guildMemberAdd','channelUpdate']){
  const f=await fixture(t);
  await assert.rejects(()=>run(f,'messageCreate',f.message(),async()=>{
   if(name==='guildMemberAdd')f.client.emit(name,{id:OTHER,guild:{id:G}});
   else f.client.emit(name,{id:OTHER,guildId:G,type:ChannelType.GuildCategory},{id:OTHER,guildId:G,type:ChannelType.GuildCategory});
   await f.client.rest.post(Routes.channelMessages(C),{body:{content:'must not send'}});
  }),/scope unavailable/);
  assert.equal(f.guard.status(),'stopped');assert.deepEqual(f.raw,[]);
 }
});
test('gateway change during an actual outstanding HTTP response cannot authorize delivery or further writes',async t=>{
 const f=await fixture(t);f.setWireHook(()=>{
  f.client.emit('channelDelete',f.channel);
 });
 await assert.rejects(()=>run(f,'messageCreate',f.message(),async()=>{
  await f.client.rest.post(Routes.channelMessages(C),{body:{content:'first synthetic write'}});
 }),/scope unavailable/);
 assert.equal(f.raw.length,1);assert.equal(f.guard.status(),'stopped');
 assert.equal(await run(f,'messageCreate',f.message(),()=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'must not retry'}})),null);
 assert.equal(f.raw.length,1);
});
test('gateway revocation during provider inference discards the result even if REST snapshots are still valid',async t=>{
 const f=await fixture(t);let calls=0;const provider=f.guard.provider({async generate(){calls++;f.client.emit('guildMemberUpdate',{id:A,guild:{id:G}},{id:A,guild:{id:G}});return {text:'stale'};}});
 await assert.rejects(()=>run(f,'messageCreate',f.message(),()=>provider.generate({})),/scope unavailable/);
 assert.equal(calls,1);assert.equal(f.guard.status(),'stopped');assert.deepEqual(f.raw,[]);
});
