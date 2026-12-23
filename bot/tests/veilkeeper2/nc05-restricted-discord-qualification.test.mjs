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
test('restricted settings are explicit, complete and distinct from default runtime',()=>{
 assert.equal(restrictedQualificationOptions({},G),null);
 assert.throws(()=>restrictedQualificationOptions({VK2_QUALIFICATION_CHANNEL_ID:C},G),/scope unavailable/);
 for(const bad of [{VK2_QUALIFICATION_CHANNEL_ID:'gm-log'},{VK2_QUALIFICATION_READER_IDS:A+','+B},{VK2_QUALIFICATION_ACTOR_IDS:OTHER},{VK2_QUALIFICATION_ACTOR_IDS:A+','+A}])assert.throws(()=>restrictedQualificationOptions({...env,...bad},G),/scope unavailable/);
 assert.deepEqual(restrictedQualificationOptions(env,G),{guildId:G,channelId:C,botId:B,readers:[A,R],actors:[A]});
});
test('wrong guild/channel/thread/DM/forged actor or application never reaches any native listener',async t=>{
 const f=await fixture(t),seen=[],reads=f.reads();
 for(const name of ['interactionCreate','messageCreate']){f.client.on(name,()=>seen.push(name));f.client.on(name,()=>seen.push(name+'-other-listener'));}
 for(const [name,make] of [['interactionCreate',f.event],['messageCreate',f.message]]){
  for(const bad of [{guildId:null},{guildId:OTHER},{channelId:OTHER},{channelId:undefined},{channel:{id:OTHER,guildId:G,type:ChannelType.GuildText,name:'gm-log'}},{channel:{id:C,guildId:G,type:ChannelType.PublicThread,name:'gm-log'}},{client:{}},{user:{id:R,bot:false},author:{id:R,bot:false}}])f.client.emit(name,make(bad));
 }
 f.client.emit('interactionCreate',f.event({applicationId:OTHER}));f.client.emit('interactionCreate',f.event({token:undefined}));
 f.client.emit('messageCreate',f.message({webhookId:OTHER}));
 await f.guard.drain();assert.deepEqual(seen,[]);assert.deepEqual(f.raw,[]);assert.equal(f.reads(),reads);assert.equal(f.guard.status(),'active');
 await run(f,'interactionCreate',f.event(),async e=>f.client.rest.post(Routes.interactionCallback(e.id,e.token),{auth:false,body:{type:4,data:{flags:64,content:'synthetic'}}}));
 assert.deepEqual(seen,['interactionCreate','interactionCreate-other-listener']);assert.equal(f.raw.length,1);assert.equal(f.raw[0].method,'POST');assert.equal(f.raw[0].body.data.flags,64);assert.ok(f.reads()>reads);
});
test('exact native party send/readback and ephemeral original attachment edit pass through actual SDK REST',async t=>{
 const f=await fixture(t);
 await run(f,'messageCreate',f.message(),async()=>{
  await f.client.rest.get(Routes.channelMessage(C,ID));
  await f.client.rest.post(Routes.channelMessages(C),{body:{content:'Synthetic scene description',allowed_mentions:{parse:[]}}});
 });
 await run(f,'interactionCreate',f.event(),async e=>{
  await f.client.rest.post(Routes.interactionCallback(e.id,e.token),{auth:false,body:{type:5,data:{flags:64}}});
  await f.client.rest.patch(Routes.webhookMessage(B,e.token,'@original'),{auth:false,body:{content:'Synthetic private receipt',attachments:[{id:'0',filename:'fixture.txt'}]},files:[{name:'fixture.txt',data:Buffer.from('synthetic')}]});
  await f.client.rest.get(Routes.webhookMessage(B,e.token,'@original'),{auth:false});
 });
 assert.deepEqual(f.raw.map(r=>r.method),['GET','POST','POST','PATCH','GET']);assert.equal(f.raw[3].attachment,true);assert.equal(f.guard.status(),'active');
});
for(const [label,operation] of [
 ['other channel send',f=>f.client.rest.post(Routes.channelMessages(OTHER),{body:{content:'forbidden'}})],
 ['other channel readback',f=>f.client.rest.get(Routes.channelMessage(OTHER,ID))],
 ['channel creation',f=>f.client.rest.post(Routes.guildChannels(G),{body:{name:'forbidden'}})],
 ['DM creation',f=>f.client.rest.post(Routes.userChannels(),{body:{recipient_id:A}})],
 ['guild command registration',f=>f.client.rest.put(Routes.applicationGuildCommands(B,G),{body:[]})],
 ['unbound interaction token',f=>f.client.rest.post(Routes.interactionCallback(ID,'other-token'),{auth:false,body:{type:4,data:{flags:64}}})],
 ['public interaction response',f=>f.client.rest.post(Routes.interactionCallback(ID,'fixture-interaction-token'),{auth:false,body:{type:4,data:{content:'forbidden'}}})],
 ['owner-private channel send',f=>{f.setKind('private');return f.client.rest.post(Routes.channelMessages(C),{body:{content:'forbidden'}});}],
 ['native party recipient mismatch',f=>{f.setRecipients([A]);return f.client.rest.post(Routes.channelMessages(C),{body:{content:'forbidden'}});}],
 ['unbound webhook edit',f=>f.client.rest.patch(Routes.webhookMessage(B,'fixture-interaction-token','@original'),{auth:false,body:{content:'forbidden'}})],
 ['cross-channel reply reference',f=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'forbidden',message_reference:{channel_id:OTHER,message_id:ID}}})],
 ['common channel attachment',f=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'forbidden'},files:[{name:'fixture.txt',data:Buffer.from('synthetic')}]})],
 ['unqualified followup',f=>f.client.rest.post(Routes.webhook(B,'fixture-interaction-token'),{auth:false,body:{flags:64,content:'forbidden'}})]
])test('raw SDK dispatch refuses '+label,async t=>{
 const f=await fixture(t);await assert.rejects(()=>run(f,'interactionCreate',f.event(),()=>operation(f)),/Restricted Discord qualification scope unavailable/);
 assert.deepEqual(f.raw,[]);assert.equal(f.guard.status(),'stopped');
});
for(const [label,change] of [['reader expansion',{extra:true}],['writer removal',{write:false}],['channel rename',{name:'different'}],['channel type change',{type:ChannelType.PublicThread}]])test('current audience or route drift holds delayed delivery: '+label,async t=>{
 const f=await fixture(t);await assert.rejects(()=>run(f,'messageCreate',f.message(),async()=>{f.mutate(change);await f.client.rest.post(Routes.channelMessages(C),{body:{content:'forbidden'}});}),/scope unavailable/);
 assert.deepEqual(f.raw,[]);assert.equal(f.guard.status(),'stopped');
});
test('no independent background transport or inference without verified dispatch',async t=>{
 const f=await fixture(t);let calls=0;const provider=f.guard.provider({async generate(){calls++;return {text:'synthetic'};}});
 await assert.rejects(()=>provider.generate({}),/scope unavailable/);assert.equal(calls,0);assert.equal(f.guard.status(),'stopped');assert.deepEqual(f.raw,[]);
});
test('uncertain delivery stops, does not retry or resume through a new event',async t=>{
 const f=await fixture(t);f.mutate({fail:true});await assert.rejects(()=>run(f,'messageCreate',f.message(),()=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'synthetic'}})),/scope unavailable/);
 assert.equal(f.raw.length,1);assert.equal(f.guard.status(),'stopped');
 f.mutate({fail:false});assert.equal(await run(f,'messageCreate',f.message(),()=>f.client.rest.post(Routes.channelMessages(C),{body:{content:'must not retry'}})),null);assert.equal(f.raw.length,1);
});
test('actual restricted startup wires all native interaction listeners before activation',async t=>{
 const f=sdk(t),dir=mkdtempSync(join(tmpdir(),'nc5-gm-log-')),rootDir=join(dir,'native'),leaseDir=join(dir,'leases');t.after(()=>rmSync(dir,{recursive:true,force:true}));
 f.client.login=async()=>{};
 f.client.destroy=async()=>{};
 const errors=[],app=await startNative({env:{...env,VK2_NATIVE_DIR:rootDir,VK2_GUILD_LEASE_DIR:leaseDir,VK2_ALLOWED_GUILD_ID:G,VK2_GM_ROLE_ID:'10008',VK2_RESUME:'0',VK2_INFERENCE:'0',DISCORD_TOKEN:'fixture-not-live'},createClient:()=>f.client,onError:e=>errors.push(e.message)});
 try{
  const reply=async function(o){await this.client.rest.post(Routes.interactionCallback(this.id,this.token),{auth:false,body:{type:4,data:{flags:o.flags,content:o.content}}});this.replied=true;};
  const e=f.event({customId:'vk2death:unavailable',reply,createdTimestamp:Date.now()});
  for(const bad of [{channelId:OTHER},{channelId:undefined},{guildId:null},{channel:{id:C,guildId:G,type:ChannelType.PublicThread,name:'gm-log'}}]){
   f.client.emit('interactionCreate',{...e,...bad});await app.qualification.drain();await app.root.drain();
  }
  assert.deepEqual(f.raw,[]);assert.deepEqual(errors,[]);
  f.client.emit('interactionCreate',e);await app.qualification.drain();await app.root.drain();
  assert.equal(f.raw.length,1);assert.equal(f.raw[0].body.data.flags,64);assert.match(f.raw[0].body.data.content,/unavailable/);assert.deepEqual(errors,[]);
 }finally{await app.close();}
});

