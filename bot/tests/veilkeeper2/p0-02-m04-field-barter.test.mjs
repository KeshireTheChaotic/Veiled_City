import test from 'node:test';
import assert from 'node:assert/strict';
import {planInventoryExchange} from '../../src/v2/rules/inventory-exchange.js';
import {validateExchangeLot,createExchangeProvenance,lotTerms} from '../../src/v2/rules/exchange-provenance.js';
import {DatabaseSync} from 'node:sqlite';
const payment={id:'scrip',name:'Glass Market Scrip',category:'item',quantity:2};
const gold={handfuls:3,bags:0,chests:0};
const lot={kind:'barter',item:'Minor Health Potion',quantity:1,handfuls:0,subject:'Market vendor',payment_name:payment.name,payment_quantity:1,claims:1,actor_ref:'pc'};
const exchange={...lotTerms(lot),payment_item:payment.id};
test('barter exact items and services, no gold conversion or additional charge',()=>{
 assert.deepEqual(validateExchangeLot(lot),lot);
 const opts={itemId:'acquired'};
 const p=planInventoryExchange(exchange,[payment],gold,opts);
 assert.equal(p.delta,0);assert.deepEqual(p.inventoryAfter,[{...payment,quantity:1},{id:'acquired',name:'Minor Health Potion',category:'consumable',quantity:1}]);
 assert.equal(payment.quantity,2);
 for(const invalid of [{...exchange,payment_quantity:3},{...exchange,handfuls:1},{...exchange,payment_item:'other'}])assert.throws(()=>planInventoryExchange(invalid,[payment],gold,opts));
 assert.throws(()=>planInventoryExchange(exchange,[{...payment,storage:'stowed'}],gold,opts));
 assert.throws(()=>validateExchangeLot({...lot,handfuls:1}));
 assert.throws(()=>planInventoryExchange(exchange,[payment,{id:'full',name:'Minor Health Potion',category:'consumable',quantity:5}],gold,opts),/limit/);
 const service=planInventoryExchange({...exchange,item:null,quantity:0,payment_quantity:2},[payment],gold,opts);
 assert.deepEqual(service.inventoryAfter,[]);assert.equal(service.delta,0);
});
test('barter requires exact independent offer and exhausts it only once',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const world={campaignId:'c',sceneId:'s',complete:true,entities:[{id:'vendor',type:'npc',status:'active',humanControlled:false}],records:[{id:'lot',kind:'observation',status:'active',revision:'1',subjectRef:'vendor',evidenceRef:'gm-record',contentHash:'a'.repeat(64),attributes:{exchange_lot:lot}}]};
 const p=createExchangeProvenance(db),read=()=>world,input={campaignId:'c',sceneId:'s',actorId:'pc',worldLotRef:'lot',exchange};
 assert.throws(()=>p.preview({...input,actorId:'other'},read),/recipient/);
 assert.throws(()=>p.preview({...input,exchange:{...exchange,payment_quantity:2}},read),/recipient/);
 assert.throws(()=>p.preview({...input,worldLotRef:undefined},read),/independent/);
 const basis=p.preview(input,read),receipt={id:'use',kind:'native_inventory_exchange',campaignId:'c',actorId:'pc',input,effectsCommitted:true,exchange:{worldLot:basis}};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',receipt.id,JSON.stringify(receipt));
 p.verify(receipt,read);assert.throws(()=>p.preview(input,read),/exhausted/);
});

import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createWorldKnowledgeAuthority} from '../../src/v2/world-knowledge.js';
import {chatgptTestingProvider,CHATGPT_TESTING} from '../../scripts/veilkeeper2/qualification-provider.mjs';
import {writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
test('private owner-confirmed barter is atomic and replay-safe',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);return id==='pc'?{...pc,data:{...pc.data,inventory:[payment],resources:{...pc.data.resources,gold}}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const scope=()=>({campaignId:'c',sceneId:'s',revision:'barter-fixture',complete:true,entities:[{id:'s',name:'Market',type:'location',status:'active'},...root.root.sceneStore.worldIdentityRows('c').filter(r=>r.kind==='actor').map(({data:a})=>({...a,type:a.kind,name:a.name??a.id}))]});
 const ga=f.options.gmSourceAuthority,gm=ga.authenticate(ga.issueWorldFrame({campaignId:'c',sceneId:'s'})),world=createWorldKnowledgeAuthority({store:root.root.knowledgeStore,sourceAuthority:ga,readScope:scope});
 const ref=world.propose(gm,{source_ref:gm.id,kind:'observation',claim:'One vendor accepts one scrip for one potion.',subject_ref:'s',record:{key:'barter-offer',attributes:{exchange_lot:lot}}}).knowledge_ref;
 root.rootOptions.worldScopeReader=scope;root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('No exchange dice');};
 const source=await f.authoredSource('pc','I accept the Market vendor offer of one potion for one Glass Market Scrip.'),event=f.options.sourceAuthority.eventForReference(source.id);
 const actual=process.env.VK2_FIELD_ACTUAL==='1'?chatgptTestingProvider():null,actualCalls=[];
 root.rootOptions.provider={async generate(input){const {context,history}=input;
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(actual){
   const {signal,continuation,...safe}=input,entry={input:structuredClone(safe)},started=performance.now();actualCalls.push(entry);
   try{const result=await actual.generate(input);const {continuation:token,...output}=result;entry.output=output;return result;}catch(e){entry.error=e.code??e.message;throw e;}finally{entry.elapsedMs=Math.round(performance.now()-started);writeFileSync(new URL('../../../.reports/p0-02-m04-barter-native-inference.json',import.meta.url),JSON.stringify({settings:CHATGPT_TESTING,calls:actualCalls},null,2));}
  }
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const {reason,...proposal}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_exchange');
   assert.match(reason,/barter/);assert.ok(reason.includes(ref));
   proposal.action.parameters={...exchange,lot_ref:ref,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.operation,'inventory_exchange_offer');return {text:'The vendor awaits your confirmation.',materialClaims:[]};
 }};
 f.restart();root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.label==='Confirm exchange')));assert.ok(notice);assert.match(notice.content,/Exchange 1 Glass Market Scrip/);
 const snapshot=()=>f.options.readActorSnapshot('c','pc').data;
 assert.deepEqual(snapshot().inventory,[payment]);
 const choice={id:'barter-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async body=>root.replies.push(body)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(snapshot().inventory.find(v=>v.id==='scrip').quantity,1);assert.equal(snapshot().inventory.find(v=>v.name==='Minor Health Potion').quantity,1);assert.deepEqual(snapshot().resources.gold,gold);
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.find(v=>v.id==='scrip').quantity,1);
 assert.throws(()=>root.root.actionStore.previewExchangeLot({campaignId:'c',sceneId:'s',actorId:'pc',worldLotRef:ref,exchange},(c,s)=>root.root.world.readMechanicalSnapshot(c,s)),/exhausted/);
});
