import {Worker} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {createNativeTargetingAuthority} from '../../src/v2/native-targeting-authority.js';
import {createNativeActionDispatcher} from '../../src/v2/native-action-dispatcher.js';
import {createKernel,createMemoryJournal,TOOL_NAMES} from '../../src/v2/kernel.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {openTurnStore} from '../../src/v2/turn-store.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';
const text='A tall figure stands beside the door.';
async function fixture(t,{proxy=false,sendFailure=false,pcOnly=false,sameController=false}={}){
 const extra=[];t.after(()=>{for(const s of extra.reverse())s.close();});
 const packets=[],f=await nativeCostFixture(t,{characterName:'Mira',sendFailure,extraCharacters:pcOnly?[{id:'peer',guild_id:'c',owner_user_id:'v',name:'Peer',status:'active',data:{level:2,name:'Peer'}}]:[],provider:{generate:async p=>{packets.push(p);return {text};}}}),scenes=f.root.sceneStore;
 const records=[{kind:'actor',expectedRevision:null,data:{id:'hidden-identity',name:'INTERNAL_NPC_IDENTITY_CANARY',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}];
 if(pcOnly)records.push({kind:'actor',expectedRevision:null,data:{id:'peer',campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:'v',controllerUserId:'v',controlRole:'owner'}});
 if(proxy)records.push({kind:'actor',expectedRevision:null,data:{id:'proxy',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:sameController?'u':'v',controlRole:'proxy',proxyAuthorized:true,delegationRef:'grant'}});
 scenes.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'contacts',records},{check(){}});
 if(proxy){const {revision,authorityRevision,participantRevisions,...scene}=scenes.readers.readScene('c','s');scenes.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'proxy-attendance',records:[{kind:'scene',expectedRevision:Number(revision),data:{...scene,participants:[...scene.participants,{actorId:'proxy',userId:sameController?'u':'v',presence:'present'}]}}]},{check(){}});}
 if(pcOnly){const {revision,authorityRevision,participantRevisions,...scene}=scenes.readers.readScene('c','s');scenes.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'pc-attendance',records:[{kind:'scene',expectedRevision:Number(revision),data:{...scene,participants:[...scene.participants,{actorId:'peer',userId:'v',presence:'present'}]}}]},{check(){}});}
 const open=(factory,...args)=>{const s=factory(...args);extra.push(s);return s;},registry=open(openSourceRegistry,join(f.directory,'sources.sqlite')),narrative=open(openTurnStore,join(f.directory,'turns.sqlite')),file=join(f.directory,'target-rules.sqlite'),rules=open(openActionStore,file,{rulesEnabled:true}),gm=createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),owner=createSourceAuthority({...scenes.readers,sourceRegistry:registry}),gmSource=gm.authenticate(pcOnly?gm.issueWorldFrame({campaignId:'c',sceneId:'s'}):gm.issueFrame({campaignId:'c',sceneId:'s',actorIds:['hidden-identity']})),catalog=createAdversaryCatalog(fileURLToPath(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url))),profile=catalog.findAdversary('adversary:pale-court-thrall');
 const opening={id:'encounter',campaignId:'c',sceneId:'s',sourceRef:gmSource.id,sourceRevision:gmSource.revision,npcs:pcOnly?[]:[{actorId:'hidden-identity',profileRef:profile.profileRef,profileHash:profile.sourceHash}],ranges:[{first:'pc',second:pcOnly?'peer':'hidden-identity',band:'Close'}]},openingOptions={...scenes.readers,sourceAuthority:gm,catalog,check(){}};
 if(pcOnly){const before=readFileSync(file);assert.throws(()=>rules.previewEncounter({...opening,ranges:[]},openingOptions),/PC conflict/);assert.equal(rules.previewEncounter(opening,openingOptions).effectsCommitted,false);assert.deepEqual(readFileSync(file),before);}
 rules.initializeEncounter(opening,openingOptions);
 const message={id:'look-around',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'What is by the door?',webhookId:null,system:false},read=f.channel.messages.fetch;f.channel.messages.fetch=async q=>q.message===message.id?message:read(q);f.client.emit('messageCreate',message);await f.root.drain();assert.deepEqual(f.errors,[]);
 const sourceRef=packets[0].context.source_ref,origin=owner.inspectReference(sourceRef,narrative.inspectNative('c',sourceRef).revision),description={sourceRef,sourceRevision:origin.revision,start:0,end:text.length},input={id:'available',campaignId:'c',sceneId:'s',sourceRef:gmSource.id,sourceRevision:gmSource.revision,observerActorId:'pc',targetActorId:pcOnly?'peer':'hidden-identity',sense:'sight',availability:'available',expectedRevision:0,description},options={...scenes.readers,gmSourceAuthority:gm,sourceAuthority:owner,narrativeSourceAuthority:owner,narrativeStore:narrative,check(){}};
 function edit(kind,id,patch,ref){const read=kind==='actor'?'readActor':kind==='scene'?'readScene':'readMessage',before=scenes.readers[read]('c',id),{revision,controlRevision,authorityRevision,participantRevisions,...data}=before;scenes.commitSnapshot({campaignId:'c',principal:'native-ingress-fixture',sourceRef:ref,records:[{kind,expectedRevision:Number(revision),data:{...data,...patch}}]},{check(){}});}
 return {f,scenes,registry,narrative,rules,file,gm,owner,gmSource,source:f.source,description,input,options,edit,packets};
}
test('native GM offers only the exact delivered description to the authenticated observer',async t=>{
 const x=await fixture(t),before=x.f.root.actionStore.readHope('c','pc'),r=x.rules.recordTargeting(x.input,x.options),target=x.rules.inspectTarget(x.source,r.targetRef,x.options),packet=x.rules.describeTargets(x.source,x.options);
 assert.equal(target.targetActorId,'hidden-identity');assert.equal(target.label,text);assert.equal(target.actionOpportunity,false);assert.deepEqual(packet.targets,[{target_ref:r.targetRef,label:text}]);assert.equal(packet.effects_committed,false);assert.equal(JSON.stringify(packet).includes('hidden-identity'),false);assert.equal(JSON.stringify(packet).includes('INTERNAL_NPC_IDENTITY_CANARY'),false);assert.equal(JSON.stringify(packet).includes('Pale Court'),false);assert.equal(JSON.stringify(packet).includes('difficulty'),false);assert.equal(r.canonAuthority,false);assert.equal(r.npcKnowledge,false);assert.equal(r.publicationAuthority,false);assert.deepEqual(x.f.root.actionStore.readHope('c','pc'),before);assert.equal(x.f.sent.length,1);assert.deepEqual(x.rules.recordTargeting(x.input,x.options),r);
});
test('withdrawal and replay never resurrect a target and a new adjudication rotates its token',async t=>{
 const x=await fixture(t),first=x.rules.recordTargeting(x.input,x.options),withdraw={...x.input,id:'withdraw',availability:'unavailable',description:null,expectedRevision:1};x.rules.recordTargeting(withdraw,x.options);assert.throws(()=>x.rules.inspectTarget(x.source,first.targetRef,x.options),/entitled target/);assert.deepEqual(x.rules.describeTargets(x.source,x.options).targets,[]);assert.deepEqual(x.rules.recordTargeting(x.input,x.options),first);assert.throws(()=>x.rules.inspectTarget(x.source,first.targetRef,x.options));
 const next=x.rules.recordTargeting({...x.input,id:'visible-again',expectedRevision:2},x.options);assert.notEqual(next.targetRef,first.targetRef);assert.equal(x.rules.inspectTarget(x.source,next.targetRef,x.options).label,text);assert.throws(()=>x.rules.recordTargeting({...x.input,id:'stale',expectedRevision:0},x.options),/revision conflict/);
});
test('a private description delivered to one player cannot authorize another proxy observer and bodies stay unread',async t=>{
 const x=await fixture(t,{proxy:true});let reads=0;const options={...x.options,narrativeStore:{inspectNative(...args){reads++;return x.narrative.inspectNative(...args);}}},before=readFileSync(x.file);
 assert.throws(()=>x.rules.recordTargeting({...x.input,observerActorId:'proxy'},options),/audience is not entitled/);assert.equal(reads,0);assert.deepEqual(readFileSync(x.file),before);
});
test('same controller cannot lend private PC perception to a delegated proxy',async t=>{
 const x=await fixture(t,{proxy:true,sameController:true}),origin=x.owner.inspectReference(x.description.sourceRef,x.description.sourceRevision);
 assert.deepEqual(origin.actors,['pc']);assert.deepEqual(origin.recipients,['u']);assert.equal(x.scenes.readers.readActor('c','proxy').controllerUserId,'u');assert.ok(x.rules.readEncounter('c','s',x.options).actorIds.includes('proxy'));
 const before=readFileSync(x.file),input={...x.input,id:'cross-character-private',observerActorId:'proxy'};
 // Both identities are valid current human-controlled encounter participants.
 // The independently adjudicating GM is not permission to transfer a private label.
 let reads=0;const options={...x.options,narrativeStore:{inspectNative(...args){reads++;return x.narrative.inspectNative(...args);}}};
 assert.throws(()=>x.rules.recordTargeting(input,options),/Target description actor is not entitled/);
 assert.throws(()=>x.rules.previewTargeting(input,options),/Target description actor is not entitled/);
 assert.equal(reads,0);assert.deepEqual(readFileSync(x.file),before);
 const r=x.rules.recordTargeting(x.input,x.options);assert.equal(x.rules.inspectTarget(x.source,r.targetRef,x.options).label,text);
});
test('an undisclosed or uncertain draft cannot supply a target label',async t=>{
 const x=await fixture(t,{sendFailure:true}),before=readFileSync(x.file);assert.throws(()=>x.rules.recordTargeting(x.input,x.options),/Complete native delivered narrative/);assert.deepEqual(readFileSync(x.file),before);assert.deepEqual(x.rules.describeTargets(x.source,x.options).targets,[]);
});
test('source edits revoke pending targeting without turning old narration into world truth',async t=>{
 const x=await fixture(t),r=x.rules.recordTargeting(x.input,x.options);x.edit('message','look-around',{text:'Revised source.'},'source-edited');assert.throws(()=>x.rules.inspectTarget(x.source,r.targetRef,x.options));assert.deepEqual(x.rules.describeTargets(x.source,x.options).targets,[]);assert.equal(x.f.root.knowledgeStore.npcKnownRefs('c','s','hidden-identity').length,0);
});
test('proxy acquisition and observer absence revoke current access without modifying any PC state',async t=>{
 const x=await fixture(t),r=x.rules.recordTargeting(x.input,x.options),before=x.f.root.actionStore.readPcLife('c','pc');x.edit('actor','hidden-identity',{controllerUserId:'v',controlRole:'proxy',proxyAuthorized:true,delegationRef:'new-grant'},'proxy-control');assert.throws(()=>x.rules.inspectTarget(x.source,r.targetRef,x.options),/observed target/);assert.deepEqual(x.rules.describeTargets(x.source,x.options).targets,[]);assert.deepEqual(x.f.root.actionStore.readPcLife('c','pc'),before);
 const y=await fixture(t),other=y.rules.recordTargeting(y.input,y.options);y.edit('scene','s',{participants:[{actorId:'pc',userId:'u',presence:'absent'}]},'owner-left');assert.throws(()=>y.rules.inspectTarget(y.source,other.targetRef,y.options));
});
test('forged descriptions, unsupported senses and final revocation cannot create a target',async t=>{
 for(const patch of [{sense:'hearing'},{description:{...{},sourceRef:'invented',sourceRevision:'1',start:0,end:10}},{description:{sourceRef:'invented'}},{targetActorId:'pc'},{expectedRevision:Number.MAX_SAFE_INTEGER}]){const x=await fixture(t),before=readFileSync(x.file);assert.throws(()=>x.rules.recordTargeting({...x.input,...patch},x.options));assert.deepEqual(readFileSync(x.file),before);}
 const x=await fixture(t),before=readFileSync(x.file);assert.throws(()=>x.rules.recordTargeting(x.input,{...x.options,check(){if(x.rules.describeTargets(x.source,x.options).targets.length)throw new Error('Revoked after targeting write');}}),/Revoked/);assert.deepEqual(readFileSync(x.file),before);
});

