import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
for(const entry of [
 {name:'current target condition proof',weapon:'Arc Wand',trait:'Presence',cost:2,order:['pc2','npc','pc3']}
])test('NC6 variable '+entry.name,async t=>{
 const pc=(id,user,evasion)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id==='pc2'?'First figure':'Second figure',data:{level:2,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion,thresholds:{major:8,severe:16}}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2',12),extraPcs:[pc('pc3','u3',17)],currentConditions:true,stressMarked:2,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:[{first:'npc',second:'pc2',band:'Melee'},{first:'npc',second:'pc3',band:'Melee'}]});
 const root=f.f,old=root.repository.getCharacter,item={...inventoryExchangeCatalog(entry.weapon),id:'canonical-bouncing',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{[entry.trait]:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-variable-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'},{first:'pc',second:'pc3',band:'Melee'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const peerContact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-variable-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const contacts={npc:f.contact,pc2:peerContact('pc2'),pc3:peerContact('pc3')},first=contacts[entry.order[0]].targetRef,additional=entry.order.slice(1).map(id=>contacts[id].targetRef);
 const source=await f.authoredSource('pc','I mark '+entry.cost+' Stress to strike the guard and both figures with my '+entry.weapon+' using Bouncing.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const before=Object.fromEntries(['pc','pc2','pc3'].map(id=>[id,f.rules.readPcLife('c',id)])),fear=f.rules.fear.readPool('c'),npcBefore=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 const matches=p=>Array.isArray(p.targets)?p.secondary==='subset'&&p.targets.some(t=>t.target_ref===first&&additional.every(ref=>t.additional_targets?.includes(ref))):p.target_ref===first&&additional.every(ref=>p.additional_targets?.includes(ref));

 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const request={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'attack.npc',parameters:{target_ref:first,additional_targets:additional,weapon:entry.weapon}}},decision={decision:'roll',trait:entry.trait,difficulty:12,stakes:'Strike the declared targets.',declaration:source.text};
 const snapshot=()=>Object.fromEntries(['pc','pc2','pc3'].map(id=>[id,f.rules.readPcLife('c',id)]));
 const invalid=(actor,method)=>({...f.options,[method]:(c,a)=>{const proof=f.options[method](c,a);return a===actor?{...proof,nativeWindowHash:'f'.repeat(64)}:proof;}});
 for(const [id,method] of [['pc2','readHistoricalPcConditionWindow'],['pc3','readHistoricalPcConditionWindow'],['npc','readHistoricalNpcConditionWindow']]){
  const bad=createNativeNoRollAuthority({actionStore:f.rules,authorities:invalid(id,method)});
  assert.throws(()=>bad.prepareRolled(source,request,structuredClone(decision)),/Exact current native condition window proof/);
  assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
  assert.deepEqual(snapshot(),before);
 }
 const good=authority.prepareRolled(source,request,structuredClone(decision));
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);
 assert.deepEqual(plan.hostileCohort.targets.map(v=>v.actorId),entry.order);
 assert.equal(plan.executionAuthority,false);
 assert.deepEqual(snapshot(),before);assert.deepEqual(f.rules.inspectEncounterNpc('c','s','npc',f.options),npcBefore);assert.deepEqual(f.rules.fear.readPool('c'),fear);
 f.restart();assert.deepEqual(f.rules.inspectNativeOwnerActionRollPlan('c',source.id,f.options),plan);
 for(const [id,method] of [['pc2','readHistoricalPcConditionWindow'],['pc3','readHistoricalPcConditionWindow'],['npc','readHistoricalNpcConditionWindow']])assert.throws(()=>f.rules.inspectNativeOwnerActionRollPlan('c',source.id,invalid(id,method)),/Exact current native condition window proof/);
 assert.deepEqual(snapshot(),before);
 console.log('NC6_VARIABLE_CURRENT_CONDITION',JSON.stringify({targets:entry.order,invalidRejected:3,cold:true,executionAuthority:plan.executionAuthority}));
});
