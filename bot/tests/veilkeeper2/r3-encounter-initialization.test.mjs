import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {createRollTermsReader} from '../../src/v2/rules/roll-terms.js';
import {openRollAdjudications} from '../../src/v2/rules/roll-adjudications.js';
import {createOrdinaryRollPreparation} from '../../src/v2/rules/ordinary-roll-preparation.js';
import {createOwnerRollEvidence} from '../../src/v2/rules/owner-roll-evidence.js';
import {createRollActionLifecycle} from '../../src/v2/rules/roll-action-lifecycle.js';
import {DatabaseSync} from 'node:sqlite';
import {Worker} from 'node:worker_threads';
import {createNativeEncounterAuthority} from '../../src/v2/native-encounter-authority.js';
import {createNativeActionDispatcher} from '../../src/v2/native-action-dispatcher.js';
import {createKernel,createMemoryJournal,TOOL_NAMES} from '../../src/v2/kernel.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
const profiles=fileURLToPath(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url));
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'vk2-r3-encounter-')),file=join(dir,'rules.sqlite'),scenes=openSceneStore(join(dir,'scenes.sqlite')),registry=openSourceRegistry(join(dir,'sources.sqlite'));let store=openActionStore(file,{rulesEnabled:true});
 t.after(()=>{store.close();registry.close();scenes.close();assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));rmSync(dir,{recursive:true,force:true});});
 const records=[{kind:'session',data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',data:{id:'scene',campaignId:'c',sessionId:'session',status:'active',participants:[{userId:'u',actorId:'pc',presence:'present'},{userId:'v',actorId:'proxy',presence:'present'}]}},{kind:'actor',data:{id:'pc',campaignId:'c',sceneId:'scene',kind:'pc',status:'active',ownerUserId:'u',controllerUserId:'u',controlRole:'owner'}},{kind:'actor',data:{id:'proxy',campaignId:'c',sceneId:'scene',kind:'npc',status:'active',controllerUserId:'v',controlRole:'proxy',proxyAuthorized:true,delegationRef:'grant'}},...['a','b'].map(id=>({kind:'actor',data:{id,campaignId:'c',sceneId:'scene',kind:'npc',status:'active',controllerUserId:null}}))];
 scenes.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'setup',records:records.map(r=>({...r,expectedRevision:null}))},{check(){}});
 const authority=createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),catalog=createAdversaryCatalog(profiles),source=authority.authenticate(authority.issueFrame({campaignId:'c',sceneId:'scene',actorIds:['a','b']})),profile=catalog.findAdversary('adversary:pale-court-thrall');
 const input={campaignId:'c',id:'encounter',sceneId:'scene',sourceRef:source.id,sourceRevision:source.revision,npcs:[{actorId:'a',profileRef:profile.profileRef,profileHash:profile.sourceHash}],ranges:[{first:'a',second:'pc',band:'Close'},{first:'proxy',second:'a',band:'Far'}]},options={sourceAuthority:authority,...scenes.readers,catalog,check(){}};
 function edit(kind,id,patch,ref){const before=scenes.readers[kind==='actor'?'readActor':'readScene']('c',id),{revision,controlRevision,authorityRevision,participantRevisions,...data}=before;scenes.commitSnapshot({campaignId:'c',principal:'native-test',sourceRef:ref,records:[{kind,expectedRevision:Number(revision),data:{...data,...patch}}]},{check(){}});}
 return {dir,file,scenes,registry,source,authority,catalog,input,options,edit,get store(){return store;},reopen(){store.close();store=openActionStore(file,{rulesEnabled:true});}};
}
test('initialization binds real packaged NPC stats and explicit GM range rulings without changing a PC',t=>{
 const f=fixture(t),pc=f.scenes.readers.readActor('c','pc'),r=f.store.initializeEncounter(f.input,f.options);
 assert.equal(r.kind,'native_encounter_initialization');assert.equal(r.npcs[0].difficulty,10);assert.deepEqual(r.npcs[0].hp,{current:1,max:1});assert.deepEqual(r.npcs[0].stress,{current:0,max:0});assert.deepEqual(r.actorIds,['a','pc','proxy']);assert.equal(r.ranges[0].band,'Close');assert.equal(r.rangeAuthority,'initial_native_gm_adjudication');assert.equal(r.publicationAuthority,false);assert.equal(r.actionOpportunity,false);assert.equal(f.store.readPcLife('c','pc'),null);assert.deepEqual(f.scenes.readers.readActor('c','pc'),pc);assert.equal(f.store.read('c','encounter'),null);
 f.reopen();assert.deepEqual(f.store.initializeEncounter(f.input,f.options),r);assert.deepEqual(f.store.readEncounterOpening('c','scene','1'),r);
});
test('native initialization preview leaves exact database bytes and all state unchanged',t=>{
 const f=fixture(t),before=readFileSync(f.file),p=f.store.previewEncounter(f.input,f.options);assert.equal(p.status,'preview');assert.equal(p.effectsCommitted,false);assert.equal(p.actionOpportunity,false);assert.equal(f.store.readEncounterOpening('c','scene','1'),null);assert.deepEqual(readFileSync(f.file),before);
 const r=f.store.initializeEncounter(f.input,f.options);assert.deepEqual({...p,status:'active',effectsCommitted:true},r);assert.equal(f.store.previewEncounter(f.input,f.options).status,'already_initialized');
});
test('human actors, unknown profiles, changed source hashes and model stat patches cannot initialize NPCs',t=>{
 for(const patch of [{npcs:[{actorId:'pc',profileRef:'adversary:pale-court-thrall',profileHash:'x'}]},{npcs:[{actorId:'proxy',profileRef:'adversary:pale-court-thrall',profileHash:'x'}]},{npcs:[{actorId:'a',profileRef:'adversary:invented',profileHash:'x'}]},{npcs:[{actorId:'a',profileRef:'adversary:pale-court-thrall',profileHash:'0'.repeat(64)}]},{hp:100}]){const f=fixture(t),before=readFileSync(f.file);assert.throws(()=>f.store.initializeEncounter({...f.input,...patch},f.options));assert.deepEqual(readFileSync(f.file),before);}
});
test('range adjudication cannot move two human actors, invent absent targets or duplicate a pair',t=>{
 for(const ranges of [[{first:'pc',second:'proxy',band:'Melee'}],[{first:'a',second:'missing',band:'Close'}],[{first:'a',second:'b',band:'Close'}],[{first:'a',second:'pc',band:'Teleport'}],[{first:'a',second:'pc',band:'Close'},{first:'pc',second:'a',band:'Far'}]]){const f=fixture(t),before=readFileSync(f.file);assert.throws(()=>f.store.initializeEncounter({...f.input,ranges},f.options));assert.deepEqual(readFileSync(f.file),before);}
});
test('source/control revocation and changing a source template hold initialization without fallback stats',t=>{
 const f=fixture(t),templateFile=join(f.dir,'profiles.json'),templates=JSON.parse(readFileSync(profiles,'utf8'));templates[0].difficulty++;writeFileSync(templateFile,JSON.stringify(templates));const before=readFileSync(f.file);assert.throws(()=>f.store.initializeEncounter(f.input,{...f.options,catalog:createAdversaryCatalog(templateFile)}),/source-qualified/);assert.deepEqual(readFileSync(f.file),before);
 f.edit('actor','a',{controllerUserId:'u',controlRole:'proxy',proxyAuthorized:true,delegationRef:'proxy-grant'},'proxy-acquisition');assert.throws(()=>f.store.initializeEncounter(f.input,f.options));assert.deepEqual(readFileSync(f.file),before);
});
// Owner ruling 2026-12-18 (pop-up combat): an encounter may begin after earlier actions, which stay untouched.
test('setup cannot reset a committed encounter, and may start after an earlier action without changing it',t=>{
 const f=fixture(t);f.store.initializeEncounter(f.input,f.options);const before=readFileSync(f.file);assert.throws(()=>f.store.initializeEncounter({...f.input,npcs:[...f.input.npcs,{actorId:'b',...f.input.npcs[0],actorId:'b'}]},f.options),/already initialized/);assert.throws(()=>f.store.initializeEncounter({...f.input,ranges:[{first:'a',second:'pc',band:'Melee'}]},f.options),/already initialized/);assert.deepEqual(readFileSync(f.file),before);
 const g=fixture(t);g.store.create({id:'attempt',campaignId:'c',sceneId:'scene',sourceRef:'player-source',sourceRevision:'1',actorId:'pc',ownerUserId:'u',kind:'ordinary_roll'},{check(){}});const prior=g.store.read('c','attempt');assert.ok(prior);g.store.initializeEncounter(g.input,g.options);assert.ok(g.store.readEncounterOpening('c','scene','1'));assert.deepEqual(g.store.read('c','attempt'),prior);
});
test('final authority failure rolls initialization back and a fresh normal store has no encounter methods',t=>{
 const f=fixture(t),before=readFileSync(f.file);assert.throws(()=>f.store.initializeEncounter(f.input,{...f.options,check(){if(f.store.readEncounterOpening('c','scene','1'))throw new Error('Revoked after write');}}),/Revoked/);assert.equal(f.store.readEncounterOpening('c','scene','1'),null);assert.deepEqual(readFileSync(f.file),before);
 const normal=openActionStore();try{assert.equal(normal.initializeEncounter,undefined);assert.equal(normal.previewEncounter,undefined);}finally{normal.close();}
});

