import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ChannelType,PermissionsBitField,PermissionFlagsBits as P,MessageFlags} from 'discord.js';
import {prepareStartingCharacter} from '../../src/v2/starting-character-preparation.js';
import {prepareNativeCharacterSheet,openNativeCampaignRepository} from '../../src/v2/native-campaign-repository.js';
import {createNativeRoot} from '../../src/v2/native-root.js';
import {buildNativeCommands} from '../../src/v2/command-definitions.js';
import {DatabaseSync} from 'node:sqlite';
const campaign='10001',gm='10002',owner='10003',role='10004',channelId='10005';
const packet=()=>({schema:'veilkeeper-native-starting-character-v1',character:{name:'Synthetic Archivist',class:'Witch',subclass:'Hedge',ancestry:'Human',community:'Loreborne',domains:['Sage','Hex'],traits:{Agility:0,Strength:-1,Finesse:0,Instinct:1,Presence:1,Knowledge:2},experiences:[{name:'Archivist',modifier:2},{name:'Local Reporter',modifier:2}],domain_cards:[{name:'Jinx',domain:'Hex'},{name:'Sympathetic Thread',domain:'Hex'}],inventory:[{name:'Longsword',quantity:1,equipped:true},{name:'Leather Armor',quantity:1,equipped:true},{name:'Minor Health Potion',quantity:1,equipped:false}]}});
test('fresh source preparation derives pools, printed equipment and explicit selections, without owner or control',()=>{
 const p=packet(),r=prepareStartingCharacter(p),d=r.sheet;
 assert.deepEqual(d.resources,{hp:{current:0,max:6},stress:{current:0,max:7},hope:2,hope_max:6,armor:{current:0,max:3},gold:{handfuls:1,bags:0,chests:0}});
 assert.equal(d.evasion,10);assert.deepEqual(d.thresholds,{major:7,severe:14});assert.equal(d.inventory[0].damage_die,10);assert.equal(d.inventory[0].damage_modifier,3);
 assert.equal(d.inventory.length,6);assert.ok(d.domain_cards.every(c=>c.active));assert.deepEqual(prepareStartingCharacter(p),r);
 assert.equal(r.startingSources.rules.length,7);assert.equal(r.startingSources.inventory.length,3);assert.ok(r.startingSources.rules.every(v=>/^[a-f0-9]{64}$/.test(v.sourceHash)));assert.equal(p.character.level,undefined);assert.equal(d.owner_user_id,undefined);
 for(const modify of [v=>v.character.resources={hope:6},v=>v.character.owner_user_id=owner,v=>v.character.gm_hooks=[{secret:'hidden'}],v=>v.character.inventory[0].damage_die=99,v=>v.character.domain_cards[0].active=false,v=>v.character.inventory[2].name='Major Health Potion',v=>v.character.inventory[0].name='Ritual Focus',v=>v.character.ancestry='Invented',v=>v.character.community='Invented']){
  const bad=packet();modify(bad);assert.throws(()=>prepareStartingCharacter(bad));
 }
 for(const modify of [v=>v.resources.hp.max=999,v=>v.resources.stress.max=999,v=>v.evasion=999,v=>v.inventory[2].features=['Quick'],v=>v.resources.gold.handfuls=2]){
  const bad=structuredClone(d);modify(bad);assert.throws(()=>prepareNativeCharacterSheet(bad));
 }
});
test('printed Prepared and heritage/foundation numeric grants change only exact starting terms',()=>{
 const p=packet();Object.assign(p.character,{class:'Wizard',subclass:'School of Knowledge',ancestry:'Constructed',community:'Networkborne',domains:['Codex','Hex']});
 p.character.domain_cards.push({name:'Salt Circle',domain:'Hex'});
 const d=prepareStartingCharacter(p).sheet;
 assert.equal(d.domain_cards.length,3);assert.equal(d.resources.hp.max,5);assert.equal(d.resources.stress.max,6);assert.equal(d.evasion,11);
 p.character.domain_cards.pop();assert.throws(()=>prepareStartingCharacter(p));
 p.character.subclass='School of War';assert.equal(prepareStartingCharacter(p).sheet.resources.hp.max,6);
 p.character.ancestry='Giant';assert.equal(prepareStartingCharacter(p).sheet.resources.hp.max,7);
 p.character.ancestry='Simiah';assert.equal(prepareStartingCharacter(p).sheet.evasion,12);
 p.character.ancestry='Clank';assert.throws(()=>prepareStartingCharacter(p));p.character.experiences[0].modifier=3;assert.equal(prepareStartingCharacter(p).sheet.experiences[0].modifier,3);
 p.character.ancestry='Earthkin';assert.throws(()=>prepareStartingCharacter(p),/threshold grant/);
});
function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'nc5-registered-import-')),path=join(directory,'campaign.sqlite');
 let repository=openNativeCampaignRepository(path,{campaignId:campaign}),root;
 repository.initializeCampaign({campaignId:campaign,gmRoleId:role,veilExposure:0},{check(){}});
 const client=new EventEmitter();client.user={id:'10099'};
 const guild={id:campaign},roles=new Map([[role,{}]]),gmMember={id:gm,guild,user:{id:gm,bot:false},roles:{cache:new Map([[role,{}]])},permissions:new PermissionsBitField([])},ownerMember={id:owner,guild,user:{id:owner,bot:false},roles:{cache:new Map()},permissions:new PermissionsBitField([])},members=new Map([[gm,gmMember],[owner,ownerMember]]);
 const channel={id:channelId,guildId:campaign,type:ChannelType.GuildText,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages])};
 guild.members={fetch:async({user})=>members.get(user)};guild.roles={fetch:async()=>roles};guild.channels={fetch:async()=>channel};client.guilds={fetch:async()=>guild};
 let responseHook=null,downloads=0,raw=Buffer.from(JSON.stringify(packet()));const errors=[],replies=[];
 const start=()=>{root=createNativeRoot({client,directory,characterRepository:repository,campaignRepository:repository,rng:()=>{throw Error('Unexpected dice');},provider:null,directorEnabled:false,publicationEnabled:false,privateImportsEnabled:true,nativeRulesStoreEnabled:true,nativeFeatureRollsEnabled:false,allowedGuildIds:new Set([campaign]),gmImportFetch:async(_url,options)=>{assert.equal(options.redirect,'error');downloads++;responseHook?.();return new Response(raw);},onError:e=>errors.push(e.message)});};
 start();
 t.after(()=>{root.close();repository.close();rmSync(directory,{recursive:true,force:true});});
 const issue=async(id,{user=gm,selected=owner,commandName='vc-character',sub='import',values={},badUrl=false,narrative=false,replyFail=false,group=null}={})=>{
  const e={id,client,guildId:campaign,channelId,user:{id:user,bot:false},createdTimestamp:Date.now(),commandName,deferred:false,replied:false,ephemeral:false,isChatInputCommand:()=>true,options:{getSubcommand:()=>sub,getSubcommandGroup:()=>group,getString:n=>values[n]??null,getUser:()=>selected?{id:selected,bot:false}:null,getAttachment:n=>n==='file'?{id:'10006',name:'character.json',size:raw.length,url:badUrl?'https://invalid.example/attachments/10005/10006/character.json':'https://cdn.discordapp.com/attachments/10005/10006/character.json'}:narrative?{id:'10007'}:null},deferReply:async o=>{assert.equal(o.flags,MessageFlags.Ephemeral);e.ephemeral=true;e.deferred=true;},editReply:async o=>{if(replyFail)throw Error('Lost private reply');replies.push([id,o.content]);},reply:async o=>{assert.equal(o.flags,MessageFlags.Ephemeral);replies.push([id,o.content]);}};
  client.emit('interactionCreate',e);await root.drain();return e;
 };
 return {issue,gmMember,ownerMember,members,errors,replies,setRaw:v=>{raw=Buffer.from(JSON.stringify(v));},setHook:v=>{responseHook=v;},get downloads(){return downloads;},get root(){return root;},get repository(){return repository;},readReceipt(id){const db=new DatabaseSync(join(directory,'interactions.sqlite'),{readOnly:true});try{const row=db.prepare('SELECT data FROM vk3_native_interactions WHERE id=?').get(id);return row?JSON.parse(row.data):null;}finally{db.close();}},restart(){root.close();repository.close();repository=openNativeCampaignRepository(path,{campaignId:campaign});start();}};
}
test('registered import creates permanent source only, then existing native setup registers and bootstraps it; cold replay stays inert',async t=>{
 const f=fixture(t),commands=buildNativeCommands();assert.ok(commands.some(c=>c.name==='vc-character'&&c.options.some(s=>s.name==='import')));
 await f.issue('20001');assert.equal(f.repository.listCampaignPartyCharacters(campaign).length,1,f.errors.join('|'));
 const actor=f.repository.listCampaignPartyCharacters(campaign)[0];assert.equal(actor.owner_user_id,owner);assert.equal(f.root.sceneStore.readers.readActor(campaign,actor.id),null);assert.equal(f.root.actionStore.readPcLife(campaign,actor.id),null);assert.equal(f.downloads,1);assert.equal(f.readReceipt('20001').processing,'committed');assert.equal(f.readReceipt('20001').reply,'delivered');assert.equal(f.readReceipt('20001').receipt.id,actor.id);
 await f.issue('20002',{commandName:'vc-session',sub:'start',values:{title:'Test',assembly:'auto'}});
 await f.issue('20003',{commandName:'vc-gm',sub:'register-character',values:{character:actor.id}});
 assert.equal(f.root.sceneStore.readers.readActor(campaign,actor.id)?.ownerUserId,owner,f.errors.join('|'));assert.equal(f.root.actionStore.readPcLife(campaign,actor.id),null);
 await f.issue('20004',{commandName:'vc-gm',sub:'bootstrap-preview',values:{character:actor.id}});
 const snap=f.replies.find(v=>v[0]==='20004')?.[1].match(/snapshotHash ([a-f0-9]{64})/)?.[1];assert.ok(snap,f.errors.join('|'));
 await f.issue('20005',{commandName:'vc-gm',sub:'bootstrap-review',values:{character:actor.id,snapshot:snap}});const life=f.root.actionStore.readPcLife(campaign,actor.id);assert.equal(life?.hope.hope,2,f.errors.join('|'));
 f.restart();await f.issue('20001');assert.equal(f.downloads,1);assert.deepEqual(f.repository.getCharacter(actor.id),actor);assert.deepEqual(f.root.actionStore.readPcLife(campaign,actor.id),life);
 await f.issue('20006');assert.equal(f.repository.listCampaignPartyCharacters(campaign).length,1);assert.equal(f.readReceipt('20006').processing,'held');
 const altered=packet();altered.character.experiences[0].name='Different Archivist';f.setRaw(altered);await f.issue('20007');assert.deepEqual(f.repository.getCharacter(actor.id),actor);assert.equal(f.repository.listCampaignPartyCharacters(campaign).length,1);assert.equal(f.readReceipt('20007').processing,'held');
});
test('registered native import rejects unauthorized, wrong/missing owner, source mutation, forged fields and optional narrative before admission',async t=>{
 const f=fixture(t);
 await f.issue('20101',{user:owner});assert.equal(f.downloads,0);
 await f.issue('20102',{selected:null});await f.issue('20103',{badUrl:true});await f.issue('20104',{narrative:true});assert.equal(f.downloads,0);
 await f.issue('20105',{selected:'99999'});assert.equal(f.repository.listCampaignPartyCharacters(campaign).length,0);
 const d=packet();d.character.gm_private='hidden';f.setRaw(d);await f.issue('20106');assert.equal(f.repository.listCampaignPartyCharacters(campaign).length,0);
 f.setRaw(packet());f.setHook(()=>f.gmMember.roles.cache.clear());await f.issue('20107');assert.equal(f.repository.listCampaignPartyCharacters(campaign).length,0);
 f.setHook(null);f.gmMember.roles.cache.set(role,{});await f.issue('20108',{replyFail:true});
 assert.equal(f.repository.listCampaignPartyCharacters(campaign).length,1,f.errors.join('|'));assert.equal(f.readReceipt('20108').processing,'committed');assert.equal(f.readReceipt('20108').reply,'uncertain');const n=f.downloads;
 f.restart();await f.issue('20108');assert.equal(f.downloads,n);assert.equal(f.repository.listCampaignPartyCharacters(campaign).length,1);
});


