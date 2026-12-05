import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createNativeAreaMovementDelivery} from '../../src/v2/native-area-movement-delivery.js';
import {acquiredWeaponEquipQualified,sheetWeapons,attackPreRollPayment} from '../../src/v2/rules/pc-attack.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {areaWeaponMovementRule,areaWeaponMovementSources} from '../../src/v2/rules/forced-movement-rules.js';
const names=['Whip','Improved Whip','Advanced Whip','Legendary Whip'];
const item=name=>({...inventoryExchangeCatalog(name),id:'whip',equipped:true});
test('SRD pp. 66-69: four exact standalone area movement sources',()=>{
 for(const name of names){
  const i=item(name),rule=areaWeaponMovementRule(name);
  assert.deepEqual(rule,{feature:'Startling',trigger:'owner_action',within:'Melee',anchorBand:'Close',stressCost:1,mandatory:true});
  assert.equal(areaWeaponMovementSources({level:10,inventory:[i]}).length,1);
  assert.equal(acquiredWeaponEquipQualified(i),true);
  assert.equal(acquiredWeaponEquipQualified({...i,features:['Invented']}),false);
  const weapon=sheetWeapons({inventory:[i]}).find(v=>v.name===name);assert.ok(weapon);assert.equal(attackPreRollPayment({weapon}),null);
  for(const bad of [{...i,equipped:false},{...i,damage_die:20},{...i,features:['Invented']},{...i,storage:'vault'}])assert.deepEqual(areaWeaponMovementSources({level:10,inventory:[bad]}),[]);
  const {features,feature,...omitted}=i;assert.equal(areaWeaponMovementSources({level:10,inventory:[omitted]}).length,1);assert.equal(acquiredWeaponEquipQualified(omitted),true);
 }
});
async function setup(t,opts={}){
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',...opts}),old=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[item('Whip')]};return pc;};
 const source=await f.authoredSource('pc','I crack my Whip to drive the adversaries back.'),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const geometry=f.rules.inspectAreaMovement('c','s','pc',areaWeaponMovementRule('Whip'),f.options);
 const request={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'resolved_no_roll',itemId:'whip',pairs:geometry.pairs.map(p=>({key:p.key,band:p.anchor?'Close':p.range.band}))};
 return {f,source,geometry,request};
}
test('standalone area relocation pays one Stress, commits exact pairs, replays without additional cost',async t=>{
 const {f,source,geometry,request}=await setup(t,{additionalNpcs:[{actorId:'npc2',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc',second:'npc2',band:'Melee'},{first:'npc',second:'npc2',band:'Very Close'}]});
 assert.equal(geometry.targets.length,2);assert.equal(geometry.pairs.length,3);
 assert.throws(()=>f.rules.commitNativePcAreaMovement({...request,pairs:request.pairs.slice(1)},f.options),/complete area movement geometry/);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,0);
 assert.equal(f.rules.previewNativePcAreaMovement(request,f.options).effectsCommitted,false);
 const row=f.rules.commitNativePcAreaMovement(request,f.options);
 assert.equal(row.effects.length,2);assert.equal(row.after.length,2);
 for(const n of ['npc','npc2'])assert.equal(f.rules.inspectEncounterRange('c','s','pc',n,f.options).band,'Close');
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,1);
 f.restart();assert.deepEqual(f.rules.readNativePcNoRoll('c',source.id),row);
 assert.deepEqual(f.rules.commitNativePcAreaMovement(request,f.options),row);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,1);
});
test('full Stress prevents voluntary standalone cost with no movement',async t=>{
 const {f,request,source}=await setup(t,{stressMarked:6});
 assert.throws(()=>f.rules.commitNativePcAreaMovement(request,f.options),/native_resource_operation_capacity/);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Melee');
 assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);
});

