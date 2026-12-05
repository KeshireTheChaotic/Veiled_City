import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {narrativeWeaponProfile,planNarrativeEquipmentUse} from '../../src/v2/rules/narrative-equipment-use.js';
import {acquiredWeaponEquipQualified,sheetWeapons,weaponUseEligible} from '../../src/v2/rules/pc-attack.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
const name='Ethereal Zweihänder',item={...inventoryExchangeCatalog(name),id:'ethereal',equipped:true};
test('SRD p.65 exact Ethereal source requires a paid scene manifestation',()=>{
 const profile=narrativeWeaponProfile(name);assert.equal(profile.stressCost,1);assert.equal(profile.until,'scene');assert.equal(profile.consume,false);
 assert.ok(acquiredWeaponEquipQualified(item));const data={level:8,inventory:[item]},w=sheetWeapons(data).find(w=>w.name===name);
 assert.equal(weaponUseEligible(data,w),false);
 assert.equal(weaponUseEligible({...data,nativeManifestedWeapons:[{itemId:'other',name,ref:'receipt',hash:'a'.repeat(64)}]},w),false);
 const plan=planNarrativeEquipmentUse([item],item.id,'I conjure my '+name+'.');assert.deepEqual(plan.inventoryAfter,[item]);assert.equal(plan.fieldUse.stressCost,1);
 for(const bad of [{...item,equipped:false},{...item,damage_die:99},{...item,features:['Invented']},{...item,storage:'vault'}])assert.throws(()=>planNarrativeEquipmentUse([bad],item.id,name),/Exact/);
});
for(const peer of [false,true])test('Ethereal conversational owner confirmation and '+(peer?'peer':'NPC')+' attack expire by scene epoch',async t=>{
 const extraPc=peer?{id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:8,severe:16}}}:null;
 const f=await nativeFeatureUseFixture(t,{level:8,initialRange:'Very Close',stressMarked:4,...(peer?{pcOnly:true,extraPc}:{})}),root=f.f,old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory:[item],proficiency:1,traits:{Instinct:2},nativeManifestedWeapons:[{itemId:item.id,name,ref:'forged',hash:'f'.repeat(64)}]};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const actual=process.env.VK2_ETHEREAL_INFERENCE==='1',provider=actual?(await import('../../scripts/veilkeeper2/qualification-provider.mjs')).chatgptTestingProvider():null,calls=[],save=actual?(await import('node:fs')).writeFileSync:null;
 let source,phase='conjure',draws=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{if(phase!=='attack')throw Error('No dice for manifestation');return [12,1,6][draws++];};
 root.rootOptions.provider={async generate(input){
  const {context,history}=input;
  if(actual&&phase==='conjure'){
   if(calls.length>=12)throw Error('Synthetic inference call budget exhausted');
   const {signal,...safe}=input,call={input:safe,startedAt:new Date().toISOString()},start=performance.now();calls.push(call);
   try{const response=await provider.generate(input);call.response={text:response.text,toolCalls:response.toolCalls,materialClaims:response.materialClaims,usage:response.usage};return response;}
   catch(e){call.error=e.code??e.message;throw e;}finally{call.elapsedMs=Math.round(performance.now()-start);save('./.reports/p0-02-m02-ethereal-inference.json',JSON.stringify({scope:'Actual model entire conjuration turn; synthetic stores/transport',calls},null,2));}
  }
  if(phase==='attack'){
   if(context.purpose==='native_intent_adjudication'){const option=context.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===name&&v.parameters.target_ref===f.contact.targetRef);assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Instinct',difficulty:12,stakes:'The strike may hit or miss.'})};}
   if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
   if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
   if(context.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
   if(context.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
   if(context.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
   return {text:'The blade flashes toward the figure.',materialClaims:[]};
  }
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'gear-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){const option=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item===item.id);assert.ok(option);assert.match(option.reason,/Mark 1 Stress/);const {reason,...proposal}=option;proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};return {toolCalls:[{id:'gear-offer',name:'action_propose',arguments:proposal}]};}
  assert.equal(history[1].toolResults[0].result.effects_committed,false);return {text:'Conjuring the weapon requires your confirmation.',materialClaims:[]};
 }};
 f.restart();const snapshot=()=>f.options.readActorSnapshot('c','pc').data,weapon=()=>sheetWeapons(snapshot()).find(w=>w.name===name),eligible=()=>weaponUseEligible(snapshot(),weapon());
 assert.equal(eligible(),false);assert.equal(snapshot().nativeManifestedWeapons,undefined);
 source=await f.authoredSource('pc','I mark a Stress to conjure my '+name+'.');const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 const notice=root.sent.find(m=>m.content?.startsWith('Use '+name+'?'));assert.ok(notice);assert.match(notice.content,/Mark 1 Stress/);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,4);assert.equal(eligible(),false);
 phase='confirmed';const choice={id:'ethereal-confirm',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,5);assert.equal(eligible(),true);assert.equal(snapshot().nativeManifestedWeapons[0].itemId,item.id);
 const scene=root.root.sceneStore.readers.readScene('c','s'),epoch=scene.authorityRevision??scene.revision;
 assert.equal(f.rules.readEquipmentUseHistory('c','pc','s','u',epoch)[0].manifested_item_id,item.id);
 assert.equal(f.rules.readEquipmentUseHistory('c','pc','s','u','other-epoch')[0].manifested_item_id,undefined);
 const {createNativeNoRollAuthority}=await import('../../src/v2/native-no-roll-authority.js'),attack=await f.authoredSource('pc','I attack the figure with my '+name+'.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});assert.ok(authority.context(attack).operations.some(v=>v.action.kind==='attack.npc'&&v.action.parameters.weapon===name));
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,5);assert.equal(eligible(),true);
 const canonical=(await import('../../src/v2/canonical-actor-readers.js')).createCanonicalActorReaders({sceneStore:root.root.sceneStore,actionStore:f.rules,characterRepository:root.repository});
 const exported=canonical.readCharacterExport('c','pc').data;assert.equal(exported.nativeManifestedWeapons,undefined);assert.ok(exported.equipment_effects.effects.some(v=>v.name===name&&v.terms.until==='scene'));
 phase='attack';source=attack;const event=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,0);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id),q=plan.prospectiveRequest.id;
 const rollNotice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(rollNotice);rollNotice.createdTimestamp=10000;
 const roll={...choice,id:'ethereal-attack-roll',message:rollNotice,customId:'vk2roll:'+q,createdTimestamp:20000};
 root.client.emit('interactionCreate',roll);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,3);
 const hit=f.rules.readPcAttack('c',q);assert.ok(hit);assert.equal(hit.damage.total,15);assert.equal(hit.damageType,'magic');assert.deepEqual(hit.weaponManifestation,snapshot().nativeManifestedWeapons[0]);
 if(peer){const defense=root.sent.find(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id.endsWith(':armor'))));assert.ok(defense);
  root.client.emit('interactionCreate',{...roll,id:'ethereal-peer-defense',channelId:'private-pc2',user:{id:'u2',bot:false},message:defense,customId:defense.components[0].components.find(b=>b.custom_id.endsWith(':armor')).custom_id});await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(f.rules.readPcLife('c','pc2').defenses.hp.current,1);
 }
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,5);
 const sceneStore=root.root.sceneStore;
 for(const status of ['closed','active']){const {revision,authorityRevision,participantRevisions,...data}=sceneStore.readers.readScene('c','s');sceneStore.commitSnapshot({campaignId:'c',principal:'test',sourceRef:'scene-'+status,records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,status}}]},{check(){}});assert.equal(eligible(),false);assert.equal(snapshot().nativeManifestedWeapons,undefined);}
});
