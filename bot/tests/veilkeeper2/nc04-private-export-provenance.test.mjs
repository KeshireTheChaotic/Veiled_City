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
 let app,repository,downloads=0,narrative=null,raw=Buffer.from(JSON.stringify(packet())),calls=0,logins=0,clientCount=0;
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
 const options={env,createClient,createProvider:async()=>mockSemanticProvider({generate:async p=>{calls++;return generate(p);}}),createRoot:opts=>{repository=opts.characterRepository;return createNativeRoot({...opts,gmImportFetch:async(_url,o)=>{assert.equal(o.redirect,'error');downloads++;return new Response(_url.includes('/10007/')?narrative:raw);}});},onError:e=>errors.push(e.message)};
 const start=async(over={})=>{app=await startNative({...options,env:{...env,...over}});return app;};
 const close=async()=>{await app?.close();app=null;};
 t.after(async()=>{await close();rmSync(base,{recursive:true,force:true});});
 async function issue(id,{commandName='vc-character',sub='import',values={},user=gm,selected=owner,failReply=false,privateDefer=true,requestChannel=channelId}={}){
  const client=app.client,e={id,client,guildId:campaign,channelId:requestChannel,user:{id:user,bot:false},createdTimestamp:Date.now(),commandName,deferred:false,replied:false,ephemeral:false,isChatInputCommand:()=>true,options:{getSubcommand:()=>sub,getSubcommandGroup:()=>null,getString:n=>values[n]??null,getUser:()=>({id:selected,bot:false}),getBoolean:n=>values[n]??null,getAttachment:n=>n==='file'?{id:'10006',name:'character.json',size:raw.length,url:'https://cdn.discordapp.com/attachments/10005/10006/character.json'}:n==='narrative'&&narrative?{id:'10007',name:'private.md',size:narrative.length,url:'https://cdn.discordapp.com/attachments/10005/10007/private.md'}:null},deferReply:async o=>{assert.equal(o.flags,MessageFlags.Ephemeral);e.ephemeral=privateDefer;e.deferred=true;},editReply:async o=>{replies.push([id,o.content,o.files]);if(failReply)throw Error('Lost private response');},reply:async o=>replies.push([id,o.content,o.files])};
  client.emit('interactionCreate',e);await app.root.drain();
 }
 return {base,directory,leaseDirectory,env,options,start,close,issue,errors,replies,messages,sent,setGenerate:v=>generate=v,request:{directory,guildId:campaign,leaseDirectory,destination:join(base,'snapshot')},get repository(){return repository;},get app(){return app;},get calls(){return calls;},get downloads(){return downloads;},get logins(){return logins;},get clientCount(){return clientCount;},setRaw:p=>{raw=Buffer.from(JSON.stringify(p));},setNarrative:p=>{narrative=p===null?null:Buffer.from(p);}};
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

