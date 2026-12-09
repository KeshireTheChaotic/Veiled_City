// NC6 independent cases for NC7 686bc13a: native audience reads reuse the dispatch's latest fresh guard snapshot (helpers copied from nc05-restricted-discord-qualification).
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
import {createDiscordAudienceReader} from '../../src/v2/discord-audience-reader.js';
const req={guildId:G,channelId:C,sceneId:'s',mode:'party',participantIds:[A,R]};
test('NC6 reuse: provider.generate and a content ack still read REST fresh; reads after generate reuse the post-generate snapshot',async t=>{
 const f=await fixture(t),reader=createDiscordAudienceReader({client:f.client});let calls=0;
 const provider=f.guard.provider({async generate(){calls++;return {text:'x'};}});
 const before=f.reads();
 await run(f,'interactionCreate',f.event(),async e=>{
  await reader.read(req);assert.equal(f.reads(),before+1);
  await provider.generate({});assert.equal(f.reads(),before+3,'before and after inference');
  await reader.read(req);assert.equal(f.reads(),before+3);
  await f.client.rest.post(Routes.interactionCallback(e.id,e.token),{auth:false,body:{type:4,data:{flags:64,content:'x'}}});assert.equal(f.reads(),before+4,'ack refreshes');
 });
 assert.equal(calls,1);assert.equal(f.guard.status(),'active');
});
for(const [name,args] of [['guildMemberUpdate',[{id:A,guild:{id:G}},{id:A,guild:{id:G}}]],['roleUpdate',[{id:'r',guild:{id:G}},{id:'r',guild:{id:G}}]],['channelUpdate',[{id:C,guildId:G},{id:C,guildId:G}]]])
test('NC6 gateway '+name+' mid-dispatch stops the guard and a later native read is not served from the snapshot',async t=>{
 const f=await fixture(t),reader=createDiscordAudienceReader({client:f.client});
 await run(f,'messageCreate',f.message(),async()=>{
  const a=await reader.read(req),before=f.reads();
  f.mutate({extra:true});f.client.emit(name,...args);assert.equal(f.guard.status(),'stopped');
  const b=await reader.read(req);assert.equal(f.reads(),before+1,'REST, not the snapshot');assert.notEqual(b.fingerprint,a.fingerprint,'the change is visible');
  await assert.rejects(()=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'leak'}}),/scope unavailable/);
 });
 assert.deepEqual(f.raw.filter(r=>r.method!=='GET'),[]);
});
test('NC6 REST-only drift with no gateway event: a reused read shows the pinned audience, but the next write and inference refresh and stop',async t=>{
 const f=await fixture(t),reader=createDiscordAudienceReader({client:f.client});let calls=0;
 const provider=f.guard.provider({async generate(){calls++;return {text:'x'};}});
 await run(f,'messageCreate',f.message(),async()=>{
  const a=await reader.read(req);f.mutate({extra:true});
  const b=await reader.read(req);assert.equal(b.fingerprint,a.fingerprint,'masked between guard checks (documented reuse window)');
  await assert.rejects(()=>provider.generate({}),qualificationStage('audience_changed'));
  await assert.rejects(()=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'leak'}}),/scope unavailable/);
 });
 assert.equal(calls,0);assert.equal(f.guard.status(),'stopped');assert.deepEqual(f.raw.filter(r=>r.method!=='GET'),[]);
});
test('NC6 wrong guild inside a dispatch never reuses the snapshot',async t=>{
 const f=await fixture(t),reader=createDiscordAudienceReader({client:f.client});
 await run(f,'messageCreate',f.message(),async()=>{
  // The fixture's guilds.fetch asserts the pinned guild, so reaching REST rejects.
  await assert.rejects(()=>reader.read({...req,guildId:'10099'}),/10099/);
 });
});
test('NC6 a continuation that outlives its dispatch: reuse ends at stop; any write still refreshes',async t=>{
 const f=await fixture(t),reader=createDiscordAudienceReader({client:f.client});let later;
 await run(f,'messageCreate',f.message(),async()=>{later=new Promise(r=>setTimeout(r,20));});
 await run(f,'messageCreate',f.message({id:'10011'}),async()=>{});
 // The continuation runs in the third dispatch's async context after that dispatch has finished.
 let lingering;
 await run(f,'messageCreate',f.message({id:'10012'}),async()=>{lingering=later.then(async()=>{
  const before=f.reads();await reader.read(req);const reused=f.reads()===before;
  f.mutate({extra:true});
  await assert.rejects(()=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'late'}}),qualificationStage('audience_changed'));
  const after=f.reads();await reader.read(req).catch(()=>{});return {reused,restAfterStop:f.reads()===after+1};
 });});
 assert.deepEqual(await lingering,{reused:true,restAfterStop:true});
 assert.deepEqual(f.raw.filter(r=>r.method!=='GET'),[]);
});
