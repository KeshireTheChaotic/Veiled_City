import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {openKnowledgeStore} from '../../src/v2/knowledge-store.js';
import {createWorldKnowledgeAuthority} from '../../src/v2/world-knowledge.js';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
import {createLegacySpellcastConditionModifiers} from '../../src/v2/rules/spellcast-condition-modifiers.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
async function fixture(t,{profileRef='adversary:static-wraith',range='Close',two=false}={}){
 let world,source,store,transform=v=>v;t.after(()=>store?.close());
 const others=[{actorId:'relay',profileRef:'adversary:choir-relay'},...(two?[{actorId:'relay2',profileRef:'adversary:choir-relay'}]:[])];
 const f=await nativeFeatureUseFixture(t,{profileRef,additionalNpcs:others,pairwiseRanges:range?others.map(n=>({first:'npc',second:n.actorId,band:range})):[],readWorldSnapshot:()=>transform(world.snapshot(source))});
 store=openKnowledgeStore(join(f.f.directory,'world.sqlite'));
 const readScope=()=>({campaignId:'c',sceneId:'s',revision:'catalog1',complete:true,entities:[{id:'pc',type:'pc',name:'Mira',status:'active'},...['npc',...others.map(n=>n.actorId)].map(id=>({id,type:'npc',name:id,status:'active',controllerUserId:null}))]});
 function compose(){const authority=f.options.gmSourceAuthority;source=authority.authenticate(authority.issueWorldFrame({campaignId:'c',sceneId:'s'}));world=createWorldKnowledgeAuthority({store,sourceAuthority:authority,readScope});}
 compose();
 const compiler=()=>createFeaturePreparation({actionStore:f.rules,modifiers:createLegacySpellcastConditionModifiers({repository:f.conditions,catalog:f.catalog,adjudications:f.adjudications,sourceAuthority:f.options.sourceAuthority,readActorSnapshot:f.options.readActorSnapshot}),...f.options});
 const parameters={...f.locator,target_ref:f.rules.describeTargets(f.source,f.options).targets[0].target_ref};
 function relation(from,to,{type='ally',revision,status}={}){return world.propose(source,{source_ref:source.id,kind:'relationship',subject_ref:from,claim:from+' regards '+to+' as '+type,record:{key:from+':'+to,attributes:{target_ref:to,type},...(revision?{expected_revision:revision}:{}),...(status?{status}:{})}});}
 return {f,store,compiler,parameters,relation,compose,snapshot:candidate=>world.snapshot(candidate??source),base:f.catalog.findAdversary(profileRef).template.difficulty,setSnapshotTransform:fn=>{transform=fn;}};
}
test('ordinary reciprocal world relationships plus pairwise Close grant a nonstacking native modifier, never actor knowledge',async t=>{
 const x=await fixture(t,{two:true}),{f}=x,c=x.compiler(),files=['actions.sqlite','world.sqlite'],before=files.map(n=>readFileSync(join(f.f.directory,n)));
 assert.equal(c.preview(f.source,'pc',x.parameters).adjudication.difficulty,x.base);assert.deepEqual(files.map(n=>readFileSync(join(f.f.directory,n))),before);
 x.relation('npc','relay');assert.equal(c.preview(f.source,'pc',x.parameters).adjudication.difficulty,x.base);
 x.relation('relay','npc');x.relation('npc','relay2');x.relation('relay2','npc');assert.throws(()=>x.snapshot(f.source));assert.equal(x.snapshot().records.some(r=>Object.hasOwn(r,'text')||Object.hasOwn(r,'body')),false);
 const p=c.preview(f.source,'pc',x.parameters);assert.equal(p.adjudication.difficulty,x.base+1);assert.deepEqual(p.localMeshDefense.contributors,['relay','relay2']);assert.equal(p.localMeshDefense.bonus,1);
 for(const ref of x.store.worldRecordRefs('c')){const row=x.store.metadata('c',ref);assert.deepEqual(row.knownBy,[]);assert.equal(row.mechanicalAuthority,false);assert.equal(row.consentAuthority,false);assert.equal(row.publicationAuthority,false);}
 const prepared=c.prepare(f.source,'pc',x.parameters),request=f.rules.rolls.readRequest('c',prepared.requestRef);await f.publish(request);assert.match(f.f.sent.at(-1).content,new RegExp('Difficulty '+(x.base+1)));assert.equal(JSON.stringify(f.f.sent.at(-1)).includes('world-authorship'),false);
 x.relation('relay','npc',{revision:'1',status:'retracted'});x.relation('relay2','npc',{revision:'1',type:'contact'});
 assert.throws(()=>f.rules.inspectFeatureUseBinding('c',request.id,f.options));let draws=0;assert.throws(()=>f.rules.rolls.generateOwnerRoll('c',request.id,{interactionId:'world-changed',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){draws++;return 8;}}));assert.equal(draws,0);
 f.restart();x.compose();assert.throws(()=>f.rules.inspectFeatureUseBinding('c',request.id,f.options));const next=x.compiler().preview(f.source,'pc',x.parameters);assert.equal(next.adjudication.difficulty,x.base);assert.notEqual(next.adjudication.id,p.adjudication.id);assert.equal(f.rules.readFeatureUseClaim('c',request.id),null);
});
test('mutual allies outside Close do not receive Local Mesh and absent pairwise range is held',async t=>{
 for(const range of ['Far',null]){const x=await fixture(t,{range});x.relation('npc','relay');x.relation('relay','npc');if(range)assert.equal(x.compiler().preview(x.f.source,'pc',x.parameters).adjudication.difficulty,x.base);else assert.throws(()=>x.compiler().preview(x.f.source,'pc',x.parameters));}
});
test('a Relay does not buff itself and a defeated other Relay does not supply the aura',async t=>{
 const x=await fixture(t,{profileRef:'adversary:choir-relay'}),{f}=x;assert.equal(x.compiler().preview(f.source,'pc',x.parameters).adjudication.difficulty,x.base);
 x.relation('npc','relay');x.relation('relay','npc');assert.equal(x.compiler().preview(f.source,'pc',x.parameters).adjudication.difficulty,x.base+1);
 const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'));try{const row=db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign='c' AND json_extract(data,'$.kind')='native_npc_resources' AND json_extract(data,'$.actorId')='relay'").get(),data=JSON.parse(row.data);data.hp.current=0;data.revision++;db.prepare("UPDATE vk3_action_events SET data=? WHERE campaign='c' AND source=?").run(JSON.stringify(data),row.source);}finally{db.close();}
 assert.equal(x.compiler().preview(f.source,'pc',x.parameters).adjudication.difficulty,x.base);
});
test('Signal preparation requires complete native world evidence; model suggestions and PC endpoints cannot stand in for it',async t=>{
 const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:static-wraith'}),modifiers=createLegacySpellcastConditionModifiers({repository:f.conditions,catalog:f.catalog,adjudications:f.adjudications,sourceAuthority:f.options.sourceAuthority,readActorSnapshot:f.options.readActorSnapshot}),c=createFeaturePreparation({actionStore:f.rules,modifiers,...f.options}),p={...f.locator,target_ref:f.rules.describeTargets(f.source,f.options).targets[0].target_ref};
 assert.throws(()=>c.preview(f.source,'pc',p),/world and encounter inputs/);
 const x=await fixture(t);assert.throws(()=>x.relation('pc','relay'));assert.throws(()=>x.relation('relay','pc'));
 x.store.propose({id:'model-suggestion',campaignId:'c',kind:'knowledge_proposal',claim:'They are allies',subjectRef:'npc'});assert.equal(x.snapshot().records.length,0);assert.equal(x.compiler().preview(x.f.source,'pc',x.parameters).adjudication.difficulty,x.base);
});

test('a complete world adapter cannot omit or mislabel a currently independent encounter NPC',async t=>{
 const x=await fixture(t);x.relation('npc','relay');x.relation('relay','npc');
 for(const transform of [w=>({...w,entities:w.entities.filter(e=>e.id!=='relay')}),w=>({...w,entities:w.entities.map(e=>e.id==='relay'?{...e,humanControlled:true}:e)}),w=>({...w,complete:false})]){x.setSnapshotTransform(transform);assert.throws(()=>x.compiler().preview(x.f.source,'pc',x.parameters));}
 x.f.f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'unbound',records:[{kind:'actor',expectedRevision:null,data:{id:'unbound',name:'Unbound Relay',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}]},{check(){}});
 x.setSnapshotTransform(w=>({...w,entities:[...w.entities,{id:'unbound',type:'npc',status:'active',humanControlled:false}]}));assert.throws(()=>x.compiler().preview(x.f.source,'pc',x.parameters),/encounter binding/);
});
