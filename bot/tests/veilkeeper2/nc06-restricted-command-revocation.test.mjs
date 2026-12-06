import test from 'node:test';
import assert from 'node:assert/strict';
import {Client,ChannelType,PermissionsBitField,PermissionFlagsBits as P,Routes} from 'discord.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {restrictedQualificationOptions,installRestrictedDiscordQualification} from '../../src/v2/restricted-discord-qualification.js';
import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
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
test('NC6 observed route revocation after private defer prevents new GM session effects',async t=>{
 const f=sdk(t),dir=mkdtempSync(join(tmpdir(),'nc6-restricted-session-')),rootDir=join(dir,'native'),leaseDir=join(dir,'leases'),role='10008';
 let app,logins=0;const errors=[];
 t.after(async()=>{await app?.close();rmSync(dir,{recursive:true,force:true});});
 const guild=await f.client.guilds.fetch({guild:G}),list=guild.members.list;
 guild.roles.fetch=async()=>new Map([[role,{}]]);
 guild.members.list=async(...args)=>{const rows=await list(...args);for(const member of rows.values()){member.guild=guild;if(member.id===A)member.roles.cache.set(role,{});}return rows;};
 guild.members.fetch=async({user})=>(await guild.members.list()).get(user);
 f.client.login=async()=>{logins++;};f.client.destroy=async()=>{};
 const options={env:{...env,VK2_NATIVE_DIR:rootDir,VK2_GUILD_LEASE_DIR:leaseDir,VK2_ALLOWED_GUILD_ID:G,VK2_GM_ROLE_ID:role,VK2_RESUME:'0',VK2_INFERENCE:'0',DISCORD_TOKEN:'fixture-not-live'},createClient:()=>f.client,onError:e=>errors.push(e.message)};
 app=await startNative(options);
 const event=f.event({isChatInputCommand:()=>true,isButton:()=>false,commandName:'vc-session',createdTimestamp:Date.now(),options:{getSubcommand:()=> 'start',getSubcommandGroup:()=>null,getString:n=>n==='title'?'Synthetic restricted session':n==='assembly'?'auto':null},deferred:false,replied:false,async deferReply(o){await this.client.rest.post(Routes.interactionCallback(this.id,this.token),{auth:false,body:{type:5,data:{flags:o.flags}}});this.deferred=true;},async editReply(o){await this.client.rest.patch(Routes.webhookMessage(B,this.token,'@original'),{auth:false,body:{content:o.content}});}});
 const issue=async e=>{f.client.emit('interactionCreate',e);await app.qualification.drain();await app.root.drain();};
 const receipt=id=>{const db=openInteractionReceipts(join(rootDir,'interactions.sqlite'));try{return db.read(id);}finally{db.close();}};
 const roles=guild.roles.fetch;let revoked=false,observed=0;
 f.client.on('channelUpdate',()=>observed++);
 guild.roles.fetch=async(...args)=>{
  const result=await roles(...args);
  // Private acknowledgement already completed. The next role read is
  // inside the registered command's native GM authorization, before setup.
  if(f.raw.length===1&&!revoked){
   assert.equal(f.raw[0].body.type,5);assert.equal(app.root.sceneStore.activeSessions(G).length,0);
   revoked=true;f.client.emit('channelUpdate',f.channel,{...f.channel,name:'changed-route'});
  }
  return result;
 };
 await issue(event);
 assert.equal(revoked,true);assert.equal(observed,1);assert.equal(app.qualification.status(),'stopped');
 const saved=receipt(ID),sessions=app.root.sceneStore.activeSessions(G);
 assert.equal(f.raw.length,1);assert.equal(f.raw[0].body.data.flags,64);
 console.log('NC6_RESTRICTED_COMMAND_REVOCATION',JSON.stringify({observed,guard:app.qualification.status(),sessions:sessions.length,processing:saved?.processing,reply:saved?.reply,rawWrites:f.raw.length}));
 assert.equal(sessions.length,0,'Observed route revocation before native GM authority completes must prevent new effects');
 assert.equal(saved.processing,'held');
});
