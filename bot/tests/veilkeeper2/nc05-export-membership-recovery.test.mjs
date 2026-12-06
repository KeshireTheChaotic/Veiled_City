import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync,existsSync,readdirSync,readFileSync,writeFileSync,renameSync,copyFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {ChannelType,PermissionsBitField,PermissionFlagsBits as P,MessageFlags} from 'discord.js';
import {startNative} from '../../src/v2/native-start.js';
import {createNativeRoot} from '../../src/v2/native-root.js';
import {createRuntimeSnapshot,inspectRuntimeSnapshot,restoreRuntimeSnapshot} from '../../src/v2/runtime-snapshots.js';
import {prepareRuntimeDirectory} from '../../src/v2/runtime-directory.js';
import {createConditionSourceReader,npcVulnerabilitySources} from '../../src/v2/rules/condition-history.js';
import {mockSemanticProvider} from './helpers/mock-semantic-provider.mjs';
import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
const campaign='10001',gm='10002',owner='10003',role='10004',channelId='10005';
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const packet=()=>({schema:'veilkeeper-native-starting-character-v1',character:{name:'Synthetic Archivist',class:'Witch',subclass:'Hedge',ancestry:'Human',community:'Loreborne',domains:['Sage','Hex'],traits:{Agility:0,Strength:-1,Finesse:0,Instinct:1,Presence:1,Knowledge:2},experiences:[{name:'Archivist',modifier:2},{name:'Local Reporter',modifier:2}],domain_cards:[{name:'Jinx',domain:'Hex'},{name:'Sympathetic Thread',domain:'Hex'}],inventory:[{name:'Longsword',quantity:1,equipped:true},{name:'Leather Armor',quantity:1,equipped:true},{name:'Minor Health Potion',quantity:1,equipped:false}]}});
function fixture(t){
 const base=mkdtempSync(join(tmpdir(),'nc5-fresh-runtime-')),directory=join(base,'native'),leaseDirectory=join(base,'leases');
 const env={VK2_NATIVE_DIR:directory,VK2_ALLOWED_GUILD_ID:campaign,VK2_GUILD_LEASE_DIR:leaseDirectory,VK2_GM_ROLE_ID:role,DISCORD_TOKEN:'fixture-not-live'};
 let app,repository,downloads=0,raw=Buffer.from(JSON.stringify(packet())),calls=0,logins=0,clientCount=0;
 const errors=[],replies=[],clients=[],messages=new Map(),sent=[];let generate=async()=>({text:'Ilex says, "The parcel is harmless."'});
 const createClient=()=>{
  clientCount++;
  const client=new EventEmitter();client.user={id:'10099'};client.login=async token=>{assert.equal(token,env.DISCORD_TOKEN);logins++;};client.destroy=async()=>{};
  const guild={id:campaign},roles=new Map([[role,{}]]),gmMember={id:gm,guild,user:{id:gm,bot:false},roles:{cache:new Map([[role,{}]])},permissions:new PermissionsBitField([])},ownerMember={id:owner,guild,user:{id:owner,bot:false},roles:{cache:new Map()},permissions:new PermissionsBitField([])},members=new Map([[gm,gmMember],[owner,ownerMember]]);
  const channel={id:channelId,guildId:campaign,type:ChannelType.GuildText,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages])};
  members.set(client.user.id,{id:client.user.id,guild,user:{id:client.user.id,bot:true},roles:{cache:new Map()},permissions:new PermissionsBitField([])});
  members.set('10010',{id:'10010',guild,user:{id:'10010',bot:false},roles:{cache:new Map()},permissions:new PermissionsBitField([])});
  const privateChannel={...channel,id:'10100',permissionsFor:m=>new PermissionsBitField([owner,gm,client.user.id].includes(m?.id??m)?[P.ViewChannel,P.SendMessages]:[]),messages:{fetch:async({message})=>messages.get(message)??sent.find(m=>m.id===message)},send:async body=>{const msg={...structuredClone(body),id:'sent-'+(sent.length+1),guildId:campaign,channelId:'10100',author:{id:client.user.id,bot:true},webhookId:null,system:false};sent.push(msg);return msg;}};
  guild.memberCount=members.size;guild.members={fetch:async({user})=>members.get(user),list:async()=>members};guild.roles={fetch:async()=>roles};guild.channels={fetch:async id=>id==='10100'?privateChannel:channel};client.guilds={fetch:async()=>guild};clients.push(client);return client;
 };
 const options={env,createClient,createProvider:async()=>mockSemanticProvider({generate:async p=>{calls++;return generate(p);}}),createRoot:opts=>{repository=opts.characterRepository;return createNativeRoot({...opts,gmImportFetch:async(_url,o)=>{assert.equal(o.redirect,'error');downloads++;return new Response(raw);}});},onError:e=>errors.push(e.message)};
 const start=async(over={})=>{app=await startNative({...options,env:{...env,...over}});return app;};
 const close=async()=>{await app?.close();app=null;};
 t.after(async()=>{await close();rmSync(base,{recursive:true,force:true});});
 async function issue(id,{commandName='vc-character',sub='import',values={},user=gm,selected=owner,failReply=false,privateDefer=true}={}){
  const client=app.client,e={id,client,guildId:campaign,channelId,user:{id:user,bot:false},createdTimestamp:Date.now(),commandName,deferred:false,replied:false,ephemeral:false,isChatInputCommand:()=>true,options:{getSubcommand:()=>sub,getSubcommandGroup:()=>null,getString:n=>values[n]??null,getUser:()=>({id:selected,bot:false}),getBoolean:n=>values[n]??null,getAttachment:n=>n==='file'?{id:'10006',name:'character.json',size:raw.length,url:'https://cdn.discordapp.com/attachments/10005/10006/character.json'}:null},deferReply:async o=>{assert.equal(o.flags,MessageFlags.Ephemeral);e.ephemeral=privateDefer;e.deferred=true;},editReply:async o=>{replies.push([id,o.content,o.files]);if(failReply)throw Error('Lost private response');},reply:async o=>replies.push([id,o.content,o.files])};
  client.emit('interactionCreate',e);await app.root.drain();
 }
 return {base,directory,leaseDirectory,env,options,start,close,issue,errors,replies,messages,sent,setGenerate:v=>generate=v,request:{directory,guildId:campaign,leaseDirectory,destination:join(base,'snapshot')},get repository(){return repository;},get app(){return app;},get calls(){return calls;},get downloads(){return downloads;},get logins(){return logins;},get clientCount(){return clientCount;},setRaw:p=>{raw=Buffer.from(JSON.stringify(p));}};
}

