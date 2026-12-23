import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openNativeCampaignRepository,prepareNativeCharacterSheet} from '../../src/v2/native-campaign-repository.js';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {createPcBootstrapSource} from '../../src/v2/pc-bootstrap-source.js';
import {createHash} from 'node:crypto';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {EventEmitter} from 'node:events';
import {ChannelType,PermissionsBitField,PermissionFlagsBits as P} from 'discord.js';
import {createDiscordGmAuthority} from '../../src/v2/discord-gm-authority.js';
import {createDiscordGmSession} from '../../src/v2/discord-gm-session.js';
import {createNativeSessionSetup} from '../../src/v2/native-session-setup.js';
import {createCampaignGmPolicyReader} from '../../src/v2/native-campaign-adapters.js';
import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const config={campaignId:'c',gmRoleId:'gm-role',veilExposure:0};
const sheet=()=>({name:'Mira',level:1,class:'Witch',subclass:'Hedge',ancestry:'Human',community:'Loreborne',domains:['Sage','Hex'],traits:{Agility:0,Strength:-1,Finesse:0,Instinct:1,Presence:1,Knowledge:2},resources:{hp:{current:0,max:6},stress:{current:0,max:7},armor:{current:0,max:3},hope:2,hope_max:6,gold:{handfuls:1,bags:0,chests:0}},experiences:[{name:'Archivist',modifier:2},{name:'Local Reporter',modifier:2}],domain_cards:[{name:'Jinx',domain:'Hex',active:true},{name:'Sympathetic Thread',domain:'Hex',active:true}],inventory:[{...inventoryExchangeCatalog('Longsword'),id:'sword',quantity:1,equipped:true},{...inventoryExchangeCatalog('Leather Armor'),id:'armor',quantity:1,equipped:true},{...inventoryExchangeCatalog('Minor Health Potion'),id:'potion',quantity:1}],evasion:10,proficiency:1,thresholds:{major:7,severe:14}});
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'nc5-native-campaign-')),path=join(dir,'campaign.sqlite');let repo=openNativeCampaignRepository(path,{campaignId:'c'});
 t.after(()=>{repo.close();rmSync(dir,{recursive:true,force:true});});
 const input={campaignId:'c',ownerUserId:'u',principal:'gm',sourceRef:'setup-one',sourceRevision:'1',sheet:sheet()};
 const review=()=>({campaignId:input.campaignId,ownerUserId:input.ownerUserId,principal:input.principal,sourceRef:input.sourceRef,sourceRevision:input.sourceRevision,sheetHash:hash(input.sheet)});
 return {dir,path,input,review,options:{check(){},readReview:review},get repo(){return repo;},reopen(){repo.close();repo=openNativeCampaignRepository(path,{campaignId:'c'});}};
}
test('fresh native campaign and permanent sheet survive restart, immutable source replay and exact owner lookup',t=>{
 const f=fixture(t);assert.equal(f.repo.getCampaign('c'),null);
 assert.throws(()=>f.repo.admitReviewedCharacter(f.input,f.options),/configuration required/);
 const c=f.repo.initializeCampaign(config,{check(){}}),r=f.repo.admitReviewedCharacter(f.input,f.options);
 assert.equal(r.startingSources.rules.length,7);assert.equal(r.startingSources.inventory.length,3);assert.equal(f.repo.getCharacter(r.actorId).owner_user_id,'u');assert.deepEqual(f.repo.getCharacter(r.actorId).data,f.input.sheet);
 assert.deepEqual(f.repo.listCharacters('c','other'),[]);assert.throws(()=>f.repo.listCharacters('other','u'),/scope/);
 assert.equal(f.repo.findExportCharacter('c','Mira').id,r.actorId);assert.equal(f.repo.listCampaignPartyCharacters('c').length,1);
 f.reopen();assert.deepEqual(f.repo.initializeCampaign(config,{check(){}}),c);assert.deepEqual(f.repo.admitReviewedCharacter(f.input,f.options),r);assert.equal(f.repo.listCampaignPartyCharacters('c').length,1);
 assert.throws(()=>f.repo.initializeCampaign({...config,veilExposure:1},{check(){}}),/conflict/);
 f.input.sheet.name='Changed';assert.throws(()=>f.repo.admitReviewedCharacter(f.input,f.options),/replay conflict/);
 assert.equal(f.repo.getCharacter(r.actorId).name,'Mira');
});
test('native reviewed sheet refuses missing/corrupt pools, duplicate domains/cards, forged private/effect fields and out-of-level cards',()=>{
 for(const modify of [d=>delete d.resources.hope_max,d=>d.resources.hp.current=6,d=>d.domains=['Hex','Hex'],d=>d.domain_cards[1]=d.domain_cards[0],d=>d.domain_cards[1].name='Doom Mark',d=>d.gm_private='secret',d=>d.inventory=[{id:'a',name:'Rope',category:'mundane',quantity:1,nativeEffect:99}],d=>d.traits.Agility='0',d=>d.level=2,d=>d.experiences[0].modifier=9,d=>d.resources.gold.handfuls=10,d=>d.subclass='Invented',d=>d.inventory[0].damage_die=99,d=>d.resources.armor.max=12,d=>d.thresholds.major=1]){
  const d=sheet();modify(d);assert.throws(()=>prepareNativeCharacterSheet(d));
 }
});
test('source review mismatch and final revocation roll back sheet admission; snapshot cannot mutate',t=>{
 const f=fixture(t);f.repo.initializeCampaign(config,{check(){}});
 assert.throws(()=>f.repo.admitReviewedCharacter(f.input,{check(){},readReview:()=>({...f.review(),ownerUserId:'other'})}),/review/);
 let n=0;assert.throws(()=>f.repo.admitReviewedCharacter(f.input,{...f.options,check(){if(++n===2)throw Error('revoked');}}),/revoked/);
 f.reopen();assert.deepEqual(f.repo.listCampaignPartyCharacters('c'),[]);
 assert.throws(()=>f.repo.withValidationSnapshot(()=>f.repo.admitReviewedCharacter(f.input,f.options)),/transaction/);
 assert.throws(()=>f.repo.withValidationSnapshot(async()=>true),/Synchronous/);
 const r=f.repo.admitReviewedCharacter(f.input,f.options);assert.equal(f.repo.withValidationSnapshot(()=>f.repo.getCharacter(r.actorId)).id,r.actorId);
});
test('current sheet is usable by existing separate native owner registration and resource bootstrap, not automatic gameplay',t=>{
 const f=fixture(t);f.repo.initializeCampaign(config,{check(){}});const r=f.repo.admitReviewedCharacter(f.input,f.options),a=r.actorId;
 const scenes=openSceneStore(join(f.dir,'scenes.sqlite')),actions=openActionStore(join(f.dir,'actions.sqlite'),{rulesEnabled:true});try{
  const readSource=createPcBootstrapSource({sceneStore:scenes,characterRepository:f.repo,actionStore:actions});
  assert.throws(()=>readSource('c',a),/Registered owner/);assert.equal(actions.readPcLife('c',a),null);
  scenes.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'registration',records:[{kind:'actor',expectedRevision:null,data:{id:a,campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:'u',controllerUserId:'u',controlRole:'owner'}}]},{check(){}});
  const source=readSource('c',a),review={id:'review',kind:'human_gm_pc_bootstrap_review',status:'approved',role:'human_gm',principal:'gm',campaignId:'c',actorId:a,ownerUserId:'u',controlRevision:source.controlRevision,snapshotHash:hash(source),sourceRef:'review-source',sourceRevision:'1'};
  const receipt=actions.initializePcFromReviewedSource('c',a,{check(){},readSource,inspectReview:()=>review});assert.equal(receipt.status,'initialized');
  assert.deepEqual(actions.readPcLife('c',a).defenses.hp,f.input.sheet.resources.hp);assert.equal(actions.readPcLife('c',a).hope.hope,2);
  f.reopen();const freshSource=createPcBootstrapSource({sceneStore:scenes,characterRepository:f.repo,actionStore:actions});assert.deepEqual(actions.initializePcFromReviewedSource('c',a,{check(){},readSource:freshSource,inspectReview:()=>review}),receipt);
 }finally{actions.close();scenes.close();}
});
test('foreign database and forged persisted sheet content are refused',t=>{
 const f=fixture(t);f.repo.initializeCampaign(config,{check(){}});const r=f.repo.admitReviewedCharacter(f.input,f.options);
 assert.throws(()=>openNativeCampaignRepository(f.path,{campaignId:'other'}),/Foreign/);
 const external=new DatabaseSync(f.path);try{const v=JSON.parse(external.prepare('SELECT data FROM vk2_character_source WHERE id=?').get(r.actorId).data);v.sheet.resources.hope=6;external.prepare('UPDATE vk2_character_source SET data=? WHERE id=?').run(JSON.stringify(v),r.actorId);}finally{external.close();}
 assert.throws(()=>f.repo.getCharacter(r.actorId),/receipt/);
 const alien=join(f.dir,'foreign.sqlite'),db=new DatabaseSync(alien);db.exec('CREATE TABLE alien(id TEXT)');db.close();assert.throws(()=>openNativeCampaignRepository(alien,{campaignId:'c'}),/schema/);
});