test('conversational standalone area movement resolves and publishes a native receipt without dice',async t=>{
 const {f,source}=await setup(t);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,k)&&k!=='close')f.f.repository[k]=v;
 let narrated=null,intent=null;
 f.f.rootOptions.worldScopeReader=()=>({campaignId:'c',sceneId:'s',revision:'startling-scope',complete:true,entities:[{id:'s',name:'Scene',type:'location',status:'active'},{id:'pc',type:'pc',name:'Mira',status:'active'},{id:'npc',type:'npc',name:'Guard',status:'active',controllerUserId:null}]});
 f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>{throw Error('No dice for Startling');};
 f.f.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   intent=c;const option=c.options.find(v=>v.kind==='weapon.area_movement');assert.ok(option);
   return {text:JSON.stringify({decision:'resolve',option:option.index,declaration:source.text,distance:null,bands:[]})};
  }
  if(c.native_intent_resolution?.status==='committed'){
   narrated=c.native_intent_resolution.receipt;const text='The whip cracks and the figure stumbles back.';
   return {text,materialClaims:[{segment:0,kind:'mechanical_result',excerpt:text,receipt:{ref:narrated.receipt_ref,effect:'stress_marked',resource:'stress',amount:1}}]};
  }
  return {text:'The figure waits.',materialClaims:[]};
 }};
 f.restart();const e=f.options.sourceAuthority.eventForReference(source.id);
 f.f.client.emit('messageCreate',{id:e.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await f.f.root.drain();
 assert.deepEqual(f.f.errors,[]);assert.ok(intent?.options.some(v=>v.kind==='attack.npc'));
 const row=f.rules.readNativePcNoRoll('c',source.id);assert.ok(row);assert.equal(row.kind,'native_pc_area_movement');
 assert.equal(narrated?.receipt_ref,row.id);assert.equal(narrated.feature,'Startling');
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,1);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 assert.equal(f.turns.inspectNative('c',source.id).status,'published');
});
test('Predatory Grace prevents the first standalone forced movement, not the next',async t=>{
 const {f,request}=await setup(t,{profileRef:'adversary:pale-court-knight'});
 const first=f.rules.commitNativePcAreaMovement(request,f.options);
 assert.equal(first.effects[0].prevention.feature,'Predatory Grace');assert.equal(first.after.length,0);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Melee');
 const source=await f.authoredSource('pc','I crack my Whip again.');
 const second=f.rules.commitNativePcAreaMovement({...request,sourceRef:source.id,sourceRevision:source.revision},f.options);
 assert.equal(second.effects[0].prevented,false);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,2);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
});

