import {mockSemanticProvider,claim,narrative} from './helpers/mock-semantic-provider.mjs';
const createModelGateway=opts=>native_createModelGateway({...opts,provider:mockSemanticProvider(opts.provider)});
import test from 'node:test';
import assert from 'node:assert/strict';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {openKnowledgeStore} from '../../src/v2/knowledge-store.js';
import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';
import {createKnowledgeAuthority} from '../../src/v2/knowledge-authority.js';
import {createKernel,createMemoryJournal} from '../../src/v2/kernel.js';
import {createPrivatePlanner} from '../../src/v2/private-planner.js';
import {createContextAuthority} from '../../src/v2/context-authority.js';
import {createModelGateway as native_createModelGateway} from '../../src/v2/model-gateway.js';
function fixture(t){
 const scenes=openSceneStore(),registry=openSourceRegistry(),store=openKnowledgeStore();t.after(()=>{store.close();registry.close();scenes.close();});
 scenes.commitSnapshot({campaignId:'c',principal:'native-session',sourceRef:'opening',records:[{kind:'session',expectedRevision:null,data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',expectedRevision:null,data:{id:'scene',campaignId:'c',sessionId:'session',status:'active',participants:[]}}]},{check(){}});
 const authority=createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),frame=authority.issueWorldFrame({campaignId:'c',sceneId:'scene'}),source=authority.authenticate(frame);return {scenes,registry,store,authority,frame,source};
}
test('empty-scene world frame uses actual generic knowledge persistence without assertion-to-truth promotion',t=>{
 const f=fixture(t),knowledge=createKnowledgeAuthority({store:f.store,sourceAuthority:f.authority,readEvidence:()=>null}),kernel=createKernel({authority:f.authority,journal:createMemoryJournal(),knowledge}),tools=kernel.bind(kernel.intake(f.frame));
 const input={source_ref:f.source.id,kind:'identity',subject_ref:'vendor',claim:'Nessa runs a nearby night counter.'},result=tools.knowledge_propose(input);
 assert.equal(result.status,'proposed');assert.deepEqual(tools.knowledge_propose(input),result);const proposal=f.store.proposal('c',result.proposal_ref);assert.equal(proposal.sourceRef,f.source.id);assert.equal(proposal.sourceRevision,f.source.revision);assert.equal(proposal.principal,f.source.principal);assert.equal(proposal.authorship,'model_proposal');assert.equal(proposal.effectsCommitted,false);assert.equal(proposal.visibility,'gm');assert.equal(f.store.metadata('c','vendor'),null);assert.deepEqual(f.store.candidateRefs('c','scene'),[]);assert.deepEqual(f.scenes.sceneNpcRefs('c','scene'),[]);
 assert.equal(tools.knowledge_propose({...input,kind:'canon_proposal'}).code,'explicit_private_owner_request_required');assert.equal(tools.knowledge_propose({...input,principal:'human-gm'}).code,'invalid_knowledge_proposal');assert.throws(()=>knowledge.establish('c',result.proposal_ref),/Verified native knowledge evidence/);
});
test('world planning uses explicit private sources and cannot enter the audience inference path',async t=>{
 const f=fixture(t);f.store.append({campaignId:'c',id:'private-seed',expectedRevision:null,evidenceRef:'native-seed',metadata:{kind:'observation',status:'active',scope:'scene',sceneId:'scene',visibility:'gm',disclosure:'private',recipientIds:[],knownBy:[],sourceRefs:[]},body:'GM_ONLY_CAUSE_CANARY'});
 const packets=[],planner=createPrivatePlanner({sourceAuthority:f.authority,authorize:s=>({sourceRef:s.id,sourceRevision:s.revision,principal:s.principal,campaignId:s.campaign,sceneId:s.scene,revision:'1',recordRefs:['private-seed'],purpose:'independent_development'}),records:f.store,provider:{generate:async p=>{packets.push(p);return {text:'An ordinary street vendor could offer shelter from the rain.'};}}});
 const plan=await planner.plan(f.source);assert.equal(packets.length,1);assert.equal(packets[0].context.visibility,'gm_private');assert.equal(packets[0].context.records[0].text,'GM_ONLY_CAUSE_CANARY');assert.equal(packets[0].context.utterance,'Native GM world authorship in the current scene.');assert.equal(planner.inspect(plan).executionAuthority,false);assert.equal(planner.inspect(plan).publicationAuthority,false);
 const context=createContextAuthority({sourceAuthority:f.authority,records:f.store,readActor:f.scenes.readers.readActor}),grant=context.issue(f.source,[]);let publicCalls=0;
 const gateway=createModelGateway({contextAuthority:context,provider:{generate:async()=>{publicCalls++;return {text:'Forbidden'};}}});await assert.rejects(()=>gateway.generate(grant),/private_context_is_not_audience_context/);assert.equal(publicCalls,0);assert.deepEqual(f.store.candidateRefs('c','scene'),[]);
});
