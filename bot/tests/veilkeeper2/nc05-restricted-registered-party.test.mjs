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

import {createNativeRoot} from '../../src/v2/native-root.js';
import {openSceneStore} from '../../src/v2/scene-store.js';
test('NC5 registered restricted party messages commit only while route authority remains current',async t=>{
 const f=sdk(t),dir=mkdtempSync(join(tmpdir(),'nc5-restricted-party-')),errors=[];
 let root,guard,blocked=()=>{};t.after(async()=>{blocked();await root?.drain();guard?.close();root?.close();rmSync(dir,{recursive:true,force:true});});
 const seed=openSceneStore(join(dir,'scenes.sqlite'));
 const character={id:'pc',guild_id:G,owner_user_id:A,status:'active',name:'Test observer',data:{}};
 try{seed.commitSnapshot({campaignId:G,principal:'fixture',sourceRef:'fixture:registered-party',records:[
   {kind:'session',data:{id:'session',campaignId:G,status:'active'}},
   {kind:'scene',data:{id:'scene',campaignId:G,sessionId:'session',status:'active',participants:[{actorId:'pc',userId:A,presence:'present'}]}},
   {kind:'actor',data:{id:'pc',campaignId:G,sceneId:'scene',kind:'pc',status:'active',ownerUserId:A,controllerUserId:A,controlRole:'owner'}},
   {kind:'channel',data:{id:C,campaignId:G,sceneId:'scene',kind:'party',permissionsVerified:true,recipientIds:[A,R],writerIds:[A,R],ownerUserId:null}}
  ].map(r=>({...r,expectedRevision:null}))},{check(){}});}finally{seed.close();}
 const byId=new Map(),reads=new Map(),revokedId='20002',stableId='20001',queuedId='20003';let revoked=false;
 const gate=new Promise(resolve=>{blocked=resolve;});let entered;const atBarrier=new Promise(resolve=>{entered=resolve;});
 f.channel.messages={async fetch({message:id}){
  await f.client.rest.get(Routes.channelMessage(C,id));
  reads.set(id,(reads.get(id)??0)+1);
  if(id===revokedId&&reads.get(id)===1){entered();await gate;revoked=true;f.client.emit('channelUpdate',f.channel,{...f.channel,name:'changed-route'});}
  return byId.get(id);
 }};
 guard=installRestrictedDiscordQualification({client:f.client,scope:restrictedQualificationOptions(env,G),onError:e=>errors.push(e.message)});
 root=createNativeRoot({client:f.client,directory:dir,characterRepository:{getCharacter:id=>id==='pc'?structuredClone(character):null,listCharacters:()=>[structuredClone(character)]},campaignRepository:{getCampaign:g=>({guild_id:g,gm_role_id:null})},gmPolicy:{gmUserIds:[A]},rng:()=>{throw Error('Unexpected dice');},provider:null,directorEnabled:false,publicationEnabled:false,privateImportsEnabled:false,nativeRulesStoreEnabled:false,nativeFeatureRollsEnabled:false,qualificationScope:guard,allowedGuildIds:new Set([G]),onError:e=>errors.push(e.message)});
 guard.bindSceneStore(root.sceneStore);await guard.activate();
 const msg=id=>{const m=f.message({id,content:'Synthetic declaration '+id});byId.set(id,m);return m;};
 const read=id=>root.sceneStore.readers.readMessage(G,id);
 f.client.emit('messageCreate',msg(stableId));await guard.drain();await root.drain();
 assert.equal(read(stableId)?.text,'Synthetic declaration '+stableId,errors.join(';'));assert.equal(reads.get(stableId),1); // NC7: second intake read reuses this dispatch's readback
 const saved=read(stableId);
 f.client.emit('messageCreate',msg(revokedId));await guard.drain();
 await Promise.race([atBarrier,root.drain().then(()=>{throw Error('Second source read not reached: '+errors.join(';'));})]);
 f.client.emit('messageCreate',msg(queuedId));await guard.drain();blocked();await root.drain();
 assert.equal(revoked,true);assert.equal(guard.status(),'stopped');
 assert.deepEqual(read(stableId),saved);assert.equal(read(revokedId),null);assert.equal(read(queuedId),null);assert.equal(reads.has(queuedId),false);
 assert.equal(f.raw.length,2);assert.ok(f.raw.every(r=>r.method==='GET'));
 assert.ok(errors.some(e=>/scope unavailable/.test(e)));
 console.log('NC5_RESTRICTED_REGISTERED_PARTY',JSON.stringify({captured:1,revokedCaptured:0,queuedCaptured:0,rawReads:f.raw.length,guard:guard.status()}));
});
