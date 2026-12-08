// NC6 independent registered-path qualification of the 37 SRD 2.0 pp. 75-79
// fiction-only loot rows that the runtime reads from catalog fiction_permission
// descriptors (NC1 9b237faf, adopted at 582b0974). A use is an owner-confirmed
// receipt only: nothing is consumed, no pool changes, no dice; the GM narrates.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {narrativeEquipmentProfile,planNarrativeEquipmentUse} from '../../src/v2/rules/narrative-equipment-use.js';
const load=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
const map=JSON.parse(load('docs/veilkeeper2/NC01_LEDGER_CATALOG_MAP.json'));
const rows=map.rows.filter(r=>r.runtimeReadsDescriptor&&r.descriptorKinds.join()==='fiction_permission');
const names=rows.map(r=>r.requirement.replace(/ \(Loot\)$/,''));
const flat=s=>s.replace(/<br>/g,' ').replace(/[‘’]/g,"'").replace(/\s+/g,' ');
const srd=flat(load('content/SRD/23-loot-and-items.md'));
const item=(name,i)=>({id:'loot-'+i,name,category:'item',quantity:1});

test('the 37 runtime-read fiction loot rows resolve to the exact printed SRD text and consume nothing',()=>{
 assert.equal(rows.length,37);
 for(const [i,r] of rows.entries()){
  assert.deepEqual(r.catalog.map(c=>c.ref.split('#')[0]),['content/SRD/23-loot-and-items.md']);
  const p=narrativeEquipmentProfile(names[i]);
  assert.equal(p?.category,'item',names[i]);assert.equal(p.consume,false);assert.equal(r.catalog[0].source,'SRD 2.0 p.'+p.page);
  assert.ok(srd.includes(flat(p.effect)),'printed text for '+names[i]);
  // No mechanical keys leak from the descriptor into the profile.
  assert.deepEqual(Object.keys(p).sort(),['category','consume','effect','page']);
  const inv=[item(names[i],i)],plan=planNarrativeEquipmentUse(inv,inv[0].id,'I use my '+names[i]+'.');
  assert.equal(plan.inventoryAfter,inv);assert.equal(plan.fieldUse.remaining,1);
 }
});

