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
import {createWorldIdentityScope} from '../../src/v2/world-identity-scope.js';
const campaign='10001',gm='10002',owner='10003',role='10004',channelId='10005';
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const packet=()=>({schema:'veilkeeper-native-starting-character-v1',character:{name:'Synthetic Archivist',class:'Witch',subclass:'Hedge',ancestry:'Human',community:'Loreborne',domains:['Sage','Hex'],traits:{Agility:0,Strength:-1,Finesse:0,Instinct:1,Presence:1,Knowledge:2},experiences:[{name:'Archivist',modifier:2},{name:'Local Reporter',modifier:2}],domain_cards:[{name:'Jinx',domain:'Hex'},{name:'Sympathetic Thread',domain:'Hex'}],inventory:[{name:'Longsword',quantity:1,equipped:true},{name:'Leather Armor',quantity:1,equipped:true},{name:'Minor Health Potion',quantity:1,equipped:false}]}});
function fixture(t){
 const base=mkdtempSync(join(tmpdir(),'nc5-fresh-runtime-')),directory=join(base,'native'),leaseDirectory=join(base,'leases');
 const env={VK2_NATIVE_DIR:directory,VK2_ALLOWED_GUILD_ID:campaign,VK2_GUILD_LEASE_DIR:leaseDirectory,VK2_GM_ROLE_ID:role,DISCORD_TOKEN:'fixture-not-live'};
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
 t.after(async()=>{await close();rmSync(base,{recursive:true,force:true});});
 async function issue(id,{commandName='vc-character',sub='import',values={}}={}){
  const client=app.client,e={id,client,guildId:campaign,channelId,user:{id:gm,bot:false},createdTimestamp:Date.now(),commandName,deferred:false,replied:false,ephemeral:false,isChatInputCommand:()=>true,options:{getSubcommand:()=>sub,getSubcommandGroup:()=>null,getString:n=>values[n]??null,getUser:()=>({id:owner,bot:false}),getAttachment:n=>n==='file'?{id:'10006',name:'character.json',size:raw.length,url:'https://cdn.discordapp.com/attachments/10005/10006/character.json'}:null},deferReply:async o=>{assert.equal(o.flags,MessageFlags.Ephemeral);e.ephemeral=true;e.deferred=true;},editReply:async o=>replies.push([id,o.content]),reply:async o=>replies.push([id,o.content])};
  client.emit('interactionCreate',e);await app.root.drain();
 }
 return {base,directory,leaseDirectory,env,options,start,close,issue,errors,replies,request:{directory,guildId:campaign,leaseDirectory,destination:join(base,'snapshot')},get repository(){return repository;},get app(){return app;},get calls(){return calls;},get downloads(){return downloads;},get logins(){return logins;},get clientCount(){return clientCount;},setRaw:p=>{raw=Buffer.from(JSON.stringify(p));}};
}
test('actual default native launcher creates all enabled stores without an external database, and resumes the exact campaign',async t=>{
 const f=fixture(t),app=await f.start();
 assert.equal(f.logins,1);assert.equal(f.calls,0);
 assert.ok(app.root.world&&app.root.director&&app.root.turns&&app.root.rolls&&app.root.privateHookStore);
 assert.equal(app.root.r3.actions.supports('feature.prepare'),true);
 assert.equal(f.repository.getCampaign(campaign).gm_role_id,role);
 assert.ok(existsSync(join(f.directory,'campaign.sqlite')));assert.equal(readdirSync(f.base).includes('legacy.sqlite'),false);
 assert.equal(f.repository.listCampaignPartyCharacters(campaign).length,0);
 assert.ok(f.repository.readWorldPressureTracks(campaign).length>0);
 const tracks=f.repository.readWorldPressureTracks(campaign);assert.ok(tracks.every(v=>v.initial===0&&v.sourceHash.length===64));
 const reservations=f.repository.readWorldIdentityReservations(campaign);assert.ok(reservations.some(v=>v.kind==='faction'));
 assert.ok(f.repository.hasProtectedWorldName(campaign,reservations.find(v=>v.kind==='faction').name));
 const history=createConditionSourceReader(f.repository,app.root.actionStore);
 const supplemental=history.inspectPcConditionWindow(campaign,'pc');assert.equal(supplemental.sourceKind,'current_native_only');assert.equal(supplemental.complete,true);assert.deepEqual(supplemental.refs,[]);assert.deepEqual(supplemental.conditions,[]);assert.match(supplemental.nativeWindowHash,/^[a-f0-9]{64}$/);
 assert.throws(()=>history.inspectNpcConditionWindow('99999','npc'),/scope/);
 assert.deepEqual(npcVulnerabilitySources('npc',app.root.actionStore.readNativeNpcConditionWindow(campaign,'npc'),history.inspectNpcConditionWindow(campaign,'npc')),[]);
 assert.throws(()=>createRuntimeSnapshot(f.request),/locked/);
 await assert.rejects(startNative({...f.options,env:{...f.env,VK2_NATIVE_DIR:join(f.base,'other')}}),/locked/);
 assert.equal(f.clientCount,1);const runId=app.runId;await f.close();
 const next=await f.start();assert.equal(next.runId,runId);assert.equal(f.calls,0);assert.equal(f.logins,2);assert.deepEqual(f.repository.readWorldPressureTracks(campaign),tracks);
});
test('registered native import, registration, bootstrap and GM-private hook survive same-version snapshot and cold restart',async t=>{
 const f=fixture(t),over={VK2_DIRECTOR:'0'};const app=await f.start(over);
 await f.issue('20001');const actor=f.repository.listCampaignPartyCharacters(campaign)[0];assert.ok(actor,f.errors.join('|'));assert.equal(actor.owner_user_id,owner);
 assert.equal(app.root.sceneStore.readers.readActor(campaign,actor.id),null);assert.equal(app.root.actionStore.readPcLife(campaign,actor.id),null);
 await f.issue('20002',{commandName:'vc-session',sub:'start',values:{title:'Native game',assembly:'auto'}});
 await f.issue('20003',{commandName:'vc-gm',sub:'register-character',values:{character:actor.id}});
 await f.issue('20004',{commandName:'vc-gm',sub:'bootstrap-preview',values:{character:actor.id}});
 const snapshot=f.replies.find(v=>v[0]==='20004')?.[1].match(/snapshotHash ([a-f0-9]{64})/)?.[1];assert.ok(snapshot,f.errors.join('|'));
 await f.issue('20005',{commandName:'vc-gm',sub:'bootstrap-review',values:{character:actor.id,snapshot}});
 const life=app.root.actionStore.readPcLife(campaign,actor.id),registered=app.root.sceneStore.readers.readActor(campaign,actor.id);
 assert.equal(life?.hope.hope,2,f.errors.join('|'));assert.equal(registered.ownerUserId,owner);
 f.setRaw({character_name:actor.name,hooks:[{key:'debt',premise:'GM-ONLY-NATIVE-START-CANARY'}]});
 await f.issue('20006',{sub:'import-gm-hooks',values:{character:actor.id}});
 const hooks=app.root.privateHookStore.listCharacterGmHooks(campaign,actor.id);assert.equal(hooks.length,1,f.errors.join('|'));
 const pending={id:'pending',campaignId:campaign,sceneId:registered.sceneId,actorId:actor.id,ownerUserId:owner,sourceRef:'saved-source',sourceRevision:'1',kind:'hope_cost'};
 app.root.actionStore.create(pending,{check(){}});const held=app.root.actionStore.read(campaign,pending.id),runId=app.runId;
 await f.close();
 const before=sha(join(f.directory,'campaign.sqlite')),archive=createRuntimeSnapshot(f.request),inspected=inspectRuntimeSnapshot(archive.directory,{expectedHash:archive.snapshotHash});
 assert.equal(inspected.files.find(v=>v.name==='campaign.sqlite').sha256,before);assert.equal(sha(join(f.directory,'campaign.sqlite')),before);
 assert.equal(inspected.files.some(v=>v.name.startsWith('legacy')),false);assert.equal(inspected.manifest.stores.length,13);
 const restored=restoreRuntimeSnapshot({snapshotDirectory:archive.directory,expectedHash:archive.snapshotHash,destination:join(f.base,'restored'),leaseDirectory:f.leaseDirectory});
 assert.equal(restored.runId,runId);assert.equal(restored.legacyDb,undefined);assert.equal(sha(join(restored.directory,'campaign.sqlite')),before);
 const env={...over,VK2_NATIVE_DIR:restored.directory};
 await assert.rejects(f.start(env),/VK2_RESTORED_SNAPSHOT_HASH/);assert.equal(f.logins,1);
 const resumed=await f.start({...env,VK2_RESTORED_SNAPSHOT_HASH:archive.snapshotHash});
 assert.equal(resumed.runId,runId);assert.deepEqual(f.repository.getCharacter(actor.id),actor);assert.deepEqual(resumed.root.actionStore.readPcLife(campaign,actor.id),life);assert.deepEqual(resumed.root.actionStore.read(campaign,pending.id),held);
 assert.deepEqual(resumed.root.privateHookStore.listCharacterGmHooks(campaign,actor.id),hooks);
 assert.equal(JSON.stringify(f.repository.listCharacters(campaign,owner)).includes('GM-ONLY-NATIVE-START-CANARY'),false);
 const n=f.downloads;await f.issue('20006',{sub:'import-gm-hooks',values:{character:actor.id}});assert.equal(f.downloads,n);
 await f.close();const original=await f.start(over);assert.equal(original.runId,runId);assert.deepEqual(f.repository.getCharacter(actor.id),actor);
 assert.equal(sha(join(f.directory,'campaign.sqlite')),before);
});
test('missing campaign, changed guild or saved GM role, foreign native schema and incomplete restoration hold before login',async t=>{
 const f=fixture(t);await assert.rejects(f.start({VK2_GM_ROLE_ID:''}),/Explicit native GM policy/);assert.equal(f.clientCount,0);assert.equal(existsSync(f.directory),false);
 await f.start();await f.close();
 await assert.rejects(f.start({VK2_GM_ROLE_ID:'10009'}),/Saved native campaign GM role/);
 await assert.rejects(f.start({VK2_ALLOWED_GUILD_ID:'10009'}),/guild or version mismatch/);
 assert.equal(f.clientCount,1);
 const file=join(f.directory,'campaign.sqlite'),held=join(f.base,'saved-campaign.sqlite');renameSync(file,held);
 await assert.rejects(f.start(),/store identity\/schema changed/);assert.equal(existsSync(file),false);
 renameSync(held,file);
 const db=new DatabaseSync(file);db.exec('CREATE TABLE unexpected(id TEXT)');db.close();
 await assert.rejects(f.start(),/store identity\/schema changed/);assert.equal(f.clientCount,1);
 const dest=join(f.base,'incomplete'),partial=prepareRuntimeDirectory({directory:dest,guildId:campaign,restoreSnapshotHash:'1'.repeat(64)});partial.close();
 await assert.rejects(f.start({VK2_NATIVE_DIR:dest,VK2_RESTORED_SNAPSHOT_HASH:'1'.repeat(64)}),/Incomplete offline restoration/);
 assert.equal(f.logins,1);
});
test('current-native snapshot denies incorrect hash, overwritten destinations and changed campaign bytes',async t=>{
 const f=fixture(t);await f.start();await f.close();const archive=createRuntimeSnapshot(f.request),destination=join(f.base,'restored');
 assert.throws(()=>restoreRuntimeSnapshot({snapshotDirectory:archive.directory,expectedHash:'0'.repeat(64),destination,leaseDirectory:f.leaseDirectory}),/sealed/);assert.equal(existsSync(destination),false);
 assert.throws(()=>createRuntimeSnapshot({...f.request,destination:join(f.directory,'nested')}),/separate/);
 assert.throws(()=>createRuntimeSnapshot(f.request),/empty/);
 writeFileSync(join(archive.directory,'campaign.sqlite'),'corrupt');
 assert.throws(()=>inspectRuntimeSnapshot(archive.directory,{expectedHash:archive.snapshotHash}),/hash mismatch/);
 assert.throws(()=>restoreRuntimeSnapshot({snapshotDirectory:archive.directory,expectedHash:archive.snapshotHash,destination,leaseDirectory:f.leaseDirectory}),/hash mismatch/);assert.equal(existsSync(destination),false);
});
test('final owner lookup and observed membership invalidation fail closed before native admission',async t=>{
 for(const mode of ['missing-final-owner','observed-owner-departure','observed-gm-update']){
  const f=fixture(t);await f.start({VK2_DIRECTOR:'0'});
  const client=f.app.client,guild=await client.guilds.fetch({guild:campaign,force:true}),fetch=guild.members.fetch;let ownerReads=0;
  guild.members.fetch=async args=>{
   const member=await fetch(args);
   if(args.user===owner&&++ownerReads===2){
    if(mode==='missing-final-owner')return null;
    if(mode==='observed-owner-departure')client.emit('guildMemberRemove',member);
    else {const g=await fetch({user:gm});client.emit('guildMemberUpdate',g,g);}
   }
   return member;
  };
  await f.issue('20010');
  assert.equal(ownerReads,2,mode);
  assert.equal(f.repository.listCampaignPartyCharacters(campaign).length,0,mode);
  assert.ok(f.errors.length||f.replies.length,mode);
  await f.close();
 }
});
