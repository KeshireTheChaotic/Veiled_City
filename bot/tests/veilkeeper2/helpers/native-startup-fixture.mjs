// Starts the real native runtime with a synthetic Discord client: no network, no model calls.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {ChannelType,PermissionsBitField,PermissionFlagsBits as P,MessageFlags} from 'discord.js';
import {startNative} from '../../../src/v2/native-start.js';
import {createNativeRoot} from '../../../src/v2/native-root.js';
import {openSourceRegistry} from '../../../src/v2/source-registry.js';
import {createCanonicalActorReaders} from '../../../src/v2/canonical-actor-readers.js';
import {createSourceAuthority} from '../../../src/v2/source-authority.js';
import {createHopeConsentIngress} from '../../../src/v2/rules/hope-consent-ingress.js';
import {createNativeActionAuthority} from '../../../src/v2/native-action-authority.js';
export const campaign='10001',gm='10002',owner='10003',role='10004',channelId='10005';
export const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const packet=()=>({schema:'veilkeeper-native-starting-character-v1',character:{name:'Synthetic Archivist',class:'Witch',subclass:'Hedge',ancestry:'Human',community:'Loreborne',domains:['Sage','Hex'],traits:{Agility:0,Strength:-1,Finesse:0,Instinct:1,Presence:1,Knowledge:2},experiences:[{name:'Archivist',modifier:2},{name:'Local Reporter',modifier:2}],domain_cards:[{name:'Jinx',domain:'Hex'},{name:'Sympathetic Thread',domain:'Hex'}],inventory:[{name:'Longsword',quantity:1,equipped:true},{name:'Leather Armor',quantity:1,equipped:true},{name:'Minor Health Potion',quantity:1,equipped:false}]}});
export function fixture(t){
 const base=mkdtempSync(join(tmpdir(),'nc5-fresh-runtime-')),f=openFixture(base);
 t.after(async()=>{await f.close();rmSync(base,{recursive:true,force:true});});
 return f;
}
/** Also used directly by a child process that a test kills, on the same folder. */
export function openFixture(base,guildId=campaign){
 const directory=join(base,'native'),leaseDirectory=join(base,'leases');
 const env={VK2_NATIVE_DIR:directory,VK2_ALLOWED_GUILD_ID:guildId,VK2_GUILD_LEASE_DIR:leaseDirectory,VK2_GM_ROLE_ID:role,DISCORD_TOKEN:'fixture-not-live'};
 let app,repository,downloads=0,raw=Buffer.from(JSON.stringify(packet())),calls=0,logins=0,clientCount=0;
 const errors=[],replies=[],clients=[];
 const createClient=()=>{
  clientCount++;
  const client=new EventEmitter();client.user={id:'10099'};client.login=async token=>{assert.equal(token,env.DISCORD_TOKEN);logins++;};client.destroy=async()=>{};
  const guild={id:campaign},roles=new Map([[role,{}]]),gmMember={id:gm,guild,user:{id:gm,bot:false},roles:{cache:new Map([[role,{}]])},permissions:new PermissionsBitField([])},ownerMember={id:owner,guild,user:{id:owner,bot:false},roles:{cache:new Map()},permissions:new PermissionsBitField([])},members=new Map([[gm,gmMember],[owner,ownerMember]]);
  const channel={id:channelId,guildId:campaign,type:ChannelType.GuildText,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages])};
  guild.members={fetch:async({user})=>members.get(user)};guild.roles={fetch:async()=>roles};guild.channels={fetch:async()=>channel};client.guilds={fetch:async()=>guild};clients.push(client);return client;
 };
 const options={env,createClient,createProvider:async()=>({generate:async()=>{calls++;throw Error('Unexpected inference in startup/persistence qualification');}}),createRoot:opts=>{repository=opts.characterRepository;return createNativeRoot({...opts,gmImportFetch:async(_url,o)=>{assert.equal(o.redirect,'error');downloads++;return new Response(raw);}});},onError:e=>errors.push(e.message)};
 const start=async(over={})=>{app=await startNative({...options,env:{...env,...over}});return app;};
 const close=async()=>{await app?.close();app=null;};
 async function issue(id,{commandName='vc-character',sub='import',values={}}={}){
  const client=app.client,e={id,client,guildId:campaign,channelId,user:{id:gm,bot:false},createdTimestamp:Date.now(),commandName,deferred:false,replied:false,ephemeral:false,isChatInputCommand:()=>true,options:{getSubcommand:()=>sub,getSubcommandGroup:()=>null,getString:n=>values[n]??null,getUser:()=>({id:owner,bot:false}),getAttachment:n=>n==='file'?{id:'10006',name:'character.json',size:raw.length,url:'https://cdn.discordapp.com/attachments/10005/10006/character.json'}:null},deferReply:async o=>{assert.equal(o.flags,MessageFlags.Ephemeral);e.ephemeral=true;e.deferred=true;},editReply:async o=>replies.push([id,o.content]),reply:async o=>replies.push([id,o.content])};
  client.emit('interactionCreate',e);await app.root.drain();
 }
 return {base,directory,leaseDirectory,env,options,start,close,issue,errors,replies,request:{directory,guildId:campaign,leaseDirectory,destination:join(base,'snapshot')},get repository(){return repository;},get app(){return app;},get calls(){return calls;},get downloads(){return downloads;},get logins(){return logins;},get clientCount(){return clientCount;},setRaw:p=>{raw=Buffer.from(JSON.stringify(p));}};
}
/** Import, register and bootstrap one level 1 character through the real commands. */
export async function joinGame(f){
 await f.issue('20001');const actor=f.repository.listCampaignPartyCharacters(campaign)[0];assert.ok(actor,f.errors.join('|'));
 await f.issue('20002',{commandName:'vc-session',sub:'start',values:{title:'Native game',assembly:'auto'}});
 await f.issue('20003',{commandName:'vc-gm',sub:'register-character',values:{character:actor.id}});
 await f.issue('20004',{commandName:'vc-gm',sub:'bootstrap-preview',values:{character:actor.id}});
 const snapshot=f.replies.find(v=>v[0]==='20004')?.[1].match(/snapshotHash ([a-f0-9]{64})/)?.[1];assert.ok(snapshot,f.errors.join('|'));
 await f.issue('20005',{commandName:'vc-gm',sub:'bootstrap-review',values:{character:actor.id,snapshot}});
 return f.app.root.sceneStore.readers.readActor(campaign,actor.id);
}
/** The owner agrees to spend 1 Hope. commit() applies it; calling it again must return the first receipt. */
export function openHopeExpense(f,actor){
 const {sceneStore,actionStore}=f.app.root,check=()=>{},scene=sceneStore.readers.readScene(campaign,actor.sceneId),scope={campaignId:campaign,sceneId:actor.sceneId};
 const registry=openSourceRegistry(join(f.directory,'sources.sqlite'));
 const canonical=createCanonicalActorReaders({sceneStore,actionStore,characterRepository:f.repository});
 const sourceAuthority=createSourceAuthority({...canonical.readers,sourceRegistry:registry}),ports={sourceAuthority,readActor:canonical.readActor,actionStore};
 if(!sceneStore.readers.readChannel(campaign,'private'))sceneStore.commitSnapshot({campaignId:campaign,principal:gm,sourceRef:'private-table',records:[
  {kind:'scene',expectedRevision:Number(scene.revision),data:{id:scene.id,campaignId:campaign,sessionId:scene.sessionId,status:'active',participants:[{userId:owner,actorId:actor.id,presence:'present'}]}},
  {kind:'channel',data:{id:'private',...scope,kind:'private',permissionsVerified:true,ownerUserId:owner,recipientIds:[owner],writerIds:[owner]}},
  ...['attempt','choice'].map(id=>({kind:'message',data:{id,campaignId:campaign,channelId:'private',userId:owner,deleted:false,text:'Hope expense '+id}}))
 ].map(r=>({expectedRevision:null,...r}))},{check});
 const [source,choice]=['attempt','choice'].map(messageId=>sourceAuthority.authenticate({campaignId:campaign,messageId,userId:owner,actorId:actor.id}));
 if(!actionStore.read(campaign,'expense')){
  const id={id:'expense',...scope,actorId:actor.id,ownerUserId:owner,sourceRef:source.id,sourceRevision:source.revision,kind:'hope_cost'};
  actionStore.create(id,{check});actionStore.registerHopeTerms({...id,revision:'1',controlRevision:actor.controlRevision,cost:{resource:'hope',slot:'base',amount:1}},{check});
  actionStore.transition({campaignId:campaign,actionId:'expense',expectedRevision:1,sourceRef:'notice',to:'awaiting_consent'},{check});
 }
 const consent=createHopeConsentIngress({...ports,readDecision:()=>({sourceRef:choice.id,sourceRevision:choice.revision,principal:owner,...scope,actionRef:'expense',termsRevision:'1',actorId:actor.id,amount:1,costSlot:'base',decision:'accept'})}).record(choice,'expense');
 return {
  commit:()=>createNativeActionAuthority(ports).propose(choice,{source_ref:choice.id,actor_ref:actor.id,action:{kind:'hope_cost.commit',parameters:{action_ref:'expense',consent_ref:consent.id}}}),
  close:()=>registry.close()
 };
}