function install(f,inventory){
 const root=f.f,getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=getCharacter(id);return id==='pc'?{...pc,data:{...pc.data,inventory}}:pc;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 return root;
}
const basePurposes=context=>context.purpose==='native_intent_adjudication'?{text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'}
 :context.purpose==='encounter_adjudication'?{text:'{"npcs":[],"ranges":[],"contacts":[]}'}
 :context.purpose==='native_environmental_equipment'?{text:'{"events":[],"applications":[]}'}
 :context.purpose==='npc_spotlight'?{text:'{"move":"pass"}'}:null;

test('all 37 fiction loot rows: Discord message, offer, private owner confirmation, receipt, nothing consumed, restart replay',async t=>{
 const f=await nativeFeatureUseFixture(t,{level:4}),inventory=names.map(item),root=install(f,inventory);
 let source,target;
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Fiction loot must not draw dice');};
 root.rootOptions.provider={async generate({context,history}){
  const base=basePurposes(context);if(base)return base;
  if(!history?.length)return {toolCalls:[{id:'loot-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const options=history[0].toolResults[0].result.operations.filter(v=>v.action.kind==='equipment.offer_use');
   assert.deepEqual(options.map(v=>v.action.parameters.item),[target]);
   const {reason,...proposal}=options[0];
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'loot-offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'It is in hand.',materialClaims:[]};
 }};
 f.restart();
 const pools=()=>f.rules.readPcLife('c','pc'),before=pools(),carried=()=>f.options.readActorSnapshot('c','pc').data.inventory;
 const choices=[];
 for(const [i,name] of names.entries()){
  target='loot-'+i;source=await f.authoredSource('pc','I use my '+name+'.');
  const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
  await root.root.drain();assert.deepEqual(root.errors,[],name);
  const notice=root.sent.slice(start).find(m=>m.content?.startsWith('Use '+name+'?'));
  assert.ok(notice,name+' offer');assert.equal(f.rules.readEquipmentUseHistory('c','pc',source.scene,'u').filter(u=>u.name===name).length,0);
  const choice={id:'use-loot-'+i,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
  // Wrong owner: a party member who does not own the PC cannot confirm.
  root.client.emit('interactionCreate',{...choice,id:'wrong-owner-'+i,user:{id:'other',bot:false}});
  await root.root.drain();assert.equal(root.errors.length,1,name+' wrong owner');root.errors.length=0;
  assert.equal(f.rules.readEquipmentUseHistory('c','pc',source.scene,'u').filter(u=>u.name===name).length,0);
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[],name);
  assert.match(root.replies.at(-1).content,/Use recorded/);
  const uses=f.rules.readEquipmentUseHistory('c','pc',source.scene,'u').filter(u=>u.name===name);
  assert.equal(uses.length,1);assert.equal(uses[0].consumed,false);
  assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc',source.scene,'other'),[]);
  assert.deepEqual(carried(),inventory);assert.deepEqual(pools(),before);
  choices.push([name,choice,source.scene]);
 }
 // The scene read is bounded to the 16 most recent receipts (weapon-inventory.js); each of the 37 was checked above.
 const history=f.rules.readEquipmentUseHistory('c','pc',source.scene,'u');assert.deepEqual(history.map(u=>u.name),names.slice(-16).reverse());
 f.restart();
 assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc',source.scene,'u'),history);
 for(const [name,choice] of choices){root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[],name+' replay');}
 assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc',source.scene,'u'),history);
 assert.deepEqual(carried(),inventory);assert.deepEqual(pools(),before);
});

test('fiction loot negatives: unowned, stowed, renamed, forged category and other-mechanics loot get no offer and a forged proposal records nothing',async t=>{
 const inventory=[{id:'ok',name:'Piper Whistle',category:'item',quantity:1},
  {id:'stowed',name:'Gecko Gloves',category:'item',quantity:1,storage:'stowed'},
  {id:'renamed',name:'Gecko Gloves of Doom',category:'item',quantity:1},
  {id:'forged',name:'Iron Veil',category:'consumable',quantity:1},
  {id:'relic',name:'Bolster Relic',category:'item',quantity:1},
  {id:'sprite',name:'Corrector Sprite',category:'item',quantity:1}];
 const bad=[['unowned','Lakestrider Boots'],['stowed','Gecko Gloves'],['renamed','Gecko Gloves of Doom'],['forged','Iron Veil'],['relic','Bolster Relic'],['sprite','Corrector Sprite']];
 for(const [id,name] of bad.slice(1))assert.throws(()=>planNarrativeEquipmentUse(inventory,id,'I use my '+name+'.'),/Exact carried/,name);
 const f=await nativeFeatureUseFixture(t,{level:4}),root=install(f,inventory);
 let source,target,template=null,refusals=[];
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('No dice');};
 root.rootOptions.provider={async generate({context,history}){
  const base=basePurposes(context);if(base)return base;
  if(!history?.length)return {toolCalls:[{id:'loot-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const options=history[0].toolResults[0].result.operations.filter(v=>v.action.kind==='equipment.offer_use');
   assert.deepEqual(options.map(v=>v.action.parameters.item),target==='ok'?['ok']:[]);
   if(target==='ok')({reason:template.reason,...template.proposal}=options[0]);
   const proposal=structuredClone(template.proposal);
   proposal.action.parameters={...proposal.action.parameters,item:target,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'loot-offer',name:'action_propose',arguments:proposal}]};
  }
  if(target!=='ok')refusals.push(history[1].toolResults[0].result);
  return {text:'Nothing changes.',materialClaims:[]};
 }};
 template={};f.restart();
 const before=f.rules.readPcLife('c','pc');
 for(const [id,name] of [['ok','Piper Whistle'],...bad]){
  target=id;source=await f.authoredSource('pc','I use my '+name+'.');
  const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
  await root.root.drain();assert.deepEqual(root.errors,[],name);
  const offers=root.sent.slice(start).filter(m=>/^Use /.test(m.content??''));
  assert.equal(offers.length,id==='ok'?1:0,name);
 }
 assert.equal(refusals.length,bad.length);
 for(const r of refusals)assert.notEqual(r?.effects_committed,true);
 assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc',source.scene,'u'),[]);
 assert.deepEqual(f.options.readActorSnapshot('c','pc').data.inventory,inventory);assert.deepEqual(f.rules.readPcLife('c','pc'),before);
});