test('provider result is held if audience changes while inference is pending',async t=>{
 const f=await fixture(t);let calls=0;const provider=f.guard.provider({async generate(){calls++;f.mutate({extra:true});return {text:'not authorized'};}});
 await assert.rejects(()=>run(f,'messageCreate',f.message(),()=>provider.generate({})),/scope unavailable/);
 assert.equal(calls,1);assert.equal(f.guard.status(),'stopped');assert.deepEqual(f.raw,[]);
});
test('exact allowlisted metadata reads are supported; unrelated content and alternate channels are not',async t=>{
 const f=await fixture(t);
 for(const route of [Routes.gatewayBot(),Routes.guild(G),Routes.guildMembers(G),Routes.guildRoles(G),Routes.channel(C)])await f.client.rest.get(route);
 assert.equal(f.raw.length,5);
 await assert.rejects(()=>f.client.rest.get(Routes.channel(OTHER)),/scope unavailable/);assert.equal(f.raw.length,5);
});

test('restricted startup refuses unbounded inference and existing runtime before login',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'nc5-gm-log-budget-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const config={...env,VK2_NATIVE_DIR:join(dir,'native'),VK2_GUILD_LEASE_DIR:join(dir,'leases'),VK2_ALLOWED_GUILD_ID:G,VK2_GM_ROLE_ID:'10008',VK2_RESUME:'0',DISCORD_TOKEN:'fixture-not-live'};
 for(const extra of [{},{VK2_MAX_TURNS:''},{VK2_MAX_TURNS:'0'},{VK2_MAX_TURNS:'26'},{VK2_MAX_TURNS:'100'},{VK2_MAX_TURNS:'2.5'},{VK2_MAX_TURNS:'twenty'},{VK2_MAX_TURNS:'25',VK2_CONTINUOUS_LOCAL:'1'}])await assert.rejects(()=>startNative({env:{...config,...extra},createClient(){assert.fail('client must not be constructed');}}),/explicit bounded inference budget of 1-25 calls/);
 // Owner direction for live run 8: 25 passes the budget guard and startup proceeds to the next step.
 for(const turns of ['1','25'])await assert.rejects(()=>startNative({env:{...config,VK2_NATIVE_DIR:join(dir,'native-'+turns),VK2_MAX_TURNS:turns},createClient(){throw Error('budget guard passed');}}),/budget guard passed/);
 await assert.rejects(()=>startNative({env:{...config,VK2_RESUME:'1',VK2_INFERENCE:'0'},createClient(){assert.fail('client must not be constructed');}}),/fresh isolated native directory/);
});