test('actual observed native setup commands use the new repository and preserve owner/attendance/resource boundaries',async t=>{
 const f=fixture(t);f.repo.initializeCampaign(config,{check(){}});const r=f.repo.admitReviewedCharacter(f.input,f.options),actor=r.actorId;
 const sceneStore=openSceneStore(join(f.dir,'scenes.sqlite')),actions=openActionStore(join(f.dir,'actions.sqlite'),{rulesEnabled:true}),interactionReceipts=openInteractionReceipts(join(f.dir,'interactions.sqlite'));
 const client=new EventEmitter(),guild={id:'c'},roles=new Map([['gm-role',{}]]),member={id:'gm',guild,user:{id:'gm',bot:false},roles:{cache:new Map([['gm-role',{}]])},permissions:new PermissionsBitField([])},channel={id:'admin',guildId:'c',type:ChannelType.GuildText,permissionsFor:()=>new PermissionsBitField([P.ViewChannel,P.SendMessages])};
 guild.members={fetch:async()=>member};guild.roles={fetch:async()=>roles};guild.channels={fetch:async()=>channel};client.guilds={fetch:async()=>guild};
 const gmAuthority=createDiscordGmAuthority({client,readPolicy:createCampaignGmPolicyReader({repository:f.repo}),clock:()=>1000000}),readSource=createPcBootstrapSource({sceneStore,characterRepository:f.repo,actionStore:actions}),errors=[],replies=[];
 const service=createDiscordGmSession({client,sceneStore,gmAuthority,interactionReceipts,characters:f.repo,bootstrap:{readSource,actionStore:actions},onError:e=>errors.push(e.message)});
 const issue=async(id,commandName,sub,values={})=>{
  const e={id,client,guildId:'c',channelId:'admin',user:{id:'gm',bot:false},createdTimestamp:1000000,commandName,deferred:false,replied:false,isChatInputCommand:()=>true,options:{getSubcommand:()=>sub,getSubcommandGroup:()=>null,getString:n=>values[n]??null},deferReply:async()=>{e.deferred=true;},editReply:async x=>replies.push([id,x.content])};
  client.emit('interactionCreate',e);return service.handle(e);
 };
 try{
  assert.throws(()=>actions.fear.readPool('c'),/initialized/);
  assert.equal((await issue('s','vc-session','start',{title:'Fresh game',assembly:'auto','campaign-roster':actor})).status,'committed',errors.join('|'));
  assert.equal(actions.fear.readPool('c').amount,1);assert.equal(sceneStore.readCampaignRoster('c').record.members[0].actorId,actor);
  assert.equal((await issue('s','vc-session','start',{title:'Fresh game',assembly:'auto','campaign-roster':actor})).status,'already_claimed');assert.equal(actions.fear.readPool('c').amount,1);
  member.roles.cache.clear();
  assert.equal((await issue('deny','vc-gm','register-character',{character:actor})).status,'native_review_required');
  assert.equal(sceneStore.readers.readActor('c',actor),null);
  member.roles.cache.set('gm-role',{});
  assert.equal((await issue('reg','vc-gm','register-character',{character:actor})).status,'committed',errors.join('|'));
  const owner=sceneStore.readers.readActor('c',actor);
  assert.equal(owner.ownerUserId,'u');assert.equal(owner.controllerUserId,'u');assert.deepEqual(sceneStore.readers.readScene('c',owner.sceneId).participants,[]);
  assert.equal(actions.readPcLife('c',actor),null);
  assert.equal((await issue('preview','vc-gm','bootstrap-preview',{character:actor})).status,'committed',errors.join('|'));
  const snapshot=replies.find(v=>v[0]==='preview')[1].match(/snapshotHash ([a-f0-9]{64})/)[1];
  assert.equal(snapshot,hash(readSource('c',actor)));
  assert.equal((await issue('bad','vc-gm','bootstrap-review',{character:actor,snapshot:'0'.repeat(64)})).status,'native_review_required');
  assert.equal(actions.readPcLife('c',actor),null);
  assert.equal((await issue('approved','vc-gm','bootstrap-review',{character:actor,snapshot})).status,'committed',errors.join('|'));
  assert.equal(actions.readPcLife('c',actor).hope.hope,2);assert.equal(actions.readPcLife('c',actor).life.stress.max,7);
  assert.equal((await issue('approved','vc-gm','bootstrap-review',{character:actor,snapshot})).status,'already_claimed');
  assert.equal(interactionReceipts.read('approved').processing,'committed');
 }finally{service.close();gmAuthority.close();interactionReceipts.close();actions.close();sceneStore.close();}
});