test('current encounter readers use actual attendance and control while preserving committed initialization',t=>{
 const f=fixture(t),receipt=f.store.initializeEncounter(f.input,f.options);
 assert.deepEqual(f.store.readEncounter('c','scene',f.options),{id:'encounter',campaignId:'c',sceneId:'scene',status:'active',actorIds:['a','pc','proxy']});
 assert.equal(f.store.inspectEncounterNpc('c','scene','a',f.options).difficulty,10);assert.equal(f.store.inspectEncounterRange('c','scene','pc','a',f.options).band,'Close');
 f.edit('scene','scene',{participants:[{userId:'u',actorId:'pc',presence:'absent'},{userId:'v',actorId:'proxy',presence:'present'}]},'absence');
 assert.equal(f.authority.revalidate(f.source),false);assert.deepEqual(f.store.readEncounter('c','scene',f.options).actorIds,['a','proxy']);assert.throws(()=>f.store.inspectEncounterRange('c','scene','pc','a',f.options),/participants/);assert.equal(f.store.inspectEncounterNpc('c','scene','a',f.options).difficulty,10);assert.deepEqual(f.store.readEncounterOpening('c','scene','1'),receipt);
 f.edit('actor','a',{controllerUserId:'v',controlRole:'proxy',proxyAuthorized:true,delegationRef:'new-grant'},'npc-proxy');assert.deepEqual(f.store.readEncounter('c','scene',f.options).actorIds,['proxy']);assert.throws(()=>f.store.inspectEncounterNpc('c','scene','a',f.options),/independent/);
});
test('same-scene membership never stands in for unknown range or packaged rule authority',t=>{
 const f=fixture(t);f.store.initializeEncounter({...f.input,ranges:[]},f.options);assert.throws(()=>f.store.inspectEncounterRange('c','scene','pc','a',f.options),/explicit native range/);assert.throws(()=>f.store.inspectEncounterNpc('c','scene','b',f.options),/independent/);
 const path=join(f.dir,'changed-profile.json'),rows=JSON.parse(readFileSync(profiles,'utf8'));rows[0].difficulty=1;writeFileSync(path,JSON.stringify(rows));assert.throws(()=>f.store.inspectEncounterNpc('c','scene','a',{...f.options,catalog:createAdversaryCatalog(path)}),/rule source changed/);
 f.edit('scene','scene',{status:'closed'},'closed');assert.throws(()=>f.store.readEncounter('c','scene',f.options),/Active native encounter/);
});
test('a reopened scene has no inherited encounter or range and cannot reuse an earlier encounter identity',t=>{
 const f=fixture(t),receipt=f.store.initializeEncounter(f.input,f.options);f.edit('scene','scene',{status:'closed'},'end');f.edit('scene','scene',{status:'active'},'reopen');assert.equal(f.store.readEncounter('c','scene',f.options),null);assert.throws(()=>f.store.inspectEncounterRange('c','scene','a','pc',f.options),/participants/);
 const source=f.authority.authenticate(f.authority.issueFrame({campaignId:'c',sceneId:'scene',actorIds:['a','b']})),input={...f.input,sourceRef:source.id,sourceRevision:source.revision};assert.throws(()=>f.store.initializeEncounter(input,f.options),/identity already used/);const next=f.store.initializeEncounter({...input,id:'new-encounter'},f.options);assert.notEqual(next.openingRevision,receipt.openingRevision);assert.equal(f.store.readEncounter('c','scene',f.options).id,'new-encounter');
});