function adapterFor(x,overrides={}){return createNativeTargetingAuthority({gmSourceAuthority:x.gm,sourceAuthority:x.owner,actionStore:x.rules,narrativeSourceAuthority:x.owner,narrativeStore:x.narrative,...x.scenes.readers,...overrides});}
function capabilities(authority,adapter,event){const dispatcher=createNativeActionDispatcher({sourceAuthority:authority,authorities:[{authority:adapter}]}),kernel=createKernel({authority,journal:createMemoryJournal(),actionAuthority:dispatcher});return kernel.bind(kernel.intake(event));}
test('generic tools read target context without exposing perception as a native action',async t=>{
 const x=await fixture(t),adapter=adapterFor(x),gm=capabilities(x.gm,adapter,x.gm.issueFrame({campaignId:'c',sceneId:'s',actorIds:['hidden-identity']})),proposal={source_ref:x.gmSource.id,actor_ref:'hidden-identity',expected_revision:x.gmSource.revision,action:{kind:'targeting.adjudicate',parameters:{adjudication_ref:'contact',targeting_revision:0,observer_ref:'pc',sense:'sight',availability:'available',description:x.description}}};
 assert.deepEqual(Object.keys(gm),TOOL_NAMES);assert.deepEqual(adapter.describe(),[]);assert.equal(Object.hasOwn(adapter,'propose'),false);assert.equal(Object.hasOwn(adapter,'supports'),false);const beforeOffer=readFileSync(x.file);assert.equal(gm.action_propose(proposal).code,'unknown_operation');assert.deepEqual(readFileSync(x.file),beforeOffer);
 const nativeContact=x.rules.recordTargeting(x.input,x.options),owner=capabilities(x.owner,adapter,{campaignId:'c',messageId:'attempt',actorId:'pc',userId:'u'}),packet=owner.context_read({topic:'targets'});assert.equal(packet.effects_committed,false);assert.equal(packet.targets.length,1);assert.equal(packet.targets[0].label,text);assert.equal(JSON.stringify(packet).includes('hidden-identity'),false);assert.equal(JSON.stringify(packet).includes('INTERNAL_NPC_IDENTITY_CANARY'),false);assert.equal(JSON.stringify(packet).includes('profile'),false);
 const target=owner.state_inspect({receipt_ref:packet.targets[0].target_ref});assert.equal(target.operation,'target_contact');assert.equal(target.action_opportunity,false);assert.equal(target.effects_committed,false);assert.deepEqual(target.disclosure.recipient_ids,['u']);assert.equal(JSON.stringify(target).includes('hidden-identity'),false);assert.equal(owner.state_inspect({receipt_ref:nativeContact.id}).code,'receipt_not_available');assert.equal(gm.state_inspect({receipt_ref:nativeContact.id}).code,'receipt_not_available');
 const before=readFileSync(x.file);assert.equal(owner.action_propose({...proposal,source_ref:x.source.id,actor_ref:'pc',expected_revision:x.source.revision}).code,'unknown_operation');assert.deepEqual(readFileSync(x.file),before);assert.equal(owner.context_read({topic:'targets',focus:'secret'}).code,'invalid_context_query');
});