test('explicit reviewed campaign roster remains immutable across absent PCs, later admissions, restart and missing pool',t=>{
 const f=fixture(t);f.repo.initializeCampaign(config,{check(){}});
 const file=join(f.dir,'actions.sqlite'),sceneFile=join(f.dir,'scenes.sqlite');let actions=openActionStore(file,{rulesEnabled:true}),scenes=openSceneStore(sceneFile);
 const admit=i=>{const input={...f.input,ownerUserId:'owner-'+i,sourceRef:'source-'+i,sheet:{...sheet(),name:'PC '+i}};return f.repo.admitReviewedCharacter(input,{check(){},readReview:()=>({campaignId:input.campaignId,ownerUserId:input.ownerUserId,principal:input.principal,sourceRef:input.sourceRef,sourceRevision:input.sourceRevision,sheetHash:hash(input.sheet)})});};
 try{
  const a=admit(1),b=admit(2),other=admit(3),opts=()=>({campaignRepository:f.repo,campaignRosterStore:scenes,check(){}});
  assert.throws(()=>actions.ensureCampaignFear('c',opts()),/GM-reviewed native campaign roster/);
  assert.throws(()=>actions.ensureCampaignFear('c',{...opts(),campaignRosterStore:{...scenes}}),/source required/);
  const setup=recordCampaignRoster(scenes,f.repo,[a.actorId,b.actorId]);
  assert.equal(scenes.readCampaignRoster('c').record.members.length,2);assert.equal(scenes.readers.readScene('c',setup.session.id+':opening').participants.length,0);
  let checks=0;assert.throws(()=>actions.ensureCampaignFear('c',{...opts(),check(){if(++checks===4)throw Error('revoked');}}),/revoked/);
  assert.throws(()=>actions.fear.readPool('c'),/initialized/);
  assert.deepEqual(actions.ensureCampaignFear('c',opts()),{amount:2,reserved:0,available:2});
  assert.equal(scenes.readCampaignRoster('c').record.members.some(p=>p.actorId===other.actorId),false);
  const db=new DatabaseSync(file);try{const r=JSON.parse(db.prepare("SELECT data FROM vk3_action_events WHERE campaign='c' AND source='campaign-fear-bootstrap'").get().data);assert.equal(r.source.amount,2);assert.equal(r.source.campaignRosterReceiptHash,scenes.readCampaignRoster('c').receiptHash);assert.equal(r.sourceHash,hash(r.source));}finally{db.close();}
  admit(4);actions.close();scenes.close();f.reopen();actions=openActionStore(file,{rulesEnabled:true});scenes=openSceneStore(sceneFile);assert.equal(actions.ensureCampaignFear('c',opts()).amount,2);
  const external=new DatabaseSync(file);try{external.exec("DELETE FROM vk3_fear_pool WHERE campaign='c'");}finally{external.close();}
  assert.throws(()=>actions.ensureCampaignFear('c',opts()),/reconciliation/);
 }finally{actions.close();scenes.close();}
});