test('registered GM hook admission uses the newly imported native actor and never modifies or reveals the permanent player sheet',async t=>{
 const f=fixture(t);await f.issue('20201');const actor=f.repository.listCampaignPartyCharacters(campaign)[0];assert.ok(actor,f.errors.join('|'));
 await f.issue('20202',{commandName:'vc-session',sub:'start',values:{title:'Test',assembly:'auto'}});
 await f.issue('20203',{commandName:'vc-gm',sub:'register-character',values:{character:actor.id}});
 await f.issue('20204',{commandName:'vc-gm',sub:'bootstrap-preview',values:{character:actor.id}});
 const snap=f.replies.find(v=>v[0]==='20204')?.[1].match(/snapshotHash ([a-f0-9]{64})/)?.[1];assert.ok(snap,f.errors.join('|'));
 await f.issue('20205',{commandName:'vc-gm',sub:'bootstrap-review',values:{character:actor.id,snapshot:snap}});
 const life=f.root.actionStore.readPcLife(campaign,actor.id);assert.ok(life);
 const canary='Synthetic protected hook canary';
 f.setRaw({character_name:actor.name,hooks:[{key:'private-debt',premise:canary,targets:[{type:'npc',key:'unverified-npc'}]}],canon_suggestions:[{key:'private-origin',value:canary,visibility:'gm'}]});
 await f.issue('20206',{user:owner,sub:'import-gm-hooks',values:{character:actor.id}});
 assert.deepEqual(f.root.privateHookStore.listCharacterGmHooks(campaign,actor.id),[]);
 await f.issue('20207',{sub:'import-gm-hooks',values:{character:actor.id}});
 assert.equal(f.root.privateHookStore.listCharacterGmHooks(campaign,actor.id).length,1,f.errors.join('|'));
 assert.equal(f.root.privateHookStore.proposals(campaign,actor.id)[0].status,'pending');
 assert.equal(f.root.privateHookStore.currentCanon(campaign,'private-origin'),null);
 assert.equal(f.readReceipt('20207').processing,'committed');
 assert.deepEqual(f.repository.getCharacter(actor.id),actor);assert.deepEqual(f.root.actionStore.readPcLife(campaign,actor.id),life);
 assert.equal(JSON.stringify(f.replies).includes(canary),false);assert.equal(JSON.stringify(f.repository.listCharacters(campaign,owner)).includes(canary),false);
 const n=f.downloads;f.restart();await f.issue('20207',{sub:'import-gm-hooks',values:{character:actor.id}});assert.equal(f.downloads,n);assert.equal(f.root.privateHookStore.history(campaign,actor.id,'private-debt').length,1);assert.deepEqual(f.repository.getCharacter(actor.id),actor);
});