const qualificationStage=(expected,details={})=>error=>{
 assert.equal(error.message,'Restricted Discord qualification scope unavailable');
 assert.equal(error.qualificationStage,expected);
 assert.deepEqual({...error},{qualificationStage:expected,...details});
 return true;
};
for(const [label,change,stage,statusClass,ackDetails={}] of [
 ['transport rejection',{fail:true},'rest_ack_request',null],
 ['timeout',{fail:'timeout'},'rest_ack_timeout',null],
 ['non-success response',{responseStatus:403},'rest_ack_response','4xx',{qualificationHttpStatus:403}],
 ['NC7 expired interaction code',{responseStatus:404,responseBody:{message:'Unknown interaction',code:10062}},'rest_ack_response','4xx',{qualificationHttpStatus:404,qualificationDiscordCode:10062}],
 ['NC7 duplicate acknowledgement code',{responseStatus:400,responseBody:{message:'Interaction has already been acknowledged.',code:40060}},'rest_ack_response','4xx',{qualificationHttpStatus:400,qualificationDiscordCode:40060}],
 ['NC7 unlisted code withheld',{responseStatus:429,responseBody:{message:'x',code:12345,retry_after:1}},'rest_ack_response','4xx',{qualificationHttpStatus:429}]
])test('NC5 scope diagnostic retains first acknowledgement failure: '+label,async t=>{
 const f=await fixture(t);
 const ack=e=>f.client.rest.post(Routes.interactionCallback(e.id,e.token),{auth:false,body:{type:5,data:{flags:64}}});
 const first=f.event();
 await run(f,'interactionCreate',first,ack);
 await run(f,'interactionCreate',f.event({id:'10008',token:'fixture-next-token'}),async e=>{
  f.mutate(change);
  const details=statusClass?{qualificationHttpClass:statusClass,...ackDetails}:{};
  await assert.rejects(()=>ack(e),qualificationStage(stage,{...details,qualificationBoundary:statusClass?'after_response':'awaiting_response'}));
  // A subsequent request never clears or overwrites the first cause.
  await assert.rejects(()=>ack(e),qualificationStage(stage,details));
 });
 assert.equal(f.raw.length,2);assert.equal(f.guard.status(),'stopped');
 assert.equal(await run(f,'interactionCreate',f.event({id:'10009'}),ack),null);
 assert.equal(f.raw.length,2);
});
test('NC5 scope diagnostic rejects a non-ephemeral acknowledgement before transport',async t=>{
 const f=await fixture(t);
 await assert.rejects(()=>run(f,'interactionCreate',f.event(),e=>f.client.rest.post(Routes.interactionCallback(e.id,e.token),{auth:false,body:{type:5,data:{}}})),qualificationStage('rest_ack_payload'));
 assert.deepEqual(f.raw,[]);assert.equal(f.guard.status(),'stopped');
});
test('NC5 scope diagnostic retains gateway invalidation before acknowledgement',async t=>{
 const f=await fixture(t);
 await run(f,'interactionCreate',f.event(),async e=>{
  f.client.emit('channelUpdate',f.channel,f.channel);
  await assert.rejects(()=>f.client.rest.post(Routes.interactionCallback(e.id,e.token),{auth:false,body:{type:5,data:{flags:64}}}),qualificationStage('gateway_invalidated'));
 });
 assert.deepEqual(f.raw,[]);assert.equal(f.guard.status(),'stopped');
});
test('NC5 scope diagnostic identifies missing dispatch context',async t=>{
 const f=await fixture(t);
 await assert.rejects(()=>f.client.rest.post(Routes.interactionCallback(ID,'fixture-interaction-token'),{auth:false,body:{type:5,data:{flags:64}}}),qualificationStage('dispatch_context'));
 assert.deepEqual(f.raw,[]);assert.equal(f.guard.status(),'stopped');
});