test('current proxy credentials cannot inspect another PC target or cause its description body to be read',async t=>{
 const x=await fixture(t,{proxy:true}),r=x.rules.recordTargeting(x.input,x.options);x.scenes.commitSnapshot({campaignId:'c',principal:'native-transport-fixture',sourceRef:'proxy-private-source',records:[{kind:'channel',expectedRevision:null,data:{id:'private-v',campaignId:'c',sceneId:'s',kind:'private',ownerUserId:'v',permissionsVerified:true,recipientIds:['v'],writerIds:['v']}},{kind:'message',expectedRevision:null,data:{id:'proxy-message',campaignId:'c',channelId:'private-v',userId:'v',text:'What can I see?',deleted:false}}]},{check(){}});
 let reads=0;const proxy=capabilities(x.owner,adapterFor(x,{narrativeStore:{inspectNative(...args){reads++;return x.narrative.inspectNative(...args);}}}),{campaignId:'c',messageId:'proxy-message',actorId:'proxy',userId:'v'});assert.deepEqual(proxy.context_read({topic:'targets'}).targets,[]);assert.equal(proxy.state_inspect({receipt_ref:r.targetRef}).code,'receipt_not_available');assert.equal(reads,0);
});
test('cold native readers retain exact current labels and another connection withdrawal invalidates them',async t=>{
 const x=await fixture(t),r=x.rules.recordTargeting(x.input,x.options),cold=openActionStore(x.file,{rulesEnabled:true}),authority=createSourceAuthority({...x.scenes.readers,sourceRegistry:x.registry});
 try{const options={...x.options,sourceAuthority:authority,narrativeSourceAuthority:authority};assert.equal(cold.inspectTarget(x.source,r.targetRef,options).label,text);x.rules.recordTargeting({...x.input,id:'withdraw-cold',availability:'unavailable',description:null,expectedRevision:1},x.options);assert.throws(()=>cold.inspectTarget(x.source,r.targetRef,options),/entitled/);assert.deepEqual(cold.describeTargets(x.source,options).targets,[]);}finally{cold.close();}
});
test('GM-private source labels are rejected before reading any narrative body',async t=>{
 const x=await fixture(t);let reads=0;const before=readFileSync(x.file);assert.throws(()=>x.rules.recordTargeting({...x.input,description:{sourceRef:x.gmSource.id,sourceRevision:x.gmSource.revision,start:0,end:10}},{...x.options,narrativeSourceAuthority:x.gm,narrativeStore:{inspectNative(){reads++;throw new Error('GM-private body');}}}),/audience is not entitled/);assert.equal(reads,0);assert.deepEqual(readFileSync(x.file),before);
});