test('mixed area movement includes hostile PCs and excludes proven allies, with no peer resource changes',async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
 for(const [allied,rooted] of [[true,false],[false,false],[false,true]]){
  const entities=[{id:'pc',type:'pc',status:'active'},{id:'pc2',type:'pc',status:'active'},{id:'npc',type:'npc',status:'active',humanControlled:false}];
  const readWorldSnapshot=()=>({campaignId:'c',sceneId:'s',complete:true,sourceRef:'world',sourceRevision:'1',scopeRevision:'1',entities,records:[]});
  const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',extraPc,readWorldSnapshot,pairwiseRanges:[{first:'npc',second:'pc2',band:'Melee'}]});
  const old=f.f.repository.getCharacter;f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[item('Whip')]};if(id==='pc2'&&rooted)pc.data={...pc.data,inventory:[{...inventoryExchangeCatalog('Greenheart Maul'),id:'rooted',equipped:true}]};return pc;};
  const source=await f.authoredSource('pc','I crack my Whip.'),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
  const roster=f.rules.readEncounterRoster('c','s','1');
  f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'add-peer-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
  const opts={...f.options,readAlliedActors:()=>({campaignId:'c',sceneId:'s',actorId:'pc',complete:true,actorRefs:allied?['pc2']:[],revision:'1',evidenceRefs:['allies']})};
  const geometry=f.rules.inspectAreaMovement('c','s','pc',areaWeaponMovementRule('Whip'),opts);
  assert.deepEqual(geometry.targets.map(v=>v.actorId),allied?['npc']:['npc','pc2']);
  const request={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'resolved_no_roll',itemId:'whip',pairs:geometry.pairs.map(p=>({key:p.key,band:p.anchor?'Close':'Very Close'}))};
  const peerLife=f.rules.readPcLife('c','pc2');
  if(rooted){assert.throws(()=>f.rules.commitNativePcAreaMovement(request,opts),/ground adjudication/);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,0);request.contexts=[{key:geometry.targets.find(t=>t.actorId==='pc2').key,context:{ground:'natural',routeTravel:'unknown'}}];}
  const row=f.rules.commitNativePcAreaMovement(request,opts);
  if(rooted)assert.equal(row.effects.find(e=>e.moverId==='pc2').prevention.feature,'Rooted');
  assert.equal(row.effects.length,allied?1:2);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',opts).band,allied||rooted?'Melee':'Close');
  assert.equal(f.rules.inspectEncounterRange('c','s','npc','pc2',opts).band,'Very Close');
  assert.deepEqual(f.rules.readPcLife('c','pc2'),peerLife);
  assert.equal(f.rules.readPcLife('c','pc').life.stress.current,1);
  const peerMessages=()=>f.f.sent.filter(v=>v.channelId==='private-pc2'&&v.content?.includes('You are forced back.'));
  const dispatch=()=>createNativeAreaMovementDelivery({client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,knowledgeStore:f.f.root.knowledgeStore,readGmRoleId:()=> 'gm',authorities:opts});
  assert.equal(row.affectedOwners.length,allied||rooted?0:1);
  const beforeCount=peerMessages().length;
  await dispatch().publish(source);
  assert.equal(peerMessages().length-beforeCount,allied||rooted?0:1);
  if(!allied&&!rooted){const notice=peerMessages().at(-1);assert.equal(notice.content,'You are forced back. Your range from the source of the effect is now Close.');assert.doesNotMatch(notice.content,/npc|Whip|Mira/);await dispatch().publish(source);assert.equal(peerMessages().length-beforeCount,1);}
 }
});

for(const valid of [true,false])test('hidden non-anchor geometry is adjudicated privately, '+(valid?'commits':'holds without cost'),async t=>{
 const {f,source}=await setup(t,{additionalNpcs:[{actorId:'npc2',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc',second:'npc2',band:'Melee'},{first:'npc',second:'npc2',band:'Very Close'}]});
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,k)&&k!=='close')f.f.repository[k]=v;
 f.f.rootOptions.worldScopeReader=()=>({campaignId:'c',sceneId:'s',revision:'private-area-scope',complete:true,entities:[{id:'s',name:'Scene',type:'location',status:'active'},{id:'pc',type:'pc',name:'Mira',status:'active'},{id:'npc',type:'npc',name:'Guard',status:'active',controllerUserId:null},{id:'npc2',type:'npc',name:'HIDDEN_GEOMETRY_CANARY',status:'active',controllerUserId:null}]});
 f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>{throw Error('No dice');};
 let privateCalls=0,main=null;
 f.f.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   const option=c.options.find(v=>v.kind==='weapon.area_movement');assert.ok(option);assert.doesNotMatch(JSON.stringify(option),/npc2|PRIVATE_NPC_npc2/);assert.deepEqual(option.parameters.pairs,[]);
   return {text:JSON.stringify({decision:'resolve',option:option.index,declaration:source.text,distance:null,bands:[]})};
  }
  if(c.purpose==='private_area_movement_adjudication'){
   privateCalls++;assert.match(JSON.stringify(c.frame),/PRIVATE_NPC_npc2/);assert.equal(c.frame.pairs.length,1);
   return {text:JSON.stringify(valid?{bands:['Close'],contexts:[]}:null)};
  }
  if(c.native_intent_resolution){main=c.native_intent_resolution;assert.doesNotMatch(JSON.stringify(c),/PRIVATE_NPC_npc2/);
   if(main.status==='committed'){const text='The whip cracks. The visible guard is forced back.';return {text,materialClaims:[{segment:0,kind:'mechanical_result',excerpt:text,receipt:{ref:main.receipt.receipt_ref,effect:'stress_marked',resource:'stress',amount:1}}]};}
  }
  return {text:'The guard remains near the doorway.',materialClaims:[]};
 }};
 f.restart();const e=f.options.sourceAuthority.eventForReference(source.id);
 f.f.client.emit('messageCreate',{id:e.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await f.f.root.drain();
 assert.deepEqual(f.f.errors,[]);assert.equal(privateCalls,1);assert.equal(main?.status,valid?'committed':'unresolved');
 const row=f.rules.readNativePcNoRoll('c',source.id);assert.equal(!!row,valid);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,valid?1:0);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc2',f.options).band,valid?'Close':'Melee');
 assert.equal(f.rules.inspectEncounterRange('c','s','npc','npc2',f.options).band,valid?'Close':'Very Close');
 assert.doesNotMatch(JSON.stringify(f.f.sent),/PRIVATE_NPC_npc2/);
});

