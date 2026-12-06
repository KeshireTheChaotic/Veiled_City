import test from 'node:test';
import assert from 'node:assert/strict';
import {Client,ChannelType,PermissionsBitField,PermissionFlagsBits as P,Routes} from 'discord.js';
import {mkdtempSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {restrictedQualificationOptions,installRestrictedDiscordQualification} from '../../src/v2/restricted-discord-qualification.js';
import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
import {startNative} from '../../src/v2/native-start.js';

const G='10001',C='10002',B='10003',A='10004',R='10005',OTHER='10006',ID='10007';
const env={VK2_QUALIFICATION_CHANNEL_ID:C,VK2_QUALIFICATION_BOT_ID:B,VK2_QUALIFICATION_READER_IDS:A+','+R,VK2_QUALIFICATION_ACTOR_IDS:A};
function sdk(t,single=false){
 const raw=[],messages=new Map();let sends=0;const client=new Client({intents:[],rest:{async makeRequest(url,o){
  const u=new URL(url);raw.push({path:u.pathname,method:o.method,body:typeof o.body==='string'?JSON.parse(o.body):o.body?.get?.('payload_json')?JSON.parse(o.body.get('payload_json')):null,attachment:o.body?.has?.('files[0]')===true});
  if(o.method==='GET'&&u.pathname.includes('/messages/')){
   const m=messages.get(u.pathname.split('/').at(-1));assert.ok(m,'Unknown fixture message');
   return new Response(JSON.stringify(m),{status:200,headers:{'content-type':'application/json'}});
  }
  if(o.method==='POST'&&u.pathname.endsWith('/channels/'+C+'/messages')){
   const m={...raw.at(-1).body,id:String(30000+(++sends)),guildId:G,channelId:C,author:{id:B,bot:true},webhookId:null,system:false};messages.set(m.id,m);
   if(fail)throw Error('fixture delivery response lost');
   return new Response(JSON.stringify(m),{status:200,headers:{'content-type':'application/json'}});
  }
  if(fail&&o.method!=='GET')throw Error('fixture delivery response lost');
  return new Response(JSON.stringify({id:ID,channel_id:C}),{status:200,headers:{'content-type':'application/json'}});
 }}});
 client.rest.setToken('fixture-not-live');
 client.user={id:B,bot:true};
 let name='gm-log',type=ChannelType.GuildText,extra=false,read=true,write=true,fail=false,memberReads=0;
 const channel={id:C,guildId:G,get name(){return name;},get type(){return type;},permissionsFor(m){return new PermissionsBitField((m.id!==A||read)?[P.ViewChannel,...(m.id!==A||write?[P.SendMessages]:[])]:[]);}};
 const member=mid=>({id:mid,permissions:new PermissionsBitField(),roles:{cache:new Map()},user:{id:mid,bot:mid===B}});
 const guild={id:G,get memberCount(){return (single?2:3)+(extra?1:0);},channels:{async fetch(id){assert.equal(id,C);return channel;}},roles:{async fetch(){return new Map();}},members:{async list(){memberReads++;return new Map([B,A,...(single?[]:[R]),...(extra?[OTHER]:[])].map(id=>[id,member(id)]));}}};
 client.guilds.fetch=async req=>{assert.equal(req.guild,G);return guild;};
 t.after(()=>{client.rest.clearHashSweeper();client.rest.clearHandlerSweeper();});
 const event=(over={})=>({client,id:ID,guildId:G,channelId:C,channel,user:{id:A,bot:false},applicationId:B,token:'fixture-interaction-token',isButton:()=>true,isChatInputCommand:()=>false,...over});
 const message=(over={})=>({client,id:ID,guildId:G,channelId:C,channel,author:{id:A,bot:false},...over});
 return {client,raw,event,message,channel,messages,mutate(v){if('name'in v)name=v.name;if('type'in v)type=v.type;if('extra'in v)extra=v.extra;if('read'in v)read=v.read;if('write'in v)write=v.write;if('fail'in v)fail=v.fail;},reads:()=>memberReads};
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

import {createHash} from 'node:crypto';
import {createNativeRoot} from '../../src/v2/native-root.js';
import {readDeliveredNarrative} from '../../src/v2/publication-memory.js';
import {openTurnStore} from '../../src/v2/turn-store.js';
import {buildNativeCommands} from '../../src/v2/command-definitions.js';
const sha=v=>createHash('sha256').update(v).digest('hex');
const packet=()=>({schema:'veilkeeper-native-starting-character-v1',character:{name:'Synthetic Archivist',class:'Witch',subclass:'Hedge',ancestry:'Human',community:'Loreborne',domains:['Sage','Hex'],traits:{Agility:0,Strength:-1,Finesse:0,Instinct:1,Presence:1,Knowledge:2},experiences:[{name:'Archivist',modifier:2},{name:'Local Reporter',modifier:2}],domain_cards:[{name:'Jinx',domain:'Hex'},{name:'Sympathetic Thread',domain:'Hex'}],inventory:[{name:'Longsword',quantity:1,equipped:true},{name:'Leather Armor',quantity:1,equipped:true},{name:'Minor Health Potion',quantity:1,equipped:false}]}});
async function setup(t,mode){
 const narrative=mode==='narration',f=sdk(t,narrative),dir=mkdtempSync(join(tmpdir(),'nc5-restricted-setup-')),role='10008',errors=[],raw=Buffer.from(JSON.stringify(packet()));let app,repo,fetches=0,logins=0,n=20000,packets=[],importing=false,ownerReads=0;
 t.mock.method(globalThis,'fetch',async()=>{fetches++;throw Error('Unexpected remote attachment fetch');});
 t.after(async()=>{await app?.close();rmSync(dir,{recursive:true,force:true});});
 const guild=await f.client.guilds.fetch({guild:G}),list=guild.members.list;
 guild.roles.fetch=async()=>new Map([[role,{}]]);
 guild.members.list=async(...args)=>{const rows=await list(...args);for(const member of rows.values()){member.guild=guild;if(member.id===A)member.roles.cache.set(role,{});}return rows;};
 guild.members.fetch=async({user})=>{const m=(await guild.members.list()).get(user);if(importing&&++ownerReads===5&&mode==='revoked')f.client.emit('channelUpdate',f.channel,{...f.channel,name:'changed-route'});return m;};
 f.client.login=async()=>{logins++;};f.client.destroy=async()=>{};
 const packetPath=join(dir,'nc7-synthetic.json');writeFileSync(packetPath,mode==='invalid-file'?Buffer.from('changed'):raw);
 const approved={VK2_QUALIFICATION_SYNTHETIC_IMPORT:'1',VK2_QUALIFICATION_IMPORT_PATH:packetPath,VK2_QUALIFICATION_IMPORT_SHA256:sha(raw)};
 const rootDir=join(dir,'native'),leaseDir=join(dir,'lease'),options={env:{...env,...(narrative?{VK2_QUALIFICATION_READER_IDS:A}:{}),...(mode==='disabled'?{}:approved),VK2_NATIVE_DIR:rootDir,VK2_GUILD_LEASE_DIR:leaseDir,VK2_ALLOWED_GUILD_ID:G,VK2_GM_ROLE_ID:role,VK2_RESUME:'0',VK2_INFERENCE:narrative?'1':'0',VK2_MAX_TURNS:'10',VK2_DIRECTOR:'0',VK2_FEATURE_ROLLS:'0',DISCORD_TOKEN:'fixture-not-live'},createProvider:async()=>({async generate(p){packets.push(structuredClone(p.context));return {text:'Rain taps against the glass.',materialClaims:[]};}}),createClient:()=>f.client,createRoot:o=>{repo=o.characterRepository;return createNativeRoot(o);},rng:()=>{throw Error('Unexpected dice');},onError:e=>errors.push(e.message)};
 if(mode==='invalid-file'){await assert.rejects(()=>startNative(options),/Exact reviewed local synthetic packet required/);assert.equal(logins,0);assert.equal(existsSync(rootDir),false);return;}
 app=await startNative(options);
 async function issue(commandName,sub,values={},over={}){
  const id=String(++n),attachmentId='30001',attachment={id:attachmentId,name:'nc7-synthetic.json',size:raw.length,url:'https://cdn.discordapp.com/attachments/'+C+'/'+attachmentId+'/nc7-synthetic.json'};
  importing=sub==='qualification-import';ownerReads=0;
  const e=f.event({id,...(mode==='wrong-owner'&&importing?{user:{id:R,bot:false}}:{}),token:'fixture-'+id,isChatInputCommand:()=>true,isButton:()=>false,commandName,createdTimestamp:Date.now(),options:{getSubcommand:()=>sub,getSubcommandGroup:()=>null,getString:k=>values[k]??null,getUser:()=>({id:A,bot:false}),getAttachment:k=>k==='file'?{...attachment,...over}:null},deferred:false,replied:false,ephemeral:false,async deferReply(o){await this.client.rest.post(Routes.interactionCallback(this.id,this.token),{auth:false,body:{type:5,data:{flags:o.flags}}});this.deferred=true;this.ephemeral=true;},async editReply(o){await this.client.rest.patch(Routes.webhookMessage(B,this.token,'@original'),{auth:false,body:{content:o.content}});}});
  f.client.emit('interactionCreate',e);await app.qualification.drain();await app.root.drain();return e;
 }
 const read=id=>{const db=openInteractionReceipts(join(rootDir,'interactions.sqlite'));try{return db.read(id);}finally{db.close();}};
 return {f,app,repo,issue,read,errors,approved,options,raw,rootDir,packets,get fetches(){return fetches;},get logins(){return logins;}};
}
for(const mode of ['stable','narration'])test('NC5 restricted fresh setup uses existing observed commands and party '+mode,async t=>{
 const h=await setup(t,mode),{app,f,repo,issue,read}=h;
 assert.equal(repo.listCampaignPartyCharacters(G).length,0);
 const started=await issue('vc-session','start',{title:'Synthetic restricted setup',assembly:'auto'});assert.equal(read(started.id).processing,'committed',h.errors.join(';'));
 const [session]=app.root.sceneStore.activeSessions(G),[scene]=app.root.sceneStore.activeScenes(G,session.id),channel=app.root.sceneStore.readers.readChannel(G,C);
 assert.equal(channel.sceneId,scene.id);assert.equal(channel.kind,'party');assert.deepEqual(channel.recipientIds,mode==='narration'?[A]:[A,R]);assert.deepEqual(scene.participants,[]);
 const imported=await issue('vc-gm','qualification-import',{snapshot:sha(h.raw)});assert.equal(read(imported.id).processing,'committed',h.errors.join(';'));
 const [pc]=repo.listCampaignPartyCharacters(G);assert.ok(pc);assert.equal(pc.owner_user_id,A);assert.equal(h.fetches,0);assert.equal(app.root.sceneStore.readers.readActor(G,pc.id),null);
 const registered=await issue('vc-gm','register-character',{character:pc.id});assert.equal(read(registered.id).processing,'committed',h.errors.join(';'));
 const preview=await issue('vc-gm','bootstrap-preview',{character:pc.id});assert.equal(read(preview.id).processing,'committed',h.errors.join(';'));
 const snapshot=f.raw.at(-1).body?.content?.match(/snapshotHash ([a-f0-9]{64})/)?.[1];assert.ok(snapshot);
 const boot=await issue('vc-gm','bootstrap-review',{character:pc.id,snapshot});assert.equal(read(boot.id).processing,'committed',h.errors.join(';'));assert.ok(app.root.actionStore.readPcLife(G,pc.id));
 const present=await issue('vc-session','present',{character:pc.id});assert.equal(read(present.id).processing,'committed',h.errors.join(';'));
 assert.deepEqual(app.root.sceneStore.readers.readScene(G,scene.id).participants,[{actorId:pc.id,userId:A,presence:'present'}]);
 const m=f.message({id:'40001',content:'Good evening.',webhookId:null,system:false});const {client,channel:_,...plain}=m;f.messages.set(m.id,plain);f.channel.messages={fetch:async({message})=>f.client.rest.get(Routes.channelMessage(C,message))};f.channel.send=body=>f.client.rest.post(Routes.channelMessages(C),{body});
 f.client.emit('messageCreate',m);await app.qualification.drain();await app.root.drain();
 assert.equal(app.root.sceneStore.readers.readMessage(G,m.id)?.text,m.content,h.errors.join(';'));
 assert.deepEqual(h.errors,[]);assert.equal(h.logins,1);assert.equal(app.qualification.status(),'active');const writes=f.raw.filter(r=>r.method==='POST'&&r.path.endsWith('/channels/'+C+'/messages'));if(mode==='narration'){const ref='source:'+sha(JSON.stringify([G,m.id,pc.id])),db=openTurnStore(join(h.rootDir,'turns.sqlite'));try{assert.equal(db.inspectNative(G,ref)?.status,'published');const delivered=readDeliveredNarrative(db,G,ref);assert.equal(delivered.text,'Rain taps against the glass.');assert.deepEqual(delivered.audience.recipients,[A]);}finally{db.close();}const memories=app.root.knowledgeStore.candidateRefs(G,scene.id).map(id=>app.root.knowledgeStore.metadata(G,id)).filter(v=>v.origin?.kind==='native_gm_statement'&&v.origin.sourceRef===ref);assert.equal(memories.length,1);assert.deepEqual(memories[0].recipientIds,[A]);assert.equal(app.root.publicationMemory.validate(memories[0]),true);assert.equal(h.packets.length,1);assert.equal(writes.length,1);}else{assert.equal(h.packets.length,0);assert.equal(writes.length,0);}
 console.log('NC5_RESTRICTED_FRESH_SETUP',JSON.stringify({characters:1,attendees:1,party:true,remoteFetches:h.fetches,sourceCaptured:true,rawRequests:f.raw.length,logins:h.logins}));
});
for(const mode of ['disabled','wrong-owner','wrong-digest','ordinary-remote','revoked'])test('NC5 restricted local synthetic import holds '+mode,async t=>{
 const h=await setup(t,mode),{app,repo,issue,read,f}=h;
 const started=await issue('vc-session','start',{title:'Synthetic restricted setup',assembly:'auto'});assert.equal(read(started.id).processing,'committed',h.errors.join(';'));
 const before=f.raw.length;
 const result=mode==='ordinary-remote'?await issue('vc-character','import'):await issue('vc-gm','qualification-import',{snapshot:mode==='wrong-digest'?'0'.repeat(64):sha(h.raw)});
 if(mode==='wrong-owner'){assert.equal(read(result.id),null);assert.equal(f.raw.length,before);assert.equal(app.qualification.status(),'active');}else{assert.equal(read(result.id)?.processing,'held',h.errors.join(';'));assert.equal(app.qualification.status(),mode==='ordinary-remote'?'active':'stopped');}
 assert.equal(repo.listCampaignPartyCharacters(G).length,0);assert.equal(h.fetches,0);
});
test('NC5 mismatched local file is refused before native directory creation and login',async t=>{await setup(t,'invalid-file');});
test('NC5 incomplete synthetic settings and unreviewed schema are refused',()=>{
 const data={...env,VK2_QUALIFICATION_SYNTHETIC_IMPORT:'1'};assert.throws(()=>restrictedQualificationOptions(data,G),/scope unavailable/);
 assert.throws(()=>restrictedQualificationOptions({VK2_QUALIFICATION_SYNTHETIC_IMPORT:'1'},G),/scope unavailable/);
 const gm=commands=>commands.find(c=>c.name==='vc-gm').options;
 assert.equal(gm(buildNativeCommands()).some(c=>c.name==='qualification-import'),false);
 const command=gm(buildNativeCommands({qualificationSetupEnabled:true})).find(c=>c.name==='qualification-import');assert.equal(command.options[0].name,'snapshot');assert.equal(command.options[0].min_length,64);assert.equal(command.options[0].max_length,64);
});
test('NC5 reviewed local packet cannot be admitted again under another interaction',async t=>{
 const h=await setup(t,'repeat'),{app,repo,issue,read}=h;
 await issue('vc-session','start',{title:'Synthetic restricted setup',assembly:'auto'});
 const first=await issue('vc-gm','qualification-import',{snapshot:sha(h.raw)});assert.equal(read(first.id).processing,'committed');
 const saved=repo.listCampaignPartyCharacters(G);assert.equal(saved.length,1);assert.equal(h.fetches,0);
 const second=await issue('vc-gm','qualification-import',{snapshot:sha(h.raw)});assert.equal(read(second.id).processing,'held');
 assert.deepEqual(repo.listCampaignPartyCharacters(G),saved);assert.equal(h.fetches,0);assert.equal(app.qualification.status(),'stopped');
});
