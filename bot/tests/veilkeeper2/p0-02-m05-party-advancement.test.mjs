import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {openSceneStore} from '../../src/v2/scene-store.js';
import {openSourceRegistry} from '../../src/v2/source-registry.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
import {createGmSourceAuthority} from '../../src/v2/gm-source-authority.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {createDomainCardCatalog} from '../../src/v2/rules/domain-card-catalog.js';
import {advancementChoiceText,planNativeLevelup} from '../../src/v2/rules/party-advancement.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const catalog=createDomainCardCatalog(new URL('../../../content/CARDS/domain_cards.json',import.meta.url));
const armor={id:'leather',name:'Leather Armor',category:'armor',tier:1,equipped:true};
const baseCard={name:'Jinx',domain:'Hex',level:1,active:true};
const data=()=>({level:1,class:'Warrior',subclass:'Call of the Brave',domains:['Blade','Hex'],proficiency:1,evasion:10,
 traits:{Agility:1,Strength:2,Finesse:0,Instinct:1,Presence:-1,Knowledge:0},experiences:[{name:'Watchman',modifier:2},{name:'Scout',modifier:2}],thresholds:{major:7,severe:14},
 resources:{hp:{current:2,max:6},stress:{current:3,max:6},armor:{current:1,max:3},hope:3,hope_max:6},domain_cards:[baseCard],inventory:[armor],death_state:null});
const source=catalog.findRecallCard('Hex','Salt Circle');
const selection=()=>({advancementOne:'hp',advancementTwo:'traits',detailOne:'',detailTwo:'Agility,Presence',tierExperience:'Old Streets',
 domain:'Hex',domainCard:source.name,cardLevel:source.level,loadout:['Jinx',source.name],exchange:null});
