import {createPrivatePlanner} from '../../src/v2/private-planner.js';
import test from 'node:test';import assert from 'node:assert/strict';
import {openSceneStore} from '../../src/v2/scene-store.js';import {openKnowledgeStore} from '../../src/v2/knowledge-store.js';import {openSourceRegistry} from '../../src/v2/source-registry.js';import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';import {createWorldKnowledgeAuthority} from '../../src/v2/world-knowledge.js';import {createKnowledgeAuthority} from '../../src/v2/knowledge-authority.js';import {createKernel,createMemoryJournal,TOOL_NAMES} from '../../src/v2/kernel.js';
function fixture(t){
 const scenes=openSceneStore(),store=openKnowledgeStore(),registry=openSourceRegistry();t.after(()=>{store.close();registry.close();scenes.close();});
 const actors=[{id:'a',name:'Ilex',kind:'npc',controllerUserId:null},{id:'b',name:'Nera',kind:'npc',controllerUserId:null},{id:'pc',name:'Mira',kind:'pc',ownerUserId:'u',controllerUserId:'u',controlRole:'owner'},{id:'proxy',name:'Proxy',kind:'npc',controllerUserId:'v',controlRole:'proxy',proxyAuthorized:true,delegationRef:'proxy-grant'}];
 scenes.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'opening',records:[{kind:'session',data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',data:{id:'s',campaignId:'c',sessionId:'session',status:'active',participants:[{actorId:'pc',userId:'u',presence:'present'},{actorId:'proxy',userId:'v',presence:'present'}]}},...actors.map(a=>({kind:'actor',data:{...a,campaignId:'c',sceneId:'s',status:'active'}}))].map(r=>({...r,expectedRevision:null}))},{check(){}});
 const authority=createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),frame=authority.issueWorldFrame({campaignId:'c',sceneId:'s'}),source=authority.authenticate(frame);let complete=true;
 const readScope=()=>({campaignId:'c',sceneId:'s',revision:'native-identities-1',complete,entities:[...actors.map(a=>{const r=scenes.readers.readActor('c',a.id);return {...r,type:r.id==='proxy'?'proxy':r.kind};}),{id:'s',type:'location',name:'Night station',status:'active'},{id:'canon:archivist',type:'protected',name:'The Archivist',status:'reserved'}]});
 let world=createWorldKnowledgeAuthority({store,sourceAuthority:authority,readScope});
 const input=(kind,key,subject_ref,attributes,claim='An ordinary detail.')=>({source_ref:source.id,kind,subject_ref,claim,record:{key,attributes}});
 const kernel=createKernel({authority,journal:createMemoryJournal(),knowledge:{propose:(...args)=>world.propose(...args)},context:{read:(...args)=>world.inspect(...args),page:(...args)=>world.page(...args)}}),tools=kernel.bind(kernel.intake(frame));
 return {scenes,store,authority,source,tools,input,readScope,get world(){return world;},set complete(v){complete=v;},wrapStore(over){world=createWorldKnowledgeAuthority({store:{...store,...over},sourceAuthority:authority,readScope});},editActor(id,patch){const {revision,controlRevision,...data}=scenes.readers.readActor('c',id);scenes.commitSnapshot({campaignId:'c',principal:'native-control',sourceRef:'control:'+id+':'+revision,records:[{kind:'actor',expectedRevision:Number(revision),data:{...data,...patch}}]},{check(){}});}};
}
test('same generic capability independently persists ordinary identities without spawning actors or granting disclosure',t=>{
 const f=fixture(t),input=f.input('identity','nessa','npc:nessa',{type:'npc',name:'Nessa',parent_ref:'s'},'Nessa keeps the night counter.'),r=f.tools.knowledge_propose(input);
 assert.equal(r.status,'established');assert.deepEqual(Object.keys(f.tools),TOOL_NAMES);assert.equal(r.effects_committed,false);assert.equal(r.publication_authority,false);assert.deepEqual(f.tools.knowledge_propose(input),r);
 const row=f.store.metadata('c',r.knowledge_ref);assert.equal(row.kind,'identity');assert.equal(row.persistence,'provisional');assert.equal(row.promotionAuthority,false);assert.equal(row.worldAuthority,'independent_gm');assert.equal(row.mechanicalAuthority,false);assert.equal(row.canonAuthority,false);assert.deepEqual(row.knownBy,[]);assert.equal(f.world.validate(row),true);assert.equal(f.scenes.readers.readActor('c','npc:nessa'),null);assert.deepEqual(f.store.candidateRefs('c','s'),[]);
 const read=f.tools.context_read({topic:'knowledge',focus:r.knowledge_ref});assert.equal(read.text,input.claim);assert.equal(read.attributes.name,'Nessa');assert.equal(read.visibility,'gm_private');
});
test('ordinary identity creation rejects protected names, PC aliases, existing identities and unknown geography',t=>{
 const f=fixture(t);for(const [ref,name,parent]of [['npc:fake','Mira','s'],['npc:fake','  THE ARCHIVIST  ','s'],['a','Other','s'],['npc:fake','Other','unknown']])assert.throws(()=>f.world.propose(f.source,f.input('identity',ref,ref,{type:'npc',name,parent_ref:parent})),/identity|parent|collision/);
 const own=f.world.propose(f.source,f.input('identity','new-vendor','npc:nessa',{type:'npc',name:'Nessa',parent_ref:'s'}));assert.throws(()=>f.world.propose(f.source,f.input('identity','duplicate-name','npc:other',{type:'npc',name:'nessa',parent_ref:'s'})),/identity/);assert.throws(()=>f.world.propose(f.source,f.input('identity','duplicate-key','npc:nessa',{type:'npc',name:'Another','parent_ref':'s'})),/identity/);assert.equal(f.store.worldRecordRefs('c').length,1);assert.equal(f.world.validate(f.store.metadata('c',own.knowledge_ref)),true);
});
test('relationships are directional independent NPC world data, not reciprocal consent or a rules workflow',t=>{
 const f=fixture(t),r=f.tools.knowledge_propose(f.input('relationship','ilex-nera','a',{target_ref:'b',type:'ally'},'Ilex decides to cooperate with Nera.'));
 assert.equal(r.status,'established');const row=f.store.metadata('c',r.knowledge_ref);assert.deepEqual(row.knownBy,[]);assert.equal(row.actorKnowledgeAuthority,false);assert.equal(f.world.knownOrigin(row,'a'),false);assert.equal(f.world.knownOrigin(row,'b'),false);assert.deepEqual(row.attributes,{target_ref:'b',type:'ally'});assert.equal(row.consentAuthority,false);assert.equal(f.store.worldRecordRefs('c').length,1);
 for(const [subject,target]of [['pc','a'],['proxy','a'],['a','pc'],['a','proxy'],['a','a']])assert.throws(()=>f.world.propose(f.source,f.input('relationship',subject+'-'+target,subject,{target_ref:target,type:'ally'})),/independent NPC relationship/);assert.equal(f.store.worldRecordRefs('c').length,1);
 const proposal={source_ref:f.source.id,actor_ref:'a',action:{kind:'npc.alliance.adjudicate',parameters:{}}};assert.equal(f.tools.action_propose(proposal).code,'actor_not_controlled');
});
test('versioned correction and retraction preserve original relationship history without truth or scope promotion',t=>{
 const f=fixture(t),first=f.input('relationship','ilex-nera','a',{target_ref:'b',type:'ally'},'Ilex cooperates.'),a=f.world.propose(f.source,first),next={...first,claim:'Ilex withdraws cooperation.',record:{...first.record,expected_revision:'1',attributes:{target_ref:'b',type:'rival'}}},b=f.world.propose(f.source,next);
 assert.equal(b.revision,'2');assert.equal(f.store.history('c',a.knowledge_ref)[0].body,'Ilex cooperates.');assert.deepEqual(f.world.propose(f.source,first),a);assert.equal(f.store.metadata('c',a.knowledge_ref).revision,'2');
 assert.throws(()=>f.world.propose(f.source,{...next,claim:'A stale rewrite.'}),/revision conflict/);
 const retracted=f.world.propose(f.source,{...next,record:{...next.record,expected_revision:'2',status:'retracted'}});assert.equal(retracted.status,'retracted');assert.equal(f.store.history('c',a.knowledge_ref).length,3);assert.equal(f.world.validate(f.store.metadata('c',a.knowledge_ref)),true);assert.throws(()=>f.world.propose(f.source,{...next,record:{...next.record,expected_revision:'3'}}),/Retraction/);
});
test('unproven beliefs, canon, mechanics fields and player-facing authoring are refused',t=>{
 const f=fixture(t),input=f.input('goal','ilex-goal','a',{},'Ilex wants the station to survive.');assert.equal(f.tools.knowledge_propose(input).status,'established');
 for(const kind of ['belief','fact','canon_proposal','testimony'])assert.throws(()=>f.world.propose(f.source,{...input,kind}),/separate evidence/);
 for(const attributes of [{hp:3},{visibility:'public'},{knownBy:['pc']}])assert.throws(()=>f.world.propose(f.source,{...input,record:{key:'illegal',attributes}}),/Ordinary observation|Closed/);
 const player=createKnowledgeAuthority({store:f.store,sourceAuthority:{revalidate:()=>true},readEvidence:()=>null});assert.equal(player.propose({...f.source,principal:'u',actors:['pc'],recipients:['u']},input).code,'independent_world_author_required');assert.throws(()=>f.world.propose({...f.source,principal:'u',actors:['pc'],recipients:['u']},input),/Independent private world author/);
 f.complete=false;assert.throws(()=>f.world.propose(f.source,f.input('observation','new','s',{})),/Complete native/);
});
test('actor control change at final knowledge commit rolls back the record and evidence alone is not truth',t=>{
 const f=fixture(t),append=f.store.append;let checks=0;f.wrapStore({append(input,{check}){return append(input,{check(){if(++checks===2)f.editActor('a',{controllerUserId:'v',controlRole:'proxy',proxyAuthorized:true,delegationRef:'grant'});check();}});}});
 const input=f.input('relationship','race','a',{target_ref:'b',type:'ally'});assert.throws(()=>f.world.propose(f.source,input),/changed/);assert.deepEqual(f.store.worldRecordRefs('c'),[]);
 f.wrapStore({});assert.throws(()=>f.world.propose(f.source,input),/independent NPC relationship/);f.editActor('a',{controllerUserId:null,controlRole:null,proxyAuthorized:false,delegationRef:null});assert.equal(f.world.propose(f.source,input).status,'established');assert.equal(f.store.worldRecordRefs('c').length,1);
});

test('private world records do not become NPC knowledge merely because the GM authored a goal or relationship',async t=>{
 const {createNpcPrivateContext}=await import('../../src/v2/npc-private-context.js');const f=fixture(t),r=f.world.propose(f.source,f.input('goal','hidden-goal','a',{},'A private GM seed, not yet actor-known.'));
 const context=createNpcPrivateContext({sourceAuthority:f.authority,records:{...f.store,validateNpcOrigin:f.world.knownOrigin},readActor:f.scenes.readers.readActor}),grant=context.issue(f.source,[r.knowledge_ref],{actorId:'a'});assert.deepEqual(context.inspect(grant).records,[]);assert.deepEqual(f.store.npcKnownRefs('c','s','a'),[]);
 for(const subject of ['pc','proxy'])assert.throws(()=>f.world.propose(f.source,f.input('observation','invent-'+subject,subject,{},'Invented PC or proxy action.')),/Ordinary observation/);
});

test('private GM authors ordinary persistent records through the same bounded four-tool provider session',async t=>{
 const f=fixture(t),packets=[],planner=createPrivatePlanner({sourceAuthority:f.authority,authorize:source=>({sourceRef:source.id,sourceRevision:source.revision,principal:source.principal,campaignId:source.campaign,sceneId:source.scene,revision:'1',recordRefs:[],purpose:'independent_development'}),records:f.store,provider:{generate:async request=>{
  packets.push(request);assert.equal(request.context.visibility,'gm_private');assert.deepEqual(request.tools.map(t=>t.name),TOOL_NAMES);
  if(packets.length===1)return {toolCalls:[{id:'index',name:'context_read',arguments:{topic:'knowledge',focus:'world:index'}}]};
  if(packets.length===2){assert.ok(request.history[0].toolResults[0].result.entities.some(e=>e.id==='pc'));return {toolCalls:[{id:'identity',name:'knowledge_propose',arguments:f.input('identity','vendor','npc:nessa',{type:'npc',name:'Nessa',parent_ref:'s'},'Nessa runs the night counter.')},{id:'attitude',name:'knowledge_propose',arguments:f.input('relationship','ilex-nera','a',{target_ref:'b',type:'ally'},'Ilex intends cooperation.')} ]};}
  assert.ok(request.history[1].toolResults.every(r=>r.result.status==='established'));return {text:'Nessa may offer shelter; Ilex intends to cooperate. No PC response has occurred.'};
 }}});
 const handle=await planner.plan(f.source,{capabilities:f.tools}),plan=planner.inspect(handle);assert.equal(plan.metrics.modelCalls,3);assert.equal(plan.metrics.toolCalls,3);assert.equal(plan.publicationAuthority,false);assert.equal(plan.executionAuthority,false);assert.equal(f.store.worldRecordRefs('c').length,2);assert.deepEqual(f.store.candidateRefs('c','s'),[]);assert.equal(f.scenes.readers.readActor('c','npc:nessa'),null);
});
test('writer failure preserves legitimate private world commits without repeating them or granting audience knowledge',async t=>{
 const f=fixture(t);let calls=0;const input=f.input('identity','vendor','npc:nessa',{type:'npc',name:'Nessa',parent_ref:'s'}),planner=createPrivatePlanner({sourceAuthority:f.authority,authorize:source=>({sourceRef:source.id,sourceRevision:source.revision,principal:source.principal,campaignId:source.campaign,sceneId:source.scene,revision:'1',recordRefs:[],purpose:'independent_development'}),records:f.store,provider:{generate:async()=>{if(++calls===1)return {toolCalls:[{id:'identity',name:'knowledge_propose',arguments:input}]};throw new Error('Provider failure');}}});
 await assert.rejects(()=>planner.plan(f.source,{capabilities:f.tools}),/private_planning_failed/);assert.equal(calls,2);assert.equal(f.store.worldRecordRefs('c').length,1);const row=f.store.metadata('c',f.store.worldRecordRefs('c')[0]);assert.equal(row.revision,'1');assert.equal(f.world.propose(f.source,input).revision,'1');assert.equal(f.store.history('c',row.id).length,1);assert.deepEqual(f.store.candidateRefs('c','s'),[]);
});

test('world index pages stay bounded and cursors bind issuer, source and the exact native catalog snapshot',t=>{
 const f=fixture(t),entries=Array.from({length:140},(_,i)=>({id:'place:'+i,type:'location',name:'Place '+i,status:'active'}));let revision='1';
 const readScope=source=>({campaignId:source.campaign,sceneId:source.scene,revision,complete:true,entities:entries}),world=createWorldKnowledgeAuthority({store:f.store,sourceAuthority:f.authority,readScope}),kernel=createKernel({authority:f.authority,journal:createMemoryJournal(),context:{read:world.inspect,page:world.page}}),frame=f.authority.issueWorldFrame({campaignId:'c',sceneId:'s'}),tools=kernel.bind(kernel.intake(frame)),first=tools.context_read({topic:'knowledge',focus:'world:index'});
 assert.equal(first.entities.length,64);assert.equal(first.total,140);assert.ok(first.next_cursor);assert.equal(JSON.stringify(first).includes('controlRevision'),false);const seen=new Set(first.entities.map(e=>e.id));let current=first;
 while(current.next_cursor){current=tools.context_read({topic:'knowledge',focus:'world:index',cursor:current.next_cursor});assert.ok(current.entities.length<=64);for(const entity of current.entities){assert.equal(seen.has(entity.id),false);seen.add(entity.id);}}assert.equal(seen.size,140);assert.deepEqual(f.store.worldRecordRefs('c'),[]);
 const other=createWorldKnowledgeAuthority({store:f.store,sourceAuthority:f.authority,readScope});assert.throws(()=>other.page(f.source,{focus:'world:index',cursor:first.next_cursor}),/unavailable/);assert.equal(tools.context_read({topic:'knowledge',focus:'world:index',cursor:'forged'}).code,'context_not_available');revision='2';assert.equal(tools.context_read({topic:'knowledge',focus:'world:index',cursor:first.next_cursor}).code,'context_not_available');assert.equal(tools.context_read({topic:'knowledge',focus:'world:index'}).entities.length,64);
});

test('an explicitly actor-owned goal is known only as the independent subject NPC motivation',async t=>{
 const {createNpcPrivateContext}=await import('../../src/v2/npc-private-context.js');const f=fixture(t);
 const result=f.world.propose(f.source,f.input('goal','owned-goal','a',{actor_owned:true},'Ilex wants to protect the depot.'));
 const row=f.store.metadata('c',result.knowledge_ref);assert.deepEqual(row.knownBy,['a']);assert.equal(row.visibility,'gm');assert.equal(row.actorKnowledgeAuthority,false);assert.equal(row.mechanicalAuthority,false);assert.equal(row.canonAuthority,false);
 assert.equal(f.world.knownOrigin(row,'a'),true);assert.equal(f.world.knownOrigin(row,'b'),false);
 assert.equal(f.world.knownOrigin({...row,knownBy:['a','b']},'a'),false);
 assert.equal(f.world.knownOrigin({...row,status:'retracted'},'a'),false);
 const context=createNpcPrivateContext({sourceAuthority:f.authority,records:{...f.store,validateNpcOrigin:f.world.knownOrigin,describeNpcOrigin:()=>({kind:'gm_authored_goal'})},readActor:f.scenes.readers.readActor});
 const a=context.inspect(context.issue(f.source,[row.id],{actorId:'a'}));assert.equal(a.records[0].kind,'goal');assert.equal(a.records[0].text,'Ilex wants to protect the depot.');assert.deepEqual(context.inspect(context.issue(f.source,[row.id],{actorId:'b'})).records,[]);
 assert.deepEqual(f.store.candidateRefs('c','s'),[]);assert.deepEqual(f.store.npcKnownRefs('c','s','a'),[row.id]);
 for(const subject of ['pc','proxy'])assert.throws(()=>f.world.propose(f.source,f.input('goal','forged-'+subject,subject,{actor_owned:true})),/independent NPC goal/);
 assert.throws(()=>f.world.propose(f.source,f.input('goal','false-goal','a',{actor_owned:false})),/independent NPC goal/);
});

test('ordinary private world records reject model-supplied evidence references while native source binding remains sufficient',t=>{
 const f=fixture(t),input=f.input('goal','native-evidence','a',{actor_owned:true},'Ilex wants to protect the station.');
 assert.equal(f.tools.knowledge_propose({...input,evidence_refs:['knowledge-proposal:invented']}).code,'knowledge_proposal_failed');
 assert.deepEqual(f.store.worldRecordRefs('c'),[]);
 assert.equal(f.tools.knowledge_propose(input).status,'established');
 assert.equal(f.store.worldRecordRefs('c').length,1);
});
test('independent finite exchange lots are immutable, private and retractable',t=>{
 const f=fixture(t),lot={kind:'award',item:null,quantity:0,handfuls:2,subject:'Recovered journal',claims:1,actor_ref:'pc'};
 const input=f.input('observation','journal-reward','a',{exchange_lot:lot},'Ilex has offered two handfuls for the journal.');
 const r=f.world.propose(f.source,input),row=f.store.metadata('c',r.knowledge_ref);
 assert.equal(r.status,'established');assert.deepEqual(f.world.propose(f.source,input),r);
 assert.equal(row.mechanicalAuthority,false);assert.deepEqual(row.knownBy,[]);assert.equal(row.visibility,'gm');
 assert.throws(()=>f.world.propose(f.source,{...input,record:{...input.record,expected_revision:'1',attributes:{exchange_lot:{...lot,claims:2}}}}),/immutable/);
 assert.throws(()=>f.world.propose(f.source,{...input,record:{...input.record,expected_revision:'1',attributes:{}}}),/Ordinary observation/);
 assert.throws(()=>f.world.propose(f.source,f.input('observation','forged','proxy',{exchange_lot:lot})),/immutable|Ordinary observation/);
 assert.throws(()=>f.world.propose(f.source,f.input('observation','bad-recipient','a',{exchange_lot:{...lot,actor_ref:'proxy'}})),/immutable/);
 const revoked=f.world.propose(f.source,{...input,record:{...input.record,expected_revision:'1',status:'retracted'}});
 assert.equal(revoked.status,'retracted');
 assert.throws(()=>f.world.propose(f.source,{...input,record:{...input.record,expected_revision:'2'}}),/immutable|Retraction/);
});
