// NC6 independent check of NC7 24271305: the restricted qualification guard lets only the SDK's own
// short, non-global, pre-request bucket wait pass, through the real @discordjs/rest limiter. The
// audience is still rechecked at the actual dispatch after the wait; 429 responses, long waits and
// unannounced rate-limit data stop the guard. sdk()/fixture()/run() are copied from
// nc05-restricted-discord-qualification.test.mjs with a response-header hook.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Client,ChannelType,PermissionsBitField,PermissionFlagsBits as P,Routes} from 'discord.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {restrictedQualificationOptions,installRestrictedDiscordQualification} from '../../src/v2/restricted-discord-qualification.js';
const G='10001',C='10002',B='10003',A='10004',R='10005',OTHER='10006',ID='10007';
const env={VK2_QUALIFICATION_CHANNEL_ID:C,VK2_QUALIFICATION_BOT_ID:B,VK2_QUALIFICATION_READER_IDS:A+','+R,VK2_QUALIFICATION_ACTOR_IDS:A};
const hook={};
function sdk(t){
 const raw=[],client=new Client({intents:[],rest:{async makeRequest(url,o){
  const u=new URL(url);raw.push({path:u.pathname,method:o.method,body:typeof o.body==='string'?JSON.parse(o.body):o.body?.get?.('payload_json')?JSON.parse(o.body.get('payload_json')):null,attachment:o.body?.has?.('files[0]')===true,reads:memberReads});
  if(driftAfterAck&&o.method==='POST'&&u.pathname.endsWith('/callback'))extra=true;
  if(fail&&o.method!=='GET')throw Object.assign(Error('fixture delivery response lost'),{name:fail==='timeout'?'TimeoutError':'Error'});
  return new Response(JSON.stringify(responseBody??{id:ID,channel_id:C}),{status:responseStatus,headers:{'content-type':'application/json',...(hook.headers?.(o,u)??{})}});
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

const post=f=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'Synthetic scene description',allowed_mentions:{parse:[]}}});
const posts=f=>f.raw.filter(r=>r.method==='POST'&&r.path.endsWith('/messages')).length;
// Every message send names one bucket; the second response reports it exhausted for `after` seconds.
// (The SDK only learns a bucket hash from a response, so the second request is the first one
// served by the hashed bucket handler, and the third request meets the local limiter.)
function exhaustFirst(after){let n=0;hook.headers=(o,u)=>{if(o.method!=='POST'||!u.pathname.endsWith('/messages'))return {};const last=++n===2;return {'x-ratelimit-limit':'5','x-ratelimit-remaining':last?'0':'4','x-ratelimit-reset-after':String(after),'x-ratelimit-reset':String((Date.now()/1000)+after),'x-ratelimit-bucket':'nc6-bucket'};};}
const watch=f=>{const seen=[];f.client.rest.on('rateLimited',d=>seen.push({global:d.global,timeToReset:d.timeToReset,at:Date.now()}));return seen;};

test('a short local SDK bucket wait passes; nothing is sent during the wait; the send is rechecked afterwards',async t=>{
 t.after(()=>{delete hook.headers;});exhaustFirst(0.4);
 const f=await fixture(t),seen=watch(f);
 await run(f,'messageCreate',f.message(),async()=>{
  await post(f);await post(f);assert.equal(posts(f),2);
  const second=post(f);await new Promise(r=>setTimeout(r,150));
  assert.equal(seen.length,1);assert.equal(seen[0].global,false);assert.ok(seen[0].timeToReset>0&&seen[0].timeToReset<=1000);
  assert.equal(posts(f),2,'nothing is sent during the wait');
  await second;
 });
 assert.equal(posts(f),3);assert.equal(f.guard.status(),'active');assert.deepEqual(f.errors,[]);
});

test('a reader who joins during the short wait is caught at the actual dispatch',async t=>{
 t.after(()=>{delete hook.headers;});exhaustFirst(0.4);
 const f=await fixture(t),seen=watch(f);
 await assert.rejects(()=>run(f,'messageCreate',f.message(),async()=>{
  await post(f);await post(f);const second=post(f);await new Promise(r=>setTimeout(r,100));
  assert.equal(seen.length,1);f.mutate({extra:true});await second;
 }),/scope unavailable/);
 assert.equal(posts(f),2);assert.equal(f.guard.status(),'stopped');
});

test('a local bucket wait over 1 s stops the guard without sending',async t=>{
 t.after(()=>{delete hook.headers;});exhaustFirst(1.5);
 const f=await fixture(t),seen=watch(f);
 await assert.rejects(()=>run(f,'messageCreate',f.message(),async()=>{await post(f);await post(f);await post(f);}));
 assert.equal(seen.length,1);assert.ok(seen[0].timeToReset>1000);
 assert.equal(posts(f),2);assert.equal(f.guard.status(),'stopped');
});

test('a real 429 response stops the guard even with a short retry-after, and nothing is retried',async t=>{
 t.after(()=>{delete hook.headers;});
 hook.headers=(o,u)=>o.method==='POST'&&u.pathname.endsWith('/messages')?{'retry-after':'0.2','x-ratelimit-scope':'user'}:{};
 const f=await fixture(t),seen=watch(f);
 await assert.rejects(()=>run(f,'messageCreate',f.message(),async()=>{f.mutate({responseStatus:429,responseBody:{message:'You are being rate limited.',retry_after:0.2,global:false}});await post(f);}));
 assert.equal(seen.length,0,'a 429 response is never announced as a local wait');
 assert.equal(posts(f),1);assert.equal(f.guard.status(),'stopped');
});

test('rate-limit data that was not announced by the SDK, a reused announcement copy, or a non-finite reset stops the guard',async t=>{
 for(const d of [{global:false,timeToReset:100},{global:false,timeToReset:Number.NaN},{global:false,timeToReset:-1},{global:'false',timeToReset:100},{global:false,timeToReset:'100'}]){
  const f=await fixture(t);const announced=!Number.isNaN(d.timeToReset)&&d.timeToReset!==100;
  if(announced||d.global==='false'||typeof d.timeToReset==='string')f.client.rest.emit('rateLimited',d);
  assert.throws(()=>f.client.rest.options.rejectOnRateLimit({...d}),/./);assert.equal(f.guard.status(),'stopped');
 }
 const f=await fixture(t),d={global:false,timeToReset:100};f.client.rest.emit('rateLimited',{...d});
 assert.throws(()=>f.client.rest.options.rejectOnRateLimit(d),/./,'a copy of an announced object does not qualify');
 assert.equal(f.guard.status(),'stopped');
});