function fixture(t,{initialData=data}={}){
 const dir=mkdtempSync(join(tmpdir(),'vk-advancement-')),sheets=new Map(['pc1','pc2'].map(a=>[a,{id:a,guild_id:'c',owner_user_id:'u-'+a,status:'active',data:initialData()}]));
 const readImportedCharacter=a=>structuredClone(sheets.get(a));
 let actions,scenes,registry,canonical,authority,gm;
 function open(){actions=openActionStore(join(dir,'actions.sqlite'),{rulesEnabled:true});scenes=openSceneStore(join(dir,'scenes.sqlite'));registry=openSourceRegistry(join(dir,'sources.sqlite'));canonical=createCanonicalActorReaders({sceneStore:scenes,actionStore:actions,characterRepository:{getCharacter:readImportedCharacter}});authority=createSourceAuthority({...canonical.readers,sourceRegistry:registry});gm=createGmSourceAuthority({...scenes.readers,sourceRegistry:registry});}
 function close(){actions.close();scenes.close();registry.close();}
 open();t.after(()=>{close();rmSync(dir,{recursive:true,force:true});});
 const check=()=>{},participants=[...sheets.values()].map(s=>({actorId:s.id,userId:s.owner_user_id,presence:'present'}));
 const records=[{kind:'session',data:{id:'session',campaignId:'c',status:'active'}},{kind:'scene',data:{id:'s',campaignId:'c',sessionId:'session',status:'active',participants}}];
 for(const a of sheets.values()){
  const u=a.owner_user_id,terms={campaignId:'c',actorId:a.id,ownerUserId:u,controlRevision:'1'};
  records.push({kind:'actor',data:{id:a.id,campaignId:'c',sceneId:'s',kind:'pc',status:'active',ownerUserId:u,controllerUserId:u,controlRole:'owner'}},{kind:'channel',data:{id:'private-'+a.id,campaignId:'c',sceneId:'s',kind:'private',ownerUserId:u,permissionsVerified:true,recipientIds:[u],writerIds:[u]}});
  actions.initializePcDefenses({...terms,hp:a.data.resources.hp,armorSlots:a.data.resources.armor},{check});
  actions.initializeHope({campaignId:'c',actorId:a.id,ownerUserId:u,hope:3,cap:6},{check});
  actions.initializePcLife({...terms,level:a.data.level,sourceRef:'imported',sourceRevision:'1',stress:a.data.resources.stress},{check});
 }
 scenes.commitSnapshot({campaignId:'c',principal:'setup',sourceRef:'setup',records:records.map(r=>({...r,expectedRevision:null}))},{check});
 function make(milestoneRef,selections=[selection(),selection()]){
  const g=gm.authenticate(gm.issueWorldFrame({campaignId:'c',sceneId:'s'})),terms={campaignId:'c',sceneId:'s',milestoneRef,gmSourceRef:g.id,gmSourceRevision:g.revision};
  const choices=[...sheets.values()].map((a,i)=>{
   const messageId=milestoneRef+'-'+a.id,sel=selections[i];
   scenes.commitSnapshot({campaignId:'c',principal:a.owner_user_id,sourceRef:messageId,records:[{kind:'message',expectedRevision:null,data:{id:messageId,campaignId:'c',channelId:'private-'+a.id,userId:a.owner_user_id,deleted:false,origin:'discord_component',text:advancementChoiceText(terms,a.id,sel)}}]},{check});
   const src=authority.authenticate({campaignId:'c',messageId,userId:a.owner_user_id,actorId:a.id});
   return {actorId:a.id,selection:sel,sourceRef:src.id,sourceRevision:src.revision};
  });return {terms,choices};
 }
 return {sheets,make,get actions(){return actions;},get canonical(){return canonical;},get options(){return {...canonical.readers,check,catalog,sourceAuthority:authority,gmSourceAuthority:gm,readImportedCharacter,readCampaignParty:()=>[...sheets.values()].map(v=>structuredClone(v)),readCharacter:canonical.readPermanentCharacter,readActorSnapshot:canonical.readActorSnapshot};},reopen(){close();open();}};
}
test('party advancement atomically applies retained calculator to both owner-confirmed PCs and persists projection',t=>{
 const f=fixture(t),input=f.make('milestone'),before=f.canonical.readActorSnapshot('c','pc1');
 const preview=f.actions.previewPartyAdvancement(input,f.options);assert.equal(preview.effectsCommitted,false);
 assert.deepEqual(f.canonical.readActorSnapshot('c','pc1'),before);
 assert.throws(()=>f.actions.settlePartyAdvancement({...input,choices:input.choices.slice(0,1)},f.options),/Every party owner/);
 const receipt=f.actions.settlePartyAdvancement(input,f.options);assert.equal(receipt.actors.length,2);
 for(const id of ['pc1','pc2']){
  const after=f.canonical.readActorSnapshot('c',id).data;
  assert.equal(after.level,2);assert.equal(after.proficiency,2);assert.deepEqual(after.resources.hp,{current:2,max:7});assert.deepEqual(after.resources.stress,{current:3,max:6});
  assert.deepEqual(after.thresholds,{major:8,severe:15});assert.equal(after.traits.Agility,2);assert.equal(after.traits.Presence,0);
  assert.deepEqual(after.experiences.at(-1),{name:'Old Streets',modifier:2});assert.equal(after.domain_cards.length,2);assert.equal(after.domain_cards[1].active,true);
  assert.equal(f.canonical.readCharacterExport('c',id).data.level,2);assert.equal(f.sheets.get(id).data.level,1);
 }
 f.reopen();assert.deepEqual(f.actions.settlePartyAdvancement(input,f.options),receipt);
 assert.equal(f.canonical.readPermanentCharacter('pc1').data.level,2);
 const nextSource=catalog.findRecallCard('Hex','Sympathetic Thread'),next={...selection(),advancementOne:'stress',advancementTwo:'evasion',detailTwo:'',tierExperience:'',domainCard:nextSource.name,cardLevel:nextSource.level,loadout:['Jinx',source.name,nextSource.name]};
 const second=f.make('second',[next,next]);f.actions.settlePartyAdvancement(second,f.options);
 assert.equal(f.canonical.readActorSnapshot('c','pc1').data.level,3);assert.equal(f.canonical.readActorSnapshot('c','pc1').data.resources.stress.max,7);assert.equal(f.canonical.readActorSnapshot('c','pc1').data.domain_cards.length,3);
 f.sheets.get('pc1').data.traits.Agility=99;assert.throws(()=>f.canonical.readActorSnapshot('c','pc1'),/advancement ancestry/);
});
test('party cannot advance a subset, forged card, or unauthorized owner; rollback preserves everyone',t=>{
 const f=fixture(t),input=f.make('milestone');
 const before=f.actions.readPcLife('c','pc1');
 assert.throws(()=>f.actions.settlePartyAdvancement({...input,choices:[input.choices[0],{...input.choices[1],sourceRef:input.choices[0].sourceRef}]},f.options),/private advancement confirmation|Current authenticated scene source required/);
 f.sheets.set('absent',{id:'absent',guild_id:'c',owner_user_id:'absent-owner',status:'active',data:data()});
 assert.throws(()=>f.actions.settlePartyAdvancement(input,f.options),/Every party owner/);f.sheets.delete('absent');
 assert.throws(()=>f.actions.settlePartyAdvancement(input,{...f.options,check(){if(f.actions.readPcLife('c','pc2').life.level===2)throw Error('revoked milestone');}}),/revoked milestone/);
 assert.deepEqual(f.actions.readPcLife('c','pc1'),before);assert.equal(f.canonical.readActorSnapshot('c','pc2').data.level,1);
 assert.throws(()=>planNativeLevelup(data(),{...selection(),domainCard:'Made Up Card'},catalog,5),/printed domain card/);
 assert.throws(()=>planNativeLevelup(data(),{...selection(),cardLevel:10},catalog,5),/printed domain card/);
});
test('level-up acquisition cannot silently recall an old vaulted card, and exchange uses printed level',()=>{
 const d=data();d.domain_cards=[{...baseCard,active:false}];
 assert.throws(()=>planNativeLevelup(d,selection(),catalog,5),/normal Recall Cost/);
 const s={...selection(),loadout:[source.name],exchange:{outgoing:'Jinx',domain:'Hex',name:'Pin the Shadow'}};
 assert.throws(()=>planNativeLevelup(d,s,catalog,5),/printed domain card/);
});