test('actual four-capability kernel initializes via generic action and returns only a GM-private receipt',t=>{
 const f=fixture(t),authority=createNativeEncounterAuthority({sourceAuthority:f.authority,actionStore:f.store,...f.scenes.readers,catalog:f.catalog}),dispatcher=createNativeActionDispatcher({sourceAuthority:f.authority,authorities:[{authority,receiptPrefix:'encounter:'}]}),kernel=createKernel({authority:f.authority,journal:createMemoryJournal(),actionAuthority:dispatcher}),handle=f.authority.issueFrame({campaignId:'c',sceneId:'scene',actorIds:['a','b']}),cap=kernel.bind(kernel.intake(handle));
 assert.deepEqual(Object.keys(cap),TOOL_NAMES);const input={source_ref:f.source.id,actor_ref:'a',action:{kind:'encounter.initialize',parameters:{encounter_ref:'opening',npcs:f.input.npcs,ranges:f.input.ranges}}};
 const r=cap.action_propose(input);assert.equal(r.status,'committed');assert.equal(r.operation,'encounter_initialization');assert.equal(r.action_opportunity,false);assert.equal(r.publication_authority,false);assert.deepEqual(r.disclosure.recipient_ids,[f.source.principal]);assert.equal(JSON.stringify(r).includes('Pale Court'),false);assert.equal(JSON.stringify(r).includes('profileHash'),false);assert.equal(JSON.stringify(r).includes('difficulty'),false);assert.deepEqual(cap.state_inspect({receipt_ref:r.receipt_ref}),r);assert.deepEqual(cap.action_propose(input),r);
 assert.equal(cap.action_propose({...input,actor_ref:'pc'}).code,'actor_not_controlled');assert.equal(f.store.readPcLife('c','pc'),null);assert.equal(f.store.rolls.readResultForRequest('c','opening'),null);
});
test('player-shaped sources fail before private encounter receipt reads or initialization',t=>{
 const f=fixture(t);let reads=0;const player={id:'human',campaign:'c',scene:'scene',revision:'1',actors:['pc'],principal:'u',recipients:['u']},sourceAuthority={revalidate:()=>true,inspectReference:()=>player,inspectControl:()=>({role:'owner',kind:'pc'})},store={...f.store,readEncounterOpening(){reads++;throw new Error('Private read');}},authority=createNativeEncounterAuthority({sourceAuthority,actionStore:store,...f.scenes.readers,catalog:f.catalog});
 assert.throws(()=>authority.inspect(player,'encounter:other'),/GM authority/);assert.throws(()=>authority.propose(player,{source_ref:'human',actor_ref:'pc',action:{kind:'encounter.initialize',parameters:{encounter_ref:'attack',npcs:f.input.npcs,ranges:f.input.ranges}}}),/GM authority/);assert.equal(reads,0);assert.equal(f.store.readEncounterOpening('c','scene','1'),null);
});