test('NC4 registered private export facets retain exact reviewed authority and character scope',async t=>{
 const f=fixture(t),actor=await setup(f);
 const admit=async(id,name,selected=owner)=>{const p=packet();p.character.name=name;f.setRaw(p);await f.issue(id,{selected});const c=f.repository.listCampaignPartyCharacters(campaign).find(v=>v.name===name);assert.ok(c,f.errors.join('|'));return c;};
 const related=await admit('21001','Related Archivist'),other=await admit('21002','Unrelated Archivist','10010');
 const markers={hook:'FACET-HOOK-SECRET',edge:'FACET-EDGE-SECRET',narrative:'FACET-NARRATIVE-SECRET',accepted:'FACET-ACCEPTED-SECRET',conflict:'FACET-CONFLICT-PROPOSAL',rejected:'FACET-REJECTED-SECRET',pending:'FACET-PENDING-SECRET',other:'FACET-OTHER-SECRET',note:'FACET-REVIEW-NOTE'};
 f.setRaw({character_name:actor.name,hooks:[{key:'debt',premise:markers.hook,targets:[{type:'character',key:related.id,note:markers.edge}]}],canon_suggestions:[{key:'archive.origin',value:markers.accepted,visibility:'gm'},{key:'archive.rejected',value:markers.rejected,visibility:'party'},{key:'archive.pending',value:markers.pending,visibility:'public'}]});
 f.setNarrative('# Private History\n'+markers.narrative+'\n');
 await f.issue('21003',{sub:'import-gm-hooks',values:{character:actor.id}});f.setNarrative(null);
 const store=f.app.root.privateHookStore,proposals=()=>store.proposals(campaign,actor.id),find=value=>proposals().find(p=>p.proposed_value===value);
 assert.equal(store.listCharacterGmHooks(campaign,actor.id).length,1,f.errors.join('|'));assert.equal(proposals().length,3);assert.equal(store.readNarrative(campaign,actor.id).text,'# Private History\n'+markers.narrative+'\n');
 const edge=store.listRelationships(campaign,{includeGM:true,characterId:actor.id})[0];assert.equal(edge.to_key,related.id);assert.equal(edge.visibility,'gm');assert.equal(edge.consent_authority,false);assert.equal(edge.pc_choice_authority,false);assert.equal(edge.publication_authority,false);
 const review=async(id,p,values={})=>f.issue(id,{commandName:'vc-gm',sub:'canon-review',values:{character:actor.id,proposal:p.id,resolution:'accept',revision:'0',visibility:'gm',...values}});
 await review('21004',find(markers.accepted));await review('21005',find(markers.rejected),{resolution:'reject',note:markers.note});
 f.setRaw({character_name:actor.name,canon_suggestions:[{key:'archive.origin',value:markers.conflict,visibility:'party'}]});await f.issue('21006',{sub:'import-gm-hooks',values:{character:actor.id}});
 await review('21007',find(markers.conflict),{revision:'1',visibility:'party',note:markers.note});
 f.setRaw({character_name:other.name,hooks:[{key:'other',premise:markers.other}],canon_suggestions:[{key:'other.origin',value:markers.other,visibility:'gm'}]});await f.issue('21008',{sub:'import-gm-hooks',values:{character:other.id}});
 assert.deepEqual(f.errors,[]);assert.equal(find(markers.accepted).status,'accepted');assert.equal(find(markers.conflict).status,'conflict');assert.equal(find(markers.conflict).current_value,markers.accepted);assert.equal(find(markers.rejected).status,'rejected');assert.equal(find(markers.pending).status,'pending');assert.equal(store.currentCanon(campaign,'archive.origin').value,markers.accepted);assert.equal(store.currentCanon(campaign,'archive.rejected'),null);assert.equal(store.currentCanon(campaign,'archive.pending'),null);

 const beforeCalls=f.calls,life=f.app.root.actionStore.readPcLife(campaign,actor.id),beforeSends=f.sent.length;
 const accepted=find(markers.accepted),conflict=find(markers.conflict),pending=find(markers.pending),narrative=store.readNarrative(campaign,actor.id),canon=store.currentCanon(campaign,'archive.origin');
 await f.close();await f.start({...configuration,VK2_INFERENCE:'0',VK2_PRIVATE_IMPORTS:'0'});assert.equal(f.app.root.privateHookStore,null);assert.equal(f.app.root.knowledgeStore,null);
 const db=new DatabaseSync(join(f.directory,'private-hooks.sqlite')),journal=new DatabaseSync(join(f.directory,'interactions.sqlite'));
 // Faults are confined to this disposable synthetic runtime.
 const row=(db,table,where,args)=>{const value=db.prepare('SELECT * FROM '+table+' WHERE '+where).get(...args);assert.ok(value,table);return {db,table,where,args,value};};
 const hook=row(db,'vk2_hook_history','campaign=? AND character=? AND key=?',[campaign,actor.id,'debt']);
 const importRow=row(db,'vk2_hook_imports','campaign=? AND source=?',[campaign,narrative.sourceRef]);
 const narrativeRow=row(db,'vk2_private_narratives','campaign=? AND character=? AND revision=?',[campaign,actor.id,narrative.revision]);
 const edgeRow=row(db,'vk2_relationship_history','campaign=? AND id=? AND revision=?',[campaign,edge.id,edge.revision]);
 const proposalRow=row(db,'vk2_hook_canon','campaign=? AND character=? AND id=?',[campaign,actor.id,pending.id]);
 const acceptedRow=row(db,'vk2_hook_canon','campaign=? AND character=? AND id=?',[campaign,actor.id,accepted.id]);
 const conflictRow=row(db,'vk2_hook_canon','campaign=? AND character=? AND id=?',[campaign,actor.id,conflict.id]);
 const reviewRow=row(db,'vk2_canon_reviews','campaign=? AND source=?',[campaign,canon.source_ref]);
 const canonRow=row(db,'vk2_canon_history','campaign=? AND key=? AND revision=?',[campaign,canon.canon_key,canon.revision]);
 const importInteraction=row(journal,'vk3_native_interactions','id=?',['21003']),reviewInteraction=row(journal,'vk3_native_interactions','id=?',['21004']);
 const select=x=>x.db.prepare('SELECT * FROM '+x.table+' WHERE '+x.where).get(...x.args);
 const restore=x=>{const keys=Object.keys(x.value);x.db.prepare('INSERT OR REPLACE INTO '+x.table+' ('+keys.join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')').run(...keys.map(k=>x.value[k]));assert.deepEqual(select(x),x.value);};
 const remove=x=>{assert.equal(Number(x.db.prepare('DELETE FROM '+x.table+' WHERE '+x.where).run(...x.args).changes),1);};
 const change=(x,fn)=>{const v=JSON.parse(x.value.data);fn(v);assert.equal(Number(x.db.prepare('UPDATE '+x.table+' SET data=? WHERE '+x.where).run(JSON.stringify(v),...x.args).changes),1);};
 const faults=[
  ['missing-import',importRow,()=>remove(importRow)],
  ['corrupt-import',importRow,()=>change(importRow,v=>v.prepared.content.hooks[0].premise='FORGED-PRIVATE-CANARY')],
  ['missing-import-interaction',importInteraction,()=>remove(importInteraction)],
  ['missing-hook-history',hook,()=>remove(hook)],
  ['altered-hook',hook,()=>change(hook,v=>v.premise='FORGED-PRIVATE-CANARY')],
  ['foreign-hook-character',hook,()=>change(hook,v=>v.character_id=other.id)],
  ['missing-narrative-history',narrativeRow,()=>remove(narrativeRow)],
  ['altered-narrative',narrativeRow,()=>change(narrativeRow,v=>v.text='FORGED-PRIVATE-CANARY')],
  ['altered-edge-note',edgeRow,()=>change(edgeRow,v=>v.note='FORGED-PRIVATE-CANARY')],
  ['forged-edge-target',edgeRow,()=>change(edgeRow,v=>v.to_key=other.id)],
  ['altered-proposal',proposalRow,()=>change(proposalRow,v=>v.proposed_value='FORGED-PRIVATE-CANARY')],
  ['missing-reviewed-proposal',acceptedRow,()=>remove(acceptedRow)],
  ['altered-conflict',conflictRow,()=>change(conflictRow,v=>v.current_value='FORGED-PRIVATE-CANARY')],
  ['missing-review',reviewRow,()=>remove(reviewRow)],
  ['altered-review',reviewRow,()=>change(reviewRow,v=>v.entry.value='FORGED-PRIVATE-CANARY')],
  ['missing-review-interaction',reviewInteraction,()=>remove(reviewInteraction)],
  ['missing-canon-history',canonRow,()=>remove(canonRow)],
  ['altered-import-interaction',importInteraction,()=>change(importInteraction,v=>v.receipt.hash='0'.repeat(64))],
  ['altered-current-canon',canonRow,()=>change(canonRow,v=>v.value='FORGED-PRIVATE-CANARY')],
 ];
 const good=async id=>{await f.issue(id,{sub:'export-gm',values:{character:actor.id,format:'all'}});assert.equal(allFiles(f,id).length,9,f.errors.join('|'));assert.equal(payload(f,id,'GM_HOOKS_').imported_gm_hooks[0].premise,markers.hook);assert.equal(payload(f,id,'GM_PRIVATE_').private_narrative.text,narrative.text);assert.equal(payload(f,id,'GM_CANON_').native_canon[0].value,markers.accepted);};
 try{
  await good('provenance-positive');
  await f.issue('related-positive',{sub:'export-gm',values:{character:related.id,format:'all'}});assert.equal(allFiles(f,'related-positive').length,9);assert.equal(payload(f,'related-positive','GM_PRIVATE_').relationships[0].note,markers.edge);assert.deepEqual(payload(f,'related-positive','GM_HOOKS_').imported_gm_hooks,[]);assert.deepEqual(payload(f,'related-positive','GM_CANON_').canon_proposals,[]);
  await f.issue('unrelated-positive',{sub:'export-gm',values:{character:other.id,format:'all'}});assert.equal(allFiles(f,'unrelated-positive').length,9);assert.deepEqual(payload(f,'unrelated-positive','GM_PRIVATE_').relationships,[]);assert.equal(payload(f,'unrelated-positive','GM_HOOKS_').imported_gm_hooks[0].premise,markers.other);
  for(const [name,x,mutate] of faults)await t.test(name,async()=>{
   f.errors.length=0;mutate();
   try{
    const bad=select(x),id='fault-'+name;
    await f.issue(id,{sub:'export-gm',values:{character:actor.id,format:'all'}});
    assert.equal(allFiles(f,id).length,0,'corrupted private lineage must not produce an attachment');
    const readReceipt=()=>JSON.parse(journal.prepare('SELECT data FROM vk3_native_interactions WHERE id=?').get(id).data),receipt=readReceipt();
    assert.equal(receipt.processing,'held');assert.equal(receipt.hold,'source');assert.equal(receipt.reply,'delivered');
    assert.ok(f.errors.some(v=>/private export provenance/i.test(v)),f.errors.join('|'));
    const reply=f.replies.find(r=>r[0]===id)?.[1]??'';assert.match(reply,/No file was sent/);assert.doesNotMatch(reply,/FORGED-PRIVATE-CANARY|FACET-/);
    assert.deepEqual(select(x),bad);
    await f.close();await f.start({...configuration,VK2_INFERENCE:'0',VK2_PRIVATE_IMPORTS:'0'});
    await f.issue(id,{sub:'export-gm',values:{character:actor.id,format:'all'}});
    assert.equal(allFiles(f,id).length,0);assert.deepEqual(readReceipt(),receipt);assert.deepEqual(select(x),bad);
   }finally{restore(x);}
   f.errors.length=0;await good('restored-'+name);
   assert.equal(f.calls,beforeCalls);assert.equal(f.sent.length,beforeSends);assert.deepEqual(f.app.root.actionStore.readPcLife(campaign,actor.id),life);
  });
  await t.test('source removed during final GM refresh',async()=>{
   const guild=await f.app.client.guilds.fetch({guild:campaign,force:true}),fetch=guild.members.fetch;let reads=0;
   guild.members.fetch=async args=>{if(args.user===gm&&++reads===2)remove(importRow);return fetch(args);};
   try{await f.issue('private-source-race',{sub:'export-gm',values:{character:actor.id,format:'all'}});assert.equal(reads,2);assert.equal(allFiles(f,'private-source-race').length,0);assert.ok(f.errors.some(v=>/private export provenance/i.test(v)));assert.equal(select(importRow),undefined);const receipt=JSON.parse(journal.prepare('SELECT data FROM vk3_native_interactions WHERE id=?').get('private-source-race').data);assert.equal(receipt.processing,'held');assert.equal(receipt.hold,'source');assert.equal(receipt.reply,'delivered');}finally{guild.members.fetch=fetch;restore(importRow);}
   await good('race-restored');assert.equal(f.calls,beforeCalls);assert.equal(f.sent.length,beforeSends);
  });
 }finally{journal.close();db.close();}
 console.log('NC4_PRIVATE_PROVENANCE '+JSON.stringify({faults:faults.length,owner:actor.id,inferenceDuringExports:f.calls-beforeCalls}));
});