test('recorded GM origin survives unrelated attendance but cannot authenticate a new action',async t=>{
 const x=await fixture(t),r=x.rules.recordTargeting(x.input,x.options),history=x.gm.inspectRecordedOrigin(x.gmSource.id,x.gmSource.revision);assert.equal(history.currentAuthority,false);assert.equal(history.role,'ai_gm');assert.equal(x.gm.revalidate(history),false);assert.throws(()=>x.gm.authenticate(history));
 x.scenes.commitSnapshot({campaignId:'c',principal:'native-attendance-fixture',sourceRef:'visitor-created',records:[{kind:'actor',expectedRevision:null,data:{id:'visitor',campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:'w',controllerUserId:'w',controlRole:'owner'}}]},{check(){}});const scene=x.scenes.readers.readScene('c','s');x.edit('scene','s',{participants:[...scene.participants,{actorId:'visitor',userId:'w',presence:'present'}]},'visitor-arrived');
 assert.equal(x.gm.revalidate(x.gmSource),false);assert.deepEqual(x.gm.inspectRecordedOrigin(x.gmSource.id,x.gmSource.revision),history);assert.throws(()=>x.gm.inspectReference(x.gmSource.id,x.gmSource.revision));assert.equal(x.owner.revalidate(x.source),true);assert.equal(x.rules.inspectTarget(x.source,r.targetRef,x.options).label,text);assert.throws(()=>x.rules.recordTargeting({...x.input,id:'old-frame-cannot-act',availability:'unavailable',description:null,expectedRevision:1},x.options));
});
test('missing recorded GM provenance holds a contact before any narrative body read',async t=>{
 const x=await fixture(t),r=x.rules.recordTargeting(x.input,x.options),db=new DatabaseSync(join(x.f.directory,'sources.sqlite'));db.prepare('DELETE FROM vk2_source_registry WHERE id=?').run(x.gmSource.id);db.close();let reads=0;const options={...x.options,narrativeStore:{inspectNative(...args){reads++;return x.narrative.inspectNative(...args);}}};assert.throws(()=>x.rules.inspectTarget(x.source,r.targetRef,options));assert.equal(reads,0);assert.deepEqual(x.rules.describeTargets(x.source,options).targets,[]);
});