import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
test('default conversational milestone and exact private owner choices advance the whole party after restart',async t=>{
 const second={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Ivo',data:{...data(),level:2,resources:{...data().resources,hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6}}}};
 const f=await nativeFeatureUseFixture(t,{pcOnly:true,deferEncounter:true,extraPc:second}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const c=original(id);return {...c,data:{...data(),level:2,proficiency:2,thresholds:{major:8,severe:15},name:c.name,resources:c.data.resources,inventory:[armor,...(id==='pc'?[{id:'mask',name:'Mask of the Echoed Self',category:'consumable',quantity:1}]:[])]}};};
 root.repository.listCampaignPartyCharacters=c=>['pc','pc2'].map(id=>root.repository.getCharacter(id));
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 let kind='advancement.offer_milestone',declaration='We finally finished the mission.',sel={...selection(),tierExperience:'',advancementOne:'hp',advancementTwo:'evasion',detailTwo:''};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('Advancement does not roll dice');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'advancement-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const option=history[0].toolResults[0].result.operations.find(v=>v.action.kind===kind);
   assert.ok(option,'generic native advancement operation available: '+kind);
   const {reason,...proposal}=option;
   proposal.action.parameters=kind==='advancement.offer_milestone'?{milestone:'Private milestone explanation: only the initiating owner knows the clue'}:{...proposal.action.parameters,selection:sel,declaration};
   return {toolCalls:[{id:'advancement-propose',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'Your next steps are yours to choose.',materialClaims:[]};
 }};
 f.restart();
 async function say(actor,text){const src=await f.authoredSource(actor,text),origin=f.options.sourceAuthority.eventForReference(src.id);
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:actor==='pc'?'private':'private-pc2',author:{id:actor==='pc'?'u':'u2',bot:false},content:text,webhookId:null,system:false});
  await root.root.drain();assert.deepEqual(root.errors,[]);
 }
 await say('pc',declaration);
 assert.equal(root.sent.filter(m=>m.content?.startsWith('The GM recognizes a narrative milestone')).length,2);
 assert.ok(root.sent.every(m=>!m.content?.includes('only the initiating owner knows the clue')));
 kind='advancement.offer_selection';declaration='Add HP and Evasion, take Salt Circle active, keep Jinx active. Wear my Mask of the Echoed Self and swap Strength and Presence.';
 const ordinary=sel;sel={...sel,levelupEquipment:{itemId:'mask',traits:{Strength:'Presence',Presence:'Strength'}}};
 await say('pc',declaration);
 declaration='Add HP and Evasion, take Salt Circle active, keep Jinx active.';sel=ordinary;
 await say('pc2',declaration);
 const control=channel=>root.sent.find(m=>m.channelId===channel&&m.components?.some(r=>r.components.some(b=>b.custom_id.startsWith('vk2advance:')))),first=control('private'),secondPrompt=control('private-pc2');
 assert.ok(first&&secondPrompt);assert.match(first.content,/Confirm level 3/);assert.match(first.content,/Salt Circle/);assert.match(first.content,/Mask of the Echoed Self.*permanent face/);assert.match(first.content,/Strength 2 to -1/);assert.doesNotMatch(secondPrompt.content,/Mask of the Echoed Self/);
 const press=(id,user,message)=>({id,client:root.client,guildId:'c',channelId:message.channelId,user:{id:user,bot:false},message,customId:message.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p),reply:async p=>root.replies.push(p)});
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 await emit(press('foreign','u2',first));root.errors.length=0;
 assert.equal(f.rules.readPcLife('c','pc').life.level,2);
 await emit(press('pc-confirm','u',first));assert.deepEqual(root.errors,[]);assert.equal(f.rules.readPcLife('c','pc').life.level,2);
 f.restart();
 const e=press('pc2-confirm','u2',secondPrompt);await emit(e);assert.deepEqual(root.errors,[]);
 for(const id of ['pc','pc2']){const d=f.options.readActorSnapshot('c',id).data;assert.equal(d.level,3);assert.equal(d.resources.hp.max,7);assert.equal(d.domain_cards.length,2);}
 const receipt=f.rules.readPartyAdvancementOffer('c').result;assert.ok(receipt?.effectsCommitted);
 const masked=f.options.readActorSnapshot('c','pc').data;assert.equal(masked.traits.Strength,-1);assert.equal(masked.traits.Presence,2);assert.equal(masked.permanent_face.name,'Mask of the Echoed Self');assert.equal(masked.inventory.some(v=>v.id==='mask'),false);assert.equal(f.options.readActorSnapshot('c','pc2').data.permanent_face,undefined);
 f.restart();await emit(e);assert.deepEqual(f.rules.readPartyAdvancementOffer('c').result,receipt);
});

