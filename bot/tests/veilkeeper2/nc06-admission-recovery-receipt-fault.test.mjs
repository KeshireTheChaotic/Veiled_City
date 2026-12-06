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
 return {directory,issue,gmMember,ownerMember,members,errors,replies,setRaw:v=>{raw=Buffer.from(JSON.stringify(v));},setHook:v=>{responseHook=v;},get downloads(){return downloads;},get root(){return root;},get repository(){return repository;},readReceipt(id){const db=new DatabaseSync(join(directory,'interactions.sqlite'),{readOnly:true});try{const row=db.prepare('SELECT data FROM vk3_native_interactions WHERE id=?').get(id);return row?JSON.parse(row.data):null;}finally{db.close();}},restart(){root.close();repository.close();repository=openNativeCampaignRepository(path,{campaignId:campaign});start();}};
}


test('NC6 original admission repair survives interrupted recovery-command receipt',async t=>{
 const f=fixture(t),id='20501',recovery='20502';
 const trigger=(sql)=>{const db=new DatabaseSync(join(f.directory,'interactions.sqlite'));try{db.exec(sql);}finally{db.close();}};
 trigger("CREATE TRIGGER nc6_admission_fault BEFORE UPDATE ON vk3_native_interactions WHEN NEW.id IN ('20501','20502') AND json_extract(NEW.data,'$.processing')='committed' BEGIN SELECT RAISE(ABORT,'NC6 admission receipt fault'); END");
 await f.issue(id);
 const held=f.readReceipt(id),sheets=f.repository.listCampaignPartyCharacters(campaign),downloads=f.downloads;
 assert.equal(sheets.length,1);assert.equal(held.processing,'held');
 trigger("DROP TRIGGER nc6_admission_fault; CREATE TRIGGER nc6_recovery_fault BEFORE UPDATE ON vk3_native_interactions WHEN NEW.id='20502' AND json_extract(NEW.data,'$.processing')='committed' BEGIN SELECT RAISE(ABORT,'NC6 recovery receipt fault'); END");
 f.restart();await f.issue(recovery,{sub:'import-reconcile',values:{interaction:id}});
 const repaired=f.readReceipt(id),interrupted=f.readReceipt(recovery);
 assert.equal(repaired.processing,'committed',f.errors.join('|'));assert.equal(repaired.reconciliation.kind,'native_character_admission_interaction_receipt');assert.equal(repaired.reply,held.reply);assert.equal(interrupted.processing,'held');assert.equal(interrupted.receipt,null);assert.equal(interrupted.hold,'receipt');
 const verify=()=>{assert.deepEqual(f.repository.listCampaignPartyCharacters(campaign),sheets);assert.deepEqual(f.readReceipt(id),repaired);assert.deepEqual(f.readReceipt(recovery),interrupted);assert.equal(f.downloads,downloads);assert.equal(f.root.actionStore.readPcLife(campaign,sheets[0].id),null);assert.equal(f.root.sceneStore.readers.readActor(campaign,sheets[0].id),null);};
 verify();trigger('DROP TRIGGER nc6_recovery_fault');
 const replies=f.replies.length;f.restart();await f.issue(recovery,{sub:'import-reconcile',values:{interaction:id}});verify();assert.equal(f.replies.length,replies);
 await f.issue('20503',{sub:'import-reconcile',values:{interaction:id}});verify();assert.equal(f.readReceipt('20503').processing,'committed');assert.deepEqual(f.readReceipt('20503').receipt,repaired.receipt);
 console.log('NC6_ADMISSION_RECOVERY_RECEIPT_FAULT',JSON.stringify({original:repaired.processing,recovery:interrupted.processing,fresh:f.readReceipt('20503').processing,sheets:sheets.length,downloads}));
});