test('two real native GM connections initialize one immutable encounter and cannot reset its range',async t=>{
 const f=fixture(t),root=new URL('../../src/v2/',import.meta.url).href;
 const code=`const {parentPort,workerData:d}=require('node:worker_threads');Promise.all([import(d.root+'scene-store.js'),import(d.root+'source-registry.js'),import(d.root+'gm-source-authority.js'),import(d.root+'rules/action-store.js'),import(d.root+'rules/adversary-catalog.js')]).then(([s,r,g,a,c])=>{const scenes=s.openSceneStore(d.scenes),registry=r.openSourceRegistry(d.registry),store=a.openActionStore(d.rules,{rulesEnabled:true}),sourceAuthority=g.createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),catalog=c.createAdversaryCatalog(d.profiles);parentPort.postMessage({ready:true});parentPort.once('message',()=>{let result,error;try{result=store.initializeEncounter(d.input,{...scenes.readers,sourceAuthority,catalog,check(){}});}catch(e){error=e.message;}finally{store.close();registry.close();scenes.close();}parentPort.postMessage(error?{error}:{result});});}).catch(e=>parentPort.postMessage({error:e.message}));`;
 const workers=[0,1].map(()=>new Worker(code,{eval:true,workerData:{root,scenes:join(f.dir,'scenes.sqlite'),registry:join(f.dir,'sources.sqlite'),rules:f.file,profiles,input:f.input}}));
 try{await Promise.all(workers.map(w=>new Promise((resolve,reject)=>{w.once('error',reject);w.once('message',m=>m.ready?resolve():reject(new Error(m.error)));})));const done=workers.map(w=>new Promise((resolve,reject)=>{w.once('error',reject);w.once('message',m=>m.error?reject(new Error(m.error)):resolve(m.result));}));workers.forEach(w=>w.postMessage('initialize'));const [one,two]=await Promise.all(done);assert.deepEqual(one,two);f.reopen();assert.deepEqual(f.store.readEncounterOpening('c','scene','1'),one);const before=readFileSync(f.file);assert.throws(()=>f.store.initializeEncounter({...f.input,ranges:[{first:'a',second:'pc',band:'Melee'}]},f.options),/already initialized/);assert.deepEqual(readFileSync(f.file),before);}finally{await Promise.all(workers.map(w=>w.terminate()));}
});

