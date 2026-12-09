// NC6 independent cases for NC7 b05f1760: dispatch-scoped message readback reuse (helpers copied from nc05-restricted-discord-qualification).
import test from 'node:test';
import assert from 'node:assert/strict';
import {Client,ChannelType,PermissionsBitField,PermissionFlagsBits as P,Routes} from 'discord.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {restrictedQualificationOptions,installRestrictedDiscordQualification} from '../../src/v2/restricted-discord-qualification.js';
const G='10001',C='10002',B='10003',A='10004',R='10005',OTHER='10006',ID='10007';
const env={VK2_QUALIFICATION_CHANNEL_ID:C,VK2_QUALIFICATION_BOT_ID:B,VK2_QUALIFICATION_READER_IDS:A+','+R,VK2_QUALIFICATION_ACTOR_IDS:A};
function sdk(t){
 const raw=[],client=new Client({intents:[],rest:{async makeRequest(url,o){
  const u=new URL(url);raw.push({path:u.pathname,method:o.method,body:typeof o.body==='string'?JSON.parse(o.body):o.body?.get?.('payload_json')?JSON.parse(o.body.get('payload_json')):null,attachment:o.body?.has?.('files[0]')===true,reads:memberReads});
  if(driftAfterAck&&o.method==='POST'&&u.pathname.endsWith('/callback'))extra=true;
  if(fail&&o.method!=='GET')throw Object.assign(Error('fixture delivery response lost'),{name:fail==='timeout'?'TimeoutError':'Error'});
  return new Response(JSON.stringify(responseBody??{id:ID,channel_id:C}),{status:responseStatus,headers:{'content-type':'application/json'}});
 }}});
 client.rest.setToken('fixture-not-live');
 client.user={id:B,bot:true};
 let name='gm-log',type=ChannelType.GuildText,extra=false,read=true,write=true,fail=false,responseStatus=200,responseBody=null,memberReads=0,readDelay=0,driftAfterAck=false;
 const channel={id:C,guildId:G,get name(){return name;},get type(){return type;},permissionsFor(m){return new PermissionsBitField((m.id!==A||read)?[P.ViewChannel,...(m.id!==A||write?[P.SendMessages]:[])]:[]);}};
 const member=mid=>({id:mid,permissions:new PermissionsBitField(),roles:{cache:new Map()},user:{id:mid,bot:mid===B}});
 const guild={id:G,get memberCount(){return extra?4:3;},channels:{async fetch(id){assert.equal(id,C);return channel;}},roles:{async fetch(){return new Map();}},members:{async list(){if(readDelay)await new Promise(r=>setTimeout(r,readDelay));memberReads++;return new Map([B,A,R,...(extra?[OTHER]:[])].map(id=>[id,member(id)]));}}};
 client.guilds.fetch=async req=>{assert.equal(req.guild,G);return guild;};
 t.after(()=>{client.rest.clearHashSweeper();client.rest.clearHandlerSweeper();});
 const event=(over={})=>({client,id:ID,guildId:G,channelId:C,channel,user:{id:A,bot:false},applicationId:B,token:'fixture-interaction-token',isButton:()=>true,isChatInputCommand:()=>false,...over});
 const message=(over={})=>({client,id:ID,guildId:G,channelId:C,channel,author:{id:A,bot:false},...over});
 return {client,raw,event,message,channel,mutate(v){if('name'in v)name=v.name;if('type'in v)type=v.type;if('extra'in v)extra=v.extra;if('read'in v)read=v.read;if('write'in v)write=v.write;if('fail'in v)fail=v.fail;if('responseStatus'in v)responseStatus=v.responseStatus;if('responseBody'in v)responseBody=v.responseBody;if('readDelay'in v)readDelay=v.readDelay;if('driftAfterAck'in v)driftAfterAck=v.driftAfterAck;},reads:()=>memberReads};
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
const qualificationStage=(expected,details={})=>error=>{
 assert.equal(error.message,'Restricted Discord qualification scope unavailable');
 assert.equal(error.qualificationStage,expected);
 assert.deepEqual({...error},{qualificationStage:expected,...details});
 return true;
};
import {createDiscordMessageReader} from '../../src/v2/discord-message-reader.js';
const MID='10012',req={guildId:G,channelId:C,messageId:MID,userId:A,sceneId:'s',mode:'party',participantIds:[A,R]};
function messages(f){
 const s={content:'Original line.',deleted:false,gets:0,during:null};
 f.channel.messages={fetch:async({message})=>{s.gets++;await f.client.rest.get(Routes.channelMessage(C,message));
  const snapshot=s.deleted?null:{id:message,guildId:G,channelId:C,author:{id:A,bot:false},content:s.content,editedTimestamp:null};
  if(s.during){const d=s.during;s.during=null;await d();}
  if(!snapshot)throw Object.assign(Error('Unknown Message'),{status:404});return snapshot;}};
 return s;
}
const edit=(f,s,content)=>{s.content=content;f.client.emit('raw',{t:'MESSAGE_UPDATE',d:{id:MID,channel_id:C}});};
test('NC6 an edit after the cached readback forces REST and the new text is returned',async t=>{
 const f=await fixture(t),s=messages(f),reader=createDiscordMessageReader({client:f.client});
 await run(f,'messageCreate',f.message(),async()=>{
  assert.match(JSON.stringify(await reader.read(req)),/Original line\./);await reader.read(req);
  assert.equal(s.gets,1);edit(f,s,'Edited line.');
  const b=await reader.read(req);assert.equal(s.gets,2);assert.match(JSON.stringify(b),/Edited line\./);assert.doesNotMatch(JSON.stringify(b),/Original line\./);
 });
});
test('NC6 an edit that lands while the REST readback is in flight must not leave the pre-edit text cached',{todo:'fails on NC7 b05f1760: readback cached under the post-edit epoch; passes with epoch captured before the fetch'},async t=>{
 const f=await fixture(t),s=messages(f),reader=createDiscordMessageReader({client:f.client});
 const result=await run(f,'messageCreate',f.message(),async()=>{
  s.during=async()=>edit(f,s,'Edited during fetch.');
  const a=await reader.read(req);  // Discord served the pre-edit body; the gateway edit arrived before the response.
  const b=await reader.read(req);
  return {first:JSON.stringify(a).includes('Original line.'),secondStale:JSON.stringify(b).includes('Original line.'),gets:s.gets};
 });
 assert.equal(result.first,true);
 assert.deepEqual({secondStale:result.secondStale,gets:result.gets},{secondStale:false,gets:2},'stale pre-edit readback reused after a gateway edit');
});
test('NC6 a delete after the cached readback forces REST and the read fails',async t=>{
 const f=await fixture(t),s=messages(f),reader=createDiscordMessageReader({client:f.client});
 await run(f,'messageCreate',f.message(),async()=>{
  await reader.read(req);s.deleted=true;f.client.emit('raw',{t:'MESSAGE_DELETE',d:{id:MID,channel_id:C}});
  await assert.rejects(()=>reader.read(req));assert.equal(s.gets,2);
 });
});
test('NC6 an edit during inference is seen by the post-model readback; fresh checks around generate are unchanged',async t=>{
 const f=await fixture(t),s=messages(f),reader=createDiscordMessageReader({client:f.client});
 const provider=f.guard.provider({async generate(){edit(f,s,'Edited during inference.');return {text:'x'};}});
 await run(f,'messageCreate',f.message(),async()=>{
  await reader.read(req);const before=f.reads();await provider.generate({});assert.equal(f.reads(),before+2);
  assert.match(JSON.stringify(await reader.read(req)),/Edited during inference\./);assert.equal(s.gets,2);
 });
});
for(const [name,args] of [['channelUpdate',[{id:C,guildId:G},{id:C,guildId:G}]],['guildUpdate',[{id:G},{id:G}]],['guildMemberUpdate',[{id:A,guild:{id:G}},{id:A,guild:{id:G}}]]])
test('NC6 '+name+' after the first readback stops the guard; the next readback and write are refused',async t=>{
 const f=await fixture(t),s=messages(f),reader=createDiscordMessageReader({client:f.client});
 await run(f,'messageCreate',f.message(),async()=>{
  await reader.read(req);f.client.emit(name,...args);assert.equal(f.guard.status(),'stopped');
  await assert.rejects(()=>reader.read(req),/scope unavailable/);
  await assert.rejects(()=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'leak'}}),/scope unavailable/);
 });
 assert.equal(f.raw.filter(r=>r.path.includes('/messages/')).length,1,'refused before transport');assert.deepEqual(f.raw.filter(r=>r.method!=='GET'),[]);
});