test('SRD pp. 53-54,72-73 Magnificent advances existing Armor capacity with Presence',t=>{
 const f=fixture(t,{initialData:()=>{const d=data();return {...d,level:5,proficiency:3,traits:{...d.traits,Presence:2},thresholds:{major:16,severe:32},resources:{...d.resources,armor:{current:4,max:4}},inventory:[{id:'finery',name:"Granminster's Finery",category:'armor',tier:3,equipped:true}]};}});
 const sel={...selection(),tierExperience:''},input=f.make('magnificent-advance',[sel,sel]);
 const receipt=f.actions.settlePartyAdvancement(input,f.options);
 assert.equal(f.canonical.readActorSnapshot('c','pc1').data.traits.Presence,3);
 assert.deepEqual(f.canonical.readActorSnapshot('c','pc1').data.resources.armor,{current:4,max:5});
 f.reopen();assert.deepEqual(f.actions.settlePartyAdvancement(input,f.options),receipt);
 assert.equal(f.canonical.readActorSnapshot('c','pc2').data.resources.armor.max,5);
});


// SRD p.84: the mask is an independent, optional owner level-up use.
// The values (not marked-trait eligibility) swap after normal advancements.
test('Mask of the Echoed Self atomically swaps final permanent trait values and consumes one exact carried mask',t=>{
 const mask={id:'mask',name:'Mask of the Echoed Self',category:'consumable',quantity:2};
 const f=fixture(t,{initialData:()=>({...data(),inventory:[armor,mask]})});
 const selected={...selection(),levelupEquipment:{itemId:'mask',traits:{Strength:'Presence',Presence:'Agility',Agility:'Strength'}}};
 const input=f.make('mask-milestone',[selected,selection()]),before=f.canonical.readActorSnapshot('c','pc1').data;
 const preview=f.actions.previewPartyAdvancement(input,f.options);
 assert.deepEqual(preview.actors[0].plan.levelup_equipment.before,{...before.traits,Agility:2,Presence:0});
 assert.deepEqual(f.canonical.readActorSnapshot('c','pc1').data,before);
 assert.throws(()=>f.actions.settlePartyAdvancement(input,{...f.options,check(){if(f.actions.readPcLife('c','pc2').life.level===2)throw Error('revoked mask milestone');}}),/revoked mask milestone/);
 assert.deepEqual(f.canonical.readActorSnapshot('c','pc1').data,before);
 const receipt=f.actions.settlePartyAdvancement(input,f.options),a=f.canonical.readActorSnapshot('c','pc1').data,b=f.canonical.readActorSnapshot('c','pc2').data;
 assert.equal(a.level,2);assert.equal(a.traits.Strength,0);assert.equal(a.traits.Presence,2);assert.equal(a.traits.Agility,2);
 assert.equal(b.traits.Strength,2);assert.equal(b.traits.Presence,0);assert.equal(b.traits.Agility,2);
 assert.deepEqual(a.advancement_state.trait_marks,b.advancement_state.trait_marks);
 assert.deepEqual(a.permanent_face,{name:mask.name,itemId:'mask',page:84});
 assert.equal(b.permanent_face,undefined);
 assert.equal(a.inventory.find(v=>v.id==='mask').quantity,1);assert.equal(b.inventory.find(v=>v.id==='mask').quantity,2);
 assert.deepEqual(f.canonical.readCharacterExport('c','pc1').data.permanent_face,a.permanent_face);
 assert.equal(f.canonical.readCharacterExport('c','pc1').data.inventory.find(v=>v.id==='mask').quantity,1);
 f.reopen();assert.deepEqual(f.actions.settlePartyAdvancement(input,f.options),receipt);
 assert.deepEqual(f.canonical.readActorSnapshot('c','pc1').data,a);
});
test('Mask of the Echoed Self requires an eligible owned source and an actual trait permutation',()=>{
 const mask={id:'mask',name:'Mask of the Echoed Self',category:'consumable',quantity:1},d={...data(),inventory:[armor,mask]};
 const choose=traits=>({...selection(),levelupEquipment:{itemId:'mask',traits}});
 for(const traits of [{Strength:'Agility'},{Strength:'Strength',Agility:'Agility'},{Strength:'Agility',Agility:'Agility'},{Strength:'MadeUp',MadeUp:'Strength'}])assert.throws(()=>planNativeLevelup(d,choose(traits),catalog,5),/exact choices/);
 const valid=choose({Strength:'Presence',Presence:'Strength'});
 for(const inventory of [[],[{...mask,storage:'stowed'}],[{...mask,quantity:6}],[mask,mask]])assert.throws(()=>planNativeLevelup(d,valid,catalog,5,inventory),/carried level-up consumable/);
 const result=planNativeLevelup(d,valid,catalog,5);assert.equal(result.after.traits.Strength,0);assert.equal(result.after.traits.Presence,2);
});