test('targeting dry run preserves exact database bytes and its contact token grants no access before commit',async t=>{
 const x=await fixture(t),before=readFileSync(x.file),p=x.rules.previewTargeting(x.input,x.options);assert.equal(p.effectsCommitted,false);assert.equal(p.status,'preview');assert.equal(p.publicationAuthority,false);assert.equal(p.actionOpportunity,false);assert.equal(p.targetRef,null);assert.deepEqual(readFileSync(x.file),before);assert.deepEqual(x.rules.describeTargets(x.source,x.options).targets,[]);assert.throws(()=>x.rules.inspectTarget(x.source,p.targetRef,x.options));
 const r=x.rules.recordTargeting(x.input,x.options);assert.match(r.targetRef,/^target:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);assert.equal(x.rules.inspectTarget(x.source,r.targetRef,x.options).label,text);const after=readFileSync(x.file);assert.equal(x.rules.previewTargeting(x.input,x.options).status,'already_committed');assert.deepEqual(readFileSync(x.file),after);assert.equal(x.f.sent.length,1);
});
test('concurrent GM targeting adjudications use one revision and stale proposals cannot create a second contact',async t=>{
 const x=await fixture(t),root=new URL('../../src/v2/',import.meta.url).href;
 const code=`const {parentPort,workerData:d}=require('node:worker_threads');Promise.all([import(d.root+'scene-store.js'),import(d.root+'source-registry.js'),import(d.root+'source-authority.js'),import(d.root+'gm-source-authority.js'),import(d.root+'turn-store.js'),import(d.root+'rules/action-store.js')]).then(([s,r,o,g,t,a])=>{const scenes=s.openSceneStore(d.scenes),registry=r.openSourceRegistry(d.registry),owner=o.createSourceAuthority({...scenes.readers,sourceRegistry:registry}),gm=g.createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),narrative=t.openTurnStore(d.turns),rules=a.openActionStore(d.rules,{rulesEnabled:true});parentPort.postMessage({ready:true});parentPort.once('message',()=>{let result,error;try{const value=rules.recordTargeting(d.input,{...scenes.readers,gmSourceAuthority:gm,sourceAuthority:owner,narrativeSourceAuthority:owner,narrativeStore:narrative,check(){}});result={ref:value.targetRef,revision:value.revision};}catch(e){error=e.message;}finally{rules.close();narrative.close();registry.close();scenes.close();}parentPort.postMessage(error?{error}:{result});});}).catch(e=>parentPort.postMessage({error:e.message}));`;
 const workers=[0,1].map(n=>new Worker(code,{eval:true,workerData:{root,scenes:join(x.f.directory,'scenes.sqlite'),registry:join(x.f.directory,'sources.sqlite'),turns:join(x.f.directory,'turns.sqlite'),rules:x.file,input:{...x.input,id:'competing-'+n}}}));
 try{await Promise.all(workers.map(w=>new Promise((resolve,reject)=>{w.once('error',reject);w.once('message',m=>m.ready?resolve():reject(new Error(m.error)));})));const done=workers.map(w=>new Promise((resolve,reject)=>{w.once('error',reject);w.once('message',resolve);}));workers.forEach(w=>w.postMessage('adjudicate'));const outcomes=await Promise.all(done);assert.equal(outcomes.filter(r=>r.result).length,1);assert.equal(outcomes.filter(r=>/Targeting revision conflict/.test(r.error)).length,1);const targets=x.rules.describeTargets(x.source,x.options).targets;assert.equal(targets.length,1);assert.equal(targets[0].target_ref,outcomes.find(r=>r.result).result.ref);assert.equal(x.rules.inspectTarget(x.source,targets[0].target_ref,x.options).revision,1);}finally{await Promise.all(workers.map(w=>w.terminate()));}
});