test('explicit roster cap, immutable setup ancestry and unreceipted pool fail closed',t=>{
 const f=fixture(t);f.repo.initializeCampaign(config,{check(){}});const file=join(f.dir,'actions.sqlite'),actions=openActionStore(file,{rulesEnabled:true}),sceneFile=join(f.dir,'scenes.sqlite'),scenes=openSceneStore(sceneFile);
 try{
  const rows=[];for(let i=0;i<13;i++){const input={...f.input,ownerUserId:'owner-'+i,sourceRef:'source-'+i,sheet:{...sheet(),name:'PC '+i}};rows.push(f.repo.admitReviewedCharacter(input,{check(){},readReview:()=>({campaignId:input.campaignId,ownerUserId:input.ownerUserId,principal:input.principal,sourceRef:input.sourceRef,sourceRevision:input.sourceRevision,sheetHash:hash(input.sheet)})}));}
  assert.throws(()=>recordCampaignRoster(scenes,f.repo,['pc:'+'0'.repeat(64)]),/reviewed native campaign roster/);
  assert.throws(()=>recordCampaignRoster(scenes,f.repo,[rows[0].actorId,rows[0].actorId]),/complete explicit campaign roster/i);
  recordCampaignRoster(scenes,f.repo,rows.map(r=>r.actorId));
  const opts={campaignRepository:f.repo,campaignRosterStore:scenes,check(){}};
  assert.equal(actions.ensureCampaignFear('c',opts).amount,12);
  const external=new DatabaseSync(file);try{external.exec("DELETE FROM vk3_action_events WHERE campaign='c' AND source='campaign-fear-bootstrap'");}finally{external.close();}
  assert.throws(()=>actions.ensureCampaignFear('c',opts),/initialization receipt/);
  const externalScene=new DatabaseSync(sceneFile);try{externalScene.exec("DELETE FROM vk2_scene_receipts WHERE campaign='c'");}finally{externalScene.close();}
  assert.throws(()=>scenes.readCampaignRoster('c'),/setup receipt/);
 }finally{actions.close();scenes.close();}
});