// NC7 proposal: deferred acknowledgement on the event-entry audience check; second full refresh before deferReply resolves.
const defer=e=>e.client.rest.post(Routes.interactionCallback(e.id,e.token),{auth:false,body:{type:5,data:{flags:64}}});
const original=e=>e.client.rest.patch(Routes.webhookMessage(B,e.token),{auth:false,body:{content:'synthetic reply'}});
test('NC7 slow first audience read: deferred ack is sent before the second complete refresh, which completes before deferReply resolves',async t=>{
 const f=await fixture(t),before=f.reads();f.mutate({readDelay:150});
 let afterAck=null;
 await run(f,'interactionCreate',f.event(),async e=>{await defer(e);afterAck=f.reads();await original(e);});
 assert.equal(f.raw[0].method,'POST');assert.equal(f.raw[0].reads,before+1,'ack dispatched after only the event-entry check');
 assert.equal(afterAck,before+2,'second complete refresh before any following effect');
 assert.equal(f.raw[1].method,'PATCH');assert.equal(f.raw[1].reads,before+3,'reply keeps its own fresh check');
 assert.equal(f.guard.status(),'active');
});
test('NC7 content acknowledgement (type 4) keeps the fresh check before dispatch',async t=>{
 const f=await fixture(t),before=f.reads();
 await run(f,'interactionCreate',f.event(),async e=>f.client.rest.post(Routes.interactionCallback(e.id,e.token),{auth:false,body:{type:4,data:{flags:64,content:'synthetic'}}}));
 assert.equal(f.raw.length,1);assert.equal(f.raw[0].reads,before+2);
});
test('NC7 audience drift after the deferred ack: guard stops, no effect and no reply',async t=>{
 const f=await fixture(t),effects=[];f.mutate({driftAfterAck:true});
 await run(f,'interactionCreate',f.event(),async e=>{
  await assert.rejects(async()=>{await defer(e);effects.push('effect');},qualificationStage('audience_changed',{qualificationBoundary:'after_response'}));
  await assert.rejects(()=>original(e),qualificationStage('audience_changed'));
 });
 assert.deepEqual(effects,[]);assert.equal(f.raw.length,1);assert.equal(f.raw[0].method,'POST');assert.equal(f.guard.status(),'stopped');
 assert.equal(await run(f,'interactionCreate',f.event({id:'10009'}),defer),null);assert.equal(f.raw.length,1);
});
test('NC7 duplicate acknowledgement of one interaction is still refused before transport',async t=>{
 const f=await fixture(t);
 await run(f,'interactionCreate',f.event(),async e=>{await defer(e);await assert.rejects(()=>defer(e),qualificationStage('rest_scope'));});
 assert.equal(f.raw.length,1);assert.equal(f.guard.status(),'stopped');
});