test('persistent NPC HP and Stress survive reopening without a reset or profile replacement',t=>{
 const f=fixture(t),profile=f.catalog.findAdversary('adversary:aster-vale-contractor'),input={...f.input,npcs:[{actorId:'a',profileRef:profile.profileRef,profileHash:profile.sourceHash}]};f.store.initializeEncounter(input,f.options);
 // Seed an already committed native resource head, not a claimed damage-controller test.
 const db=new DatabaseSync(f.file),saved=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign='c' AND json_extract(data,'$.kind')='native_npc_resources' AND json_extract(data,'$.actorId')='a'").get(),pool=JSON.parse(saved.data);pool.hp.current=1;pool.stress.current=1;pool.revision=2;db.prepare("UPDATE vk3_action_events SET data=? WHERE campaign='c' AND source=?").run(JSON.stringify(pool),saved.source);db.close();f.reopen();
 assert.deepEqual(f.store.inspectEncounterNpc('c','scene','a',f.options).hp,{current:1,max:4});
 f.edit('scene','scene',{status:'closed'},'end-damaged');f.edit('scene','scene',{status:'active'},'reopen-damaged');let source=f.authority.authenticate(f.authority.issueFrame({campaignId:'c',sceneId:'scene',actorIds:['a','b']}));const next=f.store.initializeEncounter({...input,id:'second',sourceRef:source.id,sourceRevision:source.revision},f.options);assert.deepEqual(next.npcs[0].hp,{current:1,max:4});assert.deepEqual(next.npcs[0].stress,{current:1,max:2});assert.equal(next.npcs[0].resourceRevision,2);
 f.edit('scene','scene',{status:'closed'},'end-again');f.edit('scene','scene',{status:'active'},'reopen-again');source=f.authority.authenticate(f.authority.issueFrame({campaignId:'c',sceneId:'scene',actorIds:['a','b']}));const before=readFileSync(f.file);assert.throws(()=>f.store.initializeEncounter({...f.input,id:'third',sourceRef:source.id,sourceRevision:source.revision},f.options),/reconciliation; no reset/);assert.deepEqual(readFileSync(f.file),before);
});

