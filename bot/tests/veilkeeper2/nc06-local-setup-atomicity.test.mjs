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

import {DatabaseSync} from 'node:sqlite';
import {prepareStartingCharacter} from '../../src/v2/starting-character-preparation.js';
test('NC6 reviewed local packet remains byte-pinned after on-disk replacement',async t=>{
 const h=await setup(t,'pin'),{app,repo,issue,read}=h;
 const expected=prepareStartingCharacter(JSON.parse(h.raw.toString()));
 const replacement=packet();replacement.character.name='UNREVIEWED replacement';
 const different=prepareStartingCharacter(replacement);assert.notEqual(different.sheetHash,expected.sheetHash);
 writeFileSync(h.approved.VK2_QUALIFICATION_IMPORT_PATH,JSON.stringify(replacement));
 const start=await issue('vc-session','start',{title:'Synthetic pinned setup',assembly:'auto'});assert.equal(read(start.id).processing,'committed');
 const event=await issue('vc-gm','qualification-import',{snapshot:sha(h.raw)}),receipt=read(event.id);
 assert.equal(receipt.processing,'committed',h.errors.join(';'));assert.equal(receipt.reply,'delivered');
 const [pc]=repo.listCampaignPartyCharacters(G);assert.ok(pc);assert.equal(repo.listCampaignPartyCharacters(G).length,1);
 assert.equal(pc.owner_user_id,A);assert.deepEqual(pc.data,expected.sheet);assert.equal(app.root.sceneStore.readers.readActor(G,pc.id),null);assert.equal(app.root.actionStore.readPcLife(G,pc.id),null);
 const exact=repo.readAdmissionForInteraction(G,event.id,receipt.bindingHash);
 assert.equal(exact.sheetHash,expected.sheetHash);assert.equal(exact.ownerUserId,A);assert.equal(exact.principal,A);assert.equal(receipt.receipt.id,pc.id);assert.equal(receipt.receipt.hash,sha(JSON.stringify(exact)));
 assert.equal(repo.findExportCharacter(G,replacement.character.name),null);assert.equal(h.fetches,0);
 assert.deepEqual(h.errors,[]);assert.equal(app.qualification.status(),'active');
 console.log('NC6_LOCAL_PIN',{admittedOriginal:true,unreviewedReplacement:false,sourceReceipt:true,owner:A,lifeInitialized:false,remoteFetches:h.fetches});
});
test('NC6 restricted party route and scene setup are atomic at receipt failure',async t=>{
 const h=await setup(t,'atomic'),{app,repo,issue,read}=h;
 const sql=statement=>{const db=new DatabaseSync(join(h.rootDir,'scenes.sqlite'));try{db.exec(statement);}finally{db.close();}};
 const count=()=>{const db=new DatabaseSync(join(h.rootDir,'scenes.sqlite'),{readOnly:true});try{return Object.fromEntries(['vk2_scene_history','vk2_scene_heads','vk2_scene_receipts'].map(table=>[table,db.prepare("SELECT count(*) AS n FROM "+table+" WHERE campaign=?").get(G).n]));}finally{db.close();}};
 sql("CREATE TRIGGER nc6_setup_receipt_fault BEFORE INSERT ON vk2_scene_receipts WHEN NEW.source LIKE 'session-start:%' BEGIN SELECT CASE WHEN (SELECT count(*) FROM vk2_scene_heads WHERE campaign=NEW.campaign AND kind IN ('session','scene','channel'))<>3 THEN RAISE(ABORT,'NC6 missing atomic setup writes') END; SELECT RAISE(ABORT,'NC6 setup receipt fault'); END");
 const failed=await issue('vc-session','start',{title:'Synthetic atomic setup',assembly:'auto'}),held=read(failed.id);
 assert.equal(held.processing,'held');assert.equal(held.hold,'effects');assert.equal(held.reply,'delivered');
 assert.ok(h.errors.some(e=>e.includes('NC6 setup receipt fault')),h.errors.join(';'));
 assert.deepEqual(app.root.sceneStore.activeSessions(G),[]);assert.equal(app.root.sceneStore.readers.readChannel(G,C),null);
 assert.deepEqual(count(),{vk2_scene_history:0,vk2_scene_heads:0,vk2_scene_receipts:0});assert.equal(repo.listCampaignPartyCharacters(G).length,0);
 sql('DROP TRIGGER nc6_setup_receipt_fault');
 const writes=h.f.raw.length;h.f.client.emit('interactionCreate',failed);await app.qualification.drain();await app.root.drain();
 assert.equal(h.f.raw.length,writes);assert.deepEqual(read(failed.id),held);assert.deepEqual(app.root.sceneStore.activeSessions(G),[]);
 const fresh=await issue('vc-session','start',{title:'Synthetic atomic setup',assembly:'auto'});assert.equal(read(fresh.id).processing,'committed',h.errors.join(';'));
 const [session]=app.root.sceneStore.activeSessions(G),[scene]=app.root.sceneStore.activeScenes(G,session.id),channel=app.root.sceneStore.readers.readChannel(G,C);
 assert.deepEqual(scene.participants,[]);assert.equal(channel.sceneId,scene.id);assert.deepEqual(channel.recipientIds,[A,R]);
 assert.deepEqual(count(),{vk2_scene_history:3,vk2_scene_heads:3,vk2_scene_receipts:1});assert.equal(repo.listCampaignPartyCharacters(G).length,0);assert.equal(app.qualification.status(),'active');assert.equal(h.fetches,0);
 console.log('NC6_LOCAL_SETUP_ATOMIC',{rollback:true,heldDuplicate:true,fresh:count(),remoteFetches:h.fetches});
});