// NC7 proposal: message intake readback and rate-limit diagnostic (live cc-03).
test('NC7 exact in-channel message readback reuses the dispatch audience; writes still refresh',async t=>{
 const f=await fixture(t),before=f.reads();
 await run(f,'messageCreate',f.message(),async()=>{
  await f.client.rest.get(Routes.channelMessage(C,ID));
  assert.equal(f.reads(),before+1,'only the event-entry check before readback');
  await f.client.rest.post(Routes.channelMessages(C),{body:{content:'synthetic'}});
  assert.equal(f.reads(),before+2,'party write keeps its fresh check');
 });
 assert.equal(f.raw.length,2);assert.equal(f.raw[0].method,'GET');assert.equal(f.guard.status(),'active');
 // Other channel histories and list reads are still refused.
 await assert.rejects(()=>run(f,'messageCreate',f.message({id:'10010'}),()=>f.client.rest.get(Routes.channelMessages(C),{query:new URLSearchParams({limit:'50'})})),qualificationStage('rest_scope'));
 assert.equal(f.raw.length,2);
});
test('NC7 readback after the guard stops is refused before transport',async t=>{
 const f=await fixture(t);
 await run(f,'messageCreate',f.message(),async()=>{f.client.emit('guildMemberRemove',{id:OTHER,guild:{id:G}});await assert.rejects(()=>f.client.rest.get(Routes.channelMessage(C,ID)),qualificationStage('gateway_invalidated'));});
 assert.deepEqual(f.raw,[]);
});
test('NC7 rate limit surfaces the guard diagnostic, not an empty SDK error',async t=>{
 const f=await fixture(t);
 await assert.rejects(async()=>f.client.rest.options.rejectOnRateLimit({route:'/guilds/:id/members',global:false}),qualificationStage('rest_rate_limit'));
 assert.equal(f.guard.status(),'stopped');
});
test('NC7 a short local SDK bucket wait (run nc07-cc-live-10) passes without stopping the guard; long or global waits stop it',async t=>{
 const f=await fixture(t),local=d=>{f.client.rest.emit('rateLimited',d);return f.client.rest.options.rejectOnRateLimit(d);};
 assert.equal(await local({route:'/guilds/:id/members',global:false,limit:10,timeToReset:157}),false);assert.notEqual(f.guard.status(),'stopped');
 await assert.rejects(async()=>f.client.rest.options.rejectOnRateLimit({route:'/guilds/:id/members',global:false,limit:10,timeToReset:157}),qualificationStage('rest_rate_limit'));
 assert.equal(f.guard.status(),'stopped');
 for(const d of [{route:'/guilds/:id/members',global:false,limit:10,timeToReset:1001},{route:'/guilds/:id/members',global:true,limit:50,timeToReset:100}]){const g=await fixture(t);g.client.rest.emit('rateLimited',d);await assert.rejects(async()=>g.client.rest.options.rejectOnRateLimit(d),qualificationStage('rest_rate_limit'));assert.equal(g.guard.status(),'stopped');}
});
test('NC7 an actual SDK 429 rejection carries the guard diagnostic',async t=>{
 const f=await fixture(t);
 await run(f,'messageCreate',f.message(),async()=>{f.mutate({responseStatus:429,responseBody:{message:'You are being rate limited.',retry_after:1,global:false}});
  await assert.rejects(()=>f.client.rest.get(Routes.channelMessage(C,ID)),e=>e.qualificationStage==='rest_rate_limit'&&e.message==='Restricted Discord qualification scope unavailable');});
 assert.equal(f.raw.length,1);assert.equal(f.guard.status(),'stopped');
});