test('historical contacts in other scenes cannot crowd out current target discovery',async t=>{
 const x=await fixture(t),r=x.rules.recordTargeting(x.input,x.options),db=new DatabaseSync(x.file);
 try{const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');for(let n=0;n<65;n++)insert.run('c','target-head:old-'+n,JSON.stringify({...r,sceneId:'past-scene-'+n,targetRef:'target:old-'+n}));}finally{db.close();}
 assert.deepEqual(x.rules.describeTargets(x.source,x.options).targets,[{target_ref:r.targetRef,label:text}]);assert.throws(()=>x.rules.inspectTarget(x.source,'target:old-0',x.options),/entitled target/);
});

test('generic target discovery refuses a native handler that accidentally returns private profile fields',async t=>{
 const x=await fixture(t);x.rules.recordTargeting(x.input,x.options);const adapter=adapterFor(x),bad={...adapter,targets(source){const packet=adapter.targets(source);return {...packet,targets:packet.targets.map(t=>({...t,profile:'PRIVATE_NATIVE_STATS_CANARY'}))};}},cap=capabilities(x.owner,bad,{campaignId:'c',messageId:'attempt',actorId:'pc',userId:'u'}),before=readFileSync(x.file),result=cap.context_read({topic:'targets'});assert.equal(result.code,'context_not_available');assert.equal(JSON.stringify(result).includes('PRIVATE_NATIVE_STATS_CANARY'),false);assert.deepEqual(readFileSync(x.file),before);
});

// SRD pp. 51-52, 92; Veiled City AGENTS.md 2026-12-03 PvP override.
test('explicit world conflict scope and PC observation reuse native encounter and directional contact authority',async t=>{
 const x=await fixture(t,{pcOnly:true}),opts=x.options,scope=x.rules.readEncounter('c','s',opts),range=x.rules.inspectEncounterRange('c','s','pc','peer',opts);
 assert.deepEqual(scope.actorIds,['pc','peer']);assert.equal(range.band,'Close');assert.equal(x.rules.readEncounterOpening('c','s','1').npcs.length,0);
 const before=readFileSync(x.file);assert.deepEqual(x.rules.describePcTargets(x.source,opts).targets,[]);assert.deepEqual(x.rules.describeTargets(x.source,opts).targets,[]);
 const preview=x.rules.previewTargeting(x.input,opts);assert.equal(preview.effectsCommitted,false);assert.equal(preview.targetRef,null);assert.deepEqual(readFileSync(x.file),before);
 const r=x.rules.recordTargeting(x.input,opts);assert.equal(r.targetKind,'pc');assert.equal(r.actionOpportunity,false);assert.equal(x.rules.inspectPcTarget(x.source,r.targetRef,opts).targetActorId,'peer');
 assert.deepEqual(x.rules.describePcTargets(x.source,opts).targets,[{target_ref:r.targetRef,label:text}]);assert.deepEqual(x.rules.describeTargets(x.source,opts).targets,[]);assert.throws(()=>x.rules.inspectTarget(x.source,r.targetRef,opts),/entitled/);
 assert.equal(x.rules.readTargetingHead('c','s','1','peer','pc'),null);assert.throws(()=>x.rules.inspectEncounterNpc('c','s','peer',opts),/independent encounter NPC/);
 const npc=x.gm.authenticate(x.gm.issueFrame({campaignId:'c',sceneId:'s',actorIds:['hidden-identity']}));assert.throws(()=>x.rules.recordTargeting({...x.input,id:'wrong-scope',sourceRef:npc.id,sourceRevision:npc.revision,expectedRevision:1},opts),/GM target/);
 const cold=openActionStore(x.file,{rulesEnabled:true});try{assert.equal(cold.inspectPcTarget(x.source,r.targetRef,opts).label,text);assert.deepEqual(cold.recordTargeting(x.input,opts),r);assert.deepEqual(cold.describeTargets(x.source,opts).targets,[]);
  x.edit('scene','s',{participants:[{actorId:'pc',userId:'u',presence:'present'},{actorId:'peer',userId:'v',presence:'absent'}]},'peer-left');assert.throws(()=>cold.inspectPcTarget(x.source,r.targetRef,opts),/observed target/);assert.deepEqual(cold.describePcTargets(x.source,opts).targets,[]);
 }finally{cold.close();}
});
