// NC6 independent cases for NC7 565908d8 readback reuse and rate limit (helpers copied from nc05-restricted-discord-qualification).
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
const readback=f=>f.client.rest.get(Routes.channelMessage(C,ID));
test('NC6 readback then provider.generate refreshes the full audience before and after inference',async t=>{
 const f=await fixture(t);let calls=0;const provider=f.guard.provider({async generate(){calls++;return {text:'synthetic'};}});
 const before=f.reads();
 await run(f,'messageCreate',f.message(),async()=>{await readback(f);assert.equal(f.reads(),before+1);await provider.generate({});assert.equal(f.reads(),before+3,'fresh check before and after inference');});
 assert.equal(calls,1);assert.equal(f.guard.status(),'active');
});
test('NC6 audience drift after readback blocks inference: provider never called, guard stops',async t=>{
 const f=await fixture(t);let calls=0;const provider=f.guard.provider({async generate(){calls++;return {text:'x'};}});
 await run(f,'messageCreate',f.message(),async()=>{await readback(f);f.mutate({extra:true});await assert.rejects(()=>provider.generate({}),qualificationStage('audience_changed'));});
 assert.equal(calls,0);assert.equal(f.raw.length,1);assert.equal(f.guard.status(),'stopped');
});
test('NC6 audience drift after readback blocks the party write and later readback',async t=>{
 const f=await fixture(t);
 await run(f,'messageCreate',f.message(),async()=>{await readback(f);f.mutate({extra:true});
  await assert.rejects(()=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'leak'}}),qualificationStage('audience_changed'));
  await assert.rejects(()=>readback(f),qualificationStage('audience_changed'));});
 assert.deepEqual(f.raw.map(r=>r.method),['GET']);
});
test('NC6 interaction: readback does not skip the fresh check for content ack, original PATCH or original GET',async t=>{
 const f=await fixture(t),before=f.reads();
 await run(f,'interactionCreate',f.event(),async e=>{
  await readback(f);assert.equal(f.reads(),before+1);
  await f.client.rest.post(Routes.interactionCallback(e.id,e.token),{auth:false,body:{type:4,data:{flags:64,content:'x'}}});assert.equal(f.reads(),before+2);
  await f.client.rest.patch(Routes.webhookMessage(B,e.token,'@original'),{auth:false,body:{content:'y'}});assert.equal(f.reads(),before+3);
  await f.client.rest.get(Routes.webhookMessage(B,e.token,'@original'),{auth:false});assert.equal(f.reads(),before+4);
 });
});
test('NC6 another channel single-message GET and a channel message list GET are refused before transport',async t=>{
 const f=await fixture(t);
 await assert.rejects(()=>run(f,'messageCreate',f.message(),()=>f.client.rest.get(Routes.channelMessage(OTHER,ID))),qualificationStage('rest_scope'));
 const g=await fixture(t);
 await assert.rejects(()=>run(g,'messageCreate',g.message(),()=>g.client.rest.get(Routes.channelMessages(C))),qualificationStage('rest_scope'));
 assert.equal(f.raw.length+g.raw.length,0);
});
test('NC6 readback outside a verified dispatch is refused',async t=>{
 const f=await fixture(t);
 await assert.rejects(()=>readback(f),qualificationStage('dispatch_context'));assert.equal(f.raw.length,0);
});
