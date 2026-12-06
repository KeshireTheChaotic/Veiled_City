import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {normalizeEntityKey} from '../../src/kernel/entity-key.js';
import {openNativeCampaignRepository} from '../../src/v2/native-campaign-repository.js';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openKnowledgeStore} from '../../src/v2/knowledge-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';
import {createWorldIdentityScope} from '../../src/v2/world-identity-scope.js';
import {createWorldKnowledgeAuthority} from '../../src/v2/world-knowledge.js';
import {createContextAuthority} from '../../src/v2/context-authority.js';
const sources=[['faction','FACTIONS/factions.json'],['npc','NPCS/npcs.json'],['location','LOCATIONS/locations.json']].map(([kind,path])=>({kind,rows:JSON.parse(readFileSync(new URL('../../../content/GM_PRIVATE/'+path,import.meta.url),'utf8'))}));
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'nc5-authored-world-')),path=join(dir,'campaign.sqlite');
 let repo=openNativeCampaignRepository(path,{campaignId:'c'});
 repo.initializeCampaign({campaignId:'c',gmRoleId:'gm',veilExposure:0},{check(){}});
 const scenes=openSceneStore(),store=openKnowledgeStore(),registry=openSourceRegistry();
 t.after(()=>{repo.close();scenes.close();store.close();registry.close();rmSync(dir,{recursive:true,force:true});});
 scenes.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'opening',records:[{kind:'session',expectedRevision:null,data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',expectedRevision:null,data:{id:'s',campaignId:'c',sessionId:'session',status:'active',participants:[]}}]},{check(){}});
 const authority=createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),source=authority.authenticate(authority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const scope=()=>createWorldIdentityScope({sceneStore:scenes,repository:repo});
 return {get repo(){return repo;},scenes,store,authority,source,scope,world:()=>createWorldKnowledgeAuthority({store,sourceAuthority:authority,readScope:scope()}),restart(){repo.close();repo=openNativeCampaignRepository(path,{campaignId:'c'});}};
}
test('fresh native repository reserves every authored faction, NPC and location; no dossier body leaves the reservation interface',t=>{
 const f=fixture(t),rows=f.repo.readWorldIdentityReservations('c'),expected=sources.flatMap(({kind,rows})=>rows.map(r=>({kind,key:kind+':'+normalizeEntityKey(r.name),name:r.name})));
 assert.deepEqual(rows,expected);
 assert.equal(rows.length,53);
 for(const r of rows)assert.equal(f.repo.hasProtectedWorldName('c',r.name),true);
 // Check prose-only exact phrase in each authored category without printing private text.
 for(const {kind,rows} of sources){
  const term=rows.flatMap(r=>typeof r.secret==='string'?r.secret.match(/[A-Za-z]+(?: [A-Za-z]+){3,5}/g)??[]:[]).find(v=>!expected.some(e=>e.name.toLowerCase().includes(v.toLowerCase())));
  assert.ok(term,'source has a protected prose phrase: '+kind);
  assert.equal(f.repo.hasProtectedWorldName('c',term),true,'prose collision protected: '+kind);
 }
 assert.throws(()=>f.repo.readWorldIdentityReservations('other'),/scope/);
 assert.throws(()=>f.repo.hasProtectedWorldName('other','anything'),/scope/);
 const tracks=f.repo.readWorldPressureTracks('c');assert.ok(tracks.length>0);
 assert.ok(tracks.every(v=>v.key.startsWith('faction:')&&v.initial===0));
 f.restart();assert.deepEqual(f.repo.readWorldIdentityReservations('c'),rows);assert.deepEqual(f.repo.readWorldPressureTracks('c'),tracks);
});
test('native private world author cannot duplicate authored NPC/location names or use protected location as movement authority',t=>{
 const f=fixture(t),world=f.world(),rows=f.repo.readWorldIdentityReservations('c');
 const propose=(name,type='npc',parent='s',key='new')=>world.propose(f.source,{source_ref:f.source.id,kind:'identity',subject_ref:'new:'+key,claim:'An ordinary local detail.',record:{key,attributes:{type,name,parent_ref:parent}}});
 for(const r of rows.filter(r=>r.kind!=='faction')){
  assert.throws(()=>propose(r.name.toUpperCase(),r.kind),/protected collision/);
 }
 const location=rows.find(r=>r.kind==='location');
 assert.throws(()=>propose('Synthetic New Vendor','npc',location.key),/existing parent/);
 assert.deepEqual(f.store.worldRecordRefs('c'),[]);
 assert.deepEqual(f.scenes.sceneNpcRefs('c','s'),[]);
 const snapshot=world.snapshot(f.source);
 for(const r of rows)assert.ok(snapshot.entities.some(e=>e.id===r.key&&e.type==='protected'&&e.status==='reserved'&&!Object.hasOwn(e,'name')));
 const page=world.page(f.source,{focus:'world:index'});assert.equal(page.visibility,'gm_private');assert.equal(page.publication_authority,false);
 assert.equal(f.store.candidateRefs('c','s').length,0);
 const accepted=propose('Synthetic New Vendor');assert.equal(accepted.status,'established');
 assert.deepEqual(f.store.candidateRefs('c','s'),[]);
 assert.equal(f.scenes.readers.readActor('c','new:new'),null);
 f.restart();assert.throws(()=>f.world().propose(f.source,{source_ref:f.source.id,kind:'identity',subject_ref:'again',claim:'An ordinary local detail.',record:{key:'again',attributes:{type:'location',name:location.name,parent_ref:'s'}}}),/protected collision/);
});