test('actual authenticated owner dice settle with the native encounter reader and count spotlight once',t=>{
 const f=fixture(t);f.store.initializeEncounter(f.input,f.options);
 f.store.initializeHope({campaignId:'c',actorId:'pc',ownerUserId:'u',hope:3,cap:6},{check(){}});f.store.initializePcDefenses({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'1',hp:{current:0,max:6},armorSlots:{current:0,max:3}},{check(){}});f.store.initializePcLife({campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:'1',level:1,sourceRef:'sheet',sourceRevision:'1',stress:{current:2,max:6}},{check(){}});f.store.fear.initialize('c',5,{check(){}});
 f.scenes.commitSnapshot({campaignId:'c',principal:'native-ingress-fixture',sourceRef:'owner-message',records:[{kind:'channel',expectedRevision:null,data:{id:'private',campaignId:'c',sceneId:'scene',kind:'private',permissionsVerified:true,recipientIds:['u'],writerIds:['u'],ownerUserId:'u'}},{kind:'message',expectedRevision:null,data:{id:'attempt',campaignId:'c',userId:'u',channelId:'private',deleted:false,text:'I try to climb onto the gantry.',origin:'discord_message'}}]},{check(){}});
 const canonical=createCanonicalActorReaders({sceneStore:f.scenes,actionStore:f.store,characterRepository:{getCharacter:()=>({id:'pc',guild_id:'c',owner_user_id:'u',status:'active',data:{level:1,traits:{Agility:2},resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:2,max:6},hope:3,hope_max:6}}})}}),authority=createSourceAuthority({...canonical.readers,sourceRegistry:f.registry}),source=authority.authenticate({campaignId:'c',messageId:'attempt',userId:'u',actorId:'pc'}),check=()=>{if(!authority.revalidate(source))throw new Error('Source revoked');},adjudications=openRollAdjudications();t.after(()=>adjudications.close());
 const decision={id:'climb',revision:'1',campaignId:'c',sceneId:'scene',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,status:'accepted',difficulty:15,stakes:'Failure leaves the climb unfinished and alerts the watch.',trait:'Agility',modifierRefs:[]};adjudications.save(source,decision,{check});
 // Empty modifiers are a controlled ordinary-check fixture, not full feature readiness.
 const termReader=createRollTermsReader({readActorSnapshot:canonical.readActorSnapshot,readMandatoryRefs:()=>[],inspectModifier(){throw new Error('No modifier in this case');}}),rolls=f.store.rolls,preparation=createOrdinaryRollPreparation({sourceAuthority:authority,readActor:canonical.readActor,readAdjudication:adjudications.read,rollStore:rolls,termReader}),ownerInspector=createOwnerRollEvidence({sourceAuthority:authority,readActor:canonical.readActor,readRequest:rolls.readRequest,readRoll:rolls.readRoll,readDelivery:rolls.readDelivery,termReader,readAdjudication:adjudications.read}),lifecycle=createRollActionLifecycle({sourceAuthority:authority,preparation,rollStore:rolls,actionStore:f.store,ownerInspector}),request=lifecycle.prepare(source,'pc',{adjudication_ref:'climb'});
 const notice=rolls.claimNotice('c',request.id,{channelId:'private',recipientIds:['u'],payloadHash:'b'.repeat(64),audienceFingerprint:'c'.repeat(64)},{check});rolls.recordNoticeResponse('c',request.id,notice.id,{attemptId:notice.id,campaignId:'c',requestRef:request.id,channelId:'private',messageId:'stakes'},{check});rolls.acknowledgeDelivery('c',request.id,{messageId:'stakes',recipientIds:['u'],publicationRef:notice.id,termHash:request.termProof.hash,odds:{modifier:2,experience:0,advantage:0,disadvantage:0}},{check});lifecycle.noticeDelivered(source,request.id);
 let draws=0;const dice=rolls.generateOwnerRoll('c',request.id,{interactionId:'owner-choice',ownerUserId:'u',bindingHash:'d'.repeat(64)},{check,rng:()=>[8,4][draws++]});lifecycle.ownerRolled(source,request.id,dice.id);
 const input={campaignId:'c',requestRef:request.id,rollRef:dice.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},options={sourceAuthority:authority,ownerInspector,rollStore:rolls,readEncounter:(c,s)=>f.store.readEncounter(c,s,f.options),check},receipt=f.store.commitActionRoll(input,options);
 assert.equal(receipt.spotlight.encounterId,'encounter');assert.equal(receipt.spotlight.count,1);assert.equal(receipt.after.hope.hope,4);assert.equal(receipt.consequencesCommitted,false);assert.equal(draws,2);assert.deepEqual(f.store.commitActionRoll(input,options),receipt);assert.equal(f.store.readSpotlightCount('c','encounter','pc').count,1);assert.equal(draws,2);assert.equal(f.store.inspectEncounterNpc('c','scene','a',f.options).hp.current,1);
});