const allFiles=(f,id)=>f.replies.filter(r=>r[0]===id&&Array.isArray(r[2])).flatMap(r=>r[2]);
const payload=(f,id,prefix)=>JSON.parse(allFiles(f,id).find(v=>v.name.startsWith(prefix)&&v.name.endsWith('.json')).attachment.toString('utf8'));
const configuration={VK2_DIRECTOR:'0',VK2_FEATURE_ROLLS:'0'};
async function setup(f){
 await f.start(configuration);await f.issue('20001');
 const actor=f.repository.listCampaignPartyCharacters(campaign)[0];assert.ok(actor,f.errors.join('|'));
 await f.issue('20002',{commandName:'vc-session',sub:'start',values:{title:'Native exports',assembly:'auto'}});
 await f.issue('20003',{commandName:'vc-gm',sub:'register-character',values:{character:actor.id}});
 await f.issue('20004',{commandName:'vc-gm',sub:'bootstrap-preview',values:{character:actor.id}});
 const snapshot=f.replies.find(v=>v[0]==='20004')?.[1].match(/snapshotHash ([a-f0-9]{64})/)?.[1];assert.ok(snapshot,f.errors.join('|'));
 await f.issue('20005',{commandName:'vc-gm',sub:'bootstrap-review',values:{character:actor.id,snapshot}});
 assert.equal(f.app.root.actionStore.readPcLife(campaign,actor.id)?.hope.hope,2,f.errors.join('|'));
 return actor;
}
async function deliver(f,actor){
 const root=f.app.root,control=root.sceneStore.readers.readActor(campaign,actor.id),scene=root.sceneStore.readers.readScene(campaign,control.sceneId);
 const {revision,authorityRevision,participantRevisions,...data}=scene;
 root.sceneStore.commitSnapshot({campaignId:campaign,principal:'fixture-setup',sourceRef:'export-audience',records:[
  {kind:'scene',expectedRevision:Number(revision),data:{...data,participants:[{userId:owner,actorId:actor.id,presence:'present'}]}},
  {kind:'channel',expectedRevision:null,data:{id:'10100',campaignId:campaign,sceneId:scene.id,kind:'private',ownerUserId:owner,permissionsVerified:true,recipientIds:[owner],writerIds:[owner]}},
  {kind:'actor',expectedRevision:null,data:{id:'clerk',name:'Ilex',campaignId:campaign,sceneId:scene.id,kind:'npc',status:'active',controllerUserId:null}}
 ]},{check(){}});
 const text='Ilex says, "The parcel is harmless."';
 f.setGenerate(async p=>!p.history?.length&&!p.context.repair&&p.context.portrayal?.kind!=='independent_npc'?{toolCalls:[{id:'speech',name:'knowledge_propose',arguments:{source_ref:p.context.source_ref,kind:'testimony',claim:'The parcel is harmless.',subject_ref:'clerk',speech:{rendered:text}}}]}:{text});
 const msg={id:'30001',guildId:campaign,channelId:'10100',author:{id:owner,bot:false},content:'Good evening.',webhookId:null,system:false};f.messages.set(msg.id,msg);f.app.client.emit('messageCreate',msg);await root.drain();
 assert.equal(f.sent.length,1,JSON.stringify(f.errors));const refs=root.knowledgeStore.exportDeliveredRefs(campaign,owner,actor.id);
 assert.equal(refs.length,2,JSON.stringify(f.errors));assert.ok(refs.some(r=>r.startsWith('npc-speech:')));return refs;
}