test('registered owner proposal and same-value reviews retain historical authority without copying foreign current canon',async t=>{
 const f=fixture(t),actor=await setup(f),root=f.app.root,control=root.sceneStore.readers.readActor(campaign,actor.id),scene=root.sceneStore.readers.readScene(campaign,control.sceneId);
 const {revision,authorityRevision,participantRevisions,...data}=scene;
 root.sceneStore.commitSnapshot({campaignId:campaign,principal:'fixture-setup',sourceRef:'owner-proposal-audience',records:[
  {kind:'scene',expectedRevision:Number(revision),data:{...data,participants:[{userId:owner,actorId:actor.id,presence:'present'}]}},
  {kind:'channel',expectedRevision:null,data:{id:'10100',campaignId:campaign,sceneId:scene.id,kind:'private',ownerUserId:owner,permissionsVerified:true,recipientIds:[owner],writerIds:[owner]}}
 ]},{check(){}});
 const key='archive.owner',value='OWNER-PROPOSAL-PRIVATE',replacement='REVIEWED-REPLACEMENT-PRIVATE';
 await f.issue('22001',{commandName:'vc-player',sub:'canon-propose',user:owner,requestChannel:'10100',values:{character:actor.id,key,value}});
 const store=root.privateHookStore,source=store.proposals(campaign,actor.id)[0];assert.equal(source?.source_type,'private_owner_request',f.errors.join('|'));assert.equal(source.status,'pending');
 const gmExport=async(id,c)=>{await f.issue(id,{sub:'export-gm',values:{character:c.id,format:'json'}});assert.equal(allFiles(f,id).length,3,f.errors.join('|'));return payload(f,id,'GM_CANON_');};
 assert.equal((await gmExport('owner-pending',actor)).canon_proposals[0].status,'pending');
 const review=(id,c,p,values={})=>f.issue(id,{commandName:'vc-gm',sub:'canon-review',values:{character:c.id,proposal:p.id,resolution:'accept',revision:'0',visibility:'gm',...values}});
 await review('22002',actor,source);assert.equal(store.currentCanon(campaign,key).character_id,actor.id);
 const sheet=packet();sheet.character.name='Second Review Archivist';f.setRaw(sheet);await f.issue('22003',{selected:'10010'});
 const second=f.repository.listCampaignPartyCharacters(campaign).find(v=>v.name===sheet.character.name);assert.ok(second);
 const suggest=async(id,v)=>{f.setRaw({character_name:second.name,canon_suggestions:[{key,value:v,visibility:'gm'}]});await f.issue(id,{sub:'import-gm-hooks',values:{character:second.id}});return store.proposals(campaign,second.id).find(p=>p.proposed_value===v);};
 const same=await suggest('22004',value);await review('22005',second,same,{revision:'1'});
 const sameExport=await gmExport('same-value',second);assert.equal(sameExport.canon_proposals[0].status,'accepted');assert.equal(sameExport.native_canon,undefined);assert.equal(store.currentCanon(campaign,key).revision,1);
 const different=await suggest('22006',replacement);await review('22007',second,different,{revision:'1',replace:true});
 assert.deepEqual(store.canonHistory(campaign,key).map(r=>r.value),[value,replacement]);assert.deepEqual(f.errors,[]);
 const calls=f.calls,sends=f.sent.length;
 await f.close();await f.start({...configuration,VK2_INFERENCE:'0',VK2_PRIVATE_IMPORTS:'0'});
 const original=await gmExport('owner-reviewed-cold',actor),current=await gmExport('second-reviewed-cold',second);
 assert.equal(original.canon_proposals[0].status,'accepted');assert.equal(original.canon_proposals[0].resolution_value,value);assert.equal(original.native_canon,undefined);
 assert.equal(current.native_canon[0].value,replacement);assert.equal(current.native_canon[0].character_id,second.id);assert.equal(current.native_canon[0].revision,2);assert.equal(current.canon_proposals.length,2);
 for(const [id,c,user] of [['owner-safe',actor,owner],['second-safe',second,'10010']]){
  await f.issue(id,{sub:'export',user,values:{character:c.id,format:'all'}});assert.equal(allFiles(f,id).length,3);assert.ok(allFiles(f,id).every(v=>!v.attachment.includes(Buffer.from(value))&&!v.attachment.includes(Buffer.from(replacement))));
 }
 const db=new DatabaseSync(join(f.directory,'interactions.sqlite'));try{
  const old=db.prepare('SELECT data FROM vk3_native_interactions WHERE id=?').get('22001').data;
  db.prepare('DELETE FROM vk3_native_interactions WHERE id=?').run('22001');
  try{await f.issue('missing-owner-receipt',{sub:'export-gm',values:{character:actor.id,format:'all'}});assert.equal(allFiles(f,'missing-owner-receipt').length,0);assert.ok(f.errors.some(v=>/private export provenance/i.test(v)));}finally{db.prepare('INSERT INTO vk3_native_interactions VALUES(?,?)').run('22001',old);}
  assert.equal((await gmExport('owner-restored',actor)).canon_proposals[0].resolution_value,value);
 }finally{db.close();}
 assert.equal(f.calls,calls);assert.equal(f.sent.length,sends);
});