// NC7 proposal: native audience reads inside one verified dispatch reuse its latest fresh snapshot.
test('NC7 native audience reads reuse the dispatch snapshot; writes refresh; nothing crosses dispatches',async t=>{
 const {createDiscordAudienceReader}=await import('../../src/v2/discord-audience-reader.js');
 const f=await fixture(t),reader=createDiscordAudienceReader({client:f.client}),req={guildId:G,channelId:C,sceneId:'s',mode:'party',participantIds:[A,R]};
 let before=f.reads();
 const outside=await reader.read(req);assert.equal(f.reads(),before+1,'outside a dispatch: complete REST read');
 before=f.reads();
 await run(f,'messageCreate',f.message(),async()=>{
  const a=await reader.read(req),b=await reader.read(req);
  assert.equal(f.reads(),before+1,'only the event-entry check');assert.equal(a.fingerprint,outside.fingerprint);assert.equal(b.fingerprint,a.fingerprint);
  await f.client.rest.post(Routes.channelMessages(C),{body:{content:'synthetic'}});assert.equal(f.reads(),before+2,'write keeps its fresh check');
  await reader.read(req);assert.equal(f.reads(),before+2);
  await reader.read({...req,channelId:OTHER}).catch(()=>{});assert.equal(f.reads(),before+3,'other channel never reuses');
 });
 before=f.reads();
 await run(f,'messageCreate',f.message({id:'10011'}),async()=>{await reader.read(req);});
 assert.equal(f.reads(),before+1,'next dispatch makes its own fresh entry check');
 f.client.emit('guildMemberAdd',{id:OTHER,guild:{id:G}});
 assert.equal(f.guard.status(),'stopped');before=f.reads();await reader.read(req).catch(()=>{});assert.equal(f.reads(),before+1,'a stopped guard supplies no snapshot');
});
test('NC7 message reader reuses the dispatch channel and readback until a gateway message update',async t=>{
 const {createDiscordMessageReader}=await import('../../src/v2/discord-message-reader.js');
 const f=await fixture(t),reader=createDiscordMessageReader({client:f.client});let gets=0,guilds=0;
 f.channel.messages={fetch:async({message})=>{gets++;await f.client.rest.get(Routes.channelMessage(C,message));return {id:message,guildId:G,channelId:C,author:{id:A,bot:false},content:'Synthetic line.',editedTimestamp:null};}};
 const gf=f.client.guilds.fetch;f.client.guilds.fetch=async(...a)=>{guilds++;return gf(...a);};
 const req={guildId:G,channelId:C,messageId:'10012',userId:A,sceneId:'s',mode:'party',participantIds:[A,R]};
 await run(f,'messageCreate',f.message(),async()=>{
  const g0=guilds,a=await reader.read(req),b=await reader.read(req);
  assert.equal(gets,1);assert.equal(guilds,g0,'no guild/channel refetch inside the dispatch');assert.equal(a.fingerprint,b.fingerprint);
  f.client.emit('raw',{t:'MESSAGE_UPDATE',d:{id:'10012',channel_id:C}});
  await reader.read(req);assert.equal(gets,2,'gateway message update forces a REST readback');
 });
 await run(f,'messageCreate',f.message({id:'10013'}),async()=>{await reader.read(req);});
 assert.equal(gets,3,'a new dispatch never reuses an earlier readback');
 const g1=guilds;await assert.rejects(()=>reader.read(req),qualificationStage('dispatch_context'));assert.ok(guilds>g1,'outside a dispatch: REST guild/channel, and the guard refuses the readback');
});
