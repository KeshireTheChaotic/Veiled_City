// NC7 proposal: registered restricted party turn counts complete member-list reads (Discord limit 10 per 10 s).
// Derived from nc06-restricted-party-narration (stable mode only).
﻿import test from 'node:test';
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
 const guild={id:G,get memberCount(){return extra?4:3;},channels:{async fetch(id){assert.equal(id,C);return channel;}},roles:{async fetch(){return new Map();}},members:{async list(){memberReads++;return new Map([B,A,R,...(extra?[OTHER]:[])].map(id=>[id,member(id)]));}}};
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
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {readDeliveredNarrative} from '../../src/v2/publication-memory.js';
import {openTurnStore} from '../../src/v2/turn-store.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const sheet=()=>({name:'Mira',level:1,class:'Witch',subclass:'Hedge',ancestry:'Human',community:'Loreborne',domains:['Sage','Hex'],traits:{Agility:0,Strength:-1,Finesse:0,Instinct:1,Presence:1,Knowledge:2},resources:{hp:{current:0,max:6},stress:{current:0,max:7},armor:{current:0,max:3},hope:2,hope_max:6,gold:{handfuls:1,bags:0,chests:0}},experiences:[{name:'Archivist',modifier:2},{name:'Local Reporter',modifier:2}],domain_cards:[{name:'Jinx',domain:'Hex',active:true},{name:'Sympathetic Thread',domain:'Hex',active:true}],inventory:[{...inventoryExchangeCatalog('Longsword'),id:'sword',quantity:1,equipped:true},{...inventoryExchangeCatalog('Leather Armor'),id:'armor',quantity:1,equipped:true},{...inventoryExchangeCatalog('Minor Health Potion'),id:'potion',quantity:1}],evasion:10,proficiency:1,thresholds:{major:7,severe:14}});
for(const mode of ['stable'])test('NC7 registered party turn member-list reads '+mode,async t=>{
 const f=sdk(t),dir=mkdtempSync(join(tmpdir(),'nc6-restricted-party-')),rootDir=join(dir,'native'),leaseDir=join(dir,'leases'),role='10008',errors=[],packets=[];
 let app,repository,actor,logins=0;
 t.after(async()=>{await app?.close();rmSync(dir,{recursive:true,force:true});});
 const guild=await f.client.guilds.fetch({guild:G}),list=guild.members.list;
 guild.roles.fetch=async()=>new Map([[role,{}]]);
 guild.members.list=async(...args)=>{const rows=await list(...args);for(const member of rows.values()){member.guild=guild;if(member.id===A)member.roles.cache.set(role,{});}return rows;};
 guild.members.fetch=async({user})=>(await guild.members.list()).get(user);
 f.client.login=async()=>{logins++;};f.client.destroy=async()=>{};
 f.channel.messages={fetch:async({message})=>f.client.rest.get(Routes.channelMessage(C,message))};
 f.channel.send=async body=>f.client.rest.post(Routes.channelMessages(C),{body});
 const options={env:{...env,VK2_NATIVE_DIR:rootDir,VK2_GUILD_LEASE_DIR:leaseDir,VK2_ALLOWED_GUILD_ID:G,VK2_GM_ROLE_ID:role,VK2_RESUME:'0',VK2_INFERENCE:'1',VK2_MAX_TURNS:'10',VK2_DIRECTOR:'0',VK2_FEATURE_ROLLS:'0',DISCORD_TOKEN:'fixture-not-live'},rng:()=>assert.fail('ordinary party speech must not draw dice'),createClient:()=>f.client,createRoot:o=>{repository=o.characterRepository;return createNativeRoot(o);},createProvider:async()=>({async generate(p){packets.push(structuredClone(p.context));if(mode==='revoked-inference')f.client.emit('channelUpdate',f.channel,{...f.channel,name:'changed-route'});return {text:'Rain taps against the glass.',materialClaims:[]};}}),onError:(e,c)=>errors.push({message:e.message,stage:c?.stage})};
 app=await startNative(options);
 // Test-only reviewed source and provisioned scene; no external files, no remote import.
 const declaration={campaignId:G,ownerUserId:A,principal:A,sourceRef:'nc6-reviewed-sheet',sourceRevision:'1',sheet:sheet()};
 const {sheet:_,...base}=declaration;
 actor=repository.admitReviewedCharacter(declaration,{check(){},readReview:()=>({...base,sheetHash:hash(declaration.sheet)})}).actorId;
 const issue=async(name,event)=>{f.client.emit(name,event);await app.qualification.drain();await app.root.drain();};
 // Explicit fixture setup inside an observed allowed dispatch, not a new native handler.
 const setup=f.event({id:'20001',isButton:()=>false,isChatInputCommand:()=>true,commandName:'nc6-fixture-setup',options:{getSubcommand:()=> 'fixture',getSubcommandGroup:()=>null}});
 const seed=e=>{if(e!==setup)return;app.root.sceneStore.commitSnapshot({campaignId:G,principal:A,sourceRef:'nc6-fixture-setup',records:[
 {kind:'session',expectedRevision:null,data:{id:'sess',campaignId:G,status:'active'}},
 {kind:'scene',expectedRevision:null,data:{id:'s',campaignId:G,sessionId:'sess',status:'active',participants:[{userId:A,actorId:actor,presence:'present'}]}},
 {kind:'actor',expectedRevision:null,data:{id:actor,campaignId:G,sceneId:'s',kind:'pc',status:'active',ownerUserId:A,controllerUserId:A,controlRole:'owner'}},
 {kind:'channel',expectedRevision:null,data:{id:C,campaignId:G,sceneId:'s',kind:'party',permissionsVerified:true,recipientIds:[A,R],writerIds:[A,R]}}
 ]},{check(){app.qualification.checkDispatch(e);}});};
 f.client.on('interactionCreate',seed);await issue('interactionCreate',setup);f.client.off('interactionCreate',seed);
 assert.equal(app.root.sceneStore.activeSessions(G).length,1);assert.equal(app.qualification.status(),'active');
 const m=f.message({id:'20002',content:'Good evening.',webhookId:null,system:false});
 const {client,channel,...plain}=m;f.messages.set(m.id,plain);
 const ref='source:'+hash([G,m.id,actor]),row=()=>{const db=openTurnStore(join(rootDir,'turns.sqlite'));try{return db.inspectNative(G,ref);}finally{db.close();}};
 const writes=()=>f.raw.filter(r=>r.method!=='GET');
 await issue('messageCreate',{...m,id:'20003',channelId:OTHER});await issue('messageCreate',{...m,id:'20004',author:{id:R,bot:false}});assert.equal(packets.length,0);assert.equal(writes().length,0);
 if(mode==='background'){
  await assert.rejects(()=>app.root.turns.respond({guildId:G,channelId:C,sceneId:'s',messageId:m.id,userId:A,actorId:actor,mode:'party',ownerUserId:null,gmRoleId:role,participantIds:[A,R]}),/scope unavailable/);
  assert.equal(app.qualification.status(),'stopped');assert.equal(row(),null);assert.equal(packets.length,0);assert.equal(writes().length,0);return;
 }
 if(mode==='lost-send')f.mutate({fail:true});
 const readsBefore=f.reads(),rawBefore=f.raw.length;let guildFetches=0;const gf=f.client.guilds.fetch;f.client.guilds.fetch=async(...a)=>{guildFetches++;return gf(...a);};
 await issue('messageCreate',m);
 const turnMemberReads=f.reads()-readsBefore,turnMessageGets=f.raw.slice(rawBefore).filter(r=>r.method==='GET'&&r.path.includes('/messages/')).length;f.client.guilds.fetch=gf;
 const saved=row();
 console.log('NC7_TURN_MEMBER_READS',JSON.stringify({mode,turnMemberReads,turnMessageGets,guildFetches,status:saved?.status,guard:app.qualification.status(),calls:packets.length,writes:writes().length,errors}));
  assert.ok(saved);assert.equal(packets.length,1);
 assert.ok(turnMessageGets<=1,'one exact message readback per turn, was '+turnMessageGets);assert.ok(guildFetches<=5,'guild reads per turn, was '+guildFetches);
 assert.ok(turnMemberReads<=4,'one complete turn (intake, one provider call, publication) uses at most 4 member-list reads, was '+turnMemberReads);
 if(mode!=='revoked-inference'){assert.deepEqual(saved.data.draft.audience.recipients,[A,R]);assert.equal(saved.data.draft.delivery.channelId,C);assert.equal(saved.data.draft.delivery.mode,'party');}
 const testimonies=()=>app.root.knowledgeStore.candidateRefs(G,'s').map(id=>app.root.knowledgeStore.metadata(G,id)).filter(v=>v.origin?.kind==='native_gm_statement'&&v.origin.sourceRef===ref);
 const proof=()=>{const db=openTurnStore(join(rootDir,'turns.sqlite'));try{return readDeliveredNarrative(db,G,ref);}finally{db.close();}};
 if(mode==='stable'){
  const delivered=proof();assert.equal(delivered.text,'Rain taps against the glass.');assert.deepEqual(delivered.audience.recipients,[A,R]);assert.equal(delivered.delivery.channelId,C);
  const [memory]=testimonies();assert.equal(testimonies().length,1);assert.equal(memory.visibility,'recipients');assert.deepEqual(memory.recipientIds,[A,R]);assert.deepEqual(memory.knownBy,[]);assert.equal(app.root.publicationMemory.validate(memory),true);
 }else{assert.throws(proof,/Complete native delivered narrative required/);assert.deepEqual(testimonies(),[]);}
 if(mode==='stable'){
  assert.equal(saved.status,'published');assert.equal(app.qualification.status(),'active');assert.equal(writes().length,1);assert.equal(writes()[0].body.content,'Rain taps against the glass.');assert.deepEqual(saved.data.deliveredParts.map(v=>v.messageId),['30001']);
 }else if(mode==='lost-send'){
  assert.equal(saved.status,'publication_uncertain');assert.equal(app.qualification.status(),'stopped');assert.equal(writes().length,1);assert.equal(f.messages.has('30001'),true);
 }else{assert.equal(app.qualification.status(),'stopped');assert.equal(writes().length,0);assert.notEqual(saved.status,'published');}
 const priorMemory=testimonies();await issue('messageCreate',m);assert.deepEqual(row(),saved);assert.deepEqual(testimonies(),priorMemory);assert.equal(packets.length,1);assert.equal(writes().length,mode==='revoked-inference'?0:1);
 await app.close();app=null;
 await assert.rejects(()=>startNative({...options,createClient(){assert.fail('existing restricted runtime must refuse before client construction');}}),/fresh isolated native directory/);
 assert.equal(logins,1);
});