test('conversational mixed area outcome delivers exactly one private peer notice after publication',async t=>{
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}};
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',extraPc,pairwiseRanges:[{first:'npc',second:'pc2',band:'Melee'}]});
 const old=f.f.repository.getCharacter;f.f.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[item('Whip')]};return pc;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'add-peer-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(f.f.repository,k)&&k!=='close')f.f.repository[k]=v;
 const source=await f.authoredSource('pc','I crack my Whip to drive the adversaries back.');
 f.f.rootOptions.worldScopeReader=()=>({campaignId:'c',sceneId:'s',revision:'peer-area-scope',complete:true,entities:[{id:'s',name:'Scene',type:'location',status:'active'},{id:'pc',type:'pc',name:'Mira',status:'active',controllerUserId:'u',ownerUserId:'u'},{id:'pc2',type:'pc',name:'Peer',status:'active',controllerUserId:'u2',ownerUserId:'u2'},{id:'npc',type:'npc',name:'Guard',status:'active',controllerUserId:null}]});
 f.f.rootOptions.nativeFeatureRollsEnabled=true;f.f.rootOptions.rng=()=>{throw Error('No dice');};
 f.f.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='weapon.area_movement');assert.ok(option);return {text:JSON.stringify({decision:'resolve',option:option.index,declaration:source.text,distance:null,bands:[]})};}
  if(c.purpose==='private_area_movement_adjudication')return {text:JSON.stringify({bands:c.frame.pairs.map(()=> 'Very Close'),contexts:[]})};
  if(c.native_intent_resolution?.status==='committed'){const text='The whip cracks. The guard is forced back.';return {text,materialClaims:[{segment:0,kind:'mechanical_result',excerpt:text,receipt:{ref:c.native_intent_resolution.receipt.receipt_ref,effect:'stress_marked',resource:'stress',amount:1}}]};}
  return {text:'The guard waits.',materialClaims:[]};
 }};
 f.restart();const root=f.f;
 root.client.emit('interactionCreate',{id:'area-ally-none',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:Date.now(),commandName:'vc-player',options:{getSubcommand:()=>'allies',getString:k=>k==='actors'?'none':k==='character'?'pc':null},isChatInputCommand:()=>true,deferReply:async()=>{},editReply:async()=>{},reply:async()=>{}});
 await root.root.drain();assert.deepEqual(root.root.allyContext.readAlliedActors('c','s','pc').actorRefs,[]);
 const e=f.options.sourceAuthority.eventForReference(source.id),message={id:e.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.client.emit('messageCreate',message);await root.root.drain();
 assert.deepEqual(root.errors,[]);const row=f.rules.readNativePcNoRoll('c',source.id);assert.ok(row);assert.equal(row.affectedOwners.length,1);
 const notices=()=>root.sent.filter(v=>v.channelId==='private-pc2'&&v.content?.includes('You are forced back.'));
 assert.equal(notices().length,1);assert.equal(notices()[0].content,'You are forced back. Your range from the source of the effect is now Close.');
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options).band,'Close');
 assert.equal(f.turns.inspectNative('c',source.id).status,'published');
 f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.equal(notices().length,1);
});
