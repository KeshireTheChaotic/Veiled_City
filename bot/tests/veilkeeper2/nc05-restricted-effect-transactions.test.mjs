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
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';

for(const mode of ['scene','action'])test('restricted native '+mode+' transaction rechecks scope before committing and retains prior state',async t=>{
 const f=await fixture(t);
 const checkEffect=()=>f.guard.checkDispatch();
 const scenes=openSceneStore(':memory:',{checkEffect}),actions=openActionStore(':memory:',{rulesEnabled:true,checkEffect});
 t.after(()=>{actions.close();scenes.close();});
 const snapshot=(n)=>({campaignId:G,principal:A,sourceRef:'source-'+n,records:[{kind:'session',expectedRevision:null,data:{id:'session-'+n,campaignId:G,status:'active'}}]});
 const hope=(n)=>({campaignId:G,actorId:'actor-'+n,ownerUserId:A,hope:2,cap:6});
 await run(f,'messageCreate',f.message(),async()=>{
  scenes.commitSnapshot(snapshot(1),{check(){}});
  actions.initializeHope(hope(1),{check(){}});
 });
 const prior=scenes.activeSessions(G),priorHope=actions.readHope(G,'actor-1');assert.equal(prior.length,1);assert.equal(priorHope.hope,2);
 let checks=0;
 const check=()=>{if(++checks===2)f.client.emit('channelUpdate',f.channel,{...f.channel,name:'changed-route'});};
 await assert.rejects(()=>run(f,'messageCreate',f.message(),async()=>{
  if(mode==='scene')scenes.commitSnapshot(snapshot(2),{check});
  else actions.initializeHope(hope(2),{check});
 }),/scope unavailable/);
 assert.equal(checks,2);assert.equal(f.guard.status(),'stopped');
 assert.deepEqual(scenes.activeSessions(G),prior);assert.deepEqual(actions.readHope(G,'actor-1'),priorHope);assert.equal(actions.readHope(G,'actor-2'),null);
 assert.deepEqual(f.raw,[]);
});
test('restricted native transaction cannot start from independent background work',async t=>{
 const f=await fixture(t),actions=openActionStore(':memory:',{rulesEnabled:true,checkEffect:()=>f.guard.checkDispatch()});
 t.after(()=>actions.close());
 assert.throws(()=>actions.initializeHope({campaignId:G,actorId:'actor',ownerUserId:A,hope:2,cap:6},{check(){}}),/scope unavailable/);
 assert.equal(actions.readHope(G,'actor'),null);assert.equal(f.guard.status(),'stopped');
});