test('owner export refuses a leave/rejoin with a different membership timestamp even without an observed event',async t=>{
 const f=fixture(t),actor=await setup(f),guild=await f.app.client.guilds.fetch({guild:campaign,force:true}),fetch=guild.members.fetch;let reads=0;
 guild.members.fetch=async args=>{const m=await fetch(args);return args.user===owner?{...m,joinedTimestamp:++reads===1?100:200}:m;};
 await f.issue('20501',{sub:'export',user:owner,values:{character:actor.id,format:'json'}});
 assert.equal(reads,2);assert.equal(allFiles(f,'20501').length,0);assert.ok(f.errors.some(e=>e.includes('membership changed')));
 guild.members.fetch=fetch;
 await f.issue('20502',{sub:'export',user:owner,values:{character:actor.id,format:'json'}});
 assert.equal(allFiles(f,'20502').length,1);
});
test('observed GM membership update invalidates only the in-flight export, not a later fresh request',async t=>{
 const f=fixture(t),actor=await setup(f),client=f.app.client,guild=await client.guilds.fetch({guild:campaign,force:true}),fetch=guild.members.fetch;let reads=0;
 guild.members.fetch=async args=>{const m=await fetch(args);if(args.user===gm&&++reads===2)client.emit('guildMemberUpdate',m,m);return m;};
 await f.issue('20503',{sub:'export-gm',user:gm,values:{character:actor.id,format:'json'}});
 assert.equal(reads,2);assert.equal(allFiles(f,'20503').length,0);assert.ok(f.errors.some(e=>e.includes('Observed export membership revoked')));
 guild.members.fetch=fetch;
 await f.issue('20504',{sub:'export-gm',user:gm,values:{character:actor.id,format:'json'}});
 assert.equal(allFiles(f,'20504').length,3);
});