// Controlled synchronous GM authority fixture, exercising real session snapshot
// commit/readback and native source validation; registered command covered above.
function recordCampaignRoster(scenes,characters,ids){
 const payload={title:'Campaign roster review',assembly:'auto',campaignRoster:[...ids].sort()},proof={kind:'native_human_gm_authority',role:'human_gm',operation:'session_start',campaignId:'c',targetRef:'session:review',interactionId:'review',principal:'gm',sourceRef:'review-source',sourceRevision:'1',snapshotHash:hash(payload)};
 const gmAuthority={check(p){assert.deepEqual(p,proof);},readDeclaration(p){this.check(p);return {operation:proof.operation,targetRef:proof.targetRef,payload,snapshotHash:proof.snapshotHash};}};
 return createNativeSessionSetup({sceneStore:scenes,gmAuthority,characters}).start(proof);
}

// NC6 checkpoint111 independent red, adapted only to the current explicit setup source API.
test('NC6 admitted sheet without reviewed campaign-roster membership cannot initialize Fear',t=>{
 const f=fixture(t);f.repo.initializeCampaign(config,{check(){}});
 const a=f.repo.admitReviewedCharacter(f.input,f.options);
 const other={...f.input,ownerUserId:'other',sourceRef:'setup-two',sheet:{...sheet(),name:'Other PC'}};
 f.repo.admitReviewedCharacter(other,{check(){},readReview:()=>({campaignId:other.campaignId,ownerUserId:other.ownerUserId,principal:other.principal,sourceRef:other.sourceRef,sourceRevision:other.sourceRevision,sheetHash:hash(other.sheet)})});
 const file=join(f.dir,'actions.sqlite'),actions=openActionStore(file,{rulesEnabled:true}),scenes=openSceneStore(join(f.dir,'scenes.sqlite'));
 try{
  // No scene, session, registration, attendance, or explicit reviewed party commitment.
  assert.equal(f.repo.listCampaignPartyCharacters('c').length,2);
  assert.throws(()=>actions.fear.readPool('c'),/initialized/);
  let failure=null,actual=null;
  try{actual=actions.ensureCampaignFear('c',{campaignRepository:f.repo,campaignRosterStore:scenes,check(){}});}catch(e){failure=e;}
  const db=new DatabaseSync(file);
  try{
   const row=db.prepare("SELECT data FROM vk3_action_events WHERE campaign='c' AND source='campaign-fear-bootstrap'").get();
   console.log('NC6_UNREVIEWED_PARTY',JSON.stringify({actual,bootstrap:!!row,refusal:failure?.message??null}));
   assert.ok(failure,'Admission alone cannot establish reviewed campaign-roster membership');assert.match(failure.message,/GM-reviewed native campaign roster/);
   assert.equal(row,undefined);assert.throws(()=>actions.fear.readPool('c'),/initialized/);
  }finally{db.close();}
 }finally{actions.close();scenes.close();}
});
for(const mode of ['success','absent-view','no-explicit','unreviewed','incomplete','drift','non-gm','private-conflict','foreign-channel','changed-declaration'])test('ordinary GM party registration '+mode,async t=>{
 const f=fixture(t);f.repo.initializeCampaign(config,{check(){}});
 const a=f.repo.admitReviewedCharacter(f.input,f.options);
 const input={...f.input,ownerUserId:'v',sourceRef:'party-second',sheet:{...sheet(),name:'Second PC'}};
 const b=f.repo.admitReviewedCharacter(input,{check(){},readReview:()=>({campaignId:input.campaignId,ownerUserId:input.ownerUserId,principal:input.principal,sourceRef:input.sourceRef,sourceRevision:input.sourceRevision,sheetHash:hash(input.sheet)})});
 const sceneStore=openSceneStore(join(f.dir,'party-scenes.sqlite')),actions=openActionStore(join(f.dir,'party-actions.sqlite'),{rulesEnabled:true}),interactionReceipts=openInteractionReceipts(join(f.dir,'party-receipts.sqlite'));
 const client=new EventEmitter(),guild={id:'c'},roles=new Map([['gm-role',{}]]);
 const member=(id,role=false,bot=false)=>({id,guild,user:{id,bot},roles:{cache:new Map(role?[['gm-role',{}]]:[])},permissions:new PermissionsBitField([])});
 const members=new Map([['gm',member('gm',true)],['u',member('u')],['v',member('v')],['spectator',member('spectator')],['bot',member('bot',false,true)]]);
 client.user={id:'bot'};guild.memberCount=members.size;
 let reads=0,mutated=false,blockedView=mode==='absent-view';
 const channel={id:'party',guildId:mode==='foreign-channel'?'foreign':'c',type:ChannelType.GuildText,permissionsFor:m=>new PermissionsBitField(m.id==='v'&&(blockedView||mode==='drift'&&reads>1)?[]:m.id==='spectator'?[P.ViewChannel]:[P.ViewChannel,P.SendMessages])};
 guild.members={fetch:async({user})=>members.get(user),list:async()=>{reads++;return mode==='incomplete'?new Map([...members].slice(0,-1)):members;}};
 guild.roles={fetch:async()=>roles};guild.channels={fetch:async()=>channel};client.guilds={fetch:async()=>guild};
 const gmAuthority=createDiscordGmAuthority({client,readPolicy:createCampaignGmPolicyReader({repository:f.repo}),clock:()=>1000000}),readSource=createPcBootstrapSource({sceneStore,characterRepository:f.repo,actionStore:actions}),errors=[],replies=[];
 const service=createDiscordGmSession({client,sceneStore,gmAuthority,interactionReceipts,characters:f.repo,bootstrap:{readSource,actionStore:actions},readGmRoleId:()=> 'gm-role',onError:e=>errors.push(e.message)});
 const actorIds=[a.actorId,b.actorId].sort(),issue=async(id,sub,{bind=true,starting=true,user='gm',sessionId=null}={})=>{
  const e={id,client,guildId:'c',channelId:'party',user:{id:user,bot:false},createdTimestamp:1000000,commandName:sub==='session-reopen'?'vc-gm':'vc-session',deferred:false,replied:false,isChatInputCommand:()=>true,options:{getSubcommand:()=>sub,getSubcommandGroup:()=>null,getString:n=>n==='session'?sessionId:n==='title'?'Party':n==='assembly'?'auto':n==='campaign-roster'&&starting?actorIds.join(','):null,getBoolean:n=>n==='party-channel'&&bind&&!mutated},deferReply:async()=>{e.deferred=true;if(mode==='changed-declaration')mutated=true;},editReply:async x=>replies.push([id,x.content])};
  client.emit('interactionCreate',e);return service.handle(e);
 };
 try{
  if(mode==='private-conflict')sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'private-existing',records:[{kind:'channel',expectedRevision:null,data:{id:'party',campaignId:'c',sceneId:'other-scene',kind:'private',permissionsVerified:true,recipientIds:['u'],writerIds:['u'],ownerUserId:'u'}}]},{check(){}});
  const result=await issue('start','start',{bind:mode!=='no-explicit',starting:mode!=='unreviewed',user:mode==='non-gm'?'u':'gm'});
  if(mode==='no-explicit'){assert.equal(result.status,'committed',errors.join('|'));assert.equal(sceneStore.readers.readChannel('c','party'),null);assert.equal(sceneStore.activeSessions('c').length,1);assert.equal(actions.fear.readPool('c').amount,2);assert.equal(reads,0);return;}
  if(mode==='absent-view'){assert.equal(result.status,'committed',errors.join('|'));assert.deepEqual(sceneStore.readers.readChannel('c','party').recipientIds,['spectator','u']);assert.deepEqual(sceneStore.readers.readChannel('c','party').writerIds,['u']);assert.equal(sceneStore.readCampaignRoster('c').record.members.length,2);assert.equal(actions.fear.readPool('c').amount,2);return;}
  if(mode!=='success'){
   assert.equal(result.status,'native_review_required',errors.join('|'));
   assert.deepEqual(sceneStore.activeSessions('c'),[]);assert.equal(sceneStore.readCampaignRoster('c'),null);assert.throws(()=>actions.fear.readPool('c'),/initialized/);
   assert.equal(sceneStore.readers.readChannel('c','party')?.kind??null,mode==='private-conflict'?'private':null);assert.equal(interactionReceipts.read('start').processing,'held');return;
  }
  assert.equal(result.status,'committed',errors.join('|'));
  const session=sceneStore.activeSessions('c')[0],scene=sceneStore.readers.readScene('c',session.id+':opening'),ch=sceneStore.readers.readChannel('c','party');
  assert.equal(session.partyChannelId,'party');assert.deepEqual(ch.recipientIds,['spectator','u','v']);assert.deepEqual(ch.writerIds,['u','v']);assert.equal(ch.sceneId,scene.id);assert.deepEqual(scene.participants,[]);
  assert.deepEqual(sceneStore.readCampaignRoster('c').record.members.map(p=>p.actorId),actorIds);assert.equal(actions.fear.readPool('c').amount,2);
  assert.equal(sceneStore.readers.readActor('c',a.actorId),null);assert.equal(sceneStore.readers.readActor('c',b.actorId),null);
  assert.equal((await issue('start','start')).status,'already_claimed');assert.equal(sceneStore.readers.readChannel('c','party').revision,'1');
  assert.equal((await issue('other-start','start',{starting:false})).status,'native_review_required');assert.equal(sceneStore.readers.readChannel('c','party').revision,'1');
  assert.equal((await issue('end','end',{bind:false,starting:false})).status,'committed',errors.join('|'));
  blockedView=true;assert.equal((await issue('reopen-drift','session-reopen',{sessionId:session.id})).status,'native_review_required');assert.deepEqual(sceneStore.activeSessions('c'),[]);assert.equal(sceneStore.readers.readScene('c',scene.id).status,'closed');
  blockedView=false;assert.equal((await issue('reopen-valid','session-reopen',{sessionId:session.id})).status,'committed',errors.join('|'));assert.equal(sceneStore.readers.readScene('c',scene.id).status,'active');assert.equal(sceneStore.readers.readChannel('c','party').revision,'1');assert.equal(actions.fear.readPool('c').amount,2);
  assert.equal((await issue('end-again','end',{bind:false,starting:false})).status,'committed',errors.join('|'));
  assert.equal((await issue('next','start',{starting:false})).status,'committed',errors.join('|'));
  assert.equal(sceneStore.readers.readChannel('c','party').revision,'2');assert.notEqual(sceneStore.readers.readChannel('c','party').sceneId,scene.id);assert.equal(actions.fear.readPool('c').amount,2);
  assert.equal(sceneStore.readCampaignRoster('c').record.sessionId,session.id);
  assert.equal((await issue('end-next','end',{bind:false,starting:false})).status,'committed',errors.join('|'));
  assert.equal((await issue('reopen-old','session-reopen',{sessionId:session.id})).status,'native_review_required');assert.deepEqual(sceneStore.activeSessions('c'),[]);assert.equal(sceneStore.readers.readChannel('c','party').revision,'2');
 }finally{service.close();gmAuthority.close();interactionReceipts.close();actions.close();sceneStore.close();}
});
